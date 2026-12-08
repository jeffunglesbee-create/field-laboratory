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

## Added 2026-12-08, 22:0xZ: the rehearsal, after the first dry run

First runner run (dry run, run 48166392877, window 100 s, 21:35Z, committed as `outbox/nba-client-path-20261208T213514Z.txt` and `.json`):
verdict NOT JUDGED (no NBA game in play), 14 POSTs to the proxy of which 1 compound prompt (at t=4.4 s, 22,762 characters, naming both NBA games with board state pre),
`window._lastCompoundPrompt` equal to the POST on 1 of 1, 0 `/espn-summary` reads (nothing to read), 20 board samples. P1, P2 (as far as a game not yet in play can show it)
and P4 were not refuted. The page built one compound prompt in 100 s: one load, one prompt.

What a dry run cannot show is the live path: the page's own code turning a live NBA game and its box score into `[LEADERS]`, `[FOUL TROUBLE]` and `[OFFICIALS]` lines that the
parsers here then read. The self-test's prompt strings are written from a reading of the client's source, and a reading is not an execution. So the probe gained a rehearsal and
page reloads (a reload builds a new prompt):

| addition | what it does |
|---|---|
| `--reload-every N` | reloads the page every N seconds (30 to 1500, not in the last 25 s of the window); the coverage line counts page loads |
| `--rehearse --fixture <file>` | answers `GET /v2/games?sport=nba` with the relay's own answer patched so the first two games are in play (period 2 at 5:30, period 4 at 2:10, a start time in the past), and `GET /espn-summary` (NBA) with the fixture restated as in play; the page's code builds the prompt, the judge reads it |
| `--tamper` | the judge is given a copy of each read with every PTS raised by one, against the prompt built from the untouched reads: it must FAIL |

The fixture is jubilant-bassoon `docs/adapter-fixtures-espn-nba-summary-ok.json` (a real ESPN summary, MIA at IND, a final; provenance in
`outbox/nba-espn-summary-fixture-provenance-2026-12-08.md`), pinned in the workflow by commit `4d568970600e4caca098331d034ebf5483d1fe8e` and by sha256
`da73c9b055b6937e0689cf332069fbe51849a0c91faf5e443500667ab4d027f4`. With its status restated, four starters carry 3 fouls: a period 2 game (threshold 3) must print a
`[FOUL TROUBLE]` line and a period 4 game (threshold 4) none. A rehearsal log says REHEARSAL on its title line, its verdict line and its coverage line, and its files are
`nba-client-path-rehearsal-{clean,tampered}-<UTC>.{txt,json}`. A rehearsal exits 0 only when its verdict is the one it was built to give (clean PASS, tampered FAIL).
A rehearsal PASS is evidence about the probe. It is not evidence about the relay, and not about a game.

New premises (Rule 100), none tested against the deployed page when written:

| premise | the one reading that refutes it | state |
|---|---|---|
| P6 the page treats a V2 NBA game with state `live`, a clock and a period as in play, and takes its box-score event id from the V2 id | the clean rehearsal does not PASS | untested |
| P7 a real ESPN summary restated as in play is shaped by the page like a live one | the clean rehearsal does not PASS | untested |

