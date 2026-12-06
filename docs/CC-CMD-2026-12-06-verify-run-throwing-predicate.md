# CC-CMD 2026-12-06: a predicate that throws becomes a named failing row (`Verify.run` catches)

**Status:** PARTIAL 2026-12-06. Task 1 (the harness fix, in this repository) is built and measured here; Tasks 2 to 4 (the port to `field-tonight`, a `mutation-run` that covers it, the 14 of 14 gate and the UEFA knockout-leg push to its `main`) are not done, and the CC-CMD stays open until they are.

**Filed because** field-tonight's `mutation-run` 47600276194 (dispatched 2026-12-06 to cover the 13 mutation ids that `uefa-knockout-leg-v1`'s port added) could not produce a clean record: the mutation `forecast-standings-long-name-read` is recorded CRASHED, in shard 13/21, on both attempts of the run. The merged record is `ok: false`, tally `{"CAUGHT":1118,"CRASHED":1}`, coverage `1119 of 1119`. The cause is not the 13 new ids and not the compiler: a predicate in the F# suite raises, `Verify.run` has no catch, and the exception ends the whole suite with no row naming it. The knockout-leg port cannot reach `mutation-record` green (and so 14 of 14) until a record exists in which this mutation is not CRASHED.

**BUILD-ON-A (searched by content, 2026-12-06):** `grep -rln "predicate that throws\|throwing predicate\|uncaught Exception\|long-name-read\|Verify.run.*catch" docs outbox` in this repository, and the same in `field-tonight`'s `docs` and `outbox`: no CC-CMD covers it. The nearest is field-tonight's `docs/CC-CMD-2026-12-03-mutation-compiler-crash-evidence.md`, which is about the F# COMPILER crashing mid-run (a null reference inside `dotnet fable`); this CRASHED verdict has a different cause (the suite's own predicate raising) and a compiler crash does not explain it. The restore-build crash evidence from the same run is added to that CC-CMD as an addendum, not filed here. Rulings and holds read: `src/Verify.fs`'s own header (what is guaranteed by the compiler and what is not; a new verdict case must be handled by every reader, FS0025), `src/SuiteView.fs`'s comment saying exactly that a fourth verdict "is a compile error here rather than a row that renders blank", and the `Not decided here` of the compiler-crash CC-CMD (nothing in it is undone). LAB-FIRST-A: `Verify.fs` is a byte-identical copy in both repositories, so the change is built here and ported.

## Probe block (run 2026-12-06; the numbers are the spec)

| fact | command | result |
|---|---|---|
| the mutation crashes at field-tonight HEAD and at the commit before it | `node scripts/mutation-check.mjs --ids forecast-standings-long-name-read` in a worktree of `8c59e13` (the commit before the UEFA port) | verdict CRASHED, exit 1, no failing row |
| the commit that introduced it | the same command in worktrees of `1772a5e^`, `1772a5e`, `9145d5f` | `1772a5e^`: **CAUGHT (20 rows)**; `1772a5e`: **CRASHED**; `9145d5f`: **CRASHED** |
| what the throw is | `Tables.build` returns `Error "the table's order and its ranks disagree, so the zone lines would fall under the wrong clubs"` (field-tonight's `Tables.fs`, the check added by `1772a5e`) when the mutation decodes the long club name; the Suite helper `sections` (field-tonight's `Suite.fs`) is `match built league body with Ok s -> s \| Error why -> failwith why` and is called from inside predicates | the mutation breaks a precondition the new table check enforces, the helper raises, the predicate raises |
| nothing catches a raise | `grep -n "try\|catch" src/Verify.fs` before the change | no match: `run` applied the predicate with no handler, so the exception left `Verify.run`, `runRows` and `runGate` and ended the process |
| it is not one helper | `grep -n "failwith why" src/Suite.fs` (field-tonight) | four Result-unwrapping helpers raise the same way (`table`, `sections`, and two `overlayOf`): fixing `sections` alone would leave three |
| the record that said otherwise was not of this tree | `git show 9145d5f:outbox/mutation-latest.json` | `generated_at 2026-12-05T03:24:11Z`, `forecast-standings-long-name-read` CAUGHT on 8 rows; at that commit the mutation CRASHES (above). The record describes a tree that is not the one it was committed with |

(The 20 rows at `1772a5e^` and the 8 rows in the record are different counts for the same id at different trees; neither is a measurement of the other.)

## What was built (Task 1, this repository)

| file | change |
|---|---|
| `src/Verify.fs` | `Verdict` gains `Threw of message: string`; `run` is `try judge c with ex -> Threw ex.Message` (`judge` is the former body of `run`, unchanged line for line, so the two existing mutations that anchor on its lines still anchor); `verdictLabel` prints `THREW`; `verdictDetail` prints the exception's message |
| `src/SuiteView.fs`, `index.html` | the page's verdict mapping handles the fourth case (`FS0025` required it) and styles it |
| `src/VerifyMain.fs` | 4 self-test rows: a raise on the must-hold input and on the must-fail input are each `Threw "boom"`; `THREW` has its own label and the detail carries the message; a raising row among others is a named failing row and the gate is blocked. Rows run `Verify.run` through a guard of their own so that a missing catch FAILS a named row instead of ending the self-test |
| `scripts/mutation-check.mjs` | 5 mutations: `verify-run-lets-a-throw-escape`, `verify-a-throw-counts-as-held`, `verify-threw-drops-the-exception-message`, `verify-threw-is-labelled-as-a-pass`, `verify-threw-detail-drops-the-message` |

### Verified here (2026-12-06, this container)

