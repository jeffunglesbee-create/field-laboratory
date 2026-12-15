# Session 2026-12-15: the GIO breadth sweep (built and run)

Session doc (Rule 67). Spec: `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`, section 4. Owner's order for this step, 2026-12-15: "Yes, run the breadth sweep" and, after the first interruption, "Yes, resume the sweep".

## HEAD progression
Start: `d3d8b45f` (lab main). This commit: the sweep, its workflow and the two documents. The live run and its evidence commit come after the push.

## Probed before writing (each from the source, not from memory)
| fact | command | result |
|---|---|---|
| the sports the relay serves | script over `field-relay-nba/src/index.js` lines 1486-1594 at `a90f941` | 31 slugs, all at indent 4 |
| the slate shape and state values | `jubilant-bassoon/outbox/fixture-nba-board-20261031.json` body, and `state` assignments in the relay adapters | `{sport,date,games,count,source,ts}`; states `pre`, `live`, `final` (`in` is mapped to `live`) |
| what `handleV2Games` calls | outbound calls in `src/index.js:4840-4990` | ESPN and KV; no Odds API call, so the sweep costs no credits (Rule 78) |
| the two assemblers' shape | `assembleGioV1` and `assembleGio` run on the same empty game | the same 33 key paths |

## Verified here
- `--self-test`: 13 of 13 rows against a mocked relay (8 sports built to hit each branch, 57 requests).
- `--mutate` (Rule 90): 11 of 11 mutants turned exactly the declared rows red. The first run caught one wrong declaration of mine: with `BACK_DAYS = 1`, sport `bb` never finds its final game, so row S13 (six slate calls) also goes red. The code was right and the declaration was wrong; it was corrected and the run repeated.
- `--live` against a local stand-in relay serving the real `assembleGioV1` over a committed real NBA slate (2026-10-31): the HTTP path, both output files and the report were produced; 1 of 9 cells asked, which is what that stand-in holds.
- `check:workflows` 82/82, `check:import-purity` 3/3, `check:clean-source` 5/5, `check:no-bdl` 0 hits, actionlint clean. `check:script-orphans` first failed (the lib was loaded by a computed path); fixed with a static import, not an entry in `docs/unreachable-scripts.txt`.

## NOT verified here
- The deployed relay. The sandbox cannot read `*.workers.dev`; the run is `gio-breadth-sweep.yml` on a runner.
- That the six-of-31 reading of `V2_LEAGUES` matches what the Worker serves. The sweep is the command that tries to refute it.
- The full lab gate (`confidence.mjs`, 16 shards, about 52 minutes on a runner). This commit adds two scripts and one dispatch-only workflow and changes no existing behaviour; the gate's last full result on record is 530/530 at `687315d7`.

## Done condition and the next step
See section 4 of the CC-CMD. The next step is the dispatch of `gio-breadth-sweep.yml`; its evidence commit and a RESULT section here follow.

## RESULT
- Pushed `6b3c49e0`; dispatched `gio-breadth-sweep.yml` (run 49591579200, 16:37Z, success, 135 s; the self-test and the mutation run passed in the same job before the live step).
- Evidence on `main`: `outbox/gio-breadth-sweep-20261215T163722Z.json` (77,915 bytes, every answer byte for byte) and `.txt`.
- `checked 29 of 93 cells (31 sports x 3 states): 29 PASS, 0 FAIL, 64 had no game in the window, 0 not measurable`. Done-condition assertion: `rows=31 total=93 asked+none+noSlate=93`.
- The premise (summary leg only for sports with `espnSport`) was tried and held: 9 of 9 answered `espnSport` cells `summary: ok`, 20 of 20 others `unavailable`.
- New findings, each checked in D1 before being written (details in section 4 of the CC-CMD): NHL games are unreachable from `/v2/gio` (slate has no `espnEventId`; the archive holds the game twice, once with the NHLE id in `espn_event_id`; 38 of 649 NHL rows); CBB games are in a third table the route does not read; a `game_live` brief is served for a scheduled game when it is the newest.
- Not measured: mlb and wnba (no game in the window), live state for 30 of 31 sports (run at 11:37 ET), whether ESPN's summary would answer for the sports that skip it.

## Next
The probe in section 4 "Next" (1), then the relay change, then an evening sweep. No relay or client file was changed in this session.
