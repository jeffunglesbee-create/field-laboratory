#!/usr/bin/env node
// Every browser-free step's `--self-test`, and every declared read-only mode of a script that spawns browser scripts, launches no browser: MEASURED, not assumed.
// (docs/CC-CMD-2026-11-11-runner-apt-mirror-dns.md, items 2 and 3.)
//
// WHY. scripts/check-browser-gate.py decides which steps of a job need a browser by READING the scripts they run, and two of its rules are claims it cannot check by reading:
// `--self-test` never launches (every script that has one handles it before it reaches its launch), and a script that spawns browser scripts launches none of them when run
// with the arguments READONLY_MODES declares (`scripts/mutation-check.mjs --anchors`). A one-token edit could falsify either, and the result would be a red browser-free step
// in an outage, never a green one. This check closes that: it runs those commands with `playwright` and `playwright-core` replaced, for the process and for every Node child
// it starts (NODE_OPTIONS carries the replacement), by a stub whose launch, launchPersistentContext, connect and connectOverCDP each APPEND a line to a log and then throw.
// No browser is on disk for them either (PLAYWRIGHT_BROWSERS_PATH and PW_CHROMIUM point at nothing). A line in the log after a command is a launch it attempted.
//
// WHERE THE COMMANDS COME FROM: `python3 scripts/check-browser-gate.py --plain-commands`, which reads every browser-free step after an install in the target jobs and in every
// exempt site and prints the self-tests and the read-only modes among them. A command the guard classifies tomorrow is measured tomorrow, with no list to keep here.
//
// CONTROLS FIRST (Rule 90): three scripts written to a temporary directory that DO launch, one directly (ESM), one through `require` (CJS) and one through a child process, must
// each leave a line in the log, or the instrument cannot see a launch and the verdict is NOT ESTABLISHED. The self-test adds the artifact the CC-CMD names: a copy of
// scripts/axis-check.mjs whose `--self-test` is edited to launch is caught, and the real one is not.
//
// COVERAGE (Rule 91), printed in the verdict: `checked N of N commands`, and N is PINNED (EXPECTED_COMMANDS): a guard or emitter edit that lists fewer commands, or more, makes the verdict not
// ok until the pin is changed here, in the same commit (review 2026-11-15, round 4, finding 4: with only a floor of 20, 50 of the 70 could drop out and the run stayed green).
// NOT covered: a python script that launches (the guard reads those by text), a launch through a browser binary run directly (no playwright), a launch through a Playwright API the stub
// does not define (`errors`, `selectors`, `request`: importing one fails at link time, a false red, never a missed launch), a command that fails before it reaches a launch (reported as not
// established, and fails the check), and a child whose whole environment is built without the variable (`env -i`, an env object that never names it): the trap is a text scan plus the runtime
// controls there, not a measurement.
// ALSO NOT covered (round 5, A7): a launch through a VENDORED COPY of the library outside node_modules/playwright(-core)/ (`require('<repo>/vendor/pwcore')`: the hook stubs the two package
// names and any path that lands inside those directories, so a copy elsewhere loads the real library). No script does it, and it is a deliberate evasion, not an edit.
// The trap reaches a child through NODE_OPTIONS, so a child started with a NODE_OPTIONS that does not build on the inherited one runs outside it. scripts/ (every .mjs, .cjs and .js under it,
// fixtures included, node_modules excepted; not .py or .sh, which start no Node child with an environment of their own, and not this file, whose own trap value is built in makeTrap and is
// vouched for at run time by the controls) is scanned for that, BY ALLOWLIST AT LINE GRANULARITY (scanTrapLoss, printed as `scanned N scripts`): every line that names the node options in
// ANY spelling (NODE_OPTIONS; npm's own `npm_config_node_options`, `NPM_CONFIG_NODE_OPTIONS` and `--node-options`, which npm turns into the NODE_OPTIONS of the script it starts) must equal,
// trimmed, a line on KNOWN_NODE_OPTIONS_LINES, per file, and a listed line that is no longer there is reported too. There is no comment cutting and no parsing, so there is no quote, escape or
// leading-comment spelling to find: every round of review found another spelling in the classifier of the line, and an allowlist has no classifier. A new line is added to the list on purpose, in the commit
// that writes it (a comment that says it without the word needs no entry). NOT covered by the scan: a name built at run time (`['NODE_' + 'OPTIONS']`) and a value set outside scripts/ (an
// .npmrc, a package.json script; a workflow's env is the guard's to refuse, scripts/check-browser-gate.py).
// A launch made through a PATH to the library entry (`require('/abs/node_modules/playwright-core')`) is trapped as well: the hook stubs any resolution that lands inside the library from outside it.
//
//   node scripts/no-launch-check.mjs              (from the repository root; needs Node 22.15 or later, `npm ci`, the build, and python3 with PyYAML)
//   node scripts/no-launch-check.mjs --self-test
//   node scripts/no-launch-check.mjs --pin-only   (the one comparison, the guard's list against EXPECTED_COMMANDS: no build, no browser, no trap; .githooks/pre-commit runs it on every commit as `npm run check:no-launch-pin`)
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as nodeModule from 'node:module'
import { createChecks, finish, isMain } from './checks.mjs'

const ROOT = new URL('..', import.meta.url).pathname
// scripts/mutation-lib.mjs --self-test waits on a fake compiler's timings and fails under CPU starvation (measured 2026-11-15: 4 of 40 runs, 8 loops at once on a machine already busy; 0 of 3 at width 4): alone, it is not measured under load.
export const HEAVY = new Set(['scripts/mutation-check.mjs', 'scripts/mutation-lib.mjs'])
export const MIN_COMMANDS = 20     // coverage is not vacuous: an emitter that breaks must not read as "0 of 0 launched nothing"
/** How many commands the guard's list holds today (`python3 scripts/check-browser-gate.py --plain-commands`, 2026-12-16: 81 with `mutation-shards.mjs --self-test` and `mutation-costs.mjs --self-test`; 2026-12-15: 79 with `gio-lib.mjs --self-test` and `check-gio-live.mjs --self-test`; 2026-12-10: 77 with `check-no-bdl.mjs --self-test`; 2026-12-09: 76 with `chart-stroke-probe-2026-12-08.mjs --self-test`; 2026-11-27: 75 with `live-now-deployed-probe.mjs --self-test`; 2026-11-26: 74 with `feature-census.mjs --self-test`; 2026-11-22: 73 with `epl-alias-coverage-check.mjs --self-test`; 2026-11-22: 72 with `check-same-fixture.mjs --self-test`; 2026-11-18: 71 with `weather-availability.mjs --self-test`). The list is the denominator of the verdict, so it is pinned: a command that drops out
 *  of it is a command no longer measured, and a floor of 20 read that as green. Change this number WITH the step that adds or removes a browser-free self-test or read-only mode. */
export const EXPECTED_COMMANDS = 81
/** How much of a command's output is kept, from its end, to say why it did not complete: the last KEPT characters. The sentence in the verdict holds 120 of the LAST LINE, and that is all the log kept of a failing self-test on 2026-12-05
 *  (verify run 47490937002: `mutation-lib.mjs --self-test` failed a row, the last line was its `::error` annotation, and the detail that names what the row measured was after the 120th character). */
export const KEPT = 4000
/** THE RUNNER'S OTHER COMMAND PREFIX. A line of a step's output that STARTS with `::` is a workflow command (the `| ` before each line of the evidence defeats that one: a `| ::error` line raised nothing), and a line that holds the LEGACY
 *  prefix (two hash signs and an opening bracket) ANYWHERE is one too: the runner drops what comes before it and runs the rest as the command. Measured on verify run 47760883953 (2026-12-07): a label of this check's own self-test
 *  spelled it mid-line, and the log showed it as an error annotation with its first half gone; the `| ` prefix did not help. EVERYTHING THIS CHECK PRINTS goes through `inert`, which puts a backslash between the hashes and the
 *  bracket, so no printed line holds the prefix: the sentence that names a failing command (it holds 120 characters of ITS last line), the evidence (its output) and every other line `measure` says.
 *  THE PREFIX IS BUILT, NEVER WRITTEN: a line of this file that spelled it would be a command when something printed it, which is how that label went wrong, and the self-test refuses a source that spells it. */
export const MARKER = '##' + '['
export const inert = s => String(s).replaceAll(MARKER, '##\\[')

const TRAP_BODY = `const trap = what => async () => { require('node:fs').appendFileSync(process.env.LAUNCH_LOG, what + '\\n'); throw new Error('launch trapped: ' + what) }
const type = n => ({ launch: trap(n + '.launch'), launchServer: trap(n + '.launchServer'), launchPersistentContext: trap(n + '.launchPersistentContext'), connect: trap(n + '.connect'), connectOverCDP: trap(n + '.connectOverCDP'), executablePath: () => '/nonexistent' })
const app = n => ({ launch: trap(n + '.launch'), connect: trap(n + '.connect') })`
// ESM and CJS stubs: the same four traps. Written to the trap directory, one pair, and resolved to by ONE synchronous in-thread hook (module.registerHooks, Node 22.15 and later)
// that covers `import` and `require` alike. The first version registered an ESM loader (module.register), which starts a worker thread: its start-up cost shifted a timing-sensitive
// self-test (scripts/mutation-check.mjs --self-test, check E24) that a real run does not shift, so a measuring tool changed the thing measured.
const STUB_CJS = `${TRAP_BODY}\nmodule.exports = { chromium: type('chromium'), firefox: type('firefox'), webkit: type('webkit'), devices: {}, _electron: app('_electron'), _android: app('_android') }\n`
const STUB_ESM = `${TRAP_BODY.replace("require('node:fs').appendFileSync", "appendFileSync")}\nimport { appendFileSync } from 'node:fs'\nexport const chromium = type('chromium'), firefox = type('firefox'), webkit = type('webkit'), devices = {}, _electron = app('_electron'), _android = app('_android')\nexport default { chromium, firefox, webkit, devices, _electron, _android }\n`

/** The trap, written to `dir`: the environment that puts it in front of a process and every Node child of it, and the log a launch is written to. */
export function makeTrap(dir) {
  const log = join(dir, 'launch.log')
  writeFileSync(join(dir, 'stub.cjs'), STUB_CJS)
  writeFileSync(join(dir, 'stub.mjs'), STUB_ESM)
  writeFileSync(join(dir, 'hooks.cjs'), `const { registerHooks } = require('node:module')
const ESM = ${JSON.stringify(pathToFileURL(join(dir, 'stub.mjs')).href)}, CJS = ${JSON.stringify(pathToFileURL(join(dir, 'stub.cjs')).href)}
const stub = context => (context.conditions.includes('import') ? { url: ESM, format: 'module', shortCircuit: true } : { url: CJS, format: 'commonjs', shortCircuit: true })
const INSIDE = /\\/node_modules\\/playwright(-core)?\\//, CODE = /\\.[cm]?js$/
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'playwright' || specifier === 'playwright-core') return stub(context)
  const resolved = nextResolve(specifier, context)
  // A PATH to the library's own files (\`require('/abs/node_modules/playwright-core')\`, a deep import) from code outside it: the same stub. The library's own requires of itself are left alone.
  if (CODE.test(resolved.url) && INSIDE.test(resolved.url) && !INSIDE.test(context.parentURL ?? '')) return stub(context)
  return resolved
} })
`)
  const opts = `${process.env.NODE_OPTIONS ?? ''} --require=${join(dir, 'hooks.cjs')}`.trim()
  return { log, env: { NODE_OPTIONS: opts, LAUNCH_LOG: log, PLAYWRIGHT_BROWSERS_PATH: join(dir, 'no-browsers'), PW_CHROMIUM: join(dir, 'no-chrome') } }
}

/** Whether this Node can carry the trap. The check used to be `typeof registerHooks !== 'function'` over a STATIC named import of it, which on a Node without it is a link-time SyntaxError before
 *  any line runs: the message it promised could never print (review 2026-11-15, finding 15). The namespace import has no such failure, and `typeof` on it is the test. */
export const trapSupported = (mod = nodeModule) => typeof mod.registerHooks === 'function'

/** Run one command under the trap, with a log of its own so several can be measured at once (they share the hook files and nothing else): its exit status, and the launches it attempted (the lines
 *  the stub wrote). THE ONE RUNNER: the controls, the self-test's fixtures and every command main() measures go through it, so the controls vouch for the path that measured the commands
 *  (a break in it, an environment that no longer carries the log or a log that is no longer read, leaves a control NOT SEEN; review 2026-11-15, finding 11). */
