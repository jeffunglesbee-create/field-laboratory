// The input of the one real player's record of the player plan's step 5 (2027-01-02), as it was built. Kept so the record can be traced;
// it is not a check and nothing runs it. It prints counts and checks only, never a row.
//
//   node outbox/player-intel-real-input-2027-01-02.mjs <out dir> <shot map file or -> <the relay's src/shot-figures.js> <query result files...>
//
// The query result files are the answers of three read-only queries on the relay's archive database (D1 field-archive), each saved whole:
//
//   SELECT 'row' AS t, json_array(player_id, event_id, competition, season_id, event_date, team_id, side, minutes, start, position, shot,
//          on_target, xg, goal, assist, pass, tackle, interception, duel_won, duel_lost, yellow, red, written_at) AS r
//     FROM bsd_player_match
//    WHERE ((competition='epl' AND season_id=1058)
//           OR event_id IN (SELECT event_id FROM bsd_player_match WHERE player_id=528 AND event_date >= '2026-07-01'))
//      AND event_date >= <from> AND event_date < <to>          -- three date ranges: to 2026-10-01, to 2026-11-15, and after
//   UNION ALL (first range only)
//   SELECT 'event' AS t, json_array(s.event_id, s.competition, s.season_id, s.event_date, s.home_team_id, s.away_team_id, s.outcome,
//          s.player_rows, g.home, g.away, g.home_score, g.away_score, g.id) AS r
//     FROM bsd_player_match_status s LEFT JOIN regular_season_games g ON g.bsd_event_id = s.event_id
//    WHERE (s.competition='epl' AND s.season_id=1058)
//       OR s.event_id IN (SELECT event_id FROM bsd_player_match WHERE player_id=528 AND event_date >= '2026-07-01')
//
// The shot map is the body of GET /bsd/events/<event>/shotmap on the relay, for the last match the player came on in.
// The result files and the shot map are data: parsed as JSON, nothing in them is run. The input it writes holds the provider's rows and
// is not committed; the record made from it carries the input's sha256.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

const PLAYER = 528, NAME = 'João Gomes', LEAGUE = 'epl', SEASON = 1058;
const [outDir, shotFile, shotRules, ...files] = process.argv.slice(2);
if (!outDir || !shotFile || !shotRules || files.length === 0) { console.error('usage: <out dir> <shot map file or -> <the relay\'s src/shot-figures.js> <query result files...>'); process.exit(2); }
const { countsAsShot, isOnTarget } = await import(resolve(shotRules));

const rows = [], events = [];
for (const f of files) {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  if (!Array.isArray(j) || j.length !== 1 || j[0].success !== true) throw new Error(`${f}: not one successful result`);
  for (const x of j[0].results) (x.t === 'row' ? rows : x.t === 'event' ? events : (() => { throw new Error('unknown tag'); })()).push(JSON.parse(x.r));
}
const R = { player: 0, event: 1, competition: 2, season: 3, date: 4, team: 5, side: 6, minutes: 7, start: 8, position: 9, shot: 10, on_target: 11, xg: 12, goal: 13,
  assist: 14, pass: 15, tackle: 16, interception: 17, duel_won: 18, duel_lost: 19, yellow: 20, red: 21, written_at: 22 };
const E = { event: 0, competition: 1, season: 2, date: 3, home: 4, away: 5, outcome: 6, player_rows: 7, homeName: 8, awayName: 9, homeScore: 10, awayScore: 11, archiveId: 12 };
const eventOf = new Map(events.map((e) => [e[E.event], e]));
const fail = (what) => { console.log(`FAIL ${what}`); process.exitCode = 1; };
const check = (ok, what) => (ok ? console.log(`ok   ${what}`) : fail(what));

