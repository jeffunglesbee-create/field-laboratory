#!/usr/bin/env node
/**
 * gio-lib.mjs — Canonical Game Intelligence Object (field.gio.v1) assembler.
 * LAB-FIRST-A: pure factual/statistical assembly + provenance tracking (ADR-002 / Rule F compliant).
 *
 * LEVEL WITH THE RELAY (2026-12-16, source-resilience Phase 4). assembleGio below mirrors field-relay-nba `src/gio-v1.js` assembleGioV1: the same identity block, the same
 * field-group provenance (`provenance.groups`: ok | unavailable | not_applicable | not_attempted), the same `sources.nhl` and `sources.bsd` (present only for a game that
 * adapter was asked about), the same rank of sources for venue, city, streams, period scores, leaders and the season series (ESPN's summary first, the slate, the NHL's own
 * documents, the archive, BSD last; a source with nothing never replaces one that has). What it does NOT mirror is how an input is FETCHED: the NHL adapter (`src/gio-nhl.js`),
 * the BSD adapter (`src/gio-bsd.js`) and the archive twin lookup (`src/gio-identity.js`) need hosts and a database this repository does not reach, so `assembleGio` takes their
 * ANSWERS as inputs (`nativeNhl`, `bsdVenue`, `identity`), in the shape the relay's own adapters return, and `fetchAndAssembleGio` (which reads three public relay routes)
 * passes none of the adapters' answers; it passes `identity`, whose BSD part (`bsdIdentityOf`) is the relay route's own rule read off the `/context/game` body. The mirror is held level by `scripts/check-gio-parity.mjs`, which runs this function and the relay's on the same real captures and fails on any
 * difference; this file's own self-test pins the same behaviour without the relay (the mutation table, `gio-*` entries).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OTA_NETWORKS = ['NBC', 'CBS', 'ABC', 'FOX', 'CW', 'ION', 'UNIVISION', 'TELEMUNDO'];

export function isOtaNetwork(label) {
  const up = String(label || '').toUpperCase().trim();
  return OTA_NETWORKS.some(n => new RegExp(`(^|[^A-Z0-9])${n}([^A-Z0-9]|$)`).test(up));
}

// A value counts as present when it is not null, undefined, an empty string or an empty list (the relay's rule, src/gio-v1.js). firstPresent walks the sources in the order given,
// the preferred source first, and returns the first present value with the NAME of the source it came from: a source that has nothing never replaces one that has.
const present = v => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
function firstPresent(candidates) {
  for (const [source, value] of candidates) if (present(value)) return { value, source };
  return { value: null, source: null };
}

// IDENTITY.BSD OF A SPORT (2026-12-16, the owner's order to add the fourteen keys). The relay's route (field-relay-nba src/gio-v1.js handleV2GioRoute) says `not_applicable` for a sport whose
// V2_LEAGUES entry has no numeric `bsdLeagueId`. For one that has it, it reads the BSD id off the archive row (`bsd_event_id`): `archive_stored` when that is a run of digits, `none` when
// the game has no row or the row has no id, `lookup_failed` when the archive read failed, `not_attempted` when the archive was not asked. `bsdIdentityOf` is that rule. BSD_COVERED_SPORTS is a
// COPY of the relay's table, not the source: the keys of V2_LEAGUES (field-relay-nba src/index.js) with a numeric `bsdLeagueId`, read 2026-12-16 at relay 93833be (all soccer). The copy is held
// by scripts/check-gio-parity.mjs, which runs the relay's own route over EVERY sport key of the relay's own table and fails on a key where the two disagree, so a key added to the relay, one
// removed, or a changed rule cannot pass unseen.
export const BSD_COVERED_SPORTS = Object.freeze([
  'epl', 'mls', 'ucl', 'europa', 'conference', 'uclqual', 'europaqual', 'conferencequal', 'eflchamp', 'eflcup', 'laliga', 'seriea', 'bundesliga', 'ligue1',
]);
export function bsdIdentityOf(sport, { contextOk = true, contextRow = null, briefAttempted = true } = {}) {
  if (!BSD_COVERED_SPORTS.includes(String(sport).toLowerCase())) return { bsd: 'not_applicable', bsdEventId: null };
  if (!briefAttempted) return { bsd: 'not_attempted', bsdEventId: null };
  if (!contextOk) return { bsd: 'lookup_failed', bsdEventId: null };
  const id = String(contextRow?.bsd_event_id ?? '');
  return /^\d+$/.test(id) ? { bsd: 'archive_stored', bsdEventId: id } : { bsd: 'none', bsdEventId: null };
}

// INDOOR OF A SPORT (2026-12-16, the owner's decision "Keep for basketball and hockey"; hockey's source changed 2026-12-17). The relay serves `venue.indoor` only for the sports in its
// INDOOR_SURFACE_FAMILIES and INDOOR_ROOF_FAMILIES (field-relay-nba src/gio-v1.js). Basketball: a non-grass surface implies a building for a court, not for football turf (Cramton Bowl,
// Mercedes-Benz Stadium and SoFi read `true` on 2026-12-15), and ESPN's summary venue has no roof key. Hockey: NOT the surface (owner, 2026-12-17: "Temporary rinks are built for outdoor games, so
// they can both be played on ice and be outdoors"; ESPN's summary says `grass false` for the 2026 Winter Classic, the 2026 Stadium Series and the 2026-12-31 Winter Classic, run 49945087546) but
// the ROOF flag on ESPN's SCOREBOARD venue, which the caller reads and passes as `roof`. For every other sport `indoor` is null whatever `grass` says. INDOOR_SPORT_FAMILIES is a COPY of the
// relay's table, not the source: the keys of the relay's V2_LEAGUES that its `sportFamilyOf` puts in one of those two lists' families, read 2026-12-16 at relay b3f6aa1 (nba, wnba, cbb: ESPN's
// `basketball`; nhl: `nhleSource`). The copy is held by scripts/check-gio-parity.mjs, which runs the relay's own `sportFamilyOf` over EVERY key of the relay's own table and fails on a key where
// the two disagree, so a key added, one removed, or a changed family cannot pass unseen.
export const INDOOR_SURFACE_FAMILIES = Object.freeze(['basketball']);
export const INDOOR_ROOF_FAMILIES = Object.freeze(['hockey']);
// The relay's LINESCORE_BOARD_FAMILIES (step 3, 2026-12-23): the sports whose period scores are read off ESPN's scoreboard when neither the slate nor the NHL gave them. This repository's fetch
// reads no scoreboard, so the rule reaches it only when a caller hands `board` in.
export const LINESCORE_BOARD_FAMILIES = Object.freeze(['football']);
export const INDOOR_SPORT_FAMILIES = Object.freeze({ nba: 'basketball', wnba: 'basketball', cbb: 'basketball', nhl: 'hockey' });
export const indoorFamilyOfSport = (sport) => INDOOR_SPORT_FAMILIES[String(sport).toLowerCase()] ?? null;

// The identity of a slate game when no route has resolved it: its own ESPN id (or not_attempted), its NHL id, and the BSD answer it is given (not_attempted when it is given none).
const identityOfSlate = (g, { bsd = 'not_attempted', bsdEventId = null } = {}) => ({ espn: g.espnEventId ? 'slate' : 'not_attempted', espnEventId: g.espnEventId || null, nhleGameId: g.nhleGameId != null ? String(g.nhleGameId) : null, bsd, bsdEventId });
// Two venue names are the same when they fold to the same letters and digits (the relay's `fold`, src/gio-identity.js: accents, case and punctuation do not make a difference).
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// The territory the NHL's own broadcast list is for, named in the group (relay src/gio-nhl.js NHL_NATIVE_TERRITORY).
const NHL_NATIVE_TERRITORY = 'US';

export function mlToProb(ml) {
  const n = Number(ml);
  if (!Number.isFinite(n) || n === 0) return null;
  return n < 0 ? (-n) / (-n + 100) : 100 / (n + 100);
}

// Same rule as the relay's computeImpliedWinProb (field-relay-nba src/gio-v1.js, changed 2026-12-15): the draw share follows the draw PRICE, `drawOdds.moneyLine`, present in 15 of 15
// soccer events probed 2026-12-15 (outbox/espn-summary-gio-fields-20261215T170705Z.*) and absent in the NBA and NHL events; `drawMoneyLine` was present in 0 of 15. This took a list of
// 9 sports, which left out 4 of the 15 probed competitions (eflchamp, eflone, efltwo, efltrophy).
export function computeImpliedWinProb(pickcenter) {
  if (!pickcenter) return null;
  const awayRaw = mlToProb(pickcenter.awayTeamOdds?.moneyLine);
  const homeRaw = mlToProb(pickcenter.homeTeamOdds?.moneyLine);
  if (awayRaw == null || homeRaw == null) return null;
  const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);
  const total = awayRaw + homeRaw + (drawRaw ?? 0);
  if (total <= 0) return null;
  const round3 = v => Math.round((v / total) * 1000) / 1000;
  return {
    away: round3(awayRaw),
    home: round3(homeRaw),
    draw: drawRaw != null ? round3(drawRaw) : null,
  };
}

// Same rule as the relay's (step 6, 2026-12-24): the summary's box score per side, only once the summary says the game is in play or completed; before the start the same list holds season figures. Baseball's
// grouped list serves the named figures only, basics first and then the advanced ones marked so, each with its group; a ratio with nothing to divide by is left out. An empty value is left out.
const BASEBALL_BASIC = {
  batting: ['atBats', 'runs', 'hits', 'doubles', 'triples', 'homeRuns', 'RBIs', 'walks', 'strikeouts', 'stolenBases', 'runnersLeftOnBase'],
  pitching: ['innings', 'hits', 'runs', 'earnedRuns', 'walks', 'strikeouts', 'homeRuns', 'pitches', 'strikes'],
  fielding: ['errors'],
};
const BASEBALL_ADVANCED = {
  batting: ['avg', 'onBasePct', 'slugAvg', 'OPS', 'isolatedPower', 'secondaryAvg', 'totalBases', 'extraBaseHits', 'plateAppearances', 'pitchesPerPlateAppearance', 'walkToStrikeoutRatio', 'hitByPitch', 'intentionalWalks', 'sacFlies', 'sacHits', 'GIDPs', 'caughtStealing'],
  pitching: ['ERA', 'WHIP', 'strikeoutsPerNineInnings', 'strikeoutToWalkRatio', 'opponentAvg', 'opponentOnBasePct', 'opponentSlugAvg', 'opponentOPS', 'battersFaced', 'pitchesPerInning', 'inheritedRunners', 'inheritedRunnersScored', 'wildPitches', 'battersHit', 'holds', 'saves', 'blownSaves'],
  fielding: ['assists', 'putouts', 'doublePlays', 'passedBalls'],
};
// ESPN sends 0 for a ratio with nothing to divide by (no walks, no innings yet), which is not a measurement. Each ratio names the figure of its group that must be above zero.
const BASEBALL_DIVISOR = {
  batting: { avg: 'atBats', slugAvg: 'atBats', isolatedPower: 'atBats', secondaryAvg: 'atBats', OPS: 'atBats', onBasePct: 'plateAppearances', pitchesPerPlateAppearance: 'plateAppearances', walkToStrikeoutRatio: 'strikeouts' },
  pitching: { ERA: 'thirdInnings', WHIP: 'thirdInnings', strikeoutsPerNineInnings: 'thirdInnings', pitchesPerInning: 'thirdInnings', strikeoutToWalkRatio: 'walks', opponentAvg: 'atBats', opponentSlugAvg: 'atBats', opponentOPS: 'atBats', opponentOnBasePct: 'battersFaced' },
};
const sentValue = s => typeof s?.name === 'string' && typeof s?.displayValue === 'string' && s.displayValue !== '';

function baseballFigures(sent) {
  const picked = [];
  for (const [tier, advanced] of [[BASEBALL_BASIC, false], [BASEBALL_ADVANCED, true]]) {
    for (const [group, names] of Object.entries(tier)) {
      const figures = sent.find(g => g?.name === group)?.stats || [];
      const figure = name => figures.find(s => s?.name === name);
      for (const name of names) {
        const s = figure(name);
        const divisor = BASEBALL_DIVISOR[group]?.[name];
        if (!sentValue(s) || (divisor && !(Number(figure(divisor)?.displayValue) > 0))) continue;
        picked.push({ name, label: s.displayName || null, value: s.displayValue, group, advanced });
      }
    }
  }
  return picked;
}

function extractTeamStatistics(summaryResp) {
  const type = summaryResp?.header?.competitions?.[0]?.status?.type;
  const started = type?.state === 'in' || (type?.state === 'post' && type?.completed === true);
  const sides = { away: null, home: null };
  let grouped = false;
  for (const t of started ? (summaryResp?.boxscore?.teams || []) : []) {
    if (t?.homeAway !== 'away' && t?.homeAway !== 'home') continue;
    const sent = Array.isArray(t.statistics) ? t.statistics : [];
    const isGrouped = sent.some(x => Array.isArray(x?.stats));
    if (isGrouped) grouped = true;
    const out = isGrouped ? baseballFigures(sent) : sent.filter(sentValue).map(x => ({ name: x.name, label: x.label || null, value: x.displayValue }));
    if (out.length) sides[t.homeAway] = out;
  }
  return { sides, grouped, notStarted: Boolean(type) && !started };
}

function extractLeaders(summaryResp, leaderWindow = null) {
  const groups = Array.isArray(summaryResp?.leaders) ? summaryResp.leaders : [];
  const out = [];
  for (const teamGroup of groups) {
    const teamAbbr = teamGroup?.team?.abbreviation || null;
    for (const cat of (teamGroup?.leaders || [])) {
      const top = cat?.leaders?.[0];
      if (!top) continue;
      out.push({
        category: cat.name || cat.displayName || 'stat',
        label: cat.shortDisplayName || cat.displayName || null,
        player: top.athlete?.displayName || top.athlete?.shortName || null,
        teamAbbr,
        displayValue: top.displayValue ?? null,
        window: leaderWindow,
      });
    }
  }
  return out;
}

// Same rule as the relay's (2026-12-15): a summary with no `injuries` list says nothing about injuries, so null; a list that is present and has no entry for a team is 0 for that team.
function extractInjuriesCount(summaryResp, awayId, homeId) {
  if (!Array.isArray(summaryResp?.injuries)) return null;
  const groups = summaryResp.injuries;
  let away = 0;
  let home = 0;
  for (const g of groups) {
    const tid = String(g?.team?.id || '');
    const cnt = Array.isArray(g?.injuries) ? g.injuries.length : 0;
    if (awayId && tid === String(awayId)) away += cnt;
    else if (homeId && tid === String(homeId)) home += cnt;
  }
  return { away, home };
}

// Step 2a (2026-12-23), the relay's rule: the reader passes a probable's figures through as ESPN sent them and gives '' for a short name it did not send; a GIO field that is absent
// is null. `records` is null when the event carries no record of any kind, `probable` without a named starter.
const orNull = v => (v === undefined || v === '' ? null : v);
// `situation` is served in the keys its sport reads and no other sport's. Every sport not listed (soccer, basketball, hockey) serves the last play only.
const SITUATION_KEYS = {
  football: ['downDistanceText', 'down', 'distance', 'isRedZone', 'lastPlay'],
  baseball: ['outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird', 'lastPlay'],
};
const allNull = o => Object.values(o).every(v => v === null);

// The live facts of one scoreboard event, as the GIO serves them (step 2b). Each follows the line's own rule (src/game-line.js): a situation is read only while the game is in
// play, and goals and red cards only once it has started. A list ESPN sent empty stays an empty list: nothing happened. An object with no value in it is null.
function boardLive(facts, sportFamily) {
  if (!facts) return { status: null, situation: null, scoring: null, scoreboard: null };
  const status = { detail: facts.status, clock: facts.clock, period: facts.period };
  let situation = null;
  if (facts.state === 'in' && facts.situation) {
    const kept = Object.fromEntries((SITUATION_KEYS[sportFamily] ?? ['lastPlay']).map(k => [k, facts.situation[k] ?? null]));
    if (!allNull(kept)) situation = kept;
  }
  const scoring = facts.state !== 'pre' ? facts.scoring : null;
  const scoreboard = {
    series: facts.series,
    odds: facts.odds && !allNull(facts.odds) ? facts.odds : null,
    indoor: typeof facts.venue.indoor === 'boolean' ? facts.venue.indoor : null,
    broadcast: facts.broadcast,
  };
  return { status: allNull(status) ? null : status, situation, scoring, scoreboard: allNull(scoreboard) ? null : scoreboard };
}

// One side's period scores off the scoreboard, as numbers, one per period played. An entry that is not a number is null in its place, and a list with no number in it is null.
function boardLinescores(side) {
  const lines = (side?.linescores ?? []).map(v => (present(v) && Number.isFinite(Number(v)) ? Number(v) : null));
  return lines.some(v => v !== null) ? lines : null;
}

// `teamLeaders` is the scoreboard's own list for that side (at most three), labelled by the game's state as the line labels it; it is not `leaders[]`, which comes from another feed.
// For football once play starts the scoreboard lists leaders on the game; the relay's reader gives each side the categories its own player leads.
function boardSide(team, state = null) {
  const rec = team?.records ?? null;
  const records = rec && Object.values(rec).some(v => present(v))
    ? { total: orNull(rec.total), home: orNull(rec.home), road: orNull(rec.road), conference: orNull(rec.conference) }
    : null;
  const p = team?.probable ?? null;
  const window = state === 'pre' ? 'season' : (state ? 'game' : null);
  const teamLeaders = team?.leaders?.length ? team.leaders.map(l => ({ category: orNull(l.cat), player: l.player, displayValue: l.value, window })) : null;
  return {
    shortName: orNull(team?.shortName ?? null),
    rank: team?.rank ?? null,
    records,
    probable: p ? { player: p.player, wins: orNull(p.wins), losses: orNull(p.losses), era: orNull(p.era) } : null,
    teamLeaders,
    shootoutScore: team?.shootoutScore ?? null,
  };
}

export function assembleGio({
  slateGame,
  contextResp = null,
  summaryResp = null,
  slateOk = Boolean(slateGame),
  contextOk = contextResp !== null,
  summaryOk = summaryResp !== null,
  assembledAt = new Date().toISOString(),
  // The inputs the relay's assembler has beyond these (field-relay-nba src/gio-v1.js), with the relay's defaults.
  // nativeNhl: the NHL adapter's answer (relay src/gio-nhl.js extractNhlNative), null when it was not asked. identity: how the ESPN event id (and the BSD id) was obtained, the
  // relay route's `{ espn, espnEventId, nhleGameId, bsd, bsdEventId }`. summaryAttempted / briefAttempted: whether ESPN's summary / the archive's briefs were asked at all, which is what
  // separates `unavailable` from `not_attempted` in provenance.groups. bsdVenue: the BSD adapter's answer (relay src/gio-bsd.js fetchBsdVenue), null when BSD was not asked.
  nativeNhl = null,
  identity = null,
  summaryAttempted = summaryResp !== null,
  briefAttempted = contextResp !== null,
  bsdVenue = null,
  // bsdLineups: the BSD adapter's answer about who is unavailable (relay src/gio-bsd.js extractBsdUnavailable / fetchBsdLineups), null when it was not asked. This repository cannot reach BSD, so
  // like bsdVenue it is taken as given, in the shape the relay's adapter returns.
  bsdLineups = null,
  // bsdIncidents: the BSD adapter's goals, cards and shootout (relay src/gio-bsd.js fetchBsdIncidents), null when it was not asked. Taken as given, like the two above.
  bsdIncidents = null,
  // sportFamily: the relay's `sportFamilyOf(the league's V2_LEAGUES entry)`. Only INDOOR_SURFACE_FAMILIES (from the surface) and INDOOR_ROOF_FAMILIES (from `roof`) get an `indoor`; a caller that
  // passes nothing gets null for it.
  sportFamily = null,
  // roof: the relay's `fetchEspnRoof` answer ({ asked, ok, indoor, reason }), null when ESPN's scoreboard was not asked. This repository's fetch (fetchAndAssembleGio) does not ask it: the relay's
  // /espn-summary route serves `/summary` paths only, so no public relay route serves a scoreboard to it, and a hockey game assembled there gets `indoor: null` and no `sources.scoreboard`.
  roof = null,
  // board: the relay's `boardOfRead` answer ({ asked, facts }; `facts` is its scoreboardFacts object), null when ESPN's scoreboard was not asked. Taken as given, as `roof` is: this
  // repository's fetch cannot read a scoreboard, so an object assembled there has these fields null and their three groups `not_attempted`.
  board = null,
}) {
  const g = slateGame || {};
  const nat = nativeNhl;
  const ident = identity || identityOfSlate(g);
  const ctxGame = contextResp?.game || null;
  const venueInfo = summaryResp?.gameInfo?.venue || null;
  const pc = Array.isArray(summaryResp?.pickcenter) ? summaryResp.pickcenter[0] : null;
  const streamPick = firstPresent([['slate', Array.isArray(g.streams) ? g.streams : null], ['nhl_native', nat?.streams]]);
  const streams = streamPick.value ?? [];
  const awayId = ctxGame?.away_team_id ?? pc?.awayTeamOdds?.teamId ?? null;
  const homeId = ctxGame?.home_team_id ?? pc?.homeTeamOdds?.teamId ?? null;

  // GET /context/game/{id} serves `archive` as { gameBriefs, slateBrief, priorBrief } and has no `briefs` key (field-relay-nba src/index.js, findBriefs;
  // asked of the DEPLOYED Worker 2026-12-15, run 49509817319, data/context-game-NBA_2026-12-13_e401910098.json). `archive.briefs` is the /context/date shape,
  // and reading it here left context.brief null beside a context source of 'ok' while the game had 5 stored briefs. gameBriefs is newest first, of any
  // brief_type (game_brief, night_owl, game_recap, pre_game in that capture): the newest one is taken, and its type is served beside the text (owner, 2026-12-15:
  // "Besides the text"). The game row's `note` is NOT a brief and is not a fallback for one: in ARCHIVE_DB it is an event or venue label (NBA 72 of 457 rows,
  // 14 to 23 characters; golf 'Rico Hoey -14'; read from D1 2026-12-15), so as a fallback it put a label in `brief` with nothing to say it was one.
  const storedBrief = Array.isArray(contextResp?.archive?.gameBriefs) ? contextResp.archive.gameBriefs[0] : null;
  const brief = storedBrief?.brief_text ? storedBrief.brief_text : null;
  const briefType = brief ? (storedBrief.brief_type || null) : null;

  const seriesPick = firstPresent([
    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],
    ['nhl_native', nat?.seasonSeriesSummary],
  ]);
  const seasonSeriesSummary = seriesPick.value;

  // Field-group provenance, one record per group: `state` and the `source` of the value (the relay's words, src/gio-v1.js).
  //   ok             a value is present; `source` names where it came from (espn_summary, nhl_native, slate, archive, bsd)
  //   unavailable    no value, and a source that could carry it was asked (or is the slate) and did not supply it
  //   not_applicable no value, and the game's state means none can exist (a game that has not started has no period scores)
  //   not_attempted  no value, and the source that could carry it was not asked (ESPN's summary needs an ESPN id; the archive needs an id to look up)
  // Every number in the object is a number a source sent: an absent one is null here and `unavailable` there, never 0.
  const asked = summaryAttempted || nat !== null;
  const venueName = firstPresent([['espn_summary', venueInfo?.fullName], ['slate', g.venue], ['nhl_native', nat?.venue?.name], ['archive', ctxGame?.venue], ['bsd', bsdVenue?.venue?.name]]);
  const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]);
  const nameConflict = present(venueInfo?.fullName) && present(nat?.venue?.name) && fold(venueInfo.fullName) !== fold(nat.venue.name)
    ? { espn_summary: venueInfo.fullName, nhl_native: nat.venue.name } : null;
  // BSD ranks last, so when it was asked and named the venue differently from the source that won, the GIO keeps the winner's name and records what BSD said (never a silent overwrite).
  const bsdName = bsdVenue?.venue?.name;
  const bsdConflict = present(bsdName) && present(venueName.value) && venueName.source !== 'bsd' && fold(venueName.value) !== fold(bsdName)
    ? { [venueName.source]: venueName.value, bsd: bsdName } : null;
  const leaderWindow = g.state === 'pre' ? 'season' : (g.state ? 'game' : null);
  const natLeadersWithWindow = Array.isArray(nat?.leaders)
    ? nat.leaders.map(l => ({ ...l, window: leaderWindow }))
    : nat?.leaders;
  const leadersPick = firstPresent([['espn_summary', extractLeaders(summaryResp, leaderWindow)], ['nhl_native', natLeadersWithWindow]]);
  // Who is unavailable: BSD's list ranks first (the only source with names, reasons and suspensions) and serves only when it holds at least one entry; ESPN's count is the answer when BSD gave none.
  // Same rule as the relay's (2026-12-16).
  const bsdUnavail = bsdLineups && bsdLineups.unavailablePlayers ? bsdLineups : null;
  const injuriesPick = firstPresent([['bsd', bsdUnavail?.injuriesCount], ['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)]]);
  const injuriesCount = injuriesPick.value;
  const bsdInjuriesNote = bsdLineups ? {
    ...(bsdLineups.reason ? { bsd: bsdLineups.reason } : {}),
    ...(bsdLineups.lineupStatus !== null ? { lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta } : {}),
    ...(bsdLineups.uncounted ? { uncounted: bsdLineups.uncounted } : {}),
    ...(bsdLineups.dropped ? { dropped: bsdLineups.dropped } : {}),
  } : {};
  const teamStats = extractTeamStatistics(summaryResp);
  const facts = board?.facts ?? null;
  // The scoreboard is the last source for period scores, for the families above, and never for a game the slate says has not started.
  const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';
  const linescoresAway = g.linescores?.away || nat?.linescores?.away || (boardLines ? boardLinescores(facts?.away) : null);
  const linescoresHome = g.linescores?.home || nat?.linescores?.home || (boardLines ? boardLinescores(facts?.home) : null);
  const awayFacts = boardSide(facts?.away, facts?.state);
  const homeFacts = boardSide(facts?.home, facts?.state);
  const live = boardLive(facts, sportFamily);
  // Goals and cards: ESPN's scoreboard, and BSD's incidents where ESPN supplied none, for a match under way or over. A shootout's score follows the same order.
  const bsdScored = !live.scoring && g.state !== 'pre' && bsdIncidents?.scoring ? bsdIncidents : null;
  const scoring = live.scoring ?? bsdScored?.scoring ?? null;
  const shootoutOf = (read, side) => read.shootoutScore ?? bsdScored?.shootout?.[side] ?? null;
  const teamRead = [awayFacts, homeFacts].some(x => x.shortName !== null || x.rank !== null || x.records !== null);
  const probablesRead = Boolean(awayFacts.probable || homeFacts.probable);
  // These groups also say when their source's answer left its origin (the relay's fetchedAtOf): null where a group names no source, or where the time could not be read.
  const boardFetchedAt = board?.fetchedAt ?? null;
  const boardGroup = has => ({ state: has ? 'ok' : (board?.asked ? 'unavailable' : 'not_attempted'), source: has ? 'espn_scoreboard' : null, fetchedAt: has ? boardFetchedAt : null });
  // Two further states, for groups only: `not_applicable` (the game's state means none can exist) and `empty` (the source was asked and answered "none": a 0-0 match).
  const nothingYet = { state: 'not_applicable', source: null, fetchedAt: null };
  const noEvents = x => !x.goals.length && !x.redCards.length && !x.yellowCards.length;
  const scoringGroup = bsdScored ? { state: noEvents(bsdScored.scoring) ? 'empty' : 'ok', source: 'bsd', fetchedAt: bsdScored.fetchedAt ?? null }
    : facts?.state === 'pre' ? nothingYet
    : live.scoring && noEvents(live.scoring) ? { state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }
    : live.scoring === null && bsdIncidents ? { state: 'unavailable', source: null, fetchedAt: null }
    : boardGroup(live.scoring !== null);
  const groups = {
    identity: ['slate', 'archive_twin'].includes(ident.espn)
      ? { state: 'ok', source: ident.espn }
      : { state: ident.espn === 'not_attempted' ? 'not_attempted' : 'unavailable', source: null, reason: ident.espn },
    venue: { state: venueName.value ? 'ok' : 'unavailable', source: venueName.source, citySource: venueCity.source, ...(nameConflict || bsdConflict ? { conflict: nameConflict || bsdConflict } : {}), ...(bsdVenue && !bsdVenue.venue ? { bsd: bsdVenue.reason || 'unavailable' } : {}) },
    broadcast: { state: streamPick.value ? 'ok' : 'unavailable', source: streamPick.source, ...(streamPick.source === 'nhl_native' ? { territory: NHL_NATIVE_TERRITORY } : {}) },
    linescores: {
      state: g.state === 'pre' ? 'not_applicable' : (linescoresAway || linescoresHome ? 'ok' : 'unavailable'),
      source: g.state === 'pre' ? null : (g.linescores?.away || g.linescores?.home ? 'slate' : (nat?.linescores?.away || nat?.linescores?.home ? 'nhl_native' : (linescoresAway || linescoresHome ? 'espn_scoreboard' : null))),
    },
    leaders: { state: leadersPick.value ? 'ok' : (asked ? 'unavailable' : 'not_attempted'), source: leadersPick.source },
    statistics: teamStats.sides.away || teamStats.sides.home
      ? { state: 'ok', source: 'espn_summary' }
      : teamStats.notStarted || g.state === 'pre'
        ? { state: 'not_applicable', source: null }
        : { state: summaryAttempted ? 'unavailable' : 'not_attempted', source: null, ...(teamStats.grouped ? { reason: 'grouped_figures_not_served' } : {}) },
    market: { state: pc ? 'ok' : (summaryAttempted ? 'unavailable' : 'not_attempted'), source: pc ? 'espn_summary' : null },
    injuries: { state: injuriesCount !== null ? 'ok' : (summaryAttempted || bsdLineups ? 'unavailable' : 'not_attempted'), source: injuriesPick.source, ...bsdInjuriesNote },
    series: { state: seriesPick.value ? 'ok' : (asked ? 'unavailable' : 'not_attempted'), source: seriesPick.source },
    brief: { state: brief ? 'ok' : (briefAttempted ? 'unavailable' : 'not_attempted'), source: brief ? 'archive' : null },
    scoreboard: boardGroup(facts !== null),
    team: boardGroup(teamRead),
    probables: boardGroup(probablesRead),
    status: boardGroup(live.status !== null),
    situation: facts?.state && facts.state !== 'in' ? nothingYet : boardGroup(live.situation !== null),
    scoring: scoringGroup,
  };

  const contextSource = !contextOk
    ? 'unavailable'
    : (contextResp?.resolved ? 'ok' : 'not_archived');

  return {
    schema: 'field.gio.v1',
    id: g.id || (g.espnEventId ? `espn:${g.espnEventId}` : null),
    archiveId: ctxGame?.id || null,
    espnEventId: ident.espnEventId,
    // How the ESPN id was obtained, and every provider id the game is known by (crosswalk metadata: none of them is the GIO's identity, `id` is).
    // identity.bsd: how the BSD id was obtained (archive_stored, none, lookup_failed, not_attempted) or not_applicable for a sport BSD does not cover.
    identity: { espn: ident.espn, bsd: ident.bsd ?? 'not_attempted', providerIds: { espn: ident.espnEventId, nhle: ident.nhleGameId, bsd: ident.bsdEventId ?? null } },
    sport: g.sport || null,
    league: g.league || null,
    state: g.state || null,
    start: g.start || ctxGame?.start_time || null,
    venue: {
      name: venueName.value,
      city: venueCity.value,
      state: venueInfo?.address?.state || null,
      // `grass` is the playing SURFACE, not a roof (the relay's comment, 2026-12-15): served as indoor from the surface only for the sports in INDOOR_SURFACE_FAMILIES (owner, 2026-12-16); for hockey
      // it is ESPN's scoreboard roof flag, never the surface (2026-12-17); null for every other sport. A venue with no `grass` key says nothing either: null, not false.
      indoor: INDOOR_ROOF_FAMILIES.includes(sportFamily)
        ? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)
        : (INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null),
    },
    broadcast: {
      streams,
      hasOta: streams.some(s => isOtaNetwork(s?.label)),
    },
    competitors: {
      away: {
        name: g.away?.name || ctxGame?.away || null,
        abbr: g.away?.abbr || null,
        score: g.away?.score ?? ctxGame?.away_score ?? null,
        linescores: linescoresAway,
        statistics: teamStats.sides.away,
        ...awayFacts,
        shootoutScore: shootoutOf(awayFacts, 'away'),
      },
      home: {
        name: g.home?.name || ctxGame?.home || null,
        abbr: g.home?.abbr || null,
        score: g.home?.score ?? ctxGame?.home_score ?? null,
        linescores: linescoresHome,
        statistics: teamStats.sides.home,
        ...homeFacts,
        shootoutScore: shootoutOf(homeFacts, 'home'),
      },
    },
    // The live facts of ESPN's scoreboard, each null when the scoreboard was not read or carried none (`provenance.groups` says which).
    status: live.status,
    situation: live.situation,
    scoring,
    // `scoreboard.*` sits beside the other feeds' values (`market`, `context.seasonSeriesSummary`, `venue.indoor`, `broadcast.streams`), which it does not replace: two feeds, both named.
    scoreboard: live.scoreboard,
    market: pc ? {
      provider: pc.provider?.name || null,
      details: pc.details || null,
      overUnder: pc.overUnder ?? null,
      moneyline: {
        away: pc.awayTeamOdds?.moneyLine ?? null,
        home: pc.homeTeamOdds?.moneyLine ?? null,
      },
      impliedWinProb: computeImpliedWinProb(pc),
    } : null,
    leaders: leadersPick.value ?? [],
    context: {
      brief,
      briefType,
      injuriesCount,
      suspensionsCount: bsdUnavail?.suspensionsCount ?? null,
      unavailablePlayers: bsdUnavail?.unavailablePlayers ?? null,
      seasonSeriesSummary,
      round: facts?.round ?? null,
      note: facts?.note ?? null,
    },
    provenance: {
      assembledAt,
      sources: {
        slate: slateOk ? 'ok' : 'unavailable',
        context: contextSource,
        summary: summaryOk ? 'ok' : 'unavailable',
        // Present only for a game the NHL adapter was asked about.
        ...(nat ? { nhl: nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable' } : {}),
        // Present only for a game whose roof flag was asked of ESPN's scoreboard (hockey with an ESPN id): ok when the scoreboard named the event and its venue carried the flag, unavailable otherwise.
        ...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {}),
        // Present only for a game BSD was asked about: ok when any BSD document supplied a value that was used.
        ...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable' } : {}),
      },
      groups,
    },
  };
}

export async function fetchAndAssembleGio({
  sport = 'nba',
  date,
  eventId,
  relayBase = 'https://field-relay-nba.jeffunglesbee.workers.dev',
  espnPath = 'basketball/nba',
}) {
  const slateRes = await fetch(`${relayBase}/v2/games?sport=${encodeURIComponent(sport)}&date=${encodeURIComponent(date)}`);
  const slateOk = slateRes.ok;
  const slateJson = slateOk ? await slateRes.json() : { games: [] };
  const slateGame = eventId
    ? (slateJson.games || []).find(x => x.espnEventId === String(eventId) || x.id === String(eventId))
    : (slateJson.games || [])[0];

  if (!slateGame) {
    throw new Error(`No ${sport} game found for date=${date}${eventId ? ` eventId=${eventId}` : ''}`);
  }

  const [ctxRes, sumRes] = await Promise.all([
    fetch(`${relayBase}/context/game/${encodeURIComponent(slateGame.id)}`).catch(() => null),
    slateGame.espnEventId
      ? fetch(`${relayBase}/espn-summary/sports/${espnPath}/summary?event=${encodeURIComponent(slateGame.espnEventId)}`).catch(() => null)
      : Promise.resolve(null),
  ]);

  const contextOk = Boolean(ctxRes && ctxRes.ok);
  const summaryOk = Boolean(sumRes && sumRes.ok);
  const contextResp = contextOk ? await ctxRes.json() : null;
  const summaryResp = summaryOk ? await sumRes.json() : null;

  // This function asks /context/game for every game and asks the summary only for a game with an ESPN id, so those two are what was ATTEMPTED whether or not they answered
  // (the group of a source that was asked and did not answer is `unavailable`, of one that was not asked `not_attempted`). It does not reach the NHL's documents, BSD or the
  // archive's twin lookup (no public relay route serves them), so `identity.espn` is the slate's own ESPN id or not_attempted. `identity.bsd` is the relay route's rule (`bsdIdentityOf`) read
  // off the body of /context/game, which carries the archive row's `bsd_event_id` (read 2026-12-16 on 13 BSD-covered games: the same id the relay's /v2/gio served, on every one).
  return assembleGio({
    slateGame, contextResp, summaryResp, slateOk, contextOk, summaryOk, summaryAttempted: Boolean(slateGame.espnEventId), briefAttempted: true, sportFamily: indoorFamilyOfSport(sport),
    identity: identityOfSlate(slateGame, bsdIdentityOf(sport, { contextOk, contextRow: contextResp?.game ?? null, briefAttempted: true })),
  });
}

// The self-test. Each scenario is named, and a failed assertion is reported under its scenario's name.
//
// The context response in the "real capture" scenario is data/context-game-NBA_2026-12-13_e401910098.json, the deployed relay's own body (run 49509817319,
// 2026-12-15), not a stand-in written from the relay's source. The ESPN summary stand-ins (pickcenter, leaders, injuries, gameInfo) are NOT captures: they
// are shaped as the assembler reads them, and the live evidence (outbox/gio-live-2026-12-13-401910098-*.json) is what shows that venue, market,
// injuries and the season series read out of the real summary.
async function runSelfTest() {
  const here = dirname(fileURLToPath(import.meta.url));
  const capture = JSON.parse(readFileSync(join(here, '..', 'data', 'context-game-NBA_2026-12-13_e401910098.json'), 'utf8'));
  const scenarios = [];
  const scenario = (name, fn) => scenarios.push([name, fn]);
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  // Runs fn with the global fetch replaced by `router(url)`, which answers with reply(...) or throws (a network failure); returns what fn returns.
  const withFetch = async (router, fn) => {
    const real = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async url => { calls.push(String(url)); return router(String(url)); };
    try { return await fn(calls); } finally { globalThis.fetch = real; }
  };
  const team = (name, abbr, score) => ({ name, abbr, score });

  scenario('a full object: the slate, the context, the summary', () => {
    const sample = assembleGio({
      slateGame: {
        id: 'espn:401910098',
        espnEventId: '401910098',
        sport: 'nba',
        league: 'NBA',
        state: 'final',
        start: '2026-12-13T20:00Z',
        away: team('Boston Celtics', 'BOS', 115),
        home: team('Brooklyn Nets', 'BKN', 105),
        linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] },
        venue: 'Barclays Center',
        streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }],
      },
      contextResp: { ok: true, resolved: true, game: { id: 'NBA_2026-12-13_e401910098', away_team_id: '2', home_team_id: '17' } },
      summaryResp: {
        gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } },
        pickcenter: [{
          provider: { name: 'DraftKings' },
          details: 'BOS -7.5',
          overUnder: 213.5,
          awayTeamOdds: { moneyLine: -316, teamId: '2' },
          homeTeamOdds: { moneyLine: 255, teamId: '17' },
        }],
        leaders: [{ team: { abbreviation: 'BOS' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }] }],
        injuries: [{ team: { id: '2' }, injuries: [{ id: '1' }] }],
      },
      assembledAt: '2026-12-14T17:20:00Z',
      sportFamily: 'basketball',
    });
    assert.equal(sample.schema, 'field.gio.v1');
    assert.equal(sample.archiveId, 'NBA_2026-12-13_e401910098');
    assert.equal(sample.venue.indoor, true);
    assert.equal(sample.broadcast.hasOta, false);
    assert.equal(sample.market.impliedWinProb.away > 0.7, true);
    assert.equal(sample.context.injuriesCount.away, 1);
    assert.equal(sample.provenance.sources.context, 'ok');
    assert.equal(sample.leaders[0].player, 'Jayson Tatum');
  });

  scenario('an unarchived game and an unavailable summary never read as ok', () => {
    const degraded = assembleGio({
      slateGame: { id: 'espn:999', sport: 'nba', away: { name: 'A', score: 0 }, home: { name: 'B', score: 0 } },
      contextResp: { ok: true, resolved: false, game: null },
      summaryResp: null,
      slateOk: true,
      contextOk: true,
      summaryOk: false,
    });
    assert.equal(degraded.provenance.sources.context, 'not_archived');
    assert.equal(degraded.provenance.sources.summary, 'unavailable');
    assert.equal(degraded.market, null);
    assert.equal(degraded.venue.indoor, null, 'no summary: indoor is unknown (null), not outdoor (false)');
  });

  scenario("the deployed relay's own /context/game body: the brief is the newest of archive.gameBriefs", () => {
    assert.equal(Object.hasOwn(capture.archive, 'briefs'), false, 'the capture is the route this scenario is about: it has no archive.briefs');
    const text = capture.archive.gameBriefs[0].brief_text;
    assert.equal(typeof text === 'string' && text.length > 0, true);
    const gio = assembleGio({
      slateGame: { id: 'espn:401910098', espnEventId: '401910098', sport: 'nba', away: team('Boston Celtics', 'BOS', 115), home: team('Brooklyn Nets', 'BKN', 105) },
      contextResp: capture,
      summaryResp: { injuries: [{ team: { id: '2' }, injuries: [{}, {}, {}] }, { team: { id: '17' }, injuries: [{}] }] },
    });
    assert.equal(gio.context.brief, text);
    assert.equal(gio.context.briefType, capture.archive.gameBriefs[0].brief_type);
    assert.equal(gio.context.briefType, 'game_brief', 'the type beside the text, from the capture');
    assert.equal(gio.archiveId, capture.game.id);
    assert.equal(gio.provenance.sources.context, 'ok');
    assert.deepEqual(gio.context.injuriesCount, { away: 3, home: 1 }, "each team's injury list counts toward its own side (ids from the capture's game row)");
  });

  scenario('the brief: null, with a null type, when there is no stored brief (the game row note is an event label, not a brief); archive.briefs is not a key of this route; a brief with no type has a null one', () => {
    const ctx = (archive, note) => ({ ok: true, resolved: true, game: { id: 'X', note }, archive });
    const slateGame = { id: 'g1', sport: 'nba' };
    const none = { gameBriefs: [], slateBrief: null, priorBrief: null };
    for (const c of [assembleGio({ slateGame, contextResp: ctx(none, 'Frisco Football Classic') }), assembleGio({ slateGame, contextResp: ctx(none, null) })]) {
      assert.equal(c.context.brief, null);
      assert.equal(c.context.briefType, null);
    }
    const wrongKey = assembleGio({ slateGame, contextResp: ctx({ briefs: [{ brief_type: 'game_brief', brief_text: 'WRONG KEY' }], gameBriefs: [] }, null) });
    assert.equal(wrongKey.context.brief, null);
    assert.equal(wrongKey.context.briefType, null);
    const typed = assembleGio({ slateGame, contextResp: ctx({ gameBriefs: [{ brief_type: 'night_owl', brief_text: 'Newest.' }, { brief_type: 'game_brief', brief_text: 'Older.' }] }, null) });
    assert.deepEqual([typed.context.brief, typed.context.briefType], ['Newest.', 'night_owl'], 'the first of gameBriefs, with its own type');
    const untyped = assembleGio({ slateGame, contextResp: ctx({ gameBriefs: [{ brief_text: 'No type.' }] }, null) });
    assert.deepEqual([untyped.context.brief, untyped.context.briefType], ['No type.', null], 'a missing brief_type is null, not a guess');
    const empty = assembleGio({ slateGame, contextResp: ctx({ gameBriefs: [{ brief_type: 'game_brief', brief_text: '' }] }, null) });
    assert.deepEqual([empty.context.brief, empty.context.briefType], [null, null], 'a brief with no text has no type');
  });

  scenario('a score of 0 is a score; a missing score is the archive row\'s', () => {
    const ctxResp = { ok: true, resolved: true, game: { id: 'X', away_score: 5, home_score: 9 } };
    const zero = assembleGio({ slateGame: { id: 'g', sport: 'nba', away: team('A', 'A', 0), home: team('B', 'B', 0) }, contextResp: ctxResp });
    assert.equal(zero.competitors.away.score, 0);
    assert.equal(zero.competitors.home.score, 0);
    const absent = assembleGio({ slateGame: { id: 'g', sport: 'nba', away: { name: 'A' }, home: { name: 'B' } }, contextResp: ctxResp });
    assert.equal(absent.competitors.away.score, 5);
    assert.equal(absent.competitors.home.score, 9);
  });

  scenario('the id: the slate\'s own, else espn:<event id>, else null; the venue is outdoor only when the summary says grass', () => {
    assert.equal(assembleGio({ slateGame: { id: 'g1', espnEventId: '77' } }).id, 'g1');
    assert.equal(assembleGio({ slateGame: { espnEventId: '77' } }).id, 'espn:77');
    assert.equal(assembleGio({ slateGame: { sport: 'nba' } }).id, null);
    assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: 'basketball', summaryResp: { gameInfo: { venue: { fullName: 'V', grass: true } } } }).venue.indoor, false);
    assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: 'basketball', summaryResp: { gameInfo: { venue: { fullName: 'V', grass: false } } } }).venue.indoor, true);
    // Hockey never reads the surface (2026-12-17): grass false is a rink, and a rink says nothing about a roof, so the summary alone gives null.
    assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: 'hockey', summaryResp: { gameInfo: { venue: { fullName: 'V', grass: false } } } }).venue.indoor, null);
    // An indoor family is necessary, not sufficient: with no venue block, no summary at all, or a venue block with no grass key, the surface is unknown, so null and not false (outdoor).
    for (const family of ['basketball']) {
      assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family }).venue.indoor, null, `${family}, no summary`);
      assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family, summaryResp: { gameInfo: {} } }).venue.indoor, null, `${family}, no venue block`);
      assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family, summaryResp: { gameInfo: { venue: { fullName: 'V' } } } }).venue.indoor, null, `${family}, a venue with no grass key`);
      assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family, summaryResp: { gameInfo: { venue: { fullName: 'V', grass: 'yes' } } } }).venue.indoor, null, `${family}, a grass value that is not a boolean`);
    }
  });

  scenario('hockey indoor is ESPN\'s scoreboard roof flag: true and false as the flag says, null for every answer that is not a boolean, the surface ignored, and sources.scoreboard says whether the flag was read', () => {
    const hockey = (roof, grass) => assembleGio({ slateGame: { id: 'g' }, sportFamily: 'hockey', roof, summaryResp: { gameInfo: { venue: { fullName: 'V', grass } } } });
    assert.equal(hockey({ asked: true, ok: true, indoor: true, reason: null }, false).venue.indoor, true);
    assert.equal(hockey({ asked: true, ok: true, indoor: false, reason: null }, false).venue.indoor, false, 'the surface says grass false and the roof flag says open: open');
    assert.equal(hockey({ asked: true, ok: true, indoor: true, reason: null }, true).venue.indoor, true, 'the roof flag wins over a grass surface');
    for (const reason of ['http_403', 'unreadable', 'event_absent', 'no_flag', 'bad_date', 'not_sent']) {
      const g = hockey({ asked: true, ok: false, indoor: null, reason }, false);
      assert.equal(g.venue.indoor, null, reason); assert.equal(g.provenance.sources.scoreboard, 'unavailable', reason);
    }
    assert.equal(hockey({ asked: true, ok: true, indoor: 'yes', reason: null }, false).venue.indoor, null, 'a flag that is not a boolean is not a flag');
    assert.equal(hockey({ asked: true, ok: true, indoor: 'yes', reason: null }, false).provenance.sources.scoreboard, 'unavailable', 'and the source is not claimed');
    assert.equal(hockey({ asked: true, ok: true, indoor: true, reason: null }, false).provenance.sources.scoreboard, 'ok');
    assert.equal('scoreboard' in hockey(null, false).provenance.sources, false, 'not asked: no claim either way');
    // The flag is for hockey only: another family given the same answer ignores it.
    for (const family of ['basketball', 'football', 'soccer', null]) assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family, roof: { asked: true, ok: true, indoor: true, reason: null } }).venue.indoor, null, String(family));
  });

  scenario('indoor is served for basketball and hockey only: a turf football venue, baseball, soccer, a family nobody classified and no family at all say null, whatever grass says', () => {
    for (const family of ['football', 'baseball', 'australian-football', 'soccer', 'curling', null]) {
      for (const grass of [false, true]) {
        assert.equal(assembleGio({ slateGame: { id: 'g' }, sportFamily: family, summaryResp: { gameInfo: { venue: { fullName: 'SoFi Stadium', grass } } } }).venue.indoor, null, `${family} grass ${grass}`);
      }
    }
    assert.equal(assembleGio({ slateGame: { id: 'g' }, summaryResp: { gameInfo: { venue: { fullName: 'Arena', grass: false } } } }).venue.indoor, null, 'a caller that passes no family');
  });

  scenario('indoorFamilyOfSport: nba, wnba and cbb are basketball, nhl is hockey, the sport key is lower-cased, and every other key (football, baseball, soccer, an unknown one) has no family', () => {
    assert.deepEqual(['nba', 'wnba', 'cbb', 'NBA', 'nhl'].map(indoorFamilyOfSport), ['basketball', 'basketball', 'basketball', 'basketball', 'hockey']);
    for (const k of ['nfl', 'cfb', 'mlb', 'afl', 'epl', 'mls', 'pga', 'atp', 'nope', '', undefined]) assert.equal(indoorFamilyOfSport(k), null, String(k));
    assert.deepEqual([...INDOOR_SURFACE_FAMILIES], ['basketball']);
    assert.deepEqual([...INDOOR_ROOF_FAMILIES], ['hockey']);
  });

  scenario('provenance: each source reads ok only when it answered, by default and when told', () => {
    const slateGame = { id: 'g' };
    const src = x => x.provenance.sources;
    assert.deepEqual(src(assembleGio({ slateGame })), { slate: 'ok', context: 'unavailable', summary: 'unavailable' }, 'nothing but a slate game: the other two are unavailable');
    assert.equal(src(assembleGio({})).slate, 'unavailable', 'no slate game');
    assert.equal(src(assembleGio({ slateGame, slateOk: false })).slate, 'unavailable', 'told the slate did not answer');
    assert.equal(src(assembleGio({ slateGame, contextResp: { ok: true, resolved: true, game: { id: 'X' } }, contextOk: false })).context, 'unavailable', 'told the context did not answer');
    assert.equal(src(assembleGio({ slateGame, contextResp: { ok: true, resolved: true, game: { id: 'X' } } })).context, 'ok');
    assert.equal(src(assembleGio({ slateGame, summaryResp: {}, summaryOk: false })).summary, 'unavailable', 'told the summary did not answer');
    assert.equal(src(assembleGio({ slateGame, summaryResp: {} })).summary, 'ok');
  });

  scenario('over-the-air networks are matched as whole tokens, in any case', () => {
    for (const l of ['ABC', 'abc', 'NBC', 'CBS', 'Fox', 'ESPN on ABC']) assert.equal(isOtaNetwork(l), true, l);
    for (const l of ['ESPN', 'CBSSN', 'ABCD', 'DAZN (YES)', '', null, undefined]) assert.equal(isOtaNetwork(l), false, String(l));
    assert.equal(assembleGio({ slateGame: { id: 'g', streams: [{ label: 'ESPN' }, { label: 'ABC' }] } }).broadcast.hasOta, true);
    assert.equal(assembleGio({ slateGame: { id: 'g', streams: [{ label: 'ESPN' }] } }).broadcast.hasOta, false);
    assert.deepEqual(assembleGio({ slateGame: { id: 'g' } }).broadcast.streams, [], 'a game with no streams has an empty list');
  });

  scenario('a moneyline is a probability: favourite, underdog, and no price', () => {
    assert.equal(mlToProb(-316), 316 / 416);
    assert.equal(mlToProb(255), 100 / 355);
    assert.equal(mlToProb(-100), 0.5);
    assert.equal(mlToProb(100), 0.5);
    for (const v of [0, '0', 'abc', undefined, null, NaN, Infinity]) assert.equal(mlToProb(v), null, String(v));
  });

  scenario('a summary with no injuries list (soccer) and a venue with no grass key say nothing: injuriesCount and indoor are null, not 0 and 0 and not outdoor', () => {
    const soccer = assembleGio({ slateGame: { id: 'g' }, summaryResp: { gameInfo: { venue: { fullName: 'The Ground', address: { city: 'Hull' } } } } });
    assert.equal(soccer.context.injuriesCount, null);
    assert.equal(soccer.venue.indoor, null);
    assert.equal(soccer.venue.name, 'The Ground');
    assert.equal(assembleGio({ slateGame: { id: 'g' } }).context.injuriesCount, null, 'no summary at all');
    assert.deepEqual(assembleGio({ slateGame: { id: 'g' }, summaryResp: { injuries: [] } }).context.injuriesCount, { away: 0, home: 0 }, 'a present, empty list is 0 and 0');
  });

  scenario('implied win probability: the margin is removed, the draw share follows the draw price (not the sport), one missing side is null', () => {
    const two = { awayTeamOdds: { moneyLine: -316 }, homeTeamOdds: { moneyLine: 255 } };
    // by hand: 316/416 = 0.759615 and 100/355 = 0.281690, total 1.041305; 0.759615 / 1.041305 = 0.729 and 0.281690 / 1.041305 = 0.271 (they sum to 1)
    assert.deepEqual(computeImpliedWinProb(two), { away: 0.729, home: 0.271, draw: null });
    const three = { awayTeamOdds: { moneyLine: 150 }, homeTeamOdds: { moneyLine: 200 }, drawOdds: { moneyLine: 230 } };
    // by hand: 0.4, 0.333333 and 0.303030, total 1.036364: 0.386, 0.322 and 0.292 (they sum to 1)
    assert.deepEqual(computeImpliedWinProb(three), { away: 0.386, home: 0.322, draw: 0.292 });
    // Until 2026-12-15 this row asserted that the SAME payload for an 'nba' game left the draw price out (0.545 / 0.455), because the draw was read only for a list of 9 sports. The list
    // left out 4 of the 15 soccer competitions probed on that day, whose draw price ESPN publishes, and no probed NBA or NHL event carries one, so the share follows the price.
    // By hand, a competition no list named (eflone: -150 / +350 / +330): 0.6, 0.222222 and 0.232558, total 1.05478: 0.569, 0.211 and 0.22 (they sum to 1)
    assert.deepEqual(computeImpliedWinProb({ awayTeamOdds: { moneyLine: -150 }, homeTeamOdds: { moneyLine: 350 }, drawOdds: { moneyLine: 330 } }), { away: 0.569, home: 0.211, draw: 0.22 });
    assert.equal(computeImpliedWinProb({ ...two, drawMoneyLine: 230 }).draw, null, 'drawMoneyLine is a key ESPN did not send in 15 of 15 events: not read');
    assert.equal(computeImpliedWinProb({ awayTeamOdds: { moneyLine: -316 } }), null, 'no home price');
    assert.equal(computeImpliedWinProb({ homeTeamOdds: { moneyLine: 255 } }), null, 'no away price');
    assert.equal(computeImpliedWinProb(null), null);
  });

  scenario('goals, cards and a shootout: BSD stands in only when the scoreboard gave none, for a match under way or over', () => {
    const goal = { player: 'G', clock: "12'", penalty: false, ownGoal: false, teamAbbr: 'HOM' };
    const none = { goals: [], redCards: [], yellowCards: [] };
    const bsd = (scoring, shootout = null) => ({ asked: true, scoring, shootout });
    const ask = (over, state = 'final') => assembleGio({ slateGame: { id: 'g', state }, board: { asked: true, facts: null }, ...over });
    const got = ask({ bsdIncidents: bsd({ ...none, goals: [goal] }, { away: 4, home: 5 }) });
    assert.deepEqual(got.scoring, { ...none, goals: [goal] });
    assert.deepEqual(got.provenance.groups.scoring, { state: 'ok', source: 'bsd', fetchedAt: null });
    assert.deepEqual([got.competitors.away.shootoutScore, got.competitors.home.shootoutScore], [4, 5]);
    assert.equal(got.provenance.sources.bsd, 'ok');
    assert.deepEqual(ask({ bsdIncidents: bsd(none) }).provenance.groups.scoring, { state: 'empty', source: 'bsd', fetchedAt: null });
    assert.deepEqual(ask({ bsdIncidents: bsd({ ...none, yellowCards: [goal] }) }).provenance.groups.scoring, { state: 'ok', source: 'bsd', fetchedAt: null });
    // BSD gave nothing readable: the group says so and the source did not answer, whether or not the scoreboard was asked
    const blank = ask({ bsdIncidents: bsd(null) });
    assert.deepEqual([blank.scoring, blank.provenance.groups.scoring, blank.provenance.sources.bsd], [null, { state: 'unavailable', source: null, fetchedAt: null }, 'unavailable']);
    assert.deepEqual(ask({ bsdIncidents: bsd(null), board: null }).provenance.groups.scoring, { state: 'unavailable', source: null, fetchedAt: null });
    // a match not started takes nothing
    const early = ask({ bsdIncidents: bsd({ ...none, goals: [goal] }, { away: 1, home: 0 }) }, 'pre');
    assert.deepEqual([early.scoring, early.competitors.away.shootoutScore], [null, null]);
    // the scoreboard's own goals and shootout are served, not BSD's
    const side = n => ({ shootoutScore: n });
    const facts = { state: 'post', status: 'FT', clock: null, period: 2, situation: null, scoring: { ...none, goals: [goal] }, series: null, odds: null, venue: { indoor: null }, broadcast: null, away: side(3), home: side(2) };
    const own = assembleGio({ slateGame: { id: 'g', state: 'final' }, sportFamily: 'soccer', board: { asked: true, facts }, bsdIncidents: bsd({ ...none, goals: [goal, goal] }, { away: 9, home: 9 }) });
    assert.equal(own.scoring.goals.length, 1);
    assert.deepEqual(own.provenance.groups.scoring, { state: 'ok', source: 'espn_scoreboard', fetchedAt: null });
    assert.deepEqual([own.competitors.away.shootoutScore, own.competitors.home.shootoutScore], [3, 2]);
  });
  scenario('leaders: every category is kept, an empty category is skipped, each carries its team', () => {
    // c2 has both of ESPN's display names, c3 only the long one, the rest neither: the label is the short one, then the long one, then none
    const words = { 2: { shortDisplayName: 'Two', displayName: 'Category Two' }, 3: { displayName: 'Category Three' } };
    const cat = (n) => ({ name: `c${n}`, ...words[n], leaders: [{ athlete: { displayName: `P${n}` }, displayValue: String(n) }] });
    const gio = assembleGio({
      slateGame: { id: 'g' },
      summaryResp: {
        leaders: [
          { team: { abbreviation: 'BOS' }, leaders: [{ name: 'empty', leaders: [] }, cat(1), cat(2), cat(3), cat(4)] },
          { team: { abbreviation: 'BKN' }, leaders: [cat(5), cat(6), cat(7), cat(8)] },
        ],
      },
    });
    assert.equal(gio.leaders.length, 8);
    assert.deepEqual(gio.leaders[0], { category: 'c1', label: null, player: 'P1', teamAbbr: 'BOS', displayValue: '1', window: null });
    assert.deepEqual([gio.leaders[1].label, gio.leaders[2].label], ['Two', 'Category Three']);
    assert.equal(gio.leaders[7].teamAbbr, 'BKN');
  });

  scenario('injuries: each team\'s list counts toward its own side', () => {
    const gio = assembleGio({
      slateGame: { id: 'g' },
      contextResp: { ok: true, resolved: true, game: { id: 'X', away_team_id: '2', home_team_id: '17' } },
      summaryResp: { injuries: [{ team: { id: '17' }, injuries: [{}, {}] }, { team: { id: '2' }, injuries: [{}] }, { team: { id: '99' }, injuries: [{}, {}, {}, {}] }] },
    });
    assert.deepEqual(gio.context.injuriesCount, { away: 1, home: 2 }, 'a third team counts toward neither');
  });

  // Level with the relay (2026-12-16, source-resilience Phase 4). The expected values below are written by hand from the contract (field-relay-nba CONTRACTS.md, the GIO section), not read off
  // this function's output; scripts/check-gio-parity.mjs is what asks the relay's own assembler the same questions over real captures.
  const groupsOf = x => Object.fromEntries(Object.entries(x.provenance.groups).map(([k, v]) => [k, `${v.state}${v.source ? `:${v.source}` : ''}`]));
  const nativeNhl = (over = {}) => ({
    attempted: true, landingOk: true, rightRailOk: true,
    venue: { name: 'SAP Center', city: 'San Jose' },
    streams: [{ label: 'NBCSCA', market: 'Home', type: null }],
    leaders: [{ category: 'first star', player: 'I. Stenberg', teamAbbr: 'SJS', displayValue: '1 G' }],
    linescores: { away: [1, 0, 1], home: [2, 1, 2] },
    seasonSeriesSummary: 'SJS leads series 2-0',
    ...over,
  });

  scenario('identity: the default is the slate\'s own ESPN id or not_attempted, BSD not_attempted; a given identity is served as given, ids and all', () => {
    const dflt = assembleGio({ slateGame: { id: 'espn:7', espnEventId: '7' } });
    assert.deepEqual(dflt.identity, { espn: 'slate', bsd: 'not_attempted', providerIds: { espn: '7', nhle: null, bsd: null } });
    assert.equal(dflt.espnEventId, '7');
    const nhlSlate = { id: 'nhl:2026020531', nhleGameId: 2026020531, sport: 'nhl' };
    const none = assembleGio({ slateGame: nhlSlate });
    assert.deepEqual(none.identity, { espn: 'not_attempted', bsd: 'not_attempted', providerIds: { espn: null, nhle: '2026020531', bsd: null } }, 'the NHL id is a string, and there is no ESPN id');
    assert.equal(none.espnEventId, null);
    const twin = assembleGio({ slateGame: nhlSlate, identity: { espn: 'archive_twin', espnEventId: '401892926', nhleGameId: '2026020531', bsd: 'not_applicable', bsdEventId: null } });
    assert.equal(twin.espnEventId, '401892926', 'the resolved ESPN id, not the slate\'s (which has none)');
    assert.deepEqual(twin.identity, { espn: 'archive_twin', bsd: 'not_applicable', providerIds: { espn: '401892926', nhle: '2026020531', bsd: null } });
    const soccer = assembleGio({ slateGame: { id: 'espn:1', espnEventId: '1' }, identity: { espn: 'slate', espnEventId: '1', nhleGameId: null, bsd: 'archive_stored', bsdEventId: '642951' } });
    assert.deepEqual([soccer.identity.bsd, soccer.identity.providerIds.bsd], ['archive_stored', '642951']);
    assert.equal(assembleGio({ slateGame: { id: 'g' }, identity: { espn: 'none', espnEventId: null, nhleGameId: null } }).identity.bsd, 'not_attempted', 'an identity with no bsd key reads not_attempted');
  });

  scenario('groups, ESPN answered: each group says ok with its source; the identity group follows how the id was obtained', () => {
    const x = assembleGio({
      slateGame: { id: 'espn:1', espnEventId: '1', state: 'final', venue: 'Slate Arena', linescores: { away: [1], home: [2] }, streams: [{ label: 'ESPN' }] },
      contextResp: { ok: true, resolved: true, game: { id: 'X', away_team_id: '2', home_team_id: '17' }, archive: { gameBriefs: [{ brief_type: 'game_brief', brief_text: 'Text.' }] } },
      summaryResp: {
        header: { competitions: [{ status: { type: { state: 'post', completed: true } } }] },
        boxscore: { teams: [{ homeAway: 'away', statistics: [{ name: 'points', label: 'PTS', displayValue: '1' }] }, { homeAway: 'home', statistics: [{ name: 'points', displayValue: '2' }] }] },
        gameInfo: { venue: { fullName: 'Summary Arena', address: { city: 'Town' } } }, pickcenter: [{ awayTeamOdds: { moneyLine: -150, teamId: '2' }, homeTeamOdds: { moneyLine: 130, teamId: '17' } }],
        leaders: [{ team: { abbreviation: 'A' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'P' }, displayValue: '3' }] }] }], injuries: [], seasonseries: [{ summary: 'A leads 1-0' }],
      },
    });
    assert.deepEqual([x.competitors.away.statistics, x.competitors.home.statistics], [[{ name: 'points', label: 'PTS', value: '1' }], [{ name: 'points', label: null, value: '2' }]]);
    assert.deepEqual(groupsOf(x), {
      statistics: 'ok:espn_summary', identity: 'ok:slate', venue: 'ok:espn_summary', broadcast: 'ok:slate', linescores: 'ok:slate', leaders: 'ok:espn_summary', market: 'ok:espn_summary', injuries: 'ok:espn_summary', series: 'ok:espn_summary', brief: 'ok:archive', scoreboard: 'not_attempted', team: 'not_attempted', probables: 'not_attempted', status: 'not_attempted', situation: 'not_attempted', scoring: 'not_attempted',
    });
    assert.equal(x.provenance.groups.venue.citySource, 'espn_summary');
    assert.deepEqual(Object.keys(x.provenance.sources), ['slate', 'context', 'summary'], 'no nhl and no bsd key for a game neither adapter was asked about');
    assert.equal(x.venue.name, 'Summary Arena', 'ESPN\'s summary is first for a venue name, the slate\'s second');
    assert.equal(assembleGio({ slateGame: { id: 'g', nhleGameId: 1 }, identity: { espn: 'archive_twin', espnEventId: '9', nhleGameId: '1' } }).provenance.groups.identity.state, 'ok');
    assert.equal(assembleGio({ slateGame: { id: 'g', nhleGameId: 1 }, identity: { espn: 'archive_twin', espnEventId: '9', nhleGameId: '1' } }).provenance.groups.identity.source, 'archive_twin');
  });

  scenario('groups, nothing asked and nothing found: not_attempted where no source was asked, unavailable where one was and gave nothing, not_applicable for the period scores of a game not started; never a zero', () => {
    const bare = assembleGio({ slateGame: { id: 'g', state: 'final' } });
    assert.deepEqual(groupsOf(bare), { statistics: 'not_attempted', identity: 'not_attempted', venue: 'unavailable', broadcast: 'unavailable', linescores: 'unavailable', leaders: 'not_attempted', market: 'not_attempted', injuries: 'not_attempted', series: 'not_attempted', brief: 'not_attempted', scoreboard: 'not_attempted', team: 'not_attempted', probables: 'not_attempted', status: 'not_attempted', situation: 'not_attempted', scoring: 'not_attempted' });
    assert.deepEqual(bare.provenance.groups.identity, { state: 'not_attempted', source: null, reason: 'not_attempted' });
    const asked = assembleGio({ slateGame: { id: 'g', espnEventId: '1', state: 'final' }, contextResp: { ok: true, resolved: false, game: null, archive: { gameBriefs: [] } }, summaryResp: null, summaryOk: false, summaryAttempted: true, briefAttempted: true });
    assert.deepEqual(groupsOf(asked), { statistics: 'unavailable', identity: 'ok:slate', venue: 'unavailable', broadcast: 'unavailable', linescores: 'unavailable', leaders: 'unavailable', market: 'unavailable', injuries: 'unavailable', series: 'unavailable', brief: 'unavailable', scoreboard: 'not_attempted', team: 'not_attempted', probables: 'not_attempted', status: 'not_attempted', situation: 'not_attempted', scoring: 'not_attempted' });
    assert.equal(asked.market, null); assert.equal(asked.context.injuriesCount, null); assert.deepEqual(asked.leaders, []);
    const pre = assembleGio({ slateGame: { id: 'g', state: 'pre' } });
    assert.deepEqual([pre.provenance.groups.linescores.state, pre.provenance.groups.linescores.source], ['not_applicable', null]);
    assert.deepEqual(pre.provenance.groups.statistics, { state: 'not_applicable', source: null });
    for (const reason of ['none', 'ambiguous', 'start_mismatch', 'lookup_failed']) {
      const g = assembleGio({ slateGame: { id: 'g' }, identity: { espn: reason, espnEventId: null, nhleGameId: '1' } }).provenance.groups.identity;
      assert.deepEqual(g, { state: 'unavailable', source: null, reason }, `an ESPN id that was looked for and not found (${reason}) is unavailable, and says why`);
    }
  });

  scenario('team figures: served only for a game the summary says is in play or completed; a grouped list serves the named baseball figures, marked; an empty value is left out', () => {
    const sent = [{ name: 'a', label: 'A', displayValue: '1' }, { name: 'b', label: 'B', displayValue: '' }, { name: 'c', label: 'C' }];
    const of = (type, statistics = sent) => assembleGio({
      slateGame: { id: 'g', state: 'final' }, summaryAttempted: true,
      summaryResp: { header: { competitions: [{ status: { type } }] }, boxscore: { teams: [{ homeAway: 'away', statistics }, { homeAway: 'home', statistics }] } },
    });
    const kept = [{ name: 'a', label: 'A', value: '1' }];
    for (const type of [{ state: 'in', completed: false }, { state: 'post', completed: true }]) {
      const x = of(type);
      assert.deepEqual([x.competitors.away.statistics, x.competitors.home.statistics], [kept, kept]);
    }
    for (const type of [{ state: 'pre', completed: false }, { state: 'post', completed: false }]) {
      const x = of(type);
      assert.deepEqual([x.competitors.away.statistics, x.competitors.home.statistics], [null, null], JSON.stringify(type));
      assert.deepEqual(x.provenance.groups.statistics, { state: 'not_applicable', source: null });
    }
    const g = (name, figures) => ({ name, stats: Object.entries(figures).map(([n, displayValue]) => ({ name: n, displayName: n.toUpperCase(), displayValue })) });
    const baseball = of({ state: 'post', completed: true }, [
      g('batting', { gamesPlayed: '1', atBats: '30', runs: '', avg: '.200', walkToStrikeoutRatio: '0.0', strikeouts: '0' }),
      g('pitching', { thirdInnings: '0', innings: '0.0', ERA: '0.00', saves: '0' }),
      g('other', { atBats: '9' }),
    ]);
    const figure = (name, value, group, advanced) => ({ name, label: name.toUpperCase(), value, group, advanced });
    assert.deepEqual(baseball.competitors.away.statistics, [
      figure('atBats', '30', 'batting', false), figure('strikeouts', '0', 'batting', false), figure('innings', '0.0', 'pitching', false),
      figure('avg', '.200', 'batting', true), figure('saves', '0', 'pitching', true),
    ]);
    assert.deepEqual(baseball.provenance.groups.statistics, { state: 'ok', source: 'espn_summary' });
    const none = of({ state: 'post', completed: true }, [g('other', { atBats: '30' })]);
    assert.equal(none.competitors.away.statistics, null);
    assert.deepEqual(none.provenance.groups.statistics, { state: 'unavailable', source: null, reason: 'grouped_figures_not_served' });
  });

  scenario('the scoreboard facts: each side\'s short name, rank, records and probable, the round and note, and their three groups; an absent value is null, never "" or 0', () => {
    // What the relay's reader always sends beside the sides, all absent here (the live facts have their own cases in check-gio-parity.mjs, over the relay's own reader).
    const noLive = { state: null, status: null, clock: null, period: null, situation: null, scoring: null, odds: null, venue: { name: null, indoor: null }, broadcast: null, series: null };
    const facts = {
      ...noLive, round: 'Round of 16', note: null,
      away: { shortName: 'Tar Heels', rank: 22, records: { total: '10-1', home: null, road: null, conference: '6-1' }, probable: null },
      home: { shortName: '', rank: null, records: { total: null, home: null, road: null, conference: null }, probable: { player: 'P. One', wins: '', losses: undefined, era: '3.10' } },
    };
    const x = assembleGio({ slateGame: { id: 'g' }, board: { asked: true, facts } });
    const { away, home } = x.competitors;
    assert.deepEqual([away.shortName, away.rank, away.records, away.probable], ['Tar Heels', 22, { total: '10-1', home: null, road: null, conference: '6-1' }, null]);
    assert.deepEqual([home.shortName, home.rank, home.records, home.probable], [null, null, null, { player: 'P. One', wins: null, losses: null, era: '3.10' }]);
    assert.deepEqual([x.context.round, x.context.note], ['Round of 16', null]);
    const three = y => { const g = groupsOf(y); return [g.scoreboard, g.team, g.probables]; };
    assert.deepEqual(three(x), ['ok:espn_scoreboard', 'ok:espn_scoreboard', 'ok:espn_scoreboard']);
    assert.deepEqual(three(assembleGio({ slateGame: { id: 'g' }, board: { asked: true, facts: null } })), ['unavailable', 'unavailable', 'unavailable'], 'asked and not read');
    assert.deepEqual(three(assembleGio({ slateGame: { id: 'g' }, board: { asked: true, facts: { ...noLive, round: null, note: null, away: {}, home: {} } } })), ['ok:espn_scoreboard', 'unavailable', 'unavailable'], 'read, and the event carried nothing');
  });

  scenario('the NHL\'s own documents: venue, city, streams (with their territory), period scores, leaders and the season series fill what ESPN and the slate lack; sources.nhl says whether either document answered', () => {
    const x = assembleGio({ slateGame: { id: 'nhl:1', nhleGameId: 1, sport: 'nhl', state: 'final' }, nativeNhl: nativeNhl() });
    assert.deepEqual([x.venue.name, x.venue.city], ['SAP Center', 'San Jose']);
    assert.deepEqual(x.broadcast.streams, [{ label: 'NBCSCA', market: 'Home', type: null }]);
    assert.deepEqual(x.competitors.away.linescores, [1, 0, 1]); assert.deepEqual(x.competitors.home.linescores, [2, 1, 2]);
    assert.equal(x.leaders[0].player, 'I. Stenberg'); assert.equal(x.context.seasonSeriesSummary, 'SJS leads series 2-0');
    assert.deepEqual(groupsOf(x), { statistics: 'not_attempted', identity: 'not_attempted', venue: 'ok:nhl_native', broadcast: 'ok:nhl_native', linescores: 'ok:nhl_native', leaders: 'ok:nhl_native', market: 'not_attempted', injuries: 'not_attempted', series: 'ok:nhl_native', brief: 'not_attempted', scoreboard: 'not_attempted', team: 'not_attempted', probables: 'not_attempted', status: 'not_attempted', situation: 'not_attempted', scoring: 'not_attempted' });
    assert.equal(x.provenance.groups.broadcast.territory, 'US', 'a list of the NHL\'s own says which territory it is for');
    assert.equal(x.provenance.groups.venue.citySource, 'nhl_native');
    assert.equal(x.provenance.sources.nhl, 'ok');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, nativeNhl: nativeNhl({ rightRailOk: false }) }).provenance.sources.nhl, 'ok', 'one document answering is enough');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, nativeNhl: nativeNhl({ landingOk: false }) }).provenance.sources.nhl, 'ok');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, nativeNhl: nativeNhl({ landingOk: false, rightRailOk: false, venue: null, streams: [], leaders: [], linescores: null, seasonSeriesSummary: null }) }).provenance.sources.nhl, 'unavailable');
    const down = assembleGio({ slateGame: { id: 'g', state: 'final' }, nativeNhl: nativeNhl({ landingOk: false, rightRailOk: false, venue: null, streams: [], leaders: [], linescores: null, seasonSeriesSummary: null }) });
    assert.deepEqual(groupsOf(down), { statistics: 'not_attempted', identity: 'not_attempted', venue: 'unavailable', broadcast: 'unavailable', linescores: 'unavailable', leaders: 'unavailable', market: 'not_attempted', injuries: 'not_attempted', series: 'unavailable', brief: 'not_attempted', scoreboard: 'not_attempted', team: 'not_attempted', probables: 'not_attempted', status: 'not_attempted', situation: 'not_attempted', scoring: 'not_attempted' }, 'the adapter was asked, so leaders and series are unavailable, not not_attempted');
    // a source that has nothing never replaces one that has: the slate's streams and period scores stand over the NHL's
    const slateWins = assembleGio({ slateGame: { id: 'g', state: 'final', streams: [{ label: 'ESPN' }], linescores: { away: [9], home: [8] } }, nativeNhl: nativeNhl() });
    assert.deepEqual(slateWins.broadcast.streams, [{ label: 'ESPN' }]); assert.deepEqual(slateWins.competitors.away.linescores, [9]);
    assert.deepEqual([slateWins.provenance.groups.broadcast.source, slateWins.provenance.groups.linescores.source], ['slate', 'slate']);
    assert.equal('territory' in slateWins.provenance.groups.broadcast, false, 'the territory is named only for the NHL\'s own list');
  });

  scenario('a venue named two ways: the preferred source\'s name is kept and the other is recorded as a conflict; case, accents and punctuation are not a difference', () => {
    const espn = name => ({ gameInfo: { venue: { fullName: name, address: { city: 'Town' } } } });
    const two = assembleGio({ slateGame: { id: 'g' }, summaryResp: espn('Rogers Place'), nativeNhl: nativeNhl({ venue: { name: 'Edmonton Arena', city: 'Edmonton' } }) });
    assert.equal(two.venue.name, 'Rogers Place'); assert.equal(two.venue.city, 'Town');
    assert.deepEqual(two.provenance.groups.venue.conflict, { espn_summary: 'Rogers Place', nhl_native: 'Edmonton Arena' });
    const same = assembleGio({ slateGame: { id: 'g' }, summaryResp: espn('Bell Centre'), nativeNhl: nativeNhl({ venue: { name: 'BELL CÉNTRE.', city: 'Montréal' } }) });
    assert.equal('conflict' in same.provenance.groups.venue, false);
    const noConflictWhenOneIsMissing = assembleGio({ slateGame: { id: 'g' }, summaryResp: espn('Rogers Place'), nativeNhl: nativeNhl({ venue: { name: null, city: 'Edmonton' } }) });
    assert.equal('conflict' in noConflictWhenOneIsMissing.provenance.groups.venue, false, 'a name that is absent is not a different name');
  });

  scenario('BSD ranks last: it names a venue or a city only when nothing before it does, a differing name is recorded not served, a refusal says why, and sources.bsd exists only when BSD was asked', () => {
    const bsd = { venue: { name: 'Bsd Ground', city: 'Bsd Town' }, reason: null };
    const fills = assembleGio({ slateGame: { id: 'g' }, bsdVenue: bsd });
    assert.deepEqual([fills.venue.name, fills.venue.city], ['Bsd Ground', 'Bsd Town']);
    assert.deepEqual([fills.provenance.groups.venue.source, fills.provenance.groups.venue.citySource], ['bsd', 'bsd']);
    assert.equal(fills.provenance.sources.bsd, 'ok');
    const cityOnly = assembleGio({ slateGame: { id: 'g', venue: 'Slate Ground' }, bsdVenue: bsd });
    assert.deepEqual([cityOnly.venue.name, cityOnly.venue.city], ['Slate Ground', 'Bsd Town'], 'the slate names it, BSD gives the city');
    assert.deepEqual(cityOnly.provenance.groups.venue.conflict, { slate: 'Slate Ground', bsd: 'Bsd Ground' }, 'and what BSD called it is recorded, never served');
    const espnCity = assembleGio({ slateGame: { id: 'g' }, summaryResp: { gameInfo: { venue: { fullName: null, address: { city: 'Espn Town' } } } }, bsdVenue: bsd });
    assert.deepEqual([espnCity.venue.name, espnCity.venue.city], ['Bsd Ground', 'Espn Town'], 'ESPN has the city: BSD\'s is not used');
    const agrees = assembleGio({ slateGame: { id: 'g', venue: 'BSD GROUND' }, bsdVenue: bsd });
    assert.equal('conflict' in agrees.provenance.groups.venue, false, 'the same name in another case is not a conflict');
    const refused = assembleGio({ slateGame: { id: 'g' }, bsdVenue: { venue: null, reason: 'kickoff_mismatch', kickoff: null } });
    assert.equal(refused.provenance.sources.bsd, 'unavailable'); assert.equal(refused.provenance.groups.venue.bsd, 'kickoff_mismatch'); assert.equal(refused.venue.name, null);
    assert.equal(assembleGio({ slateGame: { id: 'g' }, bsdVenue: { venue: null } }).provenance.groups.venue.bsd, 'unavailable', 'a refusal that names no reason is unavailable');
    assert.equal('bsd' in assembleGio({ slateGame: { id: 'g' } }).provenance.sources, false);
    assert.equal('bsd' in assembleGio({ slateGame: { id: 'g' }, bsdVenue: bsd }).provenance.groups.venue, false, 'the reason is for a refusal only');
  });

  // Who is unavailable (2026-12-16, owner: "We need injuries and suspensions per side ... the player names and free-text reasons"). `bsdLineups` is the relay adapter's answer for a BSD-covered game
  // (field-relay-nba src/gio-bsd.js extractBsdUnavailable); the expected values are written by hand from the contract, not read off this function's output.
  scenario('who is unavailable: BSD ranks first and is the only source of suspensions, names and reasons; ESPN\'s count stands in when BSD lists nobody; nothing is zero that no source sent', () => {
    const lineups = (over = {}) => ({
      reason: null, lineupStatus: 'predicted', beta: true,
      injuriesCount: { away: 1, home: 0 }, suspensionsCount: { away: 0, home: 1 },
      unavailablePlayers: { away: [{ name: 'A One', status: 'injured', reason: 'Knee' }], home: [{ name: 'H One', status: 'suspended', reason: null }] },
      uncounted: 0, dropped: 0, ...over,
    });
    const nothing = (reason, over = {}) => ({ reason, lineupStatus: null, beta: null, injuriesCount: null, suspensionsCount: null, unavailablePlayers: null, uncounted: 0, dropped: 0, ...over });
    const espnInjuries = { injuries: [{ team: { id: '2' }, injuries: [{}, {}, {}] }, { team: { id: '17' }, injuries: [{}] }] };
    const ctx = { ok: true, resolved: true, game: { id: 'X', away_team_id: '2', home_team_id: '17' } };
    const served = assembleGio({ slateGame: { id: 'g' }, bsdLineups: lineups() });
    assert.deepEqual(served.context.injuriesCount, { away: 1, home: 0 });
    assert.deepEqual(served.context.suspensionsCount, { away: 0, home: 1 });
    assert.deepEqual(served.context.unavailablePlayers, { away: [{ name: 'A One', status: 'injured', reason: 'Knee' }], home: [{ name: 'H One', status: 'suspended', reason: null }] });
    assert.deepEqual(served.provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'predicted', beta: true }, 'no reason, no uncounted and no dropped key on a clean list');
    assert.equal(served.provenance.sources.bsd, 'ok', 'a list that was used makes BSD ok');
    const ranked = assembleGio({ slateGame: { id: 'g' }, contextResp: ctx, summaryResp: espnInjuries, bsdLineups: lineups() });
    assert.deepEqual([ranked.context.injuriesCount, ranked.provenance.groups.injuries.source], [{ away: 1, home: 0 }, 'bsd'], 'BSD\'s count beats ESPN\'s 3 and 1');
    const standIn = assembleGio({ slateGame: { id: 'g' }, contextResp: ctx, summaryResp: espnInjuries, bsdLineups: nothing('no_entries', { lineupStatus: 'confirmed', beta: false, dropped: 2 }) });
    assert.deepEqual(standIn.context.injuriesCount, { away: 3, home: 1 }, 'ESPN\'s count answers when BSD listed nobody');
    assert.deepEqual([standIn.context.suspensionsCount, standIn.context.unavailablePlayers], [null, null], 'suspensions and names have no other source');
    assert.deepEqual(standIn.provenance.groups.injuries, { state: 'ok', source: 'espn_summary', bsd: 'no_entries', lineupStatus: 'confirmed', beta: false, dropped: 2 });
    assert.equal(standIn.provenance.sources.bsd, 'unavailable', 'BSD was asked and nothing of it was used');
    const none = assembleGio({ slateGame: { id: 'g' }, bsdLineups: nothing('lineups_unavailable') });
    assert.deepEqual([none.context.injuriesCount, none.context.suspensionsCount, none.context.unavailablePlayers], [null, null, null], 'no source sent a count: null, never 0');
    assert.deepEqual(none.provenance.groups.injuries, { state: 'unavailable', source: null, bsd: 'lineups_unavailable' }, 'a refusal with no lineup state carries neither lineupStatus nor beta');
    const odd = assembleGio({ slateGame: { id: 'g' }, bsdLineups: lineups({ uncounted: 1, dropped: 3, lineupStatus: 'status-absent', beta: null }) });
    assert.deepEqual(odd.provenance.groups.injuries, { state: 'ok', source: 'bsd', lineupStatus: 'status-absent', beta: null, uncounted: 1, dropped: 3 });
    const notAsked = assembleGio({ slateGame: { id: 'g' } });
    assert.deepEqual([notAsked.context.suspensionsCount, notAsked.context.unavailablePlayers, 'bsd' in notAsked.provenance.sources], [null, null, false], 'BSD not asked: the fields are null and the source is absent');
    assert.equal(notAsked.provenance.groups.injuries.state, 'not_attempted');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, bsdLineups: nothing('event_mismatch') }).provenance.groups.injuries.state, 'unavailable', 'asked and refused is unavailable, not not_attempted');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, bsdVenue: { venue: { name: 'V', city: 'C' }, reason: null }, bsdLineups: nothing('lineups_unavailable') }).provenance.sources.bsd, 'ok', 'a venue from BSD makes BSD ok whatever the lineups did');
    assert.equal(assembleGio({ slateGame: { id: 'g' }, bsdVenue: { venue: null, reason: 'kickoff_mismatch' }, bsdLineups: lineups() }).provenance.sources.bsd, 'ok', 'a list from BSD makes BSD ok whatever the venue did');
  });

  // fetchAndAssembleGio, against a stubbed fetch: the relay is not reachable from every sandbox, and what is asked of it is part of what this assembles.
  const slateOf = games => reply(200, { games });
  const g1 = { id: 'espn:1', espnEventId: '1', sport: 'nba', away: team('A', 'A', 1), home: team('B', 'B', 2) };
  const g2 = { id: 'espn:2', espnEventId: '2', sport: 'nba', away: team('C', 'C', 3), home: team('D', 'D', 4) };
  const route = (over = {}) => url => {
    if (url.includes('/v2/games')) return over.slate ? over.slate(url) : slateOf([g1, g2]);
    if (url.includes('/context/game/')) return over.context ? over.context(url) : reply(200, capture);
    if (url.includes('/espn-summary/')) return over.summary ? over.summary(url) : reply(200, { pickcenter: [{ awayTeamOdds: { moneyLine: -150 }, homeTeamOdds: { moneyLine: 130 } }] });
    throw new Error(`unrouted ${url}`);
  };

  scenario('fetchAndAssembleGio: the slate is asked for the sport and date, and a requested event id picks that game, by event id or by id', async () => {
    const byEvent = await withFetch(route(), async calls => {
      const gio = await fetchAndAssembleGio({ date: '2026-12-13', eventId: '2' });
      assert.equal(gio.espnEventId, '2');
      assert.equal(calls[0].includes('/v2/games?sport=nba&date=2026-12-13'), true, calls[0]);
      assert.equal(calls.some(u => decodeURIComponent(u).endsWith('/context/game/espn:2')), true, calls.join(' '));
      assert.equal(calls.some(u => u.includes('/espn-summary/sports/basketball/nba/summary?event=2')), true, calls.join(' '));
      return gio;
    });
    assert.equal(byEvent.provenance.sources.summary, 'ok');
    assert.equal((await withFetch(route(), () => fetchAndAssembleGio({ date: '2026-12-13', eventId: 'espn:2' }))).espnEventId, '2');
    assert.equal((await withFetch(route(), () => fetchAndAssembleGio({ date: '2026-12-13' }))).espnEventId, '1', 'no event id: the first game of the slate');
  });

  scenario('fetchAndAssembleGio: no summary is asked for a game with no ESPN event id', async () => {
    const noEvent = { id: 'g9', sport: 'nba', away: team('A', 'A', 1), home: team('B', 'B', 2) };
    await withFetch(route({ slate: () => slateOf([noEvent]) }), async calls => {
      const gio = await fetchAndAssembleGio({ date: '2026-12-13' });
      assert.equal(calls.some(u => u.includes('/espn-summary/')), false, calls.join(' '));
      assert.equal(gio.provenance.sources.summary, 'unavailable');
    });
  });

  scenario('fetchAndAssembleGio: a source it asked and that did not answer is unavailable in its group, and a source it did not ask is not_attempted', async () => {
    const failed = await withFetch(route({ summary: () => reply(503, {}), context: () => reply(500, {}) }), () => fetchAndAssembleGio({ date: '2026-12-13', eventId: '1' }));
    assert.deepEqual([failed.provenance.groups.market.state, failed.provenance.groups.leaders.state, failed.provenance.groups.brief.state], ['unavailable', 'unavailable', 'unavailable'], 'asked, no answer');
    const noEvent = { id: 'g9', sport: 'nba', away: team('A', 'A', 1), home: team('B', 'B', 2) };
    const skipped = await withFetch(route({ slate: () => slateOf([noEvent]), context: () => reply(200, { ok: true, resolved: false, game: null, archive: { gameBriefs: [] } }) }), () => fetchAndAssembleGio({ date: '2026-12-13' }));
    assert.deepEqual([skipped.provenance.groups.market.state, skipped.provenance.groups.leaders.state, skipped.provenance.groups.identity.state], ['not_attempted', 'not_attempted', 'not_attempted'], 'the summary needs an ESPN id and none was asked for');
    assert.equal(skipped.provenance.groups.brief.state, 'unavailable', '/context/game is asked for every game, so a brief it did not give is unavailable');
    assert.equal(failed.identity.bsd, 'not_applicable', 'the default sport is nba, which BSD does not cover'); assert.equal('nhl' in failed.provenance.sources, false);
  });

  scenario('bsdIdentityOf: the fourteen sport keys the relay gives a bsdLeagueId are applicable and every other key is not; the relay route\'s four states, and not_attempted when the archive was not asked', () => {
    assert.equal(BSD_COVERED_SPORTS.length, 14); assert.equal(new Set(BSD_COVERED_SPORTS).size, 14, 'no key twice'); assert.ok(BSD_COVERED_SPORTS.every(k => k === k.toLowerCase()), 'keys as the relay writes them');
    assert.ok(Object.isFrozen(BSD_COVERED_SPORTS), 'a list that cannot be pushed to by another module');
    for (const k of ['epl', 'ligue1', 'uclqual', 'conferencequal', 'eflcup']) assert.ok(BSD_COVERED_SPORTS.includes(k), k);
    for (const k of ['nba', 'nhl', 'wc26', 'facup', 'eflone', 'efltwo', 'efltrophy', 'pga', 'cbb', 'nfl']) assert.equal(bsdIdentityOf(k, { contextRow: { bsd_event_id: '5' } }).bsd, 'not_applicable', `${k}: BSD does not cover it, a stored id beside it changes nothing`);
    const row = id => ({ contextRow: { bsd_event_id: id } });
    assert.deepEqual(bsdIdentityOf('epl', row('642951')), { bsd: 'archive_stored', bsdEventId: '642951' });
    assert.deepEqual(bsdIdentityOf('epl', row(642951)), { bsd: 'archive_stored', bsdEventId: '642951' }, 'a number is served as the string the relay serves');
    assert.deepEqual(bsdIdentityOf('epl', row('007')), { bsd: 'archive_stored', bsdEventId: '007' }, 'a run of digits is a run of digits, leading zeros kept');
    for (const bad of [null, undefined, '', 'abc', '12a', ' 5', '5 ', '-5', '5.5']) assert.deepEqual(bsdIdentityOf('epl', row(bad)), { bsd: 'none', bsdEventId: null }, `not an id: ${JSON.stringify(bad)}`);
    assert.deepEqual(bsdIdentityOf('epl', { contextRow: null }), { bsd: 'none', bsdEventId: null }, 'a game with no row');
    assert.deepEqual(bsdIdentityOf('epl'), { bsd: 'none', bsdEventId: null }, 'the defaults: the archive was asked, it answered, there is no row');
    assert.deepEqual(bsdIdentityOf('epl', { contextOk: false, ...row('642951') }), { bsd: 'lookup_failed', bsdEventId: null }, 'a failed read is not none, and an id beside it is not read');
    assert.deepEqual(bsdIdentityOf('epl', { briefAttempted: false, ...row('642951') }), { bsd: 'not_attempted', bsdEventId: null }, 'the archive was not asked');
    assert.deepEqual(bsdIdentityOf('nba', { contextOk: false, briefAttempted: false }), { bsd: 'not_applicable', bsdEventId: null }, 'not applicable outranks a failed or skipped read');
    assert.equal(bsdIdentityOf('EPL', row('1')).bsd, 'archive_stored', 'the relay lower-cases the sport before it looks it up');
    assert.equal(bsdIdentityOf(undefined).bsd, 'not_applicable'); assert.equal(bsdIdentityOf(null).bsd, 'not_applicable');
  });

  scenario('fetchAndAssembleGio: identity.bsd is the relay route\'s rule read off the /context/game body: archive_stored with the id, none, lookup_failed, not_applicable', async () => {
    const epl = { id: 'espn:7', espnEventId: '7', sport: 'epl', away: team('A', 'A', 1), home: team('B', 'B', 2) };
    const soccerRoute = ctx => route({ slate: () => slateOf([epl]), context: ctx, summary: () => reply(200, {}) });
    const stored = await withFetch(soccerRoute(() => reply(200, { ok: true, resolved: true, game: { id: 'X', bsd_event_id: '642951' }, archive: { gameBriefs: [] } })), () => fetchAndAssembleGio({ sport: 'epl', date: '2026-12-13', eventId: '7', espnPath: 'soccer/eng.1' }));
    assert.deepEqual([stored.identity.bsd, stored.identity.providerIds.bsd, stored.identity.espn], ['archive_stored', '642951', 'slate']);
    const noId = await withFetch(soccerRoute(() => reply(200, { ok: true, resolved: true, game: { id: 'X', bsd_event_id: null }, archive: { gameBriefs: [] } })), () => fetchAndAssembleGio({ sport: 'epl', date: '2026-12-13', eventId: '7', espnPath: 'soccer/eng.1' }));
    assert.deepEqual([noId.identity.bsd, noId.identity.providerIds.bsd], ['none', null]);
    const noRow = await withFetch(soccerRoute(() => reply(200, { ok: true, resolved: false, game: null, archive: { gameBriefs: [] } })), () => fetchAndAssembleGio({ sport: 'epl', date: '2026-12-13', eventId: '7', espnPath: 'soccer/eng.1' }));
    assert.equal(noRow.identity.bsd, 'none', 'a game with no archive row (the relay says none, read live 2026-12-16 on a not-yet-joined game)');
    const failed = await withFetch(soccerRoute(() => reply(500, {})), () => fetchAndAssembleGio({ sport: 'epl', date: '2026-12-13', eventId: '7', espnPath: 'soccer/eng.1' }));
    assert.deepEqual([failed.identity.bsd, failed.identity.providerIds.bsd], ['lookup_failed', null]);
    const down = await withFetch(soccerRoute(() => { throw new Error('network down'); }), () => fetchAndAssembleGio({ sport: 'epl', date: '2026-12-13', eventId: '7', espnPath: 'soccer/eng.1' }));
    assert.equal(down.identity.bsd, 'lookup_failed', 'a fetch that throws is a read that failed');
    const nbaWithId = await withFetch(route({ context: () => reply(200, { ok: true, resolved: true, game: { id: 'X', bsd_event_id: '5' }, archive: { gameBriefs: [] } }) }), () => fetchAndAssembleGio({ date: '2026-12-13', eventId: '1' }));
    assert.deepEqual([nbaWithId.identity.bsd, nbaWithId.identity.providerIds.bsd], ['not_applicable', null], 'nba is not a BSD sport: an id in the body is not read');
    assert.equal(stored.provenance.groups.identity.state, 'ok', 'the identity group still follows how the ESPN id was obtained'); assert.equal('bsd' in stored.provenance.sources, false, 'BSD itself was not asked for a venue');
  });

  scenario('fetchAndAssembleGio: a context fetch that fails outright, or answers not ok, is unavailable and its body is not read', async () => {
    const down = await withFetch(route({ context: () => { throw new Error('network down'); } }), () => fetchAndAssembleGio({ date: '2026-12-13', eventId: '1' }));
    assert.equal(down.provenance.sources.context, 'unavailable');
    assert.equal(down.provenance.sources.summary, 'ok');
    const bodyOnA500 = { ok: true, resolved: true, game: { id: 'LEAKED' }, archive: { gameBriefs: [{ brief_text: 'LEAKED' }] } };
    const notOk = await withFetch(route({ context: () => reply(500, bodyOnA500), summary: () => reply(503, { pickcenter: [{ awayTeamOdds: { moneyLine: -150 }, homeTeamOdds: { moneyLine: 130 } }] }) }),
      () => fetchAndAssembleGio({ date: '2026-12-13', eventId: '1' }));
    assert.equal(notOk.provenance.sources.context, 'unavailable');
    assert.equal(notOk.archiveId, null);
    assert.equal(notOk.context.brief, null);
    assert.equal(notOk.provenance.sources.summary, 'unavailable');
    assert.equal(notOk.market, null);
  });

  scenario('fetchAndAssembleGio: a slate without the game, or that did not answer, is an error naming the sport, the date and the event id', async () => {
    await assert.rejects(withFetch(route({ slate: () => slateOf([g1]) }), () => fetchAndAssembleGio({ date: '2026-12-13', eventId: '5' })),
      e => e.message.includes('nba') && e.message.includes('2026-12-13') && e.message.includes('eventId=5'));
    await assert.rejects(withFetch(route({ slate: () => reply(500, {}) }), () => fetchAndAssembleGio({ date: '2026-12-13' })),
      e => e.message.includes('No nba game found') && e.message.includes('2026-12-13'));
  });

  for (const [name, fn] of scenarios) {
    try { await fn(); } catch (e) {
      console.error(`gio-lib self-test FAIL, scenario "${name}":\n${e.stack || e}`);
      process.exitCode = 1;
      return;
    }
  }
  console.log(`gio-lib self-test PASS (${scenarios.length} scenarios)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    await runSelfTest();
  } else if (args.includes('--live')) {
    const dateIdx = args.indexOf('--date');
    const date = dateIdx >= 0 ? args[dateIdx + 1] : '2026-12-13';
    const eventIdx = args.indexOf('--event');
    const eventId = eventIdx >= 0 ? args[eventIdx + 1] : undefined;
    const gio = await fetchAndAssembleGio({ sport: 'nba', date, eventId });
    console.log(JSON.stringify(gio, null, 2));
  }
}
