#!/usr/bin/env node
// RULE 90 HARNESS for jubilant-bassoon smoke A765 and for the reader behind FA-3/FA-4/FA-7/FA-8 and PD-1/PD-2/PD-3 (the page without its comments).
// Spec: jubilant-bassoon docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md, Task 8. LAB-FIRST-A: the proof lives here, the client keeps the CC-CMD, the helper and the smoke block.
//
// "An assertion is not trusted until it has failed on purpose." Each row below changes ONE thing in a COPY of the client's smoke.js (the file the gate runs) and runs the copy as
// `node smoke.js index.html` in a directory whose every other entry is a symlink to the client's own tree (smoke.js writes nothing; it reads `scripts/`, `docs/`, `field_utils.js` and the
// page through its own __dirname and the working directory, and both resolve through the links). A row is AS DECLARED only if the set of smoke labels that turn red is EXACTLY the declared
// set: an extra red is as much a mismatch as a missing one. A label is identified by the text before its first " — " (A765/N1, FA-3, PD-2, and A765 for the coverage row).
//
// THE RED SETS BELOW WERE WRITTEN BEFORE THE FIRST RUN, from the mechanism, and the first run's output is kept beside the final one if the two differ.
// FIRST RUN (2026-12-09 00:16Z, harness sha256[0:16] 9ba3afe878813424; kept beside this file as smoke-page-comments-mutation-first-run-2026-12-09.{txt,json}): 9 of 11 rows as declared. Two were not, and
// both were errors in the ROWS, not in the checks. The red sets of every other row are as written before that run.
//   R2 changed two things. It pasted the old machine's text into smoke.js, inside the runner's template literal, so A765/W (which reads smoke.js's text for an assignment of one of the machine's three
//   states) went red as well as the five labels declared. Its mutation now keeps the machine in a file beside smoke.js (old-machine.mjs, written into the row's own directory) and changes the reader's
//   import and call in smoke.js; the declared set is unchanged.
//   R9 was declared red on a premise that had never been run: that `import` in a `-e` program fails when the child is not told it is a module. On Node 22.23.5 it does not, because Node detects module
//   syntax in --eval; so on this Node the row is an EQUIVALENT mutant and is declared as one. What the flag is for is a Node that does not detect, and the same mutation is run with detection switched
//   off (R11, NODE_OPTIONS=--no-experimental-detect-module), beside a control (R0b) showing the code as committed runs under that setting. deploy-gate.yml pins no Node, so that is the case that matters.
// SECOND RUN (2026-12-09 00:18Z, harness sha256[0:16] cab83ecea194412c, smoke.js sha256[0:16] 483d781427dfc1a8; kept beside this file as smoke-page-comments-mutation-second-run-2026-12-09.{txt,json}): 13 of 13 rows as declared.
// THEN THE CLIENT'S PRE-PUSH HOOK REFUSED THE COMMIT (the Rule 99 absence-collapse ratchet: "|| []" 15 > baseline 13). The coverage row of A765 read `(pcRun.results || []).length`: two new sites. The fix is in smoke.js, not in the
// baseline and not around the hook: pageCommentsRun now checks, at the one place the child's output comes back, that `results` is an array, and returns the typed { results: [], error } when it is not; everything downstream reads
// `.results` directly. That is a new branch nothing had exercised, so it gets its own rows before it is trusted (Rule 90): R12 makes the child answer in the wrong shape (declared: the reader-down set, typed, the smoke completes);
// R13 does the same with the new check removed (declared: the smoke does NOT complete; a TypeError at the first read of `.results`, which is what the check exists to turn into a typed error).
// THE HARNESS WAS WEAKER THAN IT LOOKED, and is fixed in the same edit: a row declared red [] (R7, R9) counted as "as declared" even if smoke.js had crashed, because only the control rows were required to reach a results line.
// Every row must now reach `── Results: N passed, M failed` with M equal to the number of failed lines printed and the exit code 0 exactly when M is 0 (all 13 recorded rows satisfied this: checked against the second run's json
// before the rule was written), except a row that declares a crash (R13): it must NOT reach the results line, must exit non-zero, and must print the declared error name on stderr.
// The mechanism, in six lines:
//   The reader is stripPageComments (scripts/check-chrome-inventory.mjs) run in a child Node process by pageCommentsRun. A765/N1..N7 and A765/R call it directly on designed pages and on the real page.
//   FA-3, FA-4, FA-7, FA-8 (the FA Cup block) and PD-1, PD-2, PD-3 (the past-date block) read its output as `code`. FA-7 reads it through sliceDecl(code, ...), which the old comment in the file did not say.
//   N1, N2, N4 are the three designed pages the OLD state machine read wrongly (measured 2026-12-09: scratch run of the old function text on the same pages); N3, N5, N6 are controls it read right.
//   N7 is the only page the reader must fail on, so it is the only page a reader that swallows its error can be told from one that does not.
//   R is the real page: no error, every <script> element kept, text changed, and what is left parses. The old machine's output did not parse (the 2.4 MB module script: "Invalid or unexpected token").
//   W reads smoke.js's own text: two consumers call the helper, and no assignment of one of the old machine's three states remains.
//
// THE ANCHORS ARE ASSERTED: a mutation whose anchor is not found exactly once in smoke.js, that changes nothing, or whose result no longer parses (`node --check`), ABORTS the run (exit 3).
// "NOT CAUGHT" with no mutation applied would be worse than no test (Rule 90, corollary). The control row R0 (smoke.js as committed) must be green or nothing below means anything.
// The old machine used by R2 is not typed here from memory: it is read from the client's git history at PRE (the commit before the migration) and its text hash is checked against SHA_OLD.
//
//   node outbox/smoke-page-comments-mutation-2026-12-09.mjs [--client DIR] [--tmp DIR] [--out PREFIX] [--only R0,R1] [--anchors-only] [--jobs N]
//   Coverage is printed in the last lines (Rule 91): rows run of rows declared, anchors found once and applied of anchors needed. Exit 0 only if every row ran and behaved as declared.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const CLIENT = path.resolve(opt('--client', '/home/user/jubilant-bassoon'));
const TMP_ROOT = path.resolve(opt('--tmp', path.join(os.tmpdir(), 'smoke-page-comments-mutants')));
const OUT = opt('--out', '');
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const JOBS = Math.max(1, Number(opt('--jobs', '3')));
const ANCHORS_ONLY = args.includes('--anchors-only');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const SMOKE_PATH = path.join(CLIENT, 'smoke.js');
const smoke = fs.readFileSync(SMOKE_PATH, 'utf8');
const harnessSha = sha(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'));
const git = (...a) => { try { return execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim(); } catch (e) { return `unreadable (${String(e.message).split('\n')[0]})`; } };

// ── the old machine, from the client's history (R2 puts it back as the reader) ─────────────────────────────────────────────────────
const PRE = '45aaed6';                                      // the client commit before the migration: smoke.js there holds both copies of the machine
const SHA_OLD = '2459a0b04765f20c';                            // sha256[0:16] of the old function EXPRESSION below, recorded from the first run's printout (the script prints it and aborts if it differs)
const oldSmoke = execFileSync('git', ['-C', CLIENT, 'show', `${PRE}:smoke.js`], { encoding: 'utf8', maxBuffer: 1 << 28 });
const oldLines = oldSmoke.split('\n');
const oldStart = oldLines.findIndex((l, i) => i > 8500 && l.startsWith('  const blank = src => {'));
if (oldStart < 0) { console.error(`ABORT: the old machine is not in ${PRE}:smoke.js`); process.exit(3); }
let oldEnd = oldStart; while (!/^  \};$/.test(oldLines[oldEnd])) oldEnd++;
const OLD_EXPR = oldLines.slice(oldStart, oldEnd + 1).join('\n').replace(/^  const blank = /, '').replace(/;$/, '');
if (OLD_EXPR.split('\n').length !== 23) { console.error(`ABORT: the old machine is ${OLD_EXPR.split('\n').length} lines, expected 23 (first line + 22)`); process.exit(3); }
const OLD_SHA = sha(OLD_EXPR);
if (SHA_OLD !== '__SHA_OLD__' && SHA_OLD !== OLD_SHA) { console.error(`ABORT: the old machine's hash is ${OLD_SHA}, recorded ${SHA_OLD}`); process.exit(3); }
const escTpl = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');   // to sit inside the runner's template literal

