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

**Trend** (`Trend.direction`). **Input:** `TrendInput`: one value per match, oldest first, and a rule (the method, the
smallest move of the line that is reported, how a value and a size of change are written). **Output:** `Found`,
measured, when a straight line through every match moves by the rule's `Move` or more from first to last and fewer than
1 in 20 shuffled orders of the same results make a line as steep; `NothingNotable` with the figures when the line moves
less, or when shuffled orders match it; `Insufficient` under the method's count; `Unavailable` when a match is in the
run twice or a value is not a number. It says nothing about why or when.

**The chance test** shuffles the match order 10,000 times from a fixed start, so the same matches always give the same
answer, and counts the orders whose line is as steep either way. The red-card test (`DismissalSwing`) reads counts; this
one reads values. Its limits are on every finding: opponents, venue and availability are not accounted for, and the bar
is for one subject (put to all 30 NBA teams on 2026-12-31, 3 cleared it where chance alone would clear about 1.5).

**It is a different question from the notebook's "Recent form drift"** (`ArchiveBrief.beatNotebook`, `Change.shift`):
that one sets the last four games beside the ones before; this one reads every match. The drift is unchanged.

**On real results** (`data/nba-team-runs-2026-12-31.json`, regular season only, margin rule: move 10, 10 matches): the
Hornets' margin rose over 32 matches (21 of 10,000 shuffled orders as steep); the Trail Blazers' line fell 16.7 points
over 33 and is not reported (621 of 10,000); the Kings' line moved 0.3 points over 31.

**Not built:** no caller outside the suite. No page, route or writer reads a trend, and the team subject is an ESPN id
with no FIELD id.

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
