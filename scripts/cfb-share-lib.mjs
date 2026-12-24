// Where college teams throw and run: does a team's share of plays by zone predict later weeks, and is it the team or the stadium's stat crew?
// Rule and reasons: docs/CC-CMD-2026-12-24-cfb-zone-shares.md. SHARE_RULE was fixed before any zone share was read.
// Pure: no file, network or clock access. scripts/cfb-share-run.mjs reads the data; scripts/check-cfb-share.mjs checks this file on synthetic data only.
// Rows to plays, the season-file comparison and the game-resampled interval are the efficiency test's own (scripts/cfb-zone-lib.mjs), unchanged.
import { normalise, compare, better, againstSeason, ZONES } from './cfb-zone-lib.mjs'

export const TYPES = Object.freeze({ pass: Object.freeze([0, 1, 2, 3, 4, 5]), run: Object.freeze([6, 7, 8]) })

export const SHARE_RULE = Object.freeze({
  season: 2026,
  tuneOrders: Object.freeze([5, 6, 7, 8]),
  testFrom: 9,
  postseasonOffset: 100,
  lambda: Object.freeze([3, 10, 30, 100, 300, 1000, 3000]),
  draws: 5000,
  seed: 20261224,
  minTestPlays: 5000,
  halfMinPlays: 50,
})

/** Plays of one type, with the class of each (0-based within the type) and the venue of its game. A play whose game has no venue is counted and left out. */
export function ofType (plays, type, venueByGame) {
  const members = TYPES[type]
  const venues = new Map()
  const out = []
  let noVenue = 0
  for (const p of plays) {
    const k = members.indexOf(p.z)
    if (k < 0) continue
    const id = venueByGame.get(p.game)
    if (typeof id !== 'number') { noVenue++; continue }
    let v = venues.get(id)
    if (v === undefined) { v = venues.size; venues.set(id, v) }
    out.push({ game: p.game, order: p.order, o: p.o, d: p.d, v, k })
  }
  return { plays: out, venues: venues.size, noVenue }
}

/** Plays summed by the combination of the named factors ('o' offense, 'd' defense, 'v' venue). */
export function cellsBy (train, factors, K) {
  const index = new Map()
  const levels = factors.map(() => [])
  const n = [], counts = []
  for (const p of train) {
    const key = factors.map(f => p[f]).join('|')
    let i = index.get(key)
    if (i === undefined) {
      i = n.length
      index.set(key, i)
      factors.forEach((f, j) => levels[j].push(p[f]))
      n.push(0)
      counts.push(new Float64Array(K))
    }
    n[i]++
    counts[i][p.k]++
  }
  return { size: n.length, levels, n, counts }
}

/** For each zone: share = mu + one effect per factor, each effect pulled toward zero by its penalty. Block coordinate descent. */
export function fitShares (cells, factors, lambdas, sizes, K) {
  const { size, levels, n, counts } = cells
  const total = n.reduce((t, x) => t + x, 0)
  const mu = new Float64Array(K)
  const effects = factors.map((f, j) => Array.from({ length: K }, () => new Float64Array(sizes[f])))
  const seen = factors.map((f, j) => { const s = new Float64Array(sizes[f]); for (let i = 0; i < size; i++) s[levels[j][i]] += n[i]; return s })
  let converged = true
  const r = new Float64Array(size)
  for (let k = 0; k < K; k++) {
    for (let i = 0; i < size; i++) mu[k] += counts[i][k]
    mu[k] /= total
    for (let i = 0; i < size; i++) r[i] = counts[i][k] - n[i] * mu[k]
    let done = false
    for (let sweep = 0; sweep < 20000 && !done; sweep++) {
      let sum = 0
      for (let i = 0; i < size; i++) sum += r[i]
      let step = sum / total
      mu[k] += step
      for (let i = 0; i < size; i++) r[i] -= n[i] * step
      let move = Math.abs(step)
      factors.forEach((f, j) => {
        const vec = effects[j][k], at = levels[j], mass = seen[j]
        const R = new Float64Array(vec.length), delta = new Float64Array(vec.length)
        for (let i = 0; i < size; i++) R[at[i]] += r[i]
        let mean = 0, live = 0
        for (let l = 0; l < vec.length; l++) {
          if (!(mass[l] > 0)) continue
          const next = (R[l] + mass[l] * vec[l]) / (mass[l] + lambdas[j])
          delta[l] = next - vec[l]
          vec[l] = next
          move = Math.max(move, Math.abs(delta[l]))
          mean += next
          live++
        }
        for (let i = 0; i < size; i++) r[i] -= n[i] * delta[at[i]]
        // moving the average effect into mu leaves every fitted share as it was and lowers the penalty; without it the descent crawls
        mean /= live
        for (let l = 0; l < vec.length; l++) if (mass[l] > 0) vec[l] -= mean
        mu[k] += mean
      })
      done = move < 1e-8
    }
    if (!done) converged = false
  }
  const predict = p => {
    const share = Array.from(mu)
    factors.forEach((f, j) => { for (let k = 0; k < K; k++) share[k] += effects[j][k][p[f]] })
    return share
  }
  return { predict, converged, mu, effects }
}

