#!/usr/bin/env node
// check-player-run-parity.mjs: is this repository's per-match player reader (src/PlayerRun.fs `lineOfSide`, compiled to build/PlayerRun.js) level with the relay's
// (field-relay-nba src/gio-r2-depth.js `parsePlayerMatchLine`)? Player plan step 2 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "The laboratory's `PlayerRun.fs`
// takes the reader's unnamed-player rules", done "when laboratory and relay give the same numbers on real matches".
//
// It runs BOTH readers on the SAME matches and fails on any difference in what they say about a player: counted or refused, and when refused the reason, word for
// word; when counted the part (started, came on and when, unused, absent and why), when they left, minutes, booked, sent off and goals. The relay's line also carries
// the player's name and whether he was listed at all; the laboratory's line has neither, so those two are not compared.
//
// THE MATCHES. 28 real captures: this repository's data/bsd-player-528-season.json (one club's season, 24 matches) and the relay's own committed fixtures (one full
// Premier League match, and the three matches whose provider documents carry a player with no id). Every player id on a team sheet, on an unavailable list or in a
// match event is asked for, three ways: with no side given, as a home player and as an away player.
//
// Real matches reach three of the relay's four unnamed-player refusals. No capture has a substitution that does not say who went off, so the fourth is compared on
// ALTERED matches, and the output says so: real captures of this repository's season with one id or one side taken out (ALTERED below lists each change; they are
// the alterations the rows of src/Suite.fs `playerRun` make, so what those rows expect is also what the relay says). An altered match is a real document with one
// value changed, never an invented one.
//
// WHAT A GREEN RUN SAYS, AND WHAT IT DOES NOT. Its last lines say how many matches, players and lines were compared and how often each refusal was seen, on real
// matches and on altered ones. The floors make the agreement mean something: each of the four refusals must be seen in the RELAY's own output, three of them on a real
// match, or the run FAILS rather than passes on less. It does not prove either reader right, only that they agree; each reader's own rules are held by its own rows
// (src/Suite.fs `playerRun`; the relay's scripts/check-gio-r2-depth.mjs). It reads build/, a copy: it says nothing about src/ until `npm run build` has compiled it.
//
// --mutate asks whether this check can fail. Each entry of RELAY_MUTATIONS changes one thing in a COPY of the relay's reader (a temporary directory; the checkout is
// never written) and the comparison must go red. A mutation whose anchor is not found exactly once is NOT APPLIED and fails the run: a red result with nothing
// changed would prove nothing (Rule 90). The laboratory's side of each rule is broken in src/PlayerRun.fs by the mutation table (scripts/mutation-check.mjs, the
// `player-run-` ids), whose suite rows must go red; that needs a compile, so it is not done here.
//
// Usage:  node scripts/check-player-run-parity.mjs [--relay-src <dir>] [--lab <built module>]              (default relay: ../field-relay-nba, then .relay-src)
//         node scripts/check-player-run-parity.mjs --mutate [--relay-src <dir>] [--lab <built module>]
import { readFileSync, existsSync, mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null }
const relayDir = arg('--relay-src') ? resolve(arg('--relay-src')) : [resolve(ROOT, '..', 'field-relay-nba'), resolve(ROOT, '.relay-src')].find(d => existsSync(join(d, 'src', 'gio-r2-depth.js')))
if (!relayDir || !existsSync(join(relayDir, 'src', 'gio-r2-depth.js'))) { console.error('check-player-run-parity: no relay checkout found (--relay-src <dir>, ../field-relay-nba or .relay-src)'); process.exit(2) }
const labModule = resolve(arg('--lab') ?? join(ROOT, 'build', 'PlayerRun.js'))
if (!existsSync(labModule)) { console.error(`check-player-run-parity: ${labModule} is not there; run npm run build first`); process.exit(2) }

const lab = await import(pathToFileURL(labModule).href)

