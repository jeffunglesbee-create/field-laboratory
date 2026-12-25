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

// FBS teams loaded from ESPN probe data (136 teams, probed 2026-12-24)
import { readFileSync, writeFileSync } from 'fs';
import { join as pathJoin, dirname as pathDirname } from 'path';
import { fileURLToPath as pathFileURLToPath } from 'url';

const __dir = pathDirname(pathFileURLToPath(import.meta.url));
const espnTeams = JSON.parse(readFileSync(pathJoin(__dir, '..', 'data', 'fbs-teams-espn.json'), 'utf8'));
const stadiumLore = JSON.parse(readFileSync(pathJoin(__dir, '..', 'data', 'fbs-stadium-lore.json'), 'utf8'));
const bowlLore = JSON.parse(readFileSync(pathJoin(__dir, '..', 'data', 'bowl-game-lore.json'), 'utf8'));

const SPECIAL_TURF = { 'BOIS': '#0033A0' };

const TEAMS = {};
for (const t of espnTeams) {
  const key = t.school.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');
  const altColor = t.altColor === '#000000' || t.altColor === '#2c2a29' ? '#ffffff' : t.altColor;
  const lore = stadiumLore[key] || {};
  TEAMS[key] = {
    school: t.school,
    abbreviation: t.abbreviation,
    color: t.color,
    altColor,
    endZoneText: t.school.toUpperCase(),
    endZoneLeft: lore.ez?.[0] || t.school.toUpperCase(),
    endZoneRight: lore.ez?.[1] || t.school.toUpperCase(),
    endZoneStyle: lore.ezStyle || 'solid',
    fieldColor: SPECIAL_TURF[t.abbreviation] || '#2E7D32',
    conference: t.conference,
    espnId: t.id,
    logo: t.logo,
    stadium: lore.stadium || null,
    stadiumAka: lore.aka || null,
    capacity: lore.capacity || null,
    bowlShape: lore.bowl || 'standard',
    fieldBorder: lore.border || null,
    midfieldDesign: lore.midfield || null,
    backdrop: lore.backdrop || null,
    lore: lore.lore || null,
  };
}

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function renderCheckerboard2D(add, x, y, x0, y0, ezW, ezH, color1, color2, uid) {
  const rows = 5, cols = Math.round(ezH / (ezW / rows));
  const cw = ezW / rows, ch = ezH / cols;
  add(`<defs><pattern id="ck-${uid}" width="${(cw * 2).toFixed(1)}" height="${(ch * 2).toFixed(1)}" patternUnits="userSpaceOnUse" patternTransform="translate(${x(x0).toFixed(1)},${y(y0).toFixed(1)})">`);
  add(`<rect width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" fill="${color1}"/>`);
  add(`<rect x="${cw.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" fill="${color2}"/>`);
  add(`<rect y="${ch.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" fill="${color2}"/>`);
  add(`<rect x="${cw.toFixed(1)}" y="${ch.toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" fill="${color1}"/>`);
  add(`</pattern></defs>`);
  return `url(#ck-${uid})`;
}

function renderMidfield2D(add, team, midX, midY) {
  const design = team.midfieldDesign;
  const c = team.color, ac = team.altColor;
  if (design === 'paw') {
    add(`<ellipse cx="${midX}" cy="${midY}" rx="28" ry="22" fill="${c}" fill-opacity="0.35"/>`);
    const toes = [[-12, -18], [-4, -22], [4, -22], [12, -18]];
    for (const [dx, dy] of toes) add(`<circle cx="${midX + dx}" cy="${midY + dy}" r="6" fill="${c}" fill-opacity="0.4"/>`);
  } else if (design === 'power-T') {
    add(`<rect x="${midX - 22}" y="${midY - 10}" width="44" height="8" rx="1" fill="${c}" fill-opacity="0.4"/>`);
    add(`<rect x="${midX - 6}" y="${midY - 10}" width="12" height="28" rx="1" fill="${c}" fill-opacity="0.4"/>`);
  } else if (design === 'longhorn') {
    add(`<path d="M${midX},${midY + 15} Q${midX - 8},${midY - 5} ${midX - 25},${midY - 20} Q${midX - 20},${midY - 10} ${midX},${midY - 5} Q${midX + 20},${midY - 10} ${midX + 25},${midY - 20} Q${midX + 8},${midY - 5} ${midX},${midY + 15}Z" fill="${c}" fill-opacity="0.35"/>`);
  } else if (design === 'spear') {
    add(`<line x1="${midX - 35}" y1="${midY}" x2="${midX + 35}" y2="${midY}" stroke="${c}" stroke-width="3" stroke-opacity="0.5"/>`);
    add(`<polygon points="${midX + 35},${midY} ${midX + 25},${midY - 8} ${midX + 25},${midY + 8}" fill="${c}" fill-opacity="0.5"/>`);
  } else if (design === 'tiger-eye') {
    add(`<ellipse cx="${midX}" cy="${midY}" rx="30" ry="16" fill="${c}" fill-opacity="0.3" stroke="${ac}" stroke-width="1.5"/>`);
    add(`<ellipse cx="${midX}" cy="${midY}" rx="10" ry="14" fill="#000" fill-opacity="0.5"/>`);
    add(`<circle cx="${midX}" cy="${midY}" r="5" fill="${ac}" fill-opacity="0.4"/>`);
  } else {
    add(`<circle cx="${midX}" cy="${midY}" r="30" fill="${c}" fill-opacity="0.3" stroke="${ac}" stroke-width="2"/>`);
    add(`<text x="${midX}" y="${midY}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="20" fill="${ac}">${esc(team.abbreviation)}</text>`);
  }
}

