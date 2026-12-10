// Mutation proof for outbox/slash-golf-key-check-2026-12-10.mjs (Rule 90 / MUTATE-FIRST-A): its self-test is not trusted until each guard has failed on purpose.
//
//   node outbox/slash-golf-key-check-mutation-2026-12-10.mjs            (from the repo root; no network, no key)
//   OUT=<path.json> writes the rows; the exit code is 0 only if every mutation behaved exactly as declared.
//
// Each mutation is applied to a COPY of the script in a temp directory and that copy's `--self-test` is run. The harness ABORTS unless the anchor occurs exactly once and the replacement
// changed the text. The set of cases each mutation must turn red is declared HERE, from the code, before the first run, and compared EXACTLY (more or fewer is a MISMATCH).
//
// DECLARED BEFORE THE FIRST RUN, from the code text and from what each case calls:
//   M1  extractKey accepts several definitions       -> C3 only (C1 and C2 read one and none).
//   M2  summarize no longer redacts the key           -> C5 and C6 (the key stays in the returned text), and C19 (the artifact guard then throws on the echoed key, so the case's own return is never reached).
//                                                        C20 hands buildArtifact a raw key on purpose and wants the throw, so it stays green.
//   M3  assertNoKey never throws                      -> C17 (wants the throw) and C20 (wants buildArtifact to abort on a raw key). C19 stays green: summarize already redacted.
//   M4  the 429 line removed from classify            -> C9 only (a 429 falls through to UNCLASSIFIED).
//   M5  the "not subscribed" test replaced by false   -> C10 only.
//   M6  the status-0 line removed from classify       -> C13 only (0 falls through to UNCLASSIFIED).
//   M7  sameAs ignores the message                    -> C16 only.
//   M8  the header allow-list opened to every header  -> C7 only.
//   M9  buildArtifact's own guard call removed        -> C20 only (C19 never reaches the guard with a key in it; C17 and C18 call assertNoKey directly).
//   M10 the key pattern needs 200 characters, not 20  -> C1 only (the designed key is 40; C2 and C3 expect null either way).
//   E1  EQUIVALENT: a comment line extended           -> nothing red.
//   E2  EQUIVALENT: `Buffer.byteLength(String(t))`   -> nothing red (t is already a string; no case reads bodyBytes, which this row says plainly).
// Coverage is printed in the last line (Rule 91).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const OUT = process.env.OUT || null;
const REPO = process.cwd();
const SCRIPT = 'outbox/slash-golf-key-check-2026-12-10.mjs';
const SRC = fs.readFileSync(path.join(REPO, SCRIPT), 'utf8');

const A = {
  uniq: 'return all.length === 1 ? all[0][1] : null;',
  redact: "const redact = (s) => (key ? String(s).split(key).join('[KEY]') : String(s));",
  throwLine: "if (key && String(serialized).includes(key)) throw new Error('the key is in the artifact');",
  c429: "  if (status === 429) return 'ACCEPTED: the vendor still counts the old key against its quota (HTTP 429)';\n",
  subscribed: '/not subscribed|subscribe/i.test(msg)',
  zero: "  if (!status) return 'REQUEST-FAILED: no HTTP answer, nothing is shown about the key';\n",
  same: "return a.status === b.status && (a.message || '') === (b.message || '');",
  allow: '/^(x-ratelimit-|retry-after$|x-rapidapi-version$|content-type$|date$)/i',
  guardCall: '  assertNoKey(JSON.stringify(art), key);\n  return art;',
  len: '{20,}',
  cmt: '// COVERAGE (printed in the last line and stored in the artifact, Rule 91)',
  bytes: 'Buffer.byteLength(t)',
};

