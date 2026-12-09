#!/usr/bin/env node
// "The smoke block fails on the pre-fix chart.js" (jubilant-bassoon docs/CC-CMD-2026-12-08-chart-stroke-var-unresolved.md, done condition 3), as an artifact and not a sentence.
//
// The client's smoke block A766 (25 labels) and this laboratory's pixel probe (16 labels) are run on a copy of the client tree whose src/utils/chart.js is the text the client had BEFORE the fix
// (`git show <pre>:src/utils/chart.js`), everything else as committed: the fixed smoke.js, the fixed field.js (the win-probability call without `colors`), the page. The copy is a directory of links into
// the client's tree except those two files, as in outbox/chart-stroke-mutation-2026-12-09.mjs.
//
// DECLARED BEFORE THE RUN, from the pre-fix text read against the block (chart.js then had token() and chartTheme() and no resolveStroke; its series line was `stroke: colors[i - 1] || theme.ink,`):
//   smoke red  A766/C1 .. A766/C21 (21), A766/P, A766/S1, A766 (the coverage label): 24. The block cuts three pieces from chart.js and resolveStroke is not there, so no case can run and the property list
//              cannot; S1 pins the call; the coverage label counts executed cases. A766/W1 stays green: field.js here is the fixed one. Nothing else red, and 1329 labels in all (1305 pass, 24 fail).
//   probe red  S1, P1, P2, P3, P4, P10, P11, P12 (8 of 16): the `var(` strings drawn raw, which a canvas ignores. S2 is green because the fixed field.js passes no colours to that call.
//   exit codes smoke 1, probe 1.
// An observed set that differs from this in either direction is a MISMATCH, not a pass.
//
//   node outbox/chart-stroke-prefix-smoke-2026-12-09.mjs [--client DIR] [--pre SHA] [--out PREFIX]      (CHROMIUM_PATH as for the probe)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = path.resolve(opt('--client', '/home/user/jubilant-bassoon'));
const PRE = opt('--pre', 'bc816cd6');
const OUT = opt('--out', '');
const PROBE = path.join(HERE, 'chart-stroke-probe-2026-12-08.mjs');
const CHROMIUM = process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : '');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const git = (...a) => execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');

const SMOKE_RED = [...Array.from({ length: 21 }, (_, i) => `A766/C${i + 1}`), 'A766/P', 'A766/S1', 'A766'].sort();
const PROBE_RED = ['S1', 'P1', 'P2', 'P3', 'P4', 'P10', 'P11', 'P12'].sort();

