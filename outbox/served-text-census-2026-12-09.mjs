#!/usr/bin/env node
// The served-text census: does the DEPLOYED site still carry BallDontLie?
//
// Done condition 3 of jubilant-bassoon docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md section 13 (NO-BDL-A, direct owner order 2026-12-09). LAB-FIRST-A: the proof lives here, not in the client.
//
// WHY IT ASKS THE SITE ABOUT EVERY TRACKED PATH. The CC-CMD names three served files (index.html, sw.js, field_utils.js) and one that must be gone (/indexreview.html). Measured 2026-12-09 in the
// client checkout: `git ls-files -c -i --exclude-from=.assetsignore` leaves 77 of 5,827 tracked files for the Worker to upload (CONTRACTS.md, CODE_MAP.json, index_gemini_final.html and twenty-odd
// probe scripts among them), and the BDL tokens that remained outside docs/ were in one of the 77, CONTRACTS.md, which the three-file wording does not name. A reading of `.assetsignore` is a COPY of what the
// deploy does (the CLAUDE.md question: is this the source, or a copy of the source?). So this does not trust it. It requests EVERY tracked path from the site, counts whatever answers 200, and prints
// the `.assetsignore` reading beside the answer so a difference between the two is visible instead of assumed away.
//
//   node outbox/served-text-census-2026-12-09.mjs --self-test                    the logic on designed inputs; no network, no client
//   node outbox/served-text-census-2026-12-09.mjs --client <checkout> --control-ref <sha> [--served <base url>] [--expect-sw <version>]
//                                                 [--absent "</path> ..."] [--concurrency 16] [--no-log] [--out-dir outbox]
//
// --client       a jubilant-bassoon checkout WITH HISTORY (the control reads the page as it stood before the removal) and with scripts/check-exposed-secrets.mjs + docs/exposed-secrets.sha256
// --control-ref  the commit whose index.html still carried BDL (30162ad6 for the 2026-12-09 removal); the instruments must see BDL there or the run is VOID
// --expect-sw    the SW_VERSION the deploy was meant to ship; a site still on another version is NOT JUDGED, never counted
// --absent       paths that must NOT answer 200 (default /indexreview.html, the stale second copy of the page that was served until 2026-12-09)
//
// Exit 0 PASS, 1 FAIL, 2 VOID or NOT JUDGED or bad input. The log is also written to <out-dir>/served-text-census-<UTC>.txt and ends with the bare verdict.
//
// PREMISES (Rule 100), each with the one command that tried to refute it:
//   1. "The served surface is what .assetsignore leaves."  Not assumed: every tracked path is requested (5,827 requests), and the comparison with the .assetsignore reading is printed.
//   2. "The counter can see BDL."  Control K0 counts the three classes in the page as it stood at --control-ref (real bytes); each must read at least 1, or the run is VOID.
//   3. "The secret scan can see the key."  Control K1 runs the client's own scripts/check-exposed-secrets.mjs over that same old page; the BDL entry must FAIL there, or the run is VOID.
//      The scanner is the client's file (the source), run as a child process; it is never imported (its --self-test flag handling would run).
//   4. "The page read is the deploy that was meant."  With --expect-sw, /sw.js and the root document must both carry that SW_VERSION, or the counts are NOT JUDGED.
//   5. "A 404 is the site's answer."  A tracked path answering anything but 200 is recorded and not counted; a path that could not be read at all (network) makes the run NOT JUDGED.
//
// THE KEY LITERAL is never in this file, a log or an argument. The scan reads hashes from the client's docs/exposed-secrets.sha256 and prints entry names and counts only.
//
// NOT COVERED (printed in every log, Rule 91): see NOT_COVERED below.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SERVED_URL = 'https://jubilant-bassoon.jeffunglesbee.workers.dev';

// The CC-CMD's guard pattern, `git grep -i -I -E 'balldontlie|BDL_|/bdl'`, split into its three classes, plus the wider identifier forms the footprint grep used
// (`\bbdl|bdl[A-Z_]|[a-z0-9_]bdl`). All case-insensitive, as `-i` is. A class is a count per file; a file is clean only at zero in every class.
export const CLASSES = [
  { id: 'host', label: 'balldontlie', source: 'balldontlie' },
  { id: 'route', label: '/bdl', source: '/bdl' },
  { id: 'const', label: 'BDL_', source: 'BDL_' },
  { id: 'ident', label: 'identifier forms', source: '\\bbdl|bdl[A-Z_]|[a-z0-9_]bdl' },
];

