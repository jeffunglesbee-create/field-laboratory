#!/usr/bin/env node
// Rule 90 for scripts/nba-client-path-probe.mjs's judge: each mutant of a COPY must turn exactly its declared self-test cases red.
// The red sets below were declared from each mutation's mechanism BEFORE the first run; the probe's case list (C01 to C50, P1 to P15) is the other half. M29 to M41 (the rehearsal's helpers and its log) were declared the same way, from each mutation's mechanism, before they were first run.
// M42 to M56, and the added entries of M01, M02, M03, M09, M22, M35 and M39, were written after the rehearsal of run 48169230077 found the judge's block rule wrong (a block ended at the first unindented line, but a page prints its first NBA line at column 0) and the tampered rehearsal "failing as expected" for that same wrong reason. They were declared from each mutation's mechanism before the new case list was first run against them; no declared set was changed to fit a result.
// ABORTS unless the control self-test is green, each anchor occurs once and changes the text, and the declared sets name only cases that exist.
// scripts/mutate-copy-check.mjs runs this script as it runs every scripts/mutate-*: $TMPDIR behind a symlink, a guard that refuses any write under scripts/, and two more runs in which every copy's --self-test
// exits 1, or exits 0 printing nothing. So the temporary directory is the real path, the control requires the tally line the self-test prints at its end (not only exit 0) and stops with UNMUTATED in its line and
// exit 1, the directory is removed on every way out, and `N of M mutations caught` counts the mutants that turned exactly their declared red set.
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
const PASS_NEW = ['C37', 'C38', 'C39'] // the layout cases: all PASS, all printing the lines of the default timeline, so a mutant that breaks a PASS case through its numbers breaks these too

