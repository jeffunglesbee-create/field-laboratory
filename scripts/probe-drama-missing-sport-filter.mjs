#!/usr/bin/env node
// DRAMA-MISSING-SPORT-A: the deployed GET /archive/drama-missing?sport= filter, read live and judged row by row.
//
// WHERE IT COMES FROM. field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md, "Rulings of 2026-12-17" (owner: "2b"), item 1: a relay filter so that
// the client's backfill asks for the sports it can rebuild and the relay's cap of 20 is spent on those. The relay's own check (scripts/check-drama-missing-sport-filter.mjs, in
// that repository) runs the real handler over a SQL engine before every deploy. This probe asks the same questions of the DEPLOYED route, and of one thing that check cannot:
// the client's own request, built from the client's own list (scripts/client-drama-sports-lib.mjs reads src/legacy/field.js).
//
// WHY ITS ROW LEVEL CAN BE UNJUDGED (Rule 89, Rule 91). The route lists the finals the archive holds with no drama_peak yet. The relay's runner fills them within hours, so the
// list is often empty, and on an empty list a route that ignored `sport` returns exactly what a correct one does: nothing. On 2026-12-18 01:27Z the list held 0 rows (it had held
// 20 at 00:22Z), and a first live proof said PASS on every row-level case without having compared a single row. This probe cannot say that. It reads the unfiltered list twice,
// before the cases and after them; with no row in it, or with the two reads differing, the row level is NOT JUDGED, the exit is 2 and the output says why. Exit 0 means rows were
// compared and held.
//
// WHAT IS JUDGED, per request (every request is `limit=20`, the route's own cap):
//   P0, P1   no `sport`: 200 {ok:true, games:[...]}, at most 20 rows, each row exactly the eight columns the route selects, unique ids, dates never rising (newest first).
//   R1..R9   a malformed `sport` (empty, an empty element, a leading or trailing space, twice, 41 labels, 65 characters, a trailing comma): HTTP 400 {ok:false, error} whose
//            text opens with the route's own wording. Never a 200, never "all rows".
//   A1..A10  a well-formed `sport` (no row has it, MLB, EFL Cup, two labels, a label in lower case, a PREFIX of real labels, 40 labels, 64 characters, and the client's own
//            request): 200, the same shape rules, and every row's sport is one of the labels asked for, exactly (a case variant or a prefix is another label).
//   D1..D5   labels taken from the unfiltered rows themselves (first row's sport; with a label that matches nothing; the next sport; its letter case swapped; its
//            first characters), so the proof does not depend on a label list written in advance.
// With the row level judged, each rows case is also compared with the unfiltered list as SETS (ties on date have no defined order between two statements): below the cap the
// filtered answer is exactly the unfiltered rows whose sport was asked for; at the cap, every such row newer than the oldest date of the window must be present. A case
// "discriminates" when the unfiltered list holds a row of another sport, which a route that ignored `sport` would have returned.
//
// THE CAP, WHICH IS WHY THE FILTER EXISTS. At 20 unfiltered rows the cap-after-filter property (the filter is applied BEFORE the cap) is only judged when --d1-counts names
// how many NULL finals D1 holds per label, read at the same moment (a JSON object {label: count}; a label that is absent counts 0, which is the answer of a GROUP BY). Then
// every rows case must return min(20, the sum of its labels' counts) rows. Without it, an at-cap run is exit 2: the property was not judged.
//
// THE CONTROL, WHICH SHOWS THE JUDGE CAN FAIL ON REAL DATA. --control DIR reads three recordings of the route BEFORE it had a filter (the old route answered every `sport` with
// the same 20 rows: committed under outbox/) and requires this judge to turn A1 (a label no row has) and A2 (MLB) red on them. It reads no network.
//
// Exit codes: 0 every case judged and held, the row level included; 1 a case failed (each is named), or the control did not turn red; 2 nothing failed and the row level (or
// the cap property) was NOT JUDGED, or a request got no answer; 3 no verdict could be reached (usage, an unreadable file, the first read got no answer).
//
//   node scripts/probe-drama-missing-sport-filter.mjs --client-src FILE [--base URL] [--out DIR] [--d1-counts FILE]
//   node scripts/probe-drama-missing-sport-filter.mjs --control DIR
//   node scripts/probe-drama-missing-sport-filter.mjs --self-test
//
// --client-src is required and has no fallback: the client's request is a case, and a probe that guessed the list would be testing its own guess. It writes nothing but the
// artifacts under --out (a .json with every request and its answer, and the .log that was printed). It makes GET requests only, no credential, nothing to D1.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { clientSports } from './client-drama-sports-lib.mjs'

export const NAME = 'scripts/probe-drama-missing-sport-filter.mjs'
export const BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev'
export const ROUTE = '/archive/drama-missing'
export const CAP = 20
export const REFUSAL_PREFIX = '?sport= must be given once, as 1 to 40 exact sport labels'
export const ROW_KEYS = ['away', 'away_score', 'date', 'espn_event_id', 'home', 'home_score', 'id', 'sport']
const enc = encodeURIComponent
const HEAD = 'DRAMA-MISSING-SPORT-A: GET /archive/drama-missing?sport= read live and judged row by row'

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// The plan: which requests are made. Pure.
const LABELS_41 = Array.from({ length: 41 }, (_, i) => `Label${String(i + 1).padStart(2, '0')}`)
const LABELS_40 = LABELS_41.slice(0, 40)
const query = (labels) => `?limit=${CAP}&sport=${enc(labels.join(','))}`
const swapCase = (s) => [...s].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('')
const askable = (label) => typeof label === 'string' && label !== '' && label === label.trim() && label.length <= 64 && !label.includes(',')

