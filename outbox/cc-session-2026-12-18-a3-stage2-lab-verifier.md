# Session 2026-12-18: ask A3 stage 2, the lab side. A scheduled executor for the relay's figure-window record, so the STAGED claim has an owner

**Scope.** `scripts/cc-cmd-followup.mjs` (one helper, one open-ask entry, eight self-test rows), `scripts/mutation-check.mjs` (seven entries), `docs/CC-CMD-2026-08-23-finality-dimension.md` (the A3 entry and its status line).
**Source of the ask.** The relay's stage 2 record (`field-relay-nba` `b3507ac`, session doc `outbox/cc-session-2026-12-18-a3-stage2-relay.md` there) has a lab-side consumer that is STAGED. This lab's pre-commit hook refused the CC-CMD update that said so.
**Status: BUILT LOCALLY, PUSH HELD.** The entry reads `HTTP 403` today, which is the true state: the route is not deployed.

## What stopped the commit

`scripts/staged-verifier-check.mjs` (a pre-commit gate) failed on my first commit of the A3 update:

```
1 staged claim(s) name NO verifier:
    docs/CC-CMD-2026-08-23-finality-dimension.md: - **A3. Bind the window to the figure.** ...
A staged claim with no executor is a claim with no owner. It can only be cleared by a human remembering to look ...
Tag it:  **STAGED** (verifier: <id> @ <repo>/<workflow.yml>)
```

Nothing landed. I had written `**STAGED (Rule 74), the lab side:**`, a bold STAGED marker on a line that names no executor. Reading the check showed three ways to make it green and one right way:

| way | what it would have been |
|---|---|
| drop the bold, or reword so the pattern does not match | evading the guard; the claim would still have no owner |
| tag it `(verifier: x @ relay/some.yml)` | the check reads a `relay/` tag for well-formedness only, so it would pass with no workflow behind it |
| put the id in a comment in `scripts/cc-cmd-followup.mjs` | the check's resolver is `registry.includes(id)`, a substring read; a comment satisfies it |
| **build the executor** | an open ask in the follow-up registry, which `drift-sentinel.yml` runs every day |

## What was built

| file | change |
|---|---|
| `scripts/cc-cmd-followup.mjs` | `figureWindowRecord(j)`: three states over `GET /quality/figure-window?date=<yesterday UTC>`. `null` = the route answered and the date has no rows (off-slate, or the day after the deploy); `true` = rows exist and `coverage.compared >= 1`; `false` = not the contracted shape (a `200` with no `coverage`, `ok:false`, counts that are not numbers) or rows written with no comparator. One entry in `ASKS` (`...(A3 stage 2, figure-window-record)`) with a `mustFailOn` that has rows and zero compared, so the control exercises the defect path and not the null gate. Eight self-test rows. |
| `scripts/mutation-check.mjs` | seven entries, one per claim of the predicate and the entry: none-compared reads landed; no-rows is a defect; `ok` ignored; rows may be a string; compared may be a string; the route names no date; the predicate is `() => true`. |
| `docs/CC-CMD-2026-08-23-finality-dimension.md` | the A3 line carries `**STAGED** (verifier: figure-window-record @ lab/drift-sentinel.yml)`, says what the executor reads and what it does not, and keeps the two items with no executor yet (the mislabel tabulation and the drift check between the relay's ported functions and the census) as staged, with their unblock and done condition. The status line says stage 2's relay side is built locally and held. |

## Premises, each with the one command that tried to refute it (Rule 100)

| premise | command | result |
|---|---|---|
| a bold STAGED marker in a CC-CMD is prose | the commit | **refuted**: the pre-commit hook failed it (above) |
| the check proves its verifier exists | `sed -n 140,165p scripts/staged-verifier-check.mjs` | **refuted**: `registry.includes(c.id)` is a substring read. The entry is real and the self-test asserts `ASKS.find(...)` found it, because `find` returns `undefined` rather than failing. |
| an open ask on a route that is not deployed is safe for the sentinel | `curl` on `/quality/coverage?days=7`, an existing open ask whose route is not a route | **held**: `403`, and the loop counts it unreachable, fatal only if every probe is. The live run below reproduces it for the new entry. |
| the entry has to be exempt from drift-sentinel's own failures | read the exit rule (`unreachable === rows.length`) | **held**: the same run printed `2 unverifiable` and exited 0 |
| `yesterdayUTC()` is the right date | `date` in the relay is the UTC date of the job's enqueue (CONTRACTS.md, relay) | **held**, with a cost: on the deploy day yesterday has no rows, so the entry reads `no rows` for up to a day after the first slate cycle. Intended; it is the `null` state. |

## Verified (commands run in this tree)

| what | command | result |
|---|---|---|
| the predicate discriminates | `node scripts/cc-cmd-followup.mjs --self-test` | 68 of 68 checks passed (was 58); the new rows include the entry's own negative control being rejected |
| the rows can fail | `node scripts/mutation-check.mjs --ids <the seven>` | `7 record(s), 0 survived`; the harness's own control passes (the unmutated tree passes every expectation) |
| the table's anchors | `node scripts/mutation-check.mjs --anchors` | `checked 2712 of 2715 mutation anchors; 0 stale`; HEAD's table read `2705 of 2708`, so the three unchecked are older and the seven are all checked |
| the staged claim resolves | `node scripts/staged-verifier-check.mjs` and `--self-test` | `resolved locally 2`, the A3 entry among them; 10 of 10 self-test checks |
| the entry against the live relay | `NODE_USE_ENV_PROXY=1 node scripts/cc-cmd-followup.mjs` | `HTTP 403   CC-CMD-2026-08-23-finality-dimension (A3 stage 2, figure-window-record)`, probe `/quality/figure-window?date=2026-12-17`, exit 0 |

**Coverage (Rule 91):** the entry reads one UTC date, yesterday's, per run, against one route; 8 self-test rows and 7 mutations over its predicate and its entry. It does **not** read the mislabel count, the verdict of any figure, or the relay's write path.
**Not covered:** a live `true` or `no rows` (the route is not deployed); `drift-sentinel.yml` itself on a runner (the step that runs this script is unchanged and was not run here, only the script was).

## Done condition

1. After the relay push and its deploy, `NODE_USE_ENV_PROXY=1 node scripts/cc-cmd-followup.mjs | grep -A1 figure-window-record` prints `HTTP 403` replaced by `no rows` (the route answers, the date is empty) and then, once a slate cycle has written a row for a UTC date, `LANDED`. Artifact: that printed line, recorded in the relay's done-condition manifest.
2. `drift-sentinel.yml`'s next scheduled run prints the same line in its log (`gh api` on the run's job log).
3. Not done by this entry, and written as a second item on the A3 line with its unblock: the per-day mislabel tabulation and the drift check between the relay's `src/figure-window.js` and `scripts/figure-window-census.mjs`.