/** The league's share to date, and each offense's own share to date with nothing shrunk; an offense with no play yet reads the league's. */
export function counted (train, K) {
  const league = new Array(K).fill(0)
  const own = new Map()
  for (const p of train) {
    league[p.k]++
    let t = own.get(p.o)
    if (t === undefined) { t = new Array(K).fill(0); own.set(p.o, t) }
    t[p.k]++
  }
  const share = c => { const n = c.reduce((a, b) => a + b, 0); return c.map(x => x / n) }
  const pooled = share(league)
  const raws = new Map([...own].map(([team, c]) => [team, share(c)]))
  return { league: () => pooled, raw: p => (raws.has(p.o) ? raws.get(p.o) : pooled) }
}

/** Squared error of a share vector against the zone the play went to. */
export function brier (share, k) {
  let s = 0
  for (let i = 0; i < share.length; i++) s += (share[i] - (i === k ? 1 : 0)) ** 2
  return s
}

const factorsOf = Object.freeze({ own: ['o'], venue: ['v'], ownVenue: ['o', 'v'], full: ['o', 'd', 'v'] })

/** One week to predict: only plays of earlier weeks are in `train`. */
export function weekOf (plays, w, K) {
  const train = plays.filter(p => p.order < w)
  const cells = {}
  for (const [name, factors] of Object.entries(factorsOf)) cells[name] = cellsBy(train, factors, K)
  return { w, train, evaluate: plays.filter(p => p.order === w), cells, counted: counted(train, K) }
}

export function model (week, name, lambdas, sizes, K) {
  return fitShares(week.cells[name], factorsOf[name], lambdas, sizes, K)
}

/** The verdict of the rule for one play type, from the comparisons only. */
export function decide (c) {
  const tendency = better(c.ownVsLeague)
  const notTheCrew = better(c.ownVenueVsVenue)
  const shrinkHelps = better(c.ownVsRaw)
  const rawBeatsLeague = better(c.rawVsLeague)
  let verdict = 'PAST-ONLY'
  if (tendency && notTheCrew) verdict = shrinkHelps || !rawBeatsLeague ? 'SHOW-SHRUNK' : 'SHOW-RAW'
  return { verdict, tendencyHoldsUp: tendency, survivesCrewControl: notTheCrew, shrinkageBeatsRaw: shrinkHelps, rawBeatsLeague, crewEffect: better(c.venueVsLeague), defenseAdds: better(c.fullVsOwnVenue) }
}

/** Across teams: the correlation of a zone's share before the test weeks with its share in them. Descriptive; no verdict reads it. */
export function halves (plays, side, K, rule) {
  const first = new Map(), second = new Map()
  for (const p of plays) {
    const half = p.order < rule.testFrom ? first : second
    let t = half.get(p[side])
    if (t === undefined) { t = new Array(K).fill(0); half.set(p[side], t) }
    t[p.k]++
  }
  const n = c => c.reduce((a, b) => a + b, 0)
  const teams = [...first.keys()].filter(t => second.has(t) && n(first.get(t)) >= rule.halfMinPlays && n(second.get(t)) >= rule.halfMinPlays)
  const r = []
  for (let k = 0; k < K; k++) {
    const x = teams.map(t => first.get(t)[k] / n(first.get(t))), y = teams.map(t => second.get(t)[k] / n(second.get(t)))
    const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length
    let sxy = 0, sxx = 0, syy = 0
    for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2 }
    r.push(sxy / Math.sqrt(sxx * syy))
  }
  return { teams: teams.length, r }
}

const total = xs => xs.reduce((t, x) => t + x, 0)

