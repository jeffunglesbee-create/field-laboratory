# NBA ESPN summary fixture: how it was captured, and one wire-size reading

2026-12-08. Evidence for field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, the entry "PROBE RESULTS AND PLAN 2026-12-08". Both readings below were taken through the relay's `/espn-summary` route from a Chromium page, because the agent sandbox cannot reach the relay (the runner probe in `outbox/nba-espn-box-probe-2026-12-08.mjs` covers the runner side).

## 1. The fixture

| fact | value |
|---|---|
| event | ESPN 401937103, `STATUS_FINAL`, `state: post`, `completed: true` |
| score | IND (home) 138, MIA (away) 110; quarters IND 33/41/39/25, MIA 34/36/24/16 |
| source URL | `https://field-relay-nba.jeffunglesbee.workers.dev/espn-summary/sports/basketball/nba/summary?event=401937103` |
| read at | 2026-12-08T15:47:13Z (capture), 2026-12-08T15:48:09Z (hash re-check); both used the absolute URL, because a relative URL had just failed to parse in that browser session (`Failed to parse URL from /espn-summary/...`); the page's own origin is not recorded, and the relay answers cross-origin reads |
| size | 10,203 characters = 10,203 bytes |
| FNV-1a 64 | `501c18954eb4617b` |
| client copy | `docs/adapter-fixtures-espn-nba-summary-ok.json` in jubilant-bassoon, written with the client build (item (b) 3 of the CC-CMD). Its hash must equal the value above |

**Capture command**: `outbox/nba-espn-summary-fixture-capture-2026-12-08.browser.js`, an async expression for the browser's evaluate. It fetches the summary and keeps only the fields the client reads:

- `boxscore.players[]` as `{team{id,abbreviation,displayName}, statistics[]{names, keys, athletes[]{active, athlete{id,displayName,shortName}, starter, didNotPlay, reason, ejected, stats}, totals}}`
- `header` as `{id, competitions[0]{status.type{id,name,state,completed}, competitors[]{id,homeAway,winner,score,team{id,abbreviation,displayName},linescores}}}`
- `gameInfo.officials[]` as `{fullName, displayName, position{name,displayName,id}, order}`
- the first four Substitution plays as `{id, sequenceNumber, type{id,text}, text, period{number}, clock{displayValue}, team{id}, participants}`

**How the file got from the browser to disk**: the expression's output was transcribed into the file by hand (a model write, not a download). The check that it is exact is a hash computed on both sides. The browser's own hash expression is `outbox/nba-espn-summary-fixture-hash-2026-12-08.browser.js` and it printed `{"chars":10203,"bytes":10203,"fnv":"501c18954eb4617b"}`. The node side printed `{"file_chars":10203,"file_bytes":10203,"canon_equal":true,"fnv":"501c18954eb4617b"}` for the file. `canon_equal: true` means `JSON.stringify(JSON.parse(file)) === file`.

**Re-check any copy** (prints the same line for a faithful copy; a one-character change to the file printed `7a5e9bdd7f27c93f` instead, measured on 2026-12-08):

```
node -e 'const fs=require("fs");const s=fs.readFileSync(process.argv[1],"utf8");const h=(buf)=>{let x=0xcbf29ce484222325n;for(const b of buf){x^=BigInt(b);x=(x*0x100000001b3n)&0xffffffffffffffffn}return x.toString(16)};console.log(JSON.stringify({file_chars:s.length,file_bytes:Buffer.byteLength(s),canon_equal:JSON.stringify(JSON.parse(s))===s,fnv:h(Buffer.from(s))}))' docs/adapter-fixtures-espn-nba-summary-ok.json
```

**What the file contains** (read from the file, 2026-12-08): MIA 15 athlete rows and IND 13; `boxscore.players[0]` is MIA, the away team; three rows with an empty `stats` array (G. Antetokounmpo, reason `LEFT TOE`; V. Goldin and T. Hardaway Jr., reason `COACH'S DECISION`); three officials, each `position.name` `Referee`, `order` 1 to 3; both totals rows carry an empty MIN and an empty `+/-`; no `+/-` of a bare `-`.

**What the fixture does not cover**, so tests of those cases use designed variants and say so: a live game (`status.type.state` `in`, `status.period`, `status.displayClock`: the finals read by the runner carry neither, the trim does not keep them), overtime, a bare `-` in `+/-`, a team with every row empty, missing `boxscore`, `header`, `gameInfo` or `plays`.

## 2. One wire-size reading

Taken 2026-12-08T15:42:57Z, same event, `fetch(url, {cache: 'no-store'})` from a Chromium page (user agent `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, l`, cut at 60 characters by the expression):

| measure | value |
|---|---|
| HTTP status | 200 |
| `content-encoding` | `zstd` |
| `content-length` | absent |
| `cache-control` | `public, max-age=25` |
| decoded body | 457,101 bytes |
| `PerformanceResourceTiming.encodedBodySize` | 52,138 |
| `decodedBodySize` | 457,101 |
| `transferSize` | 52,438 |
| `nextHopProtocol` | `http/1.1` |
| resource entries matching the event id | 1 |
| fetch to body | 237 ms |

The runner's node probe (`outbox/nba-espn-box-probe-finals-20261208T154303Z.txt`, line 91) read decoded sizes of min 425,507, median 466,616, max 529,506 over 34 finals, `content-encoding` `br` on all 34, and no `content-length` on any (0 of 34). The browser's decoded 457,101 lies inside that range.

**Coverage (Rule 91)**: the encoded size was read once: 1 response of 1 event in 1 browser at 1 time, a final. The encoded size of a live game's summary is not measured. Nothing here says what a phone on a mobile network downloads; it says what one desktop-class Chromium page was sent.

**What it is used for**: the size of the one extra request the client will make per final on the page, about 52 KB encoded in the single reading above.
