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

// --- 3D perspective field ---
// Renders the field from an elevated camera angle with goal posts, depth shading,
// and 3D player markers (ellipsoid shadows + raised dots).
function renderField3D(teamKey, options = {}) {
  const team = teamKey ? TEAMS[teamKey] : null;
  const fieldColor = team?.fieldColor || '#2E7D32';
  const endZoneColor = team?.color || '#1B5E20';
  const endZoneTextColor = team?.altColor || '#FFFFFF';
  const endZoneText = team?.endZoneText || '';
  const title = team ? `${team.school} — ${team.stadium}` : 'NCAA Football Field';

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

  // Sky/stadium background gradient
  add(`<rect width="${W}" height="${H}" fill="#0a0e14"/>`);
  // Stadium bowl silhouette (curved arc behind the field)
  add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 80}" ry="80" fill="#16191f"/>`);
  add(`<ellipse cx="${CX}" cy="${FAR_Y - 10}" rx="${FAR_W / 2 + 40}" ry="50" fill="#1c2028"/>`);

  // Helper: polygon from four field corners
  function fieldQuad(x0, y0, x1, y1, fill, opacity = 1) {
    const a = proj(x0, y0), b = proj(x1, y0), c = proj(x1, y1), d = proj(x0, y1);
    add(`<polygon points="${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}" fill="${fill}" opacity="${opacity}"/>`);
  }

  // Left end zone
  fieldQuad(0, 0, END_ZONE, FIELD_WIDTH, endZoneColor);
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
  // Right end zone
  fieldQuad(END_ZONE + FIELD_LENGTH, 0, TOTAL_LENGTH, FIELD_WIDTH, endZoneColor);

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

  // End zone text (perspective-distorted)
  if (endZoneText) {
    // Left end zone
    const lMid = proj(END_ZONE / 2, FIELD_WIDTH / 2);
    const lScale = 1 - (END_ZONE / 2 / TOTAL_LENGTH) * 0.3;
    const lFontSize = Math.min(28 * lScale, 28);
    add(`<text x="${lMid.x}" y="${lMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${lFontSize.toFixed(1)}" fill="${endZoneTextColor}" fill-opacity="0.9" letter-spacing="3">${esc(endZoneText)}</text>`);

    // Right end zone
    const rMid = proj(END_ZONE + FIELD_LENGTH + END_ZONE / 2, FIELD_WIDTH / 2);
    const rScale = 1 - ((END_ZONE + FIELD_LENGTH + END_ZONE / 2) / TOTAL_LENGTH) * 0.3;
    const rFontSize = Math.min(18 * rScale, 18);
    add(`<text x="${rMid.x}" y="${rMid.y}" text-anchor="middle" dominant-baseline="central" font-family="Impact,sans-serif" font-weight="900" font-size="${rFontSize.toFixed(1)}" fill="${endZoneTextColor}" fill-opacity="0.7" letter-spacing="2">${esc(endZoneText)}</text>`);
  }

  // Midfield marker
  const midP = proj(END_ZONE + 50, FIELD_WIDTH / 2);
  const midScale = 1 - ((END_ZONE + 50) / TOTAL_LENGTH) * 0.3;
  if (team) {
    add(`<ellipse cx="${midP.x}" cy="${midP.y}" rx="${22 * midScale}" ry="${15 * midScale}" fill="${team.color}" fill-opacity="0.3" stroke="${team.altColor}" stroke-width="1.5"/>`);
    add(`<text x="${midP.x}" y="${midP.y}" text-anchor="middle" dominant-baseline="central" font-family="Arial Black,sans-serif" font-weight="900" font-size="${(14 * midScale).toFixed(1)}" fill="${team.altColor}">${esc(team.abbreviation)}</text>`);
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

  // Title
  add(`<text x="${CX}" y="30" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" fill="#aaa">${esc(title)}</text>`);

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

  // 3D formation demo (full width, top)
  const demo3D = renderField3D('ohio-state');
  const demo3DSvg = addPlayerMarkers3D(demo3D.svg, demoFormation(), demo3D.proj, '#BB0000', '#00274C');
  html += `<div class="card" style="grid-column: 1 / -1;">${demo3DSvg}<div class="meta"><strong>3D Perspective</strong> — Shotgun Spread vs 4-3 Defense at the 25-yard line (Ohio State field)</div></div>\n`;

  // 3D fields for a few teams
  for (const k of ['michigan', 'boise-state', 'lsu']) {
    const f3d = renderField3D(k);
    html += `<div class="card">${f3d.svg}<div class="meta"><strong>${TEAMS[k].school}</strong> — 3D perspective</div></div>\n`;
  }

  // 2D formation demo
  const demoField = renderField('ohio-state');
  const demoPlayers = demoFormation();
  const demoSvg = addPlayerMarkers(demoField, demoPlayers, '#BB0000', '#00274C');
  html += `<div class="card" style="grid-column: 1 / -1;">${demoSvg}<div class="meta"><strong>2D Top-Down</strong> — Shotgun Spread vs 4-3 Defense at the 25-yard line (Ohio State field)</div></div>\n`;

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
