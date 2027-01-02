// player-intel-fixture.mjs: the saved matches of the player plan's step 6 drift test, as they are made. Every club, player, match and number here is invented.
//
// Player plan step 6 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "Safeguard against the two drifting apart: a test on saved matches runs on every
// change and fails when the laboratory and the relay give different answers." The saved matches are test/player-intel-fixture.json. The relay carries the
// same bytes and runs its route on them; the laboratory runs its own reading and analyses on them (scripts/check-player-intel.mjs). Both must give
// test/player-intel-expected.json.
//
// WHAT IS IN IT, and the rule each part is there to try:
//   - a league of six clubs, every club at home to every other (30 matches), 26 rows a match: the league rows, the comparison and the points of each club;
//   - two players asked about. The first plays in the league and a cup, so his opponents' strength cannot be tested; the second plays in the league
//     only, so it is, and the points of his opponents are in the text of his record. A wrong points table changes that text;
//   - the same league a season earlier, four matches with numbers no match has, and a season id GREATER than this season's: rows of an earlier season are
//     left out, and the season is told by its latest match, never by its id;
//   - two cup matches of the first player's club, one of them his second latest match: every competition is read, and the league is still the league;
//   - one match where an opponent is sent off, and one with a red card that is not known and none that is: the three answers about a sending-off;
//   - one league match filed twice in the archive under two spellings of a club: a second copy that agrees changes nothing;
//   - the stored shot list of the first player's last match: his four shots, an own goal and a shootout kick that are not shots, other players' shots
//     and one naming nobody. The second player's last match has no stored list, and his record says so.
//
// The shot list carries the provider's own fields (`type`, `gtype`, `sit`), which the relay's shot rules read, and two made-up marks (`counts`, `on`), which
// the laboratory's check reads in their place: the rules live in the relay's src/shot-figures.js and nowhere else. The relay's check fails when a mark is
// not what its rules say for that line.
//
// IT IS MADE THE SAME WAY EVERYWHERE. Every draw is whole-number arithmetic on the chance test's generator (no logarithm, no cosine), so the check can
// require that the tracked file is what this script makes. `node scripts/check-player-intel.mjs --write` rewrites the file.

import { stream } from './player-intel-chance.mjs';

export const SEED = 20270102;
export const ASKS = Object.freeze([Object.freeze({ playerId: 7001, name: 'Made Up Subject' }), Object.freeze({ playerId: 7002, name: 'Invented Second' })]);

const LEAGUE = 'epl';
const CUP = 'eflcup';
const THIS = { [LEAGUE]: 120, [CUP]: 121 };
const LAST = 990;
const WRITTEN = '2026-12-30T12:00:00.000Z';
const WRITTEN_LATER = '2027-01-01T09:30:07.088Z';

const CLUBS = [
  { id: 101, name: 'Made Up Athletic', inTen: 6 },
  { id: 102, name: 'Invented Town', inTen: 7 },
  { id: 103, name: 'Fictional Rovers', inTen: 5 },
  { id: 104, name: 'Pretend United', inTen: 4 },
  { id: 105, name: 'Imaginary City', inTen: 3 },
  { id: 106, name: 'Nowhere Wanderers', inTen: 2 },
];
const CUP_CLUBS = [
  { id: 201, name: 'Elsewhere Albion', inTen: 4 },
  { id: 202, name: 'Nonesuch Orient', inTen: 4 },
];
const STARTERS = ['G', 'D', 'D', 'D', 'D', 'M', 'M', 'M', 'M', 'F', 'F'];
const BENCH = ['M', 'F'];
// Who the two are: the first midfielder of the first club, and the second midfielder of the third.
const SUBJECTS = [{ id: ASKS[0].playerId, club: 101, slot: 5 }, { id: ASKS[1].playerId, club: 103, slot: 6 }];
const SUBJECT_IDS = new Set(SUBJECTS.map(s => s.id));

