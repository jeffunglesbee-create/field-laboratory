#!/usr/bin/env node
// THE PIPELINE'S FILE-LEVEL STEPS for Candidate E (outbox/forecast-candidate-e-uefa-2026-11-29.mjs, RULE_COMMIT 753cb846, RULE block sha256 229772fb...2624).
// Nothing here scores, fits or decides: scoring is scripts/uefa-candidate-e-run.mjs --mode score on the pinned scripts/uefa-candidate-e-score.mjs, the decision is the rule's own gateDecision, the independent
// implementation is scripts/uefa-candidate-e-independent.mjs. This file only reads and writes files around them, with no network, so a workflow step and a check can both run it.
//
//   state       what the gate needs to know, from the files alone: the history bundle (exactly one, checked against its own commit's recorded sha256 and against the history's own checks), the stop and repair records,
//               whether the result is committed, and the decision the rule's gateDecision would give if the forward bundle were complete (so a run knows whether to look at the forward data at all).
//   combine     history + forward -> the single season-keyed file the independent scorer reads (what the runner builds in memory).
//   recompute   the independent implementation on that file against the committed result; writes the record whose `agrees` the verdict stands on.
//   synthesize  REHEARSAL ONLY: gives every forward-dated league-phase event SYNTHETIC scores (seeded, deterministic) and marks the bundle and every such row, so the pipeline can run end to end with no real forward outcome read.
//   tamper-frozen REHEARSAL ONLY (the stop scenario): one frozen score +1 in a rehearsal bundle, so the gate says RUN and the scorer stops at E4(f). Refuses any bundle that is not a rehearsal bundle.
//   stop-record the text of a STOPPED AT E4 (counts and check names only).
//
//   node scripts/uefa-candidate-e-pipeline.mjs state --today YYYY-MM-DD [--outbox outbox] [--github-output FILE] [--no-git]
//   node scripts/uefa-candidate-e-pipeline.mjs combine --history H --forward F --out O
//   node scripts/uefa-candidate-e-pipeline.mjs recompute --history H --forward F --result R --out O
//   node scripts/uefa-candidate-e-pipeline.mjs synthesize --in I --out O [--seed N]
//   node scripts/uefa-candidate-e-pipeline.mjs stop-record --log L --out O --checkout SHA --stamp S
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RULE, LABELS, gateDecision, ruleBlockSha256, leaguePhaseRows } from './uefa-candidate-e-score.mjs'
import { scoreIndependent } from './uefa-candidate-e-independent.mjs'
import { historyChecks } from './uefa-candidate-e-data.mjs'

export const RESULT_FILE = 'forecast-candidate-e-uefa-result-2026-11-29.json'
export const RECOMPUTE_FILE = 'forecast-candidate-e-uefa-recompute-2026-11-29.json'
export const FORWARD_FILE = 'uefa-candidate-e-forward-2026-27.json'
export const HISTORY_RE = /^uefa-candidate-e-history-[A-Za-z0-9._-]+\.json$/
export const STOP_RE = /^forecast-candidate-e-uefa-stop-\d{8}T\d{6}Z\.txt$/
export const REPAIR_RE = /^forecast-candidate-e-uefa-repair-\d{8}T\d{6}Z\.txt$/
export const sha256 = b => createHash('sha256').update(b).digest('hex')

/** The files of the outbox that the gate reads, by name. Exactly one history bundle is allowed: an ambiguous history is an error, not a guess. */
export function scanOutbox(dir) {
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : []
  return {
    history: names.filter(n => HISTORY_RE.test(n)).sort(),
    stops: names.filter(n => STOP_RE.test(n)).sort(),
    repairs: names.filter(n => REPAIR_RE.test(n)).sort(),
    resultCommitted: names.includes(RESULT_FILE),
    forwardCommitted: names.includes(FORWARD_FILE),
    recomputeCommitted: names.includes(RECOMPUTE_FILE),
  }
}

