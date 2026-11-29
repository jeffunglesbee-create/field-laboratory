#!/usr/bin/env node
// Verification checks for Candidate E (scripts/uefa-prior-collector.mjs).
// Proves structural outcome-blindness, all 6 UEFA slugs (3 main + 3 qualifying),
// retry/429 stop behavior, deduplication, and 108-slot 2026-27 coverage counting.
//
// Usage:
//   node scripts/check-uefa-prior-collector.mjs

import fs from 'node:fs'
import { createChecks, finish } from './checks.mjs'
import {
  SLUGS,
  ALLOWED_ROW_KEYS,
  FORBIDDEN_KEYS,
  extractNamesFromScoreboard,
  assertOutcomeBlind,
  buildPlan,
  collectNames,
  computeCoverage,
  loadTargetSlotsFromBundle,
  canonName,
} from './uefa-prior-collector.mjs'

const { check, summarize } = createChecks()

// 1. Slugs & allow-list
const expectedSlugs = [
  'uefa.champions',
  'uefa.europa',
  'uefa.europa.conf',
  'uefa.champions_qual',
  'uefa.europa_qual',
  'uefa.europa.conf_qual',
]
check('all 6 UEFA slugs (3 main + 3 qualifying) are configured',
  SLUGS.length === 6 && expectedSlugs.every(s => SLUGS.some(x => x.slug === s)),
  JSON.stringify(SLUGS.map(x => x.slug)))

check('ALLOWED_ROW_KEYS is strictly the 6 names-only fields',
  ALLOWED_ROW_KEYS.length === 6 &&
  ['teamId', 'name', 'competition', 'phase', 'date', 'venueCountry'].every(k => ALLOWED_ROW_KEYS.includes(k)),
  JSON.stringify(ALLOWED_ROW_KEYS))

check('FORBIDDEN_KEYS includes score, winner, outcome, and status',
  ['score', 'home_score', 'away_score', 'winner', 'outcome', 'status'].every(k => FORBIDDEN_KEYS.includes(k)))

// 2. Outcome-blind extraction from a realistic scoreboard payload carrying scores/winners/status
const richPayload = {
  events: [
    {
      id: '401999001',
      date: '2025-07-15T18:00Z',
      season: { slug: 'qualifying-round-1' },
      competitions: [
        {
          venue: { address: { country: 'Norway' } },
          status: { type: { completed: true, name: 'STATUS_FULL_TIME' } },
          competitors: [
            {
              homeAway: 'home',
              score: '3',
              winner: true,
              records: [{ summary: '1-0-0' }],
              team: { id: '2997', shortDisplayName: 'Bodø/Glimt', displayName: 'FK Bodø/Glimt' },
            },
            {
              homeAway: 'away',
              score: '1',
              winner: false,
              records: [{ summary: '0-0-1' }],
              team: { id: '9999', shortDisplayName: 'Paris Saint-Germain', displayName: 'Paris Saint-Germain' },
            },
          ],
        },
      ],
    },
  ],
}

const rows = extractNamesFromScoreboard(richPayload, 'UEFA Champions League Qualifying', '2025-07-15')
check('extractNamesFromScoreboard extracts 2 club rows from 1 event', Array.isArray(rows) && rows.length === 2)
check('extracted rows carry ONLY ALLOWED_ROW_KEYS and zero score/winner/status fields',
  rows.every(r =>
    Object.keys(r).length === ALLOWED_ROW_KEYS.length &&
    Object.keys(r).every(k => ALLOWED_ROW_KEYS.includes(k)) &&
    !('score' in r) && !('winner' in r) && !('status' in r)))
check('extracted row fields match teamId, name, competition, phase, date, venueCountry',
  rows[0].teamId === '2997' &&
  rows[0].name === 'Bodø/Glimt' &&
  rows[0].competition === 'UEFA Champions League Qualifying' &&
  rows[0].phase === 'qualifying-round-1' &&
  rows[0].date === '2025-07-15' &&
  rows[0].venueCountry === 'Norway')
const isBlind = doc => { try { return assertOutcomeBlind(doc) === true } catch { return false } }
check('assertOutcomeBlind accepts clean extracted rows', isBlind({ rows }))
check('extractNamesFromScoreboard returns null on malformed payload',
  extractNamesFromScoreboard({ notEvents: [] }, 'UEFA Champions League', '2025-07-15') === null)

