# Session 2026-12-16: GIO Phase 4, the lab's assembler brought level with the relay's

**Scope.** `field-laboratory` only. The relay (`field-relay-nba`, read at `4a9ab6c`, working tree clean) and the client were read, not changed.
**HEAD progression.** Lab `5f1b6598` (start) to this commit (end). **Push:** approved by the owner and pushed as `c034c9ec` (2026-12-16; at the time this paragraph was written the push was held and nothing had run on a runner). The deployed relay was read once from the sandbox (below), after the owner allowed the host.
**CC-CMD.** `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`, new section 5 (BUILD-ON-A: added there, not filed again). Its Status said "Nothing is open"; section 5 says what this adds.
**Owner order.** "Yes, build Phase 4 locally" (2026-12-16), in answer to: bring `scripts/gio-lib.mjs` in line with `identity.bsd`, `provenance.groups` and `sources.bsd`/`sources.nhl`, committed straight to lab `main`.

## What this does NOT do

It does **not demote the second assembler** (CC-CMD section 4, item 2: "the relay as sole producer, `gio-lib.mjs` as the oracle ... Unblocked by: the owner's yes to demoting the second assembler"). That yes was not given. `gio-lib.mjs` stays a second producer, and this phase makes the two agree and fails when they stop agreeing. It does not port the NHL, BSD or twin-lookup **fetch** adapters: those need hosts (`api-web.nhle.com`, the BSD host) and the archive D1 the lab cannot reach. They are the relay's, and `assembleGio` takes their answers as inputs in the shape the relay's pure adapters return.

## Premises, each with the command that tried to refute it (Rule 100)

| premise | the one command | result |
|---|---|---|
| The lab's object is close to the relay's, so porting is a small edit | the delta probe: the relay's NHL object against the lab's, key paths and values | **Refuted.** Relay 66 key paths, lab 40; 26 relay-only paths; values differed wherever a non-ESPN source supplied one. The port is the whole assembly, not a patch. |
| `checkGio` (the shape checker the sweep and the live probe use) would catch a defect in the new fields | inject four defects into a good relay object and run it | **Refuted.** It returned `[]` for all four: blind to `identity`, `provenance.groups` and the adapter sources. It now names each (rule 7 and the `requireGroups` option). |
| The lab can port the NHL and BSD fetch adapters too | `curl` from the sandbox to those hosts and the D1 binding | Not reachable from the lab or the sandbox; the decision is assembly only, inputs passed in. |
| The new `checkGio` rules accept what the deployed relay really serves | one live read: `gio-breadth-sweep.mjs --live` from the sandbox (2026-12-16 01:06Z, 31 answered cells), then every stored body through `checkGio(..., { requireGroups: true })` | **Refuted, by 2 of 31.** The NBA and CBB pre games were rejected: `provenance.groups.linescores is not_applicable and there is a linescores value beside it`. The relay's slate serves `linescores: { away: [], home: [] }` for a game not started (`ls(arr)` returns `[]`, `src/index.js:1965`) and my `HAS.linescores` counted an empty list as a value. The relay was right, my rule was wrong, and the 149-case parity had no NBA pre game with that shape. Fixed (an empty list is no value), a legitimate variant and two defects added to the self-test, two mutation entries, one parity case and one floor. All 31 bodies are accepted after the fix. |
| The self-test of the parity checker still passed after the last edit | re-run it after the final edit | **Refuted, caught on the final re-run.** `compareCases` had gained a `checkGio` step after the self-test's last run, and the engine rows compare made-up objects that `checkGio` refuses. The step is now an explicit `{ validate }` option, the engine rows pass `validate: false`, and a new row proves the check inside `compareCases` can fail, naming the relay or the lab side (five deliberate breaks of it, five caught). |

## What was built (all in `field-laboratory`)

