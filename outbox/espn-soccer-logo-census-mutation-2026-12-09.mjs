#!/usr/bin/env node
// Rule 90 for scripts/espn-soccer-logo-census.mjs: thirty-seven mutations of the census, each run against the census's own --self-test, to show that the self-test can fail where the
// census's decisions are made. A self-test that has only ever passed has proven nothing.
//
//   node outbox/espn-soccer-logo-census-mutation-2026-12-09.mjs [--out FILE]      (from the repository root; it copies the one script to a scratch directory and mutates the copy)
//
// WHAT IT DOES, per row: the script is copied to a scratch directory; the row's `find` is asserted to occur EXACTLY ONCE in the copy and the mutated text is asserted to differ from the
// original and to be what is on disk BEFORE the self-test runs (NOT AS DECLARED, never a quiet NOT CAUGHT, when an anchor is missing or matches twice); then `node <copy> --self-test`
// runs. A control run of the unmutated copy comes first and must be green, 84 of 84 at the time of writing.
//
// DECLARED BEFORE THE FIRST RUN (written into this file before it was ever run): the self-test checks each row must turn red, the FLOOR below. A row is CAUGHT AS DECLARED when every
// declared check is red in the mutant and the self-test exited non-zero. Checks that turn red beyond the floor are EXTRAS: listed, not failed, because a mutation of a decision that the
// controls and the verdict depend on reddens everything downstream of it, and the point of a declared floor is the checks that must go red, not a prediction of all that can.
// A self-test that crashed before reaching a declared check leaves that check not red, so the row says NOT AS DECLARED and names the crash.
//
// WHAT THE FIRST RUN SHOWED (outbox/espn-soccer-logo-census-mutation-first-run-2026-12-09.txt, 30 of 33 as declared) and what was changed because of it:
//   match-contained-one-way: the self-test CRASHED (a check dereferenced a null that the mutant returned) instead of turning two named checks red. The self-test was changed: those
//     dereferences are null-safe now, so a mutant of this kind reads as named FAIL lines. The row's floor is unchanged.
//   different-index-html-ignored: the run-level check was VACUOUS. It used the map that still holds the incident, which FAILs for its 404 whatever index.html says, so deleting the
//     index.html comparison left it green. The check now uses the corrected map (which would PASS) with a differing index.html. The row's floor is unchanged.
//   list-named-ids-not-used-as-records: my floor was wrong. A LIVE run reads the core record of every id the map uses, so only --regrade needs the record a team list supplies. The floor is
//     corrected from three checks to the one that does depend on it (regrade: the corrected map passes offline).
//
// ROW 34 WAS ADDED AFTER THE CENSUS'S FIRST LIVE RUN (2026-12-09 10:11Z), which showed the grader proposes nothing for a LOGO-MISMATCH row (the Lyon keys, whose id 5765 is an NCAA team that carries the
// name). Its floor, `lyonProp`, was declared in this file before the self-test check of that name existed; the check was then written and run on the unfixed grader, where it was the one red check of
// 82 (81 of 82); the one-line fix made it green. Rows 1 to 33 and their floors are unchanged.
//
// ROWS 35 TO 37 WERE ADDED AFTER THE SERVED-PAGE CHECK WAS TESTED AGAINST THE DEPLOY WORKFLOW'S OWN OUTPUT (2026-12-09, before the first --served dispatch). The check had only ever read hand-written
// HTML with ASCII keys. The deploy workflow bundles with esbuild, whose default charset writes a non-ASCII character as an escape; running its two build steps in a scratch copy of the client gave
// `"alav\xE9s": 96` where the map says `"alavés"`, so every accented key would have read as missing from a page that carries it. Their floors, `servedEsc` and `servedAscii`, were declared in this
// file before the two self-test checks of those names existed; the escape check was then written and run on the unfixed code, where it was the one red check of 84 (83 of 84); `servedAscii`
// cannot be red on code that decodes nothing, so its proof is row 37, which removes the guard that leaves ASCII escapes alone. Rows 1 to 34 and their floors are unchanged.
//
// Output: one line per row, then `N of 37 rows caught as declared`. Exit 0 only when all 37 are, and the control is green.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'scripts/espn-soccer-logo-census.mjs';

