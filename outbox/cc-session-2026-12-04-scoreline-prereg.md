# Session 2026-12-04 — EPL Phase 2 Scoreline Model Pre-Registration (Step 2)

Committed `outbox/forecast-scoreline-prereg-2026-12-04.mjs` alone first (before reading any 2021-22, 2022-23, or 2023-24 match outcomes or fitting any constants).

- **Training set:** 2021-22 and 2022-23 EPL (760 matches, unspent).
- **Blind test set:** 2023-24 EPL (380 matches, unspent).
- **Model:** 5-parameter shrinkage Poisson scoreline model `(muH, muA, cAtt, cDef, m)` using pre-match standings `(Played, GF, GA)` only.
- **Pass lines:** S1 (W/D/L Brier z <= -2.0 vs base rate), S2 (scoreline NLL z <= -2.0 vs constant Poisson), S3 (early-season Brier < 0.6667), S4 (home-win calibration slope within 1.96 SE of 1.0), S5 (integrity & convergence).
