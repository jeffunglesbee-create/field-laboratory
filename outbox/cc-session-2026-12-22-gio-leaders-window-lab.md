# CC session, 2026-12-22: `leaders[].window` mirrored in gio-lib (laboratory)

Owner approval in chat, 2026-12-22: "yes" to "build the window-only version locally and push nothing". The relay's record is
`outbox/cc-session-2026-12-22-gio-leaders-window-relay.md` in field-relay-nba.

## Built

- `scripts/gio-lib.mjs`: the same rule as the relay's `src/gio-v1.js` (`season` before the game, `game` after it has started, null with no state).
- `scripts/check-gio-parity.mjs`: the `leaders-nhl-native-dropped` mutation's anchor follows the new line (on the review branch it matched nothing,
  and the mutation run exited 1); two mutations added, `leaders-window-pre-reads-game` and `leaders-window-nhl-native-missing`.

## Verified, against the relay's working tree

- Parity: the two assemblers returned the same object on 183 of 183 cases.
- Parity mutations: 93 of 93 turned the parity red.
- `gio-lib.mjs --self-test` 30 scenarios; `gio-breadth-sweep.mjs --self-test` 13 of 13 and `--mutate` 11 of 11; `check-gio-live.mjs --self-test`;
  `gio-figure-lookup.mjs --self-test` 36 of 36.

The first commit attempt was refused by the pre-commit anchor check: `scripts/mutation-check.mjs` also anchored on the old line
(`gio-level-leaders-nhl-dropped`, which the review branch had left stale too). The anchor follows the new line; the 112 mutations of that table that
target `gio-lib.mjs` were run, 113 of 113 checks passed.

## Order

Relay first. The `gio-parity` workflow reads the relay's main, so a laboratory push ahead of the relay's compares against a relay without the field.
