# The lab hook asks the no-launch pin on every commit (`check:no-launch-pin`)

Written 2026-12-09 at 09:38Z (`date -u`). Read from throwaway worktrees and from the artifacts named below; every figure is from one of those runs.

## What was missing

`verify` step 15 (`npm run check:no-launch`) compares the browser guard's list of browser-free commands with `EXPECTED_COMMANDS` in `scripts/no-launch-check.mjs`. Nothing at the door did. `76f4fd01` added a whole workflow (`chart-stroke-probe.yml`, with its probe script: `git show --name-status 76f4fd01` reads two `A` rows) whose `--self-test` step joined the list, 75 to 76, while the pin stayed at 75. `verify` was red on main for three commits (runs 48237202449, 48248609796, 48251377111) with the 76 steps after step 15 skipped, until `fd7f5fd9` moved the pin. The incident is written up in `outbox/lab-verify-no-launch-pin-2026-12-09.md`, which ended by filing this door as the next task.

## What this commit adds (one concern)

157 lines added, 0 removed, in four files. `outbox/no-launch-pin-door-2026-12-09.patch` is that delta (9 hunks).

| file | change |
|---|---|
| `scripts/no-launch-check.mjs` | `--pin-only` (optionally `--listing FILE`) and the exported `pinOnlyVerdict(listing, expected)`. It asks `python3 scripts/check-browser-gate.py --plain-commands` for the list and compares its length with `EXPECTED_COMMANDS`: one output line, exit 0 on a match and 1 otherwise. A guard that exited non-zero, did not start, or printed something that is not a JSON array is `NOT ESTABLISHED` and exits 1, because a count that was not read is not a match. Four checks added to its `--self-test` (68 to 72). |
| `package.json` | `check:no-launch-pin`. |
| `.githooks/pre-commit` | `npm run --silent check:no-launch-pin`, the last line before `pre-commit: ok`, with the reason in a comment. The hook now has 14 `npm run --silent check:*` lines (13 before). |
| `scripts/mutation-check.mjs` | six rows against the comparison and the entry, three against the hook line, and one self-test clause that runs the real hook with a logging `npm` stub: the line is asked exactly once when every script passes, and the hook stops at it when it fails. |

Not changed: `.github/workflows/verify.yml`, so the guard's list stays at 76 and the pin stays at 76 (the replay's case C4 reads 76 and 76 on main before this change). `outbox/INDEX.md` is generated and is not edited here.

No new CI step is needed to run the new rows. The four self-test checks run in `verify` step 15 (`check:no-launch` runs `--self-test` first), and the hook clause runs in the step that runs `npm run check:mutation-anchors` (`--stranded`, `--anchors`, then `--self-test`).

## Premises, and the one command that tested each (Rule 100)

