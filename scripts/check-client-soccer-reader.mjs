#!/usr/bin/env node
// field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 5, read-only comparison.
// Holds scripts/client-soccer-reader-lib.mjs to hand-made summaries, run through the CLIENT'S OWN reader (sliced out of
// jubilant-bassoon src/legacy/field.js), then breaks the library and the client's text and requires every break to turn
// the fixtures red (Rule 90: an assertion is not trusted until it has failed on purpose). Each break asserts its anchor
// occurs exactly once and was applied before it may count; a break that changed nothing is a failure of this script.
//
// The summaries are SYNTHETIC, built to the shape the client's reader destructures (header.competitions[0].competitors[]
// .homeAway/team.id, keyEvents[].scoringPlay/team.id/wallclock/period.number/clock.displayValue). They test logic; they
// are not ESPN data and are not evidence about ESPN.
//
//   CLIENT_SRC=<path to field.js> node scripts/check-client-soccer-reader.mjs              the fixtures
//   CLIENT_SRC=<path to field.js> node scripts/check-client-soccer-reader.mjs --self-test  the fixtures, then every break
//
// CLIENT_SRC defaults to .client-src/src/legacy/field.js, a checkout of jubilant-bassoon. There is no fallback: a missing
// file is a failure, because a check that cannot read the client has not checked it.

import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LIB = 'scripts/client-soccer-reader-lib.mjs';
const CLIENT_SRC = process.env.CLIENT_SRC || '.client-src/src/legacy/field.js';

const base = Date.parse('2026-06-15T18:00:00Z');
const at = (min) => new Date(base + min * 60000).toISOString();
const summary = (events, competitors = [{ homeAway: 'home', team: { id: 'H' } }, { homeAway: 'away', team: { id: 'A' } }]) => ({
  header: { competitions: [{ competitors }] },
  keyEvents: events,
});
const goal = (team, min, extra = {}) => ({
  team: { id: team }, scoringPlay: true, wallclock: at(min), period: { number: 1 }, clock: { displayValue: `${min}'` }, ...extra,
});
const card = (team, min) => ({
  team: { id: team }, scoringPlay: false, wallclock: at(min), period: { number: 1 }, clock: { displayValue: `${min}'` },
});

