#!/usr/bin/env node
// Mutation harness for outbox/served-text-census-2026-12-09.mjs (Rule 90: an assertion is not trusted until it has failed on purpose).
//
//   node outbox/served-text-census-mutation-2026-12-09.mjs --client <a jubilant-bassoon checkout>  [--census <path>] [--jobs 8]
//
// The census asks a site about every tracked path and counts what answers 200. Its verdict is only worth reading if each way it can be wrong makes it say so. This runs it against a LOCAL
// fixture (a throwaway git repository shaped like the client, a local HTTP server standing in for the site) in two phases, and writes nothing under the repository: every file it creates is in a temp directory.
//
// PHASE 1, SCENARIOS. Each scenario plants one condition on the fixture's "site" and declares, BEFORE anything runs, the verdict word, the exit code and the lines the log must contain. They run against an
// UNMUTATED COPY of the census (the same path the mutants take), and every one must come out as declared. That is the positive control: a harness whose clean copy fails would call every mutant caught.
//
// PHASE 2, MUTANTS. Each mutant is a source edit of a copy of the census (an anchor that must occur exactly once and a replacement that must change the text; otherwise the harness stops, because "not caught" with
// no mutation applied is worse than no test). Each declares the scenarios that must now deviate from their declaration. Every scenario runs against the mutant; the mutant is CAUGHT when every declared catcher deviates.
// A mutant nothing deviates on is NOT CAUGHT and the harness exits 1.
//
// The tokens and the synthetic key below are assembled from pieces so that this file is not itself a finding of the guard it supports. The key is a made-up string whose hash the fixture registers;
// the real key is not in this repository's tooling at all.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const REAL_CLIENT = arg('--client') && path.resolve(arg('--client'));
const CENSUS = path.resolve(arg('--census') || path.join(here, 'served-text-census-2026-12-09.mjs'));
const JOBS = Number(arg('--jobs') || 8);
if (!REAL_CLIENT || !fs.existsSync(path.join(REAL_CLIENT, 'scripts', 'check-exposed-secrets.mjs'))) {
  console.error('bad input: --client <a jubilant-bassoon checkout holding scripts/check-exposed-secrets.mjs> is required');
  process.exit(2);
}

const HOST = 'ball' + 'dontlie', ROUTE = '/b' + 'dl', CONST = 'B' + 'DL_', IDENT = 'fetchB' + 'DLPlayerContext';
const SYNTH = 'synthetic-' + 'b-d-l-key-0123456789abcdef';
const SYNTH_NAME = CONST + 'API_KEY literal (synthetic)';
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

const NEW_INDEX = '<!doctype html><script src="/field_utils.js"></script><script>const SW_VERSION = "2026-12-09f";</script>';
const SERVED = { 'index.html': NEW_INDEX, 'sw.js': "const SW_VERSION = '2026-12-09f';", 'field_utils.js': 'export const x = 1;', 'CONTRACTS.md': 'the contract' };
const OLD_INDEX = `const SW_VERSION = '2026-12-09d'; const ${CONST}API_KEY = '${SYNTH}'; fetch("https://api.${HOST}.io/v1/players"); fetch("${ROUTE}/nba/v1/players"); ${IDENT}();`;

// ---------------------------------------------------------------- fixtures (built once, read-only afterwards)

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'census-harness-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ } });

