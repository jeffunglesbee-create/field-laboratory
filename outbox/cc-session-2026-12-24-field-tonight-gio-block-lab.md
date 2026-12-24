# CC session 2026-12-24: field-tonight's Dossier block from GIO, laboratory record

Records only; no laboratory code changed.

- field-tonight commit `f3a56d6` (pushed and deployed 2026-12-24): one Dossier block from the relay's `GET /v2/gio`. Its own record is
  `outbox/cc-session-2026-12-24-dossier-gio-block.md` in that repository.
- Updated here: the CC-CMD of 2026-12-14 (item 4) and the GIO and gameLine contract of 2026-12-22 (table row 5, section 6i, and the
  paragraph on which pages call `/v2/gio`).
- Not verified: no deployed field-tonight page has been read with the block.

## Later the same day

- After the push, the relay was asked sport by sport with the ids the page sends. NHL answered 404 for 4 of 4; NBA, NFL, CFB, MLB, WNBA and CBB answered 200.
- Cause and fix are in field-relay-nba `outbox/cc-session-2026-12-24-gio-nhl-espn-id.md` (commit `ea4afc3c8`). The contract doc and the CC-CMD of 2026-12-14 say so.
- Why it got through: the page's captured NHL body was fetched by the NHL game id, and no NHL Dossier was opened in the browser check.
- Deployed the same day (relay deploy run 51629795277). Deployed relay: 27 of 27 NHL ids of 12-20 to 12-22 answer. field-tonight build served locally against it: 11 of 11 NHL Dossiers show the block.
