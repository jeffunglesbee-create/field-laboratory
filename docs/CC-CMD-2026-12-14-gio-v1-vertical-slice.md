# CC-CMD 2026-12-14: Game Intelligence Object (`field.gio.v1`) vertical slice

**Status:** BUILT and committed (`3390681d`, on `main`). Filed 2026-12-14 under `LAB-FIRST-A`. The `--live` run is wired to a runner (`.github/workflows/gio-live-probe.yml`, `scripts/check-gio-live.mjs`; `outbox/cc-session-2026-12-14-gio-live-runner.md`); **VERIFIED on the lab side 2026-12-15**: run 49431891677 produced `field.gio.v1` for event 401910098 with all three sources `ok`, and `check-gio-live` passes on the committed evidence (`668113a0`). **2026-12-15, correction:** that verification did not read `context.brief`, which was `null` on live beside a context source of `ok`: `gio-lib` read `archive.briefs`, a key `/context/game` does not serve (it serves `archive.gameBriefs`; run 49509817319, `outbox/cc-session-2026-12-15-gio-context-shape.md`). Fixed, with 35 Rule 90 mutation entries for `gio-lib.mjs` and a self-test of 16 scenarios in `verify.yml` (`outbox/cc-session-2026-12-15-gio-lib-mutations.md`). Open, not built: the owner's choice of how the client gets a `field.gio.v1`, and which brief type `context.brief` carries (`gameBriefs` mixes `game_brief`, `night_owl`, `game_recap`, `pre_game`, newest first).

