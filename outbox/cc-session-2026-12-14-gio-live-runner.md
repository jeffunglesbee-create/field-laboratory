# CC-Session 2026-12-14: the `field.gio.v1` live run goes to a runner

Owner order, this session: "Re-run on runner, always push to main". CC-CMD this builds on: `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` (BUILD-ON-A: no new CC-CMD; its Status is updated).

## Before
- `main` at `a650135c`. `guards` on `main` was red on "no script became unreachable without being declared" since `3390681d` (runs 49359084228, 49362446067); `a650135c` declared `gio-lib.mjs` unreachable and said to delete the line in the commit that wires it.
- The earlier session doc (`cc-session-2026-12-14-gio-v1.md`) records a `--live` run. This container cannot read the deployed relay (the agent proxy answers 403 for `*.workers.dev`), so that run was not re-read here and is not relied on.

## Changed
1. `.github/workflows/gio-live-probe.yml`: `workflow_dispatch` only (inputs `date`, `event`; defaults `2026-12-13`, `401910098`). Runs both self-tests, `gio-lib.mjs --live`, then the checker; commits `outbox/gio-live-<date>-<event>-<UTC>.json` (the object) and `.txt` (self-tests, stderr, verdict) to the branch it was dispatched on.
2. `scripts/check-gio-live.mjs`: five checks on the object (schema, `provenance.sources.slate` is `ok`, the context and summary states are in their enumerations, `espnEventId` is the one asked for, both competitors named). `--self-test` accepts one good object and must reject five broken ones by name.
3. `docs/unreachable-scripts.txt`: the `gio-lib.mjs` declaration removed (10 lines), as its own text said to.

## Verified in this container (2026-12-14)
- `node scripts/check-gio-live.mjs --self-test`: `PASS (1 good object accepted, 5 of 5 broken objects rejected by name)`. `node scripts/gio-lib.mjs --self-test`: `PASS (2 scenarios)`.
- `check:script-orphans`: 3 of 3 with the workflow present. Mutation: workflow moved away, declaration gone, the check goes red naming `check-gio-live.mjs, gio-lib.mjs` (exit 1); workflow restored.
- `check:workflows`: first run 81 of 82 (my `tee` had no `PIPESTATUS`; the same check read 82 of 82 with the workflow removed, which located the cause); after the fix 82 of 82. `check:no-bdl` PASS 0 hits, `check:clean-source` 5 of 5.
- The checker's command-line path on `{"schema":"x"}` exits 1 with five named failures.
- The pre-commit door (`import-purity-check`) REJECTED the first version of `scripts/check-gio-live.mjs`: it ran its command line on import and exited 2 ("importing a module never runs it or exits the process", 2 of 3). Fixed by guarding the command line with `isMain(import.meta.url)` (`scripts/checks.mjs`, the lab's convention); after the fix the same check reads 3 of 3, the self-test passes, and the bad-file command line still exits 1.
- Confidence gate, run in this container with Chromium (`PW_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium node scripts/confidence.mjs`): NOT A PASS. 14 of 22 rows PASS; "grouping and date navigation pass" FAILS (24 of 25, `no page or console errors`, every error `net::ERR_TUNNEL_CONNECTION_FAILED` from the agent proxy refusing the relay host; the same row on clean `main`, everything stashed, reads 24 of 25 with the same error); 7 rows NOT RUN (the run hit its 1500 s timeout, exit 124, in "breaking each invariant makes a check fail", which runs the whole mutation suite in-process; the six rows after it never printed). Committed anyway on the owner's explicit "Commit anyway" (this session). The runner's `gate-run.yml` is the place those 8 rows are read.

## VERIFIED 2026-12-15 (lab side): the live run
Run 49431891677 (`gio-live-probe`, `workflow_dispatch` on `0d2ca0f9`, date 2026-12-13, event 401910098) succeeded and committed its evidence in `668113a0`: `outbox/gio-live-2026-12-13-401910098-20261215T004501Z.json` and `.txt`. Read 2026-12-15 against the done condition below, by command and not by recollection: the `.txt` ends with `check-gio-live PASS ... field.gio.v1 for event 401910098; sources {"slate":"ok","context":"ok","summary":"ok"}`; `node scripts/check-gio-live.mjs <the .json> --event 401910098` passes again on the committed file; the `.json` reads `schema` `field.gio.v1`, `espnEventId` 401910098. The game is NBA, Celtics 115 vs Nets 105, final. What this does NOT show: that a client reads a `field.gio.v1` (it does not; see the last section), and why `context.brief` is `null` while the context source reads `ok` (not investigated).

The section below is kept as it was written, before the run:

## Was not verified when written: the live run itself
STAGED (Rule 74). Staged: `gio-live-probe.yml`. Blocked by: it has not run; this container cannot reach the relay. Unblocked when: it is dispatched on `main`. Verify:
```bash
gh workflow run gio-live-probe.yml --ref main
# then, from the evidence the run commits:
node scripts/check-gio-live.mjs outbox/gio-live-2026-12-13-401910098-<UTC>.json --event 401910098
```
Done condition: the run's committed `.txt` ends with `check-gio-live PASS` and a `sources` object, and the `.json` carries `"schema": "field.gio.v1"` for `espnEventId` `401910098`. A relay that cannot be read, or a game not on that slate, makes the run fail and the `.txt` says which; that is a finding, not a pass.

## Not done, and why it is not hidden
- No mutation entries for `gio-lib.mjs` itself and no `verify.yml` row (Rule 90): its two-scenario self-test has only ever passed. Separate task.
- The client (`prototype.html`, `updatePortalGio`) assembles its own block and does not read a `field.gio.v1` object; nothing serves one. How it gets one is the owner's call (HANDOFF of jubilant-bassoon, this session's report).
