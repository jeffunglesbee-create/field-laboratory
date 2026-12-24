// The numbers behind the first college zone map: where two offenses throw and run, going into one game.
// Passes are the offense's share pulled toward the league; runs are the offense effect of the team-and-venue fit, so the stadium is taken out.
// Both fits and their penalties are the share test's (docs/CC-CMD-2026-12-24-cfb-zone-shares.md); the penalties are read from its result, never typed here.
// Pure: no file, network or clock access. Offense only: the same test found the defense side adds almost nothing.
import { normalise, ZONES } from './cfb-zone-lib.mjs'
import { ofType, cellsBy, fitShares, counted, TYPES } from './cfb-share-lib.mjs'

/** The one game between the two named teams that has not been completed; anything else is an error, never a guess. */
export function findGame (games, names) {
  const [a, b] = names
  const hits = games.filter(g => g.completed !== true && ((g.homeTeam === a && g.awayTeam === b) || (g.homeTeam === b && g.awayTeam === a)))
  if (hits.length !== 1) throw new Error(`expected one game not yet completed between ${a} and ${b}, found ${hits.length}`)
  return hits[0]
}

function fitType (typed, teams, K, factors, lambdas) {
  const model = fitShares(cellsBy(typed.plays, factors, K), factors, lambdas, { o: teams, v: typed.venues }, K)
  if (!model.converged) throw new Error(`the ${factors.join('+')} fit did not converge`)
  return model
}

/**
 * `penalties` is { pass: [offense], run: [offense, venue] }. Plays of the target game are left out, so the map is what was known before it.
 * `league` is every offense's plays pooled, over the same plays the fit saw.
 */
export function teamMap ({ passing, rushing, games }, names, penalties, game = findGame(games, names)) {
  const data = normalise(passing, rushing)
  const venueByGame = new Map(games.map(g => [g.id, g.venueId]))
  const before = data.plays.filter(p => p.game !== game.id)
  const typed = { pass: ofType(before, 'pass', venueByGame), run: ofType(before, 'run', venueByGame) }
  const factors = { pass: ['o'], run: ['o', 'v'] }
  const fitted = {}
  for (const type of ['pass', 'run']) fitted[type] = fitType(typed[type], data.teams, TYPES[type].length, factors[type], penalties[type])
  const teams = names.map(name => {
    const o = data.names.indexOf(name)
    if (o < 0) throw new Error(`no play on offense or defense for ${name}`)
    const out = { name, home: game.homeTeam === name }
    for (const type of ['pass', 'run']) {
      const K = TYPES[type].length
      const plays = typed[type].plays.filter(p => p.o === o).length
      if (plays === 0) throw new Error(`${name} has no ${type} play with a zone`)
      const { mu, effects } = fitted[type]
      // the offense's effect on top of the intercept: for runs, its share at a venue of average effect
      out[type] = { plays, share: Array.from({ length: K }, (_, k) => mu[k] + effects[0][k][o]), kept: plays / (plays + penalties[type][0]) }
    }
    return out
  })
  const league = {}
  for (const type of ['pass', 'run']) league[type] = counted(typed[type].plays, TYPES[type].length).league()
  const zones = { pass: TYPES.pass.map(z => ZONES[z]), run: TYPES.run.map(z => ZONES[z]) }
  return {
    game: { id: game.id, home: game.homeTeam, away: game.awayTeam, start: game.startDate, name: game.notes },
    zones, league, teams,
    plays: { pass: typed.pass.plays.length, run: typed.run.plays.length, leftOut: data.plays.length - before.length },
    penalties,
  }
}

/**
 * The yards in the air that best separate the feed's short passes from its deep ones, and the share of passes with a distance that it holds for.
 * Some rows carry impossible distances, so a smallest or largest value would mislead.
 */
export function depthLine (passing) {
  const rows = passing.filter(r => typeof r.airYards === 'number' && typeof r.passLocation === 'string')
  if (rows.length === 0) return null
  let best = null
  for (let yards = 1; yards <= 40; yards++) {
    let ok = 0
    for (const r of rows) if ((r.airYards >= yards) === r.passLocation.startsWith('deep')) ok++
    if (best === null || ok > best.ok) best = { yards, ok }
  }
  return { yards: best.yards, holds: best.ok / rows.length, counted: rows.length }
}
