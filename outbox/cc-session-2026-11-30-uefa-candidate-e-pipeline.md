# Session 2026-11-30: Candidate E's data step and self-completing pipeline

Owner order: "Candidate E approved" (2026-11-30), after the re-verification of 2026-11-30 found that the pre-registered forward test could not reach a verdict as wired
(`docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md`, "Found 2026-11-30"). This session builds what that section named as the unblock: a data step and a pipeline, so that the daily
gate can leave INERT, collect the forward bundle when every forward league-phase match is completed, score once, commit, and recompute independently. BUILD-ON-A: this extends that CC-CMD, it is not a new one.

## What did NOT change (checked, not assumed)

| file | pinned by | after this session |
|---|---|---|
| `outbox/forecast-candidate-e-uefa-2026-11-29.mjs` (the RULE) | RULE block sha256 `229772fb325a347a65f9688b376d63338de9196f7cd2fe52147bde7d06a92624`, RULE_COMMIT `753cb846` | `--print-rule-hash` prints the same; `uefa-candidate-e-run.mjs --mode integrity` PASS (E4(a) twice, E4(b)) |
| `scripts/uefa-candidate-e-score.mjs` (the pinned scorer) | scoring sha256 `382b722141d962ddc1cc60cb612154ef1e1677037c73493544f475044215c215` (E4(b)) | not in the diff |
| `scripts/uefa-candidate-e-independent.mjs`, `scripts/uefa-candidate-e-run.mjs`, `scripts/check-uefa-candidate-e.mjs`, `scripts/mutate-uefa-candidate-e.mjs` | none | not in the diff; the check still says 35 of 35, its harness 10 of 10 |

## What was built

