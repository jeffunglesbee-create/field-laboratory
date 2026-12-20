// Read-only probe, 2026-12-20. Question: is the stored `briefs.date` of an NHL dead-hours recap the game's ET day?
// Input: the 70 NHL `game_recap` rows with source 'cron' created 2026-12-06 to 2026-12-20 between 03:00Z and 09:59Z on field-archive,
// each as "NHLE id,briefs.date,created_at" (brief game_id is nhl:<NHLE id>). Method: GET api-web.nhle.com/v1/gamecenter/<id>/landing,
// take startTimeUTC, convert to the America/New_York day, compare with briefs.date. No write of any kind.
// Run: node outbox/nhl-recap-date-check-2026-12-20.mjs   (needs api-web.nhle.com)
const PACKED = "2026020473,2026-12-06,2026-12-06 03:35;2026020474,2026-12-06,2026-12-06 07:43;2026020475,2026-12-06,2026-12-06 07:43;2026020481,2026-12-07,2026-12-07 03:50;2026020480,2026-12-07,2026-12-07 03:50;2026020483,2026-12-08,2026-12-08 03:29;2026020485,2026-12-08,2026-12-08 05:01;2026020486,2026-12-09,2026-12-09 03:03;2026020488,2026-12-09,2026-12-09 03:03;2026020490,2026-12-09,2026-12-09 03:03;2026020489,2026-12-09,2026-12-09 03:03;2026020493,2026-12-09,2026-12-09 03:45;2026020494,2026-12-09,2026-12-09 03:45;2026020491,2026-12-09,2026-12-09 04:10;2026020495,2026-12-09,2026-12-09 06:06;2026020497,2026-12-10,2026-12-10 03:43;2026020498,2026-12-10,2026-12-10 05:44;2026020499,2026-12-11,2026-12-11 04:33;2026020504,2026-12-11,2026-12-11 04:33;2026020502,2026-12-11,2026-12-11 04:33;2026020501,2026-12-11,2026-12-11 04:33;2026020505,2026-12-11,2026-12-11 04:33;2026020500,2026-12-11,2026-12-11 04:33;2026020506,2026-12-11,2026-12-11 04:33;2026020503,2026-12-11,2026-12-11 04:33;2026020508,2026-12-11,2026-12-11 04:33;2026020507,2026-12-11,2026-12-11 05:11;2026020509,2026-12-11,2026-12-11 07:08;2026020510,2026-12-12,2026-12-12 03:27;2026020511,2026-12-12,2026-12-12 03:28;2026020512,2026-12-12,2026-12-12 03:28;2026020513,2026-12-12,2026-12-12 07:02;2026020519,2026-12-13,2026-12-13 03:09;2026020523,2026-12-13,2026-12-13 03:50;2026020524,2026-12-13,2026-12-13 05:38;2026020525,2026-12-13,2026-12-13 05:38;2026020526,2026-12-13,2026-12-13 05:38;2026020529,2026-12-14,2026-12-14 03:09;2026020530,2026-12-14,2026-12-14 04:58;2026020533,2026-12-15,2026-12-15 03:13;2026020534,2026-12-15,2026-12-15 04:59;2026020535,2026-12-15,2026-12-15 08:48;2026020536,2026-12-16,2026-12-16 05:06;2026020537,2026-12-16,2026-12-16 05:07;2026020544,2026-12-16,2026-12-16 05:07;2026020539,2026-12-16,2026-12-16 05:07;2026020541,2026-12-16,2026-12-16 05:07;2026020540,2026-12-16,2026-12-16 05:07;2026020538,2026-12-16,2026-12-16 05:07;2026020542,2026-12-16,2026-12-16 05:07;2026020543,2026-12-16,2026-12-16 05:07;2026020545,2026-12-16,2026-12-16 05:08;2026020546,2026-12-16,2026-12-16 05:31;2026020547,2026-12-17,2026-12-17 03:17;2026020548,2026-12-17,2026-12-17 05:21;2026020549,2026-12-17,2026-12-17 05:21;2026020550,2026-12-17,2026-12-17 06:00;2026020553,2026-12-18,2026-12-18 03:06;2026020557,2026-12-18,2026-12-18 03:50;2026020558,2026-12-18,2026-12-18 04:48;2026020559,2026-12-19,2026-12-19 03:19;2026020564,2026-12-19,2026-12-19 03:46;2026020565,2026-12-19,2026-12-19 05:04;2026020566,2026-12-19,2026-12-19 06:33;2026020570,2026-12-20,2026-12-20 05:11;2026020571,2026-12-20,2026-12-20 05:11;2026020572,2026-12-20,2026-12-20 05:11;2026020573,2026-12-20,2026-12-20 05:11;2026020574,2026-12-20,2026-12-20 05:11;2026020575,2026-12-20,2026-12-20 05:48";
const rows = PACKED.split(';').map(s => { const [id, date, created] = s.split(','); return { id, date, created }; });
const etDay = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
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
const eq = ok.filter(r => r.date === r.et).length;
const plus1 = ok.filter(r => { const d = new Date(r.et + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return r.date === d.toISOString().slice(0, 10); }).length;
const gd = ok.filter(r => r.gameDate && r.date === r.gameDate).length;
console.log(JSON.stringify({ checked: rows.length, answered: ok.length, errors: out.filter(r => r.err).length, brief_date_eq_ET_start_day: eq, brief_date_eq_ET_start_day_plus_1: plus1, other: ok.length - eq - plus1, brief_date_eq_nhle_gameDate: gd, states: [...new Set(ok.map(r => r.state))] }));
console.log('sample mismatches:', JSON.stringify(ok.filter(r => r.date !== r.et).slice(0, 4)));
console.log('errors:', JSON.stringify(out.filter(r => r.err).slice(0, 3)));
