#!/usr/bin/env node
// mutation-shards.mjs: how the mutation table is cut into shards, balanced by what each entry costs.
//
// WHY (owner, 2026-12-16: "Chunk that to get that time down, we should never be in a position where an item takes an estimated 8-13 hours to run"). The table was cut round robin by position (`ids[k]`
// to shard k mod n), which ignores cost. Measured on verify-full run 49803948461 (sixteen shards, 2,588 entries, each shard's own log): the slowest shard took 53.6 minutes and the fastest 33.3, the mean
// was 42.1, and the wall clock of the run was set by the slowest. 339 entries (13%) cost 346 of the 590 minutes of mutation work; 1,130 entries cost 16 minutes between them. A position cut cannot see
// that. This one gives each entry, heaviest first, to the shard that is lightest so far (the longest-processing-time rule: the slowest shard is at most one entry above the mean plus the heaviest
// entry's cost, and the same inputs give the same cut on every runner).
//
// THE COST TABLE is `docs/mutation-costs.json`: seconds per entry id, read off a run's shard logs by `scripts/mutation-costs.mjs`. An id the table does not know costs the table's MEDIAN, and the
// count of such ids is printed wherever a cut is used (Rule 91): a table that knows 90% of the ids balances 90% of the work. A missing or malformed table is an error. It is never a silent round robin.
//
// EVERY CALLER CUTS THE SAME WAY: the harness (`--shard i/n`), `mutation-merge.mjs` (which checks each shard's artifact against the cut), `mutation-compare.mjs` and `mutation-bisect-plan.mjs` pass
// `tableCost()`. The cost function is a REQUIRED argument, so a caller that forgets it throws; the old round robin is `uniformCost`, and it is the same cut (item k to shard k mod n) because ties go to
// the lowest-numbered shard.
//
//   node scripts/mutation-shards.mjs --self-test
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createChecks, finish, isMain } from './checks.mjs'

export const parseShard = text => {
  const m = /^(\d+)\/(\d+)$/.exec(String(text ?? ''))
  if (!m) throw new Error(`--shard wants i/N (for example 3/8), got ${JSON.stringify(text)}`)
  const i = Number(m[1]), n = Number(m[2])
  if (n < 1 || i < 1 || i > n) throw new Error(`--shard ${text}: i must be between 1 and N`)
  return { i, n }
}

/** Every entry costs one: the cut this reduces to is the old round robin (positions i-1, i-1+n, ...). For synthetic ids in a self-test, never for the real table. */
export const uniformCost = () => 1

/** The cost table's text as `{ source, ids, median, known }`, or a thrown error that names what is wrong with it. */
export const readCostTable = text => {
  let t
  try { t = JSON.parse(text) } catch (e) { throw new Error(`the cost table is not JSON: ${e.message}`) }
  if (t === null || typeof t !== 'object' || Array.isArray(t)) throw new Error('the cost table is not an object')
  if (t.ids === null || typeof t.ids !== 'object' || Array.isArray(t.ids)) throw new Error('the cost table has no `ids` object')
  const entries = Object.entries(t.ids)
  if (entries.length === 0) throw new Error('the cost table names no id, so it has no median to give an id it does not know')
  for (const [id, c] of entries) {
    if (typeof c !== 'number' || !Number.isFinite(c) || c < 0) throw new Error(`the cost of ${JSON.stringify(id)} is ${JSON.stringify(c)}, not a non-negative number`)
  }
  const sorted = entries.map(([, c]) => c).sort((a, b) => a - b)
  const mid = sorted.length >> 1
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return { source: t.source ?? null, ids: t.ids, median, known: entries.length }
}

/** The cost function for the committed table. `.table` carries the table (source, median, known) so a caller can print what it cut by. Reads the file when called, never on import. */
export const tableCost = (path = new URL('../docs/mutation-costs.json', import.meta.url)) => {
  let text
  try { text = readFileSync(path, 'utf8') } catch (e) { throw new Error(`the cost table ${String(path)} cannot be read: ${e.message}. Rebuild it: node scripts/mutation-costs.mjs --run <a verify-full run id>`) }
  const table = readCostTable(text)
  const costOf = id => (Object.hasOwn(table.ids, id) ? table.ids[id] : table.median)
  costOf.table = table
  return costOf
}

const validCost = (c, id) => {
  if (typeof c !== 'number' || !Number.isFinite(c) || c < 0) throw new Error(`shardOf: the cost of ${JSON.stringify(id)} is ${JSON.stringify(c)}, not a non-negative number`)
  return c
}

