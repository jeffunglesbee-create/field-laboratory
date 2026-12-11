# Session 2026-12-11: drama backfill, the soccer retry window (lab proof)

Rule 67 entry for the laboratory's half of D3 of field-relay-nba `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`
(owner ruling 2026-12-11: "bounded retry, 7 days"). The relay's script change is field-relay-nba `3c1290c61`; this entry is a new
file and does not overwrite `cc-session-2026-12-11-drama-backfill-tally-guard-lab.md`.

## What changed here

- `scripts/check-drama-backfill.py`: `run_script` states the day the run counts from (`DRAMA_BACKFILL_TODAY`, default `2026-11-01`, one day after the
  default fixture date, so the 11 older scenarios keep reading their default soccer rows); new scenario `soccer_retry_window` (19 checks).
- `scripts/mutate-drama-backfill.py`: mutants D38 to D54; D09's anchor repointed (see below).
- No workflow change: `verify.yml` already runs both scripts against the relay's `main`.

## What the scenario holds

A soccer game with an event id dated more than 7 days before the run is not read, not written (no 0 either), stays NULL, is named by a `[stale]` line,
does not fail the run and triggers no recompute; a game exactly 7 days old is read and scored; the guard still defers a disagreement inside the window;
the same row is scored on a day when it is inside the window (nothing was written, so nothing blocks it); a 30-day-old MLB game is scored, an unsupported
sport still stores its 0 and a soccer row with no event id still stores its 0; a batch of only stale rows ends the loop in at most 3 listings with exit 0,
and the row behind the relay's 20-row window is not reached (the known limit, characterised, not hidden); a clock that is not a date stops the run before
it lists anything. The scenario's "today" is `2027-03-01`, so a script that reads the real clock fails it.

## Verified (artifact for each)

| claim | artifact |
|---|---|
| the scenario can fail | run against the relay script BEFORE the change: `147 of 158 checks passed` (11 of the 19 new checks red; the other 8 are "behaviour kept" checks that pass on both) |
| the change satisfies it | against field-relay-nba `3c1290c61`: `158 of 158 checks passed in 12 scenarios` |
| the check can be made to fail | `python3 scripts/mutate-drama-backfill.py`: `58 of 58 mutations caught (54 of the backfill, 4 of the reset)`; D38 to D54 are new |

## Defects of my own found by the mutation run, and fixed before the commit

- **D50 and D52 survived the first run (56 of 58).** Both checked for text ("older than 7 days") that the Done line also prints, so removing it from the line
  the mutant targeted changed nothing the check could see. The checks now read the specific line (`[stale]` with the game, the event and the 7 days; the
  `Batch` line with `20 older than 7 days: not read, not retried`). This is the shape of Rule 90's "a check that cannot be made to fail does not go in".
- **D09 reported "anchor matched 0 times"** after the relay's stop message gained a line ahead of its `console.log`. A harness that cannot apply its anchor is
  not a pass; the anchor was repointed to the new text and the run printed CAUGHT.

## Not held, and what would hold it

- The real relay, ESPN and the real clock: the stand-in states the day. The production path (no `DRAMA_BACKFILL_TODAY`, the UTC clock) is read from the
  first scheduled or dispatched run's header line, `Soccer retry window: 7 days; a soccer game dated before <day> is not read`, recorded in the relay's session doc.
- A live `[stale]` line: the production queue holds no soccer row (read 2026-12-11), so it cannot be made to appear on demand.