| file | change |
|---|---|
| `scripts/gio-lib.mjs` | `assembleGio` mirrors the relay's `assembleGioV1`: `identity`, `provenance.groups` (9 groups), `sources.nhl` and `sources.bsd` (only when the adapter was asked), the venue and city source ranks, conflict recording, the fold. `fetchAndAssembleGio` passes no adapter answers and explicit `summaryAttempted`/`briefAttempted`. Self-test 17 to **24** scenarios. |
| `scripts/check-gio-live.mjs` | `checkGio(gio, eventId, { requireGroups })`: `checkIdentity`, `checkSources`, `checkGroups` (state enum, ok implies a source, a state agrees with the value beside it, an upstream source must be ok, no invented zero injuries). CLI `--require-groups`. Self-test: 14 of 14 old defects named, **28 of 28 new**, 6 legitimate variants and 7 legitimate new objects accepted, old objects accepted by default and refused with `requireGroups`. |
| `scripts/check-gio-parity.mjs` (new) | Runs the relay's `assembleGioV1` and the lab's `assembleGio` on the same inputs and diffs every key path. 150 cases built from the relay's real fixtures and the lab's own capture (NHL 72, soccer 72, NBA 6), 36 coverage floors on the relay's own output, 32 built-in mutations (26 of `gio-lib.mjs`, 6 of a scratch copy of the relay's `gio-v1.js`), a 10-row self-test. Needs the relay's `src/` (`--relay-src`, default `../field-relay-nba` then `.relay-src`); with none it exits 2 and says it is not a pass. |
| `scripts/mutation-check.mjs` | 51 entries appended (27 `gio-level-*` on `gio-lib.mjs`, 24 `gio-check-*` on `check-gio-live.mjs`); the `    id: "` count went 1627 to 1678. |
| `.github/workflows/gio-parity.yml` (new) | Runs on a push to the three scripts or the workflow, and on dispatch: checks out the lab and the relay, self-tests, parity, `--mutate` (`set -o pipefail` before each `tee`). `contents: read`. |
| `.github/workflows/drift-sentinel.yml` | One step: the parity against the relay as it is each day, so a relay change that the lab has not followed is red within a day. |
| `.github/workflows/gio-live-probe.yml` | The check line gains `--require-groups` (the lab's own live output now carries groups). |

## Verification (artifacts, with coverage in the same line, Rule 91)

Run in the sandbox against the sibling relay checkout at `4a9ab6c`, after the final edit:

| claim | command | printed |
|---|---|---|
| lab assembler self-test | `node scripts/gio-lib.mjs --self-test` | `gio-lib self-test PASS (24 scenarios)` |
| shape checker self-test | `node scripts/check-gio-live.mjs --self-test` | `1 good object accepted, 14 of 14 broken objects rejected by name, 6 legitimate variants accepted, 4 non-objects rejected; ... 28 of 28 defects named, 7 legitimate objects accepted` |
| parity engine self-test | `node scripts/check-gio-parity.mjs --self-test` | `PASS (10 rows ...)` |
| the two assemblers agree | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba` | `compared 150 cases (nhl 72, soccer 72, nba 6), 8815 key paths of the relay's objects, 36 of 36 coverage floors met` / `returned the same object on 150 of 150 cases` |
| the parity can go red | `... --mutate` | `32 of 32 mutations turned the parity red over 150 cases (26 of scripts/gio-lib.mjs, 6 of a copy of the relay's src/gio-v1.js)` |
| lab mutation entries (Rule 90) | `node scripts/mutation-check.mjs --ids <the 49>`, then `--ids` for the two added after the live read | 48 of 49 caught on the first run plus a passing baseline; one SURVIVOR (`gio-check-identity-espn-unchecked`, needles too loose) fixed; the two identity entries re-run, 3 of 3 caught; the two linescores entries 3 of 3 (baseline and both) |
| the new rules against the deployed relay | `NODE_USE_ENV_PROXY=1 node scripts/gio-breadth-sweep.mjs --live`, then `checkGio(body, undefined, { requireGroups: true })` over every stored body | **31 of 31 accepted** after the fix (2 rejected before it, above). Coverage: 31 answered cells of 93 (62 had no game in the window), 20 distinct `sport` values, states pre 8, live 3, final 20; every one of the 31 carries `identity` and `provenance.groups`; `sources.nhl` present in 3, `sources.bsd` in **0** (no soccer game needed the BSD fallback), groups: ok 205, unavailable 66, not_applicable 8. Read once at 2026-12-16T01:06Z; the sweep's own FAIL count (2) was the rule above, not the relay |
| door gates after the edits | `npm run check:workflows`, `check:mutation-anchors`, `check:script-orphans`, `check:import-purity`, `check:clean-source`, `check:no-bdl`, `check:citations`, `no-launch-check --pin-only` | `82/82`, `225/225`, `3/3`, `3/3`, `5/5`, 0 hits, PASS (budget 0), pin 79 |
| `--require-groups` on the CLI | `check-gio-live.mjs <lab object> --require-groups`, and an object without `identity`/`groups` with and without the flag | accepted; accepted by default; refused with `identity is missing`, `provenance.groups is missing` (exit 1) |

**Coverage, stated plainly.** The parity compares 150 cases, not every game: NHL 72 and soccer 72 from fixtures captured 2026-12-13 to 2026-12-15, and 6 NBA (one capture and five built from the relay's own rules). The live read is one moment on one day: no game of MLB, WNBA, AFL or tennis was in the window, `sources.bsd` was never present, and `live` was 3 cells. It says nothing about a state those captures did not hold (the NHL in-play shape is staged, below). The 35 floors name the contract's enumerations it must have exercised; each is met.

## NOT verified

1. **Nothing has run on a runner.** `gio-parity.yml`, the new drift-sentinel step and the `--require-groups` line in `gio-live-probe.yml` have never executed in Actions. The probe change is the one with a way to go red: it asserts the groups on the lab's output built from the live relay, and only its offline equivalents have passed: the parity (150 cases) and the one sandbox read of the deployed relay (31 of 31 bodies accepted under `requireGroups`). The probe's own object is built by `fetchAndAssembleGio`, which that read did not use.
2. **The runner sweep on the pushed code.** The sandbox read above used this working tree's rules; `gio-breadth-sweep.yml` has not been dispatched and the sweep itself still calls `checkGio` without `requireGroups` (a change to the sweep's own call is not made here: it would be a new decision about when an old relay's answer may fail the sweep).
3. **The confidence gate did not pass, so nothing is committed.** `node scripts/confidence.mjs` (full mode, `PW_USE_SYSTEM_CHROMIUM=1`, run from 01:10 UTC) scored **96/100, 510 of 530 points**, printed `1 FAILING ROW(S). Do not commit.`, and exited 1. 22 rows passed. The failing row is `breaking each invariant makes a check fail` (20 points): its full mutation table was still running at 9184 s, at the entry in position 239 of 2558 in the table's file order, and I ended it with SIGTERM (the harness restored `scripts/mutation-check.mjs` to its pre-run hash `1c5e570b9d047cf6…`, removed `.mutation-state` and its build driver; `--stranded` after: 0 hold a marker). That FAIL is a run I stopped, not a mutation that survived: no surviving mutation was reported. **Resolved afterwards, on a runner:** `verify-full.yml` run 49790894505 on the pushed `c034c9ec` finished `success` (17 of 17 jobs, 16 mutation shards), and the ledger line it appended to `docs/confidence-log.jsonl` for that SHA reads `total 100, earned 530 of 530, 3127 s` (read on `origin/main` 2026-12-16). So the full gate passed for this commit; the local 96 above was the sandbox's incomplete run, and the commit message's "NOT A PASS" was true when written and is superseded by this line. The gate's other output on that row (`ERR_TUNNEL_CONNECTION_FAILED`, `no malformed nested payloads`, two `curl` failures against `localhost:8080`) is the harness's own self-tests and render rows printing while it ran; I did not trace which of them, if any, bear on the verdict, and the refusals of `api.open-meteo.com` and `statsapi.mlb.com` appeared in the same run.
4. **What was run in place of the full table, and what it covers.** Every table entry that mutates a file this phase changed (`scripts/gio-lib.mjs`, `scripts/check-gio-live.mjs`, `.github/workflows/drift-sentinel.yml`, `.github/workflows/gio-live-probe.yml`, the CC-CMD) was run with `--ids`: the 51 new ones earlier (all caught after one fix) and the 60 older ones now (`61/61 checks passed`, baseline included, log `mutation-preexisting.log`): **111 of 111 caught**. A search of the other entries' `expect` commands for `gio-lib`, `check-gio-live`, `gio-parity` or `check-gio` found none. NOT covered: the 247 entries that mutate `scripts/mutation-check.mjs` itself (I appended entries to that file; `check:mutation-anchors` 225/225 says their anchors still match, which is a different question from whether they are caught), and every entry on a file this phase did not touch (about 2,350).

## The one measured difference between the lab's live path and the relay's route

Same two games read from both sides at 2026-12-16T01:09Z (the NBA 401910098 final of 2026-12-13 and the NBA 401910115 pre of 2026-12-15): `node scripts/gio-lib.mjs --live ... ` (the probe's own path, `fetchAndAssembleGio`) against `GET /v2/gio?sport=nba&date=...&event=...`, both 64 key paths, compared with `diffObjects` from `check-gio-parity.mjs`, then the lab's object through `check-gio-live.mjs --require-groups` (PASS for both).

| path | relay `/v2/gio` | lab `--live` | why |
|---|---|---|---|
| `provenance.assembledAt` | the request's time | the request's time | a clock, expected |
| `identity.bsd` | `not_applicable` | `not_attempted` | the relay's route sets it from `V2_LEAGUES[sport].bsdLeagueId` (`src/gio-v1.js:346-348`); `fetchAndAssembleGio` has no such list, so `identity` is the assembler's default |

**Closed the same day by Phase 4b (`outbox/cc-session-2026-12-16-gio-phase4b-bsd-keys.md`: the owner said "Yes, add the 14 BSD keys"); the table above is the measurement as it stood before it.**

Nothing else differs, in two games (one final, one pre, so one with the period scores and one with `not_applicable`). **It is a difference of the lab's route stand-in, not of `assembleGio`**: the parity (150 of 150) passes the same inputs to both assemblers. Premise checked before deciding not to fix it here (Rule 100): in the relay's `V2_LEAGUES` 14 of 31 sports carry a numeric `bsdLeagueId`, all 14 soccer; 18 sports are soccer, and 4 of those (`eflone`, `efltwo`, `efltrophy`, `facup`) carry none (parsed from `src/index.js` on 2026-12-16). So for a non-soccer sport the right value is always `not_applicable`, but for a soccer slug it depends on the relay's list, and no relay route serves that list (the `/v2/` routes are `games`, `gio` and the golf four). Setting `not_applicable` from a second copy of the list in the lab is the drift CC-CMD section 4, item 3 already names ("one soccer list", unblocked by the owner's yes on demoting the second assembler). I did not add it. Unblock: that decision, or the probe reading `GET /v2/gio` instead of assembling its own object. Verify: `node scripts/gio-lib.mjs --live ...` and `curl .../v2/gio?...` for a non-soccer game, `diffObjects` printing `provenance.assembledAt` alone.

## Environment note

The sandbox proxy refused `api-web.nhle.com` and `field-relay-nba.jeffunglesbee.workers.dev` (HTTP 403) when I checked that the lab could not reach them. The proxy asked for the two hosts to be allowed, I requested it through `update_environment`, and the owner approved it (environment `FIELD`, personal: `allowed_hosts` went from `www.courtlistener.com` to those two added). That is why the sandbox could read the deployed relay once. Node's built-in `fetch` ignores the proxy unless `NODE_USE_ENV_PROXY=1` is set (my first sweep run printed `HTTP 0 (network: fetch failed)` in every cell and `nothing was measured`: a harness reading of "no network", not of the relay). The runner remains the route for anything the record has to rest on.

## The slip, recorded

I ran `node scripts/mutation-check.mjs --help`. That command has no help flag, so it started the full table (the harness runs tree-mutating mutations; the figure of "about an hour and a half" I first wrote here had no measurement behind it: `docs/confidence-log.jsonl` records the gate's mutation row at 3012 to 5298 s in six earlier runs and 8941 s in a seventh, and 9184 s in the run below) while uncommitted edits were in the tree. I stopped it after about two minutes with `TaskStop`, and it was still in the baseline phase: `.mutation-state/run.json` existed, `active.json` did not, so no mutation had been applied. Checked after: no `mutation-check` process, `.mutation-state` gone, `node scripts/mutation-check.mjs --stranded` printed `0 hold a marker; 0 name a build driver a dead run left running`, and `git status` held only the intended files. The sole flags are `--ids`, `--stranded`, `--heal` and `--anchors`.

## STAGED, with unblock criteria (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| DONE 2026-12-16: the full mutation table and the gate's 20 points (run 49790894505, `total 100`, 530 of 530) | the sandbox run did not finish in 9184 s | the push, then `verify-full.yml` is dispatched (it runs weekly and on `workflow_dispatch`, not per push; 16 shards, `GATE_MUTATION_SHARDS=16`) | the ledger line the run appends to `docs/confidence-log.jsonl` for the pushed SHA has `total: 100`, and the run's `full` job is green; read both before citing it |
| DONE 2026-12-16 (run 49790819231, success): the runner proof of Phase 4 | the push was held | the owner approved the lab push | `gh api repos/jeffunglesbee-create/field-laboratory/actions/workflows/gio-parity.yml/runs` shows a run on the pushed SHA with `conclusion: success`; its artifact `gio-parity.txt` carries `150 of 150` and `32 of 32` |
| The runner sweep on the pushed code | the push | `gio-breadth-sweep.yml` is dispatched after the push | the committed `outbox/gio-breadth-sweep-<UTC>.json` has `summary.fail === 0`, and its `.txt` carries the matrix |
| The NHL in-play shape in the parity | no in-play NHL capture exists | `nhl-gio-fixture-capture.yml --when-live` runs during a live game | a committed live fixture; add a case family for it and re-run the parity |
| A live read of the BSD fallback itself | ESPN answers for every soccer game, so the fallback never fires on the normal path | the owner decides on a Worker-side switch that turns ESPN off for a read | stored in the relay's Phase 3 session doc, section 12 |

## Open owner decisions (not blocking this commit)

1. BSD `unavailable_players` as `injuriesCount`: the field exists, nothing reads it.
2. `venue.indoor` for football: a football venue gives no `grass` key to read.
3. Whether the lab's second assembler is demoted to an oracle (CC-CMD section 4, item 2). This phase does not. (The single soccer list and the `identity.bsd` difference it was said to decide were closed by Phase 4b, without the demotion: the list is a guarded copy.)
4. A Worker-side ESPN-off switch for a live BSD-fallback read (proposed, not built).

## Files

`scripts/gio-lib.mjs`, `scripts/check-gio-live.mjs`, `scripts/check-gio-parity.mjs`, `scripts/mutation-check.mjs`, `.github/workflows/gio-parity.yml`, `.github/workflows/drift-sentinel.yml`, `.github/workflows/gio-live-probe.yml`, `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`, this file.
