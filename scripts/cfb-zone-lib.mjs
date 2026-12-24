// Opponent-adjusted field zones for college football, and the pre-registered test of whether they predict later weeks better than the raw zone numbers.
// Rule and reasons: docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md. The RULE block was fixed before any play outcome was read.
// Pure: no file, network or clock access. scripts/cfb-zone-run.mjs reads the data; scripts/check-cfb-zone.mjs checks this file on synthetic data only.

export const ZONES = Object.freeze(['short left', 'short middle', 'short right', 'deep left', 'deep middle', 'deep right', 'run left', 'run middle', 'run right'])
const TYPE = Object.freeze([0, 0, 0, 0, 0, 0, 1, 1, 1])          // 0 pass, 1 run
const KINDS = Object.freeze([[0, 1, 2, 3, 4, 5], [6, 7, 8]])    // zones of each type
export const GROUPS = Object.freeze({ 'short pass': [0, 1, 2], 'deep pass': [3, 4, 5], run: [6, 7, 8] })
export const RAW_VARIANTS = Object.freeze(['off', 'def', 'mean', 'additive'])

export const RULE = Object.freeze({
  season: 2026,
  tuneOrders: Object.freeze([5, 6, 7, 8]),
  testFrom: 9,
  postseasonOffset: 100,
  lambdaType: Object.freeze([10, 30, 100, 300, 1000, 3000]),
  lambdaZone: Object.freeze([10, 30, 100, 300, 1000, 3000]),
  draws: 5000,
  seed: 20261224,
  minTestPlays: 5000,
})

const PASS_ZONE = new Map(ZONES.slice(0, 6).map((z, i) => [z, i]))
const RUN_ZONE = new Map([['left', 6], ['middle', 7], ['right', 8]])
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const flag = v => (v === true || v === 1 ? 1 : v === false || v === 0 ? 0 : null)

export function orderOf (row, rule = RULE) {
  if (row.seasonType === 'regular') return row.week
  if (row.seasonType === 'postseason') return rule.postseasonOffset + row.week
  throw new Error(`unknown seasonType ${row.seasonType}`)
}

/** Vendor rows to plays. Rows without a zone are counted and left out; a repeated (kind, game, play) is counted and kept once. */
export function normalise (passing, rushing, rule = RULE) {
  const teams = new Map()
  const team = name => { let i = teams.get(name); if (i === undefined) { i = teams.size; teams.set(name, i) } return i }
  const seen = new Set()
  const plays = []
  const dropped = { duplicate: 0, noZone: 0, sackOrKneel: 0 }
  const attempts = { p: 0, r: 0 }, zoned = { p: 0, r: 0 }
  const add = (kind, row, z) => {
    const key = `${kind}|${row.gameId}|${row.playId}`
    if (seen.has(key)) { dropped.duplicate++; return }
    seen.add(key)
    attempts[kind]++
    if (z === undefined) { dropped.noZone++; return }
    zoned[kind]++
    plays.push({ game: row.gameId, order: orderOf(row, rule), o: team(row.offense), d: team(row.defense), z, epa: num(row.ppa), ok: flag(row.success) })
  }
  for (const row of passing) add('p', row, PASS_ZONE.get(row.passLocation))
  for (const row of rushing) {
    if (row.isSack === true || row.isKneel === true) { dropped.sackOrKneel++; continue }
    add('r', row, RUN_ZONE.get(row.rushDirection))
  }
  return { plays, teams: teams.size, names: [...teams.keys()], dropped, zonedShare: { passing: zoned.p / attempts.p, rushing: zoned.r / attempts.r } }
}

/** Plays of one outcome, summed per (offense, defense, zone). */
export function cellsOf (plays, key, teams) {
  const index = new Map()
  const o = [], d = [], z = [], n = [], s = []
  for (const p of plays) {
    const y = p[key]
    if (y === null) continue
    const k = (p.o * teams + p.d) * 9 + p.z
    let i = index.get(k)
    if (i === undefined) { i = o.length; index.set(k, i); o.push(p.o); d.push(p.d); z.push(p.z); n.push(0); s.push(0) }
    n[i] += 1
    s[i] += y
  }
  return { size: o.length, o, d, z, n, s }
}

