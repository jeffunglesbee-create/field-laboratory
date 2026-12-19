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
| the record against the production route | the route is not deployed (relay push held) | the relay half is pushed and deployed | `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?limit=1"` answers `ok: true`; then dispatch `live-checks-record` with `date=2026-12-18` and `partial` false |
| two consecutive daily records whose per-label counts sum to the day's `live_check_records` count (the CC-CMD's done artifact) | the schedule has not run | two scheduled runs have committed `outbox/live-checks-by-sport-<date>.json` on consecutive dates | `node -e` summing `per_label[].rows` of each file against `SELECT COUNT(*) FROM live_check_records WHERE date='<date>'` on `field-archive` |
| the commit step's landing check on a real runner | the workflow has never run | the first dispatch | the run's last step prints no `FAIL: push did not land` and `git merge-base --is-ancestor` passes |
| the push | the owner's yes, one per push | the owner says yes | `git merge-base --is-ancestor HEAD origin/main` |

## Order of the pushes, when the owner says yes

1. Client `CONTRACTS.md` copy (the identity check compares the relay's and the client's `main` copies byte for byte).
2. Relay `main`, then its deploy and the curl above.
3. This repository.
