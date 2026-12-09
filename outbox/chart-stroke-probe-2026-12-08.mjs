#!/usr/bin/env node
// The chart-stroke probe: does the client's own chart module draw the colour its call sites ask for?
//
// Task 0 of jubilant-bassoon docs/CC-CMD-2026-12-08-chart-stroke-var-unresolved.md. LAB-FIRST-A: the proof lives here, not in the client.
//
// WHAT IT DOES. It bundles the REAL src/utils/chart.js of a client checkout with THAT checkout's own esbuild, mounts it in a page whose :root defines the
// product's tokens (--white and --c-nba, read from the client's index.html, not retyped), and calls fieldChart through the real module:
//   - once for each fieldChart call site in the client's src/legacy/field.js, with that site's own `colors` array COPIED FROM THE SOURCE by this script
//     (comments blanked with the client's own lexer, scripts/lib/js-comments.mjs; a site it cannot read is NOT JUDGED, never skipped);
//   - once for each of twelve enumerated input/output pairs (the CC-CMD's Task 1 list, Rule 89);
//   - twice for two controls: a literal #f97316 and a literal #000000, which must read their own colours or the run is VOID.
// It reads the canvas's pixels once uPlot's queued draw has committed and judges the line's dominant colour against what the page's own token resolves
// to or, where nothing resolves, the module default (--white). With --served it also fetches the DEPLOYED page and counts the two call-site strings.
//
//   node outbox/chart-stroke-probe-2026-12-08.mjs --self-test                       the probe's own logic on designed inputs; no browser, no client
//   node outbox/chart-stroke-probe-2026-12-08.mjs --client <checkout> [--served <url>] [--expect-sw <version>] [--no-log] [--out-dir outbox]
//
// Exit 0 PASS, 1 FAIL, 2 VOID or NOT JUDGED or bad input. The log is also written to <out-dir>/chart-stroke-probe-<UTC>.txt and ends with the bare verdict.
//
// PREMISES (Rule 100), each with the one command that tried to refute it:
//   1. "A canvas resolves var(--x) in a strokeStyle."  Refuted 2026-12-08 by the scratch probe (field-laboratory outbox/chart-stroke-scratch-probe-2026-12-08.cjs,
//      two engines): a var() stroke drew (0,0,0). THIS probe re-asks it through the page's own module, which the scratch probe did not use.
//   2. "The probe's tokens are the product's."  They are read from the client's index.html and printed with their line numbers.
//   3. "The probe can see a colour."  Controls C0 (literal orange) and C1 (literal black) must each read their own colour; otherwise the run says VOID.
//   4. "The two call sites in the source are the ones this probe judges."  The scan prints every fieldChart call it found with its line; the coverage line says
//      N of N, where N is the scan's count, and a call it cannot read makes the run NOT JUDGED.
//   5. "The served page carries what the source carries."  The served-page counts have their own control (the --c-nba call site must match at least once) and,
//      with --expect-sw, must be the version the deploy was meant to ship, or the counts are NOT JUDGED.
//
// NOT COVERED (printed in every log, Rule 91): WebKit and Firefox (one engine, Chromium); the product card behind the line; a fieldChart caller outside
// src/legacy/field.js (the scan reads that one file); fieldChart's setData update path (a chart already mounted keeps the stroke it was mounted with).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---------------------------------------------------------------- constants (what the instrument counts as a line pixel, and as the same colour)

export const ALPHA_MIN = 128;            // a canvas pixel is "line" when its alpha is at least this
export const TOLERANCE = 3;              // per channel: antialiased pixels of one stroke differ by a unit or two after un-premultiplying
export const MIN_LINE_PIXELS = 20;       // fewer than this and the row is VOID: a blank canvas cannot be judged
export const MIN_DOMINANT_SHARE = 0.6;   // the expected colour must be at least this share of the line
export const SERVED_URL = 'https://jubilant-bassoon.jeffunglesbee.workers.dev/';
export const CONTROLS = [
  { id: 'C0', label: 'a literal #f97316', css: '#f97316', rgb: [249, 115, 22] },
  { id: 'C1', label: 'a literal #000000', css: '#000000', rgb: [0, 0, 0] },
];

// ---------------------------------------------------------------- reading source text (pure)

/** Index of the bracket that closes the one at `open`, skipping strings, template literals and comments; -1 when it never closes. */
export function matchClose(src, open) {
  const closer = { '(': ')', '[': ']', '{': '}' };
  const stack = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); if (e < 0) return -1; i = e; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) return -1; i = e + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); if (i < 0) return -1; continue; }
    if (closer[c]) { stack.push(closer[c]); continue; }
    if (c === ')' || c === ']' || c === '}') {
      if (stack.pop() !== c) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function skipString(src, i) {
  const q = src[i];
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === q) return j;
    if (q !== '`' && src[j] === '\n') return -1;
  }
  return -1;
}

