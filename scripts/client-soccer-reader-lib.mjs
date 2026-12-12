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
  if (!Array.isArray(states) || states.length === 0) return { agreement: 'no_states', final: null, wouldWrite: false };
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
  return { agreement, final, wouldWrite: true };
}

/**
 * What the client's reader reconstructs from ONE summary, against the stored final.
 * @param {string} clientSrc  the text of jubilant-bassoon src/legacy/field.js
 * @param {object} summary    an ESPN soccer summary body
 * @param {{home:number, away:number}} stored  the archive's home_score / away_score for the game
 * @param {string|number} eventId  the espn_event_id the client would pass
 */
export async function measureClient(clientSrc, summary, stored, eventId, status = 200) {
  const { reader, requested } = loadClientReader(clientSrc, summary, status);
  const states = await reader(eventId);
  const ke = Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const scoring = ke.filter((e) => e && e.scoringPlay === true);
  // The client keeps only events with a wallclock and interpolates a state every 5 minutes between them, so the span of
  // these is what sets how many states it builds (a game of 2 hours is about 25; a span of weeks is thousands).
  const wallclocks = ke.filter((e) => e && e.wallclock).map((e) => e.wallclock).filter((w) => Number.isFinite(Date.parse(w)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    ...classify(states, stored),
    stored: { home: stored.home, away: stored.away },
    states: states.length,
    keyEvents: ke.length,
    scoringPlay: scoring.length,
    scoringPlayWithoutWallclock: scoring.filter((e) => !e.wallclock).length,
    wallclockFirst: wallclocks.length ? wallclocks[0] : null,
    wallclockLast: wallclocks.length ? wallclocks[wallclocks.length - 1] : null,
    requested,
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
  const disagree = read.filter((r) => r.wouldWrite && r.agreement !== 'agree');
  return {
    rows: results.length,
    read: read.length,
    readFailed: results.length - read.length,
    byClass,
    bySport,
    wouldWrite: read.filter((r) => r.wouldWrite).length,
    wouldWriteDisagree: disagree.length,
    disagreeWithDroppedScoringPlay: disagree.filter((r) => r.scoringPlayWithoutWallclock > 0).length,
  };
}
