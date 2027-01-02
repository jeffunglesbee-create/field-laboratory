# The banned-provider guard reaches a named repository by its directory

Date: 2027-01-02 (UTC). Scope: `scripts/check-no-bdl.mjs` and its break harness `scripts/mutate-no-bdl.mjs`. The guard goes
byte for byte to field-relay-nba and jubilant-bassoon, which carry copies of it.

Owner, 2027-01-02: "Yes to all, for all", the reply to a two-part question of mine whose second part was this fix in the
laboratory, the relay and the app. Then: "All open decision pushes approved".

## What was wrong

First recorded in `outbox/cc-session-2027-01-02-player-plan-step-5.md` ("A finding outside the step"): the commit hook's
last check, this guard's self-test, run from a linked git worktree, left the real repository with `bare = true` and the
worktree's index with every tracked file staged as deleted.

Measured again today in scratch clones, with a hook that runs the self-test and then the guard and always exits 0:

| guard | where the commit was made | what git gave the hook | self-test | afterwards |
|---|---|---|---|---|
| before this change | linked worktree | `GIT_DIR` and `GIT_INDEX_FILE` | 40 of 42 (N23 and N31 red) | `core.bare` went from false to true; the commit held 3,161 files changed and 1,691,760 deletions |
| this change | main checkout | `GIT_INDEX_FILE`, no `GIT_DIR` | 46 of 46 | guard PASS |
| this change | linked worktree | `GIT_DIR` and `GIT_INDEX_FILE` | 46 of 46 | `core.bare` false; the commit held the 1 file that was added; 0 changed paths in the worktree and in the main checkout |
| this change | linked worktree, `git commit -a` after deleting a tracked file | the same | 46 of 46 | the commit held the 1 deletion; the guard read the index being committed (unreadable 0) |

The first row's commit went through because the scratch hook exits 0 whatever the guard says. At the first sighting
nothing was committed.

Cause: git takes its repository from its environment before its directory. The self-test makes scratch repositories in a
temporary folder with `git init` and `git add -A`, and both commands inherited the hook's `GIT_DIR` and `GIT_INDEX_FILE`,
so they ran against the repository being committed.

## The change

1. A repository that is NAMED by its directory (`--root DIR`, a scratch repository of `--self-test`) is reached with every
   `GIT_*` variable removed. A scratch repository also takes no git configuration from outside it. This is the laboratory's
   existing rule for scratch repositories (`docs/CC-CMD-2026-11-03-gate-state-hazards.md`, row 17, where the same defect
   was fixed in the proof checker).
2. A run with no `--root` keeps the variables git gave it: the repository is the caller's own, and in a commit hook those
   variables say which index is being committed. Nothing changes for that run.

## Checked

| check | result |
|---|---|
| `node scripts/check-no-bdl.mjs --self-test` | 46 of 46 (was 42 of 42): four new cases, N43 to N46 |
| the four new cases on the old behaviour (the three places that pass the environment put back) | 43 of 46: N43, N44 and N46 red, N45 green (it holds the half that did not change) |
| `node scripts/mutate-no-bdl.mjs` | 73 of 73 (was 66 of 66): seven new entries, M63 to M69; 46 of 46 cases are the declared red set of at least one entry |
| `npm run check:no-bdl` on this repository | self-test 46 of 46, verdict PASS, 0 hits |
| a real commit hook in a scratch linked worktree | the table above |

Two things the harness changed in my first version. An existing entry, M52 (the command ignores `--root`), now also turns
N44 red, and its declared set says so. And the first harness run gave 71 of 73: two existing entries (an unreadable file
counted as scanned; the coverage line counting only what was scanned) also turned N45 red, because N45 read the scanned
count when its claim is only which index was read. N45 now reads the tracked count alone.

## Not verified

- The laboratory's own commit hook in a linked worktree. The hook run in scratch was a minimal one (the self-test, then
  the guard). So the working rule stays: commits in these repositories are not made from a linked worktree.
- The other self-tests the hook runs. By reading, not by running: `scripts/gate-ledger-step-check.mjs` and
  `scripts/delete-branches.mjs` make scratch repositories and name no removal of git's variables. Whether the hook runs
  them, and what they do in a linked worktree, was not measured.
- Windows. The scratch repositories' configuration is pointed at `/dev/null`, as the proof checker's already is.
- The relay's and the app's own hooks and workflows with the new copy: each is run there before its push.

## A choice that is mine (it stands unless the owner overrules it)

A run with no `--root` keeps git's variables, so a hook's guard reads the index being committed and not the repository's
resting index. Removing them everywhere would be one rule instead of two, and would change what the guard reads during
`git commit -a` and `git commit <path>`.

## Release

Pushes are approved by the owner's words above. Order: the laboratory, then the relay, then the app, so the three copies
are never ahead of where the guard is built. The relay push waits for the running deploy to end; the laboratory push waits
for the full break table run to commit its record.

## Gate

Run on this tree with this note, before the commit (every row except the full break table, which is named as not run):

```

22 of 23 rows passed (22 run, 0 failed, 0 not applicable, 1 not run: the full mutation table); 510 of 530 by weight (96%); 117s
```
