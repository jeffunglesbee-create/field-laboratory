# CC-Session 2026-12-15: the mutation shards outgrew their 90-minute cap

> **Corrected 2026-12-15 (Rule 100).** The premise of this change, that shard 8 was "only slow", was refuted by the re-run (`verify-full` 49444539553: shard 8 cancelled again, at 150 min 16 s). The cap raise is kept, for shard 2 (92 min 46 s); shard 8 is a hang, and `outbox/cc-session-2026-12-15-shard-bisect.md` is where it is chased. Read "STAGED: the pass itself" below as: the run did not pass.

Owner order, this session: "raise and re-run". Builds on `docs/CC-CMD-2026-11-03-gate-speed.md` (DONE) and `docs/GATE-TIMING.md` (its rule: raise the shard cap and the gate's wait together once the slowest shard passes about 70 minutes). No new CC-CMD (BUILD-ON-A).

## Before (measured)
`verify-full` run 49429809831, scheduled, on `5a57a57c`, 00:31 to 02:02 UTC: every gate row passed except "breaking each invariant makes a check fail" (0/20), whose reason was "a shard will never upload: mutation shard 8 of 8 finished (cancelled) and uploaded nothing". Score 96/100, "1 FAILING ROW(S). Do not commit." Shard 8's harness step ran 5,354,256 ms and was cancelled at 02:01:33 by the shard job's `timeout-minutes: 90`. Seven other shards took 62 to 90 minutes (shard 3: 89 min 37 s). The same run read "grouping and date navigation pass" 30/30, so the failure of that row in the sandbox is the sandbox's proxy, not the code.

## Changed
1. `.github/workflows/verify-full.yml`: shard job `timeout-minutes` 90 to 150, with the measured reason in the comment.
2. `scripts/mutation-await.mjs`: `DEFAULT_ATTEMPTS` 200 to 300 (300 x 30 s = 150 minutes, equal to the cap, which `sharded-row-check.mjs` requires it to reach), and the comments that quote the two numbers.
3. `scripts/mutation-check.mjs`: the `find` anchor of the entry `shard-wait-default-shorter-than-the-cap` now reads `DEFAULT_ATTEMPTS = 300`; its claim, replace and expect are unchanged. (The 11-03 CC-CMD said not to touch an entry's `find`/`replace`/`expect`; that was that task's scope, and the anchor has to follow the constant it names or `check:mutation-anchors` goes red.)
4. `docs/GATE-TIMING.md`: the 2026-12-15 measurement, stated with what it does not show (shard 8's real duration).

## Verified in this container
- `sharded-row-check --self-test` 18 of 18, `mutation-await --self-test` 27 of 27, `check:mutation-anchors` 222 of 222.
- The real files agree: `shardJobCap` reads 150 and `waitOutlastsShards` reads ok.
- Mutated on purpose, each went red and was restored: the wait back to 200 polls (cap 150 above it), and the cap raised to 400 (wait 150 below it).
- The table's own entry, `mutation-check --only shard-wait-default-shorter-than-the-cap`: CAUGHT (2 of 2).

## STAGED (Rule 74): the pass itself
Staged: the new budgets. Blocked by: they have not run; this container cannot run the gate (the mutation row alone is hours in-process, the navigation row needs the relay host the proxy refuses). The confidence gate in this container is NOT A PASS (14 of 22 rows, one failed on the proxy, 7 not run), and this change is committed below 95 on the owner's order "raise and re-run". Unblocked when: `verify-full` is dispatched on `main` after this lands. Verify:
```bash
gh api -X POST repos/jeffunglesbee-create/field-laboratory/actions/workflows/verify-full.yml/dispatches -f ref=main
# then the run's `full` job log must end with a score line and no "FAILING ROW(S)", all 8 `mutation shard i of 8` jobs must be success,
# and shard 8's job duration is the figure that was missing.
```
Done condition: the `Confidence gate (>= 95)` step concludes success, and every row reads PASS. If a shard passes the new cap or the run fails otherwise, that is a finding and the log is the report.
