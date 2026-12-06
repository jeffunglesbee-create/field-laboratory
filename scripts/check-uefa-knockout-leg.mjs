#!/usr/bin/env node
// Rule 90 for the knockout-leg tooling (scripts/uefa-knockout-leg-score.mjs, -run.mjs, -independent.mjs) and for the decide() of outbox/forecast-knockout-leg-prereg-2026-12-06.mjs.
// LOOK 2 (added 2026-12-06 after Look 1 said CONTINUE TO LOOK 2): G3 for both seasons' bundle pairs, the three pooling checks (g, h, i), the pooled scoring against the independent recomputation, and the stop counts, on synthetic seasons.
// PART 1 (baseline, must be all PASS): pins of every copied constant; hand-computed known answers; the scorer against the independent recomputation on synthetic seasons (differential); every G3 check made red by an injected fault, and the
// stop counts; the rule's decide() against a table of inputs. PART 2 (mutants, each must turn PART 1 red): a deliberate break of the scorer, the runner and the independent module, each anchor asserted to occur exactly once. A mutant run
// whose baseline is red is meaningless, so PART 2 does not start unless PART 1 passed. No real data is read here: the worlds are synthetic.
//   node scripts/check-uefa-knockout-leg.mjs            (exit 0 when PART 1 is all PASS and every mutant is CAUGHT)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const DIR = path.dirname(fileURLToPath(import.meta.url))
const sha = b => createHash('sha256').update(b).digest('hex')
const MODS = { score: 'uefa-knockout-leg-score.mjs', run: 'uefa-knockout-leg-run.mjs', independent: 'uefa-knockout-leg-independent.mjs' }
const SIB = n => path.join(DIR, `.mut-${n}`)

// ---- a synthetic world: 3 leagues of 6 clubs, a single round robin as the league phase (5 games each), 3 ties per league (two legs each) and a final ----
function rngOf(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 } }
export function world(seed, seasonId = 268) {
  const r = rngOf(seed), goals = () => Math.min(6, Math.floor(-Math.log(1 - r()) * 1.25)), lg = [7, 8, 83]
  let id = 1000 * seed
  const lp = [], ko = []
  for (const L of lg) {
    const clubs = [0, 1, 2, 3, 4, 5].map(i => ({ id: L * 100 + i, name: `C${L * 100 + i}` }))
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      const [h, a] = r() < 0.5 ? [clubs[i], clubs[j]] : [clubs[j], clubs[i]]
      lp.push({ id: ++id, leagueId: L, seasonId, eventDate: '2025-10-01T19:00:00+00:00', status: 'finished', stage: 'league-phase', homeTeamId: h.id, homeTeam: h.name, awayTeamId: a.id, awayTeam: a.name, rowHome: goals(), rowAway: goals(), previousLegEventId: null })
    }
    for (const [a, b, stage] of [[0, 1, 'playoff-round'], [2, 3, 'round-of-16'], [4, 5, 'quarterfinals']]) {
      const first = ++id, hs = goals(), as = goals(), hs2 = goals(), as2 = goals()
      ko.push({ id: first, leagueId: L, seasonId, eventDate: '2026-02-18T19:00:00+00:00', status: 'finished', stage, homeTeamId: clubs[a].id, homeTeam: clubs[a].name, awayTeamId: clubs[b].id, awayTeam: clubs[b].name, rowHome: hs, rowAway: as, previousLegEventId: null, ninety: { home: hs, away: as } })
      ko.push({ id: ++id, leagueId: L, seasonId, eventDate: '2026-02-25T19:00:00+00:00', status: 'finished', stage, homeTeamId: clubs[b].id, homeTeam: clubs[b].name, awayTeamId: clubs[a].id, awayTeam: clubs[a].name, rowHome: hs2, rowAway: as2, previousLegEventId: first, ninety: { home: hs2, away: as2 } })
    }
    const fh = goals(), fa = goals()
    ko.push({ id: ++id, leagueId: L, seasonId, eventDate: '2026-05-30T19:00:00+00:00', status: 'finished', stage: 'final', homeTeamId: clubs[0].id, homeTeam: clubs[0].name, awayTeamId: clubs[2].id, awayTeam: clubs[2].name, rowHome: fh, rowAway: fa, previousLegEventId: null, ninety: { home: fh, away: fa } })
  }
  return { lp: { events: lp }, ko: { events: ko } }
}
const enc = o => Buffer.from(JSON.stringify(o, null, 1) + '\n')
export function ctxFor(w) {
  const koBytes = enc(w.ko), lpBytes = enc(w.lp), RB = 'a'.repeat(64)
  return {
    koBytes, lpBytes, lpCommitMessage: `data: league phase\n\nbundle sha256: ${sha(lpBytes)} ${lpBytes.length} bytes data/lp.json`,
    ruleCommit: null, onRunner: true,
    precede: ['s', 'r', 'i', 'rule', 'ko', 'lp'].map(f => ({ file: f, ok: true, detail: 'ok' })),
    expect: { ko: { sha256: sha(koBytes), bytes: koBytes.length, events: 21, legs: 18, finals: 3, secondLegs: 9, path: 'data/ko.json' }, lp: { path: 'data/lp.json', events: { 7: 15, 8: 15, 83: 15 }, gamesPerClub: { 7: 5, 8: 5, 83: 5 }, clubsPerCompetition: 6, stage: 'league-phase' }, K: 3, recomputeTol: 1e-9 },
  }
}

/** Look 2's context: pair 1 as in ctxFor, pair 2 (its bytes, its data commit messages with the record lines, its paths), Look 1's record, nine accounted files. expect2Counts is the same synthetic format as pair 1's. */
export function ctxFor2(wA, wB) {
  const c = ctxFor(wA), ko2Bytes = enc(wB.ko), lp2Bytes = enc(wB.lp)
  return {
    ...c, precede: Array.from({ length: 9 }, (_, i) => ({ file: `f${i}`, ok: true, detail: 'ok' })),
    ko2Bytes, lp2Bytes, paths2: { ko: 'data/ko2.json', lp: 'data/lp2.json' }, expect2Counts: c.expect,
    ko2CommitMessage: `data: knockout 2024-25\n\nbundle sha256: ${sha(ko2Bytes)} ${ko2Bytes.length} bytes data/ko2.json`,
    lp2CommitMessage: `data: league phase 2024-25\n\nbundle sha256: ${sha(lp2Bytes)} ${lp2Bytes.length} bytes data/lp2.json`,
    look1Record: { look: 1, stopped: false, verdict: 'CONTINUE TO LOOK 2', rule: { blockSha256: 'unset' } },
  }
}

