# Session 2026-12-22: the A7 prompt comparison, dispatched once and read (lab record)

**Authority.** The owner answered "Yes, dispatch the prompt comparison after the push" (2026-12-21) to a question naming one dispatch of the relay's `nba-brief-prompt-compare.yml`, about 54 proxy calls. One dispatch was made, after the relay deploy ended green. No second dispatch was made or is approved. This record does not rule on A7: the owner's pick of 2026-12-21 is option 2 (record only), and option 3 (retry once outside a band) waits for a band the owner names.

## Part 1: how it ran

| item | value |
|---|---|
| deploy before it | relay Deploy RELAY Worker run 50929108103 on a9654b950, success, 221 of 221 steps, ended 2026-12-22 00:28:56Z (the first two deploy runs, 50911107216 and 50920793423, ended red on three gates caused by the compare script and its session doc; fixed and pushed with the owner's yes) |
| live check that the new prompt is live | 3 of 3 prompts recorded after the deploy (game_live 401910159, 401910160, 401910161, In Progress, recorded 00:31Z) carry "Rules: about 75 words." and the structure line, and none carries the old "Rules: 40-60 words" line; read from `GET /quality/prompt-records?site=cron-game&sport=NBA&full=1&limit=50&offset=326` (the route lists oldest first; 376 rows) |
| existing comparison runs before the dispatch | 0 (`gh api` on the workflow's runs) |
| dispatch | 2026-12-22 00:34:17Z, `samples=3 pairs=5 games=401910145,401910146,401910149,401910150,401910151,401910152,401910153,401910154,401910155` |
| run | 50936292361, success; steps: the instrument's own self-test, Compare, commit of the artifacts to relay main (outbox only) |

## Part 2: the report (verbatim from the relay's `outbox/nba-brief-prompt-compare-latest.txt`)

```
A7 comparison: the prompt as deployed (old) against the same prompt with the about-75-word target and G2's structure (new)
games 9 (401910145, 401910146, 401910149, 401910150, 401910151, 401910152, 401910153, 401910154, 401910155); samples per game per arm 3; first-pass texts asked for 54; model calls made 54; calls answered 54; errors 0
answering model, by X-FIELD-Model: {"gemini-3.1-flash-lite":54}; distinct texts per cell (old / new): 27 of 27 / 27 of 27

                                  OLD                       NEW
texts scored                      27                        27
words, mean (median, min-max)     49.3 (49, 46-52)          75.6 (75, 71-81)
words within 65-85 (75 +/- 10)    0 of 27                   27 of 27
words within 55-95 (75 +/- 20)    0 of 27                   27 of 27
composite, mean +/- standard error196.5 +/- 1.9             196.4 +/- 1.9
composite min-max                 171-214                   179-214
finality reads "agrees"           21 of 27                  20 of 27
a banned phrase                   1 of 27                   1 of 27
a cross-window comparison         1 of 27                   0 of 27
an echoed header                  0 of 27                   0 of 27
a quarter claim that mismatches (A9)0 of 27                   0 of 27
a record claim not in context (A9)3 of 27                   0 of 27
marker: says "tonight"            27 of 27                  27 of 27
marker: names a period or overtime3 of 27                   27 of 27
marker: says "this season"        24 of 27                  27 of 27
marker: names both teams' records 13 of 27                  26 of 27
marker: names at least one record 20 of 27                  27 of 27

Descriptive, not a test: the means carry their standard errors and nothing here is a significance claim. The markers are regular expressions, not a reading of the prose.
First-pass texts only: the quality chain's retries and voice judge (about three proxy calls per brief in production) were not run, so this does not say what the chain would have kept.
```

Coverage (Rule 91): 9 games (all finished; the nine the route held for finished NBA games on 2026-12-21), 3 first-pass texts per game per arm, 54 calls asked, 54 answered, 0 errors, 27 of 27 distinct texts per arm. First-pass texts only: the quality chain's retries and voice judge were not run. The markers are regular expressions, not a reading of the prose.

## Part 3: what the numbers say, and what they do not

- **Length at first pass.** The new prompt gives 71-81 words (mean 75.6) on 27 of 27 texts; the old gives 46-52 (mean 49.3) on 27 of 27. On this sample a retry on length would have nothing to catch.
- **The old arm matches what is served.** The served NBA game_live and game_recap texts of 12-17 to 12-21 read median 49-51 in `outbox/brief-word-count-census-20261221T2201Z.json`; the old arm's median is 49.
- **No loss on the composite or the checkers.** Composite 196.5 against 196.4 (standard errors 1.9 each); an echoed header 0 and 0; a quarter claim that mismatches 0 and 0; a banned phrase 1 and 1; a record claim not in context 3 against 0; finality "agrees" 21 against 20 of 27.
- **Not touched by this run.** The length of 12-12 to 12-16 (game_live medians 59-69 under the old rules line, cause not read); what the chain keeps; any game that is not finished (the prompts are the finished-game prompts, 17 rows of 9 games); the other leagues.

## Part 4: the one hand-read (the pairs are for the owner; I read what I could check)

Game 401910149 (Wizards 10-19 at Nets 10-18, 102-105): the NEW text says "overcoming a 3-point deficit despite the Wizards' superior 10-19 record this season compared to the Nets' 10-18 mark". 10-19 is not superior to 10-18; the sentence is wrong the other way round. None of the markers catches a comparison of two records that are both in the context, and the A9 record-claim check reads one claim against the context, not a comparison between two. It is one of the five printed pairs; the other 22 new texts were not read, so this is a lead for the owner, not a rate. The other four pairs were checked for their margins (99-91 is 8, 105-96 is 9) and for nothing else.

## Part 5: what stays open

1. Whether a word count should trigger a retry stays option 2 (record only). The band, if option 3 is ever wanted, is the owner's; this run says the new prompt lands 27 of 27 inside 65-85 at first pass.
2. The "superior record" error is not a finding of a rate; whether it is worth a check is a question for the A8 record-sentence work, not for A7.
3. The census trigger reads of tonight (01:37Z and 02:29Z) run on the new writers, which the 3 of 3 live probe above supports for the prompts; the first stored brief written under the new prompt is not yet read for its length.
