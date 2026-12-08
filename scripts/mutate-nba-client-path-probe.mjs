#!/usr/bin/env node
// Rule 90 for scripts/nba-client-path-probe.mjs's judge: each mutant of a COPY must turn exactly its declared self-test cases red.
// The red sets below were declared from each mutation's mechanism BEFORE the first run; the probe's case list (C01 to C36, P1 to P11) is the other half. M29 to M41 (the rehearsal's helpers and its log) were declared the same way, from each mutation's mechanism, before they were first run.
// ABORTS unless the control self-test is green, each anchor occurs once and changes the text, and the declared sets name only cases that exist.
// Prints its coverage: it exercises the judge, the parsers and the log. The Playwright driver at the bottom of the probe is not run by any mutant.
//
//   node scripts/mutate-nba-client-path-probe.mjs        (from the repository root)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const FILE = 'scripts/nba-client-path-probe.mjs'
const SRC = fs.readFileSync(FILE, 'utf8')
const PASS_CASES = ['C01', 'C06', 'C13', 'C17', 'C19', 'C25', 'C28', 'C32']

const M = [
  { id: 'M01', what: 'per-player points are read from the rebounds column', from: 'pts: toInt(a.stats[iPts]), reb: toInt(a.stats[iReb])', to: 'pts: toInt(a.stats[iReb]), reb: toInt(a.stats[iReb])', red: [...PASS_CASES, 'C21', 'P11'] },
  { id: 'M02', what: 'the leader is the lowest scorer, not the highest', from: 'const top = Math.max(...sc.map((r) => r.pts))', to: 'const top = Math.min(...sc.map((r) => r.pts))', red: [...PASS_CASES, 'C21'] },
  { id: 'M03', what: 'the source is the first read before the POST, not the latest', from: 'const last = prior[prior.length - 1] || null', to: 'const last = prior[0] || null', red: ['C01', 'C03', 'C21'] },
  { id: 'M04', what: 'a read that arrived after the POST can be the source', from: 'r.status === 200 && r.seq < p.seq && readOf(r.json)', to: 'r.status === 200 && readOf(r.json)', red: ['C12'] },
  { id: 'M05', what: 'a read that did not answer 200 can be the source', from: 'r.status === 200 && r.seq < p.seq && readOf(r.json)', to: 'r.seq < p.seq && readOf(r.json)', red: ['C17'] },
  { id: 'M06', what: 'the away-before-home order of the leaders line is never checked', from: "add('leaders-order', order.every((x, i) => i === 0 || order[i - 1] !== 'home' || x === 'home') && !order.includes('?'),", to: "add('leaders-order', true,", red: ['C16'] },
  { id: 'M07', what: 'a printed name need only be the tail of the display name (the suffix may be dropped)', from: "const nameOk = (displayName, printed) => printed === expectedPrinted(displayName) && (displayName === printed || displayName.endsWith(' ' + printed))", to: "const nameOk = (displayName, printed) => (displayName === printed || displayName.endsWith(' ' + printed))", red: ['C05'] },
  { id: 'M08', what: 'the expected printed name ignores a generational suffix', from: "return t.length >= 2 && SUFFIX.test(last) ? t.slice(-2).join(' ') : last", to: 'return last', red: ['C05', 'C06', 'P7'] },
  { id: 'M09', what: 'the foul threshold in periods 1 and 2 is four', from: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 4', to: 'const thr = R.period == null ? null : R.period <= 2 ? 4 : 4', red: ['C01', 'C06', 'C09', 'C13', 'C17', 'C19', 'C21', 'C28', 'C32'] },
  { id: 'M10', what: 'the foul threshold after period 2 is three', from: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 4', to: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 3', red: ['C25'] },
  { id: 'M11', what: 'the foul threshold after period 2 is five', from: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 4', to: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 5', red: ['C26'] },
  { id: 'M12', what: 'a live game with no judged block is a pass', from: "{ verdict = 'NOT JUDGED'; reason = compound.length ?", to: "{ verdict = 'PASS'; reason = compound.length ?", red: ['C08'] },
  { id: 'M13', what: 'no live NBA game on the board is a pass', from: "if (liveN === 0) { verdict = 'NOT JUDGED'", to: "if (liveN === 0) { verdict = 'PASS'", red: ['C07'] },
  { id: 'M14', what: 'the log does not end with the coverage line', from: 'L.push(res.coverage)', to: "L.push('')", red: ['C20'] },
  { id: 'M15', what: 'the coverage counts every live game as named in a prompt', from: 'liveGamesNamed: [...named].filter((k) => liveKeys.has(k)).length', to: 'liveGamesNamed: liveN', red: ['C22'] },
  { id: 'M16', what: 'an exposed copy that differs from the POST is counted as equal', from: 'exposedEqual: compound.filter((p) => p.exposed === true).length', to: 'exposedEqual: compound.filter((p) => p.exposed !== null).length', red: ['C23'] },
  { id: 'M17', what: 'a prompt game with no board entry is skipped as not in play', from: "if (!ent) { rec.status = 'FAIL'; rec.checks.push({ id: 'map', ok: false, why: `no board entry for ${key}` }); judged.push(rec); continue }", to: "if (!ent) { rec.status = 'NOT LIVE'; unjudged.push(rec); continue }", red: ['C14'] },
  { id: 'M18', what: 'a live game whose event was never read counts as a pass', from: "if (!last) { rec.status = 'FAIL';", to: "if (!last) { rec.status = 'PASS';", red: ['C15'] },
  { id: 'M19', what: 'a leaders line may leave out a side that has a scorer', from: "add('leaders-sides', p.entries.length === nLead && p.entries.every((e) => expectLead[e.tri]),", to: "add('leaders-sides', p.entries.every((e) => expectLead[e.tri]),", red: ['C18'] },
  { id: 'M20', what: 'the number of officials printed is never compared', from: "add('officials-count', printed.length === R.officials.length,", to: "add('officials-count', true,", red: ['C11'] },
  { id: 'M21', what: 'a foul-trouble name is matched under either team', from: 'const hit = qual.find((q) => q.tri === e.tri && q.fouls === e.fouls && nameOk(q.name, e.name))', to: 'const hit = qual.find((q) => q.fouls === e.fouls && nameOk(q.name, e.name))', red: ['C24'] },
  { id: 'M22', what: 'a live game with scorers may have no leaders line', from: "add('leaders-line', nLead === 0 && block.leaders.length === 0,", to: "add('leaders-line', true,", red: ['C04'] },
  { id: 'M23', what: 'printed points may differ from the read by one', from: 'const hit = cand.find((r) => r.pts === e.pts && nameOk(r.name, e.name))', to: 'const hit = cand.find((r) => Math.abs(r.pts - e.pts) <= 1 && nameOk(r.name, e.name))', red: ['C02', 'C36'] },
  { id: 'M24', what: 'printed rebounds are never compared', from: 'add(`leader-${e.tri}-reb`, e.reb === hit.reb,', to: 'add(`leader-${e.tri}-reb`, true,', red: ['C27'] },
  { id: 'M25', what: 'a game not yet in play is judged like one in play', from: "if (ent.state !== 'in') { rec.status = 'NOT LIVE'; unjudged.push(rec); continue }", to: "if (false) { rec.status = 'NOT LIVE'; unjudged.push(rec); continue }", red: ['C28'] },
  { id: 'M26', what: 'printed assists are never compared', from: 'add(`leader-${e.tri}-ast`, e.ast === hit.ast,', to: 'add(`leader-${e.tri}-ast`, true,', red: ['C29'] },
  { id: 'M27', what: 'the order of the foul-trouble line is never checked', from: "add('foul-order', p.entries.every((e, i) => i === 0 || p.entries[i - 1].fouls >= e.fouls),", to: "add('foul-order', true,", red: ['C30'] },
  { id: 'M28', what: 'each printed official is never compared with the document, only their number', from: 'printed.forEach((n, i) => add(`official-${i + 1}`, i < R.officials.length && nameOk(R.officials[i], n),', to: 'printed.forEach((n, i) => add(`official-${i + 1}`, true,', red: ['C31'] },
  // the rehearsal's helpers and its log (declared before the first run)
  { id: 'M29', what: 'a final document restated as in play keeps its final state', from: "state: 'in', completed: false }, period: spec.period", to: "state: 'post', completed: true }, period: spec.period", red: ['P9'] },
  { id: 'M30', what: 'a document restated as in play ignores the period it was given', from: 'period: spec.period, displayClock: spec.clock }', to: 'period: 1, displayClock: spec.clock }', red: ['P9'] },
  { id: 'M31', what: 'the V2 patch has no cap: every NBA game is put in play', from: 'if (live.length >= REHEARSAL_SPECS.length) break', to: 'if (live.length >= 99) break', red: ['P10'] },
  { id: 'M32', what: 'the V2 patch leaves the start time in the future', from: "if (typeof fg.start === 'string') fg.start", to: "if (false) fg.start", red: ['P10'] },
  { id: 'M33', what: 'the V2 patch edits the answer it was given instead of a copy', from: "const body = answer === undefined ? null : JSON.parse(JSON.stringify(answer))", to: "const body = answer === undefined ? null : answer", red: ['P10'] },
  { id: 'M34', what: 'the tampered copy of a read is not tampered', from: 'a.stats[i] = String(Number(a.stats[i]) + 1)', to: 'a.stats[i] = String(Number(a.stats[i]) + 0)', red: ['C36', 'P11'] },
  { id: 'M35', what: 'the tampered copy of a read edits the read itself', from: 'const s = JSON.parse(JSON.stringify(doc))', to: 'const s = doc', red: ['P11'] },
  { id: 'M36', what: 'page loads are counted from the POSTs', from: 'loads: loads.length,', to: 'loads: posts.length,', red: ['C33'] },
  { id: 'M37', what: 'the verdict line of a rehearsal does not say REHEARSAL', from: "L.push(`verdict: ${meta.rehearse ? 'REHEARSAL ' : ''}${res.verdict} — ${res.reason}`)", to: "L.push(`verdict: ${res.verdict} — ${res.reason}`)", red: ['C34'] },
  { id: 'M38', what: 'the coverage line of a rehearsal does not say REHEARSAL', from: "${meta.rehearse ? `; REHEARSAL: /v2/games (NBA)", to: "${false ? `; REHEARSAL: /v2/games (NBA)", red: ['C34'] },
  { id: 'M39', what: 'the expectation line of a rehearsal always says MET', from: "${res.verdict === meta.expect ? 'MET' : 'NOT MET'}", to: "${res.verdict === meta.expect || true ? 'MET' : 'NOT MET'}", red: ['C35'] },
  { id: 'M40', what: 'the title line of a rehearsal does not say REHEARSAL', from: "${meta.rehearse ? '  REHEARSAL (a stubbed board and box score", to: "${false ? '  REHEARSAL (a stubbed board and box score", red: ['C34'] },
  { id: 'M41', what: 'the expectation line is printed for a live run too', from: 'if (meta.rehearse) L.push(`rehearsal expected', to: 'if (true) L.push(`rehearsal expected', red: ['C34', 'C35'] },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(\S+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\{ id: '(C\d+)'/gm)].map((m) => m[1])
const parserIds = [...SRC.matchAll(/^\s*\['(P\d+)', '/gm)].map((m) => m[1])
const known = new Set([...caseIds, ...parserIds])
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }

for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILE}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nbacp-'))
fs.copyFileSync('scripts/checks.mjs', path.join(dir, 'checks.mjs'))
const run = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' })
const copy = path.join(dir, 'control.mjs')
fs.writeFileSync(copy, SRC)
const control = run(copy)
const controlRed = idsIn((control.stdout || '') + (control.stderr || ''))
if (control.status !== 0 || controlRed.length) abort(`the control self-test is not green (exit ${control.status}, red [${controlRed}])`)
console.log(`control: ${(control.stdout.match(/self-test: (.*)/) || [])[1]}  (${caseIds.length} cases + ${parserIds.length} parser cases)`)

let applied = 0
let asDeclared = 0
for (const m of M) {
  const n = SRC.split(m.from).length - 1
  if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times`)
  const text = SRC.replace(m.from, () => m.to)
  if (text === SRC) abort(`${m.id}: nothing changed`)
  applied += 1
  const f = path.join(dir, `${m.id}.mjs`)
  fs.writeFileSync(f, text)
  const r = run(f)
  const red = idsIn((r.stdout || '') + (r.stderr || ''))
  const declared = [...m.red].sort()
  const ok = JSON.stringify(red) === JSON.stringify(declared) && r.status !== 0
  if (ok) asDeclared += 1
  console.log(`${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: red [${red.join(',')}]${ok ? '' : `, declared [${declared.join(',')}], exit ${r.status}`}`)
}
fs.rmSync(dir, { recursive: true, force: true })
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed); ${asDeclared} turned exactly their declared red set; ${new Set(M.flatMap((m) => m.red)).size} of ${known.size} cases are the declared red case of at least one mutant; mutated: the judge, the parsers and the log; not mutated: the Playwright driver (run on a runner, see the workflow)`)
process.exit(asDeclared === M.length ? 0 : 1)
