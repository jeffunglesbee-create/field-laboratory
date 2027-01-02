# Player plan, step 5: the analyses on one player (laboratory, 2027-01-02 UTC)

Step 5 of `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`. Written 2027-01-02 01:30 UTC, before any real player's
stored rows were read. The build began with the restore commit `169bbd5c` (2027-01-01 23:48 UTC).

**State when this was written: built and checked here, committed locally, nothing pushed.** Step 5 has no push approval.
The plan's line stands: "Every push, runner run and database change needs your yes."

**State at 01:45 UTC: the real player's record is made and saved, also locally.** The rules went in first, as `dd52badb`
(01:31 UTC); his rows were read at 01:35 UTC; the record was made at 01:38 UTC. The section "The real player's record"
below was added then. Step 5's done condition is met in this checkout and nowhere else: nothing is on `main`.

**State at 02:01 UTC: approved for `main`.** The owner, 2027-01-02 01:51 UTC: "All step 5 pushes approved". This paragraph
was written before the push. The push and the runner's result on it are recorded at the end of this note when they are
read.

Why it was started without a separate word: the owner, 2027-01-01, about the wait before step 4: "A2, a misunderstanding
of 'do not start plan' the prerequisites were satisfied and this should never have been held." And, about 22:48 UTC the
same day: "Tell us when ready for step 5". My reading, not the owner's words: a step is built once the step before it
allows it; its pushes still wait for a yes.

## What was built

| file | what it is |
|---|---|
| `src/PlayerIntel.fs` (new, 1,532 lines) | the four analyses on one player's stored rows: change, direction, comparison, one match; the evidence test; JSON in and out |
| `src/Trend.fs` | the team trend, extended and reused: every order is tried for a run of 7 matches or fewer; the count is open to another analysis (`orders`); the cutoff is read in one place (`leftToChance`). The team arithmetic is unchanged |
| `src/Suite.fs` | 55 rows: 50 in the new player group, 5 more in the trend group |
| `scripts/player-intel-chance.mjs` (new) | 1,000 made-up players whose matches are chance alone, put to the three analyses; 50 made-up players with a real change |
| `scripts/player-intel-record.mjs` (new) | saves one player's record from an input file, after checking that a preseason match and an unmarked match added to the input change no entry |
| `scripts/mutation-check.mjs` | 74 new on-purpose breaks, and 2 older ones whose anchors the restore had left stale |
| `.github/workflows/verify.yml` | one step: both scripts' self-tests and the chance run |
| `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md` | the fourth analysis, and the third's paragraph on short runs corrected |

The restore itself (`169bbd5c`) brought back the cutoff setting and the many-measures rule from `e648fea8`, which
`427512ee` had taken out to wait for this step, as the plan's step 5 says to.

## Fixed before any player was looked at

These are constants of `src/PlayerIntel.fs` and are in this commit. During this build no real player's stored rows were
read; every check ran on made-up players.

- **Figures.** Change: 13 (minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, card,
  duel). Direction and comparison: the 10 counted per 90 minutes or per duel.
- **Windows.** Change: the last 5 matches against the ones before. Direction: every match in the order played.
  Comparison: the player's league matches against the other players in the same position and league.
- **Cutoff.** 1 arrangement in 60 for each analysis (the 1 in 20, split across three), with every figure of an analysis
  checked together: a figure passes only when at most 1 arrangement in 60 moves any figure as far as that one moved.
- **Smallest samples.** Change 9 matches, direction 5, comparison 450 league minutes and at least 10 others with 450.
- **Which matches.** League, cup and playoff. Preseason and friendlies left out; a match with nothing marked left out and
  listed.

**The real record's scope, also fixed now.**

- The player is BSD player 528, the one the laboratory has followed since 2026-12-26 through 24 Aston Villa matches
  (`data/bsd-player-528-season.json`, `data/PROVENANCE.md`). What had been seen of him before is what the second
  analysis and the relay's player reader show: appearances, starts, minutes, goals and cards. His stored measures
  (shots, xG, passes and the rest) were not read during this build.
- His rows: this season (2026-27), every competition the relay's player table holds for him. The kind of each match is
  read from its competition key; no word is passed for it.
