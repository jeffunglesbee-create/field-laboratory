# Session 2026-12-12 (ET): the proof for the client's soccer protections (Task 5, option (b)), built in the laboratory first

Owner, 2026-12-12: "runner's protections". That picks option (b) of Task 5 in field-relay-nba `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`: the client's soccer path gets the runner's tally guard, penalty-goal filter and 7-day window, rather than the client ceasing to score soccer. LAB-FIRST-A: the proof is built here; the edit is in jubilant-bassoon `src/legacy/field.js` (`52a50568b`, SW `2026-12-12b`, session doc there).

This document is the laboratory's record. The relay's record of the decision is `outbox/cc-session-2026-12-12-client-soccer-protections-relay.md` there (written after the runner result below).

## What was built (field-laboratory)

| file | change |
|---|---|
| `scripts/client-soccer-reader-lib.mjs` | `measureClient` reads each summary twice: once as the reader builds it alone (the class), once as `_backfillOneDramaGame` calls it, with the row's stored final (`wouldWrite`, `refused`). `loadClientWriter` / `measureWrite` slice `_backfillOneDramaGame` and the discovery function out of the client's text and evaluate them with five stand-ins (`fetch` GET/POST, `Date.now`, the MLB reader, `computeDramaRetroactive`, `captureFieldError`), so what is measured is whether the client POSTs `/archive/drama`. `classify` lost its `wouldWrite` (dead after `measureClient` overwrote it). |
| `scripts/check-client-soccer-reader.mjs` | 51 fixtures (was 27): the old expectations now say `refused`; 3 new `measureClient` cases (an unflagged penalty, an away-only difference, a cards-only 0-0); 19 write cases W1 to W19 (agree posts; short, long, other-split, no-wallclock, away-only, home-only all refused; null, string, fraction and absent stored scores refused; a 0-0 posts; 404 posts nothing; the window at 8, 7, 6 days and at 23:59 UTC; MLB at 30 days still posts; a non-MLB non-soccer row at 20 days is not read). 38 breaks (was 18). |
| `scripts/probe-client-soccer-reader.mjs` | prints the class, the guarded writes, `refused`, the penalty counts; lists the refused rows; **exit 3** when any write would still differ; ends `PASS: checked N of M ...` |
| `scripts/check-served-soccer-guard.mjs` (new) | reads the SERVED page for the five bundle-spelled pieces of text; NOT JUDGED (exit 2) when the page serves another SW_VERSION than the checkout; 12 self-test checks, 6 breaks |
| `.github/workflows/client-soccer-reader-comparison.yml`, `verify.yml` | the served-page step; its self-test; step names no longer carry a break count |

## Premises, and the command that tried to refute each (Rule 100)

1. *"The guard needs an integer check, as the runner has."* Refuted by W8 to W11 before it was written into the client: strict `!==` against an integer count already refuses `null`, `'1'`, `1.5` and an absent field. The check was dead code (Rule 63) and a mutation of it could not fail (Rule 90), so the client edit does not carry it.
2. *"The cutoff must truncate to the UTC day first, as the runner's does."* Refuted: `.toISOString().slice(0, 10)` of (now minus 7 days) is the same date as truncating first. The client carries the shorter form. W15, W16, W17 pin the edges (exactly 7 days, 6 days, and 23:59 UTC).
3. *"The window can only touch soccer."* Refuted by reading the client: it has no sport classifier, and every non-MLB row goes to the soccer reader. The window therefore covers the whole non-MLB branch. D1, read 2026-12-12 (`SELECT COUNT(*), SUM(date < '2026-12-05'), SUM(sport = 'MLB'), SUM(sport = 'MLB' AND date < '2026-12-05') FROM regular_season_games WHERE drama_peak IS NULL` gave 559, 476, 25, 25; the per-sport split came from the same query grouped by sport): of 559 NULL rows, 476 are older than 7 days. 25 of those are MLB (all 25 MLB NULL rows; the window does not touch MLB), leaving 451 non-MLB rows outside the window: MLS 424 (of 426), La Liga 6 (of 10), WNBA 16, IPL 2, EFL Trophy 2, PGA Tour 1. Soccer rows older than 7 days stay NULL: that is D3 ("bounded retry, 7 days"), already ruled. The WNBA, IPL and PGA Tour rows were already requested from the soccer path before this change (D-1, open), so the window removes requests, not writes.
4. *"A row can lack a date, which `g.date < cutoff` would let through."* Refuted: `regular_season_games`, 7,647 rows, `date IS NULL` 0, malformed 0.
5. *"The two Date stand-ins are both needed."* Refuted by B17: the client's cutoff reads `Date.now()` only; the zero-argument constructor override was unreachable and is gone. A client that read `new Date()` would get the real clock, and the window fixtures (dated 2099) would turn red.
6. *"The deployed page spells the guard as the source does."* Refuted by building the client (`build-bundle.mjs`, `strip-comments.js`) in a throwaway worktree: `undefined` is `void 0`, 86400000 is `864e5`, `'` is `"`. The served-page check uses the bundle's spelling, and a self-test case says the source spelling does not satisfy it.

## Defects found in my own apparatus, kept

