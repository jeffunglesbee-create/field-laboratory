# CC-Session 2026-12-15: find the mutation that never ends in shard 8, in minutes, not in 2.5 hours

Owner order, this session: "rule 42 for this (and first). we can't keep spending 2.5 hours at a time, chunk it, divide it up whatever you have to do." Rule 42 (five-minute novel thinking): after three attempts at the same approach, stop and look at what the system is showing. Builds on `docs/CC-CMD-2026-11-06-gate-residuals-remaining.md` row A4 (a mutant that never ends hangs its shard), `docs/CC-CMD-2026-11-03-gate-speed.md` (the shard topology) and `.github/workflows/mutation-ids-probe.yml` (three named lists under two drivers). No new CC-CMD (BUILD-ON-A).

## The three attempts, and what they showed
1. `verify-full` 49429809831 (cap 90): 96/100, `mutation shard 8 of 8` cancelled at the cap, the other seven shards 62 to 90 minutes.
2. `verify-full` 49444539553 (cap 150, commit `0e3877f3`): 96/100, the same single failing row, shard 8 cancelled again at 150 min 16 s; the other seven shards 62 to 93 minutes (shard 2: 92 min 46 s).
3. `verify-full` 49467138140 (on `81a3a82d`, the A4 limit and the per-mutation start line): cancelled by the owner's order before it said anything.

**Correction (Rule 100).** `0e3877f3`'s message and `outbox/cc-session-2026-12-15-shard-cap.md` say shard 8 was "only slow". Attempt 2 refuted that: it did not finish in 150 minutes when it finished in 70 and 86 minutes on 2026-12-06 and 2026-12-07 (runs 47585611126, 47890683937). The cap raise was still right for shard 2 (92 min 46 s, which the old cap would have cancelled), and is kept. What the evidence says about shard 8 is a hang: its log ends at "build driver: watch, ready" in both runs, and the last orphan `sh`/`node` pair has a pid only 92 higher after 60 more minutes. What it does not say is which mutation.

## The approach that was failing, and the one that replaces it
Each attempt was a whole `verify-full`: 830 job-minutes and 2.5 hours to learn that one of 304 mutations did not end. A cap raise, a wait raise and an expectation limit were all guesses fed to that loop. The new approach asks the question directly: run shard 8's slice as 19 parallel jobs of 16 to 17 neighbouring mutations, each capped at 25 minutes. The chunk that does not finish is cancelled at its cap and its log ends at the last `start [<id>] k of N` line, which names the mutation. About 19 jobs of up to 25 minutes (at most 475 job-minutes if every chunk hung, about 150 if one does), and 25 to 35 minutes of wall clock.

## Changed
1. `scripts/mutation-bisect-plan.mjs` (new): cuts a slice (`--shard i/N`, or an explicit `--ids`) into contiguous chunks and prints the job matrix. Contiguous and in the table's order, so a mutation whose effect leaks into the next ones keeps its neighbours. `--self-test`: 11 checks, four broken plans each named.
2. `.github/workflows/mutation-bisect.yml` (new, dispatch only): a `plan` job runs the planner, a `chunk` matrix job runs each chunk through the existing composite action `.github/actions/mutation-shard` (its `ids` input), 25 minutes each, `fail-fast: false`. Inputs `shard`, `chunks`, `ids`; the second round is `ids` set to the chunk that hung and `chunks` set to its length.

