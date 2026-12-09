#!/usr/bin/env node
// Task 5, done condition of docs/CC-CMD-2026-12-07-ratchet-before-push.md (jubilant-bassoon): "`node scripts/check-absence-collapse.mjs --tracked` on both repos reproduces both baselines (or the re-measured
// ones are committed with the difference named)". "reproduces" is equality of the flagged and suppressed sites, not "not above", which is all the ratchet's own `ratchet OK` says. This script reads the equality.
//
//   CLIENT=<jubilant-bassoon checkout> RELAY=<field-relay-nba checkout> node outbox/ratchet-tracked-baseline-compare-2026-12-09.mjs [--out <file>]      (no network; clones under the system temp directory only)
//
// Fresh clones of the two COMMITTED HEADs (the client must have committed `--tracked`). On each clone, `scripts/check-absence-collapse.mjs . ../field-relay-nba --tracked --json` (the --json output is the
// scanner's own record of every site; nothing here re-implements the scanner's matching) is compared, as a multiset of `<path> :: <text>` per (repo, flagged|suppressed, op), with the two committed baselines
// `docs/absence-collapse-baseline.json` (client) and `../field-relay-nba/docs/absence-collapse-baseline.json` (relay).
//
// THE CONTROL (Rule 90: a comparison that has only ever read "equal" has proven nothing). The same comparison is repeated after ONE line is appended to a tracked client file: `const zz = JSON.parse(localStorage.getItem('zz')) || [];`
// (an outside read collapsed to `|| []`, the shape the classifier flags, as in the proof harness of this date, whose fixture is `JSON.parse(localStorage.getItem('zz'))` followed by the collapse).
// Declared: exactly one group differs, (jubilant-bassoon, flagged, `|| []`), run 14 against baseline 13, and the one site only in the run is that line's. If the control showed no difference the clean "equal" would mean nothing.
//
// Exit 0 only if the clean comparison is equal in every group and the control reads as declared. The coverage line (Rule 91) is the last line of the output.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const CLIENT_SRC = path.resolve(process.env.CLIENT || '/home/user/jubilant-bassoon');
const RELAY_SRC = path.resolve(process.env.RELAY || '/home/user/field-relay-nba');
const argv = process.argv.slice(2);
const OUT = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : null;
const sh = (cwd, cmd, args, o = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 240000, maxBuffer: 256 * 1024 * 1024, ...o });
const must = (r, what) => { if (r.status !== 0) { console.error(`SETUP FAILED: ${what}\n${(r.stdout || '') + (r.stderr || '')}`); process.exit(2); } return r; };
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-'));
process.on('exit', () => { if (!process.env.KEEP) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* nothing to do */ } } });
const C = path.join(TMP, 'jubilant-bassoon');
const R = path.join(TMP, 'field-relay-nba');
must(sh(TMP, 'git', ['clone', '-q', CLIENT_SRC, C]), 'client clone');
must(sh(TMP, 'git', ['clone', '-q', RELAY_SRC, R]), 'relay clone');
const head = (d) => must(sh(d, 'git', ['rev-parse', '--short', 'HEAD']), 'rev-parse').stdout.trim();
if (!fs.readFileSync(path.join(C, 'scripts', 'check-absence-collapse.mjs'), 'utf8').includes("args.includes('--tracked')")) {
  console.error('ABORT: the client clone does not carry --tracked (commit it first: this reads the committed HEAD)'); process.exit(3);
}

const siteKey = (s) => `${s.at.replace(/:\d+$/, '')} :: ${s.text}`;
function runSites() {
  const r = sh(C, 'node', ['scripts/check-absence-collapse.mjs', '.', '../field-relay-nba', '--tracked', '--json']);
  const out = (r.stdout || '') + (r.stderr || '');
  const start = out.indexOf('\n{\n') + 1;
  const end = out.indexOf('\n}\n', start) + 2;
  if (start < 1 || end < 2) { console.error(`no JSON object in the scanner's output (exit ${r.status}):\n${out.slice(0, 600)}`); process.exit(2); }
  const j = JSON.parse(out.slice(start, end));
  const m = new Map();
  for (const kind of ['flagged', 'suppressed']) {
    for (const s of j[kind]) {
      const g = `${s.repo} ${kind} ${s.op}`;
      if (!m.has(g)) m.set(g, new Map());
      const c = m.get(g); const k = siteKey(s);
      c.set(k, (c.get(k) || 0) + 1);
    }
  }
  return m;
}
function baselineSites(file) {
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  const m = new Map();
  for (const [repo, v] of Object.entries(b.repos)) {
    for (const kind of ['flagged', 'suppressed']) {
      for (const [op, list] of Object.entries(v[kind] || {})) {
        const g = `${repo} ${kind} ${op}`;
        if (!m.has(g)) m.set(g, new Map());
        const c = m.get(g);
        for (const e of list) c.set(e, (c.get(e) || 0) + 1);
      }
    }
  }
  return { m, written: b.written, heads: b.heads };
}
const bc = baselineSites(path.join(C, 'docs', 'absence-collapse-baseline.json'));
const br = baselineSites(path.join(R, 'docs', 'absence-collapse-baseline.json'));
const base = new Map([...bc.m, ...br.m]);
const total = (m) => [...m.values()].reduce((a, c) => a + [...c.values()].reduce((x, y) => x + y, 0), 0);
const sub = (a, b) => { const out = []; for (const [k, n] of a) { const d = n - (b.get(k) || 0); if (d > 0) out.push(k); } return out; };