const between = (u, low, high) => low + Math.floor(u() * (high - low + 1));
const oneIn = (u, outOf) => Math.floor(u() * outOf) === 0;
const tries = (u, count, inTen) => {
  let made = 0;
  for (let i = 0; i < count; i += 1) if (Math.floor(u() * 10) < inTen) made += 1;
  return made;
};
const at = (year, day, hour) => new Date(Date.UTC(year, 7, 8 + day, hour)).toISOString().replace('.000Z', '+00:00');

const OUTFIELD = { D: { shot: 1, pass: [20, 60], tackle: 4, interception: 4 }, M: { shot: 2, pass: [25, 60], tackle: 3, interception: 2 }, F: { shot: 4, pass: [10, 35], tackle: 1, interception: 1 } };
const UNUSED = { minutes: 0, start: 0, position: null, shot: 0, on_target: 0, xg: 0, goal: 0, assist: 0, pass: 0, tackle: 0, interception: 0, duel_won: 0, duel_lost: 0, yellow: 0, red: 0 };

// One made-up row of one player in one match. `part` is 'start', 'late' (came on for 10 to 30 minutes) or 'unused'.
const values = (u, position, part) => {
  if (part === 'unused') return { ...UNUSED };
  const minutes = part === 'late' ? between(u, 10, 30) : oneIn(u, 5) ? between(u, 60, 89) : 90;
  const scaled = count => Math.round((count * minutes) / 90);
  const start = part === 'start' ? 1 : 0;
  if (position === 'G') {
    return { minutes, start, position, shot: 0, on_target: 0, xg: 0, goal: 0, assist: 0, pass: scaled(between(u, 15, 35)), tackle: 0, interception: between(u, 0, 1), duel_won: between(u, 0, 1), duel_lost: 0, yellow: oneIn(u, 20) ? 1 : 0, red: 0 };
  }
  const kind = OUTFIELD[position];
  const shot = scaled(between(u, 0, kind.shot));
  let onTarget = 0;
  let hundredths = 0;
  for (let s = 0; s < shot; s += 1) {
    if (oneIn(u, 3)) onTarget += 1;
    hundredths += between(u, 2, 40);
  }
  return {
    minutes, start, position, shot, on_target: onTarget,
    // The provider leaves expected goals and assists out of some matches; an unrecorded value is null, never 0.
    xg: oneIn(u, 12) ? null : hundredths / 100,
    goal: 0,
    assist: oneIn(u, 10) ? null : oneIn(u, 8) ? 1 : 0,
    pass: scaled(between(u, kind.pass[0], kind.pass[1])), tackle: scaled(between(u, 0, kind.tackle)), interception: scaled(between(u, 0, kind.interception)),
    duel_won: scaled(between(u, 0, 6)), duel_lost: scaled(between(u, 0, 6)), yellow: oneIn(u, 8) ? 1 : 0, red: 0,
  };
};

// The two players' own rows are written out, not drawn: a quiet spell, then five matches with far more of the ball. The first player wins the ball
// back four times every match, far more often than any other midfielder, so the comparison has something to find.
const QUIET = (n, interception) => ({ minutes: 90, start: 1, position: 'M', shot: n % 2, on_target: 0, xg: (n % 2) * 0.05, goal: 0, assist: 0, pass: 28 + 2 * (n % 3), tackle: 2, interception, duel_won: 3, duel_lost: 3, yellow: n === 1 ? 1 : 0, red: 0 });
const BUSY = (n, interception) => ({ minutes: 90, start: 1, position: 'M', shot: 4 + (n % 2), on_target: 2, xg: n % 2 ? 0.86 : 0.8, goal: 0, assist: 0, pass: 62 + 2 * (n % 3), tackle: 2, interception, duel_won: 4, duel_lost: 2, yellow: 0, red: 0 });
// The first player's last match is the one with a stored shot list: four shots, two on target, one goal, worth 0.86.
const LAST_MATCH = { minutes: 90, start: 1, position: 'M', shot: 4, on_target: 2, xg: 0.86, goal: 1, assist: 0, pass: 64, tackle: 2, interception: 4, duel_won: 4, duel_lost: 2, yellow: 0, red: 0 };
const LOUD = { minutes: 90, start: 1, position: 'M', shot: 12, on_target: 9, xg: 4.5, goal: 4, assist: 3, pass: 150, tackle: 15, interception: 12, duel_won: 20, duel_lost: 0, yellow: 1, red: 0 };

