#!/usr/bin/env node
// check-gio-parity.mjs: is this repository's second assembler (scripts/gio-lib.mjs `assembleGio`) level with the relay's (field-relay-nba src/gio-v1.js `assembleGioV1`)?
//
// It runs BOTH functions on the SAME inputs and fails on any difference in the object they return (`assembledAt` is fixed). The inputs are built from the relay's own committed
// captures (the NHL's landing and right-rail for 6 games, ESPN's NHL summaries, 17 archive rows of NHL games, 25 archive rows of soccer games, BSD's event and venue bodies for 8
// of them) through the relay's own extractors (extractNhlNative, extractBsdVenue, resolveNhlTwins), plus one real /context/game body of this repository (data/), plus the
// variants a route produces (every identity status, the NHL's documents unavailable, BSD refused, two venue names that differ and two that only differ by accent). Nothing is
// fetched: both assemblers are pure, so the answer is the same on a laptop, in a sandbox and on a runner.
//
// The relay's input is the D1 row and the stored brief (`contextRow`, `briefRow`); this repository's is the body of GET /context/game/{id} (`contextResp`). `contextRespOf` is the
// ONE place that translates between them, and it is read here, not hidden: a row is `game`, a game with no row is `resolved: false`, a brief is one entry of `archive.gameBriefs`.
//
// WHAT IT PROVES, AND WHAT IT DOES NOT. It proves the two functions agree on the cases below. It does not prove the cases are all the cases: the coverage it prints
// ("compared N cases ...") and the floors it enforces (every group state, every identity status, both adapters' sources and conflicts seen in the RELAY's output) say which part of
// the object the agreement was measured over, and a run whose floors are not met FAILS rather than passes on less. It does not prove the relay's fetchers (the NHL and BSD adapters,
// the twin lookup): they are inputs here, and their own proof is the relay's check-gio-v1.mjs.
//
// ONE PART IS NOT A PAIR OF ASSEMBLERS. `identity.bsd` of a game is decided by the relay's ROUTE (handleV2GioRoute), not by assembleGioV1, so the fourteen sport keys the lab lists as BSD-covered
// (`BSD_COVERED_SPORTS`, a copy of the relay's table) and the rule `bsdIdentityOf` mirrors are held differently: this script runs the relay's own exported route, with the archive stubbed and no
// network, over EVERY sport key of the relay's own V2_LEAGUES (read out of its src/index.js) and over seven archive states, and requires the lab's rule to give the same state and the same id.
// A key the relay adds or drops, or a changed rule, turns it red by name.
//
// Usage:  node scripts/check-gio-parity.mjs [--relay-src <dir>] [--lab <module>]   (default relay: ../field-relay-nba, then .relay-src; default lab: scripts/gio-lib.mjs)
//         node scripts/check-gio-parity.mjs --mutate [--relay-src <dir>]            (each mutation of gio-lib.mjs must turn the parity red, by name)
//         node scripts/check-gio-parity.mjs --self-test                              (the comparison engine, no relay needed)
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMain } from './checks.mjs'
import { checkGio } from './check-gio-live.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const AT = '2026-12-16T00:00:00Z'

// ---- the comparison engine (pure) ---------------------------------------------------------------------------------------------------------------------------------------

/** Every leaf of an object as `path -> JSON`, so two objects can be compared path by path and a failure names the path. An empty object is a leaf (`{}`). */
export function flatten(o, p = '', out = {}) {
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const ks = Object.keys(o)
    if (!ks.length) out[p] = '{}'
    for (const k of ks) flatten(o[k], p ? `${p}.${k}` : k, out)
  } else out[p] = JSON.stringify(o)
  return out
}

/** The differences of two objects, as JSON would carry them (an undefined value is not a key): `[{path, relay, lab}]`, a path missing on one side has `undefined` there. */
export function diffObjects(relay, lab) {
  const a = flatten(JSON.parse(JSON.stringify(relay))), b = flatten(JSON.parse(JSON.stringify(lab)))
  const paths = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
  return paths.filter(k => a[k] !== b[k]).map(path => ({ path, relay: a[path], lab: b[path] }))
}

/** The lab's context input from the relay's: the D1 row of the game (or none) and the one stored brief the route serves (or none). */
export function contextRespOf(contextRow, briefRow) {
  return { ok: true, resolved: Boolean(contextRow), game: contextRow ?? null, archive: { gameBriefs: briefRow ? [briefRow] : [] } }
}

/** The lab assembler's whole input for a relay input. Every field the relay's assembler takes is passed EXPLICITLY, so neither side is compared on a default it picked. */
export function labInputOf(inp, assembledAt = AT) {
  const slateOk = inp.slateOk ?? Boolean(inp.slateGame)
  const summaryResp = inp.summaryResp ?? null
  return {
    slateGame: inp.slateGame, contextResp: contextRespOf(inp.contextRow ?? null, inp.briefRow ?? null), summaryResp,
    slateOk, contextOk: inp.contextOk ?? true, summaryOk: inp.summaryOk ?? summaryResp !== null, assembledAt,
    nativeNhl: inp.nativeNhl ?? null, identity: inp.identity ?? null,
    summaryAttempted: inp.summaryAttempted ?? summaryResp !== null, briefAttempted: inp.briefAttempted ?? (inp.contextRow ?? null) !== null,
    bsdVenue: inp.bsdVenue ?? null,
  }
}

/** Runs every case through both assemblers. `cases` is `[{name, family, input}]`; returns the failures (a case whose objects differ, or whose assembler threw) and both outputs. */
export function compareCases(cases, relayAssemble, labAssemble, { validate = true } = {}) {
  const failures = [], outputs = []
  for (const c of cases) {
    let r, l
    try { r = relayAssemble({ ...c.input, assembledAt: AT }) } catch (e) { failures.push({ name: c.name, error: `the relay's assembler threw: ${e.message}` }); continue }
    try { l = labAssemble(labInputOf(c.input)) } catch (e) { failures.push({ name: c.name, error: `the lab's assembler threw: ${e.message}` }); continue }
    outputs.push({ name: c.name, family: c.family, relay: JSON.parse(JSON.stringify(r)) })
    const diffs = diffObjects(r, l)
    if (diffs.length) failures.push({ name: c.name, diffs })
    // The shape checker (check-gio-live.mjs, which the breadth sweep and the live probe use) must accept what BOTH assemblers return for a game with a slate: if it did not, it would
    // fail the probe for a reason the relay did not give, and if it were blind to the new fields it would pass a defect in them. `requireGroups`: both producers are current.
    if (validate && c.input.slateGame) for (const [who, o] of [['the relay', r], ['the lab', l]]) {
      const bad = checkGio(JSON.parse(JSON.stringify(o)), undefined, { requireGroups: true })
      if (bad.length) failures.push({ name: c.name, error: `checkGio rejected the object of ${who}: ${bad.slice(0, 3).join('; ')}` })
    }
  }
  return { failures, outputs }
}

