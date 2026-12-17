# Session 2026-12-16: the mutation shards cut by cost, eighteen of them

**Owner order, 2026-12-16 21:05Z:** "Chunk that to get that time down, we should never be in a position where an item takes an estimated 8-13 hours to run, not acceptable".
Precedent: 2026-12-15, "it cannot keep taking that long" (eight shards to sixteen; `outbox/cc-session-2026-12-15-shard-bisect.md`).

**Status: PUSHED as `580ca0ac`; MEASURED ONCE on run 49916440786 (section 9). The slowest shard job took 47.6 min against a written prediction of 39 to 43, so the prediction is REFUTED and was investigated (section 9). The refresh workflow ran once, by itself, and FAILED; its cause is found and fixed in `7f129256` and proven by one dispatch (run 49929312526, table `791969d4`).**
Filed under the CC-CMD that already owns this subject (BUILD-ON-A): `docs/CC-CMD-2026-11-03-gate-speed.md`, section "Cut by cost".

## 1. What "8-13 hours" refers to: an assumption, stated

The figure is in no script or doc of this repository (`grep` of `confidence.mjs`, `gate-checks.mjs`, `gate-mode.mjs` and `docs/GATE-TIMING.md`: no printed estimate), and in the session transcript its first
appearance is the order itself. Two readings fit it, both from measured numbers:

| reading | measured | source |
|---|---|---|
| (a) the runner gate, `verify-full`: summed shard job time | 673 job-minutes = 11.2 h over 16 shards; wall clock 54 min | run 49803948461 |
| (b) the local `npm run gate`: its mutation row runs the whole table serially | 590 minutes of mutation work = 9.8 h, plus builds | same run's per-entry costs |

**This session acted on (a).** The owner confirmed it in the session, 2026-12-16 after the push (asked which of the two was meant; answer: "The runner gate, the 16 shards"). (b) is unchanged and was not asked for; section 7 says what it would take.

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

## 4. What was built (landed as `580ca0ac`)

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

- **The 18-shard run.** Done: section 9. One run is one sample; it measured a slowest shard of 47.6 min, over the 45-min line. A second run with nothing else live would separate "this cut" from "this run's neighbours".
- **The refresh workflow.** It ran once, on its own, and failed (section 9.3); the fix `7f129256` is proven by the dispatch of run 49929312526, which wrote the table (section 9.3, last paragraph).
- **The platform's concurrency limit.** Not looked up. Section 9.1 shows the arithmetic of one run that fits a limit of 20 exactly (4 jobs queued = 19 own + 5 others - 20); that is an observation, not the account's limit.
- **The cut with a run in flight.** A commit that changes the table while a `verify-full` run is live cannot change that run's cut (every shard job and the merge read the table in the run's own checkout), but I did not run that case.

## 7. What would lower it further (reading (b) is not wanted: owner, 2026-12-16)

Each needs an owner decision or a build of its own; none was done.

- **(b), the local `npm run gate`.** The owner named (a) as the item meant, so this is recorded and not proposed. Its mutation row runs the whole table in one process, about 9.8 h of mutation work. This session's change does not reach it. The gate already has a path that reads shard artifacts instead of running the row (`GATE_MUTATION_SHARDS` with `scripts/mutation-await.mjs`, today for a run's own artifacts); pointing a local gate at a `verify-full` run of the same commit would make its mutation row cost the runner's wall clock instead. That changes what a local score rests on, so it is a decision, not a build I made on a guess.
- **A5** in `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md`: early exit for the whole-self-test entries (about 246 entries, 7,208 s of serial work documented there; the saving is unmeasured). Held for the owner there.
- **Baseline duplication:** 65 summed minutes of baseline, 4.1 per shard, paid again by every added shard.
- **Affected-only selection on push:** changes what a push proves; owner decision.

## 8. State

Pushed as `580ca0ac` on 2026-12-16 (owner: "Yes, commit and push, and dispatch both workflows"). `verify-full` run 49916440786 measured it (section 9). Run 49904215669 (16 shards, the old cut) finished green before that dispatch. The record commit that carries this section is separate from the code commit. The refresh workflow's fix is proven (section 9.3). The shard-count decision of section 9.4 is ruled in section 10.3.

## 9. Measured: `verify-full` run 49916440786 on `580ca0ac`

Dispatched 22:04:56Z, ended 22:57:21Z, conclusion success; 18 `mutation shard i of 18` jobs, all success. Read from the jobs API and from each shard's own log (`/tmp` copies, not committed).

| | slowest shard job | mean | sum | wall clock |
|---|---|---|---|---|
| run 49803948461, round robin, 16 shards | 53.6 min | 42.1 | 673 | 54 min |
| run 49904215669, round robin, 16 shards | 49.4 min | - | - | 50.2 min |
| **run 49916440786, cut by cost, 18 shards** | **47.6 min (shard 13)** | 35.4 | 637.2 | 52.4 min |

Slowest job: 6.0 min under the first baseline, 1.8 min under the second. The next slowest are 41.5, 41.0, 38.3, 38.0; the fastest is 30.8. The prediction written before the run was 39 to 43 min. **It was wrong, and 47.6 is over the 45 min line, so this section is the investigation (Rule 77).**