export function runTrapped(cmd, trap, id, cwd = ROOT, timeoutMs = 240000) {
  const log = `${trap.log}.${id}`
  writeFileSync(log, '')
  const started = Date.now()
  return new Promise(resolve => {
    const child = spawn(cmd[0], cmd.slice(1), { cwd, env: { ...process.env, ...trap.env, LAUNCH_LOG: log }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let printed = 0
    child.stdout.on('data', d => { printed += String(d).length; out = (out + d).slice(-KEPT) })
    child.stderr.on('data', d => { printed += String(d).length; out = (out + d).slice(-KEPT) })
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.on('close', (exit, signal) => {
      clearTimeout(timer)
      resolve({ cmd, exit, signal, launches: readFileSync(log, 'utf8').split('\n').filter(Boolean), last: out.trim().split('\n').pop() ?? '', tail: out.trim(), printed, kept: out.length, seconds: (Date.now() - started) / 1000 })
    })
  })
}

/** Run `items` through `worker` with at most `width` in flight, keeping the order of the results. */
export async function pool(items, width, worker) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, async () => {
    while (next < items.length) { const i = next++; results[i] = await worker(items[i], i) }
  }))
  return results
}

/** Every spelling under which a process's node options are named: NODE_OPTIONS, and the ones npm turns into the NODE_OPTIONS of the script it starts (`npm_config_node_options`, `NPM_CONFIG_NODE_OPTIONS`,
 *  `--node-options=`: round 5, B10). A line that matches is read by a person once, in the commit that adds it to the list below, and by nothing else. */
export const SPELLINGS = /node[_-]?options/i

/** THE LINES, per file, that may name the node options (trimmed, exact), each one read when it was added: the trap reaches a child only through NODE_OPTIONS, so a line that names it is either the appending form
 *  (`${process.env.NODE_OPTIONS ?? ''} --flag`, the inherited value first), a comment, or text of the mutation table, and a new one is reviewed by being committed here. DEFAULT-DENY by construction (round 5, A0, A1, B10):
 *  the first scan listed the spellings that replace the value, the second cut comments with a quote-aware scanner and called a line clean if the appending form was anywhere on it, and every round found another line
 *  that read clean (an append and a replace on one line, an append then `.replace`, code after a leading block comment, a quote kind or an escape the cutter mishandled, npm's own spellings). Nothing here classifies a line.
 *  A line quoted here is a second copy of itself: a mutation-table entry that targets THIS file must anchor on text that does not name the variable, or its anchor is found twice (`check:mutation-anchors` says so). */
export const KNOWN_NODE_OPTIONS_LINES = {
  "scripts/mutate-copy-check.mjs": [
    "// write whose path is under <root>/scripts/ and logs every write. For a .mjs script the guard is a preload (NODE_OPTIONS --require) that wraps the fs write",
    ": { cmd: process.execPath, env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(guard)}`.trim() } })",
  ],
  "scripts/mutation-check.mjs": [
    "id: \"no-launch-check-node-options-replaced\",",
    "claim: \"a child of proof-check's self-test keeps the trap's NODE_OPTIONS\",",
    "find: \"go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${join(dir, 'other-run.cjs')}`.trim() })\",",
    "replace: \"go({ NODE_OPTIONS: `--require ${join(dir, 'other-run.cjs')}` })\",",
    "claim: \"every name dangerous_var knows (not only NODE_OPTIONS) written to `$GITHUB_ENV` is refused\",",
    "replace: \"if n == \\\"NODE_OPTIONS\\\"})\",",
  ],
  "scripts/network-exempt-check.mjs": [
    "env: { ...process.env, ...env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${PRELOAD}`.trim(), NO_NETWORK_MARK: mark, NO_NETWORK_MODE: mode },",
  ],
  "scripts/no-network-preload.mjs": [
    "//   NODE_OPTIONS=\"--import file:///…/scripts/no-network-preload.mjs\" node scripts/some-script.mjs",
  ],
  "scripts/proof-check.mjs": [
    "// A MARKER THAT APPEARS BETWEEN THE CHECK AND THE CREATE, a regular file standing for the other run's: a module preloaded into the child (NODE_OPTIONS=--require) creates it just before the run's own exclusive",
    "}, ({ dir, go, has, read }) => ({ r: go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${join(dir, 'other-run.cjs')}`.trim() }), builds: has('calls.log'), marker: read(MARKER_FILE), backups: backupsOf(read) }))",
    "// planted where it happens: a module preloaded into the child (NODE_OPTIONS=--require) wraps `fs.writeFileSync` and fails the marker's exclusive create, and only that, with ENOSPC. Coverage (Rule 91): one run.",
    "}, ({ dir, go, has }) => ({ r: go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${join(dir, 'fault.cjs')}`.trim() }), builds: has('calls.log') }))",
  ],
}

/** The scripts that name the node options on a line that is not on `known`, and the listed lines that are not there (so the list cannot rot). `dir` is the scripts directory, `known` is keyed by `scripts/<path>`.
 *  Reads every .mjs, .cjs and .js under `dir`, subdirectories included (scripts/fixtures), `node_modules` excepted and `skip` excepted (this file: it builds the trap's own value in makeTrap, and the controls vouch for
 *  that). Returns the denominators: `files` scanned, `lines` that name the node options (every one is listed or refused), the `offenders` ({ at, text }) and the `stale` entries ({ file, text }).
 *  NOT covered, said where the verdict is: .py and .sh scripts, a name built at run time, and a value set outside scripts/. */
export function scanTrapLoss(dir, known = KNOWN_NODE_OPTIONS_LINES, skip = ['no-launch-check.mjs']) {
  const list = (rel = '') => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const path = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? (e.name === 'node_modules' ? [] : list(path)) : /\.(mjs|cjs|js)$/.test(e.name) ? [path] : []
  })
  const files = list().filter(f => !skip.includes(f)).sort()
  const offenders = [], seen = new Set()
  let lines = 0
  for (const f of files) {
    const allowed = new Set(known[`scripts/${f}`] ?? [])
    readFileSync(join(dir, f), 'utf8').split('\n').forEach((raw, i) => {
      if (!SPELLINGS.test(raw)) return
      lines++
      const text = raw.trim()
      if (allowed.has(text)) seen.add(`scripts/${f}\0${text}`)
      else offenders.push({ at: `scripts/${f}:${i + 1}`, text })
    })
  }
  const stale = Object.entries(known).flatMap(([file, texts]) => texts.filter(text => !seen.has(`${file}\0${text}`)).map(text => ({ file, text })))
  return { files: files.length, lines, offenders, stale }
}

/** THE ONE DEFINITION of a clean command: it exited 0 (a command killed by a signal has no exit status at all, `null`, and the timeout path is exactly that) and attempted no launch. The per-command label,
 *  the problems of the verdict and the count in its closing line are all read through this, so they cannot disagree (round 5, A2: the label had an expression of its own, and a killed command printed `ok`). */
export const isClean = r => r.exit === 0 && r.launches.length === 0

/** The sentence a line that names the node options off the list is refused with: where it is, what it says, why it matters and what to do (the list is edited on purpose, in the commit that writes the line). */
export const offenderProblem = o => `${o.at} names the node options in a line that is not on the list (KNOWN_NODE_OPTIONS_LINES in scripts/no-launch-check.mjs): \`${o.text.slice(0, 200)}\`. A child started with a value of its own, a filtered copy, or none runs outside the trap. Append to the inherited value (\`\${process.env.NODE_OPTIONS ?? ''} --require ...\`) and add the line to the list on purpose, or say it without the word`
/** The sentence a listed line that is no longer in its file is refused with. A line that was REWORDED is both at once (the new text is an offender, the old is stale), so the remedy names that pair: list the new line, delete the old. */
export const staleProblem = t => `${t.file} is listed with a line that is no longer in it: \`${t.text.slice(0, 200)}\` (delete it from KNOWN_NODE_OPTIONS_LINES, so the list does not outlive what it allows; if the line was reworded, not removed, the reworded line is refused above: add that one on purpose and delete this one)`
/** What the real-scan check prints when it is red (round 6, O-new-1): the SAME sentences verdictOf prints, one per offender and per stale entry, because the self-test is read first and the no-argument run, where verdictOf speaks, is never reached after it
 *  (`--self-test && node scripts/no-launch-check.mjs`). Empty when the scan is clean and read the scripts it was meant to read (`minFiles` scripts, `minLines` lines that name the node options: a scan that reads nothing is not a clean one). */
export const scanDetail = (scan, minFiles = 50, minLines = 10) => [...scan.offenders.map(offenderProblem), ...scan.stale.map(staleProblem), ...(scan.files < minFiles || scan.lines < minLines ? [`the scan read ${scan.files} script(s) and ${scan.lines} line(s) that name the node options, fewer than the ${minFiles} and ${minLines} this check expects: it is not reading scripts/`] : [])].join('\n      → ')

/** The real-scan check's two arguments, `[passed, detail]`, in one place so the self-test can read exactly what the check is given: clean means no offender, no stale entry, and a scan that read at least `minFiles` scripts and `minLines` lines. */
export const scanCheckOf = (scan, minFiles = 50, minLines = 10) => [scan.offenders.length === 0 && scan.stale.length === 0 && scan.files >= minFiles && scan.lines >= minLines, scanDetail(scan, minFiles, minLines)]

/** What a command that did not complete printed, as lines to print under the verdict's sentence: a header that names the command, how it ended and how much of its output this is, then the output as it was kept (its last KEPT
 *  characters), each line behind `| `. THE PREFIX IS NOT DECORATION: the output of a check that fails carries its own `::error title=...::detail` lines (scripts/checks.mjs `annotationsFor`), and a line that STARTS with `::` is a workflow
 *  command to the runner, which would raise it again as an annotation of THIS step. The sentence above keeps 120 characters of the last line, which is where that detail begins (verify run 47490937002, 2026-12-05). A result
 *  with no `tail` (one built by hand) has nothing to show, and says so. */
export const evidenceOf = r => {
  const tail = r.tail ?? ''
  const how = r.printed > r.kept ? `the last ${tail.length} of ${r.printed} characters` : `all of it, ${tail.length} characters` // `kept` is what the window held before trim(): a trailing newline is printed and not dropped
  return [`what \`${r.cmd.join(' ')}\` printed (exit ${r.exit}${r.signal ? `, ${r.signal}` : ''}; ${how}):`, ...(tail === '' ? ['| (nothing)'] : tail.split('\n').map(l => `| ${l}`))]
}

/** The verdict from the measurements: ok only when every command is clean (isClean), every control saw a launch, the list was not vacuous and (when a count is pinned) is the pinned size, and (when it was scanned)
 *  every line of scripts/ that names the node options is on the list and every listed line is still there. */
export function verdictOf(results, controls, minCommands = MIN_COMMANDS, scan = null, expected = null) {
  const problems = []
  const evidence = [] // what each command that did not complete printed (evidenceOf), in the order of the problems that name them
  if (results.length < minCommands) problems.push(`only ${results.length} command(s) were measured, fewer than the ${minCommands} this check expects: the list is not trustworthy`)
  if (expected !== null && results.length !== expected) problems.push(`the guard listed ${results.length} command(s) and this check pins ${expected} (EXPECTED_COMMANDS): a command that drops out of the list is no longer measured, one that joins it is not yet pinned; change the pin with the step that changed the list`)
  const blind = controls.filter(c => c.launches.length === 0)
  if (blind.length) problems.push(`the instrument cannot see a launch: ${blind.map(c => c.name).join(', ')} left no line in the log (NOT ESTABLISHED)`)
  for (const r of results.filter(x => !isClean(x))) {
    if (r.launches.length) problems.push(`\`${r.cmd.join(' ')}\` attempted a browser launch (${[...new Set(r.launches)].join(', ')})`)
    else {
      problems.push(`\`${r.cmd.join(' ')}\` did not complete (exit ${r.exit}${r.signal ? `, ${r.signal}` : ''}: ${r.last.slice(0, 120)}), so it is not established that it launches nothing`)
      evidence.push(...evidenceOf(r))
    }
  }
  for (const o of scan?.offenders ?? []) problems.push(offenderProblem(o))
  for (const t of scan?.stale ?? []) problems.push(staleProblem(t))
  const clean = results.filter(isClean).length
  const line = `checked ${results.length} of ${results.length} commands: ${clean} exited 0 with 0 launches; controls: ${controls.length - blind.length} of ${controls.length} saw a launch`
    + (expected !== null ? `; the guard's list is the pinned ${expected}` : '')
    + (scan ? `; scanned ${scan.files} scripts: ${scan.lines - scan.offenders.length} of ${scan.lines} lines that name the node options are on the list, ${scan.stale.length} listed line(s) are gone (.mjs/.cjs/.js under scripts/, this file and .py/.sh excepted)` : '')
  return { ok: problems.length === 0, problems, line, evidence }
}

const LAUNCH_ESM = `import { chromium } from 'playwright'\nconst b = await chromium.launch()\nawait b.close()\n`
const LAUNCH_CJS = `const { chromium } = require('playwright')\nchromium.launch().catch(() => {})\n`

