# Claude Code Command — the F# compiler inside Fable crashes on the CI runners, about once in a hundred builds

**Branch:** main — commit directly, do not create a feature branch or PR
**Repo:** field-laboratory
**Filed:** 2026-11-03, as the follow-up `docs/CC-CMD-2026-11-03-gate-speed.md` requires (Rule 87.4: its answer to the crash is a bounded, counted repeat, and the cause is not known).
**Confidence gate:** `npm run gate` >= 95 before any commit that lands. A pin of the SDK version would change what every workflow builds with.
**Status:** **DONE 2026-11-03, on the second branch of done condition 2: no factor was found at this power; the repeat in `scripts/build-steady.mjs` and the harness stays.** Task 1 ran (run 41649197891, `outbox/fable-crash-probe-latest.json`): 400 builds, 1 crash. Landed as `fcb8556` after a gate on the landing tree (run 41652648922, 530/530, ledger `bf487aab59f5-45f06491eb07`, gate step 975 s, run 17 min 45 s); `verify` run 41655707008 green, including the new step `The compiler-crash probe counts what it should`; the deploy that carries it, run 41656472547, green. The report to file upstream is drafted in `outbox/fable-crash-upstream-report.md`; filing it is the owner's (it posts outside this repository). A fault in the repeat itself (it compiled nothing) was found and fixed 2026-11-11: see the last section.

```bash
git remote get-url origin | grep -q field-laboratory || { echo "WRONG REPO"; exit 1; }
git pull; git log --oneline -5
```

## What was measured (2026-11-03; nothing here is a cause)

| fact | value | where |
|---|---|---|
| the signature | `error FSHARP: internal error: Object reference not set to an instance of an object. (code 193)`, reported at many files of the project at once, for source that compiles; the same crash also prints diagnostics that look real: code 72 and 752 ("Lookup on object of indeterminate type"), code 1 ("the type ... is not compatible with ..."), "A unique overload for method 'DateTime' could not be determined" | run 41614410302, job 125844142720 (`mutation shard 1 of 8`, step `Build`) |
| rate on the runners | 2 to 4 failed builds in the ~260 `--build full` builds of each whole-table equivalence run (runs 41590393392, 41603976677, 41614404411), 1 plain `npm run build` in the 9 builds of one scored gate; none in about 800 `--build watch` compiles, where one long-lived process does the checking | `outbox/mutation-equivalence-latest.json` (`crashRetries`), the run logs |
| clustering | three builds in a row crashed once (reference shard 3, run 41603976677, the restore of `venue-reading-serves-only-its-own-name`), and the repeat budget of two was spent | run 41603976677, job 125809151719 |
| where in the project | files under `build/fable_modules/Thoth.Json.10.5.1/` (Decode.fs, Types.fs: Fable's copies of a package's sources), and `src/` files | the same logs |
| the runner | ubuntu-26.04 image 20261025.179, .NET SDK 10.0.403 (`setup-dotnet` `10.0.x`), Fable 5.13.0 | the `Set up job` and `setup-dotnet` lines |
| the sandbox | SDK 10.0.113. One crash in the first harness run of `narrative-second-wind-off-by-one` under `--build full` (Thoth.Json `Types.fs(33,1)`); none in 12 clean `npm run build`, none in 16 builds each straight after a source change, none in 6 plain `dotnet fable` of that mutated file into fresh directories | this session |
| what is already done about it | `scripts/mutation-lib.mjs` repeats a failed build and believes a diagnostic only when the next build says the same first thing; `scripts/build-steady.mjs` does that for the CI build steps | `docs/CC-CMD-2026-11-03-gate-speed.md`, `outbox/cc-session-2026-11-03-gate-speed.md` |

Hypotheses, none tested: the newer SDK's F# compiler checking in parallel (a race on a shared structure); a race on the package sources Fable copies under `build/fable_modules` while the checker reads them; memory pressure on a 7 GB runner; a difference between SDK 10.0.113 and 10.0.403.

## Rulings this must not undo (BUILD-ON-A)

- `docs/CC-CMD-2026-11-03-gate-speed.md`: the repeat is bounded, announced and counted, and a real failure still fails; do not widen it, and do not remove it until a cause is fixed and measured.
- No fallbacks: the answer to the crash is the cause, not another repeat. If the cause is the SDK, the workflows pin the SDK; if it is a compiler option, the project sets it; neither is a fallback.
- `src/` is not touched without the Rule 39 diagnostic written first.

