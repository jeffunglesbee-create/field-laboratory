# Close-game notes renamed: "Close wins" and "Close losses" (2026-12-30)

**Ruling.** Owner, 2026-12-30: "Go with Claudes best recommendations and state what they are before building". The stated
recommendation: rename "Late-game leaks" to "Close losses" and "Close-game nerve" to "Close wins", with sentences about close
games rather than late finishes, in the relay, field-tonight and the laboratory.

**Why.** Both notes are computed from final margins only (basketball within 6, football within 7, else 1), so neither can say
how a game finished or who led late. On 2026-12-29 two NHL recaps given "Late-game leaks" wrote of late-game collapses.

## What changed (`src/ArchiveBrief.fs`, `beatNotebook`)

| note | verdict | now says |
|---|---|---|
| Close wins | broken | X had been winning close games across the archive but did not win this one |
| Close wins | confirmed | X won another close game |
| Close wins | open | X has built a habit of winning close games across the archive (unchanged) |
| Close losses | broken | X had been losing close games across the archive before winning this one |
| Close losses | confirmed | X again failed to win a close game, extending an archived pattern |
| Close losses | open | Close games have repeatedly gone against X in the archive |

No logic changed: thresholds and verdicts are as before.

**A draw.** A drawn match counts as close and as not won. The first draft of the new sentences (and the old ones) said such a
game was "dropped" or "went against" the side; the two sentences above say "did not win" instead. The verdict shown beside the
note is unchanged: "Confirmed" for a close-losses record after a draw.

## Verified

- Two rows added to the suite (`closeNoteRows`, `src/Suite.fs`), each running a record of five close wins or losses against a
  loss, a win, a one-sided win and a draw. Both failed on the old source and pass on the new.
- Suite: 712 of 712 checks held (`node build/VerifyMain.js`). 
- Not done here: no mutation-table entry for the two rows. The relay carries the same change (`src/gio-journalism.js`, check row
  J16) and field-tonight the same F# (`src/ArchiveBrief.fs`, identical in this region).

## The gate, exactly

- 22 of the 23 rows of `scripts/confidence.mjs` passed here.
- The remaining row runs the whole mutation table, which does not finish in a session. Its self-test (226 of 226), its
  must-fail case, and the 12 mutations on `src/ArchiveBrief.fs` and `src/Suite.fs` passed (12 of 12 caught).
- The whole table had not run when this was committed. It ran afterwards, on the owner's "Yes": `verify-full.yml` run
  `52819022958` on `36d32be`, which includes this change, 19:02Z to 19:50Z on 2026-12-30. It passed, 19 of 19 jobs; the 18
  mutation shards recorded 2853 entries and 0 survived.