// 1. The rows are whole and agree with the status table.
check(rows.length === new Set(rows.map((r) => `${r[R.event]}|${r[R.player]}`)).size, `${rows.length} rows, no (match, player) twice`);
check(events.length === eventOf.size, `${events.length} match lines, no match twice`);
const sides = [...new Set(rows.map((r) => r[R.side]))].sort();
check(sides.join() === 'away,home', `sides are home and away (${sides.join()})`);
const wrongTeam = rows.filter((r) => { const e = eventOf.get(r[R.event]); return !e || r[R.team] !== (r[R.side] === 'home' ? e[E.home] : e[E.away]); }).length;
check(wrongTeam === 0, `every row's team is its side's team in the status table (${wrongTeam} differ)`);
const perEvent = new Map(); for (const r of rows) perEvent.set(r[R.event], (perEvent.get(r[R.event]) || 0) + 1);
const shortEvents = events.filter((e) => perEvent.get(e[E.event]) !== e[E.player_rows]).length;
check(shortEvents === 0, `every match has as many rows here as the status table counts (${shortEvents} differ)`);
const wrongComp = rows.filter((r) => { const e = eventOf.get(r[R.event]); return r[R.competition] !== e[E.competition] || r[R.season] !== e[E.season] || r[R.date] !== e[E.date]; }).length;
check(wrongComp === 0, `every row's competition, season and date are its match's (${wrongComp} differ)`);

// 2. The archive's home side is the provider's home side: each provider team id meets exactly one archive name, home or away.
const league = events.filter((e) => e[E.competition] === LEAGUE && e[E.season] === SEASON);
const namesOf = new Map();
for (const e of league) for (const [id, name] of [[e[E.home], e[E.homeName]], [e[E.away], e[E.awayName]]]) namesOf.set(id, (namesOf.get(id) || new Set()).add(name));
// A match read the wrong way round would put a provider id beside the other club's name, so that name would meet two ids.
const idsOf = new Map();
for (const [id, names] of namesOf) for (const name of names) idsOf.set(name, (idsOf.get(name) || new Set()).add(id));
const crossed = [...idsOf.values()].filter((s) => s.size > 1).length;
const spelledTwice = [...namesOf].filter(([, s]) => s.size > 1).map(([id, s]) => `${id}: ${[...s].join(' / ')}`);
check(crossed === 0 && namesOf.size === 20, `${league.length} league matches: ${namesOf.size} provider team ids, ${idsOf.size} archive names, ${crossed} names meeting two ids`);
console.log(`     clubs the archive spells more than one way: ${spelledTwice.length ? spelledTwice.join('; ') : 'none'}`);
check(league.every((e) => Number.isInteger(e[E.homeScore]) && Number.isInteger(e[E.awayScore])), 'every league match has both scores as whole numbers');

// 3. Points a match of each league team over those matches.
const table = new Map();
const add = (id, pts) => { const t = table.get(id) || { played: 0, points: 0 }; t.played += 1; t.points += pts; table.set(id, t); };
for (const e of league) { const h = e[E.homeScore], a = e[E.awayScore]; add(e[E.home], h > a ? 3 : h === a ? 1 : 0); add(e[E.away], a > h ? 3 : h === a ? 1 : 0); }
const played = [...table.values()].map((t) => t.played);
console.log(`     league table from ${league.length} matches: ${table.size} teams, ${Math.min(...played)} to ${Math.max(...played)} played each, ${[...table.values()].reduce((s, t) => s + t.points, 0)} points in all`);

// 4. His rows, with what the caller adds.
const his = rows.filter((r) => r[R.player] === PLAYER).sort((a, b) => (a[R.date] < b[R.date] ? -1 : a[R.date] > b[R.date] ? 1 : a[R.event] - b[R.event]));
check(new Set(his.map((r) => r[R.event])).size === his.length, `${his.length} rows of the player, one a match`);
check(new Set(his.map((r) => r[R.team])).size === 1, 'one club in all of them');
const ofEvent = (id) => rows.filter((r) => r[R.event] === id);
const unknownReds = his.reduce((n, r) => n + ofEvent(r[R.event]).filter((x) => x[R.red] === null).length, 0);
check(unknownReds === 0, `no row of his matches has an unknown red card (${unknownReds})`);
const tableRow = (r) => ({ event_id: r[R.event], event_date: r[R.date], competition: r[R.competition], written_at: r[R.written_at], minutes: r[R.minutes], start: r[R.start],
  position: r[R.position], shot: r[R.shot], on_target: r[R.on_target], xg: r[R.xg], goal: r[R.goal], assist: r[R.assist], pass: r[R.pass], tackle: r[R.tackle],
  interception: r[R.interception], duel_won: r[R.duel_won], duel_lost: r[R.duel_lost], yellow: r[R.yellow], red: r[R.red] });
