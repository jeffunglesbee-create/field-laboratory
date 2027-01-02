#!/usr/bin/env node
// check-player-intel.mjs: the laboratory's half of the safeguard of the player plan's step 6 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md):
// "a test on saved matches runs on every change and fails when the laboratory and the relay give different answers."
//
// THE RELAY RUNS ONE FILE OF THIS REPOSITORY'S: the reading of its player tables (scripts/player-intel-input.mjs) and the compiled analyses
// (src/PlayerIntel.fs), built into test/player-intel.bundle.mjs by scripts/player-intel-bundle.mjs. The relay's copy is src/player-intel.bundle.js, the
// same bytes. So "the two give different answers" can only mean one of four things, and each has its check here:
//
//   1. THE TRACKED FILE IS NOT WHAT THE SOURCE SAYS NOW. The tracked file and the fresh build (this checkout's scripts/player-intel-input.mjs and
//      build/PlayerIntel.js) are run on the same inputs and must answer alike: every case below, the saved matches, and 40 made-up players with others to
//      compare with. Answers are compared, not bytes. COVERAGE: those inputs, not every input.
//   2. THE READING IS WRONG. The cases below try each rule of scripts/player-intel-input.mjs on made-up answers of the statements.
//   3. THE SAVED MATCHES GIVE ANOTHER ANSWER. test/player-intel-fixture.json goes into a real SQLite database, the statements run on it, and the answer
//      for each of the two players asked about must be the one in test/player-intel-expected.json, on both copies. The relay runs its route on the
//      same two files (its scripts/check-player-intel.mjs).
//   4. THE RELAY'S COPIES ARE NOT THESE. test/player-intel-pin.json holds the sha256 of the three files; `--relay-src` compares the relay's three
//      with it. A path filter on this repository cannot see the relay's copies move, so that runs daily (drift-sentinel.yml), like the other
//      comparisons with the relay.
//
// It reads build/, a copy: it says nothing about src/ until the F# has been compiled (`dotnet fable src/Laboratory.fsproj --outDir build`).
//
// THAT IT CAN FAIL. `--self-test` gives each comparison made here something wrong and requires the fault, and the mutation table
// (scripts/mutation-check.mjs, the `player-serve-` ids) breaks each rule of the reading and each comparison, and the check or its self-test must go red.
//
// Usage:  node scripts/check-player-intel.mjs                     checks 1 to 3, and that the three tracked files are the pinned ones. No network.
//         node scripts/check-player-intel.mjs --self-test         every comparison of checks 1 to 4 is given something wrong, and must say so
//         node scripts/check-player-intel.mjs --relay-src <dir>   check 4: the three files of a checkout of the relay against the pin
//         node scripts/check-player-intel.mjs --write             build the one file, make the saved matches, and rewrite the expected answers and the pin

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

import { SEED, chancePlayer, stream } from './player-intel-chance.mjs';
import { fixtureText, makeFixture } from './player-intel-fixture.mjs';
import * as source from './player-intel-input.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = {
  bundle: { lab: 'test/player-intel.bundle.mjs', relay: 'src/player-intel.bundle.js' },
  fixture: { lab: 'test/player-intel-fixture.json', relay: 'scripts/fixtures/player-intel-fixture.json' },
  expected: { lab: 'test/player-intel-expected.json', relay: 'scripts/fixtures/player-intel-expected.json' },
};
const PIN = 'test/player-intel-pin.json';
const NOW = '2027-01-02T03:00:00.000Z';
const MADE_UP = 40;

// Two made-up marks stand in for the relay's shot rules, as in scripts/check-player-measures.mjs: the rules themselves live in the relay's
// src/shot-figures.js and nowhere else. The relay's check fails when a mark of the saved shot list is not what its rules say.
const RULES = { countsAsShot: s => s?.counts === true, isOnTarget: s => s?.on === true };

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const lab = name => join(ROOT, FILES[name].lab);

// node:sqlite is loaded by the modes that use it (`here`), so that --relay-src runs on a Node that has none.
let DatabaseSync = null;

// The saved tables in a real SQLite database, and the three things `answer` is brought. `asked` lists the stored files it asked for.
const bringOf = fixture => {
  const db = new DatabaseSync(':memory:');
  for (const [name, table] of Object.entries(fixture.tables)) {
    db.exec(`CREATE TABLE ${name} (${table.columns.join(', ')})`);
    const insert = db.prepare(`INSERT INTO ${name} VALUES (${table.columns.map(() => '?').join(', ')})`);
    for (const row of table.rows) insert.run(...row);
  }
  const asked = [];
  return {
    asked,
    run: async reads => Object.fromEntries(reads.map(r => [r.name, db.prepare(r.sql).all(...r.params).map(row => ({ ...row }))])),
    shotList: async (competition, eventId) => {
      const key = `bsd/${competition}/${eventId}/stats.json`;
      asked.push(key);
      return fixture.files[key]?.shotmap;
    },
    rules: RULES,
    now: NOW,
  };
};

// --- made-up answers of the statements, for the cases -----------------------------------------------------------------------------------------------

