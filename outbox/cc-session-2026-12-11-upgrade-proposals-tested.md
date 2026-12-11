# Session 2026-12-11 (later): four proposed upgrades to Part B, tested before adoption

**Scope:** field-laboratory documents only. HEAD before: `ebfdd929`. Reads: D1 `field-archive` (read only), field-relay-nba `scripts/drama-backfill.mjs`, jubilant-bassoon `src/legacy/field.js`, one relay route through `probe_relay_route`.
**Code changed:** none. **D1 writes:** none. Nothing is adopted into a build: the addendum in `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md` records verdicts, and Part B stays as specified.

## Verdicts (the CC-CMD addendum carries the tables and the commands)

1. **Offline capture of NBA/NHL/NFL/CFB play-by-play:** not adopted, owner ruling needed. The backfill's `dramaScoreLive` has no basketball, hockey or football branch (only `mlb`, `wnba`, `afl` and a soccer `else`); the client's live scorer does. The output would be the scorer applied to a model nothing has checked, which is a new drama model for four sports (the product gap named in `outbox/drama-not-scored-2026-11-15.md`), not a verification of a fit. Bulk play-by-play: Rule 78 and Rule 45, flagged.
2. **Period and late-game inputs:** the direction is supported by the scorer's structure (WNBA maximum 74 = tied in overtime, soccer maximum 78 = tied at 90+ with stoppage time); "sharply separates" is not measured; the inputs are not in D1 or on `Desk.Game`.
3. **Closing odds:** refuted on the available ground truth; the favourite-versus-upset gap at the same margin band is at most 1.8 points (MLB, WNBA), and the scorer has no odds term.
4. **A range instead of an integer:** adopted in form as an empirical 10th-to-90th percentile interval; "mean plus or minus the mean absolute error" is rejected because it covers 79%, 50% and 87% of games in the three soccer buckets.

## Found by the same probes

Serie A, EFL Championship, FA Cup, EFL Cup and EFL Trophy (628 finals) are NotScored because `classifySport` matches names by substring and none of those names contains a matched word; every row carries an `espn_event_id`, and the relay's ESPN summary route answers 200 for an EFL Championship event under the slug the scorer uses. The defect was named on 2026-11-02 and 2026-11-03 and carried forward without a CC-CMD. If the owner takes the fix, Part B has no soccer population left. Not shown: that `keyEvents` is present in those summaries (the probe tool truncated the body).

## Verified, and not

- **Verified here:** every number in the addendum's table was produced by a D1 query or a source read in this session; the classifier's matching rule was read from the source.
- **Not verified:** spread cover and three-way soccer prices (odds); the sports with no ground truth; whether a range lowers the `'326` surface (Rule 45); `keyEvents` for the five competitions.
- **Not run:** `scripts/confidence.mjs` (documents only); the pre-commit fast gate is the commit's check.

## Next step

One owner decision: take the classifier fix. It is a field-relay-nba CC-CMD (a producer whose writes are final, Rule 87.4 and Rule 70), with a `keyEvents` probe as its first task and the D1 count of those 628 rows as its done condition. It is not written; it extends what the relay computes, so it waits for the owner's go.
