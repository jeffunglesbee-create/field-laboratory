// CLI runner for Candidate E (in-house multi-season ESPN Elo UEFA forecaster).
// Modes:
//   --mode gate       Evaluate daily gateDecision(today, state); strictly INERT/WAIT while forward matches are incomplete.
//   --mode integrity  Evaluate E4 outcome-blind integrity guard (RULE_COMMIT, RULE block sha256, scoring sha256, forward bundle).
//   --mode score      Evaluate E4 first; if E4 fails, stop without scoring (VERDICT: STOPPED AT E4). Otherwise score once.

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  RULE,
  RULE_FILE,
  RULE_COMMIT,
  RULE_SHA256,
  LABELS,
  ruleBlockSha256,
  blockSha256Of,
  sha256,
  decide,
  gateDecision,
  leaguePhaseRows,
  evaluatePipeline,
} from './uefa-candidate-e-score.mjs'

export const SCORE_MODULE_PATH = fileURLToPath(new URL('./uefa-candidate-e-score.mjs', import.meta.url))
export const DEFAULT_RESULT_PATH = 'outbox/forecast-candidate-e-uefa-result-2026-11-29.json'

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next && !next.startsWith('--')) {
        args[key] = next
        i++
      } else {
        args[key] = true
      }
    }
  }
  return args
}

export function checkForwardBundleIntegrity(rows, { frozenRows = null, frozenSha256 = null } = {}) {
  const checks = []
  const add = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail })

  if (!Array.isArray(rows)) {
    add('E4(c) forward bundle rows array', false, 'rows is not an array')
    return { ok: false, checks }
  }

  // Duplicate espn_event_id check
  const seenIds = new Set()
  let dupIds = 0
  for (const r of rows) {
    const id = String(r.espn_event_id ?? '')
    if (!/^[0-9]+$/.test(id) || seenIds.has(id)) dupIds++
    else seenIds.add(id)
  }
  add('E4(e) zero duplicate or malformed espn_event_id', dupIds === 0, `duplicates/malformed=${dupIds}`)

  const lp = leaguePhaseRows(rows)
  const expectedTotal = RULE.forward.expectedTotalLeaguePhase
  const expectedFwd = RULE.forward.expectedForward
  const totalMatch = LABELS.every(l => lp.perLabel[l] === expectedTotal[l])
  add(
    'E4(d) league-phase total counts 144 / 144 / 108 (396)',
    totalMatch && lp.rows.length === RULE.forward.totalLeaguePhase,
    JSON.stringify(lp.perLabel),
  )

  const clubsOk = LABELS.every(l => lp.distinctClubs[l] === RULE.clubsPerCompetition) && lp.clubsNotOnN.length === 0
  add(
    'E4(d) 36 clubs per competition reaching 8 / 8 / 6 league-phase matches',
    clubsOk,
    `distinct=${JSON.stringify(lp.distinctClubs)} offN=${lp.clubsNotOnN.length}`,
  )

  const fwdCounts = Object.fromEntries(LABELS.map(l => [l, 0]))
  let nullScores = 0
  let badStatus = 0
  for (const r of lp.rows) {
    if (r.date >= RULE.forward.forwardFrom) fwdCounts[r.sport]++
    if (r.home_score === null || r.away_score === null || r.home_score === undefined || r.away_score === undefined) nullScores++
    if (!RULE.leaguePhaseStatus.includes(r.status)) badStatus++
  }
  const fwdTotal = Object.values(fwdCounts).reduce((s, v) => s + v, 0)
  const fwdOk = LABELS.every(l => fwdCounts[l] === expectedFwd[l]) && fwdTotal === RULE.forward.totalForward
  add('E4(c) forward counts 54 / 54 / 36 (144)', fwdOk, JSON.stringify(fwdCounts))

  add(
    'E4(e) zero null scores, STATUS_FULL_TIME, zero same-club, zero two-on-one-date',
    nullScores === 0 && badStatus === 0 && lp.sameClub === 0 && lp.twoOnOneDate === 0,
    `nullScores=${nullScores} badStatus=${badStatus} sameClub=${lp.sameClub} twoOnOneDate=${lp.twoOnOneDate}`,
  )

  if (frozenRows !== null) {
    if (frozenSha256 !== null) {
      add(
        'E4(f) frozen bundle sha256 matches pinned hash',
        frozenSha256 === RULE.forward.frozenBundleSha256,
        frozenSha256,
      )
    }
    const frozenPart = lp.rows.filter(r => r.date <= RULE.forward.frozenThrough)
    const frozenById = new Map(frozenRows.map(r => [String(r.espn_event_id), r]))
    let missing = 0
    let extra = 0
    let mismatch = 0
    const seenFrozen = new Set()
    for (const r of frozenPart) {
      const id = String(r.espn_event_id)
      seenFrozen.add(id)
      const ref = frozenById.get(id)
      if (!ref) {
        extra++
      } else if (
        Number(r.home_score) !== Number(ref.home_score) ||
        Number(r.away_score) !== Number(ref.away_score) ||
        String(r.start_time) !== String(ref.start_time)
      ) {
        mismatch++
      }
    }
    for (const id of frozenById.keys()) {
      if (!seenFrozen.has(id)) missing++
    }
    add(
      'E4(f) frozen 252 matches match pinned bundle (ids, scores, start_time)',
      frozenPart.length === RULE.forward.frozenIds && missing === 0 && extra === 0 && mismatch === 0,
      `count=${frozenPart.length} missing=${missing} extra=${extra} mismatch=${mismatch}`,
    )
  }

  return { ok: checks.every(c => c.ok), checks }
}

