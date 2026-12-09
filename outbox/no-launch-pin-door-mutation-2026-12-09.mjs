#!/usr/bin/env node
// The nine mutation rows of the no-launch pin's door (`--pin-only`, .githooks/pre-commit, 2026-12-09), each run by hand over a scratch copy, because the gate's own run of them
// builds the F# project around every row and this sandbox does not run `dotnet fable`. What the gate runs for a row is `expect` over the mutated file, and exactly that is run here.
//
//   node outbox/no-launch-pin-door-mutation-2026-12-09.mjs [--out FILE]      (from the repository root; needs the build/ and node_modules/ of this checkout, which the copies link to)
//
// WHAT IT DOES, per scenario: a `git worktree` of HEAD in /tmp, the four files this work changed copied over it from the working tree (scripts/no-launch-check.mjs, scripts/mutation-check.mjs,
// .githooks/pre-commit, package.json), `build/` and `node_modules/` linked in. A row's `find` and `replace` are READ FROM THE TABLE in scripts/mutation-check.mjs (the row as committed, not a retyped copy),
// the `find` is asserted to occur exactly once in the row's file and the mutated text is asserted to differ from the original BEFORE the row's `expect` command runs. A control (the same command, nothing mutated)
// runs first for each of the two commands; a row is judged on the check labels that are FAIL in the mutant and not in the control.
//
// DECLARED BEFORE THE FIRST RUN (it was not written anywhere before the run): the check labels each row must turn red, below. A row is AS DECLARED when the set of declared labels that turned red is exactly the
// declared set, no other label turned red, and the `expect` command exited non-zero (which is what the gate counts as caught). Anything else is NOT AS DECLARED and the run exits 1.
//
//   no-launch-check-pin-only-size-ignored              A B C      the size clause deleted: the three sizes, the empty list and the real entry over a list of another size
//   no-launch-check-pin-only-failed-guard-reads-ok     B          a guard that exited 1 behind a list of the pinned size, and one that did not start
//   no-launch-check-pin-only-not-a-list-reads-ok       B          an object and a string as long as the pin
//   no-launch-check-pin-only-exit-not-set              C          the entry exits 0 whatever the verdict
//   no-launch-check-pin-only-unread-listing-passes     C          a listing file that cannot be read passes
//   no-launch-check-pin-only-does-not-ask-the-guard    D          the entry asks the guard for its verdict and not for its list
//   hook-drops-the-no-launch-pin-line                  H          the line is not in the hook
//   hook-exits-before-the-no-launch-pin-line           H X        the hook ends above the line, so it never prints "pre-commit: ok" either, which the anchors line's clause X also asks of it
//   hook-swallows-the-no-launch-pin-failure            H          errexit off above the line
//
// the labels:   A THE DOOR ASKS THE PIN OF THE LIST   B ...AND A GUARD THAT DID NOT GIVE A LIST   C THE REAL ENTRY, `--pin-only --listing FILE`   D THE REAL ENTRY OVER THE REAL GUARD
//               H THE PRE-COMMIT HOOK ASKS THE NO-LAUNCH PIN   X THE HOOK ASKS FOR THAT SCRIPT AND STOPS WHEN IT FAILS
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LABELS = {
  A: 'THE DOOR ASKS THE PIN OF THE LIST',
  B: '...AND A GUARD THAT DID NOT GIVE A LIST',
  C: 'THE REAL ENTRY, `--pin-only --listing FILE`',
  D: 'THE REAL ENTRY OVER THE REAL GUARD',
  H: 'THE PRE-COMMIT HOOK ASKS THE NO-LAUNCH PIN',
  X: 'THE HOOK ASKS FOR THAT SCRIPT AND STOPS WHEN IT FAILS',
}
const NOLAUNCH = 'node scripts/no-launch-check.mjs --self-test', MUTCHECK = 'node scripts/mutation-check.mjs --self-test'
export const DECLARED = [
  ['no-launch-check-pin-only-size-ignored', 'ABC'],
  ['no-launch-check-pin-only-failed-guard-reads-ok', 'B'],
  ['no-launch-check-pin-only-not-a-list-reads-ok', 'B'],
  ['no-launch-check-pin-only-exit-not-set', 'C'],
  ['no-launch-check-pin-only-unread-listing-passes', 'C'],
  ['no-launch-check-pin-only-does-not-ask-the-guard', 'D'],
  ['hook-drops-the-no-launch-pin-line', 'H'],
  ['hook-exits-before-the-no-launch-pin-line', 'HX'],
  ['hook-swallows-the-no-launch-pin-failure', 'H'],
]
const CHANGED = ['scripts/no-launch-check.mjs', 'scripts/mutation-check.mjs', '.githooks/pre-commit', 'package.json']

/** A row of the table in scripts/mutation-check.mjs, by id: the object literal between its opening brace and the closing brace that follows its `expect`. */
export function rowOf(tableText, id) {
  const at = [...tableText.matchAll(new RegExp(`\\bid: ['"]${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`, 'g'))]
  if (at.length !== 1) throw new Error(`row ${id}: ${at.length} occurrence(s) of its id in scripts/mutation-check.mjs, not 1`)
  const start = tableText.lastIndexOf('\n  {\n', at[0].index) + 1
  const end = tableText.indexOf('\n  },', at[0].index) + 4
  if (start < 1 || end < 5) throw new Error(`row ${id}: its braces were not found`)
  return new Function(`return ${tableText.slice(start, end).trim().replace(/,$/, '')}`)()
}

