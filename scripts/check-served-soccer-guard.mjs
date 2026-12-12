#!/usr/bin/env node
// field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 5, option (b) (owner, 2026-12-12: "runner's protections").
// Does the DEPLOYED jubilant-bassoon page carry the soccer backfill's tally guard and 7-day window?
//
// The comparison probe (scripts/probe-client-soccer-reader.mjs) measures the client's SOURCE, src/legacy/field.js. The page a visitor runs is that
// source after the deploy's esbuild bundle and comment strip, served from the Worker. A copy of the source is not the source: this reads the served
// page and asks it for the five pieces of text that make the guard and the window, in the spelling the BUNDLE gives them (measured 2026-12-12 by
// building the client at 52a50568b in a throwaway worktree: esbuild writes `undefined` as `void 0` and 86400000 as `864e5`, and keeps the rest).
// The deploy gate's own "Confirm" step asserts the SW_VERSION only; it does not read the guard.
//
//   node scripts/check-served-soccer-guard.mjs --self-test
//   node scripts/check-served-soccer-guard.mjs --client <checkout of jubilant-bassoon> [--served <base url>] [--text <file instead of fetching>]
//
// Exit 0 PASS (every token found exactly once, served SW_VERSION equals the checkout's sw.js), 1 FAIL (a token missing or repeated),
// 2 NOT JUDGED (the served page could not be read, or serves another SW_VERSION than the checkout: a deploy that has not landed is not a failure of the guard).
// Rule 91: the coverage is printed ("checked 5 of 5 tokens", "1 of 1 pages read"), and what this does not read is printed.
// The sandbox cannot read *.workers.dev (the agent proxy answers 403): this runs on a runner.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SERVED_URL = 'https://jubilant-bassoon.jeffunglesbee.workers.dev';

