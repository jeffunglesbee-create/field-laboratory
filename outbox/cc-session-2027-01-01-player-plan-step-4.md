# Player plan step 4, laboratory side: the daily check judges last season too

Date: 2027-01-01 (UTC). Plan: `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, step 4. The relay side is
field-relay-nba `outbox/cc-session-2027-01-01-player-plan-step-4.md`.

**State: built and committed locally. Nothing of step 4 is pushed, deployed or run on a runner.** The relay's route
does not serve last season's two records yet, so against the live relay this check says `last season: NOT JUDGED`.
Every push, runner run and database change waits for the owner's yes.

**Update, 2027-01-02 03:37 UTC: done.** The full fill finished at 02:20 UTC in two runs (the first stopped at 01:43 UTC
on one failed write to the store): 3,908 of 3,908 finished matches are stored. After the hourly pass of 03:30 UTC this
check passes for both seasons, and every competition's 2025-26 season has player rows for 95.7% or more of its finished
matches, 3,877 of 3,908 in all (section "Done: what this check read").

**Update, 2027-01-01 23:33 UTC: released.** Pushed at 22:08 UTC; the plan run and the 25-match pilot are green; this
check was seen red for last season at 22:56:57 UTC; the hourly pass of 23:30 UTC wrote the pilot's rows; the full fill is
running. Step 4 is not done until its count is read back (section "Released: what this check read").

**Update, 2027-01-01 21:25 UTC: the owner approved the release.** Asked in one question that named the pushes to the
three main branches, the three runner runs of the fill and the hourly pass writing last season's rows; the owner's
words: "Yes to all, for all". When this update was committed nothing of step 4 had been pushed or run. The pushes wait
for the relay's check run on its final tree and for the deploy of a repair on the relay's main (the relay's record has
both).

## Why, and an error of mine

Owner, 2027-01-01 (UTC), in reply to my list of open decisions, where A2 was step 4: "A2, a misunderstanding of 'do not
start plan' the prerequisites were satisfied and this should never have been held. A3, runner approved. B1-B5, picks
approved."

I had read the owner's earlier "All picks approved. Do not start plan" as a standing hold on every step, and step 3's
record here says "Steps 4 to 9 stay held." That reading was wrong for step 4: step 3 was released and nothing else
stood in its way. Step 3 was released at 12:56 UTC and step 4 began at about 19:25 UTC, on the owner's message. The
hours between went to step 3's fill and the faster finishing pass; step 4 could have been built beside them, and the
only reason it was not is that I waited for a start word. My reading now, not the owner's words: a step is built once
the step before it allows it; pushes, runner runs and database changes still need a yes, as the plan's first line
under "Steps" says.

## What was built here

One file, `scripts/player-rows-daily-check.mjs` (454 lines to 871), and the plan's status.

The check already judged this season (rules 1 to 6). It now reads two more records from the same answer of
`GET /quality/player-rows`:

- `fill`, left by the relay's fill: the provider's own season lists (how many matches each competition lists, how many
  it calls finished) and every finished match that is not stored, by name.
- `past`, the hourly pass's record of the stored past matches.

Four new rules:

7. The fill's record, or the pass's record of the past matches, is unreadable, stalled or does not add up; or the pass
   reported an error or a failed write.
8. In a competition, fewer than 95% of the matches the provider's season list calls finished have player rows (the
   table's own count for that season).
9. A finished match is still to be asked for and carries no recorded reason: the fill has not finished.
10. A stored past match still waits for its rows, or for the rest of its files, more than 24 hours after its files
    were written.

What a reader sees:

- The first line ends `last season: W of F finished matches have player rows`, or `last season: NOT JUDGED (the relay's
  fill has left no record)`, or `last season: NOT JUDGED (the answer could not be read that far)`.
- A second line gives two verdicts: `this season: PASS|FAIL; last season: PASS|FAIL|NOT JUDGED`.
- Once last season is judged: the two records' times, a table by competition (season id, listed, finished, with rows,
  share, in the store, given up, waiting, to ask, without a reason, refused, waiting for rows, waiting for files), the
  reason of every named match, and under `--list` every named match.

The plan's done condition for step 4 ("the same count holds for 2025-26") is this check's rule 8, with the rest listed
by rules 9 and 10 and by the named matches.

## Decisions that are mine (they stand unless the owner overrules them)

1. The count is over the matches the provider's season list called finished when the fill last read it. A match that
   list does not carry is in no count. (Step 3's count is over the store; the owner ruled "Store" for that. A past
   season has no store to count, so the provider's list is the only list there is.)
2. No day of grace in rule 8: a past season's matches are all old. Rule 10 keeps a day, measured from when the files
   were written, because rows follow files by an hourly pass.
3. A match the provider refused and one the definition refused count against the 95% and are listed with the reason,
   as this season's do.
4. Until the fill has left a record, last season is not judged and is not red, except that an error the pass reports
   about the past matches is red either way. Once the fill has left its record, a missing record of the pass is red
   (rule 7).
5. The past record may be three hours old at most, the same bar as this season's record.

## Checked

| check | result |
|---|---|
| `node scripts/player-rows-daily-check.mjs --self-test` | 164 of 164 cases (73 before) |
| `node scripts/player-rows-daily-check.mjs --mutate` | 145 of 145 breaks caught, 145 applied, the unmodified copy passes (53 before; none of the 53 old anchors moved) |
| the changed check against the live relay, 20:33:59 UTC | exit 1; first line ends `last season: NOT JUDGED (the relay's fill has left no record)`; second line `this season: FAIL; last season: NOT JUDGED` |
| the gate in this container, 20:43 UTC | 22 of 23 rows passed (22 run, 0 failed, 1 not run: the full mutation table); 510 of 530 by weight (96%) |

Coverage, in the check's own terms: every last-season case is a made-up answer. No real answer carries `fill` or
`past` yet, so rules 7 to 10 have not read real data, and the check has not been seen red for last season against the
live route. Both are staged below.

The live read is of this season only: 1,400 of 1,513 counted matches had rows, and Europa (80.6%), MLS (81.5%) and the
Champions League (74.0%) were under 95%, waiting for full-time marks and rows. That red is step 3's, still filling.

## A3: the full test table on a runner

Owner: "A3, runner approved." One run of `verify-full`, 53187093146, on `57d24599`: 19:21:23 to 20:09:32 UTC (48
minutes), 19 of 19 jobs green (18 shards and `full`). The shards' own lines sum to 2,886 records and 0 survived. The
baseline the run recorded (`outbox/mutation-baseline-latest.json`, commit `771da8bc`): 124 ran, 2,886 from mutations, 0
failing. Longest shard 2,755 s; 42,160 s of runner time in all. The run is of `57d24599`, before this step's change:
the 92 new breaks of the daily check are in its own `--mutate`, which `verify.yml` runs, and are not rows of that table.

## Defects in my own work, found before any commit

1. `node --check` refused the new cases: `SyntaxError: Identifier 'unread' has already been declared`. An existing
   child-process case uses the name. Mine is now `unreadShown`.
2. Conditions no case could reach. Writing one break for each rule showed that several guards could not be made to
   matter: the `typeof ... !== 'object'` tests on the fill, its counts, its seasons, the past record's competitions,
   the table's competitions and their season split; `season <= 0`; and `c.finished > 0 &&` in the 95% line (0 under 0
   is already false). They were removed before the commit; a check that cannot fail does not go in.
