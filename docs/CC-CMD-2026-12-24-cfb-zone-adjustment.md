# CC-CMD-2026-12-24-cfb-zone-adjustment

**Repo:** field-laboratory (LAB-FIRST-A). The run happens on a field-relay-nba runner, because the CollegeFootballData key is that repo's secret.
**Branch:** main, commit directly.
**Status:** DONE 2026-12-24. Verdict **`BUILD-SHRUNK`** (see Result). The rule below is fixed; no play outcome had been read when it was written. Shape-only pulls (counts, field types, zone labels; no outcome value) ran before the commit.
**Filed by:** CC, on the owner's words (2026-12-24): "Yes, build it in field-laboratory and run the test".

## Question

A college football zone map shows, for each of nine zones (short or deep passes left, middle, right; runs left, middle, right), how an offense does there and what a defense allows there.
Do numbers adjusted for opponent strength predict later weeks better than the raw numbers? If they do not, the raw numbers are shown.

## BUILD-ON-A (read 2026-12-24)

No CC-CMD in this repo or field-relay-nba covers college zone numbers (searched `docs` for the endpoints, `passLocation`, "zone map" and "opponent adjust"). The session record that led here is
`field-relay-nba outbox/cc-session-2026-12-24-teamworks-probe.md` (field names, counts, coverage). No hold or VOID window applies.

## The rule (the `RULE` block and `decide` in `scripts/cfb-zone-lib.mjs` are the same thing as code)

- **Plays:** CFBD `/passing/plays` and `/rushing/plays`, season 2026, regular weeks 1-16 and the postseason. A play needs a zone. Sacks and kneels are left out.
- **Outcomes:** EPA (`ppa`), which decides; success, which is reported only.
- **Walk forward:** a week is predicted from earlier weeks only. Weeks 1-4 train only. Weeks 5-8 tune. Week 9 onward, bowls included, is the test.
- **Methods:** league zone average; raw (offense only, defense only, their mean, or offense + defense - league, whichever does best in weeks 5-8);
  shrunk (each side pulled toward the league, fitted alone); adjusted (the same shrinkage with both sides fitted together, which is what adjusts for the opponent).
  Penalties for both fitted methods are chosen in weeks 5-8 from the same grid.
- **Score:** squared error per play. Differences carry a 95% interval from 5,000 resamples of whole games. "Better" means the whole interval is below zero.
- **Verdict:** `BUILD-ADJUSTED` if adjusted beats raw and beats shrunk. Otherwise `BUILD-SHRUNK` if shrunk beats raw. Otherwise `BUILD-ADJUSTED` if adjusted beats raw. Otherwise `SHOW-RAW`.
- **Separately:** whether the verdict's method beats the league zone average. If it does not, zone numbers are not to be presented as predicting anything.
- **Integrity (a failure voids the run):** play counts within 1% of CFBD's season files; no repeated play; EPA and success on at least 95% of plays; a recognised zone on at least 90% of passes and of runs; every fit converged; at least 5,000 test plays.

After the run, nothing in the rule changes. A different rule is a new document and a new test.

## Data handling

Both repos are public. Play rows stay on the runner and are deleted with it; no artifact is uploaded. Only counts, errors, intervals and the verdict are printed and committed.
Only the pull step holds the key; this repo's code runs in a later step without it.

## Tasks

1. Model, checks, deliberate breaks, runner: `scripts/cfb-zone-{lib,synthetic,run}.mjs`, `scripts/check-cfb-zone.mjs`, `scripts/mutate-cfb-zone.mjs`, `.github/workflows/cfb-zone-check.yml`.
2. Relay: `scripts/cfbd-zone-pull.mjs` and `.github/workflows/cfb-zone-test.yml` (input: the commit of this repo to run).
3. Run it once at the commit that carries this rule. Commit the result to `outbox/cfb-zone-result-2026-12-24.json`, matching the sha256 the run printed.
4. Record the verdict here.

## Done

`outbox/cfb-zone-result-2026-12-24.json` exists, its sha256 equals the `RESULT-SHA256` line of the relay run, every integrity field is true, and Status states the verdict.

## Not in this document

The map itself (field-tonight), the live layer, player and defender names, and any display of a predicted value.

## Result (2026-12-24)

Run: field-relay-nba `cfb-zone-test.yml` run 51510167825, laboratory commit `fa7c9f26a48d9db08f1a9b4df296c0c415256179`.
File: `outbox/cfb-zone-result-2026-12-24.json`, sha256 `5210d074619b82f3a5b66263952b2e8497475207127a29a30bf8ccb4f8538f9b` (equals the run's `RESULT-SHA256`). Every integrity field true.
Test: 43,144 plays, 353 games, weeks 9-15 and the postseason games pulled so far.

EPA squared error per play, lower is better, against the league zone average:

| method | all zones | short pass | deep pass | run |
|---|---|---|---|---|
| league average | 1.69717 | 1.71490 | 4.13054 | 1.37876 |
| raw (mean of offense and defense) | 1.70846 (0.67% worse) | 1.71452 | 4.31267 | 1.37729 |
| shrunk | 1.69119 (0.35% better) | 1.70878 | 4.12693 | 1.37258 |
| adjusted | 1.69106 (0.36% better) | 1.70842 | 4.12694 | 1.37260 |

- Shrunk beats raw: difference -0.01727, interval [-0.02212, -0.01246].
- Opponent adjustment adds nothing measurable over shrinkage: difference -0.00013, interval [-0.00045, 0.00020]. Success rate says the same.
- Shrunk beats the league average, by very little: difference -0.00598, interval [-0.00805, -0.00392].
- Raw is worse than the league average overall, and all of that deficit is deep passes. On short passes and runs raw is about level with the average.
- Tuning chose a zone penalty of 1000 plays (grid 10 to 3000), so a team-zone with n plays keeps roughly n/(n+1000) of its own zone-specific difference: about 1% to 19% at full-season sample sizes.

Not tested: whether where a team throws and runs (shares by zone) is stable from week to week. Tested afterwards, as its own rule: `docs/CC-CMD-2026-12-24-cfb-zone-shares.md`.
