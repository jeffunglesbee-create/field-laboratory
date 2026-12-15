#!/usr/bin/env node
// probe-gio-source-recon.mjs: what do NHL's own endpoints and BSD actually hold, and can an NHL slate game be tied to its archive and ESPN twins without a name-resolver?
//
// Phase 1 of the "GIO Source Resilience and Sport-Independent Game Identity" handoff of 2026-12-15 (field-relay-nba outbox/cc-session-2026-12-15-gio-source-resilience-findings.md).
// Nothing here is a build: it reads, counts and prints, and the findings document cites the printed inventories rather than anything written from memory.
//
// Four reads, each run from a GitHub runner (this sandbox cannot reach api-web.nhle.com, ESPN or *.workers.dev):
//   A. NHL gamecenter (landing, boxscore, play-by-play, right-rail) for the games the relay's NHL slate names, read BOTH through the relay's /nhl/* proxy (the Worker's own
//      egress, which is the one that matters) AND directly from api-web.nhle.com. Each body is reduced to its key-path inventory (arrays folded to `[]`, depth <= 5), so
//      what the payload CARRIES is a printed fact. A final, a second final and one not-yet-final game; a nonexistent game id is the negative control.
//   B. NHL identity: the relay's slate for each of the last N dates (does the game carry an ESPN id? what team fields?) against ESPN's own NHL scoreboard for the same dates.
//      Three mapping-free-or-data-driven join keys are tried and counted: home+away abbreviation, home+away diacritic-folded full name, and home+away team NICKNAME
//      (last word, folded). Each reports unique / ambiguous / none, and the raw abbreviation pairs that differ are printed, so no abbreviation table is written from memory.
//   C. BSD events by date, through the relay's /bsd/events/by-date (the cache the join already uses): the key inventory of an event row (is there a venue NAME? or only venue_id?).
//   D. The relay's own pure soccer join (src/bsd-game-join.js, imported from a checkout, not copied) applied to the SLATE's soccer games: how many slate games the strict rule
//      joins, and whether the slate's `league` label is one the join accepts (BSD_SOCCER_SPORTS holds the archive's labels).
//
// Controls (a broken control makes the run exit 1): A positive = a final's landing must carry homeTeam; A negative = a nonexistent game must not answer 200; B negative =
// a deliberately swapped home/away pair must not join; D positive = the join must join at least one slate game or the probe is blind (a day with no soccer slate is reported, not hidden).
// Coverage is printed where the verdict is (Rule 91): dates asked, dates answered, games, joins.
//
//   node scripts/probe-gio-source-recon.mjs --self-test
//   node scripts/probe-gio-source-recon.mjs --live --relay-src .relay-src [--out outbox/gio-source-recon-<stamp>]
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { addDays, etToday, SLUGS } from './gio-breadth-sweep-lib.mjs'

export const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
export const NHL = 'https://api-web.nhle.com'
export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
// field-relay-nba src/index.js NHL_HEADERS, read 2026-12-15: the headers the Worker sends api-web.nhle.com.
export const NHL_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://www.nhl.com/', Origin: 'https://www.nhl.com', Accept: 'application/json',
}
export const ENDPOINTS = ['landing', 'boxscore', 'play-by-play', 'right-rail']
export const BACK_DAYS = 8
export const NON_SOCCER = ['nba', 'nhl', 'mlb', 'wnba', 'pga', 'afl', 'aflw', 'atp', 'wta', 'nfl', 'cfb', 'cbb']
export const SOCCER_SLUGS = SLUGS.filter(s => !NON_SOCCER.includes(s))

// ---- pure helpers (the self-test covers these) -------------------------------------------------------------------------------------------------------------------

/** Key-path inventory: path -> sorted list of the types seen there. Arrays fold to `[]` (their elements merge). Depth-capped; the cap is reported, never silent. */
export function inventory(value, { maxDepth = 5, cap = 900 } = {}) {
  const seen = new Map()
  let truncatedByCap = false
  let truncatedByDepth = false
  const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
  const add = (p, t) => {
    if (!seen.has(p)) {
      if (seen.size >= cap) { truncatedByCap = true; return }
      seen.set(p, new Set())
    }
    seen.get(p).add(t)
  }
  const walk = (v, p, depth) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (depth >= maxDepth) { truncatedByDepth = true; return }
      for (const [k, x] of Object.entries(v)) {
        const q = p ? `${p}.${k}` : k
        add(q, typeOf(x))
        walk(x, q, depth + 1)
      }
    } else if (Array.isArray(v)) {
      if (depth >= maxDepth) { truncatedByDepth = true; return }
      for (const x of v) {
        const q = `${p}[]`
        add(q, typeOf(x))
        walk(x, q, depth + 1)
      }
    }
  }
  walk(value, '', 0)
  return { paths: Object.fromEntries([...seen].map(([k, s]) => [k, [...s].sort()])), truncatedByCap, truncatedByDepth }
}

export function has(obj, dotted) {
  let v = obj
  for (const k of dotted.split('.')) {
    if (v == null || typeof v !== 'object') return false
    v = v[k]
  }
  return v !== undefined && v !== null
}

/** A diacritic-folded lowercase alphanumeric key: "Montréal Canadiens" and "Montreal Canadiens" are one key. */
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const nickname = s => fold(String(s ?? '').trim().split(/\s+/).slice(-1)[0] ?? '')

