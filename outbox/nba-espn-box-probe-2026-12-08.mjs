#!/usr/bin/env node
// PROBE BLOCK for the owner's choice (b), 2026-12-08: field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, entry "DECISION 2026-12-08".
// (b) = the client takes the NBA game id from /v2/games (espnEventId) and reads the box score from the relay's existing /espn-summary route. Rule 87.1 (probe first), Rule 100 (the premises, each with the
// one reading that refutes it), Rule 91 (a sampling probe prints its own coverage), Rule 90 (outbox/nba-espn-box-probe-mutation-2026-12-08.mjs breaks the judge on purpose).
//
//   node outbox/nba-espn-box-probe-2026-12-08.mjs --mode finals [--days 30] [--summaries 30] [--ot 4] [--gap-ms 1200] [--date YYYY-MM-DD] [--out outbox] [--relay URL]   needs the network: run it on a runner
//   node outbox/nba-espn-box-probe-2026-12-08.mjs --mode live   [--samples 8] [--every 420] [--out outbox] [--relay URL]                                               needs the network, and a game in play
//   node outbox/nba-espn-box-probe-2026-12-08.mjs --self-test                                                                                                       no network: designed summaries, the judge only
//
// PREMISES (finals mode; each one prints HOLDS or REFUTED with `ok of n`, and the first three exceptions):
//   P1  a /v2/games NBA row carries espnEventId, a string of digits, and id === 'espn:' + espnEventId
//   P2  /espn-summary/sports/basketball/nba/summary?event=<id> answers 200 with a readable box score (two teams, two competitors) to this runner
//   P3  per-player PTS sum to the totals row and to the header score, both teams        P3b  the header's quarter scores sum to the header score
//   P4  the stats `names` array is the same fourteen names in the same order             P5   five athletes per team have starter: true
//   P6  five athletes per team have active: true in a final                               P7   no Substitution play is inconsistent with the lineup before it, reading participants as [enters, leaves]
//   P8  replaying the Substitution plays from the starters gives exactly the active set, both teams
//   P9  a team's minutes sum to 240 + 25 per overtime period, within one minute for each player counted (the box score rounds each player's minutes)
//   P10 boxscore.players[0] is the away team                                              P11  a final lists at least three officials, each with a position name
// LIVE mode counts, per team per reading: L1 the summary answers 200 and reads as a box score in play, L2 five active:true, L3 the replay equals active, L4 per-player points equal the header score,
// L5 participants order. It reports numbers; it does not decide what a game "should" look like.
//
// COVERAGE is printed in the result's last `coverage:` line: dates requested of dates answered, rows, finals in the window, summaries requested of finals, summaries that read, and what the probe did not cover.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };

export const EXPECT_NAMES = 'MIN,PTS,FG,3PT,FT,REB,AST,TO,STL,BLK,OREB,DREB,PF,+/-';
const RELAY_DEFAULT = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const num = (name, d) => { const v = Number(flag(name, d)); if (!Number.isInteger(v) || v < 0) { console.error(`ABORT: ${name} must be a non-negative integer, got ${flag(name, d)}`); process.exit(2); } return v; };
const toInt = (x) => (Number.isInteger(x) ? x : (typeof x === 'string' && /^-?\d+$/.test(x) ? parseInt(x, 10) : null));

// ── the judge: pure, so the self-test and the mutation harness can drive it ─────────────────────────
export function judgeRow(row) {
  const eid = row && row.espnEventId;
  const hasEid = typeof eid === 'string' && /^\d+$/.test(eid);
  const idOk = hasEid && row.id === 'espn:' + eid;
  return { hasEid, idOk };
}

