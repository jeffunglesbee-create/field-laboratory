# 2026-12-23 — step 2b, laboratory side

Relay record: field-relay-nba `outbox/cc-session-2026-12-23-gio-step2b-relay.md`. Contract: `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, section 6d.

## Changed

- `scripts/gio-lib.mjs`: mirrors the relay's `status`, `situation`, `scoring`, `scoreboard`, `teamLeaders` and three groups.
- `scripts/check-gio-live.mjs`: the group state `empty` (scoring only), the three groups, coherence rules for them, self-test cases.
- `scripts/check-gio-parity.mjs`: the three groups, coverage floors for the live facts, live board cases (two of them SIMULATED sport variants, two SIMULATED absent cases), mutations.
- `scripts/mutation-check.mjs`: four GIO entries re-anchored on the rewritten rules; six added.

## Checked

- Parity 227 of 227 cases, 91 of 91 floors; 128 of 128 parity mutations caught.
- Self-tests of `gio-lib.mjs`, `check-gio-live.mjs` and `check-gio-parity.mjs` pass.
- The ten GIO entries of the mutation table that were edited or added: all pass. The rest of the table was not re-run for this change.
