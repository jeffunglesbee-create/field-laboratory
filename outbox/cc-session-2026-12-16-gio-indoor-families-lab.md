# Session 2026-12-16: the lab follows the relay on `venue.indoor` (basketball and hockey only)

Rule 67 session doc, laboratory half. The relay half is `field-relay-nba` `outbox/cc-session-2026-12-16-gio-indoor-families.md`; the route's CC-CMD there is `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 12; this repository's CC-CMD is `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md` section 6. Owner decisions, 2026-12-16: "2. Keep for basketball and hockey. 3. Keep both while the parity runs."

**HEAD progression.** `b3a26fdc` to the commit that carries this file. **Commit and push:** pushed 2026-12-16 as `15507f21` on the owner's approval (one commit with the unavailable-players change; record corrected 2026-12-17); the relay change went out in the same push window because the parity compares this repository against the relay's `main`.

## 1. What changed

| file | change |
|---|---|
| `scripts/gio-lib.mjs` | `INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey']`; `INDOOR_SPORT_FAMILIES` (`nba`, `wnba`, `cbb` basketball; `nhl` hockey), a COPY of the relay's key-to-family table read from the relay's `V2_LEAGUES` at relay `b3f6aa1`; `indoorFamilyOfSport(sport)` (lower-cases the key); `assembleGio` takes `sportFamily = null` and serves `indoor` only for those families and only for a boolean `grass`; `fetchAndAssembleGio` passes `indoorFamilyOfSport(sport)`. Self-test: 28 scenarios PASS, with new ones for the gate and the table, and one for "an indoor family is necessary, not sufficient" (no summary, no venue block, no `grass` key, a non-boolean `grass`: null) |
| `scripts/check-gio-parity.mjs` | the relay's `sportFamilyOf` and `INDOOR_SURFACE_FAMILIES` are loaded; `labInputOf` passes `sportFamily`; cases for an NBA grass-true venue, two football (cfb) venues and two soccer venues with a boolean `grass`; 4 coverage floors; `compareIndoorFamilies` (the relay's `sportFamilyOf` over EVERY key of its own table, each also in capitals, family lists equal, a lab-only key fails, a table that serves nothing fails); the verdict line prints its denominator; lab and relay mutations; 2 self-test rows (the comparator, the summary line) |
| `scripts/mutation-check.mjs` | `gio-indoor-unknown-as-outdoor` and `gio-indoor-no-grass-key-as-outdoor`: anchor moved to the new full line (the old anchor text, which began `indoor: typeof`, no longer occurs in `gio-lib.mjs`: 0 matches) and each now keeps the gate so it tests only its own claim; 7 new entries (`gio-indoor-sport-gate-dropped`, `...-fail-open-without-a-family`, `...-served-for-football`, `...-hockey-family-dropped`, `...-nhl-key-dropped`, `...-football-key-added`, `...-sport-key-not-lower-cased`) |
| `scripts/probe-espn-summary-gio-fields.mjs` | `describe` passes `sportFamily: indoorFamilyOfSport(sport)` (the probe prints what the route would serve); P1 asks as `nba`; new row P12 (the sport reaches the assembler for `indoor`); a comment that said a venue without `grass` serves `indoor` false, stale since 2026-12-15, corrected |
| `.github/workflows/espn-summary-gio-fields-probe.yml` | the comment's row count, 11 to 12 |

## 2. A defect found on the way (separate fact, fixed in the same file)

Row P9 of the probe's self-test failed at `HEAD` before any edit of this session: `git archive HEAD scripts` into a scratch directory, `node scripts/probe-espn-summary-gio-fields.mjs --self-test` printed `FAIL P9 ...` and `(10 of 11 rows)`. Cause, read from `describe(body, 'epl')` against `describe(body, 'x')`: both give a draw share, because the lab's `computeImpliedWinProb` follows the draw PRICE, as the relay's does since 2026-12-15 (`gio-lib.mjs` comment at the function), and P9 still asserted that the sport slug decides it. The workflow `espn-summary-gio-fields-probe.yml` runs that self-test as its first step, so a dispatch would have failed there. P9 now asserts the current rule: a draw price gives a draw share for any of three sport keys, none gives none. It was not run on a runner.

## 3. Verified here

| claim | artifact |
|---|---|
| the lab assembler | `node scripts/gio-lib.mjs --self-test`: PASS, 28 scenarios |
| the parity against the relay's working tree | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba`: PASS, **155 of 155 cases** (nhl 72, soccer 74, nba 7, football 2), 9103 key paths, **40 of 40 coverage floors**, `identity.bsd` 248 of 248, `venue.indoor` family 62 of 62 over the relay's 31 keys (4 served) |
| the parity can fail | `--mutate`: **55 of 55** turned it red (42 of `gio-lib.mjs`, 13 of a copy of the relay's `gio-v1.js`). The first run caught 54: `indoor-fail-open-without-a-family` survived because no case had a null family beside a boolean `grass`; two soccer cases and a floor closed it, the mutation stayed |
| the parity's own engine | `--self-test`: PASS, 15 rows. Eight breaks of `compareIndoorFamilies` and `summarize` (drop the lab-extra-key check, the family-list check, the zero-served check, the capitals, the mismatch report, the thrown-error report, the summary line, the failure flag) each turned the self-test red |
| the table mutations | `node scripts/mutation-check.mjs --ids <the 9 gio-indoor ids> --build full`: first run 2 survivors (the two older entries: with the gate in place, nothing in the self-test asked a basketball or hockey game with no summary); 3 scenarios added, rerun 9 of 9 caught (`3/3 checks passed` for the two re-run, `8/10` before) |
| anchors | `node scripts/mutation-check.mjs --anchors`: `checked 2593 of 2596 mutation anchors; 0 stale` |
| the probe | `node scripts/probe-espn-summary-gio-fields.mjs --self-test`: PASS, 12 of 12; breaking the family pass-through two ways went red |
| NO-BDL-A | `npm run check:no-bdl`: `verdict: PASS: 0 hits` |
| the confidence gate, local | `node scripts/confidence.mjs`: the 15 rows before the mutation row all PASS (build with zero warnings, decoders, the corrupted fixture rejected, render checks, grouping, doc claims compiler-verified, harness, panel separation, day zone, workflow scripts, outbox pairing, pick decoders, tabs, pick'em, game state). The mutation row did not run: it is the full table of 2596 mutations and took 9184 s the last time it finished here, so I stopped my own run during its baseline phase after about seven minutes; no mutation had been applied (`.mutation-state` had no `active.json`; after it wound down, `--stranded` printed `0 hold a marker`, the tree held only the intended files) |

## 4. NOT verified (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the gate's mutation row and the full confidence score (20 points of 100 not scored locally) | the sandbox run does not finish in a session | the push, then `verify-full.yml` is dispatched on the pushed SHA (16 shards) | the ledger line it appends to `docs/confidence-log.jsonl` for that SHA has `total: 100` and its `full` job is green; read both before citing it |
| the parity against the DEPLOYED relay after the indoor change | the relay change is not deployed | the relay push deploys (`deploy.yml`), then `gio-parity.yml` is dispatched | the run's job log prints `check-gio-parity PASS` with `venue.indoor family agreed on 62 of 62` |
| an outdoor NHL game's `grass` value in ESPN | nothing probed it | a runner reads ESPN's summary for one | `gameInfo.venue.grass` for an outdoor NHL event id |
| `gio-breadth-sweep.yml` and `drift-sentinel.yml` on the new code | not dispatched since the change | the push | their run conclusions |
