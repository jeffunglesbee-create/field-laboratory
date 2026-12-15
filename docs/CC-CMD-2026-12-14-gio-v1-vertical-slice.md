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
