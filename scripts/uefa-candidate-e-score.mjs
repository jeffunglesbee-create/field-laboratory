// Pure pinned scoring module for Candidate E (in-house multi-season ESPN Elo UEFA forecaster).
// Reads outbox/forecast-candidate-e-uefa-2026-11-29.mjs directly from disk, cuts the RULE block by its markers,
// hashes those exact bytes, and evaluates the block text in a fresh function scope.
// Zero network I/O; zero writes; never touches forward 2026-27 matches during development fitting.

import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const RULE_FILE = fileURLToPath(new URL('../outbox/forecast-candidate-e-uefa-2026-11-29.mjs', import.meta.url))
export const RULE_COMMIT = '753cb846b0ff8056b8120ad336109ae12f8e91a4'
export const RULE_SHA256 = '229772fb325a347a65f9688b376d63338de9196f7cd2fe52147bde7d06a92624'

export const sha256 = b => createHash('sha256').update(b).digest('hex')
const BEGIN = '// ==== RULE BEGIN'
const END = '// ==== RULE END'

export function blockOf(text) {
  const lines = text.split('\n')
  const b = []
  const e = []
  lines.forEach((l, i) => {
    if (l === BEGIN) b.push(i)
    if (l === END) e.push(i)
  })
  return b.length === 1 && e.length === 1 && e[0] > b[0] ? lines.slice(b[0], e[0] + 1).join('\n') : null
}

export const markerCounts = text => ({
  begin: text.split('\n').filter(l => l === BEGIN).length,
  end: text.split('\n').filter(l => l === END).length,
})

export const blockSha256Of = text => {
  const b = blockOf(text)
  return b === null ? null : sha256(b)
}

export function evaluateBlock(block) {
  return new Function(`${block}\nreturn { RULE, decide, gateDecision }`)()
}

const rawRuleText = fs.readFileSync(RULE_FILE, 'utf8')
const extractedBlock = blockOf(rawRuleText)
if (extractedBlock === null) {
  throw new Error(`RULE block missing or malformed in ${RULE_FILE}: ${JSON.stringify(markerCounts(rawRuleText))}`)
}

export const ruleBlock = extractedBlock
export const ruleBlockSha256 = sha256(extractedBlock)
export const MARKER_LINES = markerCounts(rawRuleText)
export const { RULE, decide, gateDecision } = evaluateBlock(extractedBlock)

export const LABELS = Object.keys(RULE.N)
export const MAIN_SLUGS = new Set(Object.keys(RULE.mainSlugs))
export const MAIN_LABELS = new Set(Object.values(RULE.mainSlugs))
export const QUAL_SLUGS = new Set(Object.keys(RULE.qualSlugs))
export const QUAL_LABELS = new Set(Object.values(RULE.qualSlugs))

const mean = a => a.reduce((s, v) => s + v, 0) / a.length
const sdev = a => {
  const m = mean(a)
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1))
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const round2 = v => Math.round(v * 100) / 100
export const logistic = z => 1 / (1 + Math.exp(-z))

export const orderCmp = (a, b) => (
  a.date < b.date ? -1
    : a.date > b.date ? 1
      : (Date.parse(a.start_time) - Date.parse(b.start_time)) || (Number(a.espn_event_id) - Number(b.espn_event_id))
)

export const orderRows = rows => rows.slice().sort(orderCmp)

export function isQualifyingRow(row) {
  if (row.slug && QUAL_SLUGS.has(row.slug)) return true
  if (row.sport && QUAL_LABELS.has(row.sport)) return true
  if (row.kind === 'qualifying') return true
  return false
}

export function kFactorFor(row) {
  return isQualifyingRow(row) ? RULE.elo.kQual : RULE.elo.kMain
}

export function applyCarryOver(ratings, carryOver = RULE.elo.carryOver, initial = RULE.elo.initial) {
  const next = new Map()
  for (const [id, r] of ratings.entries()) {
    next.set(id, initial + carryOver * (r - initial))
  }
  return next
}

export function expectedHomeScore(rHome, rAway) {
  return 1 / (1 + Math.pow(10, -(rHome - rAway + RULE.elo.homeAdv) / RULE.elo.scaleDivisor))
}

export function marginMultiplier(homeScore, awayScore) {
  return 1 + RULE.elo.marginCoef * Math.log(1 + Math.abs(homeScore - awayScore))
}

