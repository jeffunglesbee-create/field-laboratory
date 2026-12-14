#!/usr/bin/env node
// Rule 90 for scripts/v2-final-word-probe.mjs's judges, counts and log: each mutant of a COPY must turn exactly its declared self-test cases red.
// The red sets below were declared from each mutation's mechanism BEFORE the first run of this harness; the probe's case list (S01 to S41) is the other half. No declared set was changed to fit a result.
// 2026-12-14: the first live dispatch (run 49354162289) read nhl finals labelled "" and FAILed a board the relay change never touched, because the probe judged every board against "F" (premise P7). The label became a
// per-board rule (TARGETS[].label), the cases S39 to S41 were added, M13 to M17 were re-anchored on the new line and gained S39 (and S05 for M17) in their sets, and M88 to M100 were added; every set
// was declared from the mutation's mechanism before the re-run, and M84 and M85 were only re-anchored on the targets' new text.
// M87 was added after the first run (86 of 86) showed S18, the PASS side of the page judge, as the one case no mutant turned red; its red set was declared from its mechanism before it was run.
// ABORTS unless the control self-test is green, each anchor occurs once and changes the text, and the declared sets name only cases that exist.
// scripts/mutate-copy-check.mjs runs this script as it runs every scripts/mutate-*: $TMPDIR behind a symlink, a guard that refuses any write under scripts/, and two more runs in which every copy's --self-test
// exits 1, or exits 0 printing nothing. So the temporary directory is the real path, the control requires the tally line the self-test prints at its end (not only exit 0) and stops with UNMUTATED in its line and
// exit 1, the directory is removed on every way out, and `N of M mutations caught` counts the mutants that turned exactly their declared red set.
// Prints its coverage: it exercises the judges, the counts and the log. The Playwright driver (runPage) and the run driver (live) at the bottom of the probe are not run by any mutant: the workflow's tampered
// copy of the same bodies is that driver's negative control, on every run.
//
//   node scripts/mutate-v2-final-word-probe.mjs        (from the repository root)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const FILE = 'scripts/v2-final-word-probe.mjs'
const SRC = fs.readFileSync(FILE, 'utf8')
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }
// the whole source line (trimmed) that holds a text which occurs on exactly one line: for the mutants that remove one push() of the log
const line = (sub) => {
  const hit = SRC.split('\n').filter((l) => l.includes(sub))
  if (hit.length !== 1) abort(`line(): ${JSON.stringify(sub)} is on ${hit.length} lines`)
  return hit[0].trim()
}
const OUT = "L.push('')"
const FLOOR = "${m.floor ? `answers earlier than ${m.floor} were refused` : 'no freshness floor was given (--after)'}"

