# Player plan step 2, laboratory side: the one definition of each player measure

Date: 2026-12-31. Owner: "Start step 2, store last season's start as unknown". Plan:
`docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, step 2. Steps 3 to 9 stay held.

My reading of the approval, not the owner's words: it covers step 2 alone, meaning its build, its pushes to the
laboratory's and the relay's main branch, and one read-only runner run for its done condition. It does not cover a relay
deploy, and step 2 makes none: nothing under the relay's `src/` is changed.

## What was built here

| file | what it is |
|---|---|
| `scripts/player-measures.mjs` | the definition: 13 measures, 15 stored values, one source each. Pure: no import, no network, no clock, no file |
| `scripts/check-player-measures.mjs` | its test, 36 rows on made-up matches (ids 1 to 6, no real player or figure) |
| `scripts/mutate-player-measures.mjs` | 87 on-purpose breaks of the definition, each applied to a copy, each required to turn the test red |
| `.github/workflows/verify.yml` | one step that runs the test and the breaks |

The relay carries the first two byte for byte at the same paths (its own commit; `sha256sum` shows a copy is the same file).

## The definition, and why each source

| measure | source | why this one |
|---|---|---|
| minutes | the player's row, `minutes_played` | recorded in 22 of 22 matches read in step 1; the other way (worked out from substitutions) needs ids and a full-time mark that last season's events lack |
| start | the team sheet, by player id | the only place it is said. No id on the sheet is unknown, never a name match |
| position | the match's position list, by player id | id, name and position on every entry in 22 of 22 matches, both seasons; the sheet has ids only this season |
| shot, on target, xG | the match's shot list, by player id, through the relay's shot module | the plan: "Shot reading stays in the relay's `shot-figures.js`". The definition holds no shot rule; the caller hands in `countsAsShot` and `isOnTarget`. A player's figures then add up to the side's figures the relay already states |
| goal, card | the match events, by player id | the plan's safeguard says the events confirm them, and step 1 found rows that miss cards |
| assist, pass, tackle, interception, duel | the row | nowhere else carries them by player id |

Rules, each with a test row and at least one break: unrecorded is unknown, never 0 (a missing key, null, text, a
negative, a fraction of a count); a row, sheet entry or position entry with no id belongs to nobody, and the file reads no
name at all; a goal, card or counted shot that names no player makes that measure unknown for the side it is on; the team
sheet counts only when confirmed, and only the player's own side of it; a measure that is 0 for every player in a match is
unknown for that match, goals and cards excepted, duels won and lost judged together; a manager's card is nobody's; a second
yellow is a red and not a second yellow; an own goal is not counted for the player named on it.

Two things this file does not decide, on purpose. Which match statuses count as finished is the caller's (`final: true`),
because step 4 of the plan writes that list down before its fill. Which matches are last season is the caller's too
(`startUnknownByRuling`).

## The owner's ruling

"store last season's start as unknown". Recorded in the plan as decision 5 and in place of the "for your ruling" paragraph
under step 1. My reading, labelled as mine there: every 2025-26 row carries start as unknown, in all 11 competitions,
including the two whose sampled sheets carried ids. Test row T5 holds it: with the caller's flag, start is unknown whatever
the sheet carries and the other 14 values are the same as without it.

## Premises, and the command that tried to refute each (Rule 100)

| premise | command | result |
|---|---|---|
| the MLS match of last season has its yellow cards in the match events (step 1's record says so; I had not read them) | the relay's read of event 5452's incidents, 23:16Z | held: 10 yellow cards, each with a player id, 4 home and 6 away, the team totals |
| a mutation harness written to the house pattern passes the laboratory's seven clauses | `npm run check:mutate-copy` (no gate row runs it; I had written that one does) | held: 254 of 254 checks passed with the new harness in the tree, 2027-01-01 |
| the shot list sits in the `stats/` answer and its entries carry a player id, a side and an xG value, in both seasons | none run yet from here: the sandbox cannot reach the provider | NOT VERIFIED here. It is the first thing the relay's runner run reports, by season |
| shootout kicks are not listed as goals, and a manager's card is marked as one | inherited from the relay's `src/gio-bsd.js` header (101 finished matches, 2026-12-25) | NOT RE-VERIFIED here. The runner run counts both on its 22 matches |
| the provider sends 0, not nothing, for an unused substitute's minutes | none run yet | NOT VERIFIED. The runner run counts rows by what their minutes are |

## Verified here

- `node scripts/check-player-measures.mjs --self-test`: 36/36 checks passed.
- `node scripts/mutate-player-measures.mjs`: positive control passes, 87 of 87 mutations caught. Every anchor matched once.
- Two rows of the test were wrong when first run and were corrected, both read before the fix: one tripped the safeguard it
  was not about (no player on target), one matched the word "name" inside a reason string.

## Not shown here

- (True at the first commit; answered under "The run on real matches" below.) No real match has been through the definition yet. Real rows exist only at the provider, the sandbox cannot reach it, and
  no relay route serves them. That is the relay's runner run, recorded in the relay's session note for this step.
- The relay's real shot rules have not been run through it here; the test hands in stand-ins on purpose.
- (True at the first commit; done by the second, under "The reader" below.) `src/PlayerRun.fs` has not yet taken the relay reader's rules for players without an id. That is the next commit here.

## Gate (the first commit)

- 22 of the 23 rows of the gate passed on this commit's tree (22 run, 0 failed, none not applicable): 510 of 530 by weight (96%).
  Run 2027-01-01 00:58:51Z to 01:01:16Z, through the gate's own row table (`scripts/gate-checks.mjs`) by a loop that leaves out
  row 16 and does for every other row what `scripts/confidence.mjs` does (it refuses on a stranded mutation first, and serves the
  page). The loop is not in this repository and wrote nothing to the gate log.
- Not run here: row 16, "breaking each invariant makes a check fail", the full mutation table. It does not finish in this
  container. What ran of it, 01:01:38Z to 01:02:12Z: its anchors (`--anchors`: checked 2864 of 2867, 0 stale), its self-test
  (226 of 226) and its must-fail case (`--only known-survivor` exits 1, which is the pass). This commit adds no entry to that
  table and changes no F# source. `verify-full.yml` runs the table on a runner.
- My error, and what it cost: the first run was `node scripts/confidence.mjs` whole, started 2026-12-31 23:35:25Z. Rows 1 to 15
  passed in under three minutes. It then sat in row 16 until the 75-minute limit I had set stopped it, although the notes of
  2026-12-31 in this folder already say that row does not finish here. About 72 minutes were spent waiting on it.
- What the stop left, and how it was put right: one mutation still applied to `scripts/mutation-check.mjs`
  (`race-refusal-exits-zero`). `node scripts/mutation-check.mjs --heal` restored the file (its hash equals the committed
  file's) and `--stranded` finds no marker. The stopped run had also rewritten `outbox/metrics-tab-latest.png` and
  `outbox/mutation-baseline-latest.json`; both were restored from the commit.
- Seen in that rewritten baseline before it was restored: 5 of the table's 124 expectations failed on unmutated source in this
  container. Four could not start a browser (`Executable doesn't exist`), and one page check logged a refused outside request
  (`net::ERR_TUNNEL_CONNECTION_FAILED`). So row 16 would not have passed here had it finished. On the runner the committed
  baseline (2026-12-31 19:39Z) has none failing.
