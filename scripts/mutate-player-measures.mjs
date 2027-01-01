// Rule 90 for scripts/player-measures.mjs, the one definition of each player measure (player plan step 2, 2026-12-31): each mutation breaks ONE rule in a COPY of the
// definition (the real path of os.tmpdir(), removed on exit; the tracked file is never written), and its test, scripts/check-player-measures.mjs, copied beside it, must go
// red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and
// fails the harness by name.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or
// whose test never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red.
// Usage: node scripts/mutate-player-measures.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/player-measures.mjs'
const TEST = 'scripts/check-player-measures.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-player-measures-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(TEST) !== 'pass') { console.log(`FAIL — ${TEST} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'player-measures.mjs'); writeFileSync(copy, src)
const test = join(dir, 'check-player-measures.mjs'); writeFileSync(test, readFileSync(TEST, 'utf8'))
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(test) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const M = [
  // which matches are read
  ['a match that is not said to be finished is read', 'if (m.final !== true) return', 'if (m.final === false) return'],
  ['one team twice is read as two teams', ' || home === away) return', ') return'],
  ['rows that did not decode are read as no rows', "if (!Array.isArray(rows)) return { ok: false, reason: 'its player rows did not decode' }", 'if (!Array.isArray(rows)) return { ok: true, players: [], notes: {} }'],
  ['a missing on-target rule is not noticed', "if (typeof countsAsShot !== 'function' || typeof isOnTarget !== 'function') {", "if (typeof countsAsShot !== 'function') {"],
  ['a missing shot rule is not noticed', "if (typeof countsAsShot !== 'function' || typeof isOnTarget !== 'function') {", "if (typeof isOnTarget !== 'function') {"],
  // ids (rule 2)
  ['a row with no id gets a line', 'if (id === null) { rowsWithoutId++; continue }', 'if (id === null) { rowsWithoutId++ }'],
  ['rows with no id are not counted', '{ rowsWithoutId++; continue }', '{ continue }'],
  ['an empty id is id 0', " && v !== '' && Number.isFinite(n) ? n : null", ' && Number.isFinite(n) ? n : null'],
  ['a null id is id 0', "return v !== null && v !== undefined && v !== ''", "return v !== undefined && v !== ''"],
  ['an id sent as text is not an id', "const idOf = v => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null }", "const idOf = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)"],
  ['a position entry with no id is everybody\'s', 'positions.filter(p => idOf(p?.player_id) === id)', 'positions.filter(p => idOf(p?.player_id) === id || idOf(p?.player_id) === null)'],
  ['a sheet entry with no id is his', 'const isMine = p => idOf(p?.id) === id', 'const isMine = p => idOf(p?.id) === id || idOf(p?.id) === null'],
  // the row (rule 1)
  ['null and text are read as a count', "typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null", 'Number.isInteger(Number(v)) && v >= 0 ? Number(v) : null'],
  ['a fraction is read as a count', 'Number.isInteger(v) && v >= 0', 'Number.isFinite(v) && v >= 0'],
  ['a negative count is read', 'Number.isInteger(v) && v >= 0 ? v : null', 'Number.isInteger(v) ? v : null'],
  ['a number the row does not carry reads as 0', 'return v === null ? unknown(WHY.notRecorded) : known(v)', 'return known(v ?? 0)'],
  ['two rows with one id: the first is read', 'const row = mine.length === 1 ? mine[0] : null', 'const row = mine[0]'],
  ['minutes are read from another key', "minutes: fromRow('minutes_played', wholeNumber)", "minutes: fromRow('minutes', wholeNumber)"],
  ['assists are read from the goals key', "assist: fromRow('goal_assist', wholeNumber)", "assist: fromRow('goals', wholeNumber)"],
  ['passes are read from another key', "pass: fromRow('total_pass', wholeNumber)", "pass: fromRow('accurate_pass', wholeNumber)"],
  ['tackles are read from another key', "tackle: fromRow('total_tackle', wholeNumber)", "tackle: fromRow('interception', wholeNumber)"],
  ['interceptions are read from another key', "interception: fromRow('interception', wholeNumber)", "interception: fromRow('total_tackle', wholeNumber)"],
  ['duels won and lost are swapped', "duelWon: fromRow('duel_won', wholeNumber), duelLost: fromRow('duel_lost', wholeNumber)", "duelWon: fromRow('duel_lost', wholeNumber), duelLost: fromRow('duel_won', wholeNumber)"],
  // the side
  ['home and away are swapped', "teamId === home ? 'home' : teamId === away ? 'away' : null", "teamId === home ? 'away' : teamId === away ? 'home' : null"],
  ['a third team is read as away', ": teamId === away ? 'away' : null", ": 'away'"],
  ['two rows on two teams keep the first row\'s side', 'const side = !oneTeam ? null : ', 'const side = '],
  // goals
  ['words are compared as the provider cased them', "const norm = s => String(s ?? '').trim().toLowerCase()", "const norm = s => String(s ?? '').trim()"],
  ['an own goal is the goal of the player named on it', " && norm(e?.goal_type) !== 'owngoal')", ')'],
  ['every goal of the match is every player\'s', 'known(goals.filter(e => idOf(e?.player_id) === id).length)', 'known(goals.length)'],
  ['a goal that names no scorer is ignored', '      : reaches(unclaimedGoals, side) ? unknown(WHY.blindGoal)\n', ''],
  ['match events that did not decode read as no goals', 'const goal = events === null ? unknown(WHY.noEvents)\n', 'const goal = false ? null\n'],
  // what an unclaimed thing reaches (rule 4)
  ['an unclaimed thing with no side reaches nobody', ' || unclaimed.includes(null) || unclaimed.includes(side))', ' || unclaimed.includes(side))'],
  ['an unclaimed thing reaches both sides', 'unclaimed.includes(null) || unclaimed.includes(side))', 'unclaimed.includes(null) || true)'],
  ['a player with no side is never reached', 'unclaimed.length > 0 && (side === null || ', 'unclaimed.length > 0 && ('],
  ['an unclaimed goal is filed under the other side', "const sideOfFlag = flag => (flag === true ? 'home' : flag === false ? 'away' : null)", "const sideOfFlag = flag => (flag === true ? 'away' : flag === false ? 'home' : null)"],
  // cards
  ['a manager\'s card counts as a player\'s', ' && e?.is_manager !== true)', ')'],
  ['a second yellow is not a red', "['red', 'yellowred'].includes(norm(e?.card_type))) ? 1 : 0", "norm(e?.card_type) === 'red') ? 1 : 0"],
  ['a second yellow is counted as a yellow', "norm(e?.card_type) === 'yellow').length", "norm(e?.card_type) !== 'red').length"],
  ['a card that names no player is ignored', '      : reaches(unclaimedCards, side) ? WHY.blindCard\n', ''],
  ['a card of an unknown kind is ignored', '      : myCards.some(e => !KNOWN_CARDS.includes(norm(e?.card_type))) ? WHY.oddCard\n', ''],
  ['match events that did not decode read as no cards', 'const noCards = events === null ? WHY.noEvents\n', 'const noCards = false ? null\n'],
  // shots (rule 3)
  ['the shot rule handed in is not used', 'm.stats.shotmap.filter(s => countsAsShot(s))', 'm.stats.shotmap.filter(Boolean)'],
  ['every shot is on target', 'known(myShots.filter(s => isOnTarget(s)).length)', 'known(myShots.length)'],
  ['a shot is everybody\'s', 'const myShots = (shots ?? []).filter(s => idOf(s?.player_id) === id)', 'const myShots = (shots ?? [])'],
  ['no shot list reads as no shots', 'const noShots = shots === null ? WHY.noShotList : ', 'const noShots = '],
  ['a shot that names no taker is ignored', 'reaches(unclaimedShots, side) ? WHY.blindShot : null', 'null'],
  ['a shot\'s side is read from the events\' key', '.map(s => sideOfFlag(s?.home))', '.map(s => sideOfFlag(s?.is_home))'],
  ['the provider\'s word that a match has no expected goals is ignored', '      : m.hasXg === false ? unknown(WHY.noXg)\n', ''],
  ['a shot with no xG value is summed', '      : myShots.some(s => amount(s?.xg) === null) ? unknown(WHY.shotWithoutXg)\n', ''],
  ['xG is not rounded', 'known(Math.round(myShots.reduce((sum, s) => sum + s.xg, 0) * 1000) / 1000)', 'known(myShots.reduce((sum, s) => sum + s.xg, 0))'],
  ['xG is rounded to two places', '* 1000) / 1000)', '* 100) / 100)'],
  ['null and text are read as an xG value', "typeof v === 'number' && Number.isFinite(v) && !(v < 0) ? v : null", 'Number.isFinite(Number(v)) && !(v < 0) ? v : null'],
  ['a negative xG value is summed', ' && !(v < 0) ? v : null', ' ? v : null'],
  // position
  ['a position that is not G, D, M or F is kept', 'return POSITIONS.includes(said[0]) ? known(said[0]) : unknown(WHY.oddPosition)', 'return known(said[0])'],
  ['two positions: the first wins', '      if (new Set(said).size > 1) return unknown(WHY.twoPositions)\n', ''],
  ['a position is kept as the provider cased it', ".trim().toUpperCase())", '.trim())'],
  ['only the home side\'s position list is read', '[...(Array.isArray(listed.home) ? listed.home : []), ...(Array.isArray(listed.away) ? listed.away : [])]', '[...(Array.isArray(listed.home) ? listed.home : [])]'],
  ['a position list with only an away side is no list', 'Array.isArray(listed?.home) || Array.isArray(listed?.away)', 'Array.isArray(listed?.home)'],
  // start
  ['the owner\'s ruling on last season\'s start is ignored', '      if (m.startUnknownByRuling === true) return unknown(WHY.startRuling)\n', ''],
  ['the ruling is applied to every match', 'if (m.startUnknownByRuling === true) return', 'if (m.startUnknownByRuling !== false) return'],
  ['a sheet that is not confirmed is read', '      if (!sheetConfirmed) return unknown(WHY.sheetNotConfirmed)\n', ''],
  ['any status counts as confirmed', "norm(sheet.lineup_status ?? sheet.status) === 'confirmed'", "norm(sheet.lineup_status ?? sheet.status) !== ''"],
  ['the sheet\'s own confirmed flag is not read', ' || sheet.confirmed === true)', ')'],
  ['a starter and a substitute are swapped', 'return started ? known(true) : onBench ? known(false) : unknown(WHY.notOnSheet)', 'return started ? known(false) : onBench ? known(true) : unknown(WHY.notOnSheet)'],
  ['a player the sheet does not carry is said not to have started', ': onBench ? known(false) : unknown(WHY.notOnSheet)', ': known(false)'],
  ['both sides of the sheet are searched', "const sides = side ? [side] : ['home', 'away']", "const sides = ['home', 'away']"],
  ['a player listed twice counts as a starter', '      if (started && onBench) return unknown(WHY.onSheetTwice)\n', ''],
  ['the stored copy\'s inner shape is not read', 'const s = sheet?.lineups?.[k] ?? sheet?.[k]', 'const s = sheet?.lineups?.[k]'],
  ['the provider\'s own shape is not read', 'const s = sheet?.lineups?.[k] ?? sheet?.[k]', 'const s = sheet?.[k]'],
  // the safeguard (rule 5)
  ['the safeguard is off', 'if (told.length === 0 || told.some(c => c.value !== 0)) continue', 'if (true) continue'],
  ['the safeguard fires when some player is at 0', 'told.some(c => c.value !== 0)', 'told.every(c => c.value !== 0)'],
  ['the safeguard overwrites a reason that was already there', 'if (p[k].unknown === null) p[k] = unknown(WHY.allZero)', 'p[k] = unknown(WHY.allZero)'],
  ['the safeguard does not say what it turned unknown', "    safeguarded.push(group.join('+'))\n", ''],
  ['the safeguard judges goals', "Object.freeze([['minutes'], ['shot'],", "Object.freeze([['goal'], ['minutes'], ['shot'],"],
  ['the safeguard judges cards', "['interception'], ['duelWon', 'duelLost']])", "['interception'], ['duelWon', 'duelLost'], ['yellow', 'red']])"],
  ['duels won and lost are judged apart', ", ['duelWon', 'duelLost']])", ", ['duelWon'], ['duelLost']])"],
  ['the safeguard leaves minutes out', "Object.freeze([['minutes'], ", 'Object.freeze(['],
  ['the safeguard leaves shots out', "['shot'], ", ''],
  ['the safeguard leaves shots on target out', "['onTarget'], ", ''],
  ['the safeguard leaves xG out', "['xg'], ", ''],
  ['the safeguard leaves assists out', "['assist'], ", ''],
  ['the safeguard leaves passes out', "['pass'], ", ''],
  ['the safeguard leaves tackles out', "['tackle'], ", ''],
  ['the safeguard leaves interceptions out', "['interception'], ", ''],
  ['the safeguard leaves duels out', ", ['duelWon', 'duelLost']])", '])'],
  // the shape
  ['a line loses its red-card value', "['card', ['yellow', 'red']],", "['card', ['yellow']],"],
  ['the measures are listed in another order', "['minutes', ['minutes']], ['start', ['start']],", "['start', ['start']], ['minutes', ['minutes']],"],
]
let caught = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { console.log(`FAIL       ${label}\n            anchor matched ${n} times, expected 1 — NOTHING MUTATED.`); continue }
  const mutated = src.replace(a, () => b)
  if (mutated === src) { console.log(`FAIL       ${label}\n            file unchanged — NOTHING MUTATED.`); continue }
  writeFileSync(copy, mutated)
  const v = run(test)
  writeFileSync(copy, src)
  if (v === 'red') { caught++; console.log(`CAUGHT     ${label}`) } else console.log(`${v === 'pass' ? 'NOT CAUGHT' : 'HARNESS ERR'} ${label}`)
}
console.log(`\n${caught} of ${M.length} mutations caught.`)
console.log('COVERAGE: every rule of measuresOfMatch and its three tables (MEASURES, SAFEGUARDED, the reasons a test names), through scripts/check-player-measures.mjs on made-up matches.')
console.log('It does NOT read a real match and does NOT run the relay\'s shot rules: those are the relay\'s run on real matches (field-relay-nba scripts/player-measures-real-matches.mjs).')
process.exit(caught === M.length ? 0 : 1)
