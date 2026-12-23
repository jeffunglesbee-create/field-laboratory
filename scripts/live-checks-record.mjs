// Task 3 of docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md: the daily record, per sport label, of what the relay's live-brief check decided.
// Owner, 2026-12-18: "whatever gets us the most information without deleting or overwriting anything", and 2026-12-19: "this is a part of compounding existing information to
// get better each time". The relay's `live_check_records` (ask A1) holds one row per live-brief check, for good. This reads the relay's GET /quality/live-checks for ONE UTC date, and
// writes ONE new dated file with the counts per sport label (rows, distinct briefs, clean / retried-accepted / refused, which reading fired first) and every hit in full. It never
// overwrites a file that exists, and it changes nothing in the relay.
//
// WHY PER LABEL. The two detectors read English finish-words, which are not the same in every sport: a level score is a draw in soccer and cannot be a final result in hockey, basketball or
// baseball. One pooled rate hides that (the 2026-12-19 stock read: soccer alone runs from 1% to 75% by label). A series of daily records, label by label, with the denominator beside every
// rate, is what a per-sport rule (task 2) will be judged against.
//
// WHAT A RECORD IS (Rule 91): the coverage is in the file and printed with the result. The relay's own coverage object is kept verbatim; the per-label table is beside it; and the file says
// which checks it passed before it was written. A record that contradicts itself is NOT written (no fallback: the run fails and says which check failed).
//   1. the per-label rows sum to the day's rows, and to the relay's `total`;
//   2. the three outcomes sum to the day's rows, in the coverage and in every label;
//   3. every row was read: the pages hold exactly `total` rows;
//   4. the relay's per-label counts (a SQL GROUP BY) equal the same counts recomputed here from the paged rows (a second, separate pass);
//   5. the coverage did not move while the pages were read.
//
// A day is recorded only once it is over in UTC (`date` in the relay is the UTC date of the job's enqueue). A day still in progress needs --partial, and then the file's name says so and it
// is never mistaken for the day's record.
//
// Usage: node scripts/live-checks-record.mjs --self-test
//        node scripts/live-checks-record.mjs [--date=YYYY-MM-DD] [--partial] [--out=outbox] [--relay=URL]   (default date: yesterday, UTC; reads the relay; writes outbox/live-checks-by-sport-<date>.json, never over an existing file)
import { writeFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
export const OUTCOMES = ['clean', 'retried-accepted', 'refused']
export const PAGE = 200
export const SCHEMA = 'live-checks-by-sport/1'

/** The UTC date of the day before `now`. Pure. */
export const yesterdayUTC = (now = new Date()) => new Date(now.getTime() - 86400000).toISOString().slice(0, 10)

/** Is the UTC day `date` over at `now`? A day still in progress is partial. Pure. */
export const dayIsOver = (date, now = new Date()) => date < now.toISOString().slice(0, 10)

/** The URL of one page of one day. Pure. */
export const pageUrl = (relay, date, offset, limit = PAGE) => `${relay}/quality/live-checks?date=${date}&limit=${limit}&offset=${offset}`

const isCount = n => Number.isInteger(n) && n >= 0

/** What is wrong with a served page, or []. A page that is not the route's shape is a failure, never an empty day. Pure. */
export const shapeProblems = body => {
  if (body === null || typeof body !== 'object') return ['the body is not an object']
  const out = []
  if (body.ok !== true) out.push(`ok is ${JSON.stringify(body.ok)}, not true${body.error ? ` (${body.error})` : ''}`)
  const c = body.coverage
  if (c === null || typeof c !== 'object') out.push('coverage is missing')
  else for (const k of ['rows', 'briefs', 'clean', 'retried_accepted', 'refused']) if (!isCount(c[k])) out.push(`coverage.${k} is not a count: ${JSON.stringify(c[k])}`)
  if (!Array.isArray(body.by_sport)) out.push('by_sport is not an array')
  else for (const e of body.by_sport) {
    if (!isCount(e?.rows) || !isCount(e?.briefs)) out.push(`by_sport entry ${JSON.stringify(e?.sport)} has no count rows/briefs`)
    if (e?.outcomes === null || typeof e?.outcomes !== 'object' || !OUTCOMES.every(o => isCount(e.outcomes[o]))) out.push(`by_sport entry ${JSON.stringify(e?.sport)} has no count for every outcome`)
    if (e?.first_verdicts === null || typeof e?.first_verdicts !== 'object') out.push(`by_sport entry ${JSON.stringify(e?.sport)} has no first_verdicts`)
  }
  if (!isCount(body.total)) out.push(`total is not a count: ${JSON.stringify(body.total)}`)
  if (typeof body.hasMore !== 'boolean') out.push('hasMore is not a boolean')
  if (!Array.isArray(body.results)) out.push('results is not an array')
  return out
}

/**
 * Read every page of one day through `getJson(url) -> { status, body }`. Returns the first page's coverage and by_sport (the relay's), every row in id order, and
 * `moved`: whether any later page reported a different coverage (rows are being written while the day is read). Throws, naming the page, on anything that is not a good page. Async.
 */
export const readDay = async ({ relay = RELAY, date, getJson, page = PAGE }) => {
  const rows = []
  let first = null, moved = false, offset = 0, pages = 0
  for (;;) {
    const url = pageUrl(relay, date, offset, page)
    const r = await getJson(url)
    if (r.status !== 200) throw new Error(`${url} answered HTTP ${r.status}${r.error ? ` (${r.error})` : ''}`)
    const problems = shapeProblems(r.body)
    if (problems.length) throw new Error(`${url} is not the route's shape: ${problems.join('; ')}`)
    pages++
    if (first === null) first = r.body
    else if (JSON.stringify(r.body.coverage) !== JSON.stringify(first.coverage)) moved = true
    rows.push(...r.body.results)
    if (!r.body.hasMore) break
    if (r.body.results.length === 0) throw new Error(`${url} says hasMore with no rows: the paging cannot end`)
    // A relay that does not advance with the offset answers the same page for ever. An honest page is a slice starting at the rows already read, so with more to come fewer than `total` are read.
    if (rows.length >= r.body.total) throw new Error(`${url} says hasMore with ${rows.length} rows read of ${r.body.total}: the paging cannot end`)
    offset += r.body.results.length
  }
  return { coverage: first.coverage, by_sport: first.by_sport, total: first.total, covers: first.covers, rows, pages, moved }
}

/** The per-label counts, recomputed from raw rows with no help from the relay's grouping. Pure. */
export const bySportFromRows = rows => {
  const by = new Map()
  for (const r of rows) {
    const k = r.sport ?? null
    if (!by.has(k)) by.set(k, { sport: k, rows: 0, briefs: new Set(), outcomes: Object.fromEntries(OUTCOMES.map(o => [o, 0])), first_verdicts: {} })
    const e = by.get(k)
    e.rows++; e.briefs.add(r.brief_id); e.outcomes[r.outcome] = (e.outcomes[r.outcome] ?? 0) + 1; e.first_verdicts[r.first_verdict] = (e.first_verdicts[r.first_verdict] ?? 0) + 1
  }
  return [...by.values()].map(e => ({ ...e, briefs: e.briefs.size }))
}

const sum = xs => xs.reduce((a, b) => a + b, 0)
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v
const canon = v => JSON.stringify(sortKeys(v))

/** The five cross-checks a record must pass before it is written. `day` is what readDay returned. Pure. */
export const crossChecks = day => {
  const c = day.coverage
  const labels = day.by_sport
  const mine = bySportFromRows(day.rows)
  const byKey = list => Object.fromEntries(list.map(e => [String(e.sport), { rows: e.rows, briefs: e.briefs, outcomes: e.outcomes, first_verdicts: e.first_verdicts }]))
  return [
    ['the per-label rows sum to the day\'s rows and to the relay\'s total', sum(labels.map(e => e.rows)) === c.rows && c.rows === day.total],
    ['the three outcomes sum to the day\'s rows, in the coverage and in every label', c.clean + c.retried_accepted + c.refused === c.rows && labels.every(e => sum(OUTCOMES.map(o => e.outcomes[o])) === e.rows)],
    ['every row was read: the pages hold exactly the total', day.rows.length === day.total],
    ['the relay\'s per-label counts equal the same counts recomputed here from the rows', canon(byKey(labels)) === canon(byKey(mine))],
    ['the coverage did not move while the pages were read', day.moved === false],
  ].map(([name, ok]) => ({ name, ok }))
}

/** The per-label table with every rate beside its denominator (Rule 91): `of` is the label's rows. A label with no rows has no rate. Pure. */
export const perLabel = labels => labels.map(e => {
  const hits = e.outcomes['retried-accepted'] + e.outcomes.refused
  return {
    sport: e.sport, of: e.rows, briefs: e.briefs,
    clean: e.outcomes.clean, retried_accepted: e.outcomes['retried-accepted'], refused: e.outcomes.refused,
    hits, hit_rate: e.rows === 0 ? null : Math.round((hits / e.rows) * 10000) / 10000,
    refusal_rate: e.rows === 0 ? null : Math.round((e.outcomes.refused / e.rows) * 10000) / 10000,
    first_verdicts: e.first_verdicts,
  }
})

/** The file name: the complete day's record, or a partial one whose name says so and says when it was read. Pure. */
export const recordName = ({ date, partial, readAt }) => partial ? `live-checks-by-sport-${date}-partial-${readAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(9)}.json` : `live-checks-by-sport-${date}.json`

/** The record: everything the day says, and the coverage in words. Pure. */
export const buildRecord = ({ date, partial, readAt, relay, day, checks }) => {
  const hits = day.rows.filter(r => r.outcome !== 'clean')
  const table = perLabel(day.by_sport)
  const empty = day.coverage.rows === 0
  const coverage = `read ${day.rows.length} of ${day.total} rows for the UTC date ${date} in ${day.pages} page(s); ${table.length} sport label(s)${table.some(t => t.sport === null) ? ' (one with no label)' : ''}; ${day.coverage.briefs} distinct briefs; ` +
    `${day.coverage.clean} clean, ${day.coverage.retried_accepted} retried-accepted, ${day.coverage.refused} refused; ${hits.length} hit row(s) kept in full below. ` +
    (empty ? 'NO ROW for this UTC date (no live game was checked, or none was recorded: this file cannot tell which). ' : '') +
    (partial ? 'PARTIAL: the UTC day was not over when it was read. ' : '') +
    'Rows are one cycle\'s checks, not games: the same game is checked again every cycle.'
  return {
    schema: SCHEMA, date, complete: !partial, read_at: readAt, relay, route: `/quality/live-checks?date=${date}`,
    covers: day.covers ?? null, coverage_line: coverage, coverage: day.coverage, empty,
    per_label: table, hits, pages: day.pages, checks,
  }
}

/** Write a record ONLY if its file does not exist: returns 'wrote' or 'exists'. Never overwrites. */
export const writeRecord = (dir, name, record) => {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, name)
  try { writeFileSync(path, JSON.stringify(record, null, 1) + '\n', { flag: 'wx' }) } catch (e) { if (e.code === 'EEXIST') return { path, state: 'exists' }; throw e }
  return { path, state: 'wrote' }
}