export function updateEloMatch(ratings, row) {
  const hId = String(row.home)
  const aId = String(row.away)
  const rHome = ratings.has(hId) ? ratings.get(hId) : RULE.elo.initial
  const rAway = ratings.has(aId) ? ratings.get(aId) : RULE.elo.initial
  let delta = 0
  if (row.home_score !== null && row.away_score !== null && row.home_score !== undefined && row.away_score !== undefined) {
    const hs = Number(row.home_score)
    const as = Number(row.away_score)
    if (Number.isFinite(hs) && Number.isFinite(as)) {
      const eH = expectedHomeScore(rHome, rAway)
      const sH = hs > as ? 1 : hs === as ? 0.5 : 0
      const k = kFactorFor(row)
      const m = marginMultiplier(hs, as)
      delta = k * m * (sH - eH)
      ratings.set(hId, rHome + delta)
      ratings.set(aId, rAway - delta)
    }
  }
  return { rHome, rAway, delta }
}

export function leaguePhaseRows(rows) {
  const out = { rows: [], perLabel: {}, distinctClubs: {}, clubsNotOnN: [], twoOnOneDate: 0, sameClub: 0 }
  for (const label of LABELS) {
    const rs = orderRows(rows.filter(r => r.sport === label))
    const n = new Map()
    const lpN = new Map()
    const seenDay = new Set()
    let lp = 0
    for (const r of rs) {
      if (r.home === r.away) out.sameClub++
      for (const k of [r.home, r.away]) {
        const key = `${k}|${r.date}`
        if (seenDay.has(key)) out.twoOnOneDate++
        seenDay.add(key)
      }
      const isLp = (n.get(r.home) ?? 0) < RULE.N[label] && (n.get(r.away) ?? 0) < RULE.N[label]
      if (isLp) {
        lp++
        out.rows.push(r)
        lpN.set(r.home, (lpN.get(r.home) ?? 0) + 1)
        lpN.set(r.away, (lpN.get(r.away) ?? 0) + 1)
      }
      n.set(r.home, (n.get(r.home) ?? 0) + 1)
      n.set(r.away, (n.get(r.away) ?? 0) + 1)
    }
    out.perLabel[label] = lp
    out.distinctClubs[label] = n.size
    for (const [k, v] of lpN.entries()) {
      if (v !== RULE.N[label]) out.clubsNotOnN.push(`${label}:${k}:${v}`)
    }
    for (const k of n.keys()) {
      if (!lpN.has(k)) out.clubsNotOnN.push(`${label}:${k}:0`)
    }
  }
  return out
}

export function runEloSeasons(seasonRowsMap, seasons = RULE.seasons) {
  let ratings = new Map()
  const carrySet = new Set(RULE.carryOverSeasons)
  const recordsBySeason = {}

  for (const season of seasons) {
    if (carrySet.has(season)) {
      ratings = applyCarryOver(ratings)
    }
    const rows = orderRows(seasonRowsMap[season] ?? [])
    const compCounts = new Map()
    for (const label of LABELS) compCounts.set(label, new Map())
    const seasonRecords = []

    for (const r of rows) {
      const label = r.sport
      let isLeaguePhase = false
      if (MAIN_LABELS.has(label)) {
        const cm = compCounts.get(label)
        const hN = cm.get(r.home) ?? 0
        const aN = cm.get(r.away) ?? 0
        isLeaguePhase = hN < RULE.N[label] && aN < RULE.N[label]
        cm.set(r.home, hN + 1)
        cm.set(r.away, aN + 1)
      }
      // Record pre-match ratings STRICTLY BEFORE updating Elo with this match's score.
      const hId = String(r.home)
      const aId = String(r.away)
      const rHome = ratings.has(hId) ? ratings.get(hId) : RULE.elo.initial
      const rAway = ratings.has(aId) ? ratings.get(aId) : RULE.elo.initial
      const hasScore = r.home_score !== null && r.away_score !== null && r.home_score !== undefined && r.away_score !== undefined
      const hs = hasScore ? Number(r.home_score) : NaN
      const as = hasScore ? Number(r.away_score) : NaN
      const y = hasScore ? (hs > as ? 0 : hs === as ? 1 : 2) : null

      if (isLeaguePhase && hasScore) {
        seasonRecords.push({
          season,
          label,
          date: r.date,
          start_time: r.start_time,
          espn_event_id: String(r.espn_event_id),
          home: hId,
          away: aId,
          rHome,
          rAway,
          g: (rHome - rAway) / RULE.elo.scaleDivisor,
          y,
        })
      }
      updateEloMatch(ratings, r)
    }
    recordsBySeason[season] = seasonRecords
  }
  return { ratings, recordsBySeason }
}

