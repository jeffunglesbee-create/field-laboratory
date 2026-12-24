#!/usr/bin/env node
// The checks of scripts/cfb-zone-lib.mjs (docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md). SYNTHETIC DATA ONLY, so no real number exists before the pre-registered run.
// scripts/mutate-cfb-zone.mjs breaks the model on purpose, one defect at a time, and requires this file to go red for each.
//
//   node scripts/check-cfb-zone.mjs        (CFB_ZONE_LIB=<path> checks a COPY of the model; the mutation harness uses it)
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { season } from './cfb-zone-synthetic.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FILE = process.env.CFB_ZONE_LIB ? process.env.CFB_ZONE_LIB : path.join(HERE, 'cfb-zone-lib.mjs')
const M = await import(pathToFileURL(FILE).href)

let n = 0, bad = 0
const check = (name, ok, detail = '') => { n++; if (!ok) { bad++; console.log(`FAIL  ${name}${detail ? `\n      -> ${detail}` : ''}`) } }
const near = (x, y, tol) => Math.abs(x - y) <= tol

// Small grid and short weeks: the checks test behaviour, not the real run's tuning.
const SMALL = { ...M.RULE, lambdaType: [10, 100, 1000], lambdaZone: [10, 100, 1000], draws: 500, minTestPlays: 1000 }

// 1. rows to plays
const row = (playId, extra) => ({ gameId: 1, playId, seasonType: 'regular', week: 3, offense: 'A', defense: 'B', ppa: 1, success: true, ...extra })
const got = M.normalise(
  [row('1', { passLocation: 'short left' }), row('2', { passLocation: null }), row('1', { passLocation: 'short left' }), row('3', { passLocation: 'deep right', seasonType: 'postseason', week: 1 })],
  [row('4', { rushDirection: 'middle' }), row('5', { rushDirection: 'left', isSack: true }), row('6', { rushDirection: 'left', isKneel: true })])
check('a row with no zone, a repeated play, a sack and a kneel are left out', got.plays.length === 3 && got.dropped.noZone === 1 && got.dropped.duplicate === 1 && got.dropped.sackOrKneel === 2, JSON.stringify(got.dropped))
check('the share of attempts with a zone is per kind, sacks and repeats aside', got.zonedShare.passing === 2 / 3 && got.zonedShare.rushing === 1, JSON.stringify(got.zonedShare))
check('a bowl week sorts after every regular week', got.plays[1].order === 101 && got.plays[0].order === 3, got.plays.map(p => p.order).join())
check('zones are placed', got.plays.map(p => M.ZONES[p.z]).join() === 'short left,deep right,run middle', got.plays.map(p => M.ZONES[p.z]).join())

// 2. the raw numbers, by hand. Teams A=0 attacks B=1; C=2 attacks D=3. Zone 0.
const hand = [
  { o: 0, d: 1, z: 0, epa: 1 }, { o: 0, d: 1, z: 0, epa: 3 },          // A averages 2 there; B allows 2
  { o: 2, d: 3, z: 0, epa: -1 }, { o: 2, d: 3, z: 0, epa: -3 },        // C averages -2; D allows -2; league 0
]
const raw = M.rawTables(hand, 'epa', 4)
const q = { o: 0, d: 3, z: 0 }
check('raw offense, defense, mean and additive read as hand-computed', raw.off(q) === 2 && raw.def(q) === -2 && raw.mean(q) === 0 && raw.additive(q) === 0 && raw.league(q) === 0)
check('raw additive is offense plus defense minus league', raw.additive({ o: 0, d: 1, z: 0 }) === 4, String(raw.additive({ o: 0, d: 1, z: 0 })))

// 3. the solver meets its own first-order conditions, computed from the plays and not from its cells
const data = season({ seed: 5 })
const { plays, teams } = M.normalise(data.passing, data.rushing)
const train = plays.filter(p => p.order < 9)
const l1 = 30, l2 = 100
const model = M.fit(M.cellsOf(train, 'epa', teams), { useOff: true, useDef: true, l1, l2 }, teams)
check('the fit converges', model.converged)
const grad = { a: new Float64Array(teams * 2), c: new Float64Array(teams * 9), b: new Float64Array(teams * 2), e: new Float64Array(teams * 9), mu: new Float64Array(9) }
for (const p of train) {
  const r = p.epa - model.predict(p), t = p.z < 6 ? 0 : 1
  grad.a[p.o * 2 + t] += r; grad.c[p.o * 9 + p.z] += r; grad.b[p.d * 2 + t] += r; grad.e[p.d * 9 + p.z] += r; grad.mu[p.z] += r
}
const worst = (g, v, lambda) => Math.max(...Array.from(g, (x, k) => Math.abs(x - lambda * v[k])))
check('offense and defense type effects solve the penalised equations', worst(grad.a, model.a, l1) < 0.01 && worst(grad.b, model.b, l1) < 0.01, `${worst(grad.a, model.a, l1)} ${worst(grad.b, model.b, l1)}`)
check('offense and defense zone effects solve the penalised equations', worst(grad.c, model.c, l2) < 0.01 && worst(grad.e, model.e, l2) < 0.01, `${worst(grad.c, model.c, l2)} ${worst(grad.e, model.e, l2)}`)
check('each zone intercept leaves no average residual', Math.max(...Array.from(grad.mu, Math.abs)) < 0.01, Array.from(grad.mu).join())