export function inventory(sum) {
  const rec = { read: false, flags: [], teams: [], officials: [], nOT: 0, state: null, awayFirst: null, plusMinusOther: [], period: null, clock: null };
  const bp = sum && sum.boxscore && Array.isArray(sum.boxscore.players) ? sum.boxscore.players : null;
  const comp = sum && sum.header && Array.isArray(sum.header.competitions) ? sum.header.competitions[0] : null;
  const cps = comp && Array.isArray(comp.competitors) ? comp.competitors : null;
  if (!bp || bp.length !== 2) { rec.flags.push('players'); return rec; }
  if (!cps || cps.length !== 2) { rec.flags.push('competitors'); return rec; }
  rec.read = true;
  rec.state = comp.status && comp.status.type ? comp.status.type.state : null;
  rec.period = comp.status && comp.status.period != null ? comp.status.period : null;
  rec.clock = comp.status && comp.status.displayClock != null ? comp.status.displayClock : null;
  const away = cps.find((c) => c.homeAway === 'away');
  rec.awayFirst = !!away && String(bp[0] && bp[0].team && bp[0].team.id) === String(away.id);
  if (!rec.awayFirst) rec.flags.push('away-first');
  let nOT = 0;
  for (const c of cps) nOT = Math.max(nOT, (Array.isArray(c.linescores) ? c.linescores.length : 0) - 4);
  rec.nOT = Math.max(0, nOT);
  for (const e of bp) {
    const tid = e && e.team && e.team.id != null ? String(e.team.id) : null;
    const st = e && Array.isArray(e.statistics) ? e.statistics[0] : null;
    const cp = cps.find((c) => String(c.id) === tid) || null;
    const names = st && Array.isArray(st.names) ? st.names : null;
    const iMIN = names ? names.indexOf('MIN') : -1;
    const iPTS = names ? names.indexOf('PTS') : -1;
    const iPM = names ? names.indexOf('+/-') : -1;
    const t = {
      teamId: tid, homeAway: cp ? cp.homeAway : null, namesKey: names ? names.join(',') : null,
      athletes: 0, played: 0, dnp: 0, neither: 0, starters: 0, active: 0, ptsSum: 0, minSum: 0,
      totalsPts: st && Array.isArray(st.totals) && iPTS >= 0 ? toInt(st.totals[iPTS]) : null,
      headerScore: cp ? toInt(cp.score) : null,
      lsSum: cp && Array.isArray(cp.linescores) ? cp.linescores.reduce((n, x) => n + (toInt(x && x.displayValue) || 0), 0) : null,
    };
    for (const a of st && Array.isArray(st.athletes) ? st.athletes : []) {
      t.athletes += 1;
      if (a.starter === true) t.starters += 1;
      if (a.active === true) t.active += 1;
      if (a.didNotPlay === true) { t.dnp += 1; continue; }
      if (names && Array.isArray(a.stats) && a.stats.length === names.length) {
        t.played += 1;
        t.ptsSum += toInt(a.stats[iPTS]) || 0;
        t.minSum += toInt(a.stats[iMIN]) || 0;
        if (!/^[+-]?\d+$/.test(String(a.stats[iPM]))) rec.plusMinusOther.push(String(a.stats[iPM]));
      } else t.neither += 1;
    }
    t.minDev = t.minSum - (240 + 25 * rec.nOT);
    rec.teams.push(t);
  }
  const fin = rec.state === 'post';
  for (const t of rec.teams) {
    if (t.namesKey !== EXPECT_NAMES) rec.flags.push('names');
    if (t.neither) rec.flags.push('athlete-shape');
    if (t.starters !== 5) rec.flags.push('starters');
    if (fin) {
      if (t.active !== 5) rec.flags.push('active');
      if (t.ptsSum !== t.totalsPts || t.ptsSum !== t.headerScore) rec.flags.push('pts-sum');
      if (t.lsSum !== t.headerScore) rec.flags.push('linescores-sum');
      if (Math.abs(t.minDev) > t.played) rec.flags.push('minutes');
    }
  }
  const off = sum && sum.gameInfo && Array.isArray(sum.gameInfo.officials) ? sum.gameInfo.officials : [];
  rec.officials = off.map((o) => (o && o.position && typeof o.position.name === 'string' ? o.position.name : ''));
  return rec;
}

export function replay(sum) {
  const out = { teams: {}, subs: 0, orderViolations: 0, unknownTeam: 0, badShape: 0, match: false };
  const bp = sum && sum.boxscore && Array.isArray(sum.boxscore.players) ? sum.boxscore.players : [];
  for (const e of bp) {
    const tid = String(e && e.team && e.team.id);
    const ath = e && Array.isArray(e.statistics) && e.statistics[0] && Array.isArray(e.statistics[0].athletes) ? e.statistics[0].athletes : [];
    const cur = new Set();
    const act = new Set();
    for (const a of ath) {
      const id = String(a && a.athlete && a.athlete.id);
      if (a && a.starter === true) cur.add(id);
      if (a && a.active === true) act.add(id);
    }
    out.teams[tid] = { cur, act, match: false };
  }
  const plays = Array.isArray(sum && sum.plays)
    ? sum.plays.map((p, i) => [p, i]).sort((x, y) => (Number(x[0] && x[0].sequenceNumber) - Number(y[0] && y[0].sequenceNumber)) || (x[1] - y[1])).map((x) => x[0])
    : [];
  for (const p of plays) {
    if (!p || !p.type || p.type.text !== 'Substitution') continue;
    const ps = Array.isArray(p.participants) ? p.participants : [];
    if (ps.length !== 2) { out.badShape += 1; continue; }
    const t = out.teams[String(p.team && p.team.id)];
    if (!t) { out.unknownTeam += 1; continue; }
    const enter = String(ps[0].athlete && ps[0].athlete.id);
    const leave = String(ps[1].athlete && ps[1].athlete.id);
    out.subs += 1;
    if (!t.cur.has(leave) || t.cur.has(enter)) out.orderViolations += 1;
    t.cur.delete(leave);
    t.cur.add(enter);
  }
  for (const k of Object.keys(out.teams)) { const t = out.teams[k]; t.match = t.cur.size === t.act.size && [...t.cur].every((x) => t.act.has(x)); }
  out.match = Object.keys(out.teams).length === 2 && Object.values(out.teams).every((t) => t.match);
  return out;
}

