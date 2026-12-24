#!/usr/bin/env node
// Compares each game with the map frozen before it (scripts/cfb-actual-lib.mjs), on a runner. It reads files and holds no key.
//
//   node scripts/cfb-actual-run.mjs --data <dir> --lab-sha <sha>   <dir> as for cfb-share-run.mjs, with team names in games.json
//   node scripts/cfb-actual-run.mjs --self-test                    the same path on synthetic data
//
// Only a game's counts by zone for each offense are printed; no play row or player leaves the runner.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { compareGame } from './cfb-actual-lib.mjs'
import { teamMap } from './cfb-map-lib.mjs'
import { season } from './cfb-share-synthetic.mjs'

const MAPS = ['cfb-map-2026-12-24-wyoming-tulane.json', 'cfb-map-2026-12-24-san-diego-state-unlv.json']
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] }
const SELF = process.argv.includes('--self-test')
const dir = arg('--data')
if (!SELF && !dir) { console.log('usage: --data <dir> --lab-sha <sha>, or --self-test'); process.exit(2) }
const sha = text => createHash('sha256').update(text).digest('hex')

let input, maps
if (SELF) {
  const made = season({ seed: 11, tendency: 0.45 })
  const target = { id: 999999, venueId: 100, homeTeam: 'Team 0', awayTeam: 'Team 1', completed: false, startDate: '2026-12-24T19:30:00.000Z', notes: 'Synthetic Bowl' }
  const earlier = made.games.map(g => ({ ...g, startDate: '2026-10-01T00:00:00.000Z' }))
  const before = { passing: made.passing, rushing: made.rushing, games: [...earlier, target] }
  const map = teamMap(before, ['Team 0', 'Team 1'], { pass: [30], run: [30, 30] })
  const played = rows => [...rows, ...rows.filter(r => r.offense === 'Team 0' || r.offense === 'Team 1').slice(0, 120).map(r => ({ ...r, gameId: target.id, playId: `t${r.playId}` }))]
  input = { passing: played(made.passing), rushing: played(made.rushing), games: [...earlier, { ...target, completed: true }] }
  maps = [{ name: 'synthetic', text: JSON.stringify(map) }]
} else {
  const read = name => JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'))
  input = { passing: read('passing'), rushing: read('rushing'), games: read('games') }
  maps = MAPS.map(name => ({ name, text: readFileSync(new URL(`../outbox/${name}`, import.meta.url), 'utf8') }))
}

const pct = v => (v === null ? 'n/a' : (100 * v).toFixed(1))
const results = []
for (const { name, text } of maps) {
  const frozen = JSON.parse(text)
  const result = compareGame(input, frozen)
  results.push({ mapFile: name, mapSha256: sha(text), ...result })
  console.log(`GAME ${result.game.away} at ${result.game.home} status=${result.status} map-sha256=${sha(text)}`)
  for (const team of result.teams) {
    for (const type of ['pass', 'run']) {
      const p = team[type]
      const zones = v => v.map((x, k) => `${frozen.zones[type][k].replace(' ', '-')}=${pct(x)}`).join(' ')
      console.log(`ACTUAL ${team.name} ${type} plays=${p.n} no-zone=${p.noZone} counts=${p.counts.join('/')} ${zones(p.share)}`)
      console.log(`  MAP ${zones(p.map)}`)
      console.log(`  AVERAGE ${zones(p.average)}`)
      if (p.diff === undefined) continue
      console.log(`  SCORE map-minus-average=${p.diff.toFixed(4)} closer=${p.closer} if-map-right=${pct(p.ifMapRight)}% if-average-right=${pct(p.ifAverageRight)}%`)
      if (p.venue) console.log(`  SCORE-AT-THIS-STADIUM map-minus-average=${p.venue.diff.toFixed(4)} closer=${p.venue.closer} stadium-plays=${p.venue.plays} effect=${p.venue.effect.map(x => pct(x)).join('/')}`)
    }
  }
}
const out = JSON.stringify({ meta: { labSha: arg('--lab-sha'), ranAt: new Date().toISOString(), synthetic: SELF }, results }, null, 1)
console.log(`ACTUAL-SHA256 ${sha(out)}`)
const b64 = Buffer.from(out).toString('base64')
for (let i = 0; i < b64.length; i += 400) console.log(`ACTUAL-B64 ${b64.slice(i, i + 400)}`)