function renderField(teamKey) {
  const team = teamKey ? TEAMS[teamKey] : null;
  const fieldColor = team?.fieldColor || '#2E7D32';
  const endZoneColor = team?.color || '#1B5E20';
  const endZoneTextColor = team?.altColor || '#FFFFFF';
  const ezLeft = team?.endZoneLeft || team?.endZoneText || '';
  const ezRight = team?.endZoneRight || team?.endZoneText || '';
  const stadiumLabel = team?.stadium ? (team.stadiumAka ? `${team.stadium} — ${team.stadiumAka}` : team.stadium) : null;
  const title = team ? `${team.school}${stadiumLabel ? ` · ${stadiumLabel}` : ''}${team.capacity ? ` (${team.capacity.toLocaleString()})` : ''}` : 'NCAA Football Field';

  const x = (yardFromLeftEZ) => PADDING + yardFromLeftEZ * SCALE;
  const y = (yardFromBottom) => PADDING + (FIELD_WIDTH - yardFromBottom) * SCALE;

  let lines = [];
  const add = (s) => lines.push(s);
  const uid = teamKey || 'neutral';

  add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`);
  add(`<title>${esc(title)}</title>`);
  add(`<defs>`);
  add(`  <pattern id="grass-${uid}" width="4" height="4" patternUnits="userSpaceOnUse">`);
  add(`    <rect width="4" height="4" fill="${fieldColor}"/>`);
  add(`    <line x1="0" y1="2" x2="4" y2="2" stroke="${fieldColor}" stroke-opacity="0.15" stroke-width="0.5"/>`);
  add(`  </pattern>`);
  add(`</defs>`);

  add(`<rect width="${svgW}" height="${svgH}" fill="#1a1a1a"/>`);
  add(`<rect x="${x(END_ZONE)}" y="${y(FIELD_WIDTH)}" width="${FIELD_LENGTH * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="url(#grass-${uid})" stroke="#fff" stroke-width="2"/>`);

  // End zones — checkerboard or solid
  if (team?.endZoneStyle === 'checkerboard') {
    const ckFill = renderCheckerboard2D(add, x, y, 0, FIELD_WIDTH, END_ZONE * SCALE, FIELD_WIDTH * SCALE, endZoneColor, endZoneTextColor, uid + '-l');
    add(`<rect x="${x(0)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${ckFill}" stroke="#fff" stroke-width="2"/>`);
    const ckFillR = renderCheckerboard2D(add, x, y, END_ZONE + FIELD_LENGTH, FIELD_WIDTH, END_ZONE * SCALE, FIELD_WIDTH * SCALE, endZoneColor, endZoneTextColor, uid + '-r');
    add(`<rect x="${x(END_ZONE + FIELD_LENGTH)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${ckFillR}" stroke="#fff" stroke-width="2"/>`);
  } else {
    add(`<rect x="${x(0)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${endZoneColor}" stroke="#fff" stroke-width="2"/>`);
    add(`<rect x="${x(END_ZONE + FIELD_LENGTH)}" y="${y(FIELD_WIDTH)}" width="${END_ZONE * SCALE}" height="${FIELD_WIDTH * SCALE}" fill="${endZoneColor}" stroke="#fff" stroke-width="2"/>`);
  }

  // Hedges border (Georgia)
  if (team?.fieldBorder === 'hedges') {
    const hW = 4;
    const fx0 = x(END_ZONE), fy0 = y(FIELD_WIDTH), fw = FIELD_LENGTH * SCALE, fh = FIELD_WIDTH * SCALE;
    add(`<rect x="${fx0 - hW}" y="${fy0 - hW}" width="${fw + hW * 2}" height="${fh + hW * 2}" rx="2" fill="none" stroke="#2d5a1e" stroke-width="${hW * 2}" stroke-opacity="0.7"/>`);
    for (let i = 0; i < fw + fh * 2; i += 6) {
      const px = fx0 - hW + Math.min(i, fw), py = fy0 - hW + (i > fw ? Math.min(i - fw, fh) : 0);
      add(`<circle cx="${px + Math.random() * 3}" cy="${py + Math.random() * 3}" r="${1.5 + Math.random()}" fill="#3a7a28" fill-opacity="${0.3 + Math.random() * 0.3}"/>`);
    }
  }

  // End zone text — split left/right
  function renderEZText(text, cx, midFieldY, rotation) {
    if (!text) return;
    const availLen = FIELD_WIDTH * SCALE - 40;
    const availDepth = END_ZONE * SCALE - 12;
    const gaps = text.length - 1;
    const maxByLength = (availLen - gaps * 3) / (text.length * 0.7);
    const maxByDepth = availDepth * 0.78;
    const ezFontSize = Math.min(maxByLength, maxByDepth, 55);
    const ls = gaps > 0 ? Math.max(1, Math.min(6, (availLen - text.length * ezFontSize * 0.7) / gaps)).toFixed(0) : '0';
    const isCheckerboard = team?.endZoneStyle === 'checkerboard';
    const strokeColor = isCheckerboard ? '#000' : endZoneColor;
    const strokeW = isCheckerboard ? 2.5 : 0.3;
    const textStyle = `font-family="Impact,'Arial Black',sans-serif" font-weight="900" font-size="${ezFontSize.toFixed(1)}" fill="${endZoneTextColor}" letter-spacing="${ls}" stroke="${strokeColor}" stroke-width="${strokeW}" paint-order="stroke"`;
    add(`<text x="${cx}" y="${midFieldY}" text-anchor="middle" dominant-baseline="central" transform="rotate(${rotation},${cx},${midFieldY})" ${textStyle}>${esc(text)}</text>`);
  }
  const leftCx = x(END_ZONE / 2);
  const fieldCenterY = y(FIELD_WIDTH / 2);
  renderEZText(ezLeft, leftCx, fieldCenterY, -90);
  renderEZText(ezRight, x(END_ZONE + FIELD_LENGTH + END_ZONE / 2), fieldCenterY, 90);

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

  // Midfield marker — use lore-specific design or default
  const midX = x(END_ZONE + 50);
  const midY2d = y(FIELD_WIDTH / 2);
  if (team) {
    renderMidfield2D(add, team, midX, midY2d);
  }

  // Title with stadium info
  add(`<text x="${svgW / 2}" y="${PADDING - 5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#999">${esc(title)}</text>`);
  if (team?.lore) {
    add(`<text x="${svgW / 2}" y="${svgH - 5}" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" fill="#666" font-style="italic">${esc(team.lore)}</text>`);
  }

  add(`</svg>`);
  return lines.join('\n');
}

// --- 3D perspective field ---
// Renders the field from an elevated camera angle with goal posts, depth shading,
// and 3D player markers (ellipsoid shadows + raised dots).
function renderField3D(teamKey, options = {}) {
  const team = teamKey ? TEAMS[teamKey] : null;
  const fieldColor = team?.fieldColor || '#2E7D32';
  const endZoneColor = team?.color || '#1B5E20';
  const endZoneTextColor = team?.altColor || '#FFFFFF';
  const ezLeft = team?.endZoneLeft || team?.endZoneText || '';
  const ezRight = team?.endZoneRight || team?.endZoneText || '';
  const stadiumLabel = team?.stadium ? (team.stadiumAka ? `${team.stadium} — ${team.stadiumAka}` : team.stadium) : null;
  const title = team ? `${team.school}${stadiumLabel ? ` · ${stadiumLabel}` : ''}` : 'NCAA Football Field';

  const W = 1200;
  const H = 700;
  const NEAR_W = 1000;   // width of the near (bottom) edge
  const FAR_W = 520;     // width of the far (top) edge — creates perspective
  const NEAR_Y = 620;    // y of the near edge
  const FAR_Y = 120;     // y of the far edge
  const CX = W / 2;      // center x

  // Project field coords (fx: 0-120 along length, fy: 0-53.33 across width) → screen
  function proj(fx, fy) {
    const t = fx / TOTAL_LENGTH; // 0 at left end zone, 1 at right
    const screenY = NEAR_Y + (FAR_Y - NEAR_Y) * t;
    const lineW = NEAR_W + (FAR_W - NEAR_W) * t;
    const frac = fy / FIELD_WIDTH; // 0=left sideline, 1=right sideline
    const screenX = CX - lineW / 2 + lineW * frac;
    return { x: screenX, y: screenY };
  }

  let lines = [];
  const add = s => lines.push(s);

  add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  add(`<title>${esc(title)}</title>`);
  add(`<defs>`);
  // Depth gradient — field gets slightly darker toward far end
  add(`  <linearGradient id="g3d-depth" x1="0" y1="1" x2="0" y2="0">`);
  add(`    <stop offset="0%" stop-color="${fieldColor}" stop-opacity="1"/>`);
  add(`    <stop offset="100%" stop-color="#000" stop-opacity="0.35"/>`);
  add(`  </linearGradient>`);
  // Shadow filter for player markers
  add(`  <filter id="f3d-shadow" x="-50%" y="-50%" width="200%" height="200%">`);
  add(`    <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="blur"/>`);
  add(`    <feOffset in="blur" dx="2" dy="4" result="off"/>`);
  add(`    <feMerge><feMergeNode in="off"/><feMergeNode in="SourceGraphic"/></feMerge>`);
  add(`  </filter>`);
  add(`</defs>`);

  // Sky/stadium background
  add(`<rect width="${W}" height="${H}" fill="#0a0e14"/>`);

  // Bowl shape variations
  const bowl = team?.bowlShape || 'standard';
  if (bowl === 'horseshoe') {
    // Open south end (near/bottom) — U shape
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 80}" ry="80" fill="#16191f"/>`);
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 40}" ry="50" fill="#1c2028"/>`);
    // Side stands extending toward viewer but open at near end
    const nearL = proj(0, 0), nearR = proj(0, FIELD_WIDTH);
    add(`<polygon points="${nearL.x - 50},${nearL.y + 60} ${nearL.x - 30},${nearL.y - 20} ${nearL.x - 20},${nearL.y + 60}" fill="#16191f"/>`);
    add(`<polygon points="${nearR.x + 50},${nearR.y + 60} ${nearR.x + 30},${nearR.y - 20} ${nearR.x + 20},${nearR.y + 60}" fill="#16191f"/>`);
  } else if (bowl === 'hill') {
    // Clemson's hill — slope behind the near end zone
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 80}" ry="80" fill="#16191f"/>`);
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 40}" ry="50" fill="#1c2028"/>`);
    // Hill at near end (grass-colored slope)
    const hillL = proj(0, -5), hillR = proj(0, FIELD_WIDTH + 5);
    add(`<polygon points="${hillL.x - 30},${NEAR_Y + 80} ${hillL.x},${NEAR_Y + 10} ${(hillL.x + hillR.x) / 2},${NEAR_Y - 15} ${hillR.x},${NEAR_Y + 10} ${hillR.x + 30},${NEAR_Y + 80}" fill="#1a3a12"/>`);
    // Howard's Rock marker
    add(`<rect x="${(hillL.x + hillR.x) / 2 - 8}" y="${NEAR_Y - 20}" width="16" height="12" rx="3" fill="#8B7355" stroke="#666" stroke-width="1"/>`);
    add(`<text x="${(hillL.x + hillR.x) / 2}" y="${NEAR_Y - 11}" text-anchor="middle" font-size="5" fill="#ddd">ROCK</text>`);
  } else {
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 80}" ry="80" fill="#16191f"/>`);
    add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 40}" ry="50" fill="#1c2028"/>`);
  }

  // Backdrop features
  if (team?.backdrop === 'touchdown-jesus') {
    // Notre Dame — building silhouette with figure beyond the far end zone
    const bx = CX, by = FAR_Y - 70;
    add(`<rect x="${bx - 25}" y="${by - 40}" width="50" height="50" fill="#1a1e24" stroke="#2a2e34" stroke-width="1"/>`);
    add(`<line x1="${bx}" y1="${by - 40}" x2="${bx}" y2="${by - 60}" stroke="#2a2e34" stroke-width="2"/>`);
    add(`<line x1="${bx - 15}" y1="${by - 30}" x2="${bx + 15}" y2="${by - 30}" stroke="#3a3e44" stroke-width="2"/>`);
    add(`<text x="${bx}" y="${by + 15}" text-anchor="middle" font-size="6" fill="#444">Touchdown Jesus</text>`);
  } else if (team?.backdrop === 'coliseum-torch') {
    // USC — peristyle columns and torch
    const bx = CX, by = FAR_Y - 60;
    for (let i = -3; i <= 3; i++) {
      add(`<rect x="${bx + i * 12 - 2}" y="${by - 30}" width="4" height="30" fill="#2a2e34"/>`);
    }
    add(`<rect x="${bx - 40}" y="${by - 32}" width="80" height="4" fill="#2a2e34"/>`);
    add(`<polygon points="${bx},${by - 50} ${bx - 5},${by - 36} ${bx + 5},${by - 36}" fill="#FF6600" fill-opacity="0.5"/>`);
  }

  // Helper: polygon from four field corners
  function fieldQuad(x0, y0, x1, y1, fill, opacity = 1) {
    const a = proj(x0, y0), b = proj(x1, y0), c = proj(x1, y1), d = proj(x0, y1);
    add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${fill}" opacity="${opacity}"/>`);
  }

  // Left end zone
  if (team?.endZoneStyle === 'checkerboard') {
    const rows = 5, cols = 10;
    const dw = END_ZONE / rows, dh = FIELD_WIDTH / cols;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const fill = (r + c) % 2 === 0 ? endZoneColor : endZoneTextColor;
      fieldQuad(r * dw, c * dh, (r + 1) * dw, (c + 1) * dh, fill);
    }
    // Right end zone checkerboard
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const fill = (r + c) % 2 === 0 ? endZoneColor : endZoneTextColor;
      fieldQuad(END_ZONE + FIELD_LENGTH + r * dw, c * dh, END_ZONE + FIELD_LENGTH + (r + 1) * dw, (c + 1) * dh, fill);
    }
  } else {
    fieldQuad(0, 0, END_ZONE, FIELD_WIDTH, endZoneColor);
    fieldQuad(END_ZONE + FIELD_LENGTH, 0, TOTAL_LENGTH, FIELD_WIDTH, endZoneColor);
  }
  // Playing field — render as stripes for mowing pattern
  for (let yd = 0; yd < FIELD_LENGTH; yd += 5) {
    const shade = (yd / 5) % 2 === 0 ? 0 : 0.06;
    const fx0 = END_ZONE + yd;
    const a = proj(fx0, 0), b = proj(fx0 + 5, 0), c = proj(fx0 + 5, FIELD_WIDTH), d = proj(fx0, FIELD_WIDTH);
    add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${fieldColor}"/>`);
    if (shade > 0) {
      add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="#000" opacity="${shade}"/>`);
    }
  }
  // Right end zone (only if not already drawn by checkerboard)
  if (team?.endZoneStyle !== 'checkerboard') {
    // already drawn above
  }

  // Depth fog overlay
  const fogA = proj(0, 0), fogB = proj(TOTAL_LENGTH, 0), fogC = proj(TOTAL_LENGTH, FIELD_WIDTH), fogD = proj(0, FIELD_WIDTH);
  add(`<polygon points="${fogA.x},${fogA.y} ${fogB.x},${fogB.y} ${fogC.x},${fogC.y} ${fogD.x},${fogD.y}" fill="url(#g3d-depth)"/>`);

  // Field outline
  const ol = [proj(0, 0), proj(TOTAL_LENGTH, 0), proj(TOTAL_LENGTH, FIELD_WIDTH), proj(0, FIELD_WIDTH)];
  add(`<polygon points="${ol.map(p => p.x + ',' + p.y).join(' ')}" fill="none" stroke="#fff" stroke-width="2" stroke-opacity="0.7"/>`);

  // Yard lines
  for (let yd = 0; yd <= FIELD_LENGTH; yd += 5) {
    const fx = END_ZONE + yd;
    const a = proj(fx, 0), b = proj(fx, FIELD_WIDTH);
    const major = yd % 10 === 0;
    add(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#fff" stroke-width="${major ? 1.5 : 0.7}" stroke-opacity="${major ? 0.8 : 0.4}"/>`);

    if (major && yd > 0 && yd < FIELD_LENGTH) {
      const num = yd <= 50 ? yd : 100 - yd;
      // Number near left sideline
      const np = proj(fx, 4);
      const scale = 1 - (fx / TOTAL_LENGTH) * 0.3;
      add(`<text x="${np.x}" y="${np.y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${(14 * scale).toFixed(1)}" fill="#fff" fill-opacity="0.7">${num}</text>`);
      // Number near right sideline
      const np2 = proj(fx, FIELD_WIDTH - 4);
      add(`<text x="${np2.x}" y="${np2.y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${(14 * scale).toFixed(1)}" fill="#fff" fill-opacity="0.7">${num}</text>`);
    }
  }

  // Goal line emphasis
  const gl1a = proj(END_ZONE, 0), gl1b = proj(END_ZONE, FIELD_WIDTH);
  add(`<line x1="${gl1a.x}" y1="${gl1a.y}" x2="${gl1b.x}" y2="${gl1b.y}" stroke="#fff" stroke-width="2.5"/>`);
  const gl2a = proj(END_ZONE + FIELD_LENGTH, 0), gl2b = proj(END_ZONE + FIELD_LENGTH, FIELD_WIDTH);
  add(`<line x1="${gl2a.x}" y1="${gl2a.y}" x2="${gl2b.x}" y2="${gl2b.y}" stroke="#fff" stroke-width="2.5"/>`);

  // Hash marks
  for (let yd = 1; yd < FIELD_LENGTH; yd++) {
    if (yd % 5 === 0) continue;
    const fx = END_ZONE + yd;
    const scale = 1 - (fx / TOTAL_LENGTH) * 0.3;
    const hLen = 1.2 * scale;
    for (const hy of [HASH_FROM_SIDELINE, FIELD_WIDTH - HASH_FROM_SIDELINE]) {
      const a = proj(fx, hy - hLen / FIELD_WIDTH * FIELD_WIDTH);
      const b = proj(fx, hy + hLen / FIELD_WIDTH * FIELD_WIDTH);
      // Approximate: shift y slightly
      const hp = proj(fx, hy);
      add(`<line x1="${hp.x - 1.5 * scale}" y1="${hp.y}" x2="${hp.x + 1.5 * scale}" y2="${hp.y}" stroke="#fff" stroke-width="0.8" stroke-opacity="0.5"/>`);
    }
  }

  // End zone text — split left/right
  const isCheckerboard3D = team?.endZoneStyle === 'checkerboard';
  const ezStroke3D = isCheckerboard3D ? 'stroke="#000" stroke-width="2" paint-order="stroke"' : '';
  if (ezLeft) {
    const lMid = proj(END_ZONE / 2, FIELD_WIDTH / 2);
    const lScale = 1 - (END_ZONE / 2 / TOTAL_LENGTH) * 0.3;
    const lFontSize = Math.min(28 * lScale, 28);
    add(`<text x="${lMid.x}" y="${lMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${lFontSize.toFixed(1)}" fill="${endZoneTextColor}" fill-opacity="0.9" letter-spacing="3" ${ezStroke3D}>${esc(ezLeft)}</text>`);
  }
  if (ezRight) {
    const rMid = proj(END_ZONE + FIELD_LENGTH + END_ZONE / 2, FIELD_WIDTH / 2);
    const rScale = 1 - ((END_ZONE + FIELD_LENGTH + END_ZONE / 2) / TOTAL_LENGTH) * 0.3;
    const rFontSize = Math.min(18 * rScale, 18);
    add(`<text x="${rMid.x}" y="${rMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${rFontSize.toFixed(1)}" fill="${endZoneTextColor}" fill-opacity="0.7" letter-spacing="2" ${ezStroke3D}>${esc(ezRight)}</text>`);
  }

  // Hedges border (Georgia)
  if (team?.fieldBorder === 'hedges') {
    const corners = [[END_ZONE, 0], [END_ZONE + FIELD_LENGTH, 0], [END_ZONE + FIELD_LENGTH, FIELD_WIDTH], [END_ZONE, FIELD_WIDTH]];
    const pts = corners.map(([fx, fy]) => proj(fx, fy));
    add(`<polygon points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#2d5a1e" stroke-width="6" stroke-opacity="0.6"/>`);
    add(`<polygon points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#3a8a28" stroke-width="3" stroke-opacity="0.4" stroke-dasharray="3,2"/>`);
  }

  // Midfield marker — lore-specific design
  const midP = proj(END_ZONE + 50, FIELD_WIDTH / 2);
  const midScale = 1 - ((END_ZONE + 50) / TOTAL_LENGTH) * 0.3;
  if (team) {
    const design = team.midfieldDesign;
    const mx = midP.x, my = midP.y, s = midScale;
    if (design === 'paw') {
      add(`<ellipse cx="${mx}" cy="${my}" rx="${20 * s}" ry="${14 * s}" fill="${team.color}" fill-opacity="0.35"/>`);
      const toes = [[-10, -12], [-3.5, -15], [3.5, -15], [10, -12]];
      for (const [dx, dy] of toes) add(`<circle cx="${mx + dx * s}" cy="${my + dy * s}" r="${5 * s}" fill="${team.color}" fill-opacity="0.4"/>`);
    } else if (design === 'power-T') {
      add(`<rect x="${mx - 18 * s}" y="${my - 8 * s}" width="${36 * s}" height="${6 * s}" rx="1" fill="${team.color}" fill-opacity="0.4"/>`);
      add(`<rect x="${mx - 5 * s}" y="${my - 8 * s}" width="${10 * s}" height="${22 * s}" rx="1" fill="${team.color}" fill-opacity="0.4"/>`);
    } else if (design === 'longhorn') {
      const lx = mx, ly = my;
      add(`<path d="M${lx},${ly + 10 * s} Q${lx - 6 * s},${ly - 4 * s} ${lx - 20 * s},${ly - 15 * s} Q${lx - 15 * s},${ly - 7 * s} ${lx},${ly - 3 * s} Q${lx + 15 * s},${ly - 7 * s} ${lx + 20 * s},${ly - 15 * s} Q${lx + 6 * s},${ly - 4 * s} ${lx},${ly + 10 * s}Z" fill="${team.color}" fill-opacity="0.35"/>`);
    } else if (design === 'spear') {
      add(`<line x1="${mx - 25 * s}" y1="${my}" x2="${mx + 25 * s}" y2="${my}" stroke="${team.color}" stroke-width="${2 * s}" stroke-opacity="0.5"/>`);
      add(`<polygon points="${mx + 25 * s},${my} ${mx + 18 * s},${my - 6 * s} ${mx + 18 * s},${my + 6 * s}" fill="${team.color}" fill-opacity="0.5"/>`);
    } else if (design === 'tiger-eye') {
      add(`<ellipse cx="${mx}" cy="${my}" rx="${22 * s}" ry="${12 * s}" fill="${team.color}" fill-opacity="0.3" stroke="${team.altColor}" stroke-width="1"/>`);
      add(`<ellipse cx="${mx}" cy="${my}" rx="${8 * s}" ry="${10 * s}" fill="#000" fill-opacity="0.4"/>`);
      add(`<circle cx="${mx}" cy="${my}" r="${4 * s}" fill="${team.altColor}" fill-opacity="0.4"/>`);
    } else {
      add(`<ellipse cx="${mx}" cy="${my}" rx="${22 * s}" ry="${15 * s}" fill="${team.color}" fill-opacity="0.3" stroke="${team.altColor}" stroke-width="1.5"/>`);
      add(`<text x="${mx}" y="${my}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black,sans-serif" font-weight="900" font-size="${(14 * s).toFixed(1)}" fill="${team.altColor}">${esc(team.abbreviation)}</text>`);
    }
  }

  // --- Goal posts ---
  function goalPost(fxBase, side) {
    const postW = 18.5 / 3; // 18'6" = 6.17 yards between uprights
    const crossbarH = 10 / 3; // 10 feet = 3.33 yards (height above ground)
    const uprightH = 20 / 3; // ~20 feet above crossbar

    const baseL = proj(fxBase, FIELD_WIDTH / 2 - postW / 2);
    const baseR = proj(fxBase, FIELD_WIDTH / 2 + postW / 2);
    const baseC = proj(fxBase, FIELD_WIDTH / 2);

    // The goal posts rise UP from the field — in screen coords, that's negative Y
    const riseScale = 1 - (fxBase / TOTAL_LENGTH) * 0.3;
    const crossY = baseC.y - crossbarH * SCALE * riseScale * 0.6;
    const topY = crossY - uprightH * SCALE * riseScale * 0.4;

    const postColor = '#FFD700';
    const postWidth = Math.max(1.5, 2.5 * riseScale);

    // Support post (center, from ground to crossbar)
    add(`<line x1="${baseC.x}" y1="${baseC.y}" x2="${baseC.x}" y2="${crossY}" stroke="${postColor}" stroke-width="${postWidth}" stroke-opacity="0.85"/>`);
    // Crossbar
    add(`<line x1="${baseL.x}" y1="${crossY}" x2="${baseR.x}" y2="${crossY}" stroke="${postColor}" stroke-width="${postWidth}" stroke-opacity="0.85"/>`);
    // Left upright
    add(`<line x1="${baseL.x}" y1="${crossY}" x2="${baseL.x}" y2="${topY}" stroke="${postColor}" stroke-width="${postWidth * 0.7}" stroke-opacity="0.8"/>`);
    // Right upright
    add(`<line x1="${baseR.x}" y1="${crossY}" x2="${baseR.x}" y2="${topY}" stroke="${postColor}" stroke-width="${postWidth * 0.7}" stroke-opacity="0.8"/>`);
  }

  goalPost(0, 'left');       // behind left end zone
  goalPost(TOTAL_LENGTH, 'right'); // behind right end zone

  // Title + lore
  add(`<text x="${CX}" y="26" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" fill="#aaa">${esc(title)}</text>`);
  if (team?.capacity) {
    add(`<text x="${CX}" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="#666">${team.capacity.toLocaleString()} capacity</text>`);
  }
  if (team?.lore) {
    add(`<text x="${CX}" y="${H - 8}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9" fill="#555" font-style="italic">${esc(team.lore)}</text>`);
  }

  add(`</svg>`);
  return { svg: lines.join('\n'), proj };
}

function lookupBowlLore(bowlName) {
  if (!bowlName) return null;
  const slug = bowlName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '').replace(/^-+/, '');
  if (bowlLore[slug]) return bowlLore[slug];
  // longest-key-first substring match (more specific keys win)
  const byLen = Object.entries(bowlLore).sort((a, b) => b[0].length - a[0].length);
  for (const [key] of byLen) { if (slug.includes(key)) return bowlLore[key]; }
  return null;
}

