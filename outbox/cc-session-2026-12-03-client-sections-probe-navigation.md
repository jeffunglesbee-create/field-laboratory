# Session 2026-12-03: the client-sections probe crashed on its first read

**Task:** the owner's "dispatch client-sections-probe" (to see the poll fix of jubilant-bassoon `2e8d8ce` on the live page), then, after the crash, "patch it".

## What happened
Run 47014588570 (workflow_dispatch, head `3b5ea090`, started 2026-12-03T01:48Z): the self-test passed 14 of 14, then the probe died before judging anything: `page.evaluate: Execution context was destroyed, most likely because of a navigation`, at the probe's first in-page read (`parseSectionLabels(await page.evaluate(() => fetch(location.origin + '/')...))`, right after `goto(FIELD_URL, { waitUntil: 'domcontentloaded' })`). Exit 1, no manifest (the workflow's commit step found nothing to add; the newest committed manifest is still `client-sections-probe-manifest-2026-10-24T17-32-54.json`), job failed by design at "The probe's verdict decides the job". The only earlier run (#1, 2026-10-24) passed.

## What is and is not known about the cause
- **Known:** something navigated the page's main frame between `domcontentloaded` and the first read.
- **Hypothesis, UNVERIFIED:** the client's service-worker flow. `jubilant-bassoon` `src/legacy/field.js` (`initPWA`) registers `/sw.js`; `sw.js` calls `skipWaiting()` and `clients.claim()`; on the new worker's `activated` statechange the page runs `window.location.reload()` when `navigator.serviceWorker.controller` is set. In a fresh browser context that would reload the page shortly after load.
- **Two local attempts to reproduce it, both inconclusive (they tested nothing about the hypothesis):** (1) the client served over plain http on 127.0.0.1: `initPWA` only registers over https or on `localhost`, so no worker registered; (2) served over https on 127.0.0.1 with a self-signed certificate: `navigator.serviceWorker.register` fails with a SecurityError (certificate), and `window.SW_VERSION` stayed `null` for 30 s, so `initPWA` was not reached in that local page at all. No reload and no crash were seen in 8 trials per mode, which is not evidence against the hypothesis. The sandbox cannot reach the live site.
- Not tried: a trusted certificate for the local host, or running the probe on a runner with the navigation log below.

## What was changed (`scripts/client-sections-probe.mjs`, nothing else)
The patch does not depend on the cause.
- `readAcrossNavigation(read, settle, tries = 3)`, exported: a browser read that is interrupted by a navigation ("Execution context was destroyed") waits for the new document (`page.waitForLoadState('domcontentloaded')`) and reads again, at most 3 attempts in all. Any other error is thrown at once; a page that never stops navigating throws the navigation error of the last attempt. It reads the same thing again and substitutes no value, so a page that cannot be read is still a failed run, not an empty one. Used at the two in-page reads: the section-label fetch and the settle loop's `read()`.
- Every main-frame navigation is recorded in the manifest (`navigations`: milliseconds since the probe started, URL without its query), so the next run says what moved the page.
- Three self-test cases on the real helper (14 -> 17): two navigations under a read are waited out; any other error is thrown at once; a page that never stops navigating fails after 3 reads with the navigation error. `selfTest` is async now.

## Rule 90: the cases were made to fail on purpose
Five mutants of the helper, each applied once (anchor unique), run against `--self-test`: R1 retries on any error (red on "any other error is thrown at once"), R2 never retries (red on "two navigations under the read are waited out"; the first run of R2 crashed the self-test instead of failing a case, so the first case now catches a throw), R3 a fourth attempt (red on the bound), R4 an exhausted navigation is swallowed (red on the bound), R5 the settle is skipped (red on both). All five caught, on the intended case. 17 of 17 on the real helper.

## Result: the patched probe, run 47016755719 (workflow_dispatch, head `78adcb98`, 2026-12-03T02:05Z): success
- **Verdicts:** NHL PASS (3 games today in `espnScores`, 3 cards), NBA PASS (11 and 11), `today_iso` 2026-12-02, section labels read. The live page served `SW_VERSION` 2026-12-02b, so jubilant-bassoon `2e8d8ce` is what was judged.
- **The cause, now observed:** the manifest's `navigations` lists two main-frame navigations to the page's own URL, at 518 ms and 1340 ms after the probe started: the page reloads itself about 0.8 s after its first load in a fresh browser. That is what destroyed the first read of run 47014588570. The mechanism (the service worker's activate-then-reload) is still inferred from the client code; the manifest shows the reload, not why. It also means every first-time visitor to the live page gets one self-reload, which is a client behaviour and not changed here.
- **What this run does not show about the poll fix:** it ran at 21:05 ET, so no 04:00 ET rollover, no tab held across one, and no evening final past 22:30 ET was in play. It shows that every NHL and NBA game of the slate day has a card with the fix live. The two cases named in `outbox/cc-session-2026-12-02-slate-day-poll.md` (jubilant-bassoon) stay STAGED.
- `console_errors` hit its cap of 20 (the 2026-10-24 manifest carries the same openf1 CORS errors); not gating.

## STAGED (resolved by the run above for the probe itself; the poll-fix cases remain)
The patched probe has not run against the live page. Unblocked when `client-sections-probe` is dispatched (field-laboratory Actions, `main`). Verify: the run's manifest `outbox/client-sections-probe-manifest-latest.json` has `probed_at` after 2026-12-03T02:00Z, `judged` entries for nhl and nba with a verdict, and `navigations` listing any main-frame navigation (more than one entry after the first would be the cause of run 47014588570).