export const NOT_COVERED = [
  'a response to a crawler user agent (the Worker rewrites HTML for those; this asks as itself)',
  'a copy an installed browser or its service worker still holds (this reads the network, not a cache)',
  'a file the site serves that is neither a tracked path nor referenced by the root document (a path nobody names)',
  'any host other than the one read (custom domains, the relay)',
  'the meaning of a binary body (it is decoded as UTF-8 text and counted as text)',
];

// ---------------------------------------------------------------- pure helpers

/** Per-class counts of one text. */
export function countClasses(text) {
  const out = {};
  for (const c of CLASSES) out[c.id] = (text.match(new RegExp(c.source, 'gi')) || []).length;
  return out;
}

export const total = (counts) => CLASSES.reduce((n, c) => n + (counts[c.id] || 0), 0);

/** The distinct SW_VERSION values a text declares. The served page is bundled, so the quote may be either. */
export function swVersionsOf(text) {
  const found = new Set();
  for (const m of text.matchAll(/\bSW_VERSION\s*=\s*["'](\d{4}-\d{2}-\d{2}[a-z]?)["']/g)) found.add(m[1]);
  return [...found];
}

/** `<sha>  <max>  <name>` lines of docs/exposed-secrets.sha256. The same shape the scanner reads; comments and blanks ignored. */
export function parseManifest(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = t.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (m) out.push({ sha: m[1], max: Number(m[2]), name: m[3].trim() });
  }
  return out;
}

/** The registry entries that name this provider. Matched on the entry's NAME, which is a description and never the value. */
export const bdlEntries = (entries) => entries.filter((e) => /BDL|BallDontLie/i.test(e.name));

/** The scanner prints `PASS|FAIL  <name>: at most <n> occurrence(s)`; this reads those lines and nothing else. */
export function parseScannerOutput(stdout) {
  const entries = [];
  for (const line of stdout.split(/\r?\n/)) {
    const m = line.match(/^(PASS|FAIL)\s+(.+): at most (\d+) occurrence\(s\)$/);
    if (m) entries.push({ status: m[1], name: m[2], max: Number(m[3]) });
  }
  return entries;
}

/** A tracked path as a URL under `base`: each segment encoded, nothing else rewritten. */
export function urlFor(base, p) {
  return base.replace(/\/+$/, '') + '/' + p.split('/').map(encodeURIComponent).join('/');
}

/** Same-origin URLs a document names in src= and href=, as site paths without query or fragment. Anything off-origin, data:, mailto:, javascript: or empty is dropped. */
export function referencedPaths(html, base) {
  const origin = new URL(base).origin;
  const found = new Set();
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const ref = m[1].trim();
    if (!ref || ref.startsWith('#') || /^(?:data|mailto|javascript|tel|blob):/i.test(ref)) continue;
    let u;
    try { u = new URL(ref, base.replace(/\/+$/, '') + '/'); } catch { continue; }
    if (u.origin !== origin) continue;
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || p === '') continue;
    found.add(p.replace(/^\//, ''));
  }
  return [...found].sort();
}

/** A tracked path as a file name that no scanner skip rule (`build`, `dist`, `node_modules`, `.git`) can match on a segment. */
export const flatName = (p) => p.replace(/[\\/]/g, '__');

/** Rows that answered 200 and carry at least one token; rows that could not be read at all. A body that is not a 200 is never counted (an error page is not the site's text). */
export function judgeRows(rows) {
  const served = rows.filter((r) => r.status === 200);
  return {
    served,
    hits: served.filter((r) => total(r.counts) > 0),
    unreachable: rows.filter((r) => r.error),
  };
}

/**
 * The order is the rule: an instrument that cannot see its target is VOID before anything is read; a site that could not be read, or is not the deploy that was meant, is NOT JUDGED
 * before anything is counted; only then does a token or a served-absent path make FAIL.
 */
export function composeVerdict(ev) {
  const word = (w, exit, reason) => ({ word: w, exit, reason });
  if (!ev.controls.k0.ok) return word('VOID', 2, `control K0 did not see the tokens it counts (${ev.controls.k0.why}), so a count of 0 means nothing`);
  if (!ev.controls.k1.ok) return word('VOID', 2, `control K1 did not see the key (${ev.controls.k1.why}), so a clean secret scan means nothing`);
  if (ev.unreachable.length) return word('NOT JUDGED', 2, `${ev.unreachable.length} path${ev.unreachable.length === 1 ? '' : 's'} could not be read (${ev.unreachable.slice(0, 5).join(', ')}${ev.unreachable.length > 5 ? ', ...' : ''}), so the census is not complete`);
  if (ev.identity.state !== 'OK') return word('NOT JUDGED', 2, `identity: ${ev.identity.why}`);
  if (ev.served < 1) return word('NOT JUDGED', 2, 'no tracked path answered 200, so nothing was read');
  if (ev.scan.missing.length) return word('NOT JUDGED', 2, `the secret scan did not report ${ev.scan.missing.join(', ')}, so its clean reading is not a reading`);
  const fails = [];
  if (ev.hits.length) fails.push(`${ev.hits.length} served file${ev.hits.length === 1 ? ' carries' : 's carry'} a token (${ev.hits.slice(0, 6).map((h) => h.path).join(', ')}${ev.hits.length > 6 ? ', ...' : ''})`);
  const served = ev.absent.filter((a) => a.status === 200);
  if (served.length) fails.push(`${served.map((a) => a.path).join(', ')} still answer${served.length === 1 ? 's' : ''} 200`);
  const dirty = ev.scan.judged.filter((j) => j.status !== 'PASS');
  if (dirty.length) fails.push(`the secret scan reads the key in the served text (${dirty.map((j) => j.name).join(', ')})`);
  if (fails.length) return word('FAIL', 1, fails.join('; '));
  return word('PASS', 0, 'every served file reads 0 in every class, the absent paths do not answer 200, and the secret scan finds no key');
}

// ---------------------------------------------------------------- git (the client checkout)

const git = (client, args, opts = {}) => execFileSync('git', ['-C', client, ...args], { maxBuffer: 1 << 28, ...opts });

export function trackedPaths(client) {
  return git(client, ['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean);
}

/** What `.assetsignore` leaves, by git's own matcher (the gitignore syntax wrangler documents). A reading of the deploy, printed beside the site's answer. */
export function expectedServed(client) {
  const tracked = trackedPaths(client);
  const ignored = new Set(git(client, ['ls-files', '-z', '-c', '-i', '--exclude-from=.assetsignore']).toString('utf8').split('\0').filter(Boolean));
  return { tracked, expected: tracked.filter((p) => !ignored.has(p)) };
}

export const gitShow = (client, ref, file) => git(client, ['show', `${ref}:${file}`]);

// ---------------------------------------------------------------- the network

export async function get(url, { timeoutMs = 30000, tries = 3 } = {}) {
  let last = '';
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow', headers: { 'cache-control': 'no-cache', 'user-agent': 'field-served-text-census/1' }, signal: AbortSignal.timeout(timeoutMs) });
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, finalUrl: res.url, redirected: res.redirected, bytes: buf.length, sha: crypto.createHash('sha256').update(buf).digest('hex'), buf: res.status === 200 ? buf : null };
    } catch (e) {
      last = String((e && e.cause && e.cause.code) || (e && e.name) || e);
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  return { error: last || 'unreachable' };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, n) }, async () => {
    for (;;) { const k = next++; if (k >= items.length) return; out[k] = await fn(items[k], k); }
  }));
  return out;
}

