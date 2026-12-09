# NBA client-path probe: two sentences now say the on-court line is retired (2026-12-09)

Change: `scripts/nba-client-path-probe.mjs`, two lines, two sentences, no code. Staged blob sha256[0:16] `3f9027defe17792e` (the worktree file has the same hash).
Read first: `outbox/retire-oncourt-stint-older-instruments-2026-12-09.md` (the row for this file), and field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`,
"LIVE PROBE RESULT 2026-12-09". The client commit that retired the line is jubilant-bassoon `a8ad9a8b`.

## What the two sentences said, and say now

| where | before | after |
|---|---|---|
| header comment, line 27 | `[ON COURT] is not judged: it is STAGED until U0 to U3 are read.` | `[ON COURT] is not judged: the client no longer prints it (retired 2026-12-09, field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, section 6).` |
| the coverage line every live log ends with, line 260 | `[ON COURT] not judged (STAGED, U0 to U3)` | `[ON COURT] not judged (retired from the client 2026-12-09; it prints no such line)` |

Why it is worth a commit: the coverage line is what a reader of a log takes the probe's reach from (Rule 91). After the client retire it would have told every later reader that the
on-court line is waiting for a reading, when the page no longer prints one.

What does not change: `TAG_RE` still lists `ON COURT` and the block rule still reads such a line, so the probe judges nothing different and would still read the tag if a line ever came back.

## Outputs run on the edited file (this tree)

| command | exit | printed | file |
|---|---|---|---|
| `node scripts/nba-client-path-probe.mjs --self-test` | 0 | `self-test: 65/65` | `outbox/nba-client-path-probe-self-test-after-retire-2026-12-09.txt` |
| `node scripts/mutate-nba-client-path-probe.mjs` | 0 | `64 of 64 mutations caught`; `coverage: 64 of 64 mutants applied (anchors unique, text changed); 64 turned exactly their declared red set; 56 of 65 cases are the declared red case of at least one mutant` | `outbox/nba-client-path-probe-mutation-after-retire-2026-12-09.txt` |
| `node scripts/nba-client-path-commit-step-test.mjs` | 0 | `coverage: 6 of 6 mutants as declared; 8 cases each, the control green on all 8 first` | `outbox/nba-client-path-commit-step-test-after-retire-2026-12-09.txt` |

## Not covered (Rule 91)

No check reads either sentence. Counted with `grep -c`: the old text (`STAGED, U0`, `STAGED until U0`) occurs 0 times in the probe, the mutation script and the commit-step test after the edit;
the new text (`retired from the client`, `prints no such line`) occurs once in the probe (the coverage template itself) and 0 times in the other two. The self-test's cases assert verdicts and
parsed lines, and no mutant anchors on the coverage clause. So the three green runs above show that the edit broke nothing; they do not show that the sentence is right. What shows that is the
diff above, read against the client commit.

A coverage-line pin (a self-test case that reads the clause, and a mutant that deletes it) was not added. This is a prose correction in an instrument that has no behaviour behind the words; a pin would
be a new check with its own mutation table and belongs to its own commit if the owner wants one.

Also not covered: the Playwright driver at the bottom of the probe (run on a runner, not by any mutant), and the rehearsal flake (task #106), which this commit does not touch.