const day = n => `2026-09-${String(n).padStart(2, '0')}T15:00:00+00:00`;
const row = (event_id, n, over = {}) => ({
  event_id, player_id: 1, competition: 'epl', season_id: 20, event_date: day(n), team_id: 10, side: 'home', minutes: 90, start: 1, position: 'M', shot: 1, on_target: 0, xg: 0.1, goal: 0,
  assist: 0, pass: 30, tackle: 2, interception: 1, duel_won: 3, duel_lost: 3, yellow: 0, red: 0, written_at: '2026-12-30T12:00:00.000Z', ...over,
});
const SEASONS = [
  { competition: 'epl', season_id: 20, last_event_date: day(30) },
  { competition: 'epl', season_id: 99, last_event_date: '2025-09-30T15:00:00+00:00' },
  { competition: 'laliga', season_id: 40, last_event_date: day(28) },
  { competition: 'ucl', season_id: 31, last_event_date: day(20) },
];
const first = (rows, cards = rows.map(r => ({ event_id: r.event_id, most: 0, unknown: 0 })), seasons = SEASONS) => ({ seasons, rows, cards });
// A small league: 10 beat 11, 11 drew with 12, 12 lost at home to 10, 11 beat 13. So 11 has 4 points from 3 matches and 12 has 1 from 2.
const MATCHES = [
  { event_id: 1, home_team_id: 10, away_team_id: 11 },
  { event_id: 2, home_team_id: 11, away_team_id: 12 },
  { event_id: 3, home_team_id: 12, away_team_id: 10 },
  { event_id: 4, home_team_id: 11, away_team_id: 13 },
];
const GAMES = [
  { event_id: 1, home: 'Ten', away: 'Eleven', home_score: 2, away_score: 0 },
  { event_id: 2, home: 'Eleven', away: 'Twelve', home_score: 1, away_score: 1 },
  { event_id: 3, home: 'Twelve', away: 'Ten', home_score: 0, away_score: 3 },
  { event_id: 4, home: 'Eleven', away: 'Thirteen', home_score: 1, away_score: 0 },
];
const ROW_KEYS = ['event_id', 'event_date', 'competition', 'written_at', 'minutes', 'start', 'position', 'shot', 'on_target', 'xg', 'goal', 'assist', 'pass', 'tackle', 'interception', 'duel_won',
  'duel_lost', 'yellow', 'red'];

