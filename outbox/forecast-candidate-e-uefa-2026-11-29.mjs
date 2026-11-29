// PRE-REGISTERED RULE FOR CANDIDATE E (IN-HOUSE MULTI-SEASON ESPN ELO UEFA FORECASTER), 2026-11-29.
// Written for docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md and outbox/cc-session-2026-11-28-uefa-prior-exploration.md.
//
// THIS FILE, AT THE COMMIT THAT FIXES THE RULE, HOLDS ONLY THE RULE AND NO SCORING CODE.
// When this file is committed, ZERO forward 2026-27 matches (dated >= 2026-11-27) have been read, printed, or scored.
// The scoring tooling, independent implementation, checks, mutation harness, and gate workflow are committed AFTER this commit,
// leaving the RULE block below byte-identical (its sha256 is printed by `--print-rule-hash` and recorded in Commit 1's message).
//
//   Usage:
//     node outbox/forecast-candidate-e-uefa-2026-11-29.mjs --print-rule-hash
//     node outbox/forecast-candidate-e-uefa-2026-11-29.mjs --print-rule
//
//   Hash by hand:
//     sed -n '/^\/\/ ==== RULE BEGIN$/,/^\/\/ ==== RULE END$/p' outbox/forecast-candidate-e-uefa-2026-11-29.mjs | head -c -1 | sha256sum
//
// Exports: RULE, decide, gateDecision, ruleBlock, ruleBlockSha256, MARKER_LINES.
// LICENCE of ESPN public scoreboard data is not assessed here (STANDARDS Rule 45): flagged for a human.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const SELF_PATH = fileURLToPath(import.meta.url)
const sha256 = b => createHash('sha256').update(b).digest('hex')

