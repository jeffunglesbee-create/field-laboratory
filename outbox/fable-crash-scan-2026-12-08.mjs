// scan-crash.mjs: counts the F# compiler crash in verify, live-check and deploy runs, earlier attempts included.
// A run whose latest attempt is green can hide a crashed attempt 1 (the 2026-11-22 occurrence did), so every run
// that is not a plain first-attempt success is a candidate and EVERY attempt of it is read.
// A crash is two things at once: a compiler-formatted ` error FSHARP: internal error: Object reference ...` line at the START of a
// log line, and a failed step named Build. The signature as plain text inside another step's output (the build-steady self-test prints
// it as a fixture, inside `RETRY build N: ... (exit 1: ./src/A.fs ...)`) is a different class and is counted apart.
// usage: node outbox/fable-crash-scan-2026-12-08.mjs [--from=2026-11-15] [--to=<ISO>] [--out=manifest.json] [--dir=<cache dir>] [--doc=<the CC-CMD>] [--controls-only]
//        needs the GitHub CLI (`gh api`) signed in with read access to the repository
//        [--sig=<text>]            mutation: a wrong signature, the positive controls must then fail
//        [--no-attempt-rule]       mutation: the naive scan (failed runs only, latest attempt only), the in-window positives must then be missed
//        [--any-line --no-build-rule]  mutation: the first version of the classifier (the text anywhere), the fixture controls must then fail
// exit 0: controls pass and nothing unread | 2: a control failed | 4: something could not be read
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const sh = promisify(execFile)
const R = 'jeffunglesbee-create/field-laboratory'
const argv = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)(?:=(.*))?$/); return [m[1], m[2] ?? true] }))
const DIR = argv.dir || '/tmp/fable-crash-scan' // where the fetched API data and logs are cached
const CACHE = `${DIR}/cache`
mkdirSync(CACHE, { recursive: true })
const FROM = argv.from || '2026-11-15'
const TO = argv.to || new Date().toISOString().slice(0, 19) + 'Z'
const SIG = argv.sig || ' error FSHARP: internal error: Object reference not set to an instance of an object'
const WFS = (argv.workflows || 'verify.yml,live-check.yml,deploy.yml').split(',')
const DOC = argv.doc || 'docs/CC-CMD-2026-11-03-fable-compiler-crash.md' // run from the repo root, or pass --doc=
const NAIVE = !!argv['no-attempt-rule']
const ANY_LINE = !!argv['any-line']
const NO_BUILD_RULE = !!argv['no-build-rule']
const START = /^(?:\.\/)?(?:build\/fable_modules|src)\/\S+\(\d+,\d+\): \(\d+,\d+\) error FSHARP: /
const SIG_JOB = 125844142720
const CONC = 6