// ── the anchors, as smoke.js has them (every one must occur exactly once) ───────────────────────────────────────────────────────────
const A = {
  TEXT: 'return { text: stripPageComments(p) };',
  IMPORT2: "import fs from 'node:fs';\nconst pages = JSON.parse(",
  CATCH: "catch (e) { return { error: (e && e.name ? e.name + ': ' : '') + String((e && e.message) || e) }; }",
  MODPATH: "scripts/check-chrome-inventory.mjs'))",
  FA: "  const code = pageWithoutComments(html).text || '';\n  const bundlesText = ",
  PD: "  const code = pageWithoutComments(html).text || '';\n  const pastDecls = ",
  FLAG: "'--input-type=module', ",
  BUF: 'maxBuffer: 1 << 28, ',
  FN: 'function pageWithoutComments(src) {',
  WRITE: 'process.stdout.write(JSON.stringify({ results }));',
  GUARD: "    if (!Array.isArray(r.results)) return { results: [], error: 'the comment reader printed no results array' };\n",
};
const e = (find, repl) => ({ find, repl });
const NODETECT = { NODE_OPTIONS: '--no-experimental-detect-module' };   // a Node that does not detect module syntax in --eval (emulated on a Node that does)
const N = (...xs) => xs.map((x) => `A765/${x}`);
const ALLN = N('N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7');
const FAPD = ['FA-3', 'FA-4', 'FA-7', 'FA-8', 'PD-1', 'PD-2', 'PD-3'];
const READER_DOWN = [...ALLN, 'A765/R', 'A765', ...FAPD];          // the child cannot run: nothing it feeds can be read

