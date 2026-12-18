# Session Record: the mutation-lib self-test row that failed once on a runner — the cause reproduced, the fix, and what is not shown

- Date: 2026-12-18 (UTC; the evening of 2026-12-17 in New York)
- Repo: `field-laboratory`, `main`
- Scope: `scripts/mutation-lib.mjs --self-test`, the row `the build recovers to clean after a failed compile`; the instrument `outbox/mutation-lib-hold-2026-12-18.mjs`; the runs `outbox/mutation-lib-hold-2026-12-18.txt`; this entry.
- Authority: the records of 2026-12-06 and 2026-12-07 say the next failure, with its evidence printed, decides what is done; the standing order is "No fallbacks, only fixes". The failing run is the verify of my own push `b4288add`.
- HEAD at build: `53d12eca` (origin/main, fetched 04:15Z, behind 0).

## Result

The row failed once on a runner (lab verify run `50212179909`, attempt 1) and passed on the re-run. Its printed detail is the build of an **empty** source. The self-test wrote the watched source in place; `writeFileSync` truncates before it writes, so a writer held between the two for longer than the fake watcher's 100 ms re-read lets the watcher compile an empty file, and the driver returns after that first cycle with `ok: true`, one cycle, no error.

Reproduced here with an instrument that holds that write: the unfixed library printed the runner's detail in 3 of 3 runs at 290 ms and in every run at 150 ms and above in the sweep (one of three at 130 ms; none at 90 ms or 50 ms). Fixed: the self-test now publishes the source through a sibling file and a rename, so the watcher reads the old text or the new text and never the gap. The fixed library passes 85 of 85 under the same hold and under a hold on every write (7 of 7 hold runs). Four rows were added (81 to 85), each shown to fail on a mutant.

**Not observed: what held the writer on the runner.** Section 8 lists what is consistent with the cause and what is shown.

## 1. What was observed (run 50212179909, attempt 1; read 2026-12-18 with `gh api` from the job's log and step list)

| fact | value |
|---|---|
| the push | `b4288add`, "feat: the client's drama-backfill list is held to the relay's tables (L3b-2)", 02:45:58Z. `git diff --stat b4288add~1 b4288add -- scripts/mutation-lib.mjs scripts/fixtures/fake-fable-watch.mjs` printed nothing: the push touched neither the library nor the fixture the row drives. |
| last changes before that | the library: `580ca0ac` (2026-12-16, the shard table); the fixture: `7af6e247` (2026-11-03) |
| job and step | job `154859145329` (`verify`, 02:47:54Z to 02:53:51Z); step 15, "The browser-free steps' self-tests and read-only modes launch no browser (a trap, not a reading)", 02:49:13Z to 02:51:04Z, failure |
| the command | `node scripts/mutation-lib.mjs --self-test`, exit 1, 26.8 s. It is one of the check's two heavy commands (`HEAVY` in line 50 of `scripts/no-launch-check.mjs`), which the check runs one at a time before its pool (width `min(4, availableParallelism())`, line 323 of that file). The log lists `mutation-check.mjs --self-test` (30.9 s) and `--stranded` before it and `axis-check.mjs --self-test` after it, so no sibling self-test was running. |
| tally | `80/81 checks passed` |
| the failing row | `the build recovers to clean after a failed compile` |
| its detail | `{"back":{"ok":true,"ms":412,"digest":"27b68b5485742c6e","errors":[],"cycles":1},"cleanDigest":"f55d07a5710e9474"}` |
| the same self-test later in the same job | step 99, "The sharded mutation run's parts refuse what they must", 02:52:24Z to 02:52:53Z: `81/81 checks passed` at 02:52:51Z, 107 s after the failure |
| attempt 2 | 03:01:59Z to 03:17:56Z, success, 8 of 8 jobs |

