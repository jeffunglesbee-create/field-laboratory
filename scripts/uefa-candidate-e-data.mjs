#!/usr/bin/env node
// THE DATA STEP of Candidate E (outbox/forecast-candidate-e-uefa-2026-11-29.mjs, RULE_COMMIT 753cb846, RULE block sha256 229772fb...2624): ESPN's PUBLIC scoreboard for the six UEFA slugs, one day per read.
// It computes NO model number. The rule, the pinned scoring module, the independent scorer and the runner are not touched by anything in this file; it only produces the files they read.
//
// MODES (every one reads ESPN; the sandbox cannot, so a workflow runs them: .github/workflows/uefa-candidate-e-data.yml and the pipeline)
//   census       counts of kinds for a day range (and, with --season S --full, the events found OUTSIDE each slug's standard window: expected 0). Writes nothing.
//   history      the completed events of 2022-23 .. 2025-26, keyed by season: { seasonRows: { '2022-23': [...], ... } } (the shape `uefa-candidate-e-run.mjs --mode score --history` and the independent scorer read).
//   season       one season's completed events up to --through, as { rows: [...] } (the shape `--forward` reads). --blind-from D reads every day from D on WITHOUT scores (the rehearsal's way: see below).
//   progress     OUTCOME-BLIND: counts only, no score is ever read. Says whether the 144 forward league-phase matches are all completed and every club is on N (the gate's allClubsOnN, before any score is collected).
//   frozen-check collects 2026-27 up to the freeze (2026-11-26) and compares it with outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json exactly as E4(f) does (ids, scores, start_time). Frozen matches only; no forward match is read.
//
// A CLUB IS ITS ESPN team id (a string). A row's `date` is the day REQUESTED, `start_time` is ESPN's own UTC instant. EVERY DAY IS READ: a day that does not answer HTTP 200 with the expected shape (after two retries; never after a 403 or 429) stops the run
// and writes nothing: a missing day is never an empty day. SEASON WINDOWS (a choice of this file, not of the rule; the rule gives no boundary): season S = requested days from S-06-15 to (S+1)-06-14 (the latest final seen, 2023-06-10, falls in the
// season it ends; the earliest first qualifying round seen, 2022-06-21, falls in the season it opens). Main slugs are read from S-08-01, qualifying slugs from S-06-15 to S-09-10; `census --full` reads every slug over the whole season so the
// windows are checked, not assumed. The data's licence is NOT assessed here (STANDARDS Rule 45): flagged for a human.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { RULE, LABELS, leaguePhaseRows } from './uefa-candidate-e-score.mjs'

export const SLUGS = [
  ...Object.entries(RULE.mainSlugs).map(([slug, label]) => ({ slug, label, kind: 'main' })),
  ...Object.entries(RULE.qualSlugs).map(([slug, label]) => ({ slug, label, kind: 'qualifying' })),
]
export const SEASONS = RULE.seasons.slice()
export const HISTORY_SEASONS = SEASONS.filter(s => s !== RULE.testSeason)
export const FIELDS = ['id', 'sport', 'slug', 'date', 'home', 'away', 'home_score', 'away_score', 'start_time', 'espn_event_id', 'home_name', 'away_name', 'phase', 'status']
export const BLIND_FIELDS = ['id', 'sport', 'slug', 'date', 'home', 'away', 'start_time', 'espn_event_id', 'home_name', 'away_name', 'phase', 'status', 'completed']
// A key that must never appear anywhere in an outcome-blind output: the two scores in any spelling, a winner flag, a record, a form string, an advance flag, a shoot-out.
export const FORBIDDEN_KEYS = ['score', 'scores', 'home_score', 'away_score', 'homescore', 'awayscore', 'winner', 'records', 'form', 'advance', 'statistics', 'leaders', 'headlines', 'linescores', 'shootoutscore', 'points', 'goals']
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const DAY = /^\d{4}-\d{2}-\d{2}$/
export const SCORE_RE = /^[0-9]+$/
// The league phase of 2026-27 ends 2027-01-29; the play-off round of the knockout phase comes after the rule's deadline. Nothing dated after this is read for the test season, so a late run can never be confused by a knockout match.
export const FORWARD_HORIZON = '2027-02-01'
export const UA = 'FIELD-laboratory/1.0 (read-only research; github.com/jeffunglesbee-create/field-laboratory)'