export function plan(rows, clientLabels) {
  const rowsCase = (id, name, labels) => ({ id, name, query: query(labels), kind: 'rows', labels })
  const refused = (id, name, q) => ({ id, name, query: q, kind: 'refused' })
  const out = [
    refused('R1', 'sport= (empty)', `?limit=${CAP}&sport=`),
    refused('R2', 'sport=a,,b (an empty element)', `?limit=${CAP}&sport=a,,b`),
    refused('R3', 'a label with a leading space', `?limit=${CAP}&sport=${enc(' EFL Cup')}`),
    refused('R4', 'a label with a trailing space', `?limit=${CAP}&sport=${enc('EFL Cup ')}`),
    refused('R5', 'sport given twice', `?limit=${CAP}&sport=${enc('EFL Cup')}&sport=${enc('EFL League Two')}`),
    refused('R6', 'sport given twice, the second empty', `?limit=${CAP}&sport=${enc('EFL Cup')}&sport=`),
    refused('R7', '41 labels', query(LABELS_41)),
    refused('R8', 'a label of 65 characters', query(['L'.repeat(65)])),
    refused('R9', 'a trailing comma (an empty last element)', `?limit=${CAP}&sport=${enc('EFL Cup,')}`),
    rowsCase('A1', 'sport=NoSuchLabel (no row has it)', ['NoSuchLabel']),
    rowsCase('A2', 'sport=MLB', ['MLB']),
    rowsCase('A3', 'sport=EFL Cup', ['EFL Cup']),
    rowsCase('A4', 'sport=EFL Cup,EFL League Two', ['EFL Cup', 'EFL League Two']),
    rowsCase('A5', 'sport=UEFA Europa Conference League', ['UEFA Europa Conference League']),
    rowsCase('A6', 'sport=efl cup (labels are exact: lower case is another label)', ['efl cup']),
    rowsCase('A7', 'sport=EFL (a prefix of real labels is not a label)', ['EFL']),
    rowsCase('A8', '40 labels of 7 characters (the limit itself is allowed)', LABELS_40),
    rowsCase('A9', 'one label of 64 characters (the limit itself is allowed)', ['L'.repeat(64)]),
    rowsCase('A10', "the client's request: limit=20 and the labels of DRAMA_BACKFILL_SPORTS", clientLabels),
  ]
  const sports = [...new Set(rows.map((r) => r.sport))]
  if (sports.length && askable(sports[0])) {
    const s1 = sports[0]
    out.push(rowsCase('D1', `sport=${s1} (the sport of the first unfiltered row)`, [s1]))
    out.push(rowsCase('D2', `sport=${s1},NoSuchLabel`, [s1, 'NoSuchLabel']))
    if (sports.length > 1 && askable(sports[1])) out.push(rowsCase('D3', `sport=${sports[1]} (the next sport in the unfiltered list)`, [sports[1]]))
    if (swapCase(s1) !== s1) out.push(rowsCase('D4', `sport=${swapCase(s1)} (the first sport with its letter case swapped)`, [swapCase(s1)]))
    if (s1.length > 1) out.push(rowsCase('D5', `sport=${s1.slice(0, -1)} (the first sport without its last character)`, [s1.slice(0, -1)]))
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// The judge. Pure: it reads a recording (what was asked and what came back) and nothing else.
const parse = (resp) => { try { return JSON.parse(resp.text) } catch { return undefined } }
const rowsOf = (resp) => { const j = resp && resp.status === 200 ? parse(resp) : undefined; return j && j.ok === true && Array.isArray(j.games) ? j.games : null }
const objects = (rows) => rows.every((r) => r !== null && typeof r === 'object' && !Array.isArray(r))
const idList = (rows) => rows.map((r) => r.id).sort()
const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function rowProblems(games, labels) {
  const p = []
  if (games.length > CAP) p.push(`${games.length} rows, over the cap of ${CAP}`)
  const notObjects = games.filter((g) => g === null || typeof g !== 'object' || Array.isArray(g))
  if (notObjects.length) return [...p, `${notObjects.length} row(s) are not objects`]
  const keyed = games.filter((g) => !sameList(Object.keys(g).sort(), ROW_KEYS))
  if (keyed.length) p.push(`${keyed.length} row(s) do not carry exactly the columns ${ROW_KEYS.join(',')} (first: ${Object.keys(keyed[0]).sort().join(',')})`)
  const ids = games.map((g) => g.id)
  if (new Set(ids).size !== ids.length) p.push('an id is listed twice')
  for (let i = 1; i < games.length; i++) {
    if (String(games[i].date) > String(games[i - 1].date)) { p.push(`dates rise at row ${i + 1} (${games[i - 1].date}, then ${games[i].date}): the route lists newest first`); break }
  }
  if (labels) {
    const foreign = games.filter((g) => !labels.includes(g.sport))
    if (foreign.length) p.push(`${foreign.length} row(s) of a sport that was not asked for (${[...new Set(foreign.map((g) => JSON.stringify(g.sport)))].slice(0, 4).join(', ')})`)
  }
  return p
}

function plainCase(id, name, resp) {
  if (!resp || resp.status === 0) return { id, name, verdict: 'NOT JUDGED', level: 'none', problems: [], why: `no answer (${(resp && resp.err) || 'no response'})` }
  const j = parse(resp)
  const games = rowsOf(resp)
  if (resp.status !== 200 || !games) return { id, name, verdict: 'FAIL', level: 'shape', problems: [`answered HTTP ${resp.status}${j === undefined ? ' with a body that is not JSON' : ` with ${JSON.stringify(Object.keys(j || {}))}`}, not 200 {ok:true,games:[...]}`] }
  const problems = rowProblems(games, null)
  return { id, name, verdict: problems.length ? 'FAIL' : 'PASS', level: 'shape', problems }
}

function refusedCase(c, resp) {
  if (!resp || resp.status === 0) return { id: c.id, name: c.name, verdict: 'NOT JUDGED', level: 'none', problems: [], why: `no answer (${(resp && resp.err) || 'no response'})` }
  const j = parse(resp)
  const problems = []
  if (resp.status !== 400) problems.push(`answered HTTP ${resp.status}, not 400`)
  if (!j || j.ok !== false) problems.push(`the body does not say ok:false (${resp.text.slice(0, 60)})`)
  else if (typeof j.error !== 'string' || !j.error.startsWith(REFUSAL_PREFIX)) problems.push(`the error text does not open with the route's wording: ${JSON.stringify(String(j.error).slice(0, 60))}`)
  return { id: c.id, name: c.name, verdict: problems.length ? 'FAIL' : 'PASS', level: 'shape', problems }
}

function rowLevelOf(rec) {
  const first = rowsOf(rec.a0)
  const last = rowsOf(rec.a0b)
  if (!first) return { judged: false, why: 'the first unfiltered read did not answer 200 {ok:true,games:[...]}' }
  if (!last) return { judged: false, why: 'the last unfiltered read did not answer 200 {ok:true,games:[...]}' }
  if (!objects(first) || !objects(last)) return { judged: false, why: 'an unfiltered read holds a row that is not an object' }
  if (first.length === 0) return { judged: false, why: 'the unfiltered list is empty, so a route that ignored sport would return the same (no) rows' }
  const a = idList(first)
  const b = idList(last)
  if (!sameList(a, b)) {
    const left = a.filter((x) => !b.includes(x)).length
    const entered = b.filter((x) => !a.includes(x)).length
    return { judged: false, why: `the unfiltered list changed while the cases ran (${left} left, ${entered} entered), so no per-label set is comparable; run again` }
  }
  return { judged: true, rows: first, atCap: first.length >= CAP, sports: new Set(first.map((r) => r.sport)).size, boundary: first.reduce((m, r) => (String(r.date) < m ? String(r.date) : m), '9999-99-99') }
}

function rowsCase(c, resp, rl, ctx) {
  if (!resp || resp.status === 0) return { id: c.id, name: c.name, verdict: 'NOT JUDGED', level: 'none', problems: [], why: `no answer (${(resp && resp.err) || 'no response'})` }
  const games = rowsOf(resp)
  if (!games) {
    const j = parse(resp)
    return { id: c.id, name: c.name, verdict: 'FAIL', level: 'shape', problems: [`answered HTTP ${resp.status}${j === undefined ? ' with a body that is not JSON' : ` with ${JSON.stringify(Object.keys(j || {}))}`}, not 200 {ok:true,games:[...]}`] }
  }
  const problems = rowProblems(games, c.labels)
  if (!objects(games)) return { id: c.id, name: c.name, verdict: 'FAIL', level: 'shape', problems }
  if (!rl.judged) return { id: c.id, name: c.name, verdict: problems.length ? 'FAIL' : 'PASS', level: 'shape', problems }
  const expected = rl.rows.filter((r) => c.labels.includes(r.sport))
  const got = new Set(games.map((g) => g.id))
  const wantIds = new Set(expected.map((r) => r.id))
  if (!rl.atCap) {
    const missing = expected.filter((r) => !got.has(r.id))
    const invented = games.filter((g) => !wantIds.has(g.id))
    if (missing.length) problems.push(`${missing.length} unfiltered row(s) of the asked sports are missing from the answer (${missing.slice(0, 3).map((r) => r.id).join(', ')})`)
    if (invented.length) problems.push(`${invented.length} row(s) are not in the unfiltered list, which holds every final still waiting (${invented.slice(0, 3).map((g) => g.id).join(', ')})`)
  } else {
    const missing = expected.filter((r) => String(r.date) > rl.boundary && !got.has(r.id))
    if (missing.length) problems.push(`${missing.length} row(s) of the asked sports, newer than the oldest of the unfiltered window, are missing (${missing.slice(0, 3).map((r) => r.id).join(', ')})`)
  }
  let cap = 'none'
  if (ctx.d1Counts) {
    const total = c.labels.reduce((s, l) => s + (Number.isInteger(ctx.d1Counts[l]) ? ctx.d1Counts[l] : 0), 0)
    const want = Math.min(CAP, total)
    if (games.length !== want) problems.push(`D1 holds ${total} such final(s) waiting, so the answer must hold ${want}; it holds ${games.length}`)
    cap = total > expected.length ? 'exercised' : 'inside'
  }
  return { id: c.id, name: c.name, verdict: problems.length ? 'FAIL' : 'PASS', level: 'rows', problems, discriminates: rl.rows.some((r) => !c.labels.includes(r.sport)), cap }
}

/** The verdict on one recording: { exit, cases, rowLevel, counts, capProperty }. rec = { a0, a0b, plan, answers }, ctx = { d1Counts }. */
export function judge(rec, ctx = {}) {
  const rl = rowLevelOf(rec)
  const cases = [plainCase('P0', 'no sport, the first read', rec.a0), plainCase('P1', 'no sport, the last read', rec.a0b)]
  for (const c of rec.plan) cases.push(c.kind === 'refused' ? refusedCase(c, rec.answers[c.id]) : rowsCase(c, rec.answers[c.id], rl, ctx))
  const count = (v) => cases.filter((c) => c.verdict === v).length
  const counts = { total: cases.length, pass: count('PASS'), fail: count('FAIL'), notJudged: count('NOT JUDGED') }
  const rowCases = cases.filter((c) => c.level === 'rows')
  const discriminating = rowCases.filter((c) => c.discriminates).length
  let capProperty = 'not in play: the list is below the cap'
  if (rl.judged && rl.atCap) {
    if (!ctx.d1Counts) capProperty = 'NOT JUDGED: the unfiltered list is at the cap and no --d1-counts was given, so whether the cap is applied after the filter was not checked'
    else if (rowCases.some((c) => c.cap === 'exercised')) capProperty = `judged: ${rowCases.filter((c) => c.cap === 'exercised').length} case(s) have more rows waiting than the unfiltered window shows, and each answered with min(20, D1's count)`
    else capProperty = 'judged but not exercised: every label asked for has all its rows inside the unfiltered window, so the cap could not have cut one'
  }
  const rowLevel = { judged: rl.judged, why: rl.why, rows: rl.rows ? rl.rows.length : 0, sports: rl.sports || 0, atCap: !!rl.atCap, discriminating, rowsCases: rowCases.length }
  const capNotJudged = rl.judged && rl.atCap && !ctx.d1Counts
  let exit = 0
  if (counts.fail) exit = 1
  else if (!rl.judged || capNotJudged || counts.notJudged) exit = 2
  return { exit, cases, rowLevel, counts, capProperty }
}

/** The control: the three recordings of the route before it had a filter must turn A1 and A2 red. */
export function control(dir) {
  const read = (f) => { try { return { status: 200, text: fs.readFileSync(path.join(dir, f), 'utf8') } } catch (e) { return { err: `${path.join(dir, f)} cannot be read (${(e && e.code) || (e && e.message)})` } } }
  const files = { all: read('limit-40.json'), none: read('limit-40-sport-NoSuchLabel.json'), mlb: read('limit-40-sport-MLB.json') }
  const unreadable = Object.values(files).filter((f) => f.err).map((f) => f.err)
  if (unreadable.length) return { code: 3, lines: [HEAD, ...unreadable.map((u) => `VOID  ${u}`), 'control: VOID: the recordings could not be read'] }
  const rec = {
    a0: files.all, a0b: files.all, answers: { A1: files.none, A2: files.mlb },
    plan: [{ id: 'A1', name: 'sport=NoSuchLabel', kind: 'rows', labels: ['NoSuchLabel'] }, { id: 'A2', name: 'sport=MLB', kind: 'rows', labels: ['MLB'] }],
  }
  const out = judge(rec)
  const a1 = out.cases.find((c) => c.id === 'A1')
  const a2 = out.cases.find((c) => c.id === 'A2')
  const red = [a1, a2].filter((c) => c.verdict === 'FAIL').length
  const lines = [
    HEAD,
    `control: the route before it had a filter answered every sport with the same ${out.rowLevel.rows} rows (limit-40.json; ${out.rowLevel.sports} distinct sport(s), at the cap: ${out.rowLevel.atCap})`,
    ...[a1, a2].map((c) => `${c.verdict.padEnd(4)}  ${c.id} ${c.name}: ${c.problems.join('; ') || 'no problem found'}`),
    red === 2 ? 'control: the judge turns the old route red on 2 of 2 cases (A1, A2): it can fail on real data' : `control: BROKEN: the judge turned ${red} of 2 cases red on the old route's own answers, so a pass of it proves nothing`,
  ]
  return { code: red === 2 ? 0 : 1, lines }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// The report. Pure.
export function report(rec, out, meta = {}) {
  const lines = [HEAD, `base ${meta.base || '(not recorded)'}, read ${meta.at || '(not recorded)'}; the client's list: ${meta.clientLabels ? meta.clientLabels.length : '?'} labels`]
  const by = (p) => rec.plan.filter((c) => c.id.startsWith(p)).length
  lines.push(`requests: 2 unfiltered reads (before and after), ${by('R')} refusals, ${by('A')} fixed labels, ${by('D')} labels taken from the unfiltered rows`)
  for (const c of out.cases) {
    const tag = c.verdict === 'PASS' ? `PASS (${c.level})` : c.verdict
    lines.push(`${tag.padEnd(12)} ${c.id.padEnd(3)} ${c.name}${c.problems.length ? `: ${c.problems.join('; ')}` : ''}${c.why ? `: ${c.why}` : ''}`)
  }
  const rl = out.rowLevel
  lines.push(rl.judged
    ? `row level: JUDGED on ${rl.rows} unfiltered row(s) of ${rl.sports} sport(s)${rl.atCap ? ', at the cap of 20' : ', below the cap of 20'}; ${rl.rowsCases} labelled case(s) compared as sets, ${rl.discriminating} of them discriminate (the unfiltered list holds a row of another sport that a route ignoring sport would have returned)`
    : `row level: NOT JUDGED: ${rl.why}`)
  lines.push(`cap: ${out.capProperty}`)
  lines.push(`checked ${out.counts.total} of ${out.counts.total} cases: ${out.counts.pass} PASS, ${out.counts.fail} FAIL, ${out.counts.notJudged} NOT JUDGED`)
  lines.push('not covered: a label other than the ones named above; the order of rows tied on date; the 503 answer of a failed D1 read; a NULL-final count above 20 unless --d1-counts is given; a request the client does not make')
  lines.push(out.exit === 0 ? 'verdict: PASS: every case held and the row level was judged'
    : out.exit === 1 ? `verdict: FAIL: ${out.counts.fail} of ${out.counts.total} cases failed`
      : `verdict: PARTIAL: nothing failed and ${rl.judged ? (out.counts.notJudged ? 'a request got no answer' : 'the cap property was not judged') : 'the row level was NOT JUDGED'}; this is not a pass`)
  return lines
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// Transport and the run. `get(pathAndQuery)` returns { status, text, err }.
export function curlGet(base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-'))
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'body')
  return (pq) => {
    const args = ['-sS', '--max-time', '30', '-o', file, '-w', '%{http_code}']
    if (/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base)) args.push('--noproxy', '*')
    args.push(base + pq)
    fs.rmSync(file, { force: true })
    const r = spawnSync('curl', args, { encoding: 'utf8' })
    if (r.status !== 0) return { status: 0, text: '', err: (r.stderr || `curl exit ${r.status}`).trim().slice(0, 160) }
    return { status: Number(String(r.stdout).trim()) || 0, text: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '' }
  }
}

export function collect(get, clientLabels) {
  const a0 = get(`${ROUTE}?limit=${CAP}`)
  const first = rowsOf(a0)
  const planned = plan(first && objects(first) ? first : [], clientLabels)
  const answers = {}
  for (const c of planned) answers[c.id] = get(`${ROUTE}${c.query}`)
  const a0b = get(`${ROUTE}?limit=${CAP}`)
  return { a0, a0b, plan: planned, answers }
}

export function runLive({ base, clientLabels, d1Counts, get = curlGet(base), now = () => new Date().toISOString() }) {
  const startedAt = now()
  const rec = collect(get, clientLabels)
  const out = judge(rec, { d1Counts })
  const endedAt = now()
  const unreachable = rec.a0.status === 0
  const lines = report(rec, out, { base, at: startedAt, clientLabels })
  if (unreachable) lines.push(`no verdict: the first read got no answer (${rec.a0.err || 'no response'})`)
  const requests = [{ id: 'P0', pq: `${ROUTE}?limit=${CAP}`, ...rec.a0 }, ...rec.plan.map((c) => ({ id: c.id, pq: `${ROUTE}${c.query}`, ...rec.answers[c.id] })), { id: 'P1', pq: `${ROUTE}?limit=${CAP}`, ...rec.a0b }]
  return { code: unreachable ? 3 : out.exit, lines, artifact: { name: NAME, base, startedAt, endedAt, exit: unreachable ? 3 : out.exit, rowLevel: out.rowLevel, capProperty: out.capProperty, counts: out.counts, clientLabels, d1Counts: d1Counts || null, cases: out.cases, requests } }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// The stand-in route used by --self-test: the route as the relay's source reads, with one thing wrong at a time.
const ROUTE_REFUSAL = '?sport= must be given once, as 1 to 40 exact sport labels separated by commas, each 1 to 64 characters with no leading or trailing whitespace'
const R = (id, sport, date) => ({ id, sport, date, home: `H-${id}`, away: `A-${id}`, home_score: 1, away_score: 0, espn_event_id: `e${id}` })
const W9 = [R('a1', 'EPL', '2026-12-17'), R('a2', 'EFL Cup', '2026-12-17'), R('a3', 'EPL', '2026-12-16'), R('a4', 'UEFA Champions League', '2026-12-16'), R('a5', 'UEFA Champions League Qualifying', '2026-12-15'), R('a6', 'MLB', '2026-12-15'), R('a7', 'wnba', '2026-12-14')]
const W25 = [
  ...Array.from({ length: 20 }, (_, i) => R(`r${String(i + 1).padStart(2, '0')}`, 'EPL', new Date(Date.UTC(2026, 11, 17 - i)).toISOString().slice(0, 10))),
  ...Array.from({ length: 5 }, (_, i) => R(`r${String(i + 21)}`, 'EFL Cup', new Date(Date.UTC(2026, 10, 27 - i)).toISOString().slice(0, 10))),
]
const W20 = Array.from({ length: 20 }, (_, i) => R(`q${String(i + 1).padStart(2, '0')}`, 'EPL', new Date(Date.UTC(2026, 11, 17 - i)).toISOString().slice(0, 10)))
const CLIENT_FIXTURE = ['MLB', 'EPL', 'EFL Cup', 'UEFA Champions League', 'UEFA Champions League Qualifying', 'La Liga']

export function standIn(world, bug = {}) {
  let plainReads = 0
  const send = (status, body) => ({ status, text: JSON.stringify(body) })
  return (pq) => {
    const u = new URL(`http://stand-in${pq}`)
    const refuse = () => send(400, { ok: false, error: ROUTE_REFUSAL })
    const params = u.searchParams.getAll('sport')
    let rows = bug.moves && plainReads > 0 && params.length === 0 ? world.filter((r) => r.id !== 'a1') : world
    if (params.length === 0) plainReads += 1
    let limit = bug.dropLimit ? 1e9 : Math.min(20, parseInt(u.searchParams.get('limit')) || 5)
    let labels = null
    if (params.length && !bug.ignoreSport) {
      if (params.length > 1 && !bug.firstOfTwo) return refuse()
      labels = params[0].split(',')
      if (bug.paddingAccepted) labels = labels.map((l) => l.trim())
      if (bug.trailingCommaAccepted && labels.length > 1 && labels[labels.length - 1] === '') labels.pop()
      const tooMany = labels.length > (bug.noLabelLimit ? 99 : 40)
      const longest = bug.longLabelAccepted ? 1e9 : 64
      const empty = labels.some((l) => l === '')
      if (tooMany || labels.some((l) => l.length > longest || l !== l.trim()) || (empty && !(bug.emptyMeansAll && params[0] === ''))) return refuse()
      if (bug.emptyMeansAll && params[0] === '') labels = null
    }
    if (bug.listsEverything) labels = null
    const ordered = rows.slice().sort((a, b) => (a.date < b.date ? (bug.ascending ? -1 : 1) : a.date > b.date ? (bug.ascending ? 1 : -1) : 0))
    const matches = (r) => {
      if (bug.substring) return labels.some((l) => r.sport.toLowerCase().includes(l.toLowerCase()))
      if (bug.caseInsensitive) return labels.some((l) => r.sport.toLowerCase() === l.toLowerCase())
      return labels.includes(r.sport)
    }
    let out = bug.filterAfterCap ? ordered.slice(0, limit).filter((r) => !labels || matches(r)) : ordered.filter((r) => !labels || matches(r)).slice(0, limit)
    if (bug.phantomRow && labels) out = [...out, R('zz', labels[0], '2026-01-01')]
    if (bug.dropsNewest && labels && out.length) out = out.slice(1)
    if (bug.dropsRow && labels && out.length) out = out.slice(0, -1)
    if (bug.extraField) out = out.map((r) => ({ ...r, league: 'x' }))
    if (bug.missingField) out = out.map(({ espn_event_id: _drop, ...rest }) => rest)
    if (bug.duplicateRow && out.length) out = [out[0], ...out]
    if (bug.rowsAreStrings) out = out.map((r) => r.id)
    return send(200, bug.okMissing ? { games: out } : { ok: true, games: out })
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// --self-test. Each claim is named. Breaks of the route declare the cases they must turn red BEFORE the first run (Rule 90): the set is written here, from the plan and the
// worlds above, and a break is caught only when the judge's red set equals it exactly. W9: 7 rows of 6 sports, below the cap. W25: 25 rows, the 20 newest EPL and the 5 oldest EFL Cup.
const ALL_R = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9']
const ALL_A = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']
const ALL_D = ['D1', 'D2', 'D3', 'D4', 'D5']
const WITH_ROWS = ['A2', 'A3', 'A4', 'A10', 'D1', 'D2', 'D3']
const BREAKS = [
  ['ignoreSport', 'the route ignores sport, and validates nothing (the route before the filter)', W9, { ignoreSport: true }, [...ALL_R, ...ALL_A, ...ALL_D], 1],
  ['listsEverything', 'the route validates sport as the relay does and then lists every row regardless of the labels', W9, { listsEverything: true }, [...ALL_A, ...ALL_D], 1],
  ['caseInsensitive', 'a label matches in any letter case', W9, { caseInsensitive: true }, ['A6', 'D4'], 1],
  ['substring', 'a label matches as a substring, in any letter case (a LIKE)', W9, { substring: true }, ['A6', 'A7', 'D4', 'D5'], 1],
  ['emptyMeansAll', 'an empty sport lists every row', W9, { emptyMeansAll: true }, ['R1'], 1],
  ['paddingAccepted', 'a leading or trailing space is trimmed instead of refused', W9, { paddingAccepted: true }, ['R3', 'R4'], 1],
  ['firstOfTwo', 'sport given twice uses the first', W9, { firstOfTwo: true }, ['R5', 'R6'], 1],
  ['noLabelLimit', '41 labels are accepted', W9, { noLabelLimit: true }, ['R7'], 1],
  ['longLabelAccepted', 'a label of 65 characters is accepted', W9, { longLabelAccepted: true }, ['R8'], 1],
  ['trailingCommaAccepted', 'a trailing comma is dropped instead of refused', W9, { trailingCommaAccepted: true }, ['R9'], 1],
  ['extraField', 'every row carries one more column', W9, { extraField: true }, ['P0', 'P1', ...WITH_ROWS], 1],
  ['missingField', 'every row lacks the espn_event_id column', W9, { missingField: true }, ['P0', 'P1', ...WITH_ROWS], 1],
  ['dropsRow', 'a filtered answer leaves out its last row', W9, { dropsRow: true }, WITH_ROWS, 1],
  ['duplicateRow', 'the first row of every answer is listed twice', W9, { duplicateRow: true }, ['P0', 'P1', ...WITH_ROWS], 1],
  // The first run of this table read two sets wrong, both from the same oversight: the D cases are taken from the FIRST unfiltered read, so a route whose first read is unusable
  // asks none of them. okMissing: P0 has no ok field, so no D1 to D5 exist (declared 17, true 12). ascending: the first row listed is the oldest (a7, wnba, a single row), so D1 and
  // D2 ask for wnba and pass (declared A10, D1, D2, P0, P1; true A10, P0, P1). Both are still caught; neither check was loosened.
  ['okMissing', 'a 200 body has no ok field', W9, { okMissing: true }, ['P0', 'P1', ...ALL_A], 1],
  ['ascending', 'rows are listed oldest first', W9, { ascending: true }, ['P0', 'P1', 'A10'], 1],
  ['phantomRow', 'every filtered answer ends with a row the unfiltered list does not hold (below the cap, that list holds every final waiting)', W9, { phantomRow: true }, [...ALL_A, ...ALL_D], 1],
  ['rowsAreStrings', 'every row is its id as a string', W9, { rowsAreStrings: true }, ['P0', 'P1', 'A2', 'A3', 'A4', 'A10'], 1],
  ['dropsNewest', 'a filtered answer leaves out its newest row, at the cap with no D1 counts: the boundary rule still sees it', W25, { dropsNewest: true }, ['A10', 'D1', 'D2'], 1, false],
  ['filterAfterCap', 'the cap is applied before the filter (with D1 counts)', W25, { filterAfterCap: true }, ['A3', 'A4'], 1, true],
  ['filterAfterCapNoCounts', 'the same break, with no D1 counts: not caught, and the run says so (exit 2)', W25, { filterAfterCap: true }, [], 2, false],
  ['dropLimit', 'the cap of 20 is not applied', W25, { dropLimit: true }, ['P0', 'P1', 'A10'], 1, true],
  ['windowMoves', 'a row leaves the unfiltered list while the cases run: not a failure, not judged (exit 2)', W9, { moves: true }, [], 2],
  ['windowMovesAndIgnoresSport', 'the window moves AND the route ignores sport: foreign rows are caught without the row level', W9, { moves: true, ignoreSport: true }, [...ALL_R, ...ALL_A, ...ALL_D], 1],
  ['emptyWorld', 'no row waits: the row level is NOT JUDGED (exit 2) and nothing fails', [], {}, [], 2],
  ['emptyWorldIgnoresSport', 'no row waits and the route ignores sport and validates nothing: the nine refusals catch it', [], { ignoreSport: true }, ALL_R, 1],
  ['emptyWorldListsEverything', 'no row waits and the route validates but lists every row: undetectable, so the run is exit 2, never 0 (the declared limit)', [], { listsEverything: true }, [], 2],
]

const CASES = []
const claim = (id, what, fn) => CASES.push([id, what, fn])
const redOf = (out) => out.cases.filter((c) => c.verdict === 'FAIL').map((c) => c.id).sort()
const runModel = (world, bug, d1, clientLabels = CLIENT_FIXTURE) => {
  const rec = collect(standIn(world, bug), clientLabels)
  return { rec, out: judge(rec, { d1Counts: d1 }) }
}
const D1_W25 = { EPL: 20, 'EFL Cup': 5 }
const J = JSON.stringify

claim('S01', 'the route as written, over 7 rows of 6 sports: every case passes, the row level is judged, exit 0, and the count line says checked 26 of 26', () => {
  const { rec, out } = runModel(W9, {})
  const lines = report(rec, out, { base: 'x', at: 't', clientLabels: CLIENT_FIXTURE }).join('\n')
  return out.exit === 0 && out.counts.total === 26 && out.counts.pass === 26 && out.rowLevel.judged && out.rowLevel.rows === 7 && out.rowLevel.sports === 6 && !out.rowLevel.atCap &&
    /^checked 26 of 26 cases: 26 PASS, 0 FAIL, 0 NOT JUDGED$/m.test(lines) && /^row level: JUDGED on 7 unfiltered row\(s\) of 6 sport\(s\), below the cap of 20; 15 labelled case\(s\) compared as sets, 15 of them discriminate/m.test(lines) && /^verdict: PASS/m.test(lines)
})
claim('S02', 'the plan is 9 refusals, 10 fixed labels and 5 labels taken from the rows; with one sport in the list there is no D3, and with no row there is no D at all', () => {
  const ids = (rows) => plan(rows, CLIENT_FIXTURE).map((c) => c.id).join(',')
  return ids(W9) === 'R1,R2,R3,R4,R5,R6,R7,R8,R9,A1,A2,A3,A4,A5,A6,A7,A8,A9,A10,D1,D2,D3,D4,D5' && ids([R('x', 'EPL', '2026-12-17')]) === 'R1,R2,R3,R4,R5,R6,R7,R8,R9,A1,A2,A3,A4,A5,A6,A7,A8,A9,A10,D1,D2,D4,D5' && ids([]) === 'R1,R2,R3,R4,R5,R6,R7,R8,R9,A1,A2,A3,A4,A5,A6,A7,A8,A9,A10'
})
claim('S03', "the client's request is the client's list, comma-joined and URL-encoded, with limit=20", () => {
  const a10 = plan([], CLIENT_FIXTURE).find((c) => c.id === 'A10')
  return a10.query === `?limit=20&sport=${enc(CLIENT_FIXTURE.join(','))}` && J(a10.labels) === J(CLIENT_FIXTURE)
})
claim('S04', 'a first label that the route would refuse (a comma, a leading space) is not asked for: no D cases, and no false failure', () => {
  const ids = plan([R('x', 'a,b', '2026-12-17')], CLIENT_FIXTURE).map((c) => c.id)
  const ids2 = plan([R('x', ' EPL', '2026-12-17')], CLIENT_FIXTURE).map((c) => c.id)
  return !ids.some((i) => i.startsWith('D')) && !ids2.some((i) => i.startsWith('D'))
})
claim('S05', 'at the cap (25 rows waiting, 20 listed) with the D1 counts: judged, exit 0, and the cap property is exercised by the three cases that name EFL Cup (A3, A4 and the client request A10)', () => {
  const { out } = runModel(W25, {}, D1_W25)
  return out.exit === 0 && out.rowLevel.atCap && /^judged: 3 case\(s\) have more rows waiting/.test(out.capProperty) && J(out.cases.filter((c) => c.cap === 'exercised').map((c) => c.id)) === J(['A3', 'A4', 'A10'])
})
claim('S06', 'at the cap with NO D1 counts: nothing fails, the cap property is NOT JUDGED and the exit is 2, never 0', () => {
  const { out } = runModel(W25, {}, undefined)
  return out.exit === 2 && out.counts.fail === 0 && /^NOT JUDGED: the unfiltered list is at the cap and no --d1-counts/.test(out.capProperty)
})
claim('S07', 'D1 counts that disagree with the route (EFL Cup said to hold 6, the route lists 5) fail the two EFL Cup cases and name both numbers', () => {
  const { out } = runModel(W25, {}, { EPL: 20, 'EFL Cup': 6 })
  const a3 = out.cases.find((c) => c.id === 'A3')
  return J(redOf(out)) === J(['A3', 'A4']) && /D1 holds 6 such final\(s\) waiting, so the answer must hold 6; it holds 5/.test(a3.problems.join(' '))
})
claim('S08', 'below the cap, D1 counts are checked too: MLB said to hold 3 where the route lists 1 fails A2 and the client request A10 (which names MLB), and no other case', () => {
  const { out } = runModel(W9, {}, { EPL: 2, 'EFL Cup': 1, 'UEFA Champions League': 1, 'UEFA Champions League Qualifying': 1, MLB: 3, wnba: 1 })
  return J(redOf(out)) === J(['A10', 'A2'])
})
claim('S09', 'a first read that gets no answer is exit 3 and says so; a later request with no answer is NOT JUDGED and the exit is 2', () => {
  const dead = runLive({ base: 'x', clientLabels: CLIENT_FIXTURE, get: () => ({ status: 0, text: '', err: 'connection refused' }), now: () => 't' })
  let n = 0
  const flaky = standIn(W9, {})
  const mid = runLive({ base: 'x', clientLabels: CLIENT_FIXTURE, get: (pq) => (++n === 6 ? { status: 0, text: '', err: 'timed out' } : flaky(pq)), now: () => 't' })
  return dead.code === 3 && /^no verdict: the first read got no answer \(connection refused\)$/m.test(dead.lines.join('\n')) && mid.code === 2 && mid.artifact.counts.notJudged === 1 && mid.artifact.counts.fail === 0
})
claim('S10', 'a body that is not JSON, and a 200 whose body is an error object, fail with the status and what the body held', () => {
  const rec = { a0: { status: 200, text: '<html>' }, a0b: { status: 200, text: JSON.stringify({ ok: false, error: 'x' }) }, plan: [], answers: {} }
  const out = judge(rec)
  const p0 = out.cases.find((c) => c.id === 'P0')
  const p1 = out.cases.find((c) => c.id === 'P1')
  return out.exit === 1 && /answered HTTP 200 with a body that is not JSON/.test(p0.problems[0]) && /with \["ok","error"\]/.test(p1.problems[0])
})
claim('S11', 'a refusal that is a 400 without the route\'s wording, and one whose body says ok:true, each fail and say which', () => {
  const rec = { a0: { status: 200, text: '{"ok":true,"games":[]}' }, a0b: { status: 200, text: '{"ok":true,"games":[]}' }, plan: [{ id: 'R1', name: 'x', kind: 'refused' }, { id: 'R2', name: 'y', kind: 'refused' }], answers: { R1: { status: 400, text: '{"ok":false,"error":"bad request"}' }, R2: { status: 400, text: '{"ok":true}' } } }
  const out = judge(rec)
  return /does not open with the route's wording/.test(out.cases.find((c) => c.id === 'R1').problems.join(' ')) && /does not say ok:false/.test(out.cases.find((c) => c.id === 'R2').problems.join(' '))
})
claim('S12', 'the judge is pure: the same recording gives the same report twice', () => {
  const a = runModel(W9, { dropsRow: true })
  return J(report(a.rec, a.out, { base: 'x', at: 't' })) === J(report(a.rec, judge(a.rec), { base: 'x', at: 't' }))
})
claim('S13', 'the control: recordings of a route that ignores sport (the same 20 rows for every label) turn A1 and A2 red, exit 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-ctl-'))
  tmpDirs.push(dir)
  const twenty = JSON.stringify({ ok: true, games: Array.from({ length: 20 }, (_, i) => R(`c${i}`, 'UEFA Europa Conference League', '2026-12-17')) })
  for (const f of ['limit-40.json', 'limit-40-sport-NoSuchLabel.json', 'limit-40-sport-MLB.json']) fs.writeFileSync(path.join(dir, f), twenty)
  const c = control(dir)
  return c.code === 0 && /^FAIL {2}A1 /m.test(c.lines.join('\n')) && /^FAIL {2}A2 /m.test(c.lines.join('\n')) && /turns the old route red on 2 of 2 cases/.test(c.lines.join('\n'))
})
claim('S14', 'the control is BROKEN, exit 1, when the "old route" recordings are in fact filtered (empty) answers: a control that cannot fail is not one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-ctl-'))
  tmpDirs.push(dir)
  fs.writeFileSync(path.join(dir, 'limit-40.json'), JSON.stringify({ ok: true, games: [R('c1', 'EPL', '2026-12-17')] }))
  for (const f of ['limit-40-sport-NoSuchLabel.json', 'limit-40-sport-MLB.json']) fs.writeFileSync(path.join(dir, f), JSON.stringify({ ok: true, games: [] }))
  const c = control(dir)
  return c.code === 1 && /control: BROKEN: the judge turned 0 of 2 cases red/.test(c.lines.join('\n'))
})
claim('S15', 'the control with a recording missing is exit 3 and names the file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-ctl-'))
  tmpDirs.push(dir)
  const c = control(dir)
  return c.code === 3 && /limit-40\.json cannot be read/.test(c.lines.join('\n'))
})
claim('S16', 'a labelled request with no answer is NOT JUDGED; one answered 503 is a FAIL that names the status and the body keys', () => {
  const ok = { status: 200, text: JSON.stringify({ ok: true, games: [] }) }
  const rec = (answer) => ({ a0: ok, a0b: ok, plan: [{ id: 'A2', name: 'sport=MLB', kind: 'rows', labels: ['MLB'] }], answers: { A2: answer } })
  const none = judge(rec({ status: 0, text: '', err: 'timed out' })).cases.find((c) => c.id === 'A2')
  const down = judge(rec({ status: 503, text: JSON.stringify({ ok: false, error: 'd1' }) })).cases.find((c) => c.id === 'A2')
  return none.verdict === 'NOT JUDGED' && /timed out/.test(none.why) && down.verdict === 'FAIL' && /answered HTTP 503 with \["ok","error"\]/.test(down.problems[0])
})
claim('S17', 'a last unfiltered read that does not answer 200 leaves the row level NOT JUDGED and fails P1 (nothing is compared against a read that was not made)', () => {
  const good = { status: 200, text: JSON.stringify({ ok: true, games: [R('a1', 'EPL', '2026-12-17')] }) }
  const out = judge({ a0: good, a0b: { status: 500, text: 'oops' }, plan: [], answers: {} })
  return out.exit === 1 && !out.rowLevel.judged && /the last unfiltered read did not answer 200/.test(out.rowLevel.why) && out.cases.find((c) => c.id === 'P1').verdict === 'FAIL'
})
claim('S18', 'a list holding a row that is not an object is a FAIL of P0 and an unjudged row level, never an exception', () => {
  const bad = { status: 200, text: JSON.stringify({ ok: true, games: [null, 3, 'a1'] }) }
  const rec = collect((pq) => (pq.includes('sport=') ? { status: 200, text: JSON.stringify({ ok: true, games: [] }) } : bad), CLIENT_FIXTURE)
  const out = judge(rec)
  return out.exit === 1 && !out.rowLevel.judged && /not an object/.test(out.rowLevel.why) && /3 row\(s\) are not objects/.test(out.cases.find((c) => c.id === 'P0').problems.join(' ')) && !rec.plan.some((c) => c.id.startsWith('D'))
})
claim('S19', 'at the cap with D1 counts, when every label asked for has all its rows inside the window, the run is exit 0 and says the cap was judged but not exercised', () => {
  const rec = collect(standIn(W20, {}), ['EPL'])
  const out = judge(rec, { d1Counts: { EPL: 20 } })
  return out.exit === 0 && out.rowLevel.atCap && /^judged but not exercised/.test(out.capProperty)
})
for (const [id, what, world, bug, red, exit, withCounts] of BREAKS) {
  claim(`B-${id}`, `break: ${what}`, () => {
    const { out } = runModel(world, bug, withCounts ? D1_W25 : undefined)
    const got = redOf(out)
    const declared = red.slice().sort()
    if (J(got) !== J(declared) || out.exit !== exit) console.log(`      declared ${J(declared)} exit ${exit}; got ${J(got)} exit ${out.exit}`)
    return J(got) === J(declared) && out.exit === exit
  })
}

