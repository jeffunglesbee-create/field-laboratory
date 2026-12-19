# Session 2026-12-19 (laboratory): the A1 status is recorded on the finality CC-CMD

Scope: `docs/CC-CMD-2026-08-23-finality-dimension.md` only, two lines (the follow-up's status paragraph and the A1 line). No laboratory source changed.
The owner's words: "Build A1 locally". The build is in field-relay-nba (`108b728db`, pushed 2026-12-19 15:57Z on the owner's "Yes", deployed by run 50507955995 at 16:38Z); its record is
`outbox/cc-session-2026-12-19-live-refusal-a1-relay.md` there. The covering CC-CMD is this one (BUILD-ON-A): no new CC-CMD was filed.

## What the A1 line said, and what it says now

The A1 line ended "Not built. Unread: what the queue consumer does today when a write is skipped". Both halves changed. A1 is built, pushed and deployed. The unread item
is read in source: a refused write skips the KV put and the `briefs` upsert, so the previous text and its `updated_at` stay, which is what A5's label reads and
what the owner's option 2 (2026-12-17) needs. Production read after the deploy is below.

## Numbers recorded, with where each came from

| claim | source | what it is |
|---|---|---|
| 1,489 of 4,672 stored `game_live` rows would hit a check (31.9%) | `GET /archive/query`, 94 pages, 2026-12-19 13:23Z, judged with HEAD's functions | measured over the whole stored population, a stock of last writes |
| 6 of 110 rows written since the A0 deploy (5.5%) | same read, `COALESCE(updated_at, created_at) >= '2026-12-18 00:16:50'` | measured; the fall from about 30% is unexplained |
| 86 assertions, 70 of 70 mutations caught | `scripts/check-live-refusal-a1.mjs`, `scripts/mutate-live-refusal-a1.mjs` in the relay | executed with a scripted proxy, red on the pre-A1 source |
| 6 live soccer games, 6 served briefs, 0 call the game final | `scripts/live-brief-served-read.mjs` against the deployed relay, 2026-12-19T14:36Z | a baseline without A1, soccer only, not the NBA done condition |
| 3 of the 6 post-deploy hits look like false positives | my reading of the six stored texts | a reading, not a measurement |

Not known: how many of the 1,489 a retry would not rescue, which is the number refused. That needs the model, so it needs a production read.

## Premises tested (Rule 100)

| premise | one command | result |
|---|---|---|
| the A1 line's "Unread" item can be read without running anything | read the consumer's skip path in `src/index.js` | a refusal acks and `continue`s before the KV put and the upsert |
| the detector flags only prose that treats the game as over | read the six post-deploy rows it flags | refuted in part: three of six look like false positives (a season result, a live score, a season record), which is why the line carries an OWNER question |
| the count of 1,489 is a rate per cycle | read how the rows are stored | refuted: the rows are the last write per game, so it is a stock |

## What this does not show, and what unblocks it

The first production read (below) is 16 checks, soccer only. The model's answer to the retry prompt has been seen once. The NBA evening of done condition
(iii) is not read. Unblock for the NBA reading:
`SELECT outcome, COUNT(*) FROM live_check_records WHERE date = '<day>' GROUP BY outcome;` on `field-archive`, and
`NODE_USE_ENV_PROXY=1 node scripts/live-brief-served-read.mjs --sports nba` on a live NBA evening. The owner's open question is on the A1 line: ship as built,
or narrow the lexicon first (a `finalityAgreement` change moves the stored score and needs its own scoring era, under A2).

The laboratory commit `55de1d16` (the sentinel promotion) is still local and its push is held until the 2026-12-20 sentinel read.

## First production read (2026-12-19, `live_check_records` on `field-archive`, 16:49Z and 17:06Z)