/** `text` split on the commas at depth 0 (strings, template literals and comments skipped), each part trimmed; a trailing empty part is dropped; null on an unterminated string. */
export function splitTopLevel(text) {
  const parts = [];
  let depth = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') { const e = text.indexOf('\n', i); if (e < 0) break; i = e; continue; }
    if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); if (e < 0) return null; i = e + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { i = skipString(text, i); if (i < 0) return null; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) { parts.push(text.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(text.slice(start).trim());
  if (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

/** ['a', "b"] as an array of strings; null for anything that is not an array of PLAIN string literals (no escape, no ${, no template). */
export function parseStringArray(text) {
  const t = text.trim();
  if (t[0] !== '[' || t[t.length - 1] !== ']') return null;
  const parts = splitTopLevel(t.slice(1, -1));
  if (!parts) return null;
  const out = [];
  for (const p of parts) {
    const m = /^(['"])([^\\\n$'"]*)\1$/.exec(p);
    if (!m) return null;
    out.push(m[2]);
  }
  return out;
}

function colorsOfOptions(text) {
  const t = text.trim();
  if (t[0] !== '{' || t[t.length - 1] !== '}') return { unread: 'the options argument is not an object literal' };
  const props = splitTopLevel(t.slice(1, -1));
  if (!props) return { unread: 'the options object has an unterminated string' };
  let found = null;
  for (const p of props) {
    if (p.startsWith('...')) return { unread: 'the options object spreads another object, which may carry colors' };
    if (p.startsWith('[')) return { unread: 'the options object has a computed key, which may be colors' };
    if (/^colors\s*(,|$)/.test(p) && !/^colors\s*:/.test(p)) return { unread: 'colors is a shorthand property: its value is a variable' };
    const m = /^(?:colors|'colors'|"colors")\s*:\s*([\s\S]*)$/.exec(p);
    if (m) { if (found !== null) return { unread: 'colors is given twice' }; found = m[1]; }
  }
  if (found === null) return { colors: null };
  const arr = parseStringArray(found);
  if (!arr) return { unread: 'colors is not an array of plain string literals' };
  return { colors: arr };
}

/**
 * Every call of fieldChart in `src` (comments already blanked), with the `colors` of its options object.
 * { line, read: true, colors: null | string[] }   or   { line, read: false, reason }   (a call this reader cannot read is reported, never skipped).
 */
export function findCallSites(src) {
  const sites = [];
  const re = /\bfieldChart\s*\(/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (/function\s+$/.test(src.slice(Math.max(0, m.index - 16), m.index))) continue;   // the definition is not a call
    const open = m.index + m[0].length - 1;
    const line = src.slice(0, m.index).split('\n').length;
    const close = matchClose(src, open);
    if (close < 0) { sites.push({ line, read: false, reason: 'the call never closes' }); continue; }
    const args = splitTopLevel(src.slice(open + 1, close));
    if (!args) { sites.push({ line, read: false, reason: 'an argument has an unterminated string' }); continue; }
    if (args.length < 3) { sites.push({ line, read: true, colors: null, note: 'no options argument' }); continue; }
    const r = colorsOfOptions(args[2]);
    sites.push(r.unread ? { line, read: false, reason: r.unread } : { line, read: true, colors: r.colors });
  }
  return sites;
}

/** `src` with each [start,end) range replaced by spaces, newlines kept, so offsets and line numbers do not move. */
export function blankRanges(src, ranges) {
  let out = '', p = 0;
  for (const [a, b] of ranges) {
    out += src.slice(p, a) + src.slice(a, b).replace(/[^\n\r]/g, ' ');
    p = b;
  }
  return out + src.slice(p);
}

// ---------------------------------------------------------------- what the line should be (pure): the CC-CMD's own specification

/**
 * The colour a stroke entry should draw, as CSS, given the page's tokens.
 * `readToken(name)` returns the page's computed value ('' when the page does not define it); `ink` is the page's --white.
 *   a literal colour              -> itself, unchanged
 *   nothing, null or ''           -> the module default (ink)
 *   var(--name) / var(--name, f)  -> the page's token if it resolves, else the written fallback, else the module default
 *   a var( string it cannot parse -> the module default, never the raw string
 */
export function expectedColor(entry, readToken, ink) {
  if (entry === undefined || entry === null || entry === '') return { css: ink, why: 'no colour is given: the module default (--white)' };
  const m = /^var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([\s\S]*?)\s*)?\)$/.exec(entry);
  if (m) {
    const t = (readToken(m[1]) || '').trim();
    if (t) return { css: t, why: `the page's own ${m[1]}` };
    if (m[2]) return { css: m[2], why: `${m[1]} does not resolve on the page: the written fallback` };
    return { css: ink, why: `${m[1]} does not resolve on the page and no fallback is written: the module default (--white)` };
  }
  if (/^var\(/.test(entry)) return { css: ink, why: 'a var( string that cannot be parsed: the module default (--white), never the raw string' };
  return { css: entry, why: 'a literal colour, unchanged' };
}

// ---------------------------------------------------------------- judging a reading (pure)

const within = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const fmtRgb = (a) => `(${a.join(',')})`;
const pct = (x) => `${Math.round(x * 100)}%`;

/**
 * reading: { canvas: 'WxH' | null, n: line pixels, colors: [['r,g,b', count], ...] sorted by count, descending }
 * expectedRgb: [r,g,b] or null when the expected CSS was not a colour.
 */
export function judgeLine(reading, expectedRgb) {
  if (!reading || !reading.canvas) return { verdict: 'VOID', why: 'no canvas was drawn' };
  if (reading.n < MIN_LINE_PIXELS) return { verdict: 'VOID', why: `only ${reading.n} line pixels, under the minimum ${MIN_LINE_PIXELS}` };
  const got = reading.colors[0][0].split(',').map(Number);
  let near = 0;
  for (const [k, c] of reading.colors) if (within(k.split(',').map(Number), got, TOLERANCE)) near += c;
  const share = near / reading.n;
  if (!expectedRgb) return { verdict: 'VOID', why: 'the expected colour is not a colour the canvas can parse', got, share };
  if (!within(got, expectedRgb, TOLERANCE)) return { verdict: 'FAIL', why: 'the line is not the expected colour', got, share };
  if (share < MIN_DOMINANT_SHARE) return { verdict: 'FAIL', why: `the expected colour is only ${pct(share)} of the line`, got, share };
  return { verdict: 'PASS', got, share };
}

// ---------------------------------------------------------------- the served page (pure)

export const SERVED_PATTERNS = {
  // esbuild prints double quotes and the source has single, so both are accepted; spacing around the colon and the brackets is free.
  live: /colors\s*:\s*\[\s*["']var\(--c-live\)["']\s*\]/g,
  nba: /colors\s*:\s*\[\s*["']var\(--c-nba,\s*#f97316\)["']\s*\]/g,
  sw: /SW_VERSION\s*=\s*["'](\d{4}-\d{2}-\d{2}[a-z]?)["']/g,
};

export function servedCounts(text) {
  const count = (re) => (text.match(new RegExp(re.source, 'g')) || []).length;
  const sws = [...text.matchAll(new RegExp(SERVED_PATTERNS.sw.source, 'g'))].map((m) => m[1]);
  return { live: count(SERVED_PATTERNS.live), nba: count(SERVED_PATTERNS.nba), sw: sws[0] || null, swDistinct: [...new Set(sws)] };
}

export function judgeServed(c, { expectSw = '' } = {}) {
  if (c.nba < 1) return { state: 'NOT JUDGED', why: `the control pattern (colors:[var(--c-nba,#f97316)]) matched ${c.nba} times, so a count of the other pattern cannot be trusted` };
  if (expectSw && c.sw !== expectSw) return { state: 'NOT JUDGED', why: `the served page carries SW_VERSION ${c.sw}, not the expected ${expectSw}: the deploy has not reached it` };
  if (c.live === 0) return { state: 'PASS' };
  return { state: 'FAIL', why: `the served page still carries ${c.live} colors:[var(--c-live)] call site${c.live === 1 ? '' : 's'}` };
}

// ---------------------------------------------------------------- the verdict (pure)

/**
 * controls: [{ ok, why }], sites: [{ read, judge }], pairs: [{ judge }], served: null | { state }.
 * Order matters: an instrument that cannot see a colour says VOID before any row is read; a scan that found nothing, or could not read a call, is NOT JUDGED.
 */
export function composeVerdict({ controls, sites, pairs, served }) {
  const badControl = controls.find((c) => !c.ok);
  if (badControl) return { word: 'VOID', exit: 2, reason: `control ${badControl.id} did not read its own colour (${badControl.why}), so no other row means anything` };
  if (sites.length === 0) return { word: 'NOT JUDGED', exit: 2, reason: 'the scan found no fieldChart call site, so there is nothing to judge' };
  const unread = sites.filter((s) => !s.read);
  if (unread.length) return { word: 'NOT JUDGED', exit: 2, reason: `${unread.length} call site${unread.length === 1 ? '' : 's'} could not be read: ${unread.map((s) => `line ${s.line} (${s.reason})`).join('; ')}` };
  const voidRow = [...sites, ...pairs].find((r) => r.judge && r.judge.verdict === 'VOID');
  if (voidRow) return { word: 'NOT JUDGED', exit: 2, reason: `row ${voidRow.id} could not be judged: ${voidRow.judge.why}` };
  if (served && served.state === 'NOT JUDGED') return { word: 'NOT JUDGED', exit: 2, reason: `the served page: ${served.why}` };
  const failed = [...sites, ...pairs].filter((r) => r.judge.verdict === 'FAIL').map((r) => r.id);
  if (served && served.state === 'FAIL') failed.push('served page');
  if (failed.length) return { word: 'FAIL', exit: 1, reason: `failing rows: ${failed.join(', ')}` };
  return { word: 'PASS', exit: 0, reason: 'every call site, every pair and the served page read as expected' };
}

// ---------------------------------------------------------------- the enumerated pairs (the CC-CMD's Task 1 list; Rule 89)

// group: which page the row is mounted in. 'tok' is the product's tokens; 'green' has --c-nba:#00ff00; 'unset' has no --c-nba; 'detached' is 'tok' with
// getComputedStyle throwing for the root element (a detached document). `want` is CSS: the colour the line must be. INK is the page's --white.
const INK = '@ink';
export const PAIRS = [
  { id: 'P1', group: 'tok', colors: ['var(--c-nba,#f97316)'], want: '#f97316', note: 'a token that resolves' },
  { id: 'P2', group: 'green', colors: ['var(--c-nba,#f97316)'], want: '#00ff00', note: 'the token, not the fallback' },
  { id: 'P3', group: 'unset', colors: ['var(--c-nba,#f97316)'], want: '#f97316', note: 'the token unset: the written fallback' },
  { id: 'P4', group: 'unset', colors: ['var(--c-live)'], want: INK, note: 'unset and no fallback: the module default' },
  { id: 'P5', group: 'tok', colors: ['#abcdef'], want: '#abcdef', note: 'a literal passes unchanged' },
  { id: 'P6', group: 'tok', colors: ['rgb(1,2,3)'], want: 'rgb(1,2,3)', note: 'a literal passes unchanged' },
  { id: 'P7', group: 'tok', colors: [''], want: INK, note: 'the empty string: the module default' },
  { id: 'P8', group: 'tok', colors: [{ undef: true }], want: INK, note: 'undefined: the module default' },
  { id: 'P9', group: 'tok', omit: true, want: INK, note: 'no colors option: the module default' },
  { id: 'P10', group: 'tok', colors: ['var(--c-nba'], want: INK, note: 'a var( string that cannot be parsed: the module default, never the raw string' },
  { id: 'P11', group: 'detached', colors: ['var(--c-nba,#f97316)'], want: '#f97316', note: 'a detached document gives the written fallback' },
  { id: 'P12', group: 'detached', colors: ['var(--c-live)'], want: '#f2f2f2', note: 'a detached document, no fallback: the module\'s own literal ink' },
];
const showColors = (p) => (p.omit ? '(no colors option)' : JSON.stringify(p.colors.map((c) => (c && c.undef ? '@undefined' : c))));

// ---------------------------------------------------------------- the page-side helpers (run in the browser)

const PAGE_JS = String.raw`
window.__probe = {
  mount(id, spec) {
    const host = document.getElementById('rows');
    const el = document.createElement('div');
    el.id = id; el.className = 'box'; host.appendChild(el);
    const data = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [0.1, 0.9, 0.1, 0.9, 0.1, 0.9, 0.1, 0.9, 0.1, 0.9]];
    const opts = { height: 40, range: [0, 1], labels: ['probe'] };
    if (!spec.omit) opts.colors = spec.colors.map(function (c) { return c && c.undef ? undefined : c; });
    return !!window.__ChartMod.fieldChart(el, data, opts);
  },
  read(id) {
    const el = document.getElementById(id);
    const cv = el && el.querySelector('canvas');
    if (!cv) return { canvas: null, n: 0, any: 0, colors: [] };
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Map();
    let n = 0, any = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 0) any++;
      if (d[i + 3] < __ALPHA_MIN__) continue;
      n++;
      const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2];
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    return { canvas: cv.width + 'x' + cv.height, n: n, any: any, colors: Array.from(seen.entries()).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 64) };
  },
  // A canvas ignores a colour it cannot parse and keeps the previous value: the very failure this probe measures. So the expected colour is read twice,
  // from two different starting values; if the assignment was ignored the two reads differ (each is its own starting value), and the answer is null.
  normalize(css) {
    const ctx = document.createElement('canvas').getContext('2d');
    const once = function (start) { ctx.fillStyle = start; ctx.fillStyle = css; return ctx.fillStyle; };
    if (once('#010203') !== once('#040506')) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const p = ctx.getImageData(0, 0, 1, 1).data;
    return [p[0], p[1], p[2]];
  },
  token(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); },
  detach() {
    const orig = window.getComputedStyle;
    window.getComputedStyle = function (el) {
      if (el === document.documentElement) throw new Error('detached document');
      return orig.apply(window, arguments);
    };
  },
};
`.replace('__ALPHA_MIN__', String(ALPHA_MIN));

// ---------------------------------------------------------------- the self-test (no browser, no client)

function selfTest() {
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `   ${detail}`}`); };
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // the two real call-site shapes, verbatim from src/legacy/field.js on 2026-12-09 (7346 and 28939)
  const EPA = "fieldChart(_chartEl,[_epaPts.map((_,i)=>i),_epaPts],{\n            height:34, range:[-3,7], colors:['var(--c-nba,#f97316)'],\n            labels:['expected points'],\n          });";
  const WP = "fieldChart(_wpEl,\n                [_wpEvents.map((_, i) => i), _wpEvents.map(e => e.data.homeWP)],\n                { height: 28, range: [0, 1], colors: ['var(--c-live)'],\n                  labels: ['home win probability'] });";
  let s = findCallSites(EPA);
  check('scan: the EPA call site reads as one site with its colors', s.length === 1 && s[0].read && eq(s[0].colors, ['var(--c-nba,#f97316)']) && s[0].line === 1, JSON.stringify(s));
  s = findCallSites(WP);
  check('scan: the win-probability call site reads (arrow functions and a multi-line argument list)', s.length === 1 && s[0].read && eq(s[0].colors, ['var(--c-live)']), JSON.stringify(s));
  s = findCallSites('x;\n\n' + EPA + '\nmore;\n' + WP);
  check('scan: two sites are two sites, with their own lines (3, and 8 because the first call spans four lines)', s.length === 2 && s[0].line === 3 && s[1].line === 8 && s[1].read, JSON.stringify(s));
  s = findCallSites("fieldChart(_wpEl, [[1],[2]], { height: 28, range: [0, 1],\n labels: ['x'] });");
  check('scan: a call with no colors option is read as colors null (the module default)', s.length === 1 && s[0].read && s[0].colors === null, JSON.stringify(s));
  s = findCallSites('fieldChart (el, d, { colors : [ "var(--x)" , \'#fff\' ] })');
  check('scan: double quotes, a space before the paren, spaces around the colon: both entries read', s.length === 1 && eq(s[0].colors, ['var(--x)', '#fff']), JSON.stringify(s));
  s = findCallSites("fieldChart(a, [x.map(v => ')')], { colors: ['red'] })");
  check('scan: a paren inside a string does not end the call', s.length === 1 && eq(s[0].colors, ['red']), JSON.stringify(s));
  s = findCallSites('fieldChart(el, data, myOpts)');
  check('scan: an options VARIABLE is UNREAD, not "no colors"', s.length === 1 && !s[0].read && /not an object literal/.test(s[0].reason), JSON.stringify(s));
  s = findCallSites('fieldChart(el, data, { colors: someColors })');
  check('scan: colors given by a variable is UNREAD', s.length === 1 && !s[0].read && /plain string literals/.test(s[0].reason), JSON.stringify(s));
  s = findCallSites('fieldChart(el, data, { ...base, height: 3 })');
  check('scan: a spread is UNREAD (it may carry colors)', s.length === 1 && !s[0].read && /spreads/.test(s[0].reason), JSON.stringify(s));
  s = findCallSites('fieldChart(el, data, { colors })');
  check('scan: shorthand colors is UNREAD', s.length === 1 && !s[0].read && /shorthand/.test(s[0].reason), JSON.stringify(s));
  s = findCallSites("fieldChart(el, data, { colors: [`var(--x)`] })");
  check('scan: a template-literal color is UNREAD', s.length === 1 && !s[0].read, JSON.stringify(s));
  s = findCallSites('fieldChart(el, data');
  check('scan: a call that never closes is UNREAD', s.length === 1 && !s[0].read && /never closes/.test(s[0].reason), JSON.stringify(s));
  s = findCallSites("import { fieldChart, destroyChart } from '../utils/chart.js';\nexport function fieldChart(el, data, opts = {}) {}\nconst o = { fieldChart, destroyChart };\n// so fieldChart takes its setData path\n");
  check('scan: an import, a definition, a registration and a prose mention are not calls', s.length === 0, JSON.stringify(s));
  const twoLines = "// fieldChart(a, b, { colors: ['red'] })\nfieldChart(a, b, { colors: ['blue'] })";
  s = findCallSites(blankRanges(twoLines, [[0, twoLines.indexOf('\n')]]));
  check('scan: a commented-out call, blanked by range, is not counted; line numbers do not move', s.length === 1 && s[0].line === 2 && eq(s[0].colors, ['blue']), JSON.stringify(s));
  check('blank: newlines survive, other characters become spaces', blankRanges('a/* x\ny */b', [[1, 10]]) === 'a    \n    b', JSON.stringify(blankRanges('a/* x\ny */b', [[1, 10]])));

  // expectedColor: the specification's own pairs
  const tok = (t) => (n) => t[n] || '';
  const INKV = '#f2f2fa';
  const ex = (e, t) => expectedColor(e, tok(t), INKV).css;
  check('expected: var(--c-nba,#f97316) with --c-nba:#f97316 is #f97316', ex('var(--c-nba,#f97316)', { '--c-nba': '#f97316' }) === '#f97316');
  check('expected: the same with --c-nba:#00ff00 is the TOKEN, #00ff00', ex('var(--c-nba,#f97316)', { '--c-nba': '#00ff00' }) === '#00ff00');
  check('expected: the same with --c-nba unset is the fallback #f97316', ex('var(--c-nba,#f97316)', {}) === '#f97316');
  check('expected: var(--c-live) unset with no fallback is the module default', ex('var(--c-live)', {}) === INKV);
  check('expected: literals pass unchanged', ex('#abcdef', {}) === '#abcdef' && ex('rgb(1,2,3)', {}) === 'rgb(1,2,3)');
  check('expected: "", undefined and null give the module default', ex('', {}) === INKV && ex(undefined, {}) === INKV && ex(null, {}) === INKV);
  check('expected: a var( string that cannot be parsed gives the module default, not the raw string', ex('var(--c-nba', { '--c-nba': '#f97316' }) === INKV);
  check('expected: a fallback with its own parentheses is read whole', ex('var(--a, rgb(1,2,3))', {}) === 'rgb(1,2,3)');
  check('expected: spaces inside var( are tolerated', ex('var( --c-nba , #f97316 )', { '--c-nba': '#00ff00' }) === '#00ff00');

  // judgeLine: designed readings, both outcomes
  const reading = (rows) => ({ canvas: '400x80', n: rows.reduce((a, r) => a + r[1], 0), colors: rows });
  let j = judgeLine(reading([['249,115,22', 570], ['249,114,21', 36]]), [249, 115, 22]);
  check('judge: the exact colour with its off-by-one antialiasing neighbour is PASS', j.verdict === 'PASS' && j.share > 0.99, JSON.stringify(j));
  j = judgeLine(reading([['0,0,0', 606]]), [249, 115, 22]);
  check('judge: black where orange was expected is FAIL', j.verdict === 'FAIL' && eq(j.got, [0, 0, 0]), JSON.stringify(j));
  j = judgeLine(reading([['247,113,20', 300]]), [249, 115, 22]);
  check('judge: within the per-channel tolerance is PASS', j.verdict === 'PASS', JSON.stringify(j));
  j = judgeLine(reading([['244,110,18', 300]]), [249, 115, 22]);
  check('judge: five units off on a channel is FAIL', j.verdict === 'FAIL', JSON.stringify(j));
  j = judgeLine(reading([['249,115,22', 40], ['0,0,0', 39], ['10,10,10', 40], ['50,50,50', 40]]), [249, 115, 22]);
  check('judge: the right colour at a minority of the line is FAIL', j.verdict === 'FAIL' && /only/.test(j.why), JSON.stringify(j));
  j = judgeLine(reading([['249,115,22', 5]]), [249, 115, 22]);
  check('judge: a nearly blank canvas is VOID, not PASS', j.verdict === 'VOID', JSON.stringify(j));
  j = judgeLine({ canvas: null, n: 0, colors: [] }, [1, 2, 3]);
  check('judge: no canvas is VOID', j.verdict === 'VOID', JSON.stringify(j));
  j = judgeLine(reading([['1,2,3', 100]]), null);
  check('judge: an expected colour that is not a colour is VOID', j.verdict === 'VOID', JSON.stringify(j));

  // the served page
  const page = "const SW_VERSION = \"2026-12-09a\";\n height: 34, range: [-3, 7], colors: [\"var(--c-nba,#f97316)\"],\n { height: 28, range: [0, 1], colors: ['var(--c-live)'],\n}\n.golf-lb-score.lb-under{color:var(--c-live,#f87171)}\n";
  let c = servedCounts(page);
  check('served: counts one --c-live call site and one --c-nba control; the CSS use is not a call site', c.live === 1 && c.nba === 1 && c.sw === '2026-12-09a', JSON.stringify(c));
  c = servedCounts("colors : [ 'var(--c-live)' ] colors:[\"var(--c-live)\"] colors: ['var(--c-live)', 'x']");
  check('served: both quote styles and any spacing count; a two-entry array is not the call site', c.live === 2, JSON.stringify(c));
  check('served: a stale version is NOT JUDGED when --expect-sw says otherwise', judgeServed({ live: 1, nba: 1, sw: '2026-12-09a' }, { expectSw: '2026-12-09b' }).state === 'NOT JUDGED');
  check('served: a control count of 0 voids the count', judgeServed({ live: 0, nba: 0, sw: 'x' }).state === 'NOT JUDGED');
  check('served: live 0 with the control present is PASS; live 1 is FAIL', judgeServed({ live: 0, nba: 1, sw: 'x' }).state === 'PASS' && judgeServed({ live: 1, nba: 1, sw: 'x' }).state === 'FAIL');

  // the verdict
  const okc = CONTROLS.map((k) => ({ id: k.id, ok: true }));
  const row = (id, v, read = true) => ({ id, read, line: 1, reason: 'r', judge: { verdict: v, why: 'w' } });
  let v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS'), row('S2', 'PASS')], pairs: [row('P1', 'PASS')], served: { state: 'PASS' } });
  check('verdict: everything green is PASS (exit 0)', v.word === 'PASS' && v.exit === 0, JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'FAIL'), row('S2', 'FAIL')], pairs: [row('P1', 'PASS')], served: null });
  check('verdict: a failing call site is FAIL (exit 1) and names both', v.word === 'FAIL' && v.exit === 1 && /S1, S2/.test(v.reason), JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS')], pairs: [row('P1', 'FAIL')], served: null });
  check('verdict: a failing pair alone is FAIL', v.word === 'FAIL' && /P1/.test(v.reason), JSON.stringify(v));
  v = composeVerdict({ controls: [{ id: 'C0', ok: false, why: 'read (0,0,0)' }], sites: [row('S1', 'FAIL')], pairs: [], served: null });
  check('verdict: a control that cannot read its colour is VOID (exit 2), even when rows say FAIL', v.word === 'VOID' && v.exit === 2, JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [], pairs: [], served: null });
  check('verdict: a scan that finds no call site is NOT JUDGED, never PASS', v.word === 'NOT JUDGED' && v.exit === 2, JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS'), { id: 'S2', read: false, line: 9, reason: 'colors is not an array' }], pairs: [], served: null });
  check('verdict: a call site that cannot be read is NOT JUDGED and says which line', v.word === 'NOT JUDGED' && /line 9/.test(v.reason), JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS')], pairs: [row('P1', 'VOID')], served: null });
  check('verdict: a row that drew nothing is NOT JUDGED', v.word === 'NOT JUDGED', JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS')], pairs: [], served: { state: 'NOT JUDGED', why: 'stale' } });
  check('verdict: a served page that cannot be judged is NOT JUDGED', v.word === 'NOT JUDGED', JSON.stringify(v));
  v = composeVerdict({ controls: okc, sites: [row('S1', 'PASS')], pairs: [], served: { state: 'FAIL', why: 'x' } });
  check('verdict: a served page that still carries the call site is FAIL', v.word === 'FAIL' && /served page/.test(v.reason), JSON.stringify(v));

  // the pairs table itself
  check('pairs: twelve, unique ids, every one with an expected colour', PAIRS.length === 12 && new Set(PAIRS.map((p) => p.id)).size === 12 && PAIRS.every((p) => p.want));
  check('pairs: the four page groups are all used', eq([...new Set(PAIRS.map((p) => p.group))].sort(), ['detached', 'green', 'tok', 'unset']));

  const bad = results.filter((r) => !r.ok).length;
  console.log(`self-test: ${results.length - bad} of ${results.length} passed`);
  return bad === 0;
}

// ---------------------------------------------------------------- the measurement

const sha12 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
const utcStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

function tokenFromIndexHtml(html, name) {
  const m = new RegExp('(?:^|[\\s;{])' + name.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;}]+)').exec(html);
  if (!m) return null;
  return { value: m[1].trim(), line: html.slice(0, m.index + m[0].indexOf(name)).split('\n').length };
}

async function measureGroup(browser, { bundleJs, uplotCss, tokens, detached, rows }) {
  const context = await browser.newContext({ viewport: { width: 600, height: 400 }, deviceScaleFactor: 2 });
  try {
    const page = await context.newPage();
    const root = Object.entries(tokens).map(([k, v]) => `${k}:${v}`).join(';');
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${uplotCss}\n:root{${root}}\nbody{background:#0b0b0b;margin:0}\n.box{width:200px;height:40px;margin:6px}</style></head><body><div id="rows"></div></body></html>`);
    await page.addScriptTag({ content: bundleJs });
    await page.addScriptTag({ content: PAGE_JS });
    if (detached) await page.evaluate(() => window.__probe.detach());
    const done = [];
    for (const r of rows) {
      const mounted = await page.evaluate(({ id, spec }) => window.__probe.mount(id, spec), { id: r.id, spec: r.spec });
      done.push({ ...r, mounted });
    }
    // uPlot commits its draw in a queued microtask: read only once the canvas holds any ink, for at most 3 s
    for (const r of done) {
      let reading = null;
      for (let t = 0; t < 30; t++) {
        reading = await page.evaluate((id) => window.__probe.read(id), r.id);
        if (reading.any > 0) break;
        await page.waitForTimeout(100);
      }
      r.reading = reading;
    }
    // the oracle's inputs and the expected colours, resolved by the page itself
    const names = ['--white', ...new Set(done.flatMap((r) => (r.entry ? r.entry.match(/--[A-Za-z0-9_-]+/g) || [] : [])))];
    const vals = detached ? {} : await page.evaluate((ns) => Object.fromEntries(ns.map((n) => [n, window.__probe.token(n)])), names);
    for (const r of done) {
      let css = r.want;
      if (r.oracle) { const e = expectedColor(r.entry, (n) => vals[n] || '', vals['--white'] || '#f2f2f2'); css = e.css; r.expectedWhy = e.why; }
      r.wantCss = css;
      r.expectedRgb = await page.evaluate((c) => window.__probe.normalize(c), css);
    }
    const ua = await page.evaluate(() => navigator.userAgent);
    const dpr = await page.evaluate(() => window.devicePixelRatio);
    return { rows: done, ua, dpr, tokens: vals };
  } finally {
    await context.close();
  }
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
  const has = (name) => argv.includes(name);
  const lines = [];
  const out = (s = '') => { lines.push(s); console.log(s); };
  const started = new Date();
  let verdict = { word: 'NOT JUDGED', exit: 2, reason: 'the run did not reach a verdict' };
  const outDir = arg('--out-dir') || 'outbox';

  try {
    const clientArg = arg('--client');
    if (!clientArg) throw new Error('--client <a jubilant-bassoon checkout with node_modules> is required');
    const client = path.resolve(clientArg);
    const need = ['src/utils/chart.js', 'src/legacy/field.js', 'index.html', 'node_modules/esbuild/package.json', 'node_modules/uplot/package.json', 'node_modules/uplot/dist/uPlot.min.css', 'scripts/lib/js-comments.mjs'];
    for (const f of need) if (!fs.existsSync(path.join(client, f))) throw new Error(`${f} is missing in ${client}`);
    const read = (f) => fs.readFileSync(path.join(client, f), 'utf8');
    const chartSrc = read('src/utils/chart.js'), fieldSrc = read('src/legacy/field.js'), indexHtml = read('index.html');
    const uplotVersion = JSON.parse(read('node_modules/uplot/package.json')).version;
    const esbuildVersion = JSON.parse(read('node_modules/esbuild/package.json')).version;
    let clientHead = 'not a git checkout';
    try { clientHead = execFileSync('git', ['-C', client, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* a copy, not a checkout */ }
    let labHead = 'unknown';
    try { labHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* not a checkout */ }

    out(`chart-stroke-probe 2026-12-08  (jubilant-bassoon CC-CMD-2026-12-08-chart-stroke-var-unresolved, Task 0)`);
    out(`run        ${started.toISOString()}   lab HEAD ${labHead.slice(0, 12)}`);
    out(`client     ${clientHead}   (${client})`);
    out(`sources    src/utils/chart.js ${chartSrc.length} bytes sha256:${sha12(chartSrc)}   src/legacy/field.js ${fieldSrc.length} bytes sha256:${sha12(fieldSrc)}`);
    out(`libraries  uPlot ${uplotVersion} (client node_modules)   esbuild ${esbuildVersion} (client node_modules)`);

    // the product's tokens, from the page itself
    const white = tokenFromIndexHtml(indexHtml, '--white'), smoke = tokenFromIndexHtml(indexHtml, '--smoke'), cnba = tokenFromIndexHtml(indexHtml, '--c-nba');
    for (const [n, t] of [['--white', white], ['--smoke', smoke], ['--c-nba', cnba]]) if (!t) throw new Error(`${n} is not defined in the client's index.html`);
    out(`tokens     --white ${white.value} (index.html:${white.line})   --smoke ${smoke.value} (index.html:${smoke.line})   --c-nba ${cnba.value} (index.html:${cnba.line})`);

    // the call sites, copied from the source
    const { jsCommentRanges } = await import(pathToFileURL(path.join(client, 'scripts/lib/js-comments.mjs')).href);
    const blanked = blankRanges(fieldSrc, jsCommentRanges(fieldSrc, { where: 'src/legacy/field.js' }));
    const sites = findCallSites(blanked);
    out(`scan       ${sites.length} fieldChart call${sites.length === 1 ? '' : 's'} in src/legacy/field.js (comments blanked with the client's own lexer): ${sites.map((s) => `line ${s.line}${s.read ? '' : ' UNREAD'}`).join(', ') || 'none'}`);

    // the real module, bundled with the client's own esbuild
    const require = createRequire(path.join(client, 'package.json'));
    const esbuild = require('esbuild');
    const built = await esbuild.build({ entryPoints: [path.join(client, 'src/utils/chart.js')], bundle: true, format: 'iife', globalName: '__ChartMod', platform: 'browser', write: false, logLevel: 'silent', absWorkingDir: client });
    const bundleJs = built.outputFiles[0].text;
    out(`bundle     src/utils/chart.js and uPlot as one script, ${bundleJs.length} bytes`);
    const uplotCss = read('node_modules/uplot/dist/uPlot.min.css');

    const { chromium } = await import('playwright');
    const launchOpts = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
    const base = { '--white': white.value, '--smoke': smoke.value, '--c-nba': cnba.value };
    const groups = {
      tok: { tokens: base, detached: false },
      green: { tokens: { ...base, '--c-nba': '#00ff00' }, detached: false },
      unset: { tokens: { '--white': white.value, '--smoke': smoke.value }, detached: false },
      detached: { tokens: base, detached: true },
    };
    const rowsFor = { tok: [], green: [], unset: [], detached: [] };
    for (const c of CONTROLS) rowsFor.tok.push({ id: c.id, kind: 'control', spec: { colors: [c.css] }, want: c.css, control: c });
    sites.forEach((s, i) => {
      const id = `S${i + 1}`;
      if (!s.read) return;
      rowsFor.tok.push({ id, kind: 'site', line: s.line, spec: s.colors === null ? { omit: true } : { colors: s.colors }, entry: s.colors === null ? null : s.colors[0], oracle: true, colorsText: s.colors === null ? '(no colors option)' : JSON.stringify(s.colors) });
    });
    for (const p of PAIRS) rowsFor[p.group].push({ id: p.id, kind: 'pair', pair: p, spec: p.omit ? { omit: true } : { colors: p.colors }, want: p.want });
    // INK means the page's --white of THAT group (a detached document has none and the module falls back to its own literal)
    for (const g of Object.keys(rowsFor)) for (const r of rowsFor[g]) if (r.want === INK) r.want = white.value;

    const measured = [];
    let ua = '', dpr = 0;
    const browser = await chromium.launch(launchOpts);
    try {
      for (const g of Object.keys(groups)) {
        if (!rowsFor[g].length) continue;
        const res = await measureGroup(browser, { bundleJs, uplotCss, tokens: groups[g].tokens, detached: groups[g].detached, rows: rowsFor[g] });
        measured.push(...res.rows);
        ua = res.ua; dpr = res.dpr;
      }
    } finally {
      await browser.close();
    }
    out(`engine     ${ua.match(/HeadlessChrome\/[\d.]+|Chrome\/[\d.]+/)?.[0] || ua}   devicePixelRatio ${dpr}   line pixel = alpha >= ${ALPHA_MIN}   same colour = within ${TOLERANCE} per channel   VOID under ${MIN_LINE_PIXELS} line pixels`);
    out('');

    const judged = measured.map((r) => ({ ...r, judge: r.mounted ? judgeLine(r.reading, r.expectedRgb) : { verdict: 'VOID', why: 'fieldChart returned nothing (uPlot did not construct)' } }));
    const rowLine = (r, what) => {
      const g = r.judge.got ? `${fmtRgb(r.judge.got)} x ${r.reading.n}${r.judge.share !== undefined ? ` (${pct(r.judge.share)} of the line)` : ''}` : r.judge.why;
      const want = r.expectedRgb ? `${fmtRgb(r.expectedRgb)} ${r.wantCss}` : `${r.wantCss} (not a colour)`;
      return `  ${r.id.padEnd(3)} ${what}  want ${want}  drew ${g}  ${r.judge.verdict}${r.judge.verdict === 'PASS' ? '' : r.judge.why ? `  (${r.judge.why})` : ''}`;
    };

    out('controls (the instrument must read a colour it was given)');
    const controls = [];
    for (const r of judged.filter((x) => x.kind === 'control')) {
      const ok = r.judge.verdict === 'PASS';
      controls.push({ id: r.id, ok, why: ok ? '' : `read ${r.judge.got ? fmtRgb(r.judge.got) : r.judge.why}, wanted ${fmtRgb(r.control.rgb)}` });
      out(rowLine(r, r.control.label.padEnd(18)));
    }
    out('');
    out('call sites in src/legacy/field.js (each one\'s own colors array, through the real module)');
    const siteRows = [];
    let si = 0;
    for (const s of sites) {
      si++;
      if (!s.read) { siteRows.push({ id: `S${si}`, read: false, line: s.line, reason: s.reason }); out(`  S${si}  src/legacy/field.js:${s.line}  UNREAD: ${s.reason}`); continue; }
      const r = judged.find((x) => x.id === `S${si}`);
      siteRows.push({ id: `S${si}`, read: true, line: s.line, judge: r.judge });
      out(rowLine(r, `field.js:${s.line} colors ${r.colorsText}`));
      out(`       expected because: ${r.expectedWhy}`);
    }
    out('');
    out('enumerated pairs (each through the real fieldChart; the page group is what the page defines)');
    const pairRows = [];
    for (const p of PAIRS) {
      const r = judged.find((x) => x.id === p.id);
      pairRows.push({ id: p.id, judge: r.judge });
      out(rowLine(r, `[${p.group}] ${showColors(p)}`));
    }

    // the deployed page
    let served = null;
    const servedUrl = arg('--served');
    out('');
    if (servedUrl) {
      const res = await fetch(servedUrl, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
      const text = await res.text();
      const c = servedCounts(text);
      served = res.ok ? judgeServed(c, { expectSw: arg('--expect-sw') || '' }) : { state: 'NOT JUDGED', why: `HTTP ${res.status}` };
      out(`served     ${servedUrl}  HTTP ${res.status}  ${text.length} bytes  SW_VERSION ${c.sw}${c.swDistinct.length > 1 ? ` (${c.swDistinct.length} distinct: ${c.swDistinct.join(', ')})` : ''}${arg('--expect-sw') ? `  expected ${arg('--expect-sw')}` : ''}`);
      out(`           colors:[var(--c-live)] call-site pattern: ${c.live} match${c.live === 1 ? '' : 'es'}   (must be 0 for PASS)`);
      out(`           colors:[var(--c-nba,#f97316)] control pattern: ${c.nba} match${c.nba === 1 ? '' : 'es'}   (the control: at least 1, or the count above is void)`);
      out(`           ${served.state}${served.why ? `: ${served.why}` : ''}`);
    } else {
      out('served     not requested (--served <url> fetches the deployed page and counts the call-site strings)');
    }

    verdict = composeVerdict({ controls, sites: siteRows, pairs: pairRows, served });
    out('');
    const nRead = sites.filter((s) => s.read).length;
    const passP = pairRows.filter((p) => p.judge.verdict === 'PASS').length;
    out(`coverage: checked ${nRead} of ${sites.length} call sites (${sites.map((s) => `field.js:${s.line}`).join(', ')}); ${pairRows.length} of ${PAIRS.length} enumerated pairs, ${passP} read as expected; ${controls.filter((c) => c.ok).length} of ${CONTROLS.length} controls read their own colour; served page ${servedUrl ? '1 of 1 fetched' : '0 of 1 fetched (not requested)'}`);
    out('not covered: WebKit and Firefox (one engine, Chromium); the product card behind the line; a fieldChart caller outside src/legacy/field.js; fieldChart\'s setData update path (a mounted chart keeps the stroke it was mounted with)');
    out(`reason: ${verdict.reason}`);
  } catch (e) {
    out('');
    out(`ERROR: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`);
    verdict = { word: 'NOT JUDGED', exit: 2, reason: `the run stopped: ${e && e.message ? e.message : e}` };
    out(`reason: ${verdict.reason}`);
  }
  out(verdict.word);
  if (!has('--no-log')) {
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `chart-stroke-probe-${utcStamp(started)}.txt`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    console.log(`log: ${file}`);
  }
  return verdict.exit;
}

// ---------------------------------------------------------------- entry

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) process.exit(selfTest() ? 0 : 1);
  main(argv).then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
}