const tmpDirs = []
process.on('exit', () => { for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true }) })

// The command, run for real against a loopback stand-in (the server lives in this process; the probe runs as a child, so its curl does talk HTTP).
const me = fileURLToPath(import.meta.url)
const IS_MAIN = (() => { try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(me) } catch { return false } })()
const runChild = (args) => new Promise((resolve) => {
  const child = spawn(process.execPath, [me, ...args], { encoding: 'utf8' })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (d) => { stdout += d })
  child.stderr.on('data', (d) => { stderr += d })
  child.on('close', (code) => resolve({ status: code, stdout, stderr }))
})
const withServer = async (handler, fn) => {
  const server = http.createServer((req, res) => { const r = handler(req.url); res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(r.text) })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  try { return await fn(`http://127.0.0.1:${server.address().port}`) } finally { await new Promise((ok) => server.close(ok)) }
}
const clientFile = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-cl-'))
  tmpDirs.push(d)
  const f = path.join(d, 'field.js')
  fs.writeFileSync(f, `// x\nconst DRAMA_BACKFILL_SPORTS = [\n${CLIENT_FIXTURE.map((l) => `  '${l}',`).join('\n')}\n];\n`)
  return f
}

async function commandCases() {
  const results = []
  const test = (id, what, ok) => results.push([id, what, ok])
  const cf = clientFile()
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-out-'))
  tmpDirs.push(outDir)
  await withServer(standIn(W9, {}), async (base) => {
    const r = await runChild(['--client-src', cf, '--base', base, '--out', outDir])
    const files = fs.readdirSync(outDir)
    const json = files.find((f) => f.endsWith('.json'))
    const log = files.find((f) => f.endsWith('.log'))
    const art = json ? JSON.parse(fs.readFileSync(path.join(outDir, json), 'utf8')) : null
    test('C01', 'run as a command against a loopback stand-in of the route over 7 rows: exit 0, the counts line, one .json and one .log under --out', r.status === 0 && /^checked 26 of 26 cases: 26 PASS, 0 FAIL, 0 NOT JUDGED$/m.test(r.stdout) && files.length === 2 && !!json && !!log)
    test('C02', 'the .json holds every request with its status and body (26 requests), the verdicts, the row level and the exit; the .log is what was printed', !!art && art.requests.length === 26 && art.requests.every((q) => q.status === 200 || q.status === 400) && art.exit === 0 && art.rowLevel.judged === true && art.cases.length === 26 && fs.readFileSync(path.join(outDir, log), 'utf8').trim() === r.stdout.trim())
  })
  await withServer(standIn([], {}), async (base) => {
    const r = await runChild(['--client-src', cf, '--base', base])
    test('C03', 'against a stand-in with no row waiting: exit 2, "row level: NOT JUDGED", verdict PARTIAL, no FAIL line', r.status === 2 && /^row level: NOT JUDGED: the unfiltered list is empty/m.test(r.stdout) && /^verdict: PARTIAL/m.test(r.stdout) && !/^FAIL/m.test(r.stdout))
  })
  await withServer(standIn(W9, { ignoreSport: true }), async (base) => {
    const r = await runChild(['--client-src', cf, '--base', base])
    test('C04', 'against a stand-in that ignores sport (the route before the filter): exit 1 and the failing cases are printed', r.status === 1 && /^FAIL +R1 /m.test(r.stdout) && /^FAIL +A1 /m.test(r.stdout) && /^verdict: FAIL: 24 of 26 cases failed/m.test(r.stdout))
  })
  await withServer(standIn(W25, {}), async (base) => {
    const dc = path.join(outDir, 'd1-counts.json')
    fs.writeFileSync(dc, JSON.stringify(D1_W25))
    const a = await runChild(['--client-src', cf, '--base', base, '--d1-counts', dc])
    const b = await runChild(['--client-src', cf, '--base', base])
    test('C05', 'at the cap: with --d1-counts exit 0, without it exit 2', a.status === 0 && b.status === 2)
  })
  const dead = await runChild(['--client-src', cf, '--base', 'http://127.0.0.1:9'])
  test('C06', 'a relay that cannot be reached: exit 3 and "no verdict"', dead.status === 3 && /^no verdict: the first read got no answer/m.test(dead.stdout))
  const u = async (args) => runChild(args)
  const usage = [await u([]), await u(['--bogus']), await u(['--client-src']), await u(['--client-src', '/no/such/file']), await u(['--client-src', cf, '--base']), await u(['--client-src', cf, '--d1-counts', '/no/such/file']), await u(['--control'])]
  test('C07', 'no arguments, an unknown flag, a flag with no value, an unreadable client file, an unreadable counts file: each exit 3 with the usage line', usage.every((r) => r.status === 3 && /^usage: /m.test(r.stderr + r.stdout)))
  const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'dmsf-bad-'))
  tmpDirs.push(bad)
  const badFile = path.join(bad, 'field.js')
  fs.writeFileSync(badFile, "const DRAMA_BACKFILL_SPORTS = [\n  ...OTHER,\n];\n")
  const v = await runChild(['--client-src', badFile])
  test('C08', "a client list that is not plain text is exit 3 and the reason names the line (no guessing at the client's request)", v.status === 3 && /is not one single-quoted label/.test(v.stdout + v.stderr))
  const counts = path.join(bad, 'counts.json')
  fs.writeFileSync(counts, '{"EPL": "20"}')
  const w = await runChild(['--client-src', cf, '--d1-counts', counts])
  test('C09', 'a counts file whose value is not a non-negative integer is exit 3, not read as 0', w.status === 3 && /d1-counts/.test(w.stdout + w.stderr))
  return results
}

