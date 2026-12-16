# Session 2026-12-16: the mutation shards cut by cost, eighteen of them

**Owner order, 2026-12-16 21:05Z:** "Chunk that to get that time down, we should never be in a position where an item takes an estimated 8-13 hours to run, not acceptable".
Precedent: 2026-12-15, "it cannot keep taking that long" (eight shards to sixteen; `outbox/cc-session-2026-12-15-shard-bisect.md`).

**Status: BUILT AND VERIFIED LOCALLY. NOT PUSHED. NOT MEASURED ON A RUNNER.** The measurement is the first `verify-full` run on this cut; nothing below claims its number.
Filed under the CC-CMD that already owns this subject (BUILD-ON-A): `docs/CC-CMD-2026-11-03-gate-speed.md`, section "Cut by cost".

## 1. What "8-13 hours" refers to: an assumption, stated

The figure is in no script or doc of this repository (`grep` of `confidence.mjs`, `gate-checks.mjs`, `gate-mode.mjs` and `docs/GATE-TIMING.md`: no printed estimate), and in the session transcript its first
appearance is the order itself. Two readings fit it, both from measured numbers:

| reading | measured | source |
|---|---|---|
| (a) the runner gate, `verify-full`: summed shard job time | 673 job-minutes = 11.2 h over 16 shards; wall clock 54 min | run 49803948461 |
| (b) the local `npm run gate`: its mutation row runs the whole table serially | 590 minutes of mutation work = 9.8 h, plus builds | same run's per-entry costs |

**This session acted on (a).** (b) is unchanged, and section 7 says what it would take. I have not confirmed with the owner which one was meant.

## 2. Measured: why sixteen shards took 54 minutes

Run 49803948461 (13:08:06Z to 14:02:25Z, commit `1ba29175`), each shard's own log:

- Shard job time 33.3 to 53.6 min (mean 42.1). The wall clock is the slowest shard plus about half a minute for the merge; the `full` job read 54 min.
- Per shard: setup about 1.1 min, baseline about 4.1 min, the rest is mutation work. Summed: 17 + 65 + 590 minutes.
- All 2,588 entries were read: 16 logs, 0 unmeasured. Cost per entry runs 0.2 to 190 s. 339 entries (13%) cost 346 of the 590 minutes; 1,130 entries cost 16 minutes between them.
- Cause: the table was cut round robin by position (`ids[k]` to shard k mod n), which cannot see cost. Same job-minutes, uneven split.
- A second measurement of the same sixteen-shard round-robin topology, run 49904215669 (21:03:11Z to 21:53:23Z, commit `e8d40068`, green, gate score 530 of 530): wall clock 50.2 min, shard jobs 32.2 to 49.4 min (slowest shard 7), `full` job success. So the old cut's slowest shard has been 49.4 to 53.6 min on the two runs read this session (52.0 on a third, 49496602916).
- The simple model (cost per entry, setup, baseline) gave 51.7 min for round robin against 53.6 measured (under by 1.9 min, 3.7%); on run 49496602916 it gives 47.4 against 52.0 measured (under by 4.6, 9.7%).

## 3. Premises, each tried against one command (Rule 100)

