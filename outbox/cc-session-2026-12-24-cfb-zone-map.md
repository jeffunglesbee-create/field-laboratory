# Session 2026-12-24: first version of the college zone map

Owner: "Build the first version of the map if not done already". No earlier map in any attached repository (searched).

## Built
- `scripts/cfb-map-lib.mjs`: two offenses' shares going into one game; passes pulled toward the league, run direction with the venue removed; penalties read from the share test's result. Plays of the game itself are left out.
- `scripts/cfb-map-run.mjs` (runs on a relay runner; prints only two teams' shares, the league's and counts), `scripts/cfb-map-page.mjs` (draws the page from those numbers).
- `scripts/check-cfb-map.mjs` (synthetic data only) and `scripts/mutate-cfb-map.mjs` (15 of 15 mutations caught).

## Not this
A prototype page in JavaScript, not ported to F# or to any site. Offense only: the share test found the defense side adds almost nothing.