// rows: every /v2/games row read; recs: one { eid, status, inv, rep } per summary requested
export function verdicts(rows, recs) {
  const out = [];
  const add = (id, text, pool, test, unit) => {
    const bad = pool.filter((x) => !test(x));
    out.push({ id, text, unit, n: pool.length, ok: pool.length - bad.length, held: pool.length > 0 && bad.length === 0, examples: bad.slice(0, 3).map((x) => x.eid || x.id || '?') });
  };
  add('P1', "a /v2/games NBA row carries espnEventId (digits, a string) and id === 'espn:' + espnEventId", rows, (r) => judgeRow(r).idOk, 'rows');
  add('P2', 'the summary route answers 200 with a readable box score to this runner', recs, (r) => r.status === 200 && !!r.inv && r.inv.read, 'summaries requested');
  const fin = recs.filter((r) => r.inv && r.inv.read && r.inv.state === 'post');
  const clean = (f) => (r) => !r.inv.flags.includes(f);
  add('P3', 'per-player PTS sum to the totals row and to the header score, both teams', fin, clean('pts-sum'), 'final games read');
  add('P3b', "the header's quarter scores sum to the header score, both teams", fin, clean('linescores-sum'), 'final games read');
  add('P4', 'the stats names array is the same fourteen names in the same order', fin, clean('names'), 'final games read');
  add('P5', 'five athletes per team have starter: true', fin, clean('starters'), 'final games read');
  add('P6', 'five athletes per team have active: true in a final', fin, clean('active'), 'final games read');
  add('P7', 'no Substitution play is inconsistent with the lineup before it (participants read as [enters, leaves])', fin, (r) => !!r.rep && r.rep.orderViolations === 0 && r.rep.unknownTeam === 0 && r.rep.badShape === 0, 'final games read');
  add('P8', 'replaying the Substitution plays from the starters gives exactly the active set, both teams', fin, (r) => !!r.rep && r.rep.match, 'final games read');
  add('P9', "a team's minutes sum to 240 + 25 per overtime period, within one minute per player counted", fin, clean('minutes'), 'final games read');
  add('P10', 'boxscore.players[0] is the away team', fin, clean('away-first'), 'final games read');
  add('P11', 'a final lists at least three officials, each with a position name', fin, (r) => r.inv.officials.length >= 3 && r.inv.officials.every((n) => n.length > 0), 'final games read');
  return out;
}

// LIVE: one entry per team per reading. Numbers, not a verdict on what a game should look like.
export function liveCounts(recs) {
  const c = { readings: 0, read: 0, inPlay: 0, teamReadings: 0, active5: 0, replayMatch: 0, ptsFresh: 0, orderClean: 0 };
  for (const r of recs) {
    c.readings += 1;
    if (!(r.status === 200 && r.inv && r.inv.read)) continue;
    c.read += 1;
    if (r.inv.state === 'in') c.inPlay += 1;
    for (const t of r.inv.teams) {
      c.teamReadings += 1;
      if (t.active === 5) c.active5 += 1;
      if (t.ptsSum === t.headerScore) c.ptsFresh += 1;
      const rt = r.rep && r.rep.teams[t.teamId];
      if (rt && rt.match) c.replayMatch += 1;
    }
    if (r.rep && r.rep.orderViolations === 0) c.orderClean += 1;
  }
  return c;
}

