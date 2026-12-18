#!/usr/bin/env node
// Rehearsal of scripts/probe-client-soccer-reader.mjs, the comparison probe, on a stand-in relay (LAB-FIRST-A; field-relay-nba
// docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md, "Rulings of 2026-12-17", 2b item 2, the span).
//
// WHY THIS EXISTS. The probe is runner-only: it needs the relay's /d1/execute (behind RELAY_SHARED_SECRET) and the ESPN summary
// route, and neither is reachable from this job. Its verdict logic (the exit codes 0, 3 and 4, the smoke path, the denominator
// printed beside every PASS) was therefore proven by nothing the repository keeps. A first rehearsal, run by hand on 2026-12-18,
// found a smoke run that printed `STOP ... N does not stand` and then `PASS ... N stands` two lines later: a PASS that contradicts
// the verdict above it. This script keeps that rehearsal, so the next edit to the probe meets it.
//
// WHAT IT DOES. It starts a server on 127.0.0.1 that answers the two calls the probe makes (POST /d1/execute with the secret
// header, GET the ESPN summary the client itself would request), copies the client's text with its ESPN_SUMMARY_RELAY pointed at
// that server, and runs the REAL probe (and the real library) as a child process in a scratch directory, then asserts the exit
// code, the printed lines and the artifact it wrote, for ten scenarios built from synthetic summaries:
//   1 clean       8 games of 100 minutes each          -> exit 0, "N STANDS", a PASS line that says so, the cap NOT JUDGED (EXPECT_SPAN_CAP unset)
//   2 outliers    two of the 8 span 60 days and 22 h   -> exit 4, both named by id and span, longest first, no PASS line
//   3 smoke       the same data with PROBE_LIMIT=6     -> exit 0, the verdict printed, a SMOKE line, no PASS line
// and seven that run the span-cap oracle (EXPECT_SPAN_CAP, the second half of "Rulings of 2026-12-17", 2b item 4), each against the client
// as it is (it carries the cap) or the same text with the cap removed:
//   4 yes, clean                 -> exit 0, a PASS line with the cap's denominator
//   5 yes, outliers, the cap     -> the two games over N refused although their tally agrees: 0 differ, exit 4 (N does not stand)
//   6 yes, outliers, no cap      -> exit 5, both games named: the client wrote what the rule says to refuse
//   7 no,  outliers, the cap     -> exit 5, both games named: the client refused what it is declared not to
//   8 no,  outliers, no cap      -> consistent: 0 differ, exit 4
//   9 a typo ("maybe")           -> exit 1 before any request
//  10 yes, smoke, no cap         -> exit 5 on a smoke run too, with the smoke denominator
// The summaries are SYNTHETIC (the shape the client's reader destructures). They test the probe's logic; they are not ESPN data.
//
// --self-test then breaks the probe (twenty-two breaks, each declared with what it must turn red) and requires every break to turn at
// least one assertion red (Rule 90: an assertion is not trusted until it has failed on purpose). Each break asserts its anchor
// occurs exactly once and was applied; a break that changed nothing is a failure of this script, not a pass.
//
//   CLIENT_SRC=<field.js> RELAY_SRC=<relay scripts/drama-backfill.mjs> node scripts/rehearse-probe-client-soccer-reader.mjs [--self-test]
//
// CLIENT_SRC defaults to .client-src/src/legacy/field.js and RELAY_SRC to .relay-src/scripts/drama-backfill.mjs (checkouts of
// jubilant-bassoon and field-relay-nba). There is no fallback: a missing file is a failure. The child's environment is a whitelist,
// so no credential reaches it; the secret it is given is the literal below and the stand-in is the only thing that reads it.

import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PROBE = join(HERE, 'probe-client-soccer-reader.mjs');
const LIB = join(HERE, 'client-soccer-reader-lib.mjs');
const CLIENT_SRC = resolve(process.env.CLIENT_SRC || '.client-src/src/legacy/field.js');
const RELAY_SRC = resolve(process.env.RELAY_SRC || '.relay-src/scripts/drama-backfill.mjs');
const SECRET = 'rehearsal-not-a-secret';
const SPORT = 'Serie A';
const TIMEOUT_MS = 60000;

