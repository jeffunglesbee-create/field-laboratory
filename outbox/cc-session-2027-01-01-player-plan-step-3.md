# Player plan step 3, laboratory side: the daily check that stored matches have their player rows

Date: 2027-01-01 (UTC). Owner: "Read. Start step 3." Plan: `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, step 3.
Steps 4 to 9 stay held.

**State: built, not released.** Nothing of step 3 is pushed, deployed or run. The relay route this check reads is not
deployed, so the check cannot be green or red on live data yet: one read of the live relay during the build answered 403,
which the check reports as NOT VERIFIED and exit 1.

**State at 2027-01-01 15:05 UTC: released; the done condition is not met yet.** The section "Released 2027-01-01" at the end
is the record.

**State at 2027-01-01 22:35 UTC: the done condition is met.** The section "The done condition, read back" at the end is the
record. The check itself still exits 1 for one match, which that section explains.

My reading of the owner's words, not the owner's words:

- "Read." answers the plan's row on the provider's terms ("you read them; not read or judged here | before 3"). It is recorded
  in that row as the owner's word. Nothing about what the terms allow is stated here.
- "Start step 3" is the yes to build step 3 and to record it. The plan says "Every push, runner run and database change needs
  your yes" and puts a review before step 3's release, so the push, the fill and the database rows are asked for.

## What was built here

| file | what it is |
|---|---|
| `scripts/player-rows-daily-check.mjs` | the plan's safeguard: "a daily check fails when a finished match has no player rows, so a key that stops working or a stalled pass shows up the next day". One file, no export. It reads one public route of the relay, `GET /quality/player-rows`, holds no secret and writes nothing |
| `.github/workflows/player-rows-daily.yml` | daily at 13:20 UTC and on request. Self-test, then every rule broken on purpose, then the live read with every match without rows listed |
| `.github/workflows/verify.yml` | one added step: the check's self-test and its on-purpose breaks, on made-up answers |
| `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md` | step 3's status, what was built, what differs from the plan's text and why, and the owner's "Read." on the terms row |

The relay side (the lane, the four tables, the runner for the backlog, the contract) is recorded in field-relay-nba
`outbox/cc-session-2027-01-01-player-plan-step-3.md`.

## What turns the check red

1. The route does not answer, or not in the contracted shape. NOT VERIFIED exits 1: a check that could not look has not
   seen green.
2. The relay's hourly pass is stalled: no record, or one older than three hours.
3. The pass reported an error, could not read its record of tries, or failed to write a match.
4. The provider refused the last pass outright (401, 402, 403, 429).
5. A stored match is still waiting (for its full-time copy, its files or its rows) more than 24 hours after the store last
   wrote it. It has no rows and no recorded reason. These are listed.
6. In a competition, fewer than 95% of stored matches have player rows.

Not red one by one: a match with a recorded reason (no full-time copy after 8 asks, files refused three times, rows refused
by the definition). These are listed and count against the 95%. Not red at all: a match under 24 hours in the store and
still waiting (left out of the count), a competition with nothing stored, rows written under an older definition (a note).

The first line of every run carries the counts and what was not judged: stored matches outside the 11 competitions (the
World Cup folder) and matches the store never captured.

## Two readings (the first was mine until the owner ruled on it on 2027-01-01)

- **Which matches count.** Every stored match of the 11 competitions, a day after the store last wrote it. The relay
  stores a match while it is in play (its `src/bsd-finalize.js` says so in its header), so a stored match is one that kicked
  off. The 95% is over those, not over the whole season: the store does not hold the whole season (MLS is stored from July).
  Ruled by the owner on 2027-01-01 at about 17:50 UTC: "Store". The question gave two readings, the matches the store
  holds or also the matches the store never captured, and named the first as my recommendation.
- **What "no player rows" means for one match.** A match with a recorded reason is listed and turns the check red only when
  the listed ones pass 5% of a competition. A match with no recorded reason turns it red after 24 hours.

## A defect in my own work, found before any commit

The first version counted only the matches that carry the relay's full-time mark, and printed the rest as "not finished",
never red. It passed 69 of 69 cases and 48 of 48 on-purpose breaks, because the cases were written to the same reading.

What it missed is the failure the plan's sentence names. The relay's finishing pass sets that mark, and it uses the same
provider key as the player pass. With a dead key the finishing pass is refused first, no new match is ever marked, the player
pass has nothing to ask and records no refusal, and its hourly record stays fresh. Every rule was green. Nothing else
watches the finishing pass: its check in the relay is an offline test.

Found by re-reading the relay's report of a stored match's state against the plan's sentence, not by a test. The check now
counts every stored match, and a match waiting for its full-time copy is red after 24 hours like any other waiting match.
Each try of the finishing pass rewrites the match's file, so a pass that is alive keeps a waiting match young, and a pass
that is refused does not. The case "25 hours and still no full-time copy asked for" fails on the old rule, and the old rule
is now one of the on-purpose breaks ("only matches with the full-time mark are counted").

## Checked

| check | result |
|---|---|
| `node scripts/player-rows-daily-check.mjs --self-test` | PASS, 73 of 73 cases: the rules on made-up answers, the printed result, the exit codes through child processes, the live path against a stand-in on this machine |
| `node scripts/player-rows-daily-check.mjs --mutate` | 53 of 53 breaks caught; each anchor occurs once above the dividing line; an unchanged copy passes |
| `node scripts/player-rows-daily-check.mjs` against the live relay | NOT VERIFIED, exit 1: the relay answered 403, the route is not deployed. One read-only request |
| the gate's rows in this container, on this change | 22 of 23 rows passed, 510 of 530 by weight (96%). Row 16, the full mutation table, was not run here: it does not finish in this container |

## Not shown

- **The check on live data.** Green, red, and the on-purpose red the plan asks for all wait for the relay's deploy. Before
  the fill, a live run will be red: the hourly pass files 10 matches an hour on its own, so almost no stored match has rows.
  That run is the plan's "seen to fail on purpose" on live data, and it is not done.
- **How long the check stays red after the release.** The relay's finishing pass had not yet written 448 of the 1,757
  stored matches at 2027-01-01 02:52 UTC (counted from a listing of the store), and it writes 10 an hour. The rows pass
  writes 200 matches an hour once the files are there. So the first days are red for a reason the check names.
- **Whether every competition can reach 95%.** 87 stored matches are from July, and 133 stored position lists are empty. If
  the provider has no full-time marker or no player numbers for early qualifying rounds, those matches end with a recorded
  reason and count against their competition. The fill will show it.
- **The laboratory's full mutation table on this change.** `verify-full.yml` runs it; this session did not.

## Unblock (step 3's done condition)

| what | blocked by | unblocked when | verify |
|---|---|---|---|
| the check red on purpose, on live data | the relay's deploy (the owner's yes) | the route answers 200 | a dispatch of `player-rows-daily` before the fill is red, every competition is under 95%, and its first line says how many stored matches have rows |
| the 95% read back, with the rest listed | the fill, the finishing pass's backlog, the rows pass | every competition's line is at 95% or more | a dispatch of `player-rows-daily` is green; `--list` prints every stored match without rows |

## Released 2027-01-01

The owner's answer to the question that named each action: "Yes you all, for all". I read it as the yes to every action
in that question, and that reading is mine. Times are UTC. The relay's side (the deploy, the fill, the first hourly pass,
the rows read back) is in field-relay-nba's session doc of the same name.

| what | when | result |
|---|---|---|
| this repository pushed | 13:39 | `f41e9da5`; verify run 53146296732 and guards run 53146296781 green |
| the daily check on a runner, once | 13:40:15 | run 53146322251, exit 1 |
| the same check, read from this session's sandbox with `--list` | 14:33:29 | exit 1 |
| the daily check on a runner, a second time, on the owner's yes | 17:53:59 | run 53176311078, exit 1 |

### The runner run

- Self-test 73 of 73 and 53 of 53 on-purpose breaks caught, in the same run as the live read.
- The live read: "0 of 0 stored matches have player rows, in 11 competitions" and `FAIL the hourly pass has left no
  readable record`. The relay's deploy had finished two minutes earlier and its hourly pass had not run yet. No competition
  lines were printed.

### The sandbox read, after the pass's first record (14:30:06)

"200 of 1529 stored matches have player rows, in 11 competitions; not counted yet: 229 stored under 24 hours ago and still
waiting; not judged: 49 stored matches outside those competitions".

| competition | stored | counted | with rows | share | |
|---|---|---|---|---|---|
| bundesliga | 125 | 105 | 17 | 16.2% | UNDER |
| conference | 36 | 36 | 36 | 100.0% | |
| eflchamp | 289 | 243 | 40 | 16.5% | UNDER |
| eflcup | 4 | 4 | 4 | 100.0% | |
| epl | 179 | 155 | 26 | 16.8% | UNDER |
| europa | 180 | 180 | 18 | 10.0% | UNDER |
| laliga | 172 | 147 | 20 | 13.6% | UNDER |
| ligue1 | 126 | 106 | 9 | 8.5% | UNDER |
| mls | 316 | 263 | 3 | 1.1% | UNDER |
| seriea | 160 | 137 | 20 | 14.6% | UNDER |
| ucl | 171 | 153 | 7 | 4.6% | UNDER |
| all | 1,758 | 1,529 | 200 | | |

It lists the 1,558 stored matches without rows, each with its state: 342 waiting for the full-time copy, 779 for their
files and 437 for their rows. No match had a recorded reason yet. The 779 is the pass's count at 14:30; the fill's last run
ended at 14:57 and left 10 matches to ask.

### The second runner run (17:53:59), with competition lines

The owner's words: "Yes, runner approved". The question asked for one run of the daily check on a runner before the rows
fill in, because the faster finishing pass may turn the scheduled run of 2027-01-02 green. Run 53176311078, on this
repository's `b6cf591b`, started by this session at 17:53:08; its job ran from 17:53:12 to 17:54:03.

- Self-test 73 of 73 and 53 of 53 on-purpose breaks caught, in the same run as the live read.
- The live read, exit 1: "800 of 1531 stored matches have player rows, in 11 competitions; not counted yet: 237 stored
  under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions". The relay's hourly
  record was of 17:30:07.
- It printed a FAIL line for each of 9 competitions under 95%, and one for 731 stored matches that have no player rows
  and no recorded reason more than 24 hours after the store last wrote them.

| competition | stored | counted | with rows | share | waiting for full time | for files | for rows | |
|---|---|---|---|---|---|---|---|---|
| bundesliga | 125 | 101 | 71 | 70.3% | 1 | 0 | 53 | UNDER |
| conference | 36 | 36 | 36 | 100.0% | 0 | 0 | 0 |  |
| eflchamp | 299 | 237 | 152 | 64.1% | 40 | 1 | 106 | UNDER |
| eflcup | 4 | 4 | 4 | 100.0% | 0 | 0 | 0 |  |
| epl | 179 | 155 | 102 | 65.8% | 12 | 0 | 65 | UNDER |
| europa | 180 | 180 | 58 | 32.2% | 72 | 0 | 50 | UNDER |
| laliga | 172 | 149 | 83 | 55.7% | 22 | 0 | 67 | UNDER |
| ligue1 | 126 | 106 | 63 | 59.4% | 10 | 0 | 53 | UNDER |
| mls | 316 | 273 | 87 | 31.9% | 92 | 0 | 137 | UNDER |
| seriea | 160 | 137 | 90 | 65.7% | 11 | 0 | 59 | UNDER |
| ucl | 171 | 153 | 54 | 35.3% | 63 | 0 | 54 | UNDER |
| all | 1,768 | 1,531 | 800 | | 323 | 1 | 644 | |

It lists the 968 stored matches without rows, each with its state: 323 waiting for the full-time copy, 1 for its files
and 644 for their rows. No match had a recorded reason.

### What "seen to fail on purpose" has, and what it lacks

- It has: the check red on live data on a runner, twice. At 13:40 for a pass that had left no record. At 17:53 for 9 of 11
  competitions under 95%, each printed with its line, and for 731 matches waiting past 24 hours. It was also red from the
  sandbox at 14:33.
- It lacks one part of the artifact the "Unblock" table named, a runner run before the fill with every competition under
  95%. The 17:53 run came after the fill and after four hourly passes, and two competitions were at 100% in it
  (conference 36 of 36, eflcup 4 of 4), as they were in the 14:33 read.
- The scheduled run of 2027-01-02 13:20 is the first scheduled runner run that will print competition lines. Whether it
  is red depends on the passes of the night before it.

### Not done

- The done condition. 342 stored matches had no full-time mark at 14:30, and the relay's finishing pass marked about 10 an
  hour. On the owner's order ("find the faster way to resolve the 342 matches") it takes up to 100 a run since the relay
  push of 17:30 (`81213c972`; not yet seen to run when this was written), so every competition's line is expected to be
  readable against 95% after the 22:30 run, not in a day and a half. The relay's session doc, last section, has the
  measurements and the limits. The check leaves a waiting match out of a competition's count for 24 hours after the
  store's last write, and each try of the finishing pass is such a write. So the read-back gives each competition's
  share over all its stored matches as well as the check's own share, and lists the rest.
- The owner's ruling on early qualifying rounds (the plan). What the 95% counts is ruled: "Store" (the section on the two
  readings).
- Two errors of mine in the release are listed in the relay's session doc.


## The done condition, read back (2027-01-01 22:35 UTC)

The plan: "Done when at least 95% of finished matches in each competition have player rows, read back, with the rest listed,
and the daily check has been seen to fail on purpose." The owner's ruling on what the 95% counts: "Store".

The read: `node scripts/player-rows-daily-check.mjs --list` from this session's sandbox, against the live relay, after the
relay's 22:30 run. Exit 1. Its output, whole:

```
player-rows-daily-check FAIL at 2027-01-01T22:35:31.352Z (live read of https://field-relay-nba.jeffunglesbee.workers.dev/quality/player-rows): 1765 of 1766 stored matches have player rows, in 11 competitions; not counted yet: 4 stored under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions; in no count: a match the store never captured; last season: NOT JUDGED (the relay's fill has left no record)
this season: FAIL; last season: NOT JUDGED
the relay's hourly record is of 2027-01-01T22:30:06.995Z; its table holds 1765 matches now: 1765 with rows (74357 player rows), 0 refused
                                                  with a recorded reason        waiting
competition   stored counted with-rows   share  no-full-time given-up refused  full-time files  rows under-24h
bundesliga       125     125       125  100.0%             0        0       0          0     0     0         0
conference        36      36        36  100.0%             0        0       0          0     0     0         0
eflchamp         300     299       298   99.7%             0        0       0          1     1     0         1
eflcup             4       4         4  100.0%             0        0       0          0     0     0         0
epl              180     179       179  100.0%             0        0       0          1     0     0         1
europa           180     180       180  100.0%             0        0       0          0     0     0         0
laliga           172     170       170  100.0%             0        0       0          2     0     0         2
ligue1           126     126       126  100.0%             0        0       0          0     0     0         0
mls              316     316       316  100.0%             0        0       0          0     0     0         0
seriea           160     160       160  100.0%             0        0       0          0     0     0         0
ucl              171     171       171  100.0%             0        0       0          0     0     0         0
every stored match without rows (5):
  eflchamp/214012  waiting-full-time  stored 2027-01-01T21:33:26.948Z
  eflchamp/214204  waiting-files  stored 2026-12-27T12:30:37.331Z  rows_empty
  epl/209720  waiting-full-time  stored 2027-01-01T21:50:33.278Z
  laliga/213523  waiting-full-time  stored 2027-01-01T19:32:24.073Z
  laliga/213528  waiting-full-time  stored 2027-01-01T19:33:33.789Z
FAIL 1 stored match(es) have no player rows and no recorded reason more than 24.0 hours after the store last wrote them: eflchamp/214204 (waiting-files, stored 2026-12-27T12:30:37.331Z)
```

- **The share.** Over all stored matches, the lowest competition is laliga at 170 of 172 (98.8%); over the matches the
  check counts, eflchamp at 298 of 299 (99.7%). All eleven: 1,765 of 1,770.
- **The rest, listed.** The five lines above. Four were played on 2027-01-01 and wait for the finishing pass's full-time
  copy. `eflchamp/214204` was stored on 2026-12-27 and the provider's answer for it holds no player rows.
- **Why the exit is still 1.** The one FAIL line: `eflchamp/214204` has no rows and no recorded reason more than 24 hours
  after the store last wrote it. The relay records a reason (`given-up`) after 3 refusals six hours apart; the status
  route does not show how many it has. That is the check's verdict on one match, and it is not the done condition.
  At the read of 21:35 the same line named 14 matches; 13 of them have rows now.
- **Last season.** "NOT JUDGED (the relay's fill has left no record)": step 4's deploy was still running at this read.
- **Seen to fail on purpose.** As the section "What "seen to fail on purpose" has, and what it lacks" says: red on a
  runner twice on live data, the second time with 9 of 11 competitions named. The runner run before the fill with every
  competition under 95% was never captured, and cannot be now.
- **Early qualifying rounds.** The open question does not change this count: every stored match of ucl, europa and
  conference has rows.
- **The earlier "Not done" section** is as it stood before this read.

Not shown: a scheduled runner run with competition lines (the first is 2027-01-02 13:20 UTC, and it judges last season
too); that the five matches get their rows or a recorded reason. The relay's session doc has the runs hour by hour.

