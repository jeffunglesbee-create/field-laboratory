# CC-CMD-2026-12-24-cfb-zone-shares

**Repo:** field-laboratory (LAB-FIRST-A). The run happens on a field-relay-nba runner, because the CollegeFootballData key is that repo's secret.
**Branch:** main, commit directly.
**Status:** DONE 2026-12-24. Verdicts: passes **`SHOW-SHRUNK`**, runs **`SHOW-SHRUNK`** (see Result). The rule below is fixed; no zone share had been computed for this test when it was written. A shape-only pull (counts, venue id type) ran before the commit.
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

## Result (2026-12-24)

Run: field-relay-nba `cfb-zone-test.yml` run 51603288774 (`test = share`), laboratory commit `12b2e1e8051a7e3f4e2fa5b669e772735a2599bd`.
File: `outbox/cfb-share-result-2026-12-24.json`, sha256 `e44827f1bea6b0d1c4979ad0fd524c1914e772b92a01e5a7cfb2b6d81ed521dd` (equals the run's `RESULT-SHA256`). Every integrity field true.
Test: weeks 9-15 and the postseason games pulled so far, 354 games, 20,221 passes and 23,251 runs.

Squared error per play, lower is better (gain against the league share):

| prediction | passes | runs |
|---|---|---|
| league share | 0.73295 | 0.56370 |
| team's raw share | 0.73357 (-0.08%) | 0.55907 (0.82%) |
| team's share, shrunk | 0.73155 (0.19%) | 0.55826 (0.96%) |
| venue alone | 0.73258 (0.05%) | 0.55598 (1.37%) |
| team and venue | 0.73160 (0.18%) | 0.55386 (1.75%) |
| team, defense and venue | 0.73154 (0.19%) | 0.55353 (1.80%) |

- Both tendencies hold: shrunk beats the league share, and still adds once the venue is in.
- Raw pass shares do not beat the league share (interval [-0.00066, 0.00194]). Raw run shares do, and shrunk beats raw for both.
- The best prediction keeps about 54% of a team's difference from the league on passes (at 353 plays) and about 80% on runs (at 399 plays).
- The defense adds something measurable and negligible: -0.00007 on passes, -0.00033 on runs.
- Half to half (before week 9 against after), offense: pass zones 0.24 to 0.55, run directions 0.47 to 0.60. Defense: pass zones 0.02 to 0.22, run directions 0.31 to 0.47.

**A limit of this rule, found on reading the result:** "venue beats league" was described above as showing that crews differ. It does not show that. A venue carries its home team's offense and defense as well as its stat crew.
The flag decides nothing. How much of the venue's effect on run direction is record-keeping was not measured; that needs venue against offense plus defense, which this test did not fit.

**What a map should take from this (a reading, not part of the rule):** on runs the venue alone predicts better than the team's own share (1.37% against 0.96%), so a team's recorded run direction depends partly on where its games were played.
The team-and-venue fit predicts better than the team's share alone (0.55386 against 0.55826; no interval was computed for that pair). A run map should show the team's share with the venue taken out.

## One game against its map (added 2026-12-24, before either game was played)

Owner, "Yes" to: compare where each team actually threw and ran against the two maps (Wyoming at Tulane, San Diego State at UNLV) once the play data is posted.

**What one game can show** (seeded simulation on the frozen maps, 30 passes or 35 runs a team): if a map were exactly right, the game would still sit closer to it than to the
college average only 56 to 62% of the time for seven of the eight team and play-type pairs, and 75% for Wyoming's runs. So this is a description of two games. It gives no verdict on the maps,
and the maps' method is not changed because of it.

**Rule** (`compareGame` and `ACTUAL_RULE` in `scripts/cfb-actual-lib.mjs` are the same thing as code):
- The map is the committed file as shown on the site. Nothing in it is refitted.
- The plays are the game's rows, with the map's zones and exclusions: sacks and kneels out, a play with no zone counted and left out.
- Per team and play type: the game's share in each zone, beside the map and the college average.
- Score: the mean over plays of `brier(map) - brier(average)` (the share test's own `brier`). Negative means the game sat closer to the map.
- Beside each score: how often it would be negative at that many plays if the map were right, and if the average were right.
- A completed game only. A team and type with fewer than 10 zoned plays gets counts and no score.
- Runs are also scored with the game stadium's recording effect added to both the map and the average, because the map has that effect taken out and the game's scorer does not.
  The effect is the share test's team-and-venue fit on games that started before this one; a stadium with no such play gets no second score.

**Done:** one run prints both games as COMPARED; the result file is committed to `outbox/` with its sha256; the owner is told what each team did beside its map and what that does not show.