function renderBowlMidfield3D(add, design, cx, cy, scale, color, altColor) {
  const s = scale;
  if (design === 'rose') {
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * Math.PI / 180;
      const px = cx + Math.cos(a) * 14 * s, py = cy + Math.sin(a) * 10 * s;
      add(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${10 * s}" ry="${7 * s}" fill="${color}" fill-opacity="0.5" transform="rotate(${i * 72},${px.toFixed(1)},${py.toFixed(1)})"/>`);
    }
    add(`<circle cx="${cx}" cy="${cy}" r="${5 * s}" fill="${altColor}" fill-opacity="0.4"/>`);
  } else if (design === 'fleur') {
    add(`<path d="M${cx},${cy - 16 * s} Q${cx - 6 * s},${cy - 8 * s} ${cx - 12 * s},${cy - 14 * s} Q${cx - 8 * s},${cy - 4 * s} ${cx - 14 * s},${cy + 2 * s} Q${cx - 6 * s},${cy} ${cx},${cy + 8 * s} Q${cx + 6 * s},${cy} ${cx + 14 * s},${cy + 2 * s} Q${cx + 8 * s},${cy - 4 * s} ${cx + 12 * s},${cy - 14 * s} Q${cx + 6 * s},${cy - 8 * s} ${cx},${cy - 16 * s}Z" fill="${color}" fill-opacity="0.45"/>`);
  } else if (design === 'orange') {
    add(`<circle cx="${cx}" cy="${cy}" r="${14 * s}" fill="${color}" fill-opacity="0.45"/>`);
    add(`<ellipse cx="${cx}" cy="${cy}" rx="${14 * s}" ry="${10 * s}" fill="${color}" fill-opacity="0.15"/>`);
    add(`<line x1="${cx}" y1="${cy - 14 * s}" x2="${cx + 3 * s}" y2="${cy - 18 * s}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.6"/>`);
  } else if (design === 'star' || design === 'lone-star') {
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const aOuter = (i * 72 - 90) * Math.PI / 180;
      const aInner = ((i * 72) + 36 - 90) * Math.PI / 180;
      pts.push(`${(cx + Math.cos(aOuter) * 18 * s).toFixed(1)},${(cy + Math.sin(aOuter) * 13 * s).toFixed(1)}`);
      pts.push(`${(cx + Math.cos(aInner) * 8 * s).toFixed(1)},${(cy + Math.sin(aInner) * 6 * s).toFixed(1)}`);
    }
    add(`<polygon points="${pts.join(' ')}" fill="${color}" fill-opacity="0.45" stroke="${altColor}" stroke-width="${1 * s}" stroke-opacity="0.3"/>`);
  } else if (design === 'peach') {
    add(`<ellipse cx="${cx}" cy="${cy + 2 * s}" rx="${12 * s}" ry="${14 * s}" fill="${color}" fill-opacity="0.45"/>`);
    add(`<line x1="${cx}" y1="${cy - 12 * s}" x2="${cx + 4 * s}" y2="${cy - 17 * s}" stroke="#2E7D32" stroke-width="${2 * s}" stroke-opacity="0.5"/>`);
    add(`<ellipse cx="${cx + 4 * s}" cy="${cy - 17 * s}" rx="${4 * s}" ry="${2.5 * s}" fill="#2E7D32" fill-opacity="0.4"/>`);
  } else if (design === 'fiesta') {
    for (let i = 0; i < 8; i++) {
      const a = (i * 45) * Math.PI / 180;
      const px = cx + Math.cos(a) * 15 * s, py = cy + Math.sin(a) * 10 * s;
      const c = i % 2 === 0 ? color : altColor;
      add(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${4 * s}" fill="${c}" fill-opacity="0.5"/>`);
    }
    add(`<circle cx="${cx}" cy="${cy}" r="${6 * s}" fill="${color}" fill-opacity="0.3"/>`);
  } else if (design === 'sun') {
    add(`<circle cx="${cx}" cy="${cy}" r="${10 * s}" fill="${color}" fill-opacity="0.4"/>`);
    for (let i = 0; i < 12; i++) {
      const a = (i * 30) * Math.PI / 180;
      const x1 = cx + Math.cos(a) * 12 * s, y1 = cy + Math.sin(a) * 8 * s;
      const x2 = cx + Math.cos(a) * 20 * s, y2 = cy + Math.sin(a) * 14 * s;
      add(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${1.5 * s}" stroke-opacity="0.35"/>`);
    }
  } else if (design === 'zia') {
    add(`<circle cx="${cx}" cy="${cy}" r="${8 * s}" fill="${color}" fill-opacity="0.4"/>`);
    for (let i = 0; i < 4; i++) {
      const a = (i * 90) * Math.PI / 180;
      for (let j = 1; j <= 3; j++) {
        const r = 8 * s + j * 4 * s;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r * 0.7;
        add(`<line x1="${(cx + Math.cos(a) * (r - 4 * s)).toFixed(1)}" y1="${(cy + Math.sin(a) * (r - 4 * s) * 0.7).toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${color}" stroke-width="${2.5 * s}" stroke-opacity="0.4"/>`);
      }
    }
  } else if (design === 'bell') {
    add(`<path d="M${cx - 10 * s},${cy + 5 * s} Q${cx - 10 * s},${cy - 12 * s} ${cx},${cy - 14 * s} Q${cx + 10 * s},${cy - 12 * s} ${cx + 10 * s},${cy + 5 * s} L${cx + 13 * s},${cy + 8 * s} L${cx - 13 * s},${cy + 8 * s}Z" fill="${color}" fill-opacity="0.4" stroke="${altColor}" stroke-width="${1 * s}" stroke-opacity="0.3"/>`);
    add(`<circle cx="${cx}" cy="${cy + 5 * s}" r="${2 * s}" fill="${altColor}" fill-opacity="0.5"/>`);
  } else if (design === 'alamo') {
    add(`<rect x="${cx - 14 * s}" y="${cy - 6 * s}" width="${28 * s}" height="${16 * s}" rx="${1 * s}" fill="${color}" fill-opacity="0.35"/>`);
    add(`<path d="M${cx - 6 * s},${cy - 6 * s} L${cx - 6 * s},${cy - 12 * s} Q${cx},${cy - 15 * s} ${cx + 6 * s},${cy - 12 * s} L${cx + 6 * s},${cy - 6 * s}" fill="${color}" fill-opacity="0.4"/>`);
    add(`<rect x="${cx - 2 * s}" y="${cy + 2 * s}" width="${4 * s}" height="${8 * s}" fill="${altColor}" fill-opacity="0.3"/>`);
  } else if (design === 'gator') {
    add(`<ellipse cx="${cx}" cy="${cy}" rx="${18 * s}" ry="${8 * s}" fill="${color}" fill-opacity="0.6" stroke="#003300" stroke-width="${1.5 * s}" stroke-opacity="0.5"/>`);
    add(`<ellipse cx="${cx + 8 * s}" cy="${cy - 4 * s}" rx="${6 * s}" ry="${4 * s}" fill="${color}" fill-opacity="0.65" stroke="#003300" stroke-width="${1 * s}" stroke-opacity="0.4"/>`);
    add(`<circle cx="${cx + 11 * s}" cy="${cy - 5 * s}" r="${1.5 * s}" fill="${altColor}" fill-opacity="0.8"/>`);
    add(`<line x1="${cx + 14 * s}" y1="${cy - 2 * s}" x2="${cx + 20 * s}" y2="${cy}" stroke="${color}" stroke-width="${2.5 * s}" stroke-opacity="0.5"/>`);
  } else if (design === 'music-note') {
    add(`<ellipse cx="${cx - 4 * s}" cy="${cy + 6 * s}" rx="${5 * s}" ry="${3.5 * s}" fill="${altColor}" fill-opacity="0.45" transform="rotate(-20,${cx - 4 * s},${cy + 6 * s})"/>`);
    add(`<line x1="${cx + 1 * s}" y1="${cy + 5 * s}" x2="${cx + 1 * s}" y2="${cy - 14 * s}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.45"/>`);
    add(`<path d="M${cx + 1 * s},${cy - 14 * s} Q${cx + 10 * s},${cy - 10 * s} ${cx + 6 * s},${cy - 6 * s}" stroke="${altColor}" stroke-width="${2 * s}" fill="none" stroke-opacity="0.4"/>`);
  } else if (design === 'dice') {
    add(`<rect x="${cx - 10 * s}" y="${cy - 7 * s}" width="${20 * s}" height="${14 * s}" rx="${2 * s}" fill="${altColor}" fill-opacity="0.15" stroke="${color}" stroke-width="${1.5 * s}" stroke-opacity="0.4"/>`);
    for (const [dx, dy] of [[-5, -3], [0, 0], [5, 3], [-5, 3], [5, -3]]) {
      add(`<circle cx="${(cx + dx * s).toFixed(1)}" cy="${(cy + dy * s).toFixed(1)}" r="${1.8 * s}" fill="${color}" fill-opacity="0.5"/>`);
    }
  } else if (design === 'pop-tart') {
    add(`<rect x="${cx - 12 * s}" y="${cy - 9 * s}" width="${24 * s}" height="${18 * s}" rx="${3 * s}" fill="${color}" fill-opacity="0.35"/>`);
    add(`<rect x="${cx - 8 * s}" y="${cy - 5 * s}" width="${16 * s}" height="${10 * s}" rx="${1 * s}" fill="${altColor}" fill-opacity="0.3"/>`);
    for (const [dx, dy] of [[-3, -1], [3, 1], [0, -3], [-4, 2], [5, -2]]) {
      add(`<circle cx="${(cx + dx * s).toFixed(1)}" cy="${(cy + dy * s).toFixed(1)}" r="${1.2 * s}" fill="${color}" fill-opacity="0.6"/>`);
    }
  } else if (design === 'pinstripes') {
    for (let i = -3; i <= 3; i++) {
      const x = cx + i * 4 * s;
      add(`<line x1="${x}" y1="${cy - 12 * s}" x2="${x}" y2="${cy + 12 * s}" stroke="${color}" stroke-width="${1 * s}" stroke-opacity="0.3"/>`);
    }
    add(`<text x="${cx}" y="${cy + 2 * s}" text-anchor="middle" font-family="serif" font-weight="bold" font-size="${(16 * s).toFixed(1)}" fill="${color}" fill-opacity="0.5">NY</text>`);
  } else if (design === 'diamond') {
    add(`<polygon points="${cx},${cy - 14 * s} ${cx + 14 * s},${cy} ${cx},${cy + 14 * s} ${cx - 14 * s},${cy}" fill="none" stroke="${color}" stroke-width="${2 * s}" stroke-opacity="0.4"/>`);
    add(`<rect x="${cx - 2 * s}" y="${cy + 5 * s}" width="${4 * s}" height="${4 * s}" fill="${color}" fill-opacity="0.3"/>`);
  } else if (design === 'hibiscus') {
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * Math.PI / 180;
      const px = cx + Math.cos(a) * 10 * s, py = cy + Math.sin(a) * 7 * s;
      add(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${8 * s}" ry="${5 * s}" fill="${color}" fill-opacity="0.4" transform="rotate(${i * 72},${px.toFixed(1)},${py.toFixed(1)})"/>`);
    }
    add(`<circle cx="${cx}" cy="${cy}" r="${4 * s}" fill="${altColor}" fill-opacity="0.5"/>`);
  } else if (design === 'cactus') {
    add(`<rect x="${cx - 3 * s}" y="${cy - 14 * s}" width="${6 * s}" height="${28 * s}" rx="${3 * s}" fill="${color}" fill-opacity="0.4"/>`);
    add(`<rect x="${cx - 12 * s}" y="${cy - 6 * s}" width="${9 * s}" height="${5 * s}" rx="${2.5 * s}" fill="${color}" fill-opacity="0.35"/>`);
    add(`<rect x="${cx - 12 * s}" y="${cy - 10 * s}" width="${5 * s}" height="${9 * s}" rx="${2.5 * s}" fill="${color}" fill-opacity="0.35"/>`);
    add(`<rect x="${cx + 3 * s}" y="${cy - 2 * s}" width="${9 * s}" height="${5 * s}" rx="${2.5 * s}" fill="${color}" fill-opacity="0.35"/>`);
    add(`<rect x="${cx + 7 * s}" y="${cy - 8 * s}" width="${5 * s}" height="${11 * s}" rx="${2.5 * s}" fill="${color}" fill-opacity="0.35"/>`);
  } else if (design === 'pirate') {
    add(`<circle cx="${cx}" cy="${cy - 4 * s}" r="${10 * s}" fill="#fff" fill-opacity="0.15"/>`);
    add(`<circle cx="${cx - 4 * s}" cy="${cy - 6 * s}" r="${2 * s}" fill="${altColor}" fill-opacity="0.5"/>`);
    add(`<circle cx="${cx + 4 * s}" cy="${cy - 6 * s}" r="${2 * s}" fill="${altColor}" fill-opacity="0.5"/>`);
    add(`<line x1="${cx - 14 * s}" y1="${cy + 4 * s}" x2="${cx + 14 * s}" y2="${cy + 4 * s}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.4"/>`);
    add(`<line x1="${cx - 10 * s}" y1="${cy - 2 * s}" x2="${cx + 10 * s}" y2="${cy + 10 * s}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.3"/>`);
    add(`<line x1="${cx + 10 * s}" y1="${cy - 2 * s}" x2="${cx - 10 * s}" y2="${cy + 10 * s}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.3"/>`);
  } else if (design === 'military-star') {
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const aOuter = (i * 72 - 90) * Math.PI / 180;
      const aInner = ((i * 72) + 36 - 90) * Math.PI / 180;
      pts.push(`${(cx + Math.cos(aOuter) * 16 * s).toFixed(1)},${(cy + Math.sin(aOuter) * 11 * s).toFixed(1)}`);
      pts.push(`${(cx + Math.cos(aInner) * 7 * s).toFixed(1)},${(cy + Math.sin(aInner) * 5 * s).toFixed(1)}`);
    }
    add(`<polygon points="${pts.join(' ')}" fill="${color}" fill-opacity="0.4"/>`);
    add(`<circle cx="${cx}" cy="${cy}" r="${18 * s}" fill="none" stroke="${color}" stroke-width="${1.5 * s}" stroke-opacity="0.3"/>`);
  } else if (design === 'shield') {
    add(`<path d="M${cx},${cy - 14 * s} L${cx + 12 * s},${cy - 8 * s} L${cx + 12 * s},${cy + 4 * s} Q${cx + 10 * s},${cy + 12 * s} ${cx},${cy + 14 * s} Q${cx - 10 * s},${cy + 12 * s} ${cx - 12 * s},${cy + 4 * s} L${cx - 12 * s},${cy - 8 * s}Z" fill="${color}" fill-opacity="0.35" stroke="${altColor}" stroke-width="${1.5 * s}" stroke-opacity="0.3"/>`);
  } else if (design === 'heart') {
    add(`<path d="M${cx},${cy + 10 * s} Q${cx - 16 * s},${cy - 4 * s} ${cx - 8 * s},${cy - 12 * s} Q${cx},${cy - 8 * s} ${cx},${cy - 4 * s} Q${cx},${cy - 8 * s} ${cx + 8 * s},${cy - 12 * s} Q${cx + 16 * s},${cy - 4 * s} ${cx},${cy + 10 * s}Z" fill="${color}" fill-opacity="0.4"/>`);
  } else if (design === 'mayo-jar') {
    add(`<rect x="${cx - 8 * s}" y="${cy - 10 * s}" width="${16 * s}" height="${20 * s}" rx="${3 * s}" fill="${altColor}" fill-opacity="0.15" stroke="${color}" stroke-width="${1.5 * s}" stroke-opacity="0.4"/>`);
    add(`<rect x="${cx - 5 * s}" y="${cy - 13 * s}" width="${10 * s}" height="${5 * s}" rx="${1 * s}" fill="${color}" fill-opacity="0.3"/>`);
    add(`<text x="${cx}" y="${cy + 3 * s}" text-anchor="middle" font-family="serif" font-weight="bold" font-size="${(8 * s).toFixed(1)}" fill="${color}" fill-opacity="0.5">MAYO</text>`);
  } else if (design === 'potato') {
    add(`<ellipse cx="${cx}" cy="${cy}" rx="${16 * s}" ry="${10 * s}" fill="${color}" fill-opacity="0.4"/>`);
    for (const [dx, dy] of [[-6, -3], [4, 2], [-2, 4], [8, -1], [-8, 1]]) {
      add(`<circle cx="${(cx + dx * s).toFixed(1)}" cy="${(cy + dy * s).toFixed(1)}" r="${1 * s}" fill="${altColor}" fill-opacity="0.3"/>`);
    }
  } else if (design === 'palm-tree') {
    add(`<rect x="${cx - 2 * s}" y="${cy - 2 * s}" width="${4 * s}" height="${16 * s}" rx="${2 * s}" fill="${color}" fill-opacity="0.3"/>`);
    for (const [angle, len] of [[-60, 14], [-30, 16], [0, 12], [30, 16], [60, 14]]) {
      const a = (angle - 90) * Math.PI / 180;
      add(`<line x1="${cx}" y1="${cy - 2 * s}" x2="${(cx + Math.cos(a) * len * s).toFixed(1)}" y2="${(cy - 2 * s + Math.sin(a) * len * s * 0.7).toFixed(1)}" stroke="${altColor}" stroke-width="${2 * s}" stroke-opacity="0.4" stroke-linecap="round"/>`);
    }
  } else if (design === 'citrus') {
    add(`<circle cx="${cx}" cy="${cy}" r="${13 * s}" fill="${color}" fill-opacity="0.4"/>`);
    for (let i = 0; i < 8; i++) {
      const a = (i * 45) * Math.PI / 180;
      add(`<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * 11 * s).toFixed(1)}" y2="${(cy + Math.sin(a) * 8 * s).toFixed(1)}" stroke="${altColor}" stroke-width="${1.5 * s}" stroke-opacity="0.3"/>`);
    }
  } else if (design === 'poinsettia') {
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 - 90) * Math.PI / 180;
      const px = cx + Math.cos(a) * 12 * s, py = cy + Math.sin(a) * 8 * s;
      add(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${7 * s}" ry="${4 * s}" fill="${color}" fill-opacity="0.4" transform="rotate(${i * 60},${px.toFixed(1)},${py.toFixed(1)})"/>`);
    }
    add(`<circle cx="${cx}" cy="${cy}" r="${4 * s}" fill="${altColor}" fill-opacity="0.4"/>`);
  } else {
    add(`<ellipse cx="${cx}" cy="${cy}" rx="${22 * s}" ry="${15 * s}" fill="#fff" fill-opacity="0.08" stroke="#fff" stroke-width="1" stroke-opacity="0.3"/>`);
  }
}

