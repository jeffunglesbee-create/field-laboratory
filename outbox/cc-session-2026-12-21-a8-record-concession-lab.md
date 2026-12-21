# Session doc: A8 part (ii), the record-concession census (2026-12-21)

**Order, verbatim.** "Yes, start A8" (owner, 2026-12-21), after the question "What's the next a-series item?" was answered with A8 and a table of A7, A4, A10 and A1 option 2. The item is the A8 line of `docs/CC-CMD-2026-08-23-finality-dimension.md`: (i) the NBA context gets the split each team lacks and the prompt is told to state a record plainly; (ii) "a narrow detector for the owner's case: a loss verb in the clause and `despite <possessive> W-L <home|road|overall> record` with W not above L ... Done: the count of stored briefs the detector would hit, from a runner (SQLite here has no regex), with the rows searched beside it; the four NBA briefs of G3 that put a record directly after 'despite' classified by hand in the artifact so the detector is judged against them; a mutation per branch." The owner's words behind it (2026-12-17): "small discrepancy on the phrasing of the home record in the last sentence which is A, under .500 and B, not as good as the road record".

**Placement.** Part (ii) is a measurement and lives here (LAB-FIRST-A, as A3 stage 1). Part (i) changes the relay's prompt and game line and lives in field-relay-nba (`outbox/cc-session-2026-12-21-a8-record-sentence-relay.md` there). Nothing here refuses, retries or rewrites anything; the file it writes is a new dated record and will not overwrite one.

HEAD progression: laboratory `30903018` (on `main`) to this commit. A push needs the owner's yes, one per push; this doc is written before one.

## Part 1: what landed

| file | what |
|---|---|
| `scripts/record-concession-census.mjs` (new) | the detector and the read. `--self-test`: 107 checks, one a deliberately wrong expectation that must be refused. Without the flag it reads `/context/date/<day>` for every day from 2025-09-16 and writes `outbox/record-concession-census-<UTC stamp>.json`, never over an existing file. |
| `scripts/mutate-record-concession-census.mjs` (new) | 100 mutations, each on a copy under the real path of `os.tmpdir()`, each anchor asserted unique and applied. **100 of 100 caught.** `scripts/mutate-copy-check.mjs --only record-concession-census` passes its 7 clauses. |
| `outbox/record-concession-census-20261221T0249Z.json` (new, 56 KB) | the record of the one real run: coverage line, tally, the four hand classifications, and every sentence the detector read (88) with its class. |
| `.github/workflows/verify.yml` | one step after the figure-window census: "The record-concession census can be made to fail" runs the self-test and the mutations. |

## Part 2: the detector

For each sentence of a stored brief that has `despite`, then within the sentence a W-L figure and a record word (`record`, `mark`, `at home`, `on the road`):

- **shape** `despite` + a possessive (their, its, his, her, "the team's", "LA's", "the Pistons'", a curly apostrophe too; up to three words before the apostrophe) + up to two words + `W-L` or `W-L-X` + `home|road|away|overall|season|total`, or none (a bare "record" is the overall record, and the row says it was bare) + `record|mark`. A sentence that has the figure and a record word but not this shape is **OTHER-SHAPE**, counted by name.
- **clause** the stretch around `despite` bounded by `;` `:` a dash `(` and the words while, but, whereas, though, although, as, and, when. A comma does not bound it ("fell to 15-12, despite their 6-7 home record" is one clause). A sentence that opens with "Despite" takes the verb that follows its record in the same clause.
- **loss verb** one of fell, falls, lost, loses, losing, slipped, slid, suffered, stumbled, tumbled, sank, beaten, came up short, "dropped to|a|its|their|the", "drops to|a|its|their|the" (scoring slang, "dropped 30 points", is not a loss).
- **record** W not above L, the first two numbers; a tie counts, as the item words it, and the row says `tie: true`.

