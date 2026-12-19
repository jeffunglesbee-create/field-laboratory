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
