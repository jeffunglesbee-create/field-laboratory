# CC-CMD 2026-12-11: finish words for NotScored finals, and a measured soccer fit held behind a number

**Branch:** main — commit directly, do not create a feature branch or PR
**Repo:** field-laboratory first (LAB-FIRST-A); port to field-tonight only where this document says so
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-11. Nothing below is built. The owner's ruling is "B + C" (below). Part C (words) is buildable in the laboratory now; its port to field-tonight waits on decision 2. Part B (a number) is measurable in the laboratory now; no number is displayed anywhere until decision 3 is answered.
**Codex queue row:** `field-tonight-notscored-on-read-estimate` (cc-cmd-queue). This document is its CC-CMD; the row's status follows this document's.

## Owner rulings this document rests on (all 2026-12-11, verbatim where quoted)

1. "Retire p16" and "Confirm keeping P16 retired on p15b-p16-getqualitytarget, and treat on-read NotScored estimation as a separate, optional field-tonight item." The relay estimator stays unbuilt; nothing here puts a drama computation on the relay.
2. "Yes — prove the formula in field-laboratory first (LAB-FIRST-A)." (decision 4 of the queue row.)
3. **"B + C"**, chosen over A, pure C and hold. In the options as put to the owner: **B** = a fitted number on the real 52-100 scale for NotScored soccer, where ground truth exists, with the fit's per-sport error reported before any number is shown; **C** = words only for NHL, NBA, NFL, CFB and AFLW, no drama number.

Still open and not decided by anyone: decision 1 beyond "B + C" (the exact fit and which competitions it covers, Task 4), decision 2 (the words and thresholds in the table below are PROPOSED), decision 3 (the `'326` compute-once question: Rule 45, not assessed here, for the owner and counsel).

## BUILD-ON-A (searched by content, 2026-12-11)

Searched `went_to_ot|WentToOvertime`, `NotScored`, `drama estimate`, `finish` across field-laboratory, field-tonight, field-relay-nba and jubilant-bassoon `docs/` and `outbox/`, and the codex. Nothing owns an on-read estimate or finish words. Read and respected:

