# CC-CMD 2026-12-06: a handle for the UEFA final, so the knockout leg line can refuse it

**Status: OPEN (filed 2026-12-06 with the knockout leg build; nothing below is built).**

**Filed because** `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` ("Built 2026-12-06 (late)", item 1) built the knockout leg line under the `uefa-knockout-leg-v1` BUILD verdict, and the verdict covered the legs of two-legged ties only: the three 2025-26 finals were reported apart (n 3, not gated). The card can refuse a final only through the card's `note`, and that is null on 782 of the 783 non-qualifying UEFA archive rows since 2025-09-01. A 2026-27 final would be priced like a leg, with a home edge on neutral ground. Rule 87.4: out-of-scope work gets its own CC-CMD, filed before the first one closes.

**BUILD-ON-A (searched by content, 2026-12-06):** `grep -ln "bsd_event_id" docs/*.md` named `CC-CMD-2026-10-27-lineups-on-game-cards.md` (DONE 2026-10-28; it put `BsdEventId: string option` on the F# `Game`, `src/Desk.fs:894`, decoded from the relay's `bsd_event_id`), `CC-CMD-2026-11-23-bsd-next-goal-independent-reference.md` (its premise that the relay's BSD join does not look at the UEFA competitions, a premise read from source and not a measurement), and the UEFA CC-CMD; none carries a stage onto a card, and none is undone here: this builds on the first two. The owner's holds this work must not undo: "Not in scope" in the UEFA CC-CMD (a final is still out of scope; this CC-CMD keeps it out, it does not lift it), the pull-only ruling (`check:forecast-pull-only`), LAB-FIRST-A (built here, then ported), and the BSD data licence being a human's question (Rule 45).

## Probe block (all run 2026-12-06; read-only; the numbers are the spec)

| fact | command | result |
|---|---|---|
| BSD events carry a stage, and `final` is its own word | `node -e` over `data/uefa-knockout-bsd-2025-26.json`, counting `stage` | playoff-round 48, round-of-16 48, quarterfinals 24, semifinals 12, final 3 (135 events) |
| the archive rows of the three finals carry the BSD event id of the three `final` events | D1 `ARCHIVE_DB`: `SELECT ... FROM regular_season_games WHERE league LIKE 'UEFA%' AND date IN ('2026-05-20','2026-05-27','2026-05-30')`, ids compared with the bundle | 206891, 225663, 206718: 3 of 3 equal the three `stage: final` events |
| but the id is NOT a general join | D1: `COUNT(*) ... WHERE bsd_event_id IN (<the 135 ids>)` | **7 of 135** knockout events have an archive row carrying their id (the three finals and four others) |
| archive coverage of the id overall | D1 `GROUP BY league`, `date >= '2025-09-01'` | `bsd_event_id` on 93 of 279 Champions League rows, 72 of 224 Conference, 93 of 279 Europa; no UEFA row in any league carries `home_team_id`, `away_team_id` or `phase` |
| the card's feed has no stage | `test/fixtures/schedule-uefa.champions.json` keys; the relay game row's keys | schedule fixture: `id, date, completed, homeId, awayId`; game row: no stage, `phase` null on every UEFA row |

So a final is knowable from BSD (a clean `final` stage) and from three archive rows by id, and not from anything the card path reads today. A rule that guesses a final from a date or a stadium would be a convention invented from one season (Rule 62); this CC-CMD does not take that route.

## Done condition (artifact, Rule 89)

A UEFA card for a match whose BSD event has `stage: final` prints `no forecast: knockout match outside the two-leg rule ...` (`data-forecast="knockout-tie"`), and a card for a leg (`round-of-16` ... `semifinals`) still prints a number. The artifact is `outbox/uefa-final-handle-<date>.json`: for each of the 135 events of `data/uefa-knockout-bsd-2025-26.json`, the card's `data-forecast` against its stage, with the count of events whose card could not be given a stage at all (the denominator is printed in the same breath as the result, Rule 91).

## Tasks

1. **Measure which handle reaches a card.** Decide, from a measurement and not a choice, how a card gets its stage: (a) `Game.BsdEventId`, which the card already has, looked up in a BSD events read by date (`GET /bsd/events/by-date`), (b) a field the relay adds to the game row (Rule 60: the relay owns the contract; a relay change is its own CC-CMD in `field-relay-nba`, planned atomically with the client change, Rule 70), (c) a stage on `/uefa/schedule/:slug`. Task 1's artifact is the coverage of each: of the 135 events, how many a card could be given a stage for. (a) is 7 of 135 on the archive as measured above, which is why the choice is not made here.
2. **Build the handle in the laboratory (LAB-FIRST-A)**, then the refusal: `CardForecast.decide` refuses a stage `final` with `KnockoutTie`; where no stage can be read for a knockout-shaped pair (both clubs on the finished table), say so by name rather than pricing it.
3. **Mutations (Rule 90):** a final that is priced, a stage word matched by substring (`semifinals` contains `final`), and an unread stage that defaults to a leg.
4. **Port to field-tonight** and run its 14-row gate with `--record`.
5. **Outbox manifest** (last): commit, `verify` run id, the artifact above.

## Blocked by, and unblocked when

Blocked by: the choice of handle (Task 1), which needs the relay's current game rows for a knockout card and none exists until the knockout phase of 2026-27 starts. Unblocked when: (a) can be measured now from the committed bundle and D1 (its 7 of 135 is the measurement); (b) and (c) need a relay contract change, and (c)'s knockout-phase shape cannot be read until a knockout fixture exists on the route. Verify the unblock: `node -e` over the bundle for the stage counts above, and the D1 count of 7 of 135 for (a).

## Not in scope

Lifting the final from "Not in scope" (this makes the card refuse it, not price it); a line for who advances; the Knockouts bracket view; any licence assessment of BSD data (Rule 45: flagged for a human).
