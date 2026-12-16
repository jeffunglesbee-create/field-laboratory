# Session 2026-12-16: GIO Phase 4b, the 14 BSD-covered sport keys in the lab, held against the relay's route

**Scope.** `field-laboratory` only. The relay (`field-relay-nba`, fast-forwarded from `4a9ab6c` to `93833be`; the 21 commits between them touch only `outbox/`, read with `git diff --name-only 4a9ab6c origin/main | grep -vc '^outbox/'` = `0`) and the client were read, not changed.
**HEAD progression.** Lab `c034c9ec` (Phase 4, pushed; `gio-parity.yml` run 49790819231 success, `verify` run 49790819348 success; `verify-full.yml` run 49790894505 success, 17 of 17 jobs, ledger line for `c034c9ec` `total 100`, 530 of 530, 3127 s) to the commit that carries this file. **Commit and push:** approved by the owner ("Yes", 2026-12-16), pushed to `main` as `1ba29175`. **Runner results, read 2026-12-16:** `gio-parity.yml` run 49803874661 (push) success, its job log: 150 of 150 cases, 36 of 36 floors, `identity.bsd agreed on 248 of 248 comparisons`, 43 of 43 mutations turned the parity red; `verify` run 49803874666 success; `guards` run 49803874496 success; `verify-full.yml` run 49803948461 (dispatched on the pushed SHA) success, 17 of 17 jobs, ledger line 123 of `docs/confidence-log.jsonl` for `1ba29175`: mode `full`, `total` 100, 530 of 530, 3156 s, `dirty: true` (the Phase 4 line `c034c9ec` carries the same flag).
**CC-CMD.** `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` section 5, extended (BUILD-ON-A: added there, not filed again). Its record of the soccer lists is corrected there (below).
**Owner order.** "Yes, add the 14 BSD keys" (2026-12-16), in answer to: add the 14 BSD-covered soccer keys to the lab so `identity.bsd` matches the relay's route, or leave the difference recorded.

## What was built

| change | where |
|---|---|
| `BSD_COVERED_SPORTS`: the 14 keys of the relay's `V2_LEAGUES` with a numeric `bsdLeagueId` (frozen, a copy, its source and date named in the comment) | `scripts/gio-lib.mjs` |
| `bsdIdentityOf(sport, { contextOk, contextRow, briefAttempted })`: the route's rule, `not_applicable` / `not_attempted` / `lookup_failed` / `archive_stored` (digits only, with the id) / `none`, sport lower-cased as the route does | `scripts/gio-lib.mjs` |
| `identityOfSlate(g, bsd)`: the one definition of the default identity (it was written inline in `assembleGio`) | `scripts/gio-lib.mjs` |
| `fetchAndAssembleGio` passes `identity: identityOfSlate(slateGame, bsdIdentityOf(sport, { contextOk, contextRow: contextResp?.game, briefAttempted: true }))` | `scripts/gio-lib.mjs` |
| `leaguesOf`, `compareBsdIdentity`, `BSD_SCENARIOS` (8 archive states), `BSD_STATES`, `loadLabModule`; `loadRelay` returns the relay's `handleV2GioRoute` and its `V2_LEAGUES`; `summarize` prints and judges the part; `--mutate` runs it for every mutation | `scripts/check-gio-parity.mjs` |
| 8 lab mutations and 3 relay mutations for the comparison; 3 self-test rows; `summarize` takes the floors it judges (the self-test passes none, so the identity.bsd part can fail the run alone) | `scripts/check-gio-parity.mjs` |
| 27 table entries: 16 on `gio-lib.mjs` (list, rule, fetch path, default identity), 11 on the parity's engine | `scripts/mutation-check.mjs` |

**Why the lab reads the id and does not just say `not_attempted` for the 14.** `/context/game/{id}` serves the archive row, `bsd_event_id` included, so the lab can apply the relay's own rule instead of leaving the four states unknown. The relay's twin lookup and the NHL/BSD fetch adapters are still not ported, and the second assembler is still not demoted (CC-CMD section 4, item 2).

## Premises, each with the command that tried to refute it (Rule 100)

