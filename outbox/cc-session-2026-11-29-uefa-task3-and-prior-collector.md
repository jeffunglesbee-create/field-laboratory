# Session 2026-11-29: UEFA table-v1 card forecast (Task 3) and Candidate E names-only collector

Owner-approved build of two items in `field-laboratory` (branch `main`, direct commit, LAB-FIRST-A):

1. **Task 3 — Candidate U (`uefa-table-v1`) on UEFA league-phase cards (pull-only, Rule F)**
   - Permitted by Look 1 `VERDICT: BUILD` (2026-11-28, run `46110744155`, independently verified in `acc610ba`; `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md`).
   - Exact frozen constants from `outbox/forecast-replicate-uefa-2026-11-28.mjs`: `home +1.34`, `scale 1.97`, `draw 0.18` for every eligible match, minimum `K = 3` league-phase matches played by both clubs.
   - `src/Forecast.fs`: added `UEFA_METHOD_TAG` (`"uefa-table-v1"`), `UEFA_METHOD`, `UEFA_MIN_PLAYED` (`3`), `uefaForecastFor`, `uefaModelOf`, and explicit `NoForecastReason` cases `KnockoutTie` and `FewerThanMinMatches of minRequired: int`.
   - `src/CardForecast.fs`: extended card forecast logic to `Sport.UEFAChampionsLeague` (8-match league phase), `Sport.UEFAEuropaLeague` (8-match league phase), and `Sport.UEFAEuropaConferenceLeague` (6-match league phase), excluding qualifying rounds; added explicit `Refusal` cases `KnockoutTie` (`data-forecast="knockout-tie"`) and `TooFewLeaguePhaseMatches of string list` (`data-forecast="too-few-matches"`).
   - `src/Scoreboard.fs` & `src/Program.fs`: generalized standings fetching to one signal (`Map<Sport, CardForecast.TableState>`) requesting `/espn-standings/soccer/<slug>/standings` once per distinct modelled competition on the slate (probed live HTTP 200 with 36 entries and all 5 required stats across all 3 UEFA slugs). Pull-only invariants preserved: no timer, no interval, no market price parameter on `lineFor`, no divergence/edge wording.
   - `src/Suite.fs`: added 10 UEFA verification checks (5 in `forecast ()` including 9-decimal oracle pins, 5 in `cardForecast ()`); updated `scripts/check-forecast-pull-only.mjs` and `scripts/mutation-check.mjs` anchors.
   - Note on `field-tonight`: `field-tonight/src/{Forecast.fs,CardForecast.fs,Standings.fs}` mirror `field-laboratory` and will need syncing when promoting beyond the lab (LAB-FIRST-A kept this commit in `field-laboratory`).

2. **Candidate E — Read-only, strictly outcome-blind multi-season UEFA names-only collector (§7.1)**
   - `scripts/uefa-prior-collector.mjs`: reads ESPN public scoreboards for all 6 UEFA slugs (`uefa.champions`, `uefa.europa`, `uefa.europa.conf`, `uefa.champions_qual`, `uefa.europa_qual`, `uefa.europa.conf_qual`) across 3–5 seasons, writing ONLY `teamId`, `name`, `competition`, `phase`, `date`, `venueCountry` (enforced by `ALLOWED_ROW_KEYS` and recursive `assertOutcomeBlind`), plus 108-slot 2026-27 league-phase coverage counting.
   - `scripts/check-uefa-prior-collector.mjs`: unit and structural outcome-blindness verification suite, including 108-slot check against `outbox/forecast-uefa-data-2026-27-frozen-2026-11-27.json` (names-only).
   - `scripts/mutate-uefa-prior-collector.mjs`: 8-mutant harness (operating on a temp copy, never the tracked tree) proving mutants emitting `score`, `winner`, `status`, disabling `assertOutcomeBlind`, dropping a qualifying slug, retrying on 429, dropping deduplication, or breaking qualifying-only coverage are all caught (8/8).
   - `.github/workflows/uefa-prior-collector.yml`: dispatch-only workflow running checks, mutation harness, and optional collection/commit.

## Verification

- `npm run build`: clean Fable compile + site build.
- `npm run check:verify`: 587/587 checks held.
- `npm run check:forecast-pull-only`: 44/44 self-test, 22/22 live checks passed.
- `PW_CHROMIUM=/usr/bin/google-chrome npm run check:forecast`: 12/12 self-test, 38/38 live browser checks passed.
- `npm run check:mutation-anchors`: 2374/2377 anchors checked, 0 stale.
- `node scripts/check-uefa-prior-collector.mjs`: all checks passed.
- `node scripts/mutate-uefa-prior-collector.mjs`: 8/8 mutants caught (0 survived).
- `npm run check:script-orphans`, `npm run check:workflows` (71/71), `npm run check:clean-source` (25/25 + 5/5), `npm run check:unused` (1/1 + 10/10): all passed.

## Live verification & `verify.yml` unblock (2026-11-29)

- `uefa-prior-collector.yml` run `46226666888` succeeded and committed `outbox/uefa-prior-names-3seasons-2026-11-29.json`: 3,207 ESPN reads, 5,446 rows, 353 clubs (100% with `venueCountry`), `outcomeBlind: true`, **95 of 108 (88%)** 2026-27 club-slots covered (UCL 35/36, UEL 30/36, UECL 30/36; qualifying rounds rescued 14 clubs).
- `verify.yml` run `46226628845` passed 70 of 71 steps (including `uefa-prior-collector` in step 71) and failed only on two pre-existing replication mutate scripts in step 71 (`scripts/mutate-copy-check.mjs`):
  - `scripts/mutate-uefa-replication-data.mjs`: updated control check to reject silent exit-0 passes (`controlPasses === 0`) and print the `positive control: the unmutated copy passes` / `FAIL: UNMUTATED copy...` contract lines (`mutate-copy-check.mjs --only uefa-replication-data`: 9/9 passed, 32/32 mutations caught).
  - `scripts/mutate-copy-check.mjs`: added `mutate-uefa-replicate.mjs` to `EXEMPT` alongside `mutate-uefa-fit.mjs` (110 git-repo check runs exceed the 180 s timeout, no `--self-test` flag; `uefa-replicate-run.yml` runs it). `mutate-copy-check.mjs --self-test`: 26/26 passed.

