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

## Commit 5: Play animation + stadium lore layer

### Play animation

`renderPlayAnimation(teamKey, play)` — generates a self-contained HTML page with
embedded JavaScript animation.

- **Waypoint interpolation:** `lerp()` and `interpolateWaypoints()` map player
  keyframe positions to per-frame coordinates. Each player defined by `[frame, x, y]`
  waypoints; the engine lerps between them.
- **Demo play:** `demoPlay()` — 36-frame slant route, shotgun spread vs 4-3, 22
  players, LOS at 25. Events: pre-snap → snap → QB sets → reading → ball released →
  catch → tackle.
- **Trail rendering:** client-side SVG polylines from frame history, ghost dots at
  recent positions (last 5 frames, fading opacity).
- **Ball trajectory:** in-air parabolic arc between throw and catch frames (frames
  18-22), larger ball with lace line detail. Ground ball is smaller, tracks carrier.
- **Playback controls:** play/pause, step forward/back, timeline scrub, speed control
  (0.25×-4×), trail toggle. Event labels update with current frame.
- **CLI:** `--play [team]` generates `site/field-play.html` (default: Ohio State).

### Stadium lore layer (`data/fbs-stadium-lore.json`)

29 FBS programs with render-impacting tradition data:

| Feature | Teams | Rendering |
|---|---|---|
| Checkerboard end zones | Tennessee | 5×10 alternating grid in both 2D and 3D perspective |
| Split end zone text | All 29 lore teams | "TENNESSEE"/"VOLS", "GEORGIA"/"DAWGS", etc. |
| Hedges border | Georgia | Dark green outline around field perimeter |
| Horseshoe bowl | Ohio State | U-shaped bowl with extending side stands |
| Hill + Howard's Rock | Clemson | Grass slope below near end zone with rock marker |
| Tiger paw midfield | Clemson | 4 toe circles + pad ellipse |
| Power T midfield | Tennessee | Block T geometric shape |
| Longhorn midfield | Texas | Horn silhouette path |
| Spear midfield | Florida St | Line + arrowhead |
| Tiger eye midfield | LSU | Concentric ellipses with pupil |
| Touchdown Jesus backdrop | Notre Dame | Building silhouette with cross arms behind far bowl |
| Coliseum torch backdrop | USC | Peristyle columns with flame |
| Stadium name + capacity | All 29 | Title bar: "Ohio Stadium — The Horseshoe (102,780)" |
| Lore text | All 29 | Footer: "Checkerboard end zones since 1989" |

Verified: Playwright screenshots of Tennessee (checkerboard in 2D and 3D),
Georgia (hedges in 2D and 3D), Clemson (hill + paw in 3D), Ohio State
(horseshoe bowl in 3D), Texas (longhorn midfield), Notre Dame (Touchdown Jesus
backdrop), all rendering correctly.

## Open

