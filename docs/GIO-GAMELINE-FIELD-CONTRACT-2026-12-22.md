# GIO and gameLine: field contract, migration order, safety-test evidence

Proposal, 2026-12-22, updated 2026-12-23. Belongs to section 8 of `CC-CMD-2026-12-14-gio-v1-vertical-slice.md`. Steps 0 and 1 are pushed, and step 1 is live (2026-12-23). Step 2a is pushed, deployed and read live (2026-12-23, section 6c). Step 2b is pushed; its deploy and live read are section 6d.

The owner forwarded two replies (ChatGPT, Gemini). Both say `/v2/gio` should serve the facts the game line holds. ChatGPT's condition: show this before any push.

## 1. Short version

- **Steps 0 and 1 change no output and no data model.** Step 1 is deployed (relay `869c44c08`, version `cd475b5e`); all 12 prompts from the first cycle after the upload carry a game line.
- **The migration keeps byte-identical:** every game line and its leaders record, the live-update hash, `/v2/games`, and every existing `/v2/gio` value except the two in section 4.
- **The migration adds** new fields to `/v2/gio`.
- **One thing cannot be done:** write today's line from GIO's existing fields. GIO mostly reads other ESPN feeds, and they disagree (section 2). The line has to come from the same scoreboard facts, which GIO then serves too.

## 2. What was measured

21 games, 7 league-dates (NBA, NHL, NFL, MLB, EPL, CFB; finished, plus 3 scheduled NBA). The real line function against the live `/v2/gio`. No game in progress was measured. Script and rows: `outbox/gio-line-parity-2026-12-22.mjs` and `.json`.

| fact | result |
|---|---|
| score | same, 18 of 18 |
| venue name | same, 21 of 21 |
| team name | differs, 19 of 21 (line "76ers", GIO "Philadelphia 76ers") |
| period scores | NBA, NHL, MLB same (9 of 9). **NFL and CFB: GIO has none (0 of 6)** |
| first broadcast | differs, 5 of 21 (line "TNT", GIO lists "ERADM, TNT") |
| market line | same when scheduled (3 of 3). After the game only GIO has it (18) |
| indoor | NBA, NHL agree. NFL, MLB, CFB: the line has a flag, GIO says null (by ruling) |
| leaders, NBA final | 18 of 18 of the line's are in GIO |
| leaders, NBA scheduled | 15 of 18. Toronto points: line RJ Barrett, GIO Scottie Barnes |
| leaders, NHL final | 15 of 15 |
| leaders, MLB | **GIO has none**, the line has 18 |
| leaders, NFL, EPL, CFB | **the line has none**, GIO has 18 |

The state words differ too: ESPN `in` and `post`, GIO `live` and `final`.

Found on the way, not fixed: ESPN puts NFL leaders on the game, not on the team (224 of 241 saved NFL events have no team leaders). The line reads only the team, so the brief writer almost never gets NFL leaders. Fixing it changes the line's text, so it is a separate change. Fixed in the relay on 2026-12-24 (owner: "#1, yes fix"): a side with no list of its own takes the categories of `competitions[0].leaders` whose player is on its team. ESPN names one player per category, so a side that leads none still has none (7 of 17 finals sampled).

## 3. Field contract

Every field is defined by the relay (`src/gio-v1.js`), mirrored in the lab, and described in both `CONTRACTS.md` copies. An absent value is null, never 0, "" or false.

### 3a. Facts in the line

Step 2a built the short name, rank, records, round, note and probable starter rows (section 6c). The other "missing" or "another feed's" rows are step 2b or 3.