const errors = []
const gh = async (path, cache = false) => {
  const f = `${CACHE}/${createHash('sha1').update(path).digest('hex')}.txt`
  if (cache && existsSync(f)) return readFileSync(f, 'utf8')
  try {
    const { stdout } = await sh('gh', ['api', path], { maxBuffer: 1 << 28 })
    if (cache) writeFileSync(f, stdout)
    return stdout
  } catch (e) { errors.push({ path, message: String(e.stderr || e.message).replace(/\s+/g, ' ').slice(0, 160) }); return null }
}
const pool = async (items, fn, n = CONC) => {
  const out = new Array(items.length); let i = 0
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) } }))
  return out
}
const strip = (txt) => txt.replace(/\x1b\[[0-9;]*m/g, '').split('\n').map((l) => l.replace(/^﻿?[0-9T:.\-]+Z /, ''))
const tally = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {})
const common = (A, B) => { const a = tally(A), b = tally(B); let n = 0; for (const k in a) n += Math.min(a[k], b[k] || 0); return n }
const codeOf = (l) => (l.match(/\(code (\d+)\)/) || [])[1]
const fileOf = (l) => l.replace(/\([0-9,]+\).*$/, '').replace(/^\.\/build\/fable_modules\//, '').replace(/^\.\/src\//, '')
const norm = (l) => l.replace(/\([0-9,]+\)/g, '')
// the shape of a line that carries the signature: what comes before it, digits folded, kept to 120 characters
const shapeOf = (l) => l.slice(0, l.indexOf(SIG)).replace(/\d+/g, 'N').slice(0, 120)
const hms = (iso) => (iso ? iso.slice(11, 19) + 'Z' : null)
const runnerOf = (L) => {
  const j = L.join('\n'); const i = L.findIndex((l) => /^Image: /.test(l))
  return { image: i >= 0 ? `${L[i].replace(/^Image: /, '')} ${L[i + 1].replace(/^Version: /, '')}` : null, sdk: (j.match(/SDK with version '([^']+)'/) || [])[1] || null, fable: (j.match(/^(Fable [0-9.]+): F# to JavaScript compiler/m) || [])[1] || null }
}

// the signature log (job 125844142720) the CC-CMD compares against
let SIG_LINES = null
const sigLines = async () => {
  if (SIG_LINES) return SIG_LINES
  const t = await gh(`repos/${R}/actions/jobs/${SIG_JOB}/logs`, true)
  SIG_LINES = t ? strip(t).filter((l) => l.includes(' error FSHARP')) : []
  return SIG_LINES
}

const classify = async (job, lines) => {
  const fs = lines.filter((l) => l.includes(' error FSHARP'))
  const sigAny = lines.filter((l) => l.includes(SIG))
  const sigStart = ANY_LINE ? sigAny : sigAny.filter((l) => START.test(l))
  const compilerLines = lines.filter((l) => START.test(l)).length
  const failing = job.steps.filter((s) => s.conclusion === 'failure').map((s) => `${s.number} ${s.name}`)
  const buildFailed = failing.some((n) => /^\d+ Build/.test(n))
  const firstErr = (lines.find((l) => /##\[error\]/.test(l)) || lines.find((l) => / error /i.test(l)) || '').replace(/^##\[error\]/, '').trim().slice(0, 150)
  const base = { failing, sigAny: sigAny.length, sigStart: sigStart.length, compilerLines, buildFailed, firstErr }
  if (sigStart.length > 0 && (buildFailed || NO_BUILD_RULE)) {
    const ES = await sigLines()
    return {
      cls: 'crash', ...base, fsharp: fs.length, codes: tally(fs.map(codeOf)), files: tally(fs.map(fileOf)),
      first: fs[0].replace(/ error FSHARP.*$/, ''), entity: lines.filter((l) => /Cannot find user entity|error EXCEPTION/.test(l)).length,
      sameFull: common(fs, ES), sameNorm: common(fs.map(norm), ES.map(norm)), sigTotal: ES.length, runner: runnerOf(lines),
    }
  }
  if (sigStart.length > 0) return { cls: 'needs-reading', why: 'signature at the start of a line, no failed Build step', ...base }
  if (buildFailed && sigAny.length > 0) return { cls: 'needs-reading', why: 'a Build step failed and the signature is only text', ...base }
  if (buildFailed || compilerLines > 0) return { cls: 'build-failure-other', ...base }
  if (sigAny.length > 0) return { cls: 'signature-text-only', ...base, shapes: tally(sigAny.map(shapeOf)) }
  return { cls: 'other-failure', ...base }
}
const readJobLog = async (job) => {
  const t = await gh(`repos/${R}/actions/jobs/${job.id}/logs`, true)
  return t === null ? null : strip(t)
}
const classifyJob = async (job) => {
  const lines = await readJobLog(job)
  if (lines === null) return { cls: 'log-unavailable', failing: job.steps.filter((s) => s.conclusion === 'failure').map((s) => `${s.number} ${s.name}`) }
  return classify(job, lines)
}

// ---- controls -----------------------------------------------------------------------------
const CTL_POS = [
  { label: '2026-11-09 live-check (outside the window)', run: 42690276129, job: 129407885849 },
  { label: '2026-11-11 live-check (outside the window)', run: 43122664235, job: 130866764135 },
  { label: '2026-11-15 verify', run: 43712358337, job: 132806489111, inWindow: true },
  { label: '2026-11-22 verify', run: 45058031285, job: 137317532470, inWindow: true },
]
const CTL_NEG_RUN = 45057926734 // live-check: its Build step passed and a later step failed
// the cancelled path: the real 2026-11-22 crash log, with its Build step reported as cancelled instead of failed, must surface as needs-reading
const syntheticCancelled = async () => {
  const real = await readJobLog({ id: 137317532470 })
  const k = await classify({ steps: [{ number: 7, name: 'Build (F# -> JS, then assemble public/)', conclusion: 'cancelled' }], conclusion: 'cancelled' }, real)
  return { label: 'synthetic: the 2026-11-22 crash log under a cancelled Build step', expect: 'needs-reading', got: k.cls, ok: k.cls === 'needs-reading', note: `sigStart ${k.sigStart}` }
}
// failed jobs that print the signature as TEXT (build-steady's self-test fixtures) and did not fail a Build step; all in the window
const CTL_FIXTURE = [
  { label: 'verify 44649181259 (step 78, the doc-citations check)', run: 44649181259, job: 135999457006 },
  { label: 'verify 47760883953 (branch proof-verify-red-fix)', run: 47760883953, job: 146434816978 },
  { label: 'verify 43656789565 (steps 105 and 108, the live render and weather checks)', run: 43656789565, job: 132636982295 },
]
const controlsOnly = async () => {
  const rows = []
  const one = async (label, jobId, expect) => {
    const job = JSON.parse(await gh(`repos/${R}/actions/jobs/${jobId}`, true))
    const k = await classifyJob(job)
    rows.push({ label, expect, got: k.cls, ok: k.cls === expect, note: k.cls === 'crash' ? `${k.fsharp} lines, codes ${JSON.stringify(k.codes)}` : `failing ${(k.failing || []).join('; ').slice(0, 80)} | sigAny ${k.sigAny} sigStart ${k.sigStart}` })
  }
  for (const c of CTL_POS) await one(c.label, c.job, 'crash')
  for (const c of CTL_FIXTURE) await one(`fixture negative, ${c.label}`, c.job, 'signature-text-only')
  const jobs = JSON.parse(await gh(`repos/${R}/actions/runs/${CTL_NEG_RUN}/attempts/1/jobs?per_page=100`, true)).jobs.filter((j) => j.conclusion === 'failure')
  for (const j of jobs) await one(`negative control, ${j.name} of live-check ${CTL_NEG_RUN}`, j.id, 'other-failure')
  if (!jobs.length) rows.push({ label: 'negative control', expect: 'a failed job', got: 'none', ok: false, note: '' })
  rows.push(await syntheticCancelled())
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}: expected ${r.expect}, got ${r.got} | ${r.note}`)
  const bad = rows.filter((r) => !r.ok).length
  console.log(`controls: ${rows.length - bad} of ${rows.length} as expected${argv.sig ? ' | signature overridden' : ''}${ANY_LINE || NO_BUILD_RULE ? ' | classifier loosened' : ''}`)
  process.exit(bad ? 2 : errors.length ? 4 : 0)
}
if (argv['controls-only']) await controlsOnly()

// ---- the scan -----------------------------------------------------------------------------
const recordedIds = new Set((readFileSync(DOC, 'utf8').match(/\d{8,11}/g) || []))
const perWf = []
const allRuns = []
for (const wf of WFS) {
  const range = `${FROM}T00:00:00Z..${TO}`
  const q = (p) => `repos/${R}/actions/workflows/${wf}/runs?created=${range}&per_page=100&page=${p}`
  const first = JSON.parse(await gh(q(1)))
  let runs = first.workflow_runs
  for (let p = 2; runs.length < first.total_count && p <= 15; p++) runs = runs.concat(JSON.parse(await gh(q(p))).workflow_runs)
  const ids = new Set(runs.map((r) => r.id))
  perWf.push({ wf, range, total: first.total_count, listed: runs.length, distinct: ids.size, capped: first.total_count >= 1000 })
  for (const r of runs) allRuns.push({ wf, id: r.id, event: r.event, branch: r.head_branch, sha: r.head_sha, status: r.status, conclusion: r.conclusion, attempt: r.run_attempt, created: r.created_at })
}
const isCand = (r) => r.status === 'completed' && r.conclusion !== 'skipped' && (r.conclusion !== 'success' || (!NAIVE && r.attempt > 1))
const cands = allRuns.filter(isCand)
const byConc = (arr) => tally(arr.map((r) => (r.status === 'completed' ? r.conclusion : r.status)))
console.log(`listed ${allRuns.length} runs: ${perWf.map((w) => `${w.wf} ${w.listed}/${w.total}`).join(', ')} | candidates ${cands.length}${NAIVE ? ' (naive rule)' : ''}${ANY_LINE || NO_BUILD_RULE ? ' (classifier loosened)' : ''}${argv.sig ? ' (signature overridden)' : ''}`)

const jobsSeen = []
const results = []
await pool(cands, async (r) => {
  const attempts = NAIVE ? [r.attempt] : Array.from({ length: r.attempt }, (_, i) => i + 1)
  const rec = { ...r, sha8: r.sha.slice(0, 8), attemptsRead: [], failedJobs: [] }
  for (const a of attempts) {
    const t = await gh(`repos/${R}/actions/runs/${r.id}/attempts/${a}/jobs?per_page=100`, true)
    if (t === null) continue
    const jobs = JSON.parse(t).jobs
    rec.attemptsRead.push({ a, jobs: jobs.length, tally: tally(jobs.map((j) => j.conclusion || j.status)) })
    for (const j of jobs) {
      jobsSeen.push({ run: r.id, a, conclusion: j.conclusion || j.status })
      const failed = j.conclusion === 'failure' || j.conclusion === 'timed_out'
      const cancelled = j.conclusion === 'cancelled'
      if (!failed && !cancelled) continue
      // a job cancelled before any of its steps ran has no log: it is counted, not fetched
      const ran = j.steps.some((s) => ['success', 'failure', 'cancelled'].includes(s.conclusion))
      const k = cancelled && !ran ? { cls: 'cancelled-not-started', failing: [] } : await classifyJob(j)
      rec.failedJobs.push({ attempt: a, job: j.id, name: j.name, jc: j.conclusion, started: hms(j.started_at), completed: hms(j.completed_at), ...k })
    }
  }
  results.push(rec)
})
results.sort((x, y) => x.created.localeCompare(y.created))

// ---- denominators -------------------------------------------------------------------------
const failedJobs = results.flatMap((r) => r.failedJobs.map((j) => ({ run: r, ...j })))
const classTally = tally(failedJobs.map((j) => `${j.jc}:${j.cls}`))
const nFailed = failedJobs.filter((j) => j.jc !== 'cancelled').length
const nCancelled = failedJobs.filter((j) => j.jc === 'cancelled').length
const nNotStarted = failedJobs.filter((j) => j.cls === 'cancelled-not-started').length
const crashes = failedJobs.filter((j) => j.cls === 'crash').map((j) => {
  const r = j.run
  const later = r.attemptsRead.find((x) => x.a === j.attempt + 1)
  return { workflow: r.wf, run: r.id, attempt: j.attempt, runAttempts: r.attempt, runConclusion: r.conclusion, branch: r.branch, event: r.event, sha8: r.sha8, job: j.job, jobName: j.name, started: j.started, completed: j.completed, created: r.created, failing: j.failing, fsharp: j.fsharp, codes: j.codes, files: j.files, first: j.first, entity: j.entity, sameFull: j.sameFull, sameNorm: j.sameNorm, sigTotal: j.sigTotal, runner: j.runner, nextAttempt: later ? later.tally : null, recorded: recordedIds.has(String(r.id)) }
})
// controls inside the scan
const ctl = []
const listedIds = new Set(allRuns.map((r) => r.id))
for (const c of CTL_POS.filter((x) => x.inWindow)) {
  const found = crashes.find((x) => x.run === c.run && x.attempt === 1 && x.job === c.job)
  ctl.push({ label: `positive control ${c.label}, run ${c.run}: listed ${listedIds.has(c.run) ? 'yes' : 'NO'}, found as a crash ${found ? 'yes' : 'NO'}`, ok: listedIds.has(c.run) && !!found })
}
for (const c of CTL_FIXTURE) {
  const j = failedJobs.find((x) => x.job === c.job)
  ctl.push({ label: `fixture negative, ${c.label}: class ${j ? j.cls : 'NOT SEEN'}`, ok: !!j && j.cls === 'signature-text-only' })
}
{
  const n = failedJobs.filter((j) => j.run.id === CTL_NEG_RUN && j.jc === 'failure')
  ctl.push({ label: `negative control, live-check ${CTL_NEG_RUN}: ${n.length} failed job(s), classes ${JSON.stringify(tally(n.map((j) => j.cls)))}`, ok: n.length > 0 && n.every((j) => j.cls === 'other-failure') })
}
{
  const s = await syntheticCancelled()
  ctl.push({ label: `${s.label}: class ${s.got}`, ok: s.ok })
}
ctl.push({ label: `listing complete: every workflow listed == total_count, distinct, and below the 1000 cap`, ok: perWf.every((w) => w.listed === w.total && w.distinct === w.listed && !w.capped) })

console.log('--- coverage (denominators)')
for (const w of perWf) {
  const rs = allRuns.filter((r) => r.wf === w.wf)
  const inspected = cands.filter((r) => r.wf === w.wf)
  console.log(`${w.wf}: listed ${w.listed} of total_count ${w.total} | ${JSON.stringify(byConc(rs))} | candidates ${inspected.length} (not-success ${inspected.filter((r) => r.conclusion !== 'success').length}, success with attempt>1 ${inspected.filter((r) => r.conclusion === 'success').length}) | not inspected: ${rs.length - inspected.length}`)
}
console.log(`attempts read ${results.reduce((s, r) => s + r.attemptsRead.length, 0)} | jobs seen ${jobsSeen.length} ${JSON.stringify(tally(jobsSeen.map((j) => j.conclusion)))} | failed jobs read ${nFailed} | cancelled jobs ${nCancelled} (log read ${nCancelled - nNotStarted}, never started ${nNotStarted}) | classes ${JSON.stringify(classTally)}`)
console.log(`failed jobs whose failed steps include a Build step: ${failedJobs.filter((j) => j.buildFailed).length} | failed jobs with a compiler-formatted error line at the start of a log line: ${failedJobs.filter((j) => j.compilerLines > 0).length}`)
const textOnly = failedJobs.filter((j) => j.cls === 'signature-text-only')
const shapeTally = {}
for (const j of textOnly) for (const [s, n] of Object.entries(j.shapes)) { const e = (shapeTally[s] ||= { lines: 0, jobs: 0 }); e.lines += n; e.jobs++ }
console.log(`signature-text-only jobs: ${textOnly.length} | lines carrying the signature: ${textOnly.reduce((s, j) => s + j.sigAny, 0)} | of those shaped like compiler output: ${textOnly.reduce((s, j) => s + j.sigStart, 0)}`)
for (const [s, e] of Object.entries(shapeTally).sort((a, b) => b[1].lines - a[1].lines)) console.log(`  ${e.lines} lines in ${e.jobs} jobs | ${JSON.stringify(s)}`)
console.log(`unread (API errors): ${errors.length}${errors.length ? ' ' + JSON.stringify(errors.slice(0, 5)) : ''}`)
console.log(`--- crashes found: ${crashes.length} (recorded in the CC-CMD: ${crashes.filter((c) => c.recorded).length}, missing: ${crashes.filter((c) => !c.recorded).length})`)
for (const c of crashes) console.log(`${c.recorded ? 'recorded' : 'MISSING '} ${c.workflow} run ${c.run} attempt ${c.attempt}/${c.runAttempts} (${c.runConclusion}) ${c.created} on ${c.sha8} ${c.branch} | job ${c.job} ${c.started}-${c.completed} | ${c.fsharp} lines ${JSON.stringify(c.codes)} | same as signature log ${c.sameNorm}/${c.sigTotal} (${c.sameFull} at position) | next attempt ${JSON.stringify(c.nextAttempt)}`)
const other = failedJobs.filter((j) => ['build-failure-other', 'needs-reading', 'log-unavailable'].includes(j.cls))
console.log(`--- failed jobs that need a look (build-failure-other, needs-reading, log-unavailable): ${other.length}`)
for (const j of other) console.log(`${j.run.wf} run ${j.run.id} attempt ${j.attempt} job ${j.job} ${j.cls} ${j.why || ''} | ${(j.failing || []).join('; ')} | ${j.firstErr || ''}`)
console.log('--- controls')
for (const c of ctl) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label}`)
const bad = ctl.filter((c) => !c.ok).length
const out = argv.out || `${DIR}/scan.json`
writeFileSync(out, JSON.stringify({ meta: { from: FROM, to: TO, sig: SIG, naive: NAIVE, anyLine: ANY_LINE, noBuildRule: NO_BUILD_RULE, workflows: WFS, at: new Date().toISOString() }, perWf, classTally, shapeTally, controls: ctl, errors, crashes, needLook: other.map((j) => ({ wf: j.run.wf, run: j.run.id, attempt: j.attempt, job: j.job, cls: j.cls, failing: j.failing, firstErr: j.firstErr })), failedJobs: failedJobs.map((j) => ({ wf: j.run.wf, run: j.run.id, attempt: j.attempt, job: j.job, jc: j.jc, cls: j.cls, buildFailed: !!j.buildFailed, sigAny: j.sigAny ?? null, sigStart: j.sigStart ?? null, compilerLines: j.compilerLines ?? null })), candidates: results.map((r) => ({ wf: r.wf, id: r.id, conclusion: r.conclusion, attempt: r.attempt, sha8: r.sha8, created: r.created })) }, null, 1))
console.log(`SCAN DONE: controls ${ctl.length - bad} of ${ctl.length} pass | unread ${errors.length} | manifest ${out}`)
process.exit(bad ? 2 : errors.length ? 4 : 0)
