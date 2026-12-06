# Session Record: the mutation-lib self-test row that failed once on a runner now prints its evidence

- Date: 2026-12-06
- Repo: `field-laboratory`
- Scope: `scripts/mutation-lib.mjs` (one line: the third argument of one `check`), this entry.
- Authority: the standing instruction to investigate a failure and not explain it (Rule 77), and the summary's open item "intermittent `mutation-lib.mjs --self-test` failure remains uninvestigated".

## What was observed (all on commit `096efeea`, 2026-12-06)

| fact | source | value |
|---|---|---|
| attempt 1 failed in the `verify` job | run `47598415242`, step "The sharded mutation run's parts refuse what they must" | `80/81 checks passed`; the failing row is `the build recovers to clean after a failed compile`, detail `→ undefined` |
| the same SHA, the failed job re-run | `rerun-failed-jobs`, attempt 2 of the same run | the `verify` job `completed/success`, 02:41:36Z to 02:52:04Z |
| the same self-test run three times in a container | `node scripts/mutation-lib.mjs --self-test`, three consecutive runs | 81/81 each, exit 0, 27 s each |
| a source-free reason for the row | the row's code, `scripts/mutation-lib.mjs` ~line 709 | it drives a fake compiler on a throwaway file (`settleMs: 120`, `cycleTimeoutMs: 8000`); it reads nothing under `src/` |

So the failure is intermittent on one SHA, and it does not depend on the F# change that commit carried. That is a measurement of one failure and one pass on the runner and three passes elsewhere; it does not name a cause.

## What changed, and why that is the first step and not the fix

The row was the only one of its group with no third argument, which is why a failure printed `→ undefined` and named nothing. It now prints `JSON.stringify({ back, cleanDigest })`: the restore compile's whole result (`ok`, `digest`, `errors`) and the clean digest, so the next failure says whether the restore compile reported `ok: false`, a digest that differs, or a timeout. The self-test still passes (`81/81`, run after the edit). The cause stays OPEN: a race between the watcher's late output after the refused compile and the restore compile's settle window is a hypothesis, untested, and is not recorded as a finding.

## Not done

- No fix for the intermittent failure. The next failure, with its evidence printed, is what decides it.
- `weather-availability`, the last job of attempt 2, was still queued when this was written; it is not read here.