| fact | scoreboard path | GIO today | proposed GIO field |
|---|---|---|---|
| short name | `team.shortDisplayName` | full name only | `competitors.*.shortName` |
| rank, 1 to 25 | `curatedRank.current` | missing | `competitors.*.rank` |
| records | `records[]`: total, home, road, vsconf | missing | `competitors.*.records{total,home,road,conference}` |
| score | `competitors[].score` | present | unchanged |
| status words | `status.type.description` | missing | `status.detail` |
| clock, period | `status.displayClock`, `status.period` | missing | `status.clock`, `status.period` |
| live situation | `situation` | missing | `situation`, shape by sport |
| period scores | `linescores` | none for NFL, CFB | fill `competitors.*.linescores` |
| goals, red cards | `details[]` | missing | `scoring{goals[],redCards[]}` |
| round, note | `type.text`, `notes[0].headline` | missing | `context.round`, `context.note` |
| series | `series.summary` | another feed's | `scoreboard.series` |
| market line | `odds[0]` | another feed's (`market`) | `scoreboard.odds` |
| indoor | `venue.indoor` | ruled value (surface or roof) | `scoreboard.indoor` |
| first broadcast | `broadcasts[0].names[0]` | another list (`streams`) | `scoreboard.broadcast` |
| team leaders, top 3 | `competitors[].leaders`; football once play starts: `competitions[0].leaders` by team id | another feed's (`leaders[]`) | `competitors.*.teamLeaders`, with `window` |
| probable starter | `probables[0]` | missing | `competitors.*.probable{player,wins,losses,era}` |
| venue name | `venue.fullName` | present | unchanged |

`situation`: football `{downDistanceText, down, distance, isRedZone, lastPlay}`; baseball `{outs, balls, strikes, onFirst, onSecond, onThird, lastPlay}`; others `{lastPlay}`.

In the saved events, probable starters appear for NHL (goalies) and MLB (pitchers) only, and ranks for CFB only. The NHL goalie sample carries no statistics.

### 3b. Facts GIO holds and the line does not (all unchanged)

| GIO field | source, first present wins | provenance group |
|---|---|---|
| `id`, `archiveId`, `espnEventId`, `identity` | slate, archive | identity |
| `sport`, `league`, `state`, `start` | slate, archive | none |
| `venue.city`, `venue.state` | summary, NHL, BSD (state: summary) | venue |
| `broadcast.streams`, `hasOta` | slate, NHL | broadcast |
| `market` | summary | market |
| `leaders[]` | summary, NHL | leaders |
| `context.brief`, `briefType` | archive | brief |
| `context.injuriesCount` | BSD, summary | injuries |
| `context.suspensionsCount`, `unavailablePlayers` | BSD | injuries |
| `context.seasonSeriesSummary` | summary, NHL | series |

### 3c. Absence, attribution, freshness

| state | meaning |
|---|---|
| `ok` | a value is present |
| `empty` (new) | the source was asked and answered "none" (a 0-0 match has no goals) |
| `unavailable` | the source was asked and did not supply it |
| `not_attempted` | the source was not asked (this is "unknown") |
| `not_applicable` | the game's state means none can exist |

- **Stale** is not added. GIO is assembled on each request and not stored, so there is no old record that could be stale.
- New states go in `provenance.groups` only. field-tonight's decoder rejects an unknown word in `provenance.sources` and would drop the whole record.
- New groups: `team`, `status`, `situation`, `scoring`, `probables`, `scoreboard`, each `{state, source, fetchedAt}`. Step 2a serves `team`, `probables` and `scoreboard` as `{state, source}`: `fetchedAt` waits for the probe below.
- **Time is per source, not per fact.** ESPN sends no observation time for a fact (752 of 5,261 saved events sampled: only video highlights carry one). Every fact in a group comes from one response. Whether the relay can learn a cached response's real fetch time is unverified; it gets a probe before it is built.
- **One source never erases another:** the existing rule (first present value wins; an empty list counts as absent) stays, and each new two-source field gets a check row.

