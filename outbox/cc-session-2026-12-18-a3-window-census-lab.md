# Session doc: A3 stage 1, the figure-window census (2026-12-18)

**Order, verbatim (2026-12-18).** Asked which route A3 ("bind the window to the figure") should take, with three options on the table (score the mismatch under a new `SCORING_ERAS` entry, retry the brief, or rewrite it deterministically), the owner answered: "We want whatever gets us the most information without deleting or overwriting anything."

**How that was read, and what it rules out.** Measure and flag only. No retry (that overlaps A1), no rewrite, no refusal, no change to a stored brief, score, era or `scoring_version`, and every record is a NEW dated file that cannot overwrite an earlier one. Stage 1 is therefore a read-only instrument and a committed record of one real run. What a check should do about a mismatch is not decided here; it is decided after this says how common one is.

HEAD progression: laboratory `85ce5c61` (on `main`) to this commit. field-relay-nba was read (`src/journalism-quality.js`, `src/context-assembler.js`) and not changed. A push needs the owner's yes, one per push; this doc is written before that is asked and does not claim it.

## Part 1: what landed

| file | what |
|---|---|
| `scripts/figure-window-census.mjs` (new) | the instrument. Pure functions plus a read of the relay. `--self-test` (42 checks, one a deliberately wrong expectation that must be refused). Without the flag it reads and writes one new record under `--out` (default `outbox/`) with `flag: 'wx'`. |
| `scripts/mutate-figure-window-census.mjs` (new) | 36 mutations, each on a copy under the real path of `os.tmpdir()`, each anchor asserted unique and applied. **36 of 36 caught.** |
| `outbox/figure-window-census-20261218T1830Z.json` (new, 835 KB) | the record of the real run over 2026-11-18..2026-12-17: the coverage line, the tally, and every judged figure with its sentence. |
| `.github/workflows/verify.yml` | one step after the claim harness: "The figure-window census can be made to fail" runs the self-test and the mutations. |
| `docs/CC-CMD-2026-08-23-finality-dimension.md`, this file | the records (A3 entry, status paragraph). |

## Part 2: the rule the instrument applies

For every stored `game_live`, `game_recap` and `pre_game` brief of a FINAL NBA or NHL game that has a count figure ("22 points", "2 goals"; an average such as "24.8 PPG" or "10 points per game", a decimal, a percentage and a record are not count figures), each sentence is cut into clauses and each figure is given:

- **the window** of its own clause: "this season", "tonight" and the like. A window that dates a record ("a 24-7-4 record this season", "7-8-1 home this season") is not handed to a figure beside it. A window after the figure in its clause beats one before it. One that opens the sentence reaches a later clause.
- **the player**: the latest player name before the figure, matched against the box score with accents folded. Two players sharing a surname are AMBIGUOUS-PLAYER and are counted, not guessed.

The figure is then compared with the final box score the relay serves from ESPN (`/espn-summary/sports/<sport>/<league>/summary?event=`): NBA `PTS`, `REB`, `AST`; NHL `G`, `A`, points as `G + A`, and for goals `YTDG` as the season value.