// the self-test's check labels, by the start of each (a label is matched when the FAIL line starts with it)
const L = {
  png: 'grade: a 200 that is not a PNG is BROKEN',
  soft: 'collect: a 200 that is not a PNG (a soft 404 page)',
  exact: 'match: Athletic Club is EXACT',
  core: 'match: "fc barcelona" is CORE',
  abbr: 'match: an abbreviation never matches by containment',
  generic: 'match: a key made only of club-form words',
  coreWords: 'core: club-form words and bare numbers are dropped',
  good: 'grade: the ordinary good id is MATCH for both its keys',
  two: 'grade: two clubs on one id',
  coreOwn: 'grade: a key that is CORE with its own record is MATCH',
  weak: 'grade: an id only a weak match names is CONFIRMED-WEAK',
  wrong200: 'grade: a wrong id that answers 200',
  propCrest: 'grade: a proposal whose own crest does not answer 200',
  ambig: 'grade: a key that names two different listed clubs',
  unconf: 'grade: an id none of whose keys its record names is UNCONFIRMED',
  noRec: 'grade: a crest with no record is NO-RECORD',
  self: 'grade: a crest with no record whose own id a list names does not propose itself',
  echo: 'grade: a record that answers as another id is no record',
  logo: 'grade: a record whose own crest is another URL',
  lyonProp: 'grade: the 2026-12-09 Lyon row',
  dupe: 'grade: a repeated key with the same id is a duplicate',
  litUnread: 'literal: an unquoted key, a string value, a decimal',
  vVoid: 'verdict: a control that does not read as it must is VOID',
  vList1: 'verdict: a top-flight list that did not answer',
  vList2: 'verdict: a top-flight list of two teams',
  vNet: 'verdict: a read that failed on the network',
  vUncov: 'verdict: an id with no recorded read',
  vFail: 'verdict: one failing key is FAIL',
  vGroup: 'verdict: a group that is not confirmed is FAIL',
  vRows: 'verdict: fewer rows than entries',
  vStale: 'verdict: a served page that lacks pairs is FAIL',
  vSame: 'verdict: an index.html literal that differs',
  vBuild0: 'verdict: a builder template that is not in the source',
  vBuild2: 'verdict: a builder template twice',
  vUnread: 'verdict: one unread token of the literal',
  served: 'served: finds quoted pairs',
  retry: 'run: a read that threw once is retried',
  pool: 'run: reads are limited to the pool size',
  end: 'run: the lists and the live mode are printed, the end of the log is the bare verdict',
  runFail: 'run: a fake ESPN with the incident in it ends FAIL',
  runCtrl: 'run: the controls are printed and read ok',
  runCover: 'run: the coverage line says checked N of N',
  ctrlAll: 'controls: C0, C1 and C2 all read ok on a good raw',
  ctrlC0: "controls: C0 fails when the known club's crest does not answer 200",
  regradeOk: 'regrade: the corrected map passes offline',
  regradeUncov: 'regrade: an id the recorded reads do not cover',
  fixedPass: 'run: the corrected map against the fake ESPN',
  servedOld: 'run: the same map against a served page still carrying the old id',
  servedUnread: 'run: a served page that was asked for and not read',
  builderGone: 'run: a source whose builder template is gone',
  unreadRun: 'run: a literal with a token the scan cannot read',
  indexDiffers: 'run: an index.html whose literal differs',
  servedEsc: 'served: a key the bundler wrote as an escape',
  servedAscii: 'served: an escape of an ASCII character is left as written',
};

