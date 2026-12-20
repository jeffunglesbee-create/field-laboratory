# Session 2026-12-19 (laboratory): the daily per-label record of the relay's live-brief checks

Scope: task 3 of `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md`, the lab half. The owner's words: "Yes" to building the production feed locally with the push held.
The covering CC-CMD is that one (BUILD-ON-A): no new CC-CMD was filed. The relay half (a read-only route over `live_check_records`) is recorded in
`outbox/cc-session-2026-12-19-live-checks-feed-relay.md` in `field-relay-nba`.

## What was built

- `scripts/live-checks-record.mjs`: reads one UTC date of the relay's `GET /quality/live-checks` (pages of 200) and writes one new file,
  `outbox/live-checks-by-sport-<date>.json`, with `{ flag: 'wx' }`. It cannot overwrite a file: a second run of the same day reports "exists" and writes nothing.
  Per label it prints `rows`, `of` (the rows denominator), hits (retried-accepted plus refused), `hit_rate` and `refusal_rate` rounded to four places and `null`
  when the denominator is 0. Every non-clean row is kept in full, with its texts. A null sport label is its own entry, inside every total.
- Five cross-checks run before anything is written, and a day that fails any of them is NOT written (the run exits non-zero and names the check): the per-label
  rows sum to the day's rows; the outcomes sum to the rows; every row the relay counted was read; the relay's own grouping equals a recount from the rows; the
  relay's coverage did not move while the pages were read.
- A day that is not over is refused unless `--partial` is passed; a partial record carries `-partial-HHMMSSZ` in its name and `complete: false` in its body.
- `.github/workflows/live-checks-record.yml`: 07:51 UTC daily and on dispatch (inputs `date`, `partial`). GET requests only, to the owner's own Worker, about a
  minute of runner time (a checkout and Node, no build). Commit step modelled on `served-text-census.yml`: the shell expands the glob (`shopt -s nullglob`), "nothing
  new" exits 0, three pull-rebase-push attempts, then `merge-base --is-ancestor` decides whether the push landed.
- `verify.yml`: a step "The live-checks record can be made to fail" after the figure-window census step runs the self-test and the mutation harness.
- It is a separate workflow and not a step of `drift-sentinel.yml`: that job builds the decoders, and its inputs (`scripts/cc-cmd-followup.mjs`) are under the
  hold until the 2026-12-20 07:00Z sentinel read. The owner may fold the record into the sentinel afterwards.

## Verified, with the artifact

| claim | command | result |
|---|---|---|
| the record's logic holds on a designed day | `node scripts/live-checks-record.mjs --self-test` | 67 of 67 checks passed, including a must-fail control, a designed 9-row, 4-label day served by a fake relay, doctored days (each cross-check tripped by its own fault), the `recordDay` gates, and an older-day case |
| the self-test can fail | `node scripts/mutate-live-checks-record.mjs` | 65 of 65 mutations caught, positive control passes; one mutation exempted by name (a guard against a relay that answers `hasMore` with no rows would hang the harness, and the self-test covers that case directly) |
| a mutant that escaped was fixed, not explained | the mutation "the record is built for another day" was first NOT CAUGHT | an older-day `recordDay` test was added; 65 of 65 after |
| the workflow parses and has the steps | `python3 -c "yaml.safe_load(...)"` | triggers `schedule` + `workflow_dispatch`; steps checkout, setup-node, self-test, read and write, commit |
| the workflow audit is clean | `npm run check:workflows` | 82 of 82 checks passed |

## Not verified, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the record against the production route | MET 2026-12-20: the route is deployed (relay `96605e421`) and dispatch run `50599864133` read it | — | `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?limit=1"` answers `ok: true`; then dispatch `live-checks-record` with `date=2026-12-18` and `partial` false |
| two consecutive daily records whose per-label counts sum to the day's `live_check_records` count (the CC-CMD's done artifact) | one of two exists (2026-12-19, from a dispatch); the schedule had not run by 08:04Z | two scheduled runs have committed `outbox/live-checks-by-sport-<date>.json` on consecutive dates | `node -e` summing `per_label[].rows` of each file against `SELECT COUNT(*) FROM live_check_records WHERE date='<date>'` on `field-archive` |
| the commit step's landing check on a real runner | MET 2026-12-20: dispatch run `50599864133` printed `364084a..fa4c7e7  HEAD -> main` and no `FAIL` | — | the run's last step prints no `FAIL: push did not land` and `git merge-base --is-ancestor` passes |
| the push | MET 2026-12-20: pushed as `41403483` on the owner's yes | — | `git merge-base --is-ancestor HEAD origin/main` |

