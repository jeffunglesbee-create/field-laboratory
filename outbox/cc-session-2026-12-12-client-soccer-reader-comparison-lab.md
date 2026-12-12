# Session 2026-12-12: the client's soccer reader against the stored finals (lab build)

Rule 67 entry for the laboratory's half of Task 5 of field-relay-nba `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`
(the read-only comparison UNBLOCKED 2026-12-12; the fix stays HELD on the comparison's count and the owner's choice). This is a new file. It
records what was BUILT and what was verified before any real run; the run's count is recorded in the relay's CC-CMD and in the run's own
evidence (`outbox/client-soccer-reader-comparison-<stamp>.{json,log}`), not here.

## The question

jubilant-bassoon's `_backfillOneDramaGame` is a second writer of `drama_peak` for every row `/archive/drama-missing` lists. For a soccer row it builds
states with `fetchSoccerHistoricalStates(g.espn_event_id)` (no league passed, so the slug is the default `fifa.world`) and POSTs a score, with no check
that the tally it built is the game's own final. The relay's runner has that check (tally guard, penalty-goal filter, 7-day window). The comparison:
for each scored soccer game, the final the CLIENT's reader builds against the stored final.

## What was built (all in this repository, none in the relay or the client)

- `scripts/client-soccer-reader-lib.mjs`: slices the client's `fetchSoccerHistoricalStates` out of `src/legacy/field.js` between two anchors that must each
  occur exactly once (`async function fetchSoccerHistoricalStates`, `// TASK 4: Discovery + backfill loop.`) and runs it with a stand-in `fetch`.
  The base URL is PARSED from the client's own `const ESPN_SUMMARY_RELAY`; the URL the client requested is returned and the caller must have read the
  same URL (`urlMatches`). `classify` names the agreement with the relay probe's words (agree / empty_series_false_zero / same_total_other_split /
  short / long) plus the client's own `no_states` (the reader returns [], the client writes nothing). `loadRelayClassifier` slices the relay's own
  `classifySport` out of `scripts/drama-backfill.mjs` so the population is the relay's definition of soccer. `readOutcome` names an HTTP status the way the
  client treats it: 2xx read; 404 and 410 "the client reads nothing" (`!r.ok` returns []); anything else (429, 5xx, a network error) a FAILED read.
- `scripts/check-client-soccer-reader.mjs`: 27 fixtures on synthetic ESPN-shaped summaries (not ESPN data, not evidence about ESPN), then `--self-test`
  breaks the library (12 breaks) and the client's text (5 breaks) and requires each to turn a fixture red. `applyBreak` asserts its anchor is unique and
  applied.
- `scripts/probe-client-soccer-reader.mjs`: the census of every sport in the archive, the relay's classifier applied to it, the rows of every soccer sport
  with a scored final (`drama_peak > 0`, event id, both scores), one read per row at the URL the client builds, the client's reader run on each body.
  It prints `checked N of M` (M from the census), the sports in and out with their counts, the class counts overall and by sport, the count of rows the
  client WOULD write a different final for (and how many of those carry a scoring play with no wallclock), the first 40 of them, and the failed reads.
  It exits 2 with INCOMPLETE if D1 returns fewer rows than the census, or more than 5% of reads fail.
- `.github/workflows/client-soccer-reader-comparison.yml`: dispatch only; checks out jubilant-bassoon at `.client-src` and field-relay-nba at `.relay-src`,
  runs the self-test, runs the probe with `RELAY_SHARED_SECRET`, commits the evidence with the lab's retry-and-landing-check step.
- `.github/workflows/verify.yml`: a new job `client-soccer-reader` runs the self-test against the client's default branch on every push (about seconds).

## What a count means

The client's POST is write-once (`WHERE drama_peak IS NULL`), so a stored row is never overwritten. A disagreement counted is what the client WOULD
write on a NULL row of that game: the size of the risk, not a count of writes that happened. The population is scored soccer finals; the five
competitions the archive stores as NotScored (drama_peak 0) are not in it and the log prints them as excluded.

## Verified before any real run (artifact for each)