3. One planned case could not tell its rule apart: "a status count served as text". `0 + '30'` is not 30 either, so
   the sum rule already refused it. Replaced by fractional statuses that add up (`finished 30, postponed 1.5,
   cancelled -1.5`), which only the whole-number rule refuses.
4. I briefly gave two error branches different messages, then reverted to one message: the two breaks are told apart
   by their anchors, and a reader needs one wording.
5. I ran one read-only git command in this checkout while the break run was going. That harness works on a temporary
   copy outside the tree, so nothing was harmed; the rule is no git command there until the run exits, and none was
   run again.
6. Reading the A3 result took three tries. The `full` job's log and the baseline file hold only the baseline; the
   caught count is each shard's line "wrote ...: N record(s), M survived", summed over the 18 shard logs.

## STAGED

1. **Rules 7 to 10 on real data.** Blocked by: the relay's step 4 commits are not pushed, and the fill has not run.
   Unblocked by: the owner's yes to both (given 2027-01-01 21:25 UTC), then the pushes and the fill themselves. Verify: `node scripts/player-rows-daily-check.mjs --list` against the live
   relay; the first line must end `last season: W of F finished matches have player rows`.
2. **Seen red on purpose for last season.** Blocked by: the same. The pilot run stores 25 matches and leaves a fill
   record with thousands still to ask, so the same command must exit 1 with a line that starts
   `FAIL last season:` and names matches still to be asked for. That read is recorded before the full fill starts.
3. **The done condition.** After the full fill and the hourly passes: the same command with no `FAIL` line that names
   last season, and every competition's last-season share at 95% or more.

## Next

The owner's yes is given (the update at the top). In order: the pushes; the plan run, read before anything is stored;
the pilot after the relay's deploy; STAGED 2 recorded before the full fill; the full fill and the hourly passes; STAGED 3.
Step 3's final read-back is a separate record, after the 22:30 UTC pass.

## Released: what this check read (2027-01-01, from 22:08 UTC)

The relay's record (`outbox/cc-session-2027-01-01-player-plan-step-4.md` there, section "Released") has the pushes, the
deploy, the plan run and the pilot. What concerns this repository:

**Pushed.** `b0ababd6` reached this repository's main at 22:08:15 UTC, with the relay's `a7e5db942` and the client's
`f82732d9`.

**STAGED 1, rules 7 to 10 on real data: met after the pilot.** The plan run (relay run 53207089136) listed 3,916 matches
of last season in the eleven competitions, 3,908 of them `finished`. The pilot (relay run 53211604146, 22:47 to 22:55 UTC)
stored 25 of them and left the fill's record. At 22:56:57 UTC `node scripts/player-rows-daily-check.mjs --list` against
the live relay printed, as its first line, a sentence ending "last season: 0 of 3908 finished matches have player rows",
and a table with one line for each competition's last season (listed, finished, with rows, share, and the four reasons a
finished match may lack rows).

