# CC session, 2026-12-22: two `verify` jobs went VOID on the relay's moved league table

Found on the `verify` run for `90024b0e` (run 51136982864): the jobs `drama-backfill` and `client-soccer-reader` ended VOID with "the start of LEAGUES
(the cron table) occurs 0 times, not once". Every other check of the pushes it came with passed.

## Cause

The relay's `63e74561f` (2026-12-22, another session: one league table for the live hours and the dead hours) moved `const LEAGUES = [` out of
`handleJournalismCycle` to the top level of `src/index.js`. `scripts/check-backfill-soccer-labels.mjs` anchored on the two-space indent, and
`scripts/check-client-drama-sports.mjs` reads the table through the same anchor. The change pushed with that run does not touch `src/index.js`. The
previous `verify` run that passed (2026-12-21 22:13Z) is older than the relay's commit.

## Built

- The anchor is the table at column 0. The context-probe handler's second table is still indented and is still not read.
- The self-test fixtures and the mutation script's frozen text follow the new shape, with the same line numbers.

## Verified, against the relay's `main`

- `check-backfill-soccer-labels.mjs`: PASS, 19 of 19 soccer labels; `--self-test` 35 of 35; its mutation script 75 of 75 caught, 13 of 13
  declared-green mutants green.
- `check-client-drama-sports.mjs` against the client's and the relay's `main`: PASS; `--self-test` 39 of 39; its mutation script 72 of 72 caught,
  2 of 2 declared-green mutants green.