export function daysBetween(from, to) {
  if (!DAY.test(from) || !DAY.test(to)) throw new Error(`not a day range: ${from}..${to}`)
  const out = []
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}
const dayBefore = d => new Date(Date.parse(d + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
const minDay = (a, b) => (a < b ? a : b)
const maxDay = (a, b) => (a > b ? a : b)

/** The windows of one season label ('2025-26'): the whole season, and the part of it each slug kind is read over. A label that is not a consecutive pair of years is refused. */
export function windowsOf(season) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(season))
  if (!m) throw new Error(`not a season label: ${season}`)
  const y = Number(m[1])
  if (Number(m[2]) !== (y + 1) % 100) throw new Error(`not a season label (the years must be consecutive): ${season}`)
  return {
    season: { from: `${y}-06-15`, to: `${y + 1}-06-14` },
    main: { from: `${y}-08-01`, to: `${y + 1}-06-14` },
    qualifying: { from: `${y}-06-15`, to: `${y}-09-10` },
  }
}

/** The reads of one season: [{ slug, label, kind, days }] for the slug kinds asked. `through` clips the end; `full` reads every slug over the whole season (the census's guard band). */
export function planFor({ season, through = null, kinds = ['main', 'qualifying'], full = false }) {
  const w = windowsOf(season)
  return SLUGS.filter(s => kinds.includes(s.kind)).map(s => {
    const win = full ? w.season : w[s.kind]
    const to = through === null ? win.to : minDay(win.to, through)
    return { ...s, days: win.from > to ? [] : daysBetween(win.from, to) }
  })
}

export const newTally = () => ({ events: 0, completed: 0, nonCompleted: 0, skipped: 0, invalidScore: 0, dateMismatch: 0, statusNames: {}, phases: {} })
const toNum = s => { const t = s === null || s === undefined ? '' : String(s); return SCORE_RE.test(t) ? Number(t) : null }
const idOk = v => v !== null && v !== undefined && String(v) !== ''
// the start must carry an explicit UTC marker or offset: Date.parse reads a bare local time in the runner's zone
const utcDayOf = start => {
  const ms = typeof start === 'string' && /(Z|[+-]\d{2}:?\d{2})$/.test(start) ? Date.parse(start) : NaN
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null
}
export const shapeOk = p => p !== null && typeof p === 'object' && Array.isArray(p.events)

/** The rows of one scoreboard payload for one requested day: COMPLETED events only, the allow-listed fields only, scores as numbers (a text outside ^[0-9]+$ is null). Null when the payload is not the expected shape. */
export function rowsOfScoreboard(payload, entry, day, tally = newTally()) {
  if (!shapeOk(payload)) return null
  const rows = []
  for (const ev of payload.events) {
    tally.events++
    const comp = ev?.competitions?.[0]
    if (!comp || !Array.isArray(comp.competitors)) { if (comp?.status?.type?.completed === true) { tally.completed++; tally.skipped++ } else tally.nonCompleted++; continue }
    if (comp.status?.type?.completed !== true) { tally.nonCompleted++; continue }
    tally.completed++
    const homes = comp.competitors.filter(c => c?.homeAway === 'home'), aways = comp.competitors.filter(c => c?.homeAway === 'away')
    const h = homes[0], a = aways[0]
    if (!idOk(ev.id) || homes.length !== 1 || aways.length !== 1 || !h.team || !a.team || !idOk(h.team.id) || !idOk(a.team.id)) { tally.skipped++; continue }
    const name = comp.status?.type?.name ?? 'UNDEFINED'
    tally.statusNames[name] = (tally.statusNames[name] ?? 0) + 1
    const utcDay = utcDayOf(ev.date)
    if (utcDay === null || (day !== utcDay && day !== dayBefore(utcDay))) tally.dateMismatch++
    const hs = toNum(h.score), as = toNum(a.score)
    if (hs === null || as === null) tally.invalidScore++
    const phase = ev.season?.slug ?? null
    tally.phases[String(phase)] = (tally.phases[String(phase)] ?? 0) + 1
    rows.push({
      id: `${entry.label}_${day}_e${ev.id}`, sport: entry.label, slug: entry.slug, date: day, home: String(h.team.id), away: String(a.team.id), home_score: hs, away_score: as,
      start_time: ev.date ?? null, espn_event_id: String(ev.id), home_name: h.team.shortDisplayName ?? h.team.displayName ?? null, away_name: a.team.shortDisplayName ?? a.team.displayName ?? null,
      phase, status: comp.status?.type?.name ?? null,
    })
  }
  return rows
}