const playerId = (club, slot) => SUBJECTS.find(s => s.club === club.id && s.slot === slot)?.id ?? club.id * 100 + slot + 1;

// One side's rows of one match, and the goals it scored.
const side = (u, club, loud) => {
  const rows = [...STARTERS, ...BENCH].map((position, slot) => {
    const part = slot < STARTERS.length ? 'start' : oneIn(u, 4) ? 'unused' : 'late';
    const drawn = values(u, position, part);
    return { player_id: playerId(club, slot), team_id: club.id, ...(loud && part !== 'unused' ? { ...LOUD, position, start: drawn.start, minutes: drawn.minutes } : drawn) };
  });
  return { rows, goals: tries(u, 5, club.inTen) };
};

// The goals go to midfielders and forwards who started; a scorer has at least as many shots, and shots on target, as goals.
const share = (u, rows, goals, fixed) => {
  const scorers = rows.filter(r => r.start === 1 && (r.position === 'M' || r.position === 'F') && !SUBJECT_IDS.has(r.player_id));
  for (let g = 0; g < goals - fixed; g += 1) {
    const scorer = scorers[between(u, 0, scorers.length - 1)];
    scorer.goal += 1;
    scorer.shot = Math.max(scorer.shot, scorer.goal);
    scorer.on_target = Math.max(scorer.on_target, scorer.goal);
  }
};

