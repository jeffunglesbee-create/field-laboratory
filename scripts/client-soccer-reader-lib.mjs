// field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 5, the read-only comparison
// (unblocked 2026-12-12, built here first: LAB-FIRST-A).
//
// QUESTION. jubilant-bassoon's `_backfillOneDramaGame` is a second writer of drama_peak for every row the relay's
// /archive/drama-missing lists. For a soccer row it builds the game's states with `fetchSoccerHistoricalStates`
// and POSTs a score, with no check that the tally it built is the game's own final (the relay's runner has that
// check since 2b0373b1b). This module measures, for ONE ESPN summary and the final the archive stored, what the
// CLIENT'S reader reconstructs and whether it agrees. It writes nothing and decides nothing.
//
// IT RUNS THE CLIENT'S TEXT, NOT A COPY OF IT. Is this the source or a copy of the source? The source: the client's
// reader is sliced out of `src/legacy/field.js` by two anchors that must each occur exactly once, and evaluated with
// a stand-in `fetch` that answers the summary it was handed. When the client's reader changes, this measures the
// changed reader; when an anchor stops matching, it throws instead of measuring something else. The base URL the
// client reads is parsed from the client's own `ESPN_SUMMARY_RELAY` constant, and the URL the client asked for is
// returned so the caller can require that it read the same body.
//
// WHAT IT DOES NOT DO. It does not score (no dramaScoreLive, no arc): the question is the final, which is what a
// refusal would compare. It does not say what a refusal should do, and it does not know whether a row is NULL.
// A client POST on a row that already holds a value is a no-op (`WHERE drama_peak IS NULL`), so a disagreement
// counted here is what the client WOULD write on a NULL row of that game, not what it wrote.

/** Occurrences of `needle` in `src`. */
export function occurrences(src, needle) {
  let n = 0;
  for (let i = src.indexOf(needle); i !== -1; i = src.indexOf(needle, i + needle.length)) n++;
  return n;
}

/** The text from `from` up to (not including) `to`. Both anchors must be present exactly once, in that order. */
export function sliceBetween(src, from, to) {
  const a = occurrences(src, from);
  const b = occurrences(src, to);
  if (a !== 1) throw new Error(`anchor must occur exactly once, found ${a}: ${JSON.stringify(from)}`);
  if (b !== 1) throw new Error(`anchor must occur exactly once, found ${b}: ${JSON.stringify(to)}`);
  const i = src.indexOf(from);
  const j = src.indexOf(to);
  if (j <= i) throw new Error(`anchors are out of order: ${JSON.stringify(from)} must precede ${JSON.stringify(to)}`);
  return src.slice(i, j);
}

const READER_FROM = 'async function fetchSoccerHistoricalStates';
const READER_TO = '// TASK 4: Discovery + backfill loop.';
const BASE_DECL = /^const ESPN_SUMMARY_RELAY = '([^']+)';/gm;

/** The base URL the client reads ESPN summaries from, parsed from the client's own constant. */
export function clientSummaryBase(clientSrc) {
  const found = [...clientSrc.matchAll(BASE_DECL)];
  if (found.length !== 1) throw new Error(`const ESPN_SUMMARY_RELAY must be declared exactly once, found ${found.length}`);
  return found[0][1];
}

/** The URL the client builds for a soccer summary when it passes no league (as `_backfillOneDramaGame` does). */
export function clientSummaryUrl(clientSrc, eventId) {
  return `${clientSummaryBase(clientSrc)}/sports/soccer/fifa.world/summary?event=${encodeURIComponent(String(eventId))}`;
}

/** True when the URL the client asked for is the URL the caller read. */
export function urlMatches(requested, read) {
  return Array.isArray(requested) && requested.length === 1 && requested[0] === read;
}

const CLASSIFIER_FROM = 'function classifySport';
const CLASSIFIER_TO = '// === FIFA rankings (in-memory cache) ===';

