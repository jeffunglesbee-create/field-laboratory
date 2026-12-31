# GIO: trend analysis, for a team (2026-12-31)

Plan: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, section 7, capability 2: "Trend analysis: Compare performance across
games, periods and seasons." Owner order, 2026-12-31: "Yes, build the team-only trend", with four limits: this
repository only; a new `src/Trend.fs` on the existing `TrendInput`, leaving `Intelligence.fs`, `PlayerRun.fs` and the
player plan alone; a different question from the notebook's "Recent form drift"; and "Report a trend only if it beats
chance. The red-card test only handles counts, so write one for averages (shuffle the match order)."

## Built

- `src/Trend.fs`: `Trend.direction`. One straight line through every match, oldest first. Reported when the line moves
  by the rule's `Move` or more from first to last and fewer than 1 in 20 shuffled match orders make a line as steep.
- The chance test: 10,000 shuffles of the match order from a fixed start (Park and Miller's generator, in floats, so
  .NET and JavaScript agree), counting orders as steep either way. The share is (hits + 1) of 10,001.
- `data/nba-team-runs-2026-12-31.json`: the archive's games for the Hornets, the Trail Blazers and the Kings, each with
  ESPN's word on preseason or regular season (`data/PROVENANCE.md`).
- `src/Suite.fs`: group "Trend", ten rows, each with its counterexample. `src/Fixtures.fs`: the file's path and reader.
- `scripts/mutation-check.mjs`: nine entries.
- `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`: the third analysis, and a line under section 4, which still said no
  analysis was implemented.

