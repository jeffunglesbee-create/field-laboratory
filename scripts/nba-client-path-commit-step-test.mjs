// Rule 90 for the evidence-commit step of .github/workflows/nba-client-path-probe.yml.
//
// Adapted 2026-12-08 from outbox/nba-espn-box-probe-commit-step-test-2026-12-08.mjs (same cases, same mutants; the globs, the file names and the commit message are this workflow's).
// The step it is adapted from lost the finals evidence of run 48092135130: `git add A B` with one pathspec that matches nothing adds NOTHING, not even the pathspec
// that does match, and `2>/dev/null || true` followed by `exit 0` hid it. The probe had printed its premises and written its file; the file never left the runner.
//
// This cuts the step's own `run:` block out of the workflow file and runs it in a temp clone of a temp bare origin, for eight designed cases, then runs six mutants of
// that block. The mutant MUT-A is the code that lost the evidence. Each mutant's declared red set was written from its mechanism BEFORE the first run.
// ABORTS unless the control is green on every case, and unless each anchor occurs once and changes the text. Prints its coverage.
//
//   node scripts/nba-client-path-commit-step-test.mjs        (from the repository root; needs git and bash)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';

const WF = '.github/workflows/nba-client-path-probe.yml';
const abort = (m) => { console.error(`ABORT: ${m}`); process.exit(3); };

// ---- the step's own run: block, cut out of the workflow file
const lines = fs.readFileSync(WF, 'utf8').split('\n');
const heads = lines.flatMap((l, i) => (l === '      - name: Commit the evidence' ? [i] : []));
if (heads.length !== 1) abort(`the step heading occurs ${heads.length} times in ${WF}`);
let at = -1;
for (let i = heads[0] + 1; i < lines.length && !/^      - name:/.test(lines[i]); i++) if (lines[i] === '        run: |') { at = i; break; }
if (at < 0) abort('the step has no run: | block');
const body = [];
for (let i = at + 1; i < lines.length; i++) {
  if (lines[i].trim() === '') { body.push(''); continue; }
  if (!lines[i].startsWith('          ')) break;
  body.push(lines[i].slice(10));
}
const SCRIPT = body.join('\n').replace(/\n+$/, '') + '\n';
if (!SCRIPT.includes('git commit') || !SCRIPT.includes('git push')) abort('the extracted block is not the commit step');

// ---- the designed cases
const FIN = 'outbox/nba-client-path-20261208T152833Z.txt';
const LIV = 'outbox/nba-client-path-20261209T003500Z.json';
const OLD = 'outbox/nba-client-path-20261201T120000Z.txt';
const OTHER = 'outbox/other-session.txt';
const CASES = [
  { id: 'C1', what: 'only the text log written', write: [FIN], expect: 'ok', onOrigin: [FIN] },
  { id: 'C2', what: 'only the JSON manifest written', write: [LIV], expect: 'ok', onOrigin: [LIV] },
  { id: 'C3', what: 'both files written (the log and the manifest)', write: [FIN, LIV], expect: 'ok', onOrigin: [FIN, LIV] },
  { id: 'C4', what: 'the probe wrote nothing, nothing tracked', write: [], expect: 'fail', offOrigin: [FIN, LIV], commits: 1 },
  { id: 'C5', what: 'the probe wrote nothing, an older file is tracked', tracked: [OLD], write: [], expect: 'fail', onOrigin: [OLD], offOrigin: [FIN, LIV], commits: 1 },
  { id: 'C6', what: 'an older file is tracked, a manifest is written', tracked: [OLD], write: [LIV], expect: 'ok', onOrigin: [OLD, LIV] },
  { id: 'C7', what: 'origin moves between the pull and the push', write: [FIN, LIV], race: true, expect: 'ok', onOrigin: [FIN, LIV, OTHER] },
  { id: 'C8', what: 'origin refuses every push', write: [FIN, LIV], reject: true, expect: 'fail', offOrigin: [FIN, LIV], commits: 1 },
];

// ---- the mutants of the step: declared red sets, written from the mechanism before the first run
const ADD = [
  'shopt -s nullglob',
  'files=(outbox/nba-client-path-*.txt outbox/nba-client-path-*.json)',
  'git add -- "${files[@]}"',
  'git diff --staged --quiet && { echo "FAIL: no evidence file was staged (the probe wrote none, or one identical to a tracked file)"; exit 1; }',
].join('\n');
const STAGED_CHECK = ADD.split('\n')[3];
const LANDING = 'git merge-base --is-ancestor HEAD "origin/${GITHUB_REF_NAME}" \\\n  || { echo "FAIL: push did not land after retries"; exit 1; }';
const MUTANTS = [
  { id: 'MUT-A', what: 'the code that lost the evidence: pathspecs given to git as they are, failure hidden, an empty stage exits 0', from: ADD,
    to: 'git add outbox/nba-client-path-*.txt outbox/nba-client-path-*.json 2>/dev/null || true\ngit diff --staged --quiet && exit 0', red: ['C1', 'C2', 'C4', 'C5'] },
  { id: 'MUT-B', what: 'the landing check is gone', from: LANDING, to: 'true', red: ['C8'] },
  { id: 'MUT-C', what: 'an empty stage exits 0', from: STAGED_CHECK, to: 'git diff --staged --quiet && exit 0', red: ['C4', 'C5'] },
  { id: 'MUT-D', what: 'the globs are not expanded to nothing when they match nothing', from: 'shopt -s nullglob\n', to: '', red: ['C1', 'C2'] },
  { id: 'MUT-E', what: 'nothing is committed', from: 'git commit -m "probe: the NBA client path read through the deployed page, run ${GITHUB_RUN_ID}"', to: 'true', red: ['C1', 'C2', 'C3', 'C6', 'C7', 'C8'] },
  { id: 'MUT-F', what: 'the pull fetches but does not integrate', from: 'git pull --rebase --autostash origin "${GITHUB_REF_NAME}" && git push', to: 'git fetch -q origin "${GITHUB_REF_NAME}" && git push', red: ['C7'] },
];

