// PRE-REGISTERED RULE: EPL Phase 2 Poisson Scoreline Model (Step 2).
// Committed ALONE before any 2021-22, 2022-23, or 2023-24 outcome or model number is read.
//
// ── BEGIN RULE ───────────────────────────────────────────────────────────────
//
// 1. PURPOSE.
//   Phase 2 of docs/CC-CMD-2026-09-11-epl-forecaster-phase1.md requires the season
//   simulation to emit SCORELINES (H, A), not W/D/L scalars, so that points,
//   goal difference (GD), and goals for (GF) tiebreaks and the 20x20 final-position
//   distribution are internally consistent.
//
// 2. DATA SPLIT (UNSPENT SEASONS ONLY; 2024-25 AND 2025-26 ARE SPENT AND EXCLUDED).
//   Source: openfootball/football.json (en.1.json), 380 matches per season, 20 clubs.
//     Training set: 2021-22 and 2022-23 (760 matches total).
//     Blind test set: 2023-24 (380 matches; NEVER read before this rule is committed).
//   Matches are ordered chronologically by (round/date, index). A club's pre-match
//   table state (Played, GoalsFor, GoalsAgainst) is computed strictly from earlier
//   matches in the same season (no hindsight).
//
// 3. MODEL FAMILY (SHRINKAGE POISSON SCORELINE MODEL).
//   Parameters theta = (muH, muA, cAtt, cDef, m):
//     muH  : baseline log home goal rate (around log(1.5))
//     muA  : baseline log away goal rate (around log(1.2))
//     cAtt : attack-rate sensitivity (>= 0)
//     cDef : defense-conceded sensitivity (>= 0)
//     m    : prior pseudo-matches of shrinkage toward league-mean goals/game mu0 (> 0)
//   Let mu0 = (sum of all goals in training / (2 * 760)), fixed from training.
//   For club i with pre-match (P_i, GF_i, GA_i):
//     alpha_i = (GF_i + m * mu0) / (P_i + m)
//     delta_i = (GA_i + m * mu0) / (P_i + m)
//   For home club h and away club a:
//     lambda_h = exp(muH + cAtt * log(alpha_h / mu0) + cDef * log(delta_a / mu0))
//     lambda_a = exp(muA + cAtt * log(alpha_a / mu0) + cDef * log(delta_h / mu0))
//   Scoreline distribution (independent Poisson, truncated/renormalized at maxGoals = 12):
//     P(H = x, A = y) = Pois(x | lambda_h) * Pois(y | lambda_a)
//   Induced W/D/L probabilities:
//     pHome = sum_{x > y} P(x, y),  pDraw = sum_{x == y} P(x, y),  pAway = sum_{x < y} P(x, y).
//
// 4. FITTING PROCEDURE (TRAINING SET ONLY: 2021-22 + 2022-23).
//   Maximize total scoreline log-likelihood over all 760 training matches via
//   deterministic coordinate/Nelder-Mead + BFGS/Newton refinement from fixed start
//   (log(1.5), log(1.2), 0.5, 0.5, 6.0), with bounds:
//     muH, muA in [-1.0, 1.5], cAtt, cDef in [0.0, 2.0], m in [1.0, 30.0].
//   Round fitted constants to 3 decimal places for the shipped model.
//
// 5. FROZEN BENCHMARKS (TRAINING SET ONLY).
//   BASE_WDL = [nHome / 760, nDraw / 760, nAway / 760] from 2021-22 + 2022-23.
//   BASE_LAMBDA = [meanHomeGoals, meanAwayGoals] from 2021-22 + 2022-23.
//
// 6. PASS LINES ON BLIND TEST SET (2023-24, EVALUATED ONCE).
//   S1 (W/D/L Brier skill, Played >= 5): paired one-sided z <= -2.0 against BASE_WDL
//      (negative favors model).
//   S2 (Scoreline log-loss skill, all 380): paired one-sided z <= -2.0 against
//      Poisson(BASE_LAMBDA) (negative favors model).
//   S3 (Early-season shrinkage, Played < 5): mean W/D/L Brier < 0.6667 (uniform).
//   S4 (Calibration): home-win logistic slope within 1.96 * SE of 1.0 on Played >= 5.
//   S5 (Integrity): 380 matches per season, 20 clubs each on 38 matches, finite
//      positive lambdas, |grad| < 1e-5 at optimum, no parameter on boundary.
//   VERDICT: SHIP iff S1..S5 all pass; otherwise DO NOT SHIP (no second look on 2023-24).
//
// ── END RULE ─────────────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const START = '// ── BEGIN RULE'
const END = '// ── END RULE'

export function extractRuleBlock(filePath = fileURLToPath(import.meta.url)) {
  const src = readFileSync(filePath, 'utf8')
  const a = src.indexOf(START), b = src.indexOf(END, a)
  if (a === -1 || b === -1) throw new Error('RULE block markers missing')
  return src.slice(a, b + END.length)
}

export function ruleSha256(filePath) {
  return createHash('sha256').update(extractRuleBlock(filePath)).digest('hex')
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--print-rule-hash')) {
  console.log(ruleSha256())
}
