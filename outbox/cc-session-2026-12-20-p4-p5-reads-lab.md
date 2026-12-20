# Session 2026-12-20: premises P4 and P5 of the finality CC-CMD, read

Scope: read-only. Every request was a GET to the relay, ESPN's public scoreboard, or a local script. Nothing was pushed or dispatched, no D1 row was written, no workflow was started. Asked by the owner: "Can p4 and p5 run now so the information is in place?" Both premises are in `docs/CC-CMD-2026-08-23-finality-dimension.md` (P4 and P5 under the premises list; A4 is gated on P4 and A9 on P5). Both were marked "Not tested" before this session.

Clock at the first read: 2026-12-20 05:44Z (00:44 ET). Files: `outbox/p4-p5-reads-2026-12-20/` (scripts, outputs, the NHL transition capture).

## P5, "the record in the prompt context at final is the pre-game record": not so at the recap (2 of 2 NBA recap prompts read)

Three reads, each with its own coverage.

1. **A transition caught live (NHL, one game).** ESPN event 401892969, San Jose at Vancouver, polled every 20 seconds from 05:45:33Z to 05:52:28Z (21 rows, `p5-nhl-transition-vancouver-sanjose.jsonl`; the poller was stopped by its process id before its own end, so it has no DONE line). The team records in ESPN's scoreboard changed from `overall` (type `total`) VAN 7-28-2, SJ 17-18-3 to `YTD` (type `ytd`) VAN 7-29-2, SJ 18-18-3 **between 05:47:58Z and 05:48:19Z, while the clock still read "End of 3rd"** and the state was still `in`; the state first read `post` at 05:48:40Z. The record turns post-game when the result is settled, before the game is marked final. Resolution: the 20-second poll. One game, one sport; no NBA game was in play to catch.
2. **The same type change, executed through the relay's own code.** `buildGameLine` (`src/game-line.js`, whose `recordSummary` looks for a record of type `total`) run on the saved in-game and final snapshots of that game: in play the line reads "Sharks (17-18-3 season, 7-11-2 road) 2 @ Canucks (7-28-2 season, 2-14-0 home) 1"; at final it reads "Sharks (8-11-2 road) 2 @ Canucks (2-15-0 home) 1": **the season record is dropped from the line once ESPN's NHL type becomes `ytd`**. For NBA the final-state type is still `total` (8 of 8 competitors on the 2026-12-19 NBA scoreboard; 20 of 20 on the 2026-12-20 pre-game board). Whether the dropped season record reaches an NHL prompt was NOT read: the three stored NHL recap prompts looked at (`nhl-final` site, `nhl:2026020567`, `nhl:2026020568`, `nhl:2026020575`) contain no "(W-L-OTL season" text at all, so that path does not use this line; no stored NHL cron-game prompt for a final game was read.
3. **NBA, from the stored prompts** (`GET /quality/prompt-records?game_id=<id>&full=1`; the route's rows start 2026-12-19 21:39Z). The four NBA finals of 2026-12-19: **the last in-progress prompt carries the pre-game record on 4 of 4; the final recap prompt carries the post-game record on 2 of 2 that have one** (CHA-POR: 9-17 and 16-11 before, 9-18 and 17-11 in the recap, and ESPN after the final says 9-18 and 17-11; ATL-ORL: 16-10 and 14-12 before, 17-10 and 14-13 in the recap, ESPN after 17-10 and 14-13). Two games, DAL-CHI and DEN-LAL, have no recap prompt record as of 05:53Z; why is not read here. The 12 NBA finals of 2026-12-18 predate the route: no prompt records, not read. Home and road splits move in the recap prompt as well (POR 9-5 road to 10-5; CHA 7-8 home to 7-9).

**What it settles.** P5's question was whether G4 (a finished brief saying Indiana "improved to 12-15 at home") is a double count by the model or a stale record in the data. The record in the recap prompt is not stale; it is the post-game record, and the prompt does not say so. A model that treats it as the pre-game record and adds the result produces exactly G4's pattern. What it does NOT show: that this happened in G4 (that prompt was not stored), or how often a model does it. A claim scan over the served briefs found 1 sentence of the form "improved to / fell to W-L" among 33 final games of 2026-12-18 and 2026-12-19, and that one ("falls to 0-1") is a head-to-head series record, not a season record (`p5-record-claims-output.txt`; the claim search runs before ESPN's abbreviations are matched, so the 33 are all searched). So the rule A9 asks for ("a record after improved to or fell to must equal the context record, which at final is post-game") has 0 live true hits in this window.

## P4, "the GIO already holds the figures the briefs cite, with their windows": NOT as stated

Read: every final NBA and NHL game on 2026-12-18 and 2026-12-19 (33 of 33 final; the GIO answered 33; 33 carry a brief). The brief is the one the GIO itself serves (`context.brief`). Figures are pulled out of the prose and each is looked up in the GIO's structural fields (scores, linescores, records, leaders, market, series summary, injury counts); ids, dates, venue and provenance are never evidence, and the brief is never its own evidence.

| 170 figures in 33 briefs | n | share |
|---|---|---|
| in the GIO as a value | 47 | 28% |
| arithmetic over the final score (a margin or a total) | 18 | 11% |
| not judged (a one-digit count or a small pair matches by accident) | 26 | 15% |
| absent from the GIO | 79 | 46% |

By brief type: night_owl 21 briefs, 136 figures, 60 absent; game_live 4 briefs, 21 figures, 15 absent; game_recap 7 briefs, 9 figures, 2 absent; pre_game 1 brief, 4 figures, 2 absent. By sport: NBA 16 briefs, 107 figures, 46 absent; NHL 17 briefs, 63 figures, 33 absent.

What is absent, read from the printed sentences (`p4-gio-figures-output.txt`, every absent figure with its sentence): team defensive ratings and their gap to the league average (NBA night_owl), team shooting percentages, player stat lines beyond the six leaders, NHL save percentages, shot counts, faceoff shares and power-play percentages, and live-clock scores in briefs that describe a state the game has left. What is found: final-score pairs, period scores, margins, leader values and series records.

**Limits, stated where the number is read (Rule 91).** The in-GIO count is an upper bound: a score pair and a margin are the same quantity by construction, but an integer or decimal counted as "in the GIO" is a number-equals-number match that was hand-checked on the 64 found-or-arithmetic figures of the first 32 games (the 33rd, the SJ-VAN game, finished during the session) and found to be right for pairs, margins and the named leaders, and not checked quantity by quantity for every integer (a "24 assists" matched a 24 somewhere in the leaders). The "windows" half of P4 ("with their windows") was not read; it needs a hand reading of the absent and found sentences for a "this season" or "in the game" label. Only NBA and NHL; only two dates; not 20 games chosen as A4 asks (33 finals were read, which is the A4 artifact's N, but they are not "tonight's" games).

**One finding made while reading, not diagnosed:** 4 of the 33 final games serve a `game_live` brief as the GIO's brief: HOU at MEM, LAL at MIN, SAC at NO and CHI at SA, all 2026-12-18 NBA. Their text describes the third quarter ("Houston holds an 86-66 lead over Memphis with 4:59 remaining in the third quarter"), for games that finished. Verify: `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=nba&date=2026-12-18&event=espn:401910140"` answers `state` `final` and `context.briefType` `game_live`. Why no recap replaced it, and whether `findBriefs` is choosing it over a recap that exists, was not read. It is the stale-scoreline case A5 and A10 are about, on the page a client reads after the game.

## Checks on the reads (Rule 90)

The P4 lookup has a self-test run before every read (a figure the GIO holds, a margin, an invented "47-3", a small pair that must be "not judged", an id or date digit that must not count, the brief that must not count as its own evidence, an empty GIO that must find nothing). It was broken on purpose four ways: ids counted as evidence, a small pair counted as found, the brief used as its own evidence, margins never derived. **Two of the four were NOT caught at first** (the id control used a number that could not collide, and there was no control for the brief); both controls were rewritten, and the four breaks were rerun: 4 of 4 red, the clean script green. The P5 scripts are one-shot reads with no assertion of their own; their output is the artifact and its counts are printed beside each result.

## Not done, and why

- A4's own done artifact ("for 20 tonight games the share of cited figures found in the GIO") is answered here for 33 finals of two days; the call on whether P4 "holds" for A4 ("only if it holds") is the owner's. It holds for scores, margins, period scores and leader values; it does not for the figures that make up about half of the cited ones.
- Nothing was built for A8 or A9 from these reads; A9's rule is now specified by P5 (above), unbuilt.
- The NBA transition (record flips at the decisive moment, as in NHL) was not caught; the stored prompts show the same ordering at 15-minute resolution (pre-game record in the last live prompt, post-game record in the recap).

## Re-running, so the numbers can accrue (Rule 87)

- P4: `NODE_USE_ENV_PROXY=1 node outbox/p4-p5-reads-2026-12-20/p4-gio-figures.mjs 2026-12-20,2026-12-21 --json out.json` (the self-test runs first and exits 1 if red).
- P5 prompts: `NODE_USE_ENV_PROXY=1 node outbox/p4-p5-reads-2026-12-20/p5-quant.mjs 2026-12-20,2026-12-21` (reads every final NBA game of those dates against ESPN; the route has rows from 2026-12-19, so the sample grows daily).
- P5 transition for any game in play: `NODE_USE_ENV_PROXY=1 node outbox/p4-p5-reads-2026-12-20/poll-p5.mjs <ESPN event id> <YYYYMMDD> <basketball/nba|hockey/nhl> <minutes>`.
