# Claude Code Command — the gate's mutation row: incremental compiles, then parallel shards

**Branch:** main — commit directly, do not create a feature branch or PR
**Repo:** field-laboratory
**Filed:** 2026-11-03, on the owner's instruction ("Go 1 and 2"), after `docs/GATE-TIMING.md`'s two named designs were measured against the gate as it is now.
**Confidence gate:** `npm run gate` >= 95 before any commit that lands. This changes the gate itself, so the scored run is on the NEW topology and its ledger line is on the branch.
**Status:** **DONE 2026-11-03; ADDENDUM 2026-12-16 ("Cut by cost", last section): PUSHED `580ca0ac`, MEASURED TWICE (slowest shard 47.6 min on the first table with the wall clock queue-bound at 52.4 min; 44.5 min and a wall clock of 45.5 min on the refreshed table, run 49931078968), REFRESH WORKFLOW FAILED ON ITS FIRST RUN, FIXED (`7f129256`) AND PROVEN BY ONE DISPATCH (run 49929312526 committed the table as `791969d4`).** Both parts built and landed as `b6c80de` (`verify` run 41635428198 green, `deploy` run 41636096885 green). Evidence per done condition: (1) the parts' self-tests run in `verify` as `check:mutation-parts`; (2) the stale-build fault exits 1 naming the mutation under watch and is a no-op under full (`outbox/cc-session-2026-11-03-gate-speed.md`); (3) `outbox/mutation-equivalence-latest.json`: **241 of 241 compared, 0 verdicts differing, 0 compiled digests differing across the 163 mutations that rebuild** (run 41614404411, tree `ee33fc9`); (4) of the **78** mutations that do not rebuild, 78 were caught on a clean build and 0 survive; (5) scored `verify-full`: run 41627438202 (`7af6e24`) 530/530, ledger `7af6e2472a5e-c55db6e046dd`, the gate step 1075 s, the run 19 min 19 s; and run 41630543901 (the landed tree) 530/530, ledger `86826602144a-43b5429ee06e`, 1869 s, 32 min 39 s, against 6228 and 6513 s; (6) `docs/GATE-TIMING.md` carries the figures. Corrections to the premises below, found by running them: the table has 161 `src`, 2 `index.html`, 78 other mutations (not "139 that mutate `src/`" and "94 that do not rebuild"); a watched compile is byte-identical to the full one for every build the compiler ACCEPTS and never was for one it refuses (watch does not re-check later files), which is why a watch survivor is confirmed by a full compile; the pre-gate `check:proof` kept its self-test. Follow-ups, each filed: `docs/CC-CMD-2026-11-03-proof-check-shards.md`, `docs/CC-CMD-2026-11-03-fable-compiler-crash.md`.

```bash
git remote get-url origin | grep -q field-laboratory || { echo "WRONG REPO"; exit 1; }
git pull; git log --oneline -5
```

## Why this exists, measured