/** The five tokens, as the BUNDLE spells them. Each must occur exactly once in the served page. */
export const TOKENS = [
  { id: 'signature', why: 'the reader takes the archive row\'s final', re: /async function fetchSoccerHistoricalStates\(espnEventId, league, storedFinal\) \{/g },
  { id: 'comparison', why: 'a rebuilt final that differs on either side returns no states', re: /if \(!last \|\| last\.homeScore !== storedFinal\.home \|\| last\.awayScore !== storedFinal\.away\) return \[\];/g },
  { id: 'call', why: 'the one caller hands the reader the row\'s final', re: /await fetchSoccerHistoricalStates\(g\.espn_event_id, void 0, \{ home: g\.home_score, away: g\.away_score \}\)/g },
  { id: 'window-constant', why: 'the window is 7 days', re: /var SOCCER_BACKFILL_DAYS = 7;/g },
  { id: 'window-check', why: 'a non-MLB row outside the window is not read', re: /if \(!isMLB && g\.date < soccerBackfillCutoff\(\)\) return;/g },
];

const SW_RE = /\bSW_VERSION\s*=\s*['"]([^'"]+)['"]/g;

export function swVersions(text) {
  return [...text.matchAll(SW_RE)].map((m) => m[1]);
}

/** Judge one page text against the expected SW_VERSION. Pure. */
export function judge(pageText, expectedSw) {
  const served = [...new Set(swVersions(pageText))];
  const notJudged = [];
  if (served.length !== 1) notJudged.push(`the served page carries ${served.length} distinct SW_VERSION values (${served.join(', ') || 'none'}), expected exactly 1`);
  else if (served[0] !== expectedSw) notJudged.push(`the served page is on SW_VERSION ${served[0]}, the checkout is on ${expectedSw}: the deploy has not landed, so the guard is not judged`);
  const rows = TOKENS.map((t) => ({ id: t.id, why: t.why, count: (pageText.match(t.re) || []).length }));
  const bad = rows.filter((r) => r.count !== 1);
  return { served, notJudged, rows, bad, verdict: notJudged.length ? 'NOT JUDGED' : bad.length ? 'FAIL' : 'PASS' };
}

export function report(j, bytes) {
  const lines = [];
  lines.push(`served page: ${bytes} bytes, 1 of 1 pages read; SW_VERSION ${j.served.join(', ') || 'none'}`);
  for (const r of j.rows) lines.push(`  ${r.count === 1 ? 'ok  ' : 'BAD '} ${r.id}: ${r.count} occurrence(s) (${r.why})`);
  lines.push(`checked ${j.rows.length} of ${TOKENS.length} guard tokens; ${j.rows.length - j.bad.length} found exactly once`);
  for (const n of j.notJudged) lines.push(`NOT JUDGED: ${n}`);
  lines.push('not read: the behaviour of the served code (proven on the source by scripts/check-client-soccer-reader.mjs), sw.js as served, any page other than the root document');
  lines.push(j.verdict);
  return lines.join('\n');
}

// ---- self-test: the real bundled lines, then each token broken ----

// Verbatim from `node scripts/build-bundle.mjs && node scripts/strip-comments.js` on jubilant-bassoon 52a50568b (2026-12-12), lines 40788, 40814, 40860 to 40868.
const BUNDLED = `
  const SW_VERSION = "2026-12-12b";
  window.SW_VERSION = SW_VERSION;
async function fetchSoccerHistoricalStates(espnEventId, league, storedFinal) {
    if (storedFinal) {
      const last = eventStates[eventStates.length - 1];
      if (!last || last.homeScore !== storedFinal.home || last.awayScore !== storedFinal.away) return [];
    }
var SOCCER_BACKFILL_DAYS = 7;
function soccerBackfillCutoff() {
  return new Date(Date.now() - SOCCER_BACKFILL_DAYS * 864e5).toISOString().slice(0, 10);
}
async function _backfillOneDramaGame(g) {
  const sp = (g.sport || "").toLowerCase();
  const isMLB = sp.includes("mlb") || sp.includes("baseball");
  if (!isMLB && g.date < soccerBackfillCutoff()) return;
  const states = isMLB ? await fetchMLBHistoricalStates(g.espn_event_id) : await fetchSoccerHistoricalStates(g.espn_event_id, void 0, { home: g.home_score, away: g.away_score });
}
`;

const BREAKS = [
  ['signature loses storedFinal', 'async function fetchSoccerHistoricalStates(espnEventId, league, storedFinal) {', 'async function fetchSoccerHistoricalStates(espnEventId, league) {'],
  ['the comparison drops the away side', ' || last.awayScore !== storedFinal.away', ''],
  ['the call drops the final', ', void 0, { home: g.home_score, away: g.away_score })', ')'],
  ['the window is 14 days', 'var SOCCER_BACKFILL_DAYS = 7;', 'var SOCCER_BACKFILL_DAYS = 14;'],
  ['the window check is gone', 'if (!isMLB && g.date < soccerBackfillCutoff()) return;', ''],
  ['the window check is duplicated (a token must occur exactly once)', 'var SOCCER_BACKFILL_DAYS = 7;', 'var SOCCER_BACKFILL_DAYS = 7;\nvar SOCCER_BACKFILL_DAYS = 7;'],
];

function selfTest() {
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
  const base = judge(BUNDLED, '2026-12-12b');
  check('the real bundled lines pass: 5 of 5 tokens once, SW_VERSION equal', base.verdict === 'PASS' && base.rows.length === 5, JSON.stringify(base.rows));
  check('a page on another SW_VERSION is NOT JUDGED, not a failure', judge(BUNDLED, '2026-12-13a').verdict === 'NOT JUDGED', '');
  check('a page with two SW_VERSION values is NOT JUDGED', judge(BUNDLED + '\nconst SW_VERSION = "2026-01-01a";', '2026-12-12b').verdict === 'NOT JUDGED', '');
  check('a page with no SW_VERSION is NOT JUDGED', judge('nothing', '2026-12-12b').verdict === 'NOT JUDGED', '');
  check('the SOURCE spelling of the same text is not the bundle spelling: `undefined` and 86400000 do not satisfy the call token', judge(BUNDLED.replace('void 0', 'undefined'), '2026-12-12b').bad.some((r) => r.id === 'call'), '');
  let caught = 0;
  for (const [name, a, b] of BREAKS) {
    const n = BUNDLED.split(a).length - 1;
    if (n !== 1) { check(`break "${name}": anchor occurs exactly once`, false, `found ${n}`); continue; }
    const mutated = BUNDLED.replace(a, () => b);
    if (mutated === BUNDLED) { check(`break "${name}": applied`, false, 'changed nothing'); continue; }
    const v = judge(mutated, '2026-12-12b');
    const red = v.verdict === 'FAIL';
    if (red) caught++;
    check(`break "${name}" turns the verdict FAIL`, red, v.verdict);
  }
  check('every break caught', caught === BREAKS.length, `${caught} of ${BREAKS.length}`);
  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `\n        -> ${r.detail}`}`);
  console.log(`\nserved-soccer-guard self-test: ${results.length - failed.length}/${results.length} passed, ${caught} of ${BREAKS.length} breaks caught`);
  process.exit(failed.length ? 1 : 0);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const client = arg('--client');
  if (!client) { console.error('usage: --client <jubilant-bassoon checkout> [--served <url>] [--text <file>]'); process.exit(2); }
  const sw = swVersions(readFileSync(join(client, 'sw.js'), 'utf8'));
  if (sw.length !== 1) { console.error(`the checkout's sw.js carries ${sw.length} SW_VERSION values, expected exactly 1`); process.exit(2); }
  const expected = sw[0];
  const textFile = arg('--text');
  let text;
  if (textFile) text = readFileSync(textFile, 'utf8');
  else {
    const url = `${arg('--served') || SERVED_URL}/`;
    let res;
    try { res = await fetch(url, { headers: { 'cache-control': 'no-cache' } }); } catch (e) { console.log(`NOT JUDGED: ${url} could not be read (${e.message}), 0 of 1 pages read`); process.exit(2); }
    if (!res.ok) { console.log(`NOT JUDGED: ${url} answered HTTP ${res.status}, 0 of 1 pages read`); process.exit(2); }
    text = await res.text();
  }
  console.log(`=== served page vs the soccer backfill guard ===\nexpected SW_VERSION (the checkout's sw.js): ${expected}`);
  const j = judge(text, expected);
  console.log(report(j, text.length));
  process.exit(j.verdict === 'PASS' ? 0 : j.verdict === 'FAIL' ? 1 : 2);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(2); });