/** Every rule of the reading, tried on one copy of it. Returns how many cases ran. */
async function cases(impl, analyse) {
  let ran = 0;
  const the = (what, body) => {
    try {
      body();
    } catch (error) {
      error.message = `${what}: ${error.message}`;
      throw error;
    }
    ran += 1;
  };

  // --- this season, the league, the last match -------------------------------------------------------------------------------------------------------
  the('this season is the one with the latest match, not the one with the greater id', () => {
    const c = impl.choose(first([row(2, 2), row(1, 1), row(7, 3, { season_id: 99, event_date: '2025-09-03T15:00:00+00:00' })]));
    assert.deepEqual([c.ok, c.rows.map(r => r.event_id), c.leftOut, c.seasons, c.league, c.leagueSeason], [true, [1, 2], { earlier_seasons: 1, season_not_settled: 0 }, { epl: 20 }, 'epl', 20]);
  });
  the('two seasons of a competition ending on the same day settle nothing, in whichever order they are read', () => {
    const tied = [{ competition: 'ucl', season_id: 32, last_event_date: day(20) }];
    for (const seasons of [[...SEASONS, ...tied], [...tied, ...SEASONS]]) {
      const c = impl.choose(first([row(1, 1), row(50, 9, { competition: 'ucl', season_id: 31 })], undefined, seasons));
      assert.deepEqual([c.rows.map(r => r.event_id), c.leftOut, c.seasons], [[1], { earlier_seasons: 0, season_not_settled: 1 }, { epl: 20 }]);
    }
    const later = [...SEASONS, ...tied, { competition: 'ucl', season_id: 33, last_event_date: day(25) }];
    const c = impl.choose(first([row(50, 9, { competition: 'ucl', season_id: 33 })], undefined, later));
    assert.deepEqual([c.rows.length, c.leftOut.season_not_settled, c.seasons], [1, 0, { ucl: 33 }]);
  });
  the('the league is the one of his latest league match, whatever he played after it', () => {
    const c = impl.choose(first([row(1, 1), row(60, 5, { competition: 'laliga', season_id: 40 }), row(50, 9, { competition: 'ucl', season_id: 31 })]));
    assert.deepEqual([c.league, c.leagueSeason, c.seasons], ['laliga', 40, { epl: 20, laliga: 40, ucl: 31 }]);
  });
  the('a league the caller names is used, and a name that is no league is refused', () => {
    const rows = [row(1, 1), row(60, 5, { competition: 'laliga', season_id: 40 })];
    assert.deepEqual([impl.choose(first(rows), { league: 'epl' }).league, impl.choose(first(rows), { league: 'epl' }).leagueSeason], ['epl', 20]);
    for (const league of ['ucl', 'eflcup', 'nonsense']) assert.deepEqual([impl.choose(first(rows), { league }).ok, impl.choose(first(rows), { league }).why], [false, `not a league: ${league}`]);
    assert.deepEqual([...impl.LEAGUES], ['epl', 'mls', 'eflchamp', 'laliga', 'seriea', 'bundesliga', 'ligue1']);
  });
  the('the last match is the latest one he came on in', () => {
    const c = impl.choose(first([row(4, 4, { minutes: null }), row(3, 3, { minutes: 0 }), row(2, 2, { minutes: 45, competition: 'ucl', season_id: 31 }), row(1, 1)]));
    assert.deepEqual(c.last, { event_id: 2, competition: 'ucl' });
    assert.equal(impl.choose(first([row(3, 3, { minutes: 0 }), row(4, 4, { minutes: null })])).last, null);
  });
  the('rows are put in order of day, then of match', () => {
    const c = impl.choose(first([row(9, 2), row(3, 2), row(5, 1)]));
    assert.deepEqual(c.rows.map(r => r.event_id), [5, 3, 9]);
  });
  the('the cards kept are those of his matches of this season', () => {
    const rows = [row(1, 1), row(7, 3, { season_id: 99, event_date: '2025-09-03T15:00:00+00:00' })];
    const c = impl.choose(first(rows, [{ event_id: 1, most: 1, unknown: 0 }, { event_id: 7, most: 1, unknown: 0 }]));
    assert.deepEqual(c.cards, [{ event_id: 1, most: 1, unknown: 0 }]);
  });
  the('with no league match there is no league, and nothing more is read', () => {
    const c = impl.choose(first([row(50, 9, { competition: 'ucl', season_id: 31 })]));
    assert.deepEqual([c.league, c.leagueSeason, impl.secondReads(c)], ['', null, []]);
    const made = impl.assemble(c, {}, { player: { id: 1, name: 'Made Up' }, shots: null, fetchedAt: NOW });
    assert.deepEqual([made.input.league, made.input.others, made.reads.league, made.reads.points], ['', [], null, { stated: false, why: 'no league season on file for this player', events: [] }]);
    assert.deepEqual(made.reads.shots, { event_id: null, listed: null, counted: null, his: null, why: 'no match the player came on in' });
  });
  the('the statements name the player, and the league with its season', () => {
    const reads = impl.firstReads(528);
    assert.deepEqual(reads.map(r => [r.name, r.params]), [['seasons', []], ['rows', [528]], ['cards', [528]]]);
    const c = impl.choose(first([row(1, 1)]));
    assert.deepEqual(impl.secondReads(c).map(r => [r.name, r.params]), [['league', ['epl', 20]], ['matches', ['epl', 20]], ['games', ['epl', 20]]]);
    assert.equal(impl.READS, 1);
  });

  // --- opponents' points -----------------------------------------------------------------------------------------------------------------------------
  the('a win is 3 points, a draw 1, a defeat 0, for the home side and the away side', () => {
    const t = impl.pointsTable(MATCHES, GAMES);
    assert.deepEqual([t.ok, t.matches, [...t.table].sort((a, b) => a[0] - b[0])], [true, 4, [[10, { played: 2, points: 6 }], [11, { played: 3, points: 4 }], [12, { played: 2, points: 1 }], [13, { played: 1, points: 0 }]]]);
  });
  the('one league match with no final score on file, and no points are stated', () => {
    const none = impl.pointsTable(MATCHES, GAMES.filter(g => g.event_id !== 2));
    assert.deepEqual([none.ok, none.why, none.events], [false, '1 league match of 4 without one final score on file', [2]]);
    for (const blank of [{ home_score: null }, { away_score: null }, { home_score: 1.5 }, { home: '' }, { away: null }]) {
      const t = impl.pointsTable(MATCHES, GAMES.map(g => (g.event_id === 3 ? { ...g, ...blank } : g)));
      assert.deepEqual([t.ok, t.events], [false, [3]], JSON.stringify(blank));
    }
    // The reason is asserted too: with no team id a club name meets two ids further down, and that is another refusal.
    for (const blank of [{ home_team_id: null }, { away_team_id: null }, { home_team_id: 10.5 }, { away_team_id: '11' }]) {
      const t = impl.pointsTable(MATCHES.map(m => (m.event_id === 1 ? { ...m, ...blank } : m)), GAMES);
      assert.deepEqual([t.ok, t.why, t.events], [false, '1 league match of 4 without one final score on file', [1]], JSON.stringify(blank));
    }
    const two = impl.pointsTable(MATCHES, GAMES.filter(g => g.event_id === 1));
    assert.equal(two.why, '3 league matches of 4 without one final score on file');
  });
  the('a second copy of a match that agrees changes nothing, and one that disagrees leaves the match without one score', () => {
    const same = impl.pointsTable(MATCHES, [...GAMES, { event_id: 1, home: 'Ten FC', away: 'Eleven', home_score: 2, away_score: 0 }, { event_id: 2, home: 'Eleven', away: 'Twelve', home_score: null, away_score: null }]);
    assert.deepEqual([same.ok, same.table.get(10), same.table.get(11)], [true, { played: 2, points: 6 }, { played: 3, points: 4 }]);
    for (const other of [{ home_score: 0 }, { away_score: 2 }]) assert.deepEqual(impl.pointsTable(MATCHES, [...GAMES, { ...GAMES[0], ...other }]).events, [1]);
  });
  the('a match read the wrong way round is seen, and no points are stated', () => {
    const t = impl.pointsTable(MATCHES, GAMES.map(g => (g.event_id === 3 ? { ...g, home: 'Ten', away: 'Twelve' } : g)));
    assert.deepEqual([t.ok, t.why], [false, '2 club names meet two provider team ids']);
    const second = impl.pointsTable(MATCHES, [...GAMES, { event_id: 4, home: 'Thirteen', away: 'Eleven FC', home_score: 1, away_score: 0 }]);
    assert.deepEqual([second.ok, second.why], [false, '1 club name meets two provider team ids']);
  });

  // --- the input -------------------------------------------------------------------------------------------------------------------------------------
  const mine = [row(1, 1), row(3, 3, { side: 'away' }), row(50, 9, { competition: 'ucl', season_id: 31 })];
  const cards = [{ event_id: 1, most: 0, unknown: 0 }, { event_id: 3, most: 1, unknown: 4 }, { event_id: 50, most: null, unknown: 2 }];
  const league = [...mine.slice(0, 2), row(3, 3, { player_id: 5 }), row(1, 1, { player_id: 5, pass: 77 }), row(2, 2, { player_id: 3 }), row(9, 1, { player_id: 5 })];
  const made = (rows = mine, second = { league, matches: MATCHES, games: GAMES }, shots = null) => impl.assemble(impl.choose(first(rows, cards)), second, { player: { id: 1, name: 'Made Up' }, shots, fetchedAt: NOW });
  the("an opponent's strength is its points a match to three places, for the side he did not play for, in league matches only", () => {
    const { input } = made();
    assert.deepEqual(input.rows.map(r => [r.event_id, r.opponent_points]), [[1, 1.333], [3, 0.5], [50, undefined]]);
    assert.deepEqual(input.rows.map(r => Object.keys(r)), [[...ROW_KEYS, 'opponent_points', 'sending_off'], [...ROW_KEYS, 'opponent_points', 'sending_off'], ROW_KEYS]);
  });
  the('a row with no side, or of a match the status table does not have, carries no points', () => {
    assert.deepEqual(made([row(1, 1, { side: null }), row(3, 3, { side: 'away' })]).input.rows.map(r => r.opponent_points), [undefined, 0.5]);
    assert.deepEqual(made([row(1, 1), row(8, 3)]).input.rows.map(r => r.opponent_points), [1.333, undefined]);
    // A cup match is not a league match, even one whose id a league match has.
    assert.deepEqual(made([row(1, 1, { competition: 'ucl', season_id: 31 }), row(3, 3, { side: 'away' })]).input.rows.map(r => r.opponent_points), [undefined, 0.5]);
  });
  the('with no points stated no row carries any, and the count says why', () => {
    const { input, reads } = made(mine, { league, matches: MATCHES, games: GAMES.filter(g => g.event_id !== 4) });
    assert.deepEqual([input.rows.some(r => 'opponent_points' in r), reads.points], [false, { stated: false, why: '1 league match of 4 without one final score on file', events: [4] }]);
  });
  the('a sending-off is yes with any red card, no with none and none unknown, and unsaid otherwise', () => {
    assert.deepEqual(made().input.rows.map(r => r.sending_off), [false, true, undefined]);
    const c = impl.choose(first([row(1, 1)], []));
    assert.equal('sending_off' in impl.assemble(c, { league: [], matches: [], games: [] }, { player: { id: 1, name: 'Made Up' }, shots: null, fetchedAt: NOW }).input.rows[0], false);
  });
  the('the others are everyone else in the league rows, by player, each in order of day', () => {
    const { input } = made();
    assert.deepEqual(input.others.map(o => [o.player_id, o.rows.map(r => [r.event_id, r.pass])]), [[3, [[2, 30]]], [5, [[1, 77], [9, 30], [3, 30]]]]);
    assert.deepEqual(input.others.flatMap(o => o.rows.map(r => Object.keys(r).join())), Array(4).fill(ROW_KEYS.join()));
  });
  the('the input is in the shape the analyses decode, with the source of what the rows do not carry', () => {
    const shots = { shots: [{ event_id: 3, minute: 10, on_target: false, goal: false }], read: { event_id: 3, listed: 1, counted: 1, his: 1, why: null } };
    const { input, reads } = made(mine, undefined, shots);
    assert.deepEqual(Object.keys(input), ['player', 'league', 'rows', 'others', 'shots', 'context']);
    assert.deepEqual([input.player, input.league, input.shots], [{ id: 1, name: 'Made Up' }, 'epl', shots.shots]);
    assert.deepEqual(input.context, {
      provider: 'field_archive',
      from: "D1 field-archive: opponents' points from regular_season_games scores joined to bsd_player_match_status by event id; sendings-off from bsd_player_match red cards by event",
      field: 'home_score, away_score, red',
      fetched_at: NOW,
    });
    assert.deepEqual(reads, {
      version: 1, seasons: { epl: 20, ucl: 31 }, league: 'epl', league_season: 20, rows: 3, left_out: { earlier_seasons: 0, season_not_settled: 0 }, others: { players: 2, rows: 4 },
      points: { stated: true, matches: 4, rows: 2 }, sendings_off: { known: 2, not_known: 1 }, shots: shots.read, written_to: '2026-12-30T12:00:00.000Z',
    });
    const late = impl.assemble(impl.choose(first(mine, cards)), { league: [row(2, 2, { player_id: 3, written_at: '2026-12-31T08:00:00.000Z' })], matches: MATCHES, games: GAMES }, { player: { id: 1, name: 'Made Up' }, shots: null, fetchedAt: NOW });
    assert.equal(late.reads.written_to, '2026-12-31T08:00:00.000Z');
  });

  // --- the shots of one match ------------------------------------------------------------------------------------------------------------------------
  const LIST = [
    { player_id: 1, min: 10, type: 'miss', xg: 0.1, counts: true, on: false },
    { player_id: 1, min: 45, added: 3, type: 'Goal', xg: 0.4, counts: true, on: true },
    { player_id: 1, min: 50, type: 'goal', counts: false, on: true },
    { player_id: 2, min: 55, type: 'save', xg: 0.2, counts: true, on: true },
    { player_id: 1, min: 60, added: 0, type: 'save', xg: null, counts: true, on: true },
    { player_id: null, min: 70, type: 'miss', xg: 0.05, counts: true, on: false },
  ];
  the('his shots are the counted lines of the list that name him, each at its minute', () => {
    const got = impl.shotsOf(LIST, 1, 3, RULES);
    assert.deepEqual(got.shots, [
      { event_id: 3, minute: 10, xg: 0.1, on_target: false, goal: false },
      { event_id: 3, minute: 45, added: 3, xg: 0.4, on_target: true, goal: true },
      { event_id: 3, minute: 60, on_target: true, goal: false },
    ]);
    assert.deepEqual(got.read, { event_id: 3, listed: 6, counted: 5, his: 3, why: null });
  });
  the('a shot of his with no whole minute cannot be placed, so none is given', () => {
    for (const min of ['12', null, 12.5, undefined]) {
      const got = impl.shotsOf(LIST.map((s, i) => (i === 0 ? { ...s, min } : s)), 1, 3, RULES);
      assert.deepEqual([got.shots, got.read], [[], { event_id: 3, listed: 6, counted: 5, his: 3, why: '1 shot of his has no whole minute' }]);
    }
    assert.equal(impl.shotsOf(LIST.map(s => ({ ...s, min: null })), 1, 3, RULES).read.why, '3 shots of his have no whole minute');
  });
  the('no list, no shots, and it says so; no rules, no reading at all', () => {
    for (const nothing of [undefined, null, {}, 'shotmap']) {
      assert.deepEqual(impl.shotsOf(nothing, 1, 3, RULES), { shots: [], read: { event_id: 3, listed: null, counted: null, his: null, why: 'no full-time shot list on file for this match' } });
    }
    for (const rules of [undefined, {}, { countsAsShot: RULES.countsAsShot }, { isOnTarget: RULES.isOnTarget }]) assert.throws(() => impl.shotsOf(LIST, 1, 3, rules), /needs the relay's shot rules/);
  });

  // --- the order of the whole answer -----------------------------------------------------------------------------------------------------------------
  const bring = (rows, log) => ({
    run: async reads => {
      log.push(reads.map(r => r.name).join('+'));
      return reads[0]?.name === 'seasons' ? first(rows, cards) : { league, matches: MATCHES, games: GAMES };
    },
    shotList: async (competition, eventId) => {
      log.push(`shots ${competition}/${eventId}`);
      return LIST;
    },
    rules: RULES,
    now: NOW,
  });
  const told = async (ask, rows, analyseWith = analyse) => {
    const log = [];
    return { got: await impl.answer(ask, bring(rows, log), analyseWith), log };
  };
  const asked = { playerId: 1, name: 'Made Up' };
  const whole = await told(asked, mine);
  the('the whole answer: the first reads, the league, the shots of his last match, the analyses', () => {
    assert.deepEqual([whole.got.status, whole.log], ['ok', ['seasons+rows+cards', 'league+matches+games', 'shots ucl/50']]);
    assert.deepEqual([whole.got.record.player, whole.got.reads.shots], [{ id: '1', name: 'Made Up' }, { event_id: 50, listed: 6, counted: 5, his: 3, why: null }]);
    assert.deepEqual(Object.keys(whole.got), ['status', 'reads', 'record']);
  });
  const nobody = await told(asked, []);
  const cupOnly = await told(asked, [row(50, 9, { competition: 'ucl', season_id: 31, minutes: 0 })]);
  const noLeague = await told({ ...asked, league: 'nonsense' }, mine);
  const refused = await told(asked, mine, () => JSON.stringify({ error: 'a made-up refusal' }));
  the('no row, no answer; and nothing is read that is not needed', () => {
    assert.deepEqual([nobody.got, nobody.log], [{ status: 'no_rows' }, ['seasons+rows+cards']]);
    assert.deepEqual([cupOnly.got.status, cupOnly.log], ['ok', ['seasons+rows+cards']]);
  });
  the('a league that is none, and a refusal of the analyses, are refusals of the answer', () => {
    assert.deepEqual([noLeague.got, noLeague.log], [{ status: 'refused', why: 'not a league: nonsense' }, ['seasons+rows+cards']]);
    assert.deepEqual(refused.got, { status: 'refused', why: 'a made-up refusal' });
  });
  return ran;
}

// 40 made-up players, each with twelve others of his league, points for his opponents and a sending-off now and then: inputs as `assemble` makes them.
const madeUp = () => {
  const u = stream(SEED + 6);
  const sizes = [7, 9, 12, 16, 20, 24, 30, 38];
  return Array.from({ length: MADE_UP }, (_, i) => {
    const who = chancePlayer(u, 9000 + i, sizes[i % sizes.length]);
    const rows = who.rows.map(r => ({ ...r, opponent_points: Math.round((0.4 + 2.2 * u()) * 1000) / 1000, ...(u() < 0.9 ? { sending_off: u() < 0.15 } : {}) }));
    const others = Array.from({ length: 12 }, (_, k) => ({ player_id: 9500 + 100 * i + k, rows: chancePlayer(u, 9500 + 100 * i + k, sizes[(i + k) % sizes.length]).rows }));
    return { player: who.player, league: 'epl', rows, others, shots: [], context: { ...source.CONTEXT, fetched_at: NOW } };
  });
};

const kindsOfSource = () => {
  const text = readFileSync(join(ROOT, 'src/PlayerIntel.fs'), 'utf8');
  const block = /let private kinds =\s*\[([^\]]*)\]/.exec(text);
  if (!block) throw new Error('src/PlayerIntel.fs: the `kinds` table was not found');
  return [...block[1].matchAll(/"([a-z0-9]+)",\s*(\w+)/g)].map(m => [m[1], m[2]]);
};

