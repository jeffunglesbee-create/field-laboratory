#!/usr/bin/env node
// mutation-costs.mjs: what each mutation-table entry costs on a runner, read off a verify-full run's shard logs, so the table can be cut into shards of equal cost (scripts/mutation-shards.mjs).
//
// WHERE THE COST COMES FROM. The harness prints `  start [<id>] k of N` when it begins an entry, and every line of a job log carries a timestamp. An entry's cost is the time from its own `start` line to the
// next one (the last entry's ends at the harness's `  wrote <file>: N record(s), M survived` line). That time is the whole entry: the watch build, the mutation, the expectation, and the restore.
// Measured on run 49803948461 (2,588 entries in 16 logs): the entries cost 0.2 to 190 seconds, 339 of them cost 346 of the 590 minutes, and a log gives every entry, not a sample.
//
//   node scripts/mutation-costs.mjs --run <verify-full run id> [--out docs/mutation-costs.json]   read the run's shard jobs through the API, write the table
//   node scripts/mutation-costs.mjs --logs <dir> [--out ...]                                       the same from saved `shard-*.log` files (a sandbox with no API)
//   node scripts/mutation-costs.mjs --check [--shards N]                                           the table against the harness's current ids: coverage and the predicted cut; exit 1 when stale
//   node scripts/mutation-costs.mjs --self-test
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createChecks, finish, isMain } from './checks.mjs'
import { readCostTable, statsOf, tableCost } from './mutation-shards.mjs'

const STAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) (.*)$/
const START = /^\s+start \[(.+?)\] (\d+) of (\d+)\s*$/
const WROTE = /^\s+wrote \S+: (\d+) record\(s\), (\d+) survived\s*$/

/**
 * One shard's log text to its entries' costs. Throws on a log that cannot be read as a sequence (time going backwards, a repeated id, k not increasing): a cost taken from a broken sequence is a
 * wrong number that would unbalance every later cut. The last entry has no cost when the log has no `wrote` line (a cancelled job's has none): that is counted in `unmeasured`, never guessed.
 */
export const parseShardLog = text => {
  const starts = []
  let wroteAt = null
  for (const line of String(text).split('\n')) {
    const m = STAMP.exec(line.replace(/\r$/, ''))
    if (!m) continue
    const at = Date.parse(m[1])
    const s = START.exec(m[2])
    if (s) {
      if (starts.length && at < starts.at(-1).at) throw new Error(`the time goes backwards at start [${s[1]}]`)
      if (starts.length && Number(s[2]) <= starts.at(-1).k) throw new Error(`k does not increase at start [${s[1]}] (${s[2]} after ${starts.at(-1).k})`)
      if (starts.some(x => x.id === s[1])) throw new Error(`start [${s[1]}] appears twice in one log`)
      starts.push({ id: s[1], k: Number(s[2]), n: Number(s[3]), at })
    } else if (WROTE.test(m[2]) && starts.length) wroteAt = at
  }
  const entries = starts.map((s, q) => {
    const end = q + 1 < starts.length ? starts[q + 1].at : wroteAt
    return { id: s.id, secs: end === null ? null : (end - s.at) / 1000 }
  })
  return { entries, unmeasured: entries.filter(e => e.secs === null).length, of: starts.length ? starts[0].n : 0 }
}

