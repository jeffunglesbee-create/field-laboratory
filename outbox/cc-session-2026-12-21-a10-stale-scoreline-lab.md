# Session doc: A10, the stale-scoreline census (2026-12-21)

**Order, verbatim.** "On phone right now, leave this for later and start a10" (owner, 2026-12-21), after the question "Which a-series item is next?" The item is the A10 line of `docs/CC-CMD-2026-08-23-finality-dimension.md` (split from A5 by the owner's ruling of 2026-12-18): "take the score pair a live brief claims and compare it with the card's live score; if it differs, drop that sentence or mark it." Its Done: (i) the count of served `game_live` briefs whose score differs from their card, with its denominator; (ii) a table of brief and card pairs, including a historical-window sentence that must be left alone, all pass; (iii) a mutation that removes the comparison goes red.

**Placement.** LAB-FIRST-A: a measurement lives here. Nothing in this commit refuses, retries, rewrites or hides anything, and no stored brief, score or era moves (the owner's A3 direction, "whatever gets us the most information without deleting or overwriting anything", applied to the same kind of ask). Each real run writes a new dated file and will not overwrite one. **What is built is the measurement that sizes the ask (Done i to iii). The card-side drop or flag is not built**; Part 6 says what the count says about it and what it needs from the owner.

HEAD progression: laboratory `815d5b33` (on `main`) to `42276b7e` (the local commit `0105c5fa`, rebased onto `a394b94a` after the origin moved by three records). **Pushed to `main` on 2026-12-21 on the owner's yes** ("Yes" to the push question, then "Yes to all, for all" to the record of it); this doc was written before the push and is corrected in a docs-only commit after it.

## Part 1: what landed

| file | what |
|---|---|
| `scripts/stale-scoreline-census.mjs` (new) | the window classes, the comparison, the join, the brief the card shows, the card's score, the tally and the read. `--self-test`: 234 checks. Without the flag it reads `/context/date/<day>?include=cbb` for each day (pool of 3) and `/v2/games?sport=<key>&date=<day>` only for a sport and day that has a served `game_live` brief on a game not finalised in the archive, and writes `outbox/stale-scoreline-census-<UTC stamp>.json` with the `wx` flag (it refuses to overwrite). Imports the F# build's `build/Scoreline.js` (`Scoreline.scorelinesIn`, the one definition of a scoreline claim, as `scripts/scoreline-check.mjs` does), so it needs `npm run build`. |
| `scripts/mutate-stale-scoreline-census.mjs` (new) | 204 mutations, each on a copy under a temp directory (`build/` symlinked, `scripts/checks.mjs` copied), a positive control first, every anchor asserted unique and applied, CAUGHT meaning exit 1 plus a `FAIL ` line on stderr. **204 of 204 caught** (about 15 seconds). The two that remove the comparison (Done iii) are `the card is not compared` and `the comparison is made against no card`. |
| `outbox/stale-scoreline-census-20261221T1330Z.json` (new, 599 KB) | the record of the one real run, 2026-12-21T13:30Z, from this sandbox: coverage line, counts, per-day counts, the tally, one row per brief (786) and one per claim. |
| `.github/workflows/verify.yml` | one step in the `verify` job, after the build and the warnings check: "The stale-scoreline census can be made to fail" runs the self-test and the mutations. It is in `verify` and not `claim-sweep` because it imports `build/Scoreline.js`, which only a job that built has. |

## Part 2: the design, and where it is my own

- **Claim.** `scorelinesIn` is run on each sentence, so a claim carries the sentence that bounds it. The record also counts claims on the whole text (560) beside those by sentence (554): six cues sat across a sentence split, so the by-sentence count is a floor.
- **Window (F5, my design; A3 does not bind a window to a score pair, as the A10 line says it would need to).** The nearest marker to the pair in the sentence decides; a tie goes to the first scanned (PERIOD, then EARLIER, then NOW). PERIOD (left alone): entering or heading into the Nth, through or after N periods, at or by halftime, end of a period or of regulation, a list of period scores. EARLIER (left alone): earlier this season, last meeting, last time, last season, previously. NOW: a clock, a minute mark, minutes in, midway, stoppage, the two-minute warning, in the final seconds, "during this" period or inning; else a present-tense lead verb. RESULT ("a 5-4 victory", "past Chicago 5-2") is compared like NOW. UNBOUND is compared and recorded and not counted. RECORD ("leads the 15-13 Knicks") is not a score.
- **Card.** The archive row's final once `finalized_at` is set; before that the relay feed the card polls (`state` live or final with both scores). A `pre` game, a game the feed does not carry and a sport with no feed key have no card score and are counted by name.
- **Which brief the card shows** is `Desk.briefsByGame`'s rule (`src/Desk.fs`; `field-tonight`'s copy is the same authority): on a finished game the `game_recap` if one exists, otherwise the first joined brief in payload order. A `game_live` brief behind a recap is not shown, so the headline splits the differing briefs into shown and behind a recap.
- **Verdict per claim.** NOT-A-SCORE (RECORD), LEAVE (PERIOD, EARLIER), CURRENT (NOW or RESULT, the card shows the pair), DIFFERS (NOW or RESULT, it does not), UNBOUND-MATCH and UNBOUND-DIFFERS (not counted), NO-CARD. DIFFERS does not say why (Part 5).

## Part 3: the table of brief and card pairs (Done ii)

Every sentence below is verbatim from a served brief of 2026-12-18 to 2026-12-21; the self-test requires each class and marker shown. Fixtures with a card are real archive finals or the real live capture `outbox/live-capture-nba-2026-11-11-0200Z.json`; where a brief text had to be made to meet a live capture it is labelled SYNTHETIC in the self-test.

| sentence | window | card | verdict |
|---|---|---|---|
| "Brooklyn leads Washington 104-100 with 13.7 seconds remaining at Barclays Center." (game 401910149) | NOW (time-remaining) | final 105-102 | DIFFERS; a `game_recap` exists, so the card shows the recap |
| "Warriors lead 73-72 with 3:01 remaining in the third quarter at Fiserv Forum." (401910157) | NOW (clock-remaining) | final 101-116 | DIFFERS, **shown** (no recap) |
| "Montreal leads Buffalo 2-1 entering the third period at KeyBank Center on Disney+." (401892954) | PERIOD (entering) | final 4-3 | **LEAVE** (the historical-window sentence the item names) |
| "Colorado holds a 3-2 lead over Seattle at Ball Arena after two periods." | PERIOD (through-n) | any | LEAVE |
| "Sacramento holds a 31-24 edge in the first, 28-33 in the second, and 25-22 in the third." | PERIOD (period-list) | any | LEAVE |
| "Erik Karlsson recorded 2 goals and 3 points tonight to lead Pittsburgh to a 5-4 victory over Seattle at PPG Paints Arena." | RESULT | a card that shows 5-4 | CURRENT |
| "Karl-Anthony Towns leads the 15-13 Knicks with 21.3 PPG this season, while Donovan Mitchell averages 25.4 PPG for the 12-17 Cavaliers." | RECORD | any | NOT-A-SCORE |
| "Alex Laferriere recorded 3 goals tonight at Nationwide Arena, fueling a 4-4 tie between the Kings and Blue Jackets in the third period." | UNBOUND | any | UNBOUND, compared, not counted |
| the Packers brief of 401873133 | NOW | final 28-7 and the brief says 28-7 | CURRENT |
| a SYNTHETIC brief on the live capture 401909966 (91-77, Q4 8:57) | NOW | live 91-77 | CURRENT; a score two points off reads DIFFERS |

The 21-row window table the marker lists were built against (every NOW, PERIOD and RESULT marker with one real sentence) is in the self-test; every alternative of each marker list also has its own synthetic row, which is why 204 of 204 mutations are caught.

## Part 4: the census, what it read and what it found

- **Coverage (Rule 91).** 21 days read, 2026-12-01..2026-12-21 (the day the stored brief is dated; the route also serves earlier days' narrative briefs, so only briefs dated the day are read), 21 answered 200 and 0 did not. **3,048 distinct stored briefs dated those days, 786 `game_live` (786 with text), 737 joined to a game and 49 not.** All 49 not joined are CFB briefs of 2026-12-13 (bare ESPN ids such as 401874296): that day's `games` payload holds 0 CFB rows (read again at 13:40Z from the saved answer: golf 2, NBA 8, NHL 5, EPL 5, La Liga 4, Serie A 4, Bundesliga 3, Ligue 1 3, EFL Championship 1, NFL 13, CBB 36, MLS 1); why the day carries briefs for games it has no row for is not probed. Feeds read 6 of 6 needed (all for 2026-12-21, whose games had not started). Claims: 554 by sentence, 560 by whole text (six claims were lost to the sentence split).
- **No card score: 23 of 737 joined.** 18 are `feed-pre` (2026-12-21, not started), 5 are `feed-has-no-game` (MLS rows of 2026-12-02 the archive never finalised and the feed no longer carries). **714 briefs have a card score, and every one of the 714 is an archive final.** No comparison in this record is against an in-play card.
- **Headline: 226 of 469 comparable `game_live` briefs carry a scoreline the card does not show** (469 = briefs with at least one NOW or RESULT claim and a card score; of the 786, 207 make no claim, 55 only a claim to leave alone, 4 only an unbound one, 1 only a non-score, 1 has no card score, 49 are not joined). **72 of those 226 sit on a card that shows them** (a final game with no recap), **154 sit behind a recap**, which the card shows instead. Of the 469, 85 are shown on the card, so **72 of 85 shown briefs say a score the card does not**.
- **Claims:** CURRENT 248, DIFFERS 234, LEAVE 66, UNBOUND-DIFFERS 4, NO-CARD 1, NOT-A-SCORE 1. Window class of the 554: NOW 445 (minute-mark 207, clock-remaining 94, present-tense 86, minutes-in 28, midway 12, time-remaining 9, stoppage 3, during-this 4, final-seconds 1, two-minute-warning 1), PERIOD 66 (through-n 35, at-half 13, entering 9, period-list 6, end-of 3), RESULT 38, UNBOUND 4, RECORD 1.
- **By sport, differing of comparable:** NBA 60 of 71, NHL 44 of 74, NFL 18 of 28, EFL Championship 12 of 37, EPL 11 of 26, Serie A 10 of 22, La Liga 9 of 23, EFL League Two 8 of 27, EFL League One 7 of 28, Bundesliga 7 of 21, Europa Conference League 7 of 22, and the rest in the record's `tally.bySport`. Sports with no live feed key (FA Cup, EFL Cup, EFL Trophy, UEFA) have a card score only once finalised; all their rows in this window are finals, so none read `feed-not-read`.
- **Per day:** the slice 2026-12-18..21 has 46 differing of 105 comparable, 11 shown. Per day (live, comparable, differing, shown): 12-19 64, 53, 19, 4; 12-20 49, 39, 17, 3; 12-18 26, 13, 10, 8; 12-21 18, 0, 0, 0. The full 21 rows are in the record.
- **Hand review.** Every one of the 46 differing briefs of 12-18..12-21 was read from its sentence: each is a score claim at a clock moment, none a record or a period total.

## Part 5: premises, each with the one command that tried to refute it (Rule 100)

| premise | the command that could refute it | result |
|---|---|---|
| the card's score is the archive final once `finalized_at` is set, else the live feed | read of the lab's card code and one `GET /v2/games?sport=nba&date=2026-12-20` for its raw shape | held; the raw shape is `{state, home:{name,score}, away:{...}, espnEventId, periodLabel, clock}`; NHL feed games carry no `espnEventId`, so they join by club names; a call without `sport` answers 400 |
| `/context/date/<day>` carries the live score | the same route for a day with an unfinished game | refuted: unfinished games have null scores there, so the feed is read for those |
| a served `game_live` brief can sit on a final game with a mid-game score | the archive row and the brief of Nets/Wizards 401910149 | held: card 105-102, brief "104-100 with 13.7 seconds remaining", a recap beside it |
| `game_live` is written only for games in play | the 18 rows of 12-21 | refuted: it is also written for games not yet started (pre-game text, no score claim), so a `game_live` brief with no claim is expected; 207 of 786 make none |
| `field-tonight` shows the same brief | read of `Desk.briefsByGame` in both repos | held: the same authority, used by `EditionView.fs` |
| the extractor reads every score claim | self-test rows on past-tense and record wordings | refuted in part, and recorded: "led 52-48" and "trailed 3-1" are not read (the cue list has "leads", "leading", "trails", "trailing"), and a pair within the window of "record" is dropped. The claim count is a floor. |
| the 46 DIFFERS of 12-18..21 are real claims | a hand read of each sentence | held, 46 of 46 |

**Scratch read, not committed, stated so it can be redone (not a finding of the record).** To ask whether a differing score was wrong when written or true then and stale now, I took the 36 DIFFERS claim rows of 2026-12-19 and 2026-12-20, found each brief's row in `GET /quality/figure-window` (read 2026-12-21T12:44Z, 2,727 rows) by `brief_id` and exact text, took its `job_id`, read the prompt record (`GET /quality/prompt-records?date&game_id&brief_type=game_live&full=1&limit=50`) and compared the claimed pair with the `Game data:` score. **22 of 36 equal the prompt's own score** (true when written, stale now), **0 of 36 differ from it**, **14 have no prompt record found by `job_id`** (soccer and NHL rows; why is not probed). Prompt records start 2026-12-19, so 12-18 and earlier cannot be split. The script was not committed because it would need its own self-test and mutations (Rule 90); if the split is wanted as a record it is a build of its own.

## Part 6: what this says about the card-side ask, and what is not covered

- **The measurement answers the item's sizing question.** Where a game_live brief reaches the card (a final game with no recap), 72 of 85 comparable briefs say a score the card does not show. Behind a recap the count is 154 and does not reach a viewer. The card-side drop or flag therefore has a reader to protect. A5's "as of" label (`src/BriefAge.fs`) already marks a brief older than the next cron tick; it does not look at the score.
- **Not measured: an in-play card.** All 714 comparisons are against a final. The F8 case read a card mid-game or at the end; the live-feed path is exercised by the self-test on a real live capture and by 6 feeds read for a day that had not started, and has no committed run against a game in play. A run during a slate would add that, and the script already handles it. (Read 2026-12-22: the two in-play runs below measured it.)
- **RULED 2026-12-21 (owner: "Hold, run the census during the next slate"): the card-side change is held; the in-play census runs on 2026-12-22 at 01:37Z and 02:29Z and its record is added to the CC-CMD when read. The decision below is kept as it was put.**
- **Owner decision (the question the ruling answers):** whether the card-side change is a flag (leave the sentence, mark it, as A5 marks age), a drop of that one sentence, or hiding the brief when the card is final and the brief is a mid-game `game_live`. Dropping a sentence changes what a reader sees, not what is stored; the A3 direction was measure and flag only. The build is a lab F# change (`src/Scoreline.fs` already holds the extractor), then a port to `field-tonight`, with its own render check and mutations.
- **NOT_COVERED (printed by the script and in the record):** a pair the extractor does not read (no cue word, a three-part record, a parenthesised pair); past-tense "led" and "trailed" claims; a score within 55 characters after "record"; a score written without a pair ("up by eight"); a pair whose teams are swapped (read as a match); why a pair differs; a window marker the lists lack (the row names the marker it matched); a sentence cut wrongly by the splitter; any brief that is not `game_live` (A9's and A3's); a card that is not on the page (the census reads the two sources the card reads, not the rendered page).

**In-play census read (2026-12-22, owner: "Hold, run the census during the next slate").** Two read-only runs over the brief day 2026-12-21, one at the early phase of the 15-minute journalism cycle and one at the late phase. Both found in-play cards, so both are evidence.

| | run 1 | run 2 |
|---|---|---|
| record | `outbox/stale-scoreline-census-20261222T0137Z.json` | `outbox/stale-scoreline-census-20261222T0229Z.json` |
| run time | 01:37:34Z | 02:29:39Z |
| brief days read | 1 of 1 answered 200 | 1 of 1 answered 200 |
| stored briefs, `game_live`, joined | 78, 18 (18 with text), 18 (0 not) | 78, 18 (18 with text), 18 (0 not) |
| feeds read | 3 of 3 needed | 3 of 3 needed |
| `tally.cardStateSeen` | `feed:live` 11, `archive:final` 3 | `feed:live` 11, `feed:final` 1, `archive:final` 3 |
| `feed-pre` (pre-game card, no score) | 4 | 3 |
| comparable briefs differing | 11 of 14 (10 on a live card, 1 behind a recap) | 7 of 11 (6 on a card that shows it, 1 behind a recap) |
| claim rows, all / on a live card | 14 / 11 (all NOW) | 16 / 12 (7 NOW, 5 PERIOD left alone) |
| live-card rows by brief age 0-5 / 5-10 / 10-15 / over 15 min | 0 / 10 / 0 / 1 | 0 / 0 / 11 / 1 |
| differing NOW rows on a live card | 10 of 11 (9 of 10 at 5-10 min, 1 of 1 over 15) | 5 of 7 (all at 10-15 min) |
| differing NOW rows after the hand read | 9 of 10 | 4 of 6 |

- **Which writer produced the briefs.** Relay deploy run 50929108103 ended `success` at 2026-12-22T00:28:56Z (221 of 221 steps; 3 of 3 prompts recorded after it carry "Rules: about 75 words." and the structure line). Every live-card row was updated after that (01:16Z to 01:31Z in run 1, 02:01Z to 02:16Z in run 2), so the deployed code wrote them. The 12-21 daytime census above read briefs of the code before it; do not set the two side by side as one writer. The final-card rows (246 to 328 minutes old in run 1 and in three of run 2's four) predate the deploy and are not in the in-play reading.
- **Hand read (Rule 100: one command that tried to refute "each differing sentence is a score at a clock moment").** All 23 live-card sentences were printed and read. Two are period-window claims the script classes NOW: run 1 "Memphis holds a 26-24 lead over New Orleans after the first quarter" (card 26-30) and run 2 "Phoenix established its lead by outscoring Minnesota 34-26 in the first quarter" (card 66-71). Neither is a claim about the score at a clock moment; both count as DIFFERS in the printed headline. They are the "a window marker the lists lack" case in NOT_COVERED below, now with two instances, and the script is not changed in this part. The other 21 are as classed: nine NOW differing in run 1 and four in run 2, three NOW matching, and five halftime, through-N or period-list claims left alone in run 2.
- **What it says.** A brief 6 to 14 minutes old states a score a game in play has moved past in most of its claims, in both phases. The late phase is not higher than the early one: the denominators are 6 to 11, the two runs read different cycles and different games in play, and no rate is claimed. A score moves within a minute in these sports, so a text older than a few minutes is expected to differ; A5's "as of" label (`src/BriefAge.fs`) is the existing answer, and whether it shows on these in-play briefs is not read (the 13:30Z check was on final cards).
- **Not covered (Rule 91).** One slate day, two runs, 14 and 11 comparable briefs. Brief age is the gap to `updatedAt`, not to the model call. The card is the feed the census reads, not the rendered page. The split of "wrong when written" from "stale now" is not read for these 23 sentences (the prompt's `Game data:` line was not compared; the earlier scratch read of 12-19 and 12-20 found 22 of 36 equal to it). Past-tense "led" and "trailed" claims are not read. No in-play soccer game was on a card.
- **Decision unchanged.** The card-side change (flag the sentence, drop it, hide the brief, or hold) is still the owner's and still held; it still depends on R1. Nothing was built, pushed or dispatched in this part.

## Part 7: gates run, and not run

Run in this sandbox, before the commit: `node scripts/stale-scoreline-census.mjs --self-test` (234 of 234), `node scripts/mutate-stale-scoreline-census.mjs` (204 of 204 caught), the census itself against the live relay (the record above), `verify.yml` parsed as YAML with the new step found in the `verify` job. After the commit: the pre-commit hook passed ("pre-commit: ok": `check:clean-source`, `check:workflows`, `check:staged-outbox`, `check:staged-verifier`, `check:boundary`, `check:import-purity`, `check:mutation-anchors`, `check:citations`, `check:short-circuit`, `check:setup-script`, `check:browser-gate`, `check:push-lands`, `check:exit-drains`, `check:no-launch-pin`, and the owner-ordered provider guard with 0 hits over 2,962 tracked files), and, run by hand, `check-script-orphans` (3 of 3), `cc-cmd-status-check` (5 of 5), `mutate-copy-check --only stale-scoreline-census` (9 of 9, the new script and its harness both checked), `gate-inventory` (7 of 7) and `outbox-row-check --self-test` (9 of 9). The commit message and the staged diff were scanned for the skip directive and the provider token (no match).

**Read on the runner after the push (corrected 2026-12-21):** `verify` run 50836481402 on `42276b7e` concluded `success`, and its step "The stale-scoreline census can be made to fail" concluded `success` (read from the run's jobs, job `verify`); the `guards` run beside it (50836481357) concluded `success`. This was the first run of the new step on a runner; the job builds `build/Scoreline.js` first.

Not run: the full `verify-full` mutation sweep and its confidence gate, and `check:history`. No confidence figure is claimed for the whole repository; the gates named above are the ones that ran.

## Part 8: the owner's rulings on the eight open asks, recorded (2026-12-21)

The owner answered a table of eight open asks (R1 to R8, each with its options and a pick) with "All picks approved". The rulings are written as one paragraph in `docs/CC-CMD-2026-08-23-finality-dimension.md`, directly after the A10 status paragraph (BUILD-ON-A: added to the covering CC-CMD, no new one filed). Nothing in this part is built yet; what follows is where each ruling went on the same day.

- **R8 (the CONTRACTS entry for the BSD metadata route): written, local, push held.** field-relay-nba `c2ea4efc4` and jubilant-bassoon `b82c5af0`, byte-identical copies. The route was read first for 16 of the 16 events BSD listed for 2026-12-21. Findings that changed the text: `jerseys` is `null` on 2 of 16, `real` is `false` on 5 of 56 kits, a numeric id BSD has no match for answers 200 (not 404), and field-tonight is a third reader (the first draft said two). Record: `outbox/cc-session-2026-12-21-bsd-metadata-contracts-relay.md` in the relay.
- **R1, R2, R3 (builds), R6 (the `briefs.date` repair), R4, R5, R7:** recorded in the paragraph and not yet started, except R1's probe, which is next. R6 is a D1 write and keeps its own gate: the lab verifier `brief-row-date` reads LANDED, the rows are read again, the count and the exact statement are put to the owner, and the write is made only if the count and shape match.
- **R1 (the recap for a final NBA game with none): built locally in field-relay-nba, push held** (Part 9).
- **The A10 card-side change stays held** (the owner's "Hold, run the census during the next slate"); it depends on R1.

Pushes, workflow dispatches and D1 writes each need the owner's own yes. None was made in this part.

## Part 9: R1 built in the relay, and the denominator corrected (2026-12-21)

Ruling R1 asked for the yesterday catch-up to enqueue the recap it omits. It is built in field-relay-nba (local commit, push held): `src/yesterday-recap.js`, one call in the live-hours catch-up, a check, a 31-mutant harness and two workflow steps. The relay's own record, `outbox/cc-session-2026-12-21-yesterday-recap-relay.md`, holds the probe table, the replay and the done condition.

What changed in this repository's text: the R1 basis said "55 of 89 final NBA games". The read of ARCHIVE_DB on 2026-12-21 shows the 89 were archive rows, not games: 55 of 86 distinct games for 2026-12-06 to 2026-12-19, and 58 of 96 for 2026-12-06 to 2026-12-20. None of the 58 has a recap under any id form. The paragraph in `docs/CC-CMD-2026-08-23-finality-dimension.md` now says so, and carries the R1 status.

Coverage: NBA only, one table, 15 days. Other leagues were not counted. The relay build is NBA only for that reason. A push, a deploy and the first night's read all need the owner's yes or the clock; none was made here.

## Part 10: R3 built in the relay, and what its gate sweep found (2026-12-21)

Ruling R3 asked for the prompt change and the comparison first, and for the word-count question after. Both are built in field-relay-nba (local commits, push held): the NBA per-game prompt takes "about 75 words" and a structure line for a game in play or over, and a runner compares first-pass texts under the deployed prompt and the new one. The relay's own record, `outbox/cc-session-2026-12-21-a7-nba-brief-structure-relay.md`, holds the probe table, the checks and the done condition. The paragraph in `docs/CC-CMD-2026-08-23-finality-dimension.md` carries the R3 status.

What the sweep taught that belongs here: a check whose population is read with `git grep -l` cannot see a file that is not tracked, so a sweep that lays new files over a worktree untracked passes it and CI does not. The R1 build (Part 9) had passed that way and was red at `check-scope-claims` from its own commit; the next sweep, with both commits real, found it and the relay fixed it in `3f785364c` before any push. Nothing in this repository changes for it.

Coverage: NBA only, the 330 stored per-game prompts the route held on 2026-12-21, of which 17 (9 games) are finished games; no model call has been made. The comparison, a push, a deploy and a dispatch each need the owner's yes. None was made in this part.
