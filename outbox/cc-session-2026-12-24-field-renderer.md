# CC Session 2026-12-24 — FBS Field Renderer

**Date:** 2026-12-24
**Repo:** field-laboratory
**Branch:** claude/upbeat-heisenberg-s53ofr
**Scope:** NCAA football 3D field renderer — single-game replay and multi-game dashboard
**Status:** Complete. 20 commits pushed.

## What was built

`scripts/field-renderer.mjs` (~2100 lines) — a standalone Node.js tool that renders NCAA
football fields as 3D perspective SVG with per-team customization, real ESPN play-by-play
data, and multi-game dashboard output.

## Commits (20)

| # | hash | summary |
|---|---|---|
| 1 | `aca76adc` | Initial 2D renderer with 8 sample teams |
| 2 | `9416bf72` | 3D perspective renderer |
| 3 | `e1d33025` | 136 FBS teams from ESPN probe |
| 4 | `0b443313` | Add `site/` to `.gitignore` |
| 5 | `db19b994` | Play animation + stadium lore (29 teams) |
| 6 | `ccfd2bb2` | Fix end zone text centering |
| 7 | `7fe57a52` | Fix checkerboard end zone text visibility |
| 8 | `dd070b6c` | Expand stadium lore 29 → 75 |
| 9 | `d52c84a3` | Complete stadium lore for all 136 FBS programs |
| 10 | `b8b96df7` | Real play data integration via ESPN play-by-play |
| 11 | `bf2bdc7e` | Keyboard shortcuts, field flip on possession, WP overlay |
| 12 | `55b5d348` | Drive trail visualization and scoring timeline bar |
| 13 | `8eff24b9` | Bowl game banner for postseason games |
| 14 | `5beeede5` | Bowl game split end zones — away near, home far |
| 15 | `ac2533d0` | Bowl-specific midfield lore for 39 major bowl games |
| 16 | `a1d0937b` | Enlarge bowl midfield designs to 3.5× scale |
| 17 | `47c51641` | Multi-game dashboard with ET date fix |
| 18 | `d7b36f1f` | Fix WP sparkline colors and first-round labels |
| 19 | `a72ed262` | Brighten dark team colors on cards |
| 20 | `9d210c9b` | Click-to-expand game replay in dashboard |

## Capabilities

### Single-game replay (`--game <espn-id>`)
- 3D perspective field with mowing stripes, stadium bowl, depth fog, goal posts
- Real ESPN play-by-play: drives, plays, yard lines, possession
- LOS (yellow dashed) and first-down (blue solid) markers
- Ball marker with directional gain arrows
- Drive trail: green/red line segments on field, numbered dots at each play
- Drive chips: color-coded (green=TD, yellow=FG, gray=punt, red=turnover)
- Play detail panel with down/distance/description
- Win probability overlay: filled area chart, clickable to jump to any play
- Scoring timeline bar: colored dots at each scoring play, hover tooltips
- Keyboard: arrows (prev/next play/drive), space (play/pause)
- Field flip on possession change (regular season only)
- Bowl games: split end zones (away near, home far), bowl banner with name/venue/attendance
- Bowl midfield designs: 25 distinct SVG types for 39 bowls at 3.5× scale

### Multi-game dashboard (`--dashboard day <date>` or `--dashboard playoff`)
- Compact 3D field cards with score overlay and WP sparkline
- Day mode: grid of all bowl games on a given date (ET-corrected)
- Playoff mode: grouped by round (First Round / Quarterfinals / Semifinals / Championship)
- Card color brightening: `brightenForCard()` scales dark team colors to luminance 120
- First-round labels: "CFP R1 — #9 VS #8 — LAVELL EDWARDS" (seeds + venue)
- Click-to-expand: full replay overlay pre-baked as base64, UTF-8 decoded via TextDecoder
- Close with × button or Escape key

### Data files
- `data/fbs-teams-espn.json` — 136 FBS teams (colors, abbreviations, ESPN IDs)
- `data/fbs-stadium-lore.json` — stadium lore for all 136 programs
- `data/bowl-game-lore.json` — 39 bowl games with midfield designs

## Shareable artifact

Published as Claude artifact: **CFP Bracket — 3D Field Dashboard**
- Self-contained HTML with all data pre-baked (no runtime fetch)
- 4 first-round replays embedded (~160KB each, base64)
- Rerun `node scripts/field-renderer.mjs --dashboard playoff` after quarterfinals to add new replays

## Verified

- Playwright screenshots: all 136 teams render, all 39 bowl midfield designs render
- Day mode Dec 24: 2 games, ET date fix confirmed (Hawai'i Bowl on correct day)
- Playoff mode: 11 games, 4 first-round replays, all WP sparklines visible
- Click-to-expand: UTF-8 encoding clean (middle dot renders correctly)
- Card colors: BYU blue, Iowa gold, ND gold all readable on dark background

## Open

- [ ] Port to F# module for integration with field-tonight
- [ ] Regenerate artifact after quarterfinals (Dec 31 / Jan 1)
