#!/usr/bin/env node
// field-renderer.mjs — renders an NCAA football field as SVG with team-specific colors.
// Usage: node scripts/field-renderer.mjs [team-key]
// Without a key, renders a neutral green field. With a key (e.g. "ohio-state"), renders
// that team's colors and end zone text.

// NCAA field dimensions (yards)
const FIELD_LENGTH = 100;    // playing field
const END_ZONE = 10;         // each end zone
const TOTAL_LENGTH = FIELD_LENGTH + 2 * END_ZONE; // 120
const FIELD_WIDTH = 160 / 3; // 53⅓ yards (160 feet)
const HASH_FROM_SIDELINE = 20; // NCAA: 60 feet = 20 yards from sideline

// SVG scale: 10px per yard
const SCALE = 10;
const PADDING = 20; // px around field

const svgW = TOTAL_LENGTH * SCALE + 2 * PADDING;
const svgH = FIELD_WIDTH * SCALE + 2 * PADDING;

// Sample FBS teams — enough to prove the renderer. Full table comes from CFBD.
const TEAMS = {
  'ohio-state': {
    school: 'Ohio State', abbreviation: 'OSU',
    color: '#BB0000', altColor: '#666666',
    endZoneText: 'OHIO STATE', fieldColor: '#2E7D32',
    stadium: 'Ohio Stadium', capacity: 102780
  },
  'michigan': {
    school: 'Michigan', abbreviation: 'MICH',
    color: '#00274C', altColor: '#FFCB05',
    endZoneText: 'MICHIGAN', fieldColor: '#2E7D32',
    stadium: 'Michigan Stadium', capacity: 107601
  },
  'alabama': {
    school: 'Alabama', abbreviation: 'ALA',
    color: '#9E1B32', altColor: '#828A8F',
    endZoneText: 'ALABAMA', fieldColor: '#2E7D32',
    stadium: 'Bryant-Denny Stadium', capacity: 100077
  },
  'georgia': {
    school: 'Georgia', abbreviation: 'UGA',
    color: '#BA0C2F', altColor: '#000000',
    endZoneText: 'GEORGIA', fieldColor: '#2E7D32',
    stadium: 'Sanford Stadium', capacity: 92746
  },
  'boise-state': {
    school: 'Boise State', abbreviation: 'BSU',
    color: '#0033A0', altColor: '#D64309',
    endZoneText: 'BRONCOS', fieldColor: '#0033A0', // the famous blue turf
    stadium: 'Albertsons Stadium', capacity: 36387
  },
  'clemson': {
    school: 'Clemson', abbreviation: 'CLEM',
    color: '#F56600', altColor: '#522D80',
    endZoneText: 'CLEMSON', fieldColor: '#2E7D32',
    stadium: 'Memorial Stadium', capacity: 81500
  },
  'texas': {
    school: 'Texas', abbreviation: 'TEX',
    color: '#BF5700', altColor: '#FFFFFF',
    endZoneText: 'TEXAS', fieldColor: '#2E7D32',
    stadium: 'DKR-Texas Memorial Stadium', capacity: 100119
  },
  'lsu': {
    school: 'LSU', abbreviation: 'LSU',
    color: '#461D7C', altColor: '#FDD023',
    endZoneText: 'LSU TIGERS', fieldColor: '#2E7D32',
    stadium: 'Tiger Stadium', capacity: 102321
  }
};

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function renderField(teamKey) {
  const team = teamKey ? TEAMS[teamKey] : null;
  const fieldColor = team?.fieldColor || '#2E7D32';
  const endZoneColor = team?.color || '#1B5E20';
  const endZoneTextColor = team?.altColor || '#FFFFFF';
  const endZoneText = team?.endZoneText || '';
  const title = team ? `${team.school} — ${team.stadium}` : 'NCAA Football Field';

  // Coordinate transform: field yards → SVG px
  const x = (yardFromLeftEZ) => PADDING + yardFromLeftEZ * SCALE;
  const y = (yardFromBottom) => PADDING + (FIELD_WIDTH - yardFromBottom) * SCALE;

  let lines = [];
  const add = (s) => lines.push(s);

  add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`);
  add(`<title>${esc(title)}</title>`);
  add(`<defs>`);
  add(`  <pattern id="grass" width="4" height="4" patternUnits="userSpaceOnUse">`);
  add(`    <rect width="4" height="4" fill="${fieldColor}"/>`);
  add(`    <line x1="0" y1="2" x2="4" y2="2" stroke="${fieldColor}" stroke-opacity="0.15" stroke-width="0.5"/>`);
  add(`  </pattern>`);
  add(`</defs>`);

  // Background
  add(`<rect width="${svgW}" height="${svgH}" fill="#1a1a1a"/>`);

  // Playing field (green)
  add(`<rect x="${x(END_ZONE)}" y="${y(FIELD_WIDTH)}" width="${FIELD_LENGTH * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="url(#grass)" stroke="#fff" stroke-width="2"/>`);

  // End zones
  add(`<rect x="${x(0)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${endZoneColor}" stroke="#fff" stroke-width="2"/>`);
  add(`<rect x="${x(END_ZONE + FIELD_LENGTH)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${endZoneColor}" stroke="#fff" stroke-width="2"/>`);

  // End zone text (rotated, auto-scaled to fit)
  if (endZoneText) {
    const availLen = FIELD_WIDTH * SCALE - 40; // px along the text run (field width minus margins)
    const availDepth = END_ZONE * SCALE - 12; // px for text height (end zone depth)
    // Impact/bold chars are ~0.7× fontSize wide; letter-spacing adds ~3px per gap
    const gaps = endZoneText.length - 1;
    const maxByLength = (availLen - gaps * 3) / (endZoneText.length * 0.7);
    const maxByDepth = availDepth * 0.78;
    const ezFontSize = Math.min(maxByLength, maxByDepth, 55);
    const ls = Math.max(1, Math.min(6, (availLen - endZoneText.length * ezFontSize * 0.7) / gaps)).toFixed(0);

    const leftCx = x(END_ZONE / 2);
    const midFieldY = y(FIELD_WIDTH / 2) + FIELD_WIDTH * SCALE / 2;
    const textStyle = `font-family="Impact,'Arial Black',sans-serif" font-weight="900" font-size="${ezFontSize.toFixed(1)}" fill="${endZoneTextColor}" letter-spacing="${ls}" stroke="${endZoneColor}" stroke-width="0.3" paint-order="stroke"`;

    add(`<text x="${leftCx}" y="${midFieldY}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90,${leftCx},${midFieldY})" ${textStyle}>${esc(endZoneText)}</text>`);

    const rightCx = x(END_ZONE + FIELD_LENGTH + END_ZONE / 2);
    add(`<text x="${rightCx}" y="${midFieldY}" text-anchor="middle" dominant-baseline="central" transform="rotate(90,${rightCx},${midFieldY})" ${textStyle}>${esc(endZoneText)}</text>`);
  }

  // Yard lines (every 5 yards) and numbers (every 10)
  for (let yd = 0; yd <= FIELD_LENGTH; yd += 5) {
    const lx = x(END_ZONE + yd);
    const topY = y(FIELD_WIDTH);
    const botY = y(0);
    const isMajor = yd % 10 === 0;
    add(`<line x1="${lx}" y1="${topY}" x2="${lx}" y2="${botY}" stroke="#fff" stroke-width="${isMajor ? 2 : 1}" stroke-opacity="${isMajor ? 0.9 : 0.5}"/>`);

    if (isMajor && yd > 0 && yd < FIELD_LENGTH) {
      const num = yd <= 50 ? yd : 100 - yd;
      const fontSize = 22;
      const inset = 14; // px from sideline
      // Top number (near top sideline, inside field)
      add(`<text x="${lx}" y="${topY + inset + fontSize}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${fontSize}" fill="#fff" fill-opacity="0.8">${num}</text>`);
      // Bottom number (near bottom sideline, rotated 180°)
      const botTextY = botY - inset - 2;
      add(`<text x="${lx}" y="${botTextY}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${fontSize}" fill="#fff" fill-opacity="0.8" transform="rotate(180,${lx},${botTextY - fontSize / 2})">${num}</text>`);
    }
  }

  // Hash marks (NCAA: 20 yards from each sideline)
  for (let yd = 1; yd < FIELD_LENGTH; yd++) {
    if (yd % 5 === 0) continue; // already have yard lines
    const lx = x(END_ZONE + yd);
    const hashLen = 2; // px
    // Top hash
    const topHashY = y(FIELD_WIDTH - HASH_FROM_SIDELINE);
    add(`<line x1="${lx}" y1="${topHashY - hashLen}" x2="${lx}" y2="${topHashY + hashLen}" stroke="#fff" stroke-width="1" stroke-opacity="0.6"/>`);
    // Bottom hash
    const botHashY = y(HASH_FROM_SIDELINE);
    add(`<line x1="${lx}" y1="${botHashY - hashLen}" x2="${lx}" y2="${botHashY + hashLen}" stroke="#fff" stroke-width="1" stroke-opacity="0.6"/>`);
    // Sideline hashes
    add(`<line x1="${lx}" y1="${y(FIELD_WIDTH)}" x2="${lx}" y2="${y(FIELD_WIDTH) + hashLen}" stroke="#fff" stroke-width="1" stroke-opacity="0.4"/>`);
    add(`<line x1="${lx}" y1="${y(0) - hashLen}" x2="${lx}" y2="${y(0)}" stroke="#fff" stroke-width="1" stroke-opacity="0.4"/>`);
  }

  // Goal lines (thicker)
  add(`<line x1="${x(END_ZONE)}" y1="${y(FIELD_WIDTH)}" x2="${x(END_ZONE)}" y2="${y(0)}" stroke="#fff" stroke-width="3"/>`);
  add(`<line x1="${x(END_ZONE + FIELD_LENGTH)}" y1="${y(FIELD_WIDTH)}" x2="${x(END_ZONE + FIELD_LENGTH)}" y2="${y(0)}" stroke="#fff" stroke-width="3"/>`);

  // Midfield marker
  const midX = x(END_ZONE + 50);
  const midY = y(FIELD_WIDTH / 2) + FIELD_WIDTH * SCALE / 2;
  if (team) {
    add(`<circle cx="${midX}" cy="${midY}" r="30" fill="${team.color}" fill-opacity="0.3" stroke="${team.altColor}" stroke-width="2"/>`);
    add(`<text x="${midX}" y="${midY}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="20" fill="${team.altColor}">${esc(team.abbreviation)}</text>`);
  }

  // Title
  add(`<text x="${svgW / 2}" y="${PADDING - 5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#999">${esc(title)}</text>`);

  add(`</svg>`);
  return lines.join('\n');
}

// --- Player markers ---
// Accepts an SVG string and an array of player positions, returns SVG with markers added.
// Each player: { x: yards from left goal line (0-100), y: yards from bottom sideline (0-53.33),
//   number?: jersey number, team: 'home'|'away', label?: string }
// Coordinate system: x=0 is the left goal line, x=50 is midfield, x=100 is the right goal line.
// y=0 is the bottom sideline, y=53.33 is the top sideline.
function addPlayerMarkers(svgString, players, homeColor = '#0033A0', awayColor = '#BA0C2F') {
  const markerRadius = 8;
  const insertBefore = '</svg>';
  let markers = [];

  for (const p of players) {
    const px = PADDING + (END_ZONE + p.x) * SCALE;
    const py = PADDING + (FIELD_WIDTH - p.y) * SCALE;
    const color = p.team === 'home' ? homeColor : awayColor;
    const stroke = p.team === 'home' ? '#fff' : '#fff';

    markers.push(`<circle cx="${px}" cy="${py}" r="${markerRadius}" fill="${color}" stroke="${stroke}" stroke-width="1.5" opacity="0.9"/>`);
    if (p.number != null) {
      markers.push(`<text x="${px}" y="${py}" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-weight="bold" font-size="8" fill="#fff">${p.number}</text>`);
    }
    if (p.label) {
      markers.push(`<text x="${px}" y="${py - markerRadius - 3}" text-anchor="middle" font-family="Arial,sans-serif" font-size="7" fill="#ccc">${esc(p.label)}</text>`);
    }
  }

  return svgString.replace(insertBefore, markers.join('\n') + '\n' + insertBefore);
}

// Demo: a sample play formation (shotgun spread, 11 personnel)
function demoFormation() {
  const LOS = 25; // 25-yard line
  return [
    // Offense (home) — shotgun spread
    { x: LOS, y: 26.67, team: 'home', number: 50, label: 'C' },      // Center
    { x: LOS, y: 23.5, team: 'home', number: 72, label: 'LG' },      // Left Guard
    { x: LOS, y: 29.8, team: 'home', number: 76, label: 'RG' },      // Right Guard
    { x: LOS, y: 20.3, team: 'home', number: 74, label: 'LT' },      // Left Tackle
    { x: LOS, y: 32.9, team: 'home', number: 78, label: 'RT' },      // Right Tackle
    { x: LOS - 5, y: 26.67, team: 'home', number: 7, label: 'QB' },  // QB in shotgun
    { x: LOS - 6, y: 30, team: 'home', number: 22, label: 'RB' },    // Running back
    { x: LOS, y: 7, team: 'home', number: 1, label: 'WR' },          // Split end (wide left)
    { x: LOS, y: 46, team: 'home', number: 4, label: 'WR' },         // Flanker (wide right)
    { x: LOS + 1, y: 15, team: 'home', number: 11, label: 'SL' },    // Slot left
    { x: LOS, y: 36, team: 'home', number: 85, label: 'TE' },        // Tight end

    // Defense (away) — 4-3
    { x: LOS + 1, y: 22, team: 'away', number: 91 },    // DE
    { x: LOS + 1, y: 25, team: 'away', number: 97 },    // DT
    { x: LOS + 1, y: 28, team: 'away', number: 93 },    // DT
    { x: LOS + 1, y: 31, team: 'away', number: 95 },    // DE
    { x: LOS + 4, y: 20, team: 'away', number: 52 },    // OLB
    { x: LOS + 3, y: 26.67, team: 'away', number: 54 }, // MLB
    { x: LOS + 4, y: 33, team: 'away', number: 56 },    // OLB
    { x: LOS + 7, y: 15, team: 'away', number: 24 },    // CB
    { x: LOS + 7, y: 38, team: 'away', number: 21 },    // CB
    { x: LOS + 12, y: 20, team: 'away', number: 3 },    // SS
    { x: LOS + 15, y: 26.67, team: 'away', number: 8 }, // FS
  ];
}

// --- Viewer HTML ---
function renderViewer() {
  const teamKeys = Object.keys(TEAMS);
  let html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>FBS Stadium Field Renderer</title>
<style>
  body { background: #111; color: #eee; font-family: system-ui, sans-serif; margin: 0; padding: 20px; }
  h1 { font-size: 1.4rem; margin: 0 0 16px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(600px, 1fr)); gap: 24px; }
  .card { background: #1a1a1a; border-radius: 8px; overflow: hidden; }
  .card svg { width: 100%; height: auto; display: block; }
  .meta { padding: 12px 16px; font-size: 0.85rem; color: #aaa; }
  .meta strong { color: #eee; }
  select { background: #222; color: #eee; border: 1px solid #444; padding: 6px 12px; border-radius: 4px; font-size: 0.9rem; margin-bottom: 16px; }
</style>
</head>
<body>
<h1>FBS Stadium Field Renderer</h1>
<p style="color:#888;margin:0 0 20px;">Proof: ${teamKeys.length} sample teams. Full FBS (134 teams) from CFBD API.</p>
<div class="grid">
`;

  // Formation demo first
  const demoField = renderField('ohio-state');
  const demoPlayers = demoFormation();
  const demoSvg = addPlayerMarkers(demoField, demoPlayers, '#BB0000', '#00274C');
  html += `<div class="card" style="grid-column: 1 / -1;">${demoSvg}<div class="meta"><strong>Formation Demo</strong> — Shotgun Spread vs 4-3 Defense at the 25-yard line (Ohio State field)</div></div>\n`;

  // Neutral field
  html += `<div class="card">${renderField(null)}<div class="meta"><strong>Standard NCAA Field</strong> — neutral</div></div>\n`;

  for (const key of teamKeys) {
    const t = TEAMS[key];
    html += `<div class="card">${renderField(key)}<div class="meta"><strong>${t.school}</strong> — ${t.stadium} (${t.capacity.toLocaleString()})</div></div>\n`;
  }

  html += `</div>\n</body>\n</html>`;
  return html;
}

// --- CLI ---
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

if (args[0] === '--viewer' || args.length === 0) {
  const outPath = join(__dirname, '..', 'site', 'field-viewer.html');
  const html = renderViewer();
  writeFileSync(outPath, html);
  console.log(`wrote ${outPath} (${(html.length / 1024).toFixed(1)} KB, ${Object.keys(TEAMS).length + 1} fields)`);
} else {
  const key = args[0];
  if (key && !TEAMS[key]) {
    console.error(`unknown team: ${key}. available: ${Object.keys(TEAMS).join(', ')}`);
    process.exit(1);
  }
  const svg = renderField(key || null);
  process.stdout.write(svg);
}
