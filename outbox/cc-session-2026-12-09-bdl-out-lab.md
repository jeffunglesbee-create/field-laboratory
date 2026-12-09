# Session doc: BDL out, the laboratory's part (2026-12-09)

**Order, verbatim (2026-12-09).** "Bdl api key has been invalid for around six months", and in the same turn: "Or to put it more directly, don't use BDL for any process, item or feature".

The whole order is tracked in jubilant-bassoon `docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md`, section 13 (BUILD-ON-A: the Lineup Edge CC-CMD is where the provider's last two readers were filed). This file records what landed in field-laboratory.

## Part 1: what landed

| commit | what | proof |
|---|---|---|
| `754c62be` | `scripts/nba-ratings-source-probe.mjs` stops reading the provider (R3, the two drift expressions D1 and D2, its list in R4, its manifest fields); the harness drops M08 and M09 with the function they mutated; the workflow's header comment follows | self-test 30/30, harness 48 of 48, the whole driver run on fixtures with 0 of 10 requests to the provider, five mutants of a copy each turning the verifier red: `outbox/nba-ratings-source-probe-bdl-out-2026-12-09.txt`; amendment A5 in `outbox/nba-ratings-source-result-2026-12-09.md` |
| this commit | `src/Scout.fs`: Gate B's `Unanswerable` reason said "production reads BDL"; it now says "production has no source for it". The comment listing the gate no longer names the provider. `scripts/mutation-check.mjs`'s `gate-unanswerable-b` entry searches for that exact line, so its `find` string moved with it | `npm run check:mutation-anchors`: 222/222. `dotnet fable src/Laboratory.fsproj --outDir <scratch>`: exit 0, 65 source files, and the compiled `Scout.js` holds the new string. The browser gate that reads Gate B's reason (`gate-unanswerable-b`, mutation row) runs in verify |

## Part 2: left as recorded, on purpose

- `data/production-wiring.json` holds one dated excerpt of the client's text (the `MLB_STATS_RELAY` entry) whose window happens to include two lines that name the provider. It is a copy of production at the time it was imported by `import-production-tables.yml` (dispatch only), not a reader of anything. It is regenerated when that workflow is next dispatched; editing it by hand would make a verbatim excerpt not verbatim.
- `docs/` and `outbox/` keep every earlier mention. They are the record of what was true then.

## Part 3: coverage (Rule 91) and what is not proved

The probe's driver was run on fixtures, not on the network: the live paths run for the first time as re-read 1 of 2 (`trig_01XT8uKMGJSLNYnqmQ6axMDR`, moved from 13:35Z to 15:35Z so that the probe that runs is the edited one). The Scout string is proved by compile and by the anchor check; the rendered Gate B row is read by the lab's verify run on this commit.

## Part 4: open

The repository-wide guard that fails if a reader of the provider returns (task BDL-out 5) lands after the client and relay removals, in this repository and the two others, each with its own mutation first. This part is appended to when it does.
