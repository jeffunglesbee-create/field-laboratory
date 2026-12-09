#!/usr/bin/env node
// RULE 90 HARNESS for jubilant-bassoon smoke A764 (the NBA display builders print a surname beside a suffix, not the suffix alone).
// Spec: jubilant-bassoon docs/CC-CMD-2026-12-08-nba-suffix-names-last-token.md. LAB-FIRST-A: the proof lives here, the client keeps the CC-CMD, the fix and the smoke block.
//
// "An assertion is not trusted until it has failed on purpose." Every row below changes ONE thing in a COPY of the client's page (index.html, the page the smoke reads) and hands the copy to the client's own
// `node smoke.js <copy>`. A row is AS DECLARED only if the set of smoke labels that turn red is EXACTLY the declared set: an extra red is as much a mismatch as a missing one, because A764 has to move no other
// label (A762's harness, outbox/nba-espn-box-mutation-2026-12-08.mjs in the client, compares its sets the same way and is re-run beside this one).
//
// THE RED SETS BELOW WERE WRITTEN BEFORE THE FIRST RUN, from the mechanism, and the first run's output is kept beside the final one (nba-suffix-names-mutation-first-run-2026-12-08.{txt,json}) if it differed.
// The mechanism, in four lines:
//   N1 foul line, N2 [NBA BOX] and [LEADERS], N3 [ON COURT], N5 officials: each runs the real text of the builders (or the officials statement) over a DESIGNED cache entry that holds a suffixed name, so a builder that
//      stops calling lastNameOf, or a helper that stops keeping the suffix, turns the case red. N4 runs lastNameOf alone, on the 31 real names and 16 designed edge names, one of them for each of the seven suffix tokens.
//   The pre-existing label MLBKEY-002 runs the real lastNameOf with the real token set on "Bobby Witt Jr.", "Trey Lynch IV" and "Kevin Gausman", so it goes red when 'jr.' or 'iv' is lost or the helper is broken.
//   SCOUT-ARSENAL-1 pins the TEXT `function lastNameOf(fullNameOrObj)`; it goes red only when that text is gone. No smoke label runs _bdbNameKey, the other reader of the token set.
//   A762 and A764 share one sandbox (A764 reuses A762's cut text) and A762's sandbox now holds lastNameOf too: a rename that stops the cut turns the coverage label of BOTH blocks red, and every case in both.
//   A762's cases print only PLAIN names (Zubac, Nembhard, Nesmith, Haliburton, Siakam, Adebayo), so a helper that mangles a plain name turns the A762 cases that print a builder line red (R2, R4, F1; F4 reads
//   only the line's truthiness), and a helper that mangles a suffixed name does not.
//   AMENDED BEFORE THE FIRST HARNESS RUN (the first run of the SMOKE on the fixed page showed it, not a harness run): rows H4 and P1 carry the A762 labels above. The first smoke run on the fixed page had four A762
//   labels red (R2, R4, F1, F4) because A762's sandbox did not yet hold lastNameOf; A762's piece list gained the token set and the helper, and A764 now reuses A762's sandbox text.
//   AMENDED 2026-12-09, before the re-run: A762 gained R11, R12 and R13 (the single-flight wrapper on fetchNBALiveBoxscore; client commit to follow, harness rows W1 to W7 in the client's outbox/nba-espn-box-mutation-2026-12-08.mjs).
//      They are labels of the same block and of the same sandbox, so row P1 (a rename that stops the cut) lists them with the rest of A762_ALL. No other row here is declared to move them: none of the three prints a name.
//   AMENDED 2026-12-09 for the retire of the NBA on-court list and the stint figure (field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, section 6; live probe 48226304243: U1 fails, "L2 five active:true per team: 49 of 50 team-readings").
//      Declared BEFORE the re-run, from the mechanism. Before this amendment the harness ABORTED on its first anchor, as it must: `node outbox/nba-suffix-names-mutation-2026-12-08.mjs --anchors-only` printed
//      `ABORT E2: the anchor occurs 0 times` (the on-court builder is gone, kept in outbox/nba-suffix-names-mutation-abort-before-amendment-2026-12-09.txt).
//      (a) buildNBAOncourtContext was removed, so smoke case A764/N3 was retired with it (the case ids keep their numbers) and the two rows that mutated its name expressions, E2 and E3, are dropped with their anchors HOME and AWAY.
//      (b) Every row that declared all five A764 cases declares the four that remain (ALL5 became ALL4): H1 to H4, T2, P1, P2. T5 (the token 'ii' dropped) declared N1, N3 and N4: N3 held the on-court names, so it declares N1 and N4.
//      (c) A762 gained R14 (fetchRosterAdvantage over the in-play document), a case of the same sandbox: row P1 lists it with the rest of A762_ALL. R14 prints no name through lastNameOf (the leaders it reads are the shaper's own strings), so row H4 does not gain it.
//      (d) Every other row is declared unchanged.
//
// THE ANCHORS ARE ASSERTED: a mutation whose anchor is not found exactly once in the page, that changes nothing, or whose result no longer parses, ABORTS the run (exit 3). "NOT CAUGHT" with no mutation applied would
// be worse than no test (Rule 90, corollary). The control row Z0 (the page as committed) must be green or nothing below means anything.
//
//   node outbox/nba-suffix-names-mutation-2026-12-08.mjs [--client DIR] [--tmp DIR] [--out PREFIX] [--only Z0,E1] [--anchors-only] [--jobs N]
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
const TMP_ROOT = path.resolve(opt('--tmp', path.join(os.tmpdir(), 'nba-suffix-mutants')));
const OUT = opt('--out', '');
const ONLY = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null;
const JOBS = Math.max(1, Number(opt('--jobs', '3')));
const ANCHORS_ONLY = args.includes('--anchors-only');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const PAGE_PATH = path.join(CLIENT, 'index.html'), SMOKE_PATH = path.join(CLIENT, 'smoke.js'), FIELD_PATH = path.join(CLIENT, 'src/legacy/field.js');
const page = fs.readFileSync(PAGE_PATH, 'utf8');
const harnessSha = sha(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'));
const git = (...a) => { try { return execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8' }).trim(); } catch (e) { return `unreadable (${String(e.message).split('\n')[0]})`; } };

// ── the expressions, as the FIXED page has them (anchors) and as the old rule had them (what a revert puts back) ──────────────────────────────────────────────────────────────────────────────────────────────
const OLDX = "split(' ').slice(-1)[0]";
const A = {
  FOUL: '.map(p => `${lastNameOf(p.name)} ${p.fouls} fouls (${p.tricode})`);',
  LDR: 'return `${lastNameOf(l.name)} ${stats.join(\'/\')} (${l.tricode})`;',
  BOX: 'const last = lastNameOf(p.name);',
  OFF: "const _refs=_bs30.officials.map(o=>lastNameOf(o.name)).join('/');",
  TOKENS: "const _MLB_SUFFIX_TOKENS = new Set(['jr','jr.','sr','sr.','ii','iii','iv']);",
  KEEP: 'return `${parts.pop() || \'\'} ${suffix}`.trim();',
  LOWER: '_MLB_SUFFIX_TOKENS.has(parts[parts.length - 1].toLowerCase())',
  LASTRET: "  return parts.pop() || '';\n}",
  FN: 'function lastNameOf(fullNameOrObj) {',
  OFFCUT: 'const _refs=_bs30.officials.map(',
};
const e = (find, repl) => ({ find, repl });
const dropToken = (tok) => e(A.TOKENS, A.TOKENS.replace(new RegExp(`'${tok.replace('.', '\\.')}',?`), '').replace(',]', ']'));
const N = (...xs) => xs.map((x) => `A764/${x}`);
const ALL4 = N('N1', 'N2', 'N4', 'N5');   // N3 (the on-court builder's case) was retired 2026-12-09
const MLB = ['MLBKEY-002'];
const A762 = (...xs) => xs.map((x) => `A762/${x}`);
const A762_ALL = [...A762('R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9', 'R10', 'R11', 'R12', 'R13', 'R14', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'), 'A762'];

// ── the rows: the red set of each is declared here, before any run ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const ROWS = [
  { id: 'Z0', what: 'control: the page as committed', edits: [], red: [] },
  { id: 'E1', what: '[FOUL TROUBLE] takes the last token again (the old rule at the foul line)', edits: [e(A.FOUL, A.FOUL.replace('lastNameOf(p.name)', `p.name.${OLDX}`))], red: N('N1') },
  { id: 'E4', what: '[LEADERS] takes the last token again', edits: [e(A.LDR, A.LDR.replace('lastNameOf(l.name)', `l.name.${OLDX}`))], red: N('N2') },
  { id: 'E5', what: '[NBA BOX] takes the last token again', edits: [e(A.BOX, A.BOX.replace('lastNameOf(p.name)', `p.name.${OLDX}`))], red: N('N2') },
  { id: 'E6', what: 'the compound prompt\'s officials line takes the last token again', edits: [e(A.OFF, A.OFF.replace('lastNameOf(o.name)', `o.name.${OLDX}`))], red: N('N5') },
  { id: 'H1', what: 'the helper\'s token set is empty: no suffix is ever recognised', edits: [e(A.TOKENS, 'const _MLB_SUFFIX_TOKENS = new Set([]);')], red: [...ALL4, ...MLB] },
  { id: 'H2', what: 'the helper recognises the suffix but returns the surname alone', edits: [e(A.KEEP, "return `${parts.pop() || ''}`.trim();")], red: [...ALL4, ...MLB] },
  { id: 'H3', what: 'the helper compares the token with the set case-sensitively (every token in the set is lower case, the names are not)', edits: [e(A.LOWER, '_MLB_SUFFIX_TOKENS.has(parts[parts.length - 1])')], red: [...ALL4, ...MLB] },
  { id: 'H4', what: 'the helper returns the FIRST token of a name that has no suffix (a plain name prints its given name)', edits: [e(A.LASTRET, "  return parts.shift() || '';\n}")], red: [...ALL4, ...MLB, ...A762('R2', 'R4', 'F1')] },
  { id: 'H5', what: 'EQUIVALENT: the seven tokens in another order (the set is the same)', edits: [e(A.TOKENS, "const _MLB_SUFFIX_TOKENS = new Set(['iv','iii','ii','sr.','sr','jr.','jr']);")], red: [] },
  { id: 'T1', what: "the token 'jr' (no dot) is dropped", edits: [dropToken('jr')], red: N('N4') },
  { id: 'T2', what: "the token 'jr.' is dropped", edits: [dropToken('jr.')], red: [...ALL4, ...MLB] },
  { id: 'T3', what: "the token 'sr' (no dot) is dropped", edits: [dropToken('sr')], red: N('N4') },
  { id: 'T4', what: "the token 'sr.' is dropped", edits: [dropToken('sr.')], red: N('N4') },
  { id: 'T5', what: "the token 'ii' is dropped", edits: [dropToken('ii')], red: N('N1', 'N4') },
  { id: 'T6', what: "the token 'iii' is dropped", edits: [dropToken('iii')], red: N('N4') },
  { id: 'T7', what: "the token 'iv' is dropped", edits: [dropToken('iv')], red: [...N('N4'), ...MLB] },
  { id: 'P1', what: 'lastNameOf cannot be cut out of the page (renamed): neither A762 nor A764 can run (one shared sandbox), and the two labels that read its text go red', edits: [e(A.FN, 'function lastNameOfX(fullNameOrObj) {')], red: [...ALL4, 'A764', ...A762_ALL, 'SCOUT-ARSENAL-1', ...MLB] },
  { id: 'P2', what: 'the officials statement cannot be cut out of the page (variable renamed): A764 cannot run', edits: [e(A.OFFCUT, 'const _refs2=_bs30.officials.map(')], red: [...ALL4, 'A764'] },
];

// ── apply: every anchor must occur exactly once, every edit must change the text, the result must still parse ──────────────────────────────────────────────────────────────────────────────────────────────────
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
// The page's main script block (a <script type="module">: it holds import statements), cut from the page and syntax-checked as an ES module (`node --check` on a .mjs file); the mutant must not be red for a syntax error.
const CHECK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nba-suffix-check-'));
const parses = (text) => {
  const at = text.indexOf('function lastNameOf');   // the prefix, so that row P1 (the function renamed lastNameOfX) still finds its block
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
if (ANCHORS_ONLY) {
  console.log(`anchors: ${anchorsOk} of ${anchorsNeeded} found exactly once and applied across ${mutants.length} rows; every mutated page parses`);
  process.exit(0);
}

// ── run: node <client>/smoke.js <mutated copy>, from the client's directory (the smoke reads docs/ and field_utils.js relative to it) ──────────────────────────────────────────────────────────────────────────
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
  r.verdict =r.ran && JSON.stringify(r.declared) === JSON.stringify(r.observed) && r.failed === r.observed.length ? 'AS-DECLARED' : 'MISMATCH';
}

// ── report ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };
say('# NBA suffix names, mutation proof for smoke A764, 2026-12-08');
say(`harness sha256[0:16] ${harnessSha}; client ${CLIENT}`);
say(`client HEAD ${git('rev-parse', 'HEAD')}; files read: index.html sha256[0:16] ${sha(page)}, smoke.js ${sha(fs.readFileSync(SMOKE_PATH, 'utf8'))}, src/legacy/field.js ${sha(fs.readFileSync(FIELD_PATH, 'utf8'))}`);
const dirty = git('status', '--porcelain', '--', 'index.html', 'smoke.js', 'src/legacy/field.js', 'sw.js');
say(dirty === '' ? 'those files are unmodified relative to HEAD' : `uncommitted changes in the files read: ${dirty.replace(/\s+/g, ' ')}`);
say(`client working tree before and after the runs: ${before === after ? 'identical (the harness wrote nothing into it)' : 'CHANGED DURING THE RUN'}`);
say();
for (const r of results) {
  say(`${r.id.padEnd(3)} ${r.verdict.padEnd(11)} failed=${String(r.failed).padStart(2)}  ${r.what}`);
  say(`      declared: [${r.declared.map((x) => x.replace('A764/', '')).join(', ')}]`);
  say(`      observed: [${r.observed.map((x) => x.replace('A764/', '')).join(', ')}]`);
}
const bad = results.filter((r) => r.verdict !== 'AS-DECLARED');
const equiv = results.filter((r) => r.declared.length === 0 && r.id !== 'Z0').length;
say();
say(`coverage: ${results.length} of ${ROWS.length} rows run (${results.length - 1 - equiv} mutants that must turn labels red, ${equiv} equivalent survivor declared, 1 control); anchors found exactly once and applied: ${anchorsOk} of ${anchorsNeeded}; every mutated page parses`);
say(`${results.length - bad.length} of ${results.length} rows behaved as declared (the red set compared exactly, other labels included).`);
say('not mutated: the sandbox in A764 (vm, stubs), the caches\' designed entries, teamNick/_gameSport/_multiWordNicks (unchanged code the cases run), and the places this fix does not touch (the two qMap matchers, the clutch lookup, the loader, the NHL and soccer name expressions).');
if (before !== after) say('ABORT-LEVEL: the client working tree changed during the run.');
if (OUT) {
  fs.writeFileSync(`${OUT}.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}.json`, JSON.stringify({ spec: 'A764', harnessSha, clientHead: git('rev-parse', 'HEAD'), pageSha: sha(page), rows: results.map(({ id, what, declared, observed, passed, failed, verdict }) => ({ id, what, declared, observed, passed, failed, verdict })), anchorsOk, anchorsNeeded }, null, 2) + '\n');
}
process.exit(bad.length || before !== after || results.length !== ROWS.length && !ONLY ? 1 : 0);