| source | relay cache |
|---|---|
| scoreboard, slate read | 15 s |
| scoreboard, brief cron | no cache setting on the fetch |
| summary | 30 s live, 300 s otherwise |
| NHL native | 30 s live, 300 s otherwise |
| BSD | edge cache (`caches.default`): event and venue 300 s; lineups 3600 s confirmed, 120 s predicted, otherwise not stored |
| archive | stored rows |

**Fetches.** There is no stored GIO record to reuse. The brief cron keeps the scoreboard fetches it makes now and adds none; it calls the fact reader, not `/v2/gio`. `/v2/gio` needs the raw scoreboard event and would use the slate's URL and cache key; whether that is a cache hit is to be measured. `_espn=off` must switch this read off, as it does the summary.

## 4. What changes in existing fields

1. `competitors.*.linescores`: null becomes numbers for NFL and CFB.
2. `leaders[]`: the cap of six goes (decision B).

field-tonight's decoder reads only the fields it names, so added fields do not reach it (from reading the decoder, not from running it).

## 5. Migration order

One commit per step. This replaces the order of tasks 1 to 3 in section 8: the line moves first, because tests already hold it.

| step | change | done when |
|---|---|---|
| 0 (built) | pin the line | section 6 |
| 1 (built) | `scoreboardFacts(ev)` in new `src/game-facts.js`; the line is written from it. No `/v2/gio` change | met on 2026-12-23, section 6b |
| 2a (deployed) | `/v2/gio` serves records, rank, short name, round, note, probables | for every saved event, what GIO serves equals what the line used; a broken field turns the check red; lab parity green; both `CONTRACTS.md` updated; the ESPN-off verifier passes |
| 2b (deployed; soccer, NBA and college football read live, ESPN-off verifier passed, section 6d) | `/v2/gio` serves status, situation, goals, red cards, `scoreboard.*`, team leaders | the same, plus one live read per sport shape as games allow |
| 2c (deployed) | team on each goal and red card; shootout kicks out of goals | section 6g; deployed, served values read |
| 3 (deployed) | period scores for NFL and CFB | met on 2026-12-23, section 6e |
| 4 (deployed 2026-12-24) | leaders cap | every category in the summary is served; section 6h |
| 5 (prototype and field-tonight deployed 2026-12-24; the hockey fault found after it is fixed, section 6i) | consumers, one at a time: prototype page, field-tonight | each reads a new field only after it is live on the relay; section 6i |
| 6 (deployed 2026-12-24) | team statistics | section 6f; the hold was lifted 2026-12-24 |

Not in scope: injuries in prompts (one more fetch per game, so it needs a cost ruling).

## 6. Safety-test evidence

Run at relay commit `68314c77c`, clean tree:

```
node scripts/check-game-line-golden.mjs
  PASS: 65 passed, 0 failed; 32 real events; covered 69 of 73 variants
  NOT covered (no real event in the fixture): baseball:in, live:red-zone, live:count-and-outs, live:runners
node scripts/mutate-game-line-golden.mjs
  PASS: 35 of 35 breaks caught, on a clean control
  not exercised: red zone mark, outs word, runners word
node scripts/game-line-test.mjs
  game-line-test: ALL 6 SPORT-FAMILY & HASH ASSERTIONS PASSED
node scripts/check-figure-window-record.mjs
  ok 411 assertions (48 real scoreboard events, NBA and NHL)
```

Full gate run on the first of the two relay commits: 437 of 445 commands passed first time. Two failures were caused by this work and are fixed in the second commit; the whole run was not repeated after the fix. Four fail the same way on `main`, one passed when run alone, one timed out, and 13 shell lines were left out.

**What this does not show:**
- Four variants have no real event: in-progress baseball, football red zone, outs and count, runners. The three breaks the golden test cannot see each turn the older synthetic test red. Closing it needs a live capture: an MLB game in progress, and a football drive inside the 20.
- The tests hold the line function, not the whole brief prompt. Odds notes and the table line are added outside it and are not touched by these steps.
- Nothing compares old code with new yet, because the new code does not exist. Step 1's done condition does.

