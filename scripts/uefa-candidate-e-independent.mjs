// Minimal standalone independent implementation of Candidate E (in-house multi-season ESPN Elo UEFA forecaster).
// Imports ONLY node:fs and node:path. Zero imports from scripts/uefa-candidate-e-score.mjs or the rule file.
// Implements the exact equations of outbox/forecast-candidate-e-uefa-2026-11-29.mjs (v1) independently.
//
// CLI contract:
//   node scripts/uefa-candidate-e-independent.mjs --bundle <path-to-season-rows-json>
// Writes one JSON object to stdout with keys: verdict, z, constants, baseRate, folds, slope, slopeSE, nForward.

import fs from 'node:fs'
import path from 'node:path'

const SEASONS = ['2022-23', '2023-24', '2024-25', '2025-26', '2026-27']
const CARRY_SEASONS = new Set(['2023-24', '2024-25', '2025-26', '2026-27'])
const DEV_SEASON = '2025-26'
const TEST_SEASON = '2026-27'
const FORWARD_FROM = '2026-11-27'

const MAIN_N = {
  'UEFA Champions League': 8,
  'UEFA Europa League': 8,
  'UEFA Europa Conference League': 6,
}
const COMP_ORDER = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League']
const QUAL_SLUGS = new Set(['uefa.champions_qual', 'uefa.europa_qual', 'uefa.europa.conf_qual'])
const QUAL_LABELS = new Set([
  'UEFA Champions League Qualifying',
  'UEFA Europa League Qualifying',
  'UEFA Europa Conference League Qualifying',
])

const ELO_INIT = 1500.0
const ELO_CARRY = 0.85
const ELO_HOME = 50
const ELO_DIV = 400
const K_MAIN = 20
const K_QUAL = 15
const MARGIN_COEF = 0.5

const Z_PRIMARY = -1.644853627
const Z_FOLD_MAX = 1.0
const SLOPE_SIGMA = 1.96
const NEWTON_TOL = 1e-12
const NEWTON_MAX = 100