export function runIntegrityChecks({ forwardRows = null, frozenRows = null, frozenSha256 = null, expectedScoringSha256 = null, checkGit = true } = {}) {
  const checks = []
  const add = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail })

  add('E4(a) working tree RULE block sha256 matches pinned RULE_SHA256', ruleBlockSha256 === RULE_SHA256, ruleBlockSha256)

  if (checkGit) {
    let gitBlockHash = null
    let commitMsg = ''
    try {
      const committedText = execFileSync('git', ['show', `${RULE_COMMIT}:outbox/forecast-candidate-e-uefa-2026-11-29.mjs`], { encoding: 'utf8' })
      gitBlockHash = blockSha256Of(committedText)
      commitMsg = execFileSync('git', ['log', '-1', '--format=%B', RULE_COMMIT], { encoding: 'utf8' })
    } catch (err) {
      gitBlockHash = null
      commitMsg = String(err.message ?? err)
    }
    add('E4(a) git show RULE_COMMIT RULE block sha256 matches', gitBlockHash === RULE_SHA256, `commit=${RULE_COMMIT.slice(0, 8)} hash=${gitBlockHash}`)
    add('E4(a) RULE_COMMIT message records RULE block sha256', commitMsg.includes(`RULE block sha256: ${RULE_SHA256}`), RULE_COMMIT.slice(0, 8))
  }

  const scoringSha256 = sha256(fs.readFileSync(SCORE_MODULE_PATH, 'utf8'))
  const scoringOk = /^[0-9a-f]{64}$/.test(scoringSha256) && (expectedScoringSha256 === null || scoringSha256 === expectedScoringSha256)
  add('E4(b) scoring module sha256 pinned', scoringOk, scoringSha256)

  if (forwardRows !== null) {
    const fwd = checkForwardBundleIntegrity(forwardRows, { frozenRows, frozenSha256 })
    checks.push(...fwd.checks)
  }

  return { ok: checks.every(c => c.ok), checks, scoringSha256, ruleBlockSha256 }
}

