const E='https://site.api.espn.com/apis/site/v2/sports';
for(const [path,date] of [['basketball/nba','20261221'],['basketball/wnba','20260915'],['hockey/nhl','20261221'],['football/nfl','20261220'],['football/college-football','20261219'],['soccer/eng.1','20261220'],['soccer/usa.1','20260919'],['baseball/mlb','20260920']]){
  const sb=await (await fetch(`${E}/${path}/scoreboard?dates=${date}`)).json();
  const evs=(sb.events||[]).slice(0,6); let cut=new Map(), n=0, per=new Set();
  for(const ev of evs){
    const s=await (await fetch(`${E}/${path}/summary?event=${ev.id}`)).json();
    const flat=[]; (s.leaders||[]).forEach(g=>{let k=0;(g.leaders||[]).forEach(c=>{if(c.leaders?.[0]){flat.push({ab:g.team?.abbreviation,cat:c.name});k++}});per.add(k)});
    n++; for(const d of flat.slice(6)) cut.set(d.cat,(cut.get(d.cat)||0)+1);
  }
  console.log(path.padEnd(27),'games',n,'| categories per team',JSON.stringify([...per].sort()),'| dropped by the cap of 6:',JSON.stringify(Object.fromEntries(cut)));
}
