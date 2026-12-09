#!/usr/bin/env node
// RULE 90 HARNESS for the retire of the NBA on-court list and the live stint figure in jubilant-bassoon (smoke A762 R1, R14, S4, S5; A502 and A764 loosened).
// Spec: field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "LIVE PROBE RESULT 2026-12-09" (section 6: U0 holds, U1 fails 49 of 50 team-readings, U2 holds) and its R1.
// LAB-FIRST-A: the proof lives here; the client keeps the retire, the smoke assertions and the CC-CMD pointers.
//
// "An assertion is not trusted until it has failed on purpose." Every row below changes ONE thing in a COPY of the client's page (index.html, the page the smoke reads) and hands the copy to the client's own
// `node smoke.js <copy>`. A row is AS DECLARED only if the set of smoke labels that turn red is EXACTLY the declared set: an extra red is as much a mismatch as a missing one.
//
// THE RED SETS BELOW WERE WRITTEN BEFORE THE FIRST HARNESS RUN, from the mechanism (the declaration file, with its two stages, was written 2026-12-09T06:27:15Z and amended 06:36:57Z, both before any run of the rows;
// its sha256[0:16] after the amendment was a82ddafbef72f073). Two smoke runs on the whole page came first and are part of the record:
//   PRE-RETIRE CHECK 1 (the revised smoke on the UNRETIRED page, HEAD 7e392f7c): declared red {A762/R1, A762/S5}; observed exactly that (1326 passed, 2 failed).
//   PRE-RETIRE CHECK 2 (the same, after R14 was added): declared red {A762/R1, A762/R14, A762/S5}; observed exactly that (1326 passed, 3 failed). R14 FIRST RAN RED ON BOTH TREES FOR THE WRONG REASON:
//     the sandbox did not hold parseESPNPlays, so fetchRosterAdvantage threw a ReferenceError (got keys null, errors 1). The red set matched the declaration by coincidence. The piece was added; on the unretired
//     page R14 is now red because the result carries awayStintNet and homeStintNet (the declared reason), and on the retired page it is green (1329 passed, 0 failed). Row K5 below makes that failure mode a row.
// Rows K4 and K5 were added to the declaration while this file was written, before any harness run (neither is in the scratch declaration; both are declared below with their reasons).
// The mechanism, in five lines:
//   S5 counts sixteen names in the RAW page text (comments included) and the word "oncourt" in any case; a name that is anywhere on the page, in code or in a comment, turns it red and nothing else.
//   R1 pins the four keys of fetchNBALiveBoxscore's result; R14 RUNS fetchRosterAdvantage over the in-play document and pins: two requests, the two caches filled, the result's keys (no stint fields).
//   S4 pins, in comment-free text, the one statement `await fetchNBALiveBoxscore(eidR);`. It cannot see a guard that is never true; R14 can. It cannot see a missing `await`; R14 cannot either (declared survivor, W3).
//   The pins are text and the page is read in two ways: raw (S5) and comment-free (S4, through the page's own pageWithoutComments). A name put back as a COMMENT therefore moves S5 and nothing else.
//   No smoke label reads src/legacy/field.js: the sync between it and the page is the pre-commit hook's block check (scripts/check-html-block-matches-source.mjs), so mutants here are copies of the page alone.
//
// THE ANCHORS ARE ASSERTED: a mutation whose anchor is not found exactly once in the page, that changes nothing, or whose result no longer parses, ABORTS the run (exit 3). "NOT CAUGHT" with no mutation applied would
// be worse than no test (Rule 90, corollary). The control row Z0 (the page as it is) must be green or nothing below means anything.
//
//   node outbox/retire-oncourt-stint-mutation-2026-12-09.mjs [--client DIR] [--tmp DIR] [--out PREFIX] [--only Z0,W1] [--anchors-only] [--jobs N]
//   Coverage is printed in the last lines (Rule 91): rows run of rows declared, anchors found once and applied of anchors needed. Exit 0 only if every row ran and behaved as declared.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const CLIENT = path.resolve(opt('--client', '/home/user/jubilant-bassoon'));
const TMP_ROOT = path.resolve(opt('--tmp', path.join(os.tmpdir(), 'retire-oncourt-mutants')));
const OUT = opt('--out', '');
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const JOBS = Math.max(1, Number(opt('--jobs', '3')));
const ANCHORS_ONLY = args.includes('--anchors-only');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const PAGE_PATH = path.join(CLIENT, 'index.html'), SMOKE_PATH = path.join(CLIENT, 'smoke.js'), FIELD_PATH = path.join(CLIENT, 'src/legacy/field.js');
const page = fs.readFileSync(PAGE_PATH, 'utf8');
const harnessSha = sha(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'));
const git = (...a) => { try { return execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8' }).trim(); } catch (e) { return `unreadable (${String(e.message).split('\n')[0]})`; } };

// ── anchors in the RETIRED page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const A = {
  SECTION: '// ── buildFoulTroubleContext (Gap 3)',                                                    // a comment line is put before this one
  WARM: '    if (eidR) await fetchNBALiveBoxscore(eidR);',
  RESULT_FT: '      foulTrouble:  box.period == null ? null : [...box.home.foulTrouble, ...box.away.foulTrouble],',
  PARSE_RET: "  return { homeLineup: hl, awayLineup: al, source: 'espn' };",
  RAI_SRC: "      pbpSource: pbpData?.source || 'boxscore',",
  CSS_EDGE: '.rai-edge{font-size:.63rem;color:var(--smoke);margin-top:.25rem;border-top:1px solid rgba(255,255,255,.07);padding-top:.25rem}',
  PBP: '    let pbpData = null;',
};
const e = (find, repl) => ({ find, repl });
const putBack = (text) => e(A.SECTION, `// ${text}\n${A.SECTION}`);   // the name comes back as one comment line (valid JS, no behaviour)
const NAMES = ['buildNBAOncourtContext', 'homeOncourt', 'awayOncourt', 'homeStintPM', 'awayStintPM', 'homeStintNet', 'awayStintNet', 'stintLabel',
  'hStint', 'aStint', 'rai-stint', 'tier0Data', 'pm30-nba-rai-tier0', 'pm30-nba-rai-stint-blend', '[ON COURT]', '0.4 * p.plusMinus', 'oncourt'];
const S5 = ['A762/S5'];
const R1 = ['A762/R1'], R14 = ['A762/R14'], S4 = ['A762/S4'];

// ── the rows: the red set of each is declared here, before any run ───────────────────────────────────────────────────────────────────────────────────────
const ROWS = [
  { id: 'Z0', what: 'control: the page as it is (retired)', edits: [], red: [] },
  ...NAMES.map((n, i) => ({ id: `N${String(i + 1).padStart(2, '0')}`, what: `the name ${JSON.stringify(n)} comes back as a comment line`, edits: [putBack(n)], red: S5 })),
  { id: 'W1', what: 'the warm-up read is commented out: no request, nothing cached; the pin loses its statement', edits: [e(A.WARM, '    // if (eidR) await fetchNBALiveBoxscore(eidR);')], red: [...R14, ...S4] },
  { id: 'W2', what: 'the warm-up read sits behind a guard that is never true: the text survives, the read is dead (the survivor R14 exists to kill)', edits: [e(A.WARM, '    if (false && eidR) await fetchNBALiveBoxscore(eidR);')], red: R14 },
  { id: 'W3', what: 'the warm-up read is not awaited: the request is still issued and the read still lands (declared SURVIVOR of R14); the pin needs the await', edits: [e(A.WARM, '    if (eidR) fetchNBALiveBoxscore(eidR);')], red: S4 },
  { id: 'K1', what: 'the key `oncourt: [],` comes back in the live-box result', edits: [e(A.RESULT_FT, `      oncourt:      [],\n${A.RESULT_FT}`)], red: [...R1, ...S5] },
  { id: 'K2', what: 'the CSS rule .rai-stint{...} comes back (page only: CSS is outside the sync)', edits: [e(A.CSS_EDGE, `${A.CSS_EDGE}\n.rai-stint{color:var(--muted);font-size:.6rem;font-weight:400}`)], red: S5 },
  { id: 'K3', what: 'homeStintNet and awayStintNet come back in parseESPNPlays\' return', edits: [e(A.PARSE_RET, "  return { homeLineup: hl, awayLineup: al, homeStintNet: null, awayStintNet: null, source: 'espn' };")], red: S5 },
  { id: 'K4', what: 'the lineup result carries homeStintNet again', edits: [e(A.RAI_SRC, `      homeStintNet: pbpData?.homeStintNet ?? null,\n${A.RAI_SRC}`)], red: [...R14, ...S5] },
  { id: 'K5', what: 'the old Tier 0 hand-off comes back as CODE (`let pbpData = tier0Data;` with no tier0Data): fetchRosterAdvantage throws, returns null (the failure R14 first showed)', edits: [e(A.PBP, '    let pbpData = tier0Data;')], red: [...R14, ...S5] },
];

// ── apply: every anchor must occur exactly once, every edit must change the text, the result must still parse ──────────────────────────────────────────────
const count = (hay, needle) => hay.split(needle).length - 1;
let anchorsNeeded = 0, anchorsOk = 0;
const apply = (row) => {
  let text = page;
  for (const ed of row.edits) {
    anchorsNeeded++;
    const n = count(text, ed.find);
    if (n !== 1) { console.error(`ABORT ${row.id}: the anchor occurs ${n} times (must be exactly 1): ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    if (ed.repl === ed.find) { console.error(`ABORT ${row.id}: the edit changes nothing: ${JSON.stringify(ed.find.slice(0, 120))}`); process.exit(3); }
    text = text.replace(ed.find, () => ed.repl);
    anchorsOk++;
  }
  return text;
};
// The page's main script block (a <script type="module">: it holds import statements), cut from the page and syntax-checked as an ES module; the mutant must not be red for a syntax error.
const CHECK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'retire-oncourt-check-'));
const parses = (text) => {
  const at = text.indexOf('function lastNameOf');
  const open = text.lastIndexOf('<script type="module">', at), close = text.indexOf('</script>', at);
  if (at < 0 || open < 0 || close < 0) return 'no module script block around lastNameOf';
  const body = text.slice(text.indexOf('>', open) + 1, close);
  const file = path.join(CHECK_DIR, 'block.mjs');
  fs.writeFileSync(file, body);
  try { execFileSync(process.execPath, ['--check', file], { stdio: ['ignore', 'pipe', 'pipe'] }); return null; } catch (err) { return String(err.stderr || err.message).split('\n').filter(Boolean).slice(0, 3).join(' | ').slice(0, 220); }
};
const mutants = ROWS.filter((r) => !ONLY || ONLY.has(r.id)).map((r) => {
  const text = apply(r);
  const bad = parses(text);
  if (bad) { console.error(`ABORT ${r.id}: the mutated page does not parse (${bad})`); process.exit(3); }
  return { ...r, text };
});
fs.rmSync(CHECK_DIR, { recursive: true, force: true });
// The control must be a retired page: none of the names the rows put back may be on it, or a row would test nothing.
const namesOnPage = NAMES.filter((n) => count(page, n) > 0);
if (namesOnPage.length) { console.error(`ABORT: the page already holds retired names (${namesOnPage.join(', ')}); the rows would put back what is there`); process.exit(3); }
if (ANCHORS_ONLY) {
  console.log(`anchors: ${anchorsOk} of ${anchorsNeeded} found exactly once and applied across ${mutants.length} rows; every mutated page parses; none of the ${NAMES.length} names is on the page`);
  process.exit(0);
}

// ── run: node <client>/smoke.js <mutated copy>, from the client's directory (the smoke reads docs/ and field_utils.js relative to it) ───────────────────────────
fs.rmSync(TMP_ROOT, { recursive: true, force: true });
fs.mkdirSync(TMP_ROOT, { recursive: true });
const before = git('status', '--porcelain');
const runOne = (m) => new Promise((resolve) => {
  const dir = path.join(TMP_ROOT, m.id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'index.html');
  fs.writeFileSync(file, m.text);
  const child = spawn(process.execPath, [SMOKE_PATH, file], { cwd: CLIENT, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  const timer = setTimeout(() => child.kill('SIGKILL'), 240000);
  child.on('close', () => {
    clearTimeout(timer);
    const res = out.match(/── Results: (\d+) passed, (\d+) failed/);
    const red = [...new Set([...out.matchAll(/^\s*❌\s+(\S+)/gm)].map((x) => x[1]))].sort();
    resolve({ id: m.id, what: m.what, declared: [...m.red].sort(), observed: red, passed: res ? Number(res[1]) : null, failed: res ? Number(res[2]) : null, ran: !!res });
  });
});
const results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.min(JOBS, mutants.length) }, async () => {
  while (next < mutants.length) { const m = mutants[next++]; results.push(await runOne(m)); }
}));
fs.rmSync(TMP_ROOT, { recursive: true, force: true });
const after = git('status', '--porcelain');
const order = new Map(ROWS.map((r, i) => [r.id, i]));
results.sort((a, b) => order.get(a.id) - order.get(b.id));
for (const r of results) {
  // The smoke's own count of failures must equal the number of red labels this harness read: a red line it could not parse would otherwise hide.
  r.verdict = r.ran && JSON.stringify(r.declared) === JSON.stringify(r.observed) && r.failed === r.observed.length ? 'AS-DECLARED' : 'MISMATCH';
}

// ── report ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };
say('# Retire of the NBA on-court list and the stint figure, mutation proof for smoke A762 (R1, R14, S4, S5), 2026-12-09');
say(`harness sha256[0:16] ${harnessSha}; client ${CLIENT}`);
say(`client HEAD ${git('rev-parse', 'HEAD')}; files read: index.html sha256[0:16] ${sha(page)}, smoke.js ${sha(fs.readFileSync(SMOKE_PATH, 'utf8'))}, src/legacy/field.js ${sha(fs.readFileSync(FIELD_PATH, 'utf8'))}`);
const dirty = git('status', '--porcelain', '--', 'index.html', 'smoke.js', 'src/legacy/field.js', 'sw.js');
say(dirty === '' ? 'those files are unmodified relative to HEAD' : `uncommitted changes in the files read: ${dirty.replace(/\s+/g, ' ')}`);
say(`client working tree before and after the runs: ${before === after ? 'identical (the harness wrote nothing into it)' : 'CHANGED DURING THE RUN'}`);
say();
for (const r of results) {
  say(`${r.id.padEnd(3)} ${r.verdict.padEnd(11)} failed=${String(r.failed).padStart(2)}  ${r.what}`);
  say(`      declared: [${r.declared.join(', ')}]`);
  say(`      observed: [${r.observed.join(', ')}]`);
}
const bad = results.filter((r) => r.verdict !== 'AS-DECLARED');
const survivors = results.filter((r) => r.declared.length === 0 && r.id !== 'Z0').length;
say();
say(`coverage: ${results.length} of ${ROWS.length} rows run (1 control, ${NAMES.length} name rows, 3 warm-up rows, 5 key/CSS/code rows); anchors found exactly once and applied: ${anchorsOk} of ${anchorsNeeded}; every mutated page parses; ${survivors} row(s) declared to leave the smoke green`);
say(`${results.length - bad.length} of ${results.length} rows behaved as declared (the red set compared exactly, other labels included).`);
say('not mutated: the sandbox in A762 (vm, stubs: fetch, the clock, AbortSignal, captureFieldError, fetchBDLSeasonAverages), the fixture, the Tier 2 and Tier 3 lineup code (unchanged), the render code of Lineup Edge (buildRaiCardLine, buildRaiSheetSection: no smoke label runs them; the retire removed the two template insertions, and S5 pins the names).');
say('declared survivor of R14: W3 (the await). The pin S4 catches it; a runtime effect of the missing await would be the caches landing after the lineup read, which no case here observes.');
if (before !== after) say('ABORT-LEVEL: the client working tree changed during the run.');
if (OUT) {
  fs.writeFileSync(`${OUT}.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}.json`, JSON.stringify({ spec: 'A762 retire 2026-12-09', harnessSha, clientHead: git('rev-parse', 'HEAD'), pageSha: sha(page), rows: results.map(({ id, what, declared, observed, passed, failed, verdict }) => ({ id, what, declared, observed, passed, failed, verdict })), anchorsOk, anchorsNeeded, rowsDeclared: ROWS.length, rowsRun: results.length }, null, 1) + '\n');
}
process.exit(bad.length || before !== after || (results.length !== ROWS.length && !ONLY) ? 1 : 0);