export function probs(g, constants) {
  const d = g + constants.home
  const pDraw = constants.share
  const pHome = (1 - pDraw) * logistic(d / constants.scale)
  const pAway = 1 - pDraw - pHome
  return [pHome, pDraw, pAway]
}

export function brier(p, y) {
  return p.reduce((s, v, k) => s + (v - (k === y ? 1 : 0)) ** 2, 0)
}

export function fitOutcomeMap(devMatches) {
  if (!Array.isArray(devMatches) || devMatches.length === 0) {
    throw new Error('devMatches must be a non-empty array')
  }
  const nTotal = devMatches.length
  const nDraw = devMatches.filter(m => m.y === 1).length
  const share = round2(clamp(nDraw / nTotal, RULE.fit.shareMin, RULE.fit.shareMax))

  const nonDraw = devMatches.filter(m => m.y === 0 || m.y === 2)
  let c0 = 0
  let c1 = 1
  let converged = false
  let iterations = 0

  for (let it = 0; it < RULE.fit.maxIter; it++) {
    iterations = it + 1
    let i00 = 0
    let i01 = 0
    let i11 = 0
    let g0 = 0
    let g1 = 0
    for (let i = 0; i < nonDraw.length; i++) {
      const x = nonDraw[i].g
      const t = nonDraw[i].y === 0 ? 1 : 0
      const mu = logistic(c0 + c1 * x)
      const w = mu * (1 - mu)
      g0 += t - mu
      g1 += (t - mu) * x
      i00 += w
      i01 += w * x
      i11 += w * x * x
    }
    const det = i00 * i11 - i01 * i01
    if (!Number.isFinite(det) || Math.abs(det) < 1e-18) break
    const d0 = (i11 * g0 - i01 * g1) / det
    const d1 = (-i01 * g0 + i00 * g1) / det
    if (!Number.isFinite(d0) || !Number.isFinite(d1)) break
    c0 += d0
    c1 += d1
    if (Math.hypot(d0, d1) < RULE.fit.stepTol) {
      converged = true
      break
    }
  }

  let home
  let scale
  if (converged && Number.isFinite(c1) && c1 > 0 && Number.isFinite(c0)) {
    scale = round2(clamp(1 / c1, RULE.fit.scaleMin, RULE.fit.scaleMax))
    home = round2(clamp(c0 / c1, RULE.fit.homeMin, RULE.fit.homeMax))
  } else {
    let bestLl = -Infinity
    let bestHome = 0
    let bestScale = 1
    for (let hi = -200; hi <= 200; hi++) {
      const h = hi / 100
      for (let si = 25; si <= 500; si++) {
        const s = si / 100
        let ll = 0
        for (let i = 0; i < nonDraw.length; i++) {
          const p = clamp(logistic((nonDraw[i].g + h) / s), 1e-15, 1 - 1e-15)
          ll += nonDraw[i].y === 0 ? Math.log(p) : Math.log(1 - p)
        }
        if (ll > bestLl + 1e-12 || (Math.abs(ll - bestLl) <= 1e-12 && (Math.abs(h) < Math.abs(bestHome) || (Math.abs(h) === Math.abs(bestHome) && s < bestScale)))) {
          bestLl = ll
          bestHome = h
          bestScale = s
        }
      }
    }
    home = bestHome
    scale = bestScale
  }

  return { home, scale, share, converged, iterations, nDev: nTotal }
}

export function computeBaseRate(devMatches) {
  if (!Array.isArray(devMatches) || devMatches.length === 0) {
    throw new Error('devMatches must be a non-empty array')
  }
  const counts = [0, 0, 0]
  for (const m of devMatches) counts[m.y]++
  const n = devMatches.length
  return {
    probs: counts.map(c => c / n),
    counts,
    n,
  }
}

