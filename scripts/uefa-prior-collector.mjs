#!/usr/bin/env node
// Candidate E — Read-only, strictly outcome-blind multi-season UEFA names-only collector
// (outbox/cc-session-2026-11-28-uefa-prior-exploration.md §7.1).
//
// Reads ESPN public scoreboards for the 3 UEFA competitions and their 3 qualifying
// slugs across 3–5 seasons, writing ONLY:
//   teamId, name, competition, phase, date, venueCountry
// NO scores, NO outcomes, NO status-based winners, NO ratings, NO model numbers.
//
// Enforces outcome-blindness structurally:
//   1. Row allow-list (ALLOWED_ROW_KEYS) — no other key can be constructed on a row.
//   2. Deep forbidden-key scan (assertOutcomeBlind) — throws before any write if any
//      score/outcome/winner/status key appears anywhere in the output object.
//
// Also computes coverage of the 108 2026-27 UEFA league-phase club-slots (reading
// club names ONLY from the frozen bundle, never scores) so one workflow run answers
// whether multi-season UEFA + qualifying history suffices as a prior source.
//
// Usage:
//   node scripts/uefa-prior-collector.mjs --seasons 3 --out outbox/uefa-prior-names-3seasons.json
//   node scripts/uefa-prior-collector.mjs --from 2025-07-01 --to 2025-07-05 --out /tmp/sample.json

import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const SLUGS = [
  { slug: 'uefa.champions', label: 'UEFA Champions League', kind: 'main' },
  { slug: 'uefa.europa', label: 'UEFA Europa League', kind: 'main' },
  { slug: 'uefa.europa.conf', label: 'UEFA Europa Conference League', kind: 'main' },
  { slug: 'uefa.champions_qual', label: 'UEFA Champions League Qualifying', kind: 'qualifying' },
  { slug: 'uefa.europa_qual', label: 'UEFA Europa League Qualifying', kind: 'qualifying' },
  { slug: 'uefa.europa.conf_qual', label: 'UEFA Europa Conference League Qualifying', kind: 'qualifying' },
]

export const ALLOWED_ROW_KEYS = ['teamId', 'name', 'competition', 'phase', 'date', 'venueCountry']

export const FORBIDDEN_KEYS = [
  'score', 'scores', 'home_score', 'away_score', 'homeScore', 'awayScore',
  'winner', 'loser', 'outcome', 'result', 'results',
  'points', 'goals', 'goalsFor', 'goalsAgainst', 'goalDifference',
  'status', 'completed', 'records', 'form', 'advance',
  'statistics', 'leaders', 'headlines', 'linescores', 'shootoutScore',
]

export const SEASON_WINDOWS = [
  { season: '2025-26', mainFrom: '2025-09-01', mainTo: '2026-05-31', qualFrom: '2025-06-15', qualTo: '2025-09-05' },
  { season: '2024-25', mainFrom: '2024-09-01', mainTo: '2025-05-31', qualFrom: '2024-06-15', qualTo: '2024-09-05' },
  { season: '2023-24', mainFrom: '2023-09-01', mainTo: '2024-05-31', qualFrom: '2023-06-15', qualTo: '2023-09-05' },
  { season: '2022-23', mainFrom: '2022-09-01', mainTo: '2023-05-31', qualFrom: '2022-06-15', qualTo: '2022-09-05' },
  { season: '2021-22', mainFrom: '2021-09-01', mainTo: '2022-05-31', qualFrom: '2021-06-15', qualTo: '2021-09-05' },
]

// Outcome-blind spelling aliases carried from outbox/uefa-prior-coverage-2026-11-28.mjs.
export const CLUB_ALIASES = {
  'Paris Saint-Germain': 'PSG',
  'SC Freiburg': 'Freiburg',
  'Crystal Palace': 'C Palace',
  'Rayo Vallecano': 'Rayo',
  'Man United': 'Man Utd',
  'Ararat': 'Ararat-Armenia',
}

export const canonName = name => CLUB_ALIASES[name] ?? name

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer'
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const MAIN_LABELS = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League']

