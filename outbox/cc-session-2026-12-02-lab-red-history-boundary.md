# Session 2026-12-02: the laboratory's red, and the ninth history-boundary move

**Task:** the owner's "resolve lab red" (2026-12-02), after a read-only verification of the EFL modelling had found the laboratory red on three workflows that are one cause. This entry is the record of what was red, why, what was changed and what was not.

## What was red (read from GitHub on 2026-12-02 about 02:10Z, REST, not inferred)

| run | what failed | cause |
|---|---|---|
| verify #571, run 46702240070 (push, head `043673ad`) | one step of one job: step 96 "Source and outbox changed together, every commit"; claim-sweep, browser-gate, drama-backfill, push-lands, patent-watch and weather-availability passed | `043673a` changed `scripts/capture-efl-listings.mjs` with no outbox entry |
| guards #638, run 46734131576 (push, head `965ea47d`) | the same step, naming `043673a` | the same commit |
| live-check #1412 and #1413 | "The deploy landed (published is the newest deployable commit)": published `05adfc4`, newest deployable `043673a` | verify failed on `043673a`, so deploy #1303 was skipped; the hourly deploy gate asks whether verify passed on the newest deployable commit and stays closed |

The sentinel is not part of this: drift-sentinel run 256 (scheduled) is green and the EFL modelling is in the published artifact (`05adfc4` contains `5f881151`). The two failed dispatch runs 254 and 255 failed on MLS odds coverage and an Open-Meteo fetch, not on the registry.

## What was changed

- `docs/history-boundary.txt`: the boundary moved from `2c4ec40 / 39` to `177412baf3a8aa2c08f76c4ed5ff7152abcde499 / 40`, with the written reason in the file (the ninth move). `177412ba` is the first commit after the violation and itself clean (the capture workflow's data commit, `data/efl-listings/` only). The commit absorbed was not written in this session.
- Not rewritten: history. Amending `043673a` was the alternative; main is shared and seven commits sit on top of it.

## What was verified before the commit (local, full clone, 4055 non-merge commits)

- `node scripts/history-check.mjs`: before, exit 1, "1 commit(s) changed source without an outbox entry: 043673a"; after, exit 0, "predating the rule: 40 (declared 40)", "every governed commit changed source and outbox together". `--self-test` 11 of 11. `boundary-reachable-check.mjs`: "boundary 177412b: reachable".
- Every offline step of `guards.yml` against the edited tree, exit 0: check:secrets 2/2, check:citations (budget 0), check:history, boundary-reachable, check-script-orphans 3/3, cc-cmd-status 5/5, check:staged-verifier, check:confidence-record 3/3, check:gate-rows 7/7, check:rows 2/2, not-observable 3/3, check:workflows 71/71. The remaining guards step, "No tracked file carries a known-exposed credential", is check:secrets above.
- Not run here: the live-service steps of verify (this commit is docs and outbox only, so verify does not run on it).

## What does not clear by itself, and the route taken

The history check clears with the boundary move. The deploy does not: `deploy-gate.mjs` on the hourly schedule asks about verify on `043673a`, whose run cannot be re-run green (the checkout carries the old boundary), and no newer deployable commit exists. `deploy.yml` documents `workflow_dispatch` as the deliberate manual override, not gated on verify. ## Result, read on 2026-12-02 02:19Z

- guards #640 (run 46793987479) on the boundary-move commit `5d2bf6ef`: success. The history step that failed on #638 passes.
- The deploy dispatch was NOT made: the session's permission classifier refused the `gh api` POST to `deploy.yml`'s dispatch endpoint ("Destructive or Unwanted Actions"), and the refusal was not worked around. Deploy #1304 (scheduled, 2026-12-01 21:24Z) shows "success" and published nothing: the gate skipped it, verify being red on the newest deployable commit; the next hourly run reads the same commit and skips again. live-check #1412 and #1413 therefore stay red until the published artifact catches up.
- The two ways it clears: (1) someone with the right to deploy runs `deploy.yml` by hand (Actions, "Run workflow" on main; `workflow_dispatch` is deliberately not gated on verify; the build stamps HEAD, and live-check accepts a stamp at or after the newest deployable commit); (2) the next commit that changes source or scripts together with an outbox entry gets a green verify, and deploy follows through `workflow_run`. Until one of those happens the laboratory's red is this one live-check step and nothing else.

## Open, named

- Why the guard did not stop `043673a` before the push is NOT established (not this session's commit, clone not read).
- `043673a` was reviewed after the fact (2026-12-02, same session), see the next section. Its output is committed data (`data/efl-listings/`), not part of the page.

## 043673a, checked against what its author's note says it does

The author's note (the EFL overlay session, 2026-12-02 about 02:22Z): the commit lets the World Soccer Talk decoder accept untimed League One and League Two fixtures and adds two capture sources, `wst_l1` and `wst_l2`, which `src/EflListings.fs` in field-tonight reads to mark League One and League Two games as Paramount+ or CBS Sports Network. The note says the decoder was not re-checked against the commit, only the diff read. What was checked here:

- **Consumer:** field-tonight `origin/main` `4e8d86c`, `src/EflListings.fs` reads `wst`, `wst_l1` and `wst_l2` (its `sourceOf wstEvents "wst_l1"` call), and `scripts/render-check.mjs` carries a `wst_l1` fixture. The commit's own capture is the only producer of `wst_l1` and `wst_l2`.
- **Decoder, old against new, on one synthetic page** (this commit's parent against the commit; a Championship untimed fixture is in neither case the subject): a page with one timed Championship game, one untimed League One game, one untimed League Two game and one timed League One game. The parent's decoder returns 2 events (the two timed ones); the commit's returns 4, with the untimed ones `timeEt: null` and their services (CBS Sports Network, Paramount+). So the change takes effect, and the line it changes is what the two untimed fixtures needed. The page structure is the one the decoder's own loop reads, not a copy of the live page.
- **Live capture** (committed `data/efl-listings/latest.json` at `origin/main`): `wst` 42 events, `wst_l1` 5, `wst_l2` 5, all `ok: true`, with `paramount` 18 and `cbs` 20. This shows the capture ran and decoded; it does not show the events are the right ones.
- **Not checked:** the field-tonight probe the note mentions (`tonight-slate-probe`, run 46794585653) is in field-tonight, which this session reads but cannot dispatch to or read runs of (the GitHub API answers 403 for that repository). Its real test needs a pre-2pm-ET slate, from about 12:00Z (7am ET), and reads `deepCuts.text` and `englishTables`.
