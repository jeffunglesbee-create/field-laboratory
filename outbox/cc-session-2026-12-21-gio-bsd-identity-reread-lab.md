# Session 2026-12-21: re-read of the relay's `identity.bsd: lookup_failed` (lab, read-only)

**Why.** `outbox/cc-session-2026-12-16-gio-phase4b-bsd-keys.md`, item 6, records that the relay answered `identity.bsd: lookup_failed` on 3 of the first 13 reads of the BSD-covered games of the 2026-12-16 sweep and `archive_stored` on every later read, "no cause ... did not look for one". It was listed as open and had not been re-read. The route sets `lookup_failed` when its archive read of the game throws (`contextOk` false in the relay's `src/gio-v1.js`), so it is the relay's label for a failed archive read, not a verdict on the game.

**What was run.** One read-only script (below), 2026-12-21 after 21:21Z, from the sandbox against the deployed relay: `GET /v2/games?sport=<key>&date=<date>` for the 14 BSD-covered keys (`epl mls ucl europa conference uclqual europaqual conferencequal eflchamp eflcup laliga seriea bundesliga ligue1`) on 2026-12-21 and 2026-12-20, then `GET /v2/gio` 5 times, 1 s apart, for each of the first 14 final games listed. It writes nothing and the output is below as it printed.

```
slates listed 28, failed 0, games found 19; by state: {"live":2,"final":17}
games read 14 of 17 final games listed (cap 14); reads 70 (5 each); non-200 0
identity.bsd tally: {"archive_stored":70}
2026-12-20 epl 401878739 archive_stored x5
2026-12-20 epl 401879198 archive_stored x5
2026-12-20 epl 401878738 archive_stored x5
2026-12-20 epl 401879204 archive_stored x5
2026-12-20 laliga 401882759 / 401882764 / 401882766 / 401882761 / 401882763: archive_stored x5 each
2026-12-20 seriea 401874836 / 401874785 / 401875118 / 401875045 / 401874777: archive_stored x5 each
```

**Result.** 70 of 70 reads answered `archive_stored`; 0 `lookup_failed`; 0 non-200.

**Coverage (Rule 91).** 14 of the 17 final games listed (a cap of 14 was set, the other 3 were not read); all 14 are 2026-12-20 games of three keys (`epl`, `laliga`, `seriea`), so 3 of the 14 keys were read at all. The 2026-12-21 slates held 2 live games and no final in the 14 read. The three games that failed on 2026-12-16 were `epl`, `mls` and `ucl` games; `mls` and `ucl` had no game in these slates, and the 12-16 games were not re-read.

**What this does not say.** It does not say the cause is fixed or found: a transient archive-read failure that did not recur in 70 reads of 14 games is consistent with the 12-16 reading (a handful of failures at the start, none later) and does not distinguish a cold edge from a transient D1 error. Nothing in the relay was changed. The reading is: not reproduced here.

**Script** (scratch copy, `probe-bsd-identity.mjs`; usage `node probe-bsd-identity.mjs 2026-12-21,2026-12-20 5 14`):

```js
// read-only: for the BSD-covered keys, list games on the given dates, read /v2/gio N times each, tally identity.bsd per read
const R='https://field-relay-nba.jeffunglesbee.workers.dev'
const KEYS=['epl','mls','ucl','europa','conference','uclqual','europaqual','conferencequal','eflchamp','eflcup','laliga','seriea','bundesliga','ligue1']
const dates=process.argv[2].split(','), N=+process.argv[3]||5, MAXG=+process.argv[4]||14
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const get=async u=>{ try{ const r=await fetch(R+u,{signal:AbortSignal.timeout(30000)}); return {s:r.status,j:await r.json().catch(()=>null)} }catch(e){ return {s:0,err:String(e.message||e)} } }
const games=[]; let listFail=0, listed=0
for(const d of dates) for(const k of KEYS){ const r=await get(`/v2/games?sport=${k}&date=${d}`); listed++; if(r.s!==200){listFail++;continue}
  const arr=r.j?.games||[]; for(const g of arr) games.push({k,d,id:g.id,espn:g.espnEventId,state:g.state}); await sleep(250) }
console.log(`slates listed ${listed}, failed ${listFail}, games found ${games.length}; by state:`, JSON.stringify(games.reduce((a,g)=>(a[g.state]=(a[g.state]||0)+1,a),{})))
const pick=games.filter(g=>g.state==='final').slice(0,MAXG)
const tally={}, perGame=[]; let reads=0, fails=0
for(const g of pick){ const seq=[]
  for(let i=0;i<N;i++){ const ev=encodeURIComponent(g.espn||g.id); const r=await get(`/v2/gio?sport=${g.k}&date=${g.d}&event=${ev}`); reads++
    if(r.s!==200){ fails++; seq.push('HTTP'+r.s); continue }
    const v=r.j?.identity?.bsd ?? 'absent'; seq.push(v); tally[v]=(tally[v]||0)+1; await sleep(1000) }
  perGame.push({...g,seq}) }
console.log(`games read ${pick.length} of ${games.filter(g=>g.state==='final').length} final games listed (cap ${MAXG}); reads ${reads} (${N} each); non-200 ${fails}`)
console.log('identity.bsd tally:',JSON.stringify(tally))
for(const p of perGame) console.log(p.d,p.k,p.espn||p.id,p.seq.join(' '))
```
