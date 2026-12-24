// One game's plays by zone against the two offenses' maps frozen before it. Rule: docs/CC-CMD-2026-12-24-cfb-zone-shares.md, "One game against its map",
// written before either game was played. Pure: no file, network or clock access. The zones, the score and the fit are the zone tests' own.
import { normalise, ZONES } from './cfb-zone-lib.mjs'
import { ofType, cellsBy, fitShares, brier, TYPES } from './cfb-share-lib.mjs'
import { rngOf } from './cfb-zone-synthetic.mjs'

export const ACTUAL_RULE = Object.freeze({ minPlays: 10, draws: 40000, seed: 20261224 })

/** The mean over plays of brier(map) - brier(average), from the counts by zone. Negative: the plays sat closer to the map. */
export function score (counts, map, average) {
  const n = counts.reduce((a, b) => a + b, 0)
  return counts.reduce((t, c, k) => t + c * (brier(map, k) - brier(average, k)), 0) / n
}

/** How often n plays drawn from `truth` sit closer to `map` than to `average`. */
export function beats (truth, map, average, n, rule = ACTUAL_RULE) {
  const rng = rngOf(rule.seed)
  const gain = map.map((_, k) => brier(map, k) - brier(average, k))
  let wins = 0
  for (let d = 0; d < rule.draws; d++) {
    let sum = 0
    for (let i = 0; i < n; i++) {
      let u = rng(), k = 0
      while (k < truth.length - 1 && u >= truth[k]) { u -= truth[k]; k++ }
      sum += gain[k]
    }
    if (sum < 0) wins++
  }
  return wins / rule.draws
}

const judged = (counts, map, average) => { const diff = score(counts, map, average); return { diff, closer: diff < 0 ? 'map' : diff > 0 ? 'average' : 'neither' } }

/** For each run direction, how much more or less this stadium records it, fitted on games that started before the target. Null when it has no such play. */
export function venueEffect ({ passing, rushing, games }, game, lambdas) {
  const info = new Map(games.map(g => [g.id, g]))
  const earlier = r => { const g = info.get(r.gameId); return g !== undefined && g.startDate < game.startDate }
  const before = normalise(passing.filter(earlier), rushing.filter(earlier))
  const venueByGame = new Map(games.map(g => [g.id, g.venueId]))
  const typed = ofType(before.plays, 'run', venueByGame)
  const here = typed.plays.filter(p => venueByGame.get(p.game) === game.venueId)
  if (here.length === 0) return null
  const K = TYPES.run.length
  const fit = fitShares(cellsBy(typed.plays, ['o', 'v'], K), ['o', 'v'], lambdas, { o: before.teams, v: typed.venues }, K)
  if (!fit.converged) throw new Error('the venue fit did not converge')
  return { plays: here.length, effect: Array.from({ length: K }, (_, k) => fit.effects[1][k][here[0].v]) }
}

/** `frozen` is the committed map file of one game. */
export function compareGame ({ passing, rushing, games }, frozen, rule = ACTUAL_RULE) {
  const game = games.find(g => g.id === frozen.game.id)
  if (game === undefined) throw new Error(`game ${frozen.game.id} is not in the games file`)
  if (game.homeTeam !== frozen.game.home || game.awayTeam !== frozen.game.away) throw new Error(`game ${game.id} is ${game.awayTeam} at ${game.homeTeam}, not the map's two teams`)
  for (const type of ['pass', 'run']) {
    if (frozen.zones[type].join() !== TYPES[type].map(z => ZONES[z]).join()) throw new Error(`the map's ${type} zones are not in this code's order`)
  }
  const out = { game: frozen.game, teams: [] }
  if (game.completed !== true) return { ...out, status: 'NOT-COMPLETED' }
  const venue = venueEffect({ passing, rushing, games }, game, frozen.penalties.run)
  let scored = true
  for (const team of frozen.teams) {
    const row = { name: team.name }
    for (const type of ['pass', 'run']) {
      const rows = (type === 'pass' ? passing : rushing).filter(r => r.gameId === game.id && r.offense === team.name)
      const data = type === 'pass' ? normalise(rows, []) : normalise([], rows)
      const counts = TYPES[type].map(z => data.plays.filter(p => p.z === z).length)
      const n = data.plays.length
      const map = team[type].share, average = frozen.league[type]
      const part = { n, noZone: data.dropped.noZone, counts, share: counts.map(c => (n > 0 ? c / n : null)), map, average }
      if (n < rule.minPlays) scored = false
      else {
        Object.assign(part, judged(counts, map, average), { ifMapRight: beats(map, map, average, n, rule), ifAverageRight: beats(average, map, average, n, rule) })
        if (type === 'run' && venue !== null) {
          const add = v => v.map((x, k) => x + venue.effect[k])
          part.venue = { plays: venue.plays, effect: venue.effect, map: add(map), average: add(average), ...judged(counts, add(map), add(average)) }
        }
      }
      row[type] = part
    }
    out.teams.push(row)
  }
  return { ...out, status: scored ? 'COMPARED' : 'TOO-FEW' }
}
