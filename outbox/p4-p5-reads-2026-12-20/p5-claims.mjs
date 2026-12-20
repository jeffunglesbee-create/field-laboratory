// P5, the stored-brief half (read-only): for each final NBA/NHL game, find the record claims a brief makes
// ("improved to 12-15", "fell to 14-13", "record of 6-6", "N-M road record") and compare each with ESPN's scoreboard record
// for that team AFTER the final, and with the pre-final record (post minus this game's result). A claim equal to the post-final
// record means the prompt context held the post-final record; equal to the pre-final record means it held the pre-game record;
// equal to neither (and off by the result) is a double count or an invention.
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const dates = process.argv[2].split(',');
const league = { nba: 'basketball/nba', nhl: 'hockey/nhl' };
const gj = async u => { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u); return r.json(); };
const rec = c => Object.fromEntries((c.records || []).map(r => [r.name, r.summary]));
const parse = s => s.split('-').map(Number);
const out = []; let games = 0, withBrief = 0, withClaim = 0;
for (const date of dates) for (const sp of ['nba', 'nhl']) {
  const sb = await gj(`https://site.api.espn.com/apis/site/v2/sports/${league[sp]}/scoreboard?dates=${date.replaceAll('-', '')}`);
  const slate = await gj(`${RELAY}/v2/games?sport=${sp}&date=${date}`);
  for (const g of (slate.games || []).filter(x => x.state === 'final')) {
    games++;
    const gio = await gj(`${RELAY}/v2/gio?sport=${sp}&date=${date}&event=${encodeURIComponent(g.id)}`);
    const text = gio.context?.brief; if (!text) continue; withBrief++;
    const claims = [...text.matchAll(/\b(improved|improves|improving|fell|falls|falling|moved|moves|dropped|drops|advanced)\s+to\s+(\d{1,2}-\d{1,2}(?:-\d{1,2})?)\b/gi)].map(m => ({ verb: m[1], rec: m[2], ctx: text.slice(Math.max(0, m.index - 70), m.index + 60).replace(/\s+/g, ' ') }));
    if (!claims.length) continue; withClaim++;   // the claim search comes FIRST: a game ESPN's abbreviations fail to match is still searched
    const ev = (sb.events || []).find(e => e.competitions[0].competitors.some(c => c.team.abbreviation === g.home.abbr) && e.competitions[0].competitors.some(c => c.team.abbreviation === g.away.abbr));
    if (!ev) { out.push({ date, sp, game: g.away.abbr + '@' + g.home.abbr, note: 'a claim, but the game is not on ESPN\'s scoreboard under these abbreviations', claims }); continue; }
    const comp = ev.competitions[0];
    const teams = comp.competitors.map(c => ({ abbr: c.team.abbreviation, name: c.team.displayName, win: c.winner === true, score: +c.score, rec: rec(c) }));
    out.push({ date, sp, game: g.away.abbr + '@' + g.home.abbr, state: comp.status.type.state, teams: teams.map(t => `${t.abbr} ${t.score}${t.win ? ' W' : ''} [${Object.entries(t.rec).map(([k, v]) => k + ':' + v).join(',')}]`), claims });
  }
}
console.log(`final games read: ${games}; with a brief: ${withBrief}; with a record claim ("improved to"/"fell to"...): ${withClaim}`);
for (const o of out) { console.log('\n' + o.date, o.sp, o.game, o.state || '', o.note || ''); if (o.teams) console.log('  ESPN post-final:', o.teams.join(' | ')); for (const c of o.claims || []) console.log('  CLAIM', c.verb, 'to', c.rec, '|', c.ctx); }