## 6b. Step 1 evidence (2026-12-23, relay commit `c24898f47`)

Old and new code, line and leaders record compared:

- 10,524 real events (5,263 fetched again for this, plus the 5,261 saved before): 0 differences.
- 200,000 damaged copies (values removed, nulled, padded or mistyped): 0 differences; 469 make both versions throw.
- The comparison can fail: two deliberately broken copies gave 96,261 and 22,398 differences.

Both golden files pass unchanged. The line builder reads the event only through the new reader, and a test fails if it reads it directly.

**Red zone, closed 2026-12-23** (relay commit `b7ac7a825`): a live college football event (Toledo at Georgia Southern, 3rd and 4 at the 20) is now a golden case, its line written by the old code. 33 events cover 70 of 73 variants and 43 of 43 breaks are caught. The three left (in-progress baseball, outs and count, runners) need an MLB game.

**Gate run, 2026-12-23:** every script step of the relay's deploy and guard workflows was run on step 1 (445 commands). No failure was caused by the change: 439 passed first time; 4 need secrets this container lacks and fail the same way on `origin/main`; one long harness was rerun in parts (433 of 433 breaks caught); one check failed only because it read that harness's leftover copies. 13 shell lines in the workflows were not run. 141 tree-reading gates were run again on the newest code commit: 0 failed.

## 6c. Step 2a evidence (2026-12-23, local; relay and laboratory)

| done condition | result |
|---|---|
| what GIO serves equals what the line used | 10,524 saved team events: 0 differences against an independent reader and the line's text; earlier fields unchanged |
| a broken field turns the check red | relay 175 of 175 mutations, laboratory parity 112 of 112, laboratory GIO table entries 205 of 205 |
| laboratory parity | 223 of 223 cases |
| both `CONTRACTS.md` | same text in both, pushed 2026-12-23 |
| the ESPN-off verifier passes | its self-test and 174 of 174 mutations pass; on the route run locally, 16 ordinary and 16 ESPN-off reads over seven leagues pass its two new rules. Deployed run 51241662509 after deploy 51235407209: 47 of 47 checks pass |

- The verifier's same-game check compared competitors whole, so it would have failed on the first ESPN-off read after deploy. It now compares them without the four scoreboard fields.
- `context.round` is null on every saved event: ESPN's competition `type` carries only an id and an abbreviation.
- Not measured: whether the extra scoreboard read hits the cache the slate filled.

## 6d. Step 2b evidence (2026-12-23; relay and laboratory)

| done condition | result |
|---|---|
| what GIO serves equals what a second reader finds | 10,524 saved team events: 0 differences |
| a broken field turns the check red | relay 194 of 194 mutations, laboratory parity 128 of 128 |
| laboratory parity | 227 of 227 cases |
| both `CONTRACTS.md` | same text, pushed |
| the ESPN-off verifier passes | self-test and 194 of 194 mutations pass; on the route run locally, the ESPN-off reads carry none of the new fields. Deployed route, 2026-12-24: passed 49 of 49 (relay run 51672804131), after two failed runs (below) |
| one live read per sport shape | soccer done on the deployed route (below); the other sport shapes are not read live |

Live soccer reads, deployed route against ESPN, 2026-12-23 (`scochamp`; all after relay deploy run 51412434805):

| read (UTC) | match and minute | result |
|---|---|---|
| 19:34 | Arbroath v Inverness, 4' | in play, 0-0; 8 of 8 compared blocks equal; `situation` reads unavailable because ESPN sends none |
| 19:45 | the same, 15' | 0-0, no goal or card on either side; leaders, records, odds and venue served |
| 20:57 | Ayr United v Greenock Morton, 55' | red card G. Gillespie 20', the same player and minute; score and clock the same |
| 21:11 | Arbroath v Inverness, 85' | Inverness goal, L. Stewart 84', `penalty` true, the same; score 0-1 and clock the same. The Inverness shot leader still read C. Macleod 1; 13 seconds later it read L. Stewart 2, as ESPN did |