| premise | command | result |
|---|---|---|
| the public `/context/game` body carries the BSD id the relay's route reads | `GET /context/game/{id}` and `GET /v2/gio?sport=..&date=..&event=..` for the 13 BSD-covered games of the 2026-12-16 sweep, same moment, derive the state from the body, compare | 10 of 13 equal on the first read. The other 3 (`epl`, `mls`, `ucl`, the first three requests of the loop) had the relay answering `lookup_failed` with no id. Re-read 3 times each, all 9 reads `archive_stored` with the body's id. **13 of 13 equal.** Two games the relay calls `none` (one whose body has no `game`, one whose `game.bsd_event_id` is null) read `none` |
| the relay's route can be run with the archive stubbed and read its real rule | a scratch script importing `handleV2GioRoute` and the relay's `V2_LEAGUES` text, 8 cases | 4 states for `epl`, `not_applicable` for `nba` and `facup`, a non-digit id is `none`, a number is `archive_stored` as a string; 31 keys, 14 with `bsdLeagueId` (`epl mls ucl europa conference uclqual europaqual conferencequal eflchamp eflcup laliga seriea bundesliga ligue1`) |
| the relay's list is still the one I gave the owner | the same parse at `93833be` | the same 14 |
| the relay's `src/` did not move since `4a9ab6c` | `git diff --name-only 4a9ab6c origin/main \| grep -vc '^outbox/'` | `0` |
| CC-CMD section 4 item 3's "the relay's has 11 keys, `gio-lib.mjs:30` has 9" | read both | the relay's `BSD_SOCCER_SPORTS` (`src/bsd-game-join.js:29`, the archive's `sport` names) has 14 entries; `gio-lib.mjs` at `5f1b6598` has no soccer list (its line 30 is `const awayRaw = mlToProb(...)`). The claim does not match what was read; it is corrected in section 5. The two relay lists (14 archive names, 14 route keys) name the same leagues by my reading of them, not by a command |

## Verification (artifact, and coverage in the same line, Rule 91)

