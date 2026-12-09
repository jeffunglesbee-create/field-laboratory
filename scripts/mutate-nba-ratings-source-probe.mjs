#!/usr/bin/env node
// Rule 90 for scripts/nba-ratings-source-probe.mjs: each mutant of a COPY must turn exactly its declared self-test cases red.
// The red sets below were declared from each mutation's mechanism BEFORE the first run (2026-12-09); the probe's case list (C01 to C31) is the other half. The harness ABORTS unless the control
// self-test is green, each anchor occurs once and changes the text, and the declared sets name only cases that exist.
// scripts/mutate-copy-check.mjs runs this script as it runs every scripts/mutate-*: $TMPDIR behind a symlink, a guard that refuses any write under scripts/, and two more runs in which every copy's --self-test
// exits 1, or exits 0 printing nothing. So the temporary directory is the real path, the control requires the tally line the self-test prints at its end (not only exit 0) and stops with UNMUTATED in a line of its own
// when it does not see it, the directory is removed on every way out, and `N of M mutations caught` counts the mutants that turned exactly their declared red set.
// Prints its coverage: it exercises the pure functions (numbers, the client's two rules as copied, the strict join, the classifier, the tally, the drift sentinel, the coverage line). The driver at the bottom
// of the probe (the fetches, the stats.nba.com parameter sets, the log and the manifest) is not run by any mutant: it needs the network.
//
//   node scripts/mutate-nba-ratings-source-probe.mjs        (from the repository root)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const FILE = 'scripts/nba-ratings-source-probe.mjs'
const SRC = fs.readFileSync(FILE, 'utf8')

