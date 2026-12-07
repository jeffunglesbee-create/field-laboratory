# Session Record: verify's live-slate render step starts its own server, and the no-launch check prints what a failing command printed

- Date: 2026-12-07
- Repo: `field-laboratory`
- Scope: `.github/workflows/verify.yml` (one step, 6 lines), `scripts/workflow-check.mjs` (one structural rule, 71 to 82 checks, 785 to 920 lines), `scripts/no-launch-check.mjs` (an evidence block and a neutralizer for the runner's legacy command prefix, self-test 58 to 68 checks, 619 to 710 lines), `scripts/mutation-check.mjs` (28 entries: 8 + 10 + 10), the two CC-CMDs that own this code (an addendum each), this entry and `outbox/verify-red-fix-proof-2026-12-07.txt` (the runner proof, copied out of two logs).
- Authority: the owner's "Fix verify" (2026-12-07), approving this proposal as written: "(1) make step 114 start its own server, as steps 16, 17 and 61 do, so it fails only for its own reasons; (2) make the no-launch check print a failing command's whole kept output (4000 characters) instead of its last 120, so the next double-cycle failure explains itself. Each gets a mutation that fails first, after a BUILD-ON-A search."
- BUILD-ON-A: `docs/CC-CMD-*.md` searched by content (`workflow-check`, `no-launch`, `check:live`, `ERR_CONNECTION_REFUSED`, `localhost:8080`, `serve.mjs`). Two CC-CMDs own the code and carry an addendum: `CC-CMD-2026-11-11-runner-apt-mirror-dns.md` (item 3, the no-launch check) and `CC-CMD-2026-11-18-split-live-weather-check.md` (Task 2, the live-slate step). `CC-CMD-2026-11-11-workflow-pipes-into-tee.md` (DONE) is the same file with a different rule; this adds a rule beside it and changes none of its rulings. No Status, ruling, hold or VOID window of the three is touched.

## What was wrong (verify run 47490937002, `fd1e1355`, 2026-12-05, job 145583270303)

| fact | source | value |
|---|---|---|
| step 15, the no-launch check, failed and its log named the failing row only up to the 120th character of its last line | the job's log, line 934 | ``FAIL: `node scripts/mutation-lib.mjs --self-test` did not complete (exit 1: ::error title=a double cycle is waited out when the settle window is longer than the gap%2C and the digest is of the fin), so it is not established that it launches nothing`` |
| the steps that start `scripts/serve.mjs` after it were skipped | `gh api repos/jeffunglesbee-create/field-laboratory/actions/jobs/145583270303`, steps 16, 17, 61 | all three `skipped`; the job has 48 `success`, 76 `skipped`, 2 `failure` steps |
| step 114, `Render check against the LIVE slate`, ran and failed with a refusal that says nothing about the render | the job's log, line 2337 | `page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:8080/` |
| the row's own detail line (the third argument of its `check`, `JSON.stringify(dm)`) was printed by the self-test and then dropped | line 934 above: the wrapper's sentence keeps 120 characters of the LAST line only | the last line of a failing self-test is its closing `::error` annotation, and the detail that names what the row measured sits before it, in the `FAIL` row's `→` line |

Step 114 carries `if: "!cancelled() && steps.build.outcome == 'success' && steps.chromium.outcome == 'success'"` on purpose: it is a report, and a report runs when a sibling report is red (the comment block above `Every gate row has teeth` in `verify.yml` says why). It waited on :8080 and started no server, because the steps that start one carry the default `if: success()` and are skipped after any failure. Two red steps for one cause, and the second one said `ERR_CONNECTION_REFUSED`.

## Premises tried first (Rule 100: the one command that tried to refute each)

| premise | the command | result |
|---|---|---|
| step 114 failed for a reason of its own | the job's steps and log (rows above) | refuted: steps 16, 17, 61 skipped, no listener on :8080, line 2337 |
| printing a failing command's output could raise annotations from the `::error` lines in it | the annotations of job 145583270303; the existing `FAIL:` line already carries `::error title=...` mid-line | no annotation came from that text: the job lists "Process completed with exit code 1." twice, a Node 20 deprecation notice and one F# annotation. A mid-line `::error` is inert. A line that STARTS with `::` is a workflow command, so every printed line gets the prefix `| `, a self-test row holds that and a mutation removes it. **This premise tried one of the runner's two command syntaxes and called the output inert; the next row is the other.** |
| the `| ` prefix makes every printed line inert to the runner | the first runner proof: job 146434816978 of run 47760883953, its log and its annotations (`outbox/verify-red-fix-proof-2026-12-07.txt`) | **refuted.** The runner also reads the legacy prefix (two hash signs and an opening bracket) ANYWHERE in a line, drops what is before it and runs the rest. A LABEL of the check's own self-test spelled it mid-text (log line 858): the log shows an error line that begins mid-label, and annotation 6 is the same text, raised on a step of a run whose other rows were passing. The `| ::error ...` evidence line of the same run raised nothing |
| the neutralized output is inert on the runner, and a raw print of the same text is not | the second runner proof: job 146448323941 of run 47765095697, one row's label made hostile (below) | confirmed. Step 15 prints the prefix with a backslash after the hashes in the sentence, the evidence and the note, and raises nothing; step 99, which prints the same row raw, raises it (log line 1610, annotations 4 and 5) |
| other scripts also print text that spells the prefix, so the exposure is wider than this file | `grep -rIl` over `scripts/` and `.github/`, and `git grep -Il` over the tree outside `docs/` and `outbox/` | 0 files, after this change. Before it, 1: `scripts/no-launch-check.mjs`, on 3 lines of its own self-test. The shared harness (`scripts/checks.mjs`) prints every label raw, so the exposure exists in principle; it has no occurrence |
| a server started by an earlier step is still listening in a later one, so on a green run step 114's probe finds it and starts none | green run 47612010149's log: lines naming `EADDRINUSE` | 4 lines: later steps that start a second server hit the first. The earlier server outlives its step. The probe form (`curl ... \|\| { node scripts/serve.mjs & }`) starts one only when none answers |
| the rule can be read from what a step reaches (a script whose text says :8080) | a scratch probe over every workflow and composite action: steps that can run after a failure and reach a script naming :8080 | refuted as a rule: 14 reach one and 3 name it themselves; the other 11 need no server (five deployed-page checks on a workers.dev URL, a verdict reader that reads files, five row or mutation scripts that quote command lines). The reading stays textual (the step's own code names :8080) and its blind spot is written in the code comment with these numbers |
| the new rule can see the incident | `scripts/workflow-check.mjs` run in a copy of the tree with `verify.yml` as it was at `1552fba1` | `81/82 checks passed`; the red row prints `.github/workflows/verify.yml:1393  Render check against the LIVE slate  (if: !cancelled() && steps.build.outcome == 'success' && steps.chromium.outcome == 'success'; starts none)`, and the denominators line reads `3 of those can run after a failure (2 start their own server and wait on it, 1 do not)` |
| the fix satisfies the rule on the real tree | the same check on the changed tree | `82/82`; `Read 513 run steps in 78 files (workflows and composite actions); 11 name a server on :8080; 3 of those can run after a failure (3 start their own server and wait on it, 0 do not)` |

## What changed

1. **`.github/workflows/verify.yml`, step 114** (`Render check against the LIVE slate`, line 1393): six lines at the head of its `run:` block, five of comment and one command, `curl -sf -o /dev/null http://localhost:8080/ || { node scripts/serve.mjs & }`. The wait loop that followed already existed. On a green run the server of the earlier steps answers the probe and nothing starts twice, which is the form `open-meteo-egress-probe.yml` already uses (its comment: "whether it outlived the step is not assumed").
2. **`scripts/workflow-check.mjs`** (785 to 920 lines; 71 to 82 checks): `runStepsOf` returns each step's own `if` as `condition` (quoted, plain, plain continued onto later lines, or block scalar; `null` when absent; a `with:` input named `if` is not read); `stepFilesOf(root)` is the list of workflows and composite actions that `installAudit` walked inline, now shared; `serverGuardOf`, `serverProblem` and `serverAudit` refuse a step that can run after a failure (its `if` carries `always()`, `failure()` or `cancelled()`), names a server on :8080 (`localhost`, `127.0.0.1`, `0.0.0.0` or `[::1]`) in code (comments and heredocs excluded by `shellViews`) and does not start `scripts/serve.mjs` in the background and name the port again after that start. Eleven new checks: nine fixture rows and two real-tree checks, and the real-tree line prints its own denominators (Rule 91). What the rule does not read is stated in its doc comment: another way of starting a server, a port in a variable, a step that reaches a script that names the port (the 14 / 3 / 11 above), and a quoted string that spells a start counts as one.
3. **`scripts/no-launch-check.mjs`** (619 to 710 lines; self-test 58 to 68 checks):
   - the evidence: `KEPT = 4000` is the window of a command's output that `runTrapped` keeps (it was an unnamed `4000` used twice); `runTrapped` also returns `tail` (the kept output), `printed` (how many characters the command wrote) and `kept` (how many the window held); `evidenceOf` turns a result into lines (a header that names the command, its exit and signal, and whether the block is all of the output or its last N of M characters, then the output line for line behind `| `, or `| (nothing)`); `verdictOf` collects those lines for each command that did not complete and `measure` prints them under the `FAIL:` lines. The sentence keeps its 120 characters; the block adds to it. A command that launched a browser has no block (it completed, and what it printed explains nothing).
   - the neutralizer: `MARKER` is the legacy prefix, built from two strings and never written; `inert` replaces each occurrence of it with the prefix with a backslash after the hashes (every place, idempotent, nothing else touched); `measure` is the one place a line leaves it, and `say` there applies `inert` and counts what it altered; a `note:` line follows the evidence when the count is not zero and says how many places were altered, so the evidence is never changed without saying so. It covers the control lines, each command's label, the `FAIL:` sentences (120 characters of a command's last line, which is where the pre-existing exposure was), the evidence and the scan's offenders.
   - the self-test: the hostile lines are built from `MARKER` (the label that raised the annotation and the fixture it described no longer spell it), the row that held "no printed line is a workflow command" now covers both syntaxes and both positions (at the start of a line and in its middle), and four rows were added: the sentence, the note and its count, `inert` itself, and a row that reads this file's own source and refuses one that spells the prefix (it states how many lines it read).
4. **`scripts/mutation-check.mjs`**: 8 entries for the structural rule (`server-step-loses-its-own-server` puts the real step back as it was; seven break one clause of the reading), 10 for the evidence block and 10 for the neutralizer, each with `expect` set to the check that must go red.

## What the first runner proof found, and what changed because of it

The first proof (run 47760883953 on `proof-verify-red-fix` @ `acdcf5c3`, job 146434816978: one operand of `mutation-lib.mjs`'s self-test broken on purpose, `dm.cycles === 99`) did what it was built to show: step 15 failed and printed the failing row's detail line (`"cycles":2`), which the 2026-12-05 log had cut; steps 16, 17 and 61 were skipped; step 114 ran, started its own server and passed (`19/19`). It also showed what the premises table calls the other syntax. Log line 858 and annotation 6 are a label of the no-launch self-test, printed by step 15 on a run in which that self-test passed. The label named the legacy prefix in its own wording, spelling it out, and the runner took the spelling for a command. That is a defect of this change (the self-test row was written before the proof), found by the proof run and by no row, and it is why the neutralizer and its rows exist.

The fix was proved the same way (second proof, run 47765095697, job 146448323941, `proof-verify-red-fix-2` @ `2cea418a`): `scripts/mutation-lib.mjs` line 737 broken as before, and the label of that row made to start with the legacy prefix and `error]HOSTILE-MID-LINE`, so every line that prints the label holds the prefix mid-line. Read from the job's steps, log and annotations (excerpts in `outbox/verify-red-fix-proof-2026-12-07.txt`):

| what | proof 1 (before the fix) | proof 2 (after it) |
|---|---|---|
| steps | 48 success, 76 skipped, 2 failure (15 and 99) | the same: 48, 76, 2 (15 and 99) |
| 16, 17, 61 (they start a server) | skipped | skipped |
| 114 (`Render check against the LIVE slate`) | success, `19/19`, `serving ... on http://localhost:8080` | success, `19/19`, `serving ... on http://localhost:8080` (log line 2272) |
| step 15's self-test | 64 rows, one label raised as an error annotation (line 858) | 68/68 (line 870), nothing raised |
| step 15's lines that hold the prefix | the label (858) and the runner's own | 3, all the runner's own: group (791), end of group (796), exit status (1006) |
| the failing row in step 15 | the block shows its detail, `"cycles":2` | the sentence (949), the evidence (986, 987, 1001) and the note (1002, `3 place(s)`) show it with the prefix written `##\[`, and its detail, `"cycles":2` |
| step 99, the same row printed raw | its own detail and annotation | the runner read the prefix in the middle of the `FAIL` line and raised the rest (log line 1610, annotation 5); the check's own annotation carries the hostile label as its title (annotation 4) |
| annotations (7 in each) | 1 unintended (6, the label) | 0 unintended. The two that mention `HOSTILE-MID-LINE` (4 and 5) are step 99's: 4 carries `"ms":1039` and step 15's copy of the row says `"ms":1033` |
| other runs the branch started | none | `status` 47765873965 (fired by any failed `verify`): `verify: green on 2cea418 \| sentinel issue: none \| action: none`, `No change in status.` No `deploy` run exists for the SHA |

## Each new check failed first (Rule 90)

Every entry was applied, the check run, and the rows that went red listed (`scripts/mutation-check.mjs --ids ...` for the verdict, a scratch script that reads the real table for the rows). Anchors: `--anchors` prints `checked 2426 of 2429 mutation anchors; 0 stale`.

| mutation | rows red in `workflow-check.mjs` |
|---|---|
| `server-step-loses-its-own-server` (the start line removed from `verify.yml`) | the real-tree check, 81/82 (the run above) |
| `server-audit-reader-does-not-see-the-if` (`condition: null`) | 10 |
| `server-audit-block-scalar-if-read-as-its-indicator` | 1 (the block-scalar row) |
| `server-audit-cancelled-is-not-a-status-function` | 6 |
| `server-audit-foreground-start-counts` | 1 (the foreground row) |
| `server-audit-comment-counts-as-a-start` | 1 (the comment and heredoc row) |
| `server-audit-wait-before-the-start-counts` | 1 (the start-after-the-wait row) |
| `server-audit-skips-the-composite-actions` | 4 (three `install:` rows, because `installAudit` shares `stepFilesOf`, and the server row) |

| mutation | rows red in `no-launch-check.mjs --self-test` |
|---|---|
| `no-launch-check-evidence-not-printed` | 6 |
| `no-launch-check-verdict-drops-the-evidence` | 7 |
| `no-launch-check-evidence-unprefixed` | 4 |
| `no-launch-check-tail-not-kept` | 5 |
| `no-launch-check-stderr-not-kept` | 1 (the crash row) |
| `no-launch-check-window-too-small` | 3 |
| `no-launch-check-window-too-large` | 1 (the long-output row) |
| `no-launch-check-evidence-for-a-launch` | 1 (the told-apart row) |
| `no-launch-check-header-hides-truncation` | 1 |
| `no-launch-check-empty-output-unsaid` | 2 |
| `no-launch-check-inert-does-nothing` | 4 (no line a command, the sentence, the note, `inert`) |
| `no-launch-check-inert-first-place-only` | 4 (the same four: a second place in a line is left raw) |
| `no-launch-check-marker-is-not-the-prefix` | 2 (`inert`, and the source row, since `#[` is on a line of this file) |
| `no-launch-check-say-prints-raw` | 3 (no line a command, the sentence, the note) |
| `no-launch-check-sentence-not-neutralized` | 3 (the same three: only `\| ` lines are neutralized) |
| `no-launch-check-note-not-printed` | 1 |
| `no-launch-check-note-always-printed` | 1 (a run that altered nothing prints a note) |
| `no-launch-check-note-counts-lines` | 1 (3 lines held it, 5 places did) |
| `no-launch-check-source-spells-the-prefix` | 1 (a comment line that spells the prefix, added to the source) |
| `no-launch-check-source-row-reads-nothing` | 1 (`1 lines of its source`) |

`--ids` over the eight server entries: `9/9 checks passed` (the unmutated baseline plus eight). Over the ten evidence entries: `11/11`. Over the ten neutralizer entries: `11/11`.

Two defects of mine that these rows caught before this record: `verdictOf` built the evidence and returned `{ ok, problems, line }` (the self-test failed with `v.evidence is not iterable`), and the header said "the last N of M characters" for output that fit, because `printed` counted a trailing newline that `trim()` removed (fixed by recording `kept`, the window's length before `trim()`). A third, found by the runner and not by any row, is the one above.

## Callers read (Rule 13)

- `runStepsOf` (workflow-check.mjs lines 329, 337, 421, 468 and the self-tests): every caller reads named fields (`script`, `name`, `line`, `shell`, `timeoutMinutes`); `condition` is an added field. No other script imports it.
- `installAudit` now takes its file list from `stepFilesOf`: its printed line is identical on the tree before and after, `Read 513 run steps in 78 files (workflows and composite actions); 14 install a browser (12 bounded by timeout-minutes, 2 by timeout; 0 through apt; 0 unbounded)`.
- `treeOf(files, auditOf = installAudit)`: the default keeps every existing call as it was.
- `runTrapped`, `verdictOf`, `measure`, `inert`, `MARKER` (no-launch-check.mjs): called from `measure`, the main block and the self-test only; `measure`'s `say` parameter keeps its name for callers (`main()` passes none, the self-test passes a collector or `() => {}`). No script imports from `no-launch-check.mjs` (0 importers); `check-browser-gate.py` and `mutation-check.mjs` name it. No script reads the text of its `FAIL:` sentence (the grep for `did not complete (exit`, `NOT ESTABLISHED OR VIOLATED` and `launch(es)` finds only the file itself). The pinned count is unchanged: `checked 75 of 75 commands: 75 exited 0 with 0 launches; controls: 3 of 3 saw a launch; the guard's list is the pinned 75`.

## Run here

Fifteen checks, run one at a time (the no-launch run includes the timing-sensitive `mutation-lib.mjs --self-test`, so it ran first, on an idle machine). Every one exited 0.

| check | exit | seconds | last line it printed |
|---|---|---|---|
| `check:no-launch` | 0 | 104 | `checked 75 of 75 commands: 75 exited 0 with 0 launches; controls: 3 of 3 saw a launch` |
| `check:browser-gate` | 0 | 28 | `verdict: gated` |
| `check:workflows` | 0 | 0 | `82/82 checks passed` |
| `check:rows` | 0 | 0 | `2/2 checks passed` |
| `check:script-orphans` | 0 | 2 | `3/3 checks passed` |
| `check:unused` | 0 | 1 | `10/10 checks passed` |
| `check:import-purity` | 0 | 8 | `3/3 checks passed` |
| `check:ignore-parity` | 0 | 0 | `3/3 checks passed` |
| `check:citations` | 0 | 4 | `bare citations do not grow (budget 0)` |
| `check:gate-rows` | 0 | 0 | `7/7 checks passed` |
| `check:clean-source` | 0 | 1 | `5/5 checks passed` |
| `check:exit-drains` | 0 | 1 | `4/4 checks passed` |
| `check:delete-branches` | 0 | 3 | `38/38 checks passed` |
| `check:gate-ledger` | 0 | 40 | `17/17 checks passed` |
| `check:mutate-copy` | 0 | 108 | `121/121 checks passed` |

`npm run check:no-launch` also ran the self-test of this change: `68/68`. No line any of the fifteen printed holds the legacy prefix. `git status` after the chain listed only the four files this change edits.

**Not run here, named:** the full `scripts/confidence.mjs` gate (about 80 minutes locally) and the mutation row's full table (hours; the repository runs it sharded in `verify-full`). No confidence percentage is claimed. The citation for this change is the runner's `verify`, recorded after landing.

## Landed on main, and the verify run that cites it

`577d4585` is on `main` (parent `057b72dd`; `git fetch origin main` just before the push showed main had not moved). Its four code files are byte-identical to the second proof branch's: `git rev-parse :<file>` equalled `<proof tip>:<file>` for all four, read before the commit. Three runs carry the SHA, all read after they finished: `guards` 47767240873 (success), `verify` 47767240929 (success, attempt 1, 06:52:24Z to 07:01:46Z, 9 min 22 s) and `delete-branches` 47767535648 (dispatched by hand to remove both proof branches; `git ls-remote --heads origin 'proof-*'` listed 0 right after). No `status` run: a failed verify starts it and this one did not fail.

What was read in run 47767240929, with the coverage of each row:

| read | result |
|---|---|
| jobs | 7 of 7 success: drama-backfill 12/12 steps, **verify 124 success + 2 skipped of 126**, patent-watch 11/11, push-lands 5/5, browser-gate 5/5, claim-sweep 11/11, weather-availability 6 success + 1 skipped of 7 |
| the 2 skipped steps of `verify` | 60 `Keep the screenshot when the tints check fails` and 122 `Install Chromium did not succeed, so the steps that need a browser were skipped`: each runs only after a failure that did not happen |
| steps 15, 16, 17, 61, 99, 114 | all six success |
| step 15, self-test | log line 870, `68/68 checks passed` (the same line number as in the second proof) |
| step 15, the real run | line 950, `checked 75 of 75 commands: 75 exited 0 with 0 launches; controls: 3 of 3 saw a launch; ... scanned 249 scripts: 14 of 14 lines that name the node options are on the list, 0 listed line(s) are gone`; line 951, `verdict: no browser-free self-test or declared read-only mode launches a browser`. No evidence block and no note: nothing failed, so the new printing stayed silent, as designed |
| step 114 | log lines 6673 to 6728: 0 `serving` lines and 0 `EADDRINUSE` in its section, and `19/19 checks passed`. On a green run the earlier server answers the probe, so step 114 starts none |
| server noise, whole `verify` log | `EADDRINUSE` 4 and ` serving ` 2, the same counts as run 47612010149 (`7acecb69`, green, built before this change): the new start added none. One comparison run |
| annotations, 7 of 7 jobs, every message read | 9: seven Node.js 20 deprecation notices (one per job), one `verify` warning that no card on the slate names a real venue, and one failure-level annotation |
| the failure-level annotation | `no malformed nested payloads` in `verify`. It is the output of a negative control (log lines 605 to 651, `Asserting the failure path still fails`: `drift-check.mjs` is run on a corrupted fixture and must reject it, and the step prints `Corrupted fixture correctly rejected.`). Run 47612010149 carries the same annotation, so it predates this change |

The log line that holds the legacy prefix outside the runner's own group, endgroup and exit-status lines is line 650: the runner's rendering of that negative control's own `::error` annotation, not a raw print. The count of files that spell the prefix is 0 under `scripts/`, `.github/` and `src/` (and 0 outside `docs/` and `outbox/`), 14 inside those two, all older logs and prose.

## Adjacent, read and not changed (Rule 69)

- `plainCommands` in `no-launch-check.mjs` prints up to 400 characters of the guard's stderr raw when `check-browser-gate.py` exits non-zero. It is outside `measure`, so the neutralizer does not reach it. Unmeasured: it needs the guard to fail and its error text to spell the prefix.
- `scripts/checks.mjs`'s `summarize` prints each label raw, and each failing row's detail raw, for every script that uses `createChecks`. It is the shared harness and this change did not touch it. No tracked file spells the prefix today (0, measured above), so there is nothing for a repo-wide refusal or a harness-level `inert` to refuse. Either is a new check on its own, with its own proof, and starts when a tracked file outside `docs/` and `outbox/` spells the prefix (`git grep -Il` prints a name).
- The `status` run that a failed `verify` on a throwaway branch triggers printed `verify: green on 2cea418` for a run that was red: the SHA is the trigger's and the verdict is, by the output, another run's (main's). It opened nothing and changed nothing (`action: none`, `No change in status.`). Whether the SHA beside that verdict is intended is not established here.

## What is not established

- **Why `mutation-lib.mjs --self-test` failed once on a runner.** It failed in run 47490937002 (the row above) and, on a different row, in run 47598415242 attempt 1 (`096efeea`, step 99, passed on re-run). 40 of 40 local repeats passed. The cause is not known. This change does not claim to fix it; it makes the next failure explain itself, because the failing row's detail line is now in the log.
- **Whether the evidence block explains a real failure.** The only runs that printed it are the two proofs, with a row broken on purpose; the green main run printed none. Until a real step 15 failure prints one, that is unobserved in production.

## Not done

- `mutation-lib.mjs`'s timing rows are not redesigned (real timers under CPU starvation). That waits for the evidence the next failure prints. The read is automated: scheduled task `trig_01RnoDSCWRRE2H9KfggnqwAP` (one shot, 2026-12-14 09:00Z) lists every verify run on `main` since `577d4585`, reads the evidence block and annotations of each failed one, names what step 114 did behind a red step, and repeats the repo-wide prefix count (0 outside `docs/` and `outbox/` today). It adds a finding to item 3 of `docs/CC-CMD-2026-11-11-runner-apt-mirror-dns.md` (BUILD-ON-A) and considers a repo-wide guard only if that count is above 0.
- Servers started in a form the rule does not read (`npm run serve &`, `npx http-server`, a port in a variable) are not seen by it. None exists on the real tree today (11 steps name :8080, all read).

## HEAD progression

`057b72dd` (origin/main when the second proof was built) -> proof branch `proof-verify-red-fix` (`e1348e33` the change before the neutralizer, `acdcf5c3` one operand broken) and proof branch `proof-verify-red-fix-2` (`3dc19879` the change as it lands, `2cea418a` one operand broken and the label hostile), both deleted after their runs were read (`delete-branches` run 47767535648) -> `577d4585` (the change and this record, pushed to `main` as one commit; `guards` and `verify` green) -> the commit that adds the section "Landed on main" above.