**2026-12-15, the owner's answers:** (1) the brief's type is carried "besides the text" (`context.briefType`); (2) the client gets a `field.gio.v1` "from the relay". The relay already served one (`GET /v2/gio`, `field-relay-nba` `docs/CC-CMD-2026-12-14-v2-gio-route.md`, section 6 there): an earlier statement here that nothing served a `field.gio.v1` was wrong and was never probed. The relay route now reads briefs the way `/context/game` does and serves `briefType` (`135c502`); this assembler carries `briefType` too, and `check-gio-live` enforces it. Both are done 2026-12-15: the deployed route serves the 510-character `game_brief` with `briefType` (field-laboratory run 49525786640), and the client consumer is built and was read live against it (`jubilant-bassoon` `prototype-gio-check` run 49528694106, 8 of 8 rows); the record is `outbox/cc-session-2026-12-15-relay-gio-route.md`, "Done condition". The block is on the live site (owner's "yes"; `deploy-gate.yml` in `jubilant-bassoon` run 49559516398 `success`; the site's `/prototype.html` byte-identical to the repository's, run 49560762812). Nothing is open.

## 1. BUILD-ON-A Check
- Searched `docs/CC-CMD-*.md` in `field-laboratory` and `field-relay-nba` for `field.gio.v1` and `gio-lib.mjs`: no existing CC-CMD covers the canonical `GIO v1` assembler.
- `CONTRACTS.md` in `field-relay-nba` and `jubilant-bassoon` updated in sync (`Rule 86 / CONTRACT-READ-A`).

## 2. Scope & Ownership
- `field-laboratory/scripts/gio-lib.mjs`: pure factual/statistical `field.gio.v1` assembler (`assembleGio`, `fetchAndAssembleGio`, `computeImpliedWinProb`, `isOtaNetwork`) compliant with `ADR-002 / Rule F` (no proprietary watch-value or drama judgments) and `NO-BDL-A`.
- `field-relay-nba/CONTRACTS.md` & `jubilant-bassoon/CONTRACTS.md`: canonical `field.gio.v1` schema and explicit `provenance.sources` contract (`ok | not_archived | unavailable`).

## 3. Probe & Verification Commands
```bash
node scripts/gio-lib.mjs --self-test
node scripts/gio-lib.mjs --live --date 2026-12-13 --event 401910098
npm run check:no-bdl
```

## 4. Follow-up 2026-12-15: breadth (BUILT; the live run is the next step and is in this section's done condition)

**Why it belongs here (BUILD-ON-A).** Searched `docs/CC-CMD-*.md` in this repository and in `field-relay-nba` and `jubilant-bassoon` for `v2/gio`, `espnSport` and `breadth` by content on 2026-12-15: this CC-CMD, the relay's `docs/CC-CMD-2026-12-14-v2-gio-route.md` and the client's `docs/CC-CMD-2026-12-14-prototype-gio-and-baseline.md` are the ones that touch GIO, and none asks which sports the route serves. Rulings read first: the relay outbox `game-identity-resolver-discovery-2026-07-15.md` recommends against a game identity resolver unless a 4th or 5th independent id-format collision appears in production data, and requires any resolver to be write-time only. Nothing below builds a resolver or a read-time multi-format lookup.

**The premise, and the one command that tries to refute it.** Reading `field-relay-nba/src/gio-v1.js` (`handleV2GioRoute`): the ESPN summary is fetched only when `leagueCfg?.espnSport && leagueCfg?.espnLeague`, and in `V2_LEAGUES` (`src/index.js:1486-1594`, 31 slugs, extracted by script) only `nba`, `mlb`, `wnba`, `nfl`, `cfb` and `cbb` carry `espnSport`; `nhl` has no ESPN source. The archive row is read from `regular_season_games` only, so a game in `postseason_games` (344 rows, none with an `espn_event_id`, D1 read 2026-12-15) cannot be found. Both are readings of source. GIO has been read live for two games. The sweep asks the Worker.

**Built.** `scripts/gio-breadth-sweep-lib.mjs` (the sweep), `scripts/gio-breadth-sweep.mjs` (`--self-test`: 13 rows; `--mutate`: 11 mutants, each turning exactly its declared rows red, one declaration corrected after the first run because the mutant legitimately turned a thirteenth row red; `--live`), `.github/workflows/gio-breadth-sweep.yml` (dispatch only; self-test and mutation run before the live sweep). It reuses `checkGio` from `scripts/check-gio-live.mjs`, so the sweep and the single-game probe judge shape the same way. It prints `checked N of M cells`, with M = 31 sports x 3 states = 93, and a cell with no game in the window is `NONE`, a sport whose slate did not answer is `NO-SLATE`; neither leaves the denominator.

**Done condition (an artifact, not a deploy).** A run of `gio-breadth-sweep.yml` on `main` whose committed `outbox/gio-breadth-sweep-<UTC>.json` satisfies:
`node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.assert(d.rows.length===31 && d.summary.total===93 && d.summary.asked+d.summary.none+d.summary.noSlate===93)' outbox/gio-breadth-sweep-<UTC>.json`
and whose `.txt` carries the matrix. PASS in it means `checkGio`'s shape held; each answered cell carries its `provenance.sources` and richness beside the verdict.

**Not built, with what unblocks each (STAGED-GATE-A).** These follow from the owner's 2026-12-15 reading that the GIO pieces are largely complete and disparate (shape is already one shape: `assembleGioV1` and `assembleGio` emit the same 33 key paths, probed 2026-12-15; what differs is inputs, the definition of valid, constants and wiring):
1. One definition of valid: relay `check-gio-v1`, the sweep and the tonight fixture assert through `checkGio`. Unblocked by: this run's result (which sports answer what).
2. The relay as sole producer, this repository's `gio-lib.mjs` as the oracle, with a parity test on shared fixtures (none exists today). Unblocked by: the owner's yes to demoting the second assembler.
3. One soccer list (the relay's has 11 keys, `gio-lib.mjs:30` has 9). Unblocked by: item 2.
4. `field-tonight` `src/Gio.fs` aligned to the contract (it requires `id`, `sport`, `league` and `state` as strings; the relay emits `null` for any the slate lacks) and wired into a page (it is referenced only by the project include and one suite row). Unblocked by: the sweep showing which sports have a real object.
5. Postseason and old MLS rows have no ESPN event id in the archive (0 of 344; 416 of 754 MLS rows are keyed by BSD id). A fill belongs to the write path (`POST /archive/game`), is a Wave 2 question, and waits on the owner's decision against the 2026-07-15 recommendation above.
