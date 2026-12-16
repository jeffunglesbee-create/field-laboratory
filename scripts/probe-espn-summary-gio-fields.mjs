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

const count = v => (Array.isArray(v) ? v.length : null)

// What is in the summary where the extractors look, and what the route would serve from it.
export function describe(summary, sport = 'x') {
  const s = summary && typeof summary === 'object' && !Array.isArray(summary) ? summary : {}
  const g = assembleGio({
    slateGame: { id: 'espn:0', espnEventId: '0', sport, league: 'X', state: 'final', away: { name: 'away' }, home: { name: 'home' } },
    summaryResp: s,
    // The route passes the league's sport family (`indoor` is served for basketball and hockey only); the lab's copy of that table gives the same family for the same key.
    sportFamily: indoorFamilyOfSport(sport),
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
      // Does the summary say indoor itself? `grass` is the SURFACE (false = artificial turf), which the extractor reads as indoor (`grass === false`).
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

async function read(url, headers, sport) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
    const text = await res.text()
    let described = null
    let parseError = null
    if (res.status === 200) { try { described = describe(JSON.parse(text), sport) } catch (e) { parseError = String(e.message).slice(0, 80) } }
    return { status: res.status, bytes: text.length, described, parseError, bodyStart: res.status === 200 ? undefined : text.slice(0, 100) }
  } catch (e) { return { status: 0, bytes: 0, described: null, parseError: `network: ${e.message}` } }
}

async function live(args) {
  const i = args.indexOf('--out')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const out = i >= 0 ? args[i + 1] : `outbox/espn-summary-gio-fields-${stamp}`
  const results = []
  for (const t of TARGETS) {
    const direct = `${ESPN}/${t.path}/summary?event=${t.event}`
    const via = `${RELAY}/espn-summary/sports/${t.path}/summary?event=${t.event}`
    const reads = []
    for (const [variant, url, headers] of [['bare', direct, {}], ['headers', direct, HEADERS], ['relay', via, {}]]) {
      reads.push({ variant, ...(await read(url, headers, t.sport)) })
      await new Promise(r => setTimeout(r, 400))
    }
    results.push({ ...t, reads })
  }
  const controls = controlsOk(results)
  const lines = []
  lines.push(`ESPN summary probe for the GIO extractors, from a runner at ${new Date().toISOString()}`)
  const nSoccer = results.filter(t => t.soccer).length
  lines.push(`Coverage: ${nSoccer} of ${SOCCER_ENTRIES} soccer-pathed entries of V2_LEAGUES (18 with sport soccer, plus wc26; the 4 without a game in the sweep window are uclqual, europaqual, conferencequal, wc26), 1 NHL event, 4 football events (2 NFL, 2 CFB: turf venues whose roofs differ), each read 3 ways, plus 2 controls. The Worker's own bare fetch for soccer and hockey is not measured here.`)
  lines.push(`Controls: ${controls.map(c => `${c.role} ${c.ok ? 'OK' : 'BROKEN'} (${c.why})`).join('; ')}`)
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
  const text = lines.join('\n')
  writeFileSync(`${out}.json`, JSON.stringify({ schema: 'field.espn-summary-gio-fields-probe.v1', measuredAt: new Date().toISOString(), controls, results }, null, 1))
  writeFileSync(`${out}.txt`, `${text}\n`)
  console.log(text)
  console.log(`\nwrote ${out}.json and ${out}.txt`)
  if (controls.some(c => !c.ok)) { console.error('probe-espn-summary-gio-fields: a control is broken; the other rows say nothing'); process.exit(1) }
}

function selfTest() {
  const full = {
    gameInfo: { venue: { fullName: 'Arena', address: { city: 'Town', state: 'ST' }, grass: false } },
    pickcenter: [{ provider: { name: 'Book' }, details: 'A -3', overUnder: 220.5, awayTeamOdds: { moneyLine: 140, teamId: '1' }, homeTeamOdds: { moneyLine: -160, teamId: '2' } }],
    leaders: [{ team: { abbreviation: 'AAA' }, leaders: [{ name: 'points', leaders: [{ displayValue: '30', athlete: { displayName: 'P One' } }] }] }],
    injuries: [{ team: { id: '1' }, injuries: [{}, {}] }, { team: { id: '2' }, injuries: [{}] }],
    seasonseries: [{ summary: 'AAA leads 1-0' }],
  }
  const soccerLike = { gameInfo: { venue: { fullName: 'Ground', address: { city: 'Town' } } }, odds: [{ provider: { name: 'Book' } }], boxscore: {}, rosters: [] }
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
    ['P12 the sport reaches the assembler for `indoor`: grass false is indoor for a basketball and a hockey key, and null for a football, a baseball, a soccer and an unknown key', () => {
      const body = { gameInfo: { venue: { fullName: 'V', grass: false } } }
      return describe(body, 'nba').gio.venue.indoor === true && describe(body, 'nhl').gio.venue.indoor === true
        && ['nfl', 'cfb', 'mlb', 'epl', 'x'].every(sp => describe(body, sp).gio.venue.indoor === null)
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
  ]
  let red = 0
  for (const [name, fn] of rows) {
    let ok = false
    try { ok = fn() === true } catch { ok = false }
    if (!ok) red++
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  }
  console.log(`probe-espn-summary-gio-fields self-test ${red ? 'FAIL' : 'PASS'} (${rows.length - red} of ${rows.length} rows)`)
  process.exit(red ? 1 : 0)
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) selfTest()
  else if (args.includes('--live')) await live(args)
  else { console.error('usage: probe-espn-summary-gio-fields.mjs --self-test | --live [--out base]'); process.exit(2) }
}
