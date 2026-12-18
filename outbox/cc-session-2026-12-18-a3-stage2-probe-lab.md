# Session doc: A3 stage 2, the probe block and the scoreboard-leaders probe (2026-12-18)

**Order, verbatim (2026-12-18).** "A, and B only if the question is left open, then push." The reply to the description of stage 2 (comparator A: the prompt's own labelled leader lines; B: the ESPN box score at write time). "Then push" was the laboratory commit that corrected the A10 line; it is on `main` (rebased onto another session's probe commit, so its hash is `85931252`, not the `9129363c` quoted in chat). A relay push is NOT covered by it: stage 2 is built locally and held.

HEAD progression: laboratory `85931252` (on `main`) to this commit. field-relay-nba was read, not changed. **The relay push, the first creation of a table in production and any dispatch each need the owner's yes.**

## Part 1: the probe block (Rule 87, Rule 100), run before any stage 2 code

| premise the design rested on | the command that tried to refute it | result |
|---|---|---|
| Every prompt the queue consumer receives carries a labelled leaders line | read the prompt build at the enqueue sites of `src/index.js` (`JOURNALISM_QUEUE.send` at 3649, 5566, 8615, 9704, 10346, 20058, 20218) | **Refuted for two.** The World Cup 2026 prompt (3649) and the NHL post-game cron prompt (5566) are built from a RESULT line, a venue and three stars and carry no leaders line. The dominant slate site (10346) sends `Game data: ${gameLine}`, and `buildGameLine` (`src/game-line.js:221`) appends `Season leaders:` when the game has not started and `Game leaders:` otherwise, when the competitors have leaders. **Read: 3649, 5566 and the 10346 region. NOT read: 8615, 9704, 20058, 20218.** |
| The text of that line is known | `grep -rl '"leaders"'` and `'"displayValue"'` over the `outbox/`, `test/` and `docs/` of the laboratory, field-tonight, the relay and the client (not field-playground) for a captured scoreboard with `competitors[].leaders` | **Refuted.** The lab's `gio-*` records hold the relay's own normalised leaders (`{category, player, teamAbbr, displayValue}`) and the field-tonight fixture is a soccer summary; none holds the scoreboard shape `buildGameLine` reads (`team.leaders[].leaders[0].displayValue`, `.athlete.displayName`, `lg.shortDisplayName`). |
| ESPN can be asked from this sandbox | `curl https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261217` | **No, at first.** HTTP 000, and the proxy reported `connect_rejected, HTTP 403 (this session's network settings don't allow this host)`. The owner approved adding `site.api.espn.com` to the personal FIELD environment (`update_environment`, 2026-12-18); the same `curl` then answered HTTP 200. Node's own `fetch` ignores the proxy variables, so the probe needs `NODE_USE_ENV_PROXY=1` in this sandbox (the first run without it read 0 events in 6 of 6 reads, the blind control fired and the probe exited 1; those two files were mine, untracked, and were removed). A runner needs neither. |
| The consumer still has the prompt when it writes | read `src/index.js` 23478-23560 | Yes: `jobPrompt` is passed to `runQualityChain` (23479) and `finalText`, `job` and `env.ARCHIVE_DB` are in scope at the insert (~23519). |
| A game keeps every cycle's text | read the same insert | **No.** The id is `<type>_<sport>_<eventId>` and the upsert sets `brief_text = excluded.brief_text`, so a game keeps its latest text only. Stage 1 sees last writes. |
| "Game" leaders during play and "Season" before it is ESPN's behaviour | the comment at `game-line.js:172` says ESPN serves season averages pre-game and box leaders during and after play | **Not verified here.** It is a claim in a source comment, which is not the source of what ESPN serves. The probe below reads it. |

## Part 2: what landed

| file | what |
|---|---|
| `scripts/probe-espn-scoreboard-leaders.mjs` (new) | reads ESPN's scoreboard for NBA and NHL for the Eastern day and the two before it, bare (as the relay's cron does), and cuts each event to its status and each competitor's `leaders` categories with their first three leaders. Renders nothing: the relay's own `buildGameLine` is run over the capture afterwards. `--self-test` 23/23 (one deliberately wrong expectation, refused). Controls: at least one event must come back; a league that does not exist must return none. Prints its coverage. |
| `scripts/mutate-probe-espn-scoreboard-leaders.mjs` (new) | 16 mutations on a copy. **16 of 16 caught.** `mutate-copy-check` 9 of 9. |
| `.github/workflows/espn-scoreboard-leaders-probe.yml` (new) | dispatch only, no schedule: the self-test and mutations, then the read, then the record committed as a new dated file. 7 GETs. |
| `.github/workflows/verify.yml` | one step: the self-test and the mutations. |
| `outbox/espn-scoreboard-leaders-20261218T192726Z.json` and `.txt` (new) | the live read, 2026-12-18 19:27Z, from this sandbox: 48 events, 6 of 6 reads HTTP 200, `verdict: ok`. |
| `docs/CC-CMD-2026-08-23-finality-dimension.md`, this file | the owner's choice and the probe findings on the A3 entry. |

