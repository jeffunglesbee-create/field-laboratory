// Rule 90 for the lab's commit-time no-launch pin (a follow-up of docs/CC-CMD-2026-11-15-hook-runs-the-workflow-guards.md,
// 2026-12-09): the pre-commit hook gets `npm run --silent check:no-launch-pin`, and that line is not trusted until it has
// refused the REAL bad commit and the same hook without it has been shown to let that commit through.
//
// Four real `git commit` attempts, each in its own scratch worktree, each running that tree's own `.githooks/pre-commit`
// with the real `npm`, the real `python3` and the real PyYAML (nothing stubbed). "after" is the hook with
// outbox/no-launch-pin-door-2026-12-09.patch applied to the worktree's working copy (the hook line, the npm script, the
// `--pin-only` mode, and the mutation table's rows and clause); "before" is the hook as the tree has it.
//
//   C1  before  76f4fd01 as the hook saw it (parent ed15c753, its two files staged)   the GAP, control: the guard lists 76,
//                                                                                     the pin says 75, the hook must let it through
//   C2  after   the same staged tree                                                  must be REFUSED, at the new line
//   C3  after   fd7f5fd9, the fix, as the hook saw it (parent 2cb03f7e, staged)       must pass, 76 and 76
//   C4  after   0b6e9c59, main before this change, clean tree (an empty commit)       must pass, 76 and 76
//
// C1 is the control: if the hook WITHOUT the line already refused the tree of 76f4fd01, the gap this follow-up claims would
// not exist, and the run says so instead of reporting the rest. C1 and C2 are one tree (their `git write-tree` is asserted
// equal), so the only thing that differs between "let through" and "refused" is the hook.
//
// Each worktree is asserted to be at the commit named, the staged cherry-pick to carry every file of the commit it replays,
// the delta to apply (`git apply -C2`: two lines of context, because the table rows it adds sit beside a row that fd7f5fd9
// edited, so the full three lines do not match on the older trees), to change exactly the four files it names and to leave
// the hook with exactly one `npm run --silent check:no-launch-pin` line (13 -> 14 `npm run` lines), and both changed .mjs
// files to parse, all before the hook runs: a case whose delta was not applied would be a pass for nothing. The pin that
// each tree holds and the length of the guard's list are read in the harness itself, by two commands that do not go through
// the code under test (a regular expression over the file, and `python3 scripts/check-browser-gate.py --plain-commands`).
//
// A worktree has no node_modules (it is gitignored), and check:import-purity needs @xmldom/xmldom and playwright, so each
// worktree gets a symlink to the main tree's installed copy, after the lockfile is shown byte-identical and the dependency
// fields of package.json equal. The links are removed before the worktrees are, and the main tree's copy is asserted intact
// at the end. The harness never edits the tree it is run from and never pushes. A commit that succeeds in a scratch worktree
// is a dangling commit on a detached HEAD, discarded with the worktree.
//
// The four hooks run at the same time (the cores allow it); the times it prints are under that load and are not a measurement
// of the line, whose own cost is measured alone in the note beside this file.
//
// Run from the repo root:  node outbox/no-launch-pin-door-hook-replay-2026-12-09.mjs [--scratch <dir>] [--out <file>]
//                          node outbox/no-launch-pin-door-hook-replay-2026-12-09.mjs --predicates   (the text predicates only, no commit)
// Exit 0 when all four cases behaved as expected.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const repo = process.cwd()
const arg = name => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null }
const patch = path.join(repo, 'outbox', 'no-launch-pin-door-2026-12-09.patch')
const touched = ['.githooks/pre-commit', 'package.json', 'scripts/mutation-check.mjs', 'scripts/no-launch-check.mjs']
const NEW_LINE = 'npm run --silent check:no-launch-pin'

