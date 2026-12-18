# Session doc: A5, "as of" on a live brief, the laboratory's part (2026-12-18)

**Order, verbatim (2026-12-18).** "Yes to all, for all", the reply to: "Want me to build A5 locally in field-laboratory with the push held, and push lab `2d4ecdd3` to `main` in field-laboratory?" (`2d4ecdd3` became `0af78f7b` on the rebase). The rulings it builds on, also the owner's, 2026-12-18: "Only past the next cron tick, split ask". The ask is A5 in `docs/CC-CMD-2026-08-23-finality-dimension.md`.

HEAD progression: laboratory `0af78f7b` (the rulings commit, pushed) to this commit. field-relay-nba was read, not changed, in this part. **PUSH HELD.**

## Part 1: what landed

| file | what |
|---|---|
| `src/BriefAge.fs` (new, 102 lines) | the rule as pure functions: `parseStamp`, `labelFrom`, `asOfText`. `now` is an argument. |
| `src/Laboratory.fsproj` | `BriefAge.fs` compiled after `Scoreline.fs` |
| `src/Desk.fs` | `Brief` gains `UpdatedAt: string option`; `briefDecoder` reads `updated_at` (optional) |
| `src/Scoreboard.fs` | the flip back face draws `desk-card__brief-asof` between the `brief-kind` line and the prose, only when `asOfText` returns a label |
| `index.html` | `.desk-card__brief-asof` style (caution colour, same size as the kind line) |
| `src/Suite.fs` | group `Brief age`, 13 rows, registered after `BDB scout` |
| `scripts/brief-age-check.mjs` (new, 113 lines), `package.json` (`check:brief-age`), `.github/workflows/verify.yml` (one step after `check:brief-flip`) | the render check on the built page, 8 checks |
| `scripts/mutation-check.mjs` | 10 new `brief-age-*` entries; one existing entry (`verify-panel-drops-a-group`) re-anchored because the new group moved its anchor |
| `docs/CC-CMD-2026-08-23-finality-dimension.md`, this file | the records |

## Part 2: the rule

A `game_live` brief gets the label `as of H:MM AM/PM ET` when `now` is strictly later than the UTC quarter-hour mark that opens its `updated_at`, plus 15 minutes, plus 4 minutes of slack. Nothing else is labelled: not a `game_recap`, not a brief with no type, not a brief with no usable `updated_at`. The page is pull-only, so the label is computed once when the card is drawn and does not tick.

- The 15 minutes are the journalism cycle (`*/15 * * * *`). The slack is 4 minutes, the author's choice, over a measured spread of +1 to +3 minutes after a mark (14 at +1, 15 at +2, 3 at +3, 32 of 32 `game_live` rows written since 2026-12-17 21:17Z, all `source` `cron`). A slower cycle shows the label early, which is the safe direction.
- `updated_at` is read as UTC: the relay's trigger writes it with `datetime('now')` (`field-relay-nba` `src/index.js` line 6364 on `main`, read in this session), and SQLite's `'now'` is UTC by definition. The stamp has no zone marker, so `parseStamp` accepts exactly `YYYY-MM-DD HH:MM:SS`, checks the digits, the ranges and the days in the month, and refuses an ISO string.
- The label is in `America/New_York`, by the zone's IANA name (so UTC-5 in winter and UTC-4 in summer), as `Desk.fieldDayAt` does.

## Part 3: premises, each with the one command that could refute it (Rule 100)

| premise | the command | result |
|---|---|---|
| the lab's route carries a time per brief | `GET /context/date/2026-12-17` (read 2026-12-18, recorded on the CC-CMD's A5 line) | 267 rows, 14 columns each; `generatedAt` and `cycleId` on 0 of 267; `updated_at` and `created_at` on all 32 `game_live` rows. The inherited claim that the route returns `generatedAt` and `cycleId` was false, so the label reads `updated_at`. |
| `updated_at` moves only when the prose changes | read the trigger, `grep -an briefs_set_updated_at src/index.js` in the relay | `AFTER UPDATE ... WHEN NEW.brief_text IS NOT OLD.brief_text`, `updated_at = datetime('now')` |
| the stamp is UTC | the same trigger | `datetime('now')`, UTC |
| the cycle lands 1 to 3 minutes after a mark | read-only D1 `field-archive`, `game_live` rows by minute of `updated_at` | 14 at +1, 15 at +2, 3 at +3 (32 rows) |
| the lab shows a clock somewhere and has a convention for its zone | `grep -rn "America/New_York" src/*.fs`, and a search for clock rendering on a card | `Desk.fs` lines 44 and 84 name America/New_York as FIELD's canonical zone. No card prints a clock today (a scheduled card prints `Scheduled <iso>`), so there was no other convention to follow. This closes the CC-CMD's "Open before building" item. |

