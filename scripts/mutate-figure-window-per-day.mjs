// Rule 90 for scripts/figure-window-per-day.mjs (2026-12-21): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not exercised here: it needs
// the network, and its proof is the committed record of a real run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
// Usage: node scripts/mutate-figure-window-per-day.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/figure-window-per-day.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-figure-window-per-day-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'figure-window-per-day.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // which day a relay row is counted under
  ['a relay row is counted under its own date, not the census day of its brief', "const day = dayOfBrief.get(w.brief_id)", "const day = per[w.date] ? w.date : undefined"],
  ['a relay row of a brief the census does not hold is dropped, not counted outside', "      o.writes++; if (w.coverage === 'compared') o.comparedWrites++\n", "      continue\n"],
  ['the outside block drops its mislabel rows', "      for (const f of figs) if (MISLABEL_VERDICTS.includes(f.verdict)) count(o.mislabelFigureRows, f.verdict)\n", ""],
  // what is counted
  ['one of the two mislabel verdicts is not tabulated', "export const MISLABEL_VERDICTS = ['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW']", "export const MISLABEL_VERDICTS = ['GAME-LEADER-WITH-SEASON-WINDOW']"],
  ['distinct figures forget the verdict (a figure flagged both ways is one)', "const dk = `${k}|${f.verdict}`", "const dk = k"],
  ['the figure key forgets the brief (the join cannot match)', "const k = figureKey(w.brief_id, f.player, f.value, f.unit)", "const k = figureKey('', f.player, f.value, f.unit)"],
  ['every write counts as compared', "p.writes++; if (w.coverage === 'compared') p.comparedWrites++", "p.writes++; p.comparedWrites++"],
  ['figures of a write count as one', "p.figures += figs.length; p.briefsRecorded.add(w.brief_id)", "p.figures += 1; p.briefsRecorded.add(w.brief_id)"],
  ['a brief with a mislabel is not counted', "count(p.mislabelFigureRows, f.verdict); p.briefsWithMislabel.add(w.brief_id)", "count(p.mislabelFigureRows, f.verdict)"],
  ['the census figures are not counted', "p.census.briefs.add(r.briefId); p.census.figures++", "p.census.briefs.add(r.briefId)"],
  ['the census denominator is every season-windowed figure, not the ones with a season value', "if (CENSUS_SEASON_VALUE_CLASSES.includes(r.class)) p.census.seasonValueKnown++", "if (r.window === 'THIS_SEASON') p.census.seasonValueKnown++"],
  ['the census numerator counts COULD-BE-EITHER', "if (r.class === 'GAME-LABELLED-SEASON') { p.census.gameLabelledSeason++;", "if (r.class === 'GAME-LABELLED-SEASON' || r.class === 'COULD-BE-EITHER') { p.census.gameLabelledSeason++;"],
  // the join
  ['every census mislabel is called flagged by the relay', "if (flaggedKeys.has(g.key))", "if (true)"],
  ['a relay figure with no census row takes the class of another', "if (!classes) count(per[day].join.relayDistinctMislabelByCensusClass, 'no census row for this figure')", "if (!classes) count(per[day].join.relayDistinctMislabelByCensusClass, 'GAME-LABELLED-SEASON')"],
  ['census briefs with no relay row are not counted', "const censusBriefsWithNoRelayRow = [...dayOfBrief.keys()].filter(b => !relayRows.some(w => w.brief_id === b)).length", "const censusBriefsWithNoRelayRow = 0"],
  // the totals
  ['the totals take the last day, not the sum', "for (const k of ['briefsRecorded', 'writes', 'comparedWrites', 'figures', 'briefsWithMislabel']) z.relay[k] += d.relay[k]", "for (const k of ['briefsRecorded', 'writes', 'comparedWrites', 'figures', 'briefsWithMislabel']) z.relay[k] = d.relay[k]"],
  ['the totals drop the join counts', "z.join.censusGameLabelledSeason += d.join.censusGameLabelledSeason; z.join.ofThoseFlaggedByRelay += d.join.ofThoseFlaggedByRelay", ""],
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
console.log('COVERAGE: the pure functions (`tabulate`: which day a relay row is counted under, what is counted, the join with the census; `totals`), via --self-test. `lines` (the printed text) is held by its own expectation but has no mutation here.')
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
