# CC session 2026-12-17 — the brief findings, added to the covering CC-CMDs (lab)

Date 2026-12-17. Scope: documentation only, three CC-CMDs and this record. No source, workflow or relay change. `docs/**` and `outbox/**` are `paths-ignore` in `verify.yml`, so the commit costs no CI.

HEAD progression: lab `e4dd42f9` (start) to the commit that carries this file.

## The owner's direction

"Yes, search the CC-CMDs and add the findings, and bottom line we want accurate briefs and detailed as possible for cheap". Recorded verbatim in the finality CC-CMD as the design direction.

## BUILD-ON-A: what was searched, and where each finding went

Searched by content (function, symptom, site label), not title:

| finding | covering CC-CMD | what it says about it |
|---|---|---|
| a brief reads as final while the game is live; the dimension that should catch it | `CC-CMD-2026-08-23-finality-dimension` (BUILT, relay era 5) | covers the scoring; says nothing about the served path or a refusal. Findings F1 to F8 and asks A0 to A6 added there |
| the mirror family (finished game, in-progress wording) | `CC-CMD-2026-08-20-brief-data-quality` (CLOSED), ask 2 | closed; a pointer paragraph added after its Status, nothing reopened |
| the card's win probability is the pregame closing line | `CC-CMD-2026-08-09-dotnet-sdk-and-desk-scoreboard` (BUILT), Task 4 | no ruling or hold on the row found; a dated finding added |
| the finished game that shows a during-play brief | `CC-CMD-2026-11-15-brief-phase-card-identity` (DONE) | read, no edit: it is the reverse family |
| `scoreline` chip "final not in yet" | `CC-CMD-2026-08-22-brief-sport-contamination` (CLOSED) | read, no edit |
| the closing-odds capture | `CC-CMD-2026-08-21-closing-odds-capture` (CLOSED) | read, no edit |
| the model footer ("proxy silent") | relay `CC-CMD-2026-08-14-jlayer-model-name-truth` | cross-referenced in F8, no edit |

No hold or VOID window in any of them was undone. One line of the finality CC-CMD's scope boundary (the `scoreThreshold` decision) is superseded by F2 and is left as written, with the supersession stated beside the finding.

## What changed between the first analysis and what was committed

The first analysis called all four briefs "stale snapshots". The owner corrected it, and the relay showed two of the four (Suns, Pacers) written as finished games while the game was live. Before commit, the draft of these additions was checked against the session transcript and the source, and five statements were corrected or dropped:

1. A claim that Booker's and Davis's figures read "tonight" in the earlier cycle had no source. Dropped; only Miller's 23 is shown with both labels, and that one was read in both texts.
2. "Four repositories searched" for the header string was three. Re-run across all five tracked trees; this turned up that the header is in stored briefs from 2026-09-28 (F7), so it is not tonight's.
3. The clocks "Q4 4:28" and "Q4 3:25" are the screenshot cards', not the generation moment's. Reworded.
4. The finality CC-CMD's scope boundary treats `scoreThreshold` as an open decision. The relay's era-2 entry says the gate was deleted in `6aed3bb` on 2026-07-16. The draft's cost framing built on the threshold; rebuilt around deterministic refusal (A1).
5. The local scorer runs gave the finality verdict WITH the fact supplied. The deployed consumer does not supply it (F1). Executed, not read, before it was written down:

```js
// scratchpad/plumb.mjs, run from field-relay-nba at 7c1d656
import { scoreProse } from './src/journalism-quality.js'
const base = { home: 'Detroit', away: 'Phoenix', homeScore: 97, awayScore: 114 }   // the consumer's shape
for (const game of [ { ...base }, { ...base, finalizedAt: null }, { ...base, finalizedAt: '2026-12-17T03:00:00Z' } ])
  console.log((await scoreProse(SUNS_TEXT, { sport: 'NBA', game, breakdown: true })).total)
// 196, 186, 206
```

## Verified, and not

| statement | how | state |
|---|---|---|
| the consumer that writes the desk's briefs passes no `finalizedAt`; the dimension abstains there | source read, then the run above | EXECUTED |
| finality is score-only; no retry gate | source (`runQualityChain` tail, era-2 entry) | SOURCE |
| `hasCliche` is called once; the retried text is accepted unchecked | source | SOURCE |
| the four briefs, their `generatedAt`, the slate state at 02:24Z | probe tool against the deployed relay | RELAY |
| the header leak since 2026-09-28 | three committed run records, plus `git ls-files | xargs grep -a` over five trees | RECORDS |
| the win-prob row is the closing line | source (`bestOdds`), arithmetic on four cards | EXECUTED |
| why "thriller" survived; why the desk lagged the relay; the stored quality score of any served brief; the proxy's prompt; cost per brief | not read | NOT ESTABLISHED |

## Open

Asks A0 to A6 are proposals, not built, with done artifacts in the finality CC-CMD. Two owner decisions are named there (what the desk shows when a live game has no acceptable brief; what the win-prob row shows once it is not a live figure). The first build step that is unblocked and cheap is A0 (forward `job.isFinal`); it needs relay work, so it lands with a relay commit and its own `SCORING_ERAS` entry.

## Later the same session: the owner's read of the finished briefs, and the archive

The owner called the Pistons-Suns brief the best produced so far, named its home-record sentence as the defect ("under .500 and not as good as the road record"), and asked for more briefs of that type for NBA and the small grammatical issues tidied. Added to `CC-CMD-2026-08-23-finality-dimension` as the addendum "later" (G1 to G6, premise P5, asks A7 to A9), not as a new CC-CMD (BUILD-ON-A).

What was read, and how:

| statement | how | state |
|---|---|---|
| the Pistons-Suns text is row `game_live_nba_401910119`, score 220, the highest of 21 rows in its id range; the recap row is a copy | D1 read-only query | EXECUTED |
| its home record is the worse of the two and under .500 (Pistons 15-12, 6-7 home, so 9-5 road) | arithmetic | EXECUTED |
| the context gives each team one split only (the home team its home record), so the contrast could not come from it | source, `recordSummary` in `src/game-line.js` | SOURCE |
| header leak 3.7% of live, 1.9% of recap, 3.5% of pre-game rows | D1 counts over every row, eras mixed | EXECUTED |
| rows are overwritten in place and keep the first insert's `created_at`, `model`, `source` | a pre-game row created at 10:01Z holds a score from 02:25Z the next day | EXECUTED (inference from timestamps) |
| Pacers and Warriors records are one game off | arithmetic on the 02:16Z text, context NOT read | OBSERVED |
| the Wizards brief is word for word the relay's served text, generated 02:46:03Z | probe tool | RELAY |
| why the records are off by one; the context actually sent; the length the owner wants | not read | NOT ESTABLISHED |

Two of this session's own statements were corrected before commit: "seven distinct briefs pair despite with a record" (the query matched "despite" followed anywhere by "record"; it is 8 distinct texts, 4 with a record directly after it), and the Wizards text being "served at that moment" (it was generated 02:46:03Z).

Nothing was built in this stretch. A0 (forward `job.isFinal`), A1, A8 and A9 are unblocked, are production changes to the relay's quality chain or prompt, and each needs its own `SCORING_ERAS` entry where it moves scores or the retry path.
