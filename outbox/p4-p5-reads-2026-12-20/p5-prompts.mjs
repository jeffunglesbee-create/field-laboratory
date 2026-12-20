// P5 (the prompt half, read-only): the record the PROMPT actually carried, per cycle, for each final NBA game, from
// GET /quality/prompt-records?game_id=<id>&full=1, against ESPN's scoreboard record after the final.
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const ids = process.argv[2].split(','); const date = process.argv[3];
const gj = async u => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u); return r.json(); };
const sb = await gj(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${date}`);
for (const id of ids) {
  const ev = sb.events.find(e => e.id === id); const c = ev.competitions[0];
  const post = c.competitors.map(t => `${t.team.abbreviation} ${t.score}${t.winner ? 'W' : ''} total ${t.records.find(r => r.type === 'total').summary} (${t.homeAway})`).join(' | ');
  console.log(`\n== ${id} ${c.status.type.state} ESPN after: ${post}`);
  let all = []; for (let off = 0; ; off += 50) { const j = await gj(`${RELAY}/quality/prompt-records?game_id=${id}&full=1&limit=50&offset=${off}`); all = all.concat(j.results || []); if (!j.hasMore) break; }
  all.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  console.log(`   prompt records: ${all.length} (route total read whole: ${all.length > 0})`);
  for (const r of all) {
    const p = r.prompt || '';
    const m = [...p.matchAll(/[A-Za-z .'&-]+ \((\d+-\d+) season(?:, (\d+-\d+) (?:home|road))?\)\s*(\d+)?/g)].map(x => x[0].trim().slice(-48));
    const st = (p.match(/(In Progress|Final|Scheduled|Halftime|End of \w+)/) || [''])[0];
    console.log(`   ${r.recorded_at} ${r.brief_type} | ${st} | ${m.join(' || ') || '(no season-record text found)'}`);
  }
}