// The relay's four refusals about a player the provider does not identify, in the relay's words and order.
const REFUSALS = [
  'the match events name them but the team sheet does not',
  'the team sheet has an unnamed player, so their absence cannot be confirmed',
  'a substitution on their side does not say who came on',
  'a substitution on their side does not say who went off',
]
// The three a real capture reaches; the fourth needs an altered match (see the header).
const SEEN_ON_REAL = REFUSALS.slice(0, 3)
const REAL_MATCHES = 28
const SIDES = [null, 'home', 'away']
const READ_AT = '2026-12-31T00:00:00Z'
const idOf = v => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null }

// Real documents of this repository's season with one value taken out. `find` must occur exactly once in the named body, or the run fails before comparing.
const ALTERED = [
  { day: '2026-12-13', body: 'lineups', what: 'a substitute who came on, his id taken off the sheet', find: '{"id":528,"name"', put: '{"id":null,"name"' },
  { day: '2026-09-08', body: 'lineups', what: 'a starter the events name by a card alone, his id taken off the sheet', find: '{"id":528,"name"', put: '{"id":null,"name"' },
  { day: '2026-11-21', body: 'lineups', what: 'an unused substitute, his id taken off the sheet', find: '{"id":528,"name"', put: '{"id":null,"name"' },
  { day: '2026-09-08', body: 'lineups', what: 'a starter a goal alone names, his id taken off the sheet', find: '{"id":3545,"name"', put: '{"id":null,"name"' },
  { day: '2026-09-08', body: 'incidents', what: "one away substitution's going-off id removed, on a day an away starter played ninety minutes", find: '"player_in_id":1630,"player_out_id":507}', put: '"player_in_id":1630,"player_out_id":null}' },
  { day: '2026-09-08', body: 'incidents', what: "one home substitution's going-off id removed, the same day", find: '"player_in_id":3547,"player_out_id":2646}', put: '"player_in_id":3547,"player_out_id":null}' },
  { day: '2026-12-05', body: 'incidents', what: 'another home going-off id removed, on a day a home starter was substituted', find: '"player_in_id":1630,"player_out_id":510}', put: '"player_in_id":1630,"player_out_id":null}' },
  { day: '2026-12-21', body: 'incidents', what: 'another away going-off id removed, on a day an away starter was sent off', find: '"player_in_id":1635,"player_out_id":2471}', put: '"player_in_id":1635,"player_out_id":null}' },
  { day: '2026-12-13', body: 'incidents', what: 'an away going-off id removed, on a day an away substitute came on and stayed on', find: '"player_in_id":505,"player_out_id":4289}', put: '"player_in_id":505,"player_out_id":null}' },
  { day: '2026-11-21', body: 'incidents', what: 'a home going-off id removed, on a day a home substitute stayed on the bench', find: '"player_in_id":4539,"player_out_id":2471}', put: '"player_in_id":4539,"player_out_id":null}' },
  { day: '2026-09-12', body: 'incidents', what: 'the side of the substitution that does not say who came on made a word', find: '"minute":83,"is_home":true,"player_in":""', put: '"minute":83,"is_home":"home","player_in":""' },
  { day: '2026-09-12', body: 'incidents', what: 'the side taken off the substitution that does not say who came on', find: '"minute":83,"is_home":true,"player_in":""', put: '"minute":83,"player_in":""' },
]
// The laboratory's season is one player's (id 528). An altered match always asks for him, whether or not its documents still carry his id.
const ALSO_ASKED = 528