16 checks over two cycles (16:46Z and 17:01Z): 15 clean, 1 refused, 0 retried-and-accepted. Soccer only, an NBA game was not live, so this is not a rate and not done condition (iii). The one refusal is Tranmere v Swindon, the 89th minute, 1-1: the draft was refused first on the evidence "1-1 draw" alone, the retry added "currently" and was read as contradicting itself. By my reading both texts are correct live prose, so it is a false positive; it left the 1-0 brief (1,989 s old at 16:50Z) served while the game stood 1-1, until the game ended and the recap replaced it. On the 4,672 stored rows "draw" is the only final evidence on 63 of 1,386 final-calling rows (4.5%); "fell to" 420, "victory over" 318, "finished" 199 and "defeated" 189 are larger. The decision is the owner's (on the A1 line): leave it and read the NBA evening, narrow the final reading for in-play markers as its own scoring era, or keep recording and stop refusing.

## The sport-vocabulary observation (owner, 2026-12-19: "This is a larger recurring issue over sport specific vocabulary")

Recorded on the finality CC-CMD as an A2 follow-on (BUILD-ON-A); nothing built. The covering CC-CMD is `CC-CMD-2026-08-23-finality-dimension`, which carries the lexicon (A2). The owner then asked for a search of Drive and the repositories for sport-vocabulary documents, run by content on 2026-12-19 over all five repositories, Drive (title and full text) and the codex. None covers how the finality reading depends on the sport. Four neighbours exist: the LABEL vocabulary (lab `outbox/2026-08-23-sport-vocabulary.md`, `outbox/2026-08-24-vocabulary-artifact-staged.md`, `scripts/sport-vocabulary-check.mjs`, 172 daily captures, the newest 2026-12-19T06:36Z with 33 relay labels, 30 modelled, 3 declared and 0 missing); WRONG-SPORT words in prose (`CC-CMD-2026-08-22-brief-sport-contamination`, CLOSED 2026-08-24, and the relay's `SPORT_VOCAB_VIOLATIONS`, six sport classes, forbidden words only); DISPLAY finish words for NotScored finals (`CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit`, FILED, nothing built); and Drive's May 2026 "semantic vocabulary" documents (MUST, WATCH, DISCOVERY, CAUTION, QUIET), a different meaning of the word. Not read in full: the 172 captures other than the newest, the relay documents that matched the search terms only in passing, and the second page of the Drive full-text query for "sport vocabulary" (the title query for vocabulary, lexicon, terminology and glossary returned eight files and no next page, and none is about sports). The reuse is the sport key (`detectSportClass`) and the table shape (`SPORT_VOCAB_VIOLATIONS`). The home for it, filed the same day on the owner's "compounding existing information", is `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md` (session `outbox/cc-session-2026-12-19-sport-vocabulary-ledger-lab.md`).

| premise | one command | result |
|---|---|---|
| the false-positive vocabulary depends on the sport | the relay's `finalityAgreement` and `finalityEvidence` over the 4,672 stored `game_live` rows, grouped by sport | holds as a dependence: 1% (La Liga) to 75% (Ligue 1, EFL Trophy, EFL Cup) read as calling a live game final, with different leading phrases per sport |
| that spread is the per-sport false-positive rate | the same rows | NOT shown: the rows are the last write per game across eras, carry no game state and mix pre-game and in-play briefs |
| "draw" is the main cause | evidence set per row | refuted: "draw" alone is the evidence on 63 of 1,386 final-calling rows (4.5%); "fell to", "victory over", "finished" and "defeated" are larger |
| the production rate matches the stock's | `live_check_records`, 16:46Z to 17:16Z | refuted: 1 refusal in 20 first checks, near 5.5% since the A0 deploy, not 31.9% (soccer plus one cycle of NHL, CFB, NBA, so not a rate) |

Found on the way, and fixed in the relay (`83e02c4c8`, local): the served-brief read reported an NHL slate game as having no served brief, because that game's board id is `nhl:<id>` with no ESPN event id (0 of 9 on the live board; NBA 4 of 4). It is now listed as not mappable and cannot make a run PASS. The NBA done condition was never affected.

Proposed, not built, needs the owner's yes: a per-sport finish-vocabulary table with a sentence-level label, its own scoring era, and a hand-read sample per sport as the done artifact (on the CC-CMD line).