// ---------------------------------------------------------------- the client's own secret scanner, run as a child process over the bodies given

export function runScanner(client, files) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'served-census-'));
  try {
    fs.mkdirSync(path.join(T, 'docs'), { recursive: true });
    fs.copyFileSync(path.join(client, 'docs', 'exposed-secrets.sha256'), path.join(T, 'docs', 'exposed-secrets.sha256'));
    fs.mkdirSync(path.join(T, 'served'), { recursive: true });
    for (const f of files) fs.writeFileSync(path.join(T, 'served', flatName(f.rel)), f.buf);
    const r = spawnSync(process.execPath, [path.join(client, 'scripts', 'check-exposed-secrets.mjs')], { cwd: T, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 15 * 60 * 1000 });
    return { exit: r.status, stdout: r.stdout || '', stderr: r.stderr || '', entries: parseScannerOutput(r.stdout || '') };
  } finally {
    fs.rmSync(T, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- self-test

function selfTest() {
  let passed = 0, failed = 0;
  const check = (name, ok, detail = '') => { if (ok) { passed++; console.log(`PASS  ${name}`); } else { failed++; console.log(`FAIL  ${name}${detail ? `\n      ${detail}` : ''}`); } };
  const is = (counts, want) => CLASSES.every((c) => counts[c.id] === (want[c.id] || 0));

  // assembled so this file is not itself a finding of the guard it supports
  const HOST = 'ball' + 'dontlie', ROUTE = '/b' + 'dl', CONST = 'B' + 'DL_', IDENT = 'fetchB' + 'DLPlayerContext';
  check('count: clean text reads 0 in every class', is(countClasses('const x = fetch("https://example.org/api");'), {}), JSON.stringify(countClasses('const x = 1')));
  check('count: the provider host is the host class', countClasses(`https://api.${HOST}.io/v1/players`).host === 1);
  check('count: a mixed-case host still counts (the guard is case-insensitive)', countClasses(`Ball${'Dont'}Lie`).host === 1);
  check('count: the route class counts /bdl and the identifier class counts it too', (() => { const c = countClasses(`GET ${ROUTE}/nba/v1/players`); return c.route === 1 && c.ident >= 1 && c.host === 0 && c.const === 0; })());
  check('count: the constant class counts BDL_, in any case', countClasses(`const ${CONST}API_KEY = 1; let ${CONST.toLowerCase()}x = 2;`).const === 2);
  check('count: an identifier with no underscore and no route is the identifier class alone', (() => { const c = countClasses(`${IDENT}()`); return c.ident >= 1 && c.host === 0 && c.route === 0 && c.const === 0; })());
  check('count: ordinary words do not read as tokens', is(countClasses('handbook, scoreboard, handball, bundle, bindle, abdomen'), {}));
  check('total: sums the four classes', total({ host: 1, route: 2, const: 3, ident: 4 }) === 10);

  check('sw: a single-quoted SW_VERSION is read', swVersionsOf("const SW_VERSION = '2026-12-09f';").join() === '2026-12-09f');
  check('sw: a double-quoted (bundled) SW_VERSION is read', swVersionsOf('const SW_VERSION = "2026-12-09f";').join() === '2026-12-09f');
  check('sw: two different versions in one text are both returned', swVersionsOf("SW_VERSION = '2026-12-09e'; SW_VERSION = \"2026-12-09f\"").length === 2);
  check('sw: no declaration reads as none', swVersionsOf('// SW_VERSION lives in sw.js').length === 0);

  const mf = ['# comment', '', `${'a'.repeat(64)}  0  BDL_API_KEY literal (BallDontLie, dead)`, `${'b'.repeat(64)}  3  RELAY_SHARED_SECRET`, `${'c'.repeat(64)}  0  Odds API key`].join('\n');
  check('manifest: parses the three entries and skips the comment', parseManifest(mf).length === 3);
  check('manifest: the provider entries are picked by name, the others are not', bdlEntries(parseManifest(mf)).length === 1 && bdlEntries(parseManifest(mf))[0].max === 0);
  check('manifest: a commented-out entry is not parsed', parseManifest(`# ${'a'.repeat(64)}  0  hidden`).length === 0);

  const so = ['PASS  BDL_API_KEY literal (BallDontLie, dead): at most 0 occurrence(s)', 'FAIL  RELAY_SHARED_SECRET: at most 3 occurrence(s)', '      → 4 found — served/x (4). This is a RATCHET', 'noise line'].join('\n');
  check('scanner output: reads both statuses and the entry names, ignores detail and noise', (() => { const e = parseScannerOutput(so); return e.length === 2 && e[0].status === 'PASS' && e[1].status === 'FAIL' && e[1].name === 'RELAY_SHARED_SECRET' && e[0].max === 0; })());
  check('scanner output: a name with a colon in it is read whole', parseScannerOutput('PASS  a: b: at most 0 occurrence(s)')[0].name === 'a: b');

  check('url: segments are encoded and slashes kept', urlFor('https://h.example/', 'tests/a b/ü.js') === 'https://h.example/tests/a%20b/%C3%BC.js');
  check('url: a dotfile keeps its dot', urlFor('https://h.example', '.eslintrc.json') === 'https://h.example/.eslintrc.json');
  check('flat name: no slash survives', flatName('tests/build/x.js') === 'tests__build__x.js');

  const doc = '<script src="/field_utils.js"></script><link href="manifest.json"><script src="https://cdn.example.org/x.js"></script><a href="#top">t</a><a href="mailto:a@b.c">m</a><img src="data:image/png;base64,AAAA"><script src="./a/b.js?v=3#x"></script><script src="/field_utils.js"></script>';
  check('refs: same-origin paths only, deduped, query and fragment dropped, off-origin and data: dropped',
    JSON.stringify(referencedPaths(doc, 'https://h.example')) === JSON.stringify(['a/b.js', 'field_utils.js', 'manifest.json']), JSON.stringify(referencedPaths(doc, 'https://h.example')));

  const r200 = (p, counts) => ({ path: p, status: 200, counts: { host: 0, route: 0, const: 0, ident: 0, ...counts } });
  const rows = [r200('a', {}), r200('b', { route: 1 }), { path: 'c', status: 404, counts: { host: 9, route: 9, const: 9, ident: 9 } }, { path: 'd', error: 'ECONNRESET' }];
  const j = judgeRows(rows);
  check('rows: only a 200 carrying a token is a hit (a 404 body is not the site\'s text)', j.hits.length === 1 && j.hits[0].path === 'b' && j.served.length === 2);
  check('rows: a path that could not be read is reported as unreachable, not as clean', j.unreachable.length === 1 && j.unreachable[0].path === 'd');

  const good = { controls: { k0: { ok: true }, k1: { ok: true } }, unreachable: [], identity: { state: 'OK' }, served: 77, hits: [], absent: [{ path: '/indexreview.html', status: 404 }], scan: { missing: [], judged: [{ name: 'BDL', status: 'PASS' }] } };
  const v = (patch) => composeVerdict({ ...good, ...patch });
  check('verdict: everything clean is PASS, exit 0', v({}).word === 'PASS' && v({}).exit === 0);
  check('verdict: a hit is FAIL, exit 1, and names the file', (() => { const r = v({ hits: [{ path: 'CONTRACTS.md' }] }); return r.word === 'FAIL' && r.exit === 1 && /CONTRACTS\.md/.test(r.reason); })());
  check('verdict: an absent path that answers 200 is FAIL', v({ absent: [{ path: '/indexreview.html', status: 200 }] }).word === 'FAIL');
  check('verdict: a key read by the secret scan is FAIL', v({ scan: { missing: [], judged: [{ name: 'BDL', status: 'FAIL' }] } }).word === 'FAIL');
  check('verdict: several failures are all named in one FAIL', (() => { const r = v({ hits: [{ path: 'x' }], absent: [{ path: '/y', status: 200 }] }); return r.word === 'FAIL' && /x/.test(r.reason) && /\/y/.test(r.reason); })());
  check('verdict: K0 failing is VOID even when a hit is present', (() => { const r = v({ controls: { k0: { ok: false, why: 'host 0' }, k1: { ok: true } }, hits: [{ path: 'x' }] }); return r.word === 'VOID' && r.exit === 2; })());
  check('verdict: K1 failing is VOID', v({ controls: { k0: { ok: true }, k1: { ok: false, why: 'not found' } } }).word === 'VOID');
  check('verdict: an unreachable path is NOT JUDGED even when a hit is present', v({ unreachable: ['a'], hits: [{ path: 'x' }] }).word === 'NOT JUDGED');
  check('verdict: a site on another version is NOT JUDGED even when a hit is present', v({ identity: { state: 'NOT JUDGED', why: 'stale' }, hits: [{ path: 'x' }] }).word === 'NOT JUDGED');
  check('verdict: zero served files is NOT JUDGED, never PASS', v({ served: 0 }).word === 'NOT JUDGED');
  check('verdict: a scan that did not report the provider entry is NOT JUDGED', v({ scan: { missing: ['BDL'], judged: [] } }).word === 'NOT JUDGED');

  console.log(`${passed} of ${passed + failed} self-test checks passed`);
  process.exit(failed === 0 ? 0 : 1);
}

// ---------------------------------------------------------------- the run

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

async function main() {
  const lines = [];
  const out = (s = '') => { lines.push(s); console.log(s); };
  const bad = (m) => { console.error(`bad input: ${m}`); process.exit(2); };
  let verdict = { word: 'NOT JUDGED', exit: 2, reason: 'the run did not reach a verdict' };

  const clientArg = arg('--client');
  if (!clientArg) bad('--client <a jubilant-bassoon checkout with history> is required');
  const client = path.resolve(clientArg);
  const controlRef = arg('--control-ref');
  if (!controlRef) bad('--control-ref <the commit whose page still carried BDL> is required');
  const base = (arg('--served') || SERVED_URL).replace(/\/+$/, '');
  const expectSw = arg('--expect-sw') || '';
  const absentPaths = (arg('--absent') ?? '/indexreview.html').split(/\s+/).filter(Boolean);
  const concurrency = Number(arg('--concurrency') || 16);
  const outDir = arg('--out-dir') || 'outbox';
  const stamp = new Date().toISOString();

  const headSha = git(client, ['rev-parse', 'HEAD']).toString().trim();
  const { tracked, expected } = expectedServed(client);
  const manifest = parseManifest(fs.readFileSync(path.join(client, 'docs', 'exposed-secrets.sha256'), 'utf8'));
  const bdl = bdlEntries(manifest);
  if (!bdl.length) bad('docs/exposed-secrets.sha256 has no entry naming this provider, so the secret scan has nothing to look for');

  out(`served-text census  ${stamp}`);
  out(`served      ${base}`);
  out(`client      ${client}  HEAD ${headSha.slice(0, 8)}   tracked paths ${tracked.length}   .assetsignore leaves ${expected.length}`);
  out(`control     ${controlRef}  (the page before the removal)`);
  out(`expect sw   ${expectSw || '(none given: the two served versions must still agree with each other)'}`);
  out(`classes     ${CLASSES.map((c) => `${c.id}=${c.label}`).join('   ')}   (case-insensitive, the CC-CMD guard's patterns)`);
  out(`registry    ${manifest.length} entries; naming this provider: ${bdl.map((e) => `"${e.name}" (max ${e.max})`).join(', ')}`);
  out();

  // ---- controls
  out('CONTROLS  (an instrument that cannot see its target says VOID)');
  let oldPage = null;
  try { oldPage = gitShow(client, controlRef, 'index.html'); } catch (e) { out(`  the control page could not be read: ${String(e.message).split('\n')[0]}`); }
  const k0counts = oldPage ? countClasses(oldPage.toString('utf8')) : null;
  const k0 = { ok: !!k0counts && CLASSES.every((c) => k0counts[c.id] >= 1), why: k0counts ? CLASSES.filter((c) => k0counts[c.id] < 1).map((c) => `${c.id} 0`).join(', ') : 'unreadable' };
  out(`  K0 counter on the old page   ${k0counts ? CLASSES.map((c) => `${c.id} ${k0counts[c.id]}`).join('   ') : 'n/a'}   each must be >= 1   ${k0.ok ? 'OK' : 'VOID'}`);
  let k1 = { ok: false, why: 'the old page was unreadable' };
  if (oldPage) {
    const s = runScanner(client, [{ rel: 'index.html', buf: oldPage }]);
    const seen = bdl.map((e) => ({ name: e.name, got: s.entries.find((x) => x.name === e.name) }));
    k1 = { ok: seen.every((x) => x.got && x.got.status === 'FAIL'), why: seen.map((x) => `${x.name}: ${x.got ? x.got.status : 'not reported'}`).join('; ') };
    out(`  K1 secret scan on the old page   ${seen.map((x) => `"${x.name}" ${x.got ? x.got.status : 'not reported'}`).join('; ')}   must be FAIL (it finds the key there)   ${k1.ok ? 'OK' : 'VOID'}`);
  }
  out();

  // ---- the read
  const refPathsDone = new Set();
  out(`READ  (${tracked.length} tracked paths, plus the root document and what it references; concurrency ${concurrency})`);
  const root = await get(base + '/');
  const rootText = root.buf ? root.buf.toString('utf8') : '';
  const refs = root.buf ? referencedPaths(rootText, base) : [];
  const trackedSet = new Set(tracked);
  const extraRefs = refs.filter((p) => !trackedSet.has(p));
  const targets = [...tracked, ...extraRefs];
  const answers = await pool(targets, concurrency, async (p) => {
    const r = await get(urlFor(base, p));
    return { path: p, ...r };
  });
  const rows = answers.map((a) => (a.error ? { path: a.path, error: a.error } : { path: a.path, status: a.status, bytes: a.bytes, sha: a.sha, redirected: a.redirected, finalUrl: a.finalUrl, counts: a.buf ? countClasses(a.buf.toString('utf8')) : null, buf: a.buf }));
  const rootRow = root.error ? { path: '/', error: root.error } : { path: '/', status: root.status, bytes: root.bytes, sha: root.sha, counts: root.buf ? countClasses(rootText) : null, buf: root.buf };
  const all = [rootRow, ...rows];
  const byStatus = {};
  for (const r of rows) byStatus[r.error ? 'unreachable' : r.status] = (byStatus[r.error ? 'unreachable' : r.status] || 0) + 1;
  out(`  tracked paths ${tracked.length}: ${Object.entries(byStatus).sort().map(([k, n]) => `${k} x ${n}`).join(', ')}`);
  out(`  root document /: ${rootRow.error ? `unreachable (${rootRow.error})` : `HTTP ${rootRow.status}, ${rootRow.bytes} bytes`}`);
  out(`  referenced by the root document: ${refs.length} same-origin path${refs.length === 1 ? '' : 's'}, ${extraRefs.length} not tracked${extraRefs.length ? ` (${extraRefs.slice(0, 8).join(', ')})` : ''}`);
  out();

  const j = judgeRows(all);

  // ---- identity
  const swSite = rows.find((r) => r.path === 'sw.js' && r.status === 200);
  const swList = swSite && swSite.buf ? swVersionsOf(swSite.buf.toString('utf8')) : [];
  const swRoot = rootRow.buf ? swVersionsOf(rootText) : [];
  let identity = { state: 'OK', why: '' };
  if (swList.length !== 1 || swRoot.length !== 1) identity = { state: 'NOT JUDGED', why: `/sw.js declares ${swList.length} SW_VERSION value(s) and the root document ${swRoot.length}; one each is needed to know which deploy this is` };
  else if (swList[0] !== swRoot[0]) identity = { state: 'NOT JUDGED', why: `/sw.js is ${swList[0]} and the root document is ${swRoot[0]}: the deploy has reached one and not the other` };
  else if (expectSw && swList[0] !== expectSw) identity = { state: 'NOT JUDGED', why: `the site carries SW_VERSION ${swList[0]}, not the expected ${expectSw}: the deploy has not reached it` };
  out('IDENTITY');
  out(`  /sw.js SW_VERSION ${swList.join(', ') || '(none)'}   root document SW_VERSION ${swRoot.join(', ') || '(none)'}   expected ${expectSw || '(none given)'}   ${identity.state === 'OK' ? 'OK' : 'NOT JUDGED'}`);
  out();

  // ---- the served files
  out(`SERVED FILES  (${j.served.length} answered 200)   bytes  sha256[0:12]  ${CLASSES.map((c) => c.id).join(' ')}`);
  for (const r of [...j.served].sort((a, b) => a.path.localeCompare(b.path))) {
    out(`  ${r.path.padEnd(46)} ${String(r.bytes).padStart(9)}  ${r.sha.slice(0, 12)}  ${CLASSES.map((c) => String(r.counts[c.id]).padStart(3)).join(' ')}${r.redirected ? '   (redirected)' : ''}${total(r.counts) ? '   <-- TOKEN' : ''}`);
  }
  out();

  // ---- the .assetsignore reading beside the site's answer
  const servedTracked = new Set(rows.filter((r) => r.status === 200).map((r) => r.path));
  const expectedSet = new Set(expected);
  const servedNotExpected = [...servedTracked].filter((p) => !expectedSet.has(p)).sort();
  const expectedNotServed = expected.filter((p) => !servedTracked.has(p)).sort();
  out('EXPECTED VS SERVED  (the .assetsignore reading beside the site\'s answer)');
  out(`  .assetsignore leaves ${expected.length}; the site answered 200 for ${servedTracked.size} tracked paths`);
  out(`  served but not expected (${servedNotExpected.length}): ${servedNotExpected.slice(0, 10).join(', ') || 'none'}${servedNotExpected.length > 10 ? ', ...' : ''}`);
  out(`  expected but not served (${expectedNotServed.length}): ${expectedNotServed.slice(0, 10).join(', ') || 'none'}${expectedNotServed.length > 10 ? ', ...' : ''}`);
  out();

  // ---- absent paths
  out('ABSENT  (must not answer 200)');
  const absent = [];
  for (const p of absentPaths) {
    const r = await get(urlFor(base, p.replace(/^\//, '')));
    absent.push({ path: p, status: r.error ? `unreachable (${r.error})` : r.status });
    out(`  ${p}  ${r.error ? `unreachable (${r.error})` : `HTTP ${r.status}${r.redirected ? ` (redirected to ${r.finalUrl})` : ''}`}   ${r.error ? 'NOT JUDGED' : r.status === 200 ? 'FAIL' : 'OK'}`);
  }
  out();

  // ---- the secret scan over every served body
  const bodies = j.served.filter((r) => r.buf).map((r) => ({ rel: r.path, buf: r.buf }));
  const tooBig = bodies.filter((b) => b.buf.length >= 8_000_000).map((b) => b.rel);
  const scan = runScanner(client, bodies);
  const judged = bdl.map((e) => ({ name: e.name, got: scan.entries.find((x) => x.name === e.name) })).filter((x) => x.got).map((x) => ({ name: x.name, status: x.got.status }));
  const missing = bdl.map((e) => e.name).filter((n) => !scan.entries.some((x) => x.name === n));
  if (tooBig.length) missing.push(`(the scanner skips files of 8,000,000 bytes or more: ${tooBig.join(', ')})`);
  out(`SECRET SCAN  (the client's scripts/check-exposed-secrets.mjs over ${bodies.length} served bod${bodies.length === 1 ? 'y' : 'ies'}; entry names and counts only)`);
  for (const e of scan.entries) out(`  ${e.status}  ${e.name}: at most ${e.max}`);
  out();

  // ---- verdict
  const unreachable = j.unreachable.map((r) => r.path).concat(absent.filter((a) => typeof a.status === 'string').map((a) => a.path));
  verdict = composeVerdict({
    controls: { k0, k1 },
    unreachable,
    identity,
    served: j.served.length,
    hits: j.hits,
    absent: absent.filter((a) => typeof a.status === 'number'),
    scan: { missing, judged },
  });
  const classTotals = CLASSES.map((c) => `${c.id} ${j.served.reduce((n, r) => n + r.counts[c.id], 0)}`).join('   ');
  out(`coverage: checked ${tracked.length} of ${tracked.length} tracked paths, the root document, and ${extraRefs.length} untracked path${extraRefs.length === 1 ? '' : 's'} the root document names; ${j.served.length} answered 200 and were counted (${classTotals}); ${absent.length} of ${absent.length} absent path${absent.length === 1 ? '' : 's'} read; ${bodies.length} bod${bodies.length === 1 ? 'y' : 'ies'} scanned for the key; 2 of 2 controls read their target`.replace('2 of 2 controls', `${(k0.ok ? 1 : 0) + (k1.ok ? 1 : 0)} of 2 controls`));
  out(`not covered: ${NOT_COVERED.join('; ')}`);
  out(`reason: ${verdict.reason}`);
  out(verdict.word);

  if (!argv.includes('--no-log')) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `served-text-census-${stamp.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}.txt`), lines.join('\n') + '\n');
  }
  process.exit(verdict.exit);
}

if (argv.includes('--self-test')) selfTest();
else if (isMain) main().catch((e) => { console.error(e && e.stack || e); process.exit(2); });
