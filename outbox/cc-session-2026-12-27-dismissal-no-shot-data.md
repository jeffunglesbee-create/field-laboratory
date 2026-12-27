# A match with no shot-by-shot data says so (2026-12-27)

Owner: "Yes, say there's no shot data and push both", to: make the 5 blank matches say there is no shot data.

## Found
Read from the relay for the five (BSD ids 587712, 587846, 587847, 587849, 587861): the answer carries team shot totals
and an empty shot-by-shot list. The line therefore says there is no shot-by-shot data, not that there is no shot data.

## Changed
`src/DismissalSwing.fs`: a record that reaches full time and holds no shot answers `Unavailable` ("the record of this
match holds no shot-by-shot data"). It answered `Insufficient`, as if the match had too few shots. No finding changes,
so the method stays version 3. `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md` says so.

The page side, which treated an empty list as a failed read, is in field-tonight's record of the same date.

## Checked
The new suite row failed before the change; 689 of 689 hold after it. 1 new mutation. 42 of 42 mutations on this method
caught (the run prints 43 of 43 with its own self-check). 2838 of 2841 anchors checked, 0 stale. Gate rows other than
the full mutation table: 22 of 22 held. Not run here: the full mutation table (`verify-full.yml` runs it on a runner).
