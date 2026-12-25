# 2026-12-25 — GIO leftover 1, the laboratory's half: fetch times on the provenance groups

Owner: "1-4 please". Leftover 1 is plan step 2a's open item: each live-read group says when it was fetched.

## The rule, mirrored from the relay

`provenance.groups.<group>.fetchedAt` on `scoreboard`, `team`, `status`, `situation`, `scoring` and `probables`. It is the upstream read's own time (`Date` less `Age`). It is null when the group names no source, or when the answer carries no readable `Date`. The relay measured that this holds across an edge-cache hit before building it: field-relay-nba `outbox/probe-fetch-time-20261225T152715Z.json`.

## Changed

- `scripts/gio-lib.mjs`: the mirror serves the key from the board read and the BSD incidents read; its own rows expect it.
- `scripts/check-gio-parity.mjs`: fetch times on the case inputs, three coverage floors, four breaks, one break re-pointed.
- `scripts/check-gio-live.mjs`: a live-read group with a source must carry a readable time, one without must carry null. Objects from before the key are still accepted unless `--require-groups` asks for it.
- `scripts/mutation-check.mjs`: one new entry, one anchor brought back to the new source.

## Read back

| what | result |
|---|---|
| `gio-lib.mjs --self-test` | PASS, 33 scenarios |
| `check-gio-live.mjs --self-test` | PASS |
| `check-gio-parity.mjs` against the relay | 308 of 308 cases equal, 100 of 100 coverage floors |
| `check-gio-parity.mjs --self-test` | PASS, 15 rows |
| `check-gio-parity.mjs --mutate` | 141 of 141 turned the parity red |
| new break (`gio-live-fetch-time-rule-dropped`), on a copy | self-test red |
| re-pointed break (`gio-lib-bsd-unread-reads-not-attempted`), on a copy | self-test red |
| `mutation-check.mjs --anchors` | 2779 of 2782 checked, 0 stale |
| gate rows (`scripts/gate-checks.mjs`) | 22 passed, 0 failed; 1 not run (the breaking suite) |

`gio-lib.mjs --self-test` failed first: two rows compared whole groups without the key. Both updated.

## A run I started by mistake

`node scripts/mutation-check.mjs --help` is not an option, so it started the full breaking suite. Stopped it by task id. It left `src/Scoreboard.fs` with injected compile errors (`__proof0` to `__proof6`); restored from HEAD. `--heal` then found nothing to undo and `--stranded` exited 0.

## Also closed here

Leftover 4's cache question: the runner probe read the same ESPN scoreboard twice in one request and the second read was a cache HIT. Measured from a temporary Worker with the relay's cache options, not from inside the relay. The Worker was deleted.

## Not done

- Nothing was pushed or deployed when this was written. See "After the push".
- The full breaking suite was not run.
- The brief writer's new wording is still unread in production.

## After the push

Pushed as `09e077fd`, after relay deploy 51817273704 passed (226 of 226 steps, `verify` 19 of 19).

| laboratory run | result |
|---|---|
| `gio-parity` 51822715447 | success |
| `guards` 51822715379 | success |
| `verify` 51822715436 | success |
| `deploy` 51824401159 (head `54ffcdc0`, which contains the push) | success |
| `live-check` 51824568989 | failure: two page checks logged 429 errors; the ones that name a host name `api.open-meteo.com` |

The push changed no file of the page (`scripts/` and `outbox/` only). The 429 reading is recorded in `docs/CC-CMD-2026-11-24-step16-names-the-request.md`.
