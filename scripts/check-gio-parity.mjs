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
import { createHash } from 'node:crypto'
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
    bsdVenue: inp.bsdVenue ?? null, bsdLineups: inp.bsdLineups ?? null, bsdIncidents: inp.bsdIncidents ?? null, sportFamily: inp.sportFamily ?? null, roof: inp.roof ?? null, board: inp.board ?? null,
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
const GROUPS = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief', 'scoreboard', 'team', 'probables', 'status', 'situation', 'scoring']
const sidesOfGio = o => [o.competitors?.away, o.competitors?.home]
export const FLOORS = [
  ...['ok', 'empty', 'unavailable', 'not_applicable', 'not_attempted'].map(s => ({ what: `a group in state ${s}`, seen: o => GROUPS.some(g => o.provenance?.groups?.[g]?.state === s) })),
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
  { what: 'period scores from espn_scoreboard', seen: o => o.provenance?.groups?.linescores?.source === 'espn_scoreboard' },
  { what: 'period scores from nhl_native', seen: o => o.provenance?.groups?.linescores?.source === 'nhl_native' },
  { what: 'leaders from nhl_native', seen: o => o.provenance?.groups?.leaders?.source === 'nhl_native' },
  { what: 'leaders from espn_summary', seen: o => o.provenance?.groups?.leaders?.source === 'espn_summary' },
  { what: 'more than six leader categories', seen: o => o.leaders?.length > 6 },
  { what: 'team figures on both sides', seen: o => o.competitors?.away?.statistics?.length > 0 && o.competitors?.home?.statistics?.length > 0 },
  { what: 'team figures not applicable before the start', seen: o => o.provenance?.groups?.statistics?.state === 'not_applicable' },
  { what: 'baseball figures served with their group, basic and advanced', seen: o => o.competitors?.away?.statistics?.some(e => e.group && e.advanced) && o.competitors.away.statistics.some(e => e.group && !e.advanced) },
  { what: 'a grouped box score with none of the baseball figures, and said so', seen: o => o.provenance?.groups?.statistics?.reason === 'grouped_figures_not_served' },
  { what: 'a series from nhl_native', seen: o => o.provenance?.groups?.series?.source === 'nhl_native' },
  { what: 'a series from espn_summary', seen: o => o.provenance?.groups?.series?.source === 'espn_summary' },
  { what: 'a stored brief', seen: o => o.provenance?.groups?.brief?.state === 'ok' },
  { what: 'injuries from bsd (a named list, per-side counts)', seen: o => o.provenance?.groups?.injuries?.source === 'bsd' && o.context?.unavailablePlayers != null },
  { what: 'injuries from bsd while ESPN also sent a count (BSD ranks first)', seen: o => o.provenance?.groups?.injuries?.source === 'bsd' && o.provenance?.sources?.summary === 'ok' && o.context?.injuriesCount != null },
  { what: 'injuries from espn_summary beside the reason BSD gave nothing', seen: o => o.provenance?.groups?.injuries?.source === 'espn_summary' && typeof o.provenance.groups.injuries.bsd === 'string' },
  { what: 'injuries unavailable beside the reason BSD gave nothing (counts null, never 0)', seen: o => o.provenance?.groups?.injuries?.state === 'unavailable' && typeof o.provenance.groups.injuries.bsd === 'string' && o.context?.injuriesCount === null },
  ...['lineups_unavailable', 'event_mismatch', 'no_unavailable_players', 'no_entries'].map(v => ({ what: `the injuries group naming ${v}`, seen: o => o.provenance?.groups?.injuries?.bsd === v })),
  { what: 'suspensions served for a side', seen: o => (o.context?.suspensionsCount?.away ?? 0) + (o.context?.suspensionsCount?.home ?? 0) > 0 },
  { what: 'a side with nobody listed reading 0 and [] beside a side with a player', seen: o => ['away', 'home'].some(k => o.context?.unavailablePlayers?.[k]?.length === 0 && o.context.injuriesCount?.[k] === 0 && o.context.suspensionsCount?.[k] === 0) },
  { what: 'an unavailable player named with BSD\'s free-text reason', seen: o => ['away', 'home'].some(k => (o.context?.unavailablePlayers?.[k] ?? []).some(p => typeof p.reason === 'string' && p.reason !== '')) },
  { what: 'an unavailable player named with no reason (null, never an empty text)', seen: o => ['away', 'home'].some(k => (o.context?.unavailablePlayers?.[k] ?? []).some(p => p.reason === null)) },
  ...['predicted', 'confirmed', 'status-absent', 'status-unrecognised:partial'].map(v => ({ what: `the injuries group carrying lineupStatus ${v}`, seen: o => o.provenance?.groups?.injuries?.lineupStatus === v })),
  { what: 'beta true beside a lineup state', seen: o => o.provenance?.groups?.injuries?.beta === true },
  { what: 'beta false beside a lineup state', seen: o => o.provenance?.groups?.injuries?.beta === false },
  { what: 'an entry counted in neither count (uncounted on the injuries group)', seen: o => o.provenance?.groups?.injuries?.uncounted > 0 },
  { what: 'an entry dropped for want of a name (dropped on the injuries group)', seen: o => o.provenance?.groups?.injuries?.dropped > 0 },
  { what: 'sources.bsd ok on the lineups alone (no venue value from bsd)', seen: o => o.provenance?.sources?.bsd === 'ok' && o.provenance?.groups?.venue?.source !== 'bsd' && o.provenance?.groups?.venue?.citySource !== 'bsd' && o.context?.unavailablePlayers != null },
  { what: 'venue.indoor true (a basketball venue whose surface is not grass)', seen: o => o.sport === 'nba' && o.venue?.indoor === true },
  { what: 'venue.indoor false (a basketball venue whose surface is grass)', seen: o => o.sport === 'nba' && o.venue?.indoor === false },
  { what: 'venue.indoor true for a hockey venue from the scoreboard roof flag', seen: o => o.sport === 'nhl' && o.venue?.indoor === true && o.provenance?.sources?.scoreboard === 'ok' },
  { what: 'venue.indoor false for a hockey venue whose summary says grass false (the roof flag, not the surface)', seen: o => o.sport === 'nhl' && o.venue?.indoor === false && o.provenance?.sources?.scoreboard === 'ok' },
  { what: 'venue.indoor null for a hockey venue the scoreboard did not answer (sources.scoreboard unavailable)', seen: o => o.sport === 'nhl' && o.venue?.indoor === null && o.provenance?.sources?.scoreboard === 'unavailable' },
  { what: 'venue.indoor null for a hockey venue whose roof was never asked (no sources.scoreboard)', seen: o => o.sport === 'nhl' && o.venue?.indoor === null && o.provenance?.sources?.summary === 'ok' && !('scoreboard' in o.provenance.sources) },
  { what: 'venue.indoor null for a soccer venue (no family) whose summary carries a grass flag', seen: o => o.sport === 'epl' && o.venue?.indoor === null && o.provenance?.groups?.venue?.source === 'espn_summary' },
  { what: 'venue.indoor null for a football venue whose summary carries a grass flag', seen: o => o.sport === 'cfb' && o.venue?.indoor === null && o.provenance?.groups?.venue?.source === 'espn_summary' },
  // the scoreboard facts (step 2a, 2026-12-23)
  { what: 'a competitor with a rank', seen: o => sidesOfGio(o).some(c => c?.rank > 0) },
  { what: 'a competitor with a conference record', seen: o => sidesOfGio(o).some(c => c?.records?.conference) },
  { what: 'a probable with its figures', seen: o => sidesOfGio(o).some(c => c?.probable?.wins && c.probable.era) },
  { what: 'a probable on one side only', seen: o => sidesOfGio(o).filter(c => c?.probable).length === 1 },
  { what: 'a probable with no figures', seen: o => sidesOfGio(o).some(c => c?.probable && c.probable.wins === null) },
  { what: 'a side with records and no short name', seen: o => sidesOfGio(o).some(c => c?.records && c.shortName === null) },
  { what: 'a round', seen: o => Boolean(o.context?.round) },
  { what: 'a note', seen: o => Boolean(o.context?.note) },
  { what: 'the scoreboard read and carrying no team fact', seen: o => o.provenance?.groups?.scoreboard?.state === 'ok' && o.provenance.groups.team.state === 'unavailable' },
  { what: 'the scoreboard asked and not read', seen: o => o.provenance?.groups?.scoreboard?.state === 'unavailable' },
  { what: 'the scoreboard not asked', seen: o => o.provenance?.groups?.scoreboard?.state === 'not_attempted' },
  // the live facts (step 2b, 2026-12-23)
  { what: 'a status with its words', seen: o => Boolean(o.status?.detail) },
  { what: 'a football situation', seen: o => Boolean(o.situation && 'down' in o.situation) },
  { what: 'a baseball situation', seen: o => Boolean(o.situation && 'outs' in o.situation) },
  { what: 'a situation with the last play only', seen: o => Boolean(o.situation && Object.keys(o.situation).join() === 'lastPlay') },
  { what: 'a goal', seen: o => o.scoring?.goals?.length > 0 },
  { what: 'a red card', seen: o => o.scoring?.redCards?.length > 0 },
  { what: 'goals and red cards asked and none', seen: o => o.provenance?.groups?.scoring?.state === 'empty' },
  { what: 'goals before kickoff as not applicable', seen: o => o.provenance?.groups?.scoring?.state === 'not_applicable' },
  { what: 'a scoreboard series', seen: o => Boolean(o.scoreboard?.series) },
  { what: 'scoreboard odds', seen: o => Boolean(o.scoreboard?.odds) },
  { what: 'a scoreboard roof flag', seen: o => typeof o.scoreboard?.indoor === 'boolean' },
  { what: 'a scoreboard broadcast', seen: o => Boolean(o.scoreboard?.broadcast) },
  { what: 'a season leader on a side', seen: o => sidesOfGio(o).some(c => c?.teamLeaders?.[0]?.window === 'season') },
  { what: 'a game leader on a side', seen: o => sidesOfGio(o).some(c => c?.teamLeaders?.[0]?.window === 'game') },
  // fetch times (2026-12-25)
  { what: 'a scoreboard group with its fetch time', seen: o => Boolean(o.provenance?.groups?.scoreboard?.fetchedAt) },
  { what: 'BSD goals with their fetch time', seen: o => o.provenance?.groups?.scoring?.source === 'bsd' && Boolean(o.provenance.groups.scoring.fetchedAt) },
  { what: 'a goalless scoreboard answer with its fetch time', seen: o => o.provenance?.groups?.scoring?.state === 'empty' && o.provenance.groups.scoring.source === 'espn_scoreboard' && Boolean(o.provenance.groups.scoring.fetchedAt) },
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
    root, assemble: v1.assembleGioV1, boardOfRead: v1.boardOfRead, route: v1.handleV2GioRoute, leagues: leaguesOf(readFileSync(join(src, 'index.js'), 'utf8')), fold: ident.fold, resolveNhlTwins: ident.resolveNhlTwins, extractNhlNative: nhl.extractNhlNative, extractBsdScoring: bsd.extractBsdScoring, extractBsdVenue: bsd.extractBsdVenue, extractBsdUnavailable: bsd.extractBsdUnavailable, sportFamilyOf: v1.sportFamilyOf, INDOOR_SURFACE_FAMILIES: v1.INDOOR_SURFACE_FAMILIES, INDOOR_ROOF_FAMILIES: v1.INDOOR_ROOF_FAMILIES,
    fixtures: {
      nhlNative: fx('fixture-nhl-gio-native-20261215T181654Z.json'), espnNhl: fx('fixture-espn-nhl-summary-20261215T181945Z.json'), archiveNhl: fx('fixture-archive-nhl-rows-2026-12-14-15.json'),
      gameLine: JSON.parse(readFileSync(join(root, 'scripts', 'fixtures', 'game-line-variants-golden.json'), 'utf8')).cases,
      leadersUncapped: JSON.parse(readFileSync(join(root, 'scripts', 'fixtures', 'gio-leaders-uncapped.json'), 'utf8')).cases,
      teamStatistics: JSON.parse(readFileSync(join(root, 'scripts', 'fixtures', 'gio-team-statistics.json'), 'utf8')).cases,
      bsd: fx('fixture-bsd-gio-20261215T221456Z.json'), bsdLineups: fx('fixture-bsd-lineups-captures-2026-10-11.json'), bsdIncidents: fx('fixture-bsd-incidents-captures-2026-12-25.json'), shootout: fx('fixture-espn-shootout-2026-12-25.json'), archiveSoccer: fx('fixture-archive-soccer-rows-2026-12-13-15.json'),
    },
  }
}