/** The matches: { name, day, altered, lineups (object), incidents (object) }. */
function matches() {
  const out = []
  const season = JSON.parse(readFileSync(join(ROOT, 'data', 'bsd-player-528-season.json'), 'utf8'))
  for (const m of season.matches) out.push({ name: `laboratory season, event ${m.event}`, day: m.day, altered: false, lineups: JSON.parse(m.lineups), incidents: JSON.parse(m.incidents) })
  const epl = JSON.parse(readFileSync(join(relayDir, 'outbox', 'fixture-bsd-epl-209696-2026-12-27.json'), 'utf8'))
  out.push({ name: 'relay fixture, epl 209696', day: '2026-12-27', altered: false, lineups: epl.lineups, incidents: epl.incidents })
  const nulls = JSON.parse(readFileSync(join(relayDir, 'outbox', 'fixture-bsd-null-id-cases-2026-12-30.json'), 'utf8')).cases
  for (const [key, c] of Object.entries(nulls)) out.push({ name: `relay fixture, ${key}`, day: '2026-12-12', altered: false, lineups: c.lineups, incidents: c.incidents })
  for (const a of ALTERED) {
    const m = season.matches.find(x => x.day === a.day)
    if (!m) throw new Error(`ALTERED: no match on ${a.day} in the laboratory's season`)
    const n = m[a.body].split(a.find).length - 1
    if (n !== 1) throw new Error(`ALTERED (${a.day}, ${a.what}): the text to change occurs ${n} times in the ${a.body} body, not once`)
    const changed = { lineups: m.lineups, incidents: m.incidents, [a.body]: m[a.body].replace(a.find, a.put) }
    out.push({ name: `ALTERED laboratory season, event ${m.event}: ${a.what}`, day: m.day, altered: true, also: ALSO_ASKED, lineups: JSON.parse(changed.lineups), incidents: JSON.parse(changed.incidents) })
  }
  return out
}

/** Every player id the match's documents carry. */
function idsOf(m) {
  const ids = new Set()
  const add = v => { const id = idOf(v); if (id !== null) ids.add(id) }
  for (const k of ['home', 'away']) {
    const s = m.lineups?.lineups?.[k] ?? m.lineups?.[k]
    for (const p of [...(Array.isArray(s?.players) ? s.players : []), ...(Array.isArray(s?.substitutes) ? s.substitutes : [])]) add(p?.id)
    for (const u of Array.isArray(m.lineups?.unavailable_players?.[k]) ? m.lineups.unavailable_players[k] : []) add(u?.id)
  }
  for (const e of Array.isArray(m.incidents?.incidents) ? m.incidents.incidents : []) { add(e?.player_id); add(e?.player_in_id); add(e?.player_out_id) }
  add(m.also)
  return [...ids].sort((a, b) => a - b)
}

/** What the relay says, in one plain shape. */
function relaySays(parse, m, playerId, side) {
  const r = parse({ day: m.day, playerId, side: side ?? undefined, lineups: m.lineups, incidents: m.incidents, fetchedAt: READ_AT })
  if (!r.ok) return { refused: r.reason }
  const L = r.line
  return { part: L.part, cameOnAt: L.part === 'came_on' ? L.cameOnAt : null, leftAt: L.leftAt, minutes: L.minutes, booked: L.booked, sentOff: L.sentOff, goals: L.goals, absentReason: L.part === 'absent' ? L.absentReason : null }
}

// What the laboratory says, in the same shape. The compiled F#: a Result is { tag: 0 Ok | 1 Error, fields }, a union case { tag, fields }, an absent option undefined.
const PARTS = ['started', 'came_on', 'unused', 'absent']
const hasSide = typeof lab.lineOfSide === 'function' && typeof lab.ClubSide === 'function'
function labSays(m, playerId, side, lineupsText, incidentsText) {
  const told = { Provider: 'bsd', From: m.name, Field: 'lineups, incidents', FetchedAt: READ_AT }
  const r = hasSide
    ? lab.lineOfSide(side === null ? undefined : new lab.ClubSide(side === 'home' ? 0 : 1, []), m.day, playerId, lineupsText, incidentsText, told)
    : lab.lineOf(m.day, playerId, lineupsText, incidentsText, told)
  if (r.tag !== 0) return { refused: r.fields[0] }
  const L = r.fields[0]
  const part = PARTS[L.Part.tag]
  return { part, cameOnAt: part === 'came_on' ? L.Part.fields[0] : null, leftAt: L.Left ?? null, minutes: lab.minutes(L), booked: L.Booked, sentOff: L.SentOff, goals: L.Goals, absentReason: part === 'absent' ? (L.Part.fields[0] ?? null) : null }
}

