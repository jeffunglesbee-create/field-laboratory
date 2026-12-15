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

## RESULT (run 49509817319, 2026-12-15 09:38 UTC): the premise is CONFIRMED on the deployed Worker

`outbox/context-game-NBA_2026-12-13_e401910098-20261215T093834Z.txt`, `GET /context/game/NBA_2026-12-13_e401910098` → HTTP 200, 11285 bytes:

```
body keys:    ok, id, resolved, id_form, game, archive, series, enrichment, bracketDelta
archive keys: gameBriefs, slateBrief, priorBrief
  archive.gameBriefs: array of 5; first item keys: id, brief_type, brief_text, quality_score, source, model, word_count, created_at
has archive.briefs:     false
has archive.gameBriefs: true
```

The refutation test written beforehand ("`has archive.briefs: true`") did not fire. `gio-lib.mjs` was reading a key the route does not serve, so `context.brief`
was `null` beside context source `ok` for a game that has five stored briefs (`game_brief`, two `night_owl`, `game_recap`, `pre_game`; newest first).
The CC-CMD's "VERIFIED on the lab side" (2026-12-15) was true of what `check-gio-live` asks (schema, event, source states) and silent on `context.brief`, which
it does not read.

**Fixed in `scripts/gio-lib.mjs`:** the brief is read from `archive.gameBriefs[0].brief_text`. Same intent as before (the newest stored brief), the key the
relay serves. The capture is committed verbatim as `data/context-game-NBA_2026-12-13_e401910098.json` (`data/` holds captures; `test/fixtures/` holds
deliberately corrupted files, per `test/README.md`) and the self-test's "real capture" scenario assembles from it.

**An open question this surfaced, not decided here:** `gameBriefs` mixes brief types, ordered by `created_at`, not by type. "The newest" is whatever was written
last: today a `game_brief`, but a later `night_owl` (client-written) would take its place. Which type `context.brief` should carry is the owner's choice.
Candidates: the newest of any type (what the code now does), the newest `game_brief` only, or `brief_type` carried beside the text. Nothing was changed
beyond the key, because that choice alters what a consumer of `field.gio.v1` reads.
