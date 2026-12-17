#!/usr/bin/env node
// probe-espn-summary-gio-fields.mjs: would ESPN's summary fill the fields GET /v2/gio leaves empty for the sports that skip it?
//
// By reading field-relay-nba src/gio-v1.js the route asks ESPN for the summary only where V2_LEAGUES carries `espnSport` (nba, mlb, wnba, nfl, cfb, cbb), and the
// breadth sweep of 2026-12-15 (outbox/gio-breadth-sweep-20261215T163722Z.json, run 49591579200) measured it: summary `ok` in 9 of 9 answered cells of those sports,
// `unavailable` in 20 of 20 others (NHL and 14 soccer competitions). That measures the gate, not ESPN: opening it fills nothing if ESPN's summary for soccer or hockey
// has no `pickcenter`, `leaders`, `injuries` or `gameInfo.venue` in the shape the extractors read. This asks ESPN, for the same events the sweep answered.
//
// Each target is read three ways: BARE (what the route's own fetch sends: no headers), HEADERS (what the relay's GET /espn-summary sends: field-relay-nba
// src/index.js:1015 ESPN_SUMMARY_HEADERS) and RELAY (the Worker's own egress, through /espn-summary). The summary body is run through gio-lib's assembleGio, whose
// extractors are copy-identical to the relay's (probed 2026-12-15: the same 33 key paths), so "gio" below is what the route would serve with the gate open.
//
// Controls, in the same run: a POSITIVE control (an NBA event the sweep answered with every field) must show the fields, or the probe is blind; a NEGATIVE control
// (no such event) must not. A broken control makes the run exit 1: its other rows then say nothing.
//
// Coverage is printed where the verdict is: 3 of the 14 soccer competitions the relay serves (Rule 91), 1 NHL event. This runs from a GitHub runner; the Worker's own
// bare fetch for soccer and hockey is NOT measured by it (only the NBA, NFL, CFB and CBB bare fetches are, by the sweep).
//
//   node scripts/probe-espn-summary-gio-fields.mjs --self-test
//   node scripts/probe-espn-summary-gio-fields.mjs --live [--out outbox/espn-summary-gio-fields-<stamp>]
import { writeFileSync } from 'node:fs'
import { isMain } from './checks.mjs'
import { assembleGio, indoorFamilyOfSport } from './gio-lib.mjs'

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
export const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
// field-relay-nba src/index.js:1015, read 2026-12-15.
export const HEADERS = {
  Origin: 'https://www.espn.com',
  Referer: 'https://www.espn.com/',
  Accept: 'application/json',
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
}
// The soccer events are the ones outbox/gio-breadth-sweep-20261215T163722Z.json answered: one per competition that had a game in its window (15 of the 19 entries of
// V2_LEAGUES whose ESPN path is soccer/<espnLeague>: the 18 with sport 'soccer' plus wc26; uclqual, europaqual, conferencequal and wc26 had none). `path` is each
// entry's espnLeague, read from field-relay-nba src/index.js:1486-1594 at a90f941. The NHL event is the ESPN-keyed D1 row of the game the sweep could not reach
// (NHL_2026-12-14_e401892926, Senators 3 Sabres 4; the slate's own id for it is nhl:2026020531).
export const SOCCER_ENTRIES = 19
export const SOCCER = [
  ['epl', 'eng.1', '401879205'], ['mls', 'usa.1', '401938766'], ['ucl', 'uefa.champions', '401915283'], ['europa', 'uefa.europa', '401915511'],
  ['conference', 'uefa.europa.conf', '401915737'], ['eflchamp', 'eng.2', '401880096'], ['eflone', 'eng.3', '401880705'], ['efltwo', 'eng.4', '401881225'],
  ['eflcup', 'eng.league_cup', '401932185'], ['efltrophy', 'eng.trophy', '401936579'], ['facup', 'eng.fa', '401933801'], ['laliga', 'esp.1', '401882772'],
  ['seriea', 'ita.1', '401875032'], ['bundesliga', 'ger.1', '401884706'], ['ligue1', 'fra.1', '401876372'],
]
export const TARGETS = [
  { label: 'NBA final (positive control)', path: 'basketball/nba', event: '401910104', role: 'positive', sport: 'nba' },
  ...SOCCER.map(([key, league, event]) => ({ label: `${key}`, path: `soccer/${league}`, event, sport: key, soccer: true })),
  { label: 'NHL final', path: 'hockey/nhl', event: '401892926', sport: 'nhl' },
  // Venues whose surface is turf and whose roof differs (the deployed route served indoor true for all four, outbox/gio-breadth-sweep-20261215T163722Z.json):
  { label: 'NFL pre, SoFi Stadium', path: 'football/nfl', event: '401873124', sport: 'nfl' },
  { label: 'NFL final, EverBank Stadium', path: 'football/nfl', event: '401873123', sport: 'nfl' },
  { label: 'CFB pre, Cramton Bowl', path: 'football/college-football', event: '401874403', sport: 'cfb' },
  { label: 'CFB final, Mercedes-Benz Stadium', path: 'football/college-football', event: '401874421', sport: 'cfb' },
  { label: 'no such event (negative control)', path: 'soccer/eng.1', event: '999999999999', role: 'negative', sport: 'epl' },
]

