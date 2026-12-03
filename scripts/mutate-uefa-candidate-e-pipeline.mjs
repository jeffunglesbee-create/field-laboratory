#!/usr/bin/env node
// Copy-based mutation harness for Candidate E's data step, pipeline script and workflows (scripts/uefa-candidate-e-data.mjs, scripts/uefa-candidate-e-pipeline.mjs,
// .github/workflows/uefa-candidate-e-{pipeline,gate,rehearsal,data}.yml), judged by scripts/check-uefa-candidate-e-pipeline.mjs. Rule 90: a check that has only ever passed has proven nothing.
// Operates strictly on a temporary copy under os.tmpdir() (resolved through realpath) and never writes the tracked tree. Each mutant names ONE anchor that must occur EXACTLY once in its file:
// an anchor that matches 0 or 2 times is a harness error, never a pass, and nothing is mutated for it.
//
//   node scripts/mutate-uefa-candidate-e-pipeline.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const CHECK = 'scripts/check-uefa-candidate-e-pipeline.mjs'
const SUPPORT_FILES = [
  'scripts/checks.mjs',
  'scripts/uefa-candidate-e-score.mjs',
  'scripts/uefa-candidate-e-run.mjs',
  'scripts/uefa-candidate-e-independent.mjs',
  'scripts/uefa-candidate-e-data.mjs',
  'scripts/uefa-candidate-e-pipeline.mjs',
  'outbox/forecast-candidate-e-uefa-2026-11-29.mjs',
  '.github/workflows/uefa-candidate-e-pipeline.yml',
  '.github/workflows/uefa-candidate-e-gate.yml',
  '.github/workflows/uefa-candidate-e-rehearsal.yml',
  '.github/workflows/uefa-candidate-e-data.yml',
]
const D = 'scripts/uefa-candidate-e-data.mjs'
const P = 'scripts/uefa-candidate-e-pipeline.mjs'
const PL = '.github/workflows/uefa-candidate-e-pipeline.yml'
const GT = '.github/workflows/uefa-candidate-e-gate.yml'
const RH = '.github/workflows/uefa-candidate-e-rehearsal.yml'
const DT = '.github/workflows/uefa-candidate-e-data.yml'
const SKIP = '[skip' + ' ci]'

