// Rule 90 for outbox/nba-espn-box-probe-2026-12-08.mjs's judge: each mutant of a COPY must turn exactly its declared self-test cases red.
// The sets below were declared from each mutation's mechanism BEFORE the first run (the probe's own case list, C01 to C28, is the other half).
// ABORTS unless the control self-test is green and each anchor occurs once and changes the text. Prints its coverage.
//
//   node outbox/nba-espn-box-probe-mutation-2026-12-08.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';

const FILE = 'outbox/nba-espn-box-probe-2026-12-08.mjs';
const SRC = fs.readFileSync(FILE, 'utf8');

const M = [
  { id: 'M1', what: 'a row whose id differs from its espnEventId still counts as an id', from: "const idOk = hasEid && row.id === 'espn:' + eid;", to: 'const idOk = hasEid;', red: ['C03', 'C28'] },
  { id: 'M2', what: 'a numeric espnEventId is accepted as an id', from: "const hasEid = typeof eid === 'string' && /^\\d+$/.test(eid);", to: 'const hasEid = /^\\d+$/.test(eid);', red: ['C04'] },
  { id: 'M3', what: 'per-player points are read from the minutes column', from: 't.ptsSum += toInt(a.stats[iPTS]) || 0;', to: 't.ptsSum += toInt(a.stats[iMIN]) || 0;', red: ['C01', 'C11', 'C19', 'C20', 'C23'] },
  { id: 'M4', what: 'every athlete counts as a starter', from: 'if (a.starter === true) t.starters += 1;', to: 't.starters += 1;', red: ['C01', 'C11', 'C20'] },
  { id: 'M5', what: 'a player who did not play falls through to the stats check', from: 'if (a.didNotPlay === true) { t.dnp += 1; continue; }', to: 'if (a.didNotPlay === true) { t.dnp += 1; }', red: ['C01', 'C07', 'C11'] },
  { id: 'M6', what: 'the replay reads the entering player from the leaving slot', from: 'const enter = String(ps[0].athlete && ps[0].athlete.id);', to: 'const enter = String(ps[1].athlete && ps[1].athlete.id);', red: ['C13', 'C20', 'C23'] },
  { id: 'M7', what: 'the replay applies every substitution to the first team', from: 'const t = out.teams[String(p.team && p.team.id)];', to: 'const t = out.teams[Object.keys(out.teams)[0]];', red: ['C13', 'C20', 'C23'] },
  { id: 'M8', what: 'the active count is read from the starter flag', from: 'if (a.active === true) t.active += 1;', to: 'if (a.starter === true) t.active += 1;', red: ['C09', 'C24', 'C28'] },
  { id: 'M9', what: 'overtime periods are counted one short', from: '(Array.isArray(c.linescores) ? c.linescores.length : 0) - 4);', to: '(Array.isArray(c.linescores) ? c.linescores.length : 0) - 5);', red: ['C11', 'C12', 'C28'] },
  { id: 'M10', what: 'the away-first test always passes', from: 'rec.awayFirst = !!away && String(bp[0] && bp[0].team && bp[0].team.id) === String(away.id);', to: 'rec.awayFirst = true;', red: ['C16', 'C28'] },
  { id: 'M11', what: 'a changed names array is never flagged', from: "if (t.namesKey !== EXPECT_NAMES) rec.flags.push('names');", to: "if (false) rec.flags.push('names');", red: ['C10', 'C28'] },
  { id: 'M12', what: 'a premise holds with up to 40 percent exceptions', from: 'held: pool.length > 0 && bad.length === 0', to: 'held: pool.length > 0 && bad.length <= pool.length * 0.4', red: ['C19'] },
  { id: 'M13', what: 'a premise with an empty pool holds', from: 'held: pool.length > 0 && bad.length === 0', to: 'held: bad.length === 0', red: ['C22'] },
  { id: 'M14', what: 'live counts count every team-reading as five active', from: 'if (t.active === 5) c.active5 += 1;', to: 'c.active5 += 1;', red: ['C24'] },
  { id: 'M15', what: 'live counts count every team-reading as fresh points', from: 'if (t.ptsSum === t.headerScore) c.ptsFresh += 1;', to: 'c.ptsFresh += 1;', red: ['C24'] },
  { id: 'M16', what: 'live counts count every team-reading as a matching replay', from: 'if (rt && rt.match) c.replayMatch += 1;', to: 'c.replayMatch += 1;', red: ['C24'] },
  { id: 'M17', what: 'live counts count a final as a game in play', from: "if (r.inv.state === 'in') c.inPlay += 1;", to: 'c.inPlay += 1;', red: ['C25'] },
  { id: 'M18', what: 'P11 accepts a crew of any size', from: 'r.inv.officials.length >= 3', to: 'r.inv.officials.length >= 0', red: ['C26', 'C28'] },
  { id: 'M19', what: 'fewer than five active in a final is not flagged', from: "if (t.active !== 5) rec.flags.push('active');", to: "if (t.active > 5) rec.flags.push('active');", red: ['C09', 'C28'] },
  { id: 'M20', what: 'quarter scores that miss the header score are never flagged', from: "if (t.lsSum !== t.headerScore) rec.flags.push('linescores-sum');", to: "if (false) rec.flags.push('linescores-sum');", red: ['C27', 'C28'] },
  { id: 'M21', what: 'P7 ignores order violations', from: '!!r.rep && r.rep.orderViolations === 0 && r.rep.unknownTeam === 0 && r.rep.badShape === 0', to: '!!r.rep && r.rep.unknownTeam === 0 && r.rep.badShape === 0', red: ['C28'] },
  { id: 'M22', what: 'P8 always holds', from: "(r) => !!r.rep && r.rep.match, 'final games read'", to: "(r) => true, 'final games read'", red: ['C28'] },
  { id: 'M23', what: 'P5 reads the wrong flag', from: "clean('starters')", to: "clean('startersX')", red: ['C28'] },
  { id: 'M24', what: 'P1 accepts an id that does not match its espnEventId', from: "(r) => judgeRow(r).idOk, 'rows'", to: "(r) => judgeRow(r).hasEid, 'rows'", red: ['C28'] },
  { id: 'M25', what: 'P2 accepts a 200 that does not read as a box score', from: 'r.status === 200 && !!r.inv && r.inv.read', to: 'r.status === 200 && !!r.inv', red: ['C28'] },
  { id: 'M26', what: 'P2 accepts any status with a readable body', from: 'r.status === 200 && !!r.inv && r.inv.read', to: '!!r.inv && r.inv.read', red: ['C21'] },
];

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(C\d+) /gm)].map((m) => m[1]);
const run = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' });