function buildFixture(name, { oldIndex = OLD_INDEX, registry = true } = {}) {
  const d = path.join(TMP, 'fx-' + name);
  const w = (rel, text) => { const p = path.join(d, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
  const g = (...a) => execFileSync('git', ['-C', d, ...a], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  fs.mkdirSync(d, { recursive: true });
  execFileSync('git', ['init', '-q', d]);
  g('config', 'user.email', 'harness@example.org'); g('config', 'user.name', 'harness');
  w('.assetsignore', 'docs\nscripts\nsmoke.js\nHANDOFF.md\n.assetsignore\n');
  w('smoke.js', '// ignored'); w('HANDOFF.md', '# ignored');
  fs.mkdirSync(path.join(d, 'scripts'), { recursive: true });
  fs.copyFileSync(path.join(REAL_CLIENT, 'scripts', 'check-exposed-secrets.mjs'), path.join(d, 'scripts', 'check-exposed-secrets.mjs'));
  w('docs/exposed-secrets.sha256', registry ? `# synthetic registry\n${sha(SYNTH)}  0  ${SYNTH_NAME}\n${sha('some-other-secret-value')}  2  OTHER_SECRET\n` : `# synthetic registry\n${sha('some-other-secret-value')}  2  OTHER_SECRET\n`);
  for (const [f, t] of Object.entries(SERVED)) w(f, f === 'index.html' ? oldIndex : t);
  g('add', '-A'); g('commit', '-q', '-m', 'the page before the removal');
  const control = g('rev-parse', 'HEAD');
  for (const [f, t] of Object.entries(SERVED)) w(f, t);
  g('add', '-A'); g('commit', '-q', '-m', 'the removal');
  return { dir: d, control };
}
const FX = { std: buildFixture('std'), cleanOld: buildFixture('cleanold', { oldIndex: '<!doctype html>nothing here' }), noReg: buildFixture('noreg', { registry: false }) };

// ---------------------------------------------------------------- the stand-in site

function startSite({ table, notFoundBody = 'not found', reset = [], notFound = [] }) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (reset.includes(p.replace(/^\//, ''))) { req.socket.destroy(); return; }
      if (p === '/index.html') { res.writeHead(308, { location: '/' }); res.end(); return; }
      const key = p === '/' ? 'index.html' : p.replace(/^\//, '');
      if (!notFound.includes(key) && Object.prototype.hasOwnProperty.call(table, key)) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end(table[key]); return; }
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end(notFoundBody);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

// ---------------------------------------------------------------- the scenarios, declared before anything runs

const STALE = { 'index.html': NEW_INDEX.replace('2026-12-09f', '2026-12-09e'), 'sw.js': "const SW_VERSION = '2026-12-09e';" };
const SCENARIOS = [
  { id: 'S0', what: 'a clean site', want: { word: 'PASS', exit: 0, needles: ['checked 9 of 9 tracked paths', '5 answered 200', '2 of 2 controls read their target'] } },
  { id: 'S1', what: 'the provider host, mixed case, in /sw.js', patch: { 'sw.js': `${SERVED['sw.js']} // Ball${'Dont'}Lie` }, want: { word: 'FAIL', exit: 1, needles: ['carries a token (sw.js)', '<-- TOKEN'] } },
  { id: 'S2', what: 'the route in /field_utils.js', patch: { 'field_utils.js': `fetch("${ROUTE}/x")` }, want: { word: 'FAIL', exit: 1, needles: ['carries a token (field_utils.js)'] } },
  { id: 'S3', what: 'the constant in the root document', patch: { 'index.html': NEW_INDEX + `<!-- ${CONST}API_KEY -->` }, want: { word: 'FAIL', exit: 1, needles: ['carry a token (/, index.html)'] } },
  { id: 'S4', what: 'an identifier form alone (no host, no route, no underscore) in /CONTRACTS.md', patch: { 'CONTRACTS.md': `${IDENT}()` }, want: { word: 'FAIL', exit: 1, needles: ['carries a token (CONTRACTS.md)'] } },
  { id: 'S5', what: 'the synthetic key in /sw.js', patch: { 'sw.js': `${SERVED['sw.js']} const k = '${SYNTH}';` }, want: { word: 'FAIL', exit: 1, needles: [`FAIL  ${SYNTH_NAME}: at most 0`, 'the secret scan reads the key in the served text'] } },
  { id: 'S6', what: 'a site still on the previous deploy', patch: STALE, want: { word: 'NOT JUDGED', exit: 2, needles: ['has not reached it'] } },
  { id: 'S7', what: 'the stale second copy of the page still answers 200', patch: { 'indexreview.html': 'a copy' }, want: { word: 'FAIL', exit: 1, needles: ['/indexreview.html  HTTP 200', 'still answers 200'] } },
  { id: 'S8', what: 'a path the .assetsignore reading expects is not served', notFound: ['CONTRACTS.md'], want: { word: 'PASS', exit: 0, needles: ['expected but not served (1): CONTRACTS.md'] } },
  { id: 'S9', what: 'an ignored path answers 200, clean', patch: { 'smoke.js': '// clean' }, want: { word: 'PASS', exit: 0, needles: ['served but not expected (1): smoke.js'] } },
  { id: 'S10', what: 'an ignored path answers 200 and carries a token', patch: { 'smoke.js': `// ${HOST}` }, want: { word: 'FAIL', exit: 1, needles: ['carries a token (smoke.js)', 'served but not expected (1): smoke.js'] } },
  { id: 'S11', what: 'the control page carries no tokens (an instrument that cannot see)', fixture: 'cleanOld', want: { word: 'VOID', exit: 2, needles: ['K0 counter on the old page', 'did not see the tokens it counts'] } },
  { id: 'S12', what: 'one path resets its connection', reset: ['field_utils.js'], want: { word: 'NOT JUDGED', exit: 2, needles: ['could not be read (field_utils.js)'] } },
  { id: 'S13', what: 'a 404 page that mentions the provider (an error body is not the site\'s text)', notFoundBody: `not found, try ${HOST}`, want: { word: 'PASS', exit: 0, needles: ['5 answered 200'] } },
  { id: 'S14', what: 'an untracked file the root document names carries a token', patch: { 'index.html': NEW_INDEX + '<script src="/build-out.js"></script>', 'build-out.js': `// ${HOST}` }, want: { word: 'FAIL', exit: 1, needles: ['carries a token (build-out.js)', '1 untracked path the root document names'] } },
  { id: 'S15', what: 'the registry names no entry for this provider (bad input)', fixture: 'noReg', want: { exit: 2, word: null, stderrNeedles: ['no entry naming this provider'] } },
  { id: 'S16', what: 'a stale deploy that ALSO carries a token (not judged beats counted)', patch: { ...STALE, 'field_utils.js': `// ${HOST}` }, want: { word: 'NOT JUDGED', exit: 2, needles: ['has not reached it'] } },
  { id: 'S17', what: 'the whole site is down', down: true, want: { word: 'NOT JUDGED', exit: 2, needles: ['could not be read'] } },
];

// ---------------------------------------------------------------- the mutants, declared before anything runs
// Each: anchor (must occur exactly once in the census), replacement (must change it), and the scenarios that must now deviate.
const MUTANTS = [
  { id: 'M1', what: 'the counter loses its case-insensitivity', edits: [["new RegExp(c.source, 'gi')", "new RegExp(c.source, 'g')"]], catchers: ['S1'] },
  { id: 'M2', what: 'a hit needs two tokens, not one', edits: [['served.filter((r) => total(r.counts) > 0)', 'served.filter((r) => total(r.counts) > 1)']], catchers: ['S1'] },
  { id: 'M3', what: 'an error page\'s body is counted as site text', edits: [['buf: res.status === 200 ? buf : null', 'buf'], ['const served = rows.filter((r) => r.status === 200);', 'const served = rows.filter((r) => r.status);']], catchers: ['S13'] },
  { id: 'M4', what: 'a stale deploy only matters when nothing was found (counted before judged)', edits: [["if (ev.identity.state !== 'OK') return", "if (ev.identity.state !== 'OK' && !ev.hits.length) return"]], catchers: ['S16'] },
  { id: 'M5', what: 'the counter control is not enforced', edits: [["if (!ev.controls.k0.ok) return word('VOID'", "if (false) return word('VOID'"]], catchers: ['S11'] },
  { id: 'M6', what: 'a path that could not be read is ignored', edits: [['if (ev.unreachable.length) return word(', 'if (false) return word(']], catchers: ['S12'] },
  { id: 'M7', what: 'the deploy identity is not enforced', edits: [["if (ev.identity.state !== 'OK') return word(", 'if (false) return word(']], catchers: ['S6', 'S16'] },
  { id: 'M8', what: 'an absent path answering 200 is not a failure', edits: [['const served = ev.absent.filter((a) => a.status === 200);', 'const served = [];']], catchers: ['S7'] },
  { id: 'M9', what: 'the secret scan\'s reading is dropped', edits: [["const dirty = ev.scan.judged.filter((j) => j.status !== 'PASS');", 'const dirty = [];']], catchers: ['S5'] },
  { id: 'M10', what: 'the identifier class can no longer match', edits: [["source: '\\\\bbdl|bdl[A-Z_]|[a-z0-9_]bdl'", "source: 'zzqqzz'"]], catchers: ['S4'] },
  { id: 'M11', what: 'FAIL exits 0', edits: [["return word('FAIL', 1, fails.join('; '))", "return word('FAIL', 0, fails.join('; '))"]], catchers: ['S1'] },
  { id: 'M12', what: 'the key control is inverted', edits: [["x.got.status === 'FAIL'", "x.got.status === 'PASS'"]], catchers: ['S0'] },
  { id: 'M13', what: 'the root document\'s references are not followed', edits: [['const refs = root.buf ? referencedPaths(rootText, base) : [];', 'const refs = [];']], catchers: ['S14'] },
  { id: 'M14', what: 'only the .assetsignore reading is requested, not every tracked path', edits: [['const targets = [...tracked, ...extraRefs];', 'const targets = [...expected, ...extraRefs];']], catchers: ['S10'] },
  { id: 'M15', what: 'the total counts only the first class', edits: [['CLASSES.reduce((n, c) => n + (counts[c.id] || 0), 0)', 'CLASSES.slice(0, 1).reduce((n, c) => n + (counts[c.id] || 0), 0)']], catchers: ['S2', 'S3', 'S4'] },
  { id: 'M16', what: 'the secret scan is given no bodies', edits: [["for (const f of files) fs.writeFileSync(path.join(T, 'served', flatName(f.rel)), f.buf);", "for (const f of files.slice(0, 0)) fs.writeFileSync(path.join(T, 'served', flatName(f.rel)), f.buf);"]], catchers: ['S0'] },
];

// ---------------------------------------------------------------- running one scenario against one copy of the census

async function runScenario(censusPath, sc) {
  const fx = FX[sc.fixture || 'std'];
  const table = { ...SERVED, ...(sc.patch || {}) };
  const { srv, port } = await startSite({ table, notFoundBody: sc.notFoundBody, reset: sc.reset || [], notFound: sc.notFound || [] });
  if (sc.down) await new Promise((r) => srv.close(r));
  const args = [censusPath, '--client', fx.dir, '--control-ref', fx.control, '--served', `http://127.0.0.1:${port}`, '--expect-sw', '2026-12-09f', '--no-log', '--concurrency', '4'];
  const res = await new Promise((resolve) => {
    const p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let so = '', se = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 120000);
    p.stdout.on('data', (d) => { so += d; }); p.stderr.on('data', (d) => { se += d; });
    p.on('close', (code) => { clearTimeout(timer); resolve({ exit: code, stdout: so, stderr: se }); });
  });
  if (!sc.down) await new Promise((r) => srv.close(r));
  const last = res.stdout.trim().split('\n').pop();
  return { ...res, word: last };
}

function judge(sc, r) {
  const why = [];
  if (r.exit !== sc.want.exit) why.push(`exit ${r.exit}, declared ${sc.want.exit}`);
  if (sc.want.word !== null && r.word !== sc.want.word) why.push(`verdict "${r.word}", declared "${sc.want.word}"`);
  for (const n of sc.want.needles || []) if (!r.stdout.includes(n)) why.push(`log lacks "${n}"`);
  for (const n of sc.want.stderrNeedles || []) if (!r.stderr.includes(n)) why.push(`stderr lacks "${n}"`);
  return why;
}

async function runAll(censusPath, jobs) {
  const out = new Array(SCENARIOS.length);
  let next = 0;
  await Promise.all(Array.from({ length: jobs }, async () => { for (;;) { const k = next++; if (k >= SCENARIOS.length) return; const r = await runScenario(censusPath, SCENARIOS[k]); out[k] = { sc: SCENARIOS[k], r, why: judge(SCENARIOS[k], r) }; } }));
  return out;
}

function mutate(src, edits) {
  let s = src;
  for (const [anchor, replacement] of edits) {
    const n = s.split(anchor).length - 1;
    if (n !== 1) { console.error(`HARNESS FAULT: the anchor occurs ${n} times, not once, so no mutation was applied: ${anchor.slice(0, 90)}`); process.exit(2); }
    if (anchor === replacement) { console.error('HARNESS FAULT: the replacement equals the anchor'); process.exit(2); }
    s = s.replace(anchor, () => replacement);
  }
  if (s === src) { console.error('HARNESS FAULT: the mutation changed nothing'); process.exit(2); }
  return s;
}

// ---------------------------------------------------------------- main

console.log('served-text census mutation harness');
console.log(`census      ${CENSUS}`);
console.log(`fixtures    ${Object.keys(FX).length} throwaway git repositories under ${TMP}; the scanner in each is a copy of ${path.join(REAL_CLIENT, 'scripts', 'check-exposed-secrets.mjs')}`);
console.log(`declared    ${SCENARIOS.length} scenarios, ${MUTANTS.length} mutants (below), before any run`);
console.log();
console.log('SCENARIOS (declared)');
for (const sc of SCENARIOS) console.log(`  ${sc.id.padEnd(4)} ${sc.what.padEnd(88)} -> ${sc.want.word ?? '(bad input)'} exit ${sc.want.exit}`);
console.log('MUTANTS (declared)');
for (const m of MUTANTS) console.log(`  ${m.id.padEnd(4)} ${m.what.padEnd(88)} -> must deviate: ${m.catchers.join(', ')}`);
console.log();

const copyDir = path.join(TMP, 'copy');
fs.mkdirSync(copyDir, { recursive: true });
const src = fs.readFileSync(CENSUS, 'utf8');
const cleanCopy = path.join(copyDir, 'served-text-census.mjs');
fs.writeFileSync(cleanCopy, src);

console.log('PHASE 1  the unmutated copy, every scenario');
const base = await runAll(cleanCopy, JOBS);
for (const b of base) console.log(`  ${b.sc.id.padEnd(4)} ${b.why.length ? 'NOT AS DECLARED  ' + b.why.join('; ') : 'as declared'}   (${b.r.word ?? 'no output'}, exit ${b.r.exit})`);
const asDeclared = base.filter((b) => !b.why.length).length;
console.log(`  positive control: ${asDeclared === SCENARIOS.length ? 'the unmutated copy passes' : 'THE UNMUTATED COPY FAILS'}   ${asDeclared} of ${SCENARIOS.length} scenarios as declared`);
console.log();
if (asDeclared !== SCENARIOS.length) {
  console.log('FAIL');
  process.exit(1);
}

console.log('PHASE 2  each mutant, every scenario');
let caught = 0, runs = SCENARIOS.length;
const survivors = [];
for (const m of MUTANTS) {
  const mutated = mutate(src, m.edits);
  const file = path.join(copyDir, `${m.id}.mjs`);
  fs.writeFileSync(file, mutated);
  const res = await runAll(file, JOBS);
  runs += SCENARIOS.length;
  const deviating = res.filter((x) => x.why.length).map((x) => x.sc.id);
  const missed = m.catchers.filter((c) => !deviating.includes(c));
  const ok = missed.length === 0;
  if (ok) caught++; else survivors.push(`${m.id} (declared catchers that did not deviate: ${missed.join(', ')})`);
  console.log(`  ${m.id.padEnd(4)} ${m.what.padEnd(70)} ${ok ? 'CAUGHT' : 'NOT CAUGHT'}   deviating: ${deviating.join(', ') || 'none'}   declared: ${m.catchers.join(', ')}`);
}
console.log();
console.log(`coverage: ${asDeclared} of ${SCENARIOS.length} scenarios as declared on the unmutated copy; ${caught} of ${MUTANTS.length} mutants caught (every declared catcher deviated); ${runs} census runs in all`);
console.log('not covered: the real site (a local server stands in for it; the live read is the workflow\'s), the real registry (a synthetic one is used), and a mutation in a part of the census no scenario exercises');
if (caught !== MUTANTS.length) { console.log(`reason: ${survivors.join('; ')}`); console.log('FAIL'); process.exit(1); }
console.log('reason: the clean copy passes every scenario as declared, and every mutant is caught by the scenarios declared for it');
console.log('PASS');
