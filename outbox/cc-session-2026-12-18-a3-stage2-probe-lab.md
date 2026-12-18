# Session doc: A3 stage 2, the probe block and the scoreboard-leaders probe (2026-12-18)

**Order, verbatim (2026-12-18).** "A, and B only if the question is left open, then push." The reply to the description of stage 2 (comparator A: the prompt's own labelled leader lines; B: the ESPN box score at write time). "Then push" was the laboratory commit that corrected the A10 line; it is on `main` (rebased onto another session's probe commit, so its hash is `85931252`, not the `9129363c` quoted in chat). A relay push is NOT covered by it: stage 2 is built locally and held.

HEAD progression: laboratory `85931252` (on `main`) to this commit. field-relay-nba was read, not changed. **The relay push, the first creation of a table in production and any dispatch each need the owner's yes.**

## Part 1: the probe block (Rule 87, Rule 100), run before any stage 2 code

| premise the design rested on | the command that tried to refute it | result |
|---|---|---|
| Every prompt the queue consumer receives carries a labelled leaders line | read the prompt build at the enqueue sites of `src/index.js` (`JOURNALISM_QUEUE.send` at 3649, 5566, 8615, 9704, 10346, 20058, 20218) | **Refuted for two.** The World Cup 2026 prompt (3649) and the NHL post-game cron prompt (5566) are built from a RESULT line, a venue and three stars and carry no leaders line. The dominant slate site (10346) sends `Game data: ${gameLine}`, and `buildGameLine` (`src/game-line.js:221`) appends `Season leaders:` when the game has not started and `Game leaders:` otherwise, when the competitors have leaders. **Read: 3649, 5566 and the 10346 region. NOT read: 8615, 9704, 20058, 20218.** |
| The text of that line is known | `grep -rl '"leaders"'` and `'"displayValue"'` over the `outbox/`, `test/` and `docs/` of the laboratory, field-tonight, the relay and the client (not field-playground) for a captured scoreboard with `competitors[].leaders` | **Refuted.** The lab's `gio-*` records hold the relay's own normalised leaders (`{category, player, teamAbbr, displayValue}`) and the field-tonight fixture is a soccer summary; none holds the scoreboard shape `buildGameLine` reads (`team.leaders[].leaders[0].displayValue`, `.athlete.displayName`, `lg.shortDisplayName`). |
| ESPN can be asked from this sandbox | `curl https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261217` | **No.** HTTP 000, and the proxy reported `connect_rejected, HTTP 403 (this session's network settings don't allow this host)`. So the capture is a runner's job. |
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
| `docs/CC-CMD-2026-08-23-finality-dimension.md`, this file | the owner's choice and the probe findings on the A3 entry. |

**One defect found by the self-test while building:** my expectation for the coverage line said 1 of 6 reads was not HTTP 200; the code says 0 of 6, because the 404 is the negative control and is not in `reads`. The expectation was wrong and the row was corrected.

## Part 3: not run live, and what unblocks stage 2 (Rule 74)

- **Staged:** the live read. **Blocked by:** the sandbox cannot reach ESPN (403 from the proxy), and a dispatch needs the owner's yes. **Unblocked when:** the lab commit that holds the probe is on `main` and the workflow is dispatched once, or the sandbox is allowed `site.api.espn.com` and the probe is run here.
- **Verify, after the run:** `node -e` over `outbox/espn-scoreboard-leaders-<stamp>.json`: `summary` must have an `NHL pre`, `NHL in` or `NHL post` key with `withLeaders > 0`, its `categories` say which category names the prompt line carries, and `example` shows the first leader as the prompt would render it. Then run the relay's `buildGameLine` over `rows[].event` rebuilt as scoreboard events and read the `Season|Game leaders:` text it produces.
- **What stage 2 does with it:** decides whether the record parses the rendered segment out of `job.prompt` or the dominant enqueue site forwards the structured leaders it already holds as an optional job field (an older queued job lacks it and reads as null). The second does not couple the record to the prompt's format. That is a design choice still to make, after the shape is read, and nothing here prejudges it.

## Part 4: what stage 2 still needs from the owner

1. A yes to push this lab commit and to dispatch the probe once (or to allow the host).
2. After the shape is read: the relay build, held locally, then a yes to push (it deploys on `src/**`) and a yes for the first creation of the table in production.

Coverage of the eventual record, stated now so it is not a surprise (Rule 91): the consumer at `src/index.js` ~23519 only, not the other nine `briefs` writers; and only the briefs whose prompt carries the line (the dominant slate site), not the World Cup or the NHL post-game prompts.