| claim | artifact |
|---|---|
| the fixtures hold the library to the client's real text | `CLIENT_SRC=<jubilant-bassoon main> node scripts/check-client-soccer-reader.mjs --self-test`: `27/27 passed (client source ... 2361410 bytes)` |
| the check can be made to fail | the same command: `17 of 17 breaks caught (17 applied)` (B1 to B12, C1 to C5) |
| the harness refuses an anchor it cannot apply uniquely | C5 first anchored on `if (!r.ok) return [];`, which occurs 5 times in field.js; the harness threw `anchor must occur exactly once, found 5` and the anchor was lengthened until it matched once |
| the self-test itself cannot crash instead of reporting | B10 first crashed the fixture (`Cannot read properties of undefined (reading 'short')`); the assertion now uses optional chaining and B10 reads CAUGHT |
| the probe's wiring (D1 census, rows, per-row read at the client's URL, classes, 404 and 410, INCOMPLETE) | a local mock of the relay (6 synthetic rows, the client text with its base repointed at 127.0.0.1): `checked 6 of 6`, classes `agree 1, short 1, no_states 3`, 404 counted as "the client reads nothing", an HTTP 500 listed as a failed read and `INCOMPLETE ... more than 5%` with exit 2 |
| the probe fails when D1 returns fewer rows than the census | the mock with the rows query one row short: `INCOMPLETE: D1 returned 5 rows, the census counted 6`, exit 2 |
| the probe fails when the client reads another URL than the probe | the mock with the client's default slug changed to `eng.1`: 4 reads failed, each named `the client asked [...eng.1...], this probe read [...fifa.world...]`, exit 2 |
| the lab's gates | `npm run check:script-orphans`, `check:workflows` (82/82), `check:push-lands` (53 loops), `check:no-bdl` (0 hits) all exit 0 on the tree with these files |

## Premises tried against a refutation command before they were written down (Rule 100)

- "The client always reads the `fifa.world` slug": read from the client's text (`const slug = league || 'fifa.world'`; `_backfillOneDramaGame` passes no league),
  and held at run time by `urlMatches` plus break C3.
- "A non-OK answer makes the client read nothing": read from the client's text (`if (!r.ok) return [];`), and held by the 404 fixture plus break C5.
- "The relay's classifier is the population's definition": the relay's own source is sliced at run time; the probe fails (exit 1) if `Serie A`, `MLB`, `NBA`
  and `FIFA World Cup` do not classify as soccer, mlb, other, soccer.

## Not verified, and what would verify it

- **The real count.** No run against the real relay and real ESPN has happened when this entry is written. Verify: dispatch
  `client-soccer-reader-comparison.yml`; the log's `checked N of M` line must read N = M and there must be no INCOMPLETE line.
- **That the stand-in `fetch` is all the client's reader depends on.** The slice is evaluated with `ESPN_SUMMARY_RELAY` and `fetch` only; a client change
  that makes the reader reach another free variable fails the fixtures (a ReferenceError inside the try, which returns []), and the self-test's 27 fixtures
  include games that must produce states.
- **How long a soccer final waits NULL before the relay's runner scores it** (so how often the client is the writer in practice) is unmeasured here.

## Addendum, same session: the first full run, and what it made this entry add

The first full run (run 49000221675, evidence `outbox/client-soccer-reader-comparison-20261212T165345Z.{json,log}`, client `e8c989d4`, relay `9cc0ea65`)
read `checked 2325 of 2325` with no failed read and no INCOMPLETE line, and every row agreed: 0 of 2325 differ. The same artifact shows two games whose
state count is out of proportion with a match (La Liga event 401882849 builds 17,397 states from 36 key events; Champions-region event 757986 builds 273;
the median is 31). The client interpolates a state every 5 minutes between the key events it keeps, so a very large count points at the span of the
wallclocks, but that cause is NOT established: nothing in the artifact holds the wallclocks. This addendum adds them, so the second run answers it:

- `measureClient` also returns `wallclockFirst` and `wallclockLast` (the earliest and latest valid wallclock among the key events); the fixture for the first
  case now expects them (`at(10)` and `at(50)`), and break B13 (the sort reversed) is caught. The self-test is now 27 fixtures and **18 of 18 breaks caught**
  (13 of the library, 5 of the client's text).
- The probe prints the states-per-game histogram and, for every game over 100 states, its first and last wallclock; the JSON rows carry both fields.
