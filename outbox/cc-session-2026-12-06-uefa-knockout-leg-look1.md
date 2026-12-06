# Session Record: `uefa-knockout-leg-v1` Look 1 (CONTINUE), Look 2 (BUILD)

- Date: 2026-12-06
- Repo: `field-laboratory`
- Scope: this entry; `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (addendum); the Look 2 inputs (below, not yet captured when this is written).
- Authority: the owner's "for pre-registering, go with Claude's best recommendations and explain what they are" and the order of work recorded in `outbox/cc-session-2026-12-06-uefa-knockout-leg-prereg.md`. No ESPN request is made by anything in this entry. No Drive upload was dispatched.
- CC-CMD: `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (BUILD-ON-A). Its "Not in scope: knockout-tie forecasts" STANDS: the verdict below is not BUILD.

## Look 1: the verdict is CONTINUE TO LOOK 2

Run `47594299818` (`workflow_dispatch`, `.github/workflows/uefa-knockout-leg-run.yml`, a runner, checkout `3ac562b2`), result and log committed by the workflow in `60a796c6`
(`outbox/uefa-knockout-leg-look1-result-2026-12-06.json`, `outbox/uefa-knockout-leg-look1-log-2026-12-06.txt`). The RULE block read at that checkout hashes to `fd66e808...04c9`, equal to the hash in the commit that fixed it (`38a97ae2`).

**G3: 13 of 13 checks passed** (a1 to a5, b1 to b4, c, d, e, f), none repaired, 0 stops. The independent recomputation agreed on 7 numbers within 1e-9.

| gating candidate U (`uefa-table-v1`) | value |
|---|---|
| legs scored | 132 legs in 66 ties (the three finals apart) |
| Brier, U against the base rate | 0.616970 against 0.630498 (mean D -0.013528) |
| tie-clustered paired z | **-1.167695** (iid z -1.160580); the Look 1 bar is -2.241402728, so the bar is not met |
| cell Leg 1 / Leg 2 (plain paired z) | -1.947796 (n 66) / +0.083443 (n 66) |
| home-win slope | 1.585936 +/- 0.594467 (within 1.96 SE of 1: 0.585936 against 1.165) |
| log loss U / base | 1.021086 / 1.036663 |
| observed shares H, D, A | 0.462121, 0.166667, 0.371212 |
| U mean predicted H, D, A | 0.539008, 0.180000, 0.280992 |

