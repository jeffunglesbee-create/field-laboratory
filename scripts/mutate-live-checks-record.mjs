// Rule 90 for scripts/live-checks-record.mjs (2026-12-19): each mutation breaks ONE condition of one of its functions in a COPY of the script (os.tmpdir(), removed on exit; the tracked
// file is never written), and the script's own --self-test must go red. CAUGHT = exit 1 with a failure line on stderr; a crash or any other exit is a harness error, not a catch; an anchor
// that is missing or not unique applies nothing and fails the harness by name (a mutation that changes nothing proves nothing). The read of the relay (`getJson`, the `fetch`) is not exercised
// here: it needs the network, and its proof is the committed record of a real run. Everything after it (the paging, the shape, the five cross-checks, the per-label table, the record, the gates
// and the write) is run by the self-test against a designed day served by a fake relay.
// THE CONTROL MUST SEE A RUN (scripts/mutate-copy-check.mjs, clauses 2-4): the self-test prints `N/N checks passed` only when it ran to the end, and a copy that cannot run, or whose self-test
// never started and exits 0 saying nothing, stops this script with a line that says the UNMUTATED copy is red. TMP is the real path, because a copy reached through a symlink (macOS's
// $TMPDIR is one) is not the entry point of its own file and its self-test block is skipped.
//
// NOT MUTATED, with the reason: the `hasMore with no rows` guard in readDay (`if (r.body.results.length === 0) throw`): removing it makes the paging loop forever on a relay that says
// hasMore with no rows, so the mutant would hang the self-test instead of failing it; the guard's own test sits in the self-test and runs on the unmutated copy.
// Usage: node scripts/mutate-live-checks-record.mjs
import { readFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/live-checks-record.mjs'
const TALLY = /^([1-9]\d*)\/\1 checks passed$/m
const src = readFileSync(SRC, 'utf8')
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mutate-live-checks-record-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// pass = the self-test ran to the end and printed its tally; red = exit 1 with a failure line; anything else (a crash, exit 0 with no tally) is an error and is never a catch
const run = file => {
  try { return TALLY.test(execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 })) ? 'pass' : 'error' }
  catch (e) { return e.status === 1 && String(e.stderr).trim() !== '' ? 'red' : 'error' }
}
if (run(SRC) !== 'pass') { console.log(`FAIL — ${SRC} --self-test is already red on clean source.`); process.exit(1) }
const copy = join(dir, 'live-checks-record.mjs'); writeFileSync(copy, src)
// POSITIVE CONTROL: the unmutated copy must pass, or "caught" below could mean only that the copy cannot run.
if (run(copy) !== 'pass') { console.log('FAIL — the UNMUTATED copy is red, so no verdict below would be about the mutation.'); process.exit(1) }
console.log('positive control: the unmutated copy passes\n')

