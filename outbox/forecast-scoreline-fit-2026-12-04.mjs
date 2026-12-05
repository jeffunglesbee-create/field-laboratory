// Fit and single-look blind evaluation for outbox/forecast-scoreline-prereg-2026-12-04.mjs.
// RULE_SHA256: 02d91493ee0465842e65db026aa698a92413f8b0af0e55ad886054e766e25462
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ruleSha256 } from './forecast-scoreline-prereg-2026-12-04.mjs'

const EXPECTED_RULE_SHA = '02d91493ee0465842e65db026aa698a92413f8b0af0e55ad886054e766e25462'
const actualSha = ruleSha256()
if (actualSha !== EXPECTED_RULE_SHA) {
  console.error(`RULE SHA mismatch: got ${actualSha}, expected ${EXPECTED_RULE_SHA}`)
  process.exit(1)
}

const SEASONS = ['2021-22', '2022-23', '2023-24']
const URL_OF = s => `https://raw.githubusercontent.com/openfootball/football.json/master/${s}/en.1.json`

async function loadSeason(season) {
  const res = await fetch(URL_OF(season))
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${season}`)
  const text = await res.text()
  const sha = createHash('sha256').update(text).digest('hex')
  const json = JSON.parse(text)
  const raw = json.matches || []
  const matches = raw.map((m, idx) => {
    const ft = m.score?.ft
    if (!Array.isArray(ft) || ft.length !== 2 || typeof ft[0] !== 'number' || typeof ft[1] !== 'number') {
      throw new Error(`${season} match ${idx} missing ft score`)
    }
    return { date: m.date, round: m.round, idx, home: m.team1, away: m.team2, hg: ft[0], ag: ft[1] }
  }).sort((a, b) => a.date.localeCompare(b.date) || a.idx - b.idx)

  // Integrity: 380 matches, 20 clubs each on 38
  const counts = new Map()
  for (const m of matches) {
    counts.set(m.home, (counts.get(m.home) || 0) + 1)
    counts.set(m.away, (counts.get(m.away) || 0) + 1)
  }
  const ok = matches.length === 380 && counts.size === 20 && [...counts.values()].every(v => v === 38)
  if (!ok) throw new Error(`${season} failed integrity: matches=${matches.length}, clubs=${counts.size}`)
  return { season, sha, bytes: Buffer.byteLength(text), matches }
}

// Build chronological pre-match features for each match in a season
function withPreMatch(matches) {
  const table = new Map()
  const get = t => table.get(t) || { p: 0, gf: 0, ga: 0 }
  return matches.map(m => {
    const hs = get(m.home), as = get(m.away)
    const row = { ...m, hP: hs.p, hGF: hs.gf, hGA: hs.ga, aP: as.p, aGF: as.gf, aGA: as.ga }
    table.set(m.home, { p: hs.p + 1, gf: hs.gf + m.hg, ga: hs.ga + m.ag })
    table.set(m.away, { p: as.p + 1, gf: as.gf + m.ag, ga: as.ga + m.hg })
    return row
  })
}

const LOG_FACT = [0]
for (let i = 1; i <= 20; i++) LOG_FACT[i] = LOG_FACT[i - 1] + Math.log(i)
const MAX_G = 12

function poisProbs(lam) {
  const p = new Array(MAX_G + 1)
  let sum = 0
  const logLam = Math.log(lam)
  for (let k = 0; k <= MAX_G; k++) {
    const v = Math.exp(k * logLam - lam - LOG_FACT[k])
    p[k] = v
    sum += v
  }
  for (let k = 0; k <= MAX_G; k++) p[k] /= sum
  return p
}

function predictMatch(m, theta, mu0) {
  const [muH, muA, cAtt, cDef, shrink] = theta
  const ah = (m.hGF + shrink * mu0) / (m.hP + shrink)
  const dh = (m.hGA + shrink * mu0) / (m.hP + shrink)
  const aa = (m.aGF + shrink * mu0) / (m.aP + shrink)
  const da = (m.aGA + shrink * mu0) / (m.aP + shrink)
  const lamH = Math.exp(muH + cAtt * Math.log(ah / mu0) + cDef * Math.log(da / mu0))
  const lamA = Math.exp(muA + cAtt * Math.log(aa / mu0) + cDef * Math.log(dh / mu0))
  const ph = poisProbs(lamH), pa = poisProbs(lamA)
  let pHome = 0, pDraw = 0, pAway = 0
  for (let i = 0; i <= MAX_G; i++) {
    for (let j = 0; j <= MAX_G; j++) {
      const pij = ph[i] * pa[j]
      if (i > j) pHome += pij
      else if (i === j) pDraw += pij
      else pAway += pij
    }
  }
  const hgC = Math.min(m.hg, MAX_G), agC = Math.min(m.ag, MAX_G)
  const scoreProb = Math.max(1e-15, ph[hgC] * pa[agC])
  return { lamH, lamA, pHome, pDraw, pAway, scoreNll: -Math.log(scoreProb) }
}

const BOUNDS = [[-1.0, 1.5], [-1.0, 1.5], [0.0, 2.0], [0.0, 2.0], [1.0, 30.0]]
const clampTheta = t => t.map((v, i) => Math.max(BOUNDS[i][0], Math.min(BOUNDS[i][1], v)))

function nllAll(rows, theta, mu0) {
  let sum = 0
  for (const m of rows) sum += predictMatch(m, theta, mu0).scoreNll
  return sum
}

// Numerical gradient + BFGS with backtracking line search
function gradNll(rows, theta, mu0) {
  const g = new Array(theta.length).fill(0)
  const eps = 1e-6
  for (let i = 0; i < theta.length; i++) {
    const tp = [...theta], tm = [...theta]
    tp[i] += eps; tm[i] -= eps
    g[i] = (nllAll(rows, tp, mu0) - nllAll(rows, tm, mu0)) / (2 * eps)
  }
  return g
}

function fitBfgs(rows, start, mu0) {
  const d = start.length
  let x = [...start]
  let H = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (__, j) => (i === j ? 1 : 0)))
  let fx = nllAll(rows, x, mu0)
  let g = gradNll(rows, x, mu0)

  for (let iter = 0; iter < 150; iter++) {
    const gNorm = Math.hypot(...g)
    if (gNorm < 1e-7) break
    // p = -H * g
    const p = new Array(d).fill(0)
    for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) p[i] -= H[i][j] * g[j]
    let step = 1.0
    let nx = x, nfx = fx
    for (let ls = 0; ls < 30; ls++) {
      const cand = clampTheta(x.map((v, i) => v + step * p[i]))
      const cf = nllAll(rows, cand, mu0)
      if (cf < fx) { nx = cand; nfx = cf; break }
      step *= 0.5
    }
    const s = nx.map((v, i) => v - x[i])
    if (Math.hypot(...s) < 1e-10) break
    const ng = gradNll(rows, nx, mu0)
    const y = ng.map((v, i) => v - g[i])
    const sy = s.reduce((a, v, i) => a + v * y[i], 0)
    if (sy > 1e-12) {
      const Hy = new Array(d).fill(0)
      for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) Hy[i] += H[i][j] * y[j]
      const yHy = y.reduce((a, v, i) => a + v * Hy[i], 0)
      for (let i = 0; i < d; i++) {
        for (let j = 0; j < d; j++) {
          H[i][j] += ((sy + yHy) * s[i] * s[j]) / (sy * sy) - (Hy[i] * s[j] + s[i] * Hy[j]) / sy
        }
      }
    }
    x = nx; fx = nfx; g = ng
  }
  return { theta: x, fx, gradNorm: Math.hypot(...g) }
}

const brier = (p, y) => {
  const o = [y === 0 ? 1 : 0, y === 1 ? 1 : 0, y === 2 ? 1 : 0]
  return (p[0] - o[0]) ** 2 + (p[1] - o[1]) ** 2 + (p[2] - o[2]) ** 2
}

const pairedZ = diffs => {
  const n = diffs.length
  const mean = diffs.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
  return { n, mean, sd, se: sd / Math.sqrt(n), z: mean / (sd / Math.sqrt(n)) }
}

function logisticSlope(xs, ys) {
  let b0 = 0, b1 = 1
  const sigmoid = z => 1 / (1 + Math.exp(-z))
  let info = [[0, 0], [0, 0]]
  for (let it = 0; it < 100; it++) {
    let g0 = 0, g1 = 0, i00 = 0, i01 = 0, i11 = 0
    for (let k = 0; k < xs.length; k++) {
      const p = sigmoid(b0 + b1 * xs[k])
      const w = p * (1 - p)
      g0 += ys[k] - p; g1 += (ys[k] - p) * xs[k]
      i00 += w; i01 += w * xs[k]; i11 += w * xs[k] * xs[k]
    }
    const det = i00 * i11 - i01 * i01
    const d0 = (i11 * g0 - i01 * g1) / det
    const d1 = (-i01 * g0 + i00 * g1) / det
    b0 += d0; b1 += d1
    info = [[i00, i01], [i01, i11]]
    if (Math.hypot(d0, d1) < 1e-12) break
  }
  const det = info[0][0] * info[1][1] - info[0][1] * info[1][0]
  const se1 = Math.sqrt(info[0][0] / det)
  return { slope: b1, se: se1 }
}

const s21 = await loadSeason('2021-22')
const s22 = await loadSeason('2022-23')
const s23 = await loadSeason('2023-24')

const trainRows = [...withPreMatch(s21.matches), ...withPreMatch(s22.matches)]
const totalGoalsTrain = trainRows.reduce((a, m) => a + m.hg + m.ag, 0)
const mu0 = totalGoalsTrain / (2 * trainRows.length)

const nH = trainRows.filter(m => m.hg > m.ag).length
const nD = trainRows.filter(m => m.hg === m.ag).length
const nA = trainRows.filter(m => m.hg < m.ag).length
const BASE_WDL = [nH / trainRows.length, nD / trainRows.length, nA / trainRows.length]
const BASE_LAMBDA = [
  trainRows.reduce((a, m) => a + m.hg, 0) / trainRows.length,
  trainRows.reduce((a, m) => a + m.ag, 0) / trainRows.length,
]

const start = [Math.log(1.5), Math.log(1.2), 0.5, 0.5, 6.0]
const fit = fitBfgs(trainRows, start, mu0)
const rounded = fit.theta.map(v => Math.round(v * 1000) / 1000)
const onBoundary = fit.theta.some((v, i) => Math.abs(v - BOUNDS[i][0]) < 1e-4 || Math.abs(v - BOUNDS[i][1]) < 1e-4)

// Blind evaluation ONCE on 2023-24
const testRows = withPreMatch(s23.matches)
const baseLamH = poisProbs(BASE_LAMBDA[0]), baseLamA = poisProbs(BASE_LAMBDA[1])

const brierDiffsQual = []
const nllDiffsAll = []
const brierEarly = []
const calX = [], calY = []
let finitePos = true

for (const m of testRows) {
  const pred = predictMatch(m, rounded, mu0)
  if (!Number.isFinite(pred.lamH) || !Number.isFinite(pred.lamA) || pred.lamH <= 0 || pred.lamA <= 0) finitePos = false
  const y = m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2
  const bMod = brier([pred.pHome, pred.pDraw, pred.pAway], y)
  const bBase = brier(BASE_WDL, y)
  const baseScoreNll = -Math.log(Math.max(1e-15, baseLamH[Math.min(m.hg, MAX_G)] * baseLamA[Math.min(m.ag, MAX_G)]))
  nllDiffsAll.push(pred.scoreNll - baseScoreNll)
  if (m.hP >= 5 && m.aP >= 5) {
    brierDiffsQual.push(bMod - bBase)
    const pH = Math.max(1e-6, Math.min(1 - 1e-6, pred.pHome))
    calX.push(Math.log(pH / (1 - pH)))
    calY.push(y === 0 ? 1 : 0)
  } else {
    brierEarly.push(bMod)
  }
}

const s1 = pairedZ(brierDiffsQual)
const s2 = pairedZ(nllDiffsAll)
const earlyMean = brierEarly.reduce((a, b) => a + b, 0) / brierEarly.length
const cal = logisticSlope(calX, calY)

const checks = {
  S1_wdl_brier_qual: { ...s1, pass: s1.z <= -2.0 },
  S2_scoreline_nll_all: { ...s2, pass: s2.z <= -2.0 },
  S3_early_brier: { n: brierEarly.length, mean: earlyMean, pass: earlyMean < 0.6667 },
  S4_calibration: { ...cal, pass: Math.abs(cal.slope - 1.0) <= 1.96 * cal.se },
  S5_integrity: { finitePos, gradNorm: fit.gradNorm, onBoundary, pass: finitePos && fit.gradNorm < 1e-5 && !onBoundary },
}

const verdict = Object.values(checks).every(c => c.pass) ? 'SHIP' : 'DO NOT SHIP'
const result = {
  ruleSha256: EXPECTED_RULE_SHA,
  sources: { '2021-22': s21.sha, '2022-23': s22.sha, '2023-24': s23.sha },
  mu0,
  BASE_WDL,
  BASE_LAMBDA,
  fittedRaw: fit.theta,
  fittedRounded: { muH: rounded[0], muA: rounded[1], cAtt: rounded[2], cDef: rounded[3], m: rounded[4] },
  checks,
  verdict,
}

writeFileSync('outbox/forecast-scoreline-result-2026-12-04.json', JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
console.log(`\nVERDICT: ${verdict}`)
