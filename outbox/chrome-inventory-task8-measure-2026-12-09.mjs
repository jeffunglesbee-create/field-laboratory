#!/usr/bin/env node
// Task 8.0 EVIDENCE (jubilant-bassoon docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md): what the OLD comment state machine in smoke.js does to the REAL page, and on which
// designed pages it reads wrong. LAB-FIRST-A: the measurement lives here; the client keeps the CC-CMD, the helper and smoke block A765.
//
// Premises, each with the one command that tried to refute it (Rule 100):
//   P1  "the old machine leaves a page whose JavaScript parses."   Refuted by this script's row P: parse the script bodies of (the page, the page after the old machine, the page after the reader).
//   P2  "the designed pages of A765 separate the old reading from the new."   Refuted (or not) by the matrix below: the old machine's verdict on each of the seven pages, and the reader's.
//   Both the machine and the page are read from the client's GIT HISTORY at PRE (the commit before the migration), not from a working tree, so the numbers do not move with later edits.
//   The designed pages and their keep/gone/error expectations are read from the client's smoke.js (the const pcCases literal), so this script and A765 cannot disagree about a page.
//
//   node outbox/chrome-inventory-task8-measure-2026-12-09.mjs [--client DIR] [--pre SHA]      Exit 0 only if every expectation below held; the last line says how many pages and rows were checked (Rule 91).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const CLIENT = path.resolve(opt('--client', '/home/user/jubilant-bassoon'));
const PRE = opt('--pre', '45aaed6');
const show = (p) => execFileSync('git', ['-C', CLIENT, 'show', `${PRE}:${p}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
const { stripPageComments } = await import(pathToFileURL(path.join(CLIENT, 'scripts/check-chrome-inventory.mjs')).href);

// the old machine: the 22-line body of `const blank = src => {` in smoke.js at PRE (the second copy; the first is identical, line for line)
const oldSmoke = show('smoke.js').split('\n');
const s0 = oldSmoke.findIndex((l, i) => i > 8500 && l.startsWith('  const blank = src => {'));
if (s0 < 0) { console.error(`ABORT: the machine is not in ${PRE}:smoke.js`); process.exit(3); }
let s1 = s0; while (!/^  \};$/.test(oldSmoke[s1])) s1++;
const oldBlank = new Function('return ' + oldSmoke.slice(s0, s1 + 1).join('\n').replace('const blank = ', '').replace(/\};$/, '}') + ';')();

const out = [];
const say = (s) => { out.push(s); console.log(s); };
let checks = 0, held = 0;
const expect = (label, cond, detail) => { checks++; if (cond) held++; say(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? '  (' + detail + ')' : ''}`); };

// ── P: the real page, three ways, read as smoke.js's own 'JavaScript syntax valid' reads it (all <script> bodies joined, import/export lines dropped, `new Function`) ──────────────
const page = show('index.html');
const parses = (text) => {
  const js = (text.match(/<script[^>]*>([\s\S]*?)<\/script>/g) || []).map((s) => s.replace(/<\/?script[^>]*>/g, '')).join('\n');
  try { new Function(js.split('\n').filter((l) => !/^(?:import|export)\b/.test(l)).join('\n')); return 'parses'; } catch (e) { return String(e.message).split('\n')[0]; }
};
const viaOld = oldBlank(page), viaReader = stripPageComments(page);
say(`P  the real page at ${PRE}: ${page.length} characters; after the old machine ${viaOld.length}; after the reader ${viaReader.length}`);
const pOrig = parses(page), pOld = parses(viaOld), pRead = parses(viaReader);
expect('P1  the page as committed: its JavaScript parses', pOrig === 'parses', pOrig);
expect('P2  after the reader: what is left parses (removing only comments from a program that parses)', pRead === 'parses', pRead);
expect('P3  after the OLD machine: what is left does NOT parse (it removed code, not only comments)', pOld !== 'parses', pOld);

// ── F: the seven designed pages of A765, old verdict against the reader's ───────────────────────────────────────────────────────────────────────────────────────────────────────
const src = fs.readFileSync(path.join(CLIENT, 'smoke.js'), 'utf8');
const a = src.indexOf('const pcCases = ['), b = src.indexOf('\n];\n', a);
if (a < 0 || b < 0) { console.error('ABORT: const pcCases is not in smoke.js'); process.exit(3); }
const cases = new Function('return ' + src.slice(a + 'const pcCases = '.length, b + 2) + ';')();
const judge = (c, r) => (c.error ? !!r.error && c.error.every((s) => r.error.includes(s)) : !r.error && c.keep.every((s) => r.text.includes(s)) && c.gone.every((s) => !r.text.includes(s)));
const reader = (p) => { try { return { text: stripPageComments(p) }; } catch (e) { return { error: `${e.name}: ${e.message}` }; } };
const old = (p) => ({ text: oldBlank(p) });
const OLD_WRONG = new Set(['N1', 'N2', 'N4', 'N7']);      // declared before the run: the pages the old reading could not get right (N7: it has no way to fail)
say('F  designed page      old machine  reader');
for (const c of cases) {
  const o = judge(c, old(c.page)), n = judge(c, reader(c.page));
  say(`   ${c.id}  ${c.label.slice(0, 74).padEnd(74)}  ${o ? 'right' : 'WRONG'}  ${n ? 'right' : 'WRONG'}`);
  expect(`F${c.id.slice(1)}  ${c.id}: the reader is right`, n);
  expect(`F${c.id.slice(1)}b ${c.id}: the old machine is ${OLD_WRONG.has(c.id) ? 'WRONG (the page discriminates)' : 'right (a control)'}`, OLD_WRONG.has(c.id) ? !o : o);
}
say(`coverage: ${cases.length} of ${cases.length} designed pages read both ways; the real page read three ways (page, old machine, reader); ${held} of ${checks} expectations held`);
say(held === checks ? `PASS  Task 8.0 evidence: the old machine corrupts the real page and misreads ${OLD_WRONG.size} of ${cases.length} designed pages; the reader gets all ${cases.length} right` : 'FAIL  an expectation did not hold');
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'chrome-inventory-task8-measure-2026-12-09.txt'), out.join('\n') + '\n');
process.exit(held === checks ? 0 : 1);