const HITS = "const hits = e.outcomes['retried-accepted'] + e.outcomes.refused"
const KEEP = "const hits = day.rows.filter(r => r.outcome !== 'clean')"
const GATE = "if (!dayIsOver(date, now) && !partial) return"
const M = [
  // the clock
  ['the day is over on its own date', 'date < now.toISOString().slice(0, 10)', 'date <= now.toISOString().slice(0, 10)'],
  ['yesterday is two days back', 'new Date(now.getTime() - 86400000).toISOString().slice(0, 10)', 'new Date(now.getTime() - 172800000).toISOString().slice(0, 10)'],
  ['the paging goes on when the pages already hold the total', 'if (rows.length >= r.body.total) throw', 'if (false) throw'],
  ['the page URL drops the offset', '&limit=${limit}&offset=${offset}`', '&limit=${limit}`'],
  ['the page URL drops the date', '?date=${date}&limit=${limit}', '?limit=${limit}'],
  ['the page URL asks for a fixed limit', '&limit=${limit}&offset', '&limit=50&offset'],
  // the shape of a served page
  ['a page with ok:false is accepted', 'if (body.ok !== true) out.push(', 'if (false) out.push('],
  ['a count may be a string', 'const isCount = n => Number.isInteger(n) && n >= 0', 'const isCount = n => n !== undefined'],
  ['a body that is not an object is accepted', "if (body === null || typeof body !== 'object') return ['the body is not an object']\n", ''],
  ['by_sport entries are not checked', 'else for (const e of body.by_sport) {', 'else for (const e of []) {'],
  ['a missing hasMore is accepted', "if (typeof body.hasMore !== 'boolean') out.push('hasMore is not a boolean')", ''],
  ['results that is not an array is accepted', "if (!Array.isArray(body.results)) out.push('results is not an array')", ''],
  ['a total that is not a count is accepted', 'if (!isCount(body.total)) out.push(', 'if (false) out.push('],
  ['an outcome with no count is accepted', '!OUTCOMES.every(o => isCount(e.outcomes[o]))', 'false'],
  ['a label with no first_verdicts is accepted', "if (e?.first_verdicts === null || typeof e?.first_verdicts !== 'object') out.push(", 'if (false) out.push('],
  // the paging
  ['a non-200 is read as a page', 'if (r.status !== 200) throw', 'if (false) throw'],
  ['a page that is not the route\'s shape is read', 'if (problems.length) throw', 'if (false) throw'],
  ['the paging stops after the first page', 'if (!r.body.hasMore) break', 'break'],
  ['the offset advances by one row', 'offset += r.body.results.length', 'offset += 1'],
  ['only the first page of rows is kept', 'rows.push(...r.body.results)', 'if (pages === 1) rows.push(...r.body.results)'],
  ['pages are not counted', 'pages++\n', '\n'],
  ['the coverage moving is never noticed', 'else if (JSON.stringify(r.body.coverage) !== JSON.stringify(first.coverage)) moved = true', 'else if (false) moved = true'],
  ['the total is the rows read, not the relay\'s', 'total: first.total,', 'total: rows.length,'],
  // the five cross-checks
  ['the label sums check is gone', 'sum(labels.map(e => e.rows)) === c.rows && c.rows === day.total', 'true'],
  ['the total is not compared with the rows', ' && c.rows === day.total', ''],
  ['the outcomes check is gone', 'c.clean + c.retried_accepted + c.refused === c.rows && labels.every(e => sum(OUTCOMES.map(o => e.outcomes[o])) === e.rows)', 'true'],
  ['the per-label outcomes are not summed', ' && labels.every(e => sum(OUTCOMES.map(o => e.outcomes[o])) === e.rows)', ''],
  ['every-row-read is gone', 'day.rows.length === day.total', 'true'],
  ['the recomputation is gone', 'canon(byKey(labels)) === canon(byKey(mine))', 'true'],
  ['the recomputation ignores the verdict split', ', outcomes: e.outcomes, first_verdicts: e.first_verdicts }]))', ', outcomes: e.outcomes }]))'],
  ['the recomputation ignores the distinct briefs', '{ rows: e.rows, briefs: e.briefs, outcomes', '{ rows: e.rows, outcomes'],
  ['the moved check is gone', 'day.moved === false', 'true'],
  // the recomputation from rows
  ['a label with no name is renamed in the recomputation', 'const k = r.sport ?? null', "const k = r.sport ?? 'unlabelled'"],
  ['briefs are counted as rows in the recomputation', 'e.briefs.add(r.brief_id)', 'e.briefs.add(r.id)'],
  ['the first verdicts are not split in the recomputation', 'e.first_verdicts[r.first_verdict] = (e.first_verdicts[r.first_verdict] ?? 0) + 1', 'e.first_verdicts.all = (e.first_verdicts.all ?? 0) + 1'],
  ['every outcome is counted clean in the recomputation', 'e.outcomes[r.outcome] = (e.outcomes[r.outcome] ?? 0) + 1', 'e.outcomes.clean = (e.outcomes.clean ?? 0) + 1'],
  // the per-label table: every rate beside its denominator
  ['a hit is only a refusal', HITS, "const hits = e.outcomes.refused"],
  ['a hit is only an accepted retry', HITS, "const hits = e.outcomes['retried-accepted']"],
  ['the hit rate is over briefs, not rows', 'Math.round((hits / e.rows) * 10000) / 10000', 'Math.round((hits / e.briefs) * 10000) / 10000'],
  ['the rate is rounded to two places', 'Math.round((hits / e.rows) * 10000) / 10000', 'Math.round((hits / e.rows) * 100) / 100'],
  ['the refusal rate is over hits', 'Math.round((e.outcomes.refused / e.rows) * 10000) / 10000', 'Math.round((e.outcomes.refused / hits) * 10000) / 10000'],
  ['a label with no rows has a hit rate of zero', 'hit_rate: e.rows === 0 ? null :', 'hit_rate: e.rows === 0 ? 0 :'],
  ['a label with no rows has a hit rate of NaN', 'hit_rate: e.rows === 0 ? null : Math.round', 'hit_rate: Math.round'],
  ['a label with no rows has a refusal rate of zero', 'refusal_rate: e.rows === 0 ? null :', 'refusal_rate: e.rows === 0 ? 0 :'],
  ['the denominator beside a rate is the briefs', 'sport: e.sport, of: e.rows, briefs: e.briefs,', 'sport: e.sport, of: e.briefs, briefs: e.briefs,'],
  // the record
  ['a partial day is named like a complete one', 'export const recordName = ({ date, partial, readAt }) => partial ?', 'export const recordName = ({ date, partial, readAt }) => false ?'],
  ['a partial name loses its time', ".replace(/\\.\\d+Z$/, 'Z').slice(9)}.json`", ".replace(/\\.\\d+Z$/, 'Z').slice(0, 0)}.json`"],
  ['only refusals are kept in full', KEEP, "const hits = day.rows.filter(r => r.outcome === 'refused')"],
  ['every row is kept in full', KEEP, 'const hits = day.rows'],
  ['a partial record says it is complete', 'complete: !partial', 'complete: true'],
  ['an empty day is not said to be empty', 'const empty = day.coverage.rows === 0', 'const empty = false'],
  ['the coverage line stops saying rows are not games', 'not games: the same game is checked again every cycle.', 'every cycle.'],
  ['the coverage line counts rows as briefs', '${day.coverage.briefs} distinct briefs', '${day.rows.length} distinct briefs'],
  ['the coverage line reports the total as the rows read', 'read ${day.rows.length} of ${day.total} rows', 'read ${day.total} of ${day.total} rows'],
  ['the record carries no coverage', 'coverage: day.coverage, empty,', 'coverage: {}, empty,'],
  ['the record carries no per-label table', 'per_label: table, hits,', 'per_label: [], hits,'],
  ['the record carries no checks', 'pages: day.pages, checks,', 'pages: day.pages, checks: [],'],
  // the write
  ['a file is overwritten', "{ flag: 'wx' }", "{ flag: 'w' }"],
  ['an existing file is reported as written', "if (e.code === 'EEXIST') return { path, state: 'exists' }; throw e", "if (e.code === 'EEXIST') return { path, state: 'wrote' }; throw e"],
  // the gates and the order of the day
  ['a day that is not over is recorded without --partial', GATE, 'if (false) return'],
  ['--partial is ignored', GATE, 'if (!dayIsOver(date, now)) return'],
  ['a date that is not a date is accepted', 'if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return', 'if (false) return'],
  ['a day that contradicts itself is written anyway', 'if (failed.length) return { ok: false', 'if (false) return { ok: false'],
  ['a failed read is not caught', "try { day = await readDay({ relay, date, getJson, page }) } catch (e) { return { ok: false, message: `FAIL reading ${date}: ${e.message}` } }", 'day = await readDay({ relay, date, getJson, page })'],
  ['the record is built for another day', 'const record = buildRecord({ date, partial, readAt, relay, day, checks })', 'const record = buildRecord({ date: yesterdayUTC(now), partial, readAt, relay, day, checks })'],
  ['the partial flag is not passed into the record', 'const record = buildRecord({ date, partial, readAt', 'const record = buildRecord({ date, partial: false, readAt'],
]
let caught = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { console.log(`FAIL       ${label}\n            anchor matched ${n} times, expected 1 — NOTHING MUTATED.`); continue }
  const mutated = src.replace(a, () => b)
  if (mutated === src) { console.log(`FAIL       ${label}\n            file unchanged — NOTHING MUTATED.`); continue }
  writeFileSync(copy, mutated)
  const v = run(copy)
  writeFileSync(copy, src)
  if (v === 'red') { caught++; console.log(`CAUGHT     ${label}`) } else console.log(`${v === 'pass' ? 'NOT CAUGHT' : 'HARNESS ERR'} ${label}`)
}
console.log(`\n${caught} of ${M.length} mutations caught.`)
console.log('COVERAGE: the clock, the page URL, the shape of a served page, the paging, the five cross-checks, the recomputation from rows, the per-label table, the record, the write and the gates of one day, via --self-test against a designed day served by a fake relay.')
console.log('It does NOT run the read of the relay (`getJson`, `fetch`): that needs the network, and its proof is the committed record of a real run.')
process.exit(caught === M.length ? 0 : 1)
