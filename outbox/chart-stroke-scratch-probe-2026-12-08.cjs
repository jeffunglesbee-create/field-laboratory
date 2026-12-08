// What a canvas does with a CSS custom property in a uPlot stroke (2026-12-08).
//
// Premise (client CC-CMD-2026-12-08-chart-stroke-var-unresolved, section 2): a
// uPlot series given `stroke: 'var(--c-nba,#f97316)'` draws in the intended
// colour. The one command that could refute it: render the chart, wait for
// uPlot's queued commit, read the line's pixels.
//
// This is the FIRST measurement, kept as evidence. The CC-CMD's Task 0 replaces
// it with a probe that bundles the client's real src/utils/chart.js and takes
// the colors arrays from the call sites themselves; this one builds the uPlot
// options by hand, so it shows what uPlot and a canvas do with the strings and
// nothing about what the page's own module does.
//
// Void-run guard (Rule 90's corollary): the literal-colour control must read
// its own colour, or the run says VOID and exits 2. The first version of this
// script read 0 opaque pixels in all four rows, the control included, because
// uPlot commits its draw in a microtask after construction; the wait below is
// the repair, and the control is what showed it was needed.
//
//   node chart-stroke-scratch-probe-2026-12-08.cjs [path to a jubilant-bassoon checkout with node_modules]
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const CLIENT = path.resolve(process.argv[2] || '/home/user/jubilant-bassoon');
const dist = path.join(CLIENT, 'node_modules', 'uplot', 'dist');
const js = fs.readFileSync(path.join(dist, 'uPlot.iife.min.js'), 'utf8');
const css = fs.readFileSync(path.join(dist, 'uPlot.min.css'), 'utf8');
const uplotVersion = JSON.parse(fs.readFileSync(path.join(CLIENT, 'node_modules', 'uplot', 'package.json'), 'utf8')).version;

(async () => {
  // A project that pins its own Playwright needs the preinstalled browser by path: CHROMIUM_PATH=/opt/pw-browsers/chromium
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
  await page.setContent(`<html><head><style>${css}
    :root{--c-nba:#f97316;--live:#ff3b3b;--white:#f2f2f2}
    body{background:#0b0b0b;margin:0}
    .box{width:200px;height:40px;margin:6px}</style></head>
    <body><div class="box" id="a"></div><div class="box" id="b"></div><div class="box" id="c"></div><div class="box" id="d"></div></body></html>`);
  await page.addScriptTag({ content: js });

  // The canvas API alone: does an unparseable colour assignment leave the old value?
  const api = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const out = {};
    for (const v of ['var(--c-nba)', 'var(--missing,#f97316)', 'var(--missing)', '#abcdef']) {
      ctx.strokeStyle = '#123456';
      ctx.strokeStyle = v;
      out[v] = ctx.strokeStyle;
    }
    return out;
  });

  await page.evaluate(() => {
    const mk = (id, stroke) => {
      new uPlot({
        width: 200, height: 40, padding: [4, 4, 4, 4], legend: { show: false }, cursor: { show: false },
        scales: { x: { time: false }, y: { range: () => [0, 1] } },
        axes: [{ show: false }, { show: false }],
        series: [{}, { label: id, stroke, width: 3, points: { show: false } }],
      }, [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [0.1, 0.9, 0.1, 0.9, 0.1, 0.9, 0.1, 0.9, 0.1, 0.9]], document.getElementById(id));
    };
    mk('a', 'var(--c-nba,#f97316)');                                                     // field.js:7347, verbatim
    mk('b', 'var(--c-live)');                                                            // field.js:28941, verbatim
    mk('c', '#f97316');                                                                  // control: a literal
    mk('d', getComputedStyle(document.documentElement).getPropertyValue('--c-nba').trim()); // control: the token read first
  });
  await page.waitForTimeout(400); // uPlot commits in a queued microtask

  const rows = await page.evaluate(() => ['a', 'b', 'c', 'd'].map((id) => {
    const cv = document.getElementById(id).querySelector('canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Map();
    let opaque = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 250) continue;
      opaque++;
      const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2];
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    return { id, canvas: cv.width + 'x' + cv.height, opaque, top: [...seen.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2) };
  }));
  const ua = await page.evaluate(() => navigator.userAgent);
  await browser.close();

  const names = { a: "var(--c-nba,#f97316)  (field.js:7347 as written)", b: "var(--c-live)         (field.js:28941 as written)", c: "#f97316               (control: a literal)", d: "token read first      (control: what chart.js token() does)" };
  console.log(`engine ${ua.match(/HeadlessChrome\/[\d.]+/)?.[0] || ua}; uPlot ${uplotVersion}; client ${CLIENT}`);
  console.log('canvas API, strokeStyle after "#123456" then the value:');
  for (const [k, v] of Object.entries(api)) console.log(`  ${k.padEnd(24)} -> ${v}`);
  console.log('uPlot, one 200x40 chart per row, line width 3, opaque pixels (alpha >= 250):');
  for (const r of rows) console.log(`  ${names[r.id]}  ${String(r.opaque).padStart(4)}  ${r.top.map(([k, n]) => `${n} x (${k})`).join(', ')}`);

  const control = rows.find((r) => r.id === 'c');
  const controlRead = control.opaque > 0 && control.top[0][0] === '249,115,22';
  console.log(`checked ${rows.length} of ${rows.length} rows; positive control read: ${controlRead ? 'yes' : 'NO'}`);
  if (!controlRead) { console.log('VOID: the literal-colour control did not read its colour, so no other row means anything'); process.exit(2); }
  const black = rows.filter((r) => r.id === 'a' || r.id === 'b').every((r) => r.top.length === 1 && r.top[0][0] === '0,0,0');
  console.log(black ? 'RESULT  both var() strokes draw in the canvas default, (0,0,0); the two controls draw (249,115,22)' : 'RESULT  the var() strokes are not both black; read the rows above');
  process.exit(black ? 0 : 1);
})();