// ── designed summaries, for the self-test ───────────────────────────────────────────────────────────
function mk(o = {}) {
  const nOT = o.nOT || 0;
  const team = (tid, tag, subSeq) => {
    const P = (n, starter, pts, min) => ({ active: false, athlete: { id: `${tid}${n}`, displayName: `${tag} ${n}` }, starter, didNotPlay: false, reason: '', ejected: false, stats: [String(min), String(pts), '1-2', '0-0', '0-0', '1', '1', '0', '0', '0', '0', '1', '1', '0'] });
    const ath = [P('s1', true, 20, 34), P('s2', true, 15, 34), P('s3', true, 10, 34), P('s4', true, 5, 34), P('s5', true, 0, 34),
      P('b1', !!o.sixStarters, 8 + 10 * nOT, o.minutesNoOT ? 30 : 30 + 25 * nOT), P('b2', false, 6, 20), P('b3', false, 4, 20)];
    ath.push({ active: false, athlete: { id: `${tid}d1`, displayName: `${tag} d1` }, starter: false, didNotPlay: true, reason: 'REST', ejected: false, stats: [] });
    if (o.breakPts) ath[0].stats[1] = '21';
    const on = [`${tid}b1`, `${tid}s1`, `${tid}s3`, `${tid}s4`, `${tid}s5`];
    for (const a of ath) a.active = on.includes(a.athlete.id) && !(o.breakActive && a.athlete.id === `${tid}s5`);
    const names = o.names ? EXPECT_NAMES.split(',').reverse() : EXPECT_NAMES.split(',');
    const score = 68 + 10 * nOT + (o.breakPts ? 1 : 0);
    return {
      tid, score, ath, names,
      subs: [[subSeq, `${tid}b1`, `${tid}s1`], [subSeq + 2, `${tid}b2`, `${tid}s2`], [subSeq + 10, `${tid}s1`, `${tid}b2`]],
      ls: [o.breakLs ? 18 : 17, 17, 17, 17, ...Array(nOT).fill(10)].map((n) => ({ displayValue: String(n) })),
    };
  };
  const A = team('1', 'A', 10);
  const B = team('2', 'B', 11);
  const entry = (T) => ({ team: { id: T.tid }, statistics: [{ names: T.names, athletes: T.ath, totals: ['', String(T.score - (o.breakPts ? 1 : 0)), '', '', '', '', '', '', '', '', '', '', '', ''] }] });
  const sub = (T, [seq, enter, leave], other) => ({ type: { text: 'Substitution' }, sequenceNumber: String(seq), team: { id: o.subsOtherTeam ? other.tid : T.tid }, participants: o.swap ? [{ athlete: { id: leave } }, { athlete: { id: enter } }] : [{ athlete: { id: enter } }, { athlete: { id: leave } }] });
  const plays = [{ type: { text: 'Jumpball' }, sequenceNumber: '4', team: { id: A.tid }, participants: [] }];
  for (let i = 0; i < 3; i++) { plays.push(sub(B, B.subs[i], A)); plays.push(sub(A, A.subs[i], B)); }
  plays.reverse();
  const players = o.homeFirst ? [entry(B), entry(A)] : [entry(A), entry(B)];
  return {
    boxscore: { players },
    header: { competitions: [{ status: { type: { state: o.state || 'post' }, period: 4, displayClock: '0.0' }, competitors: [{ id: B.tid, homeAway: 'home', score: String(B.score + (o.headerAhead || 0)), linescores: B.ls }, { id: A.tid, homeAway: 'away', score: String(A.score + (o.headerAhead || 0)), linescores: A.ls }] }] },
    gameInfo: { officials: Array.from({ length: o.officials == null ? 3 : o.officials }, (_, i) => i + 1).map((n) => ({ displayName: `o${n}`, position: { name: 'Referee' }, order: n })) },
    plays,
  };
}

