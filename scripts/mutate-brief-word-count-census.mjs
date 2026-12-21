// Rule 90 for scripts/brief-word-count-census.mjs (2026-12-21): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not exercised here: it needs
// the network, and its proof is the committed record of a real run. The census imports daysBetween and briefsOfDay from scripts/record-concession-census.mjs, so that file is copied beside the
// mutated copy UNCHANGED; its own functions are broken and caught by scripts/mutate-record-concession-census.mjs.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
// Usage: node scripts/mutate-brief-word-count-census.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/brief-word-count-census.mjs'
const DEP = 'scripts/record-concession-census.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-brief-word-count-census-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'brief-word-count-census.mjs'); writeFileSync(copy, src)
writeFileSync(join(dir, 'record-concession-census.mjs'), readFileSync(DEP, 'utf8'))
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // the count
  ['words are split on a single space (a double space or a line break makes empty words)', "String(text ?? '').split(/\\s+/).filter(Boolean).length", "String(text ?? '').split(' ').length"],
  ['an empty token counts as a word (the empty text has one word)', '.filter(Boolean).length', '.length'],
  // the percentile
  ['the percentile rounds down, not up', 'Math.ceil((p / 100) * sorted.length) - 1', 'Math.floor((p / 100) * sorted.length) - 1'],
  ['the percentile is one position too high (no minus one)', 'Math.ceil((p / 100) * sorted.length) - 1)', 'Math.ceil((p / 100) * sorted.length))'],
  ['the percentile of nothing is not null', 'pct = (sorted, p) => (sorted.length ?', 'pct = (sorted, p) => (true ?'],
  // the spread
  ['the values are not sorted as numbers (text order: 100 before 9)', '[...words].sort((a, b) => a - b)', '[...words].sort()'],
  ['the values are sorted high to low', '[...words].sort((a, b) => a - b)', '[...words].sort((a, b) => b - a)'],
  ['the minimum is the largest value', 'min: n ? s[0] : null', 'min: n ? s[n - 1] : null'],
  ['the maximum is the smallest value', 'max: n ? s[n - 1] : null', 'max: n ? s[0] : null'],
  ['the first quartile is the median', 'p25: pct(s, 25),', 'p25: pct(s, 50),'],
  ['the third quartile is the median', 'p75: pct(s, 75),', 'p75: pct(s, 50),'],
  ['the median is the third quartile', 'median: pct(s, 50),', 'median: pct(s, 75),'],
  ['the mean is not rounded', 'Math.round((s.reduce((a, b) => a + b, 0) / n) * 10) / 10', '(s.reduce((a, b) => a + b, 0) / n)'],
  ['the mean is rounded to a whole number', 'Math.round((s.reduce((a, b) => a + b, 0) / n) * 10) / 10', 'Math.round(s.reduce((a, b) => a + b, 0) / n)'],
  ['the mean divides by one more than the count', '(s.reduce((a, b) => a + b, 0) / n) * 10', '(s.reduce((a, b) => a + b, 0) / (n + 1)) * 10'],
  ['the band edge is left out (strictly inside)', 'Math.abs(x - TARGET) <= w', 'Math.abs(x - TARGET) < w'],
  ['the band is one-sided (only texts above the target)', 'Math.abs(x - TARGET) <= w', '(x - TARGET) <= w'],
  ['the old range leaves out its lower edge', 'x >= OLD_RANGE[0]', 'x > OLD_RANGE[0]'],
  ['the old range leaves out its upper edge', 'x <= OLD_RANGE[1]', 'x < OLD_RANGE[1]'],
  ['the target is 70', 'export const TARGET = 75', 'export const TARGET = 70'],
  ['the widest band is 40', 'export const BAND_WIDTHS = [10, 20, 30]', 'export const BAND_WIDTHS = [10, 20, 40]'],
  ['the old range ends at 61', 'export const OLD_RANGE = [40, 60]', 'export const OLD_RANGE = [40, 61]'],
  // one stored brief as a row
  ['a row loses its day', 'day: b.date,', ''],
  ['a row loses the brief id', 'briefId: b.id,', ''],
  ['a row with no type is called empty, not "none"', "b.brief_type ?? 'none'", "b.brief_type ?? ''"],
  ['a row with no sport is called empty, not "none"', "b.sport ?? 'none'", "b.sport ?? ''"],
  ['a row loses its game id', 'gameId: b.game_id ?? null,', ''],
  ['a stored count of zero reads as missing', 'Number.isFinite(b.word_count) ? b.word_count : null', 'b.word_count ? b.word_count : null'],
  ['the row counts the stored count, not the text', 'words: wordsOf(b.brief_text),', 'words: Number.isFinite(b.word_count) ? b.word_count : wordsOf(b.brief_text),'],
  // the table
  ['the sport filter is dropped (every sport is in the table)', 'const mine = rows.filter(r => r.sport === sport)', 'const mine = rows'],
  ['the sports seen counts only the sport asked for', 'for (const r of rows) sportsSeen', 'for (const r of mine) sportsSeen'],
  ['the types are not put in name order', '[...new Set(mine.map(r => r.briefType))].sort()', '[...new Set(mine.map(r => r.briefType))]'],
  ['the days are not put in order', 'Object.entries(perDay).sort(([a], [b]) => (a < b ? -1 : 1))', 'Object.entries(perDay)'],
  ['the types of a day are not put in order', 'Object.entries(t).sort(([a], [b]) => (a < b ? -1 : 1))', 'Object.entries(t)'],
  ['the median of a day is its minimum', 'median: m.median }]', 'median: m.min }]'],
  ['the count of a day is not its count', '{ n: m.n, median: m.median }', '{ n: m.n + 1, median: m.median }'],
  ['a stored count that equals the text count is called different', 'r.stored !== null && r.stored !== r.words', 'r.stored !== null && r.stored === r.words'],
  ['a missing stored count is called different', 'r.stored !== null && r.stored !== r.words', 'r.stored !== r.words'],
  ['a missing stored count is not counted apart', 'mine.filter(r => r.stored === null).length', 'mine.filter(r => r.stored !== null).length'],
  // the read
  ['a brief id seen twice is read twice', 'if (seen.has(b.id)) { duplicateIds++; continue }', ''],
  ['a brief id seen twice is not counted', 'if (seen.has(b.id)) { duplicateIds++; continue }', 'if (seen.has(b.id)) continue'],
  ['a day that did not answer is read as empty and counted', 'if (!r.body) continue', ''],
  // the lines a reader sees
  ['every band line shows the 10 band', 'm.inBand[w]} of ${m.n}`).join', 'm.inBand[10]} of ${m.n}`).join'],
  ['the old range line shows the whole count', 'inside ${OLD_RANGE[0]}-${OLD_RANGE[1]}: ${m.inOldRange} of ${m.n}', 'inside ${OLD_RANGE[0]}-${OLD_RANGE[1]}: ${m.n} of ${m.n}'],
  ['the line leaves out the denominator of a band', '${w} of ${TARGET}: ${m.inBand[w]} of ${m.n}', '${w} of ${TARGET}: ${m.inBand[w]}'],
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
console.log('COVERAGE: the pure functions (the word count, the percentile, the spread and its bands, the rows, the table, the dedupe and the day filter of collect, the lines), via --self-test.')
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