// What the cases MUST have exercised in the relay's own output, or the agreement is measured over less than the contract has. A floor is a value seen at a path; the run fails when
// one is not seen. These are the contract's enumerations (relay CONTRACTS.md, the GIO section): every group state, every identity status the relay's twin rule and route can emit.
const GROUPS = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief']
export const FLOORS = [
  ...['ok', 'unavailable', 'not_applicable', 'not_attempted'].map(s => ({ what: `a group in state ${s}`, seen: o => GROUPS.some(g => o.provenance?.groups?.[g]?.state === s) })),
  ...['slate', 'archive_twin', 'none', 'ambiguous', 'start_mismatch', 'lookup_failed', 'not_attempted'].map(v => ({ what: `identity.espn ${v}`, seen: o => o.identity?.espn === v })),
  ...['archive_stored', 'none', 'lookup_failed', 'not_attempted', 'not_applicable'].map(v => ({ what: `identity.bsd ${v}`, seen: o => o.identity?.bsd === v })),
  ...['ok', 'unavailable'].map(v => ({ what: `sources.nhl ${v}`, seen: o => o.provenance?.sources?.nhl === v })),
  ...['ok', 'unavailable'].map(v => ({ what: `sources.bsd ${v}`, seen: o => o.provenance?.sources?.bsd === v })),
  { what: 'no sources.nhl key for a game the NHL adapter was not asked about', seen: o => o.provenance?.sources && !('nhl' in o.provenance.sources) },
  { what: 'no sources.bsd key for a game BSD was not asked about', seen: o => o.provenance?.sources && !('bsd' in o.provenance.sources) },
  { what: 'period scores served as empty lists beside a not_applicable linescores group', seen: o => o.provenance?.groups?.linescores?.state === 'not_applicable' && Array.isArray(o.competitors?.away?.linescores) && o.competitors.away.linescores.length === 0 },
  { what: 'a venue name from nhl_native', seen: o => o.provenance?.groups?.venue?.source === 'nhl_native' },
  { what: 'a venue name from bsd', seen: o => o.provenance?.groups?.venue?.source === 'bsd' },
  { what: 'a venue city from bsd', seen: o => o.provenance?.groups?.venue?.citySource === 'bsd' },
  { what: 'a venue conflict between espn_summary and nhl_native', seen: o => Boolean(o.provenance?.groups?.venue?.conflict?.nhl_native) },
  { what: 'a venue conflict between another source and bsd', seen: o => Boolean(o.provenance?.groups?.venue?.conflict?.bsd) },
  { what: 'the reason BSD gave nothing, in the venue group', seen: o => typeof o.provenance?.groups?.venue?.bsd === 'string' },
  { what: 'streams from nhl_native, with their territory', seen: o => o.provenance?.groups?.broadcast?.source === 'nhl_native' && o.provenance.groups.broadcast.territory === 'US' },
  { what: 'period scores from nhl_native', seen: o => o.provenance?.groups?.linescores?.source === 'nhl_native' },
  { what: 'leaders from nhl_native', seen: o => o.provenance?.groups?.leaders?.source === 'nhl_native' },
  { what: 'leaders from espn_summary', seen: o => o.provenance?.groups?.leaders?.source === 'espn_summary' },
  { what: 'a series from nhl_native', seen: o => o.provenance?.groups?.series?.source === 'nhl_native' },
  { what: 'a series from espn_summary', seen: o => o.provenance?.groups?.series?.source === 'espn_summary' },
  { what: 'a stored brief', seen: o => o.provenance?.groups?.brief?.state === 'ok' },
]
export function unmetFloors(outputs, floors = FLOORS) { return floors.filter(f => !outputs.some(x => f.seen(x.relay))).map(f => f.what) }

// ---- the cases (built from the relay's captures through the relay's own extractors) -------------------------------------------------------------------------------

export async function loadRelay(dir) {
  const root = resolve(dir)
  const src = join(root, 'src')
  for (const f of ['gio-v1.js', 'gio-identity.js', 'gio-nhl.js', 'gio-bsd.js', 'index.js']) {
    if (!existsSync(join(src, f))) throw new Error(`no ${f} under ${src}: --relay-src must be a checkout of field-relay-nba`)
  }
  const imp = f => import(pathToFileURL(join(src, f)).href)
  const [v1, ident, nhl, bsd] = await Promise.all([imp('gio-v1.js'), imp('gio-identity.js'), imp('gio-nhl.js'), imp('gio-bsd.js')])
  const fx = n => JSON.parse(readFileSync(join(root, 'outbox', n), 'utf8'))
  return {
    root, assemble: v1.assembleGioV1, route: v1.handleV2GioRoute, leagues: leaguesOf(readFileSync(join(src, 'index.js'), 'utf8')), fold: ident.fold, resolveNhlTwins: ident.resolveNhlTwins, extractNhlNative: nhl.extractNhlNative, extractBsdVenue: bsd.extractBsdVenue,
    fixtures: {
      nhlNative: fx('fixture-nhl-gio-native-20261215T181654Z.json'), espnNhl: fx('fixture-espn-nhl-summary-20261215T181945Z.json'), archiveNhl: fx('fixture-archive-nhl-rows-2026-12-14-15.json'),
      bsd: fx('fixture-bsd-gio-20261215T221456Z.json'), archiveSoccer: fx('fixture-archive-soccer-rows-2026-12-13-15.json'),
    },
  }
}

const team = t => ({ name: `${t.placeName.default} ${t.commonName.default}`, abbr: t.abbrev, score: t.score ?? null })

