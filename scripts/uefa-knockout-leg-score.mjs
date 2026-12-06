// THE SCORING of the 2026-12-06 knockout-leg rule (outbox/forecast-knockout-leg-prereg-2026-12-06.mjs), as one pure module. It loads the rule, builds the clubs' league-phase tables from a BSD league-phase bundle, makes the legs of a knockout
// bundle, forecasts each with U (gating) and S (reported), and computes the statistic. It does no I/O beyond reading the rule file, no G3 check and no verdict beyond calling the rule's own decide(); those live in
// scripts/uefa-knockout-leg-run.mjs, so a repair of a G3 check leaves this file's sha256 alone.
//   THE RULE LOADER. The module does not import the rule file: it reads the file's bytes, cuts the RULE block by the rule's recipe, hashes that block text itself, and evaluates THE BLOCK TEXT (the constant RULE and the functions decide and
//   stopVerdict). Whatever the unhashed part of the rule file exports or does is never what the verdict runs through. `new Function` is applied to a file of this repository whose block hash G3 (d) compares to its commit; never to fetched text.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { blockOf, markerCounts, sha256, homeSlope, probs, brier } from './uefa-replicate-score.mjs'

export { sha256 }
export const RULE_FILE = fileURLToPath(new URL('../outbox/forecast-knockout-leg-prereg-2026-12-06.mjs', import.meta.url))
export const evaluateBlock = block => new Function(`${block}\nreturn { RULE, decide, stopVerdict }`)()

const text = fs.readFileSync(RULE_FILE, 'utf8')
const block = blockOf(text)
if (block === null) throw new Error('the RULE block of the knockout-leg rule is missing or its marker lines do not each occur once')
export const ruleBlock = block
export const ruleBlockSha256 = sha256(block)
export const MARKER_LINES = markerCounts(text)
export const { RULE, decide, stopVerdict } = evaluateBlock(block)

export const BASE = RULE.baseCounts.map(c => c / RULE.baseN)
const mean = a => a.reduce((s, v) => s + v, 0) / a.length
const sdev = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)) }
export const resultCode = (h, a) => (h > a ? 0 : h === a ? 1 : 2)

/** The final league-phase table of a bundle: Map(leagueId -> Map(clubId -> { name, g, pts, gf, ga })), from the finished events of stage 'league-phase' only. Nothing is matched by name. */
export function tablesOf(lpEvents) {
  const out = new Map()
  const row = (lg, id, name) => { if (!out.has(lg)) out.set(lg, new Map()); const m = out.get(lg); if (!m.has(id)) m.set(id, { name, g: 0, pts: 0, gf: 0, ga: 0 }); return m.get(id) }
  for (const e of lpEvents) {
    if (e.stage !== RULE.leaguePhaseBundle.stage || e.status !== 'finished') continue
    const h = row(e.leagueId, e.homeTeamId, e.homeTeam), a = row(e.leagueId, e.awayTeamId, e.awayTeam)
    h.g++; a.g++; h.gf += e.rowHome; h.ga += e.rowAway; a.gf += e.rowAway; a.ga += e.rowHome
    if (e.rowHome > e.rowAway) h.pts += 3; else if (e.rowHome < e.rowAway) a.pts += 3; else { h.pts += 1; a.pts += 1 }
  }
  return out
}

const W = RULE.candidate.weights
export const ratingOf = t => t.pts / t.g + W.gd * (t.gf - t.ga) / t.g + W.gf * t.gf / t.g
export const uProbs = (h, a) => probs(ratingOf(h) - ratingOf(a), RULE.candidate.constants)

const poisson = (lam, K) => { const o = [Math.exp(-lam)]; for (let k = 1; k <= K; k++) o.push(o[k - 1] * lam / k); return o }
export function sLambdas(h, a) {
  const c = RULE.reported.constants
  const al = t => (t.gf + c.m * c.mu0) / (t.g + c.m), de = t => (t.ga + c.m * c.mu0) / (t.g + c.m)
  return [Math.exp(c.muH + c.cAtt * Math.log(al(h) / c.mu0) + c.cDef * Math.log(de(a) / c.mu0)), Math.exp(c.muA + c.cAtt * Math.log(al(a) / c.mu0) + c.cDef * Math.log(de(h) / c.mu0))]
}
export function sProbs(h, a) {
  const K = RULE.reported.constants.maxGoals, [lh, la] = sLambdas(h, a), ph = poisson(lh, K), pa = poisson(la, K)
  let tot = 0, H = 0, D = 0, A = 0
  for (let x = 0; x <= K; x++) for (let y = 0; y <= K; y++) { const p = ph[x] * pa[y]; tot += p; if (x > y) H += p; else if (x === y) D += p; else A += p }
  return [H / tot, D / tot, A / tot]
}