Classes: **HIT** (all four), **SHORTFALL** (shape and record hold, no loss verb, but a shortfall verb: failed to, failing to, trail, trails, trailed, trailing), **NO-LOSS-VERB**, **W-ABOVE-L** (a record above .500 after "despite": valid after a loss, incoherent after a win; the row's `lossVerb` says which), **OTHER-SHAPE**. SHORTFALL was added after the first run, from two stored sentences (below); it is its own class so the count of the item's detector (HIT) stays the item's.

## Part 3: the four G3 briefs, judged by hand (the detector is judged against these)

Source of the sentences: stored `briefs.brief_text` (D1 `field-archive`, read 2026-12-21). Source of the records: ESPN (`site.api.espn.com`): each game's summary header and each team's schedule, counted from completed regular-season games, read 2026-12-21; the NBA Cup quarterfinal is counted the way ESPN's own header counts it (Detroit's 15-11 and 6-7 equal the header). The stored prompts for these games do not exist (`prompt_records` starts 2026-12-19), so what the model was shown is not recoverable; the table says what ESPN holds.

| game | sentence | ESPN | verdict | detector must give |
|---|---|---|---|---|
| 401910119 Phoenix at Detroit, 2026-12-16, 108-120 | "...the Pistons fell to 15-12 overall despite their 6-7 home record." | Detroit before 15-10 (home 6-6, road 9-4); after 15-11, home 6-7, road 9-4 | **DEFECT**: home .462 is under .500 and worse than road .692, and the sentence says 15-12 where ESPN says 15-11 | HIT |
| 401910129 Lakers at Minnesota, 2026-12-16 | "...a coin flip despite LA's 19-6 season record versus Minnesota's 20-7." | LAL 19-6, MIN 20-7 before the game | VALID: both records exact, both halves in the sentence, no loss | W-ABOVE-L |
| 401910076 Memphis at Detroit, 2026-12-02, 89-97 | "...Ty Jerome led the Grizzlies with 17 points tonight despite the team's 10-3 road record this season." | MEM road 10-2 before, 10-3 after | INCOHERENT: right figure, but a good road record is nothing to lead a scoring column "despite"; a different defect from the owner's, not claimed by the detector | W-ABOVE-L |
| 401910082 Brooklyn at Oklahoma City, 2026-12-02, 119-111 | "Brooklyn holds a narrow edge despite their 4-8 road record this season." | BKN road 4-8 before, 5-8 after; BKN was the road team | VALID: the split that applies, exact at the tip, a coherent concession | NO-LOSS-VERB |

`--self-test` requires the detector to give each of these its class on the verbatim stored sentence, and a mutation that changes any of them is caught.

**A correction this reading makes to G3.** G3 computed Detroit's road record as 9-5 from the brief's own "15-12 overall" and "6-7 home". ESPN's post-game record is 15-11, so the road record is 9-4. The substance of G3 stands (6-7 is under .500 and worse than the road split), and the brief's "15-12" is itself a record claim ESPN does not hold. This is recorded in the CC-CMD's A8 entry.

## Part 4: the census, what it read and what it found

The record is the run of 2026-12-21T02:49Z, from this sandbox against the relay's `/context/date/<day>`; an earlier run at 02:47Z (written to scratch, before the SHORTFALL class existed) read the same 498 days and 19,145 briefs and gave the same HIT (the route also serves every narrative and standings row dated on or before the day, so only a brief whose `date` is the day is counted; 73 of 73 for 2026-12-16 against D1).

