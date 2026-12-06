# Session Record: `uefa-knockout-leg-v1` pre-registered, then its league-phase inputs captured

- Date: 2026-12-06
- Repo: `field-laboratory`
- Scope: `outbox/forecast-knockout-leg-prereg-2026-12-06.mjs` (the rule), `.github/workflows/uefa-league-phase-bsd-capture.yml` (the input capture), this entry. The scorer, runner and independent recomputation are separate commits that follow.
- Authority: the owner's "for pre-registering, go with Claude's best recommendations and explain what they are", and the owner's order of work: dispatch `verify-full` on `origin/main`, write the rule block while it runs, commit the rule only after `verify-full` finishes green, then score. No ESPN request is made by any file in this entry. No Drive upload was dispatched.
- CC-CMD: `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (BUILD-ON-A), the "Addendum 2026-12-05 (night)" and the owner's UEFA brief "Pre-Registered Knockout Leg Line". Its Status is PARTIAL and "Not in scope: knockout-tie forecasts" stands until the rule's verdict says BUILD. This entry builds none of the F# change.

## Order of work, with the times that fix it

| step | fact |
|---|---|
| `verify-full` dispatched | run `47585611126`, `workflow_dispatch`, `origin/main` at `8d077468`, created 2026-12-06T00:02:37Z |
| `verify-full` finished | `completed/success` at 01:24:21Z, 82 minutes; the `full` job and mutation shards 1 to 8 all success (the earlier two runs were 78 and 86 minutes) |
| rule committed | `38a97ae2`, pushed to `main`; the RULE block hashes to `fd66e808027063aeced9f031f407d3b8e3370f74fd0cc4d1d11856c1f15204c9`, recomputed from `origin/main` after the push by the file's own recipe (sed, `head -c -1`, `sha256sum`) and equal to the hash in the commit message |
| nothing scored | no model number existed on any knockout leg when the rule was committed |

## What the rule is (the recommendations, and where each is written)

All of it is inside the rule block, which is the only authority. In one line each: one gating candidate (`uefa-table-v1`, constants frozen) with `scoreline-poisson-v1` reported beside it; inputs are each club's frozen end-of-league-phase table joined by BSD team id; the target is BSD's row score (the 90-minute score), 132 legs of 66 ties, the three finals reported apart; base rate 122/43/69 over 234; Brier against the base rate with z clustered by tie; Look 1 at z <= -2.241402728, else Look 2 pooled with 2024-25 at z <= -1.780464342; BUILD also needs the Leg 1 and Leg 2 cells each at z <= +1.0 and the home-win slope within 1.96 SE of 1; G3 integrity stops are repaired in tooling, never in the rule; an independent recomputation must agree to 1e-9.

## Premises tried before the rule was fixed (Rule 100), each against one command

| premise | command | result |
|---|---|---|
| the base counts are 122, 43, 69 over 234 | read `outbox/forecast-fit-uefa-2026-11-27.txt` line 9 | base shares 0.521 / 0.184 / 0.295, which are 122, 43 and 69 over 234 to three places; the replication rule states the counts; the rule says it did not recount them |
| the league phase has 144, 144 and 108 matches | D1 query on ARCHIVE_DB (`regular_season_games`, `league LIKE 'UEFA%'` minus Qualifying, 2025-09-01 to 2026-01-31) | 144 (Champions), 144 (Europa), 108 (Conference), 0 unscored; 32 distinct (league, date) pairs |
| the rule's pinned knockout bundle sha256, byte count and event counts are the committed file's | G3 checks a1 to a5 of the new runner against `data/uefa-knockout-bsd-2025-26.json` (counts only, no score) | all five pass: `e8bb8857...cf7e`, 82754 bytes, 135 events, 132 legs, 3 finals, 66 second legs, 66 of 66 linked and swapped, 135 of 135 finished and `ninety` equal to the row |
| a name join of knockout clubs to league-phase clubs would work | D1: knockout clubs with no league-phase row of the same competition by name | 4 rows, all finals ("SC Freiburg" against 14 rows spelled "Freiburg"; PSG is "PSG" in 16 Champions League rows and "Paris Saint-Germain" in the final, by a second D1 query; the Conference final carries a different league label). The rule therefore joins by BSD team id |
| `scoreline-poisson-v1` in the rule is `SeasonForecast.expectedGoals` | read `src/SeasonForecast.fs` lines 104 to 113 | same shrinkage, same lambdas; constants as in the rule |
| the legs seen before the rule | recomputed from the committed bundle and from this session's probe results | **19** of the 132 legs had their scores displayed (ids 7378 to 7385, 7585, 7589, and the nine legs that went to extra time or a shootout), up to 28 counting those nine ties' first legs; 10 knockout events of 2024-25 (ids 304580, 304613 to 304621); league-phase matches 2177, 2182, 2088, 304519. A lower bound, stated as one in the rule |

## Corrections to my own drafts, found before the commit

1. The first SEEN paragraph said "at most 9 of 132" legs seen and carried a garbled phrase ("UEL-free") and wrong dates for the 2024-25 ties. The recomputed figure is 19 (up to 28), and the 2024-25 events are both legs of five Champions League playoff ties.
2. The rule carried `completedPerCompetition: 189 / 189 / 153` as if read from BSD. It comes from an ESPN read-only dry run of an earlier session (an inherited count). It is out of the frozen constants now and the prose says so.
3. "Knockout clubs are the 24 best of each league phase" was a claim about the format that I had not probed. It now says the clubs that advanced, and that the narrower-spread expectation is an expectation.

## What was verified about the tooling (Rule 90), on synthetic data only

`node scripts/check-uefa-knockout-leg.mjs` (not yet committed when the rule was): 67 checks, then 45 deliberate breaks of the scorer, runner and independent module, each anchor asserted to occur once, 45 of 45 caught. Two things it showed about my own work: a first run reported every break "caught" while its baseline was red (a red baseline makes every mutant look caught; the mutant part now refuses to start unless the baseline is green); and a break I had assumed harmless (dropping the length test in G1) changed the verdict on 4 of 4001 random inputs, so it became a real test row instead of an "equivalent" mutant. The rule's `decide()` has 34 input rows (every boundary, both looks, non-finite and non-number inputs) and 19 mutants of it are caught.

## Differences from what the owner expected, reported in chat

The `verify-full` window was about 80 to 90 minutes and not 20; `89088877` is a field-tonight commit, not a lab one; and the run scored `origin/main` at `8d077468`, which already held the two capture commits of 2026-12-05.

## Not done

- The league-phase bundle (the workflow is in this commit; its run is the next step), the scorer, the runner, the independent recomputation and their harness: committed after the rule, each leaving the RULE block alone.
- The run on a runner at a later checkout, the verdict, and the CC-CMD addendum with it.
- Look 2's G3 for the 2024-25 bundles: built only if Look 1 says CONTINUE TO LOOK 2, after a request budget is measured.
- The licence of the BSD data is not assessed (STANDARDS Rule 45): flagged for a human.

## HEAD progression

`fb8c62de` (origin/main on arrival, after `verify-full`'s gate records) -> `38a97ae2` (the rule) -> this commit (the league-phase capture workflow and this entry).