// ---- the suite: returns [{name, ok, detail}] for the modules given ----
export async function suite(M) {
  const { score, run, independent } = M, out = []
  const t = (name, ok, detail = '') => out.push({ name, ok: ok === true, detail })
  const eq = (name, got, want) => t(name, JSON.stringify(got) === JSON.stringify(want), `want ${JSON.stringify(want)} got ${JSON.stringify(got)}`)
  const close = (a, b, tol = 1e-9) => (a === null || a === undefined || Number.isNaN(a) ? b === null || b === undefined || Number.isNaN(b) : typeof b === 'number' && Math.abs(a - b) <= tol)
  const R = score.RULE

  // PINS: every constant the independent module copied equals the rule's; the shared slope solver runs with the rule's tolerances
  const C = independent.C
  for (const [n, a, b] of [['home', C.home, R.candidate.constants.home], ['scale', C.scale, R.candidate.constants.scale], ['share', C.share, R.candidate.constants.share], ['wGd', C.wGd, R.candidate.weights.gd], ['wGf', C.wGf, R.candidate.weights.gf], ['K', C.K, R.candidate.K],
    ['muH', C.muH, R.reported.constants.muH], ['muA', C.muA, R.reported.constants.muA], ['cAtt', C.cAtt, R.reported.constants.cAtt], ['cDef', C.cDef, R.reported.constants.cDef], ['m', C.m, R.reported.constants.m], ['mu0', C.mu0, R.reported.constants.mu0], ['maxGoals', C.maxGoals, R.reported.constants.maxGoals],
    ['slopeStepTol', C.slopeStepTol, R.slopeStepTol], ['slopeMaxIter', C.slopeMaxIter, R.slopeMaxIter]]) t(`pin ${n}: the independent copy equals the rule's`, a === b, `${a} vs ${b}`)
  eq('pin base rate: the independent copy equals the rule\'s counts over N', C.base.map(v => Math.round(v * R.baseN)), R.baseCounts)
  eq('pin the rule\'s league ids and cell names', [Object.values(R.bsdLeagueIds), R.cells], [[7, 8, 83], ['Leg 1', 'Leg 2']])
  const rep = await import(`${new URL('./uefa-replicate-score.mjs', import.meta.url).href}`)
  t('pin the shared slope solver\'s tolerances (replication rule) equal this rule\'s', rep.RULE.slopeStepTol === R.slopeStepTol && rep.RULE.slopeMaxIter === R.slopeMaxIter, `${rep.RULE.slopeStepTol}/${rep.RULE.slopeMaxIter}`)

  // KNOWN ANSWERS by hand
  const A = { g: 8, pts: 16, gf: 20, ga: 8, name: 'A' }, B = { g: 8, pts: 8, gf: 10, ga: 15, name: 'B' }
  t('hand: rating(A) = (16 + 0.25 * 12 + 0.10 * 20) / 8 = 2.625', close(score.ratingOf(A), 2.625), String(score.ratingOf(A)))
  t('hand: rating(B) = (8 - 1.25 + 1) / 8 = 0.96875', close(score.ratingOf(B), 0.96875), String(score.ratingOf(B)))
  t('hand: pH = 0.82 / (1 + exp(-(1.65625 + 1.34) / 1.97)) = 0.6729549138', close(score.uProbs(A, B)[0], 0.6729549138432382, 1e-12), String(score.uProbs(A, B)[0]))
  t('hand: U draw = 0.18 and the three sum to 1', close(score.uProbs(A, B)[1], 0.18, 1e-15) && close(score.uProbs(A, B).reduce((s, v) => s + v, 0), 1, 1e-12), '')
  const sp = score.sProbs(A, B)
  t('S: the three probabilities sum to 1 and home advantage lifts pH for equal clubs', close(sp.reduce((s, v) => s + v, 0), 1, 1e-12) && score.sProbs(A, A)[0] > score.sProbs(A, A)[2], JSON.stringify(sp))
  eq('base rate shares are 122, 43, 69 over 234', score.BASE.map(v => Math.round(v * 234)), [122, 43, 69])
  // a two-match league phase: points, goals for and against, nothing matched by name
  const tb = score.tablesOf([
    { stage: 'league-phase', status: 'finished', leagueId: 7, homeTeamId: 1, homeTeam: 'X', awayTeamId: 2, awayTeam: 'Y', rowHome: 2, rowAway: 0 },
    { stage: 'league-phase', status: 'finished', leagueId: 7, homeTeamId: 2, homeTeam: 'Y', awayTeamId: 1, awayTeam: 'X', rowHome: 1, rowAway: 1 },
    { stage: 'league-phase', status: 'scheduled', leagueId: 7, homeTeamId: 1, homeTeam: 'X', awayTeamId: 2, awayTeam: 'Y', rowHome: 9, rowAway: 9 },
    { stage: 'playoff-round', status: 'finished', leagueId: 7, homeTeamId: 1, homeTeam: 'X', awayTeamId: 2, awayTeam: 'Y', rowHome: 9, rowAway: 9 },
  ])
  eq('hand: table of two matches (X: g2 pts4 gf3 ga1; Y: g2 pts1 gf1 ga3); a scheduled or knockout event adds nothing', (tb.get(7) ? [tb.get(7).get(1), tb.get(7).get(2)] : []).map(r => [r.g, r.pts, r.gf, r.ga]), [[2, 4, 3, 1], [2, 1, 1, 3]])
  // legsOf: finals apart, tie ids, leg numbers, the minimum played enforced
  const w0 = world(3), tb0 = score.tablesOf(w0.lp.events), lf = score.legsOf(w0.ko.events, tb0, '2025-26')
  eq('legs 18, finals 3, second legs 9 and their tie id is the first leg id', [lf.legs.length, lf.finals.length, lf.legs.filter(l => l.leg === 2 && l.tieId === w0.ko.events.find(e => e.id !== l.id && e.previousLegEventId === null && e.homeTeam === l.away && e.stage === l.stage).id).length], [18, 3, 9])
  eq('the target is the home side\'s 90-minute result: 0 home win, 1 draw, 2 away win', lf.legs.slice(0, 6).map((l, i) => { const e = w0.ko.events.find(x => x.id === l.id); return l.y === (e.rowHome > e.rowAway ? 0 : e.rowHome === e.rowAway ? 1 : 2) }), [true, true, true, true, true, true])
  let threw = false; try { score.legsOf([{ ...w0.ko.events[0], homeTeamId: 99999 }], tb0, 'x') } catch { threw = true }
  t('a club with no table row throws instead of dropping the leg', threw)
  const tbLow = score.tablesOf(w0.lp.events.slice(0, 2)); threw = false; let lowMsg = ''; try { score.legsOf([w0.ko.events[0]], tbLow, 'x') } catch (e) { threw = true; lowMsg = String(e.message) }
  t('a club with fewer than K played throws (the clubs are in the table with 1 or 2 played, so only the minimum can refuse them)', threw && /played/.test(lowMsg) && [...tbLow.get(7).values()].every(r => r.g < 3), lowMsg)

  // CLUSTERING by hand: two ties of two legs whose D values are chosen through the forecasts. pU = [1,0,0], y = 0 gives D = brierU 0 - brierBase(0); y = 2 gives D = 2 - brierBase(2).
  const bB = k => score.BASE.reduce((s, v, j) => s + (v - (j === k ? 1 : 0)) ** 2, 0)
  const L = [{ tieId: 1, leg: 1, y: 0 }, { tieId: 1, leg: 2, y: 0 }, { tieId: 2, leg: 1, y: 2 }, { tieId: 2, leg: 2, y: 2 }].map(l => ({ ...l, pU: [1, 0, 0], pS: [1, 0, 0] }))
  const D = [0 - bB(0), 0 - bB(0), 2 - bB(2), 2 - bB(2)], dbar = D.reduce((s, v) => s + v, 0) / 4
  const seHand = Math.sqrt(((D[0] - dbar) + (D[1] - dbar)) ** 2 + ((D[2] - dbar) + (D[3] - dbar)) ** 2) / 4
  const st = score.statistic(L, 'pU')
  t('hand: tie-clustered SE = sqrt( sum over ties of (sum of D - mean)^2 ) / n, and z = mean / SE', close(st.se, seHand, 1e-12) && close(st.z, dbar / seHand, 1e-12) && st.ties === 2 && st.n === 4, `se ${st.se} vs ${seHand}`)
  const sdIid = Math.sqrt(D.reduce((s, v) => s + (v - dbar) ** 2, 0) / 3)
  t('hand: the iid z is mean / (sd / sqrt n), and differs from the clustered z when legs of a tie agree', close(st.zIid, dbar / (sdIid / 2), 1e-12) && !close(st.zIid, st.z, 1e-6), `${st.zIid} vs ${st.z}`)
  t('hand: cell z uses the legs of that cell alone (two legs each, sd with n - 1)', close(st.cells[0].z, (() => { const v = [D[0], D[2]], m = (v[0] + v[1]) / 2, sd = Math.sqrt(((v[0] - m) ** 2 + (v[1] - m) ** 2) / 1); return m / (sd / Math.sqrt(2)) })(), 1e-12) && st.cells[0].n === 2 && st.cells[1].n === 2, JSON.stringify(st.cells))

  // DIFFERENTIAL: the scorer against the independent recomputation on 40 synthetic seasons, U and S
  let worst = 0, bad = []
  for (let seed = 1; seed <= 40; seed++) {
    const w = world(seed), tbl = score.tablesOf(w.lp.events), { legs } = score.legsOf(w.ko.events, tbl, 's')
    const ind = independent.run([w.ko.events], [w.lp.events]), rpt = score.reportOf(legs, [])
    for (const [k, mine, theirs] of [['U', rpt.U, ind.U], ['S', rpt.S, ind.S]]) {
      for (const [n, a, b] of [['n', mine.n, theirs.n], ['ties', mine.ties, theirs.ties], ['z', mine.z, theirs.z], ['zIid', mine.zIid, theirs.zIid], ['cell1', mine.cells[0].z, theirs.cells[0].z], ['cell2', mine.cells[1].z, theirs.cells[1].z], ['slope', mine.slope, theirs.slope], ['slopeSE', mine.slopeSE, theirs.slopeSE], ['brier', mine.brier, theirs.brier], ['brierBase', mine.brierBase, theirs.brierBase]]) {
        if (!close(a, b)) bad.push(`seed ${seed} ${k} ${n}: ${a} vs ${b}`); else if (typeof a === 'number' && typeof b === 'number') worst = Math.max(worst, Math.abs(a - b))
      }
    }
  }
  t(`differential: scorer = independent on 40 synthetic seasons, U and S, 10 numbers each (largest difference ${worst.toExponential(2)})`, bad.length === 0, bad.slice(0, 3).join('; '))
  // the slope that does not converge is not a number on either side
  const sepW = world(5), sepLegs = score.legsOf(sepW.ko.events, score.tablesOf(sepW.lp.events), 's').legs.map(l => ({ ...l, y: 0 }))
  const sepS = score.statistic(sepLegs, 'pU'), sepI = independent.summary(sepLegs.map(l => ({ ...l, tie: l.tieId })), 'pU')
  t('a separated slope (every leg a home win) is not a finite number on either implementation', !Number.isFinite(sepS.slope) && !Number.isFinite(sepI.slope), `${sepS.slope} / ${sepI.slope}`)

  // G3: baseline passes, each check made red by one injected fault
  const w = world(11), noInd = null
  const good = () => { const c = ctxFor(w); c.ruleCommit = { sha: 'abc1234', message: `prereg: x (rule sha256 ${score.ruleBlockSha256})`, blockSha256: score.ruleBlockSha256 }; return c }
  const base = run.integrityChecks(w.ko, w.lp, good())
  t('G3 baseline: all of a1 to e pass on a clean synthetic world', base.every(c => c.ok), base.filter(c => !c.ok).map(c => c.id + ': ' + c.detail).join('; '))
  const ids = base.map(c => c.id.split(' ')[0])
  eq('G3 has the checks a1 a2 a3 a4 a5 b1 b2 b3 b4 c d e', ids, ['a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'c', 'd', 'e'])
  const failing = (ko, lp, ctx) => run.integrityChecks(ko, lp, ctx).filter(c => !c.ok).map(c => c.id.split(' ')[0])
  const clone = o => JSON.parse(JSON.stringify(o))
  const inject = (name, want, f) => { const ko = clone(w.ko), lp = clone(w.lp), ctx = good(); f(ko, lp, ctx); const got = failing(ko, lp, ctx); t(`G3 fault: ${name} fails ${want.join(', ')}`, want.every(x => got.includes(x)), `failed: ${got.join(', ') || 'none'}`) }
  inject('one byte appended to the knockout bytes', ['a1'], (ko, lp, c) => { c.koBytes = Buffer.concat([c.koBytes, Buffer.from(' ')]) })
  inject('a knockout event removed', ['a2'], ko => { ko.events.pop() })
  inject('a second leg with the teams not swapped', ['a3'], ko => { const e = ko.events.find(x => x.previousLegEventId !== null); [e.homeTeamId, e.awayTeamId] = [e.awayTeamId, e.homeTeamId] })
  inject('a second leg whose first leg is absent', ['a3'], ko => { const e = ko.events.find(x => x.previousLegEventId !== null); e.previousLegEventId = 424242 })
  inject('a knockout event not finished', ['a4'], ko => { ko.events[0].status = 'scheduled' })
  inject('a ninety field that differs from the row', ['a5'], ko => { ko.events[3].ninety.home += 1 })
  inject('a league-phase event removed', ['b1'], (ko, lp) => { lp.events.pop() })
  inject('a league-phase event of another stage', ['b1'], (ko, lp) => { lp.events[0].stage = 'playoff-round' })
  inject('a seventh club in a competition', ['b2'], (ko, lp) => { lp.events[0].homeTeamId = 777; lp.events[0].homeTeam = 'ghost' })
  inject('one club with an extra game and another with one fewer', ['b3'], (ko, lp) => { const e = lp.events[0], k = lp.events.find(x => x.leagueId === e.leagueId && x.homeTeamId !== e.homeTeamId && x.awayTeamId !== e.homeTeamId && x.homeTeamId !== e.awayTeamId && x.awayTeamId !== e.awayTeamId); k.homeTeamId = e.homeTeamId; k.homeTeam = e.homeTeam })
  inject('a knockout club that has a table row but fewer than K played (its league-phase events cut to two)', ['c'], (ko, lp) => { const id = ko.events[0].homeTeamId; let seen = 0; lp.events = lp.events.filter(e => { if (e.homeTeamId !== id && e.awayTeamId !== id) return true; return ++seen <= 2 }) })
  inject('the data commit records another sha256', ['b4'], (ko, lp, c) => { c.lpCommitMessage = c.lpCommitMessage.replace(/[0-9a-f]{64}/, '0'.repeat(64)) })
  inject('the data commit records another byte count', ['b4'], (ko, lp, c) => { c.lpCommitMessage = c.lpCommitMessage.replace(/ (\d+) bytes/, ' 1 bytes') })
  inject('the data commit message has no record line', ['b4'], (ko, lp, c) => { c.lpCommitMessage = 'data: nothing recorded' })
  inject('a knockout club that never played the league phase', ['c'], ko => { ko.events[0].homeTeamId = 99999 })
  inject('the rule commit records another sha256', ['d'], (ko, lp, c) => { c.ruleCommit = { sha: 'abc1234', message: 'prereg: x (rule sha256 ' + '0'.repeat(64) + ')', blockSha256: score.ruleBlockSha256 } })
  inject('the block at the rule commit hashes differently', ['d'], (ko, lp, c) => { c.ruleCommit = { sha: 'abc1234', message: 'prereg: x (rule sha256 ' + score.ruleBlockSha256 + ')', blockSha256: '0'.repeat(64) } })
  inject('no commit found for the rule file', ['d'], (ko, lp, c) => { c.ruleCommit = null })
  inject('not on a runner', ['e'], (ko, lp, c) => { c.onRunner = false })
  inject('a file whose last commit is the checkout itself', ['e'], (ko, lp, c) => { c.precede[1] = { file: 'r', ok: false, detail: 'its last commit is the run\'s checkout itself' } })
  inject('only five of the six files accounted for', ['e'], (ko, lp, c) => { c.precede.pop() })
  // F: the independent agreement, and the stop counts
  const goodCtx = good
  const full = run.runLook1(w.ko, w.lp, goodCtx(), independent.run([w.ko.events], [w.lp.events]))
  t('runLook1 on a clean world is a verdict, not a stop, and carries the report', full.stopped === false && typeof full.verdict === 'string' && !!full.report, `${full.verdict} ${JSON.stringify((full.checks || []).filter(c => !c.ok))}`)
  t('runLook1 gives one of the verdicts the rule defines', ['BUILD', 'DO NOT BUILD', 'CONTINUE TO LOOK 2'].includes(full.verdict), full.verdict)
  const drift = independent.run([w.ko.events], [w.lp.events]); drift.U.z += 1e-6
  const sf = run.runLook1(w.ko, w.lp, goodCtx(), drift)
  t('an independent z that differs by 1e-6 stops the run at G3 (f) with no report', sf.stopped === true && sf.verdict === 'STOPPED AT G3' && !sf.report && sf.failed[0].startsWith('f '), JSON.stringify(sf.failed))
  const drift2 = independent.run([w.ko.events], [w.lp.events]); drift2.U.slopeSE = null
  t('an independent slope SE that is missing stops the run at G3 (f)', run.runLook1(w.ko, w.lp, goodCtx(), drift2).stopped === true)
  t('no independent result stops the run at G3 (f)', run.runLook1(w.ko, w.lp, goodCtx(), noInd).stopped === true)
  const ko2 = clone(w.ko); ko2.events.pop()
  const indOk2 = independent.run([ko2.events], [w.lp.events])   // a VALID independent result for the faulty bundle: only the failed G3 check may stop the run
  const st1 = run.runLook1(ko2, w.lp, goodCtx(), indOk2, 1), st2 = run.runLook1(ko2, w.lp, goodCtx(), indOk2, 2), st3 = run.runLook1(ko2, w.lp, goodCtx(), indOk2, 3)
  eq('a failed G3 check is STOPPED AT G3 on the first two stops and NO VERDICT on the third, and never carries a report', [st1.verdict, st2.verdict, st3.verdict, !!st1.report || !!st2.report || !!st3.report], ['STOPPED AT G3', 'STOPPED AT G3', 'NO VERDICT', false])
  const ok2 = JSON.parse(JSON.stringify(independent.run([w.ko.events], [w.lp.events])))
  t('the comparison tolerates a difference below 1e-9 and nothing else', !!full.report && run.compareIndependent(full.report.U, { U: { ...ok2.U, z: ok2.U.z + 5e-10 } }, 1e-9).ok && !run.compareIndependent(full.report.U, { U: { ...ok2.U, z: ok2.U.z + 5e-9 } }, 1e-9).ok)

  // LOOK 2: G3 for both seasons, the pooling checks g h i, the pooled scoring against the independent recomputation, the stop counts
  const wA = world(21, 268), wB = world(22, 267)
  const good2 = () => { const c = ctxFor2(wA, wB); c.ruleCommit = { sha: 'abc1234', message: `prereg: x (rule sha256 ${score.ruleBlockSha256})`, blockSha256: score.ruleBlockSha256 }; c.look1Record.rule.blockSha256 = score.ruleBlockSha256; return c }
  const base2 = run.integrityChecksLook2(wA, wB, good2())
  t('LOOK 2 G3 baseline: every check passes on two clean synthetic seasons', base2.every(c => c.ok), base2.filter(c => !c.ok).map(c => c.id + ': ' + c.detail).join('; '))
  eq('LOOK 2 G3 has the 2025-26 checks, the 2024-25 a, b and c checks (d and e once), and g h i', base2.map(c => c.id.split(' ')[0]),
    ['a1', 'a2', 'a3', 'a4', 'a5', 'b1', 'b2', 'b3', 'b4', 'c', 'd', 'e', 'a1@2024-25', 'a2@2024-25', 'a3@2024-25', 'a4@2024-25', 'a5@2024-25', 'b1@2024-25', 'b2@2024-25', 'b3@2024-25', 'b4@2024-25', 'c@2024-25', 'g', 'h', 'i'])
  const failing2 = (p1, p2, ctx) => run.integrityChecksLook2(p1, p2, ctx).filter(c => !c.ok).map(c => c.id.split(' ')[0])
  const inject2 = (name, want, f) => { const p1 = clone(wA), p2 = clone(wB), ctx = good2(); f(p1, p2, ctx); const got = failing2(p1, p2, ctx); t(`LOOK 2 G3 fault: ${name} fails ${want.join(', ')}`, want.every(x => got.includes(x)), `failed: ${got.join(', ') || 'none'}`) }
  inject2('a 2025-26 knockout event removed', ['a2'], p1 => { p1.ko.events.pop() })
  inject2('not on a runner', ['e'], (p1, p2, c) => { c.onRunner = false })
  inject2('eight of the nine files accounted for', ['e'], (p1, p2, c) => { c.precede.pop() })
  inject2('the rule commit records another sha256', ['d'], (p1, p2, c) => { c.ruleCommit = { sha: 'abc1234', message: 'prereg: x (rule sha256 ' + '0'.repeat(64) + ')', blockSha256: score.ruleBlockSha256 } })
  inject2('one byte appended to the 2024-25 knockout bytes', ['a1@2024-25'], (p1, p2, c) => { c.ko2Bytes = Buffer.concat([c.ko2Bytes, Buffer.from(' ')]) })
  inject2('the 2024-25 knockout data commit message has no record line', ['a1@2024-25'], (p1, p2, c) => { c.ko2CommitMessage = 'data: nothing recorded' })
  inject2('the 2024-25 knockout record names another path', ['a1@2024-25'], (p1, p2, c) => { c.ko2CommitMessage = c.ko2CommitMessage.replace('data/ko2.json', 'data/other.json') })
  inject2('the 2024-25 knockout record has another byte count', ['a1@2024-25'], (p1, p2, c) => { c.ko2CommitMessage = c.ko2CommitMessage.replace(/ (\d+) bytes/, ' 1 bytes') })
  inject2('a 2024-25 knockout event removed', ['a2@2024-25'], (p1, p2) => { p2.ko.events.pop() })
  inject2('a 2024-25 second leg with the teams not swapped', ['a3@2024-25'], (p1, p2) => { const e = p2.ko.events.find(x => x.previousLegEventId !== null); [e.homeTeamId, e.awayTeamId] = [e.awayTeamId, e.homeTeamId] })
  inject2('a 2024-25 knockout event not finished', ['a4@2024-25'], (p1, p2) => { p2.ko.events[0].status = 'scheduled' })
  inject2('a 2024-25 ninety field that differs from the row', ['a5@2024-25'], (p1, p2) => { p2.ko.events[3].ninety.home += 1 })
  inject2('a 2024-25 league-phase event removed', ['b1@2024-25'], (p1, p2) => { p2.lp.events.pop() })
  inject2('a seventh club in a 2024-25 competition', ['b2@2024-25'], (p1, p2) => { p2.lp.events[0].homeTeamId = 777; p2.lp.events[0].homeTeam = 'ghost' })
  inject2('a 2024-25 club with an extra game and another with one fewer', ['b3@2024-25'], (p1, p2) => { const e = p2.lp.events[0], k = p2.lp.events.find(x => x.leagueId === e.leagueId && x.homeTeamId !== e.homeTeamId && x.awayTeamId !== e.homeTeamId && x.homeTeamId !== e.awayTeamId && x.awayTeamId !== e.awayTeamId); k.homeTeamId = e.homeTeamId; k.homeTeam = e.homeTeam })
  inject2('the 2024-25 league-phase data commit records another sha256', ['b4@2024-25'], (p1, p2, c) => { c.lp2CommitMessage = c.lp2CommitMessage.replace(/[0-9a-f]{64}/, '0'.repeat(64)) })
  inject2('the 2024-25 league-phase data commit records another path', ['b4@2024-25'], (p1, p2, c) => { c.lp2CommitMessage = c.lp2CommitMessage.replace('data/lp2.json', 'data/lp.json') })
  inject2('a 2024-25 knockout club that never played the 2024-25 league phase', ['c@2024-25'], (p1, p2) => { p2.ko.events[0].homeTeamId = 99999 })
  inject2('both seasons carry the same season id in league 7', ['g'], (p1, p2) => { for (const e of [...p2.ko.events, ...p2.lp.events]) if (e.leagueId === 7) e.seasonId = 268 })
  inject2('one 2024-25 league-phase event carries another season id', ['g'], (p1, p2) => { p2.lp.events[0].seasonId = 999 })
  inject2('a league absent from 2024-25', ['g'], (p1, p2) => { p2.ko.events = p2.ko.events.filter(e => e.leagueId !== 83); p2.lp.events = p2.lp.events.filter(e => e.leagueId !== 83) })
  inject2('an event id in both knockout bundles', ['h'], (p1, p2) => { p2.ko.events[0].id = p1.ko.events[0].id })
  inject2('Look 1\'s record says DO NOT BUILD', ['i'], (p1, p2, c) => { c.look1Record.verdict = 'DO NOT BUILD' })
  inject2('Look 1\'s record says it was a stop', ['i'], (p1, p2, c) => { c.look1Record.stopped = true })
  inject2('Look 1\'s record names another rule block', ['i'], (p1, p2, c) => { c.look1Record.rule.blockSha256 = '0'.repeat(64) })
  inject2('Look 1\'s record is a record of look 2', ['i'], (p1, p2, c) => { c.look1Record.look = 2 })
  inject2('there is no Look 1 record', ['i'], (p1, p2, c) => { c.look1Record = null })
  // pooled scoring against the independent recomputation: 20 pairs of synthetic seasons, U and S, 10 numbers each
  let worst2 = 0; const bad2 = []
  for (let s = 1; s <= 20; s++) {
    const a = world(s, 268), b = world(100 + s, 267)
    const la = score.legsOf(a.ko.events, score.tablesOf(a.lp.events), '2025-26').legs, lb = score.legsOf(b.ko.events, score.tablesOf(b.lp.events), '2024-25').legs
    const rp = score.reportOf(la.concat(lb), []), ind = independent.run([a.ko.events, b.ko.events], [a.lp.events, b.lp.events])
    for (const [k, mine, theirs] of [['U', rp.U, ind.U], ['S', rp.S, ind.S]]) {
      if (mine.n !== 36 || mine.ties !== 18) bad2.push(`pair ${s} ${k}: n ${mine.n} ties ${mine.ties}`)
      for (const [n, x, y] of [['n', mine.n, theirs.n], ['ties', mine.ties, theirs.ties], ['z', mine.z, theirs.z], ['zIid', mine.zIid, theirs.zIid], ['cell1', mine.cells[0].z, theirs.cells[0].z], ['cell2', mine.cells[1].z, theirs.cells[1].z], ['slope', mine.slope, theirs.slope], ['slopeSE', mine.slopeSE, theirs.slopeSE], ['brier', mine.brier, theirs.brier], ['brierBase', mine.brierBase, theirs.brierBase]]) {
        if (!close(x, y)) bad2.push(`pair ${s} ${k} ${n}: ${x} vs ${y}`); else if (typeof x === 'number' && typeof y === 'number') worst2 = Math.max(worst2, Math.abs(x - y))
      }
    }
  }
  t(`LOOK 2 differential: pooled scorer = independent on 20 pairs of synthetic seasons (36 legs in 18 ties each), U and S, 10 numbers each (largest difference ${worst2.toExponential(2)})`, bad2.length === 0, bad2.slice(0, 3).join('; '))
  const indPool = () => independent.run([wA.ko.events, wB.ko.events], [wA.lp.events, wB.lp.events])
  const full2 = run.runLook2(wA, wB, good2(), indPool())
  t('runLook2 on two clean seasons is a verdict, not a stop, and its report pools 36 legs in 18 ties', full2.stopped === false && !!full2.report && full2.report.U.n === 36 && full2.report.U.ties === 18, `${full2.verdict} ${JSON.stringify((full2.checks || []).filter(c => !c.ok))}`)
  t('runLook2 gives BUILD or DO NOT BUILD, never CONTINUE (Look 2 is the last look)', ['BUILD', 'DO NOT BUILD'].includes(full2.verdict), full2.verdict)
  eq('runLook2 reports each season alone, 18 legs in 9 ties each', full2.bySeason ? Object.entries(full2.bySeason).map(([k, v]) => [k, v.U.n, v.U.ties]) : null, [['2025-26', 18, 9], ['2024-25', 18, 9]])
  const U2 = full2.report ? full2.report.U : null
  eq('runLook2\'s verdict is the rule\'s decide(2, ...) on the pooled U', full2.verdict, U2 ? score.decide(2, { integrityOk: true, z: U2.z, cells: U2.cells.map(c => ({ name: c.name, z: c.z })), slope: U2.slope, slopeSE: U2.slopeSE }).verdict : null)
  const only1 = independent.run([wA.ko.events], [wA.lp.events])
  const s1 = run.runLook2(wA, wB, good2(), only1)
  t('an independent result covering only 2025-26 stops Look 2 at G3 (f) with no report', s1.stopped === true && !s1.report && s1.failed[0].startsWith('f '), JSON.stringify(s1.failed))
  const drift3 = indPool(); drift3.U.z += 1e-6
  t('a pooled independent z that differs by 1e-6 stops Look 2 at G3 (f)', run.runLook2(wA, wB, good2(), drift3).stopped === true)
  t('no independent result stops Look 2 at G3 (f)', run.runLook2(wA, wB, good2(), null).stopped === true)
  const wB2 = clone(wB); wB2.ko.events.pop(); const indOkB = independent.run([wA.ko.events, wB2.ko.events], [wA.lp.events, wB.lp.events])
  const q1 = run.runLook2(wA, wB2, good2(), indOkB, 1), q2 = run.runLook2(wA, wB2, good2(), indOkB, 2), q3 = run.runLook2(wA, wB2, good2(), indOkB, 3)
  eq('a failed Look 2 G3 check is STOPPED AT G3 on the first two stops and NO VERDICT on the third, and never carries a report', [q1.verdict, q2.verdict, q3.verdict, !!q1.report || !!q2.report || !!q3.report], ['STOPPED AT G3', 'STOPPED AT G3', 'NO VERDICT', false])
  eq('recordOf reads the data commit\'s record line and nothing else', [run.recordOf('x\n\nbundle sha256: ' + 'a'.repeat(64) + ' 12 bytes data/x.json'), run.recordOf('bundle sha256: nothing'), run.recordOf(null)], [{ sha256: 'a'.repeat(64), bytes: 12, path: 'data/x.json' }, null, null])

  // THE RULE'S decide()
  const dec = score.decide, good1 = { integrityOk: true, z: -2.3, cells: [{ name: 'Leg 1', z: 0.5 }, { name: 'Leg 2', z: 0.9 }], slope: 1.0, slopeSE: 0.3 }
  const drows = [
    ['clean look 1 passes everything', 1, good1, 'BUILD'], ['look 1 z on the bar exactly passes', 1, { ...good1, z: -2.241402728 }, 'BUILD'], ['look 1 z just above the bar continues', 1, { ...good1, z: -2.241402727 }, 'CONTINUE TO LOOK 2'],
    ['look 1 z = 0 continues', 1, { ...good1, z: 0 }, 'CONTINUE TO LOOK 2'], ['look 2 clean passes', 2, { ...good1, z: -1.79 }, 'BUILD'], ['look 2 z on its bar exactly passes', 2, { ...good1, z: -1.780464342 }, 'BUILD'],
    ['look 2 z just above its bar is DO NOT BUILD', 2, { ...good1, z: -1.780464341 }, 'DO NOT BUILD'], ['look 2 z -2.0 passes look 2 (its bar is the looser one)', 2, { ...good1, z: -2.0 }, 'BUILD'],
    ['cell z 1.0 exactly passes G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 1.0 }, { name: 'Leg 2', z: 0.9 }] }, 'BUILD'], ['cell Leg 2 z 1.001 fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 0.5 }, { name: 'Leg 2', z: 1.001 }] }, 'DO NOT BUILD'],
    ['cell Leg 1 z NaN fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: NaN }, { name: 'Leg 2', z: 0.9 }] }, 'DO NOT BUILD'], ['cell Leg 1 z -Infinity fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: -Infinity }, { name: 'Leg 2', z: 0.9 }] }, 'DO NOT BUILD'],
    ['cell Leg 2 z a string fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 0.5 }, { name: 'Leg 2', z: '0.5' }] }, 'DO NOT BUILD'], ['a third cell fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 0 }, { name: 'Leg 2', z: 0 }, { name: 'Leg 3', z: 0 }] }, 'DO NOT BUILD'],
    ['cells named Leg 1 twice fail G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 0 }, { name: 'Leg 1', z: 0 }] }, 'DO NOT BUILD'], ['one cell only fails G1', 1, { ...good1, cells: [{ name: 'Leg 1', z: 0 }] }, 'DO NOT BUILD'],
    ['cells missing fails G1', 1, { ...good1, cells: undefined }, 'DO NOT BUILD'], ['slope exactly 1.96 SE from 1 passes G2 (SE 0.5, exact in floating point)', 1, { ...good1, slope: 1 + 1.96 * 0.5, slopeSE: 0.5 }, 'BUILD'],
    ['slope 1.96 SE + 1e-9 fails G2', 1, { ...good1, slope: 1 + 1.96 * 0.5 + 1e-9, slopeSE: 0.5 }, 'DO NOT BUILD'], ['slope inside the bound passes G2', 1, { ...good1, slope: 1.58, slopeSE: 0.3 }, 'BUILD'],
    ['slope just outside the bound fails G2', 1, { ...good1, slope: 1.6, slopeSE: 0.3 }, 'DO NOT BUILD'], ['slope below 1 by more than 1.96 SE fails G2', 1, { ...good1, slope: 0.2, slopeSE: 0.3 }, 'DO NOT BUILD'],
    ['slope NaN fails G2', 1, { ...good1, slope: NaN }, 'DO NOT BUILD'], ['slope SE zero fails G2', 1, { ...good1, slopeSE: 0 }, 'DO NOT BUILD'], ['slope SE missing fails G2', 1, { ...good1, slopeSE: undefined }, 'DO NOT BUILD'],
    ['z NaN is NO VERDICT', 1, { ...good1, z: NaN }, 'NO VERDICT'], ['z -Infinity is NO VERDICT', 1, { ...good1, z: -Infinity }, 'NO VERDICT'], ['z a string is NO VERDICT', 1, { ...good1, z: '-3' }, 'NO VERDICT'],
    ['integrityOk false is STOPPED AT G3', 1, { ...good1, integrityOk: false }, 'STOPPED AT G3'], ['integrityOk missing is STOPPED AT G3', 1, { ...good1, integrityOk: undefined }, 'STOPPED AT G3'], ['integrityOk the string true is STOPPED AT G3', 1, { ...good1, integrityOk: 'true' }, 'STOPPED AT G3'],
    ['look 3 is NO VERDICT', 3, good1, 'NO VERDICT'], ['look 0 is NO VERDICT', 0, good1, 'NO VERDICT'], ['a null measurement is NO VERDICT', 1, null, 'NO VERDICT'],
  ]
  const dbad = drows.filter(([, look, m, want]) => { let g; try { g = dec(look, m).verdict } catch (e) { g = 'THREW' } return g !== want }).map(r => r[0])
  t(`rule decide(): ${drows.length} input rows`, dbad.length === 0, `wrong: ${dbad.join('; ')}`)
  eq('rule stopVerdict: stops 1 and 2 stop, 3 and 4 are NO VERDICT', [1, 2, 3, 4].map(score.stopVerdict), ['STOPPED AT G3', 'STOPPED AT G3', 'NO VERDICT', 'NO VERDICT'])
  const bads = [0, -1, 1.5, NaN, '2', undefined].filter(b => { try { score.stopVerdict(b); return true } catch { return false } })
  t('rule stopVerdict throws on a non-positive-integer count', bads.length === 0, `did not throw: ${bads.map(String).join(', ')}`)
  return out
}

