// The College Football done condition of the Night Owl CC-CMD, read on a runner.
//
// WHY THIS EXISTS. docs/CC-CMD-2026-11-26-night-owl-sport-label-predicates.md in jubilant-bassoon (Task 1) is
// closed by a count over ARCHIVE_DB `briefs`: Night Owl briefs for College Football written after the deploy must
// number at least three, and none may carry `xG`, `clean sheet`, or `goal` once the football phrases are taken
// out. Rounds 1 and 2 read the table with the Cloudflare D1 MCP tool. On 2026-12-14 that tool refused its sign-in
// (the owner has to renew it), and the standing rule is that what cannot run in the session runs on a runner.
//
// THE RUNNER'S DOOR is POST /d1/execute on the relay: credentialled, one statement, `briefs` on its table
// allow-list. That route also WRITES to production briefs, so this script is read-only by construction. `d1()`
// refuses anything that is not a single SELECT before it sends a byte, and --self-test proves the refusal with a
// stub that counts the requests it was sent.
//
// WHAT IT READS. Counts only. No statement selects `brief_text` as a column; every use of it sits inside an
// aggregate, and the self-test fails any result row that carries a key outside the allowed set.
//   L1  the label of every Night Owl brief written since the boundary, with a count and the latest stamp, so a
//       label change cannot make the count below read zero by looking for a label that is no longer stored
//       (the display label `College Football` matches no row; the stored label is `CFB`: round 2, 2026-12-07)
//   L2  the same, all time
//   A   the CC-CMD's re-run query as printed, with its lower bound passed as a parameter
//   A0  A with the lower bound moved to 2026-01-01: the positive control. It must find the old CFB briefs
//       (20 on 2026-12-07: xG 8, clean sheet 4, stripped goal 15, touchdown 0), or A cannot match anything
//   U   informational, not a gate: the three UEFA labels since the Task 2 deploy, with xG and possession
//       percentages (the predicates of round 2's Query B)
//
// THE VERDICT is the CC-CMD's own rule: PASS only if n >= 3 and xG = 0 and clean sheet = 0 and stripped goal = 0.
// A hit on xG or clean sheet is reported at any n, because one soccer-only phrase in a football brief is already
// the defect. Stripped goal > 0 with the other two at zero is REVIEW: a person reads the context of each hit
// (`goalpost` is fine), and this script does not select text to help, so that read is its own step.
//
// THE INSTRUMENT'S OWN CONTROLS, run in every live read and printed with the result (Rule 91):
//   the window is not empty; `CFB` is still a stored label; the control finds at least 20 old briefs and at least
//   one predicate fires on them; the two label lists agree with the two counts they bracket (two statements that
//   share no code must give the same number). Any control that fails makes the read NOT ESTABLISHED and the exit 1.
//
// Usage:  RELAY_SHARED_SECRET=... node scripts/night-owl-cfb-read.mjs
//         node --no-warnings scripts/night-owl-cfb-read.mjs --self-test      (Node 22: it opens an in-memory SQLite)

import { isMain, createChecks, finish } from './checks.mjs'

const RELAY = process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev'
const RELAY_SECRET = process.env.RELAY_SHARED_SECRET || ''
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

/** The deploy that taught College Football its own vocabulary: cc708b3, run 45906535731, complete 22:44:44Z. */
export const BOUNDARY = '2026-11-26 22:46:00'
/** The deploy that gave the six UEFA labels the soccer voice: 9e60640, live 12:21:08Z. */
export const UEFA_BOUNDARY = '2026-11-30 12:22:00'
/** The positive control's lower bound: before any CFB brief of the season. */
export const ALL_TIME_FROM = '2026-01-01 00:00:00'
export const FLOOR_N = 3
/** CFB briefs on 2026-12-07 (2026-09-12: 7, 2026-11-14: 13). Rows are not deleted, so the control may only grow. */
export const CONTROL_FLOOR_N = 20
export const UEFA_LABELS = ['UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League']
/** The only keys a result row may carry. A statement that starts selecting text fails the self-test on this. */
export const ALLOWED_KEYS = [
  'sport', 'n', 'latest', 'n_never_rewritten', 'xg', 'clean_sheet', 'touchdown', 'goal_raw', 'goal_stripped',
  'possession_pct', 'possession_word', 'first_created_at', 'last_created_at',
]

// ---- the statements. Every one is a single SELECT; a lower bound is always a bound parameter. -------------------

export const SQL_LABELS_SINCE =
  `SELECT sport, COUNT(*) AS n, MAX(created_at) AS latest FROM briefs WHERE brief_type = 'night_owl' AND created_at >= ? GROUP BY sport ORDER BY n DESC, sport`

export const SQL_LABELS_ALL =
  `SELECT sport, COUNT(*) AS n, MAX(created_at) AS latest FROM briefs WHERE brief_type = 'night_owl' GROUP BY sport ORDER BY n DESC, sport`

// The CC-CMD's printed query (jubilant-bassoon docs/CC-CMD-2026-11-26-night-owl-sport-label-predicates.md, "The re-run
// query for Task 1"), with `created_at >= '2026-11-26 22:46:00'` written as `created_at >= ?`.
export const SQL_CFB = `SELECT COUNT(*) AS n,
       SUM(CASE WHEN updated_at IS NULL OR updated_at = created_at THEN 1 ELSE 0 END) AS n_never_rewritten,
       SUM(CASE WHEN brief_text LIKE '%xG%' THEN 1 ELSE 0 END) AS xg,
       SUM(CASE WHEN LOWER(brief_text) LIKE '%clean sheet%' THEN 1 ELSE 0 END) AS clean_sheet,
       SUM(CASE WHEN LOWER(brief_text) LIKE '%touchdown%' THEN 1 ELSE 0 END) AS touchdown,
       SUM(CASE WHEN LOWER(brief_text) LIKE '%goal%' THEN 1 ELSE 0 END) AS goal_raw,
       SUM(CASE WHEN REPLACE(REPLACE(REPLACE(LOWER(brief_text),'field goal',''),'goal line',''),'goal-line','') LIKE '%goal%' THEN 1 ELSE 0 END) AS goal_stripped
FROM briefs WHERE brief_type = 'night_owl' AND sport = 'CFB' AND created_at >= ?`

