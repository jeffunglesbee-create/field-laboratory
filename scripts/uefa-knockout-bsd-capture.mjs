#!/usr/bin/env node
// Capture of the 2025-26 UEFA knockout legs from BSD, with each leg's 90-MINUTE score.
//
// WHY (docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md, "Not in scope: knockout-tie forecasts", and the knockout-leg
// pre-registration that would lift it). A leg-level 90-minute (H / D / A) line needs a 90-minute target. The relay archive cannot give
// one: on 2026-12-05 its 135 UEFA knockout rows (2026-02-01 to 2026-05-31, three competitions) have went_to_ot NULL on 135, phase NULL on 135,
// and only 7 are joined to BSD, so a leg that went to extra time cannot be told apart. BSD's event row carries the pieces:
//   home_score / away_score   the score the row reports
//   extra_time_score          {home, away} goals scored in extra time, or null
//   penalty_shootout          {home, away}, or null
//   previous_leg_event_id     set on a second leg
//   head_to_head.recent_matches[]  BSD's own second copy of the same event, by event_id
// The field-laboratory doc records ONE qualifying-round event (221190) where the row is the 90-minute score and extra time sits on top, with the
// head_to_head copy showing the sum. That is one event and not a main competition. THIS script tests the rule on every extra-time event it reads
// and prints how many it tested (Rule 91): for an event with extra_time_score, row + extra_time_score must equal the head_to_head copy; for an event
// without, row must equal the copy. If any event breaks it the run is red and the 90-minute reading is NOT established.
//
// SOURCE: the relay's GET /bsd/events/by-date?date=&league_id=, one request per (league, date) pair below (past days are edge-cached 300 s).
// The 37 pairs are the distinct (BSD league id, date) of the archive's 135 UEFA knockout rows, read from ARCHIVE_DB (regular_season_games, league LIKE 'UEFA%'
// minus Qualifying, date 2026-02-01 to 2026-05-31) on 2026-12-05; the last field is how many archive rows that pair holds. BSD league ids: Champions 7,
// Europa 8, Conference 83 (probed 2026-12-05; the archive labels the Conference final 'UEFA Conference League', the rest 'UEFA Europa Conference League').
// No ESPN request is made.
//
// A request that is not HTTP 200, a body that is not JSON, a paged answer, a field that is missing, a per-pair count that differs from the archive, a second leg
// whose first leg is not in the bundle, or an extra-time event that breaks the rule turns the run red (exit 2). The bundle is written either way, with `problems`.
//
// Usage: node scripts/uefa-knockout-bsd-capture.mjs --self-test            (offline)
//        node scripts/uefa-knockout-bsd-capture.mjs                        (reads the relay, writes data/uefa-knockout-bsd-2025-26.json)

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const RELAY = process.env.RELAY_URL || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const OUT = process.env.KO_OUT || 'data/uefa-knockout-bsd-2025-26.json';
const DELAY_MS = Number(process.env.KO_DELAY_MS ?? 400);
// KO_STOP_ON_NOT_OK=1: the run stops at the first request that did not answer HTTP 200 (a 429, a 5xx, a timeout) and reads no further pair. Off by default, so the two
// 2025-26 captures behave as they did. Rule 78: BSD's allowance is unmeasured, and a refused request is not retried and not followed by 40 more.
const STOP_ON_NOT_OK = process.env.KO_STOP_ON_NOT_OK === '1';
// KO_NO_OUTCOME_COUNTS=1: the printed summary leaves out `ninetyResults` (how many H, D and A at 90 minutes). The bundle file keeps it. For a capture whose outcomes a pre-registered
// rule has not yet scored, so that the run's log is not a preview. Off by default.
const QUIET = process.env.KO_NO_OUTCOME_COUNTS === '1';

