# Player intelligence: plan from the player reader

**Status: HELD. Do not start until the owner says so.** Owner, 2026-12-31: "All picks approved. Do not start plan".
Written 2026-12-31 (UTC). Nothing here is started. Updated the same day with the owner's notes and an outside review.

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

**1. Ask the provider what it holds.** One runner run, reads only, a few dozen requests. About 45 minutes.
Player numbers for one or two finished matches in every competition plus last season, its coverage list and the quota header.
Its docs say it sends `0` both for "none" and for "not recorded", so a measure that is 0 for every player across a
competition's sample is treated as unknown there. Check here that a player keeps the same id from last season to this one.
Done when each answer is saved. A league or season it lacks is dropped from later steps, by name.

**2. One definition for each player measure**, built in the laboratory, used by the relay. About 2 hours.
Minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, duel, card. Shot reading stays in
the relay's `shot-figures.js`, already the one place for it. Unrecorded is "unknown", never 0. A player with no id is never matched by name. The laboratory's
`PlayerRun.fs` takes the reader's unnamed-player rules.
Done when laboratory and relay give the same numbers on real matches, and each rule fails a test when broken on purpose.

**3. Store this season.** About 3 hours to build.
The finishing pass also keeps each player's numbers, with a new table holding one row per player per match. The fill is
about 2,400 provider requests (player numbers, plus positions for the 623 matches without them), under an hour of runner time.
The table holds only the step 2 measures. The provider's full answer is also kept as a file, so adding a measure later needs
no new requests. The fill stops on a refusal (401, 402, 403, 429) and keeps a log of what was asked, as the lineup fill does.
Done when at least 95% of finished matches in each competition have player rows, read back, with the rest listed.

**4. Store last season** the same way. About 1 hour to build, a few hours to fill (my estimate: 3,500 matches, four requests
each). Finality comes from the match status; the old match checked has no full-time mark. Write down which statuses count as
finished before the fill starts. It stops and logs like step 3.
Done when the same count holds for 2025-26. Both seasons are roughly 220,000 table rows (estimate).

### B. Turn it into intelligence

**5. The analyses, on one player first**, in the laboratory. About 4 hours.

- Change: last five against before (minutes and cards exist; add shots, xG, chances created, defending, position).
- Trend: rolling figures per 90 minutes.
- Comparison: same position, same league, 450 minutes or more, saying how many players it was compared with. Each measure on
  its own. A player's position is the one they played most minutes in.
- One match: what the player did, with the shot map.
- Evidence test: opponent strength, role change, red cards, too few minutes.

Output is the existing record: claim, facts, period, method, what was ruled out, limits.
Done when one real player's record is saved and each kind of claim has a case that must not produce it.

**6. The relay serves it.** About 2 hours. `/v2/gio/player` gains the sections; the contract goes in both copies.
The route moves fully to the new table and reads every competition and playoff match the player has there (the first
reader sees 24 matches of one competition, regular season only). The old match files are kept as a backup for rebuilding
the table. The route never falls back to them.
Done when the live answer for that player equals the laboratory's record.

### C. Put it to use

**7. The player view, on field-tonight first.** About 3 hours. Opened from the team sheet and player notes. Shot map first
(your §8A), then role, trends, comparison. Tap a sentence for its evidence.
Done when a runner reads the public page and finds that player's claims.

**8. Writing.** About 2 hours. Writers get player sentences from the same records only, inside the current writer-block size
limit, through the existing figure check.
Done when one real write-up carries a claim that matches the record, and a test shows a weak claim is held back.

**9. Other sports, same record.** About 3 hours each, plus its fill. Hockey first, from the NHL's own box score (the same
player ids as the play-by-play the laboratory reads; ESPN uses its own), then basketball (ESPN box scores), football
(nflverse weekly rows), baseball when play resumes. Each needs its own capture step.
Done when one real player per sport has a saved record.

## Time for steps 1 to 8

| Part | Hours | Where the figure comes from |
|---|---|---|
| Building and tests | 18 | the per-step times above; the player reader took 89 minutes |
| Reviews | 2.5 | one before each of four releases (steps 3, 6, 7, 8); the review rounds on 22 and 23 December took 43 and 33 minutes |
| Deploys | 2 | three relay deploys at 36 minutes (median of the last 12, range 27 to 47) and one page deploy at about 9 |
| Fills | 3.5 | about 16,400 requests at the measured provider and storage speeds |
| **Total** | **26** | waiting for your yes is not counted |

Deploys and fills run without anyone working. If they run while the next step is built, the total is nearer 21 hours.

## Check these first

| If this turns out false | The one check | In step |
|---|---|---|
| Last season has player numbers | ask for one 2025-26 match | 1 |
| A real 0 can be told from "not recorded" | add the players up against the team totals | 1, 2 |
| The key has no daily limit | read the quota header on one call | 1 |
| A player keeps one id across seasons | compare last season's ids with this season's. Within this season, the sample had no name and club with two ids | 1 |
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
| 4 | Which sport second? | Hockey: in season, and the laboratory reads the NHL's own feed |

## Owner notes, 2026-12-31

- "Keep the old file as a backup not a fallback." Applied in step 6, read as the stored match files.
- "Deploys and review time should be calculated." See the time table.
- "Field has a paid Cloudflare plan." The plan includes 50 million database rows written a month; the fill is about 220,000.
