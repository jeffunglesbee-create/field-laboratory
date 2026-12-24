# Session 2026-12-24: college zone numbers, opponent adjustment and its test

CC-CMD: `docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md` (rule fixed before any play outcome was read).

## Built
- `scripts/cfb-zone-lib.mjs`: nine zones, walk-forward scoring, league / raw / shrunk / adjusted methods, game-resampled interval, decision table.
- `scripts/cfb-zone-synthetic.mjs`, `scripts/check-cfb-zone.mjs` (30 checks, synthetic data only), `scripts/mutate-cfb-zone.mjs` (15 of 15 planted defects caught), `scripts/cfb-zone-run.mjs`.
- `.github/workflows/cfb-zone-check.yml`; `npm run check:cfb-zone`.

## Not done at this commit
- The run on real plays (relay runner). No result exists yet.
