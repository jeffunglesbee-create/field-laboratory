// Synthetic-season verification suite for Candidate E (in-house multi-season ESPN Elo UEFA forecaster).
// Runs in <1s with zero network calls and zero reads of any forward 2026-27 real data.
// Supports --self-test (required by scripts/mutate-copy-check.mjs).

import { execFileSync } from 'node:child_process'
import { createChecks, finish } from './checks.mjs'
import {
  RULE,
  RULE_COMMIT,
  RULE_SHA256,
  LABELS,
  ruleBlockSha256,
  blockSha256Of,
  applyCarryOver,
  kFactorFor,
  expectedHomeScore,
  marginMultiplier,
  updateEloMatch,
  runEloSeasons,
  probs,
  brier,
  fitOutcomeMap,
  computeBaseRate,
  homeSlope,
  scoreForward,
  evaluatePipeline,
  decide,
  gateDecision,
} from './uefa-candidate-e-score.mjs'
import { checkForwardBundleIntegrity } from './uefa-candidate-e-run.mjs'
import { scoreIndependent } from './uefa-candidate-e-independent.mjs'

const { check, summarize } = createChecks()

// Deterministic Mulberry32 PRNG for reproducible synthetic seasons.
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function addDays(isoDate, days) {
  return new Date(Date.parse(isoDate + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)
}

// Build a synthetic 5-season dataset (2022-23 .. 2026-27) with 36 clubs per main competition,
// exact 8 / 8 / 6 league-phase matches (144 / 144 / 108 = 396 per season), plus qualifying matches.
// In 2026-27, matchdays 0..4 (UCL/UEL) and 0..3 (UECL) are <= 2026-11-26 (252 frozen),
// and remaining matchdays are >= 2026-11-27 (54 / 54 / 36 = 144 forward).
function makeSyntheticUniverse({ seed = 42, signalStrength = 1.0 } = {}) {
  const rng = mulberry32(seed)
  const trueSkill = new Map()
  const compClubs = {
    'UEFA Champions League': [],
    'UEFA Europa League': [],
    'UEFA Europa Conference League': [],
  }
  let nextTeamId = 1001
  for (const label of LABELS) {
    for (let i = 0; i < 36; i++) {
      const id = String(nextTeamId++)
      compClubs[label].push(id)
      // Spread true skill smoothly from -2.0 to +2.0 scaled by signalStrength
      const raw = ((i - 17.5) / 8.5) * signalStrength
      trueSkill.set(id, raw)
    }
  }

  let eventId = 900000
  const seasonStartYear = {
    '2022-23': 2022,
    '2023-24': 2023,
    '2024-25': 2024,
    '2025-26': 2025,
    '2026-27': 2026,
  }

  function simScore(hId, aId) {
    const diff = (trueSkill.get(hId) ?? 0) - (trueSkill.get(aId) ?? 0) + 0.35
    const pDraw = 0.20
    const pHome = (1 - pDraw) * (1 / (1 + Math.exp(-diff * 1.4)))
    const u = rng()
    if (u < pHome) {
      const margin = rng() < 0.55 ? 1 : rng() < 0.85 ? 2 : 3
      const ag = rng() < 0.5 ? 0 : 1
      return [ag + margin, ag]
    }
    if (u < pHome + pDraw) {
      const g = rng() < 0.45 ? 0 : rng() < 0.85 ? 1 : 2
      return [g, g]
    }
    const margin = rng() < 0.55 ? 1 : rng() < 0.85 ? 2 : 3
    const hg = rng() < 0.5 ? 0 : 1
    return [hg, hg + margin]
  }

  const seasonRows = {}
  const qualSlugs = [
    ['uefa.champions_qual', 'UEFA Champions League Qualifying', 'UEFA Champions League'],
    ['uefa.europa_qual', 'UEFA Europa League Qualifying', 'UEFA Europa League'],
    ['uefa.europa.conf_qual', 'UEFA Europa Conference League Qualifying', 'UEFA Europa Conference League'],
  ]

  for (const season of RULE.seasons) {
    const yr = seasonStartYear[season]
    const rows = []

    // Qualifying rounds in July/August (18 matches per competition = 54 per season)
    for (const [slug, qLabel, mainLabel] of qualSlugs) {
      const clubs = compClubs[mainLabel]
      const qDate = `${yr}-08-10`
      for (let i = 0; i < 18; i++) {
        const h = clubs[i]
        const a = clubs[35 - i]
        const [hs, as] = simScore(h, a)
        const eid = String(eventId++)
        rows.push({
          id: `${qLabel}_${qDate}_e${eid}`,
          sport: qLabel,
          slug,
          kind: 'qualifying',
          date: qDate,
          home: h,
          away: a,
          home_score: hs,
          away_score: as,
          start_time: `${qDate}T18:00:00Z`,
          espn_event_id: eid,
          status: 'STATUS_FULL_TIME',
        })
      }
    }

    // League-phase matches: 36 clubs -> 18 matches per matchday.
    // UCL & UEL: 8 matchdays (md 0..4 frozen <= 2026-11-26, md 5..7 forward >= 2026-11-27).
    // UECL: 6 matchdays (md 0..3 frozen <= 2026-11-26, md 4..5 forward >= 2026-11-27).
    const mdDates8 = [
      `${yr}-09-17`, `${yr}-10-01`, `${yr}-10-22`, `${yr}-11-05`, `${yr}-11-25`,
      `${yr}-12-10`, `${yr + 1}-01-21`, `${yr + 1}-01-29`,
    ]
    const mdDates6 = [
      `${yr}-10-03`, `${yr}-10-24`, `${yr}-11-07`, `${yr}-11-26`,
      `${yr}-12-12`, `${yr}-12-19`,
    ]
    const compSlug = {
      'UEFA Champions League': 'uefa.champions',
      'UEFA Europa League': 'uefa.europa',
      'UEFA Europa Conference League': 'uefa.europa.conf',
    }

    for (const label of LABELS) {
      const clubs = compClubs[label]
      const nRounds = RULE.N[label]
      const dates = nRounds === 8 ? mdDates8 : mdDates6
      // Circle-method pairing for distinct opponents each matchday, alternating home/away
      const arr = clubs.slice()
      for (let md = 0; md < nRounds; md++) {
        const date = dates[md]
        for (let i = 0; i < 18; i++) {
          const c1 = arr[i]
          const c2 = arr[35 - i]
          const flip = (md + i) % 2 === 1
          const h = flip ? c2 : c1
          const a = flip ? c1 : c2
          const [hs, as] = simScore(h, a)
          const eid = String(eventId++)
          rows.push({
            id: `${label}_${date}_e${eid}`,
            sport: label,
            slug: compSlug[label],
            kind: 'main',
            date,
            home: h,
            away: a,
            home_score: hs,
            away_score: as,
            start_time: `${date}T20:00:00Z`,
            espn_event_id: eid,
            status: 'STATUS_FULL_TIME',
          })
        }
        // Rotate all elements except arr[0]
        const last = arr.pop()
        arr.splice(1, 0, last)
      }
    }
    seasonRows[season] = rows
  }
  return { seasonRows, trueSkill, compClubs }
}

// 1. RULE block hash & RULE_COMMIT checks
check('RULE block sha256 matches pinned RULE_SHA256', ruleBlockSha256 === RULE_SHA256, ruleBlockSha256)
let committedBlockHash = null
try {
  const txt = execFileSync('git', ['show', `${RULE_COMMIT}:outbox/forecast-candidate-e-uefa-2026-11-29.mjs`], { encoding: 'utf8' })
  committedBlockHash = blockSha256Of(txt)
} catch {
  committedBlockHash = null
}
check('git show RULE_COMMIT matches RULE_SHA256', committedBlockHash === RULE_SHA256, `${RULE_COMMIT.slice(0, 8)} -> ${committedBlockHash}`)

// 2. Elo carry-over math
{
  const r = new Map([['A', 1700], ['B', 1300], ['C', 1500]])
  const next = applyCarryOver(r)
  check(
    'Elo season-boundary carry-over applies 1500 + 0.85 * (R - 1500)',
    Math.abs(next.get('A') - 1670) < 1e-12 &&
      Math.abs(next.get('B') - 1330) < 1e-12 &&
      Math.abs(next.get('C') - 1500) < 1e-12,
    `A=${next.get('A')} B=${next.get('B')} C=${next.get('C')}`,
  )
}

// 3. K-factor main vs qualifying
check(
  'K-factor is 20 for main UEFA matches and 15 for qualifying matches',
  kFactorFor({ slug: 'uefa.champions', sport: 'UEFA Champions League' }) === 20 &&
    kFactorFor({ slug: 'uefa.europa', sport: 'UEFA Europa League' }) === 20 &&
    kFactorFor({ slug: 'uefa.europa.conf', sport: 'UEFA Europa Conference League' }) === 20 &&
    kFactorFor({ slug: 'uefa.champions_qual', sport: 'UEFA Champions League Qualifying' }) === 15 &&
    kFactorFor({ slug: 'uefa.europa_qual', sport: 'UEFA Europa League Qualifying' }) === 15 &&
    kFactorFor({ slug: 'uefa.europa.conf_qual', sport: 'UEFA Europa Conference League Qualifying' }) === 15,
)

// 4. Margin multiplier & Elo update math
{
  const mDraw = marginMultiplier(1, 1)
  const m1 = marginMultiplier(2, 1)
  const m3 = marginMultiplier(3, 0)
  const expectedM3 = 1 + 0.5 * Math.log(4)
  check(
    'margin multiplier is 1 for draws and 1 + 0.5 * ln(1 + |hg - ag|) for wins',
    mDraw === 1 && Math.abs(m1 - (1 + 0.5 * Math.log(2))) < 1e-12 && Math.abs(m3 - expectedM3) < 1e-12,
    `mDraw=${mDraw} m1=${m1.toFixed(6)} m3=${m3.toFixed(6)}`,
  )

  const ratings = new Map([['10', 1600], ['20', 1500]])
  const eH = expectedHomeScore(1600, 1500)
  const expectedEH = 1 / (1 + Math.pow(10, -(100 + 50) / 400))
  const res = updateEloMatch(ratings, {
    sport: 'UEFA Champions League',
    slug: 'uefa.champions',
    home: '10',
    away: '20',
    home_score: 3,
    away_score: 0,
  })
  const expectedDelta = 20 * expectedM3 * (1 - expectedEH)
  check(
    'Elo update applies H_elo=50, K=20, log-margin multiplier, and symmetric +/- delta',
    Math.abs(eH - expectedEH) < 1e-12 &&
      Math.abs(res.delta - expectedDelta) < 1e-12 &&
      Math.abs(ratings.get('10') - (1600 + expectedDelta)) < 1e-12 &&
      Math.abs(ratings.get('20') - (1500 - expectedDelta)) < 1e-12,
    `delta=${res.delta.toFixed(6)}`,
  )
}

// 5. Pre-match ordering & zero leakage (match's own score NEVER leaks into its own forecast rating)
{
  const baseSeasons = {
    '2025-26': [
      { sport: 'UEFA Champions League', slug: 'uefa.champions', date: '2025-09-17', start_time: '2025-09-17T20:00:00Z', espn_event_id: '100', home: '1', away: '2', home_score: 2, away_score: 0, status: 'STATUS_FULL_TIME' },
      { sport: 'UEFA Champions League', slug: 'uefa.champions', date: '2025-10-01', start_time: '2025-10-01T20:00:00Z', espn_event_id: '101', home: '1', away: '2', home_score: 0, away_score: 4, status: 'STATUS_FULL_TIME' },
    ],
  }
  const altSeasons = {
    '2025-26': [
      baseSeasons['2025-26'][0],
      { ...baseSeasons['2025-26'][1], home_score: 5, away_score: 0 },
    ],
  }
  const run1 = runEloSeasons(baseSeasons, ['2025-26'])
  const run2 = runEloSeasons(altSeasons, ['2025-26'])
  const rec1 = run1.recordsBySeason['2025-26'][1]
  const rec2 = run2.recordsBySeason['2025-26'][1]
  check(
    'zero leakage: changing a match score does not change its own pre-match ratings',
    rec1.rHome === rec2.rHome && rec1.rAway === rec2.rAway && rec1.rHome > 1500 && rec1.rAway < 1500,
    `rHome=${rec1.rHome.toFixed(4)} rAway=${rec1.rAway.toFixed(4)}`,
  )
  check(
    'post-match update: changing a match score changes ratings after the match',
    run1.ratings.get('1') < run2.ratings.get('1') && run1.ratings.get('2') > run2.ratings.get('2'),
  )
}

// 6. Synthetic strong-signal & no-signal multi-season runs
const strong = makeSyntheticUniverse({ seed: 20261129, signalStrength: 1.3 })
const noise = makeSyntheticUniverse({ seed: 20261130, signalStrength: 0.0 })

const strongRes = evaluatePipeline({ seasonRows: strong.seasonRows, integrityOk: true })
const noiseRes = evaluatePipeline({ seasonRows: noise.seasonRows, integrityOk: true })

check(
  'MLE fitter converges on synthetic 396-match dev season with 2-decimal rounded constants',
  (() => {
    const { recordsBySeason } = runEloSeasons(strong.seasonRows)
    const dev = recordsBySeason['2025-26']
    const fit = fitOutcomeMap(dev)
    const is2dp = v => Math.abs(Math.round(v * 100) - v * 100) < 1e-9
    return dev.length === 396 && fit.converged && is2dp(fit.home) && is2dp(fit.scale) && is2dp(fit.share) && fit.scale > 0
  })(),
  `constants=${JSON.stringify(strongRes.constants)}`,
)

// 7. BASE_RATE and constants are strictly dev-only (zero leakage from forward test outcomes)
{
  const flipped = {
    ...strong.seasonRows,
    '2026-27': strong.seasonRows['2026-27'].map(r => (
      r.date >= RULE.forward.forwardFrom ? { ...r, home_score: 0, away_score: 3 } : r
    )),
  }
  const flippedRes = evaluatePipeline({ seasonRows: flipped, integrityOk: true })
  check(
    'BASE_RATE and fitted constants are invariant to forward 2026-27 outcomes',
    JSON.stringify(strongRes.constants) === JSON.stringify(flippedRes.constants) &&
      JSON.stringify(strongRes.baseCounts) === JSON.stringify(flippedRes.baseCounts),
  )
}

// 8. Strong-signal synthetic universe reaches BUILD; no-signal reaches DO NOT BUILD
check(
  'strong-signal synthetic 5-season universe scores all 144 forward matches and reaches BUILD',
  strongRes.stats.n === 144 && strongRes.verdict === 'BUILD' && strongRes.stats.z <= RULE.primary.z,
  `verdict=${strongRes.verdict} z=${strongRes.stats.z.toFixed(4)} slope=${strongRes.stats.slope.toFixed(4)}`,
)
check(
  'no-signal synthetic 5-season universe scores all 144 forward matches and reaches DO NOT BUILD',
  noiseRes.stats.n === 144 && noiseRes.verdict === 'DO NOT BUILD',
  `verdict=${noiseRes.verdict} z=${noiseRes.stats.z.toFixed(4)}`,
)

// 9. Verdict table & guards E1, E2, E3, E4
{
  const goodFolds = LABELS.map(name => ({ name, z: -0.8 }))
  check('decide() -> BUILD when E1, E2, E3, E4 all hold', decide({ integrityOk: true, z: -1.65, folds: goodFolds, slope: 1.0, slopeSE: 0.2 }).verdict === 'BUILD')
  check('decide() -> DO NOT BUILD when E1 fails (z > -1.644853627)', decide({ integrityOk: true, z: -1.64, folds: goodFolds, slope: 1.0, slopeSE: 0.2 }).verdict === 'DO NOT BUILD')
  const badFold = [{ name: LABELS[0], z: -2.0 }, { name: LABELS[1], z: -2.0 }, { name: LABELS[2], z: 1.01 }]
  check('decide() -> DO NOT BUILD when E2 per-competition guard fails (z > 1.0)', decide({ integrityOk: true, z: -2.5, folds: badFold, slope: 1.0, slopeSE: 0.2 }).verdict === 'DO NOT BUILD')
  check('decide() -> DO NOT BUILD when E3 calibration slope exceeds 1.96*SE from 1.0', decide({ integrityOk: true, z: -2.5, folds: goodFolds, slope: 1.5, slopeSE: 0.2 }).verdict === 'DO NOT BUILD')
  check('decide() -> DO NOT BUILD when E3 slopeSE <= 0 or NaN', decide({ integrityOk: true, z: -2.5, folds: goodFolds, slope: NaN, slopeSE: NaN }).verdict === 'DO NOT BUILD')
  check('decide() -> STOPPED AT E4 when integrityOk !== true', decide({ integrityOk: false, z: -3.0, folds: goodFolds, slope: 1.0, slopeSE: 0.1 }).verdict === 'STOPPED AT E4')
  check('decide() -> NO VERDICT when z is non-finite', decide({ integrityOk: true, z: NaN, folds: goodFolds, slope: 1.0, slopeSE: 0.1 }).verdict === 'NO VERDICT')

  const nonConv = homeSlope([0.6, 0.4, 0.7, 0.3], [1, 0, 1, 0], 0)
  check('homeSlope returns NaN on non-convergence (maxIter=0)', Number.isNaN(nonConv.slope) && Number.isNaN(nonConv.se))

  const stopped = evaluatePipeline({ seasonRows: strong.seasonRows, integrityOk: false })
  check('evaluatePipeline stops at E4 without scoring when integrityOk is false', stopped.verdict === 'STOPPED AT E4' && stopped.scored === false)
}

// 10. E4 outcome-blind forward bundle integrity checks
{
  const rows26 = strong.seasonRows['2026-27'].filter(r => r.kind === 'main')
  const frozen252 = rows26.filter(r => r.date <= RULE.forward.frozenThrough)
  const okRes = checkForwardBundleIntegrity(rows26, { frozenRows: frozen252 })
  check('E4 passes on valid 396-match (252 frozen + 144 forward) synthetic 2026-27 bundle', okRes.ok)

  const dupRows = rows26.concat([{ ...rows26[0] }])
  check('E4 rejects duplicate espn_event_id', !checkForwardBundleIntegrity(dupRows, { frozenRows: frozen252 }).ok)

  const nullScoreRows = rows26.map((r, i) => (i === 10 ? { ...r, home_score: null } : r))
  check('E4 rejects null score in league-phase match', !checkForwardBundleIntegrity(nullScoreRows, { frozenRows: frozen252 }).ok)

  const badStatusRows = rows26.map((r, i) => (i === 10 ? { ...r, status: 'STATUS_FINAL_PEN' } : r))
  check('E4 rejects non-STATUS_FULL_TIME league-phase match', !checkForwardBundleIntegrity(badStatusRows, { frozenRows: frozen252 }).ok)

  const tamperedFrozen = rows26.map(r => (r.espn_event_id === frozen252[0].espn_event_id ? { ...r, home_score: Number(r.home_score) + 1 } : r))
  check('E4 rejects tampered frozen match score', !checkForwardBundleIntegrity(tamperedFrozen, { frozenRows: frozen252 }).ok)

  const missingFwd = rows26.slice(0, -1)
  check('E4 rejects incomplete forward bundle (143 instead of 144)', !checkForwardBundleIntegrity(missingFwd, { frozenRows: frozen252 }).ok)
}

// 11. gateDecision total table
{
  check('gateDecision -> INERT when historyReady is false', gateDecision('2026-12-01', { historyReady: false, allClubsOnN: false }) === 'INERT')
  check('gateDecision -> WAIT when historyReady true and forward incomplete', gateDecision('2026-12-01', { historyReady: true, allClubsOnN: false }) === 'WAIT')
  check('gateDecision -> RUN when historyReady true and allClubsOnN true before deadline', gateDecision('2027-01-30', { historyReady: true, allClubsOnN: true }) === 'RUN')
  check('gateDecision -> DONE when verdictCommitted is true', gateDecision('2027-03-01', { historyReady: true, verdictCommitted: true, allClubsOnN: false }) === 'DONE')
  check('gateDecision -> NO VERDICT after deadline 2027-02-15', gateDecision('2027-02-16', { historyReady: true, allClubsOnN: false }) === 'NO VERDICT')
  let threw = false
  try { gateDecision('2027-02-30', { historyReady: true }) } catch { threw = true }
  check('gateDecision throws on malformed calendar date', threw)
}

// 12. Independent implementation agreement to 1e-9 on both synthetic fixtures
{
  const indepStrong = scoreIndependent(strong.seasonRows, { integrityOk: true })
  const indepNoise = scoreIndependent(noise.seasonRows, { integrityOk: true })
  const tol = RULE.independentTol
  const strongAgree =
    indepStrong.verdict === strongRes.verdict &&
    indepStrong.nForward === strongRes.stats.n &&
    Math.abs(indepStrong.z - strongRes.stats.z) < tol &&
    Math.abs(indepStrong.slope - strongRes.stats.slope) < tol &&
    Math.abs(indepStrong.slopeSE - strongRes.stats.slopeSE) < tol &&
    JSON.stringify(indepStrong.constants) === JSON.stringify(strongRes.constants) &&
    indepStrong.folds.every((f, i) => Math.abs(f.z - strongRes.stats.folds[i].z) < tol)

  const noiseAgree =
    indepNoise.verdict === noiseRes.verdict &&
    indepNoise.nForward === noiseRes.stats.n &&
    Math.abs(indepNoise.z - noiseRes.stats.z) < tol &&
    Math.abs(indepNoise.slope - noiseRes.stats.slope) < tol &&
    Math.abs(indepNoise.slopeSE - noiseRes.stats.slopeSE) < tol &&
    JSON.stringify(indepNoise.constants) === JSON.stringify(noiseRes.constants)

  check(
    'independent implementation agrees with pinned scorer to 1e-9 on strong-signal BUILD fixture',
    strongAgree,
    `dz=${Math.abs(indepStrong.z - strongRes.stats.z).toExponential(2)}`,
  )
  check(
    'independent implementation agrees with pinned scorer to 1e-9 on no-signal DO NOT BUILD fixture',
    noiseAgree,
    `dz=${Math.abs(indepNoise.z - noiseRes.stats.z).toExponential(2)}`,
  )
}

finish(summarize())
