# GIO: the red-card finding has to pass a chance test (2026-12-27)

Plan: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`. Contract: `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`, "The first
analysis". Owner: "Yes" to "add the chance test in the laboratory and field-tonight and push both to main, which changes
what the public field-tonight page shows for those 54 matches".

## Why
The method was run over every match with a sending-off the relay holds (2026-12-26, read only): 260 matches, 83
reported, none of them mentioning chance. 54 of the 83 fail Fisher's exact test at 0.05. On matches with no dismissal
(140 of them, 258 made-up card minutes) the same rule still reported a swing in 48% of trials, against 59% with a card.

## Changed
- `src/DismissalSwing.fs`, method version 3: a move of twenty points is reported only when a split that uneven comes up by
  chance less than 1 time in 20 (two-sided, on each side's shots before and after the card). Otherwise `NothingNotable`,
  saying chance can do it.
- The same bar applies to each spell that would rule an explanation out (before the next changes; outside added time).
- Every reported swing names "chance" as still possible. So this analysis no longer says the other explanations are ruled
  out.
- `src/Suite.fs`: new shot counts for the rows that need a reported swing, and rows at the 1-in-20 line.
- `scripts/mutation-check.mjs`: five entries replaced, six added (23 for this module).

## Effect, measured by running the new method over the same 260 matches
| Outcome | Version 2 | Version 3 |
|---|---|---|
| reported | 83 | 29 |
| nothing notable | 58 | 112 |
| too few shots | 117 | 117 |
| no full time / no card now | 2 | 2 |

These are counts from the stored data. The public page can show this block for only 14 of the 83 (11 withheld, 3 still
reported), because the other rows lack ESPN's ids: not all 54, as the approved question said. The counts by group are in
field-tonight `outbox/cc-session-2026-12-27-gio-chance-test.md`.

The 29 reported are exactly the 29 the separate check predicted. 8 of them read more cautiously than before: a "Ruled
out" became "Still possible". Chelsea v Aston Villa (209689) is now withheld: 8 of 15 to 11 of 13 is within chance.
No-card trials reported: 48% before, 7.9% now; matches with a card: 59% before, 21% now.

## Limits
- The test takes shots as independent. They are not quite, so chance is likelier than it says.
- At 1 in 20, some of 141 matches would pass by chance alone. This is a filter, not a proof that the card caused anything.

## Checked here
- Build: 0 F# warnings. `VerifyMain`: 665 of 665. The new rows were written after the
  change, so they are shown able to fail by the breaks below, not by a run against version 2.
- All 23 `swing-` mutations, each applied and caught. `mutation-check --anchors`: 0 stale.
- Gate rows other than the full mutation table: 22 of 22 held (the outbox row once this file existed); the harness
  self-test passed; `known-survivor` still reported.
- Not run here: the full mutation table (`verify-full.yml` runs it on a runner).