// [BSD league id, date, archive rows that day]
const DEFAULT_PAIRS = [
  [7, '2026-02-17', 4], [7, '2026-02-18', 4], [7, '2026-02-24', 4], [7, '2026-02-25', 4], [7, '2026-03-10', 4], [7, '2026-03-11', 4],
  [7, '2026-03-17', 4], [7, '2026-03-18', 4], [7, '2026-04-07', 2], [7, '2026-04-08', 2], [7, '2026-04-14', 2], [7, '2026-04-15', 2],
  [7, '2026-04-28', 1], [7, '2026-04-29', 1], [7, '2026-05-05', 1], [7, '2026-05-06', 1], [7, '2026-05-30', 1],
  [8, '2026-02-19', 8], [8, '2026-02-26', 8], [8, '2026-03-12', 8], [8, '2026-03-18', 1], [8, '2026-03-19', 7], [8, '2026-04-08', 1],
  [8, '2026-04-09', 3], [8, '2026-04-16', 4], [8, '2026-04-30', 2], [8, '2026-05-07', 2], [8, '2026-05-20', 1],
  [83, '2026-02-19', 8], [83, '2026-02-26', 8], [83, '2026-03-12', 8], [83, '2026-03-19', 8], [83, '2026-04-09', 4], [83, '2026-04-16', 4],
  [83, '2026-04-30', 2], [83, '2026-05-07', 2], [83, '2026-05-27', 1],
];
const PAIRS = process.env.KO_PAIRS_JSON ? JSON.parse(process.env.KO_PAIRS_JSON) : DEFAULT_PAIRS;

// ── pure functions ───────────────────────────────────────────────────────
const isInt = v => typeof v === 'number' && Number.isInteger(v);
function must(e, key, test, what) {
  if (!test(e[key])) throw new Error(`event ${e && e.id}: field ${key} is not ${what} (got ${JSON.stringify(e[key])})`);
  return e[key];
}
const pairScore = (o, label, id) => {
  if (o === null) return null;
  if (o && isInt(o.home) && isInt(o.away)) return { home: o.home, away: o.away };
  throw new Error(`event ${id}: ${label} is not null or {home, away} integers (got ${JSON.stringify(o)})`);
};
export function resultOf(home, away) { return home > away ? 'H' : home < away ? 'A' : 'D'; }

// BSD's second copy of the event inside head_to_head.recent_matches, by event id; null when absent.
export function h2hSelf(e) {
  const h = e.head_to_head;
  if (!h || !Array.isArray(h.recent_matches)) return null;
  const m = h.recent_matches.find(x => x && x.event_id === e.id);
  return m && isInt(m.home_score) && isInt(m.away_score) ? { home: m.home_score, away: m.away_score } : null;
}

export function decodeEvent(e) {
  const id = must(e, 'id', isInt, 'an integer');
  const out = {
    id,
    leagueId: must(e, 'league_id', isInt, 'an integer'), seasonId: must(e, 'season_id', isInt, 'an integer'),
    eventDate: must(e, 'event_date', v => typeof v === 'string' && v.length >= 10, 'a date string'),
    status: must(e, 'status', v => typeof v === 'string', 'a string'),
    stage: must(e, 'stage', v => typeof v === 'string' && v.length > 0, 'a non-empty string'),
    roundName: typeof e.round_name === 'string' ? e.round_name : null,
    homeTeamId: must(e, 'home_team_id', isInt, 'an integer'), homeTeam: must(e, 'home_team', v => typeof v === 'string', 'a string'),
    awayTeamId: must(e, 'away_team_id', isInt, 'an integer'), awayTeam: must(e, 'away_team', v => typeof v === 'string', 'a string'),
    rowHome: must(e, 'home_score', isInt, 'an integer'), rowAway: must(e, 'away_score', isInt, 'an integer'),
    htHome: isInt(e.home_score_ht) ? e.home_score_ht : null, htAway: isInt(e.away_score_ht) ? e.away_score_ht : null,
    extraTime: pairScore(e.extra_time_score, 'extra_time_score', id),
    penalties: pairScore(e.penalty_shootout, 'penalty_shootout', id),
    period: typeof e.period === 'string' ? e.period : null,
    previousLegEventId: e.previous_leg_event_id === null ? null : must(e, 'previous_leg_event_id', isInt, 'an integer or null'),
    h2h: h2hSelf(e),
  };
  // The 90-minute score is the ROW score; the rule is tested by `check` below on every extra-time event, not assumed.
  out.ninety = { home: out.rowHome, away: out.rowAway, result: resultOf(out.rowHome, out.rowAway) };
  return out;
}

// Per event: does the rule "row = 90 minutes, extra time on top, head_to_head copy = row + extra time" hold?
// true / false, or null when the head_to_head copy is absent (not tested, and counted as not tested).
export function ruleHolds(d) {
  if (!d.h2h) return null;
  const et = d.extraTime || { home: 0, away: 0 };
  return d.h2h.home === d.rowHome + et.home && d.h2h.away === d.rowAway + et.away;
}

