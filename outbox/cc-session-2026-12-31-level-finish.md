# A level final score is a "Level finish" (2026-12-31)

**Ruling.** Owner, 2026-12-31. The question's second part was "build locally, without pushing, the field-tonight change that asks
for soccer matches, plus a relay label for drawn matches?" The answers: "Yes, save it, add the line and push", then "that applies to
1 and 2 and the winter classic item(s) from above". Built and committed locally; a push needed a further yes. **That yes came
the same day** ("Yes, push all four once the run passes"): pushed 16:24 UTC. What was read after the push is the last section.

**Why.** `classifyShape` called a drawn game `RoutineHold`. The relay carries the same rule, and on 2026-12-31 it served Man City 3,
Chelsea 3 (2026-12-12) as "Routine hold" above its own lead "Man City and Chelsea finished level without an archived outlier to
separate them." Nobody held anything in a draw.

**Work order.** Item 6 of `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md` (open; searched by content before building:
no other work order here, in the relay or in field-tonight names the story shape or its labels).

## What changed (`src/ArchiveBrief.fs`)

- `StoryShape` gains `LevelFinish`; `shapeLabel` reads it "Level finish".
- `classifyShape` returns it when the margin is 0 and no shape above it fires. Every other shape still wins: a draw that ends a
  run of close wins is still a `QuietCrack`. The order of the other shapes is untouched, and no drama figure is read for it.
- The page does not call `classifyShape` or `compose` in either repository (the suite does); the relay's own classifier writes the
  label the page shows. This file is the laboratory's statement of the same rule, kept in step as the close-game notes were on
  2026-12-30.

## The three copies of the rule

| where | what | held by |
|---|---|---|
| here | `LevelFinish`, "Level finish" | two suite rows, four mutation entries |
| field-relay-nba `src/gio-journalism.js` | key `level_finish`, label "Level finish" | check row J17, mutants M15 to M19 |
| field-tonight `src/ArchiveBrief.fs` | this file, byte for byte | its own suite rows and `scripts/mutations.mjs` entries |

One difference, by construction: the relay reads a score that may be missing and does not call a row with no score a draw. Here
`ArchivedGame.HomeScore` and `AwayScore` are `int`, so a game with no score cannot be built.

## Verified here

- **Red first.** The first row was written against the unchanged classifier, in a form that compiled: the suite then ended with one
  failing row, that one ("story shape calls a level final score a level finish, and the same game with a winner a routine hold").
- **Suite:** `node build/VerifyMain.js` ends `724/724 checks held`, after `dotnet fable src/Laboratory.fsproj --outDir build` (the
  `build/` that was on disk dated from 2026-12-27 and was not used).
