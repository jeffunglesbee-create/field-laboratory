# GIO source recon probe (2026-12-15)

Lab half of Phase 1 of the "GIO Source Resilience and Sport-Independent Game Identity" handoff. The findings document is
`field-relay-nba` `outbox/cc-session-2026-12-15-gio-source-resilience-findings.md`; this entry records the probe it cites.

## What was added

- `scripts/probe-gio-source-recon.mjs` (new, reads only, no write path into any repository other than its own outbox evidence).
- `.github/workflows/gio-source-recon-probe.yml` (new, dispatch only, no schedule; checks out the relay's `main` into `.relay-src` the way `client-soccer-reader-comparison.yml` does).

## What it reads (from a runner; this sandbox reaches none of the three hosts)

1. NHL gamecenter `landing`, `boxscore`, `play-by-play`, `right-rail` for the latest final, the one before it and the earliest open game in the relay's NHL slate, through the relay's `/nhl/*` proxy (the Worker's egress) and directly from `api-web.nhle.com` (a runner's). Each body is reduced to a key-path inventory; a nonexistent game id is the negative control.
2. The relay's NHL slate and ESPN's NHL scoreboard for the last eight dates and today, joined by home+away abbreviation, by home+away diacritic-folded full name and by home+away nickname, counted as unique / ambiguous / none, with the abbreviations that exist on one side only printed. A home/away-swapped copy is the negative control.
3. BSD events by date (relay cache) for the last three days: the field names of the event row and whether any carries a venue name.
4. The relay's own `src/bsd-game-join.js` (imported from the checkout, not copied) applied to every soccer slate game of the last three dates, and the archive's stored `bsd_event_id` for the same games set beside it.
5. The relay's read-only `/archive/date/<d>` for the same nine dates: each NHL slate game's two archive twins (the row whose `espn_event_id` column holds the NHL game id, and the ESPN-keyed row matched on the archive date and on the full name ending with the row's nickname), checked against ESPN's own scoreboard as an independent reading.
6. What `GET /v2/gio` serves today for the same three NHL games, asked by the slate id (the route already matches `g.id === event`): the baseline the later phases are measured against.

## Verified in the sandbox

- Self-test: 24 of 24 rows pass.
- Mutation pass (Rule 90): thirteen breaks applied to a copy, each turned the self-test red on the row meant to catch it (ambiguous join takes the first twin: S9; folding off: S5; nickname takes the first word: S6; depth cut silent: S2; null read as present: S4; abbreviation join order-free: S10; archive twin ignores the date: S18; endsWith read as startsWith: S16 S17 S19; ambiguous archive twin takes the first: S19; sport filter dropped: S22; NHL-id row also read as a nickname twin: S16 S17 S20; visitor unchecked: S23; minute rounding instead of truncation: S24). Two broke nothing at first (visitor unchecked, seconds kept): the rows S23 and S24 were added and the same two breaks then went red. Each anchor matched exactly once.

## Not yet verified

Nothing in the probe has run against the network. The first live run is the next step, its evidence lands in this repository's `outbox/gio-source-recon-<stamp>.{json,txt}`, and the relay findings document cites the numbers that run prints and no others.

## Done condition

`outbox/gio-source-recon-<stamp>.txt` exists with the line `controls held` and a `C.`/`D.` coverage line naming the dates, games and BSD events actually read.
