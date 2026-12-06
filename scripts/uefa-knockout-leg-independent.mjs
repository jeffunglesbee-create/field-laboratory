// INDEPENDENT implementation of the scoring in the RULE block of outbox/forecast-knockout-leg-prereg-2026-12-06.mjs (uefa-knockout-leg-v1, version 1), written from that text alone. It imports nothing from this
// repository (no rule loader, no scoring module, no slope solver). The constants are copied from the rule text and scripts/check-uefa-knockout-leg.mjs asserts that every one equals the rule's own, so a copy that drifts turns red.
// It computes: the clubs' league-phase tables, the legs and their forecasts by U (gating) and S (reported), the tie-clustered paired z of U against the base rate, the two cell z values, the home-win slope and its SE, and the same for S.
// It does NOT do G3, stops or the verdict (the caller applies the rule's decide() to these numbers).
//
//   node scripts/uefa-knockout-leg-independent.mjs --ko <knockout bundle.json> --lp <league-phase bundle.json> [--ko2 <2024-25 knockout bundle> --lp2 <2024-25 league-phase bundle>]
//
// stdout is exactly one JSON object; a non-finite number is printed as null (JSON has no NaN). Errors go to stderr with exit code 3.
import fs from 'node:fs'

export const C = Object.freeze({
  home: 1.34, scale: 1.97, share: 0.18, wGd: 0.25, wGf: 0.10, K: 3,
  muH: 0.487, muA: 0.255, cAtt: 0.811, cDef: 0.648, m: 3.937, mu0: 1.417763157894737, maxGoals: 12,
  base: [122 / 234, 43 / 234, 69 / 234],
  slopeStepTol: 1e-12, slopeMaxIter: 100,
})

const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const sq = v => v * v

// ---- tables from a league-phase bundle's finished 'league-phase' events: key `${league}/${club}` ----
export function tables(events) {
  const t = new Map()
  const rec = (lg, id) => { const k = `${lg}/${id}`; if (!t.has(k)) t.set(k, { g: 0, pts: 0, gf: 0, ga: 0 }); return t.get(k) }
  for (const e of events) {
    if (e.stage !== 'league-phase' || e.status !== 'finished') continue
    const hs = e.rowHome, as = e.rowAway
    for (const [id, f, a, w, d] of [[e.homeTeamId, hs, as, hs > as, hs === as], [e.awayTeamId, as, hs, as > hs, hs === as]]) {
      const r = rec(e.leagueId, id); r.g += 1; r.gf += f; r.ga += a; r.pts += w ? 3 : d ? 1 : 0
    }
  }
  return t
}

const ratingU = r => (r.pts + C.wGd * (r.gf - r.ga) + C.wGf * r.gf) / r.g

export function forecastU(h, a) {
  const gap = ratingU(h) - ratingU(a)
  const pH = (1 - C.share) / (1 + Math.exp(-(gap + C.home) / C.scale))
  return [pH, C.share, 1 - C.share - pH]
}

export function forecastS(h, a) {
  const shrinkA = r => (r.gf + C.m * C.mu0) / (r.g + C.m), shrinkD = r => (r.ga + C.m * C.mu0) / (r.g + C.m)
  const lh = Math.exp(C.muH + C.cAtt * Math.log(shrinkA(h) / C.mu0) + C.cDef * Math.log(shrinkD(a) / C.mu0))
  const la = Math.exp(C.muA + C.cAtt * Math.log(shrinkA(a) / C.mu0) + C.cDef * Math.log(shrinkD(h) / C.mu0))
  const pm = lam => { const v = new Array(C.maxGoals + 1); v[0] = Math.exp(-lam); for (let k = 1; k <= C.maxGoals; k++) v[k] = v[k - 1] * lam / k; return v }
  const px = pm(lh), py = pm(la)
  const cell = []; let total = 0
  for (let i = 0; i <= C.maxGoals; i++) for (let j = 0; j <= C.maxGoals; j++) { const p = px[i] * py[j]; cell.push([i, j, p]); total += p }
  const sum = pred => cell.filter(([i, j]) => pred(i, j)).reduce((s, [, , p]) => s + p, 0) / total
  return [sum((i, j) => i > j), sum((i, j) => i === j), sum((i, j) => i < j)]
}

// Brier by expansion: sum of squares of the probabilities, minus twice the probability of what happened, plus one.
const brierOf = (p, y) => sq(p[0]) + sq(p[1]) + sq(p[2]) - 2 * p[y] + 1