## Verified in this container
- `mutation-bisect-plan --self-test` PASS; on the real table (2443 ids today, 4 more than before A4's entries) `--shard 8/8 --chunks 19` covers shard 8's 305 ids once each, in 19 chunks of 16 to 17 (checked by a count of ids, a count of unique ids and the sizes).
- Broken on purpose, each caught by the self-test: the remainder given to the wrong chunks (`c <= extra`), the chunk count not capped at the id count, the block size rounded up, one id too many per block, the cursor moving one short. One more mutant (a no-op rewrite of the cursor) was not caught because it changes nothing; it is not a hole.
- `npm run check:workflows` 82/82 and `check-browser-gate.py` verdict `gated` with the new workflow in the tree.

## Defect found by the first dispatch (matter-of-fact)
The first version of `mutation-bisect.yml` (`e145f27c`, landed as `4bc67403`) was not valid YAML: `run: echo "chunk ${{ matrix.chunk }}: $IDS"` has `: ` inside a plain scalar. GitHub refused it (push run 49468899717 with no jobs; dispatch answered 422 "Workflow does not have 'workflow_dispatch' trigger"). `npm run check:workflows` read 82/82 and `check-browser-gate.py` read `gated` on that same file, so neither parses a workflow as YAML for validity. `actionlint` named the line and column; with the colon removed it is clean, and `yaml.safe_load` over every workflow and action file in the tree parses all of them (measured, 0 failures). The first push cost one run with no jobs, no runner minutes.

## Result: run 49469228686 on `94e63c80`, 19 chunks, 05:13 to 05:40 UTC (27 minutes of wall clock, about 120 job-minutes summed from the jobs' start and end times)
| chunks | outcome | what the log says |
|---|---|---|
| 1, 2, 7 to 19 (16 chunks) | success | every mutation CAUGHT, 2 to 12 minutes each |
| 3 | **cancelled at the 25-minute cap** | last line `start [row-scan-pairs-quotes-across-the-file] 12 of 16`, 05:23:49; nothing after it for 17 minutes. Its 13th to 16th mutations did not run |
| 4, 5, 6 | failure, at the unmutated baseline | `row-confidence --self-test` 29/30: "the harness reads the clock 4x and captures it 2x". All their mutations ran (`16 record(s), 0 survived` in chunk 4). A defect of mine in `81a3a82d`, see the correction in `outbox/cc-session-2026-12-15-a4-expectation-limit.md`; fixed in `05a73aee` |

**The hung mutation is `row-scan-pairs-quotes-across-the-file`** (table entry in `scripts/mutation-check.mjs`, target `scripts/row-confidence.mjs`, expectation `node scripts/row-confidence.mjs --self-test`). Its replacement puts three naive passes in place of `stripNonCode`; the third is `/(['"`])(?:\\.|(?!\1)[\s\S])*\1/g`, whose two alternatives both match a backslash, so a string without a closing quote makes the engine try every way of splitting its backslashes.
- Reproduced here (not read): the mutated `row-confidence --self-test` ran 4 minutes of CPU (`user 3m59`) and was ended by `timeout 240`, exit 124.
- The input that does it is one file: of the 265 files in `scripts/`, only `scripts/nba-client-path-probe.mjs` took over 3 seconds through the three passes (each file under `timeout 3`). It was added by `51fbbdea` on 2026-12-08, the day after the last green full run (2026-12-07, run 47890683937, shard 8 in 86 minutes). Until then no script the self-test scans carried a string that triggered it, which is why the entry passed for weeks and then did not.
- Every shard that holds a mutation hanging like this would be cancelled at its cap, which is what runs 49429809831 and 49444539553 showed, with nothing in the log to say so; the start line and the A4 limit (30 minutes, then a named fatal) exist because of it.

**Fix.** The mutant's string pass is made unambiguous (`(?:\\[\s\S]|(?!\1)[^\\])*`: a backslash takes its next character, any other character is not a backslash), which keeps the three-passes-in-the-wrong-order shape the claim is about and cannot split a backslash run two ways. On the same file the unambiguous form takes 2 ms. The entry alone: CAUGHT in 1.6 s (it was 4 minutes and no answer). With the mutant in place (measured at `05a73aee`, in a scratch checkout) `row-confidence --self-test` fails 6 of 30 checks, the first of them "A `//` INSIDE A STRING DOES NOT HIDE WHAT COMES AFTER IT", which is the entry's claim; the unmutated tree reads 30/30 there.

**Not yet run.** Chunk 3's 13th to 16th mutations, and the whole table under the corrected harness: `verify-full` is the next step, at the cost of the full 8-shard run.

## Second change, same order: sixteen shards
Done condition of the owner's order: a full gate that does not take 2.5 hours. With the hang fixed, eight shards would still be the slowest healthy shard (90 to 93 minutes on two runs) plus the gate's own steps. `verify-full.yml` now cuts the table into sixteen: the matrix, the job name, `of:`, the artifact name and `GATE_MUTATION_SHARDS` on both gate steps, six places, all 16 (printed by a script that reads each one, run before the commit; the four table anchors that quoted `'8'` follow). The cap (150) and the wait (300 polls) are unchanged on purpose (`docs/GATE-TIMING.md`: no 16-shard shard has been timed).
- New check: `shardCountsAgree` in `scripts/sharded-row-check.mjs` (self-test 20 of 20; 11 stand-in workflows, 3 that agree and 8 that do not, and the real file), with four table entries that each leave one place at the old count: `shard-matrix-one-short`, `shard-of-left-at-the-old-count`, `shard-artifact-name-left-at-the-old-count`, `shard-job-name-left-at-the-old-count`. Each alone: CAUGHT. Before this, nothing read the six together: a miss would have shown only at the end of a run.
- Not touched: `mutation-equivalence.yml` runs its own eight and its own wait; it is a different workflow with its own count.

## STAGED (Rule 74): the run itself
Staged: `mutation-bisect.yml`. Blocked by: a workflow cannot be dispatched before it is on `main`, and this container cannot run it (the matrix, the composite action and the runner build are the runner's). Unblocked when: dispatched on `main` after this lands. Verify:
```bash
gh api -X POST repos/jeffunglesbee-create/field-laboratory/actions/workflows/mutation-bisect.yml/dispatches -f ref=main
# then, per chunk job: conclusion success, or cancelled/failure with a log whose last `start [<id>] k of N` line names the mutation.
gh api repos/jeffunglesbee-create/field-laboratory/actions/runs/<run id>/jobs --paginate -q '.jobs[] | [.name, .conclusion] | @tsv'
```
Done condition: the hung mutation is named (its id, from a cancelled chunk's log), or every chunk passes, which would say the hang depends on the whole shard's order and not on any one mutation (a finding, and the next question). MET 2026-12-15: named, reproduced, fixed (above).