- The comparison: the Premier League, against this season's rows of every other player in it.
- Opponents' strength, for the evidence test: each league opponent's points a match over this season's league matches
  that the player table holds, from the archive's scores (read 2027-01-02: 179 Premier League matches of this season
  have rows, and all 179 have a score in the archive). A cup opponent from outside that league gets none, and the
  opponents test then reads "not tested".
- Sendings-off: for each of his matches, whether any player row of that match, either side, carries a red card.
- The one match: the last match he came on in, with his shots from that match's shot map if the relay serves it.
- Whatever the record says is the record. Nothing above is changed after his rows are read; if something has to be,
  that is written down as a change made after looking.

## What was checked, and what each check showed

| check | result |
|---|---|
| Compile, no F# warning | exit 0, 0 warnings |
| Suite (`node build/VerifyMain.js`) | 799 of 799 rows hold |
| Chance run (`node scripts/player-intel-chance.mjs`), 01:22 to 01:24 UTC | 49 of 1,000 chance-only players given a claim (change 18, direction 20, comparison 12); the limit is 70. The change claimed for 50 of 50 players with a real one |
| The same run with the many-figures safeguard off (each figure judged on its own, still 1 in 60) | 334 of 1,000 given a claim (change 132, direction 141, comparison 134): the run fails, exit 1 |
| Chance script self-test | 8 of 8 cases |
| Record script self-test | 20 of 20 cases |
| On-purpose breaks, first run (58: the 56 then new and the 2 re-anchored), 00:54 to 01:16 UTC | 58 of 58 caught |
| On-purpose breaks of the record script (17) | 17 of 17 caught |
| On-purpose breaks of the one-match account after its last change (1 new, 3 re-run) | 4 of 4 caught |
| Break-table anchors | 2,963 of 2,966 checked, 0 stale |
| The commit hook's checks on the workflow step and the scripts | all exit 0 |

The safeguard-off figure comes from a copy compiled into a scratch folder with two edits (the change and comparison
judged each figure against its own distance; so did the direction), the source restored before the run and its hashes
compared. The break table holds three separate switches of the safeguard (`player-chance-run-without-the-safeguard`,
`player-chance-run-at-one-in-twenty`, `player-chance-run-with-the-trend-judged-alone`), and the harness saw the chance
run fail under each.

**Each kind of claim has a case that must not produce it** (suite rows, by their names):

- Change: "a gap that every arrangement of the same matches reaches is not said, and the count is given"; "eight
  matches are too few for a change whatever the numbers, and the answer says so"; "a rise that clears 1 in 60 on its own
  does not clear it when four more figures of the same matches are checked with it".
- Direction: "the same shot counts with no direction are left to chance, and the count is given"; "four matches are too
  few for a direction, and the answer says so"; "a figure per 90 minutes counts the minutes: shots that rise only as
  fast as the minutes have no direction".
- Comparison: "a gap that dealing the same matches out between players reaches is not said, and the count is given";
  "under 450 league minutes there is no comparison, and the answer says it is minutes that are short"; "fewer than ten
  others with the minutes are too few to compare with, and the answer says it is players that are short".
- One match: "a player who did not come on gets no account of the match"; "minutes that were not recorded make the
  account unavailable".

## Not verified, not built

- The real player's record was not in the first commit (`dd52badb`). It was made from that commit's rules afterwards and
  is described below.
- The 58-break run was made before the last change to the one-match account (a row that counts shots with none supplied
  from the shot map now says so). After that change the anchors, the suite and the four breaks that touch the account
  were run again; the other 54 source breaks were not.
- The laboratory's full break table was not run here (its anchor check counts 2,966 anchors); it runs on a runner, and
  a runner run needs a yes.
- The new workflow step ran on a runner after the push (see "After the push").
- The plan's simulation table (`outbox/player-intelligence-luck-2026-12-31.py`) was not re-run. Its rates and this
  run's are from different made-up models and are not the same measurement.
- No route, page or writer reads these answers (steps 6 to 8).

## The real player's record

Made at 01:38 UTC with `node scripts/player-intel-record.mjs --input <input> --out <record>`, on the build of `dd52badb`.

