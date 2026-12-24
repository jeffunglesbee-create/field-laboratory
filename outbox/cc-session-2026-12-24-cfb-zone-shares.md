# Session 2026-12-24: where college teams throw and run, week by week

CC-CMD: `docs/CC-CMD-2026-12-24-cfb-zone-shares.md` (rule fixed before any zone share was computed for it).

## Built
- `scripts/cfb-share-lib.mjs` (imports the efficiency test's row handling and interval, unchanged), `scripts/cfb-share-synthetic.mjs`, `scripts/cfb-share-run.mjs`.
- `scripts/check-cfb-share.mjs` (30 checks, synthetic data only), `scripts/mutate-cfb-share.mjs` (14 of 14 mutations caught).
- Steps in `.github/workflows/cfb-zone-check.yml`; `npm run check:cfb-share`.

## Seen on synthetic data
With only a stat-crew habit planted and no team tendency, a team's share beats the league share and repeats between halves (correlation 0.5 to 0.7). The venue control turns that into `PAST-ONLY`.

## Run on real plays (commit 12b2e1e8)
- Relay run 51603288774: every integrity check true; passes and runs both `SHOW-SHRUNK`. Result and reading: the CC-CMD's Result section; file `outbox/cfb-share-result-2026-12-24.json` (sha256 checked against the run log).
- Shape-only pull before the rule was committed: relay run 51601579023 (920 games with plays, all with a venue id).
- Found on reading the result: the rule's own gloss on the venue-against-league flag overstated what it shows (a venue carries its home team). Recorded in the CC-CMD; the flag decides nothing.

## Not done
- No map, no F# port. The stat crew's size on run direction is not measured.
- The full mutation sweep of the confidence gate (hours in one process here; no file it mutates changed).
