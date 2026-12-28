# The process finding follows the relay's shot rule (2026-12-28)

Owner, 2026-12-28: "Release" (the hold on shots, the relay deploy and the laboratory and tonight halves), then "Adapt to the
parallel session, not the other way round". The parallel session's `src/shot-figures.js` in field-relay-nba is the one
definition of a counted shot and of when a count is worth stating; the laboratory's `processVsScoreboard` now follows it.

## Found (probed, not read)
`outbox/gio-process-trigger-rate-probe-2026-12-28.out` in field-relay-nba runs the relay's production function over 80
sampled matches ("checked 80 of 80 sampled matches"): the finding fired on 6 of 63 decided matches, 3 on xG and 3 on shots
alone, where the pass-2 rule fired on 11 of 63. The laboratory's copy (`src/ArchiveBrief.fs`, taken from the antigravity pass 2)
still had the old rule: it fired on a 40 % shot share or an xG gap of 0.75, said "(n shots to m)" every time, and always
claimed "carried the better of the chances".

## Changed
`src/ArchiveBrief.fs`:
- `ProcessSnapshot` gains `UnreliableXgShots`: counted shots whose xG BSD marks as estimated or does not give. Above zero the
  match is not read on xG, and the limits say so.
- `processVsScoreboard` words a shot count only where the relay's rule does (the side with more shots is not ahead, has at least
  twice the other's and at least 10). It fires on shots alone only when xG cannot be used, or the side with more shots also had
  at least as much xG. The claim says "carried the better of the chances" only for an xG gap of 0.75; on shots alone it says
  "took the points on the smaller share of the shots". An exact tie in xG reads "xG was level at A each".
- The function is total: no arm of the final match is unreachable.

`src/Suite.fs`: the existing row takes the new field; seven rows are new, each with a counterexample. Three use the summed figures of the
relay's real captures (Schalke 2-1 Gladbach, Lyon 1-2 Marseille, Stoke 1-2 Wrexham). Four are built to cross one bar each
(estimated xG, an exact xG tie, a winner with twice the shots and unusable xG, nine shots to one).

`scripts/mutation-check.mjs`: 11 entries (`process-*`), each naming the row that must catch it.

## Checked
Suite: 708 of 708 hold (701 before this change). Fable build: 0 warnings, 0 errors. The 11 new mutations: 11 of 11 CAUGHT on
the named row, 0 survived, tree restored clean (record: 12 of 12 checks passed). Anchors: 2849 of 2852 checked, 0 stale.
Not run here: the full mutation table (`verify-full.yml` runs it on a runner).

One slip, recorded: a command meant to list the new ids started the whole mutation table instead. It was stopped during its
self-test, before any mutation was applied, by process id; the tree was identical afterwards (`git diff --stat` unchanged).

## Not done, and where it is filed
The relay deploy (field-relay-nba `4ad09188`) and its post-deploy probe are recorded in the relay's own session doc. The
editorial block and the lineups writer wait for the owner (field-relay-nba `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`,
`docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`).
