# CC session — 2026-12-23 — the live-checks record stops a paging that does not advance

`verify` run 51412475197 failed in `claim-sweep`: one mutation of `scripts/mutate-live-checks-record.mjs` ("the page URL drops the offset") was a harness error. The step 3 change did not touch these files.

Cause: with the offset dropped, `readDay` asked for the same page for ever and ran until memory ran out. Measured here: 56 s, against the harness's 60 s limit per mutation. The catch came from a crash, and a slower runner reached the limit first.

Fix: `readDay` stops when a page says there is more while the rows read already reach the relay's `total`. An honest page is a slice that starts at the rows already read, so this cannot happen with a relay that advances. One self-test row and one mutation for the guard. The same guard protects the scheduled record from a relay that ignores the offset.

Results here: self-test 68 of 68; mutations 66 of 66 caught, the whole suite in 3 s (57 s before).