/** Each case: what to hand measureClient(), and what it must answer. `expect` is compared field by field. */
const CASES = [
  {
    name: 'two goals, one each, stored 1-1: agree, and the card is not a goal',
    event: '1001', summary: summary([goal('H', 10), card('A', 30), goal('A', 50)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', final: { home: 1, away: 1 }, wouldWrite: true, scoringPlay: 2, scoringPlayWithoutWallclock: 0, wallclockFirst: at(10), wallclockLast: at(50) },
  },
  {
    name: 'asymmetric 2-1 stored 2-1: agree (home and away are not swapped)',
    event: '1002', summary: summary([goal('H', 5), goal('A', 40), goal('H', 77)]), stored: { home: 2, away: 1 },
    expect: { agreement: 'agree', final: { home: 2, away: 1 } },
  },
  {
    name: 'no key events: the reader returns no states, so the client writes nothing',
    event: '1003', summary: summary([]), stored: { home: 0, away: 0 },
    expect: { agreement: 'no_states', final: null, wouldWrite: false, states: 0 },
  },
  {
    name: 'a scoring play with no wallclock is dropped by the client: stored 1-0, client 0-0',
    event: '1004', summary: summary([card('A', 10), goal('H', 40, { wallclock: undefined })]), stored: { home: 1, away: 0 },
    expect: { agreement: 'empty_series_false_zero', final: { home: 0, away: 0 }, wouldWrite: true, scoringPlay: 1, scoringPlayWithoutWallclock: 1 },
  },
  {
    name: 'no home team id among the competitors: the reader returns no states',
    event: '1005', summary: summary([goal('H', 10), goal('A', 50)], []), stored: { home: 1, away: 1 },
    expect: { agreement: 'no_states', final: null, wouldWrite: false },
  },
  {
    name: 'interpolation adds states between distant events and does not change the final',
    event: '1006', summary: summary([goal('H', 5), card('A', 45)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', final: { home: 1, away: 0 }, statesAbove: 2 },
  },
  {
    name: 'the client counts every scoring play whatever its type, and a flagged-false event is not a goal',
    event: '1007',
    summary: summary([goal('H', 10, { type: { text: 'Penalty - Scored' } }), { ...goal('A', 60, { type: { text: 'Penalty - Saved' } }), scoringPlay: false }]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', final: { home: 1, away: 0 }, scoringPlay: 1 },
  },
  {
    name: 'two scoring plays against a stored 1-0: long',
    event: '1008', summary: summary([goal('H', 10), goal('H', 50)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'long', final: { home: 2, away: 0 } },
  },
  {
    name: 'two home goals against a stored 1-1: same total, other split',
    event: '1009', summary: summary([goal('H', 10), goal('H', 50)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'same_total_other_split', final: { home: 2, away: 0 } },
  },
  {
    name: 'one goal against a stored 3-0: short',
    event: '1010', summary: summary([goal('H', 10), card('A', 50)]), stored: { home: 3, away: 0 },
    expect: { agreement: 'short', final: { home: 1, away: 0 } },
  },
  {
    name: 'an HTTP 404 answer: the client reads nothing and writes nothing, whatever the body says',
    event: '1011', summary: summary([goal('H', 10)]), stored: { home: 1, away: 0 }, status: 404,
    expect: { agreement: 'no_states', final: null, wouldWrite: false, states: 0 },
  },
  {
    name: 'an event id is URL-encoded and the slug is the default fifa.world: the client asked for exactly the URL the caller read',
    event: '12 3', summary: summary([goal('H', 10)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', urlRead: true },
  },
];

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
};

function subset(actual, expected) {
  for (const [k, v] of Object.entries(expected)) {
    if (k === 'statesAbove') { if (!(actual.states > v)) return `states ${actual.states} is not above ${v}`; continue; }
    if (k === 'urlRead') continue;
    const a = actual[k];
    if (JSON.stringify(a) !== JSON.stringify(v)) return `${k}: got ${JSON.stringify(a)}, want ${JSON.stringify(v)}`;
  }
  return '';
}

async function runFixtures(lib, clientSrc) {
  results.length = 0;
  for (const c of CASES) {
    let got;
    try {
      got = await lib.measureClient(clientSrc, c.summary, c.stored, c.event, c.status);
    } catch (e) {
      check(c.name, false, `threw: ${e.message}`);
      continue;
    }
    let why = subset(got, c.expect);
    if (!why && c.expect.urlRead) {
      const read = lib.clientSummaryUrl(clientSrc, c.event);
      if (!lib.urlMatches(got.requested, read)) why = `client asked ${JSON.stringify(got.requested)}, caller read ${read}`;
      else if (!read.endsWith('/sports/soccer/fifa.world/summary?event=12%203')) why = `unexpected URL ${read}`;
    }
    check(c.name, !why, why);
  }

  // urlMatches must refuse a different URL, two requests, and none.
  check('urlMatches: one request equal to the read URL passes', lib.urlMatches(['u'], 'u'), '');
  check('urlMatches: a different URL, two requests and none are refused',
    !lib.urlMatches(['v'], 'u') && !lib.urlMatches(['u', 'u'], 'u') && !lib.urlMatches([], 'u'), '');

  // The base is read from the client's own declaration, not remembered.
  const synthetic = "const ESPN_SUMMARY_RELAY = 'https://example.invalid/summary';\n";
  check('the summary base is parsed from the client\'s own constant', lib.clientSummaryBase(synthetic) === 'https://example.invalid/summary', '');
  let twice = '';
  try { lib.clientSummaryBase(synthetic + synthetic); } catch (e) { twice = e.message; }
  check('two declarations of the base are refused', /exactly once, found 2/.test(twice), twice);
  check('the real client declares its base once, as an https URL', /^https:\/\//.test(lib.clientSummaryBase(clientSrc)), '');

  // The slicer refuses an anchor that is missing, repeated or out of order.
  const throws = (f) => { try { f(); return ''; } catch (e) { return e.message; } };
  check('sliceBetween refuses a repeated anchor', /exactly once, found 2/.test(throws(() => lib.sliceBetween('a b a c', 'a', 'c'))), '');
  check('sliceBetween refuses a missing anchor', /exactly once, found 0/.test(throws(() => lib.sliceBetween('a b c', 'a', 'z'))), '');
  check('sliceBetween refuses anchors out of order', /out of order/.test(throws(() => lib.sliceBetween('c b a', 'a', 'c'))), '');
  check('sliceBetween returns the text between two unique anchors', lib.sliceBetween('1 a 2 b 3', 'a', 'b') === 'a 2 ', '');

  // The relay's classifier is sliced from the relay's own text, and read statuses are named the way the client treats them.
  const synthRelay = "x\nfunction classifySport(s) { return s === 'MLS' ? 'soccer' : 'other'; }\n// === FIFA rankings (in-memory cache) ===\ny";
  const classifier = lib.loadRelayClassifier(synthRelay);
  check('loadRelayClassifier returns the sliced function, which answers soccer and other', classifier('MLS') === 'soccer' && classifier('NBA') === 'other', '');
  check('loadRelayClassifier refuses a relay text with a repeated anchor',
    /exactly once, found 2/.test(throws(() => lib.loadRelayClassifier(synthRelay + synthRelay))), '');
  check('readOutcome: 200 is read; 404 and 410 are "the client reads nothing"; 429, 500, 502 and a network error (0) are unknown',
    lib.readOutcome(200) === 'read' && lib.readOutcome(404) === 'client_reads_nothing' && lib.readOutcome(410) === 'client_reads_nothing'
    && [429, 500, 502, 0].every((c) => lib.readOutcome(c) === 'unknown'), '');

  // summarize counts by class and by sport, and names the rows the client would write that differ.
  const sample = [
    { ok: true, sport: 'MLS', agreement: 'agree', wouldWrite: true, scoringPlayWithoutWallclock: 0 },
    { ok: true, sport: 'MLS', agreement: 'short', wouldWrite: true, scoringPlayWithoutWallclock: 1 },
    { ok: true, sport: 'EPL', agreement: 'no_states', wouldWrite: false, scoringPlayWithoutWallclock: 0 },
    { ok: false, sport: 'EPL' },
  ];
  const s = lib.summarize(sample);
  check('summarize: rows, read, readFailed', s.rows === 4 && s.read === 3 && s.readFailed === 1, JSON.stringify(s));
  check('summarize: byClass and bySport', s.byClass.agree === 1 && s.byClass.short === 1 && s.byClass.no_states === 1 && s.bySport.MLS?.short === 1 && s.bySport.EPL?.no_states === 1, JSON.stringify(s));
  check('summarize: a no_states row is not a write, and only a write that differs counts as a disagreement',
    s.wouldWrite === 2 && s.wouldWriteDisagree === 1 && s.disagreeWithDroppedScoringPlay === 1, JSON.stringify(s));
  return results.map((r) => ({ ...r }));
}

// ---- breaks ----

/** A break of the library: [name, anchor, replacement, why]. Applied to the library text, imported from a temp copy. */
const LIB_BREAKS = [
  ['B1 the final is read from the first state', 'const last = states[states.length - 1];', 'const last = states[0];', 'a game that ends 2-1 reads 0-0'],
  ['B2 home and away swapped in the comparison', 'if (final.home === stored.home && final.away === stored.away) agreement', 'if (final.home === stored.away && final.away === stored.home) agreement', 'an asymmetric game disagrees with itself'],
  ['B3 a game with no states is still a write', 'return { agreement: \'no_states\', final: null, wouldWrite: false };', 'return { agreement: \'no_states\', final: null, wouldWrite: true };', 'the client is said to write a score it never sends'],
  ['B4 short and long swapped', "else if (recTotal < storedTotal) agreement = 'short';", "else if (recTotal > storedTotal) agreement = 'short';", 'a short tally is named long'],
  ['B5 the empty-series class is gone', "else if (recTotal === 0 && storedTotal > 0) agreement = 'empty_series_false_zero';\n", '', 'a 0-0 reading of a scored game is named short'],
  ['B6 the slicer does not require a unique start anchor', 'if (a !== 1) throw new Error(`anchor must occur exactly once, found ${a}: ${JSON.stringify(from)}`);', '', 'a repeated anchor slices whichever came first'],
  ['B7 a URL mismatch is never reported', 'return Array.isArray(requested) && requested.length === 1 && requested[0] === read;', 'return true;', 'the comparison reads one body and the client would read another'],
  ['B8 the base is remembered, not parsed', 'return found[0][1];', "return 'https://field-relay-nba.jeffunglesbee.workers.dev/espn-summary';", 'a client that moves its base is still read at the old one'],
  ['B9 the disagreement count includes agreeing rows', "const disagree = read.filter((r) => r.wouldWrite && r.agreement !== 'agree');", 'const disagree = read.filter((r) => r.wouldWrite);', 'every write is a disagreement'],
  ['B13 the first and last wallclock are taken from the wrong end', ".sort((a, b) => Date.parse(a) - Date.parse(b));", ".sort((a, b) => Date.parse(b) - Date.parse(a));", 'the span of a game is reported backwards'],
  ['B10 the by-sport counts are dropped', 'const s = (bySport[r.sport] ||= {});', 'const s = {};', 'the per-sport table is empty'],
  ['B11 a 410 is no longer a settled read', "if (status === 404 || status === 410) return 'client_reads_nothing';", "if (status === 404) return 'client_reads_nothing';", 'a gone summary is counted as a failed read'],
  ['B12 the sliced classifier is replaced by one that answers soccer for everything', "'\\nreturn classifySport;'", "'\\nreturn () => \\'soccer\\';'", 'every sport is in the population'],
];

/** A break of the CLIENT'S text, applied to the real field.js text: proves the library measures the client's reader. */
const CLIENT_BREAKS = [
  ['C1 the client no longer drops an event with no wallclock', '.filter(e => e.wallclock)\n      .map(e => {\n        if (e.scoringPlay)', '.map(e => {\n        if (e.scoringPlay)', 'a goal without a wallclock is counted'],
  ['C2 the client attributes a home goal to the away side', 'if (String(e.team?.id) === String(homeTeamId)) homeScore++; else awayScore++;', 'if (String(e.team?.id) === String(homeTeamId)) awayScore++; else homeScore++;', 'home and away are swapped'],
  ['C3 the client reads another league slug', "const slug = league || 'fifa.world';", "const slug = league || 'eng.1';", 'the client asks for a different URL'],
  ['C5 the client no longer refuses a non-OK answer', 'AbortSignal.timeout(15000) });\n    if (!r.ok) return [];\n    const data = await r.json();\n    const competitors', 'AbortSignal.timeout(15000) });\n    const data = await r.json();\n    const competitors', 'a 404 body is read as if it were a summary'],
  ['C4 the client no longer needs a home team id', 'if (!homeTeamId) return [];', '', 'every goal of a game with no home id goes to the away side'],
];

function applyBreak(text, [name, anchor, replacement]) {
  const n = text.split(anchor).length - 1;
  if (n !== 1) throw new Error(`${name}: anchor must occur exactly once, found ${n}: ${JSON.stringify(anchor.slice(0, 80))}`);
  const out = text.replace(anchor, () => replacement);
  if (out === text) throw new Error(`${name}: the break changed nothing`);
  return out;
}

async function main() {
  if (!existsSync(CLIENT_SRC)) {
    console.error(`FAIL: the client's source is not at ${CLIENT_SRC} (set CLIENT_SRC, or check out jubilant-bassoon at .client-src). There is no fallback.`);
    process.exit(1);
  }
  const clientSrc = readFileSync(CLIENT_SRC, 'utf8');
  const lib = await import(pathToFileURL(join(process.cwd(), LIB)).href);
  const base = await runFixtures(lib, clientSrc);
  for (const r of base) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `\n        -> ${r.detail}`}`);
  const failed = base.filter((r) => !r.ok).length;
  console.log(`\nclient-soccer-reader: ${base.length - failed}/${base.length} passed (client source ${CLIENT_SRC}, ${clientSrc.length} bytes)`);
  if (failed) process.exit(1);
  if (!process.argv.includes('--self-test')) return;

  console.log('\n--- breaks (each must turn at least one fixture red) ---');
  const libText = readFileSync(LIB, 'utf8');
  const dir = mkdtempSync(join(tmpdir(), 'client-reader-break-'));
  let caught = 0;
  let applied = 0;
  const total = LIB_BREAKS.length + CLIENT_BREAKS.length;
  try {
    for (const brk of LIB_BREAKS) {
      const mutated = applyBreak(libText, brk);
      applied++;
      const file = join(dir, `lib-${brk[0].split(' ')[0]}.mjs`);
      writeFileSync(file, mutated);
      const mod = await import(pathToFileURL(file).href);
      const rs = await runFixtures(mod, clientSrc);
      const red = rs.filter((r) => !r.ok);
      console.log(`${red.length ? 'CAUGHT    ' : 'NOT CAUGHT'} ${brk[0]}\n           (${brk[3]})${red.length ? `\n           <- FAIL ${red[0].name}` : ''}`);
      if (red.length) caught++;
    }
    for (const brk of CLIENT_BREAKS) {
      const mutated = applyBreak(clientSrc, brk);
      applied++;
      const rs = await runFixtures(lib, mutated);
      const red = rs.filter((r) => !r.ok);
      console.log(`${red.length ? 'CAUGHT    ' : 'NOT CAUGHT'} ${brk[0]}\n           (${brk[3]})${red.length ? `\n           <- FAIL ${red[0].name}` : ''}`);
      if (red.length) caught++;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${caught} of ${total} breaks caught (${applied} applied)`);
  if (applied !== total || caught !== total) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
