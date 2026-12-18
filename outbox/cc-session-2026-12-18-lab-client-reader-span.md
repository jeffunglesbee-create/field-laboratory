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