- [x] ~~Probe CFBD `/teams/fbs` for full 134-team color/venue table~~ done via ESPN (136 teams)
- [ ] Port to F# module for integration with field-tonight
- [x] ~~Add `site/` to .gitignore (generated output)~~ done
- [x] ~~Directional arrows / movement trails for play animation~~ done
- [x] ~~Scrimmage line and first-down marker overlays~~ LOS marker done (yellow dashed line)
- [x] ~~Fix end zone text centering (was offset to bottom edge of field)~~ done
- [x] ~~Dark outline on checkerboard end zone text for visibility~~ done
- [x] ~~Expand stadium lore from 29 to 75 programs~~ done (fixed texas-am, iowa-state, app-state key mismatches)
- [x] ~~Complete stadium lore for all 136 FBS programs~~ done (136/136 matched, 0 orphans)
- [x] ~~Real play data integration~~ done (ESPN play-by-play via `--game <id>`)
  - `fetchGame()` pulls drives/plays from ESPN summary API
  - `renderGamePage()` generates interactive page: 3D field, LOS/first-down lines, gain arrows, ball marker, drive chips, play detail panel
  - Auto-advance with play/pause, prev/next, timeline scrub
  - Drive chips color-coded: green=TD, yellow=FG, gray=punt, red=turnover
  - Verified with 401874415 (WYO 34 at TULN 26): 20 drives, 153 plays, both teams resolved from lore
  - Keyboard shortcuts: arrow left/right (prev/next play), up/down (prev/next drive), space (play/pause)
  - Field flip on possession change: away team's 3D field when away has ball, home team's field when home has ball
  - Win probability overlay: ESPN WP data (168 entries matched 167/168 plays), filled area chart with marker dot, clickable to jump to any play
  - Drive trail visualization: green/red line segments on the 3D field showing play-by-play progression within a drive, with numbered dots at each play's start
  - Scoring timeline bar: horizontal strip below WP chart with colored dots at each scoring play (10 total), hover tooltips showing team/type/score, clickable to jump, running score display tracks position
  - Bowl game banner: gold gradient text banner for postseason games (season.type=3), shows bowl name from `header.gameNote`, venue from `gameInfo.venue.fullName`, attendance. Regular season games show no banner.
  - Bowl split end zones: postseason games render one combined field with away team's end zone (near/bottom) and home team's end zone (far/top), each in that team's colors and text. No field flip on possession change — the split field stays fixed. `renderBowlField3D(awayKey, homeKey)` handles this. Regular season games keep the two-field flip mechanism.
  - Bowl-specific midfield lore (`data/bowl-game-lore.json`): 39 bowl games with unique midfield designs. 25 distinct design types: rose (petals+center), fleur-de-lis (Sugar/New Orleans), orange (fruit+stem), star/lone-star, peach (fruit+leaf), fiesta (colored dots ring), zia (NM sun symbol), bell (Liberty), alamo (mission facade), gator (silhouette), music-note (Music City), sun (rays), dice (Las Vegas), pop-tart, pinstripes+NY (Yankee Stadium), diamond (Fenway), hibiscus (Hawaiʻi), cactus (Arizona), pirate (Gasparilla), military-star (Armed Forces/Military), shield, heart (Cure), mayo-jar (Duke's Mayo), potato (Idaho), palm-tree, citrus, poinsettia. Lookup by longest-key-first substring match against slugified ESPN `gameNote`, tested against 20 actual ESPN bowl names (20/20 matched).
  - Midfield design scale: 3.5× base perspective scale for visual prominence. Gator design enhanced with dark outline stroke for contrast against green field surface.
  - Multi-game dashboard (`--dashboard day <date>` and `--dashboard playoff`): compact 3D cards with score overlay and WP sparkline. Day mode grid, playoff mode grouped by round (First Round/Quarterfinals/Semifinals/Championship) with size-capped grids.
  - ET date fix for dashboard: day-mode filter now uses `toLocaleDateString('en-CA', {timeZone:'America/New_York'})` matching the relay's `fieldDayOfInstant`. Without this, 6 of 51 bowl games appeared on the wrong day (e.g. Hawai'i Bowl: UTC Dec 25, ET Dec 24). Verified: 51 games, 0 orphans, 0 doubles.
  - WP sparkline color fix: `renderCardHtml` added `'#' + homeTeam.color` but TEAMS colors already include `#`, producing `##0047ba` (invalid CSS color, invisible stroke). Removed the prefix. All 4 first-round sparklines now visible.
  - First-round labels: were all "COLLEGE FOOTBALL PLAYOFF FIRST ROUND GAME" (no differentiation). Now show seeds and venue: "CFP R1 — #9 VS #8 — LAVELL EDWARDS" using `home.rank` / `away.rank` from ESPN summary API and `gameInfo.venue.fullName`.
  - Card color brightening: `brightenForCard(primary, alt)` ensures all team abbreviations and WP sparklines are visible on the dark card background. If primary lum >= 90 use it; if alt lum >= 90 use alt; otherwise scale the brighter one up to target luminance 120. Pure black falls back to `#cccccc`. BYU `#0047ba` → `#0087ff`, Iowa → gold `#fcd116`, ND → gold `#c99700`.
  - Click-to-expand replay: clicking any dashboard card opens a full-page overlay with the complete game replay (3D field, play controls, WP overlay, drive trail, scoring timeline). Replay HTML is pre-baked at build time as base64-encoded `<script type="text/x-replay">` elements, decoded on click via `TextDecoder` for correct UTF-8. 4 first-round games embed ~160KB each. Games without drive data show "No replay data" message. Close with × button or Escape key.
