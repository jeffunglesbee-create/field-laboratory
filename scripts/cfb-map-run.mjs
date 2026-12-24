#!/usr/bin/env node
// Computes the zone map's numbers for one game on a runner (scripts/cfb-map-lib.mjs). It reads files and holds no key.
//
//   TEAMS="Wyoming,Tulane" node scripts/cfb-map-run.mjs --data <dir> --lab-sha <sha>   <dir> as for cfb-share-run.mjs, with team names in games.json
//   node scripts/cfb-map-run.mjs --self-test                                           the same path on synthetic data
//
// Only the two teams' shares, the league's, and counts are printed; no play row or player leaves the runner.
// The map file is printed as base64 with its sha256, so a committed copy can be checked against the run's log.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { teamMap, depthLine } from './cfb-map-lib.mjs'
import { season } from './cfb-share-synthetic.mjs'

const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] }
const SELF = process.argv.includes('--self-test')
const dir = arg('--data')
if (!SELF && !dir) { console.log('usage: TEAMS="A,B" --data <dir> --lab-sha <sha>, or --self-test'); process.exit(2) }

// the penalties the share test tuned, from its committed result
const tested = JSON.parse(readFileSync(new URL('../outbox/cfb-share-result-2026-12-24.json', import.meta.url), 'utf8'))
const penalties = { pass: tested.pass.chosen.own, run: tested.run.chosen.ownVenue }

let input, names
if (SELF) {
  const made = season({ seed: 11, tendency: 0.45 })
  const games = [...made.games, { id: 999999, venueId: 100, homeTeam: 'Team 0', awayTeam: 'Team 1', completed: false, startDate: '2026-01-01T00:00:00.000Z', notes: 'Synthetic Bowl' }]
  input = { passing: made.passing, rushing: made.rushing, games }
  names = ['Team 0', 'Team 1']
} else {
  const read = name => JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8'))
  input = { passing: read('passing'), rushing: read('rushing'), games: read('games') }
  names = typeof process.env.TEAMS === 'string' ? process.env.TEAMS.split(',').map(s => s.trim()).filter(Boolean) : []
}
if (names.length !== 2) { console.log('FAIL TEAMS must name two teams, separated by a comma'); process.exit(2) }

// what the legend may say about short and deep is read from the rows
const depth = depthLine(input.passing)
console.log(`DEPTH ${JSON.stringify(depth)}`)

const map = teamMap(input, names, penalties)
const meta = { labSha: arg('--lab-sha'), ranAt: new Date().toISOString(), synthetic: SELF }
const out = JSON.stringify({ meta, depth, ...map }, null, 1)
console.log(`GAME ${map.game.away} at ${map.game.home} start=${map.game.start} name=${map.game.name}`)
console.log(`DATA pass-plays=${map.plays.pass} run-plays=${map.plays.run} left-out-of-this-game=${map.plays.leftOut}`)
const pct = v => (100 * v).toFixed(1)
for (const type of ['pass', 'run']) {
  console.log(`LEAGUE ${type} ${map.league[type].map((v, i) => `${map.zones[type][i].replace(' ', '-')}=${pct(v)}`).join(' ')}`)
  for (const t of map.teams) console.log(`TEAM ${t.name} ${type} plays=${t[type].plays} ${t[type].share.map((v, i) => `${map.zones[type][i].replace(' ', '-')}=${pct(v)}`).join(' ')}`)
}
// a look at the headline numbers, in the log only: each team's counted run directions at home and away from its own stadium's stat crew
if (!SELF) {
  const host = new Map(input.games.map(g => [g.id, g.homeTeam]))
  for (const name of names) {
    const runs = input.rushing.filter(r => r.offense === name && r.isSack !== true && r.isKneel !== true && typeof r.rushDirection === 'string')
    for (const [where, rows] of [['home', runs.filter(r => host.get(r.gameId) === name)], ['away', runs.filter(r => host.get(r.gameId) !== name)]]) {
      console.log(`COUNTED ${name} ${where} runs=${rows.length} ${['left', 'middle', 'right'].map(z => `${z}=${pct(rows.filter(r => r.rushDirection === z).length / rows.length)}`).join(' ')}`)
    }
  }
}
console.log(`MAP-SHA256 ${createHash('sha256').update(out).digest('hex')}`)
const b64 = Buffer.from(out).toString('base64')
for (let i = 0; i < b64.length; i += 400) console.log(`MAP-B64 ${b64.slice(i, i + 400)}`)