const expectedText = answers => `${JSON.stringify({
  about: 'What the saved matches (player-intel-fixture.json) must give for each player asked about: the count of what was read, and the record. Made by field-laboratory scripts/check-player-intel.mjs --write; the same bytes are in field-relay-nba.',
  answers,
}, null, 1)}\n`;

// One player of the saved matches, asked of one copy: the answer, and the stored files it asked for.
const askOf = async (impl, fixture, ask) => {
  const bring = bringOf(fixture);
  const got = await impl.record(ask, bring);
  if (got.status !== 'ok') throw new Error(`the saved matches give no record for player ${ask.playerId}: ${JSON.stringify(got)}`);
  return { answer: { ask, reads: got.reads, record: got.record }, asked: bring.asked };
};
const foundIn = record => record.entries.filter(e => e.outcome === 'found').map(e => `${e.analysis}${e.figure ? ` ${e.figure}` : ''}`);

// Where two answers first differ, for the line a red run prints.
const firstDifference = (a, b, path = '') => {
  if (isDeepStrictEqual(a, b)) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return `${path || 'the answer'}: ${JSON.stringify(a)?.slice(0, 80)} against ${JSON.stringify(b)?.slice(0, 80)}`;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const found = firstDifference(a[key], b[key], path ? `${path}.${key}` : key);
    if (found) return found;
  }
  return `${path}: the same values in another order`;
};

