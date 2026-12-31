import json, urllib.request, urllib.parse, concurrent.futures as cf, collections, sys
R='https://field-relay-nba.jeffunglesbee.workers.dev'
def get(u):
    with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'field-probe'}),timeout=60) as r: return json.load(r)
keys=[]; cur=None
while True:
    d=get(f'{R}/bsd/r2/list?prefix=bsd/&limit=1000'+(f'&cursor={urllib.parse.quote(cur)}' if cur else ''))
    keys+= [k['key'] for k in d.get('keys',[])]
    cur=d.get('cursor') if d.get('truncated') else None
    if not cur: break
m=collections.defaultdict(set)
for k in keys:
    p=k.split('/')
    if len(p)==4: m[(p[1],p[2])].add(p[3])
full=sorted(x for x,f in m.items() if {'stats.json','lineups.json','incidents.json'}<=f)
by=collections.Counter(c for c,_ in m); byf=collections.Counter(c for c,_ in full)
print('objects',len(keys),'matches',len(m),'with all three files',len(full))
print('per competition (all three / any):',' '.join(f'{c}:{byf[c]}/{by[c]}' for c in sorted(by)))
print('files stored per kind:',dict(sorted(collections.Counter(f for fs in m.values() for f in fs).items())))
n=int(sys.argv[1]); step=max(1,len(full)//n); pick=full[::step][:n]
def one(x):
    c,i=x; out={}
    for f in ('stats','lineups','incidents'):
        out[f]=get(f'{R}/bsd/r2/read?key=bsd/{c}/{i}/{f}.json')
    return x,out
T=collections.Counter(); ids=collections.defaultdict(set)
with cf.ThreadPoolExecutor(5) as ex:
    for (c,i),o in ex.map(one,pick):
        sm=o['stats'].get('shotmap') or []
        T['matches']+=1; T['with_shotmap']+=bool(sm); T['shots']+=len(sm)
        T['shots_with_player_id']+=sum(1 for s in sm if s.get('player_id'))
        T['shots_xg_present']+=sum(1 for s in sm if s.get('xg') is not None)
        T['shots_xg_estimated']+=sum(1 for s in sm if s.get('xg_estimated'))
        T['confirmed_sheets']+= o['lineups'].get('lineup_status')=='confirmed'
        ev=o['incidents'].get('incidents') or []
        for e in ev:
            if e.get('type') in ('goal','card'): T[e['type']+'s']+=1; T[e['type']+'s_with_player_id']+=bool(e.get('player_id'))
            if e.get('type')=='goal' and e.get('assist'): T['goals_with_assist_name']+=1
        for side in ('home','away'):
            sd=(o['lineups'].get('lineups') or {}).get(side) or {}
            for pl in (sd.get('players') or [])+(sd.get('substitutes') or []):
                if pl.get('id'): ids[(pl.get('name'),sd.get('team_name'))].add(pl['id']); T['listed']+=1
                else: T['listed_without_id']+=1
        T['full_time_in_events']+=any(e.get('type')=='period' and e.get('text')=='FT' and not e.get('is_live') for e in ev)
for k,v in T.items(): print(f'{k} = {v}')
many={k:v for k,v in ids.items() if len(v)>1}
print('same name and club with two ids:',len(many), list(many.items())[:4])
