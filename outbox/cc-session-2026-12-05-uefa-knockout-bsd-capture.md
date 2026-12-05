# Session Record: UEFA knockout legs from BSD, with 90-minute scores (capture built; the run is recorded in a second entry)

- Date: 2026-12-05
- Repo: `field-laboratory`
- Scope: `scripts/uefa-knockout-bsd-capture.mjs`, `scripts/uefa-knockout-bsd-capture-check/check.mjs`, `.github/workflows/uefa-knockout-bsd-capture.yml`
- Authority: the owner's "go" to the step offered in chat: a runner read of BSD (not ESPN) for the 135 knockout rows' 90-minute scores. No ESPN request is made by any file here. No Drive upload is dispatched.
- CC-CMD: `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (BUILD-ON-A). Its Status is PARTIAL, its "Not in scope" still lists knockout-tie forecasts, and the owner's ruling (a) on the Knockouts view is still open. This entry builds none of the knockout-leg model: it establishes the target a leg line would need, and nothing is lifted.

## Why (the premise, tried against the archive on 2026-12-05)

A leg-level H/D/A line needs a 90-minute target. One query against ARCHIVE_DB (`cc49101c-0569-4d41-8e7a-be139cde4f26`), `regular_season_games`, `league LIKE 'UEFA%'` minus Qualifying, `date` 2026-02-01 to 2026-05-31:

| rows | `went_to_ot` NULL | `phase` NULL | `bsd_event_id` set |
|---|---|---|---|
| 135 | 135 | 135 | 7 |

`postseason_games` holds 0 of them. The window is the `date` column: windowing by `start_time` instead returned 132, 132, 132 and 4, so the column is named here. The archive cannot tell a leg that went to extra time from one that did not, so it cannot give a 90-minute score.

## What was built

- `scripts/uefa-knockout-bsd-capture.mjs`: 37 (BSD league, date) pairs, the distinct pairs of those 135 rows (UCL 7: 17 pairs / 45 rows; UEL 8: 11 / 45; UECL 83: 9 / 45), each read once through the relay's `GET /bsd/events/by-date?date=&league_id=`. It decodes every event strictly (a missing or mistyped field is named, not defaulted), keeps `home_score`/`away_score` as the 90-minute score, keeps `extra_time_score` and `penalty_shootout` beside it, and tests the rule "row + extra_time_score = BSD's own `head_to_head` copy of the same event" on every event that carries a copy, printing how many it tested. The run is red (exit 2), with the bundle still written and `complete: false`, on: a request that is not HTTP 200, a body that is not JSON, a paged answer, a missing field, a per-pair count that differs from the archive's, a second leg whose first leg is not in the bundle or whose teams are not swapped, an event that is not finished, an event read twice, or an extra-time event that breaks the rule.
- `.github/workflows/uefa-knockout-bsd-capture.yml`: dispatch only, `contents: write`, 10-minute timeout. It runs the self-test and the harness, then the capture, commits `data/uefa-knockout-bsd-2025-26.json` (pull-rebase and push with an is-ancestor check, the pattern of `capture-efl-listings.yml`), and fails the run if the capture was red.

## Verified here

- `node scripts/uefa-knockout-bsd-capture.mjs --self-test`: 23 PASS, 0 FAIL.
- `node scripts/uefa-knockout-bsd-capture-check/check.mjs` (a local stub of `/bsd/events/by-date`; no network): baseline 14 PASS (7 assertions on the clean run and one per failure mode: failed request, count mismatch, paged answer, non-JSON body, rule break, swapped teams, missing stage), then 16 mutants, 16 CAUGHT, 0 not caught. Each anchor is asserted to occur exactly once before it is applied. Nine were caught by the script's self-test and seven by the stub run. The stub-run ones turn only the assertion they are about: `paged-not-flagged` reds the `paged` assertion alone, `non-200-not-counted` the `fail500` one alone, `unreadable-body-not-counted` the `badjson` one alone, `ninety-includes-extra-time` the two 90-minute assertions alone. `route-changed` and `league-id-dropped` red 14 assertions each, including the one that names the URL, and `red-exit-removed` reds the seven that expect exit 2.
- **A misreading of mine, corrected before commit.** I first read two FAIL lines in that output as a red baseline. They belong to the first mutant (`ninety-includes-extra-time`), whose failures print before its CAUGHT line. The baseline block is 14 PASS lines and the harness exits 0.
- `node scripts/workflow-check.mjs`: 71/71 with the new workflow present. The workflow parses as YAML (`on: workflow_dispatch`, `contents: write`, 10 minutes, six steps).

## The confidence gate, and what it did not do

`node scripts/confidence.mjs` was started at 23:08Z and **interrupted at about 23:40Z (SIGINT, exit 130), in its mutation row**, after 15 of its 23 rows: 14 PASS and 1 FAIL. This is not a pass and is not cited as one. The gate's own output for those 15 rows is committed beside this entry: `outbox/uefa-knockout-bsd-capture-gate-partial-20261205.txt`.

- **The one FAIL**, `grouping and date navigation pass` (`npm run check:nav`, weight 30): 24 of 25 checks pass and `no page or console errors` fails with `net::ERR_TUNNEL_CONNECTION_FAILED`. A `requestfailed` listener on the same page names the three hosts: `field-relay-nba.jeffunglesbee.workers.dev`, `api.open-meteo.com`, `statsapi.mlb.com`. All three are refused by this sandbox's proxy (the page fetches them live). Nothing in the change reads that page or those hosts. The row on a runner is `verify.yml`'s step "Grouping and date-navigation checks".
- **Not run:** the mutation row and the seven rows after it (the sparkline row, the teeth row, the read-back row, "a red main is reported, not softened", the generated-source row and the two outbox rows). The mutation row runs the whole table in one process; the 2026-12-01 session record (`cc-session-2026-12-01-efl-labels-modelled.md`) measured that as hours and the repository runs it sharded in `verify-full`.
- **The interruption left the tree whole.** The harness's SIGINT handling restored `scripts/mutation-check.mjs` (its sha256 equals the `originalSha` in `.mutation-state/active.json`, `e172161e111cafc315682fa1d04379ec4fcd9e7426bee4c970d192b772f37ec0`), `.mutation-state/` is gone, and no gate process remains. The gate had rewritten two tracked artifacts (`outbox/metrics-tab-latest.png`, `outbox/mutation-baseline-latest.json`); both were restored with `git checkout` and are not in this commit.
- **No percentage is claimed.** The gate declares 23 rows (`docs/gate-rows.txt`); 15 ran, 14 passed. The rule is a conjunction, and a conjunction with a failing row and eight unrun rows is not a pass whatever the weights say.
- **Why this commit proceeds anyway.** The precedent in `cc-session-2026-12-01-efl-labels-modelled.md` (its "Not run here, named" paragraph and its section 7): a sandbox run of the offline half, the not-run rows named, the one real runner (`verify` on the push, then `verify-full`) cited when it has run. I did not dispatch `verify-full` (its last two runs were 78 and 86 minutes across nine jobs); that is the owner's call, listed below.

## A red `verify` on main that this change did not cause (read, not fixed)

`verify` run 47490937002 (`fd1e1355`, 2026-12-05T06:49Z) is the latest `verify` on main and is `failure`; no later `verify` run exists on main (read from the API on 2026-12-05). One root cause, same shape as `outbox/cc-session-2026-11-26-verify-red-since-feature-census.md`:

1. Step 15, "The browser-free steps' self-tests and read-only modes launch no browser", failed: `FAIL: node scripts/mutation-lib.mjs --self-test did not complete (exit 1: ::error title=a double cycle is waited out when the settle window is longer than the gap, and the digest is of the fin...)`.
2. 76 steps were `skipped` (default `if: success()`), among them step 16, "Render checks (both captures, including the state transition)", one of the steps that start `node scripts/serve.mjs`.
3. Step 114, "Render check against the LIVE slate", did run: its condition is `!cancelled() && steps.build.outcome == 'success' && steps.chromium.outcome == 'success'`, which does not depend on step 15. It ran with no server: `page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:8080/`. A consequence, not a second defect. (On 2026-11-26 the same step had `if: always()`; its condition has since changed and the effect is the same.)

**What is not established:** why step 15's assertion failed. In the same job at 06:54:27Z the same assertion line prints `PASS`, about 100 seconds after it failed, on the same tree. The assertion (`scripts/mutation-lib.mjs:737`) runs real timers: a fake watcher with `FAKE_DOUBLE=1` and `settleMs: 400`, requiring `cycles === 2`. I have not reproduced the failure here and the failing `dm` object is in neither log line that names the assertion (line 934 is cut at the title; line 1542 is the passing one). The `fd1e1355` diff touches `src/SeasonForecast.fs`, `src/Suite.fs` and one outbox file; I did not measure whether any of them can reach that test. This is filed in the owner's list below, not built, and not called a flake until it is measured.

## Not done

- The run of the capture (a dispatch after this commit lands) and its result: a second entry in this directory.
- The CC-CMD addendum with the result (BUILD-ON-A: an addendum under "BSD for the Conference table and the knockout bracket", extending its section 3, not a second CC-CMD).
- Everything the owner's brief asked after Task 1: the pre-registered rule, `uefa-knockout-leg-v1`, the F# changes, the port to field-tonight. None starts before the 90-minute target is established and the owner directs it.

## Open for the owner

1. Whether to dispatch `verify-full` for the full gate on a runner (about 10 runner-hours across nine jobs).
2. `mutation-lib.mjs --self-test` failing once in `verify` run 47490937002 and passing 100 s later: investigate by measurement (repeat runs under load), or leave until it recurs.
3. The two items already open from the relay side: the Task 6 matcher classes and the 2024-25 backfill dry run (reads ESPN, held).

## HEAD progression

`1893e601` (origin/main on arrival) -> this commit (source, workflow, this entry).