// ==== RULE BEGIN
// PRE-REGISTRATION RULE FOR CANDIDATE E (2026-11-29), VERSION 1.
// Fixed before any forward 2026-27 match (dated >= 2026-11-27) is read, printed, or scored.
// The block bytes are from the first character of the RULE BEGIN marker line to the last character of the RULE END marker line inclusive,
// UTF-8, ASCII only, LF line endings, no trailing newline. Each marker line occurs exactly once as a whole line.
// RULE_COMMIT is the commit on main that introduces this file alone with `RULE block sha256: <64 hex>` in its commit message.
//
// 1. PRIOR AND RATING ENGINE (IN-HOUSE MULTI-SEASON ESPN ELO).
//   Competitions: all 6 UEFA slugs from ESPN public scoreboards:
//     Main competitions (K = 20):
//       uefa.champions       -> UEFA Champions League (N = 8 league-phase matches per club)
//       uefa.europa          -> UEFA Europa League (N = 8 league-phase matches per club)
//       uefa.europa.conf     -> UEFA Europa Conference League (N = 6 league-phase matches per club)
//     Qualifying competitions (K = 15):
//       uefa.champions_qual  -> UEFA Champions League Qualifying
//       uefa.europa_qual     -> UEFA Europa League Qualifying
//       uefa.europa.conf_qual -> UEFA Europa Conference League Qualifying
//   Identity: every club is keyed strictly by ESPN team.id (string). Club names and aliases are never used in ratings or scoring.
//   Initial rating: every unseen club enters at R_0 = 1500.0 (mean).
//   Season-boundary carry-over: applied once to every rated club before each new season boundary (2023-24, 2024-25, 2025-26, 2026-27):
//     R_new = 1500 + 0.85 * (R_old - 1500)   (carry = 0.85, from E7 in outbox/cc-session-2026-11-28-uefa-prior-exploration.md).
//   Match ordering: within each season, all completed matches across all 6 slugs are processed strictly in ascending order of
//     (date, Date.parse(start_time), Number(espn_event_id)).
//   Pre-match forecast before update: any forecast for a match uses ONLY the two clubs' pre-match ratings R_h, R_a.
//   Match update (applied strictly AFTER any forecast for that match, only when both scores are non-null non-negative integers):
//     Expected home score: E_h = 1 / (1 + 10 ^ (-(R_h - R_a + H_elo) / 400)), with H_elo = 50.
//     Actual home score:   S_h = 1 (home_score > away_score), 0.5 (home_score === away_score), 0 (home_score < away_score).
//     K-factor:            K = 20 for main UEFA competition matches, K = 15 for qualifying matches (*_qual).
//     Margin multiplier:   M = 1 + 0.5 * Math.log(1 + Math.abs(home_score - away_score))  (M = 1 for draws).
//     Update:              delta = K * M * (S_h - E_h);  R_h = R_h + delta;  R_a = R_a - delta.
//
// 2. OUTCOME MAP (3-WAY PROBABILITIES) AND DEVELOPMENT-ONLY FITTING PROCEDURE.
//   Given pre-match Elo ratings R_h and R_a:
//     g = (R_h - R_a) / 400
//     d = g + home
//     pDraw = share
//     pHome = (1 - share) * logistic(d / scale),  where logistic(z) = 1 / (1 + Math.exp(-z))
//     pAway = 1 - pDraw - pHome
//   Deterministic MLE fitting procedure (development-only, strictly on the 2025-26 league-phase matches, n = 396;
//   NEVER touching any 2026-27 forward match):
//     Because the 3-way log-likelihood factorizes into draw vs non-draw and home vs away given non-draw:
//       (a) share = round2(clamp(nDraw / nTotal, 0.05, 0.45)).
//       (b) On non-draw matches (y = 0 home win -> t = 1, y = 2 away win -> t = 0) with covariate g = (R_h - R_a) / 400,
//           fit binary logistic regression P(t = 1 | g) = logistic(alpha + beta * g) by Newton's method from (0, 1),
//           at most 100 iterations, stopping when Math.hypot(dAlpha, dBeta) < 1e-12.
//           If converged with finite beta > 0:
//             scale = round2(clamp(1 / beta, 0.10, 10.00))
//             home  = round2(clamp(alpha / beta, -3.00, 3.00))
//           Otherwise (degenerate development set): deterministic grid search over home in [-2.00, 2.00] and scale in [0.25, 5.00]
//           at step 0.01 maximizing the non-draw log-likelihood, breaking ties by smaller |home| then smaller scale.
//     Here round2(x) = Math.round(x * 100) / 100.
//
// 3. BENCHMARK (FROZEN FROM DEVELOPMENT SET).
//   BASE_RATE = [nHome / nTotal, nDraw / nTotal, nAway / nTotal] computed deterministically from the 2025-26 league-phase
//   development set (n = 396). The exact same three probabilities are used for every one of the 144 forward forecasts.
//   The benchmark is NEVER computed from the test set.
//
// 4. TEST SET (THE ONE BLIND FORWARD TEST).
//   All 144 remaining 2026-27 league-phase matches dated >= 2026-11-27:
//     UEFA Champions League: 54 matches (total 144 = 90 frozen + 54 forward)
//     UEFA Europa League: 54 matches (total 144 = 90 frozen + 54 forward)
//     UEFA Europa Conference League: 36 matches (total 108 = 72 frozen + 36 forward)
//   Every match is forecastable (no K = 3 minimum-matches exclusion).
//   The 252 frozen 2026-27 league-phase matches (date <= 2026-11-26) and all earlier seasons are INPUTS to Elo ratings only
//   and are NEVER scored in the test set.
//   League-phase counting rule (per main competition, per season): ordered by (date, Date.parse(start_time), Number(espn_event_id)),
//   a match is a league-phase match iff BOTH clubs have played fewer than N earlier events in that competition and season.
//
// 5. STATISTIC, PASS LINE, AND GUARDS (E1 TO E4).
//   Per forward match: Brier(p, y) = sum_{k=0..2} (p[k] - I(k === y))^2, where y = 0 (home win), 1 (draw), 2 (away win).
//   Paired difference: D_i = Brier(E_i, y_i) - Brier(BASE_RATE, y_i). NEGATIVE FAVORS CANDIDATE E.
//   Paired z-statistic: z = mean(D) / (sd(D) / sqrt(n)), where sd(D) uses sample denominator (n - 1). No rounding in statistics.
//   E4 (Integrity guard -- outcome-blind, evaluated FIRST before any outcome-bearing score is computed):
//     (a) RULE block sha256 cut directly from this file's bytes matches RULE_COMMIT (and git show of RULE_COMMIT).
//     (b) Scoring module scripts/uefa-candidate-e-score.mjs sha256 matches the pinned hash recorded at bundle/run time.
//     (c) Forward 2026-27 bundle has exact league-phase forward counts 54 / 54 / 36 (total 144, date >= 2026-11-27).
//     (d) 36 distinct clubs per main competition, every club reaching exactly 8 / 8 / 6 total 2026-27 league-phase matches (396 total).
//     (e) 0 duplicate espn_event_ids, 0 null scores in league-phase matches, every league-phase match has status STATUS_FULL_TIME,
//         0 same-club matches, 0 clubs with two matches on one date.
//     (f) Frozen 252 matches (date <= 2026-11-26) match outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json
//         (sha256 3ccdad96a359bbdc6f1e0608058dec23f26a04dcc944817d648594f28130735e): exact 252 espn_event_id set and equal
//         home_score, away_score, and start_time on every frozen match.
//     If E4 fails, scoring is unreachable and the verdict is STOPPED AT E4 (or NO VERDICT after 3 stops).
//   E1 (Primary pass line): on all 144 forward matches pooled, paired one-sided z <= -1.644853627 (alpha = 0.05; negative favors E).
//   E2 (Per-competition guard): each of UCL, UEL, UECL separately has finite paired z <= +1.0.
//   E3 (Calibration guard): home-win logistic slope on the 144 forward matches (logistic regression of I(y === 0) on [1, logit(pHome)]
//     by Newton's method from (0, 1), max 100 steps, step norm < 1e-12, SE = sqrt(invInfo[1][1]) > 0) is within 1.96 * SE of 1.0.
//
// 6. GATE AND DEADLINE.
//   The scheduled workflow uefa-candidate-e-gate.yml calls gateDecision(today, state) once daily (UTC).
//   It is strictly INERT (when history prerequisites are not yet ready) or WAIT until all 396 2026-27 league-phase matches
//   (252 frozen + 144 forward) are complete.
//   Deadline: 2027-02-15 (UTC). If no verdict is committed by a run started on or before 2027-02-15, the verdict is NO VERDICT.
//   Manual workflow_dispatch runs checks and gate inspection only and never scores.
//
// 7. DISCLOSED (WHAT WAS KNOWN WHEN THIS RULE WAS FIXED).
//   (a) External literature (outbox/cc-session-2026-11-28-uefa-prior-exploration.md):
//       E1: Csurilla & Csato (arXiv 2609.21674) ClubElo 1 Sep frozen rating on 600 UCL/UEL matches (2023-24 & 2024-25),
//       Brier 0.549 vs 0.621 (sum scale, gap 0.072).
//       E2: Winkelmann, Michels & Deutscher (arXiv 2508.20075, Table D1) ClubElo Dixon-Coles on 2025-26 UCL (0.5262) and UEL (0.5531).
//       E7: Season-boundary Elo carry-over 0.80-0.95 (0.85 chosen inside the flat optimum).
//   (b) Lab's 2025-26 fit (outbox/forecast-fit-uefa-2026-11-27.mjs, run 46071082308): Candidate U (table-only, K = 3)
//       CV z = -2.29 (gain 0.0316), frozen 2026-27 bundle (n = 90) z = +0.48 (+0.0159 Brier), verdict DO NOT BUILD.
//   (c) Lab's 2024-25 replication Look 1 (outbox/forecast-replicate-uefa-2026-11-28.mjs, run 46110744155, independently
//       verified in commit acc610ba): Candidate U crossed Look 1 and reached VERDICT: BUILD, leaving all 144 forward
//       2026-27 matches unspent.
//   (d) 2026-11-29 3-season names-only coverage measurement (outbox/uefa-prior-names-3seasons-2026-11-29.json, run 46226666888,
//       outcomeBlind: true): 95 of 108 (88%) 2026-27 league-phase club-slots covered by 3 seasons of UEFA main + qualifying
//       history (UCL 35/36, UEL 30/36, UECL 30/36; qualifying rounds rescued 14 clubs; 0 scores read).
//   (e) Zero 2026-27 forward matches (date >= 2026-11-27) have been read, printed, or scored.
const RULE = {
  candidate: 'E, in-house multi-season ESPN Elo UEFA forecaster',
  version: 1,
  elo: {
    initial: 1500.0,
    carryOver: 0.85,
    homeAdv: 50,
    scaleDivisor: 400,
    kMain: 20,
    kQual: 15,
    marginCoef: 0.5,
  },
  seasons: ['2022-23', '2023-24', '2024-25', '2025-26', '2026-27'],
  carryOverSeasons: ['2023-24', '2024-25', '2025-26', '2026-27'],
  devSeason: '2025-26',
  testSeason: '2026-27',
  N: {
    'UEFA Champions League': 8,
    'UEFA Europa League': 8,
    'UEFA Europa Conference League': 6,
  },
  mainSlugs: {
    'uefa.champions': 'UEFA Champions League',
    'uefa.europa': 'UEFA Europa League',
    'uefa.europa.conf': 'UEFA Europa Conference League',
  },
  qualSlugs: {
    'uefa.champions_qual': 'UEFA Champions League Qualifying',
    'uefa.europa_qual': 'UEFA Europa League Qualifying',
    'uefa.europa.conf_qual': 'UEFA Europa Conference League Qualifying',
  },
  fit: {
    devN: 396,
    shareMin: 0.05,
    shareMax: 0.45,
    scaleMin: 0.10,
    scaleMax: 10.00,
    homeMin: -3.00,
    homeMax: 3.00,
    maxIter: 100,
    stepTol: 1e-12,
    decimals: 2,
  },
  benchmark: {
    source: '2025-26 league-phase development set (n = 396), frozen across all 144 forward forecasts',
    devN: 396,
  },
  forward: {
    seasonFrom: '2026-08-01',
    frozenThrough: '2026-11-26',
    forwardFrom: '2026-11-27',
    deadline: '2027-02-15',
    frozenBundlePath: 'outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json',
    frozenBundleSha256: '3ccdad96a359bbdc6f1e0608058dec23f26a04dcc944817d648594f28130735e',
    frozenIds: 252,
    expectedForward: {
      'UEFA Champions League': 54,
      'UEFA Europa League': 54,
      'UEFA Europa Conference League': 36,
    },
    expectedTotalLeaguePhase: {
      'UEFA Champions League': 144,
      'UEFA Europa League': 144,
      'UEFA Europa Conference League': 108,
    },
    totalForward: 144,
    totalLeaguePhase: 396,
  },
  clubsPerCompetition: 36,
  leaguePhaseStatus: ['STATUS_FULL_TIME'],
  primary: { alpha: 0.05, z: -1.644853627 },
  foldMaxZ: 1.0,
  slopeSigma: 1.96,
  slopeStepTol: 1e-12,
  slopeMaxIter: 100,
  repairsMax: 2,
  independentTol: 1e-9,
}

