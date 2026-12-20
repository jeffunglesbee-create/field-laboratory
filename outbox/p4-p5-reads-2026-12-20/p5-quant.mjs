// P5 quantified (read-only): for every final NBA game on the dates, the season record in (a) the last prompt written before the game was final,
// (b) the prompt written at the final (the game_recap), against ESPN's record after the final and the record before the game (post minus its result).
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const dates = process.argv[2].split(',');
const gj = async u => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u); return r.json(); };
const stateOf = r => ((r.prompt || '').match(/(In Progress|Final|Scheduled|Halftime|End of \w+)/) || [''])[0];
const seasonRecs = p => [...p.matchAll(/\((\d+-\d+) season/g)].map(m => m[1]);
const cnt = { games: 0, noPrompts: 0, noFinalPrompt: 0, finalIsPost: 0, finalIsPre: 0, finalNeither: 0, lastLiveIsPre: 0, lastLiveIsPost: 0, lastLiveNeither: 0 };
const detail = [];
for (const date of dates) {
  const sb = await gj(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${date.replaceAll('-', '')}`);
  for (const ev of sb.events) {
    const c = ev.competitions[0]; if (c.status.type.state !== 'post') continue; cnt.games++;
    const post = c.competitors.map(t => t.records.find(r => r.type === 'total').summary);
    const pre = c.competitors.map(t => { const [w, l] = t.records.find(r => r.type === 'total').summary.split('-').map(Number); return t.winner ? `${w - 1}-${l}` : `${w}-${l - 1}`; });
    let all = []; for (let off = 0; ; off += 50) { const j = await gj(`${RELAY}/quality/prompt-records?game_id=${ev.id}&full=1&limit=50&offset=${off}`); all = all.concat(j.results || []); if (!j.hasMore) break; }
    all.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    if (!all.length) { cnt.noPrompts++; detail.push(`${ev.id} no prompt records`); continue; }
    detail.push(`${ev.id} types: ${[...new Set(all.map(r => r.brief_type + '/' + stateOf(r)))].join(', ')}`);
    const fin = all.filter(r => stateOf(r) === 'Final').pop();
    const live = all.filter(r => /In Progress|Halftime|End of/.test(stateOf(r))).pop();
    const eq = (a, b) => a.length === 2 && [...a].sort().join() === [...b].sort().join();
    if (!fin) cnt.noFinalPrompt++; else { const r = seasonRecs(fin.prompt); if (eq(r, post)) cnt.finalIsPost++; else if (eq(r, pre)) cnt.finalIsPre++; else cnt.finalNeither++; }
    if (live) { const r = seasonRecs(live.prompt); if (eq(r, pre)) cnt.lastLiveIsPre++; else if (eq(r, post)) cnt.lastLiveIsPost++; else cnt.lastLiveNeither++; }
    detail.push(`${date} ${ev.id} ${c.competitors.map(t => t.team.abbreviation + t.score).join(' ')} | ESPN pre ${pre} post ${post} | last live prompt ${live ? seasonRecs(live.prompt) + ' @' + live.recorded_at.slice(11, 16) : '-'} | final prompt ${fin ? seasonRecs(fin.prompt) + ' @' + fin.recorded_at.slice(11, 16) : '-'}`);
  }
}
console.log(`final NBA games on ${dates.join(',')}: ${cnt.games}; no prompt records: ${cnt.noPrompts}; no final recap prompt: ${cnt.noFinalPrompt}`);
console.log(`final recap prompt carries the POST-game record: ${cnt.finalIsPost}; the PRE-game record: ${cnt.finalIsPre}; neither: ${cnt.finalNeither}`);
console.log(`last in-progress prompt carries the PRE-game record: ${cnt.lastLiveIsPre}; the post-game record: ${cnt.lastLiveIsPost}; neither: ${cnt.lastLiveNeither}`);
for (const d of detail) console.log(' ', d);