// [id, find, replace, floor (keys of L)]
export const ROWS = [
  ['crest-png-signature-not-required-in-grade', "const cdnOk = (id) => !!(raw.cdn[id] && raw.cdn[id].status === 200 && raw.cdn[id].png === true);", "const cdnOk = (id) => !!(raw.cdn[id] && raw.cdn[id].status === 200);", ['png']],
  ['reader-never-checks-the-png-signature', " && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))", '', ['soft']],
  ['match-exact-never', "if (f.norm && f.norm === kn) kind = 'EXACT';", "if (false) kind = 'EXACT';", ['exact', 'core']],
  ['match-core-never', "else if (!f.abbr && kc.length && f.core.length && kc.join(' ') === f.core.join(' ')) kind = 'CORE';", '', ['core', 'good', 'two', 'coreOwn']],
  ['match-contained-one-way', '(subset(kc, f.core) || subset(f.core, kc))', '(subset(kc, f.core))', ['exact', 'weak']],
  ['match-abbreviation-by-containment', "else if (!f.abbr && (subset(kc, f.core) || subset(f.core, kc))) kind = 'CONTAINED';", "else if (subset(kc, f.core) || subset(f.core, kc)) kind = 'CONTAINED';", ['abbr']],
  ['generic-words-not-dropped', "export const GENERIC = new Set(['fc', 'cf', 'sc', 'afc', 'ac', 'as', 'ss', 'ssc', 'us', 'ud', 'rcd', 'ca', 'sv', 'vfl', 'vfb', 'tsg', 'fsv', 'cd', 'calcio', 'sco', 'ogc', 'rc', 'de']);", 'export const GENERIC = new Set([]);', ['coreWords', 'generic', 'core']],
  ['list-hits-include-the-id-itself', 'if (t.id === excludeId) continue;', '', ['self']],
  ['proposal-ignores-the-proposed-crest', 'hits.filter((h) => cdnOk(h.id)).map((h) => h.id)', 'hits.map((h) => h.id)', ['propCrest']],
  ['other-club-is-never-reached', 'if (hits.length > 0) {', 'if (false) {', ['two', 'wrong200', 'propCrest', 'ambig', 'ctrlAll', 'ctrlC0', 'runFail', 'runCtrl', 'regradeOk', 'regradeUncov', 'fixedPass', 'servedOld']],
  ['unconfirmed-keys-stay-aliases', "r.verdict = 'UNCONFIRMED'; r.detail = ", "r.verdict = 'ALIAS-UNVERIFIED'; r.detail = ", ['unconf']],
  ['no-record-is-graded-weak-match', "row.verdict = 'NO-RECORD';", "row.verdict = 'MATCH-WEAK';", ['noRec', 'echo', 'self']],
  ['record-id-echo-ignored', 'r.names && r.idEcho === true ? { ...r, forms: nameForms(r.names) } : null;', 'r.names ? { ...r, forms: nameForms(r.names) } : null;', ['echo']],
  ['record-crest-mismatch-ignored', "rec.logo === CDN_URL(id) ? 'ok' : 'MISMATCH'", "'ok'", ['logo']],
  ['controls-ignored', 'const badControl = (controls || []).filter((c) => !c.ok);', 'const badControl = [];', ['vVoid']],
  ['required-lists-ignored', 'if (badList.length) return', 'if (false) return', ['vList1', 'vList2']],
  ['read-errors-ignored', 'if (readErrors && readErrors.length) return', 'if (false) return', ['vNet']],
  ['uncovered-ids-ignored', 'if (uncovered && uncovered.length) return', 'if (false) return', ['vUncov', 'regradeUncov']],
  ['failing-rows-pass', 'if (failing.length || badGroups.length) {', 'if (false) {', ['vFail', 'vGroup', 'runFail']],
  ['row-count-guard-removed', 'if (!graded || graded.rows.length !== parse.entries.length)', 'if (!graded)', ['vRows']],
  ['stale-served-page-ignored', "if (served && served.state === 'STALE') return", 'if (false) return', ['vStale', 'servedOld']],
  ['served-id-prefix-matches', '${e.id}(?![0-9])', '${e.id}', ['served']],
  ['different-index-html-ignored', 'if (sameCopy === false) return', 'if (false) return', ['vSame', 'indexDiffers']],
  ['builder-count-ignored-by-the-verdict', 'if (builder !== 1) return {', 'if (false) return {', ['vBuild0', 'vBuild2', 'builderGone']],
  ['unread-tokens-ignored-by-the-verdict', 'if (parse.unread && parse.unread.length) return', 'if (false) return', ['vUnread']],
  ['decimal-value-read-as-integer', "if (!m || (after !== undefined && !/[\\s,/]/.test(after))) { i = refuse(i, 'a value that is not a bare integer'); continue; }", "if (!m) { i = refuse(i, 'a value that is not a bare integer'); continue; }", ['litUnread']],
  ['conflicting-duplicate-not-a-conflict', 'conflict: prev.id !== e.id', 'conflict: false', ['dupe']],
  ['reads-are-not-retried', 'concurrency = 6, sleep = sleepMs, retries = 2 }', 'concurrency = 6, sleep = sleepMs, retries = 0 }', ['retry']],
  ['read-pool-unbounded', 'Array.from({ length: Math.min(size, items.length) }', 'Array.from({ length: items.length }', ['pool']],
  ['log-does-not-end-with-the-verdict', "  out(verdict.word);\n  return { lines, verdict, raw };\n}\n\n// ---------------------------------------------------------------- the self-test", "  return { lines, verdict, raw };\n}\n\n// ---------------------------------------------------------------- the self-test", ['end', 'runFail']],
  ['coverage-line-prints-the-wrong-count', 'checked ${graded.rows.length} of ${entries.length} map keys', 'checked ${s.match} of ${entries.length} map keys', ['runCover']],
  ['unjudgeable-input-still-reads-espn', 'if (!parse.ok || parse.unread.length || entries.length === 0 || builder !== 1) {', 'if (!parse.ok) {', ['builderGone', 'unreadRun']],
  ['list-named-ids-not-used-as-records', "const recs = { ...Object.fromEntries([...buildListIndex(lists).values()].map((t) => [t.id, { status: 200, error: null, idEcho: true, names: t.names, logo: t.logo || null, from: 'list' }])), ...raw.rec };", 'const recs = { ...raw.rec };', ['regradeOk']],
  ['logo-mismatch-proposes-nothing', "row.detail = `the record's own crest is ${rec.logo}, not the URL the page requests`;\n        row.proposal = proposalOf(hits, cdnOk);", "row.detail = `the record's own crest is ${rec.logo}, not the URL the page requests`;", ['lyonProp']],
  ['served-escapes-not-decoded', 'const text = unescapeNonAscii(html);', 'const text = html;', ['servedEsc']],
  ['served-u-escapes-not-decoded', '|\\\\u\\{([0-9A-Fa-f]{1,6})\\}|\\\\u([0-9A-Fa-f]{4})/g', '/g', ['servedEsc']],
  ['served-decodes-ascii-escapes', 'return cp >= 0x80 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;', 'return cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;', ['servedAscii']],
];

