#!/usr/bin/env node
// Rule 90 for scripts/check-cfb-share.mjs: each defect below goes into a COPY of scripts/cfb-share-lib.mjs, beside copies of the checks, and the checks must go red on every one.
// A catch needs a non-zero exit AND a FAIL line: a crash with no FAIL line is not a catch. An anchor that is missing or not unique is a harness error, never a pass.
// scripts/mutate-copy-check.mjs runs this as it runs every scripts/mutate-*: the temporary directory is its real path, the control requires the tally line, and the copy is removed on every way out.
//
//   node scripts/mutate-cfb-share.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const source = readFileSync(path.join(HERE, 'cfb-share-lib.mjs'), 'utf8')

const MUTANTS = [
  ['a week is predicted using itself', 'const train = plays.filter(p => p.order < w)', 'const train = plays.filter(p => p.order <= w)'],
  ['tuning reads the test weeks', 'const tuneWeeks = orders.filter(w => rule.tuneOrders.includes(w))', 'const tuneWeeks = orders.filter(w => w >= rule.testFrom)'],
  ['the stat-crew control is dropped', 'if (tendency && notTheCrew) verdict', 'if (tendency) verdict'],
  ['the venue model reads the defense', "venue: ['v'], ownVenue", "venue: ['d'], ownVenue"],
  ['the full model ignores the defense', "full: ['o', 'd', 'v'] })", "full: ['o', 'v', 'v'] })"],
  ['the penalty is not applied', '(R[l] + mass[l] * vec[l]) / (mass[l] + lambdas[j])', '(R[l] + mass[l] * vec[l]) / (mass[l])'],
  ['the centring move shifts the wrong way', 'mu[k] += mean\n', 'mu[k] -= mean\n'],
  ['an offense with no play yet reads zero', 'raws.get(p.o) : pooled)', 'raws.get(p.o) : pooled.map(() => 0))'],
  ['raw is shown only when shrinkage wins', "verdict = shrinkHelps || !rawBeatsLeague ? 'SHOW-SHRUNK' : 'SHOW-RAW'", "verdict = shrinkHelps ? 'SHOW-SHRUNK' : 'SHOW-RAW'"],
  ['the defense flag reads the wrong comparison', 'defenseAdds: better(c.fullVsOwnVenue)', 'defenseAdds: better(c.ownVsLeague)'],
  ['a play with no venue is kept', "if (typeof id !== 'number') { noVenue++; continue }", "if (typeof id !== 'number') { noVenue++ }"],
  ['missing venues go unnoticed', 'venueKnown: noVenue <= 0.01 * data.plays.length,', 'venueKnown: true,'],
  ['the error ignores where the play went', '(share[i] - (i === k ? 1 : 0)) ** 2', 'share[i] ** 2'],
  ['both halves read the early weeks', 'const half = p.order < rule.testFrom ? first : second', 'const half = p.order < rule.testFrom ? first : first'],
]

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-cfb-share-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
for (const name of ['check-cfb-share.mjs', 'cfb-share-synthetic.mjs', 'cfb-zone-lib.mjs', 'cfb-zone-synthetic.mjs']) copyFileSync(path.join(HERE, name), path.join(dir, name))
const checkWith = text => {
  writeFileSync(path.join(dir, 'cfb-share-lib.mjs'), text)
  return spawnSync(process.execPath, [path.join(dir, 'check-cfb-share.mjs'), '--self-test'], { encoding: 'utf8', timeout: 300000 })
}

// POSITIVE CONTROL: exit 0 is also what a copy that never ran gives, so the tally line of a finished run is required.
const control = checkWith(source)
if (control.status !== 0 || !/^cfb-share: ([1-9]\d*)\/\1 checks held$/m.test(control.stdout)) {
  console.log(`FAIL: the UNMUTATED copy is red, or its checks never ran (exit ${control.status})\n${control.stdout}${control.stderr}`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')

let caught = 0, errors = 0
for (const [name, find, put] of MUTANTS) {
  const hits = source.split(find).length - 1
  if (hits !== 1) { console.log(`HARNESS ERROR  ${name}: anchor found ${hits} times`); errors++; continue }
  const result = checkWith(source.replace(find, () => put))
  if (result.status !== 0 && /^FAIL /m.test(result.stdout)) { caught++; console.log(`CAUGHT      ${name}`) } else console.log(`NOT CAUGHT  ${name} (exit ${result.status})`)
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught, ${errors} harness errors`)
process.exitCode = caught === MUTANTS.length && errors === 0 ? 0 : 1
