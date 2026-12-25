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

## The run on the two games (2026-12-25)
Runner 51793593424 (`field-relay-nba` `cfb-zone-test.yml`, `test=actual`, lab 34f28833): both games COMPARED, map sha256 14150d02… and b22231f6… (the committed maps).
Result: `outbox/cfb-actual-2026-12-24.json`, sha256 6771c180f547c6d74fd483bec647fd404f4eecb92c4c809d074de5c83ec7c0d5 (equal to the run's). Final scores: Wyoming 34, Tulane 26; UNLV 47, San Diego State 25.

Score is mean brier(map) - brier(average); negative = the game sat closer to the map. "map right" / "average right" = how often it would be negative at that many plays.

| team, type | plays | score | closer | map right | average right |
|---|---|---|---|---|---|
| Wyoming pass | 29 | +0.0005 | average | 56.1% | 42.8% |
| Wyoming run | 28 | +0.0414 (at this stadium +0.0890) | average | 74.1% | 27.2% |
| Tulane pass | 39 | +0.0000 | average (a tie) | 57.3% | 40.5% |
| Tulane run | 27 | -0.0147 (-0.0013) | map | 55.5% | 41.9% |
| San Diego State pass | 24 | -0.0011 | map | 60.4% | 40.3% |
| San Diego State run | 32 | -0.0145 (-0.0031) | map | 61.0% | 44.7% |
| UNLV pass | 28 | -0.0155 | map | 58.4% | 39.2% |
| UNLV run | 40 | -0.0046 (-0.0060) | map | 57.7% | 40.3% |

- Wyoming's runs went the other way from the map: middle 64% (map 48%, average 59%), right 14% (map 29%, average 20%). That was the map's largest call on either page.
- The Hawaiʻi Bowl stadium records middle runs far more often than its teams run them elsewhere (effect -10.2 / +16.1 / -5.9 points), so the raw 81% and 75% middle there overstate it. The University Stadium (NM) effect is +6.1 / -13.9 / +7.8.
- No verdict on the maps (the rule above the run); the method is not changed.

## Coverage against ESPN's box scores (events 401874415, 401874416)
- Pass attempts, ours (zoned + no zone) / ESPN: Wyoming 29/29, **Tulane 39/40**, San Diego State 27/27, UNLV 29/29.
- Runs, ours / ESPN rushes less sacks and kneels in its play list: Wyoming 28/28, Tulane 27/27, **San Diego State 33/32**, UNLV 40/40.
- Tulane: ESPN's play list has 9 short-middle passes, the CollegeFootballData rows 8. Which one is absent cannot be told from counts. **The tie turns on it**: with that pass added the score is -0.0012 (closer to the map) instead of +0.00001. The table keeps the run as pre-registered.
- San Diego State: the extra run has no zone, so it is in no share. Not identified (the raw rows are not read here).