/** Three scripts that launch, in the three ways a launch is reached; each must leave a line, or the trap cannot see. Run through the same runner as everything else. */
export async function runControls(dir, trap) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'c-esm.mjs'), LAUNCH_ESM)
  writeFileSync(join(dir, 'c-cjs.cjs'), LAUNCH_CJS)
  writeFileSync(join(dir, 'c-child.mjs'), `import { execFileSync } from 'node:child_process'\nexecFileSync(process.execPath, [${JSON.stringify(join(dir, 'c-esm.mjs'))}], { stdio: 'ignore' })\n`)
  const out = []
  for (const [i, [name, f]] of [['direct (ESM)', 'c-esm.mjs'], ['require (CJS)', 'c-cjs.cjs'], ['through a child process', 'c-child.mjs']].entries()) {
    out.push({ name, ...(await runTrapped([process.execPath, join(dir, f)], trap, `control-${i}`, dir, 60000)) })
  }
  return out
}

function plainCommands() {
  const r = spawnSync('python3', ['scripts/check-browser-gate.py', '--plain-commands'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  if (r.status !== 0) { console.log(`NOT ESTABLISHED: \`python3 scripts/check-browser-gate.py --plain-commands\` exited ${r.status}\n${(r.stderr ?? '').slice(0, 400)}`); process.exit(2) }
  return JSON.parse(r.stdout)
}

/** The whole measurement over `cmds` ([{ cmd, why }]): the controls first, then every command through the same runner, and the verdict. Prints through `say`; returns the exit status main() uses. */
export async function measure({ cmds, trap, dir, width, floor = MIN_COMMANDS, expected = null, cwd = ROOT, scan = null, say: emit = console.log }) {
  // THE ONE PLACE A LINE LEAVES THIS FUNCTION: `say` neutralizes the runner's legacy command prefix (see MARKER) and counts what it changed, so the note below can say that the evidence was altered and by how much.
  let neutralized = 0
  const say = l => { const s = inert(l); if (s !== String(l)) neutralized += String(l).split(MARKER).length - 1; emit(s) }
  const controls = await runControls(join(dir, 'controls'), trap)
  for (const c of controls) say(`  control ${c.launches.length ? 'LAUNCHED' : 'NOT SEEN '}  ${c.name}  (${c.launches.length} line(s): ${[...new Set(c.launches)].join(', ') || 'none'})`)
  // The commands that start many processes of their own and wait on timings run first and alone; the rest run a few at a time.
  const heavy = cmds.filter(c => HEAVY.has(c.cmd[1])), light = cmds.filter(c => !HEAVY.has(c.cmd[1]))
  const results = []
  const show = (c, r) => say(`  ${isClean(r) ? 'ok      ' : 'PROBLEM '}[${c.why}] ${c.cmd.join(' ')}  (exit ${r.exit}; ${r.launches.length} launch(es); ${r.seconds.toFixed(1)} s)`)
  for (const c of heavy) { const r = await runTrapped(c.cmd, trap, results.length, cwd); results.push(r); show(c, r) }
  const rest = await pool(light, width, async (c, i) => { const r = await runTrapped(c.cmd, trap, heavy.length + i, cwd); show(c, r); return r })
  results.push(...rest)
  const v = verdictOf(results, controls, floor, scan, expected)
  for (const p of v.problems) say(`FAIL: ${p}`)
  for (const l of v.evidence) say(l)
  if (neutralized > 0) say(`note: ${neutralized} place(s) in the lines above held the runner's legacy command prefix (two hash signs and an opening bracket); each is printed with a backslash after the hashes (${inert(MARKER)}) so the runner does not take the line for a command`)
  say(`\n${v.line}`)
  say(v.ok ? 'verdict: no browser-free self-test or declared read-only mode launches a browser' : 'verdict: NOT ESTABLISHED OR VIOLATED')
  return { exit: v.ok ? 0 : 1, v, results, controls }
}

/** What main() asks of measure(): `--commands FILE` measures a list of its own (a floor of one command, nothing pinned, no scan of scripts/), and the guard's list is held to the floor, to the pinned count and to the scan.
 *  A function of its own so the self-test asserts the options themselves, not a regex over this file's text (review 2026-11-15, round 4, finding 5). */
export const mainOptions = file => (file ? { floor: 1, expected: null, scan: false } : { floor: MIN_COMMANDS, expected: EXPECTED_COMMANDS, scan: true })

/** EVERYTHING main() hands to measure(), in one object: the commands, the trap, the width, the directory they work in and the three options of mainOptions (the floor, the pin and the scan of this root's scripts/).
 *  main() is `measure(planFor(file, ...))` and nothing else decides what is asked, so the self-test reads the options off this object BY KEY and runs the real entry over stand-in guards (round 5, A4 and A5:
 *  mutations of `expected: o.expected`, `floor: o.floor`, the scan and `mainOptions(file)` in main()'s own call left the self-test green, because nothing ran main() with the options of the guard's list). */
export function planFor(file, { cmds, trap, dir, width }) {
  const o = mainOptions(file)
  return { cmds, trap, dir, width, floor: o.floor, expected: o.expected, scan: o.scan ? scanTrapLoss(join(ROOT, 'scripts')) : null }
}

/** THE DOOR'S ASK (`--pin-only`, which .githooks/pre-commit runs on every commit through `npm run check:no-launch-pin`): does the guard's list hold exactly EXPECTED_COMMANDS commands? It is the one comparison this check makes before it measures anything,
 *  and the one a commit can break without touching a browser: the runner reached it about two minutes into a run, after the commit was already on main (lab verify run 48237202449, step 15, 2026-12-09; 76f4fd01 added a command to the list and the pin stayed at 75).
 *  `listing` is what `python3 scripts/check-browser-gate.py --plain-commands` returned, as spawnSync gives it ({ status, stdout, stderr, error }); the verdict is a function of that
 *  and the pin and of nothing else, so the self-test feeds it each size of list and each way the guard can fail to give one. A guard that did not run, or printed what is not a JSON array, is NOT ESTABLISHED and refuses (ok false): a count that was not read
 *  says nothing about the pin, and a refusal that reads as a pass is the defect this mode exists to close. It measures no launch and needs neither the build, the trap nor Node 22.15: it reads one list and compares one number. */
export function pinOnlyVerdict(listing, expected = EXPECTED_COMMANDS) {
  const ask = '`python3 scripts/check-browser-gate.py --plain-commands`'
  if (listing.status !== 0) return { ok: false, line: `NOT ESTABLISHED: ${ask} exited ${listing.status === null ? 'without a status' : listing.status}, so the guard's list was not read: ${String(listing.stderr || listing.error || '').trim().slice(0, 300)}` }
  let list = null
  try { list = JSON.parse(listing.stdout) } catch { /* not JSON: refused on the next line */ }
  if (!Array.isArray(list)) return { ok: false, line: `NOT ESTABLISHED: ${ask} printed something that is not a JSON array (${String(listing.stdout).trim().slice(0, 120) || 'nothing'}), so the guard's list was not read` }
  if (list.length !== expected) return { ok: false, line: `FAIL: the guard lists ${list.length} command(s) and this check pins ${expected} (EXPECTED_COMMANDS in scripts/no-launch-check.mjs): a command that joined the list is not yet measured, one that left it no longer is; change the pin with the step that changed the list (the places are named in outbox/lab-verify-no-launch-pin-2026-12-09.md, "The fix")` }
  return { ok: true, line: `ok: the guard lists ${list.length} command(s), the pinned ${expected} (EXPECTED_COMMANDS)` }
}

async function main() {
  if (!trapSupported()) { console.log(`NOT ESTABLISHED: this Node (${process.version}) has no module.registerHooks (22.15 or later is needed), and there is no weaker trap to fall back to`); process.exit(2) }
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'no-launch-')))
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
  const trap = makeTrap(dir)
  // `--commands FILE` measures the commands in FILE ([{ cmd: [...], why }]) instead of the guard's: how the self-test runs this very function end to end, exit status included.
  const file = process.argv.includes('--commands') ? process.argv[process.argv.indexOf('--commands') + 1] : null
  const cmds = file ? JSON.parse(readFileSync(file, 'utf8')) : plainCommands()
  const width = Number(process.env.NO_LAUNCH_JOBS ?? Math.min(4, availableParallelism()))
  const r = await measure(planFor(file, { cmds, trap, dir, width }))
  process.exit(r.exit)
}