/**
 * Ridge fit of y = mu[zone] + offense (type and zone) + defense (type and zone), by block coordinate descent.
 * `useOff` / `useDef` leave a side out: the unadjusted model fits each side alone, the adjusted one fits both at once.
 */
export function fit (cells, { useOff, useDef, l1, l2 }, teams) {
  const { size, o, d, z, n, s } = cells
  const mu = new Float64Array(9)
  const a = new Float64Array(teams * 2), b = new Float64Array(teams * 2)
  const c = new Float64Array(teams * 9), e = new Float64Array(teams * 9)
  const r = Float64Array.from(s)                                  // residual sum of each cell
  const oType = o.map((t, i) => t * 2 + TYPE[z[i]]), dType = d.map((t, i) => t * 2 + TYPE[z[i]])
  const oZone = o.map((t, i) => t * 9 + z[i]), dZone = d.map((t, i) => t * 9 + z[i])
  const seenOType = new Float64Array(teams * 2), seenDType = new Float64Array(teams * 2)
  const seenOZone = new Float64Array(teams * 9), seenDZone = new Float64Array(teams * 9)
  for (let i = 0; i < size; i++) { seenOType[oType[i]] += n[i]; seenDType[dType[i]] += n[i]; seenOZone[oZone[i]] += n[i]; seenDZone[dZone[i]] += n[i] }

  const block = (vec, at, seen, lambda) => {
    const R = new Float64Array(vec.length), delta = new Float64Array(vec.length)
    for (let i = 0; i < size; i++) R[at[i]] += r[i]
    let move = 0
    for (let k = 0; k < vec.length; k++) {
      const next = seen[k] > 0 ? (R[k] + seen[k] * vec[k]) / (seen[k] + lambda) : 0
      delta[k] = next - vec[k]
      vec[k] = next
      if (seen[k] > 0) move = Math.max(move, Math.abs(delta[k]))
    }
    for (let i = 0; i < size; i++) r[i] -= n[i] * delta[at[i]]
    return move
  }
  const intercepts = () => {
    const R = new Float64Array(9), N = new Float64Array(9)
    for (let i = 0; i < size; i++) { R[z[i]] += r[i]; N[z[i]] += n[i] }
    let move = 0
    const delta = new Float64Array(9)
    for (let k = 0; k < 9; k++) { delta[k] = N[k] > 0 ? R[k] / N[k] : 0; mu[k] += delta[k]; move = Math.max(move, Math.abs(delta[k])) }
    for (let i = 0; i < size; i++) r[i] -= n[i] * delta[z[i]]
    return move
  }
  // The two moves below leave every fitted value unchanged and only lower the penalty; without them the descent crawls.
  const centre = (vec, seen, width, slot, zones) => {
    let sum = 0, count = 0
    for (let t = 0; t < teams; t++) { const k = t * width + slot; if (seen[k] > 0) { sum += vec[k]; count++ } }
    if (count === 0) return
    const shift = sum / count
    for (let t = 0; t < teams; t++) { const k = t * width + slot; if (seen[k] > 0) vec[k] -= shift }
    for (const zone of zones) mu[zone] += shift
  }
  const exchange = (top, fine, seen) => {
    for (let t = 0; t < teams; t++) {
      for (let type = 0; type < 2; type++) {
        const k = t * 2 + type
        if (!(seen[k] > 0)) continue
        let sum = 0
        for (const zone of KINDS[type]) sum += fine[t * 9 + zone]
        const shift = (l2 * sum - l1 * top[k]) / (l1 + KINDS[type].length * l2)
        top[k] += shift
        for (const zone of KINDS[type]) fine[t * 9 + zone] -= shift
      }
    }
  }

  let converged = false
  for (let sweep = 0; sweep < 4000 && !converged; sweep++) {
    let move = intercepts()
    if (useOff) move = Math.max(move, block(a, oType, seenOType, l1), block(c, oZone, seenOZone, l2))
    if (useDef) move = Math.max(move, block(b, dType, seenDType, l1), block(e, dZone, seenDZone, l2))
    for (let type = 0; type < 2; type++) {
      if (useOff) centre(a, seenOType, 2, type, KINDS[type])
      if (useDef) centre(b, seenDType, 2, type, KINDS[type])
    }
    for (let zone = 0; zone < 9; zone++) {
      if (useOff) centre(c, seenOZone, 9, zone, [zone])
      if (useDef) centre(e, seenDZone, 9, zone, [zone])
    }
    if (useOff) exchange(a, c, seenOType)
    if (useDef) exchange(b, e, seenDType)
    converged = move < 1e-6
  }
  const predict = p => {
    let v = mu[p.z]
    if (useOff) v += a[p.o * 2 + TYPE[p.z]] + c[p.o * 9 + p.z]
    if (useDef) v += b[p.d * 2 + TYPE[p.z]] + e[p.d * 9 + p.z]
    return v
  }
  return { predict, converged, mu, a, b, c, e }
}

