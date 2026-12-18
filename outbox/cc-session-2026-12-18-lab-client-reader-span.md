# Session 2026-12-18 (laboratory): the span of the client soccer reader, measured against a declared N

Scope: owner ruling of 2026-12-17, "1a. 2b. 3b.", item 2b: keep and finish the client's backfill path, with a span cap in
`fetchSoccerHistoricalStates` built lab first (LAB-FIRST-A). The ruling, N, the tolerance and the done condition are in
field-relay-nba `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`, section "Rulings of 2026-12-17". This
document records what the laboratory built for it and what each part was checked with.

## Declared before any span was printed

- N = 6 hours: the longest span between the earliest and the latest key-event wallclock that the client's reader may turn
  into states. Reasoning, not a measurement: a match runs about 2 hours of wall clock, about 3 with extra time and a
  shootout, and 6 leaves the same again for a suspension.
- Tolerance: N stands only if no more than floor(25 x M / 10,000) of the M finals measured are over N (25 per 10,000 is
  0.25%; 5 of 2,325 on 2026-12-12).
- If more are over N the work stops and reports. No other N is chosen.
- The cap lands inside the tally-guard branch of the reader, so a game that is refused leaves its row NULL for the relay's
  runner (the runner reads the same game under its own protections).

## HEAD progression

- laboratory `66484477` (origin/main at the start) to the commit that carries this file.
- field-relay-nba `97b41cf` holds the relay's `?sport=` filter on `/archive/drama-missing`, committed locally and recorded in
  that repository's own session document; the client work waits for that deploy (ATOMIC-A) and for this measurement.

## Built in this commit

| file | change |
|---|---|
| `scripts/client-soccer-reader-lib.mjs` | `SPAN_N_HOURS`, `SPAN_TOLERANCE_PER_10000`, `spanHours`, `spanSummary` (denominator = games read; quantiles by nearest rank in integer arithmetic; every game over N by id and span, longest first) |
| `scripts/probe-client-soccer-reader.mjs` | prints the span section (`checked X of M`, quantiles, every game over N); exit 4 when N does not stand; a smoke run (`PROBE_LIMIT`) prints the verdict and a SMOKE line and does not exit on it; the artifact carries `span` |
| `scripts/check-client-soccer-reader.mjs` | 8 fixtures for the span functions and 12 library breaks (B23 to B34) |
| `scripts/rehearse-probe-client-soccer-reader.mjs` (new) | runs the real probe against a stand-in relay on 127.0.0.1: 3 scenarios, 25 assertions, then 12 breaks of the probe |
| `.github/workflows/verify.yml` | job `client-soccer-reader` checks out the relay (classifier text) and runs the rehearsal with `--self-test` |

No client text changed. The comparison workflow itself (`client-soccer-reader-comparison.yml`) is unchanged: it already
commits the evidence when the probe exits non-zero.

## Checked locally (this commit, unchanged client text at jubilant-bassoon `135b967d`)

- `check-client-soccer-reader.mjs --self-test`: 59/59 fixtures; 50 of 50 breaks caught (50 applied).
- `rehearse-probe-client-soccer-reader.mjs --self-test`: 25/25 assertions in 3 scenarios; 12 of 12 breaks of the probe caught.
- The lab pre-commit hook, exit 0 (includes the NO-BDL-A guard: 0 hits in the 2,873 tracked files it read); `check:script-orphans` 3/3.

## What the rehearsal found (it is why the file exists)

1. A smoke run in which N does not stand printed `STOP ... N does not stand` and then `PASS ... N stands`. A PASS line that
   contradicts the verdict above it. Fixed in the probe; scenario 3 pins it, break P2 reintroduces it and is caught.