/** The fixture: the three tables' rows, the one stored file, and who is asked about. */
export function makeFixture() {
  const u = stream(SEED);
  const match = [];
  const status = [];
  const games = [];
  // `written` is the rows the two players have in this match, by player id; the goals in them are goals of their clubs.
  const play = ({ event, competition, season, date, home, away, written, loud = false, own = new Map() }) => {
    const h = side(u, home, loud);
    const a = side(u, away, loud);
    const fixed = which => {
      let goals = 0;
      for (const r of which.rows) {
        if (!own.has(r.player_id)) continue;
        Object.assign(r, own.get(r.player_id));
        goals += r.goal;
      }
      return goals;
    };
    const [homeFixed, awayFixed] = [fixed(h), fixed(a)];
    const homeGoals = Math.max(h.goals, homeFixed);
    const awayGoals = Math.max(a.goals, awayFixed);
    if (!loud) {
      share(u, h.rows, homeGoals, homeFixed);
      share(u, a.rows, awayGoals, awayFixed);
    }
    const rows = [...h.rows.map(r => ({ ...r, side: 'home' })), ...a.rows.map(r => ({ ...r, side: 'away' }))].map(r => ({ event_id: event, competition, season_id: season, event_date: date, written_at: written, ...r }));
    return { event, competition, season, date, home, away, written, rows, homeGoals, awayGoals };
  };

  // This season's league: every club at home to every other, in an order drawn once, four days apart.
  const pairs = CLUBS.flatMap(home => CLUBS.filter(away => away !== home).map(away => [home, away]));
  for (let i = pairs.length - 1; i > 0; i -= 1) {
    const j = between(u, 0, i);
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  const fixtures = pairs.map(([home, away], k) => ({ event: 500001 + k, competition: LEAGUE, season: THIS[LEAGUE], date: at(2026, 4 * k, 15), home, away }));
  // Two cup matches of the first player's club, against clubs outside the league: one early, one between his last two league matches.
  const [first, second] = SUBJECTS;
  const of = club => fixtures.filter(f => f.home.id === club || f.away.id === club);
  const his = of(first.club);
  const dayOf = f => (Date.parse(f.date.replace('+00:00', 'Z')) - Date.UTC(2026, 7, 8, 15)) / 86400000;
  const cups = [
    { event: 700001, competition: CUP, season: THIS[CUP], date: at(2026, dayOf(his[2]) + 2, 19), home: CLUBS[0], away: CUP_CLUBS[0] },
    { event: 700002, competition: CUP, season: THIS[CUP], date: at(2026, dayOf(his[his.length - 1]) - 2, 19), home: CUP_CLUBS[1], away: CLUBS[0] },
  ];
  const mine = [...his, ...cups].sort((x, y) => (x.date < y.date ? -1 : 1));
  const theirs = of(second.club);
  const own = new Map([...fixtures, ...cups].map(f => [f.event, new Map()]));
  mine.forEach((f, n) => own.get(f.event).set(first.id, n === mine.length - 1 ? LAST_MATCH : n >= mine.length - 5 ? BUSY(n, 4) : QUIET(n, 4)));
  theirs.forEach((f, n) => own.get(f.event).set(second.id, n >= theirs.length - 5 ? BUSY(n, 1) : QUIET(n, 1)));
  const lastEvent = mine[mine.length - 1].event;
  // An opponent is sent off in one of the first player's last five matches, in a match the second player's club is not in: the second player's
  // matches have no sending-off at all.
  const sentOff = mine.slice(-5, -1).reverse().find(f => f.competition === LEAGUE && f.home.id !== second.club && f.away.id !== second.club).event;
  const notKnown = cups[0].event; // a card that is not known, in a match with no red card

  const played = [...fixtures, ...cups].sort((x, y) => (x.date < y.date ? -1 : 1)).map(f => play({ ...f, written: f.event === lastEvent ? WRITTEN_LATER : WRITTEN, own: own.get(f.event) }));
  for (const m of played) {
    if (m.event === sentOff) {
      const off = m.rows.find(r => r.team_id !== first.club && r.position === 'D' && r.start === 1);
      off.red = 1;
      off.minutes = 55;
    }
    if (m.event === notKnown) m.rows.find(r => r.team_id === first.club && r.position === 'F' && r.start === 1).red = null;
  }
  // The same league a season earlier: four matches with numbers no match has, on every row. The first player's club is in two of them and the
  // second player's in one.
  const earlier = [[0, 1], [2, 3], [1, 0], [4, 5]].map(([home, away], k) => play({
    event: 300001 + k, competition: LEAGUE, season: LAST, date: at(2025, 30 * k, 15), home: CLUBS[home], away: CLUBS[away], written: WRITTEN, loud: true,
  }));

  const unknownOf = r => {
    const missing = ['xg', 'assist', 'red'].filter(c => r[c] === null);
    return missing.length === 0 ? null : JSON.stringify(Object.fromEntries(missing.map(c => [c, 'made up: not recorded'])));
  };
  for (const m of [...earlier, ...played]) {
    for (const r of m.rows) {
      match.push([r.event_id, r.player_id, r.competition, r.season_id, r.event_date, r.team_id, r.side, r.minutes, r.start, r.position, r.shot, r.on_target, r.xg, r.goal, r.assist, r.pass, r.tackle,
        r.interception, r.duel_won, r.duel_lost, r.yellow, r.red, unknownOf(r), 'made-up', r.written_at]);
    }
    status.push([m.competition, m.event, m.season, m.date, m.home.id, m.away.id, 'rows', null, m.rows.length, '[]', 'made-up', 'made-up', m.written]);
    if (m.competition === LEAGUE) games.push([`made-up-${m.event}`, 'EPL', m.date.slice(0, 10), m.home.name, m.away.name, m.homeGoals, m.awayGoals, `${m.date.slice(0, 10)}T23:00:00.000Z`, String(m.event)]);
  }
  // One league match filed twice in the archive: the second copy spells the home club another way and has the same score.
  const twice = played.find(m => m.competition === LEAGUE && m.home.id === 104);
  games.push([`made-up-${twice.event}-b`, 'EPL', twice.date.slice(0, 10), 'Pretend Utd', twice.away.name, twice.homeGoals, twice.awayGoals, `${twice.date.slice(0, 10)}T23:30:00.000Z`, String(twice.event)]);

  const last = played.find(m => m.event === lastEvent);
  const home = last.home.id === first.club;
  const mate = last.rows.find(r => r.team_id === first.club && r.position === 'F' && r.start === 1).player_id;
  const opponent = last.rows.find(r => r.team_id !== first.club && r.position === 'F' && r.start === 1).player_id;
  const shot = (player_id, min, type, rest = {}) => ({ player_id, min, type, home: player_id === opponent ? !home : home, ...rest });
  const shotmap = [
    shot(first.id, 12, 'miss', { xg: 0.08, counts: true, on: false }),
    shot(mate, 20, 'save', { xg: 0.11, counts: true, on: true }),
    shot(first.id, 30, 'goal', { gtype: 'own', counts: false, on: true }),
    shot(first.id, 45, 'save', { added: 2, xg: 0.31, counts: true, on: true }),
    shot(opponent, 51, 'block', { xg: 0.04, counts: true, on: false }),
    shot(null, 60, 'miss', { xg: 0.02, counts: true, on: false }),
    shot(first.id, 67, 'goal', { gtype: 'regular', sit: 'assisted', xg: 0.42, counts: true, on: true }),
    shot(first.id, 88, 'block', { xg: 0.05, counts: true, on: false }),
    shot(first.id, 120, 'goal', { sit: 'shootout', counts: false, on: true }),
  ];

  return {
    about: 'Made-up matches for the player plan step 6 drift test. No real club, player, match or number is in this file. Made by field-laboratory scripts/player-intel-fixture.mjs; the same bytes are in field-relay-nba.',
    seed: SEED,
    asks: ASKS.map(ask => ({ ...ask })),
    tables: {
      bsd_player_match: {
        columns: ['event_id', 'player_id', 'competition', 'season_id', 'event_date', 'team_id', 'side', 'minutes', 'start', 'position', 'shot', 'on_target', 'xg', 'goal', 'assist', 'pass', 'tackle',
          'interception', 'duel_won', 'duel_lost', 'yellow', 'red', 'unknown', 'definition', 'written_at'],
        rows: match,
      },
      bsd_player_match_status: {
        columns: ['competition', 'event_id', 'season_id', 'event_date', 'home_team_id', 'away_team_id', 'outcome', 'reason', 'player_rows', 'notes', 'inputs', 'definition', 'written_at'],
        rows: status,
      },
      regular_season_games: { columns: ['id', 'sport', 'date', 'home', 'away', 'home_score', 'away_score', 'finalized_at', 'bsd_event_id'], rows: games },
    },
    files: { [`bsd/${LEAGUE}/${lastEvent}/stats.json`]: { shotmap } },
  };
}

/** The fixture as the text of its file: one row a line, so that a change to it can be read. */
export function fixtureText(fixture) {
  const table = ([name, t]) => `    ${JSON.stringify(name)}: {\n      "columns": ${JSON.stringify(t.columns)},\n      "rows": [\n${t.rows.map(r => `        ${JSON.stringify(r)}`).join(',\n')}\n      ]\n    }`;
  return [
    '{',
    `  "about": ${JSON.stringify(fixture.about)},`,
    `  "seed": ${fixture.seed},`,
    `  "asks": ${JSON.stringify(fixture.asks)},`,
    '  "tables": {',
    Object.entries(fixture.tables).map(table).join(',\n'),
    '  },',
    '  "files": {',
    Object.entries(fixture.files).map(([key, body]) => `    ${JSON.stringify(key)}: {"shotmap": [\n${body.shotmap.map(s => `      ${JSON.stringify(s)}`).join(',\n')}\n    ]}`).join(',\n'),
    '  }',
    '}',
    '',
  ].join('\n');
}