// ── the rows: the red set of each is declared here, before any run ───────────────────────────────────────────────────────────────
const ROWS = [
  { id: 'R0', what: 'control: smoke.js as committed', edits: [], red: [] },
  { id: 'R0b', what: 'control under a Node that does not detect module syntax in --eval (NODE_OPTIONS=--no-experimental-detect-module): smoke.js as committed', env: NODETECT, edits: [], red: [] },
  { id: 'R1', what: 'the reader removes nothing (returns the page as it came)', edits: [e(A.TEXT, 'return { text: p };')], red: [...ALLN, 'A765/R'] },
  { id: 'R2', what: 'the OLD state machine is the reader again (the 22-line copy from the client history, in old-machine.mjs beside smoke.js, imported by the child)',
    edits: [e(A.IMPORT2, "import { oldBlank } from ${JSON.stringify(require('url').pathToFileURL(require('path').join(__dirname, 'old-machine.mjs')).href)};\n" + A.IMPORT2), e(A.TEXT, 'return { text: oldBlank(p) };')],
    extraFiles: { 'old-machine.mjs': `export const oldBlank = ${OLD_EXPR};\n` }, red: N('N1', 'N2', 'N4', 'N7').concat(['A765/R']) },
  { id: 'R3', what: 'a scan error is swallowed: the reader hands back the raw page as a text (a fallback)', edits: [e(A.CATCH, 'catch (e) { return { text: p }; }')], red: N('N7') },
  { id: 'R4', what: 'the child imports a module path that does not exist', edits: [e(A.MODPATH, "scripts/check-chrome-inventory.mjsx'))")], red: READER_DOWN },
  { id: 'R5', what: 'the FA block bypasses the helper (reads the raw page as `code`)', edits: [e(A.FA, "  const code = html;\n  const bundlesText = ")], red: ['A765/W'] },
  { id: 'R6', what: 'a hand-written state machine is pasted back into smoke.js (unused)', edits: [e(A.FN, "const legacyMachineState = () => { let state = 'code'; state = 'line'; return state; };\n" + A.FN)], red: ['A765/W'] },
  { id: 'R7', what: 'EQUIVALENT: the child output buffer is 128 MiB instead of 256 MiB (the page reads back at 1.9 MB)', edits: [e(A.BUF, 'maxBuffer: 1 << 27, ')], red: [] },
  { id: 'R8', what: 'the PD block bypasses the helper (reads the raw page as `code`)', edits: [e(A.PD, "  const code = html;\n  const pastDecls = ")], red: ['A765/W'] },
  { id: 'R9', what: 'EQUIVALENT on this Node: the child is not told it runs a module (this Node detects module syntax in --eval)', edits: [e(A.FLAG, '')], red: [] },
  { id: 'R10', what: 'the output buffer option is removed (the default is 1 MiB; the page reads back at 1.9 MB)', edits: [e(A.BUF, '')], red: READER_DOWN },
  { id: 'R11', what: 'the child is not told it runs a module, on a Node that does not detect module syntax in --eval (the case deploy-gate.yml could meet: it pins no Node)', env: NODETECT, edits: [e(A.FLAG, '')], red: READER_DOWN },
  { id: 'R12', what: 'the child prints no results array (it answers, but not in the shape the helper reads)', edits: [e(A.WRITE, 'process.stdout.write(JSON.stringify({}));')], red: READER_DOWN },
  { id: 'R13', what: 'the same, with the helper no longer checking the shape where the output comes back (the check that replaced the two `|| []` sites)', edits: [e(A.WRITE, 'process.stdout.write(JSON.stringify({}));'), e(A.GUARD, '')], crash: 'TypeError', red: [] },
].filter((r) => !ONLY || ONLY.has(r.id));

