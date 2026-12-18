// Rule 90 for scripts/figure-window-census.mjs (2026-12-18): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not exercised here: it needs
// the network, and its proof is the committed record of a real run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
// Usage: node scripts/mutate-figure-window-census.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/figure-window-census.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-figure-window-census-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'figure-window-census.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // what a figure equals
  ['a season total is never accepted as the season value (SEASON-OK dropped)', "      if (value === season) return 'SEASON-OK'\n", ''],
  ['a figure equal to both game and season value is not BOTH', "if (value === season && value === game) return 'BOTH'", ''],
  ['no season total is ever possible (every game line is a mislabel)', 'const couldBeSeason = value >= season - game && value <= season + game', 'const couldBeSeason = false'],
  ['every figure could be a season total (no mislabel is ever named)', 'const couldBeSeason = value >= season - game && value <= season + game', 'const couldBeSeason = true'],
  ['the low end of the possible season range is the season value itself', 'value >= season - game && value <= season + game', 'value >= season && value <= season + game'],
  ['the high end of the possible season range is the season value itself', 'value >= season - game && value <= season + game', 'value >= season - game && value <= season'],
  ['COULD-BE-EITHER and GAME-LABELLED-SEASON are swapped', "return couldBeSeason ? 'COULD-BE-EITHER' : 'GAME-LABELLED-SEASON'", "return couldBeSeason ? 'GAME-LABELLED-SEASON' : 'COULD-BE-EITHER'"],
  ['a figure that is no possible season total and not the game line is called a season total', "return couldBeSeason ? 'SEASON-DURING-THE-GAME' : 'MATCHES-NEITHER'", "return 'SEASON-DURING-THE-GAME'"],
  ['with no season value the game-line match is not named', "return value === game ? 'EQUALS-GAME-LINE-NO-SEASON-VALUE' : 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED'", "return 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED'"],
  ['with no season value every season figure is the game line', "return value === game ? 'EQUALS-GAME-LINE-NO-SEASON-VALUE' : 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED'", "return 'EQUALS-GAME-LINE-NO-SEASON-VALUE'"],
  ['a figure with no window is judged anyway', "if (window === 'NONE') return 'NO-WINDOW'", ''],
  ['a figure the box score has no line for is judged as zero', "if (game === undefined) return 'NOT-IN-BOX-SCORE'", ''],
  ['a "tonight" figure above the final line is not named', "if (value > game) return 'EXCEEDS-GAME-LINE'", ''],
  ['a live brief\'s earlier line is called a recap\'s shortfall', "return briefType === 'game_live' ? 'GAME-OK-EARLIER' : 'BELOW-FINAL-LINE'", "return briefType === 'game_live' ? 'BELOW-FINAL-LINE' : 'GAME-OK-EARLIER'"],
  ['a "tonight" figure equal to the final line is not GAME-OK', "if (value === game) return 'GAME-OK'", ''],
  // which window a figure has
  ['a window that dates a record is given to a figure beside it', '.filter(w => !attachedToRecord(s, w.at))', ''],
  ['a "home mark" or "road record" does not date the record', '(?:home\\s+|road\\s+)?(?:record|mark)?\\s*|', '(?:record|mark)?\\s*|'],
  ['the window BEFORE a figure beats the one after it', "const after = here.find(w => w.at >= fig.end)\n  if (after) return { kind: after.kind, from: 'following' }\n  const before = [...here].reverse().find(w => w.end <= fig.at)\n  if (before) return { kind: before.kind, from: 'preceding' }",
    "const before = [...here].reverse().find(w => w.end <= fig.at)\n  if (before) return { kind: before.kind, from: 'preceding' }\n  const after = here.find(w => w.at >= fig.end)\n  if (after) return { kind: after.kind, from: 'following' }"],
  ['a window in another clause governs a figure', 'const here = windowsOf(s).filter(w => w.at >= cs && w.end <= ce)', 'const here = windowsOf(s)'],
  ['a window that opens the sentence is never carried to a later clause', "return lead ? { kind: lead.kind, from: 'lead' } : { kind: 'NONE', from: null }", "return { kind: 'NONE', from: null }"],
  // which figures there are
  ['a decimal is read as a count ("24.8 points" as "8 points")', '(?<![\\d.])(\\d{1,3})', '(\\d{1,3})'],
  ['an average ("per game") is read as a count', '(\\s+(?:per game|a game|a night|per night))?', '()?'],
  ['goals are not read', 'points?|rebounds?|assists?|goals?)', 'points?|rebounds?|assists?)'],
  ['the plural is not folded to the singular', ".toLowerCase().replace(/s$/, '')", '.toLowerCase()'],
  // which player
  ['the FIRST name in the sentence is the player, not the latest', 'const latest = Math.max(...found.map(f => f.at))', 'const latest = Math.min(...found.map(f => f.at))'],
  ['two players with one surname are guessed, not named', 'return names.length === 1 ? { player: found.find(f => f.at === latest).p } : { ambiguous: names }', 'return { player: found.find(f => f.at === latest).p }'],
  ['an accent in the box score must be in the sentence too', 'const hay = deburr(s)', 'const hay = s'],
  ['a name AFTER the figure can be its player', 'if (m.index < fig.at) found.push', 'found.push'],
  // the box score
  ['an empty stat is read as zero', "Number.isFinite(n) && a.stats?.[i] !== ''", 'Number.isFinite(n)'],
  ['NHL points need only one of goals and assists', 'labels.every(l => who.player.line[l] !== undefined)', 'labels.some(l => who.player.line[l] !== undefined)'],
  ['NHL points are goals only', "NHL: { goal: ['G'], assist: ['A'], point: ['G', 'A'] }", "NHL: { goal: ['G'], assist: ['A'], point: ['G'] }"],
  ['the season value of a goal is the game goals', "export const SEASON = { NHL: { goal: ['YTDG'] } }", "export const SEASON = { NHL: { goal: ['G'] } }"],
  // the tally
  ['the denominator drops the figures that matched neither', "'SEASON-DURING-THE-GAME', 'BOTH', 'MATCHES-NEITHER']\n  const known", "'SEASON-DURING-THE-GAME', 'BOTH']\n  const known"],
  ['the denominator drops COULD-BE-EITHER', "const withSeasonValue = ['GAME-LABELLED-SEASON', 'COULD-BE-EITHER',", "const withSeasonValue = ['GAME-LABELLED-SEASON',"],
  ['the numerator counts COULD-BE-EITHER as game figures', "ofThoseGameFigures: all['GAME-LABELLED-SEASON'] ?? 0 }", "ofThoseGameFigures: (all['GAME-LABELLED-SEASON'] ?? 0) + (all['COULD-BE-EITHER'] ?? 0) }"],
  ['a class dropped from the list a row can take', "'MATCHES-NEITHER', 'GAME-OK', 'GAME-OK-EARLIER'", "'GAME-OK', 'GAME-OK-EARLIER'"],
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
console.log('COVERAGE: the pure functions (what a figure equals, which window and player it has, which figures there are, the box-score read, the tally), via --self-test.')
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