| what | command | result |
|---|---|---|
| the lab assembler | `node scripts/gio-lib.mjs --self-test` | `PASS (26 scenarios)` (24 before; `bsdIdentityOf` and the fetch path added) |
| the parity engine | `node scripts/check-gio-parity.mjs --self-test` | `PASS (13 rows ...)` (10 before) |
| the comparison against the relay's real route | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba` | 150 cases, 36 of 36 floors, and `identity.bsd: 248 comparisons ... over the relay's 31 sport keys (14 covered by BSD) and 8 archive states, 5 of 5 identity.bsd states seen`; `PASS ... identity.bsd agreed on 248 of 248 comparisons`. It passed on its first run, which proves nothing, so: |
| it fails on purpose | `node scripts/check-gio-parity.mjs --mutate --relay-src ../field-relay-nba` | **43 of 43 turned it red** (34 on `gio-lib.mjs`, 9 on a copy of the relay's `gio-v1.js`), 11 of them new, each one naming a comparison or the set of keys |
| the table entries | `node scripts/mutation-check.mjs --ids <the 96 entries on gio-lib.mjs and check-gio-parity.mjs>` | **first run 95 of 97, two SURVIVORS** (`gio-parity-summarize-ignores-bsd-failures`, `...-unseen`): my summarize row used a base with every floor unmet, so the verdict was FAIL whatever the identity.bsd part said. Fixed (injectable floors, a PASS case, a FAIL case for each); second run **97 of 97** |
| the anchors | `node scripts/mutation-check.mjs --anchors` | `checked 2586 of 2589 mutation anchors; 0 stale` (the 3 are not text anchors; the count was 2559 of 2562 before) |
| live, the lab against the relay | scratch script: for each of the 31 sweep games, `fetchAndAssembleGio` (sport, date, event, the relay's own `espnSummaryPath`) against `GET /v2/gio`, every key path diffed, `checkGio` with `requireGroups` on the lab's object | **13 of 13 BSD-covered games: the whole `identity` block identical** (`bsd`, `providerIds.bsd`). 18 other games: identical `identity.bsd` (`not_applicable`) |

**Coverage.** The comparison covers the 31 keys of the relay's table at `93833be` x 8 archive states, with the route's other inputs fixed (one slate game with an ESPN id, no NHL or BSD adapter, no ESPN host). The live read covers the games the sweep found in its window on 2026-12-16: 13 BSD-covered games (11 of the 14 keys; `uclqual`, `europaqual` and `conferencequal` had no game in the window) and 18 games of other sports.

## NOT verified

1. **Resolved after this section was first written** (commit `1ba29175`, runner results in the HEAD progression above). Still not observed: the daily `drift-sentinel.yml` step that carries the `identity.bsd` line has not yet run on a commit that contains it, and `gio-breadth-sweep.yml` was not dispatched (not approved). The `gio-parity` numbers above were read from the job log, not from the `gio-parity.txt` artifact.
2. **The lab's `lookup_failed` arm on a real `/context/game` failure** was never seen live. It is tested against the relay's own route with a failing archive stub (the parity), and in the self-test with a 500 and a thrown fetch.
3. **The `not_attempted` arm for a covered key** cannot occur on the lab's live path (`briefAttempted` is always true there); it is tested as a function and against the relay's route with no archive database.
4. **A covered game with no ESPN event id on the slate.** The relay reads the archive row by `espn_event_id`; the lab asks `/context/game` by the slate id, which may find a row the relay's route would not look for. No such game was in the sweep.
5. **Differences that are not `identity.bsd`, seen in the same live read** (5 of 31 games, none caused by this change, none investigated beyond the key paths): the 3 NHL games (`archiveId`, `espnEventId`, `identity.espn`, `venue.city`: the relay's twin lookup and native documents are not ported, the difference recorded in section 5), and 2 `eflcup` games (`market.provider`, `market.details`, `market.overUnder`, `venue.city`; odds move between two reads and I did not establish why `venue.city` differs).
6. **The relay answered `lookup_failed` on 3 of the first 13 reads and `archive_stored` on every later read** of the same games. I have no cause and did not look for one; it is the relay's honest label for a failed archive read, and a reader of its `identity.bsd` should know it occurs. Nothing was changed in the relay.

## Environment note

The sandbox reads the relay through the allow-listed host with `NODE_USE_ENV_PROXY=1` and `NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt` (recorded in the Phase 4 session doc). The relay's `index.js` is read by `leaguesOf`, which evaluates the `V2_LEAGUES` text as a bare expression with `new Function` (it sees globals, not the relay's module scope, so an identifier the relay defines elsewhere is a ReferenceError and the check fails by name). The parity already imports the relay's modules, so this asks no new trust of the checkout.

## STAGED, with unblock criteria (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| DONE 2026-12-16: commit and push of Phase 4b | the owner's separate approval | the owner said yes | `git merge-base --is-ancestor 1ba29175 origin/main` after the push |
| DONE 2026-12-16 (run 49803874661, job log): the runner proof of the identity.bsd comparison; the `drift-sentinel.yml` step is not yet seen | the push | `gio-parity.yml` runs on the pushed SHA | its log carries `identity.bsd agreed on 248 of 248 comparisons` and `43 of 43 mutations turned the parity red`; the daily `drift-sentinel.yml` step carries the first line |
| DONE 2026-12-16 (run 49803948461, ledger `total` 100, 530 of 530): the full confidence gate for this change | the push | `verify-full.yml` is dispatched on the pushed SHA (16 shards) | the ledger line it appends to `docs/confidence-log.jsonl` for that SHA has `total: 100`, and its `full` job is green |
| A game with no ESPN id in a covered sport, live | none in the sweep window | one appears (a competition the slate lists without an ESPN id) | the same scratch comparison; the lab's `identity.bsd` equals the relay's |

## Files

`scripts/gio-lib.mjs`, `scripts/check-gio-parity.mjs`, `scripts/mutation-check.mjs`, `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`, `outbox/cc-session-2026-12-16-gio-phase4-lab-mirror.md` (two lines pointing at the closure), this file.