function selfTest() {
  const good = mk();
  const cases = [
    ['C01 a designed final reads as a box score with no flags and five starters a side', () => { const i = inventory(good); return i.read && i.flags.length === 0 && i.teams.every((t) => t.starters === 5 && t.played === 8 && t.dnp === 1); }],
    ['C02 a row whose id is espn: plus its espnEventId is an id', () => { const j = judgeRow({ id: 'espn:1', espnEventId: '1' }); return j.hasEid && j.idOk; }],
    ['C03 a row whose id differs from its espnEventId is not an id', () => !judgeRow({ id: 'espn:2', espnEventId: '1' }).idOk],
    ['C04 a numeric espnEventId is not an id', () => !judgeRow({ id: 'espn:1', espnEventId: 1 }).hasEid],
    ['C05 a null espnEventId is not an id', () => !judgeRow({ id: 'espn:1', espnEventId: null }).hasEid],
    ['C06 points that do not sum to the totals row and the header are flagged', () => inventory(mk({ breakPts: true })).flags.includes('pts-sum')],
    ['C07 a player who did not play is counted as did-not-play, not as played', () => { const t = inventory(good).teams[0]; return t.dnp === 1 && t.played === 8 && t.neither === 0; }],
    ['C08 six starters on a side is flagged', () => inventory(mk({ sixStarters: true })).flags.includes('starters')],
    ['C09 four active athletes in a final is flagged', () => inventory(mk({ breakActive: true })).flags.includes('active')],
    ['C10 a changed names array is flagged', () => inventory(mk({ names: true })).flags.includes('names')],
    ['C11 a designed overtime game, 265 minutes a side, is not flagged', () => { const i = inventory(mk({ nOT: 1 })); return i.nOT === 1 && i.flags.length === 0; }],
    ['C12 an overtime game whose minutes stop at 240 is flagged', () => inventory(mk({ nOT: 1, minutesNoOT: true })).flags.includes('minutes')],
    ['C13 the replay of the designed substitutions equals the active set, both teams', () => { const r = replay(good); return r.match && r.subs === 6 && r.orderViolations === 0; }],
    ['C14 participants read in the other order show up as order violations', () => replay(mk({ swap: true })).orderViolations > 0],
    ['C15 a substitution tagged with the other team shows up as a violation and breaks the match', () => { const r = replay(mk({ subsOtherTeam: true })); return r.orderViolations > 0 && !r.match; }],
    ['C16 boxscore.players[0] being the home team is flagged', () => inventory(mk({ homeFirst: true })).flags.includes('away-first')],
    ['C17 a body that is not two teams does not read', () => { const i = inventory({ boxscore: { players: [] } }); return !i.read && i.flags.includes('players'); }],
    ['C18 officials are listed by position name', () => JSON.stringify(inventory(good).officials) === JSON.stringify(['Referee', 'Referee', 'Referee'])],
    ['C19 one bad game among three refutes P3 and names it', () => { const mkRec = (eid, o) => { const b = mk(o); return { eid, status: 200, inv: inventory(b), rep: replay(b) }; }; const v = verdicts([], [mkRec('a', {}), mkRec('b', { breakPts: true }), mkRec('c', {})]).find((x) => x.id === 'P3'); return !v.held && v.ok === 2 && v.n === 3 && v.examples[0] === 'b'; }],
    ['C20 three clean games and one good row hold all twelve premises, in order', () => { const mkRec = (eid) => { const b = mk(); return { eid, status: 200, inv: inventory(b), rep: replay(b) }; }; const rows = [{ id: 'espn:1', espnEventId: '1' }]; const v = verdicts(rows, [mkRec('a'), mkRec('b'), mkRec('c')]); return v.every((x) => x.held) && v.map((x) => x.id).join() === 'P1,P2,P3,P3b,P4,P5,P6,P7,P8,P9,P10,P11'; }],
    ['C21 a 403 is not an answer (P2), even with a readable body', () => { const v = verdicts([], [{ eid: 'x', status: 403, inv: inventory(good), rep: null }]).find((x) => x.id === 'P2'); return !v.held && v.ok === 0; }],
    ['C22 an empty pool does not hold a premise', () => !verdicts([], []).find((x) => x.id === 'P1').held],
    ['C23 live counts: five active, a matching replay and fresh points are counted per team', () => { const b = mk({ state: 'in' }); const c = liveCounts([{ status: 200, inv: inventory(b), rep: replay(b) }, { status: 403, inv: null, rep: null }]); return c.readings === 2 && c.read === 1 && c.inPlay === 1 && c.teamReadings === 2 && c.active5 === 2 && c.replayMatch === 2 && c.ptsFresh === 2 && c.orderClean === 1; }],
    ['C24 live counts: four active, a replay that differs and points behind the header are not counted', () => { const o = { state: 'in', breakActive: true, headerAhead: 2 }; const b = mk(o); const c = liveCounts([{ status: 200, inv: inventory(b), rep: replay(b) }]); return c.teamReadings === 2 && c.active5 === 0 && c.ptsFresh === 0 && c.replayMatch === 0; }],
    ['C25 live counts: a final is a reading but not a game in play', () => { const b = mk(); const c = liveCounts([{ status: 200, inv: inventory(b), rep: replay(b) }]); return c.read === 1 && c.inPlay === 0; }],
    ['C26 two officials refute P11', () => { const b = mk({ officials: 2 }); const v = verdicts([], [{ eid: 'x', status: 200, inv: inventory(b), rep: replay(b) }]).find((x) => x.id === 'P11'); return !v.held; }],
    ['C27 quarter scores that do not sum to the header score are flagged', () => inventory(mk({ breakLs: true })).flags.includes('linescores-sum')],
    ['C28 each premise is refuted by the designed defect it names', () => {
      const rec = (o) => { const b = mk(o); return { eid: 'x', status: 200, inv: inventory(b), rep: replay(b) }; };
      const pairs = [['P3', { breakPts: true }], ['P3b', { breakLs: true }], ['P4', { names: true }], ['P5', { sixStarters: true }], ['P6', { breakActive: true }], ['P7', { swap: true }], ['P8', { breakActive: true }], ['P9', { nOT: 1, minutesNoOT: true }], ['P10', { homeFirst: true }], ['P11', { officials: 2 }]];
      const p1 = verdicts([{ id: 'espn:2', espnEventId: '1' }], []).find((x) => x.id === 'P1');
      const p2 = verdicts([], [{ eid: 'x', status: 200, inv: inventory({ boxscore: { players: [] } }), rep: null }]).find((x) => x.id === 'P2');
      return !p1.held && !p2.held && pairs.every(([id, o]) => { const v = verdicts([], [rec(o)]).find((x) => x.id === id); return !!v && !v.held && v.n === 1; });
    }],
  ];
  let bad = 0;
  for (const [label, f] of cases) { let pass = false; try { pass = !!f(); } catch (_e) { pass = false; } if (!pass) bad += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}`); }
  console.log(`self-test: ${cases.length - bad} of ${cases.length} cases as declared`);
  process.exit(bad ? 1 : 0);
}

// ── the reader ───────────────────────────────────────────────────────────────────────────────────────
const etToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const addDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const tally = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} x${n}`).join(', ') || '-'; };

