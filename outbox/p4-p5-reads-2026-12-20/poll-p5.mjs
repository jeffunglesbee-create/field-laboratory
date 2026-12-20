// P5 transition capture (read-only GETs): ESPN scoreboard records and the relay's /context/game records for one game across its final.
const EVENT = process.argv[2], DATE = process.argv[3], LEAGUE = process.argv[4] || 'hockey/nhl', MAXMIN = +(process.argv[5] || 40);
const ESPN = `https://site.api.espn.com/apis/site/v2/sports/${LEAGUE}/scoreboard?dates=${DATE}`;
const CTX = `https://field-relay-nba.jeffunglesbee.workers.dev/context/game/${EVENT}`;
const t0 = Date.now(); let postSince = null, rows = 0;
function recs(c){ return (c.records||[]).map(r=>`${r.name}:${r.summary}`).join(','); }
function findRecords(o, path='', out=[]){ if(o&&typeof o==='object'){ for(const [k,v] of Object.entries(o)){ const p=path+'/'+k; if(/record/i.test(k)) out.push(p+'='+JSON.stringify(v).slice(0,160)); else findRecords(v,p,out);} } return out; }
while ((Date.now()-t0) < MAXMIN*60000) {
  const ts = new Date().toISOString();
  let line = { ts };
  try {
    const j = await (await fetch(ESPN)).json();
    const e = (j.events||[]).find(x=>x.id===EVENT);
    if (e) { const c=e.competitions[0]; line.state=c.status.type.state; line.detail=c.status.type.shortDetail; line.teams=c.competitors.map(x=>`${x.team.abbreviation} ${x.score} [${recs(x)}]`).join(' | '); }
    else line.espn='event not on scoreboard';
  } catch(err){ line.espnErr=String(err).slice(0,80); }
  try { const r = await fetch(CTX); const t = await r.text(); line.ctxStatus=r.status; try { line.ctxRecords = findRecords(JSON.parse(t)).slice(0,6); } catch { line.ctxRecords='not json'; } } catch(err){ line.ctxErr=String(err).slice(0,80); }
  console.log(JSON.stringify(line)); rows++;
  if (line.state==='post' && !postSince) postSince=Date.now();
  if (postSince && Date.now()-postSince > 12*60000) break;
  await new Promise(r=>setTimeout(r,20000));
}
console.log(`DONE rows=${rows} minutes=${((Date.now()-t0)/60000).toFixed(1)}`);