/** `bundle sha256: <hex> <bytes> bytes <path>` and `scoring sha256: <hex>` from the message of the commit that ADDED `file` (git log --diff-filter=A). Null fields when absent. */
export function pinsOf(file, { git = (args) => execFileSync('git', args, { encoding: 'utf8' }) } = {}) {
  let msg = ''
  try { msg = git(['log', '--diff-filter=A', '--format=%B', '-1', '--', file]) } catch { msg = '' }
  const bundle = new RegExp(`^bundle sha256: ([0-9a-f]{64}) (\\d+) bytes ${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').exec(msg)
  const scoring = /^scoring sha256: ([0-9a-f]{64})$/m.exec(msg)
  return { bundleSha256: bundle ? bundle[1] : null, bytes: bundle ? Number(bundle[2]) : null, scoringSha256: scoring ? scoring[1] : null, message: msg }
}

/** The gate's inputs from the files. `today` is a UTC day. Returns { ok, errors, ... } and never throws on a bad history: the caller decides whether that is loud. */
export function stateOf({ today, outbox = 'outbox', checkGit = true, pins = pinsOf }) {
  const scan = scanOutbox(outbox)
  const errors = []
  const out = { today, history: '', historyCount: scan.history.length, stops: scan.stops.length, repairs: scan.repairs.length, verdictCommitted: scan.resultCommitted, recomputeNeeded: scan.resultCommitted && scan.forwardCommitted && !scan.recomputeCommitted, scoringSha256: '', decisionIfComplete: '', errors }
  if (scan.history.length > 1) errors.push(`more than one history bundle (${scan.history.join(', ')}): a repaired history must replace the old file, not sit beside it`)
  if (scan.history.length === 1) {
    const file = path.join(outbox, scan.history[0])
    const bytes = fs.readFileSync(file)
    let parsed = null
    try { parsed = JSON.parse(bytes.toString('utf8')) } catch (e) { errors.push(`${file} is not JSON: ${String(e.message).slice(0, 80)}`) }
    if (parsed !== null) {
      const sr = parsed.seasonRows
      if (sr === null || typeof sr !== 'object' || !RULE.seasons.filter(s => s !== RULE.testSeason).every(s => Array.isArray(sr[s]))) errors.push(`${file} has no seasonRows for every history season`)
      else {
        const hc = historyChecks(sr)
        for (const c of hc.checks) if (!c.ok) errors.push(`history check failed: ${c.name} (${c.detail})`)
      }
    }
    if (checkGit) {
      const p = pins(file.split(path.sep).join('/'))
      if (p.bundleSha256 === null) errors.push(`${file}: the commit that added it does not record 'bundle sha256: <hex> <bytes> bytes <path>'`)
      else if (p.bundleSha256 !== sha256(bytes)) errors.push(`${file}: sha256 ${sha256(bytes)} is not the one its commit recorded (${p.bundleSha256})`)
      if (p.scoringSha256 === null) errors.push(`${file}: the commit that added it does not record 'scoring sha256: <hex>'`)
      else out.scoringSha256 = p.scoringSha256
    }
    if (errors.length === 0) out.history = file.split(path.sep).join('/')
  }
  // the decision the rule's own function gives if the forward data turned out complete: only then is it worth looking at the forward data
  out.decisionIfComplete = gateDecision(today, { historyReady: out.history !== '', verdictCommitted: out.verdictCommitted, stops: out.stops, repairs: out.repairs, allClubsOnN: true })
  out.ok = errors.length === 0
  return out
}

/** The one season-keyed file the independent scorer reads: the history's seasons and the forward bundle's rows as the test season (what `--mode score` builds in memory). */
export function combine(history, forward) {
  const hist = history.seasonRows ?? history
  return { seasonRows: { ...hist, [RULE.testSeason]: forward.rows ?? forward } }
}

const close = (a, b, tol) => (a === null || b === null ? a === b : Math.abs(a - b) <= tol)
/** The independent implementation against the committed result. The verdict, the number of forward matches, the three constants (exactly) and z, the three fold z, slope and its standard error (to RULE.independentTol). */
export function recompute(seasonRowsFile, result) {
  const mine = scoreIndependent(seasonRowsFile.seasonRows ?? seasonRowsFile, { integrityOk: true })
  const tol = RULE.independentTol
  const st = result.stats ?? {}
  const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const compared = {
    verdict: { independent: mine.verdict, result: result.verdict, equal: mine.verdict === result.verdict },
    nForward: { independent: mine.nForward, result: st.n ?? null, equal: mine.nForward === (st.n ?? null) },
    constants: { independent: mine.constants, result: result.constants ?? null, equal: ['home', 'scale', 'share'].every(k => result.constants != null && mine.constants[k] === result.constants[k]) },
    z: { independent: mine.z, result: finite(st.z), equal: close(mine.z, finite(st.z), tol) },
    slope: { independent: mine.slope, result: finite(st.slope), equal: close(mine.slope, finite(st.slope), tol) },
    slopeSE: { independent: mine.slopeSE, result: finite(st.slopeSE), equal: close(mine.slopeSE, finite(st.slopeSE), tol) },
    folds: (mine.folds ?? []).map((f, i) => ({ name: f.name, independent: finite(f.z), result: finite(st.folds?.[i]?.z), nameEqual: f.name === st.folds?.[i]?.name, equal: f.name === st.folds?.[i]?.name && close(finite(f.z), finite(st.folds?.[i]?.z), tol) })),
  }
  const agrees = compared.verdict.equal && compared.nForward.equal && compared.constants.equal && compared.z.equal && compared.slope.equal && compared.slopeSE.equal && compared.folds.length === LABELS.length && compared.folds.every(f => f.equal)
  return { schema: 'uefa-candidate-e-recompute-v1', ruleBlockSha256: result.ruleBlockSha256 ?? null, tolerance: tol, agrees, compared }
}

// ---- rehearsal ---------------------------------------------------------------------------------------------------------------------------------------------------
const fnv1a = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 } return h >>> 0 }
const mulberry32 = seed => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** REHEARSAL: every row dated on or after the rule's forwardFrom, of a main competition, gets seeded synthetic scores and the status STATUS_FULL_TIME; each is flagged `synthetic: true` and the bundle `rehearsal: true`.
 *  Rows before forwardFrom (the frozen part) are returned untouched. A row that already carries a real score on or after forwardFrom is REFUSED (the rehearsal must never hold a real forward outcome). */
export function synthesize(bundle, { seed = 20261130 } = {}) {
  const from = RULE.forward.forwardFrom
  const labels = new Set(LABELS)
  let n = 0
  const rows = bundle.rows.map(r => {
    if (r.date < from || !labels.has(r.sport)) return r
    if ((r.home_score !== null && r.home_score !== undefined) || (r.away_score !== null && r.away_score !== undefined)) throw new Error(`REFUSED: a forward-dated row (${r.espn_event_id}, ${r.date}) already carries a score; the rehearsal must start from a blind bundle`)
    const rng = mulberry32(fnv1a(`${seed}:${r.espn_event_id}`))
    const goals = mean => Math.min(5, Math.floor(-Math.log(1 - rng()) * mean))
    n++
    const { completed, ...rest } = r
    return { ...rest, home_score: goals(1.5), away_score: goals(1.2), status: 'STATUS_FULL_TIME', synthetic: true }
  })
  return { ...bundle, rehearsal: true, syntheticRows: n, syntheticFrom: from, seed, what: `REHEARSAL, NOT A RESULT: ${bundle.what} The ${n} rows dated ${from} or later carry SYNTHETIC scores (seed ${seed}), flagged synthetic: true.`, rows }
}

/** REHEARSAL, stop scenario: changes ONE FROZEN score, the home score of the first league-phase main-competition match dated on or before the freeze, by +1, in a REHEARSAL bundle. The gate's own integrity does not compare the
 *  frozen part, so the gate still says RUN, while the scorer's E4(f) finds one mismatch and STOPS: the only way a gate that says RUN can be followed by STOPPED AT E4. It REFUSES any bundle that does not say `rehearsal: true`, so
 *  a real forward bundle can never be tampered with by it, and a bundle with no frozen league-phase row. */
export function tamperFrozen(bundle) {
  if (bundle === null || typeof bundle !== 'object' || bundle.rehearsal !== true) throw new Error('REFUSED: only a rehearsal bundle may be tampered with (the bundle does not say rehearsal: true)')
  const target = leaguePhaseRows(bundle.rows).rows.find(r => r.date <= RULE.forward.frozenThrough)
  if (target === undefined) throw new Error('REFUSED: the bundle has no frozen league-phase row to tamper with')
  const id = String(target.espn_event_id)
  const rows = bundle.rows.map(r => (String(r.espn_event_id) === id ? { ...r, home_score: Number(r.home_score) + 1 } : r))
  return { ...bundle, tamperedFrozen: id, what: `${bundle.what} TAMPERED (stop scenario): the home score of frozen event ${id} is one higher than ESPN's, so E4(f) must stop.`, rows }
}

/** The text of a STOPPED AT E4: the check lines of the runner's log (PASS / FAIL / VERDICT lines carry counts and names only), the checkout and the stamp. */
export function stopRecord({ log, checkout, stamp }) {
  const lines = log.split('\n').filter(l => /^(PASS|FAIL)\s|^VERDICT: /.test(l))
  return [`STOPPED AT E4 (Candidate E, RULE block sha256 ${ruleBlockSha256}), ${stamp}`, `checkout ${checkout}`, '', ...lines, '',
    'The forward bundle was NOT committed and no score was computed. The gate now reads stops > repairs and says WAIT until a repair record',
    `(outbox/forecast-candidate-e-uefa-repair-<UTC stamp>.txt, committed by a person after the cause is found and fixed) is committed. A third stop is NO VERDICT (RULE.repairsMax ${RULE.repairsMax}).`, ''].join('\n')
}

// ------------------------------------------------------------------------------------------------------------------------------------------------------------
const arg = (argv, k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'))
/** The command line, with the arguments as a parameter so a check can drive it in process. Returns the exit status; an error thrown by a step is a message and status 1, not a stack. */
export function cli(argv) {
  try { return run(argv) } catch (e) { console.error(`ERROR: ${e && e.message ? e.message : e}`); return 1 }
}
function run(argv) {
  const cmd = argv[0]
  if (cmd === 'state') {
    const today = arg(argv, '--today')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today ?? '')) { console.error('state needs --today YYYY-MM-DD'); return 2 }
    const st = stateOf({ today, outbox: arg(argv, '--outbox') ?? 'outbox', checkGit: !argv.includes('--no-git') })
    console.log(JSON.stringify(st, null, 1))
    const go = arg(argv, '--github-output')
    if (go) fs.appendFileSync(go, [`history=${st.history}`, `history_count=${st.historyCount}`, `stops=${st.stops}`, `repairs=${st.repairs}`, `verdict_committed=${st.verdictCommitted}`, `recompute_needed=${st.recomputeNeeded}`, `scoring_sha256=${st.scoringSha256}`, `decision_if_complete=${st.decisionIfComplete}`, `state_ok=${st.ok}`].join('\n') + '\n')
    if (!st.ok) { console.error(`STATE ERRORS:\n  ${st.errors.join('\n  ')}`); return 1 }
    return 0
  }
  if (cmd === 'combine') {
    const h = arg(argv, '--history'), f = arg(argv, '--forward'), o = arg(argv, '--out')
    if (!h || !f || !o) { console.error('combine needs --history --forward --out'); return 2 }
    fs.writeFileSync(o, JSON.stringify(combine(readJson(h), readJson(f))) + '\n')
    return 0
  }
  if (cmd === 'recompute') {
    const h = arg(argv, '--history'), f = arg(argv, '--forward'), r = arg(argv, '--result'), o = arg(argv, '--out')
    if (!h || !f || !r || !o) { console.error('recompute needs --history --forward --result --out'); return 2 }
    const rec = recompute(combine(readJson(h), readJson(f)), readJson(r))
    const bytes = { history: fs.readFileSync(h), forward: fs.readFileSync(f), result: fs.readFileSync(r) }
    const record = { ...rec, inputs: { historySha256: sha256(bytes.history), forwardSha256: sha256(bytes.forward), resultSha256: sha256(bytes.result) } }
    fs.writeFileSync(o, JSON.stringify(record, null, 1) + '\n')
    console.log(`independent recompute: agrees=${record.agrees} verdict ${record.compared.verdict.independent} (result ${record.compared.verdict.result}), z ${record.compared.z.independent} (result ${record.compared.z.result}), n ${record.compared.nForward.independent}`)
    return 0
  }
  if (cmd === 'synthesize') {
    const i = arg(argv, '--in'), o = arg(argv, '--out')
    if (!i || !o) { console.error('synthesize needs --in --out'); return 2 }
    const res = synthesize(readJson(i), { seed: Number(arg(argv, '--seed') ?? 20261130) })
    fs.writeFileSync(o, JSON.stringify(res, null, 1) + '\n')
    console.log(`REHEARSAL: ${res.syntheticRows} forward-dated rows now carry synthetic scores (seed ${res.seed}); frozen rows untouched`)
    return 0
  }
  if (cmd === 'tamper-frozen') {
    const i = arg(argv, '--in'), o = arg(argv, '--out')
    if (!i || !o) { console.error('tamper-frozen needs --in --out'); return 2 }
    const res = tamperFrozen(readJson(i))
    fs.writeFileSync(o, JSON.stringify(res, null, 1) + '\n')
    console.log(`STOP SCENARIO: the home score of frozen event ${res.tamperedFrozen} is one higher; E4(f) must stop`)
    return 0
  }
  if (cmd === 'stop-record') {
    const l = arg(argv, '--log'), o = arg(argv, '--out'), c = arg(argv, '--checkout'), s = arg(argv, '--stamp')
    if (!l || !o || !c || !/^\d{8}T\d{6}Z$/.test(s ?? '')) { console.error('stop-record needs --log --out --checkout --stamp YYYYMMDDTHHMMSSZ'); return 2 }
    fs.writeFileSync(o, stopRecord({ log: fs.readFileSync(l, 'utf8'), checkout: c, stamp: s }))
    return 0
  }
  console.error('usage: node scripts/uefa-candidate-e-pipeline.mjs state|combine|recompute|synthesize|stop-record ...')
  return 2
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = cli(process.argv.slice(2))
