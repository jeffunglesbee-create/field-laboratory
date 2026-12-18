# Session 2026-12-18 (laboratory): the brief registry gets a case for `pre_game_overwritten`

Scope: `docs/CC-CMD-2026-12-18-brief-type-pre-game-overwritten.md`, filed the same day as the laboratory half of field-relay-nba
`docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md` ("Earlier days"). The owner's word for the build: "build the lab brief type case".

## Unblock, measured before building

The CC-CMD was blocked until `SELECT count(*) FROM briefs WHERE brief_type='pre_game_overwritten'` on `field-archive` is above 0. Read on
2026-12-18 through the Cloudflare D1 connector (read-only):

```
SELECT brief_type, count(*) AS n FROM briefs WHERE brief_type IN ('pre_game','pre_game_overwritten') GROUP BY brief_type
pre_game              1193
pre_game_overwritten  1468
```

1,468 is the relay's relabel (field-relay-nba `38a72bad` records it). The type is observed, which is the registry's standard for adding a case.

## Built

| file | change |
|---|---|
| `src/Journalism.fs` | `BriefType.PreGameOverwritten`, inserted before `Unmodelled`; `briefTypeName` -> `"pre_game_overwritten"`; `briefTypeOfString` maps the string back; `briefPhase` -> `NotPhased` |
| `scripts/journalism-check.mjs` | `'pre_game_overwritten'` in the `SEEN` literals; two new checks: it is modelled, distinct from `PreGame` and round-trips by name; its phase is `NotPhased` |
| `scripts/mutation-check.mjs` | three table entries, all `file: 'src/Journalism.fs'`, `expect: 'node scripts/journalism-check.mjs'` |

`git diff --stat`: 3 files, 70 insertions, 1 deletion. `grep -c PreGameOverwritten src/Journalism.fs` -> 4 (the CC-CMD asks for at least 3).

### Why `NotPhased` and not `AfterPlay`

The CC-CMD says `NotPhased` and the code says why. `src/Desk.fs` picks the first `AfterPlay` brief of a finished game and relies on there being exactly one
(the 199-game measurement in the comment above `briefPhase`). A damaged row's text is a recap's, so reading it as `AfterPlay` would make a second after-brief
for the same game and turn "prefer the after-brief" into a tie to break. `DuringPlay` is wrong too: the text reports a finished game.
`scripts/brief-phase-live-check.mjs` holds `DURING_PLAY` and `AFTER_PLAY` as literal sets and the new type is in neither, which is the intended answer; it needed no edit.

### Not touched

`data/brief-recency-corpus.json` stays as captured (CC-CMD item 4). Its 36 damaged `pre_game` rows are named in the CC-CMD (probe output `60 36`).

## Verification artifacts

