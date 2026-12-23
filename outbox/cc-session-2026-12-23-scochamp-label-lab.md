# 2026-12-23 — two verify jobs red after the Scottish Championship addition

**Found:** verify run 51370177865 failed in `client-soccer-reader` and `drama-backfill`. Both read the relay's default branch, which gained `scochamp` (ESPN `sco.2`) today.

**Fixed here:**

- `scripts/check-client-drama-sports.mjs`: "Scottish Championship" is named in `EXCLUDED`. The relay serves it on demand only, and `ARCHIVE_DB` held 0 rows with that label in both game tables (read 2026-12-23).
- `scripts/mutate-drama-backfill.py`: D34's anchor follows the relay's longer line.
- `scripts/mutate-client-drama-sports.mjs`: with a label in `EXCLUDED`, the mutant that ignores the table also turns S26 and S28 red; the declared set now follows whether the table is empty.

**Checked locally:** every `run` step of the two jobs, on a clean clone with the client and relay working trees: all exit 0.

**Gap:** no scenario of the drama-backfill harness holds a Scottish Championship game.

**When the label must move to the client's list:** the first time a path writes an archive row with it.
