# 2026-12-27: the NHL name join stays, and `LiveFeed.fs` now says why

Owner, 2026-12-27: "Keep join, fix docs". This commit changes comments in `src/LiveFeed.fs` and nothing else in `src/`.

## What the CC-CMD asked, and what measured against it

`field-relay-nba` `docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md` ended with: the relay serves `espnEventId` on NHL games, then "the stand-in in `src/LiveFeed.fs` is deleted in a field-laboratory commit".

The relay half is done and live (relay `62488445`, deploy run 52124114208; read live 2026-12-27 15:28Z: 43 of 50 NHL slate games over six dates carry the id, each equal to ESPN's own, `outbox/nhl-slate-espn-id-live-probe-2026-12-27.out` there). `readingFor` already joins by id first, so those cards need no name join.

The deletion would not have been safe. Measured 2026-12-27 (D1 read of the relay's archive, `postseason_games`, conditions: the completed 2026 playoffs): 15 NHL rows, 2026-05-17 to 2026-06-15, ids `nhl-east-semis-2026-g7` and `scf_2026_g6` style; 0 carry `espn_event_id`, 0 an empty string, 3 carry a `start_time`. The card decodes `espn_event_id` with `get.Optional.Field`, so an NHL playoff card has `EspnEventId = None`, and `Program.fs` puts `payload.Regular @ payload.Postseason` on the page. For such a card the name join is the ONLY join, and the relay's slate cannot give it an id (there is none in the archive to attach). Restricting the join to AFLW would have turned those cards from a live reading into `live score unavailable`, and the same for any regular-season game the relay finds no verified twin for (ambiguous, start mismatch, archive read failing).

The premise "the join is a stand-in that the id replaces" was refuted by one query. Before the owner's question the CC-CMD's own open section framed AFLW as the only id-less domain; the playoff rows were not read until then.

## What changed

Three comment sites in `src/LiveFeed.fs`: the NHL paragraph (it said the NHL feed carries no id and that the join is "retired when the relay serves `espnEventId`"), the `EspnEventId` field note, and `readingFor`'s doc line. No code.

## What was verified, and what was not

- Every changed line is a comment (0 non-comment lines in `git diff -U0`).
- `dotnet fable` before and after, generated JavaScript compared: identical except one JSDoc line (the doc comment of `readingFor`, which Fable emits); the cracked project file differs only by output directory. No F# warning.
- Behaviour that stays is pinned by existing suite rows, unchanged: `src/Suite.fs` 5936 (a card with no ESPN id is still joined by its two club names) and 5984 (a real NHL game in play, 2026-11-22, no `espnEventId` in its body, joined by its two club names).
- NOT observed: a live card read from an NHL playoff row (none exists in December). That follows from the code and the rows above, not from a capture.
- Laboratory gate, `node scripts/confidence.mjs` on the tree with this edit (HEAD `891192a3`, tree dirty): the 15 rows before the mutation row passed (build clean with zero F#/NuGet warnings, decoders, render checks, doc claims compiler-verified, harness refuses a check with no counterexample, outbox pairing, ...). The mutation row was NOT run to the end here: in a local run it executes the whole table in-process (2,841 entries, each with a rebuild; CI shards it, `verify-full.yml`), and I stopped my own run after about 21 minutes by process id, healed the stranded marker with the documented `--heal`, and restored the three tracked files the run had rewritten (`docs/confidence-log.jsonl`, `outbox/metrics-tab-latest.png`, `outbox/mutation-baseline-latest.json`). The full conjunction is therefore the runner's to give, after the push.
- What I ran in its place: `node scripts/mutation-check.mjs --anchors` (2,838 of 2,841 anchors checked, 0 stale) and the 40 mutations that target `src/LiveFeed.fs`, by `--ids`: 41 of 41 checks passed, 0 survived, baseline 2 of 2 expectations passing. A first run of the same 40 was void: its baseline failed because this container has no page server on :8080 and `live-score-render-check.mjs` takes its browser from `PW_CHROMIUM`; with `node scripts/serve.mjs` up and `PW_CHROMIUM=/opt/pw-browsers/chromium` that render check passes 106 of 106 and the baseline is clean.
- `dotnet fable` before and after on this repo: no warning; `LiveFeed.js` identical with comments stripped (it differs by the one JSDoc line); the cracked project file differs by output directory.

## Correction, later 2026-12-27 (the owner asked "What do playoff rows from April-June 2026 look like?")

"The name join is the ONLY join for an NHL playoff card, and the relay's slate cannot give it an id" (above, and in the comment this commit's predecessor wrote from it) overreached. What the archive shows (D1 read 2026-12-27, `field-archive`):

- The 15 NHL playoff rows of 2026 sit in `postseason_games` only, ids `nhl-east-semis-2026-g6` to `scf_2026_g6`, all created 2026-06-15 (9 at 15:47:51, the 6 Cup Final rows at 20:30:29). `espn_event_id` is null on all 15, `start_time` set on 3, scores null on 2. There is no NHL row in `regular_season_games` between 2026-03-15 and 2026-09-19: the ESPN-keyed writer (`NHL_<date>_e<id>`) made its first NHL row on 2026-09-19 10:01:45. So those rows predate the writer.
- After the writer began, playoff games were written by it, not hand-seeded: MLB's playoff game of 2026-10-14 (ESPN scoreboard `season.type` 3, series type `playoff`) is `MLB_2026-10-14_e401908032` in `regular_season_games`, with its ESPN id and `start_time`, and there is no `postseason_games` row for that date. MLB's October rows (33) and WNBA's (20) are all ESPN-keyed.
- So a 2027 NHL playoff game will probably carry an ESPN id, and the slate's lookup (which reads `regular_season_games`) would then give it one. NOT observed for the NHL.

The decision stands, on narrower ground: the join stays because AFLW has no id by design, because a card from a row with no `espn_event_id` (the shape of the 2026 NHL playoff rows) has nothing else to join on, and because a game the relay finds no verified twin for (ambiguous, start mismatch, archive read failing) carries no key. The comment in `src/LiveFeed.fs` now says exactly this (comment-only again: the generated JavaScript is identical with comments stripped, no F# warning).