// Round 2's Query B predicates, by label. `LIKE '%\%%' ESCAPE '\'` matches a literal percent sign.
export const SQL_UEFA = String.raw`SELECT sport, COUNT(*) AS n,
       SUM(CASE WHEN updated_at IS NULL OR updated_at = created_at THEN 1 ELSE 0 END) AS n_never_rewritten,
       SUM(CASE WHEN brief_text LIKE '%xG%' THEN 1 ELSE 0 END) AS xg,
       SUM(CASE WHEN LOWER(brief_text) LIKE '%possession%' AND brief_text LIKE '%\%%' ESCAPE '\' THEN 1 ELSE 0 END) AS possession_pct,
       SUM(CASE WHEN LOWER(brief_text) LIKE '%possession%' THEN 1 ELSE 0 END) AS possession_word,
       MIN(created_at) AS first_created_at, MAX(created_at) AS last_created_at
FROM briefs WHERE brief_type = 'night_owl' AND sport IN ('UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League') AND created_at >= ? GROUP BY sport ORDER BY sport`

// ---- the read-only door ------------------------------------------------------------------------------------------

/**
 * One SELECT, nothing else. `;` is refused outright, which also refuses a second statement; a statement that
 * does not start with SELECT (WITH included) is refused too, because none of ours needs one.
 */
export const isOneSelect = (sql) => typeof sql === 'string' && /^\s*SELECT\b/i.test(sql) && !sql.includes(';')

const redact = (s, secret) => (secret ? String(s).split(secret).join('***') : String(s))

/**
 * POST /d1/execute with one SELECT. Throws, never returns partial data: a read that cannot be made is a failure
 * and not a skip. `fetchImpl`, `relay` and `secret` are injectable so the self-test can drive the real code path.
 */
