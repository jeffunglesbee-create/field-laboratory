# Session 2026-12-26 — the drama backfill proof covers NHL, NFL and college football

Owner: "Yes, push, and cover nhl, nfl, and college football too". Local when written; nothing pushed, nothing written to any database.

## Proof (the script under test is the relay's `scripts/drama-backfill.mjs`)
- `scripts/check-drama-backfill.py`: hockey and football scenarios; 200 of 200 checks in 15 scenarios.
- `scripts/mutate-drama-backfill.py`: 105 of 105 mutations caught (101 backfill, 4 reset).
- `scripts/probe-client-soccer-reader.mjs`: its unsupported-sport canary is CFL now that NHL is read.

The unsupported-sport examples moved from NHL to CFL (and UFL).

## Found by running the reader on all 1,879 stored zeros, then added to the proof before the fix
- A hockey shootout with every scored attempt listed overshot the final.
- Football's running score on a play is unreliable, so each play's score comes from the scoring-play list.
- Two mutations first survived (no away shootout winner case, nothing after a second-overtime goal); the cases were added.

## Order for pushing
The relay goes first: these checks run against the relay's `main`, so pushed ahead of it they fail.

Relay record: `field-relay-nba/outbox/cc-session-2026-12-26-drama-nhl-nfl-cfb.md`.
