# GIO phase two: how identities and data are linked today (2026-12-26)

Plan: `GIO-DEVELOPMENT-PLAN-2026-12-26.md`, section 5. Inspected: field-tonight, field-relay-nba, field-laboratory, the prototype page and the app (jubilant-bassoon), D1 `field-archive`, and the key list of R2 `field-relay-data`. field-playground was not inspected.

**Answer: there is no canonical identity layer.** Games are joined by provider event ids where a row holds one, and otherwise by team names. Teams, players, competitions and seasons have no shared id anywhere.

## 1. What exists, by entity

| entity | today | gap |
|---|---|---|
| sport, competition | relay `V2_LEAGUES` keys and several label tables; `Sport` in both F# repos mixes sport and competition | no competition id |
| season | `2025-2026`, `20252026`, `2026` and `2026-27` all in use; years hard-coded in R2 writers | no season id |
| team | name matching; provider team ids on a row when one was sent | no team id, no alias table |
| player | nflverse, ESPN, BSD and NHL ids stay inside their own modules; MLB and NHL R2 files key by last name | no player id |
| game | D1 row id, `espn_event_id`, `bsd_event_id`; `gio-identity.js` joins NHL to ESPN; `CanonicalFeed.fs` records how a join was made | no crosswalk table |
| game event, stat record | provider shapes passed through | no schema |

## 2. Findings I ran myself

1. **A wrong write, now fixed locally (relay `ee461fa67`, not pushed).** `POST /archive/drama` matched part of an id, so the app's schedule position `g1` to `g7` named playoff rows. The seven postseason rows holding a `drama_peak` are exactly the seven that statement picks. Record: relay `docs/CC-CMD-2026-07-06-drama-peak-immutability-guard.md`, addendum.
2. **The relay's team resolver ignores sport.** `resolveTeamKey("Rangers")` is `texasrangers`, `("Spurs")` is `tottenhamhotspur`, and `("Hurricanes")` differs from `("Carolina Hurricanes")`.
3. **Five nicknames are declared twice in `_NAME_TO_ABBR`** (`context-assembler.js` 51-121); the later one wins: giants NYG, cardinals ARI, panthers CAR, jets NYJ, kings SAC. What this changes in output was not measured.
4. **D1 `regular_season_games`, 7,980 rows:** 400 have no `espn_event_id`, 7,092 no `home_team_id`, 2,092 have a `bsd_event_id`, 44 hold a 10-digit league id where an ESPN id belongs, 1 holds an `aflapi:` id. 76 older duplicate rows remain (NBA 9, WNBA 23, NHL 44); deleting them is an open owner decision.
5. **R2 `field-relay-data`: 3,712 objects** (listed through `/bsd/r2/list`, every key starting with a letter, digit, `.`, `_` or `-`; no page failed).

| prefix | objects | newest |
|---|---|---|
| `bsd/` (12 competitions: bundesliga, conference, eflchamp, eflcup, epl, europa, laliga, ligue1, mls, seriea, ucl, wc26) | 3,671 | 2026-12-21 |
| `nfl/2025`, `nfl/2026` | 21 | 2026-12-23 |
| `mlb/2026` | 5 | 2026-12-21 |
| `nba/2026` | 2 | 2026-12-09 |
| `nhl/2026`, `nhl/scf-2026` | 3 | 2026-12-24 |
| `soccer/fbref` | 7 | 2026-06-23 |
| `uefa/2026-27` | 3 | 2026-12-25 |

## 3. Found by reading code, not run

- **The app's `g1`, `g2` positions also key local stores** (drama history, linescores, score snapshots), so one day's values can be read for another day's game (`field.js` 3458, 35433, 37660).
- **`_gameId` means two things** in the app: a relay id and a position (`src/identity/index.ts` 115; `field.js` 12303, 18559).
- **One localStorage key, two formats:** `field_my_teams` holds full names in the app and abbreviations in the prototype (`field.js` 22289; `prototype.html` 1677).
- **Prototype FBref** matches a club by the last word of its name (`prototype.html` 2067), so "United" or "City" can pick the wrong club.
- **field-tonight `CanonicalFeed` aliases are not scoped to a league** (`CanonicalFeed.fs` 147).
- **The same team-name rule exists at least seven times** across the two F# repos, and three BSD join rules in the relay disagree on orientation and prefix length.

## 4. What to build on, not replace

| piece | where |
|---|---|
| one event, one row; NHL by date and both clubs | relay `src/archive-event-row.js` |
| `identity.providerIds` (espn, nhle, bsd) and per-group provenance | relay `gio-v1.js`, lab `scripts/gio-lib.mjs` |
| join outcome: by id, by club pair, ambiguous, unmatched | tonight `src/CanonicalFeed.fs` 162-217 |
| ESPN ids of 92 English clubs; league-scoped spellings | tonight `src/TeamIds.fs`, `TeamColours.fs` |
| stamped against inferred | lab `src/Corpus.fs` 80 |
| claim with a time window; evidence checks | tonight `src/Journalism.fs` 281, `Scoreline.fs` 81 |
| shot coordinates, decoder and a live shot map (soccer) | tonight `src/SoccerMatch.fs`, `DossierView.fs` 596 |
| NHL play-by-play captures with coordinates, 328 games | lab `data/nhl-second-wind-population/` |

## 5. Standing positions this touches

- Relay `outbox/game-identity-resolver-discovery-2026-07-15.md` recommended against an identity resolver. The owner's plan of 2026-12-26 asks for one, and the recommendation's own condition for changing (a fourth or fifth id collision in real data) is met by the duplicate rows and finding 1.
- LAB-FIRST-A and the plan's repository order: identity is data every repository reads, so it belongs in the relay, which owns the data contract (Rule 60); analysis is built here; field-tonight is the first screen.
- Open CC-CMDs that already cover part of this, to add to rather than refile: relay `2026-09-13-team-key-sport-blind`, `2026-09-13-archive-duplicate-rows`, `2026-12-14-v2-gio-route` (its "Sport-Independent Game Identity" section), `2026-09-11-odds-identity-join-cfb`, `2026-12-05-matcher-leaves-48-games-unpriced`; app `2026-12-03-thread-room-key`.

## 6. Order of work proposed

1. **Game crosswalk** in the relay: one FIELD game id, every provider event id, how each was matched. It has the most existing material.
2. **Teams**, seeded from the archive's provider team ids and `TeamIds.fs`, scoped by competition, with unmatched names listed rather than guessed.
3. **Players**, starting with the sport of the first analysis, soccer (BSD shot data carries a player id).
