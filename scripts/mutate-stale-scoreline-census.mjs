// Rule 90 for scripts/stale-scoreline-census.mjs (A10, 2026-12-21): each mutation breaks ONE condition of one of its pure functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a `FAIL ` line on stderr (a crash is not a catch: it has no such line); a crash or any other exit is a
// harness error; an anchor that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`run`) is not
// exercised here: it needs the network, and its proof is the committed record of a real run.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped. The copy sits in a directory of its own beside a link to the repo's build/ and scripts/checks.mjs,
// because it imports `../build/Scoreline.js` and `./checks.mjs`.
// Usage: node scripts/mutate-stale-scoreline-census.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync, mkdirSync, symlinkSync, copyFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/stale-scoreline-census.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-stale-scoreline-census-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
mkdirSync(join(dir, 'scripts'))
symlinkSync(resolve('build'), join(dir, 'build'), 'dir')
copyFileSync('scripts/checks.mjs', join(dir, 'scripts', 'checks.mjs'))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a FAIL line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'scripts', 'stale-scoreline-census.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

// the alternatives of a regex group, as the source writes it: one mutation drops each
const dropEach = (what, group, wrap = g => g) => group.split('|').map((alt, i, all) => [`${what}: "${alt}" is no longer an alternative`, wrap(group), wrap(all.filter((_, j) => j !== i).join('|'))])

