// Rule 90 for scripts/record-concession-census.mjs (2026-12-21): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not exercised here: it needs
// the network, and its proof is the committed record of a real run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
// Usage: node scripts/mutate-record-concession-census.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/record-concession-census.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-record-concession-census-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'record-concession-census.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

// the loss verbs, as the source declares them (one line, unique): a mutation rewrites the whole declaration
const VERBS = ['fell', 'falls', 'lost', 'loses', 'losing', 'slipped', 'slid', 'suffered', 'stumbled', 'tumbled', 'sank', 'beaten', 'came up short', 'dropped (?:to|a|its|their|the)', 'drops (?:to|a|its|their|the)']
const SHORT = ['failed to', 'failing to', 'trail', 'trails', 'trailed', 'trailing']
const SDECL = `export const SHORTFALL_VERBS = [${SHORT.map(x => `'${x}'`).join(', ')}]`
const DECL = `export const LOSS_VERBS = [${VERBS.map(x => `'${x}'`).join(', ')}]`
const M = [
  // the branches of the detector
  ['a loss verb is not required (every poor record after "despite" is a hit)', '  if (!verb) {\n    const shortfall', '  if (false) {\n    const shortfall'],
  ['a record above .500 is judged like a poor one (W-ABOVE-L never returned)', "  if (win > loss) return { class: 'W-ABOVE-L', ...row }\n", ''],
  ['a tied record is called above .500 (a tie is no longer a hit)', 'if (win > loss) return', 'if (win >= loss) return'],
  ['a record BELOW .500 is called above .500 (the comparison is inverted)', 'if (win > loss) return', 'if (win < loss) return'],
  ['a tie is not flagged on the row', 'tie: win === loss', 'tie: false'],
  ['a "despite" the shape does not read is dropped, not counted (OTHER-SHAPE)', "if (!m) return { class: 'OTHER-SHAPE', sentence: s }", 'if (!m) return null'],
  ['a "despite" with no figure and no record word is read anyway', 'if (!NEAR.test(s)) return null', ''],
  ['the loss verb may be anywhere in the sentence (the clause is the whole sentence)', 'const clause = clauseAround(s, m.index, m.index + text.length)', 'const clause = s'],
  ['the clause does not stop at a boundary BEFORE "despite"', 'if (m.index + m[0].length <= from) start = m.index + m[0].length', 'if (false) start = m.index + m[0].length'],
  ['the clause does not stop at a boundary AFTER the record', 'else if (m.index >= to) { end = m.index; break }', ''],
  ['a comma ends the clause', 'const BOUNDARY = /;|:|', 'const BOUNDARY = /;|,|:|'],
  ['a semicolon does not end the clause', 'const BOUNDARY = /;|:|', 'const BOUNDARY = /:|'],
  ['a colon does not end the clause', 'const BOUNDARY = /;|:|', 'const BOUNDARY = /;|'],
  ['an em dash does not end the clause', '|\\u2014|\\u2013|\\(|', '|\\u2013|\\(|'],
  ['an en dash does not end the clause', '|\\u2014|\\u2013|\\(|', '|\\u2014|\\(|'],
  ['a parenthesis does not end the clause', '|\\u2014|\\u2013|\\(|\\s(?:', '|\\u2014|\\u2013|\\s(?:'],
  ['"while" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:but|whereas|though|although|as|and|when)'],
  ['"but" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|whereas|though|although|as|and|when)'],
  ['"whereas" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|though|although|as|and|when)'],
  ['"though" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|whereas|although|as|and|when)'],
  ['"although" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|whereas|though|as|and|when)'],
  ['"as" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|whereas|though|although|and|when)'],
  ['"and" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|whereas|though|although|as|when)'],
  ['"when" does not end the clause', '(?:while|but|whereas|though|although|as|and|when)', '(?:while|but|whereas|though|although|as|and)'],
  // the loss verbs
  ...VERBS.map(v => [`"${v.replace(' (?:to|a|its|their|the)', ' to')}" is not a loss verb`, DECL, `export const LOSS_VERBS = [${VERBS.filter(x => x !== v).map(x => `'${x}'`).join(', ')}]`]),
  ...SHORT.map(v => [`"${v}" is not a shortfall verb`, SDECL, `export const SHORTFALL_VERBS = [${SHORT.filter(x => x !== v).map(x => `'${x}'`).join(', ')}]`]),
  ['a shortfall is never named (the class is gone)', "return shortfall ? { class: 'SHORTFALL', ...row, shortfallVerb: shortfall } : { class: 'NO-LOSS-VERB', ...row }", "return { class: 'NO-LOSS-VERB', ...row }"],
  ['every poor record without a loss verb is a shortfall', "return shortfall ? { class: 'SHORTFALL'", "return true ? { class: 'SHORTFALL'"],
  ['a shortfall verb is not a whole word', 'const SHORTFALL = new RegExp(`\\\\b(?:${SHORTFALL_VERBS.join(\'|\')})\\\\b`, \'i\')', 'const SHORTFALL = new RegExp(`(?:${SHORTFALL_VERBS.join(\'|\')})`, \'i\')'],
  ['the shortfall row does not name its verb', ', shortfallVerb: shortfall }', ' }'],
  ['a class dropped from the list a row can take (SHORTFALL)', "['HIT', 'SHORTFALL', 'NO-LOSS-VERB', 'W-ABOVE-L', 'OTHER-SHAPE']", "['HIT', 'NO-LOSS-VERB', 'W-ABOVE-L', 'OTHER-SHAPE']"],
  ['"dropped" alone is a loss verb (scoring slang is a loss)', DECL, DECL.replace("'dropped (?:to|a|its|their|the)'", "'dropped'")],
  ['"drops" alone is a loss verb (scoring slang is a loss)', DECL, DECL.replace("'drops (?:to|a|its|their|the)'", "'drops'")],
  ['a loss verb need not be a whole word', "const LOSS = new RegExp(`\\\\b(?:${LOSS_VERBS.join('|')})\\\\b`, 'i')", "const LOSS = new RegExp(`(?:${LOSS_VERBS.join('|')})`, 'i')"],
  ['a loss verb is case-sensitive', "const LOSS = new RegExp(`\\\\b(?:${LOSS_VERBS.join('|')})\\\\b`, 'i')", "const LOSS = new RegExp(`\\\\b(?:${LOSS_VERBS.join('|')})\\\\b`, '')"],
  ['a shortfall verb is case-sensitive', "const SHORTFALL = new RegExp(`\\\\b(?:${SHORTFALL_VERBS.join('|')})\\\\b`, 'i')", "const SHORTFALL = new RegExp(`\\\\b(?:${SHORTFALL_VERBS.join('|')})\\\\b`, '')"],
  // the shape
  ['"their" is not a possessive', '(their|its|his|her|', '(its|his|her|'],
  ['"its" is not a possessive', '(their|its|his|her|', '(their|his|her|'],
  ['"his" is not a possessive', '(their|its|his|her|', '(their|its|her|'],
  ['"her" is not a possessive', '(their|its|his|her|', '(their|its|his|'],
  ['a possessive noun with no words before it ("LA\'s") is not read', '(?:[A-Za-z.]+\\s+){0,3}[A-Za-z.]+', '(?:[A-Za-z.]+\\s+){1,3}[A-Za-z.]+'],
  ['a possessive noun may have any number of words before it', '(?:[A-Za-z.]+\\s+){0,3}[A-Za-z.]+', '(?:[A-Za-z.]+\\s+){0,9}[A-Za-z.]+'],
  ['"the team\'s" (a word before the possessive) is not read', '(?:[A-Za-z.]+\\s+){0,3}[A-Za-z.]+', '(?:[A-Za-z.]+\\s+){0,0}[A-Za-z.]+'],
  ['a curly apostrophe is not a possessive', "['\\u2019]s?)", "[']s?)"],
  ['a plural possessive ("the Pistons\'") is not read', "['\\u2019]s?)", "['\\u2019]s)"],
  ['no words may sit between the possessive and the figure', '(?:\\w+\\s+){0,2}?', ''],
  ['any number of words may sit between the possessive and the figure', '(?:\\w+\\s+){0,2}?', '(?:\\w+\\s+){0,9}?'],
  ['a W-L-T record is not read (the third number)', '(?:-(\\d{1,2}))?\\s+(?:(home', '\\s+(?:(home'],
  ['"mark" is not a record word', '(?:record|mark)\\b/i\n/** A "despite" followed', '(?:record)\\b/i\n/** A "despite" followed'],
  ['"away" is not a kind of record', '(?:(home|road|away|overall|season|total)\\s+)?', '(?:(home|road|overall|season|total)\\s+)?'],
  ['"season" is not a kind of record', '(?:(home|road|away|overall|season|total)\\s+)?', '(?:(home|road|away|overall|total)\\s+)?'],
  ['"total" is not a kind of record', '(?:(home|road|away|overall|season|total)\\s+)?', '(?:(home|road|away|overall|season)\\s+)?'],
  ['"away" is its own split, not the road', "away: 'road'", "away: 'away'"],
  ['"season" is its own split, not the overall record', "season: 'overall'", "season: 'season'"],
  ['"total" is its own split, not the overall record', "total: 'overall'", "total: 'total'"],
  ['"home" reads as the road', "home: 'home'", "home: 'road'"],
  ['"road" reads as home', "road: 'road'", "road: 'home'"],
  ['a bare "record" is the home record', "kindWord ?? 'overall'", "kindWord ?? 'home'"],
  ['a bare "record" is not said to be bare', "kindWord.toLowerCase() : 'bare'", "kindWord.toLowerCase() : 'overall'"],
  ['the kind is case-sensitive', 'String(kindWord ?? \'overall\').toLowerCase()', 'String(kindWord ?? \'overall\')'],
  // what counts as a record sentence at all
  ['the search window after "despite" is five characters', '[^.!?]{0,80}?\\d{1,2}-\\d{1,2}', '[^.!?]{0,5}?\\d{1,2}-\\d{1,2}'],
  ['"at home" is not a record word of a record sentence', '|at home|on the road)', ')'],
  ['"on the road" is not a record word of a record sentence', '|on the road)', ')'],
  // rows and tally
  ['a row loses the brief id', 'briefId: brief.id,', ''],
  ['a row loses the game id', 'gameId: brief.game_id ?? null,', ''],
  ['the same sentence of two games is one distinct sentence', '`${r.gameId}|${r.sentence}`', 'r.sentence'],
  ['the same sentence of one game is counted per brief in the distinct count', '`${r.gameId}|${r.sentence}`', '`${r.briefId}|${r.sentence}`'],
  ['a brief with no sport is dropped from the by-sport table', "f(r) ?? 'none'", 'f(r)'],
  ['ties are not counted among the hits', 'hitsTied: hits.filter(r => r.tie).length', 'hitsTied: 0'],
  ['bare records are not counted among the hits', "hitsBareRecord: hits.filter(r => r.kindWritten === 'bare').length", 'hitsBareRecord: 0'],
    ['a sentence is not split at a line break', '|\\n+/)', '/)'],
  // the read
  ['a day list drops its last day', 't <= Date.parse(`${to}T12:00:00Z`)', 't < Date.parse(`${to}T12:00:00Z`)'],
  ['a day list drops its first day', 'let t = Date.parse(`${from}T12:00:00Z`); t <=', 'let t = Date.parse(`${from}T12:00:00Z`) + 86400000; t <='],
  ['every brief of a day answer is the day\'s (the narratives of earlier days are read again on every day)', '.filter(b => b.date === day)', ''],
  ['a brief id seen twice is read twice', 'if (seen.has(b.id)) { duplicateIds++; continue }', ''],
  ['a brief id seen twice is not counted', 'if (seen.has(b.id)) { duplicateIds++; continue }', 'if (seen.has(b.id)) continue'],
  ['a day that did not answer is read as empty and counted', 'if (!r.body) continue', ''],
  ['the "despite" count does not look at the text', "if (/despite/i.test(b.brief_text ?? '')) withDespite++", 'withDespite++'],
  // the hand classification
  ['the defect of G3 is judged valid', "verdict: 'DEFECT'", "verdict: 'VALID'"],
  ['the defect of G3 is expected to be no hit', "expect: 'HIT' }", "expect: 'NO-LOSS-VERB' }"],
  ['the Pistons sentence is stored with its record reversed', "fell to 15-12 overall despite their 6-7 home record.',", "fell to 15-12 overall despite their 7-6 home record.',"],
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
console.log("COVERAGE: the pure functions (the detector's shape, clause, loss verbs and record test; the rows; the tally; the day filter, the dedupe and the day list; the hand classification of G3), via --self-test.")
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
