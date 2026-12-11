# Session 2026-12-11: NotScored estimate — retire P16, calibrate the candidate, file the CC-CMD

**Scope:** field-laboratory (this repo) for the filing; reads of field-relay-nba, field-tonight and jubilant-bassoon; D1 `field-archive` read-only; codex rows written through the FIELD Handoff tools.
**HEAD progression (field-laboratory):** `48e91b4e` (origin/main at the start of this work) -> the commit that carries this file and `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md`.
**Code changed:** none. Documents only. `drama_peak` and every D1 table: read only, nothing written.

## What the owner decided, in order (2026-12-11)

1. "Retire p16", then "Confirm keeping P16 retired on p15b-p16-getqualitytarget, and treat on-read NotScored estimation as a separate, optional field-tonight item."
2. "Yes — prove the formula in field-laboratory first (LAB-FIRST-A)."
3. "B + C" (fit a number for NotScored soccer where ground truth exists; words only for NHL, NBA, NFL, CFB and AFLW).

Not decided: the words and thresholds (decision 2), the `'326` compute-once question (decision 3, Rule 45, for the owner and counsel).

## What was built

| artifact | where | state |
|---|---|---|
| codex `p15b-p16-getqualitytarget` | D1 codex, cc-cmd-queue | SUPERSEDED/resolved; original 1,594-character body byte-identical (`prefix_exact` 1) |
| codex `field-tonight-notscored-on-read-estimate` | D1 codex, cc-cmd-queue | OPEN, optional; original 4,718-character body byte-identical, later block appended (`prefix_exact` 1) |
| `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md` | this repo | FILED; nothing in it built |

## Measured, with the command that measured it (read-only, D1 `field-archive`, 2026-12-11)

The probe block in the CC-CMD carries every query and its result. The ones that changed the plan:

1. **The owner's candidate formula was not calibrated to the real scale.** Over 3,726 scored games the minimum `drama_peak` is 52 and 0 are below it; the candidate's 5-52 band holds no real game. Soccer mean by final margin 0 / 1 / 2 / 3: real 65.9 / 57.8 / 53.3 / 52.6, candidate 75.0 / 47.8 / 30.5 / 19.4.
2. **Margin does not predict an individual game.** Soccer margin 0 spans 52-78 and 246 of 492 are >= 70; margin 1 spans 52-78 and 73 of 772 are >= 70.
3. **The real number is a peak over a game's states** (`scripts/drama-backfill.mjs`, `computeDramaRetroactive`), not a function of the final score. Why the floor is exactly 52 in every scored game was not shown.
4. **Ground truth is absent for most of the target population.** No scored game exists for NHL, NBA, NFL, CFB, CFL, Serie A, EFL Championship, or the three English cups. Soccer is the only target sport with same-sport scored games (10 competitions; the relation holds within about +-1.5 points across all of them at margin 0, 1 and 2+).
5. **`went_to_ot` is NULL on every NotScored row for football, Serie A, EFL and the cups** (NFL 241 of 241, CFB 901 of 901, and so on), because the relay computes it only for NBA, WNBA, NHL, MLB and four soccer keys. NHL (125 overtime of 595) and NBA (18 of 414) have it. The word "overtime" is therefore available for two of the ruled sports.
6. **`Final of home * away * overtime: bool` collapses `OvertimeUnknown` into `false`** (`src/Desk.fs:1436`; field-tonight `src/Desk.fs:1386`). A finish-word function that read that bool would say "regulation" for an unknown. The CC-CMD requires it to read `g.Overtime` instead, and lists the mutation that proves it.

## Errors made in this session's earlier windows, corrected in the record (not repeated here in full)

The codex row `p15b-p16-getqualitytarget` carries the corrections: a backfill cadence of "two hours" that is really 5.3 to 26.2 hours between runs, and a count of "560 of 560 finalized games have drama_peak" that counted a stored zero as a reading (389 of the 560 are NotScored). The empty-catch row's "no Python dependency" claim was also wrong and was rewritten with a correction line.

## Verified here, and not

- **Verified:** every number in the CC-CMD's probe block was produced by a D1 query or a source read in this session; the byte-exact prefix checks on both codex rows; `Scoreboard.fs:110,130` and `StatsView.fs:153` exist in this repo.
- **Not verified:** the unit values (NBA 3, NFL and CFB 7, AFLW 6) are the owner's from the 2026-12-11 message and are not checked against any source in a repository; whether the owner reads "one-possession" for football as 7 or 8; the NHL row with a 0 margin (1 of 595) is unexplained; the 20 `PGA Tour` rows that carry scores were not examined.
- **Not run:** the laboratory confidence gate (`scripts/confidence.mjs`) — no code or script changed, so its build, suite, browser and mutation rows have nothing to say about a document. The pre-commit fast gate ran as the commit's own check.

## Carry-forwards: none outside the CC-CMD

Everything open is a numbered task, or a named "Blocked by, and unblocked when" entry, in `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md`. The one item that would need a second CC-CMD, the relay serving `went_to_ot` for football, Serie A, EFL and the cups, is listed under "Not in scope" there as the owner's call, because the finish words do not depend on it.

## Next step

Tasks 0 to 5 of the CC-CMD are unblocked: rerun the probe block, export the capture on a runner, build Part C in the laboratory, then the mutations. Task 6 (anything shown in field-tonight) waits on the owner's answer to decision 2; no number is shown anywhere until decision 3.