The last four ledger lines (`docs/confidence-log.jsonl`) put the row "breaking each invariant makes a check fail" at 4003, 5008, 5445 and 5688 seconds
of a 4624, 5769, 6228 and 6513 second gate: **87% of the run**. The next row is "doc claims are compiler-verified": 776 s, 12%, and `verify-full.yml` runs the same
`check:proof` once more before the gate (the workflow's own comment: "run twice here"). Everything else is under a minute.

`scripts/mutation-check.mjs` has 235 selected mutations (`outbox/mutation-baseline-latest.json`: `from_mutations 235`, 71 distinct expectations). 139 of the 211 that name a file
target `src/`, and each pays a whole-project compile (`npm run build`: 25.5 s in Fable's own report, 34.5 s wall) before its expectation runs, strictly in series, on one runner.

`docs/GATE-TIMING.md` (2026-08-12) named the two designs that follow, measured on 35 mutations and an 11-minute gate. It did not build them: "the synchronisation must be exact".
Both are built here, in the order that makes the second one sound.

## What was measured before filing (Rule 100: each premise had one command try to refute it)

| premise | result | command |
|---|---|---|
| a watched, incremental compile is the same compile as the full one | **true only with `-c Release`.** Fable's default in watch mode is Debug: 53 of 53 files differ from the full compile (a lambda is inlined in one and bound to names in the other). With `-c Release`, every file is byte-identical to the full compile, for the clean tree AND for a real mutation (`brief-flip-not-a-button`), except `fable_modules/project_cracked.json`, which carries paths | `dotnet fable watch src/Laboratory.fsproj -c Release --outDir X` against `dotnet fable src/Laboratory.fsproj --outDir Y`, digest over every file but that one |
| an incremental compile is about 3 s | 2.8 to 3.1 s (mutate), 2.8 to 3.0 s (restore), against 34.5 s | timed on 4 cores |
| the end of a compile is the line "Fable compilation finished" | **false.** On a type error the line still prints, and the error lines arrive AFTER it (2 ms later in the measurement). The cycle ends at `Watching src` | a mutation that does not type-check, output read line by line |
| restoring the file restores the build | true, byte-exactly (digest equals the clean digest), including after a failed compile | same experiment |
| two quick writes of one file make two compiles | one (200 ms debounce) | two writes 5 ms apart |
| every mutation's expectation runs on a clean build | **false.** `needsRebuild` is true only for `src/` and `index.html`, and the file is restored but the build is not. 94 of the 94 mutations that do not rebuild (`scripts/`, `.github/`, three world mutations) run on whatever build the previous source mutation left | `grep` of the harness and the order of the table: `SSSSSSSSSSSSSSNSSS...` |

The last row matters for both tasks. A mutation of a script whose expectation reads `build/` is "caught" if it fails, and it fails if EITHER its own mutation OR the leftover compiled mutation of the
mutation before it broke the check. Today's verdicts are therefore order-dependent, and a sharded run reorders them. The harness must make the build clean before every mutation, which is also what makes the watch driver safe:
a stale build between mutations can then only be a CLEAN build, so the failure it can produce is a survivor (loud), never a false catch (silent).

## Rulings and prior work this must not undo (BUILD-ON-A)

- `docs/GATE-TIMING.md`: the two designs and the stdout-synchronised watch driver it asks for are the spec; its numbers are stale and are superseded in Task 6.
- `scripts/mutation-check.mjs`'s own rules, each written after an incident: backups outside `src/` and durable (`.mutation-state`), the marker and `heal()`; a mutation that did not apply is broken, never "caught"; `--only` that selects nothing exits 2; only a FULL run owns the baseline artifact; the baseline runs EVERY distinct expectation (`.every` short-circuited once); the module has no `export` (it runs at module scope). New pure code goes in a new importable module.
- `docs/gate-rows.txt` and `scripts/gate-checks.mjs`: the gate is a conjunction of declared rows; the score comes from exit codes; a row cannot be dropped. The row "breaking each invariant makes a check fail" stays one row, with the same weight (20) and the same three halves.
- `docs/CC-CMD-2026-10-28-gate-baseline-step-autostash.md` (DONE): the baseline and record steps stay as they are, and the ledger line is still written once by the scorer.
- A scheduled `verify-full` run scores out of 520, not 530 (the outbox row is not applicable): the new topology changes nothing about that.

## Scope

**Touch:** `scripts/mutation-check.mjs` (the build driver, the clean-build invariant, `--shard`, `--ids`, `--list-ids`, `--out`, `--build`, per-mutation records), a NEW `scripts/mutation-lib.mjs` (pure: the Fable cycle parser,
the digest, the shard split), a NEW `scripts/mutation-merge.mjs` (the aggregator), a NEW `scripts/mutation-compare.mjs` (the equivalence report), `scripts/gate-checks.mjs` (the mutation row only), `.github/workflows/verify-full.yml`,
a NEW `.github/workflows/mutation-equivalence.yml`, `package.json`, `.github/workflows/verify.yml` (self-test steps), `docs/GATE-TIMING.md`, `outbox/`.
**Do NOT touch:** any gate row's weight or name, `docs/gate-rows.txt`, `scripts/confidence.mjs`'s scoring or ledger, any mutation entry's `find`/`replace`/`expect`, `src/`.

## TASK 0 — Probe block (run first; write nothing until it prints)

```bash
git log --oneline -5
dotnet fable --version; dotnet fable --help | grep -A1 -e "-c|--configuration" 
node -e "const m=require('fs').readFileSync('scripts/mutation-check.mjs','utf8'); console.log('needsRebuild line:', m.split('\n').findIndex(l=>l.includes('const needsRebuild'))+1)"
node scripts/mutation-check.mjs --anchors | tail -1
python3 -c "import json; d=json.load(open('outbox/mutation-baseline-latest.json')); print(d['from_mutations'], d['ran'])"
```

## TASK 1 — The pure module and the build driver (local, no CI)

`scripts/mutation-lib.mjs`: `parseCycles(lines)` (a state machine over Fable's output: `Started Fable compilation...` opens a cycle, `Watching src` closes it, any `error FSHARP|FABLE` line inside it
marks it failed), `digestDir(dir)` (sha-256 over every file but `project_cracked.json`, paths included), `shardOf(ids, i, n)` (stable, round-robin by position, every id in exactly one shard).
Self-test with the real lines recorded in Task 0's experiment as fixtures and a must-fail input per clause: a "finished" line without its cycle end is not the end; an error after "finished" fails the cycle; a second `Started` inside the settle window extends it;
a shard split that drops or repeats an id fails.

`scripts/mutation-check.mjs --build watch|full` (default `watch`): `watch` spawns `dotnet fable watch src/Laboratory.fsproj -c Release --outDir build`, assembles `public/` with `build-site.mjs` after every cycle, and records the digest of the initial compile.
`full` is the reference: `npm run build` after every source mutation and again after its restore. **In both modes the build is made clean and its digest compared to the clean digest before every mutation**; a mismatch aborts the run with exit 1 and names the mutation.
The initial compile's digest is also compared to the digest of the `build/` that existed when the run started (a full compile): Fable, its configuration or its cache drifting is caught on every run, in a second.
Per-mutation records `{id, file, kind, verdict, expect, buildMs, expectMs, digestChanged}` go to `--out`.

## TASK 2 — Prove the driver can fail, then prove it equals the reference (local)

- **Stale build, must fail:** `MUTATION_FAULT=skip-restore-wait` makes the driver restore the file and NOT wait for the cycle. The next mutation's pre-check must see a digest that is not clean and the run must exit 1 naming it. The same fault under `--build full` must be a no-op (a full build has no cycle to skip), so the fault test cannot pass vacuously.
- **A mutation that does not compile** is reported `compiler`, as today, and the build returns to clean.
- **Equality on a subset, locally:** twelve mutations chosen to cover an early src file, a late one, `index.html`, a compile-refused one, an output-neutral one, a world one and `scripts/` ones that follow `src/` ones: identical per-mutation verdicts and identical compiled digests under `--build full` and `--build watch`.

## TASK 3 — Sharding and the aggregator

`--shard i/N` runs the entries at positions `i-1, i-1+N, ...` of `selected`, `--ids a,b,c` an explicit list, `--list-ids` prints the selected ids as JSON and exits (reads, runs nothing, like `--anchors`).
A shard writes `--out outbox/mutation-shard-<i>-of-<N>.json` carrying `sha`, `mode`, the ids it was given, its records and its own baseline (the distinct expectations of ITS mutations, run unmutated first). A shard does not write the baseline artifact.

`scripts/mutation-merge.mjs <dir> [--of N]`: refuses unless exactly N shard files are present for `N` shards, every one carries the current `HEAD` sha, the union of their ids is `--list-ids` EXACTLY (no id missing, none twice), no baseline failure, no survivor.
It prints the denominator (`235 of 235 mutations across 8 shards, 0 survived, 0 not applicable`) and writes `outbox/mutation-baseline-latest.json` in today's schema plus the shards' wall time. Self-test: a missing shard, a repeated id, an id from nowhere, a sha from another commit and a survivor each exit 1.

## TASK 4 — The workflow topology

`verify-full.yml`: a matrix job `shard` (N = 8) builds, starts the server, runs `mutation-check.mjs --shard i/8 --build watch` and uploads `mutation-shard-i-of-8` with `if: always()`.
The existing job `full` is NOT made to wait for them: it starts at once. Its mutation row (`gate-checks.mjs`, only when `GATE_MUTATION_SHARDS=<dir>` is set; unset, the row is exactly today's three commands) runs
`--self-test`, then `scripts/mutation-await.mjs` (polls this run's artifacts through the Actions API, up to 40 minutes (100 minutes since 2026-11-06, when one shard alone took 43: `docs/GATE-TIMING.md`), downloads them, FAILS LOUDLY if a shard never uploads, naming it), then `mutation-merge.mjs`, then `--only known-survivor` must fail.
The pre-gate step `Proof-doc claims are compiler-verified` loses its duplicated suite: the gate's proof row runs `node scripts/proof-check.mjs`, the step ran `check:proof` (`proof-check.mjs --self-test && proof-check.mjs`). The row reports the same failure, and 13 minutes are not an early warning. **Corrected while building (Rule 100 miss, one command would have shown it):** the self-test half is in no gate row and runs nowhere else in CI, so the step stays as `proof-check.mjs --self-test` (0.06 s) and only the suite half is dropped.

## TASK 5 — Equivalence on the whole table, then the scored run

`mutation-equivalence.yml` (trigger file or dispatch; no schedule) runs the 8 shards under `--build full` and under `--build watch` on one tree and `mutation-compare.mjs` writes `outbox/mutation-equivalence-latest.json`: for each of the 235, both verdicts and, for each source mutation, both compiled digests.
Then ONE `verify-full` dispatch on the new topology, scored. Both are read, not assumed.

## DONE CONDITION — every line an artifact (Rule 89)

1. `node scripts/mutation-lib.mjs --self-test` and `node scripts/mutation-merge.mjs --self-test` print their denominators and pass, and run in `verify`.
2. The stale-build must-fail (Task 2) is printed: exit 1 naming the mutation under `watch`, and the same fault a no-op under `full`.
3. `outbox/mutation-equivalence-latest.json`: **235 of 235 compared, 0 verdicts differing, and for every one of the 139 source mutations the watch digest equal to the full digest.** Any difference is listed by id and resolved in the outbox, not averaged away.
4. The legacy finding is answered with a number: how many of the 94 non-rebuild mutations are caught under today's leftover-build order and survive on a clean build (expected 0; each one found is an undefended claim the old order was hiding, named, and fixed or recorded).
5. One scored `verify-full` run on the new topology: 530/530 (a session dispatch), its ledger line on the branch, `Record this measurement` green, and the wall-clock printed against 6228 and 6513 s. The row's seconds in the ledger are the aggregator's; the shards' wall time is in the baseline artifact.
6. `verify` green on the landing commit, `docs/GATE-TIMING.md` carrying the new measurements, run ids in the outbox.

**What this does not prove:** that no mutation anywhere is order-dependent for a reason other than the build (a mutation of a shared file another expectation also reads is isolated only by running in a shard of its own); that 8 shards fit the repository's concurrent-job allowance when other workflows run (the scored run records whether any shard waited to start);
that the proof checks (776 s, now once) cannot also be sharded. They are the next-longest path and are named, not changed.

## TASK 6 — Outbox manifest (last)

`outbox/cc-session-<date>-gate-speed.md`: commit hashes, the equivalence artifact, the stale-build output, the legacy finding, the scored run id and its ledger run id, the measured wall-clock and runner-minutes before and after. Mark this CC-CMD DONE with the run ids.

## Cut by cost, 2026-12-16 (addendum; BUILD-ON-A: this CC-CMD already owns the shard topology)

**Status: PUSHED `580ca0ac`; MEASURED TWICE on `verify-full` (run 49916440786: slowest shard job 47.6 min, wall clock 52.4 min; run 49931078968 on the refreshed table: 44.5 min and 45.5 min, section 10 of the record); the refresh workflow's first run failed (a `gh` flag); fixed in `7f129256` and proven by run 49929312526, which committed the table `791969d4`.** Record: `outbox/cc-session-2026-12-16-shard-cost-balance.md`.

**Trigger:** the owner, 2026-12-16: "Chunk that to get that time down, we should never be in a position where an item takes an estimated 8-13 hours to run, not acceptable". Which run the figure names was not stated in the repository; the session acted on the runner gate (673 summed shard job-minutes, 54 min of wall clock on run 49803948461) and asked; the owner answered "The runner gate, the 16 shards" (2026-12-16). The local gate (a serial 9.8 h of mutation work) is not wanted, see the session doc, section 7.

**Rulings and holds read before this was built, and none undone:** the 2026-12-15 order to cut the table finer ("it cannot keep taking that long", eight to sixteen shards) is extended, not reversed; the 90-minute shard cap and `scripts/sharded-row-check.mjs`'s rule that the gate's wait outlasts it are unchanged; the watch driver's equivalence to the full compile (`outbox/mutation-equivalence-latest.json`) is untouched; row A5 of `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md` stays held for the owner.

**What changed:** the table is cut by what each mutation costs, read from a finished run's own shard logs (`scripts/mutation-shards.mjs`, `scripts/mutation-costs.mjs`, `docs/mutation-costs.json`), instead of round robin by position, and the shard count is 18 instead of 16 (`verify-full.yml`, six places, read together by `sharded-row-check.mjs`). Every caller of the cut passes the table; a missing or malformed table stops the run, there is no cut by position to fall back to. `mutation-costs-refresh.yml` rebuilds the table after each successful `verify-full` run. An id the table does not know costs its median and every shard log prints how many that is; `mutation-costs.mjs --check` reports the coverage and the predicted cut by hand and is deliberately not a gate (a coverage gate in `verify` would go red whenever mutations are added faster than a full run can measure them, and only a full run clears it; found at the commit, when the browser-gate guard refused the step).

**Done condition, every line an artifact (Rule 89):**

1. `node scripts/mutation-shards.mjs --self-test` 25/25 and `node scripts/mutation-costs.mjs --self-test` 18/18, run in `verify` as part of `check:mutation-parts`. **Met locally** (session doc, section 5).
2. The 46 mutation entries for the new modules and the harness's file list all caught: `node scripts/mutation-check.mjs --ids <the 46 ids>` prints `N/N checks passed` with no SURVIVED line. **Met locally**: 45 entries 46/46 with the baseline, the two restart-list entries 3/3.
3. A `verify-full` run on the pushed commit, with the slowest `mutation shard i of 18` job's duration and the run's wall clock read from the API and printed against **53.6 min and 54 min** (run 49803948461), and each shard log's `shard i/18:` line naming the cut's slowest, mean and lightest and how many ids the table does not know. **Measured, prediction missed:** run 49916440786 on `580ca0ac`, slowest job **47.6 min** (shard 13), mean 35.4, wall clock 52.4 min; all 18 shard logs printed their line (shard 13: 144 of 2679 mutations; every shard: 33.1 min of table cost, 91 of 2679 ids unknown, costed at the median). The prediction written before the run was 39 to 43 min; over 45 is investigated, not explained (Rule 77), and the record's section 9 is that investigation: the wall clock is queue-bound (4 jobs queued: 19 own jobs and up to 5 others against a limit of 20), and the slowest job was one slow job (its entries ran 1.16 times the table's cost, the same entries 1.01 times in another run), a spread of about 0.86 to 1.16 across jobs that a cut fixed in advance cannot see.
4. `mutation-costs-refresh.yml` dispatched once with the run id of item 3; its run either commits a table or says "the table is unchanged", and `node scripts/mutation-costs.mjs --check` run afterwards on `main` reports what the new table covers. **Not met.** The workflow fired on its own after run 49916440786 (run 49926314866) and failed: the runner's `gh` refused the log text for its escape codes (`pass --allow-escape-sequences`), so no table was written. Fixed in `scripts/mutation-costs.mjs` as `7f129256` (the flag is passed where `gh` knows it; self-test 22/22; seven `cost-gh-*` entries caught). **Met:** `mutation-costs-refresh.yml` dispatched once with run id 49916440786 (run 49929312526, success, 23:13:59Z) read 18 shard logs, 2,679 entries, 2,679 measured, 0 unmeasured, and committed `docs/mutation-costs.json` as `791969d4`; `node scripts/mutation-costs.mjs --check` on `main` after it: the table is from run 49916440786 (`580ca0ac`), 2,679 ids; the harness has 2,686, 2,679 measured, 7 cost the median 3.4 s (the seven new `cost-gh-*` entries), 0 table ids not in the harness; the cut into 18 shards predicts 30.8 minutes of mutation work for the slowest, the mean and the lightest alike; `PASS`.

**Ruling, owner 2026-12-17 (record, section 10.3): keep 18 shards cut by cost.** The options were (a) keep 18 and accept queueing when other runs overlap (18 shards plus the `full` job hold 19 of an observed 20 slots), (b) return to 16 under the cost cut, (c) a shared work queue replacing the static cut. No workflow change follows. Revisit (b) only if queueing shows up again on a quiet day; (c) is not built.

**Second measurement (record, section 10):** `verify-full` run 49931078968 on `f9a601da` (the table from run 49916440786), 2026-12-16 23:24Z to 2026-12-17 00:09Z, success: slowest `mutation shard i of 18` job **44.5 min** (shard 13), mean 36.3, wall clock **45.5 min**, no shard queued (the latest started at +0.4 min); against 53.6 / 54 min (run 49803948461). Still 1.5 min over the 39 to 43 min written before the first run; under the 45 min line. The sum of job minutes (653.5) did not fall. Shard 13 was the slowest in both 18-shard runs and its slowness follows the job, not its entries; not identified why. The shard-count decision is ruled above: keep 18.