export function summarise(events, pairs) {
  const problems = [];
  const byId = new Map(events.map(e => [e.id, e]));
  const perPair = pairs.map(([lg, date, expected]) => {
    const found = events.filter(e => e.leagueId === lg && e.eventDate.slice(0, 10) === date).length;
    if (found !== expected) problems.push(`league ${lg} on ${date}: BSD has ${found} event(s), the archive has ${expected}`);
    return { leagueId: lg, date, archiveRows: expected, bsdEvents: found };
  });
  const et = events.filter(e => e.extraTime !== null);
  const tested = events.filter(e => ruleHolds(e) !== null);
  const broke = tested.filter(e => ruleHolds(e) === false);
  for (const e of broke) problems.push(`event ${e.id}: row ${e.rowHome}-${e.rowAway} + extra time ${JSON.stringify(e.extraTime)} does not equal the head_to_head copy ${JSON.stringify(e.h2h)}`);
  const etTested = et.filter(e => ruleHolds(e) !== null);
  const legs2 = events.filter(e => e.previousLegEventId !== null);
  const linked = legs2.filter(e => byId.has(e.previousLegEventId));
  const swapped = linked.filter(e => { const p = byId.get(e.previousLegEventId); return p.homeTeamId === e.awayTeamId && p.awayTeamId === e.homeTeamId; });
  for (const e of legs2) {
    if (!byId.has(e.previousLegEventId)) problems.push(`event ${e.id}: previous_leg_event_id ${e.previousLegEventId} is not in the bundle`);
    else if (!swapped.includes(e)) problems.push(`event ${e.id}: its first leg ${e.previousLegEventId} does not have the teams swapped`);
  }
  const notFinished = events.filter(e => e.status !== 'finished');
  for (const e of notFinished) problems.push(`event ${e.id}: status ${e.status}, not finished`);
  const count = (arr, f) => arr.reduce((a, e) => { const k = f(e); a[k] = (a[k] || 0) + 1; return a; }, {});
  return {
    events: events.length, archiveRowsExpected: pairs.reduce((a, p) => a + p[2], 0),
    byLeague: count(events, e => e.leagueId), byStage: count(events, e => `${e.leagueId}:${e.stage}`),
    extraTimeEvents: et.length, penaltyShootouts: events.filter(e => e.penalties !== null).length,
    ruleTested: `${tested.length} of ${events.length} events carry a head_to_head copy; ${etTested.length} of ${et.length} extra-time events among them`,
    ruleHeld: `${tested.length - broke.length} of ${tested.length}`, ruleHeldOnExtraTime: `${etTested.filter(e => ruleHolds(e) === true).length} of ${etTested.length}`,
    secondLegs: legs2.length, firstLegInBundle: `${linked.length} of ${legs2.length}`, teamsSwapped: `${swapped.length} of ${linked.length}`,
    ninetyResults: count(events, e => e.ninety.result), perPair, problems,
  };
}