const fin = v => typeof v === 'number' && Number.isFinite(v)

// m = { integrityOk, z, folds: [{ name, z }], slope, slopeSE }.
// Total verdict table: STOPPED AT E4 -> NO VERDICT -> DO NOT BUILD -> BUILD.
function decide(m) {
  if (m === null || typeof m !== 'object') return { verdict: 'NO VERDICT', failed: ['missing measurement object'] }
  if (m.integrityOk !== true) return { verdict: 'STOPPED AT E4', failed: ['E4 integrity guard failed'] }
  if (!fin(m.z)) return { verdict: 'NO VERDICT', failed: ['E1 pooled z is not a finite number'] }
  if (!(m.z <= RULE.primary.z)) return { verdict: 'DO NOT BUILD', failed: [`E1 pooled paired z ${m.z} is not <= ${RULE.primary.z}`] }
  const failed = []
  const names = Array.isArray(m.folds) ? m.folds.map(f => (f !== null && typeof f === 'object' ? f.name : undefined)) : []
  const expectedNames = Object.keys(RULE.N)
  if (!(names.length === expectedNames.length && expectedNames.every(n => names.filter(x => x === n).length === 1))) {
    failed.push('E2 folds do not match the three UEFA competitions')
  } else {
    for (const f of m.folds) {
      if (!(fin(f.z) && f.z <= RULE.foldMaxZ)) failed.push(`E2 ${f.name}: paired z ${f.z} is not a finite number <= ${RULE.foldMaxZ}`)
    }
  }
  if (!(fin(m.slope) && fin(m.slopeSE) && m.slopeSE > 0 && Math.abs(m.slope - 1) <= RULE.slopeSigma * m.slopeSE)) {
    failed.push(`E3 home-win slope ${m.slope} (SE ${m.slopeSE}) is not a finite number within ${RULE.slopeSigma} SE of 1`)
  }
  return { verdict: failed.length === 0 ? 'BUILD' : 'DO NOT BUILD', failed }
}

