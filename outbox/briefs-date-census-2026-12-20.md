# briefs.date against the game row's date: census of 2026-12-20

Read-only. Two D1 SELECTs on `field-archive` (id `cc49101c-0569-4d41-8e7a-be139cde4f26`), run through the Cloudflare D1 query tool on 2026-12-20, `changes: 0`, `changed_db: false`. Conditions: `game_recap` rows dated 2026-12-06 onward. The join is `briefs.game_id = regular_season_games.espn_event_id`, so it reaches the rows keyed by an ESPN event id and does not reach the NHL rows keyed `nhl:<NHLE id>`. `regular_season_games.date` is the archive's date for the game (the ET day for the six rows below, read against `start_time`).

Coverage (Rule 91): 507 `game_recap` rows. **Correction made the same day:** Query 1 counted JOIN ROWS (398), not briefs; a brief whose ESPN id meets two game rows is counted twice. Query 4 counts distinct briefs: 394 recaps join, 113 do not (108 keyed `nhl:`, 5 other, not read). Of the 108 `nhl:` rows, 70 were measured against api-web.nhle.com (`outbox/nhl-recap-date-check-2026-12-20.out.txt`: all 70 dated the ET day plus one) and 38 were not measured. Use Query 4, not Query 1, for the joined counts.

## Query 1: totals (join rows; superseded by Query 4 for the joined counts)

```sql
SELECT
 (SELECT COUNT(*) FROM briefs WHERE brief_type='game_recap' AND date >= '2026-12-06') AS recap_rows,
 (SELECT COUNT(*) FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id WHERE b.brief_type='game_recap' AND b.date >= '2026-12-06') AS recap_joined,
 (SELECT COUNT(*) FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id WHERE b.brief_type='game_recap' AND b.date >= '2026-12-06' AND b.date = g.date) AS joined_same_day,
 (SELECT COUNT(*) FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id WHERE b.brief_type='game_recap' AND b.date >= '2026-12-06' AND b.date > g.date) AS joined_later,
 (SELECT COUNT(*) FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id WHERE b.brief_type='game_recap' AND b.date >= '2026-12-06' AND b.date < g.date) AS joined_earlier,
 (SELECT COUNT(*) FROM briefs WHERE brief_type='game_recap' AND date >= '2026-12-06' AND game_id LIKE 'nhl:%') AS nhl_prefixed_rows
```

Result: `{"recap_rows":507,"recap_joined":398,"joined_same_day":392,"joined_later":6,"joined_earlier":0,"nhl_prefixed_rows":108}`

## Query 2: the rows dated later than their game row (`game_recap` and `game_live`, LIMIT 40, 6 rows returned, so the limit did not cut)

```sql
SELECT b.id, b.sport, b.brief_type, b.source, b.date AS brief_date, g.date AS game_date, substr(g.start_time,1,16) AS start_time, b.created_at, g.finalized_at
FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id
WHERE b.brief_type IN ('game_recap','game_live') AND b.date >= '2026-12-06' AND b.date > g.date
ORDER BY b.created_at LIMIT 40
```

| id | sport | brief_date | game_date | start_time | created_at | finalized_at |
|---|---|---|---|---|---|---|
| game_recap_nfl_401873105 | NFL | 2026-12-07 | 2026-12-06 | 2026-12-06T21:25 | 2026-12-07 00:31:19 | 2026-12-07 00:45:27 |
| game_recap_nba_401937079 | NBA | 2026-12-09 | 2026-12-08 | 2026-12-09T00:00 | 2026-12-09 02:30:46 | 2026-12-09 02:45:24 |
| game_recap_la liga_401882849 | La Liga | 2026-12-09 | 2026-10-10 | 2026-10-10T12:00 | 2026-12-09 20:46:05 | null |
| game_recap_nhl_401892905 | NHL | 2026-12-12 | 2026-12-11 | 2026-12-12T00:00 | 2026-12-12 02:46:16 | 2026-12-12 10:01:42 |
| game_recap_cfb_401874421 | CFB | 2026-12-13 | 2026-12-12 | 2026-12-12T17:00 | 2026-12-13 10:04:17 | 2026-12-13 10:00:24 |
| game_recap_nhl_401892957 | NHL | 2026-12-19 | 2026-12-18 | 2026-12-19T00:00 | 2026-12-19 02:46:24 | 2026-12-19 10:00:49 |

