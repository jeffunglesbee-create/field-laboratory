# CC-CMD-2026-12-24-cfb-zone-shares

**Repo:** field-laboratory (LAB-FIRST-A). The run happens on a field-relay-nba runner, because the CollegeFootballData key is that repo's secret.
**Branch:** main, commit directly.
**Status:** OPEN. The rule below is fixed; no zone share had been computed for this test when it was written. A shape-only pull (counts, venue id type) ran before the commit.
**Filed by:** CC, on the owner's words (2026-12-24): "Test week by week on zone shares".

## Question

Where does a college team throw and run? Does its share of plays going to each zone, up to a given week, predict where its plays go in later weeks?
If it does, a zone map can present it as a tendency. If it does not, the map can only report what already happened.

## BUILD-ON-A (read 2026-12-24)

`docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md` tested efficiency per zone and lists this question as not tested. This document is the new test its rule calls for; nothing in that rule or its result changes.
`scripts/cfb-zone-lib.mjs` is imported unchanged (rows to plays, season-file comparison, game-resampled interval).

## The rule (`SHARE_RULE`, `evaluate` and `decide` in `scripts/cfb-share-lib.mjs` are the same thing as code)

- **Plays:** as in the efficiency test: CFBD per-play passing and rushing, season 2026, a zone required, sacks and kneels left out. Passes and runs are tested separately: six pass zones, three run directions.
- **Walk forward:** a week is predicted from earlier weeks only. Weeks 1-4 train only. Weeks 5-8 tune. Week 9 onward, bowls included, is the test.
- **Predictions**, each a share for every zone:
  - league: the league's share to date;
  - raw: the offense's own share to date, nothing shrunk;
  - own: the offense's share pulled toward the league;
  - venue: the venue's share pulled toward the league (the stat-crew control: each stadium's crew decides what counts as left or middle);
  - own + venue: both, fitted together;
  - full: offense, defense and venue fitted together (the venue penalty is the one tuned for own + venue).
  Penalties are chosen in weeks 5-8 from 3, 10, 30, 100, 300, 1000, 3000.
- **Score:** squared error per play over the zones (lower is better). Differences carry a 95% interval from 5,000 resamples of whole games. "Better" means the whole interval is below zero.
- **Verdict, for passes and for runs:** the tendency holds only if own beats league AND own + venue beats venue. If it holds: `SHOW-SHRUNK` if own beats raw or raw does not beat league, otherwise `SHOW-RAW`. If it does not hold: `PAST-ONLY`.
- **Separately:** whether full beats own + venue (the defense adds something), and whether venue beats league (crews differ).
- **Reported, deciding nothing:** for each zone, the correlation across teams of the share before week 9 with the share from week 9 on (teams with 50 or more plays of the type in both). It does not remove the crew effect.
- **Integrity (a failure voids the run):** play counts within 1% of CFBD's season files; no repeated play; a zone on at least 90% of passes and of runs; a venue for at least 99% of plays; every fit converged; at least 5,000 test plays of each type.

After the run, nothing in the rule changes. A different rule is a new document and a new test.

## Data handling

Both repos are public. Play rows stay on the runner; no artifact is uploaded. Only counts, errors, intervals, correlations across teams and verdicts are printed and committed.
Only the pull step holds the key.

## Tasks

1. `scripts/cfb-share-{lib,synthetic,run}.mjs`, `scripts/check-cfb-share.mjs`, `scripts/mutate-cfb-share.mjs`, steps in `.github/workflows/cfb-zone-check.yml`.
2. Relay: the pull writes game venues; `cfb-zone-test.yml` takes `test = share`.
3. Run once at the commit that carries this rule. Commit the result to `outbox/cfb-share-result-2026-12-24.json`, matching the sha256 the run printed.
4. Record the verdicts here.

## Done

`outbox/cfb-share-result-2026-12-24.json` exists, its sha256 equals the `RESULT-SHA256` line of the relay run, every integrity field is true, and Status states the verdicts.

## Not in this document

The map itself (field-tonight), the pass/run mix, down-and-distance or score situation, player and defender names, and any display of a predicted value.