function compare(label, run) {
  const groups = new Set([...run.keys(), ...base.keys()]);
  const diffs = [];
  for (const g of [...groups].sort()) {
    const r = run.get(g) || new Map(); const b = base.get(g) || new Map();
    const onlyRun = sub(r, b); const onlyBase = sub(b, r);
    if (onlyRun.length || onlyBase.length) {
      diffs.push({ g, run: [...r.values()].reduce((x, y) => x + y, 0), base: [...b.values()].reduce((x, y) => x + y, 0), onlyRun, onlyBase });
    }
  }
  say(`## ${label}`);
  say(`groups compared (repo x flagged|suppressed x op): ${groups.size}   groups differing: ${diffs.length}   sites in the run: ${total(run)}   sites in the two baselines: ${total(base)}`);
  for (const d of diffs) say(`  DIFF ${d.g}: run ${d.run}, baseline ${d.base}; only in the run: ${d.onlyRun.map((x) => x.slice(0, 90)).join(' | ') || '(none)'}; only in the baseline: ${d.onlyBase.map((x) => x.slice(0, 90)).join(' | ') || '(none)'}`);
  return { groups: groups.size, diffs, sites: total(run) };
}

say(`# ratchet --tracked reproduces the baselines, site by site: fresh clones of the committed HEADs (client ${head(C)}, relay ${head(R)}), ${new Date().toISOString()}`);
say(`baselines: client written ${bc.written}, heads ${JSON.stringify(bc.heads)}; relay written ${br.written}, heads ${JSON.stringify(br.heads)}`);
say('');
const clean = compare('fresh clones, --tracked', runSites());
const cleanOk = clean.diffs.length === 0 && clean.sites === total(base);

say('');
const CTRL_FILE = path.join(C, 'smoke.js');
const before = fs.readFileSync(CTRL_FILE, 'utf8');
const tracked = sh(C, 'git', ['ls-files', '--error-unmatch', 'smoke.js']).status === 0;
const CTRL_LINE = `const zz = JSON.parse(localStorage.getItem('zz')) ${'|'}${'| []'};`;
fs.writeFileSync(CTRL_FILE, `${before}${before.endsWith('\n') ? '' : '\n'}${CTRL_LINE}\n`);
const ctrl = compare(`control: one line \`${CTRL_LINE}\` appended to the tracked file smoke.js of the client clone`, runSites());
const d0 = ctrl.diffs[0];
const ctrlOk = tracked && ctrl.diffs.length === 1 && d0.g === 'jubilant-bassoon flagged || []' && d0.run === d0.base + 1
  && d0.onlyRun.length === 1 && d0.onlyRun[0].includes(CTRL_LINE) && d0.onlyBase.length === 0;
say(`control read as declared (smoke.js is tracked: ${tracked}; exactly one group differs, (jubilant-bassoon, flagged, \`|| []\`), run one above the baseline, the one site only in the run being the appended line): ${ctrlOk ? 'yes' : 'NO'}`);

say('');
const ok = cleanOk && ctrlOk;
say(`verdict: ${ok ? '--tracked reproduces both baselines site for site on fresh clones; the comparison can see a one-site difference when there is one' : 'NOT AS DECLARED'}`);
say(`coverage: ${clean.groups} groups and ${clean.sites} sites compared against ${total(base)} baseline sites, one fresh clone of each repository at its committed HEAD, one clean comparison and one control; the sites are the scanner's own --json record, so a defect in the matcher is not what this reads; a runner's clone is what the fresh clones stand in for`);
if (OUT) fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
process.exit(ok ? 0 : 1);
