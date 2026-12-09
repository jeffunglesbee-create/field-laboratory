# Lab `verify` was red on main from 76f4fd01: the no-launch pin was 75 and the guard's list was 76

Written 2026-12-09 at 07:35Z (`date -u`). Read from the runner logs and from throwaway worktrees; nothing here is from memory.

## What was red, and since when

| run | head | created (Z) | `verify` job |
|---|---|---|---|
| 48227980980 | `79d3e0d4` | 04:22:24 | success (the last green) |
| 48237202449 | `76f4fd01` | 05:35:40 | failure at step 15 |
| 48248609796 | `260dc97d` | 07:02:30 | failure at step 15 |
| 48251377111 | `fcd8a4bb` | 07:21:56 | failure at step 15 |

Step 15 is `npm run check:no-launch` = `node scripts/no-launch-check.mjs --self-test && node scripts/no-launch-check.mjs`. In all three red runs the self-test prints `67/68 checks passed` and one line, `FAIL  THE PIN IS THE GUARD'S COUNT TODAY: ... lists exactly EXPECTED_COMMANDS commands (change the constant with the step that changes the list)`, then `##[error]status 0;` (read from the logs of 48237202449 line 847, 48248609796 line 847 and 48251377111 line 847).

In each of the three runs the `verify` job has 126 steps: 49 success, 1 failure, **76 skipped**, the first skipped being step 16 (`Render checks (both captures, including the state transition)`). Those 76 steps have not run on main since 04:22Z. The other jobs of the same runs (`claim-sweep`, `drama-backfill`, `browser-gate`, `push-lands`, `patent-watch`, `weather-availability`) are separate jobs and ran.

## Cause, measured

`python3 scripts/check-browser-gate.py --plain-commands` is a JSON array of the browser-free commands the guard lists. Its length, at four commits (each in a throwaway `git worktree`, same command): `79d3e0d4` 75; `76f4fd01` 76; `260dc97d` 76; HEAD 76. The pin, `export const EXPECTED_COMMANDS` in `scripts/no-launch-check.mjs`, was 75 at both `79d3e0d4` and `76f4fd01`.

The one element that `76f4fd01` added to the list (diff of the two arrays, element by element): `{"cmd":["node","outbox/chart-stroke-probe-2026-12-08.mjs","--self-test"],"why":"self-test"}`. `76f4fd01` is "probe: the chart-stroke probe and its dispatch-only workflow (Task 0 of the client's chart CC-CMD)", two files: `.github/workflows/chart-stroke-probe.yml` and `outbox/chart-stroke-probe-2026-12-08.mjs`. It is this session's commit. The check's own text and the comment on the constant both say "change this number WITH the step that adds or removes a browser-free self-test"; I did not.

## Why nothing stopped it before the push

