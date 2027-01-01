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

- No real match has been through the definition yet. Real rows exist only at the provider, the sandbox cannot reach it, and
  no relay route serves them. That is the relay's runner run, recorded in the relay's session note for this step.
- The relay's real shot rules have not been run through it here; the test hands in stand-ins on purpose.
- `src/PlayerRun.fs` has not yet taken the relay reader's rules for players without an id. That is the next commit here.

## Gate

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
