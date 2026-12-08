# The client's own line builders, executed in a vm on the probe's in-play stub (2026-12-08)

Executed against `jubilant-bassoon` `src/legacy/field.js` at checkout `6e57141` (`git diff --stat 41fe774 HEAD -- src/legacy/field.js sw.js index.html` is empty: the same code as the deployed SW 2026-12-08g).
What runs here is the client's text: `lastNameOf`, `shapeNBAEspnBox`, `buildFoulTroubleContext`, `buildNBAScoreLeadersContext`, `espnEventIdOf` and `_MLB_SUFFIX_TOKENS`, cut from the source and run.
What is written here is the composition of the NBA item (the `parts30.join` of `buildCompoundPrompt`, lines 27335 to 27359 of `field.js`): a reading of that code, mirrored by hand, not an execution of it.
The page's own composition is executed by the runner rehearsal, not here.

The same script is run twice, against the probe before the fix (lab `2d71a74a`, the version run 48169230077 used; `scripts/nba-client-path-probe.mjs` sha256 prefix 89344ef46bb242fb) and against the probe after it.

## Script (the import path is the only line that differs between the two runs)

```js
// Run the client's own functions (text cut from src/legacy/field.js at HEAD) on the probe's in-play stub, compose the NBA part exactly as
// buildCompoundPrompt does (lines 27335-27359: parts30.join('\n  ')), and feed the result through the probe's gameBlocks.
import fs from 'node:fs';
import vm from 'node:vm';
import { inPlaySummary, REHEARSAL_SPECS, gameBlocks } from '/home/user/field-laboratory/scripts/nba-client-path-probe.mjs';
const src = fs.readFileSync('/home/user/jubilant-bassoon/src/legacy/field.js', 'utf8');
const cut = (startMarker) => { const i = src.indexOf(startMarker); if (i < 0) throw new Error('missing ' + startMarker); const j = src.indexOf('\n}\n', i) + 3; return src.slice(i, j); };
const suffixLine = src.split('\n').find((l) => l.startsWith('const _MLB_SUFFIX_TOKENS = '));
const text = suffixLine + '\n' + ['function lastNameOf(', 'function shapeNBAEspnBox(', 'function buildFoulTroubleContext(', 'function buildNBAScoreLeadersContext(', 'function espnEventIdOf('].map(cut).join('\n');
const ctx = vm.createContext({});
vm.runInContext(`const _nbaScoreLeaders = {}; const _nbaLiveBoxscoreCache = {};\n${text}\nthis.api = { lastNameOf, shapeNBAEspnBox, buildFoulTroubleContext, buildNBAScoreLeadersContext, _nbaScoreLeaders, _nbaLiveBoxscoreCache };`, ctx);
const A = ctx.api;
const fx = JSON.parse(fs.readFileSync('/home/user/jubilant-bassoon/docs/adapter-fixtures-espn-nba-summary-ok.json', 'utf8'));
const spec = REHEARSAL_SPECS[0];
const box = A.shapeNBAEspnBox(inPlaySummary(fx, spec));
const eid = '401937079';
A._nbaScoreLeaders[eid] = { home: box.home.leader, away: box.away.leader, ts: 1 };
A._nbaLiveBoxscoreCache[eid] = { oncourt: [], foulTrouble: box.period == null ? null : [...box.home.foulTrouble, ...box.away.foulTrouble], officials: box.officials, period: box.period };
// exactly the composition of buildCompoundPrompt's NBA item
const parts30 = [];
const L = A.buildNBAScoreLeadersContext(eid); if (L) parts30.push(L);
const F = A.buildFoulTroubleContext(eid); if (F) parts30.push(F);
const bs = A._nbaLiveBoxscoreCache[eid];
if (bs && bs.officials && bs.officials.length) parts30.push('[OFFICIALS] ' + bs.officials.map((o) => A.lastNameOf(o.name)).join('/'));
const nbaItem = parts30.join('\n  ');
// the items around it, as templates in the source write them (two-space indent inside the template; the NBA item has none on its first line)
const items = ['- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', '  [WHEN: tonight]', nbaItem, '  [GAME FLOW: CHAOTIC — drama swinging significantly this period]'].filter(Boolean).join('\n');
const prompt = items + '\n\n- Memphis Grizzlies @ San Antonio Spurs\n  [LEAGUE: NBA]\n  Start: Tue, Dec 8, 9:30 PM ET';
console.log('--- the NBA item as the client builds it (JSON of first chars of each line):');
for (const l of nbaItem.split('\n')) console.log('   ' + JSON.stringify(l.slice(0, 90)));
console.log('--- probe gameBlocks on it (first block):');
const b = gameBlocks(prompt)[0];
console.log('   body lines:', b.body.length, ' leaders:', b.leaders.length, ' foul:', b.foul.length, ' officials:', b.officials.length);
console.log('   body[0..3]:', JSON.stringify(b.body.slice(0, 4)));
```

## Output, probe before the fix (a block is its header and the indented lines after it)

```
--- the NBA item as the client builds it (JSON of first chars of each line):
   "[LEADERS] Adebayo 20pts/1reb/1ast (MIA) · Haliburton 33pts/3reb/4ast (IND)"
   "  [FOUL TROUBLE] Zubac 3 fouls (IND) · Nembhard 3 fouls (IND) · Nesmith 3 fouls (IND)"
   "  [OFFICIALS] Goble/Lane/Twardoski"
--- probe gameBlocks on it (first block):
   body lines: 3  leaders: 0  foul: 0  officials: 0
   body[0..3]: ["  [LEAGUE: NBA]","  Start: Tue, Dec 8, 7:00 PM ET","  [WHEN: tonight]"]
```

The client prints the first NBA line (`[LEADERS]`) at column 0, so the block ended before it: 3 body lines, 0 leaders, 0 foul, 0 officials. Run 48169230077 logged the same as `0 [LEADERS] lines in the block`.

## Output, probe after the fix (a block runs from its header to the next header or the end of the slate)

```
--- the NBA item as the client builds it (JSON of first chars of each line):
   "[LEADERS] Adebayo 20pts/1reb/1ast (MIA) · Haliburton 33pts/3reb/4ast (IND)"
   "  [FOUL TROUBLE] Zubac 3 fouls (IND) · Nembhard 3 fouls (IND) · Nesmith 3 fouls (IND)"
   "  [OFFICIALS] Goble/Lane/Twardoski"
--- probe gameBlocks on it (first block):
   body lines: 8  leaders: 1  foul: 1  officials: 1
   body[0..3]: ["  [LEAGUE: NBA]","  Start: Tue, Dec 8, 7:00 PM ET","  [WHEN: tonight]","[LEADERS] Adebayo 20pts/1reb/1ast (MIA) · Haliburton 33pts/3reb/4ast (IND)"]
```
