# Session Record: a predicate that throws becomes a named failing row (`Verify.run` catches)

- Date: 2026-12-06
- Repo: `field-laboratory` (field-tonight is ported in its own entry, after this one lands)
- Scope: `src/Verify.fs`, `src/VerifyMain.fs`, `src/SuiteView.fs`, `index.html` (one CSS rule), `scripts/mutation-check.mjs` (5 entries), `docs/CC-CMD-2026-12-06-verify-run-throwing-predicate.md` (new), this entry.
- Authority: BUILD-ON-A ("after filing, build what is unblocked") and the owner's standing order of this session's brief, the knockout-leg port to field-tonight at `confidence.mjs --record` 14 of 14. The port cannot reach 14 of 14 until a mutation record without a CRASHED verdict exists, and this is the defect that makes one. No ESPN request was made, no ESPN-reading workflow dispatched, no Drive upload dispatched.
- CC-CMD: `docs/CC-CMD-2026-12-06-verify-run-throwing-predicate.md` (Status PARTIAL: Task 1 built here; Tasks 2 to 4 are field-tonight's).

## What was found, and how (field-tonight, 2026-12-06)

| claim | method | result |
|---|---|---|
| `mutation-run` 47600276194 could not give a clean record | job logs, `gh api .../actions/runs/47600276194/attempts/{1,2}/jobs` | shard 13/21 failed on both attempts; its log says `CRASHED  forecast-standings-long-name-read` and the shard tally `{"CAUGHT":52,"CRASHED":1}`; merged record `ok:false`, `{"CAUGHT":1118,"CRASHED":1}`, 1119 of 1119 |
| it is not the 13 new ids | the same mutation run in a worktree of the commit before them (`8c59e13`) | CRASHED there too |
| which commit introduced it | the same command, worktrees of `1772a5e^`, `1772a5e`, `9145d5f` | **CAUGHT (20 rows)**, **CRASHED**, **CRASHED** |
| why it crashes | `Tables.build` now refuses a table whose order and ranks disagree (field-tonight's `Tables.fs`, `1772a5e`); the suite helper `sections` is `failwith why` on that Error; `Verify.run` had no catch | one raising predicate ends the suite, and no row names it |
| the committed record said CAUGHT | `git show 9145d5f:outbox/mutation-latest.json` | `generated_at 2026-12-05T03:24:11Z`, CAUGHT on 8 rows, for an id that CRASHES at that commit |

## What was built, and verified here (this container)

| claim | command | result |
|---|---|---|
| compiles, no warning or error in the compiler output | `npm run build > log; grep -ciE "warning (FS\|NU)[0-9]+\|error FS" log` | exit 0, 0 matches |
| the F# suite holds with the four new rows | `node build/VerifyMain.js` | `606/606 checks held`, exit 0 |
| five new mutations are caught | `node scripts/mutation-check.mjs --ids <the five>` | `6/6 checks passed`, 1 min 12 s |
| anchors | `node scripts/mutation-check.mjs --anchors` | `checked 2398 of 2401 mutation anchors; 0 stale` |
| the compile-the-violation proofs still hold | `node scripts/proof-check.mjs --self-test && node scripts/proof-check.mjs` | 127/127 and 140/140 |

## Not verified, and what unblocks each (Rules 73, 74, 91)

1. **That the fix makes `forecast-standings-long-name-read` CAUGHT on field-tonight.** This repository's suite does not contain the table check that makes the helper raise, so the mutation cannot be run here. Unblock: the port (CC-CMD Task 2), then `node scripts/mutation-check.mjs --ids forecast-standings-long-name-read,<the five>` in field-tonight.
2. **The lab's full gate and the lab's `verify` run** were not run in this container; the runner `verify` workflow on the pushed commit is the proof and is cited by run id in the follow-up entry.
3. **That no other mutation changes verdict** (premise P2 in the CC-CMD): only a `mutation-run` that covers the whole table can say, and it is field-tonight's (Task 3).

## HEAD progression

`7b322415` (origin/main on arrival) -> this commit (source, mutations, CC-CMD and this entry paired).
