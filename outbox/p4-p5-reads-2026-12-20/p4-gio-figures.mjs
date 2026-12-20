#!/usr/bin/env node
// P4 (CC-CMD-2026-08-23-finality-dimension): "the GIO already holds the figures the briefs cite, with their windows."
// Read-only. For each final NBA/NHL game on the given dates: GET /v2/gio, take the brief the GIO itself serves
// (context.brief), pull the figures out of the prose, and ask for each: is it in the GIO as a value, is it
// ARITHMETIC over GIO values (a margin or a total of the final score), or is it absent? Every absent figure is
// printed with its sentence so a reader judges it. Prints N beside every share (Rule 91).
// usage: NODE_USE_ENV_PROXY=1 node p4-gio-figures.mjs 2026-12-18,2026-12-19 [--json out.json]
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const dates = (process.argv[2] || '').split(',').filter(Boolean);
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const SPORTS = ['nba', 'nhl'];

// Figures: score pairs (119-108), decimals (111.1), numbers with 2+ digits and an optional unit, ordinals/quarters excluded.
export function figuresOf(text) {
  const out = []; const seen = new Set();
  const add = (kind, raw, a, b) => { const k = kind + raw; if (!seen.has(k)) { seen.add(k); out.push({ kind, raw, a, b }); } };
  let t = text.replace(/\b\d{1,2}:\d{2}\b/g, ' ');
  for (const m of t.matchAll(/\b(\d{1,3})\s?[-–]\s?(\d{1,3})\b/g)) add('pair', m[0], +m[1], +m[2]);
  t = t.replace(/\b\d{1,3}\s?[-–]\s?\d{1,3}\b/g, ' ');
  for (const m of t.matchAll(/(?<![\d])(\d*\.\d+)\b/g)) add('decimal', m[1], +m[1]);
  t = t.replace(/(?<![\d])\d*\.\d+\b/g, ' ');
  for (const m of t.matchAll(/\b\d{2,}\b/g)) add('int', m[0], +m[0]);
  for (const m of t.matchAll(/\b([2-9]|1[01])[- ]?(point|goal|game|run|assist|rebound|win|loss|straight|minute|shot|save|period)s?\b/gi)) add('small', m[0], +m[1]);
  return out;
}
export function numbersIn(obj, acc = []) {
  if (typeof obj === 'number') acc.push(obj);
  else if (typeof obj === 'string') { for (const m of obj.matchAll(/\d+(?:\.\d+)?/g)) acc.push(+m[0]); }
  else if (obj && typeof obj === 'object') for (const v of Object.values(obj)) numbersIn(v, acc);
  return acc;
}
export function classify(fig, gio) {
  // Evidence = the structural fields only: scores, linescores, records, leaders, market, series, injury counts.
  // Never the brief (the thing judged), and never ids, dates, venue or provenance (digits that match by accident).
  const ev = { competitors: gio.competitors, leaders: gio.leaders, market: gio.market, seasonSeriesSummary: gio.context?.seasonSeriesSummary, injuriesCount: gio.context?.injuriesCount, suspensionsCount: gio.context?.suspensionsCount };
  const nums = new Set(numbersIn(ev));
  const home = gio.competitors?.home, away = gio.competitors?.away;
  const sc = [home?.score, away?.score].map(Number);
  const scOk = sc.every(Number.isFinite);
  const derived = new Set(); if (scOk) { derived.add(Math.abs(sc[0] - sc[1])); derived.add(sc[0] + sc[1]); }
  const pairKeys = new Set(); const addPair = (x, y) => { if (Number.isFinite(+x) && Number.isFinite(+y)) { pairKeys.add(x + '-' + y); pairKeys.add(y + '-' + x); } };
  if (scOk) addPair(sc[0], sc[1]);
  const lh = home?.linescores, la = away?.linescores;
  if (Array.isArray(lh) && Array.isArray(la)) for (let i = 0; i < Math.min(lh.length, la.length); i++) addPair(lh[i]?.value ?? lh[i], la[i]?.value ?? la[i]);
  const recText = JSON.stringify({ r: [home?.record, away?.record, home?.records, away?.records], s: gio.context?.seasonSeriesSummary });
  if (fig.kind === 'pair') {
    if (pairKeys.has(fig.a + '-' + fig.b)) return 'in-GIO';
    if (recText.includes(fig.a + '-' + fig.b)) return 'in-GIO';
    if (fig.a <= 9 && fig.b <= 9) return 'not-judged';   // a small pair can match anything (1-0, 2-1): never counted as found
    return 'absent';
  }
  if (fig.kind === 'small') return derived.has(fig.a) ? 'arithmetic' : 'not-judged';   // a one-digit count matches by accident
  if (nums.has(fig.a)) return 'in-GIO';
  if (derived.has(fig.a)) return 'arithmetic';
  return 'absent';
}
async function getJson(u) { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u); return r.json(); }
const sentenceOf = (text, raw) => (text.split(/(?<=[.!?])\s+/).find(s => s.includes(raw)) || '').slice(0, 220);

