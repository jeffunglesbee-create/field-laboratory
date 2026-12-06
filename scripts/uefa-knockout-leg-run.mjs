#!/usr/bin/env node
// THE RUN TOOLING of the 2026-12-06 knockout-leg rule (outbox/forecast-knockout-leg-prereg-2026-12-06.mjs, whose RULE block is fixed by the commit its sha256 is recorded in). It is NOT part of the rule: it makes the G3 integrity checks, calls the
// pinned scoring (scripts/uefa-knockout-leg-score.mjs), runs the independent recomputation (scripts/uefa-knockout-leg-independent.mjs, a separate process that shares no code) and applies the rule's own decide() to the result.
//
// INTEGRITY FIRST. runLook() makes every G3 check before it scores. A failed check returns the failed checks and counts and NEVER an outcome-bearing number: the scoring is not called and nothing outcome-bearing is written.
// THIS BUILD RUNS LOOK 1 ONLY (the 132 legs of 2025-26). Look 2's G3 for the 2024-25 bundles is built only if Look 1 says CONTINUE TO LOOK 2 (its bundle's date list is not fixed by the rule; a request budget is measured first).
//
//   node scripts/uefa-knockout-leg-run.mjs --look 1 --ko data/uefa-knockout-bsd-2025-26.json --lp data/uefa-league-phase-bsd-2025-26.json --out outbox/uefa-knockout-leg-look1-result-<date>.json [--stops N]
//     (N = the number of G3 stops of this look so far, this one included; default 1). Exit 0 with a verdict, 3 when stopped at G3 or on an error.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RULE, RULE_FILE, ruleBlockSha256, MARKER_LINES, sha256, tablesOf, legsOf, reportOf, verdictOf, stopVerdict } from './uefa-knockout-leg-score.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
export const FILES = {
  score: 'scripts/uefa-knockout-leg-score.mjs', run: 'scripts/uefa-knockout-leg-run.mjs', independent: 'scripts/uefa-knockout-leg-independent.mjs',
  rule: path.relative(ROOT, RULE_FILE).split(path.sep).join('/'),
}

/** The expectations G3 holds a pair of bundles to; a test may pass its own through ctx.expect, the command line never does. */
export const defaultExpect = () => ({
  ko: { sha256: RULE.knockoutBundle.sha256, bytes: RULE.knockoutBundle.bytes, events: RULE.knockoutBundle.events, legs: RULE.knockoutBundle.legs, finals: RULE.knockoutBundle.finals, secondLegs: RULE.knockoutBundle.ties, path: RULE.knockoutBundle.path },
  lp: { path: RULE.leaguePhaseBundle.path, events: RULE.leaguePhaseBundle.events, gamesPerClub: RULE.leaguePhaseBundle.gamesPerClub, clubsPerCompetition: RULE.leaguePhaseBundle.clubsPerCompetition, stage: RULE.leaguePhaseBundle.stage },
  K: RULE.candidate.K, recomputeTol: RULE.recomputeTol,
})

const chk = (id, ok, detail) => ({ id, ok: ok === true, detail })

/** G3 (a) to (e) for one pair of bundles. Pure counts, names and ids; no score is used. (f), the independent agreement, is made by compareIndependent().
 *  ctx: { koBytes, lpBytes (Buffers read), lpCommitMessage (string|null), ruleCommit: { sha, message, blockSha256 } | null, onRunner, precede: [{ file, ok, detail }], expect? } */