const M = [
  // sentences
  ['a stop after an initial or "St." ends a sentence (the guard is off)', "if (m[0][0] === '.' && NO_END.test(before)) continue", "if (false) continue"],
  ['an initial ("L. Ayinde", "U.S.") is not guarded', '(?:[A-Z]|St|Mt|Jr|Sr|No|vs|Dr|Mr|Ms)\\.$/', '(?:St|Mt|Jr|Sr|No|vs|Dr|Mr|Ms)\\.$/'],
  ['"St." is not guarded', '|St|Mt|Jr|Sr|No|vs|Dr|Mr|Ms)', '|Mt|Jr|Sr|No|vs|Dr|Mr|Ms)'],
  ['a "?" or "!" does not end a sentence', '/[.!?]["\\u201d\\u2019)]*\\s+', '/[.]["\\u201d\\u2019)]*\\s+'],
  ['the last sentence is dropped', 'out.push(text.slice(start).trim())\n', ''],
  ['an empty piece is kept', 'return out.filter(Boolean)', 'return out'],
  ['a sentence is not trimmed', 'out.push(text.slice(start, m.index + m[0].length).trim())', 'out.push(text.slice(start, m.index + m[0].length))'],
  ['a stop is not kept with its sentence (the cut is one character early)', 'out.push(text.slice(start, m.index + m[0].length).trim())', 'out.push(text.slice(start, m.index).trim())'],
  // the extractor's pairs
  ['a claim\'s two numbers are swapped', '.map(c => ({ A: c.A, B: c.B }))', '.map(c => ({ A: c.B, B: c.A }))'],
  // the window
  ['a team record ("the 15-13 Knicks") is read as a score (the guard is off)', "if (m && /\\bthe\\s+$/i.test(", "if (false && /\\bthe\\s+$/i.test("],
  ['a team record needs no capitalised word after it', '/^\\s*[A-Z][a-z]/.test(', '/^\\s*[A-Za-z][a-z]/.test('],
  ['a team record needs no "the" before it', "if (m && /\\bthe\\s+$/i.test(sentence.slice(0, m.index))", "if (m && /\\b(?:the|a)\\s+$/i.test(sentence.slice(0, m.index))"],
  ['an earlier game is not looked for', "scan('EARLIER', EARLIER); ", ''],
  ['a past point of the game is not looked for', "scan('PERIOD', PERIOD); ", ''],
  ['a clock is not looked for', "scan('NOW', NOW)", ''],
  ['a list of period scores is not recognised', 'if (pairs.length >= 2 && m && LIST_AFTER', 'if (false && pairs.length >= 2 && m && LIST_AFTER'],
  ['one pair is enough to be a list of period scores', 'pairs.length >= 2 && m', 'pairs.length >= 1 && m'],
  ['a list of period scores needs no "in the first/second/third/fourth" after the pair', 'LIST_AFTER.test(sentence.slice(at[1], at[1] + 24))', 'true'],
  ['the list marker is looked for before the pair', 'sentence.slice(at[1], at[1] + 24)', 'sentence.slice(Math.max(0, at[0] - 24), at[0])'],
  ['the nearest marker does not decide (the first found does)', 'found.sort((a, b) => a.d - b.d)', ''],
  ['the FARTHEST marker decides', 'found.sort((a, b) => a.d - b.d)', 'found.sort((a, b) => b.d - a.d)'],
  ['on a tie NOW wins, not PERIOD', "scan('PERIOD', PERIOD); scan('EARLIER', EARLIER); scan('NOW', NOW)", "scan('NOW', NOW); scan('PERIOD', PERIOD); scan('EARLIER', EARLIER)"],
  ['a marker after the pair is measured from the wrong end', 'Math.max(s - at[1], at[0] - e)', 'Math.max(s - at[0], at[0] - e)'],
  ['a marker before the pair is measured from the wrong end', 'Math.max(s - at[1], at[0] - e)', 'Math.max(s - at[1], at[1] - e)'],
  ['only the gap after the pair is measured', 'Math.max(s - at[1], at[0] - e)', 's - at[1]'],
  ['only the gap before the pair is measured', 'Math.max(s - at[1], at[0] - e)', 'at[0] - e'],
  ['the result words are not looked for', "if (RESULT.test(sentence)) return { cls: 'RESULT', by: 'result-word' }\n", ''],
  ['the present tense is not looked for', "if (PRESENT.test(sentence)) return { cls: 'NOW', by: 'present-tense' }\n", ''],
  ['a result word is looked for after the present tense', "  if (RESULT.test(sentence)) return { cls: 'RESULT', by: 'result-word' }\n  if (PRESENT.test(sentence)) return { cls: 'NOW', by: 'present-tense' }\n", "  if (PRESENT.test(sentence)) return { cls: 'NOW', by: 'present-tense' }\n  if (RESULT.test(sentence)) return { cls: 'RESULT', by: 'result-word' }\n"],
  ['a claim with no marker reads NOW, not UNBOUND', "return { cls: 'UNBOUND', by: null }", "return { cls: 'NOW', by: null }"],
  ['the marker lists are matched once, not globally (matchAll refuses)', "re.flags + 'g'", "re.flags"],
  // the alternatives of every marker, one at a time
  ...dropEach('EARLIER', 'earlier this season|last meeting|last time|last season|last year|previously'),
  ...dropEach('PERIOD entering', 'entering|heading into|going into', g => `\\\\b(?:${g})\\\\s+the\\\\s+`),
  ...dropEach('PERIOD through-n', 'through|after', g => `\\\\b(?:${g})\\\\s+\${NUM}`),
  ...dropEach('PERIOD at-half (the preposition)', 'at|by|after', g => `\\b(?:${g})\\s+(?:the\\s+)?(?:half|`),
  ...dropEach('PERIOD at-half (the noun)', 'half|halftime|intermission', g => `(?:the\\s+)?(?:${g})\\b/i`),
  ...dropEach('PERIOD end-of (the preposition)', 'at|through|by', g => `\\\\b(?:${g})\\\\s+the\\\\s+end`),
  ...dropEach('PERIOD end-of (regulation)', '${ORD}|regulation', g => `(?:${g})\\\\b`),
  ...dropEach('NOW clock-remaining', 'remaining|left|to play|on the clock', g => `\\d{1,2}:\\d{2}\\s+(?:${g})\\b`),
  ...dropEach('NOW time-remaining (the unit)', 'seconds?|minutes?', g => `\\s+(?:${g})\\s+(?:remaining`),
  ...dropEach('NOW time-remaining (the word)', 'remaining|left|to play', g => `\\s+(?:${g})\\b/i],\n  ['minute-mark'`),
  ...dropEach('NOW minute-mark (the preposition)', 'in|at|by|through', g => `\\b(?:${g})\\s+the\\s+\\d{1,3}(?:st`),
  ...dropEach('NOW minutes-in', 'at|through|after', g => `\\b(?:${g})\\s+\\d{1,3}\\s+minutes`),
  ...dropEach('NOW final-seconds', 'seconds|minutes|moments', g => `in the final (?:${g})`),
  ...dropEach('NOW midway (the word)', 'midway|early|late', g => `\\b(?:${g})\\s+(?:through|in)`),
  ...dropEach('NOW midway (the preposition)', 'through|in', g => `(?:midway|early|late)\\s+(?:${g})\\s+the`),
  ...dropEach('NOW midway (the unit)', 'quarter|period|half|inning', g => `\\w+\\s+(?:${g})\\b/i],\n  ['stoppage'`),
  ...dropEach('NOW during-this (the determiner)', 'this|the', g => `\\bduring (?:${g}) (?:\\w+ )?`),
  ...dropEach('NOW during-this (the unit)', 'quarter|period|half|inning|game|match', g => `(?:\\w+ )?(?:${g})\\b/i],\n]`),
  ['NOW stoppage is not a marker', "  ['stoppage', /\\bstoppage time\\b/i],\n", ''],
  ['NOW two-minute-warning is not a marker', "  ['two-minute-warning', /\\btwo-minute warning\\b/i],\n", ''],
  ...dropEach('RESULT', 'victory|win|won|beat|defeated|defeat|past|rout|routed', g => `export const RESULT = /\\b(?:${g})\\b/i`),
  ...dropEach('PRESENT', 'leads?|leading|holds?|trails?|trailing|sits?|remains?|tied|deadlocked|ahead', g => `export const PRESENT = /\\b(?:${g})\\b/i`),
  // the comparison and the verdict
  ['a pair is compared in one order only', ' || (claim.A === card.away && claim.B === card.home)', ''],
  ['a pair matches if either number matches', '(claim.A === card.home && claim.B === card.away) ||', '(claim.A === card.home || claim.B === card.away) ||'],
  ['a pair matches if either number matches (the swapped order)', '(claim.A === card.away && claim.B === card.home)', '(claim.A === card.away || claim.B === card.home)'],
  ['no card is a difference', "if (!card) return 'NO-CARD'", "if (!card) return 'DIFFERS'"],
  ['a team record is judged like a score', "  if (cls === 'RECORD') return 'NOT-A-SCORE'\n", ''],
  ['a past point of the game is judged (a historical sentence is NOT left alone)', "if (cls === 'PERIOD' || cls === 'EARLIER') return 'LEAVE'", "if (cls === 'EARLIER') return 'LEAVE'"],
  ['an earlier game is judged', "if (cls === 'PERIOD' || cls === 'EARLIER') return 'LEAVE'", "if (cls === 'PERIOD') return 'LEAVE'"],
  ['a claim with no card is judged by its (absent) match', "  if (cmp === 'NO-CARD') return 'NO-CARD'\n  if (cls === 'UNBOUND')", "  if (cls === 'UNBOUND')"],
  ['an unbound claim is counted like a bound one', "  if (cls === 'UNBOUND') return cmp === 'MATCH' ? 'UNBOUND-MATCH' : 'UNBOUND-DIFFERS'\n", ''],
  ['a match is called a difference and a difference a match', "return cmp === 'MATCH' ? 'CURRENT' : 'DIFFERS'", "return cmp === 'MATCH' ? 'DIFFERS' : 'CURRENT'"],
  ['an unbound match is called a difference', "cmp === 'MATCH' ? 'UNBOUND-MATCH' : 'UNBOUND-DIFFERS'", "cmp === 'MATCH' ? 'UNBOUND-DIFFERS' : 'UNBOUND-MATCH'"],
  // the join and the brief the card shows
  ['an espn:-prefixed brief id is not stripped to a bare id', "String(raw).startsWith('espn:') ? String(raw).slice(5)", "false ? String(raw).slice(5)"],
  ['an espn:-prefixed brief id is stripped by four characters, not five', "String(raw).slice(5)", "String(raw).slice(4)"],
  ['a brief does not join by the game\'s own id', 'return raw === game.id || (', 'return false || ('],
  ['a brief does not join by the ESPN id', ' || (game.espn_event_id != null && String(game.espn_event_id) === stripped)', ''],
  ['a game with no ESPN id joins a brief whose id is the word "null"', 'game.espn_event_id != null && String(game.espn_event_id) === stripped', 'String(game.espn_event_id) === stripped'],
  ['the card does not prefer the recap on a finished game', 'if (game.finalized_at) { const after', 'if (false) { const after'],
  ['the card prefers the recap on an UNfinished game', 'if (game.finalized_at) { const after', 'if (!game.finalized_at) { const after'],
  ['the card prefers a game_live on a finished game', "b.brief_type === 'game_recap')", "b.brief_type === 'game_live')"],
  ['the card shows the last brief that joins, not the first', 'return mine[0] ?? null', 'return mine[mine.length - 1] ?? null'],
  ['a brief with no text can be the one the card shows', "briefs.filter(b => (b.brief_text ?? '').trim() !== '' && briefMatches(game, b))", 'briefs.filter(b => briefMatches(game, b))'],
  ['a brief of another game can be the one the card shows', "(b.brief_text ?? '').trim() !== '' && briefMatches(game, b))\n  if (game.finalized_at)", "(b.brief_text ?? '').trim() !== '')\n  if (game.finalized_at)"],
  // the feed's game and the card's score
  ['the feed\'s game is not found by its ESPN id', 'if (game.espn_event_id != null) { const f = feedGames.find(', 'if (false) { const f = feedGames.find('],
  ['a feed game that has an ESPN id is also joined by names', 'filter(x => !x.espnEventId && sameTeam', 'filter(x => sameTeam'],
  ['two feed games with one pair of names are joined (the first)', 'return byName.length === 1 ? byName[0] : null', 'return byName.length >= 1 ? byName[0] : null'],
  ['no feed game with names is ever joined', 'return byName.length === 1 ? byName[0] : null', 'return null'],
  ['a club name must equal the feed\'s whole name', "(a === b || b.endsWith(' ' + a) || a.endsWith(' ' + b))", '(a === b)'],
  ['a club name that is the end of the feed\'s name does not join', " || b.endsWith(' ' + a)", ''],
  ['the feed\'s name that is the end of the club name does not join', " || a.endsWith(' ' + b)", ''],
  ['a club name with no space before the shared end joins', "b.endsWith(' ' + a)", 'b.endsWith(a)'],
  ['an empty club name joins', "a !== '' && b !== '' && (", '('],
  ['the archive row is not the card once final', "  if (game.finalized_at && Number.isInteger(game.home_score) && Number.isInteger(game.away_score)) return", "  if (false) return"],
  ['the archive row is the card before it is final', 'if (game.finalized_at && Number.isInteger(game.home_score)', 'if (Number.isInteger(game.home_score)'],
  ['an archive final with no home score is a card of null', 'if (game.finalized_at && Number.isInteger(game.home_score) && Number.isInteger(game.away_score))', 'if (game.finalized_at)'],
  ['an archive final with no away score is a card of null', ' && Number.isInteger(game.away_score)) return { card: { home: game.home_score', ') return { card: { home: game.home_score'],
  ['a sport with no feed key reads the feed anyway', "  if (!key) return { why: 'no-feed-key' }\n", ''],
  ['an unread feed is not named', "  if (!feedBody) return { why: 'feed-not-read' }\n", ''],
  ['a game the feed does not carry is not named', "  if (!f) return { why: 'feed-has-no-game' }\n", ''],
  ['a pre game\'s 0 is read as a score', "  if (f.state === 'pre') return { why: 'feed-pre' }\n", ''],
  ['a live feed game is not a card', "(f.state === 'live' || f.state === 'final') &&", "(f.state === 'final') &&"],
  ['a final feed game is not a card', "(f.state === 'live' || f.state === 'final') &&", "(f.state === 'live') &&"],
  ['any state is a card', "(f.state === 'live' || f.state === 'final') &&", ""],
  ['a feed game with no home score is a card', 'Number.isInteger(f.home?.score) && Number.isInteger(f.away?.score)', 'Number.isInteger(f.away?.score)'],
  ['a feed game with no away score is a card', 'Number.isInteger(f.home?.score) && Number.isInteger(f.away?.score)', 'Number.isInteger(f.home?.score)'],
  ['the card says archive when it is the feed', "state: f.state, source: 'feed'", "state: f.state, source: 'archive'"],
  ['the card says final when it is live', "state: f.state, source: 'feed'", "state: 'final', source: 'feed'"],
  // the feeds to read
  ['a finalised game needs its feed read', '      if (g.finalized_at) continue\n', ''],
  ['a sport with no key needs a feed read', 'if (key && briefs.some(b => briefMatches(g, b)))', 'if (briefs.some(b => briefMatches(g, b)))'],
  ['a game with no game_live brief needs a feed read', 'if (key && briefs.some(b => briefMatches(g, b)))', 'if (key)'],
  ['a brief of another type makes a feed needed', "filter(b => b.brief_type === 'game_live' && (b.brief_text ?? '').trim() !== '')\n    for (const g", "filter(b => (b.brief_text ?? '').trim() !== '')\n    for (const g"],
  ['a brief with no text makes a feed needed', "filter(b => b.brief_type === 'game_live' && (b.brief_text ?? '').trim() !== '')\n    for (const g", "filter(b => b.brief_type === 'game_live')\n    for (const g"],
  ['a feed is needed once per game, not once per sport and day', 'need.set(`${key}|${r.day}`, { key, day: r.day })', 'need.set(`${key}|${r.day}|${g.id}`, { key, day: r.day })'],
  ['a day that did not answer is read as empty and counted in the per-day counts', 'if (!r.body) continue\n    const games = gamesOf(r.body)', 'const games = gamesOf(r.body)'],
  // the census
  ['a brief seen twice is read twice', 'if (seen.has(b.id)) { c.duplicateIds++; continue }', ''],
  ['a brief seen twice is not counted', 'if (seen.has(b.id)) { c.duplicateIds++; continue }', 'if (seen.has(b.id)) continue'],
  ['every brief of the day answer is the day\'s (narratives of earlier days are read again)', '(body?.briefs ?? []).filter(b => b.date === day)', '(body?.briefs ?? [])'],
  ['the post-season games are not the day\'s games', ', ...(body?.games?.postseason ?? [])]', ']'],
  ['a brief that is not game_live is read', "      if (b.brief_type !== 'game_live') continue\n", ''],
  ['a game_live brief with no text is read', "      if ((b.brief_text ?? '').trim() === '') continue\n", ''],
  ['a brief no game joins is read as joined', 'if (!game) { c.notJoined++;', 'if (false) { c.notJoined++;'],
  ['a brief no game joins is not counted', 'if (!game) { c.notJoined++; briefRows.push', 'if (!game) { briefRows.push'],
  ['a day\'s games are not given to the feed lookup (the card is always unread)', 'const cs = cardScoreOf(game, key ? feeds[`${key}|${r.day}`] ?? null : null)', 'const cs = cardScoreOf(game, null)'],
  ['the feed of another day is read', 'feeds[`${key}|${r.day}`]', 'feeds[`${key}|2026-12-21`]'],
  ['the shown brief is the first brief of the day, not the game\'s', 'shownBrief(game, dayBriefs)?.id === b.id', 'dayBriefs[0]?.id === b.id'],
  ['every brief is shown', 'shownBrief(game, dayBriefs)?.id === b.id', 'true'],
  ['the whole-text claims are not counted', 'c.claimsWholeText += toArray(scorelinesIn(b.brief_text)).length', ''],
  ['the sentence claims are not counted', '        c.claimsBySentence++\n', ''],
  ['the window is read from the whole brief, not the sentence', 'const w = windowOf(s, cl)', 'const w = windowOf(b.brief_text, cl)'],
  ['the card is not compared', 'const cmp = compare(cl, cs.card ?? null)', "const cmp = 'MATCH'"],
  ['the comparison is made against no card', 'const cmp = compare(cl, cs.card ?? null)', 'const cmp = compare(cl, null)'],
  ['the verdict ignores the window', 'verdict: verdictOf(w.cls, cmp) })', "verdict: verdictOf('NOW', cmp) })"],
  ['a brief with a difference and a current claim is current', "vs.includes('DIFFERS') ? 'DIFFERS' : vs.includes('CURRENT') ? 'CURRENT'", "vs.includes('CURRENT') ? 'CURRENT' : vs.includes('DIFFERS') ? 'DIFFERS'"],
  ['a brief of a team record only is "no claim"', ": mine.length ? 'NOT-A-SCORE-ONLY' : 'NO-CLAIM'", ": 'NO-CLAIM'"],
  ['a brief that left a claim alone is "no claim"', "vs.includes('LEAVE') ? 'LEAVE-ONLY'", "false ? 'LEAVE-ONLY'"],
  ['the row loses the card', 'card: cs.card ?? null, noCard: cs.why ?? null, claims: mine.length', 'card: null, noCard: cs.why ?? null, claims: mine.length'],
  ['the row loses why there was no card', 'card: cs.card ?? null, noCard: cs.why ?? null, claims: mine.length', 'card: cs.card ?? null, noCard: null, claims: mine.length'],
  // the numbers
  ['the headline counts every brief, not the ones that differ', "const differs = joined.filter(b => b.verdict === 'DIFFERS')", 'const differs = joined'],
  ['the comparable count includes the briefs that left a claim alone', "joined.filter(b => b.verdict === 'DIFFERS' || b.verdict === 'CURRENT')\n", "joined.filter(b => b.verdict === 'DIFFERS' || b.verdict === 'CURRENT' || b.verdict === 'LEAVE-ONLY')\n"],
  ['the comparable count drops the current ones', "joined.filter(b => b.verdict === 'DIFFERS' || b.verdict === 'CURRENT')\n", "joined.filter(b => b.verdict === 'DIFFERS')\n"],
  ['the shown count is the behind-a-recap count', 'differsShownOnTheCard: differs.filter(b => b.shown).length', 'differsShownOnTheCard: differs.filter(b => !b.shown).length'],
  ['the behind-a-recap count is the shown count', 'differsBehindARecap: differs.filter(b => !b.shown).length', 'differsBehindARecap: differs.filter(b => b.shown).length'],
  ['the comparable-shown count counts every shown brief', 'comparableShownOnTheCard: comparable.filter(b => b.shown).length', 'comparableShownOnTheCard: joined.filter(b => b.shown).length'],
  ['the per-sport table counts a left-alone brief as comparable', "if (b.verdict === 'DIFFERS' || b.verdict === 'CURRENT') s.comparable++", "if (b.verdict !== 'NO-CLAIM') s.comparable++"],
  ['the per-sport table counts every brief as a difference', "if (b.verdict === 'DIFFERS') s.differs++", 's.differs++'],
  ['the card states seen are not counted', "for (const b of joined) if (b.card) bump(cardState, `${b.card.source}:${b.card.state}`)", ''],
  ['the briefs with no card score are not named', 'for (const b of joined) if (b.noCard) bump(noCard, b.noCard)', ''],
  ['the unbound differences are not counted', "unboundDiffers: claimRows.filter(r => r.verdict === 'UNBOUND-DIFFERS').length", 'unboundDiffers: 0'],
  ['the claims left alone are not counted', "leftAlone: claimRows.filter(r => r.verdict === 'LEAVE').length", 'leftAlone: 0'],
  // the day list
  ['a day list drops its last day', 't <= Date.parse(`${to}T12:00:00Z`)', 't < Date.parse(`${to}T12:00:00Z`)'],
  ['a day list drops its first day', 'let t = Date.parse(`${from}T12:00:00Z`); t <=', 'let t = Date.parse(`${from}T12:00:00Z`) + 86400000; t <='],
  // the fixtures and the table
  ['the real Nets claim is stored with the card\'s final', '"home_score": 105,', '"home_score": 104,'],
  ['the Montreal sentence of the window table is stored without its window', '"sentence": "Montreal leads Buffalo 2-1 entering the third period', '"sentence": "Montreal leads Buffalo 2-1 in the third period'],
  ['the Montreal brief of the fixture is stored without its window', '"brief_text": "Montreal leads Buffalo 2-1 entering the third period', '"brief_text": "Montreal leads Buffalo 2-1 in the third period'],
  ['the end-of-regulation row is stored without the word "regulation"', 'force a 3-3 tie through the end of regulation', 'force a 3-3 tie through the end of play'],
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
console.log('COVERAGE: the pure functions (sentences, the window and every alternative of its marker lists, the comparison, the verdict, the join, the brief the card shows, the feed\'s game, the card\'s score, the feeds a run reads, the census and its tally, the day list) and the real rows the self-test pins, via --self-test.')
console.log('It does NOT run the read of the relay (`run`): that needs the network, and its proof is the committed record of a real run. It does not mutate build/Scoreline.js: the extractor is the build\'s, and scripts/scoreline-check.mjs is its own gate.')
process.exit(caught === M.length ? 0 : 1)