The pin is read by one script, `scripts/no-launch-check.mjs` (a grep of the repository for `EXPECTED_COMMANDS` finds it there and in the mutation table's rows), and that script runs from one place, `verify.yml` step 15 (`npm run check:no-launch`). `.githooks/pre-commit` runs thirteen `npm run` checks (lines 27 to 114: `check:browser-gate` at line 102, `check:mutation-anchors` at line 63) and none of them is `check:no-launch`; `check:browser-gate` runs the guard itself, not the count. So a commit that changes the list is not stopped at the commit.
I found the red at 07:26Z, when I listed the lab's `verify` runs after pushing `9503ce4c`. The run for `76f4fd01` had finished red about 1 hour 50 minutes earlier, and two of my pushes that start `verify`, `260dc97d` (07:00Z) and `fcd8a4bb` (07:20Z), went on top of it. Rule 77: read the run first. I had not read it.

## The fix

The pattern of `4994ad3d` (the 74 to 75 bump, 2026-11-27), with the same literals:

- `scripts/no-launch-check.mjs`: `EXPECTED_COMMANDS` 75 to 76; the doc comment's list of dated sizes gains `2026-12-09: 76 with chart-stroke-probe-2026-12-08.mjs --self-test`; the literals that tie the self-test's fixtures to the constant move by one (the pinned count in the two "ASKS OF THE GUARD" labels and `=== 76` / `expected === 76`; the fixture sizes `cliRun('76', 76)`, `cliRun('77', 77)`, `cliRun('scan', 76, ...)`; the labels and regexes that read "the pin is 76", "pins 76", "A LIST OF 76 CLEAN COMMANDS", "A LIST OF 77 exits non-zero ... (77 listed, 76 pinned)").
- `scripts/mutation-check.mjs`, row `no-launch-check-pin-constant-stale`: `find` "export const EXPECTED_COMMANDS = 76", `replace` "... = 75" (the row keeps asking for a pin one below the real one; its old anchor, "= 75", no longer exists in the file).

Applied by a script that names every line and asserts the old text occurs there exactly the stated number of times and that the new text is present afterwards (20 replacements applied, none refused). `git diff --stat`: 2 files, 18 insertions, 18 deletions.

## Evidence

| what | result | artifact |
|---|---|---|
| the fixed self-test, full tree (with `build/` and `node_modules`) | `68/68 checks passed`, exit 0; `PASS  THE PIN IS THE GUARD'S COUNT TODAY` (the runner's three red runs read `67/68`) | this session's run; its output is not committed (it is 900 lines of PASS rows) |
| the real entry over the guard's whole list | `checked 76 of 76 commands: 76 exited 0 with 0 launches; controls: 3 of 3 saw a launch; the guard's list is the pinned 76; scanned 254 scripts: 14 of 14 lines that name the node options are on the list, 0 listed line(s) are gone`; the new command's row: `ok [self-test] node outbox/chart-stroke-probe-2026-12-08.mjs --self-test (exit 0; 0 launch(es); 0.1 s)`; exit 0 | `outbox/no-launch-check-real-76-2026-12-09.txt` (83 lines, unedited) |
| the pin row's mutation, by hand (the row's own find and replace over the fixed file; anchor asserted unique and applied) | the control reads `63/65`, the mutant `56/65`; **the mutant has 7 FAIL lines the control does not**: the pin's own check and the six rows that tie the literal sizes 76 and 77 to the constant; the 2 FAIL lines the two share read `playwright-core is not installed here (npm ci)` and `build/ is not here, so the artifact the CC-CMD names was not produced`, both properties of the throwaway worktree | `outbox/no-launch-pin-mutation-2026-12-09.txt` |

Rule 90, said plainly: the first red set of this check was the runner's, three times, with the pin at 75 against a list of 76; the by-hand mutation above is the same state made on purpose over the fixed file, and the control reproduces only the two environment-caused lines. The mutation row itself (the harness's own run of it) is not run here: the harness builds with `dotnet fable watch` around every mutation, and this sandbox does not run that. `node scripts/mutation-check.mjs --anchors` (read-only), run here on the edited tree before the commit, prints `checked 2426 of 2429 mutation anchors; 0 stale` (exit 0), so the row's new anchor is found and unique; the full table runs in the gate.

## Not established by this commit

- The 76 skipped steps of `verify`. They run for the first time since 04:22Z on the push of this commit, against everything that has landed since (the chart-stroke workflow and harness, the NBA probe prose, the served-page workflow, three outbox commits, bot commits). What they report is not known from here; the run is read to its last step and its result is recorded in `outbox/lab-verify-no-launch-pin-run-2026-12-09.md` (a new file, so this note stays as written).
- Whether a second command was added to the list without a pin move: the list at HEAD is 76 and the pin is now 76, so none is missing; the count says nothing about a command that was removed and replaced.

## The class, and what follows from it

The pin is a count that moves with every browser-free `--self-test` or read-only mode added to a workflow, and the only thing that reads it is a CI step that takes about two minutes to reach. `4994ad3d` moved it by hand, correctly. This time the commit that moved the list was a workflow plus a probe, and a person (me) committing a probe has no reason to think of a pin in a different script.

A cheap guard would run the one comparison, `JSON.parse(python3 scripts/check-browser-gate.py --plain-commands).length === EXPECTED_COMMANDS`, when the hook sees a workflow or the guard staged: about 0.2 s, no browser, no network. It is not built in this commit (this commit is the pin and its evidence, one concern). It is filed as the next task in this session's list, to be built with its own mutation and its own commit once the `verify` run above is read.
