# 2026-12-15 — "serve field.gio.v1 from the relay": the relay already does, so the work is to make that route right

**The owner's two answers (2026-12-15):** (1) `context.brief` carries its type beside the text; (2) the client gets a `field.gio.v1` served from the relay.

## A premise I published and had not probed (Rule 100), corrected

I told the owner "nothing serves a `field.gio.v1`". That came from the earlier part of this session, not from a command. It is false: `field-relay-nba` has served `GET /v2/gio` since 2026-12-15 03:50Z
(`src/gio-v1.js`, commit `c58810e1`, `docs/CC-CMD-2026-12-14-v2-gio-route.md`, status BUILT and deployed, read live once on 2026-12-15 for `sport=nfl`). The search that would have shown it:
`grep -rli "gio" field-relay-nba/docs field-relay-nba/src` (BUILD-ON-A: search by content, route and function). Found by it today, before any code was written; nothing was built on the false premise.

## What the relay's route is

A second assembler beside `scripts/gio-lib.mjs`. The lab's reads three relay routes over HTTP; the relay's reads `handleV2Games`, then `ARCHIVE_DB` directly
(`regular_season_games WHERE espn_event_id = ?`, and `briefs WHERE game_id = <event id> ORDER BY updated_at DESC LIMIT 1`), then ESPN's summary.

## Read from D1 on 2026-12-15 (read-only; `pragma_table_info`, one SELECT), not from the relay's source

- `briefs` has `updated_at` (nullable), `game_id`, `brief_type`, `created_at`; `regular_season_games` has every column the route selects. The queries are valid.
- Event 401910098 has SIX brief rows: `game_brief` (game_id `NBA_2026-12-13_e401910098`, updated_at NULL, 510 chars), two `night_owl` (game_id `espn:401910098`), `game_recap`, `pre_game`, `game_live`
  (game_id `401910098`, updated 2026-12-14 02:35:48, 409 chars).
- `/context/game` (`findBriefs`: `game_id = ? OR id LIKE ?`, newest `created_at`, limit 5) serves five of them, newest first, and the lab's GIO took the `game_brief`.
- `/v2/gio`'s `briefs WHERE game_id = '401910098' ORDER BY updated_at DESC` can only see the three rows whose game_id is the bare event id, and the newest of those by `updated_at` is `game_live`:
  for a FINAL game, a live-game brief. That is a PREDICTION from the schema and the rows, not yet a reading of the deployed route; the capture workflow `.github/workflows/v2-gio-capture.yml` asks the Worker.
- So the two assemblers already disagree on which brief a game has, which is what a second copy does. The owner's answer 1 (type beside the text) is what lets a reader see the difference, and
  the fix for the disagreement is for `/v2/gio` to read the briefs the way `/context/game` does (the same `findBriefs`), not to keep two queries.

## Refutation of the prediction, stated before the read

Refuted if the deployed `/v2/gio` for event 401910098 serves `context.brief` equal to the 510-character `game_brief` text, or `context.brief` null. Confirmed if it serves the 409-character `game_live` text.

## Prediction vs reading (run 49518478301, `outbox/v2-gio-401910098-20261215T102625Z.{json,txt}`)

The refutation test written beforehand ("refuted if `/v2/gio` serves the 510-character `game_brief` or null") did not fire: the deployed route served a 409-character brief and no `briefType`.
Which ROW it came from is NOT established: the served text is stored under both `game_live_nba_401910098` and `game_recap_nba_401910098` (identical text, matched in D1). The route's query would pick
`game_live` (updated last); the payload cannot tell. The two routes of the relay disagreed (409 against 510 characters) for the same game, which is established.

## The owner's answers, built (field-relay-nba `135c502`, `6fc1e09`; jubilant-bassoon `4fb92d4`)

