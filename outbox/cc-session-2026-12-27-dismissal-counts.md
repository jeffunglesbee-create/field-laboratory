# Counts beside a red card, where there is no reading (2026-12-27)

Owner: "1 please", to: show the full "What changed" section on the 203 one-line soccer matches, with shot counts,
explanations and a plain statement when there is no reading (field-tonight).

## Built here
- `src/DismissalSwing.fs`: `Account` and `account`. Counts only; `analyse` is untouched, so the method stays version 3.
- `src/Intelligence.fs`: `statementOf` made public.
- `src/Suite.fs`: 11 rows. `scripts/mutation-check.mjs`: 9 mutations. `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`.

## Found while checking
Over the 260 stored matches with a sending-off, 19 hold no shot at all. The first build would have written "Before it no
shot was taken" for them. `account` now gives nothing for a record with no shot.

## Checked
676 of 676 suite rows. 2828 of 2831 mutation anchors checked, 0 stale. 32 of 32 mutations on the two files caught (the run
prints 33 of 33 with its own self-check).

Gate rows other than the full mutation table: 22 of 22 held. Not run here: the full mutation table (`verify-full.yml`
runs it on a runner). A full local gate was started and stopped, because that one row does not finish here.

The page side is in field-tonight's record of the same date.
It is live: field-tonight `7e7464c`. On the public page 235 matches were opened: 26 show a paragraph, 203 the counts,
6 nothing (5 with no shot data, 1 with no red card now). Seen there: "took 1 of the 1 shots" or "0 of the 1" on 108 of
the 229, a wording fault of the shared fact sentence, not yet changed.