2. The first self-test did not catch break P5 (the span line's denominator replaced by the population): the smoke assertion
   matched the RESULT line, which prints the same words. The assertion is now pinned to the span section's own line.
3. Break P6 (the artifact without its `span`) made an assertion throw instead of go red. Every assertion is now a guarded
   thunk, so a missing key is a red assertion, not a crash.

## Offline premise (Rule 91: this is a read of a committed file, not the new measurement)

From `outbox/client-soccer-reader-comparison-20261212T190615Z.json` (2,325 rows, every row with wallclocks): span in hours,
p50 1.89, p90 2.00, p99 2.68, p99.9 3.81, max 1448.54. Over 6 h: 2 of 2,325 (0.086%; allowed 5):
`UEFA Europa Conference League_2025-10-24_e757986` (22.10 h, 273 states, 19 key events) and
`La Liga_2026-12-09_e401882849` (1448.54 h, 17,397 states, 36 key events). Largest span of any other game: 3.81 h.
N = 6 was declared first; this read is a consistency check on it, and the fresh runner measurement below decides.

## Next in this scope (the build list is the CC-CMD's; each step has a done condition there)

1. Push this commit, read the `verify` run for it (the `client-soccer-reader` job, including the new step).
2. Dispatch `client-soccer-reader-comparison.yml` with the limit empty; read its artifact: `checked N of M`, the over-N list by
   id and span, the verdict. Exit 4 means N does not stand: stop and report, no other N.
3. After the relay filter is deployed and curl-proven: client routing, then the client cap, then the lab's cap fixtures,
   per-row oracle and served-page check against the client that carries the cap (the lab proof lands after the client change,
   as `043da558` followed `52a50568` on 2026-12-12), then the comparison on the served page.

## Part 2: the cap is held here (L3, after jubilant-bassoon `b97ef091` landed it)

The client change is on main: `fetchSoccerHistoricalStates`, in its stored-final branch after the tally comparison, returns no
states when the kept key events (wallclocks that are dates) span more than N = 6 hours. This part holds that behaviour in the
laboratory. HEAD: laboratory `42ac74a2` (origin/main when this part started; `d4fdf5c4`, a docs commit to the finality CC-CMD by
another session, arrived while it was built) to the commit that carries this part. Client text under test: `314413f4` (the cap, SW_VERSION
`2026-12-17a`); the text before it is `135b967d`. The fixture, break and scenario counts in the sections above are the counts of the
first commit of this scope; the counts in this part replace them (77 fixtures, 66 breaks; 10 scenarios, 65 assertions, 22 breaks).

Declared before any run (Rule 90): against the pre-cap text the fixtures must be red on exactly X2, X3, X4, X5, X7, W20, W22, W23
and W24, and green on X1, X6, X8, X9, W21 and every older fixture; against the capped text all green.

| file | change |
|---|---|
| `scripts/client-soccer-reader-lib.mjs` | `spanCapOracle(results, expectCap)`: per row, REFUSED (states built on its own, none with the stored final) must equal "states built and (tally differs, or the cap is expected and the span is over N)"; returns `checked`, `of`, `refusedForSpan`, `overNTallyAgrees` and the rows that differ |
| `scripts/check-client-soccer-reader.mjs` | reader fixtures X1 to X9 (6 h exactly, 361 min, 22 h, 60 days, a wallclock that is not a date, one event, events listed latest first, extra time and a shootout, a tally that differs beside a 22 h span), write fixtures W20 to W24, four oracle fixtures; library breaks B35 to B42, client breaks C18 to C25 |
| `scripts/probe-client-soccer-reader.mjs` | `EXPECT_SPAN_CAP` (`yes`, `no`, unset; any other value is FATAL before a request); prints `judged X of Y rows given`, the games refused although the tally agrees, the games over N with the tally agreeing, and each row that differs; exit 5 on one, smoke runs included; the PASS line and the artifact carry the verdict |
| `scripts/check-served-soccer-guard.mjs` | three more tokens in the bundle's spelling (`1e3`, `(s) => s.t`); the sample is one build's lines, verbatim; 8 tokens |
| `scripts/rehearse-probe-client-soccer-reader.mjs` | scenarios 4 to 10 (cap expected or not, client with or without its cap line, a typo, a smoke run); breaks P13 to P22 |
| `.github/workflows/client-soccer-reader-comparison.yml` | `EXPECT_SPAN_CAP: 'yes'` on the probe step; the served-page step names the cap |
| `.github/workflows/verify.yml` | the comment that carries the rehearsal's counts |

Checked locally, before this commit:

- `check-client-soccer-reader.mjs` on the capped text: 77/77 fixtures (59 before, plus 9 X, 5 W and 4 oracle), `--self-test` 66 of 66 breaks
  caught (50 before, plus 8 library and 8 client).
- The same fixtures on the pre-cap text (`git show 135b967d:src/legacy/field.js`): 68/77, red on exactly the nine declared.
- `check-served-soccer-guard.mjs --self-test`: 19/19, 12 of 12 breaks caught. On real builds (`build-bundle.mjs` and
  `strip-comments.js`, `index.deploy.html`): `314413f4` finds 8 of 8 tokens once and passes; `135b967d` finds 5 of 8 and fails, the three
  cap tokens at 0.
- `rehearse-probe-client-soccer-reader.mjs`: 65/65 assertions in 10 scenarios; `--self-test` 22 of 22 breaks caught. Each new break
  turned red where declared: P14 only the typo scenario, P17 only the smoke denominator, P19 two scenarios, P20 one. P16 turned red in
  three scenarios where two were declared (the smoke scenario names rows too).
- The first run of the extended rehearsal, on the probe edit alone, was 24/25: its one red was the old PASS-line assertion, because the
  PASS line now carries the cap verdict. The assertion was changed to the new line and a second assertion was added for the NOT JUDGED
  line; the probe was not changed to fit the old assertion.

Not yet read: the `verify` run for this commit, and the comparison on the served page (it needs this commit on main and the
workflow dispatched). Results are appended below when read.

### Read after the push of `dfeb356c` (2026-12-18, 01:3xZ)

- `verify` run 50199577225: success, all eight jobs (`client-soccer-reader` 01:15:29 to 01:17:57, `verify` 01:15:35 to 01:30:51); `guards` run
  50199577330: success. The runner's `client-soccer-reader` job read the client at `dd11b46f` (the cap in, the routing not yet pushed) and
  printed 77/77 fixtures, 66 of 66 breaks caught, 19/19 and 12 of 12 for the served-page check, 65/65 and 22 of 22 for the rehearsal.
- The served-page comparison, run 50200154942 (dispatched 01:19:37Z, job `compare` success 01:20:01 to 01:25:33): the served page carried
  `SW_VERSION 2026-12-17a` and 8 of 8 guard tokens, each exactly once (the three cap tokens included). Printed verdict:
  `PASS: checked 2432 of 2432; the client would write a differing final for 0 of 2432 read games (refused 2); 2 of 2432 span more than 6 h
  (allowed 6), N stands; span cap expected yes: judged 2432 of 2432, 0 differ, 2 refused for span of 2 over 6 h with the tally agreeing.`
  The two are UEFA Europa Conference League 2025-10-24 event 757986 (22.10 h, 273 states) and La Liga 2026-12-09 event 401882849
  (1448.54 h, 17,397 states). The workflow committed `outbox/client-soccer-reader-comparison-20261218T012113Z.json` and `.log`
  (`f328868b`). The population is 2432 against 2409 at the earlier measurement; N stands on both.
- Not read here: the behaviour of the served code, `sw.js` as served, and any page other than the root document (the probe's own
  "not read" line, unchanged).

## Part 3: the client's sport allow-list (L3b, for the routing commit of jubilant-bassoon, `SW_VERSION 2026-12-17b`)

The owner's 2b ruling (item 3, D-1 of jubilant-bassoon `docs/CC-CMD-2026-07-02-drama-backfill-client.md`) has the client ask the relay for
the sports it can rebuild and refuse a row of any other. The routing text: `runDramaBackfillDiscovery` requests
`/archive/drama-missing?limit=20&sport=<DRAMA_BACKFILL_SPORTS, URL-encoded>`, and `_backfillOneDramaGame` begins with a guard that records
`archive:drama-backfill-unknown-sport` and returns for a sport that is not one of the 20 labels (MLB and the relay's 19 soccer labels).

**Found first, before any change here.** `check-client-soccer-reader.mjs --self-test` on the routing text, in the working tree of
jubilant-bassoon before it was pushed, printed 76/77. W19 failed: `the client reported 1 error(s): {"fn":"archive:drama-backfill-unknown-sport",
"message":"sport \"WNBA\" has no reconstructor here"}`. W19's premise, "the client has no classifier; the window covers its whole non-MLB
branch", was true of the client without the guard. With it the same row is refused by name: still no read and no POST, and now one
named error. W19 was rewritten to say that; it was not loosened to accept either behaviour.

**Declared before the first run** (from reading the guard and the fixtures; the break table in the file carries the same sets):

| client text | fixtures that must be red | the rest |
|---|---|---|
| without the routing (`dd11b46f`) | W19, W26, W27, W28, W29, W30, W31, W32 (8) | green, 96/104 |
| with the routing | none | green, 104/104 |

| break | what it does | red set declared |
|---|---|---|
| C26 | the guard is gone | W19, W26 to W32 (8) |
| C27 | the guard is inverted | every W fixture (51) |
| C28 | the labels are compared case-folded | W27 |
| C29 | the guard records the error and carries on | W26 to W32 (7); not W19, whose stale row the window drops after the error |
| C30 | the guard refuses without recording the error | W19, W26 to W32 (8) |
| C31 | EFL Cup is missing from the list | W25.14 |
| C32 | NBA is on the list | W29 |
| C33 | MLB is missing from the list | W18, W25.01 |
| C34 | the guard runs after the window | W19 |

**Observed.** On `dd11b46f` (`git show origin/main:src/legacy/field.js` of jubilant-bassoon): 96/104, red on exactly the eight declared. On the
routing text: 104/104. `--self-test`: `75 of 75 breaks caught (75 applied)`; the nine declared red sets held (8, 51, 1, 7, 8, 1, 1, 2 and 1
fixtures). The harness now reports a break as caught only when the fixtures that turned red are exactly the ones it declared; the 66
older breaks keep the rule they had (at least one fixture red).

**What changed in the file** (`scripts/check-client-soccer-reader.mjs`, nothing else): `ALLOWED_SPORTS` (the fixtures' own list of the 20 labels,
not read from the client) and `UNKNOWN_SPORT`; W19 rewritten; W25.01 to W25.20 (each allowed label reaches its reconstructor and is
written, with no error); W26 to W32 (no sport, `epl`, `wnba`, an NBA row, an NHL row, the golf row with the id `golf_401850982`, an empty
sport: each handed a summary that would be written, so a missing guard shows as a POST); the judge reads `expect.errors` and
`expect.errorText` (no errors unless a fixture names them, as before); C26 to C34 with a declared fifth element; `redSetProblem`.

**Not covered by these fixtures.** The discovery request's URL: the fixtures call `_backfillOneDramaGame`, not
`runDramaBackfillDiscovery`. The client's smoke assertion DRAMA-BACKFILL-003 pins that text and DRAMA-BACKFILL-006 pins the list and the
guard's place (12 of 12 mutants of the two turned exactly their declared assertion red; jubilant-bassoon `smoke.js`, 1371 passed, 0 failed).
That the client's list equals MLB plus the relay's `SOCCER_LEAGUE_LABELS` is not checked by a script yet: DRAMA-BACKFILL-006 holds the
client to the 20 labels typed in `smoke.js`, and the labels were compared with the relay's table by command when the list was written.
