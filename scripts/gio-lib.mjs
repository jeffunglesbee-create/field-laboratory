#!/usr/bin/env node
/**
 * gio-lib.mjs — Canonical Game Intelligence Object (field.gio.v1) assembler.
 * LAB-FIRST-A: pure factual/statistical assembly + provenance tracking (ADR-002 / Rule F compliant).
 */

import assert from 'node:assert/strict';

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

export function computeImpliedWinProb(pickcenter, sport) {
  if (!pickcenter) return null;
  const awayRaw = mlToProb(pickcenter.awayTeamOdds?.moneyLine);
  const homeRaw = mlToProb(pickcenter.homeTeamOdds?.moneyLine);
  if (awayRaw == null || homeRaw == null) return null;
  const isSoccer = ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'mls', 'ucl', 'facup', 'eflcup'].includes(sport);
  const drawRaw = isSoccer ? mlToProb(pickcenter.drawOdds?.moneyLine ?? pickcenter.drawMoneyLine) : null;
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

function extractInjuriesCount(summaryResp, awayId, homeId) {
  const groups = Array.isArray(summaryResp?.injuries) ? summaryResp.injuries : [];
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

  const brief = Array.isArray(contextResp?.archive?.briefs) && contextResp.archive.briefs[0]?.brief_text
    ? contextResp.archive.briefs[0].brief_text
    : (ctxGame?.note || null);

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
      indoor: venueInfo ? venueInfo.grass === false : null,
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
      impliedWinProb: computeImpliedWinProb(pc, g.sport),
    } : null,
    leaders: extractLeaders(summaryResp),
    context: {
      brief,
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

function runSelfTest() {
  const sample = assembleGio({
    slateGame: {
      id: 'espn:401910098',
      espnEventId: '401910098',
      sport: 'nba',
      league: 'NBA',
      state: 'final',
      start: '2026-12-13T20:00Z',
      away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 },
      home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 },
      linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] },
      venue: 'Barclays Center',
      streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }],
    },
    contextResp: {
      ok: true,
      resolved: true,
      game: { id: 'NBA_2026-12-13_e401910098', away_team_id: '2', home_team_id: '17' },
    },
    summaryResp: {
      gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } },
      pickcenter: [{
        provider: { name: 'DraftKings' },
        details: 'BOS -7.5',
        overUnder: 213.5,
        awayTeamOdds: { moneyLine: -316, teamId: '2' },
        homeTeamOdds: { moneyLine: 255, teamId: '17' },
      }],
      leaders: [{
        team: { abbreviation: 'BOS' },
        leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }],
      }],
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

  // Verify unarchived + unavailable summary never masquerade as ok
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

  console.log('gio-lib self-test PASS (2 scenarios)');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
  } else if (args.includes('--live')) {
    const dateIdx = args.indexOf('--date');
    const date = dateIdx >= 0 ? args[dateIdx + 1] : '2026-12-13';
    const eventIdx = args.indexOf('--event');
    const eventId = eventIdx >= 0 ? args[eventIdx + 1] : undefined;
    const gio = await fetchAndAssembleGio({ sport: 'nba', date, eventId });
    console.log(JSON.stringify(gio, null, 2));
  }
}