- A goal or a red card carries no team side: the field table did not ask for one.
- ESPN's soccer pre-game leaders repeat a category ("goals" and "goalsLeaders"); served as sent.
- College football events carry no `details` list, so goals and red cards read `unavailable` there.

Later live reads (2026-12-24, about 00:12Z), deployed route against ESPN's scoreboard: two NBA games in the first quarter (`401910172`, `401910173`) and one college football game at halftime (`401874413`). Team leaders, last play and the football period scores (10, 21 and 0, 0) equal ESPN's. One first NBA score read was 3 behind ESPN and five re-reads about 25 s apart matched; the cause was not established. NHL, NFL, college basketball, WNBA and MLB are still not read live.

The deployed ESPN-off verifier, 2026-12-24 (coverage of the passing run: 15 covered slates, 2 final games, 1 control game, 1 read with ESPN left out, 3 refusals):

| relay run | result | cause |
|---|---|---|
| 51651771825 | no game read | it stopped after 8 slate reads, inside two days with no game in its leagues |
| 51655526005 | 46 of 49 | it predated the team statistics of step 6, which are null with ESPN left out; BSD also did not return the venue once |
| 51672804131 | 49 of 49 | both fixed or, for BSD, answered: the venue city came from BSD |

## 6e. Step 3 evidence (2026-12-23; relay and laboratory)

Period scores for NFL and CFB come from the scoreboard event the route already reads, when neither the slate nor the NHL gave a list. Before the change the deployed route served `null` for NFL `espn:401873133` and CFB `espn:401874297` (read about 17:50Z).

| check | result |
|---|---|
| what GIO serves equals what a second reader finds | 10,524 saved events: 586 football, 480 served, 0 differences; none served for another sport |
| quarters add up to the final score | 954 of 954 finished football sides |
| a broken field turns the check red | relay 201 of 201 mutations, laboratory parity 137 of 137 |
| laboratory parity | 238 of 238 cases |
| both `CONTRACTS.md` | same text, pushed |
| the deployed route serves one game of each | met, 19:34 UTC (deploy run 51412434805): NFL `espn:401873133` and CFB `espn:401874297`, both equal to ESPN, linescores source `espn_scoreboard` |

## 6f. Team statistics: scoped, held, then built

Owner, 2026-12-23: "please scope and hold on them". Lifted by the owner 2026-12-24 ("Yes to all, for all"). Built and deployed 2026-12-24; see "Built" at the end of this section.

Measured about 19:50Z, one game per sport, read from ESPN:

| sport | game | scoreboard stats | summary box score stats | both teams, estimated bytes |
|---|---|---|---|---|
| NBA | 401910169, final | 16 | 25 | 1,800 |
| college basketball | 401921813, final | 15 | 25 | 1,800 |
| WNBA | 401857158, 2026-08-20 | 16 | 25 | not measured |
| NFL | 401873133, final | 0 | 25 | 1,700 |
| college football | 401874297, final | 0 | 15 | 1,000 |
| NHL | 401892983, final | 6 | 14 | 900 |
| MLB | 401908045, 2026-10-27 | 8 | 171, in 4 groups | 13,800 |
| Premier League | 401878739, final | 9 | 28 | 1,800 |
| MLS | 401937601, final | 9 | 28 | 1,800 |
| Scottish Championship | 401878501, live | 9 | 27 | 1,700 |

Bytes are counted from the summary names with a 4-character placeholder value, not from a served payload. The live Scottish GIO was 2,679 bytes.

What the measurements settle:

- **Source: the summary.** The scoreboard has nothing for football. The route already reads the summary (cached 30 s while live, 300 s otherwise), so no new upstream call.
- **A list, not an object.** The NFL box score names `interceptions` twice.
- **Only once the game has started.** Before the start the summary box score holds season figures (NFL 8 per-game averages, NHL 11, Premier League and Scottish Championship 4). Filled then, they would read as this game's.
- **No expected goals.** ESPN's soccer lists carry none. BSD has them; adding BSD figures is outside this scope.

Proposed shape (what was built differs as noted under "Built"):

1. `competitors.away.statistics` and `.home.statistics`: `[{name, value}]`, ESPN's names, order and `displayValue` strings as sent (a value such as made-attempted stays one string); `null` when absent or before the start.
2. `provenance.groups.statistics`, source `espn_summary`.
3. One check for every value against a second reader of saved summaries, mutations, the laboratory mirror and parity, both `CONTRACTS.md`, one live read per sport as games allow.
4. First consumer in the same change: the prototype page. field-tonight already shows soccer figures from BSD and needs no change.

MLB was held out of that first build for the owner to choose among 171. Ruled 2026-12-24: "Basics first, advanced metrics available but hidden at first". What was built from that is under "Baseball", below.

### Built (2026-12-24; deployed the same day, relay run 51505321885)

1. `competitors.*.statistics`: `[{name, label, value}]`. `label` was added to the proposed shape, because the page shows ESPN's label and would otherwise show the raw name. A figure with an empty value is left out (none seen in 1,684 saved figures).
2. Served when the summary's own status says in play or completed. Scheduled and postponed games give `null` and `not_applicable`. An abandoned or suspended match has not been sampled; it is treated the same way.
3. Baseball, as first deployed: `null`, `unavailable`, `reason: grouped_figures_not_served` (replaced by "Baseball", below).
4. The prototype page's "Team Box Score" table, which it built itself from ESPN's summary, now reads these lists. It shows the same choice of figures. Before the start it now shows no table; it used to show season figures (streak, points per game, last ten) under that heading.

| check | result |
|---|---|
| relay: served lists equal a second reading of 4 real captures (NBA, NFL, college football, Premier League) | pass; red before the change |
| relay: every deliberate break of the GIO check | 215 of 215 caught |
| laboratory parity, including each box score with one value emptied | 283 of 283 cases equal |
| laboratory: mirror self-test, checker self-test, 10 new breaks | pass, pass, all caught |
| prototype page rows, red on the old page | 36 of 36 pass, 28 of 28 breaks caught |

### Baseball (built locally 2026-12-24; not deployed)

1. Each figure also carries `group` (batting, pitching, fielding) and `advanced`. A name repeats across groups, so a consumer keys on group and name.
2. 21 basic figures, then 38 advanced. The rest of ESPN's 171 are not served.
3. Probe: 40 finished games of 2026, 80 team box scores. Many entries are the same in every game (`gamesPlayed`, ratings, WAR) or are ESPN's 0 for a ratio with nothing to divide by.
4. Three figures are not served because a second reading did not match: ground balls plus fly balls against at-bats less strikeouts (57 of 80), `runsCreated` against the basic formula (53 of 80), pitching balls in play average (26 of 80).
5. No MLB game in play has been read. It is the off-season.
6. Consumers: the prototype page and the field-tonight Dossier show the basic figures, with the advanced ones closed until asked.
| the deployed route serves them | yes: relay run 51505321885 |