/** The legs (and the finals, apart) of a knockout bundle's events. A club with no table row, or fewer than K played, throws: no leg is dropped silently (G3 (c) names it first). The target is the row score, the 90-minute score. */
export function legsOf(koEvents, tables, season) {
  const need = RULE.candidate.K, legs = [], finals = []
  for (const e of koEvents) {
    const t = tables.get(e.leagueId), h = t && t.get(e.homeTeamId), a = t && t.get(e.awayTeamId)
    if (!h || !a || h.g < need || a.g < need) throw new Error(`event ${e.id}: a club has no league-phase table row with at least ${need} played (home ${e.homeTeamId}: ${h ? h.g : 'no row'}, away ${e.awayTeamId}: ${a ? a.g : 'no row'})`)
    const y = resultCode(e.rowHome, e.rowAway)
    const rec = { id: e.id, season, leagueId: e.leagueId, stage: e.stage, home: e.homeTeam, away: e.awayTeam, y, pU: uProbs(h, a), pS: sProbs(h, a) }
    if (e.stage === 'final') { finals.push(rec); continue }
    const second = e.previousLegEventId !== null && e.previousLegEventId !== undefined
    legs.push({ ...rec, tieId: second ? e.previousLegEventId : e.id, leg: second ? 2 : 1 })
  }
  return { legs, finals }
}

/** The statistic of the rule for one set of legs and one forecast key ('pU' or 'pS'). Tie-clustered z (CR0), the plain paired z per cell, the home-win slope. Nothing is rounded. */
export function statistic(legs, key) {
  const n = legs.length, bF = legs.map(l => brier(l[key], l.y)), bB = legs.map(l => brier(BASE, l.y)), D = bF.map((v, i) => v - bB[i]), m = mean(D)
  const sums = new Map(); legs.forEach((l, i) => sums.set(l.tieId, (sums.get(l.tieId) ?? 0) + (D[i] - m)))
  const se = Math.sqrt([...sums.values()].reduce((s, v) => s + v * v, 0)) / n
  const zOf = d => (d.length >= 2 && sdev(d) > 0 ? mean(d) / (sdev(d) / Math.sqrt(d.length)) : NaN)
  const cells = RULE.cells.map((name, k) => { const ix = legs.map((l, i) => (l.leg === k + 1 ? i : -1)).filter(i => i >= 0); return { name, n: ix.length, z: zOf(ix.map(i => D[i])), meanD: ix.length ? mean(ix.map(i => D[i])) : NaN } })
  const sl = n >= 3 ? homeSlope(legs.map(l => l[key][0]), legs.map(l => (l.y === 0 ? 1 : 0)), RULE.slopeMaxIter) : { slope: NaN, se: NaN }
  return { n, ties: sums.size, meanD: m, se, z: se > 0 ? m / se : NaN, zIid: zOf(D), cells, slope: sl.slope, slopeSE: sl.se, brier: mean(bF), brierBase: mean(bB),
    logLoss: mean(legs.map(l => -Math.log(l[key][l.y]))), logLossBase: mean(legs.map(l => -Math.log(BASE[l.y]))),
    meanPredicted: [0, 1, 2].map(k => mean(legs.map(l => l[key][k]))), observed: [0, 1, 2].map(k => legs.filter(l => l.y === k).length / n) }
}

const group = (legs, f) => { const m = new Map(); for (const l of legs) { const k = f(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l) } return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)) }
const brierOf = (legs, key) => (legs.length ? mean(legs.map(l => brier(l[key], l.y))) : NaN)

/** Everything the run prints beside the verdict: both candidates' statistics, per competition and per stage Briers with n, the finals line. U is the only gating candidate. */
export function reportOf(legs, finals) {
  const U = statistic(legs, 'pU'), S = statistic(legs, 'pS')
  return {
    U, S,
    perCompetition: group(legs, l => l.leagueId).map(([k, ls]) => ({ leagueId: k, n: ls.length, brierU: brierOf(ls, 'pU'), brierS: brierOf(ls, 'pS'), brierBase: mean(ls.map(l => brier(BASE, l.y))) })),
    perStage: group(legs, l => l.stage).map(([k, ls]) => ({ stage: k, n: ls.length, brierU: brierOf(ls, 'pU'), brierS: brierOf(ls, 'pS'), brierBase: mean(ls.map(l => brier(BASE, l.y))) })),
    finals: finals.map(f => ({ id: f.id, leagueId: f.leagueId, home: f.home, away: f.away, y: f.y, pU: f.pU, brierU: brier(f.pU, f.y), brierS: brier(f.pS, f.y), brierBase: brier(BASE, f.y) })),
  }
}

/** The one call that turns the statistic of U into the rule's verdict. integrityOk is true only after every G3 check has passed, the independent agreement included. */
export const verdictOf = (look, U, integrityOk) => decide(look, { integrityOk, z: U.z, cells: U.cells.map(c => ({ name: c.name, z: c.z })), slope: U.slope, slopeSE: U.slopeSE })