**One defect found by the self-test while building:** my expectation for the coverage line said 1 of 6 reads was not HTTP 200; the code says 0 of 6, because the 404 is the negative control and is not in `reads`. The expectation was wrong and the row was corrected.

## Part 3: the live read (run here, 2026-12-18 19:27Z; Rule 91 coverage is in the record's own coverage line)

`NODE_USE_ENV_PROXY=1 node scripts/probe-espn-scoreboard-leaders.mjs --live --out outbox/espn-scoreboard-leaders-20261218T192726Z`: NBA and NHL scoreboards for 20261218, 20261217 and 20261216 (ET), bare. **48 events, 48 with leaders, 0 of 6 reads not HTTP 200; the negative control (`hockey/no-such-league`) answered HTTP 400 with 0 events; `verdict: ok`.** Not read: any other league or day, the summary endpoint, the Worker's own egress (this read came from the sandbox, not from the Worker).

| league and state | events | categories the first three leader lists carry | one example |
|---|---|---|---|
| NBA pre | 12 | `PPG`, `RPG`, `APG`, `RAT` | `CHA: Brandon Miller 19.7 PPG` (a per-game average, with a decimal) |
| NBA post | 16 | `Pts`, `Reb`, `Ast`, `RAT` | `IND: Aaron Nesmith 22 Pts` (a count) |
| NHL pre | 7 | `Goals`, `Assists`, `Points` | `NYR: Alexis Lafreniere 14 Goals` |
| NHL in | 1 | `Goals`, `Assists`, `Points` | `OTT: Nikolas Matinpalo 1 Goals` |
| NHL post | 12 | `Goals`, `Assists`, `Points` | `BOS: Sean Kuraly 1 Goals` |

**What the numbers mean (two cross-checks, each one command):**
- NHL post-game values are the game line: STL @ BOS (401892946), `STL: Mason McTavish 2 Goals`; his box score line that night is G 2 and YTDG 12 (stage 1's hand measurement).
- NHL pre-game values are season totals: the 2026-12-18 pre-game scoreboard says `NYR: Alexis Lafreniere 14 Goals`, and his box score of 2026-12-16 (NYR @ PHI, 401892942, read through the relay's `/espn-summary`) says G 2 and YTDG 14. So `YTDG` in a final box score INCLUDES that game's goals (the same holds for Draisaitl: 29, then 31 after 2), and the pre-game scoreboard carries the total up to the last game.
- So the relay's line `Season leaders: NYR: Alexis Lafreniere 14 Goals` and `Game leaders: STL: Mason McTavish 2 Goals` differ in the prompt only by the prefix. The number carries no window of its own, and the category name is `Goals` in both. The source comment at `game-line.js:172` (season averages pre-game, box leaders during and after) is confirmed for the NBA (per-game averages before, counts after) and for the NHL (totals before, game values after).

**What this changes for stage 2.** The prompt line is a usable comparator for one thing in particular: a `game_live` brief written in play has `Game leaders: ... 2 Goals` in front of the model, and a brief that says "2 goals this season" can be named at write time without waiting for a final box score. It is not a comparator for anything outside those lines: at most one leader per category per team (three categories, two teams), so six figures a brief, and only for the sites whose prompt carries the line. How many of stage 1's 33 would have been visible to it is not measured; the prompt is not stored. NBA pre-game values are averages (`19.7 PPG`), which stage 1 and this record both exclude as non-counts.

## Part 4: what stage 2 still needs from the owner

1. A yes to push the lab commits (the probe, its record and this doc). No dispatch is needed any more: the read ran here.
2. The relay build, held locally, then a yes to push it (it deploys on `src/**`) and a yes for the first creation of the table in production.
3. A design choice, now that the shape is known: parse the `Season|Game leaders:` segment out of `job.prompt`, or forward the structured leaders at the dominant enqueue site as an optional job field. The segment is `${abbr}: ${Name} ${displayValue} ${cat}, ... · ${abbr2}: ...`, one team per ` · `, so it parses; the structured field avoids depending on the prompt's wording. Recommendation: forward the structured field, and keep the rendered segment in the row so the record shows what the model read.

Coverage of the eventual record, stated now so it is not a surprise (Rule 91): the consumer at `src/index.js` ~23519 only, not the other nine `briefs` writers; and only the briefs whose prompt carries the line (the dominant slate site), not the World Cup or the NHL post-game prompts.