if (isMain(import.meta.url) && process.argv.includes('--self-test')) {
  const { check, summarize } = createChecks()
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'no-launch-st-')))
  try {
    mkdirSync(join(dir, 'trap'), { recursive: true })
    const trap2 = makeTrap(join(dir, 'trap'))
    const work = join(dir, 'work')
    mkdirSync(work)
    const put = (name, src) => { writeFileSync(join(work, name), src); return join(work, name) }
    let serial = 0
    const run = (file, extra = []) => runTrapped([process.execPath, file, ...extra], trap2, `st-${serial++}`, work, 60000)

    // CONTROLS: the instrument sees a launch in each of the ways one is reached, through the runner that measures everything else
    const controls = await runControls(join(dir, 'controls'), trap2)
    check('the trap sees a direct (ESM) launch', controls[0].launches.length >= 1 && /chromium\.launch/.test(controls[0].launches[0]), JSON.stringify(controls[0].launches))
    check('...a require (CJS) launch', controls[1].launches.length >= 1, JSON.stringify(controls[1].launches))
    check('...and a launch made by a CHILD process the command started (NODE_OPTIONS carries the trap)', controls[2].launches.length >= 1, JSON.stringify(controls[2].launches))

    // THE MEASUREMENT
    const clean = await run(put('clean.mjs', `console.log('no browser here')\n`))
    check('a script that launches nothing: exit 0 and no line', clean.exit === 0 && clean.launches.length === 0, JSON.stringify(clean))
    const mentions = await run(put('mentions.mjs', `// await chromium.launch() is only mentioned here\nconst s = "import { chromium } from 'playwright'"\n`))
    check('a script that only MENTIONS a launch in a comment and a string is not a launch', mentions.exit === 0 && mentions.launches.length === 0, JSON.stringify(mentions))
    const swallowed = await run(put('swallowed.mjs', `import { chromium } from 'playwright'\ntry { await chromium.launch() } catch {}\nconsole.log('done')\n`))
    check('A LAUNCH THE SCRIPT CATCHES IS STILL A LAUNCH (the line is written before the stub throws)', swallowed.exit === 0 && swallowed.launches.length === 1, JSON.stringify(swallowed))
    const persistent = await run(put('persistent.mjs', `import { chromium } from 'playwright-core'\nawait chromium.launchPersistentContext('/tmp/x').catch(() => {})\n`))
    check('launchPersistentContext on playwright-core is a launch too', persistent.launches.length === 1 && /launchPersistentContext/.test(persistent.launches[0]), JSON.stringify(persistent.launches))
    const viaCdp = await run(put('cdp.mjs', `import { chromium } from 'playwright'\nawait chromium.connectOverCDP('http://localhost:1').catch(() => {})\n`))
    check('connectOverCDP is a launch too (attaching to a browser needs one)', viaCdp.launches.length === 1, JSON.stringify(viaCdp.launches))
    const server = await run(put('server.mjs', `import { chromium } from 'playwright'\ntry { await chromium.launchServer() } catch {}\nconsole.log('done')\n`))
    check('launchServer is a launch too (it starts a browser), swallowed or not', server.exit === 0 && server.launches.length === 1 && /launchServer/.test(server.launches[0]), JSON.stringify(server))
    const electron = await run(put('electron.mjs', `import * as pw from 'playwright'\ntry { await pw._electron.launch({}) } catch {}\ntry { await pw._android.connect('ws://x') } catch {}\nconsole.log('done')\n`))
    check('...and so are _electron.launch and _android.connect', electron.exit === 0 && electron.launches.length === 2 && /_electron\.launch/.test(electron.launches[0]), JSON.stringify(electron))
    const failing = await run(put('failing.mjs', `process.exit(3)\n`))
    check('a command that exits non-zero is measured, with its status', failing.exit === 3 && failing.launches.length === 0, JSON.stringify(failing))

    // THE STUB'S MEMBERS, every one, through both module systems (review 2026-11-15, round 4, finding 3: `connect`, `firefox` and `webkit` could be deleted from the stub with the self-test green, and a script
    // that swallows the resulting TypeError read as 0 launches). The expected lines are a LITERAL list, so deleting a member from the stub deletes a line from the log and not from the expectation.
    const ALL_TRAPS = ['chromium.launch', 'chromium.launchServer', 'chromium.launchPersistentContext', 'chromium.connect', 'chromium.connectOverCDP',
      'firefox.launch', 'firefox.launchServer', 'firefox.launchPersistentContext', 'firefox.connect', 'firefox.connectOverCDP',
      'webkit.launch', 'webkit.launchServer', 'webkit.launchPersistentContext', 'webkit.connect', 'webkit.connectOverCDP',
      '_electron.launch', '_electron.connect', '_android.launch', '_android.connect']
    const callAll = `for (const c of ${JSON.stringify(ALL_TRAPS)}) { const [a, m] = c.split('.'); try { await pw[a][m]({}) } catch {} }\n`
    const allEsm = await run(put('all.mjs', `import * as pw from 'playwright'\n${callAll}`))
    const allCjs = await run(put('all.cjs', `const pw = require('playwright')\n;(async () => {\n${callAll}})()\n`))
    const sameSet = (got, want) => JSON.stringify([...got].sort()) === JSON.stringify([...want].sort())
    check('EVERY MEMBER OF THE STUB IS A TRAP in both module systems: the three browsers\' five launching calls and the two apps\' two (19), each leaving its own line',
      sameSet(allEsm.launches, ALL_TRAPS) && sameSet(allCjs.launches, ALL_TRAPS), `esm: ${JSON.stringify(allEsm.launches)}; cjs: ${JSON.stringify(allCjs.launches)}`)
    // ...and through the DEFAULT import, the usual way to import a CJS package (round 5, B11 and A3: the named exports and the default export of the ESM stub list the members twice, `export default {}` kept the self-test
    // green, and `import pw from 'playwright'` then read a swallowed launch as 0 launches). The six names are a LITERAL list, and each form must offer exactly them.
    const allDefault = await run(put('all-default.mjs', `import pw from 'playwright'\n${callAll}`))
    check('EVERY MEMBER OF THE STUB IS A TRAP THROUGH THE DEFAULT IMPORT too (`import pw from \'playwright\'`): the same 19 lines, none lost to a default export that names fewer members than the named ones',
      sameSet(allDefault.launches, ALL_TRAPS), `default: ${JSON.stringify(allDefault.launches)}`)
    const SIX = ['_android', '_electron', 'chromium', 'devices', 'firefox', 'webkit']
    const keysOf = async (name, src) => { const r = await run(put(name, src)); try { return JSON.parse(r.last) } catch { return r.last } }
    const keysNs = await keysOf('keys-ns.mjs', `import * as pw from 'playwright'\nconsole.log(JSON.stringify(Object.keys(pw).sort()))\n`)
    const keysDefault = await keysOf('keys-default.mjs', `import pw from 'playwright'\nconsole.log(JSON.stringify(Object.keys(pw).sort()))\n`)
    const keysCjs = await keysOf('keys-cjs.cjs', `console.log(JSON.stringify(Object.keys(require('playwright')).sort()))\n`)
    check('THE STUB OFFERS EXACTLY THE SIX NAMES (_android, _electron, chromium, devices, firefox, webkit) as named exports (and `default`), as the default export and through require: a member missing from any one of them is a TypeError a script can swallow',
      JSON.stringify(keysNs) === JSON.stringify([...SIX, 'default'].sort()) && JSON.stringify(keysDefault) === JSON.stringify(SIX) && JSON.stringify(keysCjs) === JSON.stringify(SIX) && SIX.length === 6,
      JSON.stringify({ keysNs, keysDefault, keysCjs }))
    const envLine = await run(put('env.cjs', `const fs = require('fs'); const p = process.env.PLAYWRIGHT_BROWSERS_PATH, c = process.env.PW_CHROMIUM\nconsole.log(JSON.stringify([p, c, fs.existsSync(String(p)), fs.existsSync(String(c))]))\n`))
    const envSeen = (() => { try { return JSON.parse(envLine.last) } catch { return [] } })()
    check('NO BROWSER IS ON DISK FOR A COMMAND: PLAYWRIGHT_BROWSERS_PATH and PW_CHROMIUM reach it, point under the trap directory, and name nothing that exists',
      typeof envSeen[0] === 'string' && typeof envSeen[1] === 'string' && envSeen[0].startsWith(join(dir, 'trap')) && envSeen[1].startsWith(join(dir, 'trap')) && envSeen[2] === false && envSeen[3] === false, envLine.last)
    // A PATH to the library entry is the same library: it is stubbed too (round 4, finding 7: `require('/abs/node_modules/playwright-core')` loaded the real one, and a swallowed launch read as 0 launches).
    let libEntry = null
    try { libEntry = nodeModule.createRequire(join(ROOT, 'package.json')).resolve('playwright-core') } catch { libEntry = null }
    const byPath = libEntry && await run(put('bypath.cjs', `try { require(${JSON.stringify(libEntry)}).chromium.launch().catch(() => {}) } catch {}\ntry { import(${JSON.stringify(pathToFileURL(libEntry).href)}).then(m => (m.chromium ?? m.default.chromium).launch()).catch(() => {}) } catch {}\n`))
    check('A LAUNCH THROUGH A PATH TO THE LIBRARY ENTRY IS A LAUNCH (require of the absolute path, import of its file URL): two lines, not the real library',
      Boolean(libEntry) && byPath.launches.length === 2 && byPath.launches.every(l => l === 'chromium.launch'), libEntry ? JSON.stringify(byPath) : 'playwright-core is not installed here (npm ci)')

    // THE VERDICT
    const okControls = controls.map(c => ({ ...c }))
    const cmd = f => ['node', f]
    const mk = (n, over = {}) => Array.from({ length: n }, (_, i) => ({ cmd: cmd(`s${i}.mjs`), exit: 0, signal: null, launches: [], last: '', ...over }))
    check('a clean run with the controls seen is ok, and prints its denominator', verdictOf(mk(30), okControls).ok && /checked 30 of 30 commands: 30 exited 0 with 0 launches; controls: 3 of 3/.test(verdictOf(mk(30), okControls).line), verdictOf(mk(30), okControls).line)
    const bad = mk(30); bad[7].launches = ['chromium.launch']
    check('MUTATION: one command that attempts a launch makes the verdict not ok, and names it', !verdictOf(bad, okControls).ok && verdictOf(bad, okControls).problems.some(p => /s7\.mjs/.test(p) && /attempted a browser launch/.test(p)), JSON.stringify(verdictOf(bad, okControls).problems))
    const died = mk(30); died[3].exit = 1
    check('MUTATION: a command that did not complete is not established, so the verdict is not ok', !verdictOf(died, okControls).ok && /did not complete/.test(verdictOf(died, okControls).problems[0]))
    const blindControls = okControls.map((c, i) => (i === 2 ? { ...c, launches: [] } : c))
    check('MUTATION: a control that left no line means the instrument cannot see: NOT ESTABLISHED', !verdictOf(mk(30), blindControls).ok && /cannot see a launch/.test(verdictOf(mk(30), blindControls).problems[0]))
    check('MUTATION: a vacuous list (too few commands) is not ok', !verdictOf(mk(3), okControls).ok && /fewer than the 20/.test(verdictOf(mk(3), okControls).problems[0]))
    const scanOk = { files: 5, lines: 3, offenders: [], stale: [] }
    const scanBad = { files: 5, lines: 3, offenders: [{ at: 'scripts/x.mjs:3', text: 'go({ a: 1 })' }], stale: [] }
    const scanStale = { files: 5, lines: 3, offenders: [], stale: [{ file: 'scripts/y.mjs', text: 'a line that is gone' }] }
    check('a scanned scripts directory is part of the verdict: a line that is not on the list makes it not ok and is named with its text, a listed line that is gone does too, and the line says how many scripts were scanned and how many lines were on the list',
      !verdictOf(mk(30), okControls, 20, scanBad).ok && /scripts\/x\.mjs:3 names the node options in a line that is not on the list/.test(verdictOf(mk(30), okControls, 20, scanBad).problems[0]) && /go\(\{ a: 1 \}\)/.test(verdictOf(mk(30), okControls, 20, scanBad).problems[0])
        && !verdictOf(mk(30), okControls, 20, scanStale).ok && /scripts\/y\.mjs is listed with a line that is no longer in it: `a line that is gone`/.test(verdictOf(mk(30), okControls, 20, scanStale).problems[0])
        && verdictOf(mk(30), okControls, 20, scanOk).ok && /scanned 5 scripts: 3 of 3 lines that name the node options are on the list, 0 listed line\(s\) are gone/.test(verdictOf(mk(30), okControls, 20, scanOk).line)
        && /scanned 5 scripts: 2 of 3 lines/.test(verdictOf(mk(30), okControls, 20, scanBad).line),
      JSON.stringify([verdictOf(mk(30), okControls, 20, scanBad).problems, verdictOf(mk(30), okControls, 20, scanStale).problems, verdictOf(mk(30), okControls, 20, scanOk).line]))
    // THE ONE DEFINITION OF A CLEAN COMMAND (round 5, A2): the label, the problems and the closing count are read through isClean. A LITERAL table, one row per way a command can end.
    const CLEAN_CASES = [[{ exit: 0, signal: null, launches: [] }, true], [{ exit: null, signal: 'SIGKILL', launches: [] }, false], [{ exit: 1, signal: null, launches: [] }, false], [{ exit: 0, signal: null, launches: ['chromium.launch'] }, false], [{ exit: 3, signal: null, launches: ['chromium.launch'] }, false], [{ exit: null, signal: 'SIGTERM', launches: ['firefox.launch'] }, false]]
    check('isClean: exit 0 with no launch is clean, and a signal (exit null), a non-zero exit and a launch are each not (6 rows)', CLEAN_CASES.map(([r]) => isClean(r)).join() === 'true,false,false,false,false,false' && CLEAN_CASES.length === 6, CLEAN_CASES.map(([r]) => isClean(r)).join())
    // A COMMAND KILLED BY A SIGNAL has no exit status at all (`null`), and the timeout path is exactly that: it is not a clean command, whatever a comparison with 0 makes of null (round 4, finding 2: `r.exit > 0`
    // and `exit ?? 0` left the self-test green with a killed command read as ok).
    const killed = await run(put('killed.mjs', `process.kill(process.pid, 'SIGKILL')\n`))
    const verdictKilled = verdictOf([killed, ...mk(29)], okControls)
    check('A COMMAND KILLED BY A SIGNAL IS NOT A CLEAN COMMAND: its exit is null and the signal is named, the verdict is not ok and names the signal, and the closing line does not count it among those that exited 0',
      killed.exit === null && killed.signal === 'SIGKILL' && !verdictKilled.ok && /did not complete \(exit null, SIGKILL/.test(verdictKilled.problems[0]) && /: 29 exited 0 with 0 launches/.test(verdictKilled.line), JSON.stringify({ exit: killed.exit, signal: killed.signal, problems: verdictKilled.problems }))
    const slow = await runTrapped([process.execPath, put('slow.mjs', `setTimeout(() => {}, 8000)\n`)], trap2, 'st-timeout', work, 400)
    check('THE TIMEOUT KILLS THE COMMAND: one that would run 8 s is ended after the 0.4 s it is given, by SIGKILL, and the verdict over it is not ok',
      slow.signal === 'SIGKILL' && slow.exit === null && slow.seconds < 6 && !verdictOf([slow, ...mk(29)], okControls).ok, JSON.stringify({ exit: slow.exit, signal: slow.signal, seconds: slow.seconds }))
    // THE DENOMINATOR IS PINNED (round 4, finding 4): the list the guard prints is the thing measured, and a floor of 20 let 50 of its 70 commands drop out of it with the run green.
    const pinned = verdictOf(mk(50), okControls, 20, null, 70)
    check('A LIST OF ANOTHER SIZE THAN THE PIN IS NOT OK: 50 of a pinned 70 and 71 of 70 each fail naming both numbers, the pinned size passes and says so, and no pin (the `--commands` list) asks nothing of the size',
      !pinned.ok && /listed 50 command\(s\) and this check pins 70/.test(pinned.problems[0]) && !verdictOf(mk(71), okControls, 20, null, 70).ok && verdictOf(mk(70), okControls, 20, null, 70).ok
        && /the guard's list is the pinned 70/.test(verdictOf(mk(70), okControls, 20, null, 70).line) && verdictOf(mk(30), okControls).ok, JSON.stringify(pinned.problems))
    const live = spawnSync('python3', ['scripts/check-browser-gate.py', '--plain-commands'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    check('THE PIN IS THE GUARD\'S COUNT TODAY: `python3 scripts/check-browser-gate.py --plain-commands` lists exactly EXPECTED_COMMANDS commands (change the constant with the step that changes the list)',
      live.status === 0 && (() => { try { return JSON.parse(live.stdout).length === EXPECTED_COMMANDS } catch { return false } })(), `status ${live.status}; ${live.stderr.slice(0, 200)}`)

    // THE DOOR'S COMPARISON (`--pin-only`, which .githooks/pre-commit runs on every commit as `npm run check:no-launch-pin`): the verdict over each size of list, over each way the guard can fail to give one, and the real entry over a list of each size
    // and over the real guard. The sizes are built from EXPECTED_COMMANDS and never written as numbers, so a pin move edits nothing in these rows (the older rows above tie literal sizes to the constant; these do not add to that).
    const listingOf = n => ({ status: 0, stdout: JSON.stringify(Array.from({ length: n }, (_, i) => ({ cmd: ['node', `scripts/x${i}.mjs`, '--self-test'], why: 'self-test' }))), stderr: '' })
    const pinSame = pinOnlyVerdict(listingOf(EXPECTED_COMMANDS)), pinFewer = pinOnlyVerdict(listingOf(EXPECTED_COMMANDS - 1)), pinMore = pinOnlyVerdict(listingOf(EXPECTED_COMMANDS + 1))
    check('THE DOOR ASKS THE PIN OF THE LIST: a list of exactly EXPECTED_COMMANDS is ok and says both numbers; one fewer and one more each fail, and each says the size listed and the size pinned (3 sizes)',
      pinSame.ok && pinSame.line.includes(`lists ${EXPECTED_COMMANDS} command(s)`) && pinSame.line.includes(`pinned ${EXPECTED_COMMANDS}`)
        && !pinFewer.ok && pinFewer.line.includes(`lists ${EXPECTED_COMMANDS - 1} command(s)`) && pinFewer.line.includes(`pins ${EXPECTED_COMMANDS}`)
        && !pinMore.ok && pinMore.line.includes(`lists ${EXPECTED_COMMANDS + 1} command(s)`) && pinMore.line.includes(`pins ${EXPECTED_COMMANDS}`), JSON.stringify([pinSame, pinFewer, pinMore]))
    // Each shape below is one only a single clause of pinOnlyVerdict refuses: a list of the pinned size behind an exit 1 passes the size clause, and so do an object and a string as long as the pin, so each shape is a clause that cannot be deleted unseen.
    const sizedList = listingOf(EXPECTED_COMMANDS).stdout
    const refusals = [
      ['the guard exited 1 after printing a list of the pinned size', { status: 1, stdout: sizedList, stderr: 'ModuleNotFoundError: No module named yaml' }, /^NOT ESTABLISHED: .* exited 1, so the guard's list was not read: ModuleNotFoundError/],
      ['the guard did not start at all (no status, an error)', { status: null, stdout: '', stderr: '', error: new Error('spawnSync python3 ENOENT') }, /^NOT ESTABLISHED: .* exited without a status, so the guard's list was not read: Error: spawnSync python3 ENOENT/],
      ['the guard printed a traceback and exited 0', { status: 0, stdout: 'Traceback (most recent call last):', stderr: '' }, /^NOT ESTABLISHED: .* is not a JSON array \(Traceback/],
      ['the guard printed an object whose length is the pinned size', { status: 0, stdout: JSON.stringify({ length: EXPECTED_COMMANDS }), stderr: '' }, /^NOT ESTABLISHED: .* is not a JSON array/],
      ['the guard printed a string as long as the pin', { status: 0, stdout: JSON.stringify('x'.repeat(EXPECTED_COMMANDS)), stderr: '' }, /^NOT ESTABLISHED: .* is not a JSON array/],
      ['the guard printed nothing and exited 0', { status: 0, stdout: '', stderr: '' }, /^NOT ESTABLISHED: .* is not a JSON array \(nothing\)/],
      ['the guard printed an empty list', { status: 0, stdout: '[]', stderr: '' }, /^FAIL: the guard lists 0 command\(s\)/],
    ].map(([what, listing, re]) => { const v = pinOnlyVerdict(listing); return { what, v, held: !v.ok && re.test(v.line) } })
    check('...AND A GUARD THAT DID NOT GIVE A LIST IS A REFUSAL, NEVER A PASS: an exit 1 behind a list of the right size, no start at all, a traceback, an object and a string as long as the pin, nothing, and an empty list each refuse, each with its own wording (7 shapes)',
      refusals.every(r => r.held), refusals.filter(r => !r.held).map(r => `${r.what}: ${JSON.stringify(r.v)}`).join(' | '))
    const pinEntry = extra => spawnSync(process.execPath, [join(ROOT, 'scripts', 'no-launch-check.mjs'), '--pin-only', ...extra], { cwd: ROOT, encoding: 'utf8' })
    const entrySame = pinEntry(['--listing', put('pin-same.json', sizedList)]), entryFewer = pinEntry(['--listing', put('pin-fewer.json', listingOf(EXPECTED_COMMANDS - 1).stdout)]), entryMore = pinEntry(['--listing', put('pin-more.json', listingOf(EXPECTED_COMMANDS + 1).stdout)])
    const entryGone = pinEntry(['--listing', join(work, 'pin-no-such-file.json')]), entryBare = pinEntry(['--listing'])
    check('THE REAL ENTRY, `--pin-only --listing FILE`: a list of the pinned size exits 0 and prints one ok line; one fewer and one more exit 1 and name both sizes; a file that is not there and a `--listing` with no file exit 1 as NOT ESTABLISHED, not as a pass (5 runs)',
      entrySame.status === 0 && new RegExp(`^no-launch pin: ok: the guard lists ${EXPECTED_COMMANDS} command\\(s\\)`).test(entrySame.stdout) && entrySame.stdout.trim().split('\n').length === 1
        && entryFewer.status === 1 && entryFewer.stdout.includes(`lists ${EXPECTED_COMMANDS - 1} command(s)`) && entryFewer.stdout.includes(`pins ${EXPECTED_COMMANDS}`)
        && entryMore.status === 1 && entryMore.stdout.includes(`lists ${EXPECTED_COMMANDS + 1} command(s)`) && entryMore.stdout.includes(`pins ${EXPECTED_COMMANDS}`)
        && entryGone.status === 1 && /^no-launch pin: NOT ESTABLISHED: cannot read the listing file \(.*pin-no-such-file\.json\)/.test(entryGone.stdout) && entryBare.status === 1 && /^no-launch pin: NOT ESTABLISHED: cannot read the listing file \(undefined\)/.test(entryBare.stdout),
      JSON.stringify([entrySame, entryFewer, entryMore, entryGone, entryBare].map(r => ({ status: r.status, out: r.stdout.slice(0, 200), err: r.stderr.slice(0, 120) }))))
    const entryLive = pinEntry([])
    check('THE REAL ENTRY OVER THE REAL GUARD: `node scripts/no-launch-check.mjs --pin-only`, as the hook runs it, exits 0 today and its one line says the guard lists EXPECTED_COMMANDS commands (it asks `python3 scripts/check-browser-gate.py --plain-commands` itself)',
      entryLive.status === 0 && new RegExp(`^no-launch pin: ok: the guard lists ${EXPECTED_COMMANDS} command\\(s\\), the pinned ${EXPECTED_COMMANDS}`).test(entryLive.stdout), JSON.stringify({ status: entryLive.status, out: entryLive.stdout.slice(0, 300), err: entryLive.stderr.slice(0, 200) }))

    // A CHILD STARTED WITHOUT THE TRAP'S NODE_OPTIONS runs outside the trap, so scripts/ is scanned for a line that names it, BY ALLOWLIST: every such line must be on the list, per file, whatever else is on it. The
    // inputs are LITERAL, one file each, so a scan that stops refusing a spelling loses an offender and not a fixture (round 5: a line with an append AND a replace, an append then a strip, code after a leading
    // block comment, the four quote and escape and slash spellings a comment cutter mishandles, and npm's own three spellings all read clean under the classifier this replaced).
    const scanDir = join(dir, 'scan')
    mkdirSync(join(scanDir, 'sub'), { recursive: true })
    const OFFENDING = {
      'replaces.mjs': "go({ NODE_OPTIONS: '--require x' })", 'quoted.mjs': "go({ 'NODE_OPTIONS': '--require x' })", 'quoted2.mjs': 'go({ "NODE_OPTIONS": "--require x" })',
      'shorthand.mjs': 'const NODE_OPTIONS = "--require x"; go({ NODE_OPTIONS })', 'assign.mjs': "env.NODE_OPTIONS = '--require x'", 'delete.mjs': 'delete env.NODE_OPTIONS',
      'trailing.mjs': "go({ NODE_OPTIONS: '--require x' }) // ${process.env.NODE_OPTIONS ?? ''} --require",
      'envassign.mjs': "process.env.NODE_OPTIONS = '--require x'", 'envdelete.mjs': 'delete process.env.NODE_OPTIONS',
      'message.mjs': "console.log('NODE_OPTIONS is not set')",
      'sameline.mjs': "go({ ...process.env, NODE_OPTIONS: process.env.NODE_OPTIONS?.replace(/--require=\\S+/g, '') })",
      'filter.mjs': "go(Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_OPTIONS')))",
      'envu.mjs': 'execSync("env -u NODE_OPTIONS node x.mjs")', 'unset.mjs': 'execSync("unset NODE_OPTIONS; node x.mjs")',
      'reflect.mjs': 'Reflect.deleteProperty(env, "NODE_OPTIONS")', 'computed.mjs': 'go({ ["NODE_OPTIONS"]: "--x" })',
      'andread.mjs': "go({ NODE_OPTIONS: process.env.NODE_OPTIONS && '--x' })",
      'bracket.mjs': "env['NODE_OPTIONS'] = ''", 'comma.mjs': 'go({ ...process.env, NODE_OPTIONS })', 'hidden.mjs': "go({ a: 'x // y', NODE_OPTIONS: '--x' })",
      'script.cjs': "env.NODE_OPTIONS = ''", 'script.js': "env.NODE_OPTIONS = ''", 'sub/deep.mjs': "env.NODE_OPTIONS = ''",
      // round 5, A0: the same line class, with the appending form on it, or a comment in front of it
      'v1-append-and-replace.mjs': "const a = { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --no-warnings` }, b = { ...process.env, NODE_OPTIONS: '--no-warnings' }",
      'v2-append-then-strip.mjs': "go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --no-warnings`.replace(/--require=\\S+/g, '') })",
      'v5-leading-block-comment.mjs': "/* c */ execFileSync(node, [child], { env: { ...process.env, NODE_OPTIONS: '--no-warnings' } })",
      // round 5, A1: what a quote-aware comment cutter mishandles (a double quote, a backtick, an escaped quote, a slash that is not a comment)
      'q-double.mjs': 'go({ a: "x // y", NODE_OPTIONS: \'--x\' })', 'q-backtick.mjs': "go({ a: `x // y`, NODE_OPTIONS: '--x' })",
      'q-escape.mjs': "go({ a: 'it\\'s // x', NODE_OPTIONS: '--x' })", 'q-slash.mjs': "go(p.split(/\\//), { NODE_OPTIONS: '--x' })",
      // round 5, B10: npm's own spellings, which npm turns into the NODE_OPTIONS of the script it starts
      'npm-lower.mjs': "execSync('npm run launch --silent', { env: { ...process.env, npm_config_node_options: '--max-old-space-size=100' } })",
      'npm-upper.mjs': "execSync('npm run launch --silent', { env: { ...process.env, NPM_CONFIG_NODE_OPTIONS: '--max-old-space-size=100' } })",
      'npm-flag.mjs': "execSync('npm run launch --silent --node-options=--max-old-space-size=100')",
      'npm-flag-word.mjs': "execFileSync('npm', ['run', 'launch', '--node-options', '--max-old-space-size=100'])",
      // a comment that names it is not exempt: it is on the list or it says it without the word
      'comment.mjs': '// NODE_OPTIONS=--require x is only written here', 'docline.mjs': ' * NODE_OPTIONS: a doc comment line',
      'table.mjs': '    find: "go({ NODE_OPTIONS: x })",',
    }
    for (const [name, line] of Object.entries(OFFENDING)) writeFileSync(join(scanDir, name), `${line}\n`)
    // ON THE LIST, in the file it is listed for: clean. Everything else about these files is refused: an edited line, the same line in another file, a second line beside a listed one.
    const APPEND_LINE = "process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --require x`"
    writeFileSync(join(scanDir, 'envappend.mjs'), `${APPEND_LINE}\n`)
    writeFileSync(join(scanDir, 'inherits.mjs'), "  go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require x`.trim() })  \n")           // listed trimmed: indentation does not matter
    writeFileSync(join(scanDir, 'listed-comment.mjs'), '// NODE_OPTIONS=--require x is only written here\n')
    writeFileSync(join(scanDir, 'edited.mjs'), "process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --require y`\n")                // listed as `--require x`: the edit is a different line
    writeFileSync(join(scanDir, 'beside.mjs'), `${APPEND_LINE}\ngo({ ...process.env, NODE_OPTIONS: '--x' })\n`)                              // the listed line, and a replacing one beside it
    writeFileSync(join(scanDir, 'elsewhere.mjs'), `${APPEND_LINE}\n`)                                                                          // the listed text, in a file it is not listed for
    writeFileSync(join(scanDir, 'plain.mjs'), "console.log('nothing to see')\n")                                                              // names nothing: not counted
    writeFileSync(join(scanDir, 'notes.txt'), 'env.NODE_OPTIONS = ""\n')                       // not a script: its extension is not read
    mkdirSync(join(scanDir, 'node_modules'), { recursive: true })
    writeFileSync(join(scanDir, 'node_modules', 'dep.mjs'), 'env.NODE_OPTIONS = ""\n')          // a dependency is not ours
    const KNOWN_FIXTURE = {
      'scripts/envappend.mjs': [APPEND_LINE], 'scripts/inherits.mjs': ["go({ NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require x`.trim() })"],
      'scripts/listed-comment.mjs': ['// NODE_OPTIONS=--require x is only written here'],
      'scripts/edited.mjs': [APPEND_LINE], 'scripts/beside.mjs': [APPEND_LINE],
      'scripts/gone.mjs': ['a listed file that does not exist'],                                       // stale: the file is not there
      'scripts/plain.mjs': ['a listed line that is not in its file'],                                    // stale: the file names nothing
    }
    const scanned = scanTrapLoss(scanDir, KNOWN_FIXTURE)
    const OFFENDING_NAMES = ['replaces', 'quoted', 'quoted2', 'shorthand', 'assign', 'delete', 'trailing', 'envassign', 'envdelete', 'message', 'sameline', 'filter', 'envu', 'unset', 'reflect', 'computed', 'andread', 'bracket', 'comma', 'hidden',
      'script.cjs', 'script.js', 'sub/deep', 'v1-append-and-replace', 'v2-append-then-strip', 'v5-leading-block-comment', 'q-double', 'q-backtick', 'q-escape', 'q-slash', 'npm-lower', 'npm-upper', 'npm-flag', 'npm-flag-word', 'comment', 'docline', 'table']
    const withExt = n => (/\.[cm]?js$/.test(n) ? n : `${n}.mjs`)
    const EXPECTED_OFFENDERS = [...OFFENDING_NAMES.map(n => `scripts/${withExt(n)}:1`), 'scripts/edited.mjs:1', 'scripts/beside.mjs:2', 'scripts/elsewhere.mjs:1'].sort()
    const gotAt = scanned.offenders.map(o => o.at).sort()
    check('SCAN, ALLOWLIST: 40 lines that name the node options and are not on the list are each refused with its file, line and text (every spelling the earlier classifiers read clean: append and replace on one line, append then strip, code after a leading block comment, the quote/escape/slash forms, npm\'s three spellings, comments and the mutation table\'s text, a .cjs, a .js, a subdirectory)',
      JSON.stringify(gotAt) === JSON.stringify(EXPECTED_OFFENDERS) && OFFENDING_NAMES.length === 37 && Object.keys(OFFENDING).length === 37 && gotAt.length === 40, JSON.stringify({ expected: EXPECTED_OFFENDERS, got: gotAt }))
    check('...and the offender carries the line\'s own text (v1, the append-and-replace line, is refused WITH the appending form on it)', scanned.offenders.some(o => o.at === 'scripts/v1-append-and-replace.mjs:1' && o.text === OFFENDING['v1-append-and-replace.mjs']), JSON.stringify(scanned.offenders.find(o => /v1-append/.test(o.at))))
    check('...and four lines ON the list are clean: the appending form, the same line with indentation around it, a listed comment, and the listed line of a file that also holds another (only the other is refused)',
      !gotAt.some(a => /envappend|inherits|listed-comment/.test(a)) && gotAt.includes('scripts/beside.mjs:2') && !gotAt.includes('scripts/beside.mjs:1'), JSON.stringify(gotAt.filter(a => /envappend|inherits|listed-comment|beside/.test(a))))
    check('...and the list is PER FILE: a listed line in a file it is not listed for is refused (elsewhere.mjs), and an edit of a listed line is a different line (edited.mjs)', gotAt.includes('scripts/elsewhere.mjs:1') && gotAt.includes('scripts/edited.mjs:1'), JSON.stringify(gotAt.filter(a => /elsewhere|edited/.test(a))))
    check('...and a STALE entry is reported (a listed file that does not exist, a listed line that is not in its file, a listed line that was edited), and nothing else is: 3 stale of 7 listed lines',
      JSON.stringify(scanned.stale.map(t => `${t.file}|${t.text}`).sort()) === JSON.stringify([`scripts/edited.mjs|${APPEND_LINE}`, 'scripts/gone.mjs|a listed file that does not exist', 'scripts/plain.mjs|a listed line that is not in its file']), JSON.stringify(scanned.stale))
    check('...and the denominators are what was scanned: 44 scripts (a .txt and node_modules are not read, nor are they counted) holding 44 lines that name the node options, of which 4 are on the list',
      scanned.files === 44 && scanned.lines === 44 && scanned.lines - scanned.offenders.length === 4, JSON.stringify({ files: scanned.files, lines: scanned.lines, offenders: scanned.offenders.length }))
    const real = scanTrapLoss(join(ROOT, 'scripts'))
    check(`...and the real scripts/ has every line that names the node options on the list and every listed line still there (${real.lines - real.offenders.length} of ${real.lines} lines on the list in ${real.files} scripts, ${real.stale.length} stale)`,
      ...scanCheckOf(real))
    // THE DETAIL SAYS HOW TO FIX IT (round 6, O-new-1: rewording a listed comment printed only a JSON dump; the sentence that names the remedy came from verdictOf, which `--self-test && no-argument` never reaches). A reworded line is an
    // offender (the new text) and a stale entry (the old): both sentences, with the remedy, are in the detail, read here from the pair `scanCheckOf` hands the check above.
    const rewordedScan = { files: 60, lines: 12, offenders: [{ at: 'scripts/x.mjs:7', text: '// the reworded line NODE_OPTIONS' }], stale: [{ file: 'scripts/x.mjs', text: '// the old line NODE_OPTIONS' }] }
    const [rewordedPass, reworded] = scanCheckOf(rewordedScan)
    const [cleanPass, cleanDetail] = scanCheckOf({ files: 60, lines: 12, offenders: [], stale: [] })
    check('THE REAL-SCAN DETAIL SAYS HOW TO FIX A REWORDED LISTED LINE: the new line with its file and line, the sentence that says to add it to the list on purpose, the old line, and the sentence that says to delete it (the same sentences verdictOf prints); a clean scan passes with no detail, and a scan that read too little fails and says so',
      rewordedPass === false && /scripts\/x\.mjs:7 names the node options in a line that is not on the list/.test(reworded) && /the reworded line/.test(reworded) && /add the line to the list on purpose/.test(reworded)
        && /scripts\/x\.mjs is listed with a line that is no longer in it: `\/\/ the old line/.test(reworded) && /delete it from KNOWN_NODE_OPTIONS_LINES/.test(reworded) && /the reworded line is refused above: add that one on purpose and delete this one/.test(reworded)
        && cleanPass === true && cleanDetail === '' && scanCheckOf(scanOk)[0] === false && /the scan read 5 script\(s\) and 3 line\(s\) that name the node options, fewer than the 50 and 10/.test(scanCheckOf(scanOk)[1]),
      reworded)
    // THE PASS CONDITION OF THE REAL-SCAN CHECK, ONE CLAUSE AT A TIME (round 6b, F-A-1). Every scan handed to scanCheckOf above is wrong in two ways at once (an offender AND a stale entry; too few scripts AND too few lines), so the
    // condition could lose any ONE of its four clauses (the offenders, the stale entries, the floor on scripts, the floor on lines) and every one of them still failed, for the other reason: all four deletions left the self-test
    // unchanged. A LITERAL table of [offenders, stale, lines, files] and the pass each must give; each row differs from the clean one in exactly one thing, and one row sits exactly AT both floors (they are >=).
    const scanRow = ([o, s, lines, files]) => ({ files, lines, offenders: Array.from({ length: o }, (_, i) => ({ at: `scripts/o${i}.mjs:1`, text: 'go({ a: 1 })' })), stale: Array.from({ length: s }, (_, i) => ({ file: `scripts/s${i}.mjs`, text: 'a line that is gone' })) })
    const PASS_ROWS = [
      ['clean, above both floors', [0, 0, 12, 60], true],
      ['clean, exactly AT both floors (50 scripts, 10 lines)', [0, 0, 10, 50], true],
      ['one offender, nothing else wrong', [1, 0, 12, 60], false],
      ['one stale entry, nothing else wrong', [0, 1, 12, 60], false],
      ['one script under the floor, nothing else wrong (49 of 50)', [0, 0, 12, 49], false],
      ['one line under the floor, nothing else wrong (9 of 10)', [0, 0, 9, 60], false],
    ]
    const rowsWrong = PASS_ROWS.filter(([, row, want]) => scanCheckOf(scanRow(row))[0] !== want).map(([what]) => what)
    check('THE REAL-SCAN CHECK PASSES ONLY ON A CLEAN SCAN THAT READ ENOUGH, ONE CLAUSE AT A TIME: six literal rows of [offenders, stale, lines, files] (clean; clean exactly at the floors; and an offender, a stale entry, 49 scripts, 9 lines, each alone) give the pass they should, so none of the four clauses can be dropped and neither floor loosened to > with the check unchanged',
      PASS_ROWS.length === 6 && rowsWrong.length === 0, `the wrong pass for: ${rowsWrong.join('; ')}`)
    // ONE SENTENCE FOR EACH PROBLEM, WHEREVER IT IS PRINTED (round 6b, F-A-1). verdictOf speaks in the no-argument run and the real-scan check in the self-test, and `--self-test && node scripts/no-launch-check.mjs` reads the second and never
    // the first: they must say the same words (the remedy included). Read from both, over a stale entry alone, an offender alone and the pair a reworded listed line makes. verdictOf's problems are the scan's, one each and in this order.
    const SAME_ROWS = [
      ['a stale entry alone', { files: 60, lines: 12, offenders: [], stale: [{ file: 'scripts/x.mjs', text: '// the old line' }] }],
      ['an offender alone', { files: 60, lines: 12, offenders: [{ at: 'scripts/x.mjs:7', text: '// the new line' }], stale: [] }],
      ['both, as a reworded listed line is', { files: 60, lines: 12, offenders: [{ at: 'scripts/x.mjs:7', text: '// the new line' }], stale: [{ file: 'scripts/x.mjs', text: '// the old line' }] }],
    ]
    const sayDifferent = SAME_ROWS.filter(([, sc]) => { const v = verdictOf(mk(30), okControls, 20, sc); return v.ok || v.problems.length !== sc.offenders.length + sc.stale.length || v.problems.join('\n      → ') !== scanCheckOf(sc)[1] }).map(([what]) => what)
    check('THE VERDICT AND THE REAL-SCAN CHECK SAY THE SAME WORDS: for a stale entry alone, an offender alone and a reworded line (both), the problems verdictOf prints, joined as the check joins them, are the text the check prints, so a copy of either sentence that loses its remedy is a difference',
      SAME_ROWS.length === 3 && sayDifferent.length === 0, `different for: ${sayDifferent.join('; ')}`)

    // THE NODE VERSION GUARD: reachable. A named import of registerHooks is a link error on a Node without it, before any message.
    check('A NODE WITHOUT registerHooks IS REPORTED, not a link error: the test is `typeof` on the namespace', trapSupported({}) === false && trapSupported({ registerHooks() {} }) === true && trapSupported() === true, `this Node ${process.version}`)

    // MAIN, END TO END: this very file, started as the CI step starts it (`--commands FILE` stands in for the guard's list), with its exit status. The path that measures the 69 commands is the one
    // under test, so a break in the runner, in the exit, or in what is read back from the log fails here (review 2026-11-15, finding 11: all three survived).
    const mainOver = (name, list, env = {}) => {
      const f = join(dir, `${name}.json`)
      writeFileSync(f, JSON.stringify(list))
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--commands', f], { encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, ...env } })
      return { status: r.status, out: `${r.stdout}${r.stderr}` }
    }
    const mainClean = mainOver('clean', [{ cmd: [process.execPath, put('m-clean.mjs', `console.log('x')\n`)], why: 'self-test' }])
    check('MAIN, END TO END: a list of commands that launch nothing exits 0, prints its denominator and the controls\' count, and says so',
      mainClean.status === 0 && /checked 1 of 1 commands: 1 exited 0 with 0 launches; controls: 3 of 3 saw a launch/.test(mainClean.out) && /verdict: no browser-free self-test/.test(mainClean.out), `exit ${mainClean.status}; ${mainClean.out.slice(-300)}`)
    const mainDirty = mainOver('dirty', [{ cmd: [process.execPath, put('m-dirty.mjs', `import { chromium } from 'playwright'\ntry { await chromium.launch() } catch {}\n`)], why: 'self-test' }])
    check('...a list with a command that attempts a launch (swallowed) exits 1, names it, and says NOT ESTABLISHED OR VIOLATED',
      mainDirty.status === 1 && /attempted a browser launch \(chromium\.launch\)/.test(mainDirty.out) && /NOT ESTABLISHED OR VIOLATED/.test(mainDirty.out), `exit ${mainDirty.status}; ${mainDirty.out.slice(-300)}`)
    const mainMixed = mainOver('mixed', [
      { cmd: [process.execPath, put('m-a.mjs', `await new Promise(r => setTimeout(r, 500))\nconsole.log('a')\n`)], why: 'self-test' },
      { cmd: [process.execPath, put('m-b.mjs', `import { chromium } from 'playwright'\ntry { await chromium.launch() } catch {}\n`)], why: 'self-test' },
      { cmd: [process.execPath, put('m-c.mjs', `await new Promise(r => setTimeout(r, 500))\nconsole.log('c')\n`)], why: 'self-test' }], { NO_LAUNCH_JOBS: '3' })
    const problemLines = mainMixed.out.split('\n').filter(l => /^\s*PROBLEM /.test(l)), okLines = mainMixed.out.split('\n').filter(l => /^\s*ok /.test(l))
    check('...each command has a log of its own: of three, the one that launches is the one named, and the two that do not are not charged with it',
      mainMixed.status === 1 && problemLines.length === 1 && /m-b\.mjs/.test(problemLines[0]) && okLines.length === 2 && /1 launch\(es\)/.test(problemLines[0]) && /checked 3 of 3 commands: 2 exited 0 with 0 launches/.test(mainMixed.out),
      `exit ${mainMixed.status}; ${mainMixed.out.slice(-400)}`)
    const PLAN_ARGS = { cmds: ['c'], trap: 't', dir: 'd', width: 3 }
    const askedOfGuard = mainOptions(null), askedOfFile = mainOptions('f.json')
    check('MAIN ASKS OF THE GUARD\'S LIST WHAT IT ASKS, BY KEY (not by the order of the keys, round 5, A5): a floor of MIN_COMMANDS (20), the pinned count (81) and the scan of scripts/; `--commands FILE` asks a floor of one command, no pin and no scan',
      askedOfGuard.floor === MIN_COMMANDS && askedOfGuard.expected === EXPECTED_COMMANDS && askedOfGuard.scan === true && askedOfFile.floor === 1 && askedOfFile.expected === null && askedOfFile.scan === false && MIN_COMMANDS === 20 && EXPECTED_COMMANDS === 81,
      JSON.stringify([askedOfGuard, askedOfFile]))
    // planFor() is the whole of what main() hands to measure(): read BY KEY, for the guard's list and for `--commands`.
    const planGuard = planFor(null, PLAN_ARGS), planFile = planFor('f.json', PLAN_ARGS)
    check('planFor, BY KEY, hands measure() the commands, the trap, the width and the directory it was given, and for the guard\'s list the floor 20, the pin 81 and a scan of scripts/ that read real scripts; for `--commands` a floor of 1, no pin and no scan',
      planGuard.cmds === PLAN_ARGS.cmds && planGuard.trap === 't' && planGuard.dir === 'd' && planGuard.width === 3 && planGuard.floor === 20 && planGuard.expected === 81 && planGuard.scan !== null && planGuard.scan.files >= 50
        && planFile.cmds === PLAN_ARGS.cmds && planFile.width === 3 && planFile.floor === 1 && planFile.expected === null && planFile.scan === null,
      JSON.stringify({ planGuard: { ...planGuard, scan: planGuard.scan && { files: planGuard.scan.files } }, planFile }))
    // THE REAL ENTRY ON THE DEFAULT PATH (round 5, A4 and A5): nothing ran main() with the options of the guard's list, because every fixture above passes `--commands`. This file is COPIED into a fixture root whose
    // scripts/check-browser-gate.py is a stand-in that prints N commands (each a clean `true`), and started with no arguments, as the CI step starts it: the floor, the pin and the scan of that root's scripts/ are asked of
    // the list by exit status. The sizes are LITERAL (20 is the floor, 81 the pin), and the check below ties them to the constants.
    const cliRun = (name, n, extra = {}) => {
      const root = join(dir, `cli-${name}`)
      mkdirSync(join(root, 'scripts'), { recursive: true })
      copyFileSync(fileURLToPath(import.meta.url), join(root, 'scripts', 'no-launch-check.mjs'))
      copyFileSync(join(ROOT, 'scripts', 'checks.mjs'), join(root, 'scripts', 'checks.mjs'))
      for (const [f, lines] of Object.entries(KNOWN_NODE_OPTIONS_LINES)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), `${lines.join('\n')}\n`) }   // stand-ins holding the listed lines, so the root's scripts/ is the real one's as far as the list can tell
      writeFileSync(join(root, 'scripts', 'check-browser-gate.py'), `import json, sys\nassert sys.argv[1:] == ['--plain-commands'], sys.argv\nprint(json.dumps([{'cmd': ['true', 'scripts/clean.mjs'], 'why': 'self-test'}] * ${n}))\n`)
      for (const [f, src] of Object.entries(extra)) writeFileSync(join(root, 'scripts', f), src)
      const r = spawnSync(process.execPath, [join(root, 'scripts', 'no-launch-check.mjs')], { cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, NO_LAUNCH_JOBS: '2' } })
      return { status: r.status, out: `${r.stdout}${r.stderr}` }
    }
    const cli20 = cliRun('20', 20), cli70 = cliRun('81', 81), cli71 = cliRun('82', 82), cli3 = cliRun('3', 3), cliScan = cliRun('scan', 81, { 'offender.mjs': "go({ NODE_OPTIONS: 'x' })\n" })
    check('THE REAL ENTRY, GUARD LIST OF 20 (the floor is met, the pin is 81): exits non-zero and says the guard listed 20 and this check pins 81, and is not the floor that refused it',
      cli20.status === 1 && /the guard listed 20 command\(s\) and this check pins 81/.test(cli20.out) && !/fewer than the 20/.test(cli20.out) && /verdict: NOT ESTABLISHED OR VIOLATED/.test(cli20.out), `exit ${cli20.status}; ${cli20.out.slice(-400)}`)
    check('...A LIST OF 81 CLEAN COMMANDS exits 0, prints its denominator, the pin it was held to and the scan it made of the fixture root\'s scripts/',
      cli70.status === 0 && /checked 81 of 81 commands: 81 exited 0 with 0 launches; controls: 3 of 3 saw a launch; the guard's list is the pinned 81; scanned \d+ scripts: (\d+) of \1 lines that name the node options are on the list, 0 listed line\(s\) are gone/.test(cli70.out) && /verdict: no browser-free self-test/.test(cli70.out), `exit ${cli70.status}; ${cli70.out.slice(-400)}`)
    check('...A LIST OF 82 exits non-zero and names both numbers (82 listed, 81 pinned)', cli71.status === 1 && /the guard listed 82 command\(s\) and this check pins 81/.test(cli71.out), `exit ${cli71.status}; ${cli71.out.slice(-300)}`)
    check('...A LIST OF 3 is refused by the FLOOR as well as the pin (both messages): the floor MIN_COMMANDS reaches measure() from main() unchanged', cli3.status === 1 && /only 3 command\(s\) were measured, fewer than the 20/.test(cli3.out) && /pins 81/.test(cli3.out), `exit ${cli3.status}; ${cli3.out.slice(-300)}`)
    check('...AND A SCRIPT IN THE ROOT\'S scripts/ THAT NAMES THE NODE OPTIONS OFF THE LIST fails a list of 81 clean commands, naming the file and line: the scan of scripts/ reaches measure() from main()',
      cliScan.status === 1 && /scripts\/offender\.mjs:1 names the node options in a line that is not on the list/.test(cliScan.out) && /81 exited 0 with 0 launches/.test(cliScan.out), `exit ${cliScan.status}; ${cliScan.out.slice(-400)}`)
    const mainEmpty = mainOver('empty', [])
    check('...and an empty list exits 1 (a list that measured nothing is not a pass)', mainEmpty.status === 1 && /only 0 command\(s\) were measured/.test(mainEmpty.out), `exit ${mainEmpty.status}; ${mainEmpty.out.slice(-200)}`)
    // The floor of the guard's own list is MIN_COMMANDS, and `main()` applies it to the real list: measure() with that floor, not main()'s `--commands` one.
    const floored = await measure({ cmds: [{ cmd: [process.execPath, put('m-d.mjs', `console.log('d')\n`)], why: 'self-test' }], trap: trap2, dir: join(dir, 'floor'), width: 1, say: () => {} })
    check('THE COMMANDS THAT WAIT ON TIMINGS ARE THE MUTATION HARNESS AND THE COMPILE WATCHER\'S SELF-TEST', HEAVY.has('scripts/mutation-check.mjs') && HEAVY.has('scripts/mutation-lib.mjs') && HEAVY.size === 2, [...HEAVY].join())
    // ...and they are MEASURED FIRST AND ALONE (round 4, finding 6: `heavy = []` left the self-test green and put the timing-sensitive command back in the pool). Four scripts that each take 300 ms and log their
    // start and end; the one named like the harness is listed in the middle, and no other may have started before it ended.
    const orderDir = join(dir, 'order')
    mkdirSync(join(orderDir, 'scripts'), { recursive: true })
    const stamp = n => `import { appendFileSync } from 'node:fs'\nconst t0 = Date.now()\nawait new Promise(r => setTimeout(r, 300))\nappendFileSync(${JSON.stringify(join(orderDir, 'order.log'))}, ${JSON.stringify(n)} + ' ' + t0 + ' ' + Date.now() + '\\n')\n`
    // The two HEAVY commands are the harness's and the compile watcher's (round 5, A6: `Promise.all` over them left the self-test green, and the probe printed overlap=true): both are listed, apart, among four others.
    for (const n of ['mutation-check', 'mutation-lib', 'l0', 'l1', 'l2', 'l3']) writeFileSync(join(orderDir, 'scripts', `${n}.mjs`), stamp(n))
    await measure({ cmds: ['l0', 'mutation-check', 'l1', 'mutation-lib', 'l2', 'l3'].map(n => ({ cmd: [process.execPath, `scripts/${n}.mjs`], why: 'self-test' })), trap: trap2, dir: join(dir, 'order-run'), width: 4, floor: 1, cwd: orderDir, say: () => {} })
    const stamps = Object.fromEntries(readFileSync(join(orderDir, 'order.log'), 'utf8').split('\n').filter(Boolean).map(l => { const [n, a, b] = l.split(' '); return [n, [Number(a), Number(b)]] }))
    const heavyEnd = Math.max(stamps['mutation-check'][1], stamps['mutation-lib'][1])
    check('THE HARNESS\'S COMMAND IS MEASURED FIRST AND ALONE: of six commands the two heavy ones started first, ended, and only then did the other four start',
      Object.keys(stamps).length === 6 && ['l0', 'l1', 'l2', 'l3'].every(n => stamps[n][0] >= heavyEnd), JSON.stringify(stamps))
    check('THE TWO HEAVY COMMANDS ARE NOT MEASURED AT THE SAME TIME EITHER: one ended before the other started (300 ms each, so an overlap is 300 ms long)',
      stamps['mutation-check'][1] <= stamps['mutation-lib'][0] || stamps['mutation-lib'][1] <= stamps['mutation-check'][0], JSON.stringify(stamps))
    // THE LABEL OF EACH COMMAND IS THE VERDICT'S (round 5, A2): a SIGKILLed command printed `ok` under a label of its own that read `!r.exit`. Three commands, one each way of ending, through measure()'s own output.
    const printed = []
    const labelled = await measure({ cmds: [
      { cmd: [process.execPath, put('lbl-kill.mjs', `process.kill(process.pid, 'SIGKILL')\n`)], why: 'self-test' },
      { cmd: [process.execPath, put('lbl-ok.mjs', `console.log('fine')\n`)], why: 'self-test' },
      { cmd: [process.execPath, put('lbl-launch.mjs', `import { chromium } from 'playwright'\ntry { await chromium.launch() } catch {}\n`)], why: 'self-test' }], trap: trap2, dir: join(dir, 'labels'), width: 1, floor: 1, say: l => printed.push(l) })
    const labelOf = name => (printed.find(l => l.includes(name)) ?? '').trim().split(' ')[0]
    check('THE LABEL OF A COMMAND IS THE VERDICT\'S: a SIGKILLed command is `PROBLEM` (exit null), one that launches is `PROBLEM`, a clean one is `ok`, and each label is isClean of its own result',
      labelOf('lbl-kill.mjs') === 'PROBLEM' && /exit null/.test(printed.find(l => l.includes('lbl-kill.mjs')) ?? '') && labelOf('lbl-launch.mjs') === 'PROBLEM' && labelOf('lbl-ok.mjs') === 'ok'
        && labelled.results.every(r => labelOf(r.cmd[1].split('/').pop()) === (isClean(r) ? 'ok' : 'PROBLEM')) && labelled.results.length === 3 && labelled.exit === 1, JSON.stringify(printed))
    check('THE FLOOR OF THE GUARD\'S LIST (MIN_COMMANDS, 20) is what measure() asks by default: one clean command is not enough, whatever it measured', floored.exit === 1 && /fewer than the 20/.test(floored.v.problems[0]) && MIN_COMMANDS === 20, JSON.stringify(floored.v.problems))

    // WHAT A COMMAND THAT DID NOT COMPLETE PRINTED IS PRINTED, NOT ONLY THE FIRST 120 CHARACTERS OF ITS LAST LINE (2026-12-07; verify run 47490937002 could not be explained from its log: the sentence cut a failing self-test's
    // closing `::error` annotation before the detail that names what the row measured). Seven commands go through measure()'s own output, one for each way a command ends: a failing check whose output ends in an annotation
    // longer than the sentence keeps, one killed before it printed anything, one that launches, one that is clean, one that printed more than is kept, one whose output is made of workflow commands and one that crashed (stderr).
    // THE MARKERS ARE LITERAL, so a mutation of the window, of the prefix or of the print moves a marker out of the output and not out of the expectation.
    const failText = [...Array.from({ length: 6 }, (_, i) => `PASS  row ${i}`), 'FAIL  a double cycle is waited out', '      → {"ok":true,"cycles":1,"MARK-DETAIL-EARLY":1}', ...Array.from({ length: 6 }, (_, i) => `PASS  row ${i + 6}`),
      '1 of 13 checks failed', `::error title=a double cycle%2C and the digest::${'q'.repeat(300)}MARK-DETAIL-LATE`].join('\n')
    const longText = Array.from({ length: 120 }, (_, i) => `${i === 0 ? 'MARK-HEAD' : i === 119 ? 'MARK-TAIL' : 'filler'} line ${i} ${'.'.repeat(60)}`).join('\n') // about 9 000 characters, more than KEPT
    // THE HOSTILE LINES ARE BUILT FROM MARKER, never written (see MARKER): the last line holds the legacy prefix twice, mid-line, so it is in the sentence (which keeps 120 characters of it) as well as in the block.
    const midLine = `text before ${MARKER}error]MID-LINE and ${MARKER}warning]TWICE`
    const cmdText = ['plain', '::error title=x::y', '::add-mask::z', '::stop-commands::tok', `${MARKER}error]AT-THE-START`, '  ::warning::indented', midLine].join('\n')
    const evOut = []
    const evRun = await measure({ cmds: [
      ['ev-fail', `process.stdout.write(${JSON.stringify(`${failText}\n`)})\nprocess.exitCode = 1\n`],
      ['ev-kill', `process.kill(process.pid, 'SIGKILL')\n`],
      ['ev-launch', `import { chromium } from 'playwright'\ntry { await chromium.launch() } catch {}\nconsole.log('a launch')\n`],
      ['ev-ok', `console.log('a clean command')\n`],
      ['ev-long', `process.stdout.write(${JSON.stringify(`${longText}\n`)})\nprocess.exitCode = 1\n`],
      ['ev-cmds', `process.stdout.write(${JSON.stringify(`${cmdText}\n`)})\nprocess.exitCode = 1\n`],
      ['ev-throw', `throw new Error('MARK-STDERR-THROW')\n`],
    ].map(([n, src]) => ({ cmd: [process.execPath, put(`${n}.mjs`, src)], why: 'self-test' })), trap: trap2, dir: join(dir, 'evidence'), width: 1, floor: 1, say: l => evOut.push(l) })
    const evLines = evOut.join('\n').split('\n')
    const evHead = n => evLines.findIndex(l => new RegExp(`^what \`.*${n}\\.mjs\` printed `).test(l))
    const evBlock = n => { const b = []; for (let k = evHead(n) + 1; k > 0 && k < evLines.length && evLines[k].startsWith('| '); k++) b.push(evLines[k]); return b }
    const iSentence = evLines.findIndex(l => /^FAIL: `.*ev-fail\.mjs` did not complete \(exit 1: /.test(l)), iEnd = evLines.findIndex(l => /^checked 7 of 7 commands/.test(l))
    check('A COMMAND THAT DID NOT COMPLETE IS PRINTED WHOLE UNDER ITS SENTENCE: the header, then its output line for line behind `| `, come after the sentence and before the closing count, and the row detail and the annotation that closes it are in the block',
      iSentence >= 0 && evHead('ev-fail') > iSentence && iEnd > evHead('ev-fail') && /^what `.*ev-fail\.mjs` printed \(exit 1; all of it, \d+ characters\):$/.test(evLines[evHead('ev-fail')])
        && JSON.stringify(evBlock('ev-fail')) === JSON.stringify(failText.split('\n').map(l => `| ${l}`)) && evBlock('ev-fail').join('\n').includes('MARK-DETAIL-EARLY') && evBlock('ev-fail').join('\n').includes('MARK-DETAIL-LATE'),
      JSON.stringify({ iSentence, iHead: evHead('ev-fail'), iEnd, block: evBlock('ev-fail') }).slice(0, 700))
    check('...A COMMAND THAT ENDED ANOTHER WAY IS TOLD APART: the killed one prints a header with its signal and `| (nothing)`; the one that launches (its sentence names the launch) and the clean one print no evidence; five headers in all',
      /^what `.*ev-kill\.mjs` printed \(exit null, SIGKILL; all of it, 0 characters\):$/.test(evLines[evHead('ev-kill')] ?? '') && JSON.stringify(evBlock('ev-kill')) === '["| (nothing)"]'
        && evHead('ev-launch') === -1 && evHead('ev-ok') === -1 && evLines.filter(l => /^what `/.test(l)).length === 5 && evRun.exit === 1,
      JSON.stringify(evLines.filter(l => /^what `/.test(l))))
    check('...A COMMAND THAT CRASHED SHOWS ITS STDERR: the exception an uncaught throw prints is in the block (both streams are kept)',
      /^what `.*ev-throw\.mjs` printed \(exit 1; all of it, \d+ characters\):$/.test(evLines[evHead('ev-throw')] ?? '') && evBlock('ev-throw').join('\n').includes('MARK-STDERR-THROW'), JSON.stringify(evBlock('ev-throw')).slice(0, 400))
    const longHead = evLines[evHead('ev-long')] ?? ''
    const longM = /\(exit 1; the last (\d+) of (\d+) characters\):$/.exec(longHead)
    const longBlock = evBlock('ev-long').join('\n')
    check('...WHEN IT PRINTED MORE THAN IS KEPT, the header says how much of it this is (the last N of the total) and the block is the END of the output: its last line is there and its first is not',
      longM !== null && Number(longM[1]) <= KEPT && Number(longM[1]) >= KEPT - 200 && Number(longM[2]) === longText.length + 1 && longText.length + 1 > KEPT && longBlock.includes('MARK-TAIL') && !longBlock.includes('MARK-HEAD'), longHead)
    check('NO PRINTED LINE IS A WORKFLOW COMMAND: output made of error, add-mask, stop-commands and an indented warning command lines, and of lines that hold the legacy command prefix at their start and in their middle, is printed behind `| `, and no line of the run starts with `::` or holds the prefix (the runner would raise or obey it as this step\'s own)',
      evLines.every(l => !/^\s*::/.test(l) && !l.includes(MARKER)) && ['| plain', '| ::error title=x::y', '| ::add-mask::z', '| ::stop-commands::tok', '| ##\\[error]AT-THE-START', '|   ::warning::indented', '| text before ##\\[error]MID-LINE and ##\\[warning]TWICE'].every(l => evBlock('ev-cmds').includes(l)),
      JSON.stringify({ commandLines: evLines.filter(l => /^\s*::/.test(l)), prefixLines: evLines.filter(l => l.includes(MARKER)).length, block: evBlock('ev-cmds') }))
    const cmdsSentence = evLines.find(l => /^FAIL: `.*ev-cmds\.mjs` did not complete \(exit 1: /.test(l)) ?? ''
    check('...THE SENTENCE THAT NAMES THE COMMAND IS NEUTRALIZED TOO (it holds 120 characters of the last line): the prefix in it is printed with a backslash, and the text around it is as the command printed it',
      cmdsSentence.includes('(exit 1: text before ##\\[error]MID-LINE and ##\\[warning]TWICE), so it is not established that it launches nothing'), cmdsSentence)
    const notes = evLines.filter(l => /^note: /.test(l)), others = evLines.filter(l => !/^note: /.test(l)).join('\n')
    const noteN = /^note: (\d+) place\(s\) in the lines above held the runner's legacy command prefix/.exec(notes[0] ?? '')
    check('...AND THE ALTERATION IS SAID, once, with its count: five places held the prefix (two in the sentence, three in the block), five are printed with a backslash, and a run that had none (the labels run above) prints no note',
      notes.length === 1 && noteN !== null && Number(noteN[1]) === 5 && others.split('##\\[').length - 1 === 5 && !printed.some(l => /^note: /.test(l)), JSON.stringify({ notes, occurrences: others.split('##\\[').length - 1, labelsRunNotes: printed.filter(l => /^note: /.test(l)) }))
    const hostileIn = ['a ', MARKER, 'error]b ', MARKER, 'warning]c'].join(''), hashes = `#${MARKER}x`
    check('`inert` PUTS A BACKSLASH BETWEEN THE HASHES AND THE BRACKET, EVERYWHERE THE PREFIX OCCURS, AND TOUCHES NOTHING ELSE: two in one line, a prefix that follows a third hash, text that only looks like it, a non-string; a second pass changes nothing',
      MARKER === ['#', '#', '['].join('') && inert(hostileIn) === 'a ##\\[error]b ##\\[warning]c' && inert(hashes) === '###\\[x' && inert('## [ ]  #[ [## :: ##\\[') === '## [ ]  #[ [## :: ##\\[' && inert(12) === '12'
        && [hostileIn, hashes].every(s => inert(inert(s)) === inert(s) && !inert(s).includes(MARKER)), JSON.stringify([MARKER, inert(hostileIn), inert(hashes)]))
    const ownSource = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n')
    const spelling = ownSource.flatMap((l, i) => l.includes(MARKER) ? [i + 1] : [])
    check(`THIS FILE NEVER SPELLS THE LEGACY COMMAND PREFIX: none of the ${ownSource.length} lines of its source holds it (a label or a fixture that did would be a command when it was printed; the hostile lines above are built from MARKER)`, ownSource.length > 400 && spelling.length === 0, `${ownSource.length} source line(s) read; the prefix is on line(s) ${spelling.join(', ') || 'none'}`)
    const bareVerdict = verdictOf([{ ...mk(1)[0], exit: 1 }, ...mk(29)], okControls)
    check('A RESULT BUILT BY HAND, WITH NO TAIL, HAS NOTHING TO SHOW AND SAYS SO (a header and `| (nothing)`, no crash), and a verdict with every command clean carries no evidence',
      !bareVerdict.ok && bareVerdict.evidence.length === 2 && /^what `node s0\.mjs` printed \(exit 1; all of it, 0 characters\):$/.test(bareVerdict.evidence[0]) && bareVerdict.evidence[1] === '| (nothing)' && verdictOf(mk(30), okControls).evidence.length === 0,
      JSON.stringify(bareVerdict.evidence))

    // THE ARTIFACT THE CC-CMD NAMES: scripts/axis-check.mjs with its `--self-test` edited to launch is caught, and the real one is not
    if (existsSync(join(ROOT, 'build'))) {
      const copy = join(dir, 'copy')
      cpSync(join(ROOT, 'scripts'), join(copy, 'scripts'), { recursive: true })
      symlinkSync(join(ROOT, 'build'), join(copy, 'build'))
      if (existsSync(join(ROOT, 'node_modules'))) symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'))
      const realRun = await runTrapped([process.execPath, join(copy, 'scripts', 'axis-check.mjs'), '--self-test'], trap2, 'axis-real', copy, 120000)
      check('the real scripts/axis-check.mjs --self-test exits 0 with no launch (the unmutated control)', realRun.exit === 0 && realRun.launches.length === 0, JSON.stringify({ ...realRun, last: realRun.last.slice(0, 160) }))
      const src = readFileSync(join(copy, 'scripts', 'axis-check.mjs'), 'utf8')
      const anchor = "if (isMain(import.meta.url) && process.argv.includes('--self-test')) {\n  const { check, summarize } = createChecks()\n"
      check('the anchor for the mutation occurs exactly once', src.split(anchor).length === 2)
      writeFileSync(join(copy, 'scripts', 'axis-check.mjs'), src.replace(anchor, anchor + "  await (await import('playwright')).chromium.launch().catch(() => {})\n"))
      const mutated = await runTrapped([process.execPath, join(copy, 'scripts', 'axis-check.mjs'), '--self-test'], trap2, 'axis-mutated', copy, 120000)
      check('MUTATION: scripts/axis-check.mjs --self-test edited to launch is caught (>= 1 launch logged)', mutated.launches.length >= 1, JSON.stringify({ ...mutated, last: mutated.last.slice(0, 160) }))
      check('...and the verdict over it is not ok', !verdictOf([mutated, ...mk(25)], okControls).ok)
    } else {
      check('the axis-check mutation needs build/ (run `npm run build` first)', false, 'build/ is not here, so the artifact the CC-CMD names was not produced')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  finish(summarize())
} else if (isMain(import.meta.url) && process.argv.includes('--pin-only')) {
  // The door's ask (see pinOnlyVerdict). `--listing FILE` reads the list from FILE, a JSON array as the guard prints it, instead of asking the guard: how the self-test runs this very branch end to end, exit status included.
  const at = process.argv.indexOf('--listing')
  let listing = null, unread = null
  if (at === -1) listing = spawnSync('python3', ['scripts/check-browser-gate.py', '--plain-commands'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  else try { listing = { status: 0, stdout: readFileSync(process.argv[at + 1], 'utf8'), stderr: '' } } catch (e) { unread = `cannot read the listing file (${process.argv[at + 1]}): ${e.message}` }
  const v = unread === null ? pinOnlyVerdict(listing) : { ok: false, line: `NOT ESTABLISHED: ${unread}` }
  console.log(inert(`no-launch pin: ${v.line}`))
  process.exitCode = v.ok ? 0 : 1
} else if (isMain(import.meta.url)) {
  await main()
}
