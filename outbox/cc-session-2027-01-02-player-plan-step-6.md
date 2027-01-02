# Player plan, step 6: the relay serves the record (laboratory side, 2027-01-02 UTC)

Step 6 of `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`. Written 2027-01-02 04:01 UTC. The build began at about 02:40 UTC the same day,
after the step's design was stated to the owner.

**Later (07:00 UTC the same day): released, deployed, and the done condition read and met. The last section has it; the paragraph
below and the sections "Not verified, not built" and "What a release would do" are as written at 04:01 UTC.**

**State when this was written: built and checked here, committed locally in the laboratory and the relay, nothing pushed.**
Step 6 has no release approval. The plan's line stands: "Every push, runner run and database change needs your yes." Its done
condition ("the live answer for that player equals the laboratory's record") cannot be read before the relay is deployed, so
it is not met.

## What was built

The relay has to give the laboratory's answers. Two implementations of the same analyses would drift, so there is one: the
relay runs a file this repository builds.

| file | what it is |
|---|---|
| `scripts/player-intel-input.mjs` | the reading of the player tables, shared by both repositories: the statements (`firstReads`, `secondReads`), which season and league count (`choose`), opponents' points a match (`pointsTable`), the shot lines of one match (`shotsOf`), the input the analyses take (`assemble`) and the whole answer (`answer`) |
| `scripts/player-intel-entry.mjs` | what the built file exports: `record(ask, bring)` and the parts above |
| `scripts/player-intel-bundle.mjs` | builds one file from the entry and `build/PlayerIntel.js` with esbuild 0.28.2 (new in `devDependencies`), and refuses a built file that imports, requires or makes code from a string |
| `test/player-intel.bundle.mjs` | the built file, tracked: 204,287 bytes, sha256 begins `65571c66b18d`. The relay's `src/player-intel.bundle.js` is a byte copy |
| `scripts/player-intel-fixture.mjs` and `test/player-intel-fixture.json` | saved matches: made-up players, clubs and numbers in the relay's table shape (936 player rows, 36 matches, one stored shot list). No real player |
| `test/player-intel-expected.json` | what those matches must give for the two made-up players asked about: the count of what was read and the record (34 entries each, 12 found) |
| `test/player-intel-pin.json` | the sha256 and size of the three shared files |
| `scripts/check-player-intel.mjs` | the test (below) |
| `scripts/mutation-check.mjs` | 68 new entries, ids beginning `player-serve-` |
| `.github/workflows/verify.yml` | a step after step 5's: the test and its self-test on every change here |
| `.github/workflows/drift-sentinel.yml` | a daily step: the relay's three copies against the pin |

No F# changed. The analyses, their windows and their cutoff are step 5's, as commit `dd52badb` fixed them.

## The safeguard, and how it differs from the plan's sentence

The plan: "a test on saved matches runs on every change and fails when the laboratory and the relay give different answers."

What is built compares **answers**, on the saved matches, in both repositories:

1. Here, on every change (`verify.yml`): the tracked built file and a fresh build must each give the expected answers, must
   answer 40 more made-up players alike, and the fresh build must be the tracked file byte for byte.
2. In the relay, on every change (`deploy.yml` or `guards.yml`): the route, with the relay's own tables and shot rules, must
   give the same expected answers from the same saved matches.
3. Across the two, daily (`drift-sentinel.yml`): the relay's built file, saved matches and expected answers must be the
   bytes this repository pins.

A change in one repository cannot run the other's half: a push here does not start the relay's workflows. So between a
release of one and the release of the other, item 3 is red at its next daily run, and that is the signal. This is my
refinement of the plan's sentence, not the owner's wording. Each half fails on its own change; the tie between them is read
once a day.

## What was checked, and what each check showed

| check | result |
|---|---|
| `node scripts/check-player-intel.mjs` | PASS: 25 cases on each of the 2 copies (fresh build, tracked file); the saved matches give the expected answers for 2 players on both (68 entries, 24 found); 40 made-up players answered alike; 3 of 3 files pinned; the fresh build is byte for byte the tracked file |
| `node scripts/check-player-intel.mjs --self-test` | PASS: 24 of 24 (13 wrong inputs, 5 made-up relay checkouts, 5 made-up built files or entries, and the tree as it is) |
| `node scripts/check-player-intel.mjs --relay-src <the relay checkout>` | PASS: 3 of 3 of the relay's files are the pinned ones. Also run from a folder with no installed packages, as the daily job has none |
| the 68 `player-serve-` breaks, first run (03:23 to 03:35 UTC) | 67 caught, **1 survived**: `player-serve-takes-a-match-with-no-team-id` |
| the same 68 after the fix (03:47 to 03:59 UTC) | **68 of 68 caught** |
| `node scripts/mutation-check.mjs --anchors` | checked 3031 of 3034 mutation anchors; 0 stale |
| `node scripts/mutation-check.mjs --stranded` after each run | 0 markers, nothing left broken |
| the relay's check on its copies | 13 of 13 cases, 40 of 40 on-purpose breaks caught (the relay's session note has them) |
| the analyses on a real-size input (one league season so far: 569 other players, 7,187 rows) | three runs of the built file's `recordJson` here took 149, 193 and 228 ms (Node v22.23.5, with three other jobs running). Counts and times only were printed |