export const KEYS = {
  abbr: g => [String(g.homeAbbr ?? '').toUpperCase(), String(g.awayAbbr ?? '').toUpperCase()],
  fullName: g => [fold(g.homeName), fold(g.awayName)],
  nickname: g => [nickname(g.homeName), nickname(g.awayName)],
}

/** Join every `a` game to the `b` games by one key function. Orientation matters (home v away): the unmatched ones are reported, never retried reversed. */
export function crosswalk(a, b, keyName) {
  const f = KEYS[keyName]
  const index = new Map()
  for (const g of b) {
    const k = f(g).join('|')
    if (f(g).some(x => !x)) continue
    index.set(k, [...(index.get(k) ?? []), g])
  }
  const rows = a.map(g => {
    const parts = f(g)
    if (parts.some(x => !x)) return { id: g.id, how: 'no-key' }
    const hits = index.get(parts.join('|')) ?? []
    return { id: g.id, how: hits.length === 1 ? 'unique' : hits.length === 0 ? 'none' : 'ambiguous', twin: hits.length === 1 ? hits[0].id : null, key: parts.join('|') }
  })
  const n = h => rows.filter(r => r.how === h).length
  return { key: keyName, asked: a.length, unique: n('unique'), ambiguous: n('ambiguous'), none: n('none'), noKey: n('no-key'), rows }
}

/** Abbreviation pairs that exist on one side and not the other: the facts a mapping table would have to be built from. */
export function abbrDiff(a, b) {
  const sa = new Set(a.flatMap(g => [g.homeAbbr, g.awayAbbr]).filter(Boolean).map(x => String(x).toUpperCase()))
  const sb = new Set(b.flatMap(g => [g.homeAbbr, g.awayAbbr]).filter(Boolean).map(x => String(x).toUpperCase()))
  return { onlyNhle: [...sa].filter(x => !sb.has(x)).sort(), onlyEspn: [...sb].filter(x => !sa.has(x)).sort(), shared: [...sa].filter(x => sb.has(x)).length }
}

/** Minute-granular instant: "2026-12-16T00:00Z" and "2026-12-16T00:00:00Z" are the same minute. null when it does not parse. */
export function minuteOf(v) {
  const t = Date.parse(v ?? '')
  return Number.isNaN(t) ? null : Math.floor(t / 60000)
}

/** The archive twins of one NHL slate game, by the two ways the archive holds an NHL game (read from D1 2026-12-15): a row the GameDO wrote, whose espn_event_id column
 *  holds the NHL game id itself and whose names are full; and a row the 10:00 cron wrote from ESPN's scoreboard, whose espn_event_id is ESPN's own 9-digit id and whose
 *  names are nicknames. The nickname twin is matched on the ARCHIVE DATE (the slate's date) and on the full name ENDING with the row's nickname, for both teams. */
export function archiveTwins(game, rows) {
  const nhl = rows.filter(r => /^nhl$/i.test(String(r.sport ?? '')) && r.date === game.date)
  const byId = nhl.filter(r => String(r.espn_event_id ?? '') === String(game.nhleGameId))
  const byName = nhl.filter(r => String(r.espn_event_id ?? '') !== String(game.nhleGameId) && fold(r.home) && fold(r.away)
    && fold(game.homeName).endsWith(fold(r.home)) && fold(game.awayName).endsWith(fold(r.away)))
  const startAgrees = byName.length === 1 && byName[0].start_time ? minuteOf(byName[0].start_time) === minuteOf(game.start) : null
  return {
    nhleKeyed: byId.length === 1 ? byId[0].id : byId.length === 0 ? null : 'ambiguous',
    nhleKeyedRows: byId.length,
    espnKeyed: byName.length === 1 ? byName[0].id : byName.length === 0 ? null : 'ambiguous',
    espnKeyedRows: byName.length,
    espnEventId: byName.length === 1 ? String(byName[0].espn_event_id) : null,
    startAgrees,
  }
}

// ---- reads -------------------------------------------------------------------------------------------------------------------------------------------------------

export async function get(url, headers = {}, ms = 20000) {
  const t0 = Date.now()
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) })
    const text = await r.text()
    let body = null
    try { body = JSON.parse(text) } catch { body = null }
    return { url, status: r.status, ms: Date.now() - t0, bytes: text.length, json: body !== null, body, contentType: r.headers.get('content-type'), xCache: r.headers.get('x-cache') }
  } catch (e) {
    return { url, status: 0, ms: Date.now() - t0, bytes: 0, json: false, body: null, error: String(e.message ?? e) }
  }
}
const pause = ms => new Promise(r => setTimeout(r, ms))

export function slateToRow(g) {
  return {
    id: g.id, nhleGameId: g.nhleGameId ?? null, espnEventId: g.espnEventId ?? null, state: g.state, start: g.start ?? null, league: g.league ?? null, sport: g.sport ?? null,
    homeName: g.home?.name ?? null, awayName: g.away?.name ?? null, homeAbbr: g.home?.abbr ?? null, awayAbbr: g.away?.abbr ?? null,
    homeKeys: g.home ? Object.keys(g.home) : [], gameKeys: Object.keys(g),
  }
}

