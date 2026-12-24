# Session 2026-12-24: first version of the college zone map

Owner: "Build the first version of the map if not done already". No earlier map in any attached repository (searched).

## Built
- `scripts/cfb-map-lib.mjs`: two offenses' shares going into one game; passes pulled toward the league, run direction with the venue removed; penalties read from the share test's result. Plays of the game itself are left out.
- `scripts/cfb-map-run.mjs` (runs on a relay runner; prints only two teams' shares, the league's and counts), `scripts/cfb-map-page.mjs` (draws the page from those numbers).
- `scripts/check-cfb-map.mjs` (synthetic data only) and `scripts/mutate-cfb-map.mjs` (18 of 18 mutations caught).

## Not this
A prototype page in JavaScript, not ported to F# or to any site. Offense only: the share test found the defense side adds almost nothing.

## Found on the first real run (relay run 51613851549)
The legend line for short and deep was first built from the smallest and largest air yards, which are junk in some rows (a deep pass at -75). It now uses the distance that best separates the two, stated only if it holds for 99% of passes.

Colour key kept on one line on a phone. The run log now also prints each team's counted run directions at home and away (not on the page), to check the headline against the stadium stat crew.

## Result: Wyoming vs Tulane, New Mexico Bowl (2026-12-24)
- Relay run 51615429429, `test = map`; numbers `outbox/cfb-map-2026-12-24-wyoming-tulane.json` (sha256 14150d02535be99e6a8def86aa56f02d819dde64c92e9001ad1ad16a64a13dcd, equals the run's line); page `outbox/cfb-map-2026-12-24-wyoming-tulane.html`.
- Short and deep: best separator 20 air yards, true of 99.93% of 49,451 passes with a distance.
- Headline check (run log, counted, not on the page): Wyoming runs up the middle 32.5% at home (169 runs) and 44.8% away (223); right 43.8% and 28.7%. The map's venue-removed figures are 47.9% middle and 28.7% right.

## Result: San Diego State vs UNLV, Hawaii Bowl (2026-12-24)
- Owner: "Make the same map for tonight's Hawaii Bowl". Relay run 51617098787; numbers `outbox/cfb-map-2026-12-24-san-diego-state-unlv.json` (sha256 b22231f6b39d7b237c7c14bdd52037ebee2773e623badbde4dc6d58b09e25dbb, equals the run's line); page beside it.
- Counted runs up the middle (run log, not on the page): San Diego State 50.0% home, 60.5% away (map 61.1%); UNLV 51.6% home, 60.8% away (map 58.4%).
