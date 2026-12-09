# NBA ratings source probe: the first run, the rule applied as declared, and an amendment declared before the measurement it governs (2026-12-09)

Run 48217416952 (`workflow_dispatch` on `085650f1`, started 02:59:41Z, `success` at 03:04:13Z). The workflow committed its evidence as `outbox/nba-ratings-source-20261209T025950Z.txt` and `.json`. The decision rule it was judged by is in `outbox/nba-ratings-source-probe-2026-12-09.md`, written 02:54Z, before the run.

## What the run read

| read | result |
|---|---|
| R3, BDL `season_averages` for `season=2025` (the client's literal) and `season=2026` | HTTP 200, 0 rows each. The client's quality list is empty today, so Lineup Edge draws nothing on any NBA card |
| R2, the Worker's clutch objects | `clutch_regular.json` and `clutch_playoffs.json`: `updated` 2026-12-02T12:45:23Z (158.2 h before the run), `source` "stats.nba.com via CF Worker (relay-native — no GH Actions needed)", 30 teams with a largest games-played of 45 (regular), 15 teams with 11 (playoffs) |
| R1, stats.nba.com from this runner | `leaguedashplayerstats` Base, Advanced and `leaguedashlineups`: all NOT ANSWERED. Each was tried twice (the relay's full parameter set, then a minimal one) and every attempt ended in a `TimeoutError` at 40 s with 0 bytes: 6 of 6 attempts |
| R4, drift sentinel | CLEAN: 7 of 7 expressions found once in `field.js` at `main` (sha256 `e83fd1c2ca43`) |
| R4, the board of 2026-12-08 | `BOS@ATL` final, `SA@MEM` live; 2 of 2 box scores read; 19 players judged (the top five per team by minutes; MEM had four with minutes). The BDL list has 0 keys, so all 19 are `absent`. The stats.nba.com list was NOT MEASURED (no list was read) |

## The rule, applied as written

1. **Reach: STOP, by the letter.** The runner half fails (6 of 6 timeouts). The Worker half fails by the threshold as declared (`ageHours` 158.2 against a limit of 48).
2. to 4. (season, coverage, wrong player): not judged, because no list was read.

By the rule as first declared, the answer is STOP, and no source exists for this signal. This note does not change that sentence. It changes the test the next measurement uses, for the two reasons below, and declares the new test before it runs.

## Two defects in the rule I wrote

**The 48 h limit could not be met.** The Worker's clutch cron runs once a week outside the Finals window (the file's own comment, `src/nba-clutch-r2.js` lines 94 to 99: "Wed-only outside the Finals window"). 2026-12-02 and 2026-12-09 are both Wednesdays; the object is 158.2 h old because the last scheduled tick was 6 days 14 hours before the run. On every day except the one after a Wednesday the limit fails whatever the Worker does. The comment was in a file I had read.

**An object's age answers a different question.** The question is whether the Worker can reach stats.nba.com on a request, now. The age of an object says when a cron last wrote, and its rows are for the season the cron requests, hardcoded as `Season: '2025-26'` (line 44), not for today's season. What the reading does support is that the Worker wrote this object, on schedule, from rows it fetched; it does not show a Worker request succeeding today.

What the run also settles: the in-repo statement that GitHub Actions on `ubuntu-latest` reach stats.nba.com (`src/index.js` line 20574, "stats.nba.com returns 520 from CF Workers — GH Actions fetches on ubuntu-latest") is contradicted for today by 6 of 6 timeouts from `ubuntu-latest`. The other statement (`src/nba-clutch-r2.js` line 16, "returns 200 from Workers Plus IPs") is not contradicted by anything read.

## Amendment A1 (declared 03:10Z, before the measurement it governs)

**Test W.** One request from a runner (`probe-url.yml`) to the relay's existing, already allow-listed route, for a season and category the client never asks for, so an edge-cache hit is unlikely:

`https://field-relay-nba.jeffunglesbee.workers.dev/nba-stats/leagueLeaders?LeagueID=00&PerMode=PerGame&Scope=S&Season=2026-27&SeasonType=Regular%20Season&StatCategory=STL`

- **HTTP 200, at least 5,000 bytes, and the first 400 bytes contain `leagueleaders` (case-insensitive):** the Worker reaches stats.nba.com on request, now. The Worker half of rule 1 passes, and the build path is the relay's existing `/nba-stats` proxy (a time-limited cache and no new storage), not a stored object: the runner half has failed, so a runner-written object is not available, and a Worker-written one is a persistence question taken up in the CC-CMD.
- **Any other status, or any other body:** the Worker half fails and the STOP of rule 1 stands. Nothing is built, and the report says so.

Test W reads `leagueLeaders` (the endpoint ADR-003 names) and not `leaguedashplayerstats`, which the relay refuses until it is allow-listed. A pass therefore says the Worker reaches the host, not that this endpoint answers; the second half of that is read after the allow-list change, through the same route, by this probe's R1 and R4 (the driver gains a way to read the list through the relay; its pure functions are unchanged).

## Facts the owner should see with the decision (no verdict; Rule 45)

Read 2026-12-09 from the live page `https://www.nba.com/termsofuse`, section 9 "NBA STATISTICS", verbatim from clause (iii) on. ADR-003's quotation breaks off inside clause (iii) ("may not [snippet truncated in source]"), so the end of clause (iii) and clauses (iv) to (vii) were not in front of the June decision.

> (iii) the NBA Statistics may not be used in connection with any sponsorship or commercial identification; (iv) the NBA Statistics may not be used in connection with any gambling activity (including legal gambling activity); (v) the NBA Statistics may not be used in connection with any fantasy game or other commercial product or service; (vi) the NBA Statistics may not be used in connection with any product or service that presents a live, near-live, or other real-time or archived play-by-play account or depiction of any NBA game; and (vii) the NBA Statistics may not be used in connection with any website, product, or service that features a database (in any medium or format) of comprehensive, regularly updated statistics from NBA, WNBA or G-League games, competitions, or events without the Operator’s express prior consent.

Facts of this project that the clauses can be read against, stated without a reading of them: FIELD shows live NBA scores and, in Lineup Edge Tier 2, parses ESPN's play list for substitutions; it carries live betting odds from the Odds API (ambient panel); a stored copy of the season's per-player statistics (the R2 design in the owner's note) is a snapshot in a project whose ADR-003 scope limit reads "no D1, no R2, no KV persistence of NBA data" and whose `src/nba-clutch-r2.js` already writes team clutch statistics to R2 (the 2026-11-26 precedents record, `outbox/precedents-source-clearance-2026-11-26.md` in field-relay-nba, reports that this was not assessed against that limit).

The owner's reply of 2026-12-09, "NBA stats, accept the risk.", is recorded in the CC-CMD and in the allow-list comment. Whether it stands with clauses (iv) to (vii) in view is the owner's, and the final report to the owner asks it once.

## Not covered (Rule 91)

- One run, one runner at one moment: 6 of 6 timeouts say nothing about another time or another host class.
- Test W reaches the host through one allow-listed endpoint; it says nothing about `leaguedashplayerstats`, and nothing about the join.
- The join coverage of the stats.nba.com list (rules 2 to 4) is unmeasured: no list has been read.

## Test W result (read 2026-12-09, after the run; amendment A1's declared criterion applied as written)

One request through the relay's existing `/nba-stats/leagueLeaders` route, Season 2026-27, `StatCategory=STL`, from a runner (`probe-url.yml`, run 48218981468, job 148013984985, 03:11:34Z to 03:11:37Z). Raw log lines: `outbox/nba-ratings-source-testW-20261209T031135Z.txt`.

| A1 criterion | Read |
|---|---|
| HTTP 200 | `RESULT: HTTP 200` |
| at least 5,000 bytes | 37312 bytes |
| first 400 bytes contain `leagueleaders` (case-insensitive) | the body opens `{"resource":"leagueleaders","parameters":{"LeagueID":"00","PerMode":"PerGame","StatCategory":"STL","Season":"2026-27",` and goes on into `"resultSet":{"name":"LeagueLeaders"` |

All three met. By A1, the Worker half of rule 1 passes and the build path is the relay's `/nba-stats` proxy with a time-limited cache, not a stored object. Rule 1 does not stop item 3. The relay change that adds `/leaguedashplayerstats` is field-relay-nba `10ea449` (pushed 03:33Z; its deploy had not been read when this section was written).

Coverage, in the same breath as the pass (Rule 91): one request, one endpoint, one moment (03:11Z).

- It does not show that `leaguedashplayerstats` answers through the Worker. The relay refused that path until `10ea449`; the first read of it is the next measurement.
- It does not show the answer was fetched upstream at that moment rather than served from the relay's cache. The instrument printed the status code and size and kept no response headers. The season and category were chosen because the client never asks for them, which makes a cache hit unlikely, and that is a premise, not a measurement. A hit would also have been a recent success by the Worker, but it would not be a fresh test of reach.
- It says nothing about rules 2 to 4: no list has been read, so the season check, the strict-join coverage and the wrong-player check are still unmeasured.