/** OUTCOME-BLIND rows: every event, completed or not, with NO score, winner, record or form. The function never reads those properties (the check hands it a payload that throws if one is touched). */
export function blindRowsOfScoreboard(payload, entry, day, tally = newTally()) {
  if (!shapeOk(payload)) return null
  const rows = []
  for (const ev of payload.events) {
    tally.events++
    const comp = ev?.competitions?.[0]
    const done = comp?.status?.type?.completed === true
    if (done) tally.completed++; else tally.nonCompleted++
    if (!comp || !Array.isArray(comp.competitors)) { tally.skipped++; continue }
    const homes = comp.competitors.filter(c => c?.homeAway === 'home'), aways = comp.competitors.filter(c => c?.homeAway === 'away')
    const h = homes[0], a = aways[0]
    if (!idOk(ev.id) || homes.length !== 1 || aways.length !== 1 || !h.team || !a.team || !idOk(h.team.id) || !idOk(a.team.id)) { tally.skipped++; continue }
    const name = comp.status?.type?.name ?? 'UNDEFINED'
    tally.statusNames[name] = (tally.statusNames[name] ?? 0) + 1
    const utcDay = utcDayOf(ev.date)
    if (utcDay === null || (day !== utcDay && day !== dayBefore(utcDay))) tally.dateMismatch++
    const phase = ev.season?.slug ?? null
    tally.phases[String(phase)] = (tally.phases[String(phase)] ?? 0) + 1
    rows.push({
      id: `${entry.label}_${day}_e${ev.id}`, sport: entry.label, slug: entry.slug, date: day, home: String(h.team.id), away: String(a.team.id), start_time: ev.date ?? null, espn_event_id: String(ev.id),
      home_name: h.team.shortDisplayName ?? h.team.displayName ?? null, away_name: a.team.shortDisplayName ?? a.team.displayName ?? null, phase, status: comp.status?.type?.name ?? null, completed: done,
    })
  }
  return rows
}

/** Every key of an object tree, for the leak scan. */
export function allKeys(x, acc = new Set()) {
  if (Array.isArray(x)) x.forEach(v => allKeys(v, acc))
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { acc.add(k); allKeys(v, acc) }
  return acc
}
export const leakedKeys = x => { const ks = [...allKeys(x)]; return FORBIDDEN_KEYS.filter(f => ks.some(k => k.toLowerCase() === f)) }
/** Throws unless `doc` is outcome-blind: no forbidden key anywhere, and every row in doc.rows carries exactly BLIND_FIELDS. */
export function assertOutcomeBlind(doc) {
  const leaked = leakedKeys(doc)
  if (leaked.length > 0) throw new Error(`OUTCOME-BLIND VIOLATION: forbidden key(s) present: ${leaked.join(', ')}`)
  if (Array.isArray(doc?.rows)) for (let i = 0; i < doc.rows.length; i++) if (JSON.stringify(Object.keys(doc.rows[i])) !== JSON.stringify(BLIND_FIELDS)) throw new Error(`OUTCOME-BLIND VIOLATION: row ${i} does not carry exactly the blind fields`)
  return true
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
/** One day of one slug. `get` is injectable. Up to three attempts for a 5xx, a network error, a non-JSON body or a body without an events array; a 403 or 429 is never read again. */
export async function readDay(slug, day, get, spacingMs = 0) {
  const url = `${BASE}/${slug}/scoreboard?dates=${day.replaceAll('-', '')}`
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await get(url)
      if (res.status === 403 || res.status === 429) return { status: res.status, payload: null, stop: true }
      if (res.status === 200) {
        const payload = await res.json()
        if (shapeOk(payload)) return { status: 200, payload }
        if (attempt === 3) return { status: 200, payload: null, error: 'a body without an events array' }
      } else if (attempt === 3) return { status: res.status, payload: null }
    } catch (e) { if (attempt === 3) return { status: 0, payload: null, error: String(e).slice(0, 120) } }
    await sleep(spacingMs * 4)
  }
  return { status: 0, payload: null }
}

const cmpRow = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (Date.parse(a.start_time) - Date.parse(b.start_time)) || (Number(a.espn_event_id) - Number(b.espn_event_id)) || 0)

