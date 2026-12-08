#!/usr/bin/env node
// TASK 0 item 1 of field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md:
//   "The box-score request is never made. fetchNBALiveBoxscore returns null when _nbaGameIdMap has no id, and the map is
//    built by fetchNBAScoreboard from the 403 scoreboard. Run the real function against an empty map and count outbound
//    fetch calls."
//
// What this runs: the client's REAL declarations, cut from src/legacy/field.js (the A750/A758 idiom: teamNick,
// the NBA id map and its readers, fetchNBAScoreboard, fetchNBALiveBoxscore, fetchNBAPBP, parseNBACDNActions, parseESPNPlays,
// fetchRosterAdvantage). fetch, captureFieldError and fetchBDLSeasonAverages are stubbed; every request is counted by URL class.
// The 403 case is the route's real answer (probe_relay_route 2026-12-08: HTTP 403, text/plain, body "nba returned 403").
// The 200 cases are POSITIVE CONTROLS: the same code, the same counter, the scoreboard answering with a game. A count of 0 in the
// 403 case means something only if the same counter reads 1 when the map is filled.
//
// usage: node nba-cdn-chain-requests-2026-12-08.mjs <path to src/legacy/field.js> [run|mutate]
// Rule 91: the coverage line is printed in the result's own output. Rule 90: `mutate` breaks each rule on purpose; every
// mutant must turn exactly its declared rows red, and every anchor must be unique and applied.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const FIELD = process.argv[2];
const MODE = process.argv[3] || 'run';
if (!FIELD) { console.error('usage: node nba-cdn-chain-requests-2026-12-08.mjs <path to src/legacy/field.js> [run|mutate]'); process.exit(2); }
const SRC = fs.readFileSync(FIELD, 'utf8');

const once = (text, needle, label) => {
  const i = text.indexOf(needle);
  if (i < 0) throw new Error(`anchor missing: ${label || needle}`);
  if (text.indexOf(needle, i + 1) >= 0) throw new Error(`anchor not unique: ${label || needle}`);
  return i;
};
const cut = (text, from, to) => {
  const i = once(text, from, from);
  const j = text.indexOf(to, i);
  if (j < 0) throw new Error(`end anchor missing: ${to}`);
  return text.slice(i, j);
};
const constLine = (text, name) => {
  const m = text.match(new RegExp(`^const ${name} = '[^']+';`, 'm'));
  if (!m) throw new Error(`const missing: ${name}`);
  if (text.match(new RegExp(`^const ${name} = '[^']+';`, 'gm')).length !== 1) throw new Error(`const not unique: ${name}`);
  return m[0];
};

function buildCode(text) {
  return [
    constLine(text, 'RELAY_BASE'), constLine(text, 'ESPN_SUMMARY_RELAY'), constLine(text, 'NBA_CDN_RELAY'),
    cut(text, 'const _multiWordNicks={', 'const getTeamNick=teamNick;'),
    cut(text, 'const _raiCache = {};', 'function buildRaiCardLine('),
    'globalThis.__api = { fetchRosterAdvantage, fetchNBAPBP, fetchNBALiveBoxscore, fetchNBAScoreboard, _nbaGameIdMap };',
  ].join('\n');
}

// ── bodies (hand-built, shaped by the vendors' real answers; the ESPN shape is the live reading of 2026-12-08) ──────────────
const player = (name, oncourt, starter, pts, extra = {}) => ({ name, oncourt: oncourt ? '1' : '0', starter: starter ? '1' : '0',
  statistics: { points: pts, reboundsTotal: 2, assists: 1, foulsPersonal: 1, plusMinusPoints: 3, minutesCalculated: 'PT20M00.00S' }, ...extra });
const CDN_BOX = { game: { period: 3, officials: [{ name: 'Official A', assignment: 'CREW_CHIEF' }],
  homeTeam: { teamTricode: 'NOP', players: [1, 2, 3, 4, 5].map((n) => player('Home Player ' + n, true, true, 10 + n)).concat([player('Home Bench 1', false, false, 2)]) },
  awayTeam: { teamTricode: 'GSW', players: [1, 2, 3, 4, 5].map((n) => player('Away Player ' + n, true, true, 8 + n)).concat([player('Away Bench 1', false, false, 2)]) } } };
