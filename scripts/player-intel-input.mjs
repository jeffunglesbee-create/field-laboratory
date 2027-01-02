// player-intel-input.mjs: one player's input for the laboratory's analyses, read off the relay's player tables. The one reading of those tables.
//
// Player plan step 6 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "The route moves fully to the new table and reads every competition and playoff
// match the player has there", and "Safeguard against the two drifting apart: a test on saved matches runs on every change and fails when the laboratory
// and the relay give different answers."
//
// WHY IT IS HERE. The relay must give the laboratory's answer. An answer has two halves: which rows are read and what is added to them, and the analyses
// themselves (src/PlayerIntel.fs). Both are written once, in this repository. This file is the first half. scripts/player-intel-bundle.mjs puts it and the
// compiled analyses into one file, and the relay runs that file byte for byte. The relay's own code runs the statements below against its database, reads
// one stored shot list, and answers.
//
// WHAT IT IS. Pure: no import, no clock, no network, no database. It gives the statements to run (`firstReads`, `secondReads`), turns their answers into
// the input `inputOf` decodes (`choose`, `assemble`, `shotsOf`), and holds the order of the whole answer (`answer`). The statements read three tables of
// the relay's archive database: bsd_player_match and bsd_player_match_status (the relay's src/player-rows.js) and regular_season_games (final scores).
// The caller brings the three things this file does not have: a way to run statements, the stored shot list of a match, and the shot rules.
//
// THE RULES, each with a case that fails without it in scripts/check-player-intel.mjs:
//   THIS SEASON   A competition's season is the one its latest stored match belongs to. Season ids are not in time order, so nothing is read off the id.
//                 Rows of an earlier season are left out and counted. Two seasons of one competition ending on the same day settle nothing: its rows are
//                 left out and counted, never guessed.
//   THE LEAGUE    The league the player's most recent league match was in, unless the caller names one. The comparison is made there.
//   OPPONENTS     An opponent's strength is its points a match (3, 1, 0) over every match of that league season in the status table. It is stated only when
//                 every one of those matches has one final score on file and no club name meets two provider team ids (a match read the wrong way round
//                 would put a provider id beside the other club's name). Otherwise no row carries it, and `reads.points.why` says which.
//   SENDINGS-OFF  A match had one when any row of it has a red card. It had none when no row has one and none is unknown. Otherwise the row says nothing.
//   SHOTS         The shots of the last match the player came on in, from that match's stored shot list, under the relay's shot rules (handed in: the rules
//                 live in the relay's src/shot-figures.js and nowhere else). A shot of his with no whole minute cannot be placed: then none is given.
//
// A LIMIT, stated: a match read the wrong way round is only visible once either club has another match on file.

/** The version of this reading. It goes up when a statement or a rule changes. */
export const READS = 1;

/** The competitions the analyses treat as leagues: the `League` keys of `kinds` in src/PlayerIntel.fs (the check compares the two lists). */
export const LEAGUES = Object.freeze(['epl', 'mls', 'eflchamp', 'laliga', 'seriea', 'bundesliga', 'ligue1']);

/** Where the two things the rows do not carry come from. `fetched_at` is the caller's. */
export const CONTEXT = Object.freeze({
  provider: 'field_archive',
  from: "D1 field-archive: opponents' points from regular_season_games scores joined to bsd_player_match_status by event id; sendings-off from bsd_player_match red cards by event",
  field: 'home_score, away_score, red',
});

const VALUES = ['minutes', 'start', 'position', 'shot', 'on_target', 'xg', 'goal', 'assist', 'pass', 'tackle', 'interception', 'duel_won', 'duel_lost', 'yellow', 'red'];
const COLUMNS = ['event_id', 'player_id', 'competition', 'season_id', 'event_date', 'team_id', 'side', ...VALUES, 'written_at'].join(', ');

const byDay = (a, b) => (a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : a.event_id - b.event_id);
const whole = value => Number.isInteger(value);
const some = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// A row as the analyses read it: the table's own column names, and nothing that names a club or a side.
const tableRow = r => ({
  event_id: r.event_id, event_date: r.event_date, competition: r.competition, written_at: r.written_at, minutes: r.minutes, start: r.start, position: r.position,
  shot: r.shot, on_target: r.on_target, xg: r.xg, goal: r.goal, assist: r.assist, pass: r.pass, tackle: r.tackle, interception: r.interception,
  duel_won: r.duel_won, duel_lost: r.duel_lost, yellow: r.yellow, red: r.red,
});