Not touched: `src/Intelligence.fs`, `src/PlayerRun.fs`, `src/Change.fs`, `src/ArchiveBrief.fs` (the drift is as it
was), `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, and every other repository.

## The paragraph, from real results

"Scoring margin for Hornets rose over 32 matches, by about 0.9 points a match. A straight line through all 32 runs from
-16.1 at the first to +11.2 at the last. Of 10,000 shuffled orders of the same 32 results, 21 were as steep."

Beside it, also real:

- Trail Blazers: the line falls 16.7 points over 33 matches, and 621 of 10,000 shuffled orders are as steep. Not
  reported.
- Kings: the line moves 0.3 points over 31 matches. Not reported.

## A premise that was wrong, and the command that showed it

I took the archive's NBA rows from October on as the season. They are not: `phase` is empty on every row before
2026-11-30, and ESPN's scoreboard for the same event ids marks 67 of the 564 as preseason (the Hornets' first four
among them). With preseason in, the Hornets' line read 28.7 points over 36 games and the Trail Blazers cleared the
bar (210 of 10,000); regular season only, the Trail Blazers do not. The fixture carries ESPN's season for each game and
the suite reads regular-season rows only.

The same read found one score that differs between the two sources: `NBA_2026-10-16_e401901822`, preseason, archive
Grizzlies 117 to 98, ESPN 116 to 98. Not investigated further. It is in the fixture as each source gave it, and outside
what the suite reads.

## All 30 teams, once (not committed as a check)

A JavaScript copy of the test, written before the F#, was put to every NBA team's regular-season margins from the same
two reads. Three cleared the bar: the Hornets (21 of 10,000), the Timberwolves (258) and the Bulls (372). Chance alone
would clear about 1.5 of 30. So the bar is a bar for one team, and that is the fourth limit on every finding. The F#
gives the same counts as that copy for the three teams in the fixture (21, 621, and the Kings stop before the test);
the other 27 were read by the copy only.

## Where this stops

- No caller outside the suite: no page, route or writer reads a trend. Nothing outside this repository changed.
- The team is an ESPN id. No FIELD id.
- One measure (scoring margin), one sport, one season to date. The rule (move 10 points, 10 matches) is the suite's,
  chosen for these rows; nobody has ruled on it.
- The archive's 564 rows are what it holds; whether it holds every game each team played was not checked.
- A straight line. A team that fell and then recovered reads as no direction.

## Checked here

- Build: `npm run build`, 0 F# errors.
- `VerifyMain`: 722 of 722 (712 before).
- Nine new mutations, run alone with `--ids`: 9 of 9 caught, 0 survived. `mutation-check --anchors`: checked 2860 of
  2863, 0 stale.
- The confidence gate, in this container with its browser: 22 of 23 rows passed, 510 of 530 by weight (96%). Rows 1 to
  15 in one `node scripts/confidence.mjs` run, which I stopped when it reached row 16, the full mutation table; rows 17
  to 23 one by one with the page served, after a clean rebuild.
- Not run here: gate row 16, "breaking each invariant makes a check fail", the full table of 2,863 mutations. Of it, the
  nine new entries and the anchors were run. `verify-full.yml` runs the table on a runner.
- Also run, each exit 0: `check:verify-panel` (18 of 18; the page's Verify panel loads the new file), `check:tabs`,
  `check:import-purity`, `check:script-orphans`, `claim-check` (both modes), `check:clean-source`, `check:proof` (144 of
  144), `docs-check`, `unused-check`, `check:no-bdl`, `check:secrets`.
- The stopped gate run had a mutation on `src/Desk.fs` when I stopped it; the harness restored the file, and
  `mutation-check --stranded` found no marker. It also rewrote `outbox/metrics-tab-latest.png`, which I restored from
  the index.

## Built, pushed and taken back the same day: the cutoff setting and the many-measures rule

While the first commit's `verify` was running the owner sent the rule (shuffle whole matches, the cutoff as a
parameter, a measure passing only if at most 1 shuffle in N moves any measure that far, fixed seed). I built it and
pushed it as `e648fea8`. The owner then wrote: "No change to Trend.fs now. The cutoff setting and the many-measures
rule wait for the player plan's step 5." That arrived after the push. This commit reverts `e648fea8`: `src/Trend.fs`,
`src/Suite.fs`, `scripts/mutation-check.mjs` and the contracts document are byte for byte what the first commit
(`96e584a9`) left, checked with `git diff 96e584a9 -- . ':!outbox'`, which prints nothing.

What `e648fea8` held, for step 5 to read in the history and not to rebuild from memory:

- `Trend.Rule.OneIn` and `Trend.directions` (several `TrendInput`s of the same matches, one order per shuffle for every
  measure, each lean in units of the measure's own spread, a measure's count being the shuffles in which any measure
  moves as far). `Intelligence.fs` was not changed by it.
- Measured on the Hornets' 32 regular-season games at 1 in 60, margin, points scored and points allowed together:
  margin 65 of 10,000 (reported), points scored 196 (not reported; alone, 85), points allowed under the move. A
  JavaScript copy written first gave the same three counts.
- Seven suite rows and five more mutations; 729 of 729 and 14 of 14 caught at that commit.
- Not built in it: covering every arrangement when there are few.

Its `verify` run (52895309044) had not finished when this revert was pushed. The first commit's run (52893502638) was
cancelled by the second push. So no runner result exists for either commit; the run on this commit is the one to read.

### Checked here, after the revert

- `npm run build`, then `VerifyMain`: 722 of 722.
- `mutation-check --anchors`: 0 stale. The nine trend mutations of the first commit, run again: 9 of 9 caught.
- The tree outside `outbox/` equals `96e584a9`, on which 22 of 23 gate rows passed here. The gate rows were not run
  again on this commit. Not run: the full mutation table.

## Correction, same day: the preseason count in `data/PROVENANCE.md`

It said 11 of the 109 rows are preseason. The file has 13 (Hornets 4, Trail Blazers 4, Kings 5; 12 distinct games),
counted from the file on `main`. The owner found it. I had written 11 from subtraction done in my head and never
counted it. The regular-season counts beside it (32, 33 and 31) were right, and nothing the suite reads changes.

Owner rulings with it: the margin rule's two numbers (10 points, 10 matches) stay, with no ruling until something
reads the trend; no caller tonight; `src/Trend.fs` stays as it is on `main`.

