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