/** The first statements: every competition's seasons, the player's rows, and the red cards of his matches. Each is {name, sql, params}. */
export const firstReads = playerId => [
  {
    name: 'seasons',
    sql: 'SELECT competition, season_id, MAX(event_date) AS last_event_date FROM bsd_player_match_status WHERE season_id IS NOT NULL AND event_date IS NOT NULL GROUP BY competition, season_id',
    params: [],
  },
  { name: 'rows', sql: `SELECT ${COLUMNS} FROM bsd_player_match WHERE player_id = ?`, params: [playerId] },
  {
    name: 'cards',
    sql: 'SELECT event_id, MAX(red) AS most, SUM(CASE WHEN red IS NULL THEN 1 ELSE 0 END) AS unknown FROM bsd_player_match WHERE event_id IN (SELECT event_id FROM bsd_player_match WHERE player_id = ?) GROUP BY event_id',
    params: [playerId],
  },
];

/**
 * What the first answers settle: this season of each competition, the player's rows of it, his league, and the last match he came on in.
 * @param {{seasons: object[], rows: object[], cards: object[]}} first the answers of `firstReads`, by name
 * @param {{league?: string}} asked the league the caller names, if any
 */
export function choose(first, asked = {}) {
  if (asked.league && !LEAGUES.includes(asked.league)) return { ok: false, why: `not a league: ${asked.league}` };
  const latest = new Map();
  const tied = new Set();
  for (const s of first.seasons) {
    const held = latest.get(s.competition);
    if (!held || s.last_event_date > held.last_event_date) {
      latest.set(s.competition, s);
      tied.delete(s.competition);
    } else if (s.last_event_date === held.last_event_date && s.season_id !== held.season_id) tied.add(s.competition);
  }
  const seasonOf = competition => (tied.has(competition) || !latest.has(competition) ? null : latest.get(competition).season_id);
  const all = [...first.rows].sort(byDay);
  const rows = all.filter(r => seasonOf(r.competition) !== null && r.season_id === seasonOf(r.competition));
  const unsettled = all.filter(r => seasonOf(r.competition) === null).length;
  const recent = [...rows].reverse();
  const league = asked.league || recent.find(r => LEAGUES.includes(r.competition))?.competition || '';
  const played = recent.find(r => typeof r.minutes === 'number' && r.minutes > 0);
  const mine = new Set(rows.map(r => r.event_id));
  return {
    ok: true,
    seasons: Object.fromEntries([...new Set(rows.map(r => r.competition))].sort().map(c => [c, seasonOf(c)])),
    rows,
    leftOut: { earlier_seasons: all.length - rows.length - unsettled, season_not_settled: unsettled },
    league,
    leagueSeason: league ? seasonOf(league) : null,
    cards: first.cards.filter(c => mine.has(c.event_id)),
    last: played ? { event_id: played.event_id, competition: played.competition } : null,
  };
}

/** The second statements, for the league `choose` settled: its rows, its matches and their final scores. None when there is no league. */
export const secondReads = choice => {
  if (!choice.league || choice.leagueSeason === null) return [];
  const params = [choice.league, choice.leagueSeason];
  return [
    { name: 'league', sql: `SELECT ${COLUMNS} FROM bsd_player_match WHERE competition = ? AND season_id = ?`, params },
    { name: 'matches', sql: 'SELECT event_id, home_team_id, away_team_id FROM bsd_player_match_status WHERE competition = ? AND season_id = ?', params },
    {
      name: 'games',
      sql: 'SELECT CAST(bsd_event_id AS INTEGER) AS event_id, home, away, home_score, away_score FROM regular_season_games WHERE bsd_event_id IS NOT NULL AND CAST(bsd_event_id AS INTEGER) IN (SELECT event_id FROM bsd_player_match_status WHERE competition = ? AND season_id = ?)',
      params,
    },
  ];
};

/**
 * Points a match of every team of the league season, or why they are not stated.
 * @param {object[]} matches the status table's matches of the league season: event_id, home_team_id, away_team_id
 * @param {object[]} games the archive's games of those matches: event_id, home, away, home_score, away_score
 */
