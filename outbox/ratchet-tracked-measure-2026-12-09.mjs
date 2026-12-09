#!/usr/bin/env node
// Task 5(c) of docs/CC-CMD-2026-12-07-ratchet-before-push.md (jubilant-bassoon), "Decision 2026-12-09": measure first (Rule 100). "On a fresh clone of each repo, is the file set the walk reads equal to
// `git ls-files`? Print `walk` count and `ls-files` count and the difference by name."
//
//   CLIENT=<jubilant-bassoon checkout> RELAY=<field-relay-nba checkout> node outbox/ratchet-tracked-measure-2026-12-09.mjs [--out <file>]      (no network; clones under the system temp directory only)
//
// The clones are of the two repositories' COMMITTED HEADs, so the client must have committed `--tracked` first. Nothing under CLIENT or RELAY is written.
//
// THE TWO SETS, each from a tool other than the scanner's own code, so that a defect in the scanner's walk() or in scanReason() cannot hide inside the comparison:
//   walk set      `find -L . ( skipped names ) -prune -o -type f ( -name *.js -o -name *.mjs -o -name *.cjs ) ! -name check-absence-collapse.mjs -print0`   (find, following symlinks as the scanner's statSync does)
//   tracked set   `git ls-files -z`, then the same three rules applied by path component in this file (a skipped name at any depth, the scanner's own file name, the extension of the last component).
// The scanner's own counts are then read from its own output and must tie to those sets: the default run's `scanned N files` to the walk set, the `--tracked` run's `read N tracked files of M` to the tracked set.
//
// THE CONTROL (Rule 90: a comparison that has only ever read "no difference" has proven nothing). The same measurement is repeated after one untracked file is put in the client's src/ and one gitignored file in
// the relay's src/ (`.mutant-tree-demo/`, which the relay's .gitignore line `.mutant-*` ignores). Declared: the walk set gains exactly those two files and the tracked set gains nothing, the difference by name names
// them, and the scanner's default count rises by 2 while its `--tracked` count does not move. If the control showed no difference, the clean result above it would mean nothing and the exit status says so.
//
// Exit 0 only if: the clean difference is empty in both roots, the scanner's counts tie to the sets, and the control reads as declared. Coverage is printed in the output's own last line (Rule 91).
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
const outOf = (r) => (r.stdout || '') + (r.stderr || '');
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

const SKIP = ['node_modules', '.git', 'build', 'public', 'dist', 'obj', 'bin', '.wrangler'];
const SELF = 'check-absence-collapse.mjs';
const EXT = ['.js', '.mjs', '.cjs'];

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-'));
process.on('exit', () => { if (!process.env.KEEP) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* nothing to do */ } } });
const C = path.join(TMP, 'jubilant-bassoon');
const R = path.join(TMP, 'field-relay-nba');
must(sh(TMP, 'git', ['clone', '-q', CLIENT_SRC, C]), 'client clone');
must(sh(TMP, 'git', ['clone', '-q', RELAY_SRC, R]), 'relay clone');
const head = (d) => must(sh(d, 'git', ['rev-parse', '--short', 'HEAD']), 'rev-parse').stdout.trim();
if (!fs.readFileSync(path.join(C, 'scripts', 'check-absence-collapse.mjs'), 'utf8').includes("args.includes('--tracked')")) {
  console.error('ABORT: the client clone does not carry --tracked (commit it first: this measures the committed HEAD)'); process.exit(3);
}