/** Reads a plan and returns the rows (sorted, de-duplicated by event id, main slugs win), or { stopped }. `blindFrom`: from that requested day on, rows are outcome-blind (null scores). */
export async function collect({ plan, get, spacingMs = 0, blindFrom = null, blindOnly = false, log = () => {} }) {
  const statuses = {}, tallies = {}, seen = new Map(), rows = []
  let duplicates = 0, reads = 0
  const crossLabelDuplicates = {}
  for (const entry of plan) {
    tallies[entry.slug] ??= newTally()
    for (const d of entry.days) {
      const r = await readDay(entry.slug, d, get, spacingMs)
      reads++
      statuses[r.status] = (statuses[r.status] ?? 0) + 1
      const blind = blindOnly || (blindFrom !== null && d >= blindFrom)
      const got = r.payload === null ? null : (blind ? blindRowsOfScoreboard : rowsOfScoreboard)(r.payload, entry, d, tallies[entry.slug])
      if (got === null) return { stopped: `${entry.slug} ${d} did not answer 200 with the expected shape (status ${r.status}${r.error ? ', ' + r.error : ''}${r.stop ? ', not retried' : ''})`, statuses, reads }
      for (const row of got) {
        if (seen.has(row.espn_event_id)) { duplicates++; const k = `${seen.get(row.espn_event_id)}|${row.sport}`; crossLabelDuplicates[k] = (crossLabelDuplicates[k] ?? 0) + 1; continue }
        seen.set(row.espn_event_id, row.sport)
        rows.push(blind && !blindOnly ? { ...row, home_score: null, away_score: null } : row)
      }
      if (spacingMs) await sleep(spacingMs)
    }
    log(`${entry.slug}: ${entry.days.length} days read`)
  }
  rows.sort(cmpRow)
  return { rows, statuses, tallies, duplicates, crossLabelDuplicates, reads }
}

const summarize = rows => ({
  rows: rows.length,
  byLabel: Object.fromEntries(SLUGS.map(s => [s.label, rows.filter(r => r.sport === s.label).length])),
  nullScores: rows.filter(r => r.home_score === null || r.away_score === null).length,
})

/** The history: each season in HISTORY_SEASONS over its own windows. Stops on the first day that does not answer. */
export async function collectHistory({ get, seasons = HISTORY_SEASONS, spacingMs = 0, log = () => {} }) {
  const seasonRows = {}, perSeason = {}, tallies = {}, statuses = {}
  let reads = 0, duplicates = 0
  const crossLabelDuplicates = {}
  for (const season of seasons) {
    const plan = planFor({ season })
    const res = await collect({ plan, get, spacingMs, log })
    if (res.stopped) return { stopped: `${season}: ${res.stopped}`, statuses: res.statuses }
    seasonRows[season] = res.rows
    perSeason[season] = { window: windowsOf(season).season, ...summarize(res.rows), duplicateEventIds: res.duplicates, reads: res.reads }
    for (const [k, v] of Object.entries(res.statuses)) statuses[k] = (statuses[k] ?? 0) + v
    for (const [slug, t] of Object.entries(res.tallies)) {
      const into = (tallies[season] ??= {})
      into[slug] = t
    }
    for (const [k, v] of Object.entries(res.crossLabelDuplicates)) crossLabelDuplicates[`${season} ${k}`] = v
    reads += res.reads; duplicates += res.duplicates
    log(`${season}: ${res.rows.length} completed events, ${res.reads} reads`)
  }
  return {
    bundle: {
      what: 'Completed events of the six UEFA competitions (three main, three qualifying), read from ESPN scoreboards one day per read, keyed by season. A club is its ESPN team id. No model number is computed here (the rule is outbox/forecast-candidate-e-uefa-2026-11-29.mjs, fixed first).',
      schema: 'uefa-candidate-e-history-v1', route: `${BASE}/<slug>/scoreboard?dates=YYYYMMDD`, slugs: SLUGS.map(s => s.slug), fields: FIELDS, seasons, windows: Object.fromEntries(seasons.map(s => [s, windowsOf(s)])),
      statuses, counts: { perSeason, reads, duplicateEventIds: duplicates, crossLabelDuplicates, tallies }, seasonRows,
    },
  }
}

/** One season up to `through`, as { rows }. */
export async function collectSeason({ get, season = RULE.testSeason, through: asked, spacingMs = 0, blindFrom = null, log = () => {} }) {
  const through = season === RULE.testSeason ? minDay(asked, FORWARD_HORIZON) : asked
  const plan = planFor({ season, through })
  const res = await collect({ plan, get, spacingMs, blindFrom, log })
  if (res.stopped) return { stopped: res.stopped, statuses: res.statuses }
  return {
    bundle: {
      what: `Completed events of the six UEFA competitions for ${season} up to ${through}, read from ESPN scoreboards one day per read. A club is its ESPN team id. No model number is computed here.`,
      schema: 'uefa-candidate-e-season-v1', season, through, blindFrom, route: `${BASE}/<slug>/scoreboard?dates=YYYYMMDD`, slugs: SLUGS.map(s => s.slug), fields: FIELDS, windows: windowsOf(season), statuses: res.statuses,
      counts: { ...summarize(res.rows), reads: res.reads, duplicateEventIds: res.duplicates, crossLabelDuplicates: res.crossLabelDuplicates, tallies: res.tallies }, rows: res.rows,
    },
  }
}

