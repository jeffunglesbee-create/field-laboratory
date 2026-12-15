// Exact per-commit correlation, over the whole history.
//
// FIELD's production gate has a documented correlation bug that was explicitly
// left unfixed. From `Confidence-Gate Acknowledgment List — 2026-07-08`:
//
//   "its SRC_TOUCHED correlation check counts any src/*.js change in the last
//    20 outbox-touching commits, not specifically whether the flagged outbox's
//    own commits touched src/. Fixing that correlation logic precisely is out
//    of scope here"
//
// The answer shipped was `docs/confidence-gate-acknowledged.txt` — a suppression
// list, with the wrong correlation left in place. Three entries on 07-08, a
// fourth on 07-12.
//
// An earlier version of this comment called those entries "standing false
// positives." The Drive record does not support that, and the two documents
// disagree with each other about the very same items:
//
//   07-07:  "Two pre-existing violations found ... Both are REAL VIOLATIONS
//            the check correctly surfaces."
//   07-08:  "the same three ALREADY-REVIEWED, NON-ACTIONABLE outbox entries."
//
// So the entries really were sub-95 outboxes — the score half of the test was
// working. Naming them false positives adopted the later framing and threw away
// the earlier one.
//
// The narrower claim survives both documents, and is the one this script is
// actually built against: the check could not tell a SETTLED entry from an
// UNSETTLED one. Having no relationship between an outbox and the commits that
// wrote it, it re-raised reviewed entries on every deploy, forever, and the only
// exit was suppression. The defect is not that innocent entries were invented.
// It is that nothing could ever be closed.
//
// Three defects, one root:
//
//   1. WRONG CORRELATION. "Some src change happened near some outbox" is not a
//      relationship between them. Fixed here by asking the only question that
//      is actually well-defined: did THIS COMMIT change source without changing
//      the outbox? A commit is the unit where the two are genuinely coupled.
//
//   2. A 20-COMMIT WINDOW. The 07-08 doc records two of its three entries
//      having "aged out of the window as more commits have landed" — a
//      violation clears itself if you commit twenty more times. There is no
//      window here. History is walked to the root.
//
//   3. THE SUPPRESSION LIST. Not fixed — deleted, by removing its reason to
//      exist. A per-commit answer is settled the moment the commit is made: the
//      commit either paired source with an outbox entry or it did not, and no
//      later commit changes that. Nothing can be re-raised, so nothing needs
//      suppressing. This repo has no acknowledgment list and must not acquire
//      one.
//
// On the one thing that genuinely needs a boundary: this rule was mechanised at
// a known commit, and 17 earlier commits predate it. That is not an exemption
// list — it is one commit, it names no files, it makes no per-case judgement,
// and it cannot hide anything after itself. The boundary can be audited in one
// line; an exemption list cannot be audited at all.
//
// The boundary and the count live in docs/history-boundary.txt, and the earlier
// version of this comment overstated what that pins down. It said the count was
// "frozen ... so moving the boundary forward to absorb a new violation changes
// that count and fails this check" — true of moving the boundary alone, false
// of moving the boundary and the count together, which was one edit in one file
// at the time. A Claude chat session reviewing this repo repeated the claim as
// written, which is how an overstated claim propagates: it was not their error.
//
// Stated exactly, and no wider: moving the boundary WITHOUT also editing the
// count fails this check. Moving both is permitted, and lands as a docs/ change
// beside a scripts/ change. Visibility, not prevention — the same claim
// docs/gate-rows.txt makes, and for the same reason.
//
// Usage:  node scripts/history-check.mjs                    (audit)
//         node scripts/history-check.mjs --boundary-only    (the boundary and its count; governed commits are not judged)
//         node scripts/history-check.mjs --self-test
//
// --boundary-only exists for the mutation harness, not for the gate. The gate row runs the full audit. A mutation that defends the boundary needs a baseline that is green on a clean
// BOUNDARY, and the full audit is red whenever any governed commit has no outbox entry: on 2026-12-15 one such commit (1c4d34b) made the harness's baseline for the boundary mutation fail,
// and the harness voided all 153 results of its shard, which took 20 points off the full gate besides the 10 of the row itself (verify-full run 49475943730).

import { execSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createChecks, isMain } from './checks.mjs'

// Read, not hardcoded — see docs/history-boundary.txt for why the pair lives
// outside this file.
const BOUNDARY_PATH = 'docs/history-boundary.txt'
const [RULE_EFFECTIVE, PRE_RULE_VIOLATIONS] = (() => {
  const line = readFileSync(BOUNDARY_PATH, 'utf8')
    .split('\n').map(l => l.replace(/^\s*#.*$/, '').trim()).filter(Boolean)[0]
  const m = /^([0-9a-f]{40})\s+(\d+)$/.exec(line ?? '')
  if (!m) throw new Error(`${BOUNDARY_PATH}: expected "<40-char sha> <count>", got: ${line}`)
  return [m[1], Number(m[2])]
})()

const SOURCE = /^(src|scripts)\//
const OUTBOX = /^outbox\//

/**
 * The correlation, stated exactly: within ONE commit, did source change without
 * the outbox changing?
 *
 * Merge commits are exempt. `git show --name-only` reports nothing for them by
 * default, and a merge introduces no change of its own to document.
 */
export const isViolation = files =>
  files.some(f => SOURCE.test(f)) && !files.some(f => OUTBOX.test(f))

/** Every non-merge commit, oldest last, with its touched files. */
const walk = () => {
  const raw = execSync(
    "git log --no-merges --format='%x00%H%x00%s' --name-only",
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  // The format emits a NUL before the sha and another before the subject, so
  // splitting on NUL yields a leading empty string then strict sha/body pairs.
  // Parsed positionally rather than by regex: a commit subject can contain
  // anything, and a pattern that matches subject text would desynchronise the
  // whole walk on one unlucky message.
  const parts = raw.split('\0')
  const commits = []
  for (let i = 1; i + 1 < parts.length + 1; i += 2) {
    const sha = parts[i]
    if (!sha) continue
    const body = (parts[i + 1] ?? '').split('\n')
    commits.push({
      sha: sha.trim(),
      subject: body[0],
      files: body.slice(1).map(l => l.trim()).filter(Boolean),
    })
  }
  return commits
}

/**
 * Why the boundary is missing, given what git knows about the sha. Pure, so the
 * self-test can exercise both branches without a rewritten repo.
 *
 * The two causes need different actions and the original error named neither.
 * `known && !ancestor` is an ORPHAN: the object is right here, so nothing was
 * lost -- the same change was replayed onto a different base and got a new sha.
 * `!known` is ambiguous between a shallow clone, a wrong repo, and a typo, and
 * a shallow clone is the common case in a cloud session (this repo's own
 * boundary file records a local audit printing "predating: 1" against CI's 699
 * commits).
 *
 * Written 2026-08-23 because the undifferentiated error cost five consecutive
 * red verify runs. a4d500c was rebased into c31b94e 42 seconds after it was
 * written -- by the very push that recorded a4d500c as the boundary -- and the
 * message said only "is not in this history", which reads like the shallow-clone
 * case and sends you to check fetch-depth, which was already 0.
 */
export const explainMissingBoundary = ({ sha, known, ancestor, path }) => {
  const short = sha.slice(0, 7)
  if (known && !ancestor) {
    return `RULE_EFFECTIVE ${short} exists but is NOT an ancestor of HEAD -- it was ` +
      `orphaned, almost certainly by a rebase or amend that replayed the same change ` +
      `onto a different base. The content is not lost: find the commit with the same ` +
      `subject that IS in history (git log --all --format='%h %s' | grep) and point ` +
      `${path} at it. The count does not change when a commit is only renamed.`
  }
  return `RULE_EFFECTIVE ${short} is unknown to this clone. Either the clone is shallow ` +
    `(check \`git log --oneline | wc -l\` is in the hundreds -- checkout needs fetch-depth: 0), ` +
    `or history was rewritten and the commit is gone. If it was rewritten, re-derive the ` +
    `boundary and the count together in ${path}.`
}

const gitOk = (cmd) => {
  try { execSync(cmd, { stdio: 'ignore' }); return true } catch { return false }
}

const audit = () => {
  const commits = walk()
  const effectiveIdx = commits.findIndex(c => c.sha === RULE_EFFECTIVE)
  if (effectiveIdx === -1) {
    throw new Error(explainMissingBoundary({
      sha: RULE_EFFECTIVE,
      known: gitOk(`git cat-file -e ${RULE_EFFECTIVE}^{commit}`),
      ancestor: gitOk(`git merge-base --is-ancestor ${RULE_EFFECTIVE} HEAD`),
      path: BOUNDARY_PATH,
    }))
  }
  // `git log` is newest-first, so anything at a LOWER index than the boundary
  // is newer than it — i.e. governed by the rule.
  const governed = commits.slice(0, effectiveIdx + 1)
  const predating = commits.slice(effectiveIdx + 1)
  return {
    live: governed.filter(c => isViolation(c.files)),
    predatingCount: predating.filter(c => isViolation(c.files)).length,
    scanned: commits.length,
  }
}

if (isMain(import.meta.url) && process.argv.includes('--self-test')) {
  const { check, summarize } = createChecks()

  check('source without outbox is a violation',
    isViolation(['src/Desk.fs']), 'the core correlation does not fire')

  check('source WITH outbox is not',
    !isViolation(['src/Desk.fs', 'outbox/note.md']), 'flags a documented commit')

  check('outbox alone is not a violation',
    !isViolation(['outbox/note.md']), 'flags a docs-only commit')

  check('docs alone is not a violation',
    !isViolation(['docs/ZONE-PROOF.md', 'README.md']), 'flags a docs-only commit')

  check('scripts/ counts as source',
    isViolation(['scripts/zone-check.mjs']), 'scripts/ changes escape the rule')

  // The production shape, replayed. Two independent commits: one changes source,
  // the other changes an unrelated outbox. Production's window sees "src changed
  // near an outbox" and cannot tell which commit it is talking about — which is
  // why its findings could never be settled. Per-commit correlation attributes
  // the change to exactly one commit, and that answer never changes afterwards.
  const separate = [
    { sha: 'a', files: ['src/Desk.fs'] },
    { sha: 'b', files: ['outbox/unrelated.md'] },
  ]
  const flagged = separate.filter(c => isViolation(c.files)).map(c => c.sha)
  check('an unrelated outbox in the same window is NOT implicated',
    flagged.length === 1 && flagged[0] === 'a',
    `flagged ${JSON.stringify(flagged)} — expected only the source-only commit`)

  check('a merge commit (no files) is exempt',
    !isViolation([]), 'merges would fail on someone else\'s history')

  // The two missing-boundary causes must not render the same line. They were
  // one line until 2026-08-23, and that line pointed at the wrong one.
  const orphan = explainMissingBoundary(
    { sha: 'a4d500cd1b7baea66004c30d499dc6ebdc715ca7', known: true, ancestor: false, path: 'docs/history-boundary.txt' })
  const unknown = explainMissingBoundary(
    { sha: 'a4d500cd1b7baea66004c30d499dc6ebdc715ca7', known: false, ancestor: false, path: 'docs/history-boundary.txt' })

  check('an orphaned boundary is named as orphaned, not as missing',
    /orphaned/.test(orphan) && !/shallow/.test(orphan),
    'the orphan case must not send anyone to check fetch-depth — it was already 0')
  check('...and says the content still exists under another sha',
    /same subject/.test(orphan) && /count does not change/.test(orphan),
    'an orphan needs a re-point, not a re-derived count')
  check('an unknown boundary names the shallow clone first',
    /shallow/.test(unknown) && /fetch-depth/.test(unknown),
    'the common cause in a cloud session')
  check('the two causes do not render the same line',
    orphan !== unknown, 'one message for two actions is the defect being fixed')

  // The count comparison and --boundary-only, on a repository built for the case. The script reads docs/history-boundary.txt and runs git in its working directory, so each run is the real
  // script in a fixture directory: a commit that breaks the rule before the boundary, the boundary commit (clean), and a commit that breaks the rule after it. None of this reads the real history,
  // which is the point: a mutation that defends the boundary must not be answerable by whatever the real history looks like today.
  const SELF = fileURLToPath(import.meta.url)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
  const dir = mkdtempSync(join(tmpdir(), 'history-check-'))
  try {
    const git = (...a) => {
      const r = spawnSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, env, encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`fixture: git ${a.join(' ')}: ${r.stderr}`)
      return r.stdout.trim()
    }
    const put = (path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
    git('init', '-q')
    put('src/a.fs', '1'); git('add', '-A'); git('commit', '-q', '-m', 'a violation before the boundary')
    put('src/b.fs', '1'); put('outbox/n.md', '1'); git('add', '-A'); git('commit', '-q', '-m', 'the boundary commit, clean')
    const boundary = git('rev-parse', 'HEAD')
    put('src/c.fs', '1'); git('add', '-A'); git('commit', '-q', '-m', 'a violation after the boundary')
    const run = (declared, args = [], sha = boundary) => {
      put('docs/history-boundary.txt', `# fixture\n${sha}  ${declared}\n`)
      const r = spawnSync(process.execPath, [SELF, ...args], { cwd: dir, env, encoding: 'utf8' })
      return { status: r.status, out: `${r.stdout}${r.stderr}` }
    }
    const right = run(1, ['--boundary-only'])
    check('--boundary-only passes when the count is right, though a governed commit has no outbox entry (it is not judged here)',
      right.status === 0 && /has not moved/.test(right.out), JSON.stringify(right))
    check('...and says so, so that its pass cannot be read as the row passing',
      /not judged/.test(right.out) && !/every governed commit changed source and outbox together/.test(right.out), right.out)
    const full = run(1)
    check('the full audit on the same fixture fails and names the governed commit',
      full.status === 1 && /a violation after the boundary/.test(full.out), JSON.stringify(full))
    for (const wrong of [0, 2]) {
      const r = run(wrong, ['--boundary-only'])
      check(`a declared count of ${wrong} against 1 real violation before the boundary fails: moving the boundary without the count is caught`,
        r.status === 1 && new RegExp(`count moved: 1, declared ${wrong}`).test(r.out), JSON.stringify(r))
    }
    const unknownSha = run(1, ['--boundary-only'], 'a'.repeat(40))
    check('a boundary that is not in the history fails, in the boundary-only mode as in the full one', unknownSha.status !== 0, JSON.stringify(unknownSha))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  process.exit(summarize() === 0 ? 0 : 1)
}

// Guarded, so importing `isViolation` does not walk 400 commits and exit.
if (isMain(import.meta.url)) {
const BOUNDARY_ONLY = process.argv.includes('--boundary-only')
const { live, predatingCount, scanned } = audit()

console.log(`\nPer-commit source/outbox correlation over ${scanned} commits`)
console.log(`  rule effective at : ${RULE_EFFECTIVE.slice(0, 7)}`)
console.log(`  predating the rule: ${predatingCount} (declared ${PRE_RULE_VIOLATIONS} in ${BOUNDARY_PATH})\n`)

let failed = false

if (predatingCount !== PRE_RULE_VIOLATIONS) {
  console.log(`FAIL  the pre-rule violation count moved: ${predatingCount}, declared ${PRE_RULE_VIOLATIONS}`)
  console.log(`      → either history was rewritten or RULE_EFFECTIVE was moved.`)
  console.log(`        Both are legitimate; neither is silent. Re-derive both together.\n`)
  failed = true
} else {
  console.log(`PASS  the rule boundary has not moved`)
}

if (BOUNDARY_ONLY) {
  console.log(`NOTE  --boundary-only: ${live.length} governed commit(s) not judged in this mode. The row "every governed commit paired source with outbox" is the full audit, run without the flag.`)
} else if (live.length > 0) {
  console.log(`FAIL  ${live.length} commit(s) changed source without an outbox entry:`)
  // Named, never counted — a count tells you a problem exists and nothing else.
  for (const c of live) console.log(`      → ${c.sha.slice(0, 7)}  ${c.subject}`)
  failed = true
} else {
  console.log(`PASS  every governed commit changed source and outbox together`)
}

console.log()
process.exit(failed ? 1 : 0)
}
