# 2026-12-23 — step 2a: the laboratory mirrors the scoreboard facts `/v2/gio` will serve

Contract: `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, step 2a (evidence in section 6c). Owner: "Yes, build step 2a locally". The relay half is in that repo's session doc of the same date.

## What changed

- `scripts/gio-lib.mjs`: `assembleGio` takes the scoreboard reader's answer and serves competitor `shortName`, `rank`, `records`, `probable`, context `round` and `note`, and the groups `scoreboard`, `team`, `probables`.
- `scripts/check-gio-live.mjs`: shape rules for the new fields; the three groups are required when groups are required and checked when present.
- `scripts/check-gio-parity.mjs`: the reader's answer is part of the laboratory's input; new cases over every saved team event and built variants; new floors and mutations on both sides.
- `scripts/mutation-check.mjs`: 14 new entries.

## Results (local, against the relay's uncommitted tree)

- `gio-lib.mjs` and `check-gio-live.mjs` self-tests pass.
- `check-gio-parity.mjs`: 223 of 223 cases; self-test passes; 112 of 112 mutations.
- The GIO entries of the mutation table: 205 of 205 caught, on a scratch copy. `--anchors` and `--stranded` are clean.

## Order of the push

The parity workflow checks out the relay's `main`, so the relay goes first. Pushing the laboratory before it would compare this file with the old relay.

## After the push (2026-12-23)

Pushed in the order below. Relay deploy run 51235407209 succeeded at 03:52 UTC. A direct read of the deployed `/v2/gio` showed the new fields on an NBA game in play, an NFL final, a college football game in play and a Premier League final. The relay's `v2-gio-soccer-live-verify.yml`, run 51241662509: 47 of 47 checks passed (6 covered slates, 3 GIOs of final games, 1 control GIO, 1 switched read). Not read live: a soccer game in play (no covered league plays one until 2026-12-26).
