#!/usr/bin/env node
// Copy-based mutation harness for Candidate E (scripts/uefa-candidate-e-score.mjs).
// Operates strictly on a temporary copy under os.tmpdir() — never writes the tracked tree.
// Passes all 7 clauses of scripts/mutate-copy-check.mjs --only uefa-candidate-e.
//
// Usage:
//   node scripts/mutate-uefa-candidate-e.mjs

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const TARGET = 'scripts/uefa-candidate-e-score.mjs'
const CHECK = 'scripts/check-uefa-candidate-e.mjs'
const SUPPORT_FILES = [
  'scripts/checks.mjs',
  'scripts/uefa-candidate-e-run.mjs',
  'scripts/uefa-candidate-e-independent.mjs',
  'outbox/forecast-candidate-e-uefa-2026-11-29.mjs',
]

const MUTANTS = [
  {
    id: 'skip-carry-over',
    claim: 'skipping season-boundary Elo carry-over regression is caught',
    find: 'next.set(id, initial + carryOver * (r - initial))',
    replace: 'next.set(id, r)',
  },
  {
    id: 'drop-qualifying-k',
    claim: 'using K_main for qualifying matches instead of K_qual is caught',
    find: 'return isQualifyingRow(row) ? RULE.elo.kQual : RULE.elo.kMain',
    replace: 'return RULE.elo.kMain',
  },
  {
    id: 'drop-elo-home-adv',
    claim: 'dropping H_elo home advantage from expectedHomeScore is caught',
    find: 'return 1 / (1 + Math.pow(10, -(rHome - rAway + RULE.elo.homeAdv) / RULE.elo.scaleDivisor))',
    replace: 'return 1 / (1 + Math.pow(10, -(rHome - rAway) / RULE.elo.scaleDivisor))',
  },
  {
    id: 'drop-margin-multiplier',
    claim: 'dropping the log-margin multiplier is caught',
    find: 'return 1 + RULE.elo.marginCoef * Math.log(1 + Math.abs(homeScore - awayScore))',
    replace: 'return 1',
  },
  {
    id: 'leak-match-score-into-forecast',
    claim: 'updating Elo before recording pre-match ratings (leakage) is caught',
    find: '      // Record pre-match ratings STRICTLY BEFORE updating Elo with this match\'s score.\n      const hId = String(r.home)',
    replace: '      updateEloMatch(ratings, r)\n      const hId = String(r.home)',
  },
  {
    id: 'flip-elo-update-sign',
    claim: 'flipping the Elo update sign is caught',
    find: 'ratings.set(hId, rHome + delta)\n      ratings.set(aId, rAway - delta)',
    replace: 'ratings.set(hId, rHome - delta)\n      ratings.set(aId, rAway + delta)',
  },
  {
    id: 'bypass-e4-integrity-stop',
    claim: 'bypassing the E4 integrity guard stop before scoring is caught',
    find: 'export function evaluatePipeline({ seasonRows, integrityOk }) {\n  if (integrityOk !== true) {',
    replace: 'export function evaluatePipeline({ seasonRows, integrityOk }) {\n  if (false) {',
  },
  {
    id: 'flip-brier-diff-sign',
    claim: 'flipping the paired Brier difference sign is caught',
    find: 'const D = bE.map((v, i) => v - bB[i])',
    replace: 'const D = bE.map((v, i) => bB[i] - v)',
  },
  {
    id: 'hardcode-draw-share',
    claim: 'hardcoding draw share instead of fitting MLE on dev season is caught',
    find: 'const share = round2(clamp(nDraw / nTotal, RULE.fit.shareMin, RULE.fit.shareMax))',
    replace: 'const share = 0.25',
  },
  {
    id: 'ignore-slope-nonconvergence',
    claim: 'ignoring Newton non-convergence in homeSlope is caught',
    find: '  return converged && f.det > 0 && f.i00 > 0\n    ? { slope: c1, se: Math.sqrt(f.i00 / f.det), converged: true, iterations }\n    : { slope: NaN, se: NaN, converged: false, iterations }',
    replace: '  return { slope: c1, se: 0.1, converged: true, iterations }',
  },
]

function main() {
  const src = fs.readFileSync(TARGET, 'utf8')
  const checkSrc = fs.readFileSync(CHECK, 'utf8')

  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mutate-uefa-candidate-e-'))
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

  let caught = 0
  let harnessErrors = 0

  try {
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true })
    fs.mkdirSync(path.join(tmp, 'outbox'), { recursive: true })
    for (const rel of SUPPORT_FILES) {
      fs.writeFileSync(path.join(tmp, rel), fs.readFileSync(rel, 'utf8'))
    }
    fs.writeFileSync(path.join(tmp, CHECK), checkSrc)

    // Positive control: the unmutated copy MUST pass and print PASS lines.
    fs.writeFileSync(path.join(tmp, TARGET), src)
    const base = spawnSync(process.execPath, [path.join(tmp, CHECK), '--self-test'], { cwd: process.cwd(), encoding: 'utf8' })
    const baseOut = (base.stdout ?? '') + (base.stderr ?? '')
    const basePasses = baseOut.split('\n').filter(l => /^\s*PASS\s/.test(l)).length
    if (base.status !== 0 || basePasses === 0) {
      console.log(`FAIL: UNMUTATED copy did not pass its self-test (exit ${base.status}, ${basePasses} PASS lines); nothing was mutated.\n${baseOut.split('\n').slice(-6).join('\n')}`)
      process.exitCode = 1
      return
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
  process.exitCode = caught === MUTANTS.length && harnessErrors === 0 ? 0 : 1
}

main()