const MUTANTS = [
  // ---- the data step: windows and plans
  { id: 'season-starts-july-1', file: D, claim: 'moving the season boundary from June 15 to July 1 is caught', find: 'season: { from: `${y}-06-15`, to: `${y + 1}-06-14` },', replace: 'season: { from: `${y}-07-01`, to: `${y + 1}-06-14` },' },
  { id: 'main-window-starts-sept', file: D, claim: 'starting the main-slug window on September 1 instead of August 1 is caught', find: 'main: { from: `${y}-08-01`, to: `${y + 1}-06-14` },', replace: 'main: { from: `${y}-09-01`, to: `${y + 1}-06-14` },' },
  { id: 'qualifying-window-ends-aug', file: D, claim: 'ending the qualifying window on August 31 instead of September 10 is caught', find: 'qualifying: { from: `${y}-06-15`, to: `${y}-09-10` },', replace: 'qualifying: { from: `${y}-06-15`, to: `${y}-08-31` },' },
  { id: 'ignore-through', file: D, claim: 'ignoring `through` when planning a season is caught', find: 'const to = through === null ? win.to : minDay(win.to, through)', replace: 'const to = win.to' },
  { id: 'ignore-full', file: D, claim: 'ignoring `full` (the census guard band) is caught', find: 'const win = full ? w.season : w[s.kind]', replace: 'const win = w[s.kind]' },
  { id: 'season-label-unchecked', file: D, claim: 'accepting a season label whose years are not consecutive is caught', find: "if (Number(m[2]) !== (y + 1) % 100) throw new Error(`not a season label (the years must be consecutive): ${season}`)", replace: '' },
  // ---- reading
  { id: 'single-attempt', file: D, claim: 'reading a day once instead of three times is caught', find: 'for (let attempt = 1; attempt <= 3; attempt++) {\n    try {\n      const res = await get(url)', replace: 'for (let attempt = 1; attempt <= 1; attempt++) {\n    try {\n      const res = await get(url)' },
  { id: 'retry-429', file: D, claim: 'reading a 429 again is caught', find: 'if (res.status === 403 || res.status === 429) return { status: res.status, payload: null, stop: true }', replace: 'if (res.status === 403) return { status: res.status, payload: null, stop: true }' },
  { id: 'retry-403', file: D, claim: 'reading a 403 again is caught', find: 'if (res.status === 403 || res.status === 429) return { status: res.status, payload: null, stop: true }', replace: 'if (res.status === 429) return { status: res.status, payload: null, stop: true }' },
  { id: 'empty-day-on-bad-shape', file: D, claim: 'reading a body without an events array as an empty day is caught', find: "if (attempt === 3) return { status: 200, payload: null, error: 'a body without an events array' }", replace: 'if (attempt === 3) return { status: 200, payload: { events: [] } }' },
  { id: 'no-dedupe', file: D, claim: 'keeping an event seen twice is caught', find: 'if (seen.has(row.espn_event_id)) { duplicates++;', replace: 'if (false) { duplicates++;' },
  { id: 'no-sort', file: D, claim: 'not sorting the rows is caught', find: '  rows.sort(cmpRow)\n  return { rows, statuses', replace: '  return { rows, statuses' },
  { id: 'no-id-tiebreak', file: D, claim: 'dropping the event-id tie-break of the order is caught', find: '|| (Number(a.espn_event_id) - Number(b.espn_event_id)) || 0)', replace: '|| 0)' },
  { id: 'blind-from-exclusive', file: D, claim: 'reading the blind-from day itself WITH scores is caught', find: 'const blind = blindOnly || (blindFrom !== null && d >= blindFrom)', replace: 'const blind = blindOnly || (blindFrom !== null && d > blindFrom)' },
  { id: 'blind-rows-without-null-scores', file: D, claim: 'blind rows without null score fields are caught', find: 'rows.push(blind && !blindOnly ? { ...row, home_score: null, away_score: null } : row)', replace: 'rows.push(row)' },
  // ---- extraction
  { id: 'lenient-score', file: D, claim: 'reading a score text leniently (2.5, "", 1e2) is caught', find: 'return SCORE_RE.test(t) ? Number(t) : null', replace: 'return Number.isFinite(Number(t)) ? Number(t) : null' },
  { id: 'sides-by-array-order', file: D, claim: 'taking home and away from the competitors\' order instead of homeAway is caught', find: "tally.completed++\n    const homes = comp.competitors.filter(c => c?.homeAway === 'home'), aways = comp.competitors.filter(c => c?.homeAway === 'away')", replace: 'tally.completed++\n    const homes = [comp.competitors[0]], aways = [comp.competitors[1]]' },
  { id: 'scheduled-events-become-rows', file: D, claim: 'turning not-completed events into scored rows is caught', find: 'if (comp.status?.type?.completed !== true) { tally.nonCompleted++; continue }', replace: 'if (false) { tally.nonCompleted++; continue }' },
  { id: 'blind-extractor-reads-score', file: D, claim: 'an outcome-blind extractor that reads a score is caught (the payload throws)', find: 'phase, status: comp.status?.type?.name ?? null, completed: done,', replace: 'phase, status: comp.status?.type?.name ?? null, completed: done, home_score: toNum(h.score),' },
  { id: 'blind-completed-always-true', file: D, claim: 'a blind row that says completed when it is not is caught', find: 'completed: done,', replace: 'completed: true,' },
  { id: 'forbidden-keys-lose-winner', file: D, claim: 'dropping `winner` from the forbidden keys is caught', find: "'awayscore', 'winner', ", replace: "'awayscore', " },
  { id: 'leak-scan-case-sensitive', file: D, claim: 'a case-sensitive leak scan is caught', find: 'FORBIDDEN_KEYS.filter(f => ks.some(k => k.toLowerCase() === f))', replace: 'FORBIDDEN_KEYS.filter(f => ks.some(k => k === f))' },
  { id: 'blind-fields-unchecked', file: D, claim: 'not checking that blind rows carry exactly the blind fields is caught', find: 'if (JSON.stringify(Object.keys(doc.rows[i])) !== JSON.stringify(BLIND_FIELDS)) throw', replace: 'if (false) throw' },
  // ---- the history
  { id: 'history-drops-first-row', file: D, claim: 'a history season that loses a row is caught', find: 'seasonRows[season] = res.rows\n', replace: 'seasonRows[season] = res.rows.slice(1)\n' },
  // (no mutant for the 144 / 144 / 108 line of historyChecks: it is IMPLIED by the 36-clubs-on-N line, so no input fails one and passes the other)
  { id: 'dev-null-score-unchecked', file: D, claim: 'not checking the development season for a null score is caught', find: 'nullDev === 0 && badDev === 0', replace: 'badDev === 0' },
  { id: 'dev-status-unchecked', file: D, claim: 'not checking the development season for STATUS_FULL_TIME is caught', find: 'nullDev === 0 && badDev === 0', replace: 'nullDev === 0' },
  { id: 'duplicate-id-unchecked', file: D, claim: 'not checking for an event id in two places is caught', find: 'if (ids.has(r.espn_event_id)) dup++', replace: 'if (false) dup++' },
  { id: 'start-time-unchecked', file: D, claim: 'not checking that every start_time parses is caught', find: '.filter(r => !Number.isFinite(Date.parse(r.start_time))).length', replace: '.filter(r => false).length' },
  { id: 'window-upper-bound-unchecked', file: D, claim: 'not checking the upper end of a season window is caught', find: 'r.date < w.from || r.date > w.to', replace: 'r.date < w.from' },
  { id: 'archive-score-diff-unchecked', file: D, claim: 'not comparing the archive\'s scores is caught', find: 'missing.length === 0 && extra.length === 0 && diff.length === 0, `archive=', replace: 'missing.length === 0 && extra.length === 0, `archive=' },
  // ---- E4(f)
  { id: 'frozen-start-time-ignored', file: D, claim: 'ignoring start_time in the frozen comparison is caught', find: 'if (String(r.start_time) !== String(ref.start_time))', replace: 'if (false)' },
  { id: 'frozen-home-score-ignored', file: D, claim: 'ignoring the home score in the frozen comparison is caught', find: 'if (Number(r.home_score) !== Number(ref.home_score)) why.push', replace: 'if (false) why.push' },
  { id: 'frozen-away-score-ignored', file: D, claim: 'ignoring the away score in the frozen comparison is caught', find: 'if (Number(r.away_score) !== Number(ref.away_score)) why.push', replace: 'if (false) why.push' },
  { id: 'frozen-missing-ignored', file: D, claim: 'ignoring a frozen match that was not collected is caught', find: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0 && mismatch.length === 0', replace: 'ok: frozenPart.length === RULE.forward.frozenIds && extra.length === 0 && mismatch.length === 0' },
  { id: 'frozen-extra-ignored', file: D, claim: 'ignoring a collected match the frozen bundle lacks is caught', find: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0 && mismatch.length === 0', replace: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && mismatch.length === 0' },
  { id: 'frozen-mismatch-ignored', file: D, claim: 'ignoring a differing frozen field is caught', find: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0 && mismatch.length === 0', replace: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0' },
  { id: 'frozen-count-ignored', file: D, claim: 'ignoring the count of frozen matches is caught', find: 'ok: frozenPart.length === RULE.forward.frozenIds && missing.length === 0 && extra.length === 0 && mismatch.length === 0', replace: 'ok: missing.length === 0 && extra.length === 0 && mismatch.length === 0' },
  // ---- progress
  { id: 'cheap-stage-accepts-one-short', file: D, claim: 'a cheap stage that accepts one match short is caught', find: 'LABELS.every(l => out.forwardCompleted[l] === expected[l])\n  if (!cheapOk) return out', replace: 'LABELS.every(l => out.forwardCompleted[l] >= expected[l] - 1)\n  if (!cheapOk) return out' },
  { id: 'full-stage-reads-forward-only', file: D, claim: 'a full stage that reads only the forward days is caught', find: 'days: daysBetween(windowsOf(RULE.testSeason).main.from, to) }))', replace: 'days: daysBetween(fwd.from, to) }))' },
  { id: 'bad-status-ignored', file: D, claim: 'ignoring a league-phase match that did not end STATUS_FULL_TIME is caught', find: ' && out.badStatus === 0 && r2.duplicates === 0', replace: ' && r2.duplicates === 0' },
  { id: 'progress-reads-scores', file: D, claim: 'a first progress read that uses the scored extractor (it reads scores) is caught', find: 'const r1 = await collect({ plan: mainPlan, get, spacingMs, blindOnly: true, log })', replace: 'const r1 = await collect({ plan: mainPlan, get, spacingMs, log })' },
  { id: 'progress-counts-scheduled-as-completed', file: D, claim: 'counting every listed forward match as completed is caught', find: 'if (r.completed === true) out.forwardCompleted[r.sport]++', replace: 'out.forwardCompleted[r.sport]++' },
  { id: 'census-no-outside-count', file: D, claim: 'a census that never counts events outside the standard window is caught', find: 'if (w !== null && (r.date < w[kind].from || r.date > w[kind].to)) p.outsideStandardWindow++', replace: '' },
  { id: 'census-reads-scores', file: D, claim: 'a census that uses the scored extractor is caught', find: 'const res = await collect({ plan, get, spacingMs, blindOnly: true, log })\n  if (res.stopped) return { stopped: res.stopped, statuses: res.statuses }\n  const w =', replace: 'const res = await collect({ plan, get, spacingMs, log })\n  if (res.stopped) return { stopped: res.stopped, statuses: res.statuses }\n  const w =' },
  { id: 'cli-usage-exit-lost', file: D, claim: 'a data CLI that exits 0 on a usage error is caught', find: "const usage = () => { console.error('usage: node scripts/uefa-candidate-e-data.mjs", replace: "const usage = () => { process.stdout.write(''); return 0 }; const usageUnused = () => { console.error('usage: node scripts/uefa-candidate-e-data.mjs" },
  // ---- the pipeline script
  { id: 'stops-counted-by-loose-name', file: P, claim: 'counting any file with "stop" in its name as a stop record is caught', find: 'stops: names.filter(n => STOP_RE.test(n)).sort(),', replace: "stops: names.filter(n => /stop/.test(n)).sort()," },
  { id: 'repairs-counted-as-stops', file: P, claim: 'counting repair records with the stop pattern is caught', find: 'repairs: names.filter(n => REPAIR_RE.test(n)).sort(),', replace: 'repairs: names.filter(n => STOP_RE.test(n)).sort(),' },
  { id: 'ambiguous-history-allowed', file: P, claim: 'allowing two history bundles is caught', find: 'if (scan.history.length > 1) errors.push(', replace: 'if (scan.history.length > 9) errors.push(' },
  { id: 'pin-mismatch-ignored', file: P, claim: 'ignoring a history whose sha256 is not the one its commit recorded is caught', find: 'else if (p.bundleSha256 !== sha256(bytes)) errors.push(', replace: 'else if (false) errors.push(' },
  { id: 'missing-bundle-pin-ignored', file: P, claim: 'ignoring a commit that records no bundle sha256 is caught', find: 'if (p.bundleSha256 === null) errors.push(', replace: 'if (false) errors.push(' },
  { id: 'missing-scoring-pin-ignored', file: P, claim: 'ignoring a commit that records no scoring sha256 is caught', find: 'if (p.scoringSha256 === null) errors.push(', replace: 'if (false) errors.push(' },
  { id: 'history-checks-skipped', file: P, claim: 'not running the history\'s own checks is caught', find: 'const hc = historyChecks(sr)\n        for (const c of hc.checks)', replace: 'const hc = { checks: [] }\n        for (const c of hc.checks)' },
  { id: 'history-set-despite-errors', file: P, claim: 'marking the history ready despite errors is caught', find: "if (errors.length === 0) out.history = file.split(path.sep).join('/')", replace: "out.history = file.split(path.sep).join('/')" },
  { id: 'history-always-ready', file: P, claim: 'telling the rule\'s function the history is ready when it is not is caught', find: 'historyReady: out.history !== \'\'', replace: 'historyReady: true' },
  { id: 'decision-if-incomplete', file: P, claim: 'asking the rule\'s function with an incomplete forward bundle is caught', find: 'repairs: out.repairs, allClubsOnN: true })', replace: 'repairs: out.repairs, allClubsOnN: false })' },
  { id: 'combine-without-forward', file: P, claim: 'a combined file without the forward rows is caught', find: '[RULE.testSeason]: forward.rows ?? forward }', replace: '[RULE.testSeason]: hist[RULE.testSeason] ?? [] }' },
  { id: 'recompute-verdict-unchecked', file: P, claim: 'not comparing the verdict is caught', find: 'equal: mine.verdict === result.verdict }', replace: 'equal: true }' },
  { id: 'recompute-n-unchecked', file: P, claim: 'not comparing the number of forward matches is caught', find: 'equal: mine.nForward === (st.n ?? null) }', replace: 'equal: true }' },
  { id: 'recompute-constants-unchecked', file: P, claim: 'not comparing the constants is caught', find: "equal: ['home', 'scale', 'share'].every(k => result.constants != null && mine.constants[k] === result.constants[k]) }", replace: 'equal: true }' },
  { id: 'recompute-tolerance-loose', file: P, claim: 'a tolerance of 1 instead of 1e-9 is caught', find: 'Math.abs(a - b) <= tol)', replace: 'Math.abs(a - b) <= 1)' },
  { id: 'recompute-null-equals-anything', file: P, claim: 'treating a null against a number as equal is caught', find: '(a === null || b === null ? a === b : Math.abs(a - b) <= tol)', replace: '(a === null || b === null ? true : Math.abs(a - b) <= tol)' },
  { id: 'recompute-fold-name-unchecked', file: P, claim: 'not comparing the fold names is caught', find: 'equal: f.name === st.folds?.[i]?.name && close(finite(f.z), finite(st.folds?.[i]?.z), tol) }', replace: 'equal: close(finite(f.z), finite(st.folds?.[i]?.z), tol) }' },
  { id: 'synthesize-accepts-real-scores', file: P, claim: 'a rehearsal that accepts a row with a real forward score is caught', find: 'throw new Error(`REFUSED: a forward-dated row', replace: 'console.log(`REFUSED: a forward-dated row' },
  { id: 'synthesize-touches-frozen', file: P, claim: 'a rehearsal that gives synthetic scores to the frozen part is caught', find: 'if (r.date < from || !labels.has(r.sport)) return r', replace: 'if (!labels.has(r.sport)) return r' },
  { id: 'synthesize-ignores-seed', file: P, claim: 'synthetic scores that ignore the seed are caught', find: 'mulberry32(fnv1a(`${seed}:${r.espn_event_id}`))', replace: 'mulberry32(fnv1a(`${r.espn_event_id}`))' },
  { id: 'synthesize-keeps-scheduled-status', file: P, claim: 'synthetic rows that stay STATUS_SCHEDULED are caught', find: "status: 'STATUS_FULL_TIME', synthetic: true }", replace: 'synthetic: true }' },
  { id: 'synthesize-unflagged', file: P, claim: 'synthetic rows without the synthetic flag are caught', find: "status: 'STATUS_FULL_TIME', synthetic: true }", replace: "status: 'STATUS_FULL_TIME' }" },
  { id: 'synthesize-bundle-unflagged', file: P, claim: 'a rehearsal bundle that does not say it is a rehearsal is caught', find: 'return { ...bundle, rehearsal: true, syntheticRows: n,', replace: 'return { ...bundle, syntheticRows: n,' },
  { id: 'stop-record-leaks-log', file: P, claim: 'a stop record that copies the whole runner log is caught', find: "const lines = log.split('\\n').filter(l => /^(PASS|FAIL)\\s|^VERDICT: /.test(l))", replace: "const lines = log.split('\\n')" },
  { id: 'cli-state-exit-lost', file: P, claim: 'a state command that exits 0 on an error is caught', find: "console.error(`STATE ERRORS:\\n  ${st.errors.join('\\n  ')}`); return 1", replace: "console.error(`STATE ERRORS:\\n  ${st.errors.join('\\n  ')}`); return 0" },
  // ---- the workflows
  { id: 'score-runs-on-dispatch', file: PL, claim: 'a score job that a manual dispatch of the gate can reach is caught', find: " && (github.event_name == 'schedule' || inputs.rehearsal) }}", replace: ' }}' },
  { id: 'forward-collected-on-dispatch', file: PL, claim: 'a forward collection (with scores) that a manual dispatch can reach is caught', find: "if: ${{ !inputs.rehearsal && github.event_name == 'schedule' && steps.progress.outputs.complete == 'true' }}", replace: "if: ${{ !inputs.rehearsal && steps.progress.outputs.complete == 'true' }}" },
  { id: 'forward-collected-before-complete', file: PL, claim: 'collecting the forward bundle before progress says complete is caught', find: "if: ${{ !inputs.rehearsal && github.event_name == 'schedule' && steps.progress.outputs.complete == 'true' }}", replace: "if: ${{ !inputs.rehearsal && github.event_name == 'schedule' }}" },
  { id: 'progress-always', file: PL, claim: 'looking at the forward data whatever the rule\'s function says is caught', find: "if: ${{ !inputs.rehearsal && steps.state.outputs.decision_if_complete == 'RUN' }}", replace: 'if: ${{ !inputs.rehearsal }}' },
  { id: 'gate-without-stops', file: PL, claim: 'a gate call without the stops and repairs is caught', find: 'ARGS=(--mode gate --today "$TODAY" --stops "$STOPS" --repairs "$REPAIRS")', replace: 'ARGS=(--mode gate --today "$TODAY")' },
  { id: 'gate-without-history', file: PL, claim: 'a gate call without the history (the original defect) is caught', find: 'if [ -n "$HISTORY" ]; then ARGS+=(--history "$HISTORY"); fi', replace: ':' },
  { id: 'gate-without-forward', file: PL, claim: 'a gate call without the forward bundle is caught', find: 'if [ -f "$RUNNER_TEMP/forward.json" ]; then ARGS+=(--forward "$RUNNER_TEMP/forward.json"); fi', replace: ':' },
  { id: 'rehearsal-with-real-stops', file: PL, claim: 'a rehearsal that reads the real stop count is caught', find: "STOPS: ${{ inputs.rehearsal && '0' || steps.state.outputs.stops }}", replace: 'STOPS: ${{ steps.state.outputs.stops }}' },
  { id: 'score-pin-dropped', file: PL, claim: 'a score step without the pinned scoring sha256 is caught', find: ' --scoring-sha256 "$PINNED"', replace: '' },
  { id: 'crash-not-told-from-stop', file: PL, claim: 'a score step that does not tell a crash from a stop is caught', find: 'echo "the scorer ended with status $STATUS and neither a result nor a STOPPED AT E4: a crash, not a verdict"', replace: 'echo "x"' },
  { id: 'score-job-can-write', file: PL, claim: 'a score job with the write credential is caught', find: 'timeout-minutes: 15\n    permissions:\n      contents: read', replace: 'timeout-minutes: 15\n    permissions:\n      contents: write' },
  { id: 'recompute-job-can-write', file: PL, claim: 'a recompute job with the write credential is caught', find: 'timeout-minutes: 10\n    permissions:\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ needs.commit.outputs.sha || github.sha }}\n          fetch-depth: 0\n      - uses: actions/setup-node@v4', replace: 'timeout-minutes: 10\n    permissions:\n      contents: write\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: ${{ needs.commit.outputs.sha || github.sha }}\n          fetch-depth: 0\n      - uses: actions/setup-node@v4' },
  { id: 'commit-job-runs-a-script', file: PL, claim: 'a repository script run by the job that holds the write credential is caught', find: 'STAMP=$(date -u +%Y%m%dT%H%M%SZ)\n          if [ "$OUTCOME" = "scored" ]; then', replace: 'STAMP=$(date -u +%Y%m%dT%H%M%SZ)\n          node scripts/uefa-candidate-e-pipeline.mjs state --today 2027-01-01\n          if [ "$OUTCOME" = "scored" ]; then' },
  { id: 'commit-job-pushes-in-rehearsal', file: PL, claim: 'a real push in a rehearsal (the commit job) is caught', find: 'if git pull --rebase origin main && git push --dry-run origin HEAD:main; then\n                echo "sha=" >> "$GITHUB_OUTPUT"', replace: 'if git pull --rebase origin main && git push origin HEAD:main; then\n                echo "sha=" >> "$GITHUB_OUTPUT"' },
  { id: 'record-job-pushes-in-rehearsal', file: PL, claim: 'a real push in a rehearsal (the record job) is caught', find: 'if git pull --rebase origin main && git push --dry-run origin HEAD:main; then PUSHED=yes; break; fi', replace: 'if git pull --rebase origin main && git push origin HEAD:main; then PUSHED=yes; break; fi' },
  // Found 2026-12-03: a bare dry-run push was rejected when main moved during a rehearsal. The rehearsal takes the real loop's sequence (pull --rebase first); each job's rehearsal push, and each way it can end quietly, is held by the EXECUTED section of the check.
  { id: 'commit-rehearsal-push-skips-the-rebase', file: PL, claim: 'a commit-job rehearsal push that does not pull --rebase first (rejected when main moves: the 2026-12-03 failure) is caught', find: 'if git pull --rebase origin main && git push --dry-run origin HEAD:main; then\n                echo "sha=" >> "$GITHUB_OUTPUT"', replace: 'if git push --dry-run origin HEAD:main; then\n                echo "sha=" >> "$GITHUB_OUTPUT"' },
  { id: 'record-rehearsal-push-skips-the-rebase', file: PL, claim: 'a record-job rehearsal push that does not pull --rebase first is caught', find: 'if git pull --rebase origin main && git push --dry-run origin HEAD:main; then PUSHED=yes; break; fi', replace: 'if git push --dry-run origin HEAD:main; then PUSHED=yes; break; fi' },
  { id: 'commit-rehearsal-push-failure-falls-through', file: PL, claim: 'a commit-job rehearsal loop that, when every attempt fails, falls through to the real push loop is caught', find: '            done\n            echo "rehearsal push (a dry run) failed after 4 attempts"\n            exit 1\n          fi\n', replace: '            done\n          fi\n' },
  { id: 'record-rehearsal-push-failure-is-silent', file: PL, claim: 'a record-job rehearsal loop that ends quietly when every attempt fails is caught', find: '            [ "$PUSHED" = "yes" ] || { echo "rehearsal push (a dry run) failed after 4 attempts"; exit 1; }\n', replace: '' },
  { id: 'recompute-reads-artifacts-not-commit', file: PL, claim: 'a recompute that does not check out the committed files is caught', find: 'ref: ${{ needs.commit.outputs.sha || github.sha }}\n          fetch-depth: 0\n      - uses: actions/setup-node@v4', replace: 'fetch-depth: 0\n      - uses: actions/setup-node@v4' },
  { id: 'recompute-skips-cmp', file: PL, claim: 'a recompute that does not compare the committed result with the scored one is caught', find: '            cmp "$RES" "$RUNNER_TEMP/score/result.json"\n', replace: '' },
  { id: 'disagreement-not-fatal', file: PL, claim: 'a run that stays green when the independent implementation disagrees is caught', find: "          jq -e '.agrees == true' \"$REC\" > /dev/null || { echo \"THE INDEPENDENT IMPLEMENTATION DISAGREES: the verdict does not stand until the difference is found\"; exit 1; }", replace: '          true' },
  { id: 'record-overwrites', file: PL, claim: 'a record step that overwrites an existing recomputation record is caught', find: '[ ! -e "$REC" ] || { echo "$REC already exists"; exit 1; }', replace: 'true' },
  { id: 'verdict-overwritten', file: PL, claim: 'a commit step that overwrites an existing verdict is caught', find: 'already exists: a verdict is committed once', replace: 'already exists' },
  { id: 'commit-message-without-scoring-sha', file: PL, claim: 'a scored commit message without the scoring sha256 is caught', find: '              echo "scoring sha256: $SCORING_SHA"\n', replace: '' },
  { id: 'extra-permission', file: PL, claim: 'an extra permission grant is caught', find: 'permissions:\n  contents: read\n\njobs:\n  gate:', replace: 'permissions:\n  contents: read\n  actions: write\n\njobs:\n  gate:' },
  { id: 'pipeline-gets-a-schedule', file: PL, claim: 'a pipeline that triggers itself is caught', find: 'on:\n  workflow_call:', replace: 'on:\n  schedule:\n    - cron: \'1 1 * * *\'\n  workflow_call:' },
  { id: 'gate-caller-rehearses', file: GT, claim: 'a gate caller that runs the pipeline as a rehearsal is caught', find: '      rehearsal: false', replace: '      rehearsal: true' },
  { id: 'gate-caller-one-slot', file: GT, claim: 'a gate with one daily slot instead of two is caught', find: "    - cron: '47 18 * * *'\n", replace: '' },
  { id: 'gate-caller-no-dispatch', file: GT, claim: 'a gate without a manual dispatch is caught', find: '  workflow_dispatch: {}\n', replace: '' },
  { id: 'gate-caller-read-only', file: GT, claim: 'a gate caller that cannot grant the commit jobs their write credential is caught', find: 'permissions:\n  contents: write', replace: 'permissions:\n  contents: read' },
  { id: 'rehearsal-gets-a-schedule', file: RH, claim: 'a rehearsal that schedules itself is caught', find: 'on:\n  workflow_dispatch:\n    inputs:', replace: "on:\n  schedule:\n    - cron: '5 5 * * *'\n  workflow_dispatch:\n    inputs:" },
  { id: 'rehearsal-is-not-a-rehearsal', file: RH, claim: 'a rehearsal caller that passes rehearsal: false is caught', find: '      rehearsal: true', replace: '      rehearsal: false' },
  { id: 'data-collect-can-write', file: DT, claim: 'a data workflow whose collect job holds the write credential is caught', find: 'permissions:\n  contents: read\n\n# One group per mode and season,', replace: 'permissions:\n  contents: write\n\n# One group per mode and season,' },
  { id: 'data-commit-runs-a-script', file: DT, claim: 'a data commit job that runs a repository script is caught', find: '          git config user.name "Claude"\n          git config user.email "noreply@anthropic.com"\n          git add "$DEST"', replace: '          node scripts/uefa-candidate-e-pipeline.mjs state --today 2027-01-01\n          git config user.name "Claude"\n          git config user.email "noreply@anthropic.com"\n          git add "$DEST"' },
  { id: 'data-history-without-archive', file: DT, claim: 'a history collection without the archive cross-check is caught', find: ' --archive outbox/forecast-uefa-data-2025-26-2026-11-27.json', replace: '' },
  { id: 'data-history-overwrites', file: DT, claim: 'a history collection that overwrites an existing bundle is caught', find: 'already exists: a data commit adds each path once', replace: 'exists' },
  { id: 'data-commit-without-bundle-sha', file: DT, claim: 'a history commit without the bundle sha256 line the gate reads is caught', find: '              echo "bundle sha256: $(sha256sum "$DEST" | cut -d\' \' -f1) $(stat -c%s "$DEST") bytes $DEST"\n', replace: '' },
  { id: 'data-commit-without-scoring-sha', file: DT, claim: 'a history commit without the scoring sha256 is caught', find: '              echo "scoring sha256: $(sha256sum scripts/uefa-candidate-e-score.mjs | cut -d\' \' -f1)"\n', replace: '' },
  { id: 'data-mode-lost', file: DT, claim: 'a data workflow that lost its frozen-check mode is caught', find: 'elif [ "$MODE" = "frozen-check" ]; then', replace: 'elif [ "$MODE" = "frozen_check" ]; then' },
  { id: 'horizon-removed-from-progress', file: D, claim: 'a progress that reads past the forward horizon is caught', find: 'const to = minDay(through ?? today, FORWARD_HORIZON)', replace: 'const to = through ?? today' },
  { id: 'horizon-removed-from-season', file: D, claim: 'a season collection that reads past the forward horizon is caught', find: 'const through = season === RULE.testSeason ? minDay(asked, FORWARD_HORIZON) : asked', replace: 'const through = asked' },
  { id: 'horizon-clips-every-season', file: D, claim: 'a horizon that also clips the history seasons is caught', find: 'const through = season === RULE.testSeason ? minDay(asked, FORWARD_HORIZON) : asked', replace: 'const through = minDay(asked, FORWARD_HORIZON)' },
  { id: 'catch-up-never-needed', file: P, claim: 'a state that never asks for the recompute catch-up is caught', find: 'recomputeNeeded: scan.resultCommitted && scan.forwardCommitted && !scan.recomputeCommitted,', replace: 'recomputeNeeded: false,' },
  { id: 'catch-up-ignores-existing-record', file: P, claim: 'a catch-up that ignores an existing recomputation record is caught', find: 'recomputeNeeded: scan.resultCommitted && scan.forwardCommitted && !scan.recomputeCommitted,', replace: 'recomputeNeeded: scan.resultCommitted && scan.forwardCommitted,' },
  { id: 'catch-up-output-not-written', file: P, claim: 'a state that does not hand recompute_needed to the workflow is caught', find: '`recompute_needed=${st.recomputeNeeded}`, ', replace: '' },
  { id: 'catch-up-on-dispatch', file: PL, claim: 'a catch-up (a write) that a manual dispatch can reach is caught', find: "(needs.gate.outputs.recompute_needed == 'true' && github.event_name == 'schedule' && !inputs.rehearsal)", replace: "(needs.gate.outputs.recompute_needed == 'true' && !inputs.rehearsal)" },
  { id: 'catch-up-in-rehearsal', file: PL, claim: 'a catch-up that a rehearsal can reach is caught', find: "(needs.gate.outputs.recompute_needed == 'true' && github.event_name == 'schedule' && !inputs.rehearsal)", replace: "(needs.gate.outputs.recompute_needed == 'true' && github.event_name == 'schedule')" },
  { id: 'recompute-without-always', file: PL, claim: 'a recompute job that the skipped score job would skip (no always()) is caught', find: "if: ${{ always() && ((needs.score.outputs.outcome == 'scored'", replace: "if: ${{ ((needs.score.outputs.outcome == 'scored'" },
  { id: 'record-without-always', file: PL, claim: 'a record job that the skipped commit job would skip (no always()) is caught', find: "if: ${{ always() && needs.recompute.result == 'success' }}", replace: "if: ${{ needs.recompute.result == 'success' }}" },
  { id: 'cmp-always', file: PL, claim: 'a recompute that compares with artifacts a catch-up run does not have is caught', find: '            if [ "$OUTCOME" = "scored" ]; then\n              cmp "$FWD" "$RUNNER_TEMP/in/forward.json"\n              cmp "$RES" "$RUNNER_TEMP/score/result.json"\n            fi\n', replace: '            cmp "$FWD" "$RUNNER_TEMP/in/forward.json"\n            cmp "$RES" "$RUNNER_TEMP/score/result.json"\n' },
  { id: 'catch-up-downloads-unconditionally', file: PL, claim: 'artifact downloads that fail when there is nothing to download are caught', find: "      - uses: actions/download-artifact@v4\n        if: ${{ needs.score.outputs.outcome == 'scored' }}\n        with:\n          name: forward-bundle", replace: "      - uses: actions/download-artifact@v4\n        with:\n          name: forward-bundle" },
  { id: 'record-push-landing-unchecked', file: PL, claim: 'a record job whose push-retry loop is not followed by a landing check is caught', find: '            git fetch -q origin main\n            git merge-base --is-ancestor HEAD origin/main || { echo "FAIL: push did not land after retries"; exit 1; }\n', replace: '' },
  { id: 'rehearsal-banner-dropped', file: PL, claim: 'a rehearsal whose summary does not say its verdict is not a result is caught', find: '          if [ "$REHEARSAL" = "true" ]; then echo "### REHEARSAL, NOT A RESULT: the forward scores of this run are SYNTHETIC, so the verdict below says nothing about Candidate E" >> "$GITHUB_STEP_SUMMARY"; fi\n', replace: '' },
  { id: 'tamper-is-a-no-op', file: P, claim: 'a stop scenario that changes no score is caught', find: 'home_score: Number(r.home_score) + 1 } : r))', replace: 'home_score: Number(r.home_score) } : r))' },
  { id: 'tamper-touches-a-forward-row', file: P, claim: 'a stop scenario that tampers a FORWARD score instead of a frozen one is caught', find: '.rows.find(r => r.date <= RULE.forward.frozenThrough)', replace: '.rows.find(r => r.date >= RULE.forward.forwardFrom)' },
  { id: 'tamper-accepts-a-real-bundle', file: P, claim: 'a tamper that accepts a bundle that does not say rehearsal is caught', find: "if (bundle === null || typeof bundle !== 'object' || bundle.rehearsal !== true) throw new Error('REFUSED: only a rehearsal bundle may be tampered with (the bundle does not say rehearsal: true)')", replace: '' },
  { id: 'tamper-without-a-frozen-row', file: P, claim: 'a tamper that does not refuse a bundle with no frozen row is caught', find: "if (target === undefined) throw new Error('REFUSED: the bundle has no frozen league-phase row to tamper with')", replace: '' },
  { id: 'tamper-cli-missing-arg-ok', file: P, claim: 'a tamper-frozen command that exits 0 on a missing argument is caught', find: "console.error('tamper-frozen needs --in --out'); return 2", replace: "console.error('tamper-frozen needs --in --out'); return 0" },
  { id: 'scenario-not-validated', file: PL, claim: 'a scenario that is not validated is caught', find: `          case "$SCENARIO" in ''|normal|stop) ;; *) echo "unknown scenario '$SCENARIO' (normal or stop)"; exit 1 ;; esac\n`, replace: '' },
  { id: 'tamper-always', file: PL, claim: 'a tamper that runs whatever the scenario is caught', find: 'if [ "$SCENARIO" = "stop" ]; then\n            node scripts/uefa-candidate-e-pipeline.mjs tamper-frozen', replace: 'if true; then\n            node scripts/uefa-candidate-e-pipeline.mjs tamper-frozen' },
  { id: 'tamper-step-not-rehearsal-only', file: PL, claim: 'a tamper step that is not conditioned on a rehearsal is caught', find: '      - name: REHEARSAL, collect the schedule blind and give the forward matches SYNTHETIC scores\n        if: ${{ inputs.rehearsal }}\n', replace: '      - name: REHEARSAL, collect the schedule blind and give the forward matches SYNTHETIC scores\n' },
  { id: 'must-reach-run-dropped', file: PL, claim: 'a rehearsal that may stop at the gate and still look green is caught', find: `          [ "$DECISION" = "RUN" ] || { echo "the rehearsal's gate said '$DECISION', not RUN: the score, commit, recompute and record jobs would be skipped and the run would look green having rehearsed nothing"; exit 1; }`, replace: '          true' },
  { id: 'commit-expectation-dropped', file: PL, claim: 'a rehearsal whose score job may end the wrong way and still look green is caught', find: `            [ "$OUTCOME" = "$EXPECT" ] || { echo "REHEARSAL scenario '\${SCENARIO:-normal}' expected the score job to end '$EXPECT', and it ended '$OUTCOME'"; exit 1; }\n`, replace: '' },
  { id: 'commit-expects-scored-always', file: PL, claim: 'a commit job that expects a scored outcome in the stop scenario is caught', find: 'if [ "$SCENARIO" = "stop" ]; then EXPECT=stopped; fi', replace: ':' },
  { id: 'stop-record-not-printed', file: PL, claim: 'a stop record that is not printed in the log is caught', find: '            cp "$RUNNER_TEMP/score/stop.txt" "$STOP"\n            cat "$STOP"\n', replace: '            cp "$RUNNER_TEMP/score/stop.txt" "$STOP"\n' },
  { id: 'extra-scenario-reader', file: PL, claim: 'a third step that reads the scenario is caught', find: '          REHEARSAL: ${{ inputs.rehearsal }}\n        run: |\n          mkdir -p "$RUNNER_TEMP/score"', replace: '          REHEARSAL: ${{ inputs.rehearsal }}\n          SCENARIO: ${{ inputs.scenario }}\n        run: |\n          mkdir -p "$RUNNER_TEMP/score"' },
  { id: 'scenario-default-not-empty', file: PL, claim: 'a scenario input that defaults to stop is caught', find: "        required: false\n        default: ''\n\npermissions:", replace: "        required: false\n        default: 'stop'\n\npermissions:" },
  { id: 'gate-caller-passes-scenario', file: GT, claim: 'a gate caller that asks for a scenario is caught', find: '      rehearsal: false', replace: '      rehearsal: false\n      scenario: stop' },
  { id: 'rehearsal-caller-drops-scenario', file: RH, claim: 'a rehearsal caller that does not pass the scenario on is caught', find: '\n      scenario: ${{ inputs.scenario }}', replace: '' },
  { id: 'rehearsal-caller-default-stop', file: RH, claim: 'a rehearsal caller whose default scenario is stop is caught', find: '        default: normal', replace: '        default: stop' },
  { id: 'step-name-with-a-colon', file: PL, claim: 'a step name holding ": " (which makes GitHub reject the whole workflow file) is caught', find: '      - name: Only on main\n', replace: '      - name: Only on main: please\n' },
  { id: 'comment-hash-in-a-plain-scalar', file: DT, claim: 'a plain scalar holding " #" (a comment GitHub would cut) is caught', find: "          SEASON: ${{ inputs.season }}\n", replace: "          SEASON: ${{ inputs.season }} # the season\n" },
  { id: 'skip-directive-in-a-comment', file: RH, claim: 'the CI skip directive in a workflow comment is caught', find: '# Its verdict is printed in the step summary', replace: `# ${SKIP} Its verdict is printed in the step summary` },
]

/** One check run on a copy, without blocking: the mutants are independent, and a sequential run of 144 of them took 185 s here against mutate-copy-check's 180 s kill limit (2026-12-03, after the executed push section was added to the check). */
const runCheck = (script) => new Promise(resolve => {
  const child = spawn(process.execPath, [script, '--self-test'], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', d => { out += d })
  child.stderr.on('data', d => { out += d })
  child.on('error', e => resolve({ status: -1, out: String(e) }))
  child.on('close', status => resolve({ status, out }))
})

async function main() {
  const originals = Object.fromEntries([...new Set([...MUTANTS.map(m => m.file), CHECK, ...SUPPORT_FILES])].map(f => [f, fs.readFileSync(f, 'utf8')]))
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mutate-uefa-candidate-e-pipeline-'))
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

  let caught = 0
  let harnessErrors = 0
  const notCaught = []

  try {
    // One temp copy per worker: a mutant is written into its worker's copy, judged and restored there, so no worker ever sees another's mutation.
    const WORKERS = Math.max(1, Math.min(4, os.availableParallelism()))
    const copies = Array.from({ length: WORKERS }, (_, k) => path.join(tmp, `w${k}`))
    for (const dir of copies) {
      for (const rel of [...SUPPORT_FILES, CHECK]) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
        fs.writeFileSync(path.join(dir, rel), originals[rel])
      }
    }
    // Positive control: the unmutated copy MUST pass and print PASS lines.
    const base = spawnSync(process.execPath, [path.join(copies[0], CHECK), '--self-test'], { cwd: process.cwd(), encoding: 'utf8' })
    const baseOut = (base.stdout ?? '') + (base.stderr ?? '')
    const basePasses = baseOut.split('\n').filter(l => /^\s*PASS\s/.test(l)).length
    if (base.status !== 0 || basePasses === 0) {
      console.log(`FAIL: UNMUTATED copy did not pass its self-test (exit ${base.status}, ${basePasses} PASS lines); nothing was mutated.\n${baseOut.split('\n').slice(-6).join('\n')}`)
      process.exitCode = 1
      return
    }
    console.log('positive control: the unmutated copy passes')

    // An anchor that does not match exactly once is a harness error and is never run (NOT CAUGHT with nothing mutated would be worse than no test).
    const results = new Array(MUTANTS.length)
    const queue = []
    MUTANTS.forEach((m, i) => {
      const hits = originals[m.file].split(m.find).length - 1
      if (hits !== 1) results[i] = { error: `anchor matched ${hits} times, expected 1` }
      else if (m.replace === m.find) results[i] = { error: 'replacement equals the anchor' }
      else queue.push({ m, i })
    })
    await Promise.all(copies.map(async dir => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
        const { m, i } = job
        const src = originals[m.file]
        fs.writeFileSync(path.join(dir, m.file), src.replace(m.find, () => m.replace))
        const run = await runCheck(path.join(dir, CHECK))
        fs.writeFileSync(path.join(dir, m.file), src)   // restore this worker's copy before its next mutant
        const fails = run.out.split('\n').filter(l => /^\s*FAIL\s/.test(l))
        results[i] = { red: run.status !== 0 && fails.length > 0, status: run.status }
      }
    }))
    // Reported in the order the mutants are listed, whatever order they finished in.
    MUTANTS.forEach((m, i) => {
      const r = results[i]
      if (r.error !== undefined) {
        console.log(`HARNESS ERROR  ${m.id} — ${r.error}`)
        harnessErrors++
      } else if (r.red) {
        console.log(`  CAUGHT    ${m.id} — ${m.claim}`)
        caught++
      } else {
        console.log(`  NOT CAUGHT ${m.id} — ${m.claim} (exit ${r.status})`)
        notCaught.push(m.id)
      }
    })
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  console.log(`\n${caught} of ${MUTANTS.length} mutations caught${harnessErrors ? `, ${harnessErrors} harness errors` : ''}`)
  process.exitCode = caught === MUTANTS.length && harnessErrors === 0 ? 0 : 1
}

main().catch(e => {
  console.log(`FAIL: the harness itself crashed: ${e && e.stack ? e.stack : e}`)
  process.exitCode = 1
})