function loadRows(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  return Array.isArray(raw) ? raw : (raw.rows ?? [])
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  const mode = args.mode ?? 'gate'
  const today = args.today ?? new Date().toISOString().slice(0, 10)

  if (mode === 'gate') {
    const resultPath = args.result ?? DEFAULT_RESULT_PATH
    const historyReady = Boolean(args.history && fs.existsSync(args.history))
    const verdictCommitted = fs.existsSync(resultPath)
    let allClubsOnN = false
    if (args.forward && fs.existsSync(args.forward)) {
      const fwdRows = loadRows(args.forward)
      const fwdCheck = checkForwardBundleIntegrity(fwdRows)
      allClubsOnN = fwdCheck.ok
    }
    const ans = gateDecision(today, {
      historyReady,
      verdictCommitted,
      stops: Number(args.stops ?? 0),
      repairs: Number(args.repairs ?? 0),
      allClubsOnN,
    })
    console.log(`RULE_COMMIT: ${RULE_COMMIT}`)
    console.log(`RULE_SHA256: ${ruleBlockSha256}`)
    console.log(`GATE: ${ans}`)
    return
  }

  if (mode === 'integrity') {
    const forwardRows = args.forward ? loadRows(args.forward) : null
    let frozenRows = null
    let frozenSha256 = null
    if (forwardRows !== null && fs.existsSync(RULE.forward.frozenBundlePath)) {
      const frozenBytes = fs.readFileSync(RULE.forward.frozenBundlePath)
      frozenSha256 = sha256(frozenBytes)
      const parsed = JSON.parse(frozenBytes.toString('utf8'))
      frozenRows = Array.isArray(parsed) ? parsed : (parsed.rows ?? [])
    }
    const res = runIntegrityChecks({
      forwardRows,
      frozenRows,
      frozenSha256,
      expectedScoringSha256: args['scoring-sha256'] ?? null,
      checkGit: !args['no-git'],
    })
    for (const c of res.checks) {
      console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`)
    }
    if (!res.ok) {
      console.log('VERDICT: STOPPED AT E4')
      process.exitCode = 1
    } else {
      console.log('E4 INTEGRITY: PASS')
    }
    return
  }

  if (mode === 'score') {
    if (!args.history || !args.forward) {
      console.error('Usage: node scripts/uefa-candidate-e-run.mjs --mode score --history <path> --forward <path> [--out <path>]')
      process.exitCode = 2
      return
    }
    const forwardRows = loadRows(args.forward)
    const frozenBytes = fs.readFileSync(RULE.forward.frozenBundlePath)
    const frozenSha256 = sha256(frozenBytes)
    const frozenParsed = JSON.parse(frozenBytes.toString('utf8'))
    const frozenRows = Array.isArray(frozenParsed) ? frozenParsed : (frozenParsed.rows ?? [])

    const e4 = runIntegrityChecks({
      forwardRows,
      frozenRows,
      frozenSha256,
      expectedScoringSha256: args['scoring-sha256'] ?? null,
      checkGit: !args['no-git'],
    })
    for (const c of e4.checks) {
      console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`)
    }
    if (!e4.ok) {
      console.log('VERDICT: STOPPED AT E4')
      process.exitCode = 1
      return
    }

    const histRaw = JSON.parse(fs.readFileSync(args.history, 'utf8'))
    const seasonRows = { ...(histRaw.seasonRows ?? histRaw), [RULE.testSeason]: forwardRows }
    const out = evaluatePipeline({ seasonRows, integrityOk: true })
    const report = {
      ruleCommit: RULE_COMMIT,
      ruleBlockSha256,
      scoringModuleSha256: e4.scoringSha256,
      today,
      ...out,
    }
    if (args.out) {
      fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n')
    }
    console.log(`VERDICT: ${out.verdict}`)
    console.log(`z=${out.stats.z} n=${out.stats.n} slope=${out.stats.slope} SE=${out.stats.slopeSE}`)
    return
  }

  console.error(`Unknown --mode ${mode}. Expected gate, integrity, or score.`)
  process.exitCode = 2
}

const isEntry = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
if (isEntry) main()