const CDN_SCOREBOARD = { scoreboard: { games: [{ gameId: '0022600301', homeTeam: { teamName: 'Pelicans', teamTricode: 'NOP' }, awayTeam: { teamName: 'Warriors', teamTricode: 'GSW' } }] } };
const athlete = (name, active, starter, min) => ({ active, athlete: { id: name, displayName: name }, starter, didNotPlay: false, reason: "COACH'S DECISION", ejected: false,
  stats: [String(min), '0', '0-0', '0-0', '0-0', '0', '0', '0', '0', '0', '0', '0', '0', '+0'] });
const team = (displayName, abbreviation, tag) => ({ team: { displayName, abbreviation }, statistics: [{ names: ['MIN', 'PTS'], athletes: [
  ...[1, 2, 3, 4, 5].map((n) => athlete(`${tag} On Court ${n}`, true, n <= 3, 20 + n)),
  ...[1, 2, 3].map((n) => athlete(`${tag} Bench ${n}`, false, false, 5 + n)) ] }] });
// ESPN lists the AWAY team first in boxscore.players (the live reading: players[0] = Golden State, players[1] = New Orleans).
const ESPN_SUMMARY = { boxscore: { players: [team('Golden State Warriors', 'GS', 'GS'), team('New Orleans Pelicans', 'NO', 'NO')] }, plays: [] };

const CLASSES = [
  ['scoreboard', /\/nba\/liveData\/scoreboard\/todaysScoreboard_00\.json$/],
  ['cdnBox', /\/nba\/liveData\/boxscore\/boxscore_[^/?]+\.json$/],
  ['cdnPbp', /\/nba\/liveData\/playbyplay\/playbyplay_[^/?]+\.json$/],
  ['espnSummary', /\/espn-summary\/sports\/basketball\/nba\/summary\?event=/],
];
const classify = (reqs) => {
  const c = { scoreboard: 0, cdnBox: 0, cdnPbp: 0, espnSummary: 0, other: 0 };
  for (const u of reqs) { const hit = CLASSES.find(([, re]) => re.test(u)); c[hit ? hit[0] : 'other']++; }
  return c;
};

// handler: scoreboard 403 | 200 ; cdnBox 200 | 404
const route = (sb, box) => (url) => {
  if (CLASSES[0][1].test(url)) return sb === 403 ? { status: 403, body: null } : { status: 200, body: CDN_SCOREBOARD };
  if (CLASSES[1][1].test(url)) return box === 200 ? { status: 200, body: CDN_BOX } : { status: 404, body: null };
  if (CLASSES[2][1].test(url)) return { status: 200, body: { game: { actions: [] } } };
  if (CLASSES[3][1].test(url)) return { status: 200, body: ESPN_SUMMARY };
  return { status: 404, body: null };
};
const NO = 'New Orleans Pelicans', GS = 'Golden State Warriors';