| premise | the command | what it said |
|---|---|---|
| a trigger "a workflow or the guard is staged" (the earlier note's suggestion) covers what moves the list | `outbox/no-launch-pin-list-inputs-2026-12-09.mjs`: six edits, one at a time, from a restored scratch tree | refuted: a `package.json` alias (E4) and the guard's own table (E5) each moved the list with no workflow staged |
| an edit to a listed command's entry script moves the list or reddens the guard | the same probe, E3 | refuted: 76 before and after, guard exit 0 |
| the check costs about 0.2 s (the earlier note's figure) | `time` on the real command, three runs | refuted: 2.2 to 2.6 s |
| `--pin-only` needs a Node with `module.registerHooks` (22.15 and later) | a preload that deletes `module.registerHooks`, control = the full check | held under the simulation (a real older Node was not run, see below) |
| the hook line would have stopped the incident | four real `git commit` attempts over the incident's trees | held: the same staged tree passes without the line and is refused with it |

## Why every commit, and not when a workflow or the guard is staged

The earlier note suggested running the comparison "when the hook sees a workflow or the guard staged". `outbox/no-launch-pin-list-inputs-2026-12-09.mjs` asked first what moves the list: one scratch worktree at `0b6e9c59` (main before this change: list 76, pin 76), one edit at a time, the tree restored and asserted clean between edits, and for each edit the guard's list length and the guard's own exit status. The expected pairs were written into the file before the first run.

| edit | list | browser guard | pin 76 against the list |
|---|---|---|---|
| E0 no edit | 76 | exit 0 | match |
| E1 `verify.yml`: a step running a self-test the list does not hold | 77 | exit 0 | MISMATCH |
| E2 `chart-stroke-probe.yml`: its self-test step runs `--help` instead | 75 | **exit 1** | MISMATCH |
| E3 `scripts/axis-check.mjs`, an entry script of a listed command: a browser launch added | 76 | exit 0 | match |
| E4 `package.json`: the alias `check:no-launch` loses its `--self-test` half | 75 | exit 0 | MISMATCH |
| E5 `scripts/check-browser-gate.py`: `READONLY_MODES` gains `scripts/no-launch-check.mjs` | 77 | exit 0 | MISMATCH |

Three kinds of file moved the list: a workflow (E1, E2), a `package.json` alias (E4) and the guard's own tables (E5). A trigger on "a workflow is staged" misses two of the three; one wide enough to be safe is a list of the guard's inputs kept beside the guard, the second list that `docs/CC-CMD-2026-11-15-hook-runs-the-workflow-guards.md`, Design 1, declines to keep. That CC-CMD reached the same decision for the browser guard on 2026-11-15, from a different measurement (a script-only edit reddened that guard). The two rows I had declared wrongly are the findings: E2, declared exit 0, read exit 1 (the site's annotation pins a count of steps, and the count fell from 2 to 1 when one stopped being a self-test), and E3, declared a fall to 75 with a red guard, read 76 and green (a `--self-test` step is taken by the guard as a claim measured elsewhere, by `no-launch-check.mjs` under its trap, so the entry script's text moves neither the list nor the verdict). The first run is kept as `outbox/no-launch-pin-list-inputs-first-run-2026-12-09.txt`; the re-run was judged against the first run's pairs and every row matched.

## Cost

`npm run --silent check:no-launch-pin` alone, three runs: 2.558, 2.223 and 2.252 s. The parts, three runs each: `python3 scripts/check-browser-gate.py --plain-commands` 1.865, 1.752 and 2.167 s (it parses every workflow with PyYAML); `node scripts/no-launch-check.mjs --pin-only` called directly 2.122, 2.464 and 2.521 s; npm's own start-up, measured as a missing script name, 0.134, 0.099 and 0.247 s. The guard is nearly all of it. The earlier note's "about 0.2 s" was off by a factor of ten.

The whole hook is not a per-commit figure here: the four commits of the replay each ran it at 106.6 to 109.6 s in the final run (104.6 to 107.8 s in the first) with four hooks running at once on four cores. The line adds 2.2 to 2.6 s to a commit when run alone.

## The proof

Every check was made to fail first (Rule 90), by a harness whose expected red sets were declared before its first run.

**1. Nine mutation rows, by hand.** `outbox/no-launch-pin-door-mutation-2026-12-09.mjs`, output in `outbox/no-launch-pin-door-mutation-2026-12-09.txt`. The gate's own run of a row rebuilds the F# project around it, which this sandbox does not run, so each row's `find`, `replace` and `expect` are read from the table in `scripts/mutation-check.mjs` and run over a scratch copy of `0b6e9c59` with the four changed files overlaid. The `find` is asserted to occur once and the file asserted changed before `expect` runs. Controls first: `no-launch-check --self-test` 72/72, `mutation-check --self-test` 222/222.

| row | red set declared = observed | checks passed |
|---|---|---|
| `no-launch-check-pin-only-size-ignored` | A B C | 69/72 |
| `no-launch-check-pin-only-failed-guard-reads-ok` | B | 71/72 |
| `no-launch-check-pin-only-not-a-list-reads-ok` | B | 71/72 |
| `no-launch-check-pin-only-exit-not-set` | C | 71/72 |
| `no-launch-check-pin-only-unread-listing-passes` | C | 71/72 |
| `no-launch-check-pin-only-does-not-ask-the-guard` | D | 71/72 |
| `hook-drops-the-no-launch-pin-line` | H | 221/222 |
| `hook-exits-before-the-no-launch-pin-line` | H X | 220/222 |
| `hook-swallows-the-no-launch-pin-failure` | H | 221/222 |

The labels (A to D, H, X) are named in the harness header. Final run: `coverage: 9 of 9 rows as declared`. `node scripts/mutation-check.mjs --anchors`, run on the final tree, prints `checked 2435 of 2438 mutation anchors; 0 stale` (the earlier note's run read 2426 of 2429; the nine new rows are the difference).

The first run, `outbox/no-launch-pin-door-mutation-first-run-2026-12-09.txt`, read 8 of 9. The `not-a-list` row was NOT AS DECLARED: no label red and no summary line, 3.6 s. Its first mutation, `if (false)`, removed more than the one clause: a failed JSON parse (the traceback shape) fell through to `list.length` and the self-test died on a TypeError before printing a result. A crash is not the declared check going red. The row now replaces the clause with `if (list === null)`, which keeps the refusal of a failed parse and lets an object and a string as long as the pin through, and it read B as declared. The same first run printed `undefined/undefined checks passed` for the `hook-swallows` row, whose declared label did turn red; the next run read 221/222 for it. The cause of the missing summary line in the first run was not separated. The harness prints the tail of the command's stdout and stderr when a row has no summary line, and none of the final run's nine rows needed it.

**2. The real hook, on the real incident trees.** `outbox/no-launch-pin-door-hook-replay-2026-12-09.mjs`, output in `outbox/no-launch-pin-door-hook-replay-2026-12-09.txt`. Four real `git commit` attempts, each run by that tree's own hook with the real npm, python3 and PyYAML, nothing stubbed:

| case | tree, as the hook saw it | hook | result |
|---|---|---|---|
| C1 | `76f4fd01`'s tree (parent `ed15c753`, its two changed files staged); the guard lists 76, the pin is 75 | without the line (13 `npm run` lines) | exit 0, HEAD moved, last line `pre-commit: ok`, no `no-launch pin:` line in its output: the gap |
| C2 | the same staged tree, `git write-tree` `b7c29b550459` | with the line (14) | exit 1, HEAD unchanged, the hook's last line is the FAIL line naming 76 listed and 75 pinned, and exactly one such line |
| C3 | `fd7f5fd9`'s tree (parent `2cb03f7e`, its five changed files staged); the guard lists 76, the pin is 76 | with the line | exit 0, one `no-launch pin: ok` line reading 76 and 76 |
| C4 | `0b6e9c59`, clean tree; 76 and 76 | with the line | exit 0, `ok` reading 76 and 76: no false positive |

14 verdicts AS EXPECTED, 0 NOT. The pair that matters is C1 and C2: one staged tree, the hook without the line let it through and the hook with the line refused it, so the line is what changed the answer. The harness's nine predicates were themselves tested before the run (`predicate self-test: 9 of 9 held`). The first run, `outbox/no-launch-pin-door-hook-replay-first-run-2026-12-09.txt`, has the same verdicts. It ran on the delta as it stood before the hook comment was corrected (below), which had 155 added lines by a correct count; its header printed 153 because the counter's pattern skipped the two blank added lines (checked by counting both ways over the earlier patch: 153 with that pattern, 155 with the fixed one). The final run is on the corrected delta, 157 added and 0 removed.

**3. What moves the list.** The table above; `outbox/no-launch-pin-list-inputs-2026-12-09.mjs` and its output. Its first attempt crashed on its own anchor assertion (the E3 anchor occurs four times in the file, so it is an appended edit, not a replacement).

**4. A Node without `module.registerHooks`.** `outbox/no-launch-pin-door-node-without-register-hooks-2026-12-09.txt`. A real older Node was not run: installing one into a scratch directory was refused by this session's permission classifier, and I did not look for another way to fetch one. The check is simulated instead, by a preload that deletes `module.registerHooks`. The control is the full check under the same preload: it prints `NOT ESTABLISHED: this Node (v22.23.5) has no module.registerHooks` and exits 2. Under it `--pin-only` prints `ok` with 76 and 76 and exits 0, and a 75-command list still refuses with exit 1.

## Defects in my own apparatus, found on the way and fixed before the commit

- The self-test's first draft declared `const pinned` where the file already had one: `SyntaxError: Identifier 'pinned' has already been declared`, found by a syntax check before any run. The door's list is now `sizedList`.
- The `not-a-list` row crashed the self-test instead of failing one check (above).
- Two of the list-inputs probe's declared pairs were wrong (E2 and E3, above), and its first attempt crashed on its own anchor assertion.
- The replay's header counted 153 added lines where the delta had 155, because its pattern skipped blank added lines (above).
- The hook comment as first written said two things that were not so. It said `76f4fd01` "put a self-test step into a workflow" (it added a whole new workflow with its probe script), and it said the line runs on every commit "for the reason check:browser-gate does" (that guard goes red on a script-only edit; E3 measured that a script edit does not move this list). The comment now gives the measured reason (three kinds of file moved the list, one of the six edits did not) and says the pin was moved by hand twice, `4994ad3d` (74 to 75) and `fd7f5fd9` (75 to 76). The replay and the nine-row proof were re-run on the tree with the corrected comment, and the patch regenerated.

## Not established

- The gate's own run of the nine rows (the F# rebuild around each). Each row's find, replace and expect ran by hand; the gate runs the rows on its next scored run.
- A person's own git on a machine where `core.hooksPath` is not set. The hook is enabled per cloud session by `scripts/install_pkgs.sh`; a local machine opts in. `verify` step 15 still makes the same comparison there, after the commit.
- A pin bump left unstaged while the workflow step is staged. The hook, like every line in it, reads the working tree and not the index.
- A composite action edit, a workflow added or removed, a script that spawns another (the guard follows spawns to a depth of six) and a pair of edits in one commit were not measured as list inputs.
- A real Node below 22.15.
- The comparison is a count. A commit that removes one command from the list and adds another leaves it at 76 and passes. The pin was never able to see that, and neither can this line.
- Whether other CI-only comparisons of this class exist. This is the third counted (after the two PyYAML guards of `docs/CC-CMD-2026-11-15-hook-runs-the-workflow-guards.md`), and no census was made.