1. **Relay** (`src/gio-v1.js`, `src/index.js`, `scripts/check-gio-v1.mjs`, session doc `field-relay-nba/outbox/cc-session-2026-12-15-gio-brief-type.md`): `/v2/gio` reads briefs through `findBriefs`, serves `context.briefType`, no `note` fallback; B1 to B7 and M7 to M12, 12 of 12 mutations caught by their declared rows. `CONTRACTS.md` synced in both repos (identical on `origin/main`).
2. **Laboratory** (this commit): `gio-lib.mjs` carries `briefType` and drops the `note` fallback; **a correction of my own earlier work:** the scenario and entry I wrote this morning pinned `note` as the brief's fallback ("a game with no stored brief has its row's note as brief") without ever probing what `note` holds. D1 says it is an event or venue label
   (NBA 72 of 457 rows, 14 to 23 characters; `Frisco Football Classic`, `Rico Hoey -14`), so the pin defended a defect. The scenario is reversed and the entry is now `gio-brief-note-is-a-brief` (the fallback coming back is CAUGHT).
3. `check-gio-live.mjs`: `context.briefType` must be present, a string or null, and null whenever `context.brief` is not a text (a type with no text is not a thing). Five entries (`gio-check-context-missing-unchecked`, `gio-check-brief-type-missing-accepted`, `gio-check-brief-type-not-a-string-accepted`,
   `gio-check-brief-type-without-text-accepted`, `gio-check-null-brief-type-refused`): written before the self-test cases, all 5 SURVIVED (`outbox/gio-check-brieftype-mutation-before-2026-12-15.json`); with 6 cases added all 5 CAUGHT (`...-after-...json`).
   `gio-lib` entries for the type: 4 new (`gio-brief-type-not-served`, `gio-brief-type-without-a-brief`, `gio-brief-type-guessed`, `gio-brief-last-not-first`) and the two brief entries re-anchored, 6 of 6 caught (`outbox/gio-brief-mutation-after-2026-12-15.json`); `--anchors` 0 stale.
4. `.github/workflows/v2-gio-capture.yml` now runs the laboratory's checker on the relay-served body and reads `/context/game/<archiveId>` in the same run; it is red unless the object passes AND the two routes agree on the brief and its type.
   Dry run on the pre-deploy body (`outbox/v2-gio-401910098-20261215T102625Z.json`): the checker exits 1 (`context.briefType is missing`) and the comparison says `agree: false`, so both can fail.

## Done condition, and its state

`field-relay-nba` deploy run 49519220661 (head `135c502`) is the gate. Done when `gh api -X POST .../v2-gio-capture.yml/dispatches -f ref=main` produces an `outbox/v2-gio-401910098-*.txt` whose last lines read
`check-gio-live PASS` and `TWO ROUTES AGREE ON THE BRIEF: true`, with `context.briefType` `game_brief` and the 510-character brief. NOT yet run: the deploy had not finished when this section was written.

**MET, 2026-12-15 11:07Z.** Deploy 49519220661 finished `success` (197 of 197 steps). Run 49525786640 wrote `outbox/v2-gio-401910098-20261215T110713Z.{json,txt,context.json}`: HTTP 200, 1996 bytes, `context.brief` 510 characters, `context.briefType` `"game_brief"`, sources all `ok`,
`check-gio-live PASS`, `/context/game` `gameBriefs[0]` 510 characters of the same type, `TWO ROUTES AGREE ON THE BRIEF: true`. (Before: 409 characters, no `briefType`, `v2-gio-401910098-20261215T102625Z.txt`.)

**The consumer, built and read live the same day.** `jubilant-bassoon` `prototype.html` `renderPortalGio` now renders the served object (the client's own assembly, with the same `archive.briefs` and `note` defects this laboratory's assembler had, is gone). Its `prototype-gio-check` run 49528694106 (`live` job) opened the page against the deployed route for event 401910098:
the block showed `Brief · game brief`, the 510-character brief, `Barclays Center (Brooklyn, NY) · Indoor`, `Series: BOS leads series 2-0`, `Listed Injuries: 6` and `GIO v1 · slate: ok · context: ok · summary: ok` (8 of 8 rows; `outbox/prototype-gio-live-401910098-20261215T112424Z.txt` there; record `outbox/cc-session-2026-12-15-prototype-gio-from-relay.md` there).
Deployed the same day on the owner's "yes" (`deploy-gate.yml` run 49559516398 there, `success`); the site's `/prototype.html` is byte-identical to the repository page (`prototype-gio-check` run 49560762812, 5 of 5 rows). Nothing is open.