Reported, not gating (`scoreline-poisson-v1`, S): Brier 0.606113; clustered z -1.454688; cells Leg 1 -1.719812, Leg 2 -0.116805; slope 1.341992 +/- 0.460740. S is the better of the two on these 132 legs; that is a report. A rule that gated on S would be a NEW decision with new matches to read (the rule's "no further look" clause), and is not made here.

Per competition, Brier U / S / base: Champions (7) 0.573254 / 0.564619 / 0.606411 (n 44); Europa (8) 0.630155 / 0.625137 / 0.642541 (n 44); Conference (83) 0.647502 / 0.628582 / 0.642541 (n 44). Per stage: playoff-round 0.629724 / 0.596518 / 0.655896 (n 48); round-of-16 0.635062 / 0.627613 / 0.636843 (n 48); quarterfinals 0.582217 / 0.590734 / 0.613339 (n 24); semifinals 0.563093 / 0.589251 / 0.537841 (n 12). Finals (3, apart): U Briers 0.709518, 0.403720, 1.009611.

What the numbers do and do not say. The mean difference is -0.0135 against the cross-validation's -0.0316 that the rule's power paragraph assumed, so the effect so far is a bit under half of the size the power figure presumed; at 132 legs that is expected and the rule disclosed it (about 30% to clear this bar). Calibration (G2) is within tolerance now and has wide error (SE 0.59). Leg 1 carries the whole gain (z -1.95) and Leg 2 none (+0.08); the rule's cells are G1 gates for "no cell clearly worse", so Leg 2 at +0.08 passes G1 (<= +1.0). None of these is a verdict: Look 1's only outcomes were BUILD, DO NOT BUILD, or continue, and the bar was not met.

## Look 2: what has been done, and one disclosure the rule does not carry

**The 2024-25 request lists, derived with no network call.** `outbox/forecast-uefa-data-2024-25-2026-11-28.json` (531 ESPN-derived rows, committed 2026-11-28, read here as a file) gives each row a `date` and a `start_time`. Command: for every row, `start_time.slice(0,10) === date`: **0 of 531 differ**, so the BSD `event_date` (UTC) and the list date agree by construction. Distinct (league, date) pairs: **38 league-phase** (396 rows: 144, 144, 108) and **35 knockout** (135 rows: 45, 45, 45), **73 requests**; the busiest pair holds 18 rows (BSD pages at 50). The pairs are inputs to a capture; the capture compares each pair's BSD count with these rows and goes red on a difference.

**Request budget (Rule 78; the rule says to measure it first). What is known, with dates.** Measured by `field-relay-nba` `outbox/bsd-request-budget-latest.json` (2026-10-29, one free-tier token, one runner IP): 6 calls, 23 header names, **no rate-limit header of any name**; the allowance cannot be read. Claims, not measurements, that disagree (same record): free "7,500 per day"; a tile "100 req/day"; "10 requests/second per IP, with burst". The relay's own steady demand is not counted (the relay's own comment, `src/index.js` near the 2026-08-02 cron gate: "No documented BSD_API_TOKEN rate limit exists anywhere in this repo"), and it spends up to 12 uncached `/events/live/` calls an hour year-round. **Bound chosen for Look 2:** 73 requests in one run, sequential, 1000 ms apart (about 1 request a second, one tenth of the per-second figure), no retry, and the run STOPS at the first answer that is not HTTP 200 (the relay's own 2026-10-29 design: stop on the first 429). 73 is about 1% of the 7,500 claim and 73% of the "100" claim; the relay's own cron spend (up to 288 calls a day) already exceeds 100 a day without a recorded failure, which is an inference and not a measurement of the allowance. The only other BSD reads this session were 32 (league-phase capture, 2026-12-06 01:28Z, all 200) and 37 (knockout capture, 2026-12-05, all 200), at 400 ms spacing.

**A disclosure that is NOT in the rule's frozen text (written before any 2024-25 bundle is scored).** To test the premise "BSD serves 2024-25 by (league, date)" (Rule 100), two requests were made with `probe_relay_route` (`/bsd/events/by-date?date=2024-09-17&league_id=7` and `?date=2025-02-11&league_id=7`), and the tool printed each body in full, scores included. The probe answered the premise (status 200; `season_id` 267; stages `league-phase` and `playoff-round`; counts 6 and 4, equal to the ESPN-derived rows for those two pairs; `event_date` equal to the ESPN `start_time`), and it showed outcomes the rule's list does not name. The probe should have counted and not printed; the capture workflow prints counts only. **Newly displayed 2024-25 knockout legs (outcomes of the test):** events 304610, 304611, 304612 (the playoff first legs Brest-PSG, Sporting-Dortmund, Juventus-PSV) and, through the `head_to_head` copies in those bodies, 304622, 304623, 304624 (their second legs). With the rule's own ten (304580, 304613 to 304621) **all sixteen legs of the eight Champions League playoff ties of 2024-25 were displayed: 16 of the 132 legs of Look 2's 2024-25 half**, not 10. Newly displayed league-phase results (inputs, not outcomes): the six matchday-1 Champions League matches of 2024-09-17 (ids 304436 to 304441). No model was run on any leg. Nothing is excluded for having been seen, as in the rule: the models are frozen and no design choice used a result. The verdict at Look 2 is to be discounted by these 16, in addition to the rule's own list.

**What was changed to make the capture safe (committed with the workflow, before any 2024-25 request).** `scripts/uefa-knockout-bsd-capture.mjs` gained two flags, both off by default so the two 2025-26 captures behave as they did: `KO_STOP_ON_NOT_OK=1` (the run stops at the first request that did not answer 200, reads no further pair, and names how many pairs it did not read as a problem) and `KO_NO_OUTCOME_COUNTS=1` (the printed summary leaves out `ninetyResults`, the 90-minute H/D/A counts, so the run's log does not preview the outcomes the rule has not scored; the bundle file keeps them and the Look 2 tooling reads them). Their tests are in `scripts/uefa-knockout-bsd-capture-check/check.mjs`: five new stub-server assertions (without the stop flag a failure still reads all 3 pairs; with it exactly 1 request is made and the stop is named; with it and no failure all 3 are read; the quiet flag drops the counts from the print and not from the file) and six new deliberate breaks (flag ignored, flag stops on any request, stop not reported, flag always on, quiet ignored, quiet always on). Run: **22 of 22 breaks CAUGHT**, baseline green first, exit 0 (the capture script's own `--self-test` passes). The workflow runs that harness as its first step.

## The 2024-25 inputs, read (BSD only, no ESPN request)

Workflow `uefa-2024-25-bsd-capture.yml` on `3b6ce513`, run `47595215708` (`workflow_dispatch`, 2026-12-06 01:51:25Z to 01:53:25Z), success: the harness step green, both captures green, "Fail the run if a capture was red" skipped.

| item | league phase | knockout |
|---|---|---|
| data commit | `e4e3b42c` | `24fbf526` |
| bundle | `data/uefa-league-phase-bsd-2024-25.json` | `data/uefa-knockout-bsd-2024-25.json` |
| sha256 (message record equals the file read) | `2af98ca4d092b9fb5552462f4c24e42cc65db37e7ca6d3487dd2a2d570fc03cb` | `7f564f3ad089730a94d4fd0e3896eb1476be61b9f6c61132aca6519987adc115` |
| bytes | 227167 | 82956 |
| requests | 38 (38 answered 200, 0 not ok, 0 unreadable, 0 paged) | 35 (35 answered 200, 0 not ok, 0 unreadable, 0 paged) |
| events against the ESPN-derived rows | 396 of 396; per league 144 / 144 / 108 | 135 of 135; 45 per league; stages 16 / 16 / 8 / 4 / 1 in each |
| `complete`, `problems` | true, [] | true, [] |
| structure | all finished; 0 extra-time events | 66 second legs, first leg in the bundle 66 of 66, teams swapped 66 of 66; the 90-minute rule (row + extra time = the `head_to_head` copy) held on 135 of 135 events and on 15 of 15 extra-time events; 6 shootouts |
| season ids | league 7: 267, league 8: 482, league 83: 1608 (2025-26: 268, 280, 1607) | the same |

The total of requests this session on BSD: 2 probe requests (above), 73 here, 32 on the league-phase capture of 2025-26, 37 on the knockout capture of 2025-26; every one answered 200. The runner log of the capture was read for the word `ninetyResults` in the capture output: 0 times as a printed key (it occurs only in the harness's own test labels), so the quiet flag held on the runner. **What was read of the new bundles:** only the structural summary above (counts, stages, shootouts, extra-time events, season ids), never a 90-minute result. The extra-time and shootout counts (15 and 6) are structural, but they are information about the 2024-25 ties and are disclosed here as having been read. No model number exists for any 2024-25 leg.

## Look 2 tooling (committed before the run, each leaving the RULE block alone)

- `scripts/uefa-knockout-leg-run.mjs`: `integrityChecksLook2` (the 12 checks a1 to e of Look 1 for the 2025-26 pair, the a, b and c checks again for the 2024-25 pair with ids suffixed `@2024-25`, `d` and `e` once, and three new checks: `g` every league has one season id in each season's bundles and the two seasons differ, `h` no event id is in both knockout bundles, `i` Look 1's committed record says CONTINUE TO LOOK 2, was not a stop, and names this rule block), `runLook2` (the independent agreement `f` is made once, on the pooled result; it pools the 2025-26 legs and then the 2024-25 legs, runs the independent recomputation on both seasons, applies the rule's `decide(2, ...)`), `expect2024` (the 2024-25 knockout bundle's sha256 and byte count are held to what its data commit recorded, because the rule could not pin a bundle that did not exist), a command line for `--look 2`, and a shared `printReport` that also prints each season alone (reported, not gating). The e check now counts the accounted files from the expectations (6 for Look 1, 9 for Look 2: the four tooling files, four bundles, Look 1's record).
- `scripts/check-uefa-knockout-leg.mjs`: `ctxFor2`, 39 new checks (the Look 2 G3 baseline and its 25 check ids; 27 injected faults, at least one per check; a pooled differential of the scorer against the independent recomputation on 20 pairs of synthetic seasons, 36 legs in 18 ties each, 10 numbers each for U and S; the stop counts; the `recordOf` reader) and 18 new deliberate breaks. **Result: PART 1 106 PASS, 0 FAIL; PART 2 63 of 63 breaks CAUGHT** (was 67 and 45), each of the 18 new ones caught by the check written for it (read from the output, one by one). Nothing covers the command line of `--look 2` itself: it was exercised once, on the REAL bundles, as a G3-only pre-check (below).
- `.github/workflows/uefa-knockout-leg-look2.yml`: dispatch only, full history, runs the harness first, then Look 2, commits the result and log to `outbox/uefa-knockout-leg-look2-*-2026-12-06.*` even when stopped.

**A G3 pre-check on the real bundles, locally, before the run.** `node scripts/uefa-knockout-leg-run.mjs --look 2 --out <scratch>` printed every check and stopped (it is not on a runner, one tooling file was modified in the working tree and the newest bundle's last commit was the checkout): **24 of 25 checks PASS; the one FAIL is `e`, by design here** (`f`, the independent agreement, is not reached on a stop), and nothing outcome-bearing was computed (a stop carries none). Every check on the 2024-25 pair passed on the real data (a1 to a5, b1 to b4, c), and so did g (season ids 268 / 267, 280 / 482, 1607 / 1608), h (135 and 135 ids, none shared) and i. This is not a run of Look 2 and does not count as a stop of it; it is stated so that a stop on the runner is not read as the first sight of the real data.

## Order of work from here (each step names its done condition)

| step | done condition (an artifact) | state |
|---|---|---|
| this entry and the CC-CMD addendum, committed | on `origin/main`; docs only | done (`f9cbe4a5` / `20aa1a4a`) |
| 2024-25 capture, BSD only, 73 requests, a stop on the first non-200 | both bundles committed, `complete: true`, `problems: []`, record lines in the data commits | done (run `47595215708`) |
| Look 2 tooling, committed BEFORE the run | `node scripts/check-uefa-knockout-leg.mjs`: PART 1 all PASS and every break CAUGHT; runner `verify` green | done: `054a615d`; runner `verify` run `47595786919` success (all 7 jobs success: push-lands, browser-gate, claim-sweep, patent-watch, verify, drama-backfill, weather-availability), `guards` run `47595787048` success |
| a commit after the tooling and the workflow (G3 (e) needs the checkout later than every file) | a later `origin/main` commit | done: bot commits `ffdfdec5` and `602a907b` landed after `054a615d`; this entry's commit follows them |
| Look 2, once, on a runner | `outbox/uefa-knockout-leg-look2-result-2026-12-06.json` and its log; the rule's `decide(2, ...)` verdict | done: run `47596753246`, checkout `9b7e2301`, verdict **BUILD** (below) |

## Look 2: the verdict is BUILD

Run `47596753246` (`workflow_dispatch`, `.github/workflows/uefa-knockout-leg-look2.yml`, a runner, checkout `9b7e2301`, 2026-12-06 02:09Z), result and log committed by the workflow in `2c9ea8e3` (`outbox/uefa-knockout-leg-look2-result-2026-12-06.json`, `outbox/uefa-knockout-leg-look2-log-2026-12-06.txt`). The harness step ran first (106 PASS, 63 of 63 breaks CAUGHT, in the run). **G3: 26 of 26 checks passed** (a1 to e for 2025-26; a1 to c for 2024-25, suffixed `@2024-25`; g, h, i; f), none repaired, 0 stops; `e` read `onRunner true; 9 of 9 precede`; `f`: 7 numbers within 1e-9 of the independent recomputation (which ran on both seasons). The rule block hashed to `fd66e808...04c9`, as at Look 1.

| gating candidate U (`uefa-table-v1`), pooled | value | the gate |
|---|---|---|
| legs scored | 264 legs in 132 ties (132 + 132; the six finals apart) | |
| Brier, U against the base rate | 0.618075 against 0.633865 (mean D -0.015790) | |
| tie-clustered paired z | **-1.937765** (iid z -1.869630) | bar -1.780464342: **met** |
| cells Leg 1 / Leg 2 (plain paired z) | **-2.790361** (n 132) / **-0.020709** (n 132) | G1, each <= +1.0: **met** |
| home-win slope | 1.352358 +/- 0.411007 | G2, within 1.96 SE of 1 (0.352358 against 0.805574): **met** |
| log loss U / base | 1.023581 / 1.043828 | |
| observed shares H, D, A | 0.462121, 0.181818, 0.356061 | |
| U mean predicted H, D, A | 0.538938, 0.180000, 0.281062 | |

By season, reported and not gating: 2025-26 alone, U Brier 0.616970 against 0.630498, clustered z -1.167695 (the Look 1 figure, reproduced); 2024-25 alone, U Brier 0.619180 against 0.637232, clustered z -1.575860. `scoreline-poisson-v1` (S, reported only): pooled Brier 0.609029, clustered z -1.967173, cells -2.346395 / -0.087570, slope 0.949833 +/- 0.295764; 2024-25 alone Brier 0.611946, z -1.339115. Per competition (n 88 each), Brier U / S / base: Champions 0.609589 / 0.593996 / 0.634674; Europa 0.612080 / 0.619321 / 0.627001; Conference 0.632557 / 0.613771 / 0.639919. Per stage, U / S / base: playoff-round (n 96) 0.646050 / 0.628902 / 0.658122; round-of-16 (n 96) 0.591757 / 0.587519 / 0.613339; quarterfinals (n 48) 0.633676 / 0.621585 / 0.655540; semifinals (n 24) 0.580249 / 0.590467 / **0.575590, U worse than the base rate there**. Finals (six, apart, not gating): U Briers 0.709518, 0.403720, 1.009611, 0.327298, 0.341458, 0.455752.

**What the numbers say, and what they do not (discount in this order).**
1. The z clears its bar by 0.157 (-1.9378 against -1.7805). It is a pass, not a wide one; the rule's power paragraph put the chance of clearing the pooled bar at about 74% if the cross-validation effect carried over, and the pooled mean difference (-0.0158) is half the cross-validation's (-0.0316).
2. **The whole gain is on first legs.** Leg 1 z -2.79; Leg 2 z -0.02, a mean difference of about zero. G1 asks only that no cell be clearly WORSE than the base rate (<= +1.0), and Leg 2 meets that; the rule's BUILD covers both legs jointly and was written that way (Leg 2 aggregate-state effects were named in the owner's brief as the thing the split exists to test). A second-leg line from this model is therefore a line the evidence neither supports nor refutes beyond "not worse"; the card note must not say more than that.
3. The semifinals (n 24) are worse than the base rate for U; the cell is small and the rule fixed no stage cell.
4. Seen before scoring (disclosed above and in the rule): 19 to 28 of the 132 legs of 2025-26 and all 16 legs of the eight 2024-25 Champions League playoff ties (16 of 132). Nothing was excluded for it.
5. S scores better than U on these legs in pooled Brier (0.609 against 0.618). The rule fixed U as the only gating candidate; a rule that gated on S would be a new decision with new matches to read (the rule's "no further look" clause). This is reported, not acted on.

**What BUILD permits.** The rule's verdict permits the card-path change of the owner's UEFA brief (lift "knockout-tie forecasts" from "Not in scope", emit a 90-minute H / D / A line on knockout legs with method `uefa-table-v1`). It does not permit a statement about who advances (the line is the leg's 90-minute result), and it does not cover extra time, shootouts, aggregate state or the finals (the finals were scored apart and did not gate).

## Not done

- The F# change and the field-tonight port that BUILD permits: they follow in separate commits and are recorded in a further entry.
- The licence of the BSD data is not assessed (STANDARDS Rule 45): flagged for a human.
- No F# change, no port to field-tonight: both wait for a BUILD verdict, which Look 1 did not give.