function walkSet(dir) {
  const names = SKIP.flatMap((n, i) => (i === 0 ? ['-name', n] : ['-o', '-name', n]));
  const exts = EXT.flatMap((e, i) => (i === 0 ? ['-name', `*${e}`] : ['-o', '-name', `*${e}`]));
  const r = sh(dir, 'find', ['-L', '.', '(', ...names, ')', '-prune', '-o', '-type', 'f', '(', ...exts, ')', '!', '-name', SELF, '-print0'], { maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 && !r.stdout) { console.error(`find failed in ${dir}: ${r.stderr}`); process.exit(2); }
  return r.stdout.split('\0').filter(Boolean).map((p) => p.replace(/^\.\//, '')).sort();
}
function trackedSet(dir) {
  const listed = must(sh(dir, 'git', ['ls-files', '-z']), 'ls-files').stdout.split('\0').filter(Boolean);
  const inScope = listed.filter((rel) => {
    const parts = rel.split('/');
    if (parts.some((p) => SKIP.includes(p))) return false;
    const last = parts[parts.length - 1];
    if (last === SELF) return false;
    const dot = last.lastIndexOf('.');
    return dot >= 0 && EXT.includes(last.slice(dot));
  }).sort();
  return { listed: listed.length, inScope };
}
const minus = (a, b) => { const s = new Set(b); return a.filter((x) => !s.has(x)); };
const names = (xs) => (xs.length === 0 ? '(none)' : xs.slice(0, 8).join(', ') + (xs.length > 8 ? ` ... (${xs.length} in all)` : ''));

function measure(label) {
  say(`## ${label}`);
  const rows = [];
  for (const [root, dir] of [['.', C], ['../field-relay-nba', R]]) {
    const w = walkSet(dir); const t = trackedSet(dir);
    const onlyWalk = minus(w, t.inScope); const onlyTracked = minus(t.inScope, w);
    rows.push({ root, w, t, onlyWalk, onlyTracked });
    say(`${root.padEnd(18)} walk (find -L): ${w.length}   tracked in scope: ${t.inScope.length} of ${t.listed} listed   only in the walk: ${names(onlyWalk)}   only tracked: ${names(onlyTracked)}`);
  }
  const base = ['.', '../field-relay-nba'];
  const d = sh(C, 'node', ['scripts/check-absence-collapse.mjs', ...base]);
  const k = sh(C, 'node', ['scripts/check-absence-collapse.mjs', ...base, '--tracked']);
  const dm = outOf(d).match(/scanned (\d+) files across 2 root\(s\)/);
  const km = base.map((root) => outOf(k).match(new RegExp(`--tracked: read (\\d+) tracked files of (\\d+) under ${root.replace(/[.\/]/g, '\\$&')} `)));
  const scannerDefault = dm ? Number(dm[1]) : null;
  const scannerTracked = km.map((m) => (m ? { read: Number(m[1]), listed: Number(m[2]) } : null));
  say(`the scanner's own counts: default (the walk) scanned ${scannerDefault} files; --tracked read ${scannerTracked.map((x) => (x ? `${x.read} of ${x.listed}` : '?')).join(' and ')}`);
  const tie = scannerDefault === rows[0].w.length + rows[1].w.length
    && scannerTracked.every((x, i) => x && x.read === rows[i].t.inScope.length && x.listed === rows[i].t.listed);
  say(`ties to the sets above: ${tie ? 'yes' : 'NO'}   (default ${scannerDefault} vs ${rows[0].w.length} + ${rows[1].w.length}; --tracked vs the tracked sets)`);
  return { rows, scannerDefault, scannerTracked, tie };
}

say(`# ratchet --tracked, Task 5(c): the walk's file set against git's, on fresh clones of the committed HEADs (client ${head(C)}, relay ${head(R)}), ${new Date().toISOString()}`);
say('');
const clean = measure('fresh clones');
const cleanOk = clean.rows.every((r) => r.onlyWalk.length === 0 && r.onlyTracked.length === 0) && clean.tie;

say('');
const CTRL_C = 'src/zz_untracked_measure.js'; const CTRL_R = 'src/.mutant-tree-demo/index.js';
fs.writeFileSync(path.join(C, CTRL_C), '// an untracked file, not ignored\nexport const x = 1;\n');
fs.mkdirSync(path.join(R, 'src', '.mutant-tree-demo'), { recursive: true });
fs.writeFileSync(path.join(R, CTRL_R), '// a gitignored file\nexport const y = 2;\n');
const ign = sh(R, 'git', ['check-ignore', '-q', CTRL_R]).status === 0;
const stC = sh(C, 'git', ['status', '--porcelain']).stdout.trim().split('\n').filter(Boolean);
const stR = sh(R, 'git', ['status', '--porcelain']).stdout.trim().split('\n').filter(Boolean);
const setupOk = ign && stC.length === 1 && stC[0].startsWith('?? ') && stR.length === 0;
say(`control set-up: ${CTRL_C} untracked in the client (git status: ${JSON.stringify(stC)}), ${CTRL_R} ignored in the relay (check-ignore ${ign ? 'says ignored' : 'SAYS NOT IGNORED'}; git status: ${JSON.stringify(stR)})`);
const ctrl = measure('control: one untracked file in the client, one gitignored file in the relay');
const ctrlOk = setupOk
  && ctrl.rows[0].onlyWalk.join() === CTRL_C && ctrl.rows[0].onlyTracked.length === 0
  && ctrl.rows[1].onlyWalk.join() === CTRL_R && ctrl.rows[1].onlyTracked.length === 0
  && ctrl.scannerDefault === clean.scannerDefault + 2
  && ctrl.scannerTracked.every((x, i) => x && x.read === clean.scannerTracked[i].read) && ctrl.tie;
say(`control read as declared (the walk gains exactly those two files, the tracked sets and the --tracked counts do not move, the default count rises by 2): ${ctrlOk ? 'yes' : 'NO'}`);

say('');
const ok = cleanOk && ctrlOk;
say(`verdict: ${ok ? 'the walk reads exactly what git tracks, on fresh clones; the comparison can see a difference when there is one' : 'NOT AS DECLARED'}`);
say(`coverage: 2 roots, 1 clean measurement and 1 control each, one fresh clone of each repository at its committed HEAD; the walk set is find's, not the scanner's; a clone made by a runner is what this stands in for, a working tree that has been used (untracked or ignored files) is what the control stands in for`);
if (OUT) fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
process.exit(ok ? 0 : 1);
