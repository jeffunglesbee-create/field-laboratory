#!/usr/bin/env node
// Rule 90 for scripts/check-cfb-map.mjs: each defect below goes into a COPY of the map's numbers or of its page, beside copies of the checks, and the checks must go red on every one.
// A catch needs a non-zero exit AND a FAIL line: a crash with no FAIL line is not a catch. An anchor that is missing or not unique is a harness error, never a pass.
// scripts/mutate-copy-check.mjs runs this as it runs every scripts/mutate-*: the temporary directory is its real path, the control requires the tally line, and the copy is removed on every way out.
//
//   node scripts/mutate-cfb-map.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIB = 'cfb-map-lib.mjs', PAGE = 'cfb-map-page.mjs'
const sources = Object.fromEntries([LIB, PAGE].map(f => [f, readFileSync(path.join(HERE, f), 'utf8')]))

const MUTANTS = [
  [LIB, 'plays of the target game are used', 'data.plays.filter(p => p.game !== game.id)', 'data.plays'],
  [LIB, 'a completed game is accepted', 'g.completed !== true && ', ''],
  [LIB, 'two candidate games are accepted', 'if (hits.length !== 1) throw', 'if (hits.length === 0) throw'],
  [LIB, 'the pass share is fitted on the venue', "const factors = { pass: ['o']", "const factors = { pass: ['v']"],
  [LIB, 'the run share keeps the stadium in', "run: ['o', 'v'] }", "run: ['o'] }"],
  [LIB, 'every team reads the first team', 'effects[0][k][o]', 'effects[0][k][0]'],
  [LIB, 'the intercept is left out', 'mu[k] + effects[0][k][o]', 'effects[0][k][o]'],
  [LIB, 'the sample kept ignores the plays', 'plays / (plays + penalties[type][0])', 'plays / (plays + 1)'],
  [LIB, 'the league is a slice of the plays', 'counted(typed[type].plays, TYPES[type].length)', 'counted(typed[type].plays.slice(0, 500), TYPES[type].length)'],
  [PAGE, 'names are not escaped', "'<': '&lt;'", "'<': '<'"],
  [PAGE, 'the difference is taken the wrong way', 'diff = share - avg\n  const strength', 'diff = avg - share\n  const strength'],
  [PAGE, 'colour never saturates', 'Math.min(1, Math.abs(diff) / FULL_AT)', 'Math.abs(diff) / FULL_AT'],
  [PAGE, 'a zone is not drawn', "row('Deep<br>pass', 'pass', [3, 4, 5])", "row('Deep<br>pass', 'pass', [3, 4])"],
  [PAGE, 'the credit is dropped', '<li>Data provided by CollegeFootballData.com.</li>', ''],
  [PAGE, 'the depth line is never read from the data', 'const depth = map.depth && map.depth.holds >= 0.99', 'const depth = false'],
  [PAGE, 'a line that does not hold is stated anyway', 'map.depth.holds >= 0.99', 'map.depth.holds >= 0'],
  [LIB, 'the line takes the worst separator', 'ok > best.ok', 'ok < best.ok'],
  [LIB, 'rows with no distance are counted', "typeof r.airYards === 'number' && ", ''],
]

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-cfb-map-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
for (const name of ['check-cfb-map.mjs', 'cfb-share-lib.mjs', 'cfb-zone-lib.mjs', 'cfb-share-synthetic.mjs', 'cfb-zone-synthetic.mjs']) copyFileSync(path.join(HERE, name), path.join(dir, name))
const checkWith = (file, text) => {
  for (const f of [LIB, PAGE]) writeFileSync(path.join(dir, f), f === file ? text : sources[f])
  return spawnSync(process.execPath, [path.join(dir, 'check-cfb-map.mjs'), '--self-test'], { encoding: 'utf8', timeout: 300000 })
}

// POSITIVE CONTROL: exit 0 is also what a copy that never ran gives, so the tally line of a finished run is required.
const control = checkWith(null, '')
if (control.status !== 0 || !/^cfb-map: ([1-9]\d*)\/\1 checks held$/m.test(control.stdout)) {
  console.log(`FAIL: the UNMUTATED copy is red, or its checks never ran (exit ${control.status})\n${control.stdout}${control.stderr}`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')

let caught = 0, errors = 0
for (const [file, name, find, put] of MUTANTS) {
  const hits = sources[file].split(find).length - 1
  if (hits !== 1) { console.log(`HARNESS ERROR  ${name}: anchor found ${hits} times`); errors++; continue }
  const result = checkWith(file, sources[file].replace(find, () => put))
  if (result.status !== 0 && /^FAIL /m.test(result.stdout)) { caught++; console.log(`CAUGHT      ${name}`) } else console.log(`NOT CAUGHT  ${name} (exit ${result.status})`)
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught, ${errors} harness errors`)
process.exitCode = caught === MUTANTS.length && errors === 0 ? 0 : 1
