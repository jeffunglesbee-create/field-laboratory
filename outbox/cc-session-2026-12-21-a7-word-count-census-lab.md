# Session 2026-12-21: A7 enforcement, option 2 (record only): the NBA brief word-count census (lab, read-only)

**Ruling.** The owner answered "Pick approved" to the assistant's description of the A7 decision (should a word count trigger a retry?). The pick was option 2: record word counts and report them, no retry; consider option 3 (retry once outside a band) only if the comparison and this record show many texts outside a band the owner names. Recorded in `docs/CC-CMD-2026-08-23-finality-dimension.md` under the A7 bullet. BUILD-ON-A: the finding is added to that CC-CMD; no new one is filed. LAB-FIRST-A: the computation is built here, none in the relay.

## Part 1: what was built

| file | what |
|---|---|
| `scripts/brief-word-count-census.mjs` (new) | `wordsOf`, `pct` (nearest rank), `summarize` (n, min, p25, median, p75, max, mean, and counts within 10, 20 and 30 words of 75, and inside the old 40-60), `rowOf`, `tally` (by type, by day and type, cross-check against the stored `word_count`), `collect` (a brief id read once; only the briefs dated the day), `lines`. Reads `GET /context/date/<day>?include=cbb`; writes `outbox/brief-word-count-census-<UTC stamp>.json` with `wx`. It imports `daysBetween` and `briefsOfDay` from `scripts/record-concession-census.mjs` (one definition of "the day's briefs"). `--self-test`: 39 checks, hand-derived expectations. |
| `scripts/mutate-brief-word-count-census.mjs` (new) | 45 mutations, **45 of 45 caught**, positive control green first; it copies the imported file beside the mutated copy unchanged. |
| `.github/workflows/verify.yml` | step "The brief word-count census can be made to fail" (self-test and mutations), after the GIO figure lookup step. |

The first mutation run caught 44 of 46. Two survivors, two different causes: `.trim()` before `.split(/\s+/).filter(Boolean)` is dead (the filter already drops empty tokens), so that mutant was equivalent and the call was removed rather than the mutation kept; and the self-test had no row where the stored count and the text count disagree, so a mutation that read the stored count as the text count survived until a row with 2 words in the text and 9 stored was added.

## Part 2: premises tested before the numbers were read (Rule 100)

| premise | one command | result |
|---|---|---|
| the stored `word_count` is a whitespace-token count of `brief_text` | counted both on the 28 NBA rows dated 2026-12-20 | 28 of 28 equal, 0 null; over the full read 402 of 402 equal, 0 missing |
| the A7 comparison's rows are the types the census reads | listed the NBA types in the first read | six types: game_live, game_recap, pre_game, pre_game_overwritten (cron path); game_brief (source `backfill`, a different writer); night_owl (source `client`). R3 changes only the live per-game prompt |
| the word count is the stored text's | read two long rows | the two 200-word rows are model refusals (F9), not long briefs |

## Part 3: the read (2026-12-21T22:01Z, 2026-12-01 to 2026-12-21)

Coverage (Rule 91): 21 of 21 days answered 200; 3,052 distinct stored briefs searched, 0 ids seen twice; 402 of them NBA; stored `word_count` differs from the text count on 0 of 402 and is missing on 0. The sport filter is case-sensitive; the sports seen include lowercase `nhl` and `mlb` rows (1 each) and no lowercase `nba`, so no NBA row was missed. Record: `outbox/brief-word-count-census-20261221T2201Z.json`.