**Not measured (caveat carried from the CC-CMD):** a write that changes the text without regenerating it (the KV sweep, a header repair) would move `updated_at` to the write time, and the label would then read that time.

## Part 4: checks and results

| check | result |
|---|---|
| `npm run build` | compiled, zero F# or NuGet warnings |
| `node build/VerifyMain.js` | 620 of 620 checks held, 13 of them the new `Brief age` rows (threshold both sides, strictly later at the threshold itself, a write 3:59 after a mark shares that mark's window, a write exactly on a mark, the midnight and new-year rollover, only `game_live`, no type, no `updated_at`, an impossible date, an ISO string refused, the stamp read as UTC, ET winter and summer) |
| `node scripts/brief-age-check.mjs` on the built page | 8 of 8; it prints `coverage: 4 flippable card(s), 1 labelled` (Rule 91). The four are a stale `game_live` (40 minutes old), a fresh one (1 minute), a stale `game_recap`, and a `game_live` with no `updated_at`; only the first is labelled. |
| `node scripts/mutation-check.mjs --anchors` | `checked 2702 of 2705 mutation anchors; 0 stale`. The three not checked were not investigated. |
| the 10 new `brief-age-*` mutations (`--ids`) | 10 of 10 caught, 0 survived: `no-slack`, `no-next-tick`, `from-write-time`, `inclusive-threshold`, `labels-every-type`, `label-in-utc`, `impossible-date-accepted` by `node build/VerifyMain.js`; `label-not-drawn`, `reads-created-at`, `label-after-text` by `node scripts/brief-age-check.mjs` |
| the 29 existing mutations that target a file this change touched (`src/Desk.fs`, `src/Scoreboard.fs`, `src/Suite.fs`, `index.html`, `package.json`, `verify.yml`) | 29 of 29 caught, baseline 19 of 19 expectations clean, `30/30 checks passed`. **A first attempt was void and is not counted:** it ran with no server on port 8080, the harness itself printed `FAIL the unmutated tree passes every expectation` (8 baseline expectations unreachable), and its 29 PASS lines were therefore not evidence. It was re-run with a server up and `PW_CHROMIUM` set. |
| tree before and after each mutation run | the `git diff` plus `git status` hash was identical before and after (`0726f4a8f99c9065`); `mutation-check.mjs --stranded` found no marker |

## Part 5: the confidence gate, and what it did not do

`PW_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium node scripts/confidence.mjs`, the local gate, 2026-12-18. **22 of 23 rows PASS and one is FAIL; the gate itself prints `The score above is 96/100 and is NOT the pass condition — every row must pass.`**

- The failing row is `breaking each invariant makes a check fail`, the full in-process sweep of the whole mutation table. **I stopped it** (a TERM to the harness, 4517 seconds in) at mutation 162 of 2704, which is 6.0 percent. The harness restored the mutated file (`sha256` of `scripts/mutation-check.mjs` equal to its recorded original) and `--stranded` was clean. That FAIL is the interruption, not a product failure; no mutation in the 162 that ran was reported as surviving that I read, but the row's output does not say, so this record does not claim it.
- Why it was stopped: `docs/mutation-costs.json` puts the table at about 9.9 hours serial (35581 seconds over 2694 entries on the last runner measurement); at the rate seen here (162 entries in about 66 minutes) the local sweep would take about 18 hours, if the entries cost alike, which they do not. That row is what `verify-full.yml` shards 18 ways on a runner.
- **At the time of this local run the full sweep had not been run on this change.** The ten new mutations and the 29 related ones were run here in its place. It has since run on the runner: see Part 7.
- The gate also rewrote three runner-owned records (`docs/confidence-log.jsonl`, `outbox/mutation-baseline-latest.json`, `outbox/metrics-tab-latest.png`) and the lineup check rewrote its three artifacts. None is committed here; each was restored to HEAD. The local baseline reported 5 failing commands, all sandbox causes read from their own output (four scripts that do not honour the Chromium path variable, one render check whose `api.open-meteo.com` request the sandbox proxy refuses). The committed baseline from the runner says 0 failing.

## Part 6: not verified (the honest list)

1. **No deployed behavioural read.** The label has not been seen on the served page against a live `/context` payload. The render check feeds the built page a fixture rewritten in flight. The deploy (Part 7) proves the page was published and answers HTTP 200, not that a live brief shows the label; the sandbox's network does not reach the deployed host, and a live game with a `game_live` brief older than the threshold is needed.
2. ~~The sweep above has not run, and the runner's `verify` run has not run on this commit.~~ Both have since run and passed: Part 7.
3. **Pull-only:** the label does not tick. A card drawn at a quarter past the hour never gains a label until the page is drawn again.
4. **Where it shows:** only the lab's page draws it. Whether `jubilant-bassoon` shows per-game briefs from this route, and whether `field-tonight` needs a port, was not read.
5. **A1** waits on this: a refused regeneration leaves `updated_at` alone, which is what makes a stale text earn the label; that behaviour is the relay's and was read in its trigger, not exercised.

## Done condition (the CC-CMD's), against the artifacts

- (i) A table of input and output pairs at the boundaries, all passing: the `Brief age` rows in `node build/VerifyMain.js`, 620 of 620.
- (ii) The render check finds the label on the live brief past the threshold and on none within it or outside the scope, with the counts printed: `brief-age-check.mjs`, 8 of 8, `4 flippable card(s), 1 labelled`.
- (iii) A mutation that removes the threshold and one that shifts it by a tick each go red: `brief-age-no-slack` and `brief-age-no-next-tick`, among 10 of 10 caught.

## Part 7: runner results (read 2026-12-18)

| run | what | result |
|---|---|---|
| `verify` 50217682169, push of `ede29854`, 03:30:37Z to 03:45:39Z | 8 of 8 jobs success (`claim-sweep`, `drama-backfill`, `push-lands`, `patent-watch`, `client-soccer-reader`, `browser-gate`, `verify`, `weather-availability`); the `verify` job 129 steps, 127 success, 2 skipped by design (step 60 keeps a screenshot only when the tints check fails; step 125 runs only if Chromium fails to install, and step 62 ran), 0 failed | step 62 **"A live brief older than the next cron tick says when it is from": success**, so the render check passed on the runner's Chromium; the F# suite (step 92) and the mutation-anchor check (step 99) success |
| `guards` 50217682151, same commit | success | |
| `verify-full` 50225222999, `workflow_dispatch` on `main` 04:30:56Z to 05:17:07Z, head `53d12eca` (contains `ede29854`; the two commits after it are a bot status refresh and a weather-availability record) | the `full` job and all 18 mutation shards success | the gate printed `530/530 points = 100/100 (bar: 95)` and `Gate passed — every row, not a passing average`; the row `breaking each invariant makes a check fail` PASS (2581 s), which is the whole table applied and caught with the merge refusing a shard set that is not exactly the table |
| the cost table refreshed from that run (`docs/mutation-costs.json`, commit `0b0a86cb`) | 2704 entries, source run 50225222999 with 18 shard logs | all 10 `brief-age-*` entries are in it, so they ran in the shards |
| `deploy` 50219578068, `workflow_run` of `verify`, built commit `c825b3d` (contains `ede29854`) | success: build, "Verify the built site before publishing it", Deploy (7 files uploaded, version `aabd47b2-89a5-4ee2-9215-d0572a9e53b7`), "Confirm the deployed page actually serves" | attempt 1: HTTP 200 on `https://field-laboratory.jeffunglesbee.workers.dev` |

What this closes: the full mutation sweep, the runner's browser rows and the gate on the A5 tree. What it does not: whether a live brief shows the label on the deployed page (Part 6 item 1), and A5 on `jubilant-bassoon` or `field-tonight` (Part 6 item 4). The local gate in Part 5 ended at 22 of 23 rows because I stopped the sweep; the runner's gate on the same tree is 23 of 23.