export function integrityChecks(ko, lp, ctx) {
  const X = ctx.expect || defaultExpect(), out = []
  const kev = Array.isArray(ko && ko.events) ? ko.events : [], lev = Array.isArray(lp && lp.events) ? lp.events : []
  // (a) the knockout bundle
  const kSha = sha256(ctx.koBytes)
  out.push(chk('a1 knockout bundle sha256 and byte count equal the rule\'s', kSha === X.ko.sha256 && ctx.koBytes.length === X.ko.bytes, `sha256 ${kSha} (want ${X.ko.sha256}), ${ctx.koBytes.length} bytes (want ${X.ko.bytes})`))
  const finals = kev.filter(e => e.stage === 'final'), legs = kev.filter(e => e.stage !== 'final'), second = legs.filter(e => e.previousLegEventId !== null && e.previousLegEventId !== undefined)
  out.push(chk('a2 knockout bundle counts', kev.length === X.ko.events && legs.length === X.ko.legs && finals.length === X.ko.finals && second.length === X.ko.secondLegs, `events ${kev.length} (want ${X.ko.events}), legs ${legs.length} (want ${X.ko.legs}), finals ${finals.length} (want ${X.ko.finals}), second legs ${second.length} (want ${X.ko.secondLegs})`))
  const byId = new Map(kev.map(e => [e.id, e]))
  const linked = second.filter(e => { const p = byId.get(e.previousLegEventId); return p && p.homeTeamId === e.awayTeamId && p.awayTeamId === e.homeTeamId })
  out.push(chk('a3 every second leg has its first leg present with the teams swapped', linked.length === second.length, `${linked.length} of ${second.length}`))
  const notFinished = kev.filter(e => e.status !== 'finished')
  out.push(chk('a4 every knockout event finished', notFinished.length === 0, `${kev.length - notFinished.length} of ${kev.length} finished`))
  const badNinety = kev.filter(e => !e.ninety || e.ninety.home !== e.rowHome || e.ninety.away !== e.rowAway)
  out.push(chk('a5 the bundle\'s ninety field equals its row score on every event', badNinety.length === 0, `${kev.length - badNinety.length} of ${kev.length}`))
  // (b) the league-phase bundle
  const lpe = lev.filter(e => e.stage === X.lp.stage && e.status === 'finished'), other = lev.length - lpe.length
  const perLeague = Object.fromEntries(Object.keys(X.lp.events).map(k => [k, lpe.filter(e => e.leagueId === Number(k)).length]))
  out.push(chk('b1 league-phase events per league, all finished, none of another stage', other === 0 && Object.entries(X.lp.events).every(([k, n]) => perLeague[k] === n), `per league ${JSON.stringify(perLeague)} (want ${JSON.stringify(X.lp.events)}), ${other} other`))
  const tables = tablesOf(lev)
  const clubs = Object.fromEntries(Object.keys(X.lp.events).map(k => [k, tables.get(Number(k)) ? tables.get(Number(k)).size : 0]))
  out.push(chk('b2 clubs per competition', Object.keys(X.lp.events).every(k => clubs[k] === X.lp.clubsPerCompetition), `${JSON.stringify(clubs)} (want ${X.lp.clubsPerCompetition} each)`))
  const wrongG = []
  for (const k of Object.keys(X.lp.events)) for (const [id, r] of (tables.get(Number(k)) || new Map())) if (r.g !== X.lp.gamesPerClub[k]) wrongG.push(`${k}/${id} ${r.name}: ${r.g}`)
  out.push(chk('b3 every club played the league phase\'s number of games', wrongG.length === 0, wrongG.length ? `${wrongG.length} club(s): ${wrongG.slice(0, 5).join('; ')}` : `all, ${JSON.stringify(X.lp.gamesPerClub)}`))
  const m = ctx.lpCommitMessage && /bundle sha256: ([0-9a-f]{64}) (\d+) bytes (\S+)/.exec(ctx.lpCommitMessage)
  const lSha = sha256(ctx.lpBytes)
  out.push(chk('b4 the league-phase data commit message records the bytes read', !!m && m[1] === lSha && Number(m[2]) === ctx.lpBytes.length && m[3] === X.lp.path, m ? `recorded ${m[1]} ${m[2]} bytes ${m[3]}; read ${lSha} ${ctx.lpBytes.length} bytes ${X.lp.path}` : 'no `bundle sha256: <hex> <bytes> bytes <path>` line in the commit message'))
  // (c) every club of every leg has a table row with g >= K
  const lacking = []
  for (const e of kev) for (const [side, id] of [['home', e.homeTeamId], ['away', e.awayTeamId]]) { const r = tables.get(e.leagueId) && tables.get(e.leagueId).get(id); if (!r || r.g < X.K) lacking.push(`event ${e.id} ${side} club ${id}: ${r ? r.g + ' played' : 'no row'}`) }
  out.push(chk('c every club of every knockout event has a table row with the minimum played', lacking.length === 0, lacking.length ? `${lacking.length}: ${lacking.slice(0, 5).join('; ')}` : `${kev.length * 2} club slots, all with a row`))
  // (d) the rule block against the commit that fixed it
  const rc = ctx.ruleCommit, rm = rc && /rule sha256 ([0-9a-f]{64})/.exec(rc.message)
  out.push(chk('d this block\'s sha256 equals the one recorded in the commit that fixed the version', !!rm && rm[1] === ruleBlockSha256 && rc.blockSha256 === ruleBlockSha256 && MARKER_LINES.begin === 1 && MARKER_LINES.end === 1, rc ? `block ${ruleBlockSha256}; commit ${rc.sha} records ${rm ? rm[1] : 'none'}; the block at that commit hashes ${rc.blockSha256}` : 'no commit found for the rule file'))
  // (e) the run is on a runner and every file it depends on precedes its checkout
  const late = (ctx.precede || []).filter(p => !p.ok)
  out.push(chk('e the run is on a runner and the scorer, runner, independent, both bundles and the rule each precede its checkout', ctx.onRunner === true && (ctx.precede || []).length === 6 && late.length === 0, `onRunner ${ctx.onRunner}; ${(ctx.precede || []).length - late.length} of ${(ctx.precede || []).length} precede${late.length ? '; not: ' + late.map(p => `${p.file} (${p.detail})`).join(', ') : ''}`))
  return out
}

