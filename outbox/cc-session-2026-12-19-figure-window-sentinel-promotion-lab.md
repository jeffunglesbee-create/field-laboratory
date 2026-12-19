# Session 2026-12-19 (laboratory): the figure-window ask moves from the sentinel's open list to its fatal list

Scope: `scripts/cc-cmd-followup.mjs` (the drift sentinel's executor) and its mutation entries in `scripts/mutation-check.mjs`, for the A3 stage 2 claim in
`docs/CC-CMD-2026-08-23-finality-dimension.md`. The owner's words: "Yes" to building the sentinel promotion locally with self-test rows and mutation entries,
push held. The covering CC-CMD is that one (BUILD-ON-A): no new CC-CMD was filed.

## Why this is more than moving an object between two arrays

The file says so itself (its LANDED header comment): an open ask that has not landed is someone else's backlog and never fails the run; a LANDED ask that
stops holding is fatal. So promotion changes what `false` means, and the three-state predicate has to be right for the fatal reading before the move.

The pre-promotion predicate (`figureWindowRecord`) returned `false` when `rows > 0` and `compared === 0`. As a fatal predicate that fails the sentinel on any
date whose rows are all of sports the record does not judge. Read live on 2026-12-19, `GET /quality/figure-window?date=2026-12-18`: 65 rows, 40 compared,
2 no_comparator, 23 sport_not_judged. A date of soccer and college football alone would be `rows` above 0 with `compared` 0. That is the defect the new
`null` state exists to remove, and it has its own self-test row and its own mutation.

## Premises tested (Rule 100), one command each

| premise | command | result |
|---|---|---|
| the route is live and the ask still reads LANDED | `node scripts/cc-cmd-followup.mjs` against the live relay | `LANDED ... figure-window-record`, probe `?date=2026-12-18` |
| the sentinel read it already | drift-sentinel run 50455108605 (2026-12-19T06:35Z), job log | `LANDED` line and `Move it to LANDED in this file` notice present |
| NHL rows without a comparator are common, so NHL cannot key a fatal reading | `?date=D&sport=NHL` for 2026-12-18 and 2026-12-19 | 12-18: 16 compared of 18; 12-19: 64 compared, 51 no_comparator of 115 |
| NBA rows without a comparator are not | `?date=D&sport=NBA` for the same dates | 12-18: 24 of 24; 12-19: 119 of 119; no_comparator 0 in both |
| the staged-verifier check still resolves the A3 STAGED tag after the move | read `scripts/staged-verifier-check.mjs` | it tests `registry.includes(id)` on the script text; the id is kept in the entry's `cmd` |

The NBA-only probe has two dates behind it (143 rows). What it gives up is stated in the predicate's comment and in the entry's note: a break that hits NHL
alone is not seen. The first NBA-free date and the first NHL-only date should be read by hand when they arrive.

## What was built

- `figureWindowHolds` replaces `figureWindowRecord`: `null` when `compared + no_comparator` is 0, `false` when the shape is wrong or judgeable rows have no comparator,
  `true` otherwise; all three counts must be numbers.
- The ASKS entry is removed and a LANDED entry added with `route` `?date=<yesterday UTC>&sport=NBA`, `landedOn` 2026-12-19, `landedIn` naming the one sentinel run
  and the local NBA reads, and a negative control (`rows` 12, `compared` 0, `no_comparator` 12).
- Self-test: the figure-window rows look the entry up in both lists; one asserts it is on the fatal list exactly once; one is the real 2026-12-18 NBA coverage
  object; one is the all-unjudged date (rows 9, compared 0, no_comparator 0) that must be `null`; the string rows now cover all three counts. 71 of 71 checks pass.
- Mutations: 10 entries (the earlier 7, re-anchored, plus three: the all-unjudged guard, a `no_comparator` string, and the route dropping `&sport=NBA`).

## Verified, with the artifact

- `node scripts/cc-cmd-followup.mjs --self-test`: 71 of 71.
- `node scripts/mutation-check.mjs --anchors`: `checked 2715 of 2718 mutation anchors; 0 stale` (the 3 not checked are world mutations that carry no file anchor: `staleAnchors` skips an entry with no `file` or `find`, and these ten carry both).
- `node scripts/mutation-check.mjs --ids <the 10> --no-browser`: the unmutated tree passes and 10 of 10 mutations are caught, tree restored.
- `node scripts/cc-cmd-followup.mjs` against the live relay after the change: the entry reads `holds`, and the `LANDED` notice and `Move it to LANDED in this file` are gone.

## Not verified, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the file's criterion: a second distinct probe date read by the sentinel | the sentinel has read one date (2026-12-18, run 50455108605) | the 2026-12-20 run reads `?date=2026-12-19&sport=NBA` | that run's log shows `holds` for this entry, and no `REGRESSED` |
| a fatal reading on a date the predicate has not seen | there are two dates of data | the first NBA-free date and the first NHL-only date | read `?date=D&sport=NBA` and `&sport=NHL` by hand on that date and compare with the verdict |
| the push | the owner's yes | the owner says yes | `git merge-base --is-ancestor HEAD origin/main` |