| NBA type | n | min | p25 | median | p75 | max | mean | within 10 / 20 / 30 of 75 | inside 40-60 |
|---|---|---|---|---|---|---|---|---|---|
| game_live | 132 | 38 | 49 | 51 | 58 | 200 | 56.8 | 20 / 32 / 128 of 132 | 101 of 132 |
| game_recap | 43 | 46 | 49 | 50 | 62 | 90 | 55.7 | 7 / 13 / 43 of 43 | 32 of 43 |
| pre_game | 125 | 38 | 45 | 48 | 51 | 200 | 52.3 | 17 / 26 / 100 of 125 | 102 of 125 |
| pre_game_overwritten | 4 | 47 | 47 | 53 | 72 | 81 | 63.3 | 2 / 2 / 4 of 4 | 2 of 4 |
| game_brief (backfill) | 28 | 60 | 64 | 66 | 68 | 86 | 67.4 | 19 / 28 / 28 of 28 | 1 of 28 |
| night_owl (client) | 70 | 84 | 91 | 93 | 117 | 174 | 103 | 1 / 44 / 52 of 70 | 0 of 70 |

**By day, the same type is not steady (the finding that matters for the ruling).** game_live median by day (n/median): 12-01 8/49, 12-02 11/49, 12-03 3/50, 12-04 2/49, 12-05 2/49, 12-06 7/50, 12-07 4/48, 12-08 2/48, 12-10 13/49, 12-11 1/49, **12-12 8/59, 12-13 6/63, 12-14 11/68, 12-15 2/59, 12-16 13/69**, 12-17 3/54, 12-18 12/50, 12-19 4/50, 12-20 10/51, 12-21 (partial day) 10/49. game_recap: 12-13 4/63, 12-14 3/72, 12-16 4/66, 12-17 2/64, and 46 to 50 on the other days. The model was the same on the days read (claude-haiku-4-5, rows of 12-14, 12-16, 12-20). On 12-14 the 11 game_live texts ran 54 to 84 words besides the refusal row (10 texts, and the 200-word refusal); on 12-20 they ran 49 to 53.

## Part 4: what this does and does not say

- **Said:** under the rules line `Rules: 40-60 words`, the latest NBA live per-game texts sit at about 50 words, about 25 under the 75 target; and on 2026-12-14 and 2026-12-16 the medians (68, 69) sat within 10 words of it.
- **Checked:** the rules line has not changed since 2026-05-30 (git pickaxe on `Rules: 40-60 words` in the relay's `src/index.js`: one commit, `d1632fea5`), so the step of 12-12 to 12-16 is not an edit of that line.
- **NOT read: the cause of the step.** A stored row carries no prompt version and the relay's stored prompts start 2026-12-20, so the prompts of 12-12 to 12-16 cannot be read. It may be a prompt change elsewhere in the prompt, a change in the quality chain, or the model's own variation; none of the three was tested. It is a lead for the comparison, not a conclusion.
- **Not covered:** the first-pass text (the chain's retries and rewrites happen before storage); whether a text is good; which prompt wrote a row.
- **The two 200-word rows** are `game_live_nba_401910108` and `pre_game_NBA_2026-12-14_e401910108`, the NBA pair of F9 (stored model refusals, openings such as "I appreciate the detailed instructions"). F9 already records them; nothing new is filed. The census counts them as texts of 200 words, so they set the maximum of game_live and of pre_game and lift those means; they do not move the medians.

## Part 5: what was verified and what was not

- **Verified here:** self-test 39 of 39; mutations 45 of 45 with the control green first; the YAML of `verify.yml` parses; the real read above (21 of 21 days, 402 NBA briefs).
- **Has no run yet:** `verify.yml`'s new step on a runner (it needs the push).
- **Not decided:** the band, and whether option 3 is wanted at all. Those come after the comparison (relay `nba-brief-prompt-compare.yml`, dispatch approved after the push) and are the owner's.

## Part 6: for the owner

1. The comparison's first-pass word counts under the old and the new prompt are the input to the band; this census gives the real-world spread to set them against (latest days about 50; two earlier days near 68).
2. The step of 12-12 to 12-16 is worth one question when the comparison is read: if the same rules line produced 68 on one day and 50 on another, a prompt line alone may not hold the length. That is a question for the comparison, not a ruling.
