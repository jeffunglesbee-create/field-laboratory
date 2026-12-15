#!/usr/bin/env node
// The CI branch of the gate's mutation row can fail.
// docs/CC-CMD-2026-11-03-gate-speed.md; an independent review found that nothing could show this.
//
//   node scripts/sharded-row-check.mjs --self-test
//
// On CI the row 'breaking each invariant makes a check fail' does not run the suite: with GATE_MUTATION_SHARDS set it runs `shardedSuite`
// (await, then merge). That function and the ternary that chooses it are the only thing standing between a green gate and "the shards were
// never read", and they ran in exactly one place, a workflow that cannot be asked to fail on purpose. Every check that reads the row
// (row-confidence, the gate inventory, the self-tests of await and merge) passed with the body of shardedSuite replaced by `return true`.
//
// This calls `shardedSuite` with stub commands, so each wiring decision is shown to matter: await failing, merge failing, merge never
// running, a shard count that is not a positive integer, a stale shard directory. The table of mutations breaks each of those clauses in
// gate-checks.mjs and expects THIS script to go red.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createChecks, finish, isMain } from './checks.mjs'
import { failures, rows, shardedSuite } from './gate-checks.mjs'
import { optionsOf } from './mutation-await.mjs'

const ROW = 'breaking each invariant makes a check fail'
const WORKFLOW = '.github/workflows/verify-full.yml'

/**
 * Does the workflow set `GATE_MUTATION_SHARDS` on the step that runs the gate, to a positive integer? `{ ok, why }`.
 *
 * It is the other half of the branch above: the row takes the shard branch only when the variable is set, and nothing but this reads where it is set. Removing it from `verify-full.yml` left
 * `workflow-check.mjs`, this script and `row-confidence.mjs` green (review 7, 2026-11-05), and CI would have run the whole suite in-process again, the cost the sharding exists to avoid; the
 * exemption table's sanction for `mutation-await.mjs` says `verify-full` sets it. Not a YAML parser (there is none in the repo): steps are cut at `      - `, a name inside a comment is not at the start of a line, and the step
 * that holds the variable is asked for its `run:`.
 */
