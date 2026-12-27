# The sentences that count shots beside a red card (2026-12-27)

Owner: "Yes, push the lab change and fix the wording, lets be more careful and not constantly make changes like
previous instances, don't parse the statement too heavily, follow through"

## Found
Read from the 229 public texts and the 260 stored matches before the change:
- "took 1 of the 1 shots" or "0 of the 1" on 108 of 229 pages, "0 of the N" on 21 and "N of the N" on 98 (N above 1).
- "made the first changes" in 163 texts, while 124 of 217 stored matches with a later change had one substitution at
  the first change minute.
- "moved by 1 points" (2) and "moved by 0 points" (1).

Left as they were: "about 100% of the time" (26, accurate) and possessives such as "Betis's" (13).

## Changed
`src/DismissalSwing.fs`, words only. Numbers, data, sources, tests and the kind of answer a match gets are unchanged,
so the method stays version 3.
- One shot is "the only shot", two of two "both shots", all of them "all N shots".
- A side that took none of a spell is told from the side that took them all.
- The added-time sentence becomes two sentences when its two halves have different sides.
- One substitution is "the change" or "that change".
- "1 point", and "less than 1 point" for a share that did not move.

## Checked
- 11 new suite rows. They and 3 updated rows failed before the change (14 failing); 687 of 687 hold after it.
- 9 new mutations. 41 of 41 mutations on this method caught (the run prints 42 of 42 with its own self-check).
  2837 of 2840 anchors checked, 0 stale.
- 260 stored matches rerun: 213 read differently, none changed kind, and none still says "0 of the", "N of the N" or
  "moved by 0 (or 1) points".
- Gate rows other than the full mutation table: 22 of 22 held. Not run here: the full mutation table
  (`verify-full.yml` runs it on a runner).

The page side is in field-tonight's record of the same date.
