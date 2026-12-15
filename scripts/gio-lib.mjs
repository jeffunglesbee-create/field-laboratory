#!/usr/bin/env node
/**
 * gio-lib.mjs — Canonical Game Intelligence Object (field.gio.v1) assembler.
 * LAB-FIRST-A: pure factual/statistical assembly + provenance tracking (ADR-002 / Rule F compliant).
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

function extractLeaders(summaryResp) {
  const groups = Array.isArray(summaryResp?.leaders) ? summaryResp.leaders : [];
  const out = [];
  for (const teamGroup of groups) {
    const teamAbbr = teamGroup?.team?.abbreviation || null;
    for (const cat of (teamGroup?.leaders || [])) {
      const top = cat?.leaders?.[0];
      if (!top) continue;
      out.push({
        category: cat.name || cat.displayName || 'stat',
        player: top.athlete?.displayName || top.athlete?.shortName || null,
        teamAbbr,
        displayValue: top.displayValue ?? null,
      });
    }
  }
  return out.slice(0, 6);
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

export function assembleGio({
  slateGame,
  contextResp = null,
  summaryResp = null,
  slateOk = Boolean(slateGame),
  contextOk = contextResp !== null,
  summaryOk = summaryResp !== null,
  assembledAt = new Date().toISOString(),
}) {
  const g = slateGame || {};
  const ctxGame = contextResp?.game || null;
  const venueInfo = summaryResp?.gameInfo?.venue || null;
  const pc = Array.isArray(summaryResp?.pickcenter) ? summaryResp.pickcenter[0] : null;
  const streams = Array.isArray(g.streams) ? g.streams : [];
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

  const seasonSeriesSummary = Array.isArray(summaryResp?.seasonseries) && summaryResp.seasonseries[0]?.summary
    ? summaryResp.seasonseries[0].summary
    : null;

  const contextSource = !contextOk
    ? 'unavailable'
    : (contextResp?.resolved ? 'ok' : 'not_archived');

  return {
    schema: 'field.gio.v1',
    id: g.id || (g.espnEventId ? `espn:${g.espnEventId}` : null),
    archiveId: ctxGame?.id || null,
    espnEventId: g.espnEventId || null,
    sport: g.sport || null,
    league: g.league || null,
    state: g.state || null,
    start: g.start || ctxGame?.start_time || null,
    venue: {
      name: venueInfo?.fullName || g.venue || ctxGame?.venue || null,
      city: venueInfo?.address?.city || null,
      state: venueInfo?.address?.state || null,
      // `grass` is the playing SURFACE, not a roof (the relay's comment, 2026-12-15); a venue with no `grass` key says nothing: null, not false.
      indoor: typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null,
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
        linescores: g.linescores?.away || null,
      },
      home: {
        name: g.home?.name || ctxGame?.home || null,
        abbr: g.home?.abbr || null,
        score: g.home?.score ?? ctxGame?.home_score ?? null,
        linescores: g.linescores?.home || null,
      },
    },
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
    leaders: extractLeaders(summaryResp),
    context: {
      brief,
      briefType,
      injuriesCount: extractInjuriesCount(summaryResp, awayId, homeId),
      seasonSeriesSummary,
    },
    provenance: {
      assembledAt,
      sources: {
        slate: slateOk ? 'ok' : 'unavailable',
        context: contextSource,
        summary: summaryOk ? 'ok' : 'unavailable',
      },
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

  return assembleGio({ slateGame, contextResp, summaryResp, slateOk, contextOk, summaryOk });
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
    assert.equal(assembleGio({ slateGame: { id: 'g' }, summaryResp: { gameInfo: { venue: { fullName: 'V', grass: true } } } }).venue.indoor, false);
    assert.equal(assembleGio({ slateGame: { id: 'g' }, summaryResp: { gameInfo: { venue: { fullName: 'V', grass: false } } } }).venue.indoor, true);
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

  scenario('leaders: at most six, an empty category is skipped, each carries its team', () => {
    const cat = (n) => ({ name: `c${n}`, leaders: [{ athlete: { displayName: `P${n}` }, displayValue: String(n) }] });
    const gio = assembleGio({
      slateGame: { id: 'g' },
      summaryResp: {
        leaders: [
          { team: { abbreviation: 'BOS' }, leaders: [{ name: 'empty', leaders: [] }, cat(1), cat(2), cat(3), cat(4)] },
          { team: { abbreviation: 'BKN' }, leaders: [cat(5), cat(6), cat(7), cat(8)] },
        ],
      },
    });
    assert.equal(gio.leaders.length, 6);
    assert.deepEqual(gio.leaders[0], { category: 'c1', player: 'P1', teamAbbr: 'BOS', displayValue: '1' });
    assert.equal(gio.leaders[5].teamAbbr, 'BKN');
  });

  scenario('injuries: each team\'s list counts toward its own side', () => {
    const gio = assembleGio({
      slateGame: { id: 'g' },
      contextResp: { ok: true, resolved: true, game: { id: 'X', away_team_id: '2', home_team_id: '17' } },
      summaryResp: { injuries: [{ team: { id: '17' }, injuries: [{}, {}] }, { team: { id: '2' }, injuries: [{}] }, { team: { id: '99' }, injuries: [{}, {}, {}, {}] }] },
    });
    assert.deepEqual(gio.context.injuriesCount, { away: 1, home: 2 }, 'a third team counts toward neither');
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