// ---- the synthetic games: a home goal at minute 0 and an away goal `span` minutes later, a stored final of 1-1 ----
const t0 = Date.parse('2026-06-15T18:00:00Z');
const at = (min) => new Date(t0 + min * 60000).toISOString();
const goal = (team, min) => ({ team: { id: team }, scoringPlay: true, wallclock: at(min), period: { number: 1 }, clock: { displayValue: `${Math.min(min, 90)}'` } });
const summaryOf = (spanMin) => ({
  header: { competitions: [{ competitors: [{ homeAway: 'home', team: { id: 'H' } }, { homeAway: 'away', team: { id: 'A' } }] }] },
  keyEvents: [goal('H', 0), goal('A', spanMin)],
});
const rowOf = (n) => ({ id: `rehearsal-${n}`, sport: SPORT, date: '2026-06-15', home: 'Home', away: 'Away', home_score: 1, away_score: 1, espn_event_id: String(n), drama_peak: 50 });
const CLEAN = [100, 100, 100, 100, 100, 100, 100, 100];
const OUTLIERS = [86400, 1320, 100, 100, 100, 100, 100, 100]; // 1440 h and 22 h, the first two rows

/** The relay, as far as the probe sees it. `requests` records what the probe asked, so the assertions can read it. */
function standIn(spans) {
  const requests = { d1: [], summaries: 0 };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://stand-in.invalid');
    if (req.method === 'POST' && url.pathname === '/d1/execute') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let parsed = {};
        try { parsed = JSON.parse(body); } catch { /* an unparseable body is recorded as an empty statement, which no assertion accepts */ }
        const sql = String(parsed.sql || '');
        const hasSecret = req.headers['x-field-relay'] === SECRET;
        requests.d1.push({ sql, params: parsed.params || [], hasSecret });
        res.setHeader('Content-Type', 'application/json');
        if (!hasSecret) { res.statusCode = 401; res.end(JSON.stringify({ success: false, error: 'stand-in: the shared secret is missing' })); return; }
        const results = /GROUP BY sport/i.test(sql)
          ? [{ sport: SPORT, total: spans.length, scored: spans.length, eligible: spans.length }, { sport: 'MLB', total: 3, scored: 3, eligible: 3 }]
          : spans.map((_, i) => rowOf(i + 1));
        res.end(JSON.stringify({ success: true, results }));
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/espn-summary/sports/soccer/fifa.world/summary') {
      requests.summaries++;
      const span = spans[Number(url.searchParams.get('event')) - 1];
      res.setHeader('Content-Type', 'application/json');
      if (span === undefined) { res.statusCode = 404; res.end('{}'); return; }
      res.end(JSON.stringify(summaryOf(span)));
      return;
    }
    res.statusCode = 404;
    res.end('stand-in: no such route');
  });
  return { server, requests };
}

/** Runs the probe (the given text) against a stand-in serving `spans`; returns what it printed, its exit code and its artifact.
 *  `expect` is what EXPECT_SPAN_CAP is set to (left out of the child's environment when undefined). */
