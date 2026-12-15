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
- That the seven-of-31 reading of `V2_LEAGUES` (written as six-of-31 in the first version of this doc; `afl` was omitted, found 2026-12-15 by grep over `src/index.js:1486-1594`) matches what the Worker serves. The sweep is the command that tries to refute it.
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

## Part 2: the ESPN summary probe (built; run recorded below once it ran)
User order: "Yes, run the ESPN summary probe" (after the sweep's result). BUILD-ON-A: added to the open CC-CMD (`docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` section 4, "Next" 1), no new CC-CMD.

Probes before writing (cross-boundary facts, each by one command):
| fact | command | answer |
|---|---|---|
| the relay's ESPN base and header set | `sed -n 1010,1025p field-relay-nba/src/index.js` at `a90f941` | `ESPN_API_BASE = 'https://site.api.espn.com/apis/site/v2'`; `ESPN_SUMMARY_HEADERS` = Origin, Referer, Accept, a Chrome user agent; copied to the probe |
| the extractors the route runs on a summary | `grep -n "grass\|indoor"` over `gio-lib.mjs` and `gio-v1.js` | `indoor: venueInfo ? venueInfo.grass === false : null` in both (lab :122, relay :111) |

**A finding from the probe's own self-test, before any live run:** the extractor serves `indoor: false` for a venue object that has NO `grass` key (`indoor` is `venueInfo.grass === false`, and `undefined === false` is `false`, so `indoor` is `false`, "outdoor", when the key is absent; observed by running `assembleGio` on a venue with no `grass`). The lab's own scenario text (`gio-lib.mjs:325`) says "the venue is outdoor only when the summary says grass". Code and its own test text disagree for a summary whose venue has no `grass`. Whether that matters depends on whether ESPN's soccer and hockey summaries carry `grass`; the live output prints `venue.grass` beside the served `indoor` for every event. Not changed here (TOUCH-ONLY; it is a relay and lab-assembler change that belongs with the single-validity-definition item).

Built: `scripts/probe-espn-summary-gio-fields.mjs` (`--self-test` 7 rows; `--live`), `.github/workflows/espn-summary-gio-fields-probe.yml` (dispatch only; actionlint clean). Reads six events three ways each (bare, with the relay's headers, through the relay's `/espn-summary`): NBA 401910104 (positive control), EPL 401879205, MLS 401938766, La Liga 401882772, NHL 401892926, and a nonexistent event (negative control). The MLS and La Liga events are two extra soccer competitions beyond the two the user named (same kind of read, six more GETs); the run prints `3 of the 14 soccer competitions` as its coverage (Rule 91).

Verified here: self-test 7 of 7. Rule 90, four anchored mutants (anchor count asserted 1 before applying): M1 (misspell `pickcenter`) red on P1, P6; M2 (positive control always OK) caught; M3 (invert negative control) caught; M4 (presence = non-null) red on P2, P4. A full mutation harness with declared row sets was judged disproportionate for a one-shot read-only probe; the live controls (positive and negative in the same run) are the stand-in, and the step exits 1 when either is broken. `check:workflows` 82/82, `check:script-orphans` 3/3, `check:import-purity` 3/3, `check:no-bdl` 0 hits.

NOT verified here: anything about ESPN or the Worker (the sandbox cannot reach them; the run is the workflow). Not measured even by the run: the Worker's own bare fetch for soccer and hockey (only NBA, NFL, CFB, CBB were measured by the sweep).

### Part 2 RESULT (run 49595705844, 2026-12-15 16:56Z, success; evidence `outbox/espn-summary-gio-fields-20261215T165607Z.json` and `.txt`)
Coverage as printed by the run: 4 events (3 of the 14 soccer competitions the relay serves, 1 NHL event) x 3 reads, plus 2 controls. Both controls OK (the NBA positive control showed venue, pickcenter, leaders, injuries and seasonseries; the nonexistent event answered HTTP 400 in all three variants and showed nothing).
- ESPN's summary answered HTTP 200 for EPL 401879205, MLS 401938766, La Liga 401882772 and NHL 401892926, identically bare, with the relay's headers, and through the relay's `/espn-summary` (same byte count per event in all three).
- What `assembleGio` would serve from those bodies: soccer (all 3) venue name and city, market (DraftKings, o/u 2.5, moneyline), 6 leaders, season series; NHL venue, market (o/u 6.5), 6 leaders, injuries {away 3, home 2}, series. The summary's `pickcenter` is present in all four.
- Two extractor results that are not what ESPN said: soccer summaries have no `injuries` key, and the route would serve `injuriesCount {away 0, home 0}`; soccer venues have no `grass` key, and the route would serve `indoor: false`. Both are "ESPN said nothing" served as a value. Observed by running the extractors on the real bodies (the .txt rows show `injuries` absent from the present list beside `injuries {"away":0,"home":0}`, and `venue.grass null` beside `indoor false`). The relay's `gio-v1.js` has the same expressions (`:111` for indoor); the injuries expression was not re-read in the relay in this part.
- NOT answered by this run: whether the Worker's own bare, cached fetch of a soccer or hockey summary succeeds (the runner's bare fetch did; the Worker's egress was measured only with the relay's headers, through `/espn-summary`); 11 of the 14 soccer competitions; and whether an NHL slate game can ask for the summary at all, since the slate's NHL games carry no `espnEventId` (the hockey event here came from the D1 row `NHL_2026-12-14_e401892926`).

