#!/usr/bin/env node
// The checks of the college zone map (scripts/cfb-map-lib.mjs and scripts/cfb-map-page.mjs), on synthetic data only.
// scripts/mutate-cfb-map.mjs breaks both on purpose, one defect at a time, and requires this file to go red for each.
//
//   node scripts/check-cfb-map.mjs        (scripts/mutate-cfb-map.mjs runs a COPY with --self-test, the form scripts/mutate-copy-check.mjs requires)
import { teamMap, findGame, depthLine } from './cfb-map-lib.mjs'
import { page, FULL_AT } from './cfb-map-page.mjs'
import { season } from './cfb-share-synthetic.mjs'

let n = 0, bad = 0
const check = (name, ok, detail = '') => { n++; if (!ok) { bad++; console.log(`FAIL  ${name}${detail ? `\n      -> ${detail}` : ''}`) } }
const near = (x, y, tol) => Math.abs(x - y) <= tol
const sum = xs => xs.reduce((a, b) => a + b, 0)

const PASS = ['short left', 'short middle', 'short right', 'deep left', 'deep middle', 'deep right']
const target = { id: 999999, venueId: 100, homeTeam: 'Team 0', awayTeam: 'Team 1', completed: false, startDate: '2026-12-24T19:30:00.000Z', notes: 'Synthetic Bowl' }
const withGame = made => ({ passing: made.passing, rushing: made.rushing, games: [...made.games, target] })
const names = ['Team 0', 'Team 1']

// 1. the game asked for, and nothing else
check('the game not yet completed between the two teams is found', findGame([target], names).id === 999999 && findGame([target], ['Team 1', 'Team 0']).id === 999999)
const refuses = (games, pair) => { try { findGame(games, pair); return false } catch { return true } }
check('a completed game is refused', refuses([{ ...target, completed: true }], names))
check('two candidates are refused', refuses([target, { ...target, id: 1 }], names))
check('a pairing that does not exist is refused', refuses([target], ['Team 0', 'Team 7']))

// 2. with no penalty a pass share is the counted share; the league is every play pooled
const made = season({ seed: 7, tendency: 0.3, crew: 0.2 })
const loose = teamMap(withGame(made), names, { pass: [1e-6], run: [1e-6, 1e9] })
const own = made.passing.filter(r => r.offense === 'Team 1')
check('a pass share with no penalty is the team counted share', PASS.every((z, i) => near(loose.teams[1].pass.share[i], own.filter(r => r.passLocation === z).length / own.length, 1e-4)), loose.teams[1].pass.share.join())
check('the league share is every pass pooled', PASS.every((z, i) => near(loose.league.pass[i], made.passing.filter(r => r.passLocation === z).length / made.passing.length, 1e-9)), loose.league.pass.join())
check('each team reads its own plays', loose.teams[0].pass.plays === made.passing.filter(r => r.offense === 'Team 0').length && loose.teams[1].pass.plays === own.length && loose.teams[0].home === true && loose.teams[1].home === false)

// 3. shares add to one, and the sample kept is n over n plus the offense penalty
const map = teamMap(withGame(made), names, { pass: [300], run: [100, 100] })
check('shares add to one for both teams and both play types', map.teams.every(t => near(sum(t.pass.share), 1, 1e-6) && near(sum(t.run.share), 1, 1e-6)), JSON.stringify(map.teams.map(t => [sum(t.pass.share), sum(t.run.share)])))
check('the sample kept is plays over plays plus the penalty', near(map.teams[0].pass.kept, map.teams[0].pass.plays / (map.teams[0].pass.plays + 300), 1e-12) && near(map.teams[0].run.kept, map.teams[0].run.plays / (map.teams[0].run.plays + 100), 1e-12))

// 4. plays of the game itself are left out
const own0 = made.passing.filter(r => r.offense === 'Team 0').slice(0, 40)
const leaked = { ...withGame(made), passing: [...made.passing, ...own0.map(r => ({ ...r, gameId: 999999, playId: `x${r.playId}`, passLocation: 'deep middle' }))] }
const after = teamMap(leaked, names, { pass: [300], run: [100, 100] })
check('plays of the target game change nothing and are counted as left out', after.plays.leftOut === 40 && JSON.stringify(after.teams) === JSON.stringify(map.teams), `${after.plays.leftOut}`)

