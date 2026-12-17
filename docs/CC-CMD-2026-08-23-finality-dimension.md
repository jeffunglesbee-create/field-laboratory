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

**Status of this follow-up (corrected 2026-12-17, the line had said "FILED, NOT BUILT" after A0 was built):** A0, A0b, A0c, A0d and A2 are BUILT, PUSHED AND DEPLOYED (status paragraphs below). A1, A3, A4, A5, A6, A7, A8 and A9 are proposals, each with a done artifact. Two decisions were the owner's and were ruled 2026-12-17: A1 option 2 and A7 about 75 words (on their lines below).

**A0 status, 2026-12-17 (later): BUILT, PUSHED AND DEPLOYED in field-relay-nba as `8634b8e` ("fix: the game-brief consumer hands Dim 11 the finality fact it holds (scoring era 7)"), pushed at 14:27Z on the owner's "Yes"; the deploy run 50075814324 finished `success` at 15:09:05Z, and the new gate step printed `ok 31 assertions` and `20 of 20 mutations caught` in its job log.** The owner's earlier order was "build A0 locally and hold the push"; the push came after a separate yes. The owner's order was "build A0 locally and hold the push". `gameFromBriefJob` (`src/journalism-quality.js`) maps `job.isFinal` three-valued into `opts.game.finalizedAt` (true -> true, false -> null, unsent -> key omitted), the queue consumer's game-brief route calls it, and `SCORING_ERAS` records era 7 as an input change (SCALE and the 294 total untouched). Executed rather than read: the chain returned the same text, retries, layers fired and proxy calls with the key absent, null and true, so only the stored score moves (+10, 0 or -10); the check has 31 assertions and its mutation harness caught 20 of 20. NOT measured: the shift in the stored mean. The population it reaches is 332 `game_live` rows (mean 186) and 234 `game_recap` rows (mean 182.4), `source = 'cron'`, from 2026-12-10, all era 6. Relay session doc `outbox/cc-session-2026-12-17-finality-forward-a0-relay.md`. A1 depends on this and is still not built. The first done-condition read (D1, 15:10Z) found no era-7 rows yet, and, reading the consumer's upsert, that `scoring_version` is not rewritten on a rewrite, so a row first written under era 6 keeps the stamp 6 with an era-7 score; that is **A0c**, built locally (below). The done read filters on `COALESCE(updated_at, created_at)`, not on `created_at` (a rewrite never moves it, so it hides exactly the rewritten rows; an earlier version of this paragraph said `created_at`, which was wrong) and not on `scoring_version = 7` alone. `updated_at` is moved by the `briefs_set_updated_at` trigger when the prose changes and is NULL on a first insert (D1, 2026-12-17 before 16:20Z: of 76 rows created that day 71 had it set, 5 NULL).

**A0b, found while building A0, filed here and not built.** Of the five `type: 'game-brief'` enqueue sites in the relay's `src/index.js`, only the 15-minute cycle sends `isFinal`. Three of the four that do not build `RESULT:` prompts for finished games (WC26, the NHL result path, game-complete), so Dim 11 still abstains on them. Sending `isFinal: true` from those three would give it the fact and would not move any `brief_type`, because an unsent flag already classifies as `game_recap`. It is three more call sites; its own commit, its own era note and its own measured effect. The fourth site is golf, which has no two sides.