const pinOf = texts => ({
  about: "The three files of the player plan's step 6 that the laboratory and the relay both carry, byte for byte, and the sha256 of each. Written by field-laboratory scripts/check-player-intel.mjs --write; checked there, and against a checkout of the relay by --relay-src.",
  files: Object.fromEntries(Object.keys(FILES).map(name => [name, { ...FILES[name], sha256: sha256(texts[name]), bytes: Buffer.byteLength(texts[name]) }])),
});

/**
 * Checks 1 to 3, as one function of what it is given, so that each comparison can be given something wrong (--self-test).
 * @param {{kinds: string[][], pin: object, texts: {bundle: string, fixture: string, expected: string}, made: string, fresh: object, tracked: object, players: object[]}} given
 * @returns {Promise<{faults: string[], ran: number, fixture: object, expected: object}>}
 */
async function verify(given) {
  const { kinds, pin, texts, made, fresh, tracked, players } = given;
  const faults = [];

  // The league list of the reading is the analyses' own.
  const leagues = kinds.filter(([, kind]) => kind === 'League').map(([key]) => key);
  if (!isDeepStrictEqual(leagues, [...fresh.LEAGUES])) faults.push('the leagues of scripts/player-intel-input.mjs are not the League keys of `kinds` in src/PlayerIntel.fs');

  // The tracked files are the pinned ones, and the saved matches are what the script makes.
  for (const name of Object.keys(FILES)) {
    if (sha256(texts[name]) !== pin.files?.[name]?.sha256) faults.push(`${FILES[name].lab} is not the pinned file (${PIN})`);
  }
  if (texts.fixture !== made) faults.push(`${FILES.fixture.lab} is not what scripts/player-intel-fixture.mjs makes`);
  const fixture = JSON.parse(texts.fixture);
  const expected = JSON.parse(texts.expected);
  const copies = [['the fresh build', fresh], ['the tracked file', tracked]];

  // Every rule of the reading, on both copies.
  let ran = 0;
  for (const [which, impl] of copies) {
    try {
      ran = await cases(impl, impl.recordJson);
    } catch (error) {
      faults.push(`${which}: ${error.message.split('\n')[0]}`);
    }
  }

  // The saved matches, on both copies: each player's answer, and no stored file asked for but the shot list of his last match.
  if (!isDeepStrictEqual(expected.answers.map(a => a.ask), fixture.asks)) faults.push(`${FILES.expected.lab} does not answer the players ${FILES.fixture.lab} asks about`);
  for (const [which, impl] of copies) {
    const asked = [];
    for (const [i, ask] of fixture.asks.entries()) {
      let got;
      try {
        got = await askOf(impl, fixture, ask);
      } catch (error) {
        faults.push(`${which}: ${error.message}`);
        continue;
      }
      const differs = firstDifference(got.answer, expected.answers[i]);
      if (differs) faults.push(`${which}: the saved matches do not give the answer of ${FILES.expected.lab} for player ${ask.playerId} (${differs})`);
      if (!(got.asked.length === 1 && got.asked[0].endsWith(`/${got.answer.reads.shots.event_id}/stats.json`))) {
        faults.push(`${which}: player ${ask.playerId}: the stored files asked for are not the one shot list of his last match (${got.asked.join(', ') || 'none'})`);
      }
      asked.push(...got.asked);
    }
    if (Object.keys(fixture.files).some(key => !asked.includes(key))) faults.push(`${which}: a stored file of the saved matches was never asked for`);
  }

  // Made-up players, on both copies.
  for (const input of players) {
    const text = JSON.stringify(input);
    const [a, b] = [fresh.recordJson(text), tracked.recordJson(text)];
    if (JSON.parse(a).error !== undefined) faults.push(`player ${input.player.id}: the analyses refused a made-up input`);
    else if (a !== b) faults.push(`player ${input.player.id}: the tracked file and the fresh build give different records`);
  }
  return { faults, ran, fixture, expected };
}