/** Tune on the tuning weeks, then score every method on the test weeks, for one play type. */
export function evaluate (typed, teams, type, rule = SHARE_RULE) {
  const K = TYPES[type].length
  const { plays } = typed
  const sizes = { o: teams, d: teams, v: typed.venues }
  const orders = [...new Set(plays.map(p => p.order))].sort((x, y) => x - y)
  const tuneWeeks = orders.filter(w => rule.tuneOrders.includes(w)).map(w => weekOf(plays, w, K))
  const testWeeks = orders.filter(w => w >= rule.testFrom).map(w => weekOf(plays, w, K))
  let unconverged = 0
  const fitted = (week, name, lambdas) => { const m = model(week, name, lambdas, sizes, K); if (!m.converged) unconverged++; return m }
  const tune = (name, candidates) => {
    let best = null
    for (const lambdas of candidates) {
      let score = 0
      for (const week of tuneWeeks) { const m = fitted(week, name, lambdas); for (const p of week.evaluate) score += brier(m.predict(p), p.k) }
      if (best === null || score < best.score) best = { lambdas, score }
    }
    return best.lambdas
  }
  const one = rule.lambda.map(l => [l])
  const two = rule.lambda.flatMap(a => rule.lambda.map(b => [a, b]))
  const own = tune('own', one)
  const venue = tune('venue', one)
  const ownVenue = tune('ownVenue', two)
  // the defense joins the offense and the crew; the crew's penalty is the one tuned just above
  const full = tune('full', two.map(([a, b]) => [a, b, ownVenue[1]]))
  const chosen = { own, venue, ownVenue, full }

  const methods = ['league', 'raw', 'own', 'venue', 'ownVenue', 'full']
  const losses = Object.fromEntries(methods.map(m => [m, []]))
  const games = []
  for (const week of testWeeks) {
    const predictors = { league: week.counted.league, raw: week.counted.raw }
    for (const name of Object.keys(factorsOf)) predictors[name] = fitted(week, name, chosen[name]).predict
    for (const p of week.evaluate) {
      for (const m of methods) losses[m].push(brier(predictors[m](p), p.k))
      games.push(p.game)
    }
  }
  const n = games.length
  const score = Object.fromEntries(methods.map(m => [m, total(losses[m]) / n]))
  const skill = Object.fromEntries(methods.map(m => [m, 1 - score[m] / score.league]))
  const pair = (x, y) => compare(losses[x], losses[y], games, rule)
  const comparisons = {
    ownVsLeague: pair('own', 'league'),
    ownVsRaw: pair('own', 'raw'),
    rawVsLeague: pair('raw', 'league'),
    venueVsLeague: pair('venue', 'league'),
    ownVenueVsVenue: pair('ownVenue', 'venue'),
    fullVsOwnVenue: pair('full', 'ownVenue'),
  }
  // the share of its own difference from the league an offense keeps at the middle team's sample, entering the last test week
  const sample = new Map()
  for (const p of testWeeks[testWeeks.length - 1].train) sample.set(p.o, (sample.has(p.o) ? sample.get(p.o) : 0) + 1)
  const sorted = [...sample.values()].sort((a, b) => a - b)
  const medianPlays = sorted[Math.floor(sorted.length / 2)]
  return {
    tuneWeeks: tuneWeeks.map(w => w.w), testWeeks: testWeeks.map(w => w.w), chosen, n, games: new Set(games).size,
    score, skill, comparisons, unconverged,
    kept: { medianPlays, share: medianPlays / (medianPlays + own[0]) },
    halves: { offense: halves(plays, 'o', K, rule), defense: halves(plays, 'd', K, rule) },
    decision: decide(comparisons),
  }
}

export function run ({ passing, rushing, passingSeason, rushingSeason, games }, rule = SHARE_RULE) {
  const data = normalise(passing, rushing, rule)
  const venueByGame = new Map(games.map(g => [g.id, g.venueId]))
  const typed = { pass: ofType(data.plays, 'pass', venueByGame), run: ofType(data.plays, 'run', venueByGame) }
  const pass = evaluate(typed.pass, data.teams, 'pass', rule)
  const runs = evaluate(typed.run, data.teams, 'run', rule)
  const pipeline = { passing: againstSeason(passing, passingSeason, 'locations', 'attempts'), rushing: againstSeason(rushing, rushingSeason, 'directions', 'carries') }
  const noVenue = typed.pass.noVenue + typed.run.noVenue
  const integrity = {
    passingWithin1pct: pipeline.passing.gap <= 0.01,
    rushingWithin1pct: pipeline.rushing.gap <= 0.01,
    noDuplicatePlays: data.dropped.duplicate === 0,
    passesCarryAZone: data.zonedShare.passing >= 0.9,
    runsCarryAZone: data.zonedShare.rushing >= 0.9,
    venueKnown: noVenue <= 0.01 * data.plays.length,
    everyFitConverged: pass.unconverged + runs.unconverged === 0,
    enoughTestPlays: pass.n >= rule.minTestPlays && runs.n >= rule.minTestPlays,
  }
  const zones = { pass: TYPES.pass.map(z => ZONES[z]), run: TYPES.run.map(z => ZONES[z]) }
  return { rule, plays: data.plays.length, teams: data.teams, venues: { pass: typed.pass.venues, run: typed.run.venues }, noVenue, dropped: data.dropped, zonedShare: data.zonedShare, pipeline, zones, pass, run: runs, integrity }
}
