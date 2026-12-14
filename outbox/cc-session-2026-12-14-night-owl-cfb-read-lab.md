# Session 2026-12-14: the Night Owl College Football read, on a runner (lab build)

Rule 67 entry for the laboratory's half of round 3 of Task 1 of jubilant-bassoon
`docs/CC-CMD-2026-11-26-night-owl-sport-label-predicates.md` (the weekly count of `CFB` Night Owl briefs written since the fix). This is a new
file. It records what was BUILT and what was verified before any live run. The live counts are recorded in the client's
`outbox/night-owl-college-football-after-2026-12-14.json` and in that CC-CMD's Status, not here.

## Why a runner

Rounds 1 and 2 read `ARCHIVE_DB` with the Cloudflare D1 connector of the authoring session. On 2026-12-14 the connector answered that the user needs
to sign in, on the first call and again on a reconnect, and `*.workers.dev` is outside the session's egress allowlist. What a runner has is the
relay's `POST /d1/execute` (header `X-FIELD-Relay`, secret `RELAY_SHARED_SECRET`, body `{sql, params}`). That route is a write path to production
`briefs` as well as a read, so the read below is built to be unable to write, and to show that it cannot.

## What was built (this repository only)

- `scripts/night-owl-cfb-read.mjs`
  - Five single-SELECT statements, each sent with its lower bound bound as `?`: the labels of Night Owl briefs since the boundary (L1) and since
    2026-01-01 (L2); the CC-CMD's re-run query for `CFB` since `2026-11-26 22:46:00` (A); the same text since 2026-01-01 as the positive control
    (A0); the three UEFA labels' xG and possession counts since `2026-11-30 12:22:00` (U, information and not a gate).
  - No statement selects `brief_text` as a column. `ALLOWED_KEYS` names the result keys (labels and counts). The self-test runs every statement on the fixture
    and fails if a result row carries another key, and shows that a statement selecting text is flagged. The live read sends only those constant statements.
  - `d1()` refuses before a byte is sent unless the statement is one SELECT with no semicolon, refuses an empty secret, requires `success: true` and
    a `results` array, and redacts the secret from any error it prints.
  - Seven controls run in every live read; a failed one makes the verdict `NOT ESTABLISHED: <codes>` whatever A says: the window holds some Night Owl
    brief of any label, the label `CFB` is stored, the all-time control finds at least 20 briefs, the control predicates fire on them, the window is
    within all time, and the window count and the all-time count each agree with the label list.
  - Verdict, in the code's order: n = 0 reads `NOT READ`; xG or clean sheet above 0 reads `FAIL` at any n (more rows cannot undo a count); n below 3
    reads `NOT READ`; stripped `goal` above 0 reads `REVIEW` (the context of each hit is to be read); otherwise `PASS`.
  - Prints a coverage line and one JSON line between `NIGHT_OWL_CFB_READ_JSON_BEGIN` and `NIGHT_OWL_CFB_READ_JSON_END`. A failed read is a named
    check with exit 1.
- `.github/workflows/night-owl-cfb-read.yml`: dispatch only, `contents: read`; runs `--self-test`, then the read with `RELAY_SHARED_SECRET`. It
  commits and uploads nothing; the evidence is the run's job log.
- `outbox/night-owl-cfb-read-file-mutants-2026-12-14.mjs` and `.txt`: the file-level mutation record described below (a record, wired into no workflow).

## Verified before any live run (artifact for each)