// Each scenario: a fresh context, one handler, one body of calls. rows: [id, label, (result) => boolean]
const SCENARIOS = [
  { id: 'S1', label: 'scoreboard 403, fetchRosterAdvantage for a live game with an ESPN id', handler: route(403, 404),
    run: (a) => a.fetchRosterAdvantage('401937106', NO, GS),
    rows: [['S1a', 'one request to the scoreboard route', (r) => r.c.scoreboard === 1], ['S1b', 'no CDN box-score request', (r) => r.c.cdnBox === 0],
           ['S1c', 'no CDN play-by-play request', (r) => r.c.cdnPbp === 0], ['S1d', 'one ESPN summary request', (r) => r.c.espnSummary === 1],
           ['S1e', 'no request outside the four classes', (r) => r.c.other === 0],
           ['S1f', 'a result comes back from the ESPN tier (pbpSource boxscore, home NO, away GS)', (r) => r.out && r.out.pbpSource === 'boxscore' && r.out.homeAbbr === 'NO' && r.out.awayAbbr === 'GS']] },
  // The first evaluation of a game never reaches Tier 0: the id map is empty until Tier 1's fetchNBAPBP asks the scoreboard. The box-score
  // request can leave only from a later evaluation (a different cache key, the same teams). A one-call positive control read 0 box-score
  // requests on 2026-12-08, which is what showed this order; so the controls evaluate the game twice.
  { id: 'S2', label: 'POSITIVE CONTROL: scoreboard 200 with the game, CDN box score 200, the game evaluated twice', handler: route(200, 200),
    run: async (a) => { await a.fetchRosterAdvantage('401937106', NO, GS); return a.fetchRosterAdvantage('401937199', NO, GS); },
    rows: [['S2a', 'one request to the scoreboard route (the second evaluation is throttled)', (r) => r.c.scoreboard === 1],
           ['S2b', 'one CDN box-score request (the second evaluation, Tier 0)', (r) => r.c.cdnBox === 1],
           ['S2c', 'one CDN play-by-play request (the first evaluation, Tier 1)', (r) => r.c.cdnPbp === 1], ['S2d', 'two ESPN summary requests', (r) => r.c.espnSummary === 2],
           ['S2e', 'the second result comes from the CDN on-court flags (pbpSource boxscore-oncourt)', (r) => r.out && r.out.pbpSource === 'boxscore-oncourt']] },
  { id: 'S3', label: 'POSITIVE CONTROL: scoreboard 200 with the game, CDN box score 404, the game evaluated twice', handler: route(200, 404),
    run: async (a) => { await a.fetchRosterAdvantage('401937106', NO, GS); return a.fetchRosterAdvantage('401937199', NO, GS); },
    rows: [['S3a', 'one CDN box-score request', (r) => r.c.cdnBox === 1], ['S3b', 'two CDN play-by-play requests (Tier 1 after each evaluation)', (r) => r.c.cdnPbp === 2]] },
  { id: 'S4', label: 'scoreboard 403, fetchNBAPBP alone', handler: route(403, 404),
    run: (a) => a.fetchNBAPBP(NO, GS),
    rows: [['S4a', 'one request to the scoreboard route', (r) => r.c.scoreboard === 1], ['S4b', 'no CDN play-by-play request', (r) => r.c.cdnPbp === 0],
           ['S4c', 'returns null', (r) => r.out === null]] },
  { id: 'S5', label: 'fetchNBALiveBoxscore: without an id, then with one', handler: route(403, 404),
    run: async (a) => { const none = await a.fetchNBALiveBoxscore(undefined); return { none, afterNone: null }; },
    rows: [['S5a', 'no id: no request at all', (r) => r.reqs.length === 0], ['S5b', 'no id: returns null', (r) => r.out && r.out.none === null]] },
  { id: 'S5w', label: 'fetchNBALiveBoxscore with an id asks the CDN box-score route', handler: route(403, 404),
    run: (a) => a.fetchNBALiveBoxscore('0022600301'),
    rows: [['S5c', 'with an id: one CDN box-score request', (r) => r.c.cdnBox === 1 && r.reqs.length === 1]] },
  { id: 'S6', label: 'scoreboard 403, two live games through fetchRosterAdvantage', handler: route(403, 404),
    run: async (a) => { await a.fetchRosterAdvantage('401937106', NO, GS); await a.fetchRosterAdvantage('401937105', 'Chicago Bulls', 'Brooklyn Nets'); return null; },
    rows: [['S6a', 'the empty map is not throttled: two scoreboard requests for two games', (r) => r.c.scoreboard === 2],
           ['S6b', 'still no CDN box-score request', (r) => r.c.cdnBox === 0], ['S6c', 'still no CDN play-by-play request', (r) => r.c.cdnPbp === 0]] },
  { id: 'S7', label: 'POSITIVE CONTROL: scoreboard 200 with one game, two live games through fetchRosterAdvantage', handler: route(200, 404),
    run: async (a) => { await a.fetchRosterAdvantage('401937106', NO, GS); await a.fetchRosterAdvantage('401937105', 'Chicago Bulls', 'Brooklyn Nets'); return null; },
    rows: [['S7a', 'a filled map is throttled: one scoreboard request for two games', (r) => r.c.scoreboard === 1]] },
];

async function runScenario(text, sc) {
  const reqs = [], errs = [];
  const handler = sc.handler;
  const ctx = vm.createContext({
    console: { debug() {}, warn() {}, log() {}, error() {} }, AbortSignal, setTimeout, clearTimeout, FIELD_DEBUG: false,
    captureFieldError: (fn, e) => errs.push(`${fn}: ${e && e.message}`),
    fetchBDLSeasonAverages: async () => null,
    fetch: async (url) => { reqs.push(String(url)); const r = handler(String(url)); return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body }; },
  });
  vm.runInContext(buildCode(text), ctx, { filename: 'field.js(cut)' });
  let out, thrown = null;
  try { out = await sc.run(ctx.__api); } catch (e) { thrown = e.message; }
  return { reqs, c: classify(reqs), out, thrown, errs };
}

async function runAll(text) {
  const rows = [];
  for (const sc of SCENARIOS) {
    const r = await runScenario(text, sc);
    for (const [id, label, test] of sc.rows) {
      let ok = false; try { ok = !!test(r); } catch (_) { ok = false; }
      rows.push({ id, scenario: sc.id, label, ok, counts: r.c, thrown: r.thrown, nReq: r.reqs.length, got: (JSON.stringify(r.out === undefined ? null : r.out) || 'undefined').slice(0, 60) });
    }
  }
  return rows;
}