function sig(z) {
  return 1 / (1 + Math.exp(-z))
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function round2(v) {
  return Math.round(v * 100) / 100
}

function cmpRow(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  const ta = Date.parse(a.start_time)
  const tb = Date.parse(b.start_time)
  if (ta !== tb) return ta - tb
  return Number(a.espn_event_id) - Number(b.espn_event_id)
}

function isQual(r) {
  return Boolean((r.slug && QUAL_SLUGS.has(r.slug)) || (r.sport && QUAL_LABELS.has(r.sport)) || r.kind === 'qualifying')
}

function fitDev(dev) {
  const n = dev.length
  let draws = 0
  const nd = []
  for (let i = 0; i < n; i++) {
    if (dev[i].y === 1) draws++
    else nd.push(dev[i])
  }
  const share = round2(clamp(draws / n, 0.05, 0.45))

  let a = 0
  let b = 1
  let conv = false
  for (let it = 0; it < NEWTON_MAX; it++) {
    let h00 = 0
    let h01 = 0
    let h11 = 0
    let g0 = 0
    let g1 = 0
    for (let i = 0; i < nd.length; i++) {
      const x = nd[i].g
      const t = nd[i].y === 0 ? 1 : 0
      const p = sig(a + b * x)
      const w = p * (1 - p)
      g0 += t - p
      g1 += (t - p) * x
      h00 += w
      h01 += w * x
      h11 += w * x * x
    }
    const det = h00 * h11 - h01 * h01
    if (!Number.isFinite(det) || Math.abs(det) < 1e-18) break
    const da = (h11 * g0 - h01 * g1) / det
    const db = (-h01 * g0 + h00 * g1) / det
    if (!Number.isFinite(da) || !Number.isFinite(db)) break
    a += da
    b += db
    if (Math.hypot(da, db) < NEWTON_TOL) {
      conv = true
      break
    }
  }

  if (conv && Number.isFinite(b) && b > 0 && Number.isFinite(a)) {
    return {
      home: round2(clamp(a / b, -3.0, 3.0)),
      scale: round2(clamp(1 / b, 0.1, 10.0)),
      share,
    }
  }

  let bestLl = -Infinity
  let bestH = 0
  let bestS = 1
  for (let hi = -200; hi <= 200; hi++) {
    const h = hi / 100
    for (let si = 25; si <= 500; si++) {
      const s = si / 100
      let ll = 0
      for (let i = 0; i < nd.length; i++) {
        const p = clamp(sig((nd[i].g + h) / s), 1e-15, 1 - 1e-15)
        ll += nd[i].y === 0 ? Math.log(p) : Math.log(1 - p)
      }
      if (ll > bestLl + 1e-12 || (Math.abs(ll - bestLl) <= 1e-12 && (Math.abs(h) < Math.abs(bestH) || (Math.abs(h) === Math.abs(bestH) && s < bestS)))) {
        bestLl = ll
        bestH = h
        bestS = s
      }
    }
  }
  return { home: bestH, scale: bestS, share }
}

function calibSlope(pHome, yHome) {
  const x = pHome.map(p => Math.log(p / (1 - p)))
  let c0 = 0
  let c1 = 1
  let conv = false
  const evalInfo = () => {
    let i00 = 0
    let i01 = 0
    let i11 = 0
    let g0 = 0
    let g1 = 0
    for (let i = 0; i < x.length; i++) {
      const mu = sig(c0 + c1 * x[i])
      const w = mu * (1 - mu)
      g0 += yHome[i] - mu
      g1 += (yHome[i] - mu) * x[i]
      i00 += w
      i01 += w * x[i]
      i11 += w * x[i] * x[i]
    }
    return { i00, i01, i11, g0, g1, det: i00 * i11 - i01 * i01 }
  }
  for (let it = 0; it < NEWTON_MAX; it++) {
    const f = evalInfo()
    if (!Number.isFinite(f.det) || Math.abs(f.det) < 1e-18) break
    const d0 = (f.i11 * f.g0 - f.i01 * f.g1) / f.det
    const d1 = (-f.i01 * f.g0 + f.i00 * f.g1) / f.det
    if (!Number.isFinite(d0) || !Number.isFinite(d1)) break
    c0 += d0
    c1 += d1
    if (Math.hypot(d0, d1) < NEWTON_TOL) {
      conv = true
      break
    }
  }
  const f = evalInfo()
  if (!conv || !(f.det > 0) || !(f.i00 > 0)) return { slope: NaN, se: NaN }
  return { slope: c1, se: Math.sqrt(f.i00 / f.det) }
}

function pairedZ(arr) {
  if (arr.length < 2) return NaN
  let sum = 0
  for (let i = 0; i < arr.length; i++) sum += arr[i]
  const m = sum / arr.length
  let ss = 0
  for (let i = 0; i < arr.length; i++) ss += (arr[i] - m) ** 2
  const sd = Math.sqrt(ss / (arr.length - 1))
  return m / (sd / Math.sqrt(arr.length))
}

export function scoreIndependent(seasonRows, { integrityOk = true } = {}) {
  if (integrityOk !== true) {
    return { verdict: 'STOPPED AT E4', z: null, nForward: 0 }
  }
  const elo = new Map()
  const devMatches = []
  const forwardMatches = []

  for (const season of SEASONS) {
    if (CARRY_SEASONS.has(season)) {
      for (const [k, v] of elo.entries()) {
        elo.set(k, ELO_INIT + ELO_CARRY * (v - ELO_INIT))
      }
    }
    const rows = (seasonRows[season] ?? []).slice().sort(cmpRow)
    const lpCount = Object.fromEntries(COMP_ORDER.map(c => [c, new Map()]))

    for (const r of rows) {
      const h = String(r.home)
      const a = String(r.away)
      const rH = elo.has(h) ? elo.get(h) : ELO_INIT
      const rA = elo.has(a) ? elo.get(a) : ELO_INIT

      let isLp = false
      if (Object.prototype.hasOwnProperty.call(MAIN_N, r.sport)) {
        const cm = lpCount[r.sport]
        const hn = cm.get(h) ?? 0
        const an = cm.get(a) ?? 0
        isLp = hn < MAIN_N[r.sport] && an < MAIN_N[r.sport]
        cm.set(h, hn + 1)
        cm.set(a, an + 1)
      }

      const scored = r.home_score !== null && r.away_score !== null && r.home_score !== undefined && r.away_score !== undefined
      if (scored) {
        const hs = Number(r.home_score)
        const as = Number(r.away_score)
        const y = hs > as ? 0 : hs === as ? 1 : 2
        if (isLp && season === DEV_SEASON) {
          devMatches.push({ g: (rH - rA) / ELO_DIV, y })
        }
        if (isLp && season === TEST_SEASON && r.date >= FORWARD_FROM) {
          forwardMatches.push({ label: r.sport, g: (rH - rA) / ELO_DIV, y })
        }
        const eH = 1 / (1 + Math.pow(10, -(rH - rA + ELO_HOME) / ELO_DIV))
        const sH = hs > as ? 1 : hs === as ? 0.5 : 0
        const k = isQual(r) ? K_QUAL : K_MAIN
        const m = 1 + MARGIN_COEF * Math.log(1 + Math.abs(hs - as))
        const delta = k * m * (sH - eH)
        elo.set(h, rH + delta)
        elo.set(a, rA - delta)
      }
    }
  }

  const constants = fitDev(devMatches)
  const bCounts = [0, 0, 0]
  for (const m of devMatches) bCounts[m.y]++
  const baseRate = bCounts.map(c => c / devMatches.length)

  const diffs = []
  const pHomes = []
  const yHomes = []
  const byComp = Object.fromEntries(COMP_ORDER.map(c => [c, []]))

  for (const m of forwardMatches) {
    const pD = constants.share
    const pH = (1 - pD) * sig((m.g + constants.home) / constants.scale)
    const pA = 1 - pD - pH
    const p = [pH, pD, pA]
    let bE = 0
    let bB = 0
    for (let k = 0; k < 3; k++) {
      const ind = k === m.y ? 1 : 0
      bE += (p[k] - ind) ** 2
      bB += (baseRate[k] - ind) ** 2
    }
    const d = bE - bB
    diffs.push(d)
    pHomes.push(pH)
    yHomes.push(m.y === 0 ? 1 : 0)
    if (byComp[m.label]) byComp[m.label].push(d)
  }

  const z = pairedZ(diffs)
  const folds = COMP_ORDER.map(name => ({ name, n: byComp[name].length, z: pairedZ(byComp[name]) }))
  const sl = forwardMatches.length >= 3 ? calibSlope(pHomes, yHomes) : { slope: NaN, se: NaN }

  let verdict = 'NO VERDICT'
  if (Number.isFinite(z)) {
    if (!(z <= Z_PRIMARY)) {
      verdict = 'DO NOT BUILD'
    } else {
      const e2Ok = folds.every(f => Number.isFinite(f.z) && f.z <= Z_FOLD_MAX)
      const e3Ok = Number.isFinite(sl.slope) && Number.isFinite(sl.se) && sl.se > 0 && Math.abs(sl.slope - 1) <= SLOPE_SIGMA * sl.se
      verdict = e2Ok && e3Ok ? 'BUILD' : 'DO NOT BUILD'
    }
  }

  return {
    verdict,
    z: Number.isFinite(z) ? z : null,
    constants,
    baseRate,
    folds,
    slope: Number.isFinite(sl.slope) ? sl.slope : null,
    slopeSE: Number.isFinite(sl.se) ? sl.se : null,
    nForward: forwardMatches.length,
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
if (isEntry) {
  const idx = process.argv.indexOf('--bundle')
  if (idx < 0 || !process.argv[idx + 1]) {
    console.error('Usage: node scripts/uefa-candidate-e-independent.mjs --bundle <path>')
    process.exitCode = 2
  } else {
    const raw = JSON.parse(fs.readFileSync(process.argv[idx + 1], 'utf8'))
    const seasonRows = raw.seasonRows ?? raw
    const out = scoreIndependent(seasonRows, { integrityOk: true })
    console.log(JSON.stringify(out))
  }
}
