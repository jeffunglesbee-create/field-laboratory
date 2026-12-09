# The ESPN soccer logo census (lab instrument for the client's SOCCER_ESPNID map)

Written 2026-12-09. LAB-FIRST-A: the instrument lives here; the client keeps the map and the page.

## Why

The client's Layer 3 judge F03 has failed since 09:18Z on two 404s from ESPN's CDN: `https://a.espncdn.com/i/teamlogos/soccer/500/77.png` and `.../3843.png`. No `KNOWN_RESPONSES` entry and no CC-CMD names them (searched by content in all three repos, 2026-12-09: `SOCCER_ESPNID`, `teamlogos/soccer`, `espncdn`; the only hits are the client's own HANDOFF and the null-window session doc that recorded the red).

The URL is built by `getTeamLogo` in the client's `src/legacy/field.js` from a hand-written map, `const SOCCER_ESPNID`, whose comment says it "covers all 5 major leagues + MLS" and that `onerror` "handles any missing IDs gracefully". Nothing in the repo reads those ids against ESPN. Two things follow:

1. Two 404s are the visible part. A wrong id that answers 200 with another club's crest is invisible to F03 and to every other check. The map already shows one: Sunderland and Leicester City share id 375, so at most one of them can be right (the census reads which).
2. The repair is every id, read against ESPN's own records, not two.

Measured on the real source before any ESPN read (offline, 2026-12-09): the literal holds 260 entries, 259 distinct keys (`ac milan` appears twice with the same id), 141 distinct ids, 0 tokens the scan cannot read; the builder's URL template stands once in `src/legacy/field.js` and once in `index.html`; the two copies of the literal are byte-identical.

## What it is

`scripts/espn-soccer-logo-census.mjs`, run by the dispatch-only workflow `.github/workflows/espn-soccer-logo-census.yml` (a runner: this sandbox cannot reach `a.espncdn.com`). It reads, for every distinct id of the map, the CDN crest (status and PNG signature), the core-API record (which club ESPN says the id is) and, from the team lists of 13 leagues, which id ESPN gives a club by its name. It grades every key:

| verdict | meaning | fails the run |
|---|---|---|
| MATCH | the key equals, or equals once club-form words and numbers are dropped, a name form of the id's record | no |
| MATCH-WEAK | the key shares every word of the shorter name with the longer ("athletic bilbao", "Athletic") | no, listed |
| ALIAS-UNVERIFIED | no ESPN name matches, in a group another key confirms ("spurs") | no, counted and listed for a person to read |
| OTHER-CLUB | the key names a different club in ESPN's lists; carries that club's id as a proposal when that id's own crest answers 200 | yes |
| BROKEN | the id's crest does not answer 200 with a PNG | yes |
| NO-RECORD | a crest, and no core record to check the name against | yes |
| UNCONFIRMED | no key of the id is named by its record | yes |
| AMBIGUOUS | the key names more than one listed club | yes |
| LOGO-MISMATCH | the record's own crest is not the URL the page requests | yes |

The log ends with the bare verdict (PASS, FAIL, VOID, NOT JUDGED), prints `checked N of N map keys on M distinct ids` with the MATCH, MATCH-WEAK and ALIAS-UNVERIFIED counts (Rule 91), and the list of everything it did not judge. The raw responses are committed beside the log, so a corrected map can be graded offline before it is pushed:

```
node scripts/espn-soccer-logo-census.mjs --client <checkout> --regrade outbox/espn-soccer-logo-census-raw-<UTC>.json
```

`--served <url>` reads the deployed page and counts how many of the map's `"key": id` pairs stand in its text, which is the proof that a fix has shipped.

## Premises (Rule 100), each with the command that tried to refute it

1. The page requests the URL the census requests: the template string is counted in the checkout's own source, once or NOT JUDGED (measured: 1 and 1).
2. The literal is read in full: any token the scan cannot read is NOT JUDGED before a single ESPN read (measured: 0).
3. `index.html` carries the same literal: compared as text, a difference is FAIL (measured: identical).
4. A core record's id is the id asked for: compared, else no record.
5. The record's own crest is the page's URL for that id, else LOGO-MISMATCH.
6. The census can see a good id and a bad one: C0 (Barcelona, 83, must grade MATCH), C1 (id 99999999 must read as missing in the CDN and in the core API; a timeout is not "missing"), C2 (a designed wrong id through the live grader must come out OTHER-CLUB). Any failing is VOID.
7. A team list is a list: the six top-flight lists must answer 200 with at least 10 teams; the seven lower-tier lists are best effort and the log says which answered.

The shapes it reads were read from ESPN on 2026-12-09 (core record of id 93, Athletic Club; of id 83, Barcelona; the first items of the La Liga team list). Fields: `id`, `displayName`, `shortDisplayName`, `name`, `location`, `nickname`, `abbreviation`, `slug`, `logos[].href`; the list is `sports[0].leagues[0].teams[].team`, with `season.year` 2026.

## Proof that the instrument can fail (Rule 90)

- `node scripts/espn-soccer-logo-census.mjs --self-test`: 80 of 80 checks, designed inputs and a fake ESPN end to end (retry, pool limit, soft-404 body, the corrected map offline, a served page missing pairs).
- `outbox/espn-soccer-logo-census-mutation-2026-12-09.mjs`: 33 mutations of the census, each run against its own self-test, anchors asserted unique and applied. The floor (the checks each row must turn red) was declared in the file before its first run. Output: `outbox/espn-soccer-logo-census-mutation-2026-12-09.txt`, 33 of 33 caught as declared.
- The first run, kept as `outbox/espn-soccer-logo-census-mutation-first-run-2026-12-09.txt`, read 30 of 33, and the three misses were three different kinds of defect:
  - `match-contained-one-way`: the self-test crashed on a null the mutant returned instead of naming two failing checks. Fixed in the self-test (null-safe), floor unchanged.
  - `different-index-html-ignored`: the run-level check was vacuous. It used the map that still holds the incident, which FAILs for its 404 whatever `index.html` says, so deleting the comparison left it green. Fixed: the check now uses the corrected map with a differing `index.html`. Floor unchanged.
  - `list-named-ids-not-used-as-records`: my floor was wrong. A live run reads the core record of every id the map uses, so only `--regrade` needs the record a team list supplies. Floor corrected from three checks to the one that depends on it.

## Not covered (printed in every log)

An alias that matches no ESPN name (listed, not judged; a person reads the list); a club in none of the lists that were read (judged by its record alone); the pixels of any crest (a 200 is checked for the PNG signature, not decoded); ESPN after the run; the page's other soccer logo source (`sportsdbTeamLogos`).

## Next

Dispatch the workflow on `main`, read the committed log, correct every failing id in the client from ESPN's own proposals (unmatched keys are reported, never guessed), regrade the corrected map offline against the committed raw, push the client, then dispatch again with `served_url` set and read F03 on a deployed Layer 3 run.