- **Coverage (Rule 91).** 498 days read (2025-09-16..2027-01-26), 498 answered 200. **19,145 distinct stored briefs searched; D1 holds 19,145** (read 02:49Z, 0 outside the range), so 19,145 of 19,145. 0 brief ids seen twice. **1,482 hold "despite"; D1 `LIKE '%despite%'` says 1,482.** 88 sentences have "despite", a W-L figure and a record word.
- **HIT: 2 stored briefs, one sentence, one game**: the `game_live` and the `game_recap` of 401910119 (the owner's Pistons sentence). Hits by split: home 2. Ties 0. Bare 0. Every other sport 0.
- **SHORTFALL: 3 stored briefs, 2 sentences**: "The Kansas City Royals failed to overcome the 1-run deficit despite their 67-89 record." (MLB night_owl, 2026-09-21) and "Despite Rotherham's 3-7-8 record this season, the home side failed to generate meaningful chances ..." (EFL League Two, game_live and game_recap of 401881220, 2026-12-12). The same inversion (a poor performance "despite" a poor record) with a verb the item's list does not hold.
- **NO-LOSS-VERB 13 rows (9 distinct), W-ABOVE-L 18 (12), OTHER-SHAPE 52 (40).** The distinct sentences were read by hand. NO-LOSS-VERB and W-ABOVE-L: none repeats the owner's inversion ("holds a narrow edge despite their 4-8 road record" and "trail by three despite their 5-2-1 record" are coherent); the Memphis sentence above is a different incoherence. **OTHER-SHAPE, all 40 read: none is the owner's case.** Most are a lead or a win "despite" a poor record, or a poor performance "despite" a good one, or a "despite" that is not about the record at all. One is a different inversion the detector does not claim: "Atlanta secured a 2-1 road victory ... overcoming the home side despite Minnesota entering with a 6-7-7 record" (a win "despite" the opponent's poor record).
- **The count the item asks for:** the detector hits **2 stored briefs of 19,145 (1 sentence, 1 game)**. The rate over the 1,482 briefs with "despite" is 2 of 1,482. A reader should weigh the other numbers: the shape reads 36 of the 88 sentences with a record after "despite", so 52 are outside it, and the hand read of those 52 found none of the owner's case.

## Part 5: premises, each with the one command that tried to refute it (Rule 100)

| premise | the command that could refute it | result |
|---|---|---|
| the day route serves each stored brief once | a count of briefs dated the day against D1 for 2026-12-16 (73 and 73); then the whole run's 0 repeated ids | held; the other 183 rows of that answer are narrative and standings rows dated earlier, which the census ignores |
| the census saw every stored brief | D1 `count(*)` and `LIKE '%despite%'` at the minute of the run | 19,145 and 1,482, both equal |
| the one stored G3 sentence is the owner's defect | ESPN's own records for the game | held (6-7 home, 9-4 road); G3's 9-5 did not hold |
| the loss-verb list holds the owner's case and little else | the first run, every sentence of the three non-hit classes read by hand | two sentences outside it (SHORTFALL); no HIT that is not the case |
| the harness catches what it claims to | 100 mutations | first run 65 of 88: the verb loop in the self-test iterated the list it tested, so a verb removed from the list lost its own test (now written out); a duplicate-id guard that could not be reached (now counted and reported); a case flag and a kind flag with no test; anchors that matched more than once or not at all |

## Part 6: what was verified and what was not

| claim | status | how |
|---|---|---|
| the detector reads the four G3 sentences as the hand classification says | VERIFIED | `--self-test`, 107 of 107 |
| each branch of the detector and each verb is needed | VERIFIED | 100 of 100 mutations caught; `mutate-copy-check` 9 of 9 |
| the count over every stored brief | VERIFIED for the briefs stored at 2026-12-21T02:49Z | 19,145 of 19,145, `outbox/record-concession-census-20261221T0249Z.json` |
| the figures the model was shown for the G3 game | NOT KNOWN | `prompt_records` starts 2026-12-19; ESPN's present records are the only source |
| the detector's reach on briefs written after the relay's part (i) deploys | NOT YET MEASURED | unblock: the relay's part (i) deployed, then `node scripts/record-concession-census.mjs --from=<deploy day>` writes a new dated file; compare HIT and SHORTFALL per day before and after |
| whether a hit should refuse, retry or only be recorded | NOT DECIDED | the owner's call after the count; 2 hits in 19,145 briefs is the number to decide on |

## Part 7: not covered (Rule 91, printed by the census too)

A concession written without "despite" ("even with", "although their home record is 6-7"); a record not directly after "despite <possessive>"; a loss named by a word outside the two lists; whether the figure is the right split or the right number (A9 compares a record claim with the prompt's context; this reads only the sentence); a win described "despite" the opponent's poor record (one stored sentence, above).