const near = (a, b, tol) => (a === null || a === undefined || Number.isNaN(a) ? b === null || b === undefined || Number.isNaN(b) : typeof b === 'number' && Math.abs(a - b) <= tol)
/** G3 (f): an independent recomputation, sharing no code with the scorer, agrees on z, both cell z values, the slope and its SE (and on n and the number of ties). */
export function compareIndependent(U, ind, tol) {
  if (!ind || !ind.U) return chk('f independent recomputation agrees', false, 'there is no independent result')
  const I = ind.U, rows = [['n', U.n, I.n], ['ties', U.ties, I.ties], ['z', U.z, I.z], ['cell Leg 1 z', U.cells[0].z, I.cells[0].z], ['cell Leg 2 z', U.cells[1].z, I.cells[1].z], ['slope', U.slope, I.slope], ['slope SE', U.slopeSE, I.slopeSE]]
  const bad = rows.filter(([, a, b]) => !near(a, b, tol))
  return chk('f independent recomputation agrees to the tolerance on z, both cells, the slope and its SE', bad.length === 0, bad.length ? bad.map(([n, a, b]) => `${n}: scorer ${a}, independent ${b}`).join('; ') : `${rows.length} numbers within ${tol}`)
}

/** Look 1. Returns { verdict, checks, ... }; outcome-bearing numbers appear only when every check passed. independent: the independent script's parsed output, or null. */
export function runLook1(ko, lp, ctx, independent, stops = 1) {
  const checks = integrityChecks(ko, lp, ctx), failed = checks.filter(c => !c.ok)
  const tol = (ctx.expect || defaultExpect()).recomputeTol
  if (failed.length) return { look: 1, verdict: stopVerdict(stops), stopped: true, stops, checks, failed: failed.map(c => `${c.id}: ${c.detail}`) }
  const tables = tablesOf(lp.events), { legs, finals } = legsOf(ko.events, tables, '2025-26'), rep = reportOf(legs, finals)
  const f = compareIndependent(rep.U, independent, tol), all = checks.concat([f])
  if (!f.ok) return { look: 1, verdict: stopVerdict(stops), stopped: true, stops, checks: all, failed: [`${f.id}: ${f.detail}`] }
  const d = verdictOf(1, rep.U, true)
  return { look: 1, verdict: d.verdict, gateFailed: d.failed, stopped: false, checks: all, report: rep }
}

