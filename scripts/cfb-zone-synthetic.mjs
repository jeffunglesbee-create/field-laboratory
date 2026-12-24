// Synthetic college seasons for the checks of scripts/cfb-zone-lib.mjs and the runner's self-test. Vendor-shaped rows, invented teams, known truth.

export function rngOf (seed) {
  let a = seed >>> 0
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const normal = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng())

const PASS = ['short left', 'short middle', 'short right', 'deep left', 'deep middle', 'deep right']
const RUN = ['left', 'middle', 'right']

/**
 * `spread` is the standard deviation of a team's true effect. With `confound`, a team's opponents in the first eight weeks are chosen by strength:
 * strong offenses meet weak defenses early, so their early numbers flatter them. Later weeks are random.
 */
export function season ({ seed = 1, teams = 32, weeks = 14, plays = 50, spread = 0.3, noise = 0.6, confound = false } = {}) {
  const rng = rngOf(seed)
  const names = Array.from({ length: teams }, (_, i) => `Team ${i}`)
  const off = names.map(() => normal(rng) * spread)
  const def = names.map(() => normal(rng) * spread)
  const zoneOff = names.map(() => Array.from({ length: 9 }, () => normal(rng) * spread / 2))
  const zoneDef = names.map(() => Array.from({ length: 9 }, () => normal(rng) * spread / 2))
  const passing = [], rushing = []
  let play = 0
  for (let week = 1; week <= weeks; week++) {
    const order = names.map((_, i) => i).sort(() => rng() - 0.5)
    let pairs = []
    if (confound && week <= 8) {
      // strong offenses (high effect) against weak defenses (high effect means the defense allows more)
      const attack = names.map((_, i) => i).sort((x, y) => off[y] - off[x])
      const resist = names.map((_, i) => i).sort((x, y) => def[y] - def[x])
      pairs = attack.map((o, rank) => [o, resist[(rank + Math.floor(rng() * 3)) % teams]])
    } else {
      for (let i = 0; i + 1 < teams; i += 2) pairs.push([order[i], order[i + 1]], [order[i + 1], order[i]])
    }
    let game = 0
    for (const [o, d] of pairs) {
      const gameId = week * 1000 + game++
      if (o === d) continue
      for (let k = 0; k < plays; k++) {
        const z = Math.floor(rng() * 9)
        const mean = 0.05 * (z % 3) + off[o] + def[d] + zoneOff[o][z] + zoneDef[d][z]
        const row = {
          gameId, playId: String(play++), seasonType: 'regular', week, offense: names[o], defense: names[d],
          ppa: mean + normal(rng) * noise, success: rng() < 1 / (1 + Math.exp(-2 * mean)), isSack: false, isKneel: false,
        }
        if (z < 6) passing.push({ ...row, passLocation: PASS[z] })
        else rushing.push({ ...row, rushDirection: RUN[z - 6] })
      }
    }
  }
  const seasonFile = (rows, side, field, zones, key) => names.map(team => ({
    team,
    offense: { [side]: Object.fromEntries(zones.map(zone => [zone, { [field]: rows.filter(r => r.offense === team && r[key] === zone).length }])) },
  }))
  return {
    passing, rushing,
    passingSeason: seasonFile(passing, 'locations', 'attempts', PASS, 'passLocation'),
    rushingSeason: seasonFile(rushing, 'directions', 'carries', RUN, 'rushDirection'),
    truth: { off, def, zoneOff, zoneDef },
  }
}