/** E4(f) as the runner makes it, with the detail a repair needs: the frozen part of `rows` (main labels, league phase by the counting rule, date <= frozenThrough) against the frozen bundle's rows. Counts and event ids only. */
export function compareFrozen(rows, frozenRows) {
  const lp = leaguePhaseRows(rows)
  const frozenPart = lp.rows.filter(r => r.date <= RULE.forward.frozenThrough)
  const byId = new Map(frozenRows.map(r => [String(r.espn_event_id), r]))
  const seen = new Set(), missing = [], extra = [], mismatch = []
  for (const r of frozenPart) {
    const id = String(r.espn_event_id)
    seen.add(id)
    const ref = byId.get(id)
    if (!ref) { extra.push(id); continue }
    const why = []
    if (Number(r.home_score) !== Number(ref.home_score)) why.push('home_score')
    if (Number(r.away_score) !== Number(ref.away_score)) why.push('away_score')
    if (String(r.start_time) !== String(ref.start_time)) why.push(`start_time ${JSON.stringify(r.start_time)} vs ${JSON.stringify(ref.start_time)}`)
    if (why.length) mismatch.push({ id, why })
  }
  for (const id of byId.keys()) if (!seen.has(id)) missing.push(id)
  return { count: frozenPart.length, expected: RULE.forward.frozenIds, missing, extra, mismatch, ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0 && mismatch.length === 0 }
}

/** What the history must satisfy before it is committed: the development season is the rule's n = 396 (144 / 144 / 108, 36 clubs a competition, every club on N, no null score, STATUS_FULL_TIME), and
 *  every season key holds only its own labels' events. `archive` (optional): the archive's 2025-26 rows, the second source. Counts and event ids only. */
export function historyChecks(seasonRows, archive = null) {
  const out = { ok: true, checks: [] }
  const add = (name, ok, detail = '') => { out.checks.push({ name, ok: Boolean(ok), detail }); if (!ok) out.ok = false }
  const dev = seasonRows[RULE.devSeason] ?? []
  const lp = leaguePhaseRows(dev)
  add(`${RULE.devSeason} league-phase matches by the counting rule = 144 / 144 / 108 (n = ${RULE.fit.devN})`, LABELS.every(l => lp.perLabel[l] === RULE.forward.expectedTotalLeaguePhase[l]) && lp.rows.length === RULE.fit.devN, JSON.stringify(lp.perLabel))
  add(`${RULE.devSeason} 36 clubs a competition, every club on N`, LABELS.every(l => lp.distinctClubs[l] === RULE.clubsPerCompetition) && lp.clubsNotOnN.length === 0, `distinct=${JSON.stringify(lp.distinctClubs)} offN=${lp.clubsNotOnN.length}`)
  const nullDev = lp.rows.filter(r => r.home_score === null || r.away_score === null).length, badDev = lp.rows.filter(r => !RULE.leaguePhaseStatus.includes(r.status)).length
  add(`${RULE.devSeason} league-phase matches: no null score, all STATUS_FULL_TIME`, nullDev === 0 && badDev === 0, `nullScores=${nullDev} badStatus=${badDev}`)
  add(`${RULE.devSeason} no club twice on one date, no match with one club on both sides`, lp.twoOnOneDate === 0 && lp.sameClub === 0, `twoOnOneDate=${lp.twoOnOneDate} sameClub=${lp.sameClub}`)
  const ids = new Map()
  let dup = 0
  for (const [s, rows] of Object.entries(seasonRows)) for (const r of rows) { if (ids.has(r.espn_event_id)) dup++; ids.set(r.espn_event_id, s) }
  add('no espn_event_id in two places (any season)', dup === 0, `duplicates=${dup}`)
  const noStart = Object.values(seasonRows).flat().filter(r => !Number.isFinite(Date.parse(r.start_time))).length
  add('every row has a parseable start_time (the order is (date, start_time, id))', noStart === 0, `unparseable=${noStart}`)
  for (const season of Object.keys(seasonRows)) {
    const w = windowsOf(season).season
    const outside = seasonRows[season].filter(r => r.date < w.from || r.date > w.to).length
    add(`${season}: every row is dated inside the season window ${w.from}..${w.to}`, outside === 0, `outside=${outside}`)
  }
  if (archive !== null) {
    const main = new Set(LABELS)
    const mine = new Map(dev.filter(r => main.has(r.sport)).map(r => [String(r.espn_event_id), r]))
    const theirs = new Map(archive.filter(r => main.has(r.sport)).map(r => [String(r.espn_event_id), r]))
    const missing = [...theirs.keys()].filter(id => !mine.has(id)), extra = [...mine.keys()].filter(id => !theirs.has(id))
    const diff = [...theirs.keys()].filter(id => mine.has(id) && (Number(mine.get(id).home_score) !== Number(theirs.get(id).home_score) || Number(mine.get(id).away_score) !== Number(theirs.get(id).away_score)))
    add(`${RULE.devSeason} ESPN direct equals the archive's rows (second source): same event ids, same scores`, missing.length === 0 && extra.length === 0 && diff.length === 0, `archive=${theirs.size} espn=${mine.size} missing=${missing.length}${missing.length ? ' ' + missing.slice(0, 6).join(',') : ''} extra=${extra.length}${extra.length ? ' ' + extra.slice(0, 6).join(',') : ''} scoreDiff=${diff.length}${diff.length ? ' ' + diff.slice(0, 6).join(',') : ''}`)
  }
  return out
}