**What was read (01:35 UTC, read-only).** A count first, then three queries on the relay's archive database, each answer
saved whole: 7,464 player rows and 186 match lines. That is every Premier League row of this season (7,199 rows, 570
players, 180 matches) and every row of the 6 Champions League matches player 528 has a row in (265 rows). The match
lines are the status table joined to the archive's scores. The counts of the three answers equal the count query's. The
shot map of his last match was read from the relay's shot-map route at 01:38 UTC. The queries are written out in
`outbox/player-intel-real-input-2027-01-02.mjs`, the builder as it was run.

**Checks on what was read: 13, all pass.**

| check | result |
|---|---|
| no (match, player) twice; no match twice | 7,464 rows, 186 matches |
| every row's team is its side's team in the status table | 0 differ |
| every match has as many rows as the status table counts | 0 differ |
| every row's competition, season and date are its match's | 0 differ |
| the archive's home side is the provider's home side | 180 league matches, 20 provider team ids, 0 archive names meeting two ids |
| every league match has both scores | 180 of 180 |
| his rows are one a match, for one club | 18 rows |
| no unknown red card in any row of his matches | 0 |
| his shots in the shot map are the row's count | 0 and 0 |

Given one of the three answers only, the builder fails (a match with fewer rows than the status table counts). Run
twice, it wrote the same input (sha256 begins `ce3d3722e922`).

**One check failed on its first form.** It demanded one archive name for each provider team id and found 21 names for 20
ids. Cause: the archive spells one club two ways ("Man Utd" in 10 of these matches, "Man United" in 8). A match read the
wrong way round would show as a name meeting two ids, so the check now asks that: 0.

**The input.** 18 rows (12 league, 6 Champions League; first 2026-08-23, last 2026-12-21), 569 other players with 7,187
league rows, 0 shots. Opponents' points a match on the 12 league rows, from a table of 20 clubs over the 180 matches (17
to 19 played each). A sending-off marked in 2 of the 18 matches. The kind of each match came from its competition key.
The input holds the provider's rows and is not committed.

**The record: 34 entries.**

| analysis | entries | nothing notable | found |
|---|---|---|---|
| change (last 5 against the 13 before) | 13 | 13 | 0 |
| direction (18 matches) | 10 | 10 | 0 |
| comparison (12 league matches) | 10 | 9 | 1 |
| one match | 1 | | 1 (the account) |

Nothing was left out: every one of the 18 matches counts. The change had all 8,568 ways to choose 5 of 18 matches tried;
the direction sampled 10,000 orders; the comparison sampled 20,000 dealings of 12 of 2,194 player-matches, among 134
other players in his position with 450 league minutes or more.

**The check the plan asks for passed.** A preseason match and a match with nothing marked, added to his input with loud
numbers, changed no entry; both were listed as left out; marked as league matches the same two changed the record.

**The one comparison claim was recounted by a separate script** straight from the input (his position, his matches, his
sum and minutes, the number of others with 450 minutes, their sum and minutes, the player-matches, how many he stands
above and below, the rows it rests on): 8 of 8 numbers agree with the record.

**Where it is.** `outbox/player-intel-record-528-2027-01-02.json` (sha256 begins `09010f6c5c64`), in a local commit of
its own. It names one player and carries his figures, so whether it is published is the owner's call; until then this
note gives counts only.

**What the real record did not exercise.**

- No change and no direction was found, so the evidence test (opponents, role, sendings-off, minutes) never ran on a
  real finding. It has run on made-up ones only.
- His last match's shot map lists no shot of his and his row counts none, so the account carries no shot, and the new
  line for a row that counts shots with no map was not reached.
- The scope above says 179 league matches. The read found 180: the hourly pass of 01:30 UTC stored one more between the
  two reads. The scope is the matches the table holds, so nothing was changed after looking.
- The table changes every hour. The same queries later give a different input and a different hash.

## Choices of mine that stand unless the owner overrules them

1. The comparison says a player stands "above" or "below" the others in the same position. It does not call anything a
   strength or a weakness: more tackles is not better on its face.
2. Opponents count as alike within 0.25 points a match; a side with under 90 minutes leaves "too few minutes" standing;
   the comparison needs at least 10 others.
3. "Chances created" is not a stored measure, so it is not a figure.
4. Wide and central players are compared together. The stored rows carry no average position, and the plan allows
   saying "against all defenders".