**The break that survived, and the fix.** The case "a match with no whole team id is no final score" asserted only that the
points table was refused. With the team-id test removed, the same input was still refused one step later for another reason
(a club name meeting two provider team ids), so the case passed on broken code. It now asserts the reason and the match, and
tries four wrong ids (missing home, missing away, a fraction, text). The rerun caught it.

**A wording change made after the first run.** "no shot list on file for this match" was inexact: a stored copy without the
full-time mark is on file and is not read. It now says "no full-time shot list on file for this match". The built file, the
expected answers and the pin were regenerated, which is why the built file's sha256 begins `65571c66b18d` and no longer
`93821ddf3de1`.

## Not verified, not built

- **The done condition.** No deployed answer exists to compare. The commands are in the relay's session note
  (`outbox/cc-session-2027-01-02-player-plan-step-6.md` there).
- **The Worker's own time.** The plan's row "The route stays fast ... Time it again after step 6" is for after the release.
  The 149 to 228 ms above is this container, not the Worker.
- **The full break table.** 68 of its 3,034 entries were run here, and the anchors of all of them. The other entries were
  last run whole on a runner on 2027-01-01 (run 53187093146), before steps 5 and 6 added theirs.
- **Every input.** The answers are compared on the saved matches and on 40 made-up players. Nothing here says the two
  copies agree on an input outside those.
- **Last season.** The record reads this season's rows of each competition. Last season's rows are stored and counted in
  the answer (`reads.left_out.earlier_seasons`), and no analysis reads them yet.

## Choices of mine that stand unless the owner overrules them

1. **This season only.** For each competition the season read is the one holding its latest match in the status table. The
   plan's "reads every competition and playoff match the player has there" is read as every competition of this season.
2. **One stored file is read.** The table holds no shot lines, so the last match's shot list comes from the stored full-time
   statistics file. No figure of the table is ever taken from a stored file, and the route does not read the team sheets and
   match events.
3. **The name is the caller's.** The tables hold no names. The route takes the name as a parameter, bounds it, and says in
   its answer that it is the caller's.
4. **The answers are tied, not the source.** See the safeguard section: identical bytes of three files, and identical
   answers on the saved matches, with the cross-repository comparison daily.
5. **The route's old answer is replaced, not kept beside the new one.** The first reader's object needs the team sheets,
   which the route no longer reads. It still feeds the writers' player notes until step 8 decides their source.

## What a release would do

Push the relay's commits (a Worker deploy follows, about 36 minutes by the plan's table), the identical contract lines to the
app, and this repository's commit. Then the done-read: one real player's live answer against the record the laboratory makes
from the same rows, and the route timed. Each of those needs the owner's yes.

## Added 2027-01-02 07:00 UTC: released, and the done condition read

**Step 6 is done.** The plan's condition: "Done when the live answer for that player equals the laboratory's record, and that test has
been seen to fail on purpose." Both hold: the second since 04:01 UTC (68 of 68 breaks here, 40 of 40 in the relay), the first as read
below.

**The release.** Owner, 2027-01-02 about 04:56 UTC: "Yes to all, for all". That was the reply to one question of mine that named five
things: bringing the relay's three newer record commits into my copy and pushing the relay's three step 6 commits (a Worker deploy
follows); pushing the contract copy to the app; pushing this repository's commit; pushing the record commits after the live comparison;
and one run of the full break table on a runner. Pushed 05:01 to 05:02 UTC: this repository `243376ad`; the relay `664a21241`,
`c877ef5cb`, `db2e7f09e`, on its `main` as the merge `041395477`; the app `6eb9a8ce`.

**The deploy (relay run 53251551913), and what I did without asking.**

| attempt | what happened |
|---|---|
| 1 | Started 05:01:56 UTC. The check "Layer 2d-score flags a pair only when it claims this game's final score, and the check can fail" started at 05:30:11 and was still running 24 minutes later. It had taken 161, 174 and 285 seconds in the three deploys before, and 255 seconds in the guards run on this same commit. I asked GitHub to cancel at 05:54:12; the job ended cancelled at 05:59:12. Its deploy step never ran. |
| 2 | Same run, same commit, started 05:59:34 UTC. That check took 279 seconds. All 250 steps passed; the deploy step ran 06:54:16 to 06:54:37; the job ended 06:55:15 and the run's verify job passed after it (19 of 19 steps, 06:55:42). |

