# GIO phase four: the first real-game analysis (2026-12-26)

Plan: `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, execution order step 4. Contract:
`docs/GIO-INTELLIGENCE-CONTRACTS-2026-12-26.md`, section "The first analysis".

## The match

Chelsea 0-2 Aston Villa, 2026-12-21. ESPN event 401879202, BSD event 209689, ESPN teams Chelsea 363 and Aston
Villa 362. Aston Villa's J. Gomes was sent off (second yellow) in the 55th minute. The inputs in the suite are the
relay's shot and incident bodies for that event, read on 2026-12-26.

## Built

- `src/DismissalSwing.fs`: the share of the shots either side of a dismissal, method version 1, needs five shots on
  each side of the card, reports a move of twenty points or more.
- `src/Intelligence.fs`: `Period` (a named window, or within one match), `Occurrence`, `EventInput`, and
  `paragraph`, which writes a finding's claim, facts and other explanations as prose and adds nothing to them.
- `src/Suite.fs`: group "Dismissal swing", 12 rows, each with its counterexample.
- `scripts/mutation-check.mjs`: eleven `swing-` entries.

## The paragraph the record writes

"The shooting swung to Chelsea once Aston Villa were a player down. Aston Villa had a player sent off in the 55th
minute. Before it Chelsea took 8 of the 15 shots. After it Chelsea took 11 of the 13 shots. Still possible: Chelsea
were two goals behind and chasing the game. Between the last goal and the card Chelsea took 3 of the 6 shots. Still
possible: the changes Chelsea made in the 62nd minute. Between the card and those changes no shot was taken."

The finding is inferred, not measured. Both other explanations stay open: the record holds nothing that rules either
out, and the record says so.

## Checked here

- Build: 0 F# warnings.
- `VerifyMain`: 643 of 643.
- Eleven `swing-` mutations, each run alone and caught.
- `mutation-check --anchors`: 2796 of 2799 checked, 0 stale.
- `unused-check`: passed.
- Gate rows other than the full mutation table, run one by one from `scripts/gate-checks.mjs` with the page served:
  22 of 22 held; the harness self-test passed and `known-survivor` was still reported.
- Not run here: the full mutation table; `verify-full.yml` runs it on a runner after a push.

## Not verified

- One match. The method has not been run over a population of red cards, so how often it finds a move, and how often
  that move is the chasing effect, is unknown.
- The stored BSD copies of most past matches stop before full time, so the method answers `Unavailable` for them until
  the relay's full-time finaliser (built locally, not deployed) rewrites them.
- The analysis reads the relay's BSD shot and incident routes, not `/v2/gio`: GIO serves no shot or incident stream.