function renderBowlField3D(awayKey, homeKey, bowlName, venue) {
  const away = awayKey ? TEAMS[awayKey] : null;
  const home = homeKey ? TEAMS[homeKey] : null;
  const fieldColor = '#2E7D32';
  const bowl = lookupBowlLore(bowlName);
  const title = bowlName || 'Bowl Game';

  const W = 1200, H = 700;
  const NEAR_W = 1000, FAR_W = 520, NEAR_Y = 620, FAR_Y = 120, CX = W / 2;

  function proj(fx, fy) {
    const t = fx / TOTAL_LENGTH;
    const screenY = NEAR_Y + (FAR_Y - NEAR_Y) * t;
    const lineW = NEAR_W + (FAR_W - NEAR_W) * t;
    return { x: CX - lineW / 2 + lineW * (fy / FIELD_WIDTH), y: screenY };
  }

  let lines = [];
  const add = s => lines.push(s);

  add(`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`);
  add(`<defs><linearGradient id="g3d-depth" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></linearGradient></defs>`);

  // Stadium bowl — neutral dark
  const bowlPts = [proj(-8, -6), proj(TOTAL_LENGTH + 8, -6), proj(TOTAL_LENGTH + 8, FIELD_WIDTH + 6), proj(-8, FIELD_WIDTH + 6)];
  add(`<polygon points="${bowlPts.map(p => `${p.x},${p.y}`).join(' ')}" fill="#1a1a1a" stroke="#333" stroke-width="1"/>`);
  // Stands gradient
  add(`<ellipse cx="${CX}" cy="${FAR_Y - 50}" rx="${FAR_W * 0.7}" ry="30" fill="#222" fill-opacity="0.5"/>`);
  // Goal post behind far end zone
  const gpFar = proj(TOTAL_LENGTH, FIELD_WIDTH / 2);
  const gpScale = 1 - 1 * 0.3;
  add(`<line x1="${gpFar.x}" y1="${gpFar.y}" x2="${gpFar.x}" y2="${gpFar.y - 40 * gpScale}" stroke="#FFD700" stroke-width="${2 * gpScale}" stroke-opacity="0.85"/>`);
  const gpL = proj(TOTAL_LENGTH, FIELD_WIDTH / 2 - 3), gpR = proj(TOTAL_LENGTH, FIELD_WIDTH / 2 + 3);
  add(`<line x1="${gpL.x}" y1="${gpFar.y - 20 * gpScale}" x2="${gpR.x}" y2="${gpFar.y - 20 * gpScale}" stroke="#FFD700" stroke-width="${2 * gpScale}" stroke-opacity="0.85"/>`);
  add(`<line x1="${gpL.x}" y1="${gpFar.y - 20 * gpScale}" x2="${gpL.x}" y2="${gpFar.y - 40 * gpScale}" stroke="#FFD700" stroke-width="${1.4 * gpScale}" stroke-opacity="0.8"/>`);
  add(`<line x1="${gpR.x}" y1="${gpFar.y - 20 * gpScale}" x2="${gpR.x}" y2="${gpFar.y - 40 * gpScale}" stroke="#FFD700" stroke-width="${1.4 * gpScale}" stroke-opacity="0.8"/>`);

  function fieldQuad(x0, y0, x1, y1, fill, opacity = 1) {
    const a = proj(x0, y0), b = proj(x1, y0), c = proj(x1, y1), d = proj(x0, y1);
    add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${fill}" opacity="${opacity}"/>`);
  }

  // Near end zone (bottom) = AWAY team
  const awayEzColor = away?.color || '#1B5E20';
  const awayEzText = away?.altColor || '#fff';
  const awayEzLeft = away?.endZoneLeft || away?.endZoneText || away?.abbreviation || '';
  if (away?.endZoneStyle === 'checkerboard') {
    const rows = 5, cols = 10, dw = END_ZONE / rows, dh = FIELD_WIDTH / cols;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      fieldQuad(r * dw, c * dh, (r + 1) * dw, (c + 1) * dh, (r + c) % 2 === 0 ? awayEzColor : awayEzText);
    }
  } else {
    fieldQuad(0, 0, END_ZONE, FIELD_WIDTH, awayEzColor);
  }

  // Far end zone (top) = HOME team
  const homeEzColor = home?.color || '#1B5E20';
  const homeEzText = home?.altColor || '#fff';
  const homeEzRight = home?.endZoneRight || home?.endZoneText || home?.abbreviation || '';
  if (home?.endZoneStyle === 'checkerboard') {
    const rows = 5, cols = 10, dw = END_ZONE / rows, dh = FIELD_WIDTH / cols;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      fieldQuad(END_ZONE + FIELD_LENGTH + r * dw, c * dh, END_ZONE + FIELD_LENGTH + (r + 1) * dw, (c + 1) * dh, (r + c) % 2 === 0 ? homeEzColor : homeEzText);
    }
  } else {
    fieldQuad(END_ZONE + FIELD_LENGTH, 0, TOTAL_LENGTH, FIELD_WIDTH, homeEzColor);
  }

  // Playing field — standard mowing stripes, no team color
  for (let yd = 0; yd < FIELD_LENGTH; yd += 5) {
    const shade = (yd / 5) % 2 === 0 ? 0 : 0.06;
    const fx0 = END_ZONE + yd;
    const a = proj(fx0, 0), b = proj(fx0 + 5, 0), c = proj(fx0 + 5, FIELD_WIDTH), d = proj(fx0, FIELD_WIDTH);
    add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${fieldColor}"/>`);
    if (shade > 0) add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="#000" opacity="${shade}"/>`);
  }

  // Depth fog
  const fogA = proj(0, 0), fogB = proj(TOTAL_LENGTH, 0), fogC = proj(TOTAL_LENGTH, FIELD_WIDTH), fogD = proj(0, FIELD_WIDTH);
  add(`<polygon points="${fogA.x},${fogA.y} ${fogB.x},${fogB.y} ${fogC.x},${fogC.y} ${fogD.x},${fogD.y}" fill="url(#g3d-depth)"/>`);

  // Field outline
  const ol = [proj(0, 0), proj(TOTAL_LENGTH, 0), proj(TOTAL_LENGTH, FIELD_WIDTH), proj(0, FIELD_WIDTH)];
  add(`<polygon points="${ol.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#fff" stroke-width="2" stroke-opacity="0.7"/>`);

  // Yard lines
  for (let yd = 0; yd <= FIELD_LENGTH; yd += 5) {
    const fx = END_ZONE + yd;
    const a = proj(fx, 0), b = proj(fx, FIELD_WIDTH);
    const major = yd % 10 === 0;
    add(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#fff" stroke-width="${major ? 1.5 : 0.7}" stroke-opacity="${major ? 0.8 : 0.4}"/>`);
    if (major && yd > 0 && yd < FIELD_LENGTH) {
      const num = yd <= 50 ? yd : 100 - yd;
      const np = proj(fx, 4), scale = 1 - (fx / TOTAL_LENGTH) * 0.3;
      add(`<text x="${np.x}" y="${np.y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${(14 * scale).toFixed(1)}" fill="#fff" fill-opacity="0.7">${num}</text>`);
      const np2 = proj(fx, FIELD_WIDTH - 4);
      add(`<text x="${np2.x}" y="${np2.y}" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${(14 * scale).toFixed(1)}" fill="#fff" fill-opacity="0.7">${num}</text>`);
    }
  }

  // Hash marks
  for (let yd = 1; yd < FIELD_LENGTH; yd++) {
    if (yd % 5 === 0) continue;
    const fx = END_ZONE + yd, scale = 1 - (fx / TOTAL_LENGTH) * 0.3;
    for (const hy of [HASH_FROM_SIDELINE, FIELD_WIDTH - HASH_FROM_SIDELINE]) {
      const hp = proj(fx, hy);
      add(`<line x1="${hp.x - 1.5 * scale}" y1="${hp.y}" x2="${hp.x + 1.5 * scale}" y2="${hp.y}" stroke="#fff" stroke-width="0.8" stroke-opacity="0.5"/>`);
    }
  }

  // End zone text — AWAY near, HOME far
  const awayCheck = away?.endZoneStyle === 'checkerboard';
  const homeCheck = home?.endZoneStyle === 'checkerboard';
  if (awayEzLeft) {
    const lMid = proj(END_ZONE / 2, FIELD_WIDTH / 2), lScale = 1 - (END_ZONE / 2 / TOTAL_LENGTH) * 0.3;
    add(`<text x="${lMid.x}" y="${lMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${Math.min(28 * lScale, 28).toFixed(1)}" fill="${awayEzText}" fill-opacity="0.9" letter-spacing="3" ${awayCheck ? 'stroke="#000" stroke-width="2" paint-order="stroke"' : ''}>${esc(awayEzLeft)}</text>`);
  }
  if (homeEzRight) {
    const rMid = proj(END_ZONE + FIELD_LENGTH + END_ZONE / 2, FIELD_WIDTH / 2);
    const rScale = 1 - ((END_ZONE + FIELD_LENGTH + END_ZONE / 2) / TOTAL_LENGTH) * 0.3;
    add(`<text x="${rMid.x}" y="${rMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${Math.min(18 * rScale, 18).toFixed(1)}" fill="${homeEzText}" fill-opacity="0.7" letter-spacing="2" ${homeCheck ? 'stroke="#000" stroke-width="2" paint-order="stroke"' : ''}>${esc(homeEzRight)}</text>`);
  }

  // Midfield — bowl-specific logo
  const midP = proj(END_ZONE + 50, FIELD_WIDTH / 2);
  const midScale = 1 - ((END_ZONE + 50) / TOTAL_LENGTH) * 0.3;
  if (bowl && bowl.midfield) {
    renderBowlMidfield3D(add, bowl.midfield, midP.x, midP.y, midScale * 3.5, bowl.color, bowl.altColor);
  } else {
    add(`<ellipse cx="${midP.x}" cy="${midP.y}" rx="${22 * midScale}" ry="${15 * midScale}" fill="#fff" fill-opacity="0.08" stroke="#fff" stroke-width="1" stroke-opacity="0.3"/>`);
  }

  // Goal post behind near end zone
  const gpNear = proj(0, FIELD_WIDTH / 2);
  add(`<line x1="${gpNear.x}" y1="${gpNear.y}" x2="${gpNear.x}" y2="${gpNear.y - 50}" stroke="#FFD700" stroke-width="2.5" stroke-opacity="0.85"/>`);
  const gpNL = proj(0, FIELD_WIDTH / 2 - 3), gpNR = proj(0, FIELD_WIDTH / 2 + 3);
  add(`<line x1="${gpNL.x}" y1="${gpNear.y - 25}" x2="${gpNR.x}" y2="${gpNear.y - 25}" stroke="#FFD700" stroke-width="2.5" stroke-opacity="0.85"/>`);
  add(`<line x1="${gpNL.x}" y1="${gpNear.y - 25}" x2="${gpNL.x}" y2="${gpNear.y - 50}" stroke="#FFD700" stroke-width="1.7" stroke-opacity="0.8"/>`);
  add(`<line x1="${gpNR.x}" y1="${gpNear.y - 25}" x2="${gpNR.x}" y2="${gpNear.y - 50}" stroke="#FFD700" stroke-width="1.7" stroke-opacity="0.8"/>`);

  // Title
  add(`<text x="${CX}" y="26" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" fill="#aaa">${esc(title)}</text>`);
  if (venue) add(`<text x="${CX}" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="#666">${esc(venue)}</text>`);

  add(`</svg>`);
  return { svg: lines.join('\n'), proj };
}