// ---- main ----
async function load(over = {}) {
  const get = async n => import(`${path.join(DIR, over[n] || MODS[n])}${over[n] ? '?' + Date.now() + Math.random() : ''}`.replace(/^/, 'file://'))
  return { score: await get('score'), run: await get('run'), independent: await get('independent') }
}
const MUTANTS = [
  // the scorer
  ['score', 'clustering by leg instead of by tie', "sums.set(l.tieId, (sums.get(l.tieId) ?? 0) + (D[i] - m))", "sums.set(l.id, (sums.get(l.id) ?? 0) + (D[i] - m))"],
  ['score', 'the clustered SE not divided by n', "reduce((s, v) => s + v * v, 0)) / n\n", "reduce((s, v) => s + v * v, 0)) / 1\n"],
  ['score', 'the z sign flipped', "z: se > 0 ? m / se : NaN, zIid", "z: se > 0 ? -m / se : NaN, zIid"],
  ['score', 'the cells swapped', "l.leg === k + 1 ? i : -1", "l.leg === 2 - k ? i : -1"],
  ['score', 'every leg read as a first leg', "const second = e.previousLegEventId !== null && e.previousLegEventId !== undefined", "const second = false"],
  ['score', 'goals for and against swapped in the table', "h.gf += e.rowHome; h.ga += e.rowAway; a.gf += e.rowAway; a.ga += e.rowHome", "h.gf += e.rowAway; h.ga += e.rowHome; a.gf += e.rowHome; a.ga += e.rowAway"],
  ['score', 'a win worth 2 points', "if (e.rowHome > e.rowAway) h.pts += 3; else if (e.rowHome < e.rowAway) a.pts += 3;", "if (e.rowHome > e.rowAway) h.pts += 2; else if (e.rowHome < e.rowAway) a.pts += 3;"],
  ['score', 'rating weights swapped', "W.gd * (t.gf - t.ga) / t.g + W.gf * t.gf / t.g", "W.gf * (t.gf - t.ga) / t.g + W.gd * t.gf / t.g"],
  ['score', 'a scheduled league-phase match counted', "e.stage !== RULE.leaguePhaseBundle.stage || e.status !== 'finished'", "e.stage !== RULE.leaguePhaseBundle.stage"],
  ['score', 'S not renormalised', "return [H / tot, D / tot, A / tot]", "return [H, D, A]"],
  ['score', 'S attack and defence constants swapped', "c.cAtt * Math.log(al(h) / c.mu0) + c.cDef * Math.log(de(a) / c.mu0)", "c.cDef * Math.log(al(h) / c.mu0) + c.cAtt * Math.log(de(a) / c.mu0)"],
  ['score', 'S away mean uses the home constant', "Math.exp(c.muA + c.cAtt", "Math.exp(c.muH + c.cAtt"],
  ['score', 'the target taken from the away side', "const y = resultCode(e.rowHome, e.rowAway)", "const y = resultCode(e.rowAway, e.rowHome)"],
  ['score', 'finals kept among the legs', "if (e.stage === 'final') { finals.push(rec); continue }", "if (e.stage === 'final' && false) { finals.push(rec); continue }"],
  ['score', 'the minimum played not enforced', "h.g < need || a.g < need", "false"],
  ['score', 'the slope\'s home-win coded as the away win', "legs.map(l => (l.y === 0 ? 1 : 0)), RULE.slopeMaxIter", "legs.map(l => (l.y === 2 ? 1 : 0)), RULE.slopeMaxIter"],
  ['score', 'the base rate counts over 235', "RULE.baseCounts.map(c => c / RULE.baseN)", "RULE.baseCounts.map(c => c / 235)"],
  ['score', 'the table also counts matches of another competition (league id ignored)', "const row = (lg, id, name) => { if (!out.has(lg))", "const row = (lg0, id, name) => { const lg = 0; if (!out.has(lg))"],
  // the runner
  ['run', 'a1 sha and byte count not compared', "kSha === X.ko.sha256 && ctx.koBytes.length === X.ko.bytes", "true"],
  ['run', 'a2 counts not compared', "kev.length === X.ko.events && legs.length === X.ko.legs && finals.length === X.ko.finals && second.length === X.ko.secondLegs", "true"],
  ['run', 'a3 swapped teams not required', "p.homeTeamId === e.awayTeamId && p.awayTeamId === e.homeTeamId", "true"],
  ['run', 'a4 unfinished events allowed', "notFinished.length === 0, `${kev.length", "true, `${kev.length"],
  ['run', 'a5 the ninety field not compared', "!e.ninety || e.ninety.home !== e.rowHome || e.ninety.away !== e.rowAway", "false"],
  ['run', 'b1 league counts not compared', "other === 0 && Object.entries(X.lp.events).every(([k, n]) => perLeague[k] === n)", "true"],
  ['run', 'b2 club count not compared', "Object.keys(X.lp.events).every(k => clubs[k] === X.lp.clubsPerCompetition)", "true"],
  ['run', 'b3 games per club not compared', "if (r.g !== X.lp.gamesPerClub[k]) wrongG.push", "if (false) wrongG.push"],
  ['run', 'b4 the recorded sha not compared', "m[1] === lSha && ", ""],
  ['run', 'b4 the recorded byte count not compared', "Number(m[2]) === ctx.lpBytes.length && ", ""],
  ['run', 'c the minimum played not required', "if (!r || r.g < X.K) lacking.push", "if (!r) lacking.push"],
  ['run', 'd the recorded hash not compared', "rm[1] === ruleBlockSha256 && rc.blockSha256 === ruleBlockSha256", "true"],
  ['run', 'd the block at the commit not compared', "&& rc.blockSha256 === ruleBlockSha256", ""],
  ['run', 'e the runner not required', "ctx.onRunner === true && ", ""],
  ['run', 'e the accounted files not counted', "(ctx.precede || []).length === (X.precedeCount ?? 6) && ", ""],
  ['run', 'e a late file not refused', "late.length === 0, `onRunner", "true, `onRunner"],
  ['run', 'f a disagreement not stopping the run', "if (!f.ok) return { look: 1, verdict: stopVerdict(stops)", "if (false) return { look: 1, verdict: stopVerdict(stops)"],
  ['run', 'f the tolerance not applied', "Math.abs(a - b) <= tol", "true"],
  ['run', 'a failed G3 check still scoring', "if (failed.length) return { look: 1,", "if (false) return { look: 1,"],
  // Look 2
  ['run', 'Look 2 pools only the 2025-26 legs', "const rep = reportOf(a.legs.concat(b.legs), a.finals.concat(b.finals))", "const rep = reportOf(a.legs, a.finals)"],
  ['run', 'Look 2 applies the Look 1 bar', "const d = verdictOf(2, rep.U, true)", "const d = verdictOf(1, rep.U, true)"],
  ['run', 'Look 2 a failed G3 check still scoring', "if (failed.length) return { look: 2,", "if (false) return { look: 2,"],
  ['run', 'Look 2 f a disagreement not stopping the run', "if (!f.ok) return { look: 2,", "if (false) return { look: 2,"],
  ['run', 'Look 2 the 2025-26 checks dropped', "const c1 = integrityChecks(p1.ko, p1.lp, { ...ctx, expect: X1 })", "const c1 = []"],
  ['run', 'Look 2 the 2024-25 pair checked against the 2025-26 bytes and record', "{ ...ctx, koBytes: ctx.ko2Bytes, lpBytes: ctx.lp2Bytes, lpCommitMessage: ctx.lp2CommitMessage, expect: X2 }", "{ ...ctx, expect: X2 }"],
  ['run', 'Look 2 d and e made again for the 2024-25 pair', ".filter(c => !/^[de] /.test(c.id))", ".filter(c => true)"],
  ['run', 'Look 2 the knockout record accepted for any path', "const usable = !!koRec && koRec.path === paths.ko", "const usable = !!koRec"],
  ['run', 'Look 2 the knockout record not compared', "sha256: usable ? koRec.sha256 : 'no usable record line in the data commit message'", "sha256: counts.ko.sha256"],
  ['run', 'g the two seasons may share a season id', " || [...a][0] === [...b][0]) badSeason.push", ") badSeason.push"],
  ['run', 'g a season may carry several season ids', "a.size !== 1 || b.size !== 1 || ", ""],
  ['run', 'h shared event ids allowed', "clash.length === 0, clash.length ?", "true, clash.length ?"],
  ['run', 'i Look 1\'s verdict not required', "l1.verdict === LOOK2.look1Verdict && ", ""],
  ['run', 'i a stopped Look 1 allowed', "l1.stopped === false && ", ""],
  ['run', 'i the rule block not compared', " && !!l1.rule && l1.rule.blockSha256 === ruleBlockSha256", ""],
  ['run', 'i the look number not compared', "l1.look === 1 && ", ""],
  ['run', 'Look 2 the nine accounted files not required', "const n = ctx.precedeCount ?? LOOK2.precedeCount", "const n = 6"],
  ['independent', 'every season scored with the first season\'s tables', "legs(ko, tables(lpEventSets[k])).legs", "legs(ko, tables(lpEventSets[0])).legs"],
  // the independent module
  ['independent', 'clustering by leg', "byTie.set(l.tie, (byTie.get(l.tie) || 0) + d[k] - dbar)", "byTie.set(k, (byTie.get(k) || 0) + d[k] - dbar)"],
  ['independent', 'the SE not divided by n', "const se = Math.sqrt(acc) / n", "const se = Math.sqrt(acc)"],
  ['independent', 'the draw share off', "const pH = (1 - C.share) / (1 + Math.exp(-(gap + C.home) / C.scale))", "const pH = (1 - C.share) / (1 + Math.exp(-(gap - C.home) / C.scale))"],
  ['independent', 'S not normalised', "/ total\n  return [sum((i, j) => i > j)", "/ 1\n  return [sum((i, j) => i > j)"],
  ['independent', 'the slope tolerance loosened', "if (Math.sqrt(sq(s0) + sq(s1)) < C.slopeStepTol)", "if (Math.sqrt(sq(s0) + sq(s1)) < 1e-3)"],
  ['independent', 'a draw worth no point', "r.pts += w ? 3 : d ? 1 : 0", "r.pts += w ? 3 : d ? 0 : 0"],
  ['independent', 'finals kept among the legs', "if (e.stage === 'final') { fin.push(rec); continue }", "if (e.stage === 'final' && false) { fin.push(rec); continue }"],
  ['independent', 'the weights swapped', "(r.pts + C.wGd * (r.gf - r.ga) + C.wGf * r.gf) / r.g", "(r.pts + C.wGf * (r.gf - r.ga) + C.wGd * r.gf) / r.g"],
]