### Part 3: what the relay change has to bring along (found before building it; user asked "are there any similar elements to espn-summary and handleV2Games that need to be brought in alongside them?")
Corrections to my own earlier statements, each by one command:
- `espnSport` is carried by SEVEN `V2_LEAGUES` entries, not six: nba, mlb, wnba, **afl**, nfl, cfb, cbb (`grep` over `src/index.js:1486-1594`). The gate is already open for `afl` (`australian-football/afl/summary`); the sweep had no afl game, so that path is unmeasured. The sweep lib comment, the sweep workflow comment, the CC-CMD and this doc said six; all four corrected in this commit.
- The probe's coverage line said "3 of the 14 soccer competitions". The relay has 19 soccer-pathed entries (18 with `sport: 'soccer'` plus `wc26`, whose `sport` is `football` and whose path comes from the `|| 'soccer'` default at `index.js:4926`). The committed evidence `espn-summary-gio-fields-20261215T165607Z.txt` carries the wrong denominator and stays as recorded; the extended probe prints 15 of 19.
- The first probe's soccer win probabilities (`draw: null`, away + home = 1) were computed with a placeholder sport slug, so they are NOT what the route would serve for a soccer game (the route passes the slug, e.g. `epl`, which `computeImpliedWinProb` tests against an 11-key list, then reads `drawOdds.moneyLine ?? drawMoneyLine`). Whether ESPN's soccer `pickcenter` has a draw price under either name was not recorded. The extended probe records the price-block keys and all three prices per event.
- The 0/0 injuries value is not new with the gate: `extractInjuriesCount` returns `{away:0, home:0}` whenever the summary is absent, which is what every NHL and soccer game is served today (20 of 20 unavailable cells in the sweep). The gate adds `indoor: false` for a venue without `grass`; the 0/0 is already there.

Siblings found (all in field-relay-nba at `a90f941` unless noted):
| element | where | relation to the change |
|---|---|---|
| `cfg.espnSport \|\| 'soccer'` | `index.js:4926` (inline, `handleV2Games` ESPN branch) | the only place the soccer path default lives; GIO's gate needs the same rule. `atp` and `wta` have `espnLeague` and no `espnSport` too (tennis returns earlier, `espnSource`), so "`espnLeague` present" alone is wrong for GIO |
| `_ESPN_SPORT_SLUG` | `context-assembler.js:578` | a second sport-to-path table, maps `soccer` only to `fifa.world`: every league game gets no leaders block in the journalism context. A different consumer; recorded, not changed |
| `espnPath` ternary | `wp-resolver.js:435` | third table (nba, wnba, mlb only) |
| `isSoccer` list | `gio-v1.js:24` (11 keys); lab `gio-lib.mjs:30` (9 keys) | decides whether a draw share is computed; 8 of the 19 soccer-pathed keys are missing from the relay list (uclqual, europaqual, conferencequal, eflchamp, eflone, efltwo, efltrophy, wc26) |
| `drawOdds` / `drawMoneyLine` | read only in `gio-v1.js:25` | no other code reads the draw price, so its key name has never been checked against ESPN by this repo; the extended probe does |
| client consumer | `jubilant-bassoon/prototype.html:1770-1773` | reads `v.indoor === true`, `ctx.injuriesCount \|\| {}`, `Number(inj.away) \|\| 0`: `indoor: null` and `injuriesCount` null or `{away:null,home:null}` all render as before |
| contract | relay and client `CONTRACTS.md` ~2350-2385 | example shows `indoor: true` and `injuriesCount {0,0}`; no null rule written for either |