**A0b status, 2026-12-17: BUILT at 16:28Z, PUSHED AND DEPLOYED in field-relay-nba as `6f18e29` on top of A0c's `9b3f8c4` (head `74d5504`, pushed on the owner's "Yes", no rebase needed); deploy run 50106390343 finished `success` at 17:37:15Z; done-condition read MET on the game-complete path.** The owner's order was "Both please", answering the choice between A0c and A0b. The WC26 result, NHL result and `/journalism/game-complete` job literals now send a literal `isFinal: true`; `SCORING_ERAS` entry 8 records it as an input change (SCALE and the 294 total untouched). Premises, each read from the callers rather than executed: the WC26 job is reached only for games filtered to state `final` and for stored `wc_results` rows; the NHL loop runs over `games.filter(g => g.state === 'final')` and `adaptNhle` maps only `FINAL` and `OFF` to `final`; game-complete is a completion event fired once by `GameDO`, whose other callers are one-shot dispatch scripts posting completed results. The route is publicly POSTable, so its flag is a contract and not a per-request fact. No `brief_type` moves. The check grew from 31 to 38 assertions (every enqueue literal read whole and classified) and its harness from 20 to 30 mutants, all caught. Population (D1, about 16:20Z): 69 game-complete rows over all time (8 since 2026-12-10), 83 WC26 rows (2026-06-24 to 2026-11-24); the NHL result site's rows cannot be told from the cycle's. NOT measured: the shift in the stored mean on any of the three paths. The golf enqueue and the jobId route still send nothing. **Done-condition read, 2026-12-17, MET for the game-complete path:** the deploy job log printed `ok 38 assertions` / `30 of 30 mutations caught` for the finality check and its harness; `jq-calibration-force-probe.yml` was dispatched once on the owner's yes (run 50116874007, POST `/journalism/game-complete` answered 202 at 17:41:58Z); the D1 row `game_recap_mlb_espn:8880001` was `source` `completion-trigger`, `scoring_version` 8, `quality_score` 199; the real scorer rescored the same text at 199 with `finalizedAt: true`, 209 with the key omitted and 219 with null, so the flag reached Dim 11 through the real queue consumer and moved the score by exactly 10 (reading hedged). The full row and the rescore are in the relay session doc. One row from one path: the WC26 and NHL result paths were not exercised live, and the shift in the stored mean is still NOT measured. The test row was deleted by id on the owner's yes (count 0 afterwards).

**A0c status, 2026-12-17: PUSHED AND DEPLOYED in field-relay-nba as `9b3f8c4` (same deploy, run 50106390343, `success` at 17:37:15Z).** The KV sweep, the KV repair and the queue consumer's game-brief route stamp `briefs.scoring_version` on insert and are `ON CONFLICT(id) DO UPDATE` that rewrote `quality_score` without rewriting the stamp. Each `DO UPDATE SET` now carries `scoring_version = excluded.scoring_version`; the era-7 comment that called the stamp "the authority for any row written after ask 6" is corrected; no new era (no score changes). A new check runs the three statements as written on `node:sqlite` against the DDL from the same file (era 6, then the same id as era 99): red on the previous source at exactly the three sites (`got 6` each), 33 assertions green on the fix, 14 of 14 mutants caught. On the runner the gate step printed `ok 33 assertions` and `14 of 14 mutations caught; controls ok` (job log, 17:32:32-33Z). **The rewrite on D1 is observed** (read-only D1 queries, 2026-12-17, after the deploy): 4 cron `game_live` rows created at 10:01Z, when the deployed code had no era 8, now carry stamp 8, so the restamp ran on production rows (the probe's own row was a first insert and could not show it). The window read (`scoring_version = 6 AND COALESCE(updated_at, created_at) >= '2026-12-17 15:09:05'`, the A0 deploy time) returned 28 rows, all cron `game_live`, prose rewritten 17:31:38Z to 17:33:26Z, before the A0c deploy job ended at 17:36:39Z. They most likely hold an era-7 score under stamp 6; I did not rescore them, and correcting them is a D1 write, not proposed here.