// OUTDOOR NHL GAMES (owner order 2026-12-17: "Yes, extend the probe, commit and push it, and dispatch it"; docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md section 5, open item 3).
// Until 2026-12-17 the route served `venue.indoor` for hockey as `venue.grass === false`, and the one NHL event this probe had read was an arena game. What ESPN's summary says about
// a rink inside a stadium had never been read. It says `grass false` for all three outdoor games (run 49945087546), so the route now serves hockey `indoor` from ESPN's SCOREBOARD
// venue flag (relay fetchEspnRoof, lab `roof`), and this probe passes each found game's own scoreboard flag the same way. The next such game is the Winter Classic at Rice-Eccles Stadium, 2026-12-31 23:00Z
// (NHL game 2026020647). Their ESPN event ids are in nothing this repo holds (the relay archive's NHL rows start 2026-09-19; the sandbox cannot reach ESPN), so each is
// FOUND on ESPN's scoreboard by its venue, over the NHL's own date and the day after (ESPN dates by its own clock), then read the same three ways as every other target.
// The NHL's schedule gave the venues (api-web.nhle.com/v1/schedule, read 2026-12-17): 2025020641 NYR at FLA, loanDepot park, 2026-01-02 01:00Z; 2025020873 BOS at TBL,
// Raymond James Stadium, 2026-02-01 23:30Z; 2026020647 COL at UTA, Rice-Eccles Stadium, 2026-12-31 23:00Z.
// role 'past' must be found exactly once and show a venue, or the run fails (the question was not answered); 'upcoming' may be absent from ESPN's board (that is reported,
// not failed) but must not be ambiguous. The two controls are the discovery's own: it must find an event it is told the id of, and none for a venue that does not exist.
export const DISCOVER = [
  { label: 'NHL outdoor: Winter Classic 2026-01-02 (NYR at FLA, loanDepot park)', dates: ['20260102', '20260103'], venue: /loanDepot/i, role: 'past' },
  { label: 'NHL outdoor: Stadium Series 2026-02-01 (BOS at TBL, Raymond James Stadium)', dates: ['20260201', '20260202'], venue: /Raymond James/i, role: 'past' },
  { label: 'NHL outdoor: Winter Classic 2026-12-31 (COL at UTA, Rice-Eccles Stadium)', dates: ['20261231', '20270101'], venue: /Rice-?Eccles/i, role: 'upcoming' },
  { label: 'discovery control: a known arena game is found by its id', dates: ['20261214', '20261215'], id: '401892926', role: 'positive' },
  { label: 'discovery control: a venue that does not exist is not found', dates: ['20261214', '20261215'], venue: /^no such venue$/, role: 'negative' },
]

// The events of an ESPN scoreboard that a discovery spec names: by event id, or by the venue's fullName. Every event's venue is listed, so a miss shows what the board held.
export function pickEvents(board, spec) {
  const events = Array.isArray(board?.events) ? board.events : []
  const rows = events.map(e => {
    const c = Array.isArray(e?.competitions) && e.competitions[0] && typeof e.competitions[0] === 'object' ? e.competitions[0] : {}
    const v = c.venue && typeof c.venue === 'object' && !Array.isArray(c.venue) ? c.venue : null
    return {
      id: e?.id == null ? null : String(e.id), name: e?.name ?? null, date: e?.date ?? null, state: e?.status?.type?.state ?? null,
      venue: v ? { fullName: v.fullName ?? null, city: v.address?.city ?? null, indoor: typeof v.indoor === 'boolean' ? v.indoor : null, keys: Object.keys(v) } : null,
    }
  })
  const hit = r => (spec.id != null ? r.id === String(spec.id) : spec.venue instanceof RegExp ? Boolean(r.venue?.fullName) && spec.venue.test(r.venue.fullName) : false)
  return { events: events.length, venues: rows.map(r => r.venue?.fullName ?? null), matches: rows.filter(hit) }
}

// What stops the run: a broken control, a scoreboard that did not answer, an outdoor game of the past that was not found once or whose summary showed no venue, or an
// upcoming one found twice. A game that ESPN has not listed yet (upcoming, found 0) is a result, not a problem.
export function discoveryProblems(discoveries, results) {
  const out = []
  for (const d of discoveries) {
    const n = d.matches.length
    for (const b of d.boards) if (b.status !== 200) out.push(`${d.label}: the scoreboard for ${b.date} answered HTTP ${b.status}${b.parseError ? ` (${b.parseError})` : ''}`)
    if (d.role === 'positive' && n !== 1) out.push(`${d.label}: found ${n} events, not 1; the discovery cannot see an event it is told the id of`)
    if (d.role === 'negative' && n !== 0) out.push(`${d.label}: found ${n} events for a venue that does not exist`)
    if (d.role === 'past' && n !== 1) out.push(`${d.label}: found ${n} events on ESPN's scoreboard, not 1; the question was not answered`)
    if (d.role === 'upcoming' && n > 1) out.push(`${d.label}: found ${n} events, which is ambiguous`)
    if (d.role === 'past' && n === 1) {
      const t = results.find(r => r.discover === d.label)
      if (!t || !t.reads.some(r => r.status === 200 && r.described?.raw.venue)) out.push(`${d.label}: no summary read of event ${d.matches[0].id} showed a venue`)
    }
  }
  return out
}

const count = v => (Array.isArray(v) ? v.length : null)