/** Check 4: the three files of a checkout of the relay against the pin. */
function againstRelay(dir, pin) {
  const lines = [];
  let differing = 0;
  for (const name of Object.keys(FILES)) {
    let same = false;
    let said;
    try {
      const bytes = readFileSync(join(resolve(dir), FILES[name].relay));
      same = sha256(bytes) === pin.files?.[name]?.sha256;
      said = same ? 'the pinned bytes' : `sha256 ${sha256(bytes).slice(0, 12)}, and the laboratory's ${FILES[name].lab} is ${String(pin.files?.[name]?.sha256).slice(0, 12)}`;
    } catch (error) {
      said = `not read (${error.code ?? error.message})`;
    }
    if (!same) differing += 1;
    lines.push(`${same ? 'ok  ' : 'FAIL'} ${FILES[name].relay}: ${said}`);
  }
  return { ok: differing === 0, same: Object.keys(FILES).length - differing, of: Object.keys(FILES).length, lines };
}

// What this checkout gives `verify`: the tracked files, the pin, the two copies and the made-up players.
async function here() {
  ({ DatabaseSync } = await import('node:sqlite'));
  const { recordJson } = await import(pathToFileURL(join(ROOT, 'build/PlayerIntel.js')).href);
  return {
    kinds: kindsOfSource(),
    pin: JSON.parse(readFileSync(join(ROOT, PIN), 'utf8')),
    texts: Object.fromEntries(Object.keys(FILES).map(name => [name, readFileSync(lab(name), 'utf8')])),
    made: fixtureText(makeFixture()),
    fresh: { ...source, recordJson, record: (ask, bring) => source.answer(ask, bring, recordJson) },
    tracked: await import(pathToFileURL(lab('bundle')).href),
    players: madeUp(),
  };
}