**STAGED 2, seen red on purpose for last season: met at the same read.** Exit 1. Second line: "this season: FAIL; last
season: FAIL". For last season: "FAIL last season: the hourly pass has left no readable record of the stored past
matches", one FAIL line for each of the eleven competitions (0.0%, under 95%), and "FAIL last season: 3883 finished
match(es) are still to be asked for and carry no recorded reason (bundesliga 306, conference 407, eflchamp 555, eflcup 91,
epl 377, europa 269, laliga 378, ligue1 307, mls 537, seriea 378, ucl 278): the fill has not finished". The full fill had
not been started when this was read.

**After the hourly pass of 23:30 UTC (read 23:31:17 UTC, exit 1).** The pass wrote the pilot's rows: the route's `past`
record (`at` 2027-01-01T23:30:07.019Z) counts 25 matches, 25 written, 0 refused and 1,051 player rows. This check's first
line now ends "last season: 25 of 3908 finished matches have player rows". The line about no readable record of the stored
past matches is gone. Each competition's last season has 2 or 3 matches with rows and is under 95%, and 3,883 finished
matches are still to be asked for. This season's half is as it was at 22:35 UTC: 1,765 of 1,766 judged matches with rows
and the one FAIL line for `eflchamp/214204`.

**The full fill** is relay run 53216855081, dispatched at 23:32:52 UTC.

**STAGED 3, the done condition: open.** It waits for the full fill and the hourly passes.

## Done: what this check read (2027-01-02, 03:36 UTC)

The relay's record (section "Done" there) has the two fill runs and the requests made. What concerns this repository:

**The fill finished.** Its first run (relay run 53216855081) stored 3,340 matches and stopped at 01:43 UTC on one failed
write to the store (HTTP 502). A resumed run (53232164604, 01:53 to 02:20 UTC) stored the other 543. The fill's record of
02:20:31 UTC counts 3,916 listed, 3,908 finished, 3,908 stored and none left.

**STAGED 3, the done condition: met.** `node scripts/player-rows-daily-check.mjs --list` at 03:36:54 UTC, exit 0. Its
first three lines:

```
player-rows-daily-check PASS at 2027-01-02T03:36:54.725Z (live read of https://field-relay-nba.jeffunglesbee.workers.dev/quality/player-rows): 1766 of 1767 stored matches have player rows, in 11 competitions; not counted yet: 3 stored under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions; in no count: a match the store never captured; last season: 3877 of 3908 finished matches have player rows
this season: PASS; last season: PASS
the relay's hourly record is of 2027-01-02T03:30:07.000Z; its table holds 5643 matches now: 5643 with rows (237226 player rows), 0 refused
```

Last season, as the check printed it (the fill's columns and the pass's refusals were 0 in every row and are left out):

| competition | season | listed | finished | with rows | share | waiting for rows |
|---|---|---|---|---|---|---|
| bundesliga | 228 | 308 | 308 | 308 | 100.0% | 0 |
| conference | 1607 | 409 | 409 | 409 | 100.0% | 0 |
| eflchamp | 243 | 561 | 557 | 533 | 95.7% | 24 |
| eflcup | 1093 | 93 | 93 | 93 | 100.0% | 0 |
| epl | 337 | 380 | 380 | 380 | 100.0% | 0 |
| europa | 280 | 271 | 271 | 271 | 100.0% | 0 |
| laliga | 294 | 380 | 380 | 380 | 100.0% | 0 |
| ligue1 | 317 | 311 | 309 | 309 | 100.0% | 0 |
| mls | 159 | 540 | 540 | 533 | 98.7% | 7 |
| seriea | 358 | 382 | 380 | 380 | 100.0% | 0 |
| ucl | 268 | 281 | 281 | 281 | 100.0% | 0 |

The 31 matches without rows are the ones the resumed run stored last (files written 02:19:15 to 02:20:26 UTC): 24 of
`eflchamp` and 7 of `mls`, each printed as `waiting-rows` with no reason recorded. The pass of 03:30 UTC wrote its limit
of 1,000 matches and these are what it left; the next pass takes them. They are not a condition of done: the lowest
share is 95.7%.

This season's half: 1,766 of 1,767 judged matches have rows. The one without is `eflchamp/214204`, given up with the
reason `rows_empty` (the provider's answer holds no player rows). Three matches stored under 24 hours before the read
wait for a full-time copy (`eflchamp/214012`, `laliga/213523`, `laliga/213528`) and are not counted yet.

**Both seasons:** 5,643 matches with rows and 237,226 player rows, 0 refused. The plan's estimate was roughly 220,000.

**Not read here:** the passes of 00:30 and 01:30 UTC one by one. After the pass of 02:30 UTC 2,877 of 3,908 matches had
rows; the pass of 03:30 UTC wrote 1,000 more.
