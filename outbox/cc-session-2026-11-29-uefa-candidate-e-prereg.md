# Session 2026-11-29: Candidate E (in-house multi-season ESPN Elo UEFA forecaster) pre-registration and tooling

Owner-approved pre-registration and tooling build in `field-laboratory` (branch `main`, direct commits, strict two-commit order).
Zero forward 2026-27 matches (dated `>= 2026-11-27`) were read, printed, or scored; all 144 forward league-phase matches remain completely unspent.

## Commit 1 — Pre-registered RULE file alone

- **File:** `outbox/forecast-candidate-e-uefa-2026-11-29.mjs`
- **`RULE_COMMIT`:** `753cb846b0ff8056b8120ad336109ae12f8e91a4`
- **`RULE block sha256`:** `229772fb325a347a65f9688b376d63338de9196f7cd2fe52147bde7d06a92624`
- **Specification fixed before any scoring:**
  - **Prior & Rating:** In-house multi-season ESPN Elo across all 6 UEFA slugs (`uefa.champions`, `uefa.europa`, `uefa.europa.conf`, `uefa.champions_qual`, `uefa.europa_qual`, `uefa.europa.conf_qual`), keyed strictly by ESPN `team.id`. Initial rating `1500.0`; season-boundary carry-over `R_new = 1500 + 0.85 * (R_old - 1500)` before `2023-24`, `2024-25`, `2025-26`, `2026-27`; expected score `E_h = 1 / (1 + 10 ^ (-(R_h - R_a + 50) / 400))`; `K = 20` main / `K = 15` qualifying; log-margin multiplier `M = 1 + 0.5 * ln(1 + |home_score - away_score|)`; updates applied strictly after predicting each match in `(date, Date.parse(start_time), Number(espn_event_id))` order.
  - **Outcome Map (3-way):** `d = (R_h - R_a) / 400 + home`, `pDraw = share`, `pHome = (1 - share) * logistic(d / scale)`, `pAway = 1 - pDraw - pHome`; deterministic MLE fitted strictly on the 2025-26 league-phase development set (`n = 396`), rounded to 2 decimals.
  - **Benchmark:** `BASE_RATE` computed deterministically from the 2025-26 league-phase development set (`n = 396`), frozen across all 144 forward forecasts.
  - **Blind Forward Test:** All 144 remaining 2026-27 league-phase matches (`date >= 2026-11-27`: 54 UCL + 54 UEL + 36 UECL), zero `K = 3` exclusions.
  - **Guards:** E1 paired one-sided `z <= -1.644853627` (alpha 0.05); E2 per-competition `z <= +1.0`; E3 home-win calibration slope within `1.96 * SE` of `1.0` (`SE > 0`, Newton convergence `< 1e-12` within 100 steps); E4 outcome-blind integrity evaluated first (`RULE_COMMIT` + RULE sha256, scoring sha256, `54 / 54 / 36 = 144` forward counts, 36 clubs on `8 / 8 / 6 = 396` total league-phase matches, 0 duplicates, 0 null scores, `STATUS_FULL_TIME`, frozen 252 matches matching `outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json`).
  - **Gate & Deadline:** Daily gate strictly `INERT`/`WAIT` until all 396 2026-27 league-phase matches are complete; deadline `2027-02-15` UTC (`NO VERDICT` if incomplete after deadline).

## Commit 2 — Tooling, independent implementation, checks, copy-based mutation harness, and daily gate

- `scripts/uefa-candidate-e-score.mjs`: pure pinned scoring module (rule block loader, Elo engine with season carry-over, dev-only MLE fitter, forward scorer, guards, verdict call).
- `scripts/uefa-candidate-e-independent.mjs`: minimal standalone implementation (imports only `node:fs` and `node:path`) implementing the exact Candidate E equations independently from the RULE text.
- `scripts/uefa-candidate-e-run.mjs`: CLI runner (`--mode gate`, `--mode integrity`, `--mode score`) pinning `RULE_COMMIT = 753cb846b0ff8056b8120ad336109ae12f8e91a4`.
- `scripts/check-uefa-candidate-e.mjs`: 35-check synthetic-season suite covering RULE hash, Elo carry-over, K-factors, log-margin multiplier, zero leakage, dev-only MLE & base rate, guards E1-E4, verdict/gate tables, and `1e-9` parity with `uefa-candidate-e-independent.mjs`.
- `scripts/mutate-uefa-candidate-e.mjs`: 10-mutant copy-based harness under `os.tmpdir()` passing all 7 clauses of `scripts/mutate-copy-check.mjs --only uefa-candidate-e` (9/9, no exemption required).
- `.github/workflows/uefa-candidate-e-gate.yml`: daily scheduled (`23 6 * * *`) + `workflow_dispatch` gate running checks, mutation harness, E4 integrity, and daily gate check (read-only, strictly `INERT`/`WAIT`).