const cleanStale = () => { for (const n of fs.readdirSync(DIR)) if (n.startsWith('.mut-')) fs.rmSync(path.join(DIR, n), { force: true }) }
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  cleanStale()
  const base = await suite(await load()), failed = base.filter(r => !r.ok)
  for (const r of base) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  (' + r.detail + ')'}`)
  console.log(`PART 1: ${base.length - failed.length} PASS, ${failed.length} FAIL`)
  if (failed.length) { console.log('PART 2 not run: a mutant run on a red baseline would be meaningless.'); process.exit(1) }
  let caught = 0, bad = 0
  for (const [mod, name, a, b] of MUTANTS) {
    const file = path.join(DIR, MODS[mod]), src = fs.readFileSync(file, 'utf8'), n = src.split(a).length - 1
    if (n !== 1) { bad++; console.log(`ANCHOR NOT UNIQUE (${n}): ${mod}: ${name}`); continue }
    const sib = SIB(MODS[mod]); fs.writeFileSync(sib, src.replace(a, b))
    try {
      const res = await suite(await load({ [mod]: path.basename(sib) })), red = res.filter(r => !r.ok)
      if (red.length) { caught++; console.log(`CAUGHT  ${mod}: ${name}  (first: ${red[0].name.slice(0, 90)})`) } else { bad++; console.log(`NOT CAUGHT  ${mod}: ${name}`) }
    } catch (e) { caught++; console.log(`CAUGHT (threw)  ${mod}: ${name}  (${String(e.message).slice(0, 80)})`) } finally { fs.rmSync(sib, { force: true }) }
  }
  console.log(`PART 2: ${caught} of ${MUTANTS.length} mutants CAUGHT, ${bad} problem(s)`)
  process.exit(bad ? 1 : 0)
}
