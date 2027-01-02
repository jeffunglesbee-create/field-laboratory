# Player intelligence: plan from the player reader

**Status: step 3 is done (read back 2027-01-01 22:35 UTC: every competition has player rows for 98.8% or more of its stored matches). Step 4 is done (read back 2027-01-02 03:36 UTC: every competition's 2025-26 season has player rows for 95.7% or more of its finished matches, 3,877 of 3,908 in all, and the two seasons are 237,226 player rows). It was released on the owner's word (2027-01-01 21:25 UTC: "Yes to all, for all", in reply to the one question that named the pushes, the three runner runs of the fill and the rows): pushed to the three main branches at 22:08 UTC; the plan run listed 3,916 matches of last season, 3,908 of them finished; the 25-match pilot is green and the hourly pass of 23:30 UTC wrote its rows; the daily check was seen red for last season at 22:56 UTC; the full fill started at 23:32 UTC (relay run 53216855081), stopped at 01:43 UTC on one failed write to the store after 3,340 matches, and was finished by a resumed run at 02:20 UTC (3,908 of 3,908 finished matches stored); step 5 is done and on `main` (2027-01-02 02:05 UTC, `fb6bd6e3`; owner, 01:51 UTC: "All step 5 pushes approved"; `verify` green on it); step 6 is done (read 2027-01-02 06:55 UTC: the live answer for that player equals the laboratory's record, all 34 entries, and the safeguard test had been seen to fail on purpose before the release). It was released on the owner's word (2027-01-02, about 04:56 UTC: "Yes to all, for all", in reply to the one question that named the three pushes, the record pushes after the comparison and one runner run of the full break table): pushed to the three main branches at 05:01 to 05:02 UTC; the relay's deploy run 53251551913 stopped moving at one check in its first attempt, was cancelled and run again by me, and deployed at 06:54 UTC; steps 7 to 9 are not started.** Owner, 2027-01-01 (UTC), about the wait before step 4: "A2, a misunderstanding of 'do not start plan' the prerequisites were satisfied and this should never have been held." (A2 was step 4 in my list of open decisions.) This plan's reading of that, not the owner's words: a step is built once the step before it allows it, with no separate start word; every push, runner run and database change still needs the owner's yes, as the first line under "Steps" says. Earlier words: owner, 2026-12-31: "All picks approved. Do not start plan"; step 3 was started on the owner's word of 2027-01-01 (UTC): "Read. Start step 3."
Written 2026-12-31 (UTC). Step 0, approved before this plan existed, is done. Step 1 is done (2026-12-31; owner: "Start step 1 of the player plan if step 0 is done"). Step 2 is done (2027-01-01 UTC; owner: "Start step 2, store last season's start as unknown"). Step 3 is done (2027-01-01 UTC; owner: "Read. Start step 3.", and for the release "Yes you all, for all"): the relay is deployed, the fill is run, and at the read-back of 22:35 UTC 1,765 of the 1,770 stored matches had player rows, every competition at 98.8% or more, the five others listed. Step 4 is done (released 2027-01-01 22:08 UTC; read back 2027-01-02 03:36 UTC). Step 5 is done (2027-01-02). The status line above has steps 6 to 9. Updated the same day with the owner's notes, an outside review and safeguards against the likely problems.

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

The reader is live since 2026-12-31 12:28 UTC (step 0, read below). Since 17:22 UTC the same day the public page shows its
player notes on a finished soccer match's archive brief (see step 7). There is no player view yet.

## Facts this rests on

- **The provider returns player numbers to FIELD's key** (passes, tackles, duels, shots, xG, xA, rating; 83 fields). Seen on
  one finished match on 12-15: field-relay-nba `outbox/bsd-gio-fields-20261215T175542Z.json`. FIELD stores none of it.
- **It has last season** for what was checked: a 2026-03-14 match has team sheets, a shot map and average positions. Its
  events carry no full-time mark. Its player numbers were asked for in step 1: all 11 competitions have them.
- **Stored files, 80-match sample:** 76 have a shot map; all 2,136 shots carry a player id and xG; all 270 goals carry a
  scorer id; 48 event files reach full time (the finishing pass is still catching up).
  `outbox/player-intelligence-sample-2026-12-31.py`, output `.out`.
- **Average positions are already stored for 1,185 of 1,808 matches** (a spot on the pitch and a position per player), in a
  file of their own.
- **No daily request limit appears to apply.** 775 of 775 provider answers on 12-29 carried no quota header, and the
  provider's docs (read 12-31) say only unlimited accounts go without one. Inferred; you would know your plan. Step 1: 104
  of 104 answers the same.
- **NBA and NHL box scores at ESPN list every player with an id** (one finished game each, read 12-31).

## Steps

Every push, runner run and database change needs your yes. Times are my build time.

### A. Get the data

**0. Put the player reader live.** Approved on 2026-12-30, before this plan existed; it runs when the 31 December coverage
reading passes.
Done when the player route answers for a Chelsea starter and the 12-12 EPL write-up input carries player notes.
**Done 2026-12-31.** The coverage reading passed at 11:06 UTC, the relay deployed (run `52958621887`, green), and at
12:28 UTC 11 of 11 Chelsea starters answered with 5 or more appearances (C. Palmer 14) and the 12-12 Man City v Chelsea
write-up input carried 2 player notes, both inside the writer block's size limit. Record: field-relay-nba
`outbox/cc-session-2026-12-30-player-reader.md`. No write-up that used a note has been read yet.

**1. Ask the provider what it holds.** One runner run, reads only, a few dozen requests. About 45 minutes.
Player numbers for one or two finished matches in every competition plus last season, its coverage list and the quota header.
Its docs say it sends `0` both for "none" and for "not recorded", so a measure that is 0 for every player across a
competition's sample is treated as unknown there. Check here that a player keeps the same id from last season to this one.
Done when each answer is saved. A league or season it lacks is dropped from later steps, by name.
**Done 2026-12-31.** One runner run (`53050997328`, 22:49 UTC), reads only: 104 requests, not the few dozen estimated
above, because each of the 11 competitions the relay has a provider id for was asked for one match in each season with its
team totals and team sheet. All 11 answered for both seasons. From those 22 matches:
- **Last season has player numbers in all 11.** 39 to 46 player rows a match, every row with a player id.
- **A real 0 can be told from "not recorded" where the team has a total.** Shots, shots on target and fouls add up to the
  team exactly in 22 of 22. Passes, tackles, interceptions and clearances are recorded in all 22 and sit close to the team
  total (never more than 21 passes, 2 tackles, 3 interceptions or 4 clearances from a side's). xG adds up within 0.15 in 15,
  is off by up to 0.54 in 5, and is unusable in the EFL Cup's 2. The comparison caught three zeros that mean "not recorded":
  offsides last season in 10 competitions, MLS yellow cards last season, one EPL red card last season. Minutes, goals,
  assists and duels have no team total, so one match cannot settle a zero there; step 2's safeguard covers those.
- **No limit was announced or met.** No quota header on 104 of 104 answers and no refusal. That is not proof there is none.
- **A player keeps his id.** The same club's matches about a year apart share 8 to 13 player ids in each competition, 106
  in all. 90 have a name in both seasons: 88 identical, 2 the same surname written differently, 0 a different player.

Dropped from later steps, by name. No league and no season is dropped whole:
1. **EFL Cup, both seasons: xG and xA.** Every listed match carries `has_xg` false; player xG is null this season and adds
   up to more than twice the team's last season.
2. **MLS, last season: yellow cards on player rows** (0 for every player, 4 and 6 for the teams). The match events have them.
3. **Red cards on player rows, either season:** 1 of 4 was missing. Step 2 already confirms cards by the match events.
4. **Last season, "start" by player id, in 9 of 11 competitions** (all but the Conference League and the EFL Cup): the team
   sheet names its 22 starters and carries no player ids. In the one last-season match whose events were read (EPL, event
   237, through the relay's incidents route at 23:02 UTC), substitutions name the players with no ids either; this season's
   match has ids on its sheet and on its substitutions. Position is not affected: `stats/` gives an id, a name and a position for every player with
   minutes, in both seasons.

New for later steps:
- A player row has no name, position or start key (83 keys, in all 22 matches). Name and position by id come from `stats/`.
  "Start" comes only from the team sheet.
- The provider has a player directory by id (`/api/v2/players/<id>/`, 30 keys: name, position, club, date of birth, and its
  own rating and market value). One id was asked; nothing in the relay reads it.
- Last season lacks 11 of the 83 fields in 9 competitions. None is a step 2 measure.
- `stage` is not a steady label. The same league's season is `regular-season` in one season and `league-phase` in the other
  (Championship, Bundesliga, Ligue 1, MLS), and two matches ESPN files under `mls-cup` carry the league's ordinary label.

Not shown: anything about a whole season (11 of last season's 3,916 events in these competitions were read, and 11 of this
season's); that the key has no limit; why player sums sit a few off the team totals; the provider's terms, which are yours to
read before step 3. Record: field-relay-nba `outbox/cc-session-2026-12-31-player-plan-step-1.md`, evidence
`outbox/bsd-player-numbers-20261231T224927Z.json` and `.txt`.

**Ruled 2026-12-31** (owner: "store last season's start as unknown"; decision 5). The question was how last season's
"start" is stored where the sheets carry no player ids. My reading of the ruling, not the owner's words: every 2025-26 row
carries start as unknown, in all 11 competitions (the two whose sampled sheets do carry ids are stored the same way), so the
last-season fill has no use for the team sheets and asks three things a match, not four. A player with no id is still never
matched by name. In the definition this is the caller's `startUnknownByRuling` (step 2).

**2. One definition for each player measure**, built in the laboratory, used by the relay. About 2 hours.
Minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, duel, card. Shot reading stays in
the relay's `shot-figures.js`, already the one place for it. Unrecorded is "unknown", never 0. A player with no id is never matched by name. The laboratory's
`PlayerRun.fs` takes the reader's unnamed-player rules.
Safeguard: a measure that is 0 for every player in one match is stored as unknown for that match (goals and cards excepted,
the match events confirm those).
Done when laboratory and relay give the same numbers on real matches, and each rule fails a test when broken on purpose.
**Done 2027-01-01 (UTC).** One definition file, `scripts/player-measures.mjs`, built here and carried by the relay byte for
byte. The relay's guards run its test, and a daily check here compares the bytes. Nothing the relay serves calls it yet:
step 3 is its first caller.
- **Same numbers on real matches, the definition.** One runner run (field-relay-nba `53067354328`, 01:12 UTC, reads only,
  89 requests) over step 1's 22 matches, 911 player lines: this repository's copy and the relay's gave the same numbers in
  22 of 22. That follows from the bytes being the same. The run's use is what it shows beside other readings, below.
- **Same numbers on real matches, the reader.** `src/PlayerRun.fs` now makes the relay reader's four refusals for players
  without an id and reads one side as the relay does. The two readers agree on 5,715 of 5,715 lines: 4,035 on 28 real
  matches and 1,680 on 12 altered ones. Before the change 141 of 1,857 differed. The fourth refusal (a substitution that
  does not say who went off) is in no real capture and is compared on altered matches only.
- **Each rule fails when broken on purpose.** The definition: 36 test rows, 87 of 87 breaks caught. The relay's real-match
  harness: 59 rows, 90 of 90. The reader: 12 new suite rows, 29 of 29 mutation-table entries on the file caught, and 9 of 9
  changes to a copy of the relay's reader turn the comparison red.

What the 22 matches showed, for steps 3 and 4. None of it is decided here:
1. **Minutes have two sources that differ.** The definition stores the provider's row. The relay's reader works minutes out
   from the sheet and the events and stops at 90. Where both exist they are the same for 438 of 492 players, 1 apart for 19
   and 2 or more apart for 35 (largest 15). One match's rows run to 94.
   **Ruled 2027-01-01 (UTC)** (owner: "Provider's row please"; decision 6): the table stores the provider's row. The
   definition already reads it (`minutes_played`), so nothing is rebuilt. Nothing was ruled about the reader's own working,
   which the player notes use today; it stays as it is.
2. **Last season's events miss a red card.** The EPL match (event 237) has one red card in the team totals that neither the
   player rows nor the match events carry. Step 1 expected the events to have it. Under the definition that player is stored
   with no red card. Yellow cards from the events match the team totals in 22 of 22, and goals match the rows in 22 of 22.
3. **Position from the list differs from the team sheet's for 56 of 401 players**, and the list has none for 231 of 911
   (within 1 of the number of rows with 0 minutes, in each season).
4. **The safeguard turned assists unknown in 3 of 11 last-season matches.** One of the three was goalless, so a certain 0 is
   stored as unknown there. That is the rule as written above.
5. **The relay's reader reads 1 of 11 last-season matches** (9 have no full-time mark, 1 has players without an id). Step 4
   already takes finality from the match status.

Shots per player equal the row for 909 of 911 and on target for 911 of 911. xG is more than 0.05 from the row's for 32 of
the 289 players who have both (largest 0.446).

Found and not changed: on seven constructed inputs that no real capture contains, the two readers differ on six. One is a
player substituted off and later shown a red card: the relay's reader counts his minutes up to the card. All seven are in
the record.

Not shown: anything beyond 22 sampled matches and 28 captured ones; goals and cards player by player against the rows (match
totals only); the laboratory's full mutation table on this change (the 29 entries on the file ran; `verify-full.yml` runs the
table); the provider's terms, which are yours to read before step 3. Records: field-laboratory
`outbox/cc-session-2026-12-31-player-plan-step-2.md`; field-relay-nba `outbox/cc-session-2026-12-31-player-plan-step-2.md`,
evidence `outbox/player-measures-real-matches-20270101T011211Z.json` and `.txt`.

**3. Store this season.** About 5 hours to build.
The finishing pass also keeps each player's numbers, with a new table holding one row per player per match. The fill is
about 2,400 provider requests (player numbers, plus positions for the 623 matches without them), under an hour of runner time.
The table holds only the step 2 measures. The provider's full answer is also kept as a file, so adding a measure later needs
no new requests. The fill stops on a refusal (401, 402, 403, 429) and keeps a log of what was asked, as the lineup fill does.
Safeguards: a daily check fails when a finished match has no player rows, so a key that stops working or a stalled pass
shows up the next day. League and position figures are worked out when a match finishes and stored, so the player page never
reads a whole league on one request.
Done when at least 95% of finished matches in each competition have player rows, read back, with the rest listed, and the
daily check has been seen to fail on purpose.
**Built and released 2027-01-01 (UTC). Done: the condition was read back at 22:35 UTC the same day (the last bullet before step 4).** Owner: "Read. Start step 3." The reading that
those words cover the build and its records, and that the release is asked for at this plan's review point, is mine. The
release was asked for there, and the owner's answer to the question that named each action was "Yes you all, for all".
- **In the relay (five commits, on its main branch since 2027-01-01 12:56 UTC, the first a fix to the deploy's import check that the new file needs):** a third hourly pass beside the finishing pass. For up to 10 finished stored matches
  an hour it keeps the provider's event and player answers byte for byte, then for up to 200 filed matches it writes one row
  per player with the step 2 measures and nothing else, then works out each touched season's per-player sums and position
  figures. A runner fills the backlog by hand: a plan by default, then capped runs. `GET /quality/player-rows` serves the
  table's counts and the pass's last record.
- **Here:** `scripts/player-rows-daily-check.mjs` and the `player-rows-daily` workflow, 13:20 UTC daily. It reads that route
  and is red when the pass is stalled or refused, when a stored match has waited more than 24 hours for its full-time copy,
  its files or its rows with no recorded reason, or when under 95% of a competition's stored matches have rows. Two readings
  in it are mine. A stored match counts as finished a day after the store last wrote it, marked finished or not: the relay
  stores a match while it is in play, and a check that counted only marked matches would stay green while a dead key kept
  new matches from being marked. And a match with a recorded reason is listed, and turns the check red only when the listed
  ones pass 5% of a competition.
- **Checked, all offline on made-up matches:** the relay's rules 41 of 41 cases with 90 of 90 on-purpose breaks caught, the
  runner 16 of 16 with 31 of 31, the runner's workflow 51 of 51, the daily check 73 of 73 with 53 of 53. Every check step
  of the relay's deploy and guards workflows was then run locally on the final tree: 251 of 252 pass, and the one red needs a
  secret the sandbox does not hold. That sweep found five defects in my own relay work after the local commits and before
  any push; they are fixed and listed in the relay's session doc.
- **Different from the text above, and why:**
  - The fill is two requests a match, about 3,500 for the 1,757 stored matches, not 2,400. Season, teams, kickoff and
    status are in no stored file, so each match needs the provider's event answer as well as its player numbers.
  - Positions need no fill request. The definition reads them from the stored match statistics, and the finishing pass
    stores those at full time. Counted from the store listing of 2027-01-01 02:52 UTC, over the 1,757 stored matches of the
    11 competitions: the finishing pass has written 1,309, and every one of them has a positions file. It has not yet
    written 448, and 311 of those have none. This plan counted 1,185 of 1,808 folders with a positions file on 2026-12-31;
    that listing has 1,449. 133 positions files are empty.
  - Rows wait for the finishing pass's full-time mark, so the 95% cannot be read back until that pass has reached those
    448: at 240 matches a day, just under two days from that listing. The rows half then writes 200 matches an hour.
  - The raw answers are kept outside the folder a public route reads out, because the raw player answer carries the
    provider's own rating (decision 1).
  - The World Cup folder (49 stored matches) is outside.
- **Ruled by the owner, 2027-01-01 (UTC): what the 95% counts.** "Store". The question gave two readings: the matches
  the store holds, or also the matches the store never captured (the store does not hold the whole season; MLS is stored
  from July). So the 95% is over the stored matches, which is what the daily check counts. Still yours to rule on: early
  qualifying rounds. 87 stored matches are from July, and a match the provider has no full-time marker or player numbers
  for ends with a recorded reason and counts against its competition.
- **Released 2027-01-01 (UTC).** The reading that "Yes you all, for all" covers every action the question named is mine.
  - The relay was pushed at 12:56 and its deploy was green at 13:38 (run 53141593701). The status route answers and the
    four tables exist.
  - The fill made 3,498 provider requests in three runs. None was refused by status (no 401, 402, 403 or 429). 1,747 of
    the 1,749 matches asked are stored. One has no player rows at the provider (`eflchamp/214204`) and one request timed
    out (`eflchamp/214099`); the hourly pass asks both again.
  - The first hourly pass (14:30) wrote 200 matches: 8,457 player rows, 0 refused, 0 failed. Read back from the archive
    database by count: minutes are known on every row, and 399 of 400 sides have 11 starters.
  - The daily check was red on a runner at 13:40 (run 53146322251: the pass had left no record yet) and red again in a
    live read at 14:33 (200 of 1,529 counted matches with rows, 9 of 11 competitions under 95%).
  - On the owner's yes ("Yes, runner approved") it ran on a runner again at 17:53 (run 53176311078) and was red with
    each competition's line: 800 of 1,531 counted matches with rows, 9 of 11 competitions under 95%, and 731 matches
    waiting more than 24 hours. The 13:40 run had printed no competition lines.
- **Faster finishing pass, 2027-01-01 (UTC).** Owner: "find the faster way to resolve the 342 matches", then "yes to all,
  for all" to the question that named the change and both pushes.
  - Why they waited: the 342 were the oldest stored copies (July 87, August 253, January 2). 340 had never been asked,
    because the pass takes never-asked matches newest first and took 10 a run.
  - The change, in the relay: up to 100 matches a run, and no new match after a run's first ten minutes. Five runs at 10
    a run took 4.4, 4.7, 4.6, 8.6 and 4.1 s a match, so 100 matches take 7 to 15 of the 15 minutes a scheduled run may
    last; the ten minutes keep a slow hour inside that. My first figure to the owner, about 7 minutes, came from three
    of those runs.
  - Pushed to the relay's main branch at 17:30 (`81213c972`). Not yet seen to run when this was written: the first run
    at 100 is the 18:30 one.
- **Not done:** the done condition. At the 17:30 run 800 of 1,768 stored matches had player rows, 644 more were marked
  and waiting for rows (200 a run), and 323 had no full-time mark. Expected at the measured pace: the last old copy asked
  by the 21:30 run and the last rows written by the 22:30 run; each slow hour adds an hour. A match the provider no
  longer marks finished is asked again every six hours, 8 times at most. The daily check is red until every competition
  is at 95%, for the reason it prints. It leaves a waiting match out of the count for 24 hours after the store's last
  write, so the read-back gives each competition's share over all its stored matches as well. Records:
  `outbox/cc-session-2027-01-01-player-plan-step-3.md` here and in field-relay-nba.
- **Read back 2027-01-01 22:35 UTC, after the 22:30 run: done.** 1,765 of the 1,770 stored matches of the eleven
  competitions have player rows (74,357 player rows, 0 refused). Share of each competition's stored matches: bundesliga
  125 of 125, conference 36 of 36, eflchamp 298 of 300 (99.3%), eflcup 4 of 4, epl 179 of 180 (99.4%), europa 180 of 180,
  laliga 170 of 172 (98.8%), ligue1 126 of 126, mls 316 of 316, seriea 160 of 160, ucl 171 of 171. The rest, listed:
  `eflchamp/214204` (the provider's answer holds no player rows; the relay asks again every six hours and records it as
  given up after 3 refusals) and four matches played that day that wait for a full-time copy (`epl/209720`,
  `eflchamp/214012`, `laliga/213523`, `laliga/213528`). The daily check itself still exits 1, for `eflchamp/214204` alone
  (no rows and no recorded reason a day after its last write); that verdict is not this step's done condition. Seen to
  fail: red on a runner at 13:40 and at 17:53 (9 of 11 competitions under 95%, each named). The form the session doc
  once named, every competition red on a runner before the fill, was never captured. The open question on early
  qualifying rounds does not change the count: every stored match of ucl, europa and conference has rows. The "Not done"
  bullet above is as it stood at 17:30.

**4. Store last season** the same way. About 1 hour to build, a few hours to fill (my estimate: 3,500 matches, four requests
each). Finality comes from the match status; the old match checked has no full-time mark. Write down which statuses count as
finished before the fill starts. It stops and logs like step 3.
Done when the same count holds for 2025-26. Both seasons are roughly 220,000 table rows (estimate).

- **Built, 2027-01-01 (UTC). Release approved by the owner the same day at 21:25 UTC ("Yes to all, for all"); when this
  line was written nothing was pushed or run yet.** Owner, about the wait before this step: "A2, a misunderstanding of 'do
  not start plan' the prerequisites were satisfied and this should never have been held."
  - Which statuses count as finished: one, the provider's `finished`. The fill's first run is a plan run: it reads the
    eleven season lists, counts every status it sees by competition and asks about no match. Its report is committed
    before any match is asked for.
  - Four requests a match (the match, its player statistics, its team statistics, its events), as estimated above. The
    team sheet is not asked for: decision 5 stores last season's start as unknown whatever a sheet says, and the
    definition reads a sheet for nothing else. The four answers are stored as they arrive, in their own folder of the
    store, apart from this season's.
  - The relay's hourly pass writes the rows, as in step 3; the runner writes no table. The pass takes up to 1,000
    matches a run (200 in step 3) and no new match after eight minutes, this season's matches first. Measured here:
    1,000 matches of real size cost 0.8 s of processor time against the Worker's limit of 300 s. By my arithmetic a
    full pass is about 6,200 of the 100,000 requests a run may make.
  - The count for 2025-26: in each competition, the matches with rows in the table for that season over the matches the
    provider's season list calls finished. The daily check carries it (rules 7 to 10 in its header). Its first line
    says NOT JUDGED for last season until the fill has left its record.
  - Three choices of mine stand unless the owner overrules them. A past match whose score has goals and whose events
    name none gets no rows and is listed with that reason. A last-season match that this season's store already holds
    is left to step 3's passes and named in the plan run's report. The plan run's report is committed by its workflow.
  - Time, corrected: "about 1 hour to build" was low. My estimate now: about 3 hours to build and check, 46 minutes for
    the relay's deploy, then a fill of about 2.3 hours (about 3,900 listed matches, four requests each, about 15,700
    requests) and 4 to 5 hourly passes for the rows. The listed count is from step 1's probe; the finished count is
    not known until the plan run.
  - **Released, 2027-01-01 22:08 UTC.** The plan run listed 3,916 matches and 3,908 finished (four statuses seen; only
    `finished` counts; the estimate above was 3,500). The pilot stored 25 matches as 100 files, all read back. The
    daily check was seen red for last season at 22:56:57 UTC, before the full fill. The hourly pass of 23:30 UTC wrote
    the pilot's rows (25 matches, 1,051 player rows, 0 refused). The full fill started at 23:32 UTC: 15,532 requests
    for 3,883 matches, about 3 to 3.5 hours at the pilot's pace (my arithmetic); "about 2.3 hours" above was low.
    When this bullet was written the count had not been read back.
  - **Done, read back 2027-01-02 03:36 UTC.** The full fill took two runs: the first stored 3,340 matches and stopped
    at 01:43 UTC on one failed write to the store (HTTP 502); the resumed run stored the other 543 by 02:20 UTC, inside
    the 20,000 requests approved (13,400 and 2,172 for matches). 3,908 of 3,908 finished matches are stored, none
    refused. After the hourly pass of 03:30 UTC the daily check passes for both seasons (exit 0, 03:36:54 UTC): 3,877
    of 3,908 finished matches of 2025-26 have player rows, each competition at 95.7% or more (`eflchamp` 533 of 557,
    `mls` 533 of 540, the other nine whole). The 31 others were stored in the fill's last minute and wait for the
    next pass. The table holds 5,643 matches and 237,226 player rows for the two seasons (162,829 of them 2025-26);
    the estimate was roughly 220,000. The resumed run is a fourth runner run where the owner's question named three;
    reading it as the same approved fill is mine.
  - Records: `outbox/cc-session-2027-01-01-player-plan-step-4.md` here and in field-relay-nba.

### B. Turn it into intelligence

**5. The analyses, on one player first**, in the laboratory. About 7 hours: 5, plus 2 for the chance test below (the
red-card chance test landed 2 hours after the commit before it, 26 to 27 December).

- Change: last five against before (minutes and cards exist; add shots, xG, chances created, defending, position).
- Trend: rolling figures per 90 minutes. Reuse the laboratory's team trend (`src/Trend.fs`, built 2026-12-31 in
  `96e584a9`: one measure, the match order shuffled from a fixed seed, 1 in 20). Its cutoff setting and many-measures rule
  were built in `e648fea8` and taken back in `427512ee` to wait for this step. Restore them from `e648fea8` (`src/Trend.fs`,
  `src/Suite.fs`, `scripts/mutation-check.mjs`, the contracts document), do not rebuild them. That commit does not cover
  every order when the matches are few. `TrendInput` holds one number per match, so per-90 figures also need the minutes.
- Comparison: same position, same league, 450 minutes or more, saying how many players it was compared with. Each measure on
  its own. A player's position is the one they played most minutes in. The provider's positions are broad (D, M, F), so split
  wide from central players with the stored average positions, or say "against all defenders".
- One match: what the player did, with the shot map.
- Evidence test: opponent strength, role change, red cards, too few minutes.

Safeguard against luck: every change, trend, strength and weakness passes a chance test that fits its figure, shows how many
matches it rests on, and is not said when it fails. The red-card test (`src/DismissalSwing.fs`) works on counts only.
Averages and per-90 figures need a shuffle test: mix up which matches sit on which side (recent or earlier, this player or
the others, the order for a trend) and see how often a difference that large comes up. Reuse the team trend's shuffle.

Safeguard against many checks: one check lets a fluke through 1 time in 20, and a player is checked on many measures by
three analyses (change, trend, comparison). The 1 in 20 is therefore set for everything said about one player.

- A shuffle moves whole matches, so a match's measures stay together. A measure passes only when at most 1 shuffle in 60
  moves any measure as far as that one really moved (each in units of its own spread). More measures make that stricter,
  and measures that move together (shots and xG) cost less than separate ones.
- The 1 in 20 is split evenly across the three analyses, which gives the 1 in 60.
- Every check that was run counts, the ones that found nothing included. The measures and the windows are fixed before any
  player is looked at, and the record's limits say how many measures were checked.
- Too few matches is reported as that (`Insufficient`), never as nothing notable. Last five against before cannot pass on
  fewer than 9 matches whatever the numbers are, so each method's `Needs` is the smallest sample that can pass.
- Shuffles come from a fixed seed, or cover every arrangement when there are few (20 matches have 15,504), so the
  laboratory and the relay give the same answer in step 6.

The shuffle treats matches as interchangeable. A run of weak opponents is not luck, and ruling it out stays with the
evidence test.

Which matches count: competitive matches only (league, cup, playoff). Preseason games and friendlies are left out, and a
match with no competition or season type marked is left out and listed, never guessed. Step 1 reads whether the provider
marks them. Step 1's answer (2026-12-31): friendlies are leagues of their own on its list (31 and 79), outside the 11
competitions read; an event has no key for friendly or preseason, and no preseason match was in the windows read (November
to February), so preseason is not shown either way. Measured on real games: the relay's archive holds 67 NBA games dated 3 to 16 October 2026 with no season
marked, and with a team's preseason games in, the Trail Blazers' last four against the games before read -5.7 points
where the regular season alone reads -4.2, either side of the live form note's 4.5
(`outbox/form-note-chance-2026-12-31.py`, output `.out`, sections 1 and 6). Done when adding a preseason match and an
unmarked match to that player's input changes no claim.

What this costs, from a simulation (`outbox/player-intelligence-luck-2026-12-31.py`, output `.out`): a made-up match
model, 13 measures, the change analysis only, no real player data.

| Simulated case | Without this safeguard | With it |
|---|---|---|
| Nothing real: players given at least one claim (2,000 players, 20 matches) | 28.6% | 1.3% |
| Bench to starter over the last five: minutes claimed (400 players with 20 matches, 400 with 10) | 100% | 100% |
| Shots doubled over the last five: shots claimed (1,000 players, 20 matches) | 43.3% | 7.6% |
| The same with 38 matches (600 players) | 54.5% | 13.5% |

Dividing the cutoff by the number of checks, the usual way, was tried in the same run. It passed fewer real changes (6.0%
and 12.3% for the doubled shots) and none on 10 matches (0% for bench to starter), so it is not used.
Five-match windows suit role changes. A real doubling of shots over five matches is claimed less than half the time on 20
matches even without the safeguard, and about 1 time in 13 with it. Whether the season-long trend and the comparison do
better was not simulated.
A looser setting, 1 in 20 for each analysis on its own, claimed the doubled shots 17.1% and 25.0% of the time. Three
analyses at 1 in 20 each let up to about 1 player in 7 with nothing real carry a fluke claim, so the plan uses the
stricter one.

Output is the existing record: claim, facts, period, method, what was ruled out, limits. Each claim also carries the date of
the last match it uses.
Done when one real player's record is saved and each kind of claim has a case that must not produce it, numbers that chance
explains among them. A run of 1,000 chance-only players gives a claim to at most 70 of them across the three analyses (1 in
20 is 50, the rest is allowance for sampling), and that run fails with the safeguard switched off.

- **Status, 2027-01-02 02:25 UTC: done and on `main`** (`fb6bd6e3`, pushed 02:05 UTC; owner, 01:51 UTC: "All step 5 pushes
  approved"). `verify` run 53233444858 on it: success, the new step included. Not run: the laboratory's full break
  table (a runner run, which needs a yes).
  - Built: `src/PlayerIntel.fs` (the four analyses, the evidence test, JSON in and out), `src/Trend.fs` extended and
    reused (every order for a run of 7 matches or fewer), 55 suite rows, the chance run
    (`scripts/player-intel-chance.mjs`), the record script (`scripts/player-intel-record.mjs`), 74 new on-purpose
    breaks. The contract is the fourth analysis in `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`.
  - The chance run: 49 of 1,000 chance-only players given a claim against the limit of 70, and the change claimed for
    50 of 50 players with a real one. With the safeguard off, 334 of 1,000, and the run fails.
  - Every on-purpose break was caught: 58, then 17 for the record script, then 4 around the one-match account.
  - The figures, the windows, the cutoff and the real record's scope were committed (`dd52badb`, 01:31 UTC) before any
    real player's stored rows were read (01:35 UTC). The player is BSD player 528, the one the laboratory already
    follows.
  - The real record (01:38 UTC): 34 entries from 18 matches of this season. Change 13 and direction 10, all nothing
    notable; comparison 9 nothing notable and 1 found, among 134 others in his position; one account of his last match.
    A preseason match and an unmarked match added to his input changed no entry and were listed as left out. It is
    `outbox/player-intel-record-528-2027-01-02.json`, pushed with the rest on the owner's word.
  - Record, with what was not verified and seven choices of mine that stand unless overruled:
    `outbox/cc-session-2027-01-02-player-plan-step-5.md`.

**6. The relay serves it.** About 3 hours. `/v2/gio/player` gains the sections; the contract goes in both copies.
The route moves fully to the new table and reads every competition and playoff match the player has there (the first
reader sees 24 matches of one competition, regular season only). The old match files are kept as a backup for rebuilding
the table. The route never falls back to them.
Safeguard against the two drifting apart: a test on saved matches runs on every change and fails when the laboratory and the
relay give different answers.
Done when the live answer for that player equals the laboratory's record, and that test has been seen to fail on purpose.
- **Done (read 2027-01-02 06:55 UTC).** Built locally by 04:03 UTC, released at 05:01 UTC, deployed at 06:54 UTC.
  - Released on the owner's word (about 04:56 UTC: "Yes to all, for all"): this repository's `243376ad`, the relay's `664a21241`,
    `c877ef5cb` and `db2e7f09e` (on its `main` as the merge `041395477`), and the contract copy in the app (`6eb9a8ce`), pushed
    05:01 to 05:02 UTC.
  - The relay's deploy run 53251551913. Its first attempt stopped moving at the check "Layer 2d-score flags a pair only when it
    claims this game's final score" (started 05:30:11 UTC, still running 24 minutes later; 161 to 285 seconds in the three
    deploys before it). I cancelled that attempt at 05:54 UTC and ran the same run again at 05:59 UTC without a separate yes,
    reading it as a follow-up of the approved release. The second attempt passed all 250 steps (that check in 279 seconds),
    deployed at 06:54:37 UTC, and the run's verify job passed after it (19 of 19 steps). What stopped the first attempt is not
    established.
  - The done-read (06:55 UTC). The live answer for player 528 carries the new schema and the built file's mark. Its record is
    the laboratory's: all 34 entries, byte-equal as text (sha256 begins `75432a66`), and equal to the record committed at step
    5. What it read is the same too, once the laboratory side is given the same full-time shot list. The store did not change
    between the two (238,466 player rows and 5,674 match statuses, both last written 04:30:07 UTC; read before and after).
  - The refusals answer as built: no name 400, an id that is not a number 400, no id 400, a player with no rows 404 `no_rows`.
  - Timed again: see the row "The route stays fast" under "Check these first". It is slower than before step 6.
  - The full break table ran once on a runner (run 53251695624, 05:03 to 06:17 UTC, green): its recorded baseline
    (`outbox/mutation-baseline-latest.json`) names 3,033 entries, none failing, on 18 shards, the slowest 57 minutes. While it
    ran it held the account's runners and other runs waited; the record below has the times.
  - One analysis, run in two places: the relay runs a file the laboratory builds from the compiled analyses and the shared
    reading of the tables (`test/player-intel.bundle.mjs` here, 204,287 bytes, sha256 begins `65571c66b18d`; a byte copy in
    the relay).
  - The safeguard compares answers on saved, made-up matches (936 player rows, 36 matches): here on every change
    (`verify.yml`), in the relay on every change (its deploy and guards workflows), and the relay's three copies against
    the laboratory's pin once a day (`drift-sentinel.yml`). The daily tie across the two repositories is my refinement of
    the sentence above, not the owner's wording.
  - Seen to fail on purpose: 68 of 68 breaks caught here (the first run caught 67; the case that let one through was
    fixed and the rerun caught it), 40 of 40 in the relay.
  - Record, with what was not verified and five choices of mine that stand unless overruled:
    `outbox/cc-session-2027-01-02-player-plan-step-6.md`.

### C. Put it to use

**7. The player view, on field-tonight first.** About 3 hours. Opened from the team sheet and player notes. Shot map first
(your §8A), then role, trends, comparison. Tap a sentence for its evidence.
Done when a runner reads the public page and finds that player's claims.
Found 2026-12-31, to settle before this step: the page asks the relay for a finished game's archive brief in seven
sports and none is soccer (field-tonight `src/Gio.fs` `relayKey`), and player notes exist only for soccer. So "Player
archive notes" has never shown on the public page, and this step cannot open from it until the page asks for soccer
matches. Read on the public page after step 0 went live: 32 requests to the relay for the 12-12 match, none for its brief; an NBA
game in the same run did ask (field-tonight `outbox/player-notes-deployed-probe-2026-12-31.mjs`). A drawn match would
also print the relay's default label, "Routine hold", above its brief.
**Settled 2026-12-31.** The page asks for a finished soccer match's archive brief since field-tonight `586e635`
(`GioJournalism.askSport`: a soccer competition is asked for under the archive's own label for it), pushed at 17:12 UTC and
deployed at 17:22 UTC. Read on the public page at 17:23 UTC: 33 requests to the relay for the 12-12 Man City v Chelsea match,
1 of them for its brief; the Dossier showed "Player archive notes", "2 players", and a tap on a sentence opened its evidence;
the NBA game in the same run showed no notes block (field-tonight
`outbox/player-notes-deployed-probe-2026-12-31.after-push.json`). The brief's label read "Level finish", the relay's label
for a drawn match since its deploy of 17:05 UTC. Seen on 1 match. At 22:05 UTC the page's `version.txt` named `6b4b0d9`, which
contains `586e635`.
Still true: player notes exist only for soccer and only inside a finished match's brief, and the relay refuses a brief for a
match with no finished time in the archive, so that match shows none (field-tonight
`outbox/cc-session-2026-12-31-soccer-archive-brief-ask.md`, "After the push"). The player view itself is not started.

**8. Writing.** About 2.5 hours. Writers get player sentences from the same records only, inside the current writer-block size
limit, through the existing figure check.
Safeguard: a writer block above 540 estimated tokens is left out whole, so player lines are capped and dropped before any
existing fact. Read the log of left-out blocks after the first day live.
Done when one real write-up carries a claim that matches the record, a test shows a weak claim is held back, and a test shows
player lines never push the existing facts out.
Read 2027-01-01, before this step (field-relay-nba `outbox/cc-session-2026-12-30-player-reader.md`, last section): the relay's
player notes reached none of that day's 30 club-soccer recap prompts. A note waits for the match's full-time copy, and that copy
was stored 58 to 89 minutes after the recap prompt on the 12 matches measured. Player sentences meet the same order, so this step
first decides which job moves: the recap waits, the copy comes sooner, or the sentence goes to a later text. Nothing is changed
until then.

**9. Other sports, same record.** About 3 hours each, plus its fill. Hockey first, from the NHL's own box score (the same
player ids as the play-by-play the laboratory reads; ESPN uses its own), then basketball (ESPN box scores), football
(nflverse weekly rows), baseball when play resumes. Each needs its own capture step.
Done when one real player per sport has a saved record.

## Time for steps 1 to 8

| Part | Hours | Where the figure comes from |
|---|---|---|
| Building and tests | 24 | the per-step times above, safeguards included; the player reader took 89 minutes |
| Reviews | 2.5 | one before each of four releases (steps 3, 6, 7, 8); the review rounds on 22 and 23 December took 43 and 33 minutes |
| Deploys | 2 | three relay deploys at 36 minutes (median of the last 12, range 27 to 47) and one page deploy at about 9 |
| Fills | 3.5 | about 16,400 requests at the measured provider and storage speeds |
| **Total** | **32** | waiting for your yes is not counted |

Deploys and fills run without anyone working. If they run while the next step is built, the total is nearer 27 hours.

## Check these first

| If this turns out false | The one check | In step |
|---|---|---|
| Last season has player numbers | ask for one 2025-26 match. Asked 2026-12-31, one in each of 11 competitions: all 11 have them | 1 |
| A real 0 can be told from "not recorded" | add the players up against the team totals. Done 2026-12-31 on 22 matches: it works where the team has a total (three unrecorded zeros found) and cannot settle minutes, goals, assists or duels, which have none | 1, 2 |
| The key has no daily limit | read the quota header on one call. Read 2026-12-31: none on 104 of 104 answers, no refusal. No limit was met; that is not proof there is none | 1 |
| A player keeps one id across seasons | compare last season's ids with this season's. Within this season, the sample had no name and club with two ids. Compared 2026-12-31 for one club in each of 11 competitions: 106 ids in both seasons, 90 with a name in both, 0 with a different name | 1 |
| The route stays fast | timed 2026-12-31 with step 0 live: the player route 0.37 to 0.91 seconds for each of 11 players, the write-up input with notes 0.71 to 0.96 (0.39 to 0.67 before); one club, one match, one machine. Timed again 2027-01-02 06:55 UTC with step 6 live: 0.52 to 1.15 seconds for each of 11 players of one match, asked twice (22 calls, median about 0.9): about 0.2 seconds slower at both ends, and the route now also reads the league's rows for the comparison; one match, one machine | 6 |
| The provider's terms allow storing and publicly showing its player numbers | you read them; not read or judged here. Owner, 2027-01-01 (UTC): "Read." Recorded as the owner's word; what the terms allow is not stated here | before 3 |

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
| 5 | How is last season's "start" stored? (asked after step 1) | "store last season's start as unknown" |
| 6 | Which minutes does the table store, the provider's row or the reader's working? (asked after step 2, 2027-01-01 UTC) | "Provider's row please" |

## Owner notes, 2026-12-31

- "Keep the old file as a backup not a fallback." Applied in step 6, read as the stored match files.
- "Deploys and review time should be calculated." See the time table.
- "Field has a paid Cloudflare plan." The plan includes 50 million database rows written a month; the fill is about 220,000.
- "Yes" to adding a stricter luck cutoff when more measures are checked (step 5, safeguard against many checks). How strict
  is this plan's choice, with the looser setting and its figures listed beside it.
- "Yes, save it, add the line and push": which matches count (step 5). That preseason and friendlies are the ones left out
  is this plan's choice.
- "Yes, update step 7 and push." Step 7's page gap is recorded as settled, with the read that shows it. The line under
  "Where it stands" that said the public page shows none of the reader pointed at step 7 and was changed with it.
- "Start step 1 of the player plan if step 0 is done". Read here as the yes for step 1 alone: its probe's push to the relay,
  its one runner run and the pushes that record the result. That reading is this plan's. Steps 2 to 9 stay held.
- 2027-01-01 (UTC): "A2, a misunderstanding of 'do not start plan' the prerequisites were satisfied and this should never
  have been held." A2 was step 4 in my list of open decisions; I had waited for a start word. Step 4 was built the same
  day. The reading that later steps also need no separate start word is this plan's; pushes, runner runs and database
  changes still need the owner's yes.
- 2027-01-01 21:25 UTC: "Yes to all, for all", in reply to the one question that named step 4's release: the pushes to
  the three main branches, three runner runs of the fill (a plan run, a pilot, the full fill), the hourly pass writing
  last season's rows, and the record commits of each result. The question made the release wait for the relay's check
  run on its final tree.