Related, outside this scope: `/v2/games` sends shots on target as a fixed 0 with `hasStats` false for soccer read from ESPN, and `/soccer/xg` already serves some of the same ESPN match figures for MLS (`CC-CMD-2026-06-30-soccer-stats-dual-source.md` in the relay's client).

## 6g. Team on goals and red cards, and shootout kicks: built (2026-12-23)

Owner asked for the scope ("Want me to scope adding the team to goals and red cards?" "Yes"). The owner then wrote "Yes push all". Built and deployed the same day; the results are under "Built" at the end of this section, and the measurements and proposal below stand as scoped.

### Measured (ESPN soccer scoreboards, the 19 soccer league keys the slate serves, read 2026-12-23 about 21:00Z)

2,725 events from August to 22 December, 2,628 of them finished. ESPN returns at most 100 events for one league and month, so the busiest months are not complete.

| question | result |
|---|---|
| goal entries that carry a team (8,354, shootout kicks included) | every one, and it is one of the two competitors |
| red cards that carry a team (445) | every one |
| goals counted by that team, shootout kicks set aside, equal the final score | 2,628 of 2,628 matches |
| own goals: which team the entry names | the team that gets the goal, 243 of 243; the scorer's own team 0 of 243, so nothing is flipped |
| events with a team abbreviation missing | 0 |
| events where both teams share an abbreviation | 1 (Europa League `401915555`, Celtic and Celta Vigo, both `CEL`) |
| matches with shootout kicks | 50 |

### Found: shootout kicks are served as goals

ESPN lists each scored shootout kick in the same `details` list, with `scoringPlay` true and `shootout` true. `scoringFacts` does not read `shootout`, so it counts them as goals.

- Deployed `/v2/gio`, `efltrophy` `espn:401936575` (22 December): score 2-2, `scoring.goals` has 9 entries, 5 of them kicks.
- `buildGameLine` run on the same event writes eight names after `Goals:`, four of them kicks. That is the line prompts are built from.
- All 50 shootout matches in the read are affected. The defect was in the line before the GIO served these lists (step 2b moved the reader unchanged).

### Proposed

1. Each goal and red card entry gains `side` (`home` or `away`, the keys of `competitors`) and `teamAbbr` (as `leaders[]` has). `side` is there because an abbreviation alone cannot tell Celtic from Celta Vigo.
2. An entry with `shootout` true is left out of `goals`. The result stays stated: `context.note` says who advanced on penalties in 49 of the 50 matches; the other (MLS `401933721`) says who won the series.
3. The game line names the team by its short name after the player, for example `E. Haaland (Man City) 23'`. This changes the prompt text, so the pinned lines change with it (8 `Goals:` and 1 `Red cards:` in the variants fixture).

### What has to change

| place | change |
|---|---|
| relay `src/game-facts.js`, `scoringFacts` | the side and abbreviation; skip shootout kicks |
| relay `src/game-line.js`, `formatSoccerDetails` | the team in the text (item 3) |
| relay checks | the second reader in the GIO check, a shootout fixture (none is pinned today), one mutation per rule, the game-line fixtures |
| `CONTRACTS.md`, both copies | replace "NO entry says which team" |
| laboratory | the GIO mirror and the parity check |

One page calls `/v2/gio`: the client's `prototype.html`. field-tonight had a decoder (`src/Gio.fs`) that only its test suite used, so no screen there was affected (section 6i says what changed later). (This paragraph said two pages until 2026-12-24.) `prototype.html` did not read `scoring` then, so the added fields broke nothing. The game line reads the same facts.

Not covered: the BSD path serves no goals or cards; yellow cards are not served; the shootout score itself (`shootoutScore` on the ESPN competitor) is not served and could be added beside item 2.

### Built

Relay `88f14ee2b` (on `main` through `a6a849c4e`), deploy run 51449990874. Both `CONTRACTS.md` copies carry the two fields and the shootout rule. No laboratory code changed: the mirror passes `scoring` through, and the parity check agrees on 239 of 239 cases against the new relay code.

Read on the deployed route after the deploy, each compared with ESPN's own entries or score:

| match | served |
|---|---|
| `efltrophy` `espn:401936575` (2-2, shootout) | 4 goals, 2 home and 2 away; 9 before the deploy |
| `scochamp` `espn:401878500` (Ayr 1-0 Morton) | J. Murphy 83' `home` `AYR`; red card G. Gillespie 20' `away` `MORT` |
| `scochamp` `espn:401878501` (Arbroath 0-1 Inverness) | L. Stewart 84' `away` `ICT` |

The game line is prompt text and was not read on the deployed Worker; its evidence is the pinned lines (34 events, 49 of 49 breaks caught).

## 6h. Step 4 evidence (2026-12-24; relay and laboratory)

The cap of six on `leaders[]` is gone. ESPN's summaries list 6 categories in all for basketball and hockey, 8 to 10 for football and 4 to 10 for soccer (sampled 2026-12-24; no category repeated within a team).

| check | result |
|---|---|
| two real captures with more than six categories | red before, pass after |
| relay: every deliberate break | 208 of 208 caught at this step |
| laboratory parity | 241 of 241 cases; a capped copy of the mirror fails 2 |

## 6i. Step 5 evidence (2026-12-24; client)

The prototype page's Game Intelligence block shows the newer facts: occasion, status, period scores, situation and last play, goals and red cards with their team, probable starters, records and rank, and the box score. Its own "Records:" line, built from ESPN's summary, is gone. "Stat Leaders" was not moved: `leaders[]` carries raw category names.

| check | result |
|---|---|
| page rows, the new ones red on the old page | 50 of 50 pass |
| every deliberate break of the page | 42 of 42 caught |
| the page against the deployed relay, two games in play (about 01:11Z) | 8 of 8 rows each |
| the page as the site serves it (app deploy run 51512684361) | byte for byte the repository's; two live games showed the rows |
| deployed relay against ESPN, 14 games (04:50Z) | figures identical 14 of 14; leader entries equal 14 of 14 |

**field-tonight:** no screen there called `/v2/gio`, so there was nothing to switch.

**field-tonight, later on 2026-12-24 (owner: option 1; commit `f3a56d6`, pushed and deployed: the live `version.txt` read equal to it).** The Dossier has one new block read from `/v2/gio`, with only what the page lacked: down and distance or outs and the last play for a game in play, team figures, and injury counts (not for the NFL). Soccer is never asked. Its decoder now keeps a record whose `id`, `sport`, `league` or `state` is null. Confidence gate there 15 of 15; the deployed page has not been rendered.

**Found after that deploy:** the page asks with ESPN's event id, and for the NHL the relay answered 404 (4 of 4 games of 2026-12-22; the five other sports asked answered 200). Fixed the same day (relay commit `ea4afc3c8`, deploy run 51629795277): on the deployed relay 27 of 27 NHL ids of 2026-12-20 to 12-22 answer, and in the field-tonight build against it 11 of 11 NHL Dossiers of 12-22 show the block. The deployed page's own address was not loaded then; it was at 22:33Z the same day (NHL 2026-12-22 event 401892983 and an NBA game, both PASS; field-tonight `9975e17`).

## 7. Where the replies and the measurements differ

- Removing the six cap, or capping at three per team, does not make GIO match the line. They read different feeds.
- Three per team drops as many categories as today, only split evenly. On 38 games the cap dropped rushing, receiving, sacks and tackles (NFL, CFB) and saves and defensive interventions (EPL, MLS), for the second team listed.
- No assists category was dropped in those games. That part was not reproduced. WNBA had no game on the date tried.
- "Reuse the fact an existing GIO record holds" has nothing to reuse: no GIO record is stored.

## 8. Decisions for the owner

Both replies the owner forwarded on 2026-12-22 agree with the recommendation on A and B, and work proceeds on them unless the owner says otherwise. C waits for the owner's own yes.

- **A. Where two feeds disagree** (leaders, market line, indoor, broadcast, series): serve both, named by feed (recommended: the line stays identical), or choose a winner now (changes the line's text).
- **B. Leaders cap:** keep every category the summary sends (recommended), or three per team.
- **C. Push:** done on the owner's yes, 2026-12-23: relay `869c44c08`, lab `7cf6375a`.