5. A match the player was not in the squad for has no row and is not counted as a match.
6. A run of 7 matches or fewer has every order tried; a longer one is a sample of 10,000 from a fixed start.
7. "Changes no claim" in the plan's done condition is held to the stricter "changes no entry".

## A finding outside the step

While committing the plan's step 8 line (`fbb7b7ba`) from a linked git worktree, the commit hook's last check (the
banned-provider guard's self-test) wrote into the real repository: the shared configuration was left with `bare = true`
and the worktree's index had every tracked file staged as deleted. Cause, measured: in a linked worktree git hands the
hook an absolute `GIT_DIR`, and the self-test's own `git init` and `git add` in a temporary folder inherit it. The
self-test gave 42 of 42 without that variable and 40 of 42 with it. Nothing was committed there. Repaired the same
hour: the setting put back, the worktree removed, the main checkout's status read whole. The line was then committed
from a separate full clone, where the hook passed.

Not fixed: the guard itself, which is byte-identical in three repositories. Until it is, commits in these repositories
are not made from a linked worktree. Whether other self-tests in the hook do the same was not checked.

## The owner's approval, and the real player's record

The owner, 2027-01-02 01:51 UTC: "All step 5 pushes approved".

The record's commit (`c21ce7e4`) was made as held for the owner's word, because it names one player and carries his
figures, and this repository is public. The word came as quoted and covers all of the step's pushes, so the record goes
to `main` with the rest. My reading, not the owner's words: "all" includes that commit.

What was looked at first, with one command: the provider's own answers about the same player, 24 matches' team sheets
and incidents, have been in this repository since 2026-12-26 (`data/bsd-player-528-season.json`, commit `8265a8ac`).
The record adds figures worked out from the stored rows, and the plan's steps 6 and 7 serve and show those. What the
provider's terms allow is not mine to state.

## Head progression

`2f52764a` (origin, the step 4 release record), then `169bbd5c` (local: the restore), then `dd52badb` (local: the
analyses, their checks and records), then local commits for this note's second state with the builder, for the record
itself, and for this paragraph.

Origin's main has moved since (`fbb7b7ba`, the step 8 line, and two workflow commits). When a push is approved the local
commits are merged with it, not rebased: a rebase would change the hashes this note and the plan cite, and the time on
the commit that fixed the rules. At 01:47 UTC the merge was tried without touching the tree (`git merge-tree`): clean.

The order "rules first, rows second" rests on that local commit's own time (01:31 UTC) against the read (01:35 UTC).
Nothing could be pushed first, so no outside timestamp backs it.

At 02:00 UTC the five local commits were merged with origin's main as `68948294` (origin was at `da2d460b`), and the
approval section above was committed on top of the merge.

## What a push would cost

`verify` ran 13 to 19 minutes on each of its last six runs. The new step's chance run takes about 2 minutes here, so
expect a few minutes more on every run. The repository is public (read 2027-01-02 through the GitHub API).

## After the push

- Pushed to `main` at 02:05 UTC as `fb6bd6e3`: the five step commits, the merge `68948294` and the approval record. Read
  back from origin after the push: the same hash.
- `guards` run 53233444889 on it: success.
- `verify` run 53233444858 on it: success, 02:05 to 02:23 UTC (18 minutes; the six runs before it took 13 to 19). The
  new step, "Chance alone gets a player no claim, and matches that do not count change no record", passed there in 2
  minutes 3 seconds. So both scripts' self-tests and the chance run have now run on a runner.
- Still not run: the laboratory's full break table. Each of the 76 entries this step added or re-anchored was run here
  and caught (54 of them before the last change to the one-match account, as said above). Whether every older entry is
  still caught after this step's changes to `src/Trend.fs` and `src/Suite.fs` is what that run would show. It needs a
  runner and the owner's yes.

**A count corrected.** The record has 34 entries, not 35: 13 for the change, 10 for the direction, 10 for the comparison
(9 nothing notable, 1 found) and the one match's account. The table under "The real player's record" was right and the
line above it was not; I added the comparison's found entry twice. The same slip was in the plan's status block
(corrected with this note) and is in the message of commit `336f91ef`, which stays as it is. Counted again from the
committed record at 02:09 UTC.
