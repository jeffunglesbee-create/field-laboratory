# Session Record: `uefa-knockout-leg-v1` Look 1 run, and the start of Look 2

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

## Order of work from here (each step names its done condition)

| step | done condition (an artifact) |
|---|---|
| this entry and the CC-CMD addendum, committed | the commit on `origin/main`; docs only |
| 2024-25 capture, BSD only, 73 requests, a stop on the first non-200 | a workflow run whose data commit message records `bundle sha256: <hex> <bytes> bytes <path>` for both bundles, `complete: true`, `problems: []` in each; league-phase 144 / 144 / 108, knockout 135 events |
| Look 2 tooling (G3 for the 2024-25 bundles, the pooled scoring, tests and deliberate breaks), committed BEFORE the run | `node scripts/check-uefa-knockout-leg.mjs` printing every check PASS and every break CAUGHT; runner `verify` green |
| Look 2, once, on a runner at a later checkout | `outbox/uefa-knockout-leg-look2-result-2026-12-06.json` and its log; the rule's `decide(2, ...)` verdict |

## Not done

- Everything below the first row of the table above.
- The licence of the BSD data is not assessed (STANDARDS Rule 45): flagged for a human.
- No F# change, no port to field-tonight: both wait for a BUILD verdict, which Look 1 did not give.