/** Both readers over every match, player and side. */
function compare(parse, all) {
  const sides = hasSide ? SIDES : [null]
  let lines = 0, realLines = 0, players = 0
  const diffs = []
  const seen = { real: Object.fromEntries(REFUSALS.map(r => [r, 0])), altered: Object.fromEntries(REFUSALS.map(r => [r, 0])) }
  const byOutcome = {}
  for (const m of all) {
    const lineupsText = JSON.stringify(m.lineups), incidentsText = JSON.stringify(m.incidents)
    const ids = idsOf(m)
    players += ids.length
    for (const id of ids) for (const side of sides) {
      lines++
      if (!m.altered) realLines++
      const a = relaySays(parse, m, id, side)
      const b = labSays(m, id, side, lineupsText, incidentsText)
      if (a.refused && a.refused in seen.real) seen[m.altered ? 'altered' : 'real'][a.refused]++
      const key = a.refused ? `refused: ${a.refused}` : a.part
      byOutcome[key] = (byOutcome[key] || 0) + 1
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ match: m.name, side: side ?? 'none', relay: a, lab: b })
    }
  }
  const faults = []
  const real = all.filter(m => !m.altered).length
  if (!hasSide) faults.push("the laboratory's reader takes no side (no lineOfSide in the built module), so the home and away askings were not compared")
  if (real !== REAL_MATCHES) faults.push(`${real} real matches were found; ${REAL_MATCHES} are expected (24 of this repository's season, 4 of the relay's fixtures)`)
  for (const r of SEEN_ON_REAL) if (seen.real[r] === 0) faults.push(`the relay never gave the refusal "${r}" on a real match, so agreement on it was not measured`)
  for (const r of REFUSALS) if (seen.real[r] + seen.altered[r] === 0) faults.push(`the relay never gave the refusal "${r}", on a real match or an altered one, so agreement on it was not measured`)
  if (diffs.length) faults.push(`${diffs.length} of ${lines} lines differ`)
  return { lines, realLines, players, sides, real, altered: all.length - real, diffs, seen, byOutcome, faults }
}

function print(r) {
  console.log(`compared ${r.lines} lines: ${r.realLines} on ${r.real} real matches and ${r.lines - r.realLines} on ${r.altered} altered ones, ${r.players} player ids, asked ${r.sides.length} way(s) each (${r.sides.map(s => s ?? 'no side').join(', ')})`)
  console.log('what the relay said, by outcome:')
  for (const [k, n] of Object.entries(r.byOutcome).sort((x, y) => y[1] - x[1])) console.log(`  ${String(n).padStart(5)}  ${k}`)
  console.log('each refusal, seen in the relay\'s output (real matches / altered matches):')
  for (const x of REFUSALS) console.log(`  ${String(r.seen.real[x]).padStart(5)} / ${String(r.seen.altered[x]).padEnd(5)} ${x}`)
  if (r.diffs.length) {
    const kinds = {}
    const word = s => (s.refused ? `refused (${s.refused})` : s.part)
    for (const d of r.diffs) { const k = `relay ${word(d.relay)} / laboratory ${word(d.lab)}`; kinds[k] = (kinds[k] || 0) + 1 }
    console.log('the differences, by kind:')
    for (const [k, n] of Object.entries(kinds).sort((x, y) => y[1] - x[1])) console.log(`  ${String(n).padStart(5)}  ${k}`)
    for (const d of r.diffs.slice(0, 4)) console.log(`  e.g. ${d.match}, side ${d.side}: relay ${JSON.stringify(d.relay)} | laboratory ${JSON.stringify(d.lab)}`)
  }
}

