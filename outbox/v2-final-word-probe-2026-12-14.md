# The relay's word for a finished game and the page's reading of it: the instrument

Date: 2026-12-14. Owner order: "A, please" (field-relay-nba
`docs/CC-CMD-2026-10-24-v2-final-word.md`, option (a): the relay says `final` for
every finished game on every V2 board). Relay change: field-relay-nba `2874aa6`.
Built here under LAB-FIRST-A; it reads the deployed relay and the client's own page.

Files: `scripts/v2-final-word-probe.mjs` (the judges and the driver),
`scripts/mutate-v2-final-word-probe.mjs` (the harness that breaks them on purpose),
`.github/workflows/v2-final-word-probe.yml` (dispatch-only runner).

## What a run does

1. Fetches 8 past-date boards from `/v2/games` with curl and keeps the bytes (size and
   sha256 printed): nfl 2026-12-13, cfb 2026-12-12, cbb 2026-12-13, wnba 2026-09-20,
   afl 2026-09-26, mlb 2026-10-23 (the boards that moved) and nba and nhl 2026-12-13
   (controls, which already said `final`).
2. Layer R, the relay's word: every finished game says state `final`, label `F`.
3. Layer P, the page: the client's real bundle, built from jubilant-bassoon's default
   branch, runs in Chromium and is served those bodies. Every finished game of the 7
   sports the page polls must be held as `post` in `espnScores`.
4. Layer O, the Night Owl chain: with only the College Football board served, the page
   must make exactly one `night_owl` POST to `/archive/brief` for College Football.
5. Runs layers R, P and O again on a copy of the same bytes with every `final` put back
   to `post` (the word until 2026-12-14). Every layer and every board must FAIL. A run
   whose negative control stays green is FAIL, not PASS.

Verdicts: PASS (exit 0), FAIL (exit 1), NOT JUDGED (exit 2). A board it could not fetch,
a body whose own `ts` is before `--after` (a cached answer from before the deploy) and a
page that never loaded are NOT JUDGED. The log ends with a coverage line: boards judged of
8, finished games read and how many say `final`, the page's sports of the 7 it polls, and
the five things the run did not reach.

## Premises, each with the one reading that refutes it (Rule 100)

The script's header lists P1 to P6 with their refuting readings. The ones a reader needs:

- A finished game is decided by its start (8 hours past), a score and a played period, a
  rule that does not read the word under test, so a relay that served `live` or `pre` for
  a finished game fails as well as one that served `post`.
- The page polls nba, nhl, mlb, wnba, afl, nfl and cfb through V2 and does not poll cbb.
  The cbb board is therefore judged in layer R only.
- Night Owl ranks every final the page holds and archives one game, so layer O serves the
  College Football board alone.

## What a PASS does not say (Rule 91)

- The MLB statsapi secondary and the WNBA KV secondary have no live route. field-relay-nba
  `scripts/check-v2-games-final-word.mjs` covers them on synthetic fixtures.
- Every board is a past date, so no game in play is judged.
- The page is the bundle of the checked-out client, not the deployed bytes.

## Verified here on 2026-12-14, and what each is worth

| run | result | what it is |
|---|---|---|
| `--self-test` | 38 of 38 cases | judges on designed bodies |
| `scripts/mutate-v2-final-word-probe.mjs` | 87 of 87 mutants caught; each turned exactly its declared red set; 38 of 38 cases are the declared red case of at least one mutant | the judges, counts and log, broken on purpose; red sets declared from each mutation's mechanism before the first run |
| full local run, synthetic bodies | new word: PASS (8 of 8 boards, 18 finished games, all `final`; page held 16 of 16 as `post`; one `night_owl` POST for College Football; the tampered copy FAIL in every layer). Old word: FAIL, exit 1 | an instrument check on bodies built from the real adapters' shapes. It is NOT evidence about the live relay. |
| lab gates | `check:workflows` 82 of 82, `check:browser-gate` (exempt 1, reason printed), `check:no-launch-pin` 77 of 77, `check:push-lands`, `check:exit-drains`, `check:short-circuit`, `check:setup-script` | the workflow's structure |

Not mutated, and the harness says so in its output: the Playwright driver and the run
driver. Their negative control is the tampered copy the workflow runs every time.

## STAGED: the reading of the live relay (Rule 74)

- What is staged: the first dispatch of `v2-final-word-probe.yml` against the deployed relay.
- Blocked by: nothing has run the workflow on a runner, and the deploy of relay `2874aa6`
  (Deploy RELAY Worker run 49344709200) was still running when this entry was written.
- Unblocked when: that run's "Deploy to Cloudflare Workers" step has finished. The dispatch
  then carries `after` set to the finish time, so a cached pre-deploy body is NOT JUDGED.
- Verify:

```
gh workflow run v2-final-word-probe.yml -R jeffunglesbee-create/field-laboratory -f after=<deploy-finish ISO time>
gh run list -R jeffunglesbee-create/field-laboratory -w v2-final-word-probe.yml -L 1
```

  The committed artifact is `outbox/v2-final-word-<stamp>.txt` and `.json` (the `.json`
  carries the per-board rows, `served`, the three layers and the coverage). Done is
  `verdict: PASS` with `coverage: relay words, 8 of 8 boards judged`. Any other verdict is
  investigated, not explained (Rule 77).