Evidence for this version (the first version's files above stay as the record of what ran before):

| file | result |
|---|---|
| `outbox/nba-client-path-probe-selftest-rehearsal-2026-12-08.txt` | 47 of 47 (36 designed timelines C01 to C36, 11 parser and helper cases P1 to P11) |
| `outbox/nba-client-path-probe-mutation-rehearsal-2026-12-08.txt` | 41 of 41 mutants applied and each turned exactly its declared red set; 39 of 47 cases are the declared red case of at least one mutant |
| `outbox/nba-client-path-commit-step-test-rehearsal-2026-12-08.txt` | the workflow's commit step, 8 of 8 controls green first, 6 of 6 mutants as declared |

What the harness found on its first run of M29 to M41: 4 of 41 did not turn their declared red set (M01, M02, M03 and M09 each also reddened C34 and C35). Cause: cases C34 and C35
asserted the words `observed PASS` and `REHEARSAL PASS`, so they depended on the verdict of the default timeline, and any mutant that broke that verdict broke them too. They now
take the expected verdict from the result they are given. The declared sets were not edited to fit; the second run gave 41 of 41 as declared. The two existing declarations that
the new cases extend were changed before the first run, from their mechanism: M01 gained P11 (it reads PTS through `readOf`) and M23 gained C36 (a judge that accepts a difference of
one lets a read tampered by one pass).

Still not covered: the Playwright driver is not mutated, so the stubbed routes, the reload loop and the exit rule are exercised only by a runner. M29 to M41 cover the helpers and the log.

## Added 2026-12-08, 22:1xZ: what the first rehearsal found (run 48169230077), and the fix

Run 48169230077 (workflow commit `2636ddba`, 21:47:54Z to 21:52:11Z) ended `failure` at the step "Fail when the probe or its rehearsal was not green", which is the step built to say so.
Its self-test (47 of 47) and mutation (41 of 41) steps were green; its commit step landed the evidence as `2d71a74a`. The two rehearsals said:

| rehearsal | log | exit | what it said |
|---|---|---|---|
| clean | `outbox/nba-client-path-rehearsal-clean-20261208T214947Z.txt` | 1 | `rehearsal expected PASS, observed FAIL: NOT MET`. 4 of 4 judged blocks failed (2 compound prompts, 2 games each). `leaders-line: 0 [LEADERS] lines in the block, the read has 2 side(s) with a scorer` in all 4; `officials-line: no [OFFICIALS] line, the read lists 3` in all 4; `foul-line` failed in the 2 period-2 blocks and was `ok` in the 2 period-4 blocks |
| tampered | `outbox/nba-client-path-rehearsal-tampered-20261208T215104Z.txt` | 0 | `rehearsal expected FAIL, observed FAIL: MET`. 2 of 2 blocks failed, on the same three checks as the clean run |

Two defects, both in this probe. Neither was in the page.

1. **The block rule.** The probe took a game's block to be its header and the indented lines after it. The client prints the first NBA line (`[LEADERS]`) at column 0:
   the NBA item is `parts30.join('\n  ')` (`src/legacy/field.js` lines 27335 to 27359), which indents every line but the first; that is a reading of the source. The block ended before `[LEADERS]`,
   and `[FOUL TROUBLE]` and `[OFFICIALS]` fell outside it. The self-test's prompts were written from a reading of the source with every line indented, so 47 of 47 could not see it.
   Executed instead of read (`outbox/nba-client-path-probe-client-lines-vm-2026-12-08.md`: the client's own `lastNameOf`, `shapeNBAEspnBox`, `buildFoulTroubleContext` and
   `buildNBAScoreLeadersContext` cut from `src/legacy/field.js` and run on the in-play stub): the probe as committed in `2d71a74a` gives `body lines: 3  leaders: 0  foul: 0  officials: 0`,
   the probe as fixed gives `body lines: 8  leaders: 1  foul: 1  officials: 1`. The first line of the client's NBA item at column 0 is not changed here; it is the client's layout and the probe now reads both. The vm run mirrors the composition by hand, so the column-0 claim is measured from the page only once the re-run's JSON is read: it now carries each NBA block's raw lines (`nbaBlocks[].body`, first 16 lines, indentation kept).
2. **A tampered rehearsal that could not fail to be met.** Its expectation was "the verdict is FAIL". The block bug made it FAIL for the wrong reason, so the control reported MET.
   A control that is met by the failure it was not built to detect is not a control. The expectation is now the reason: every judged block fails, and the only failing checks are the printed leaders' points
   (`leader-<TRI>`). A tampered run that fails on `leaders-line`, `foul-line` or `officials-line` is NOT MET.

Hypotheses that were refuted by one reading each, before the cause was found:

| hypothesis | the reading that refuted it |
|---|---|
| the stub is not a box score the page can shape | the vm run above: `shapeNBAEspnBox` accepts it and the builders print leaders, fouls and officials from it |
| the page could not read the stubbed answer (CORS) | the stub carries `access-control-allow-origin: *`; the log shows 2 reads captured, 2 answered 200, read seq 8 and 9 ordered before POST seq 10 |
| the page did not treat the stubbed games as in play | both reads exist, one per game, with the V2 ids (events 401937079 and 401937080): the page asked for the box score of exactly those two games |

P6 and P7 above stay "untested" until a clean rehearsal PASSes: this run's reads show the page made the requests, not that it shaped them into the lines the judge reads. The re-run is that test.

What changed in the probe (`scripts/nba-client-path-probe.mjs`):

| change | detail |
|---|---|
| block rule | a block runs from its header (a `- A @ B` or `- A vs B` line followed by a `[LEAGUE: …]` line) to the next header or the end of the slate (`SOCCER FIXTURES`, `REGULAR-SEASON GAMES`, `Return this exact JSON structure`); blank lines and unindented lines inside it are the block's |
| rehearsal expectation | `rehearsalMet(res, expect)`: clean = verdict PASS; tampered = at least one block judged, every judged block FAIL, and every failing check id is `leader-<TRI>`. The log's expectation line names the failing checks and says `FAIL on the printed leaders' points only` |
| log | per judged block: `block: N line(s), M of them lines this probe reads` and one `printed: <line>` per `[LEADERS]`, `[FOUL TROUBLE]`, `[OFFICIALS]`, `[ON COURT]` line the page printed (the JSON record carries `bodyLines` and `printed`), so a reader sees what was judged and not only the verdict |
| console errors | each is recorded with the path of the resource that failed (query string dropped) and the JSON carries `console_errors_total` (the list is capped at 20) |

The console-error change answers a question the first rehearsal left open: both rehearsal runs and the dry run record 20 console errors, all `Failed to load resource: the server responded with a status of 404 ()`.
The list is capped at 20, so the real count was at least 20, and the text names no URL. The dry run (`outbox/nba-client-path-20261208T213514Z.json`) and the live watch (`outbox/nba-client-path-20261208T215205Z.json`)
answered neither of the rehearsal's two stubs (the V2 board and `/espn-summary`) and record the same 20, so the 404s are not an effect of those two. What they are, the committed logs cannot say. The re-run records the paths.

Evidence for this version:

| file | result |
|---|---|
| `outbox/nba-client-path-probe-selftest-blocks-2026-12-08.txt` | 62 of 62 (49 designed timelines C01 to C49, 13 parser and helper cases P1 to P13) |
| `outbox/nba-client-path-probe-mutation-blocks-2026-12-08.txt` | 56 of 56 mutants applied (anchor unique, text changed) and each turned exactly its declared red set, on the first run; 53 of 62 cases are the declared red case of at least one mutant |
| `outbox/nba-client-path-probe-client-lines-vm-2026-12-08.md` | the client's own builders executed, before and after (3 body lines and 0 lines read, then 8 and 3) |

Declared before the first run of this harness, from the mechanism: M42 to M56 (the block rule, the rehearsal expectation, the printed lines), the extended red sets of M01, M02, M03, M09, M22 and M35
(the new rows C37 to C40 read PTS, the leader and the block, so a mutant of those reddens them too), and the re-anchored M39 and M41. No declared set was edited to fit a result.
The 9 cases no mutant targets are listed by the harness. Still not mutated: the Playwright driver. The stubbed routes, the reload loop, the exit rule and the console-error record are exercised only by a runner,
and the run that follows is the first test of all four.

What the re-run must show (declared before it ran):

1. clean rehearsal: PASS, exit 0; both patched games judged in each compound prompt; `[FOUL TROUBLE]` printed for the period-2 game and not for the period-4 game; `printed:` lines present for every judged block.
2. tampered rehearsal: `rehearsal expected FAIL on the printed leaders' points only, observed FAIL (failing checks: leader-…): MET`, exit 0, and `leaders-line`, `foul-line`, `officials-line` not among the failing checks.
3. live watch (no game in play yet): NOT JUDGED, exit 0.

## Result of the re-run, 2026-12-08, 22:17Z: run 48173840514, success

Run 48173840514 (workflow commit `9765242f`, 22:12:37Z to 22:17:10Z) ended `success`; its evidence landed as `4d87f2fb`. On the runner: self-test 62 of 62, mutation 56 of 56 and the commit-step test green (step 6), the
rehearsal step green (clean exit 0, tampered exit 0), the live watch step green (NOT JUDGED), "Fail when the probe or its rehearsal was not green" skipped. Against the three expectations declared above before the run:

| declared | observed (file) |
|---|---|
| 1 clean rehearsal PASS, both patched games judged, `[FOUL TROUBLE]` for the period-2 game only, `printed:` lines present | `nba-client-path-rehearsal-clean-20261208T221449Z.txt`: `verdict: REHEARSAL PASS — 2 judged game block(s) passed`; `rehearsal expected PASS, observed PASS (failing checks: none): MET`. ATL at BOS (period 2, 5:30): `[LEADERS] Adebayo 20pts/1reb/1ast (MIA) · Haliburton 33pts/3reb/4ast (IND)`, `[FOUL TROUBLE] Zubac 3 fouls (IND) · Nembhard 3 fouls (IND) · Nesmith 3 fouls (IND)`, `[OFFICIALS] Goble/Lane/Twardoski`, 18 checks ok. MEM at SA (period 4, 2:10): leaders and officials printed, `foul-line` ok with no `[FOUL TROUBLE]` line (the read has no starter at 4 fouls) |
| 2 tampered rehearsal MET on the leaders' points only, exit 0 | `nba-client-path-rehearsal-tampered-20261208T221605Z.txt`: `rehearsal expected FAIL on the printed leaders' points only, observed FAIL (failing checks: leader-IND, leader-MIA): MET`. `FAIL leader-MIA: printed Adebayo 20pts, the read's top scorer for MIA: Bam Adebayo 21`; `FAIL leader-IND: printed Haliburton 33pts, the read's top scorer for IND: Tyrese Haliburton 34`; every other check `ok` |
| 3 live watch NOT JUDGED, exit 0 | `nba-client-path-20261208T221706Z.txt`: `NOT JUDGED — no NBA game was in play on the board in any sample`; both NBA games `SKIPPED ... board state pre` |

So the instrument gives PASS on a prompt the page built and FAIL, for the right reason and only that reason, when the leaders' points it is judged against differ by one. Premises P6 and P7 (above) were not refuted:
the refuting reading was a clean rehearsal that does not PASS, and it PASSed. P5 (a relay-held brief ends the client's compound path) is still a reading of source, not a measurement.

Measured from the page, not read from the source: the compound prompt's NBA block as the page printed it (JSON `nbaBlocks[].body`, indentation kept, first block of the clean run):

```
"  [LEAGUE: NBA]"
"  Start: Tue, Dec 8, 4:13 PM ET"
"  [WHEN: tonight]"
"Live: Hawks lead Celtics (52–47 Q2 5:30)"
"  Network: Prime Video"
"[LEADERS] Adebayo 20pts/1reb/1ast (MIA) · Haliburton 33pts/3reb/4ast (IND)"
"  [FOUL TROUBLE] Zubac 3 fouls (IND) · Nembhard 3 fouls (IND) · Nesmith 3 fouls (IND)"
"  [OFFICIALS] Goble/Lane/Twardoski"
"  [COACH: Hawks — Quin Snyder; Celtics — Joe Mazzulla]"
""
```

`[LEADERS]` is at column 0, and so are `Live:` and `[WCF CHAMPION]` in the other block: column-0 lines inside a game's block are ordinary in the page's prompt, which is what the old block rule could not read.
(The stubbed games carry the stub's own score, start time and board state; only the box-score lines come from the fixture.)

The 404s that every earlier log showed 20 of: 144 console errors in each rehearsal and 99 in the live watch, of which the probe records the first 20. Those 20 are all `GET https://field-relay-nba.jeffunglesbee.workers.dev/fifa-rankings/<club>`
(PSG, Port Vale, Wrexham, Bayern, Millwall, ...); the 124 and 79 beyond the cap are not named. `src/legacy/field.js` `fetchTeamRank` (about line 23925) documents that answer: the relay's not-found body for a club is an HTTP 404 that the client
treats as definitive and caches for 7 days, and a fresh runner context has no cache, so it asks once per team per load. The NBA path is not in it.

Covered by this result: the page's own code turns a restated real ESPN summary into `[LEADERS]`, `[FOUL TROUBLE]` and `[OFFICIALS]` lines, and the judge reads them. Not covered: a real game in play. The relay's route has been measured in play
(`nba-espn-box-probe`), the page's reading of it has not. Tonight's dispatches of this workflow are that measurement; each commits `outbox/nba-client-path-<UTC>.txt` ending in its coverage line.

## The lab's verify was red at this script's gate on each of its three pushes: found 22:35Z, fixed (evidence: `nba-client-path-probe-mutate-copy-gate-2026-12-08.txt`)

`verify` failed at "The mutate scripts break a copy, never the tracked tree" (`npm run check:mutate-copy`) on 51fbbdea (run 48166389366), 2636ddba (run 48169232213) and 9765242f (run 48173828944), the first at 21:32Z.
The step failed 5 of its 7 clauses for `scripts/mutate-nba-client-path-probe.mjs`, and the 51 steps behind it did not run in any of the three. I read `guards` and the probe's own runs on those commits and did not read `verify`
until 22:35Z, an hour after the first red: the gate that applies to every `scripts/mutate-*` file is a CI step, and I had not run it against the new file before pushing.

Cause, reproduced here by running the committed script with `TMPDIR` behind a symlink (what the gate does): the script put its copy of the probe in `os.tmpdir()` unresolved. A copy reached through a symlinked path is not the entry
point of its own file (`isMain` compares `process.argv[1]` with the real path), so the copy's `--self-test` block is skipped and the copy exits 0 printing nothing. The script took that for a control that passed (`control: undefined`
was printed and the run went on), and then read every one of the 56 mutants as unchanged (`red []`, exit 0), so all 56 read MISS and the script exited 1. The harness had not met this because it had only ever been run with the real `/tmp`: here (measured: `/tmp` is not a symlink, `os.tmpdir()` is `/tmp`) and in the workflow's step on a runner (run 48173840514, green). The same defect made the control vacuous: on a copy that could not run it would still have printed a control line.

