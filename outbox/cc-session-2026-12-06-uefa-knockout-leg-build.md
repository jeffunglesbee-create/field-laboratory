# Session Record: the knockout leg line is built in the laboratory (`uefa-knockout-leg-v1` BUILD)

- Date: 2026-12-06
- Repo: `field-laboratory` (field-tonight is ported in its own entry)
- Scope: `src/Forecast.fs`, `src/CardForecast.fs`, `src/Suite.fs`, `scripts/mutation-check.mjs`, `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (section "Built 2026-12-06 (late)"), `docs/CC-CMD-2026-12-06-uefa-final-handle.md` (new), this entry.
- Authority: the owner's brief "Next UEFA Item: Pre-Registered Knockout Leg Line", branch "If Verdict is BUILD", and the Look 2 verdict BUILD (`outbox/uefa-knockout-leg-look2-result-2026-12-06.json`, run `47596753246`). Reading (a) of the Knockouts-view ruling is still a reading, recorded as one, awaiting the owner. No ESPN request was made, no ESPN-reading workflow dispatched, no Drive upload dispatched.
- CC-CMD: `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (BUILD-ON-A: its "Not in scope: knockout-tie forecasts" is lifted for two-legged ties only, in that file) and the new `docs/CC-CMD-2026-12-06-uefa-final-handle.md` (Rule 87.4: the one piece of work this build could not do).

## What the card does now

| pair of tables on the card | note | before | now |
|---|---|---|---|
| both clubs on EXACTLY 8 (UCL, UEL) or 6 (UECL) played | none, or a round / leg / semi / quarter note | refused, `knockout-tie` | priced, tag `uefa-table-v1`, text ends `· 90 min, this leg only`, `data-method` begins `uefa-table-v1: knockout leg` |
| the same | names the final | refused | refused |
| both below the count | none | priced as league phase | priced as league phase (unchanged) |
| both below the count | names a knockout round | refused | refused (unchanged) |
| either club past the count, or one club on the count and the other below it | any | refused | refused |

The constants did not move (home 1.34, scale 1.97, draw 0.18, K 3); only the stage and the method statement are new. The exact-count rule is mine, not the rule block's: the verdict priced each club's frozen end-of-league-phase table, so a table that has moved past it is not that table.

## What was verified, with the command and the result (2026-12-06, this container)

| claim | command | result |
|---|---|---|
| it compiles, no warning surfaced | `npm run build` (`dotnet fable` then `build-site`) | 15.3 s compile, `public/` assembled; FS0025 would have named any unhandled case |
| the F# suite holds | `node build/VerifyMain.js` | `606/606 checks held`, exit 0 (the "2 FAILING ROW(S)" printed at the top is the harness's own counting probe, `Harness self-test`, deliberately red) |
| pull-only is intact | `node scripts/check-forecast-pull-only.mjs` | 25 of 25 |
| 13 new mutations each break one claim and are caught | `node scripts/mutation-check.mjs --ids <13 ids>` | `0 survived`, every record `digestChanged: true`; 2 min 27 s |
| no existing anchor was broken by the edit | `node scripts/mutation-check.mjs --anchors` | `checked 2393 of 2396 mutation anchors; 0 stale` |
| the archive's note is null | D1 `GROUP BY league`, `date >= '2025-09-01'` | 783 non-qualifying UEFA rows, 1 with a note ("PSG won on penalties") |
| the three finals are the three BSD `final` events | D1 + the committed bundle | ids 206891, 225663, 206718, 3 of 3 |
| the id is not a general join | D1 `IN (135 ids)` | **7 of 135** |

## Corrections to my own drafts, found before the commit

1. The CC-CMD section first said a check "survived its mutation". None did; all 13 were caught on the first run, and the sentence is now what the records say.
2. "782 of 782 UEFA rows" had the wrong denominator; the table sums to 783 non-qualifying rows, 782 of them null.
3. The finals-handle CC-CMD first claimed no CC-CMD touches `bsd_event_id`; two do (lineups on game cards, which put `BsdEventId` on `Game`; and the next-goal reference, which carries the premise that the relay's join does not look at UEFA). It builds on them.

## Not verified, and what unblocks each (Rules 73, 74, 91)

1. **Finals** are not refused on real data (the note is the only handle and is null). Unblock: `docs/CC-CMD-2026-12-06-uefa-final-handle.md`.
2. **ESPN's standings during knockouts** keeping each club's finished league-phase row. Cannot be read before the knockout phase. The exact-count guard makes a false premise a named refusal and never a wrong number. Reminder `trig_01KGEt634UJKKMvopgozjBma` (2027-02-18T09:00Z, an estimate) asks for the owner's word before any ESPN-reading probe.
3. **Not seen on a deployed page.** Nothing is deployed from this commit; the laboratory's Pages build is not run here.
4. **Lab `verify` and the lab's full gate** were not run in this container (names below); the runner `verify` workflow is cited by run id in the commit's follow-up.

## HEAD progression

`12daa432` (origin/main on arrival) -> this commit (source, mutations, CC-CMDs and this entry paired).
