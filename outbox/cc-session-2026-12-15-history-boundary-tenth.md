# Session 2026-12-15: the laboratory's history row, and the tenth history-boundary move

**Task:** the owner's "Yes", answering "make the tenth boundary move (`177412ba/40` -> `d96b46c9/41`) and then fix the coupled mutation", itself asked after the owner's "What novel thinking saves the history and pushes past 95 score?". This entry is the record of the first half (the move). The second half, the mutation whose expectation runs the live history row, has its own entry when it lands.

## What was red (read from GitHub and from the commands, 2026-12-15)

| where | what failed | cause |
|---|---|---|
| `guards` on `4bc67403`, `b8276a6b`, `c477b5e4`, `2162ef77` and since `81a3a82d` | the one step "Source and outbox changed together, every commit" | `1c4d34b` added `scripts/big-balls-source-census.mjs` with no outbox entry |
| `verify` on `c477b5e4` (run 49475027174) | the same step, and only that one | the same commit (on `94e63c80` it also failed "Every gate row has teeth", which was this session's own clock read in `mutation-check.mjs`, fixed in `0800cbd1`) |
| `verify-full` run 49475943730 on `ff70bb8f` | 94/100: the same row (0 of 10), and "breaking each invariant makes a check fail" (0 of 20) | the mutation row failed on one fact: shard 14's unmutated baseline had one expectation already failing, `node scripts/run-row.mjs "every governed commit paired source with outbox"`, so `mutation-merge` voided its 153 results (0 survived). 21 of 23 rows passed |

The commit was pushed by the owner's identity (author and committer `jeffunglesbee-create`) at 2026-12-14 23:11:54 -0500. It is the same shape as `043673a`, absorbed by the ninth move on 2026-12-02.

## What was changed

- `docs/history-boundary.txt`: the boundary moved from `177412baf3a8aa2c08f76c4ed5ff7152abcde499 / 40` to `d96b46c912ee2d5b4c065f875e4b100cb521c5fd / 41`, with the written reason in the file (the tenth move). `d96b46c9` is the first commit after the violation (its only child) and itself clean: it adds `.github/workflows/big-balls-source-census.yml` and nothing under `src/` or `scripts/`.
- Not rewritten: history. Amending `1c4d34b` was the alternative; main is shared, and this session alone has pushed more than a dozen commits on top of it.
- Not touched: the rule, `history-check.mjs`, or any other file.

## The correction this move rests on (Rule 100)

An earlier answer in this session said that moving the boundary means "the history rule then no longer covers commits before that point". That was wrong, and the file's own code says so: `scripts/history-check.mjs` fails when the number of violations before the boundary is not the declared number. Shown, not read: with the new boundary, the declared count set to 40 fails with "the pre-rule violation count moved: 41, declared 40", and set to 42 fails with "41, declared 42". What the count does not do is name the 41; this file has never named them.

## What was verified before the commit (local, full clone, 4513 non-merge commits)

- `node scripts/history-check.mjs`: before, exit 1, "1 commit(s) changed source without an outbox entry: 1c4d34b"; after, exit 0, "predating the rule: 41 (declared 41)", "every governed commit changed source and outbox together". `--self-test` 11 of 11. `boundary-reachable-check.mjs`: "boundary d96b46c: reachable".
- Every offline step of `guards.yml` against the edited tree, 14 of 14 exit 0: check:secrets, check:no-bdl, check-no-literal-secret-writes, check:citations, check:history, boundary-reachable, check-script-orphans, cc-cmd-status, check:staged-verifier, check:confidence-record, check:gate-rows, check:rows, not-observable, check:workflows.
- Not run here: the full gate on the moved tree (the next `verify-full` is that). The mutation row will still read this commit's cousin: see Open.

## Open, named

- **The mutation row is still coupled to the live history row.** The entry at `scripts/mutation-check.mjs` (`history-boundary-...`, expectation `node scripts/run-row.mjs "every governed commit paired source with outbox"`) is the one that voided shard 14. With the boundary moved the history row is green, so it passes again; it will void a shard the next time any commit violates the rule. That is the second half of the owner's "Yes" and is built next.
- **Deploy.** `deploy.yml`'s last non-skipped run is 49445986248 (success, 2026-12-15 02:21 UTC); the four runs since are `skipped`. This session's commits touched `scripts/`, `.github/`, `docs/` and `outbox/` only. Whether the laboratory page is behind `main`, and whether those skips are the verify gate, were NOT established here and the manual `workflow_dispatch` of deploy was not run: it publishes, and is outside what the owner's "Yes" covered.
- **Why the guard did not stop `1c4d34b` before the push** is NOT established (not this session's commit, clone not read). Two owner commits to `scripts/` in thirteen days have both landed without the pairing.