Three changes, all in `scripts/mutate-nba-client-path-probe.mjs` and none in the probe: the temporary directory is `realpathSync` of the made one; it is removed by an `exit` handler, so a stop at the control removes it too (the gate found
`nbacp-zLF1MD` left behind); and the control requires the tally line the self-test prints when it reached its end (`self-test: N/N`), not only exit 0 with no red case, and stops with `FAIL — the UNMUTATED copy ...` on stdout and
exit 1 as every other `mutate-*` script does. The script also now prints `56 of 56 mutations caught`, counting the mutants that turned exactly their declared red set, which is what the gate reads.

Shown: the gate on this script, `node scripts/mutate-copy-check.mjs --only nba-client-path-probe`: 9 of 9 (all seven clauses, including the red-copy and silent-copy runs that fail a control which is only printed); the script run
natively and with `TMPDIR` behind a symlink: 56 of 56, nothing left in `TMPDIR`; 42 of the 51 steps behind the failing one run here, 40 pass. Not shown: `check:separation` and `check:window` need an app server and the network, which
this sandbox does not have, so they are read from the verify run on the fixing commit; 9 steps (multi-line, LIVE, browser) were not run here at all. That run is the proof this section is closed.

### Closed: verify run 48179812025 on `e9423585` ended `success` (read 22:59Z)

