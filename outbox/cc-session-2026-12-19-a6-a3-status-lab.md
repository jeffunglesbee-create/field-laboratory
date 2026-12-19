# Session 2026-12-19 (laboratory): the finality CC-CMD records A6's closed production read and A3 stage 2's real state

Scope: `docs/CC-CMD-2026-08-23-finality-dimension.md`, the status paragraphs of A6 and A3 stage 2. Two documentation commits and no source
change. The owner's words for the two builds: "Yes" to building the laboratory status update after the relay recorded A6's third read, and
"Yes" to probing `GET /quality/figure-window` and building the A3 stage-2 status fix locally.

## HEAD progression

| step | commit | state |
|---|---|---|
| start | `fc5e912e` | lab `main`, level with origin |
| A6 status | `731ebd39` | pushed on the owner's yes; lab `guards` run 50450279488 `success` |
| A3 stage 2 status | the commit carrying this file | local, push held for the owner's yes |

## What each commit changed

`731ebd39` (two lines): the summary line of the CC-CMD's status paragraph, and the A6 status paragraph. A6's production read moved from OPEN
to DONE: the relay's third read (2026-12-19 about 04:46Z, read-only on `field-archive`) found 0 of 70 `game_live` and `pre_game` rows written
since the deploy carrying the echoed header, and 0 of 159 rows touched in all. The relay's record is `outbox/cc-session-2026-12-17-echoed-header-a6-relay.md`,
"Third read", pushed as relay `4c17610`.

This commit (three places): the summary line said A3 stage 2 was "BUILT LOCALLY" with its push "HELD" and "nothing is deployed"; the A3 line said
it was blocked by "the relay push, its deploy, and one slate cycle"; both are now corrected, each with the date of the correction, and a new
paragraph "A3 stage 2 status, 2026-12-19" holds the reads. Nothing was deleted: the old wording is quoted in the correction.

## Probed before writing (Rule 100: the premise that the line was stale)

The premise was "stage 2 is deployed and live". One command each, 2026-12-19:

- `git merge-base --is-ancestor b3507ac origin/main` in field-relay-nba: ancestor.
- `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/50384807358`: Deploy RELAY Worker, `completed success`, head `72058c3`, finished 2026-12-18T21:32:46Z.
- `curl https://field-relay-nba.jeffunglesbee.workers.dev/quality/figure-window?limit=1`: HTTP 200, `rules_version` 1, `coverage` rows 425, compared 210, no_comparator 53,
  sport_not_judged 162, figures 485, mislabels 21, `total` 425, `filter` all null.
- `node scripts/cc-cmd-followup.mjs` against the live relay: `LANDED CC-CMD-2026-08-23-finality-dimension (A3 stage 2, figure-window-record)`, probe `?date=2026-12-18`.

The counts are the route's own, not tabulated by verdict or by day. Unit of `coverage.mislabels` (figures or rows) was not looked up.

## A defect found in my own work: the commit that passed the outbox row too early

`node scripts/confidence.mjs --quick` scored 100 of 100 for `731ebd39` and 96 of 100 (260 of 270) for this commit. The failing row was "this session
wrote its outbox" (0 of 10). Cause, read from `scripts/gate-checks.mjs` (`outboxToday`, `outboxVerdict`): the row passes only if `outbox/` holds a `.md`
file longer than 1500 characters whose name contains `fieldDay()`. `fieldDay()` printed `2026-12-19`; the only outbox file with that date was
`sport-vocabulary-2026-12-19T06-36-06-692Z.json`, not a `.md`. `fieldDay()` is the America/New_York date (`scripts/checks.mjs`). Measured with `fieldDay(new Date(...))`: 2026-12-19T04:59:59Z gives 2026-12-18 and
2026-12-19T05:00:00Z gives 2026-12-19. `731ebd39` was committed at 2026-12-19T04:55:17Z, which is 23:55 ET on 2026-12-18, so the row judged it against
2026-12-18 session documents and passed; the A3 commit was gated after 05:00Z and was judged against 2026-12-19. So `731ebd39`, pushed, carries no 2026-12-19 session document of its own. This file is that document for both commits, written after
the fact, and it says so. The row was not edited and not skipped.

## Not done, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| push of this commit | the owner's yes | the owner says yes | `git merge-base --is-ancestor HEAD origin/main` |
| the sentinel prints `::notice::Move it to LANDED in this file` every day for the figure-window ask | a decision: promoting it makes a later regression fatal | the owner says move it | `node scripts/cc-cmd-followup.mjs` stops printing the notice; the self-test rows and mutation entries for the moved ask pass |
| per-day tabulation of the two mislabel verdicts beside stage 1's census, and the drift check between the relay's `src/figure-window.js` and `scripts/figure-window-census.mjs` | neither has an executor | built | the read prints both counts for one window; the check goes red when one ported function changes |
| comparator B | whether the record leaves the question open, which no one has decided | the owner decides | not applicable until decided |
| the 2 `PTS RAT` rows and the 30 NBA `Season leaders: PPG / RPG / APG` rows | a label lookup on the live scoreboard; a ruling on whether the extractor should map them | one scoreboard read | `scripts/` change or a recorded decision |
