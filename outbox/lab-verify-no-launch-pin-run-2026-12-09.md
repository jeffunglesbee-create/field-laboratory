# Lab `verify` on fd7f5fd9, read to its last step: success

The note `outbox/lab-verify-no-launch-pin-2026-12-09.md` says what the pin fix is and what it did not establish (the 76 steps that three red runs skipped). This note is the read of the run that settles that; the earlier note stays as written.

Run `48253425010`, the push of `fd7f5fd9` ("verify's no-launch pin moves with the command the chart-stroke workflow added (75 to 76)"): created 2026-12-09T07:36:28Z, completed 07:49:00Z, **conclusion success**. Read with `gh api repos/jeffunglesbee-create/field-laboratory/actions/runs/48253425010/jobs`, every job's every step counted by conclusion, at 07:50Z.

| job | steps | result |
|---|---|---|
| `verify` (job 148129170871, 07:36:32Z to 07:48:48Z) | 126 | 124 success, 2 skipped, 0 failed |
| `push-lands` | 5 | 5 success |
| `claim-sweep` | 11 | 11 success |
| `browser-gate` | 5 | 5 success |
| `patent-watch` | 11 | 11 success |
| `drama-backfill` | 12 | 12 success |
| `weather-availability` (job 148135040558) | 7 | 6 success, 1 skipped |

The `guards` run of the same push, `48253425297`, is success.

## The three skipped steps

Each is skipped by its own condition, read from `.github/workflows/verify.yml` at `fd7f5fd9`:

| step | condition | line |
|---|---|---|
| `verify` 60, "Keep the screenshot when the tints check fails" | `if: failure()` | `verify.yml:765` |
| `verify` 122, "Install Chromium did not succeed, so the steps that need a browser were skipped" | `if: always() && steps.chromium.outcome != 'success'` | `verify.yml:1502` |
| `weather-availability` 4, "No record to append" | `if: steps.record.outcome != 'success'` | `verify.yml:1535` |

A skipped step with one of those conditions is the success path: nothing failed, Chromium installed, and the record step did not fail (the job's other six steps all read success). None of the three is a step that was prevented from running by an earlier red step, which was the state of the three red runs (76 of 126 skipped by a failing step 15).

## What this settles

- Step 15 (`npm run check:no-launch`) passes on a runner with the pin at 76, and the 76 steps after it ran for the first time since `79d3e0d4` (the last green run, 04:22Z) against everything that landed in between: the chart-stroke workflow and harness, the NBA probe prose, the served-page-names workflow, the outbox commits. All of them pass; the run found nothing else red behind the pin.
- `main` of the laboratory is green again at `fd7f5fd9`. It was red on `76f4fd01`, `260dc97d` and `fcd8a4bb` (runs `48237202449`, `48248609796`, `48251377111`).

## What it does not settle

- That the next command added to a workflow will move the pin. Nothing in the commit path compares the guard's list to the pin; only this CI step does, about two minutes after a push. The commit-time comparison is the next task in this session (a pin-only mode of `scripts/no-launch-check.mjs` called from `.githooks/pre-commit` when a workflow or the guard is staged), to be built with its own mutation and its own commit.
- That the read is of the whole of verify's evidence: the run's step logs were not read line by line; the conclusions of all 177 steps (126 in `verify`, 51 in the other six jobs) were.
