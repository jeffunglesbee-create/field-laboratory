# CC-CMD-2026-08-23-finality-dimension

**Filed from:** field-laboratory
**Ask to:** field-relay-nba (`src/journalism-quality.js`, `scoreProse`)
**Status:** BUILT 2026-08-24 as relay **scoring era 5**. `finalityAgreement(text,
isFinal)` scores prose-vs-fact agreement in both directions, 20 points, funded
from arc 45->33 and ctx 25->17 with the nominal total held at 294. Measured on
128 fact-stratified rows, one instrument across both runs: the LIVE_LANG prose
gap collapsed **-14.1 (4.4x the standard error) -> -0.2 (0.1x)**.

Two corrections this ask forced, both recorded in `SCORING_ERAS`:
its parent era 4's `+11.5` was a **simulation** -- the live gap is 4.5 and is
noise, because half the SCALE table was documentation rather than weights; and
era 5's own first recorded headline cited `-11.1` from the AFTER run's
`candidates` block, which was rebuilding a 244-point rubric and reporting 294.
Relay: `00c4b7f`, `40baf4c`, `e00693b`, `4942c1b`, `b1d91d9`, `79da673`,
`297b60a`, `9ac0c8b`, `487ccf4`, `40c19b2`, `29d8623`, `46e7727`.
Doc: `outbox/cc-session-2026-08-24-scale-declared-vs-implemented.md`.
**Parent:** `CC-CMD-2026-08-20-brief-data-quality` ask 6b, shipped 2026-08-23 as
relay era 4. That ask specified a *weighting* change and got one. This is the
lever it could not reach, filed as its own command rather than as a line in the
parent (Rule 87).

One-liner:
```
Nothing in scoreProse reads game state. The rubric tells a finished recap from
an in-progress one only through proxies — resolution language and whether the
final score got named — and reweighting those proxies has a measured ceiling of
41.6 points that also destroys the rest of the rubric. A dimension that reads
finalized_at is not bounded that way.
```

---

## Probe block — run first, from HEAD (Rule 87)

```bash
git log --oneline -5
node scripts/check-scoring-era-recorded.mjs      # must be green before and after
grep -n "SCORING_ERAS\|export const SCALE\|opts.game\|opts.matchupNote" src/journalism-quality.js
grep -n "runQualityChain(" src/index.js          # which call sites can supply finality
```

Then re-establish the baseline under era 4 rather than trusting the numbers
below, which were measured under era 3:

```bash
# dispatch rescore-quality-6b.yml, then read the newest manifest
node -e 'const d=require("./outbox/<newest>.json");
  console.log(d.rescored.gap_rescored, d.rescored.gap_verdict)'
```

## What is already measured (2026-08-23, n=95 per class, one rubric)

`scripts/rescore-quality-6b.mjs`, artifacts
`outbox/rescore-quality-6b-2026-08-23T144*.json`.

| dimension | separation (final − in-progress, normalised) |
|---|---|
| arcScore | **+0.146** |
| contextAnchoring | **+0.144** |
| temporalScore | **+0.111** |
| voiceScore | −0.134 |
| density | −0.120 |
| variety, freshness, specificity, statDepth, matchupDepth | ~0 |

Three dimensions carry the signal, and none of them is *about* finality:

- **arcScore** leads because a finished game produces resolution language. A
  well-written preview of a game that hasn't started can produce it too.
- **contextAnchoring** leads because a recap names the final score — but the
  dimension awards its 9 points for the score string appearing *anywhere* in the
  prose, which an in-progress brief quoting a current score also satisfies.
- **temporalScore** leads on tense and time-reference density.

**The ceiling of reweighting, measured.** Putting the entire 300 points on those
three dimensions gives a gap of **41.6** (6.5× the era-3 gap). That is the most
any weighting can ever buy, and it zeroes specificity, statDepth, variety,
density, freshness and voice — every dimension that makes the score mean
anything else. Era 4 took 11.5, about 13% of that bound, while leaving the rest
of the rubric intact.

