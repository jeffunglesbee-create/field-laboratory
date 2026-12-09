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

## Run 48197453139 (dispatched 00:35:56Z, read 00:47Z): the live probe PASSED, the run ended red, and the rehearsal that went NOT JUDGED had no NBA block in any prompt

### The live read: done condition 3 of field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`

`outbox/nba-client-path-20261209T004607Z.txt` and `.json`, committed by the workflow as 18cb029a. Verdict `PASS — 1 judged game block(s) passed`. Page `https://jubilant-bassoon.jeffunglesbee.workers.dev?wpt`, service worker 2026-12-08g, window 420 s, a reload every 30 s (14 loads).
Atlanta Hawks and Boston Celtics (ESPN event 401937079) were in play: the board at the POST read `in`, period 1, clock 0.0, ATL 23, BOS 32, and the summary the page read said state `in`, period 1, clock 0.0 (the two agree; the last board sample, at 424.8 s, read period 2, 9:52, ATL 27, BOS 36).
The page read `/espn-summary/sports/basketball/nba/summary?event=401937079` once (status 200, seq 8, 4175 ms after the first load) and 24 ms later POSTed the compound prompt (seq 9). The prompt's NBA block for that game carried, as the probe copied them from the POST body:

    printed: [LEADERS] Tatum 7pts/4reb/2ast (BOS) · Kispert 5pts/2reb/0ast (ATL)
    printed: [OFFICIALS] Taylor/Ervin/Kogut

The read listed 14 Boston athletes (9 with stats) and 12 Atlanta athletes (8 with stats); the log prints each side's five top scorers with points, rebounds, assists and personal fouls, so the per-player lines are in the committed file. 13 of 13 checks ok: leaders-sides, leaders-order, leader-BOS, leader-BOS-reb, leader-BOS-ast, leader-ATL, leader-ATL-reb, leader-ATL-ast, foul-line, officials-count, official-1, official-2, official-3.
Memphis and San Antonio (event 401937080) was `pre` and is counted as skipped, not judged. Coverage (Rule 91), verbatim from the log: 14 page load(s); 1 compound prompt(s) of 177 POST(s) to the proxy; 1 live NBA game block(s) judged (1 pass, 0 fail) and 1 block(s) skipped as not in play; 1 of 1 live NBA game(s) on the board named in a prompt; 1 /espn-summary read(s) captured (1 answered 200); 84 board sample(s); window._lastCompoundPrompt equal to the POST on 1 of 1; [ON COURT] not judged (STAGED, U0 to U3).
What this does not show: one compound prompt was built in 14 loads (why the other 13 built none is not known and was not investigated), so one game was judged once, at one moment; no `[FOUL TROUBLE]` line was printed, and `foul-line` passed because the read had no starter at the threshold (the judge passes a missing line when none is owed), so the foul-trouble printing was not exercised on a game with a line owed; `[ON COURT]` is still STAGED.

### The run ended `failure` because the clean rehearsal was NOT JUDGED