export function daysBetween(from, to) {
  if (!DAY_RE.test(from) || !DAY_RE.test(to)) throw new Error(`invalid date range: ${from}..${to}`)
  const start = Date.parse(from + 'T00:00:00Z')
  const end = Date.parse(to + 'T00:00:00Z')
  if (end < start) throw new Error(`end date before start date: ${from}..${to}`)
  const out = []
  for (let t = start; t <= end; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

export const shapeOk = p => p !== null && typeof p === 'object' && Array.isArray(p.events)

/** Extract strictly outcome-blind club-appearance rows from one ESPN scoreboard payload.
 *  Never reads score, winner, status, or any outcome field. */
export function extractNamesFromScoreboard(payload, competitionLabel, day) {
  if (!shapeOk(payload)) return null
  const rows = []
  for (const ev of payload.events) {
    const comp = ev?.competitions?.[0]
    if (!comp || !Array.isArray(comp.competitors)) continue
    const phase = ev.season?.slug ?? null
    const venueCountry = comp.venue?.address?.country ?? null
    for (const c of comp.competitors) {
      const team = c?.team
      if (!team) continue
      const idRaw = team.id
      if (idRaw === null || idRaw === undefined || String(idRaw).trim() === '') continue
      const name = team.shortDisplayName ?? team.displayName ?? null
      if (!name) continue
      rows.push({
        teamId: String(idRaw),
        name: String(name),
        competition: competitionLabel,
        phase: phase === null ? null : String(phase),
        date: day,
        venueCountry: venueCountry === null ? null : String(venueCountry),
      })
    }
  }
  return rows
}

/** Collect every key name anywhere in an object tree. */
export function allKeys(x, acc = new Set()) {
  if (Array.isArray(x)) {
    for (const v of x) allKeys(v, acc)
  } else if (x && typeof x === 'object') {
    for (const [k, v] of Object.entries(x)) {
      acc.add(k)
      allKeys(v, acc)
    }
  }
  return acc
}

/** Structural outcome-blindness guard. Throws if any forbidden key appears anywhere
 *  in `doc` or if any row carries a key outside `ALLOWED_ROW_KEYS`. */
export function assertOutcomeBlind(doc) {
  const keys = allKeys(doc)
  const forbiddenSet = new Set(FORBIDDEN_KEYS.map(k => k.toLowerCase()))
  const leaked = [...keys].filter(k => forbiddenSet.has(k.toLowerCase()))
  if (leaked.length > 0) {
    throw new Error(`OUTCOME-BLIND VIOLATION: forbidden key(s) present: ${leaked.join(', ')}`)
  }
  const allowed = new Set(ALLOWED_ROW_KEYS)
  if (Array.isArray(doc?.rows)) {
    for (let i = 0; i < doc.rows.length; i++) {
      const row = doc.rows[i]
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new Error(`OUTCOME-BLIND VIOLATION: row ${i} is not an object`)
      }
      const extra = Object.keys(row).filter(k => !allowed.has(k))
      if (extra.length > 0) {
        throw new Error(`OUTCOME-BLIND VIOLATION: row ${i} has non-allow-listed key(s): ${extra.join(', ')}`)
      }
      const missing = ALLOWED_ROW_KEYS.filter(k => !(k in row))
      if (missing.length > 0) {
        throw new Error(`OUTCOME-BLIND VIOLATION: row ${i} missing required key(s): ${missing.join(', ')}`)
      }
    }
  }
  return true
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** Read one ESPN scoreboard day with one retry on 5xx/network/shape errors and immediate stop on 403/429. */
export async function readDay(slug, day, get, spacingMs = 0) {
  const url = `${BASE}/${slug}/scoreboard?dates=${day.replaceAll('-', '')}`
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await get(url)
      if (res.status === 403 || res.status === 429) return { status: res.status, payload: null, stop: true }
      if (res.status === 200) {
        const payload = await res.json()
        if (shapeOk(payload)) return { status: 200, payload }
        if (attempt === 2) return { status: 200, payload: null, error: 'body without events array' }
      } else if (attempt === 2) {
        return { status: res.status, payload: null }
      }
    } catch (e) {
      if (attempt === 2) return { status: 0, payload: null, error: String(e).slice(0, 120) }
    }
    if (spacingMs > 0) await sleep(spacingMs * 4)
  }
  return { status: 0, payload: null }
}