The cancel and the second attempt were not asked for separately. I read them as a follow-up of the approved release (the same commit,
the same run) and when this was written the owner had not yet been told; it belongs in the first report after it. What stopped the first attempt is not established: a running job's log
cannot be read, and the cancelled attempt's log is not there to read (asked at 06:59 UTC: the job's log answers 404 and the attempt's
log archive is empty). A hang of this kind in the relay's check harnesses is the subject of the
relay's `docs/CC-CMD-2026-12-31-retired-harness-child-flag.md`, which is another session's work and was not changed. The second
attempt ran about 1.5 times slower than the green run before it over the same steps (2,023 seconds against 1,308 for the first 96).

**The done-read, 06:55 UTC.** One real player (id 528 in the provider's numbering), the player of steps 5 and 6.

| what was read | result |
|---|---|
| the store before the read (06:55:01) and after (06:55:35) | the same as when the laboratory's record was made: 238,466 player rows and 5,674 match statuses, both last written 04:30:07 UTC; his rows 57; 180 league matches |
| the live answer (06:55:13) | HTTP 200, schema `field.gio.player.v2`, status `ok`, the built file's mark `65571c66b18d`, `Cache-Control: public, max-age=300` |
| its record against the laboratory's, made from the same rows by the compiled analyses and by the built file | equal: 34 entries (13 change, 10 trend, 10 comparison, 1 match), byte-equal as text, sha256 begins `75432a66`; equal to the record committed at step 5 |
| what it says it read, against the laboratory side | equal when the laboratory side is given the full-time shot list the relay reads from its stored file (28 shots listed, 0 of them his); four lines differ, all about that list, when it is not |
| no name | 400, "name is required: the player tables hold no names" |
| an id that is not a number, and no id | 400 and 400 |
| a player with no rows | 404, status `no_rows` |

The comparison is one player on one day. It says the deployed route and the laboratory give one answer for his rows; the daily
sentinel and the per-change tests keep holding the two copies of the file to each other.

**Timed (the plan's row "The route stays fast").** 11 players of one match, each asked twice, 22 calls from this container: 0.52 to 1.15
seconds, median about 0.9 (first pass 0.54 to 1.15, second 0.52 to 1.07; every answer 200 and `ok`). Before step 6 the same kind of
reading gave 0.37 to 0.91. So the route is about 0.2 seconds slower at both ends. It now reads the league's rows for the comparison
(7,199 rows for this league and season), which the first reader did not. One match, one machine, one quarter hour.

**The full break table (run 53251695624).** 05:03:17 to 06:17:23 UTC, green. Its recorded baseline (`outbox/mutation-baseline-latest.json`,
written by the run at 06:17:08): scope full, 3,033 entries, none failing, 129 of 129 commands passed, 18 shards, the slowest 57.4 minutes
and the quickest 33.7. The anchors check here counted 3,034 entries at 04:01 UTC; the difference of one between the two commands was not
looked into. This closes the line "The full break table" under "Not verified, not built" above for the tree of `243376ad`.

**What that run cost other work.** It was started at 05:03 UTC, one minute after the three pushes. With its 18 jobs, the relay's deploy
and the relay's guards, 20 jobs were in progress at once (read 05:33 to 05:35 UTC), and later runs waited. 20 is, as far as I know, the
limit of GitHub's free plan for jobs at one time; that was not read from GitHub's documentation here, and the account's plan was not
read either. Measured on the relay's quarter-hour mirror runs, which are another session's and normally take 12 to 16 seconds:

| run | created | finished | took |
|---|---|---|---|
| NBA CDN shots mirror | 05:15:23 | 05:45:28 | 30 min 5 s |
| ESPN core API mirror | 05:15:23 | 05:25:16 | 9 min 53 s |
| NBA CDN shots mirror | 05:30:23 | 05:45:47 | 15 min 24 s |
| ESPN core API mirror | 05:30:23 | 05:42:57 | 12 min 34 s |
| both, from 05:45:23 on | | | under a minute again |

This repository's own `verify` run on the pushed commit took 43 minutes (05:02:33 to 05:45:41) with one of its jobs seen waiting for a
runner at 05:33 UTC, and the relay's deploy was slower as said above. Nothing failed for it; two mirror ticks ran late. The lesson for the next release: do not start the full table in the
same minutes as a relay deploy.

**One red run, not mine to re-run without a yes.** The relay's "CONTRACTS.md identity check" (run 53251551921) failed at 05:02:51 UTC:
it compares the relay's copy with the app's, and the relay's push landed seconds before the app's. The app's own check on the same
pair passed. The two files are identical now (read 06:59 UTC: one sha256 for both `main` branches); the red run stays red until someone runs it
again.

**Still true from the sections above.** Nothing reads the route yet: step 7 is its first consumer. The record reads this season only.
The five choices of mine stand unless the owner overrules them.
