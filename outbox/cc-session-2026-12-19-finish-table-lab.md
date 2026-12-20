# Session 2026-12-19 (laboratory): the ledger rows and the task 2 record for the relay's per-sport finish table

Scope: task 2 of `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md`, the lab half. The owner's words: "A1, b please", chosen from the three options for the A1 detector decision ((a) read the NBA evening first, (b) a per-sport finish table in the relay, (c) keep recording and stop refusing). The covering CC-CMD is that one (BUILD-ON-A): no new CC-CMD was filed, and the ruling is written into its "Decisions for the owner" section. The code is relay work and is recorded in `outbox/cc-session-2026-12-19-finish-table-a1b-relay.md` in `field-relay-nba`. Nothing in this repository changes behaviour: this commit is documents only.

## What changed

- The ledger of sentences read grew by eleven rows, L-009 to L-019, each with its stored source and its reading today. Eight rows (L-009 to L-014, L-016, L-019) are copied verbatim from the relay's check, which holds the stored text; L-015, L-017 and L-018 were read from `field-archive` (`briefs`, read-only `SELECT`, 2026-12-19) because the relay session had their quotes but not their row ids. L-018 is `game_live_mls_401933721`, date 2026-11-28; L-015 is `game_live_nhl_401879414`, date 2026-09-26; L-017 is `game_live_serie a_401874996`, date 2026-12-18.
- Task 2 is rewritten from "NOT BUILT, needs the owner's decision" to "BUILT LOCALLY 2026-12-19, push held; done artifact NOT yet met", with the three table rows, the era number, the check and harness counts, what is not built and the unblock. The status line says the same in one sentence.
- "Decisions for the owner": the A1 entry now records the ruling (b) and why (a) does not bear on it (basketball has no row) and what (c) would cost to take (one line, `refuseLive`).
- "What this does not establish": the first bullet no longer says nothing has been built, and a bullet was added for the stored rows that move under the shipped patterns.

## Two readings the ledger carries that run against the table, and are labelled so

- L-015 reads `agrees` today. The row fires on it and the verdict does not move, so it is recorded as read and not as a false positive. A count of "false positives found" that included it would be eleven; the count is ten.
- L-019 is a finished game's recap that contains the football row's phrase. It is the control that shows the row costs a finished game nothing when a result cue (`beat Navy 27-24`) is beside it.

## Verified, with the artifact

- `node scripts/cc-cmd-status-check.mjs`: PASS, 5 of 5 checks, run 2026-12-19 after the edit (the Status line keeps the closed vocabulary; no document is open at the top and closed further down).
- Every quoted sentence in rows L-009 to L-019 was compared with its source: eight against the relay check's stored table, three against the three `briefs` reads named above.

## The stock read (added after the owner's "run step 1", 2026-12-19 22:43Z)

The relay's `outbox/finish-table-stock-scan-2026-12-19.mjs` read every stored `game_live` (4,672 of 4,672) and `game_recap` (5,574 of 5,574) brief through the shipped table: a row fires on 8 of 10,246, all 8 already ledger sentences, and the live reading moves on 6. The CC-CMD's task 2 and task 4 entries carry the numbers. Two consequences are written there: the done artifact's "20 per class" cannot be met from the stock (3, 4 and 1 candidates, all read), which the owner resolved on 2026-12-20 ("Yes, reword it"; the new wording is in the CC-CMD's task 2), and the football row has no stored `game_live` row, only `live_check_records` id 82 and a quoted fragment.

## Not verified, each with its unblock (Rule 74)

- The table in production. Blocked by the relay push, which deploys the Worker. Unblocked by the owner's yes to that push and a green deploy; the reads are listed in the relay session doc.
- Seeing a table hit at write time. The task 2 done artifact was reworded on the owner's yes of 2026-12-20 (every stock row read by hand, plus each new row read as it appears; met on the stock at the scan of 2026-12-20 00:50Z); a hit overwritten before a scan runs, or a draft the table hides, is not seen without a column or a retained draft on `live_check_records` (a D1 schema change, the owner's call, still open).
- The earlier-game marker (L-017, L-018) is a ledger sentence and is not built; it enters the table only after the task 4 read says how many real final cues it would hide.

## Order of the pushes, when the owner says yes (one yes per push)

The relay first (it carries the code and deploys), then this repository, cherry-picked onto `origin/main` without `68c6399c`, the sentinel promotion that waits for the 2026-12-20 07:00Z read and its own yes. The relay half is done: pushed on two yeses (`64641c759`..`a9b60cfb5`, then `4f8c94590` and `837da4b65`) and deployed (Deploy RELAY Worker run 50556592837, Repo guards run 50556592987, both green; the deploy step finished 2026-12-20 00:44Z). This repository's five commits (`d8ecfbbd`..`41403483`) were pushed on a third yes and read green (verify run 50562056117, guards run 50562056235); `89edad26`, the sentinel promotion, is the only commit still local.

## Read after the relay deploy, 2026-12-20 00:50Z

1. Refused rows on production: `GET /quality/live-checks?outcome=refused&limit=50` answers `total` 1, record 13 (EFL League Two, recorded 2026-12-19 16:46Z, before the deploy), draft "holds a 1-1 draw". The deployed module reads that draft `calls-a-live-game-final` without the sport and `no-clear-reading` with it (`finish.applied` `soccer-holds-a-draw`). No refusal has been recorded since the deploy. Coverage: 1 of 1 refused row read.
2. Stock scan re-run (`outbox/finish-table-stock-scan-2026-12-19.mjs` in the relay, exit 0): the table fires on 8 of 10,251 stored rows, the control of 8 known rows held (missing 0, read differently 0, rows outside the ledger 0).
3. Served-brief read for nba, nhl and cfb: NOT JUDGED, 0 live games each at 00:51Z (exit 2). It proves nothing about the table.

Not read: the table's effect on a new draft (needs a game in play whose draft uses one of the three phrases); a hidden phrase records as clean with no draft text, so a table hit is not visible in the feed until `live_check_records` gains a column or a retained draft, a D1 schema change that is the owner's call. The relay's session doc reads 2 and 3 wait for a live soccer, football or hockey game.