export function espnToRow(e) {
  const comp = e.competitions?.[0]
  const h = comp?.competitors?.find(c => c.homeAway === 'home')?.team
  const a = comp?.competitors?.find(c => c.homeAway === 'away')?.team
  return {
    id: e.id, start: e.date ?? null, state: e.status?.type?.state ?? null,
    homeName: h?.displayName ?? null, awayName: a?.displayName ?? null, homeAbbr: h?.abbreviation ?? null, awayAbbr: a?.abbreviation ?? null,
    homeTeamId: h?.id ?? null, awayTeamId: a?.id ?? null,
  }
}

const NHL_HYPOTHESES = {
  landing: ['venue.default', 'venueLocation.default', 'gameState', 'gameScheduleState', 'startTimeUTC', 'clock.timeRemaining', 'periodDescriptor.number', 'homeTeam.score', 'awayTeam.score',
    'homeTeam.sog', 'summary.threeStars', 'summary.scoring', 'summary.shotsByPeriod', 'summary.teamGameStats', 'summary.seasonSeries', 'summary.penalties', 'tvBroadcasts', 'matchup'],
  boxscore: ['gameState', 'venue.default', 'homeTeam.score', 'playerByGameStats.homeTeam.forwards', 'playerByGameStats.homeTeam.goalies', 'summary', 'gameOutcome'],
  'play-by-play': ['gameState', 'venue.default', 'plays', 'rosterSpots', 'homeTeam.score', 'clock.timeRemaining'],
  'right-rail': ['seasonSeries', 'seasonSeriesWins', 'linescore', 'shotsByPeriod', 'teamGameStats', 'gameInfo.referees', 'gameInfo.scratches', 'gameVideo', 'gameReports'],
}

async function readGamecenter(id, viaRelay) {
  const out = {}
  for (const ep of ENDPOINTS) {
    const url = viaRelay ? `${RELAY}/nhl/v1/gamecenter/${id}/${ep}` : `${NHL}/v1/gamecenter/${id}/${ep}`
    const r = await get(url, viaRelay ? {} : NHL_HEADERS)
    const inv = r.body && typeof r.body === 'object' ? inventory(r.body) : null
    out[ep] = {
      url, status: r.status, bytes: r.bytes, ms: r.ms, error: r.error ?? null, xCache: r.xCache ?? null,
      topKeys: r.body && typeof r.body === 'object' ? Object.keys(r.body) : null,
      hypotheses: r.body && typeof r.body === 'object' ? Object.fromEntries(NHL_HYPOTHESES[ep].map(p => [p, has(r.body, p)])) : null,
      pathCount: inv ? Object.keys(inv.paths).length : null, truncatedByCap: inv?.truncatedByCap ?? null, truncatedByDepth: inv?.truncatedByDepth ?? null,
      paths: inv?.paths ?? null,
      // Three scalars, read where the identity question needs them: the venue name and the teams' abbreviations and ids.
      scalars: r.body ? { venue: r.body.venue?.default ?? null, venueLocation: r.body.venueLocation?.default ?? null, gameState: r.body.gameState ?? null, startTimeUTC: r.body.startTimeUTC ?? null,
        homeAbbrev: r.body.homeTeam?.abbrev ?? null, awayAbbrev: r.body.awayTeam?.abbrev ?? null, homeId: r.body.homeTeam?.id ?? null, awayId: r.body.awayTeam?.id ?? null } : null,
    }
    await pause(400)
  }
  return out
}

export async function readSlates(today) {
  const dates = Array.from({ length: BACK_DAYS + 1 }, (_, i) => addDays(today, -BACK_DAYS + i))
  const nhle = []; const espn = []; const perDate = []
  for (const d of dates) {
    const s = await get(`${RELAY}/v2/games?sport=nhl&date=${d}`)
    const sg = Array.isArray(s.body?.games) ? s.body.games.map(slateToRow) : []
    const compact = d.replace(/-/g, '')
    const e = await get(`${ESPN}/hockey/nhl/scoreboard?dates=${compact}`)
    const eg = Array.isArray(e.body?.events) ? e.body.events.map(espnToRow) : []
    nhle.push(...sg.map(g => ({ ...g, date: d })))
    espn.push(...eg.map(g => ({ ...g, date: d })))
    perDate.push({ date: d, slateStatus: s.status, slateGames: sg.length, espnStatus: e.status, espnGames: eg.length })
    await pause(400)
  }
  return { dates, nhle, espn, perDate }
}

export function pickGames(nhle) {
  const finals = nhle.filter(g => g.state === 'final' && g.nhleGameId).sort((a, b) => String(b.start).localeCompare(String(a.start)))
  const notFinal = nhle.filter(g => g.state !== 'final' && g.nhleGameId).sort((a, b) => String(a.start).localeCompare(String(b.start)))
  return { final1: finals[0] ?? null, final2: finals[1] ?? null, open: notFinal[0] ?? null }
}

async function readArchive(dates) {
  const rows = []; const perDate = []
  for (const d of dates) {
    const r = await get(`${RELAY}/archive/date/${d}`)
    const g = Array.isArray(r.body?.games) ? r.body.games : []
    rows.push(...g)
    perDate.push({ date: d, status: r.status, rows: g.length, nhl: g.filter(x => /^nhl$/i.test(String(x.sport ?? ''))).length })
    await pause(300)
  }
  return { rows, perDate }
}

