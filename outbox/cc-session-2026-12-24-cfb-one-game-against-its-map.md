# Session 2026-12-24: one game against its map

CC-CMD: `docs/CC-CMD-2026-12-24-cfb-zone-shares.md`, "One game against its map". The rule was committed before either game was played
(Wyoming at Tulane kicks off 19:30 UTC; San Diego State at UNLV 00:00 UTC on the 25th).

## Built
- `scripts/cfb-actual-lib.mjs` (reuses `normalise`, `ofType`, `cellsBy`, `fitShares`, `brier`), `scripts/cfb-actual-run.mjs`.
- `scripts/check-cfb-actual.mjs` (24 checks, hand-built rows, expected scores written from the definition), `scripts/mutate-cfb-actual.mjs` (14 of 14 caught).
- Steps in `.github/workflows/cfb-zone-check.yml`; `npm run check:cfb-actual`.

## Run here
`check:cfb-actual`, `mutate-copy-check --only cfb-actual` (9 of 9), `check:workflows`, `check-script-orphans`, the pre-commit hook.

## Not done
- The run on real plays: nothing is posted until the games are played.
- The full mutation sweep of the confidence gate (hours in one process here; no file it mutates changed). CI's `verify` runs on the push.
