# CC-Session 2026-12-15: residual A4, an expectation that never ends

Owner order, this session: "fix a4". Continues `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md` row A4 (BUILD-ON-A: no new CC-CMD) and `outbox/cc-session-2026-12-15-shard-cap.md`.

## What the last run refuted (Rule 100, stated plainly)
The previous commit (`0e3877f3`) raised the shard cap to 150 minutes on the premise that `mutation shard 8 of 8` was slow. That premise was published in a commit message and a doc before one command had tried to refute it. The re-run (`verify-full` 49444539553, on `0e3877f3`) refuted it: shard 8 was cancelled again, at 150 min 16 s; the other seven shards succeeded in 62 to 93 minutes; the gate scored 96/100 with the one row "breaking each invariant makes a check fail" at 0/20, reason "a shard will never upload". Evidence that shard 8 hangs rather than runs slowly: its log shows only the baseline and "build driver ready" in both runs; the last `sh`/`node` orphan pair at cancellation was pid 174317 in the first run and 174409 in the second (92 processes spawned in 60 more minutes); the same shard took 86 and 70 minutes on 2026-12-07 and 2026-12-06. The raise of the cap stays: shard 2 took 92 min 46 s and would have been cancelled at 90.
Refuted candidates: the two mutation ids new since the last green full run that fall in shard 8 (`live-probe-post-recorded-as-final`, `no-launch-check-pin-only-unread-listing-passes`) run alone here in 1 s and 17 s and are CAUGHT. The split is round-robin, so inserting three entries near position 345 moved the shard of every later id; the hung mutation could be any of the 304.

## Changed (`scripts/mutation-check.mjs` and one docs row)
1. `expectation()` runs the mutation's expectation as `exec timeout -s TERM -k 5 1800 sh -c '<cmd>'`. At the limit the whole process group is ended and the run stops with `::error::[<id>] its expectation timed out after 1800 s ...`, neither caught nor a survivor (the doctrine of `lastSignal`: a command that is killed has given no answer). 1800 s is a choice: no expectation's time is recorded, and the slowest comparable step on record is `check:proof`, 6 to 7 minutes on a runner.
2. Every mutation prints `  start [<id>] k of N` before it runs, so a cancelled job's log names the mutation it ended in. Before this the verdicts printed at the end, and a hung shard's log said nothing of where.
3. The run refuses up front when `timeout` is not on the PATH: without it every expectation would exit 127 and every mutation would read as caught.
4. The fault `expect-terms-the-run` signals `process.pid` instead of `$PPID` (the expectation's parent is now `timeout`, not the harness).
5. Four table entries (Rule 90), each CAUGHT alone: `expectation-limit-removed`, `expectation-timeout-reads-as-caught`, `mutation-start-line-dropped`, `timeout-missing-not-refused`. Three self-test clauses: a hung expectation is ended and named (limit 2 s for the fault `expect-hangs`, which sleeps 20), the start line is printed, a PATH with no `timeout` is refused.

## Verified in this container
- `mutation-check --self-test`: 225 of 225 (222 before), exit 0 in 26 s. The three new clauses read PASS.
- Each new table entry alone: CAUGHT (2 of 2), 52 to 70 s each. `check:mutation-anchors` 225 of 225, `check:script-orphans` 3 of 3, `import-purity-check` 3 of 3.
- By hand: `MUTATION_FAULT=expect-hangs node scripts/mutation-check.mjs --only known-survivor` prints the start line, then `timed out after 2 s`, exits 1, and leaves `git status` clean.

## Known costs and limits
- A Ctrl-C at the terminal no longer reaches a running expectation (it is in a process group of its own); it ends when it ends, at most the limit, and the interrupt is acted on then. The self-signalling faults (`expect-interrupted`) still read as SIGINT.
- A nested harness run (the expectation `harness-blind`) starts its own `timeout`, whose group an outer timeout does not reach: a hang inside a nested expectation is ended by the nested limit, not the outer one.
- The baseline (`baselineOne`) has no limit; it passed in both failed runs and is not changed here.

## STAGED (Rule 74): the pass, and the identity of the hung mutation
Staged: the limit and the start line, on the runner. Blocked by: they have not run there; the gate in this container is NOT A PASS (14 of 22 rows, the navigation row on the proxy, 7 not run), and this change is committed below 95 on the owner's order "fix a4". Unblocked when: `verify-full` is dispatched on `main` after this lands. Verify: shard 8's job log must show `start [<id>] k of 304` lines; if a mutation hangs, the log ends with `::error::[<id>] its expectation timed out after 1800 s` about 30 minutes in instead of a cancellation at the job cap, and that id is the finding. Done condition: the `Confidence gate (>= 95)` step concludes success; otherwise the named id (or the last start line) is the report.