/** Which shard (0-based) each id goes to, and every shard's load: heaviest entry first onto the lightest shard so far, ties to the lower index. */
export const planOf = (ids, n, costOf) => {
  if (typeof costOf !== 'function') throw new Error('shardOf needs the cost function (tableCost() for the real table, uniformCost for synthetic ids); there is no default cut')
  if (!Number.isInteger(n) || n < 1) throw new Error(`shardOf: n must be a positive integer, got ${n}`)
  const cost = ids.map(id => validCost(costOf(id), id))
  const order = ids.map((_, k) => k).sort((a, b) => cost[b] - cost[a] || a - b)
  const load = Array(n).fill(0)
  const shardOfPos = Array(ids.length)
  for (const k of order) {
    let lightest = 0
    for (let s = 1; s < n; s++) if (load[s] < load[lightest]) lightest = s
    load[lightest] += cost[k]
    shardOfPos[k] = lightest
  }
  return { shardOfPos, load }
}

/** The ids that shard `i` of `n` runs, in the table's own order. Every id lands in exactly one shard. */
export const shardOf = (ids, i, n, costOf) => {
  parseShard(`${i}/${n}`)
  const { shardOfPos } = planOf(ids, n, costOf)
  return ids.filter((_, k) => shardOfPos[k] === i - 1)
}

/** What a cut predicts, for the line a run prints and for the check: each shard's load in seconds, the mean, the heaviest, and how many ids the table did not know. */
export const statsOf = (ids, n, costOf) => {
  const { load } = planOf(ids, n, costOf)
  const mean = load.reduce((a, b) => a + b, 0) / n
  const known = costOf.table ? ids.filter(id => Object.hasOwn(costOf.table.ids, id)).length : ids.length
  return { n, ids: ids.length, loads: load, mean, max: Math.max(...load), min: Math.min(...load), unknown: ids.length - known }
}

