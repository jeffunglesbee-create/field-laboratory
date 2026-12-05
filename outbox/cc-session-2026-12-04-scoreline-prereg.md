# Session 2026-12-04 — EPL Phase 2 Scoreline Model Pre-Registration & Fit (Step 2)

## Pre-registration (committed alone first at `a7f05a0`)
- Rule: `outbox/forecast-scoreline-prereg-2026-12-04.mjs` (RULE block sha256 `02d91493ee0465842e65db026aa698a92413f8b0af0e55ad886054e766e25462`).
- Training set: `2021-22` (`fbdfd426…`) and `2022-23` (`8d09f0f9…`), 760 EPL matches (`mu0 = 1.417763…`).
- Blind test set: `2023-24` (`03e13eaf…`), 380 EPL matches (unspent).

## Fit & Single-Look Blind Result (`outbox/forecast-scoreline-result-2026-12-04.json`)
- **Fitted constants:** `muH = 0.487`, `muA = 0.255`, `cAtt = 0.811`, `cDef = 0.648`, `m = 3.937`.
- **S1 (W/D/L Brier, `Played >= 5`, `n = 329`):** `mean -0.0658`, `z = -4.96` (`<= -2.0`) — **PASS**
- **S2 (Scoreline NLL, all `n = 380`):** `mean -0.1386`, `z = -4.80` (`<= -2.0`) — **PASS**
- **S3 (Early-season Brier, `Played < 5`, `n = 51`):** `mean 0.5861` (`< 0.6667`) — **PASS**
- **S4 (Home-win calibration slope):** `1.242 ± 0.194` (within `1.96 * SE` of `1.0`) — **PASS**
- **S5 (Integrity & convergence):** `gradNorm = 3.74e-6`, no bound hit, all lambdas finite/positive — **PASS**
- **Verdict:** **`SHIP`**