// 5. a stadium crew that labels its own way: the venue-removed run share is closer to the share recorded by a crew with no habit
// (the same seed draws the same schedule and the same uniforms, so only the labels move)
const plain = season({ seed: 31, tendency: 0.25, crew: 0 }), biased = season({ seed: 31, tendency: 0.25, crew: 0.6 })
let fitted = 0, counted = 0, passFitted = 0, passOwnFit = 0
for (let i = 0; i + 1 < 40; i += 2) {
  const pair = [`Team ${i}`, `Team ${i + 1}`]
  const game = { ...target, homeTeam: pair[0], awayTeam: pair[1] }
  const out = teamMap({ passing: biased.passing, rushing: biased.rushing, games: [...biased.games, game] }, pair, { pass: [1e-6], run: [10, 10] })
  pair.forEach((team, t) => {
    const truth = plain.rushing.filter(r => r.offense === team), seen = biased.rushing.filter(r => r.offense === team)
    ;['left', 'middle', 'right'].forEach((z, k) => {
      const want = truth.filter(r => r.rushDirection === z).length / truth.length
      fitted += (out.teams[t].run.share[k] - want) ** 2
      counted += (seen.filter(r => r.rushDirection === z).length / seen.length - want) ** 2
    })
    const threw = biased.passing.filter(r => r.offense === team)
    PASS.forEach((z, k) => { passFitted += (out.teams[t].pass.share[k] - threw.filter(r => r.passLocation === z).length / threw.length) ** 2 })
  })
}
check('the run share with the venue removed is closer to the truth than the counted share', fitted < 0.6 * counted, `${fitted} vs ${counted}`)
check('the pass share is the offense alone: with no penalty it stays the counted share even where crews differ', passFitted < 1e-6, `${passFitted}`)

// 6. the page
const shown = { ...map, depth: null, teams: map.teams.map((t, i) => ({ ...t, name: i === 0 ? 'Texas A&M <x>' : t.name })) }
const html = page(shown)
check('a team name is escaped', html.includes('Texas A&amp;M &lt;x&gt;') && !html.includes('<x>'))
check('the page credits the data and says it is offense only', html.includes('Data provided by CollegeFootballData.com.') && html.includes('Offense only'))
check('no value is missing', !/NaN|undefined|Infinity/.test(html))
// the zone furthest from the average, so a sign taken the wrong way cannot hide in a rounded zero
const at = map.teams[1].pass.share.reduce((best, v, i, all) => (Math.abs(v - map.league.pass[i]) > Math.abs(all[best] - map.league.pass[best]) ? i : best), 0)
const share = 100 * map.teams[1].pass.share[at], avg = 100 * map.league.pass[at], diff = share - avg
check('that zone is away from the average', Math.abs(diff) > 0.5, `${diff}`)
const want = `Team 1, ${PASS[at]} passes: ${share.toFixed(1)}% of its passes. College average ${avg.toFixed(1)}%. ${diff > 0.05 ? `+${diff.toFixed(1)}` : diff < -0.05 ? `−${Math.abs(diff).toFixed(1)}` : '0.0'} points.`
check('a cell states its share, the average and the signed difference', html.includes(want), want)
check('every zone of both teams is drawn once', (html.match(/class="cell (less|more)"/g) ?? []).length === 18)
const flat = { ...shown, teams: shown.teams.map(t => ({ ...t, pass: { ...t.pass, share: map.league.pass }, run: { ...t.run, share: map.league.run } })) }
check('a team at the average has no colour and no standout', !/--s:[1-9]/.test(page(flat)) && page(flat).includes('Within a point of the college average everywhere.'))
const far = { ...shown, teams: shown.teams.map(t => ({ ...t, pass: { ...t.pass, share: [1, 0, 0, 0, 0, 0] } })) }
check('colour stops at full strength', FULL_AT === 8 && page(far).includes('--s:100%') && !/--s:1[0-9]{3}%|--s:[2-9][0-9]{2}%/.test(page(far)))
const threw = (airYards, depth) => ({ airYards, passLocation: `${depth} left` })
const thrown = [...Array.from({ length: 800 }, (_, i) => threw(i % 20, 'short')), ...Array.from({ length: 200 }, (_, i) => threw(20 + (i % 15), 'deep')), threw(-75, 'deep'), threw(27, 'short'), { airYards: null, passLocation: 'short left' }]
const line = depthLine(thrown)
check('the short and deep line is the best separator, not an extreme', line.yards === 20 && line.counted === 1002 && near(line.holds, 1000 / 1002, 1e-12), JSON.stringify(line))
check('no recorded distance means no line', depthLine([{ passLocation: 'deep left' }]) === null)
check('a line that holds is stated, and one that does not is not', page({ ...shown, depth: line }).includes('deep from 20 yards in the air (true of 99.8%') && page({ ...shown, depth: { yards: 20, holds: 0.9 } }).includes('where it draws the line is not stated') && html.includes('where it draws the line is not stated'))

console.log(`cfb-map: ${n - bad}/${n} checks held`)
process.exitCode = bad === 0 ? 0 : 1