if (isMain(import.meta.url) && process.argv.includes('--self-test')) {
  const { check, summarize } = createChecks()
  const ids = Array.from({ length: 60 }, (_, k) => `e${k}`)
  const skew = id => { const k = Number(id.slice(1)); return k % 11 === 0 ? 100 : k % 5 === 0 ? 30 : 1 }
  const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const throws = f => { try { f(); return false } catch { return true } }
  const parts = (list, n, cost) => Array.from({ length: n }, (_, s) => shardOf(list, s + 1, n, cost))

  for (const n of [1, 2, 7, 18]) {
    const all = parts(ids, n, skew).flat()
    check(`the cut gives every id to exactly one shard (n=${n}, skewed costs)`, all.length === ids.length && new Set(all).size === ids.length && ids.every(id => all.includes(id)), `${all.length} placed, ${new Set(all).size} distinct, ${ids.length} wanted`)
  }
  check('the same inputs give the same cut (every shard job computes it alone)', sameList(parts(ids, 7, skew), parts([...ids], 7, id => skew(id))))
  check('equal costs are the old round robin: shard i holds positions i-1, i-1+n, ...', [1, 2, 3, 4, 5].every(i => sameList(shardOf(ids, i, 5, uniformCost), ids.filter((_, k) => k % 5 === i - 1))))
  check('a shard lists its ids in the table\'s own order', parts(ids, 7, skew).every(p => sameList(p, [...p].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)))))
  {
    const loads = parts(ids, 7, skew).map(p => p.reduce((a, id) => a + skew(id), 0))
    check('the slowest shard is within the heaviest entry of the lightest', Math.max(...loads) - Math.min(...loads) <= 100, `loads ${loads.join(',')}`)
    const roundRobin = Array.from({ length: 7 }, (_, s) => ids.filter((_, k) => k % 7 === s).reduce((a, id) => a + skew(id), 0))
    check('and it beats the round robin on these skewed costs', Math.max(...loads) < Math.max(...roundRobin), `cost-balanced ${Math.max(...loads)} against round robin ${Math.max(...roundRobin)}`)
  }
  {
    const heavy = ids.filter(id => skew(id) === 100)
    const where = heavy.map(id => parts(ids, 7, skew).findIndex(p => p.includes(id)))
    check('the heaviest entries go to different shards while there are shards for them', new Set(where).size === heavy.length, `heavy ids ${heavy.join(',')} went to shards ${where.join(',')}`)
  }
  check('ties go to the lower shard: two equally heavy entries land in shards 1 and 2', sameList([shardOf(['a', 'b'], 1, 2, uniformCost), shardOf(['a', 'b'], 2, 2, uniformCost)], [['a'], ['b']]))
  check('shard 0, shard n+1 and a malformed spec are refused', throws(() => shardOf(['a'], 0, 2, uniformCost)) && throws(() => shardOf(['a'], 3, 2, uniformCost)) && throws(() => parseShard('3-8')))
  check('parseShard reads 3/8', sameList(parseShard('3/8'), { i: 3, n: 8 }))
  check('a call with no cost function is refused by the guard that names the fix, not by a TypeError from calling undefined', [undefined, 'cost', 7, null].every(c => { try { shardOf(ids, 1, 2, c); return false } catch (e) { return /needs the cost function/.test(e.message) } }))
  check('a negative, NaN or missing cost is refused, naming the id', ['-1', 'NaN', 'undefined'].every(w => { try { shardOf(['a'], 1, 1, () => (w === '-1' ? -1 : w === 'NaN' ? NaN : undefined)); return false } catch (e) { return /"a"/.test(e.message) } }))

  const dir = mkdtempSync(join(tmpdir(), 'mutshards-'))
  const tableAt = ids => { const f = join(dir, `t${Math.random().toString(36).slice(2)}.json`); writeFileSync(f, JSON.stringify({ source: { run: 1 }, ids })); return f }
  const f3 = tableCost(tableAt({ a: 2, b: 4, c: 10 }))
  check('the median of an odd count is the middle value; an even count is the mean of the middle two', f3.table.median === 4 && tableCost(tableAt({ a: 2, b: 4, c: 10, d: 20 })).table.median === 7)
  check('an id the table does not know costs the median, a known one its own cost, and a name on Object.prototype is not known', f3('zzz') === 4 && f3('c') === 10 && f3('a') === 2 && f3('constructor') === 4 && f3('toString') === 4)
  check('a table that is not JSON, not an object, without ids, empty, or with a bad cost is refused', [
    'not json', '[]', '{}', '{"ids":[]}', '{"ids":{}}', '{"ids":{"a":-1}}', '{"ids":{"a":"3"}}', '{"ids":{"a":null}}',
  ].every(text => throws(() => readCostTable(text))))
  {
    const st = statsOf(['a', 'b', 'c', 'x', 'y'], 2, f3)
    check('statsOf counts the ids the table does not know and reports the heaviest shard', st.unknown === 2 && st.ids === 5 && st.max >= st.mean && st.max === Math.max(...st.loads) && st.min === Math.min(...st.loads), JSON.stringify(st))
    const s3 = statsOf(['a', 'b', 'c'], 2, f3)
    check('statsOf reports each shard\'s load, the mean, the heaviest and the lightest apart (costs 2, 4, 10 over two shards: 10 and 6)', s3.loads.join() === '10,6' && s3.mean === 8 && s3.max === 10 && s3.min === 6 && s3.unknown === 0, JSON.stringify(s3))
    check('statsOf of a cut by costs without a table knows every id (uniformCost has none to miss)', statsOf(['a', 'b'], 2, uniformCost).unknown === 0)
  }
  check('a missing table file is an error that says how to rebuild it', (() => { try { tableCost('/nonexistent/mutation-costs.json'); return false } catch (e) { return /cannot be read/.test(e.message) && /mutation-costs\.mjs --run/.test(e.message) } })())
  check('statsOf refuses a split into no shards, as shardOf does (a mean over zero shards is not a number)', throws(() => statsOf(['a'], 0, uniformCost)) && throws(() => statsOf(['a'], 1.5, uniformCost)))
  {
    // THE REAL CALL SITES. The cut is only the same in every shard job and in the merge if every one of them passes the committed table: a site left on `uniformCost` cuts by position, and the merge would refuse every shard
    // as "not the table's cut" on the first real run. These are read with the comments AND the strings blanked (a comment naming `tableCost()` is not a call, and the mutation table in mutation-check.mjs holds each of these calls as a `find:` string, which a text match on that file cannot tell from the call), and each pins the exact call the other scripts' self-tests cannot reach
    // (their real paths write the baseline or spawn the harness).
    const { blankNonCode } = await import('./strip-non-code.mjs')   // lazily: the harness imports this module, and its import graph is listed file by file (SELF_SOURCES in mutation-check.mjs)
    const codeOf = (() => { const seen = new Map(); return file => { if (!seen.has(file)) seen.set(file, blankNonCode(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'))); return seen.get(file) } })()
    const SITES = [
      ['scripts/mutation-check.mjs', 'reads the table when --shard is given', /const shardCost = shardSpec \? \(\(\) => \{ try \{ return tableCost\(\) \}/],
      ['scripts/mutation-check.mjs', 'cuts the shard by it', /shardOf\(eligible\.map\(m => m\.id\), shardSpec\.i, shardSpec\.n, shardCost\)/],
      ['scripts/mutation-merge.mjs', 'demands the cut the shards were made by', /mergeShards\(\{ files, allIds, sha, n, costOf: tableCost\(\), readProblems \}\)/],
      ['scripts/mutation-compare.mjs', 'demands the cut the shards were made by', /mergeShards\(\{ files: set\.files, allIds, sha, n, costOf: tableCost\(\)/],
      ['scripts/mutation-bisect-plan.mjs', 'plans the chunks of the shard a real run cuts', /shardOf\(JSON\.parse\(r\.stdout\), i, n, tableCost\(\)\)/],
    ]
    const missing = SITES.filter(([file, , re]) => !re.test(codeOf(file)))
    check(`every real cut of the table passes the committed cost table (${SITES.length} call sites in ${new Set(SITES.map(s => s[0])).size} scripts)`, missing.length === 0, missing.map(([file, what]) => `${file} ${what}`).join('; '))
  }
  check('the committed table loads and knows its ids', (() => { try { const f = tableCost(); return f.table.known > 0 && f.table.median >= 0 } catch (e) { return false } })())
  rmSync(dir, { recursive: true, force: true })
  finish(summarize())
}
