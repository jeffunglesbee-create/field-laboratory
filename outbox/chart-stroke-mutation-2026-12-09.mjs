#!/usr/bin/env node
// RULE 90 HARNESS for the chart-stroke fix: jubilant-bassoon `src/utils/chart.js` (resolveStroke) and the two checks that stand over it, the laboratory pixel probe
// (outbox/chart-stroke-probe-2026-12-08.mjs) and the client's smoke block A766. Spec: jubilant-bassoon docs/CC-CMD-2026-12-08-chart-stroke-var-unresolved.md, Task 1(b).
// LAB-FIRST-A: the proof lives here, the client keeps the fix and the smoke block.
//
// "An assertion is not trusted until it has failed on purpose." Each row changes ONE thing in a COPY of the client's FIXED text and runs BOTH checks on the copy:
//   (probe) `node outbox/chart-stroke-probe-2026-12-08.mjs --client <copy> --no-log`: the real chart.js bundled with the client's own esbuild, drawn in Chromium, its pixels read. A label is
//           C0, C1 (controls), S1, S2 (the two call sites in src/legacy/field.js) or P1..P12 (the enumerated pairs). A label is RED when its verdict is anything but PASS (FAIL or VOID).
//   (smoke) `node smoke.js index.html` in the copy: every label is red or green; A766/C1..C21, A766/P, A766/S1, A766/W1 and A766 (coverage) are the block's, and any other label that goes red counts.
// The copy is a directory whose entries are links into the client's tree, except the file a row mutates (and, for smoke.js, a copy, so __dirname is the copy). A row is AS DECLARED only if BOTH
// red sets are EXACTLY the declared ones: an extra red is as much a mismatch as a missing one. Every row must reach the probe's verdict and the smoke's `── Results` line, with the number of red
// lines equal to the failed count and the exit code 0 exactly when nothing failed (a row that crashed would otherwise read as "no red labels").
//
// THE RED SETS BELOW WERE WRITTEN BEFORE THE FIRST RUN, from the mechanism of each mutation read against the fixed text of resolveStroke, token and chartTheme; if the first run differs from them, its
// output is kept beside the final one (chart-stroke-mutation-first-run-2026-12-09.{txt,json}) and each difference is explained in the header of the amended file.
// Edited AFTER the sets were written and BEFORE any mutant ran, so before any red set could have been seen: the regex that reads a probe row (P10..P12 have one space after the id, and a row that is not PASS
// ends with its reason in brackets), the probe's working directory, and the default job count (2); the control row R0 was run once alone to prove that plumbing, and the probe once on the client tree.
// FIRST RUN (this file before this note, harness sha256[0:16] 9aff69506ad565ba): 13 of 13 rows as declared on both checks, kept as chart-stroke-mutation-first-run-2026-12-09.{txt,json}. The committed file
// differs from the one that ran by this note only; its own run is chart-stroke-mutation-2026-12-09.{txt,json} and reads the same.
// Two choices were made before the run and are stated here so the run cannot be blamed for them:
//   - a probe label is "red" when it is not PASS, because a stroke uPlot declines to draw (an undefined or empty stroke) can read VOID (under 20 line pixels) or black (FAIL) and the mechanism does not
//     say which; both are a line that is not the colour wanted.
//   - M5 and M9 declare NO red label for the probe. Its twelve pairs hold no `var(` that does not lead and no fallback that is itself a var(), so the probe cannot see these two mutants; the smoke
//     block's cases C14, C15, C20, C21 and the property list P are what see them. That is the reason the smoke block exists beside the probe, stated as a row and not as a comment.
//
// THE ANCHORS ARE ASSERTED: a mutation whose anchor is not found exactly once in its file, that changes nothing, or whose result no longer parses (chart.js: the client's esbuild) ABORTS the run
// (exit 3). "NOT CAUGHT" with no mutation applied would be worse than no test (Rule 90, corollary). The control row R0 (the client as committed) must be clean or nothing below means anything:
// the probe PASS on 16 of 16 labels and the smoke with 0 failed.
//
//   node outbox/chart-stroke-mutation-2026-12-09.mjs [--client DIR] [--tmp DIR] [--out PREFIX] [--only R0,M1] [--anchors-only] [--jobs N (default 2)]
//   Chromium: $CHROMIUM_PATH, else /opt/pw-browsers/chromium when it exists, else Playwright's own. Coverage is printed in the last lines (Rule 91): rows run of rows declared, anchors found
//   exactly once and applied of anchors needed, labels read per row. Exit 0 only if every row ran and behaved as declared.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = path.resolve(opt('--client', '/home/user/jubilant-bassoon'));
const TMP_ROOT = path.resolve(opt('--tmp', path.join(os.tmpdir(), 'chart-stroke-mutants')));
const OUT = opt('--out', '');
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const JOBS = Math.max(1, Number(opt('--jobs', '2')));
const ANCHORS_ONLY = args.includes('--anchors-only');
const PROBE = path.join(HERE, 'chart-stroke-probe-2026-12-08.mjs');
const CHROMIUM = process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : '');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const harnessSha = sha(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'));
const git = (...a) => { try { return execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim(); } catch (e) { return `unreadable (${String(e.message).split('\n')[0]})`; } };
const esbuild = createRequire(path.join(CLIENT, 'package.json'))('esbuild');

// the client's files this harness reads: the fixed text every row starts from
const FILE = { chart: 'src/utils/chart.js', field: 'src/legacy/field.js', page: 'index.html', smoke: 'smoke.js' };
const text = Object.fromEntries(Object.entries(FILE).map(([k, f]) => [k, fs.readFileSync(path.join(CLIENT, f), 'utf8')]));

// ── the anchors, as the FIXED chart.js and the page have them (every one must occur exactly once in its file) ────────────────────────────────────
const A = {
  STROKE: 'stroke: resolveStroke(colors[i - 1], theme),',
  TOKEN: 'return token(m[1], m[2] ? resolveStroke(m[2], theme) : theme.ink);',
  NOMATCH: 'if (!m) return theme.ink;',
  LEAD: 'if (!/var\\(/i.test(s)) return entry;',
  EMPTY: "  if (s === '') return theme.ink;\n",
  NONSTR: "if (typeof entry !== 'string') return entry || theme.ink;",
  INK: "ink:   token('--white', '#f2f2f2'),",
  WPCALL: "{ height: 28, range: [0, 1],\n                  labels: ['home win probability'] });",
};
const edit = (file, find, repl) => ({ file, find, repl });
const smokeRed = (...ids) => ids.map((i) => `A766/${i}`);

// ── the rows: the red set of each, for each check, is declared here before any run ──────────────────────────────────────────────────────────────────
const ROWS = [
  { id: 'R0', what: 'control: the client as committed', edits: [], probe: [], smoke: [] },
  { id: 'M1', what: 'resolution removed: the series stroke is `colors[i - 1] || theme.ink` again (the pre-fix line)',
    edits: [edit('chart', A.STROKE, 'stroke: colors[i - 1] || theme.ink,')],
    probe: ['S1', 'P1', 'P2', 'P3', 'P4', 'P10', 'P11', 'P12'], smoke: smokeRed('S1') },
  { id: 'M2', what: 'the token read is replaced by the fallback: the page is never asked, the written fallback (or theme.ink) is the answer',
    edits: [edit('chart', A.TOKEN, 'return m[2] ? resolveStroke(m[2], theme) : theme.ink;')],
    probe: ['P2'], smoke: smokeRed('C2', 'C14', 'C16', 'C17') },
  { id: 'M3', what: 'the written fallback is ignored: an undefined token always gives theme.ink',
    edits: [edit('chart', A.TOKEN, 'return token(m[1], theme.ink);')],
    probe: ['P3', 'P11'], smoke: smokeRed('C3', 'C12', 'C14', 'C15', 'C18', 'C21') },
  { id: 'M4', what: 'a var( string it cannot parse is let through raw instead of giving theme.ink',
    edits: [edit('chart', A.NOMATCH, 'if (!m) return entry;')],
    probe: ['P10'], smoke: smokeRed('C11', 'C20', 'P') },
  { id: 'M5', what: 'only a LEADING var( is looked for: a var( inside rgb(...) passes through raw (the probe has no such pair)',
    edits: [edit('chart', A.LEAD, 'if (!/^var\\(/i.test(s)) return entry;')],
    probe: [], smoke: smokeRed('C20', 'P') },
  { id: 'M6', what: 'the empty string no longer gives theme.ink (it is returned as it is)',
    edits: [edit('chart', A.EMPTY, '')],
    probe: ['P7'], smoke: smokeRed('C8') },
  { id: 'M7', what: 'nothing, null and undefined no longer give theme.ink (a non-string is returned as it is)',
    edits: [edit('chart', A.NONSTR, "if (typeof entry !== 'string') return entry;")],
    probe: ['S2', 'P8', 'P9'], smoke: smokeRed('C9', 'C10') },
  { id: 'M8', what: 'theme.ink is hard-coded black instead of the page\'s --white',
    edits: [edit('chart', A.INK, "ink:   '#000000',")],
    probe: ['S2', 'P4', 'P7', 'P8', 'P9', 'P10', 'P12'], smoke: smokeRed('C4', 'C5', 'C8', 'C9', 'C10', 'C11', 'C13', 'C20') },
  { id: 'M9', what: 'the written fallback is used raw: a fallback that is itself a var() is not resolved (the probe has no such pair)',
    edits: [edit('chart', A.TOKEN, 'return token(m[1], m[2] ? m[2] : theme.ink);')],
    probe: [], smoke: smokeRed('C14', 'C15', 'C21', 'P') },
  { id: 'M10', what: "the win-probability call passes `colors: ['var(--c-live)']` again, in the source and the page alike (the fixed chart.js draws it in ink, so the probe stays green)",
    edits: [edit('field', A.WPCALL, "{ height: 28, range: [0, 1], colors: ['var(--c-live)'],\n                  labels: ['home win probability'] });"),
      edit('page', A.WPCALL, "{ height: 28, range: [0, 1], colors: ['var(--c-live)'],\n                  labels: ['home win probability'] });")],
    probe: [], smoke: smokeRed('W1') },
  { id: 'M11', what: 'an off-by-one: the series reads colors[i], not colors[i - 1]',
    edits: [edit('chart', A.STROKE, 'stroke: resolveStroke(colors[i], theme),')],
    probe: ['C0', 'C1', 'S1', 'P1', 'P2', 'P3', 'P5', 'P6', 'P11'], smoke: smokeRed('S1') },
  { id: 'M12', what: "theme.ink reads the wrong token (--whitex), so it is always the module's #f2f2f2 and never the page's --white",
    edits: [edit('chart', A.INK, "ink:   token('--whitex', '#f2f2f2'),")],
    probe: ['S2', 'P4', 'P7', 'P8', 'P9', 'P10'], smoke: smokeRed('C4', 'C8', 'C9', 'C10', 'C11', 'C20') },
].filter((r) => !ONLY || ONLY.has(r.id) || r.id === 'R0');

// ── apply: every anchor once, every edit changes the text, chart.js still parses ──────────────────────────────────────────────────────────────────────
const count = (hay, needle) => hay.split(needle).length - 1;
let anchorsNeeded = 0, anchorsOk = 0;
const apply = (row) => {
  const out = { ...text };
  const touched = new Set();
  for (const ed of row.edits) {
    anchorsNeeded++;
    const n = count(out[ed.file], ed.find);
    if (n !== 1) { console.error(`ABORT ${row.id}: the anchor occurs ${n} times in ${FILE[ed.file]} (must be exactly 1): ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    if (ed.repl === ed.find) { console.error(`ABORT ${row.id}: the edit changes nothing: ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    out[ed.file] = out[ed.file].replace(ed.find, () => ed.repl);
    touched.add(ed.file);
    anchorsOk++;
  }
  if (touched.has('chart')) {
    try { esbuild.transformSync(out.chart, { loader: 'js', format: 'esm' }); } catch (x) { console.error(`ABORT ${row.id}: the mutated chart.js no longer parses: ${String(x.message).split('\n').slice(0, 3).join(' | ')}`); process.exit(3); }
  }
  return { files: out, touched };
};
const mutated = new Map(ROWS.map((r) => [r.id, apply(r)]));
console.log(`anchors: ${anchorsOk} of ${anchorsNeeded} found exactly once and applied; ${ROWS.length} row(s)`);
if (ANCHORS_ONLY) process.exit(0);

// ── run: one directory per row, entries linked into the client's tree except the files the row changes ───────────────────────────────────────────
fs.mkdirSync(TMP_ROOT, { recursive: true });
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const smokeLabel = (line) => { const t = line.replace(/^\s*(✅|❌)\s*/, ''); const i = t.indexOf(' — '); return i < 0 ? t.trim() : t.slice(0, i).trim(); };
const linkDir = (src, dst, skip, replace) => {           // a real directory whose entries link to src's, except the names in `replace` (written from the map) and `skip`
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    if (skip.has(name)) continue;
    if (name in replace) continue;
    fs.symlinkSync(path.join(src, name), path.join(dst, name));
  }
};
const buildRow = (row) => {
  const dir = path.join(TMP_ROOT, `row-${row.id}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const m = mutated.get(row.id);
  const pageChanged = m.touched.has('page');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(CLIENT)) {
    if (name === '.git' || name === 'smoke.js' || name === 'src' || (name === 'index.html' && pageChanged)) continue;
    fs.symlinkSync(path.join(CLIENT, name), path.join(dir, name));
  }
  fs.writeFileSync(path.join(dir, 'smoke.js'), text.smoke);
  if (pageChanged) fs.writeFileSync(path.join(dir, 'index.html'), m.files.page);
  const srcReal = path.join(CLIENT, 'src');
  const subReal = new Set(['utils', ...(m.touched.has('field') ? ['legacy'] : [])]);
  linkDir(srcReal, path.join(dir, 'src'), subReal, {});
  linkDir(path.join(srcReal, 'utils'), path.join(dir, 'src', 'utils'), new Set(), { 'chart.js': 1 });
  fs.writeFileSync(path.join(dir, 'src', 'utils', 'chart.js'), m.files.chart);
  if (m.touched.has('field')) {
    linkDir(path.join(srcReal, 'legacy'), path.join(dir, 'src', 'legacy'), new Set(), { 'field.js': 1 });
    fs.writeFileSync(path.join(dir, 'src', 'legacy', 'field.js'), m.files.field);
  }
  return dir;
};
const exec = (cmd, argv, cwd, env, ms) => new Promise((resolve) => {
  const t0 = Date.now();
  const p = spawn(cmd, argv, { cwd, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => p.kill('SIGKILL'), ms);
  p.on('close', (code) => { clearTimeout(timer); resolve({ code, out: strip(out), err: strip(err), ms: Date.now() - t0 }); });
});
const runRow = async (row) => {
  const dir = buildRow(row);
  const [pr, sm] = await Promise.all([
    exec(process.execPath, [PROBE, '--client', dir, '--no-log'], path.join(HERE, '..'), CHROMIUM ? { CHROMIUM_PATH: CHROMIUM } : {}, 170000),
    exec(process.execPath, ['smoke.js', 'index.html'], dir, {}, 240000),
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
  const probeLabels = {};
  // a label's row reads `  <id> <what>  want <colour>  drew <what was drawn>  <VERDICT>` and, when the verdict is not PASS, ends `  (<why>)`; the id is padded to 3 so P10..P12 have one space after them
  for (const l of pr.out.split('\n')) { const x = /^\s+(C\d|S\d|P\d+)\s.*?\sdrew\s.*?\s{2}(PASS|FAIL|VOID)(?:\s{2}\(.*\))?\s*$/.exec(l); if (x) probeLabels[x[1]] = x[2]; }
  const probeVerdict = pr.out.split('\n').map((l) => l.trim()).filter(Boolean).pop() || '(no output)';
  const lines = (sm.out + '\n' + sm.err).split('\n');
  const red = lines.filter((l) => /^\s*❌/.test(l)).map(smokeLabel);
  const results = (lines.find((l) => /── Results:/.test(l)) || '(no results line)').trim();
  return { id: row.id, what: row.what,
    probe: { declared: [...row.probe].sort(), observed: Object.entries(probeLabels).filter(([, v]) => v !== 'PASS').map(([k]) => k).sort(), labels: Object.keys(probeLabels).length, verdict: probeVerdict, exit: pr.code, ms: pr.ms,
      detail: Object.fromEntries(Object.entries(probeLabels).filter(([, v]) => v !== 'PASS')), stderr: pr.err.split('\n').filter(Boolean).slice(0, 3).map((l) => l.slice(0, 160)) },
    smoke: { declared: [...row.smoke].sort(), observed: [...new Set(red)].sort(), failedLines: red.length, results, exit: sm.code, ms: sm.ms, tail: lines.filter((l) => /^\s*❌/.test(l)).slice(0, 8).map((l) => l.trim().slice(0, 200)) } };
};
const queue = [...ROWS]; const done = [];
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) { const row = queue.shift(); done.push(await runRow(row)); } }));
done.sort((a, b) => ROWS.findIndex((r) => r.id === a.id) - ROWS.findIndex((r) => r.id === b.id));

// ── report ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const lines = [];
const say = (s) => { lines.push(s); console.log(s); };
say('chart-stroke mutation harness (jubilant-bassoon src/utils/chart.js resolveStroke; the laboratory pixel probe and smoke A766 on each mutated copy)');
say(`client ${CLIENT} @ ${git('rev-parse', '--short', 'HEAD')} (${git('status', '--porcelain', '--', 'src/utils/chart.js', 'smoke.js', 'src/legacy/field.js') ? 'working tree changed against HEAD: chart.js, smoke.js or field.js is modified' : 'as committed'}); chart.js sha256[0:16] ${sha(text.chart)}; smoke.js ${sha(text.smoke)}; harness ${harnessSha}`);
say(`probe ${path.relative(path.join(HERE, '..'), PROBE)} sha256[0:16] ${sha(fs.readFileSync(PROBE, 'utf8'))}; Chromium ${CHROMIUM || "Playwright's own"}`);
const base = done.find((r) => r.id === 'R0');
const N0 = base ? (/(\d+) passed, (\d+) failed/.exec(base.smoke.results) || [])[1] : null;
let asDeclared = 0;
const probeLabelCount = base ? base.probe.labels : 0;
for (const r of done) {
  const pSame = JSON.stringify(r.probe.declared) === JSON.stringify(r.probe.observed);
  const sSame = JSON.stringify(r.smoke.declared) === JSON.stringify(r.smoke.observed);
  const mm = /── Results: (\d+) passed, (\d+) failed/.exec(r.smoke.results);
  const smokeCompletes = !!mm && Number(mm[2]) === r.smoke.failedLines && (r.smoke.exit === 0) === (r.smoke.failedLines === 0) && (N0 === null || String(Number(mm[1]) + Number(mm[2])) === String(Number(N0) + Number((/(\d+) failed/.exec(base.smoke.results) || [0, 0])[1])));
  const probeCompletes = r.probe.labels === 16 && ['PASS', 'FAIL', 'VOID', 'NOT JUDGED'].includes(r.probe.verdict) && [0, 1, 2].includes(r.probe.exit);
  const control = r.id === 'R0';
  const controlOk = !control || (r.probe.verdict === 'PASS' && r.probe.exit === 0 && r.probe.observed.length === 0 && r.smoke.exit === 0 && r.smoke.failedLines === 0);
  const ok = pSame && sSame && smokeCompletes && probeCompletes && controlOk;
  if (ok) asDeclared++;
  say(`${ok ? 'AS DECLARED' : 'MISMATCH   '}  ${r.id.padEnd(3)} ${r.what}`);
  say(`             probe declared red [${r.probe.declared.join(', ')}]`);
  say(`             probe observed red [${r.probe.observed.join(', ')}]   (${r.probe.labels} labels read; verdict ${r.probe.verdict}; exit ${r.probe.exit}; ${r.probe.ms} ms)${Object.keys(r.probe.detail).length ? '   not PASS: ' + JSON.stringify(r.probe.detail) : ''}`);
  say(`             smoke declared red [${r.smoke.declared.join(', ')}]`);
  say(`             smoke observed red [${r.smoke.observed.join(', ')}]   ${r.smoke.results}; exit ${r.smoke.exit}; ${r.smoke.ms} ms`);
  if (!probeCompletes) say(`             PROBE DID NOT COMPLETE AS A READING: ${r.probe.labels} of 16 labels, verdict '${r.probe.verdict}', exit ${r.probe.exit}, stderr ${JSON.stringify(r.probe.stderr)}`);
  if (!smokeCompletes) say(`             SMOKE DID NOT COMPLETE AS A READING: results line '${r.smoke.results}', ${r.smoke.failedLines} red line(s), exit ${r.smoke.exit}`);
  if (!pSame) say(`             probe: missing from the observed [${r.probe.declared.filter((x) => !r.probe.observed.includes(x)).join(', ')}]; extra in the observed [${r.probe.observed.filter((x) => !r.probe.declared.includes(x)).join(', ')}]`);
  if (!sSame) { say(`             smoke: missing from the observed [${r.smoke.declared.filter((x) => !r.smoke.observed.includes(x)).join(', ')}]; extra in the observed [${r.smoke.observed.filter((x) => !r.smoke.declared.includes(x)).join(', ')}]`); for (const t of r.smoke.tail) say(`               ${t}`); }
  if (control && !controlOk) say('             CONTROL NOT CLEAN: nothing below means anything');
}
const controlsClean = !!base && base.probe.verdict === 'PASS' && base.probe.observed.length === 0 && base.smoke.failedLines === 0 && base.smoke.exit === 0;
say(`coverage: ${done.length} of ${ROWS.length} rows run; anchors found exactly once and applied ${anchorsOk} of ${anchorsNeeded}; baseline ${controlsClean ? `clean (probe PASS on ${probeLabelCount} of 16 labels; smoke ${base.smoke.results.replace(/^── |[ ─]+$/g, '')})` : 'NOT CLEAN'}; each row ran two checks: the probe read ${probeLabelCount} labels and the smoke ${N0 === null ? 'n/a' : N0} labels`);
say('not covered: WebKit and Firefox (the probe is one engine); the deploy gate, which runs smoke on the committed tree and not on a mutant; any mutation outside src/utils/chart.js and the win-probability call');
say(`${asDeclared === ROWS.length ? 'RESULT' : 'FAIL  '}  ${asDeclared} of ${ROWS.length} rows as declared`);
if (OUT) {
  fs.writeFileSync(`${OUT}.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}.json`, JSON.stringify({ client: git('rev-parse', 'HEAD'), chartSha: sha(text.chart), smokeSha: sha(text.smoke), harnessSha, rows: done }, null, 2) + '\n');
}
process.exit(asDeclared === ROWS.length && anchorsOk === anchorsNeeded ? 0 : 1);
