# Session 2026-12-17: the outdoor NHL games, and what ESPN says about their venue (probe extended; run result recorded separately)

Lab HEAD at start: `074e8a40` on `main`. Owner orders in this stretch (verbatim): "Can we look for the outdoor game that's coming up no later than Jan 2 '27?" and, after the answer, "Yes, extend the probe, commit and push it, and dispatch it".

## 1. The outdoor game (verified 2026-12-17, NHL API `api-web.nhle.com/v1/schedule/{date}` for the weeks of 2026-12-17, 12-24, 12-31 and 2027-01-07, then `gamecenter/2026020647/landing`)

- **Discover NHL Winter Classic, COL at UTA, Rice-Eccles Stadium (Salt Lake City), 2026-12-31 23:00Z (6 pm ET), NHL game id `2026020647`, `neutralSite: true`, state `FUT`.** The only outdoor game through 2027-01-02.
- The two 2026 Global Series games in the window (2026020560 CHI at OTT 2026-12-18 18:00Z, 2026020577 OTT at CHI 2026-12-20 13:00Z) are at PSD Bank Dome, a roofed arena in Germany: not outdoor.
- Last season's two outdoor games, same API (weeks of 2026-01-01 and 2026-02-01): `2025020641` NYR at FLA, loanDepot park, 2026-01-02 (start 2026-01-03T01:00Z); `2025020873` BOS at TBL, Raymond James Stadium, 2026-02-01 (start 23:30Z).

## 2. What is NOT known, and what was tried to know it from the sandbox (all refuted or blocked)

The route serves hockey `venue.indoor` as `venue.grass === false` (relay `src/gio-v1.js:242`, lab `gio-lib.mjs:122`). If ESPN records a stadium's rink as `grass: false`, an outdoor game is served `indoor: true`. The one NHL event read so far (`outbox/espn-summary-gio-fields-20261216T220841Z.txt`) is an arena game, `grass false`; no outdoor hockey game has been read.

| tried | result |
|---|---|
| relay `GET /v2/gio` for the game | not on the `probe_relay_route` allow-list |
| relay `GET /v2/games?sport=nhl&date=2026-12-31` | 200, `games: []` (ESPN has not listed it, or the slate does not carry it: not distinguished) |
| relay `GET /v2/games?sport=nhl&date=2026-02-01` | 200, `games: []` for a played game: not explained |
| relay archive (D1 `field-archive`, `regular_season_games`, sport `NHL`) | 653 rows, 2026-09-19 to 2026-12-16: last season's outdoor games are not in it |
| relay `/espn-summary/sports/hockey/nhl/scoreboard?dates=20260201` | 403 `ESPN Summary path not allowed` (only summary paths pass) |

So the ESPN event ids of the three games are in nothing readable from here, and ESPN itself is not reachable from the sandbox.

## 3. What was built

`scripts/probe-espn-summary-gio-fields.mjs` (and the header of `espn-summary-gio-fields-probe.yml`):

- `DISCOVER`: three outdoor games found on ESPN's scoreboard (`site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=YYYYMMDD`, read bare) by venue name, over the NHL's date and the day after (ESPN dates by its own clock), plus two controls of the discovery itself: a known arena game (ESPN event `401892926`) must be found by its id, and a venue that does not exist must not be found.
- `pickEvents` (the scoreboard parse), `discoveryProblems` (what fails the run: a broken control, a scoreboard that did not answer, a past game not found exactly once or whose summary showed no venue, an upcoming game found twice; an upcoming game ESPN has not listed is reported, not failed), `exitFor`.
- A found game is then read the same three ways as every other target (bare, the relay's headers, through the relay's `/espn-summary`) and the output prints, per game, the scoreboard's own venue `indoor` and keys, the summary's `venue.grass`, and the value the route would serve for `venue.indoor`.
- The old `live` is split into `run` (injected `fetch` and pause, so it can be tested) and `live` (writes the files, sets the exit code). Behaviour of the existing targets and their output lines is unchanged.
- Cost: 10 scoreboard GETs and up to 9 summary GETs added to the existing 66, 400 ms apart.

**Premise checked before building (Rule 100):** the scoreboard shape the parse reads, `events[].competitions[0].venue.fullName`, is the path the relay's own ESPN scoreboard handler reads (`field-relay-nba` `src/index.js` `const comp = ev.competitions?.[0]` and `venue: comp.venue?.fullName`, origin/main 5b8611b). The scoreboard venue's `indoor` key is read by nothing in the relay; the probe records the keys and the value without assuming either exists.

## 4. Verified here, and how (Rule 90, Rule 91)

