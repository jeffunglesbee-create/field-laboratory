# The drama backfill proof covers basketball (2026-12-26)

Owner: "The backfill should've covered nba". The relay change and its evidence are in `field-relay-nba`
`outbox/cc-session-2026-12-26-nba-drama-backfill.md`; the proof of it is here (LAB-FIRST-A).

- `scripts/check-drama-backfill.py`: a `basketball` scenario. Failed first on the relay's script as it was (NBA stored
  0 without a read; a bare-seconds clock read as minutes). Covers both leagues, the path asked, the final the plays must
  rebuild, ESPN's running score ending off, an old and a new disagreement, a summary with no home team, 403 and 404.
  The stand-in now answers basketball with scoring plays instead of the MLB body. 171 of 171 in 13 scenarios.
- `scripts/mutate-drama-backfill.py`: eight basketball breaks added, two reader anchors renamed, D40's anchor narrowed
  to the soccer line. 66 of 66 caught.
- `scripts/probe-client-soccer-reader.mjs`: its example of a sport the runner does not read was NBA; now NHL, which
  holds for the script before and after. Rehearsal 22 of 22 against both.

Not run here: the full mutation table (`verify-full`). Pushed: no. `verify.yml` checks the relay out at main, so the new
scenario is red there until the relay commit is pushed; push the relay first.