/** OUTCOME-BLIND progress of the forward test. Stage 1 (cheap) reads the forward days up to `through` (main slugs, no score ever read) and counts completed events per label; only when those equal 54 / 54 / 36 does stage 2 read the whole 2026-27 main window
 *  and make the E4(c)(d)(e) counts (league phase by the counting rule, 36 clubs on N, STATUS_FULL_TIME, no club twice on a date). `lookahead` is a status report's way to list the days after today (the gate never sets it). */
export async function progress(opts) {
  const out = await progressInner(opts)
  assertOutcomeBlind(out)   // on EVERY return, not only the complete one: no score key can ride out in a partial result
  return out
}
async function progressInner({ get, today, through = null, spacingMs = 0, log = () => {} }) {
  const to = minDay(through ?? today, FORWARD_HORIZON)
  const fwd = { from: RULE.forward.forwardFrom, to }
  const out = { schema: 'uefa-candidate-e-progress-v1', outcomeBlind: true, today, through: to, forwardFrom: fwd.from, stage: 'cheap', complete: false, reads: 0 }
  const expected = RULE.forward.expectedForward
  const zero = () => Object.fromEntries(LABELS.map(l => [l, 0]))
  out.forwardCompleted = zero(); out.forwardListed = zero(); out.expectedForward = expected
  if (to < fwd.from) { out.note = 'the forward window has not opened'; return out }
  const mainPlan = SLUGS.filter(s => s.kind === 'main').map(s => ({ ...s, days: daysBetween(fwd.from, to) }))
  const r1 = await collect({ plan: mainPlan, get, spacingMs, blindOnly: true, log })
  if (r1.stopped) return { ...out, stopped: r1.stopped }
  out.reads += r1.reads
  for (const r of r1.rows) { out.forwardListed[r.sport]++; if (r.completed === true) out.forwardCompleted[r.sport]++ }
  const remaining = r1.rows.filter(r => r.completed !== true)
  out.remainingListed = remaining.length
  out.lastRemainingDate = remaining.length ? remaining.map(r => r.date).sort().at(-1) : null
  out.firstRemainingDate = remaining.length ? remaining.map(r => r.date).sort()[0] : null
  const cheapOk = LABELS.every(l => out.forwardCompleted[l] === expected[l])
  if (!cheapOk) return out
  out.stage = 'full'
  const full = SLUGS.filter(s => s.kind === 'main').map(s => ({ ...s, days: daysBetween(windowsOf(RULE.testSeason).main.from, to) }))
  const r2 = await collect({ plan: full, get, spacingMs, blindOnly: true, log })
  if (r2.stopped) return { ...out, stopped: r2.stopped }
  out.reads += r2.reads
  const done = r2.rows.filter(r => r.completed === true)
  const lp = leaguePhaseRows(done)
  out.leaguePhase = { perLabel: lp.perLabel, distinctClubs: lp.distinctClubs, clubsNotOnN: lp.clubsNotOnN.length, twoOnOneDate: lp.twoOnOneDate, sameClub: lp.sameClub, rows: lp.rows.length }
  const fwdCounts = zero()
  for (const r of lp.rows) if (r.date >= fwd.from) fwdCounts[r.sport]++
  out.leaguePhaseForward = fwdCounts
  out.badStatus = lp.rows.filter(r => !RULE.leaguePhaseStatus.includes(r.status)).length
  out.complete = LABELS.every(l => lp.perLabel[l] === RULE.forward.expectedTotalLeaguePhase[l] && lp.distinctClubs[l] === RULE.clubsPerCompetition && fwdCounts[l] === expected[l]) &&
    lp.rows.length === RULE.forward.totalLeaguePhase && lp.clubsNotOnN.length === 0 && lp.twoOnOneDate === 0 && lp.sameClub === 0 && out.badStatus === 0 && r2.duplicates === 0
  return out
}