`node scripts/journalism-check.mjs`, after `npm run build`, on the working tree (the registry lines, from the committed run's output):

```
PASS  every brief_type production actually writes is modelled (12 seen)
PASS  brief types round-trip through the registry
PASS  pre_game_overwritten is its own modelled type: not unknown, and not a pre_game
PASS  a pre_game_overwritten brief is unphased: not during play, not after play
PASS  an unknown brief_type is reported unmodelled, not guessed
33/33 checks passed
```

The set read by the registry check now has 12 types (`(12 seen)`) and the new literal is in it, so the check covers the type without a corpus recapture. I did not count the set before the change.

### Mutations (MUTATE-FIRST-A)

Written before the checks, each anchor asserted unique and applied by the harness. `node scripts/mutation-check.mjs --ids
pre-game-overwritten-read-as-pre-game,pre-game-overwritten-falls-to-unmodelled,pre-game-overwritten-phased-as-after-play`:

```
PASS  the unmutated tree passes every expectation
PASS  [pre-game-overwritten-read-as-pre-game] a pre_game_overwritten brief is not read back as a pre_game
PASS  [pre-game-overwritten-falls-to-unmodelled] pre_game_overwritten is a modelled brief type, not an unknown one
PASS  [pre-game-overwritten-phased-as-after-play] a pre_game_overwritten brief is unphased, not after play
4/4 checks passed
```

A PASS here means the mutant made `journalism-check.mjs` fail. Coverage: 3 of the 2,707 ids in the table (`node scripts/mutation-costs.mjs --check`: "the harness has 2707",
the three new ids cost the median 3.4 s, PASS). The six ids that touch `src/Journalism.fs` or expect `journalism-check.mjs` (the three existing plus these three) were also run
together: 6 records, 0 survived. `node scripts/mutation-check.mjs --anchors`: 2,705 of 2,708 checked, 0 stale; before this change it read 2,702 of 2,705, so the same 3 are unchecked and all three new anchors are checked.
`--stranded` is clean after each run.

## The local gate did not pass, and why

`npm run gate` on this tree, in this sandbox, earned 480 of 530 points (console output; the run's log line is not committed, because the gate also rewrites tracked artifacts and I restored them, so this record makes no score claim for the landing commit). Two rows failed:

| row (weight) | failing step | cause |
|---|---|---|
| grouping and date navigation pass (30) | `npm run check:nav`, "no page or console errors" | `net::ERR_TUNNEL_CONNECTION_FAILED`: the page fetches the relay, and this sandbox's proxy refuses `*.workers.dev` |
| breaking each invariant makes a check fail (20) | the mutation baseline | the baseline runs the same nav check first, so it fails for the same cause |

Measured on the unchanged tree (my changes stashed): `npm run check:nav` ends the same way, 24 PASS and 1 FAIL, on the same sub-check. The other output the gate printed in its failure text
(`drift-check --file test/malformed-nested.json` and a `curl http://localhost:8080/`) is identical on both trees: the first is the deliberately malformed fixture's report, the second returns rc 0 with a server up.

The lab's rule is "do not commit unless confidence >= 95; if something cannot run here, use a runner", and the header of `scripts/confidence.mjs` warns against pricing a missing five points as "the runner has not confirmed yet".
So the 91 is not carried into main on trust. It is taken to a runner first, on a throwaway `proof-*` branch (the convention of `docs/CC-CMD-2026-11-11-runner-apt-mirror-dns.md` item 5; `delete-branches.yml` removes it), and the commit to `main` is made only after the runner's result is read.

## Runner proof

Proof branch `proof-brief-type-pgo`, commit `3489cb0e`, on a `ccf62e70` base: the three code files above plus the first version of this record. The code files are byte-identical to what lands on `main`
(`git rev-parse :<file>` equal to `proof-brief-type-pgo:<file>` for all three, read before the commit). The landing commit differs from the proof commit only in this record and the CC-CMD's Status line.

| run | what | result |
|---|---|---|
| `verify` 50233014341 (dispatch on the proof branch) | every per-push guard | success: 7 jobs success, `weather-availability` skipped by its own condition; job `verify` 127 of 129 steps success, the other 2 are failure-only steps that correctly did not run (the screenshot keeper and the "Install Chromium did not succeed" notice). `Grouping and date-navigation checks`, `J-layer provenance, time anchoring, and the unexercised fallback` (`npm run check:journalism`) and `Source and outbox changed together, every commit` all success |
| `verify-full` 50234927629 (dispatch on the proof branch) | the confidence gate on a runner, with the mutation suite in 18 shards | success: job `full` and `mutation shard 1..18 of 18` all success |

The gate's own record for that run (written by the workflow, on the proof branch as `c2bcda00`, not copied to `main`): run id `3489cb0e5ada-040323967b98`, mode `full`, earned 530 of 530, total 100, `failing: []`, `skipped: []`, `notApplicable: []`, 2,582 s, 23 rows.
The mutation baseline it wrote (`3f431012`): scope `full`, 124 distinct expectations run for 2,707 mutations, 0 failing. The two rows that failed in this sandbox (grouping and date navigation, and the mutation row) passed on the runner.

Coverage, stated where it is read: the full gate was measured on the proof commit `3489cb0e`, not on the landing commit; they differ only in `outbox/` and `docs/`, which the gate's rows read as inputs but the three code files are the same bytes.
This record states no `Score:` line: the run's log line lives on the proof branch, and the weekly `verify-full` of 2026-12-21 06:00 UTC writes the first gate record for `main` after this change.
Landing commit: `f82f2884` on `main` (rebased onto `32a4862f`, the automatic cost-table refresh from the proof's `verify-full` run; the three code files are the same blobs as the proof branch's, read after the rebase).
`verify` 50241170955 success (8 jobs success) and `guards` 50241170797 success on `f82f2884`.
The proof branch was removed with `delete-branches.yml` run 50242873607 (success); `git ls-remote --heads origin` no longer lists `proof-brief-type-pgo`.

Not done here: the corpus `data/brief-recency-corpus.json` is not recaptured (CC-CMD item 4), so its 36 damaged `pre_game` rows keep their old label by design.
