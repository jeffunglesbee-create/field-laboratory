// Rule 90 for scripts/probe-espn-scoreboard-leaders.mjs (2026-12-18): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (the real path of os.tmpdir(),
// removed on exit; the tracked file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness
// error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name. The live read (`live`: the network and the files it writes) is not exercised here;
// its proof is the committed record of a run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red.
// Usage: node scripts/mutate-probe-espn-scoreboard-leaders.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/probe-espn-scoreboard-leaders.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-probe-espn-scoreboard-leaders-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// The copy sits beside a copy of checks.mjs, which the script imports.
writeFileSync(join(dir, 'checks.mjs'), readFileSync('scripts/checks.mjs', 'utf8'))
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'probe-espn-scoreboard-leaders.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // which days
  ['the day is the UTC day, not the Eastern one', "timeZone: 'America/New_York', ", ''],
  ['the days step back one day too far', 'i * 86400000', '(i + 1) * 86400000'],
  ['the default is two days, not three', 'now, n = 3', 'now, n = 2'],
  // the URL
  ['the scoreboard is asked with ?date= instead of ?dates=', 'scoreboard?dates=${day}', 'scoreboard?date=${day}'],
  ['no events are kept from a read', 'Array.isArray(r.body?.events) ? r.body.events : []', '[]'],
  // what an event is cut down to
  ['the state is read from the wrong path', 'state: comp?.status?.type?.state ?? null,', 'state: comp?.status?.state ?? null,'],
  ['a competitor\'s leaders are read from its team', 'leaders: (c.leaders ?? []).map(l => ({', 'leaders: (c.team?.leaders ?? []).map(l => ({'],
  ['only the first leader of a category is kept', '(l.leaders ?? []).slice(0, 3)', '(l.leaders ?? []).slice(0, 1)'],
  ['the athlete name is read from the wrong place', "athlete: x.athlete?.displayName ?? null", "athlete: x.displayName ?? null"],
  // the summary
  ['a category is named by its long name before its short one', "l.shortDisplayName || l.abbreviation || l.name || '?'", "l.name || l.shortDisplayName || l.abbreviation || '?'"],
  ['any competitor counts as having leaders', 'e.competitors.some(c => c.leaders.length > 0)', 'e.competitors.length > 0'],
  ['an event with no state is filed under the league alone', "${event.state ?? 'unknown'}", '${event.state}'],
  // the controls and the coverage
  ['a probe that read no event is not blind', 'if (eventsRead === 0) problems.push(', 'if (false) problems.push('],
  ['the negative control cannot fail', 'if (negativeEvents > 0) problems.push(', 'if (negativeEvents < 0) problems.push('],
  ['the negative control asks a league that exists', "export const NEGATIVE = ['hockey', 'no-such-league']", "export const NEGATIVE = ['hockey', 'nhl']"],
  ['the coverage counts the reads that were HTTP 200 as the failures', "reads.filter(r => r.status !== 200).length", "reads.filter(r => r.status === 200).length"],
]
let caught = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { console.log(`FAIL       ${label}\n            anchor matched ${n} times, expected 1 — NOTHING MUTATED.`); continue }
  const mutated = src.replace(a, () => b)
  if (mutated === src) { console.log(`FAIL       ${label}\n            file unchanged — NOTHING MUTATED.`); continue }
  writeFileSync(copy, mutated)
  const v = run(copy)
  writeFileSync(copy, src)
  if (v === 'red') { caught++; console.log(`CAUGHT     ${label}`) } else console.log(`${v === 'pass' ? 'NOT CAUGHT' : 'HARNESS ERR'} ${label}`)
}
console.log(`\n${caught} of ${M.length} mutations caught.`)
console.log('COVERAGE: dayKeys, trimEvent, summarise, verdictOf and the read\'s URLs, counts and coverage line, via --self-test and a fake network.')
console.log('It does NOT run the live read (ESPN, the files it writes): its proof is the committed record of a run.')
process.exit(caught === M.length ? 0 : 1)