export function pointsTable(matches, games) {
  const gamesOf = new Map();
  for (const g of games) gamesOf.set(g.event_id, [...(gamesOf.get(g.event_id) ?? []), g]);
  const results = [];
  const lacking = [];
  const idsOf = new Map();
  for (const m of matches) {
    const scored = (gamesOf.get(m.event_id) ?? []).filter(g => whole(g.home_score) && whole(g.away_score));
    const named = scored.every(g => typeof g.home === 'string' && g.home !== '' && typeof g.away === 'string' && g.away !== '');
    const one = scored.every(g => g.home_score === scored[0].home_score && g.away_score === scored[0].away_score);
    if (!whole(m.home_team_id) || !whole(m.away_team_id) || scored.length === 0 || !named || !one) {
      lacking.push(m.event_id);
      continue;
    }
    results.push({ home: m.home_team_id, away: m.away_team_id, homeScore: scored[0].home_score, awayScore: scored[0].away_score });
    for (const g of scored) for (const [name, id] of [[g.home, m.home_team_id], [g.away, m.away_team_id]]) idsOf.set(name, (idsOf.get(name) ?? new Set()).add(id));
  }
  if (lacking.length > 0) {
    return { ok: false, why: `${some(lacking.length, 'league match', 'league matches')} of ${matches.length} without one final score on file`, events: [...lacking].sort((a, b) => a - b).slice(0, 10) };
  }
  const crossed = [...idsOf.values()].filter(ids => ids.size > 1).length;
  if (crossed > 0) return { ok: false, why: `${some(crossed, 'club name meets', 'club names meet')} two provider team ids`, events: [] };
  const table = new Map();
  const add = (id, points) => {
    const team = table.get(id) ?? { played: 0, points: 0 };
    team.played += 1;
    team.points += points;
    table.set(id, team);
  };
  for (const r of results) {
    add(r.home, r.homeScore > r.awayScore ? 3 : r.homeScore === r.awayScore ? 1 : 0);
    add(r.away, r.awayScore > r.homeScore ? 3 : r.homeScore === r.awayScore ? 1 : 0);
  }
  return { ok: true, table, matches: results.length };
}

/**
 * The player's shots in one match, as `inputOf` reads them, from that match's stored shot list.
 * @param {unknown} list the `shotmap` of the match's stored full-time statistics, or anything else when no full-time copy with a shot list is stored
 * @param {{countsAsShot: Function, isOnTarget: Function}} rules the relay's shot rules
 */
export function shotsOf(list, playerId, eventId, rules) {
  const { countsAsShot, isOnTarget } = rules ?? {};
  if (typeof countsAsShot !== 'function' || typeof isOnTarget !== 'function') throw new Error("shotsOf needs the relay's shot rules (countsAsShot, isOnTarget)");
  if (!Array.isArray(list)) return { shots: [], read: { event_id: eventId, listed: null, counted: null, his: null, why: 'no full-time shot list on file for this match' } };
  const counted = list.filter(s => countsAsShot(s));
  const own = counted.filter(s => Number(s?.player_id) === playerId);
  const read = { event_id: eventId, listed: list.length, counted: counted.length, his: own.length, why: null };
  const unplaced = own.filter(s => !whole(s?.min)).length;
  if (unplaced > 0) return { shots: [], read: { ...read, why: `${some(unplaced, 'shot of his has', 'shots of his have')} no whole minute` } };
  const shots = own.map(s => ({
    event_id: eventId,
    minute: s.min,
    ...(whole(s.added) && s.added > 0 ? { added: s.added } : {}),
    ...(Number.isFinite(s.xg) ? { xg: s.xg } : {}),
    on_target: isOnTarget(s),
    goal: String(s?.type ?? '').toLowerCase() === 'goal',
  }));
  return { shots, read };
}

/**
 * The input for `inputOf` (src/PlayerIntel.fs), and a count of what was read to make it.
 * @param {ReturnType<typeof choose>} choice
 * @param {{league?: object[], matches?: object[], games?: object[]}} second the answers of `secondReads`, by name
 * @param {{player: {id: number, name: string}, shots: ReturnType<typeof shotsOf>|null, fetchedAt: string}} given
 */
