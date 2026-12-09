# Chrome inventory, Task 8: smoke.js reads the page's comments with the lexer (2026-12-09)

The client's `docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md` left Task 8 open: `smoke.js` carried two copies of the hand-written comment state machine that the lexer in `scripts/lib/js-comments.mjs` replaced in the chrome inventory (Task 1) and in the other two readers of JavaScript (Task 6, see `chrome-inventory-task6-2026-12-08.md`). This note is the running record of Task 8, in the order it was done. Client commit: `01fd44a` (`smoke.js` only: 97 insertions, 50 deletions; `smoke.js` is not served and `deploy-gate.yml` does not watch it, so no SW bump).

## Premises, each tried once before anything was changed (Rule 100)

| premise | the one command | result |
|---|---|---|
| T1 replacing the two machines changes which assertions change (the CC-CMD's own words for Task 8.0: "which assertions change is the finding") | `node smoke.js index.html` at client `45aaed6` as committed, then with both bodies replaced by the reader; diff the two outputs | **none change**: 1291 passed, 0 failed both ways. 1297 lines against 1298, and the one line that differs is the `exit=0` my capture wrapper wrote at the end of the second file only. `smoke-before-task8-45aaed6-2026-12-09.txt` (sha256[0:16] `d01b8d63e7318e64`), `smoke-reader-swapped-no-A765-2026-12-09.txt` (`3a36e0231c153a33`) |
| T2 the old machine's output is the page with its comments removed and nothing else | parse the page, the old machine's output and the reader's output as JavaScript (the module script, import and export lines dropped: the recipe of smoke's 'JavaScript syntax valid') | **refuted**: the page parses (P1), the reader's output parses (P2), the old machine's output does not: "Invalid or unexpected token" (P3). The real page is 2,706,495 characters; the reader leaves 1,882,588. `chrome-inventory-task8-measure-2026-12-09.mjs` and `.txt` |
| T3 the old machine reads the designed pages the lexer reads | seven designed pages (N1 to N7), each read both ways, each result compared with the expected text | **4 of 7 wrong**: N1 a regular expression holding an apostrophe then a URL string and two comments, N2 a block comment holding an apostrophe inside `${…}` of a template literal, N4 an HTML comment that names a `<script>` tag, N7 an unterminated string (the old machine returns a text; the reader raises an error that names the problem). N3, N5, N6 are controls it reads right. The reader is right on all 7. Same files as T2 |
| T4 "the workflows request Node 22" (the CC-CMD's sentence, which I wrote from a grep that found `node-version: '22'` in three workflows) | for every workflow that runs `node smoke.js`: does it set up Node? | **refuted for two of five**: `deploy-gate.yml` (`runs-on: ubuntu-latest`, line 65; `node smoke.js index.html`, line 389) and `update-drama-profiles.yml` (lines 21 and 57) have no `setup-node`; `lab-first-rule.yml`, `skim-probe.yml` and `smoke-and-verify.yml` set `'22'`. `deploy-gate.yml` is the one that blocks a deploy. What Node `ubuntu-latest` carries was **not measured**; `package.json` says `"node": ">=18"`. So `smoke.js` does not `require()` the reader (an ES module, unflagged only from Node 22.12 per the Node documentation, not tried here); it runs it in a child process, as the file's other executed blocks run theirs |
| T5 FA-3, FA-4 and FA-8 are the readers of `code` (the CC-CMD and the comment in `smoke.js` said so) | read every use of `code` in the FA block | **refuted**: FA-7 reads it too, through `sliceDecl(code, …)`. The comment in `smoke.js` is corrected and the CC-CMD's Results entry says so |

Two errors of mine on the way, both caught before they reached a commit. A first whole-page line count compared a script-only lexer with the whole-page machine, so every CSS comment counted as a difference (1,674 of 48,503 lines): invalid, dropped, and the measure above uses the page router (`stripPageComments`) on the reader side. And an apply script guarded on the machine being 22 lines by counting split elements (23) instead of newlines; it aborted on its own guard before touching the file. The earlier, valid count for the same machine text over `src/legacy/field.js` is in `chrome-inventory-task6-phase-2026-12-08.txt`: 1,829 of 43,430 lines start inside a quote-delimited string, in 22 stretches; `chrome-inventory-task6-readers-2026-12-08.txt` (P2) shows the machine text in `smoke.js` is the one in `check-js-var-tokens.mjs`, equal after dropping whitespace and semicolons (761 characters each).

## The change (client `01fd44a`)

- `blankComments` (FA-3, FA-4, FA-7, FA-8) and `blank` (PD-1 to PD-3), 22 lines each, the same text, are gone. `pageWithoutComments(src)` replaces them, defined once above the FA block: it runs `stripPageComments` from `scripts/check-chrome-inventory.mjs` in a child Node process (`execFileSync(process.execPath, ['--input-type=module', '-e', …])`) and returns `{ text }` or `{ error }`. A page the lexer cannot read is an error that names the problem, never a guessed text.
- The shape of the child's answer is checked once, where it comes back (`results` must be an array, else the typed `{ results: [], error }`); everything downstream reads `.results` directly. This is the second form of the code. The first read `(pcRun.results || []).length` in A765's coverage row, and the client's pre-push hook (the Rule 99 absence-collapse ratchet) refused the commit: `|| []` 15 against a baseline of 13. The fix is in the code; the baseline and the hook were not touched.
- Block A765, 10 assertions: N1 to N7 as in T3, R (the real page read once: no error, every `<script>` element kept, something removed, what is left parses), W (both consumers call the helper and no assignment of one of the machine's three states remains in the file) and a coverage row that reports `executed N of 7`.
- Smoke: 1301 passed, 0 failed (was 1291; the ten are A765). `smoke-first-draft-with-A765-2026-12-09.txt` (`b35181078f0b1b6c`) is the full output of the first draft: against the baseline it adds the ten A765 lines, the totals line and the wrapper's `exit=0`, and removes the old totals line, 12 added and 1 removed. The final file gives 1301 passed, 0 failed in the harness's control rows R0 and R0b.

## Rule 90: the harness, and how it was wrong

`smoke-page-comments-mutation-2026-12-09.mjs` changes one thing in a copy of `smoke.js`, runs the copy as `node smoke.js index.html`, and compares the labels that turn red with a set declared before the run. Every anchor must occur once and be applied, the mutated file must parse, and the control rows must be green. The history, with every run kept:

| run | smoke.js sha256[0:16] | result | kept as |
|---|---|---|---|
| first | the first draft | 9 of 11 as declared. R2 changed two things (it pasted the old machine into the file, so A765/W went red as well); R9 rested on a premise never run (that a child not told it is a module fails on `import`: on Node 22.23.5 it does not, module syntax is detected). Both were errors in the rows; declared sets of the other rows unchanged | `smoke-page-comments-mutation-first-run-2026-12-09.{txt,json}` |
| second | `483d781427dfc1a8` | 13 of 13 (R2 moved the machine into `old-machine.mjs`; R9 declared EQUIVALENT; R0b and R11 added to run under `NODE_OPTIONS=--no-experimental-detect-module`) | `smoke-page-comments-mutation-second-run-2026-12-09.{txt,json}` |
| third | `260dfeebd5cb5bef` | **15 of 15**: the two rows below added for the ratchet fix, and the completion check below | `smoke-page-comments-mutation-2026-12-09.{txt,json}` |

The ratchet fix added a branch, so it got rows before it was trusted: R12 makes the child answer without a `results` array (declared: the reader-down set, typed, the smoke completes), R13 does the same with the new check removed (declared: the smoke does not finish, a `TypeError` at the first read of `.results`; observed: `TypeError: Cannot read properties of undefined (reading '0')`, no results line, exit 1).

**The harness itself was weaker than it looked.** A row declared red `[]` (R7, R9: the equivalent mutants) counted as "as declared" even if `smoke.js` had crashed, because only the control rows had to reach a results line. Before the rule was written the second run's JSON was checked for the premise it relies on (every row's failed count equals the number of failed lines and the exit code is 0 exactly when that count is 0: 13 of 13). Now every row must reach `── Results: N passed, M failed` with M equal to the failed lines printed, except a row that declares a crash (R13), which must not reach it and must print the declared error name on stderr.

| row | what is changed | declared red | observed |
|---|---|---|---|
| R0 | control: `smoke.js` as committed | none | 0; 1301 passed, 0 failed |
| R0b | control under a Node that does not detect module syntax in `--eval` | none | 0; 1301 passed, 0 failed |
| R1 | the reader removes nothing | A765/N1 to N7, A765/R | 1; 8 failed |
| R2 | the old machine is the reader again | A765/N1, N2, N4, N7, A765/R | 1; 5 failed |
| R3 | a scan error is swallowed: the raw page is returned as a text | A765/N7 | 1; 1 failed |
| R4 | the child imports a path that does not exist | the 16 labels of the reader-down set | 1; 16 failed |
| R5 | the FA block reads the raw page as `code` | A765/W | 1; 1 failed |
| R6 | a hand-written state machine is pasted back in (unused) | A765/W | 1; 1 failed |
| R7 | EQUIVALENT: the child's output buffer is 128 MiB, not 256 MiB | none | 0; 1301 passed |
| R8 | the PD block reads the raw page as `code` | A765/W | 1; 1 failed |
| R9 | EQUIVALENT on this Node: the child is not told it runs a module | none | 0; 1301 passed |
| R10 | the output buffer option is removed (the default is 1 MiB; the page reads back at 1.9 MB) | the 16 labels | 1; 16 failed |
| R11 | R9 under a Node that does not detect module syntax (the case `deploy-gate.yml` could meet) | the 16 labels | 1; 16 failed |
| R12 | the child prints no `results` array | the 16 labels | 1; 16 failed |
| R13 | R12 with the shape check removed | the smoke does not finish (`TypeError`) | 1; no results line; `TypeError` on stderr |

The 16 labels of the reader-down set: A765/N1 to N7, A765/R, the A765 coverage row, FA-3, FA-4, FA-7, FA-8, PD-1, PD-2, PD-3.

## What this does not cover (Rule 91)

- 15 of 15 declared rows were run, once each, 15 of 15 anchors found exactly once and applied. A row that was not repeated could not show a flake; a flaky smoke would show as a red control (R0, R0b), and neither was.
- Seven designed pages and one real page. The pages are the cases the reader must get right; they are not a sample of the real page's variety. The real page is checked for "no error, every script element kept, something removed, what is left parses". That proves the reader did not remove code; it does not prove every comment went (the chrome inventory's own `commentSanity` counts those).
- Not mutated: the child's `timeout` (60 s; no row hangs the child), `stdio`, `encoding`, the wording of the error messages.
- Node: run on Node 22.23.5, and on the same Node with module detection switched off through `NODE_OPTIONS`. Not run on a real Node 18 or 20, and the default Node of the `ubuntu-latest` image that runs `deploy-gate.yml` was not measured.
- FA and PD labels stay green when the reader removes nothing (R1: only A765 goes red). On today's page no comment makes those assertions differ; the sensitivity to comment text sits in A765's designed pages, not in the FA and PD labels themselves.

## Files, sha256[0:16]

| file | sha |
|---|---|
| `smoke-page-comments-mutation-2026-12-09.mjs` | `384560874fa00210` |
| `smoke-page-comments-mutation-2026-12-09.txt` | `60d6469bbcaecb46` |
| `smoke-page-comments-mutation-2026-12-09.json` | `60007d79b53cfee1` |
| `smoke-page-comments-mutation-first-run-2026-12-09.txt` | `9a3611d4b039a69a` |
| `smoke-page-comments-mutation-second-run-2026-12-09.txt` | `9206b5e0860c38f1` |
| `chrome-inventory-task8-measure-2026-12-09.mjs` | `37e4ce6c6c2273ac` |
| `chrome-inventory-task8-measure-2026-12-09.txt` | `e00e58444c8a43a2` (re-run against the landed `smoke.js`: byte-identical) |
| `smoke-before-task8-45aaed6-2026-12-09.txt` | `d01b8d63e7318e64` |
| `smoke-reader-swapped-no-A765-2026-12-09.txt` | `3a36e0231c153a33` |
| `smoke-first-draft-with-A765-2026-12-09.txt` | `b35181078f0b1b6c` |