// 4. with almost no penalty the unadjusted model is the raw additive number
const week = M.weekOf(plays, 9, 'epa', teams)
const loose = M.shrunkModel(week, 1e-6, 1e-6, teams)
const seenBoth = week.evaluate.slice(0, 200)
const gap = Math.max(...seenBoth.map(p => Math.abs(loose.predict(p) - week.raw.additive(p))))
check('unshrunk and unadjusted equals raw additive', gap < 0.02, String(gap))

// 5. no look ahead: a week's predictions do not move when that week's and later outcomes are changed
const altered = plays.map(p => (p.order >= 9 ? { ...p, epa: p.epa + 10 } : p))
const clean = M.adjustedModel(M.weekOf(plays, 9, 'epa', teams), 100, 100, teams)
const dirty = M.adjustedModel(M.weekOf(altered, 9, 'epa', teams), 100, 100, teams)
check('predicting a week uses earlier weeks only', seenBoth.every(p => near(clean.predict(p), dirty.predict(p), 1e-12)))

// 6. tuning never reads a test week
const first = M.evaluate(plays, teams, 'epa', SMALL)
const second = M.evaluate(plays.map(p => (p.order >= 9 ? { ...p, epa: -3 * p.epa + p.z } : p)), teams, 'epa', SMALL)
check('changing test-week outcomes changes no tuned choice', JSON.stringify(first.chosen) === JSON.stringify(second.chosen), `${JSON.stringify(first.chosen)} vs ${JSON.stringify(second.chosen)}`)
check('tuning weeks and test weeks are the rule', first.tuneWeeks.join() === '5,6,7,8' && first.testWeeks[0] === 9, `${first.tuneWeeks} | ${first.testWeeks}`)

// 7. with a planted schedule confound, adjusting beats not adjusting
const tricked = season({ seed: 11, teams: 40, confound: true, spread: 0.45, plays: 45 })
const t = M.run(tricked, SMALL)
check('planted confound: adjusted beats raw', t.decision.adjustedBeatsRaw, JSON.stringify(t.epa.comparisons.adjustedVsRaw))
check('planted confound: the adjustment itself adds over shrinkage', t.decision.adjustmentAddsOverShrinkage, JSON.stringify(t.epa.comparisons.adjustedVsShrunk))
check('planted confound: the verdict is to build the adjusted numbers', t.decision.verdict === 'BUILD-ADJUSTED' && t.decision.chosenBeatsLeagueAverage, JSON.stringify(t.decision))
check('planted confound: every integrity check holds', Object.values(t.integrity).every(Boolean), JSON.stringify(t.integrity))

// 8. with no team effects at all, nothing is predictive and the report says so
const flat = M.run(season({ seed: 3, spread: 0 }), SMALL)
check('no team effects: nothing is said to beat the league average', flat.decision.chosenBeatsLeagueAverage === false, JSON.stringify(flat.decision))
check('no team effects: adjustment adds nothing', flat.decision.adjustmentAddsOverShrinkage === false, JSON.stringify(flat.epa.comparisons.adjustedVsShrunk))

// a vendor that spells the zones another way must void the run, not quietly drop every pass
const renamed = season({ seed: 5 })
const spelled = M.run({ ...renamed, passing: renamed.passing.map(r => ({ ...r, passLocation: r.passLocation.replace(' ', '_') })) }, SMALL)
check('unrecognised pass labels fail integrity', spelled.integrity.passesCarryAZone === false && spelled.integrity.runsCarryAZone === true, JSON.stringify(spelled.integrity))

// 9. the interval and the decision table
const same = M.compare([1, 2, 3], [1, 2, 3], [1, 1, 2], { draws: 200, seed: 1 })
check('identical losses differ by exactly nothing and are not better', same.mean === 0 && same.lo === 0 && same.hi === 0 && M.better(same) === false, JSON.stringify(same))
const yes = { mean: -1, lo: -2, hi: -0.5 }, maybe = { mean: -0.1, lo: -1, hi: 0.5 }
const c = (adjustedVsRaw, adjustedVsShrunk, shrunkVsRaw) => ({ adjustedVsRaw, adjustedVsShrunk, shrunkVsRaw, adjustedVsLeague: yes, shrunkVsLeague: maybe, rawVsLeague: maybe })
check('an interval that reaches zero is not better', M.better(maybe) === false && M.better(yes) === true)
check('beats raw and shrunk: adjusted', M.decide(c(yes, yes, yes)).verdict === 'BUILD-ADJUSTED')
check('beats raw but not shrunk, shrunk beats raw: shrunk', M.decide(c(yes, maybe, yes)).verdict === 'BUILD-SHRUNK')
check('beats raw only: adjusted', M.decide(c(yes, maybe, maybe)).verdict === 'BUILD-ADJUSTED')
check('only shrunk beats raw: shrunk', M.decide(c(maybe, yes, yes)).verdict === 'BUILD-SHRUNK')
check('nothing beats raw: show raw', M.decide(c(maybe, yes, maybe)).verdict === 'SHOW-RAW')
check('the chosen method is the one compared with the league', M.decide(c(yes, yes, yes)).chosenBeatsLeagueAverage === true && M.decide(c(maybe, maybe, maybe)).chosenBeatsLeagueAverage === false)

// 10. the pipeline comparison counts offense plays without sacks and kneels
const counted = M.againstSeason([{ offense: 'A' }, { offense: 'A', isSack: true }, { offense: 'Z' }], [{ team: 'A', offense: { x: { short: { n: 1 } } } }], 'x', 'n')
check('season comparison counts the season teams only, without sacks', counted.rows === 1 && counted.season === 1 && counted.gap === 0, JSON.stringify(counted))

console.log(`cfb-zone: ${n - bad}/${n} checks held`)
process.exitCode = bad === 0 ? 0 : 1
