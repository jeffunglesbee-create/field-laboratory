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

## Amendment A2 (declared 2026-12-09 04:17Z, before the run it governs)

**What changes.** The probe's driver gains section R1w. It reads `leaguedashplayerstats` through the relay's `/nba-stats/leaguedashplayerstats` route (field-relay-nba `10ea449`, Deploy RELAY Worker run 48221776651, `success` at 04:12:22Z), Base and Advanced, `PerMode=PerGame`. Each measure tries the minimal parameter set first (`LeagueID`, `Season`, `SeasonType`, `PerMode`, `MeasureType`) and the full set (the script's `PLAYER_BASE`) second, each at most once, and stops at the first answer that is HTTP 200 with a result set holding at least one row. Two new functions carry the logic, with designed cases and mutants: `relayListCall` (cases C28 to C30) and `listDist` (C31); mutants M41 to M50 were declared before their first run. The first mutation run after the change printed 48 of 50: M02 and M07 turned the new cases C31 and C28 red as well, because those cases read through the mutated functions (C31 passes `GP: '12'` through `toNum`; C28 reads `rows[0].PLAYER_NAME` through `parseResultSet`). Their declared sets were amended to the observed ones and the amendment is marked on each line; it is the only one. Self-test 31/31, mutation 50 of 50.

**Which list the rules read.** Rules 2, 3 and 4 are read on the list read through the relay (the manifest's `listSource` is `"relay"`): rule 2 from `sections.relay.baseDist` (`playersGp10` of 300 or more and `gpMax` of 82 or less), rules 3 and 4 from `joins.nba`. The runner's own direct read (R1) stays in the log and no longer feeds R4. **If the relay list is not read** (`listSource` null), rules 2 to 4 are NOT MEASURED, the build item STOPs, the report says so, and no other list is substituted (no BDL tier, no PBPStats, no hoopR dataset).

**What is printed and not judged.** Every response header of every attempt, by name and value (the cache status is among them); the body's top-level keys, `resource` and echoed `Season`; the result-set name and header list; the distributions of PLUS_MINUS (Base) and NET_RATING (Advanced) among players with 10 or more games, which rule 5 reads and the CC-CMD declares from.

**Premises, each with the reading that refutes it (Rule 100).**

| premise | refuted by |
|---|---|
| P-A the Worker answers the new path | any status other than 200, or a body with no result set |
| P-B the minimal set is enough | a minimal-set attempt that is not 200 (the full set is then the one pinned) |
| P-C the answer is cached for six hours | response headers that show no such lifetime (printed, not judged) |
| P-D the result set carries PLAYER_NAME, GP, MIN, PLUS_MINUS (Base) and NET_RATING (Advanced) | a name missing from the printed header list |
| P-E the Season parameter was honoured | an echoed `Season` other than `2026-27`, or a `gpMax` above 82 |

**Dispatch.** With `et_date=2026-12-08`: the board of that ET date (ATL-BOS final, MEM-SA in play at 04:08Z) is the slate the box scores come from, and the default date rolls to 2026-12-09 at 05:00Z with no game on it.

**Not covered (Rule 91).** One request per parameter set at one moment; a cache hit from an earlier request would show a past Worker success, not a fresh one, and the printed headers say which this was. `n` is one evening's rosters (two games). The driver (network, parameter sets, log, manifest) is still run by no mutant: only `relayListCall` and `listDist` are. No lineups endpoint is read (ADR-006 narrows the allow-list to one path).

## Result of run 48227996720, read 2026-12-09 at about 04:35Z (Amendment A2 applied as written)

**What ran.** `nba-ratings-source-probe`, dispatched 04:22:31Z with `et_date=2026-12-08` on laboratory `79d3e0d4`. The self-test (31 of 31) and the mutation harness (50 of 50) ran first and passed; the reads ran 04:22:45Z to 04:29:46Z; the evidence is `outbox/nba-ratings-source-20261209T042245Z.{txt,json}` (commit `95fa9b4a`).

**What it read.**

- **R1w, the Worker's own egress**, `GET /nba-stats/leaguedashplayerstats`, Season 2026-27, `PerMode=PerGame`, each parameter set once: Base minimal HTTP 520 in 40,928 ms; Base full HTTP 520 in 40,646 ms; Advanced minimal HTTP 520 in 40,864 ms; Advanced full HTTP 520 in 40,882 ms (the Worker answered at 04:27:42Z, 04:28:23Z, 04:29:03Z and 04:29:44Z). Each body is 22 bytes, "nba-stats returned 520", with `x-relay-error: nba-stats-520` and `x-field-source: stats.nba.com`. The relay's `relayFetch` forwards the upstream status and sets no timeout of its own (`src/cache-helpers.js`, lines 77 to 83 of the relay at `c3c01d4`), so the 520 is the status the Worker's own request to stats.nba.com received after about 41 s.
- **R1, a runner to stats.nba.com** with the relay's headers: 6 of 6 TimeoutError at 40 s (Base, Advanced and lineups, each with the full and the minimal set). With the first run's 6 of 6 that is 12 of 12 from a runner.
- **R3, BDL `season_averages`** for `season=2025` and `season=2026`: HTTP 200, 0 rows each.
- **R2, the clutch objects the Worker's cron writes:** both updated 2026-12-02T12:45:23Z, 159.6 h before the read.
- **R4, the board of 2026-12-08:** two games (BOS@ATL final, SA@MEM live), 20 players judged (top 5 per team). The client's BDL rule finds 0 of 20, because BDL has no rows. The stats.nba.com list was NOT READ.

**The rule as written.** The manifest's `listSource` is null. By amendment A2, rules 2, 3 and 4 are NOT MEASURED, the build item STOPs, and no other list is substituted. Premise P-A (the Worker answers the new path) is refuted: 4 of 4 attempts returned a status other than 200 and no result set. P-B to P-E (the minimal set is enough, the six-hour lifetime, the column names, the season honoured) were not reached; nothing was printed to read them against. Rule 5, the display scale, is not declared, because there is no distribution to declare it from.

**Coverage (Rule 91).** One request per parameter set, each at one moment; the one path `/leaguedashplayerstats`; Season 2026-27 only; one evening's two games on the board. It does not say the path never answers, why it did not, or anything about another endpoint, season or hour.

**What this does not change.** Test W (03:11Z) read a different path (`/leagueLeaders`), once, and the workflow printed the status and the first 400 bytes and no headers, so a cache hit is not excluded; its result stands as measured and says nothing about this path. The allow-list entry for `/leaguedashplayerstats` (relay `10ea449`) is live (the answer is a 520 from upstream, not the 403 the lineups path gets); the owner's OPEN 1 in ADR-006 is unanswered, and with no source answering it has nothing to gate yet.

## Amendment A3 (declared 2026-12-09 at about 04:40Z, before the run it governs)

A diagnostic, not a new judgment: it does not change A2's STOP. Rule 77 asks for the cause before an explanation, and the 520 has not been read against anything. One dispatch of `probe-url.yml` reads three URLs through the Worker once each (its curl waits at most 30 s, so a request the Worker holds for about 41 s reads there as "unreachable", and an answer inside 30 s reads with its status):

1. `/nba-stats/leaguedashteamstats?LeagueID=00&Season=2026-27&SeasonType=Regular+Season&PerMode=PerGame&MeasureType=Base`: an allow-listed team-level path of the same family (ADR-003 extension of June 10).
2. `/nba-stats/leaguedashplayerclutch?LeagueID=00&Season=2026-27&SeasonType=Regular+Season&PerMode=PerGame&MeasureType=Base`: an allow-listed player-level path of the same family.
3. `/nba-stats/leaguedashplayerstats?LeagueID=00&Season=2025-26&SeasonType=Regular+Season&PerMode=PerGame&MeasureType=Base`: the new path, last season.

**What each outcome means, written before the run.**

| outcome | reading |
|---|---|
| 1, 2 and 3 each answer HTTP 200 | the Worker reaches this family; the 520 belongs to the 2026-27 player list; the cause is not shown; the next step is the same list at another hour |
| 1 answers; 2 and 3 do not | the team-level path answers and the player-level paths do not, from the Worker, today |
| none answers | the Worker is not answered by stats.nba.com for this family at this moment; Test W's 200 stands as a different path at a different moment |
| any other mix | reported as measured, with no reading |

A 200 on 1 or 2 is read as "answered", not as "fresh": the run prints no cache header, and the client may have asked the same URL before.

## Result of Amendment A3, and Amendment A3b (declared 2026-12-09 at about 04:42Z, before the run it governs)

**A3's result** (`probe-url.yml` run 48229684757, head `77009c96`, step 04:36:02Z to 04:37:32Z). Each of the three URLs read "unreachable: curl: (28) Operation timed out after 30002 milliseconds with 0 bytes received": `leaguedashteamstats` 2026-27 Base; `leaguedashplayerclutch` 2026-27 Base; `leaguedashplayerstats` 2025-26 Base. Row "none answers" of the table above: the Worker is not answered by stats.nba.com for this family at this moment, and Test W's 200 stands as a different path at a different moment. **What it does not show:** the status each request would have ended with (curl stopped at 30 s; the Worker's own 520 came at about 41 s in the A2 run), and whether the probe could have seen an answer at all: A3 had no positive control, so three timeouts read the same if the Worker's route as a whole were slow at that moment. That is a defect in A3's design, found on reading its result, and A3b mends it.

**A3b.** One dispatch of `probe-url.yml`, two URLs, once each, read within the same minute:

1. `/nba-stats/leagueLeaders?LeagueID=00&PerMode=PerGame&Scope=S&Season=2026-27&SeasonType=Regular%20Season&StatCategory=BLK`: Test W's path and parameters with a category the client does not ask for (it asks for PTS, REB, AST and FG3M, `src/legacy/field.js` line 30243). The positive control: the one `/nba-stats` path that answered earlier.
2. `/nba-stats/leaguedashplayerstats?LeagueID=00&Season=2026-27&SeasonType=Regular+Season&PerMode=PerGame&MeasureType=Base`: the A2 minimal request again.

| outcome | reading |
|---|---|
| (1) answers HTTP 200 and (2) does not | the Worker reaches stats.nba.com for `leagueLeaders` and not for the `leaguedash*` family, now |
| (1) does not answer | the Worker's reach to the host is down or throttled at this moment for both; Test W's 200 was one moment (03:11Z); nothing here separates the two families |
| (1) and (2) both answer HTTP 200 | the 520s and timeouts of 04:22Z to 04:37Z were not persistent; the A2 driver is dispatched again at once for the full read |
| (1) answers with a non-200 status | reported as measured, with no reading |

A 200 on (1) is read as "answered", not as "fresh": no cache header is printed, and BLK is a category I found no caller for in this session's greps of the client and the relay, which is not proof that no earlier request used it.

## Result of Amendment A3b (read 2026-12-09 at about 04:41Z)

`probe-url.yml` run 48230182302 (dispatched 04:40:03Z, head `6e026fd0`), two URLs once each, in the same minute:

1. `/nba-stats/leagueLeaders?LeagueID=00&PerMode=PerGame&Scope=S&Season=2026-27&SeasonType=Regular%20Season&StatCategory=BLK`: **HTTP 200, 37,311 bytes.** The first 400 bytes, as the workflow printed them: `{"resource":"leagueleaders","parameters":{"LeagueID":"00","PerMode":"PerGame","StatCategory":"BLK","Season":"2026-27","SeasonType":"Regular Season","Scope":"S","ActiveFlag":null},"resultSet":{"name":"LeagueLeaders","headers":["PLAYER_ID","RANK","PLAYER","TEAM_`. The parameter echo names BLK and 2026-27.
2. `/nba-stats/leaguedashplayerstats?LeagueID=00&Season=2026-27&SeasonType=Regular+Season&PerMode=PerGame&MeasureType=Base`: "unreachable: curl: (28) Operation timed out after 30002 milliseconds with 0 bytes received".

**Reading, by the table declared before the run:** row 1. The Worker reaches stats.nba.com for `leagueLeaders` and not for the `leaguedash*` family, at 04:40Z. The positive control A3 lacked is present: the same route, the same minute, a stats.nba.com path that answered.

**Tally of what the Worker was asked, 04:27Z to 04:40Z, and what it answered.** `leaguedash*` family: 8 requests, none answered with a 200 (A2: four 520s after about 41 s; A3 and A3b: no answer within 30 s). Paths of the family: `leaguedashplayerstats` (2026-27 Base and Advanced, each with the minimal and the full set; 2025-26 Base; 2026-27 Base again), `leaguedashteamstats` and `leaguedashplayerclutch` (2026-27). `leagueLeaders`: the 2 requests this session made, both HTTP 200 (Test W at 03:11Z for STL; this run at 04:40Z for BLK).

**What it does not show.** Why: by endpoint, by colo, by request weight or by something else is not read; the one request of each kind that answered is not evidence of a cause. Whether the Worker's weekly clutch cron (a `leaguedash` endpoint, last written 2026-12-02T12:45:23Z, run from its own colo) still succeeds: the relay's scheduled handler fires it on Wednesdays at each `*/15` tick of UTC hour 12, outside June and July (12:00Z, 12:15Z, 12:30Z and 12:45Z; the 2026-12-02 write stamp 12:45:23Z is the last of that morning's four ticks), so the next ticks are 2026-12-09 12:00Z to 12:45Z, and this driver's R2 section reads the object's age afterwards. (An earlier wording of this sentence gave one tick at 12:45Z; corrected on reading the handler's gate, 2026-12-09 04:55Z.) **What it corrects in my own records:** the runner's 12 of 12 timeouts are all `leaguedash*` requests (R1 reads Base, Advanced and lineups only), so "a runner cannot reach stats.nba.com" (ADR-006, "Alternative paths not taken", and the client CC-CMD's premise R2) says more than was measured. What was measured is that a runner got no answer for the `leaguedash*` family, 12 of 12; no runner read of `leagueLeaders` has been made.

**What follows, without a decision being taken here.** The rule STOPs the build item as A2 declares. A path that answers today under an acceptance the owner already gave (ADR-003, `/leagueLeaders`) exists. Which columns it carries is UNMEASURED: the workflow printed 400 bytes of a 37,311-byte body and the header list stops at `"TEAM_`; no figure that could stand in for `PLUS_MINUS` is claimed (a `git grep` for `AST_TOV` and `"EFF"` over the three repositories' tracked files finds nothing, so no recorded column list contradicts or supports one). Reading the whole header list and the row count is one request. Whether any column of it can be Lineup Edge's quality figure is a product decision (the thresholds 0.5, 2, 4 and 8 were written for a per-game plus-minus) and the owner's.

## Amendment A5 (2026-12-09 about 13:50Z): the probe no longer reads the provider the quality figure came from

**The order, verbatim.** The owner wrote "Bdl api key has been invalid for around six months", and in the same turn "Or to put it more directly, don't use BDL for any process, item or feature". This probe was a process that read that provider (R3, and two drift expressions that read the client's code for it). It does not any more. Nothing in the declared rules depended on that arm: rule 1 reads `sections.stats.base.ok` and the clutch object's age, rules 2 to 4 read the stats.nba.com list through the Worker, rule 5 reads two distributions of that list, and amendment A2 reads the manifest's `listSource`. All of those are unchanged.

**What changed** (laboratory, `scripts/nba-ratings-source-probe.mjs`, its mutation harness and the workflow's header comment):

| removed | why it went with the provider |
|---|---|
| R3, the two requests to the relay's provider route | that is the read the order forbids |
| `qKeysOf` and self-test case C08, mutants M08 and M09 | the only function that built a name map from the provider's two-field records; M08 and M09 mutated its text, so they have nothing to mutate |
| drift expressions D1 and D2 | they confirmed that the client built that map from the provider's rows. D3 to D7 (the client's lookup rule and the box-score reading rule) stay, so the sentinel now reads "5 of 5 expressions" where it read "7 of 7". The ids are not renumbered: the earlier outputs and notes cite D1 to D7 |
| the provider's list size in the coverage line, the provider's join in R4, `M.sections.bdl`, `M.joins.bdl`, `coverage.bdlRows` | nothing reads them; the earlier manifests keep them as recorded |
| the first clause of the exit-2 rule (provider rows missing) | the rule now reads: no runner list, no Worker list and no box score read means exit 2 |

Premise P1 of the probe's header is retired, not rewritten. The probe's self-test is 30 of 30 (C08 removed, C26 and C27 edited) and its harness 48 of 48 (M08 and M09 removed). `strictKey`, which two client CC-CMDs cite by "line 103", is at line 96 of the file now; the function is the oracle, the line is not.

**The two armed re-reads.** Their procedure is unchanged. The first, `trig_01XT8uKMGJSLNYnqmQ6axMDR`, moved from 2026-12-09T13:35Z to 15:35Z at 13:25Z so that the probe that runs is this one (the stored prompt's step 1 dispatches the workflow, which ran R3 until this commit). The second, `trig_01YFmzvuGCy9ccqBCEuS174j` (2026-12-10T01:05Z), is not moved. Both land on a probe that makes no request to the provider.

**Proof** (`outbox/nba-ratings-source-probe-bdl-out-2026-12-09.txt`, with the three scripts it was made with): the whole driver run on fixtures with the network replaced, 10 requests recorded and none to the provider's route or host; 16 checks, all passing; five mutants of a copy of the probe (a provider request re-added at the start of `main`, D1 returned to the sentinel, the log naming R3 again, a `bdl` section back in the manifest, the relay prefix dropped from the list route) each turned the verifier red on the declared line.

**Coverage (Rule 91).** One designed game, ten designed players, a 12-row list, fixtures for every host. It proves that the edited driver runs to its end and asks for nothing from the provider. It does not prove that the live paths (stats.nba.com from a runner, the Worker's routes, raw.githubusercontent.com) behave: they run for the first time as re-read 1 of 2. A crash there is a defect to fix and re-dispatch, not a result. The repository-wide check that no process reads the provider again is its own task (jubilant-bassoon CC-CMD 2026-12-09-lineup-edge-quality-signal, section 13).

## Re-read 1 of 2 (2026-12-09, read about 15:45Z): the Worker answers `/leaguedashplayerstats` at 15:40Z; rules 1 to 4 applied as declared

**What ran.** `nba-ratings-source-probe`, run 48338343754, dispatched 15:35:58Z with `et_date=2026-12-08` on laboratory `ffd59e08` (the probe as amendment A5 left it, with no request to the provider). Evidence: `outbox/nba-ratings-source-20261209T153608Z.{txt,json}` (commit `7b8c6d23`). The manifest's `listSource` is `"relay"`, so by A2 rules 2 to 4 are read on the list the Worker served.

**What it read.**

- **R1w, the Worker's own egress, `GET /nba-stats/leaguedashplayerstats`**, Season 2026-27, `PerMode=PerGame`, each parameter set once, 15:40:25Z to 15:40:27Z (the response `date` headers): Base minimal HTTP 500 in 441 ms ("nba-stats returned 500", `x-relay-error: nba-stats-500`); Base full HTTP 200 in 978 ms, 148,858 bytes, 492 rows; Advanced minimal HTTP 500 in 373 ms; Advanced full HTTP 200 in 1,077 ms, 188,097 bytes, 492 rows. Both 200 answers carry `cache-control: public, max-age=21600`, `x-cache-ttl: 21600` and `x-field-proxy: relay-nba-stats`. No header marks either answer a cache hit or a miss (no `cf-cache-status`, no `age`).
- **R2, the clutch objects the Worker's cron writes:** both `updated` 2026-12-09T12:45:22.896Z, 2.8 h before the read (they read 2026-12-02T12:45:23Z, 159.6 h, in the A2 run). 30 teams in the regular object, 15 in the playoffs object.
- **R1, a runner to stats.nba.com** with the relay's headers: 6 of 6 TimeoutError at 40 s (Base, Advanced and lineups, each with the full and the minimal set). With the two earlier runs that is 18 of 18 from a runner, all of them `leaguedash*` requests.
- **R4, the board of 2026-12-08:** two games (BOS@ATL final, SA@MEM final), 20 players judged (top 5 per team). `joins.nba`: n 20, exact 20, lastConfirmed 0, lastDiffers 0, lastUnconfirmed 0, missed 0, absent 0. The drift sentinel reads CLEAN, 5 of 5 expressions found once in `field.js` at main (sha256 `fe3d33f1e9ae`).

**The rules, applied as written (listSource `"relay"`).**

1. **Reach: holds, the Worker half only.** `sections.stats.base.ok` is false (the runner half did not hold); `sections.r2` has `ageHours` 2.8 (48 or less). The rule's own sentence maps "Worker only" to "a Worker cron step writes it"; this note builds nothing.
2. **Season: holds.** `sections.relay.baseDist.playersGp10` 368 (300 or more), `gpMax` 25 (82 or less); the body echoes Season "2026-27".
3. **Coverage: holds.** n 20 (10 or more); strict coverage is (20 - 0 - 0) / 20 = 1.00, against the declared 0.90.
4. **Wrong player: `lastDiffers` is 0.** The last-token fallback is not dropped on this evidence; `lastUnconfirmed` is 0, so there is no name to read one by one.
5. **Not declared here.** The two printed distributions among players with 10 or more games: Base PLUS_MINUS per game n 368, min -9.6, median -0.4, max 15.8, mean -0.09; Advanced NET_RATING per 100 possessions n 368, min -31, median -0.75, max 25.6, mean -0.97. The scale and the thresholds 0.5, 2, 4 and 8 stay as the CC-CMD's Task 4 leaves them.

**Amendment A2's premises (Rule 100), read.** P-A (the Worker answers the new path) holds: HTTP 200 with a result set for both measures; it was refuted by four 520s at 04:27Z to 04:29Z. P-B (the minimal set is enough) is refuted: it answered HTTP 500 for both measures; the full set is the one that answers. P-C (a six-hour lifetime): both 200 answers state it in two headers; whether either was a cache hit is not shown. P-D: PLAYER_NAME, GP, MIN, PLUS_MINUS (Base) and NET_RATING (Advanced) are in the printed header lists. P-E: Season echoed "2026-27", `gpMax` 25.

**What this reads on the client CC-CMD's gates (read, not decided).** Gate 3, "the Worker answers `leaguedashplayerstats`": answered at 15:40:26Z and 15:40:27Z. Gate 4, "rules 2 to 4 pass on the real list and rule 5 is declared": rules 2 to 4 pass on one evening's list; rule 5 is not declared, so gate 4 is not met. Gate 1, the owner's answer to ADR-006 OPEN 1: unanswered. Tasks 5 to 7 stay STAGED. The gate record goes into the client CC-CMD in its next docs push.

**Coverage (Rule 91).** One request per parameter set, each at one moment (15:40:25Z to 15:40:27Z); the one path `/leaguedashplayerstats`; Season 2026-27 only. `n` is one evening's top five per team in two games (20 players), so coverage 1.00 is that evening's, not the season's. A 200 is read as "answered", not "fresh". It does not show why four 520s (04:27Z to 04:29Z) and the A3 and A3b timeouts (04:36Z to 04:40Z) became two 200s eleven hours later: the hour, the colo, the load and stats.nba.com's side are all unmeasured. R2's stamp shows that the 12:45Z tick wrote; the earlier three ticks' writes are overwritten and cannot be told apart. The second re-read (`trig_01YFmzvuGCy9ccqBCEuS174j`, 2026-12-10T01:05Z) stays armed. No allow-list change, no client build and no other source was touched. Rule 45 (whether stats.nba.com may be used for this) stays flagged for human review; the owner's "accept the risk" is recorded above and is not read here as an answer to ADR-006 OPEN 1.

## Re-read 2 of 2 (2026-12-10, read about 01:20Z): the Worker answers `/leaguedashplayerstats` at 01:18Z; the board of 2026-12-09 lists no NBA game, so rules 3 and 4 are NOT JUDGED

**What ran.** `nba-ratings-source-probe`, run 48446601158, dispatched 01:13:44Z with `et_date=2026-12-09` on laboratory `b5483946` (the probe as amendment A5 left it, with no request to the provider). It finished at 01:18:22Z, 4 min 37 s after it was queued. Evidence: `outbox/nba-ratings-source-20261210T011357Z.{txt,json}` (commit `70124f1f`). The manifest's `listSource` is `"relay"`, so by A2 rules 2 to 4 are read on the list the Worker served; the STOP of the A2 run (`listSource` null) does not recur.

**What it read.**

- **R1w, the Worker's own egress, `GET /nba-stats/leaguedashplayerstats`**, Season 2026-27, `PerMode=PerGame`, each parameter set once, 01:18:13Z to 01:18:15Z (the response `date` headers; R1's six 40 s timeouts run first, which is why they sit four minutes after the probe's start): Base minimal HTTP 500 in 444 ms (`nba-stats returned 500`, `x-relay-error: nba-stats-500`); Base full HTTP 200 in 889 ms, 148,859 bytes, 492 rows; Advanced minimal HTTP 500 in 413 ms; Advanced full HTTP 200 in 1,111 ms, 188,098 bytes, 492 rows. Both 200 answers carry `cache-control: public, max-age=21600`, `x-cache-ttl: 21600` and `x-field-proxy: relay-nba-stats`; neither carries `cf-cache-status` or `age`.
- **R2, the clutch objects the Worker's cron writes:** both `updated` 2026-12-09T12:45:22.896Z, 12.5 h before the read. Re-read 1 read the same stamp at 2.8 h, so no write happened between the two reads. 30 teams in the regular object, 15 in the playoffs object.
- **R1, a runner to stats.nba.com** with the relay's headers: 6 of 6 TimeoutError at 40 s (Base, Advanced and lineups, each with the full and the minimal set). Four probe runs (02:59Z, 04:22Z, 15:36Z, 01:13Z) have each made those six requests: 24 of 24 timeouts, 0 answers, all `leaguedash*` requests (counted from the four committed R1 sections).
- **R4, the board of 2026-12-09:** `GET /v2/games?sport=nba&date=2026-12-09` answered HTTP 200 with 0 NBA games, so no box score was read and 0 players were judged (`joins.nba` n 0). The drift sentinel reads CLEAN, 5 of 5 expressions found once in `field.js` at main (sha256 `fe3d33f1e9ae`, the same as re-read 1).
- **The lists.** Base: 492 players, largest GP 25, 368 players with 10 or more games; PLUS_MINUS per game among them n 368, min -9.6, median -0.4, max 15.8, mean -0.09. Advanced: 492 players; NET_RATING per 100 possessions n 368, min -31, median -0.75, max 25.6, mean -0.97. Every one of those numbers equals re-read 1's. The bodies are not the same bytes (148,859 against 148,858; 188,098 against 188,097); what the one byte is was not read.

**The rules, applied as written (`listSource` "relay").**

1. **Reach: holds, the Worker half only,** as in re-read 1. `sections.stats.base.ok` is false (the runner half did not hold); `sections.r2` has `ageHours` 12.5 (48 or less). This note builds nothing.
2. **Season: holds.** `baseDist.playersGp10` 368 (300 or more), `gpMax` 25 (82 or less); the body echoes Season "2026-27".
3. **Coverage: NOT JUDGED.** `n` is 0 and the rule needs 10 or more; it says an `n` below 10 "is NOT JUDGED and is run again on a bigger slate". Not run again here (see Coverage).
4. **Wrong player: NOT JUDGED.** `lastDiffers` and `lastUnconfirmed` are 0 over no players. Re-read 1 judged both on 20 players (0 and 0).
5. **Not declared here.** The distributions above are printed; the scale and the thresholds stay as the CC-CMD's Task 4 leaves them.

**Do the two re-reads agree?** On the Worker, yes. All four requests gave the same status both times (the minimal sets 500, the full sets 200), within 0.1 s of each other: Base minimal 441 and 444 ms, Base full 978 and 889 ms, Advanced minimal 373 and 413 ms, Advanced full 1,077 and 1,111 ms. The R2 stamp, the runner's timeouts (6 of 6), the Season echo, the counts and the distributions are the same. They differ on R4 only: re-read 1 joined 20 players on the board of 2026-12-08, and this one had no game to join. Across the two re-reads the Worker answered the full parameter set 4 of 4 times (HTTP 200) and the minimal set 0 of 4 (HTTP 500); no request returned HTTP 520, which the Worker returned four times at 04:27Z to 04:29Z.

**What this reads on the client CC-CMD's gates (read, not decided).** Gate 3, "the Worker answers `leaguedashplayerstats`": answered at 15:40Z and again at 01:18Z. Gate 4, "rules 2 to 4 pass on the real list and rule 5 is declared": rule 2 passes again; rules 3 and 4 passed on one evening's list at re-read 1 (n 20) and were not judged now; rule 5 is not declared, so gate 4 is not met. Gate 1, the owner's answer to ADR-006 OPEN 1: unanswered. Tasks 5 to 7 stay STAGED.

**The premise of this re-read, and what it did not test.** The armed prompt called the 12-09 slate "in play at this hour". The board the probe read lists no NBA game for that ET date, and amendment A2's own dispatch line (04:17Z) had already said the default date "rolls to 2026-12-09 at 05:00Z with no game on it". The premise was mine; the board the probe read contradicts it. The read was made at 20:18 ET with no NBA game on the board. Both re-reads were made with every game on the boards the probe read final or absent (re-read 1: 2026-12-08, two games, both final; re-read 2: 2026-12-09, none), so neither tests whether the Worker answers during games. The four 520s were read at 04:27Z to 04:29Z, minutes after A2's note had MEM-SA in play (04:08Z).

**Coverage (Rule 91).** One request per parameter set, each at one moment (01:18:13Z to 01:18:15Z); the one path `/leaguedashplayerstats`; Season 2026-27 only. `n` is 0, so the join is not re-measured: rules 3 and 4 stand as re-read 1 judged them, on 20 players. A 200 is read as "answered", not "fresh": there is no `cf-cache-status` and no `age` header, so whether either answer was a cache hit is not shown. Whether the lists changed between the two reads is not shown (equal distributions, one byte apart each). The empty board comes from the relay's own `/v2/games`; no independent schedule was read (one attempt to read ESPN's NBA scoreboard from the sandbox was refused by the network policy, 3 of 3 requests, and no other host was tried). Not done: the declared remedy for an `n` below 10, a run on a bigger slate. The armed prompt says to do nothing else, and the build that rules 3 and 4 gate is STAGED behind gates 1 and 4, which this read does not move. A read with a game in play needs a date whose board lists one; that is one dispatch, about five minutes of runner time. No allow-list change, no client build and no other source was touched. Rule 45 (whether stats.nba.com may be used for this) stays flagged for human review; the owner's "accept the risk" is recorded above and is not read here as an answer to ADR-006 OPEN 1.
