# CC-CMD-2026-12-26-gio-archive-journalism-landing

**Filed from:** the 2026-12-27 session that read antigravity's 2026-12-26 build (`antigravity/gio-journalism`, one commit in each of field-laboratory `685f7378`, field-relay-nba `5334a26d`, field-tonight `f6ea6a9`), re-ran its gates, corrected it on real archive rows and landed it.
**Plan:** `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, sections 6 to 9 (archive-backed analyses, nimble shaping, click-for-claim).
**Status:** OPEN 2026-12-27. Item 1 is done by the session that filed this. Items 2 to 5 are unblocked and not built.

**BUILD-ON-A, searched 2026-12-27 by content** (`click-for-claim`, `ArchiveBrief`, `archive-backed`, over `docs/` and `outbox/` here): no open CC-CMD covers this work. The relay's NHL slate gap (no `espnEventId` on the slate, which is the laboratory's live-score join) is covered by `field-relay-nba` `docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md` (addendum 2026-12-27, corrected) and is not repeated here. It does not stop the NHL Archive brief: tonight asks by the archive row's id, and 38 of 38 NHL finals of 2026-12-20 to 12-26 answered 200 (relay `outbox/gio-journalism-nhl-coverage-2026-12-27.out`). **LAB-FIRST-A:** `ArchiveBrief.fs` is born here and tonight carries a byte-identical copy. **NO-BDL-A:** nothing here reads BallDontLie.

## Probe block (run first; every number below came from these)

```bash
git log --oneline -1                                   # 300385c8 before item 1 lands
git ls-tree -r --name-only HEAD | grep -E "ArchiveBrief"   # empty before item 1
cmp <(git show HEAD:src/ArchiveBrief.fs) ../field-tonight/src/ArchiveBrief.fs && echo identical   # the two copies
node build/VerifyMain.js | tail -1                     # 674/674 checks held with item 1 (author's run reproduced 2026-12-27)
```

## Items

1. **Land `src/ArchiveBrief.fs`, its `Laboratory.fsproj` line and the 9-row `"Archive brief"` suite group** (done by the filing session). Done condition: `dotnet build src/Laboratory.fsproj` 0 warnings and 0 errors, `node build/VerifyMain.js` ends `674/674 checks held`, `npm run check:unused` and `npm run check:prose` pass.
2. **`docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`** states the `ArchiveBrief` contract and the relay's `field.gio.journalism.v1` (relay `CONTRACTS.md` "GET /v2/gio/journalism"). Done condition: the document names `TraceableBrief`, `ClaimReceipt`, the numeral budget of 3, and the relay section by heading.
3. **Mutation entries for `ArchiveBrief.fs`** in `scripts/mutation-check.mjs`, each failing the suite on purpose, then the merged record. Done condition: every new entry CAUGHT in the merged result. Tonight's copy needs its own entries in `scripts/mutations.mjs` there (`field-tonight` `outbox/cc-session-2026-12-26-gio-archive-journalism-click-for-claim.md`, carry-forward 1).
4. **`traceableOfFinding` and the red-card block.** Found 2026-12-27 in a browser run in field-tonight: for the Chelsea 0-2 Aston Villa red card the upgraded block dropped the two shot-count sentences ("Before it Chelsea took 5 of the 15 shots. After it Chelsea took 11 of the 13 shots.") for the sentence "Aston Villa had a player sent off in the 55th minute", because the function keeps one supporting fact of at most 2 numerals; and its caveat reads "That reading still leaves room for Chelsea were two goals behind and chasing the game." because `Alternative.Explanation` is a clause and the sentence is built for a noun phrase (the relay's `gio-journalism.js` writes "Still worth weighing: <explanation>." and is grammatical for both). The owner decides whether the red-card block carries click-for-claim at all. If it does: suite rows that keep the shot-count sentences in the clauses and make every `Alternative.Explanation` in the suite read as a sentence. Done condition: the rows exist, each with a counterexample, and field-tonight's `scripts/render-check.mjs` check "What changed: a finished match with a red card shows the paragraph..." still passes on the page.
5. **A real D1 fixture through `ArchiveBrief`.** The suite's rows use synthetic D1-shaped rows. The relay's `outbox/gio-journalism-real-rows-2026-12-27.mjs` holds 22 real NBA rows (short team names such as "Wizards", stamps like `2026-12-26 20:33:17`); the F# side should be fed rows of that shape. Done condition: a suite row built from them, asserting the numeral count of the clauses it produces.
6. **A level final score is a level finish.** `classifyShape` called a drawn game `RoutineHold` ("Routine hold"): on 2026-12-31 the relay, which carries the same rule, served Man City 3, Chelsea 3 (2026-12-12) under that label, above its own lead "Man City and Chelsea finished level without an archived outlier to separate them." Built 2026-12-31, here first (LAB-FIRST-A): `StoryShape` gains `LevelFinish` ("Level finish"), taken when the margin is 0 and no shape above it fires, so every other shape still wins. Done condition: `node build/VerifyMain.js` ends `724/724 checks held`, with the rows "story shape calls a level final score a level finish, and the same game with a winner a routine hold" and "a level finish takes only the default's place: a draw that ends a habit of close wins is still a quiet crack"; the four `story-shape-*` entries of `scripts/mutation-check.mjs` are each CAUGHT; `cmp src/ArchiveBrief.fs ../field-tonight/src/ArchiveBrief.fs` is silent; the relay's `scripts/check-gio-journalism.mjs` passes row J17. Record: `outbox/cc-session-2026-12-31-level-finish.md`.

## Rulings and holds

**2026-12-29, item 4, owner: "Yes to all"** to a plan that included "Red-card block: a tap shows the evidence". Built in field-tonight
that day, on the section's first line: the line's own words are unchanged and become the button, so the shot-count sentences stay on the
page, and the receipt under it is the reading's own (`traceableOfFinding`'s head clause). The block does not render the clauses
`traceableOfFinding` writes, so neither the dropped sentences nor the "room for" caveat reaches the page. Where no reading is stated the
receipt shows the counts, where each was read, the sample and the bar, from `DismissalSwing.limits`. Item 4's clause rows (the two
shot-count sentences kept in the clauses; every `Alternative.Explanation` reading as a sentence) are still not built: they bind whoever
first shows those clauses.

**2026-12-31, item 6, owner.** The question had two parts; the second was "build locally, without pushing, the field-tonight change that
asks for soccer matches, plus a relay label for drawn matches?" The owner answered "Yes, save it, add the line and push", and then "that
applies to 1 and 2 and the winter classic item(s) from above". So this is built and committed locally and not pushed; a push needs a
further yes. The label was the builder's to choose:
"Level finish", after the lead's own "finished level", for any sport (the archive holds an NFL 13-13 as well as soccer draws). It changes
no other shape and reads no drama figure, so the open question about shapes chosen partly from drama is where it was.