/** A census of kinds (counts only) over `plan`: per slug the tally, and the events found outside the slug kind's standard window of `season`. */
export async function census({ plan, get, spacingMs = 0, season = null, log = () => {} }) {
  const res = await collect({ plan, get, spacingMs, blindOnly: true, log })
  if (res.stopped) return { stopped: res.stopped, statuses: res.statuses }
  const w = season === null ? null : windowsOf(season)
  const perSlug = {}
  for (const s of SLUGS) perSlug[s.slug] = { listed: 0, completed: 0, outsideStandardWindow: 0, phases: {} }
  for (const r of res.rows) {
    const p = perSlug[r.slug]
    p.listed++
    if (r.completed === true) p.completed++
    p.phases[String(r.phase)] = (p.phases[String(r.phase)] ?? 0) + 1
    const kind = SLUGS.find(s => s.slug === r.slug).kind
    if (w !== null && (r.date < w[kind].from || r.date > w[kind].to)) p.outsideStandardWindow++
  }
  return { statuses: res.statuses, reads: res.reads, perSlug, tallies: res.tallies, duplicates: res.duplicates, crossLabelDuplicates: res.crossLabelDuplicates, window: w }
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------
const sha256 = b => createHash('sha256').update(b).digest('hex')
const arg = (argv, k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }

/** The command line, with the arguments as a parameter so a check can drive it in process. Returns the exit status. */
export async function cli(argv) {
  try { return await run(argv) } catch (e) { console.error(`ERROR: ${e && e.message ? e.message : e}`); return 1 }
}
async function run(argv) {
  const mode = arg(argv, '--mode')
  const out = arg(argv, '--out')
  const spacingMs = Number(arg(argv, '--spacing-ms') ?? '350')
  const get = url => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) })
  const log = m => console.log(m)
  const write = (name, obj) => { const text = JSON.stringify(obj, null, 1) + '\n'; fs.writeFileSync(name, text); console.log(`sha256 ${sha256(text)}  ${name}  (${Buffer.byteLength(text)} bytes)`) }
  const usage = () => { console.error('usage: node scripts/uefa-candidate-e-data.mjs --mode census (--from D --to D | --season S [--full]) | history --out F [--seasons a,b] | season --season S --through D --out F [--blind-from D] | progress --today D [--through D] [--out F] | frozen-check [--out F]'); return 2 }
  if (mode === 'census') {
    const from = arg(argv, '--from'), to = arg(argv, '--to'), season = arg(argv, '--season')
    let plan
    if (season) plan = planFor({ season, through: arg(argv, '--through'), full: argv.includes('--full') })
    else if (DAY.test(from ?? '') && DAY.test(to ?? '') && from <= to && daysBetween(from, to).length <= 400) plan = SLUGS.map(s => ({ ...s, days: daysBetween(from, to) }))
    else return usage()
    const res = await census({ plan, get, spacingMs, season: season ?? null, log })
    if (res.stopped) { console.error(`STOP: ${res.stopped}; nothing written`); return 1 }
    console.log(`CENSUS ${season ? `season ${season}${argv.includes('--full') ? ' (every slug over the whole season)' : ''}` : `${from}..${to}`}: ${res.reads} reads ${JSON.stringify(res.statuses)}`)
    for (const [slug, p] of Object.entries(res.perSlug)) console.log(`${slug.padEnd(24)} listed ${String(p.listed).padStart(4)} completed ${String(p.completed).padStart(4)} outside the standard window ${p.outsideStandardWindow}  phases ${JSON.stringify(p.phases)}`)
    for (const [slug, t] of Object.entries(res.tallies)) console.log(`${slug.padEnd(24)} tally ${JSON.stringify({ skipped: t.skipped, dateMismatch: t.dateMismatch, statusNames: t.statusNames })}`)
    console.log(`duplicate event ids ${res.duplicates} ${JSON.stringify(res.crossLabelDuplicates)}`)
    return 0
  }
  if (mode === 'history') {
    if (!out || !/^uefa-candidate-e-history-[A-Za-z0-9._-]+\.json$/.test(path.basename(out))) return usage()
    const seasons = (arg(argv, '--seasons') ?? HISTORY_SEASONS.join(',')).split(',')
    if (!seasons.every(s => HISTORY_SEASONS.includes(s))) { console.error(`seasons must be among ${HISTORY_SEASONS.join(', ')}`); return 2 }
    const res = await collectHistory({ get, seasons, spacingMs, log })
    if (res.stopped) { console.error(`STOP: ${res.stopped}; statuses ${JSON.stringify(res.statuses)}; nothing written`); return 1 }
    const archivePath = arg(argv, '--archive')
    const archive = archivePath ? (JSON.parse(fs.readFileSync(archivePath, 'utf8')).rows ?? []) : null
    const hc = historyChecks(res.bundle.seasonRows, archive)
    for (const c of hc.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`)
    if (!hc.ok) { console.error('STOP: the history failed its own checks; nothing written'); return 1 }
    write(out, res.bundle)
    console.log(`${out}: ${JSON.stringify(Object.fromEntries(Object.entries(res.bundle.counts.perSeason).map(([s, c]) => [s, c.rows])))} rows by season; ${res.bundle.counts.reads} reads; duplicate event ids ${res.bundle.counts.duplicateEventIds}`)
    return 0
  }
  if (mode === 'season') {
    const season = arg(argv, '--season') ?? RULE.testSeason, through = arg(argv, '--through'), blindFrom = arg(argv, '--blind-from')
    if (!DAY.test(through ?? '') || !out || (blindFrom && !DAY.test(blindFrom))) return usage()
    const res = await collectSeason({ get, season, through, spacingMs, blindFrom, log })
    if (res.stopped) { console.error(`STOP: ${res.stopped}; statuses ${JSON.stringify(res.statuses)}; nothing written`); return 1 }
    write(out, res.bundle)
    console.log(`${out}: ${res.bundle.counts.rows} rows ${JSON.stringify(res.bundle.counts.byLabel)}; null scores ${res.bundle.counts.nullScores}; ${res.bundle.counts.reads} reads; duplicate event ids ${res.bundle.counts.duplicateEventIds}`)
    return 0
  }
  if (mode === 'progress') {
    const today = arg(argv, '--today') ?? new Date().toISOString().slice(0, 10), through = arg(argv, '--through')
    if (!DAY.test(today) || (through && !DAY.test(through))) return usage()
    const res = await progress({ get, today, through, spacingMs, log })
    const text = JSON.stringify(res, null, 1)
    console.log(text)
    if (out) fs.writeFileSync(out, text + '\n')
    return res.stopped ? 1 : 0
  }
  if (mode === 'frozen-check') {
    const frozenPath = RULE.forward.frozenBundlePath
    const frozenBytes = fs.readFileSync(frozenPath)
    console.log(`frozen bundle sha256 ${sha256(frozenBytes)} (pinned ${RULE.forward.frozenBundleSha256}): ${sha256(frozenBytes) === RULE.forward.frozenBundleSha256 ? 'equal' : 'DIFFERENT'}`)
    const frozen = JSON.parse(frozenBytes.toString('utf8')).rows
    const res = await collectSeason({ get, season: RULE.testSeason, through: RULE.forward.frozenThrough, spacingMs, log })
    if (res.stopped) { console.error(`STOP: ${res.stopped}`); return 1 }
    const cmp = compareFrozen(res.bundle.rows, frozen)
    console.log(`E4(f) as the runner makes it: ${cmp.ok ? 'PASS' : 'FAIL'}  count=${cmp.count} (expected ${cmp.expected}) missing=${cmp.missing.length} extra=${cmp.extra.length} mismatch=${cmp.mismatch.length}`)
    if (cmp.missing.length) console.log(`  missing ids: ${cmp.missing.slice(0, 20).join(', ')}`)
    if (cmp.extra.length) console.log(`  extra ids: ${cmp.extra.slice(0, 20).join(', ')}`)
    for (const m of cmp.mismatch.slice(0, 20)) console.log(`  mismatch ${m.id}: ${m.why.join('; ')}`)
    console.log(`2026-27 up to ${RULE.forward.frozenThrough}: ${JSON.stringify(res.bundle.counts.byLabel)}; reads ${res.bundle.counts.reads}; duplicate event ids ${res.bundle.counts.duplicateEventIds}; null scores ${res.bundle.counts.nullScores}`)
    const lp = leaguePhaseRows(res.bundle.rows)
    console.log(`league phase by the counting rule (frozen part): ${JSON.stringify(lp.perLabel)}; clubs ${JSON.stringify(lp.distinctClubs)}`)
    return cmp.ok ? 0 : 1
  }
  return usage()
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) cli(process.argv.slice(2)).then(c => { process.exitCode = c })
