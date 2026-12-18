#!/usr/bin/env node
// field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 5, read-only comparison.
// Holds scripts/client-soccer-reader-lib.mjs to hand-made summaries, run through the CLIENT'S OWN reader (sliced out of
// jubilant-bassoon src/legacy/field.js), then breaks the library and the client's text and requires every break to turn
// the fixtures red (Rule 90: an assertion is not trusted until it has failed on purpose). Each break asserts its anchor
// occurs exactly once and was applied before it may count; a break that changed nothing is a failure of this script.
// A break that carries a fifth element DECLARES the fixtures that must turn red under it, and is caught only when exactly those
// do (C26 to C34, the client's sport allow-list: fixtures W19 and W25 to W32).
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
    expect: { agreement: 'agree', final: { home: 1, away: 1 }, wouldWrite: true, refused: false, scoringPlay: 2, scoringPlayWithoutWallclock: 0, wallclockFirst: at(10), wallclockLast: at(50) },
  },
  {
    name: 'asymmetric 2-1 stored 2-1: agree (home and away are not swapped)',
    event: '1002', summary: summary([goal('H', 5), goal('A', 40), goal('H', 77)]), stored: { home: 2, away: 1 },
    expect: { agreement: 'agree', final: { home: 2, away: 1 }, wouldWrite: true, refused: false },
  },
  {
    name: 'no key events: the reader returns no states, so the client writes nothing',
    event: '1003', summary: summary([]), stored: { home: 0, away: 0 },
    expect: { agreement: 'no_states', final: null, wouldWrite: false, refused: false, states: 0 },
  },
  {
    name: 'a scoring play with no wallclock is dropped by the reader: stored 1-0, it rebuilds 0-0, and the tally guard refuses the write',
    event: '1004', summary: summary([card('A', 10), goal('H', 40, { wallclock: undefined })]), stored: { home: 1, away: 0 },
    expect: { agreement: 'empty_series_false_zero', final: { home: 0, away: 0 }, wouldWrite: false, refused: true, scoringPlay: 1, scoringPlayWithoutWallclock: 1 },
  },
  {
    name: 'no home team id among the competitors: the reader returns no states',
    event: '1005', summary: summary([goal('H', 10), goal('A', 50)], []), stored: { home: 1, away: 1 },
    expect: { agreement: 'no_states', final: null, wouldWrite: false },
  },
  {
    name: 'interpolation adds states between distant events and does not change the final',
    event: '1006', summary: summary([goal('H', 5), card('A', 45)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', final: { home: 1, away: 0 }, wouldWrite: true, statesAbove: 2 },
  },
  {
    name: 'the client counts every scoring play whatever its type, and a flagged-false event is not a goal (a converted penalty ESPN flags is counted)',
    event: '1007',
    summary: summary([goal('H', 10, { type: { text: 'Penalty - Scored' } }), { ...goal('A', 60, { type: { text: 'Penalty - Saved' } }), scoringPlay: false }]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', final: { home: 1, away: 0 }, wouldWrite: true, scoringPlay: 1, penaltyScored: 1, penaltyScoredUnflagged: 0 },
  },
  {
    name: 'two scoring plays against a stored 1-0: long, refused',
    event: '1008', summary: summary([goal('H', 10), goal('H', 50)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'long', final: { home: 2, away: 0 }, wouldWrite: false, refused: true },
  },
  {
    name: 'two home goals against a stored 1-1: same total, other split, refused',
    event: '1009', summary: summary([goal('H', 10), goal('H', 50)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'same_total_other_split', final: { home: 2, away: 0 }, wouldWrite: false, refused: true },
  },
  {
    name: 'one goal against a stored 3-0: short, refused (the home side differs, the away side agrees)',
    event: '1010', summary: summary([goal('H', 10), card('A', 50)]), stored: { home: 3, away: 0 },
    expect: { agreement: 'short', final: { home: 1, away: 0 }, wouldWrite: false, refused: true },
  },
  {
    name: 'an HTTP 404 answer: the client reads nothing and writes nothing, whatever the body says',
    event: '1011', summary: summary([goal('H', 10)]), stored: { home: 1, away: 0 }, status: 404,
    expect: { agreement: 'no_states', final: null, wouldWrite: false, refused: false, states: 0 },
  },
  {
    name: 'an event id is URL-encoded and the slug is the default fifa.world: the client asked for exactly the URL the caller read',
    event: '12 3', summary: summary([goal('H', 10)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', urlRead: true },
  },
  {
    name: 'a converted penalty ESPN does NOT flag as a scoring play is missed by the client: stored 1-0, it rebuilds 0-0, the guard refuses, and the probe counts it',
    event: '1013',
    summary: summary([{ ...goal('H', 10, { type: { text: 'Penalty - Scored' } }), scoringPlay: false }, card('A', 60)]),
    stored: { home: 1, away: 0 },
    expect: { agreement: 'empty_series_false_zero', final: { home: 0, away: 0 }, wouldWrite: false, refused: true, penaltyScored: 1, penaltyScoredUnflagged: 1 },
  },
  {
    name: 'one home goal against a stored 1-1: short, refused (the home side agrees, the away side differs)',
    event: '1014', summary: summary([goal('H', 10), card('A', 50)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'short', final: { home: 1, away: 0 }, wouldWrite: false, refused: true },
  },
  {
    name: 'a 0-0 game with cards only, stored 0-0: the rebuilt final agrees, so it is written (a refusal is not "no goals")',
    event: '1015', summary: summary([card('H', 10), card('A', 50)]), stored: { home: 0, away: 0 },
    expect: { agreement: 'agree', final: { home: 0, away: 0 }, wouldWrite: true, refused: false },
  },
  // ---- the span cap: field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md, "Rulings of 2026-12-17", 2b item 4.
  // A game whose kept key events span MORE than N = 6 hours is refused as a tally that differs is: the reader built states on its own
  // (the class says `agree` when the tally does) and builds none with the stored final. The cases are made from minutes, so the span is exact.
  {
    name: 'X1 key events exactly 6 hours apart (stored 1-1): read and not refused, N is the longest span allowed',
    event: '1101', summary: summary([goal('H', 0), goal('A', 360)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', final: { home: 1, away: 1 }, wouldWrite: true, refused: false, wallclockFirst: at(0), wallclockLast: at(360) },
  },
  {
    name: 'X2 key events 361 minutes apart (stored 1-1, the tally agrees): refused for span, nothing is built and the row stays NULL for the relay\'s runner',
    event: '1102', summary: summary([goal('H', 0), goal('A', 361)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', final: { home: 1, away: 1 }, wouldWrite: false, refused: true },
  },
  {
    name: 'X3 key events 22 hours apart (the UEFA Europa Conference League shape, event 757986, with a tally that agrees): refused for span',
    event: '1103', summary: summary([goal('H', 0), goal('A', 1320)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', wouldWrite: false, refused: true },
  },
  {
    name: 'X4 key events 60 days apart (the La Liga shape, event 401882849, with a tally that agrees): the reader on its own builds more than 17,000 states and the client, handed the stored final, builds none',
    event: '1104', summary: summary([goal('H', 0), goal('A', 86400)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', wouldWrite: false, refused: true, statesAbove: 17000 },
  },
  {
    name: 'X5 a wallclock that is not a date beside a 22 hour span: it is left out of the span and cannot switch the cap off, so the game is refused',
    event: '1105', summary: summary([goal('H', 0), { ...card('A', 700), wallclock: 'not-a-date' }, goal('A', 1320)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', wouldWrite: false, refused: true, wallclockFirst: at(0), wallclockLast: at(1320) },
  },
  {
    name: 'X6 one key event only: a span of nothing, read and written',
    event: '1106', summary: summary([goal('H', 10)]), stored: { home: 1, away: 0 },
    expect: { agreement: 'agree', wouldWrite: true, refused: false },
  },
  {
    name: 'X7 key events listed latest first, 10 hours apart (the tally agrees): the span is the latest wallclock minus the earliest, not the last one listed minus the first, so it is refused',
    event: '1107', summary: summary([goal('A', 600), goal('H', 0)]), stored: { home: 1, away: 1 },
    expect: { agreement: 'agree', wouldWrite: false, refused: true },
  },
  {
    name: 'X8 extra time and a shootout, 215 minutes from the first key event to the last (the tally agrees): well inside N, read and written',
    event: '1108', summary: summary([goal('H', 5), goal('A', 100), goal('H', 215)]), stored: { home: 2, away: 1 },
    expect: { agreement: 'agree', wouldWrite: true, refused: false },
  },
  {
    name: 'X9 22 hours apart and a stored final the events do not rebuild (stored 2-1, rebuilt 1-1): refused, and the class is the tally\'s own, not the cap\'s',
    event: '1109', summary: summary([goal('H', 0), goal('A', 1320)]), stored: { home: 2, away: 1 },
    expect: { agreement: 'short', wouldWrite: false, refused: true },
  },
];

// ---- the client's WRITE path (_backfillOneDramaGame), evaluated with the reader it calls ----

// The clock the writer sees is fixed far in the future, so the window cannot be satisfied by the real clock of the day this runs on.
const NOW = '2099-01-10T12:00:00Z';
const daysBefore = (n) => new Date(Date.parse(NOW.slice(0, 10) + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
const row = (over = {}) => ({ id: 'g1', sport: 'EPL', date: daysBefore(2), home: 'Home FC', away: 'Away FC', home_score: 1, away_score: 1, espn_event_id: '2001', ...over });

// The sports the client's backfill rebuilds (2b item 3): MLB and the 19 soccer labels of the relay's SOCCER_LEAGUE_LABELS, in the client's order.
// This list is the fixtures' OWN. It is not read from the client, so a label the client drops or adds turns a fixture red; the client's own
// smoke assertion DRAMA-BACKFILL-006 holds its constant to the same 20 labels. The error the client records for any other sport:
const ALLOWED_SPORTS = ['MLB', 'FIFA World Cup', 'EPL', 'MLS', 'UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League',
  'UEFA Champions League Qualifying', 'UEFA Europa League Qualifying', 'UEFA Europa Conference League Qualifying', 'EFL Championship',
  'EFL League One', 'EFL League Two', 'EFL Cup', 'EFL Trophy', 'FA Cup', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1'];
const UNKNOWN_SPORT = 'archive:drama-backfill-unknown-sport';

/** Each case: a row as /archive/drama-missing lists it, the summary ESPN would answer, and what the client may do with them. */
const WRITE_CASES = [
  { name: 'W1 a rebuilt final that agrees is written: one POST to /archive/drama carrying the row id, the scorer ran once',
    game: row(), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1, mlbCalls: 0, sourceId: 'g1', peak: 55, arcSport: 'soccer' } },
  { name: 'W2 a short rebuilt final (stored 3-0, one goal) is read and refused: no POST, the scorer never ran',
    game: row({ home_score: 3, away_score: 0 }), summary: summary([goal('H', 10), card('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W3 a long rebuilt final (stored 1-0, two goals) is refused',
    game: row({ home_score: 1, away_score: 0 }), summary: summary([goal('H', 10), goal('H', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W4 the same total on the other split (stored 1-1, home scores twice) is refused',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 10), goal('H', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W5 a scoring play with no wallclock (stored 1-0, rebuilt 0-0) is refused',
    game: row({ home_score: 1, away_score: 0 }), summary: summary([card('A', 10), goal('H', 40, { wallclock: undefined })]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W6 only the away side differs (stored 1-1, rebuilt 1-0): refused',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 10), card('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W7 only the home side differs (stored 2-1, rebuilt 1-1): refused',
    game: row({ home_score: 2, away_score: 1 }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W8 a stored home score of null is not a final to compare with: refused, not coerced to 0',
    game: row({ home_score: null, away_score: 0 }), summary: summary([card('A', 10), card('H', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W9 a stored score that is a string ("1") is refused, not coerced',
    game: row({ home_score: '1', away_score: 1 }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W10 a stored score that is not an integer (1.5) is refused',
    game: row({ home_score: 1.5, away_score: 1 }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W11 a stored away score of undefined (the field absent) is refused',
    game: (() => { const r = row({ home_score: 1 }); delete r.away_score; return r; })(), summary: summary([goal('H', 10), card('A', 50)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W12 a 0-0 game with cards only, stored 0-0, is written: a refusal is not "no goals"',
    game: row({ home_score: 0, away_score: 0 }), summary: summary([card('H', 10), card('A', 50)]),
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1, sourceId: 'g1' } },
  { name: 'W13 an HTTP 404 answer posts nothing',
    game: row(), summary: summary([goal('H', 10), goal('A', 50)]), status: 404,
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W14 a game dated 8 days before the clock is outside the window: not read, nothing posted',
    game: row({ date: daysBefore(8) }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0 } },
  { name: 'W15 a game dated exactly 7 days before the clock is inside the window: read and written',
    game: row({ date: daysBefore(7) }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1 } },
  { name: 'W16 a game dated 6 days before the clock is inside the window: read and written',
    game: row({ date: daysBefore(6) }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1 } },
  { name: 'W17 the window is measured from the UTC day, not the hour: a game 7 days back at 23:59 UTC is still inside',
    game: row({ date: daysBefore(7) }), summary: summary([goal('H', 10), goal('A', 50)]), nowIso: '2099-01-10T23:59:59Z',
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1 } },
  { name: 'W18 an MLB row 30 days old is still written: the window does not touch MLB, and the soccer reader is not asked',
    game: row({ sport: 'MLB', date: daysBefore(30), espn_event_id: '3001' }), summary: summary([]),
    expect: { posted: 1, requestedCount: 0, mlbCalls: 1, scorerCalls: 1, arcSport: 'mlb' } },
  { name: 'W19 a row of a sport the client cannot rebuild (WNBA, 20 days old) is refused by name: no read, no POST, and one error names the sport',
    game: row({ sport: 'WNBA', date: daysBefore(20), espn_event_id: '4001' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "WNBA" has no reconstructor here' } },
  // The span cap (2b item 4), through the write path: whether the client POSTs, not what a reader returns.
  { name: 'W20 key events 22 hours apart with a tally that agrees (stored 1-1): read, refused for span, no POST, the scorer never ran',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 0), goal('A', 1320)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W21 key events exactly 6 hours apart (stored 1-1): written, N is the longest span allowed',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 0), goal('A', 360)]),
    expect: { posted: 1, requestedCount: 1, scorerCalls: 1, sourceId: 'g1' } },
  { name: 'W22 key events 361 minutes apart (stored 1-1): refused, one minute past N',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 0), goal('A', 361)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W23 key events 60 days apart (stored 1-1, the La Liga shape): refused, and the scorer is never handed a series of 17,000 states',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 0), goal('A', 86400)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  { name: 'W24 a wallclock that is not a date beside a 22 hour span: refused, the non-date cannot switch the cap off',
    game: row({ home_score: 1, away_score: 1 }), summary: summary([goal('H', 0), { ...card('A', 700), wallclock: 'not-a-date' }, goal('A', 1320)]),
    expect: { posted: 0, requestedCount: 1, scorerCalls: 0 } },
  // The sport allow-list (2b item 3; D-1 of jubilant-bassoon docs/CC-CMD-2026-07-02-drama-backfill-client.md): a row of a sport the client cannot rebuild is
  // refused by name before any request. Before it, NBA rows (9 per page load), NHL rows (3) and a golf row (1) went to the soccer summary path and
  // answered 404 or 400. Every refusal below hands the client a summary that WOULD be written (stored 1-1, one goal each), so a guard that is gone,
  // inverted, case-folded or not returning shows as a POST or a read.
  ...ALLOWED_SPORTS.map((label, i) => ({
    name: `W25.${String(i + 1).padStart(2, '0')} ${label}: an allowed label reaches its reconstructor and is written, with no error`,
    game: row({ sport: label, espn_event_id: label === 'MLB' ? '3001' : '2001' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: label === 'MLB'
      ? { posted: 1, requestedCount: 0, mlbCalls: 1, scorerCalls: 1, sourceId: 'g1', arcSport: 'mlb' }
      : { posted: 1, requestedCount: 1, mlbCalls: 0, scorerCalls: 1, sourceId: 'g1', arcSport: 'soccer' },
  })),
  { name: 'W26 a row with no sport at all is refused by name, and the error says undefined',
    game: (() => { const r = row({ espn_event_id: '4002' }); delete r.sport; return r; })(), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport undefined has no reconstructor here' } },
  { name: 'W27 epl is not EPL: the labels are exact, a lower-case label is refused',
    game: row({ sport: 'epl' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "epl" has no reconstructor here' } },
  { name: 'W28 wnba (the archive holds 23 rows under that lower-case label) is refused',
    game: row({ sport: 'wnba', espn_event_id: '4003' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "wnba" has no reconstructor here' } },
  { name: 'W29 an NBA row from the last two days is refused before any request: the soccer summary path is never asked for it',
    game: row({ sport: 'NBA', espn_event_id: '401800001' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "NBA" has no reconstructor here' } },
  { name: 'W30 an NHL row from the last two days is refused before any request',
    game: row({ sport: 'NHL', espn_event_id: '401800002' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "NHL" has no reconstructor here' } },
  { name: 'W31 a golf row whose event id is not a number (golf_401850982, the 400 of the 2026-12-04 addendum) is refused before any request',
    game: row({ sport: 'golf', espn_event_id: 'golf_401850982' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "golf" has no reconstructor here' } },
  { name: 'W32 an empty sport is refused by name',
    game: row({ sport: '', espn_event_id: '4004' }), summary: summary([goal('H', 10), goal('A', 50)]),
    expect: { posted: 0, requestedCount: 0, scorerCalls: 0, mlbCalls: 0, errors: [UNKNOWN_SPORT], errorText: 'sport "" has no reconstructor here' } },
];


const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
};

const safeParse = (t) => { try { return JSON.parse(t); } catch { return null; } };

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

  // The client's write path, row by row: did it POST /archive/drama, what did it read, and did it call the scorer.
  for (const c of WRITE_CASES) {
    let got;
    try {
      got = await lib.measureWrite(clientSrc, c.summary, c.game, { status: c.status, nowIso: c.nowIso || NOW });
    } catch (e) {
      check(c.name, false, `threw: ${e.message}`);
      continue;
    }
    const e = c.expect;
    const arc = got.post ? safeParse(got.post.body.drama_arc) : null;
    const reasons = [];
    if (got.posted !== e.posted) reasons.push(`posted ${got.posted}, want ${e.posted}`);
    if (e.requestedCount !== undefined && got.requested.length !== e.requestedCount) reasons.push(`read ${got.requested.length} URL(s), want ${e.requestedCount}`);
    if (e.scorerCalls !== undefined && got.scorerCalls !== e.scorerCalls) reasons.push(`scorer called ${got.scorerCalls} time(s), want ${e.scorerCalls}`);
    if (e.mlbCalls !== undefined && got.mlbCalls !== e.mlbCalls) reasons.push(`MLB reader called ${got.mlbCalls} time(s), want ${e.mlbCalls}`);
    if (e.sourceId !== undefined && got.post?.body.source_id !== e.sourceId) reasons.push(`source_id ${JSON.stringify(got.post?.body.source_id)}, want ${JSON.stringify(e.sourceId)}`);
    if (e.peak !== undefined && got.post?.body.drama_peak !== e.peak) reasons.push(`drama_peak ${JSON.stringify(got.post?.body.drama_peak)}, want ${e.peak}`);
    if (e.arcSport !== undefined && arc?.sport !== e.arcSport) reasons.push(`arc sport ${JSON.stringify(arc?.sport)}, want ${JSON.stringify(e.arcSport)}`);
    // Errors: none unless the fixture names them. A fixture that names them (the sport allow-list) must see exactly those, in order,
    // and the first one's text when `errorText` is given.
    const wantErrors = e.errors || [];
    const gotErrors = got.errors.map((x) => x.fn);
    if (JSON.stringify(gotErrors) !== JSON.stringify(wantErrors)) reasons.push(`the client reported ${JSON.stringify(gotErrors)}, want ${JSON.stringify(wantErrors)}${got.errors.length ? ` (first: ${JSON.stringify(got.errors[0])})` : ''}`);
    else if (e.errorText !== undefined && got.errors[0].message !== e.errorText) reasons.push(`the error says ${JSON.stringify(got.errors[0].message)}, want ${JSON.stringify(e.errorText)}`);
    if (got.post && !/\/archive\/drama$/.test(got.post.url)) reasons.push(`POST went to ${got.post.url}`);
    check(c.name, reasons.length === 0, reasons.join('; '));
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
    { ok: true, sport: 'MLS', agreement: 'agree', wouldWrite: true, refused: false, scoringPlayWithoutWallclock: 0, penaltyScored: 1, penaltyScoredUnflagged: 0 },
    { ok: true, sport: 'MLS', agreement: 'short', wouldWrite: false, refused: true, scoringPlayWithoutWallclock: 1, penaltyScored: 1, penaltyScoredUnflagged: 1 },
    { ok: true, sport: 'EPL', agreement: 'no_states', wouldWrite: false, refused: false, scoringPlayWithoutWallclock: 0, penaltyScored: 0, penaltyScoredUnflagged: 0 },
    { ok: false, sport: 'EPL' },
  ];
  const s = lib.summarize(sample);
  check('summarize: rows, read, readFailed', s.rows === 4 && s.read === 3 && s.readFailed === 1, JSON.stringify(s));
  check('summarize: byClass and bySport', s.byClass.agree === 1 && s.byClass.short === 1 && s.byClass.no_states === 1 && s.bySport.MLS?.short === 1 && s.bySport.EPL?.no_states === 1, JSON.stringify(s));
  check('summarize: a no_states row is not a write, a refused row is not a write, and only a write that differs counts as a disagreement',
    s.wouldWrite === 1 && s.wouldWriteDisagree === 0 && s.refused === 1 && s.unguardedDisagree === 1 && s.disagreeWithDroppedScoringPlay === 1, JSON.stringify(s));
  check('summarize: penalty games and unflagged penalties are counted from the rows that were read',
    s.penaltyGames === 2 && s.penaltyScoredUnflagged === 1, JSON.stringify(s));
  const unguardedSample = lib.summarize([{ ok: true, sport: 'MLS', agreement: 'short', wouldWrite: true, refused: false, scoringPlayWithoutWallclock: 0, penaltyScored: 0, penaltyScoredUnflagged: 0 }]);
  check('summarize: a client with no tally guard (a differing final that is still written) shows as wouldWriteDisagree',
    unguardedSample.wouldWriteDisagree === 1 && unguardedSample.refused === 0, JSON.stringify(unguardedSample));

  // The span of a game's key events (hours between the first and last wallclock the client keeps), against N.
  // CC-CMD 2026-12-11 "Rulings of 2026-12-17", 2b item 2. The rows are made from minutes, so the hours are exact.
  check('spanHours: 2.5 hours between two wallclocks; null for a missing end, a non-date and an empty string',
    lib.spanHours('2026-06-15T18:00:00Z', '2026-06-15T20:30:00Z') === 2.5 && lib.spanHours(null, '2026-06-15T20:30:00Z') === null
    && lib.spanHours('2026-06-15T18:00:00Z', undefined) === null && lib.spanHours('garbage', '2026-06-15T20:30:00Z') === null
    && lib.spanHours('', '2026-06-15T20:30:00Z') === null, '');
  check('N is 6 hours and the tolerance is 25 per 10,000 (0.25%), as the CC-CMD declared them before any span was printed',
    lib.SPAN_N_HOURS === 6 && lib.SPAN_TOLERANCE_PER_10000 === 25, `${lib.SPAN_N_HOURS} ${lib.SPAN_TOLERANCE_PER_10000}`);
  const spanRow = (id, mins, extra = {}) => ({ ok: true, id, sport: 'EPL', date: '2026-06-15', event: id, keyEvents: 10, states: 30, wallclockFirst: at(0), wallclockLast: at(mins), ...extra });
  const spanSample = [
    spanRow('s1', 60), spanRow('s2', 120), spanRow('s3', 120), spanRow('s4', 180), spanRow('s5', 359), spanRow('s6', 360), spanRow('s7', 361), spanRow('s8', 1320),
    { ok: true, id: 'nowc', sport: 'EPL', date: '2026-06-15', event: 'nowc', keyEvents: 0, states: 0, wallclockFirst: null, wallclockLast: null },
    { ok: false, id: 'failed', sport: 'EPL', date: '2026-06-15', event: 'failed', wallclockFirst: at(0), wallclockLast: at(600000) },
  ];
  const sp = lib.spanSummary(spanSample);
  check('spanSummary: measured counts the games that were read (9; the failed read is not one), withSpan those with a wallclock (8)',
    sp.measured === 9 && sp.withSpan === 8 && sp.noWallclock === 1, JSON.stringify({ measured: sp.measured, withSpan: sp.withSpan, noWallclock: sp.noWallclock }));
  check('spanSummary: over N is MORE than 6 hours (361 and 1,320 minutes; exactly 360 is not over), longest first, named by id',
    JSON.stringify(sp.over.map((x) => x.id)) === '["s8","s7"]' && sp.over[0].hours === 22 && sp.over[0].sport === 'EPL' && sp.over[0].event === 's8', JSON.stringify(sp.over.map((x) => [x.id, x.hours])));
  check('spanSummary: 2 over of 9 measured is more than the 0 allowed (floor(25 x 9 / 10,000)), so N does not stand',
    sp.allowed === 0 && sp.stands === false && sp.N === 6, JSON.stringify({ allowed: sp.allowed, stands: sp.stands, N: sp.N }));
  const tenSpans = lib.spanSummary(Array.from({ length: 10 }, (_, i) => spanRow(`q${i}`, (i + 1) * 60)));
  const qs = tenSpans.quantiles;
  check('spanSummary: the quantiles are nearest-rank (of 1 to 10 hours: p50 5, p90 9, p99 10, p99.9 10, max 10)',
    qs.p50 === 5 && qs.p90 === 9 && qs.p99 === 10 && qs.p999 === 10 && qs.max === 10, JSON.stringify(qs));
  const bigSample = (overCount) => [
    ...Array.from({ length: 2325 - overCount }, (_, i) => spanRow(`b${i}`, 120)),
    ...Array.from({ length: overCount }, (_, i) => spanRow(`o${i}`, 600)),
  ];
  const five = lib.spanSummary(bigSample(5));
  const six = lib.spanSummary(bigSample(6));
  check('spanSummary: of 2,325 measured, 5 over N stands (floor(25 x 2325 / 10,000) = 5 are allowed) and 6 does not',
    five.measured === 2325 && five.allowed === 5 && five.over.length === 5 && five.stands === true && six.allowed === 5 && six.over.length === 6 && six.stands === false,
    JSON.stringify({ five: [five.allowed, five.over.length, five.stands], six: [six.allowed, six.over.length, six.stands] }));
  const emptySpans = lib.spanSummary([]);
  check('spanSummary: no rows measure nothing (no quantile, nothing over, nothing allowed) and N stands trivially',
    emptySpans.measured === 0 && emptySpans.quantiles.p50 === null && emptySpans.quantiles.max === null && emptySpans.over.length === 0 && emptySpans.allowed === 0 && emptySpans.stands === true, JSON.stringify(emptySpans));

  // The span cap, judged row by row (spanCapOracle). A row is REFUSED when the reader built states on its own and none with the stored final;
  // it must be refused exactly when its tally differs or, with the cap expected, its wallclocks span more than N hours.
  const oRow = (id, over = {}) => ({ ok: true, id, sport: 'EPL', date: '2026-06-15', event: id, agreement: 'agree', states: 30, refused: false, wallclockFirst: at(0), wallclockLast: at(100), ...over });
  const oracleRows = [
    oRow('inside'),                                                                    // agrees, 100 minutes, not refused
    oRow('over', { wallclockLast: at(361), refused: true }),                           // agrees, one minute past N, refused for span
    oRow('edge', { wallclockLast: at(360) }),                                          // agrees, exactly N, not refused
    oRow('tally', { agreement: 'short', refused: true }),                              // the tally differs, refused by the tally
    oRow('tally-and-over', { agreement: 'short', wallclockLast: at(1320), refused: true }), // both, refused (it is the tally's, not the cap's)
    oRow('built-nothing', { agreement: 'no_states', states: 0 }),                      // the reader built nothing: nothing to refuse
    { ok: false, id: 'unread', sport: 'EPL' },                                         // a read that failed says nothing about the client
  ];
  const withCap = lib.spanCapOracle(oracleRows, true);
  check('spanCapOracle (cap expected): judges the 6 rows that were read of the 7 given, finds 0 differing, counts 1 refused for span and 1 over N with the tally agreeing',
    withCap.judged === true && withCap.checked === 6 && withCap.of === 7 && withCap.differ.length === 0 && withCap.refusedForSpan === 1 && withCap.overNTallyAgrees === 1, JSON.stringify(withCap));
  const withoutCap = lib.spanCapOracle(oracleRows, false);
  check('spanCapOracle (cap not expected): the row refused for span is the one that differs, with the rule that it should not have been refused',
    withoutCap.judged === true && withoutCap.differ.length === 1 && withoutCap.differ[0].id === 'over' && withoutCap.differ[0].refused === true && withoutCap.differ[0].want === false, JSON.stringify(withoutCap.differ));
  const notRefused = lib.spanCapOracle(oracleRows.map((r) => (r.id === 'over' ? { ...r, refused: false } : r)), true);
  check('spanCapOracle (cap expected): a game over N that the client did not refuse differs, with the rule that it should have been',
    notRefused.differ.length === 1 && notRefused.differ[0].id === 'over' && notRefused.differ[0].refused === false && notRefused.differ[0].want === true && notRefused.differ[0].hours === 361 / 60, JSON.stringify(notRefused.differ));
  const unset = lib.spanCapOracle(oracleRows, null);
  check('spanCapOracle: with no expectation (null, undefined or a string) nothing is judged, and it says so with the rows it was given',
    unset.judged === false && unset.checked === 0 && unset.of === 7 && lib.spanCapOracle(oracleRows, undefined).judged === false && lib.spanCapOracle(oracleRows, 'yes').judged === false, JSON.stringify(unset));
  return results.map((r) => ({ ...r }));
}

// ---- breaks ----

/** A break of the library: [name, anchor, replacement, why]. Applied to the library text, imported from a temp copy. */
const LIB_BREAKS = [
  ['B1 the final is read from the first state', 'const last = states[states.length - 1];', 'const last = states[0];', 'a game that ends 2-1 reads 0-0'],
  ['B2 home and away swapped in the comparison', 'if (final.home === stored.home && final.away === stored.away) agreement', 'if (final.home === stored.away && final.away === stored.home) agreement', 'an asymmetric game disagrees with itself'],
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
  ['B14 a refused row is never reported as refused', 'refused: states.length > 0 && guardedStates.length === 0,', 'refused: false,', 'the guard cannot be seen refusing anything'],
  ['B15 whether the client writes is read from the unguarded states', 'wouldWrite: guardedStates.length > 0,', 'wouldWrite: states.length > 0,', 'a refused row is counted as a write'],
  ['B16 the second read passes no stored final', 'second.reader(eventId, undefined, { home: stored.home, away: stored.away })', 'second.reader(eventId)', 'the guard is never exercised by the measurement'],
  ['B17 the writer reads the real clock, not the fixed one', 'static now() { return fixed; }', 'static now() { return Date.now(); }', 'the window is measured from the day the check runs'],
  ['B18 a POST is not recorded', 'posts.push({ url, body: JSON.parse(init.body) });', 'void init;', 'a written row shows no POST'],
  ['B19 a GET is recorded twice', "    if (init && init.method === 'POST') {\n      posts.push", "    requested.push(url);\n    if (init && init.method === 'POST') {\n      posts.push", 'a read is counted as two'],
  ['B20 the unflagged-penalty count is dropped', 'penaltyScoredUnflagged: penalties.filter((e) => e.scoringPlay !== true).length,', 'penaltyScoredUnflagged: 0,', 'a penalty ESPN does not flag is invisible'],
  ['B21 the refused count of the summary is dropped', 'refused: read.filter((r) => r.refused).length,', 'refused: 0,', 'the summary never reports a refusal'],
  ['B22 the unflagged-penalty total of the summary is dropped', 'penaltyScoredUnflagged: read.reduce((n, r) => n + (r.penaltyScoredUnflagged || 0), 0),', 'penaltyScoredUnflagged: 0,', 'the summary never reports an unflagged penalty'],
  ['B23 a game of exactly N hours is over N', '.filter((x) => x.hours > nHours)', '.filter((x) => x.hours >= nHours)', 'a 6 hour game is counted among the games over 6 hours'],
  ['B24 the allowed count rounds up', 'const allowed = Math.floor((read.length * tolerancePer10000) / 10000);', 'const allowed = Math.ceil((read.length * tolerancePer10000) / 10000);', 'one game too many is allowed over N'],
  ['B25 a failed read is measured', 'const read = results.filter((r) => r.ok);\n  const spans = read', 'const read = results;\n  const spans = read', 'a game that was never read counts in the denominator and in the spans'],
  ['B26 every quantile is one rank too high', 'Math.ceil((per10000 * sorted.length) / 10000) - 1)]', 'Math.ceil((per10000 * sorted.length) / 10000))]', 'the median is reported as the next value up'],
  ['B27 games with no wallclock are not counted', 'noWallclock: read.length - spans.length,', 'noWallclock: 0,', 'a game that carries no span disappears from the denominator'],
  ['B28 the games over N are listed shortest first', '.sort((a, b) => b.hours - a.hours);', '.sort((a, b) => a.hours - b.hours);', 'the list starts with the mildest case, not the 60-day one'],
  ['B29 the span is in minutes, not hours', 'return (b - a) / 3600000;', 'return (b - a) / 60000;', 'every game is 60 times longer than it is'],
  ['B30 N stands only when strictly fewer than the allowed count are over', 'stands: over.length <= allowed,', 'stands: over.length < allowed,', 'the boundary count (5 of 2,325) is read as a failure'],
  ['B31 the tolerance is 2.5%', 'export const SPAN_TOLERANCE_PER_10000 = 25;', 'export const SPAN_TOLERANCE_PER_10000 = 250;', 'ten times as many games may be over N'],
  ['B32 N is 8 hours', 'export const SPAN_N_HOURS = 6;', 'export const SPAN_N_HOURS = 8;', 'the declared N is not the one tested'],
  ['B33 a game with no span is kept among the spans', '.filter((x) => x.hours !== null);', ';', 'a game that carries no wallclock is counted as having a span'],
  ['B34 an unparseable wallclock is a span', 'if (!Number.isFinite(a) || !Number.isFinite(b)) return null;', '', 'a non-date gives NaN, not "no span"'],
  ['B35 the cap is ignored when it is expected', '(expectCap && over(r))', '(false && over(r))', 'a game over N that the client refused is said to differ'],
  ['B36 a span of exactly N is over N', 'return h !== null && h > nHours; };', 'return h !== null && h >= nHours; };', 'a 6 hour game is expected to be refused'],
  ['B37 a read that failed is judged', 'const judgedRows = results.filter((r) => r.ok);', 'const judgedRows = results;', 'the denominator counts games that were never read'],
  ['B38 a game that built nothing is expected to be refused', 'const want = (r) => (r.states ?? 0) > 0 && (', 'const want = (r) => (', 'a reader that found no states is expected to refuse'],
  ['B39 a tally that differs is expected to be written', "(r.agreement !== 'agree' || (expectCap", '(false || (expectCap', 'the tally guard\'s refusals are said to differ'],
  ['B40 no expectation is judged as "no cap"', 'if (expectCap !== true && expectCap !== false) {', 'if (false) {', 'a probe that was not told what to expect reports a verdict'],
  ['B41 the games refused for span include the tally\'s', ".filter((r) => r.refused && r.agreement === 'agree').length", '.filter((r) => r.refused).length', 'a tally refusal is counted as the cap\'s'],
  ['B42 the games over N include those the tally refuses', ".filter((r) => r.agreement === 'agree' && (r.states ?? 0) > 0 && over(r)).length", '.filter((r) => over(r)).length', 'the cap\'s expected count includes games it never had to refuse'],
];

/** A break of the CLIENT'S text, applied to the real field.js text: proves the library measures the client's reader. */
const CLIENT_BREAKS = [
  ['C1 the client no longer drops an event with no wallclock', '.filter(e => e.wallclock)\n      .map(e => {\n        if (e.scoringPlay)', '.map(e => {\n        if (e.scoringPlay)', 'a goal without a wallclock is counted'],
  ['C2 the client attributes a home goal to the away side', 'if (String(e.team?.id) === String(homeTeamId)) homeScore++; else awayScore++;', 'if (String(e.team?.id) === String(homeTeamId)) awayScore++; else homeScore++;', 'home and away are swapped'],
  ['C3 the client reads another league slug', "const slug = league || 'fifa.world';", "const slug = league || 'eng.1';", 'the client asks for a different URL'],
  ['C5 the client no longer refuses a non-OK answer', 'AbortSignal.timeout(15000) });\n    if (!r.ok) return [];\n    const data = await r.json();\n    const competitors', 'AbortSignal.timeout(15000) });\n    const data = await r.json();\n    const competitors', 'a 404 body is read as if it were a summary'],
  ['C4 the client no longer needs a home team id', 'if (!homeTeamId) return [];', '', 'every goal of a game with no home id goes to the away side'],
  ['C6 the tally comparison is gone', 'if (!last || last.homeScore !== storedFinal.home || last.awayScore !== storedFinal.away) return [];', 'if (!last) return [];', 'a rebuilt final that differs from the stored one is written'],
  ['C7 the away side is no longer compared', 'last.homeScore !== storedFinal.home || last.awayScore !== storedFinal.away', 'last.homeScore !== storedFinal.home', 'a game whose away tally differs is written'],
  ['C8 the home side is no longer compared', 'last.homeScore !== storedFinal.home || last.awayScore !== storedFinal.away', 'last.awayScore !== storedFinal.away', 'a game whose home tally differs is written'],
  ['C9 the stored final is compared by sum, not by side', 'last.homeScore !== storedFinal.home || last.awayScore !== storedFinal.away', 'last.homeScore + last.awayScore !== storedFinal.home + storedFinal.away', 'a game with the same total on the other split is written'],
  ['C10 the call no longer hands the reader the stored final', 'undefined, { home: g.home_score, away: g.away_score })', 'undefined)', 'the guard is never given a final to compare with'],
  ['C11 the window is 8 days', 'const SOCCER_BACKFILL_DAYS = 7;', 'const SOCCER_BACKFILL_DAYS = 8;', 'a game 8 days back is still read'],
  ['C12 the window edge is excluded', 'g.date < soccerBackfillCutoff()', 'g.date <= soccerBackfillCutoff()', 'a game exactly 7 days back is no longer read'],
  ['C13 the window comparison is inverted', 'g.date < soccerBackfillCutoff()', 'g.date > soccerBackfillCutoff()', 'recent games are skipped and old ones are read'],
  ['C14 the window applies to MLB too', 'if (!isMLB && g.date < soccerBackfillCutoff()) return;', 'if (g.date < soccerBackfillCutoff()) return;', 'an MLB row more than 7 days old is no longer written'],
  ['C15 the window is gone', "  if (!isMLB && g.date < soccerBackfillCutoff()) return; // outside the 7-day window: not read, nothing written\n", '', 'a game of any age is read'],
  ['C16 the cutoff counts forward from now', 'Date.now() - SOCCER_BACKFILL_DAYS * 86400000', 'Date.now() + SOCCER_BACKFILL_DAYS * 86400000', 'every game is outside the window'],
  ['C17 the cutoff is a timestamp, not a day', 'SOCCER_BACKFILL_DAYS * 86400000).toISOString().slice(0, 10);', 'SOCCER_BACKFILL_DAYS * 86400000).toISOString();', 'a game dated on the cutoff day compares below the cutoff'],
  ['C18 the span cap is gone', 'if (kept.length && Math.max(...kept) - Math.min(...kept) > SOCCER_MAX_SPAN_MS) return [];', '', 'a series built from key events weeks apart is written'],
  ['C19 a span of exactly N is refused', 'Math.min(...kept) > SOCCER_MAX_SPAN_MS) return [];', 'Math.min(...kept) >= SOCCER_MAX_SPAN_MS) return [];', 'a game of exactly 6 hours is no longer written'],
  ['C20 a wallclock that is not a date can switch the cap off', 'const kept = eventStates.map(s => s.t).filter(Number.isFinite);', 'const kept = eventStates.map(s => s.t);', 'one NaN makes the span NaN and the comparison false'],
  ['C21 N is 60 hours', 'const SOCCER_MAX_SPAN_MS = 6 * 3600 * 1000;', 'const SOCCER_MAX_SPAN_MS = 60 * 3600 * 1000;', 'a 22 hour span is written'],
  ['C22 N is 1 hour', 'const SOCCER_MAX_SPAN_MS = 6 * 3600 * 1000;', 'const SOCCER_MAX_SPAN_MS = 1 * 3600 * 1000;', 'a game of extra time and a shootout is refused'],
  ['C23 the span is the last event listed minus the first, not the latest minus the earliest', 'Math.max(...kept) - Math.min(...kept)', 'kept[kept.length - 1] - kept[0]', 'events listed latest first give a negative span'],
  ['C24 a span over N is detected and the states are returned anyway', 'Math.min(...kept) > SOCCER_MAX_SPAN_MS) return [];', 'Math.min(...kept) > SOCCER_MAX_SPAN_MS) return eventStates;', 'the cap is a warning, not a refusal'],
  ['C25 the cap needs three kept events', 'if (kept.length && Math.max', 'if (kept.length > 2 && Math.max', 'a game of two events 22 hours apart is written'],
  // The sport allow-list. A fifth element DECLARES the red set: the fixtures that must turn red under this break, and no others (written before
  // the break was first run, from reading the guard and the fixtures; a break whose red set differs is not caught, it is wrong or the fixtures are).
  // 'every write fixture' is every W fixture: the guard is the first statement of the writer, so all of them reach it.
  ['C26 the guard is gone', "  if (!DRAMA_BACKFILL_SPORTS.includes(g.sport)) {\n    captureFieldError('archive:drama-backfill-unknown-sport', new Error(`sport ${JSON.stringify(g.sport)} has no reconstructor here`), false);\n    return;\n  }\n", '',
    'a row of any sport is read through the soccer path and no error is recorded', ['W19', 'W26', 'W27', 'W28', 'W29', 'W30', 'W31', 'W32']],
  ['C27 the guard is inverted', 'if (!DRAMA_BACKFILL_SPORTS.includes(g.sport)) {', 'if (DRAMA_BACKFILL_SPORTS.includes(g.sport)) {',
    'every allowed sport is refused and every other sport is read', 'every write fixture'],
  ['C28 the labels are compared case-folded', '!DRAMA_BACKFILL_SPORTS.includes(g.sport)', '!DRAMA_BACKFILL_SPORTS.map((s) => s.toLowerCase()).includes(String(g.sport).toLowerCase())',
    'epl passes as EPL', ['W27']],
  ['C29 the guard records the error and carries on', "has no reconstructor here`), false);\n    return;\n  }\n", "has no reconstructor here`), false);\n  }\n",
    'a refused row is read and written anyway', ['W26', 'W27', 'W28', 'W29', 'W30', 'W31', 'W32']],
  ['C30 the guard refuses without recording the error', "    captureFieldError('archive:drama-backfill-unknown-sport', new Error(`sport ${JSON.stringify(g.sport)} has no reconstructor here`), false);\n", '',
    'a row is refused and nothing says why', ['W19', 'W26', 'W27', 'W28', 'W29', 'W30', 'W31', 'W32']],
  ['C31 EFL Cup is missing from the list', "  'EFL League Two',\n  'EFL Cup',\n", "  'EFL League Two',\n",
    'every EFL Cup row is refused', ['W25.14']],
  ['C32 NBA is on the list', "const DRAMA_BACKFILL_SPORTS = [\n  'MLB',\n", "const DRAMA_BACKFILL_SPORTS = [\n  'MLB',\n  'NBA',\n",
    'an NBA row is sent to the soccer summary path', ['W29']],
  ['C33 MLB is missing from the list', "const DRAMA_BACKFILL_SPORTS = [\n  'MLB',\n", 'const DRAMA_BACKFILL_SPORTS = [\n',
    'every MLB row is refused', ['W18', 'W25.01']],
  ['C34 the guard runs after the window',
    "  if (!DRAMA_BACKFILL_SPORTS.includes(g.sport)) {\n    captureFieldError('archive:drama-backfill-unknown-sport', new Error(`sport ${JSON.stringify(g.sport)} has no reconstructor here`), false);\n    return;\n  }\n  const sp = (g.sport || '').toLowerCase();\n  const isMLB = sp.includes('mlb') || sp.includes('baseball');\n  if (!isMLB && g.date < soccerBackfillCutoff()) return; // outside the 7-day window: not read, nothing written\n",
    "  const sp = (g.sport || '').toLowerCase();\n  const isMLB = sp.includes('mlb') || sp.includes('baseball');\n  if (!isMLB && g.date < soccerBackfillCutoff()) return; // outside the 7-day window: not read, nothing written\n  if (!DRAMA_BACKFILL_SPORTS.includes(g.sport)) {\n    captureFieldError('archive:drama-backfill-unknown-sport', new Error(`sport ${JSON.stringify(g.sport)} has no reconstructor here`), false);\n    return;\n  }\n",
    'a stale row of an unknown sport is dropped by the window, in silence', ['W19']],
];

const idOf = (name) => name.split(' ')[0];
/** The fixtures that turned red under a break, against the set the break declared. '' when they are the same. */
function redSetProblem(declared, red, all) {
  const want = declared === 'every write fixture' ? all.map((r) => idOf(r.name)).filter((id) => /^W\d/.test(id)) : declared;
  const got = red.map((r) => idOf(r.name));
  const missing = want.filter((id) => !got.includes(id));
  const extra = got.filter((id) => !want.includes(id));
  return missing.length || extra.length ? `missing ${JSON.stringify(missing)}, extra ${JSON.stringify(extra)}` : '';
}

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
      // A break that declares its red set is caught only when exactly those fixtures turned red.
      const problem = brk[4] ? redSetProblem(brk[4], red, rs) : '';
      const ok = red.length > 0 && !problem;
      console.log(`${ok ? 'CAUGHT    ' : 'NOT CAUGHT'} ${brk[0]}\n           (${brk[3]})${red.length ? `\n           <- FAIL ${red[0].name}` : ''}${brk[4] ? `\n           declared red set ${problem ? `DIFFERS: ${problem}` : `held (${red.length} fixture(s))`}` : ''}`);
      if (ok) caught++;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${caught} of ${total} breaks caught (${applied} applied)`);
  if (applied !== total || caught !== total) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
