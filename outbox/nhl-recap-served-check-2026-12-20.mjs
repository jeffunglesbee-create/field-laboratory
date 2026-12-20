// Read-only probe, 2026-12-20. Question: where is each of the 70 NHL dead-hours recaps SERVED?
// Input: the ids and stored dates inlined in nhl-recap-date-check-2026-12-20.mjs (same directory; read as text, not run).
// Method: each game's ET day from api-web.nhle.com/v1/gamecenter/<id>/landing (startTimeUTC), then GET /context/date/<day> on the
// relay for every ET day and ET day + 1 involved, and look for the game_recap row of game_id nhl:<id>. No write of any kind.
// Positive control: the same matcher is asked about the STORED day, where every recap must be found.
// Run: node outbox/nhl-recap-served-check-2026-12-20.mjs   (needs api-web.nhle.com and the relay)
import fs from 'node:fs';
const src = fs.readFileSync(new URL('./nhl-recap-date-check-2026-12-20.mjs', import.meta.url), 'utf8');
const packed = JSON.parse(src.match(/const PACKED = (".*?");/)[1]);
const rows = packed.split(';').map(s => { const [id, date, created] = s.split(','); return { id, date, created }; });
const etDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const plus1 = d => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
// 1. each game's ET day from the NHL API
const games = []; let i = 0;
await Promise.all([1,2,3,4].map(async () => { while (i < rows.length) { const r = rows[i++];
  const j = await (await fetch(`https://api-web.nhle.com/v1/gamecenter/${r.id}/landing`)).json();
  games.push({ ...r, et: etDay(j.startTimeUTC) }); } }));
// 2. the feed for every ET day and ET day + 1 involved
const days = [...new Set(games.flatMap(g => [g.et, plus1(g.et)]))].sort();
const feed = {};
for (const d of days) {
  const res = await fetch(`https://field-relay-nba.jeffunglesbee.workers.dev/context/date/${d}`);
  const j = await res.json().catch(() => null);
  feed[d] = { http: res.status, n: Array.isArray(j?.briefs) ? j.briefs.length : null, briefs: Array.isArray(j?.briefs) ? j.briefs : [] };
}
const has = (d, id) => feed[d].briefs.some(b => b.game_id === 'nhl:' + id && b.brief_type === 'game_recap');
const out = games.map(g => ({ id: g.id, et: g.et, stored: g.date, onEtDay: has(g.et, g.id), onEtPlus1: has(plus1(g.et), g.id), onStoredDay: has(g.date, g.id) }));
const sum = k => out.filter(o => o[k]).length;
console.log(JSON.stringify({
  games: out.length, feed_days_read: days.length,
  feed_http_non200: days.filter(d => feed[d].http !== 200),
  feed_rows_min_max: [Math.min(...days.map(d => feed[d].n)), Math.max(...days.map(d => feed[d].n))],
  recap_served_on_ET_day: sum('onEtDay'), recap_served_on_ET_day_plus_1: sum('onEtPlus1'), recap_served_on_stored_day: sum('onStoredDay'),
  neither: out.filter(o => !o.onEtDay && !o.onEtPlus1).length,
  both: out.filter(o => o.onEtDay && o.onEtPlus1).length,
}));
console.log('not on ET+1 feed:', JSON.stringify(out.filter(o => !o.onEtPlus1).slice(0, 6)));
