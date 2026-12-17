# Session 2026-12-17: hockey `venue.indoor` from ESPN's scoreboard roof flag (laboratory half)

Rule 67 session doc. The relay half is field-relay-nba `outbox/cc-session-2026-12-17-hockey-roof-flag-relay.md` (local commit `7528f8f`, not pushed when this was written); the CC-CMD record is `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` section 6, open item 3, and the relay's `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 12 (amendment 2026-12-17). Starting HEAD of this stretch: `b8309f3a`; pulled to `aefaa19b` before the edits. Nothing here is pushed.

## 1. Why

Owner, 2026-12-17: "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors." A rink or an ice surface says nothing about a roof, so `grass === false` is retired for hockey. The measurement behind it is `outbox/espn-summary-gio-fields-20261217T005032Z.{txt,json}` (run 49945087546): ESPN's summary says `grass false` for the three outdoor NHL games, and ESPN's scoreboard venue carries a boolean `indoor` (arena true, loanDepot park true, Raymond James Stadium false, Rice-Eccles Stadium false). The owner's order for the build: "Yes, build it locally and hold the pushes".

This repository keeps its own assembler while the parity runs (relay CC-CMD section 12, item 3), so the rule is made twice and the parity holds the two together.

## 2. What was built (local, uncommitted until the commit that carries this doc)

| file | change |
|---|---|
| `scripts/gio-lib.mjs` | `INDOOR_SURFACE_FAMILIES = ['basketball']`; new `INDOOR_ROOF_FAMILIES = ['hockey']`; `assembleGio` takes `roof` (the relay's `fetchEspnRoof` answer, null when not asked) and serves hockey `indoor` only from a boolean `roof.indoor`, basketball from the surface as before, every other family null; `provenance.sources.scoreboard` (`ok` / `unavailable`) only when `roof.asked`; one new self-test scenario (30 scenarios), two rewritten |
| `scripts/check-gio-parity.mjs` | `loadRelay` exports the relay's `INDOOR_ROOF_FAMILIES`; `labInputOf` passes `roof`; 12 hockey cases (arena true, open-air false although the summary says grass false, roof beats a grass surface, no roof asked, six refusal reasons, a flag that is not a boolean, a game with no summary) and one basketball case handed a roof answer it must ignore; four coverage floors for the new states; `compareIndoorFamilies` compares each of the two family lists on its own, so a family moved from one list to the other is red although no key changes family; 16 mutation entries (13 new, 3 re-anchored); self-test rows updated (15 rows) |
| `scripts/check-gio-live.mjs` | `checkSources` reads `sources.scoreboard` beside `nhl` and `bsd`; one new broken-object row |
| `scripts/mutation-check.mjs` | four `gio-indoor-*` entries re-anchored on the new expression and claim; eight new entries (seven for the roof rule and the `scoreboard` source in `gio-lib.mjs`, one for `checkSources`) |
| `scripts/probe-espn-summary-gio-fields.mjs` | `describe(summary, sport, roof)` passes the roof answer; `run` builds it from each found game's own scoreboard venue flag (`roofOfScoreboard`), so the printed "the route would serve venue.indoor" is what the route now serves; P12, P17 and P18 rewritten so the printed value can only follow the scoreboard (summaries say `grass false` and `grass true`, the flags say true for one game and false for the other, and the output does not move with the surface); new row P20 (20 rows) |
| `.github/workflows/espn-summary-gio-fields-probe.yml` | the comment's row count, 19 to 20 |
| `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` | open item 3 records the ruling, the build and its unblock |

`fetchAndAssembleGio` does not ask the scoreboard: the relay's `/espn-summary` route accepts only `/sports/<x>/<y>/summary` paths (`espnSummaryAllowed` in the relay's `src/index.js`, read 2026-12-17), so no public relay route serves a scoreboard to it. A hockey game assembled there serves `indoor: null` with no `sources.scoreboard`, which is what the relay serves for a hockey game it did not ask the scoreboard about.

## 3. Verified here (2026-12-17, this container; every figure from a command run in this session)

| claim | artifact |
|---|---|
| the assembler's own scenarios pass | `node scripts/gio-lib.mjs --self-test`: PASS, 30 scenarios |
| the two assemblers agree, against the relay's working tree at `7528f8f` | `node scripts/check-gio-parity.mjs`: PASS, **183 of 183 cases** (12 hockey), 65 of 65 coverage floors, `identity.bsd` 248 of 248, `venue.indoor` family 62 of 62 comparisons over the relay's 31 keys (4 served) |
| the parity can fail | `node scripts/check-gio-parity.mjs --mutate`: **91 of 91** turned it red (66 on `gio-lib.mjs`, 25 on a copy of the relay's `gio-v1.js`). The first run was 90 of 91: `indoor-roof-any-value-is-a-flag` (a roof answer whose flag is the text `yes`) was NOT CAUGHT, because no case fed a non-boolean flag; one case was added and the second run is 91 of 91 |
| the parity's own rows | `node scripts/check-gio-parity.mjs --self-test`: PASS, 15 rows |
| the live checker | `node scripts/check-gio-live.mjs --self-test`: PASS, 14 of 14 broken objects rejected by name |
| the lab's mutation entries | `node scripts/mutation-check.mjs --ids <the 16 gio-indoor and sources-scoreboard ids> --no-browser`: 17 of 17 checks passed (every mutant caught, and the unmutated tree passes); the tree's `git diff` hash was the same before and after. `--ids gio-check-scoreboard-source-unchecked`: 2 of 2 |
| the probe | `node scripts/probe-espn-summary-gio-fields.mjs --self-test`: 20 of 20 rows; seven on-purpose breaks of the probe (describe drops the roof, run passes none, the reader drops it, the roof reader takes any value, inverts it, the report drops the flag, hockey reads the surface in `describe`) each turned a row red (scratch harness, not committed) |
| no BDL | `npm run check:no-bdl`: 0 hits |
| anchors | `npm run check:mutation-anchors`: 226 of 226 checks passed |

Coverage (Rule 91): the full `verify-full.yml` run, the F# build and the browser rows were NOT run here; only the checks in the table. They run on a runner after the push.

## 4. NOT verified (Rule 100)

- **The deployed behaviour of the relay change** (see the relay's session doc, section 4). The parity above compares the lab to the relay's working tree, not to the deployed Worker.
- **Order of pushes.** `gio-parity.yml` runs on a push that touches `scripts/gio-lib.mjs`, `scripts/check-gio-parity.mjs`, `scripts/check-gio-live.mjs` or itself, and checks out the relay's `main` (read from the workflow, 2026-12-17). A lab push before the relay push compares this change to the relay's old exports and goes red (the relay has no `INDOOR_ROOF_FAMILIES` there). A relay push before the lab push leaves the daily `drift-sentinel.yml` run red until the lab follows. The relay goes first (ATOMIC-A) and the lab follows at once.
- **The probe's live read.** The probe's `--live` was not run (the sandbox cannot reach ESPN); its next dispatch prints the new `scoreboard roof flag` column for the three outdoor games and the arena control reads null for hockey `indoor` (no scoreboard answer is passed for a target not found by discovery).
- **The client's copy of `CONTRACTS.md`** is synced in a separate local commit in jubilant-bassoon (Rule 86).
