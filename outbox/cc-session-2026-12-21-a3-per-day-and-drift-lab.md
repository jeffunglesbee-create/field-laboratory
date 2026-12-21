# Session doc: A3, the per-day tabulation and the drift check (2026-12-21)

**Order.** The two items the A3 line of `docs/CC-CMD-2026-08-23-finality-dimension.md` lists as having no executor of their own: (1) a read that tabulates `GAME-LEADER-WITH-SEASON-WINDOW` and `SEASON-LEADER-WITH-GAME-WINDOW` per day against stage 1's census, done when the per-day count of mislabels is printed beside the census's count for the same window; (2) a drift check that the relay's ported functions and the census return the same verdicts on the same sentences, going red when one ported function is changed. They were step 2 of the plan the owner asked for on 2026-12-21 ("What is the a-series completion plan and next GIO steps between now and 02:29z ..."). The owner's A3 direction of 2026-12-18 holds: measure and record, change and delete nothing. BUILD-ON-A: recorded in the existing CC-CMD, no new one filed.

**Placement.** LAB-FIRST-A: both are measurements and checks, and they live here. Local commit, push held (the push of the batch is the owner's yes of 2026-12-21, timed after the 02:29Z census read; this commit is not in that batch and needs its own ask).

## Part 1: what landed

| file | what |
|---|---|
| `scripts/figure-window-per-day.mjs` (new) | `tabulate`, `totals`, `lines` and the read. `--self-test`: 17 checks over a hand-derived fixture (three census days, ten relay writes). Without the flag it reads `GET /quality/figure-window?date=<d>&limit=200&offset=<n>` for every census day and the day after the last, to the end of every page, and writes `outbox/figure-window-per-day-<UTC stamp>.json` with `wx` (never over an existing file). It needs a census file (`--census=`), whose days are the window. |
| `scripts/mutate-figure-window-per-day.mjs` (new) | 17 mutations on a copy, a positive control first, every anchor asserted unique and applied. **17 of 17 caught.** The first run caught 14: three survived because the fixture could not tell them apart (a figure flagged under both verdicts, a write that is not `compared` on a census brief, a census mislabel the relay never flagged). Fixture rows were added, the expected values derived by hand, and the run repeated. |
| `scripts/check-figure-window-drift.mjs` (new) | `compare` runs the lab's and the relay's copy of the seven ported functions (`sentencesOf`, `clausesOf`, `attachedToRecord`, `windowsOf`, `figuresOf`, `windowFor`, `playerFor`) on the same input, and holds the per-day script's copy of the two mislabel verdicts to the relay's `MISLABEL_VERDICTS`. `--self-test`: 17 checks. `--mutate`: 36 mutations (18 anchors, each applied to the lab's copy and to a copy of the relay's file, plus the two verdict lists), each of which must turn the check red AND name the function it broke. **36 of 36 caught.** |
| `outbox/figure-window-census-20261221T2036Z.json` (new) | a real census run, 2026-12-21T20:36Z, over 2026-12-18..2026-12-20: 80 briefs, 270 figures, 6 `GAME-LABELLED-SEASON`. Written by the unchanged `scripts/figure-window-census.mjs`; it is also a larger corpus for the drift check (the check reads every committed census file). |
| `outbox/figure-window-per-day-20261221T2043Z.json` (new) | the record of the one real run of the tabulation against the census file above. |
| `.github/workflows/verify.yml` | one step, "The figure-window per-day tabulation and drift check can be made to fail": the two self-tests and the per-day mutations (all offline). |
| `.github/workflows/figure-window-drift.yml` (new) | on a push touching the census, the tabulation, the check or this file, and on dispatch: self-test, the comparison against a checkout of the relay, and the 36 mutations. Same shape as `gio-parity.yml`. |
| `.github/workflows/drift-sentinel.yml` | one daily step after the GIO parity step, reading the same `.relay-src` checkout, so a relay change that no push here can see is asked daily. |

## Part 2: premises tested before they were written down (Rule 100)

| premise | one command | answer |
|---|---|---|
| the relay's `date` is the census day, so rows can be grouped by it | join the 2,727 relay rows read earlier in this session to the census file by brief id, compare the two days | **refuted.** Of 120 brief-and-date pairs, 57 have the census's day and 63 do not. `game_live_nhl_401892958` has writes dated 2026-12-18 until 23:46:17 and dated 2026-12-19 from 01:01:30 (the date follows the UTC clock). So a relay row of a census brief is counted under the CENSUS day; every other row is counted in its own block by its own date. |
| the two ported function sets are identical today | normalise semicolons and compare the text of each function | seven of seven identical but for one semicolon inside `clausesOf`; then the behavioural run: 7 functions identical on 1,004 sentences and 1,821 figures. |
| the relay's flags and the census's count are one population | tabulate both on the same days and join on brief, player, value, unit | **refuted, and the table says so.** The census judges the FINAL text against the box score; the relay judges every WRITE against the prompt's labelled line. See Part 3. |
| the relay's mislabel figures that the census has no row for are replaced texts | for each, look for the figure in the brief's last relay write | **confirmed for the 39 on census briefs:** none is in the brief's last write (the only two that are belong to `game_live_nhl_401892978`, a game outside the census window). Measured against the relay's last write for that brief, not against the stored `briefs` row. |

## Part 3: the per-day table (read 2026-12-21T20:43Z)

Window: the census file's days, 2026-12-18..2026-12-20 (ET), 80 briefs, 270 figures. Relay read for 2026-12-18..2026-12-21: **2,879 of 2,879 rows** the route reports for those dates (65, 1,292, 1,066, 456), 0 failed page reads; 9 of the 80 census briefs have no relay row (the record is written only by the game-brief queue consumer).

| census day | census figures | had a season value | GAME-LABELLED-SEASON | relay briefs | relay writes | distinct mislabel figures (GAME-LEADER-WITH-SEASON-WINDOW / SEASON-LEADER-WITH-GAME-WINDOW) | mislabel rows (same order) | census mislabels the relay flagged at some write |
|---|---|---|---|---|---|---|---|---|
| 2026-12-18 | 77 | 2 | 1 | 23 | 187 | 16 / 0 | 21 / 0 | 1 of 1 |
| 2026-12-19 | 61 | 4 | 3 | 17 | 250 | 18 / 0 | 26 / 0 | 3 of 3 |
| 2026-12-20 | 132 | 5 | 2 | 31 | 370 | 23 / 0 | 26 / 0 | 2 of 2 |
| all | 270 | 11 | 6 | 71 | 807 | 57 / 0 | 73 / 0 | **6 of 6** |

Outside the census population (relay rows of briefs the census does not hold, by the relay's own date): 2026-12-18 27 writes; 2026-12-19 974; 2026-12-20 725; 2026-12-21 346 writes, 71 briefs, **3 mislabel rows** (briefs of games not yet final). The sum of all writes is the 2,879 read.

**What the join says, as counts and nothing more.** The relay's 57 distinct mislabel figures on census briefs, by the census class of the same figure (same brief, player, value, unit) in the final text: `GAME-LABELLED-SEASON` 6, `GAME-OK` 8, `EQUALS-GAME-LINE-NO-SEASON-VALUE` 2 (NBA, no season value to compare), `BOTH` 1, `COULD-BE-EITHER` 1, **no census row 39** (the figure is not in the final text; all 39 are in an earlier write only, Part 2). Every `GAME-LABELLED-SEASON` figure of the census was flagged by the relay at some write (6 of 6). `SEASON-LEADER-WITH-GAME-WINDOW` has 0 figures on all three days. Whether comparator A has answered the question or comparator B is still wanted is the owner's call (the CC-CMD: "B only if the question is left open, which no one has decided"); the counts above are the evidence for it, and they are almost all NHL `game_live` writes: the record is not broken out by sport, and in the 2,727 rows read earlier 70 of 73 mislabel figure rows were NHL `game_live` and 3 NBA `game_live`.

## Part 4: what was verified and what was not

- **Verified here (run in this session):** the per-day self-test 17 of 17 and its 17 mutations 17 of 17; the drift check's self-test 17 of 17, its comparison against the relay checkout at `main` (7 functions identical, 1,004 sentences, 1,821 figures; floors met; the coverage line prints window, record and player counts), its 36 mutations 36 of 36 with the control green first; YAML of the three workflows parses; the real tabulation run above; the `verify.yml` step's three commands each exit 0.
- **Coverage of the drift check (Rule 91):** 1,004 sentences (985 from two committed census files, 20 built in, one overlap), 1,152 texts for `sentencesOf`, 113,610 positions for `attachedToRecord`, 5,463 `playerFor` calls. It does not prove agreement on a sentence outside that set; the `WINDOWS` table is compared through `windowsOf`'s output, not as text. The `lead` window is reached by 1 sentence only, which is its floor.
- **Not read:** any of the three workflow changes on a runner. `figure-window-drift.yml`, the new step of `drift-sentinel.yml` and the new step of `verify.yml` have no run yet; all three need the push, and the first read of each is the run that push triggers. The drift check itself was run here against the relay checkout, the same file the runner checks out.
- **Not built:** the third item of the A3 line, comparator B, because the owner has not ruled that the question is left open (Part 3 is the evidence). NHL goals are the only count with a season value in the box score, so the census side can say "mislabel" for NHL goals alone.

## Part 5: for the owner

1. **Decide whether comparator A has answered it.** The counts in Part 3 say the relay's flags contain every census mislabel of three days (6 of 6) and also flag 51 more distinct figures that the final text does not (or does not as a mislabel). If A is enough, B is not built. If the question is still open, B is the ESPN box score at write time.
2. **Push of this commit** needs its own yes; the plan row for it is after the 02:29Z census read, with the census-results commit.