## RESULT of Task 1 (run 41649197891, 2026-11-03, ubuntu image 20261026.180.1, 4 cores, Fable 5.13.0; 100 builds per cell in two jobs of 50)

| cell | builds | crashes | rate (95% interval) | mean per build |
|---|---|---|---|---|
| SDK 10.0.403 (the image's), fresh outDir each build | 100 | 0 | 0.0% (0.0 to 3.7%) | 21.7 s |
| SDK 10.0.113 (pinned by a `global.json`), fresh outDir each build | 100 | **1** (part 1, build 14) | 1.0% (0.2 to 5.4%) | 20.0 s |
| SDK 10.0.403, one outDir reused | 100 | 0 | | 0.8 s |
| SDK 10.0.113, one outDir reused | 100 | 0 | | 0.9 s |

The one crash: `./build-14/fable_modules/Thoth.Json.10.5.1/Types.fs(33,1): (37,6) error FSHARP: internal error: Object reference not set to an instance of an object.`, the same
signature and the same file as the harness runs. What this says, and does not:

- **The SDK version is not the cause.** The crash happened on 10.0.113, the sandbox's SDK, as well as on the runner's 10.0.403 in the harness runs. It cannot rank the two: 1 in 100 against 0 in 100 is inside either's interval.
- **The rate on an idle runner is low:** 1 in 400 builds pooled (0.25%, 0.04 to 1.4%), 1 in 200 fresh compiles (0.5%, 0.09 to 2.8%). The harness runs saw two or more failed builds in about 260 (about 1%), and the sharded gate lost builds three times in four runs. The probe's interval contains both, so it neither confirms nor refutes that the harness context (browser checks and a server running in the same job) raises it.
- **The "reuse" cells measure the cache, not the compiler.** A reused output directory with an unchanged source is a cache hit (0.8 to 0.9 s a build), so those cells hold 2 real compiles each, not 100. The harness's pattern (a source change between builds in one directory) was not probed. That is a design flaw of this probe, stated here instead of rerun: a probe that touches a source file between builds would have to run about 1,500 builds per cell to tell 1% from 0.1%.
- **Nothing fails faster on one cell**, so nothing is pinned. The decision recorded is the one already in force: repeat, count, print; the count is in every merge line (`failed builds repeated`).

## TASK 1 — a probe that counts (CI-as-proxy, Rule 89: the artifact is the count)

`fable-crash-probe.yml` (trigger file `outbox/.trigger-fable-crash-probe`), a matrix of cells, each running 60 `dotnet fable src/Laboratory.fsproj --outDir <fresh>` builds in a row and writing `{cell, builds, crashes, firstSignature, secondSignature}` to `outbox/fable-crash-probe-latest.json`. Cells: SDK 10.0.113 against 10.0.x latest (pin with `setup-dotnet`); a fresh outDir each time against the same outDir; an idle runner against one with a second `dotnet fable` running (a stand-in for the shards). The comparison is the rate per cell with its denominator, not a pass.

## TASK 2 — the cause, if the probe finds a cell that does not crash

Name the factor (the SDK version, the shared outDir, load), reproduce it with ONE command, fix it where it lives (the workflow's SDK pin, a project option), and then remove the repeats from `scripts/build-steady.mjs` and the two build steps. If every cell crashes at the same rate, say so with the numbers and keep the repeat as the measured answer; file the upstream report with the signature.

## DONE CONDITION — every line an artifact

1. `outbox/fable-crash-probe-latest.json` with a denominator per cell.
2. Either a one-command reproduction and a fix whose scored gate shows `failed builds repeated: 0` across two runs, or the upstream report and the rate.
3. `verify` green on the landing commit.

**What this does not prove:** that the crash is the same crash in every cell (the signature is compared, not assumed); that 60 builds per cell is enough to see a rate below 2% (the probe prints the confidence bound).

## Occurrences found after this CC-CMD closed (BUILD-ON-A: counted here, not filed again)

### 2026-11-09, `live-check` run 42690276129, attempt 1

| fact | value | where |
|---|---|---|
| the occurrence | attempt 1 (job 129407885849, 20:09:51Z to 20:10:39Z) failed at step 7, `Build (the venue table this check derives its expectation from)`: `dotnet tool restore` and a plain `npm run build`, on the deploy of `3429152`. Steps 8 to 17, every check of the deployed page, were skipped. Attempt 2 (job 129409113140) on the same commit ran all of them and passed | `gh api repos/jeffunglesbee-create/field-laboratory/actions/runs/42690276129/attempts/{1,2}/jobs` |
| the signature | 68 ` error FSHARP` lines: 44 `internal error: Object reference not set to an instance of an object. (code 193)`, the first printed at `./build/fable_modules/Thoth.Json.10.5.1/Types.fs(33,1): (37,6)`; the other 24 carry codes 72 (9), 752 (4), 39 (4), 1129 (4), 41 (2) and 1 (1). 29 lines are in Thoth.Json's sources (Decode 22, Extra 4, Encode 2, Types 1) and 39 in nine `src` files (Scoreline 8, Desk 8, Program 7, Journalism 7, Fixtures 3, Suite 2, Stamina 2, Scoreboard 1, Lineups 1). After them: `Extra.fs(1,1): error EXCEPTION: Cannot find user entity Thoth.Json.ExtraCoders`, a stack trace through `Fable.Transforms`, `Compilation failed`, exit 1 | the job's log, `gh api repos/jeffunglesbee-create/field-laboratory/actions/jobs/129407885849/logs` |
| against the signature row above | job 125844142720 (that row's log): codes 72 (9), 752 (4), 41 (2) and 1 (1), 43 lines of code 193, 59 ` error FSHARP` lines in all, and no line of code 39, code 1129 or `Cannot find user entity`; the other log this CC-CMD cites by job, 125809151719, has none of those three either. This occurrence has the same codes plus 1 more line of code 193, 4 of code 39 and 4 of code 1129 (59 + 9 = 68), both of the last two about `ExtraCoders`, and the entity line. Code 39 for `ExtraCoders` is listed in `outbox/fable-crash-upstream-report.md`; code 1129 and the entity line are in neither that report nor this CC-CMD | the logs of the three jobs |
| the runner | ubuntu-26.04 image 20261101.186.1, .NET SDK 10.0.403 (runtime 10.0.14), Fable 5.13.0, the same in attempt 2 and in the green `live-check` of `0827a1f` (run 42683554851); the image build is a third one, after 20261025.179 and 20261026.180.1 above | the `Set up job` and `setup-dotnet` lines of each log |
| the count | this tree, the content of `3429152`, was built 5 times that the session knows of: the sandbox, `verify` run 42689207143, `deploy` run 42690116309 and the two `live-check` attempts. 1 crashed | those runs |
| where the repeat is | `scripts/build-steady.mjs` is used by `.github/workflows/verify-full.yml` (line 170) and `.github/actions/mutation-shard/action.yml` (line 54) only. `verify.yml` (line 254), `deploy.yml` (169) and `live-check.yml` (107) run a plain `npm run build` | `grep -rn 'build-steady\|npm run build' .github` |
| what was done | nothing in a workflow or in `scripts/`. The ruling above (do not widen the repeat, do not remove it until a cause is fixed and measured) stands. Whether the plain build in `live-check`, `verify` and `deploy` gets the repeat is the owner's call | `docs/CC-CMD-2026-11-09-venue-review-remainder.md`, `outbox/cc-session-2026-11-09-fit-c.md` items 26 and 27 |

**What this does not show:** whether code 1129 and the entity line mark a different failure or the same one with a different consequence; the cause, which is still not known; a rate for the three plain builds, because the number of builds they have run was not counted (the rates above, 1 in 400 on an idle runner and about 1% in the harness runs, come from the probe and the harness, not from these steps).

### 2026-11-11, one shard in each of two `verify-full` runs: the repeat of the crashed build compiled nothing

Built and verified the same day (below). This is the repeat's own fault, not a new crash: the crash is the one above; what failed was `scripts/build-steady.mjs` reporting a repeat that did not repeat.

| fact | value | where |
|---|---|---|
| the occurrences | `verify-full` run 42967615166 (branch `pipes-guard`), shard 4 of 8, job 130348487840; and run 42964147134 (branch `live-chip-pair-probe`), shard 6 of 8, job 130337342080. Each failed its shard step, and the `full` job of each failed at the `Confidence gate (>= 95)` step (the first: 510 of 530, the failing row "breaking each invariant makes a check fail"; the row of the second was not read). The other seven shards of the first run were still running 25 minutes in, past the 3 minutes at which shard 4 stopped; shard 2 of the second run passed (the rest of that run was cancelled by a later dispatch) | `mcp__github__get_job_logs` for each job; `mcp__github__actions_list` for the runs |
| the sequence, identical in both | `RETRY build 1: the build failed (exit 1: ... internal error: Object reference not set to an instance of an object. (code 193))` (first file `Decode.fs(201,23)` and `Types.fs(33,1)` of Thoth.Json); the repeat printed `Skipped compilation because all generated files are up-to-date!` and `build: worked after 1 repeat(s)`; the step went green | the `Build (F# -> JS, then assemble public/)` step of each job |
| the consequence | the shard ran its baseline against that `build/`: 10 of 39 expectations failing in shard 4, 9 of 36 in shard 6 (a green gate: 0). The watch driver's own check then refused to start: the watched initial compile was `101c68b36acaf790` in both and `build/` was `a3a4384c87a58ef3` and `6c7e241c10841b3c`. The driver's digest check is what caught it, and did | the shard step output of each job |
| the mechanism, with the real compiler | Fable decides to skip from the files it finds, not from what they contain. A fresh compile into an empty directory: digest `65589a71d73b4b8d`; one generated file overwritten, the same command again: `Skipped compilation because all generated files are up-to-date!` and the digest stays `3b6887ebf48d1c46`; the directory removed, the same command again: it compiles and the digest is `65589a71d73b4b8d` | the three commands run 2026-11-11 against `dotnet fable 5.13.0`, SDK 10.0.113 |
| what is not known | that every crash leaves all of its output (these two did: a skip needs every generated file present); the cause of the crash itself, still unknown | |

**The fix, and why it does not widen the ruling above.** The ruling is that the repeat stays bounded, announced and counted. It still is: the same repeats, the same count, the same message (which now also says `clearing build/`). What changed is that `build/` is removed before each repeat and never before the first build, so a repeat compiles. `buildSteadily` in `scripts/mutation-lib.mjs` takes the clearing as an argument; `scripts/build-steady.mjs` passes `build` for the default command, the `--clean` argument when given, and nothing for another `--cmd`. The two workflows that call it (`verify-full.yml`, `.github/actions/mutation-shard/action.yml`) are unchanged: they run the default command.

**Artifacts (Rule 89).** (1) `node scripts/build-steady.mjs --self-test` prints `16/16 checks passed`, 6 of them new: the defect reproduced with a stand-in compiler that skips over existing output, the fix, clearing never before the first build and once per repeat, the directory chosen, and the command line twice. (2) `outbox/build-steady-clean-sweep-2026-11-11.txt`: 7 of 7 deliberate breakages of the new code turn the self-test red (the repeat clears nothing; clears before the first build too; the default clears nothing; a custom `--cmd` clears `build`; the command line passes no clearing; ignores `--clean`; clears the wrong directory). (3) `outbox/build-steady-real-fable-proof-2026-11-11.txt`: with the real compiler, a first build spoiled the way the runner showed and a real repeat, the arm with the clearing ends on the good digest `65589a71d73b4b8d` and the arm without it ends on `433ffb910996eb7d` after `Skipped compilation`. (4) A scored `verify-full` on a tree carrying the fix, whose shard step prints no `Skipped compilation` after a `RETRY build`; a gate in which a first build crashes is not guaranteed, so this one is read, not required.

**Where else a repeat shares one output directory, read and not changed.** `confirmFullCompile` in `scripts/mutation-lib.mjs` repeats `dotnet fable ... --outDir <throwaway>` into the same directory; it runs only when a watch survivor needs a full compile, and survivors are 0 on a green gate, so it has not been seen to fire. `verify.yml`, `deploy.yml` and `live-check.yml` run a plain `npm run build` with no repeat, so they are not exposed to this (they are exposed to the crash, which is the owner's call above). The batch repeat in `scripts/proof-check.mjs` is covered by D5 of `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md`.

### 2026-11-11 (23:49Z), `live-check` run 43122664235, attempt 1

| fact | value | where |
|---|---|---|
| the occurrence | attempt 1 (job 130866764135, ended 23:49:41Z) failed at the step `Build (the venue table this check derives its expectation from)`, a plain `npm run build` (`.github/workflows/live-check.yml` line 110), on the deploy `deploy` run 43122534171 made of `0cf1ddec`. The compile took 13.6 s and ended `Compilation failed`, exit 1, and the job's log ends there. Attempt 2 (job 130869934913, a re-run of the failed job at 23:56:29Z by the authoring session) on the same commit built in 24 s (23:56:59Z to 23:57:23Z) and every later step passed: the run's conclusion is `success` | `mcp__github__actions_list` `list_workflow_jobs` on run 43122664235 (latest attempt) and `get_job_logs` on job 130866764135 |
| the signature | the first error line is `./build/fable_modules/Thoth.Json.10.5.1/Types.fs(33,1): (37,6) error FSHARP: internal error: Object reference not set to an instance of an object. (code 193)`; more of code 193 in Thoth.Json's `Decode.fs` and in `src` files (Journalism, Scoreline, Desk, Lineups, Stamina, Scoreboard, Fixtures, Suite, Program: the same nine files as on 2026-11-09); lines of codes 72, 752, 41 and 1; lines of code 39 and 1129 about `ExtraCoders`; `Extra.fs(1,1): error EXCEPTION: Cannot find user entity Thoth.Json.ExtraCoders`, a stack trace through `Fable.Transforms`, `Compilation failed`. The first line, the `ExtraCoders` codes and the entity line are those of 2026-11-09 | the log of job 130866764135 |
| not counted | the error lines were not counted by code, as the 2026-11-09 row did. The full log cannot be downloaded from the authoring sandbox (the blob host answers 403 at CONNECT); the log tool returned the last 120 of its 391 lines, which begin before the build command and hold the whole `Build` step's output. Fable 5.13.0 is printed in it; the runner image and SDK lines are in the part not read | `get_job_logs` with `tail_lines` 120, `original_length` 391 |
| the count | this tree (`git diff f273009d 0cf1ddec -- src scripts .github` is empty) ran its build 4 times that the session knows of: `verify` run 43121590538 (success, the job that holds the F# build and the Suite), `deploy` run 43122534171 (success) and the two `live-check` attempts. 1 crashed | those runs |
| where the repeat is | unchanged from 2026-11-09: `scripts/build-steady.mjs` is used by `verify-full.yml` and the mutation-shard action only. `grep -n 'npm run build\|build-steady' .github/workflows/{verify,deploy,live-check,verify-full}.yml` reads `live-check.yml:110`, `deploy.yml:169`, `verify.yml:254` as a plain `npm run build` and `verify-full.yml:170` as `node scripts/build-steady.mjs` | the grep |
| what was done | nothing in a workflow or in `scripts/`. The ruling above stands. The failed job was re-run once, the way the 2026-11-09 occurrence's attempt 2 was; it passed. The question of 2026-11-09, whether the plain build in `live-check`, `verify` and `deploy` gets the repeat, is still the owner's call, and this is the second occurrence recorded here in a `live-check` build in three days | this section |

**What this does not show:** the cause; whether the crash rate of the plain builds differs from the probe's 1 in 400 (their build counts are still not counted); and what ran at the time of day or on which image, because the lines that say so were not read.

### 2026-11-15 (12:09Z), `verify` run 43712358337, attempt 1

| fact | value | where |
|---|---|---|
| the occurrence | attempt 1 (job 132806489111) failed at `Build (F# -> JS, then assemble public/)`, the plain `npm run build` of `verify.yml`, on `8f9ba58e` (Scout's Gate E) | `gh api .../actions/runs/43712358337/jobs` |
| the signature | the first error line is `./build/fable_modules/Thoth.Json.10.5.1/Types.fs(33,1): (37,6) error FSHARP: internal error: Object reference not set to an instance of an object. (code 193)`, then more of code 193 and two code 72 in Thoth.Json's `Decode.fs`, and code 39 (`ExtraCoders` ... `Coders`, `Hash`) in `Decode.fs` and `Encode.fs` | the job log, grep for `error` |
| not counted | the error lines were not counted by code | |
| the tree | this commit's `src/` compiled clean 3 times in the authoring sandbox (`dotnet fable`: after Gate E was written, after its header edit, and after the mutation restore), and its parent `58def9f5` passed `verify` (run 43711845269) | session log |
| what was done | nothing in a workflow or in `scripts/`; the ruling above stands. The failed job was re-run once; attempt 2 passed | run 43712358337, `run_attempt` 2, `success` |

### 2026-11-22 (18:59Z), `verify` run 45058031285, attempt 1

| fact | value | where |
|---|---|---|
| the occurrence | attempt 1 (job 137317532470, 18:58:07Z to 18:59:03Z) failed at step 7, `Build (F# -> JS, then assemble public/)`, the plain `npm run build` of `verify.yml` (line 269 at that commit; the log has no `build-steady`, `repeat` or `retry` line), on `e5a8e479` (the deployed-page probe commit of 2026-11-22). Step 122, `Install Chromium did not succeed, so the steps that need a browser were skipped`, also shows `failure`; its `if` is `always() && steps.chromium.outcome != 'success'`. Attempt 2 (job 137320145662, 19:06:58Z to 19:15:31Z) on the same commit passed, step 7 included | `gh api repos/jeffunglesbee-create/field-laboratory/actions/runs/45058031285/attempts/{1,2}/jobs`, `git show e5a8e479:.github/workflows/verify.yml` |
| the signature | 59 ` error FSHARP` lines: 43 of `internal error: Object reference not set to an instance of an object. (code 193)`, the first printed at `./build/fable_modules/Thoth.Json.10.5.1/Decode.fs(201,23): (201,67)`; the other 16 carry codes 72 (9), 752 (4), 41 (2) and 1 (1). 20 lines are in Thoth.Json's `Decode.fs` and 39 in nine `src` files (Scoreline 8, Desk 8, Program 7, Journalism 7, Fixtures 3, Suite 2, Stamina 2, Scoreboard 1, Lineups 1). No line of code 39 or 1129, no `Cannot find user entity`, no `error EXCEPTION` | the job's log, `gh api repos/jeffunglesbee-create/field-laboratory/actions/jobs/137317532470/logs`, the lines containing ` error FSHARP` |
| against the signature row above | job 125844142720 (run 41614410302, 2026-11-03) has the same 59 lines: the same first line, and 59 of 59 the same in file, code and message once the `(line,col)` positions are dropped. 46 of 59 are the same at their positions too; the 13 that differ (Program 7, Fixtures 3, Suite 1, Scoreboard 1, Desk 1) are in `src` files | the logs of the two jobs, `comm` on their sorted ` error FSHARP` lines |
| the runner | ubuntu-26.04 image 20261116.202.1, .NET SDK 10.0.404 (runtime 10.0.15; `setup-dotnet` `10.0.x`), Fable 5.13.0, the same lines in attempt 2 | the `Runner Image`, `setup-dotnet` and `Build` lines of each log |
| the tree | `git diff 43b42a75 e5a8e479 -- src` is empty: the F# that crashed is the F# of `43b42a75`, whose `verify` (run 45057130549) passed. `e5a8e479` itself changes `scripts/check-live-probe-keys.mjs`, `scripts/live-score-probe.mjs`, `scripts/mutation-check.mjs`, `.github/workflows/live-score-probe.yml` and `outbox/cc-session-2026-11-22-other-sports-live-scores.md` | `git diff --name-only e5a8e479^ e5a8e479`, `git diff --name-only 43b42a75 e5a8e479 -- src`, `gh api repos/jeffunglesbee-create/field-laboratory/actions/runs/45057130549` |
| the count | this F# was built 5 times that this entry knows of: `verify` run 45057130549 on `43b42a75` (success), `deploy` run 45057829049 on `f900e829` (its `Build` step: success), `live-check` run 45057926734 on `f900e829` (its `Build` step: success; the run concluded `failure`) and the two attempts of this run. 1 crashed. `git diff f900e829 e5a8e479 -- src` is empty too. Builds of other commits with the same `src` were not counted | those runs |
| not counted | other occurrences between 2026-11-15 and this one, or since: no search for them was made for this entry | |
| what was done | no change to a workflow or to `scripts/` was made for this occurrence; the ruling above stands. The failed job was re-run once; it passed. This is the fourth occurrence recorded here in a plain `npm run build` (`live-check` on 2026-11-09 and 2026-11-11, `verify` on 2026-11-15 and now) | run 45058031285, `run_attempt` 2, `success` |
