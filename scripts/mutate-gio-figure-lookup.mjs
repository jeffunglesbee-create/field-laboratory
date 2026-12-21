// Rule 90 for scripts/gio-figure-lookup.mjs (2026-12-21): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not exercised here: it needs
// the network, and its proof is the committed record of a real run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
// Usage: node scripts/mutate-gio-figure-lookup.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/gio-figure-lookup.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-gio-figure-lookup-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'gio-figure-lookup.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // the extractor
  ['a clock time is read as figures', "  s = s.replace(/\\b\\d{1,2}:\\d{2}\\b/g, x => ' '.repeat(x.length))\n", ""],
  ['a pair is not masked, so its numbers are read again as integers', "s = s.replace(re, x => ' '.repeat(x.length)) }", "}"],
  ['a figure is counted every time it is cited', "    if (seen.has(k)) continue\n", ""],
  // SCORE
  ['the final-score pair in the other order is not accepted', "((fig.a === sc[0] && fig.b === sc[1]) || (fig.a === sc[1] && fig.b === sc[0]))", "(fig.a === sc[0] && fig.b === sc[1])"],
  ['a number is a team\'s score without the team before it', "v === s && teamBefore(sentence, fig.at, c)) return { class: 'SCORE'", "v === s) return { class: 'SCORE'"],
  // PERIOD
  ['a one-digit pair that equals a period pair needs no period word', "small(fig.a) && small(fig.b) && !PERIOD_WORD.test(sentence) ?", "false ?"],
  ['a team\'s period score needs no team before it', "if (v === p[key] && teamBefore(sentence, fig.at, c)) return { class: 'PERIOD'", "if (v === p[key]) return { class: 'PERIOD'"],
  ['a team\'s period score needs no period word', "if (PERIOD_WORD.test(sentence)) for (const [c, key]", "if (true) for (const [c, key]"],
  // LEADER
  ['a leader\'s number is found with no leader named', "named.includes(l.player) && l.v === v", "l.v === v"],
  ['a leader\'s number is found in the wrong category', "l.v === v && (!unit || l.category === unit)", "l.v === v && true"],
  ['a leader named AFTER the figure is its player', "const head = norm(sentence.slice(0, fig.at))", "const head = norm(sentence)"],
  ['a surname alone does not name a leader', "(last.length >= 3 && new RegExp", "(false && new RegExp"],
  // MARGIN
  ['the margin needs no result cue', "margin !== null && v === margin && MARGIN_CUE.test(sentence)", "margin !== null && v === margin"],
  ['the margin is signed (an away win is not a margin)', "Math.abs(sc[0] - sc[1])", "(sc[0] - sc[1])"],
  // the near misses
  ['a number equal to a four-class value without its tie is not named', "  if (byValue.length) return { class: 'VALUE-ONLY', evidence: `equals ${byValue.join(' and ')}, but the sentence does not tie it to that${note}` }\n", ""],
  ['the two scores added are not named', "  if (total !== null && v === total) return { class: 'TOTAL', evidence: `${sc[0]}+${sc[1]}` }\n", ""],
  ['the market is not evidence for ELSEWHERE', "const ev = { market: gio.market,", "const ev = { "],
  ['the id and venue of the game are evidence', "const ev = { market: gio.market,", "const ev = { id: gio.id, venue: gio.venue, market: gio.market,"],
  ['the brief is its own evidence', "suspensionsCount: gio.context?.suspensionsCount }", "suspensionsCount: gio.context?.suspensionsCount, brief: gio.context?.brief }"],
  ['a small pair that is in no GIO field is called absent', "    if (small(fig.a) && small(fig.b)) return { class: 'NOT-JUDGED', evidence: 'a small pair matches by accident' }\n", ""],
  ['a pair in the record or the series summary is not ELSEWHERE', "JSON.stringify([home?.record, away?.record, home?.records, away?.records, gio.context?.seasonSeriesSummary]).includes(fig.a + '-' + fig.b)", "false"],
  // the tally
  ['a miss beside a named leader does not say what the GIO holds for that player', "leaders.filter(l => named.includes(l.player) && (!unit || l.category === unit)).map(l => l.displayValue)", "leaders.filter(l => false).map(l => l.displayValue)"],
  ['a game is counted on the wrong night', "(a[g.date] = (a[g.date] ?? 0) + 1, a)", "(a[g.date] = 1, a)"],
  ['the four classes lose LEADER', "export const FOUND = ['SCORE', 'PERIOD', 'MARGIN', 'LEADER']", "export const FOUND = ['SCORE', 'PERIOD', 'MARGIN']"],
  ['VALUE-ONLY is counted as found', "const found = FOUND.reduce((n, c) => n + all[c], 0)", "const found = FOUND.reduce((n, c) => n + all[c], 0) + all['VALUE-ONLY']"],
  ['the found count by brief type is not kept', "t.found += r.figures.filter(f => FOUND.includes(f.class)).length", "t.found += 0"],
  ['a game with no brief is not counted in the games', "t.games++; t.figures += r.figures.length;", "if (r.briefType) t.games++; t.figures += r.figures.length;"],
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
console.log('COVERAGE: the pure functions (`figuresOf`, `classify` for each of the four classes and each rejected near-miss, `tally`), via --self-test.')
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
