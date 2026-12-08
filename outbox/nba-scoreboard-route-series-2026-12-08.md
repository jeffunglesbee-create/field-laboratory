# The relay's NBA scoreboard route over time, and what asks for it (read-only, 2026-12-08)

Evidence for field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, entry "UPDATE 2026-12-08 (later still)", written under BUILD-ON-A. No code was changed in any repo. State read: jubilant-bassoon `d3ee7b1`, field-relay-nba `78cefc1`, this repo `aa11609d`. File prefix below: `nba-scoreboard-route-series-2026-12-08`.

## What this corrects

The TASK 0 addendum of that CC-CMD (relay `900e71c`) says: "Every reading of the scoreboard or standings CDN route recorded in this file is a 403 (2026-10-24, 2026-12-03, 2026-12-07, 2026-12-08). Not shown: whether the route answers 200 in any window", "Everything fed by the CDN id map is dark today", and recommends option (c). Three things in it are wrong or unsupported:

1. The 2026-12-03 reading was the standings route (`standings_v2.json`), a different file. It says nothing about the scoreboard route.
2. The scoreboard route did answer 200: 22 readings between 2026-12-01T19:05:39Z and 2026-12-07T04:08:02Z (claims 1 to 6). It is not dead; it is 403 in some windows and 200 in others.
3. "Dark today" holds for the readers measured on 2026-12-08, not for the period (claim 7), and no browser outside the four readers of claim 7 was measured.

A fourth, smaller correction: the entries say F03 and F10 "run without `?debug=1`". F10 loads `LIVE_URL + '?debug=1'` (claim 10). What gates `fetchNBARelayScores` is `FIELD_DEBUG`, read from localStorage, which neither test sets. The conclusion drawn from it is unchanged.

## Claims, each with the artifact that carries it (Rule 89)

