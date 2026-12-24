#!/usr/bin/env node
// Rule 90 for scripts/check-cfb-actual.mjs: each defect below goes into a COPY of the comparison, beside a copy of the checks, and the checks must go red on every one.
// A catch needs a non-zero exit AND a FAIL line: a crash with no FAIL line is not a catch. An anchor that is missing or not unique is a harness error, never a pass.
// scripts/mutate-copy-check.mjs runs this as it runs every scripts/mutate-*: the temporary directory is its real path, the control requires the tally line, and the copy is removed on every way out.
//
//   node scripts/mutate-cfb-actual.mjs
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const LIB = 'cfb-actual-lib.mjs'
const sources = { [LIB]: readFileSync(path.join(HERE, LIB), 'utf8') }

const MUTANTS = [
  [LIB, "another game's plays are counted", 'r.gameId === game.id && r.offense === team.name', 'r.offense === team.name'],
  [LIB, 'a game not completed is compared', 'if (game.completed !== true) return', 'if (false) return'],
  [LIB, 'a handful of plays gets a score', 'if (n < rule.minPlays) scored = false', 'if (n < 1) scored = false'],
  [LIB, "another game's teams are accepted", 'if (game.homeTeam !== frozen.game.home || game.awayTeam !== frozen.game.away) throw', 'if (false) throw'],
  [LIB, 'zones in another order are accepted', "if (frozen.zones[type].join() !== TYPES[type].map(z => ZONES[z]).join()) throw", 'if (false) throw'],
  [LIB, 'the score is taken the other way round', 'brier(map, k) - brier(average, k)), 0) / n', 'brier(average, k) - brier(map, k)), 0) / n'],
  [LIB, 'the closer one is named backwards', "diff < 0 ? 'map' : diff > 0 ? 'average'", "diff > 0 ? 'map' : diff < 0 ? 'average'"],
  [LIB, 'the average stands in for the map', 'const map = team[type].share, average = frozen.league[type]', 'const map = frozen.league[type], average = frozen.league[type]'],
  [LIB, 'a play with no zone is not counted apart', 'noZone: data.dropped.noZone', 'noZone: 0'],
  [LIB, 'the venue fit uses the game itself', 'g.startDate < game.startDate', 'g.startDate <= game.startDate'],
  [LIB, "the venue effect is another stadium's", 'fit.effects[1][k][here[0].v]', 'fit.effects[1][k][typed.plays[typed.plays.length - 1].v]'],
  [LIB, 'the venue effect is taken away', 'x + venue.effect[k])', 'x - venue.effect[k])'],
  [LIB, 'the average is not moved to the stadium', 'average: add(average), ...judged(counts, add(map), add(average))', 'average, ...judged(counts, add(map), average)'],
  [LIB, 'the chance draws from the map, whatever is true', 'u >= truth[k]) { u -= truth[k]', 'u >= map[k]) { u -= map[k]'],
]

const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-cfb-actual-')))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130))
for (const name of ['check-cfb-actual.mjs', 'cfb-share-lib.mjs', 'cfb-zone-lib.mjs', 'cfb-zone-synthetic.mjs']) copyFileSync(path.join(HERE, name), path.join(dir, name))
const checkWith = (file, text) => {
  for (const f of [LIB]) writeFileSync(path.join(dir, f), f === file ? text : sources[f])
  return spawnSync(process.execPath, [path.join(dir, 'check-cfb-actual.mjs'), '--self-test'], { encoding: 'utf8', timeout: 300000 })
}

// POSITIVE CONTROL: exit 0 is also what a copy that never ran gives, so the tally line of a finished run is required.
const control = checkWith(null, '')
if (control.status !== 0 || !/^cfb-actual: ([1-9]\d*)\/\1 checks held$/m.test(control.stdout)) {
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
