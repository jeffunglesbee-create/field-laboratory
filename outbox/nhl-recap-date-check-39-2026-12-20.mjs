// Read-only, 2026-12-20. The 39 nhl: game_recap rows dated 2026-12-06 onward that are NOT in the 70 measured by nhl-recap-date-check-2026-12-20.mjs
// (38 at that census, plus 2026020576 written at 20:37Z afterwards). Each as id,date,created_at. Method as there: GET api-web.nhle.com landing,
// startTimeUTC to the America/New_York day, compared with briefs.date. No write of any kind.
// Run: node outbox/nhl-recap-date-check-39-2026-12-20.mjs   (needs api-web.nhle.com)
const PACKED = "2026020469,2026-12-06,2026-12-06 02:45:29;2026020470,2026-12-06,2026-12-06 02:45:33;2026020472,2026-12-06,2026-12-06 02:45:37;2026020471,2026-12-06,2026-12-06 02:52:37;2026020476,2026-12-06,2026-12-06 22:38:01;2026020477,2026-12-07,2026-12-07 00:52:57;2026020479,2026-12-07,2026-12-07 02:40:04;2026020478,2026-12-07,2026-12-07 02:50:08;2026020482,2026-12-07,2026-12-07 20:58:03;2026020484,2026-12-08,2026-12-08 02:54:11;2026020487,2026-12-09,2026-12-09 02:39:59;2026020492,2026-12-09,2026-12-09 02:40:12;2026020496,2026-12-10,2026-12-10 02:36:29;2026020515,2026-12-12,2026-12-12 20:33:38;2026020514,2026-12-12,2026-12-12 20:44:43;2026020517,2026-12-12,2026-12-12 23:16:43;2026020516,2026-12-12,2026-12-12 23:24:06;2026020518,2026-12-13,2026-12-13 02:41:23;2026020522,2026-12-13,2026-12-13 02:41:33;2026020520,2026-12-13,2026-12-13 02:44:48;2026020521,2026-12-13,2026-12-13 02:57:20;2026020527,2026-12-13,2026-12-13 20:38:26;2026020528,2026-12-14,2026-12-14 02:00:54;2026020531,2026-12-14,2026-12-14 21:46:43;2026020532,2026-12-15,2026-12-15 02:58:43;2026020551,2026-12-18,2026-12-18 02:53:35;2026020552,2026-12-18,2026-12-18 02:53:45;2026020554,2026-12-18,2026-12-18 02:53:54;2026020555,2026-12-18,2026-12-18 02:54:01;2026020556,2026-12-18,2026-12-18 02:54:12;2026020560,2026-12-18,2026-12-18 21:00:16;2026020561,2026-12-19,2026-12-19 02:46:49;2026020562,2026-12-19,2026-12-19 02:46:55;2026020563,2026-12-19,2026-12-19 02:47:00;2026020567,2026-12-19,2026-12-19 19:42:15;2026020568,2026-12-19,2026-12-19 20:38:56;2026020569,2026-12-19,2026-12-19 23:16:37;2026020577,2026-12-20,2026-12-20 15:52:55;2026020576,2026-12-20,2026-12-20 20:37:53";
const rows = PACKED.split(';').map(s => { const [id, date, created] = s.split(','); return { id, date, created }; });
const etDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const plus1 = d => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const out = []; let i = 0;
async function worker() {
  while (i < rows.length) {
    const r = rows[i++];
    try {
      const res = await fetch(`https://api-web.nhle.com/v1/gamecenter/${r.id}/landing`, { headers: { 'User-Agent': 'field-lab-probe' } });
      if (!res.ok) { out.push({ ...r, err: res.status }); continue; }
      const j = await res.json();
      out.push({ ...r, start: j.startTimeUTC, gameDate: j.gameDate, state: j.gameState, et: j.startTimeUTC ? etDay(j.startTimeUTC) : null });
    } catch (e) { out.push({ ...r, err: String(e.message) }); }
  }
}
await Promise.all([1, 2, 3, 4].map(worker));
const ok = out.filter(r => !r.err && r.et);
const createdDay = r => r.created.slice(0, 10);
const summary = {
  checked: rows.length, answered: ok.length, errors: out.filter(r => r.err).length,
  states: Object.fromEntries([...new Set(ok.map(r => r.state))].map(s => [s, ok.filter(r => r.state === s).length])),
  date_eq_ET_start_day: ok.filter(r => r.date === r.et).length,
  date_eq_ET_start_day_plus_1: ok.filter(r => r.date === plus1(r.et)).length,
  other: ok.filter(r => r.date !== r.et && r.date !== plus1(r.et)).length,
  date_eq_created_utc_day: ok.filter(r => r.date === createdDay(r)).length,
  late_dated_and_created_after_00Z_of_a_later_day: ok.filter(r => r.date === plus1(r.et) && createdDay(r) > r.et).length,
  nhl_gameDate_eq_ET_start_day: ok.filter(r => r.gameDate === r.et).length,
};
console.log(JSON.stringify(summary));
console.log('late-dated rows:', JSON.stringify(ok.filter(r => r.date !== r.et).map(r => [r.id, r.date, r.et, r.created, r.state])));
console.log('errors:', JSON.stringify(out.filter(r => r.err).slice(0, 5)));
