#!/usr/bin/env node
// The checks of the one-game comparison (scripts/cfb-actual-lib.mjs), on hand-built rows. Expected scores are written out here from the definition, not computed by the code under test.
// scripts/mutate-cfb-actual.mjs breaks the code on purpose, one defect at a time, and requires this file to go red for each.
//
//   node scripts/check-cfb-actual.mjs        (scripts/mutate-cfb-actual.mjs runs a COPY with --self-test, the form scripts/mutate-copy-check.mjs requires)
import { compareGame, venueEffect, beats, ACTUAL_RULE } from './cfb-actual-lib.mjs'

let n = 0, bad = 0
const check = (name, ok, detail = '') => { n++; if (!ok) { bad++; console.log(`FAIL  ${name}${detail ? `\n      -> ${detail}` : ''}`) } }
const near = (x, y, tol = 1e-12) => Math.abs(x - y) <= tol
const sum = xs => xs.reduce((a, b) => a + b, 0)

const PASS = ['short left', 'short middle', 'short right', 'deep left', 'deep middle', 'deep right']
const RUN = ['left', 'middle', 'right']
const target = { id: 1, venueId: 10, homeTeam: 'B', awayTeam: 'A', startDate: '2026-12-24T19:30:00.000Z', completed: true }
const early = (id, venueId, home, away) => ({ id, venueId, homeTeam: home, awayTeam: away, startDate: `2026-10-0${id}T00:00:00.000Z`, completed: true })
let serial = 0
const rows = (gameId, offense, defense, count, extra) => Array.from({ length: count }, () => ({ gameId, playId: String(serial++), seasonType: 'regular', week: 5, offense, defense, ppa: 0, success: true, isSack: false, isKneel: false, ...extra }))
const pass = (g, o, d, c, z) => rows(g, o, d, c, { passLocation: z })
const run = (g, o, d, c, z, extra = {}) => rows(g, o, d, c, { rushDirection: z, ...extra })

// the earlier games: venue 10 records fewer middle runs than venue 11, for the same two offenses
const earlier = { games: [early(2, 10, 'C', 'D'), early(3, 11, 'D', 'C')], rushing: [...run(2, 'C', 'D', 30, 'middle'), ...run(2, 'C', 'D', 30, 'left'), ...run(2, 'D', 'C', 30, 'middle'), ...run(2, 'D', 'C', 30, 'right'), ...run(3, 'C', 'D', 50, 'middle'), ...run(3, 'C', 'D', 10, 'left'), ...run(3, 'D', 'C', 50, 'middle'), ...run(3, 'D', 'C', 10, 'right')] }
const passing = [...pass(1, 'A', 'B', 12, 'short left'), ...pass(1, 'A', 'B', 3, null), ...pass(1, 'B', 'A', 12, 'deep right'), ...pass(2, 'A', 'D', 40, 'short right')]
const rushing = [...earlier.rushing, ...run(1, 'A', 'B', 12, 'middle'), ...run(1, 'B', 'A', 12, 'left'), ...run(1, 'B', 'A', 1, 'left', { isSack: true }), ...run(1, 'B', 'A', 1, 'left', { isKneel: true }), ...run(1, 'B', 'A', 2, null)]
const input = { passing, rushing, games: [target, ...earlier.games] }

const league = { pass: [0.3, 0.2, 0.3, 0.07, 0.06, 0.07], run: [0.2, 0.6, 0.2] }
const maps = { A: { pass: [0.4, 0.2, 0.2, 0.07, 0.06, 0.07], run: [0.15, 0.7, 0.15] }, B: { pass: [0.3, 0.2, 0.3, 0.07, 0.06, 0.07], run: [0.1, 0.7, 0.2] } }
const frozen = {
  game: { id: 1, home: 'B', away: 'A' },
  zones: { pass: PASS, run: RUN.map(z => `run ${z}`) },
  league,
  teams: ['A', 'B'].map(name => ({ name, home: name === 'B', pass: { share: maps[name].pass }, run: { share: maps[name].run } })),
  penalties: { pass: [100], run: [10, 10] },
}
const got = compareGame(input, frozen)
const A = got.teams[0], B = got.teams[1]