async function getJson(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json' } });
    const text = await r.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_e) { body = null; }
    return { status: r.status, bytes: text.length, ms: Date.now() - t0, body, h: { enc: r.headers.get('content-encoding'), len: r.headers.get('content-length'), cache: r.headers.get('cf-cache-status'), relayError: r.headers.get('x-relay-error'), ray: (r.headers.get('cf-ray') || '').split('-').pop() || null } };
  } catch (e) { return { status: 0, bytes: 0, ms: Date.now() - t0, body: null, error: String(e && e.message), h: {} }; }
}

function sink(name) {
  const lines = [];
  return { log: (s = '') => { console.log(s); lines.push(s); }, write: (dir) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, name); fs.writeFileSync(f, `${lines.join('\n')}\n`); return f; } };
}

async function finalsMain() {
  const relay = String(flag('--relay', RELAY_DEFAULT)).replace(/\/$/, '');
  const days = num('--days', 30), maxSum = num('--summaries', 30), maxOT = num('--ot', 4), gap = num('--gap-ms', 1200);
  const today = flag('--date') || etToday();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const S = sink(`nba-espn-box-probe-finals-${stamp}.txt`);
  const { log } = S;
  log(`# NBA ESPN box-score probe, finals, ${stamp}`);
  log(`relay ${relay}; today (ET) ${today}; ${days} days back plus tomorrow; up to ${maxSum} newest finals plus up to ${maxOT} overtime finals; ${gap} ms between summary reads`);
  log(`command: node outbox/nba-espn-box-probe-2026-12-08.mjs --mode finals --days ${days} --summaries ${maxSum} --ot ${maxOT} --gap-ms ${gap}${flag('--date') ? ` --date ${flag('--date')}` : ''}`);
  log(`runner: ${process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID} sha ${process.env.GITHUB_SHA}` : 'local (not a runner)'}; node ${process.version}`);
  const dates = [];
  for (let i = days - 1; i >= -1; i--) dates.push(addDays(today, -i));
  log('\n## /v2/games?sport=nba, one read per date');
  const rows = [];
  let answered = 0;
  const sources = [];
  for (const d of dates) {
    const r = await getJson(`${relay}/v2/games?sport=nba&date=${d}`);
    const games = r.status === 200 && r.body && Array.isArray(r.body.games) ? r.body.games : null;
    if (games) { answered += 1; sources.push(String(r.body.source)); for (const g of games) rows.push({ ...g, _date: d }); }
    const c = games ? { n: games.length, eid: games.filter((g) => judgeRow(g).hasEid).length, ok: games.filter((g) => judgeRow(g).idOk).length, fin: games.filter((g) => g.state === 'final').length, ot: games.filter((g) => g.state === 'final' && g.linescores && Array.isArray(g.linescores.home) && g.linescores.home.length > 4).length } : null;
    log(`${d} status ${r.status}${games ? ` games ${c.n}, with espnEventId ${c.eid}, id matches ${c.ok}, final ${c.fin}, overtime ${c.ot}, source ${r.body.source}` : ` NOT AN ANSWER ${r.error || ''}`}`);
  }
  const finals = rows.filter((g) => g.state === 'final' && judgeRow(g).hasEid).sort((a, b) => String(b.start).localeCompare(String(a.start)));
  const chosen = finals.slice(0, maxSum);
  const ots = finals.filter((g) => g.linescores && Array.isArray(g.linescores.home) && g.linescores.home.length > 4 && !chosen.includes(g)).slice(0, maxOT);
  const pick = [...chosen, ...ots];
  log(`\n## /espn-summary/sports/basketball/nba/summary, ${pick.length} reads (newest ${chosen.length} of ${finals.length} finals, plus ${ots.length} older overtime finals)`);
  const recs = [];
  for (const g of pick) {
    const r = await getJson(`${relay}/espn-summary/sports/basketball/nba/summary?event=${g.espnEventId}`);
    const inv = r.body ? inventory(r.body) : { read: false, flags: ['no-body'], teams: [], officials: [], nOT: 0, plusMinusOther: [], state: null };
    const rep = r.body && inv.read ? replay(r.body) : null;
    recs.push({ eid: g.espnEventId, date: g._date, away: g.away && g.away.abbr, home: g.home && g.home.abbr, status: r.status, bytes: r.bytes, ms: r.ms, h: r.h, inv, rep });
    log(`${g._date} ${String(g.away && g.away.abbr).padEnd(4)}@${String(g.home && g.home.abbr).padEnd(4)} ${g.espnEventId} status ${r.status} ${String(r.bytes).padStart(7)} B ${String(r.ms).padStart(5)} ms ray ${r.h.ray || '-'} err ${r.h.relayError || '-'} | ${inv.read ? `state ${inv.state} OT ${inv.nOT} active ${inv.teams.map((t) => t.active)} starters ${inv.teams.map((t) => t.starters)} pts ${inv.teams.map((t) => `${t.ptsSum}/${t.totalsPts}/${t.headerScore}`)} minDev ${inv.teams.map((t) => t.minDev)} subs ${rep.subs} replay ${rep.match ? 'match' : 'DIFF'} order-violations ${rep.orderViolations} officials ${inv.officials.length}` : 'NOT READ'} | flags [${[...new Set(inv.flags)].join(',')}]`);
    await sleep(gap);
  }
  const fin = recs.filter((r) => r.inv.read && r.inv.state === 'post');
  const V = verdicts(rows, recs);
  log('\n## premises');
  for (const v of V) log(`${v.id.padEnd(4)} ${v.held ? 'HOLDS   ' : 'REFUTED '} ${v.ok} of ${v.n} ${v.unit}${v.held ? '' : ` (first exceptions: ${v.examples.join(', ') || 'none: empty pool'})`}  ${v.text}`);
  log('\n## measured, not judged');
  log(`summary statuses: ${tally(recs.map((r) => r.status))}`);
  log(`summary bytes (decoded): min ${Math.min(...recs.map((r) => r.bytes))}, median ${median(recs.map((r) => r.bytes))}, max ${Math.max(...recs.map((r) => r.bytes))}; content-encoding as seen by this client: ${tally(recs.map((r) => r.h.enc))}; content-length present: ${recs.filter((r) => r.h.len).length} of ${recs.length}`);
  log(`summary read time ms: median ${median(recs.map((r) => r.ms))}, max ${Math.max(...recs.map((r) => r.ms))}; cf-cache-status: ${tally(recs.map((r) => r.h.cache))}; data centres: ${tally(recs.map((r) => r.h.ray))}`);
  log(`stats names arrays: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.namesKey)))}`);
  log(`active per team: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.active)))}; starters per team: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.starters)))}`);
  log(`athletes listed per team: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.athletes)))}; did-not-play per team: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.dnp)))}; athletes with neither stats nor did-not-play: ${fin.reduce((n, r) => n + r.inv.teams.reduce((m, t) => m + t.neither, 0), 0)}`);
  log(`overtime periods per game: ${tally(fin.map((r) => r.inv.nOT))}; minutes deviation from 240+25*OT per team: ${tally(fin.flatMap((r) => r.inv.teams.map((t) => t.minDev)))}`);
  log(`officials per game: ${tally(fin.map((r) => r.inv.officials.length))}; positions: ${tally(fin.flatMap((r) => r.inv.officials))}`);
  log(`+/- values that are not an integer with optional sign: ${tally(fin.flatMap((r) => r.inv.plusMinusOther))}`);
  log(`Substitution plays per game: min ${Math.min(...fin.map((r) => r.rep.subs))}, median ${median(fin.map((r) => r.rep.subs))}, max ${Math.max(...fin.map((r) => r.rep.subs))}; V2 response source: ${tally(sources)}`);
  const cov = `coverage: ${answered} of ${dates.length} dates answered (${days} days to ${today} plus tomorrow); ${rows.length} rows, ${rows.filter((g) => judgeRow(g).hasEid).length} with espnEventId, ${rows.filter((g) => judgeRow(g).idOk).length} with id == 'espn:'+espnEventId; ${finals.length} finals in the window; ${recs.length} summaries requested (newest ${chosen.length} plus ${ots.length} overtime), ${recs.filter((r) => r.status === 200).length} answered 200, ${recs.filter((r) => r.inv.read).length} read as a box score, ${fin.length} were finals with the replay compared; one runner, one reading per summary. NOT covered: a game in play (--mode live), other seasons, other sports, any browser outside a GitHub runner.`;
  log(`\n${cov}`);
  const f = S.write(flag('--out', 'outbox'));
  console.log(`wrote ${f}`);
  process.exit(V.every((v) => v.held) ? 0 : 1);
}