const M = [
  { id: 'M01', what: 'per-player points are read from the rebounds column', from: 'pts: toInt(a.stats[iPts]), reb: toInt(a.stats[iReb])', to: 'pts: toInt(a.stats[iReb]), reb: toInt(a.stats[iReb])', red: [...PASS_CASES, ...PASS_NEW, 'C21', 'C40', 'P11'] },
  { id: 'M02', what: 'the leader is the lowest scorer, not the highest', from: 'const top = Math.max(...sc.map((r) => r.pts))', to: 'const top = Math.min(...sc.map((r) => r.pts))', red: [...PASS_CASES, ...PASS_NEW, 'C21', 'C40'] },
  { id: 'M03', what: 'the source is the first read before the POST, not the latest', from: 'const last = prior[prior.length - 1] || null', to: 'const last = prior[0] || null', red: ['C01', 'C03', 'C21', ...PASS_NEW] },
  { id: 'M04', what: 'a read that arrived after the POST can be the source', from: 'r.status === 200 && r.seq < p.seq && readOf(r.json)', to: 'r.status === 200 && readOf(r.json)', red: ['C12'] },
  { id: 'M05', what: 'a read that did not answer 200 can be the source', from: 'r.status === 200 && r.seq < p.seq && readOf(r.json)', to: 'r.seq < p.seq && readOf(r.json)', red: ['C17'] },
  { id: 'M06', what: 'the away-before-home order of the leaders line is never checked', from: "add('leaders-order', order.every((x, i) => i === 0 || order[i - 1] !== 'home' || x === 'home') && !order.includes('?'),", to: "add('leaders-order', true,", red: ['C16'] },
  { id: 'M07', what: 'a printed name need only be the tail of the display name (the suffix may be dropped)', from: "const nameOk = (displayName, printed) => printed === expectedPrinted(displayName) && (displayName === printed || displayName.endsWith(' ' + printed))", to: "const nameOk = (displayName, printed) => (displayName === printed || displayName.endsWith(' ' + printed))", red: ['C05'] },
  { id: 'M08', what: 'the expected printed name ignores a generational suffix', from: "return t.length >= 2 && SUFFIX.test(last) ? t.slice(-2).join(' ') : last", to: 'return last', red: ['C05', 'C06', 'P7'] },
  { id: 'M09', what: 'the foul threshold in periods 1 and 2 is four', from: 'const thr = R.period == null ? null : R.period <= 2 ? 3 : 4', to: 'const thr = R.period == null ? null : R.period <= 2 ? 4 : 4', red: ['C01', 'C06', 'C09', 'C13', 'C17', 'C19', 'C21', 'C28', 'C32', 'C36', 'C40', ...PASS_NEW] },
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
  { id: 'M22', what: 'a live game with scorers may have no leaders line', from: "add('leaders-line', nLead === 0 && block.leaders.length === 0,", to: "add('leaders-line', true,", red: ['C04', 'C40'] },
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
  { id: 'M35', what: 'the tampered copy of a read edits the read itself', from: 'const s = JSON.parse(JSON.stringify(doc))', to: 'const s = doc', red: ['P11', 'C40', ...PASS_NEW] }, // the in-place edit reaches the shared rows of S1 and S2, which every case after C36 that reads them then sees
  { id: 'M36', what: 'page loads are counted from the POSTs', from: 'loads: loads.length,', to: 'loads: posts.length,', red: ['C33'] },
  { id: 'M37', what: 'the verdict line of a rehearsal does not say REHEARSAL', from: "L.push(`verdict: ${meta.rehearse ? 'REHEARSAL ' : ''}${res.verdict} — ${res.reason}`)", to: "L.push(`verdict: ${res.verdict} — ${res.reason}`)", red: ['C34'] },
  { id: 'M38', what: 'the coverage line of a rehearsal does not say REHEARSAL', from: "${meta.rehearse ? `; REHEARSAL: /v2/games (NBA)", to: "${false ? `; REHEARSAL: /v2/games (NBA)", red: ['C34'] },
  { id: 'M39', what: 'the expectation line of a rehearsal always says MET', from: "${m.met ? 'MET' : 'NOT MET'}", to: "${m.met || true ? 'MET' : 'NOT MET'}", red: ['C35', 'C41'] },
  { id: 'M40', what: 'the title line of a rehearsal does not say REHEARSAL', from: "${meta.rehearse ? '  REHEARSAL (a stubbed board and box score", to: "${false ? '  REHEARSAL (a stubbed board and box score", red: ['C34'] },
  { id: 'M41', what: 'the expectation line is printed for a live run too', from: 'if (meta.rehearse) { const m = rehearsalMet(res, meta.expect);', to: 'if (true) { const m = rehearsalMet(res, meta.expect);', red: ['C34', 'C35'] },
  // the block rule, the rehearsal's expectation and the lines the log prints (declared after run 48169230077, before the new case list was run)
  { id: 'M42', what: 'a block ends at its first unindented line (the rule this probe had when the rehearsal ran)', from: 'for (let j = i + 1; j < lines.length && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])', to: "for (let j = i + 1; j < lines.length && (/^\\s/.test(lines[j]) || lines[j] === ''); j++) body.push(lines[j])", red: [...PASS_CASES, 'C21', 'C36', 'C37', 'C39', 'C40', 'C48', 'C49', 'P12'] },
  { id: 'M43', what: 'a block ends at its first blank line', from: 'for (let j = i + 1; j < lines.length && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])', to: "for (let j = i + 1; j < lines.length && lines[j] !== '' && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])", red: ['C39'] },
  { id: 'M44', what: 'a block runs past the next game\'s header', from: 'for (let j = i + 1; j < lines.length && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])', to: 'for (let j = i + 1; j < lines.length && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])', red: ['C40', 'P12'] },
  { id: 'M45', what: 'a block runs past the end of the slate', from: 'for (let j = i + 1; j < lines.length && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])', to: 'for (let j = i + 1; j < lines.length && !isHeader(j); j++) body.push(lines[j])', red: ['P13'] },
  { id: 'M46', what: 'the record of a judged block carries none of the lines the page printed', from: 'printed: blk.body.filter((l) => TAG_RE.test(l)).map((l) => l.trim().slice(0, 400)) }', to: 'printed: [] }', red: ['C48', 'C49'] },
  { id: 'M47', what: 'the log does not print the lines the page printed', from: 'for (const p of r.printed) L.push(`    printed: ${p}`)', to: 'for (const p of []) L.push(`    printed: ${p}`)', red: ['C48'] },
  { id: 'M48', what: 'a tampered rehearsal is met by anything', from: "return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", to: 'return { met: true, ids }', red: ['C41', 'C44', 'C45', 'C46', 'C47'] },
  { id: 'M49', what: 'a tampered rehearsal is met by a FAIL on any checks, not only the leaders\' points', from: "return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", to: "return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL'), ids }", red: ['C41', 'C44', 'C46'] },
  { id: 'M50', what: 'a tampered rehearsal is met although a judged block did not fail', from: "return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", to: "return { met: res.judged.length > 0 && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", red: ['C45', 'C47'] },
  { id: 'M51', what: 'a tampered rehearsal is met by a run that judged nothing', from: "return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", to: "return { met: res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }", red: ['C45'] },
  { id: 'M52', what: 'a clean rehearsal is met by anything', from: "if (expect === 'PASS') return { met: res.verdict === 'PASS', ids }", to: "if (expect === 'PASS') return { met: true, ids }", red: ['C35', 'C42'] },
  { id: 'M53', what: 'a clean rehearsal is met by a run that judged nothing', from: "if (expect === 'PASS') return { met: res.verdict === 'PASS', ids }", to: "if (expect === 'PASS') return { met: res.verdict !== 'FAIL', ids }", red: ['C42'] },
  { id: 'M54', what: 'the failing checks of a result are the checks that passed', from: 'r.checks.filter((c) => !c.ok).map((c) => c.id)))].sort()', to: 'r.checks.filter((c) => c.ok).map((c) => c.id)))].sort()', red: ['C35', 'C36', 'C40', 'C41', 'C44', 'C46'] },
  { id: 'M55', what: 'the log does not say how long a judged block is', from: 'L.push(`    block: ${r.bodyLines} line(s), ${r.printed.length} of them lines this probe reads ([LEADERS], [FOUL TROUBLE], [OFFICIALS], [ON COURT])`); ', to: '', red: ['C48'] },
  { id: 'M56', what: 'the record of a judged block gives its length as 0', from: 'bodyLines: blk.body.length,', to: 'bodyLines: 0,', red: ['C49'] },
  // the league counts a compound prompt records (declared before the first run; P14 is the only case that reads leagueCounts, so each mutant of it must turn P14 red and nothing else)
  { id: 'M57', what: 'the count of a league is 1 however many blocks it has', from: 'leagues[b.league] = (leagues[b.league] || 0) + 1', to: 'leagues[b.league] = 1', red: ['P14'] },
  { id: 'M58', what: 'the number of games is the number of leagues', from: 'return { games: blocks.length, leagues }', to: 'return { games: Object.keys(leagues).length, leagues }', red: ['P14'] },
  // --clear-storage (declared 2026-12-09 BEFORE the first run: P15 is the only case that calls resetStorage, C50 the only one that reads the coverage phrase, so each mutant of one turns that case red and nothing else)
  { id: 'M59', what: 'resetStorage never empties localStorage', from: 'try { w.localStorage.clear() } catch (_) { /* a store that will not clear is read as it is */ }', to: '/* mutated: localStorage is never emptied */', red: ['P15'] },
  { id: 'M60', what: 'resetStorage never empties sessionStorage', from: 'try { w.sessionStorage.clear() } catch (_) { /* the same */ }', to: '/* mutated: sessionStorage is never emptied */', red: ['P15'] },
  { id: 'M61', what: 'resetStorage empties both stores in one try, so a store that throws stops the other being emptied', from: 'try { w.localStorage.clear() } catch (_) { /* a store that will not clear is read as it is */ }\n  try { w.sessionStorage.clear() } catch (_) { /* the same */ }', to: 'try { w.localStorage.clear(); w.sessionStorage.clear() } catch (_) { /* mutated: one try for both */ }', red: ['P15'] },
  { id: 'M62', what: 'resetStorage reads the store outside its try, so a window whose store cannot be read throws', from: 'try { w.localStorage.clear() } catch (_) { /* a store that will not clear is read as it is */ }', to: 'const ls = w.localStorage; try { ls.clear() } catch (_) { /* mutated */ }', red: ['P15'] },
  { id: 'M63', what: 'the coverage line says the storage was emptied on a run that did not empty it', from: "${meta.clearStorage ? '; storage emptied at the start of every page load' : ''}", to: "${true ? '; storage emptied at the start of every page load' : ''}", red: ['C50'] },
  { id: 'M64', what: 'the coverage line never says the storage was emptied', from: "${meta.clearStorage ? '; storage emptied at the start of every page load' : ''}", to: "${false ? '; storage emptied at the start of every page load' : ''}", red: ['C50'] },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(\S+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\{ id: '(C\d+)'/gm)].map((m) => m[1])
const parserIds = [...SRC.matchAll(/^\s*\['(P\d+)', '/gm)].map((m) => m[1])
const known = new Set([...caseIds, ...parserIds])
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }

for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILE}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')

// THE TEMPORARY DIRECTORY IS THE REAL PATH, and it is removed on every way out. Reached through a symlink (macOS's $TMPDIR is under /var, which is one; scripts/mutate-copy-check.mjs runs this
// script with $TMPDIR behind one) node reports a copy's import.meta.url as its real path and leaves process.argv[1] as the symlinked one, so isMain() in the copy is false, its self-test block is
// skipped, and it exits 0 printing nothing. The first version of this script took that for a control that passed, and then for every mutant left unchanged (verify run 48173828944, step 71).
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nbacp-')))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
fs.copyFileSync('scripts/checks.mjs', path.join(dir, 'checks.mjs'))
const run = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' })
const copy = path.join(dir, 'control.mjs')
fs.writeFileSync(copy, SRC)
// POSITIVE CONTROL, and it must SEE A RUN. Exit 0 and no red case is also what a copy that never ran produces, so the tally line the self-test prints when it reached its end is required.
// Stopping here prints UNMUTATED in a line of its own and exits 1: scripts/mutate-copy-check.mjs looks for both.
const TALLY = /^self-test: ([1-9]\d*)\/\1$/m
const control = run(copy)
const controlOut = (control.stdout || '') + (control.stderr || '')
const controlRed = idsIn(controlOut)
const tallied = TALLY.test(controlOut)
if (control.status !== 0 || controlRed.length || !tallied) {
  console.log(`FAIL — the UNMUTATED copy is red, or its --self-test never ran, so no verdict below would be about the mutation (exit ${control.status}, red [${controlRed}], tally line ${tallied ? 'present' : 'absent'}).`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')
console.log(`control: ${controlOut.match(TALLY)[0]}  (${caseIds.length} cases + ${parserIds.length} parser cases)`)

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
console.log(`\n${asDeclared} of ${M.length} mutations caught: each turned exactly its declared red set (a mutant that turned any other set red is not counted)`)
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed); ${asDeclared} turned exactly their declared red set; ${new Set(M.flatMap((m) => m.red)).size} of ${known.size} cases are the declared red case of at least one mutant; mutated: the judge, the parsers and the log; not mutated: the Playwright driver (run on a runner, see the workflow)`)
process.exit(asDeclared === M.length ? 0 : 1)