const control = run(FILE);
const controlRed = idsIn((control.stdout || '') + (control.stderr || ''));
if (control.status !== 0 || controlRed.length) { console.error(`ABORT: the control self-test is not green (exit ${control.status}, red [${controlRed}])`); process.exit(3); }
console.log(`control: ${(control.stdout.match(/self-test: (.*)/) || [])[1]}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nbabox-'));
let applied = 0, asDeclared = 0;
for (const m of M) {
  const n = SRC.split(m.from).length - 1;
  if (n !== 1) { console.error(`ABORT ${m.id}: anchor occurs ${n} times`); process.exit(3); }
  const text = SRC.replace(m.from, () => m.to);
  if (text === SRC) { console.error(`ABORT ${m.id}: nothing changed`); process.exit(3); }
  applied += 1;
  const f = path.join(dir, `${m.id}.mjs`);
  fs.writeFileSync(f, text);
  const r = run(f);
  const red = idsIn((r.stdout || '') + (r.stderr || ''));
  const ok = JSON.stringify(red) === JSON.stringify(m.red) && r.status !== 0;
  if (ok) asDeclared += 1;
  console.log(`${m.id} ${ok ? 'AS-DECLARED' : 'MISMATCH   '} ${m.what}: declared red [${m.red}], observed red [${red}], exit ${r.status}`);
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(`coverage: ${asDeclared} of ${M.length} mutants as declared (${M.length - applied} not applied); ${M.length} mutants of one file, the control self-test green first`);
process.exit(asDeclared === M.length ? 0 : 1);
