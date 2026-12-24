#!/usr/bin/env node
// Rule 90 for scripts/check-cfb-zone.mjs: each defect below goes into a COPY of scripts/cfb-zone-lib.mjs, and the checks must go red on every one.
// An anchor that is missing or not unique is a harness error, never a pass. The unmutated copy must be green first.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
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

const dir = mkdtempSync(path.join(tmpdir(), 'mutate-cfb-zone-'))
const checkWith = text => {
  const file = path.join(dir, 'lib.mjs')
  writeFileSync(file, text)
  return spawnSync(process.execPath, [path.join(HERE, 'check-cfb-zone.mjs')], { env: { ...process.env, CFB_ZONE_LIB: file }, encoding: 'utf8', timeout: 300000 })
}

let caught = 0, errors = 0
const control = checkWith(source)
if (control.status !== 0) { console.log(`CONTROL RED: the unmutated copy fails\n${control.stdout}${control.stderr}`); errors++ } else {
  for (const [name, find, put] of MUTANTS) {
    const hits = source.split(find).length - 1
    if (hits !== 1) { console.log(`HARNESS ERROR  ${name}: anchor found ${hits} times`); errors++; continue }
    const result = checkWith(source.replace(find, () => put))
    if (result.status !== 0) { caught++; console.log(`CAUGHT      ${name}`) } else console.log(`NOT CAUGHT  ${name}`)
  }
}
rmSync(dir, { recursive: true, force: true })
console.log(`coverage: ${caught} of ${MUTANTS.length} defects caught, ${errors} harness errors`)
process.exitCode = caught === MUTANTS.length && errors === 0 ? 0 : 1