/**
 * The relay's own `classifySport`, sliced out of scripts/drama-backfill.mjs by two anchors that must each occur
 * exactly once. The population is "the sports the relay's runner calls soccer", so the relay's text decides it,
 * not a list remembered here.
 */
export function loadRelayClassifier(relaySrc) {
  const code = sliceBetween(relaySrc, CLASSIFIER_FROM, CLASSIFIER_TO) + '\nreturn classifySport;';
  return new Function(code)();
}

/**
 * What the client's reader does with the HTTP status of the summary it asked for.
 * The client returns [] on `!r.ok` (and writes nothing), so a 404 or 410 is a settled "the client reads nothing".
 * Any other non-2xx, and a network error (status 0), is a read that FAILED: the client might have read the game on
 * another attempt, so this measurement cannot say what it would have built.
 */
export function readOutcome(status) {
  if (status >= 200 && status < 300) return 'read';
  if (status === 404 || status === 410) return 'client_reads_nothing';
  return 'unknown';
}

/** The client's reader, evaluated, answering `summary` (with HTTP `status`) instead of the network. Records every URL it requests. */
export function loadClientReader(clientSrc, summary, status = 200) {
  const code = sliceBetween(clientSrc, READER_FROM, READER_TO) + '\nreturn fetchSoccerHistoricalStates;';
  const requested = [];
  const standIn = async (url) => {
    requested.push(url);
    return { ok: status >= 200 && status < 300, status, json: async () => summary };
  };
  const reader = new Function('ESPN_SUMMARY_RELAY', 'fetch', code)(clientSummaryBase(clientSrc), standIn);
  return { reader, requested };
}

/**
 * Names the agreement between the final the client's states end on and the stored final.
 * The names are the relay probe's (soccer-keyevents-coverage-lib.mjs), so the two are read side by side;
 * `no_states` is the client's own: its reader returns [] and `_backfillOneDramaGame` writes nothing.
 */
export function classify(states, stored) {
  if (!Array.isArray(states) || states.length === 0) return { agreement: 'no_states', final: null };
  const last = states[states.length - 1];
  const final = { home: last.homeScore, away: last.awayScore };
  const recTotal = final.home + final.away;
  const storedTotal = stored.home + stored.away;
  let agreement;
  if (final.home === stored.home && final.away === stored.away) agreement = 'agree';
  else if (recTotal === 0 && storedTotal > 0) agreement = 'empty_series_false_zero';
  else if (recTotal === storedTotal) agreement = 'same_total_other_split';
  else if (recTotal < storedTotal) agreement = 'short';
  else agreement = 'long';
  return { agreement, final };
}

/**
 * What the client's reader reconstructs from ONE summary, against the stored final.
 * @param {string} clientSrc  the text of jubilant-bassoon src/legacy/field.js
 * @param {object} summary    an ESPN soccer summary body
 * @param {{home:number, away:number}} stored  the archive's home_score / away_score for the game
 * @param {string|number} eventId  the espn_event_id the client would pass
 */
