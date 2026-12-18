#!/usr/bin/env node
// field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 5, the read-only comparison
// (unblocked 2026-12-12; built here first, LAB-FIRST-A). Runs on a GitHub runner
// (.github/workflows/client-soccer-reader-comparison.yml): the sandbox cannot reach the relay.
//
// Question: for each scored soccer game in the archive, the final that jubilant-bassoon's reader
// (`fetchSoccerHistoricalStates`, the second writer behind `_backfillOneDramaGame`) builds, against the final the
// archive stores. Its arm B is `scripts/probe-soccer-keyevents-coverage.mjs` in field-relay-nba, which asks the same of
// the RELAY's reader; this asks it of the CLIENT's, run from the client's own text (scripts/client-soccer-reader-lib.mjs).
//
// WHAT A COUNT HERE MEANS. The client's POST of a score is write-once (`WHERE drama_peak IS NULL`), so a stored row is
// never overwritten. Each row is read TWICE through the client's own reader: once with no stored final (what the reader
// builds on its own: the `class`), and once with the stored final, as `_backfillOneDramaGame` calls it (what the client
// would WRITE). A client with the tally guard (owner 2026-12-12, "runner's protections") refuses a rebuilt final that
// differs from the stored one, so `wouldWriteDisagree` must be 0 and `refused` is the count it turned away; a client
// without the guard has `refused` 0 and `wouldWriteDisagree` equal to every row whose class is not `agree`. This probe
// exits 3 when `wouldWriteDisagree` is above 0. The 7-day window is NOT measured here: the rows are old games, so it is
// proven by the fixtures of scripts/check-client-soccer-reader.mjs (W14 to W19). This probe writes nothing: the only
// D1 calls are SELECTs and the summaries are GETs.
//
// THE SPAN (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md, "Rulings of 2026-12-17", 2b item 2).
// The reader interpolates a state every 5 minutes between the key events it keeps, so what sets how many states it builds is the
// span between the earliest and the latest wallclock. N = 6 hours was declared in the CC-CMD before any span was printed; this
// prints the span of every game read (quantiles, and every game over N by id and span) and exits 4 when more than 0.25% of the
// finals measured are over N: N does not stand then, and no other N is chosen here. A smoke run prints the verdict and does not exit on it.
//
// POPULATION (Rule 91: the coverage is printed, not implied). Every sport in the archive with a scored final
// (drama_peak > 0, espn_event_id, home_score and away_score present) whose name the relay's own `classifySport` (sliced
// from scripts/drama-backfill.mjs on relay main) calls 'soccer'. The sports in and out are printed with their counts.
// Competitions the archive stores as NotScored (drama_peak 0) are not in the population and are printed as excluded.
//
// "No fallbacks, only fixes": a read that fails is recorded with its status and the relay's X-RELAY-Error header. It is
// not retried and it is not counted as a disagreement. HTTP 404 and 410 are the one settled case: the client's
// `!r.ok` returns [] and writes nothing, so they are counted as "the client reads nothing", not as failures. A run in
// which more than 5% of reads failed, or in which D1 returned fewer rows than the census counted, exits 2 and prints
// INCOMPLETE.
//
// Env: RELAY_SHARED_SECRET (required), RELAY_BASE, CLIENT_SRC, RELAY_SRC, CLIENT_SHA, RELAY_SHA, PROBE_LIMIT, PROBE_STAMP.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import {
  clientSummaryUrl, measureClient, summarize, spanSummary, urlMatches, readOutcome, loadRelayClassifier,
} from './client-soccer-reader-lib.mjs';

const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const SECRET = process.env.RELAY_SHARED_SECRET;
const CLIENT_SRC = process.env.CLIENT_SRC || '.client-src/src/legacy/field.js';
const RELAY_SRC = process.env.RELAY_SRC || '.relay-src/scripts/drama-backfill.mjs';
const CLIENT_SHA = process.env.CLIENT_SHA || 'unknown';
const RELAY_SHA = process.env.RELAY_SHA || 'unknown';
const LIMIT = process.env.PROBE_LIMIT ? Number(process.env.PROBE_LIMIT) : 0;
const CONCURRENCY = 4;
const STAMP = process.env.PROBE_STAMP || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

