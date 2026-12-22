# CC session 2026-12-22: plan for wording `gameLine` from GIO

**Asked (owner):** "Yes, write the plan into the GIO CC-CMD", after reviewing the relay branch `review/gio-journalism-align`.

**Done:** section 8 of `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`. Documentation only; no code, no deploy, no write to any service.

**Verified by reading or running (sandbox, relay `8405f38f4`):** the two callers of the line builder; that `GET /journalism/game-lines` serves stored briefs and not the built lines; the 48-event test's sports and states; the price field GIO reads; that the parity check compares the union of keys and when its workflow runs.

**Review of the branch, 2026-12-22 (measured before this commit):** 443 gate script lines, 437 passed first time, 1 passed on rerun, 4 failed the same way on `main`, 1 timed out at 10 minutes (the college basketball proxy mutation harness), 13 shell lines were left out. The three gates that failed on the first version of the branch pass on this one.

**Not verified:** no game was chosen for being in play; the plan's other CC-CMD matches beyond the five named were not read; which `/v2/gio` sports take their slate from ESPN's scoreboard is left to task 1.

**Push:** held for the owner.

**Later the same day:** task 0 built locally in the relay (`7f4ca3c64`), recorded in section 8 and in the relay's `outbox/cc-session-2026-12-22-game-line-golden-relay.md`.

## Field contract (after the owner forwarded two replies)

`docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`. Measured: 21 games on 7 league-dates, the line function against the live `/v2/gio` (`gio-line-parity-2026-12-22.mjs`, rows in the `.json`); the six-leader cap on 38 games (`gio-leader-cap-2026-12-22.mjs`): NFL and CFB lose rushing, receiving, sacks and tackles, EPL and MLS lose saves and defensive interventions, no assists category is lost. Both scripts import or fetch from where they ran; they are records, not gates.

## Step 1 (2026-12-23)

Built and committed locally in the relay (`c24898f47`): the line's facts are read in one place, output unchanged. Record: `field-relay-nba` `outbox/cc-session-2026-12-23-game-facts-step1-relay.md`. The contract's soccer-provider cache row was wrong and is corrected (found by a reply the owner forwarded).
