#!/usr/bin/env node
// Mutation harness for Candidate E (scripts/uefa-prior-collector.mjs).
// Works on a temporary copy under os.tmpdir() — never touches the tracked tree.
// Every mutant breaks one structural guarantee — especially emitting a score,
// winner, or status field — and MUST cause scripts/check-uefa-prior-collector.mjs
// to exit non-zero and print a FAIL line.
//
// Usage:
//   node scripts/mutate-uefa-prior-collector.mjs

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const TARGET = 'scripts/uefa-prior-collector.mjs'
const CHECK = 'scripts/check-uefa-prior-collector.mjs'

const MUTANTS = [
  {
    id: 'emit-score-field',
    claim: 'emitting a score field on any row is caught',
    find: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n      })',
    replace: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n        score: c.score ?? null,\n      })',
  },
  {
    id: 'emit-winner-field',
    claim: 'emitting a winner field on any row is caught',
    find: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n      })',
    replace: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n        winner: c.winner ?? null,\n      })',
  },
  {
    id: 'emit-status-field',
    claim: 'emitting a status field on any row is caught',
    find: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n      })',
    replace: '        venueCountry: venueCountry === null ? null : String(venueCountry),\n        status: comp.status?.type?.name ?? null,\n      })',
  },
  {
    id: 'disable-outcome-blind-guard',
    claim: 'disabling assertOutcomeBlind is caught',
    find: 'export function assertOutcomeBlind(doc) {',
    replace: 'export function assertOutcomeBlind(doc) { return true;',
  },
  {
    id: 'drop-qualifying-slug',
    claim: 'dropping a qualifying slug from SLUGS is caught',
    find: "  { slug: 'uefa.europa.conf_qual', label: 'UEFA Europa Conference League Qualifying', kind: 'qualifying' },\n",
    replace: '',
  },
  {
    id: 'retry-on-429',
    claim: 'retrying on HTTP 429 is caught',
    find: 'if (res.status === 403 || res.status === 429) return { status: res.status, payload: null, stop: true }',
    replace: 'if (res.status === 403) return { status: res.status, payload: null, stop: true }',
  },
  {
    id: 'drop-dedup',
    claim: 'dropping club-appearance deduplication is caught',
    find: 'if (seen.has(key)) continue',
    replace: 'if (false) continue',
  },
  {
    id: 'break-qualifying-only-coverage',
    claim: 'breaking qualifying-only coverage accounting is caught',
    find: '    } else if (inQual) {\n      coveredQualifyingOnly++; bucket.coveredQualifyingOnly++\n      coveredAny++; bucket.coveredAny++',
    replace: '    } else if (false) {\n      coveredQualifyingOnly++; bucket.coveredQualifyingOnly++\n      coveredAny++; bucket.coveredAny++',
  },
]

const src = fs.readFileSync(TARGET, 'utf8')
const checkSrc = fs.readFileSync(CHECK, 'utf8')
const checksLib = fs.readFileSync('scripts/checks.mjs', 'utf8')

const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mutate-uefa-prior-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

let caught = 0
let harnessErrors = 0

try {
  fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'scripts/checks.mjs'), checksLib)
  fs.writeFileSync(path.join(tmp, CHECK), checkSrc)

  // Positive control: the unmutated copy MUST pass and print PASS lines.
  fs.writeFileSync(path.join(tmp, TARGET), src)
  const base = spawnSync(process.execPath, [path.join(tmp, CHECK), '--self-test'], { cwd: process.cwd(), encoding: 'utf8' })
  const baseOut = (base.stdout ?? '') + (base.stderr ?? '')
  const basePasses = baseOut.split('\n').filter(l => /^\s*PASS\s/.test(l)).length
  if (base.status !== 0 || basePasses === 0) {
    console.log(`FAIL — the UNMUTATED copy did not pass its self-test (exit ${base.status}, ${basePasses} PASS lines); nothing was mutated.\n${baseOut.split('\n').slice(-6).join('\n')}`)
    process.exit(1)
  }
  console.log('positive control: the unmutated copy passes')

  for (const m of MUTANTS) {
    const hits = src.split(m.find).length - 1
    if (hits !== 1) {
      console.log(`HARNESS ERROR  ${m.id} — anchor matched ${hits} times, expected 1`)
      harnessErrors++
      continue
    }
    const mutated = src.replace(m.find, () => m.replace)
    fs.writeFileSync(path.join(tmp, TARGET), mutated)
    const run = spawnSync(process.execPath, [path.join(tmp, CHECK), '--self-test'], { cwd: process.cwd(), encoding: 'utf8' })
    const out = (run.stdout ?? '') + (run.stderr ?? '')
    const fails = out.split('\n').filter(l => /^\s*FAIL\s/.test(l))
    const red = run.status !== 0 && fails.length > 0
    if (red) {
      console.log(`  CAUGHT    ${m.id} — ${m.claim}`)
      caught++
    } else {
      console.log(`  NOT CAUGHT ${m.id} — ${m.claim} (exit ${run.status})`)
    }
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log(`\n${caught} of ${MUTANTS.length} mutations caught${harnessErrors ? `, ${harnessErrors} harness errors` : ''}`)
process.exit(caught === MUTANTS.length && harnessErrors === 0 ? 0 : 1)