async function write() {
  ({ DatabaseSync } = await import('node:sqlite'));
  const { bundle, version } = await import('./player-intel-bundle.mjs');
  const texts = { bundle: await bundle(), fixture: fixtureText(makeFixture()) };
  writeFileSync(lab('bundle'), texts.bundle);
  writeFileSync(lab('fixture'), texts.fixture);
  const made = await import(`${pathToFileURL(lab('bundle')).href}?written=${Date.now()}`);
  const fixture = JSON.parse(texts.fixture);
  const answers = [];
  for (const ask of fixture.asks) answers.push((await askOf(made, fixture, ask)).answer);
  texts.expected = expectedText(answers);
  writeFileSync(lab('expected'), texts.expected);
  const pin = { ...pinOf(texts), built_with: { esbuild: version } };
  writeFileSync(join(ROOT, PIN), `${JSON.stringify(pin, null, 2)}\n`);
  console.log(`check-player-intel --write: ${Object.keys(FILES).map(name => `${FILES[name].lab} ${pin.files[name].bytes} bytes`).join(', ')}`);
  for (const a of answers) console.log(`  player ${a.ask.playerId}: ${a.record.entries.length} entries, ${foundIn(a.record).length} found (${foundIn(a.record).join('; ')})`);
}

async function check() {
  const given = await here();
  const { faults, ran, fixture, expected } = await verify(given);
  if (faults.length > 0) {
    for (const fault of faults) console.log(`FAIL ${fault}`);
    console.log(`FAIL check-player-intel: ${faults.length} fault(s)`);
    return false;
  }
  const entries = expected.answers.reduce((n, a) => n + a.record.entries.length, 0);
  const found = expected.answers.reduce((n, a) => n + foundIn(a.record).length, 0);
  console.log(`PASS check-player-intel: ${ran} cases on each of the 2 copies (the fresh build and the tracked file); the saved matches (${fixture.tables.bsd_player_match.rows.length} rows, ${fixture.tables.bsd_player_match_status.rows.length} matches) give the expected answers for ${fixture.asks.length} players on both (${entries} entries, ${found} found); ${MADE_UP} made-up players answered alike by both; 3 of 3 tracked files are the pinned ones. The copies are compared on these inputs, not on every input.`);
  // Not a verdict, a reading: whether this machine builds the tracked file's very bytes. Where it does, the two copies are one on every input.
  const { bundle } = await import('./player-intel-bundle.mjs');
  const same = (await bundle()) === given.texts.bundle;
  console.log(`     the fresh build is ${same ? 'byte for byte the tracked file' : "NOT byte for byte the tracked file (their answers are the same on the inputs above; rebuild with --write if the source changed)"}`);
  return true;
}