/**
 * One day, start to finish: the gates, the read, the cross-checks, the write. Returns { ok, message } on a refusal and { ok: true, path, state, record } otherwise; never throws for a bad
 * day, and writes nothing unless every check passed. `now`, `getJson` and `out` are arguments so the self-test can run all of it. Async.
 */
export const recordDay = async ({ date, partial = false, now = new Date(), relay = RELAY, getJson, out = 'outbox', page = PAGE }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: `--date must be YYYY-MM-DD, got ${JSON.stringify(date)}` }
  if (!dayIsOver(date, now) && !partial) return { ok: false, message: `the UTC day ${date} is not over yet (it is ${now.toISOString()}); pass --partial to record what exists so far under a name that says so` }
  let day
  try { day = await readDay({ relay, date, getJson, page }) } catch (e) { return { ok: false, message: `FAIL reading ${date}: ${e.message}` } }
  const checks = crossChecks(day)
  const failed = checks.filter(c => !c.ok)
  if (failed.length) return { ok: false, message: `FAIL: the day contradicts itself, so no record is written:\n${failed.map(c => `  - ${c.name}`).join('\n')}` }
  const readAt = now.toISOString()
  const record = buildRecord({ date, partial, readAt, relay, day, checks })
  return { ok: true, ...writeRecord(out, recordName({ date, partial, readAt }), record), record }
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (canon(got) !== canon(want)) bad.push(`${name}: got ${canon(got)} want ${canon(want)}`) }
  const ok = (name, cond, detail = '') => { checks++; if (!cond) bad.push(`${name}${detail ? `: ${detail}` : ''}`) }

  // the clock: the day is over only when the UTC date has changed
  eq('yesterday of 2026-12-20T00:00:00Z is 2026-12-19', yesterdayUTC(new Date('2026-12-20T00:00:00Z')), '2026-12-19')
  eq('yesterday of 2026-12-19T23:59:59Z is 2026-12-18', yesterdayUTC(new Date('2026-12-19T23:59:59Z')), '2026-12-18')
  eq('a month boundary: yesterday of 2027-01-01T06:00:00Z is 2026-12-31', yesterdayUTC(new Date('2027-01-01T06:00:00Z')), '2026-12-31')
  eq('the day before is over', dayIsOver('2026-12-19', new Date('2026-12-20T00:00:00Z')), true)
  eq('the day itself is not over at 23:59:59Z', dayIsOver('2026-12-19', new Date('2026-12-19T23:59:59Z')), false)
  eq('a future day is not over', dayIsOver('2026-12-21', new Date('2026-12-20T12:00:00Z')), false)
  eq('the page URL names the date, the limit and the offset', pageUrl('https://r.test', '2026-12-19', 400, 200), 'https://r.test/quality/live-checks?date=2026-12-19&limit=200&offset=400')

  // a designed day: 9 rows over four labels (one with no label), served in pages of 4
  const row = (id, sport, brief_id, outcome, first_verdict, extra = {}) => ({ id, recorded_at: '2026-12-19 18:00:00', date: '2026-12-19', brief_id, game_id: brief_id.split('_').pop(), sport, job_id: null, cycle_id: 'c', game_hash: 'h', outcome, first_verdict, first_hits: outcome === 'clean' ? [] : [first_verdict], final_hits: outcome === 'refused' ? [first_verdict] : [], banned: [], draft_text: outcome === 'clean' ? null : 'draft', candidate_text: outcome === 'clean' ? null : 'retry', ...extra })
  const ROWS = [
    row(1, 'NHL', 'game_live_nhl_1', 'clean', 'agrees'), row(2, 'NHL', 'game_live_nhl_1', 'clean', 'no-clear-reading'), row(3, 'NHL', 'game_live_nhl_2', 'retried-accepted', 'contradicts-itself'),
    row(4, 'EFL League Two', 'game_live_efl league two_7', 'refused', 'calls-a-live-game-final'), row(5, 'EFL League Two', 'game_live_efl league two_7', 'clean', 'agrees'),
    row(6, 'CFB', 'game_live_cfb_9', 'clean', 'no-clear-reading'), row(7, 'CFB', 'game_live_cfb_9', 'retried-accepted', 'calls-a-live-game-final'),
    row(8, null, 'game_live__8', 'clean', 'agrees'), row(9, 'NHL', 'game_live_nhl_3', 'clean', 'no-clear-reading'),
  ]
  const BY = [
    { sport: null, rows: 1, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 0, refused: 0 }, first_verdicts: { agrees: 1 } },
    { sport: 'CFB', rows: 2, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 1, refused: 0 }, first_verdicts: { 'no-clear-reading': 1, 'calls-a-live-game-final': 1 } },
    { sport: 'EFL League Two', rows: 2, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 0, refused: 1 }, first_verdicts: { 'calls-a-live-game-final': 1, agrees: 1 } },
    { sport: 'NHL', rows: 4, briefs: 3, outcomes: { clean: 3, 'retried-accepted': 1, refused: 0 }, first_verdicts: { agrees: 1, 'no-clear-reading': 2, 'contradicts-itself': 1 } },
  ]
  const COV = { rows: 9, briefs: 6, clean: 6, retried_accepted: 2, refused: 1 }
  const served = (over = {}) => (url) => {
    const q = new URL(url).searchParams
    const lim = Number(q.get('limit')), off = Number(q.get('offset'))
    const slice = ROWS.slice(off, off + lim)
    return { status: 200, body: { ok: true, covers: 'covers text', filter: { date: q.get('date'), sport: null, outcome: null }, coverage: COV, by_sport: BY, total: 9, count: slice.length, offset: off, hasMore: off + slice.length < 9, results: slice, ...over } }
  }
  const urls = []
  const get = f => async url => { urls.push(url); return f(url) }
  const read = async (f, page = 4) => { urls.length = 0; return readDay({ relay: 'https://r.test', date: '2026-12-19', getJson: get(f), page }) }
  const sync = async p => { try { return await p } catch (e) { return { threw: e.message } } }

  const run = async () => {
    const d = await read(served())
    eq('readDay: 9 rows in pages of 4 take 3 pages, offsets 0, 4, 8', [d.pages, urls.map(u => new URL(u).searchParams.get('offset'))], [3, ['0', '4', '8']])
    eq('readDay: every row, in id order', d.rows.map(r => r.id), [1, 2, 3, 4, 5, 6, 7, 8, 9])
    eq('readDay: the coverage and the labels are the relay\'s own', [d.coverage, d.by_sport, d.total, d.moved], [COV, BY, 9, false])
    eq('readDay: a day that fits one page takes one request', (await read(served(), 200), urls.length), 1)
    const ch = crossChecks(d)
    eq('crossChecks: five checks, all passing on the designed day', [ch.length, ch.every(c => c.ok)], [5, true])
    eq('bySportFromRows: the label with no name is its own entry, not dropped', bySportFromRows(ROWS).map(e => [e.sport, e.rows]), [['NHL', 4], ['EFL League Two', 2], ['CFB', 2], [null, 1]])

    // each check can fail: a doctored day, one fault at a time. The checks are numbered in the order crossChecks returns them:
    // 0 the sums, 1 the outcomes, 2 every row read, 3 the relay's counts against the recomputed ones, 4 the coverage did not move.
    const failing = doctor => {
      const dd = { ...d, coverage: { ...d.coverage }, by_sport: d.by_sport.map(e => ({ ...e, outcomes: { ...e.outcomes }, first_verdicts: { ...e.first_verdicts } })), rows: d.rows.slice() }
      doctor(dd)
      return crossChecks(dd).map((c, i) => c.ok ? null : i).filter(i => i !== null)
    }
    eq('crossChecks: a label dropped from the relay\'s counts fails the sums and the recomputation', failing(dd => { dd.by_sport = dd.by_sport.filter(e => e.sport !== 'CFB') }), [0, 3])
    eq('crossChecks: a total that is not the rows fails the sums and the every-row check', failing(dd => { dd.total = 10 }), [0, 2])
    eq('crossChecks: rows missing from the pages fail the every-row check and the recomputation', failing(dd => { dd.rows = dd.rows.slice(0, 8) }), [2, 3])
    eq('crossChecks: an outcome count that does not add up fails the outcomes check alone', failing(dd => { dd.coverage.clean = 5 }), [1])
    eq('crossChecks: a count moved between outcomes inside one label fails the recomputation alone (the label still sums)', failing(dd => { dd.by_sport[1] = { ...dd.by_sport[1], outcomes: { clean: 2, 'retried-accepted': 0, refused: 0 } } }), [3])
    eq('crossChecks: a label whose outcomes do not add up to its rows fails the outcomes check and the recomputation', failing(dd => { dd.by_sport[1] = { ...dd.by_sport[1], outcomes: { clean: 0, 'retried-accepted': 1, refused: 0 } } }), [1, 3])
    eq('crossChecks: a label whose distinct-briefs count is wrong fails the recomputation alone', failing(dd => { dd.by_sport[3] = { ...dd.by_sport[3], briefs: 99 } }), [3])
    eq('crossChecks: a coverage that moved between pages fails the moved check alone', failing(dd => { dd.moved = true }), [4])
    eq('crossChecks: a verdict count moved between verdicts fails the recomputation alone', failing(dd => { dd.by_sport[3] = { ...dd.by_sport[3], first_verdicts: { agrees: 2, 'no-clear-reading': 1, 'contradicts-itself': 1 } } }), [3])
    eq('readDay: a page whose coverage differs from the first says moved', (await read((url) => { const r = served()(url); return new URL(url).searchParams.get('offset') === '4' ? { ...r, body: { ...r.body, coverage: { ...COV, rows: 10 } } } : r })).moved, true)

    // a served page that is not the route's shape is a failure, never an empty day
    const t = async f => (await sync(read(f))).threw ?? null
    ok('readDay: an HTTP 503 throws, naming the status', /HTTP 503/.test(await t(() => ({ status: 503, body: null }))))
    ok('readDay: ok:false throws, naming the error', /ok is false.*query_failed/.test(await t(() => ({ status: 200, body: { ok: false, error: 'query_failed' } }))))
    ok('readDay: the relay\'s catch-all answer throws', /not the route's shape/.test(await t(() => ({ status: 200, body: { error: 'path-not-whitelisted' } }))))
    ok('readDay: a count served as a string throws', /coverage\.rows is not a count/.test(await t(url => { const r = served()(url); return { ...r, body: { ...r.body, coverage: { ...COV, rows: '9' } } } })))
    ok('readDay: a missing by_sport throws', /by_sport is not an array/.test(await t(url => { const r = served()(url); const { by_sport, ...rest } = r.body; return { ...r, body: rest } })))
    ok('readDay: hasMore with no rows throws (the paging cannot end)', /cannot end/.test(await t(() => ({ status: 200, body: { ...served()('https://r.test/q?date=d&limit=4&offset=0').body, results: [], hasMore: true } }))))
    // the fake gives up after 10 pages, so that without the guard this row fails quickly and does not loop
    let asked = 0
    ok('readDay: a relay that answers the same page whatever the offset is stopped', /cannot end/.test(await t(() => { const first = served()('https://r.test/q?date=d&limit=4&offset=0'); return { ...first, body: { ...first.body, hasMore: ++asked < 10 } } })))
    ok('readDay: a network error throws, naming it', /HTTP 0 \(boom\)/.test(await t(() => ({ status: 0, body: null, error: 'boom' }))))
    eq('shapeProblems: the designed page has none', shapeProblems(served()('https://r.test/q?date=d&limit=4&offset=0').body), [])
    eq('shapeProblems: null is a problem, not a crash', shapeProblems(null).length, 1)
    const page0 = served()('https://r.test/q?date=d&limit=4&offset=0').body
    eq('shapeProblems: a missing hasMore is a problem', shapeProblems({ ...page0, hasMore: undefined }).length, 1)
    eq('shapeProblems: results that is not an array is a problem', shapeProblems({ ...page0, results: 'none' }).length, 1)
    eq('shapeProblems: a total that is not a count is a problem', shapeProblems({ ...page0, total: '9' }).length, 1)
    eq('shapeProblems: a label with no count for one outcome is a problem', shapeProblems({ ...page0, by_sport: [{ ...BY[1], outcomes: { clean: 1, refused: 0 } }] }).length, 1)
    eq('shapeProblems: a label with no first_verdicts is a problem', shapeProblems({ ...page0, by_sport: [{ ...BY[1], first_verdicts: null }] }).length, 1)
    eq('crossChecks: a relay that says 10 rows while serving 9 fails the sums and the every-row check', crossChecks(await read(served({ total: 10 }))).map((c, i) => c.ok ? null : i).filter(i => i !== null), [0, 2])

    // the per-label table: every rate beside its denominator
    const pl = perLabel(BY)
    eq('perLabel: NHL 1 hit of 4 rows, hit rate .25, refusal rate 0', [pl[3].sport, pl[3].of, pl[3].hits, pl[3].hit_rate, pl[3].refusal_rate], ['NHL', 4, 1, 0.25, 0])
    eq('perLabel: EFL League Two 1 refused of 2 rows', [pl[2].of, pl[2].refused, pl[2].hits, pl[2].hit_rate, pl[2].refusal_rate], [2, 1, 1, 0.5, 0.5])
    eq('perLabel: CFB counts a retried-accepted as a hit, not a refusal', [pl[1].hits, pl[1].refused, pl[1].retried_accepted, pl[1].refusal_rate], [1, 0, 1, 0])
    eq('perLabel: the label with no name stays in, with its own rows', [pl[0].sport, pl[0].of, pl[0].hits], [null, 1, 0])
    const noRows = perLabel([{ sport: 'X', rows: 0, briefs: 0, outcomes: { clean: 0, 'retried-accepted': 0, refused: 0 }, first_verdicts: {} }])[0]
    ok('perLabel: a label with no rows has no rate: null, not 0 and not NaN', noRows.hit_rate === null && noRows.refusal_rate === null, canon([noRows.hit_rate, noRows.refusal_rate]))
    eq('perLabel: a third of 3 rounds to four places', perLabel([{ sport: 'X', rows: 3, briefs: 1, outcomes: { clean: 2, 'retried-accepted': 1, refused: 0 }, first_verdicts: {} }])[0].hit_rate, 0.3333)

    // the record
    const rec = buildRecord({ date: '2026-12-19', partial: false, readAt: '2026-12-20T07:51:00.000Z', relay: 'https://r.test', day: d, checks: ch })
    eq('buildRecord: the keys', Object.keys(rec), ['schema', 'date', 'complete', 'read_at', 'relay', 'route', 'covers', 'coverage_line', 'coverage', 'empty', 'per_label', 'hits', 'pages', 'checks'])
    eq('buildRecord: schema, completeness and the coverage verbatim', [rec.schema, rec.complete, rec.empty, rec.coverage], [SCHEMA, true, false, COV])
    eq('buildRecord: only the hits are kept in full, in id order', rec.hits.map(r => [r.id, r.outcome, r.draft_text, r.candidate_text]), [[3, 'retried-accepted', 'draft', 'retry'], [4, 'refused', 'draft', 'retry'], [7, 'retried-accepted', 'draft', 'retry']])
    ok('buildRecord: the coverage line says rows read of total, labels, briefs, outcomes and that rows are not games', /read 9 of 9 rows/.test(rec.coverage_line) && /4 sport label\(s\) \(one with no label\)/.test(rec.coverage_line) && /6 distinct briefs/.test(rec.coverage_line) && /6 clean, 2 retried-accepted, 1 refused/.test(rec.coverage_line) && /not games/.test(rec.coverage_line), rec.coverage_line)
    ok('buildRecord: rows read and total are reported apart (8 read of 9)', /read 8 of 9 rows/.test(buildRecord({ date: '2026-12-19', partial: false, readAt: '2026-12-20T07:51:00.000Z', relay: 'r', day: { ...d, rows: d.rows.slice(0, 8) }, checks: [] }).coverage_line))
    ok('buildRecord: the checks it passed are in the file', rec.checks.length === 5 && rec.checks.every(c => c.ok))
    const emptyDay = { coverage: { rows: 0, briefs: 0, clean: 0, retried_accepted: 0, refused: 0 }, by_sport: [], total: 0, covers: 'c', rows: [], pages: 1, moved: false }
    const recE = buildRecord({ date: '2026-12-18', partial: false, readAt: '2026-12-20T07:51:00.000Z', relay: 'r', day: emptyDay, checks: crossChecks(emptyDay) })
    ok('buildRecord: an empty day says so and is still a valid record', recE.empty === true && /NO ROW for this UTC date/.test(recE.coverage_line) && recE.checks.every(c => c.ok) && recE.per_label.length === 0)
    ok('buildRecord: a partial day says so', /PARTIAL/.test(buildRecord({ date: '2026-12-19', partial: true, readAt: '2026-12-19T20:00:00.000Z', relay: 'r', day: d, checks: ch }).coverage_line))

    // the name, and that a file is never overwritten
    eq('recordName: the complete day', recordName({ date: '2026-12-19', partial: false, readAt: '2026-12-20T07:51:09.000Z' }), 'live-checks-by-sport-2026-12-19.json')
    eq('recordName: a partial day carries the time it was read', recordName({ date: '2026-12-19', partial: true, readAt: '2026-12-19T20:05:09.000Z' }), 'live-checks-by-sport-2026-12-19-partial-200509Z.json')
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'live-checks-record-selftest-')))
    try {
      const a = writeRecord(dir, 'x.json', { first: true })
      const before = readFileSync(a.path, 'utf8')
      const b = writeRecord(dir, 'x.json', { second: true })
      eq('writeRecord: the first write writes, the second says it exists', [a.state, b.state], ['wrote', 'exists'])
      eq('writeRecord: the first file is byte for byte what it was', readFileSync(a.path, 'utf8'), before)
      ok('writeRecord: the second write did not create anything else', existsSync(join(dir, 'x.json')))
    } finally { rmSync(dir, { recursive: true, force: true }) }

    // recordDay: the gates, and that nothing is written unless every check passed
    const NOW = new Date('2026-12-20T07:51:00.000Z')
    const td = realpathSync(mkdtempSync(join(tmpdir(), 'live-checks-record-day-')))
    const files = () => { try { return readdirSync(td).sort() } catch { return [] } }
    try {
      const good = await recordDay({ date: '2026-12-19', now: NOW, relay: 'https://r.test', getJson: get(served()), out: td, page: 4 })
      eq('recordDay: a good day is written under its own name, once', [good.ok, good.state, files()], [true, 'wrote', ['live-checks-by-sport-2026-12-19.json']])
      const onDisk = JSON.parse(readFileSync(good.path, 'utf8'))
      eq('recordDay: the file on disk is the record, whole', [onDisk.schema, onDisk.date, onDisk.complete, onDisk.coverage, onDisk.per_label.length, onDisk.hits.length, onDisk.checks.every(c => c.ok)], [SCHEMA, '2026-12-19', true, COV, 4, 3, true])
      const again = await recordDay({ date: '2026-12-19', now: new Date('2026-12-20T09:00:00.000Z'), relay: 'https://r.test', getJson: get(served()), out: td, page: 4 })
      eq('recordDay: a second run the same day leaves the file as it was', [again.ok, again.state, readFileSync(good.path, 'utf8') === JSON.stringify(onDisk, null, 1) + '\n'], [true, 'exists', true])
      const notOver = await recordDay({ date: '2026-12-20', now: NOW, getJson: get(served()), out: td })
      eq('recordDay: a day that is not over is refused, says so, and writes nothing', [notOver.ok, /not over yet/.test(notOver.message), files().length], [false, true, 1])
      const part = await recordDay({ date: '2026-12-20', partial: true, now: NOW, relay: 'https://r.test', getJson: get(served()), out: td, page: 4 })
      eq('recordDay: --partial records it under a name that says so', [part.ok, files().includes('live-checks-by-sport-2026-12-20-partial-075100Z.json'), part.record.complete], [true, true, false])
      const badDate = await recordDay({ date: 'yesterday', now: NOW, getJson: get(served()), out: td })
      eq('recordDay: a date that is not a date is refused', [badDate.ok, /YYYY-MM-DD/.test(badDate.message)], [false, true])
      const contradicts = await recordDay({ date: '2026-12-18', now: NOW, relay: 'https://r.test', getJson: get(url => { const r = served()(url); return { ...r, body: { ...r.body, by_sport: r.body.by_sport.filter(e => e.sport !== 'CFB') } } }), out: td, page: 4 })
      eq('recordDay: a day that contradicts itself is refused, names the checks, and writes nothing', [contradicts.ok, /contradicts itself/.test(contradicts.message), /the per-label rows sum/.test(contradicts.message), files().length], [false, true, true, 2])
      const down = await recordDay({ date: '2026-12-18', now: NOW, relay: 'https://r.test', getJson: get(() => ({ status: 503, body: null })), out: td })
      eq('recordDay: a relay that answers 503 is a failure naming the status, and writes nothing', [down.ok, /HTTP 503/.test(down.message), files().length], [false, true, 2])
      const older = await recordDay({ date: '2026-12-17', now: NOW, relay: 'https://r.test', getJson: get(served()), out: td, page: 4 })
      eq('recordDay: an older day is recorded under its own date, not yesterday\'s', [older.ok, older.record.date, older.record.route, files().includes('live-checks-by-sport-2026-12-17.json')], [true, '2026-12-17', '/quality/live-checks?date=2026-12-17', true])
    } finally { rmSync(td, { recursive: true, force: true }) }

    // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
    const n0 = bad.length; eq('MUST-FAIL', dayIsOver('2026-12-19', new Date('2026-12-20T00:00:00Z')), false)
    if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
    if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
    console.log('live-checks-record self-test: ok (the deliberately wrong expectation was refused)')
    console.log(`${checks}/${checks} checks passed`)
  }
  return run()
}

// ── the read (not run by --self-test) ───────────────────────────────────────────────────────�
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(`--${k}=`.length)
  const now = new Date()
  const r = await recordDay({ date: arg('date', yesterdayUTC(now)), partial: args.includes('--partial'), now, relay: arg('relay', RELAY), getJson, out: arg('out', 'outbox') })
  if (!r.ok) { console.error(r.message); process.exit(1) }
  console.log(JSON.stringify({ state: r.state, path: r.path, coverage_line: r.record.coverage_line, per_label: r.record.per_label.map(t => ({ sport: t.sport, of: t.of, hits: t.hits, refused: t.refused })) }))
  if (r.state === 'exists') console.log('already recorded: the file exists and was left as it was')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) await selfTest(); else await run(process.argv.slice(2)) }