| premise | command | result |
|---|---|---|
| a shard log gives every entry's cost, not a sample | `node scripts/mutation-costs.mjs --run 49803948461` | 16 logs, 2,588 entries, 2,588 measured, 0 unmeasured |
| cost per entry repeats from run to run | cut from run 49803948461, scored with run 49496602916's costs over the 2,450 ids both hold (scratch script, same functions) | n=18: slowest 34.0 min against 37.6 for round robin and 32.2 for the best possible cut; n=16: 37.9 against 42.2 |
| the in-sample balance can be quoted | same | no: in-sample the n=18 cut reads 32.9, which is optimistic by about 1 min; 34.0 is the number to cite |
| more shards than 18 help | peak of concurrent jobs across the five repositories at 13:08:14Z | 20 jobs ran at once and the longest queue was 66 s: consistent with a cap of 20, **not proven** (the platform's limit was not looked up). 18 shards plus the `full` job are 19 of 20. The floor is the work over the cap: 590 / 19 = 31 min plus about 5 of setup and baseline, about 36 |
| every real call site cuts by the table | `mutation-shards.mjs --self-test`, row "every real cut of the table passes the committed cost table (5 call sites in 4 scripts)", each site mutated | caught (entries `shard-harness-*`, `shard-merge-*`, `shard-compare-*`, `shard-bisect-*`) |

**Predicted slowest shard job on the new cut:** 34.0 (mutation work, out of sample) + 1.1 + 4.1 = 39.2 min; the model's under-prediction on the two measured runs (3.7% and 9.7%) puts it at **about 39 to 43 min**, against 53.6 measured.
That is a prediction. Against the old cut's measured slowest shard of 49.4 to 53.6 min it is 13 to 27% lower, with the same job-minutes and two more jobs.

## 4. What was built (all local, uncommitted until the commit named in section 8)

- `scripts/mutation-shards.mjs` (new): `shardOf(ids, i, n, costOf)`, the longest-processing-time cut. `costOf` is a required argument, so a caller that forgets it throws and no run silently falls back to a cut by position. An id the table does not know costs the table's median, and the count of such ids is printed wherever a cut is used (Rule 91). Equal costs reproduce the old round robin exactly.
- `scripts/mutation-costs.mjs` (new): reads a `verify-full` run's shard logs into `docs/mutation-costs.json`; `--check` reports, and exits 1 on, a table that measured under 90% of the harness's ids, that has over 25% of its ids gone, or whose own cut is more than 10% off balance (`problemsOf`, tested). It is a report for a person, not a gate: see the pre-commit finding below.
- `docs/mutation-costs.json` (new): 2,588 entries, from run 49803948461.
- `scripts/mutation-lib.mjs`, `mutation-merge.mjs`, `mutation-compare.mjs`, `mutation-bisect-plan.mjs`, `mutation-check.mjs`: every cut goes through `shardOf` with the table; a missing or malformed table stops the run (exit 2). `mutation-check.mjs --shard` prints the Rule 91 line: its shard's minutes, the slowest, mean and lightest of the whole cut, and how many ids the table does not know.
- `.github/workflows/verify-full.yml`: sixteen to eighteen in all six places (read together by `scripts/sharded-row-check.mjs`: "18 shards"), and the header paragraph that says why.
- `.github/workflows/mutation-costs-refresh.yml` (new): after a successful `verify-full` run, rebuilds the table from its logs, runs `--check` on it, and commits it when it changed. **It has not run.** "The table refreshes itself" is unverified until its first run.
- `package.json`: `check:mutation-parts` now also runs the two new self-tests.
- `scripts/no-launch-check.mjs`: `EXPECTED_COMMANDS` 79 to 81 and the literals in its end-to-end fixtures (79 to 81, 80 to 82): the two new `--self-test` commands joined the guard's list of browser-free commands. The full check, run under its launch trap before the pin moved: 81 of 81 commands listed, 80 exited 0 with 0 launches, and the 81st (its own self-test) failed on the two rows that assert the pin; nothing launched a browser.
- `scripts/mutation-check.mjs`: 46 new entries (45 for the new modules and one for the harness's file list; section 5); the harness's own file list (`SELF_SOURCES`) and both fixtures' copy lists gained `mutation-shards.mjs`; the existing entry on that list moved to the new list.

## 5. Verified, with the artifact

- Self-tests: shards 25/25, costs 18/18, lib 81/81, merge 37/37, compare 17/17, await 27/27, sharded-row 20/20, bisect-plan 11 checks; `check:mutation-parts` exit 0 as `verify` runs it. `mutation-costs.mjs --check`: PASS (by hand), 2,588 of 2,678 ids measured (96.6%), 90 cost the median 3.5 s, 0 ids in the table are not in the harness, a slowest shard of 33.1 min over a mean of 33.1. Run in a copy of `scripts/`, `docs/` and `.github/` with no `node_modules`, so it needs nothing a runner lacks.
- `check:mutation-anchors` (stranded, anchors, harness self-test): exit 0, 226/226, 2,677 of 2,680 anchors checked, 0 stale (the 3 unchecked were 3 before this work too, not looked into). `workflow-check` 82/82, import purity 3/3, script orphans 3/3.
- **Rule 90: the 45 entries for the new modules, first run 41 caught and 4 SURVIVED.** The survivors were my tests, not the code, and each is fixed:
  - `shard-cost-function-not-required`: the row passed because calling `undefined(id)` throws a TypeError anyway; it now demands the guard's own message for four bad values.
  - `shard-stats-max-is-the-lightest`: the fixture's two shards had equal loads, so max and min coincided; a fixture with loads 10 and 6 replaced it.
  - `shard-harness-reads-no-table`, `shard-harness-cut-ignores-the-table`: the mutation table inside `mutation-check.mjs` holds each of those calls as a `find:` string, and the call-site row read comment-blanked text, so it matched the table's own copy; it now blanks strings too.
  Second run of the 7 involved: 7/7 caught. Final run of all 45: 46/46 (45 entries and the clean baseline), no survivor; every changed file byte-identical to a snapshot taken before the run, `--stranded` clean.
- **One regression of mine, found by `check:mutation-anchors` and fixed:** `mutation-lib.mjs` now imports `mutation-shards.mjs`, and the harness lists every file it loads (`SELF_SOURCES`) and copies that list into two end-to-end fixtures; neither had the new file, so the fixture's child process died on import (`ENOENT .mutation-state`). Fixed in all three places, with its own entry `restart-list-misses-the-shard-module`. With the fix, `check:mutation-anchors` passes 226/226, and the two entries that mutate the file list (`restart-list-misses-a-module`, `restart-list-misses-the-shard-module`) are both caught, 3/3 with the baseline.

### 5.1 What the commit's own door found (the first commit attempt was refused)

- **`check:browser-gate`** refused the commit: `verify.yml`'s step for `check:mutation-parts` "needs a browser", because I had added `mutation-costs.mjs --check` to it and that script spawns `mutation-check.mjs --list-ids`, which the guard reads as a spawner of a browser script. Reading the guard's reasoning led to a design correction rather than an exemption: a coverage gate in `verify` would go red whenever mutations are added faster than a full run can measure them, and only a full run clears it (which needs the commit that tripped it). `--check` is now a report for a person; the refresh workflow no longer gates on it. The cut degrades by design (an unknown id costs the median and the shard log prints how many).
- **`check:no-launch-pin`** refused it next: the pin of 79 browser-free commands was 81 once the two new self-tests joined, and six fixture rows of the checker carry the pin as literals. All moved together; its self-test 72/72, `check:no-launch-pin` ok.

## 6. Not verified, and what verifies it

- **The 18-shard run.** Dispatch `verify-full` on the pushed commit; read the slowest shard job and the wall clock against 53.6 and 54 min, and the Rule 91 line in each shard's log (the cut's slowest, mean, lightest). A measured wall clock over about 45 min means the model's under-prediction is larger than the two runs showed; investigate, do not explain.
- **The refresh workflow.** Dispatch `mutation-costs-refresh.yml` once with the run id of that first measurement; it should either commit a table or say "the table is unchanged".
- **The platform's concurrency limit.** Unlooked-up; the 20 is an observed peak.
- **The cut with a run in flight.** A commit that changes the table while a `verify-full` run is live cannot change that run's cut (every shard job and the merge read the table in the run's own checkout), but I did not run that case.

## 7. What would lower it further, and the reading of the order left open

Each needs an owner decision or a build of its own; none was done.

- **(b), the local `npm run gate`.** Its mutation row runs the whole table in one process, about 9.8 h of mutation work. This session's change does not reach it. The gate already has a path that reads shard artifacts instead of running the row (`GATE_MUTATION_SHARDS` with `scripts/mutation-await.mjs`, today for a run's own artifacts); pointing a local gate at a `verify-full` run of the same commit would make its mutation row cost the runner's wall clock instead. That changes what a local score rests on, so it is a decision, not a build I made on a guess.
- **A5** in `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md`: early exit for the whole-self-test entries (about 246 entries, 7,208 s of serial work documented there; the saving is unmeasured). Held for the owner there.
- **Baseline duplication:** 65 summed minutes of baseline, 4.1 per shard, paid again by every added shard.
- **Affected-only selection on push:** changes what a push proves; owner decision.

## 8. State

Local commit pending in this session; push to `main` needs the owner's approval, and so does the `verify-full` dispatch that measures it. Run 49904215669 (the 16-shard topology on the GIO commit `15507f21`'s tree) is still in flight and is **not** the measurement of this change; dispatching `verify-full` while it runs would cancel it (`cancel-in-progress`).