export function legs(events, tbl) {
  const out = [], fin = []
  for (const e of events) {
    const h = tbl.get(`${e.leagueId}/${e.homeTeamId}`), a = tbl.get(`${e.leagueId}/${e.awayTeamId}`)
    if (!h || !a || h.g < C.K || a.g < C.K) throw new Error(`event ${e.id}: a club has no usable league-phase row`)
    const y = e.rowHome > e.rowAway ? 0 : e.rowHome === e.rowAway ? 1 : 2
    const rec = { id: e.id, y, pU: forecastU(h, a), pS: forecastS(h, a) }
    if (e.stage === 'final') { fin.push(rec); continue }
    const second = e.previousLegEventId !== null && e.previousLegEventId !== undefined
    out.push({ ...rec, tie: second ? e.previousLegEventId : e.id, leg: second ? 2 : 1 })
  }
  return { legs: out, finals: fin }
}

// Newton on the log-likelihood of 1[home win] ~ logistic(c0 + c1 * logit(pHome)), from (0, 1); the SE is sqrt(i00 / det) of the information at the solution.
export function slopeOf(ps, ys) {
  const xs = ps.map(p => Math.log(p) - Math.log1p(-p))
  let c0 = 0, c1 = 1, ok = false
  const at = () => {
    const A = { i00: 0, i01: 0, i11: 0, g0: 0, g1: 0 }
    xs.forEach((x, k) => { const mu = 1 / (1 + Math.exp(-(c0 + c1 * x))), w = mu * (1 - mu), r = ys[k] - mu; A.g0 += r; A.g1 += r * x; A.i00 += w; A.i01 += w * x; A.i11 += w * x * x })
    A.det = A.i00 * A.i11 - sq(A.i01); return A
  }
  for (let it = 0; it < C.slopeMaxIter; it++) {
    const A = at(), s0 = (A.i11 * A.g0 - A.i01 * A.g1) / A.det, s1 = (A.i00 * A.g1 - A.i01 * A.g0) / A.det
    c0 += s0; c1 += s1
    if (Math.sqrt(sq(s0) + sq(s1)) < C.slopeStepTol) { ok = true; break }
  }
  if (!ok) return { slope: NaN, se: NaN }
  const A = at(); return { slope: c1, se: Math.sqrt(A.i00 / A.det) }
}

export function summary(L, which) {
  const n = L.length
  const d = L.map(l => brierOf(l[which], l.y) - brierOf(C.base, l.y))
  const dbar = d.reduce((s, v) => s + v, 0) / n
  const byTie = new Map()
  L.forEach((l, k) => byTie.set(l.tie, (byTie.get(l.tie) || 0) + d[k] - dbar))
  let acc = 0; for (const v of byTie.values()) acc += sq(v)
  const se = Math.sqrt(acc) / n
  const plainZ = idx => {
    const v = idx.map(k => d[k]); if (v.length < 2) return NaN
    const mu = v.reduce((s, x) => s + x, 0) / v.length, sd = Math.sqrt(v.reduce((s, x) => s + sq(x - mu), 0) / (v.length - 1))
    return sd > 0 ? mu / (sd / Math.sqrt(v.length)) : NaN
  }
  const idxOf = leg => L.map((l, k) => (l.leg === leg ? k : -1)).filter(k => k >= 0)
  const sl = n >= 3 ? slopeOf(L.map(l => l[which][0]), L.map(l => (l.y === 0 ? 1 : 0))) : { slope: NaN, se: NaN }
  return {
    n, ties: byTie.size, meanD: dbar, se, z: se > 0 ? dbar / se : NaN, zIid: plainZ(d.map((_, k) => k)),
    cells: [{ name: 'Leg 1', n: idxOf(1).length, z: plainZ(idxOf(1)) }, { name: 'Leg 2', n: idxOf(2).length, z: plainZ(idxOf(2)) }],
    slope: sl.slope, slopeSE: sl.se,
    brier: L.reduce((s, l) => s + brierOf(l[which], l.y), 0) / n, brierBase: L.reduce((s, l) => s + brierOf(C.base, l.y), 0) / n,
  }
}

const jsonable = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? null : v)))

export function run(koEventSets, lpEventSets) {
  let all = []
  koEventSets.forEach((ko, k) => { all = all.concat(legs(ko, tables(lpEventSets[k])).legs) })
  return jsonable({ U: summary(all, 'pU'), S: summary(all, 'pS') })
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  try {
    const argv = process.argv.slice(2), arg = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null }
    const read = f => JSON.parse(fs.readFileSync(f, 'utf8')).events
    if (!arg('--ko') || !arg('--lp')) throw new Error('usage: --ko <knockout bundle> --lp <league-phase bundle> [--ko2 <bundle> --lp2 <bundle>]')
    const ko = [read(arg('--ko'))], lp = [read(arg('--lp'))]
    if (arg('--ko2')) { ko.push(read(arg('--ko2'))); lp.push(read(arg('--lp2'))) }
    console.log(JSON.stringify(run(ko, lp)))
  } catch (e) { console.error(String(e && e.message ? e.message : e)); process.exit(3) }
}