export const gateShardsSet = text => {
  const steps = text.split(/\n(?= {6}- )/)
  // The steps that run the gate: `npm run gate` and, in the job that survives a failed Chromium install, `npm run gate:browserless` (scripts/gate-mode.mjs). Every one of them must set
  // the variable, to the same positive integer: a browserless gate that lost it would run the whole mutation suite in-process (or, with no shards, skip the row).
  const runOf = st => /^\s+run:[ \t]*(.*)$/m.exec(st)?.[1].trim()
  const gates = steps.filter(st => runOf(st) === 'npm run gate')
  const browserless = steps.filter(st => runOf(st) === 'npm run gate:browserless')
  const holders = steps.filter(st => /^\s+GATE_MUTATION_SHARDS:/m.test(st))
  if (holders.length === 0) return { ok: false, why: 'no step sets GATE_MUTATION_SHARDS' }
  if (gates.length === 0) return { ok: false, why: `no step runs npm run gate (the step that sets GATE_MUTATION_SHARDS runs ${JSON.stringify(runOf(holders[0]) ?? '(nothing)')})` }
  if (gates.length > 1) return { ok: false, why: `${gates.length} steps run npm run gate (wanted one)` }
  if (browserless.length > 1) return { ok: false, why: `${browserless.length} steps run npm run gate:browserless (wanted at most one)` }
  const values = []
  for (const st of [...gates, ...browserless]) {
    if (!/^\s+GATE_MUTATION_SHARDS:/m.test(st)) return { ok: false, why: `the step that runs ${JSON.stringify(runOf(st))} does not set GATE_MUTATION_SHARDS` }
    const value = /^\s+GATE_MUTATION_SHARDS:[ \t]*['"]?([^'"\n#]*?)['"]?[ \t]*(?:#.*)?$/m.exec(st)?.[1] ?? ''
    if (!/^[1-9]\d*$/.test(value)) return { ok: false, why: `GATE_MUTATION_SHARDS is ${JSON.stringify(value)} on the step that runs ${JSON.stringify(runOf(st))}, not a positive integer` }
    values.push(value)
  }
  if (new Set(values).size > 1) return { ok: false, why: `the gate steps set GATE_MUTATION_SHARDS to different values (${values.join(', ')})` }
  const stray = holders.filter(st => !gates.includes(st) && !browserless.includes(st))
  if (stray.length > 0) return { ok: false, why: `a step that does not run the gate sets GATE_MUTATION_SHARDS (it runs ${JSON.stringify(runOf(stray[0]) ?? '(nothing)')})` }
  return { ok: true, why: '' }
}

/**
 * How long `verify-full` lets a shard job run, in minutes: the `timeout-minutes` of the job named "mutation shard ...". `{ ok, minutes, why }`.
 *
 * The gate's wait for the shards (`mutation-await.mjs`) counts polls, and a shard that is still inside its cap when the polls are spent is reported as one that never uploaded: a
 * failure of the gate on a run in which nothing was wrong. Measured 2026-11-06 (docs/GATE-TIMING.md): one shard alone on the idle dev container took 43 minutes, and the wait was
 * 40. Not a YAML parser (there is none in the repo): jobs are cut at a two-space key with nothing after the colon, the job is the one whose four-space `name:` starts "mutation shard",
 * and only a four-space `timeout-minutes:` counts, so a comment or a step's own timeout is not the job's.
 */
export const shardJobCap = text => {
  const jobs = text.split(/\n(?= {2}[A-Za-z_][\w-]*:[ \t]*(?:#.*)?\n)/)
  const holders = jobs.filter(j => /^ {4}name:[ \t]*mutation shard\b/m.test(j))
  if (holders.length !== 1) return { ok: false, minutes: NaN, why: `${holders.length} jobs are named "mutation shard ..." (wanted one)` }
  const m = /^ {4}timeout-minutes:[ \t]*(\d+)[ \t]*(?:#.*)?$/m.exec(holders[0])
  if (!m) return { ok: false, minutes: NaN, why: 'the shard job sets no timeout-minutes of its own, so no wait can be shown to outlast it' }
  return { ok: true, minutes: Number(m[1]), why: '' }
}

/** Is a wait of `attempts` polls `intervalS` seconds apart at least as long as a shard job may run? `{ ok, why }` */
export const waitOutlastsShards = (text, attempts, intervalS) => {
  const cap = shardJobCap(text)
  if (!cap.ok) return { ok: false, why: cap.why }
  const wait = attempts * intervalS / 60
  if (wait >= cap.minutes) return { ok: true, why: '' }
  return { ok: false, why: `the gate gives up on the shards after ${wait} minutes (${attempts} polls of ${intervalS} s) but a shard job may run for ${cap.minutes}: a shard still inside its cap would be reported as one that never uploaded` }
}

/**
 * Do the places that hold the shard count of `verify-full.yml` say the same number? `{ ok, n, why }`.
 *
 * The count is written in six places and nothing read them together: the matrix of the shard job (`index: [1, ..., N]`), the job's name (`of N`, read by mutation-await.mjs to tell a shard that finished
 * without uploading from one that is still running), the action's `of:` (the slice each job cuts), the artifact name (`mutation-shard-i-of-N`, which the gate's wait looks for), and `GATE_MUTATION_SHARDS` on the two
 * gate steps (the number of artifacts the merge demands). One left behind when the count changes (2026-12-15: eight to sixteen) makes a gate that waits for artifacts no job uploads, or merges a table with holes, and
 * says so only at the end of a run of two hours. Not a YAML parser, as above: the shard job is the one whose four-space `name:` starts "mutation shard", and a comment is not at the start of a line.
 */
export const shardCountsAgree = text => {
  const jobs = text.split(/\n(?= {2}[A-Za-z_][\w-]*:[ \t]*(?:#.*)?\n)/)
  const holders = jobs.filter(j => /^ {4}name:[ \t]*mutation shard\b/m.test(j))
  if (holders.length !== 1) return { ok: false, n: NaN, why: `${holders.length} jobs are named "mutation shard ..." (wanted one)` }
  const job = holders[0]
  const matrix = /^ {8}index:[ \t]*\[([^\]]*)\]/m.exec(job)
  if (!matrix) return { ok: false, n: NaN, why: 'the shard job has no `index: [...]` matrix' }
  const idx = matrix[1].split(',').map(x => x.trim())
  const n = idx.length
  if (!idx.every((x, k) => x === String(k + 1))) return { ok: false, n, why: `the matrix is not 1 to ${n} with no gap: [${idx.join(', ')}]` }
  const found = {
    'the job name': [...job.matchAll(/^ {4}name:[ \t]*mutation shard \$\{\{ matrix\.index \}\} of (\S+)[ \t]*$/gm)].map(m => m[1]),
    'the action\'s `of:`': [...job.matchAll(/^[ \t]+of:[ \t]*(\S+)[ \t]*$/gm)].map(m => m[1]),
    'the artifact name': [...job.matchAll(/^[ \t]+artifact:[ \t]*mutation-shard-\$\{\{ matrix\.index \}\}-of-(\S+)[ \t]*$/gm)].map(m => m[1]),
    'GATE_MUTATION_SHARDS': [...text.matchAll(/^[ \t]+GATE_MUTATION_SHARDS:[ \t]*['"]?([^'"\s#]*)['"]?/gm)].map(m => m[1]),
  }
  for (const [what, values] of Object.entries(found)) {
    if (values.length === 0) return { ok: false, n, why: `${what} is not there to read` }
    const off = values.find(v => v !== String(n))
    if (off !== undefined) return { ok: false, n, why: `${what} says ${JSON.stringify(off)} and the matrix lists ${n} shards` }
  }
  return { ok: true, n, why: '' }
}

if (isMain(import.meta.url) && process.argv.includes('--self-test')) {
  const { check, summarize } = createChecks()
  const work = mkdtempSync(join(tmpdir(), 'sharded-row-'))
  const mark = name => join(work, name)
  const stub = (code, marker) => `node -e "${marker ? `require('fs').writeFileSync(process.env.${marker}, 'ran');` : ''}process.exit(${code})"`
  const run = (shards, awaitCmd, mergeCmd) => {
    const before = failures.length
    const r = shardedSuite(shards, awaitCmd, mergeCmd)
    return { r, failed: failures.length - before }
  }
  try {
    process.env.AWAIT_MARK = mark('await'); process.env.MERGE_MARK = mark('merge')

    let x = run('8', stub(1, 'AWAIT_MARK'), stub(0, 'MERGE_MARK'))
    check('MUTATION: the wait failing fails the row, and the merge is not run on nothing', x.r === false && existsSync(mark('await')) && !existsSync(mark('merge')), JSON.stringify(x))
    rmSync(mark('await'), { force: true })

    x = run('8', stub(0, 'AWAIT_MARK'), stub(1, 'MERGE_MARK'))
    check('MUTATION: the merge refusing fails the row', x.r === false && existsSync(mark('await')) && existsSync(mark('merge')), JSON.stringify(x))
    rmSync(mark('await'), { force: true }); rmSync(mark('merge'), { force: true })

    x = run('8', stub(0, 'AWAIT_MARK'), stub(0, 'MERGE_MARK'))
    check('MUTATION: both passing passes the row, and the merge really ran (a row that skipped it would look the same)', x.r === true && existsSync(mark('await')) && existsSync(mark('merge')), JSON.stringify(x))

    for (const bad of ['', '0', '8x', ' 8', '-1', '08.5', undefined]) {
      x = run(bad, stub(0), stub(0))
      check(`MUTATION: a shard count of ${JSON.stringify(bad)} fails the row and says so`, x.r === false && x.failed === 1, JSON.stringify(x))
    }

    // A shard file left by an earlier run of the same commit must not be there when the wait starts.
    const dir = join(tmpdir(), 'mutation-shards')
    mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'mutation-shard-1-of-8.json'), '{"stale":true}')
    const emptyDirAwait = `node -e "const fs=require('fs');const d=process.argv[1];process.exit(fs.existsSync(d)&&fs.readdirSync(d).length?1:0)"`
    x = run('8', emptyDirAwait, stub(0))
    check('MUTATION: the shard directory is emptied before the wait, so a stale file is never read as this run\'s', x.r === true, JSON.stringify(x))

    // The row itself must still be wired to the real scripts and the environment variable.
    const src = String(rows.find(r => r.name === ROW)?.run ?? '')
    check('MUTATION: the row is wired to the shard branch: GATE_MUTATION_SHARDS, shardedSuite, the real await and merge scripts',
      /GATE_MUTATION_SHARDS/.test(src) && /shardedSuite\(/.test(src) && /scripts\/mutation-await\.mjs/.test(src) && /scripts\/mutation-merge\.mjs/.test(src), src.slice(0, 300))
    check('MUTATION: the unset branch still runs the in-process suite and the known-survivor half is still there',
      /=== undefined/.test(src) && /ok\('node scripts\/mutation-check\.mjs'\)/.test(src) && /fails\('node scripts\/mutation-check\.mjs --only known-survivor'\)/.test(src), src.slice(0, 300))

    // The workflow side: where the variable is set. Stand-in workflows for each way it can be wrong, and the real file.
    const STEP = (env, run = 'npm run gate') => `jobs:\n  full:\n    steps:\n      - name: Build\n        run: npm run build\n\n      - name: Gate\n${env}        run: ${run}\n`
    const SETS = [
      ['set to 8 on the gate step', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n          GITHUB_TOKEN: x\n"), true],
      ['set to 12 without quotes', STEP('        env:\n          GATE_MUTATION_SHARDS: 12\n'), true],
      ['set to "3" in double quotes, with a trailing comment', STEP('        env:\n          GATE_MUTATION_SHARDS: "3" # shards\n'), true],
      ['not set at all', STEP(''), false],
      ['named only in a comment', STEP("        env:\n          # GATE_MUTATION_SHARDS: '8'\n          GITHUB_TOKEN: x\n"), false],
      ['empty', STEP("        env:\n          GATE_MUTATION_SHARDS: ''\n"), false],
      ['zero', STEP("        env:\n          GATE_MUTATION_SHARDS: '0'\n"), false],
      ['not a number', STEP("        env:\n          GATE_MUTATION_SHARDS: 'eight'\n"), false],
      ['a number with a suffix', STEP("        env:\n          GATE_MUTATION_SHARDS: '8x'\n"), false],
      ['set on a step that does not run the gate', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n", 'npm run build'), false],
      ['the browserless gate sets it to the same number', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Gate without a browser\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run gate:browserless\n", true],
      ['only a browserless gate, no gate (the full run would have nothing that reads the shards)', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n", 'npm run gate:browserless'), false],
      ['the browserless gate does not set it', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Gate without a browser\n        run: npm run gate:browserless\n", false],
      ['the browserless gate sets it to another number', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Gate without a browser\n        env:\n          GATE_MUTATION_SHARDS: '4'\n        run: npm run gate:browserless\n", false],
      ['the browserless gate sets it to nothing', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Gate without a browser\n        env:\n          GATE_MUTATION_SHARDS: ''\n        run: npm run gate:browserless\n", false],
      ['two browserless gates', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: A\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run gate:browserless\n\n      - name: B\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run gate:browserless\n", false],
      ['a step that is no gate sets it beside the gate', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Other\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run build\n", false],
      ['set on two steps that both run the gate', STEP("        env:\n          GATE_MUTATION_SHARDS: '8'\n") + "\n      - name: Gate again\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run gate\n", false],
    ]
    const offSets = SETS.filter(([, text, want]) => gateShardsSet(text).ok !== want)
    check(`MUTATION: the workflow sets GATE_MUTATION_SHARDS to a positive integer on the step that runs the gate, for ${SETS.length} stand-in workflows (${SETS.filter(x => x[2]).length} do, ${SETS.filter(x => !x[2]).length} do not: unset, a comment, empty, zero, text, a suffix, the wrong step, two steps)`,
      offSets.length === 0, offSets.map(([what, text]) => `${what}: ${JSON.stringify(gateShardsSet(text))}`).join(' / '))
    const real = gateShardsSet(readFileSync(WORKFLOW, 'utf8'))
    check(`MUTATION: ${WORKFLOW} sets GATE_MUTATION_SHARDS on the step that runs the gate (checked: 1 workflow file)`, real.ok, real.why)

    // The count is the same in every place that holds it. Stand-in workflows for each place going wrong, then the real file.
    const WF = (n, o = {}) => `jobs:\n  shard:\n    name: mutation shard \${{ matrix.index }} of ${o.name ?? n}\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        index: [${(o.idx ?? Array.from({ length: n }, (_, k) => k + 1)).join(', ')}]\n    steps:\n      - uses: ./.github/actions/mutation-shard\n        with:\n          of: ${o.of ?? n}\n          artifact: mutation-shard-\${{ matrix.index }}-of-${o.art ?? n}\n${o.extra ?? ''}  full:\n    steps:\n      - name: gate\n        env:\n          GATE_MUTATION_SHARDS: '${o.env ?? n}'\n${o.env2 ?? ''}        run: npm run gate\n`
    const COUNTS = [
      ['eight in every place', WF(8), true],
      ['sixteen in every place', WF(16), true],
      ['a comment with another number is not a place', WF(16, { extra: "# GATE_MUTATION_SHARDS: '99' and of: 3\n" }), true],
      ['a matrix one short of the count the rest say', WF(16, { idx: Array.from({ length: 15 }, (_, k) => k + 1) }), false],
      ['a matrix with a gap (1, 2, 4)', WF(3, { idx: [1, 2, 4] }), false],
      ['the job name left at the old count', WF(16, { name: 8 }), false],
      ['the action\'s `of:` left at the old count', WF(16, { of: 8 }), false],
      ['the artifact name left at the old count', WF(16, { art: 8 }), false],
      ['the gate step left at the old count', WF(16, { env: 8 }), false],
      ['a second gate step left at the old count', WF(16, { env2: '', env: 16 }).replace("        run: npm run gate\n", "        run: npm run gate\n      - name: browserless\n        env:\n          GATE_MUTATION_SHARDS: '8'\n        run: npm run gate:browserless\n"), false],
      ['no shard job at all', 'jobs:\n  full:\n    runs-on: ubuntu-latest\n', false],
    ]
    const offCounts = COUNTS.filter(([, text, want]) => shardCountsAgree(text).ok !== want)
    check(`MUTATION: the shard count is the same in the matrix, the job name, \`of:\`, the artifact name and both gate steps, for ${COUNTS.length} stand-in workflows (${COUNTS.filter(x => x[2]).length} agree, ${COUNTS.filter(x => !x[2]).length} do not: each place left behind, a gap in the matrix, a gate step left behind, no shard job)`,
      offCounts.length === 0, offCounts.map(([what, text]) => `${what}: ${JSON.stringify(shardCountsAgree(text))}`).join(' / '))
    const counts = shardCountsAgree(readFileSync(WORKFLOW, 'utf8'))
    check(`MUTATION: ${WORKFLOW} holds one shard count in every place (${counts.n} shards; checked: 1 workflow file)`, counts.ok, counts.why)

    // The wait against the shard jobs' cap. Stand-in workflows for each way the reading can go wrong, then the real file with the options the command really uses.
    const JOBS = (cap, extra = '') => `jobs:\n  full:\n    runs-on: ubuntu-latest\n    timeout-minutes: 240\n\n  shard:\n    name: mutation shard \${{ matrix.index }} of 8\n    runs-on: ubuntu-latest\n${extra}${cap}    strategy:\n      fail-fast: false\n`
    const CAP90 = '    timeout-minutes: 90\n'
    const WAITS = [
      ['a wait longer than the cap', JOBS(CAP90), 200, 30, true],
      ['a wait exactly the cap', JOBS(CAP90), 180, 30, true],
      ['a wait one poll short of the cap', JOBS(CAP90), 179, 30, false],
      ['the wait that was in force, 80 polls of 30 s, against a 90 minute cap', JOBS(CAP90), 80, 30, false],
      ['a cap in a comment does not count (the comment says 500, the job says 90)', JOBS(CAP90, '    # timeout-minutes: 500\n'), 200, 30, true],
      ['a timeout on a step does not count (the step says 500, the job says 90)', JOBS(CAP90, '    steps:\n      - run: x\n        timeout-minutes: 500\n'), 200, 30, true],
      ['the first timeout-minutes in the file is the full job\'s 240, not the shard\'s 90', JOBS(CAP90), 200, 30, true],
      ['no timeout on the shard job (the full job has one) cannot be outlasted', JOBS(''), 10000, 30, false],
      ['two jobs named mutation shard are ambiguous', JOBS(CAP90) + '\n  shard2:\n    name: mutation shard two\n    timeout-minutes: 90\n', 200, 30, false],
    ]
    const offWaits = WAITS.filter(([, text, a, i, want]) => waitOutlastsShards(text, a, i).ok !== want)
    check(`MUTATION: the gate's wait outlasts a shard job's cap, for ${WAITS.length} stand-in workflows (${WAITS.filter(x => x[4]).length} do, ${WAITS.filter(x => !x[4]).length} do not: one poll short, the old 80 polls, no cap, two shard jobs)`,
      offWaits.length === 0, offWaits.map(([what, text, a, i]) => `${what}: ${JSON.stringify(waitOutlastsShards(text, a, i))}`).join(' / '))
    const opts = optionsOf(['node', 'mutation-await.mjs', 'dir', '--of', '8'])
    const outlasts = waitOutlastsShards(readFileSync(WORKFLOW, 'utf8'), opts.attempts, opts.interval)
    check(`MUTATION: the wait mutation-await.mjs really uses (${opts.attempts} polls of ${opts.interval} s, with no --attempts or --interval given) outlasts the shard job cap in ${WORKFLOW} (checked: 1 workflow file)`, outlasts.ok, outlasts.why)
    check('MUTATION: the options come from the flags when they are given, so a caller that passes --attempts is not read as the default',
      optionsOf(['node', 'x', 'd', '--of', '8', '--attempts', '7', '--interval', '2']).attempts === 7 && optionsOf(['node', 'x', 'd', '--of', '8', '--attempts', '7', '--interval', '2']).interval === 2)
  } finally {
    delete process.env.AWAIT_MARK; delete process.env.MERGE_MARK
    rmSync(work, { recursive: true, force: true })
    rmSync(join(tmpdir(), 'mutation-shards'), { recursive: true, force: true })
  }
  finish(summarize())
} else if (isMain(import.meta.url)) {
  console.error('usage: node scripts/sharded-row-check.mjs --self-test')
  process.exit(2)
}