// 1. the plays counted are this game's, with the map's exclusions
check('both teams are compared', got.status === 'COMPARED' && A.name === 'A' && B.name === 'B')
check("another game's plays are not counted", A.pass.n === 12 && A.pass.counts.join() === '12,0,0,0,0,0', A.pass.counts.join())
check('a pass with no zone is counted apart', A.pass.noZone === 3)
check('sacks and kneels are not runs, and a run with no direction is counted apart', B.run.n === 12 && B.run.noZone === 2 && B.run.counts.join() === '12,0,0', `${B.run.n} ${B.run.noZone} ${B.run.counts}`)
check('the shares are the counts over the plays', A.run.share.join() === '0,1,0' && B.pass.share.join() === '0,0,0,0,0,1')

// 2. the score, from its definition: every play in zone k gives sum(m^2) - sum(a^2) - 2 (m_k - a_k)
const want = (m, a, k) => sum(m.map(x => x * x)) - sum(a.map(x => x * x)) - 2 * (m[k] - a[k])
check('the pass score is the mean difference of the two squared errors', near(A.pass.diff, want(maps.A.pass, league.pass, 0)), `${A.pass.diff}`)
check('the run score is the mean difference of the two squared errors', near(A.run.diff, want(maps.A.run, league.run, 1)), `${A.run.diff}`)
check('a game on the zones the map favours is closer to the map', A.pass.closer === 'map' && A.pass.diff < 0 && A.run.closer === 'map')
check('a game on the zones the map plays down is closer to the average', B.run.closer === 'average' && B.run.diff > 0, `${B.run.diff}`)
check('the map and the average shown are the ones scored', A.run.map === maps.A.run && A.run.average === league.run)

// 3. what is not compared
const notYet = compareGame({ ...input, games: [{ ...target, completed: false }, ...earlier.games] }, frozen)
check('a game not completed is not compared', notYet.status === 'NOT-COMPLETED' && notYet.teams.length === 0)
const few = compareGame({ ...input, passing: passing.filter((r, i) => !(r.gameId === 1 && r.offense === 'A' && i < 3)) }, frozen)
check('under the minimum a team gets counts and no score', ACTUAL_RULE.minPlays === 10 && few.status === 'TOO-FEW' && few.teams[0].pass.n === 9 && few.teams[0].pass.diff === undefined && few.teams[0].run.diff !== undefined)
const refuses = f => { try { compareGame(input, f); return false } catch { return true } }
check('a game that is not the two teams of the map is refused', refuses({ ...frozen, game: { id: 1, home: 'A', away: 'B' } }))
check('a game the games file does not have is refused', refuses({ ...frozen, game: { id: 77, home: 'B', away: 'A' } }))
check('a map with its zones in another order is refused', refuses({ ...frozen, zones: { pass: [...PASS].reverse(), run: frozen.zones.run } }))

// 4. the stadium's recording effect, fitted on earlier games only
const effect = venueEffect(input, target, [10, 10])
check('a stadium that records fewer middle runs has a negative middle effect', effect !== null && effect.effect[1] < -0.05 && effect.plays === 120, JSON.stringify(effect))
check('the effects add to nothing', near(sum(effect.effect), 0, 1e-6))
const without = venueEffect({ ...input, rushing: earlier.rushing }, target, [10, 10])
check("the game's own runs are not in the fit", without.effect.every((x, k) => near(x, effect.effect[k], 1e-12)))
check('a stadium with no earlier play has no effect to add', venueEffect(input, { ...target, venueId: 99 }, [10, 10]) === null)
const moved = A.run.venue
check('the second score adds the effect to the map and to the average', moved !== undefined && moved.map.every((x, k) => near(x, maps.A.run[k] + effect.effect[k])) && moved.average.every((x, k) => near(x, league.run[k] + effect.effect[k])) && near(moved.diff, want(moved.map, moved.average, 1)))
check('passes get no second score', A.pass.venue === undefined)

// 5. what one game can show
const far = [0.1, 0.8, 0.1], avg = [0.4, 0.2, 0.4]
check('a map far from the average is nearly always closer when it is right, and hardly ever when the average is', beats(far, far, avg, 40) > 0.99 && beats(avg, far, avg, 40) < 0.01)
check('a map that is the average is never closer', beats(avg, avg, avg, 20) === 0)
check('each score carries both chances', A.pass.ifMapRight === beats(maps.A.pass, maps.A.pass, league.pass, 12) && A.pass.ifAverageRight === beats(league.pass, maps.A.pass, league.pass, 12) && A.pass.ifMapRight > A.pass.ifAverageRight)

console.log(`cfb-actual: ${n - bad}/${n} checks held`)
process.exitCode = bad === 0 ? 0 : 1