- Also run on this tree, each exit 0: `check:mutate-copy` (254 of 254), `docs-check` (3 of 3), `claim-check`, `check:secrets`
  (2 of 2), `check:import-purity` (3 of 3), `check:script-orphans` (3 of 3), `cc-cmd-status-check` (5 of 5), the banned-provider
  guard (0 hits), `check:clean-source` (5 of 5).

## The run on real matches (after the first commit)

The relay's three commits reached its main at 2027-01-01 01:11:27Z and the step's one runner run was dispatched at 01:11:54Z:
run `53067354328`, reads only, green. Its evidence is in field-relay-nba,
`outbox/player-measures-real-matches-20270101T011211Z.json` and `.txt`, and the relay's session note for this step carries the
full reading. What bears on this repository:

- COVERAGE: 22 of 22 matches read, 911 player lines, 89 of 96 budgeted requests. The 22 are step 1's sample (one finished
  match of this season and one of last in each of 11 competitions), not a season.
- This repository's copy of the definition and the relay's: the same bytes (the run checked out this repository's main and
  compared sha256 on the runner) and the same numbers in 22 of 22 matches. The second follows from the first. What the run
  adds is that the definition reads real provider answers with no failure, and how its values sit beside three other
  readings. It picks no winner among them.
- Beside the relay's reader, where the reader answered (450 of 457 players this season, 42 of 454 last): start as the sheet
  gives it, goals, booked and sent off are the same for all 492. Minutes are the same for 438, 1 apart for 19, 2 to 5 apart
  for 28 and further for 7 (largest gap 15). The definition takes minutes from the provider's row. The reader works them out
  from the sheet and the events and stops at 90, and one match's rows run to 94.