Run 48179812025 (`e9423585`, job `verify`, finished before 22:59:59Z): 126 steps, 124 `success`, 0 `failure`, 2 not run. Step 71 "The mutate scripts break a copy, never the tracked tree" was `success`
(22:54:31Z to 22:57:00Z, 2 min 29 s), where it had failed on 51fbbdea, 2636ddba and 9765242f. Steps 72 to 121, which had never run on those three, all ran and passed, among them step 88 "The zone choice changes the
slate (window simulation)" (`check:window`) and step 92 "Games are separated from each other" (`check:separation`, gated on the Chromium install, so it ran and did not skip), the three LIVE reads (114, 115, 121) and the
LIVE weather read (117). The two steps not run are both written to run only after a failure and nothing failed: step 60 "Keep the screenshot when the tints check fails" (`if: failure()`) and step 122 "Install Chromium did
not succeed, so the steps that need a browser were skipped" (`if: always() && steps.chromium.outcome != 'success'`), read from `.github/workflows/verify.yml` lines 764 to 765 and 1501 to 1502.
Every workflow run on `e9423585`, listed by head sha: `guards` 48179811984 `success` and `verify` 48179812025 `success`; there are no others. The "Not shown" sentence above is answered by this run: `check:separation`,
`check:window` and the 9 steps that were not run here all ran on the runner and passed.

The lesson is in the process, not the script: a new `scripts/mutate-*` file is judged by a CI gate that the file's own harness never calls, so `node scripts/mutate-copy-check.mjs --only <name>` is run before the push, and all
workflows on a pushed sha are read, not only the ones expected to concern the change.