/** The vendor's kind of number: each side's own average in the zone, with nothing adjusted or shrunk. A side with no play there reads the league's. */
export function rawTables (train, key, teams) {
  const on = new Float64Array(teams * 9), os = new Float64Array(teams * 9), dn = new Float64Array(teams * 9), ds = new Float64Array(teams * 9)
  const ln = new Float64Array(9), ls = new Float64Array(9)
  let total = 0, count = 0
  for (const p of train) {
    const y = p[key]
    if (y === null) continue
    on[p.o * 9 + p.z]++; os[p.o * 9 + p.z] += y
    dn[p.d * 9 + p.z]++; ds[p.d * 9 + p.z] += y
    ln[p.z]++; ls[p.z] += y
    total += y; count++
  }
  const league = z => (ln[z] > 0 ? ls[z] / ln[z] : total / count)
  const off = p => (on[p.o * 9 + p.z] > 0 ? os[p.o * 9 + p.z] / on[p.o * 9 + p.z] : league(p.z))
  const def = p => (dn[p.d * 9 + p.z] > 0 ? ds[p.d * 9 + p.z] / dn[p.d * 9 + p.z] : league(p.z))
  return {
    league: p => league(p.z),
    off,
    def,
    mean: p => (off(p) + def(p)) / 2,
    additive: p => off(p) + def(p) - league(p.z),
  }
}

/** One week to predict: only plays of earlier weeks are in `train`. */
export function weekOf (plays, w, key, teams) {
  const train = plays.filter(p => p.order < w && p[key] !== null)
  const evaluate = plays.filter(p => p.order === w && p[key] !== null)
  return { w, train, evaluate, cells: cellsOf(train, key, teams), raw: rawTables(train, key, teams) }
}

export function shrunkModel (week, l1, l2, teams) {
  const off = fit(week.cells, { useOff: true, useDef: false, l1, l2 }, teams)
  const def = fit(week.cells, { useOff: false, useDef: true, l1, l2 }, teams)
  return { predict: p => off.predict(p) + def.predict(p) - week.raw.league(p), converged: off.converged && def.converged }
}

export function adjustedModel (week, l1, l2, teams) {
  return fit(week.cells, { useOff: true, useDef: true, l1, l2 }, teams)
}