const MUT = [
  { id: 'Z0', what: 'control: the script as committed', find: null, expect: [] },
  { id: 'M1', what: 'extractKey accepts several definitions', find: A.uniq, repl: 'return all.length >= 1 ? all[0][1] : null;', expect: ['C3'] },
  { id: 'M2', what: 'summarize no longer redacts the key', find: A.redact, repl: 'const redact = (s) => String(s);', expect: ['C5', 'C6', 'C19'] },
  { id: 'M3', what: 'assertNoKey never throws', find: A.throwLine, repl: '/* guard removed */', expect: ['C17', 'C20'] },
  { id: 'M4', what: 'the 429 line is removed from classify', find: A.c429, repl: '', expect: ['C9'] },
  { id: 'M5', what: 'the "not subscribed" test is replaced by false', find: A.subscribed, repl: 'false', expect: ['C10'] },
  { id: 'M6', what: 'the status-0 line is removed from classify', find: A.zero, repl: '', expect: ['C13'] },
  { id: 'M7', what: 'sameAs ignores the message', find: A.same, repl: 'return a.status === b.status;', expect: ['C16'] },
  { id: 'M8', what: 'the header allow-list is opened to every header', find: A.allow, repl: '/./', expect: ['C7'] },
  { id: 'M9', what: "buildArtifact's own guard call is removed", find: A.guardCall, repl: '  return art;', expect: ['C20'] },
  { id: 'M10', what: 'the key pattern needs 200 characters, not 20', find: A.len, repl: '{200,}', expect: ['C1'] },
  { id: 'E1', what: 'EQUIVALENT: a comment line extended', find: A.cmt, repl: `${A.cmt} (comment only)`, expect: [] },
  { id: 'E2', what: 'EQUIVALENT: Buffer.byteLength(String(t))', find: A.bytes, repl: 'Buffer.byteLength(String(t))', expect: [] },
];

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-mutants-'));
const rows = [];
let anchorsOk = 0, anchorsNeeded = 0;
for (const m of MUT) {
  let text = SRC;
  if (m.find !== null) {
    anchorsNeeded++;
    const n = SRC.split(m.find).length - 1;
    if (n !== 1) { console.error(`ABORT ${m.id}: anchor occurs ${n} times (must be exactly 1): ${JSON.stringify(m.find.slice(0, 90))}`); process.exit(3); }
    text = SRC.replace(m.find, () => m.repl);
    if (text === SRC) { console.error(`ABORT ${m.id}: the replacement did not change the script`); process.exit(3); }
    anchorsOk++;
  }
  const file = path.join(DIR, `${m.id}.mjs`);
  fs.writeFileSync(file, text);
  const r = spawnSync(process.execPath, [file, '--self-test'], { cwd: REPO, encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const failed = [...out.matchAll(/^FAIL\s+(C\d+)/gm)].map((x) => x[1]);
  const tally = out.match(/self-test: (\d+) of (\d+) cases as declared/);
  const exp = [...m.expect].sort(), got = [...failed].sort();
  const same = JSON.stringify(exp) === JSON.stringify(got);
  const consistent = !!tally && Number(tally[2]) - Number(tally[1]) === failed.length;
  rows.push({ id: m.id, what: m.what, expected: exp, got, verdict: same && consistent ? 'AS-DECLARED' : 'MISMATCH' });
}
fs.rmSync(DIR, { recursive: true, force: true });

console.log('spec slash-golf-key-check (its self-test, broken on purpose)');
for (const r of rows) {
  console.log(`${r.id}  ${r.verdict.padEnd(11)} red=${String(r.got.length).padStart(2)}  ${r.what}`);
  console.log(`      declared: [${r.expected.join(', ')}]`);
  console.log(`      observed: [${r.got.join(', ')}]`);
}
const bad = rows.filter((r) => r.verdict !== 'AS-DECLARED');
const equiv = rows.filter((r) => r.expected.length === 0 && r.id !== 'Z0').length;
console.log(`\ncoverage: ${rows.length} of ${MUT.length} runs (${MUT.length - 1 - equiv} mutants that must turn cases red, ${equiv} equivalent survivors declared, 1 control); anchors unique and applied: ${anchorsOk} of ${anchorsNeeded} (the control has none); ${rows.length - bad.length} of ${rows.length} behaved exactly as declared`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ spec: 'slash-golf-key-check', rows, anchorsOk, anchorsNeeded }, null, 2));
process.exit(bad.length ? 1 : 0);