async function runProbe(probeText, libText, clientText, { spans, limit, expect }) {
  const dir = mkdtempSync(join(tmpdir(), 'probe-rehearsal-'));
  const si = standIn(spans);
  await new Promise((r) => si.server.listen(0, '127.0.0.1', r));
  const port = si.server.address().port;
  try {
    const decl = /^const ESPN_SUMMARY_RELAY = '[^']+';/m;
    if (!decl.test(clientText)) throw new Error('the client declares no ESPN_SUMMARY_RELAY: the rehearsal cannot point it at the stand-in');
    writeFileSync(join(dir, 'probe.mjs'), probeText);
    writeFileSync(join(dir, 'client-soccer-reader-lib.mjs'), libText);
    writeFileSync(join(dir, 'field.js'), clientText.replace(decl, () => `const ESPN_SUMMARY_RELAY = 'http://127.0.0.1:${port}/espn-summary';`));
    mkdirSync(join(dir, 'outbox'));
    const env = {
      PATH: process.env.PATH, HOME: dir, RELAY_BASE: `http://127.0.0.1:${port}`, RELAY_SHARED_SECRET: SECRET,
      CLIENT_SRC: join(dir, 'field.js'), RELAY_SRC, CLIENT_SHA: 'rehearsal', RELAY_SHA: 'rehearsal', PROBE_STAMP: 'REHEARSAL',
      ...(limit ? { PROBE_LIMIT: String(limit) } : {}),
      ...(expect !== undefined ? { EXPECT_SPAN_CAP: expect } : {}),
    };
    const child = spawn(process.execPath, [join(dir, 'probe.mjs')], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (c) => { out += c; });
    child.stderr.on('data', (c) => { out += c; });
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    const code = await new Promise((r) => child.on('close', r));
    clearTimeout(timer);
    const files = readdirSync(join(dir, 'outbox')).filter((f) => f.endsWith('.json'));
    const artifactName = files[0] || null;
    const artifact = artifactName ? JSON.parse(readFileSync(join(dir, 'outbox', artifactName), 'utf8')) : null;
    return { code, out, lines: out.split('\n'), artifact, artifactName, requests: si.requests };
  } finally {
    si.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const startsWith = (r, prefix) => r.lines.some((l) => l.startsWith(prefix));
const overIds = (r) => JSON.stringify(((r.artifact || {}).span || { over: [] }).over.map((x) => x.id));

/** Each scenario: what to serve, and the assertions the probe's output must satisfy. */
const SCENARIOS = [
  {
    name: 'clean: 8 games, none over 6 h', spans: CLEAN, limit: 0,
    checks: (r) => [
      ['exits 0', () => r.code === 0],
      ['prints the population and its size', () => /population: 8 scored soccer finals in 1 sports/.test(r.out)],
      ['asks D1 for the soccer sport only (not MLB)', () => JSON.stringify(r.requests.d1.filter((d) => /ORDER BY date, id/.test(d.sql)).map((d) => d.params)) === JSON.stringify([[SPORT]])],
      ['sends the secret on every D1 call and only SELECTs', () => r.requests.d1.length === 2 && r.requests.d1.every((d) => d.hasSecret && /^\s*SELECT\b/i.test(d.sql))],
      ['reads 8 summaries', () => r.requests.summaries === 8],
      ['prints the span denominator', () => /checked 8 of 8 scored soccer finals: 8 carry a span, 0 carry no wallclock/.test(r.out)],
      ['says N stands', () => /over 6 h: 0 of 8 \(allowed 0\): N STANDS/.test(r.out)],
      ['ends on a PASS line that says N stands and that the cap was not judged', () => r.lines.some((l) => /^PASS: checked 8 of 8; .*0 of 8 span more than 6 h \(allowed 0\), N stands; span cap NOT JUDGED \(EXPECT_SPAN_CAP unset\)\.$/.test(l))],
      ['says the cap is NOT JUDGED when EXPECT_SPAN_CAP is unset', () => /^span cap \(EXPECT_SPAN_CAP=unset\):$/m.test(r.out) && /^ {2}NOT JUDGED: EXPECT_SPAN_CAP is unset, so no verdict is given/m.test(r.out)],
      ['prints no STOP, FAIL, INCOMPLETE or SMOKE line', () => !r.lines.some((l) => /^(STOP|FAIL|INCOMPLETE|SMOKE)/.test(l))],
      ['writes the artifact with the span', () => !!r.artifact && r.artifact.span.measured === 8 && r.artifact.span.over.length === 0 && r.artifact.span.stands === true && r.artifact.limit === null],
    ],
  },
  {
    name: 'outliers: two of 8 over 6 h, a full run', spans: OUTLIERS, limit: 0,
    checks: (r) => [
      ['exits 4', () => r.code === 4],
      ['says N does not stand, with the counts', () => /over 6 h: 2 of 8 \(allowed 0\): N DOES NOT STAND/.test(r.out)],
      ['names the 60-day game by id and span', () => /^ {4}1440\.00 h {2}rehearsal-1 {2}Serie A 2026-06-15 event 1: keyEvents 2, states \d+$/m.test(r.out)],
      ['names the 22-hour game by id and span', () => /^ {4}22\.00 h {2}rehearsal-2 {2}Serie A 2026-06-15 event 2: keyEvents 2, states \d+$/m.test(r.out)],
      ['lists the longest first', () => r.out.indexOf('rehearsal-1  Serie A') !== -1 && r.out.indexOf('rehearsal-1  Serie A') < r.out.indexOf('rehearsal-2  Serie A')],
      ['prints the STOP line with the tolerance', () => /^STOP: 2 of 8 games span more than 6 h, and 0 are allowed \(25 per 10,000\)\. N does not stand; no other N is chosen here/m.test(r.out)],
      ['prints no PASS line', () => !startsWith(r, 'PASS')],
      ['still writes the artifact, with both games over N', () => !!r.artifact && r.artifact.span.stands === false && overIds(r) === '["rehearsal-1","rehearsal-2"]'],
    ],
  },
  {
    name: 'smoke: the same data, PROBE_LIMIT=6', spans: OUTLIERS, limit: 6,
    checks: (r) => [
      ['exits 0 (a smoke run prints the verdict and does not exit on it)', () => r.code === 0],
      ['the span section says it measured 6 of 8', () => /^ {2}checked 6 of 8 scored soccer finals \(PROBE_LIMIT 6\): 6 carry a span, 0 carry no wallclock$/m.test(r.out)],
      ['reads only 6 summaries', () => r.requests.summaries === 6],
      ['says N does not stand on the sample', () => /over 6 h: 2 of 6 \(allowed 0\): N DOES NOT STAND/.test(r.out)],
      ['prints the SMOKE line, not a decision', () => r.lines.some((l) => /^SMOKE: checked 6 of 8 \(PROBE_LIMIT 6\); 2 of 6 span more than 6 h; a smoke run prints the verdict and does not decide N\.$/.test(l))],
      ['prints no PASS line (it would say N stands)', () => !startsWith(r, 'PASS')],
      ['names its artifact as a smoke run', () => !!r.artifactName && /-smoke\.json$/.test(r.artifactName) && r.artifact.limit === 6],
    ],
  },
  // ---- the span-cap oracle (EXPECT_SPAN_CAP). `client: 'uncapped'` runs the client's text with its cap line removed. ----
  {
    name: 'cap expected, clean data: 8 games, none over 6 h', spans: CLEAN, limit: 0, expect: 'yes',
    checks: (r) => [
      ['exits 0', () => r.code === 0],
      ['prints the cap section with its denominator and expects the cap', () => /^span cap \(EXPECT_SPAN_CAP=yes\):$/m.test(r.out) && /^ {2}judged 8 of 8 rows given \(population 8; a read that failed is not judged\); the client is expected to carry the cap$/m.test(r.out)],
      ['counts no game refused for span and none over N', () => /^ {2}refused although the tally agrees \(only a cap does that\): 0; over 6 h with the tally agreeing: 0$/m.test(r.out)],
      ['finds no row where the refusal differs from the rule', () => /^ {2}rows where the client's refusal differs from the rule: 0$/m.test(r.out)],
      ['ends on a PASS line that carries the cap verdict and its denominator', () => r.lines.some((l) => /^PASS: checked 8 of 8; .*0 of 8 span more than 6 h \(allowed 0\), N stands; span cap expected yes: judged 8 of 8, 0 differ, 0 refused for span of 0 over 6 h with the tally agreeing\.$/.test(l))],
      ['prints no STOP, FAIL, INCOMPLETE or SMOKE line', () => !r.lines.some((l) => /^(STOP|FAIL|INCOMPLETE|SMOKE)/.test(l))],
      ['writes the artifact with the expectation and the oracle', () => !!r.artifact && r.artifact.expectSpanCap === 'yes' && r.artifact.spanCapOracle.judged === true && r.artifact.spanCapOracle.checked === 8 && r.artifact.spanCapOracle.of === 8 && r.artifact.spanCapOracle.differ.length === 0],
    ],
  },
  {
    name: 'cap expected and carried: two of 8 over 6 h are refused for span', spans: OUTLIERS, limit: 0, expect: 'yes',
    checks: (r) => [
      ['exits 4 (the cap holds; N does not stand, and the CC-CMD says no other N is chosen)', () => r.code === 4],
      ['judges all 8 games and finds no row that differs', () => /^ {2}judged 8 of 8 rows given /m.test(r.out) && /^ {2}rows where the client's refusal differs from the rule: 0$/m.test(r.out)],
      ['counts the two games refused although the tally agrees, and the two over N', () => /^ {2}refused although the tally agrees \(only a cap does that\): 2; over 6 h with the tally agreeing: 2$/m.test(r.out)],
      ['the client refused two of the 8 games it read, and the written ones agree with the stored final', () => /refused 2 of 8 read games, would write 6; of those writes, 0 differ from the stored final/.test(r.out)],
      ['prints the STOP line and no PASS or FAIL line', () => /^STOP: 2 of 8 games span more than 6 h/m.test(r.out) && !startsWith(r, 'PASS') && !startsWith(r, 'FAIL')],
      ['writes the artifact with the oracle: 2 refused for span, 2 over N, 0 differ', () => !!r.artifact && r.artifact.spanCapOracle.refusedForSpan === 2 && r.artifact.spanCapOracle.overNTallyAgrees === 2 && r.artifact.spanCapOracle.differ.length === 0],
    ],
  },
  {
    name: 'cap expected, the client lost it: two games over 6 h are written', spans: OUTLIERS, limit: 0, expect: 'yes', client: 'uncapped',
    checks: (r) => [
      ['exits 5', () => r.code === 5],
      ['names the 60-day game: written, the rule says refuse', () => /^ {4}rehearsal-1 {2}Serie A 2026-06-15 event 1: class agree, refused false, the rule says true, span 1440\.00 h$/m.test(r.out)],
      ['names the 22-hour game: written, the rule says refuse', () => /^ {4}rehearsal-2 {2}Serie A 2026-06-15 event 2: class agree, refused false, the rule says true, span 22\.00 h$/m.test(r.out)],
      ['counts them: 2 differ, none refused for span, 2 over N', () => /^ {2}rows where the client's refusal differs from the rule: 2, named:$/m.test(r.out) && /^ {2}refused although the tally agrees \(only a cap does that\): 0; over 6 h with the tally agreeing: 2$/m.test(r.out)],
      ['prints the FAIL line with the counts, and no PASS or STOP line', () => /^FAIL: for 2 of 8 games judged, the client's refusal is not what the rule says \(EXPECT_SPAN_CAP=yes\); they are named above\./m.test(r.out) && !startsWith(r, 'PASS') && !startsWith(r, 'STOP')],
      ['still writes the artifact, with both rows in differ', () => !!r.artifact && JSON.stringify(r.artifact.spanCapOracle.differ.map((d) => d.id)) === '["rehearsal-1","rehearsal-2"]' && r.artifact.spanCapOracle.differ.every((d) => d.refused === false && d.want === true)],
    ],
  },
  {
    name: 'cap not expected, the client carries it: two games over 6 h are refused', spans: OUTLIERS, limit: 0, expect: 'no',
    checks: (r) => [
      ['exits 5', () => r.code === 5],
      ['says the client is expected not to carry the cap', () => /^ {2}judged 8 of 8 rows given \(population 8; a read that failed is not judged\); the client is expected not to carry the cap$/m.test(r.out)],
      ['names both games: refused, the rule says write', () => /^ {4}rehearsal-1 {2}Serie A 2026-06-15 event 1: class agree, refused true, the rule says false, span 1440\.00 h$/m.test(r.out) && /^ {4}rehearsal-2 {2}Serie A 2026-06-15 event 2: class agree, refused true, the rule says false, span 22\.00 h$/m.test(r.out)],
      ['prints the FAIL line for EXPECT_SPAN_CAP=no and no PASS line', () => /^FAIL: for 2 of 8 games judged, .*\(EXPECT_SPAN_CAP=no\)/m.test(r.out) && !startsWith(r, 'PASS')],
    ],
  },
  {
    name: 'cap not expected, the client lacks it: consistent', spans: OUTLIERS, limit: 0, expect: 'no', client: 'uncapped',
    checks: (r) => [
      ['exits 4 (N does not stand; the oracle has nothing to say against the client)', () => r.code === 4],
      ['judges all 8 games and expects no cap', () => /^ {2}judged 8 of 8 rows given .*the client is expected not to carry the cap$/m.test(r.out)],
      ['counts none refused for span and two over N', () => /^ {2}refused although the tally agrees \(only a cap does that\): 0; over 6 h with the tally agreeing: 2$/m.test(r.out)],
      ['finds no row that differs', () => /^ {2}rows where the client's refusal differs from the rule: 0$/m.test(r.out)],
      ['prints the STOP line and no FAIL line', () => /^STOP: 2 of 8 games/m.test(r.out) && !startsWith(r, 'FAIL')],
    ],
  },
  {
    name: 'a typo in EXPECT_SPAN_CAP stops the run before it reads anything', spans: CLEAN, limit: 0, expect: 'maybe',
    checks: (r) => [
      ['exits 1', () => r.code === 1],
      ['names the value and the two it accepts', () => /FATAL: Error: EXPECT_SPAN_CAP is "maybe"; it is "yes", "no" or unset\./.test(r.out)],
      ['says there is no fallback', () => /There is no fallback: a typo here would turn the cap check into no check\./.test(r.out)],
      ['asked D1 for nothing and read no summary', () => r.requests.d1.length === 0 && r.requests.summaries === 0],
      ['wrote no artifact', () => r.artifact === null],
    ],
  },
  {
    name: 'smoke, cap expected, the client lost it: the oracle decides a smoke run too', spans: OUTLIERS, limit: 6, expect: 'yes', client: 'uncapped',
    checks: (r) => [
      ['exits 5 (not 0: a smoke run does not exit on N, but it does on a row that differs)', () => r.code === 5],
      ['prints the smoke denominator: 6 of 6 rows given, population 8', () => /^ {2}judged 6 of 6 rows given \(PROBE_LIMIT 6\) \(population 8; a read that failed is not judged\); the client is expected to carry the cap$/m.test(r.out)],
      ['names both games', () => /^ {4}rehearsal-1 {2}Serie A /m.test(r.out) && /^ {4}rehearsal-2 {2}Serie A /m.test(r.out)],
      ['prints the FAIL line for 2 of 6, and no SMOKE or PASS line', () => /^FAIL: for 2 of 6 games judged, /m.test(r.out) && !startsWith(r, 'SMOKE') && !startsWith(r, 'PASS')],
      ['reads only 6 summaries', () => r.requests.summaries === 6],
      ['names its artifact as a smoke run, with the oracle in it', () => !!r.artifactName && /-smoke\.json$/.test(r.artifactName) && r.artifact.spanCapOracle.differ.length === 2 && r.artifact.spanCapOracle.checked === 6 && r.artifact.spanCapOracle.of === 6],
    ],
  },
];

// ---- the breaks: [name, anchor, replacement, what it must turn red] ----
const PROBE_BREAKS = [
  ['P1 an N that does not stand exits 0', 'if (!LIMIT) process.exit(4);', 'if (!LIMIT) process.exit(0);', 'the measurement would end green with N refuted'],
  ['P2 a smoke run falls through to the PASS line', 'does not decide N.`);\n    return;', 'does not decide N.`);', 'a PASS saying N stands after a STOP saying it does not'],
  ['P3 the verdict is inverted', 'if (!span.stands) {', 'if (span.stands) {', 'a clean run stops and a refuted N passes'],
  ['P4 the games over N are not listed', 'for (const g of span.over) console.log(', 'for (const g of []) console.log(', 'the done condition names each game by id and span'],
  ['P5 the span denominator is the population, not the games measured', 'checked ${span.measured} of ${M} scored soccer finals', 'checked ${M} of ${M} scored soccer finals', 'Rule 91: a smoke run would read as the whole population'],
  ['P6 the artifact leaves out the span', 'rowsFromD1: rows.length, summary: s, span,', 'rowsFromD1: rows.length, summary: s,', 'the committed evidence would not hold the measurement'],
  ['P7 hours are printed to the whole hour', 'g.hours.toFixed(2)', 'g.hours.toFixed(0)', 'a 22.00 h game and a 22.4 h game would read the same'],
  ['P8 the shared secret is not sent', "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': SECRET },", "headers: { 'Content-Type': 'application/json' },", 'every D1 read would be refused'],
  ['P9 a smoke run exits on the verdict', 'if (!LIMIT) process.exit(4);', 'process.exit(4);', 'a smoke run would fail on a sample that says nothing about N'],
  ['P10 the census is not a SELECT', 'SELECT sport, COUNT(*) AS total,', 'UPDATE sport, COUNT(*) AS total,', 'the probe is read-only; a statement that is not a SELECT must be seen'],
  ['P11 a smoke artifact is not named as one', "-${STAMP}${LIMIT ? '-smoke' : ''}.json`", '-${STAMP}.json`', 'a sample would overwrite the measurement\'s file name'],
  ['P12 the population includes every sport', 'included.map((r) => r.sport),', 'census.map((r) => r.sport),', 'MLB would be read as soccer'],
  // The span-cap oracle. Declared before the first run: P13 and P18 and P22 turn every cap scenario red; P14 only the typo; P15, P21 the three that exit 5;
  // P16 the two that name rows; P17 only the smoke one (a full run has as many rows given as the population); P19 the clean cap scenario and the unset one; P20 the unset one.
  ['P13 EXPECT_SPAN_CAP is never read', "const EXPECT_RAW = process.env.EXPECT_SPAN_CAP ?? '';", "const EXPECT_RAW = '';", 'every scenario that sets it would read NOT JUDGED'],
  ['P14 a typo in EXPECT_SPAN_CAP is accepted', "if (EXPECT_RAW !== '' && EXPECT_RAW !== 'yes' && EXPECT_RAW !== 'no') {", 'if (false) {', 'a typo would read as no expectation, and the cap check would be no check'],
  ['P15 a row that differs exits 0', 'process.exit(5);', 'process.exit(0);', 'a client that lost its cap would pass'],
  ['P16 the rows that differ are not named', 'for (const g of oracle.differ.slice(0, 40)) {', 'for (const g of []) {', 'the done condition names every row that differs'],
  ['P17 the cap denominator is the population', 'judged ${oracle.checked} of ${oracle.of} rows given', 'judged ${oracle.checked} of ${M} rows given', 'Rule 91: a smoke run would read as if it had judged the whole population'],
  ['P18 the artifact leaves out the oracle', 'expectSpanCap: EXPECT_RAW || null, spanCapOracle: oracle,', '', 'the committed evidence would not hold the verdict'],
  ['P19 the PASS line leaves out the cap', 'N stands${capText}.', 'N stands.', 'a PASS would not say whether the cap was judged'],
  ['P20 not judged is printed as a verdict', 'NOT JUDGED: EXPECT_SPAN_CAP is unset, so no verdict', 'PASS: EXPECT_SPAN_CAP is unset, so no verdict', 'an unset expectation would read as a pass'],
  ['P21 a row that differs exits only when N stands', 'if (oracle.judged && oracle.differ.length > 0) {', 'if (oracle.judged && oracle.differ.length > 0 && span.stands) {', 'the cap would be judged only when it is not needed'],
  ['P22 the expectation is inverted', "const EXPECT_CAP = EXPECT_RAW === 'yes' ? true : EXPECT_RAW === 'no' ? false : null;", "const EXPECT_CAP = EXPECT_RAW === 'yes' ? false : EXPECT_RAW === 'no' ? true : null;", 'a yes would be judged as a no'],
];

function applyBreak(text, [name, anchor, replacement]) {
  const n = text.split(anchor).length - 1;
  if (n !== 1) throw new Error(`${name}: anchor must occur exactly once, found ${n}: ${JSON.stringify(anchor.slice(0, 80))}`);
  const out = text.replace(anchor, () => replacement);
  if (out === text) throw new Error(`${name}: the break changed nothing`);
  return out;
}

// The client's own cap line (src/legacy/field.js, fetchSoccerHistoricalStates). Removed, the reader is the one before jubilant-bassoon b97ef091. If the client's
// text moves, the anchor is not found and the rehearsal fails (no fallback), as the library's own anchors do.
const CAP_LINE = 'if (kept.length && Math.max(...kept) - Math.min(...kept) > SOCCER_MAX_SPAN_MS) return [];';

async function runScenarios(probeText, libText, clientText) {
  const rows = [];
  const uncappedText = applyBreak(clientText, ['the client without its span cap', CAP_LINE, '', 'the reader as it was before the cap']);
  for (const sc of SCENARIOS) {
    let r;
    try {
      r = await runProbe(probeText, libText, sc.client === 'uncapped' ? uncappedText : clientText, sc);
    } catch (e) {
      rows.push({ scenario: sc.name, label: `the rehearsal could not run: ${e.message}`, ok: false });
      continue;
    }
    // Each assertion is a thunk and guarded: a break that removes what an assertion reads (a missing artifact, a missing key) must turn it
    // red, not crash the rehearsal.
    for (const [label, assertion] of sc.checks(r)) {
      let ok = false;
      try { ok = assertion() === true; } catch { ok = false; }
      rows.push({ scenario: sc.name, label, ok });
    }
  }
  return rows;
}

async function main() {
  for (const [what, path] of [["the client's source", CLIENT_SRC], ["the relay's backfill source", RELAY_SRC], ['the probe', PROBE], ['the library', LIB]]) {
    if (!existsSync(path)) {
      console.error(`FAIL: ${what} is not at ${path}. There is no fallback: a rehearsal that cannot read it has rehearsed nothing.`);
      process.exit(1);
    }
  }
  const probeText = readFileSync(PROBE, 'utf8');
  const libText = readFileSync(LIB, 'utf8');
  const clientText = readFileSync(CLIENT_SRC, 'utf8');
  const base = await runScenarios(probeText, libText, clientText);
  let scenario = '';
  for (const r of base) {
    if (r.scenario !== scenario) { scenario = r.scenario; console.log(`\n${scenario}`); }
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.label}`);
  }
  const failed = base.filter((r) => !r.ok).length;
  console.log(`\nrehearse-probe-client-soccer-reader: ${base.length - failed}/${base.length} assertions passed in ${SCENARIOS.length} scenarios (client ${CLIENT_SRC}, ${clientText.length} bytes)`);
  if (failed) process.exit(1);
  if (!process.argv.includes('--self-test')) return;

  console.log('\n--- breaks of the probe (each must turn at least one assertion red) ---');
  let caught = 0;
  let applied = 0;
  for (const brk of PROBE_BREAKS) {
    const mutated = applyBreak(probeText, brk);
    applied++;
    const rows = await runScenarios(mutated, libText, clientText);
    const red = rows.filter((r) => !r.ok);
    console.log(`${red.length ? 'CAUGHT    ' : 'NOT CAUGHT'} ${brk[0]}\n           (${brk[3]})${red.length ? `\n           <- ${red.length} red, first: ${red[0].scenario}: ${red[0].label}` : ''}`);
    if (red.length) caught++;
  }
  console.log(`\n${caught} of ${PROBE_BREAKS.length} breaks caught (${applied} applied)`);
  if (applied !== PROBE_BREAKS.length || caught !== PROBE_BREAKS.length) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