async function readBsd(today) {
  const days = [addDays(today, -2), addDays(today, -1), today]
  const perDay = []; const events = []
  for (const d of days) {
    let offset = 0; let count = null; let pages = 0; let status = 0
    for (; pages < 6; pages++) {
      const r = await get(`${RELAY}/bsd/events/by-date?date=${d}&offset=${offset}&limit=50`)
      status = r.status
      if (!r.body || !Array.isArray(r.body.results)) break
      count = r.body.count ?? count
      events.push(...r.body.results.map(e => ({ ...e, _day: d })))
      offset += r.body.results.length
      if (r.body.results.length < 50 || (typeof count === 'number' && offset >= count)) { pages++; break }
      await pause(400)
    }
    perDay.push({ day: d, status, count, pages, read: offset })
  }
  return { perDay, events }
}

export function eventFieldReport(events) {
  const inv = {}
  for (const e of events) for (const k of Object.keys(e)) inv[k] = (inv[k] ?? 0) + 1
  return { events: events.length, fieldCounts: Object.fromEntries(Object.entries(inv).sort()), hasVenueName: events.some(e => e.venue || e.venue_name || e.stadium) }
}

async function soccerJoin(relaySrc, today, bsdEvents) {
  const mod = await import(pathToFileURL(`${relaySrc}/src/bsd-game-join.js`).href)
  const days = [addDays(today, -2), addDays(today, -1), today]
  const rows = []
  for (const slug of SOCCER_SLUGS) {
    for (const d of days) {
      const s = await get(`${RELAY}/v2/games?sport=${slug}&date=${d}`)
      for (const g of (Array.isArray(s.body?.games) ? s.body.games : [])) {
        const row = { sport: g.league, home: g.home?.name, away: g.away?.name, start_time: g.start ?? null }
        const labelAccepted = mod.BSD_SOCCER_SPORTS.includes(g.league)
        const j = mod.joinGameToBsd(row, bsdEvents)
        rows.push({ slug, date: d, id: g.id, espnEventId: g.espnEventId ?? null, league: g.league, labelAccepted, state: g.state, home: row.home, away: row.away, how: j.how, bsd_event_id: j.bsd_event_id })
      }
      await pause(250)
    }
  }
  return { rows, labels: mod.BSD_SOCCER_SPORTS }
}

// ---- self-test ---------------------------------------------------------------------------------------------------------------------------------------------