export async function d1(sql, params = [], { fetchImpl = fetch, relay = RELAY, secret = RELAY_SECRET } = {}) {
  if (!isOneSelect(sql)) throw new Error(`refused before sending: not a single SELECT statement (this read never writes): ${String(sql).slice(0, 60)}`)
  if (!secret) throw new Error('RELAY_SHARED_SECRET is not set. This read goes through POST /d1/execute, which is credentialled. Pass it from the workflow. Until then the table is unread, which is a failure and not a skip.')
  const r = await fetchImpl(`${relay}/d1/execute`, {
    method: 'POST',
    headers: { 'X-FIELD-Relay': secret, 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ sql, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(redact(`HTTP ${r.status}: ${t.slice(0, 200)}`, secret))
  let j
  try { j = JSON.parse(t) } catch { throw new Error(redact(`the answer is not JSON: ${t.slice(0, 200)}`, secret)) }
  if (j.success !== true || !Array.isArray(j.results)) throw new Error(redact(`unexpected answer shape: ${t.slice(0, 200)}`, secret))
  return j.results
}

// ---- the judgement (pure) ----------------------------------------------------------------------------------------

const num = (v) => (v === null || v === undefined ? 0 : Number(v))

/** The CC-CMD's rule. The text before the first colon is the verdict's code. */
export function verdictOf(a, floor = FLOOR_N) {
  const n = num(a?.n)
  if (!(n > 0)) return 'NOT READ: n = 0'
  if (num(a.xg) > 0 || num(a.clean_sheet) > 0) return 'FAIL: a soccer-only phrase (xG or clean sheet) is in a football brief'
  if (n < floor) return `NOT READ: n = ${n}, floor n >= ${floor}`
  if (num(a.goal_stripped) > 0) return 'REVIEW: stripped goal > 0 with xG and clean sheet at 0, read the context of each hit'
  return 'PASS'
}
export const verdictCode = (v) => String(v).split(':')[0]

const countFor = (rows, label) => num((rows ?? []).find(r => r.sport === label)?.n)

/**
 * The instrument's own controls, as {code, ok, detail}. A failed control makes the read NOT ESTABLISHED.
 * `a` and `a0` are the one-row answers of SQL_CFB for the window and for all time.
 */
export function controlsOf({ labelsSince, labelsAll, a, a0 }) {
  const cfbWindow = countFor(labelsSince, 'CFB')
  const cfbAll = countFor(labelsAll, 'CFB')
  const sinceTotal = (labelsSince ?? []).reduce((s, r) => s + num(r.n), 0)
  const fired = num(a0?.xg) + num(a0?.clean_sheet) + num(a0?.goal_stripped)
  return [
    { code: 'window-not-empty', ok: sinceTotal > 0, detail: `Night Owl briefs of any label since the boundary: ${sinceTotal}. At 0 the window is empty and any count below would be vacuous` },
    { code: 'label-stored', ok: cfbAll > 0, detail: `the stored label CFB has ${cfbAll} brief(s) all time. At 0 the label changed and the count below would read zero for want of a label` },
    { code: 'control-n', ok: num(a0?.n) >= CONTROL_FLOOR_N, detail: `the positive control found ${num(a0?.n)} CFB brief(s) all time, expected at least ${CONTROL_FLOOR_N} (rows are not deleted)` },
    { code: 'control-fires', ok: fired > 0, detail: `xG + clean sheet + stripped goal on the old CFB briefs: ${fired}. At 0 the predicates cannot match anything (2026-12-07: 8 + 4 + 15)` },
    { code: 'window-within-all-time', ok: num(a?.n) <= num(a0?.n), detail: `window n ${num(a?.n)} against all-time n ${num(a0?.n)}: the window cannot hold more than all time` },
    { code: 'window-agrees-with-labels', ok: num(a?.n) === cfbWindow, detail: `A counted ${num(a?.n)}, the label list counted ${cfbWindow} for CFB since the boundary: two statements, one number` },
    { code: 'all-time-agrees-with-labels', ok: num(a0?.n) === cfbAll, detail: `A0 counted ${num(a0?.n)}, the all-time label list counted ${cfbAll} for CFB: two statements, one number` },
  ]
}

export const FOOTBALL_LABEL = /^(CFB|CFL|NFL|AFL)$/

/** The manifest the live run prints and the owner's artifact is written from. Counts only. */
export function judge({ labelsSince, labelsAll, a, a0, u }, readAt = new Date().toISOString()) {
  const controls = controlsOf({ labelsSince, labelsAll, a, a0 })
  const problems = controls.filter(c => !c.ok)
  const uefaRows = new Map((u ?? []).map(r => [r.sport, r]))
  const uefa = UEFA_LABELS.map(l => uefaRows.get(l) ?? { sport: l, n: 0, n_never_rewritten: null, xg: null, possession_pct: null, possession_word: null, first_created_at: null, last_created_at: null })
  const verdict = problems.length ? `NOT ESTABLISHED: ${problems.map(p => p.code).join(', ')}` : verdictOf(a)
  return {
    what: 'Counts only, no brief text. ARCHIVE_DB (field-archive), table briefs, brief_type night_owl, read through POST /d1/execute by scripts/night-owl-cfb-read.mjs (read-only door: one SELECT per request).',
    read_at: readAt,
    boundary: BOUNDARY,
    night_owl_briefs_since_boundary: (labelsSince ?? []).reduce((s, r) => s + num(r.n), 0),
    labels_since_boundary: labelsSince,
    football_labels_since_boundary: (labelsSince ?? []).filter(r => FOOTBALL_LABEL.test(r.sport)),
    labels_all_time: labelsAll,
    query_a: { sport: 'CFB', created_at_from: BOUNDARY, ...a },
    control_all_time_cfb: { sport: 'CFB', created_at_from: ALL_TIME_FROM, ...a0 },
    uefa_informational: { created_at_from: UEFA_BOUNDARY, per_label: uefa },
    controls: controls.map(c => ({ code: c.code, ok: c.ok })),
    floor_n: FLOOR_N,
    verdict,
    problems: problems.map(p => ({ code: p.code, detail: p.detail })),
  }
}

/** The five statements, in order, through `q(sql, params) => rows`. */
export async function readAll(q) {
  const labelsSince = await q(SQL_LABELS_SINCE, [BOUNDARY])
  const labelsAll = await q(SQL_LABELS_ALL, [])
  const a = (await q(SQL_CFB, [BOUNDARY]))[0]
  const a0 = (await q(SQL_CFB, [ALL_TIME_FROM]))[0]
  const u = await q(SQL_UEFA, [UEFA_BOUNDARY])
  return { labelsSince, labelsAll, a, a0, u }
}

// ---- the self-test: a real SQL engine, an independent oracle, and the instrument made to fail on purpose ---------

// [brief_type, sport, created_at, updated_at, brief_text]
const FIXTURE = [
  ['night_owl', 'CFB', '2026-11-26 22:45:59', null, 'xG 2.1 and a clean sheet, a second before the boundary'],
  ['night_owl', 'CFB', '2026-11-26 22:46:00', null, 'Field goal wins it; goal line stand; goal-line push'],
  ['night_owl', 'CFB', '2026-11-28 03:00:00', '2026-11-28 03:00:00', 'Hosts lead on xG 1.4'],
  ['night_owl', 'CFB', '2026-11-28 03:10:00', '2026-11-28 09:00:00', 'A Clean Sheet for the defense'],
  ['night_owl', 'CFB', '2026-12-05 02:00:00', null, 'A touchdown pass seals it'],
  ['night_owl', 'CFB', '2026-12-05 02:05:00', null, 'The kick hit the goalpost and bounced away'],
  ['night_owl', 'CFB', '2026-12-12 02:10:00', null, 'FIELD GOAL from 41, then the GOAL LINE stand'],
  ['night_owl', 'NFL', '2026-12-06 01:00:00', null, 'xG and clean sheet in the wrong sport'],
  ['night_owl', 'cfb', '2026-12-06 01:00:00', null, 'xG under a lowercase label'],
  ['recap', 'CFB', '2026-12-06 01:00:00', null, 'xG in another brief type'],
  ['night_owl', 'UEFA Champions League', '2026-11-30 12:21:59', null, 'xG and possession 61% a second before the UEFA boundary'],
  ['night_owl', 'UEFA Europa Conference League', '2026-11-30 12:22:00', null, 'Possession 51% and xG 0.8, written at the stroke of the boundary'],
  ['night_owl', 'UEFA Champions League', '2026-12-02 21:00:00', null, 'Possession was 58% and xG 2.2'],
  ['night_owl', 'UEFA Champions League', '2026-12-02 21:05:00', '2026-12-03 01:00:00', 'They kept the possession for long spells'],
  ['night_owl', 'UEFA Europa League', '2026-12-03 21:05:00', null, 'A late goal settled it'],
  ['night_owl', 'EPL', '2026-12-06 15:00:00', null, 'xG 1.0 possession 40%'],
]

// The oracle shares no code and no engine with the SQL: plain JavaScript over the same rows.
const lower = (s) => s.toLowerCase()
const stripFootball = (s) => lower(s).split('field goal').join('').split('goal line').join('').split('goal-line').join('')
const nightOwl = (from) => FIXTURE.filter(r => r[0] === 'night_owl' && r[2] >= from)
const oracleCfb = (from) => {
  const r = nightOwl(from).filter(x => x[1] === 'CFB')
  const c = (f) => (r.length ? r.filter(f).length : null)
  return {
    n: r.length,
    n_never_rewritten: c(x => x[3] === null || x[3] === x[2]),
    xg: c(x => /xg/i.test(x[4])),
    clean_sheet: c(x => lower(x[4]).includes('clean sheet')),
    touchdown: c(x => lower(x[4]).includes('touchdown')),
    goal_raw: c(x => lower(x[4]).includes('goal')),
    goal_stripped: c(x => stripFootball(x[4]).includes('goal')),
  }
}
const oracleLabels = (from) => {
  const m = new Map()
  for (const r of nightOwl(from)) { const e = m.get(r[1]) ?? { sport: r[1], n: 0, latest: '' }; e.n++; if (r[2] > e.latest) e.latest = r[2]; m.set(r[1], e) }
  return [...m.values()].sort((x, y) => y.n - x.n || (x.sport < y.sport ? -1 : x.sport > y.sport ? 1 : 0))
}
const oracleUefa = (from) => {
  const out = []
  for (const l of UEFA_LABELS) {
    const r = nightOwl(from).filter(x => x[1] === l)
    if (!r.length) continue
    const c = (f) => r.filter(f).length
    out.push({
      sport: l, n: r.length,
      n_never_rewritten: c(x => x[3] === null || x[3] === x[2]),
      xg: c(x => /xg/i.test(x[4])),
      possession_pct: c(x => lower(x[4]).includes('possession') && x[4].includes('%')),
      possession_word: c(x => lower(x[4]).includes('possession')),
      first_created_at: r.map(x => x[2]).sort()[0],
      last_created_at: r.map(x => x[2]).sort().at(-1),
    })
  }
  return out.sort((x, y) => (x.sport < y.sport ? -1 : 1))
}

const plain = (rows) => JSON.parse(JSON.stringify(rows))
const same = (x, y) => JSON.stringify(plain(x)) === JSON.stringify(plain(y))

/** A mutation that must apply exactly once, or the mutant is not a mutant (a harness that says NOT CAUGHT with nothing applied is worse than none). */
export function mutate(sql, find, repl) {
  const parts = sql.split(find)
  if (parts.length !== 2) throw new Error(`mutation anchor must occur exactly once, found ${parts.length - 1}: ${find}`)
  return parts.join(repl)
}

async function selfTest() {
  const { DatabaseSync } = await import('node:sqlite')
  const { check, summarize } = createChecks()

  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE briefs (id INTEGER PRIMARY KEY, brief_type TEXT, sport TEXT, created_at TEXT, updated_at TEXT, brief_text TEXT)')
  const ins = db.prepare('INSERT INTO briefs (brief_type, sport, created_at, updated_at, brief_text) VALUES (?, ?, ?, ?, ?)')
  for (const r of FIXTURE) ins.run(...r)
  const sqlRows = (sql, params) => plain(db.prepare(sql).all(...params.slice(0, (sql.match(/\?/g) ?? []).length)))

  // 1. the statements, on a real SQL engine, against the oracle
  check('every statement is one SELECT', [SQL_LABELS_SINCE, SQL_LABELS_ALL, SQL_CFB, SQL_UEFA].every(isOneSelect), 'a statement the read-only door would refuse')
  check('L1: the labels since the boundary equal the oracle', same(sqlRows(SQL_LABELS_SINCE, [BOUNDARY]), oracleLabels(BOUNDARY)),
    `${JSON.stringify(sqlRows(SQL_LABELS_SINCE, [BOUNDARY]))} vs ${JSON.stringify(oracleLabels(BOUNDARY))}`)
  check('L2: the all-time labels equal the oracle', same(sqlRows(SQL_LABELS_ALL, []), oracleLabels('')), 'L2 differs from the oracle')
  check('A: the window query equals the oracle (n 6, one of each phrase, boundary row included)', same(sqlRows(SQL_CFB, [BOUNDARY]), [oracleCfb(BOUNDARY)]),
    `${JSON.stringify(sqlRows(SQL_CFB, [BOUNDARY]))} vs ${JSON.stringify([oracleCfb(BOUNDARY)])}`)
  check('A0: the all-time query equals the oracle (n 7)', same(sqlRows(SQL_CFB, [ALL_TIME_FROM]), [oracleCfb(ALL_TIME_FROM)]), 'A0 differs from the oracle')
  check('A: the fixture exercises what it claims (n 6, never rewritten 5, xg 1, clean sheet 1, touchdown 1, raw goal 3, stripped goal 1)',
    same(oracleCfb(BOUNDARY), { n: 6, n_never_rewritten: 5, xg: 1, clean_sheet: 1, touchdown: 1, goal_raw: 3, goal_stripped: 1 }), JSON.stringify(oracleCfb(BOUNDARY)))
  check('A over an empty window answers n 0 and NULL sums, which the verdict reads as NOT READ',
    same(sqlRows(SQL_CFB, ['2031-01-01 00:00:00']), [{ n: 0, n_never_rewritten: null, xg: null, clean_sheet: null, touchdown: null, goal_raw: null, goal_stripped: null }])
      && verdictCode(verdictOf(sqlRows(SQL_CFB, ['2031-01-01 00:00:00'])[0])) === 'NOT READ', 'an empty window did not read as NOT READ')
  check('U: the UEFA query equals the oracle (percent sign counted apart from the word)', same(sqlRows(SQL_UEFA, [UEFA_BOUNDARY]), oracleUefa(UEFA_BOUNDARY)),
    `${JSON.stringify(sqlRows(SQL_UEFA, [UEFA_BOUNDARY]))} vs ${JSON.stringify(oracleUefa(UEFA_BOUNDARY))}`)
  const keysOk = [sqlRows(SQL_LABELS_SINCE, [BOUNDARY]), sqlRows(SQL_LABELS_ALL, []), sqlRows(SQL_CFB, [BOUNDARY]), sqlRows(SQL_UEFA, [UEFA_BOUNDARY])]
    .every(rows => rows.every(r => Object.keys(r).every(k => ALLOWED_KEYS.includes(k))))
  check('no result row carries a key outside the counts-only set (brief_text is never a column)', keysOk, 'a statement selects a column outside ALLOWED_KEYS')
  // The key guard has to be able to fail on its own: a statement that selects text must be flagged BY THE GUARD, not only by the oracle comparison.
  const textSelecting = mutate(SQL_LABELS_SINCE, 'SELECT sport,', 'SELECT sport, brief_text,')
  check('the key guard flags a statement that selects text, and the allowed set does not name it',
    sqlRows(textSelecting, [BOUNDARY]).some(r => Object.keys(r).some(k => !ALLOWED_KEYS.includes(k))) && !ALLOWED_KEYS.includes('brief_text'), 'the counts-only guard let a text column through')

  // 2. each statement made wrong on purpose: every mutant must change an answer, and must still run
  const A = 'CFB window'
  const MUTANTS = [
    [A, SQL_CFB, "AND sport = 'CFB' ", '', 'the label predicate dropped'],
    [A, SQL_CFB, "brief_type = 'night_owl'", "brief_type = 'recap'", 'the brief type changed'],
    [A, SQL_CFB, 'created_at >= ?', 'created_at > ?', 'the boundary made exclusive'],
    [A, SQL_CFB, "LIKE '%xG%'", "LIKE '%xGx%'", 'the xG pattern broken'],
    [A, SQL_CFB, "'%clean sheet%'", "'%clean sheets%'", 'the clean sheet pattern broken'],
    [A, SQL_CFB, "'%touchdown%'", "'%touchdowns%'", 'the touchdown pattern broken'],
    [A, SQL_CFB, "LIKE '%goal%' THEN 1 ELSE 0 END) AS goal_raw", "LIKE '%goals%' THEN 1 ELSE 0 END) AS goal_raw", 'the raw goal pattern broken'],
    [A, SQL_CFB, "REPLACE(REPLACE(REPLACE(LOWER(brief_text),'field goal',''),'goal line',''),'goal-line','')", "REPLACE(REPLACE(LOWER(brief_text),'field goal',''),'goal line','')", 'the goal-line strip dropped'],
    [A, SQL_CFB, 'REPLACE(REPLACE(REPLACE(LOWER(brief_text)', 'REPLACE(REPLACE(REPLACE(brief_text', 'LOWER dropped from the strip (REPLACE is case-sensitive)'],
    [A, SQL_CFB, 'updated_at IS NULL OR updated_at = created_at', 'updated_at = created_at', 'never rewritten read as equal stamps only'],
    ['L1', SQL_LABELS_SINCE, "brief_type = 'night_owl'", "brief_type = 'recap'", 'the brief type changed'],
    ['L1', SQL_LABELS_SINCE, 'created_at >= ?', 'created_at > ?', 'the boundary made exclusive'],
    ['L1', SQL_LABELS_SINCE, ' AND created_at >= ?', '', 'the boundary dropped'],
    ['L1', SQL_LABELS_SINCE, 'ORDER BY n DESC, sport', 'ORDER BY sport', 'the order changed'],
    ['L1', SQL_LABELS_SINCE, 'SELECT sport,', 'SELECT sport, brief_text,', 'text selected as a column'],
    ['L2', SQL_LABELS_ALL, "brief_type = 'night_owl'", "brief_type = 'recap'", 'the brief type changed'],
    ['U', SQL_UEFA, 'created_at >= ?', 'created_at > ?', 'the boundary made exclusive'],
    ['U', SQL_UEFA, "'UEFA Europa League', ", '', 'a label dropped from the list'],
    ['U', SQL_UEFA, String.raw` AND brief_text LIKE '%\%%' ESCAPE '\'`, '', 'the percent sign requirement dropped'],
    ['U', SQL_UEFA, 'MIN(created_at)', 'MAX(created_at)', 'first read as last'],
    ['U', SQL_UEFA, "brief_text LIKE '%xG%'", "brief_text LIKE '%xGx%'", 'the xG pattern broken'],
  ]
  const verdictOfMutant = (kind, sql) => {
    const param = { 'CFB window': [BOUNDARY], L1: [BOUNDARY], L2: [], U: [UEFA_BOUNDARY] }[kind]
    const rows = sqlRows(sql, param)
    const oracle = { 'CFB window': [oracleCfb(BOUNDARY)], L1: oracleLabels(BOUNDARY), L2: oracleLabels(''), U: oracleUefa(UEFA_BOUNDARY) }[kind]
    const a0Differs = kind === 'CFB window' && !same(sqlRows(sql, [ALL_TIME_FROM]), [oracleCfb(ALL_TIME_FROM)])
    const keysBad = rows.some(r => Object.keys(r).some(k => !ALLOWED_KEYS.includes(k)))
    return !same(rows, oracle) || a0Differs || keysBad
  }
  const survivors = []
  let applied = 0
  for (const [kind, sql, find, repl, why] of MUTANTS) {
    let mutant
    try { mutant = mutate(sql, find, repl) } catch (e) { survivors.push(`${kind}: ${why}: NOT APPLIED (${e.message})`); continue }
    applied++
    let killed
    try { killed = verdictOfMutant(kind, mutant) } catch (e) { survivors.push(`${kind}: ${why}: the mutant did not run (${e.message})`); continue }
    if (!killed) survivors.push(`${kind}: ${why}: SURVIVED`)
  }
  check(`every statement mutant changes an answer: ${applied} of ${MUTANTS.length} applied exactly once, ${applied - survivors.length} of ${MUTANTS.length} killed`,
    survivors.length === 0 && applied === MUTANTS.length, survivors.join('; '))

  // 3. the verdict: each branch and each boundary, and the table able to tell a wrong rule from the right one
  const row = (n, xg, cs, gs) => ({ n, xg, clean_sheet: cs, goal_stripped: gs })
  const TABLE = [
    [row(0, null, null, null), 'NOT READ'], [row(1, 0, 0, 0), 'NOT READ'], [row(2, 0, 0, 0), 'NOT READ'], [row(3, 0, 0, 0), 'PASS'], [row(40, 0, 0, 0), 'PASS'],
    [row(5, 1, 0, 0), 'FAIL'], [row(5, 0, 1, 0), 'FAIL'], [row(1, 1, 0, 0), 'FAIL'], [row(2, 0, 1, 0), 'FAIL'],
    [row(3, 0, 0, 1), 'REVIEW'], [row(2, 0, 0, 1), 'NOT READ'], [row(5, 2, 2, 2), 'FAIL'],
  ]
  check('verdict: each branch and each boundary reads as the CC-CMD says', TABLE.every(([a, want]) => verdictCode(verdictOf(a)) === want),
    TABLE.filter(([a, want]) => verdictCode(verdictOf(a)) !== want).map(([a, want]) => `${JSON.stringify(a)} wanted ${want} got ${verdictOf(a)}`).join('; '))
  const WRONG = [
    ['floor n > 3', (a) => (num(a.n) > 3 && !num(a.xg) && !num(a.clean_sheet) && !num(a.goal_stripped) ? 'PASS' : 'NOT READ')],
    ['floor n >= 2', (a) => (num(a.n) >= 2 && !num(a.xg) && !num(a.clean_sheet) && !num(a.goal_stripped) ? 'PASS' : 'NOT READ')],
    ['clean sheet ignored', (a) => (num(a.n) >= 3 && !num(a.xg) && !num(a.goal_stripped) ? 'PASS' : 'FAIL')],
    ['xG ignored', (a) => (num(a.n) >= 3 && !num(a.clean_sheet) && !num(a.goal_stripped) ? 'PASS' : 'FAIL')],
    ['stripped goal ignored', (a) => (num(a.n) >= 3 && !num(a.xg) && !num(a.clean_sheet) ? 'PASS' : 'FAIL')],
    ['a hit below the floor read as NOT READ', (a) => (num(a.n) < 3 ? 'NOT READ' : verdictCode(verdictOf(a)))],
  ]
  const wrongNotCaught = WRONG.filter(([, f]) => TABLE.every(([a, want]) => verdictCode(f(a)) === want)).map(([name]) => name)
  check(`the verdict table can tell a wrong rule from the right one: ${WRONG.length - wrongNotCaught.length} of ${WRONG.length} wrong rules fail it`,
    wrongNotCaught.length === 0, `these wrong rules pass the table: ${wrongNotCaught.join(', ')}`)

  // 4. the instrument's controls: healthy inputs pass them, and each one trips on its own fault
  const healthy = () => ({
    labelsSince: [{ sport: 'NHL', n: 60, latest: '2026-12-13 03:00:00' }, { sport: 'CFB', n: 2, latest: '2026-12-12 02:10:00' }],
    labelsAll: [{ sport: 'NHL', n: 90, latest: '2026-12-13 03:00:00' }, { sport: 'CFB', n: 22, latest: '2026-12-12 02:10:00' }],
    a: { n: 2, n_never_rewritten: 2, xg: 0, clean_sheet: 0, touchdown: 1, goal_raw: 1, goal_stripped: 0 },
    a0: { n: 22, n_never_rewritten: 3, xg: 8, clean_sheet: 4, touchdown: 1, goal_raw: 15, goal_stripped: 15 },
    u: [],
  })
  const trips = (mut, code) => { const d = healthy(); mut(d); return controlsOf(d).filter(c => !c.ok).map(c => c.code).join() === code }
  check('controls: healthy inputs pass all seven', controlsOf(healthy()).every(c => c.ok), JSON.stringify(controlsOf(healthy()).filter(c => !c.ok)))
  const FAULTS = [
    // An empty window answers 0 to A as well, so the label list and the count agree and only the emptiness trips.
    ['an empty window', (d) => { d.labelsSince = []; d.a = { n: 0 } }, 'window-not-empty'],
    // The label gone leaves both counts at 0 and in agreement; what trips is the control that expects the old briefs.
    ['the label gone', (d) => { d.labelsSince = [{ sport: 'NHL', n: 60 }]; d.a = { n: 0 }; d.labelsAll = [{ sport: 'NHL', n: 90 }]; d.a0 = { n: 0, xg: 0, clean_sheet: 0, goal_stripped: 0 } }, 'label-stored,control-n,control-fires'],
    ['a control that finds too few old briefs', (d) => { d.a0 = { ...d.a0, n: 19 }; d.labelsAll = [{ sport: 'CFB', n: 19 }, { sport: 'NHL', n: 9 }]; }, 'control-n'],
    ['predicates that match nothing', (d) => { d.a0 = { ...d.a0, xg: 0, clean_sheet: 0, goal_stripped: 0 }; }, 'control-fires'],
    ['a window larger than all time', (d) => { d.a = { ...d.a, n: 30 }; d.labelsSince = [{ sport: 'CFB', n: 30 }]; }, 'window-within-all-time'],
    ['the window count and the label list disagreeing', (d) => { d.labelsSince = [{ sport: 'NHL', n: 60 }, { sport: 'CFB', n: 5 }]; }, 'window-agrees-with-labels'],
    ['the all-time count and the label list disagreeing', (d) => { d.labelsAll = [{ sport: 'NHL', n: 90 }, { sport: 'CFB', n: 21 }]; }, 'all-time-agrees-with-labels'],
  ]
  for (const [why, mut, code] of FAULTS) check(`controls: ${why} trips ${code}`, trips(mut, code), `the controls did not trip as ${code}`)
  const j = judge(healthy(), '2026-12-14T00:00:00.000Z')
  check('judge: a healthy read with n 2 is NOT READ, names the three UEFA labels at zero, and carries no text', verdictCode(j.verdict) === 'NOT READ' && j.uefa_informational.per_label.length === 3
    && j.uefa_informational.per_label.every(r => r.n === 0) && !JSON.stringify(j).includes('brief_text'), JSON.stringify(j).slice(0, 300))
  check('judge: a failed control makes the read NOT ESTABLISHED whatever A says', (() => { const d = healthy(); d.labelsSince = []; d.a = { n: 9, xg: 0, clean_sheet: 0, goal_stripped: 0 }; return verdictCode(judge(d).verdict) === 'NOT ESTABLISHED' })(), 'a broken instrument was allowed a verdict')

  // 5. the door: reads are sent, everything else is refused before a byte leaves
  const calls = []
  const writesSeen = []
  // The stub executes one SELECT and nothing else, so a door that stops refusing is a named failure below and can never touch the fixture.
  const stub = async (url, init) => {
    calls.push({ url, init })
    if (init.headers['X-FIELD-Relay'] !== 'test-secret') return new Response('unauthorized', { status: 401 })
    const body = JSON.parse(init.body)
    const sql = String(body.sql)
    if (!/^\s*SELECT\b/i.test(sql) || sql.includes(';')) {
      writesSeen.push(sql.slice(0, 40))
      return new Response(JSON.stringify({ ok: false, error: 'the stub runs one SELECT and nothing else' }), { status: 500 })
    }
    if (sql.includes('EXPLODE')) return new Response(JSON.stringify({ ok: false, error: 'boom test-secret' }), { status: 500 })
    if (sql.includes('SHAPE')) return new Response(JSON.stringify({ success: true, results: 'no' }), { status: 200 })
    return new Response(JSON.stringify({ success: true, results: sqlRows(sql, body.params ?? []), meta: {} }), { status: 200 })
  }
  const opts = { fetchImpl: stub, relay: 'https://relay.invalid', secret: 'test-secret' }
  // Anything the code under test throws becomes data here, so a broken part is a named FAIL line and never a crash of the self-test.
  const rejects = async (p) => { try { await p; return null } catch (e) { return String(e.message) } }
  const attempt = async (p) => { try { return { rows: await p } } catch (e) { return { threw: String(e.message) } } }
  const first = await attempt(d1('SELECT COUNT(*) AS n FROM briefs WHERE created_at >= ?', ['2000-01-01'], opts))
  check('door: a SELECT is sent as POST /d1/execute with the secret in X-FIELD-Relay and the answer comes back', first.rows?.[0]?.n === FIXTURE.length && calls.length === 1
    && calls[0].url === 'https://relay.invalid/d1/execute' && calls[0].init.method === 'POST' && calls[0].init.headers['X-FIELD-Relay'] === 'test-secret'
    && Array.isArray(JSON.parse(calls[0].init.body).params), JSON.stringify(first))
  const before = calls.length
  const refusals = await Promise.all(['DELETE FROM briefs', "INSERT INTO briefs (sport) VALUES ('x')", "UPDATE briefs SET sport = 'x'", 'DROP TABLE briefs', 'SELECT 1; DELETE FROM briefs',
    'WITH x AS (SELECT 1) SELECT * FROM x', '', '  update briefs set sport = 1', null].map(s => rejects(d1(s, [], opts))))
  check('door: nine writes and malformed statements are refused and not one request is sent', refusals.every(m => m && m.startsWith('refused before sending')) && calls.length === before && writesSeen.length === 0,
    `${calls.length - before} request(s) went out, the stub saw ${writesSeen.length} write(s): ${JSON.stringify(refusals)}`)
  check('door: no secret is refused before a request', /RELAY_SHARED_SECRET/.test(await rejects(d1('SELECT 1', [], { ...opts, secret: '' })) ?? '') && calls.length === before, 'a read went out without a credential')
  check('door: a wrong secret fails as HTTP 401', /HTTP 401/.test(await rejects(d1('SELECT 1', [], { ...opts, secret: 'wrong' })) ?? ''), 'a 401 was not an error')
  const boom = await rejects(d1('SELECT EXPLODE', [], opts))
  check('door: a 500 fails as HTTP 500 and the secret is not echoed', /HTTP 500/.test(boom ?? '') && !String(boom).includes('test-secret'), String(boom))
  check('door: an answer without a results array fails', /unexpected answer shape/.test(await rejects(d1('SELECT SHAPE', [], opts)) ?? ''), 'a malformed answer was accepted')

  // 6. end to end: the five statements through the door, against the fixture
  const e2e = await attempt(readAll((sql, params) => d1(sql, params, opts)))
  const read = e2e.rows ?? { labelsSince: [], labelsAll: [], a: {}, a0: {}, u: [] }
  const out = judge(read, '2026-12-14T00:00:00.000Z')
  check('end to end: five statements through the door read the fixture as the oracle does', !e2e.threw && calls.length === before + 3 + 5 && same(read.a, oracleCfb(BOUNDARY)) && same(read.a0, oracleCfb(ALL_TIME_FROM))
    && same(read.labelsSince, oracleLabels(BOUNDARY)) && same(read.u, oracleUefa(UEFA_BOUNDARY)), `requests ${calls.length - before}${e2e.threw ? `, threw ${e2e.threw}` : ''}`)
  check('end to end: the fixture holds one xG and one clean sheet in the window, so the verdict is FAIL, and the label controls pass on it except the old-brief floor', !e2e.threw && verdictCode(verdictOf(read.a)) === 'FAIL'
    && out.controls.find(c => c.code === 'control-n').ok === false && out.controls.find(c => c.code === 'window-agrees-with-labels').ok === true, JSON.stringify(out.controls))

  console.log(`self-test: ${MUTANTS.length} statement mutants, ${TABLE.length} verdict rows against ${WRONG.length} wrong rules, ${FAULTS.length} control faults, ${calls.length} requests to a stub`)
  finish(summarize())
}

// ---- the live read -----------------------------------------------------------------------------------------------

async function live() {
  const { check, summarize } = createChecks()
  let raw
  try { raw = await readAll((sql, params) => d1(sql, params)) }
  catch (e) {
    // A read that cannot be made is a failure, said once and by name; the exit is 1 and nothing below it runs on half an answer.
    check('the read completed: five SELECTs through POST /d1/execute', false, String(e.message))
    finish(summarize())
    return
  }
  const out = judge(raw)
  const c = out.query_a
  const f = (v) => (v === null || v === undefined ? 'NULL' : String(v))

  console.log(`=== night-owl-cfb-read  relay=${RELAY}  utc=${out.read_at} ===`)
  console.log(`statements: 5 SELECTs through POST /d1/execute; brief text columns selected: 0`)
  console.log(`\nL1 labels of Night Owl briefs created since ${BOUNDARY} (${out.labels_since_boundary.length} labels, ${out.night_owl_briefs_since_boundary} briefs)`)
  for (const r of out.labels_since_boundary) console.log(`  ${String(r.sport).padEnd(32)} n ${String(r.n).padStart(4)}  latest ${r.latest}`)
  console.log(`  football-code labels in the window: ${out.football_labels_since_boundary.length ? out.football_labels_since_boundary.map(r => `${r.sport} ${r.n}`).join(', ') : 'none'}`)
  console.log(`\nL2 labels all time (${out.labels_all_time.length})`)
  for (const r of out.labels_all_time) console.log(`  ${String(r.sport).padEnd(32)} n ${String(r.n).padStart(4)}  latest ${r.latest}`)
  console.log(`\nA  CFB created since ${BOUNDARY}: n ${f(c.n)}  never rewritten ${f(c.n_never_rewritten)}  xG ${f(c.xg)}  clean sheet ${f(c.clean_sheet)}  touchdown ${f(c.touchdown)}  goal raw ${f(c.goal_raw)}  goal stripped ${f(c.goal_stripped)}`)
  const k = out.control_all_time_cfb
  console.log(`A0 CFB all time (positive control): n ${f(k.n)}  never rewritten ${f(k.n_never_rewritten)}  xG ${f(k.xg)}  clean sheet ${f(k.clean_sheet)}  touchdown ${f(k.touchdown)}  goal raw ${f(k.goal_raw)}  goal stripped ${f(k.goal_stripped)}  (2026-12-07: n 20, xG 8, clean sheet 4, touchdown 0, stripped goal 15)`)
  console.log(`\nU  UEFA labels created since ${UEFA_BOUNDARY} (informational, not a gate)`)
  for (const r of out.uefa_informational.per_label) console.log(`  ${r.sport.padEnd(32)} n ${f(r.n)}  xG ${f(r.xg)}  possession% ${f(r.possession_pct)}  possession word ${f(r.possession_word)}  first ${f(r.first_created_at)}  last ${f(r.last_created_at)}`)

  console.log('\ncontrols (Rule 91: the read states what makes it more than a zero)')
  for (const ctl of controlsOf(raw)) check(`control ${ctl.code}`, ctl.ok, ctl.detail)
  const failed = summarize()
  console.log(`\nVERDICT: ${out.verdict}`)
  console.log(`coverage: 5 statements, ${out.night_owl_briefs_since_boundary} Night Owl briefs in the window across ${out.labels_since_boundary.length} labels, CFB window n ${f(c.n)} of all-time n ${f(k.n)}, floor n >= ${FLOOR_N}`)
  console.log('NIGHT_OWL_CFB_READ_JSON_BEGIN')
  console.log(JSON.stringify(out))
  console.log('NIGHT_OWL_CFB_READ_JSON_END')
  finish(failed)
}

if (isMain(import.meta.url)) {
  const run = process.argv.includes('--self-test') ? selfTest : live
  // An unexpected throw is a failure with a name, not a stack trace that a reader has to recognise as one.
  try { await run() } catch (e) { console.log(`FAIL  ${run.name} crashed: ${e.message}`); process.exitCode = 1 }
}
