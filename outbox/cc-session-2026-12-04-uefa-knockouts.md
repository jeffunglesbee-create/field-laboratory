# Session Record: UEFA Knockouts (`simulateUefaKnockouts`)

- Date: 2026-12-04
- Repo: `field-laboratory`
- Scope: `src/SeasonForecast.fs`, `src/Suite.fs`

## Changes
- Added `KnockoutProjection`, `KnockoutOutcome`, and `simulateUefaKnockouts` to `src/SeasonForecast.fs`:
  - Takes the top 24 clubs sorted by `(Points, GD, GF)` and simulates the 2024+ UEFA seeded knockout bracket: Playoff (seeds 9–24, two-legged ties) -> Round of 16 (seeds 1–8 host Leg 2) -> Quarterfinals -> Semifinals -> neutral-venue Final (`muN = (MU_H + MU_A) / 2.0`) using `scoreline-poisson-v1` (`expectedGoals` + `samplePoisson` + `seededRng`).
  - Refuses `< 24` clubs, non-positive simulation counts, or unsettled points deductions (`Forecast.deductionsUnsettled`).
- Added two `Verify.check` rows in `src/Suite.fs` covering determinism, seeds 1–8 `R16Prob = 1.0` byes, exact round probability sums (`R16=16`, `QF=8`, `SF=4`, `Final=2`, `Champ=1`), and `< 24` club refusal.

## Verification
- `dotnet fable src/Laboratory.fsproj --outDir build && node scripts/build-site.mjs && node build/VerifyMain.js` -> `597/597 checks held`
- `node scripts/check-forecast-pull-only.mjs` -> `25/25 checks passed`