// Add 3D player markers to a 3D field
function addPlayerMarkers3D(svgString, players, projFn, homeColor = '#BB0000', awayColor = '#00274C') {
  const insertBefore = '</svg>';
  let markers = [];

  // Sort by depth (furthest first) so near players overlap far ones
  const sorted = [...players].sort((a, b) => {
    const pa = projFn(END_ZONE + a.x, a.y);
    const pb = projFn(END_ZONE + b.x, b.y);
    return pa.y - pb.y; // smaller y = farther = render first
  });

  for (const p of sorted) {
    const sp = projFn(END_ZONE + p.x, p.y);
    const depth = 1 - ((END_ZONE + p.x) / TOTAL_LENGTH) * 0.3;
    const r = 7 * depth;
    const color = p.team === 'home' ? homeColor : awayColor;

    // Ground shadow (ellipse)
    markers.push(`<ellipse cx="${sp.x + 2}" cy="${sp.y + r * 0.4}" rx="${r * 1.1}" ry="${r * 0.4}" fill="#000" opacity="0.4"/>`);
    // Player dot (raised above shadow)
    markers.push(`<circle cx="${sp.x}" cy="${sp.y - r * 0.6}" r="${r}" fill="${color}" stroke="#fff" stroke-width="${1.2 * depth}" filter="url(#f3d-shadow)"/>`);
    if (p.number != null) {
      markers.push(`<text x="${sp.x}" y="${sp.y - r * 0.6}" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-weight="bold" font-size="${(7 * depth).toFixed(1)}" fill="#fff">${p.number}</text>`);
    }
    if (p.label) {
      markers.push(`<text x="${sp.x}" y="${sp.y - r * 1.8}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${(6 * depth).toFixed(1)}" fill="#ccc" fill-opacity="0.8">${esc(p.label)}</text>`);
    }
  }

  return svgString.replace(insertBefore, markers.join('\n') + '\n' + insertBefore);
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

// --- Play animation ---
function lerp(a, b, t) { return a + (b - a) * t; }

function interpolateWaypoints(waypoints, frame) {
  if (frame <= waypoints[0].f) return { x: waypoints[0].x, y: waypoints[0].y };
  const last = waypoints[waypoints.length - 1];
  if (frame >= last.f) return { x: last.x, y: last.y };
  for (let i = 0; i < waypoints.length - 1; i++) {
    if (frame >= waypoints[i].f && frame <= waypoints[i + 1].f) {
      const t = (frame - waypoints[i].f) / (waypoints[i + 1].f - waypoints[i].f);
      return { x: lerp(waypoints[i].x, waypoints[i + 1].x, t), y: lerp(waypoints[i].y, waypoints[i + 1].y, t) };
    }
  }
  return { x: waypoints[0].x, y: waypoints[0].y };
}

function demoPlay() {
  const LOS = 25;
  const TOTAL_FRAMES = 35;
  const defs = [
    // Offense — shotgun spread, 11 personnel
    { number: 50, team: 'home', label: 'C', waypoints: [
      { f: 0, x: LOS, y: 26.67 }, { f: 4, x: LOS, y: 26.67 }, { f: 10, x: LOS + 1, y: 26.67 }, { f: 35, x: LOS + 1.5, y: 26.67 }
    ]},
    { number: 72, team: 'home', label: 'LG', waypoints: [
      { f: 0, x: LOS, y: 23.5 }, { f: 4, x: LOS, y: 23.5 }, { f: 10, x: LOS + 1, y: 23 }, { f: 35, x: LOS + 1.5, y: 22.5 }
    ]},
    { number: 76, team: 'home', label: 'RG', waypoints: [
      { f: 0, x: LOS, y: 29.8 }, { f: 4, x: LOS, y: 29.8 }, { f: 10, x: LOS + 1, y: 30.2 }, { f: 35, x: LOS + 1.5, y: 30.5 }
    ]},
    { number: 74, team: 'home', label: 'LT', waypoints: [
      { f: 0, x: LOS, y: 20.3 }, { f: 4, x: LOS, y: 20.3 }, { f: 10, x: LOS + 0.5, y: 19.5 }, { f: 35, x: LOS + 1, y: 18.8 }
    ]},
    { number: 78, team: 'home', label: 'RT', waypoints: [
      { f: 0, x: LOS, y: 32.9 }, { f: 4, x: LOS, y: 32.9 }, { f: 10, x: LOS + 0.5, y: 33.5 }, { f: 35, x: LOS + 1, y: 34.2 }
    ]},
    // QB — drops back, sets, throws frame 18, drifts up
    { number: 7, team: 'home', label: 'QB', waypoints: [
      { f: 0, x: LOS - 5, y: 26.67 }, { f: 3, x: LOS - 5, y: 26.67 }, { f: 5, x: LOS - 6, y: 26.67 },
      { f: 9, x: LOS - 8, y: 27 }, { f: 14, x: LOS - 8, y: 27 }, { f: 18, x: LOS - 7, y: 27 },
      { f: 24, x: LOS - 5, y: 27 }, { f: 35, x: LOS - 3, y: 27 }
    ]},
    // RB — chip block, release to flat
    { number: 22, team: 'home', label: 'RB', waypoints: [
      { f: 0, x: LOS - 6, y: 30 }, { f: 4, x: LOS - 5, y: 29 }, { f: 9, x: LOS - 4, y: 28 },
      { f: 16, x: LOS - 2, y: 32 }, { f: 24, x: LOS, y: 36 }, { f: 35, x: LOS + 3, y: 39 }
    ]},
    // WR1 — SLANT route (target receiver)
    { number: 1, team: 'home', label: 'WR', waypoints: [
      { f: 0, x: LOS, y: 7 }, { f: 3, x: LOS, y: 7 }, { f: 6, x: LOS + 3, y: 10 },
      { f: 10, x: LOS + 6, y: 15 }, { f: 14, x: LOS + 9, y: 20 }, { f: 18, x: LOS + 11, y: 23 },
      { f: 22, x: LOS + 13, y: 25 }, { f: 27, x: LOS + 18, y: 26 }, { f: 32, x: LOS + 22, y: 27 },
      { f: 35, x: LOS + 22, y: 27 }
    ]},
    // WR4 — go route (decoy)
    { number: 4, team: 'home', label: 'WR', waypoints: [
      { f: 0, x: LOS, y: 46 }, { f: 3, x: LOS, y: 46 }, { f: 10, x: LOS + 7, y: 46 },
      { f: 20, x: LOS + 17, y: 46 }, { f: 35, x: LOS + 30, y: 45 }
    ]},
    // Slot — 5-yard out route
    { number: 11, team: 'home', label: 'SL', waypoints: [
      { f: 0, x: LOS + 1, y: 15 }, { f: 3, x: LOS + 1, y: 15 }, { f: 7, x: LOS + 4, y: 14 },
      { f: 12, x: LOS + 7, y: 12 }, { f: 17, x: LOS + 8, y: 7 }, { f: 35, x: LOS + 9, y: 5 }
    ]},
    // TE — blocks
    { number: 85, team: 'home', label: 'TE', waypoints: [
      { f: 0, x: LOS, y: 36 }, { f: 4, x: LOS, y: 36 }, { f: 10, x: LOS + 1, y: 36 }, { f: 35, x: LOS + 2, y: 36 }
    ]},
    // Defense — 4-3
    { number: 91, team: 'away', label: 'DE', waypoints: [
      { f: 0, x: LOS + 1, y: 22 }, { f: 4, x: LOS + 1, y: 22 }, { f: 10, x: LOS, y: 21 },
      { f: 18, x: LOS - 3, y: 20 }, { f: 28, x: LOS - 5, y: 23 }, { f: 35, x: LOS - 5, y: 24 }
    ]},
    { number: 97, team: 'away', label: 'DT', waypoints: [
      { f: 0, x: LOS + 1, y: 25 }, { f: 4, x: LOS + 1, y: 25 }, { f: 10, x: LOS, y: 25 },
      { f: 18, x: LOS - 3, y: 25.5 }, { f: 35, x: LOS - 5, y: 26 }
    ]},
    { number: 93, team: 'away', label: 'DT', waypoints: [
      { f: 0, x: LOS + 1, y: 28 }, { f: 4, x: LOS + 1, y: 28.5 }, { f: 10, x: LOS, y: 28.5 },
      { f: 18, x: LOS - 3, y: 28 }, { f: 35, x: LOS - 5, y: 27 }
    ]},
    { number: 95, team: 'away', label: 'DE', waypoints: [
      { f: 0, x: LOS + 1, y: 31 }, { f: 4, x: LOS + 1, y: 31 }, { f: 10, x: LOS, y: 32 },
      { f: 18, x: LOS - 3, y: 33 }, { f: 28, x: LOS - 5, y: 30 }, { f: 35, x: LOS - 5, y: 29 }
    ]},
    // OLB left — drops, then breaks on slant
    { number: 52, team: 'away', label: 'OLB', waypoints: [
      { f: 0, x: LOS + 4, y: 20 }, { f: 4, x: LOS + 4, y: 20 }, { f: 10, x: LOS + 6, y: 17 },
      { f: 18, x: LOS + 8, y: 16 }, { f: 24, x: LOS + 12, y: 20 }, { f: 30, x: LOS + 18, y: 24 },
      { f: 35, x: LOS + 21, y: 26 }
    ]},
    // MLB — reads QB, pursues, makes tackle
    { number: 54, team: 'away', label: 'MLB', waypoints: [
      { f: 0, x: LOS + 3, y: 26.67 }, { f: 4, x: LOS + 3, y: 26.67 }, { f: 10, x: LOS + 5, y: 26 },
      { f: 16, x: LOS + 8, y: 25 }, { f: 22, x: LOS + 12, y: 25 }, { f: 28, x: LOS + 18, y: 26.5 },
      { f: 35, x: LOS + 22, y: 27 }
    ]},
    // OLB right
    { number: 56, team: 'away', label: 'OLB', waypoints: [
      { f: 0, x: LOS + 4, y: 33 }, { f: 4, x: LOS + 4, y: 33 }, { f: 10, x: LOS + 6, y: 34 },
      { f: 18, x: LOS + 8, y: 35 }, { f: 28, x: LOS + 12, y: 32 }, { f: 35, x: LOS + 15, y: 30 }
    ]},
    // CB left — covering WR1 slant, trails
    { number: 24, team: 'away', label: 'CB', waypoints: [
      { f: 0, x: LOS + 7, y: 8 }, { f: 4, x: LOS + 7, y: 8 }, { f: 8, x: LOS + 8, y: 11 },
      { f: 14, x: LOS + 10, y: 17 }, { f: 20, x: LOS + 13, y: 22 }, { f: 26, x: LOS + 17, y: 24 },
      { f: 32, x: LOS + 21, y: 26 }, { f: 35, x: LOS + 22, y: 27 }
    ]},
    // CB right — covers WR4 deep
    { number: 21, team: 'away', label: 'CB', waypoints: [
      { f: 0, x: LOS + 7, y: 44 }, { f: 4, x: LOS + 7, y: 44 }, { f: 10, x: LOS + 10, y: 44.5 },
      { f: 20, x: LOS + 19, y: 45 }, { f: 35, x: LOS + 32, y: 44 }
    ]},
    // SS — reads slant, comes down
    { number: 3, team: 'away', label: 'SS', waypoints: [
      { f: 0, x: LOS + 12, y: 20 }, { f: 4, x: LOS + 12, y: 20 }, { f: 12, x: LOS + 11, y: 22 },
      { f: 20, x: LOS + 13, y: 24 }, { f: 28, x: LOS + 19, y: 26 }, { f: 35, x: LOS + 22, y: 27 }
    ]},
    // FS — deep read
    { number: 8, team: 'away', label: 'FS', waypoints: [
      { f: 0, x: LOS + 15, y: 26.67 }, { f: 4, x: LOS + 15, y: 26.67 }, { f: 12, x: LOS + 14, y: 28 },
      { f: 20, x: LOS + 14, y: 30 }, { f: 28, x: LOS + 18, y: 29 }, { f: 35, x: LOS + 21, y: 28 }
    ]},
  ];
  const frames = [];
  for (let f = 0; f <= TOTAL_FRAMES; f++) {
    frames.push(defs.map(p => {
      const pos = interpolateWaypoints(p.waypoints, f);
      return { x: pos.x, y: pos.y, number: p.number, team: p.team, label: p.label };
    }));
  }
  return { name: 'Slant to WR1', description: 'Shotgun spread, 11 personnel. QB reads mike, throws slant to split end. Catch at the 35, 7-yard gain.', frames, fps: 10, los: LOS };
}

function renderPlayAnimation(teamKey, play) {
  const field3D = renderField3D(teamKey);
  const homeColor = TEAMS[teamKey]?.color || '#BB0000';
  const awayColor = '#00274C';
  let baseSvg = field3D.svg.replace('</svg>', '');
  const losA = field3D.proj(END_ZONE + play.los, 0);
  const losB = field3D.proj(END_ZONE + play.los, FIELD_WIDTH);
  baseSvg += `\n<line x1="${losA.x.toFixed(1)}" y1="${losA.y.toFixed(1)}" x2="${losB.x.toFixed(1)}" y2="${losB.y.toFixed(1)}" stroke="#FFD700" stroke-width="3" stroke-opacity="0.5" stroke-dasharray="8,4"/>`;
  baseSvg += '\n<g id="trails"></g>\n<g id="ball-trail"></g>\n<g id="players"></g>\n</svg>';

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Play Animation — ${esc(play.name)}</title>
<style>
*{box-sizing:border-box}
body{background:#0a0e14;color:#eee;margin:0;font-family:system-ui,sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:16px}
h2{font-size:1.1rem;margin:0 0 2px}
.info{font-size:.8rem;color:#888;margin:0 0 12px}
#field svg{width:100%;height:auto;display:block;border-radius:8px}
.ctrl{display:flex;align-items:center;gap:10px;padding:12px 0;flex-wrap:wrap}
.ctrl button{background:#222;color:#ddd;border:1px solid #444;padding:6px 14px;border-radius:4px;cursor:pointer;font-size:13px;min-width:36px}
.ctrl button:hover{background:#333}
.ctrl button.on{background:#2563eb;border-color:#3b82f6;color:#fff}
.tl{flex:1;min-width:200px;height:8px;background:#222;border-radius:4px;cursor:pointer;position:relative;overflow:hidden}
.tl-fill{height:100%;background:#2563eb;border-radius:4px;transition:width .05s}
.fl{font-size:12px;color:#777;min-width:80px;text-align:right;font-variant-numeric:tabular-nums}
.leg{display:flex;gap:16px;font-size:12px;color:#888;margin-top:4px}
.leg span::before{content:'';display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:-1px}
.leg .h::before{background:${homeColor}}
.leg .a::before{background:${awayColor}}
.leg .b::before{background:#fff}
.event{font-size:12px;color:#FFD700;min-height:18px;margin-top:4px}
</style></head><body>
<div class="wrap">
<h2>${esc(play.name)}</h2>
<p class="info">${esc(play.description)}</p>
<div id="field">${baseSvg}</div>
<div class="ctrl">
<button id="bp">&#9664;&#9664;</button>
<button id="bpp" class="on">&#9654; Play</button>
<button id="bn">&#9654;&#9654;</button>
<div class="tl" id="tl"><div class="tl-fill" id="tf"></div></div>
<span class="fl" id="fl">0 / ${play.frames.length - 1}</span>
<button id="bs">1&times;</button>
<button id="bt" class="on">Trails</button>
</div>
<div class="leg"><span class="h">Offense</span><span class="a">Defense</span><span class="b">Ball</span></div>
<div class="event" id="ev"></div>
</div>
<script>
const D=${JSON.stringify({frames:play.frames,fps:play.fps,los:play.los})};
const P={NW:1000,FW:520,NY:620,FY:120,CX:600,TL:120,FWy:${FIELD_WIDTH.toFixed(4)}};
const HC='${homeColor}',AC='${awayColor}',EZ=10;
const EVENTS={0:'Pre-snap',4:'Snap',9:'QB sets',14:'Reading defense',18:'Ball released',22:'Catch! WR1 turns upfield',30:'Tackle by MLB #54'};
function proj(fx,fy){const t=fx/P.TL,sy=P.NY+(P.FY-P.NY)*t,lw=P.NW+(P.FW-P.NW)*t;return{x:P.CX-lw/2+lw*(fy/P.FWy),y:sy}}
const ns='http://www.w3.org/2000/svg';
const tG=document.getElementById('trails'),btG=document.getElementById('ball-trail'),pG=document.getElementById('players');
let fr=0,playing=true,showT=true,sIdx=2;
const spds=[.25,.5,1,2,4];
function el(tag,attrs){const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e}
function clr(g){while(g.firstChild)g.removeChild(g.firstChild)}
function ballPos(f){
  if(f<18){const q=D.frames[f][5];return proj(EZ+q.x,q.y)}
  if(f<22){const q=D.frames[18][5],w=D.frames[22][7];const t=(f-18)/4;return proj(EZ+q.x+(w.x-q.x)*t,q.y+(w.y-q.y)*t)}
  const w=D.frames[f][7];return proj(EZ+w.x,w.y)
}
function render(){
  clr(tG);clr(btG);clr(pG);
  const cur=D.frames[fr],n=cur.length;
  if(showT&&fr>0){
    for(let i=0;i<n;i++){
      const pts=[];
      for(let f=0;f<=fr;f++){const p=D.frames[f][i];const s=proj(EZ+p.x,p.y);pts.push(s.x.toFixed(1)+','+s.y.toFixed(1))}
      if(pts.length>1)tG.appendChild(el('polyline',{points:pts.join(' '),fill:'none',stroke:cur[i].team==='home'?HC:AC,'stroke-width':2,'stroke-opacity':.3,'stroke-linecap':'round','stroke-linejoin':'round'}));
      for(let g=Math.max(0,fr-5);g<fr;g++){
        const p=D.frames[g][i],s=proj(EZ+p.x,p.y),d=1-(EZ+p.x)/P.TL*.3,r=3.5*d;
        tG.appendChild(el('circle',{cx:s.x.toFixed(1),cy:(s.y-r*.6).toFixed(1),r:r.toFixed(1),fill:cur[i].team==='home'?HC:AC,opacity:(.1+((fr-g)/6)*.08).toFixed(2)}))
      }
    }
    const bpts=[];
    for(let f=0;f<=fr;f++){const b=ballPos(f);bpts.push(b.x.toFixed(1)+','+b.y.toFixed(1))}
    if(bpts.length>1)btG.appendChild(el('polyline',{points:bpts.join(' '),fill:'none',stroke:'#fff','stroke-width':1.5,'stroke-opacity':.25,'stroke-linecap':'round','stroke-dasharray':'4,3'}));
  }
  const idx=cur.map((p,i)=>({...p,i})).sort((a,b)=>proj(EZ+a.x,a.y).y-proj(EZ+b.x,b.y).y);
  for(const p of idx){
    const s=proj(EZ+p.x,p.y),d=1-(EZ+p.x)/P.TL*.3,r=7*d,c=p.team==='home'?HC:AC;
    pG.appendChild(el('ellipse',{cx:(s.x+2).toFixed(1),cy:(s.y+r*.4).toFixed(1),rx:(r*1.1).toFixed(1),ry:(r*.4).toFixed(1),fill:'#000',opacity:.4}));
    pG.appendChild(el('circle',{cx:s.x.toFixed(1),cy:(s.y-r*.6).toFixed(1),r:r.toFixed(1),fill:c,stroke:'#fff','stroke-width':(1.2*d).toFixed(1)}));
    if(p.number!=null){const t=document.createElementNS(ns,'text');t.setAttribute('x',s.x.toFixed(1));t.setAttribute('y',(s.y-r*.6).toFixed(1));t.setAttribute('text-anchor','middle');t.setAttribute('dominant-baseline','central');t.setAttribute('font-family','Arial,sans-serif');t.setAttribute('font-weight','bold');t.setAttribute('font-size',(7*d).toFixed(1));t.setAttribute('fill','#fff');t.textContent=p.number;pG.appendChild(t)}
  }
  const bp=ballPos(fr),bd=1-(fr<18?D.frames[fr][5].x:D.frames[fr][7].x+EZ)/P.TL*.3;
  const inAir=fr>=18&&fr<22;
  pG.appendChild(el('circle',{cx:bp.x.toFixed(1),cy:(bp.y-(inAir?20:4)*bd).toFixed(1),r:(inAir?5:3.5).toFixed(1),fill:'#8B4513',stroke:'#fff','stroke-width':inAir?'1.5':'1',opacity:1}));
  if(inAir){const lc=el('line',{x1:(bp.x-3).toFixed(1),y1:(bp.y-20*bd).toFixed(1),x2:(bp.x+3).toFixed(1),y2:(bp.y-20*bd).toFixed(1),stroke:'#fff','stroke-width':'1.5'});pG.appendChild(lc)}
  document.getElementById('fl').textContent=fr+' / '+(D.frames.length-1);
  document.getElementById('tf').style.width=(fr/(D.frames.length-1)*100)+'%';
  let ev='';for(const[f,t]of Object.entries(EVENTS)){if(fr>=+f)ev=t}
  document.getElementById('ev').textContent=ev;
}
document.getElementById('bpp').addEventListener('click',function(){playing=!playing;this.classList.toggle('on',playing);this.innerHTML=playing?'&#9646;&#9646; Pause':'&#9654; Play'});
document.getElementById('bp').addEventListener('click',()=>{fr=Math.max(0,fr-1);render()});
document.getElementById('bn').addEventListener('click',()=>{fr=Math.min(D.frames.length-1,fr+1);render()});
document.getElementById('bs').addEventListener('click',function(){sIdx=(sIdx+1)%spds.length;this.textContent=spds[sIdx]+'\\u00d7'});
document.getElementById('bt').addEventListener('click',function(){showT=!showT;this.classList.toggle('on',showT);render()});
document.getElementById('tl').addEventListener('click',function(e){const r=this.getBoundingClientRect();fr=Math.round((e.clientX-r.left)/r.width*(D.frames.length-1));fr=Math.max(0,Math.min(D.frames.length-1,fr));render()});
let lt=0;
(function tick(ts){if(playing&&ts-lt>1000/(D.fps*spds[sIdx])){lt=ts;fr++;if(fr>=D.frames.length)fr=0;render()}requestAnimationFrame(tick)})(0);
render();
</script></body></html>`;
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
<p style="color:#888;margin:0 0 20px;">${teamKeys.length} FBS teams from ESPN, organized by conference. Colors probed 2026-12-24.</p>
<div class="grid">
`;

  // 3D formation demo (full width, top)
  const demo3D = renderField3D('ohio-state');
  const demo3DSvg = addPlayerMarkers3D(demo3D.svg, demoFormation(), demo3D.proj, '#BB0000', '#00274C');
  html += `<div class="card" style="grid-column: 1 / -1;">${demo3DSvg}<div class="meta"><strong>3D Perspective</strong> — Shotgun Spread vs 4-3 Defense at the 25-yard line (Ohio State field)</div></div>\n`;

  // Group by conference
  const byConf = {};
  for (const key of teamKeys) {
    const t = TEAMS[key];
    const conf = t.conference || 'Other';
    if (!byConf[conf]) byConf[conf] = [];
    byConf[conf].push(key);
  }
  const confOrder = ['sec', 'big10', 'big12', 'acc', 'mwest', 'American', 'Sun Belt', 'midam', 'usa', 'pac12', 'ind'];
  const confNames = { sec: 'SEC', big10: 'Big Ten', big12: 'Big 12', acc: 'ACC', mwest: 'Mountain West', American: 'AAC', 'Sun Belt': 'Sun Belt', midam: 'MAC', usa: 'Conference USA', pac12: 'Pac-12', ind: 'Independents' };
  const sortedConfs = Object.keys(byConf).sort((a, b) => {
    const ia = confOrder.indexOf(a), ib = confOrder.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  for (const conf of sortedConfs) {
    html += `<h2 style="grid-column:1/-1;margin:24px 0 8px;font-size:1.1rem;color:#888;border-bottom:1px solid #333;padding-bottom:8px;">${confNames[conf] || conf} (${byConf[conf].length})</h2>\n`;
    for (const key of byConf[conf]) {
      const t = TEAMS[key];
      html += `<div class="card" data-team="${key}">${renderField(key)}<div class="meta"><strong>${esc(t.school)}</strong> · ${esc(t.conference)}${t.stadium ? ` · ${esc(t.stadium)}` : ''}${t.stadiumAka ? ` (${esc(t.stadiumAka)})` : ''}</div></div>\n`;
    }
  }

  html += `</div>\n</body>\n</html>`;
  return html;
}

// --- ESPN Game Data ---
async function fetchGame(gameId) {
  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event=${gameId}`);
  if (!res.ok) throw new Error(`ESPN ${res.status}: ${res.statusText}`);
  const d = await res.json();
  const comp = d.header?.competitions?.[0];
  if (!comp) throw new Error('no competition data');
  const competitors = comp.competitors || [];
  const home = competitors.find(c => c.homeAway === 'home');
  const away = competitors.find(c => c.homeAway === 'away');
  if (!home || !away) throw new Error('missing team data');

  const slugify = s => s.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '').replace(/^-+/, '');
  const homeKey = slugify(home.team.abbreviation.length <= 4 ? (home.team.shortDisplayName || home.team.displayName) : home.team.displayName);
  const awayKey = slugify(away.team.abbreviation.length <= 4 ? (away.team.shortDisplayName || away.team.displayName) : away.team.displayName);

  const findTeamKey = (espnTeam) => {
    const slug = slugify(espnTeam.team.shortDisplayName || espnTeam.team.displayName);
    if (TEAMS[slug]) return slug;
    const bySchool = slugify(espnTeam.team.displayName.replace(/ (Bulldogs|Tigers|Wildcats|Eagles|Bears|Panthers|Cardinals|Hawks|Owls|Cougars|Aggies|Wolves|Rams|Knights|Trojans|Mustangs|Falcons|Huskies|Hurricanes|Cavaliers|Hokies|Spartans|Buckeyes|Wolverines|Badgers|Hawkeyes|Jayhawks|Cyclones|Longhorns|Sooners|Cowboys|Mountaineers|Razorbacks|Commodores|Volunteers|Crimson Tide|Gators|Seminoles|Yellow Jackets|Blue Devils|Tar Heels|Wolfpack|Orange|Demon Deacons|Nittany Lions|Scarlet Knights|Boilermakers|Golden Gophers|Illini|Hoosiers|Terrapins|Bruins|Ducks|Beavers|Sun Devils|Utes|Buffaloes|Huskies)$/, ''));
    if (TEAMS[bySchool]) return bySchool;
    for (const [k, v] of Object.entries(TEAMS)) {
      if (v.abbreviation === espnTeam.team.abbreviation) return k;
    }
    return slug;
  };

  const homeTeamKey = findTeamKey(home);
  const awayTeamKey = findTeamKey(away);

  const drives = (d.drives?.previous || []).map(dr => {
    const teamAbbr = dr.team?.abbreviation;
    const isHome = teamAbbr === home.team.abbreviation;
    const wpMap = new Map((d.winprobability || []).map(w => [w.playId, w.homeWinPercentage]));
    const plays = (dr.plays || []).filter(p =>
      p.type?.text !== 'Kickoff' && p.type?.text !== 'End Period' &&
      p.type?.text !== 'End of Half' && p.type?.text !== 'Kickoff Return (Offense)'
    ).map(p => ({
      id: p.id,
      down: p.start?.down,
      distance: p.start?.distance,
      yardLine: p.start?.yardsToEndzone,
      endYardLine: p.end?.yardsToEndzone,
      type: p.type?.text || '',
      yards: p.statYardage || 0,
      text: p.text || '',
      scoring: !!p.scoringPlay,
      penalty: !!p.isPenalty,
      downDistText: p.end?.downDistanceText || '',
      homeWP: wpMap.get(p.id),
      awayScore: p.awayScore,
      homeScore: p.homeScore
    }));
    return {
      team: teamAbbr,
      isHome,
      teamKey: isHome ? homeTeamKey : awayTeamKey,
      result: dr.result || '',
      resultText: dr.displayResult || dr.result || '',
      yards: dr.yards || 0,
      startText: dr.start?.text || '',
      plays
    };
  }).filter(dr => dr.plays.length > 0);

  const wpTimeline = (d.winprobability || []).map(w => ({
    playId: w.playId,
    homeWP: w.homeWinPercentage
  }));

  const scoringPlays = (d.scoringPlays || []).map(sp => ({
    id: sp.id,
    team: sp.team?.abbreviation || '',
    isHome: sp.team?.id === home.id,
    type: sp.scoringType?.abbreviation || sp.type?.text || '',
    typeFull: sp.type?.text || '',
    text: sp.text || '',
    awayScore: sp.awayScore,
    homeScore: sp.homeScore,
    period: sp.period?.number || 0,
    clock: sp.clock?.displayValue || ''
  }));

  const bowlName = d.header?.gameNote || null;
  const seasonType = d.header?.season?.type; // 2=regular, 3=postseason
  const venue = d.gameInfo?.venue?.fullName || null;
  const attendance = d.gameInfo?.attendance || null;

  return {
    id: gameId,
    title: `${away.team.abbreviation} ${comp.status?.type?.shortDetail || ''} ${home.team.abbreviation}`,
    shortName: comp.status?.type?.shortDetail ? `${away.team.abbreviation} at ${home.team.abbreviation}` : (bowlName || ''),
    homeTeamKey, awayTeamKey,
    homeAbbr: home.team.abbreviation,
    awayAbbr: away.team.abbreviation,
    homeScore: parseInt(home.score || '0'),
    awayScore: parseInt(away.score || '0'),
    homeName: home.team.displayName || home.team.abbreviation,
    awayName: away.team.displayName || away.team.abbreviation,
    status: comp.status?.type?.description || '',
    bowlName,
    isPostseason: seasonType === 3,
    venue,
    attendance,
    drives,
    wpTimeline,
    scoringPlays,
    homeSeed: home.rank || null,
    awaySeed: away.rank || null
  };
}

function renderGamePage(game) {
  const homeTeam = TEAMS[game.homeTeamKey] || {};
  const awayTeam = TEAMS[game.awayTeamKey] || {};
  const homeColor = '#' + (homeTeam.color || 'BB0000');
  const awayColor = '#' + (awayTeam.color || '00274C');

  const isBowl = game.isPostseason;
  const bowlField3D = isBowl ? renderBowlField3D(game.awayTeamKey, game.homeTeamKey, game.bowlName, game.venue) : null;
  const homeField3D = isBowl ? null : renderField3D(game.homeTeamKey);
  const awayField3D = isBowl ? null : renderField3D(game.awayTeamKey);

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(game.title)}</title>
<style>
*{box-sizing:border-box}
body{background:#0a0e14;color:#eee;margin:0;font-family:system-ui,sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:16px}
.header{display:flex;align-items:center;justify-content:center;gap:24px;margin-bottom:16px}
.team{text-align:center;min-width:120px}
.team .abbr{font-size:1.6rem;font-weight:900;letter-spacing:1px}
.team .name{font-size:.75rem;color:#888}
.score{font-size:2.2rem;font-weight:900;font-variant-numeric:tabular-nums;min-width:40px;text-align:center}
.vs{font-size:.8rem;color:#555;text-transform:uppercase}
.status{text-align:center;font-size:.75rem;color:#888;margin-bottom:16px}
#field{position:relative}
#field svg{width:100%;height:auto;display:block;border-radius:8px}
.overlay{position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none}
.poss-tag{text-align:center;font-size:.7rem;font-weight:700;letter-spacing:1px;padding:4px 0;margin-bottom:2px;border-radius:4px;transition:all .3s}
.drive-nav{display:flex;align-items:center;gap:8px;padding:12px 0;flex-wrap:wrap}
.drive-nav button{background:#222;color:#ddd;border:1px solid #444;padding:6px 14px;border-radius:4px;cursor:pointer;font-size:13px}
.drive-nav button:hover{background:#333}
.drive-nav button.on{background:#2563eb;border-color:#3b82f6;color:#fff}
.drive-nav button:disabled{opacity:.3;cursor:default}
.play-tl{flex:1;min-width:200px;height:8px;background:#222;border-radius:4px;cursor:pointer;position:relative;overflow:hidden}
.play-tl-fill{height:100%;border-radius:4px;transition:width .3s}
.play-info{font-size:.8rem;color:#ccc;min-width:100px;text-align:right;font-variant-numeric:tabular-nums}
.play-detail{margin-top:8px;padding:10px 14px;background:#111;border-radius:6px;border-left:3px solid #333;min-height:60px}
.play-detail .dd{font-size:1rem;font-weight:700;margin-bottom:2px}
.play-detail .pt{font-size:.85rem;color:#aaa}
.play-detail .yards{font-size:.85rem;font-weight:600;margin-top:2px}
.play-detail .yards.pos{color:#4ade80}
.play-detail .yards.neg{color:#f87171}
.play-detail .yards.zero{color:#888}
.wp-wrap{margin-top:16px;background:#111;border-radius:8px;padding:12px 16px}
.wp-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.wp-label{font-size:.7rem;color:#888;text-transform:uppercase;letter-spacing:.5px}
.wp-pct{font-size:.85rem;font-weight:700;font-variant-numeric:tabular-nums}
.wp-chart{position:relative;height:80px;cursor:crosshair}
.wp-chart canvas{width:100%;height:100%;display:block;border-radius:4px}
.wp-marker{position:absolute;top:0;width:2px;height:100%;background:#fff;opacity:.6;pointer-events:none;transition:left .15s}
.drive-summary{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.drive-chip{padding:4px 10px;border-radius:12px;font-size:.7rem;cursor:pointer;border:1px solid #333;background:#1a1a1a;transition:all .15s}
.drive-chip:hover{border-color:#555}
.drive-chip.active{border-color:#3b82f6;background:#1e3a5f}
.drive-chip.td{border-left:3px solid #4ade80}
.drive-chip.fg{border-left:3px solid #fbbf24}
.drive-chip.punt{border-left:3px solid #888}
.drive-chip.to{border-left:3px solid #f87171}
.score-tl{margin-top:12px;background:#111;border-radius:8px;padding:10px 16px}
.score-tl-label{font-size:.7rem;color:#888;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px}
.score-tl-bar{position:relative;height:32px;background:#1a1a1a;border-radius:4px;overflow:visible}
.score-marker{position:absolute;top:0;height:100%;display:flex;align-items:center;cursor:pointer;z-index:1}
.score-marker .dot{width:10px;height:10px;border-radius:50%;border:2px solid #0a0e14;position:relative;z-index:2}
.score-marker .tip{position:absolute;bottom:36px;left:50%;transform:translateX(-50%);background:#222;border:1px solid #444;border-radius:4px;padding:3px 8px;font-size:.65rem;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .15s;z-index:10;color:#ddd}
.score-marker:hover .tip{opacity:1}
.score-tl-score{display:flex;justify-content:space-between;margin-top:4px;font-size:.75rem;font-weight:700;font-variant-numeric:tabular-nums}
.score-tl-now{position:absolute;top:0;width:2px;height:100%;background:#fff;opacity:.4;pointer-events:none;transition:left .15s}
.bowl-banner{text-align:center;margin-bottom:12px;padding:8px 16px;background:linear-gradient(135deg,#1a1a2e,#16213e);border:1px solid #334;border-radius:8px}
.bowl-name{font-size:1.1rem;font-weight:700;letter-spacing:1px;text-transform:uppercase;background:linear-gradient(90deg,#fbbf24,#f59e0b);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
.bowl-venue{font-size:.7rem;color:#888;margin-top:2px}
.kbd{display:flex;gap:16px;justify-content:center;font-size:.65rem;color:#555;margin-top:10px}
.kbd kbd{background:#1a1a1a;border:1px solid #333;border-radius:3px;padding:1px 6px;font-family:inherit}
</style></head><body>
<div class="wrap">

${game.bowlName ? `<div class="bowl-banner"><div class="bowl-name">${esc(game.bowlName)}</div>${game.venue ? `<div class="bowl-venue">${esc(game.venue)}${game.attendance ? ' · ' + game.attendance.toLocaleString() + ' in attendance' : ''}</div>` : ''}</div>` : ''}

<div class="header">
  <div class="team"><div class="abbr" style="color:${awayColor}">${esc(game.awayAbbr)}</div><div class="name">${esc(awayTeam.school || game.awayAbbr)}</div></div>
  <div class="score" style="color:${awayColor}">${game.awayScore}</div>
  <div class="vs">at</div>
  <div class="score" style="color:${homeColor}">${game.homeScore}</div>
  <div class="team"><div class="abbr" style="color:${homeColor}">${esc(game.homeAbbr)}</div><div class="name">${esc(homeTeam.school || game.homeAbbr)}</div></div>
</div>
<div class="status">${esc(game.status)}</div>
<div class="poss-tag" id="possTag"></div>

<div id="field">
${isBowl
  ? `<div id="fieldBowl">${bowlField3D.svg}</div>`
  : `<div id="fieldHome" style="display:block">${homeField3D.svg}</div>
  <div id="fieldAway" style="display:none">${awayField3D.svg}</div>`}
  <svg class="overlay" id="overlay" viewBox="0 0 1200 650" preserveAspectRatio="xMidYMid meet"></svg>
</div>

<div class="drive-nav">
  <button id="bp" title="Previous play (&#8592;)">&#9664;</button>
  <button id="bplay" class="on" title="Play/Pause (Space)">&#9654; Auto</button>
  <button id="bn" title="Next play (&#8594;)">&#9654;</button>
  <div class="play-tl" id="ptl"><div class="play-tl-fill" id="ptf"></div></div>
  <div class="play-info" id="pinfo">-</div>
</div>
<div class="play-detail" id="pdetail">
  <div class="dd" id="pdd">Select a drive</div>
  <div class="pt" id="ptext"></div>
  <div class="yards" id="pyards"></div>
</div>

<div class="wp-wrap" id="wpWrap">
  <div class="wp-header">
    <div><span class="wp-pct" id="wpAway" style="color:${awayColor}">50%</span> <span class="wp-label">${esc(game.awayAbbr)}</span></div>
    <div class="wp-label">Win Probability</div>
    <div><span class="wp-label">${esc(game.homeAbbr)}</span> <span class="wp-pct" id="wpHome" style="color:${homeColor}">50%</span></div>
  </div>
  <div class="wp-chart" id="wpChart"><canvas id="wpCanvas"></canvas><div class="wp-marker" id="wpMarker"></div></div>
</div>

<div class="score-tl" id="scoreTl">
  <div class="score-tl-label">Scoring Timeline</div>
  <div class="score-tl-bar" id="scoreTlBar"><div class="score-tl-now" id="scoreTlNow"></div></div>
  <div class="score-tl-score"><span id="scoreAwayTl" style="color:${awayColor}">${esc(game.awayAbbr)} 0</span><span id="scoreHomeTl" style="color:${homeColor}">${esc(game.homeAbbr)} 0</span></div>
</div>

<div class="drive-summary" id="drives"></div>
<div class="kbd"><span><kbd>&#8592;</kbd> <kbd>&#8594;</kbd> prev/next play</span><span><kbd>Space</kbd> play/pause</span><span><kbd>&#8593;</kbd> <kbd>&#8595;</kbd> prev/next drive</span></div>
</div>

<script>
const GAME=${JSON.stringify({
  drives: game.drives,
  homeColor, awayColor,
  homeAbbr: game.homeAbbr, awayAbbr: game.awayAbbr,
  wpTimeline: game.wpTimeline,
  scoringPlays: game.scoringPlays,
  isBowl: !!game.isPostseason
})};
const P={NW:1000,FW:520,NY:620,FY:120,CX:600,TL:120,FWy:${FIELD_WIDTH.toFixed(4)}};
const EZ=10;
const ns='http://www.w3.org/2000/svg';

function proj(fx,fy){
  const t=fx/P.TL,sy=P.NY+(P.FY-P.NY)*t,lw=P.NW+(P.FW-P.NW)*t;
  return{x:P.CX-lw/2+lw*(fy/P.FWy),y:sy};
}
function el(tag,attrs){const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));return e}

const ov=document.getElementById('overlay');
const ptf=document.getElementById('ptf');
const pinfo=document.getElementById('pinfo');
const pdd=document.getElementById('pdd');
const ptext=document.getElementById('ptext');
const pyards=document.getElementById('pyards');
const drivesEl=document.getElementById('drives');
const possTag=document.getElementById('possTag');
const fieldHome=GAME.isBowl?null:document.getElementById('fieldHome');
const fieldAway=GAME.isBowl?null:document.getElementById('fieldAway');
const wpHomeEl=document.getElementById('wpHome');
const wpAwayEl=document.getElementById('wpAway');
const wpMarker=document.getElementById('wpMarker');

let curDrive=0,curPlay=0,autoPlay=true,autoTimer=null;
let lastPossHome=true;

// WP chart
const wpCanvas=document.getElementById('wpCanvas');
const wpCtx=wpCanvas.getContext('2d');
const WP=GAME.wpTimeline||[];
const wpPlayIdIndex=new Map();
WP.forEach((w,i)=>wpPlayIdIndex.set(w.playId,i));

// Scoring timeline markers
const scoreTlBar=document.getElementById('scoreTlBar');
const scoreTlNow=document.getElementById('scoreTlNow');
const scoreAwayTl=document.getElementById('scoreAwayTl');
const scoreHomeTl=document.getElementById('scoreHomeTl');

// Map all plays flat to get total count for positioning
const allPlays=[];GAME.drives.forEach((dr,di)=>dr.plays.forEach((p,pi)=>allPlays.push({...p,driveIdx:di,playIdx:pi})));
const totalPlays=allPlays.length;

// Build scoring play id -> flat index map
const flatPlayIdIndex=new Map();allPlays.forEach((p,i)=>flatPlayIdIndex.set(p.id,i));

(GAME.scoringPlays||[]).forEach(sp=>{
  const flatIdx=flatPlayIdIndex.get(sp.id);
  if(flatIdx===undefined)return;
  const pct=(flatIdx/(totalPlays-1))*100;
  const mk=document.createElement('div');
  mk.className='score-marker';
  mk.style.left=pct+'%';
  const dot=document.createElement('div');
  dot.className='dot';
  dot.style.background=sp.isHome?GAME.homeColor:GAME.awayColor;
  const tip=document.createElement('div');
  tip.className='tip';
  const abbr=sp.type==='Rushing Touchdown'||sp.type==='Passing Touchdown'?'TD':sp.type==='Field Goal Good'?'FG':sp.type==='Safety'?'SAF':sp.type==='Fumble Recovery (Opponent)'?'FR TD':sp.type;
  tip.textContent=sp.team+' '+abbr+' ('+sp.awayScore+'-'+sp.homeScore+')';
  mk.appendChild(dot);mk.appendChild(tip);
  mk.onclick=()=>{
    const ap=allPlays[flatIdx];
    if(ap){curDrive=ap.driveIdx;curPlay=ap.playIdx;render();}
  };
  scoreTlBar.appendChild(mk);
});

function updateScoreTimeline(){
  const dr=GAME.drives[curDrive];if(!dr)return;
  const play=dr.plays[curPlay];
  // Find flat index of current play
  let flat=0;for(let d=0;d<curDrive;d++)flat+=GAME.drives[d].plays.length;flat+=curPlay;
  const pct=totalPlays>1?(flat/(totalPlays-1))*100:0;
  scoreTlNow.style.left=pct+'%';
  // Find latest scoring play at or before current flat index
  let latestAway=0,latestHome=0;
  for(const sp of (GAME.scoringPlays||[])){
    const fi=flatPlayIdIndex.get(sp.id);
    if(fi!==undefined&&fi<=flat){latestAway=sp.awayScore;latestHome=sp.homeScore;}
  }
  scoreAwayTl.textContent=GAME.awayAbbr+' '+latestAway;
  scoreHomeTl.textContent=GAME.homeAbbr+' '+latestHome;
}

function drawWPChart(highlightIdx){
  const dpr=window.devicePixelRatio||1;
  const rect=wpCanvas.getBoundingClientRect();
  wpCanvas.width=rect.width*dpr;wpCanvas.height=rect.height*dpr;
  const W=wpCanvas.width,H=wpCanvas.height;
  wpCtx.scale(dpr,dpr);
  const w=rect.width,h=rect.height;
  wpCtx.clearRect(0,0,w,h);

  // 50% line
  wpCtx.strokeStyle='#333';wpCtx.lineWidth=1;wpCtx.setLineDash([4,4]);
  wpCtx.beginPath();wpCtx.moveTo(0,h/2);wpCtx.lineTo(w,h/2);wpCtx.stroke();
  wpCtx.setLineDash([]);

  if(!WP.length)return;

  // Fill areas
  wpCtx.beginPath();
  wpCtx.moveTo(0,h);
  for(let i=0;i<WP.length;i++){
    const x=(i/(WP.length-1))*w;
    const y=(1-WP[i].homeWP)*h;
    if(i===0)wpCtx.lineTo(x,y);else wpCtx.lineTo(x,y);
  }
  wpCtx.lineTo(w,h);wpCtx.closePath();
  wpCtx.fillStyle=GAME.homeColor+'30';wpCtx.fill();

  wpCtx.beginPath();
  wpCtx.moveTo(0,0);
  for(let i=0;i<WP.length;i++){
    const x=(i/(WP.length-1))*w;
    const y=(1-WP[i].homeWP)*h;
    wpCtx.lineTo(x,y);
  }
  wpCtx.lineTo(w,0);wpCtx.closePath();
  wpCtx.fillStyle=GAME.awayColor+'30';wpCtx.fill();

  // Line
  wpCtx.beginPath();
  wpCtx.strokeStyle='#eee';wpCtx.lineWidth=1.5;
  for(let i=0;i<WP.length;i++){
    const x=(i/(WP.length-1))*w;
    const y=(1-WP[i].homeWP)*h;
    if(i===0)wpCtx.moveTo(x,y);else wpCtx.lineTo(x,y);
  }
  wpCtx.stroke();

  // Highlight dot
  if(highlightIdx>=0&&highlightIdx<WP.length){
    const x=(highlightIdx/(WP.length-1))*w;
    const y=(1-WP[highlightIdx].homeWP)*h;
    wpCtx.beginPath();wpCtx.arc(x,y,4,0,Math.PI*2);
    wpCtx.fillStyle='#fff';wpCtx.fill();
    wpMarker.style.left=((highlightIdx/(WP.length-1))*100)+'%';
    wpMarker.style.display='block';
  } else {
    wpMarker.style.display='none';
  }
}

function chipClass(result){
  const r=result.toUpperCase();
  if(r==='TD'||r==='TOUCHDOWN')return 'td';
  if(r==='FG'||r==='FIELD GOAL')return 'fg';
  if(r==='PUNT')return 'punt';
  if(r.includes('INT')||r.includes('FUMBLE')||r==='DOWNS'||r==='TURNOVER')return 'to';
  return '';
}

GAME.drives.forEach((dr,i)=>{
  const chip=document.createElement('div');
  chip.className='drive-chip '+chipClass(dr.result);
  chip.textContent=(i+1)+'. '+dr.team+' '+dr.result+(dr.yards?' ('+dr.yards+'yd)':'');
  chip.onclick=()=>{curDrive=i;curPlay=0;render();};
  drivesEl.appendChild(chip);
});

function drawLOS(yardLine,color,label){
  if(!yardLine||yardLine<=0||yardLine>100)return;
  const fieldX=EZ+(100-yardLine);
  const a=proj(fieldX,0),b=proj(fieldX,P.FWy);
  ov.appendChild(el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:color,'stroke-width':3,'stroke-opacity':.7}));
  if(label){
    const mid=proj(fieldX,P.FWy+2);
    const txt=document.createElementNS(ns,'text');
    txt.setAttribute('x',mid.x);txt.setAttribute('y',mid.y+14);
    txt.setAttribute('text-anchor','middle');txt.setAttribute('font-size','10');
    txt.setAttribute('fill',color);txt.setAttribute('font-family','system-ui,sans-serif');
    txt.textContent=label;ov.appendChild(txt);
  }
}

function drawBall(yardLine,yHash){
  if(!yardLine||yardLine<=0)return;
  const fieldX=EZ+(100-yardLine);
  const fieldY=yHash||P.FWy/2;
  const p=proj(fieldX,fieldY);
  const sc=1-(fieldX/P.TL)*.3;
  const r=6*sc;
  ov.appendChild(el('ellipse',{cx:p.x,cy:p.y-r*.5,rx:r*1.3,ry:r*.7,fill:'#8B4513',stroke:'#fff','stroke-width':1.5}));
  ov.appendChild(el('line',{x1:p.x-r*.6,y1:p.y-r*.5,x2:p.x+r*.6,y2:p.y-r*.5,stroke:'#fff','stroke-width':.8,'stroke-opacity':.7}));
}

function drawFirstDown(yardLine){
  if(!yardLine||yardLine<=0||yardLine>100)return;
  const fieldX=EZ+(100-yardLine);
  const a=proj(fieldX,0),b=proj(fieldX,P.FWy);
  ov.appendChild(el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:'#fbbf24','stroke-width':2.5,'stroke-opacity':.6,'stroke-dasharray':'6,4'}));
}

function drawDriveTrail(plays,upToIdx,teamColor){
  const midY=P.FWy/2;
  for(let i=0;i<=upToIdx&&i<plays.length;i++){
    const p=plays[i];
    if(!p.yardLine||p.yardLine<=0)continue;
    const fromX=EZ+(100-p.yardLine);
    const endYard=p.endYardLine||p.yardLine;
    const toX=EZ+(100-endYard);
    const fromP=proj(fromX,midY);
    const toP=proj(toX,midY);
    const isCurrent=i===upToIdx;
    const opacity=isCurrent?0.7:0.3;
    const segColor=p.yards>0?'#4ade80':p.yards<0?'#f87171':'#888';
    // Segment line
    if(fromX!==toX){
      ov.appendChild(el('line',{x1:fromP.x,y1:fromP.y,x2:toP.x,y2:toP.y,stroke:segColor,'stroke-width':isCurrent?4:2.5,'stroke-opacity':opacity,'stroke-linecap':'round'}));
    }
    // Play number dot at start
    const sc=1-(fromX/P.TL)*.3;
    const r=isCurrent?5*sc:3*sc;
    ov.appendChild(el('circle',{cx:fromP.x,cy:fromP.y,r:r,fill:isCurrent?teamColor:segColor,'fill-opacity':opacity+0.1,stroke:'#000','stroke-width':0.5,'stroke-opacity':0.3}));
    // Play number label for current play
    if(isCurrent&&i>0){
      const txt=document.createElementNS(ns,'text');
      txt.setAttribute('x',fromP.x);txt.setAttribute('y',fromP.y-r-3);
      txt.setAttribute('text-anchor','middle');txt.setAttribute('font-size','8');
      txt.setAttribute('fill','#999');txt.setAttribute('font-family','system-ui,sans-serif');
      txt.textContent='P'+(i+1);ov.appendChild(txt);
    }
  }
}

function drawGainArrow(fromYard,toYard,color){
  if(!fromYard||!toYard||fromYard===toYard)return;
  const fx=EZ+(100-fromYard),tx=EZ+(100-toYard);
  const midY=P.FWy/2;
  const a=proj(fx,midY),b=proj(tx,midY);
  ov.appendChild(el('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:color,'stroke-width':4,'stroke-opacity':.5,'stroke-linecap':'round'}));
  const angle=Math.atan2(b.y-a.y,b.x-a.x);
  const hl=8;
  const p1x=b.x-hl*Math.cos(angle-Math.PI/6),p1y=b.y-hl*Math.sin(angle-Math.PI/6);
  const p2x=b.x-hl*Math.cos(angle+Math.PI/6),p2y=b.y-hl*Math.sin(angle+Math.PI/6);
  ov.appendChild(el('polygon',{points:b.x+','+b.y+' '+p1x+','+p1y+' '+p2x+','+p2y,fill:color,'fill-opacity':.6}));
}

function render(){
  while(ov.firstChild)ov.removeChild(ov.firstChild);
  const dr=GAME.drives[curDrive];
  if(!dr)return;

  // Field flip on possession change (regular season only — bowl has one split field)
  const isHome=dr.isHome;
  if(!GAME.isBowl&&isHome!==lastPossHome){
    fieldHome.style.display=isHome?'block':'none';
    fieldAway.style.display=isHome?'none':'block';
    lastPossHome=isHome;
  }

  // Possession tag
  const teamColor=isHome?GAME.homeColor:GAME.awayColor;
  possTag.textContent=dr.team+' ball · '+dr.resultText;
  possTag.style.background=teamColor+'22';
  possTag.style.color=teamColor;
  possTag.style.borderBottom='2px solid '+teamColor;

  document.querySelectorAll('.drive-chip').forEach((c,i)=>{
    c.classList.toggle('active',i===curDrive);
  });

  const play=dr.plays[curPlay];

  // Drive trail
  drawDriveTrail(dr.plays,curPlay,teamColor);

  if(play){
    drawLOS(play.yardLine,'#2563eb','LOS');
    if(play.down<=3&&play.distance){
      const fdLine=play.yardLine-play.distance;
      if(fdLine>0)drawFirstDown(fdLine);
    }
    if(play.endYardLine&&play.endYardLine!==play.yardLine){
      drawGainArrow(play.yardLine,play.endYardLine,play.yards>=0?'#4ade80':'#f87171');
    }
    drawBall(play.endYardLine||play.yardLine);
  }

  const pct=dr.plays.length>1?(curPlay/(dr.plays.length-1))*100:100;
  ptf.style.width=pct+'%';
  ptf.style.background=teamColor;
  pinfo.textContent='Play '+(curPlay+1)+' / '+dr.plays.length+' · Drive '+(curDrive+1)+'/'+GAME.drives.length;

  const pdetail=document.getElementById('pdetail');
  pdetail.style.borderLeftColor=teamColor;
  if(play){
    const ddStr=play.down?ordinal(play.down)+' & '+(play.distance||'Goal'):'';
    pdd.textContent=ddStr+(play.yardLine?' at the '+play.yardLine:'');
    ptext.textContent=play.text.substring(0,120);
    const yStr=play.yards>0?'+'+play.yards+' yards':play.yards<0?play.yards+' yards':'0 yards';
    pyards.textContent=play.type+(play.yards!==0?' · '+yStr:'');
    pyards.className='yards '+(play.yards>0?'pos':play.yards<0?'neg':'zero');
    if(play.scoring)pyards.textContent+=' \\u{1F3C8}';

    // WP update
    const wpIdx=play.id?wpPlayIdIndex.get(play.id):-1;
    if(wpIdx>=0&&wpIdx<WP.length){
      const hw=WP[wpIdx].homeWP;
      wpHomeEl.textContent=Math.round(hw*100)+'%';
      wpAwayEl.textContent=Math.round((1-hw)*100)+'%';
      drawWPChart(wpIdx);
    }
  }
  updateScoreTimeline();
}

function ordinal(n){return n===1?'1st':n===2?'2nd':n===3?'3rd':n+'th'}

function advance(){
  const dr=GAME.drives[curDrive];
  if(!dr)return;
  if(curPlay<dr.plays.length-1){curPlay++;render();}
  else if(curDrive<GAME.drives.length-1){curDrive++;curPlay=0;render();}
  else{stopAuto();}
}
function rewind(){
  if(curPlay>0){curPlay--;render();}
  else if(curDrive>0){curDrive--;curPlay=GAME.drives[curDrive].plays.length-1;render();}
}
function nextDrive(){
  if(curDrive<GAME.drives.length-1){curDrive++;curPlay=0;render();}
}
function prevDrive(){
  if(curDrive>0){curDrive--;curPlay=0;render();}
}

function startAuto(){autoPlay=true;document.getElementById('bplay').classList.add('on');document.getElementById('bplay').innerHTML='&#9646;&#9646; Pause';autoTimer=setInterval(advance,2000);}
function stopAuto(){autoPlay=false;document.getElementById('bplay').classList.remove('on');document.getElementById('bplay').innerHTML='&#9654; Auto';clearInterval(autoTimer);}

document.getElementById('bp').onclick=()=>{stopAuto();rewind();};
document.getElementById('bn').onclick=()=>{stopAuto();advance();};
document.getElementById('bplay').onclick=()=>{if(autoPlay)stopAuto();else startAuto();};

document.getElementById('ptl').onclick=(e)=>{
  const dr=GAME.drives[curDrive];if(!dr)return;
  stopAuto();
  const rect=e.currentTarget.getBoundingClientRect();
  const pct=(e.clientX-rect.left)/rect.width;
  curPlay=Math.round(pct*(dr.plays.length-1));
  render();
};

// WP chart click — jump to that play
document.getElementById('wpChart').onclick=(e)=>{
  if(!WP.length)return;
  stopAuto();
  const rect=e.currentTarget.getBoundingClientRect();
  const pct=(e.clientX-rect.left)/rect.width;
  const targetIdx=Math.round(pct*(WP.length-1));
  const targetId=WP[targetIdx]?.playId;
  if(!targetId)return;
  for(let d=0;d<GAME.drives.length;d++){
    for(let p=0;p<GAME.drives[d].plays.length;p++){
      if(GAME.drives[d].plays[p].id===targetId){curDrive=d;curPlay=p;render();return;}
    }
  }
};

// Keyboard shortcuts
document.addEventListener('keydown',(e)=>{
  if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')return;
  switch(e.key){
    case 'ArrowRight':e.preventDefault();stopAuto();advance();break;
    case 'ArrowLeft':e.preventDefault();stopAuto();rewind();break;
    case 'ArrowUp':e.preventDefault();stopAuto();prevDrive();break;
    case 'ArrowDown':e.preventDefault();stopAuto();nextDrive();break;
    case ' ':e.preventDefault();if(autoPlay)stopAuto();else startAuto();break;
  }
});

render();
drawWPChart(-1);
startAuto();
<\/script>
</body></html>`;
}

// --- Dashboard ---
async function fetchScoreboard(dateStr) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?seasontype=3&dates=${dateStr || '2026'}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ESPN ${res.status}`);
  return res.json();
}

function renderCardHtml(g) {
  const isBowl = g.isPostseason;
  const field = isBowl
    ? renderBowlField3D(g.awayTeamKey, g.homeTeamKey, g.bowlName, g.venue)
    : renderField3D(g.homeTeamKey);

  const homeTeam = TEAMS[g.homeTeamKey] || {};
  const awayTeam = TEAMS[g.awayTeamKey] || {};
  const brightenForCard = (primary, alt) => {
    const lum = (c) => {
      if (!c) return 0;
      const h = c.replace('#', '');
      const r = parseInt(h.substring(0,2),16), g = parseInt(h.substring(2,4),16), b = parseInt(h.substring(4,6),16);
      return 0.299*r + 0.587*g + 0.114*b;
    };
    const lighten = (c, factor) => {
      const h = c.replace('#', '');
      const r = Math.min(255, Math.round(parseInt(h.substring(0,2),16) * factor));
      const g = Math.min(255, Math.round(parseInt(h.substring(2,4),16) * factor));
      const b = Math.min(255, Math.round(parseInt(h.substring(4,6),16) * factor));
      return '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
    };
    if (lum(primary) >= 90) return primary;
    if (lum(alt) >= 90) return alt;
    const best = lum(primary) >= lum(alt) ? primary : alt;
    if (!best) return '#BB0000';
    const target = 120;
    const cur = lum(best);
    return cur < 20 ? '#cccccc' : lighten(best, target / cur);
  };
  const homeColor = brightenForCard(homeTeam.color, homeTeam.altColor);
  const awayColor = brightenForCard(awayTeam.color, awayTeam.altColor);

  let wpSvg = '';
  if (g.wpTimeline && g.wpTimeline.length > 1) {
    const W = 240, H = 40;
    const pts = g.wpTimeline.map((w, i) => {
      const x = (i / (g.wpTimeline.length - 1)) * W;
      const y = H - w.homeWP * H;
      return { x, y, wp: w.homeWP };
    });
    const fillPts = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const lastWP = pts[pts.length - 1].wp;
    const winColor = lastWP >= 0.5 ? homeColor : awayColor;
    wpSvg = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="40" style="display:block;margin-top:4px">
      <line x1="0" y1="${H/2}" x2="${W}" y2="${H/2}" stroke="rgba(255,255,255,0.15)" stroke-dasharray="3 3"/>
      <polygon points="0,${H} ${fillPts} ${W},${H}" fill="${winColor}" fill-opacity="0.15"/>
      <polyline points="${fillPts}" fill="none" stroke="${winColor}" stroke-width="2" stroke-opacity="0.7"/>
      <circle cx="${pts[pts.length-1].x.toFixed(1)}" cy="${pts[pts.length-1].y.toFixed(1)}" r="3" fill="${winColor}"/>
    </svg>`;
  }

  const bowlLabel = g.bowlName || '';
  let shortBowl;
  if (bowlLabel.includes('First Round')) {
    const seeds = (g.awaySeed && g.homeSeed) ? `#${g.awaySeed} vs #${g.homeSeed}` : '';
    const site = g.venue ? g.venue
      .replace(/ Stadium| Field| Center| Coliseum| Arena| Memorial/gi, '')
      .replace(/^(DKR-Texas|LaVell Edwards|Neyland|Hard Rock|Ross-Ade|Beaver|Michigan|Ohio|Tiger|Bryant-Denny|Sanford|Darrell K Royal).*$/i, '$1')
      .trim() : '';
    shortBowl = `CFP R1${seeds ? ' \u2014 ' + seeds : ''}${site ? ' \u2014 ' + site : ''}`;
  } else {
    shortBowl = bowlLabel
      .replace(/College Football Playoff (Quarterfinal|Semifinal|National Championship[^)]*) at the /, 'CFP: ')
      .replace(/Presented by AT&T/, '')
      .replace(/Pres\. by Prudential/, '');
  }
  const isFinal = g.status === 'Final';
  const isScheduled = g.status === 'Scheduled';
  const statusText = isFinal ? 'FINAL' : isScheduled ? g.shortDateStr || 'TBD' : g.status;

  return `<div class="card" data-game-id="${g.id}">
    <div class="card-field">${field.svg}</div>
    <div class="card-overlay">
      <div class="card-bowl">${esc(shortBowl)}</div>
      <div class="card-score">
        <span class="team-abbr" style="color:${awayColor}">${esc(g.awayAbbr)}</span>
        <span class="score">${g.awayScore}</span>
        <span class="status-badge">${statusText}</span>
        <span class="score">${g.homeScore}</span>
        <span class="team-abbr" style="color:${homeColor}">${esc(g.homeAbbr)}</span>
      </div>
      ${wpSvg ? `<div class="card-wp">${wpSvg}</div>` : ''}
    </div>
  </div>`;
}

function classifyPlayoffRound(bowlName) {
  if (!bowlName) return 'other';
  if (bowlName.includes('First Round')) return 'first';
  if (bowlName.includes('Quarterfinal')) return 'quarter';
  if (bowlName.includes('Semifinal')) return 'semi';
  if (bowlName.includes('National Championship')) return 'final';
  return 'other';
}

function renderDashboardPage(games, mode, dateLabel, gamePages) {
  const isPlayoff = mode === 'playoff';
  const title = isPlayoff ? 'College Football Playoff' : `Bowl Games \u2014 ${dateLabel}`;
  gamePages = gamePages || {};

  let content;
  if (isPlayoff) {
    const rounds = { first: [], quarter: [], semi: [], final: [] };
    for (const g of games) {
      const round = classifyPlayoffRound(g.bowlName);
      if (rounds[round]) rounds[round].push(g);
    }
    const roundLabels = { first: 'First Round', quarter: 'Quarterfinals', semi: 'Semifinals', final: 'National Championship' };
    const roundGridCols = { first: 4, quarter: 4, semi: 2, final: 1 };
    content = Object.entries(rounds)
      .filter(([, gs]) => gs.length > 0)
      .map(([key, gs]) => {
        const cols = roundGridCols[key];
        const cards = gs.map(g => renderCardHtml(g)).join('\n');
        const maxW = key === 'final' ? 'max-width:420px;margin:0 auto' : key === 'semi' ? 'max-width:900px;margin:0 auto' : '';
        return `<div class="round-section">
          <h2 class="round-label">${roundLabels[key]}</h2>
          <div class="round-grid" style="grid-template-columns:repeat(${Math.min(cols, gs.length)},1fr);${maxW}">${cards}</div>
        </div>`;
      }).join('\n');
  } else {
    content = `<div class="grid-day">${games.map(g => renderCardHtml(g)).join('\n')}</div>`;
  }

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>FIELD \u2014 ${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#111;color:#eee;font-family:system-ui,-apple-system,sans-serif;padding:16px}
h1{text-align:center;font-size:1.4em;margin-bottom:24px;color:#ccc;font-weight:400;letter-spacing:1px}
.grid-day{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px;max-width:1600px;margin:0 auto}
.round-section{max-width:1600px;margin:0 auto 32px}
.round-label{font-size:.85em;color:#888;letter-spacing:2px;text-transform:uppercase;text-align:center;margin-bottom:12px;font-weight:400}
.round-grid{display:grid;gap:16px;max-width:1600px;margin:0 auto}
@media(max-width:900px){.round-grid{grid-template-columns:repeat(2,1fr)!important}}
@media(max-width:500px){.round-grid,.grid-day{grid-template-columns:1fr!important}}
.card{background:#1a1a1a;border-radius:12px;overflow:hidden;border:1px solid #333;cursor:pointer;transition:transform .15s,border-color .15s}
.card:hover{transform:translateY(-2px);border-color:#555}
.card-field{position:relative}
.card-field svg{display:block;width:100%;height:auto}
.card-overlay{padding:8px 12px 10px}
.card-bowl{font-size:.7em;color:#999;letter-spacing:.5px;text-transform:uppercase;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card-score{display:flex;align-items:center;justify-content:center;gap:6px;font-size:1em}
.team-abbr{font-weight:700;min-width:36px;text-align:center}
.score{font-size:1.5em;font-weight:900;min-width:28px;text-align:center}
.status-badge{font-size:.55em;text-transform:uppercase;color:#888;letter-spacing:1px;padding:2px 5px;border:1px solid #444;border-radius:4px}
.card-wp{margin-top:4px}
.detail-overlay{position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:100;display:none;overflow-y:auto}
.detail-overlay.active{display:block}
.detail-close{position:fixed;top:16px;right:16px;z-index:101;background:#333;color:#eee;border:none;border-radius:50%;width:36px;height:36px;font-size:1.2em;cursor:pointer}
.detail-close:hover{background:#555}
.detail-frame{max-width:1200px;margin:0 auto;padding:60px 16px 16px}
.detail-frame iframe{width:100%;height:85vh;border:none;border-radius:8px}
</style></head><body>
<h1>${esc(title)}</h1>
${content}
${Object.entries(gamePages).map(([id, html]) => {
  const encoded = Buffer.from(html).toString('base64');
  return `<script type="text/x-replay" data-replay-id="${id}">${encoded}</script>`;
}).join('\n')}
<div class="detail-overlay" id="detailOverlay">
  <button class="detail-close" id="detailClose">&times;</button>
  <div class="detail-frame"><iframe id="detailFrame" sandbox="allow-scripts"></iframe></div>
</div>
<script>
document.querySelectorAll('.card').forEach(card => {
  card.addEventListener('click', () => {
    const id = card.dataset.gameId;
    const tpl = document.querySelector('script[data-replay-id="' + id + '"]');
    if (tpl) {
      const bytes = Uint8Array.from(atob(tpl.textContent), c => c.charCodeAt(0));
      document.getElementById('detailFrame').srcdoc = new TextDecoder().decode(bytes);
    } else {
      document.getElementById('detailFrame').srcdoc = '<html><body style="background:#111;color:#fff;display:flex;justify-content:center;align-items:center;height:100vh;font-family:system-ui"><div>No replay data for game ' + id + '</div></body></html>';
    }
    document.getElementById('detailOverlay').classList.add('active');
  });
});
document.getElementById('detailClose').addEventListener('click', () => {
  document.getElementById('detailOverlay').classList.remove('active');
  document.getElementById('detailFrame').srcdoc = '';
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.getElementById('detailOverlay').classList.remove('active');
    document.getElementById('detailFrame').srcdoc = '';
  }
});
</script>
</body></html>`;
}

// --- CLI ---
const args = process.argv.slice(2);

if (args[0] === '--dashboard') {
  const { mkdirSync } = await import('fs');
  const outDir = pathJoin(__dir, '..', 'site');
  try { mkdirSync(outDir, { recursive: true }); } catch {}
  const mode = args[1] || 'day';
  const dateArg = args[2] || null;

  console.log(`fetching scoreboard...`);
  const sb = await fetchScoreboard(dateArg ? dateArg.replace(/-/g, '') : '2026');
  const events = sb.events || [];

  let filtered;
  let dateLabel;

  if (mode === 'playoff') {
    filtered = events.filter(e => {
      const note = e.competitions?.[0]?.notes?.[0]?.headline || '';
      return note.includes('College Football Playoff');
    });
    dateLabel = 'College Football Playoff';
  } else {
    const targetDate = dateArg || new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    filtered = events.filter(e => {
      if (!e.date) return false;
      const etDay = new Date(e.date).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      return etDay === targetDate;
    });
    dateLabel = targetDate;
  }

  console.log(`${filtered.length} games for ${mode === 'playoff' ? 'playoff' : dateLabel}`);

  const games = [];
  for (const e of filtered) {
    try {
      const g = await fetchGame(e.id);
      games.push(g);
      console.log(`  ${g.awayAbbr} ${g.awayScore} - ${g.homeAbbr} ${g.homeScore} (${g.bowlName || 'regular'})`);
    } catch (err) {
      console.error(`  skipped ${e.id}: ${err.message}`);
    }
  }

  const gamePages = {};
  for (const g of games) {
    if (g.drives && g.drives.length > 0) {
      console.log(`  building replay for ${g.awayAbbr} vs ${g.homeAbbr}...`);
      gamePages[g.id] = renderGamePage(g);
    }
  }
  console.log(`${Object.keys(gamePages).length} replays embedded`);

  const html = renderDashboardPage(games, mode, dateLabel, gamePages);
  const outPath = pathJoin(outDir, `field-dashboard.html`);
  writeFileSync(outPath, html);
  console.log(`wrote ${outPath} (${(html.length / 1024).toFixed(1)} KB, ${games.length} games)`);

} else if (args[0] === '--game') {
  const { mkdirSync } = await import('fs');
  const outDir = pathJoin(__dir, '..', 'site');
  try { mkdirSync(outDir, { recursive: true }); } catch {}
  const gameId = args[1];
  if (!gameId) { console.error('usage: --game <espn-game-id>'); process.exit(1); }
  console.log(`fetching ESPN game ${gameId}...`);
  const game = await fetchGame(gameId);
  console.log(`${game.awayAbbr} at ${game.homeAbbr} — ${game.status}`);
  console.log(`home: ${game.homeTeamKey} (${TEAMS[game.homeTeamKey] ? 'found' : 'NOT FOUND'})`);
  console.log(`away: ${game.awayTeamKey} (${TEAMS[game.awayTeamKey] ? 'found' : 'NOT FOUND'})`);
  console.log(`drives: ${game.drives.length}, total plays: ${game.drives.reduce((s,d)=>s+d.plays.length,0)}`);
  const html = renderGamePage(game);
  const outPath = pathJoin(outDir, 'field-game.html');
  writeFileSync(outPath, html);
  console.log(`wrote ${outPath} (${(html.length / 1024).toFixed(1)} KB)`);
} else if (args[0] === '--play') {
  const { mkdirSync } = await import('fs');
  const outDir = pathJoin(__dir, '..', 'site');
  try { mkdirSync(outDir, { recursive: true }); } catch {}
  const play = demoPlay();
  const teamKey = args[1] || 'ohio-state';
  const html = renderPlayAnimation(teamKey, play);
  const outPath = pathJoin(outDir, 'field-play.html');
  writeFileSync(outPath, html);
  console.log(`wrote ${outPath} (${(html.length / 1024).toFixed(1)} KB, ${play.frames.length} frames @ ${play.fps} fps)`);
} else if (args[0] === '--viewer' || args.length === 0) {
  const outPath = pathJoin(__dir, '..', 'site', 'field-viewer.html');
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
