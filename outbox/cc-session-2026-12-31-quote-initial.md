# Item 7 of the archive journalism work order: a quoted earlier write-up stops at an initial (2026-12-31)

**Pushed the same day, and corrected by the last section.** The relay's fix was deployed at 17:05 UTC. On the served briefs it
did less than this record's figures suggested: no brief prints a cut quote any more, 5 of the 12 that did print the whole
sentence, and 7 print no quoted line. "After the push" has the measurement and the cause.

**Not asked for by the owner.** Recorded here because the finding belongs to an open work order of this repository
(`docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md`), and BUILD-ON-A puts a finding an open work order covers into that
work order. This commit changes that document and adds this record. It changes no source.

## What was found

On 2026-12-31 the deployed relay served, for Preston 1, Boro 3 of 2026-12-12:

> In Preston's previous outing against Portsmouth on 2026-12-09, FIELD noted: "R."

The stored recap opens "R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth ...". The relay's sentence cutter ended the sentence
at the full stop after the initial. Found while checking field-tonight's soccer ask (item 6's companion change), which is what
puts these lines on the public page for soccer.

## Where the work is

- **The relay (built, its own commit `d187608d8`; local when this was written, pushed and deployed later the same day).** The fix, its check rows and mutants, a replay over
  every stored write-up the route may quote, and the full account of what was and was not verified are in field-relay-nba
  `outbox/cc-session-2026-12-31-quote-initial.md`. The figures item 7 cites (12,020 write-ups, 283 changed, 88 under 10
  characters, 12 of 515 served briefs, 10 of them soccer) are from that replay's committed output,
  `outbox/gio-quote-initial-replay-2026-12-31.out` there.
- **This repository (not built).** `firstSentence` in `src/ArchiveBrief.fs` is the mirror of the relay's cutter and is simpler
  than it: it ends a sentence at the first full stop, question mark or exclamation mark of any kind.
- **Three other cutters in the relay (not changed).** The relay has three more places that cut a first sentence, each with
  its own code; item 7 names them and what each returned for the Preston recap. Run at 15:38 UTC in the relay checkout: each
  place's expression, copied from its source line and given the stored recap's text, returned "R.", "R" (1 character, under
  the route's 20, so the line is dropped) and "R". None was changed. The relay's record lists the three source lines.

## Verified here, for this record

- `grep -n "firstSentence" src/ArchiveBrief.fs`: the definition (line 294) and two uses (lines 962 and 967), both inside `compose`.
- `grep -n "ArchiveBrief.compose" src/Suite.fs`: two call sites (lines 7451 and 7583). The rows around them require a callback
  clause to exist and to name the opponent; none checks where the quoted sentence ends.
- `grep -rn "ArchiveBrief\.compose" ../field-tonight/src/`: no match. The page uses this module's types and labels and never
  calls `compose`.
- `cmp src/ArchiveBrief.fs ../field-tonight/src/ArchiveBrief.fs`: silent, the two copies are the same bytes.
- `node scripts/cc-cmd-status-check.mjs`: 5 of 5 checks passed with the changed Status line.
- **The compiled cutter, run.** `firstSentence` is private, so it was run through a temporary copy of `build/ArchiveBrief.js`
  with `export` put before that one function (the anchor found exactly once; the copy removed afterwards). `build/ArchiveBrief.js`
  is dated 13:51:44 UTC, one second after `src/ArchiveBrief.fs`. Results:

  | text opens | returned |
  |---|---|
  | "R. Kavuma-Mcqueen secured a 1-0 win for Portsmouth ..." | `"R."` |
  | "Nikola Jokic averages 22.0 PPG this season. Denver hosts Utah." | `"Nikola Jokic averages 22."` |
  | "Michael Porter Jr. scored 30 as Denver won 113-110. ..." | `"Michael Porter Jr."` |
  | "Boston wore Miami down after halftime. Tatum hit four threes." | `"Boston wore Miami down after halftime."` |

  The first is the stored recap's own opening. The second and third were written for this probe; they are not stored texts.

## Not done, and why

The port to `src/ArchiveBrief.fs`. It would change a module with no reader, in two repositories that must stay byte-identical,
with new suite rows, mutation entries and a gate run in each, and no visible effect. Item 7 carries its done condition, due
before any page shows `compose`'s callback clause.

## Not verified

- How often the F# cutter would cut a real stored text short was not measured: the four texts above are the whole run. The
  relay's replay answers that question for the relay's cutter only.
- **The confidence gate, in full.** `node scripts/confidence.mjs --quick` ran at 15:38 UTC on the tree of this commit: the 13 rows that
  need no browser and no build all passed, the three record rows among them ("every governed commit paired source with
  outbox", "this session wrote its outbox", "source changes arrive with an outbox entry"). The 10 browser and build rows were
  not run; the gate says of this mode "This is NOT a pass". This commit changes a work order and adds this record. Of the rows
  not run, one reads documents: "doc claims are compiler-verified, not prose" (`scripts/proof-check.mjs`); the change adds no
  proof block.

## After the push (2026-12-31): the measured result, and a correction

Times are UTC. Everything measured here was measured in the relay's checkout; its record
(`outbox/cc-session-2026-12-31-quote-initial.md` there, "After the push") has the full account and the evidence files.

- **Pushed and deployed.** The relay's `d187608d8` was pushed at 16:24 with its other commits on the owner's "Yes, push all four
  once the run passes" and deployed at 17:05 (run `52999080863`, success). The note the owner answered gave counts of waiting
  commits and did not name this one; the work order's ruling note says what the owner had and had not been told.
- **What the deploy changed on the served briefs** (the same 512 briefs of 11 slates, read at 15:01 and at 17:16): 12 printed a
  quote cut at an initial before, none after. 5 of the 12 print the whole sentence. 7 print no quoted line.
- **Cause of the 7.** The brief keeps a clause only while the paragraph holds 3 numerals or fewer. The whole sentence carries a
  score and a minute; with the date in the quoted line's lead the paragraph would hold 4, and the clause is left out. Tested for
  all 12 changed texts with the relay module's own budget: 12 of 12 give the served text.
- **The figure this record cited, corrected.** "12 of 515 served briefs" counted a brief when its text held the old quote. It
  never built the brief with the new one, so it could not see the limit. 515 is the number of asks; they cover 512 distinct games.
- **For this repository's port.** `compose` in `src/ArchiveBrief.fs` applies `enforceNumeralBudget 3` and `countNumerals` counts
  a word with a digit, as the relay does (read here, 2026-12-31; `compose` was not run on these texts). The work order's item 7
  now says the port's rows must state whether the callback clause is kept, not only where the sentence ends.
- **The recap writers' packet still carries the whole sentence.** The 12 packets were built from the served answers at 17:42:
  each has a callback line that ends with a whole served excerpt, the 7 whose brief prints no quoted line among them (the
  relay's `outbox/gio-journalism-packet-twelve-2026-12-31.out`). What a writer does with it was not measured; no model call
  was made.
- **Not decided.** Whether a quoted line should count against the numeral limit, or be shortened to fit. That is a rule of the
  brief; nothing here or in the relay changes it.