const run = (cwd, cmd, args, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26, ...opts })
const git = (cwd, args) => run(cwd, 'git', args)
const must = (cwd, args) => {
  const r = git(cwd, args)
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} (in ${cwd}) exited ${r.status}: ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
  return r.stdout
}
const rev = r => must(repo, ['rev-parse', '--verify', `${r}^{commit}`]).trim()
const head = dir => must(dir, ['rev-parse', 'HEAD']).trim()
const strip = s => s.replace(/\x1b\[[0-9;]*m/g, '')
const assert = (cond, what) => { if (!cond) throw new Error(`NOT APPLIED: ${what}`) }
const lastLine = out => out.trimEnd().split('\n').pop().trim()

// What the hook printed. `ok` is the hook's LAST line, not a substring: a clause name inside check:mutation-anchors quotes
// "pre-commit: ok", so a substring test reads a hook that was refused two checks later as a success (the 2026-11-24
// replay's second run, C2). The pin line is read the same way, by its prefix, and the two numbers by what they sit beside.
const ok = out => lastLine(out) === 'pre-commit: ok'
const pinLines = out => out.split('\n').map(l => l.trim()).filter(l => l.startsWith('no-launch pin:'))
const refusedAtTheLine = out => /^no-launch pin: FAIL:/.test(lastLine(out))
const numbersOf = line => {
  const a = /the guard lists (\d+) command\(s\) and this check pins (\d+)/.exec(line)
  if (a) return { listed: Number(a[1]), pinned: Number(a[2]) }
  const b = /the guard lists (\d+) command\(s\), the pinned (\d+)/.exec(line)
  if (b) return { listed: Number(b[1]), pinned: Number(b[2]) }
  return null
}

const quotesOkThenFails = 'PASS  THE HOOK ASKS FOR THAT SCRIPT AND STOPS WHEN IT FAILS: finishes (exit 0, "pre-commit: ok")\nFAIL  something later\n'
const predicateTests = [
  ['ok: a hook that quoted the success text and was then refused is not ok', ok(quotesOkThenFails) === false],
  ['ok: a hook that reached its last line is ok', ok('4/4 checks passed\nno-launch pin: ok: x\npre-commit: ok\n') === true],
  ['ok: empty output is not ok', ok('') === false],
  ['pinLines: only a line that STARTS with the prefix', pinLines('PASS  a clause that says no-launch pin: FAIL on purpose\nno-launch pin: ok: the guard lists 76 command(s), the pinned 76 (EXPECTED_COMMANDS)\n').length === 1],
  ['refusedAtTheLine: the last line is the FAIL line', refusedAtTheLine('4/4 checks passed\nno-launch pin: FAIL: the guard lists 76 command(s) and this check pins 75 (EXPECTED_COMMANDS)\n') === true],
  ['refusedAtTheLine: a FAIL line followed by the success line is not a refusal at the line', refusedAtTheLine('no-launch pin: FAIL: x\npre-commit: ok\n') === false],
  ['numbersOf: the FAIL wording reads 76 and 75', JSON.stringify(numbersOf('no-launch pin: FAIL: the guard lists 76 command(s) and this check pins 75 (EXPECTED_COMMANDS in scripts/no-launch-check.mjs): x')) === '{"listed":76,"pinned":75}'],
  ['numbersOf: the ok wording reads 76 and 76', JSON.stringify(numbersOf('no-launch pin: ok: the guard lists 76 command(s), the pinned 76 (EXPECTED_COMMANDS)')) === '{"listed":76,"pinned":76}'],
  ['numbersOf: any other line reads null', numbersOf('no-launch pin: NOT ESTABLISHED: x') === null],
]

const lines = []
const say = s => { console.log(s); lines.push(s) }
const brokenPredicates = predicateTests.filter(([, held]) => !held)
if (process.argv.includes('--predicates')) {
  console.log(`predicate self-test: ${predicateTests.length - brokenPredicates.length} of ${predicateTests.length} held`)
  for (const [n] of brokenPredicates) console.log(`  DOES NOT HOLD: ${n}`)
  process.exitCode = brokenPredicates.length ? 1 : 0
} else {
  await main()
}

async function main() {
  const scratch = arg('--scratch') ? path.resolve(arg('--scratch')) : fs.mkdtempSync(path.join(os.tmpdir(), 'pin-door-replay-'))
  fs.mkdirSync(scratch, { recursive: true })
  if (!fs.existsSync(path.join(repo, '.githooks', 'pre-commit')) || !fs.existsSync(patch)) {
    throw new Error('run this from the field-laboratory root, with outbox/no-launch-pin-door-2026-12-09.patch present')
  }
  const patchText = fs.readFileSync(patch, 'utf8')
  const INCIDENT = rev('76f4fd01')
  const FIX = rev('fd7f5fd9')
  const MAIN_BEFORE = rev('0b6e9c59')
  const cases = [
    { id: 'C1', hook: 'before', base: rev('76f4fd01^'), pick: INCIDENT, tree: '76f4fd01 as the hook saw it (parent ed15c753, its changes staged): the gap, control' },
    { id: 'C2', hook: 'after', base: rev('76f4fd01^'), pick: INCIDENT, tree: 'the same staged tree, hook WITH the line' },
    { id: 'C3', hook: 'after', base: rev('fd7f5fd9^'), pick: FIX, tree: 'fd7f5fd9, the fix, as the hook saw it (parent 2cb03f7e, its changes staged), hook WITH the line' },
    { id: 'C4', hook: 'after', base: MAIN_BEFORE, allowEmpty: true, tree: '0b6e9c59 (main before this change), clean tree, hook WITH the line' },
  ]
  const worktrees = []
  const links = []
  const ctx = {}
  let wrong = 0

  try {
    say(`scratch: ${scratch}`)
    say(`hook delta under test: ${path.relative(repo, patch)} (${patchText.split('\n').filter(l => /^\+(?!\+\+ )/.test(l)).length} lines added, ${patchText.split('\n').filter(l => /^-(?!-- )/.test(l)).length} removed, files: ${touched.join(', ')})`)
    say(`trees: incident ${INCIDENT.slice(0, 8)}, fix ${FIX.slice(0, 8)}, main-before ${MAIN_BEFORE.slice(0, 8)}`)
    say(`predicate self-test: ${predicateTests.length - brokenPredicates.length} of ${predicateTests.length} held`)
    if (brokenPredicates.length) throw new Error(`a predicate does not hold, so no commit is attempted: ${brokenPredicates.map(([n]) => n).join('; ')}`)
    say('')

    // Worktrees are made one at a time (git takes a lock); the hooks then run together.
    for (const c of cases) {
      const dir = path.join(scratch, c.id)
      must(repo, ['worktree', 'add', '--detach', dir, c.base])
      worktrees.push(dir)
      assert(head(dir) === c.base, `${c.id}: worktree is at ${c.base.slice(0, 8)}`)
      let staged = ''
      if (c.pick) {
        const names = must(repo, ['show', '--name-only', '--format=', c.pick]).split('\n').filter(Boolean)
        must(dir, ['cherry-pick', '-n', c.pick])
        const got = must(dir, ['diff', '--cached', '--name-only']).split('\n').filter(Boolean)
        assert(names.length > 0 && names.every(n => got.includes(n)), `${c.id}: every file of ${c.pick.slice(0, 8)} is staged (${names.length} files)`)
        staged = `${got.length} files staged from ${c.pick.slice(0, 8)}`
      }
      assert(fs.readFileSync(path.join(dir, 'package-lock.json')).equals(fs.readFileSync(path.join(repo, 'package-lock.json'))), `${c.id}: package-lock.json is byte-identical to the main tree's`)
      const depsOf = d => { const p = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')); return JSON.stringify([p.dependencies || {}, p.devDependencies || {}]) }
      assert(depsOf(dir) === depsOf(repo), `${c.id}: package.json holds the same dependency fields as the main tree's, so the main tree's installed node_modules is this tree's dependency set`)
      const link = path.join(dir, 'node_modules')
      fs.symlinkSync(path.join(repo, 'node_modules'), link, 'dir')
      links.push(link)
      assert(fs.existsSync(path.join(link, 'playwright', 'package.json')) && fs.existsSync(path.join(link, '@xmldom', 'xmldom', 'package.json')),
        `${c.id}: the linked node_modules holds playwright and @xmldom/xmldom`)
      const hookPath = path.join(dir, '.githooks', 'pre-commit')
      const hookBefore = fs.readFileSync(hookPath, 'utf8')
      const runLines = t => t.split('\n').filter(l => /^npm run /.test(l)).length
      assert(runLines(hookBefore) === 13 && !hookBefore.split('\n').includes(NEW_LINE), `${c.id}: the hook as the tree has it holds 13 npm run lines and not this one`)
      if (c.hook === 'after') {
        must(dir, ['apply', '-C2', '--check', patch])
        must(dir, ['apply', '-C2', patch])
        const hookAfter = fs.readFileSync(hookPath, 'utf8')
        assert(hookAfter !== hookBefore, `${c.id}: the delta changed the hook`)
        assert(hookAfter.split('\n').filter(l => l === NEW_LINE).length === 1 && runLines(hookAfter) === 14, `${c.id}: exactly one ${NEW_LINE} line, 14 npm run lines`)
        const changed = must(dir, ['diff', '--name-only']).split('\n').filter(Boolean).sort()
        assert(JSON.stringify(changed) === JSON.stringify([...touched].sort()), `${c.id}: the delta changed exactly ${touched.join(', ')} (changed: ${changed.join(', ')})`)
        for (const f of touched.filter(f => f.endsWith('.mjs'))) {
          const syn = run(dir, process.execPath, ['--check', f])
          assert(syn.status === 0, `${c.id}: ${f} parses after the delta (${(syn.stderr || '').trim().slice(0, 200)})`)
        }
        assert(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts['check:no-launch-pin'] === 'node scripts/no-launch-check.mjs --pin-only', `${c.id}: package.json carries check:no-launch-pin`)
      }
      // The tree, read two ways that do not go through the code under test.
      const listing = run(dir, 'python3', ['scripts/check-browser-gate.py', '--plain-commands'])
      assert(listing.status === 0, `${c.id}: the guard answers --plain-commands (exit ${listing.status}: ${(listing.stderr || '').trim().slice(0, 200)})`)
      const listed = JSON.parse(listing.stdout).length
      const pinMatch = /export const EXPECTED_COMMANDS = (\d+)/.exec(fs.readFileSync(path.join(dir, 'scripts', 'no-launch-check.mjs'), 'utf8'))
      assert(pinMatch, `${c.id}: the pin constant is in scripts/no-launch-check.mjs`)
      const pinned = Number(pinMatch[1])
      const tree = must(dir, ['write-tree']).trim()
      // The check run directly on this tree, before the commit: what the hook's answer should be.
      let direct = null
      if (c.hook === 'after') {
        const d = run(dir, 'npm', ['run', '--silent', 'check:no-launch-pin'])
        direct = { status: d.status, out: strip((d.stdout || '') + (d.stderr || '')) }
      }
      ctx[c.id] = { dir, staged, listed, pinned, tree, direct, hookLines: runLines(fs.readFileSync(hookPath, 'utf8')), headBefore: head(dir) }
    }
    assert(ctx.C1.tree === ctx.C2.tree, 'C1 and C2 are one staged tree (the same git write-tree)')

    // The four hooks, together.
    await Promise.all(cases.map(async c => {
      const x = ctx[c.id]
      const t0 = Date.now()
      const cmd = `git -c core.hooksPath=.githooks -c user.email=claude@field.dev -c user.name='FIELD CI' commit -q ${c.allowEmpty ? '--allow-empty ' : ''}-m 'scratch proof ${c.id}: never pushed' 2>&1`
      const r0 = await new Promise(resolve => {
        const p = spawn('bash', ['-c', cmd], { cwd: x.dir })
        let out = ''
        p.stdout.on('data', d => { out += d })
        const timer = setTimeout(() => p.kill('SIGKILL'), 900_000)
        p.on('close', status => { clearTimeout(timer); resolve({ status, out }) })
      })
      x.r = { status: r0.status, out: strip(r0.out), committed: head(x.dir) !== x.headBefore, secs: (Date.now() - t0) / 1000 }
    }))

    const expectations = {
      C1: x => [
        ['the tree really is bad for the check: the guard lists 76 and the file pins 75', x.listed === 76 && x.pinned === 75],
        ['the hook WITHOUT the line lets the commit through (exit 0, HEAD moved, last line "pre-commit: ok")', x.r.status === 0 && x.r.committed && ok(x.r.out)],
        ['and the hook never asked the question (no "no-launch pin:" line in its output)', pinLines(x.r.out).length === 0],
      ],
      C2: x => [
        ['the same tree is bad for the check: the guard lists 76 and the file pins 75', x.listed === 76 && x.pinned === 75],
        ['the check run directly refuses it (exit 1, the FAIL line, 76 listed and 75 pinned)', x.direct.status === 1 && refusedAtTheLine(x.direct.out) && JSON.stringify(numbersOf(lastLine(x.direct.out))) === '{"listed":76,"pinned":75}'],
        ['the hook refuses the commit (non-zero exit, HEAD unchanged, last line is not "pre-commit: ok")', x.r.status !== 0 && !x.r.committed && !ok(x.r.out)],
        ['and refuses it AT the new line: the hook\'s last line is the FAIL line, naming 76 listed and 75 pinned', refusedAtTheLine(x.r.out) && JSON.stringify(numbersOf(lastLine(x.r.out))) === '{"listed":76,"pinned":75}'],
        ['and the line before it did not stop the hook earlier (the output holds exactly one "no-launch pin:" line)', pinLines(x.r.out).length === 1],
      ],
      C3: x => [
        ['the tree is good for the check: the guard lists 76 and the file pins 76', x.listed === 76 && x.pinned === 76],
        ['the hook lets the commit through (exit 0, HEAD moved, last line "pre-commit: ok")', x.r.status === 0 && x.r.committed && ok(x.r.out)],
        ['and the hook asked: one "no-launch pin: ok" line reading 76 and 76', pinLines(x.r.out).length === 1 && /^no-launch pin: ok:/.test(pinLines(x.r.out)[0]) && JSON.stringify(numbersOf(pinLines(x.r.out)[0])) === '{"listed":76,"pinned":76}'],
      ],
      C4: x => [
        ['the tree is good for the check: the guard lists 76 and the file pins 76', x.listed === 76 && x.pinned === 76],
        ['no false positive: the hook lets the commit through (exit 0, HEAD moved, last line "pre-commit: ok")', x.r.status === 0 && x.r.committed && ok(x.r.out)],
        ['and the hook asked: one "no-launch pin: ok" line reading 76 and 76', pinLines(x.r.out).length === 1 && /^no-launch pin: ok:/.test(pinLines(x.r.out)[0]) && JSON.stringify(numbersOf(pinLines(x.r.out)[0])) === '{"listed":76,"pinned":76}'],
      ],
    }
    let controlBad = false
    for (const c of cases) {
      const x = ctx[c.id]
      say(`=== ${c.id}  hook ${c.hook}  ${c.tree}`)
      say(`  worktree at ${c.base.slice(0, 8)}${x.staged ? `; ${x.staged}` : ''}; hook has ${x.hookLines} npm run lines; node_modules linked (lockfile identical, dependency fields equal)`)
      say(`  the tree, read without the code under test: the guard lists ${x.listed}, scripts/no-launch-check.mjs pins ${x.pinned}; git write-tree ${x.tree.slice(0, 12)}`)
      if (x.direct) say(`  the check run directly (npm run --silent check:no-launch-pin): exit ${x.direct.status}; ${lastLine(x.direct.out).slice(0, 190)}`)
      say(`  git commit: exit ${x.r.status}; HEAD ${x.r.committed ? 'moved' : 'unchanged'}; ${x.r.secs.toFixed(1)} s (four hooks at once)`)
      say('  hook output, last 6 lines:')
      for (const l of x.r.out.trimEnd().split('\n').slice(-6)) say(`    ${l.length > 230 ? `${l.slice(0, 230)}...` : l}`)
      for (const [what, pass] of expectations[c.id](x)) {
        say(`  ${pass ? 'AS EXPECTED' : 'NOT AS EXPECTED'}  ${what}`)
        if (!pass) { wrong++; if (c.id === 'C1') controlBad = true }
      }
      say('')
    }
    if (controlBad) say('THE CONTROL IS NOT AS EXPECTED. Read C1\'s hook output above before concluding anything about the gap: a fault in the scratch tree (a missing module, say) looks the same.')
    const gapShown = ctx.C1.r.committed && !ctx.C2.r.committed && ctx.C1.tree === ctx.C2.tree
    say(`THE PAIR: one staged tree (${ctx.C1.tree.slice(0, 12)}); the hook without the line let it through (${ctx.C1.r.committed ? 'yes' : 'no'}), the hook with the line refused it (${!ctx.C2.r.committed ? 'yes' : 'no'}): ${gapShown ? 'the line is what changed the answer' : 'NOT SHOWN'}`)
    if (!gapShown) wrong++
  } finally {
    for (const link of links) if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link)
    for (const dir of worktrees) git(repo, ['worktree', 'remove', '--force', dir])
    git(repo, ['worktree', 'prune'])
  }

  const intact = fs.existsSync(path.join(repo, 'node_modules', 'playwright', 'package.json')) && fs.existsSync(path.join(repo, 'node_modules', '@xmldom', 'xmldom', 'package.json'))
  say(`the main tree's node_modules after cleanup: ${intact ? 'intact (playwright and @xmldom/xmldom present)' : 'DAMAGED'}`)
  if (!intact) wrong++
  const ran = Object.values(ctx).filter(x => x.r).length
  say(`COVERAGE: ${ran} of ${cases.length} cases ran; ${ran} real git commit attempts, each with that tree's own hook, the real npm, python3 and PyYAML, none stubbed; worktrees removed.`)
  say('NOT covered: a person\'s own git on a machine where core.hooksPath is not set (the hook is enabled per cloud session by scripts/install_pkgs.sh; a local machine opts in); a pin bump left unstaged while the workflow step is staged (the hook, like every line of it, reads the working tree and not the index); the hook against a PyYAML-less box (the line before it, check:browser-gate, stops that first).')
  say(wrong === 0 && ran === cases.length ? `RESULT: all ${cases.length} cases behaved as expected.` : `RESULT: ${wrong} expectation(s) not as expected, ${ran} of ${cases.length} cases run.`)
  if (arg('--out')) fs.writeFileSync(arg('--out'), `${lines.join('\n')}\n`)
  process.exitCode = wrong === 0 && ran === cases.length ? 0 : 1
}