// ── apply: every anchor must occur exactly once, every edit must change the text, the result must still parse ──────────────────────
const count = (hay, needle) => hay.split(needle).length - 1;
let anchorsNeeded = 0, anchorsOk = 0;
fs.mkdirSync(TMP_ROOT, { recursive: true });
const apply = (row) => {
  let text = smoke;
  for (const ed of row.edits) {
    anchorsNeeded++;
    const n = count(text, ed.find);
    if (n !== 1) { console.error(`ABORT ${row.id}: the anchor occurs ${n} times (must be exactly 1): ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    if (ed.repl === ed.find) { console.error(`ABORT ${row.id}: the edit changes nothing: ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    text = text.replace(ed.find, () => ed.repl);
    anchorsOk++;
  }
  if (row.edits.length) {
    const probe = path.join(TMP_ROOT, `parse-${row.id}.js`);
    fs.writeFileSync(probe, text);
    try { execFileSync(process.execPath, ['--check', probe], { stdio: 'pipe' }); } catch (x) { console.error(`ABORT ${row.id}: the mutated smoke.js no longer parses: ${String(x.stderr || x.message).split('\n').slice(0, 4).join(' | ')}`); process.exit(3); }
    fs.rmSync(probe);
  }
  return text;
};
const mutated = new Map(ROWS.map((r) => [r.id, apply(r)]));
console.log(`anchors: ${anchorsOk} of ${anchorsNeeded} found exactly once and applied; ${ROWS.length} row(s); old machine ${OLD_EXPR.split('\n').length} lines, sha256[0:16] ${OLD_SHA}`);
if (ANCHORS_ONLY) process.exit(0);

// ── run: one directory per row, every entry but smoke.js a link into the client's tree ─────────────────────────────────────────────
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const labelOf = (line) => { const t = line.replace(/^\s*(✅|❌)\s*/, ''); const i = t.indexOf(' — '); return i < 0 ? t.trim() : t.slice(0, i).trim(); };
const runRow = (row) => new Promise((resolve) => {
  const dir = path.join(TMP_ROOT, `row-${row.id}`);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(CLIENT)) { if (name === 'smoke.js' || name === '.git') continue; fs.symlinkSync(path.join(CLIENT, name), path.join(dir, name)); }
  fs.writeFileSync(path.join(dir, 'smoke.js'), mutated.get(row.id));
  for (const [n, c] of Object.entries(row.extraFiles || {})) fs.writeFileSync(path.join(dir, n), c);
  const t0 = Date.now();
  const p = spawn(process.execPath, ['smoke.js', 'index.html'], { cwd: dir, env: { ...process.env, ...(row.env || {}) } });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => p.kill('SIGKILL'), 240000);
  p.on('close', (code) => {
    clearTimeout(timer);
    const lines = strip(out + '\n' + err).split('\n');
    const red = lines.filter((l) => /^\s*❌/.test(l)).map(labelOf);
    const green = lines.filter((l) => /^\s*✅/.test(l)).length;
    const results = lines.find((l) => /── Results:/.test(l)) || '(no results line)';
    const failedLines = red.length;
    const stderrTail = strip(err).split('\n').filter(Boolean).slice(0, 6).map((l) => l.trim().slice(0, 200));
    fs.rmSync(dir, { recursive: true, force: true });
    resolve({ id: row.id, what: row.what, declared: [...row.red].sort(), observed: [...new Set(red)].sort(), exit: code, crash: row.crash || '', failedLines, stderrTail, passedLines: green, results: results.trim(), ms: Date.now() - t0, tail: lines.filter((l) => /^\s*❌/.test(l)).slice(0, 3).map((l) => l.trim().slice(0, 200)) });
  });
});
const queue = [...ROWS]; const done = [];
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) { const row = queue.shift(); done.push(await runRow(row)); } }));
done.sort((a, b) => ROWS.findIndex((r) => r.id === a.id) - ROWS.findIndex((r) => r.id === b.id));

