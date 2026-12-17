# Session 2026-12-16 (laboratory): the assembler mirrors the relay's per-side unavailable players

Rule 67 session doc. Relay record: `field-relay-nba` `outbox/cc-session-2026-12-16-gio-unavailable-players.md`; the CC-CMD is section 7 of `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`. **PUSHED 2026-12-16 as `15507f21`** (base `b3a26fdc`; one commit with the indoor-families change; `verify-full.yml` run 49904215669 green, ledger `total 100`; record corrected 2026-12-17).

## 1. What changed

| file | change |
|---|---|
| `scripts/gio-lib.mjs` | `assembleGio` takes `bsdLineups` (the shape the relay's `extractBsdUnavailable` returns); BSD first for `injuriesCount`, ESPN's count a stand-in (names and suspensions then null); `context.suspensionsCount`, `context.unavailablePlayers`; the injuries group's `source: "bsd"`, `lineupStatus` and `beta` together, or the lineups reason; `sources.bsd` whenever BSD was asked for the venue and/or the lineups; new self-test scenario "who is unavailable" |
| `scripts/check-gio-live.mjs` | `checkUnavailable(gio, fails, require)` called from `checkGio`: keys, together-or-null, shapes, the per-side recount of `injured` and `suspended`, `uncounted`, group source, lineup state and beta pair, the reason enumeration |
| `scripts/check-gio-parity.mjs` | `labInputOf` passes `bsdLineups`; the relay's `extractBsdUnavailable` is loaded from the relay checkout; 15 soccer cases (confirmed, predicted, BSD first, lineups lost, event mismatch, no entries, no key, odd entries, state absent, state `partial`, venue plus lineups, venue refused plus lineups, ESPN not attempted twice); the relay's fixture bodies are asserted byte-equal (sha256) to `data/lineups-*.json`; 17 floors; 14 lab and 9 relay mutations |
| `scripts/mutation-check.mjs` | 25 `gio-check-unavail-*` and 13 `gio-level-unavail-*` entries; 2 stale anchors re-anchored (`gio-level-injuries-unattempted-unavailable`, `gio-level-sources-bsd-always-ok`); a `SIDES` constant so two existing anchors stay unique |

## 2. Verified here

| claim | artifact |
|---|---|
| the assembler's self-test | `node scripts/gio-lib.mjs --self-test`: 29 scenarios PASS |
| the live-shape check can tell | `node scripts/check-gio-live.mjs --self-test`: 52 of 52 defects named, 14 legitimate objects accepted |
| parity with the relay | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba`: PASS 170 of 170 cases, 61 of 61 floors, `identity.bsd` 248 of 248, `venue.indoor` 62 of 62; `--self-test` 15 rows; `--mutate` **78 of 78** |
| the mutation table | `node scripts/mutation-check.mjs --anchors`: 0 stale (2631 of 2634 checked); `--ids` of the 38 new and 2 re-anchored entries: all PASS; `--stranded` clean |

Errors on the way, kept: the first `--mutate` of the parity caught 75 of 78 (one stale anchor, and two mutations nothing could catch because no case had BSD asked while ESPN's summary was not attempted; two cases were added); two existing mutation anchors went ambiguous when a second `for (const side of ['away','home'])` loop appeared (fixed with a `SIDES` constant).

## 3. NOT done (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the commit and push | the owner's approval and Rule "confidence >= 95" (the local gate scored below 95 for the held indoor commit; the gate and `verify-full.yml` were NOT run for these edits) | after the relay is pushed and deployed (the parity reads the relay's source) | `node scripts/confidence.mjs` and a `gate-run.yml` run (`outbox/.trigger-gate-run`), cited in the commit, or the rows named that were not run |
| `verify-full.yml` and `gio-parity.yml` on the pushed commit | the push | they run on it | both green on the commit's SHA |
| the orientation premise | the relay's probe has not been run | `bsd-unavailable-orientation-probe.yml` dispatched in the relay | see the relay session doc section 6 |
| the held indoor commit | the same approval | with this one | `outbox/cc-session-2026-12-16-gio-indoor-families-lab.md` |
