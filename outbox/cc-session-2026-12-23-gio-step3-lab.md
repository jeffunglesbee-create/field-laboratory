# CC session — 2026-12-23 — GIO step 3 in the laboratory: period scores for NFL and college football

Owner: "Yes" to building step 3 locally without pushing.

- `scripts/gio-lib.mjs`: `LINESCORE_BOARD_FAMILIES`, `boardLinescores`, the scoreboard as the last source for the two lists, the group source. This repository's own fetch reads no scoreboard, so it changes what `assembleGio` does with a `board` handed to it.
- `scripts/check-gio-parity.mjs`: 11 cases of period scores (through six sports, and the holes), one coverage premise, 7 mutations of the lab and 2 of the relay; the `linescores-nhl-native-dropped` anchor follows the changed line.
- `scripts/mutation-check.mjs`: the `gio-level-linescores-nhl-dropped` anchor follows the changed line (the commit hook found it stale). The mutations of the three GIO scripts were run: 212 of 212 checks passed.
- `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`: step 3 row and section 6e.

Results: parity 238 of 238 cases against the local relay; 137 of 137 mutations turned it red; `npm run check:gio` passed. Nothing is pushed; the deployed route was not changed. The relay's record is `outbox/cc-session-2026-12-23-gio-step3-relay.md` there.