Earlier failures of the same self-test on record: run `47490937002` (2026-12-05, `fd1e1355`, step 15), row `a double cycle is waited out when the settle window is longer than the gap, and the digest is of the final output`, its detail cut by the old 120-character wrapper (`outbox/cc-session-2026-12-07-verify-red-fix.md`); run `47598415242` attempt 1 (2026-12-06, `096efeea`, the sharded-parts step), the same row as today, detail `undefined` (`outbox/cc-session-2026-12-06-mutation-lib-flake-evidence.md`). Today's is the first with the evidence printed.

## 2. Premises (Rule 100), each with the one command that was run to refute it

| premise | the command | what it printed |
|---|---|---|
| the digest `27b68b54…` is the digest of a build of an EMPTY source | the library's own `digestDir` over a directory holding only `Out.js`: `node --input-type=module -e "import { digestDir } from './scripts/mutation-lib.mjs'; …; writeFileSync(join(d, 'Out.js'), t); console.log(JSON.stringify(t), digestDir(d, []))"` for `t` = `compiled:` and `compiled:clean\n` (the fake writes `compiled:<text>`) | `"compiled:"` gives `27b68b5485742c6e`; `"compiled:clean\n"` gives `f55d07a5710e9474`, the run's `cleanDigest`. Held: the runner's `back.digest` is the build of text `''`. |
| a writer held between the truncate and the write leaves the file empty to a reader | the new row `MUTATION: written in place, the file is EMPTY to a reader while its writer is held up between the truncate and the write` | passes: the reader sees `['']` and the file ends as `new\n`. Held. |
| the fake watcher can compile that empty text | read of lines 34 to 64 of `scripts/fixtures/fake-fable-watch.mjs`, then the hold runs below | the watcher polls every 50 ms; on a content change it sleeps 100 ms, re-reads, and `cycle()` reads again, sleeps 150 ms and writes `Out.js`. Held by the runs below. |
| the unfixed library fails this row, and only this row, under such a hold | `HOLD_MODE=one HOLD_MS=290 node --import ./outbox/mutation-lib-hold-2026-12-18.mjs <unfixed lib> --self-test`, 3 runs | 80/81 each; the one failing row is `the build recovers to clean after a failed compile`; `ok:true`, `digest` `27b68b5485742c6e`, `errors` `[]`, `cycles` 1, `cleanDigest` `f55d07a5710e9474`; `ms` 418, 418, 417 (the runner's 412). Held. |
| the fixed library passes under the same hold and under a hold on every write | the same command on the fixed library, `HOLD_MODE=one` 290 ms (3 runs) and `HOLD_MODE=all` 300, 350, 400, 500 ms | 85/85 in 7 of 7; 3 and 28 writes were held, all on the sibling `src.txt.<pid>.tmp`. Held. |
| the head commit is not the cause | `git diff --stat` over the library and the fixture; the same row in the same job; attempt 2 | empty; passed 107 s later in step 99; 8 of 8 jobs. Held. |
| load from sibling self-tests explains the stall | the heavy-command order in the log; 8 concurrent self-tests on this machine | refuted for this step (the self-test ran alone); 0 non-zero exits in 24 unfixed runs under that load (section 7) |

The unfixed library for these runs is `git show 53d12eca:scripts/mutation-lib.mjs`, sha256 `ae905809fd930c88fbcea330183055017169136c798180348ba1e52fd0c2c262`. Machine: node v22.23.5, 4 cores, Linux 6.18.44-fc-v2836 (this sandbox).

## 3. Mechanism, and how long a hold has to be

The fake watcher (lines 50 to 64 of the fixture) compares the file's content every 50 ms. On a change it waits 100 ms, re-reads, and starts a cycle that reads the file again, sleeps 150 ms and writes `Out.js`. The driver's `WatchBuild.compile(write)` returns after the first cycle that began after the write, plus a quiet window of 120 ms (`settleMs: 120` in the self-test). The row writes `clean\n` over `TYPE_ERROR\n` to restore the source.

`writeFileSync` opens with truncation, so the source is empty from the open until the write. If the writer is held in between, longer than the watcher's re-read, the cycle reads `''` and compiles `compiled:`. The content then changes again, but the second cycle starts after the driver's quiet window ends, so the driver returns the first cycle's output: one cycle, `ok: true`, the empty-source digest, no error.

Measured threshold (unfixed library, `HOLD_MODE=one`, each hold alone in the table of `outbox/mutation-lib-hold-2026-12-18.txt`): 50 ms and 90 ms gave 81/81; 130 ms gave one failure in three runs; 150, 200, 250, 270, 280 and 290 ms each failed with the runner's detail. `ms` in the failing runs was 403 to 428. The hold has to outlast the 100 ms re-read plus where the poll fell in its 50 ms interval, which is why 130 ms is partly red and 150 ms is not.

## 4. A prediction that was wrong, and an inference that was wrong

**Prediction (declared before the broad runs, Rule 90):** a hold on every write turns this row red with the runner's detail. **Observed:** the row was red in 1 of 8 broad runs (the 300 ms run in the committed matrix; four earlier broad runs with a scratch copy of the instrument, 300, 350, 400 and 500 ms, were not kept and had it green; the 350, 400 and 500 ms runs of the committed matrix have it green). In every broad run three to five other rows went red (the error-line row, the double-cycle row, the failed-then-good row, and at 400 ms and above the compile-refused and the stated-limit rows). `HOLD_MODE=all` therefore cannot isolate the runner's row. `HOLD_MODE=one`, which holds only that row's restore write, does: 8 of 8 runs from 150 ms to 290 ms (3 at 290 ms and one each at 150, 200, 250, 270, 280 ms), 1 of 3 at 130 ms, 0 of 2 below 100 ms. Why the row was green under most broad runs was not investigated.

**Inference:** I first wrote that the runner's hold was about 285 ms, from `ms` 412 equal to a hold plus about 127 ms. The sweep shows that is wrong. Every hold from 150 to 290 ms prints `ms` 403 to 428; only holds of 300 ms and above print `ms` of hold plus about 127, because the instrument blocks the main thread inside the write. The runner's 412 sits inside the band and names no hold: the runner's hold was somewhere from about 130 ms to about 290 ms, and was not observed.

## 5. The fix

`publish(p, text, write = writeFileSync)` writes `<p>.<pid>.tmp` and renames it over `p`. A rename inside one directory replaces the target in one step on POSIX, so a reader of `p` gets the old text or the new text. The 28 former `writeFileSync(src, …)` sites in the self-test are now `publish(src, …)`, including the first write of the source before the watcher starts. No line outside the self-test changed; the library's only use of `writeFileSync` before the self-test is its import.

Four rows were added (81 to 85):

1. `MUTATION: written in place, the file is EMPTY to a reader while its writer is held up between the truncate and the write (the hazard is real, and this reader sees it)`
2. `the source is published: while the sibling's write is held up the watched file still holds the old text, afterwards the new text, and no sibling is left`
3. `MUTATION: the scan for an in-place write of the source finds one` (a positive control and a negative control for the scan)
4. `the self-test never writes the watched source in place` (the scan over the library's own text; detail `<n> in-place write(s) of src`)

The `write` argument of `publish` is the seam rows 1 and 2 use to hold the sibling's write up on purpose.

## 6. Proof that the new rows can fail (Rule 90), on mutants of the fixed library

Each mutant was a scratch copy made by a script that refuses unless the anchor occurs exactly once and prints `applied: <file> (anchor unique)`; each copy was removed after its run.

| mutant | what it breaks | red set declared before the run | observed |
|---|---|---|---|
| m0 | the helper is added and the call sites are not replaced yet (the state between two edits) | yes: only the scan row over the library's text | 84/85, exactly `the self-test never writes the watched source in place`, detail `28 in-place write(s) of src` |
| m1 | the helper writes in place (`write(tmp, text); renameSync(tmp, p)` becomes `write(p, text)`) | no | 84/85, exactly `the source is published: …`, detail `[""]` |
| m5 | the hazard row's reader looks after the write instead of between the truncate and the write | no | 84/85, exactly `MUTATION: written in place, the file is EMPTY …`, detail `["new\n"]` |
| m3 | the scan's pattern names `source` instead of `src` | yes: exactly `MUTATION: the scan for an in-place write of the source finds one`; the row over the library's text stays green (vacuous), which is why the positive control exists | 84/85, exactly that row, detail `undefined` |

For m1 and m5 the red set was observed and not written down first; the m0 and m3 sets were declared before the run.

## 7. Load

Eight self-tests at once on this machine, three rounds each: the unfixed library 24 runs, 0 non-zero exits; the fixed library 24 runs, 0 non-zero exits. Load alone did not reproduce the failure in either version, so no natural before-and-after failure rate is claimed. The 12-07 record counts 40 of 40 local repeats passing before the evidence was printed.

## 8. Not established

1. **What held the writer on the runner.** The self-test ran alone in step 15. A pause of about 130 ms or more of one process between two system calls on a hosted VM is possible; nothing here observed it.
2. **Whether the failures of 2026-12-05 and 2026-12-06 had this cause.** Today's row is the same row as 12-06's (`undefined` detail then, step 99 type). The 12-05 row is `a double cycle is waited out…`; it went red in every broad hold run here (4 committed, 4 scratch), so a held write is consistent with it. Neither earlier failure kept its detail, so "the same cause" is consistent with the evidence and not shown by it.
3. **The failure rate before and after the fix.** Not measurable here (section 7).
4. **A pause of the whole process.** The instrument pauses one write. A pause of the whole process while the watcher polls, or between a cycle's read and its write, was not measured; the timing rows of the self-test are unchanged and still read the clock.

## 9. Adjacent, read and not run (Rule 69: documented, not changed)

- `scripts/mutation-check.mjs` writes the mutation and the restore in place: lines 26175 to 26176 and 26206 to 26207 of that file (`compileSteadily(builder, () => writeFileSync(m.file, mutated), …)` and the same with `original`). What reading shows: `compileSteadily` repeats the write and the compile while a build has crashed and while a refusal has been seen only once; a compile that comes back `ok: false` on the apply side is recorded as defended by the compiler; `confirmFullCompile` re-checks only the survivors; the restore is held to the clean digest by `assertCleanOf` through `cleanBefore` (line 161 of `scripts/mutation-lib.mjs`), which stops on a mismatch. Not measured: whether the real `dotnet fable watch` can observe a truncated file, and what an empty F# source compiles to. This record makes no statement about whether the harness fails closed or open.
- `scripts/mutation-check.mjs --self-test` starts the same fixture in scratch repos with a fake `dotnet` (lines 25126 to 25157 and 25621 to 25634 of that file). None of the three recorded failures came from those rows; they were not run under a hold.
- `field-tonight` carries its own `scripts/mutation-lib.mjs` (`docs/CC-CMD-2026-12-06-verify-run-throwing-predicate.md`). It is outside this session's GitHub scope and unread; whether it has the same rows or the same hazard is unknown.

Waiting: whether `scripts/mutation-check.mjs`'s writes need the same publish. Blocked by: no measurement of the real watcher over a held write, and Rule 69. Unblocked when: the armed read below reports a recurrence that names a row of the harness, or a runner measurement holds a write against the real `dotnet fable watch`. Verify: `gh api 'repos/jeffunglesbee-create/field-laboratory/actions/workflows/verify.yml/runs?branch=main&per_page=100'`, then each non-success run's job log for step 15 and the sharded-parts step; the armed read does this and prints N, K, H.

Waiting: whether `field-tonight`'s copy has the hazard. Blocked by: the repository is outside this session's scope. Unblocked when: a session in that repository runs `grep -c "writeFileSync(src," scripts/mutation-lib.mjs` (a non-zero count is the same class of write).

## 10. Done condition (Rule 89), each with its artifact

1. `node scripts/mutation-lib.mjs --self-test` prints `85/85 checks passed`, exit 0. Artifact: the `fixed lib, no hold` entry of `outbox/mutation-lib-hold-2026-12-18.txt`.
2. The same under `HOLD_MODE=one HOLD_MS=290` (3 runs) and `HOLD_MODE=all HOLD_MS=300|350|400|500`: 85/85 in 7 of 7. Artifact: the `fixed` lines of that file's summary table (the runs file prints `checked 26 runs` in its header).
3. The unfixed library reproduces the runner's detail under the same instrument. Artifact: the three `HOLD_MS=290` entries of the unfixed lib in that file.
4. The verify workflow on the commit that lands this: all 8 jobs success, step 15 success. Artifact: the run id and the job list in the landing section below.
5. After 14 days: the armed read reports N verify runs on `main`, K non-success, H with more than one attempt, and for each of the K and H the failing row with its detail. A recurrence with digest `27b68b5485742c6e` means another in-place writer remains; another row or digest means another cause.

## 11. HEAD progression and what was verified where

- `53d12eca` at build; `dc6e3d90` the fix, this record and the runs; `3b826749` one wording fix in this record (the no-launch pool width); the commit that adds section 12 follows them.
- Verified here, locally: the fixture's constants (read), the digest identification (run), the unfixed library under the instrument (26 runs in the runs file), the fixed library under the same (8 runs), four mutants, the load comparison.
- Verified on a runner: section 12 (verify run `50225311611`, guards run `50226054812`).

## 12. Landing (added after the runs finished, 2026-12-18T05:19Z)

| what | value |
|---|---|
| the fix commit | `dc6e3d90`, fast-forward from `53d12eca`, pushed 2026-12-18T04:31:36Z. The pre-commit hook passed without `--no-verify` (1 min 31 s); its `check:mutation-anchors` printed `checked 2702 of 2705 mutation anchors; 0 stale`. |
| verify, on `dc6e3d90` | run `50225311611`, attempt 1: **success, 8 of 8 jobs**. Created 04:31:37Z; the first of its seven first-wave jobs started 04:59:51Z and the last at 05:04:40Z; the run ended 05:17:40Z. Its jobs were queued for 28 minutes while a `verify-full` run (`50225222999`, `workflow_dispatch` by the account `jeffunglesbee-create` at 04:30:56Z, head `53d12eca`; this session did not dispatch it in this window) had 19 jobs in progress. |
| step 15 of the `verify` job | success (05:04:40Z to 05:06:30Z), the step that failed in run `50212179909`; its line for the self-test: `ok      [self-test] node scripts/mutation-lib.mjs --self-test  (exit 0; 0 launch(es); 27.0 s)` |
| the self-test's tally | step 100 of that job, "The sharded mutation run's parts refuse what they must" (`npm run check:mutation-parts`), printed `85/85 checks passed` at 05:16:39Z. A `grep` for `80/81 checks passed` and `84/85 checks passed` over the job's log (723,182 bytes) printed nothing. `npm run check:tabs` prints its own `85/85 checks passed` in the same log at 05:07:07Z; it is another check, and a first reading of the log counted it as a second tally of this one until the heading above it was read. |
| guards, on the fix | run `50225311607` on `dc6e3d90` was **cancelled** at 04:37:33Z by the concurrency rule of `guards.yml` (`cancel-in-progress: true`) when the docs commit `3b826749` (04:37:31Z) started run `50226054812`. That run, on a tree that holds the fix plus one outbox edit, completed **success** (04:37:32Z to 05:03:11Z). The guards of the fix are judged by `50226054812`; no guards run completed on `dc6e3d90` itself. |
| `3b826749` | docs only: the pool width stated as the code reads it (section 1). The verify workflow's path filter did not start a verify run for it. |
| the armed read | `trig_01HRNCSrXGgsYy5SaS8rutwV`, one shot, fires 2027-01-01T13:07:00Z, bound to this session; it reports N, K and H as item 5 of section 10 says. |

Done condition (section 10): items 1 to 4 are met; item 5 waits for 2027-01-01.