export function selfTest() {
  const results = []
  const row = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail })
  const inv = inventory({ a: { b: 1, c: [{ d: 'x' }, { d: 2, e: null }] }, f: [] })
  row('S1 inventory folds arrays and merges element types', inv.paths['a.c[].d'].join() === 'number,string' && inv.paths['a.c[].e'].join() === 'null', JSON.stringify(inv.paths))
  const deep = inventory({ a: { b: { c: { d: { e: { f: 1 } } } } } }, { maxDepth: 3 })
  row('S2 a depth cut is reported, not silent', deep.truncatedByDepth === true && !('a.b.c.d' in deep.paths), JSON.stringify(deep))
  row('S3 inventory cap is reported', inventory({ a: 1, b: 2, c: 3 }, { cap: 2 }).truncatedByCap === true)
  row('S4 has reads dotted paths and treats null as absent', has({ a: { b: 0 } }, 'a.b') && !has({ a: { b: null } }, 'a.b') && !has({ a: 1 }, 'a.b.c'))
  row('S5 fold joins an accented and an unaccented name', fold('Montréal Canadiens') === fold('Montreal Canadiens') && fold('Utah Mammoth') === 'utahmammoth')
  row('S6 nickname is the last word, folded', nickname('Boston Bruins') === 'bruins' && nickname('Bruins') === 'bruins')
  const A = [{ id: 'n1', homeAbbr: 'BOS', awayAbbr: 'OTT', homeName: 'Boston Bruins', awayName: 'Ottawa Senators' }, { id: 'n2', homeAbbr: 'NJD', awayAbbr: 'TBL', homeName: 'New Jersey Devils', awayName: 'Tampa Bay Lightning' }]
  const B = [{ id: 'e1', homeAbbr: 'BOS', awayAbbr: 'OTT', homeName: 'Boston Bruins', awayName: 'Ottawa Senators' }, { id: 'e2', homeAbbr: 'NJ', awayAbbr: 'TB', homeName: 'New Jersey Devils', awayName: 'Tampa Bay Lightning' }]
  const byAbbr = crosswalk(A, B, 'abbr'); const byName = crosswalk(A, B, 'fullName')
  row('S7 abbreviation join misses a pair spelled differently, and says none', byAbbr.unique === 1 && byAbbr.none === 1 && byAbbr.rows[1].how === 'none', JSON.stringify(byAbbr.rows))
  row('S8 full-name join recovers it', byName.unique === 2, JSON.stringify(byName.rows))
  const dup = crosswalk([A[0]], [B[0], { ...B[0], id: 'e9' }], 'abbr')
  row('S9 two twins are ambiguous, never the first of several', dup.ambiguous === 1 && dup.unique === 0 && dup.rows[0].twin === null, JSON.stringify(dup.rows))
  const swapped = crosswalk([{ ...A[0], homeAbbr: 'OTT', awayAbbr: 'BOS' }], B, 'abbr')
  row('S10 a swapped orientation does not join', swapped.none === 1, JSON.stringify(swapped.rows))
  row('S11 an empty key is no-key, not none', crosswalk([{ id: 'x', homeAbbr: '', awayAbbr: 'BOS' }], B, 'abbr').noKey === 1)
  const d = abbrDiff(A, B)
  row('S12 abbrDiff names the differing abbreviations on each side', d.onlyNhle.join() === 'NJD,TBL' && d.onlyEspn.join() === 'NJ,TB' && d.shared === 2, JSON.stringify(d))
  const pk = pickGames([
    { id: 'a', state: 'final', nhleGameId: 1, start: '2026-12-13T00:00:00Z' }, { id: 'b', state: 'final', nhleGameId: 2, start: '2026-12-14T00:00:00Z' },
    { id: 'c', state: 'pre', nhleGameId: 3, start: '2026-12-16T00:00:00Z' }, { id: 'd', state: 'pre', nhleGameId: 4, start: '2026-12-15T00:00:00Z' },
  ])
  row('S13 pickGames takes the latest final, the one before, and the earliest open game', pk.final1.id === 'b' && pk.final2.id === 'a' && pk.open.id === 'd', JSON.stringify(pk))
  const ef = eventFieldReport([{ id: 1, venue_id: 5 }, { id: 2, venue_id: 6, weather: {} }])
  row('S14 event field report counts presence and finds no venue name', ef.fieldCounts.venue_id === 2 && ef.fieldCounts.weather === 1 && ef.hasVenueName === false)
  const sr = slateToRow({ id: 'nhl:1', nhleGameId: 1, state: 'final', home: { name: 'Bruins', abbr: 'BOS' }, away: { name: 'Senators', abbr: 'OTT' } })
  row('S15 slateToRow reads the slate shape and reports a missing espnEventId as null', sr.espnEventId === null && sr.homeAbbr === 'BOS')
  const g1 = { id: 'nhl:2026020531', nhleGameId: 2026020531, date: '2026-12-14', homeName: 'Ottawa Senators', awayName: 'Buffalo Sabres', start: '2026-12-14T19:00:00Z' }
  const rows = [
    { id: 'NHL_2026-12-14_e401892926', sport: 'NHL', date: '2026-12-14', home: 'Senators', away: 'Sabres', espn_event_id: '401892926', start_time: '2026-12-14T19:00Z' },
    { id: 'nhl_2026-12-14_e2026020531', sport: 'nhl', date: '2026-12-14', home: 'Ottawa Senators', away: 'Buffalo Sabres', espn_event_id: '2026020531', start_time: null },
    { id: 'NHL_2026-12-14_e401892927', sport: 'NHL', date: '2026-12-14', home: 'Flyers', away: 'Panthers', espn_event_id: '401892927', start_time: '2026-12-15T00:00Z' },
  ]
  const t = archiveTwins(g1, rows)
  row('S16 both archive twins of one NHL game are found, each by its own rule', t.nhleKeyed === 'nhl_2026-12-14_e2026020531' && t.espnKeyed === 'NHL_2026-12-14_e401892926' && t.espnEventId === '401892926', JSON.stringify(t))
  row('S17 start_time is compared to the minute across the two spellings', t.startAgrees === true, JSON.stringify(t))
  row('S18 a row on another date is not a twin', archiveTwins({ ...g1, date: '2026-12-13' }, rows).espnKeyedRows === 0)
  row('S19 two rows that fit the same nickname pair are ambiguous, not the first', archiveTwins(g1, [...rows, { ...rows[0], id: 'dup' }]).espnKeyed === 'ambiguous')
  row('S20 the NHL-keyed twin is not also read as the nickname twin', archiveTwins(g1, [rows[1]]).espnKeyedRows === 0 && archiveTwins(g1, [rows[1]]).nhleKeyed === rows[1].id)
  row('S21 a swapped home/away pair has no nickname twin', archiveTwins({ ...g1, homeName: 'Buffalo Sabres', awayName: 'Ottawa Senators' }, rows).espnKeyedRows === 0)
  row('S22 a non-NHL row never twins an NHL game', archiveTwins(g1, [{ ...rows[0], sport: 'MLB' }]).espnKeyedRows === 0)
  row('S23 the same home team against a different visitor is no twin', archiveTwins({ ...g1, awayName: 'Toronto Maple Leafs' }, rows).espnKeyedRows === 0)
  row('S24 minuteOf is minute-granular: same minute equal, next minute different, junk null', minuteOf('2026-12-14T19:00:30Z') === minuteOf('2026-12-14T19:00Z') && minuteOf('2026-12-14T19:01Z') !== minuteOf('2026-12-14T19:00Z') && minuteOf('x') === null)
  return results
}

// ---- the live run ------------------------------------------------------------------------------------------------------------------------------------------