async function d1(sql, params = []) {
  if (!SECRET) throw new Error('RELAY_SHARED_SECRET is not set');
  const res = await fetch(`${RELAY}/d1/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': SECRET },
    body: JSON.stringify({ sql, params }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${res.status}, body is not JSON: ${text.slice(0, 200)}`); }
  if (!res.ok || body.success === false) throw new Error(`d1 HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  if (!Array.isArray(body.results)) throw new Error(`d1: no results array: ${JSON.stringify(body).slice(0, 300)}`);
  return body.results;
}

async function readSummary(url) {
  let res;
  try {
    res = await fetch(url);
  } catch (e) {
    return { status: 0, error: `network: ${e.message}` };
  }
  const cf = res.headers.get('cf-ray');
  const meta = { status: res.status, relayError: res.headers.get('x-relay-error'), cfRay: cf ? cf.split('-').pop() : null };
  if (readOutcome(res.status) !== 'read') return { ...meta, error: `HTTP ${res.status}` };
  try {
    return { ...meta, body: await res.json() };
  } catch (e) {
    return { ...meta, status: 0, error: `body is not JSON: ${e.message}` };
  }
}

async function pool(items, worker) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i]);
      await new Promise((r) => setTimeout(r, 150));
    }
  }));
  return out;
}

const marks = (n) => Array(n).fill('?').join(',');
const fmt = (o) => JSON.stringify(o);

async function main() {
  for (const [what, path] of [['the client source', CLIENT_SRC], ['the relay backfill source', RELAY_SRC]]) {
    if (!existsSync(path)) throw new Error(`${what} is not at ${path}. There is no fallback: a probe that cannot read it has not measured it.`);
  }
  const clientSrc = readFileSync(CLIENT_SRC, 'utf8');
  const classifySport = loadRelayClassifier(readFileSync(RELAY_SRC, 'utf8'));

  // The classifier is the relay's own text; three names pin that it is the function this probe thinks it is.
  const canary = { 'Serie A': classifySport('Serie A'), MLB: classifySport('MLB'), NBA: classifySport('NBA'), 'FIFA World Cup': classifySport('FIFA World Cup') };
  if (canary['Serie A'] !== 'soccer' || canary.MLB !== 'mlb' || canary.NBA !== 'other' || canary['FIFA World Cup'] !== 'soccer') {
    throw new Error(`the relay's classifySport does not answer as expected: ${fmt(canary)}`);
  }

  console.log(`=== client soccer reader vs stored finals ${STAMP} ===`);
  console.log(`relay ${RELAY}${LIMIT ? `  PROBE_LIMIT=${LIMIT} (a smoke run, not the measurement)` : ''}`);
  console.log(`client ${CLIENT_SHA} (${CLIENT_SRC}, ${clientSrc.length} bytes); relay classifier from relay ${RELAY_SHA} (${RELAY_SRC})`);
  console.log(`classifier canary: ${fmt(canary)}`);
  console.log(`URL the client builds for event 1: ${clientSummaryUrl(clientSrc, 1)}`);

  // 1. The census: every sport in the archive, and which the relay calls soccer.
  const census = await d1(
    `SELECT sport, COUNT(*) AS total,
            SUM(CASE WHEN drama_peak > 0 THEN 1 ELSE 0 END) AS scored,
            SUM(CASE WHEN drama_peak > 0 AND espn_event_id IS NOT NULL AND home_score IS NOT NULL AND away_score IS NOT NULL THEN 1 ELSE 0 END) AS eligible
       FROM regular_season_games GROUP BY sport ORDER BY sport`,
  );
  const soccerSports = census.filter((r) => classifySport(r.sport) === 'soccer');
  const included = soccerSports.filter((r) => Number(r.eligible) > 0);
  const excluded = soccerSports.filter((r) => Number(r.eligible) === 0);
  const M = included.reduce((n, r) => n + Number(r.eligible), 0);
  console.log(`\nsports in the archive: ${census.length}; the relay calls ${soccerSports.length} of them soccer; ${included.length} have scored finals (the population), ${excluded.length} do not`);
  console.log('included (sport: eligible of total rows):');
  for (const r of included) console.log(`  ${r.sport}: ${r.eligible} of ${r.total}`);
  console.log('excluded soccer (no scored final, so a stored 0 or no id; rows in the archive):');
  for (const r of excluded) console.log(`  ${r.sport}: ${r.total} rows, ${r.scored} scored`);
  console.log(`population: ${M} scored soccer finals in ${included.length} sports`);

  // 2. The rows.
  const rows = await d1(
    `SELECT id, sport, date, home, away, home_score, away_score, espn_event_id, drama_peak FROM regular_season_games
      WHERE drama_peak > 0 AND espn_event_id IS NOT NULL AND home_score IS NOT NULL AND away_score IS NOT NULL
        AND sport IN (${marks(included.length)}) ORDER BY date, id`,
    included.map((r) => r.sport),
  );
  console.log(`rows read from D1: ${rows.length} (the census counted ${M})`);
  const take = LIMIT ? rows.slice(0, LIMIT) : rows;

  // 3. One read per row, at the URL the client itself builds, run through the client's own reader.
  const results = await pool(take, async (row) => {
    const base = { id: row.id, sport: row.sport, date: row.date, home: row.home, away: row.away, event: row.espn_event_id };
    const stored = { home: Number(row.home_score), away: Number(row.away_score) };
    const url = clientSummaryUrl(clientSrc, row.espn_event_id);
    const got = await readSummary(url);
    const outcome = readOutcome(got.status);
    if (outcome === 'client_reads_nothing') {
      return { ...base, ok: true, agreement: 'no_states', final: null, wouldWrite: false, refused: false, stored, httpStatus: got.status, scoringPlay: 0, scoringPlayWithoutWallclock: 0, penaltyScored: 0, penaltyScoredUnflagged: 0 };
    }
    if (outcome !== 'read') {
      return { ...base, ok: false, error: got.error, status: got.status, relayError: got.relayError ?? null, cfRay: got.cfRay ?? null };
    }
    try {
      const m = await measureClient(clientSrc, got.body, stored, row.espn_event_id);
      if (!urlMatches(m.requested, url)) return { ...base, ok: false, error: `the client asked ${fmt(m.requested)}, this probe read ${url}`, status: got.status };
      const { requested, ...rest } = m;
      return { ...base, ok: true, httpStatus: got.status, ...rest };
    } catch (e) {
      return { ...base, ok: false, error: `measure threw: ${e.message}`, status: got.status };
    }
  });

  // 4. The result.
  const s = summarize(results);
  console.log('\n=== RESULT ===');
  console.log(`checked ${s.rows} of ${M} scored soccer finals${LIMIT ? ` (PROBE_LIMIT ${LIMIT})` : ''}; read ${s.read}, read failed ${s.readFailed}`);
  console.log(`class (what the client's reader builds on its own, against the stored final): ${fmt(s.byClass)}`);
  console.log(`  of the ${s.unguardedDisagree} whose rebuilt final differs, ${s.disagreeWithDroppedScoringPlay} carry a scoring play with no wallclock (the client's \`.filter(e => e.wallclock)\` drops it)`);
  console.log(`the client, as _backfillOneDramaGame calls it (stored final handed to the reader): refused ${s.refused} of ${s.read} read games, would write ${s.wouldWrite}; of those writes, ${s.wouldWriteDisagree} differ from the stored final`);
  console.log(`converted penalties (type "Penalty - Scored"): ${s.penaltyGames} games carry one; ${s.penaltyScoredUnflagged} of those events have no scoringPlay flag and are missed by the client`);
  console.log(`  HTTP 404 or 410 (the client reads nothing): ${results.filter((r) => r.ok && (r.httpStatus === 404 || r.httpStatus === 410)).length}`);
  console.log('by sport:');
  for (const [sport, by] of Object.entries(s.bySport)) {
    const read = Object.values(by).reduce((a, b) => a + b, 0);
    console.log(`  ${sport}: read ${read}, ${fmt(by)}`);
  }
  const disagree = results.filter((r) => r.ok && r.wouldWrite && r.agreement !== 'agree');
  const turnedAway = results.filter((r) => r.ok && r.refused);
  if (disagree.length) {
    const dates = disagree.map((r) => r.date).sort();
    console.log(`disagreeing rows span ${dates[0]} to ${dates[dates.length - 1]}`);
  }
  console.log(`\n${turnedAway.length} rows the tally guard turned away, first 40:`);
  for (const r of turnedAway.slice(0, 40)) {
    console.log(`  ${r.sport} ${r.date} ${r.home} v ${r.away} event ${r.event}: stored ${r.stored.home}-${r.stored.away}, rebuilt ${r.final.home}-${r.final.away}, ${r.agreement}, keyEvents ${r.keyEvents}, scoringPlay ${r.scoringPlay}${r.scoringPlayWithoutWallclock ? ` (${r.scoringPlayWithoutWallclock} with no wallclock)` : ''}${r.penaltyScoredUnflagged ? `, ${r.penaltyScoredUnflagged} unflagged penalty` : ''}, states ${r.states}`);
  }
  console.log(`\n${disagree.length} rows the client would still WRITE a different final for (must be 0), first 40:`);
  for (const r of disagree.slice(0, 40)) {
    console.log(`  ${r.sport} ${r.date} ${r.home} v ${r.away} event ${r.event}: stored ${r.stored.home}-${r.stored.away}, client ${r.final.home}-${r.final.away}, ${r.agreement}, keyEvents ${r.keyEvents}, scoringPlay ${r.scoringPlay}${r.scoringPlayWithoutWallclock ? ` (${r.scoringPlayWithoutWallclock} with no wallclock)` : ''}, states ${r.states}`);
  }
  // How many states the client builds, and from what span of key-event wallclocks (it interpolates every 5 minutes).
  const statesHist = { '<=30': 0, '31-60': 0, '61-100': 0, '101-1000': 0, '>1000': 0 };
  for (const r of results.filter((x) => x.ok && x.wouldWrite)) {
    statesHist[r.states <= 30 ? '<=30' : r.states <= 60 ? '31-60' : r.states <= 100 ? '61-100' : r.states <= 1000 ? '101-1000' : '>1000']++;
  }
  console.log(`\nstates the client builds per game: ${fmt(statesHist)}`);
  const many = results.filter((r) => r.ok && r.states > 100).sort((a, b) => b.states - a.states);
  console.log(`${many.length} games build more than 100 states; their key-event wallclocks, first to last:`);
  for (const r of many.slice(0, 20)) console.log(`  ${r.sport} ${r.date} event ${r.event}: ${r.states} states, keyEvents ${r.keyEvents}, wallclocks ${r.wallclockFirst} to ${r.wallclockLast}`);
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length} reads failed, first 20:`);
  for (const r of failed.slice(0, 20)) console.log(`  ${r.sport} event ${r.event}: ${r.error}${r.relayError ? ` X-RELAY-Error ${r.relayError}` : ''}${r.cfRay ? ` colo ${r.cfRay}` : ''}`);

  // The span of the key-event wallclocks the client keeps (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md,
  // "Rulings of 2026-12-17", 2b item 2). N is declared in that CC-CMD and in the library; this TESTS it and is not its source.
  // Every game over N is named by id and span (the done condition), and N stands only if no more than the tolerance are over.
  const span = spanSummary(results);
  const hrs = (h) => (h === null ? 'none' : h.toFixed(2));
  console.log(`\nspan of the key-event wallclocks the client keeps (N = ${span.N} h; N stands if at most ${span.allowed} of ${span.measured} are over, ${span.tolerancePer10000} per 10,000):`);
  console.log(`  checked ${span.measured} of ${M} scored soccer finals${LIMIT ? ` (PROBE_LIMIT ${LIMIT})` : ''}: ${span.withSpan} carry a span, ${span.noWallclock} carry no wallclock`);
  console.log(`  quantiles (hours): p50 ${hrs(span.quantiles.p50)}, p90 ${hrs(span.quantiles.p90)}, p99 ${hrs(span.quantiles.p99)}, p99.9 ${hrs(span.quantiles.p999)}, max ${hrs(span.quantiles.max)}`);
  console.log(`  over ${span.N} h: ${span.over.length} of ${span.measured} (allowed ${span.allowed}): ${span.stands ? `N STANDS` : `N DOES NOT STAND`}`);
  for (const g of span.over) console.log(`    ${g.hours.toFixed(2)} h  ${g.id}  ${g.sport} ${g.date} event ${g.event}: keyEvents ${g.keyEvents}, states ${g.states}`);

  let incomplete = false;
  if (!LIMIT && rows.length !== M) {
    incomplete = true;
    console.log(`\nINCOMPLETE: D1 returned ${rows.length} rows, the census counted ${M}`);
  }
  if (s.rows > 0 && s.readFailed / s.rows > 0.05) {
    incomplete = true;
    console.log(`\nINCOMPLETE: ${s.readFailed} of ${s.rows} reads failed (more than 5%)`);
  }

  mkdirSync('outbox', { recursive: true });
  const file = `outbox/client-soccer-reader-comparison-${STAMP}${LIMIT ? '-smoke' : ''}.json`;
  writeFileSync(file, JSON.stringify({
    stamp: STAMP, relay: RELAY, limit: LIMIT || null, clientSha: CLIENT_SHA, relaySha: RELAY_SHA, clientBytes: clientSrc.length,
    classifierCanary: canary, population: { total: M, included: included.map((r) => ({ sport: r.sport, eligible: Number(r.eligible), total: Number(r.total) })),
      excluded: excluded.map((r) => ({ sport: r.sport, total: Number(r.total), scored: Number(r.scored) })) },
    rowsFromD1: rows.length, summary: s, span,
    rows: results.map((r) => (r.ok ? {
      id: r.id, sport: r.sport, date: r.date, event: r.event, agreement: r.agreement, stored: r.stored, final: r.final, wouldWrite: r.wouldWrite, refused: r.refused,
      penaltyScored: r.penaltyScored, penaltyScoredUnflagged: r.penaltyScoredUnflagged,
      states: r.states ?? 0, keyEvents: r.keyEvents ?? 0, wallclockFirst: r.wallclockFirst ?? null, wallclockLast: r.wallclockLast ?? null, scoringPlay: r.scoringPlay, scoringPlayWithoutWallclock: r.scoringPlayWithoutWallclock,
      ...(r.httpStatus && r.httpStatus !== 200 ? { httpStatus: r.httpStatus } : {}),
    } : r)),
  }, null, 1));
  console.log(`\nwrote ${file}`);
  if (incomplete) {
    console.log('INCOMPLETE: the measurement above is not a measurement of every scored soccer final.');
    process.exit(2);
  }
  if (s.wouldWriteDisagree > 0) {
    console.log(`FAIL: the client would still write a final that differs from the stored one for ${s.wouldWriteDisagree} of ${s.read} read games; the tally guard is absent or broken.`);
    process.exit(3);
  }
  if (!span.stands) {
    console.log(`STOP: ${span.over.length} of ${span.measured} games span more than ${span.N} h, and ${span.allowed} are allowed (${span.tolerancePer10000} per 10,000). N does not stand; no other N is chosen here (the CC-CMD's rule).`);
    // A smoke run (PROBE_LIMIT) reads a handful of rows, so its allowed count is 0 and says nothing about N: it prints the verdict and does not exit on it,
    // and it does not print the PASS line below, which says N stands.
    if (!LIMIT) process.exit(4);
    console.log(`SMOKE: checked ${s.rows} of ${M} (PROBE_LIMIT ${LIMIT}); ${span.over.length} of ${span.measured} span more than ${span.N} h; a smoke run prints the verdict and does not decide N.`);
    return;
  }
  console.log(`PASS: checked ${s.rows} of ${M}; the client would write a differing final for 0 of ${s.read} read games (refused ${s.refused}); ${span.over.length} of ${span.measured} span more than ${span.N} h (allowed ${span.allowed}), N stands.`);
}

main().catch((e) => { console.error(`FATAL: ${e.stack || e.message}`); process.exit(1); });