// What is in the summary where the extractors look, and what the route would serve from it.
export function describe(summary, sport = 'x', roof = null) {
  const s = summary && typeof summary === 'object' && !Array.isArray(summary) ? summary : {}
  const g = assembleGio({
    slateGame: { id: 'espn:0', espnEventId: '0', sport, league: 'X', state: 'final', away: { name: 'away' }, home: { name: 'home' } },
    summaryResp: s,
    // The route passes the league's sport family (`indoor` is served for basketball and hockey only); the lab's copy of that table gives the same family for the same key. For hockey the
    // flag comes from `roof`, the route's scoreboard answer; this probe has one only for a game its discovery found, and a target read without one serves null for hockey.
    sportFamily: indoorFamilyOfSport(sport),
    roof,
  })
  const pc0 = Array.isArray(s.pickcenter) && s.pickcenter[0] && typeof s.pickcenter[0] === 'object' ? s.pickcenter[0] : null
  const ml = o => (o && typeof o === 'object' && o.moneyLine != null ? o.moneyLine : null)
  return {
    topKeys: Object.keys(s),
    // The shape of the price block the route reads: which keys exist, and whether a draw price exists under either name computeImpliedWinProb reads (`drawOdds.moneyLine`, `drawMoneyLine`).
    shape: {
      pickcenter0Keys: pc0 ? Object.keys(pc0) : null,
      awayMl: ml(pc0?.awayTeamOdds), homeMl: ml(pc0?.homeTeamOdds), drawOddsMl: ml(pc0?.drawOdds), drawMoneyLine: pc0?.drawMoneyLine ?? null,
      drawOddsKeys: pc0?.drawOdds && typeof pc0.drawOdds === 'object' ? Object.keys(pc0.drawOdds) : null,
    },
    raw: {
      venue: Boolean(s.gameInfo?.venue),
      venueCity: Boolean(s.gameInfo?.venue?.address?.city),
      grass: s.gameInfo?.venue?.grass ?? null,
      // Does the summary say indoor itself? `grass` is the SURFACE (false = artificial turf or a rink), which says nothing about a roof (the extractor reads it only for basketball).
      venueKeys: s.gameInfo?.venue && typeof s.gameInfo.venue === 'object' ? Object.keys(s.gameInfo.venue) : null,
      venueIndoor: s.gameInfo?.venue?.indoor ?? null,
      pickcenter: count(s.pickcenter),
      odds: count(s.odds),
      leaders: count(s.leaders),
      injuries: count(s.injuries),
      seasonseries: count(s.seasonseries),
    },
    gio: {
      venue: g.venue,
      market: g.market ? { provider: g.market.provider, overUnder: g.market.overUnder, hasMoneyline: g.market.moneyline.away != null, impliedWinProb: g.market.impliedWinProb } : null,
      leaders: g.leaders.length,
      injuriesCount: g.context.injuriesCount,
      seasonSeriesSummary: g.context.seasonSeriesSummary,
    },
  }
}

// The five inputs the extractors read, as a list of the ones present.
// The route's scoreboard answer (relay fetchEspnRoof) for a game this probe found on a scoreboard: the venue's own boolean `indoor`, or a read that gave no flag.
export const roofOfScoreboard = m => (typeof m?.venue?.indoor === 'boolean' ? { asked: true, ok: true, indoor: m.venue.indoor, reason: null } : { asked: true, ok: false, indoor: null, reason: 'no_flag' })

export const present = d => ['venue', 'pickcenter', 'leaders', 'injuries', 'seasonseries'].filter(k => (typeof d.raw[k] === 'boolean' ? d.raw[k] : (d.raw[k] ?? 0) > 0))

// A control is read across the variants that answered 200: the positive must show venue, pickcenter and leaders in at least one; the negative must show none in any.
export function controlsOk(results) {
  const rows = []
  for (const t of results) {
    if (!t.role) continue
    const answered = t.reads.filter(r => r.status === 200 && r.described)
    if (t.role === 'positive') {
      const seen = answered.some(r => ['venue', 'pickcenter', 'leaders'].every(k => present(r.described).includes(k)))
      rows.push({ role: 'positive', ok: seen, why: seen ? 'the fields the sweep saw are visible to this probe' : 'the probe cannot see fields that the sweep says exist for this NBA event' })
    } else {
      const seen = answered.some(r => present(r.described).length > 0)
      rows.push({ role: 'negative', ok: !seen, why: seen ? 'an event that does not exist showed fields' : 'no fields for an event that does not exist' })
    }
  }
  return rows
}

async function read(url, headers, sport, fetchImpl = fetch, roof = null) {
  try {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30000) })
    const text = await res.text()
    let described = null
    let parseError = null
    if (res.status === 200) { try { described = describe(JSON.parse(text), sport, roof) } catch (e) { parseError = String(e.message).slice(0, 80) } }
    return { status: res.status, bytes: text.length, described, parseError, bodyStart: res.status === 200 ? undefined : text.slice(0, 100) }
  } catch (e) { return { status: 0, bytes: 0, described: null, parseError: `network: ${e.message}` } }
}

