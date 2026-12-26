# GIO: the first demonstration, the player half (2026-12-26)

Plan: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, section 12: "Then repeat the process for one player." The player is
J. Gomes (BSD player 528), whose second yellow card is the event the game half reads.

## The data

`data/bsd-player-528-season.json`: the relay's lineups and incidents bodies for the 24 Aston Villa matches the archive
holds from 2026-08-23 to 2026-12-21, byte for byte, read on 2026-12-26. All 24 sheets are confirmed and all 24 records
reach full time.

## Built

- `src/Change.fs`: change detection over two averages, reusable for any measure.
- `src/PlayerRun.fs`: one line per match from the two bodies; the season as a measured finding; what the last five
  appearances changed; the paragraph.
- `src/Lineups.fs`: the player's id is kept on each name (it was dropped).
- `src/Suite.fs`: group "Player run", eleven rows, each with its counterexample.
- `scripts/mutation-check.mjs`: eleven entries.

## The paragraph

"J. Gomes has been booked in 8 of their 19 appearances for Aston Villa since 23 August. They started 14 of them and came
on in 5. They were sent off in 2 of them. They scored 2 goals. They did not play in 5 of the 24 matches, 3 of those
suspended after a red card. Over their last 5 appearances neither the minutes nor the bookings moved enough to report."

No meaningful change was found in this player's minutes or bookings, and the paragraph says so rather than naming one.

## Where this stops short of the plan's demonstration

- No page shows it. The season needs two reads a match, 48 for this player, which a page should not make; the relay has
  no route that serves a player's run.
- GIO serves no player record, and the player has no canonical identity beyond the BSD id.
- The 24 matches are what the archive holds. Whether the club played others in the period was not checked.
- Minutes take a match as ninety.

## Checked here

- Build: 0 F# warnings.
- `VerifyMain`: 654 of 654.
- Eleven new mutations, each run alone. One survived on the first run (`change-judges-a-short-side`): the row used a
  large fall, which the record's own minimum already refuses. The row now holds a short side with a small difference,
  and the mutation is caught.
- `mutation-check --anchors`: 0 stale. `unused-check`: passed.
- Gate rows other than the full mutation table, run one by one with the page served: 22 of 22 held; the harness
  self-test passed and `known-survivor` was still reported.
- Not run here: the full mutation table; `verify-full.yml` runs it on a runner after a push.

