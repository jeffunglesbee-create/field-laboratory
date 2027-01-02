# GIO phase three: the intelligence record and the analysis contracts (2026-12-26)

Plan: `GIO-DEVELOPMENT-PLAN-2026-12-26.md`, sections 6 and 7. Code: `src/Intelligence.fs`. What the compiler refuses:
`GIO-INTELLIGENCE-PROOF.md`. Built on: `Journalism.TimeWindow`, the phrase a paragraph may use for a period.

## 1. The record

| the plan asks for | where it is |
|---|---|
| subject and canonical ids | `Subject`: kind, name, one or more provider ids, joined by id or by a named rule. A FIELD id of our own joins the list when the crosswalk exists (`GIO-IDENTITY-LINKAGE-AUDIT-2026-12-26.md`, section 6) |
| claim | `Claim`: `Measured` or `Inferred` |
| supporting facts and sources | `Datum`: `Reported` (provider, route, field, fetch time) or `Computed` (named arithmetic over facts) |
| time period | `Window`: a prose phrase (`Named`) or one match by its day (`WithinMatch`) |
| method | `Method`: name, version, fewest observations |
| confidence | `standingOf`, derived: `Counted`, `AlternativesRuledOut`, `Open n`. No score is invented |
| competing explanations | `Inferred` carries at least one `Alternative`: untested, ruled out, or still possible |
| measured against inferred | the two claim cases |
| freshness and limits | `asOf`, the oldest fetch time under the finding; `Limits` |

## 2. What an analysis answers

| `Outcome` | the plan's status |
|---|---|
| `Found` | ok |
| `NothingNotable` | empty |
| `Unavailable` | unavailable |
| `NotApplicable` | not applicable |
| `Insufficient have need` | looked, too little to conclude |

Not attempted is an analysis that was not run: it has no outcome.

## 3. The five analyses

Each takes a `Scope` (subjects, measure, window) and answers with an `Outcome`.

| analysis | input | what it may claim |
|---|---|---|
| change detection | readings over a match or season, and a pivot | the measure before and after (`Measured`) |
| trend | one value per match, oldest first | a direction over those matches |
| contextual comparison | one value and a named population | where the value sits in it |
| event analysis | events, one of them, a span of minutes | what happened either side; that the event caused it is `Inferred` |
| evidence evaluation | a finding, one alternative, further facts | `testAlternative` |

## 4. Not built

- No analysis is implemented. Change detection is the next step, on one real match (plan section 12).
  (Superseded: event analysis, change detection and trend are built; see the sections below. Contextual comparison is not.)
- No FIELD id: a subject carries provider ids only.
- No wire form. The JSON for the relay and field-tonight is written with its first consumer, so it has one.

## The first analysis: the shots either side of a dismissal (`src/DismissalSwing.fs`, 2026-12-26)

**Input:** `EventInput<Happening>`. `Scope.About` holds the match and its two teams (and may hold others). `Events` are
`Shot`, `Goal`, `Substitution`, `Dismissal` and `FullTime`, each with its side and its source; `Minute` is the minute plus
added/100. Own goals and shootout kicks are left out of the shots by the caller. `Around` is the dismissal. `Span` is the
minutes either side that are read.

**Output:** `Found` only when each side of the card has five shots, a side's share moved by twenty points or more, and a
split that uneven comes up by chance less than 1 time in 20 (version 3, below). `Unavailable` when the record does not reach full time, holds no shot at all, or a shot or the card has no side in the match. `Insufficient`,
`NothingNotable` and `NotApplicable` as named. A record with no shot answered `Insufficient` until 2026-12-27 (owner's
"say there's no shot data"): its shots are missing, so there is nothing to be short of. No finding changes, and the
version stays 3.

**Claim:** inferred, never measured: the count is a fact, and that the dismissal moved it is a reading. Beside it: a side
that was behind (chasing), the next changes after the card (ruled out only when at least five shots before them already
showed the move), and, when the record holds neither, chance, marked untested.
Version 2 (same day) adds added time: when any shot after the card was taken in added time, it is named too, with the
gainer's count inside and outside it. It is ruled out only when at least five shots after the card and outside added time
already show the move. It never takes the place of the chance line.