- `outbox/drama-not-scored-2026-11-15.md` (commit `2e4c205`): the 0 is a mark, decoded as `NotScored`; a client-computed PRE-GAME tension score was not built (ADR-002 PROHIBITED #3). This work is post-game only.
- codex `p15b-p16-getqualitytarget`: P16 retired. Not reopened.
- codex `2026-07-16-drama-gateway-and-amnesty-zone-held`: the card face and the arc poster are STILL HELD. Nothing here may render on a card face or in a share image.
- field-relay-nba `docs/CC-CMD-2026-07-06-wenttoot-relay-side.md` and `docs/CC-CMD-2026-07-11-wenttoot-actual-fix.md`: the relay owns `went_to_ot`; this work reads it, never writes it.
- ADR-002-CONTEXT.md Defense 4 and Step 4 (post-game code), Rule A (pull only, no push), `drama_peak` write-once (`WHERE drama_peak IS NULL`).
- Added 2026-12-19 (BUILD-ON-A): `CC-CMD-2026-12-19-sport-vocabulary-ledger` maps the five layers of sport-specific vocabulary and holds a ledger of sentences read. It records one per-sport fact this document's `finishWord` also needs: a level score is a "draw" only where a game can end level (this document refuses margin 0 for NHL, NBA and CFB; the finality reading needs the same fact for "1-1 draw"), so the two share one table instead of keeping two. Nothing in this document is changed by that.

## Probe block (all run 2026-12-11; read-only; the numbers are the spec)

D1 `field-archive` (`cc49101c-0569-4d41-8e7a-be139cde4f26`), table `regular_season_games`, `finalized_at IS NOT NULL`. "NotScored" is `drama_peak = 0 AND (drama_arc IS NULL OR drama_arc = 'null')`; "scored" is `drama_peak > 0`.

| fact | command | result |
|---|---|---|
| the scored scale has a floor of 52 | `SELECT MIN(drama_peak), MAX(drama_peak), COUNT(*), SUM(drama_peak>=70) ... WHERE drama_peak>0` | min 52 (0 below), max 100, 3,726 games, 786 >= 70, 169 >= 80, 66 >= 90 |
| NotScored finals that carry both scores, by sport | `GROUP BY sport` | CFB 901, NHL 595, NBA 414, NFL 241, EFL Championship 240, Serie A 140, EFL Trophy 107, EFL Cup 81, FA Cup 60, CFL 53, MLB 30, PGA Tour 20 (see Not in scope), WNBA 3, AFLW 1; golf 113 carry no score |
| `went_to_ot` on those rows | `SUM(went_to_ot IS NULL), SUM(=0), SUM(=1)` | NHL null 0, zero 470, one 125. NBA null 0, zero 396, one 18. **NULL on every row**: CFB 901, NFL 241, CFL 53, EFL Championship 240, Serie A 140, EFL Trophy 107, EFL Cup 81, FA Cup 60, AFLW 1 |
| why: the relay computes it for few sports | field-relay-nba `src/index.js` `_WENTTOOT_REGULATION_PERIODS` (nba, wnba, nhl, mlb) and `_WENTTOOT_SOCCER_SPORTS` (epl, mls, ucl, wc26), read at origin/main | football, Serie A, EFL and the cups are not in either set |
| the `Final` state turns an unknown overtime into "no overtime" | `src/Desk.fs:1436` here, `Final(h, a, g.Overtime = WentToOvertime)`; field-tonight `src/Desk.fs:1386` | `OvertimeUnknown` and "regulation" both become `false` in `Final of ... * overtime: bool` (Rule 99) |
| soccer margin predicts the mean, not the game | `GROUP BY MIN(ABS(home_score-away_score),6)` over 10 scored soccer leagues | margin 0: n 492, mean 65.9, range 52-78, 246 >= 70. margin 1: n 772, mean 57.8, 52-78, 73 >= 70. margin 2: n 435, 53.3, 1 >= 70. margin 3+: n 370, 0 >= 70 |
| the soccer relation is the same in every scored league | the same query `GROUP BY sport` with margin 0/1/2+ | mean at margin 0: 65.0 to 66.7 across the 10 leagues; margin 1: 56.9 to 59.1; margin 2+: 52.5 to 53.6 |
| the real score is a peak over states, not the final state | field-relay-nba `scripts/drama-backfill.mjs` `computeDramaRetroactive` (max of `dramaScoreLive` over states; `raw = base * 52 + timeBonus + sitBonus + upsetBonus`) | the 52 floor equals `base 1.0 x 52`; why every scored game reaches it is NOT shown |
| where a drama line renders today | `git grep -n "postGameDramaText\|DramaRow" src` | `Scoreboard.fs:110,130`, `StatsView.fs:153` |
| how many finals each proposed threshold labels | `SUM(ABS(home_score-away_score) <= k)` | NHL margin 1: 249 of 595 (one row has margin 0); NBA <= 3: 51 of 414 (margin 4 adds 24); NFL <= 7: 111 of 241 (margin 8 adds 13; 3 ties); CFB <= 7: 293 of 901 (margin 8 adds 32); AFLW: 0 of 1 |
| soccer NotScored outcomes | `GROUP BY sport` | Serie A: 26 draws, 52 one-goal, 62 wider. EFL Championship: 66 / 97 / 77. FA Cup: 4 / 23 / 33. EFL Cup: 15 / 27 / 39. EFL Trophy: 22 / 34 / 51 |

What the owner's candidate formula would have done wrong, found by these probes and kept so it is not rebuilt: it was proposed on a 0-100 scale "calibrated to the existing one", but nothing real is below 52 and a blowout is 52, not 5 to 12; and it scored the final margin where the real number is a peak.

## What is being built

### Part C: finish words (a fact about how the game ended, never a rating)

A new closed union, **not** `DramaReading` and **not** `SealedDrama`, for example `FinishWord = Overtime | OneGoalFinish | OneScoreFinish | Draw`, and one function:

`finishWord (zone: AmnestyZone) (g: Game) : FinishWord option`

- It takes the `AmnestyZone` witness, so a live or scheduled game cannot obtain a word (compile error, not a conditional).
- It reads `g.Overtime : OvertimeStatus`, **never** the `bool` inside `Final` (Rule 99: `OvertimeUnknown` is not "regulation"). `Overtime` is produced only for `WentToOvertime`; where the status is unknown the word is simply not offered, and "regulation" is never said.
- It refuses (`None`) on a missing score, on a margin of 0 in a sport that cannot end level (NHL, NBA, CFB), and on any sport outside the ruling.
- Thresholds live in ONE named table so a change is one line and one test per sport.

Proposed vocabulary (decision 2 — PROPOSED, the owner changes it; the unit values are the owner's from the 2026-12-11 message, not verified against any repository source):

| sport | rule | words | labelled today (of NotScored with scores) |
|---|---|---|---|
| NHL | `WentToOvertime`; else margin 1 | "overtime"; "one-goal finish" | overtime 125; margin 1: 249 of 595 (overlap not measured) |
| NBA | `WentToOvertime`; else margin <= 3 | "overtime"; "one-possession finish" | overtime 18; margin <= 3: 51 of 414 |
| NFL | margin <= 7; margin 0 | "one-possession finish"; "tie" | 111 of 241 (3 ties); no overtime word, the relay does not serve it |
| CFB | margin <= 7 | "one-possession finish" | 293 of 901; no overtime word |
| AFLW | margin <= 6 (one goal) | "one-goal finish" | 0 of 1 |
| soccer (Serie A, EFL Championship) | margin 0; margin 1 | "draw"; "one-goal finish" | shown only until Part B is allowed; Serie A 78 of 140, EFL Championship 163 of 240 |
| soccer cups, CFL, MLB, WNBA, golf | none | none | not in the ruling: stays "not scored by the relay" |

The 7-versus-8 football boundary and the 3-versus-4 NBA boundary change which finals are labelled (13, 32 and 24 finals respectively); that is the concrete content of decision 2.

### Part B: a soccer fit, measured first and displayed only if allowed

A pure function from a committed capture of the 3,726 scored games to a table: per scored soccer league, for margin 0, 1 and 2+, the count, mean, 10th and 90th percentile, minimum and maximum of `drama_peak`. A distinct display type (`EstimatedDrama`, not `Scored`, not `SealedDrama`) exists but is **not wired to any renderer** until decision 3 is answered. Its value is an **empirical interval** (10th to 90th percentile of the bucket, with the measured coverage printed), never a bare integer and never "mean plus or minus the mean absolute error" (see the addendum: that band covers 79%, 50% and 87% of games in the three buckets, so it is not calibrated).

Acceptance rule, written before the data is read (Rule 100): the fit is offered for a competition only if (a) its format is league play like the scored leagues (Serie A and EFL Championship qualify; the cups do not, because the scored set records no extra time or penalties for them: `went_to_ot` is NULL on UEFA rows) and (b) in leave-one-league-out over the 10 scored soccer leagues, the bucket-mean predictor's mean absolute error is below the error of predicting the pooled mean for every game. Serie A and EFL Championship have no ground truth of their own, so what is shown for them is an **analogy** from the scored leagues and the output says so by name.

## Done condition (artifacts, Rule 89)

1. `outbox/notscored-finish-words-<date>.json`: for every NotScored final in the committed capture, the word or the named refusal (`missing-score`, `level-in-sport-without-ties`, `sport-outside-ruling`), plus per-sport totals with the denominator printed in the same breath (Rule 91). Assertions inside the artifact: 0 words on a game that is not `Final`; 0 `Overtime` words where the status is unknown; 0 numbers.
2. `outbox/notscored-soccer-fit-<date>.json`: the per-league table above, the leave-one-league-out errors against the pooled-mean baseline, and a verdict per NotScored competition (`analogy-offered` or `not-offered`, with the rule that decided it).
3. Compile-the-violation proof: a call site that passes `Scheduled` or `InProgress` to `finishWord` fails with the compiler's own error; the anchor is asserted unique and applied.
4. `drama_peak` stays write-once: the same D1 count query returns identical numbers before and after (nothing here writes).

## Tasks

0. **Probe block first.** `git log --oneline -5` in field-laboratory; rerun the probe block's queries; stop and report if any number differs (a differing number is a finding, not a rounding).
1. **Export the capture on a runner** (LAB-FIRST-A, "cannot run here" is not an excuse): scored rows (`sport`, `league`, `date`, `home_score`, `away_score`, `went_to_ot`, `drama_peak`) and NotScored finals (the same plus `id`), written to `data/` with its provenance. First identify by probe which relay `/archive/*` read route returns those columns; no D1 credentials go into this repository. If no route carries them, that is a Rule 60 relay gap and a second CC-CMD is filed in field-relay-nba before this one closes (Rule 87.4).
2. **Part C in the laboratory**: the union, `finishWord`, the threshold table, the refusals; the suite rows; the render proof on the committed capture.
3. **Mutations (Rule 90), each written before the check and shown red**: read `Final`'s `bool` instead of `g.Overtime` (the unknown becomes "regulation"); drop the `AmnestyZone` parameter; move a threshold by one (7 to 8, 3 to 4); `<=` to `<`; treat a level score as a word in NHL, NBA and CFB; return `Scored` for a word; add a word for an out-of-ruling sport.
4. **Part B measurement**: the fit table, leave-one-league-out, the verdicts. Reported as a measurement; not wired to a renderer.
5. **Gate**: the laboratory confidence gate, run rows named; anything that cannot run in the sandbox runs on a runner.
6. **Port Part C to field-tonight** only after the owner answers decision 2: same module, the 14-row gate with `--record`, the surfaces limited to `Scoreboard.postGameDramaText`'s and `StatsView`'s existing post-game lines. Never a card face, never a share image, never pre-game. **Part B is not ported**; its number is not displayed anywhere until decision 3 is answered.
7. **Outbox manifest** (last): commit, `verify` run id, the two artifacts above, and the printed denominators.

## Blocked by, and unblocked when

- Tasks 0 to 5: not blocked.
- Task 6 (any display in field-tonight): blocked by decision 2 (the owner approves or changes the words and thresholds). Unblocked when the owner replies to the table above. Verify: `node -e` over `outbox/notscored-finish-words-<date>.json` for the counts in the table.
- Showing any number (Part B), anywhere: blocked by decision 3 (`'326`, Rule 45: for the owner and counsel; not assessed here). Unblocked when the owner says so in a message or a CC-CMD. Until then Part B is a measurement only.

## Addendum 2026-12-11 (later): four proposed upgrades to Part B, tested before adoption (Rule 100)

The owner's message proposed four upgrades. Each was run against one command that could refute it (D1 `field-archive`, relay `scripts/drama-backfill.mjs` and jubilant-bassoon `src/legacy/field.js` at origin/main, read 2026-12-11).

| # | proposal | verdict | what the command said |
|---|---|---|---|
| 1 | capture NBA/NHL/NFL/CFB play-by-play offline and score it with the existing `dramaScoreLive` to get ground truth | **NOT ADOPTED; owner ruling needed** | The backfill's `dramaScoreLive` has branches for `mlb`, `wnba`, `afl` and a soccer `else`; it has no basketball, hockey or football branch (the client's live `dramaScoreLive`, `field.js:23257`, has an "NBA / NHL / NFL" `else` table, and the backfill never ported it). The rows do carry `espn_event_id` (NBA 414 of 414, NHL 595 of 595, NFL 241 of 241, CFB 901 of 901). A capture would produce the scorer's output on a model that no NBA, NHL, NFL or CFB reading has ever checked: it extends the scorer, it does not verify a fit, and it is the drama model for four sports that `outbox/drama-not-scored-2026-11-15.md` named as a product gap. A bulk play-by-play pull also falls under Rule 78 (rate) and Rule 45 (terms): flagged, not assessed. |
| 2 | add period or late-game inputs (margin entering the final period, lead changes, times tied) | **DIRECTION SUPPORTED; inputs not available** | The real score is the maximum over states of `base * 52 + timeBonus + sitBonus + upsetBonus`, and the observed maxima equal the formula's late-tie values: WNBA 74 = tied in overtime (52 + 22), soccer 78 = tied at 90+ with stoppage time (52 + 18 + 8). So the margin at late states drives the peak, and a one-goal soccer final reaches 78 when a late goal decides it (73 of 772 one-goal finals are >= 70). "Sharply separates" is NOT measured: D1 has no period score, and `Desk.Game` has no period or linescore field (`grep` of `src/Desk.fs`). The inputs need a capture of ESPN linescores or a relay contract change (Rule 60, Rule 70). |
| 3 | use `ClosingOdds` (upset or spread surprise) | **REFUTED on the available ground truth** | At the same margin band (close = margin <= 1 for MLB, <= 6 for WNBA; the favourite is the side with the lower American moneyline number in `closing_odds`; level finals excluded), mean `drama_peak` when the pre-game underdog won versus the favourite: MLB close 77.2 (n 134) vs 76.9 (n 167); MLB wide 62.0 (n 346) vs 62.3 (n 462); WNBA close 65.1 (n 30) vs 63.7 (n 40); WNBA wide 57.4 (n 37) vs 55.6 (n 107). The largest gap is 1.8. The scorer has no odds term (its `upsetBonus` is a soccer rank gap). Spread cover, three-way soccer prices and the sports with no ground truth were not tested. The odds in the row are a vendor's (`source: draftkings`); their use in a display is a Rule 45 question. |
| 4 | show a calibrated range instead of a bare integer | **ADOPTED IN FORM, corrected** | Soccer, scored, by final margin 0, 1, 2+: n 492, 772, 805; 10th, 50th, 90th percentile 57, 70, 78 / 52, 55, 63 / 52, 52, 57. "Mean plus or minus the mean absolute error" (5.8, 5.4, 1.5) covers 79%, 50% and 87% of games in those buckets, so it is not a calibrated band; the empirical interval is. At margin 0 the interval is 57 to 78: 21 points wide. Whether a range lowers the `'326` surface is not assessed (Rule 45); a range is still a number on the drama scale. |

### New finding, from the same probes: Serie A and four more competitions are NotScored by a string match, not for lack of a model

`classifySport` (`scripts/drama-backfill.mjs`) returns `soccer` only for the name `epl` exactly, or a name containing `soccer`, `world cup`, `wc26`, `fifa`, `mls`, `liga`, `ligue`, `premier` or `league`. "Serie A", "EFL Championship", "FA Cup", "EFL Cup" and "EFL Trophy" contain none, so they return `other` and are written `drama_peak = 0, drama_arc = null`; "EFL League One" matches `league` and "Bundesliga" matches `liga`. That is 628 finals today (Serie A 140, EFL Championship 240, FA Cup 60, EFL Cup 81, EFL Trophy 107), every one with an `espn_event_id`. The defect has been known since 2026-11-02 and carried forward twice without an owner: field-relay-nba `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` ("Serie A is soccer and the classifier skips it; that is a separate defect, carried forward") and `outbox/cc-session-2026-11-02-scheduled-job-skipped-every-time.md` ("the Serie A classifier skip"). No CC-CMD owns it (searched 2026-12-11 by content in the relay's `docs/` and `outbox/`).

One command on whether the existing scorer could read such a game: the relay route `/espn-summary/sports/soccer/fifa.world/summary?event=401880104` (EFL Championship, Derby v Bristol City, the slug the backfill uses for any league it does not name) answered 200 with that match. NOT shown: that its `keyEvents` (goal minutes) are present, because the probe tool truncated the body. La Liga is scored 152 of 152 under the same slug, so ESPN looks the event up by id.

**What this does to Part B.** For these five competitions the fix is to score them with the real scorer, not to estimate them ("no fallbacks, only fixes"). If the owner takes that route, Part B has no soccer population left to fit, and the finish words (Part C) cover the rest. That is a change to a producer whose writes are final (`drama_peak` is write-once), in field-relay-nba, so it is its own CC-CMD there (Rule 87.4, Rule 70), with a keyEvents probe first, and it needs the owner's go: it extends what the relay computes. It is not written yet. Until the owner rules, Part B stays as specified above and nothing in it is built.

## Addendum 2026-12-11 (after the relay probe): the relay CC-CMD exists and its keyEvents probe has been read (BUILD-ON-A: added here, not filed again)

This supersedes the sentence above, "It is not written yet." The owner chose "File the CC-CMD and run the probe", and kept "B + C" as filed. Read from field-relay-nba on `main`: `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` (the five names; the goal filter; a tally guard), `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md` (the 34 scored rows whose arc is a 0-0 series), session doc `outbox/cc-session-2026-12-11-soccer-keyevents-coverage.md`. Probe run 48715527315, `outbox/soccer-keyevents-coverage-20261211T044458Z.json` in that repository, read 2026-12-11.

What it says about the 628 (all five competitions, the whole population, 628 of 628 read, 0 failed):

- ESPN's summary for each of them carries the goals: its `scoringPlay` count equals the stored total in 875 of 875 rows read across all arms. Under the backfill's own default slug (`fifa.world`) **531 of the 628 rebuild the stored final exactly** from the key events, with the backfill's own functions.
- The other 97 do not, and every one is short by exactly its `Penalty - Scored` count: the backfill's goal filter does not count that type. A game whose every goal was a converted penalty rebuilds as a 0-0 (7 of the 628).
- So these finals are not unscoreable. They are unscored by a name match (`classifySport`) and, once scored, would be mis-scored by the goal filter unless it is fixed too. Both are the relay CC-CMD's Task 2, which waits on the owner (D1 to D4 there). Nothing in D1 was written or reset; the 628 stay NotScored by the owner's choice.

What this does to Part B, stated and not decided:

- A relay fix writes only rows that are still NULL. The 628 are stored 0, not NULL, and the owner kept them. So Part B's soccer population remains the **closed set of those 628 finals from before the fix**, and later soccer finals of these competitions will arrive scored. Part B as specified (a 10th-to-90th percentile interval by final margin, fitted on scored soccer) is not changed by this.
- The fitted sample (scored soccer, n 492 / 772 / 805 by margin 0, 1, 2+) was produced by the same filter. 15 of a 74-row sample of scored soccer rows reconstruct short by `Penalty - Scored` (a sample rate, no interval; whether their stored arcs were computed from the short tally is not yet established: relay CC-CMD 2, Task 1b). If it is established, the fit's percentiles carry that defect, and Task 2 of this CC-CMD (the fit) should wait for it. Not decided here: the owner's call.
- That ESPN can rebuild these finals is a fact about the data, not an instruction: a value computed on read from key events is a different thing from an estimate, and the `'326` question (Rule 45) applies to it as to any number. Not assessed.

## Not in scope

The relay serving `went_to_ot` for football, Serie A, EFL and the cups (the word "overtime" is therefore unavailable for them; a relay CC-CMD is the owner's call, and the finish words above do not need it); any relay change; MLB, WNBA, golf and CFL (not in the ruling); the 20 `PGA Tour` rows that carry scores (not examined); a pre-game or live value of any kind; the card face and the arc poster (held); any legal assessment of the `'326` question (Rule 45).
