# CC-CMD 2026-12-14: Game Intelligence Object (`field.gio.v1`) vertical slice

**Status:** BUILT (local, ready for commit/push). Filed 2026-12-14 under `LAB-FIRST-A`.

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
