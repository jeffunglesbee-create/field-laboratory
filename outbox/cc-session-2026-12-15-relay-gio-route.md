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