const M = [
  { id: 'M01', what: 'the median of an even count is the lower middle value', from: 'const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2', to: 'const median = v.length % 2 ? v[mid] : v[mid - 1]', red: ['C22'] },
  { id: 'M02', what: 'a numeric string is never a number', from: "typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : null", to: 'false ? Number(x) : null', red: ['C22', 'C23', 'C31'] }, // C31 added 2026-12-09 (A2): the first A2 run showed it red, and its row GP '12' is a numeric string read through toNum
  { id: 'M03', what: 'the mean divides by one more than the count', from: 'mean: r2(v.reduce((s, x) => s + x, 0) / v.length)', to: 'mean: r2(v.reduce((s, x) => s + x, 0) / (v.length + 1))', red: ['C22'] },
  { id: 'M04', what: 'a row exactly at a gate is not counted', from: 'return n !== null && n >= g', to: 'return n !== null && n > g', red: ['C23'] },
  { id: 'M05', what: 'the age is divided by the wrong number of milliseconds per hour', from: 'Math.round(((nowMs - t) / 3.6e6) * 10) / 10', to: 'Math.round(((nowMs - t) / 3.6e5) * 10) / 10', red: ['C25'] },
  { id: 'M06', what: 'the singular resultSet shape is refused', from: ': doc && doc.resultSet ? [doc.resultSet] : null', to: ': null', red: ['C24'] },
  { id: 'M07', what: 'a row takes each header\'s value from the next column', from: '[h, r[i]]', to: '[h, r[i + 1]]', red: ['C24', 'C28'] }, // C28 added 2026-12-09 (A2): the first A2 run showed it red, and it reads rows[0].PLAYER_NAME through parseResultSet
  { id: 'M08', what: 'a player whose plus_minus is 0 is dropped from the qMap keys', from: 'if (key && p.plus_minus != null) q[key] = 1', to: 'if (key && p.plus_minus) q[key] = 1', red: ['C08'] },
  { id: 'M09', what: 'the qMap key is not lowercased', from: ".last_name) || ''}`.trim().toLowerCase()", to: ".last_name) || ''}`.trim()", red: ['C08'] },
  { id: 'M10', what: 'a name field is not trimmed before it becomes a key', from: "String(r[field] == null ? '' : r[field]).trim().toLowerCase()", to: "String(r[field] == null ? '' : r[field]).toLowerCase()", red: ['C09'] },
  { id: 'M11', what: 'the exact full-name hit is never taken first', from: "if (keys.includes(name)) return { key: name, via: 'exact', candidates: 1 }", to: "if (false) return { key: name, via: 'exact', candidates: 1 }", red: ['C01', 'C05', 'C06', 'C11'] },
  { id: 'M12', what: 'the last name is the FIRST token of the name', from: "const lastName = name.split(' ').slice(-1)[0] || ''\n  if (keys.includes(name))", to: "const lastName = name.split(' ')[0] || ''\n  if (keys.includes(name))", red: ['C02', 'C03', 'C12', 'C14', 'C15', 'C16', 'C17'] },
  { id: 'M13', what: 'an ambiguous last token takes the LAST matching key, not the first', from: 'key: hits[0], via:', to: 'key: hits[hits.length - 1], via:', red: ['C03', 'C14', 'C16'] },
  { id: 'M14', what: 'a last token that several keys end with is reported as unique', from: "via: hits.length === 1 ? 'last-unique' : 'last-ambiguous'", to: "via: 'last-unique'", red: ['C03', 'C14', 'C16'] },
  { id: 'M15', what: 'a player who did not play is read as active', from: '.filter((a) => !a.didNotPlay && a.active !== false)', to: '.filter((a) => a.active !== false)', red: ['C20'] },
  { id: 'M16', what: 'a player flagged inactive is read as active', from: '.filter((a) => !a.didNotPlay && a.active !== false)', to: '.filter((a) => !a.didNotPlay)', red: ['C20'] },
  { id: 'M17', what: 'the active players are sorted by FEWEST minutes first', from: '.sort((a, b) => b.mins - a.mins)', to: '.sort((a, b) => a.mins - b.mins)', red: ['C20', 'C21'] },
  { id: 'M18', what: 'a starter with no minutes is dropped', from: '.filter((a) => a.mins > 0 || a.starter)', to: '.filter((a) => a.mins > 0)', red: ['C21'] },
  { id: 'M19', what: 'minutes "32:41" read as not a number', from: "mins: parseFloat((a.stats || [])[0] || '0') || 0", to: "mins: Number((a.stats || [])[0] || '0') || 0", red: ['C20'] },
  { id: 'M20', what: 'the top-n cut is always five', from: '.slice(0, n)', to: '.slice(0, 5)', red: ['C20'] },
  { id: 'M21', what: 'the strict key does not fold accents', from: "String(name).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()", to: 'String(name).toLowerCase()', red: ['C10'] },
  { id: 'M22', what: 'the strict key keeps a generational suffix', from: 'if (t.length >= 2 && SUFFIX.test(t[t.length - 1])) t.pop()', to: 'if (false) t.pop()', red: ['C10', 'C13', 'C15', 'C18'] },
  { id: 'M23', what: 'the strict key keeps periods', from: ".replace(/[.'’`]/g, '')", to: ".replace(/['’`]/g, '')", red: ['C10', 'C12', 'C13', 'C14', 'C15', 'C16', 'C18'] },
  { id: 'M24', what: 'the strict key deletes a hyphen instead of reading it as a space', from: ".replace(/-/g, ' ')", to: ".replace(/-/g, '')", red: ['C10'] },
  { id: 'M25', what: 'a last-token hit on a different player than the strict join names is called confirmed', from: "refKeys.includes(c.key) ? 'last-confirmed' : refKeys.length ? 'last-differs' : 'last-unconfirmed'", to: "refKeys.length ? 'last-confirmed' : 'last-unconfirmed'", red: ['C14', 'C15'] },
  { id: 'M26', what: 'missed and absent are swapped', from: "cls = refKeys.length ? 'missed' : 'absent'", to: "cls = refKeys.length ? 'absent' : 'missed'", red: ['C13', 'C18'] },
  { id: 'M27', what: 'matched leaves out the players the client matched to a DIFFERENT player', from: 't.matched = t.exact + t.lastConfirmed + t.lastDiffers + t.lastUnconfirmed', to: 't.matched = t.exact + t.lastConfirmed + t.lastUnconfirmed', red: ['C19'] },
  { id: 'M28', what: 'sure counts the players matched to a different player', from: 't.sure = t.exact + t.lastConfirmed', to: 't.sure = t.exact + t.lastConfirmed + t.lastDiffers', red: ['C19'] },
  { id: 'M29', what: 'the ambiguous count counts the unique last-token hits', from: "results.filter((r) => r.via === 'last-ambiguous').length", to: "results.filter((r) => r.via === 'last-unique').length", red: ['C19'] },
  { id: 'M30', what: 'an expression found twice is not drift', from: '.filter((d) => d.found !== 1)', to: '.filter((d) => d.found === 0)', red: ['C26'] },
  { id: 'M31', what: 'an expression that is gone is not drift', from: '.filter((d) => d.found !== 1)', to: '.filter((d) => d.found > 1)', red: ['C26'] },
  { id: 'M32', what: 'the coverage line does not say it is one evening\'s rosters', from: "; this is ONE evening's rosters, not the season's", to: '', red: ['C27'] },
  { id: 'M33', what: 'a list that was not read is printed as a number of rows', from: "${c.nbaRows == null ? 'NOT READ' : c.nbaRows + ' rows'}", to: "${c.nbaRows + ' rows'}", red: ['C27'] },
  { id: 'M34', what: 'the coverage line puts the games on the board over the games read', from: '${c.gamesRead} of ${c.gamesOnBoard} NBA games', to: '${c.gamesOnBoard} of ${c.gamesRead} NBA games', red: ['C27'] },
  { id: 'M35', what: 'dist counts every value as a number, not the numbers', from: 'return { n: v.length, min: r2(v[0])', to: 'return { n: values.length, min: r2(v[0])', red: ['C22'] },
  { id: 'M36', what: 'the client\'s lookup does not lowercase the name it is given', from: 'const name = String(rawName).toLowerCase()', to: 'const name = String(rawName)', red: ['C01', 'C02', 'C03', 'C05', 'C06', 'C11', 'C12', 'C14', 'C15', 'C16', 'C17'] },
  { id: 'M37', what: 'the coverage line does not print the drift sentinel\'s state', from: 'client drift sentinel: ${c.drift}', to: 'client drift sentinel: n/a', red: ['C27'] },
  { id: 'M38', what: 'the coverage line does not print how many players and teams were judged', from: '${c.playersJudged} players judged (top ${c.topN} per team, ${c.teamsJudged} teams)', to: '${c.playersJudged} players judged', red: ['C27'] },
  // the two cases that expect "found nobody" (C04, C07) turn red only on a mutant that finds somebody (declared before the 40-mutant run)
  { id: 'M39', what: 'the client\'s lookup folds accents in the name it is given, so an accented name finds an unaccented key', from: 'const name = String(rawName).toLowerCase()', to: "const name = String(rawName).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()", red: ['C04'] },
  { id: 'M40', what: 'the last-token test drops the space before the last token, so an empty last token ends every key', from: "keys.filter((k) => k.endsWith(' ' + lastName))", to: 'keys.filter((k) => k.endsWith(lastName))', red: ['C07'] },
  // Amendment A2 (the Worker read): M41 to M50, red sets declared from each mutation's mechanism BEFORE their first run (2026-12-09), cases C28 to C31
  { id: 'M41', what: 'the Worker read asks the relay for the endpoint without the /nba-stats prefix', from: '`${relay}/nba-stats/${endpoint}?${qs}`', to: '`${relay}/${endpoint}?${qs}`', red: ['C28'] },
  { id: 'M42', what: 'an answer with a result set but no rows is read as the list', from: 'if (rs && rs.headers.length && rs.rows.length) return', to: 'if (rs && rs.headers.length) return', red: ['C29'] },
  { id: 'M43', what: 'only the first parameter set is ever tried', from: 'for (const [label, p] of sets) {', to: 'for (const [label, p] of sets.slice(0, 1)) {', red: ['C29', 'C30'] },
  { id: 'M44', what: 'the response headers are dropped from each attempt', from: 'hdrs: r.hdrs || [] })', to: 'hdrs: [] })', red: ['C28'] },
  { id: 'M45', what: 'the query string of an attempt is empty', from: 'const qs = new URLSearchParams(p).toString()', to: "const qs = ''", red: ['C28'] },
  { id: 'M46', what: 'a player with exactly ten games is not counted among those with ten or more', from: 'return n !== null && n >= 10 })', to: 'return n !== null && n > 10 })', red: ['C31'] },
  { id: 'M47', what: 'the largest games-played is the smallest', from: 'gpMax: dist(rows.map((r) => r.GP)).max, playersGp10: gp10.length, valueGp10', to: 'gpMax: dist(rows.map((r) => r.GP)).min, playersGp10: gp10.length, valueGp10', red: ['C31'] },
  { id: 'M48', what: 'the value distribution always reads PLUS_MINUS, whatever field it is asked for', from: 'valueGp10: dist(gp10.map((r) => r[valueField]))', to: 'valueGp10: dist(gp10.map((r) => r.PLUS_MINUS))', red: ['C31'] },
  { id: 'M49', what: 'the player count is the count of players with ten games', from: '{ players: rows.length, gpMax', to: '{ players: gp10.length, gpMax', red: ['C31'] },
  { id: 'M50', what: 'the MIN distribution covers every player, not those with ten games', from: 'valueGp10: dist(gp10.map((r) => r[valueField])), minGp10: dist(gp10.map((r) => r.MIN))', to: 'valueGp10: dist(gp10.map((r) => r[valueField])), minGp10: dist(rows.map((r) => r.MIN))', red: ['C31'] },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(\S+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\['(C\d+)', '/gm)].map((m) => m[1])
const known = new Set(caseIds)
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }

for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILE}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')

// THE TEMPORARY DIRECTORY IS THE REAL PATH, and it is removed on every way out (see scripts/mutate-nba-client-path-probe.mjs for the failure this prevents).
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nbars-')))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
fs.copyFileSync('scripts/checks.mjs', path.join(dir, 'checks.mjs'))
const run = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' })
const copy = path.join(dir, 'control.mjs')
fs.writeFileSync(copy, SRC)
// POSITIVE CONTROL, and it must SEE A RUN: exit 0 and no red case is also what a copy that never ran produces, so the tally line the self-test prints when it reached its end is required.
const TALLY = /^self-test: ([1-9]\d*)\/\1$/m
const control = run(copy)
const controlOut = (control.stdout || '') + (control.stderr || '')
const controlRed = idsIn(controlOut)
const tallied = TALLY.test(controlOut)
if (control.status !== 0 || controlRed.length || !tallied) {
  console.log(`FAIL — the UNMUTATED copy is red, or its --self-test never ran, so no verdict below would be about the mutation (exit ${control.status}, red [${controlRed}], tally line ${tallied ? 'present' : 'ABSENT'})`)
  console.log('UNMUTATED')
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')
console.log(`control: ${controlOut.match(TALLY)[0]}  (${caseIds.length} cases)`)

let applied = 0
let asDeclared = 0
for (const m of M) {
  const n = SRC.split(m.from).length - 1
  if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times`)
  const text = SRC.replace(m.from, () => m.to)
  if (text === SRC) abort(`${m.id}: nothing changed`)
  applied += 1
  const f = path.join(dir, `${m.id}.mjs`)
  fs.writeFileSync(f, text)
  const r = run(f)
  const red = idsIn((r.stdout || '') + (r.stderr || ''))
  const declared = [...m.red].sort()
  const ok = JSON.stringify(red) === JSON.stringify(declared) && r.status !== 0
  if (ok) asDeclared += 1
  console.log(`${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: red [${red.join(',')}]${ok ? '' : `, declared [${declared.join(',')}], exit ${r.status}`}`)
}
console.log(`\n${asDeclared} of ${M.length} mutations caught: each turned exactly its declared red set (a mutant that turned any other set red is not counted)`)
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed); ${asDeclared} turned exactly their declared red set; ${new Set(M.flatMap((m) => m.red)).size} of ${known.size} cases are turned red by at least one mutant; the driver (network, parameter sets, log, manifest) is not run by any mutant`)
process.exit(asDeclared === M.length ? 0 : 1)