const M = [
  // isFinished, finishedOf, pairKey
  { id: 'M01', what: 'a game that started an hour ago counts as finished (the 8-hour rule is never read)', from: 'nowMs - t >= FINISHED_AFTER_MS && ', to: '', red: ['S10'] },
  { id: 'M02', what: 'a game with a 0-0 or missing score counts as finished', from: 'num(g.home && g.home.score) + num(g.away && g.away.score) > 0 && ', to: '', red: ['S11'] },
  { id: 'M03', what: 'a game with no period played counts as finished', from: ' && Number.isInteger(g.periodNum) && g.periodNum >= 1', to: '', red: ['S11'] },
  { id: 'M04', what: 'finishedOf keeps a game with no team name', from: ' && g.home && g.away && g.home.name && g.away.name)', to: ')', red: ['S17'] },
  { id: 'M05', what: 'the page key is away-before-home', from: 'export const pairKey = (g) => `${g.home.name}|${g.away.name}`', to: 'export const pairKey = (g) => `${g.away.name}|${g.home.name}`', red: ['S17'] },
  // judgeBoard
  { id: 'M06', what: 'the sport of the answer is never compared with the board asked for', from: 'body.sport !== target.sport || ', to: '', red: ['S09'] },
  { id: 'M07', what: 'the date of the answer is never compared with the board asked for', from: ' || body.date !== target.date', to: '', red: ['S09'] },
  { id: 'M08', what: 'the freshness floor is never read', from: 'if (notBeforeMs != null && !(ts != null && ts >= notBeforeMs)) return none(', to: 'if (false) return none(', red: ['S12', 'S13'] },
  { id: 'M09', what: 'an answer exactly at the floor is refused', from: 'ts >= notBeforeMs', to: 'ts > notBeforeMs', red: ['S12'] },
  { id: 'M10', what: 'an answer with no ts passes the floor', from: '!(ts != null && ts >= notBeforeMs)', to: '!(ts == null || ts >= notBeforeMs)', red: ['S13'] },
  { id: 'M11', what: 'a board with no finished game is judged, and passes', from: 'if (!fin.length) return none(', to: 'if (false) return none(', red: ['S06', 'S07', 'S11'] },
  { id: 'M12', what: 'a body with no games array is read as far as its length', from: " || !Array.isArray(body.games)) return none('the answer has no games array')", to: ") return none('the answer has no games array')", red: ['S08'] },
  { id: 'M13', what: 'a finished game must say post, not final (the word read the wrong way round)', from: 'ok: g.state === WORD && (target.label === null || g.periodLabel === target.label)', to: 'ok: g.state === OLD_WORD && (target.label === null || g.periodLabel === target.label)', red: ['S01', 'S02', 'S10', 'S12', 'S13', 'S16', 'S23', 'S39'] },
  { id: 'M14', what: 'the label of a finished game is never compared', from: 'ok: g.state === WORD && (target.label === null || g.periodLabel === target.label)', to: 'ok: g.state === WORD', red: ['S05', 'S39'] },
  { id: 'M15', what: 'a finished game that says post is accepted as well as final', from: 'ok: g.state === WORD && (target.label === null || g.periodLabel === target.label)', to: 'ok: (g.state === WORD || g.state === OLD_WORD) && (target.label === null || g.periodLabel === target.label)', red: ['S02', 'S16', 'S23', 'S39'] },
  { id: 'M16', what: 'a board with a bad game is a pass', from: "const verdict = bad.length ? 'FAIL' : 'PASS'", to: "const verdict = 'PASS'", red: ['S02', 'S03', 'S04', 'S05', 'S16', 'S23', 'S39'] },
  { id: 'M17', what: 'the reason does not name the words that failed', from: ': ${tally(bad.map(wrong))}', to: '', red: ['S02', 'S05', 'S39'] },
  { id: 'M18', what: 'the count of finished games is the count of games', from: 'games: body.games.length, finished: fin.length, rows, ts }', to: 'games: body.games.length, finished: body.games.length, rows, ts }', red: ['S10'] },
  { id: 'M19', what: 'the count of games is the count of finished games', from: 'games: body.games.length, finished: fin.length, rows, ts }', to: 'games: fin.length, finished: fin.length, rows, ts }', red: ['S10'] },
  // tamper, shiftStarts
  { id: 'M20', what: 'tamper edits the body it was given', from: 'const b = JSON.parse(JSON.stringify(body))\n  for (const g of games(b)) if (g && g.state === WORD) g.state = OLD_WORD', to: 'const b = body\n  for (const g of games(b)) if (g && g.state === WORD) g.state = OLD_WORD', red: ['S14'] },
  { id: 'M21', what: 'tamper puts post on every game, not only the finals', from: 'if (g && g.state === WORD) g.state = OLD_WORD', to: 'if (g) g.state = OLD_WORD', red: ['S14'] },
  { id: 'M22', what: 'tamper puts live back, not post', from: 'g.state = OLD_WORD', to: "g.state = 'live'", red: ['S14'] },
  { id: 'M23', what: 'shiftStarts edits the body it was given', from: "const b = JSON.parse(JSON.stringify(body))\n  for (const g of games(b)) if (g && typeof g === 'object') g.start = iso", to: "const b = body\n  for (const g of games(b)) if (g && typeof g === 'object') g.start = iso", red: ['S15'] },
  { id: 'M24', what: 'shiftStarts shifts only the first game', from: "for (const g of games(b)) if (g && typeof g === 'object') g.start = iso", to: "for (const g of games(b).slice(0, 1)) if (g && typeof g === 'object') g.start = iso", red: ['S15'] },
  { id: 'M25', what: 'shiftStarts also resets the period of every game', from: "if (g && typeof g === 'object') g.start = iso", to: "if (g && typeof g === 'object') { g.start = iso; g.periodNum = 0 }", red: ['S15'] },
  // judgePage
  { id: 'M26', what: 'a finished game the page does not hold at all counts as held', from: 'ok: by.get(x.key) === PAGE_WORD }))', to: "ok: by.get(x.key) !== 'in' }))", red: ['S19'] },
  { id: 'M27', what: 'the page verdict is always PASS', from: "return { verdict: bad.length ? 'FAIL' : 'PASS', reason, rows }", to: "return { verdict: 'PASS', reason, rows }", red: ['S19', 'S23'] },
  { id: 'M28', what: 'a finished game the page does not hold is named none, not absent', from: "tally(bad.map((r) => ({ state: r.state == null ? 'absent' : r.state })))", to: "tally(bad.map((r) => ({ state: r.state == null ? 'none' : r.state })))", red: ['S19'] },
  { id: 'M29', what: 'a page that asked for no board is judged', from: 'if (!obs || !(obs.v2Answered > 0)) return none(', to: 'if (!obs) return none(', red: ['S20'] },
  { id: 'M30', what: 'a page that was served no finished game is judged, and passes', from: "if (!expected.length) return none('no finished game was served to the page')", to: "if (false) return none('no finished game was served to the page')", red: ['S20'] },
  { id: 'M87', what: 'a finished game held as post is the one the page gets wrong (the page word read the wrong way round)', from: 'ok: by.get(x.key) === PAGE_WORD }))', to: "ok: by.get(x.key) === 'in' }))", red: ['S18', 'S19', 'S23'] },
  // judgeOwl
  { id: 'M31', what: 'the owl verdict is always PASS', from: "verdict: owl.length >= 1 ? 'PASS' : 'FAIL'", to: "verdict: 'PASS'", red: ['S21', 'S23'] },
  { id: 'M32', what: 'a night_owl POST for another sport counts', from: ' && p.sport === OWL_SPORT)', to: ')', red: ['S21', 'S38'] },
  { id: 'M33', what: 'a POST of another brief type counts', from: "p.brief_type === 'night_owl' && ", to: '', red: ['S21', 'S38'] },
  { id: 'M34', what: 'an owl run for a page that asked for no board is judged', from: "if (!obs || !(obs.v2Answered > 0)) return { verdict: 'NOT JUDGED'", to: "if (!obs) return { verdict: 'NOT JUDGED'", red: ['S22'] },
  { id: 'M35', what: 'the owl run names no ids', from: 'ids: owl.map((p) => p.id)', to: 'ids: []', red: ['S38'] },
  { id: 'M36', what: 'the owl run counts every POST', from: 'owlPosts: owl.length,', to: 'owlPosts: (obs.posts || []).length,', red: ['S38'] },
  // layersOf, judgeRun
  { id: 'M37', what: 'a clean layer that was not judged is not checked first', from: "if (Object.values(c).includes('NOT JUDGED')) return", to: 'if (false) return', red: ['S27', 'S28'] },
  { id: 'M38', what: 'a clean layer that failed is not checked', from: "if (Object.values(c).includes('FAIL')) return", to: 'if (false) return', red: ['S24'] },
  { id: 'M39', what: 'the tampered boards need not fail', from: "const tamperedBoardsFail = tampered.R.length > 0 && tampered.R.every((b) => b.verdict === 'FAIL')", to: 'const tamperedBoardsFail = true', red: ['S25', 'S26', 'S35'] },
  { id: 'M40', what: 'one failing tampered board is enough', from: "tampered.R.every((b) => b.verdict === 'FAIL')", to: "tampered.R.some((b) => b.verdict === 'FAIL')", red: ['S26'] },
  { id: 'M41', what: 'a tampered run with no board at all counts as failing everywhere', from: 'tampered.R.length > 0 && ', to: '', red: ['S35'] },
  { id: 'M42', what: 'a tampered board that was not judged counts as failing', from: "tampered.R.every((b) => b.verdict === 'FAIL')", to: "tampered.R.every((b) => b.verdict !== 'PASS')", red: ['S26'] },
  { id: 'M43', what: 'a tampered page layer that was not judged counts as failing', from: "t.P === 'FAIL'", to: "t.P !== 'PASS'", red: ['S27'] },
  { id: 'M44', what: 'a tampered owl layer that was not judged counts as failing', from: "t.O === 'FAIL'", to: "t.O !== 'PASS'", red: ['S27'] },
  { id: 'M45', what: 'the page layer is read from the owl verdict', from: 'P: run.P.verdict, O: run.O.verdict', to: 'P: run.O.verdict, O: run.O.verdict', red: ['S24', 'S25', 'S27'] },
  { id: 'M46', what: 'a layer with a failed board and an unjudged one is FAIL, not NOT JUDGED', from: "vs.some((v) => v === 'NOT JUDGED') ? 'NOT JUDGED' : vs.some((v) => v === 'FAIL') ? 'FAIL' :", to: "vs.some((v) => v === 'FAIL') ? 'FAIL' : vs.some((v) => v === 'NOT JUDGED') ? 'NOT JUDGED' :", red: ['S36'] },
  { id: 'M47', what: 'a layer with no board is a pass', from: "vs.length ? 'PASS' : 'NOT JUDGED'", to: "'PASS'", red: ['S28', 'S36'] },
  { id: 'M48', what: 'a layer is NOT JUDGED only when every board in it was not', from: "vs.some((v) => v === 'NOT JUDGED') ? 'NOT JUDGED' :", to: "vs.length && vs.every((v) => v === 'NOT JUDGED') ? 'NOT JUDGED' :", red: ['S36'] },
  // metaOf and the counts the coverage line prints
  { id: 'M49', what: 'the page games held are the page games not held', from: 'Ppost: cleanRun.P.rows.filter((r) => r.ok).length', to: 'Ppost: cleanRun.P.rows.filter((r) => !r.ok).length', red: ['S33'] },
  { id: 'M50', what: 'the tampered page failures are the tampered page games that held', from: 'Pbad: tamperedRun.P.rows.filter((r) => !r.ok).length', to: 'Pbad: tamperedRun.P.rows.filter((r) => r.ok).length', red: ['S33'] },
  { id: 'M51', what: 'every tampered board is counted as failing', from: "boardsFail: tamperedRun.R.filter((b) => b.verdict === 'FAIL').length", to: 'boardsFail: tamperedRun.R.length', red: ['S33'] },
  { id: 'M52', what: 'the owl POSTs of the clean run are read from the tampered run', from: 'owlPosts: cleanRun.O.owlPosts },', to: 'owlPosts: tamperedRun.O.owlPosts },', red: ['S33'] },
  { id: 'M53', what: 'every board is counted as judged', from: '${judged.length} of ${boards.length} boards judged', to: '${boards.length} of ${boards.length} boards judged', red: ['S33'] },
  { id: 'M54', what: 'the boards named as judged are every board', from: "(${judged.map((b) => `${b.sport} ${b.date}`).join(', ') || 'none'})", to: "(${boards.map((b) => `${b.sport} ${b.date}`).join(', ') || 'none'})", red: ['S33'] },
  { id: 'M55', what: 'the finished games read are the games on the boards', from: 'const fin = judged.reduce((a, b) => a + b.finished, 0)', to: 'const fin = judged.reduce((a, b) => a + b.games, 0)', red: ['S33'] },
  { id: 'M56', what: 'every game of a board is counted as saying final', from: 'b.rows.filter((r) => r.state === WORD).length', to: 'b.rows.length', red: ['S33'] },
  { id: 'M57', what: 'the page games served are the page games held', from: 'const pageRows = m.clean.Prows', to: 'const pageRows = m.clean.Ppost', red: ['S33'] },
  { id: 'M58', what: 'the page games held are the page games served', from: '${m.clean.Ppost} held as "${PAGE_WORD}"', to: '${m.clean.Prows} held as "${PAGE_WORD}"', red: ['S33'] },
  { id: 'M59', what: 'the owl POSTs the line prints are the tampered run\'s', from: 'night owl, ${m.clean.owlPosts} POST(s)', to: 'night owl, ${m.tampered.owlPosts} POST(s)', red: ['S33'] },
  { id: 'M60', what: 'the line prints every tampered board as failing', from: '${m.tampered.boardsFail} of ${m.tampered.boards} boards', to: '${m.tampered.boards} of ${m.tampered.boards} boards', red: ['S33'] },
  // what the coverage line says was not reached
  { id: 'M61', what: 'the coverage line no longer says cbb is not a page sport', from: 'NOT reached: cbb is not a page sport (relay words only), ', to: 'NOT reached: ', red: ['S29'] },
  { id: 'M62', what: 'the coverage line no longer says the two secondaries have no live route', from: 'the MLB statsapi and WNBA KV secondaries have no live route (field-relay-nba scripts/check-v2-games-final-word.mjs holds them on synthetic fixtures), ', to: '', red: ['S29'] },
  { id: 'M63', what: 'the coverage line no longer says every board is a past date', from: 'every board is a past date so no game in play was judged, ', to: '', red: ['S29'] },
  { id: 'M64', what: 'the coverage line no longer names the client', from: 'the page is the bundle of the checked-out client (${m.client}) and not the deployed bytes, ', to: '', red: ['S29'] },
  { id: 'M65', what: 'the coverage line says no floor was given even when one was', from: FLOOR, to: FLOOR.replace('${m.floor ?', '${false ?'), red: ['S30'] },
  { id: 'M66', what: 'the coverage line says answers were refused when no floor was given', from: FLOOR, to: FLOOR.replace('${m.floor ?', '${true ?'), red: ['S29'] },
  // the log
  { id: 'M67', what: 'the log does not end with the coverage line', from: 'L.push(coverageLine(m))', to: 'L.unshift(coverageLine(m))', red: ['S29'] },
  { id: 'M68', what: 'the log has no verdict line', from: line('verdict: ${res.verdict.verdict}'), to: OUT, red: ['S34'] },
  { id: 'M69', what: 'the log does not name the client', from: 'client: ${m.client}   window:', to: 'window:', red: ['S34'] },
  { id: 'M70', what: 'the log has no ts, bytes or sha256 line for a board', from: line('${f.bytes} bytes sha256'), to: OUT, red: ['S34'] },
  { id: 'M71', what: 'the ts line gives no bytes or sha256', from: "${f.bytes == null ? '' : `${f.bytes} bytes sha256 ${f.sha256}`}", to: '', red: ['S34'] },
  { id: 'M72', what: 'the log has no ids line for a board', from: line('ids ${b.rows.map((r) => r.id)'), to: OUT, red: ['S34'] },
  { id: 'M73', what: 'the log names no game that is not ok', from: 'for (const r of b.rows.filter((x) => !x.ok)) L.push(', to: 'for (const r of []) L.push(', red: ['S34'] },
  { id: 'M74', what: 'the log does not say which boards were served to the page, or what it asked for', from: line('${res.cleanRun.obsP.served.join'), to: OUT, red: ['S34'] },
  { id: 'M75', what: 'the log does not say which boards were served to the owl run, or what it asked for', from: line('${res.cleanRun.obsO.served.join'), to: OUT, red: ['S34'] },
  { id: 'M76', what: 'the log prints no line per sport the page polls', from: 'for (const s of m.pageSports) {', to: 'for (const s of []) {', red: ['S34'] },
  { id: 'M77', what: 'a sport with no game served is printed with nothing after its count', from: ": 'none served'}", to: ": ''}", red: ['S34'] },
  { id: 'M78', what: 'the owl line names no ids', from: "${res.cleanRun.O.ids.length ? `  ids ${res.cleanRun.O.ids.join(' ')}` : ''}", to: '', red: ['S34'] },
  { id: 'M79', what: 'the log prints no tampered board', from: 'for (const b of res.tamperedRun.R) L.push(', to: 'for (const b of []) L.push(', red: ['S34'] },
  { id: 'M80', what: 'the log prints no tampered page line', from: line('page  ${res.tamperedRun.P.reason}'), to: OUT, red: ['S34'] },
  { id: 'M81', what: 'the log prints no tampered owl line', from: line('owl   ${res.tamperedRun.O.reason}'), to: OUT, red: ['S34'] },
  { id: 'M82', what: 'a board line does not give its reason', from: 'finished ${String(b.finished).padStart(3)}  ${b.reason}', to: 'finished ${String(b.finished).padStart(3)}', red: ['S34'] },
  { id: 'M83', what: 'a game the page does not hold is printed as none, not absent', from: "tally(rs.map((r) => ({ state: r.state == null ? 'absent' : r.state })))", to: "tally(rs.map((r) => ({ state: r.state == null ? 'none' : r.state })))", red: ['S34'] },
  // the targets and the sports the page polls
  { id: 'M84', what: 'the nfl board is a control, not a moved board', from: "{ sport: 'nfl', date: '2026-12-13', role: 'moved', label: LABEL },", to: "{ sport: 'nfl', date: '2026-12-13', role: 'control', label: LABEL },", red: ['S31'] },
  { id: 'M85', what: 'the nba board is for a date that has not been played', from: "{ sport: 'nba', date: '2026-12-13', role: 'control', label: LABEL },", to: "{ sport: 'nba', date: '2026-12-15', role: 'control', label: LABEL },", red: ['S32'] },
  { id: 'M86', what: 'cbb is listed as a sport the page polls', from: "export const PAGE_SPORTS = ['nba', 'nhl', 'mlb', 'wnba', 'afl', 'nfl', 'cfb']", to: "export const PAGE_SPORTS = ['nba', 'nhl', 'mlb', 'wnba', 'afl', 'nfl', 'cfb', 'cbb']", red: ['S33', 'S37'] },
  // the label rule, per board (P7)
  { id: 'M88', what: 'a board declared label-free is judged against its label, which is null', from: '(target.label === null || g.periodLabel === target.label)', to: '(g.periodLabel === target.label)', red: ['S39'] },
  { id: 'M89', what: 'a target that declares no label rule is judged anyway', from: "if (target.label !== null && typeof target.label !== 'string') return none(", to: 'if (false) return none(', red: ['S40'] },
  { id: 'M90', what: 'a label-free target is refused as having no label rule', from: "target.label !== null && typeof target.label !== 'string'", to: "typeof target.label !== 'string'", red: ['S39'] },
  { id: 'M91', what: 'the nhl board is judged against the label F', from: "{ sport: 'nhl', date: '2026-12-13', role: 'control', label: null },", to: "{ sport: 'nhl', date: '2026-12-13', role: 'control', label: LABEL },", red: ['S41'] },
  { id: 'M92', what: 'the cfb board is judged on the word alone', from: "{ sport: 'cfb', date: '2026-12-12', role: 'moved', label: LABEL },", to: "{ sport: 'cfb', date: '2026-12-12', role: 'moved', label: null },", red: ['S41'] },
  { id: 'M93', what: 'the coverage line says the label was judged on every judged board', from: 'const labelled = judged.filter((b) => b.label != null).length', to: 'const labelled = judged.length', red: ['S33'] },
  { id: 'M94', what: 'a final with the wrong label is tallied as a final, without its label', from: 'state: r.state === WORD ? `${WORD} labelled ${JSON.stringify(r.label)}` : r.state', to: 'state: r.state', red: ['S05', 'S39'] },
  { id: 'M95', what: 'the coverage line names the boards judged on the label as the ones judged on the word alone', from: 'const wordOnly = judged.filter((b) => b.label == null)', to: 'const wordOnly = judged.filter((b) => b.label != null)', red: ['S33'] },
  { id: 'M96', what: 'a board result carries no label', from: ', label: target.label === undefined ? null : target.label }', to: ' }', red: ['S01', 'S39'] },
  { id: 'M97', what: 'the reason of a label-free board does not say its label was not judged', from: ' (its label is not judged)', to: '', red: ['S39'] },
  { id: 'M98', what: 'the label every labelled board is judged against is G', from: "export const LABEL = 'F'", to: "export const LABEL = 'G'", red: ['S33', 'S41'] },
  { id: 'M99', what: 'a board result says it was judged on the word alone, whatever its rule', from: 'label: target.label === undefined ? null : target.label', to: 'label: null', red: ['S01'] },
  { id: 'M100', what: 'the coverage line counts the boards judged on the word alone as the ones judged on the label', from: 'const labelled = judged.filter((b) => b.label != null).length', to: 'const labelled = judged.filter((b) => b.label == null).length', red: ['S33'] },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(\S+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\{ id: '(S\d+)'/gm)].map((m) => m[1])
const known = new Set(caseIds)
if (known.size !== caseIds.length) abort('duplicate case ids in the probe')

for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILE}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')

// THE TEMPORARY DIRECTORY IS THE REAL PATH, and it is removed on every way out (see scripts/mutate-nba-client-path-probe.mjs for the measured reason: a symlinked $TMPDIR makes isMain() false in the copy, its
// self-test is skipped, and a control that ran nothing is taken for one that passed).
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'v2fw-')))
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
console.log(`control: ${controlOut.match(TALLY)[0]}  (${caseIds.length} cases)`)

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
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed); ${asDeclared} turned exactly their declared red set; ${new Set(M.flatMap((m) => m.red)).size} of ${known.size} cases are the declared red case of at least one mutant; mutated: the judges, the counts and the log; not mutated: the Playwright driver (runPage) and the run driver (live), whose negative control is the tampered copy the workflow runs every time`)
process.exit(asDeclared === M.length ? 0 : 1)
