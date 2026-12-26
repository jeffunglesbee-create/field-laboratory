# GIO: added time named beside the red-card finding (2026-12-26)

Plan: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`. Contract: `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`, "The first
analysis". Owner: "yes" to adding added time as a third possible explanation, here and in field-tonight.

## Why
Chelsea v Aston Villa, BSD event 209689, read from `/bsd/events/209689/shotmap` on 2026-12-26. 11 of Chelsea's shots
came after the 55th-minute card; 7 of them in added time (minute 90, added 2 to 9).

| Window | Chelsea's shots |
|---|---|
| before the card | 8 of 15 (53%) |
| after the card, outside added time | 4 of 6 (67%) |
| after the card, in added time | 7 of 7 |

Outside added time the share moved 13 points, under the method's own 20. The finding did not say so.

## Changed
- `src/DismissalSwing.fs`, method version 2: when a shot after the card was taken in added time, "the run of play in added
  time" is named with both counts. Ruled out only when at least five shots after the card and outside added time already
  show the move. It never takes the place of the untested chance line.
- `src/Suite.fs`: the paragraph row, and five rows. Seen failing before the change (six rows red, one of them unable to
  fail).
- `scripts/mutation-check.mjs`: six entries.

## The paragraph now ends
"Still possible: the run of play in added time. In added time after the card Chelsea took 7 of the 7 shots, and outside it
4 of the 6."

## Checked here
- Build: 0 F# warnings. `VerifyMain`: 659 of 659.
- All 17 `swing-` mutations (six new), each applied and caught.
- `mutation-check --anchors`: 0 stale. `unused-check`: passed.
- Gate rows other than the full mutation table: 22 of 22 held; harness self-test passed; `known-survivor` still reported.
- Not run here: the full mutation table (`verify-full.yml` runs it on a runner).
