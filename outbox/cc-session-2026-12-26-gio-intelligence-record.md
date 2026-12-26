# GIO phases two and three: identity audit and the intelligence record (2026-12-26)

- Plan saved verbatim: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`.
- Audit: `docs/GIO-IDENTITY-LINKAGE-AUDIT-2026-12-26.md`.
- Record and contracts: `src/Intelligence.fs`, `docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`, `docs/GIO-INTELLIGENCE-PROOF.md`.

## What the record holds

A finding carries its subjects (with every provider id and how they were joined), the claim, the facts behind it with
their route, field and fetch time, the period, the method with its version, the number of observations and the limits.
`Measured` and `Inferred` are different claims: an inferred one cannot be written without at least one other
explanation, and reads as `Open n` until each has been ruled out by a named fact. A method that has seen fewer
observations than it needs answers `Insufficient`. Freshness is the oldest fetch time under the finding.

## Checked here

- Build: 0 F# warnings.
- `VerifyMain`: 631 of 631 (11 new rows, each with its counterexample).
- `proof-check --only GIO-INTELLIGENCE`: 11 of 11 (four violations refused by the compiler with the stated codes).
- Six `intelligence-` mutations, each run alone and caught.
- `mutation-check --anchors`: 0 stale, after re-anchoring `verify-panel-drops-a-group` on the new last group; that
  mutation run alone and caught.
- Gate rows other than the full mutation table, run one by one from `scripts/gate-checks.mjs` with the page served:
  22 of 22 held; the harness self-test passed and `known-survivor` was still reported.

## Not run here

The full mutation table (hours in one process); `verify-full.yml` does it on a runner after a push.

## Not verified

Nothing consumes the module yet. The first consumer is the change analysis on Chelsea v Aston Villa (2026-12-21,
BSD event 209689), which needs the full-time data: the stored copy of that match stops before full time
(field-relay-nba `outbox/bsd-stored-copy-2026-12-26.md`).