- Self-test: 19 of 19 rows (12 before; P13 to P19 are new: the scoreboard parse by venue and by id, two matches and malformed boards, the discovery list against the NHL's venue names, every kind of discovery problem, the whole run on a stub of ESPN, the grass-true variant plus three stub breaks and the listed-upcoming case, the exit code).
- Broken on purpose, one at a time, never in parallel, anchor asserted unique and applied for each, file restored and its hash compared after (a scratch harness, not committed): **12 of 12 CAUGHT.** Id match inverted (P13, P17, P18); a missing past game no longer a problem (P16, P18); discovered games not read (P17, P18); only the first date read (P17, P18); one event on two boards counted twice (P17, P18); the printed verdict reading `grass` instead of what the route serves (P17, P18); a discovery problem not failing the run (P19); a summary with no venue passing as read (P16, P18); an unanswered scoreboard reported as 200 (P18); an upcoming game not read once listed (P18); the venue pattern matched against the wrong field (P13, P14, P17, P18); the positive control passing on nothing (P16). The first draft of the stub left four of these uncaught (no game on a second date, no duplicate across dates, no listed upcoming game, an exit decision outside any row); it was fixed before the table above was measured.
- `--live` from this sandbox, where ESPN is blocked: the scoreboards answered `HTTP 0 (network: fetch failed)`, every discovery said `found 0`, the three games printed no summary read, two named PROBLEM lines, exit 1. The controls of the summary reads stayed OK because the relay variant (an allow-listed host here) answered. Not a pass, and not silent.
- Coverage of the live run: 3 outdoor games of the 3 the NHL schedule shows in the two seasons' windows asked for; 2 discovery controls; 15 of 19 soccer-pathed entries and 1 arena NHL event as before.

## 5. NOT verified

- ESPN's scoreboard has not been read for these dates by this code. The venue patterns (`loanDepot`, `Raymond James`, `Rice-?Eccles`) match the NHL's names for the venues, not ESPN's; if ESPN names a venue differently the run reports `found 0` and prints every venue the board held, and exits 1 for a past game.
- The result: what `venue.grass` is for these three games, and so what the route serves. Pending the dispatch; recorded in a later commit.
- Whether ESPN lists the 2026-12-31 game yet.

## 6. Done condition

The dispatched run is green, its committed `outbox/espn-summary-gio-fields-<stamp>.txt` has `found 1` for both past games and a `READ` line for each with `venue.grass` and `the route would serve venue.indoor`, and the figures are written into `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` section 6, "Not done" item 3.

If the value is `grass false` for an outdoor game, the route serves `indoor: true` for it. That is a decision for the owner (a rule keyed on something other than `grass` for hockey venues the NHL marks `neutralSite` with a special event, or serving `null` for them); nothing is changed in the relay or the lab assembler on this commit.

## 7. Result (run 49945087546, green, on `fcf4fcab`; workflow-committed evidence `fd9cd1ed`: `outbox/espn-summary-gio-fields-20261217T005032Z.{txt,json}`, schema v2, `problems: []`, controls true)

Coverage (printed in the run's own text, Rule 91): 3 of 3 outdoor NHL games found on ESPN's scoreboard, each exactly once, plus the discovery's two controls (the known arena game found by id; the nonexistent venue not found); each found game read 3 ways.

| game | ESPN event | scoreboard venue `indoor` | summary `venue.grass` (bare / headers / relay) | the route would serve `venue.indoor` |
|---|---|---|---|---|
| Winter Classic 2026-01-02, NYR at FLA, loanDepot park | `401802992` | true | false / false / false | true |
| Stadium Series 2026-02-01, BOS at TBL, Raymond James Stadium | `401803224` | false | false / false / false | true |
| Winter Classic 2026-12-31, COL at UTA, Rice-Eccles Stadium (state `pre`) | `401891812` | false | false / false / false | true |
| (control) BUF at OTT 2026-12-14, Canadian Tire Centre, listed in the discovery's own control | `401892926` | true | false (earlier run) | true |

- ESPN listed the 2026-12-31 game on 2026-12-17 (state `pre`), so its summary is readable now; its summary has no `pickcenter` yet (inputs present: venue, leaders, injuries, seasonseries).
- ESPN's summary venue has keys `id,fullName,address,grass,images`: no `indoor`. Its scoreboard venue has `id,fullName,address,indoor`.
- **Finding:** ESPN's summary says `grass: false` for an open-air stadium with a rink in it, so the route's rule for hockey (`indoor = grass === false`) serves `indoor: true` for the Winter Classic at Rice-Eccles Stadium on 2026-12-31. That is wrong for that game. Read before the game: `GET /v2/gio?sport=nhl&date=2026-12-31&event=2026020647` on the deployed relay should say `venue.indoor: true` today (not read: `/v2/gio` is not on the sandbox's probe allow-list, and a runner read costs a dispatch).
- Not measured: whether the scoreboard `indoor` is present for every hockey arena or on other sports' scoreboards (the 12-14 and 12-15 boards listed 16 distinct venues; `indoor` was read for one of them); how the 2026-01-02 game at a roofed ballpark was played (ESPN's `indoor true` is the venue's, not the game's).
- Decision for the owner (nothing is changed): serve hockey `venue.indoor` from the scoreboard venue's own `indoor` (the relay's slate already reads that block for `fullName`), or serve `null` for hockey unless that flag is present, or leave `grass`. The relay holds the contract (Rule 60); the lab's `gio-lib.mjs` and `check-gio-parity.mjs` mirror it and would move with it.