const team = t => ({ name: `${t.placeName.default} ${t.commonName.default}`, abbr: t.abbrev, score: t.score ?? null })

export function buildCases(relay) {
  const { fixtures: F } = relay
  // The relay's copy of the two lineups captures is the laboratory's own files: same bytes, by the hashes the relay's fixture records and the hashes of data/lineups-*.json here.
  for (const k of ['confirmed', 'predicted']) {
    const mine = createHash('sha256').update(readFileSync(join(HERE, '..', 'data', `lineups-${k}.json`))).digest('hex')
    const theirs = F.bsdLineups?.source?.files?.[k]?.sha256
    assert.equal(theirs, mine, `the relay's lineups ${k} capture (${theirs}) is not the laboratory's data/lineups-${k}.json (${mine})`)
  }
  const cases = []
  // `sportFamily` is what the relay's route would pass for the game's league: the relay's own `sportFamilyOf` over the relay's own V2_LEAGUES entry, so both assemblers get the SAME family and the
  // lab's key table (`indoorFamilyOfSport`) is not what feeds them: that table is held separately, over every key, by compareIndoorFamilies.
  const add = (family, name, input) => cases.push({ family, name: `${family}: ${name}`, input: { ...input, sportFamily: input.sportFamily ?? relay.sportFamilyOf?.(relay.leagues?.[input.slateGame?.sport]) ?? null } })

  // Summaries that list more than six leader categories (2026-12-24): a cap on either side shows as a difference here.
  for (const c of F.leadersUncapped) {
    const sport = c.label.startsWith('nfl') ? 'nfl' : 'epl'
    add(sport === 'nfl' ? 'football' : 'soccer', `${c.label}, event ${c.event}, more than six leader categories`, {
      slateGame: { id: c.event, sport, state: c.state === 'pre' ? 'pre' : 'final', home: { name: c.summary.leaders[0].team.abbreviation, abbr: c.summary.leaders[0].team.abbreviation, score: null }, away: { name: c.summary.leaders[1].team.abbreviation, abbr: c.summary.leaders[1].team.abbreviation, score: null } }, contextRow: null, briefRow: null, summaryResp: c.summary, summaryOk: true,
      identity: { espn: 'slate', espnEventId: c.event, nhleGameId: null, bsd: 'not_applicable', bsdEventId: null }, summaryAttempted: true, briefAttempted: false,
    })
  }

  // Box scores (step 6, 2026-12-24): each captured one, plus one with a value emptied, under the slate states the two sides gate on.
  for (const c of F.teamStatistics) {
    const family = c.league.split('/')[0]
    const emptied = structuredClone(c.summary)
    if (emptied.boxscore.teams[0]?.statistics?.[0]) emptied.boxscore.teams[0].statistics[0].displayValue = ''
    // A grouped box score is also run with its groups renamed: none of baseball's figures, so none is served and the group says so.
    const renamed = structuredClone(c.summary)
    for (const t of renamed.boxscore.teams) for (const g of t.statistics) if (Array.isArray(g.stats)) g.name = `other-${g.name}`
    const variants = [['as sent', c.summary], ['one value emptied', emptied], ...(c.league === 'baseball/mlb' ? [['groups renamed', renamed]] : [])]
    for (const [variant, summaryResp] of variants) {
      for (const state of ['pre', 'in', 'final']) {
        add(family === 'basketball' ? 'nba' : family === 'soccer' ? 'soccer' : 'football', `${c.label}, event ${c.event}, box score ${variant}, slate ${state}`, {
          slateGame: { id: c.event, sport: c.league.split('/')[1], state, home: { name: 'Home', abbr: 'HOM', score: null }, away: { name: 'Away', abbr: 'AWY', score: null } }, contextRow: null, briefRow: null,
          summaryResp, summaryOk: true, identity: { espn: 'slate', espnEventId: c.event, nhleGameId: null, bsd: 'not_applicable', bsdEventId: null }, summaryAttempted: true, briefAttempted: false,
        })
      }
    }
  }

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

    // WHO IS UNAVAILABLE (2026-12-16). BSD's lineups document of a soccer game, through the relay's own extractor, over the two REAL captures of 2026-10-11 (the relay's copy of them is checked below to be
    // the laboratory's data/lineups-*.json byte for byte) re-addressed to this game's BSD id (a body about another game is refused as event_mismatch, so the id is the one field changed). The
    // ESPN injury lists, the odd entries and the missing keys below are SIMULATED: the captures hold neither. One game carries them all, so the cases do not multiply by eight.
    if (b === F.bsd.games[0]) {
      const id = String(b.bsdEventId)
      const as = (body, over = {}) => ({ ...body, event_id: Number(id), ...over })
      const lu = body => relay.extractBsdUnavailable({ body, bsdEventId: id })
      const withKey = (body, key, value) => { const o = JSON.parse(JSON.stringify(body)); if (value === undefined) delete o[key]; else o[key] = value; return o }
      const CONF = as(F.bsdLineups.confirmed), PRED = as(F.bsdLineups.predicted)
      const ctx2 = { ...r, away_team_id: '2', home_team_id: '17' }
      const espnInj = { ...standIn, injuries: [{ team: { id: '2' }, injuries: [{}, {}, {}] }, { team: { id: '17' }, injuries: [{}] }] }
      const base = { slateGame: slate, contextRow: r, briefRow: null, summaryResp: standIn, summaryOk: true, identity: ident(), summaryAttempted: true, briefAttempted: true, bsdVenue: null }
      const unav = (what, over) => add('soccer', `${tag}, who is unavailable: ${what}`, { ...base, ...over })
      unav('the lineup confirmed (every entry named, reasons as BSD wrote them)', { bsdLineups: lu(CONF) })
      unav('the lineup predicted', { bsdLineups: lu(PRED) })
      unav('BSD ranks first: its count is served beside ESPN\'s 3 and 1 (SIMULATED ESPN injuries)', { contextRow: ctx2, summaryResp: espnInj, bsdLineups: lu(CONF) })
      unav('the lineups did not answer and ESPN\'s count stands in (SIMULATED ESPN injuries)', { contextRow: ctx2, summaryResp: espnInj, bsdLineups: lu(null) })
      unav('the lineups did not answer and nothing else asked: null, never 0', { summaryResp: null, summaryOk: false, bsdLineups: lu(null) })
      unav('the body is about another game', { contextRow: ctx2, summaryResp: espnInj, bsdLineups: lu(as(CONF, { event_id: Number(id) + 1 })) })
      unav('both lists empty (BSD does not say none from not reported), ESPN\'s count stands in', { contextRow: ctx2, summaryResp: espnInj, bsdLineups: lu(withKey(CONF, 'unavailable_players', { home: [], away: [] })) })
      unav('no unavailable_players key at all', { summaryResp: null, summaryOk: false, bsdLineups: lu(withKey(CONF, 'unavailable_players', undefined)) })
      unav('odd entries (SIMULATED): a status that is neither word is listed and counted in neither, a short name stands in for a missing name, a blank reason is null, nameless entries are dropped', {
        bsdLineups: lu(withKey(CONF, 'unavailable_players', { away: [{ id: 1, name: 'Odd One', short_name: 'O. One', status: 'doubtful', reason: 'Illness' }, { id: 2, name: null, short_name: 'S. Name', status: 'injured', reason: '  ' }, { id: 3, name: '', short_name: '', status: 'injured', reason: 'x' }, 'not an object'], home: [{ id: 4, name: 'Home One', short_name: 'H. One', status: 'suspended', reason: 'Red card' }] })),
      })
      unav('the lineup state is absent from the body', { bsdLineups: lu(withKey(CONF, 'lineup_status', undefined)) })
      unav('the lineup state is a word nobody documented', { bsdLineups: lu(withKey(PRED, 'lineup_status', 'partial')) })
      // ESPN's summary was never attempted (a game with no ESPN id, as a BSD-only slate will give): BSD's lineups are the only thing asked about injuries, so a nothing from BSD is `unavailable` and not `not_attempted`
      const noEspn = { identity: { ...ident(), espn: 'none', espnEventId: null }, summaryResp: null, summaryOk: false, summaryAttempted: false }
      unav('ESPN\'s summary was not attempted and the lineups did not answer: unavailable, not not_attempted', { ...noEspn, bsdLineups: lu(null) })
      unav('ESPN\'s summary was not attempted and the lineups answered: the list is the only source', { ...noEspn, bsdLineups: lu(CONF) })
      unav('BSD named the venue too, from its own other documents (sources.bsd ok on both)', { summaryResp: null, summaryOk: false, contextRow: { ...r, venue: null }, bsdVenue: bsd, bsdLineups: lu(CONF) })
      unav('BSD refused the venue and gave the lineups (sources.bsd ok on the lineups alone)', { summaryResp: null, summaryOk: false, contextRow: { ...r, venue: null }, bsdVenue: refused, bsdLineups: lu(PRED) })
    }
  }

  // The states the route reaches without either adapter, from the lab's own real /context/game body (an NBA game of the deployed relay, run 49509817319).
  const capture = JSON.parse(readFileSync(join(HERE, '..', 'data', 'context-game-NBA_2026-12-13_e401910098.json'), 'utf8'))
  const nba = { id: 'espn:401910098', espnEventId: '401910098', sport: 'nba', league: 'NBA', state: 'final', start: '2026-12-13T20:00Z', away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 }, home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 }, linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] }, venue: 'Barclays Center', streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }] }
  const nbaSummary = { gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } }, pickcenter: [{ provider: { name: 'DraftKings' }, details: 'BOS -7.5', overUnder: 213.5, awayTeamOdds: { moneyLine: -316, teamId: '2' }, homeTeamOdds: { moneyLine: 255, teamId: '17' } }], leaders: [{ team: { abbreviation: 'BOS' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }] }], injuries: [{ team: { id: '2' }, injuries: [{ id: '1' }] }], seasonseries: [{ summary: 'BOS leads series 2-1' }] }
  add('nba', 'the deployed relay\'s own /context/game body, a summary, the stored brief', { slateGame: nba, contextRow: capture.game, briefRow: capture.archive.gameBriefs[0], summaryResp: nbaSummary, identity: null, briefAttempted: true })
  // `indoor` is served for basketball and hockey only (owner, 2026-12-16): a basketball venue on grass is false, a football venue's turf says nothing (null) whatever the flag says.
  const grassNba = { ...nbaSummary, gameInfo: { venue: { ...nbaSummary.gameInfo.venue, grass: true } } }
  add('nba', 'a basketball venue whose surface is grass: indoor false', { slateGame: nba, contextRow: capture.game, briefRow: null, summaryResp: grassNba, identity: null, briefAttempted: true })
  for (const grass of [false, true]) {
    add('football', `a football venue whose summary says grass ${grass}: indoor is null, a surface is not a roof`, {
      slateGame: { id: 'espn:3', espnEventId: '3', sport: 'cfb', league: 'CFB', state: 'final', start: '2026-12-13T20:00Z', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null,
      summaryResp: { gameInfo: { venue: { fullName: 'A Stadium', address: { city: 'A City', state: 'ST' }, grass } } }, identity: null, summaryAttempted: true, briefAttempted: false,
    })
  }
  // A sport the relay gives NO family (soccer): the family is null, and a null family serves no `indoor` whatever the flag says. A gate that failed open on a missing family would serve it here.
  for (const grass of [false, true]) {
    add('soccer', `a soccer venue whose summary says grass ${grass}: no family, indoor is null`, {
      slateGame: { id: 'espn:4', espnEventId: '4', sport: 'epl', league: 'EPL', state: 'final', start: '2026-12-13T20:00Z', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null,
      summaryResp: { gameInfo: { venue: { fullName: 'A Ground', address: { city: 'A City' }, grass } } }, identity: null, summaryAttempted: true, briefAttempted: false,
    })
  }
  // HOCKEY (2026-12-17): `indoor` is ESPN's SCOREBOARD roof flag (the relay's fetchEspnRoof answer, handed to both assemblers as `roof`), never the summary's surface. The summary of every case says
  // grass false (the three outdoor NHL games read 2026-12-17, run 49945087546, all did), so a rule that read the surface would say indoor true on each of them.
  const nhl = { id: 'espn:5', espnEventId: '5', sport: 'nhl', league: 'NHL', state: 'final', start: '2026-12-13T20:00Z', away: { name: 'A' }, home: { name: 'B' } }
  const rink = grass => ({ gameInfo: { venue: { fullName: 'A Rink', address: { city: 'A City', state: 'ST' }, grass } } })
  const roofOf = (indoor, reason = null) => ({ asked: true, ok: indoor !== null, indoor, reason })
  const hockeyCase = (name, roof, grass = false) => add('hockey', name, { slateGame: nhl, contextRow: null, briefRow: null, summaryResp: rink(grass), identity: null, summaryAttempted: true, briefAttempted: false, roof })
  hockeyCase('the scoreboard says the venue is enclosed (an arena): indoor true, sources.scoreboard ok', roofOf(true))
  hockeyCase('the scoreboard says the venue is open (an outdoor game on a rink): indoor false although the summary says grass false', roofOf(false))
  hockeyCase('the roof flag wins over a grass surface', roofOf(true), true)
  hockeyCase('no roof was asked (a caller that passes none): indoor null whatever the summary says, and no sources.scoreboard', null)
  for (const reason of ['http_403', 'unreadable', 'event_absent', 'no_flag', 'bad_date', 'not_sent']) hockeyCase(`the scoreboard was asked and gave nothing (${reason}): indoor null, sources.scoreboard unavailable`, roofOf(null, reason))
  hockeyCase('a roof answer whose flag is not a boolean (the text yes) is not a flag: indoor null, sources.scoreboard unavailable', { asked: true, ok: true, indoor: 'yes', reason: null })
  add('hockey', 'the scoreboard was asked and the game has no summary: the flag alone still serves indoor', { slateGame: nhl, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: false, roof: roofOf(false) })
  // The flag is for hockey only: a basketball game handed the same answer ignores it and reads its own surface.
  add('nba', 'a basketball game handed a hockey roof answer ignores it: the surface decides', { slateGame: nba, contextRow: capture.game, briefRow: null, summaryResp: nbaSummary, identity: null, briefAttempted: true, roof: roofOf(false) })
  add('nba', 'the same game, no summary (ESPN did not answer), the archive row only', { slateGame: nba, contextRow: capture.game, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a not-started game of the slate alone: no period scores can exist', { slateGame: { id: 'espn:1', espnEventId: '1', sport: 'nba', state: 'pre', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a not-started game as the relay\'s slate serves it: period scores are empty lists (read live 2026-12-16, an NBA and a CBB pre game)', { slateGame: { id: 'espn:2', espnEventId: '2', sport: 'nba', state: 'pre', away: { name: 'A' }, home: { name: 'B' }, linescores: { away: [], home: [] } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true })
  add('nba', 'a game of the slate with no ESPN id and no archive: nothing asked', { slateGame: { id: 'g9', sport: 'nba', state: 'final', away: { name: 'A' }, home: { name: 'B' } }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: false, briefAttempted: false })
  // GOALS, CARDS AND THE SHOOTOUT (2026-12-25): BSD's real incidents, read by the relay's OWN reader, handed to both assemblers beside the scoreboard being absent, refused,
  // silent about scoring, or answering; and a shootout ESPN's event carries (REAL event).
  {
    const bodies = F.bsdIncidents.bodies
    // As fetchBsdIncidents hands it on: the reader's answer and the time BSD's answer left BSD.
    const inc = (kind, over = {}) => ({ ...relay.extractBsdScoring({ body: { ...bodies[String(F.bsdIncidents.picked[kind])], ...over }, bsdEventId: F.bsdIncidents.picked[kind], awayAbbr: 'AWY', homeAbbr: 'HOM' }), fetchedAt: '2026-12-15T14:59:40.000Z' })
    const none = relay.extractBsdScoring({ body: null, bsdEventId: '1' })
    const bare = { id: 'espn:1', espnEventId: '1', sport: 'epl', away: { name: 'Away', abbr: 'AWY' }, home: { name: 'Home', abbr: 'HOM' } }
    const soc = (name, slate, over) => add('board', name, { slateGame: { ...bare, state: 'final', ...slate }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true, ...over })
    for (const kind of Object.keys(F.bsdIncidents.picked)) soc(`BSD's incidents, ${kind}, the scoreboard not read`, {}, { bsdIncidents: inc(kind) })
    soc('BSD was asked for incidents and gave none', {}, { bsdIncidents: none })
    soc('BSD gave a match with nothing in it', {}, { bsdIncidents: inc('penalty', { incidents: [] }) })
    soc('BSD incidents handed to a match the slate has not started', { state: 'pre' }, { bsdIncidents: inc('penalty') })
    const pens = relay.boardOfRead({ asked: true, ok: true, event: F.shootout.event, reason: null, fetchedAt: '2026-12-15T14:59:50.000Z' })
    soc("ESPN's scoreboard on a match decided on penalties (REAL event)", { id: `espn:${F.shootout.event.id}`, espnEventId: String(F.shootout.event.id) }, { board: pens })
    soc("ESPN's scoreboard answering wins over BSD's incidents", { id: `espn:${F.shootout.event.id}`, espnEventId: String(F.shootout.event.id) }, { board: pens, bsdIncidents: inc('ownGoal') })
  }
  // THE SCOREBOARD FACTS (step 2a, 2026-12-23): the relay's saved real events, read by the relay's OWN reader (`boardOfRead`, which calls its scoreboardFacts) and handed to both
  // assemblers as `board`; then variants built from a real event for what the saved ones do not carry.
  const boardCase = (name, id, board) => add('board', name, {
    slateGame: { id: `espn:${id}`, espnEventId: String(id), sport: 'cfb', state: 'pre', away: { name: 'Away' }, home: { name: 'Home' } },
    contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true, board,
  })
  const readOf = event => relay.boardOfRead({ asked: true, ok: true, event, reason: null, fetchedAt: '2026-12-15T14:59:50.000Z' })
  const teamEvents = F.gameLine.filter(c => (c.event.competitions?.[0]?.competitors || []).filter(t => t.team).length === 2)
  assert.ok(teamEvents.length >= 30, `the relay's saved game-line events hold ${teamEvents.length} team events, fewer than 30`)
  teamEvents.forEach((c, i) => boardCase(`saved event ${i} (${c.label}), as the relay reads it`, c.event.id, readOf(c.event)))
  const withStarter = teamEvents.find(c => c.event.competitions[0].competitors.some(t => t.probables?.[0]?.athlete?.displayName))
  assert.ok(withStarter, 'no saved event carries a probable starter')
  const variant = (name, f) => {
    const event = structuredClone(withStarter.event)
    f(event.competitions[0], event.competitions[0].competitors)
    boardCase(name, event.id, readOf(event))
  }
  variant('the saved event with a probable, a round, a rank and a conference record added', (comp, teams) => {
    comp.type = { text: 'Round of 16' }
    for (const t of teams) { t.curatedRank = { current: 5 }; t.records = [{ type: 'total', summary: '10-1' }, { type: 'vsconf', summary: '6-1' }] }
  })
  variant('a probable on one side only', (comp, teams) => { delete teams[0].probables; teams[1].probables = [{ athlete: { displayName: 'P. One' }, statistics: [] }] })
  variant('a named probable with no figures', (comp, teams) => { for (const t of teams) if (t.probables?.[0]) delete t.probables[0].statistics })
  variant('records and no short name', (comp, teams) => { for (const t of teams) { delete t.team.shortDisplayName; delete t.team.abbreviation; t.records = [{ type: 'home', summary: '3-1' }, { type: 'road', summary: '1-3' }] } })
  variant('an event that carries none of it', (comp, teams) => {
    delete comp.notes; delete comp.type
    for (const t of teams) { delete t.team.shortDisplayName; delete t.team.abbreviation; delete t.records; delete t.curatedRank; delete t.probables }
  })
  boardCase('the scoreboard was asked and not read', '1', relay.boardOfRead({ asked: true, ok: false, event: null, reason: 'http_403' }))
  // Live variants of a saved event (SIMULATED situations) for the sports whose keys the saved ones do not carry: baseball, and a sport that serves the last play only.
  for (const sport of ['mlb', 'nba']) {
    const event = structuredClone(withStarter.event)
    const comp = event.competitions[0]
    comp.status = { type: { state: 'in', description: 'In Progress' }, displayClock: '0:00', period: 5 }
    comp.situation = { outs: 1, balls: 2, strikes: 1, onFirst: true, onSecond: false, onThird: false, lastPlay: { text: 'A play' } }
    add('board', `a live ${sport} game with a situation`, {
      slateGame: { id: `espn:${event.id}`, espnEventId: String(event.id), sport, state: 'live', away: { name: 'Away' }, home: { name: 'Home' } },
      contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true, board: readOf(event),
    })
  }
  // A finished game ESPN still sends a situation for, and a live one whose situation holds nothing its sport reads (both SIMULATED): neither is served.
  for (const [name, state, situation] of [['a finished game that still carries a situation', 'post', { lastPlay: { text: 'A play' } }], ['a live situation with nothing in it', 'in', { lastPlay: { text: ' ' } }]]) {
    const event = structuredClone(withStarter.event)
    const comp = event.competitions[0]
    comp.status = { type: { state, description: 'Words' }, displayClock: '0:00', period: 4 }
    comp.situation = situation
    boardCase(name, event.id, readOf(event))
  }
  // PERIOD SCORES (step 3): a saved football event with a list on each side, through every family with nothing from the slate; then what wins over the list and what happens to holes (SIMULATED).
  const lined = teamEvents.find(c => c.label === 'NFL' && c.event.competitions[0].competitors.every(t => t.linescores?.length))
  assert.ok(lined, 'no saved NFL event carries period scores on both sides')
  const linesCase = (name, sport, { state = 'final', slate = {}, edit = null } = {}) => {
    const event = structuredClone(lined.event)
    if (edit) edit(event.competitions[0].competitors)
    add('board', name, { slateGame: { id: `espn:${event.id}`, espnEventId: String(event.id), sport, state, away: { name: 'Away' }, home: { name: 'Home' }, ...slate }, contextRow: null, briefRow: null, summaryResp: null, summaryOk: false, identity: null, summaryAttempted: true, briefAttempted: true, board: readOf(event) })
  }
  for (const sport of ['nfl', 'cfb', 'mlb', 'nba', 'nhl', 'epl']) linesCase(`period scores on the scoreboard, a ${sport} game whose slate carries none`, sport)
  linesCase('period scores listed while the slate says the game has not started', 'nfl', { state: 'pre' })
  linesCase('the slate carries its own period scores', 'nfl', { slate: { linescores: { away: [1, 2], home: [3, 4] } } })
  linesCase('entries without a number, and a list with no number in it', 'cfb', { edit: t => { t[0].linescores = [{ displayValue: '7' }, {}, { value: 3 }]; t[1].linescores = [{ displayValue: '' }, { displayValue: 'x' }] } })
  linesCase('empty lists', 'cfb', { edit: t => { for (const x of t) x.linescores = [] } })
  linesCase('a list on one side only', 'nfl', { state: 'live', edit: t => { delete t[0].linescores } })
  boardCase('an event of individual athletes: read, and not a game line event', '2', readOf({ id: '2', competitions: [{ competitors: [{ athlete: {} }, { athlete: {} }] }] }))
  boardCase('the scoreboard was not asked', '3', null)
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

// ---- the sports `indoor` is served for: the relay's rule over every sport key of its own table against the lab's copy -----------------------------------------------------------
/**
 * The relay's `sportFamilyOf` over EVERY key of its own V2_LEAGUES, against the lab's `indoorFamilyOfSport`. A key the relay serves `indoor` for (its family is one of the relay's
 * INDOOR_SURFACE_FAMILIES or INDOOR_ROOF_FAMILIES) must have that family in the lab, and every other key must have none; the sport key is written in capitals as well (the route lower-cases it);
 * each of the two lists of families must be the same set on both sides (a family moved from the surface list to the roof list is a different rule, not the same one); and a key in the lab's table
 * that the relay does not have is a failure. A table that serves no key at all would pass over nothing, so it fails.
 */
export function compareIndoorFamilies(relay, lab) {
  const failures = []
  const none = (error, name = 'the module') => ({ comparisons: 0, sports: 0, served: 0, failures: [{ name, error }] })
  if (typeof relay.sportFamilyOf !== 'function' || !Array.isArray(relay.INDOOR_SURFACE_FAMILIES) || !Array.isArray(relay.INDOOR_ROOF_FAMILIES)) return none("the relay's gio-v1.js exports no sportFamilyOf, INDOOR_SURFACE_FAMILIES and INDOOR_ROOF_FAMILIES", 'the relay module')
  if (typeof lab.indoorFamilyOfSport !== 'function' || !Array.isArray(lab.INDOOR_SURFACE_FAMILIES) || !Array.isArray(lab.INDOOR_ROOF_FAMILIES) || !lab.INDOOR_SPORT_FAMILIES) return none('it exports no indoorFamilyOfSport, INDOOR_SURFACE_FAMILIES, INDOOR_ROOF_FAMILIES and INDOOR_SPORT_FAMILIES', 'the lab module')
  for (const [name, list] of [['the sports indoor is served for from the surface', 'INDOOR_SURFACE_FAMILIES'], ['the sports indoor is served for from the roof flag', 'INDOOR_ROOF_FAMILIES']]) {
    const rl = [...relay[list]].sort().join(',')
    const ll = [...lab[list]].sort().join(',')
    if (rl !== ll) failures.push({ name, error: `the relay serves ${rl || '(none)'}; the lab ${ll || '(none)'}` })
  }
  const served_ = new Set([...relay.INDOOR_SURFACE_FAMILIES, ...relay.INDOOR_ROOF_FAMILIES])
  const sports = Object.keys(relay.leagues)
  let comparisons = 0
  let served = 0
  for (const sport of sports) {
    const rf = relay.sportFamilyOf(relay.leagues[sport])
    const want = served_.has(rf) ? rf : null
    if (want !== null) served++
    for (const [how, key] of [['', sport], [' (written in capitals)', sport.toUpperCase()]]) {
      comparisons++
      let got
      try { got = lab.indoorFamilyOfSport(key) } catch (e) { failures.push({ name: `${sport}${how}`, error: `the lab's indoorFamilyOfSport threw: ${e.message}` }); continue }
      if (got !== want) failures.push({ name: `${sport}${how}`, error: `the relay gives it ${want ?? 'no indoor family'} (its family is ${rf ?? 'none'}); the lab gives ${got ?? 'no indoor family'}` })
    }
  }
  for (const k of Object.keys(lab.INDOOR_SPORT_FAMILIES)) if (!sports.includes(k)) failures.push({ name: k, error: "the lab's table has a sport key the relay's table does not" })
  if (sports.length === 0 || served === 0) failures.push({ name: 'the relay table', error: `${sports.length} sport keys, ${served} of them served indoor: a parity over nothing would pass` })
  return { comparisons, sports: sports.length, served, failures }
}

// `floors` is FLOORS; the self-test passes none, so that the verdict can be read on the identity.bsd part alone (with the real floors and no outputs every floor is unmet and the verdict is FAIL whatever else is true).
export function summarize(result, cases, labelled, bsd = null, floors = FLOORS, indoor = null) {
  const byFamily = {}
  for (const c of cases) byFamily[c.family] = (byFamily[c.family] ?? 0) + 1
  const paths = result.outputs.reduce((n, o) => n + Object.keys(flatten(o.relay)).length, 0)
  const unmet = unmetFloors(result.outputs, floors)
  const bsdFailed = Boolean(bsd) && (bsd.failures.length > 0 || bsd.unseen.length > 0)
  const indoorFailed = Boolean(indoor) && indoor.failures.length > 0
  const failed = result.failures.length > 0 || unmet.length > 0 || bsdFailed || indoorFailed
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
  if (indoor) {
    lines.push(`check-gio-parity: venue.indoor: ${indoor.comparisons} comparisons of the relay's own sportFamilyOf against the lab's indoorFamilyOfSport, over the relay's ${indoor.sports} sport keys (${indoor.served} served indoor), each also written in capitals`)
    for (const f of indoor.failures.slice(0, 8)) lines.push(`FAIL venue.indoor ${f.name}: ${f.error}`)
    if (indoor.failures.length > 8) lines.push(`  ... and ${indoor.failures.length - 8} more`)
  }
  const bsdFail = bsd ? `, ${bsd.failures.length} identity.bsd comparison(s) differ, ${bsd.unseen.length} identity.bsd state(s) unseen` : ''
  const indoorFail = indoor ? `, ${indoor.failures.length} venue.indoor comparison(s) differ` : ''
  const bsdPass = (bsd ? `; identity.bsd agreed on ${bsd.comparisons} of ${bsd.comparisons} comparisons` : '') + (indoor ? `; venue.indoor family agreed on ${indoor.comparisons} of ${indoor.comparisons} comparisons` : '')
  lines.push(failed ? `check-gio-parity FAIL: ${result.failures.length} case(s) differ, ${unmet.length} floor(s) not met${bsdFail}${indoorFail} (${labelled})` : `check-gio-parity PASS: the lab's assembleGio and the relay's assembleGioV1 returned the same object on ${cases.length} of ${cases.length} cases${bsdPass} (${labelled})`)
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
  ['linescores-nhl-native-dropped', "const linescoresAway = g.linescores?.away || nat?.linescores?.away ||", "const linescoresAway = g.linescores?.away ||"],
  // period scores off the scoreboard (step 3)
  ['board-lines-not-read', "const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = false;"],
  ['board-lines-for-every-sport', "const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = g.state !== 'pre';"],
  ['board-lines-before-the-start', "const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';", "const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily);"],
  ['board-lines-over-the-slate', "const linescoresHome = g.linescores?.home || nat?.linescores?.home || (boardLines ? boardLinescores(facts?.home) : null);", "const linescoresHome = (boardLines ? boardLinescores(facts?.home) : null) || g.linescores?.home || nat?.linescores?.home || null;"],
  ['board-lines-named-nhl', "(linescoresAway || linescoresHome ? 'espn_scoreboard' : null)", "(linescoresAway || linescoresHome ? 'nhl_native' : null)"],
  ['board-lines-hole-read-as-zero', "(present(v) && Number.isFinite(Number(v)) ? Number(v) : null)", "(present(v) && Number.isFinite(Number(v)) ? Number(v) : 0)"],
  ['board-lines-of-holes-kept', "return lines.some(v => v !== null) ? lines : null;", "return lines.length ? lines : null;"],
  ['leaders-nhl-native-dropped', "['espn_summary', extractLeaders(summaryResp, leaderWindow)], ['nhl_native', natLeadersWithWindow]", "['espn_summary', extractLeaders(summaryResp, leaderWindow)]"],
  ['leaders-window-pre-reads-game', "g.state === 'pre' ? 'season' : (g.state ? 'game' : null)", "g.state ? 'game' : null"],
  ['leaders-window-nhl-native-missing', "? nat.leaders.map(l => ({ ...l, window: leaderWindow }))", "? nat.leaders"],
  ['series-nhl-native-dropped', "\n    ['nhl_native', nat?.seasonSeriesSummary],\n", "\n"],
  ['asked-ignores-the-nhl-documents', "const asked = summaryAttempted || nat !== null;", "const asked = summaryAttempted;"],
  ['market-unattempted-reads-unavailable', "market: { state: pc ? 'ok' : (summaryAttempted ? 'unavailable' : 'not_attempted')", "market: { state: pc ? 'ok' : 'unavailable'"],
  ['injuries-unattempted-reads-unavailable', "injuries: { state: injuriesCount !== null ? 'ok' : (summaryAttempted || bsdLineups ? 'unavailable' : 'not_attempted')", "injuries: { state: injuriesCount !== null ? 'ok' : 'unavailable'"],
  ['brief-unattempted-reads-unavailable', "brief: { state: brief ? 'ok' : (briefAttempted ? 'unavailable' : 'not_attempted')", "brief: { state: brief ? 'ok' : 'unavailable'"],
  ['identity-twin-is-not-ok', "['slate', 'archive_twin'].includes(ident.espn)", "['slate'].includes(ident.espn)"],
  ['identity-unattempted-reads-unavailable', "state: ident.espn === 'not_attempted' ? 'not_attempted' : 'unavailable'", "state: 'unavailable'"],
  ['identity-bsd-id-dropped', "bsd: ident.bsdEventId ?? null } },", "bsd: null } },"],
  ['sources-nhl-needs-both-documents', "nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable'", "nat.landingOk && nat.rightRailOk ? 'ok' : 'unavailable'"],
  ['sources-bsd-always-ok', "...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable' } : {})", "...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: 'ok' } : {})"],
  // who is unavailable (the lab's mirror of the relay's rule)
  ['unavail-espn-ranked-first', "[['bsd', bsdUnavail?.injuriesCount], ['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)]]", "[['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)], ['bsd', bsdUnavail?.injuriesCount]]"],
  ['unavail-bsd-count-dropped', "[['bsd', bsdUnavail?.injuriesCount], ['espn_summary'", "[['espn_summary'"],
  ['unavail-suspensions-dropped', "suspensionsCount: bsdUnavail?.suspensionsCount ?? null,", "suspensionsCount: null,"],
  ['unavail-players-dropped', "unavailablePlayers: bsdUnavail?.unavailablePlayers ?? null,", "unavailablePlayers: null,"],
  ['unavail-reason-dropped', "...(bsdLineups.reason ? { bsd: bsdLineups.reason } : {}),", ""],
  ['unavail-lineup-state-dropped', "...(bsdLineups.lineupStatus !== null ? { lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta } : {}),", ""],
  ['unavail-beta-dropped', "{ lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta }", "{ lineupStatus: bsdLineups.lineupStatus }"],
  ['unavail-uncounted-always', "...(bsdLineups.uncounted ? { uncounted: bsdLineups.uncounted } : {}),", "...{ uncounted: bsdLineups.uncounted },"],
  ['unavail-uncounted-dropped', "...(bsdLineups.uncounted ? { uncounted: bsdLineups.uncounted } : {}),", ""],
  ['unavail-dropped-not-carried', "...(bsdLineups.dropped ? { dropped: bsdLineups.dropped } : {}),", ""],
  ['unavail-asked-is-not-attempted', "(summaryAttempted || bsdLineups ? 'unavailable' : 'not_attempted')", "(summaryAttempted ? 'unavailable' : 'not_attempted')"],
  ['unavail-refusal-serves-a-list', "const bsdUnavail = bsdLineups && bsdLineups.unavailablePlayers ? bsdLineups : null;", "const bsdUnavail = bsdLineups ? bsdLineups : null;"],
  ['unavail-source-ignores-the-list', "bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable'", "bsd: bsdVenue?.venue || bsdScored ? 'ok' : 'unavailable'"],
  ['unavail-source-key-needs-venue', "...(bsdVenue || bsdLineups || bsdIncidents ? {", "...(bsdVenue || bsdIncidents ? {"],
  ['espn-id-from-the-slate-not-the-identity', "espnEventId: ident.espnEventId,\n    // How the ESPN id", "espnEventId: g.espnEventId || null,\n    // How the ESPN id"],
  ['leaders-empty-is-null', "leaders: leadersPick.value ?? [],", "leaders: leadersPick.value ?? null,"],
  // the scoreboard facts (step 2a)
  ['board-rank-dropped', "rank: team?.rank ?? null,", "rank: null,"],
  ['board-short-name-empty-kept', "shortName: orNull(team?.shortName ?? null),", "shortName: team?.shortName ?? null,"],
  ['board-records-all-null-kept', "rec && Object.values(rec).some(v => present(v))", "rec"],
  ['board-conference-dropped', "conference: orNull(rec.conference) }", "conference: null }"],
  ['board-home-and-road-swapped', "home: orNull(rec.home), road: orNull(rec.road),", "home: orNull(rec.road), road: orNull(rec.home),"],
  ['board-probable-dropped', "probable: p ? { player: p.player,", "probable: false ? { player: p.player,"],
  ['board-probable-empty-kept', "wins: orNull(p.wins),", "wins: p.wins,"],
  ['board-sides-swapped', "const awayFacts = boardSide(facts?.away, facts?.state);", "const awayFacts = boardSide(facts?.home, facts?.state);"],
  // the live facts (step 2b)
  ['live-status-words-dropped', "const status = { detail: facts.status,", "const status = { detail: null,"],
  ['live-period-served-as-clock', "clock: facts.clock, period: facts.period };", "clock: facts.period, period: facts.clock };"],
  ['live-situation-kept-after-the-end', "if (facts.state === 'in' && facts.situation) {", "if (facts.situation) {"],
  ['live-every-sport-gets-football-keys', "(SITUATION_KEYS[sportFamily] ?? ['lastPlay'])", "SITUATION_KEYS.football"],
  ['live-baseball-keys-dropped', "baseball: ['outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird', 'lastPlay'],", "baseball: ['lastPlay'],"],
  ['live-situation-of-nothing-kept', "if (!allNull(kept)) situation = kept;", "situation = kept;"],
  ['live-goals-before-kickoff', "const scoring = facts.state !== 'pre' ? facts.scoring : null;", "const scoring = facts.scoring;"],
  ['live-empty-reads-ok', "? { state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }", "? { state: 'ok', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }"],
  // fetch times
  ['fetch-time-dropped', "fetchedAt: has ? boardFetchedAt : null });", "fetchedAt: null });"],
  ['fetch-time-on-a-group-with-no-source', "fetchedAt: has ? boardFetchedAt : null });", "fetchedAt: boardFetchedAt });"],
  ['fetch-time-bsd-dropped', "source: 'bsd', fetchedAt: bsdScored.fetchedAt ?? null }", "source: 'bsd', fetchedAt: null }"],
  ['fetch-time-goalless-dropped', "{ state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }", "{ state: 'empty', source: 'espn_scoreboard', fetchedAt: null }"],
  ['live-before-kickoff-reads-unavailable', ": facts?.state === 'pre' ? nothingYet", ": facts?.state === 'never' ? nothingYet"],
  ['live-finished-situation-reads-unavailable', "situation: facts?.state && facts.state !== 'in' ? nothingYet : boardGroup(live.situation !== null),", "situation: boardGroup(live.situation !== null),"],
  ['live-roof-flag-absent-reads-outdoor', "indoor: typeof facts.venue.indoor === 'boolean' ? facts.venue.indoor : null,", "indoor: Boolean(facts.venue.indoor),"],
  ['live-window-always-game', "const window = state === 'pre' ? 'season' : (state ? 'game' : null);", "const window = state ? 'game' : null;"],
  ['live-leaders-dropped', "    teamLeaders,\n    shootoutScore", "    teamLeaders: null,\n    shootoutScore"],
  ['live-scoreboard-block-dropped', "scoreboard: live.scoreboard,", "scoreboard: null,"],
  ['live-goals-dropped', "\n    scoring,\n", "\n    scoring: null,\n"],
  ['live-situation-dropped', "situation: live.situation,", "situation: null,"],
  ['board-round-dropped', "round: facts?.round ?? null,", "round: null,"],
  ['board-note-dropped', "note: facts?.note ?? null,", "note: null,"],
  ['board-failed-read-is-not-attempted', "(board?.asked ? 'unavailable' : 'not_attempted')", "'not_attempted'"],
  ['board-team-group-ignores-records', "|| x.records !== null", ""],
  ['board-probables-group-needs-both', "Boolean(awayFacts.probable || homeFacts.probable)", "Boolean(awayFacts.probable && homeFacts.probable)"],
  ['board-source-renamed', "source: has ? 'espn_scoreboard' : null", "source: has ? 'scoreboard' : null"],
  // identity.bsd of a sport key (compareBsdIdentity): the copy of the relay's table, and the rule that reads the archive row
  ['bsd-covered-key-dropped', "'seriea', 'bundesliga', 'ligue1',", "'seriea', 'bundesliga',"],
  ['bsd-uncovered-key-added', "'bundesliga', 'ligue1',\n]);", "'bundesliga', 'ligue1', 'facup',\n]);"],
  ['bsd-sport-not-lower-cased', "BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())", "BSD_COVERED_SPORTS.includes(String(sport))"],
  ['bsd-not-covered-reads-not-attempted', "if (!BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())) return { bsd: 'not_applicable', bsdEventId: null };", "if (!BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())) return { bsd: 'not_attempted', bsdEventId: null };"],
  ['bsd-archive-not-asked-is-ignored', "  if (!briefAttempted) return { bsd: 'not_attempted', bsdEventId: null };\n", ""],
  ['bsd-failed-read-is-ignored', "  if (!contextOk) return { bsd: 'lookup_failed', bsdEventId: null };\n", ""],
  ['bsd-id-may-be-any-word', "/^\\d+$/.test(id) ? { bsd: 'archive_stored'", "/^\\w+$/.test(id) ? { bsd: 'archive_stored'"],
  ['bsd-stored-id-not-served', "{ bsd: 'archive_stored', bsdEventId: id }", "{ bsd: 'archive_stored', bsdEventId: null }"],
  // the sports `indoor` is served for (the assembler's gate, and the copy of the relay's table that compareIndoorFamilies holds)
  ['indoor-sport-gate-dropped', "INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "typeof venueInfo?.grass === 'boolean' ?"],
  ['indoor-fail-open-without-a-family', "INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "(sportFamily == null || INDOOR_SURFACE_FAMILIES.includes(sportFamily)) && typeof venueInfo?.grass === 'boolean' ?"],
  ['indoor-served-for-football', "export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball']);", "export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball', 'football']);"],
  ['indoor-basketball-family-dropped', "export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball']);", "export const INDOOR_SURFACE_FAMILIES = Object.freeze([]);"],
  // hockey's `indoor` from the scoreboard roof flag (2026-12-17): the surface is not read for hockey, a non-boolean flag is not a flag, the source is claimed only when the flag was read
  ['indoor-hockey-back-on-the-surface', "export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball']);", "export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball', 'hockey']);"],
  ['indoor-roof-family-dropped', "export const INDOOR_ROOF_FAMILIES = Object.freeze(['hockey']);", "export const INDOOR_ROOF_FAMILIES = Object.freeze([]);"],
  ['indoor-roof-for-football', "export const INDOOR_ROOF_FAMILIES = Object.freeze(['hockey']);", "export const INDOOR_ROOF_FAMILIES = Object.freeze(['hockey', 'football']);"],
  ['indoor-roof-flag-ignored', "? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null)"],
  ['indoor-roof-flag-inverted', "? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (typeof roof?.indoor === 'boolean' ? !roof.indoor : null)"],
  ['indoor-roof-missing-reads-outdoor', "? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (roof ? roof.indoor === true : null)"],
  ['indoor-roof-any-value-is-a-flag', "? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "? (roof?.indoor ?? null)"],
  ['sources-scoreboard-always-ok', "...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {})", "...(roof?.asked ? { scoreboard: 'ok' } : {})"],
  ['sources-scoreboard-claimed-unasked', "...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {})", "...(roof ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : { scoreboard: 'unavailable' })"],
  ['sources-scoreboard-dropped', "...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {}),", ""],
  ['indoor-nhl-key-dropped', "cbb: 'basketball', nhl: 'hockey' });", "cbb: 'basketball' });"],
  ['indoor-football-key-added', "cbb: 'basketball', nhl: 'hockey' });", "cbb: 'basketball', nhl: 'hockey', nfl: 'football' });"],
  ['indoor-key-the-relay-lacks-added', "cbb: 'basketball', nhl: 'hockey' });", "cbb: 'basketball', nhl: 'hockey', xyz: 'basketball' });"],
  ['indoor-sport-key-not-lower-cased', "INDOOR_SPORT_FAMILIES[String(sport).toLowerCase()] ?? null", "INDOOR_SPORT_FAMILIES[String(sport)] ?? null"],
]

// The same, the other way round: the RELAY's assembler moves and the lab's stays. A parity that could only see the lab change would be silent when the relay did, which is the case the
// daily drift sentinel exists for. Each of these edits a COPY of the relay's src/gio-v1.js (the relay checkout is never written) and the parity must go red.
export const RELAY_MUTATIONS = [
  ['relay-serves-a-new-key', "    schema: 'field.gio.v1',\n", "    schema: 'field.gio.v1',\n    extraKey: 1,\n"],
  ['relay-renames-a-group-state', "brief: { state: brief ? 'ok' : (briefAttempted", "brief: { state: brief ? 'okay' : (briefAttempted"],
  ['relay-ranks-the-slate-above-espn-for-a-venue', "[['espn_summary', venueInfo?.fullName], ['slate', g.venue], ['nhl_native', nat?.venue?.name]", "[['slate', g.venue], ['espn_summary', venueInfo?.fullName], ['nhl_native', nat?.venue?.name]"],
  ['relay-ranks-bsd-first-for-a-city', "const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]);", "const venueCity = firstPresent([['bsd', bsdVenue?.venue?.city], ['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city]]);"],
  ['relay-drops-the-venue-conflict', "...(nameConflict || bsdConflict ? { conflict: nameConflict || bsdConflict } : {}), ", ""],
  // who is unavailable, decided by the relay (the lab's order, keys and notes must follow)
  ['relay-ranks-espn-injuries-above-bsd', "[['bsd', bsdUnavail?.injuriesCount], ['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)]]", "[['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)], ['bsd', bsdUnavail?.injuriesCount]]"],
  ['relay-drops-the-suspension-counts', "suspensionsCount: bsdUnavail?.suspensionsCount ?? null,", "suspensionsCount: null,"],
  ['relay-drops-the-named-list', "unavailablePlayers: bsdUnavail?.unavailablePlayers ?? null,", "unavailablePlayers: null,"],
  ['relay-drops-the-lineup-state', "...(bsdLineups.lineupStatus !== null ? { lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta } : {}),", ""],
  ['relay-drops-the-reason-beside-the-group', "...(bsdLineups.reason ? { bsd: bsdLineups.reason } : {}),", ""],
  ['relay-notes-uncounted-always', "...(bsdLineups.uncounted ? { uncounted: bsdLineups.uncounted } : {}),", "...{ uncounted: bsdLineups.uncounted },"],
  ['relay-reads-a-refusal-as-not-attempted', "(summaryAttempted || bsdLineups ? 'unavailable' : 'not_attempted')", "(summaryAttempted ? 'unavailable' : 'not_attempted')"],
  ['relay-serves-a-list-for-a-refusal', "const bsdUnavail = bsdLineups && bsdLineups.unavailablePlayers ? bsdLineups : null;", "const bsdUnavail = bsdLineups ? bsdLineups : null;"],
  ['relay-ignores-the-list-in-sources-bsd', "bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable'", "bsd: bsdVenue?.venue || bsdScored ? 'ok' : 'unavailable'"],
  ['relay-reads-a-missing-injuries-list-as-zero', "if (!Array.isArray(summaryResp?.injuries)) return null;", "if (!Array.isArray(summaryResp?.injuries)) return { away: 0, home: 0 };"],
  // the scoreboard facts, decided by the relay (the lab's mirror must follow)
  ['relay-stops-reading-period-scores', "export const LINESCORE_BOARD_FAMILIES = ['football'];", "export const LINESCORE_BOARD_FAMILIES = [];"],
  ['relay-reads-period-scores-for-baseball-too', "export const LINESCORE_BOARD_FAMILIES = ['football'];", "export const LINESCORE_BOARD_FAMILIES = ['football', 'baseball'];"],
  ['relay-drops-the-rank', "rank: team?.rank ?? null,", "rank: null,"],
  ['relay-drops-the-records', "    records,\n    probable:", "    records: null,\n    probable:"],
  ['relay-drops-the-probable', "probable: p ? { player: p.player,", "probable: false ? { player: p.player,"],
  ['relay-drops-the-note', "note: facts?.note ?? null,", "note: null,"],
  ['relay-reads-a-failed-scoreboard-as-not-attempted', "(board?.asked ? 'unavailable' : 'not_attempted')", "'not_attempted'"],
  // identity.bsd, decided by the route (the lab's bsdIdentityOf and BSD_COVERED_SPORTS must follow)
  ['relay-covers-every-sport-with-bsd', "const bsdApplicable = Number.isFinite(v2Leagues?.[sport]?.bsdLeagueId);", "const bsdApplicable = true;"],
  ['relay-reads-any-text-as-a-stored-bsd-id', "/^\\d+$/.test(String(contextRow?.bsd_event_id ?? ''))", "String(contextRow?.bsd_event_id ?? '') !== ''"],
  ['relay-reads-a-failed-archive-as-none', "if (!contextOk) bsdVia = 'lookup_failed';", "if (false) bsdVia = 'lookup_failed';"],
  // the sports `indoor` is served for, decided by the relay (the lab's gate, key table and family list must follow)
  ['relay-serves-indoor-for-football', "export const INDOOR_SURFACE_FAMILIES = ['basketball'];", "export const INDOOR_SURFACE_FAMILIES = ['basketball', 'football'];"],
  ['relay-serves-indoor-for-every-sport', "INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ?", "typeof venueInfo?.grass === 'boolean' ?"],
  ['relay-puts-hockey-back-on-the-surface', "export const INDOOR_ROOF_FAMILIES = ['hockey'];", "export const INDOOR_ROOF_FAMILIES = [];\nINDOOR_SURFACE_FAMILIES.push('hockey');"],
  ['relay-reads-the-roof-flag-inverted', "(typeof roof?.indoor === 'boolean' ? roof.indoor : null)", "(typeof roof?.indoor === 'boolean' ? !roof.indoor : null)"],
  ['relay-claims-the-scoreboard-always', "...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {}),", "...(roof?.asked ? { scoreboard: 'ok' } : {}),"],
  ['relay-classifies-the-nhl-as-nothing', "  if (cfg?.nhleSource === true) return 'hockey';\n", ""],
  ['relay-classifies-wnba-as-nothing', "  if (typeof cfg?.espnSport === 'string') return cfg.espnSport;\n", "  if (typeof cfg?.espnSport === 'string' && cfg.espnLeague !== 'wnba') return cfg.espnSport;\n"],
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
    assert.equal(compareIndoorFamilies(relay, labNow).failures.length, 0, 'the unmutated lab must already agree with the relay on the sports indoor is served for, or a red result below means nothing')
    for (const [id, find, replace] of MUTATIONS) {
      const n = original.split(find).length - 1
      if (n !== 1) { results.push({ id, status: 'BROKEN', why: `the anchor occurs ${n} times, not once` }); continue }
      const text = original.replace(find, () => replace)
      if (text === original) { results.push({ id, status: 'BROKEN', why: 'the replacement changed nothing' }); continue }
      const file = join(dir, `${id}.mjs`)
      writeFileSync(file, text)
      let r
      let b
      let ind
      try { const mod = await loadLabModule(file); r = compareCases(cases, relay.assemble, mod.assembleGio); b = await compareBsdIdentity(relay, mod); ind = compareIndoorFamilies(relay, mod) } catch (e) { results.push({ id, status: 'BROKEN', why: `the mutated module did not load: ${e.message}` }); continue }
      const red = r.failures.length > 0 || b.failures.length > 0 || ind.failures.length > 0
      results.push({ id, status: red ? 'CAUGHT' : 'NOT CAUGHT', why: !red ? 'every case and every identity.bsd and venue.indoor comparison still agreed' : r.failures.length ? `${r.failures.length} of ${cases.length} cases differ, e.g. ${r.failures[0].name.slice(0, 70)}` : b.failures.length ? `${b.failures.length} of ${b.comparisons} identity.bsd comparisons differ, e.g. ${b.failures[0].name.slice(0, 70)}` : `${ind.failures.length} of ${ind.comparisons} venue.indoor comparisons differ, e.g. ${ind.failures[0].name.slice(0, 70)}` })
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
      symlinkSync(join(relay.root, 'scripts'), join(root, 'scripts'))
      let r
      let b
      let ind
      try { const moved = await loadRelay(root); r = compareCases(buildCases(moved), moved.assemble, labAssemble); b = await compareBsdIdentity(moved, labMod); ind = compareIndoorFamilies(moved, labMod) } catch (e) { results.push({ id, status: 'BROKEN', why: `the mutated relay did not load: ${e.message}` }); continue }
      const red = r.failures.length > 0 || b.failures.length > 0 || ind.failures.length > 0
      results.push({ id, status: red ? 'CAUGHT' : 'NOT CAUGHT', why: !red ? 'every case and every identity.bsd and venue.indoor comparison still agreed' : r.failures.length ? `${r.failures.length} cases differ, e.g. ${r.failures[0].name.slice(0, 70)}` : b.failures.length ? `${b.failures.length} of ${b.comparisons} identity.bsd comparisons differ, e.g. ${b.failures[0].name.slice(0, 70)}` : `${ind.failures.length} of ${ind.comparisons} venue.indoor comparisons differ, e.g. ${ind.failures[0].name.slice(0, 70)}` })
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
    const inp = { slateGame: { id: 'g' }, contextRow: { id: 'X' }, summaryResp: { a: 1 }, nativeNhl: { n: 1 }, identity: { espn: 'slate' }, bsdVenue: { venue: null, reason: 'r' }, summaryAttempted: false, briefAttempted: true, contextOk: false, slateOk: false, summaryOk: false, sportFamily: 'hockey', roof: { asked: true, ok: true, indoor: false, reason: null } }
    const out = labInputOf(inp)
    assert.deepEqual(Object.keys(out).sort(), ['assembledAt', 'board', 'briefAttempted', 'bsdIncidents', 'bsdLineups', 'bsdVenue', 'contextOk', 'contextResp', 'identity', 'nativeNhl', 'roof', 'slateGame', 'slateOk', 'sportFamily', 'summaryAttempted', 'summaryOk', 'summaryResp'])
    assert.equal(out.sportFamily, 'hockey'); assert.equal(labInputOf({ slateGame: { id: 'g' } }).sportFamily, null, 'no family given: null, so no indoor')
    assert.deepEqual(labInputOf({ ...inp, board: { asked: true, facts: null } }).board, { asked: true, facts: null }, 'the scoreboard facts are handed to the lab as given'); assert.equal(out.board, null, 'no scoreboard answer given: null, so the scoreboard was not asked')
    assert.deepEqual(out.roof, { asked: true, ok: true, indoor: false, reason: null }, 'the roof answer is handed to the lab as given'); assert.equal(labInputOf({ slateGame: { id: 'g' } }).roof, null, 'no roof answer given: null, so the scoreboard was not asked')
    assert.equal(out.summaryAttempted, false); assert.equal(out.briefAttempted, true); assert.equal(out.contextOk, false); assert.equal(out.slateOk, false); assert.equal(out.summaryOk, false)
    assert.deepEqual(out.bsdVenue, { venue: null, reason: 'r' })
    assert.deepEqual(labInputOf({ ...inp, bsdLineups: { reason: 'no_entries' } }).bsdLineups, { reason: 'no_entries' }, 'the lineups answer is handed to the lab as given')
    assert.equal(out.bsdLineups, null, 'no lineups answer given: null, so the group says BSD was not asked')
    assert.deepEqual(labInputOf({ ...inp, bsdIncidents: { scoring: null } }).bsdIncidents, { scoring: null }, 'the incidents answer is handed to the lab as given')
    assert.equal(out.bsdIncidents, null, 'no incidents answer given: null, so BSD was not asked for goals')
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
  await arow('compareIndoorFamilies: agreeing sides pass over every key (also in capitals); a key one side lacks, a differing family list, a family one side gives another, a module that exports nothing and a table that serves nothing are each reported', async () => {
    const lab = await loadLabModule(join(HERE, 'gio-lib.mjs'))
    const mk = (extra = {}) => ({
      INDOOR_SURFACE_FAMILIES: ['basketball'],
      INDOOR_ROOF_FAMILIES: ['hockey'],
      sportFamilyOf: cfg => cfg.family ?? null,
      leagues: { nba: { family: 'basketball' }, wnba: { family: 'basketball' }, cbb: { family: 'basketball' }, nhl: { family: 'hockey' }, nfl: { family: 'football' }, epl: {} },
      ...extra,
    })
    const good = compareIndoorFamilies(mk(), lab)
    assert.deepEqual(good.failures, []); assert.equal(good.sports, 6); assert.equal(good.served, 4); assert.equal(good.comparisons, 12, 'every key, also written in capitals')
    // the relay serves a key the lab gives nothing (here, a new basketball key); the relay drops one the lab still serves; the relay adds a family the lab lacks
    const relayMore = compareIndoorFamilies(mk({ leagues: { ...mk().leagues, ncaaw: { family: 'basketball' } } }), lab)
    assert.ok(relayMore.failures.some(f => f.name === 'ncaaw' && /relay gives it basketball.*lab gives no indoor family/.test(f.error)), 'a key the relay serves and the lab does not know is named')
    const relayDropsNhl = compareIndoorFamilies(mk({ leagues: { ...mk().leagues, nhl: {} } }), lab)
    assert.ok(relayDropsNhl.failures.some(f => f.name === 'nhl' && /relay gives it no indoor family.*lab gives hockey/.test(f.error)), 'a key the relay no longer serves and the lab still does is named')
    const labExtra = compareIndoorFamilies(mk({ leagues: { nba: { family: 'basketball' }, nhl: { family: 'hockey' } } }), lab)
    assert.ok(labExtra.failures.some(f => f.name === 'wnba' && /lab's table has a sport key the relay's table does not/.test(f.error)), "a key only the lab's table holds is named")
    const listsDiffer = compareIndoorFamilies(mk({ INDOOR_SURFACE_FAMILIES: ['basketball', 'football'] }), lab)
    assert.ok(listsDiffer.failures.some(f => f.name === 'the sports indoor is served for from the surface' && /relay serves basketball,football; the lab basketball$/.test(f.error)), 'two surface lists that differ are named')
    const roofListDiffers = compareIndoorFamilies(mk({ INDOOR_ROOF_FAMILIES: ['hockey', 'football'] }), lab)
    assert.ok(roofListDiffers.failures.some(f => f.name === 'the sports indoor is served for from the roof flag' && /relay serves football,hockey; the lab hockey$/.test(f.error)), 'two roof lists that differ are named')
    // hockey moved from the roof list to the surface list on one side is a different rule although the union is the same: each list is compared on its own
    const moved = compareIndoorFamilies(mk({ INDOOR_SURFACE_FAMILIES: ['basketball', 'hockey'], INDOOR_ROOF_FAMILIES: [] }), lab)
    assert.deepEqual(moved.failures.map(f => f.name).sort(), ['the sports indoor is served for from the roof flag', 'the sports indoor is served for from the surface'], 'a family moved between the two lists is named in both, though no key changes family')
    const differentFamily = compareIndoorFamilies(mk({ leagues: { ...mk().leagues, nhl: { family: 'basketball' } } }), lab)
    assert.ok(differentFamily.failures.some(f => f.name === 'nhl' && /relay gives it basketball.*lab gives hockey/.test(f.error)), 'a key given another family is named')
    const nothingServed = compareIndoorFamilies(mk({ leagues: { nfl: { family: 'football' }, epl: {} } }), { ...lab, INDOOR_SPORT_FAMILIES: {} })
    assert.ok(nothingServed.failures.some(f => f.name === 'the relay table' && /0 of them served indoor/.test(f.error)), 'a table that serves nothing proves nothing and fails')
    const throws = compareIndoorFamilies(mk(), { ...lab, indoorFamilyOfSport: () => { throw new Error('lab down') } })
    assert.equal(throws.failures.length, throws.comparisons, 'a lab function that throws fails every comparison, it does not pass them'); assert.match(throws.failures[0].error, /lab's indoorFamilyOfSport threw: lab down/)
    assert.match(compareIndoorFamilies({ leagues: {} }, lab).failures[0].error, /sportFamilyOf, INDOOR_SURFACE_FAMILIES and INDOOR_ROOF_FAMILIES/)
    assert.match(compareIndoorFamilies(mk({ INDOOR_ROOF_FAMILIES: undefined }), lab).failures[0].error, /sportFamilyOf, INDOOR_SURFACE_FAMILIES and INDOOR_ROOF_FAMILIES/, 'a relay module without the roof list is named')
    assert.match(compareIndoorFamilies(mk(), {}).failures[0].error, /indoorFamilyOfSport, INDOOR_SURFACE_FAMILIES, INDOOR_ROOF_FAMILIES and INDOOR_SPORT_FAMILIES/)
    assert.match(compareIndoorFamilies(mk(), { ...lab, INDOOR_ROOF_FAMILIES: undefined }).failures[0].error, /INDOOR_ROOF_FAMILIES and INDOOR_SPORT_FAMILIES/, 'a lab module without the roof list is named')
    assert.equal(compareIndoorFamilies(mk(), {}).comparisons, 0, 'a module that cannot be read compares nothing and says so')
    // a lab that forgets the capitals: the route lower-cases the key, the lab's table must too
    const noCaps = compareIndoorFamilies(mk(), { ...lab, indoorFamilyOfSport: k => lab.INDOOR_SPORT_FAMILIES[k] ?? null })
    assert.ok(noCaps.failures.length > 0 && noCaps.failures.every(f => f.name.endsWith('(written in capitals)')), 'only the capitals comparisons are red')
  })
  row('summarize with venue.indoor: a differing comparison alone is FAIL and named, a clean one is PASS with its denominator, and the call without it is unchanged', () => {
    const base = { failures: [], outputs: [] }
    const indGood = { comparisons: 62, sports: 31, served: 4, failures: [] }
    const indRed = { ...indGood, failures: [{ name: 'nhl', error: 'the relay gives it hockey (its family is hockey); the lab gives no indoor family' }] }
    const cases = [{ family: 'f', name: 'c1' }]
    const good = summarize(base, cases, 'x', null, [], indGood)
    assert.equal(good.failed, false); assert.ok(good.lines.at(-1).startsWith('check-gio-parity PASS') && good.lines.at(-1).includes('venue.indoor family agreed on 62 of 62 comparisons'), good.lines.at(-1))
    assert.ok(good.lines.some(l => l.includes('venue.indoor: 62 comparisons') && l.includes('31 sport keys (4 served indoor)')))
    const red = summarize(base, cases, 'x', null, [], indRed)
    assert.equal(red.failed, true, 'a differing venue.indoor comparison alone fails the run'); assert.ok(red.lines.some(l => l.startsWith('FAIL venue.indoor nhl: the relay gives it hockey')), red.lines.join('\n')); assert.ok(red.lines.at(-1).includes('1 venue.indoor comparison(s) differ'))
    assert.equal(summarize(base, cases, 'x', null, []).lines.some(l => l.includes('venue.indoor')), false, 'no venue.indoor line when none is given')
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
  console.log(`check-gio-parity self-test PASS (${rows} rows: the diff, the input mapping, the comparison, the floors, the verdict, the mutation table, the relay's table of sports, the identity.bsd comparison, the venue.indoor comparison)`)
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
      const v = summarize(result, cases, `relay ${relay.root}, lab ${resolve(labFile)}`, await compareBsdIdentity(relay, labMod), FLOORS, compareIndoorFamilies(relay, labMod))
      for (const l of v.lines) (v.failed ? console.error : console.log)(l)
      process.exit(v.failed ? 1 : 0)
    }
  }
}