## The ask

Add a dimension that reads whether the game was actually over, and score the
prose against that fact rather than against language correlated with it.

1. **Source the fact, don't infer it.** `regular_season_games.finalized_at` is
   the column ask 2 of the parent already made authoritative for
   `game_recap` classification (`check-game-recap-classification.mjs` guards it).
   Plumb it the way `opts.game` is plumbed — eight of the ten `runQualityChain`
   call sites in `src/index.js` already pass a game object.
2. **Score the disagreement, both ways.** A brief that reads as final on a game
   that is not final is the defect the parent ask named. A brief that hedges —
   "through 40 minutes", "at halftime" — about a game that finished hours ago is
   the same defect mirrored, and is equally wrong.
3. **Do not double-count.** `arcScore` and `contextAnchoring` already pay for
   resolution language and for naming the score. If the new dimension is funded
   by taking weight back from them, say so in the era entry, because part of any
   measured gain would then be the same signal wearing a new name.

## Scope boundary

- **`scoreProse` only.** Not the retry gate: `scoreThreshold` is a separate open
  decision (110 vs 196 vs 240) carried in
  `outbox/cc-session-2026-08-22-quality-scale-verified.md`, and it needs a cost
  estimate, not a rubric change.
- **Not the `matchupNote` starvation.** `regular_season_games.note` is populated
  on 36 of 1284 finalized games (2.8%), which is why Dim 10 scored zero on
  190 of 190 rows. Real, separate, and filed as
  `CC-CMD-2026-08-23-matchup-note-starvation`.
- **Do not change the nominal total.** 240, 196 and 110 all read against 300;
  moving it shifts every threshold at once under this change's name.

## Done condition (Rule 89 — an artifact, not "verify it works")

1. `node scripts/check-scoring-era-recorded.mjs` passes with a **new** era entry
   whose `measuredEffect` carries real numbers. The guard fails the deploy
   otherwise, so this is enforced rather than requested.
2. A `rescore-quality-6b.yml` run **after** the change reports
   `gap_rescored` materially above era 4's 11.5, with `gap_ratio_to_noise` ≥ 2
   and n ≥ 8 per class. Both the before and the after must come from that same
   script, so they are the same instrument on the same population.
3. An enumerated per-row table in the manifest showing the new dimension scoring
   **non-zero on both sides** — high on finalized rows, low on in-progress ones.
   A dimension that is zero everywhere passes every aggregate test while doing
   nothing, which is exactly how Dim 10 went unnoticed for two months.

## Why this is worth its own session

Era 4 was a weighting change and is done. This adds a dimension, which changes
`scoreProse`'s inputs, needs a new era with its own measured effect, and has to
prove it is not just re-buying arc and ctx under another name. Rule 69 — it does
not hitchhike.

---

## Follow-up 2026-12-17: the finality dimension cannot fire on the served path, and nothing refuses

**Owner direction, 2026-12-17:** "bottom line we want accurate briefs and detailed as possible for cheap". Three requirements, in that order: accurate, detailed, cheap. Filed on this CC-CMD (BUILD-ON-A) because `finalityAgreement` is the mechanism the findings land on. The rulings and holds of this CC-CMD and of its parent, `CC-CMD-2026-08-20-brief-data-quality` (CLOSED), stand. One line of this document's scope boundary is superseded by finding F2 and is left as written above, because it records what was believed on 2026-08-23.

**Status of this follow-up:** FILED, NOT BUILT. Asks A0 to A6 are proposals, each with a done artifact. Two decisions are the owner's and are marked OWNER.

### How each claim below was established

