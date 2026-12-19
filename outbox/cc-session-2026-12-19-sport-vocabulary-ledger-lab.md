# Session 2026-12-19: sport-specific vocabulary gets one document and a ledger (lab)

**Covering CC-CMD:** `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md`, filed this session. BUILD-ON-A was applied first: no open CC-CMD covered the ask, so it was filed (the owner's third message below says the absence should change), and it is linked from the two documents it touches instead of copying them.
**Owner words, in order:** "This is a larger recurring issue over sport specific vocabulary"; "Search docs on drive and repos for sport-vocabulary documents"; "Sounds like that should change, this is a part of compounding existing information to get better each time".
**Status:** BUILT AND PUSHED 2026-12-19 on the owner's yes. Documentation only. Nothing in the relay, the lab source or any workflow changed, so nothing is deployed and nothing here is observed in production.
**HEAD progression (lab):** the sentinel promotion `55de1d16` stays LOCAL, held for the 2026-12-20 07:00Z sentinel read (the owner's hold named that commit only). The three docs commits (the A1 record, the sport-dependence record, and this CC-CMD with its records) were rebuilt on `origin/main` without it and pushed on the owner's yes. Two positional conflicts in the finality CC-CMD, both beside the A3 line that `55de1d16` edited, were resolved by keeping origin's A3 line; the A2 bullet is byte-identical to the local one. After the read, `55de1d16` is replayed on top.

## What was built

| file | change |
|---|---|
| `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md` (new) | the five layers (labels, wrong-sport words, finish reading, display words, semantic classes) with their probed names; the four neighbours with Status, rulings and holds; a measured baseline over 21 labels; a sentence ledger of 8 rows with an append rule; five design rules drawn from existing rulings; a premises table; four tasks with done artifacts; the owner's open decisions |
| `docs/CC-CMD-2026-08-23-finality-dimension.md` | the A2 follow-on bullet points at the new document and one example in it is corrected (below) |
| `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md` | one BUILD-ON-A bullet added: `finishWord` and the finality reading need the same per-sport fact, "can a game end level" |

## Verified, and how

- The layer names and lines were read from source at relay `108b728db` (`SPORT_VOCAB_VIOLATIONS` six entries with 37, 25, 16, 15, 25 and 23 words; `finalityAgreement(text, isFinal)` at line 1230; `_WENTTOOT_*` at `src/index.js:8416`) and `detectSportClass` was run over all 26 stored labels: 26 of 26 classify, none to null.
- The baseline table was regenerated from the same 4,672-row pull and reproduces the figures recorded earlier.
- `node scripts/cc-cmd-status-check.mjs`: 5 of 5.
- The live refusal's two texts were read from `live_check_records` (1 refused of 44 checks: 43 clean).

## Found and corrected

1. **My own example was wrong.** The A2 follow-on bullet named the Golden State "fell to 14-13 overall" as a season record read as a result. Its source is a finished brief, where the phrase is this game's result. Removed and recorded in the CC-CMD.
2. **The stock cannot carry a per-sport table.** Six rows read (one per sport and evidence cell, lowest id, not random) fit recaps and earlier-game citations as much as live prose, and soccer alone runs from 1% to 75% across 19 labels. The earlier recommendation to build the table first rested on that stock; the CC-CMD now recommends the production feed first.
3. **A join that must not be repeated ad hoc.** `briefs.game_id = regular_season_games.espn_event_id` works but reads 36,105,151 rows for four results (28.5 s, no index on `espn_event_id`), and the next query was refused as overloaded (error 7429).
4. **A check that could not fail.** `game_id IN (SELECT game_id FROM regular_season_games)` returned 4,672 of 4,672 because the games table has no `game_id` column, so the inner name resolved to the outer table. Discarded; recorded as a Rule 90 case.

5. **The pre-commit hook run inside a linked worktree damaged shared state, and was repaired.** To push the docs commits without the held sentinel promotion, they were rebuilt on `origin/main` in a scratch linked worktree. The hook ran there on `git commit --amend` (its self-test reported 40 of 42, where the main tree reports 42 of 42), and afterwards (a) the repository's shared `.git/config` read `core.bare=true` (written 2026-12-19 18:57:16Z), so `git status` in the main tree refused with "must be run in a work tree", and (b) the scratch index held 2,921 staged deletions and one staged file `a.js`. Nothing was committed from that state. Measured after: the main tree's HEAD, refs and index (last written 17:50Z) were untouched and its status was clean; the only changed key was `core.bare`, restored to `false`. The scratch worktrees were removed and the corrections redone in the main tree, where the hook has run on every commit. **Not isolated:** which self-test wrote the config. Rule going forward: no hook run in a linked worktree. The weakness is in the lab's hook self-tests, which are not isolated from the git environment they inherit there.

## Not verified

The six May 2026 Drive documents beyond their excerpts; the second page of the Drive full-text query; whether any per-sport table lowers the false-positive share (nothing is built); anything about tennis or golf briefs.

## Open, in the CC-CMD

Tasks 2 to 4 each wait on the owner: the production feed route in the relay (a relay change, push and deploy, each with its own yes), the one-off timing split of the stock, and then the table. The sentinel promotion `55de1d16` waits on the 2026-12-20 07:00Z sentinel read and the owner's yes.