/** Shard logs (name to text) to the table's ids. An id in two logs is an error: the shards are a partition, so a repeat means two different tables were cut. */
export const costsFromLogs = logs => {
  const ids = {}
  let unmeasured = 0, entries = 0
  for (const [name, text] of Object.entries(logs)) {
    let p
    try { p = parseShardLog(text) } catch (e) { throw new Error(`${name}: ${e.message}`) }
    if (p.entries.length === 0) throw new Error(`${name}: no \`start [id] k of N\` line, so this is not a shard log of the harness`)
    entries += p.entries.length
    unmeasured += p.unmeasured
    for (const e of p.entries) {
      if (e.secs === null) continue
      if (Object.hasOwn(ids, e.id)) throw new Error(`${name}: ${e.id} is also in another log`)
      ids[e.id] = Math.round(e.secs * 10) / 10
    }
  }
  const sorted = Object.fromEntries(Object.entries(ids).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  return { ids: sorted, entries, unmeasured }
}

/** The table text for a run: sorted ids, the run and its commit named, the time the run ended (not now, so the same run gives the same file). */
export const tableText = ({ run, sha, endedAt, jobs, ids }) => `${JSON.stringify({ source: { run, sha, endedAt, shardLogs: jobs }, unit: 'seconds', ids }, null, 1)}\n`

/** The table against the harness's ids: how many it measured, how many cost the median, how many it names that the harness no longer has. */
export const coverageOf = (harnessIds, table) => {
  const have = new Set(harnessIds)
  const measured = harnessIds.filter(id => Object.hasOwn(table.ids, id)).length
  const stale = Object.keys(table.ids).filter(id => !have.has(id)).length
  return { ids: harnessIds.length, measured, unknown: harnessIds.length - measured, stale, known: table.known, median: table.median }
}

const repoOf = () => {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY
  const r = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' })
  const m = /([^/:]+\/[^/]+?)(?:\.git)?$/.exec(String(r.stdout).trim())
  if (!m) throw new Error('no GITHUB_REPOSITORY and no origin URL to read the repository from')
  return m[1]
}
// A runner's `gh` (2026-12-16, refresh run 49926314866) refuses the text of a job log that holds terminal escape codes, which the colour of a step's output does, unless it is given
// `--allow-escape-sequences`. An older `gh` (2.89.0, the sandbox's) has neither the refusal nor the flag and rejects the flag as an unknown one. So the flag goes exactly where `gh` knows it, and
// that is asked of `gh` itself with a call that cannot fail any other way (`rate_limit` is free); any answer but "unknown flag" (a refusal for the network, a missing `gh`) leaves the flag on, so the
// real call fails loudly with its own reason instead of being mistaken for an old `gh`.
export const knowsEscapeFlag = stderr => !/unknown flag/i.test(String(stderr))
export const ghArgsOf = (path, knows) => ['api', ...(knows ? ['--allow-escape-sequences'] : []), path]
const gh = (path, knows) => {
  const r = spawnSync('gh', ghArgsOf(path, knows), { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  if (r.status !== 0) throw new Error(`gh api ${path} failed (exit ${r.status}): ${String(r.stderr).slice(0, 300)}`)
  return r.stdout
}

export const readRun = runId => {
  const repo = repoOf()
  const knows = knowsEscapeFlag(spawnSync('gh', ['api', '--allow-escape-sequences', 'rate_limit'], { encoding: 'utf8' }).stderr)
  const run = JSON.parse(gh(`repos/${repo}/actions/runs/${runId}`, knows))
  const jobs = JSON.parse(gh(`repos/${repo}/actions/runs/${runId}/jobs?per_page=100`, knows)).jobs.filter(j => /mutation shard \d+ of \d+/.test(j.name))
  if (jobs.length === 0) throw new Error(`run ${runId} has no \`mutation shard i of N\` job (is it a verify-full run?)`)
  const logs = Object.fromEntries(jobs.map(j => [j.name, gh(`repos/${repo}/actions/jobs/${j.id}/logs`, knows)]))
  return { run: Number(runId), sha: run.head_sha, endedAt: run.updated_at, jobs: jobs.length, logs }
}

const shardCountOfWorkflow = () => {
  const m = /GATE_MUTATION_SHARDS: '(\d+)'/.exec(readFileSync(new URL('../.github/workflows/verify-full.yml', import.meta.url), 'utf8'))
  if (!m) throw new Error('verify-full.yml names no GATE_MUTATION_SHARDS')
  return Number(m[1])
}

const MIN_MEASURED = 0.9    // a table that knows less than this of the harness's ids is balancing the minority of the work
const MAX_STALE = 0.25      // a table most of whose ids are gone is a different table's cost
const MAX_SKEW = 1.1        // a cut whose slowest shard is more than this far over the mean is not balancing

/** What is wrong with the table beside the harness's ids (`coverageOf`) and the cut it predicts (`statsOf`), as sentences. None means the table is fit to cut by. */
export const problemsOf = (c, st) => {
  const problems = []
  if (c.measured / c.ids < MIN_MEASURED) problems.push(`the table measured ${(100 * c.measured / c.ids).toFixed(1)}% of the harness's ids, under ${100 * MIN_MEASURED}%`)
  if (c.stale / c.known > MAX_STALE) problems.push(`${(100 * c.stale / c.known).toFixed(1)}% of the table's ids are not in the harness, over ${100 * MAX_STALE}%`)
  if (st.max > st.mean * MAX_SKEW) problems.push(`the predicted slowest shard is ${(100 * (st.max / st.mean - 1)).toFixed(1)}% over the mean, over ${Math.round(100 * (MAX_SKEW - 1))}%`)
  return problems
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  const arg = name => { const k = args.indexOf(name); return k >= 0 ? args[k + 1] : undefined }
  if (args.includes('--self-test')) {
    const { check, summarize } = createChecks()
    const throws = f => { try { f(); return false } catch { return true } }
    // The first four entries and the `wrote` line of shard 8 of run 49803948461, as the log has them (a real excerpt, not a model of one).
    const REAL = [
      '2026-12-16T13:15:06.8195601Z   baseline NOT written: --shard 8/16 covers 40 expectation(s) of the full suite, and the artifact is the full run\'s',
      '2026-12-16T13:15:06.8216878Z   start [gate-unanswerable-d] 1 of 162',
      '2026-12-16T13:15:27.7534004Z   build driver: watch, ready in 20924 ms, clean digest fcc6aca03a9fbeb3',
      '2026-12-16T13:15:41.0207507Z   start [outlet-class-dropped] 2 of 162',
      '2026-12-16T13:15:54.6967655Z   start [venue-us-bank-stadium-zone-changed] 3 of 162',
      '2026-12-16T13:15:57.9191104Z   start [venue-names-at-ignores-coordinate] 4 of 162',
      '2026-12-16T14:01:40.6366258Z   wrote /home/runner/work/_temp/mutation-shard-8-of-16.json: 162 record(s), 0 survived',
    ].join('\n')
    const real = parseShardLog(REAL)
    check('a real excerpt: each entry runs to the next `start` line, build driver lines in between included', real.entries.map(e => e.secs.toFixed(1)).slice(0, 3).join() === '34.2,13.7,3.2', real.entries.map(e => e.secs).join())
    check('a real excerpt: the last entry runs to the `wrote` line, and nothing is unmeasured', real.entries[3].secs.toFixed(1) === '2742.7' && real.unmeasured === 0 && real.of === 162, JSON.stringify(real.entries[3]))
    const log = (rows, wrote) => [...rows.map(([t, id, k]) => `${t} ${' '.repeat(2)}start [${id}] ${k} of 9`), ...(wrote ? [`${wrote} ${' '.repeat(2)}wrote /tmp/x.json: ${rows.length} record(s), 0 survived`] : [])].join('\n')
    const T = s => `2026-12-16T10:00:${String(s).padStart(2, '0')}.000Z`
    check('a log with no `wrote` line leaves the last entry unmeasured and counts it', (() => { const p = parseShardLog(log([[T(0), 'a', 1], [T(5), 'b', 2]], null)); return p.entries[0].secs === 5 && p.entries[1].secs === null && p.unmeasured === 1 })())
    check('an unmeasured entry is left out of the table, not given a cost', (() => { const c = costsFromLogs({ s: log([[T(0), 'a', 1], [T(5), 'b', 2]], null) }); return !('b' in c.ids) && c.ids.a === 5 && c.unmeasured === 1 })())
    check('time going backwards is refused', throws(() => parseShardLog(log([[T(9), 'a', 1], [T(3), 'b', 2]], T(20)))))
    check('a repeated k and a repeated id are refused', throws(() => parseShardLog(log([[T(0), 'a', 1], [T(3), 'b', 1]], T(20)))) && throws(() => parseShardLog(log([[T(0), 'a', 1], [T(3), 'a', 2]], T(20)))))
    check('an id in two shard logs is refused, and a log with no `start` line is not a shard log', throws(() => costsFromLogs({ s1: log([[T(0), 'a', 1]], T(5)), s2: log([[T(0), 'a', 1]], T(5)) })) && throws(() => costsFromLogs({ s: 'nothing here' })))
    check('lines that merely mention `start [x]` without the harness\'s indent and stamp are not entries', parseShardLog(`start [fake] 1 of 2\n${T(0)} start [fake] 1 of 2\n${log([[T(1), 'real', 1]], T(4))}`).entries.length === 1)
    check('costs are rounded to a tenth of a second and the ids come out sorted', (() => { const c = costsFromLogs({ s: [`2026-12-16T10:00:00.000Z   start [zed] 1 of 2`, `2026-12-16T10:00:01.234Z   start [abe] 2 of 2`, `2026-12-16T10:00:03.000Z   wrote /t.json: 2 record(s), 0 survived`].join('\n') }); return Object.keys(c.ids).join() === 'abe,zed' && c.ids.zed === 1.2 && c.ids.abe === 1.8 })())
    check('the table text reads back through the table reader, run and sha kept', (() => { const t = readCostTable(tableText({ run: 7, sha: 'abc', endedAt: 'x', jobs: 1, ids: { a: 1, b: 3 } })); return t.known === 2 && t.median === 2 && t.source.run === 7 && t.source.sha === 'abc' })())
    check('coverage counts measured, unknown (cost the median) and stale ids', (() => { const c = coverageOf(['a', 'b', 'c'], readCostTable('{"ids":{"a":1,"b":2,"old":3}}')); return c.ids === 3 && c.measured === 2 && c.unknown === 1 && c.stale === 1 && c.median === 2 })())
    check('a `wrote` line before the first `start` (and none after the last) does not give the last entry a cost: it stays unmeasured, not negative', (() => { const p = parseShardLog([`${T(1)}   wrote /tmp/early.json: 0 record(s), 0 survived`, log([[T(5), 'a', 1], [T(9), 'b', 2]], null)].join('\n')); return p.entries[1].secs === null && p.unmeasured === 1 })())
    check('the same logs read in either order give the same table file', (() => { const a = log([[T(0), 'a', 1]], T(3)), b = log([[T(0), 'b', 1]], T(7)); const f = ls => tableText({ run: 1, sha: 's', endedAt: 'e', jobs: 2, ids: costsFromLogs(ls).ids }); return f({ x: a, y: b }) === f({ y: b, x: a }) && f({ x: a, y: b }).indexOf('"a"') < f({ x: a, y: b }).indexOf('"b"') })())
    {
      const cov = (ids, measured, stale, known) => ({ ids, measured, unknown: ids - measured, stale, known, median: 3 })
      const st = (mean, max) => ({ mean, max, min: mean, n: 4, ids: 1, loads: [], unknown: 0 })
      check('a table that is fit to cut by has no problem', problemsOf(cov(100, 100, 0, 100), st(100, 100)).length === 0)
      check('a table that measured under 90% of the ids is a problem, and exactly 90% is not', problemsOf(cov(100, 89, 0, 100), st(100, 100)).some(w => /measured 89\.0%/.test(w)) && problemsOf(cov(100, 90, 0, 100), st(100, 100)).length === 0)
      check('a table with over 25% of its ids gone from the harness is a problem, and exactly 25% is not', problemsOf(cov(100, 100, 26, 100), st(100, 100)).some(w => /26\.0% of the table's ids/.test(w)) && problemsOf(cov(100, 100, 25, 100), st(100, 100)).length === 0)
      check('a cut whose slowest shard is over 10% above the mean is a problem, and exactly 10% is not', problemsOf(cov(100, 100, 0, 100), st(100, 111)).some(w => /11\.0% over the mean, over 10%/.test(w)) && problemsOf(cov(100, 100, 0, 100), st(100, 110)).length === 0)
      check('every problem is reported, not the first', problemsOf(cov(100, 50, 50, 100), st(100, 200)).length === 3)
    }
    // THE REAL SPAWN PATH, against a `gh` that is a file on PATH (a model of gh's two behaviours, not gh): the runner's refuses a log without the flag and answers it with the flag; the sandbox's has no
    // such flag and says so. `readRun` must read the same job log from either, and it is the only code that asks. The runner's refusal is the text that failed run 49926314866.
    {
      const bin = mkdtempSync(join(tmpdir(), 'costs-gh-'))
      const stub = mode => {
        writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node
const a = process.argv.slice(2), path = a.at(-1), flag = a.includes('--allow-escape-sequences'), mode = ${JSON.stringify(mode)}
const say = (t, code = 0) => { (code ? process.stderr : process.stdout).write(t); process.exit(code) }
if (a[0] !== 'api') say('not an api call', 2)
if (flag && mode === 'old') say('unknown flag: --allow-escape-sequences', 1)
if (path === 'rate_limit') say('{}')
if (path === 'repos/o/r/actions/runs/7') say(JSON.stringify({ head_sha: 'abc', updated_at: 't' }))
if (path === 'repos/o/r/actions/runs/7/jobs?per_page=100') say(JSON.stringify({ jobs: [{ name: 'mutation shard 1 of 2', id: 11 }, { name: 'full', id: 12 }] }))
if (path === 'repos/o/r/actions/jobs/11/logs') {
  if (mode === 'new' && !flag) say('the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway', 1)
  say('\\u001b[36;1mthe log\\u001b[0m')
}
say('no such path ' + path, 1)
`)
        chmodSync(join(bin, 'gh'), 0o755)
      }
      const readWith = mode => {
        stub(mode)
        const was = { PATH: process.env.PATH, GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY }
        process.env.PATH = `${bin}:${was.PATH}`; process.env.GITHUB_REPOSITORY = 'o/r'
        try { return readRun(7) } catch (e) { return { error: e.message } } finally { process.env.PATH = was.PATH; if (was.GITHUB_REPOSITORY === undefined) delete process.env.GITHUB_REPOSITORY; else process.env.GITHUB_REPOSITORY = was.GITHUB_REPOSITORY }
      }
      const LOG = '\u001b[36;1mthe log\u001b[0m'
      const fresh = readWith('new'), old = readWith('old')
      check('a gh that refuses escape codes without its flag: the run is read, the log with its escape codes intact', fresh.error === undefined && fresh.logs['mutation shard 1 of 2'] === LOG && fresh.sha === 'abc', fresh.error ?? JSON.stringify(fresh.logs))
      check('a gh that has no such flag (it would reject it as unknown): the run is read the same, with no flag passed', old.error === undefined && old.logs['mutation shard 1 of 2'] === LOG && old.sha === 'abc', old.error ?? JSON.stringify(old.logs))
      rmSync(bin, { recursive: true, force: true })
    }
    check('the flag is asked about by its answer: only "unknown flag" means gh lacks it; a network error, an empty answer and a missing gh (no stderr at all) leave it on', knowsEscapeFlag('unknown flag: --allow-escape-sequences') === false && knowsEscapeFlag('Unknown flag') === false && knowsEscapeFlag('') === true && knowsEscapeFlag('HTTP 502: Bad Gateway') === true && knowsEscapeFlag(null) === true && knowsEscapeFlag(undefined) === true)
    check('the argument list puts the flag after `api` and before the path, only when gh knows it', JSON.stringify(ghArgsOf('p?x=1', true)) === '["api","--allow-escape-sequences","p?x=1"]' && JSON.stringify(ghArgsOf('p', false)) === '["api","p"]')
    finish(summarize())
  } else if (args.includes('--check')) {
    const r = spawnSync(process.execPath, ['scripts/mutation-check.mjs', '--list-ids'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    if (r.status !== 0) { console.error(`mutation-check --list-ids failed (exit ${r.status}): ${String(r.stderr).slice(0, 300)}`); process.exit(1) }
    const harnessIds = JSON.parse(r.stdout)
    const costOf = tableCost()
    const n = Number(arg('--shards') ?? shardCountOfWorkflow())
    const c = coverageOf(harnessIds, costOf.table)
    const st = statsOf(harnessIds, n, costOf)
    const minutes = x => (x / 60).toFixed(1)
    console.log(`cost table: run ${costOf.table.source?.run} (${String(costOf.table.source?.sha).slice(0, 8)}), ${c.known} ids; the harness has ${c.ids}: ${c.measured} measured, ${c.unknown} cost the median ${c.median} s; ${c.stale} ids in the table are not in the harness`)
    console.log(`the cut into ${n} shards predicts a slowest shard of ${minutes(st.max)} minutes of mutation work against a mean of ${minutes(st.mean)} and a lightest of ${minutes(st.min)}`)
    const problems = problemsOf(c, st)
    if (problems.length) { console.error(`mutation-costs --check FAILED: ${problems.join('; ')}. Rebuild it: node scripts/mutation-costs.mjs --run <the newest verify-full run id>`); process.exit(1) }
    console.log('mutation-costs --check PASS')
  } else if (args.includes('--run') || args.includes('--logs')) {
    let source, logs
    if (args.includes('--run')) { const r = readRun(arg('--run')); logs = r.logs; source = { run: r.run, sha: r.sha, endedAt: r.endedAt, jobs: r.jobs } }
    else {
      const dir = arg('--logs')
      logs = Object.fromEntries(readdirSync(dir).filter(f => /^shard-\d+\.log$/.test(f)).sort().map(f => [f, readFileSync(join(dir, f), 'utf8')]))
      source = { run: null, sha: null, endedAt: null, jobs: Object.keys(logs).length }
    }
    const c = costsFromLogs(logs)
    if (c.unmeasured > 0) { console.error(`mutation-costs: ${c.unmeasured} of ${c.entries} entries have no cost (a log ended before its \`wrote\` line, as a cancelled job's does); nothing is written from a cancelled run`); process.exit(1) }
    const out = arg('--out') ?? 'docs/mutation-costs.json'
    writeFileSync(out, tableText({ ...source, ids: c.ids }))
    const total = Object.values(c.ids).reduce((a, b) => a + b, 0)
    console.log(`mutation-costs: ${source.jobs} shard logs, ${c.entries} entries, ${Object.keys(c.ids).length} measured and written to ${out} (${(total / 60).toFixed(0)} minutes of mutation work), 0 unmeasured`)
  } else {
    console.error('usage: mutation-costs.mjs --run <id> | --logs <dir> | --check [--shards N] | --self-test')
    process.exit(2)
  }
}