- `scripts/uefa-candidate-e-data.mjs`: the collector. Modes `census`, `history`, `season`, `progress`, `frozen-check`. ESPN's public scoreboard, one day per read, an allow-list of fields, a club is its ESPN team id, every day is read (a day that does not answer stops the run and writes nothing). `progress` is OUTCOME-BLIND: its extractor never touches a score, winner, record or form, and the check hands it a payload that throws if one is read.
- `scripts/uefa-candidate-e-pipeline.mjs`: the file-level steps with no network: `state` (the one history bundle, checked against the sha256 its own commit recorded and against its own checks; the stop and repair records; whether the result is committed; the decision the rule's own `gateDecision` would give if the forward bundle were complete), `combine`, `recompute` (the independent implementation against the committed result), `synthesize` (rehearsal only), `stop-record`.
- `.github/workflows/uefa-candidate-e-pipeline.yml`: ONE reusable workflow with five jobs (gate, score, commit, recompute, record). `uefa-candidate-e-gate.yml` (schedule twice a day, and a manual dispatch that inspects and never scores, as rule section 6 says) and `uefa-candidate-e-rehearsal.yml` (dispatch only, synthetic forward scores, every push `--dry-run`) both call it, so a rehearsal exercises the wiring that runs for real. `uefa-candidate-e-data.yml` is the dispatch that collects the history and runs the probes.
- `scripts/check-uefa-candidate-e-pipeline.mjs` (125 checks, 0.6 s, no network, ESPN faked from a synthetic universe of five seasons in the real shape) and `scripts/mutate-uefa-candidate-e-pipeline.mjs` (140 mutants over the collector, the pipeline script and the four workflows; 140 of 140 caught; `mutate-copy-check.mjs --only uefa-candidate-e-pipeline`: 9 of 9).

## Decisions taken (each with its reason; none is in the rule, none changes it)

1. **Season windows** (the rule gives no boundary): season S is requested days from S-06-15 to (S+1)-06-14. The 2023 Champions League final was on June 10, 2023 (it belongs to 2022-23) and the 2023-24 first qualifying round on June 27 (it opens 2023-24). Main slugs are read from S-08-01, qualifying slugs from S-06-15 to S-09-10. `census --full` reads every slug over the whole season so the windows are CHECKED, not assumed.
2. **The history includes 2022-23** because the rule's own `seasons` list does: the carry-over is applied before 2023-24, and a first season with no rows would silently change every rating. History is 4875 reads (1218 a season; the leap day of 2024 adds three).
3. **The gate collects nothing with scores until all 144 forward league-phase matches are completed.** The look before that is `progress`: stage one reads only the forward days up to today and counts completed events per competition; only when they are 54 / 54 / 36 does stage two read the season's main days and make the E4(c)(d)(e) counts, still without a score. Nothing it prints or writes can hold one (a forbidden-key scan on every return).
4. **A manual dispatch never scores**: the forward collection with scores, the score, commit, recompute and record jobs are conditioned on the schedule event (or on a rehearsal). Two daily slots, because the first scheduled slot of 2026-11-30 (06:23Z) produced no run.
5. **Stops and repairs**: a `STOPPED AT E4` writes `outbox/forecast-candidate-e-uefa-stop-<stamp>.txt` (check names and counts only) and does NOT keep the forward bundle; the gate counts the stop records and the repair records (`outbox/forecast-candidate-e-uefa-repair-<stamp>.txt`, committed by a person) and passes both to the rule's `gateDecision`. The third stop is NO VERDICT, the rule's own `repairsMax`.
6. **Credential hygiene**: the jobs that run repository scripts hold `contents: read`; the two that hold `contents: write` (commit, record) run no repository script. The recomputation reads the COMMITTED files on a real run (and `cmp`s them with the scored artifacts).
7. **A catch-up for the recomputation record**: if an earlier run committed the verdict and its recomputation or record failed, the gate says DONE and nothing would ever write the record. A scheduled run recomputes from the committed files alone in that case.
8. **A horizon (2027-02-01)** for the test season: the league phase ends 2027-01-29; the knockout play-offs come after the rule's deadline, so nothing later is read.
9. **A rehearsal says it is one**: the score job writes `REHEARSAL, NOT A RESULT: the forward scores of this run are SYNTHETIC` to the step summary BEFORE the scorer's log, so the verdict that follows cannot be read as Candidate E's (a check and a mutant hold it).
10. **The stop path is rehearsed (2026-12-03, owner: "rehearse the stop path")**: the rehearsal caller has a `scenario` choice, `normal` or `stop`. `stop` changes ONE FROZEN score (the first league-phase main-competition match dated on or before the freeze, home score +1, in a rehearsal bundle only) AFTER the synthetic scores are given. The gate's own integrity does not compare the frozen part, so it still says RUN; the scorer's E4(f) then finds one mismatch and STOPS: the only way a gate that says RUN can be followed by STOPPED AT E4. The run then exercises the stop record, its commit (a dry run) and the skipped recompute and record. Two guards make a green rehearsal mean what it names: a rehearsal that does not reach RUN FAILS the run (it would rehearse nothing; this also closes a way the first rehearsal could have gone green with all five jobs skipped), and the commit job fails a rehearsal whose score job did not end the way its scenario says. `tamperFrozen` refuses any bundle that does not say `rehearsal: true`, and the gate caller never mentions a scenario.

## Defects found while building (all fixed before the first push)

- Two step names held `: ` (`- name: State (the files the gate reads: ...)`). GitHub rejects the whole file ("mapping values are not allowed here"); the text-reading checks passed it. Found by parsing the four workflows with PyYAML; a lint for that one mistake is now in the check (and a mutant for it).
- The history read count was written as 4872 in the first draft; it is 4875 (the leap day), found by the check.
- A fixture for the window check moved a league-phase match, so other checks, not the window one, caught it: the window checks now use a qualifying row, which is never league phase, so only the window can fail. The first harness run left 5 of 108 mutants uncaught; each pointed at a check that could not fail alone, and each was fixed or, for the one line that is implied by another (`144 / 144 / 108` by `36 clubs on N`), its mutant was removed and the reason written in the harness.

- **A process defect, found by the first five dispatches (every one stopped at its first step, before any ESPN read).** After adding one comment line to `uefa-candidate-e-data.yml` (a concurrency group per mode and season) I pushed without rerunning the mutation harness. One mutant's anchor named the lines between that workflow's `permissions` and `concurrency` blocks, so the harness printed `121 of 122 mutations caught, 1 harness errors`, and the data workflow's first step treats that as fatal, on purpose. The harness had been last run before the workflow edit, not after it. **Rule for the rest of this work: rerun the check AND the harness after any edit to a file either reads, before the push.**
- **A second slip in the same minute:** the commit that fixed it was blocked by the pre-commit guard (staged `scripts/` source with no `outbox/` entry: `check:history` is settled at commit time), my command line filtered the hook's output, the push loop's landing check passed VACUOUSLY (HEAD was already an ancestor of `origin/main`, because nothing had been committed), and I re-dispatched five runs on the unfixed tree. They were cancelled within two minutes; no ESPN read had started. A landing check proves nothing unless a check that HEAD advanced comes first, and a hook's output is never filtered.

## Verified on the runner (read 2026-12-02; the numbers and run ids are in the CC-CMD section "Candidate E: built, verified, and what is still to verify")

- **E4(f) on real data PASSED** (frozen-check run `46474340122`, `5dff8182`): the 252 collected 2026-27 matches equal the frozen bundle on ids, scores and start_time; this was the premise most likely to sink the rule, because a mismatch cannot be repaired by tooling.
- **The windows hold**: 0 events outside any standard window, all six slugs, 2022-23 and 2025-26 (2190 reads each).
- **The history is committed** (`07eb3637`) after its own checks passed (n = 396, and ESPN equal to the archive's 2025-26 rows, 531 = 531).
- **ESPN's forward schedule is the rule's**: 54 / 54 / 36 = 144 matches, first 2026-12-08, last 2027-01-28.
- **The rehearsal ran all five jobs on a runner** (`46491006801`): E4 (a) to (f) PASS against the real frozen bundle and its pinned sha256, the pinned scorer ran, the independent implementation agreed, every push was a dry run, and nothing leaked to main.
- **Two scheduled runs** (`46495027439`, `46609828672`) ran the scheduled path to `GATE: WAIT`.

**Still not verified** (Rule 74, details and unblock criteria in the CC-CMD section): the real forward path (after 2027-01-28), the stopped path and the recompute catch-up (never run on a runner; a rehearsal scenario that tampers one frozen score would exercise them, proposed not built), and the schedule's reliability (two of three slots fired, 38 minutes and 2 hours 22 minutes late). **A hazard that is not this work's**: `verify` on main is red from `043673ad` (history-check; another session's commit) until `docs/history-boundary.txt` is moved.

Six follow-ups are armed (`send_later`): 2026-12-05, 2026-12-09, 2027-01-29, 2027-02-03, 2027-02-10, 2027-02-15; their ids are in the CC-CMD.

## NOT verified here, and how each is verified (Rule 74): everything that needs ESPN

The sandbox cannot reach ESPN; every number below comes from a runner.
- **E4(f) on real data** (the frozen part of 2026-27 from ESPN equals the frozen bundle on ids, scores and start_time): `uefa-candidate-e-data.yml` mode `frozen-check`.
- **The windows**: mode `census` with `season` 2022-23 and 2025-26 and `full` true (events outside each slug's standard window: expected 0).
- **The history**: mode `history` (refuses to write unless the development season is n = 396 and equals the archive's 2025-26 rows).
- **What is still scheduled**: mode `progress` with `lookahead` true.
- **The whole pipeline, jobs and wiring**: `uefa-candidate-e-rehearsal.yml` dispatch, after the history is committed.
- **The real forward path** (collect, E4 against the real frozen bundle's sha256 with real forward scores, score, commit, recompute): cannot run before the last league-phase matchday (UEFA calendar, to be read from `progress` with lookahead). Blocked until then; the rehearsal is its proxy and says so.

Verdict of the build as of 2026-12-02: built, unit-tested and mutation-tested, and rehearsed end to end on a runner with the real history and the real frozen bundle. The REAL forward verdict has not been produced and cannot be before 2027-01-28; nothing in this file claims it.