// Controls (Rule 90): a lookup that cannot fail proves nothing.
export function selfTest() {
  const gio = { competitors: { home: { score: 108 }, away: { score: 119 } }, context: { brief: 'x' }, leaders: [{ v: 31 }] };
  const f = figuresOf('Portland won 119-108 with an 11-point margin, 31 points from one player and a 47-3 run.');
  const got = Object.fromEntries(f.map(x => [x.raw, classify(x, gio)]));
  const ok = got['119-108'] === 'in-GIO' && got['31'] === 'in-GIO' && got['47-3'] === 'absent' && got['11-point'] === 'arithmetic' && classify({ kind: 'pair', raw: '1-0', a: 1, b: 0 }, { competitors: { home: { score: 10 }, away: { score: 0 } }, context: {} }) === 'not-judged';
  const empty = f.map(x => classify(x, { competitors: {}, context: {} })).every(c => c === 'absent' || c === 'not-judged');
  const idOnly = classify({ kind: 'int', raw: '23', a: 23 }, { id: 'espn:401910145', archiveId: 'NBA_2026-12-19_e401910145', start: '2026-12-19T23:00Z', competitors: {}, context: {} }) === 'absent'
    && classify({ kind: 'int', raw: '19', a: 19 }, { id: 'espn:401910145', archiveId: 'NBA_2026-12-19_e401910145', start: '2026-12-19T23:00Z', competitors: {}, context: {} }) === 'absent';
  const briefNotEvidence = classify({ kind: 'int', raw: '47', a: 47 }, { competitors: {}, context: { brief: 'a 47 point night' } }) === 'absent';
  return { ok: ok && empty && idOnly && briefNotEvidence, got, emptyAllAbsent: empty, idDigitsNotEvidence: idOnly, briefNotEvidence };
}

if (process.argv[1] && process.argv[1].endsWith('p4-gio-figures.mjs')) {
  const st = selfTest();
  console.log('self-test:', st.ok ? 'ok' : 'FAILED', JSON.stringify(st.got), 'empty-GIO nothing found:', st.emptyAllAbsent, '| digits of an id or a date are not evidence:', st.idDigitsNotEvidence, '| the brief is not its own evidence:', st.briefNotEvidence);
  if (!st.ok) process.exit(1);
  const games = [];
  for (const date of dates) for (const sp of SPORTS) {
    const j = await getJson(`${RELAY}/v2/games?sport=${sp}&date=${date}`);
    for (const g of j.games || []) games.push({ date, sport: sp, id: g.id, state: g.state, label: `${g.away.abbr} @ ${g.home.abbr}` });
  }
  const finals = games.filter(g => g.state === 'final');
  console.log(`slate read: ${games.length} games on ${dates.join(',')} (${SPORTS.join(',')}); ${finals.length} final`);
  const rows = []; let gioFail = 0, noBrief = 0;
  for (const g of finals) {
    let gio; try { gio = await getJson(`${RELAY}/v2/gio?sport=${g.sport}&date=${g.date}&event=${encodeURIComponent(g.id)}`); } catch (e) { gioFail++; console.log('GIO FAIL', g.id, String(e).slice(0, 80)); continue; }
    const text = gio.context?.brief; if (!text) { noBrief++; rows.push({ ...g, briefType: null, figures: [] }); continue; }
    const figs = figuresOf(text).map(f => ({ ...f, verdict: classify(f, gio), sentence: sentenceOf(text, f.raw) }));
    rows.push({ ...g, briefType: gio.context.briefType, words: text.split(/\s+/).length, figures: figs });
  }
  const withBrief = rows.filter(r => r.briefType);
  const all = withBrief.flatMap(r => r.figures);
  const by = k => all.filter(f => f.verdict === k).length; // verdicts: in-GIO, arithmetic, not-judged, absent
  console.log(`\ngames: ${finals.length} final; GIO answered ${finals.length - gioFail}; ${gioFail} failed; ${withBrief.length} carry a brief; ${noBrief} carry none`);
  console.log(`figures cited in those ${withBrief.length} briefs: ${all.length} | in the GIO as a value ${by('in-GIO')} | arithmetic over the final score ${by('arithmetic')} | not judged (a one-digit count or small pair matches by accident) ${by('not-judged')} | absent ${by('absent')}`);
  const kinds = {}; for (const f of all) { kinds[f.kind] = kinds[f.kind] || { n: 0, 'in-GIO': 0, arithmetic: 0, 'not-judged': 0, absent: 0 }; kinds[f.kind].n++; kinds[f.kind][f.verdict]++; }
  console.log('by kind:', JSON.stringify(kinds));
  const bt = {}; for (const r of withBrief) bt[r.briefType] = (bt[r.briefType] || 0) + 1; console.log('brief types:', JSON.stringify(bt));
  console.log('\nABSENT figures (each with its sentence, for a hand reading):');
  for (const r of withBrief) for (const f of r.figures.filter(f => f.verdict === 'absent')) console.log(` ${r.sport} ${r.label} ${r.id} | ${f.kind} ${f.raw} | ${f.sentence}`);
  console.log('\nNOT SHOWN: whether a window label ("this season", "in the game") sits beside each figure; that needs the hand reading above.');
  if (jsonOut) (await import('node:fs')).writeFileSync(jsonOut, JSON.stringify({ dates, finals: finals.length, rows }, null, 1));
}