// ---- command line ----
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim()
export function gitContext(koPath, lpPath) {
  const head = git('rev-parse', 'HEAD')
  const files = [...Object.values(FILES), koPath, lpPath]
  const precede = files.map(f => {
    const dirty = git('status', '--porcelain', '--', f) !== ''
    const last = git('log', '-1', '--format=%H', '--', f)
    if (!last) return { file: f, ok: false, detail: 'never committed' }
    if (dirty) return { file: f, ok: false, detail: 'modified in the working tree' }
    if (last === head) return { file: f, ok: false, detail: 'its last commit is the run\'s checkout itself' }
    try { git('merge-base', '--is-ancestor', last, head); return { file: f, ok: true, detail: last.slice(0, 8) } } catch { return { file: f, ok: false, detail: `${last.slice(0, 8)} is not an ancestor of HEAD` } }
  })
  const first = git('log', '--diff-filter=A', '--format=%H', '--', FILES.rule).split('\n').filter(Boolean).pop() || null
  let ruleCommit = null
  if (first) {
    const blob = execFileSync('git', ['show', `${first}:${FILES.rule}`], { cwd: ROOT, encoding: 'utf8' })
    const lines = blob.split('\n'), b = lines.indexOf('// ==== RULE BEGIN'), e = lines.indexOf('// ==== RULE END')
    ruleCommit = { sha: first, message: git('log', '-1', '--format=%B', first), blockSha256: b >= 0 && e > b ? sha256(lines.slice(b, e + 1).join('\n')) : null }
  }
  return { precede, ruleCommit, lpCommitMessage: git('log', '-1', '--format=%B', '--', lpPath) || null, head, onRunner: process.env.GITHUB_ACTIONS === 'true' }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const argv = process.argv.slice(2), arg = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null }
    if (arg('--look') !== '1') throw new Error('only --look 1 is built (Look 2 is built if Look 1 says CONTINUE TO LOOK 2)')
    const koPath = arg('--ko') || RULE.knockoutBundle.path, lpPath = arg('--lp') || RULE.leaguePhaseBundle.path, outPath = arg('--out')
    if (!outPath) throw new Error('--out <result.json> is required')
    const koBytes = fs.readFileSync(path.resolve(ROOT, koPath)), lpBytes = fs.readFileSync(path.resolve(ROOT, lpPath))
    const g = gitContext(koPath, lpPath), ctx = { koBytes, lpBytes, lpCommitMessage: g.lpCommitMessage, ruleCommit: g.ruleCommit, onRunner: g.onRunner, precede: g.precede }
    const ko = JSON.parse(koBytes.toString('utf8')), lp = JSON.parse(lpBytes.toString('utf8'))
    const pre = integrityChecks(ko, lp, ctx).filter(c => !c.ok)
    let independent = null
    if (!pre.length) {
      const r = spawnSync(process.execPath, [path.join(ROOT, FILES.independent), '--ko', path.resolve(ROOT, koPath), '--lp', path.resolve(ROOT, lpPath)], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`the independent recomputation failed (exit ${r.status}): ${r.stderr.trim()}`)
      independent = JSON.parse(r.stdout)
    }
    const res = runLook1(ko, lp, ctx, independent, Number(arg('--stops') || 1))
    const fileSha = f => sha256(fs.readFileSync(path.join(ROOT, f)))
    const record = {
      rule: { file: FILES.rule, blockSha256: ruleBlockSha256, commit: g.ruleCommit && g.ruleCommit.sha }, checkout: g.head, ranAt: new Date().toISOString(), onRunner: g.onRunner,
      files: Object.fromEntries([...Object.values(FILES), koPath, lpPath].map(f => [f, fileSha(f)])), ...res, independent,
    }
    fs.writeFileSync(path.resolve(ROOT, outPath), JSON.stringify(record, null, 1) + '\n')
    console.log(`### ${res.verdict}  (look 1, checkout ${g.head.slice(0, 8)}, on a runner: ${g.onRunner})`)
    for (const c of res.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.id}: ${c.detail}`)
    if (res.stopped) { console.error(`STOPPED AT G3 (stop ${res.stops}): ${res.failed.length} check(s) failed; no outcome-bearing number was computed.`); process.exit(3) }
    const { U, S } = res.report, f = x => (typeof x === 'number' ? x.toFixed(6) : String(x))
    console.log(`U (gating): n ${U.n} legs in ${U.ties} ties; Brier ${f(U.brier)} against the base rate ${f(U.brierBase)}; mean D ${f(U.meanD)}; tie-clustered z ${f(U.z)} (iid z ${f(U.zIid)}; bar ${RULE.look1.z}); cells ${U.cells.map(c => `${c.name} n ${c.n} z ${f(c.z)}`).join(', ')}; home-win slope ${f(U.slope)} +/- ${f(U.slopeSE)}`)
    console.log(`S (reported, not gating): Brier ${f(S.brier)}; clustered z ${f(S.z)}; cells ${S.cells.map(c => `${c.name} z ${f(c.z)}`).join(', ')}; slope ${f(S.slope)} +/- ${f(S.slopeSE)}`)
    console.log(`observed shares (H, D, A) ${U.observed.map(f).join(', ')}; U mean predicted ${U.meanPredicted.map(f).join(', ')}; log loss U ${f(U.logLoss)} base ${f(U.logLossBase)}`)
    for (const p of res.report.perCompetition) console.log(`competition ${p.leagueId}: n ${p.n}, Brier U ${f(p.brierU)}, S ${f(p.brierS)}, base ${f(p.brierBase)}`)
    for (const p of res.report.perStage) console.log(`stage ${p.stage}: n ${p.n}, Brier U ${f(p.brierU)}, S ${f(p.brierS)}, base ${f(p.brierBase)}`)
    for (const p of res.report.finals) console.log(`final ${p.id} (${p.home} v ${p.away}, y ${p.y}): U ${p.pU.map(f).join('/')}, Brier U ${f(p.brierU)}, S ${f(p.brierS)}, base ${f(p.brierBase)}`)
    if (res.gateFailed && res.gateFailed.length) console.log(`gates not met: ${res.gateFailed.join(' | ')}`)
    console.log(`VERDICT ${res.verdict}`)
  } catch (e) { console.error(String(e && e.stack ? e.stack : e)); process.exit(3) }
}