- Beside the provider's row, per player: shots the same for 909 of 911, on target for 911 of 911. xG is within 0.005 for 205,
  within 0.05 for 52 and further for 32 (largest gap 0.446); the row carries none for 542, and the EFL Cup's 80 are unknown.
- Position: the position list's letter and the team sheet's are the same for 345 players and different for 56. The list has
  none for 231 (118 this season against 117 rows with 0 minutes, 113 last season against 113), and last season 372 players
  cannot be found on the sheet by id.
- The safeguard made one measure unknown in 3 of 22 matches: assists, all last season. Two of those matches had one goal and
  one had none (step 1's committed sums), so in the goalless one a certain 0 is stored as unknown. That is the rule as the
  plan words it.
- Last season the relay's reader answered 1 match of 11: 9 have no full-time mark and 1 has players without an id. The plan's
  step 4 already takes finality from the match status.

One premise the run did not test was tried afterwards with no new request: that the match events are complete enough for
goals and cards where the full-time mark is missing. This run's event counts were set beside the sums and team totals step 1
committed, match by match:

| | same in | the exception |
|---|---|---|
| goals, events (regular and penalty) beside the rows' sum | 22 of 22 | none |
| yellow cards shown to players, events beside the team totals | 22 of 22 | none (the rows equal them in 21: MLS last season's rows say 0 for every player, item 2 of step 1's dropped list) |
| red cards, events beside the team totals | 21 of 22 | the EPL match of last season (event 237) |

In that EPL match the team totals have one red card for the away side, and neither the player rows nor the match events carry
it: the events list 5 yellow cards and no red. Step 1 recorded the red as missing on the rows and expected the events to have
it. They do not. Which source is right is not known here, and under the definition that player is stored with no red card.
These are match totals. Player by player, goals and cards were not compared with the rows. (My first tally of this printed
every match as different because it added up a nested object wrongly; the figures above were read from the printed values.)

## The reader (the second commit)

`src/PlayerRun.fs` now makes the relay reader's four refusals for players without an id, in the relay's order and words:

1. "the match events name them but the team sheet does not"
2. "the team sheet has an unnamed player, so their absence cannot be confirmed"
3. "a substitution on their side does not say who came on"
4. "a substitution on their side does not say who went off"

It also takes the side asked. `lineOfSide` reads one club's sheet, substitutions and absence list, as the relay's reader does
when production hands it a side. `lineOf` is kept and asks with no side, so its one caller (the suite) is unchanged.

Failed first. Before the port, `scripts/check-player-run-parity.mjs` was run against the built module of the first commit
(2027-01-01T00:13:58Z, exit 1): 141 of 1,857 lines differed, every one a refusal this repository did not make (71 the fourth,
36 the second, 31 the third, 3 the first), and the script also failed because the built module had no `lineOfSide`. One case
was added to the script after that run, which is part of why the counts below are larger; the rest is the two sides.

After the port (last run 2027-01-01T01:43:40Z, exit 0), in the script's words: "compared 5715 lines: 4035 on 28 real matches and 1680
on 12 altered ones, 1905 player ids, asked 3 way(s) each (no side, home, away)" and "the two readers agree on all 5715
lines". The 28 real matches are the 24 of this repository's season capture and 4 from the relay's committed fixtures. Each
refusal as the relay gave it, on real matches / on altered ones: the first 600 / 234, the second 55 / 91, the third 22 / 40,
the fourth 0 / 142. No real capture reaches the fourth, so agreement on it is shown on altered matches only.

Each rule fails a test when broken on purpose:

- 12 new rows in the suite's player-run group, each declared with its counterexample (`node build/VerifyMain.js`: 736 of 736
  checks held).