export async function live({ relaySrc, outBase }) {
  const today = etToday()
  const out = { ranAt: new Date().toISOString(), today, relay: RELAY }
  const failures = []

  // B first: it names the NHL games A reads.
  const slates = await readSlates(today)
  out.slates = { dates: slates.dates, perDate: slates.perDate, nhleGames: slates.nhle.length, espnGames: slates.espn.length }
  out.slateShape = slates.nhle[0] ? { gameKeys: slates.nhle[0].gameKeys, homeKeys: slates.nhle[0].homeKeys } : null
  out.slateWithEspnId = slates.nhle.filter(g => g.espnEventId).length
  out.crosswalks = ['abbr', 'fullName', 'nickname'].map(k => { const c = crosswalk(slates.nhle.filter(g => g.nhleGameId), slates.espn.map(e => ({ ...e })), k); return { ...c, rows: c.rows.filter(r => r.how !== 'unique').slice(0, 20), uniqueSample: c.rows.filter(r => r.how === 'unique').slice(0, 3) } })
  out.abbrDiff = abbrDiff(slates.nhle, slates.espn)
  // A day-aware crosswalk: the same pair played on two dates must not join across them.
  out.crosswalkByDate = ['abbr', 'fullName', 'nickname'].map(k => {
    let unique = 0; let asked = 0; let ambiguous = 0; let none = 0
    for (const d of slates.dates) {
      const a = slates.nhle.filter(g => g.date === d && g.nhleGameId); const b = slates.espn.filter(g => g.date === d)
      const c = crosswalk(a, b, k); asked += c.asked; unique += c.unique; ambiguous += c.ambiguous; none += c.none
    }
    return { key: k, asked, unique, ambiguous, none }
  })
  const swapA = slates.nhle.filter(g => g.nhleGameId).slice(0, 5).map(g => ({ ...g, homeAbbr: g.awayAbbr, awayAbbr: g.homeAbbr, homeName: g.awayName, awayName: g.homeName }))
  const swapCtl = swapA.length ? crosswalk(swapA, slates.espn.filter(e => swapA.some(g => g.date === e.date)), 'fullName') : null
  out.negativeControlSwapped = swapCtl ? { asked: swapCtl.asked, unique: swapCtl.unique } : null
  if (swapCtl && swapCtl.unique > 0) failures.push(`B negative control: ${swapCtl.unique} of ${swapCtl.asked} swapped (home/away reversed) games still joined`)

  // E: the archive. /archive/date/<d> is the relay's read-only route; the NHL games it holds are the join's other side.
  const archive = await readArchive(slates.dates)
  const nhlGames = slates.nhle.filter(g => g.nhleGameId)
  const twins = nhlGames.map(g => ({ id: g.id, date: g.date, state: g.state, ...archiveTwins(g, archive.rows) }))
  // Independent check of the nickname twin: ESPN's own scoreboard, joined by full name inside the date, names an ESPN event id; the archive join must name the same one.
  const agree = { both: 0, same: 0, different: 0, archiveOnly: 0, scoreboardOnly: 0, neither: 0 }
  for (const t of twins) {
    const g = nhlGames.find(x => x.id === t.id)
    const sb = crosswalk([g], slates.espn.filter(e => e.date === g.date), 'fullName').rows[0]
    const sbId = sb.how === 'unique' ? sb.twin : null
    if (t.espnEventId && sbId) { agree.both++; if (t.espnEventId === sbId) agree.same++; else agree.different++ }
    else if (t.espnEventId) agree.archiveOnly++
    else if (sbId) agree.scoreboardOnly++
    else agree.neither++
  }
  const n = f => twins.filter(f).length
  out.archive = {
    perDate: archive.perDate, slateNhlGames: nhlGames.length,
    nhleKeyedTwin: { found: n(t => t.nhleKeyed && t.nhleKeyed !== 'ambiguous'), ambiguous: n(t => t.nhleKeyed === 'ambiguous'), none: n(t => !t.nhleKeyed), finalAndMissing: n(t => !t.nhleKeyed && t.state === 'final') },
    espnKeyedTwin: { found: n(t => t.espnKeyed && t.espnKeyed !== 'ambiguous'), ambiguous: n(t => t.espnKeyed === 'ambiguous'), none: n(t => !t.espnKeyed) },
    startAgrees: { yes: n(t => t.startAgrees === true), no: n(t => t.startAgrees === false), unjudged: n(t => t.startAgrees === null) },
    againstScoreboard: agree,
    bothTwins: n(t => t.nhleKeyed && t.nhleKeyed !== 'ambiguous' && t.espnKeyed && t.espnKeyed !== 'ambiguous'),
    unresolved: twins.filter(t => !t.espnKeyed || t.espnKeyed === 'ambiguous').slice(0, 10),
    sample: twins.slice(0, 6),
  }
  if (!archive.rows.length) failures.push('E: the relay archive route answered no rows for any of the dates, so the archive join was not exercised')
  if (agree.different > 0) failures.push(`E: the archive nickname join named a different ESPN event than ESPN's scoreboard for ${agree.different} game(s)`)

  // A
  const picks = pickGames(slates.nhle)
  out.picks = Object.fromEntries(Object.entries(picks).map(([k, g]) => [k, g ? { id: g.id, nhleGameId: g.nhleGameId, state: g.state, start: g.start, date: g.date } : null]))
  out.gamecenter = {}
  for (const [k, g] of Object.entries(picks)) {
    if (!g) { out.gamecenter[k] = null; continue }
    out.gamecenter[k] = { nhleGameId: g.nhleGameId, viaRelay: await readGamecenter(g.nhleGameId, true), direct: await readGamecenter(g.nhleGameId, false) }
  }
  const neg = { viaRelay: await get(`${RELAY}/nhl/v1/gamecenter/2026029999/landing`), direct: await get(`${NHL}/v1/gamecenter/2026029999/landing`, NHL_HEADERS) }
  out.negativeControlGamecenter = { relayStatus: neg.viaRelay.status, directStatus: neg.direct.status }
  if (neg.viaRelay.status === 200) failures.push('A negative control: the relay answered 200 for a game id that does not exist')
  if (neg.direct.status === 200) failures.push('A negative control: api-web answered 200 for a game id that does not exist')
  const pos = out.gamecenter.final1?.viaRelay?.landing
  if (!pos || pos.status !== 200 || !pos.scalars?.homeAbbrev) failures.push(`A positive control: the latest final's landing through the relay did not answer with a home team (status ${pos?.status ?? 'none'})`)

  // F: what GET /v2/gio serves for those same NHL games today, asked by the slate's own id (g.id === event is one of the route's three match rules).
  out.gioNow = {}
  for (const [k, g] of Object.entries(picks)) {
    if (!g) { out.gioNow[k] = null; continue }
    const r = await get(`${RELAY}/v2/gio?sport=nhl&date=${g.date}&event=${encodeURIComponent(g.id)}`)
    const b = r.body && typeof r.body === 'object' ? r.body : null
    out.gioNow[k] = {
      asked: `/v2/gio?sport=nhl&date=${g.date}&event=${g.id}`, status: r.status, error: b?.error ?? null,
      id: b?.id ?? null, archiveId: b?.archiveId ?? null, espnEventId: b?.espnEventId ?? null, sources: b?.provenance?.sources ?? null,
      venue: b?.venue ?? null, hasBrief: Boolean(b?.context?.brief), briefType: b?.context?.briefType ?? null, market: b?.market ?? null, leaders: Array.isArray(b?.leaders) ? b.leaders.length : null,
      injuriesCount: b?.context?.injuriesCount ?? null,
    }
    await pause(300)
  }

  // C
  const bsd = await readBsd(today)
  out.bsd = { perDay: bsd.perDay, ...eventFieldReport(bsd.events) }
  out.bsdSampleRow = bsd.events[0] ?? null

  // D
  const sj = await soccerJoin(relaySrc, today, bsd.events)
  const tally = {}
  for (const r of sj.rows) tally[r.how] = (tally[r.how] ?? 0) + 1
  out.soccerJoin = {
    asked: sj.rows.length, tally, labelAccepted: sj.rows.filter(r => r.labelAccepted).length,
    leagueLabelsSeen: [...new Set(sj.rows.map(r => r.league))].sort(), acceptedLabels: sj.labels,
    withEspnId: sj.rows.filter(r => r.espnEventId).length,
    sample: sj.rows.slice(0, 12), unmatched: sj.rows.filter(r => r.how !== 'joined').slice(0, 12),
    coverage: `slate games asked ${sj.rows.length} over ${SOCCER_SLUGS.length} soccer slugs x 3 dates; BSD events read ${bsd.events.length}`,
  }
  // The archive's stored bsd_event_id (written once the row exists) against the strict join run on the slate row now.
  const soccerDays = [addDays(today, -2), addDays(today, -1), today]
  const soccerArchive = (await readArchive(soccerDays)).rows
  const sa = { asked: sj.rows.length, archived: 0, archivedWithBsd: 0, agree: 0, disagree: 0, storedOnly: 0, joinOnly: 0, neither: 0 }
  for (const r of sj.rows) {
    const row = soccerArchive.find(x => r.espnEventId && String(x.espn_event_id) === String(r.espnEventId) && x.date === r.date)
    const stored = row?.bsd_event_id ?? null
    const joined = r.bsd_event_id
    if (row) sa.archived++
    if (stored) sa.archivedWithBsd++
    if (stored && joined) { if (String(stored) === String(joined)) sa.agree++; else sa.disagree++ }
    else if (stored) sa.storedOnly++
    else if (joined) sa.joinOnly++
    else sa.neither++
  }
  out.soccerJoin.archiveAgreement = sa
  if (sa.disagree > 0) failures.push(`D: the stored archive bsd_event_id and the strict join on the slate disagree for ${sa.disagree} game(s)`)
  if (!sj.rows.length) failures.push('D: no soccer slate game was found in 3 dates, so the join was not exercised')
  else if (!sj.rows.some(r => r.how === 'joined')) failures.push('D positive control: the strict join joined none of the slate games')
  out.failures = failures
  return out
}