export function buildCases(relay) {
  const { fixtures: F } = relay
  const cases = []
  const add = (family, name, input) => cases.push({ family, name: `${family}: ${name}`, input })

  // NHL: every captured game, the slate game as the relay's adaptNhle builds one (the NHL's own id, no ESPN id), through the identity rule over the real archive rows.
  for (const g of F.nhlNative.games) {
    const L = g.landing.body, date = L.gameDate, nhle = String(L.id)
    const slate = { id: `nhl:${L.id}`, nhleGameId: L.id, sport: 'nhl', league: 'NHL', state: L.gameState === 'FUT' ? 'pre' : 'final', start: L.startTimeUTC, home: team(L.homeTeam), away: team(L.awayTeam), venue: L.venue.default }
    const rows = F.archiveNhl.rows.filter(r => r.date === date)
    const tw = relay.resolveNhlTwins(slate, date, rows)
    const nat = relay.extractNhlNative({ landing: L, rightRail: g.rightRail.body, awayAbbr: L.awayTeam.abbrev, homeAbbr: L.homeTeam.abbrev })
    const natDown = relay.extractNhlNative({ landing: null, rightRail: null, awayAbbr: L.awayTeam.abbrev, homeAbbr: L.homeTeam.abbrev })
    const summary = tw.espn.eventId ? (F.espnNhl.games.find(x => x.id === tw.espn.eventId)?.summary.body ?? null) : null
    const id = (espn, espnEventId) => ({ espn, espnEventId, nhleGameId: nhle, bsd: 'not_applicable', bsdEventId: null })
    const tag = `game ${nhle} (${L.gameState})`
    add('nhl', `${tag}, twin resolved (${tw.espn.status}), ESPN summary ${summary ? 'present' : 'not captured'}, the NHL's documents`, {
      slateGame: slate, contextRow: tw.contextRow, briefRow: null, summaryResp: summary, summaryOk: summary !== null, nativeNhl: nat,
      identity: id(tw.espn.status === 'resolved' ? 'archive_twin' : tw.espn.status, tw.espn.eventId), summaryAttempted: Boolean(tw.espn.eventId), briefAttempted: true,
    })
    add('nhl', `${tag}, no ESPN id found, the NHL's documents only`, {
      slateGame: slate, contextRow: null, briefRow: null, summaryResp: null, nativeNhl: nat, identity: id('none', null), summaryAttempted: false, briefAttempted: true,
    })
    add('nhl', `${tag}, the slate names no venue: the NHL's documents name it`, {
      slateGame: { ...slate, venue: null }, contextRow: null, briefRow: null, summaryResp: null, nativeNhl: nat, identity: id('none', null), summaryAttempted: false, briefAttempted: true,
    })
    add('nhl', `${tag}, no archive bound to the route at all`, {
      slateGame: slate, contextRow: null, briefRow: null, summaryResp: null, nativeNhl: nat, identity: id('not_attempted', null), summaryAttempted: false, briefAttempted: false,
    })
    add('nhl', `${tag}, the NHL's documents did not answer`, {
      slateGame: slate, contextRow: tw.contextRow, briefRow: null, summaryResp: summary, summaryOk: summary !== null, nativeNhl: natDown,
      identity: id(tw.espn.status === 'resolved' ? 'archive_twin' : tw.espn.status, tw.espn.eventId), summaryAttempted: Boolean(tw.espn.eventId), briefAttempted: true,
    })
    for (const [which, part] of [['the landing answered and the right-rail did not', { landing: L, rightRail: null }], ['the right-rail answered and the landing did not', { landing: null, rightRail: g.rightRail.body }]]) {
      add('nhl', `${tag}, ${which}`, {
        slateGame: slate, contextRow: tw.contextRow, briefRow: null, summaryResp: summary, summaryOk: summary !== null, nativeNhl: relay.extractNhlNative({ ...part, awayAbbr: L.awayTeam.abbrev, homeAbbr: L.homeTeam.abbrev }),
        identity: id(tw.espn.status === 'resolved' ? 'archive_twin' : tw.espn.status, tw.espn.eventId), summaryAttempted: Boolean(tw.espn.eventId), briefAttempted: true,
      })
    }
    add('nhl', `${tag}, the archive read failed (identity lookup_failed, context unavailable)`, {
      slateGame: slate, contextRow: null, briefRow: null, summaryResp: null, nativeNhl: nat, contextOk: false, identity: id('lookup_failed', null), summaryAttempted: false, briefAttempted: true,
    })
    add('nhl', `${tag}, a stored brief of the game`, {
      slateGame: slate, contextRow: tw.contextRow, briefRow: { brief_text: 'A stored recap.', brief_type: 'game_recap', created_at: '2026-12-15T04:00:00Z' }, summaryResp: summary, summaryOk: summary !== null, nativeNhl: nat,
      identity: id(tw.espn.status === 'resolved' ? 'archive_twin' : tw.espn.status, tw.espn.eventId), summaryAttempted: Boolean(tw.espn.eventId), briefAttempted: true,
    })
    // the slate's own start shifted past the minute rule, and the same date's rows with a second row that fits: the twin rule's other two answers
    const shifted = { ...slate, start: new Date(Date.parse(L.startTimeUTC) + 90 * 60000).toISOString() }
    const tw2 = relay.resolveNhlTwins(shifted, date, rows)
    add('nhl', `${tag}, the slate's start does not agree with the archive's (${tw2.espn.status})`, {
      slateGame: shifted, contextRow: tw2.contextRow, briefRow: null, summaryResp: null, nativeNhl: nat, identity: id(tw2.espn.status === 'resolved' ? 'archive_twin' : tw2.espn.status, tw2.espn.eventId), summaryAttempted: false, briefAttempted: true,
    })
    if (tw.espn.row) {
      const dup = [...rows, { ...tw.espn.row, id: `${tw.espn.row.id}_dup`, espn_event_id: '999999999' }]
      const tw3 = relay.resolveNhlTwins(slate, date, dup)
      add('nhl', `${tag}, two archive rows fit (${tw3.espn.status})`, {
        slateGame: slate, contextRow: tw3.contextRow, briefRow: null, summaryResp: null, nativeNhl: nat, identity: id(tw3.espn.status === 'resolved' ? 'archive_twin' : tw3.espn.status, tw3.espn.eventId), summaryAttempted: false, briefAttempted: true,
      })
    }
    // two venue names: one that differs from the NHL's, and one that only differs by accent, case and punctuation (the same venue)
    if (summary) {
      const withVenue = fullName => ({ ...summary, gameInfo: { ...summary.gameInfo, venue: { ...summary.gameInfo?.venue, fullName } } })
      add('nhl', `${tag}, ESPN names the venue differently from the NHL`, {
        slateGame: { ...slate, venue: null }, contextRow: tw.contextRow, briefRow: null, summaryResp: withVenue('A Different Arena'), nativeNhl: nat,
        identity: id('archive_twin', tw.espn.eventId), summaryAttempted: true, briefAttempted: true,
      })
      // the NHL's name in capitals with its first E accented: the same venue to `fold`, a different string. A case that is not what its name says tests nothing, so it is asserted.
      const sameVenue = (nat.venue?.name ?? '').toUpperCase().replace('E', 'É')
      assert.ok(sameVenue && sameVenue !== nat.venue.name && relay.fold(sameVenue) === relay.fold(nat.venue.name), `${nat.venue?.name}: the accent case is not the same venue by fold`)
      add('nhl', `${tag}, ESPN names the venue as the NHL does, in another case and with an accent (the same venue: no conflict)`, {
        slateGame: { ...slate, venue: null }, contextRow: tw.contextRow, briefRow: null, summaryResp: withVenue(sameVenue), nativeNhl: nat,
        identity: id('archive_twin', tw.espn.eventId), summaryAttempted: true, briefAttempted: true,
      })
    }
  }

  // Soccer: the 8 archive rows BSD answered for, by their stored ids. ESPN's soccer summary was never captured: the stand-in carries only the venue keys the assembler reads.
  const rowOf = id => F.archiveSoccer.rows.find(r => r.id === id)
  for (const b of F.bsd.games) {
    const r = rowOf(b.archiveRowId)
    const bsd = relay.extractBsdVenue({ detail: b.detail.body, venue: b.venue.body, bsdEventId: b.bsdEventId, expectedStart: r.start_time })
    const refused = relay.extractBsdVenue({ detail: b.detail.body, venue: b.venue.body, bsdEventId: b.bsdEventId, expectedStart: new Date(Date.parse(r.start_time) + 6 * 3600000).toISOString() })
    const slate = { id: `espn:${r.espn_event_id}`, espnEventId: String(r.espn_event_id), sport: String(r.league).toLowerCase(), league: r.league, state: 'final', start: r.start_time, home: { name: r.home, abbr: null, score: r.home_score }, away: { name: r.away, abbr: null, score: r.away_score }, venue: null }
    const ident = (bsdState = 'archive_stored') => ({ espn: 'slate', espnEventId: String(r.espn_event_id), nhleGameId: null, bsd: bsdState, bsdEventId: bsdState === 'archive_stored' ? String(b.bsdEventId) : null })
    const standIn = { gameInfo: { venue: { fullName: r.venue ?? 'A Stand-in Ground', address: { city: 'A Stand-in City' } } } }
    const tag = `${r.id}`
    add('soccer', `${tag}, ESPN answered with a venue (BSD not asked)`, { slateGame: slate, contextRow: r, briefRow: null, summaryResp: standIn, summaryOk: true, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: null })
    add('soccer', `${tag}, ESPN's summary did not answer: BSD fills the city (the archive row names the venue)`, { slateGame: slate, contextRow: r, briefRow: null, summaryResp: null, summaryOk: false, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: bsd })
    add('soccer', `${tag}, no other source names the venue: BSD names it`, { slateGame: slate, contextRow: { ...r, venue: null }, briefRow: null, summaryResp: null, summaryOk: false, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: bsd })
    add('soccer', `${tag}, BSD refused (${refused.reason})`, { slateGame: slate, contextRow: { ...r, venue: null }, briefRow: null, summaryResp: null, summaryOk: false, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: refused })
    add('soccer', `${tag}, ESPN names the venue differently from BSD (BSD is asked for the city only and its name is recorded, never served)`, { slateGame: slate, contextRow: r, briefRow: null, summaryResp: { gameInfo: { venue: { fullName: 'Not What BSD Says', address: { city: null } } } }, summaryOk: true, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: bsd })
    add('soccer', `${tag}, ESPN has the city but not the name: BSD is asked, names the venue, and ESPN keeps the city`, { slateGame: slate, contextRow: { ...r, venue: null }, briefRow: null, summaryResp: { gameInfo: { venue: { fullName: null, address: { city: 'ESPN City' } } } }, summaryOk: true, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: bsd })
    add('soccer', `${tag}, a sport BSD does not cover`, { slateGame: slate, contextRow: r, briefRow: null, summaryResp: standIn, summaryOk: true, identity: ident('not_applicable'), summaryAttempted: true, briefAttempted: true, bsdVenue: null })
    add('soccer', `${tag}, the archive read failed (identity.bsd lookup_failed, context unavailable)`, { slateGame: slate, contextRow: null, briefRow: null, summaryResp: standIn, summaryOk: true, contextOk: false, identity: { ...ident('none'), bsd: 'lookup_failed' }, summaryAttempted: true, briefAttempted: true, bsdVenue: null })
    add('soccer', `${tag}, the archive row stores no BSD id`, { slateGame: slate, contextRow: r, briefRow: null, summaryResp: standIn, summaryOk: true, identity: ident('none'), summaryAttempted: true, briefAttempted: true, bsdVenue: null })
  }

  // The states the route reaches without either adapter, from the lab's own real /context/game body (an NBA game of the deployed relay, run 49509817319).
  const capture = JSON.parse(readFileSync(join(HERE, '..', 'data', 'context-game-NBA_2026-12-13_e401910098.json'), 'utf8'))
  const nba = { id: 'espn:401910098', espnEventId: '401910098', sport: 'nba', league: 'NBA', state: 'final', start: '2026-12-13T20:00Z', away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 }, home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 }, linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] }, venue: 'Barclays Center', streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }] }
  const nbaSummary = { gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } }, pickcenter: [{ provider: { name: 'DraftKings' }, details: 'BOS -7.5', overUnder: 213.5, awayTeamOdds: { moneyLine: -316, teamId: '2' }, homeTeamOdds: { moneyLine: 255, teamId: '17' } }], leaders: [{ team: { abbreviation: 'BOS' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }] }], injuries: [{ team: { id: '2' }, injuries: [{ id: '1' }] }], seasonseries: [{ summary: 'BOS leads series 2-1' }] }
  add('nba', 'the deployed relay\'s own /context/game body, a summary, the stored brief', { slateGame: nba, contextRow: capture.game, briefRow: capture.archive.gameBriefs[0], summaryResp: nbaSummary, identity: null, briefAttempted: true })
  add('nba', 'the same game, no summary (ESPN did not answer), the archive row only', { slateGame: nba, contextRow: capture.game, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a not-started game of the slate alone: no period scores can exist', { slateGame: { id: 'espn:1', espnEventId: '1', sport: 'nba', state: 'pre', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a not-started game as the relay\'s slate serves it: period scores are empty lists (read live 2026-12-16, an NBA and a CBB pre game)', { slateGame: { id: 'espn:2', espnEventId: '2', sport: 'nba', state: 'pre', away: { name: 'A' }, home: { name: 'B' }, linescores: { away: [], home: [] } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a game of the slate with no ESPN id and no archive: nothing asked', { slateGame: { id: 'g9', sport: 'nba', state: 'final', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: false, briefAttempted: false })
  add('nba', 'no slate game at all', { slateGame: null, slateOk: false, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: false, briefAttempted: false })
  return cases
}

// ---- the run ------------------------------------------------------------------------------------------------------------------------------------------------------------

export async function loadLabModule(file) { return import(pathToFileURL(resolve(file)).href) }
export async function loadLab(file) { return (await loadLabModule(file)).assembleGio }

// ---- identity.bsd of every sport key: the relay's REAL route against the lab's rule ------------------------------------------------------------------------------------
// The relay's table of sports, read out of its own src/index.js (`const V2_LEAGUES = { ... }`, an object literal: comments and strings and numbers only, which is checked by evaluating
// it as a bare expression: an identifier the relay defines elsewhere is a ReferenceError and the read fails). A table this cannot read is an error, never an empty table: a parity over zero keys would pass.
export function leaguesOf(indexSource) {
  const at = indexSource.indexOf('const V2_LEAGUES = {')
  if (at < 0) throw new Error("no `const V2_LEAGUES = {` in the relay's src/index.js")
  const open = indexSource.indexOf('{', at)
  const end = indexSource.slice(open).search(/\n\};/)
  if (end < 0) throw new Error("V2_LEAGUES in the relay's src/index.js has no closing `};` line")
  let table
  try { table = new Function(`return (${indexSource.slice(open, open + end + 2)})`)() } catch (e) { throw new Error(`V2_LEAGUES in the relay's src/index.js is not a plain object literal: ${e.message}`) }
  if (!table || typeof table !== 'object' || Object.keys(table).length === 0) throw new Error("V2_LEAGUES in the relay's src/index.js is empty")
  return table
}

// The archive states the route can meet for one game, as the stubs below produce them. `noDb` is a Worker with no ARCHIVE_DB (the archive is not asked at all); `fail` is a read that throws.
export const BSD_SCENARIOS = [
  { name: 'the archive row stores a BSD id', row: { bsd_event_id: '642951' } },
  { name: 'the stored id is a number', row: { bsd_event_id: 642951 } },
  { name: 'the row has no BSD id', row: { bsd_event_id: null } },
  { name: 'the game has no archive row', row: null },
  { name: 'the stored id is not digits', row: { bsd_event_id: 'abc' } },
  { name: 'the archive read fails', row: null, fail: true },
  { name: 'there is no archive database', row: null, noDb: true },
  { name: 'the sport key is written in capitals (the route lower-cases it)', row: { bsd_event_id: '642951' }, upper: true },
]
export const BSD_STATES = ['archive_stored', 'none', 'lookup_failed', 'not_attempted', 'not_applicable']

async function relayBsdOf(relay, sport, sc) {
  const env = sc.noDb ? {} : { ARCHIVE_DB: { prepare: sql => ({ bind: () => ({
    first: async () => { if (sc.fail) throw new Error('archive down'); return /regular_season_games/.test(sql) ? sc.row : null },
    all: async () => { if (sc.fail) throw new Error('archive down'); return { results: [] } },
  }) }) } }
  const slate = { games: [{ id: 'espn:1', espnEventId: '1', sport, state: 'final', away: { name: 'A' }, home: { name: 'B' } }] }
  const res = await relay.route({
    url: new URL(`https://relay.invalid/v2/gio?sport=${encodeURIComponent(sc.upper ? sport.toUpperCase() : sport)}&date=2026-12-16&event=1`), env, ctx: {}, request: {},
    v2Leagues: relay.leagues, espnBase: null, nhl: null, bsd: null,
    handleV2Games: async () => ({ ok: true, status: 200, json: async () => slate }), findBriefs: async () => ({ gameBriefs: [] }), corsHeaders: {},
  })
  const j = await res.json()
  if (res.status !== 200) throw new Error(`the route answered ${res.status}: ${j?.error ?? ''}`)
  return { bsd: j.identity?.bsd, bsdEventId: j.identity?.providerIds?.bsd ?? null }
}

/** Every sport key of the relay's table x every archive state: the relay's route and the lab's `bsdIdentityOf` must give the same `identity.bsd` and the same BSD id, and the two lists of covered keys must be the same set. */
export async function compareBsdIdentity(relay, lab, scenarios = BSD_SCENARIOS) {
  const failures = []
  const seen = new Set()
  let comparisons = 0
  if (typeof relay.route !== 'function') return { comparisons, sports: 0, covered: 0, scenarios: scenarios.length, failures: [{ name: 'the relay route', error: "the relay's gio-v1.js exports no handleV2GioRoute" }], unseen: [...BSD_STATES] }
  if (typeof lab.bsdIdentityOf !== 'function' || !Array.isArray(lab.BSD_COVERED_SPORTS)) return { comparisons, sports: 0, covered: 0, scenarios: scenarios.length, failures: [{ name: 'the lab module', error: 'it exports no bsdIdentityOf and BSD_COVERED_SPORTS' }], unseen: [...BSD_STATES] }
  const sports = Object.keys(relay.leagues)
  const relayCovered = sports.filter(k => Number.isFinite(relay.leagues[k]?.bsdLeagueId))
  const onlyRelay = relayCovered.filter(k => !lab.BSD_COVERED_SPORTS.includes(k))
  const onlyLab = lab.BSD_COVERED_SPORTS.filter(k => !relayCovered.includes(k))
  if (onlyRelay.length || onlyLab.length) failures.push({ name: 'the sport keys BSD covers', error: `the relay covers ${onlyRelay.join(', ') || '(none)'} that the lab does not list; the lab lists ${onlyLab.join(', ') || '(none)'} that the relay does not cover` })
  for (const sport of sports) {
    for (const sc of scenarios) {
      comparisons++
      const name = `${sport}: ${sc.name}`
      let r
      let l
      try { r = await relayBsdOf(relay, sport, sc) } catch (e) { failures.push({ name, error: `the relay's route threw: ${e.message}` }); continue }
      try { l = lab.bsdIdentityOf(sc.upper ? sport.toUpperCase() : sport, { contextOk: !sc.fail, contextRow: sc.row, briefAttempted: !sc.noDb }) } catch (e) { failures.push({ name, error: `the lab's bsdIdentityOf threw: ${e.message}` }); continue }
      seen.add(r.bsd)
      if (r.bsd !== l.bsd || r.bsdEventId !== l.bsdEventId) failures.push({ name, error: `relay ${r.bsd} (id ${r.bsdEventId ?? 'none'}), lab ${l.bsd} (id ${l.bsdEventId ?? 'none'})` })
    }
  }
  return { comparisons, sports: sports.length, covered: relayCovered.length, scenarios: scenarios.length, failures, unseen: BSD_STATES.filter(x => !seen.has(x)) }
}

// `floors` is FLOORS; the self-test passes none, so that the verdict can be read on the identity.bsd part alone (with the real floors and no outputs every floor is unmet and the verdict is FAIL whatever else is true).
export function summarize(result, cases, labelled, bsd = null, floors = FLOORS) {
  const byFamily = {}
  for (const c of cases) byFamily[c.family] = (byFamily[c.family] ?? 0) + 1
  const paths = result.outputs.reduce((n, o) => n + Object.keys(flatten(o.relay)).length, 0)
  const unmet = unmetFloors(result.outputs, floors)
  const bsdFailed = Boolean(bsd) && (bsd.failures.length > 0 || bsd.unseen.length > 0)
  const failed = result.failures.length > 0 || unmet.length > 0 || bsdFailed
  const lines = [`check-gio-parity: compared ${cases.length} cases (${Object.entries(byFamily).map(([k, v]) => `${k} ${v}`).join(', ')}), ${paths} key paths of the relay's objects, ${floors.length - unmet.length} of ${floors.length} coverage floors met`]
  for (const f of result.failures) {
    lines.push(`FAIL ${f.name}`)
    if (f.error) lines.push(`  ${f.error}`)
    for (const d of (f.diffs ?? []).slice(0, 6)) lines.push(`  ${d.path}: relay=${String(d.relay).slice(0, 90)} lab=${String(d.lab).slice(0, 90)}`)
    if ((f.diffs ?? []).length > 6) lines.push(`  ... and ${f.diffs.length - 6} more`)
  }
  for (const u of unmet) lines.push(`FLOOR not met: no case produced ${u}`)
  if (bsd) {
    lines.push(`check-gio-parity: identity.bsd: ${bsd.comparisons} comparisons of the relay's own handleV2GioRoute (archive stubbed, no network) against the lab's bsdIdentityOf, over the relay's ${bsd.sports} sport keys (${bsd.covered} covered by BSD) and ${bsd.scenarios} archive states, ${BSD_STATES.length - bsd.unseen.length} of ${BSD_STATES.length} identity.bsd states seen`)
    for (const f of bsd.failures.slice(0, 8)) lines.push(`FAIL identity.bsd ${f.name}: ${f.error}`)
    if (bsd.failures.length > 8) lines.push(`  ... and ${bsd.failures.length - 8} more`)
    for (const u of bsd.unseen) lines.push(`FLOOR not met: no identity.bsd comparison produced ${u}`)
  }
  const bsdFail = bsd ? `, ${bsd.failures.length} identity.bsd comparison(s) differ, ${bsd.unseen.length} identity.bsd state(s) unseen` : ''
  const bsdPass = bsd ? `; identity.bsd agreed on ${bsd.comparisons} of ${bsd.comparisons} comparisons` : ''
  lines.push(failed ? `check-gio-parity FAIL: ${result.failures.length} case(s) differ, ${unmet.length} floor(s) not met${bsdFail} (${labelled})` : `check-gio-parity PASS: the lab's assembleGio and the relay's assembleGioV1 returned the same object on ${cases.length} of ${cases.length} cases${bsdPass} (${labelled})`)
  return { failed, lines }
}

// ---- mutations of the lab's assembler (--mutate): each must turn the parity red -----------------------------------------------------------------------------------------
// `find` must occur exactly once in scripts/gio-lib.mjs and the replacement must change it: a mutation that matched nothing, or twice, is reported as BROKEN, never as caught.
export const MUTATIONS = [
  ['venue-espn-and-slate-swapped', "[['espn_summary', venueInfo?.fullName], ['slate', g.venue], ['nhl_native', nat?.venue?.name]", "[['slate', g.venue], ['espn_summary', venueInfo?.fullName], ['nhl_native', nat?.venue?.name]"],
  ['venue-name-nhl-native-dropped', "['slate', g.venue], ['nhl_native', nat?.venue?.name], ['archive'", "['slate', g.venue], ['archive'"],
  ['venue-name-bsd-dropped', ", ['bsd', bsdVenue?.venue?.name]]);", "]);"],
  ['venue-city-bsd-dropped', ", ['bsd', bsdVenue?.venue?.city]]);", "]);"],
  ['venue-city-nhl-native-dropped', "['nhl_native', nat?.venue?.city], ", ""],
  ['venue-conflict-by-exact-string', "fold(venueInfo.fullName) !== fold(nat.venue.name)", "venueInfo.fullName !== nat.venue.name"],
  ['venue-conflict-nhl-dropped', "const nameConflict = present(venueInfo?.fullName)", "const nameConflict = false && present(venueInfo?.fullName)"],
  ['venue-conflict-bsd-dropped', "const bsdConflict = present(bsdName)", "const bsdConflict = false && present(bsdName)"],
  ['venue-bsd-reason-dropped', "...(bsdVenue && !bsdVenue.venue ? { bsd: bsdVenue.reason || 'unavailable' } : {})", ""],
  ['streams-nhl-native-dropped', "['slate', Array.isArray(g.streams) ? g.streams : null], ['nhl_native', nat?.streams]", "['slate', Array.isArray(g.streams) ? g.streams : null]"],
  ['broadcast-territory-dropped', "...(streamPick.source === 'nhl_native' ? { territory: NHL_NATIVE_TERRITORY } : {})", ""],
  ['linescores-pre-is-unavailable', "state: g.state === 'pre' ? 'not_applicable' : (linescoresAway", "state: g.state === 'pre' ? 'unavailable' : (linescoresAway"],
  ['linescores-nhl-native-dropped', "const linescoresAway = g.linescores?.away || nat?.linescores?.away || null;", "const linescoresAway = g.linescores?.away || null;"],
  ['leaders-nhl-native-dropped', "['espn_summary', extractLeaders(summaryResp)], ['nhl_native', nat?.leaders]", "['espn_summary', extractLeaders(summaryResp)]"],
  ['series-nhl-native-dropped', "\n    ['nhl_native', nat?.seasonSeriesSummary],\n", "\n"],
  ['asked-ignores-the-nhl-documents', "const asked = summaryAttempted || nat !== null;", "const asked = summaryAttempted;"],
  ['market-unattempted-reads-unavailable', "market: { state: pc ? 'ok' : (summaryAttempted ? 'unavailable' : 'not_attempted')", "market: { state: pc ? 'ok' : 'unavailable'"],
  ['injuries-unattempted-reads-unavailable', "injuries: { state: injuriesCount !== null ? 'ok' : (summaryAttempted ? 'unavailable' : 'not_attempted')", "injuries: { state: injuriesCount !== null ? 'ok' : 'unavailable'"],
  ['brief-unattempted-reads-unavailable', "brief: { state: brief ? 'ok' : (briefAttempted ? 'unavailable' : 'not_attempted')", "brief: { state: brief ? 'ok' : 'unavailable'"],
  ['identity-twin-is-not-ok', "['slate', 'archive_twin'].includes(ident.espn)", "['slate'].includes(ident.espn)"],
  ['identity-unattempted-reads-unavailable', "state: ident.espn === 'not_attempted' ? 'not_attempted' : 'unavailable'", "state: 'unavailable'"],
  ['identity-bsd-id-dropped', "bsd: ident.bsdEventId ?? null } },", "bsd: null } },"],
  ['sources-nhl-needs-both-documents', "nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable'", "nat.landingOk && nat.rightRailOk ? 'ok' : 'unavailable'"],
  ['sources-bsd-always-ok', "...(bsdVenue ? { bsd: bsdVenue.venue ? 'ok' : 'unavailable' } : {})", "...(bsdVenue ? { bsd: 'ok' } : {})"],
  ['espn-id-from-the-slate-not-the-identity', "espnEventId: ident.espnEventId,\n    // How the ESPN id", "espnEventId: g.espnEventId || null,\n    // How the ESPN id"],
  ['leaders-empty-is-null', "leaders: leadersPick.value ?? [],", "leaders: leadersPick.value ?? null,"],
  // identity.bsd of a sport key (compareBsdIdentity): the copy of the relay's table, and the rule that reads the archive row
  ['bsd-covered-key-dropped', "'seriea', 'bundesliga', 'ligue1',", "'seriea', 'bundesliga',"],
  ['bsd-uncovered-key-added', "'bundesliga', 'ligue1',\n]);", "'bundesliga', 'ligue1', 'facup',\n]);"],
  ['bsd-sport-not-lower-cased', "BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())", "BSD_COVERED_SPORTS.includes(String(sport))"],
  ['bsd-not-covered-reads-not-attempted', "if (!BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())) return { bsd: 'not_applicable', bsdEventId: null };", "if (!BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())) return { bsd: 'not_attempted', bsdEventId: null };"],
  ['bsd-archive-not-asked-is-ignored', "  if (!briefAttempted) return { bsd: 'not_attempted', bsdEventId: null };\n", ""],
  ['bsd-failed-read-is-ignored', "  if (!contextOk) return { bsd: 'lookup_failed', bsdEventId: null };\n", ""],
  ['bsd-id-may-be-any-word', "/^\\d+$/.test(id) ? { bsd: 'archive_stored'", "/^\\w+$/.test(id) ? { bsd: 'archive_stored'"],
  ['bsd-stored-id-not-served', "{ bsd: 'archive_stored', bsdEventId: id }", "{ bsd: 'archive_stored', bsdEventId: null }"],
]

// The same, the other way round: the RELAY's assembler moves and the lab's stays. A parity that could only see the lab change would be silent when the relay did, which is the case the
// daily drift sentinel exists for. Each of these edits a COPY of the relay's src/gio-v1.js (the relay checkout is never written) and the parity must go red.
export const RELAY_MUTATIONS = [
  ['relay-serves-a-new-key', "    schema: 'field.gio.v1',\n", "    schema: 'field.gio.v1',\n    extraKey: 1,\n"],
  ['relay-renames-a-group-state', "brief: { state: brief ? 'ok' : (briefAttempted", "brief: { state: brief ? 'okay' : (briefAttempted"],
  ['relay-ranks-the-slate-above-espn-for-a-venue', "[['espn_summary', venueInfo?.fullName], ['slate', g.venue], ['nhl_native', nat?.venue?.name]", "[['slate', g.venue], ['espn_summary', venueInfo?.fullName], ['nhl_native', nat?.venue?.name]"],
  ['relay-ranks-bsd-first-for-a-city', "const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]);", "const venueCity = firstPresent([['bsd', bsdVenue?.venue?.city], ['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city]]);"],
  ['relay-drops-the-venue-conflict', "...(nameConflict || bsdConflict ? { conflict: nameConflict || bsdConflict } : {}), ", ""],
  ['relay-reads-a-missing-injuries-list-as-zero', "if (!Array.isArray(summaryResp?.injuries)) return null;", "if (!Array.isArray(summaryResp?.injuries)) return { away: 0, home: 0 };"],
  // identity.bsd, decided by the route (the lab's bsdIdentityOf and BSD_COVERED_SPORTS must follow)
  ['relay-covers-every-sport-with-bsd', "const bsdApplicable = Number.isFinite(v2Leagues?.[sport]?.bsdLeagueId);", "const bsdApplicable = true;"],
  ['relay-reads-any-text-as-a-stored-bsd-id', "/^\\d+$/.test(String(contextRow?.bsd_event_id ?? ''))", "String(contextRow?.bsd_event_id ?? '') !== ''"],
  ['relay-reads-a-failed-archive-as-none', "if (!contextOk) bsdVia = 'lookup_failed';", "if (false) bsdVia = 'lookup_failed';"],
]

async function mutate(relayDir) {
  const relay = await loadRelay(relayDir)
  const cases = buildCases(relay)
  const original = readFileSync(join(HERE, 'gio-lib.mjs'), 'utf8')
  const dir = mkdtempSync(join(tmpdir(), 'gio-parity-mut-'))
  const results = []
  try {
    const labNow = await loadLabModule(join(HERE, 'gio-lib.mjs'))
    const clean = compareCases(cases, relay.assemble, labNow.assembleGio)
    assert.equal(clean.failures.length, 0, 'the unmutated lab assembler must already agree with the relay, or a red result below means nothing')
    const cleanBsd = await compareBsdIdentity(relay, labNow)
    assert.deepEqual([cleanBsd.failures.length, cleanBsd.unseen.length], [0, 0], 'the unmutated lab must already agree with the relay on identity.bsd, or a red result below means nothing')
    for (const [id, find, replace] of MUTATIONS) {
      const n = original.split(find).length - 1
      if (n !== 1) { results.push({ id, status: 'BROKEN', why: `the anchor occurs ${n} times, not once` }); continue }
      const text = original.replace(find, () => replace)
      if (text === original) { results.push({ id, status: 'BROKEN', why: 'the replacement changed nothing' }); continue }
      const file = join(dir, `${id}.mjs`)
      writeFileSync(file, text)
      let r
      let b
      try { const mod = await loadLabModule(file); r = compareCases(cases, relay.assemble, mod.assembleGio); b = await compareBsdIdentity(relay, mod) } catch (e) { results.push({ id, status: 'BROKEN', why: `the mutated module did not load: ${e.message}` }); continue }
      const red = r.failures.length > 0 || b.failures.length > 0
      results.push({ id, status: red ? 'CAUGHT' : 'NOT CAUGHT', why: !red ? 'every case and every identity.bsd comparison still agreed' : r.failures.length ? `${r.failures.length} of ${cases.length} cases differ, e.g. ${r.failures[0].name.slice(0, 70)}` : `${b.failures.length} of ${b.comparisons} identity.bsd comparisons differ, e.g. ${b.failures[0].name.slice(0, 70)}` })
    }
    // the relay's side: a scratch "checkout" that is a copy of src/ with one file edited and a link to the real outbox (the fixtures)
    const labMod = await loadLabModule(join(HERE, 'gio-lib.mjs'))
    const labAssemble = labMod.assembleGio
    const gioV1 = readFileSync(join(relay.root, 'src', 'gio-v1.js'), 'utf8')
    for (const [id, find, replace] of RELAY_MUTATIONS) {
      const n = gioV1.split(find).length - 1
      if (n !== 1) { results.push({ id, status: 'BROKEN', why: `the anchor occurs ${n} times in the relay's src/gio-v1.js, not once` }); continue }
      const root = join(dir, `relay-${id}`)
      mkdirSync(join(root, 'src'), { recursive: true })
      // every other file of src/ is a link to the real one (gio-bsd.js imports bsd-game-join.js, which imports more), so only gio-v1.js differs
      for (const f of readdirSync(join(relay.root, 'src'))) if (f !== 'gio-v1.js') symlinkSync(join(relay.root, 'src', f), join(root, 'src', f))
      writeFileSync(join(root, 'src', 'gio-v1.js'), gioV1.replace(find, () => replace))
      symlinkSync(join(relay.root, 'outbox'), join(root, 'outbox'))
      let r
      let b
      try { const moved = await loadRelay(root); r = compareCases(buildCases(moved), moved.assemble, labAssemble); b = await compareBsdIdentity(moved, labMod) } catch (e) { results.push({ id, status: 'BROKEN', why: `the mutated relay did not load: ${e.message}` }); continue }
      const red = r.failures.length > 0 || b.failures.length > 0
      results.push({ id, status: red ? 'CAUGHT' : 'NOT CAUGHT', why: !red ? 'every case and every identity.bsd comparison still agreed' : r.failures.length ? `${r.failures.length} cases differ, e.g. ${r.failures[0].name.slice(0, 70)}` : `${b.failures.length} of ${b.comparisons} identity.bsd comparisons differ, e.g. ${b.failures[0].name.slice(0, 70)}` })
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
  for (const r of results) console.log(`${r.status.padEnd(11)} ${r.id}: ${r.why}`)
  const total = MUTATIONS.length + RELAY_MUTATIONS.length
  const caught = results.filter(r => r.status === 'CAUGHT').length
  console.log(`check-gio-parity --mutate: ${caught} of ${total} mutations turned the parity red over ${cases.length} cases (${MUTATIONS.length} of scripts/gio-lib.mjs, ${RELAY_MUTATIONS.length} of a copy of the relay's src/gio-v1.js)`)
  process.exit(caught === total && results.length === total ? 0 : 1)
}

// ---- the self-test (the engine, no relay) -------------------------------------------------------------------------------------------------------------------------------

async function selfTest() {
  let rows = 0
  // A row that returns a promise is refused: a sync runner would count it passed without waiting for it (the relay's check-gio-v1 had that defect once). Async rows use arow.
  const fail = (name, e) => { console.error(`check-gio-parity self-test FAIL, row "${name}":\n${e.stack || e}`); process.exit(1) }
  const row = (name, fn) => { try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('a sync row returned a promise'); rows++ } catch (e) { fail(name, e) } }
  const arow = async (name, fn) => { try { await fn(); rows++ } catch (e) { fail(name, e) } }
  // The engine rows below compare made-up objects, which checkGio rightly refuses; the row that follows them turns the check on, with the lab's own assembler as both sides.
  const NOCHECK = { validate: false }
  row('flatten names a path for every leaf, an empty object and an array are leaves', () => {
    assert.deepEqual(flatten({ a: { b: 1, c: [1, 2], d: {} }, e: null }), { 'a.b': '1', 'a.c': '[1,2]', 'a.d': '{}', e: 'null' })
  })
  row('diffObjects: equal objects, a changed value, a key on one side only, and an undefined value is not a key (JSON carries it)', () => {
    assert.deepEqual(diffObjects({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 2 } }), [])
    assert.deepEqual(diffObjects({ a: 1 }, { a: 2 }), [{ path: 'a', relay: '1', lab: '2' }])
    assert.deepEqual(diffObjects({ a: 1, x: 1 }, { a: 1 }), [{ path: 'x', relay: '1', lab: undefined }])
    assert.deepEqual(diffObjects({ a: 1 }, { a: 1, y: { z: null } }), [{ path: 'y.z', relay: undefined, lab: 'null' }])
    assert.deepEqual(diffObjects({ a: 1, u: undefined }, { a: 1 }), [])
    assert.deepEqual(diffObjects({ a: null }, { a: 0 }), [{ path: 'a', relay: 'null', lab: '0' }], 'null is not 0')
  })
  row('contextRespOf: a row is `game` and resolved, no row is not resolved, a brief is one entry of gameBriefs', () => {
    assert.deepEqual(contextRespOf(null, null), { ok: true, resolved: false, game: null, archive: { gameBriefs: [] } })
    assert.deepEqual(contextRespOf({ id: 'X' }, { brief_text: 't' }), { ok: true, resolved: true, game: { id: 'X' }, archive: { gameBriefs: [{ brief_text: 't' }] } })
    assert.deepEqual(contextRespOf(null, { brief_text: 't' }).archive.gameBriefs, [{ brief_text: 't' }], 'a brief with no row (the route can find one)')
  })
  await arow('compareCases hands both producers\' objects to checkGio: a good pair passes, a producer that loses its groups is named, the other is not', async () => {
    const lab = await loadLab(join(HERE, 'gio-lib.mjs'))
    const cases = [{ name: 'g1', family: 'f', input: { slateGame: { id: 'espn:1', espnEventId: '1', sport: 'nba', league: 'NBA', state: 'pre', start: '2026-12-16T01:00:00Z', home: { name: 'Home', abbr: 'HOM' }, away: { name: 'Away', abbr: 'AWY' }, venue: null } } }]
    const good = compareCases(cases, i => lab(labInputOf(i)), lab)
    assert.deepEqual(good.failures, [], 'the lab\'s own output is accepted when both sides are the lab')
    const lost = compareCases(cases, i => { const o = lab(labInputOf(i)); delete o.provenance.groups; return o }, lab)
    assert.ok(lost.failures.some(f => f.error?.startsWith('checkGio rejected the object of the relay') && f.error.includes('provenance.groups')), 'the relay side is named, with the missing field')
    assert.ok(!lost.failures.some(f => f.error?.includes('the object of the lab')), 'the lab side, which was fine, is not')
    assert.ok(lost.failures.some(f => f.diffs), 'and the difference itself is still reported')
    const labLost = compareCases(cases, i => lab(labInputOf(i)), i => { const o = lab(i); delete o.provenance.groups; return o })
    assert.ok(labLost.failures.some(f => f.error?.startsWith('checkGio rejected the object of the lab') && f.error.includes('provenance.groups')), 'the lab side is checked too, and named')
    assert.ok(!labLost.failures.some(f => f.error?.includes('the object of the relay')), 'the relay side, which was fine, is not')
    const skipped = compareCases(cases, i => { const o = lab(labInputOf(i)); delete o.provenance.groups; return o }, lab, NOCHECK)
    assert.ok(!skipped.failures.some(f => f.error), 'validate: false skips the check (it is for the engine rows only)')
  })
  row('labInputOf passes every field the relay takes, explicitly', () => {
    const inp = { slateGame: { id: 'g' }, contextRow: { id: 'X' }, summaryResp: { a: 1 }, nativeNhl: { n: 1 }, identity: { espn: 'slate' }, bsdVenue: { venue: null, reason: 'r' }, summaryAttempted: false, briefAttempted: true, contextOk: false, slateOk: false, summaryOk: false }
    const out = labInputOf(inp)
    assert.deepEqual(Object.keys(out).sort(), ['assembledAt', 'briefAttempted', 'bsdVenue', 'contextOk', 'contextResp', 'identity', 'nativeNhl', 'slateGame', 'slateOk', 'summaryAttempted', 'summaryOk', 'summaryResp'])
    assert.equal(out.summaryAttempted, false); assert.equal(out.briefAttempted, true); assert.equal(out.contextOk, false); assert.equal(out.slateOk, false); assert.equal(out.summaryOk, false)
    assert.deepEqual(out.bsdVenue, { venue: null, reason: 'r' })
    const dflt = labInputOf({ slateGame: { id: 'g' }, summaryResp: {} })
    assert.deepEqual([dflt.summaryOk, dflt.summaryAttempted, dflt.briefAttempted, dflt.slateOk, dflt.contextOk], [true, true, false, true, true], 'the relay\'s own defaults, written out')
  })
  row('compareCases: agreeing assemblers give no failure; a differing one is named with the path; an assembler that throws is a failure, not a pass', () => {
    const cases = [{ name: 'c1', family: 'f', input: { slateGame: { id: 'g' } } }, { name: 'c2', family: 'f', input: { slateGame: { id: 'h' } } }]
    const same = compareCases(cases, i => ({ id: i.slateGame.id }), i => ({ id: i.slateGame.id }), NOCHECK)
    assert.deepEqual(same.failures, []); assert.equal(same.outputs.length, 2)
    const diff = compareCases(cases, i => ({ id: i.slateGame.id }), i => ({ id: i.slateGame.id === 'h' ? 'X' : 'g' }), NOCHECK)
    assert.equal(diff.failures.length, 1); assert.equal(diff.failures[0].name, 'c2'); assert.equal(diff.failures[0].diffs[0].path, 'id')
    const boom = compareCases(cases, i => ({ id: 1 }), () => { throw new Error('nope') }, NOCHECK)
    assert.equal(boom.failures.length, 2); assert.match(boom.failures[0].error, /the lab's assembler threw: nope/)
    const boomR = compareCases(cases, () => { throw new Error('rel') }, () => ({}), NOCHECK)
    assert.match(boomR.failures[0].error, /the relay's assembler threw: rel/)
    assert.equal(compareCases(cases, i => ({ a: AT === i.assembledAt }), i => ({ a: AT === i.assembledAt }), NOCHECK).failures.length, 0, 'both are given the same fixed assembledAt')
  })
  row('the floors: an empty set misses all of them, one output meets only what it holds', () => {
    assert.equal(unmetFloors([]).length, FLOORS.length)
    const one = { name: 'x', family: 'f', relay: { identity: { espn: 'slate', bsd: 'none' }, provenance: { sources: { slate: 'ok' }, groups: { venue: { state: 'ok', source: 'bsd' } } } } }
    const unmet = unmetFloors([one])
    assert.equal(unmet.includes('identity.espn slate'), false); assert.equal(unmet.includes('identity.bsd none'), false); assert.equal(unmet.includes('a venue name from bsd'), false)
    assert.equal(unmet.includes('identity.espn archive_twin'), true); assert.equal(unmet.includes('a group in state unavailable'), true)
    assert.equal(unmet.includes('no sources.nhl key for a game the NHL adapter was not asked about'), false)
  })
  row('summarize: a difference is FAIL and names the case and the path; a missed floor is FAIL with passing cases; all met is PASS with its denominator', () => {
    const cases = [{ family: 'f', name: 'c1' }]
    const red = summarize({ failures: [{ name: 'c1', diffs: [{ path: 'venue.name', relay: '"A"', lab: 'null' }] }], outputs: [] }, cases, 'x')
    assert.equal(red.failed, true); assert.ok(red.lines.some(l => l.includes('FAIL c1')) && red.lines.some(l => l.includes('venue.name: relay="A" lab=null')))
    const vacuous = summarize({ failures: [], outputs: [] }, cases, 'x')
    assert.equal(vacuous.failed, true, 'no case reached any floor: not a pass'); assert.ok(vacuous.lines.some(l => l.startsWith('FLOOR not met')))
    assert.ok(vacuous.lines[0].includes('compared 1 cases (f 1)') && vacuous.lines[0].includes(`0 of ${FLOORS.length} coverage floors met`))
  })
  row('MUTATIONS and RELAY_MUTATIONS: ids are unique across both, and no mutation replaces text with itself', () => {
    const all = [...MUTATIONS, ...RELAY_MUTATIONS]
    assert.equal(new Set(all.map(m => m[0])).size, all.length)
    for (const [id, find, replace] of all) assert.notEqual(find, replace, id)
  })
  await arow('loadRelay refuses a directory that is not the relay, naming the file and the flag', async () => {
    await assert.rejects(loadRelay(join(tmpdir(), 'no-such-relay-checkout')), e => e.message.includes('gio-v1.js') && e.message.includes('--relay-src'))
  })
  row('leaguesOf: reads the object literal of V2_LEAGUES out of the relay\'s source, and refuses a source it cannot read (no table, a table with no end, a table that is not a plain literal, an empty table)', () => {
    const src = "const A = 1;\nconst V2_LEAGUES = {\n  // a comment\n  'epl': { sport: 'soccer', bsdLeagueId: 1 },\n  'nba': { sport: 'nba' },\n};\nconst B = 2;\n"
    assert.deepEqual(leaguesOf(src), { epl: { sport: 'soccer', bsdLeagueId: 1 }, nba: { sport: 'nba' } })
    assert.throws(() => leaguesOf('const X = {};'), /no `const V2_LEAGUES/)
    assert.throws(() => leaguesOf("const V2_LEAGUES = {\n  'a': { x: 1 }\n"), /no closing/)
    assert.throws(() => leaguesOf("const V2_LEAGUES = {\n  'a': { sport: NOT_DEFINED_ANYWHERE },\n};\n"), /not a plain object literal/)
    assert.throws(() => leaguesOf('const V2_LEAGUES = {\n};\n'), /empty/)
  })
  await arow('compareBsdIdentity: agreeing sides see all five states; a key one side lacks, a differing answer, a route that throws, and a table with no covered key are each reported', async () => {
    const lab = await loadLabModule(join(HERE, 'gio-lib.mjs'))
    const covered = [...lab.BSD_COVERED_SPORTS]
    const leagues = Object.fromEntries([...covered.map((k, i) => [k, { sport: 'soccer', bsdLeagueId: i + 1 }]), ['nba', { sport: 'nba' }], ['pga', { sport: 'golf' }]])
    // A stand-in for the relay's route that follows the rule written out, so this row needs no relay. It reads the archive through the same stub the real comparison builds.
    const rule = (ok, row, asked) => (!asked ? { bsd: 'not_attempted', bsdEventId: null } : !ok ? { bsd: 'lookup_failed', bsdEventId: null } : /^\d+$/.test(String(row?.bsd_event_id ?? '')) ? { bsd: 'archive_stored', bsdEventId: String(row.bsd_event_id) } : { bsd: 'none', bsdEventId: null })
    const route = ({ coveredKeys = covered, tweak = () => null, boom = false } = {}) => async ({ url, env }) => {
      if (boom) throw new Error('route down')
      const sport = url.searchParams.get('sport').toLowerCase()
      let row = null
      let ok = true
      if (env.ARCHIVE_DB) { try { row = await env.ARCHIVE_DB.prepare('SELECT 1 FROM regular_season_games').bind('1').first() } catch { ok = false } }
      let id = coveredKeys.includes(sport) ? rule(ok, row, Boolean(env.ARCHIVE_DB)) : { bsd: 'not_applicable', bsdEventId: null }
      id = tweak(sport, id) ?? id
      return { status: 200, json: async () => ({ identity: { bsd: id.bsd, providerIds: { bsd: id.bsdEventId } } }) }
    }
    const good = await compareBsdIdentity({ route: route(), leagues }, lab)
    assert.deepEqual(good.failures, []); assert.deepEqual(good.unseen, []); assert.equal(good.comparisons, Object.keys(leagues).length * BSD_SCENARIOS.length); assert.equal(good.covered, covered.length)
    const relayHasMore = await compareBsdIdentity({ route: route({ coveredKeys: [...covered, 'pga'] }), leagues: { ...leagues, pga: { sport: 'golf', bsdLeagueId: 99 } } }, lab)
    assert.ok(relayHasMore.failures.some(f => f.name === 'the sport keys BSD covers' && f.error.includes('pga') && f.error.includes('does not list')), 'a key the relay covers and the lab does not list is named')
    assert.ok(relayHasMore.failures.some(f => f.name.startsWith('pga: ')), 'and so is the per-key difference')
    const labHasMore = await compareBsdIdentity({ route: route(), leagues }, { ...lab, BSD_COVERED_SPORTS: [...covered, 'pga'] })
    assert.ok(labHasMore.failures.some(f => f.name === 'the sport keys BSD covers' && f.error.includes('lab lists pga')), 'a key the lab lists and the relay does not cover is named')
    const labLacks = await compareBsdIdentity({ route: route(), leagues }, { ...lab, BSD_COVERED_SPORTS: covered.slice(1) })
    assert.ok(labLacks.failures.some(f => f.error.includes(covered[0])), 'a key the lab dropped is named')
    const differs = await compareBsdIdentity({ route: route({ tweak: (sport, id) => (sport === 'mls' && id.bsd === 'none' ? { bsd: 'archive_stored', bsdEventId: '1' } : null) }), leagues }, lab)
    assert.ok(differs.failures.length > 0 && differs.failures.every(f => f.name.startsWith('mls: ')), 'only the key whose answer differs is named'); assert.match(differs.failures[0].error, /relay archive_stored \(id 1\), lab none \(id none\)/)
    const idOnly = await compareBsdIdentity({ route: route({ tweak: (sport, id) => (sport === 'epl' && id.bsd === 'archive_stored' ? { ...id, bsdEventId: '999' } : null) }), leagues }, lab)
    assert.ok(idOnly.failures.length > 0 && idOnly.failures.every(f => f.name.startsWith('epl: ')), 'the same state with a different BSD id is a difference'); assert.match(idOnly.failures[0].error, /relay archive_stored \(id 999\), lab archive_stored \(id 642951\)/)
    const notFound = await compareBsdIdentity({ route: async () => ({ status: 404, json: async () => ({ error: 'game not found on slate' }) }), leagues: { epl: leagues.epl } }, lab)
    assert.equal(notFound.failures.filter(f => f.error.includes('the route answered 404: game not found on slate')).length, notFound.comparisons, 'every comparison of a route that does not answer 200 fails, none passes')
    const boom = await compareBsdIdentity({ route: route({ boom: true }), leagues }, lab)
    assert.equal(boom.failures.length, boom.comparisons, 'a route that throws fails every comparison, it does not pass them'); assert.match(boom.failures[0].error, /the relay's route threw: route down/)
    const noneCovered = await compareBsdIdentity({ route: route({ coveredKeys: [] }), leagues: { nba: { sport: 'nba' } } }, { ...lab, BSD_COVERED_SPORTS: [] })
    assert.deepEqual(noneCovered.failures, []); assert.deepEqual(noneCovered.unseen, ['archive_stored', 'none', 'lookup_failed', 'not_attempted'], 'a table with no covered key proves four of the five states nothing')
    const noRoute = await compareBsdIdentity({ leagues }, lab); assert.match(noRoute.failures[0].error, /handleV2GioRoute/)
    const noLab = await compareBsdIdentity({ route: route(), leagues }, {}); assert.match(noLab.failures[0].error, /bsdIdentityOf/)
  })
  row('summarize with identity.bsd: a differing comparison or an unseen state is FAIL and named, a clean one is PASS with its denominator, and the call without it is unchanged', () => {
    const base = { failures: [], outputs: [] }
    const bsdGood = { comparisons: 248, sports: 31, covered: 14, scenarios: 8, failures: [], unseen: [] }
    const bsdRed = { ...bsdGood, failures: [{ name: 'mls: the row has no BSD id', error: 'relay none (id none), lab archive_stored (id 1)' }] }
    const bsdUnseen = { ...bsdGood, unseen: ['lookup_failed'] }
    const cases = [{ family: 'f', name: 'c1' }]
    const noFloors = []
    const good = summarize(base, cases, 'x', bsdGood, noFloors)
    assert.equal(good.failed, false, 'with no case floors to miss, a clean identity.bsd part is a PASS'); assert.ok(good.lines.at(-1).startsWith('check-gio-parity PASS') && good.lines.at(-1).includes('identity.bsd agreed on 248 of 248 comparisons'), good.lines.at(-1))
    const red = summarize(base, cases, 'x', bsdRed, noFloors)
    assert.equal(red.failed, true, 'a differing identity.bsd comparison alone fails the run'); assert.ok(red.lines.some(l => l.startsWith('FAIL identity.bsd mls: the row has no BSD id: relay none')), red.lines.join('\n')); assert.ok(red.lines.at(-1).includes('1 identity.bsd comparison(s) differ'))
    const unseen = summarize(base, cases, 'x', bsdUnseen, noFloors)
    assert.equal(unseen.failed, true, 'an identity.bsd state nothing produced alone fails the run'); assert.ok(unseen.lines.some(l => l === 'FLOOR not met: no identity.bsd comparison produced lookup_failed'))
    assert.ok(good.lines[0].includes('0 of 0 coverage floors met'), 'the floors it was given are the floors it reports')
    assert.ok(red.lines.some(l => l.includes('248 comparisons of the relay\'s own handleV2GioRoute') && l.includes('31 sport keys (14 covered by BSD)') && l.includes('5 of 5 identity.bsd states seen')))
    assert.equal(summarize(base, cases, 'x').lines.some(l => l.startsWith('check-gio-parity: identity.bsd:') || l.startsWith('FAIL identity.bsd')), false, 'no identity.bsd comparison line when none is given')
  })
  console.log(`check-gio-parity self-test PASS (${rows} rows: the diff, the input mapping, the comparison, the floors, the verdict, the mutation table, the relay's table of sports, the identity.bsd comparison)`)
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
  if (args.includes('--self-test')) await selfTest()
  else {
    const candidates = [opt('--relay-src'), process.env.RELAY_SRC, join(HERE, '..', '..', 'field-relay-nba'), join(HERE, '..', '.relay-src')].filter(Boolean)
    const dir = candidates.find(d => existsSync(join(d, 'src', 'gio-v1.js')))
    if (!dir) {
      console.error(`check-gio-parity: no checkout of field-relay-nba found (looked in: ${candidates.join(', ')}). A parity that cannot read the relay is NOT a pass: pass --relay-src <dir>.`)
      process.exit(2)
    }
    if (args.includes('--mutate')) await mutate(dir)
    else {
      const relay = await loadRelay(dir)
      const cases = buildCases(relay)
      const labFile = opt('--lab') ?? join(HERE, 'gio-lib.mjs')
      const labMod = await loadLabModule(labFile)
      const result = compareCases(cases, relay.assemble, labMod.assembleGio)
      const v = summarize(result, cases, `relay ${relay.root}, lab ${resolve(labFile)}`, await compareBsdIdentity(relay, labMod))
      for (const l of v.lines) (v.failed ? console.error : console.log)(l)
      process.exit(v.failed ? 1 : 0)
    }
  }
}