export async function measureClient(clientSrc, summary, stored, eventId, status = 200) {
  // Two reads of the same summary. The first is the reader with no stored final: the CLASS is what it builds on its own.
  // The second is the call `_backfillOneDramaGame` makes, with the row's stored final: whether the client WRITES is whether
  // that read builds anything (the client writes nothing for an empty series). A client with no tally guard ignores the
  // third argument, so the two reads are equal and `refused` is false for every row.
  const first = loadClientReader(clientSrc, summary, status);
  const states = await first.reader(eventId);
  const second = loadClientReader(clientSrc, summary, status);
  const guardedStates = await second.reader(eventId, undefined, { home: stored.home, away: stored.away });
  const requested = first.requested;
  const ke = Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  // A converted penalty. The relay's runner filters key events by type text and had to be taught this one (d800ad6c2); the
  // client counts ESPN's own scoringPlay flag, so what matters here is whether that flag is set on it.
  const penalties = ke.filter((e) => e && String(e.type?.text || '').toLowerCase() === 'penalty - scored');
  const scoring = ke.filter((e) => e && e.scoringPlay === true);
  // The client keeps only events with a wallclock and interpolates a state every 5 minutes between them, so the span of
  // these is what sets how many states it builds (a game of 2 hours is about 25; a span of weeks is thousands).
  const wallclocks = ke.filter((e) => e && e.wallclock).map((e) => e.wallclock).filter((w) => Number.isFinite(Date.parse(w)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    ...classify(states, stored),
    wouldWrite: guardedStates.length > 0,
    refused: states.length > 0 && guardedStates.length === 0,
    stored: { home: stored.home, away: stored.away },
    penaltyScored: penalties.length,
    penaltyScoredUnflagged: penalties.filter((e) => e.scoringPlay !== true).length,
    states: states.length,
    keyEvents: ke.length,
    scoringPlay: scoring.length,
    scoringPlayWithoutWallclock: scoring.filter((e) => !e.wallclock).length,
    wallclockFirst: wallclocks.length ? wallclocks[0] : null,
    wallclockLast: wallclocks.length ? wallclocks[wallclocks.length - 1] : null,
    requested,
    requestedGuarded: second.requested,
  };
}

/** Counts of classes, overall and by sport, for rows that were read (`results[i].ok`). */
export function summarize(results) {
  const read = results.filter((r) => r.ok);
  const byClass = {};
  const bySport = {};
  for (const r of read) {
    byClass[r.agreement] = (byClass[r.agreement] || 0) + 1;
    const s = (bySport[r.sport] ||= {});
    s[r.agreement] = (s[r.agreement] || 0) + 1;
  }
  // The reader on its own: every game it builds states for whose final differs from the stored one.
  const unguarded = read.filter((r) => r.agreement !== 'no_states' && r.agreement !== 'agree');
  // The client as it is (the call _backfillOneDramaGame makes): a write whose final differs from the stored one. A client
  // with the tally guard has none, by construction; a count above 0 means the guard is absent or broken.
  const disagree = read.filter((r) => r.wouldWrite && r.agreement !== 'agree');
  return {
    rows: results.length,
    read: read.length,
    readFailed: results.length - read.length,
    byClass,
    bySport,
    wouldWrite: read.filter((r) => r.wouldWrite).length,
    wouldWriteDisagree: disagree.length,
    refused: read.filter((r) => r.refused).length,
    unguardedDisagree: unguarded.length,
    disagreeWithDroppedScoringPlay: unguarded.filter((r) => r.scoringPlayWithoutWallclock > 0).length,
    penaltyGames: read.filter((r) => r.penaltyScored > 0).length,
    penaltyScoredUnflagged: read.reduce((n, r) => n + (r.penaltyScoredUnflagged || 0), 0),
  };
}

// ---- the span of a game's key events (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md,
// "Rulings of 2026-12-17", 2b item 2) ----
//
// The client's reader keeps the key events that carry a wallclock and interpolates a state every 5 minutes between them, so
// the number of states it builds is set by the span between the earliest and the latest wallclock, not by how much happened.
// On 2026-12-12 two of 2,325 games built more than 100 states (La Liga event 401882849: 17,397 states from a span of about
// 60 days; UEFA Europa Conference League event 757986: 273 states from about 22 hours).

/**
 * N: the longest span, in hours, the client's reader may turn into states. Declared in the CC-CMD before any span was printed.
 * Reasoning, not a measurement: a match's key events run from kickoff to full time, about 2 hours of wall clock, about 3 with
 * extra time and a shootout, and 6 leaves the same again for a suspension. The measurement below TESTS N and is not its source.
 */
export const SPAN_N_HOURS = 6;

/**
 * N stands only if no more than this many per 10,000 of the finals measured exceed it (25 per 10,000 is 0.25%; the count is
 * floor(25 x measured / 10,000), 5 of 2,325 on 2026-12-12). If more do, the work stops and reports; no other N is chosen.
 * An integer, so that the allowed count is exact arithmetic and not a float that rounds below a whole number.
 */
export const SPAN_TOLERANCE_PER_10000 = 25;

/** Hours between two ISO wallclocks, or null when either is missing or not a date (a game with no kept wallclock has no span). */
export function spanHours(first, last) {
  if (first == null || last == null) return null;
  const a = Date.parse(first);
  const b = Date.parse(last);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return (b - a) / 3600000;
}

/**
 * The span of every game that was read, against N, with the games over N named by id and span (Rule 91: `measured` is the
 * denominator, `withSpan` the games that carry a wallclock). `over` is the games whose span is MORE than N, longest first.
 * @param {object[]} results  the probe's rows; only `ok` rows are measured
 */
export function spanSummary(results, nHours = SPAN_N_HOURS, tolerancePer10000 = SPAN_TOLERANCE_PER_10000) {
  const read = results.filter((r) => r.ok);
  const spans = read
    .map((r) => ({ id: r.id, sport: r.sport, date: r.date, event: r.event, keyEvents: r.keyEvents ?? 0, states: r.states ?? 0, hours: spanHours(r.wallclockFirst, r.wallclockLast) }))
    .filter((x) => x.hours !== null);
  const sorted = spans.map((x) => x.hours).sort((a, b) => a - b);
  // Nearest rank, in integer arithmetic: the p-th per-10,000 quantile of n values is the value at rank ceil(p x n / 10,000).
  const at = (per10000) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((per10000 * sorted.length) / 10000) - 1)] : null);
  const over = spans.filter((x) => x.hours > nHours).sort((a, b) => b.hours - a.hours);
  const allowed = Math.floor((read.length * tolerancePer10000) / 10000);
  return {
    N: nHours,
    tolerancePer10000,
    measured: read.length,
    withSpan: spans.length,
    noWallclock: read.length - spans.length,
    quantiles: { p50: at(5000), p90: at(9000), p99: at(9900), p999: at(9990), max: sorted.length ? sorted[sorted.length - 1] : null },
    over,
    allowed,
    stands: over.length <= allowed,
  };
}