// ── report ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const lines = [];
const say = (s) => { lines.push(s); console.log(s); };
say(`smoke-page-comments mutation harness (jubilant-bassoon smoke A765; page reader behind FA-3/FA-4/FA-7/FA-8, PD-1/PD-2/PD-3)`);
say(`client ${CLIENT} @ ${git('rev-parse', '--short', 'HEAD')} (${git('status', '--porcelain', '--', 'smoke.js') ? 'smoke.js modified in the working tree' : 'smoke.js as committed'}); smoke.js sha256[0:16] ${sha(smoke)}; harness sha256[0:16] ${harnessSha}`);
say(`old machine: ${PRE}:smoke.js, ${OLD_EXPR.split('\n').length} lines, sha256[0:16] ${OLD_SHA}`);
let asDeclared = 0;
for (const r of done) {
  const same = JSON.stringify(r.declared) === JSON.stringify(r.observed);
  const baselineOk = !/^R0/.test(r.id) || (r.exit === 0 && /1301 passed, 0 failed/.test(r.results));
  const m = /── Results: (\d+) passed, (\d+) failed/.exec(r.results);
  const completes = r.crash
    ? (!m && r.exit !== 0 && r.stderrTail.some((l) => l.includes(r.crash)))
    : (!!m && Number(m[2]) === r.failedLines && (r.exit === 0) === (r.failedLines === 0));
  const ok = same && baselineOk && completes;
  if (ok) asDeclared++;
  say(`${ok ? 'AS DECLARED' : 'MISMATCH   '}  ${r.id.padEnd(3)} ${r.what}`);
  say(`             declared red [${r.declared.join(', ')}]`);
  say(`             observed red [${r.observed.join(', ')}]   exit ${r.exit}; ${r.results}; ${r.ms} ms`);
  if (!completes) say(`             COMPLETION CHECK FAILED: ${r.crash ? `declared crash (${r.crash}) but exit ${r.exit}, results line '${r.results}', stderr ${JSON.stringify(r.stderrTail.slice(0, 3))}` : `no complete run: results line '${r.results}', ${r.failedLines} failed line(s), exit ${r.exit}`}`);
  if (r.crash && completes) say(`             declared crash reached: ${r.crash} on stderr: ${r.stderrTail.find((l) => l.includes(r.crash))}`);
  if (!same) {
    say(`             missing from the observed: [${r.declared.filter((x) => !r.observed.includes(x)).join(', ')}]  extra in the observed: [${r.observed.filter((x) => !r.declared.includes(x)).join(', ')}]`);
    for (const t of r.tail) say(`             ${t}`);
  }
  if (/^R0/.test(r.id) && !baselineOk) say('             CONTROL NOT GREEN: nothing below means anything');
}
const controls = done.filter((r) => /^R0/.test(r.id));
const controlsClean = controls.length > 0 && controls.every((r) => r.exit === 0 && /1301 passed, 0 failed/.test(r.results));
say(`coverage: ${done.length} of ${ROWS.length} rows run; anchors found exactly once and applied ${anchorsOk} of ${anchorsNeeded}; baseline ${controls.length ? (controlsClean ? `clean (${controls.length} control row(s): 1301 passed, 0 failed)` : 'NOT CLEAN') : 'not run'}`);
say(`${asDeclared === ROWS.length ? 'RESULT' : 'FAIL  '}  ${asDeclared} of ${ROWS.length} rows as declared`);
if (OUT) {
  fs.writeFileSync(`${OUT}.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}.json`, JSON.stringify({ client: git('rev-parse', 'HEAD'), smokeSha: sha(smoke), harnessSha, oldMachineSha: OLD_SHA, pre: PRE, rows: done }, null, 2) + '\n');
}
process.exit(asDeclared === ROWS.length && anchorsOk === anchorsNeeded ? 0 : 1);
