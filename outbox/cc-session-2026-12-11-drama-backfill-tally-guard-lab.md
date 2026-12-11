# Session 2026-12-11: the laboratory's drama-backfill check holds the soccer tally guard

Rule 67 / the history gate: this entry pairs with the commit that changes
`scripts/check-drama-backfill.py`, `scripts/mutate-drama-backfill.py` and the step label in
`.github/workflows/verify.yml`. The relay's own record is `outbox/cc-session-2026-12-11-soccer-keyevents-coverage.md`
in field-relay-nba, and the CC-CMD is `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` there.

## What this holds

The relay's `scripts/drama-backfill.mjs` (field-relay-nba `b3526b85`, three commits `2b0373b1b`, `d800ad6c2`,
`b3526b85b`) now:

1. refuses a soccer reconstruction whose rebuilt home and away score are not the game's stored final (both sides,
   not the total; a stored final that is not a pair of integers is refused too), logs `[disagree]`, writes nothing,
   and the game stays NULL and is retried;
2. counts ESPN's exact type text `Penalty - Scored` as a goal (`Penalty - Saved`, `Penalty - Missed`,
   `Penalty - Hit Woodwork` are not);
3. classifies Serie A, EFL Championship, FA Cup, EFL Cup and EFL Trophy as soccer by exact name.

This repository holds those three behaviours to the relay's UNMODIFIED script, run against the Python stand-in
relay (LAB-FIRST-A: proven here before the relay change).

## Verified (with the artifact)

| claim | artifact |
|---|---|
| the new scenarios are red on the script as it was | run against the unmodified relay script before the change: `five_competitions` and `tally_guard` red; `penalty_goals_count` was first green on two zeros (Serie A read as 'other'), then rewritten under Bundesliga and required to score above 0, after which it was red (5 of 11) |
| they are green on the changed script | `python3 scripts/check-drama-backfill.py --script <relay>/scripts/drama-backfill.mjs --reset-script <relay>/scripts/reset-drama-refused-read.mjs` on relay `b3526b85b`: **139 of 139 checks passed in 11 scenarios** |
| the check can be made to fail | `python3 scripts/mutate-drama-backfill.py`: **41 of 41 mutations caught** (37 of the backfill, 4 of the reset), baseline green. D21 to D37 are new |
| one mutant survived first | D24 (home side only compared) was NOT CAUGHT on the first run; the case "1-0 rebuilt, 1-1 stored" (home equal, away differs) was added and D24 is now caught |

## Not verified here

- The stand-in is a Python copy of the relay's routes. It mirrors the real relay's refusal of an underscore in the
  ESPN league segment. The mirror was written from the relay's `espnSummaryAllowed` regex; the live refusal itself
  was measured by the relay's probe run 48715527315, arm C (the 12 EFL Cup reads under `eng.league_cup` answered
  HTTP 403 `espn-summary-path-not-whitelisted`).
- No stored row was reset and nothing was read from ESPN by this change. What the changed reader does to the 628
  stored NotScored finals is measured by the relay's coverage probe, re-dispatched after this commit
  (`probe-soccer-keyevents-coverage.yml`); its result is recorded in the relay, not here.
- The lab's `verify.yml` job `drama-backfill` checks out the relay's `main` unpinned, so it now runs the new relay
  script. The relay was pushed first for that reason.

## Open

- D3 (defer policy against `/archive/drama-missing`'s 20-row window) and D4 (rows already stored; Rule 45; the
  `'326` compute-once question) are the owner's. Nothing here decides them.