**A0d status, 2026-12-17 (corrected later the same day): BUILT, PUSHED AND DEPLOYED in field-relay-nba as `0f41e06` (code) and `2a453e0` (record), WIDER than filed; deploy run 50131975712 finished `success` at 19:40:54Z, and its new gate step printed `ok 85 assertions` and `42 of 42 mutations caught`.** Both commits are on `origin/main` (read with `git branch -r --contains 2a453e0`). The paragraph below was written while the push was held and is otherwise as it was. It is TASK 0 and TASK 1 of the relay's `docs/CC-CMD-2026-08-13-stamp-scoring-version-on-write.md` for the writers that CC-CMD never reached; that CC-CMD carries the same findings as an addendum (BUILD-ON-A, no new CC-CMD). **Measured** (read-only D1, `field-archive`, 2026-12-17): 6,691 of 18,397 scored rows have no stamp, 5,862 of them dated 2026-08-25 or later: cron `pre_game` 2,432 (inserted with a NULL score, scored later by score-fill or the archive upsert), client `night_owl` 2,247 and `mlb_game` 453 (`/archive/brief`), backfill `game_brief` 258, `slate` 320 (cron 115, client 115, backfill 90), `epl_match` 102, `compound` 44, `bracket_do` 6. Attribution is by `source` and `brief_type` literal, not row by row. **Read from source** (every `INTO briefs` and `UPDATE briefs`, 15 and 4): 10 INSERTs write a bound score. Four stamped before (kv_sweep, kv_repair, the queue consumer, kv_capture). Six never did: the slate cron upsert, the `/archive/brief` upsert and four backfill first inserts (series_preview, game_brief twice, slate). The filed list had the two upserts and three UPDATEs and missed the backfill inserts. The three UPDATEs that set `quality_score` (score-fill, `/backfill/brief-scores`, the backfill score route) never stamped either. 5 INSERTs write no score and are left alone on purpose: mlb_series_result (no score column), two pre_game inserts and the slate repair (a literal NULL), the debrief insert (a literal 0 on a JSON blob no scorer read), because a stamp there would assert a scoring that did not happen. **Built:** each of the nine writes `scoring_version`, bound from `CURRENT_SCORING_ERA`. That settles the question this paragraph filed: every rescore calls the running module's scorer (`jqScoreProse` twice, `runQualityChain` once), so the current era is the right stamp. The `/archive/brief` upsert is the one that needed care: it keeps the old score when scoring fails (`COALESCE`), so its restamp is `CASE WHEN excluded.quality_score IS NOT NULL THEN excluded.scoring_version ELSE briefs.scoring_version END`, and the stamp is bound only for a score this relay computed (`_scoredByRelay`); a score the caller supplied is stored with no stamp, because its scorer is unknown. No new era (no score changes). **Checks:** the A0c check was widened, not copied (85 assertions): it reads the classification off the SQL (a bound `?` score must stamp; a literal NULL or 0 must not), runs every stamping statement on `node:sqlite`, runs each UPDATE against a scored and an unscored row, and prints its coverage. Red on the previous source at exactly six INSERT sites and the three UPDATEs, green on the fix; its harness catches 42 of 42 mutants, each by the intended assertion, with the tracked tree hash unchanged. **Limits:** a score-only write moves no timestamp (the `updated_at` trigger fires on prose changes only), so a historical NULL row cannot be dated and cannot be corrected, and this is forward only; the engine run proves the SQL, not the bound value, so the check also reads each `.bind(` for `CURRENT_SCORING_ERA`, which is a text check; how many of the 5,862 rows read the wrong era today is not measured. **A premise only partly true (the owner's call, not taken here):** I said each of the nine calls the running scorer, so the current era is the right stamp. That holds for the formula. Eras 7 and 8 are INPUT eras (SCALE and `scoreProse` did not move), so a stamp of 8 does not say Dim 11 was handed its fact, and, read from the call sites, seven of the nine abstain on it (the slate cron, `/archive/brief`, the series_preview and slate backfills, score-fill, `/backfill/brief-scores`, the backfill-score route); the two game_brief backfills supply `finalizedAt`. The KV repair already stamped that way. The effect on era-scoped calibration is not measured. **Done condition (UNRUN, read scheduled for 2026-12-18T19:50Z; a baseline was read 2026-12-17T20:13Z: 6,689 unstamped scored rows excluding `debrief_backfill`, 0 of them created or touched at or after the deploy-finished time 19:40:54Z, newest `created_at` 02:50:11, so the zero is real but its denominator, the rows written since the deploy, is not yet large; the 24-hour read prints that denominator beside the zero):** with `<D>` the deploy-finished UTC time, `SELECT COUNT(*) FROM briefs WHERE quality_score IS NOT NULL AND scoring_version IS NULL AND source <> 'debrief_backfill' AND created_at >= '<D>'` returns 0, and `SELECT COUNT(*) FROM briefs WHERE quality_score IS NOT NULL AND scoring_version IS NULL AND source <> 'debrief_backfill'` read at `<D>` and again 24 hours later does not grow. Unblock: the push.

**A2 status, 2026-12-17 (corrected later the same day): BUILT, PUSHED AND DEPLOYED in field-relay-nba as `7abd76e` (code) and `903760a` (record); deploy run 50162267810 finished `success` at 22:12:50Z, its step "the finality lexicon reads the stored forms" printed `ok 61 assertions` and `30 of 30 mutations caught`, and the era 9 stamp is read below.** The paragraph that follows was written while the push was held and is otherwise as it was. The owner's order was "Build a2 locally, all approvals given", read as build, read D1 read-only, and hold the push. Session doc: field-relay-nba `outbox/cc-session-2026-12-17-finality-lexicon-a2-relay.md`; the relay's HANDOFF entry carries the commit hashes. **Premise tested before building (Rule 100):** "the lexicon gap is a class, not one row". **Measured** (read-only D1, `field-archive`, 2026-12-17; SQL LIKE flags on a normalised text, so approximations, not the shipped regexes): `game_recap` n=5463 and `game_live` n=4582. A bare `scoreless` was the only hedge cue on 127 recap and 77 live rows; most are a result sense: finished-result forms ("played to a", "finished in a", "ended in a", "broke a|the") 31 and 18, causative ("held / holding / keeping / leaving X scoreless") 52 and 25. Left as hedges: "scoreless draw / stalemate / tie" with no past verb 21 and 16, live-state forms 6 and 8, unclassified 17 and 10. **Built:** (1) six forms read a game as finished: a score then a result noun, hyphen or en dash ("a 115-107 victory", "a 5–3 win"); `win|victory over|against`; `past <Team>` (case-sensitive); `drew N-N`; `Nth-minute winner`; `through four quarters`. (2) `scoreless` in a result sense is masked before the hedge test; `remain(s) scoreless` is tested on the unmasked text. (3) `through 90 minutes` and `through 120 minutes` no longer read as a clock hedge (45 recap rows, 41 read hedged; 29 live rows, 24), and are NOT made final: a stored FA Cup row says "head to a shootout after finishing 3-3 through 120 minutes of play", a game still being played. Era 9 is an instrument change in Dim 11's reading only; SCALE, `scoreProse` and the 294 do not move. **The two forms this ask named, tested:** a bare `scoreless` is a hedge when the game is live and a result when it describes what a side did, so it is masked by sense, not removed; an en dash in `won N-N` or `wins N-N` and an em-dash score each matched 0 stored rows, so neither was added, and an en-dash score followed by a result noun, which does occur (28 recap rows), is covered by the score-led form. Not added, with the reason: `defeat` as a verb (forward-looking), `blanked` / `shut out` / `dismantled` (14 of 623 live-cue rows would become self-contradicting), bare `draw` / `drew` (96 live rows). **Readings, same stored texts, old lexicon against new:** `game_recap`: neither to final 1634, hedged to final 22, mixed to final 57, hedged to neither 47, hedged to mixed 40, unchanged 3663; `game_live`: 546, 9, 21, 38, 6, 3962. If every recap row is scored as finished, Dim 11 averages about 12.8 of 20 under the old lexicon and about 16.2 under the new, about +3.4 on the 294; that is a computed what-if. **A premise tested, Rule 100:** do the new final forms read their own game and not an earlier one? A 13-row spot check (1 in 23 of the pool the score-led and win-over forms move, no other lexicon cue in the row): 13 of 13 describe their own game as finished and none cites an earlier game. A sample, not a rate. **Checks (local):** `scripts/check-finality-lexicon-a2.mjs` runs the real `finalityAgreement` over 12 verbatim stored excerpts (row ids beside each assertion) on both sides of the fact, plus 9 labelled controls and 14 `scoreless` and `through-N` sentences: 61 assertions, RED on the pre-A2 source (44 of 61 failed, 17 passed, re-measured against a copy byte-equal to the relay's previous `HEAD`), green on the change; `scripts/mutate-finality-lexicon-a2.mjs` catches 30 of 30 mutants, each by the intended assertion, with the tracked tree hash unchanged; a new `deploy.yml` step runs both. **Not measured:** whether the 576 `game_live` rows that move to final were live at their last write (a `game_live` row's text follows its latest write and its type is not the fact), the effect on any stored mean, and any row rescored by the shipped code. **Read after the deploy (2026-12-17, read-only on `field-archive`):** part 1 of the done condition below is MET (the step, run 50162267810). Part 2 is MET on a small sample: of the scored rows touched after the deploy-finished time 22:11:12Z, N=4, all four carry `scoring_version` 9, none 8 and none NULL (first touch 22:15:53, last 22:16:49); rows touched at 22:10:35 to 22:11:04, just before that recorded time, already carry 9, so the version went live inside the deploy step. Four rows is not a rate; the larger read is scheduled for 2026-12-18T07:30Z. A before and after on stored rows still needs the dispatch below. **Done condition (as filed):** the `deploy.yml` step "the finality lexicon reads the stored forms" is `success` in the run for the pushed head and prints `ok 61 assertions` and `30 of 30 mutations caught`; then, read-only on `field-archive`, `SELECT scoring_version, COUNT(*) FROM briefs WHERE created_at >= '<deploy finished>' AND quality_score IS NOT NULL GROUP BY scoring_version` shows `9` with its denominator printed beside it. A before and after on stored rows needs `rescore-quality-6b.yml`, a dispatch that needs the owner's yes.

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
- **A1. Refuse on deterministic hits, as layer 2h does for banned phrases.** A `game_live` brief whose finality verdict is `calls-a-live-game-final` or `contradicts-itself`, or that `hasCliche` flags after the last rewrite, gets one retry naming the verdict; if the retried text still fails, it is not stored. Cost is a hit rate times one proxy call, not a threshold. Needs A0. **OWNER:** what the desk shows when a live game has no acceptable brief: nothing, or the last accepted brief with its "as of" (A5). **RULED 2026-12-17 (owner: "A1 option 2"): the last accepted brief with its "as of".** So A5 is built first and A1 depends on it, and a refusal must leave the previous accepted text served and labelled, not clear it. Not built. Unread: what the queue consumer does today when a write is skipped (no refusal exists yet), so whether the old text keeps being served for the key's 3600 s TTL without a label is an inference from finding F1, not a measurement. Done: (i) the count of served `game_live` briefs the refusal would have hit, with N printed beside it (Rule 91), from the instrument P2 names; (ii) one mutation per refusal that goes red (Rule 90); (iii) on the next live NBA evening, every live game in `/v2/games` has a served brief whose `finalityAgreement(text, false).verdict` is not `calls-a-live-game-final`, listed per game id.
- **A2. Close the lexicon from the corpus.** Add the finished-game forms the stored rows show ("past <team>", "through four quarters" and their siblings), each from a stored row. Done: the table of rows read, the forms added, a mutation per form. **A2 evidence, 2026-12-17, from the A0b done-condition read (executed, one synthetic text, not a rate):** the lexicon errs in the other direction too, and now that the fact is supplied an error costs a correct brief 10 points. The stored text "Oakland's bullpen held the Rangers scoreless over the final three innings, turning a one-run deficit into a 5–3 win" scored `hedges-a-finished-game` (Dim 11 = 0): `_READS_HEDGED` matched `scoreless` (a bullpen holding a team scoreless over innings is a finished-game phrase, not a game that is scoreless now), and `_READS_FINAL` matched nothing because its `wins? \d+-\d+` takes a hyphen and the text has an en dash. Two forms to test against the stored rows before any change: a bare `scoreless` as a hedge, and en-dash (and em-dash) scores in `_READS_FINAL`. Same done condition, with a mutation per form.
- **A3. Bind the window to the figure.** A box-score figure is a game figure and a season figure is a season figure, and the check compares the window word to that. Present-or-absent stays as it is for everything the context cannot classify. Done: next cycle's briefs for the same games carry no box-score figure labelled "this season", and a mutation that relabels one goes red.
- **A4. Detail from data, not from more generation.** After P4, and only if it holds: sentences whose figures are lookups or arithmetic over the GIO ("outscored X 32-16 in the third" against `linescores`) are checkable for free, and the context the prompt receives can carry them. Done: for 20 tonight games, the share of cited figures found in the GIO, printed with the 20 (Rule 91), before any prompt change.
- **A5. Say when the brief is from.** The relay already returns `generatedAt`, `contextHash` and `cycleId`. Show "as of" beside a live brief, or drop its scoreline when the game state has moved. Done: the lab's render check finds the "as of" text on 4 of 4 live games.
- **A6. Strip the echoed header deterministically.** A leading `FIELD GAME BRIEF` line and the status line after it come out of the stored text after the chain, in the same place the markdown bleed (PF-1) is removed. No model call. The source of the header is unknown (F7), so this works on the output and does not need it. Done: the stored rows from F7 before and after, and a mutation that disables the strip and must turn the row red.

### What this does not establish

That the 2026-12-17 evening is typical (one slate, four games, one cycle). The stored quality score, retry count or `layers_fired` of any served brief. Why the desk lagged the relay (F8). The cost per brief in tokens or money (no source for it was read). Which model wrote the four briefs (the footers say the proxy was silent). Whether the Hornets' home record was 5-9 or 6-8 (F5). The cause of "thriller" surviving (F3).

### Addendum 2026-12-17, later: the owner's read of the best brief, and what the archive shows

**Owner, 2026-12-17, on new screenshots of the finished games:** "Pistons-Suns is the best brief produced ever before, small discrepancy on the phrasing of the home record in the last sentence which is A, under .500 and B, not as good as the road record, overall more of the Pistons-Suns type brief for NBA and tidy up some small grammatical issues. Good job." Recorded as the exemplar (G1, G2) and as two instructions: more NBA briefs of that type (A7), and the small logical and grammatical defects (A8, A9). The rulings and holds above are unchanged.

Read from the archive (`field-archive`, table `briefs`, read-only, about 03:40Z) and from `src/game-line.js` (source). The Wizards brief on the screenshots is word for word the text the relay was serving at about 03:35Z (cycle `24d7eb7e`, `generatedAt` 2026-12-17T02:46:03Z, so generated at a fourth-quarter 117-114 and still served after the game ended); the other three are finished-game rows.

**G1 — the Pistons-Suns text came from the same per-game path as the others** (D1). It is row `game_live_nba_401910119`: quality_score 220, 73 words, declared model `claude-haiku-4-5-20251001`, and the highest score of the 21 rows the query returned for event ids 401910110 to 401910119 (the next is 207). The row `game_recap_nba_401910119` (created 02:30:25Z) has the same opening, score and word count and a null `model`: a copy written when the game was classed final. So no separate recap prompt produced it. One evening's rows, so this shows the composite agreeing with the owner here, not that it can select briefs. The stored score is the composite with the finality dimension abstaining (F1). The `model` column is the declared fallback, not the answering model (F8, and G6 below).

**G2 — what the brief does, structurally** (read from the text on the screenshot). The star's game line labelled "tonight", with the result and margin; the quarter that decided it; a supporting box-score line; the other side's top performer; one season figure labelled as a season figure ("24.8 PPG this season"); one record per team. Each is a figure the prompt context already carries: `buildGameLine` renders `Game leaders` once play has started and `Season leaders` before it, the linescores, and each team as `(W-L season, W-L home|road)`. So a window label already exists in the context, and F5's "this season" on a game figure is the model overriding it.

**G3 — "despite their 6-7 home record" is wrong in the two ways the owner names** (executed arithmetic). Pistons 15-12 overall with 6-7 at home is 9-5 on the road. 6-7 is .462 and the road record is .643, so the home record is under .500 and is the worse of the two, and it cannot be what the loss happened "despite". The prompt could not have supplied the contrast: for NBA `recordSummary` gives the away team its road split and the home team its home split, so the Pistons' road record is not in the context. Rows read: the 14 most recent NBA rows (from 2026-11-22) whose text holds "despite" and later "record" are 8 distinct texts, and 4 of them put a record directly after "despite" (this one, "LA's 19-6 season record versus Minnesota's 20-7", "the team's 10-3 road record", "their 4-8 road record"). The query returned only the tail of each sentence, so only this one was judged. Some of the others may read correctly ("despite their 4-8 road record" after a win), so "despite" is not the defect; an unsupported or inverted concession is.

**G4 — the Pacers and Warriors records are each one game more than the arithmetic** (executed arithmetic; the context actually sent was NOT read). The 02:16Z brief carried Indiana 10-15 and 5-6 at home, Golden State 14-11 and 4-9 on the road. One win and one loss give Indiana 11-15 and 6-6, Golden State 14-12 and 4-10. The finished brief says Indiana "improved to 12-15 at home with a 7-7 record there" and Golden State "fell to 14-13 overall and 4-11 on the road". The Pistons and Suns are consistent (Pistons 6-6 to 6-7 at home, Suns 4-6 to 5-6 on the road). Whether the context held post-game records that the model then moved again is premise P5. The same sentence also calls 12-15 a home record and then gives 7-7 as the home record "there".

**G5 — "through three quarters" beside a fourth-quarter score** (relay, linescores read 02:24Z). The Wizards brief says Boston was "ahead 117-114 through three quarters". The linescores were Boston 35, 33, 23 and Washington 32, 30, 28: 91-90 through three; 117-114 is a fourth-quarter score. A "through N quarters" claim is checkable against the linescores the context carries. On the same brief a record "faces" a record, and the broadcaster ("on ESPN") is attached to the fourth quarter; `Broadcast:` is in the prompt, so the model has it to misplace.

**G6 — measured rates in the archive, and why they undercount** (D1, every row of the three types, scoring eras mixed). The prompt header: game_live 168 of 4550 (3.7%), game_recap 104 of 5459 (1.9%), pre_game 93 of 2649 (3.5%). "thriller": game_recap 2, pre_game 1, game_live 0. The table keeps one text per id and overwrites in place: `pre_game_NBA_2026-12-16_e401910120`, created 2026-12-16 10:01:29, holds "129-106", a score that did not exist until about 02:25Z on 12-17, and its `model` still reads `claude-sonnet-4`. So `brief_text`, `quality_score` and `word_count` follow the latest write while `created_at`, `model` and `source` keep the first insert. Consequences: a served-then-overwritten text (the Wizards "one-point thriller" is no longer in the table) is invisible here, so the banned-phrase count is a floor; a row's `model` cannot be attributed to its current text; and a `pre_game` row can hold in-game or final prose (401910120 by its score; 401910117 opens with the same sentence as its live row), the phase contamination of `CC-CMD-2026-11-15-brief-phase-card-identity` seen from the other side. Not sized beyond these two games.

#### Premise added

- **P5, "the record in the prompt context at final is the pre-game record."** Not tested. Command: read `team.records` for the same event on the scoreboard before and after the final (the relay's `/v2/games` carries the slate; or log the context for one cycle). It decides whether G4 is a double count by the model or a stale record in the data.

#### Asks added

- **A7. More briefs of the Pistons-Suns type for NBA.** Write G2's structure into the NBA game-brief prompt as a structure, not as an example with names and figures: `promptExampleLeaks` exists because numbers lifted from instructions turn up in briefs. The prompt says "40-60 words" while the rows read here run from 38 to 114 words and the Pistons-Suns text is 73, so the length is not enforced and "detailed as possible" has no number yet. **OWNER:** the length target for an NBA game brief. **RULED 2026-12-17 (owner: "A7 about 75 words"): the target is about 75 words** (the Pistons-Suns text is 73; the prompt's "40-60" does not match it). The ruling gives a number and not a band, and does not say whether a deterministic word-count check should trigger a retry; that stays open because it adds calls, and A7 does not enforce a length until it is ruled. Not built. Done: a runner workflow that generates N briefs for a fixed set of finished NBA games under the current prompt and under the new one, scores each with the deterministic checks (finality, banned phrase, window label, header, A8, A9) and the composite, and prints N and the model-call count beside the totals (Rule 91); the owner reads five pairs.
- **A8. The record sentence.** (i) Add to the NBA context the split each team lacks (the home team's road record, the away team's home record; `records` already holds them), and instruct the prompt to state a record plainly and not to attach a concession to it unless both halves of the comparison are in the context. (ii) A narrow detector for the owner's case: a loss verb in the clause and `despite <possessive> W-L <home|road|overall> record` with W not above L. Not every "despite": G3 shows valid ones. Done: the count of stored briefs the detector would hit, from a runner (SQLite here has no regex), with the rows searched beside it; the four NBA briefs of G3 that put a record directly after "despite" classified by hand in the artifact so the detector is judged against them; a mutation per branch.
- **A9. Quarter and record arithmetic.** "Through N quarters" against the linescores (G5); "improved to" or "fell to" a record against the context record and the result, after P5. No model call; a hit takes the same one-retry path as A1. Done: the Wizards sentence fails the first, and Indiana's and Golden State's records fail the second once P5 settles which side of the game the context record is on; a mutation per rule.

#### Not established, additions

The prompt context actually sent for any brief (G4, P5). `layers_fired` and the retry count of any served brief (no column read). Whether the "this season" labels on game figures (F5) come from the context or the model: the context labels them `Game leaders`, so the model is the likelier source, but no prompt was read as sent. The length the owner wants.