The step "Fail when the probe or its rehearsal was not green" failed: `outbox/nba-client-path-rehearsal-clean-20261209T003745Z.txt` reads `REHEARSAL NOT JUDGED — a live NBA game was on the board and no compound prompt carried a block for one` (2 loads, 3 compound prompts, 2 reads of 200, 0 of 2 live NBA games named in a prompt). The tampered rehearsal beside it (`...tampered-20261209T003902Z`) was judged and met its expectation: FAIL on leader-IND and leader-MIA only. The live step and the commit step run before the guard step, so the live evidence above was committed.
Measured from the committed JSON of each run (every compound POST and every read, in order; `compound` means the prompt carries a `[LEAGUE: ` tag; the reads' times are those of the responses):

| file | reads | compound POSTs: t (ms), characters, NBA blocks |
|---|---|---|
| run 48197453139 clean 003745Z | 401937079 at 4020, 401937080 at 4021 | 4071, 22413, 0 · 4293, 22413, 0 · 7407, 22387, 0 |
| run 48197453139 tampered 003902Z | 401937079 at 3734, 401937080 at 3735 | 3787, 23290, 2 |
| run 48197453139 live 004607Z | 401937079 at 4175 | 4199, 22994, 2 |
| run 48192287299 clean 000411Z | 401937079 at 3474, 401937080 at 3476 | 3770, 23228, 2 · 6802, 23465, 2 |
| run 48192287299 tampered 000528Z | 401937079 at 3884, 401937080 at 3885 | 3934, 22351, 0 · 4314, 22351, 0 |

So in two runs a rehearsal within two minutes of a judged one had no NBA block at all, once the clean one and once the tampered one, and in both of them the two reads had been answered 49 to 51 ms before the first compound POST.

What this rules out. The race between the two callers of `fetchNBALiveBoxscore` (the compound brief and RAI Tier 0), shown on the page's own function text by client smoke A762 R11 (red on the unfixed text, `secondIsBox: false`), can take lines out of a block (a caller that got null prints no `[LEADERS]` line). It cannot take the block out: the box score adds lines to a game's block and does not decide whether the game has one. These prompts have no NBA block. So that race does not explain these NOT JUDGED rehearsals, and the two must not be linked in any record. This session carried the race as a working hypothesis for the NOT JUDGED rehearsal until this read; it is withdrawn here, before it was written into any other record. The race stays a defect on its own terms (client commit to follow); it was not seen to occur in any probe run.
What the code says and what it does not. `buildCompoundPrompt` (client `src/legacy/field.js:27094`) sorts the games of all sections by `leagueImportanceRank(leagueImportanceTier(g))` and keeps `.slice(0, 12)`; the sort is stable, so within a tier the order is the order the sections arrived in. The compound path reads the NBA box score only for games in `sections` with `findESPNScore(g)?.state === 'in'`, at most two, before it builds the prompt (`field.js:27548` to `27559`). Prompts without NBA blocks are 22.4 K characters and prompts with two are 23.0 K to 23.5 K; that is not enough to tell the two explanations apart. NOT KNOWN: whether the NBA games were cut by the twelve-game limit or were not in the sections when the prompt was built, and why the third prompt of the clean rehearsal (7407 ms, 3.4 s after both reads had been answered) had none either.

### Change in this commit, and what it is for

`leagueCounts(prompt)` in `scripts/nba-client-path-probe.mjs` puts `games` (the number of game blocks) and `leagues` (blocks per league tag) into the JSON of every POST. Nothing judges it. P14 pins it (self-test 63 of 63); M57 and M58 turn P14 red and nothing else (`scripts/mutate-nba-client-path-probe.mjs`, 58 of 58 caught, declared before the run); `node scripts/mutate-copy-check.mjs --only nba-client-path-probe` 9 of 9.
STAGED (Rule 74): a rehearsal whose board is deterministic. What is staged: nothing is written for it yet. Blocked by: not knowing which of the two explanations holds, and a fix built on an untested one is the mistake this note records. Unblocked when: the JSON of a rehearsal that ended NOT JUDGED carries `games` and `leagues` for its compound prompts; the next armed dispatches (01:20Z, 02:36Z) and one dispatched after this push produce them. Verify, on the committed JSON of any rehearsal: `node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const e of j.events)if(e.compound)console.log(e.seq,e.promptChars,e.games,JSON.stringify(e.leagues))' <file>`. Reading: `games` 12 and no NBA key means the twelve-game limit cut the NBA games, and the rehearsal's board must be made to rank them inside the twelve or to hold fewer other games; `games` below 12 and no NBA key means the sections did not hold them when the prompt was built, and the probe must wait for them.

## Runs 48192287299 and 48203926137 (read 01:44Z to 01:55Z): a reload in the same browser context builds no second compound prompt, the one prompt a run builds held two NHL games and no NBA game, and `--clear-storage` makes every load a first visit

### What the committed files say

Run 48203926137 (dispatched 01:20:04Z, head `ece25cfa`, evidence commit `5a415252`, concluded `failure` at 01:43:15Z). The live file `nba-client-path-20261209T014310Z.{txt,json}` reads `NOT JUDGED — a live NBA game was on the board and no compound prompt carried a block for one`; the run is red because both rehearsals read `NOT MET`. Coverage, verbatim from the live log: `10 page load(s); 1 compound prompt(s) of 128 POST(s) to the proxy; 0 live NBA game block(s) judged (0 pass, 0 fail) and 0 block(s) skipped as not in play; 0 of 1 live NBA game(s) on the board named in a prompt; 1 /espn-summary read(s) captured (1 answered 200); 240 board sample(s); window._lastCompoundPrompt equal to the POST on 1 of 1; [ON COURT] not judged (STAGED, U0 to U3); service worker blocked; journalism route answered with the no-brief body; proxy POSTs aborted; window 1200 s`.

POSTs per page load, counted from the committed JSON (`kind` `load` opens a load; `compound` is the probe's own test for a `[LEAGUE: ` tag):

| run | loads | load 1 | loads 2 to n |
|---|---|---|---|
| 48197453139 live (window 420 s, reload every 30 s) | 14 | 21 POSTs, 1 compound | 12 POSTs each, 0 compound; 7,614 to 7,627 characters each |
| 48203926137 live (window 1200 s, reload every 120 s) | 10 | 20 POSTs, 1 compound | 12 POSTs each, 0 compound; 7,614 to 7,627 characters each |

So in 24 loads over two runs only the two first loads built a compound prompt; the 22 reloads in the same browser context posted only the twelve 7.6 K prompts. Neither run said why.

The one compound prompt of run 48203926137 (seq 9, 3,755 ms after the load, 22,413 characters) has `games` 2 and `leagues` `{"NHL":2}`: two game blocks, both NHL, no NBA key. The page's own board at that POST held `espn:401937079` (ATL–BOS) `in`, period 2, clock 0.0, ATL 45, BOS 62, and `espn:401937080` (MEM–SA) `pre`; the board read the same at its first four samples (5.5 s to 20.5 s). One `/espn-summary` read of event 401937079 was answered 200 at 3,712 ms, 43 ms before that POST. The rehearsals of the same run: clean (`nba-client-path-rehearsal-clean-20261209T012148Z`) 2 loads, 2 compound POSTs back to back (seq 18 and 19, 22,433 characters each, `games` 2, `{"NHL":2}`), 2 reads answered 200, `rehearsal expected PASS, observed NOT JUDGED: NOT MET`; tampered (`…tampered-20261209T012304Z`) 2 loads, 1 compound POST (seq 18, 22,413 characters, `games` 2, `{"NHL":2}`), 2 reads answered 200, `rehearsal expected FAIL …, observed NOT JUDGED: NOT MET`.

### Reading the decision rule that the previous section staged

The rule was written before this data: `games` 12 and no NBA key, the twelve-game limit cut them; `games` below 12 and no NBA key, the sections did not hold them when the prompt was built. Here `games` is 2, below 12, and there is no NBA key in any of the three prompts. By that rule the sections the compound call was given did not hold the NBA games.

**What that is and is not (Rule 100).** It is the reading of a count, and it rests on one more premise that was not tested: that a game on the board and in a read is a game in the sections. Against it, in each of the three files a read of an NBA event was answered shortly before the first compound POST (43 ms in the live file, 77 ms in the clean rehearsal, reads at 3,961 and 3,962 ms and the POST at 4,039; 67 ms in the tampered one, reads at 3,712 and the POST at 3,779), which is also what the passing live run shows (24 ms in run 48197453139); I did not establish which caller made those reads (`fetchNBALiveBoxscore` has two: the compound path, `field.js:27557`, and RAI Tier 0, `:37097`). If the compound path made them, its sections held the NBA game and `buildCompoundPrompt` dropped it, and the part of `buildCompoundPrompt` I read (`:27094` to `:27215`: a twelve-game cap, then two games per league) has no other filter on a live NBA game; the rest of that function was not read. Read from source and not run: the `initFIELDBrief(sports)` call that starts the compound path is a 1000 ms timer inside `renderAll` (`field.js:8809`, no other top-level function declaration between `:8346` and `:8830`), so it is made after each render with that render's `sports`, and the first render can precede the NBA section's arrival. **The measurement that tells the two apart is the fraction of prompts that carry an NBA block when a game is in play on the board across many first loads**, and that is what the run below produces.

### Change in this commit

`--clear-storage` (with `--reload-every`; the probe aborts with exit 2 without it): the driver installs `resetStorage` as a context init script, so every document the page loads starts with empty `localStorage` and `sessionStorage`. What could make a reload skip the compound path, from source and not shown to be what does: `fetchCompoundEditorial` returns before building when `journalismCallsToday().canCall()` is false (`:27493`; the day's call count is in `sessionStorage`, `:25042`, and the 429 back-off is in `localStorage` as `field_compound_retry_after`, written at `:27615` and read back at `:27905`), and a brief cache and a compound cache, both in `sessionStorage` (`initFIELDBrief`, `fetchCompoundEditorial`), can end the path earlier. All of them live in the page's storage, which is why the option empties it; the run is the test: with the option, compound prompts should number about as many as loads.

- `scripts/nba-client-path-probe.mjs`: `resetStorage` (exported, takes the window so that reading a store that throws happens inside its own `try`), the coverage clause `storage emptied at the start of every page load` when the run used the option, the flag and its validation, `clearStorage` in the JSON manifest, and the corrected comment (the old one said a long window reloads "to build more of them", which two runs refuted). Self-test 65 of 65 (new: C50 for the coverage clause, P15 for the helper: both stores emptied, a store whose `clear()` throws and a window whose store cannot be read do not stop the other).
- `scripts/mutate-nba-client-path-probe.mjs`: M59 to M64, red sets declared before the first run (M59 to M62 on `resetStorage`: localStorage never emptied, sessionStorage never emptied, one `try` for both, the store read outside its `try`; each must turn P15 red and nothing else. M63 and M64 on the clause: printed without the option, never printed; each must turn C50 red and nothing else). Result: **64 of 64 turned exactly their declared red set**, anchors unique and applied 64 of 64. `npm run check:mutate-copy`: 128 of 128 checks passed, exit 0 (1 min 46 s).
- The wiring the harness does not run, shown locally with the pre-installed Chromium against a page that writes both stores during `pagehide` (scratch script, not committed): without the init script the three loads of one context read `null/null`, `v2/v2`, `v2/v2` (what each load found in `localStorage`/`sessionStorage`); with `(${resetStorage.toString()})(window)` as the init script they read `null/null` three times, and a `data:` page, whose stores throw, raised no page error.
- `.github/workflows/nba-client-path-probe.yml`: input `clear_storage` (default `'true'`, ignored when `reload_every` is 0), the live step passes the flag; the two rehearsals now run 150 s with a reload every 30 s and the flag (five loads each, not two) because 75 s gave two loads, one compound attempt each (the clean rehearsal's two POSTs came from one load), and run 48203926137's two rehearsals both missed the NBA block on it.

### STAGED (Rule 74)

What is staged: whether the next dispatched run judges a live NBA game on the final deployed page (SW 2026-12-08h, the single-flight wrapper), and what fraction of first loads carry an NBA block. Blocked by: the page's own timing, which this commit does not change. Unblocked when: a run dispatched after this push finishes. Verify on its committed JSON (`<file>` is its `nba-client-path-<UTC>.json`): `node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));let loads=0,c=0,nba=0;for(const e of j.events){if(e.kind==="load")loads++;if(e.compound){c++;if(e.leagues&&e.leagues.NBA)nba++}}console.log({clearStorage:j.clearStorage,loads,compound:c,withNbaBlock:nba,verdict:j.verdict})' <file>`. Reading: `compound` near `loads` means the storage was the guard; `withNbaBlock` above 0 with a game in play on the board means the miss is per load, and 0 of many means something excludes the NBA games from the sections, which is a read of `renderAll` and `initFIELDBrief`, not more instrument.

## Run 48192287299 (dispatched 2026-12-09T00:02:12Z, head `8ff5a80e`, concluded `failure` at 00:25:39Z, evidence commit `38c3cf00`): NOT JUDGED because the game tipped late, and none of the six reloads after tip-off built a compound prompt

Written at about 02:15Z from the committed files `nba-client-path-20261209T002533Z.{txt,json}` and the two rehearsals of the same run, `nba-client-path-rehearsal-clean-20261209T000411Z.{txt,json}` and `…-tampered-20261209T000528Z.{txt,json}`. The previous section's title names this run, but its counts are those of 48197453139 and 48203926137; this run is read here, and no new run was made for it.

**The live file.** Page SW `2026-12-08g`, window 1200 s, reload every 120 s. Verdict `NOT JUDGED — a live NBA game was on the board and no compound prompt carried a block for one`. Coverage, verbatim: `10 page load(s); 2 compound prompt(s) of 129 POST(s) to the proxy; 0 live NBA game block(s) judged (0 pass, 0 fail) and 4 block(s) skipped as not in play; 0 of 1 live NBA game(s) on the board named in a prompt; 0 /espn-summary read(s) captured (0 answered 200); 240 board sample(s); window._lastCompoundPrompt equal to the POST on 2 of 2; …; window 1200 s`. Counted from the JSON: the loads opened at t = 0, 121, 241, 362, 482, 603, 723, 844, 964 and 1084 s; load 1 made 21 POSTs and each of loads 2 to 10 made 12 (21 + 9 × 12 = 129); the two compound prompts are at t = 3,627 and 3,835 ms, both inside load 1, and each holds two NBA blocks (ATL–BOS and MEM–SA).

**The board.** ATL–BOS (`espn:401937079`) read `pre` in 90 of the 240 samples and `in` in 150; the first `in` sample is at t = 457,335 ms. By the file stamps (the tampered rehearsal's files are stamped 00:05:28Z and the live watch follows it) that is about 00:13Z, 13 minutes after the listed 00:00Z start. MEM–SA read `pre` throughout.

**What that means for the verdict.** Both compound prompts were built about 3.6 s into load 1, with both games `pre`, so the judge skipped their four NBA blocks as not in play (2 prompts × 2 games), as designed. Loads 5 to 10 (t = 482 s to 1,084 s) began after the first `in` sample and built no compound prompt, so no prompt ever described the live game. That is the first-load-only pattern of the previous section on a third run: across the three live runs read so far (48192287299, 48197453139, 48203926137), 34 page loads (10 + 14 + 10) built 4 compound prompts, all in first loads (2 + 1 + 1), and none of the 31 reloads built one.

**The rehearsals of the same run disagree with each other, on the same page.** Clean: `REHEARSAL PASS — 4 judged game block(s) passed`, 2 loads, 2 compound prompts of 39 POSTs, 4 live NBA game blocks judged (4 pass), 2 of 2 live NBA games named in a prompt, 2 `/espn-summary` reads answered 200. Tampered: `REHEARSAL NOT JUDGED`, 2 loads, 2 compound prompts of 33 POSTs, 0 of 2 live NBA games named in a prompt, 2 reads answered 200, `rehearsal expected FAIL on the printed leaders' points only, observed NOT JUDGED: NOT MET`. The tampered world is the clean one with the stubbed box score's leaders' points changed (the rehearsal's own description of it); one built NBA blocks and the other did not.

**What this adds to the previous section's reading of its decision rule (Rule 100).** That section read `games` 2 with `{"NHL":2}` as "the sections the compound call was given did not hold the NBA games". Counted across the prompts read so far, NBA blocks are in some first-load prompts and not in others: in this run's two live prompts (both games `pre`), in 48197453139's one live prompt (t = 4,199 ms, ATL–BOS live), and in this run's clean rehearsal; not in 48203926137's one live prompt (`games` 2, `{"NHL":2}`) nor in that run's two rehearsals. So "NBA games are never in the sections" is refuted by the data already committed, and what remains is a per-load difference whose cause is **not shown**: a read of the source puts it between the NBA games arriving in `sections` and the 1000 ms timer that starts `initFIELDBrief` (`field.js:8809`), which is a reading and not a measurement. `--clear-storage` (the staged check above) gives the fraction directly: every reload is a first load, so `withNbaBlock` over `compound` counts it.

**Not covered (Rule 91).** Three live runs and their rehearsals, one evening, one game, one page version per run (SW `g`, `g`, `h`). The first-load-only pattern is a count, 4 of 4 prompts in first loads, not an experiment; the experiment is the `--clear-storage` run. This run's compound prompts predate the `games` and `leagues` fields (`41607e60`), so the NBA blocks here are counted from `nbaBlocks`, not from `leagues`.

## Run 48208750410 (head `6b0fe89a`, job 147979262416, ended `failure` at 02:10:39Z, evidence commit `70927a2a`): the first run with `--clear-storage`. The live watch PASSED on SW `2026-12-08h`, every load built a compound prompt, and both rehearsals read NOT JUDGED

Written at about 02:25Z from the committed files `nba-client-path-20261209T021033Z.{txt,json}`, `nba-client-path-rehearsal-clean-20261209T015757Z.{txt,json}` and `…-tampered-20261209T020028Z.{txt,json}`, and from the job log (step 6 green: self-test 65/65, `64 of 64 mutations caught`; step 7, the rehearsal, exited 1 and 1 where 0 and 0 are expected; step 8, the live watch, exited 0; step 10 failed because step 7's outcome was `failure`). The staged verify command of the previous section, run on the live JSON, prints `{ clearStorage: true, loads: 13, compound: 17, withNbaBlock: 13, verdict: 'PASS' }`.

**The live watch.** SW `2026-12-08h`, window 600 s, a reload every 45 s, storage emptied at every load. Verdict `PASS — 13 judged game block(s) passed`. Coverage, verbatim: `13 page load(s); 17 compound prompt(s) of 283 POST(s) to the proxy; 13 live NBA game block(s) judged (13 pass, 0 fail) and 13 block(s) skipped as not in play; 1 of 1 live NBA game(s) on the board named in a prompt; 13 /espn-summary read(s) captured (13 answered 200); 120 board sample(s); window._lastCompoundPrompt equal to the POST on 17 of 17; [ON COURT] not judged (STAGED, U0 to U3); service worker blocked; journalism route answered with the no-brief body; proxy POSTs aborted; storage emptied at the start of every page load; window 600 s`. The one game in play was ATL–BOS (`espn:401937079`, board `in`, period 3 clock 0.0 at the first judged block, period 4 12:00 at the fourth, period 4 11:32 at the sixth); MEM–SA read `pre` throughout, so its 13 blocks were skipped as not in play, as designed. All 13 checks passed in every judged block (`leaders-sides`, `leaders-order`, `leader-BOS`, `leader-BOS-reb`, `leader-BOS-ast`, `leader-ATL`, `leader-ATL-reb`, `leader-ATL-ast`, `foul-line`, `officials-count`, `official-1`, `official-2`, `official-3`); the printed lines of the first block are `[LEADERS] Tatum 33pts/7reb/2ast (BOS) · Okongwu 19pts/12reb/7ast (ATL)` and `[OFFICIALS] Taylor/Ervin/Kogut`. This is the second judged moment of a live NBA game read through the client's path (the first: run 48197453139 on SW `g`), the first on SW `h`, the page with the single-flight wrapper.

**What the flag changed.** Without it, 24 loads over two runs built two compound prompts, both in first loads, and the 22 reloads built none (runs 48197453139 and 48203926137). With it, 13 of 13 loads built at least one compound prompt (17 in all: loads 1, 3, 10 and 12 built two, the other nine one). One thing changed between those runs and this one on the probe side, the storage; so the page's compound path was skipping on a reload because of something in `localStorage` or `sessionStorage`. **Which key is not shown.** The source names three candidates (`field_j_calls_<date>`, `field_compound_retry_after`, and the brief cache that `initFIELDBrief` reads from `sessionStorage` before it reaches `fetchCompoundEditorial`); the run did not tell them apart.

**NBA blocks per prompt and per load.** Of the 17 prompts, 13 carry `{"NHL":2,"NBA":2}` and 4 carry `{"NHL":2}` (seq 185, 249, 281 and 411). By load, 9 of 13 loads built at least one prompt with NBA blocks and 4 (the loads at 226,359, 317,260, 362,525 and 543,567 ms) built only an NHL-only prompt. So a first-load prompt without NBA blocks is not rare on the live page: 4 of 13 loads here, with the board `in`/`pre` at every one of the 120 samples and the box score read 21 to 43 ms before the first POST of the load. The cause of the 4 is not shown.

**The rehearsals.** Both read `REHEARSAL NOT JUDGED — a live NBA game was on the board and no compound prompt carried a block for one`: clean (`015757Z`) and tampered (`020028Z`) each ran 5 loads, 7 compound prompts of 107 POSTs, 10 `/espn-summary` reads (all 200), 30 board samples, `judged` 0, `liveGamesNamed` 0 of 2, and every one of the 7 prompts in each carries `{"NHL":2}` and no NBA key. In the clean run the page's board held both stubbed games `in` at every POST, and both box scores had been read (at 3,786 and 3,787 ms) before its first compound POST of load 1 (3,825 ms). Against the live watch's 13 of 17 prompts with NBA blocks, 0 of 14 (7 and 7) is not what the live rate of 4 loads in 13 without them would give by chance (0.31 to the fifth power is about 0.3 %, for the five loads of one run), so the stubbed board reaches the page differently from the real one. **What differs is not shown (Rule 100).** Two candidates from reading `buildCompoundPrompt` (`field.js:27094`: tier sort, then `.slice(0, 12)`, then at most two games per league), neither tested: the twelve-game limit cuts NBA games that come late in the sections' order and the stub's `route.fetch()` delays the V2 NBA answer; or the patched games (`start` moved to an hour ago, scores and clock from `REHEARSAL_SPECS`) are classified differently by the page than a real in-play game.

**What this does to the instrument.** The run is red, and it stays red in the record: the rehearsal's pair did not hold (clean must PASS, tampered must FAIL on the printed leaders' points). The live PASS stands on its own evidence: 13 judged blocks of 13 checks on prompts read off the wire and compared with the box scores read off the wire, `window._lastCompoundPrompt` equal to the POST on 17 of 17; and the judge's ability to fail stands on the self-test (65/65), the mutation harness (64 of 64, each turning exactly its declared red set) and the last rehearsal pair that did hold (run 48173840514, 22:17Z: clean `PASS — 2 judged game block(s)`, tampered `FAIL (failing checks: leader-IND, leader-MIA): MET`). It does not stand on this run's rehearsals, which proved nothing in either direction.

**Not covered (Rule 91).** One run, one game in play (ATL–BOS; the 13 judged blocks run from period 3 clock 0.0 through period 4 12:00, 11:32, 10:52, 9:42, 9:03, 8:13, so the game moved about four minutes of game clock across the window; this replaces a draft of the sentence that said the box score "changed little", written after reading only the first six blocks), 13 loads, one page version. The 4 NHL-only loads and the rehearsal's 14 NHL-only prompts are counts; neither has a cause.

**Next, named so it is not deferred (task #106).** Make the probe record, at every `buildCompoundPrompt` call, the sections it was given: league and state of each game, their order, and which of them survive the sort, the twelve-game limit and the two-per-league cap. Run it in the live watch and in the rehearsal on one dispatch; then change the rehearsal so that the stubbed games reach the page the way real ones do, and read the pair again.