const run = (cmd, args, cwd) => new Promise((done) => {
  const t0 = Date.now();
  const c = spawn(cmd, args, { cwd, env: process.env });
  let out = '', err = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { err += d; });
  c.on('close', (exit) => done({ exit, out, err, seconds: (Date.now() - t0) / 1000 }));
});
const failsOf = (out) => out.split('\n').filter((l) => l.startsWith('FAIL  ')).map((l) => l.slice(6));

async function main() {
  const lines = [];
  const say = (l = '') => { lines.push(l); console.log(l); };
  const base = `/tmp/census-mutation-${process.pid}`;
  const original = readFileSync(join(ROOT, SCRIPT), 'utf8');
  say(`# espn-soccer-logo-census mutation proof, ${new Date().toISOString()}. ${ROWS.length} rows over a scratch copy of ${SCRIPT} (${original.length} characters).`);
  say('');
  mkdirSync(base, { recursive: true });
  const ctl = join(base, 'control.mjs');
  copyFileSync(join(ROOT, SCRIPT), ctl);
  const control = await run('node', [ctl, '--self-test'], base);
  const summary = (control.out.match(/^(\d+)\/(\d+) checks passed/m) || []).slice(1).join(' of ');
  say(`control: exit ${control.exit}, ${summary} checks passed, ${failsOf(control.out).length} FAIL line(s), ${control.seconds.toFixed(1)} s`);
  say('');
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < ROWS.length) {
      const i = next++;
      const [id, find, replace, floorKeys] = ROWS[i];
      const floor = floorKeys.map((k) => { if (!L[k]) throw new Error(`row ${id}: no label ${k}`); return L[k]; });
      const occurrences = original.split(find).length - 1;
      if (occurrences !== 1) { results[i] = { id, floor, problem: `the anchor occurs ${occurrences} time(s) in the script, not 1` }; continue; }
      const mutated = original.replace(find, () => replace);
      if (mutated === original) { results[i] = { id, floor, problem: 'the mutated text equals the original' }; continue; }
      const file = join(base, `row-${i}.mjs`);
      writeFileSync(file, mutated);
      if (readFileSync(file, 'utf8') !== mutated) { results[i] = { id, floor, problem: 'the file on disk is not the mutated text' }; continue; }
      const ran = await run('node', [file, '--self-test'], base);
      results[i] = { id, floor, ran, delta: `${original.length} -> ${mutated.length} characters` };
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  let caught = 0;
  const controlFails = new Set(failsOf(control.out));
  for (const r of results) {
    if (r.problem) { say(`NOT AS DECLARED  ${r.id}  ${r.problem}`); continue; }
    const red = failsOf(r.ran.out).filter((l) => !controlFails.has(l));
    const missing = r.floor.filter((f) => !red.some((l) => l.startsWith(f)));
    const extras = red.filter((l) => !r.floor.some((f) => l.startsWith(f)));
    const crashed = r.ran.exit !== 0 && red.length === 0 ? ' (exit non-zero with no FAIL line: the self-test crashed)' : '';
    const crash = /^\S*(Error|TypeError|ReferenceError|SyntaxError)/m.test(r.ran.err) ? `  stderr: ${r.ran.err.split('\n').find((l) => /Error/.test(l)).slice(0, 140)}` : '';
    const ok = missing.length === 0 && r.ran.exit !== 0;
    if (ok) caught++;
    say(`${ok ? 'CAUGHT AS DECLARED' : 'NOT AS DECLARED  '}  ${r.id}  floor ${r.floor.length - missing.length}/${r.floor.length} red, ${extras.length} extra, exit ${r.ran.exit}, ${r.ran.seconds.toFixed(1)} s${crashed}${crash}`);
    for (const m of missing) say(`      NOT RED (declared): ${m}`);
    for (const x of extras.slice(0, 14)) say(`      extra red: ${x.slice(0, 150)}`);
    if (extras.length > 14) say(`      ... ${extras.length - 14} more extra`);
  }
  say('');
  say(`${caught} of ${ROWS.length} rows caught as declared; control ${control.exit === 0 ? 'green' : 'NOT GREEN'}`);
  rmSync(base, { recursive: true, force: true });
  const outAt = process.argv.indexOf('--out');
  if (outAt >= 0) writeFileSync(process.argv[outAt + 1], lines.join('\n') + '\n');
  return caught === ROWS.length && control.exit === 0 ? 0 : 1;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
