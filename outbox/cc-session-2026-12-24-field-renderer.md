# CC Session 2026-12-24 — FBS Field Renderer

**Date:** 2026-12-24
**Repo:** field-laboratory
**Branch:** claude/upbeat-heisenberg-s53ofr
**Scope:** NCAA football field SVG renderer with player marker support

## What was built

`scripts/field-renderer.mjs` — a standalone Node.js tool that renders NCAA
football fields as SVG with per-team customization and x,y player positioning.

### Capabilities

1. **Field rendering:** Standard NCAA dimensions (120 x 53.33 yards), yard lines
   every 5 yards, numbered every 10, hash marks at NCAA width (20 yards from
   sideline), goal lines, end zones.

2. **Per-team customization:** End zone fill color, end zone text (auto-scaled to
   fit), field surface color (green by default; Boise State's blue turf supported),
   midfield logo placeholder with team abbreviation.

3. **Player markers:** `addPlayerMarkers(svgString, players, homeColor, awayColor)`
   places dots at x,y coordinates with jersey numbers and position labels. Coordinate
   system: x = yards from left goal line (0-100), y = yards from bottom sideline
   (0-53.33).

4. **Formation demo:** `demoFormation()` returns a shotgun spread vs 4-3 defense
   at the 25-yard line (22 players with positions and jersey numbers).

5. **HTML viewer:** `--viewer` mode generates `site/field-viewer.html` with all
   sample fields in a grid (generated output, not committed).

### Team data: 136 FBS teams from ESPN (probed 2026-12-24)

Saved to `data/fbs-teams-espn.json`. Source: ESPN standings API (seasons 2024
+ 2025) for FBS team IDs, matched against ESPN teams list for colors.

| conference | count |
|---|---|
| SEC | 16 |
| Big Ten | 18 |
| Big 12 | 16 |
| ACC | 17 |
| Mountain West | 12 |
| AAC | 14 |
| Sun Belt | 14 |
| MAC | 13 |
| Conference USA | 12 |
| Pac-12 | 2 |
| Independents | 2 |

Boise State blue turf handled via `SPECIAL_TURF` map.

## Verification

- Browser rendering verified via Playwright screenshot (Chromium, 1400x2400
  viewport, deviceScaleFactor 2). All 9 fields rendered correctly.
- Formation demo: 22 player markers placed at correct positions, jersey numbers
  readable, home/away colors distinct.
- Boise State blue turf renders as expected.

## Connection to tracking data investigation

This renderer is the visual layer for the CFB spatial data investigation
(session doc: `field-relay-nba/outbox/cc-session-2026-12-24-teamworks-probe.md`,
15 addenda). The `addPlayerMarkers()` function accepts the same x,y coordinate
format that:

- SkillCorner's tracking data provides (10 fps, center-origin meters, convertible)
- The Layer 2 formation-template model would estimate
- DIY CV pipelines would extract

## Commit 2: 3D perspective renderer

`renderField3D(teamKey)` — renders a perspective-projected field from an elevated
camera angle. Features:

- **Perspective projection:** near edge 1000px, far edge 520px, broadcast-camera tilt
- **Mowing stripes:** alternating 5-yard bands with subtle shading
- **Stadium bowl:** dark elliptical silhouettes behind far end zone
- **Depth fog:** linear gradient darkening toward the far end
- **Goal posts:** golden uprights with crossbar at both ends, scaled by depth
- **3D player markers:** `addPlayerMarkers3D()` with ground shadow ellipses, depth-sorted
  rendering (far players drawn first), raised dots with drop-shadow filter
- **Depth-scaled text:** yard numbers and end zone text shrink with distance

Verified: Playwright screenshot of full viewer — 3D Ohio State with 22-player formation,
3D Michigan, 3D Boise State (blue turf in perspective), 3D LSU.

## Open

- [x] ~~Probe CFBD `/teams/fbs` for full 134-team color/venue table~~ done via ESPN (136 teams)
- [ ] Port to F# module for integration with field-tonight
- [x] ~~Add `site/` to .gitignore (generated output)~~ done
- [ ] Directional arrows / movement trails for play animation
- [ ] Scrimmage line and first-down marker overlays
