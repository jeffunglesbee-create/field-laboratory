# Session doc: the label-coverage check, the laboratory's part (2026-12-17)

**Order, verbatim (2026-12-17).** "Yes", the reply to: "Want me to build the label-coverage check in field-laboratory, then copy it into field-relay-nba and add it as a step in that repo's `guards.yml` and `deploy.yml`?" The proposal is the paragraph "Proposed, not built, and the owner's word comes first (Rule 74)" in the section "Read 2026-12-17 (production, after the fix)" of field-relay-nba `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` (relay `5bdc2f8`). BUILD-ON-A: the check is that CC-CMD's work and nothing new was filed; its holds are untouched (D4, the owner's and counsel's, Rule 45; no widening of `classifySport`'s names). LAB-FIRST-A: built here. The relay carries a byte-identical copy and its own records; they are written with the relay commit, not here.

HEAD progression: laboratory `cf0645cc` (origin/main, the bot's status refresh) to this commit. field-relay-nba was read at `fff339f`; `src/index.js` and `scripts/drama-backfill.mjs` are identical at origin/main `a536142` (`git diff --quiet` exits 0).

The run records are in `outbox/label-coverage-check-runs-2026-12-17.txt` (sections A1 to A14, then the source of each scratch probe). A section number below names the record that holds the number.

## Part 1: what landed

| file | what |
|---|---|
| `scripts/check-backfill-soccer-labels.mjs` | the check: 382 lines, 31162 bytes, sha256 `c1f80711c118e4a77e068652f85f36f400f403ab6ddbc43b2b25546eead290b6`. `--self-test` runs 35 cases (S01 to S35), tally `self-test: 35/35` |
| `scripts/mutate-backfill-soccer-labels.mjs` | its harness: 542 lines, 53981 bytes, sha256 `ed4aebb66b74c8ec86eb0e60816782654342e5bd0f7cfe31113249be7fe2ba9b`. 88 mutants, no arguments, about 16 seconds |
| `package.json` | `check:backfill-soccer-labels` (the check's self-test, then the harness) |
| `.github/workflows/verify.yml` | two steps in the `drama-backfill` job, which already checks out relay main at `.relay-src`: the self-test and the harness, then the check on `.relay-src` |
| `outbox/label-coverage-check-runs-2026-12-17.txt`, this file | the records |

## Part 2: what the check says

It fails when a soccer label the relay can write is one `classifySport` in the relay's `scripts/drama-backfill.mjs` does not call `soccer`. That label would go down the `other` branch and be stored NotScored (`drama_peak` 0, `drama_arc` `'null'`), write-once, before any ESPN request. That is how the 628 finals of 2026-08-07 to 2026-12-09 for five competitions were stored, before five exact names were added to the classifier; those rows stay as stored (resetting them is D4, held for the owner and counsel, Rule 45; the relay's CC-CMD says "The 628 stay as they are"). Today 19 of 19 labels of the cron table and 19 of 19 values of `SOCCER_LEAGUE_LABELS` are called soccer (A5), so the gap is latent.

- It reads three places of a relay checkout (`--relay DIR`, default `.`): the cron table `LEAGUES` (the two-space `const LEAGUES = [` to `  ];`; a ten-space table of the same name in the context probe is not it), `SOCCER_LEAGUE_LABELS`, and `classifySport` up to the banner that follows it. Each start anchor must occur exactly once.
- Each table is read twice, evaluated and by a text scan, and the two must agree label for label or the run is VOID. The classifier is evaluated, not pattern-matched, and two controls (the empty name, NBA) must not be `soccer`. The second reading decides only VOID; the verdict is computed from the evaluated labels (A13).
- Exit 0 PASS, 1 a label is not called soccer (each is named with the tables that hold it, and the repair: add the exact name, one each as the existing ones are, never a substring such as `cup`), 2 VOID (the check cannot say; an anchor moved, a source did not read, a control failed).
- It prints `checked N of M soccer labels` and a `not covered:` line (Rule 91).

## Part 3: premises, each with the one command that could refute it (Rule 100)

Run before the check was written and again on 2026-12-17 against `fff339f` (A1 to A3). The negative copy of the probe printed `false` for the one premise it was made to break, so the probe can say false (A2).

| premise | result |
|---|---|
| the cron table's anchor occurs once; the same text without the newline and indent occurs twice | 1 and 2: the second is the ten-space decoy at line 18693 (five rows: MLB, NBA, NHL, MLS, FIFA World Cup); the cron table is at line 8905 |
| the cron table evaluates, and a text scan that drops comment lines finds the same labels | 26 rows, 19 soccer, 19 distinct; the scan finds the same 19 |
| `SOCCER_LEAGUE_LABELS` occurs once, evaluates, and the line scan finds the same values | 19 entries, 19 found |
| the two tables hold the same labels | true |
| `classifySport` and the banner each occur once, in that order, and the slice evaluates with no parameters | 1 and 1, true, a function |
| every label is called soccer today; the controls are not | 19 of 19; `''`, `NBA`, `null` all `other` |
| `src/index.js` holds NUL bytes (so `grep` needs `-a`; the check reads the file as text and is unaffected) | 2 |

## Part 4: proof (Rule 90)

1. **The check.** Self-test 35 of 35 (A4). The live reading of `fff339f`: PASS, `checked 19 of 19 soccer labels: 19 called soccer by classifySport, 0 not (LEAGUES 19, SOCCER_LEAGUE_LABELS 19, in both 19)` (A5).
2. **The two mutations the owner approved, by direct command on copies of the real relay sources** (A6). Control PASS 19 of 19. A soccer row labelled Copa del Rey added to the cron table: exit 1, `UNCLASSIFIED  "Copa del Rey"  (LEAGUES)`, `checked 20 of 20 soccer labels: 19 called soccer by classifySport, 1 not`. The classifier without `'serie a'`: exit 1, `UNCLASSIFIED  "Serie A"  (LEAGUES, SOCCER_LEAGUE_LABELS)`, `checked 19 of 19 ... 18 called soccer ... 1 not`.
3. **The harness** (A7): `75 of 75 mutations caught` and `13 of 13 declared-green mutants stayed green`, `88 of 88 mutants applied (anchors unique, text changed)`, `35 of 35 self-test cases are the declared red set of at least one guard mutant`. Each mutant declares its result before it runs: the exit code, the verdict word, the exact labels named, and for a VOID the reason the check gives (a VOID for any other reason is not that mutation).
   - 34 input mutants on frozen copies of the three places: every exact name and every substring clause of the classifier removed in turn (each names exactly the labels that clause alone served: `league` alone serves eight, `liga` two), a classifier that never says soccer, one that always does, a label in either table that the classifier lacks, nine VOID cases (an anchor twice or nowhere, a quoted form only one reading sees, a row inside a block comment), and nine declared-green cases (a clause no label needs, a row of another sport, a commented-out row, trailing comments).
   - 54 guard mutants: a copy of the check is weakened one clause at a time and its own `--self-test` must turn exactly the declared cases red. 50 are declared red; 4 are declared green and say why (three change only whether a run is VOID, one is equivalent).
4. **The harness itself made to fail** (A8). Seventeen scenarios on scratch copies, each declared first: a wrong declared red set (two ways), a wrong declared exit, a declared-green mutant that turns red (guard and input), a wrong or missing VOID reason, an anchor that occurs more than once, that changes nothing, or that names an unknown case, a check copy that is red, prints no tally, or lists a case its run never executes, a frozen text that fails the check, and a usage error. 17 of 17 as declared (10 exit 1, 6 exit 3, 1 exit 0). Two scenarios were wrong the first time and the harness was right: one anchor occurred twice (the scaffold's own assertion stopped it), and H08's declared result was wrong, because the harness aborts earlier (a declared set names a case its text reading lacks) than the control I had declared; H08 now tests the case the text lists and the run never executes, and H16 the one the harness aborts on.
5. **The laboratory's own check of mutate scripts** (A9): `node scripts/mutate-copy-check.mjs --only backfill-soccer-labels`, 9 of 9, all seven clauses, no entry in `EXEMPT`: the harness is self-contained (the check beside it and nothing else), so it needs no `.relay-src`.
6. **Mechanical sweeps of the check** (A10 to A12), one operator edit at a time through the check's own self-test. First pass on the 33-case check: logic 191 candidates, 9 survived; regex tokens 43, 12 survived; the `PIECES` table 31, 8 survived. Each real survivor became a case: `argv.some` to `every` in usage detection (S29 extended), the report's title line (S27), the labels piece's name (S13), the whitespace of the row scan (S34, new, four tokens), the last entry with no trailing comma (S35, new). Second pass on the 35-case check: logic 7 survive (152 killed, 32 invalid), regex tokens 7 (34 killed, 2 invalid), pieces 6 (23 killed, 2 invalid). The 7 logic survivors are four doc comments and three lines of the test runner itself (the per-case `PASS`/`FAIL` print, `if (!ok) failed += 1`, `process.exit(failed ? 1 : 0)`): the harness's controls read the unmutated copy's tally and exit code, so a run whose runner broke is stopped there, but no harness mutant breaks those lines, and its `not covered:` line says so. The 13 regex and pieces survivors were each measured, not reasoned (A13): on the real relay sources the mutated check prints exactly what the original prints, and on a crafted shape the two verdicts differ only in VOID against PASS (six turn a VOID into a PASS, four turn a PASS into a VOID), never in which label is called soccer. The six `PIECES` survivors shorten an anchor by one character or keep the end marker's text in the evaluated piece, and differ only on source text that holds the shortened anchor and not the whole one; that sentence is reasoning, and the measurement is only the identical output on the real sources.

## Part 5: decisions and findings

- **The harness's input mutants run on frozen copies, not on the relay's live text.** The first harness took `--relay` and mutated the live rows: 80 of 80 on its first run. Reading it as the step that runs before a Worker deploy showed the flaw: any legitimate edit of the relay's tables (a label added; the Copa del Rey gap fixed) would abort or miss in the harness and block the change the guard exists to allow. Now `IDX` and `BF` in the harness are verbatim copies of the three places from `fff339f`, proved character for character equal to the relay's text, and what the check says about the live text is its own run in the same step (PASS, or VOID when an anchor stops matching). The copies are refreshed when the shape of the relay's text changes, never when it gains a label.
- **A VOID mutant must declare its reason.** The first harness asserted only exit 2 and the word VOID for nine mutants, so a VOID for another reason would have counted as caught. Each now declares the check's message; a VOID declared without one aborts, and a wrong one is a miss (A8, H11 and H12).
- **A harness parsing defect, not a declaration error.** The harness's first run aborted (`G29 declares S05, which is not a case`) because its case-id pattern required a single-quoted description and S05's is double-quoted. The pattern is loosened, and the harness now compares the ids it reads from the check's text with the ids the unmutated run printed (A8, H08 and H16).
- **The CC-CMD's premise about where the step sits was wrong for `guards.yml`.** The proposal says the check goes beside `check-seeded-labels-classify.mjs` in both workflows. Measured by `grep`: that sibling and `check-leagues-label-contract.mjs` are steps of `deploy.yml` only; `guards.yml` carries neither. In `guards.yml` the step sits after the keyEvents coverage probe, the sibling that reads the real backfill. The correction is recorded in the relay's CC-CMD with the relay commit.
- **The no-launch pin did not move.** `python3 scripts/check-browser-gate.py --plain-commands` lists 81 commands before the two `verify.yml` steps and 81 after (added none, removed none), because the `drama-backfill` job is not one of the browser guard's target jobs (A14). `node scripts/no-launch-check.mjs --pin-only` reads 81 against the pinned 81.

## Part 6: not covered, and not yet observed

- The check's own `not covered:` line: a label another writer stores that neither table lists (the client's own sport strings, any label D1 holds); a soccer competition added to neither table; a name outside both tables, which no clause of the classifier was asked about. A name the classifier does not know is the one thing the check cannot see until a table holds it.
- The harness's `not covered:` line: the process exit when the check is imported rather than run; the wording of the explanatory lines; the test runner's own tally and exit lines; what a copy in another repository does with its own tree; the relay's live text.
- **Observed 2026-12-17 (Part 8): the two `verify.yml` steps on a runner.** The method, as declared before the push: `gh api -X GET repos/jeffunglesbee-create/field-laboratory/actions/runs -f head_sha=<this commit>` for the run id, then its jobs: `drama-backfill` has `The label-coverage check can be made to fail (88 mutants, about 20 seconds)` and `Every soccer label the relay writes is one its backfill calls soccer (relay main)` both `success`. The second reads relay main unpinned, so it is also a second alarm: a relay edit that opens the gap turns the laboratory's next push red as well as the relay's own steps. The result is Part 8.

## Part 7: open

Nothing in this repository. The relay's part is built and pushed: the byte-identical copy and a step in `guards.yml` and one in `deploy.yml` are field-relay-nba `02ec3da`, its records `166511e`; what it has and has not observed is in that repository's `outbox/cc-session-2026-12-17-label-coverage-check.md`.

## Part 8: CI read (2026-12-17, REST, after the push)

Read with `gh api -X GET` (the runs, their jobs, and the job log). The log lines are quoted verbatim in `outbox/label-coverage-check-ci-read-2026-12-17.txt` (15 of 571 lines of the job log; the file says which).

| what | result |
|---|---|
| `verify` run `50144648728`, head `83cc7aa5`, started 19:59:45Z, updated 20:14:04Z | completed, **success**; all eight jobs success (`verify`, `claim-sweep`, `push-lands`, `browser-gate`, `drama-backfill`, `patent-watch`, `client-soccer-reader`, `weather-availability`) |
| `guards` run `50144648770`, head `83cc7aa5` | completed, **success** |
| job `drama-backfill` (`154625946336`), step 8, `The label-coverage check can be made to fail (88 mutants, about 20 seconds)` | success, 20:03:48Z to 20:04:02Z (14 seconds): `self-test: 35/35`, `positive control: the unmutated copy passes`, `75 of 75 mutations caught`, `13 of 13 declared-green mutants (...) stayed green`, `coverage: 88 of 88 mutants applied` |
| the same job, step 9, `Every soccer label the relay writes is one its backfill calls soccer (relay main)` | success, in the same second: against relay main `51356a881d5c61a667f41914342057f2e7363e94`, `checked 19 of 19 soccer labels: 19 called soccer by classifySport, 0 not (LEAGUES 19, SOCCER_LEAGUE_LABELS 19, in both 19)` and `verdict: PASS: all 19 soccer labels are called soccer` |

What this shows: both steps run on a GitHub runner, the harness applies all 88 mutants there and catches 75 of 75, and the check reads relay main as it stood before the relay's own push (`51356a8`, which does not yet hold `02ec3da`) and says PASS. What it does not show: the relay's own two steps, which are that repository's record; a later laboratory run against a relay main that holds a gap (the check has only been made to fail on copies, by the harness and by the two direct mutations of Part 4).

Correction made with this part: Part 2 said the 628 finals were what "five exact names fixed". The names were added after those rows were stored and the rows were not rewritten. The commit message of `83cc7aa5` carries the same loose wording and stays as pushed.