async function liveMain() {
  const relay = String(flag('--relay', RELAY_DEFAULT)).replace(/\/$/, '');
  const samples = num('--samples', 8), every = num('--every', 420);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const S = sink(`nba-espn-box-probe-live-${stamp}.txt`);
  const { log } = S;
  log(`# NBA ESPN box-score probe, live, started ${stamp}`);
  log(`relay ${relay}; ${samples} samples, ${every} s apart; a row is read as in play when state is live, or it is not final and has a period and a score (the client's own test in mapV2ToESPN)`);
  log(`command: node outbox/nba-espn-box-probe-2026-12-08.mjs --mode live --samples ${samples} --every ${every}`);
  log(`runner: ${process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID} sha ${process.env.GITHUB_SHA}` : 'local (not a runner)'}; node ${process.version}`);
  const recs = [];
  let withLive = 0;
  for (let k = 1; k <= samples; k++) {
    const at = new Date().toISOString();
    const rows = [];
    for (const d of [etToday(), addDays(etToday(), -1)]) {
      const r = await getJson(`${relay}/v2/games?sport=nba&date=${d}`);
      if (r.status === 200 && r.body && Array.isArray(r.body.games)) rows.push(...r.body.games);
    }
    const isLive = (g) => g.state === 'live' || (g.state !== 'final' && Number(g.periodNum) > 0 && ((g.home && g.home.score) > 0 || (g.away && g.away.score) > 0));
    const live = rows.filter((g) => isLive(g) && judgeRow(g).hasEid);
    log(`\n## sample ${k} of ${samples} at ${at}: ${rows.length} rows read, ${live.length} in play`);
    if (live.length) withLive += 1;
    for (const g of live) {
      const r = await getJson(`${relay}/espn-summary/sports/basketball/nba/summary?event=${g.espnEventId}`);
      const inv = r.body ? inventory(r.body) : { read: false, flags: ['no-body'], teams: [], officials: [], nOT: 0, plusMinusOther: [], state: null };
      const rep = r.body && inv.read ? replay(r.body) : null;
      recs.push({ eid: g.espnEventId, status: r.status, inv, rep });
      log(`${g.away && g.away.abbr}@${g.home && g.home.abbr} ${g.espnEventId} V2: period ${g.periodNum} clock ${g.clock} score ${g.away && g.away.score}-${g.home && g.home.score} | summary status ${r.status} ${r.bytes} B ${r.ms} ms ${inv.read ? `state ${inv.state} period ${inv.period} clock ${inv.clock} | teams ${inv.teams.map((t) => `${t.homeAway}: active ${t.active} starters ${t.starters} pts ${t.ptsSum} vs header ${t.headerScore}`).join(' ; ')} | replay ${rep.match ? 'match' : `DIFF ${Object.entries(rep.teams).map(([id, t]) => `${id}: replay-only [${[...t.cur].filter((x) => !t.act.has(x))}] active-only [${[...t.act].filter((x) => !t.cur.has(x))}]`).join(' ; ')}`} subs ${rep.subs} order-violations ${rep.orderViolations} | flags [${[...new Set(inv.flags)].join(',')}]` : 'NOT READ'}`);
    }
    S.write(flag('--out', 'outbox'));
    if (k < samples) await sleep(every * 1000);
  }
  const c = liveCounts(recs);
  log('\n## live counts');
  log(`L1 summary read as a box score in play: ${c.inPlay} of ${c.readings} readings (200 and readable: ${c.read})`);
  log(`L2 five active:true per team: ${c.active5} of ${c.teamReadings} team-readings`);
  log(`L3 replay of Substitution plays equals active: ${c.replayMatch} of ${c.teamReadings} team-readings`);
  log(`L4 per-player points equal the header score: ${c.ptsFresh} of ${c.teamReadings} team-readings`);
  log(`L5 no inconsistent Substitution play: ${c.orderClean} of ${c.read} readable readings`);
  log(`\ncoverage: ${samples} samples requested, ${withLive} with at least one game in play; ${c.readings} summary readings, ${c.teamReadings} team-readings; one runner. NOT covered: any browser outside a GitHub runner, games on other dates, the client's own parse of the summary.`);
  const f = S.write(flag('--out', 'outbox'));
  console.log(`wrote ${f}`);
  process.exit(c.readings > 0 && c.read === c.readings ? 0 : 1);
}

if (argv.includes('--self-test')) selfTest();
else if (flag('--mode') === 'finals') await finalsMain();
else if (flag('--mode') === 'live') await liveMain();
else { console.error('usage: --mode finals | --mode live | --self-test'); process.exit(2); }