// today = UTC date 'YYYY-MM-DD' (malformed date throws).
// state = { historyReady, verdictCommitted, stops, repairs, allClubsOnN }.
// Returns one of: 'INERT', 'DONE', 'NO VERDICT', 'WAIT', 'RUN'.
function gateDecision(today, state) {
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today) || Number.isNaN(Date.parse(today + 'T00:00:00Z')) || new Date(Date.parse(today + 'T00:00:00Z')).toISOString().slice(0, 10) !== today) {
    throw new Error('today must be a UTC calendar date YYYY-MM-DD')
  }
  if (state === null || typeof state !== 'object') return 'INERT'
  const count = v => {
    if (v === undefined) return 0
    if (!Number.isInteger(v) || v < 0) throw new Error('stop or repair count must be a non-negative integer')
    return v
  }
  const flag = v => {
    if (v === undefined) return false
    if (typeof v !== 'boolean') throw new Error('gate flag must be a boolean')
    return v
  }
  const historyReady = flag(state.historyReady)
  const committed = flag(state.verdictCommitted)
  const stops = count(state.stops)
  const repairs = count(state.repairs)
  const allOnN = flag(state.allClubsOnN)
  if (committed) return 'DONE'
  if (today > RULE.forward.deadline) return 'NO VERDICT'
  if (!historyReady) return 'INERT'
  if (stops > RULE.repairsMax) return 'NO VERDICT'
  if (stops > repairs) return 'WAIT'
  return allOnN ? 'RUN' : 'WAIT'
}
// ==== RULE END

