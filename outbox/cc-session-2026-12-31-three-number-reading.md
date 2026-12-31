# The brief's three-number limit and a quoted line: the reading recorded

Date: 2026-12-31. One paragraph added to `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md`, under "Rulings and holds".
No code changed.

## What is recorded

- **The question, in my words to the owner at 18:31 UTC:** "Whether a quoted line should count against the 3-number limit."
- **The owner's answer:** "Yes", then "To all, for all".
- **My reading, told to the owner at 20:00 UTC:** a quoted line counts, and nothing changes. The owner's later messages did not
  correct it.
- **What the limit does today:** of the 12 soccer briefs read on the deployed relay on 2026-12-31, 5 print the quoted line whole
  and 7 leave it out, because its numerals would take the brief past three.

## Why it is written as a reading

A yes does not choose between the two answers to a "whether". The paragraph says so and labels the reading as mine. If the owner
meant the other answer, that a quoted line does not count, the change is to the relay's brief for every sport, and nothing has
been built that would have to be undone.

## Verified, and not

- The two quoted sentences of mine were read back from this session's transcript (18:30 and 20:00 UTC) before being written here.
- The 5 and 7 are the figures of the relay's record of that day's deployed read
  (`outbox/cc-session-2026-12-31-quote-initial.md` in field-relay-nba: "5 of those 12 print the whole sentence; 7 print no quoted
  line at all"). The record was read for this note; the briefs were not re-measured.
- Checks run before the commit: `node scripts/cc-cmd-status-check.mjs` and `node scripts/confidence.mjs --quick` (results in the
  commit message).