| claim | artifact |
|---|---|
| the statement is the CC-CMD's printed query | a command parsed the fenced `SELECT` after "The re-run query for Task 1" in the CC-CMD and compared it with `SQL_CFB` (whitespace collapsed, `?` replaced by the quoted boundary): `691` bytes each, `true` |
| that comparison can say "different" | the same command on three one-change copies: `sport = 'cfb'` reads `false`, `>` for `>=` on the bound reads `false`, one `REPLACE` dropped from `goal_stripped` reads `false` |
| the UEFA predicates are round 2's | the three predicates (`xG`, possession with a literal percent sign, possession word) occur in both the round-2 artifact and `SQL_UEFA` |
| the statements read a real engine as an independent oracle does | `node --no-warnings scripts/night-owl-cfb-read.mjs --self-test`: `31/31 checks passed`, exit 0 (in-memory SQLite from Node 22, 16 fixture rows, a row exactly on each boundary) |
| the statements can be made wrong | the self-test's first line, `21 statement mutants`, and its check `21 of 21 applied exactly once, 21 of 21 killed` |
| the verdict table can tell a wrong rule from the right one | `12 verdict rows against 6 wrong rules`; `6 of 6 wrong rules fail it` |
| each control trips on its own fault | seven fault scenarios, each tripping exactly the controls it names (the self-test's `controls:` lines) |
| the door cannot write | a stub that counts requests and executes only SELECTs: nine writes and malformed statements are refused with no request sent; no secret is refused; a 401 and a 500 fail as named; the secret is not echoed; `9 requests to a stub` in all |
| the self-test itself can fail | `outbox/night-owl-cfb-read-file-mutants-2026-12-14.txt`: 13 breaks of a copy of the script (door, verdict floor, verdict rule, secret header, redaction, controls, the key set), `13 of 13 file mutants caught; 0 not caught or not applied`, the unmutated copy passing first |
| the mutation record's own refusals work | on a temporary copy of the layout, a script whose self-test fails printed `STOP ... no mutant was run`, exit 1; a script with a duplicated anchor printed `NOT APPLIED ... anchor found 2 times`, `12 of 13`, exit 1 |
| the lab's gates take the new files | pin `listed 77 pin 77 equal true` and no `night-owl-cfb-read` command in the guard's list; `check:workflows` 82/82; `check:script-orphans` 3/3; `check:import-purity` 3/3; `check:clean-source` 5/5; the pre-commit hook runs the rest at commit |

The first run of the file-level mutants caught 9 of 13. Three door breaks (a second statement allowed, a non-SELECT allowed, no secret sent) crashed
the self-test instead of failing a named check, and a broken door would have let a `DELETE` reach the fixture, so the stub now executes only SELECTs and
records any write. Adding `brief_text` to the allowed keys was never tested. The stub, the wrapped throws and a key-guard check were added, and the
second run caught 13 of 13. All four were found by the file-level mutants and by nothing else.

## Premises tried against a refutation command before they were written down (Rule 100)

- "The CC-CMD's printed SQL is what the script sends": tried with the comparison command above; it held, and it reads `false` on each of three one-change copies.
- "`CFB` is the stored label": taken from round 2's reads (2026-12-07), and re-asked by the live read's L1 and L2 statements and the `label-stored` control.
- "A window with no Night Owl brief of any label would make the count vacuous": the `window-not-empty` control makes that a named failure and not a quiet zero.
- "The read-only door is enough": no. The door refuses non-SELECTs on the client side, and the relay's `/d1/execute` is the only thing standing on the
  server side. That second part was read from the relay's source this session (the route binds `params` and answers `{success, results}` for a SELECT)
  and not run until the first live dispatch.

## Not verified, and what would verify it

- **The live counts.** No request has reached the relay when this entry is written. Verify: dispatch `night-owl-cfb-read.yml`; the job log's coverage
  line must read five statements read, no `NOT ESTABLISHED`, and the JSON between the markers carries the counts.
- **That the lab's `RELAY_SHARED_SECRET` is current.** The first live dispatch is the test: a 401 prints `HTTP 401` and the run fails with a named check.
- **That `/d1/execute` accepts a bound lower bound in this form on production.** The same dispatch: a 500 prints `HTTP 500` with the secret redacted.

## Part 2: the owner's reply "Cfb games were played, archiving failed", and the cause (2026-12-14, after the round-3 report)

The reply is information, not an order. It was tested before it was recorded: the games table, the relay's own briefs and the client's Night Owl chain were each read.
Nothing in any repository's code changed. The evidence is `outbox/cfb-final-word-page-test-2026-12-14.txt` (premises, the four page runs, the NFL read, the D1 statements
with their results) and the script that produced the runs, `outbox/cfb-final-word-page-test-2026-12-14.cjs` (sha256 `9cd9be95ba2f97d5ab875c407b09534758676ae9e3a0eeb03a64e1fe8b71ec91`).

