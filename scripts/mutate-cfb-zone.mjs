#!/usr/bin/env node
// Rule 90 for scripts/check-cfb-zone.mjs: each defect below goes into a COPY of scripts/cfb-zone-lib.mjs, beside copies of the checks, and the checks must go red on every one.
// A catch needs a non-zero exit AND a FAIL line: a crash with no FAIL line is not a catch. An anchor that is missing or not unique is a harness error, never a pass.
// scripts/mutate-copy-check.mjs runs this as it runs every scripts/mutate-*: the temporary directory is its real path, the control requires the tally line, and the copy is removed on every way out.
//
//   node scripts/mutate-cfb-zone.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const source = readFileSync(path.join(HERE, 'cfb-zone-lib.mjs'), 'utf8')

const MUTANTS = [
  ['a week is predicted using itself', 'const train = plays.filter(p => p.order < w && p[key] !== null)', 'const train = plays.filter(p => p.order <= w && p[key] !== null)'],
  ['tuning reads the test weeks', "const tuneWeeks = orders.filter(w => rule.tuneOrders.includes(w))", "const tuneWeeks = orders.filter(w => w >= rule.testFrom)"],
  ['the adjusted model ignores the defense', 'return fit(week.cells, { useOff: true, useDef: true, l1, l2 }, teams)', 'return fit(week.cells, { useOff: true, useDef: false, l1, l2 }, teams)'],
  ['bowl weeks sort among regular weeks', 'return rule.postseasonOffset + row.week', 'return row.week'],
  ['sacks and kneels are kept', 'if (row.isSack === true || row.isKneel === true) { dropped.sackOrKneel++; continue }', 'if (row.isKneel === true && row.isSack === true) { dropped.sackOrKneel++; continue }'],
  ['a repeated play is counted twice', 'if (seen.has(key)) { dropped.duplicate++; return }', 'if (seen.has(key)) { dropped.duplicate++ }'],
  ['raw additive forgets the league', 'additive: p => off(p) + def(p) - league(p.z),', 'additive: p => off(p) + def(p),'],
  ['raw defense reads the offense', 'const def = p => (dn[p.d * 9 + p.z] > 0 ? ds[p.d * 9 + p.z] / dn[p.d * 9 + p.z] : league(p.z))', 'const def = p => (on[p.o * 9 + p.z] > 0 ? os[p.o * 9 + p.z] / on[p.o * 9 + p.z] : league(p.z))'],
  ['the penalty is not applied', '(R[k] + seen[k] * vec[k]) / (seen[k] + lambda)', '(R[k] + seen[k] * vec[k]) / (seen[k])'],
  ['the zone move shifts the wrong way', 'for (const zone of zones) mu[zone] += shift', 'for (const zone of zones) mu[zone] -= shift'],
  ['an interval that reaches zero counts as better', 'export const better = comparison => comparison.hi < 0', 'export const better = comparison => comparison.lo < 0'],
  ['the shrunk verdict is skipped', "else if (shrinkage) verdict = 'BUILD-SHRUNK'", "else if (shrinkage && primary) verdict = 'BUILD-SHRUNK'"],
  ['the league comparison uses the wrong method', "verdict === 'BUILD-ADJUSTED' ? c.adjustedVsLeague", "verdict === 'BUILD-ADJUSTED' ? c.rawVsLeague"],
  ['passes with no zone go unnoticed', 'passesCarryAZone: data.zonedShare.passing >= 0.9,', 'passesCarryAZone: true,'],
  ['the season total counts sacks', 'teams.has(x.offense) && x.isSack !== true && x.isKneel !== true', 'teams.has(x.offense) && x.isKneel !== true'],
]

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-cfb-zone-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
for (const name of ['check-cfb-zone.mjs', 'cfb-zone-synthetic.mjs']) copyFileSync(path.join(HERE, name), path.join(dir, name))
const checkWith = text => {
  writeFileSync(path.join(dir, 'cfb-zone-lib.mjs'), text)
  return spawnSync(process.execPath, [path.join(dir, 'check-cfb-zone.mjs'), '--self-test'], { encoding: 'utf8', timeout: 300000 })
}

// POSITIVE CONTROL: exit 0 is also what a copy that never ran gives, so the tally line of a finished run is required.
const control = checkWith(source)
if (control.status !== 0 || !/^cfb-zone: ([1-9]\d*)\/\1 checks held$/m.test(control.stdout)) {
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
