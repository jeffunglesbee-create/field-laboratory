# Player plan step 3, laboratory side: the daily check that stored matches have their player rows

Date: 2027-01-01 (UTC). Owner: "Read. Start step 3." Plan: `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, step 3.
Steps 4 to 9 stay held.

**State: built, not released.** Nothing of step 3 is pushed, deployed or run. The relay route this check reads is not
deployed, so the check cannot be green or red on live data yet: one read of the live relay during the build answered 403,
which the check reports as NOT VERIFIED and exit 1.

**State at 2027-01-01 15:05 UTC: released; the done condition is not met yet.** The section "Released 2027-01-01" at the end
is the record.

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

## Two readings in it are mine

- **Which matches count.** Every stored match of the 11 competitions, a day after the store last wrote it. The relay
  stores a match while it is in play (its `src/bsd-finalize.js` says so in its header), so a stored match is one that kicked
  off. The 95% is over those, not over the whole season: the store does not hold the whole season (MLS is stored from July).
  This is for the owner to confirm or overrule.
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

### What "seen to fail on purpose" has, and what it lacks

- It has: the check red on live data on a runner, for a missing pass; and red from the sandbox, for competitions under 95%.
- It lacks the artifact the "Unblock" table named, a runner run before the fill with every competition under 95%. The one
  runner run came before the pass's first record, so it printed no competition lines, and the read that shows them was
  made from the sandbox after the fill had begun.
- The scheduled run of 2027-01-02 13:20 is the first runner run that will print competition lines. It will be red.

### Not done

- The done condition. 342 stored matches had no full-time mark at 14:30. The relay's finishing pass marks about 10 an hour
  and the rows follow at 200 matches an hour, so every competition's line can be read against 95% in about a day and a half.
- The owner's ruling on what the 95% counts, and on early qualifying rounds ("Two readings in it are mine", and the plan).
- Two errors of mine in the release are listed in the relay's session doc.