- The stand-in `fetch` recorded the POST in `requested`, so a written row read as two reads (6 fixtures red on the edited client). Cause read from the failure text, fixed: a POST goes to `posts`, a GET to `requested`.
- B3 (a no-states game is still a write) became NOT CAUGHT after `measureClient` overwrote `classify`'s `wouldWrite`. The mutated field was dead; the field was removed and B3 retired (38 breaks, not 39).
- B17 first broke the zero-argument `Date` constructor, which nothing calls: NOT CAUGHT. Moved to `static now()`.
- C17's first anchor matched twice (`.toISOString().slice(0, 10);\n}\n`); the harness refused it as designed and the anchor was lengthened.
- The client's smoke mutation harness first read the wrong stream (smoke prints a failing assertion on stderr): 0 of 5 "caught" was the harness, not the assertion. Fixed with a green control and both streams: 5 of 5.

## Verified here (sandbox)

- Fixtures against the PRE-change client text: 33 pass, **18 fail** (every refusal, the window at 8 days, the non-MLB window). Against the edited text: **51/51**.
- `--self-test` on the edited text: **38 of 38 breaks caught, 38 applied** (21 of the library, 17 of the client's text).
- The probe against a local mock relay (6 synthetic rows): edited client `PASS: checked 6 of 6 ... 0 of 6 read games (refused 3)`, exit 0; pre-change client `FAIL`, 3 still written, exit 3.
- `check-served-soccer-guard.mjs`: self-test 12/12, 6 of 6 breaks; on the REAL bundled bytes of `52a50568b` it prints `checked 5 of 5 guard tokens`, PASS; on the real bundled bytes of the commit before (`c52e3ceda`) `0 found exactly once`, FAIL, exit 1.
- Gates run here: `check:workflows` 82/82, `check:script-orphans` 3/3. `npm run check:docs` cannot run in the sandbox (needs the Fable build).

## Not verified here

- The served page itself and the full 2,325-row population: both need a runner (the sandbox cannot read `*.workers.dev`). Dispatch and results are in the section below once read.
- Peak and POST acceptance for the 17,397-state La Liga game (event 401882849): the runner's protections include no cap on the key-event span, and the owner did not choose one. Option (b) does not change that game's outcome if its final agrees.
- Whether `/archive/drama` accepts every arc the client posts: the relay is unchanged and this measures the client's decision to write, not the relay's acceptance.

## Runner results (read 2026-12-12 after the client deployed)

Client deploy: jubilant-bassoon `52a50568b`, deploy-gate run 49012831195 `success`; its own Confirm step printed `live site confirmed serving 2026-12-12b (attempt 1)`.

Comparison run **49013881361** (`success`, laboratory `043da558`, the client's `main` at `d72cc911`, relay classifier from `4b0eddf30`); evidence committed by the workflow as `631d830e`:
`outbox/client-soccer-reader-comparison-20261212T190615Z.log` and `.json`.

| what | read |
|---|---|
| step "The served page carries the tally guard and the 7-day window" | `served page: 2100798 bytes, 1 of 1 pages read; SW_VERSION 2026-12-12b`, `checked 5 of 5 guard tokens; 5 found exactly once`, PASS |
| coverage | `checked 2325 of 2325 scored soccer finals; read 2325, read failed 0` (population 2,325 in 16 sports; D1 returned 2,325, the census counted 2,325) |
| class (the reader on its own) | `{"agree":2325}` |
| the client as `_backfillOneDramaGame` calls it | `refused 0 of 2325 read games, would write 2325; of those writes, 0 differ from the stored final` |
| converted penalties | `449 games carry one; 0 of those events have no scoringPlay flag` |
| verdict | `PASS: checked 2325 of 2325; the client would write a differing final for 0 of 2325 read games (refused 0).` |

What this does and does not show:

- **The 449 penalty games are direct evidence for the claim made before the build** that the client needs no penalty filter: in 2,325 stored finals, every event whose type text is exactly `Penalty - Scored` carries ESPN's `scoringPlay: true`, so the client counts it. It counts events by that one type string; the runner's filter also matches `goal` in the text and abbreviation `g`, which this does not exercise.
- **`refused 0` is not evidence the guard works.** No stored final differs from what the reader rebuilds (the 2026-12-12 comparison already read 0 of 2,325 differing), so there was nothing for the guard to refuse. That the guard refuses is shown by the fixtures: `outbox/client-soccer-reader-selftest-20261212.log` (client `52a50568b`, run in the sandbox against that file and committed with its provenance in the header): 51 of 51 fixtures, of which W2 to W11 are the refusals, and `38 of 38 breaks caught (38 applied)`; against the client text BEFORE the change 18 of those 51 fail (recorded above, run in the sandbox, not committed as a log).
- **The served page carries the guard.** Before this, only the SW_VERSION of the deploy had been read; the five tokens are now read from the served bytes.
- **D1 `field-archive`, read 2026-12-12 after the deploy**, `SELECT sport, COUNT(*), MIN(date), MAX(date) FROM regular_season_games WHERE drama_arc LIKE '{%' GROUP BY sport` returned **no row, in any sport** (7,648 rows scanned). It also returned no row on 2026-12-11, so it does not distinguish before from after: it says no soccer row holds a client-written arc, which is the done condition's wording, not that the change caused it.

Not measured (Rule 91): one run on one runner at one time; what happens to the 559 NULL rows (read 2026-12-12) once visitors' browsers run the discovery loop (the client writes only when a visitor's browser runs the discovery loop, 20 rows per page boot, so nothing here shows a write happening); whether the window and guard change what the discovery loop does on the real queue, which would need a browser run on the served page with the relay's queue (D-1 and D-2 of the 2026-12-04 addendum, still open, are the reason that queue is mostly rows this path cannot read).
