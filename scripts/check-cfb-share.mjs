#!/usr/bin/env node
// The checks of scripts/cfb-share-lib.mjs (docs/CC-CMD-2026-12-24-cfb-zone-shares.md). SYNTHETIC DATA ONLY, so no real share exists before the pre-registered run.
// scripts/mutate-cfb-share.mjs breaks the model on purpose, one defect at a time, and requires this file to go red for each.
//
//   node scripts/check-cfb-share.mjs        (scripts/mutate-cfb-share.mjs runs a COPY of it and of the model with --self-test, the form scripts/mutate-copy-check.mjs requires)
import * as M from './cfb-share-lib.mjs'
import { normalise } from './cfb-zone-lib.mjs'
import { season } from './cfb-share-synthetic.mjs'

let n = 0, bad = 0
const check = (name, ok, detail = '') => { n++; if (!ok) { bad++; console.log(`FAIL  ${name}${detail ? `\n      -> ${detail}` : ''}`) } }
const near = (x, y, tol) => Math.abs(x - y) <= tol

// Small grid and short weeks: the checks test behaviour, not the real run's tuning.
const SMALL = { ...M.SHARE_RULE, lambda: [10, 100, 1000], draws: 500, minTestPlays: 1000 }

const data = season({ seed: 7, tendency: 0.3, defense: 0.2, crew: 0.2 })
const built = normalise(data.passing, data.rushing)
const venueByGame = new Map(data.games.map(g => [g.id, g.venueId]))
const typed = M.ofType(built.plays, 'pass', venueByGame)
const K = 6
const sizes = { o: built.teams, d: built.teams, v: typed.venues }

// 1. plays of one type carry their class and venue
check('a pass play has a class of six and a run play of three', typed.plays.every(p => p.k >= 0 && p.k < 6) && M.ofType(built.plays, 'run', venueByGame).plays.every(p => p.k < 3))
check('a play whose game has no venue is counted and left out', M.ofType(built.plays, 'pass', new Map()).noVenue === typed.plays.length && M.ofType(built.plays, 'pass', new Map()).plays.length === 0)

// 2. the counted shares, by hand
const hand = [{ o: 0, k: 0 }, { o: 0, k: 0 }, { o: 0, k: 1 }, { o: 1, k: 2 }]
const c = M.counted(hand, 3)
check('league and raw shares read as hand-computed', c.league()[0] === 0.5 && c.raw({ o: 0 })[0] === 2 / 3 && c.raw({ o: 1 })[2] === 1 && c.raw({ o: 9 })[0] === 0.5, JSON.stringify([c.league(), c.raw({ o: 0 })]))
check('squared error of a certain right answer is zero and of a certain wrong one is two', M.brier([1, 0, 0], 0) === 0 && M.brier([1, 0, 0], 1) === 2)

// 3. with almost no penalty the offense-only fit is the raw share, and the fitted shares of every method add to one
const week = M.weekOf(typed.plays, 9, K)
const loose = M.model(week, 'own', [1e-6], sizes, K)
const probe = week.evaluate.slice(0, 100)
const gap = Math.max(...probe.map(p => Math.max(...loose.predict(p).map((x, k) => Math.abs(x - week.counted.raw(p)[k])))))
check('the offense-only fit with no penalty is the raw share', gap < 1e-4, String(gap))
for (const [name, lambdas] of [['own', [30]], ['venue', [30]], ['ownVenue', [30, 100]], ['full', [30, 100, 100]]]) {
  const m = M.model(week, name, lambdas, sizes, K)
  check(`${name} converges and its shares add to one`, m.converged && probe.every(p => near(m.predict(p).reduce((a, b) => a + b, 0), 1, 1e-6)))
}

// 4. the solver meets its own first-order conditions, computed from the plays and not from its cells
const lambdas = [30, 100, 300]
const full = M.model(week, 'full', lambdas, sizes, K)
const grads = ['o', 'd', 'v'].map(f => Array.from({ length: K }, () => new Float64Array(sizes[f])))
const intercept = new Float64Array(K)
for (const p of week.train) {
  const s = full.predict(p)
  for (let k = 0; k < K; k++) {
    const r = (p.k === k ? 1 : 0) - s[k]
    intercept[k] += r
    ;['o', 'd', 'v'].forEach((f, j) => { grads[j][k][p[f]] += r })
  }
}
const worst = j => Math.max(...grads[j].map((g, k) => Math.max(...Array.from(g, (x, l) => Math.abs(x - lambdas[j] * full.effects[j][k][l])))))
check('offense, defense and venue effects solve the penalised equations', worst(0) < 1e-3 && worst(1) < 1e-3 && worst(2) < 1e-3, `${worst(0)} ${worst(1)} ${worst(2)}`)
check('the intercept leaves no average residual', Math.max(...Array.from(intercept, Math.abs)) < 1e-3, Array.from(intercept).join())