### Part 3 results so far, and one more probe (run 49598130791 read; a third run follows)
- Run 49598130791 (extended probe, `outbox/espn-summary-gio-fields-20261215T170705Z.{json,txt}`; coverage printed: 15 of 19 soccer-pathed entries, 1 NHL event, 3 reads each, 2 controls, both OK): all 15 soccer events answered 200 bare and with the relay's headers; through the relay's `/espn-summary` 14 of 15 answered 200 with identical bytes and **`eflcup` answered 403 "ESPN Summary path not allowed"**. Cause read in source: `espnSummaryAllowed` (`src/index.js:1050`) is `/^\/sports\/[a-z]+\/[a-z0-9.-]+\/summary$/`, which has no underscore, and `eng.league_cup` (and `uefa.champions_qual`, `uefa.europa_qual`, `uefa.europa.conf_qual`, the three qualifying entries) contain one. The relay's GIO route fetches ESPN directly, so it is not affected; the lab's `gio-lib.mjs` oracle fetches through `/espn-summary` and is.
- Draw price: present as `pickcenter[0].drawOdds.moneyLine` in 15 of 15 soccer events (230 to 600), `drawMoneyLine` in 0 of 15, absent in the NBA and NHL events. `computeImpliedWinProb` reads `drawOdds.moneyLine` correctly but only when `sport` is in its 11-key list; 4 of the 15 probed competitions (eflchamp, eflone, efltwo, efltrophy) are not in it, so for them the route would serve a two-way probability (away + home = 1) beside a draw price ESPN published.
- `indoor`: the deployed route served `indoor: true` for Cramton Bowl (CFB pre), Mercedes-Benz Stadium (CFB final), SoFi Stadium (NFL pre) and `false` for EverBank Stadium (NFL final), from `grass === false`. `grass` is the playing SURFACE (false = artificial turf), not a roof. The extended probe records the venue's keys and an own `indoor` key when ESPN has one (4 football events added), run to follow.
- `gio-v1.js` hardcodes `https://site.api.espn.com/apis/site/v2` while every other relay ESPN call uses `ESPN_API_BASE` (`index.js:1012`), the constant whose comment records two host flips in 2026 (CC-CMD-2026-10-14-espn-host-flip); GIO would not follow a third.

### Part 3 outcome: the relay change, and the lab assembler mirrored
- The relay change is built locally in field-relay-nba (`9ed5427`, `455a5a7`, `70ab5e5`, `e09a87a`, docs `86d2c80`), NOT pushed: a push deploys, and the owner was told a deploy would be asked for separately. Record: that repo's `outbox/cc-session-2026-12-15-gio-summary-gate.md` and `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 7.
- The `/espn-summary` allow-list was NOT widened (BUILD-ON-A: `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` item 3 left it as a deploy-sized option, and `scripts/check-espn-summary-allow-list.mjs` pins the shape on purpose; I had written the widening before searching and reverted it uncommitted). Measured here for the record: eflcup 200/200/403 (bare / relay headers / relay route) in run 49598130791.
- Run 49598964894 (four football events): ESPN's summary venue has the keys `id, guid, fullName, address, grass, images`, no roof key. `venue.indoor` read `true` for Cramton Bowl, Mercedes-Benz Stadium and SoFi (grass false) and `false` for EverBank (grass true).
- `scripts/gio-lib.mjs` (the lab's second assembler) now has the same three extractor rules as the relay's change: `injuriesCount` null without an `injuries` list, `indoor` null without a `grass` key, the draw share from `drawOdds.moneyLine`. `check:gio` 17 scenarios PASS; four anchored mutants (lib A-D) each turned a scenario red. One scenario changed meaning, on purpose: it asserted that the same three-way payload for an `nba` game left the draw price out (0.545 / 0.455); the row now says the share follows the price, with the eflone case computed by hand (0.569 / 0.211 / 0.22). The lab's own fetch path map (`espnPath`, 9 soccer keys, through `/espn-summary`) is unchanged: it is the "one soccer list" item, still NOT BUILT, and `/espn-summary` refuses eflcup.

## Part 4: the sweep after the relay's summary gate deployed (2026-12-15, VERIFIED)

Relay `86d2c80` deployed by run 49601539616. Sweep run 49610828162 (`outbox/gio-breadth-sweep-20261215T180702Z.{json,txt}`): `checked 29 of 93 cells: 29 PASS, 0 FAIL, 64 no game in the window`; summary `ok` in 27 of 29 answered cells (the first sweep, run 49591579200: 9 of 29), `unavailable` in the 2 NHL cells. The relay CC-CMD's done-condition command printed `soccer cells 18 bad 0` and exit 0 on this file (it printed `bad 18` on the first sweep's). The `live` state is still unmeasured (no live game in the window; an evening-ET sweep is the measurement). The NHL cells read `context: not_archived`, `summary: unavailable` as before, and the recon of 2026-12-15 (`outbox/cc-session-2026-12-15-gio-source-recon-probe.md`) measured why.
