// What changes the length of the browser guard's list, and does the browser guard itself notice?
//
// The pin check at the door (`check:no-launch-pin`) compares `python3 scripts/check-browser-gate.py --plain-commands` with
// EXPECTED_COMMANDS. The question for where it belongs in the hook is which edits move that list. This asks it of one scratch
// worktree at 0b6e9c59 (main before the door, list 76, pin 76), one edit at a time, and for each edit prints the list's
// length, the commands added to it or taken out of it, and the exit status of the browser guard's own run over the real tree
// (`python3 scripts/check-browser-gate.py`), which the hook runs on every commit BEFORE the pin line.
//
// DECLARED BEFORE THE FIRST RUN (list length / browser guard exit):
//   E0  no edit                                                                              76 / 0
//   E1  verify.yml: a step running a self-test the list does not hold, after the install     77 / 0   (the 2026-12-09 incident's kind)
//   E2  chart-stroke-probe.yml: its self-test step runs `--help` instead                      75 / 0
//   E3  scripts/axis-check.mjs, an entry script of a listed command: a browser launch added   75 / non-zero   (a guess: the guard reads the script's text, so the step should read as a browser step and leave the list)
//   E4  package.json: the alias `check:no-launch` loses its `--self-test` half                75 / 0
//   E5  scripts/check-browser-gate.py: READONLY_MODES gains `scripts/no-launch-check.mjs`     77 / 0   (a table of the guard's own)
// A row whose measured pair differs from its declaration is printed NOT AS DECLARED and is the finding.
//
// FIRST RUN, 2026-12-09T09:22Z (outbox/no-launch-pin-list-inputs-first-run-2026-12-09.txt): E2 and E3 were NOT AS DECLARED.
//   E2  the list fell to 75 as declared, but the browser guard went red (exit 1). Its problem line: `.github/workflows/
//       chart-stroke-probe.yml:61: 1 step(s) after the install are not certain to run when it fails and are not shown to
//       need a browser, but the annotation says 2`. The count of such steps fell from the annotated 2 to 1 when one of them
//       stopped being a self-test. The declared exit, 0, was wrong: a workflow edit that moves the list can also turn the
//       guard red, here by moving a count the site's annotation pins.
//   E3  the list stayed at 76 and the guard stayed green (exit 0). The declared guess was wrong: a `--self-test` step is a
//       claim the guard does not check by reading (its docstring says so, and scripts/no-launch-check.mjs measures it under a
//       trap), so an entry script's text moves neither the list nor the guard's verdict.
// Re-runs are judged against those first-run pairs (the "first" column), so a change in the guard's behaviour reads as NOT AS
// FIRST MEASURED; the declarations above stay as they were written.
//
// Each edit asserts its anchor occurs exactly once and that the file changed before anything is measured, and the tree is
// restored and asserted clean before the next. Nothing is edited in the tree this is run from, and nothing is pushed.
//
// Run from the repo root:  node outbox/no-launch-pin-list-inputs-2026-12-09.mjs [--out <file>]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const repo = process.cwd()
const run = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 })
const must = (cwd, args) => {
  const r = run(cwd, 'git', args)
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} exited ${r.status}: ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
  return r.stdout
}
const at = process.argv.indexOf('--out')
const lines = []
const say = s => { console.log(s); lines.push(s) }

const BASE = must(repo, ['rev-parse', '--verify', '0b6e9c59^{commit}']).trim()
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-list-inputs-'))
fs.rmSync(dir, { recursive: true })
must(repo, ['worktree', 'add', '--detach', dir, BASE])

const edit = (file, find, replace) => ({ file, find, replace })
const append = (file, text) => ({ file, append: text })
const final = '      - name: Install Chromium did not succeed, so the steps that need a browser were skipped\n'
const scenarios = [
  { id: 'E0', what: 'no edit', edits: [], declared: { listed: 76, gate: 'zero' }, first: { listed: 76, gate: 'zero' } },
  { id: 'E1', what: 'verify.yml: a step running a self-test the list does not hold, after the install',
    edits: [edit('.github/workflows/verify.yml', final, `      - name: scratch step for the list-inputs probe\n        run: node scripts/boundary-reachable-check.mjs --self-test\n${final}`)],
    declared: { listed: 77, gate: 'zero' }, first: { listed: 77, gate: 'zero' } },
  { id: 'E2', what: 'chart-stroke-probe.yml: its self-test step runs --help instead',
    edits: [edit('.github/workflows/chart-stroke-probe.yml', 'run: node outbox/chart-stroke-probe-2026-12-08.mjs --self-test', 'run: node outbox/chart-stroke-probe-2026-12-08.mjs --help')],
    declared: { listed: 75, gate: 'zero' }, first: { listed: 75, gate: 'nonzero' } },
  { id: 'E3', what: 'scripts/axis-check.mjs (an entry script of a listed command): a browser launch added',
    edits: [append('scripts/axis-check.mjs', "\nimport('playwright').then(p => p.chromium.launch())\n")],
    declared: { listed: 75, gate: 'nonzero' }, first: { listed: 76, gate: 'zero' } },
  { id: 'E4', what: 'package.json: the alias check:no-launch loses its --self-test half',
    edits: [edit('package.json', '"check:no-launch": "node scripts/no-launch-check.mjs --self-test && node scripts/no-launch-check.mjs"', '"check:no-launch": "node scripts/no-launch-check.mjs"')],
    declared: { listed: 75, gate: 'zero' }, first: { listed: 75, gate: 'zero' } },
  { id: 'E5', what: 'scripts/check-browser-gate.py: READONLY_MODES gains scripts/no-launch-check.mjs',
    edits: [edit('scripts/check-browser-gate.py', 'READONLY_MODES = {', 'READONLY_MODES = {"scripts/no-launch-check.mjs": ("*",), ')],
    declared: { listed: 77, gate: 'zero' }, first: { listed: 77, gate: 'zero' } },
]

