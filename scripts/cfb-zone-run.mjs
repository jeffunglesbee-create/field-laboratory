#!/usr/bin/env node
// The pre-registered run of scripts/cfb-zone-lib.mjs (docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md). It reads files and holds no key.
//
//   node scripts/cfb-zone-run.mjs --data <dir> --lab-sha <sha>   the run: <dir> has passing.json, rushing.json, passing-season.json, rushing-season.json
//   node scripts/cfb-zone-run.mjs --self-test                    the same path on synthetic data
//
// Only results are printed: counts, errors, intervals and the verdict. No play row, team value or player leaves the runner.
// The result file is printed as base64 with its sha256, so a committed copy can be checked against the run's log.
// The exit code is 0 when every integrity check holds, whatever the verdict says.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { run, RULE } from './cfb-zone-lib.mjs'
import { season } from './cfb-zone-synthetic.mjs'

const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] }
const SELF = process.argv.includes('--self-test')
const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, `${name}.json`), 'utf8'))

let dir = arg('--data'), rule = RULE, scratch = null
if (SELF) {
  scratch = mkdtempSync(path.join(tmpdir(), 'cfb-zone-'))
  dir = path.join(scratch, 'data')
  mkdirSync(dir)
  const made = season({ seed: 11, teams: 40, confound: true, spread: 0.45, plays: 45 })
  for (const [name, value] of [['passing', made.passing], ['rushing', made.rushing], ['passing-season', made.passingSeason], ['rushing-season', made.rushingSeason]]) writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(value))
  rule = { ...RULE, lambdaType: [10, 100], lambdaZone: [10, 100], draws: 200, minTestPlays: 1000 }
}
if (!dir) { console.log('usage: --data <dir> --lab-sha <sha>, or --self-test'); process.exit(2) }

const started = Date.now()
const result = run({ passing: read(dir, 'passing'), rushing: read(dir, 'rushing'), passingSeason: read(dir, 'passing-season'), rushingSeason: read(dir, 'rushing-season') }, rule)
const meta = { labSha: arg('--lab-sha'), ranAt: new Date().toISOString(), node: process.version, seconds: Math.round((Date.now() - started) / 1000), synthetic: SELF }
const out = JSON.stringify({ meta, ...result }, null, 1)

const pct = v => `${(100 * v).toFixed(3)}%`
console.log(`RUN ${meta.ranAt} labSha=${meta.labSha} seconds=${meta.seconds}`)
console.log(`DATA plays=${result.plays} teams=${result.teams} dropped=${JSON.stringify(result.dropped)}`)
console.log(`PIPELINE passing rows=${result.pipeline.passing.rows} season=${result.pipeline.passing.season}; rushing rows=${result.pipeline.rushing.rows} season=${result.pipeline.rushing.season}`)
for (const [name, r] of [['EPA', result.epa], ['SUCCESS', result.success]]) {
  console.log(`${name} test plays=${r.n} games=${r.games} weeks=${r.testWeeks.join(',')} chosen=${JSON.stringify(r.chosen)}`)
  console.log(`${name} error ${Object.entries(r.mse).map(([k, v]) => `${k}=${v.toFixed(5)}`).join(' ')}`)
  console.log(`${name} better than league average by ${Object.entries(r.skill).filter(([k]) => k !== 'league').map(([k, v]) => `${k}=${pct(v)}`).join(' ')}`)
  for (const [k, c] of Object.entries(r.comparisons)) console.log(`${name} ${k} difference=${c.mean.toExponential(3)} interval=[${c.lo.toExponential(3)}, ${c.hi.toExponential(3)}]`)
  for (const [g, v] of Object.entries(r.byGroup)) console.log(`${name} ${g} n=${v.n} ${Object.entries(v.mse).map(([k, x]) => `${k}=${x.toFixed(5)}`).join(' ')}`)
}
console.log(`VERDICT ${JSON.stringify(result.decision)}`)
console.log(`INTEGRITY ${JSON.stringify(result.integrity)}`)
console.log(`RESULT-SHA256 ${createHash('sha256').update(out).digest('hex')}`)
const b64 = Buffer.from(out).toString('base64')
for (let i = 0; i < b64.length; i += 400) console.log(`RESULT-B64 ${b64.slice(i, i + 400)}`)
if (scratch) rmSync(scratch, { recursive: true, force: true })
process.exitCode = Object.values(result.integrity).every(Boolean) ? 0 : 1
