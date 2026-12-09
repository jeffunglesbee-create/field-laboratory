#!/usr/bin/env node
// Proof for `--tracked` in the client's scripts/check-absence-collapse.mjs and in the three places that invoke the Rule 99 ratchet
// (docs/CC-CMD-2026-12-07-ratchet-before-push.md in jubilant-bassoon: "Decision 2026-12-09" and its Task 5). Rule 90: the option is trusted only for what its mutants turned red.
//
//   CLIENT=<jubilant-bassoon checkout> RELAY=<field-relay-nba checkout> node outbox/ratchet-tracked-mutation-2026-12-09.mjs [--out <proof file>]      (no network; clones under the system temp directory only)
//
// WHAT IT BUILDS. In a temp directory: `remote.git` (a bare clone of the client), `jubilant-bassoon` (a clone of it; the WORKING-TREE copies of scripts/check-absence-collapse.mjs and scripts/pre-push are
// committed on top, so the clone's tree is clean and the files under test are the ones in the checkout) and `field-relay-nba` (a clone of the relay). The directory names matter: the ratchet names a repo by its
// directory, and `--require` names the relay's. Nothing under CLIENT or RELAY is written; every mutant is an edit of a copy inside the clones. The arguments the scenarios pass are READ OUT OF THE HOOK'S OWN TEXT
// (the continued lines after `node scripts/check-absence-collapse.mjs`), so the harness runs what scripts/pre-push runs, not a copy of it.
//
// PREMISES (Rule 100), each with the one command that would refute it, run by this file before anything depends on it:
//   P1 the relay's .gitignore ignores `.mutant-*`            `git check-ignore -q src/.mutant-tree-demo/index.js` in the relay clone (setup of SB, SD, SE aborts otherwise)
//   P2 a scratch tree really is a violation to the walk       the three "walk controls" W1 to W3: the same tree, the same invocation WITHOUT `--tracked`, must be refused. Without them an exit 0 under --tracked proves nothing.
//   P3 `git ls-files --others` lists ignored files too        measured on a scratch repository 2026-12-09 (lists the ignored `ign/c.js`); T5's declared set below depends on it, and SB's result under T5 re-measures it.
//   P4 walk and tracked read the same files on clean clones   SH, and SA's independent recount from `git ls-files -z` with a second, separately written filter.
//
// SCENARIOS. Each runs the hook's own invocation (with `--tracked`) from the client clone, after a reset of both clones to their base commits.
//   SA clean clones                               -> exit 0, `ratchet OK`, a `--tracked: read N tracked files of M under <root>` line for each root whose parts add up to M, and N, M equal to an independent recount.
//   SB (T1)  gitignored tree holding a violation in the relay's src/ (a copy of src/index.js at src/.mutant-tree-demo/, the 2026-12-08 demo's own scenario 2)   -> exit 0, `ratchet OK`.
//   SC (T1c) the same in the client (a copy of src/legacy/field.js in an ignored src/.mutant-client-demo/)                                                      -> exit 0, `ratchet OK`.
//   SD (T2)  a TRACKED violating file in the relay's src/ beside the ignored tree of SB   -> exit 1, `RATCHET FAILED: field-relay-nba flagged [|| []]`, the tracked file named, the ignored tree NOT named.
//   SE (T3)  a violating file force-added inside src/.mutant-forced/ (a directory the ignore pattern matches)   -> exit 1, the same rise line, that file named.
//   SF (T7)  the relay root is not a git work tree (its .git moved aside)   -> exit 1, `RATCHET NOT EVALUATED`, `ls-files` and the root named, no `ratchet OK`. The no-fallback row.
//   SG (T8)  an UNTRACKED, not ignored violating file in the client's src/   -> exit 0, `ratchet OK`: what git does not track is not read. The owner's decision, pinned.
//   SH (T9)  clean clones, `--json` with and without `--tracked`   -> equal filesScanned and equal flagged and suppressed lists.
//   SI (D1)  the DEFAULT invocation (the hook's, without `--tracked`) prints what the script printed before this change   -> the script as it was at client 31b718cc (`git show`, its sha256 checked before
//            anything runs) and the script under test give byte-identical stdout, stderr and exit status in three states: clean (exit 0, `ratchet OK`), clean with `--json`, and with SB's ignored tree in the
//            relay (exit 1, `RATCHET FAILED: field-relay-nba`: the walk reads it, both scripts). The CC-CMD's Task 5(a): "the default behaviour for other callers is unchanged".
//   SJ (R1)  the CI step's FIRST command, `node scripts/mutate-absence-collapse-ratchet.mjs ../field-relay-nba`, run in the client clone   -> exit 0, `baseline run: ratchet OK`, at least 7 `caught` lines, no
//            `NOT CAUGHT`, no `NOT APPLIED`. Found 2026-12-09 on the first version of this change: M3a ("the walker reads no files") read NOT CAUGHT because the tracked self-test ran on every invocation and
//            answered before RATCHET NOT EVALUATED could. The hook does not run this command; CI does, so a push of that version would have gone red after it landed.
//   WALK CONTROLS (not scenarios; run once on the unmutated script): W1 = SB's tree, W2 = SC's tree, W3 = SG's file, each under the walk (no --tracked) -> exit non-zero and `RATCHET FAILED`.
//
// MUTANTS of the script, each an edit of the clone's copy (the anchor must occur exactly once and change the text, or the harness ABORTS before anything is cloned). The scenarios each must turn red are DECLARED
// here, from the predicates above and the code, BEFORE the first run, and compared EXACTLY:
//   T4  the option is accepted and ignored, so the walk is used            -> SA (no coverage line), SB, SC (the tree is read), SD (the walk names the ignored tree), SF (a plain directory walks fine, exit 0), SG (the untracked file is read).
//                                                                             Green: SE (the walk reads the forced file too), SH (both runs are the walk).
//   T5  `ls-files` replaced by `ls-files --others`                         -> SA, SB, SC, SD, SE, SG, SH: tracked files are not listed, so the --require of each root misses, NOT EVALUATED, exit 1 (SH: filesScanned 0). Green: SF (git still fails on the plain
//                                                                             directory and says `ls-files`).
//   T6  the second root is given the first root's list                     -> all eight: the relay's --require misses in every one; SF too, because the relay is never listed, so the message has no `ls-files`.
//   T11 `ls-files --cached --others --exclude-standard` (tracked plus untracked-not-ignored, the OTHER design)   -> SG only (the untracked file is read). SB, SC stay green: the exclude rules apply.
//   T12 the coverage line is not printed                                   -> SA only.
//   T13 a root git cannot list falls back to the directory walk           -> SF only (the plain directory walks, exit 0).
//   DM1 the tracked self-test runs on every invocation (the first version of the change)   -> SI (one added line, `tracked self-test: 27/27 cases`, in the default output), SJ (M3a NOT CAUGHT).
//                                                                             Green: SA to SH (they all pass `--tracked`, which runs the self-test anyway).
//   E1  EQUIVALENT: maxBuffer 256 MiB to 128 MiB                           -> none; declared so that "not caught" is a statement.
//   (T4 to T13 leave SI and SJ green: none of them touches the default path or the CI harness's own invocation, which carries no `--tracked`.)
//   (The CC-CMD's one-line sets for T4 to T6 said "T1", "T2" and "the second root's scenario". Reading the predicates above before the first run shows each is wider: SD asserts the ignored tree is not named, so
//   T4 turns it red as well; T5 lists no tracked file, so every scenario that needs one turns red; the --require of every root gates every scenario, so T6 turns all eight red. The sets above are the ones compared.)
//
// MUTANTS caught by the script's own self-test (F1 to F6; every invocation runs it first): each must exit 1, print `TRACKED SELF-TEST FAILED` and name the case below.
//   F1 scanReason ignores the skipped-directory rule      -> scanReason("node_modules/x/index.js") is dir
//   F2 scanReason ignores the extension rule              -> scanReason("src/d.ts") is ext
//   F3 scanReason ignores the scanner's own name          -> scanReason("check-absence-collapse.mjs") is self
//   F4 parseLsFiles splits on a newline, not a NUL        -> parseLsFiles splits on NUL
//   F5 the partition drops the scanner-itself count       -> every listed file is read or has exactly one reason
//   F6 walk() reads the scanner's own name (the OTHER filter drifts)  -> walk() over a real tree reads exactly the files scanReason() lets through
//
// THE THREE INVOCATIONS (the CC-CMD's task 5(b): "they must stay the same invocation apart from the roots' paths"). Read out of the working-tree files, the relay path normalised, and compared token for token:
//   I1 scripts/pre-push, deploy-gate.yml and smoke-and-verify.yml carry one token list, and it holds `--tracked`.  Mutants: IM1 `--tracked` dropped from the hook, IM2 from deploy-gate.yml, IM3 from
//   smoke-and-verify.yml, IM4 smoke-and-verify.yml's `--require=field-relay-nba/src/index.js` altered  -> each turns I1 red.
//
// THE HOOK, WITH REAL PUSHES (each a `git push` from the clone to the bare repository; the proof is the bare repository's refs):
//   HK1 clean trees                                         -> exit 0, the ref is created, `ratchet OK`, and the hook's output carries the `--tracked: read` line.
//   HK2 the ignored tree of SB in the relay                  -> exit 0, the ref is created, `ratchet OK`. The push of 1fc2104, which the hook refused on 2026-12-08, is this shape.
//   HK3 the ignored tree of SC in the client                 -> exit 0, the ref is created, `ratchet OK`.
//   HK4 a branch that adds one `|| []` beside an outside read in src/legacy/field.js, with the relay's ignored tree present  -> exit non-zero, `RATCHET FAILED: jubilant-bassoon flagged [|| []]`,
//        the ref absent, and the ignored tree not named.
//   H12 `--tracked` dropped from the hook's invocation       -> HK1 (no coverage line), HK2, HK3 (the tree is read), HK4 (the walk names the tree): all four.
//
// RUN HISTORY (2026-12-09; the first two outputs are kept in outbox/ratchet-tracked-mutation-first-runs-2026-12-09.txt, this file's proof is the last run):
//   run 1  ABORT in the mutants section, before any mutant result: SC's setup required an empty `git status` in the client clone, and a mutant's edit of a tracked script is itself a status line. The check
//          is now scoped to the tree's own path, and `git check-ignore` is asked as well. The controls (W1 to W3, SA to SH) had read as declared.
//   run 2  every row as declared on the FIRST version of the script. Then the CI step's own first command, run by hand in a throwaway clone, read M3a NOT CAUGHT on that version (see SJ). The script was
//          changed (the tracked self-test runs only with `--tracked` or `--self-test`), and rows SI, SJ and mutant DM1 were added so that the defect, and its absence, are rows of this proof.
//   run 3  the proof file: the script as committed.
//
// Coverage is printed in the proof's own last lines (Rule 91).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const CLIENT_SRC = path.resolve(process.env.CLIENT || '/home/user/jubilant-bassoon');
const RELAY_SRC = path.resolve(process.env.RELAY || '/home/user/field-relay-nba');
const argv = process.argv.slice(2);
const OUT = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : null;
const count = (s, n) => (n === '' ? 0 : s.split(n).length - 1);
const sh = (cwd, cmd, args, o = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 240000, maxBuffer: 256 * 1024 * 1024, ...o });
const git = (cwd, ...a) => sh(cwd, 'git', a);
const must = (r, what) => { if (r.status !== 0) { console.error(`SETUP FAILED: ${what}\n${(r.stdout || '') + (r.stderr || '')}`); process.exit(2); } return r; };
const outOf = (r) => (r.stdout || '') + (r.stderr || '');
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const UNDER = ['scripts/check-absence-collapse.mjs', 'scripts/pre-push'];
const WF = { deploy: '.github/workflows/deploy-gate.yml', smoke: '.github/workflows/smoke-and-verify.yml' };
const read = (f) => fs.readFileSync(path.join(CLIENT_SRC, f), 'utf8');
const SCRIPT = read(UNDER[0]);
const HOOK = read(UNDER[1]);
const TEXTS = { hook: HOOK, deploy: read(WF.deploy), smoke: read(WF.smoke) };
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// SI compares the script under test with the script as it was before this change (client 31b718cc), read out of the client's own history and checked against its sha256 before anything runs
const BEFORE_REF = '31b718cc';
const BEFORE_SHA = 'e90ca85c1f4ec3036910d7c9402e51917dfc6196df9807d8e6627586917bd4a6';
const beforeShow = spawnSync('git', ['-C', CLIENT_SRC, 'show', `${BEFORE_REF}:${UNDER[0]}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (beforeShow.status !== 0 || sha256(beforeShow.stdout) !== BEFORE_SHA) {
  console.error(`ABORT: ${UNDER[0]} at ${BEFORE_REF} is not the script this proof compares against (sha256 ${beforeShow.status === 0 ? sha256(beforeShow.stdout) : 'unreadable'}, wanted ${BEFORE_SHA})`);
  process.exit(3);
}
const SCRIPT_BEFORE = beforeShow.stdout;

// The violation lines are assembled, so no file of mine carries the pattern whole.
const COLLAPSE_LINE = `export async function f(res) { return await res.json() ${'|'}${'| []'}; }\n`;
const FIX_READ = "JSON.parse(localStorage.getItem('zz'))";
const FIX_COLLAPSE = `${'|'}${'| []'}`;
const TREE = '.mutant-tree-demo';

const SCRIPT_MUTANTS = [
  { id: 'T4', what: 'the option is accepted and ignored, so the walk is used', edit: ["const tracked = args.includes('--tracked');", 'const tracked = false;'], declared: ['SA', 'SB', 'SC', 'SD', 'SF', 'SG'] },
  { id: 'T5', what: 'ls-files replaced by ls-files --others', edit: ["['-C', abs, 'ls-files', '-z']", "['-C', abs, 'ls-files', '--others', '-z']"], declared: ['SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH'] },
  { id: 'T6', what: "the second root is given the first root's file list", edit: ['const list = tracked ? trackedFiles(abs, root) : null;', 'const list = tracked ? (globalThis.__firstList ??= trackedFiles(abs, root)) : null;'], declared: ['SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'SG', 'SH'] },
  { id: 'T11', what: 'tracked plus untracked-not-ignored (ls-files --cached --others --exclude-standard)', edit: ["['-C', abs, 'ls-files', '-z']", "['-C', abs, 'ls-files', '--cached', '--others', '--exclude-standard', '-z']"], declared: ['SG'] },
  { id: 'T12', what: 'the coverage line is not printed', edit: ['console.log(`  --tracked: read ', 'void (`  --tracked: read '], declared: ['SA'] },
  { id: 'T13', what: 'a root git cannot list falls back to the directory walk', edit: ['process.exit(1);\n    }\n    const { files, notRead } = partitionTracked(listed);', 'return { files: walk(abs), listed: 0, notRead: { ext: 0, dir: 0, self: 0 } };\n    }\n    const { files, notRead } = partitionTracked(listed);'], declared: ['SF'] },
  { id: 'DM1', what: 'the tracked self-test runs on every invocation (the first version of the change)', edit: ["if ((tracked || args.includes('--self-test')) && !trackedSelfTest()) process.exit(1);", 'if (!trackedSelfTest()) process.exit(1);'], declared: ['SI', 'SJ'] },
  { id: 'E1', what: 'EQUIVALENT: maxBuffer 256 MiB to 128 MiB', edit: ['maxBuffer: 1 << 28', 'maxBuffer: 1 << 27'], declared: [], equivalent: true },
];
const SELFTEST_MUTANTS = [
  { id: 'F1', what: 'scanReason ignores the skipped-directory rule', edit: ["if (parts.some(p => SKIP_DIRS.has(p))) return 'dir';", "if (false) return 'dir';"], named: 'scanReason("node_modules/x/index.js") is dir' },
  { id: 'F2', what: 'scanReason ignores the extension rule', edit: ["if (!EXTS.has(rel.slice(rel.lastIndexOf('.')))) return 'ext';", "if (false) return 'ext';"], named: 'scanReason("src/d.ts") is ext' },
  { id: 'F3', what: "scanReason ignores the scanner's own name", edit: ["if (parts[parts.length - 1] === SELF) return 'self';", "if (false) return 'self';"], named: 'scanReason("check-absence-collapse.mjs") is self' },
  { id: 'F4', what: 'parseLsFiles splits on a newline, not a NUL', edit: ["out.split('\\0').filter(Boolean)", "out.split('\\n').filter(Boolean)"], named: 'parseLsFiles splits on NUL' },
  { id: 'F5', what: 'the partition drops the scanner-itself count', edit: ['if (why) notRead[why]++; else files.push(rel);', "if (why) { if (why !== 'self') notRead[why]++; } else files.push(rel);"], named: 'every listed file is read or has exactly one reason' },
  { id: 'F6', what: "walk() reads the scanner's own name", edit: [' && e !== SELF) out.push(p);', ') out.push(p);'], named: 'walk() over a real tree reads exactly the files scanReason() lets through' },
];
const HOOK_MUTANT = { id: 'H12', what: "`--tracked` dropped from the hook's invocation", edit: ['  --tracked --require=src/legacy/field.js', '  --require=src/legacy/field.js'], declared: ['HK1', 'HK2', 'HK3', 'HK4'] };
const INV_MUTANTS = [
  { id: 'IM1', what: '`--tracked` dropped from scripts/pre-push', file: 'hook', edit: ['--tracked --require=src/legacy/field.js', '--require=src/legacy/field.js'] },
  { id: 'IM2', what: '`--tracked` dropped from deploy-gate.yml', file: 'deploy', edit: ['--tracked --require=src/legacy/field.js', '--require=src/legacy/field.js'] },
  { id: 'IM3', what: '`--tracked` dropped from smoke-and-verify.yml', file: 'smoke', edit: ['--tracked --require=src/legacy/field.js', '--require=src/legacy/field.js'] },
  { id: 'IM4', what: "smoke-and-verify.yml's relay --require altered", file: 'smoke', edit: ['--require=field-relay-nba/src/index.js', '--require=field-relay-nba/src/indexx.js'] },
];

function mutate(text, [anchor, to], id) {
  const n = count(text, anchor);
  if (n !== 1) { console.error(`ABORT ${id}: anchor occurs ${n} times (must be 1): ${JSON.stringify(anchor.slice(0, 90))}`); process.exit(3); }
  const out = text.replace(anchor, () => to);
  if (out === text) { console.error(`ABORT ${id}: the edit changed nothing`); process.exit(3); }
  return out;
}

// ── the invocation, read out of a file's text ──────────────────────────────
function invocationTokens(text, where) {
  const key = 'node scripts/check-absence-collapse.mjs';
  const n = count(text, key);
  if (n !== 1) { console.error(`ABORT: ${where} holds ${n} copies of "${key}" (must be 1)`); process.exit(3); }
  const rest = text.slice(text.indexOf(key)).split('\n');
  const parts = [];
  for (const l of rest) { parts.push(l.replace(/\\\s*$/, '')); if (!/\\\s*$/.test(l)) break; }
  return parts.join(' ').replace(/"/g, '').split(/\s+/).filter(Boolean).map((t) => t.replace('$RUNNER_TEMP/field-relay-nba', '../field-relay-nba'));
}
function invocationsAgree(texts) {
  const t = Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, invocationTokens(v, k)]));
  const ref = JSON.stringify(t.hook);
  const differing = Object.entries(t).filter(([, v]) => JSON.stringify(v) !== ref).map(([k]) => k);
  return { ok: differing.length === 0 && t.hook.includes('--tracked'), differing, tokens: t.hook };
}

// every anchor is checked BEFORE anything is cloned: a typo is never read as a result
for (const m of SCRIPT_MUTANTS) mutate(SCRIPT, m.edit, m.id);
for (const m of SELFTEST_MUTANTS) mutate(SCRIPT, m.edit, m.id);
mutate(HOOK, HOOK_MUTANT.edit, HOOK_MUTANT.id);
for (const m of INV_MUTANTS) mutate(TEXTS[m.file], m.edit, m.id);
const TOK = invocationTokens(HOOK, 'scripts/pre-push');
const TOK_WALK = TOK.filter((t) => t !== '--tracked');
if (TOK.length === TOK_WALK.length) { console.error('ABORT: the hook\'s invocation has no --tracked, so there is nothing to prove'); process.exit(3); }
// the invocation rows need no clone, so they are computed here: an ABORT in them (a file holding two copies of the invocation) comes before anything is cloned. They are printed in their place below.
const inv0 = invocationsAgree(TEXTS);
const invRows = INV_MUTANTS.map((m) => ({ m, x: invocationsAgree({ ...TEXTS, [m.file]: mutate(TEXTS[m.file], m.edit, m.id) }) }));

// ── the clones ─────────────────────────────────────────────────────────────
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
const BARE = path.join(TMP, 'remote.git');
const C = path.join(TMP, 'jubilant-bassoon');
const R = path.join(TMP, 'field-relay-nba');
const inTmp = (p) => path.resolve(p).startsWith(`${TMP}${path.sep}`);
// the clones are ~4 GB: an ABORT or a crash must not leave them behind (KEEP=1 keeps them for a post-mortem)
process.on('exit', () => { if (!process.env.KEEP) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) { /* nothing to do */ } } });
must(git(TMP, 'clone', '--bare', '-q', '--local', CLIENT_SRC, BARE), 'bare clone');
must(git(TMP, 'clone', '-q', '--local', BARE, C), 'client clone');
must(git(TMP, 'clone', '-q', '--local', RELAY_SRC, R), 'relay clone');
for (const d of [C, R]) for (const [k, v] of [['user.email', 'proof@field.dev'], ['user.name', 'ratchet-tracked proof']]) must(git(d, 'config', k, v), `config ${k}`);
for (const f of UNDER) fs.copyFileSync(path.join(CLIENT_SRC, f), path.join(C, f));
fs.chmodSync(path.join(C, UNDER[1]), 0o755);
fs.mkdirSync(path.join(TMP, 'before'));   // outside both clones, so no scan reads it; the file keeps the scanner's own name, which the scanner never reads
const BEFORE_SCRIPT = path.join(TMP, 'before', 'check-absence-collapse.mjs');
fs.writeFileSync(BEFORE_SCRIPT, SCRIPT_BEFORE);
must(git(C, 'add', ...UNDER), 'add overlay');
must(git(C, 'commit', '-q', '-m', 'overlay: the working-tree files under test'), 'commit overlay');
const BASE_C = must(git(C, 'rev-parse', 'HEAD'), 'rev-parse client').stdout.trim();
const BASE_R = must(git(R, 'rev-parse', 'HEAD'), 'rev-parse relay').stdout.trim();
const EXCL = { C: fs.readFileSync(path.join(C, '.git', 'info', 'exclude'), 'utf8'), R: fs.readFileSync(path.join(R, '.git', 'info', 'exclude'), 'utf8') };
must(git(C, 'config', 'core.hooksPath', 'scripts'), 'hooksPath');
// the hook-level branch (HK4): one added `|| []` beside an outside read, committed with --no-verify (the pre-commit hook is not under test)
const FIELD = path.join(C, 'src', 'legacy', 'field.js');
const fieldOriginal = fs.readFileSync(FIELD, 'utf8');
must(git(C, 'checkout', '-q', '-b', 'b-hk4'), 'branch b-hk4');
fs.writeFileSync(FIELD, `${fieldOriginal}\nconst __ratchetProof = ${FIX_READ} ${FIX_COLLAPSE};\n`);
must(git(C, 'commit', '-q', '--no-verify', '-am', 'proof: one added `|| []` above baseline'), 'commit b-hk4');
must(git(C, 'checkout', '-q', 'main'), 'checkout main');

let hookVariant = null;   // set while a mutated hook is under test: reset() puts it back after wiping the tree
function reset() {
  if (!inTmp(C) || !inTmp(R)) { console.error('ABORT: a clone is outside the temp directory'); process.exit(3); }
  if (fs.existsSync(path.join(R, '.git-away'))) fs.renameSync(path.join(R, '.git-away'), path.join(R, '.git'));
  must(git(C, 'checkout', '-q', 'main'), 'checkout main');
  for (const [d, sha] of [[C, BASE_C], [R, BASE_R]]) {
    must(git(d, 'reset', '-q', '--hard', sha), 'reset --hard');
    must(git(d, 'clean', '-fdxq'), 'clean');
  }
  fs.writeFileSync(path.join(C, '.git', 'info', 'exclude'), EXCL.C);
  fs.writeFileSync(path.join(R, '.git', 'info', 'exclude'), EXCL.R);
  if (hookVariant) setHook(hookVariant);
}
const setScript = (text) => fs.writeFileSync(path.join(C, UNDER[0]), text);
const setHook = (text) => { fs.writeFileSync(path.join(C, UNDER[1]), text); fs.chmodSync(path.join(C, UNDER[1]), 0o755); };
const gate = (tokens = TOK, extra = []) => sh(C, 'node', [...tokens.slice(1), ...extra]);
const mk = (dir, rel, text) => { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const ignored = (dir, rel, extra = []) => git(dir, 'check-ignore', ...extra, '-q', rel).status === 0;
const statusLines = (dir) => git(dir, 'status', '--porcelain').stdout.trim().split('\n').filter(Boolean);

// a second, separately written filter: the harness's own recount of what --tracked should read
function independent(dir) {
  const listed = must(git(dir, 'ls-files', '-z'), 'ls-files').stdout.split('\0').filter(Boolean);
  const skip = new Set(['node_modules', '.git', 'build', 'public', 'dist', 'obj', 'bin', '.wrangler']);
  const readable = listed.filter((rel) => !rel.split('/').some((p) => skip.has(p)) && path.basename(rel) !== 'check-absence-collapse.mjs' && ['.js', '.mjs', '.cjs'].includes(path.extname(path.basename(rel))));
  return { listed: listed.length, read: readable.length };
}
const covRe = (root) => new RegExp(`--tracked: read (\\d+) tracked files of (\\d+) under ${escapeRe(root)} \\(not read: (\\d+) with another extension, (\\d+) inside a skipped directory, (\\d+) the scanner itself, (\\d+) unreadable\\)`);
const RISE_REL = /RATCHET FAILED: field-relay-nba flagged \[\|\| \[\]\]/;

// ── the scenarios ──────────────────────────────────────────────────────────
// The tree is ignored when `git check-ignore` says so (one command) and git's own status does not mention it (a second). The status check is scoped to the tree's path: a mutant's edit of a tracked
// file is itself a status line (the first run of this harness, 2026-12-09, aborted in the mutants section because this check read the WHOLE status).
const setupTree = (dir, from, rel, label) => {
  const file = `${rel}/${path.basename(from)}`;
  mk(dir, file, fs.readFileSync(path.join(dir, from), 'utf8'));
  if (!ignored(dir, file)) { console.error(`ABORT: ${label}: git check-ignore says ${file} is not ignored`); process.exit(3); }
  if (statusLines(dir).some((l) => l.includes(rel))) { console.error(`ABORT: ${label}: the tree shows in git status, so it is not ignored`); process.exit(3); }
};
const SCEN = {
  SA: { what: 'clean clones', setup() {}, judge(r, out) {
    if (r.status !== 0 || !/ratchet OK/.test(out)) return false;
    for (const [root, dir] of [['.', C], ['../field-relay-nba', R]]) {
      const m = out.match(covRe(root)); if (!m) return false;
      const [rd, listed, ext, dr, self, unread] = m.slice(1).map(Number);
      const mine = independent(dir);
      if (rd + ext + dr + self + unread !== listed || mine.listed !== listed || mine.read !== rd) return false;
    }
    return true;
  } },
  SB: { what: 'T1  ignored tree in the relay', setup() {
    if (!ignored(R, `src/${TREE}/index.js`)) { console.error('ABORT: P1 refuted: the relay does not ignore .mutant-*'); process.exit(3); }
    setupTree(R, 'src/index.js', `src/${TREE}`, 'SB');
  }, judge: (r, out) => r.status === 0 && /ratchet OK/.test(out) },
  SC: { what: 'T1c ignored tree in the client', setup() {
    fs.appendFileSync(path.join(C, '.git', 'info', 'exclude'), '\n.mutant-client-demo/\n');
    setupTree(C, 'src/legacy/field.js', 'src/.mutant-client-demo', 'SC');
  }, judge: (r, out) => r.status === 0 && /ratchet OK/.test(out) },
  SD: { what: 'T2  tracked violation beside the ignored tree', setup() {
    SCEN.SB.setup();
    mk(R, 'src/zz_tracked_violation.js', COLLAPSE_LINE);
    must(git(R, 'add', 'src/zz_tracked_violation.js'), 'add SD'); must(git(R, 'commit', '-q', '-m', 'proof: a tracked violating file'), 'commit SD');
  }, judge: (r, out) => r.status === 1 && RISE_REL.test(out) && out.includes('field-relay-nba/src/zz_tracked_violation.js') && !out.includes(TREE) },
  SE: { what: 'T3  force-added file inside an ignored-pattern directory', setup() {
    if (!ignored(R, 'src/.mutant-forced/zz_forced_violation.js', ['--no-index'])) { console.error('ABORT: SE: the pattern does not match .mutant-forced'); process.exit(3); }
    mk(R, 'src/.mutant-forced/zz_forced_violation.js', COLLAPSE_LINE);
    must(git(R, 'add', '-f', 'src/.mutant-forced/zz_forced_violation.js'), 'add -f SE'); must(git(R, 'commit', '-q', '-m', 'proof: a force-added violating file'), 'commit SE');
  }, judge: (r, out) => r.status === 1 && RISE_REL.test(out) && out.includes('field-relay-nba/src/.mutant-forced/zz_forced_violation.js') },
  SF: { what: 'T7  the relay root is not a git work tree', setup() {
    fs.renameSync(path.join(R, '.git'), path.join(R, '.git-away'));
    if (git(R, 'rev-parse', '--is-inside-work-tree').status === 0) { console.error('ABORT: SF: git still sees a work tree there'); process.exit(3); }
  }, judge: (r, out) => r.status === 1 && /RATCHET NOT EVALUATED/.test(out) && /ls-files/.test(out) && out.includes('../field-relay-nba') && !/ratchet OK/.test(out) },
  SG: { what: 'T8  untracked, not ignored violation in the client', setup() {
    mk(C, 'src/zz_untracked_violation.js', COLLAPSE_LINE);
    if (ignored(C, 'src/zz_untracked_violation.js') || !statusLines(C).some((l) => l.startsWith('?? '))) { console.error('ABORT: SG: the file is ignored or not untracked'); process.exit(3); }
  }, judge: (r, out) => r.status === 0 && /ratchet OK/.test(out) },
  SH: { what: 'T9  walk and tracked agree on clean clones', setup() {}, run() {
    const a = sh(C, 'node', [...TOK_WALK.slice(1, 4), '--json']); const b = sh(C, 'node', [...TOK_WALK.slice(1, 4), '--tracked', '--json']);
    return { status: a.status === 0 && b.status === 0 ? 0 : 1, stdout: `${outOf(a)}\n@@@@\n${outOf(b)}`, stderr: '', a, b };
  }, judge(r) {
    const j = (x) => { const o = outOf(x); const i = o.indexOf('\n{\n'); return i < 0 ? null : JSON.parse(o.slice(i + 1)); };
    const w = j(r.a), t = j(r.b); if (!w || !t || r.status !== 0 || !(w.filesScanned > 0)) return false;
    const norm = (l) => JSON.stringify(l.map((x) => `${x.at} ${x.op} ${x.text}`).sort());
    return w.filesScanned === t.filesScanned && norm(w.flagged) === norm(t.flagged) && norm(w.suppressed) === norm(t.suppressed);
  } },
  SI: { what: 'D1  the default invocation prints what the script printed before this change', setup() {}, run() {
    const before = (extra = []) => sh(C, 'node', [BEFORE_SCRIPT, ...TOK_WALK.slice(2), ...extra]);
    const after = (extra = []) => gate(TOK_WALK, extra);
    const rows = [];
    const cmp = (label, a, b) => rows.push({ label, a, b, same: outOf(a) === outOf(b) && a.status === b.status });
    cmp('clean', before(), after());
    cmp('clean --json', before(['--json']), after(['--json']));
    SCEN.SB.setup();   // the relay's ignored tree: the walk reads it, so both scripts must refuse, in the same words
    cmp('ignored tree in the relay', before(), after());
    const stdout = rows.map((x) => `D1 ${x.label}: ${x.same ? 'identical' : 'DIFFERENT'} (exit ${x.a.status} before, ${x.b.status} after; ${outOf(x.a).length} and ${outOf(x.b).length} bytes)`).join('\n');
    return { status: rows.every((x) => x.same) ? 0 : 1, stdout, stderr: '', rows };
  }, judge(r) {
    const [c, j, t] = r.rows;
    return c.same && c.a.status === 0 && /ratchet OK/.test(outOf(c.a))
      && j.same && j.a.status === 0 && /\n\{\n/.test(outOf(j.a))
      && t.same && t.a.status === 1 && /RATCHET FAILED: field-relay-nba/.test(outOf(t.a));
  }, brief: (out) => out.split('\n').filter((l) => /^D1 /.test(l)).join(' | ') },
  SJ: { what: "R1  the CI step's first command, the ratchet's own mutation harness, passes over the script", setup() {}, run() {
    return sh(C, 'node', ['scripts/mutate-absence-collapse-ratchet.mjs', '../field-relay-nba']);
  }, judge(r, out) {
    const caught = (out.match(/^caught /gm) || []).length;
    return r.status === 0 && /baseline run: ratchet OK/.test(out) && !/NOT CAUGHT|NOT APPLIED/.test(out) && caught >= 7;
  }, brief: (out) => `${(out.match(/^caught /gm) || []).length} caught | ${(out.match(/all mutations applied and caught[^\n]*|\d+ mutation\(s\) not applied or not caught|NOT CAUGHT [^\n]{0,60}|FAIL: [^\n]{0,80}/) || ['(no verdict line)'])[0]}` },
};
const show = (id, out) => (SCEN[id].brief ? SCEN[id].brief(out) : brief(out));
const IDS = Object.keys(SCEN);
function runScenario(id) {
  reset();
  SCEN[id].setup();
  const r = SCEN[id].run ? SCEN[id].run() : gate();
  let out = outOf(r);
  let pass = false; try { pass = SCEN[id].judge(r, out); } catch (e) { out += `\n[judge threw: ${e.message}]`; }
  return { id, pass, exit: r.status, out };
}
const failing = (res) => res.filter((x) => !x.pass).map((x) => x.id);
const brief = (out) => out.split('\n').filter((l) => /RATCHET|ratchet OK|--tracked: read|tracked self-test|TRACKED SELF-TEST/.test(l)).map((l) => l.trim().slice(0, 140)).slice(0, 3).join(' | ');

say(`# ratchet --tracked proof, ${new Date().toISOString()}. Node ${process.version}. Client clone at ${BASE_C.slice(0, 8)} (client HEAD ${must(git(CLIENT_SRC, 'rev-parse', '--short', 'HEAD'), 'client head').stdout.trim()} plus the working-tree files under test), relay clone at ${BASE_R.slice(0, 8)}.`);
say(`# files under test (sha256 of the working-tree copies committed in the clone): ${UNDER[0]} ${sha256(SCRIPT).slice(0, 16)}, ${UNDER[1]} ${sha256(HOOK).slice(0, 16)}`);
say(`# the invocation the scenarios run, read out of ${UNDER[1]}: ${TOK.join(' ')}`);
let bad = 0;

// ── controls ───────────────────────────────────────────────────────────────
say('');
say('## walk controls: the same trees under the walk (no --tracked) must be REFUSED, or an exit 0 below proves nothing');
const walkControls = [];
for (const [id, setup, want] of [['W1', SCEN.SB, /RATCHET FAILED: field-relay-nba/], ['W2', SCEN.SC, /RATCHET FAILED: jubilant-bassoon/], ['W3', SCEN.SG, /RATCHET FAILED: jubilant-bassoon flagged/]]) {
  reset(); setup.setup(); const r = gate(TOK_WALK); const out = outOf(r);
  const ok = r.status !== 0 && want.test(out); walkControls.push(ok); if (!ok) bad += 1;
  say(`${id} ${ok ? 'AS-DECLARED' : 'MISMATCH   '}  ${setup.what}: exit=${r.status}  ${brief(out)}`);
}

say('');
say('## control: the script as committed in the clone');
const control = IDS.map(runScenario);
for (const x of control) say(`${x.id} ${x.pass ? 'AS-DECLARED' : 'MISMATCH   '}  ${SCEN[x.id].what}: exit=${x.exit}  ${show(x.id, x.out)}`);
if (failing(control).length) bad += failing(control).length;

say('');
say('## mutants of the script (an edit of the clone\'s copy; declared red set versus observed)');
const mrows = [];
for (const m of SCRIPT_MUTANTS) {
  const text = mutate(SCRIPT, m.edit, m.id);
  const res = IDS.map((id) => { reset(); setScript(text); return runScenarioNoReset(id); });
  const got = failing(res);
  const ok = JSON.stringify([...got].sort()) === JSON.stringify([...m.declared].sort());
  if (!ok) bad += 1;
  mrows.push({ id: m.id, ok, equivalent: m.equivalent === true });
  say(`${m.id.padEnd(4)} ${ok ? 'AS-DECLARED' : 'MISMATCH   '}  ${m.what}${m.equivalent ? '  [equivalent mutant: survives by design]' : ''}`);
  say(`      declared red: [${m.declared.join(', ')}]   observed red: [${got.join(', ')}]`);
}
function runScenarioNoReset(id) {   // the scenario's setup on top of an already-mutated clone: reset() ran, the script was written, now the scenario
  SCEN[id].setup();
  const r = SCEN[id].run ? SCEN[id].run() : gate();
  const out = outOf(r); let pass = false; try { pass = SCEN[id].judge(r, out); } catch (_) { pass = false; }
  return { id, pass, exit: r.status, out };
}

say('');
say("## mutants caught by the script's own self-test (exit 1, TRACKED SELF-TEST FAILED, the named case)");
const frows = [];
for (const m of SELFTEST_MUTANTS) {
  reset(); setScript(mutate(SCRIPT, m.edit, m.id));
  const r = gate(); const out = outOf(r);
  const ok = r.status === 1 && out.includes('TRACKED SELF-TEST FAILED') && out.includes(m.named) && !/ratchet OK/.test(out);
  if (!ok) bad += 1; frows.push(ok);
  say(`${m.id.padEnd(4)} ${ok ? 'AS-DECLARED' : 'MISMATCH   '}  ${m.what}: exit=${r.status}  ${out.split('\n').filter((l) => /TRACKED SELF-TEST FAILED/.test(l)).slice(0, 2).join(' | ').slice(0, 200)}`);
}

say('');
say("## the three invocations (the CC-CMD's task 5(b)), read out of the working-tree files");
if (!inv0.ok) bad += 1;
say(`I1  ${inv0.ok ? 'AS-DECLARED' : 'MISMATCH   '}  one token list in scripts/pre-push, deploy-gate.yml and smoke-and-verify.yml, holding --tracked: ${inv0.tokens.join(' ')}   (differing: [${inv0.differing.join(', ')}])`);
const irows = [];
for (const { m, x } of invRows) {
  const ok = x.ok === false; irows.push(ok); if (!ok) bad += 1;
  say(`${m.id.padEnd(4)} ${ok ? 'AS-DECLARED' : 'MISMATCH   '}  ${m.what}: I1 red=${!x.ok}  declared red: [I1]  differing: [${x.differing.join(', ')}]`);
}

// ── the hook, with real pushes ─────────────────────────────────────────────
const refMoved = (name) => git(BARE, 'rev-parse', '--verify', '-q', `refs/heads/${name}`).status === 0;
const push = (dst, src = 'HEAD') => { const r = git(C, 'push', 'origin', `${src}:refs/heads/${dst}`); return { exit: r.status, out: outOf(r) }; };
function hookScenarios(tag) {
  const res = {};
  { reset(); const dst = `${tag}-hk1`; const p = push(dst); res.HK1 = { ...p, pass: p.exit === 0 && refMoved(dst) && /ratchet OK/.test(p.out) && /--tracked: read \d+ tracked files of \d+ under \./.test(p.out) }; }
  { reset(); SCEN.SB.setup(); const dst = `${tag}-hk2`; const p = push(dst); res.HK2 = { ...p, pass: p.exit === 0 && refMoved(dst) && /ratchet OK/.test(p.out) }; }
  { reset(); SCEN.SC.setup(); const dst = `${tag}-hk3`; const p = push(dst); res.HK3 = { ...p, pass: p.exit === 0 && refMoved(dst) && /ratchet OK/.test(p.out) }; }
  { reset(); SCEN.SB.setup(); const dst = `${tag}-hk4`; must(git(C, 'checkout', '-q', 'b-hk4'), 'checkout b-hk4'); let p; try { p = push(dst); } finally { must(git(C, 'checkout', '-q', 'main'), 'checkout main'); }
    res.HK4 = { ...p, pass: p.exit !== 0 && !refMoved(dst) && /RATCHET FAILED: jubilant-bassoon flagged \[\|\| \[\]\]/.test(p.out) && !p.out.includes(TREE) }; }
  return Object.entries(res).map(([id, v]) => ({ id, ...v }));
}
say('');
say('## the hook as committed, four real pushes');
const hctl = hookScenarios('ctl');
for (const x of hctl) say(`${x.id} ${x.pass ? 'AS-DECLARED' : 'MISMATCH   '}  exit=${x.exit}  ${brief(x.out)}`);
bad += failing(hctl).length;
say('');
say('## the hook with --tracked dropped (H12)');
hookVariant = mutate(HOOK, HOOK_MUTANT.edit, HOOK_MUTANT.id);
const h12 = hookScenarios('h12');
hookVariant = null;
const h12got = failing(h12);
const h12ok = JSON.stringify([...h12got].sort()) === JSON.stringify([...HOOK_MUTANT.declared].sort());
if (!h12ok) bad += 1;
for (const x of h12) say(`${x.id} ${x.pass ? 'green' : 'red  '}  exit=${x.exit}  ${brief(x.out)}`);
say(`${HOOK_MUTANT.id} ${h12ok ? 'AS-DECLARED' : 'MISMATCH   '}  ${HOOK_MUTANT.what}: declared red [${HOOK_MUTANT.declared.join(', ')}]   observed red [${h12got.join(', ')}]`);

say('');
say('## the bare repository after the control pushes (refs/heads/ctl-*)');
for (const l of must(git(BARE, 'for-each-ref', '--format=%(refname) %(objectname:short)', 'refs/heads/ctl-*'), 'for-each-ref').stdout.trim().split('\n')) say(`  ${l}`);
say('');
const nonEq = SCRIPT_MUTANTS.filter((m) => !m.equivalent).length;
say(`coverage: ${control.filter((x) => x.pass).length} of ${IDS.length} scenarios as declared on the script as committed (SA to SJ); ${walkControls.filter(Boolean).length} of ${walkControls.length} walk controls refused as declared`);
say(`coverage: ${mrows.filter((r) => r.ok && !r.equivalent).length} of ${nonEq} script mutants turned exactly their declared scenarios red (0 anchors not applied: every anchor was checked once before anything was cloned); ${mrows.filter((r) => r.equivalent && r.ok).length} of ${mrows.filter((r) => r.equivalent).length} equivalent survivor as declared`);
say(`coverage: ${frows.filter(Boolean).length} of ${SELFTEST_MUTANTS.length} self-test mutants caught by their named case`);
say(`coverage: invocation row I1 ${inv0.ok ? 'as declared' : 'MISMATCH'}; ${irows.filter(Boolean).length} of ${INV_MUTANTS.length} invocation mutants turned I1 red`);
say(`coverage: ${hctl.filter((x) => x.pass).length} of ${hctl.length} hook scenarios as declared with real pushes (HK1 to HK4); hook mutant H12 turned ${h12ok ? 'exactly its declared set' : 'a DIFFERENT set'} red`);
say('NOT covered: the workflows run on a runner (their invocation TEXT is compared above, and the first push of the change carries their real run); Windows; a root that is a sub-directory of a repository; a submodule or a sparse checkout; a path with a newline; git older than the one here;');
say('  the hook run by a tool other than git; a pushed commit that differs from the working tree the hook reads (the hook prints a NOTE for that). The CI mutation harness scripts/mutate-absence-collapse-ratchet.mjs is RUN over the script (SJ) and is not changed;');
say('  it passes no `--tracked`, so what `--tracked` adds is proven by SA to SH, the mutants and the hook rows here, and not by it.');
fs.rmSync(TMP, { recursive: true, force: true });
if (OUT) fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
process.exit(bad === 0 ? 0 : 1);
