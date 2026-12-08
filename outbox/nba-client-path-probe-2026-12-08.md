# NBA client path probe: built 2026-12-08, first runner run still to come

Proof (ii) of field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, the owner's option (b), Done condition item 3:
"a live NBA game's box score read through the client's path with per-player lines, committed as a probe log".

Built in this repository, not in the client (LAB-FIRST-A). Nothing below has run against the deployed page yet. The sandbox's proxy refused both the page host and
the relay host (CONNECT 403, measured 2026-12-08T21:30Z), so the first reading of the page is a runner's.

## What it reads

`nba-espn-box-probe` reads the relay's `/espn-summary` route from a runner. This probe reads the client: it loads the deployed page in Chromium, lets the page's own
code request `/espn-summary` for the NBA games in play, and compares the per-player lines in the prompt the page then builds (`[LEADERS]`, `[FOUL TROUBLE]`,
`[OFFICIALS]`) with lines derived from the same ESPN answer on the wire. It holds no copy of the client's shaping code. The printed name follows the rule in
jubilant-bassoon `docs/CC-CMD-2026-12-08-nba-suffix-names-last-token.md`, written here from that rule and not from the client's function.

What the run changes: nothing outside this repository. `GET /journalism/tonight` is answered with the relay's own "no brief yet" body, so the client builds its compound
prompt; the `POST` that would carry the prompt to the proxy is read and then aborted at the network layer, so no model call is made.

## Verdicts

| verdict | meaning |
|---|---|
| PASS | at least one live NBA game block was found in a compound prompt and every judged block passed |
| FAIL | a judged block failed; the log names the check |
| NOT JUDGED | no live NBA game on the board in the window, or no judged block. Never PASS |

The last line of every log is its coverage line (Rule 91): compound prompts of POSTs, live NBA game blocks judged, live NBA games on the board named in a prompt,
`window._lastCompoundPrompt` equal to the POST on E of N, what is not judged, the window.

## Premises (Rule 100), none of them tested against the deployed page yet

| premise | the one reading that refutes it | state |
|---|---|---|
| P1 with the journalism stub the page builds a compound prompt | zero POSTs to the proxy in the window (the dry run needs no live game) | untested |
| P2 the prompt's game blocks name tonight's NBA games (the prompt takes the top 12 by tier, at most 2 per league) | a live NBA game on the board named in no compound prompt (the coverage line says so) | untested |
| P3 the latest 200 read of the event before the POST is what the client used (the client keeps a 90 s cache) | a `[LEADERS]` line that matches an earlier read and not that one (designed case C03) | designed case only |
| P4 `window._lastCompoundPrompt` is the prompt that was sent | `exposed_equals_post` false on a compound POST | untested |
| P5 a relay-held brief ends the client's compound path before the prompt is built, which is why the stub is needed | one page load without the stub, counting POSTs | read from `src/legacy/field.js` at client 819c4a4, not executed |

P5 is the reason the stub exists. It is a reading of source, not a measurement, and it stays labelled so until a load without the stub is counted.

## Evidence committed with the probe

| file | result |
|---|---|
| `outbox/nba-client-path-probe-selftest-2026-12-08.txt` | 40 of 40 (32 designed timelines C01 to C32, 8 parser cases P1 to P8) |
| `outbox/nba-client-path-probe-mutation-2026-12-08.txt` | 28 of 28 mutants applied (anchor unique, text changed) and each turned exactly its declared red set; 32 of 40 cases are the declared red case of at least one mutant |
| `outbox/nba-client-path-commit-step-test-2026-12-08.txt` | the workflow's commit step, 8 of 8 controls green first, 6 of 6 mutants as declared |

Not mutated: the Playwright driver (it needs a browser and the network; its first run is on a runner). The 8 cases no mutant targets are C10 and P1 to P6, P8.
Each mutant carries its declared red set in the harness, and the harness stops unless the control is green first, every anchor occurs once, and the replacement
changes the text.

## Not covered

- `[ON COURT]`: empty until the relay CC-CMD's U0 to U3 are read.
- `[NBA BOX]` and the Night Owl path for finals: a different path, one fetch per final per session.
- NBA games the prompt does not name, and games not in play when the prompt was built: counted and named in the coverage line, not judged.

## Run it

`gh workflow run nba-client-path-probe.yml -f window=420`. The evidence lands as `outbox/nba-client-path-<UTC>.txt` and `.json`. Dispatch only, no schedule.
Files: `scripts/nba-client-path-probe.mjs`, `scripts/mutate-nba-client-path-probe.mjs`, `scripts/nba-client-path-commit-step-test.mjs`,
`.github/workflows/nba-client-path-probe.yml`.

## Next

1. Dry run on a runner with no NBA game in play (window 100): expect NOT JUDGED, at least one compound POST, `exposed_equals_post` true. A PASS here would be a defect.
2. Append that run's log path and coverage line to this note.
3. Tonight, ATL at BOS (tip 2026-12-09T00:00Z, event 401937079) and MEM at SA (02:30Z): dispatch with a window long enough to cover a game in play.