### 9.1 The wall clock is set by queueing, not by the cut

Shard 14 waited 18.7 min for a runner and then ran 32.8 min (ended +51.6 of the run's 52.4). Shards 12, 18 and 4 waited 1.5, 4.4 and 5.9 min. The other jobs live at that time, counted over the five repositories' runs, were 5 at 22:05, 2 from 22:11 to 22:23 and 1 from 22:24. This run holds 19 jobs (18 shards and the `full` job, which keeps a slot for the whole run). 19 + 5 = 24; with a limit of 20 that queues 4 jobs, and 4 jobs queued. Shard 14 started at 22:23:46, the minute the others fell to 1 (19 + 1 = 20). The arithmetic fits a limit of 20 exactly. **Not looked up:** the limit itself. What it means: 16 shards held 17 slots and left 3; 18 hold 19 and leave 1, so any two other jobs live at once delay the last shard. Those jobs here were this push's own `verify` (1 to 3 jobs) and the relay's `Repo guards` run (a 40 to 47 min job). The slowest shard job (47.6) is the clean number; the 52.4 min wall clock is not a clean measure of the cut.

### 9.2 Shard 13 is a slow job, not a slow set of entries

The cut gave every shard 33.1 min of table cost. Measured mutation work per shard ran 26.9 to 40.4 min; shard 13 was 40.4 (1.22 times its table cost) and had a 7.2 min lead-in (checkout, build, baseline; the middle shard's is about 4.0), which is 47.6 in all. Over all 18 shards measured work was 554.4 min against 595.5 predicted (0.93), so the table is not biased. The test that separates "these entries are slow" from "this job was slow": the same entries in run 49904215669, on other jobs. Median of measured cost over table cost, entries of 5 s or more (66 per shard):

| shard | this run | run 49904215669 |
|---|---|---|
| 13 | 1.16 | 1.01 |
| 12 | 1.11 | 1.03 |
| 6 | 1.14 | 1.01 |
| 9 | 1.11 | 1.02 |
| 17 | 0.86 | 1.04 |
| 15 | 0.93 | 1.00 |

The entries cost what the table says on another job and 16 percent more on shard 13's, so job speed varies by about 0.86 to 1.16 here, a spread of 1.35 between the fastest and the slowest. A cut fixed before the run cannot see that. **Not identified:** what made the jobs differ (runner hardware, neighbours on the host); the logs cannot say. **The premise refuted:** the prediction took the model's 4 to 10 percent under-prediction as the error; the run shows a spread several times that.

### 9.3 The refresh workflow ran by itself and failed (done-condition item 4 is NOT met)

`mutation-costs-refresh.yml` fired on `workflow_run` at 22:57:23Z, two seconds after the run ended (run 49926314866), and failed at the step "Read the run's shard logs and rewrite the table": `gh api repos/.../actions/jobs/153843309657/logs failed (exit 1): the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway`. The runner's `gh` refuses log text that holds escape codes; the sandbox's `gh` (2.89.0) has no such flag and did not refuse, which is why the local build of the table worked. The commit step was skipped and `docs/mutation-costs.json` is unchanged. My defect, found by the first run: nothing before it could have failed this way, because every test fakes `gh`.

**The fix** (`scripts/mutation-costs.mjs`): the flag is passed exactly where `gh` knows it. `readRun` asks `gh api --allow-escape-sequences rate_limit` once; only an `unknown flag` answer means the flag is missing (an old `gh` such as the sandbox's 2.89.0 has neither the refusal nor the flag), and every other answer leaves the flag on, so a network error fails the real call with its own reason. It is not a retry and not a second path: one argument list per environment (`ghArgsOf`). Self-test 18 to 22 rows: two run the real spawn path against a `gh` that is a file on `PATH` (one that refuses the log without the flag and answers with it; one that rejects the flag as unknown), and two pin the answer's reading and the argument order. **Rule 90:** seven entries (`cost-gh-*`) break each part and all seven are caught (8/8 with the baseline); the tree was byte-identical afterwards and `--stranded` is clean. **Verified here:** with the sandbox's old `gh`, `--run 49916440786` read 18 shard logs, 2,679 entries, 2,679 measured, 0 unmeasured, 554.5 minutes (written to a scratch file, not to the table). **Then verified on the runner** (the stub had modelled its `gh` from the one refusal message the run printed): `mutation-costs-refresh.yml` dispatched once with run id 49916440786 (run 49929312526, success, 23:13:59Z) read 18 shard logs, 2,679 entries, 2,679 measured, 0 unmeasured, and committed `docs/mutation-costs.json` as `791969d4`. So the runner's `gh` takes the flag after `api` and reads the log. `node scripts/mutation-costs.mjs --check` on `main` afterwards: 2,679 of the harness's 2,686 ids measured (the 7 unmeasured are the new `cost-gh-*` entries, costed at the median 3.4 s), 0 table ids not in the harness, the cut into 18 shards predicts 30.8 minutes of mutation work for every shard; PASS. Item 4 of the CC-CMD is met. **Then measured:** a `verify-full` run on this new table, section 10.

### 9.4 What this leaves, and the decision it needs

Cut by cost works as built (the table is not biased, every shard got 33.1 min of table cost) and moved the slowest job from 53.6 to 47.6 min, short of its target. What would move it further is a different kind of change, and each is the owner's call: **(a)** keep 18 and accept queueing when other runs overlap; **(b)** go back to 16 shards under the cost cut (headroom of 3 slots, a slower slowest shard); **(c)** replace the static cut by a shared queue the shards pull from, so a slow job takes fewer entries and a fast one more, which the measured spread of 1.35 argues for and which is a build of its own. Ruled in section 10.3. **Also:** a refresh writes one run's costs, so each entry then carries the speed of the job it ran on (0.86 to 1.16 here); averaging with the previous table would damp that. Not built.

## 10. Measured again, on the refreshed table: `verify-full` run 49931078968 on `f9a601da`

Dispatched 2026-12-16 23:23:59Z (owner: "Yes, dispatch verify-full"), ended 2026-12-17 00:09:30Z, success. The commit holds the table `791969d4` (run 49916440786's costs). One lab `verify` run was live with 1 job at dispatch; no shard waited (the latest of the 18 started 0.4 min after the run), so this wall clock is not queue-bound.

| | slowest shard job | mean | sum | wall clock | queue |
|---|---|---|---|---|---|
| run 49803948461, round robin, 16 | 53.6 min | 42.1 | 673 | 54 min | 66 s |
| run 49904215669, round robin, 16 | 49.4 min | 40.8 | - | 50.2 min | - |
| run 49916440786, cost cut (first table), 18 | 47.6 min | 35.4 | 637.2 | 52.4 min | 18.7 min |
| **run 49931078968, cost cut (refreshed table), 18** | **44.5 min (shard 13)** | 36.3 | 653.5 | **45.5 min** | none |

The slowest job is 9.1 min under the first baseline, 4.9 under the second and 3.1 under the first cut. The wall clock is 8.5 min under 54. **Against the prediction written before the first run (39 to 43 min) it is still 1.5 min over**; it is under the 45 min line, so nothing further is opened on it. The sum of the job minutes did not fall (653.5 against 673): cutting finer lowers the wall clock, not the work.

### 10.1 What the second run adds

- The table is unbiased: 569.1 minutes measured against 554.9 predicted (1.026). Per shard, measured over predicted ran 0.87 to 1.24, the spread of run 49916440786 again (0.81 to 1.22).
- **Shard 13 was the slowest job in both 18-shard runs** (47.6 min, 1.34 times the mean; 44.5 min, 1.23 times). Its work ran 1.24 times its table cost here (38.2 against 30.8 min) with a lead-in of 6.3 min.
- **It follows the job, not the entries.** The two runs cut shard 13 differently (6 of its 143 entries are in both). The entries of 5 s or more that were in shard 13 in the first run and elsewhere in this one ran 0.85 times as long here (63 entries, 35.6 to 28.1 min); the ones that moved into shard 13 ran 1.19 times as long (63 entries, 26.2 to 33.3 min); the 1,063 entries in neither ran 1.03 times. So the same entries are faster off shard 13 and slower on it.
- **Not identified why.** Across the two runs the per-index durations barely correlate (r = 0.18, n = 18), so there is no general index effect; only 13 repeats. By chance the second run's slowest job is the first's with probability 1/18. The CPU-bound build step that every shard runs identically ranked 3rd slowest of 18 for shard 13 in both runs (26.7 and 27.4 s against medians of 21.9 and 23.3), while `npm ci` (network) ranked 5th and 18th. That is consistent with a slower host for index 13 twice and does not show one. A third run would say more; I did not dispatch one.

### 10.2 The options the owner was asked to rule on

The static cut now yields a slowest job about 1.23 times the mean (44.5 against 36.3 min). **(c)**, a shared queue the shards pull from, would remove that spread; a mean plus lead-in estimate is about 37 to 38 min, which is a calculation from these two runs, not a measurement. **(a)** keep 18 as it is (45.5 min when nothing else is live, up to 52.4 when two other jobs are). **(b)** 16 shards would hold 17 slots and leave 3; its slowest job is not predicted here. Ruled in 10.3.

### 10.3 Ruling (owner, 2026-12-17): keep 18

Asked which of (a) keep 18, (b) 16 under the cost cut, (c) a shared queue, with a recommendation of (a), the owner answered "Yes, record keep 18 and commit and push". **The topology stays at 18 shards cut by cost.** No workflow change follows. What the ruling leaves standing, measured: the wall clock is 45.5 min when nothing else is live and was 52.4 when two other jobs were; the static cut leaves a slowest job about 1.23 times the mean. **Revisit (b) only if queueing shows up again on a quiet day.** (c) is not built and not filed: it needs a coordinator the runner VMs can share, the baseline steps and the merge's "the table's cut" rule would change, and the gain is an estimate of at most about 7 min on the dispatched runs (about 26 a month at the 2026-08-17 to 2026-12-16 rate of 124 runs, 18 scheduled and 106 dispatched), unmeasured.
