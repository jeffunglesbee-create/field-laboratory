# NBA ratings source probe: Task 0 of the Lineup Edge quality-signal CC-CMD (2026-12-09)

**Status.** The probe is built and proven on designed cases. It has read nothing yet. This note is committed BEFORE the first run, so the decision rule below is dated before any result exists. The run's evidence is committed by its workflow as `outbox/nba-ratings-source-<stamp>.txt` and `.json` and is read in a follow-up note.

## What this commit adds

| file | what it is |
|---|---|
| `scripts/nba-ratings-source-probe.mjs` | pure functions (name keys, the client's match rule copied from `field.js`, a strict join, a drift sentinel) and a driver that reads five sources |
| `scripts/mutate-nba-ratings-source-probe.mjs` | 40 mutants, each with a declared red set, anchors asserted unique and applied |
| `.github/workflows/nba-ratings-source-probe.yml` | dispatch only: self-test and mutation first, then the reads, then the evidence commit |
| `outbox/nba-ratings-source-probe-selftest-2026-12-09.txt` | `self-test: 27/27` |
| `outbox/nba-ratings-source-probe-mutation-2026-12-09.txt` | `40 of 40 mutations caught`; 27 of 27 cases turned red by at least one mutant |

Nothing in production changes. The probe reads three stats.nba.com endpoints from a runner (each with the relay's full parameter set, then a minimal one if that fails), the relay's `/bdl` and `/nba-clutch` routes, tonight's board and each box score on it, and the client's `field.js` for the drift check.

## Owner decision, recorded verbatim

2026-12-09, in answer to the Rule 45 gate: **"NBA stats, accept the risk."**

This is the mechanism ADR-003 already used on 2026-06-01 and for the 2026-06-10 extension (field-relay-nba `src/index.js` comment at lines 335 to 341 and 356). I make no legal assessment of NBA.com's terms (relay Rule 45). The conditions that comment carries stay in force: attribution to NBA.com wherever the data is displayed; the terms restrict use to "legitimate news reporting or private, non-commercial purposes"; the USPTO commercial transition is a re-evaluation trigger. I read the decision as covering `leaguedashplayerstats` and `leaguedashlineups`. The lineups half stays behind the measurement below.

## The owner's note, claim by claim (each read from source, 2026-12-09)

| claim in the note | what the source says |
|---|---|
| Lineup Edge "already gets live on-court players and live stint plusMinusPoints from NBA CDN" | Not any more. Client `4d56897` (SW `2026-12-08e`) removed the CDN box-score path. The on-court list waits on the U0 to U3 read (relay `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`), and the stint figure is retired by the Rule 42 decision of 2026-12-08 |
| "the only thing it calls BDL for is fetchBDLSeasonAverages ... ~100 players" | True. Client `src/legacy/field.js` line 29586 (`fetchBDLSeasonAverages`); the request at line 29600 is `season_averages?season=2025&per_page=100`. The relay answered that route tier-gated (`x-relay-tier-gated: 1`, `tier_required: GOAT`, measured 2026-12-08T19:58:11Z, client `outbox/cc-session-2026-12-08-venue-line-wait.md`), so the list the client receives is empty. R3 below reads it again |
| "stats.nba.com ... already wired and proven 200 from your relay Worker" | Wired: yes (`src/nba-clutch-r2.js` line 44; allow-list at `src/index.js` line 354). Proven 200 from the Worker: two statements in the repo disagree. `src/nba-clutch-r2.js` line 16 says "returns 200 from Workers Plus IPs"; `src/index.js` line 20574 says "returns 520 from CF Workers". The second belongs to a design that read files committed under `outbox/nba/` in the client repo, and that directory is absent from the client checkout (`ls` and `git log -- outbox/nba` both print nothing). I did not measure the Worker's egress; R2 below reads the age of the Worker's last write |
| the two endpoints can use the existing relay route | No. `NBA_STATS_ALLOWED_PATHS` (`src/index.js` line 354) lists five paths and neither is one of them; the code's own comment (line 341) says another endpoint needs a new Rule 45 review. The 2026-12-09 decision is that review's answer |
| "the exact R2 pattern you already run for nba-clutch" | That job hardcodes `Season: '2025-26'` (`src/nba-clutch-r2.js` line 44) and writes under `nba/2026/` (line 110); its own comment at lines 94 to 99 admits the hardcode. In December 2026 that is last season. The new job derives the season from the date and does not copy this |
| "all ~450+ players instead of 100" | Plausible and unmeasured. More rows make the client's name rule worse before they make it better: `computeQuality` (`field.js` line 37182) takes the exact lowercased name, else the FIRST key that ends with the last token, so with ~450 names a shared surname picks whichever comes first. R4 counts how often |

## Declared decision rule (written 2026-12-09 02:54Z, before the first run)

The run's numbers decide; the reading is not chosen after they are seen. Fields are the manifest's. `n` is the number of players read from tonight's box scores (R4). Strict coverage is `(n - lastUnconfirmed - absent) / n` for `joins.nba`.

1. **Reach.** The list can be a source only if `sections.stats.base.ok` is true with at least 400 rows (this runner reaches stats.nba.com), or a clutch object in `sections.r2` has `ageHours` of 48 or less (the Worker's cron wrote it lately). Neither: STOP. There is no source for this signal, the report says so, and no fallback is built. Which half held decides the build: runner only means a scheduled Actions job writes the R2 object; Worker only means a Worker cron step writes it; both means the Worker (no new credential).
2. **Season.** `sections.stats.baseDist.playersGp10` of 300 or more and `gpMax` of 82 or less. Otherwise the list is rejected and the report names the number that failed.
3. **Coverage.** Strict coverage of 0.90 or more on the NBA list, with `n` of 10 or more. An `n` below 10 is NOT JUDGED and is run again on a bigger slate. The 0.90 is a declared bar (nine of a game's ten players), not a derived figure.
4. **Wrong player.** `joins.nba.lastDiffers` above 0 means the build drops the last-token fallback and joins on the strict key alone. The `lastUnconfirmed` names (keyed by ESPN's display name in `joins.perTeam`) are read one by one before the fallback is judged.
5. **Not decided here.** The display scale (per-game PLUS_MINUS against NET_RATING, and the thresholds 0.5, 2, 4 and 8 that were written for BDL's per-game figure) is declared in the CC-CMD before the client build, from the two printed distributions. The 5-man piece is not decided here either: R5 counts lineup minutes and measures no join between a lineup and the five players a page reads, so that piece needs its own probe.

## What it commits

Counts, distributions, header lists, and per-player join outcomes keyed by ESPN's own display name. No per-player NBA statistic is written to the repository (the relay's note on this source records terms that restrict redistribution; whether anything beyond measurement is covered is the owner's decision, and this probe does not make it).

## Not covered (Rule 91)

- The driver (network reads, parameter sets, log, manifest) is run by no mutant. Its first run is its first test; a crash shows as a red workflow and is fixed, not rationalised.
- R4 is ONE evening's rosters: the top five by minutes at the moment of the read, from the games on that night's board. A coverage of 0.90 on one night is a sample, not a rate.
- R1 is one egress at one moment. A 200 for this runner says nothing about the Worker, and a Worker object that is fresh can still hold last season's rows (the job hardcodes `2025-26`); `gpMax` is printed for that reason.
- The drift sentinel confirms seven expressions of the client file (D1 to D7) and says nothing about the rest of `fetchRosterAdvantage`.
- The strict join compares normalised names. Two different players with one normalised name would join as one, and the probe reads no player ids.
- It does not measure the display scale, the thresholds, or the rendered page.

## Done condition for the probe's first run (Rule 89)

A committed `outbox/nba-ratings-source-<stamp>.json` whose `coverage.drift` starts with `CLEAN` and whose `coverage.playersJudged` is 10 or more, from which rule 1 to 4 above can each be read as met or not met. Or the line NOT JUDGED with its reason printed, in which case the run is repeated. Dispatch: `gh api -X POST repos/jeffunglesbee-create/field-laboratory/actions/workflows/nba-ratings-source-probe.yml/dispatches -f ref=main` (default ET date; the board's date rolls at 05:00Z).

## Correction, appended 2026-12-09 about 03:45Z (three sentences above went past what the sources show)

1. "in answer to the Rule 45 gate" (section "Owner decision, recorded verbatim"). The session log shows no Rule 45 question put to the owner before the reply. The reply "NBA stats, accept the risk." followed the owner's own note (queued 2026-12-09T02:25:59Z), which proposed the stats.nba.com endpoints. field-relay-nba `outbox/ADR-006-nba-stats-player-averages-2026-12-09.md`, section HOW IT WAS REACHED, lists the chat lines in between and the words searched for.
2. "This is the mechanism ADR-003 already used on 2026-06-01 and for the 2026-06-10 extension." For 2026-06-01 it holds (ADR-003 records the owner's "A1" decision). For the extension, the relay's code comment says "ADR-003 Rule 45 extension approved June 10 2026" and the 2026-11-26 precedents search found no record of how it was approved (`outbox/precedents-source-clearance-2026-11-26.md` in field-relay-nba). So the mechanism is not shown to have been used there.
3. "I read the decision as covering `leaguedashplayerstats` and `leaguedashlineups`." That is my reading and nothing the owner wrote: the reply names no endpoint. ADR-006 narrows it to `leaguedashplayerstats` and asks the owner to confirm (its OPEN 1).

Nothing else in this note changes: the declared rule, its dating (02:54Z, before the first run) and the reads stand as committed in `085650f1`.
