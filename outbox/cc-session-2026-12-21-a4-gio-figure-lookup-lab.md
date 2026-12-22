# Session doc: A4, the GIO figure-lookup measurement (2026-12-21)

**Order.** Owner ruling R2 of 2026-12-21 ("All picks approved", answering the table whose R2 row read: A4, go, limited to the four figure classes P4 found in the GIO: scores, margins, period scores, leader values; 65 of 170 cited figures, 38%; the other classes, 79 of 170 absent, are not attempted). The A4 line of `docs/CC-CMD-2026-08-23-finality-dimension.md` puts the measurement first: "Done: for 20 tonight games, the share of cited figures found in the GIO, printed with the 20 (Rule 91), before any prompt change." It was step 3 of the plan the owner asked for on 2026-12-21. BUILD-ON-A: recorded in the existing CC-CMD, no new one filed; the extractor and the number-equals-number idea are P4's (`outbox/p4-p5-reads-2026-12-20/p4-gio-figures.mjs`).

**Placement.** LAB-FIRST-A: a measurement lives here. It reads and records and changes nothing; no prompt moves. Local commit, push held (not in the batch the owner approved for after the 02:29Z read; it needs its own ask).

## Part 1: what landed

| file | what |
|---|---|
| `scripts/gio-figure-lookup.mjs` (new) | `figuresOf` (P4's rules, each figure once per brief, now with its place and sentence), `classify` (SCORE, PERIOD, MARGIN, LEADER = found; VALUE-ONLY, TOTAL, ELSEWHERE, NOT-JUDGED, ABSENT = not), `tally`, `perDate` and the read. `--self-test`: 36 checks, hand-derived expectations over two real GIO bodies of 2026-12-20 (WSH at BKN, OTT at CHI). The read lists `GET /v2/games?sport=&date=` for each date, takes the first `--limit` final games in the order the dates were given, asks `GET /v2/gio?sport=&date=&event=` for each, judges the brief the GIO itself serves (`context.brief`), and writes `outbox/gio-figure-lookup-<UTC stamp>.json` with `wx` (never over an existing file; two runs in one minute collide and the second stops). |
| `scripts/mutate-gio-figure-lookup.mjs` (new) | 27 mutations on a copy, a positive control first, every anchor asserted unique and applied. **27 of 27 caught.** On the first run two anchors were not unique or no longer matched after an edit of mine (the harness said so by name and applied nothing); both were re-anchored and the run repeated. |
| `outbox/gio-figure-lookup-20261221T2052Z.json`, `outbox/gio-figure-lookup-20261221T2053Z.json` (new) | the two rehearsal reads: the 33 final games of 2026-12-18 and 2026-12-19 (the games P4 read), and the 19 final games of 2026-12-20. |
| `.github/workflows/verify.yml` | one step, "The GIO figure lookup can be made to fail": the self-test and the mutations (offline). |

## Part 2: the classes, as built

- **SCORE:** a pair equal to the final score in either order (even a one-digit pair), or a number that follows the team it is the score of ("Brooklyn Nets 105"; the team may be named by its name, abbreviation, club or mascot, with only a verb or punctuation between).
- **PERIOD:** a pair equal to one period's pair of scores (a one-digit pair only when the sentence has a period word, because 2-1 matches anything), or a team's period score named with the team and a period word.
- **MARGIN:** a number equal to the absolute final margin, in a sentence about a result (margin, win, lead, by, ...). Without the cue the number is VALUE-ONLY.
- **LEADER:** a number equal to a leader's value, with that leader named before it in the sentence (full name or surname) and, when the figure names a unit, the leader's category. A figure beside a named leader that is not the leader's value says what the GIO holds for that player.
- **Not found, by name:** VALUE-ONLY (equals a SCORE, PERIOD, MARGIN or LEADER value but is not tied to it; P4 counted these as found), TOTAL (the two scores added), ELSEWHERE (a number of the market, series or injury fields, or a pair in the record or series summary), NOT-JUDGED (a small pair or one-digit count that matches by accident), ABSENT. Never evidence: the brief itself, an id, a date, the venue.

## Part 3: premises tested before they were written down (Rule 100)

| premise | one command | answer |
|---|---|---|
| R2's "the four classes are 65 of 170 cited figures, 38%" | the same 33 games through this script | **refuted as stated: 54 of 170 (31.8%).** P4's 65 was 47 "in the GIO as a value" plus 18 "arithmetic": a number equal to ANY number in the structure. 13 of the figures P4 called found are VALUE-ONLY here. P4's own script on the same games today gives 46 + 18 = 64 (the served briefs have moved a little since 2026-12-20 07:00Z), so the gap is the method, not the day. |
| the share is a property of the GIO and the brief | the same read on another night | **no, it swings:** 2026-12-20, 19 final games, 81 figures: 43 found (53.1%). |
| the extractor reproduces P4's denominator | 33 games, figures cited | **yes:** 170 figures on both. |
| a figure beside a leader's name is that leader's | classify the 12-18/19 figures that name a GIO leader and cite another value | the evidence column says what the GIO holds; see Part 4. |

## Part 4: the two rehearsal reads, 2026-12-21 20:52Z and 20:53Z

| read | games | briefs | figures | SCORE | PERIOD | MARGIN | LEADER | found | share | VALUE-ONLY | TOTAL | ELSEWHERE | NOT-JUDGED | ABSENT |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-18 and 12-19 (the P4 games) | 33 | 33 | 170 | 33 | 2 | 18 | 1 | **54** | **31.8%** | 13 | 0 | 3 | 18 | 82 |
| 2026-12-20 | 19 | 19 | 81 | 21 | 0 | 9 | 13 | **43** | **53.1%** | 2 | 0 | 0 | 5 | 31 |

By brief type (games, figures, found): 12-18/19: night_owl 22, 137, 46; game_live 4, 21, 2; game_recap 6, 8, 6; pre_game 1, 4, 0. 12-20: night_owl 11, 49, 26; game_recap 5, 21, 17; pre_game 3, 11, 0 (**3 of the 19 final games serve a pre_game brief**, which cites pre-game figures that a final GIO cannot hold). The read is of a FINAL GIO against whatever brief the GIO serves, so a game_live brief's in-play figures and a pre_game brief's season averages are ABSENT or VALUE-ONLY by construction; they are counted, not hidden.

A named GIO leader beside a different value (12 of 170 on the first read, 5 of 81 on the second, 17 in all). **All 17 read by hand on 2026-12-21**: the GIO bodies of HOU at MEM, PHX at MIL and SAC at NO fetched again for this, the other GIO values taken from the record. Result: 6 differ from the named player's own GIO value, 5 name a player the GIO does not list for that category, so there is nothing to compare, and 6 are a season average or total, not a game value.

- **Differ (6).** Five are `game_live` briefs read against the final GIO, consistent with a value written in play (the brief's write time was not checked): Sengun "21 points" (GIO 25), Spencer "22 points" (25), Sengun "6 assists" (7), Doncic "8 assists" (11), Sabonis "14 rebounds" (19). One is a `night_owl` brief: Booker "32 points" against 34. Whether that one is wrong or was written mid-game is **not read**.
- **Nothing to compare (5).** Durant "24 points" and "7 rebounds" (the PHX points leader in the GIO is Booker, the rebounds leader Maluach; Durant is not a GIO leader), Sabonis "22 points" (the SAC points leader is LaVine, 24), Green "17 points" (the NO points leader is Porter, 24), Eberle "5 shots" (the GIO lists no shots). The lookup read these against the player named first in the sentence, which is why the note names that player.
- **Season average or total (6).** "25.8 PPG", "27.4 PPG", "15.4 PPG", "21.9 PPG" and "19.6 PPG" in `pre_game` briefs, and MacKinnon "14 points this postseason" in a `night_owl` brief for a December game (the word "postseason" was seen, not judged).

So 6 of the 17 are a real figure-against-GIO disagreement, and five of those six are consistent with the brief type (a game_live brief read against a final GIO). The note is a pointer for a reader, not a class: none of the 17 changes the found count.

## Part 5: what was verified and what was not

- **Verified here:** self-test 36 of 36; mutations 27 of 27 with the control green first; YAML of `verify.yml` parses; the two real reads above (GIO answered 52 of 52 final games listed, 0 failed, 52 of 52 carry a brief).
- **Coverage (Rule 91):** NBA and NHL only; final games only; the brief the GIO serves, not every stored brief; figures counted once per brief by kind and text. It does not say whether a found figure is the RIGHT figure, only that it equals a GIO value that the sentence ties to it. The window label beside a figure is not read.
- **Not read:** `verify.yml`'s new step on a runner has no run yet (it needs the push).
- **The Done is not met.** It asks for 20 tonight games. 2026-12-21 has 15 NBA and NHL games (NBA 10, tipping 00:00Z to 03:30Z on 2026-12-22; NHL 5, the last at 03:00Z), so the last is final at about 06:00Z. The command is `node scripts/gio-figure-lookup.mjs --dates=2026-12-21,2026-12-20 --limit=20`: it takes the 15 of tonight first, then 5 of last night, and its coverage line says how many fall on each night. A one-shot reminder is set for 2026-12-22T06:30Z to run it.

## Part 6: for the owner

1. **R2's number was 38% and the strict lookup says 31.8% on the same games, 53.1% on the next night.** Period scores and leader values were 3 of 170 on the first read and 13 of 81 on the second, so whether to carry them in the prompt context is better decided on the 20-game read than on either of these.
2. **The prompt change is not built.** The Done puts the measurement first; this commit has none.
3. **Push of this commit** needs its own yes, with the census-results commit after 02:29Z.

## Part 7: the Done read, 2026-12-22 06:30Z

The command of Part 5 was run once (scheduled reminder, owner ruling R2): `node scripts/gio-figure-lookup.mjs --dates=2026-12-21,2026-12-20 --limit=20 --out=outbox`. Record: `outbox/gio-figure-lookup-20261222T0630Z.json`. The A4 commit was pushed on 2026-12-21 (lab merge `212fe5aa`); the "push" lines of Parts 5 and 6 are superseded.

| item | value |
|---|---|
| games listed, final | 2026-12-21: 15 of 15 (NBA 10, NHL 5); 2026-12-20: 19 final |
| games read | 20: all 15 of 12-21, then the first five NBA games the list returned for 12-20 (not a random draw) |
| GIO answered / failed / carries a brief | 20 / 0 / 20 |
| figures cited | 87 (each once per brief) |
| **FOUND** | **22 of 87 (25.3%)**: SCORE 9, PERIOD 5, MARGIN 4, LEADER 4 |
| not found | VALUE-ONLY 10, ELSEWHERE 3, NOT-JUDGED 6, TOTAL 0, ABSENT 46 |
| by served brief type (games, figures, found) | night_owl 3, 17, 7; game_brief 5, 8, 4; game_recap 8, 45, 11; game_live 4, 17, 0 |
| earlier reads | 12-18 and 12-19: 54 of 170 (31.8%); 12-20: 43 of 81 (53.1%) |

**The finding the read surfaced.** Five of the eight served `game_recap` briefs (NBA 401910162 to 401910166 of 2026-12-21) are stored `game_recap_nba_<id>` rows with source `kv_capture`, created 03:15Z to 03:45Z, whose text is identical to the same game's `game_live` row written at 02:45Z to 02:46Z (5 of 5 compared with one command over `GET /context/date/2026-12-21?include=cbb`). The text reads mid-game ("Miami leads 106-98 with 6:53 remaining in the fourth quarter", "Suns lead 83-81 in a tight contest", "78-75 entering the fourth quarter"). They carry 38 of the 87 figures and 6 of the 22 found; the other 15 briefs carry 49 figures and 16 found (32.7%). Source read (`/archive/game` in the relay): the per-game brief held in KV is copied into `briefs`, typed by the game's final state, `ON CONFLICT DO NOTHING`, so the text is whatever the last cycle left in KV. The same context read for 2026-12-20 and 2026-12-19 found no `kv_capture` NBA recap (12-20 recap rows: cron 6, completion-trigger 1; 12-19: cron 2); 2026-12-21 has 8 NBA recap rows (cron 3, `kv_capture` 5) and 9 NHL (cron 7, completion-trigger 1, `kv_capture` 1, not compared). Why 12-21 and not the earlier two days is not read, and no link to the 00:29Z deploy is claimed.

**It reaches R1.** The relay's yesterday catch-up decides whether a recap exists with a `SELECT` on the recap's briefs id (read from `src/yesterday-recap.js`, not run), which a `kv_capture` row satisfies, so it will not enqueue a real recap for the five games. The A1 follow-on's routes (a), (b), (c) and R1 do not name this writer. Owner decision, not taken here: whether `kv_capture` should file mid-game text as a recap at all, and what the catch-up's existence test should read.

**Hand read of the 13 figures that carry a "(names" note** (the 17 of Part 4 were read the same way):

| # | game, brief | figure | GIO value | reading |
|---|---|---|---|---|
| 1 | CHI at MIA, recap copy | Powell "36 points" | 40 | differs; mid-game text |
| 2 | CHI at MIA, recap copy | Giddey "15 assists" | 14 | differs; assists do not fall in a game, so a correction or a wrong figure, not read further |
| 3 | CHI at MIA, recap copy | Larsson "19 points" | none (rebounds leader only) | nothing to compare |
| 4 | PHX at MIN, recap copy | Booker "26 points" | 40 | differs; mid-game text; also equals a period score by accident |
| 5 | PHX at MIN, recap copy | Ball "27 points" | 39 | differs; mid-game text |
| 6 | MIL at SA, recap copy | Harper "6 assists" | 7 | differs; mid-game text |
| 7 | MIL at SA, recap copy | Rollins "18 points" | 20 | differs; mid-game text |
| 8 to 10 | IND at LAL and DEN at LAC, game_live | Doncic "36.4 PPG", Jokic "10.2 RPG" and "8.7 APG" | game leaders only | season averages; outside the four classes |
| 11, 12 | CAR at VGK, game_live | Aho "47 points this season", Eichel "43" | none listed | season totals; the note names Aho for both |
| 13 | HOU at TOR, game_brief | "31.3" | n/a | Toronto's net rating, not Sengun's figure |

So 6 differ (five fit a value written in play), 1 has nothing to compare, 6 are not a game value of the named player. None changes the found count.

**The 46 ABSENT, cut by words in the sentence (not hand classes):** 17 are a win-loss record pair, 11 carry season-average or rating wording, 18 are the rest. Records and season averages are outside R2's four classes.

**Not covered (Rule 91).** NBA and NHL only; final games only; the brief the GIO serves, not every stored brief; 14 of the 19 final games of 12-20 were not read; the window label beside a figure; whether a found figure is the right figure; the NHL `kv_capture` row's text.

**For the owner.** (1) Is the period and leader prompt change worth it? My read: no on this evidence. Those two classes are 9 of the 87 figures, and the figures that disagree with the GIO are mid-game text, which a prompt change does not repair; the stored-recap path is the larger lever. (2) The `kv_capture` recap rows above are a decision for the A1 follow-on and R1; nothing was built, pushed or dispatched in this part.
