# 2026-12-29: the red-card section opens its evidence on a tap

Ask: owner "Yes to all" to a plan with "Red-card block: a tap shows the evidence" (CC-CMD-2026-12-26-gio-archive-journalism-landing,
item 4).

## Here (laboratory)

`src/DismissalSwing.fs`: the six limits a reading carries are now the public `limits`, so a page that shows counts without a reading can
show the same bar beside them; `Account` gains `Sample`, the fewer of the shots before and after the card. No reading changes: same
method, same version, same numbers. The file is copied byte for byte to field-tonight.

Two suite rows, each with a counterexample, and two mutations, each caught by name (`swing-counts-take-the-bigger-sample`,
`swing-reading-drops-its-limits`). `node build/VerifyMain.js`: 710 of 710.

## field-tonight

The section's first line is a button; a tap draws the receipt under it and a second tap removes it. Recorded in that repository's
outbox.

## Not done

The clause rows item 4 names are not built (the CC-CMD says why). No reading of a real match was added or changed.

## Checked here, 2026-12-29, on the uncommitted tree

The gate (`scripts/confidence.mjs`) has one row, "breaking each invariant makes a check fail", that applies the whole mutation table in one
process: about 37,000 seconds here. The run was stopped in that row, `mutation-check.mjs --heal` answered "Nothing to heal", and every other
row was run, the first fifteen by the gate before the stop and the rest one at a time:

- build with no warnings, both decoder rows, render checks on both captures (19 of 19 each), grouping and navigation (25 of 25), doc claims,
  the harness's counterexample rule, panel separation (9 of 9), FIELD-zone day, workflow scripts, outbox pairing, pick decoders, tabs (85 of
  85), game state;
- sparkline (18 of 18), row confidence (2 of 2, self-test 30 of 30), unused and units (1 of 1, 10 of 10), status verdict (41 of 41),
  generated source (`--check`), state check (11 of 11);
- mutations: all 44 on `src/DismissalSwing.fs` caught; the harness self-test 226 of 226; `known-survivor` fails, which is what its row asks
  for; anchors 2,851 of 2,854 checked, 0 stale.

Run by hand without its address variable, `render-check.mjs` reported 19 of 24: it then loads the default page, which needs a weather host
this container cannot reach. With the gate's own two commands it passes.

**Not run here:** the full mutation table (`verify-full.yml` runs it on a runner). This commit is therefore not a full pass of the gate, and
no score of 95 or more is claimed from the gate's own arithmetic.

## The whole gate, run afterwards on a runner

Owner, 2026-12-29: "Yes, delete the rows and run the lab test table". `verify-full.yml`, run 52553584288, dispatched on main at `db0b6549`,
which contains this change (`44875dc2`). 15:33 to 16:20 UTC, 19 of 19 jobs succeeded.

The gate's own record for that run (`docs/confidence-log.jsonl`, sha `db0b6549`, mode full): 530 of 530, score 100, no row failing, skipped or
not applicable. The mutation row, the one not finished here, took 2,628 s. The record marks the tree dirty, as the three full records before it
do; which file differed was not checked.

This supersedes "not a full pass of the gate" above for the change as it stands on main.