export function report(o) {
  const L = []
  const p = s => L.push(s)
  p(`gio-source-recon ${o.ranAt}  (today ${o.today})`)
  p('')
  p(`B. NHL identity. Dates asked ${o.slates.dates.length}; slate games ${o.slates.nhleGames}; ESPN scoreboard games ${o.slates.espnGames}.`)
  for (const d of o.slates.perDate) p(`   ${d.date}  slate HTTP ${d.slateStatus} games ${d.slateGames}  |  ESPN HTTP ${d.espnStatus} games ${d.espnGames}`)
  p(`   slate game keys: ${(o.slateShape?.gameKeys ?? []).join(',')}`)
  p(`   slate team keys: ${(o.slateShape?.homeKeys ?? []).join(',')}`)
  p(`   slate games carrying an espnEventId: ${o.slateWithEspnId} of ${o.slates.nhleGames}`)
  for (const c of o.crosswalks) p(`   join over all dates by ${c.key}: asked ${c.asked}, unique ${c.unique}, ambiguous ${c.ambiguous}, none ${c.none}, no-key ${c.noKey}`)
  for (const c of o.crosswalkByDate) p(`   join WITHIN each date by ${c.key}: asked ${c.asked}, unique ${c.unique}, ambiguous ${c.ambiguous}, none ${c.none}`)
  p(`   abbreviations only on the NHL side: ${o.abbrDiff.onlyNhle.join(' ')}`)
  p(`   abbreviations only on the ESPN side: ${o.abbrDiff.onlyEspn.join(' ')}  (shared ${o.abbrDiff.shared})`)
  p(`   negative control (home/away swapped, full name): ${JSON.stringify(o.negativeControlSwapped)}`)
  p('')
  p(`E. NHL archive (relay /archive/date): ${o.archive.perDate.map(d => `${d.date} HTTP ${d.status} rows ${d.rows} nhl ${d.nhl}`).join(' | ')}`)
  p(`   slate NHL games asked ${o.archive.slateNhlGames}; NHL-id-keyed twin (espn_event_id = nhleGameId): ${JSON.stringify(o.archive.nhleKeyedTwin)}`)
  p(`   ESPN-keyed twin (same date, full name ends with the row's nickname, both teams): ${JSON.stringify(o.archive.espnKeyedTwin)}; start_time agrees to the minute: ${JSON.stringify(o.archive.startAgrees)}`)
  p(`   games with BOTH twins: ${o.archive.bothTwins}; the archive nickname join against ESPN's scoreboard (independent): ${JSON.stringify(o.archive.againstScoreboard)}`)
  p(`   unresolved ESPN-keyed twin: ${JSON.stringify(o.archive.unresolved)}`)
  p('')
  p('A. NHL gamecenter, through the relay (the Worker\'s egress) and direct (a runner\'s)')
  for (const [k, g] of Object.entries(o.gamecenter)) {
    if (!g) { p(`   ${k}: no such game in the window`); continue }
    p(`   ${k}: game ${g.nhleGameId} (${o.picks[k].state}, ${o.picks[k].start})`)
    for (const via of ['viaRelay', 'direct']) {
      for (const ep of ENDPOINTS) {
        const r = g[via][ep]
        const yes = r.hypotheses ? Object.entries(r.hypotheses).filter(([, v]) => v).map(([n]) => n) : []
        const no = r.hypotheses ? Object.entries(r.hypotheses).filter(([, v]) => !v).map(([n]) => n) : []
        p(`     ${via.padEnd(8)} ${ep.padEnd(12)} HTTP ${r.status} ${r.bytes}B ${r.ms}ms paths ${r.pathCount}${r.truncatedByDepth ? ' (depth-cut)' : ''}${r.truncatedByCap ? ' (cap-cut)' : ''} present: ${yes.join(' ') || '-'} | absent: ${no.join(' ') || '-'}`)
      }
    }
  }
  p(`   negative control (nonexistent id): relay HTTP ${o.negativeControlGamecenter.relayStatus}, direct HTTP ${o.negativeControlGamecenter.directStatus}`)
  p('')
  p('F. What GET /v2/gio serves for those NHL games today (asked by the slate id)')
  for (const [k, v] of Object.entries(o.gioNow)) {
    if (!v) { p(`   ${k}: no such game`); continue }
    p(`   ${k}: ${v.asked} -> HTTP ${v.status}${v.error ? ` error ${v.error}` : ''}; id ${v.id}; archiveId ${v.archiveId}; espnEventId ${v.espnEventId}; sources ${JSON.stringify(v.sources)}; venue ${JSON.stringify(v.venue)}; brief ${v.hasBrief} (${v.briefType}); market ${JSON.stringify(v.market)}; leaders ${v.leaders}; injuriesCount ${JSON.stringify(v.injuriesCount)}`)
  }
  p('')
  p(`C. BSD events by date (relay): ${JSON.stringify(o.bsd.perDay)}; events ${o.bsd.events}; venue NAME on any event row: ${o.bsd.hasVenueName}`)
  p(`   event row fields (count of ${o.bsd.events}): ${Object.entries(o.bsd.fieldCounts).map(([k, v]) => `${k}:${v}`).join(' ')}`)
  p('')
  p(`D. Strict soccer join (the relay's own src/bsd-game-join.js) over the slate: ${o.soccerJoin.coverage}`)
  p(`   outcomes: ${JSON.stringify(o.soccerJoin.tally)}; slate league label accepted by the join: ${o.soccerJoin.labelAccepted} of ${o.soccerJoin.asked}; slate games with an espnEventId: ${o.soccerJoin.withEspnId}`)
  p(`   slate league labels seen: ${o.soccerJoin.leagueLabelsSeen.join(' | ')}`)
  p(`   archive row for the slate game and its stored bsd_event_id against the strict join: ${JSON.stringify(o.soccerJoin.archiveAgreement)}`)
  p(`   labels the join accepts: ${o.soccerJoin.acceptedLabels.join(' | ')}`)
  p('')
  p(o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) {
    const rs = selfTest()
    for (const r of rs) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  ${r.detail}`}`)
    const bad = rs.filter(r => !r.ok).length
    console.log(`${rs.length - bad} of ${rs.length} self-test rows passed`)
    process.exit(bad ? 1 : 0)
  }
  if (args.includes('--live')) {
    const i = args.indexOf('--relay-src'); const relaySrc = i >= 0 ? args[i + 1] : '.relay-src'
    const j = args.indexOf('--out'); const outBase = j >= 0 ? args[j + 1] : null
    const o = await live({ relaySrc, outBase })
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, text + '\n') }
    process.exit(o.failures.length ? 1 : 0)
  }
  console.error('usage: --self-test | --live [--relay-src DIR] [--out BASE]')
  process.exit(2)
}