const listOf = () => {
  const r = run(dir, 'python3', ['scripts/check-browser-gate.py', '--plain-commands'])
  if (r.status !== 0) throw new Error(`--plain-commands exited ${r.status}: ${(r.stderr || '').trim().slice(0, 300)}`)
  return JSON.parse(r.stdout).map(e => e.cmd.join(' '))
}
const gateOf = () => {
  const r = run(dir, 'python3', ['scripts/check-browser-gate.py'])
  const out = `${r.stdout || ''}${r.stderr || ''}`.trimEnd().split('\n')
  const at = out.findIndex(l => /^FAIL:/.test(l))
  return { status: r.status, last: (at > -1 ? `${out[at].trim()} ${(out[at + 1] || '').trim()}` : out[out.length - 1] || '').trim().slice(0, 330) }
}

let wrong = 0
try {
  say(`# what changes the browser guard's list: one scratch worktree at ${BASE.slice(0, 8)}, one edit at a time, ${new Date().toISOString()}`)
  const base = listOf()
  say(`baseline list: ${base.length} commands`)
  say('')
  const rows = []
  for (const s of scenarios) {
    for (const e of s.edits) {
      const p = path.join(dir, e.file)
      const was = fs.readFileSync(p, 'utf8')
      if (e.append === undefined) {
        const n = was.split(e.find).length - 1
        if (n !== 1) throw new Error(`${s.id}: the anchor occurs ${n} times in ${e.file} (it must occur once): ${e.find.slice(0, 80)}`)
      }
      const now = e.append === undefined ? was.replace(e.find, () => e.replace) : was + e.append
      if (now === was) throw new Error(`${s.id}: the edit changed nothing in ${e.file}`)
      fs.writeFileSync(p, now)
    }
    const list = listOf()
    const gate = gateOf()
    const added = list.filter(c => !base.includes(c))
    const removed = base.filter(c => !list.includes(c))
    const matches = d => list.length === d.listed && (d.gate === 'zero' ? gate.status === 0 : gate.status !== 0)
    const as = matches(s.declared)
    const asFirst = matches(s.first)
    if (!asFirst) wrong++
    rows.push({ s, list, gate, added, removed, as, asFirst })
    must(dir, ['checkout', '--', '.'])
    if (must(dir, ['status', '--porcelain']).trim() !== '') throw new Error(`${s.id}: the tree was not restored`)
  }
  say('| edit | list | added to the list | taken out of the list | browser guard exit | pin 76 vs list | as declared | as first measured |')
  say('|---|---|---|---|---|---|---|---|')
  for (const r of rows) {
    say(`| ${r.s.id} ${r.s.what} | ${r.list.length} | ${r.added.length ? r.added.join('; ') : 'nothing'} | ${r.removed.length ? r.removed.join('; ') : 'nothing'} | ${r.gate.status} | ${r.list.length === 76 ? 'match' : 'MISMATCH'} | ${r.as ? 'yes' : 'NOT AS DECLARED'} | ${r.asFirst ? 'yes' : 'NOT AS FIRST MEASURED'} |`)
  }
  say('')
  for (const r of rows) say(`${r.s.id}: browser guard says: ${r.gate.last}`)
} finally {
  must(repo, ['worktree', 'remove', '--force', dir])
  must(repo, ['worktree', 'prune'])
}
say('')
say(`coverage: ${scenarios.length} of ${scenarios.length} edits measured, each from a restored tree; ${wrong === 0 ? 'every row as first measured' : `${wrong} NOT AS FIRST MEASURED`}.`)
say('NOT covered: a composite action edit, a new workflow added or removed, a script that spawns another (the guard follows spawns to a depth of six), and any pair of edits in one commit.')
if (at > -1) fs.writeFileSync(process.argv[at + 1], `${lines.join('\n')}\n`)
process.exitCode = wrong === 0 ? 0 : 1
