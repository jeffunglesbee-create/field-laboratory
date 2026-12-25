# 2026-12-25 — GIO leftovers 2 and 3, the laboratory's half: leader labels, yellow cards, shootout totals, BSD goals and cards

Owner: "1-4 please" (the four leftovers: fetch times on provenance groups; the app page's Stat Leaders from the relay; shootout scores, yellow cards and goals with ESPN off; two unchecked items).

## Changed

- `scripts/gio-lib.mjs`: the mirror serves `leaders[].label`, `scoring.yellowCards`, `competitors.*.shootoutScore`, and BSD's goals, cards and shootout when the scoreboard gave none, for a match under way or over.
- `scripts/check-gio-live.mjs`: the object rules accept a `scoring` block whose source is `bsd`, count yellow cards in "empty", and do not read a BSD value as a scoreboard value.
- `scripts/check-gio-parity.mjs`: cases for the above.
- `scripts/mutation-check.mjs`: new entries for the new rules; five anchors brought back to the new source.

## Read back

| what | result |
|---|---|
| `gio-lib.mjs --self-test` | PASS, 33 scenarios |
| `check-gio-live.mjs --self-test` | PASS |
| `check-gio-parity.mjs` against the relay | 308 cases, 97 of 97 coverage floors, no FAIL line |
| breaks of `check-gio-live.mjs` | 97 of 97 caught |
| new breaks of `gio-lib.mjs` | 9 of 9 caught |
| re-anchored entries | 3 of 3 caught |
| `mutation-check.mjs --anchors` | 2777 of 2780 checked, 0 stale |

The parity check failed first: the object rules counted BSD's goals as a scoreboard value. Fixed in `check-gio-live.mjs`.

## The other repositories (local commits)

- field-relay-nba `dfa7b9fb8` (label), `2ee2e86a1` (yellow cards, shootout, BSD goals and cards): `check-gio-v1` 242 of 242 breaks, soccer live verifier 210 of 210.
- jubilant-bassoon `f27ba4bf` (Stat Leaders), `64466ca1` (yellow cards, penalties): 63 of 63 rows, 57 of 57 breaks (the break run was on the two commits together).

## Not done

- Nothing is pushed or deployed. The relay goes first (ATOMIC-A); the app page reads fields the deployed relay does not serve yet.
- No live read of BSD's goals through the deployed relay, and no shootout read live.
- The full breaking suite was not run.

## Leftover 4 (checked, not closed)

- The brief writer's new wording: the deployed `/quality/prompt-records?site=cron-game` held 441 prompts (12-23 to 12-25), 11 with a `Goals:` or `Red cards:` line, all written before the team-naming change went out. No prompt written after it has had a goal line, so the new wording is unread in production.
- Whether the GIO's extra scoreboard read is served from the edge cache the slate fills: not measured. The fetch-time probe (leftover 1) is what measures it.

## After the push: `gio-parity` failed (run 51802295336)

I had run the parity check's default mode only. CI also runs `--self-test` and `--mutate`, and both were broken by this change:

- `--self-test`: the row listing every input handed to the laboratory's assembler did not have `bsdIncidents`. Added, with two assertions and a `mutation-check.mjs` entry (caught).
- `--mutate`: 7 of its 137 breaks no longer found their target line. Re-pointed; 137 of 137 turn the parity red.

Also run after the fix, all passing: `--self-test`, the default mode (308 of 308), `mutation-check.mjs --anchors` (0 stale), and the breadth-sweep, probe and figure-lookup self-tests and mutants.

Also seen on the push: `live-check` run 51802566966 failed because it ran off a scheduled deploy that had skipped while `verify` was still running. The deploy after `verify` (51804003003) published the commit and the next `live-check` (51804178070) passed.