export function homeSlope(pHome, yHome, maxIter = RULE.slopeMaxIter) {
  const x = pHome.map(p => Math.log(p / (1 - p)))
  let c0 = 0
  let c1 = 1
  const info = () => {
    let i00 = 0
    let i01 = 0
    let i11 = 0
    let g0 = 0
    let g1 = 0
    for (let i = 0; i < x.length; i++) {
      const mu = logistic(c0 + c1 * x[i])
      const w = mu * (1 - mu)
      g0 += yHome[i] - mu
      g1 += (yHome[i] - mu) * x[i]
      i00 += w
      i01 += w * x[i]
      i11 += w * x[i] * x[i]
    }
    return { i00, i01, i11, g0, g1, det: i00 * i11 - i01 * i01 }
  }
  let converged = false
  let iterations = 0
  for (let it = 0; it < maxIter; it++) {
    iterations = it + 1
    const { i00, i01, i11, g0, g1, det } = info()
    if (!Number.isFinite(det) || Math.abs(det) < 1e-18) break
    const d0 = (i11 * g0 - i01 * g1) / det
    const d1 = (-i01 * g0 + i00 * g1) / det
    if (!Number.isFinite(d0) || !Number.isFinite(d1)) break
    c0 += d0
    c1 += d1
    if (Math.hypot(d0, d1) < RULE.slopeStepTol) {
      converged = true
      break
    }
  }
  const f = info()
  return converged && f.det > 0 && f.i00 > 0
    ? { slope: c1, se: Math.sqrt(f.i00 / f.det), converged: true, iterations }
    : { slope: NaN, se: NaN, converged: false, iterations }
}

export function scoreForward(forwardMatches, constants, baseRate) {
  const pE = forwardMatches.map(m => probs(m.g, constants))
  const bE = forwardMatches.map((m, i) => brier(pE[i], m.y))
  const bB = forwardMatches.map(m => brier(baseRate, m.y))
  const D = bE.map((v, i) => v - bB[i])
  const zOf = d => (d.length >= 2 ? mean(d) / (sdev(d) / Math.sqrt(d.length)) : NaN)
  const folds = LABELS.map(l => {
    const ix = forwardMatches.map((m, i) => (m.label === l ? i : -1)).filter(i => i >= 0)
    return {
      name: l,
      n: ix.length,
      z: zOf(ix.map(i => D[i])),
      brierE: ix.length ? mean(ix.map(i => bE[i])) : NaN,
      brierBase: ix.length ? mean(ix.map(i => bB[i])) : NaN,
    }
  })
  const sl = forwardMatches.length >= 3
    ? homeSlope(pE.map(p => p[0]), forwardMatches.map(m => (m.y === 0 ? 1 : 0)))
    : { slope: NaN, se: NaN, converged: false, iterations: 0 }
  return {
    n: forwardMatches.length,
    z: zOf(D),
    folds,
    slope: sl.slope,
    slopeSE: sl.se,
    slopeConverged: sl.converged,
    meanD: forwardMatches.length ? mean(D) : NaN,
    sdD: forwardMatches.length > 1 ? sdev(D) : NaN,
    brierE: forwardMatches.length ? mean(bE) : NaN,
    brierBase: forwardMatches.length ? mean(bB) : NaN,
  }
}

export function evaluatePipeline({ seasonRows, integrityOk }) {
  if (integrityOk !== true) {
    return {
      verdict: 'STOPPED AT E4',
      failed: ['E4 integrity guard failed; scoring unreachable'],
      scored: false,
    }
  }
  const { recordsBySeason } = runEloSeasons(seasonRows)
  const devMatches = recordsBySeason[RULE.devSeason] ?? []
  const constants = fitOutcomeMap(devMatches)
  const base = computeBaseRate(devMatches)
  const testLeaguePhase = recordsBySeason[RULE.testSeason] ?? []
  const forwardMatches = testLeaguePhase.filter(m => m.date >= RULE.forward.forwardFrom)
  const stats = scoreForward(forwardMatches, constants, base.probs)
  const decision = decide({
    integrityOk: true,
    z: stats.z,
    folds: stats.folds,
    slope: stats.slope,
    slopeSE: stats.slopeSE,
  })
  return {
    verdict: decision.verdict,
    failed: decision.failed,
    scored: true,
    constants: { home: constants.home, scale: constants.scale, share: constants.share },
    baseRate: base.probs,
    baseCounts: base.counts,
    stats,
  }
}