function mulberry (seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Mean paired difference in loss per play, with a 95% interval from resampling whole games. Negative means the first is better. */
export function compare (first, second, games, { draws, seed }) {
  const byGame = new Map()
  for (let i = 0; i < first.length; i++) {
    let g = byGame.get(games[i])
    if (g === undefined) { g = [0, 0]; byGame.set(games[i], g) }
    g[0] += first[i] - second[i]
    g[1] += 1
  }
  const list = [...byGame.values()]
  const rng = mulberry(seed)
  const means = new Float64Array(draws)
  for (let b = 0; b < draws; b++) {
    let sum = 0, n = 0
    for (let j = 0; j < list.length; j++) { const g = list[Math.floor(rng() * list.length)]; sum += g[0]; n += g[1] }
    means[b] = sum / n
  }
  means.sort()
  const total = list.reduce((t, g) => t + g[0], 0) / list.reduce((t, g) => t + g[1], 0)
  return { mean: total, lo: means[Math.floor(0.025 * draws)], hi: means[Math.floor(0.975 * draws) - 1] }
}

export const better = comparison => comparison.hi < 0

/** The decision table of the rule, from the EPA comparisons only. */
export function decide (c) {
  const primary = better(c.adjustedVsRaw)
  const attributed = better(c.adjustedVsShrunk)
  const shrinkage = better(c.shrunkVsRaw)
  let verdict = 'SHOW-RAW'
  if (primary && attributed) verdict = 'BUILD-ADJUSTED'
  else if (shrinkage) verdict = 'BUILD-SHRUNK'
  else if (primary) verdict = 'BUILD-ADJUSTED'
  const chosen = verdict === 'BUILD-ADJUSTED' ? c.adjustedVsLeague : verdict === 'BUILD-SHRUNK' ? c.shrunkVsLeague : c.rawVsLeague
  return { verdict, adjustedBeatsRaw: primary, adjustmentAddsOverShrinkage: attributed, shrinkageBeatsRaw: shrinkage, chosenBeatsLeagueAverage: better(chosen) }
}

const loss = (p, key, predicted) => (p[key] - predicted) ** 2
const sum = xs => xs.reduce((t, x) => t + x, 0)

/** Tune on the tuning weeks, then score every method on the test weeks, for one outcome. */
export function evaluate (plays, teams, key, rule = RULE) {
  const orders = [...new Set(plays.map(p => p.order))].sort((x, y) => x - y)
  const tuneWeeks = orders.filter(w => rule.tuneOrders.includes(w)).map(w => weekOf(plays, w, key, teams))
  const testWeeks = orders.filter(w => w >= rule.testFrom).map(w => weekOf(plays, w, key, teams))
  let unconverged = 0
  const total = (weeks, predictorFor) => {
    let s = 0
    for (const week of weeks) { const predict = predictorFor(week); for (const p of week.evaluate) s += loss(p, key, predict(p)) }
    return s
  }
  const rawScores = Object.fromEntries(RAW_VARIANTS.map(v => [v, total(tuneWeeks, week => week.raw[v])]))
  const rawVariant = RAW_VARIANTS.reduce((best, v) => (rawScores[v] < rawScores[best] ? v : best))
  const grid = model => {
    let best = null
    for (const l1 of rule.lambdaType) {
      for (const l2 of rule.lambdaZone) {
        const score = total(tuneWeeks, week => { const m = model(week, l1, l2, teams); if (!m.converged) unconverged++; return m.predict })
        if (best === null || score < best.score) best = { l1, l2, score }
      }
    }
    return best
  }
  const shrunkPick = grid(shrunkModel), adjustedPick = grid(adjustedModel)

  const methods = ['league', ...RAW_VARIANTS, 'shrunk', 'adjusted']
  const losses = Object.fromEntries(methods.map(m => [m, []]))
  const games = [], zones = []
  for (const week of testWeeks) {
    const shrunk = shrunkModel(week, shrunkPick.l1, shrunkPick.l2, teams)
    const adjusted = adjustedModel(week, adjustedPick.l1, adjustedPick.l2, teams)
    if (!shrunk.converged) unconverged++
    if (!adjusted.converged) unconverged++
    const predictors = { league: week.raw.league, off: week.raw.off, def: week.raw.def, mean: week.raw.mean, additive: week.raw.additive, shrunk: shrunk.predict, adjusted: adjusted.predict }
    for (const p of week.evaluate) {
      for (const m of methods) losses[m].push(loss(p, key, predictors[m](p)))
      games.push(p.game)
      zones.push(p.z)
    }
  }
  const n = games.length
  const mse = Object.fromEntries(methods.map(m => [m, sum(losses[m]) / n]))
  const skill = Object.fromEntries(methods.map(m => [m, 1 - mse[m] / mse.league]))
  const pair = (x, y) => compare(losses[x], losses[y], games, rule)
  const comparisons = {
    adjustedVsRaw: pair('adjusted', rawVariant),
    adjustedVsShrunk: pair('adjusted', 'shrunk'),
    shrunkVsRaw: pair('shrunk', rawVariant),
    adjustedVsLeague: pair('adjusted', 'league'),
    shrunkVsLeague: pair('shrunk', 'league'),
    rawVsLeague: pair(rawVariant, 'league'),
  }
  const byGroup = Object.fromEntries(Object.entries(GROUPS).map(([name, members]) => {
    const at = zones.map((z, i) => (members.includes(z) ? i : -1)).filter(i => i >= 0)
    return [name, { n: at.length, mse: Object.fromEntries(['league', rawVariant, 'shrunk', 'adjusted'].map(m => [m, sum(at.map(i => losses[m][i])) / at.length])) }]
  }))
  return {
    tuneWeeks: tuneWeeks.map(w => w.w), testWeeks: testWeeks.map(w => w.w),
    chosen: { rawVariant, shrunk: { l1: shrunkPick.l1, l2: shrunkPick.l2 }, adjusted: { l1: adjustedPick.l1, l2: adjustedPick.l2 } },
    n, games: new Set(games).size, mse, skill, comparisons, byGroup, unconverged,
  }
}

/** Offense plays of the season file's teams, counted in the play rows, against the season file's own total. */
export function againstSeason (rows, season, side, field) {
  const teams = new Set(season.map(x => x.team))
  const own = rows.filter(x => teams.has(x.offense) && x.isSack !== true && x.isKneel !== true).length
  let total = 0
  for (const x of season) for (const zone of Object.values(x.offense[side])) total += zone[field]
  return { rows: own, season: total, gap: Math.abs(own - total) / total }
}

export function run ({ passing, rushing, passingSeason, rushingSeason }, rule = RULE) {
  const data = normalise(passing, rushing, rule)
  const epa = evaluate(data.plays, data.teams, 'epa', rule)
  const ok = evaluate(data.plays, data.teams, 'ok', rule)
  const pipeline = { passing: againstSeason(passing, passingSeason, 'locations', 'attempts'), rushing: againstSeason(rushing, rushingSeason, 'directions', 'carries') }
  const share = key => data.plays.filter(p => p[key] !== null).length / data.plays.length
  const integrity = {
    passingWithin1pct: pipeline.passing.gap <= 0.01,
    rushingWithin1pct: pipeline.rushing.gap <= 0.01,
    noDuplicatePlays: data.dropped.duplicate === 0,
    passesCarryAZone: data.zonedShare.passing >= 0.9,
    runsCarryAZone: data.zonedShare.rushing >= 0.9,
    epaPresent: share('epa') >= 0.95,
    successPresent: share('ok') >= 0.95,
    everyFitConverged: epa.unconverged + ok.unconverged === 0,
    enoughTestPlays: epa.n >= rule.minTestPlays,
  }
  const byWeek = {}
  for (const p of data.plays) byWeek[p.order] = (byWeek[p.order] === undefined ? 0 : byWeek[p.order]) + 1
  return { rule, plays: data.plays.length, teams: data.teams, dropped: data.dropped, zonedShare: data.zonedShare, byWeek, pipeline, epa, success: ok, decision: decide(epa.comparisons), integrity }
}