/** Build the list of { slug, label, kind, days } queries for either N seasons or an explicit date window. */
export function buildPlan({ seasons = 3, from = null, to = null, slugs = SLUGS }) {
  if (from && to) {
    const days = daysBetween(from, to)
    return slugs.map(s => ({ ...s, days }))
  }
  const n = Number(seasons)
  if (!Number.isInteger(n) || n < 1 || n > SEASON_WINDOWS.length) {
    throw new Error(`seasons must be an integer between 1 and ${SEASON_WINDOWS.length}, got ${seasons}`)
  }
  const chosen = SEASON_WINDOWS.slice(0, n)
  return slugs.map(s => {
    const days = []
    for (const w of chosen) {
      const range = s.kind === 'qualifying' ? daysBetween(w.qualFrom, w.qualTo) : daysBetween(w.mainFrom, w.mainTo)
      days.push(...range)
    }
    return { ...s, days }
  })
}

/** Collect strictly outcome-blind club appearances across the planned slugs and days. */
export async function collectNames({ plan, get, spacingMs = 0 }) {
  const seen = new Set()
  const rows = []
  const byCompetition = {}
  let reads = 0
  for (const item of plan) {
    byCompetition[item.label] = 0
    for (const day of item.days) {
      reads++
      const r = await readDay(item.slug, day, get, spacingMs)
      if (r.payload === null) {
        return {
          stopped: `${item.slug} ${day} failed (http ${r.status}${r.error ? ', ' + r.error : ''}${r.stop ? ', not retried' : ''})`,
          reads,
          rows: [],
        }
      }
      const extracted = extractNamesFromScoreboard(r.payload, item.label, day)
      if (extracted === null) {
        return { stopped: `${item.slug} ${day} returned unexpected shape`, reads, rows: [] }
      }
      for (const row of extracted) {
        const key = `${row.teamId}|${row.competition}|${row.phase ?? ''}|${row.date}`
        if (seen.has(key)) continue
        seen.add(key)
        rows.push(row)
        byCompetition[item.label]++
      }
      if (spacingMs > 0) await sleep(spacingMs)
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.competition.localeCompare(b.competition) || a.teamId.localeCompare(b.teamId))
  const distinctClubs = new Set(rows.map(r => r.teamId)).size
  const withCountry = new Set(rows.filter(r => r.venueCountry).map(r => r.teamId)).size
  const doc = {
    schema: 'uefa-prior-names-v1',
    outcomeBlind: true,
    allowedRowKeys: [...ALLOWED_ROW_KEYS],
    reads,
    rowCount: rows.length,
    distinctClubs,
    distinctClubsWithVenueCountry: withCountry,
    byCompetition,
    rows,
  }
  assertOutcomeBlind(doc)
  return doc
}

/** Extract ONLY club names and competition labels from the 2026-27 frozen bundle.
 *  Never reads score or outcome fields. */
export function loadTargetSlotsFromBundle(bundlePath = 'outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json') {
  const raw = JSON.parse(fs.readFileSync(bundlePath, 'utf8'))
  const byComp = new Map(MAIN_LABELS.map(l => [l, new Set()]))
  for (const r of raw.rows ?? []) {
    if (!byComp.has(r.sport)) continue
    if (r.home) byComp.get(r.sport).add(canonName(String(r.home)))
    if (r.away) byComp.get(r.sport).add(canonName(String(r.away)))
  }
  const slots = []
  for (const [competition, names] of byComp.entries()) {
    for (const name of [...names].sort()) slots.push({ competition, name })
  }
  return slots
}

/** Measure how many of the target 2026-27 UEFA league-phase club-slots (108 total)
 *  are covered by the collected multi-season UEFA main + qualifying history. */
export function computeCoverage(historyRows, targetSlots) {
  const mainNames = new Set()
  const qualNames = new Set()
  const mainIds = new Set()
  const qualIds = new Set()
  const mainByComp = new Map(MAIN_LABELS.map(l => [l, new Set()]))

  for (const r of historyRows) {
    const cn = canonName(r.name)
    const isQual = r.competition.endsWith('Qualifying')
    if (isQual) {
      qualNames.add(cn)
      qualIds.add(r.teamId)
    } else {
      mainNames.add(cn)
      mainIds.add(r.teamId)
      if (mainByComp.has(r.competition)) mainByComp.get(r.competition).add(cn)
    }
  }

  const perCompetition = {}
  let totalSlots = 0
  let coveredAny = 0
  let coveredMain = 0
  let coveredQualifyingOnly = 0
  let coveredSameCompetition = 0
  const uncovered = []

  for (const slot of targetSlots) {
    totalSlots++
    const cn = canonName(slot.name)
    const inMain = (slot.teamId && mainIds.has(slot.teamId)) || mainNames.has(cn)
    const inQual = (slot.teamId && qualIds.has(slot.teamId)) || qualNames.has(cn)
    const inSame = mainByComp.get(slot.competition)?.has(cn) ?? false

    perCompetition[slot.competition] ??= { slots: 0, coveredAny: 0, coveredMain: 0, coveredQualifyingOnly: 0, coveredSameCompetition: 0, uncovered: [] }
    const bucket = perCompetition[slot.competition]
    bucket.slots++
    if (inSame) { coveredSameCompetition++; bucket.coveredSameCompetition++ }
    if (inMain) {
      coveredMain++; bucket.coveredMain++
      coveredAny++; bucket.coveredAny++
    } else if (inQual) {
      coveredQualifyingOnly++; bucket.coveredQualifyingOnly++
      coveredAny++; bucket.coveredAny++
    } else {
      uncovered.push({ competition: slot.competition, name: cn })
      bucket.uncovered.push(cn)
    }
  }

  const summary = {
    totalSlots,
    coveredAny,
    coveredAnyPct: totalSlots === 0 ? 0 : Math.round((coveredAny / totalSlots) * 1000) / 10,
    coveredMain,
    coveredQualifyingOnly,
    coveredSameCompetition,
    uncoveredCount: uncovered.length,
    perCompetition,
    uncovered,
  }
  assertOutcomeBlind(summary)
  return summary
}

// --- CLI ---------------------------------------------------------------------

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])

