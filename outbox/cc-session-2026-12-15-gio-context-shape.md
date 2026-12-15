# 2026-12-15 — does `/context/game` serve `archive.briefs`? (probe, not yet a finding)

**Why this probe exists.** `scripts/gio-lib.mjs` line 88 reads `contextResp.archive.briefs[0].brief_text`. The relay's source
(`field-relay-nba` `src/index.js`, `findBriefs`, read 2026-12-15) builds `archive` as `{ gameBriefs, slateBrief, priorBrief }` and has no `briefs` key
(`briefs:` at line 13173 belongs to the `/context/date` handler, whose capture `data/context-2026-10-10.json` has a top-level `briefs`).
The committed GIO evidence (`outbox/gio-live-2026-12-13-401910098-20261215T004501Z.json`) carries `context.brief: null` beside context source `ok`.
The three agree, and none of them is the deployed Worker. This is a premise (Rule 100), not a finding, until the workflow below has answered.

**The probe.** `.github/workflows/context-game-capture.yml` (dispatch only, one GET): saves the body byte for byte and prints the keys of the body and of
`archive`, the length of each list, and whether `archive.briefs` / `archive.gameBriefs` exist. Its shape script was run here on a synthetic body and printed
the expected lines; the workflow passes `actionlint` and `yaml.safe_load`.

**Refutation, stated in advance.** The premise is refuted if the committed `.txt` says `has archive.briefs: true`, or `archive` has a `briefs` key with a
non-empty list. It is confirmed if `has archive.briefs: false` and `has archive.gameBriefs: true`.

**What follows from each outcome** (nothing is built on it until the run reports): confirmed → `gio-lib` reads `archive.gameBriefs[0].brief_text`, the
self-test uses the captured shape, and the Rule 90 entries cover the read; refuted → the self-test's `archive.briefs` stand-in stays, and `context.brief: null`
needs another explanation.
