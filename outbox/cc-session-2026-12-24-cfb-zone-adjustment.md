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