Version 3 (2026-12-27, owner's "Yes") adds the chance test: Fisher's exact test, two-sided, on each side's shots before
and after the card, at 0.05. A move of twenty points that fails it is `NothingNotable`, saying chance can do it. The same
bar applies to every spell that would rule an explanation out (the shots before the next changes, the shots outside added
time). Every reported swing now names chance as still possible, so this analysis never says the other explanations are
ruled out. This replaces "chance, when the record holds neither, marked untested" above.

The test takes shots as independent. They are not quite: on 140 matches with no dismissal, read at 258 made-up card
minutes, the whole rule reported a swing in 7.9% of trials (48% under version 2), against 21% of 141 matches with a
dismissal (59%). Read 2026-12-26 from the relay's stored BSD copies.

**Counts without a reading** (`DismissalSwing.account`, 2026-12-27, owner's "1 please"): where the analysis draws nothing,
a page may still show what the record holds: who was sent off, the shots before and after the card taken by the side with
the extra player, the score before the card's minute, the next changes, added time, and, with five shots a side, how often
chance alone makes counts at least that uneven. It is not an `Outcome` and claims nothing: no finding, no alternative,
no standing. `None` for a record with no shot in it (the shots are missing, so none is counted), a shot or card with no
side, or an event that is not a dismissal. A record that stops before full time is counted "as far as the record goes".
The version of the method is unchanged: no verdict changed.


## The second analysis: one player's run of matches (`src/PlayerRun.fs`, `src/Change.fs`, 2026-12-26)

**Change detection** (`Change.shift`). **Input:** `ChangeInput`: a series of observations and the pivot. **Output:**
`Found`, measured, when the two averages differ by the rule's `Move` or more; `NothingNotable` with both figures when
they do not; `Insufficient` when either side holds fewer observations than the method needs. It says nothing about why.

**A player's run** (`PlayerRun.run`). **Input:** the player, the team and one line per match, each line read from that
match's lineups and incidents (`PlayerRun.lineOf`). A match whose sheet is not confirmed, whose events do not decode or
whose record does not reach full time is left out and counted in the limits, never as a match missed. **Output:** a
measured finding (appearances, starts, bookings, dismissals, goals, matches missed with the provider's suspensions),
from five appearances up.

**What changed lately** (`minutesChange`, `bookingsChange`, `lately`): the last five appearances beside the earlier
ones, for minutes (move: 20) and the share of appearances with a card (move: 30 points). `story` is the run's paragraph
followed by that sentence.

**Identity, as it stands:** the player is a BSD id alone (528). No second provider's athlete id is joined to it, and the
team's ESPN id is on the archive's rows only from 2026-12-02; earlier rows name the team.


## The third analysis: the direction across a team's matches (`src/Trend.fs`, 2026-12-31)

**Trend** (`Trend.direction` for one measure, `Trend.directions` for several measures of the same matches). **Input:**
`TrendInput`: one value per match, oldest first, and a rule: the method, the smallest move of the line that is
reported (`Move`), the cutoff (`OneIn`), and how a value and a size of change are written. **Output:** `Found`,
measured, when a straight line through every match moves by `Move` or more from first to last and at most 1 shuffled
order in `OneIn` moves a measure as far; `NothingNotable` with the figures when the line moves less, or when shuffled
orders match it; `Insufficient` under the method's count; `Unavailable` when a match is in the run twice, a value is
not a number, or the measures are not of the same matches in the same order. It says nothing about why or when.

**The chance test** shuffles the match order 10,000 times from a fixed start, so the same matches always give the same
answer. A shuffle moves whole matches: every measure's values are dealt out by the same order. Each measure's lean is
read in units of its own spread (its correlation with the match order), and a measure passes only when at most 1
shuffle in `OneIn` moves ANY of the measures as far as that one really moved. With one measure that is the plain
shuffle test. The rule is step 5 of `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md` (which passes 1 in 60); this
module is the team half and reads no player. The red-card test (`DismissalSwing`) reads counts; this one reads values.

A measure that cannot be read or is too short is answered on its own and is not one of those checked together. Every
other measure counts, the ones that find nothing included, and each finding's limits say how many were checked and at
what cutoff. Opponents, venue and availability are not accounted for.

**Every order when there are few** (added 2027-01-02 for step 5 of the player plan). A run of 7 matches or fewer has
every order tried (7 matches have 5,040), the order played among them, and the count says "all 5,040 orders". A longer
run is a sample from the fixed start (8 matches have 40,320 orders, 10 have 3,628,800), and the order played is counted
in on top of the 10,000. The cutoff is read in one place for both (`Trend.leftToChance`): chance explains a move when
more than 1 arrangement in `OneIn` goes as far, so exactly 1 in `OneIn` passes. Five matches are the fewest that can
clear 1 in 60: of their 120 orders a run that climbs every match has 2 as steep, itself and its mirror. `Trend.orders`
gives the count alone to an analysis that words its own findings.

**It is a different question from the notebook's "Recent form drift"** (`ArchiveBrief.beatNotebook`, `Change.shift`):
that one sets the last four games beside the ones before; this one reads every match. The drift is unchanged.

**On real results** (`data/nba-team-runs-2026-12-31.json`, regular season only; move 10 points, 10 matches):

| team, measures checked | cutoff | measure | shuffles as far, of 10,000 | reported |
|---|---|---|---|---|
| Hornets, margin alone | 1 in 20 | margin, line +27.2 | 21 | yes |
| Trail Blazers, margin alone | 1 in 20 | margin, line -16.7 | 621 | no |
| Trail Blazers, margin alone | 1 in 10 | margin, line -16.7 | 621 | yes |
| Kings, margin alone | 1 in 20 | margin, line +0.3 | not shuffled, under the move | no |
| Hornets, points scored alone | 1 in 60 | points scored, line +19.2 | 85 | yes |
| Hornets, margin, scored and allowed together | 1 in 60 | margin | 65 | yes |
| | | points scored | 196 | no |
| | | points allowed, line -8.0 | under the move | no |

Put to all 30 NBA teams' margins one at a time at 1 in 20 (a JavaScript copy, 2026-12-31), 3 cleared it where chance
alone would clear about 1.5: the bar is for one subject.

**Not built:** no caller outside the suite. No page, route or writer reads a trend, and the team subject is an ESPN id
with no FIELD id.


## The fourth analysis: one player's change, direction, standing and match (`src/PlayerIntel.fs`, 2027-01-02)

Step 5 of `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`. **Input:** `PlayerIntel.Input`: one player's rows as the
relay's `bsd_player_match` table stores them (one row a match; a value that was not recorded is unknown, never 0), the
league the comparison is made in with the other players' rows in it, the shots of his matches, and the source of
anything the rows do not carry. `inputOf` reads it from JSON under the table's own column names. **Output:**
`PlayerIntel.read`: one `Entry` for each figure of each analysis, every one an `Outcome` of the record in section 1,
with the number of matches it rests on and the day of the last match it uses. `recordJson` writes the same as JSON,
with the rules it was made under. Nothing in it is a score, a rating or a rank.

| analysis | what is set against what | figures | the fewest that can pass |
|---|---|---|---|
| Change | the last 5 matches against the ones before | 13: minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, card, duel | 9 matches: of the 126 ways to choose 5 of 9, 1 in 60 leaves room for 2 |
| Direction | a straight line through every match, in the order played | the 10 counted per 90 minutes or per duel | 5 matches: 120 orders, room for 2 |
| Comparison | the player's league matches against those of the others in the same position and league | the same 10 | 450 league minutes, and at least 10 others with 450 each |
| One match | nothing: what the row and that match's shot map record | none | 1 match the player came on in |

The figures, the windows and the cutoff are constants of the file (`figureKeys`, `latest`, `oneIn`), fixed before any
player was looked at. A position is the one the player played most minutes in.

**The chance test fits the figure and moves whole matches**, so a match's figures stay together. For the change it is
which 5 of the matches are the latest: every way of choosing them when there are at most 20,000, the one that happened
among them, and past that 20,000 drawn from a fixed start. For the direction it is the order of the matches
(`Trend.orders`). For the comparison it is which of the group's matches are the player's, dealt out the same way as the
change. A figure passes only when at most 1 arrangement in 60 moves ANY of the figures checked with it as far as that
one really moved, each in units of its own spread. 1 in 60 is the 1 in 20 used elsewhere, split evenly across the three
analyses. Every figure that was run counts, the ones that found nothing included, and a finding's limits say how many
were checked together. What a match adds to a figure per 90 minutes is counted against the whole set's own rate for the
minutes played, so a few minutes cannot swing it.

**Too little is said as that.** Under the counts in the table the answer is `Insufficient` with what it has, what it
needs and what is short (matches, minutes or players), never "nothing notable". A figure that was not recorded in any
match is `Unavailable`; a figure with nothing to count it from on one side (a player who did not play) is
`NotApplicable`. The same match twice makes every answer `Unavailable`.

**Which matches count:** league, cup and playoff. A preseason match or a friendly is left out; a match with no
competition and no kind marked is left out and listed by its event id, never guessed. The eleven competitions the relay
stores player rows for are seven leagues and four cups (`kindOfCompetition`); any other key is unmarked. The caller's
`kind` word for a match decides when it is given.

**Evidence test.** A change or a direction that is found is set beside four other explanations, each `RuledOut`,
`StillPossible` or `Untested` with its fact: the opponents (mean points a match of the opponents on each side; within
0.25 of each other is ruled out; one opponent's points missing leaves it not tested), a change of role (the position
with most minutes on each side), a sending-off (the player's own red card, or the caller's word for each match; ruled
out only when every match is known to have had none), and too few minutes (under 90 on one side). The rows do not carry
the opponents' points or other players' sendings-off: the caller passes them with their source, and without a source the
input is refused.

**What it does not say.** The chance test treats matches as interchangeable; a run of weak opponents is not chance, and
only the evidence test can speak to it. The comparison does not account for the team a player is in. The provider's
positions are D, M and F and the stored rows carry no average position, so wide and central players are compared
together and the comparison says "the other midfielders", not more. "Chances created" is not a stored measure and is
not a figure. A match the player was not in the squad for has no row and is not a match here.

**Checked against chance** (`scripts/player-intel-chance.mjs`, made-up players from a fixed seed, no real player read):
1,000 players whose every match is drawn from the same model, in 10 leagues of 100 with 7 to 38 matches each, are put
to the three analyses. The limit is 70 players with any claim (1 in 20 is 50; the rest is allowance for sampling). 50
players who came off the bench for 15 matches and then started 5 must all have the change claimed. The run, and the
record of what it gave with the safeguard on and off, is `outbox/cc-session-2027-01-02-player-plan-step-5.md`.

**Not built:** no caller outside the suite and the two scripts. No route, page or writer reads these answers (steps 6
to 8 of the plan). `scripts/player-intel-record.mjs` saves one player's record from an input file and checks that a
preseason match and an unmarked match added to it change no entry.

## The process finding and the relay's shot rule (`src/ArchiveBrief.fs`, 2026-12-28)

`ArchiveBrief.processVsScoreboard` mirrors field-relay-nba `analyzeSoccerProcessFromR2` (served as `analyses.process`) and
takes its shot rule from the relay's `src/shot-figures.js`; the laboratory keeps no bar of its own.

**Input:** `ProcessSnapshot`: counted shots and xG per side (own goals and shootout kicks left out by the caller) and
`UnreliableXgShots`, the counted shots whose xG BSD marks as estimated or does not give.

**Output:** `Insufficient` under 10 shots. `NothingNotable` for a level score, or when neither trigger fires. Otherwise an
`Inferred` finding with two open alternatives (finishing or goalkeeping variance; game state after an early lead).

**Triggers.** xG: the loser's xG exceeds the winner's by 0.75 or more, and only when `UnreliableXgShots` is 0. Shots: the
side with more shots is not ahead on the score, has at least twice the other's and at least 10 (the relay's
`disagreesWithScore`), and either xG cannot be used or the side with more shots also had at least as much xG.

**Wording.** A shot count appears in the xG fact only under the shots rule. The claim reads "carried the better of the
chances" for the xG trigger and "took the points on the smaller share of the shots" otherwise. An exact tie reads "xG was
level at A each". Limits: the count of shots measured, and, when xG is not used, how many shots carry an estimated xG.

Version of the method unchanged; the rule is the relay's, whose own record is `CONTRACTS.md` there (`analyses.process`).