// ---- --mutate: one change at a time in a COPY of the relay's reader; each must turn the comparison red ----------------------------------------------------------------
const RELAY_MUTATIONS = [
  ['a player the events name is no longer refused', "if (named) return { ok: false, reason: 'the match events name them but the team sheet does not' };", ''],
  ['a sheet with an unnamed player no longer stops an absence', "return { ok: false, reason: 'the team sheet has an unnamed player, so their absence cannot be confirmed' };", ';'],
  ['an unnamed coming-on no longer refuses an unused substitute', "if (benchSide && !cameOnEv && blindSub('player_in_id')) {", 'if (false) {'],
  ['an unnamed going-off no longer refuses a player on the pitch', "if ((starterSide || (benchSide && cameOnEv)) && !subOffEv && !dismissal && blindSub('player_out_id')) {", 'if (false) {'],
  ['the side asked is ignored', "const sides = side === 'home' || side === 'away' ? [side] : ['home', 'away'];", "const sides = ['home', 'away'];"],
  ['an unnamed substitution counts for both sides', "(typeof e.is_home !== 'boolean' || e.is_home === (mySide === 'home'))", 'true'],
  ['a substitution that names no side counts for neither', "typeof e.is_home !== 'boolean' || ", ''],
  ['a refusal is reworded', "reason: 'a substitution on their side does not say who came on'", "reason: 'a substitution on their side does not name who came on'"],
  ["a starter's minutes are one short", "if (part === 'started') minutes = until;", "if (part === 'started') minutes = until - 1;"],
]

async function mutate(all) {
  const tmp = mkdtempSync(join(tmpdir(), 'player-run-parity-'))
  try {
    cpSync(join(relayDir, 'src'), join(tmp, 'src'), { recursive: true })
    const source = readFileSync(join(tmp, 'src', 'gio-r2-depth.js'), 'utf8')
    const clean = compare((await import(pathToFileURL(join(tmp, 'src', 'gio-r2-depth.js')).href)).parsePlayerMatchLine, all)
    if (clean.faults.length) { console.log(`check-player-run-parity --mutate: the unmutated copy does not agree (${clean.faults[0]}), so a red result below would mean nothing`); return 1 }
    console.log(`positive control: the unmutated copy of the relay's reader agrees on all ${clean.lines} lines`)
    let caught = 0, i = 0
    for (const [label, find, put] of RELAY_MUTATIONS) {
      i++
      const n = source.split(find).length - 1
      if (n !== 1 || find === put) { console.log(`NOT APPLIED  ${label}  (the anchor occurs ${n} times in the relay's reader; it must occur once)`); continue }
      const file = join(tmp, 'src', `gio-r2-depth.mutant-${i}.js`)
      writeFileSync(file, source.replace(find, put))
      let r
      try { r = compare((await import(pathToFileURL(file).href)).parsePlayerMatchLine, all) } catch (e) { console.log(`HARNESS ERR  ${label}  (${String(e.message).split('\n')[0]})`); continue }
      if (r.diffs.length > 0) { caught++; console.log(`CAUGHT       ${label}  (${r.diffs.length} lines differ)`) } else console.log(`NOT CAUGHT   ${label}`)
    }
    console.log(`check-player-run-parity --mutate: ${caught} of ${RELAY_MUTATIONS.length} changes to a copy of the relay's reader turned the comparison red`)
    return caught === RELAY_MUTATIONS.length ? 0 : 1
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const all = matches()
console.log(`check-player-run-parity: relay ${relayDir}, laboratory ${labModule}`)
if (args.includes('--mutate')) process.exit(await mutate(all))
const { parsePlayerMatchLine } = await import(pathToFileURL(join(relayDir, 'src', 'gio-r2-depth.js')).href)
const r = compare(parsePlayerMatchLine, all)
print(r)
if (r.faults.length) { for (const f of r.faults) console.log(`FAIL  ${f}`); process.exit(1) }
const onReal = REFUSALS.filter(x => r.seen.real[x] > 0).length
console.log(`PASS  the two readers agree on all ${r.lines} lines (${r.real} real matches, ${r.altered} altered). All ${REFUSALS.length} of the relay's unnamed-player refusals were seen in its output: ${onReal} on real matches, ${REFUSALS.length - onReal} on altered ones only.`)
