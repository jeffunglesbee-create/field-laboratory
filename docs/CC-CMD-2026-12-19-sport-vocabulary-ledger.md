# CC-CMD 2026-12-19: sport-specific vocabulary is one ledger over five layers, and the finality reading is the first layer that needs a per-sport table

**Branch:** main — commit directly, do not create a feature branch or PR
**Repo:** field-laboratory (LAB-FIRST-A: this document and the ledger live here). The detector it concerns, `finalityAgreement` and its helpers, can only live in `field-relay-nba`, so task 2 and task 3 are relay work with a lab record, as every finality task has been.
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-19. Task 1 (this document, the ledger seed and the pointers to it) is built. Task 3 (the compounding feed) is built in the working trees of the relay, the client's contract copy and this repository on 2026-12-19, on the owner's yes to build it with the push held: nothing is pushed or deployed, so its done artifact is not met. Task 2 (the per-sport finish table) is built in the relay's working tree on 2026-12-19 on the owner's "A1, b please", push held: its done artifact is not met. Task 4 is not built: it needs the owner's decision in the last section, and each push, deploy or relay change needs its own yes.

## Why this exists

Owner, 2026-12-19, verbatim, in this order:

1. "This is a larger recurring issue over sport specific vocabulary" (on the finality detector's false positives).
2. "Search docs on drive and repos for sport-vocabulary documents".
3. "Sounds like that should change, this is a part of compounding existing information to get better each time" (on the finding that no document covers how the finality reading depends on the sport).

Read as: the sport-vocabulary work that exists is spread over four documents that do not point at each other, and the one place the vocabulary visibly hurts, the finality reading, has no home. This document is that home, and it is built so that each measurement adds to it instead of starting over.

## BUILD-ON-A: what was searched, and what each neighbour rules

Searched 2026-12-19 by content (not title): `git grep -a -l -i -E` over `docs`, `outbox` and `*.md` of all five repositories (field-laboratory, field-relay-nba, jubilant-bassoon, field-tonight, field-playground) for `sport[- ]specific (vocab|term|word|language)`, `per-sport (vocab|lexicon|word)`, `finish[- ]words?`, `sport vocabulary`, `sport-vocabulary`, `SPORT_VOCAB` and `sportVocab`; field-tonight and field-playground matched nothing; Drive by title (`vocabulary`, `lexicon`, `terminology`, `glossary`: 8 files, no next page) and by full text (`sport vocabulary`, one page read); the codex (`lexicon` 0 rows, `sport-vocab` 1 row, unrelated). Premise "no document covers the sport-dependence of the finality reading": TRUE on that search. The 08-23 finality CC-CMD covers the lexicon and A1 to A10 and says nothing about sport as a key.

| neighbour | layer | Status read | what it rules for this work |
|---|---|---|---|
| lab `outbox/2026-08-23-sport-vocabulary.md`, `outbox/2026-08-24-vocabulary-artifact-staged.md`, `scripts/sport-vocabulary-check.mjs`, 172 captures `outbox/sport-vocabulary-*.json` (newest 2026-12-19T06:36Z: 33 relay labels, 30 modelled, 3 declared unmodelled, 0 missing) | L1 labels | built, running in `drift-sentinel.yml` | "Model-on-observation cuts both ways"; a case fold is spelled out per label, never blanket (a blanket fold turns two sports into one); a measurement that is computed and then discarded is the failure to avoid (the 08-24 note), so every record here is a committed file |
| `CC-CMD-2026-08-22-brief-sport-contamination` and relay `SPORT_VOCAB_VIOLATIONS` (`src/journalism-quality.js`) | L2 wrong-sport words | CLOSED 2026-08-24 | Substring matchers false-positive (`period` matched a rule's name: relay `outbox/cc-session-2026-08-24-voice-exemplars.md`); precise markers beat generic words; **an unclassified sport takes the keep-everything path while looking classified** (relay `outbox/2026-08-29-three-labels-were-getting-every-exemplar.md`: "Null is not 'no exemplars'. It is all of them.") |
| `CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit` | L4 display words for finals | FILED; owner's "B + C"; decision 2 (the words and thresholds) PROPOSED; the card face and the arc poster are HELD | Nothing here may render on a card face or in a share image; Rule 99 (an unknown overtime is not "regulation"); `finishWord` is to refuse margin 0 in a sport that cannot end level (NHL, NBA, CFB). This document reads brief prose and renders nothing, writes no `went_to_ot` and computes no drama number |
| Drive, May 2026: "Semantic Vocabulary Migration", "Expanded Semantic Vocabulary", "TYPE C BUILD SPEC: Case C Vocabulary Classifier", and three companions | L5 semantic classes (MUST, WATCH, DISCOVERY, CAUTION, QUIET) | not read in full (excerpts only) | A different meaning of "vocabulary". ADR-002 is not assessed here and nothing in this document classifies a game for a viewer |

The other two Drive files the title query returned are the relay's A2 session documents (the finality lexicon): they belong to L3.

## The layers, with the names probed from source on 2026-12-19

| layer | question it answers | where (probed) | keyed by |
|---|---|---|---|
| L1 | which competitions exist | lab `src/Desk.fs` `sportOfString`, `sportMeta` (Matchup, IsSoccer, Modelled); the relay's games-table labels | a `Sport` case per label |
| L2 | is this word from another sport | relay `SPORT_VOCAB_VIOLATIONS` (6 entries: baseball 37 words, hockey 25, basketball 16, football 15, tennis 25, soccer 23) and `checkSportVocab` | `detectSportClass`, which returns baseball, hockey, basketball, soccer, football, golf, tennis or null |
| **L3** | **does this sentence report a finished game** | relay `_READS_FINAL`, `_READS_HEDGED`, `_FINAL_FORMS` (6 forms), `finalityAgreement(text, isFinal)` at `src/journalism-quality.js:1230`, `liveBriefHits`, the A1 refusal | **nothing: no function takes a sport** |
| L4 | what word names how a final ended | lab `docs/CC-CMD-2026-12-11-...` (unbuilt) | `Sport` |
| L5 | what class does the game belong to | Drive, May 2026 | none |

**One fact, several encodings (found on the way, not yet a defect).** The sport key is spelled at least three ways in code: the lab's `Sport` union, the relay's `detectSportClass` classes, and the relay's `_WENTTOOT_REGULATION_PERIODS` (`nba`, `wnba`, `nhl`, `mlb`) and `_WENTTOOT_SOCCER_SPORTS` (`epl`, `mls`, `ucl`, `wc26`) at `src/index.js:8416`. Any new per-sport table is keyed by `detectSportClass`, not by a fourth spelling.

**Measured coverage of that key (2026-12-19, `detectSportClass` at relay `108b728db`, over the 4,672 stored `game_live` rows):** 26 of 26 sport labels classify, none to null: soccer 19 labels, football 2, basketball 2, hockey 1, baseball 1, golf 1 (PGA Tour, 11 rows). Tennis has no `game_live` row.

## The ledger

### Measured baseline: the stock, and what it cannot say

Rows are the last write per game of the 4,672 `game_live` rows pulled 2026-12-19 13:23Z, read with the relay's `finalityAgreement(text, false)` and `finalityEvidence`. "Calls final" is the share whose verdict is `calls-a-live-game-final`. Labels with 40 or more rows (21 of 26); the five smaller are not shown.

| label | rows | calls final | leading evidence (count) |
|---|---|---|---|
| Ligue 1 | 126 | 95 (75%) | fell to 39; defeated 27; victory over 18; finished 15 |
| EFL Trophy | 100 | 75 (75%) | fell to 31; finished 23; victory over 20; 2-1 victory 14 |
| EFL Cup | 51 | 38 (75%) | advanced 21; victory over 8 |
| Serie A | 155 | 102 (66%) | fell to 38; victory over 26; defeated 19 |
| EPL | 155 | 91 (59%) | fell to 37; finished 19; victory over 19 |
| UEFA Europa Conference League | 108 | 60 (56%) | fell to 29; victory over 16; 1-1 draw 10 |
| UEFA Europa League | 108 | 58 (54%) | fell to 31; victory over 16 |
| Bundesliga | 123 | 65 (53%) | fell to 33; defeated 16 |
| UEFA Champions League | 106 | 54 (51%) | fell to 28; victory over 13 |
| MLB | 553 | 261 (47%) | victory over 84; edged 41; defeated 38; finished 37 |
| FA Cup | 58 | 25 (43%) | advanced 13 |
| EFL League One | 52 | 19 (37%) | fell to 7 |
| EFL League Two | 49 | 16 (33%) | fell to 11 |
| NBA | 482 | 137 (28%) | victory over 35; fell to 26 |
| EFL Championship | 60 | 17 (28%) | fell to 6; 1-1 draw 3 |
| WNBA | 82 | 22 (27%) | finished 16 |
| CFB | 951 | 122 (13%) | fell to 65; defeated 21; finished 20 |
| NFL | 241 | 21 (9%) | fell to 15 |
| NHL | 640 | 49 (8%) | victory over 14; defeated 6 |
| MLS | 244 | 15 (6%) | 0-0 draw 5; fell to 5 |
| La Liga | 159 | 2 (1%) | 2-2 draw 1; fell to 1 |

Coverage and what this table does NOT show (Rule 91): it covers the rows of one table on one day, 26 labels of which 21 are shown. It is a stock of last writes across scoring eras, with no game state on the row. **It is not a per-sport false-positive rate.** Six sampled rows (the lowest id for each of six sport and evidence cells, not a random sample) show why it cannot: five were last written between 01:51Z and 02:50Z on the day after their `date` (the evening-game window in ET, during or after the game, so the write hour does not separate a live text from a recap), and one (MLB, `game_live_mlb_401816619`, written 10:01Z, the morning) reads as a preview that cites an earlier result. The spread inside the soccer class alone runs from 1% (La Liga) to 75% (Ligue 1, EFL Trophy, EFL Cup) across 19 labels, so the class is too coarse to read a dependence off this table, and the label may be the right grain.

### Sentences read (the rows that grow)

Append rule: a row is added by whoever reads a sentence, with its source, so the table of task 2 is derived from rows and not from memory. A word enters a table only with at least one row here. `kind` is one of `result` (this game's final), `live-score` (this game's score now), `record` (a season or run record), `earlier-game` (another game's result), `recap-in-live-slot` (a finished-game text stored as `game_live`).

| id | label | sentence (verbatim) | word that fired | kind | source |
|---|---|---|---|---|---|
| L-001 | EFL League Two | "Fourth-place Tranmere holds a 1-1 draw against 22nd-place Swindon at The County Ground in the 89th minute." The retry: "Fourth-place Tranmere currently holds a 1-1 draw ... in the 89th minute" | `1-1 draw` (form: score-led result) | live-score | D1 `live_check_records`, `brief_id` `game_live_efl league two_401881207`, recorded 2026-12-19 16:46:36; outcome `refused`, first verdict `calls-a-live-game-final`, final `contradicts-itself` (the retry's "currently" is a hedge, "1-1 draw" is final evidence) |
| L-002 | EFL League Two | "A. Munda scored for Swindon in the 46th minute of this season" | none (a different defect: the window phrase "of this season" attached to a minute) | n/a | same row, the first draft only; the retry dropped it. Belongs to A3 (the figure window), recorded here so it is not lost |
| L-003 | CFB | "each finished 7-2 in conference play this season" | `finished` | record, in a pre-game brief | the served brief of 2026-12-19 about 17:12Z, quoted in the A2 follow-on bullet of the finality CC-CMD; the row was regenerated at 17:16Z and no longer holds it |
| L-004 | MLB | "Sean Burke's 3.15 ERA this season anchored the White Sox in a 6-4 victory over the Mets." | `victory over` | earlier-game (inferred from the 10:01Z write hour; game state not read) | stored `game_live_mlb_401816619`, date 2026-08-21 |
| L-005 | NBA | "Miami moved to 2-0 tonight after a 128-118 victory over New Orleans at the Kaseya Center." | `victory over` | recap-in-live-slot (inferred from the 02:05Z write hour; game state not read) | stored `game_live_nba_401898393`, date 2026-10-08, written 2026-10-09 02:05:38 |
| L-006 | CFB | "The Gators offense overwhelmed the Camels, who fell to 2-1 this season, by scoring 52 points tonight." | `fell to` | recap-in-live-slot (inferred as above) | stored `game_live_cfb_401856672`, date 2026-09-12, written 2026-09-13 02:25:44 |
| L-007 | MLS | "Both teams enter this fixture following a 0-0 draw between Salt Lake and Seattle this season." | `0-0 draw` | earlier-game (the sentence says so) | stored `game_live_mls_401933555`, date 2026-11-19 |
| L-008 | any (the relay comment names no sport) | "held Pitt scoreless", "played to a scoreless draw", "broke the scoreless tie" | `scoreless` | result | built in A2 as `_SCORELESS_AS_RESULT`, relay `src/journalism-quality.js` (comment above it) |
| L-009 | UEFA Europa League | "Ararat-Armenia holds a 2-2 draw with NEC at the Vazgen Sargsyan Republican Stadium in this 73rd minute of play." | `2-2 draw` | live-score | stored `game_live_uefa europa league_401915500`; reads `calls-a-live-game-final` today; relay table row `soccer-holds-a-draw` |
| L-010 | MLS | "San Jose leads this series 1-0 and currently holds a 2-2 draw at Shell Energy Stadium through 75 minutes of play tonight." | `2-2 draw` | live-score | stored `game_live_mls_401933724`, date 2026-11-28; reads `contradicts-itself` today ("currently" is a hedge, "2-2 draw" is final evidence); row `soccer-holds-a-draw` |
| L-011 | FA Cup | "Hornchurch holds Blackpool to a 1-1 draw through 118 minutes of this FA Cup match at Hornchurch Stadium." | `1-1 draw` | live-score | stored `game_live_fa cup_401931116`; `contradicts-itself` today (the same text says the clubs "remain deadlocked"); row `soccer-holds-a-draw` |
| L-012 | FIFA World Cup | "Cape Verde holds Argentina to a 1-1 draw at Hard Rock Stadium with 5 minutes remaining in this second half." | `1-1 draw` | live-score, in a row typed recap | stored `game_recap_FIFA World Cup_760500`; the text is live ("5 minutes remaining"), the type is not; row `soccer-holds-a-draw` |
| L-013 | CFB | "Miami finished this season with a 7-0 home record, while Texas Tech posted a 4-1 road record this season." | `finished` | record | D1 `live_check_records` id 82 (outcome `retried-accepted`) and the stored fixture `game_live_cfb_401874298`; row `football-finished-a-split-record` |
| L-014 | NHL | "Mason McTavish scored 2 goals this season to lead St. Louis past Boston 5-3 in the third period at TD Garden." | `past Boston 5-3` | live-score | stored `game_live_nhl_401892946` (fixture `scripts/fixtures/live-refusal-a1-rows.json` in the relay); row `hockey-past-a-team-with-the-clock` |
| L-015 | NHL | "Dmitry Orlov's first-period goal carries San Jose past unbeaten Vegas 1–0 through 20 minutes." | `past ... 1–0` | live-score, READ AND NOT A FALSE POSITIVE TODAY | stored `game_live_nhl_401879414`, date 2026-09-26; reads `agrees` already, because the lowercase "unbeaten" after "past" is not a team name. The row fires on it and the verdict does not move, so it is not evidence for the row |
| L-016 | NHL | "Dmitri Simashev scored 1 goal this period to lift Utah past Colorado 1-0 through one" | `past Colorado 1-0` | live-score | stored `game_live_nhl_401892929`; row `hockey-past-a-team-with-the-clock` |
| L-017 | Serie A | "Inter Milan's 5-1 rout at Lecce this season extends their Serie A dominance" | `rout` with a score | earlier-game | stored `game_live_serie a_401874996`, date 2026-12-18; NOT BUILT: the earlier-game marker is a generic pattern and its exposure cannot be counted by SQL |
| L-018 | MLS | "Both teams look to shift the series outcome after the previous match ended in a 0-0 draw this series." | `0-0 draw` | earlier-game (the sentence says so) | stored `game_live_mls_401933721`, date 2026-11-28; NOT BUILT, same reason as L-017 (L-007 is the same kind) |
| L-019 | CFB | "Army erased a 10-point fourth-quarter deficit to beat Navy 27-24 tonight, securing a 6-3 conference record this season while Navy finished 4-5 in conference play." | `finished` | record, in a finished game's recap | stored `game_recap_cfb_401862844`; the row hides `finished 4-5 in conference play` and `beat Navy 27-24` still reads final, so the recap keeps its reading. It is the control that the row costs a finished game nothing when a result cue is beside it |

Corrected 2026-12-19 and kept here so it is not repeated: the A2 follow-on bullet named the stored Golden State brief's "fell to 14-13 overall" as a season record that reads as a result. Its source (the finality CC-CMD's 2026-12-17 addendum, "The finished brief says ... Golden State 'fell to 14-13 overall and 4-11 on the road'") is a FINISHED brief, where the phrase is this game's result carrying a record. It is not an example of a false positive. No row read so far shows "fell to" as a record in a live or pre-game brief; "fell to" is the leading evidence in 13 of the 21 labels above (tied in 2 more) and whether it is ever a false positive is NOT shown.

### Rules the ledger already supports

1. **A sport with no table row keeps today's reading, and the output says "no row".** The 08-29 finding (an unclassified sport is not "no exemplars", it is all of them) is the failure to design out. Today every one of the 26 labels classifies; a new label that does not must not look classified.
2. **A level score is a "draw" only where a game can end level.** L-001 is the case: "1-1 draw" names the current score of a live soccer match. The 12-11 document's `finishWord` needs the same fact in the other direction (refuse margin 0 for NHL, NBA, CFB). That is one per-sport fact with two readers, so it is one table, not two.
3. **Match a phrase in its sentence, not a bare word** (the 08-24 `period` lesson). L-003 and L-007 are sentences where the same evidence word reports a record or an earlier game.
4. **The reading changes the stored score, so it gets its own `SCORING_ERAS` entry** (the A2 rule). A table that ships without one moves old rows silently.
5. **Records are additive.** The owner's 2026-12-18 direction on A3 ("whatever gets us the most information without deleting or overwriting anything") applies to every feed here: new dated records, no row of an earlier one touched.

## Premises tested while writing this (Rule 100)

| premise | one command | result |
|---|---|---|
| no document covers the sport-dependence of the finality reading | content search of five repositories, Drive, codex | true; four neighbours found, each a different problem (above) |
| the stock's per-sport share is that sport's false-positive rate | read one row per cell and look at its write hour | not shown, and the six rows read point away from it: their sentences and write hours fit recaps and earlier-game citations as much as live prose (L-004 to L-007) |
| a `game_live` row can be joined to its game's `finalized_at` by `briefs.game_id = regular_season_games.espn_event_id` | `SELECT ... JOIN ... LIMIT 4` on `field-archive` | holds for the four rows returned (timestamps share the `YYYY-MM-DD HH:MM:SS` UTC form with `updated_at`); **cost: 36,105,151 rows read and 28.5 s for four rows**, because the games table has no index on `espn_event_id` (its indexes are an automatic one (the primary key), `date`, `sport`, `teams` and `tags`); the next query on the database was refused with D1 error 7429 "overloaded". Do not run this join as an ad-hoc query |
| `game_id IN (SELECT game_id FROM regular_season_games)` counts the briefs that have a game | the same count, run | **a check that cannot fail**: it returned 4,672 of 4,672 because the games table has no `game_id` column (its key is `id`, the ESPN id is `espn_event_id`), so the inner `game_id` resolved to the outer `briefs.game_id`. Discarded. Rule 90: a count that has only ever returned the denominator has proven nothing |

## Tasks

1. **DONE 2026-12-19: this document, the ledger seed, the pointers.** Done artifact: this file; `node scripts/cc-cmd-status-check.mjs` passes (5 of 5 checks, run 2026-12-19); the finality CC-CMD's A2 follow-on bullet and the 12-11 document each point here (a one-line diff each).
2. **BUILT LOCALLY 2026-12-19, push held; done artifact NOT yet met: the per-sport finish table, relay.** Built on the owner's "A1, b please" (option (b) of the A1 detector decision), local build only, nothing pushed or deployed. `FINISH_TABLE` in the relay's `src/journalism-quality.js`, keyed by `detectSportClass`: soccer `soccer-holds-a-draw` (kind live-score; L-001, L-009 to L-012), football `football-finished-a-split-record` (kind record; L-003, L-013, L-019), hockey `hockey-past-a-team-with-the-clock` (kind live-score; L-014, L-016). `finishReading(text, sport)` returns `no row` for a class or label without an entry, and today's reading when no sport is passed. A row hides its phrase only from the text the FINAL reading is taken from; the hedge reading stays on the whole text. Its own `SCORING_ERAS` entry, era 10 (a Dim 11 instrument change; `SCALE` and the 294 total are unchanged). One mutation per row and per wiring point (Rule 90): `scripts/check-finish-table.mjs` 108 assertions, `scripts/mutate-finish-table.mjs` 49 of 49 caught. Relay record: `outbox/cc-session-2026-12-19-finish-table-a1b-relay.md`. **Stock read, 2026-12-19 22:43Z (the owner's "run step 1"):** every stored `game_live` and `game_recap` brief, 10,246 of 10,246 read whole, through the shipped `finishReading`: a table row fires on 8 rows (0.08%), all 8 already ledger sentences (hockey 3 `game_live`: L-014, L-016, L-015; soccer 3 `game_live`: L-009, L-010, L-011 and 1 `game_recap`: L-012; football 1 `game_recap`: L-019); no row outside the ledger changes reading; the live reading moves on 6. Artifact: relay `outbox/finish-table-stock-scan-2026-12-19.mjs` and its `.txt`, with a control of the 8 known rows broken on purpose twice. The football row has no stored `game_live` row (L-003 and L-013 are overwritten texts); its live evidence is `live_check_records` id 82. **Done artifact as written, NOT met and not reachable from the stock:** for each class, a hand-read sample of 20 final-calling texts written while the game was not final. The stock has 3, 4 and 1 candidates, all already read. It needs the owner's wording (every stock row plus new rows); seeing new rows after the deploy needs a column for a table hit on `live_check_records` or a retained draft, a D1 schema change that is the owner's call. **Not built:** the earlier-game marker (L-017, L-018). **Unblock:** the owner's yes to the relay push, then a green deploy, then the three reads in the relay session doc's "Not verified" section.
3. **BUILT LOCALLY 2026-12-19, push held; done artifact NOT yet met: the compounding feed.** Built on the owner's "Yes" to "build the production feed locally now, with the push held". What exists, in three working trees, none pushed:
   - **Relay, `GET /quality/live-checks`** (read-only, `src/live-refusal.js` `readLiveCheckRecords`, the route in `src/index.js`, route provenance `{ k: "store", s: "d1:ARCHIVE_DB" }`, CONTRACTS.md section of the same name). Filters `date`, `sport`, `outcome`, `limit` (default 50, cap 200), `offset`. It answers the counts per sport label under the same filter as the rows (a null label is its own entry, inside every total: unclassified is all of them, not none), with `rows`, `briefs` and the three outcomes beside every label, a `first_verdict` cross-tab, and `total`/`hasMore` for paging. A bad date or outcome is a 400; a failed read is a 503 with its cause, never an empty success (Rule 99). The table stays insert-only: the module still has one INSERT and no UPDATE or DELETE, asserted. Gate `scripts/check-live-checks-feed.mjs`: 74 assertions on a designed 12-row table written through the shipped recorder, recounted independently, plus the route block executed with stubs (9 runs). Mutation harness `scripts/mutate-live-checks-feed.mjs`: 55 of 55 mutations caught, with an unmutated control that passes and a comment-only control that passes.
   - **Laboratory, the daily per-label record** (`scripts/live-checks-record.mjs`, workflow `.github/workflows/live-checks-record.yml`, 07:51 UTC daily and on dispatch). It reads one UTC day (yesterday by default; `--partial` for a day not over, in a file whose name says so) and writes `outbox/live-checks-by-sport-<date>.json` with `{ flag: 'wx' }`: it cannot overwrite. Each label prints `rows`, `of`, hits (retried-accepted plus refused) and the two rates beside their denominator (null when the denominator is 0); every non-clean row is kept in full. Five cross-checks must pass before anything is written (per-label rows sum to the day's rows; outcomes sum to rows; every row was read; the relay's grouping equals a recount from the rows; the coverage did not move while paging): a day that contradicts itself is not written and the run fails naming the check. Self-test 67 of 67; mutation harness `scripts/mutate-live-checks-record.mjs` 65 of 65 caught with a passing positive control, one mutation exempted by name (a guard against a relay that answers `hasMore` with no rows would hang the harness; the self-test covers that case directly). It is a separate workflow and not a step of `drift-sentinel.yml`, so it does not touch the sentinel hold or `cc-cmd-followup.mjs`; the owner may fold it in after the 2026-12-20 read.
   - **Unblock order** (each push is its own yes): client `CONTRACTS.md` copy first (the identity check compares the two `main` copies), then the relay push and its deploy, then this repository. **Verify after the relay deploys:** `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?limit=1"` must answer `ok: true` with `coverage.rows` equal to `SELECT COUNT(*) FROM live_check_records` on `field-archive`. **Done artifact, unchanged:** two consecutive daily records whose per-label counts sum to the day's `live_check_records` count, and a mutation that drops a label going red (met by the harness above; the two records exist only after the scheduled run has run on two consecutive days).
4. **NOT BUILT, needs a plan for the cost: the timing split of the stock.** (Not needed for the 8 rows the finish table fires on: every `game_live` text among them carries its own live marker, read 2026-12-19. It remains what makes the 4,672-row stock table interpretable.) Split the 4,672 rows into written-before-final and written-after-final so the table above becomes interpretable. The join costs 36 million rows read per query (premises table), so it is run once, from a runner, on the ids of the final-calling rows in chunks, or after an index on `espn_event_id` exists (a D1 schema change in the relay: the owner's call, not made here). Done artifact: the table above with two added columns, written-before-final and written-after-final, and the denominator on the same line.

## Decisions for the owner

- **A1, ruled 2026-12-19: option (b)** ("A1, b please"), the per-sport finish table of task 2. Built locally, push held. Option (a), reading the NBA evening first, does not bear on it (basketball has no row), and option (c), keep recording and stop refusing, stays one line (`refuseLive`) if the table is ever shown to hide a real final call. Production before the table: 1 refusal in the first 44 checks, and that one reads as a false positive (L-001).
- **Order of tasks 2 to 4.** Recommended: 3 first (it needs no change to the detector and compounds every cycle), then 4, then 2 on the evidence both give. The earlier recommendation to build the table first rested on the stock table, which the premises above show cannot carry it.

## What this does not establish

- That the table lowers the false-positive share in production: it is built locally and not deployed, and the stock cannot say what the share is per sport. What is shown is the function's reading of every false-positive sentence found so far (10, plus one that the row fires on without changing its verdict) and of the controls.
- How many stored rows move under the shipped patterns. The approximate stock counts in the relay record come from SQL on the first occurrence of each phrase, not from the shipped regexes.
- That "fell to" is ever a false positive.
- Anything about tennis, golf or the five labels under 40 rows.
- The content of the six May 2026 Drive documents beyond their excerpts.