// ---- one case against one version of the script
function runCase(c, script) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'commitstep-'));
  const IDENT = { GIT_AUTHOR_NAME: 'h', GIT_AUTHOR_EMAIL: 'h@h', GIT_COMMITTER_NAME: 'h', GIT_COMMITTER_EMAIL: 'h@h', GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const sh = (cwd, cmd, env = {}) => spawnSync('bash', ['-ec', cmd], { cwd, encoding: 'utf8', env: { ...process.env, ...IDENT, ...env } });
  const need = (r, where) => { if (r.status !== 0) abort(`harness setup failed at ${where}: ${r.stderr}${r.stdout}`); return r; };
  const put = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  try {
    const bare = path.join(root, 'origin.git');
    need(sh(root, `git init -q --bare -b main origin.git && git -C origin.git config receive.denyNonFastForwards true && git init -q -b main seed`), 'init');
    put(path.join(root, 'seed'), 'README.md', 'seed\n');
    for (const f of c.tracked || []) put(path.join(root, 'seed'), f, 'tracked evidence\n');
    need(sh(path.join(root, 'seed'), `git add -A && git commit -qm seed && git remote add origin ${bare} && git push -q origin main`), 'seed');
    need(sh(root, `git clone -q --depth 1 file://${bare} work`), 'clone');
    const work = path.join(root, 'work');
    if (c.race) {
      need(sh(root, `git clone -q file://${bare} other`), 'clone other');
      put(path.join(root, 'other'), OTHER, 'another session\n');
      need(sh(path.join(root, 'other'), 'git add -A && git commit -qm other'), 'commit other');
      const mark = path.join(root, 'hook-ran');
      const hook = path.join(work, '.git/hooks/pre-push');
      fs.writeFileSync(hook, `#!/bin/sh\nunset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\nif [ ! -e "${mark}" ]; then : > "${mark}"; git -C "${path.join(root, 'other')}" push -q origin main; fi\nexit 0\n`, { mode: 0o755 });
    }
    if (c.reject) fs.writeFileSync(path.join(bare, 'hooks/pre-receive'), '#!/bin/sh\necho "refused by the harness" >&2\nexit 1\n', { mode: 0o755 });
    for (const f of c.write) put(work, f, 'probe evidence\n');
    fs.mkdirSync(path.join(root, 'bin'));
    fs.writeFileSync(path.join(root, 'bin/sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(root, 'step.sh'), script);
    const r = spawnSync('bash', ['--noprofile', '--norc', '-e', path.join(root, 'step.sh')], {
      cwd: work, encoding: 'utf8',
      env: { ...process.env, ...IDENT, GIT_CONFIG_GLOBAL: '/dev/null', PATH: `${path.join(root, 'bin')}:${process.env.PATH}`, GITHUB_RUN_ID: '424242', GITHUB_REF_NAME: 'main' },
    });
    const ls = sh(root, `git --git-dir ${bare} ls-tree -r --name-only main`).stdout.split('\n').filter(Boolean);
    const count = Number(sh(root, `git --git-dir ${bare} rev-list --count main`).stdout.trim());
    const why = [];
    if (c.expect === 'ok' && r.status !== 0) why.push(`exit ${r.status}, expected 0`);
    if (c.expect === 'fail' && r.status === 0) why.push('exit 0, expected a failure');
    for (const f of c.onOrigin || []) if (!ls.includes(f)) why.push(`${f} is not on origin`);
    for (const f of c.offOrigin || []) if (ls.includes(f)) why.push(`${f} is on origin`);
    if (c.commits !== undefined && count !== c.commits) why.push(`origin has ${count} commits, expected ${c.commits}`);
    return { id: c.id, good: why.length === 0, why, status: r.status, tail: (r.stderr + r.stdout).split('\n').filter(Boolean).slice(-3).join(' | ') };
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
const all = (script) => CASES.map((c) => runCase(c, script));

// ---- control first
const control = all(SCRIPT);
for (const r of control) console.log(`control ${r.id} ${r.good ? 'ok ' : 'RED'} ${CASES.find((c) => c.id === r.id).what}${r.good ? '' : `: ${r.why.join('; ')} [${r.tail}]`}`);
const controlRed = control.filter((r) => !r.good);
if (controlRed.length) abort(`the control is not green: red [${controlRed.map((r) => r.id)}]`);

// ---- then each mutant
let asDeclared = 0;
for (const m of MUTANTS) {
  const n = SCRIPT.split(m.from).length - 1;
  if (n !== 1) abort(`${m.id}: anchor occurs ${n} times`);
  const text = SCRIPT.replace(m.from, () => m.to);
  if (text === SCRIPT) abort(`${m.id}: nothing changed`);
  const red = all(text).filter((r) => !r.good).map((r) => r.id);
  const ok = JSON.stringify(red) === JSON.stringify(m.red);
  if (ok) asDeclared += 1;
  console.log(`${m.id} ${ok ? 'AS-DECLARED' : 'MISMATCH   '} ${m.what}: declared red [${m.red}], observed red [${red}]`);
}
console.log(`coverage: ${asDeclared} of ${MUTANTS.length} mutants as declared; ${CASES.length} cases each, the control green on all ${CASES.length} first; one run: block cut from ${WF}`);
process.exit(asDeclared === MUTANTS.length ? 0 : 1);
