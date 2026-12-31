# Player intelligence: plan from the player reader

**Status: HELD. Do not start until the owner says so.** Owner, 2026-12-31: "All picks approved. Do not start plan".
Written 2026-12-31 (UTC). Nothing here is started.

Extends `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md` (§6, §8C, §12, §13 sixth). Builds on the player-run contract
(`docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`) and the player reader (field-relay-nba
`docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`, task 3). The May soccer spec on Drive says player measures are never added
into one number; this plan keeps that. The prediction labels in the May NBA and NHL spec are left out.

## Where you end up

One real player, on the public field-tonight page: performance, role, trend, opponent context, what changed, strengths and
weaknesses. Each sentence opens the evidence behind it, and one write-up uses one of them. Soccer first.

## Where it stands

| Your §6 item | Player reader today | Added in step |
|---|---|---|
| Performance and contribution | goals | 3, 5 |
| Role and usage | starts, minutes, cards, absences | 3, 5 |
| Trends over time | nothing | 5 |
| Matchup and opponent context | nothing | 5 |
| Changes in performance or role | minutes and cards, last five against before | 5 |
| Strengths, weaknesses, uncertainty | lists what it could not read | 5 |

The reader is built and saved, not live. It goes live if the 31 December 11:05 UTC coverage reading passes (approved).

## Facts this rests on

- **The provider returns player numbers to FIELD's key** (passes, tackles, duels, shots, xG, xA, rating; 83 fields). Seen on
  one finished match on 12-15: field-relay-nba `outbox/bsd-gio-fields-20261215T175542Z.json`. FIELD stores none of it.
- **It has last season** for what was checked: a 2026-03-14 match has team sheets, a shot map and average positions. Its
  events carry no full-time mark. Its player numbers have not been asked for.
- **Stored files, 80-match sample:** 76 have a shot map; all 2,136 shots carry a player id and xG; all 270 goals carry a
  scorer id; 48 event files reach full time (the finishing pass is still catching up).
  `outbox/player-intelligence-sample-2026-12-31.py`, output `.out`.
- **Average positions are already stored for 1,185 of 1,808 matches** (a spot on the pitch and a position per player), in a
  file of their own.
- **No daily request limit appears to apply.** 775 of 775 provider answers on 12-29 carried no quota header, and the
  provider's docs (read 12-31) say only unlimited accounts go without one. Inferred; you would know your plan.
- **NBA and NHL box scores at ESPN list every player with an id** (one finished game each, read 12-31).

## Steps

Every push, runner run and database change needs your yes. Times are my build time.

### A. Get the data

**0. Put the player reader live.** Approved on 2026-12-30, before this plan existed; it runs when the 31 December coverage
reading passes.
Done when the player route answers for a Chelsea starter and the 12-12 EPL write-up input carries player notes.

**1. Ask the provider what it holds.** One runner run, reads only. About 45 minutes.
Player numbers for three matches (a top league, a lower league, one from last season), its coverage list, the quota header,
and whether a `0` means "none" or "not recorded" (its docs say it sends `0` for both).
Done when each answer is saved. A league or season it lacks is dropped from later steps, by name.

**2. One definition for each player measure**, built in the laboratory, used by the relay. About 2 hours.
Minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, duel, card. Shot reading stays in
the relay's `shot-figures.js`, already the one place for it. Unrecorded is "unknown", never 0. A player with no id is never matched by name. The laboratory's
`PlayerRun.fs` takes the reader's unnamed-player rules.
Done when laboratory and relay give the same numbers on real matches, and each rule fails a test when broken on purpose.

**3. Store this season.** About 3 hours to build.
The finishing pass also keeps each player's numbers, with a new table holding one row per player per match. The fill is
about 2,400 provider requests (player numbers, plus positions for the 623 matches without them), under an hour of runner time.
Done when at least 95% of finished matches in each competition have player rows, read back, with the rest listed.

**4. Store last season** the same way. About 1 hour to build, a few hours to fill (my estimate: 3,500 matches, four requests
each). Finality comes from the match status; the old match checked has no full-time mark.
Done when the same count holds for 2025-26. Both seasons are roughly 220,000 table rows (estimate).

### B. Turn it into intelligence

**5. The analyses, on one player first**, in the laboratory. About 4 hours.

- Change: last five against before (minutes and cards exist; add shots, xG, chances created, defending, position).
- Trend: rolling figures per 90 minutes.
- Comparison: same position, same league, 450 minutes or more, saying how many players it was compared with. Each measure on
  its own.
- One match: what the player did, with the shot map.
- Evidence test: opponent strength, role change, red cards, too few minutes.

Output is the existing record: claim, facts, period, method, what was ruled out, limits.
Done when one real player's record is saved and each kind of claim has a case that must not produce it.

**6. The relay serves it.** About 2 hours. `/v2/gio/player` gains the sections; the contract goes in both copies.
Done when the live answer for that player equals the laboratory's record.

### C. Put it to use

**7. The player view, on field-tonight first.** About 3 hours. Opened from the team sheet and player notes. Shot map first
(your §8A), then role, trends, comparison. Tap a sentence for its evidence.
Done when a runner reads the public page and finds that player's claims.

**8. Writing.** About 2 hours. Writers get player sentences from the same records only, inside the current writer-block size
limit, through the existing figure check.
Done when one real write-up carries a claim that matches the record, and a test shows a weak claim is held back.

**9. Other sports, same record.** About 3 hours each, plus its fill. Hockey first, then basketball (both from ESPN box
scores), football (nflverse weekly rows), baseball when play resumes. Each needs its own capture step.
Done when one real player per sport has a saved record.

**Total for steps 1 to 8: about 18 hours of building**, not counting fills and relay deploys (about 45 minutes each). For
scale, the player reader took about 90 minutes.

## Check these first

| If this turns out false | The one check | In step |
|---|---|---|
| Last season has player numbers | ask for one 2025-26 match | 1 |
| A real 0 can be told from "not recorded" | add the players up against the team totals | 1, 2 |
| The key has no daily limit | read the quota header on one call | 1 |
| A player keeps one id across seasons | compare last season's ids with this season's. Within this season, the sample had no name and club with two ids | 4 |
| The route stays fast | time it once step 0 is live (not measured) | 6 |

## Left out on purpose

Predictions such as "due for a breakout", anything that says what to watch, one combined player rating (the provider's own
included), injury forecasts, tracking data, and joining a second provider's player ids (only when a feature needs it).

## Decisions (owner, 2026-12-31: all approved)

| # | Question | Ruling |
|---|---|---|
| 1 | Show the provider's own player rating? | No. Show the separate measures |
| 2 | Store last season too (step 4)? | Yes. The development plan asks for comparisons across seasons |
| 3 | Who is a player compared with? | Same position, same league, 450 minutes or more (five full matches) |
| 4 | Which sport second? | Hockey: in season, box scores carry ids, and the laboratory holds NHL play-by-play |