Four kinds, and every finding says which: **executed** (a command run in this session, output read); **source** (read from the file named, relay `main` at `7c1d656`, not run against the deployed Worker); **relay** (read from the deployed relay through the probe tool at 2026-12-17T02:24Z); **screenshot** (what the owner's two screenshots show). Nothing here was read from the stored quality score of a served brief.

### The four briefs

Cycle `90f63ba0-ecd3-4792-8cf4-61b7eab0bb21`, read from `GET /journalism/game/<espn event id>` (relay). The scorer column is `finalityAgreement(text, false)` run locally on the served text (executed), that is, what the dimension says when it is given the fact.

| game (event id) | `generatedAt` | the card at the screenshot | the slate at 02:24Z | what the brief says | scorer, game not final |
|---|---|---|---|---|---|
| Wizards at Celtics (401910117) | 02:16:08Z | end of Q3, 91-90 | Q4 10:13, Washington 97-93 | header "End of Q3"; "One quarter remains"; "a one-point thriller" | 10 of 20, `no-clear-reading`; `hasCliche` returns `["thriller"]` |
| Clippers at Hornets (401910118) | 02:16:16Z | 86-109, "Game over" under a status line "In progress" | final, 109-86 | "a 109-86 victory" | 0 of 20 `calls-a-live-game-final` if not final, 20 of 20 if final; whether the game was final at 02:16:16Z was NOT read |
| Suns at Pistons (401910119) | 02:16:23Z | Q4 4:28, 97-114 | Q4 0:28.5, 120-108 | "past Detroit 114-97 in the fourth quarter", "sealed the victory", "closing out the win" | 0 of 20, `calls-a-live-game-final` |
| Warriors at Pacers (401910120) | 02:16:29Z | Q4 3:25 | Q4 0:21.1, 129-106 | "122-93", "by 29 points through four quarters" | 10 of 20, `no-clear-reading` (not detected) |

### Findings

**F1 — the finality dimension abstains on the path that writes the desk's briefs** (source, then executed). The consumer that writes `brief:game:<id>` (the key `/journalism/game/<id>` serves, TTL 3600 s) calls `runQualityChain` with `game: { home, away, homeScore, awayScore }` and no `finalizedAt`. `scoreProse` maps `finalizedAt` to `true` (set), `false` (only an explicit `null`) or `null` (anything else, `undefined` included), and `null` makes `finalityAgreement` abstain at 10 of 20. The enqueue site sends `isFinal: !!comp.status?.type?.completed` on the job; the consumer reads `job.isFinal` only afterwards, to classify the archive row, and never hands it to the chain. Executed, on the Suns text with the consumer's exact option shape:

```
consumer shape (no finalizedAt)      total 196    <- abstains, 10 of 20
finalizedAt: null (not final)        total 186    <- 0 of 20, calls-a-live-game-final
finalizedAt: set (final)             total 206    <- 20 of 20
```

The verdicts in the table above are what the dimension WOULD say if it were given the fact. They are not what the served path scored. The era-5 measurement in this CC-CMD was made by `scripts/rescore-quality-6b.mjs`, which supplies `finalizedAt` itself (its `path_disagreement` cross-check), so that measurement stands and does not describe this path.

**F2 — finality is score-only, and the retry gate this document's scope boundary names does not exist** (source). `runQualityChain` ends: "Nothing above this comment uses it to decide retry or acceptance." `SCORING_ERAS` records in its era-2 entry (deploy `6aed3bb`, from 2026-07-16, so five weeks before this CC-CMD was filed; amended 2026-08-24) that the commit deleted `const THRESHOLD = opts.scoreThreshold || 240` and the `score < THRESHOLD` retry trigger, and that a floor of 999 accepted a score of 126 with zero retries. So the scope-boundary line "`scoreThreshold` is a separate open decision (110 vs 196 vs 240)" names a lever that is not connected to anything. What decides a retry today is each deterministic layer's own detector, one retry per layer.

**F3 — a banned phrase was served, and the chain's shape explains how it could be** (source for the shape; the cause for the Wizards brief is NOT established). `hasCliche` is called once, at layer 2h, which retries once and then accepts the retried text unconditionally (`if (retried && retried.length > 30) { text = retried.trim(); ... }`). Layers 2f, 2g, 2d and 3b run after it and each can rewrite the prose; no layer re-checks banned phrases at the end. Four causes are open for "thriller" on 401910117: the retry returned it again, a later layer reintroduced it, the retry call returned nothing usable and the draft stayed, or the chain did not run. Reading the stored row would separate them.

**F4 — the lexicon misses a class of finished-game phrasing** (relay and executed). The Pacers text says "past Golden State" and "through four quarters" about a game with 3:25 left. Neither is in `_READS_FINAL` or `_READS_HEDGED`, so the verdict is the midpoint. One brief; whether it is a class is premise P3 below.

**F5 — a figure's window is not bound to the figure** (relay and screenshot). The same Miller line, 23 points, reads "scored 23 points this season" in the brief on the screenshot and "23 points, 13 rebounds, and 6 assists tonight" in the 02:16Z brief for the same game. At 02:16Z the relay also says "this season" of Booker's 40, Oubre's 33, and Davis's and Tatum's 22 apiece, figures that read as single-game lines; the box score for those games was NOT read, so that they are single-game lines is inferred. The same cycle uses "this game" for Trae Young's assists. The Hornets' home record is a second place the two briefs disagree (5-9 on the screenshot, 6-8 at 02:16Z) and this document cannot say which is right. The lab's window check is presence-only (`STAT_RE` and not `TEMPORAL_RE`), so a wrong window passes: the lab footers read "2 of 2 stat sentence(s) carry a time window".

**F6 — a verb contradicts the brief's own numbers** (relay). The Suns text says Phoenix "outscored Detroit 18-19 in the final frame". Q3 ended 96-78 and the brief's score is 114-97: Phoenix 18, Detroit 19.

**F7 — the prompt header leaks into stored prose, and has since at least 2026-09-28** (records). `FIELD GAME BRIEF` opens stored or served brief text in the relay's rescore manifest of 2026-09-28 (`outbox/rescore-quality-6b-20260928T120453Z.json`: Titans at Giants, South Florida and Bowling Green), in the relay's staged-verification excerpts of 2026-12-13 (`outbox/staged-verification-20261213T063421Z.json`: Liverpool and Leeds, Chelsea at Man City), and in the laboratory's sweep of 2026-12-17 (`outbox/gio-breadth-sweep-20261217T003217Z.json`: Wizards at Celtics "In Progress | Q1, 4:05"). Across sports and months, so it is not tonight's. The string is in no tracked source file of the five FIELD repositories (executed: `git ls-files | xargs grep -a` over each; the matches are these run records only), so the prompt that produces it is not in the repositories read; the proxy is a separate worker and was not read. The header also carries a state ("End of Q3", "In Progress | Q1, 4:05") that goes stale inside a stored brief.

**F8 — freshness** (screenshot and relay). At the screenshot the Hornets card read 86-109 and the brief on the screen said "99-77 victory"; the Wizards card read 91-90 and the brief said "82-77, 5:03 left". The relay's 02:16Z briefs match the cards. Why the desk showed older text than the relay held is NOT established. Cross-reference only: every footer says the answering model is not recorded; that is `CC-CMD-2026-08-14-jlayer-model-name-truth` in the relay.

### Premises, and the one command that would refute each (Rule 100)

- **P1, "the finality verdict can fire on the served path."** Run: F1's three-shape scorer run. **Refuted.** A0 follows from it.
- **P2, "a refusal costs one extra call only on a hit, and hits are few."** Not tested. Command: dispatch `rescore-quality-6b.yml` and read the per-class count of `calls-a-live-game-final`, `contradicts-itself` and `hasCliche` hits in its manifest. Its own era-5 record found 1 of 128 briefs calling a live game final and 28 of 128 hedging about a finished one, on fact-stratified rows, so neither is a base rate.
- **P3, "the lexicon gap is a class, not the Pacers alone."** Not tested. Command: list the stored `game_live` rows that score `no-clear-reading` and read twenty.
- **P4, "the GIO already holds the figures the briefs cite, with their windows."** Not tested. Command: `GET /v2/gio` for tonight's four games on a runner (`/v2/gio` is not on the probe tool's allow-list) and look up each figure the four briefs cite. `assembleGioV1` serves `state`, `linescores`, `leaders`, `market`, `injuries`, `unavailablePlayers` and `seasonSeriesSummary` (source).