/**
 * The span cap, judged row by row against the rule the client is declared to apply (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-
 * and-goal-tally-guard.md, "Rulings of 2026-12-17", 2b item 4: a game whose kept key events span more than N hours is refused as a tally that
 * differs is, the reader returning no states when it is handed the stored final). A row is REFUSED when the reader built states on its own and
 * built none with the stored final. It must be refused exactly when its rebuilt final differs from the stored one or, when the cap is expected,
 * when its wallclocks span more than N hours. A client without the cap refuses only the first kind.
 * @param {object[]} results  the probe's rows; only `ok` rows are judged (a read that failed says nothing about the client)
 * @param {boolean|null|undefined} expectCap  true: the client carries the cap; false: it does not; anything else: not judged
 * @returns {{judged:boolean, expectCap:(boolean|null), checked:number, of:number, refusedForSpan:number, overNTallyAgrees:number, differ:object[]}}
 *   `checked` is the games judged and `of` the rows given (Rule 91). `refusedForSpan` is the games refused although their tally agrees (only a cap
 *   can do that) and `overNTallyAgrees` the games whose tally agrees and whose span is over N: with the cap expected and nothing differing, equal.
 */
export function spanCapOracle(results, expectCap, nHours = SPAN_N_HOURS) {
  const judgedRows = results.filter((r) => r.ok);
  if (expectCap !== true && expectCap !== false) {
    return { judged: false, expectCap: null, checked: 0, of: results.length, refusedForSpan: 0, overNTallyAgrees: 0, differ: [] };
  }
  const over = (r) => { const h = spanHours(r.wallclockFirst, r.wallclockLast); return h !== null && h > nHours; };
  const want = (r) => (r.states ?? 0) > 0 && (r.agreement !== 'agree' || (expectCap && over(r)));
  const differ = judgedRows
    .filter((r) => Boolean(r.refused) !== want(r))
    .map((r) => ({ id: r.id, sport: r.sport, date: r.date, event: r.event, agreement: r.agreement, refused: Boolean(r.refused), want: want(r), hours: spanHours(r.wallclockFirst, r.wallclockLast) }));
  return {
    judged: true,
    expectCap,
    checked: judgedRows.length,
    of: results.length,
    refusedForSpan: judgedRows.filter((r) => r.refused && r.agreement === 'agree').length,
    overNTallyAgrees: judgedRows.filter((r) => r.agreement === 'agree' && (r.states ?? 0) > 0 && over(r)).length,
    differ,
  };
}

