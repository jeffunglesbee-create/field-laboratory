# Session 2026-12-24: where college teams throw and run, week by week

CC-CMD: `docs/CC-CMD-2026-12-24-cfb-zone-shares.md` (rule fixed before any zone share was computed for it).

## Built
- `scripts/cfb-share-lib.mjs` (imports the efficiency test's row handling and interval, unchanged), `scripts/cfb-share-synthetic.mjs`, `scripts/cfb-share-run.mjs`.
- `scripts/check-cfb-share.mjs` (30 checks, synthetic data only), `scripts/mutate-cfb-share.mjs` (14 of 14 mutations caught).
- Steps in `.github/workflows/cfb-zone-check.yml`; `npm run check:cfb-share`.

## Seen on synthetic data
With only a stat-crew habit planted and no team tendency, a team's share beats the league share and repeats between halves (correlation 0.5 to 0.7). The venue control turns that into `PAST-ONLY`.

## Not done at this commit
- The run on real plays. No result exists yet.
- The full mutation sweep of the confidence gate (hours in one process here; no file it mutates changed).