if (IS_MAIN && process.argv.includes('--self-test')) {
  let failed = 0
  const done = (ok, id, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${what}`); if (!ok) failed += 1 }
  for (const [id, what, fn] of CASES) {
    let ok = false
    try { ok = fn() === true } catch (e) { ok = false; console.log(`      threw: ${e && e.message}`) }
    done(ok, id, what)
  }
  const cmd = await commandCases()
  for (const [id, what, ok] of cmd) done(ok === true, id, what)
  const breaks = CASES.filter(([id]) => id.startsWith('B-'))
  const total = CASES.length + cmd.length
  console.log(`self-test: ${total - failed}/${total}; ${breaks.length} breaks of the route, each held to its declared red set (two sets were corrected after the first run: see the comment above the table)`)
  process.exit(failed ? 1 : 0)
}

if (IS_MAIN) {
  const argv = process.argv.slice(2)
  const usage = () => { console.error(`usage: node ${NAME} --client-src FILE [--base URL] [--out DIR] [--d1-counts FILE] | --control DIR | --self-test`); process.exit(3) }
  const flags = { '--client-src': null, '--base': null, '--out': null, '--d1-counts': null, '--control': null }
  for (let i = 0; i < argv.length; i += 2) {
    if (!(argv[i] in flags) || argv[i + 1] === undefined || argv[i + 1].startsWith('--')) usage()
    flags[argv[i]] = argv[i + 1]
  }
  if (flags['--control'] !== null) {
    if (argv.length !== 2) usage()
    const c = control(path.resolve(flags['--control']))
    console.log(c.lines.join('\n'))
    process.exit(c.code)
  }
  if (flags['--client-src'] === null) usage()
  let src
  try { src = fs.readFileSync(flags['--client-src'], 'utf8') } catch (e) { console.log(`VOID  ${flags['--client-src']} cannot be read (${(e && e.code) || (e && e.message)})`); console.error(`usage: node ${NAME} --client-src FILE ...`); process.exit(3) }
  const cl = clientSports(src)
  if (cl.void) { console.log(`VOID  ${cl.void}`); console.error(`usage: node ${NAME} --client-src FILE ...`); process.exit(3) }
  let d1Counts
  if (flags['--d1-counts'] !== null) {
    try { d1Counts = JSON.parse(fs.readFileSync(flags['--d1-counts'], 'utf8')) } catch (e) { console.log(`VOID  --d1-counts ${flags['--d1-counts']} cannot be read as JSON (${(e && e.message) || e})`); console.error(`usage: node ${NAME} --d1-counts FILE ...`); process.exit(3) }
    const ok = d1Counts !== null && typeof d1Counts === 'object' && !Array.isArray(d1Counts) && Object.values(d1Counts).every((n) => Number.isInteger(n) && n >= 0)
    if (!ok) { console.log('VOID  --d1-counts must be a JSON object whose values are non-negative integers (a count of NULL finals per label)'); console.error(`usage: node ${NAME} --d1-counts FILE ...`); process.exit(3) }
  }
  const res = runLive({ base: (flags['--base'] || BASE).replace(/\/+$/, ''), clientLabels: cl.labels, d1Counts })
  console.log(res.lines.join('\n'))
  if (flags['--out'] !== null) {
    fs.mkdirSync(flags['--out'], { recursive: true })
    const stamp = res.artifact.startedAt.replace(/[-:]/g, '').replace(/\.\d+/, '')
    fs.writeFileSync(path.join(flags['--out'], `drama-missing-sport-filter-probe-${stamp}.json`), `${JSON.stringify(res.artifact, null, 1)}\n`)
    fs.writeFileSync(path.join(flags['--out'], `drama-missing-sport-filter-probe-${stamp}.log`), `${res.lines.join('\n')}\n`)
  }
  process.exit(res.code)
}
