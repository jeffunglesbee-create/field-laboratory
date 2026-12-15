# 2026-12-15 — the `live-check` "The deploy landed" failure at 09:48Z (field-laboratory)

Owner: "look at the lab live-check failure". Run 49511570859, `live-check`, triggered by the completion of `deploy` run 49511357798. No code changed in this session; this is the read, with what was probed and what was not.

## What the run said

`scripts/deploy-landed-check.mjs --strict`: published `46a2fae`; newest deployable `181ec14`; HEAD `4f699da` (docs-only). `DEPLOY NOT LANDED — published 46a2fae is behind the newest deployable commit 181ec14.` Every other step of the job passed; the next `live-check` runs (10:05Z, 10:48Z, 14:06Z) were green.

## Why (probed with `gh api`, timestamps from the runs)

| time (Z) | event |
|---|---|
| 09:46:58 | `verify` 49509541882 (a1334be1) completes success |
| 09:47:00 to 09:48:08 | `deploy` 49511357798 publishes `46a2fae` |
| 09:47:06 | `181ec14` pushed (the `gio-lib` fix); `verify` 49511377685 starts |
| 09:48:10 | `live-check` starts on the deploy's completion: `181ec14` is the newest landable commit and its `verify` is IN PROGRESS |
| 09:51:13 / 09:51:23 | `1ea85920` pushed; `verify` 49512116293 starts; 49511377685 is CANCELLED (superseded) |
| 10:04:13 to 10:05:29 | `verify` 49512116293 succeeds; `deploy` 49514483302 publishes `72d9a8f7`, whose tree holds `181ec14` |

So the red was true at 09:48:10 (181ec14 was not published) and closed itself with no action. The check compares the published commit with the newest landable commit but does not look at whether that commit's `verify`, the gate of its deploy, is still running. `deploy-landed-check.mjs` has no mention of an in-flight verify (grep of the script).

## The other "deploy landed" failures in the last 100 runs (12-03 to 12-15): 5 of 8 red runs; they are NOT one class

- **12-15 09:48 (this one)**: newest landable commit's verify in flight at check time, then superseded. False alarm class.
- **12-09 01:55** (run 48208803739): published `e18e7cd`, newest landable `6b0fe89` = HEAD; `verify` 48208737827 for `6b0fe89` ran 01:54 to 02:09, so it was in flight at 01:55. Same shape by the timestamps. Not checked: that the site later caught up (the deploy list for 6b0fe89 shows only a `schedule` deploy at 01:54).
- **12-05, three runs (12:11, 12:34, 20:39)** (47518278751, 47520344094, 47566647848): published `92e5db5` behind `fd1e135` while HEAD moved 5, 6 and 13 commits past it. `verify` 47490937002 for `fd1e135` COMPLETED WITH FAILURE (06:49 to 06:55). Nothing deployed it. This is a true positive: the check was right, and it is the case it exists for.

The check must keep turning red for the 12-05 class. Any change for the 12-09 and 12-15 class has to leave that red.

## Not changed, and why

A change here alters what the gate calls a failure. The proposal is in `docs/CC-CMD-2026-10-16-deploy-landed-skip-ci.md` ("Follow-up 2026-12-15", not built) for the owner's decision. Nothing was deployed or dispatched; no lab deploy was run by this session.

## Not verified

That 12-09's shape is the in-flight race beyond its timestamps; whether the other 3 red runs of the 8 (12-07 and 12-14 brief-phase, 12-10 render) are related (they fail other steps, not read); anything about runs before 12-03.
