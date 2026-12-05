# Session 2026-12-04 — Widen Forecast Pull-Only Scan Set (Rework 2)

## What changed

- Updated `scripts/check-forecast-pull-only.mjs` to derive `discoverPure()` (`Forecast|CardForecast|Standings|SeasonForecast|Tables|TablesView` in `src/*.fs`) for recurrence/push checks and `discoverAllSrc()` (`src/*.fs`, 55 files) for `pushIn` checks, instead of relying solely on a hardcoded 3-file list.

## Verified

- `node scripts/check-forecast-pull-only.mjs --self-test`: 44/44 checks passed.
- `node scripts/check-forecast-pull-only.mjs`: 23/23 checks passed (scanned 5 of 5 forecast sources + 55 `src/*.fs` for push).