// One scoreboard day, read bare (the same host and no headers as the summary's `bare` read, which answered 200 from a runner on 2026-12-16). A board that does not answer is
// reported with its status; there is no second host to ask in its place.
async function readBoard(date, spec, fetchImpl) {
  const url = `${ESPN}/hockey/nhl/scoreboard?dates=${date}`
  try {
    const res = await fetchImpl(url, { headers: {}, signal: AbortSignal.timeout(30000) })
    const text = await res.text()
    if (res.status !== 200) return { date, status: res.status, events: 0, venues: [], matches: [], bodyStart: text.slice(0, 100) }
    try { return { date, status: 200, ...pickEvents(JSON.parse(text), spec) } } catch (e) { return { date, status: 200, events: 0, venues: [], matches: [], parseError: String(e.message).slice(0, 80) } }
  } catch (e) { return { date, status: 0, events: 0, venues: [], matches: [], parseError: `network: ${e.message}` } }
}

// The probe's whole read, with the network and the pause injected so the self-test can run it (the live run passes the global fetch and 400 ms).
export async function run({ fetchImpl = fetch, pauseMs = 400 } = {}) {
  const pause = () => new Promise(r => setTimeout(r, pauseMs))
  // 1. Discovery: the ESPN event ids of the outdoor NHL games, and the two controls of the discovery itself.
  const discoveries = []
  const found = []
  for (const spec of DISCOVER) {
    const boards = []
    for (const date of spec.dates) { boards.push(await readBoard(date, spec, fetchImpl)); await pause() }
    const matches = []
    for (const b of boards) for (const m of b.matches) if (!matches.some(x => x.id === m.id)) matches.push({ ...m, date: m.date })
    discoveries.push({ label: spec.label, role: spec.role, dates: spec.dates, boards, matches })
    if (matches.length === 1 && (spec.role === 'past' || spec.role === 'upcoming')) {
      found.push({ label: spec.label, path: 'hockey/nhl', event: matches[0].id, sport: 'nhl', discover: spec.label, outdoor: true, scoreboard: matches[0] })
    }
  }
  const results = []
  for (const t of [...TARGETS, ...found]) {
    const direct = `${ESPN}/${t.path}/summary?event=${t.event}`
    const via = `${RELAY}/espn-summary/sports/${t.path}/summary?event=${t.event}`
    const reads = []
    const roof = t.scoreboard ? roofOfScoreboard(t.scoreboard) : null
    for (const [variant, url, headers] of [['bare', direct, {}], ['headers', direct, HEADERS], ['relay', via, {}]]) {
      reads.push({ variant, ...(await read(url, headers, t.sport, fetchImpl, roof)) })
      await pause()
    }
    results.push({ ...t, reads })
  }
  const controls = controlsOk(results)
  const problems = discoveryProblems(discoveries, results)
  const lines = []
  lines.push(`ESPN summary probe for the GIO extractors, from a runner at ${new Date().toISOString()}`)
  const nSoccer = results.filter(t => t.soccer).length
  const outdoor = DISCOVER.filter(d => d.role === 'past' || d.role === 'upcoming')
  const outdoorFound = discoveries.filter(d => (d.role === 'past' || d.role === 'upcoming') && d.matches.length === 1).length
  lines.push(`Coverage: ${nSoccer} of ${SOCCER_ENTRIES} soccer-pathed entries of V2_LEAGUES (18 with sport soccer, plus wc26; the 4 without a game in the sweep window are uclqual, europaqual, conferencequal, wc26), 1 NHL arena event, 4 football events (2 NFL, 2 CFB: turf venues whose roofs differ), ${outdoorFound} of ${outdoor.length} outdoor NHL games found on ESPN's scoreboard by venue (${outdoor.length - outdoorFound} not found: see "Outdoor NHL games" below), each read 3 ways, plus 2 controls and the discovery's 2 controls. The Worker's own bare fetch for soccer and hockey is not measured here.`)
  lines.push(`Controls: ${controls.map(c => `${c.role} ${c.ok ? 'OK' : 'BROKEN'} (${c.why})`).join('; ')}`)
  lines.push('')
  lines.push('Outdoor NHL games (found on ESPN\'s scoreboard by venue; the route serves hockey `venue.indoor` from the scoreboard venue\'s own `indoor` flag, never from `venue.grass`)')
  for (const d of discoveries) {
    lines.push(`  ${d.label} [${d.role}]: found ${d.matches.length}${d.boards.map(b => `; board ${b.date} HTTP ${b.status}, ${b.events} events`).join('')}`)
    for (const m of d.matches) lines.push(`    event ${m.id} "${m.name}" ${m.date} state ${m.state}; scoreboard venue ${m.venue ? `"${m.venue.fullName}" (${m.venue.city ?? '-'}) indoor ${m.venue.indoor}, keys ${m.venue.keys.join(',')}` : 'none'}`)
    if (d.matches.length === 0) for (const b of d.boards) lines.push(`    board ${b.date} venues: ${[...new Set(b.venues.filter(Boolean))].join(' | ') || (b.bodyStart ? JSON.stringify(b.bodyStart) : 'none')}`)
  }
  for (const t of results.filter(r => r.outdoor)) {
    const ok = t.reads.find(r => r.status === 200 && r.described)
    lines.push(`  READ ${t.label}: event ${t.event}: ${ok ? `ESPN summary venue "${ok.described.gio.venue.name}" grass ${ok.described.raw.grass}, own indoor ${ok.described.raw.venueIndoor}; scoreboard roof flag ${t.scoreboard?.venue?.indoor ?? null}; the route would serve venue.indoor ${ok.described.gio.venue.indoor}` : 'no read answered 200'}`)
  }
  for (const p of problems) lines.push(`  PROBLEM: ${p}`)
  lines.push('')
  for (const t of results) {
    lines.push(`${t.label}  ${t.path}  event ${t.event}`)
    for (const r of t.reads) {
      if (!r.described) { lines.push(`  ${r.variant.padEnd(8)} HTTP ${r.status}${r.parseError ? ` (${r.parseError})` : ''}${r.bodyStart ? ` body: ${JSON.stringify(r.bodyStart)}` : ''}`); continue }
      const d = r.described
      lines.push(`  ${r.variant.padEnd(8)} HTTP ${r.status}, ${r.bytes} bytes; GIO inputs present: ${present(d).join(', ') || 'none'}; odds[] ${d.raw.odds ?? '-'}; venue.grass ${d.raw.grass}; venue.indoor ${d.raw.venueIndoor}`)
      lines.push(`           would serve: venue ${d.gio.venue.name ?? '-'} / ${d.gio.venue.city ?? '-'} / indoor ${d.gio.venue.indoor}; market ${d.gio.market ? `${d.gio.market.provider} o/u ${d.gio.market.overUnder} ml ${d.gio.market.hasMoneyline}` : 'null'}; leaders ${d.gio.leaders}; injuries ${JSON.stringify(d.gio.injuriesCount)}; series ${d.gio.seasonSeriesSummary ? 'yes' : 'no'}`)
      if (r.variant === 'bare') {
        lines.push(`           venue keys: ${d.raw.venueKeys ? d.raw.venueKeys.join(',') : 'none'}`)
        lines.push(`           price block keys: ${d.shape.pickcenter0Keys ? d.shape.pickcenter0Keys.join(',') : 'none'}; ml away/home/draw(drawOdds)/draw(drawMoneyLine): ${d.shape.awayMl}/${d.shape.homeMl}/${d.shape.drawOddsMl}/${d.shape.drawMoneyLine}; drawOdds keys ${d.shape.drawOddsKeys ? d.shape.drawOddsKeys.join(',') : 'none'}; implied (lab list, sport ${t.sport}) ${d.gio.market ? JSON.stringify(d.gio.market.impliedWinProb) : 'null'}`)
        lines.push(`           top-level keys: ${d.topKeys.join(', ')}`)
      }
    }
  }
  return { text: lines.join('\n'), controls, discoveries, problems, results }
}

