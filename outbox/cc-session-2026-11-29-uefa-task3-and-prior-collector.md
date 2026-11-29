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