const WRITER_FROM = 'async function runDramaBackfillDiscovery';
const WRITER_TO = '// ── Broadcast Narrative Index (BNI)';

/**
 * The client's WRITE path, evaluated: `_backfillOneDramaGame` with the reader it calls, sliced out of the same text, so
 * what is measured is whether the client POSTs `/archive/drama` for a given row, not what a reader returns.
 * Stand-ins, and only these: `fetch` (answers the summary; a GET is recorded in `requested`, a POST in `posts`), `Date` (a clock fixed at
 * `nowIso`), `fetchMLBHistoricalStates` (two fixed states, recorded), `fetchTeamRank` (null), `computeDramaRetroactive`
 * (a fixed arc, so what is measured is whether it is CALLED, not what it scores), `captureFieldError` (recorded).
 */
export function loadClientWriter(clientSrc, summary, status = 200, nowIso = '2026-12-12T12:00:00Z') {
  const code = sliceBetween(clientSrc, READER_FROM, READER_TO) + '\n' + sliceBetween(clientSrc, WRITER_FROM, WRITER_TO)
    + '\nreturn _backfillOneDramaGame;';
  const fixed = Date.parse(nowIso);
  // Only `Date.now()` is fixed: it is the one clock the client's window reads. A client that read `new Date()` with no
  // argument would get the real clock, and the window fixtures (dated far ahead) would turn red rather than pass by chance.
  class FixedDate extends Date {
    static now() { return fixed; }
  }
  const requested = [];
  const posts = [];
  const errors = [];
  const calls = { mlb: 0, scorer: 0 };
  const standInFetch = async (url, init) => {
    if (init && init.method === 'POST') {
      posts.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    requested.push(url);
    return { ok: status >= 200 && status < 300, status, json: async () => summary };
  };
  const write = new Function(
    'ESPN_SUMMARY_RELAY', 'V2_RELAY_BASE', 'fetch', 'Date', 'fetchMLBHistoricalStates', 'fetchTeamRank', 'computeDramaRetroactive', 'captureFieldError', code,
  )(
    clientSummaryBase(clientSrc), 'https://relay.invalid', standInFetch, FixedDate,
    async () => { calls.mlb++; return [{ homeScore: 0, awayScore: 0, period: 1, clock: '1', t: 1 }, { homeScore: 1, awayScore: 0, period: 9, clock: '9', t: 2 }]; },
    async () => null,
    (states, sport) => { calls.scorer++; return states.length ? { peak: 55, sport, states: states.length } : null; },
    (fn, err) => { errors.push({ fn, message: err && err.message }); },
  );
  return { write, requested, posts, errors, calls };
}

/**
 * Runs the client's write path for ONE archive row and ONE summary: did it POST, to where, and what did it read.
 * @param {object} game  a row as /archive/drama-missing lists it: id, sport, date, home, away, home_score, away_score, espn_event_id
 */
export async function measureWrite(clientSrc, summary, game, { status = 200, nowIso } = {}) {
  const w = loadClientWriter(clientSrc, summary, status, nowIso);
  await w.write(game);
  return { posted: w.posts.length, post: w.posts[0] || null, requested: w.requested, mlbCalls: w.calls.mlb, scorerCalls: w.calls.scorer, errors: w.errors };
}
