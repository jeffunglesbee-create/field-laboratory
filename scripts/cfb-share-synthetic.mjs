// Synthetic college seasons for the checks of scripts/cfb-share-lib.mjs and the runner's self-test. Vendor-shaped rows, invented teams, known truth.
import { rngOf } from './cfb-zone-synthetic.mjs'

const PASS = ['short left', 'short middle', 'short right', 'deep left', 'deep middle', 'deep right']
const RUN = ['left', 'middle', 'right']
const BASE = { pass: [0.28, 0.2, 0.3, 0.08, 0.06, 0.08], run: [0.2, 0.6, 0.2] }

const normal = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())
const draw = (rng, weights) => {
  let left = rng() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < weights.length; i++) { left -= weights[i]; if (left < 0) return i }
  return weights.length - 1
}

/**
 * `tendency`, `defense` and `crew` are the standard deviations of the log weight an offense, a defense and a stadium's stat crew put on each zone.
 * The first team of a game is the home team and the game is at its venue.
 */
export function season ({ seed = 1, teams = 40, weeks = 14, plays = 60, tendency = 0, defense = 0, crew = 0 } = {}) {
  const rng = rngOf(seed)
  const names = Array.from({ length: teams }, (_, i) => `Team ${i}`)
  const tilt = sd => names.map(() => ({ pass: PASS.map(() => normal(rng) * sd), run: RUN.map(() => normal(rng) * sd) }))
  const off = tilt(tendency), def = tilt(defense), field = tilt(crew)
  const passing = [], rushing = [], games = []
  let play = 0
  for (let week = 1; week <= weeks; week++) {
    const order = names.map((_, i) => i).sort(() => rng() - 0.5)
    for (let g = 0; g + 1 < teams; g += 2) {
      const home = order[g], away = order[g + 1]
      const gameId = week * 1000 + g
      games.push({ id: gameId, venueId: 100 + home })
      for (const [o, d] of [[home, away], [away, home]]) {
        for (let n = 0; n < plays; n++) {
          const type = rng() < 0.55 ? 'pass' : 'run'
          const z = draw(rng, BASE[type].map((w, k) => w * Math.exp(off[o][type][k] + def[d][type][k] + field[home][type][k])))
          const row = { gameId, playId: String(play++), seasonType: 'regular', week, offense: names[o], defense: names[d], ppa: 0, success: true, isSack: false, isKneel: false }
          if (type === 'pass') passing.push({ ...row, passLocation: PASS[z] })
          else rushing.push({ ...row, rushDirection: RUN[z] })
        }
      }
    }
  }
  const seasonFile = (rows, side, count, zones, key) => names.map(team => ({
    team,
    offense: { [side]: Object.fromEntries(zones.map(zone => [zone, { [count]: rows.filter(r => r.offense === team && r[key] === zone).length }])) },
  }))
  return {
    passing, rushing, games,
    passingSeason: seasonFile(passing, 'locations', 'attempts', PASS, 'passLocation'),
    rushingSeason: seasonFile(rushing, 'directions', 'carries', RUN, 'rushDirection'),
  }
}