// ── reads ────────────────────────────────────────────────────────────────
const tally = { requests: 0, ok200: 0, notOk: 0, unreadable: 0, paged: 0, samples: [] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function readPair(leagueId, date) {
  tally.requests++;
  const url = `${RELAY}/bsd/events/by-date?date=${date}&league_id=${leagueId}`;
  let r; let body;
  try {
    r = await fetch(url, { headers: { 'User-Agent': 'field-laboratory-uefa-knockout-capture/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    body = await r.text();
  } catch (e) { tally.notOk++; tally.samples.push(`${leagueId} ${date}: ${e && e.message ? e.message : e}`); return []; }
  if (r.status !== 200) { tally.notOk++; tally.samples.push(`${leagueId} ${date}: HTTP ${r.status}`); return []; }
  tally.ok200++;
  let j;
  try { j = JSON.parse(body); } catch (e) { tally.unreadable++; tally.samples.push(`${leagueId} ${date}: body is not JSON`); return []; }
  if (!j || !Array.isArray(j.results)) { tally.unreadable++; tally.samples.push(`${leagueId} ${date}: no results[]`); return []; }
  if (j.next !== null && j.next !== undefined) { tally.paged++; tally.samples.push(`${leagueId} ${date}: the answer is paged (next is set), page 2 is not read`); }
  const out = [];
  for (const raw of j.results) {
    try { out.push(decodeEvent(raw)); } catch (e) { tally.unreadable++; tally.samples.push(`${leagueId} ${date}: ${e.message}`); }
  }
  return out;
}

async function main() {
  const events = []; let stoppedAt = null;
  for (const [lg, date] of PAIRS) {
    events.push(...await readPair(lg, date));
    if (STOP_ON_NOT_OK && tally.notOk > 0) { stoppedAt = `league ${lg} on ${date}`; break; }
    await sleep(DELAY_MS);
  }
  const seen = new Set(); const dup = [];
  const uniq = events.filter(e => { if (seen.has(e.id)) { dup.push(e.id); return false; } seen.add(e.id); return true; });
  const s = summarise(uniq, PAIRS);
  if (dup.length) s.problems.push(`event id(s) read twice: ${dup.join(', ')}`);
  if (stoppedAt) s.problems.push(`stopped after the first request that did not answer 200 (${stoppedAt}): ${PAIRS.length - tally.requests} of ${PAIRS.length} pairs were not read`);
  if (tally.notOk) s.problems.push(`${tally.notOk} request(s) did not answer 200`);
  if (tally.unreadable) s.problems.push(`${tally.unreadable} body or event unreadable`);
  if (tally.paged) s.problems.push(`${tally.paged} answer(s) paged`);
  const requests = `${tally.requests} (${tally.ok200} answered 200, ${tally.notOk} not ok, ${tally.unreadable} unreadable, ${tally.paged} paged)`;
  const bundle = {
    capturedAt: new Date().toISOString(), source: `${RELAY}/bsd/events/by-date`, requests, complete: s.problems.length === 0,
    coverage: `${PAIRS.length} (league, date) pairs read; ${s.events} events decoded against ${s.archiveRowsExpected} archive rows expected; ${s.ruleTested}; no ESPN request`,
    summary: s, events: uniq.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id - b.id), samples: tally.samples,
  };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(bundle, null, 1) + '\n');
  console.log('### CAPTURE');
  console.log(JSON.stringify({ requests, coverage: bundle.coverage, complete: bundle.complete, summary: { ...s, perPair: undefined, ...(QUIET ? { ninetyResults: undefined } : {}) }, problems: s.problems, samples: tally.samples }, null, 1));
  if (s.problems.length) { console.error(`RED: ${s.problems.length} problem(s); the first: ${s.problems[0]}`); process.exit(2); }
}

// ── self-test (offline) ──────────────────────────────────────────────────
function selfTest() {
  let bad = 0;
  const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ` want ${JSON.stringify(want)} got ${JSON.stringify(got)}`)); if (!ok) bad++; };
  const raw = (o = {}) => ({ id: 1, league_id: 7, season_id: 268, event_date: '2026-02-18T20:00:00+00:00', status: 'finished', stage: 'playoff-round', round_name: 'Playoff round',
    home_team_id: 10, home_team: 'A', away_team_id: 20, away_team: 'B', home_score: 0, away_score: 2, home_score_ht: 0, away_score_ht: 1, penalty_shootout: null, extra_time_score: null,
    previous_leg_event_id: null, head_to_head: { recent_matches: [{ event_id: 1, home_score: 0, away_score: 2 }] }, ...o });
  eq('the default pair list is 37 pairs holding 135 archive rows', [DEFAULT_PAIRS.length, DEFAULT_PAIRS.reduce((a, p) => a + p[2], 0)], [37, 135]);
  eq('the pairs are 17 Champions, 11 Europa and 9 Conference', [7, 8, 83].map(l => DEFAULT_PAIRS.filter(p => p[0] === l).length), [17, 11, 9]);
  eq('per league the archive rows are 45, 45 and 45', [7, 8, 83].map(l => DEFAULT_PAIRS.filter(p => p[0] === l).reduce((a, p) => a + p[2], 0)), [45, 45, 45]);
  eq('a decoded event keeps its ids, stage and row score', (d => [d.id, d.stage, d.rowHome, d.rowAway, d.leagueId])(decodeEvent(raw())), [1, 'playoff-round', 0, 2, 7]);
  eq('the 90-minute result is H, D or A from the row score', [resultOf(2, 1), resultOf(1, 1), resultOf(0, 3)], ['H', 'D', 'A']);
  eq('a 3-3 row is a draw at 90 minutes', decodeEvent(raw({ home_score: 3, away_score: 3 })).ninety, { home: 3, away: 3, result: 'D' });
  eq('extra time is read as {home, away}', decodeEvent(raw({ extra_time_score: { home: 1, away: 1 } })).extraTime, { home: 1, away: 1 });
  let threw = false; try { decodeEvent(raw({ extra_time_score: { home: 'x' } })); } catch (e) { threw = true; }
  eq('an extra_time_score that is not {home, away} integers is refused', threw, true);
  threw = false; try { decodeEvent(raw({ home_score: null })); } catch (e) { threw = true; }
  eq('a missing row score is refused', threw, true);
  threw = false; try { decodeEvent(raw({ stage: '' })); } catch (e) { threw = true; }
  eq('an empty stage is refused', threw, true);
  eq('the head_to_head copy is found by event id, not by position', h2hSelf(raw({ head_to_head: { recent_matches: [{ event_id: 9, home_score: 5, away_score: 5 }, { event_id: 1, home_score: 0, away_score: 2 }] } })), { home: 0, away: 2 });
  eq('no copy of the event gives null', h2hSelf(raw({ head_to_head: { recent_matches: [{ event_id: 9, home_score: 5, away_score: 5 }] } })), null);
  eq('without extra time the rule holds when the copy equals the row', ruleHolds(decodeEvent(raw())), true);
  eq('with extra time the rule holds when the copy equals row + extra time', ruleHolds(decodeEvent(raw({ home_score: 0, away_score: 2, extra_time_score: { home: 1, away: 1 }, head_to_head: { recent_matches: [{ event_id: 1, home_score: 1, away_score: 3 }] } }))), true);
  eq('with extra time the rule FAILS when the copy equals the row alone', ruleHolds(decodeEvent(raw({ extra_time_score: { home: 1, away: 1 } }))), false);
  eq('with no copy the rule is not tested (null), neither true nor false', ruleHolds(decodeEvent(raw({ head_to_head: null }))), null);
  const leg1 = decodeEvent(raw({ id: 1, home_team_id: 10, away_team_id: 20 }));
  const leg2 = decodeEvent(raw({ id: 2, home_team_id: 20, away_team_id: 10, previous_leg_event_id: 1, event_date: '2026-02-24T20:00:00+00:00', head_to_head: { recent_matches: [{ event_id: 2, home_score: 0, away_score: 2 }] } }));
  const pairs = [[7, '2026-02-18', 1], [7, '2026-02-24', 1]];
  eq('two linked legs with the teams swapped give no problem and a 2 of 2 count', (s => [s.problems, s.firstLegInBundle, s.teamsSwapped])(summarise([leg1, leg2], pairs)), [[], '1 of 1', '1 of 1']);
  eq('a second leg whose first leg is absent is a problem', summarise([leg2], [[7, '2026-02-24', 1]]).problems.length, 1);
  const leg2b = decodeEvent(raw({ id: 2, home_team_id: 10, away_team_id: 20, previous_leg_event_id: 1, event_date: '2026-02-24T20:00:00+00:00', head_to_head: { recent_matches: [{ event_id: 2, home_score: 0, away_score: 2 }] } }));
  eq('a second leg with the SAME home team as the first is a problem', summarise([leg1, leg2b], pairs).problems.length, 1);
  eq('a pair whose BSD count differs from the archive is a problem', summarise([leg1], [[7, '2026-02-18', 2]]).problems.length, 1);
  eq('an event that is not finished is a problem', summarise([decodeEvent(raw({ status: 'live' }))], [[7, '2026-02-18', 1]]).problems.length, 1);
  const etEv = decodeEvent(raw({ id: 3, extra_time_score: { home: 1, away: 0 }, home_score: 1, away_score: 1, head_to_head: { recent_matches: [{ event_id: 3, home_score: 2, away_score: 1 }] }, penalty_shootout: { home: 4, away: 2 } }));
  eq('an extra-time event that obeys the rule is counted as held on extra time', (s => [s.ruleHeldOnExtraTime, s.extraTimeEvents, s.penaltyShootouts, s.problems])(summarise([etEv], [[7, '2026-02-18', 1]])), ['1 of 1', 1, 1, []]);
  const etBad = decodeEvent(raw({ id: 4, extra_time_score: { home: 1, away: 0 }, home_score: 1, away_score: 1, head_to_head: { recent_matches: [{ event_id: 4, home_score: 1, away_score: 1 }] } }));
  eq('an extra-time event that breaks the rule is a problem, and held reads 0 of 1', (s => [s.ruleHeld, s.problems.length])(summarise([etBad], [[7, '2026-02-18', 1]])), ['0 of 1', 1]);
  console.log(bad ? `self-test FAILED (${bad})` : 'self-test passed');
  process.exit(bad ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else main().catch(e => { console.error('RED: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
}