// 5. no look ahead, and tuning never reads a test week
const altered = typed.plays.map(p => (p.order >= 9 ? { ...p, k: (p.k + 1) % K } : p))
const clean = M.model(M.weekOf(typed.plays, 9, K), 'own', [100], sizes, K)
const dirty = M.model(M.weekOf(altered, 9, K), 'own', [100], sizes, K)
check('predicting a week uses earlier weeks only', probe.every(p => clean.predict(p).every((x, k) => near(x, dirty.predict(p)[k], 1e-12))))
const first = M.evaluate(typed, built.teams, 'pass', SMALL)
const second = M.evaluate({ ...typed, plays: altered }, built.teams, 'pass', SMALL)
check('changing test-week zones changes no tuned penalty', JSON.stringify(first.chosen) === JSON.stringify(second.chosen), `${JSON.stringify(first.chosen)} vs ${JSON.stringify(second.chosen)}`)
check('tuning weeks and test weeks are the rule', first.tuneWeeks.join() === '5,6,7,8' && first.testWeeks[0] === 9, `${first.tuneWeeks} | ${first.testWeeks}`)

// 6. planted team tendencies are found, survive the crew control, and repeat from one half to the other
const real = M.run(season({ seed: 11, tendency: 0.45 }), SMALL)
check('planted tendencies: both play types hold up', real.pass.decision.verdict !== 'PAST-ONLY' && real.run.decision.verdict !== 'PAST-ONLY', JSON.stringify([real.pass.decision, real.run.decision]))
check('planted tendencies: shares repeat from the first half to the second', real.pass.halves.offense.r.every(r => r > 0.6), real.pass.halves.offense.r.join())
check('planted tendencies: every integrity check holds', Object.values(real.integrity).every(Boolean), JSON.stringify(real.integrity))
check('no planted defense: the defense is not said to add', real.pass.decision.defenseAdds === false && real.run.decision.defenseAdds === false, JSON.stringify([real.pass.comparisons.fullVsOwnVenue, real.run.comparisons.fullVsOwnVenue]))

// 7. a planted defense effect is found
const guarded = M.run(season({ seed: 13, defense: 0.45 }), SMALL)
check('planted defense: the defense is said to add', guarded.pass.decision.defenseAdds === true && guarded.run.decision.defenseAdds === true, JSON.stringify([guarded.pass.comparisons.fullVsOwnVenue, guarded.run.comparisons.fullVsOwnVenue]))

// 8. a stadium crew that labels its own way, and no team tendency at all: it looks like a tendency until the venue is held
const crewed = M.run(season({ seed: 17, crew: 0.6 }), SMALL)
check('planted crew: the offense share seems to beat the league', crewed.pass.decision.tendencyHoldsUp === true, JSON.stringify(crewed.pass.comparisons.ownVsLeague))
check('planted crew: the control exposes it and the verdict is past only', crewed.pass.decision.survivesCrewControl === false && crewed.pass.decision.verdict === 'PAST-ONLY' && crewed.pass.decision.crewEffect === true, JSON.stringify([crewed.pass.decision, crewed.pass.comparisons.ownVenueVsVenue]))

// 9. nothing planted: nothing is found
const flat = M.run(season({ seed: 19 }), SMALL)
check('no tendencies: past only for passes and runs', flat.pass.decision.verdict === 'PAST-ONLY' && flat.run.decision.verdict === 'PAST-ONLY', JSON.stringify([flat.pass.decision, flat.run.decision]))
check('no tendencies: shares do not repeat', flat.pass.halves.offense.r.every(r => Math.abs(r) < 0.45), flat.pass.halves.offense.r.join())

// 10. missing venues void the run
const lost = season({ seed: 5 })
const blind = M.run({ ...lost, games: lost.games.filter((g, i) => i % 2 === 0) }, { ...SMALL, lambda: [100], minTestPlays: 10 })
check('games with no venue fail integrity', blind.integrity.venueKnown === false, JSON.stringify(blind.integrity))

// 11. the decision table
const yes = { mean: -1, lo: -2, hi: -0.5 }, no = { mean: -0.1, lo: -1, hi: 0.5 }
const table = (ownVsLeague, ownVenueVsVenue, ownVsRaw, rawVsLeague) => M.decide({ ownVsLeague, ownVenueVsVenue, ownVsRaw, rawVsLeague, venueVsLeague: no, fullVsOwnVenue: no }).verdict
check('no tendency is past only', table(no, yes, yes, yes) === 'PAST-ONLY')
check('a tendency the venue explains is past only', table(yes, no, yes, yes) === 'PAST-ONLY')
check('shrunk beating raw shows shrunk', table(yes, yes, yes, yes) === 'SHOW-SHRUNK')
check('raw beating the league and not beaten shows raw', table(yes, yes, no, yes) === 'SHOW-RAW')
check('raw not beating the league shows shrunk', table(yes, yes, no, no) === 'SHOW-SHRUNK')
check('defense and crew flags follow their own comparisons', M.decide({ ownVsLeague: no, ownVenueVsVenue: no, ownVsRaw: no, rawVsLeague: no, venueVsLeague: yes, fullVsOwnVenue: no }).crewEffect === true && M.decide({ ownVsLeague: no, ownVenueVsVenue: no, ownVsRaw: no, rawVsLeague: no, venueVsLeague: no, fullVsOwnVenue: yes }).defenseAdds === true)

console.log(`cfb-share: ${n - bad}/${n} checks held`)
process.exitCode = bad === 0 ? 0 : 1