// Each comparison is given something wrong, and must name it. `wanted` lists what the faults must say: every fault one of them, and each of them said.
async function selfTest() {
  // Three of the made-up players are enough to show a fault: every wrong input below is one this function must name.
  const all = await here();
  const good = { ...all, players: [0, 3, 7].map(i => all.players[i]) };
  const rows = [];
  const clean = await verify(good);
  rows.push(['the tree as it is: no fault', clean.faults.length === 0, clean.faults[0] ?? '']);
  const wrong = async (what, given, wanted) => {
    const { faults } = await verify(given);
    const ok = faults.length > 0 && faults.every(f => wanted.some(w => w.test(f))) && wanted.every(w => faults.some(f => w.test(f)));
    rows.push([what, ok, ok ? '' : `faults: ${JSON.stringify(faults).slice(0, 400)}`]);
  };
  const repinned = texts => ({ ...good, texts: { ...good.texts, ...texts }, pin: pinOf({ ...good.texts, ...texts }) });
  const pinWith = (name, value) => ({ ...good.pin, files: { ...good.pin.files, [name]: { ...good.pin.files[name], sha256: value } } });
  const expected = JSON.parse(good.texts.expected);

  await wrong('a league the analyses have and the reading has not', { ...good, kinds: [...good.kinds, ['madeup', 'League']] }, [/are not the League keys/]);
  for (const name of Object.keys(FILES)) {
    await wrong(`a pin that is not ${FILES[name].lab}'s`, { ...good, pin: pinWith(name, 'f'.repeat(64)) }, [new RegExp(`${FILES[name].lab.replaceAll('.', '\\.')} is not the pinned file`)]);
  }
  await wrong('saved matches the script does not make, pinned', repinned({ fixture: good.texts.fixture.replace('Made-up matches', 'Made up matches') }), [/is not what scripts\/player-intel-fixture\.mjs makes/]);
  await wrong(
    'an expected answer with one count changed, pinned',
    repinned({ fixture: good.texts.fixture, expected: expectedText(expected.answers.map((a, i) => (i === 0 ? { ...a, reads: { ...a.reads, rows: a.reads.rows + 1 } } : a))) }),
    [/^the fresh build: the saved matches do not give the answer .* for player 7001 \(reads\.rows: /, /^the tracked file: the saved matches do not give the answer .* for player 7001 \(reads\.rows: /],
  );
  await wrong(
    'an expected record with one sentence changed, pinned',
    repinned({ expected: good.texts.expected.replace('Invented Second played 90 minutes', 'Invented Second played 91 minutes') }),
    [/^the fresh build: the saved matches do not give the answer .* for player 7002 \(record\.entries\./, /^the tracked file: the saved matches do not give the answer .* for player 7002 \(record\.entries\./],
  );
  await wrong('an expected answer for a player nobody asks about, pinned', repinned({ expected: expectedText([...expected.answers, expected.answers[0]]) }), [/does not answer the players/]);
  await wrong(
    'a tracked file that answers one made-up player another way',
    { ...good, tracked: { ...good.tracked, recordJson: text => (text.startsWith('{"player":{"id":9007,') ? good.tracked.recordJson(text).replace('"latest": 5', '"latest": 6') : good.tracked.recordJson(text)) } },
    [/^player 9007: the tracked file and the fresh build give different records$/],
  );
  await wrong(
    'a made-up player the analyses refuse (his rows carry points and the input names no source)',
    { ...good, players: good.players.map(p => (p.player.id === 9003 ? { ...p, context: undefined } : p)) },
    [/^player 9003: the analyses refused a made-up input$/],
  );
  await wrong(
    'a tracked file that asks for a second stored file',
    { ...good, tracked: { ...good.tracked, record: (ask, bring) => good.tracked.record(ask, { ...bring, shotList: async (c, e) => (await bring.shotList(c, e + 1), bring.shotList(c, e)) }) } },
    [/^the tracked file: player 7001: the stored files asked for are not the one shot list/, /^the tracked file: player 7002: the stored files asked for are not the one shot list/],
  );
  await wrong(
    'a tracked file that asks for no stored file',
    { ...good, tracked: { ...good.tracked, record: (ask, bring) => good.tracked.record(ask, { ...bring, shotList: async () => undefined }) } },
    [/^the tracked file: player 700[12]: the stored files asked for are not the one shot list of his last match \(none\)/, /^the tracked file: a stored file of the saved matches was never asked for$/,
      /^the tracked file: the saved matches do not give the answer .* for player 7001 \(reads\.shots\./],
  );
  await wrong(
    'a tracked file whose league is always the first',
    { ...good, tracked: { ...good.tracked, choose: (first, asked) => ({ ...good.tracked.choose(first, asked), league: 'epl' }) } },
    [/^the tracked file: the league is the one of his latest league match/],
  );

  // Check 4, on two made-up checkouts of the relay: one with the pinned files, one with a byte changed in each file in turn, one with a file missing.
  const dir = mkdtempSync(join(tmpdir(), 'player-intel-relay-'));
  try {
    const lay = (where, change = {}) => {
      for (const name of Object.keys(FILES)) {
        if (change[name] === null) continue;
        mkdirSync(dirname(join(where, FILES[name].relay)), { recursive: true });
        writeFileSync(join(where, FILES[name].relay), change[name] ?? good.texts[name]);
      }
      return where;
    };
    const same = againstRelay(lay(join(dir, 'same')), good.pin);
    rows.push(["a checkout with the laboratory's three files: the same", same.ok && same.same === 3, same.lines.join(' | ')]);
    for (const name of Object.keys(FILES)) {
      const other = againstRelay(lay(join(dir, `other-${name}`), { [name]: `${good.texts[name]} ` }), good.pin);
      rows.push([`a checkout whose ${FILES[name].relay} has a byte more: not the same`, !other.ok && other.same === 2 && other.lines.filter(l => l.startsWith('FAIL')).length === 1 && other.lines.some(l => l.startsWith(`FAIL ${FILES[name].relay}`)), other.lines.join(' | ')]);
    }
    const missing = againstRelay(lay(join(dir, 'missing'), { bundle: null }), good.pin);
    rows.push(['a checkout with no bundle: not the same, and it says the file was not read', !missing.ok && missing.lines.some(l => /^FAIL src\/player-intel\.bundle\.js: not read/.test(l)), missing.lines.join(' | ')]);

    // The builder refuses to give a file that reaches outside itself: a made-up entry whose code is made from a string.
    const { bundle } = await import('./player-intel-bundle.mjs');
    const entry = join(dir, 'entry.mjs');
    writeFileSync(entry, 'export const one = new Function("return 1");\n');
    const said = await bundle(entry).then(() => 'a file was built', error => error.message);
    rows.push(['the builder gives no file for an entry whose code is made from a string', said === 'the built file has code made from a string in it', `said: ${said}`]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // The builder's own guard: a built file that reaches outside itself is not written.
  const { reachesOutside } = await import('./player-intel-bundle.mjs');
  for (const [what, text, wanted] of [
    ['a built file with nothing outside it', 'const a = 1;\nexport { a };\n', []],
    ['a built file with an import left in it', 'import { a } from "./a.js";\nexport { a };\n', ['an import']],
    ['a built file that loads a module when called', 'export const a = () => import("./a.js");\n', ['an import']],
    ['a built file with a require and code made from a string', 'export const a = require("a");\nexport const b = new Function("return 1");\nexport const c = eval("1");\n', ['a require', 'code made from a string']],
  ]) {
    const got = reachesOutside(text);
    rows.push([what, isDeepStrictEqual(got, wanted), `said ${JSON.stringify(got)}`]);
  }

  const failed = rows.filter(([, ok]) => !ok);
  for (const [what, ok, detail] of rows) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${detail}`}`);
  console.log(`${failed.length === 0 ? 'PASS' : 'FAIL'} check-player-intel --self-test: ${rows.length - failed.length} of ${rows.length} (the tree as it is, ${rows.length - 11} wrong inputs to checks 1 to 3, 5 made-up checkouts of the relay, and 5 made-up built files or entries)`);
  return failed.length === 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    if (args.length === 1 && args[0] === '--write') await write();
    else if (args.length === 1 && args[0] === '--self-test') process.exitCode = (await selfTest()) ? 0 : 1;
    else if (args.length === 2 && args[0] === '--relay-src') {
      const result = againstRelay(args[1], JSON.parse(readFileSync(join(ROOT, PIN), 'utf8')));
      for (const line of result.lines) console.log(line);
      console.log(`${result.ok ? 'PASS' : 'FAIL'} check-player-intel --relay-src: ${result.same} of ${result.of} of the relay's files are the laboratory's pinned ones (${resolve(args[1])})`);
      process.exitCode = result.ok ? 0 : 1;
    } else if (args.length === 0) process.exitCode = (await check()) ? 0 : 1;
    else {
      console.error('usage: node scripts/check-player-intel.mjs [--self-test | --relay-src <dir> | --write]');
      process.exitCode = 2;
    }
  } catch (error) {
    console.log(`FAIL check-player-intel: ${error.message}`);
    process.exitCode = 1;
  }
}
