# Session 2026-12-04 — Step 3: `SeasonForecast.fs` in `field-laboratory`

## What changed
- Added `src/SeasonForecast.fs` (and registered in `src/Laboratory.fsproj` after `Forecast.fs`):
  - Uses Step 2's pre-registered `scoreline-poisson-v1` constants (`muH = 0.487`, `muA = 0.255`, `cAtt = 0.811`, `cDef = 0.648`, `m = 3.937`, `mu0 = 1.418`).
  - Generic over `CompetitionConfig` (`TotalMatches`, `Berths: BerthSpec` with `Source`, `Simulations`, `Seed`).
  - Deterministic `seededRng` (Mulberry32) + Knuth Poisson scoreline sampler (`samplePoisson`).
  - Produces the `N×N` (`20×20`) final-position distribution, `ProjPoints`, `TitleProb`, `RelegationProb`, cascade `allocate` with cup-winner floor/ceiling envelope (`UclRange`, `UelRange`, `UeclRange`), and exact clinching checks (`TitleClinch`, `RelegationClinch`).
  - Explicit refusals (`PointsDeducted`, `ClubsNotInTable`, `InvalidConfig`, `FixturesUnavailable`).
- Added 5 unit/property checks (`Season forecasts`) in `src/Suite.fs`.

## Verified
- `dotnet fable src/Laboratory.fsproj --outDir build && node scripts/build-site.mjs && node build/VerifyMain.js`: **595/595** checks held.
- `node scripts/check-forecast-pull-only.mjs`: **25/25** checks passed (automatically discovered `src/SeasonForecast.fs` as pure + 56 `src/*.fs` for push).
- Rule 90 deliberate break: planted `setInterval` in `src/SeasonForecast.fs` → `check-forecast-pull-only.mjs` exited `1` (24/25); restored → `25/25`.