1. Over the newest 60 completed `deploy.yml` runs of field-relay-nba (of 1,173 completed on the repo), the PROBE A step printed `NBA scoreboard: 403` on 22, `NBA scoreboard: 200` on 22, and no such line on 16 (all 16 concluded `failure`; the job stops before the probe step, so they carry no reading).
   Artifact: `-probeA.tsv` (the script's own output, newest first), `-probeA.sorted.tsv` (`sort` of it). Printed: `403=22 200=22 no-line=16 other=0 total=60` and `no-line conclusion: 16 failure`.
2. In time order the 44 readings are 21 x 403, then 22 x 200, then 1 x 403, with no 403 between the 200s. Printed (X = 403, o = 200): `XXXXXXXXXXXXXXXXXXXXXooooooooooooooooooooooX`.
3. First 200: 2026-12-01T19:05:39Z (run 46722337210). Last 200: 2026-12-07T04:08:02Z (run 47747072454). Span between those readings 5d 9h 2m 23s. The nearest 403 readings outside it: 2026-12-01T14:05:13Z (run 46663380307) and 2026-12-07T05:27:03Z (run 47756366583), so the 403-to-200 change lies in a 5h 0m 26s window (a run at 2026-12-01T17:27:31Z, 46703361953, has no reading) and the 200-to-403 change in a 1h 19m 1s window. Outer bound of the 200 stretch 5d 15h 21m 50s. The earlier 403s run from 2026-11-23T03:23:50Z, the oldest run read.
4. The 200 readings carried a scoreboard (`games today: N` from the parsed body): N = 8 (7 readings), 11 (1), 3 (5), 2 (6), 7 (3). Artifact: sixth column of `-probeA.tsv`.
5. PROBE A asks the route the client asks. Relay `.github/workflows/deploy.yml` lines 1901 to 1917 at `78cefc1`: `RELAY="https://field-relay-nba.jeffunglesbee.workers.dev"` and `curl -s -o /tmp/nba_sb.json --max-time 15 -w "%{http_code}" "$RELAY/nba/liveData/scoreboard/todaysScoreboard_00.json"`. The client's Layer 3 entries print `https://field-relay-nba.jeffunglesbee.workers.dev/nba/liveData/scoreboard/todaysScoreboard_00.json` (claim 8). Same URL; PROBE A asks it from a GitHub runner.
6. Two more 200 readings inside the stretch, from the relay's own probe workflow, committed in field-relay-nba `outbox/`: `scoreboard-probe-20261202T134721Z.meta` (HTTP_CODE=200, SIZE_BYTES=25375, CONTENT_TYPE=application/json; body `meta.code` 200, `gameDate` "2026-12-01") and `scoreboard-probe-20261203T172228Z.meta` (HTTP_CODE=200, SIZE_BYTES=9590; `gameDate` "2026-12-03"). The body's `meta.request` names the upstream, `https://nba-prod-us-east-1-mediaops-stats.s3.amazonaws.com/NBA/liveData/scoreboard/todaysScoreboard_00.json`.
7. On 2026-12-08 the route answered 403 to four readers: the relay's probe workflow, run 47975550718, 03:02:02Z (`outbox/scoreboard-probe-20261208T030202Z.meta`: HTTP_CODE=403, SIZE_BYTES=16, body `nba returned 403`); Chromium in the client's Layer 3 job 147230562162 (05:19:14Z to 05:21:30Z; claim 8); the handoff tool's self-fetch on the relay (about 05:36:4xZ); and a headless browser of the handoff tool, from the client page's own context (05:36:57Z). The last two are copied verbatim in `-live-page.txt`.
8. Layer 3 jobs of jubilant-bassoon, requests naming the route, per `Received array` line, and whether the run's head contains `9278e0c` (the commit after which `fetchNBARelayScores` returns before its request unless `FIELD_DEBUG` is on). Artifact: `-layer3-entries.txt` (printed by `-layer3-entries.sh`):

   | job | job started (Z) | head | has `9278e0c` | entries naming the route, per line |
   |---|---|---|---|---|
   | 146439409154 | 12-07 06:15 | 2b6f13f | no | 8 |
   | 146466510686 | 12-07 07:18 | 0c3de33 | no | 8 |
   | 146467277903 | 12-07 07:20 | 0bc5bc8 | no | 8 (two lines: 1) |
   | 146519272955 | 12-07 09:08 | 8273927 | no | 1 |
   | 146634742584 | 12-07 12:31 | 6f45761 | no | 1 |
   | 146700494427 | 12-07 14:16 | 9278e0c | yes | 0 lines name the route; F03 and F10 pass |
   | 146708533360 | 12-07 14:28 | 46fc3a7 | yes | 0 lines name the route; F03 and F10 pass |
   | 147167812865 | 12-08 02:52 | ad622a1 | yes | 1 |
   | 147230562162 | 12-08 05:19 | d3ee7b1 | yes | 4 |

   The two jobs of 12-07 14:16Z and 14:28Z failed F05 and F13 (broadcast chips), a different cause, since fixed; the route was read as 403 at 12:31Z (job 146634742584) and 14:46Z (`probe_relay_route`, in the CC-CMD's 2026-12-07 entry) and not at the two jobs themselves.
9. A rule that fits all 7 jobs that named the route, with no residual: requests naming the route = the NBA games `checkForNewFinals` finds newly final on the page (one `fetchNBAScoreboard()` each, issued together) + 1 on a build without `9278e0c` (`fetchNBARelayScores`, asked once). 12-07 06:15Z to 07:20Z: 7 + 1 = 8 (the 12-06 slate had 7 games: PROBE A printed `games today: 7`); 12-07 09:08Z and 12:31Z: 0 + 1 = 1; 12-08 02:52Z: 1 final (3 live) = 1; 12-08 05:19Z: 4 finals = 4. In a headless browser at 05:36:43Z the page made 4 requests, 1 to 2 ms apart, 3.5 s after navigation, and none for the next 22 s (`-live-page.txt`, 2c). Evidence level: code enumeration (two callers of `fetchNBAScoreboard(`: `fetchNBAPBP` at line 36995 and `checkForNewFinals` at line 43080, client `d3ee7b1`), the counts above, and the burst. Inferred, not read: the number of finals on the page at each CI load (taken from the relay's slate). Not captured: the stack of any request.
10. F10 loads `await page.goto(LIVE_URL + '?debug=1', ...)` (`field_browser.test.js:516`), which opens the panel. `FIELD_DEBUG` is `let FIELD_DEBUG = localStorage.getItem('FIELD_DEBUG') === '1';` (`src/legacy/field.js:40`). `grep -n -a -E "FIELD_DEBUG *=[^=]" src/legacy/field.js` prints that line and two comments (lines 37 and 1461). The code that reads the URL param (`field.js:1025`, `location.search.includes('debug=1')`) schedules `showFieldHealthPanel` and assigns nothing to `FIELD_DEBUG`. So `fetchNBARelayScores` returns early in both tests on a build with `9278e0c`, and F03 and F10 print the same count in every job of claim 8 (F10 would print one more if its `?debug=1` switched `FIELD_DEBUG` on).
11. Every entry in the seven logs of claim 8 that names the route has status 403 and no entry names another URL. Printed by the tally `sed -E 's/^[^ ]+Z //' <log> | grep -a "Received array" | grep -a -o -E '"[0-9]{3} https?://[^"]*todaysScoreboard_00\.json"'`, counted per status: 64, 64, 50, 8, 8, 8 and 32 entries, all `403`, in the order of the table.

12. ESPN's summary for a final game carries what the client's post-game trigger reads from the CDN box score. Reading of 2026-12-08T05:48:28Z through the relay route the client already calls (`/espn-summary/sports/basketball/nba/summary?event=401937103`, Indiana 138 v Miami 110, `STATUS_FINAL`; 200, 448,050 bytes): quarter scores in `header.competitions[0].competitors[].linescores` (Indiana 33, 41, 39, 25 = 138; Miami 34, 36, 24, 16 = 110); `boxscore.players` for both teams with `PTS`, `REB`, `AST` at indexes 1, 5 and 6 (top two by points: Miami Adebayo 20/1/1 and Larsson 14/6/2, Indiana Haliburton 33/3/4 and Siakam 22/1/4); `gameInfo.officials` with 3 entries; and `/v2/games?sport=nba&date=2026-12-07` rows carry `espnEventId`. Artifact: `-espn-final-summary.txt` (expression and output verbatim). One game, one reading.

## Commands

Run from this directory with `gh` authenticated.

```
# 1. the 60-run listing (read 2026-12-08, identical to -deploy-runs.tsv; total_count 1173 is "?status=completed&per_page=1" .total_count)
gh api "repos/jeffunglesbee-create/field-relay-nba/actions/workflows/deploy.yml/runs?status=completed&per_page=60" --jq '.workflow_runs[]|[.id,.created_at,.event,.conclusion]|@tsv'
# 2. each run's PROBE A lines, then time order
bash nba-scoreboard-route-series-2026-12-08-probeA-series.sh nba-scoreboard-route-series-2026-12-08-deploy-runs.tsv out.tsv; sort out.tsv > out.sorted.tsv
# 3. arithmetic and interleaving
awk -F'\t' '{ if ($5 ~ /scoreboard: 403/) a++; else if ($5 ~ /scoreboard: 200/) b++; else if ($5 ~ /no PROBE A line/) c++; else d++ } END { printf "403=%d 200=%d no-line=%d other=%d total=%d\n", a,b,c,d,a+b+c+d }' out.sorted.tsv
awk -F'\t' '$5 ~ /scoreboard: 403/ {printf "X"} $5 ~ /scoreboard: 200/ {printf "o"} END {print ""}' out.sorted.tsv
# 4. Layer 3 jobs
bash nba-scoreboard-route-series-2026-12-08-layer3-entries.sh 146439409154 146466510686 146467277903 146519272955 146634742584 146700494427 146708533360 147167812865 147230562162
```

## Coverage (Rule 91)

- Claims 1 to 5: 60 of the 1,173 completed `deploy.yml` runs, the newest 60, from 2026-11-23T03:23:50Z to 2026-12-07T05:27:03Z. 44 carry a reading, 16 do not. Older runs were not read. No completed deploy run exists after 2026-12-07T05:27:03Z (the newest 8 were listed on 2026-12-08), so PROBE A has no reading after it.
- Claim 8: 9 Layer 3 jobs, chosen as the 7 jobs from 2026-12-07T06:15Z that name the route plus the two post-gate jobs of 12-07 14:xxZ. It is not every Layer 3 job of the period: the six jobs of 12-07 00:45Z to 02:41Z (0 lines naming the route, per the CC-CMD's 2026-12-07 entry) and push run 47969794732 (12-08 02:25Z, green) are not in it.
- Claim 7: four readings on one morning, not a series.

## Not shown

- The status of the box-score and play-by-play routes in the 200 stretch. PROBE A reads the scoreboard route only.
- Why the route changes, and whether it follows the clock or the day's games. The two changes are bounded by the windows in claim 3.
- What a user's browser outside the four readers of claim 7 receives, in either state.
- Whether the 200 bodies were complete beyond `games today: N`.
- The stack of each request and the page's own final-game list at each CI load (claim 9).
- Whether a push whose whole Layer 3 is green exists with the route at 403 and no NBA game final or live on the page. The 12-07 14:16Z and 14:28Z jobs print 0 lines naming the route but fail F05 and F13 for another reason.
- Claim 12 is one final game. Not shown: an overtime game (more than four linescores), a game that is not final, whether ESPN's athlete names match the CDN's `name` field the client reads today, and both teams' athletes in live play (the 02:51:33Z prefix held only the first team's first eight).