| step in the chain | what was read | result |
|---|---|---|
| CFB games were played and archived by the relay | `regular_season_games` and the relay's own `briefs` types, 11-21, 11-28, 12-05, 12-12 (record, reads A, C, D) | 58, 53, 5 and 2 games; `game_live` 58, 53, 5, 1 (the 12-12 row that existed before today's re-key is Army-Navy; the Celebration Bowl sat under 12-13 until the held-row re-key at relay `dd92ee0`) |
| the relay says a finished football game is `post` | `GET /v2/games?sport=nfl&date=2026-12-13`, and the Celebration Bowl on the CFB route earlier the same day | `post` on 13 of 13 NFL games; the NHL control served `final` on 4 of 4 |
| the client holds `post` as live | the real page, bundled from `b0e8f1e9`, relay stubbed to serve the Celebration Bowl's fields, one word apart (runs 1 and 2) | `final`: `espnScores` `post`, panel shown, 1 `night_owl` POST. `post`: `espnScores` `in` for 45 s, panel hidden, 0 `night_owl` POST |
| one path still writes a row under `post` | run 4: the ESPN bootstrap answer arriving 4 s after V2's | `post` for about 25 s, then `in` again at the next V2 poll; 1 `night_owl` POST |
| the margin gate explains it | `margin_over_20` by date (read C) | no: 12-05 and 12-12 hold no game with a margin over 20, and 11-21 holds 41 games within 20, all without a row |

**Where the owner's words hold.** CFB games were played, and the `night_owl` row for them was not written: 2 of the 13 Saturdays with 44 or more games have rows (09-12 and
11-14), NFL has 2 rows on 1 date (09-28), and no write was attempted for the rest, because the page holds a game the relay serves as `post` as live (`in`) and
`checkForNewFinals` acts only on `post`. **Where they do not hold:** the relay's archive of the games and of its own brief types worked on the four dates round 3 left unchecked, and the
write endpoint accepted 20 CFB `night_owl` rows when the client sent them. The round-3 report's open question is closed with that split.

**Owner-gated, so not built.** The cause is the defect filed in field-relay-nba `docs/CC-CMD-2026-10-24-v2-final-word.md` (Status PARTIAL, "the direction is the owner's call"): option
(a) the relay says `final` everywhere, or (b) the client reads both words. Both were re-read against today's HEAD for the CC-CMD's append; (a) moves five adapters and the readers keyed on the word,
(b) is two client lines. This session recommended (a) (Rule 60, "no fallbacks, only fixes"); the owner has not chosen. No page test is committed under `scripts/`: what it must assert after the fix
depends on the direction chosen, and a script with no consumer would be dead code (Rule 63). The evidence file carries the build recipe so the fixing session can run it again.

## Premises tried against a refutation (Rule 100), Part 2

- "The relay's archive failed on the named dates": refuted by read A and C (rows for every date). Held for the client-written type only.
- "The client never sees a CFB final as final": tried by runs 1 and 2, one word apart, with the instrument shown to see a POST (runs 1 and 4). Held.
- "The historical rows came from the one-shot ESPN poll": run 4 shows the path exists; the order of the two answers on 09-12 and 11-14 was not measured. Recorded as consistent with, not as the cause.
- "The 12-12 row is the Celebration Bowl": refuted by read D (it was Army-Navy; the Celebration Bowl was under 12-13 until the re-key).

## Not verified, and what would verify it (Part 2)

- **That the deployed page behaves like the local bundle.** Verify: run the same script against the deployed page with the same stubs on a runner (the sandbox cannot reach the deployed host);
  or compare the deployed page's `mapV2ToESPN` text with `b0e8f1e9`.
- **NFL, WNBA, AFL, MLB and college basketball on the page.** Only the NFL relay read was made and only CFB fixtures were run. Verify after a fix: the same script with each sport's fixture and its real final word.
- **What a user sees on the card of a finished game held as `in`.** The cards' DOM was not read.