if (isMain) {
  const args = process.argv.slice(2)
  const flag = name => {
    const i = args.indexOf(name)
    return i >= 0 ? args[i + 1] : null
  }
  const seasons = flag('--seasons') ?? '3'
  const from = flag('--from')
  const to = flag('--to')
  const out = flag('--out')
  const spacingMs = Number(flag('--spacing-ms') ?? '150')
  const targetBundle = flag('--target-bundle') ?? 'outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json'

  const plan = buildPlan({ seasons: Number(seasons), from, to })
  const doc = await collectNames({ plan, get: url => fetch(url), spacingMs })
  if (doc.stopped) {
    console.error(`STOPPED: ${doc.stopped} (after ${doc.reads} reads)`)
    process.exit(1)
  }

  let coverage = null
  if (fs.existsSync(targetBundle)) {
    const targetSlots = loadTargetSlotsFromBundle(targetBundle)
    coverage = computeCoverage(doc.rows, targetSlots)
  }

  const output = { ...doc, coverage }
  assertOutcomeBlind(output)

  const json = JSON.stringify(output, null, 2) + '\n'
  const sha = createHash('sha256').update(json).digest('hex')
  if (out) {
    fs.writeFileSync(out, json)
    console.log(`wrote ${out} (${Buffer.byteLength(json)} bytes, sha256 ${sha})`)
  }
  console.log(`reads: ${doc.reads} | rows: ${doc.rowCount} | distinctClubs: ${doc.distinctClubs} | withVenueCountry: ${doc.distinctClubsWithVenueCountry}`)
  if (coverage) {
    console.log(`2026-27 coverage: ${coverage.coveredAny}/${coverage.totalSlots} (${coverage.coveredAnyPct}%) — main ${coverage.coveredMain}, qualifying-only +${coverage.coveredQualifyingOnly}, uncovered ${coverage.uncoveredCount}`)
  }
}
