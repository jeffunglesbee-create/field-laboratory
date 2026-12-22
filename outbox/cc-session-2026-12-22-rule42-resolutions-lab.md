# Session 2026-12-22: the seven open decisions resolved under Rule 42 (the owner's delegation)

Owner, 2026-12-22, answering the table "Describe open decisions": "Mid game text is not a recap but should be kept. These items should be enhancing journalism not making it needlessly complicated. Rule 42 to resolve all of these."

How it was read: a delegation to resolve the seven open decisions, with a stated principle (mid-game text is kept, but is not typed as a recap) and a test (an item must improve what a reader is shown, without extra machinery). It is not seven separate rulings, and the resolution paragraph in `docs/CC-CMD-2026-08-23-finality-dimension.md` says so; the owner can reopen any item. Rule 42 here: stop fixing the same defect one writer at a time and look at what the system literally shows. The covering CC-CMD is the finality-dimension one (BUILD-ON-A); no new CC-CMD was filed.

HEAD at start: lab `d84887bf` (equal to `origin/main`). This commit changes the CC-CMD and adds this record; the code change is in field-relay-nba (its own session doc, `outbox/cc-session-2026-12-22-kv-capture-type-relay.md` there). Nothing is pushed.

## Probe block (Rule 87 and Rule 100; reads 2026-12-22)

| premise | the one command | result |
|---|---|---|
| mid-game recaps are copies of the live row | `field-archive` read-only SELECT: `kv_capture` `game_recap` rows joined to a `game_live` row of the same `game_id` with equal text | NBA 5 of 5, NHL 4 of 4 have an identical live twin; WC 41 rows have none |
| the KV sweep does the same | the same join over `source = 'kv_sweep'` | 0 of 119 rows have an identical live twin; not changed |
| only the queue consumer writes `brief:game:{id}` | every `put(` whose key names that prefix, in the relay's `src/` | one site, plus a separate `:failed` key |
| the A5 label rule decides what the card says in play | `src/BriefAge.fs` (read, owner ruling 2026-12-18) | label only past the next quarter-hour mark plus 4 minutes of slack, so a 6-to-14-minute brief carries none |
| comparator A already catches the known mislabels | `outbox/figure-window-per-day-20261221T2043Z.json` totals | 6 of 6 of the census's `GAME-LABELLED-SEASON` figures flagged by A |
| the brief-row-date verifier has been read since the deploy | `gh api` on the `drift-sentinel.yml` runs; ancestry of the date-fix commits in the deployed commit | the latest run is 2026-12-21T20:57Z, the deploy finished 2026-12-22T00:28Z, and the date-fix commits are ancestors of the deployed commit: there is no read after the deploy |

Coverage (Rule 91): the D1 reads cover every `kv_capture` and `kv_sweep` recap row in the table; the A3 read covers census days 2026-12-18..2026-12-20 (80 briefs, 270 figures) and the relay's 2,879 rows for those dates; the A4 read covers 20 of 34 final games; the A10 reads cover one slate day with denominators of 6 to 11. No rate is claimed beyond those.

## Resolutions

| # | decision | resolution | what it costs |
|---|---|---|---|
| 1 | mid-game text filed as a recap | built in the relay (local): the KV value carries the state at generation, the capture types by it | one field, one read, one check, one mutation harness |
| 2 | A10 card change | closed, no change | nothing; the census stays |
| 3 | A7 enforcement | closed at record only | nothing |
| 4 | A3 comparator B | not built; 8 figures to read | a read |
| 5 | A4 prompt change | not built | nothing |
| 6 | backfill of the 58 older NBA games | not done | nothing |
| 7 | R6 repair of about 95 NHL rows | as ruled, waits on the verifier and the owner's yes | one D1 write, later |

The reasons are in the CC-CMD paragraph; the one thing worth restating is the order of dependency: decision 1 removes the source of the six differing player figures that decision 5 would otherwise have tried to prompt around, and removes the copy that made R1's catch-up skip five NBA games.

## Not verified

- Decision 1 has not run on a deployed Worker; the relay's done condition is a query after the push and one slate night.
- The 8 `GAME-OK` figures flagged by comparator A were not read by hand (decision 4's open question).
- Decision 2's closing rests on the 2026-12-18 label ruling and on one slate day of census; a different cycle length would reopen it.
- The nine stored duplicate recap rows are untouched.

## Next step

The owner's yes to push the relay commit (it deploys the Worker) and this lab commit.
