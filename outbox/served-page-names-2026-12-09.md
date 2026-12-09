# served-page-names: the runner's read of the served page for R1's done condition (built 2026-12-09)

Task R1 of field-relay-nba `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, "LIVE PROBE RESULT 2026-12-09", item 5. Its done condition is
`curl -s https://jubilant-bassoon.jeffunglesbee.workers.dev/ | grep -a -o -E 'buildNBAOncourtContext|homeOncourt|awayOncourt|homeStintPM|awayStintPM|homeStintNet|awayStintNet|stintLabel' | wc -l`
printing 0, "read from a runner, the sandbox does not reach the worker". BUILD-ON-A: no workflow in the three repositories takes a free command (`probe-url.yml` prints a status, a size and the first 400
bytes, not a count), so this one is new and small: `.github/workflows/served-page-names.yml`, dispatch only, read only, one job, five minutes.

## Why it is more than the one-liner

The one-liner prints 0 for a page that was never read: `curl -s` on a refused connection, a 404 body or an empty answer all give `wc -l` of 0. So the workflow saves the page to a file first and judges
seven things beside the count (the HTTP status, a `<title>FIELD` line, a SW_VERSION at least the retire commit's `2026-12-09c`, a size at least half the control's, the control's own HTTP status, the
control's count above 0, and the served count equal to 0). The control is the client's `index.html` at `7e392f7c`, the commit before the retire: a copy of the source, not the old served page, which is gone.
PASS needs every one. The last line is `RESULT: PASS` or `RESULT: FAIL`, and the line above it is the coverage (Rule 91).

## Premises (Rule 100), each with the one reading that refuted or held it

| premise | the one reading | result |
|---|---|---|
| the deploy's build keeps these identifiers in the served page (an esbuild minify would rename them, and 0 would mean nothing) | `scripts/build-bundle.mjs` says `minify: false`; then the real two steps, run on the parent `7e392f7c` in a scratch worktree (`node scripts/build-bundle.mjs`, `node scripts/strip-comments.js index.html`) and the names counted in `index.deploy.html`, the file `deploy-gate.yml` uploads | HELD: 35 names in a 2,149,225-byte artifact (buildNBAOncourtContext 2, homeOncourt 5, awayOncourt 5, homeStintPM 5, awayStintPM 5, homeStintNet 5, awayStintNet 5, stintLabel 3) |
| the retire commit's own artifact names none | the same two steps on `a8ad9a8b` | HELD: 0 names in 2,146,595 bytes |
| the control source has the names the CC-CMD counted | `git show 7e392f7c:index.html \| grep -a -o -E <the eight> \| wc -l` | HELD: 43 (4, 6, 6, 7, 7, 5, 5, 3), the CC-CMD's own per-name list; `a8ad9a8b:index.html`: 0 |
| the live site serves the retire's page | the deploy gate's confirm step, a runner's `curl` + `grep -qF` | HELD: "live site confirmed serving 2026-12-09c (attempt 1)", run 48248647815, 07:05:15Z |

## Its designed failures (Rule 90), run before the workflow was committed

`outbox/served-page-names-test-2026-12-09.mjs` cuts the step's own `run:` block out of the workflow file and runs it, as `bash -c` with the step's three environment variables, against 14 designed pages served
by a local HTTP server (the real post-retire and pre-retire artifacts, the two sources, and variants of the post-retire artifact), then runs 10 mutants of the block against the same 14. Output:
`outbox/served-page-names-test-2026-12-09.txt`, harness sha256[0:16] `13383d72121064a7`, workflow sha256[0:16] `05c193bd048c0236`.

- The control reproduced all 14 declared verdicts first (C1 the only PASS with C14, which pins the case-sensitive boundary on purpose), and the block's printed totals equal an independent JavaScript count of the same
  fixtures (served 0, control 43, pre-retire artifact 35).
- 10 of 10 mutants turned exactly their declared flip set.
- **The first run was 8 of 10 and is kept** (`outbox/served-page-names-test-first-run-2026-12-09.txt`, exit 1). M3 and M10 were declared from the block's verdicts, and the harness also counts a case whose declared
  reason line stops being printed. M3 (the served HTTP-status check removed) leaves C4 and C5 printing FAIL by the title check, with no "answered HTTP" line; M10 (the served count read from the control file)
  leaves C2 and C11 printing FAIL with the control's 43. Neither was a defect in the block; both declarations were wrong. They were amended in the harness header, with the mechanism, before the committed re-run, and
  the harness now names each flip as `verdict` or `reason`. One consequence worth knowing: under M2 (the served-must-be-zero check removed) C2 still fails, because the pre-retire artifact's SW_VERSION is older than
  the minimum, so the version check also stops it. C11, one stray name in an otherwise good page, is the case that isolates the zero check.

## Not covered (Rule 91)

The real network: a local HTTP server stands in for the Worker and for raw.githubusercontent.com. The Actions expression layer (inputs into environment variables) and the runner's own `curl` and `grep` versions. A page
that arrives truncated by a connection drop after a 200 (the size check is a floor of half the control, so a drop after the first half would pass it). The case-insensitive and wider spelling (`oncourt` or `stint` in any
case) is printed by the workflow and not judged; the client's smoke A762 S5 pins it on the source. The run that reads the deployed page is a separate step, and its log is committed beside this note when it exists.
