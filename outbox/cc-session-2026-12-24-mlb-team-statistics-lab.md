# MLB team statistics in /v2/gio: the laboratory's part

Owner ruling, 2026-12-24: "Basics first, advanced metrics available but hidden at first".

## What changed here

- `scripts/gio-lib.mjs`: the laboratory's second copy of the relay's assembler serves the same 21 basic and 38 advanced baseball figures, each with its group and the advanced mark.
- `scripts/check-gio-live.mjs`: accepts the two new keys, rejects a bad group or mark, a list mixing grouped and flat entries, and a basic figure after an advanced one. Five new self-test defects.
- `scripts/check-gio-parity.mjs`: two floors and one renamed-groups variant for baseball.
- `scripts/mutation-check.mjs`: three anchors updated, eight baseball entries added.
- `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`: the ruling, what was built, what was left out and why.

## Verified

| check | result |
|---|---|
| assembler self-test | pass, 32 scenarios |
| live checker self-test | pass |
| parity with the relay source | 298 of 298 cases equal |
| every breaking entry on the three changed GIO scripts | 229 of 229 caught |
| every breaking entry target is present and unique | 2763 of 2766 checked, 0 stale |
| `check-gio-parity.mjs --mutate` | 137 of 137 turned the parity red |

## Not verified

- No MLB game in play has been read. It is the off-season.
- The relay change is not deployed, so no live read of a served baseball figure exists yet.

One of the new entries, `gio-statistics-baseball-marked`, first named a target that occurs twice in `scripts/gio-lib.mjs`, so it broke only the first. The anchor check caught it. The target is now unique, and the 229 were run after the fix.

## Confidence gate

| rows | how | result |
|---|---|---|
| 15, build through game state | full run, stopped by hand during the breaking-suite row | 15 passed |
| sparkline | `scripts/spark-check.mjs` alone, after a build, with a local server | 18 of 18 |
| quick rows | `confidence.mjs --quick`, which is not a pass by itself | 270 of 270 |
| breaking suite | in part only | the 229 above |

The first of these ran before the one-line table fix; the quick rows ran after it.

The full breaking suite was left out: it takes hours in one process here. Its entries against `scripts/mutation-check.mjs` itself test that tool's logic, and this change edits only its table. The full suite is split across runners by `verify-full`, weekly on Mondays at 06:00 UTC and on request.

## After the push, 2026-12-25

The full suite then passed on CI: `verify-full` run 51709903209, 19 of 19 jobs, 02:31Z to 03:45Z, and CI recorded the gate for `9fdce842` at 530 of 530 in `docs/confidence-log.jsonl`. The relay change is deployed and was read on one final; the table is in field-relay-nba `outbox/cc-session-2026-12-24-mlb-team-statistics.md`.