### The asks (proposed)

- **A0. Forward the fact the consumer already holds.** Put `finalizedAt` in the consumer's `game` option from `job.isFinal`: truthy for `true`, `null` for `false`, absent when a job predates the field. It changes no served text; it changes the score a stored brief gets (the Suns text 196 to 186 under the right shape, F1), so it needs its own `SCORING_ERAS` entry, which per the amended era-2 entry must also say what it does to the retry path (nothing). The option builder is inline in the consumer, so testing it means extracting it into a function, which is a refactor with its own commit (Rule 69). Done: (i) a row that builds the option from the three job shapes and asserts the totals differ by the dimension's 10 each way, as in F1; (ii) a mutation that deletes the forward and must turn (i) red; (iii) `node scripts/check-scoring-era-recorded.mjs` green with the new entry.
- **A1. Refuse on deterministic hits, as layer 2h does for banned phrases.** A `game_live` brief whose finality verdict is `calls-a-live-game-final` or `contradicts-itself`, or that `hasCliche` flags after the last rewrite, gets one retry naming the verdict; if the retried text still fails, it is not stored. Cost is a hit rate times one proxy call, not a threshold. Needs A0. **OWNER:** what the desk shows when a live game has no acceptable brief: nothing, or the last accepted brief with its "as of" (A5). Done: (i) the count of served `game_live` briefs the refusal would have hit, with N printed beside it (Rule 91), from the instrument P2 names; (ii) one mutation per refusal that goes red (Rule 90); (iii) on the next live NBA evening, every live game in `/v2/games` has a served brief whose `finalityAgreement(text, false).verdict` is not `calls-a-live-game-final`, listed per game id.
- **A2. Close the lexicon from the corpus.** Add the finished-game forms the stored rows show ("past <team>", "through four quarters" and their siblings), each from a stored row. Done: the table of rows read, the forms added, a mutation per form.
- **A3. Bind the window to the figure.** A box-score figure is a game figure and a season figure is a season figure, and the check compares the window word to that. Present-or-absent stays as it is for everything the context cannot classify. Done: next cycle's briefs for the same games carry no box-score figure labelled "this season", and a mutation that relabels one goes red.
- **A4. Detail from data, not from more generation.** After P4, and only if it holds: sentences whose figures are lookups or arithmetic over the GIO ("outscored X 32-16 in the third" against `linescores`) are checkable for free, and the context the prompt receives can carry them. Done: for 20 tonight games, the share of cited figures found in the GIO, printed with the 20 (Rule 91), before any prompt change.
- **A5. Say when the brief is from.** The relay already returns `generatedAt`, `contextHash` and `cycleId`. Show "as of" beside a live brief, or drop its scoreline when the game state has moved. Done: the lab's render check finds the "as of" text on 4 of 4 live games.
- **A6. Strip the echoed header deterministically.** A leading `FIELD GAME BRIEF` line and the status line after it come out of the stored text after the chain, in the same place the markdown bleed (PF-1) is removed. No model call. The source of the header is unknown (F7), so this works on the output and does not need it. Done: the stored rows from F7 before and after, and a mutation that disables the strip and must turn the row red.

### What this does not establish

That the 2026-12-17 evening is typical (one slate, four games, one cycle). The stored quality score, retry count or `layers_fired` of any served brief. Why the desk lagged the relay (F8). The cost per brief in tokens or money (no source for it was read). Which model wrote the four briefs (the footers say the proxy was silent). Whether the Hornets' home record was 5-9 or 6-8 (F5). The cause of "thriller" surviving (F3).