**GAME-LABELLED-SEASON is deliberately strict.** A season total at any moment of the game lies in `[season − game, season + game]` (the box score's `YTDG` is as of the game: Draisaitl, 2026-12-10 G1 YTDG 29; 2026-12-17 G2 YTDG 31). Only a figure that equals the game line AND is outside that interval is called a mislabel. One inside it is COULD-BE-EITHER, and one that is neither the game line nor inside it is MATCHES-NEITHER. The NBA box score has no season value at all, so no NBA figure can be called a mislabel, only EQUALS-GAME-LINE-NO-SEASON-VALUE.

## Part 3: premises, each with the one command that tried to refute it (Rule 100)

| premise | the command that could refute it | result |
|---|---|---|
| A box-score figure labelled "this season" is often the game line | the hand measurement of 2026-12-18 on one slate (Avdija, McTavish, Draisaitl); then 24 strict rows of the 14-day dry run read by hand | 3 of 3 checkable sentences, and 24 of 24 rows read, were game figures labelled as season figures; the instrument then ran on 30 days |
| The window word in a sentence belongs to the nearest figure | a Larkin sentence: "The Oilers' league-best 24-7-4 record this season cannot overcome Larkin's 1 goal" | refuted: a false positive. `attachedToRecord` now keeps a window that dates a record away from a figure beside it; the self-test holds the sentence and the "home" and "road" variants |
| A game value of 1 or 2 can be told from a small season total | the 14-day dry run: GAME-LABELLED-SEASON 25, SEASON-OK 0 | refuted: 2 tonight and 3 on the year may have been 2. The strict `[S−G, S+G]` rule and COULD-BE-EITHER replaced it: 24 of 25 strict |
| The instrument can see a true season total | a figure that equals `YTDG` | SEASON-OK 7 in the real run (and a self-test row), so the instrument is not blind to the right answer |
| The harness catches what it claims to | 36 mutations on copies | 33 of 36 on the first run; the 3 misses were closed by new self-test rows (a window that dates a home record, an accent in the sentence, a unique anchor for the denominator); 36 of 36 after |
| The harness is a real control, not a printed sentence | `scripts/mutate-copy-check.mjs --only figure-window-census` | first run 5 of 9: the census printed no tally line and the harness read an exit 0 with no output as a pass; the self-test now prints `42/42 checks passed` and the harness requires it; **9 of 9** |

## Part 4: the real run (Rule 91: the denominator is in the record's own coverage line)

Record: `outbox/figure-window-census-20261218T1830Z.json`, generated 2026-12-18T18:30Z. Coverage line, verbatim: "read 30 day(s) 2026-11-18..2026-12-17 (ET): 9679 briefs, 2675 of type game_live/game_recap/pre_game; 497 of those are NBA or NHL game briefs of a FINAL game with at least one count figure (0 more have a count figure and a game not yet final: skipped); 357 box scores asked for, 354 read, 3 failed; 1734 count figures judged. NOT read: any sport but NBA and NHL, narrative_context briefs, the brief a card shows (every stored brief of the types above counts), figures that are not a count (averages, percentages, records), games outside these days."

| class | figures |
|---|---|
| GAME-OK | 1001 |
| GAME-OK-EARLIER (a live brief's earlier line) | 265 |
| NO-WINDOW | 153 |
| NOT-THE-GAME-LINE-SEASON-UNVERIFIED | 85 |
| AMBIGUOUS-PLAYER | 59 |
| EQUALS-GAME-LINE-NO-SEASON-VALUE | 54 |
| NO-PLAYER | 49 |
| **GAME-LABELLED-SEASON** | **33** |
| EXCEEDS-GAME-LINE | 13 |
| **SEASON-OK** | **7** |
| SEASON-DURING-THE-GAME | 6 |
| NOT-IN-BOX-SCORE | 4 |
| COULD-BE-EITHER | 2 |
| BELOW-FINAL-LINE | 2 |
| MATCHES-NEITHER | 1 |

**Headline.** Of the 49 NHL goal figures labelled "this season" for which the box score gives a season value, **33 (67%) are the player's game goals**, 7 are exact season totals, 6 are consistent with a season total during the game, 2 could be either, and 1 matches neither.

- All 33 are NHL goals, and in all 33 the window phrase follows the figure ("scored 2 goals this season"). By type, 32 are in `game_live` briefs and 1 in a `game_recap`.
- 33 NBA figures labelled with a season window equal the game line. They are reported as EQUALS-GAME-LINE-NO-SEASON-VALUE, not as mislabels, because the NBA box score cannot say what the season value was.
- 13 "tonight" figures exceed the player's final line (EXCEEDS-GAME-LINE). They are possible attribution errors or wrong figures; the census does not say which.
- 1001 figures with a game window equal the player's final line and 265 more equal a live brief's earlier line; 13 are above the final line and 2 are below it in a recap. The 33 are the season-window defect; the 13 are a separate, smaller question the census names and does not answer.

## Part 5: what was verified and what was not

Verified in this session, with the artifact:

- `node scripts/figure-window-census.mjs --self-test`: exit 0, `42/42 checks passed`.
- `node scripts/mutate-figure-window-census.mjs`: `36 of 36 mutations caught.`
- `node scripts/mutate-copy-check.mjs --only figure-window-census`: `9/9 checks passed`.
- The record above, read from the relay's own routes in this sandbox (the relay host is reachable from here).

**Not covered (the coverage line says so, repeated here):** any sport but NBA and NHL; `narrative_context` briefs; which brief a card shows (every stored brief of the three types counts); figures that are not a count; days outside the 30; a brief whose game was not final when read; the three box scores that failed to read; the figures the census could not place (NO-PLAYER 49, AMBIGUOUS-PLAYER 59, NO-WINDOW 153), which are counted and not judged. The prompt actually sent to the model is not stored (P5), so the census says what is in the stored brief and not why it is there. Whether the model was handed "Season leaders" or "Game leaders" for those games is not read here.

## Part 6: what stage 2 would be, and why it is not built

The A3 done condition as written ("next cycle's briefs for the same games carry no box-score figure labelled this season") needs a brief to change, which the owner's direction rules out. It is restated in the CC-CMD as a measurement: the census runs again over a later window and the GAME-LABELLED-SEASON count is the number to watch.

A stage 2, if the owner wants one, is an additive relay-side record of the same verdict at write time: a new key or table, with no change to `brief_text`, `quality_score` or `scoring_version`. It needs the owner's decision and a write approval, and nothing in this commit assumes it.

## Part 7: carry-forwards

None built on spec. One is named and left to the owner: whether the 33 NHL mislabels should lead to any change at all, and which kind. The next census run is a dispatch away (`node scripts/figure-window-census.mjs --days=30 --end=<day>`), and it writes a new file.
