# Session 2026-12-03: the client-sections probe records when the ambient panel first renders

**Task:** the owner's "probe first paint", after jubilant-bassoon `a790b36` restored the ambient panel's fixed 1200 ms first render (it had been left waiting on `initFIELDBrief`'s network calls by `5c1e83b`) and the record said the timing was STAGED: no probe measured it on the live page.

## What was added (`scripts/client-sections-probe.mjs` only; report only, the verdict is unchanged)
- `PAINT_INIT_SCRIPT`, installed with `context.addInitScript` before any page script. Per document it stamps `performance.now()` when the `.ambient-skeleton` in `#ambient-panel` is first seen, when the panel is first mounted (`panel._solidMounted === true`, or the skeleton gone after it was seen), and when the first `.game-card[data-sport]` appears, with a MutationObserver on the document.
- `ambientFirstRender(rec, page)`, exported: the manifest's `ambient_first_render` (`mounted_ms`, `skeleton_seen_ms`, `first_card_ms`, `after_first_card_ms`, `within_budget_of_first_card` against `AMBIENT_BUDGET_MS` = 1500, plus the page's load-event end, viewport width and the panel's computed display). Null wherever an end was not observed; a number is never guessed. `read()` returns the record and the page numbers; a console line prints the result.
- The page reloads itself about 0.8 s after its first load in a fresh browser (recorded in `navigations`, see `cc-session-2026-12-03-client-sections-probe-navigation.md`), so only the last document's record is read, and its times are relative to that document's own navigation start.

## What the number is, and is not
- It is **the time `renderAmbientPanel` first ran**, as the client mounts the panel on its first call before the viewport-width gate. At the probe's 1440 px width the panel is hidden by CSS, so it is **not a visual paint**; the field is named for the mount for that reason.
- `after_first_card_ms` is the mount minus the first game card, which isolates the 1200 ms timer from the page's boot time only approximately: the first card is the schedule's first render, and a card can also come from the V2 injection.
- It cannot prove the `5c1e83b` regression is gone, and a green `within_budget_of_first_card` is not that proof. When the relay answers quickly, the old chained render would also land inside 1500 ms. The check that pins the timer logic is jubilant-bassoon's `scripts/check-ambient-first-render.mjs` (virtual clock, red on `5c1e83b`'s code). This measures what the live page does on one run.
- Coverage (Rule 91): one document (the last), one viewport, one run per dispatch, non-gating.

## Rule 90: tested, and made to fail on purpose
Self-test 17 -> 28: six cases on the summarizer, five on the recorder running once in real Chromium against a fixture that mounts like the client (a skeleton in the served HTML, a card at 300 ms, a mount at 900 ms). Seven mutants, each applied once (anchor unique) to a temporary copy, each caught on the intended case: P1 the mount never recorded, P2 the mount stamped when the skeleton is first seen, P3 a wrong first-card selector, P4 the observer never started, P5 a strict budget comparison, P6 the gap measured from the skeleton, P7 an unobserved end reported as zero. The self-test now needs Chromium; `client-sections-probe.yml` installs it before the self-test step, and nothing else in the repository runs this script's self-test. In this sandbox it runs with `PLAYWRIGHT_BROWSERS_PATH` pointing at a directory that maps the installed browser revision to the one Playwright 1.62 asks for.

## Review, and what is still open
An independent three-lens review (fidelity to the real client, probe and CI integrity, what a reader will conclude), each finding challenged by a skeptic, was running when this was committed (workflow `wf_6ff0bc4d-09f`); its findings are not in this commit and will be applied in a follow-up commit or recorded here as not adopted.

## STAGED, not yet run on the live page
Unblocked when `client-sections-probe` is dispatched (field-laboratory Actions, `main`). Verify: the run's `outbox/client-sections-probe-manifest-latest.json` has `probed_at` after this commit, an `ambient_first_render` object with `recorded: true`, a non-null `mounted_ms`, and `after_first_card_ms` (inside `budget_ms` is the expected result with the fix live; a value of several seconds would be the panel waiting on the brief).
