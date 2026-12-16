#!/usr/bin/env node
// mutation-bisect-plan.mjs: splits one slice of the mutation table into small chunks, for .github/workflows/mutation-bisect.yml, which runs each chunk as its own job in parallel.
//
// WHY (Rule 42, 2026-12-15): a hung mutation in `mutation shard 8 of 8` cost two full `verify-full` runs of 2.5 hours each and was still unnamed. The harness prints verdicts at the end, so a cancelled
// shard's log said nothing of where it stopped. A chunk of about 16 neighbouring ids is one short job; the chunk that does not finish is the one holding the hung mutation, and its log ends in the harness's
// `start [<id>] k of N` line, which names it.
//
//   node scripts/mutation-bisect-plan.mjs --self-test
//   node scripts/mutation-bisect-plan.mjs --shard 8/8 --chunks 19 [--ids a,b,c]   prints the matrix `{ "include": [{ "chunk": 1, "ids": "a,b,..." }, ...] }` as one line of JSON
//
// `--ids` replaces the slice with an explicit comma-separated list (a second round: the chunk that hung, split again). The ids are read from the table by the harness's own `--list-ids`, and the slice is
// cut by the harness's own `shardOf` with the committed cost table (`tableCost()`), so the chunks are the ones a real shard runs.
import { spawnSync } from 'node:child_process'
import { isMain } from './checks.mjs'
import { shardOf, tableCost, uniformCost } from './mutation-lib.mjs'

/** Contiguous blocks, in the table's own order, none empty while there are ids for them: sizes differ by at most one. Contiguous and not round-robin, so that a mutation whose effect leaks into the next ones
 *  (a stray process, a file left moved) still has its neighbours beside it in the same job, as it does in a real shard. */
export const chunksOf = (ids, n) => {
  if (!Number.isInteger(n) || n < 1) throw new Error(`chunks must be a positive integer, got ${n}`)
  const k = Math.min(n, ids.length)
  const base = Math.floor(ids.length / k), extra = ids.length % k
  let at = 0
  return Array.from({ length: k }, (_, c) => { const size = base + (c < extra ? 1 : 0); const out = ids.slice(at, at + size); at += size; return out })
}

/** The problems with a plan against the ids it must cover: an id dropped, an id twice, an empty chunk, an id that is not in the slice. [] when there are none. */
export const problemsWith = (chunks, ids) => {
  const out = []
  const seen = new Map()
  for (const [c, list] of chunks.entries()) {
    if (list.length === 0) out.push(`chunk ${c + 1} is empty`)
    for (const id of list) seen.set(id, (seen.get(id) ?? 0) + 1)
  }
  for (const id of ids) if (!seen.has(id)) out.push(`${id} is in no chunk`)
  for (const [id, k] of seen) { if (k > 1) out.push(`${id} is in ${k} chunks`); if (!ids.includes(id)) out.push(`${id} is not in the slice`) }
  return out
}

export const matrixOf = chunks => ({ include: chunks.map((list, c) => ({ chunk: c + 1, ids: list.join(',') })) })

const selfTest = () => {
  const ids = Array.from({ length: 23 }, (_, i) => `m${i}`)
  const good = chunksOf(ids, 5)
  const fails = []
  const expect = (name, cond) => { if (!cond) fails.push(name) }
  expect('a good plan has no problems', problemsWith(good, ids).length === 0)
  expect('chunk sizes differ by at most one', Math.max(...good.map(c => c.length)) - Math.min(...good.map(c => c.length)) <= 1)
  expect('the chunks, end to end, are the slice in its own order', good.flat().join() === ids.join())
  expect('more chunks than ids gives one id per chunk, none empty', chunksOf(ids.slice(0, 3), 9).length === 3 && problemsWith(chunksOf(ids.slice(0, 3), 9), ids.slice(0, 3)).length === 0)
  expect('the matrix joins ids with commas and numbers chunks from 1', matrixOf([['a', 'b'], ['c']]).include[0].ids === 'a,b' && matrixOf([['a', 'b'], ['c']]).include[1].chunk === 2)
  const dropped = good.map((c, i) => i === 0 ? c.slice(1) : c)
  expect('a DROPPED id is named', problemsWith(dropped, ids).some(p => p === `${good[0][0]} is in no chunk`))
  const doubled = good.map((c, i) => i === 1 ? [...c, good[0][0]] : c)
  expect('a DOUBLED id is named', problemsWith(doubled, ids).some(p => p === `${good[0][0]} is in 2 chunks`))
  expect('an EMPTY chunk is named', problemsWith([...good, []], ids).some(p => p === `chunk ${good.length + 1} is empty`))
  expect('a STRANGER id is named', problemsWith([...good.slice(0, -1), [...good.at(-1), 'zzz']], ids).some(p => p === 'zzz is not in the slice'))
  expect('a chunk count of 0 is refused', (() => { try { chunksOf(ids, 0); return false } catch { return true } })())
  // the cut is the harness's own: shard 3 of 4 of the ids is what shardOf gives, and the plan covers it exactly
  const slice = shardOf(ids, 3, 4, uniformCost)
  expect('a slice cut by shardOf is covered exactly', problemsWith(chunksOf(slice, 2), slice).length === 0 && slice.length > 0)
  if (fails.length) { for (const f of fails) console.error(`FAIL: ${f}`); console.error(`mutation-bisect-plan self-test: ${fails.length} failing`); process.exit(1) }
  console.log('mutation-bisect-plan self-test PASS (11 checks, 4 broken plans each named)')
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  const arg = name => { const k = args.indexOf(name); return k >= 0 ? args[k + 1] : undefined }
  if (args.includes('--self-test')) selfTest()
  else {
    const chunks = Number(arg('--chunks') ?? 19)
    let slice
    if (arg('--ids')) slice = arg('--ids').split(',').filter(Boolean)
    else {
      const [i, n] = String(arg('--shard') ?? '8/8').split('/').map(Number)
      const r = spawnSync(process.execPath, ['scripts/mutation-check.mjs', '--list-ids'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
      if (r.status !== 0) { console.error(`mutation-check --list-ids failed (exit ${r.status}): ${String(r.stderr).slice(0, 300)}`); process.exit(1) }
      slice = shardOf(JSON.parse(r.stdout), i, n, tableCost())
    }
    const plan = chunksOf(slice, chunks)
    const problems = problemsWith(plan, slice)
    if (problems.length || slice.length === 0) { console.error(`mutation-bisect-plan: ${slice.length === 0 ? 'the slice is empty' : problems.join('; ')}`); process.exit(1) }
    console.error(`mutation-bisect-plan: ${slice.length} ids in ${plan.length} chunks of ${Math.min(...plan.map(c => c.length))} to ${Math.max(...plan.map(c => c.length))}`)
    console.log(JSON.stringify(matrixOf(plan)))
  }
}