const run = (cmd, cwd) => new Promise(done => {
  const t0 = Date.now()
  const c = spawn('bash', ['-c', cmd], { cwd, env: process.env })
  let out = '', err = ''
  c.stdout.on('data', d => { out += d }); c.stderr.on('data', d => { err += d })
  c.on('close', exit => done({ exit, out, err, seconds: (Date.now() - t0) / 1000 }))
})
const failsOf = out => out.split('\n').filter(l => l.startsWith('FAIL  ') && !/checks passed/.test(l)).map(l => l.slice(6))
const summaryOf = out => (out.match(/^(\d+)\/(\d+) checks passed/m) ?? []).slice(1).map(Number)

let serial = 0
async function inCopy(label, fn) {
  const dir = `/tmp/pin-door-${process.pid}-${serial++}`
  spawnSync('git', ['worktree', 'add', '--detach', dir, 'HEAD'], { cwd: ROOT, encoding: 'utf8' })
  try {
    if (!existsSync(join(dir, 'scripts'))) throw new Error(`${label}: the worktree was not made`)
    for (const f of CHANGED) copyFileSync(join(ROOT, f), join(dir, f))
    for (const d of ['build', 'node_modules']) if (existsSync(join(ROOT, d))) symlinkSync(join(ROOT, d), join(dir, d))
    return await fn(dir)
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: ROOT, encoding: 'utf8' })
    rmSync(dir, { recursive: true, force: true })
  }
}

async function main() {
  const lines = []
  const say = l => { lines.push(l); console.log(l) }
  const outAt = process.argv.indexOf('--out')
  const table = readFileSync(join(ROOT, 'scripts', 'mutation-check.mjs'), 'utf8')
  const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim()
  say(`# no-launch pin door: nine rows by hand, ${new Date().toISOString()}. Scratch copies of HEAD ${head} with the four changed files overlaid; the rows are read from the table in scripts/mutation-check.mjs.`)
  say('')
  const controls = {}
  say('## controls: the expect commands over the unmutated copy')
  for (const [name, cmd] of [['no-launch', NOLAUNCH], ['mutation-check', MUTCHECK]]) {
    controls[name] = await inCopy(`control ${name}`, dir => run(cmd, dir))
    const [pass, total] = summaryOf(controls[name].out)
    say(`${name.padEnd(15)} exit=${controls[name].exit}  ${pass}/${total} checks passed  ${controls[name].seconds.toFixed(1)} s  FAIL labels: ${failsOf(controls[name].out).length}  stderr ${controls[name].err.length} bytes`)
  }
  say('')
  say('## rows')
  const results = []
  let next = 0
  const worker = async () => {
    while (next < DECLARED.length) {
      const [id, declared] = DECLARED[next++]
      const row = rowOf(table, id)
      const control = row.expect === NOLAUNCH ? controls['no-launch'] : row.expect === MUTCHECK ? controls['mutation-check'] : null
      if (!control) { results.push({ id, declared, problem: `the row's expect is ${row.expect}, which is neither command this harness has a control for` }); continue }
      const r = await inCopy(id, async dir => {
        const file = join(dir, row.file)
        const original = readFileSync(file, 'utf8')
        const occurrences = original.split(row.find).length - 1
        if (occurrences !== 1) return { problem: `the anchor occurs ${occurrences} time(s) in ${row.file}, not 1` }
        const mutated = original.replace(row.find, () => row.replace)
        if (mutated === original) return { problem: 'the mutated text equals the original' }
        writeFileSync(file, mutated)
        if (readFileSync(file, 'utf8') === original) return { problem: 'the file on disk did not change' }
        const ran = await run(row.expect, dir)
        return { ran, changed: `${row.file}: ${original.length} -> ${mutated.length} characters` }
      })
      results.push({ id, declared, row, control, ...r })
    }
  }
  await Promise.all([worker(), worker(), worker()])
  let asDeclared = 0
  for (const [id, declared] of DECLARED) {
    const r = results.find(x => x.id === id)
    if (r.problem) { say(`${id}  NOT AS DECLARED  ${r.problem}`); continue }
    const controlFails = new Set(failsOf(r.control.out))
    const fresh = failsOf(r.ran.out).filter(l => !controlFails.has(l))
    const red = Object.keys(LABELS).filter(k => fresh.some(l => l.startsWith(LABELS[k]))).join('')
    const stray = fresh.filter(l => !Object.values(LABELS).some(p => l.startsWith(p)))
    const ok = [...red].sort().join('') === [...declared].sort().join('') && stray.length === 0 && r.ran.exit !== 0
    if (ok) asDeclared++
    const [pass, total] = summaryOf(r.ran.out)
    say(`${id}  ${ok ? 'AS DECLARED' : 'NOT AS DECLARED'}`)
    say(`      declared red: ${[...declared].join(' ')}   observed red: ${[...red].join(' ') || '(none)'}   expect exited ${r.ran.exit}   ${pass}/${total} checks passed   ${r.ran.seconds.toFixed(1)} s   ${r.changed}${r.ran.err ? `   stderr ${r.ran.err.length} bytes` : ''}`)
    if (!pass) say(`      NO SUMMARY LINE in the command's stdout; the last 300 characters of it, then of its stderr: ${JSON.stringify(r.ran.out.slice(-300))} / ${JSON.stringify(r.ran.err.slice(-300))}`)
    if (stray.length) say(`      FAIL labels outside the declared names: ${stray.map(l => l.slice(0, 120)).join(' | ')}`)
  }
  say('')
  say(`coverage: ${asDeclared} of ${DECLARED.length} rows as declared; each row's anchor occurred once and changed the file before its expect command ran; the control of each command is above.`)
  say('NOT covered: the gate\'s own run of a row (it rebuilds the F# project around each, which this sandbox does not run), and the hook as git runs it (a commit, not a bash run of the file).')
  if (outAt !== -1) writeFileSync(process.argv[outAt + 1], lines.join('\n') + '\n')
  process.exitCode = asDeclared === DECLARED.length ? 0 : 1
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
