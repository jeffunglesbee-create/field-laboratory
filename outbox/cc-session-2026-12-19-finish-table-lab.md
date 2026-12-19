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

## Not verified, each with its unblock (Rule 74)

- The table in production. Blocked by the relay push, which deploys the Worker. Unblocked by the owner's yes to that push and a green deploy; the reads are listed in the relay session doc.
- The task 2 done artifact, a hand-read sample of 20 final-calling texts per class written while the game was not final. It needs the population task 4 produces (a runner read of the stock, or an `espn_event_id` index, which is a D1 schema change and the owner's call).
- The earlier-game marker (L-017, L-018) is a ledger sentence and is not built; it enters the table only after the task 4 read says how many real final cues it would hide.

## Order of the pushes, when the owner says yes (one yes per push)

The relay first (it carries the code and deploys), then this repository, cherry-picked onto `origin/main` without `68c6399c`, the sentinel promotion that waits for the 2026-12-20 07:00Z read and its own yes. Nothing here is pushed.
