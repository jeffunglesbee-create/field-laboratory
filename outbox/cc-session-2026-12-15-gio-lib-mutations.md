# 2026-12-15 — `gio-lib.mjs`: Rule 90 mutation entries, and the defect they pointed at

**Done condition (set before building):** every behavior of `scripts/gio-lib.mjs` that a consumer of `field.gio.v1` relies on has a mutation entry that the self-test
catches, the self-test runs in `verify.yml`, and a runner run of `gio-live-probe` on the fixed head shows `context.brief` as a non-empty string for event 401910098.

## What was measured first

`gio-lib.mjs` had two self-test scenarios, no mutation entry, and no CI step (`grep gio-lib scripts/mutation-check.mjs .github/workflows/verify.yml` → 0 and 0).
33 entries were written BEFORE any test was changed (Rule 90: the mutation first). Run against the two-scenario self-test: **30 of 33 SURVIVED**
(record: `outbox/gio-mutation-before-2026-12-15.json`, 33 records, 30 `survived`; the three caught were `gio-ml-sides-swapped`, `gio-injuries-away-counted-as-home`,
`gio-summary-provenance-always-ok`). After the fix and the new self-test: `outbox/gio-mutation-after-2026-12-15.json`, 35 records, 35 `caught`, baseline failing 0. A check that has only ever passed had proven almost nothing.

## What the mutations led to

Writing the brief entries meant reading what `/context/game` serves, and the relay's source disagreed with the assembler (see
`outbox/cc-session-2026-12-15-gio-context-shape.md`): `archive.briefs` is not a key of that route. A runner capture of the deployed Worker confirmed it
(run 49509817319). That is a defect in `gio-lib.mjs`, found by the work this session was about, and it is fixed here.

## Changes

1. `scripts/gio-lib.mjs`: the brief is read from `archive.gameBriefs[0].brief_text`; the self-test is now async, 16 named scenarios (was 2), says WHICH scenario failed
   (`gio-lib self-test FAIL, scenario "<name>"` and exit 1), and drives `fetchAndAssembleGio` against a stubbed `globalThis.fetch` (URL asked, event pick, no
   summary without an event id, a context that fails outright or answers not ok, a slate without the game).
2. `scripts/mutation-check.mjs`: 35 `gio-*` entries (33 + `gio-brief-read-from-the-wrong-key`, `gio-brief-note-fallback-dropped`), each `expect: node scripts/gio-lib.mjs --self-test`.
3. `data/context-game-NBA_2026-12-13_e401910098.json`: the deployed relay's body, byte for byte (`cmp` against the outbox copy: identical).
4. `package.json` `check:gio` and a `verify.yml` step "The field.gio.v1 assembler and its live checker".
5. `.github/workflows/context-game-capture.yml`: the dispatch-only, one-GET probe that produced the capture.
6. `scripts/no-launch-check.mjs` and the `no-launch-check-pin-constant-stale` row of `mutation-check.mjs`: the new `verify.yml` step puts two commands on the browser-launch guard's list
   (`python3 scripts/check-browser-gate.py --plain-commands`: 77 to 79), and the pre-commit door refused the commit until the pin moved with the step that changed the list
   (`outbox/lab-verify-no-launch-pin-2026-12-09.md`, "The fix"; the pattern of `3bcfc6ae`). 15 literal lines and the dated comment moved; `--pin-only` says `the guard lists 79 command(s), the pinned 79`;
   `no-launch-check --self-test` 72/72; the pin row PASSES. NOT run here: the full real measurement of the 79 (it needs the build and a browser for its controls); `verify` runs it, and the two new
   commands start no browser (`gio-lib.mjs` and `check-gio-live.mjs` import `node:assert`, `node:fs`, `node:path`, `node:url` and nothing else).

## Verified here

- Baseline of the 35: unmutated self-test passes (`baseline failing: 0`).
- **35 of 35 CAUGHT** by `mutation-check --ids … --no-browser`, and each was also applied by hand to a copy and run, printing the scenario that failed. Each is caught by the
  scenario it belongs to (OTA entries by the OTA scenario, the three provenance defaults by the provenance scenario, the four fetch entries by the fetch scenarios, the two brief entries by the capture and note scenarios).
- `mutation-check --anchors`: `checked 2483 of 2486 mutation anchors; 0 stale`.
- `check:workflows` 82/82, `actionlint` clean on `verify.yml` and the new workflow.

## NOT verified here, stated

- **Stand-in shapes:** the ESPN summary stand-ins (`pickcenter`, `leaders`, `injuries`, `gameInfo`) are shaped as the assembler reads them, not captured. The
  live evidence shows venue, market, injuries and the season series read out of the real summary; `leaders` and the soccer draw price (`drawOdds.moneyLine`, `drawMoneyLine`)
  were not read from a capture. `computeImpliedWinProb`'s `?? pickcenter.drawMoneyLine` fallback is therefore NOT pinned by an entry: asserting a shape nobody probed would be Rule 100's mistake.
- `slateOk` is always `true` on the `fetchAndAssembleGio` path (a slate that did not answer has no games, which throws first), so `slate: slateOk ? … : …` is reachable only by calling
  `assembleGio` directly. It is covered there (`gio-slate-provenance-always-ok`). The fetch-path equivalent is an equivalent mutant and has no entry.
- The brief TYPE question (see the shape doc): open, the owner's.
- `check-gio-live.mjs` has no mutation entries of its own (its self-test rejects 5 broken objects by name). Not done here.

## Done condition: MET on the deployed relay (run 49511378358, head `181ec143`)

`outbox/gio-live-2026-12-13-401910098-20261215T094714Z.json` / `.txt`: `live exit: 0`, `check-gio-live PASS`, sources `{"slate":"ok","context":"ok","summary":"ok"}`, and
`context.brief` is a 510-character string equal to `archive.gameBriefs[0].brief_text` of the committed capture (the `game_brief`, "Boston closed it out at the line—Tatum and Hauser…").
Before: `context.brief: null` in `outbox/gio-live-2026-12-13-401910098-20261215T004501Z.json`, same game, same sources. Asserted by `node -e` against both files, not read by eye.
The assertion is "a non-empty string that is one of the capture's five stored briefs": a brief written after the capture (a later `night_owl`) would make a future run's `context.brief` differ from the capture's index 0.

## `check-gio-live.mjs`: the other half, closed (the item listed above as "not done here")

13 entries (`gio-check-*`, `expect: node scripts/check-gio-live.mjs --self-test`) written BEFORE the checker's self-test was changed. Against its five-case self-test:
**8 of 13 SURVIVED** (`outbox/gio-check-mutation-before-2026-12-15.json`): the summary-state check, the `provenance.sources` presence check, the away name, the legitimate `not_archived` context state,
the `not_archived` summary state, the no-event-asked rule, the non-object guard and the missing-competitors guard were all undefended; the five that were caught are the five cases it had.

The self-test now has ten broken objects (each rejected by name), four legitimate variants that must be ACCEPTED (a checker that rejects what the relay legitimately serves fails the probe for a reason the
relay did not give), and four non-objects. After: **13 of 13 CAUGHT**, baseline failing 0 (`outbox/gio-check-mutation-after-2026-12-15.json`); each applied by hand to a copy and run,
each fails on the case it belongs to (two of the thirteen fail by a TypeError on that case rather than by a named message: the mutant removed the guard the case exercises).

The checker still does not read `context.brief` (it "does NOT judge the content", by its own header): a `null` brief beside a context source of `ok` is not something it can call wrong, because a
game may have no stored brief. The live evidence file is where that is read, and the done-condition assertion above reads it.