| claim | command | result |
|---|---|---|
| it compiles, nothing in the compiler's output is a warning or an error | `npm run build > log; grep -ciE "warning (FS\|NU)[0-9]+\|error FS" log` | exit 0, 0 matches (19.5 s compile) |
| the suite holds, the four new rows among it | `node build/VerifyMain.js` | `606/606 checks held`, exit 0; the four rows print `PASS` by name |
| the five new mutations are each caught | `node scripts/mutation-check.mjs --ids <the five>` | `6/6 checks passed` (the unmutated tree, and each mutation red), 1 min 12 s |
| no anchor in the table broke | `node scripts/mutation-check.mjs --anchors` | `checked 2398 of 2401 mutation anchors; 0 stale` |
| the compile-the-violation proofs still hold against the changed type | `node scripts/proof-check.mjs --self-test && node scripts/proof-check.mjs` | `127/127`, `140/140` |

## Premises, each with the command that refutes it (Rule 100)

| premise | refuted by | status |
|---|---|---|
| P1. The catch belongs in `Verify.run`, not in the `sections` helper. | A second raising helper in the suite (four exist), or a throw that cannot be seen from a predicate | holds on the four helpers; the layer that all of them share is `run` |
| P2. Once `run` catches, `forecast-standings-long-name-read` is CAUGHT on the row named in its `caughtBy`, and no other mutation changes verdict. | Task 3's merged record: any other id whose verdict moves, or this one CAUGHT-WRONG-ROW | **not measured yet** (Task 2 measures it on field-tonight's suite, where the crash lives; this repository's suite does not contain `Tables.fs`'s new check) |
| P3. Nothing outside the F# parses the printed labels in a way that `THREW` breaks. | `grep` for the labels in `scripts` and `.github` in both repositories | this repository: no parser of `FAIL`/`NO TEETH` over `VerifyMain` output (the engine here reads the exit status). field-tonight: `scripts/mutation-lib.mjs`'s `failingRows` matches `^(FAIL\|NO TEETH)\s` and **would not see a `THREW` row**, which would leave the same mutation CRASHED: Task 2 |

## Tasks

1. **Built here** (above).
2. **Port to field-tonight (LAB-FIRST-A: after this one).** `src/Verify.fs` byte for byte (`cmp` against this repository's file); `src/VerifyMain.fs` by `git apply` of this change (the two files differ in their header comment and in the closing run block, read with `diff` over the first 200 lines; `git apply` reports whether every hunk applies, and a hunk that does not is a stop, not a hand edit); `scripts/mutation-lib.mjs` `failingRows` matches `THREW` as well, with a row in the engine's self-test broken on purpose (the old regex must turn it red); the five mutations in `scripts/mutations.mjs` with `caughtBy` taken from the failing rows a run measures; `forecast-standings-long-name-read`'s `caughtBy` checked against the rows it now fails on. Artifact: the engine's self-test, `node scripts/mutation-check.mjs --ids <the five and the long-name id>` printing CAUGHT for each with its failing rows, and `--anchors` with 0 stale.
3. **A `mutation-run` that covers the table**, dispatched by the push to `main` or by `workflow_dispatch` on the session branch, so the record is of the tree that will be pushed. Artifact: `outbox/mutation-latest.json` with `ok: true`, `coverage` of every id in the table, `notGood` empty, and `1119 + 5` ids.
4. **The gate and the push.** `PW_USE_SYSTEM_CHROMIUM=1 node scripts/confidence.mjs --record` at 14 of 14 on field-tonight, then the push to `main` carrying the UEFA knockout-leg port (`b614b8f` on `ccr-7fa7ff1c-jy4p5q`, which is NOT on `main`), this fix and the record together. Outbox manifest last (Rule 87.5).

## Task 2 built (field-tonight, 2026-12-06, session branch `ccr-7fa7ff1c-jy4p5q`, commit `cda4592`)

`src/Verify.fs` byte for byte; `src/VerifyMain.fs` by `git apply` (the hunk applied clean); `failingRows` in field-tonight's `scripts/mutation-lib.mjs` reads a `THREW` row as failing, with an engine self-test row that goes red on the old regex (`got [] want ["a raising row"]`) and green on the new one; the five mutations in `scripts/mutations.mjs` with `caughtBy`. Measured on field-tonight's suite:

| claim | command | result |
|---|---|---|
| the crashing mutation is now caught | `node scripts/mutation-check.mjs --ids forecast-standings-long-name-read,<the five>` | **6 of 6 CAUGHT**; `forecast-standings-long-name-read` on 30 rows (it was CRASHED with none); each of the five on the row its `caughtBy` names (no CAUGHT-WRONG-ROW); 5 min 38 s |
| the suite holds | `node build/VerifyMain.js` | `1268/1268 checks held`; the four new rows print PASS |
| anchors | `node scripts/mutation-check.mjs --anchors` | `checked 1124 of 1124 anchors: 0 not exactly once` |

Premise P3 is resolved as above (the one parser that needed the change was changed and broken on purpose). Premise P2 is half answered: the long-name mutation is CAUGHT, and "no other mutation changes verdict" is answered only by Task 3's covering run (`mutation-run` 47612740891, dispatched 2026-12-06T05:22Z on `de90985`). Tasks 3 and 4 are open.

## Not decided here (the owner's call)

The `mutation-record` row proves that every id is in the record and CAUGHT, not that the record is of the tree being committed (the `9145d5f` example above: a record that says CAUGHT for an id that crashes at that commit). A freshness check would turn the gate red after every source change until a ~70 minute run lands, and the record is written by the runner and landed in one push by design. Whether to pay that, or to print the commit a record was generated at and let the reader compare, is the owner's; nothing here builds either.

## Not in scope

Changing what `sections` does; the compiler-crash CC-CMD's Tasks 2 and 3; any change to `decide`, which already treats every verdict that is not `Held` as failing, so `Threw` is blocked without a change to it (shown by the fourth self-test row).
