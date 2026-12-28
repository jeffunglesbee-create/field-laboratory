# 2026-12-27 — A9/A3 coverage note

Recorded on `docs/CC-CMD-2026-08-23-finality-dimension.md`, not filed as a new CC-CMD: three causes of wrong recap
wording were fixed in field-relay-nba (`99f50aab9`, `6e37ad003`). The measurements and the checks
are in the relay's `outbox/cc-session-2026-12-27-recap-wording.md`. Nothing in this repository's code changed.

2026-12-28 (owner: "push without rewriting"): `5c88553ac` there makes the NHL finals writer reuse a stored recap by the game's
facts, not the prompt's text, so the new wording applies only to recaps written from now on. Its record is the relay's
`outbox/cc-session-2026-12-28-recap-no-rewrite.md`.
