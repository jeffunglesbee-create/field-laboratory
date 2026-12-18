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