const mine = his.map((r) => {
  const e = eventOf.get(r[R.event]); const out = tableRow(r);
  if (r[R.competition] === LEAGUE && r[R.season] === SEASON) { const t = table.get(r[R.side] === 'home' ? e[E.away] : e[E.home]); out.opponent_points = Math.round((t.points / t.played) * 1000) / 1000; }
  out.sending_off = ofEvent(r[R.event]).some((x) => x[R.red] > 0);
  return out;
});
console.log(`     his rows: ${mine.length} (${mine.filter((m) => m.competition === LEAGUE).length} league, ${mine.filter((m) => m.competition !== LEAGUE).length} other: ${[...new Set(mine.filter((m) => m.competition !== LEAGUE).map((m) => m.competition))].join()}); with opponents' points ${mine.filter((m) => m.opponent_points !== undefined).length}; matches with a sending-off ${mine.filter((m) => m.sending_off).length}; first ${mine[0].event_date.slice(0, 10)}, last ${mine[mine.length - 1].event_date.slice(0, 10)}`);
const lastPlayed = [...mine].reverse().find((m) => typeof m.minutes === 'number' && m.minutes > 0);
console.log(`     last match he came on in: event ${lastPlayed ? lastPlayed.event_id : 'none'} (${lastPlayed ? lastPlayed.competition + ', ' + lastPlayed.event_date.slice(0, 10) : ''})`);

// 5. Everyone else in the league this season.
const byPlayer = new Map();
for (const r of rows) if (r[R.competition] === LEAGUE && r[R.season] === SEASON && r[R.player] !== PLAYER) byPlayer.set(r[R.player], [...(byPlayer.get(r[R.player]) || []), tableRow(r)]);
const others = [...byPlayer].sort((a, b) => a[0] - b[0]).map(([player_id, theirs]) => ({ player_id, rows: theirs.sort((a, b) => (a.event_date < b.event_date ? -1 : a.event_date > b.event_date ? 1 : a.event_id - b.event_id)) }));
console.log(`     others: ${others.length} players, ${others.reduce((s, o) => s + o.rows.length, 0)} league rows`);

// 6. His shots in that match, from its shot map, under the relay's shot rules.
let shots = [], shotNote = 'no shot map supplied';
if (shotFile !== '-' && lastPlayed) {
  const body = JSON.parse(readFileSync(shotFile, 'utf8'));
  const list = Array.isArray(body?.shotmap) ? body.shotmap : null;
  if (list === null) { shotNote = 'the answer has no shot list'; }
  else {
    const counted = list.filter((s) => countsAsShot(s));
    const own = counted.filter((s) => Number(s?.player_id) === PLAYER);
    const unclaimed = counted.filter((s) => s?.player_id === null || s?.player_id === undefined).length;
    const badMinute = own.filter((s) => !Number.isInteger(s?.min)).length;
    check(badMinute === 0, `each of his shots has a whole minute (${badMinute} without)`);
    shots = own.map((s) => ({ event_id: lastPlayed.event_id, minute: s.min, ...(Number.isInteger(s.added) && s.added > 0 ? { added: s.added } : {}), ...(Number.isFinite(s.xg) ? { xg: s.xg } : {}),
      on_target: isOnTarget(s), goal: String(s?.type ?? '').toLowerCase() === 'goal' }));
    shotNote = `shot list of ${list.length}, ${counted.length} counted, ${own.length} his, ${unclaimed} naming no player; read ${statSync(shotFile).mtime.toISOString()}`;
    check(lastPlayed.shot === null || lastPlayed.shot === own.length, `his shots in the shot map (${own.length}) are the row's count (${lastPlayed.shot})`);
  }
}
console.log(`     shots: ${shotNote}`);

const fetched = files.map((f) => statSync(f).mtime.toISOString()).sort().pop();
const input = { player: { id: PLAYER, name: NAME }, league: LEAGUE, rows: mine, others, shots,
  context: { provider: 'field_archive', from: "D1 field-archive: opponents' points from regular_season_games scores joined to bsd_player_match_status by event id; sendings-off from bsd_player_match red cards by event",
    field: 'home_score, away_score, red', fetched_at: fetched.replace(/\.\d+Z$/, 'Z') } };
const text = JSON.stringify(input);
writeFileSync(join(outDir, 'input.json'), text);
console.log(`     wrote input.json: ${text.length} characters, sha256 ${createHash('sha256').update(text).digest('hex')}, rows read at ${input.context.fetched_at}`);