// The run's exit code: a broken control or any discovery problem fails it (its other rows then say nothing, or the question was not answered).
export const exitFor = (controls, problems) => (controls.some(c => !c.ok) || problems.length > 0 ? 1 : 0)

async function live(args) {
  const i = args.indexOf('--out')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const out = i >= 0 ? args[i + 1] : `outbox/espn-summary-gio-fields-${stamp}`
  const { text, controls, discoveries, problems, results } = await run()
  writeFileSync(`${out}.json`, JSON.stringify({ schema: 'field.espn-summary-gio-fields-probe.v2', measuredAt: new Date().toISOString(), controls, discoveries, problems, results }, null, 1))
  writeFileSync(`${out}.txt`, `${text}\n`)
  console.log(text)
  console.log(`\nwrote ${out}.json and ${out}.txt`)
  if (controls.some(c => !c.ok)) console.error('probe-espn-summary-gio-fields: a control is broken; the other rows say nothing')
  if (problems.length) console.error(`probe-espn-summary-gio-fields: ${problems.length} problem(s), the first: ${problems[0]}`)
  process.exit(exitFor(controls, problems))
}

async function selfTest() {
  const full = {
    gameInfo: { venue: { fullName: 'Arena', address: { city: 'Town', state: 'ST' }, grass: false } },
    pickcenter: [{ provider: { name: 'Book' }, details: 'A -3', overUnder: 220.5, awayTeamOdds: { moneyLine: 140, teamId: '1' }, homeTeamOdds: { moneyLine: -160, teamId: '2' } }],
    leaders: [{ team: { abbreviation: 'AAA' }, leaders: [{ name: 'points', leaders: [{ displayValue: '30', athlete: { displayName: 'P One' } }] }] }],
    injuries: [{ team: { id: '1' }, injuries: [{}, {}] }, { team: { id: '2' }, injuries: [{}] }],
    seasonseries: [{ summary: 'AAA leads 1-0' }],
  }
  const soccerLike = { gameInfo: { venue: { fullName: 'Ground', address: { city: 'Town' } } }, odds: [{ provider: { name: 'Book' } }], boxscore: {}, rosters: [] }
  // A stub of ESPN and the relay for the whole-run rows. Scoreboards: 20260102 holds an arena game only and 20260103 the loanDepot park game (id 9001: ESPN may date an evening game by
  // the next day, which is why each discovery reads two dates; its scoreboard says the venue is enclosed), 20260201 AND 20260202 the same Raymond James Stadium game (9002: one event on two boards is one
  // match; its scoreboard says the venue is open), the summaries of both say `grass` as asked, so the printed `indoor` can only follow the scoreboard,
  // 20261214 the known arena game of the discovery's own control, every other date nothing. Every summary is the full basketball-shaped body with `grass` as asked, except the negative
  // control's id (404). `listed` puts the 2026-12-31 game on its board (by default ESPN has not listed it). Breaks: `drop` empties a date's board, `status` answers a date with that HTTP status, `noVenue` serves those event ids without a venue.
  const stub = ({ grass = false, drop = [], status = {}, noVenue = [], listed = false } = {}) => async url => {
    const reply = (code, body) => ({ status: code, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
    const ev = (id, name, venue, indoor) => ({ id, name, date: '2026-01-02T01:00Z', status: { type: { state: 'post' } }, competitions: [{ venue: { fullName: venue, address: { city: 'X' }, indoor } }] })
    const m = /scoreboard\?dates=(\d{8})$/.exec(url)
    if (m) {
      if (status[m[1]]) return reply(status[m[1]], 'error')
      const boards = {
        20260102: [ev('9100', 'Other', 'Arena One', true)],
        20260103: [ev('9001', 'NYR at FLA', 'loanDepot park', true)],
        20260201: [ev('9002', 'BOS at TB', 'Raymond James Stadium', false)],
        20260202: [ev('9002', 'BOS at TB', 'Raymond James Stadium', false)],
        20261214: [ev('401892926', 'OTT at BUF', 'Arena Two', true)],
        20261231: listed ? [ev('9003', 'COL at UTAH', 'Rice-Eccles Stadium', false)] : [],
      }
      return reply(200, { events: drop.includes(m[1]) ? [] : boards[m[1]] ?? [] })
    }
    const e = /summary\?event=(\d+)$/.exec(url)
    if (!e) return reply(404, 'unrouted')
    if (e[1] === '999999999999') return reply(404, 'no such event')
    const body = JSON.parse(JSON.stringify(full))
    body.gameInfo.venue = noVenue.includes(e[1]) ? undefined : { fullName: `V ${e[1]}`, address: { city: 'X' }, grass }
    if (body.gameInfo.venue === undefined) delete body.gameInfo.venue
    return reply(200, body)
  }
  const rows = [
    ['P1 a full basketball-shaped summary shows all five inputs and every field the route would serve', () => {
      const d = describe(full, 'nba')
      return present(d).length === 5 && d.gio.venue.name === 'Arena' && d.gio.venue.city === 'Town' && d.gio.venue.indoor === true && d.gio.market?.provider === 'Book'
        && d.gio.market.overUnder === 220.5 && d.gio.leaders === 1 && d.gio.injuriesCount.away === 2 && d.gio.injuriesCount.home === 1 && d.gio.seasonSeriesSummary === 'AAA leads 1-0'
    }],
    ['P2 an empty summary shows none and serves nothing', () => { const d = describe({}); return present(d).length === 0 && d.gio.market === null && d.gio.leaders === 0 && d.gio.venue.name === null }],
    ['P3 a soccer-shaped summary with `odds` and no `pickcenter` is reported as that, and serves no market', () => {
      const d = describe(soccerLike)
      // raw.grass is null here (the summary has no `grass`), which the live output prints beside what the route would serve for `indoor`: null, because `indoor` needs a boolean `grass`
      // AND a basketball or hockey sport (gio-lib.mjs, relay gio-v1.js), so a venue WITHOUT `grass` says nothing.
      return d.raw.odds === 1 && d.raw.pickcenter === null && d.gio.market === null && present(d).join() === 'venue' && d.gio.venue.name === 'Ground' && d.raw.grass === null
    }],
    ['P4 null, a string and an array do not throw and show nothing', () => [null, 'x', [], 7].every(v => present(describe(v)).length === 0)],
    ['P8 the price block shape is reported: a draw price under drawOdds, under drawMoneyLine, and none', () => {
      const withDraw = describe({ pickcenter: [{ awayTeamOdds: { moneyLine: 200 }, homeTeamOdds: { moneyLine: 150 }, drawOdds: { moneyLine: 240 } }] }, 'epl').shape
      const flat = describe({ pickcenter: [{ awayTeamOdds: { moneyLine: 200 }, homeTeamOdds: { moneyLine: 150 }, drawMoneyLine: 240 }] }, 'epl').shape
      const none = describe({ pickcenter: [{ awayTeamOdds: { moneyLine: 200 }, homeTeamOdds: { moneyLine: 150 } }] }, 'epl').shape
      return withDraw.drawOddsMl === 240 && withDraw.drawOddsKeys.join() === 'moneyLine' && withDraw.drawMoneyLine === null && flat.drawMoneyLine === 240 && flat.drawOddsMl === null
        && none.drawOddsMl === null && none.drawMoneyLine === null && none.drawOddsKeys === null && none.pickcenter0Keys.join() === 'awayTeamOdds,homeTeamOdds'
    }],
    ['P9 the draw share follows the draw PRICE, not the sport (the relay rule since 2026-12-15): a price block with a draw price gives a draw share for any sport, one without gives none', () => {
      const withDraw = { pickcenter: [{ awayTeamOdds: { moneyLine: 200 }, homeTeamOdds: { moneyLine: 150 }, drawOdds: { moneyLine: 240 } }] }
      const noDraw = { pickcenter: [{ awayTeamOdds: { moneyLine: 200 }, homeTeamOdds: { moneyLine: 150 } }] }
      return ['epl', 'x', 'nba'].every(sp => describe(withDraw, sp).gio.market.impliedWinProb.draw != null && describe(noDraw, sp).gio.market.impliedWinProb.draw === null)
    }],
    ['P12 the sport reaches the assembler for `indoor`: grass false is indoor for a basketball key, hockey follows only the roof answer (the surface alone gives null), and a football, a baseball, a soccer and an unknown key give null', () => {
      const body = { gameInfo: { venue: { fullName: 'V', grass: false } } }
      const roof = i => ({ asked: true, ok: true, indoor: i, reason: null })
      return describe(body, 'nba').gio.venue.indoor === true && describe(body, 'nhl').gio.venue.indoor === null
        && describe(body, 'nhl', roof(false)).gio.venue.indoor === false && describe(body, 'nhl', roof(true)).gio.venue.indoor === true
        && ['nfl', 'cfb', 'mlb', 'epl', 'x'].every(sp => describe(body, sp, roof(true)).gio.venue.indoor === null)
    }],
    ['P20 roofOfScoreboard: a boolean flag on the scoreboard venue is the answer, anything else (no flag, a text, no venue, no game) is an answer with no flag', () => {
      const m = i => ({ venue: { indoor: i } })
      const a = roofOfScoreboard(m(true)), b = roofOfScoreboard(m(false))
      return a.ok && a.indoor === true && b.ok && b.indoor === false && [m(undefined), m('yes'), m(null), {}, null, undefined].every(x => { const r = roofOfScoreboard(x); return r.asked && !r.ok && r.indoor === null && r.reason === 'no_flag' })
    }],
    ['P10 the target list has 15 soccer events, one per competition, every one under soccer/, and no event id appears twice', () =>
      TARGETS.filter(t => t.soccer).length === 15 && new Set(TARGETS.filter(t => t.soccer).map(t => t.sport)).size === 15 && TARGETS.filter(t => t.soccer).every(t => t.path.startsWith('soccer/'))
      && new Set(TARGETS.map(t => t.event)).size === TARGETS.length],
    ['P11 the venue keys and an own `indoor` are reported apart from `grass`', () => {
      const a = describe({ gameInfo: { venue: { fullName: 'V', grass: false, indoor: false } } }).raw
      const b = describe({ gameInfo: { venue: { fullName: 'V', grass: false } } }).raw
      return a.venueIndoor === false && a.venueKeys.join() === 'fullName,grass,indoor' && b.venueIndoor === null && b.grass === false && describe({}).raw.venueKeys === null
    }],
    ['P5 a positive control that shows nothing is BROKEN', () => controlsOk([{ role: 'positive', reads: [{ status: 200, described: describe({}) }] }])[0].ok === false],
    ['P6 a positive control that shows the fields is OK, and one 200 among three reads is enough', () => controlsOk([{ role: 'positive', reads: [{ status: 403 }, { status: 200, described: describe(full) }, { status: 500 }] }])[0].ok === true],
    ['P7 a negative control that shows fields is BROKEN; one that is a 404 is OK', () => controlsOk([{ role: 'negative', reads: [{ status: 200, described: describe(full) }] }])[0].ok === false
      && controlsOk([{ role: 'negative', reads: [{ status: 404 }] }])[0].ok === true],
    ['P13 pickEvents names the event by venue or by id, lists every venue it saw, and reads the scoreboard\'s own `indoor`', () => {
      const b = { events: [
        { id: 7, name: 'A at B', date: 'd', status: { type: { state: 'pre' } }, competitions: [{ venue: { fullName: 'Rice-Eccles Stadium', address: { city: 'Salt Lake City' }, indoor: false } }] },
        { id: '8', competitions: [{ venue: { fullName: 'Arena' } }] },
        { id: '9', competitions: [] },
      ] }
      const byVenue = pickEvents(b, { venue: /Rice-?Eccles/i })
      const byId = pickEvents(b, { id: 8 })
      const none = pickEvents(b, { venue: /nowhere/ })
      return byVenue.matches.length === 1 && byVenue.matches[0].id === '7' && byVenue.matches[0].state === 'pre' && byVenue.matches[0].venue.indoor === false && byVenue.matches[0].venue.city === 'Salt Lake City'
        && byVenue.matches[0].venue.keys.join() === 'fullName,address,indoor' && byId.matches.length === 1 && byId.matches[0].id === '8' && byId.matches[0].venue.indoor === null
        && none.matches.length === 0 && byVenue.events === 3 && byVenue.venues.join('|') === 'Rice-Eccles Stadium|Arena|'
    }],
    ['P14 pickEvents finds two when two match, and a malformed board or a spec naming nothing finds none and does not throw', () => {
      const two = pickEvents({ events: [{ id: '1', competitions: [{ venue: { fullName: 'A Park' } }] }, { id: '2', competitions: [{ venue: { fullName: 'B Park' } }] }] }, { venue: /Park/ })
      const board = { events: [{ id: '1', competitions: [{ venue: { fullName: 'A Park' } }] }] }
      return two.matches.length === 2 && [null, 7, 'x', {}, { events: 'x' }, { events: [null, 7, {}, { competitions: 'x' }] }, []].every(b => pickEvents(b, { venue: /Park/ }).matches.length === 0)
        && pickEvents(board, {}).matches.length === 0 && pickEvents(board, { venue: 'Park' }).matches.length === 0
    }],
    ['P15 the discovery list: three outdoor games on two dates each and one control of each kind; each venue pattern matches the venue the NHL names and the controls are not the outdoor games', () => {
      const games = DISCOVER.filter(d => d.role === 'past' || d.role === 'upcoming')
      const named = ['loanDepot park', 'Raymond James Stadium', 'Rice-Eccles Stadium']
      return games.length === 3 && DISCOVER.length === 5 && new Set(DISCOVER.map(d => d.label)).size === 5 && DISCOVER.every(d => d.dates.length === 2 && d.dates.every(x => /^\d{8}$/.test(x)))
        && games.every((d, i) => d.venue instanceof RegExp && !d.venue.global && !d.venue.sticky && d.venue.test(named[i]) && named.filter(n => d.venue.test(n)).length === 1)
        && DISCOVER.filter(d => d.role === 'positive').length === 1 && DISCOVER.filter(d => d.role === 'negative').length === 1
        && TARGETS.some(t => t.event === DISCOVER.find(d => d.role === 'positive').id) && !named.some(n => DISCOVER.find(d => d.role === 'negative').venue.test(n))
    }],
    ['P16 discoveryProblems: each broken control, a missing or doubled past game, a blind summary and an unanswered scoreboard is a problem, and an upcoming game ESPN has not listed is not', () => {
      const mk = (role, n, status = 200) => ({ label: role, role, boards: [{ date: '20260102', status }], matches: Array.from({ length: n }, () => ({ id: '1' })) })
      const seen = [{ discover: 'past', reads: [{ status: 200, described: { raw: { venue: true } } }] }]
      const blind = [{ discover: 'past', reads: [{ status: 200, described: { raw: { venue: false } } }] }]
      const count = (d, r = []) => discoveryProblems(d, r).length
      return count([mk('positive', 1), mk('negative', 0), mk('past', 1), mk('upcoming', 0), mk('upcoming', 1)], seen) === 0
        && count([mk('positive', 0)]) === 1 && count([mk('negative', 1)]) === 1 && count([mk('past', 0)]) === 1 && count([mk('past', 2)]) === 1
        && count([mk('upcoming', 2)]) === 1 && count([mk('upcoming', 0, 500)]) === 1 && count([mk('past', 1)], blind) === 1 && count([mk('past', 1)]) === 1
    }],
    ['P17 the whole run on a stub of ESPN: both past games are found by venue and read three ways, the 12-31 game is reported as not listed, the controls hold, and what the route would serve is printed', async () => {
      const r = await run({ fetchImpl: stub({ grass: false }), pauseMs: 0 })
      const out = r.results.filter(t => t.outdoor)
      return r.problems.length === 0 && r.controls.every(c => c.ok) && out.map(t => t.event).join() === '9001,9002' && out.every(t => t.reads.length === 3 && t.reads.every(x => x.status === 200))
        && r.results.length === TARGETS.length + 2 && r.text.includes('2 of 3 outdoor NHL games found') && r.text.includes('found 0; board 20261231 HTTP 200, 0 events')
        && r.text.includes('event 9001: ESPN summary venue "V 9001" grass false') && /event 9001: .*scoreboard roof flag true; the route would serve venue\.indoor true/.test(r.text)
        && /event 9002: .*grass false.*scoreboard roof flag false; the route would serve venue\.indoor false/.test(r.text) && !r.text.includes('PROBLEM')
    }],
    ['P18 the 12-31 game is read once ESPN lists it; the same run with grass true prints the same indoor for both games (the surface is not read); and each of three breaks of the stub (a missing board, an unanswered board, an event without a venue) is a problem and not a pass', async () => {
      const grass = await run({ fetchImpl: stub({ grass: true }), pauseMs: 0 })
      const noBoard = await run({ fetchImpl: stub({ drop: ['20260201', '20260202'] }), pauseMs: 0 })
      const http500 = await run({ fetchImpl: stub({ status: { 20260102: 500 } }), pauseMs: 0 })
      const noVenue = await run({ fetchImpl: stub({ noVenue: ['9002'] }), pauseMs: 0 })
      const listed = await run({ fetchImpl: stub({ listed: true }), pauseMs: 0 })
      return listed.problems.length === 0 && listed.results.filter(t => t.outdoor).map(t => t.event).join() === '9001,9002,9003' && listed.text.includes('3 of 3 outdoor NHL games found')
        && grass.problems.length === 0 && /event 9001: .*grass true.*scoreboard roof flag true; the route would serve venue\.indoor true/.test(grass.text) && /event 9002: .*grass true.*scoreboard roof flag false; the route would serve venue\.indoor false/.test(grass.text)
        && noBoard.problems.some(p => p.includes('Stadium Series') && p.includes('found 0 events')) && noBoard.results.filter(t => t.outdoor).length === 1
        && http500.problems.some(p => p.includes('20260102') && p.includes('HTTP 500'))
        && noVenue.problems.some(p => p.includes('9002') && p.includes('showed a venue'))
    }],
    ['P19 the exit code is 1 for a broken control and for any discovery problem, and 0 only for neither', () => exitFor([{ ok: true }], []) === 0 && exitFor([{ ok: true }, { ok: false }], []) === 1
      && exitFor([{ ok: true }], ['p']) === 1 && exitFor([{ ok: false }], ['p']) === 1 && exitFor([], []) === 0],
  ]
  let red = 0
  for (const [name, fn] of rows) {
    let ok = false
    try { ok = (await fn()) === true } catch { ok = false }
    if (!ok) red++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  }
  console.log(`probe-espn-summary-gio-fields self-test ${red ? 'FAIL' : 'PASS'} (${rows.length - red} of ${rows.length} rows)`)
  process.exit(red ? 1 : 0)
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) await selfTest()
  else if (args.includes('--live')) await live(args)
  else { console.error('usage: probe-espn-summary-gio-fields.mjs --self-test | --live [--out base]'); process.exit(2) }
}