const src = fs.readFileSync(SELF_PATH, 'utf8')
const lines = src.split('\n')
const beginAt = lines.map((l, i) => (l === '// ==== RULE BEGIN' ? i : -1)).filter(i => i >= 0)
const endAt = lines.map((l, i) => (l === '// ==== RULE END' ? i : -1)).filter(i => i >= 0)
const ruleBlock = beginAt.length === 1 && endAt.length === 1 && endAt[0] > beginAt[0] ? lines.slice(beginAt[0], endAt[0] + 1).join('\n') : null
const ruleBlockSha256 = ruleBlock === null ? null : sha256(ruleBlock)
const MARKER_LINES = { begin: beginAt.length, end: endAt.length }

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(SELF_PATH)) {
  const argv = process.argv.slice(2)
  if (ruleBlock === null) {
    console.error(`the RULE block is missing or its marker lines do not each occur once (${JSON.stringify(MARKER_LINES)})`)
    process.exit(2)
  }
  if (argv.includes('--print-rule-hash')) {
    console.log(`${ruleBlockSha256}  RULE block, ${ruleBlock.length} characters`)
    process.exit(0)
  }
  if (argv.includes('--print-rule')) {
    console.log(ruleBlock)
    process.exit(0)
  }
  console.error('This file holds only the rule: nothing is collected, scored or fitted here. Use --print-rule-hash or --print-rule.')
  process.exit(2)
}

export { RULE, decide, gateDecision, ruleBlock, ruleBlockSha256, MARKER_LINES }
