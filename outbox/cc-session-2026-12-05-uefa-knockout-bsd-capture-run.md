# Session Record: the UEFA knockout capture, run (2025-26, BSD only)

- Date: 2026-12-05
- Repo: `field-laboratory`
- Scope: `data/uefa-knockout-bsd-2025-26.json` (written by the workflow), `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (addendum), this entry
- Builds on: `outbox/cc-session-2026-12-05-uefa-knockout-bsd-capture.md` (the capture, its harness and its gate record)
- Authority: the owner's "go" to the BSD runner read. No ESPN request was made; no Drive upload was dispatched.

## What ran

| item | value |
|---|---|
| commit with the capture | `40d3ec5e`, pushed to `main` |
| workflow run | `47583956257`, `workflow_dispatch`, success; "Self-test and offline harness" success, "Capture" success, "Commit the bundle" success, "Fail the run if the capture was red" skipped |
| bundle commit | `440604e7` (`data: UEFA knockout legs from BSD, with 90-minute scores`, by the workflow) |
| bundle | `data/uefa-knockout-bsd-2025-26.json`, `capturedAt` 2026-12-05T23:44:18Z, `complete: true`, `problems: []` |
| requests | 37 (37 answered 200, 0 not ok, 0 unreadable, 0 paged) |

## Result, with denominators (read from the job log and recomputed from the committed bundle)

- 135 events decoded against 135 archive rows (45 per competition); on all 37 pairs the BSD count equals the archive's.
- Stages per competition: playoff-round 16, round-of-16 16, quarterfinals 8, semifinals 4, final 1.
- Second legs 66: first leg in the bundle 66 of 66, teams swapped 66 of 66.
- Every event carries a `head_to_head` copy of itself: 135 of 135. The rule "row + `extra_time_score` = the copy" held on 135 of 135 and on 10 of 10 extra-time events. Of those 10, **7 carry extra-time goals** (the rule discriminates: 7 of 7 held) and 3 are shootouts after a goalless extra time (consistent with either reading, not counted as evidence).
- 90-minute results of the 135: H 62, D 23, A 50.
- `period` against `extra_time_score`: `AET` set 7, `PEN` set 3, `FT` null 59, empty null 66. None of `AET`/`PEN` has a null field. The empty `period` is on 38 first legs, 27 second legs and 1 final.

## Checks I added after the run, each one command

1. **Does any extra-time match hide behind an empty `period` and a null `extra_time_score`?** The rule cannot see one if the row holds the 120-minute score. The football rule can: of the 66 second legs, 9 are level on aggregate after 90 minutes by the row scores, and all 9 have extra time or a shootout set; 0 are level without it, 0 have it set while not level. The level set equals the extra-time set. (The premise that a level aggregate goes to extra time is UEFA's regulation as I know it; not read here. The data agree on 66 of 66.)
2. **What the archive stores for the 7 matches with extra-time goals** (ARCHIVE_DB, `regular_season_games`, by date and team, 2026-12-05): the stored score is the 120-minute score on 7 of 7 (Juventus 3-2, Red Star 0-2, Fiorentina 2-4, Genk 3-3, Sporting 5-0, AEK Larnaca 1-2, Roma 3-4), never the row. Three change the H/D/A result against the 90-minute row: Genk (row away win, archive draw), AEK Larnaca (row draw, archive away win), Roma (row draw, archive away win). A leg target from the archive's scores is wrong on at least 3 of 135 rows; the other 128 were not compared. The archive rows have an `espn_event_id`; ESPN itself was not read, so this is a statement about the archive's stored value.

## A premise I got wrong, found by the cross-tab above

Before the cross-tab I was about to write that the 66 empty `period` values were the 66 first legs. They are not (38 first legs, 27 second legs, 1 final). The clause is corrected in the CC-CMD addendum before it was committed, and check 1 above is the one the correction led to.

## Which of my own earlier statements this run changed

- The capture's script header and item 3 of the CC-CMD's BSD section rested the "row is the 90-minute score" reading on ONE qualifying-round event (221190). It now stands on 7 of 7 events with extra-time goals in the three main competitions, plus the level-aggregate check on 66 second legs.
- An item carried as open in this session, "whether ESPN scores include extra-time goals", is answered for the archive's stored value (7 of 7 include them) and remains unanswered for ESPN's own scoreboard.

## CI on the pushed commit `40d3ec5e`

- `verify` run `47583950692` (push, 2026-12-05T23:43:33Z to 23:55:09Z): **success**, all seven jobs (patent-watch, claim-sweep, verify, push-lands, drama-backfill, browser-gate, weather-availability). `guards` run `47583950736`: success. The capture's own dispatch run is `47583956257` (above).
- The sandbox row that failed locally, `npm run check:nav` (three hosts refused by this sandbox's proxy), is the runner's step 18, "Grouping and date-navigation checks": **success**. Step 16, "Render checks (both captures, including the state transition)": success.
- Step 15, "The browser-free steps' self-tests and read-only modes launch no browser", the step that failed on `fd1e1355` (run 47490937002) on `mutation-lib.mjs --self-test`: **success** here, as did step 114, "Render check against the LIVE slate". One passing run does not establish why step 15 failed on `fd1e1355`; that stays open (two steps in this run were skipped, both failure-only handlers: 60 "Keep the screenshot when the tints check fails" and 122 "Install Chromium did not succeed...").
- This is the runner proof the capture entry said it would cite. It is one `verify` run, not the full gate: `verify-full` (23 rows, the whole mutation table) was not dispatched.

## A disclosure for whoever pre-registers next

The capture prints the aggregate 90-minute result counts of this set (H 62, D 23, A 50). A rule written after this run knows that aggregate and cannot claim to have been written blind to it. No model has been scored on the per-match outcomes.

## Not done

- The pre-registered rule `uefa-knockout-leg-v1`, the F# change, the port to field-tonight: not started. The CC-CMD's ruling (a) (whether the Knockouts view stays against "Not in scope: knockout-tie forecasts") is the owner's and is open.
- 2024-25: the backfill dry run reads ESPN and stays held.
- The full gate on a runner (`verify-full`, about 80 to 90 minutes across nine jobs): not dispatched; the owner's call.
- The intermittent `mutation-lib.mjs --self-test` failure in `verify` run 47490937002: not reproduced here, cause not established (see the capture entry).