const preChart = git('show', `${PRE}:src/utils/chart.js`);
const fixedChart = fs.readFileSync(path.join(CLIENT, 'src/utils/chart.js'), 'utf8');
if (preChart === fixedChart) { console.error('ABORT: the pre-fix chart.js is the same text as the one on disk, so nothing would be tested'); process.exit(3); }
if (/function resolveStroke\(/.test(preChart)) { console.error(`ABORT: ${PRE}:src/utils/chart.js already holds resolveStroke, so it is not the pre-fix text`); process.exit(3); }
if (!/stroke: colors\[i - 1\] \|\| theme\.ink,/.test(preChart)) { console.error(`ABORT: ${PRE}:src/utils/chart.js does not hold the pre-fix series line`); process.exit(3); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chart-prefix-'));
for (const name of fs.readdirSync(CLIENT)) { if (['.git', 'src'].includes(name)) continue; fs.symlinkSync(path.join(CLIENT, name), path.join(dir, name)); }
const srcReal = path.join(CLIENT, 'src');
fs.mkdirSync(path.join(dir, 'src', 'utils'), { recursive: true });
for (const n of fs.readdirSync(srcReal)) if (n !== 'utils') fs.symlinkSync(path.join(srcReal, n), path.join(dir, 'src', n));
for (const n of fs.readdirSync(path.join(srcReal, 'utils'))) if (n !== 'chart.js') fs.symlinkSync(path.join(srcReal, 'utils', n), path.join(dir, 'src', 'utils', n));
fs.writeFileSync(path.join(dir, 'src', 'utils', 'chart.js'), preChart);
// smoke.js is read through __dirname-relative requires in places, so it is a real file in the copy, not a link
fs.rmSync(path.join(dir, 'smoke.js'), { force: true });
fs.writeFileSync(path.join(dir, 'smoke.js'), fs.readFileSync(path.join(CLIENT, 'smoke.js'), 'utf8'));

const sm = spawnSync(process.execPath, ['smoke.js', 'index.html'], { cwd: dir, encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 28 });
const smLines = strip(`${sm.stdout}\n${sm.stderr}`).split('\n');
const smRed = [...new Set(smLines.filter((l) => /^\s*❌/.test(l)).map((l) => { const t = l.replace(/^\s*❌\s*/, ''); const i = t.indexOf(' — '); return (i < 0 ? t : t.slice(0, i)).trim(); }))].sort();
const smRedLines = smLines.filter((l) => /^\s*❌/.test(l)).length;
const smResults = (smLines.find((l) => /── Results:/.test(l)) || '(no results line)').trim();

const pr = spawnSync(process.execPath, [PROBE, '--client', dir, '--no-log'], { cwd: path.join(HERE, '..'), encoding: 'utf8', timeout: 170000, env: { ...process.env, ...(CHROMIUM ? { CHROMIUM_PATH: CHROMIUM } : {}) }, maxBuffer: 1 << 28 });
const prLines = strip(pr.stdout).split('\n');
const prLabels = {};
for (const l of prLines) { const x = /^\s+(C\d|S\d|P\d+)\s.*?\sdrew\s.*?\s{2}(PASS|FAIL|VOID)(?:\s{2}\(.*\))?\s*$/.exec(l); if (x) prLabels[x[1]] = x[2]; }
const prRed = Object.entries(prLabels).filter(([, v]) => v !== 'PASS').map(([k]) => k).sort();
const prVerdict = prLines.map((l) => l.trim()).filter(Boolean).pop() || '(no output)';
fs.rmSync(dir, { recursive: true, force: true });

const m = /── Results: (\d+) passed, (\d+) failed/.exec(smResults);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const smokeOk = same(smRed, SMOKE_RED) && !!m && Number(m[2]) === smRedLines && smRedLines === SMOKE_RED.length && sm.status === 1 && Number(m[1]) + Number(m[2]) === 1329;
const probeOk = same(prRed, PROBE_RED) && Object.keys(prLabels).length === 16 && pr.status === 1 && prVerdict === 'FAIL';

const out = [];
const say = (s) => { out.push(s); console.log(s); };
say(`chart-stroke pre-fix check: the client's smoke block A766 and the laboratory's pixel probe on a copy of the client tree whose src/utils/chart.js is ${PRE}:src/utils/chart.js`);
say(`client ${CLIENT} @ ${git('rev-parse', '--short', 'HEAD').trim()}; pre-fix chart.js ${preChart.length} bytes sha256[0:16] ${sha(preChart)}; fixed chart.js ${fixedChart.length} bytes sha256[0:16] ${sha(fixedChart)}; smoke.js ${sha(fs.readFileSync(path.join(CLIENT, 'smoke.js'), 'utf8'))}; probe ${sha(fs.readFileSync(PROBE, 'utf8'))}; this script ${sha(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'))}`);
say(`${smokeOk ? 'AS DECLARED' : 'MISMATCH   '}  smoke   ${smResults}; exit ${sm.status}`);
say(`             declared red (${SMOKE_RED.length}) A766/C1 .. A766/C21, A766/P, A766/S1, A766`);
say(`             observed red (${smRed.length}) ${smRed.join(', ')}`);
if (!same(smRed, SMOKE_RED)) say(`             missing from the observed [${SMOKE_RED.filter((x) => !smRed.includes(x)).join(', ')}]; extra in the observed [${smRed.filter((x) => !SMOKE_RED.includes(x)).join(', ')}]`);
say(`${probeOk ? 'AS DECLARED' : 'MISMATCH   '}  probe   ${Object.keys(prLabels).length} labels read; verdict ${prVerdict}; exit ${pr.status}`);
say(`             declared red (${PROBE_RED.length}) ${PROBE_RED.join(', ')}`);
say(`             observed red (${prRed.length}) ${prRed.join(', ')}   ${JSON.stringify(Object.fromEntries(prRed.map((k) => [k, prLabels[k]])))}`);
if (!same(prRed, PROBE_RED)) say(`             missing from the observed [${PROBE_RED.filter((x) => !prRed.includes(x)).join(', ')}]; extra in the observed [${prRed.filter((x) => !PROBE_RED.includes(x)).join(', ')}]`);
say(`coverage: 1 pre-fix text (${PRE}) run through 2 checks; the smoke block's ${m ? Number(m[1]) + Number(m[2]) : '?'} labels and the probe's ${Object.keys(prLabels).length} labels read; not covered: any other pre-fix state of chart.js, WebKit and Firefox`);
say(`${smokeOk && probeOk ? 'RESULT' : 'FAIL  '}  both checks fail on the pre-fix chart.js as declared: ${smokeOk && probeOk}`);
if (OUT) fs.writeFileSync(`${OUT}.txt`, out.join('\n') + '\n');
process.exit(smokeOk && probeOk ? 0 : 1);