export function assemble(choice, second, given) {
  const { player, shots, fetchedAt } = given;
  const inLeague = choice.league !== '' && choice.leagueSeason !== null;
  const points = inLeague ? pointsTable(second.matches ?? [], second.games ?? []) : { ok: false, why: 'no league season on file for this player', events: [] };
  const matchOf = new Map((second.matches ?? []).map(m => [m.event_id, m]));
  const cardsOf = new Map(choice.cards.map(c => [c.event_id, c]));
  const rows = choice.rows.map(r => {
    const out = tableRow(r);
    if (points.ok && r.competition === choice.league) {
      const m = matchOf.get(r.event_id);
      const opponent = !m ? null : r.side === 'home' ? m.away_team_id : r.side === 'away' ? m.home_team_id : null;
      const team = opponent === null ? undefined : points.table.get(opponent);
      if (team) out.opponent_points = Math.round((team.points / team.played) * 1000) / 1000;
    }
    const cards = cardsOf.get(r.event_id);
    if (cards && cards.most > 0) out.sending_off = true;
    else if (cards && cards.unknown === 0) out.sending_off = false;
    return out;
  });
  const theirs = new Map();
  for (const r of second.league ?? []) {
    if (r.player_id === player.id) continue;
    if (!theirs.has(r.player_id)) theirs.set(r.player_id, []);
    theirs.get(r.player_id).push(r);
  }
  const others = [...theirs].sort((a, b) => a[0] - b[0]).map(([player_id, list]) => ({ player_id, rows: list.sort(byDay).map(tableRow) }));
  const input = { player: { id: player.id, name: player.name }, league: choice.league, rows, others, shots: shots ? shots.shots : [], context: { ...CONTEXT, fetched_at: fetchedAt } };
  const written = [...choice.rows, ...(second.league ?? [])].map(r => r.written_at).sort();
  const reads = {
    version: READS,
    seasons: choice.seasons,
    league: choice.league || null,
    league_season: choice.leagueSeason,
    rows: rows.length,
    left_out: choice.leftOut,
    others: { players: others.length, rows: others.reduce((sum, o) => sum + o.rows.length, 0) },
    points: points.ok ? { stated: true, matches: points.matches, rows: rows.filter(r => 'opponent_points' in r).length } : { stated: false, why: points.why, events: points.events },
    sendings_off: { known: rows.filter(r => 'sending_off' in r).length, not_known: rows.filter(r => !('sending_off' in r)).length },
    shots: shots ? shots.read : { event_id: null, listed: null, counted: null, his: null, why: 'no match the player came on in' },
    written_to: written.length > 0 ? written[written.length - 1] : null,
  };
  return { input, reads };
}

/**
 * One player's answer, start to finish: the first reads, what they settle, the league's reads, the shot list of his last match, the input, the analyses.
 * @param {{playerId: number, name: string, league?: string}} ask
 * @param {{run: (reads: object[]) => Promise<object>, shotList: (competition: string, eventId: number) => Promise<unknown>, rules: object, now: string}} bring
 *   `run` answers statements by name; `shotList` gives the `shotmap` of a match's stored full-time statistics, or nothing when no full-time copy is stored; `now` is the read time
 * @param {(json: string) => string} analyse `recordJson` of the compiled analyses
 * @returns {Promise<{status: 'ok', reads: object, record: object} | {status: 'no_rows'} | {status: 'refused', why: string}>}
 */
export async function answer(ask, bring, analyse) {
  const first = await bring.run(firstReads(ask.playerId));
  if (first.rows.length === 0) return { status: 'no_rows' };
  const choice = choose(first, { league: ask.league });
  if (!choice.ok) return { status: 'refused', why: choice.why };
  const statements = secondReads(choice);
  const second = statements.length > 0 ? await bring.run(statements) : {};
  const shots = choice.last ? shotsOf(await bring.shotList(choice.last.competition, choice.last.event_id), ask.playerId, choice.last.event_id, bring.rules) : null;
  const { input, reads } = assemble(choice, second, { player: { id: ask.playerId, name: ask.name }, shots, fetchedAt: bring.now });
  const record = JSON.parse(analyse(JSON.stringify(input)));
  if (typeof record?.error === 'string') return { status: 'refused', why: record.error };
  return { status: 'ok', reads, record };
}