- **The second row** ("a level finish takes only the default's place: a draw that ends a habit of close wins is still a quiet
  crack") holds before and after the change; it is there for the mutation that moves the new rule above the quiet crack.
- **Mutations:** the four `story-shape-*` entries, run with `--ids`: 4 of 4 caught, 0 survived. `--anchors`: checked 2864 of 2867
  anchors, 0 stale.
- **The match in the row is real:** archive row `EPL_2026-12-12_e401878742`, as `GET /context/date/2026-12-12` served it on
  2026-12-31 13:20 UTC (id, day, sides, score 3-3, drama peak 62). Its price and period scores are left out of the row.
- **Read on the deployed relay the same day** (the relay's `outbox/gio-level-finish-replay-2026-12-31.wide.out`): 158 level
  finishes over 41 dates, every sport; served today as "Routine hold" 148 and "Quiet crack" 10, and as nothing else. The changed
  relay classifier gives "Level finish" to the 148 and leaves the 10. One of the 158 is an NFL game (Steelers 13, Ravens 13,
  2026-12-20; ESPN's summary says Final/OT).

## The gate, exactly

- 22 of the 23 rows of `scripts/confidence.mjs` passed here, on the changed tree (22 run, 0 failed, none not applicable).
- The remaining row runs the whole mutation table (2,866 entries with these four), which does not finish in a session. What ran
  of it here: its self-test (226 of 226); its must-fail case (`--only known-survivor` exits 1, which is the pass); and every entry
  on the two source files this change touches, 16 of 16 caught: the 15 on `src/ArchiveBrief.fs` (11 that were there and the four
  new ones) and the one on `src/Suite.fs`.
- The one on `src/Suite.fs` (`verify-panel-drops-a-group`) is checked in a browser against `localhost:8080`. In the first run no
  server was listening, so its unmutated run failed too (`ERR_CONNECTION_REFUSED`) and its "caught" meant nothing; the harness
  said so (16 of 17, exit 1). It was run again alone with `node scripts/serve.mjs` up: the unmutated tree passed and the entry
  was caught (2 of 2).
- Coverage of the mutation table here: 16 of 2,866 entries. The whole table runs on a runner (`verify-full.yml`) after a push,
  which needs the owner's yes.

## Not verified

- The whole mutation table on the changed tree (above).
- When this was written nothing had been pushed and no workflow had run on it. Both have happened since: "After the push".
- The label on the deployed relay was not verified when this was written (the relay change, field-relay-nba `91f043bf2`, was
  local). The check named for it was
  `node outbox/gio-level-finish-replay-2026-12-31.mjs --deployed 2026-12-12 2026-12-30`, run in the relay's checkout, which must end
  `RESULT: PASS (the deployed relay serves this checkout's label for every level finish)`. Before the deploy it ended FAIL:
  that was run on purpose, on one of the two dates (2026-12-30), and is kept as
  `outbox/gio-level-finish-replay-2026-12-31.before-deploy.out` there. After the deploy it passes on both dates: "After the push".

## Observed, not acted on

- The archive's row for the NFL tie (`NFL_2026-12-20_e401873128`) carries `went_to_ot` null; ESPN's summary for event 401873128
  says Final/OT.
- No script holds this file and field-tonight's copy identical; `cmp` is run by hand (work-order item 6's done condition).

## After the push (2026-12-31)

Times are UTC.

- **Pushed** 16:24:43, with the work-order commit, as `bf2e84fd` (a merge of this repository's newer `main`). On that commit
  `verify` run `52999107006` and `guards` run `52999107056` both ended in success.
- **The relay** was pushed at 16:24:32 and deployed by its run `52999080863` (success, ended 17:05:20).
- **The label on the deployed relay.** The check above, run at 17:08:41 in the relay's checkout: `RESULT: PASS`. 102 of the 103
  rows of the two slates were checked (one has no ESPN id); all 13 level finishes were served as "Level finish"; the 89 decided
  games kept their labels (78 "Routine hold", 7 "Quiet crack", 3 "Rematch flip", 1 "Late heist"). Output: the relay's
  `outbox/gio-level-finish-replay-2026-12-31.after-deploy.out`.
- **Wider than those two slates.** The relay's comparison of 512 briefs of 11 slates, read before and after the deploy
  (`outbox/gio-journalism-deploy-diff-2026-12-31.out` there): 52 labels changed, every one from "Routine hold" to "Level finish".
- **The public page.** field-tonight `bc2a2f0` was pushed at 17:12:35, after the relay served the label, and deployed at 17:22.
  Its probe of the deployed page at 17:23 found the Man City v Chelsea Dossier's kicker to be "Level finish · 206 archived EPL
  games (2026-05-09 to 2026-12-30)". That is one drawn match opened in a browser, of the 13 read on the relay.
- **Still not verified:** the whole mutation table on the changed tree (`verify-full.yml` has not been run on it); a level
  finish outside the 11 slates read; `cmp` of the two copies of `src/ArchiveBrief.fs` by a script (it is run by hand).
- **This section's own push.** The commit that adds this section and the work order's measured passage was pushed on the
  owner's later message, "Any pushes that are needed are a yes to all".