- 20 new entries in the mutation table on `src/PlayerRun.fs`. With the 9 already there: 29 of 29 caught and the unmutated
  tree passed, run by id 2027-01-01T01:15:23Z to 2027-01-01T01:21:21Z. `--anchors`: checked 2884 of 2887 mutation anchors, 0 stale.
- `check-player-run-parity.mjs --mutate`: 9 of 9 changes to a copy of the relay's reader turned the comparison red. The copy
  is in a temporary directory; the relay's checkout is not touched.

The comparison now runs daily in `drift-sentinel.yml`, with a byte comparison of the definition and its test against the
relay's copies. That step's four commands were run here as the workflow file writes them, with the relay's path put in:
exit 0. The workflow itself has not run with the step yet.

## Seven constructed inputs, outside the four rules

Read in the code first, then run through both readers once each, asked with no side. None is in a real capture: the 4,035
real lines show no difference.

| input | the relay's reader | this repository's reader |
|---|---|---|
| a coming-on substitution with no minute | unused, 0 minutes | came on at 0, 90 minutes |
| the full-time text in lower case | reads the match | refuses: its record does not reach full time |
| an event type written with a capital letter | reads the substitution | does not (the substitute reads as unused) |
| a player substituted off at 60, then shown a red card at 80 | left at 80, 80 minutes | left at 60, 60 minutes |
| ids written as strings | reads them | reads them |
| a sheet entry with an id and no name | reads the player | refuses: the match events name them but the team sheet does not |
| a sheet entry with neither id nor name | refuses an absent player (the second refusal) | calls him absent |

Six differ. The fifth does not, and I had read it as a difference. None is changed here. The fourth row is in the relay's
`src/`, which this step does not touch. The last two come from `src/Lineups.fs` leaving out a sheet entry that has no usable
name, and other screens read that decoder. The first three need a ruling on which reading is right; in the first, neither is.

## Gate (the second commit)

- 22 of the 23 rows of the gate passed on this commit's tree (22 run, 0 failed, none not applicable): 510 of 530 by weight
  (96%). Run 2027-01-01 01:44:02Z to 01:46:15Z by the same loop as the first commit's: it leaves out row 16 and wrote nothing
  to the gate log.
- Not run here: row 16, the full mutation table, for the reason given under the first commit's gate. What ran of it: the 29
  entries on `src/PlayerRun.fs` by id (29 of 29 caught, above), its anchors (`--anchors`: checked 2884 of 2887, 0 stale), its
  self-test (226 of 226) and its must-fail case (`--only known-survivor` exits 1, which is the pass). `--stranded` finds no
  marker after them. `verify-full.yml` runs the table on a runner.
- One check failed before this commit. `check:import-purity` gave 2 of 3: the new script carried three `export`s that nothing
  imports, that guard imports every exporting script to see that importing runs nothing, and the import ran the comparison.
  Fix: the three exports are gone (the script is run, never imported). 3 of 3 after, and the comparison and its `--mutate`
  were run again and give the figures above. The gate rows above were run after the fix; a first pass before it
  (01:34:30Z to 01:36:34Z) gave the same 22 of 23.
- Also run, each exit 0: `check:mutate-copy` (254 of 254, before the exports were removed; it judges the `mutate-*` scripts
  and this commit adds none), and after the fix `docs-check`, `claim-check`, `check:secrets`, `check:script-orphans`,
  `cc-cmd-status-check`, the banned-provider guard and `check:clean-source`.

## Ruled after the second commit (2027-01-01 UTC)

Asked of the owner with the step's result: which minutes the table stores, the provider's row or the reader's working. The
owner: "Provider's row please". Recorded in the plan as decision 6 and under item 1 of step 2's result.

- What it changes here: nothing is rebuilt. `scripts/player-measures.mjs` already reads minutes from the row
  (`minutes_played`), in both repositories.
- What it does not cover, by my reading: the reader's own working of minutes, which the relay's player notes use today and
  which this repository's `PlayerRun.fs` mirrors. Nothing was ruled about it and it is unchanged. The other four things the
  22 matches showed are still open.
- This commit changes the plan and this note only. Gate for it: see the commit message.
