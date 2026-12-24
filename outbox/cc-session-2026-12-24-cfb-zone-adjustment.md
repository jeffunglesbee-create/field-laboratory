# Session 2026-12-24: college zone numbers, opponent adjustment and its test

CC-CMD: `docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md` (rule fixed before any play outcome was read).

## Built
- `scripts/cfb-zone-lib.mjs`: nine zones, walk-forward scoring, league / raw / shrunk / adjusted methods, game-resampled interval, decision table.
- `scripts/cfb-zone-synthetic.mjs`, `scripts/check-cfb-zone.mjs` (30 checks, synthetic data only), `scripts/mutate-cfb-zone.mjs` (15 of 15 planted defects caught), `scripts/cfb-zone-run.mjs`.
- `.github/workflows/cfb-zone-check.yml`; `npm run check:cfb-zone`.

## Run on real plays (after commit fa7c9f26)
- Relay run 51510167825: every integrity check true, verdict `BUILD-SHRUNK`. Result and reading: the CC-CMD's Result section; file `outbox/cfb-zone-result-2026-12-24.json` (sha256 checked against the run log).
- Shape-only pulls before the test: relay runs 51507619155 and 51509679468.

## Not done
- The full mutation sweep of the confidence gate was not run for commit fa7c9f26 (hours in one process here; no file it mutates changed). The other rows passed: 15 in a full run stopped during the mutation row, the rest by `--quick` (270 of 270) and `scripts/spark-check.mjs` (18 of 18).
- No map, no F# port. Whether zone shares are stable is untested.

## Red on the first push, and the fix
- `verify` run 51510049063 failed at `check:mutate-copy`: `scripts/mutate-cfb-zone.mjs` did not follow the contract every `mutate-*` script here follows (positive control line, `N of N mutations caught`, `UNMUTATED` on a copy that is red or never ran). I had not read that check before writing the script.
- Fixed: copies of the three files run with `--self-test`; 15 of 15 mutations caught; `node scripts/mutate-copy-check.mjs --only cfb-zone` 9 of 9. `scripts/cfb-zone-lib.mjs` is unchanged, so the result of relay run 51510167825 stands.
- The 53 steps after the failed one had not run. 50 with commands were run here: 49 passed; `Render check against the LIVE slate` failed on `no page or console errors` in a sandbox whose proxy refuses `api.open-meteo.com` and `statsapi.mlb.com`. The runner's `verify` is the reading for it.

`verify` run 51513289094 on the fix commit f86b6009: success. `cfb-zone-check` 51513289070 and `guards` 51513289005: success.