All six have `source` `cron` and `brief_type` `game_recap`. Five were created after 00:00Z on the day they carry (00:31Z to 10:04Z). The La Liga row is a join artifact, not a late-dated recap: Query 5 shows ESPN event 401882849 has two game rows (2026-10-10 and 2026-12-09) and the recap is dated 2026-12-09, its own day. Five rows are therefore later-dated, not six.

## Query 3: the completion-trigger recaps (`source = 'completion-trigger'`, joined, since 2026-12-06; 17 join rows, 14 distinct recaps: 11 NHL and 3 NBA, and the 3 NBA ids join two game rows each)

```sql
SELECT b.id, b.sport, b.date AS brief_date, g.date AS game_date, substr(g.start_time,1,16) AS start_time, b.created_at, g.finalized_at
FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id
WHERE b.brief_type = 'game_recap' AND b.source = 'completion-trigger' AND b.date >= '2026-12-06' ORDER BY b.created_at LIMIT 40
```

Every row has `brief_date` equal to `game_date`. `created_at` of the 14 distinct recaps: NHL 2026020476 12-06 22:38; NBA 401937096 12-06 22:53; NHL 2026020515 12-12 20:33; NHL 2026020514 12-12 20:44; NHL 2026020517 12-12 23:16; NHL 2026020516 12-12 23:24; NHL 2026020527 12-13 20:38; NBA 401910098 12-13 22:33; NBA 401910099 12-13 23:09; NHL 2026020531 12-14 21:47; NHL 2026020560 12-18 21:00; NHL 2026020567 12-19 19:42; NHL 2026020568 12-19 20:39; NHL 2026020569 12-19 23:16. That is 14 distinct recaps (11 NHL, 3 NBA). All were created between 19:42Z and 23:24Z, before 00:00Z.

## Query 4: distinct briefs (the counts to use)

```sql
SELECT COUNT(*) AS briefs_joined, SUM(same_day) AS same_day, SUM(later) AS later, SUM(earlier) AS earlier,
       SUM(game_rows > 1) AS briefs_with_2plus_game_rows,
       (SELECT COUNT(*) FROM briefs WHERE brief_type='game_recap' AND date >= '2026-12-06') AS recap_rows
FROM (SELECT b.id AS id, MAX(b.date = g.date) AS same_day, MAX(b.date > g.date) AS later, MAX(b.date < g.date) AS earlier, COUNT(*) AS game_rows
      FROM briefs b JOIN regular_season_games g ON b.game_id = g.espn_event_id
      WHERE b.brief_type='game_recap' AND b.date >= '2026-12-06' GROUP BY b.id)
```

Result: `{"briefs_joined":394,"same_day":389,"later":6,"earlier":0,"briefs_with_2plus_game_rows":4,"recap_rows":507}`. The flags are per brief and `MAX` over its game rows, so 389 + 6 is 395: one brief (the La Liga one, Query 5) is flagged both, because one of its two game rows has its own date and the other is dated earlier. So the later-dated count is 5, the same-day count 389 with that brief included.

## Query 5: the La Liga row

```sql
SELECT id, sport, date, substr(start_time,1,16) AS start_time, finalized_at FROM regular_season_games WHERE espn_event_id = '401882849' ORDER BY date
```

Result: `La Liga_2026-10-10_e401882849` (date 2026-10-10, start 2026-10-10T12:00, `finalized_at` null) and `La Liga_2026-12-09_e401882849` (date 2026-12-09, start 2026-12-09T19:00, `finalized_at` 2026-12-09 20:45:24). The recap `game_recap_la liga_401882849` is dated 2026-12-09 and created 2026-12-09 20:46:05. The stale 2026-10-10 row is a second archive row for the same ESPN event; it is a separate matter and not read further.

## Probe of the NHL scoreboard

`GET https://api-web.nhle.com/v1/scoreboard/now` (read 2026-12-20, one GET, no write): 11 days, 91 games, `startTimeUTC` present on 91 of 91 and `gameDate` beside it (for example game 2026020551: `startTimeUTC` 2026-12-18T00:00:00Z, `gameDate` 2026-12-17). `adaptNhle` (`src/index.js:1629`) maps `start: g?.startTimeUTC || ''` and drops `gameDate`.

Not established: whether a capture row written first by `/archive/game` explains the 389 same-day rows (it fits the NBA timestamps read earlier; no log was traced); the 38 unmeasured `nhl:` rows; the 5 unjoined non-NHL rows; the stale 2026-10-10 La Liga row.