// 3. Structural outcome-blindness rejections
const mustThrow = (label, doc) => {
  let threw = false
  try { assertOutcomeBlind(doc) } catch { threw = true }
  check(label, threw)
}
mustThrow('assertOutcomeBlind rejects a row with score', { rows: [{ ...rows[0], score: 3 }] })
mustThrow('assertOutcomeBlind rejects a row with home_score', { rows: [{ ...rows[0], home_score: 2 }] })
mustThrow('assertOutcomeBlind rejects a row with winner', { rows: [{ ...rows[0], winner: true }] })
mustThrow('assertOutcomeBlind rejects a row with status', { rows: [{ ...rows[0], status: 'STATUS_FULL_TIME' }] })
mustThrow('assertOutcomeBlind rejects a row with unknown extra key', { rows: [{ ...rows[0], extraField: 'x' }] })
mustThrow('assertOutcomeBlind rejects a nested outcome key', { meta: { outcome: 'H' }, rows: [] })

// 4. Plan builder
const plan3 = buildPlan({ seasons: 3 })
check('3-season plan covers all 6 slugs with qualifying windows shorter than main windows',
  plan3.length === 6 &&
  plan3.find(p => p.slug === 'uefa.champions').days.length > plan3.find(p => p.slug === 'uefa.champions_qual').days.length)
const planExplicit = buildPlan({ from: '2025-07-15', to: '2025-07-16' })
check('explicit date range plan has 2 days per slug', planExplicit.every(p => p.days.length === 2))

// 5. Collector: deduplication, retry on 500, immediate stop on 429
{
  let calls = 0
  const fakeGet = async url => {
    calls++
    if (calls === 1) return { status: 500, json: async () => ({}) }
    // Return duplicate event across two calls on the same day/slug if queried once; test dedup by duplicating competitor in payload
    const dupPayload = { events: [richPayload.events[0], richPayload.events[0]] }
    return { status: 200, json: async () => dupPayload }
  }
  const singlePlan = [{ slug: 'uefa.champions_qual', label: 'UEFA Champions League Qualifying', kind: 'qualifying', days: ['2025-07-15'] }]
  let res = null
  try { res = await collectNames({ plan: singlePlan, get: fakeGet, spacingMs: 0 }) } catch { res = { stopped: 'threw' } }
  check('collectNames retries once on 500 and succeeds', Boolean(res && !res.stopped) && calls === 2)
  check('collectNames deduplicates repeated club appearances on the same day', Boolean(res) && res.rowCount === 2 && res.distinctClubs === 2)
  check('collectNames output is marked outcomeBlind and passes assertOutcomeBlind',
    Boolean(res) && res.outcomeBlind === true && isBlind(res))
}

{
  let calls429 = 0
  const fake429 = async () => { calls429++; return { status: 429, json: async () => ({}) } }
  const singlePlan = [{ slug: 'uefa.champions', label: 'UEFA Champions League', kind: 'main', days: ['2025-09-16'] }]
  const res = await collectNames({ plan: singlePlan, get: fake429, spacingMs: 0 })
  check('collectNames stops immediately on 429 without retrying', Boolean(res.stopped) && calls429 === 1)
}

// 6. Coverage counting (main + qualifying-only + alias + uncovered)
{
  const history = [
    { teamId: '1', name: 'Paris Saint-Germain', competition: 'UEFA Champions League', phase: 'league-phase', date: '2024-09-18', venueCountry: 'France' },
    { teamId: '2', name: 'Bodø/Glimt', competition: 'UEFA Champions League Qualifying', phase: 'qualifying', date: '2024-07-23', venueCountry: 'Norway' },
    { teamId: '3', name: 'Freiburg', competition: 'UEFA Europa League', phase: 'league-phase', date: '2024-09-25', venueCountry: 'Germany' },
  ]
  const targets = [
    { competition: 'UEFA Champions League', name: 'PSG' },
    { competition: 'UEFA Champions League', name: 'Bodø/Glimt' },
    { competition: 'UEFA Europa League', name: 'SC Freiburg' },
    { competition: 'UEFA Europa Conference League', name: 'Debut FC' },
  ]
  const cov = computeCoverage(history, targets)
  check('canonName maps aliases consistently', canonName('Paris Saint-Germain') === 'PSG' && canonName('SC Freiburg') === 'Freiburg')
  check('computeCoverage counts main, qualifying-only, same-competition, and uncovered accurately',
    cov.totalSlots === 4 &&
    cov.coveredAny === 3 &&
    cov.coveredMain === 2 &&
    cov.coveredQualifyingOnly === 1 &&
    cov.coveredSameCompetition === 2 &&
    cov.uncoveredCount === 1 &&
    cov.uncovered[0].name === 'Debut FC',
    JSON.stringify(cov))
}

// 7. Real 2026-27 frozen bundle slot loader (names-only, 108 club-slots)
const bundlePath = 'outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json'
if (fs.existsSync(bundlePath)) {
  const slots = loadTargetSlotsFromBundle(bundlePath)
  check('loadTargetSlotsFromBundle loads all 108 2026-27 UEFA league-phase club-slots (names-only)',
    slots.length === 108 && assertOutcomeBlind({ slots }) === true,
    `got ${slots.length} slots`)
}

finish(summarize())
