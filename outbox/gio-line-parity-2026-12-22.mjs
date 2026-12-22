import { writeFileSync } from 'node:fs';
const { buildGameLineParts } = await import('/home/user/field-relay-nba/src/game-line.js');
const R='https://field-relay-nba.jeffunglesbee.workers.dev';
const E='https://site.api.espn.com/apis/site/v2/sports';
const cases=[
 ['nba','basketball/nba','NBA','2026-12-21'],['nba','basketball/nba','NBA','2026-12-22'],
 ['nhl','hockey/nhl','NHL','2026-12-21'],['nfl','football/nfl','NFL','2026-12-20'],
 ['mlb','baseball/mlb','MLB','2026-09-20'],['epl','soccer/eng.1','EPL','2026-12-20'],['cfb','football/college-football','CFB','2026-12-19'],
];
const get=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(45000)});const t=await r.text();try{return{s:r.status,j:JSON.parse(t)}}catch{return{s:r.status,j:null}}};
const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
const rows=[];
for(const [sport,path,league,date] of cases){
  const sb=await get(`${E}/${path}/scoreboard?dates=${date.replaceAll('-','')}`);
  const slate=await get(`${R}/v2/games?sport=${sport}&date=${date}`);
  const games=slate.j?.games||[];
  if(!games.length){rows.push({sport,date,note:`slate ${slate.s}, 0 games`});continue}
  let n=0;
  for(const g of games){
    if(n>=3)break;
    const ev=(sb.j?.events||[]).find(e=>{const c=e.competitions?.[0]?.competitors||[];const ab=c.map(x=>norm(x.team?.abbreviation));const nm=c.map(x=>norm(x.team?.displayName));return (ab.includes(norm(g.away?.abbr))&&ab.includes(norm(g.home?.abbr)))||(nm.includes(norm(g.away?.name))&&nm.includes(norm(g.home?.name)))});
    if(!ev)continue;
    const id=g.espnEventId||g.nhleGameId||g.id;
    const gio=await get(`${R}/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(id)}`);
    if(!gio.j||gio.j.schema!=='field.gio.v1'){rows.push({sport,date,id,note:`gio ${gio.s} ${JSON.stringify(gio.j).slice(0,80)}`});n++;continue}
    n++;
    const parts=buildGameLineParts(ev,league); const comp=ev.competitions[0]; const G=gio.j;
    const side=h=>comp.competitors.find(t=>t.homeAway===h);
    const cmp=(a,b)=>a==null||a===''? (b==null||b===''?'neither':'gio only') : (b==null||b===''?'line only':(norm(a)===norm(b)?'same':'differ'));
    const ls=t=>(t.linescores||[]).map(x=>String(x.displayValue??x.value)).join(',');
    const odds=comp.odds?.[0]||null;
    const lineLeaders=(parts?.leaders?.groups||[]).flatMap(x=>x.items.map(i=>({abbr:x.abbr,p:i.player,v:i.value})));
    const found=lineLeaders.filter(l=>(G.leaders||[]).some(x=>norm(x.player)===norm(l.p)&&norm(x.displayValue)===norm(l.v))).length;
    rows.push({sport,date,id:String(id),state:comp.status.type.state,
      stateWord:`${comp.status.type.state}/${G.state}`,
      name:cmp(side('away').team.shortDisplayName,G.competitors.away.name),
      score:comp.status.type.state==='pre'?'n/a':cmp(side('away').score,G.competitors.away.score),
      byPeriod:comp.status.type.state==='pre'?'n/a':cmp(ls(side('away')),(G.competitors.away.linescores||[]).join(',')),
      venue:cmp(comp.venue?.fullName,G.venue?.name),
      indoor:`${comp.venue?.indoor??null}/${G.venue?.indoor??null}`,
      broadcast:cmp(comp.broadcasts?.[0]?.names?.[0],G.broadcast?.streams?.[0]?.label),
      odds:cmp(odds?`${odds.details||''} ${odds.overUnder??''}`.trim():'',G.market?`${G.market.details||''} ${G.market.overUnder??''}`.trim():''),
      leaders:`${found} of ${lineLeaders.length} (gio ${G.leaders?.length??0})`,
    });
  }
  if(!n)rows.push({sport,date,note:`slate ${games.length} games, none matched scoreboard (${(sb.j?.events||[]).length} events)`});
}
writeFileSync('parity.json',JSON.stringify(rows,null,1));
const keys=['sport','state','stateWord','name','score','byPeriod','venue','indoor','broadcast','odds','leaders'];
for(const r of rows) console.log(r.note? `${r.sport} ${r.date} ${r.id||''} NOTE: ${r.note}` : keys.map(k=>`${k}=${r[k]}`).join(' '));