const clientSha = (() => { try {
  const dir = path.dirname(FIELD);
  const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().trim();
  const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain', '--', path.basename(FIELD)]).toString().trim();
  return `${sha.slice(0, 7)} (${path.basename(FIELD)} ${dirty ? 'MODIFIED' : 'clean'})`;
} catch (_) { return 'unknown (not a git checkout)'; } })();
const header = () => {
  console.log(`source: ${FIELD}`);
  console.log(`client HEAD: ${clientSha}; sha256 ${crypto.createHash('sha256').update(SRC).digest('hex').slice(0, 16)}; ${SRC.split('\n').length} lines`);
};

if (MODE === 'run') {
  header();
  const rows = await runAll(SRC);
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id}  ${r.label}  [${JSON.stringify(r.counts)}${r.thrown ? ' threw: ' + r.thrown : ''}]`);
  const bad = rows.filter((r) => !r.ok);
  console.log(`coverage: ${SCENARIOS.length} of ${SCENARIOS.length} designed scenarios executed, ${rows.length} rows, ${rows.length - bad.length} as designed, ${bad.length} not (real teamNick, id map, fetchNBAScoreboard, fetchNBALiveBoxscore, fetchNBAPBP, fetchRosterAdvantage cut from the source; fetch, captureFieldError, fetchBDLSeasonAverages stubbed)`);
  process.exit(bad.length ? 1 : 0);
}

// ── mutate: break each rule on purpose, in the SOURCE text, and read which rows go red ─────────────────────────────────────
const MUTANTS = [
  { id: 'M1', what: 'fetchNBALiveBoxscore no longer returns early without an id',
    from: 'async function fetchNBALiveBoxscore(nbaId) {\n  if (!nbaId) return null;', to: 'async function fetchNBALiveBoxscore(nbaId) {\n  if (false) return null;', declared: ['S5a'] },
  // declared sets below are predictions written before the first mutate run
  { id: 'M2', what: 'fetchNBAPBP no longer returns early without an id',
    from: '  if (!nbaId) {\n    if (FIELD_DEBUG) console.debug(\'[NBA-CDN] no ID for\'', to: '  if (false) {\n    if (FIELD_DEBUG) console.debug(\'[NBA-CDN] no ID for\'', declared: ['S1c', 'S4b', 'S4c', 'S6c'] }, // S4c added after run 1 (nba-chain-mutate-run1.out): the prediction missed that fetchNBAPBP then returns the stub's [] instead of null
  { id: 'M3', what: 'fetchNBAScoreboard throttles even with an empty map (guard drops the map-length term)',
    from: 'if (now - _nbaScoreboardTs < NBA_SCOREBOARD_TTL && Object.keys(_nbaGameIdMap).length) return;', to: 'if (now - _nbaScoreboardTs < NBA_SCOREBOARD_TTL) return;', declared: ['S6a'] },
  { id: 'M4', what: 'fetchNBAScoreboard never throttles (guard always false)',
    from: 'if (now - _nbaScoreboardTs < NBA_SCOREBOARD_TTL && Object.keys(_nbaGameIdMap).length) return;', to: 'if (false) return;', declared: ['S7a'] },
  { id: 'M5', what: 'the scoreboard parser stops writing the id map (positive controls must see it)',
    from: '        gameIdMap[`${h}_${a}`] = id;\n        gameIdMap[`${a}_${h}`] = id;', to: '        void id;', declared: ['S2a', 'S2b', 'S2c', 'S2e', 'S3a', 'S3b', 'S7a'] },
  { id: 'M6', what: 'fetchNBALiveBoxscore asks a different route (the counter must see the box-score request move out of its class)',
    from: '`${RELAY_BASE}/liveData/boxscore/boxscore_${nbaId}.json`', to: '`${RELAY_BASE}/liveData/boxscoreX/boxscore_${nbaId}.json`', declared: ['S2b', 'S2c', 'S2e', 'S3a', 'S5c'] },
  { id: 'M7', what: 'Tier 0 no longer needs a map id (asks the CDN box score with a fixed id)',
    from: '    if (nbaIdForBS) {\n      const liveBS = await fetchNBALiveBoxscore(nbaIdForBS);', to: "    {\n      const liveBS = await fetchNBALiveBoxscore(nbaIdForBS || '0022600301');", declared: ['S1b', 'S2a', 'S2c', 'S6b'] }, // S2b and S3a removed after run 2 (nba-chain-mutate-run2.out): the prediction missed fetchNBALiveBoxscore's 90 s per-id cache, so the second evaluation asks nothing
  { id: 'M8', what: 'fetchNBAScoreboard asks nothing (the gate the client gave fetchNBARelayScores)',
    from: 'async function fetchNBAScoreboard() {\n  const now = Date.now();', to: 'async function fetchNBAScoreboard() {\n  return;\n  const now = Date.now();', declared: ['S1a', 'S2a', 'S2b', 'S2c', 'S2e', 'S3a', 'S3b', 'S4a', 'S6a', 'S7a'] },
  { id: 'M9', what: 'the ESPN summary request moves to another path',
    from: '`${ESPN_SUMMARY_RELAY}/sports/basketball/nba/summary?event=${espnGameId}`', to: '`${ESPN_SUMMARY_RELAY}/sports/basketball/nbaX/summary?event=${espnGameId}`', declared: ['S1d', 'S1e', 'S1f', 'S2d'] },
  { id: 'M10', what: 'fetchNBALiveBoxscore returns 0 instead of null without an id',
    from: 'async function fetchNBALiveBoxscore(nbaId) {\n  if (!nbaId) return null;', to: 'async function fetchNBALiveBoxscore(nbaId) {\n  if (!nbaId) return 0;', declared: ['S5b'] },
];
// M11 is M7 with the per-id cache of fetchNBALiveBoxscore also removed: with the cache gone, the second evaluation of the game asks the box score again. It is the check of run 2's explanation (S2b and S3a stayed green under M7 because of that cache), declared before it was run.
const m7 = MUTANTS.find((m) => m.id === 'M7');
MUTANTS.push({ id: 'M11', what: 'M7 and the 90 s per-id cache of fetchNBALiveBoxscore removed (the second evaluation asks again)',
  edits: [{ from: m7.from, to: m7.to }, { from: 'if (_nbaLiveBoxscoreTs[nbaId] && now - _nbaLiveBoxscoreTs[nbaId] < NBA_LIVE_BS_TTL) {', to: 'if (false) {' }],
  declared: ['S1b', 'S2a', 'S2b', 'S2c', 'S3a', 'S6b'] });
header();
const base = await runAll(SRC);
const baseBad = base.filter((r) => !r.ok);
console.log(`unmutated source: ${base.length - baseBad.length} of ${base.length} rows as designed${baseBad.length ? ' (NOT CLEAN: ' + baseBad.map((r) => r.id).join(' ') + ')' : ''}`);
let mism = 0, applied = 0;
const turned = new Set();
for (const m of MUTANTS) {
  const edits = m.edits || [{ from: m.from, to: m.to }];
  let text = SRC;
  for (const e of edits) { once(SRC, e.from, `${m.id} anchor`); const next = text.replace(e.from, () => e.to); if (next === text) throw new Error(`${m.id}: mutation not applied`); text = next; }
  applied++;
  const rows = await runAll(text);
  const red = rows.filter((r) => !r.ok).map((r) => r.id);
  red.forEach((x) => turned.add(x));
  const extra = red.filter((x) => !m.declared.includes(x)), missing = m.declared.filter((x) => !red.includes(x));
  const gotOf = (id) => { const r = rows.find((q) => q.id === id); return `${id}(returned ${r.got}; counts ${JSON.stringify(r.counts)})`; };
  const ok = !extra.length && !missing.length;
  if (!ok) mism++;
  console.log(`${ok ? 'AS DECLARED' : 'MISMATCH   '}  ${m.id}  ${m.what}  red: ${red.join(' ') || '-'}${extra.length ? '  extra: ' + extra.map(gotOf).join(' ') : ''}${missing.length ? '  missing: ' + missing.map(gotOf).join(' ') : ''}`);
}
const allRows = base.map((r) => r.id);
const neverRed = allRows.filter((x) => !turned.has(x));
console.log(`coverage: ${MUTANTS.length} mutants, anchors unique and applied ${applied} of ${MUTANTS.length}, ${MUTANTS.length - mism} of ${MUTANTS.length} turned exactly their declared rows red; rows turned red by at least one mutant: ${turned.size} of ${allRows.length}${neverRed.length ? ' (never red: ' + neverRed.join(' ') + ')' : ''}`);
process.exit(mism || baseBad.length ? 1 : 0);