## Order of the pushes, when the owner says yes

1. Client `CONTRACTS.md` copy (the identity check compares the relay's and the client's `main` copies byte for byte).
2. Relay `main`, then its deploy and the curl above.
3. This repository.

## Read 2026-12-20: the first record, from a dispatch (the schedule had not run)

What was read, with the commands, on 2026-12-20 (UTC):

| claim | command | result |
|---|---|---|
| the cron fires at its time (the premise behind "first scheduled run 07:51 UTC") | `gh api repos/jeffunglesbee-create/field-laboratory/actions/workflows/live-checks-record.yml/runs` at 07:21Z, 07:54Z, 08:04Z | `total_count` 0 each time; the workflow `state` was `active` and had been on `main` since the push of 00:56Z |
| this repository's scheduled runs start on time | `gh api "repos/jeffunglesbee-create/field-laboratory/actions/runs?event=schedule&created=>=2026-12-19T00:00:00Z"` | `drift-sentinel` (crons `30 1 * * *` and `0 12 * * *`) ran at 06:35:03Z and 16:50:40Z on 12-19 and 06:43:31Z on 12-20, which is 5h05m, 4h50m and 5h13m after the cron time; `deploy` (cron `17 * * * *`) ran at 00:39, 06:24, 13:20, 18:31, 22:15 on 12-19 and 01:08, 06:31 on 12-20, not hourly. The premise is refuted for this repository; when the 07:51Z run will fire is not known |
| the dispatched run | owner: "Dispatch now please"; `gh api -X POST .../live-checks-record.yml/dispatches -f ref=main` with the default inputs (`date` empty = yesterday UTC, `partial` false) | run `50599864133`, 08:06Z, conclusion success; steps: set up, checkout, setup-node, the self-test (67 of 67, "the deliberately wrong expectation was refused"), the read and write, the commit, all `success` |
| the file landed | the commit step's log; `git ls-tree origin/main outbox/` | `364084a..fa4c7e7  HEAD -> main`; `outbox/live-checks-by-sport-2026-12-19.json` is on `origin/main` (commit `fa4c7e7e`, author FIELD CI) |
| the record's own five checks | the file's `checks` array | all five `ok: true`: per-label rows sum to the day's rows and the relay's total; the three outcomes sum in the coverage and in every label; every row was read; the relay's grouping equals a recount; the coverage did not move |
| the record equals the table | read-only D1 queries on `field-archive` (`cc49101c-0569-4d41-8e7a-be139cde4f26`): `SELECT date, COUNT(*), COUNT(DISTINCT brief_id), outcome sums, COUNT(DISTINCT sport) ... WHERE date IN ('2026-12-19','2026-12-20') GROUP BY date`, then `SELECT sport, COUNT(*) ... WHERE date='2026-12-19' GROUP BY sport` | 2026-12-19: 194 rows, 39 briefs, 190 clean, 3 retried-accepted, 1 refused, 11 labels, all equal to the file; the 11 per-label counts (Bundesliga 4, CFB 45, EFL Championship 3, EFL League One 3, EFL League Two 4, EPL 10, La Liga 11, NBA 26, NFL 16, NHL 60, Serie A 12) equal the file's `of` values and sum to 194. For 2026-12-20 the table held 94 rows over 4 labels at 08:06Z (a day not over; not recorded) |

The file's `coverage_line`: "read 194 of 194 rows for the UTC date 2026-12-19 in 1 page(s); 11 sport label(s); 39 distinct briefs; 190 clean, 3 retried-accepted, 1 refused; 4 hit row(s) kept in full below."

Not verified, with its unblock (Rule 74):

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the second consecutive daily record (2026-12-20) | that UTC day is not over (94 rows at 08:06Z) | 00:00Z on 2026-12-21 has passed and a run of `live-checks-record` (scheduled or dispatched, the owner's call) has committed it | `git ls-tree --name-only origin/main outbox/ \| grep live-checks-by-sport-2026-12-20`; then the same two D1 queries for `date='2026-12-20'` against the file's per-label rows |
| whether a record from a dispatch counts toward "two consecutive daily records ... after the scheduled run has run on two consecutive days" | the CC-CMD's wording says scheduled | the owner rules | the owner's words, recorded in the CC-CMD Status line |
| that the scheduled run fires and finds 2026-12-19 already recorded | the schedule has not fired | it fires (its time is unknown, see the table above) | the run's commit step prints `nothing new to commit: the day was already recorded` and exits 0 |

Nothing was written to D1 and no other workflow was dispatched. The push of this update is its own owner yes ("Yes", 2026-12-20, to committing the status-line update and pushing it to `main`).
