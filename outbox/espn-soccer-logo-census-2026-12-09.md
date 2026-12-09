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

`--served <url>` reads the deployed page and counts how many of the map's `"key": id` pairs stand in its text, which is the proof that a fix has shipped. The deployed page is the deploy workflow's esbuild output, which writes a non-ASCII character as an escape (`"alavés"` as `"alav\xE9s"`), so the page text is decoded for characters above 0x7F before the pairs are looked for; escapes of ASCII characters are left as written, so a decoded quote cannot make a pair out of text that is not one.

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

- `node scripts/espn-soccer-logo-census.mjs --self-test`: 84 of 84 checks, designed inputs and a fake ESPN end to end (retry, pool limit, soft-404 body, the corrected map offline, a served page missing pairs).
- `outbox/espn-soccer-logo-census-mutation-2026-12-09.mjs`: 37 mutations of the census, each run against its own self-test, anchors asserted unique and applied. The floor (the checks each row must turn red) was declared in the file before its first run. Output: `outbox/espn-soccer-logo-census-mutation-2026-12-09.txt`, 37 of 37 caught as declared, control 84 of 84.
- The first run, kept as `outbox/espn-soccer-logo-census-mutation-first-run-2026-12-09.txt`, read 30 of 33, and the three misses were three different kinds of defect:
  - `match-contained-one-way`: the self-test crashed on a null the mutant returned instead of naming two failing checks. Fixed in the self-test (null-safe), floor unchanged.
  - `different-index-html-ignored`: the run-level check was vacuous. It used the map that still holds the incident, which FAILs for its 404 whatever `index.html` says, so deleting the comparison left it green. Fixed: the check now uses the corrected map with a differing `index.html`. Floor unchanged.
  - `list-named-ids-not-used-as-records`: my floor was wrong. A live run reads the core record of every id the map uses, so only `--regrade` needs the record a team list supplies. Floor corrected from three checks to the one that depends on it.
- Row 34 (`logo-mismatch-proposes-nothing`) was added after the first live run (below) showed the grader proposing nothing for a LOGO-MISMATCH row. Its floor was declared before the check existed; the check was then run on the unfixed grader (81 of 82, the one red check), and the one-line fix made it 82 of 82.
- Rows 35 to 37 (`served-escapes-not-decoded`, `served-u-escapes-not-decoded`, `served-decodes-ascii-escapes`) were added after the served-page check was tested against the deploy workflow's own output. Its self-test had only read hand-written HTML with ASCII keys. Running the workflow's two build steps (`build-bundle.mjs`, then `strip-comments.js`) in a scratch copy of the client gave `"alav\xE9s": 96` for the map's `"alavés"`. Applied to that real output with the repaired map, the check found 252 of 252 pairs with the decode and 8 missing without it (`atlético madrid`, `deportivo alavés`, `alavés`, `ud almería`, `fc bayern münchen`, `borussia mönchengladbach`, `as saint-étienne`, `cf montréal`). The escape check was run red on the unfixed code (83 of 84) before the decoder was written; the ASCII-escape check cannot be red on code that decodes nothing, so its proof is row 37.

## Not covered (printed in every log)

An alias that matches no ESPN name (listed, not judged; a person reads the list); a club in none of the lists that were read (judged by its record alone); the pixels of any crest (a 200 is checked for the PNG signature, not decoded); ESPN after the run; the page's other soccer logo source (`sportsdbTeamLogos`: measured 2026-12-09, it is declared `{}` in the client source and never assigned, so today nothing is served from it).

## Results (2026-12-09)

1. **Live census, run 48278287514 (10:11Z).** `outbox/espn-soccer-logo-census-20261209T101106Z.txt` and its raw JSON: 260 entries on 141 ids, 533 reads, 0 retries, 0 errors. Verdict FAIL: 200 of 260 keys fail on 111 ids. 132 keys on 73 ids name a crest that answers 404 (BROKEN), 59 keys name another club (OTHER-CLUB), 7 keys sit in a group no record confirms (UNCONFIRMED), and 2 keys (`olympique lyonnais`, `lyon`) name id 5765, whose core record is Stetson Hatters with an NCAA crest URL (LOGO-MISMATCH). 60 keys pass. The client's Layer 3 check F03 had been red since 09:18Z on two of these 404s (ids 77 and 3843).
2. **The repair, from ESPN's own lists and none from memory.** `outbox/espn-soccer-logo-repair-2026-12-09.mjs` classifies every failing key and stops, writing nothing, if one is unclassified: 59 keys kept (they passed), 174 took the id ESPN's lists give by an exact or core-name match whose crest answers 200, 18 alias keys took the id of their sibling key (each pair with its reason in the tool's `ALIAS_OF` table, read by a person), 8 keys were removed because no id could be confirmed for them (`1. fc köln`, `köln`, `koln`, `hamburger sv`, `hamburger`, `us salernitana 1919`, `salernitana`, `dc united`). ESPN's lists spell three of those clubs differently from the keys ("FC Cologne" id 122, "Hamburg SV" id 127, "D.C. United" id 193) and Salernitana is in none of the thirteen lists read; the evidence per key is in the tool's `REMOVE` table. Seven of the eight keys named ids that answer 404 (3808, 3819, 5989) and never rendered a crest; `dc united` named id 221, Club Atlético Morelia, and drew that club's crest, so removing it replaces a wrong crest with the initials badge. Nothing that worked was removed. Whether to add keys spelled the way ESPN spells those clubs is the owner's.
3. **Regrade of the corrected map offline** against the recorded reads, client `0b4201d8`: PASS, 252 of 252 keys on 138 ids (228 MATCH, 19 MATCH-WEAK, 5 ALIAS-UNVERIFIED, 0 failing), `outbox/espn-soccer-logo-regrade-20261209T102711Z.txt`. A regrade reads the recorded crest and record statuses, not new ones; the served read below is the live one.
4. **Two defects in the instrument, both found by using it** (rows 34 to 37 above): the grader proposed nothing for a LOGO-MISMATCH row, and the served check could not match an accented key in an esbuild bundle. Both were fixed red-first.

5. **The served page and F03.** The census dispatched with `client_ref=main` and `served_url` set (run 48281838771, 10:31Z, lab `f202c84a`, evidence `outbox/espn-soccer-logo-census-20261209T103140Z.txt`): 431 reads, 0 retries, 0 errors; `served     252 of 252 of the map's "key": id pairs stand in the served page text`; the same coverage line as the regrade; verdict PASS. The client's Layer 3 job on the deployed page (run 48279974629, job 148223814797, 10:28Z): the F03 line is `✓` with `87 recorded over data-ready + 3000 ms, 15 with status >= 400, 15 accounted for by KNOWN_RESPONSES, 0 not`, and the job totals `38 pass · 0 fail · 4 skip · 0 flaky`. All six workflows on client `0b4201d8` are `success`. The client's CC-CMD for this fix is `docs/CC-CMD-2026-12-09-soccer-logo-ids.md` in jubilant-bassoon.
