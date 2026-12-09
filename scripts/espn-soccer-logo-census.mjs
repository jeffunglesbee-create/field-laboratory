#!/usr/bin/env node
// The ESPN soccer logo census: for every key of the client's SOCCER_ESPNID map, does the id behind it name the club the key says, and does ESPN's CDN serve that logo?
//
// Why it exists. On 2026-12-09 the client's Layer 3 judge F03 failed on two 404s, https://a.espncdn.com/i/teamlogos/soccer/500/77.png and .../3843.png (Athletic Club, Rayo
// Vallecano). The client builds that URL from a hand-written map (src/legacy/field.js, `const SOCCER_ESPNID`) whose own comment says it was written from memory ("onerror on img tag
// handles any missing IDs gracefully"). A missing logo is the visible half of that. The invisible half is an id that answers 200 with ANOTHER club's crest, which no judge reads: the map
// gives Sunderland and Leicester City the same id. So the repair is not two ids; it is every id in the map, read against ESPN's own records. LAB-FIRST-A: the instrument lives here.
//
//   node scripts/espn-soccer-logo-census.mjs --self-test                                       designed inputs plus a fake ESPN end to end; no network, no client
//   node scripts/espn-soccer-logo-census.mjs --client <checkout> [--served <url>] [--out-dir outbox] [--no-log]
//                                                                                               the real run (a runner: this sandbox cannot reach a.espncdn.com)
//   node scripts/espn-soccer-logo-census.mjs --client <checkout> --regrade <raw.json> [--no-log]
//                                                                                               re-grade the checkout's map against the recorded responses of an earlier run
//                                                                                               (offline; statuses are the recorded ones, and the log says so)
//
// Exit 0 PASS, 1 FAIL, 2 VOID or NOT JUDGED or bad input. The log is written to <out-dir>/espn-soccer-logo-census-<UTC>.txt, the responses it read to ...-raw-<UTC>.json; the log ends
// with the bare verdict.
//
// WHAT IT READS (public ESPN endpoints, no credential, no private data):
//   the CDN             https://a.espncdn.com/i/teamlogos/soccer/500/{id}.png                 the URL the page requests, for every distinct id
//   the core record     https://sports.core.api.espn.com/v2/sports/soccer/teams/{id}          the club ESPN says that id is
//   the team lists      https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/teams     which id ESPN gives a club by its name, for the proposals
//
// PREMISES (Rule 100), each with the one command that tried to refute it:
//   1. "The page requests the URL this script requests."  The script finds the builder's template string in the checkout's own source and counts it: exactly one, or NOT JUDGED.
//   2. "The map's literal is read in full."  The scan of the literal reports anything it could not read; one such token is NOT JUDGED, never skipped.
//   3. "The checkout's index.html (what ships) carries the literal src/legacy/field.js carries."  Compared as text; a difference is FAIL.
//   4. "A core record's id is the id asked for."  The record's own `id` is compared with the id requested; a record answering as another id is no record.
//   5. "ESPN's record and ESPN's crest agree."  The record's own logos[0].href must be the CDN URL of that id, or the id is LOGO-MISMATCH.
//   6. "The census can see a good id and a bad one."  Control C0 (a known club, Barcelona 83) must grade MATCH; C1 (id 99999999) must read as missing in the CDN and in the core API;
//      C2 grades a designed wrong id through the live grader and must come out OTHER-CLUB. Any of the three failing is VOID, however the rows read.
//   7. "A team list is a list."  Each of the six top-flight lists must answer 200 with at least MIN_TEAMS teams or the run is NOT JUDGED; the lower-tier lists are best effort, and the
//      log says which answered.
//
// HOW A KEY IS GRADED (all pure, all in this file's self-test):
//   a key MATCHES its id when the key equals one of the record's name forms (EXACT), equals it once club-form words and numbers are dropped (CORE: "fc barcelona" and "Barcelona"), or
//   shares every word of the shorter with the longer (CONTAINED, weak: "athletic bilbao" and "Athletic"). A key that does not match its id's record but names, EXACT or CORE, a different
//   club in ESPN's team lists is OTHER-CLUB and carries that club's id as a PROPOSAL (only when that id's own crest answers 200). A key matching nothing anywhere is an ALIAS-UNVERIFIED:
//   it passes when another key of the same id is confirmed, and is LISTED for a person to read, because no ESPN name can prove or refute it. An id whose crest does not answer 200 is BROKEN;
//   an id with a crest and no record is NO-RECORD; an id no key of which the record names is UNCONFIRMED.
//
// NOT COVERED (printed in every log, Rule 91): an alias that matches no ESPN name (listed, not judged); a club in none of the lists that were fetched (its id is judged by its record
// alone); the pixels of any crest (a 200 is checked for the PNG signature, not decoded); anything ESPN changes after the run; the page's other soccer logo sources (sportsdbTeamLogos).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------- constants

export const CDN_URL = (id) => `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;
export const CORE_URL = (id) => `https://sports.core.api.espn.com/v2/sports/soccer/teams/${id}`;
export const SITE_URL = (slug) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/teams?limit=200`;
/** The template the client's getTeamLogo builds, verbatim, as it stands in src/legacy/field.js and index.html. */
export const BUILDER_TEMPLATE = 'https://a.espncdn.com/i/teamlogos/soccer/500/${sid}.png';
export const SERVED_URL = 'https://jubilant-bassoon.jeffunglesbee.workers.dev/';
export const REQUIRED_SLUGS = ['eng.1', 'esp.1', 'ger.1', 'fra.1', 'ita.1', 'usa.1'];
export const EXTRA_SLUGS = ['eng.2', 'eng.3', 'eng.4', 'esp.2', 'ger.2', 'fra.2', 'ita.2'];
export const MIN_TEAMS = 10;
export const GOOD_CONTROL = { id: '83', key: 'barcelona' };
export const BAD_CONTROL = { id: '99999999' };
/** Words that say what kind of club a name is, not which club: dropped before two names are compared as CORE. */
export const GENERIC = new Set(['fc', 'cf', 'sc', 'afc', 'ac', 'as', 'ss', 'ssc', 'us', 'ud', 'rcd', 'ca', 'sv', 'vfl', 'vfb', 'tsg', 'fsv', 'cd', 'calcio', 'sco', 'ogc', 'rc', 'de']);
/** Verdicts that fail the run. The rest (MATCH, MATCH-WEAK, ALIAS-UNVERIFIED) pass, and the last two are counted in the coverage line. */
export const FAIL_VERDICTS = new Set(['BROKEN', 'NO-RECORD', 'UNCONFIRMED', 'OTHER-CLUB', 'AMBIGUOUS', 'LOGO-MISMATCH']);

// ---------------------------------------------------------------- reading the client's source (pure)

/** Index of the brace that closes the one at `open`, skipping strings, template literals and comments; -1 when it never closes. */
export function matchClose(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); if (e < 0) return -1; i = e; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); if (e < 0) return -1; i = e + 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      if (j >= src.length) return -1;
      i = j;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

const lineOf = (src, index) => src.slice(0, index).split('\n').length;

/** The `{...}` of `const NAME = {...}`: exactly one declaration, or ok:false with the reason. */
export function findLiteral(src, name = 'SOCCER_ESPNID') {
  const hits = [...src.matchAll(new RegExp(`\\bconst\\s+${name}\\s*=\\s*\\{`, 'g'))];
  if (hits.length !== 1) return { ok: false, why: `${hits.length} declaration(s) of ${name}, not exactly 1` };
  const open = hits[0].index + hits[0][0].length - 1;
  const close = matchClose(src, open);
  if (close < 0) return { ok: false, why: `the literal of ${name} never closes` };
  return { ok: true, text: src.slice(open, close + 1), line: lineOf(src, open) };
}

/**
 * The pairs of the literal, in order, duplicates kept, each with its line. Anything the scan cannot read (an unquoted key, a value that is not an integer, a stray character) is
 * reported in `unread`, not skipped: a map this scan cannot read in full is not judged.
 */
export function parseLiteral(text, firstLine = 1) {
  const body = text.slice(1, -1);
  const entries = [], unread = [];
  let i = 0, line = firstLine;
  const n = body.length;
  const chunkEnd = (from) => { let j = from; while (j < n && body[j] !== ',' && body[j] !== '\n') j++; return j; };
  const refuse = (from, why) => { const j = chunkEnd(from); unread.push({ line, why: `${why}: ${JSON.stringify(body.slice(from, j).trim().slice(0, 48))}` }); return j; };
  while (i < n) {
    const c = body[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c) || c === ',') { i++; continue; }
    if (c === '/' && body[i + 1] === '/') { while (i < n && body[i] !== '\n') i++; continue; }
    if (c === '/' && body[i + 1] === '*') {
      const e = body.indexOf('*/', i + 2), stop = e < 0 ? n : e + 2;
      for (const ch of body.slice(i, stop)) if (ch === '\n') line++;
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < n && body[j] !== c) { if (body[j] === '\\') { s += body[j + 1] ?? ''; j += 2; } else { s += body[j]; j++; } }
      if (j >= n) { refuse(i, 'a string that never ends'); break; }
      j++;
      let k = j;
      while (k < n && (body[k] === ' ' || body[k] === '\t')) k++;
      if (body[k] !== ':') { i = refuse(i, 'a string not followed by a colon'); continue; }
      k++;
      while (k < n && (body[k] === ' ' || body[k] === '\t')) k++;
      const m = /^\d+/.exec(body.slice(k, k + 12));
      const after = m ? body[k + m[0].length] : undefined;
      if (!m || (after !== undefined && !/[\s,/]/.test(after))) { i = refuse(i, 'a value that is not a bare integer'); continue; }
      entries.push({ key: s, id: m[0], line });
      i = k + m[0].length;
      continue;
    }
    i = refuse(i, 'text the scan does not expect');
  }
  return { entries, unread };
}

/** How many times the builder's template string stands in a source text. */
export const builderCount = (src) => src.split(BUILDER_TEMPLATE).length - 1;

// ---------------------------------------------------------------- names (pure)

const LETTERS = { 'ß': 'ss', 'ø': 'o', 'æ': 'ae', 'œ': 'oe', 'đ': 'd', 'ł': 'l', 'ı': 'i' };

export function norm(s) {
  return String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[ßøæœđłı]/g, (ch) => LETTERS[ch]).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

/** The words that say which club: club-form words and bare numbers (years, ordinals) dropped. */
export const coreTokens = (s) => norm(s).split(' ').filter((t) => t && !/^\d+$/.test(t) && !GENERIC.has(t));

const subset = (a, b) => a.length > 0 && a.every((t) => b.includes(t));

/** A record's name forms, as the comparison uses them. The abbreviation can only match EXACT. */
export function nameForms(names) {
  const forms = [];
  for (const f of ['displayName', 'name', 'location', 'shortDisplayName', 'nickname']) {
    const text = names && typeof names[f] === 'string' ? names[f].trim() : '';
    if (text) forms.push({ field: f, text, norm: norm(text), core: coreTokens(text), abbr: false });
  }
  const ab = names && typeof names.abbreviation === 'string' ? names.abbreviation.trim() : '';
  if (ab) forms.push({ field: 'abbreviation', text: ab, norm: norm(ab), core: coreTokens(ab), abbr: true });
  return forms;
}

const RANK = { EXACT: 3, CORE: 2, CONTAINED: 1 };

/** The strongest way `key` matches any of `forms`: {kind: EXACT | CORE | CONTAINED, field, text}, or null. */
export function matchKey(key, forms) {
  const kn = norm(key), kc = coreTokens(key);
  let best = null;
  for (const f of forms) {
    let kind = null;
    if (f.norm && f.norm === kn) kind = 'EXACT';
    else if (!f.abbr && kc.length && f.core.length && kc.join(' ') === f.core.join(' ')) kind = 'CORE';
    else if (!f.abbr && (subset(kc, f.core) || subset(f.core, kc))) kind = 'CONTAINED';
    if (kind && (!best || RANK[kind] > RANK[best.kind])) best = { kind, field: f.field, text: f.text };
  }
  return best;
}

// ---------------------------------------------------------------- reading ESPN's answers (pure)

/** {id, names, logo} from a core record (flat) or a team-list item ({team: {...}}); null when it carries no id. */
export function teamFrom(obj) {
  const t = obj && typeof obj === 'object' && obj.team && typeof obj.team === 'object' ? obj.team : obj;
  if (!t || typeof t !== 'object' || t.id === undefined || t.id === null) return null;
  const names = {};
  for (const f of ['displayName', 'shortDisplayName', 'name', 'location', 'nickname', 'abbreviation', 'slug']) names[f] = typeof t[f] === 'string' ? t[f] : '';
  const logo = Array.isArray(t.logos) && t.logos[0] && typeof t.logos[0].href === 'string' ? t.logos[0].href : null;
  return { id: String(t.id), names, logo };
}

/** {year, name, teams} from a site-API team list; null when the shape is not sports[0].leagues[0].teams[]. */
export function listFrom(json) {
  const league = json && Array.isArray(json.sports) && json.sports[0] && Array.isArray(json.sports[0].leagues) ? json.sports[0].leagues[0] : null;
  if (!league || !Array.isArray(league.teams)) return null;
  return { year: league.season && league.season.year !== undefined ? league.season.year : null, name: league.name || '', teams: league.teams.map(teamFrom).filter(Boolean) };
}

// ---------------------------------------------------------------- grading (pure)

/** Every team of every fetched list, once, with the slugs it was listed under. */
export function buildListIndex(lists) {
  const byId = new Map();
  for (const [slug, L] of Object.entries(lists || {})) {
    if (!L || !Array.isArray(L.teams)) continue;
    for (const t of L.teams) {
      if (!byId.has(t.id)) byId.set(t.id, { id: t.id, names: t.names, logo: t.logo || null, forms: nameForms(t.names), slugs: [] });
      byId.get(t.id).slugs.push(slug);
    }
  }
  return byId;
}

/** The teams of the lists, other than `excludeId`, that `key` names EXACT or CORE. */
export function listHits(key, excludeId, index) {
  const hits = [];
  for (const t of index.values()) {
    if (t.id === excludeId) continue;
    const m = matchKey(key, t.forms);
    if (m && (m.kind === 'EXACT' || m.kind === 'CORE')) hits.push({ id: t.id, name: t.names.displayName || t.names.name || '?', kind: m.kind, field: m.field, slugs: t.slugs });
  }
  return hits;
}

/** The unique id among `hits` whose own crest answered 200, or null (none, or more than one). */
const proposalOf = (hits, cdnOk) => {
  const ids = [...new Set(hits.filter((h) => cdnOk(h.id)).map((h) => h.id))];
  return ids.length === 1 ? hits.find((h) => h.id === ids[0]) : null;
};

/**
 * One row per entry, one group per distinct id.
 * raw = {cdn: {id: {status, png, bytes}}, rec: {id: {status, names, logo, idEcho}}, lists: {slug: {status, teams}}}
 */
export function gradeAll({ entries, raw, lists }) {
  const index = buildListIndex(lists);
  const cdnOk = (id) => !!(raw.cdn[id] && raw.cdn[id].status === 200 && raw.cdn[id].png === true);
  const recOf = (id) => {
    const r = raw.rec[id];
    return r && r.status === 200 && r.names && r.idEcho === true ? { ...r, forms: nameForms(r.names) } : null;
  };
  const byId = new Map();
  entries.forEach((e, i) => { const x = { ...e, _i: i }; if (!byId.has(e.id)) byId.set(e.id, []); byId.get(e.id).push(x); });

  const firstOf = new Map(), dupes = [];
  for (const e of entries) {
    const prev = firstOf.get(e.key);
    if (prev) dupes.push({ key: e.key, ids: [prev.id, e.id], lines: [prev.line, e.line], conflict: prev.id !== e.id });
    else firstOf.set(e.key, e);
  }

  const rows = [], groups = [];
  for (const [id, es] of byId) {
    const ok = cdnOk(id), rec = recOf(id), cdn = raw.cdn[id] || {}, recRaw = raw.rec[id] || {};
    const logoState = !rec ? 'none' : !rec.logo ? 'none' : rec.logo === CDN_URL(id) ? 'ok' : 'MISMATCH';
    const group = { id, recFrom: recRaw.from || 'core', keys: es.map((e) => e.key), cdn: { status: cdn.status ?? null, png: cdn.png === true, bytes: cdn.bytes ?? null, error: cdn.error ?? null }, rec: rec ? { names: rec.names, logo: rec.logo } : null, recStatus: recRaw.status ?? null, logoState, state: '', proposals: [] };
    const gRows = [];
    for (const e of es) {
      const row = { key: e.key, id, line: e.line, _i: e._i, verdict: '', detail: '', match: null, proposal: null, hits: [] };
      gRows.push(row);
      const hits = listHits(e.key, id, index);
      row.hits = hits;
      if (!ok) {
        row.verdict = 'BROKEN';
        row.detail = cdn.error ? `the CDN read failed: ${cdn.error}` : cdn.status === 200 ? 'the CDN answered 200 with something that is not a PNG' : `the CDN answered ${cdn.status}`;
        row.proposal = proposalOf(hits, cdnOk);
        continue;
      }
      if (!rec) {
        row.verdict = 'NO-RECORD';
        row.detail = `the crest answers 200 but the core API has no record for this id (HTTP ${recRaw.status ?? 'none'}${recRaw.idEcho === false ? ', the record named another id' : ''}), so no name can be checked`;
        row.proposal = proposalOf(hits, cdnOk);
        continue;
      }
      if (logoState === 'MISMATCH') {
        row.verdict = 'LOGO-MISMATCH';
        row.detail = `the record's own crest is ${rec.logo}, not the URL the page requests`;
        row.proposal = proposalOf(hits, cdnOk);
        continue;
      }
      const m = matchKey(e.key, rec.forms);
      row.match = m;
      const confident = m && (m.kind === 'EXACT' || m.kind === 'CORE');
      if (confident) { row.verdict = 'MATCH'; row.detail = `${m.kind} ${m.field} "${m.text}"`; continue; }
      if (hits.length > 0) {
        const prop = proposalOf(hits, cdnOk);
        if (hits.length === 1 || prop) {
          row.verdict = 'OTHER-CLUB';
          row.proposal = prop;
          row.detail = `the id is ${JSON.stringify(rec.names.displayName)}; the key names ${JSON.stringify(hits[0].name)} (id ${hits[0].id}) in ${hits[0].slugs.join(', ')}${prop ? '' : ', whose crest did not answer 200'}`;
        } else {
          row.verdict = 'AMBIGUOUS';
          row.detail = `the id is ${JSON.stringify(rec.names.displayName)}; the key names ${hits.length} clubs in the lists: ${hits.map((h) => `${h.name} (${h.id})`).join(', ')}`;
        }
        continue;
      }
      if (m) { row.verdict = 'MATCH-WEAK'; row.detail = `CONTAINED ${m.field} "${m.text}"`; continue; }
      row.verdict = 'ALIAS-UNVERIFIED';
      row.detail = `the id is ${JSON.stringify(rec.names.displayName)}; the key matches no ESPN name here or in the lists`;
    }
    // an id is confirmed by at least one key its own record names; without one, the keys that matched nothing are not aliases of anything the record says
    if (!ok) group.state = 'BROKEN';
    else if (!rec) group.state = 'NO-RECORD';
    else if (logoState === 'MISMATCH') group.state = 'LOGO-MISMATCH';
    else if (gRows.some((r) => r.verdict === 'MATCH')) group.state = 'CONFIRMED';
    else if (gRows.some((r) => r.verdict === 'MATCH-WEAK')) group.state = 'CONFIRMED-WEAK';
    else {
      group.state = 'UNCONFIRMED';
      for (const r of gRows) if (r.verdict === 'ALIAS-UNVERIFIED') { r.verdict = 'UNCONFIRMED'; r.detail = `no key of this id is named by its record (${JSON.stringify(rec.names.displayName)}); ${r.detail}`; }
    }
    const props = [...new Set(gRows.filter((r) => r.proposal).map((r) => r.proposal.id))];
    group.proposals = props;
    for (const r of gRows) rows.push(r);
    groups.push(group);
  }
  rows.sort((a, b) => a._i - b._i);
  const count = (pred) => rows.filter(pred).length;
  const summary = {
    keys: entries.length, ids: byId.size,
    match: count((r) => r.verdict === 'MATCH'), weak: count((r) => r.verdict === 'MATCH-WEAK'), alias: count((r) => r.verdict === 'ALIAS-UNVERIFIED'),
    failing: count((r) => FAIL_VERDICTS.has(r.verdict)), conflicts: dupes.filter((d) => d.conflict).length, duplicates: dupes.length,
  };
  return { rows, groups, dupes, summary };
}

/** The controls, read from the same raw data the run grades. C2 is graded by the live grader on a designed wrong id. */
export function readControls(raw) {
  const c = [];
  const g = raw.cdn[GOOD_CONTROL.id], r = raw.rec[GOOD_CONTROL.id];
  const gForms = r && r.status === 200 && r.names ? nameForms(r.names) : [];
  const gm = matchKey(GOOD_CONTROL.key, gForms);
  c.push({ id: 'C0', label: `a known club (${GOOD_CONTROL.key}, id ${GOOD_CONTROL.id}) must grade MATCH`, ok: !!(g && g.status === 200 && g.png === true && r && r.status === 200 && r.idEcho === true && gm && (gm.kind === 'EXACT' || gm.kind === 'CORE')), detail: `crest ${g ? g.status : 'unread'}, record ${r ? r.status : 'unread'}, match ${gm ? gm.kind : 'none'}` });
  const bg = raw.cdn[BAD_CONTROL.id], br = raw.rec[BAD_CONTROL.id];
  c.push({ id: 'C1', label: `an id ESPN does not have (${BAD_CONTROL.id}) must read as missing, in the CDN and in the core API`, ok: !!(bg && Number.isInteger(bg.status) && bg.status !== 200 && br && Number.isInteger(br.status) && br.status !== 200), detail: `crest ${bg ? bg.status ?? bg.error : 'unread'}, record ${br ? br.status ?? br.error : 'unread'}` });
  // C2: a designed wrong id through the grader itself. The id is Athletic's, the key is Real Madrid's, and the list knows Real Madrid under its own id.
  const N = (displayName, abbreviation) => ({ displayName, shortDisplayName: displayName, name: displayName, location: displayName, nickname: '', abbreviation, slug: '' });
  const designed = gradeAll({
    entries: [{ key: 'real madrid', id: '111', line: 1 }],
    raw: { cdn: { 111: { status: 200, png: true }, 222: { status: 200, png: true } }, rec: { 111: { status: 200, names: N('Athletic Club', 'ATH'), logo: CDN_URL('111'), idEcho: true } } },
    lists: { 'esp.1': { status: 200, teams: [{ id: '222', names: N('Real Madrid', 'RMA'), logo: CDN_URL('222') }] } },
  });
  const d = designed.rows[0];
  c.push({ id: 'C2', label: 'a designed wrong id (real madrid under another club\'s id) must grade OTHER-CLUB with the right id proposed', ok: d.verdict === 'OTHER-CLUB' && !!d.proposal && d.proposal.id === '222', detail: `graded ${d.verdict}, proposal ${d.proposal ? d.proposal.id : 'none'}` });
  return c;
}

/** The verdict, from what the run measured. Order: input, served copy, controls, lists, reads, rows. */
export function composeVerdict({ parse, builder, sameCopy, controls, lists, uncovered, readErrors, graded, served }) {
  if (!parse || !parse.ok) return { word: 'NOT JUDGED', exit: 2, reason: parse ? parse.why : 'the map was not read' };
  if (parse.unread && parse.unread.length) return { word: 'NOT JUDGED', exit: 2, reason: `the scan could not read ${parse.unread.length} token(s) of the literal (first: line ${parse.unread[0].line}, ${parse.unread[0].why})` };
  if (!parse.entries || parse.entries.length === 0) return { word: 'NOT JUDGED', exit: 2, reason: 'the literal holds no entries' };
  if (builder !== 1) return { word: 'NOT JUDGED', exit: 2, reason: `the page's logo URL template stands ${builder} time(s) in the source, not once: the URL this census requests may not be the one the page does` };
  if (sameCopy === false) return { word: 'FAIL', exit: 1, reason: 'index.html carries a different SOCCER_ESPNID literal than src/legacy/field.js: what ships is not what the census graded' };
  const badControl = (controls || []).filter((c) => !c.ok);
  if (badControl.length) return { word: 'VOID', exit: 2, reason: `control(s) ${badControl.map((c) => c.id).join(', ')} did not read as they must, so no row is trusted` };
  const badList = REQUIRED_SLUGS.filter((s) => !(lists && lists[s] && lists[s].status === 200 && Array.isArray(lists[s].teams) && lists[s].teams.length >= MIN_TEAMS));
  if (badList.length) return { word: 'NOT JUDGED', exit: 2, reason: `the top-flight list(s) ${badList.join(', ')} did not answer 200 with at least ${MIN_TEAMS} teams` };
  if (uncovered && uncovered.length) return { word: 'NOT JUDGED', exit: 2, reason: `no recorded read for ${uncovered.length} id(s): ${uncovered.slice(0, 8).join(', ')}${uncovered.length > 8 ? ', ...' : ''}` };
  if (readErrors && readErrors.length) return { word: 'NOT JUDGED', exit: 2, reason: `${readErrors.length} read(s) failed on the network, not at ESPN: ${readErrors.slice(0, 4).join('; ')}` };
  if (!graded || graded.rows.length !== parse.entries.length) return { word: 'NOT JUDGED', exit: 2, reason: `graded ${graded ? graded.rows.length : 0} of ${parse.entries.length} entries` };
  const badGroups = graded.groups.filter((g) => !['CONFIRMED', 'CONFIRMED-WEAK'].includes(g.state));
  const failing = graded.rows.filter((r) => FAIL_VERDICTS.has(r.verdict));
  if (graded.summary.conflicts > 0) return { word: 'FAIL', exit: 1, reason: `${graded.summary.conflicts} key(s) appear twice with different ids` };
  if (failing.length || badGroups.length) {
    const ids = [...new Set(failing.map((r) => r.id))];
    return { word: 'FAIL', exit: 1, reason: `${failing.length} of ${graded.rows.length} keys fail on ${ids.length} id(s): ${ids.slice(0, 12).join(', ')}${ids.length > 12 ? ', ...' : ''}` };
  }
  if (served && served.state === 'STALE') return { word: 'FAIL', exit: 1, reason: `the served page carries ${served.found} of ${served.checked} of the map's pairs` };
  if (served && served.state === 'UNREAD') return { word: 'NOT JUDGED', exit: 2, reason: `the served page was asked for and could not be read: ${served.why}` };
  return { word: 'PASS', exit: 0, reason: `${graded.rows.length} of ${graded.rows.length} keys on ${graded.summary.ids} ids: none fails` };
}

// ---------------------------------------------------------------- the served page (pure)

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A page's text with the escapes a bundler writes for non-ASCII characters turned back into the characters. The deployed page is esbuild's output, which writes "alavés" as "alav\xE9s" and
 *  "ć" as "\u0107" (its default charset is ASCII), so a key with an accent is on the page and not under the spelling the map uses. Only characters above 0x7F are decoded: an escaped
 *  quote or backslash stays as written, so decoding cannot make a `"key": id` pair out of text that is not one. */
export function unescapeNonAscii(text) {
  return text.replace(/\\x([0-9A-Fa-f]{2})|\\u\{([0-9A-Fa-f]{1,6})\}|\\u([0-9A-Fa-f]{4})/g, (m, x, braced, u) => {
    const cp = parseInt(x ?? braced ?? u, 16);
    return cp >= 0x80 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m;
  });
}

/** How many of the map's `"key": id` pairs stand in a page's text. */
export function servedPairs(html, entries) {
  const text = unescapeNonAscii(html);
  const missing = entries.filter((e) => !new RegExp(`["']${escapeRe(e.key)}["']\\s*:\\s*${e.id}(?![0-9])`).test(text));
  return { checked: entries.length, found: entries.length - missing.length, missing };
}

// ---------------------------------------------------------------- reading ESPN (the only impure part)

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/** One read. 404 and the other 4xx are answers; a thrown error, a timeout, a 429 or a 5xx is retried, then recorded as an error. */
async function readOnce(fetchImpl, url, { kind, retries, sleep, timeoutMs }) {
  let last = { status: null, error: 'no attempt' }, tries = 0;
  for (let a = 0; a <= retries; a++) {
    tries++;
    try {
      const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs), headers: { accept: kind === 'png' ? 'image/png,*/*' : 'application/json' } });
      const buf = Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
      if (res.status === 429 || res.status >= 500) { last = { status: res.status, error: `HTTP ${res.status}` }; if (a < retries) { await sleep(600 * (a + 1)); continue; } return { ...last, tries }; }
      if (kind === 'png') return { status: res.status, bytes: buf.length, png: res.status === 200 && buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), error: null, tries };
      if (res.status !== 200) return { status: res.status, json: null, error: null, tries };
      try { return { status: 200, json: JSON.parse(buf.toString('utf8')), error: null, tries }; } catch { return { status: 200, json: null, error: 'the answer is not JSON', tries }; }
    } catch (e) {
      last = { status: null, error: e && e.name === 'TimeoutError' ? `timed out after ${timeoutMs} ms` : String(e && e.message ? e.message : e) };
      if (a < retries) await sleep(600 * (a + 1));
    }
  }
  return { ...last, tries };
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

/**
 * Reads the lists, then the CDN for every id of the map, the controls and every listed team, then the core record for every id of the map and the controls.
 * Returns the raw responses, JSON-serialisable, and how many reads it took.
 */
export async function collect({ ids, fetchImpl, concurrency = 6, retries = 2, sleep = sleepMs, timeoutMs = 25000 }) {
  const opts = { retries, sleep, timeoutMs };
  const stats = { reads: 0, retried: 0, failed: 0 };
  const tally = (r) => { stats.reads++; if (r.tries > 1) stats.retried++; if (r.error) stats.failed++; return r; };
  const raw = { cdn: {}, rec: {}, lists: {} };
  const slugs = [...REQUIRED_SLUGS, ...EXTRA_SLUGS];
  const lr = await pool(slugs, concurrency, async (slug) => tally(await readOnce(fetchImpl, SITE_URL(slug), { kind: 'json', ...opts })));
  slugs.forEach((slug, i) => {
    const r = lr[i], list = r.json ? listFrom(r.json) : null;
    raw.lists[slug] = { status: r.status, error: r.error || (r.status === 200 && !list ? 'the answer is not a team list' : null), year: list ? list.year : null, name: list ? list.name : '', teams: list ? list.teams : [] };
  });
  const listed = Object.values(raw.lists).flatMap((L) => L.teams.map((t) => t.id));
  const cdnIds = [...new Set([...ids, GOOD_CONTROL.id, BAD_CONTROL.id, ...listed])];
  const cr = await pool(cdnIds, concurrency, async (id) => tally(await readOnce(fetchImpl, CDN_URL(id), { kind: 'png', ...opts })));
  cdnIds.forEach((id, i) => { const r = cr[i]; raw.cdn[id] = { status: r.status, bytes: r.bytes ?? null, png: r.png === true, error: r.error || null }; });
  const recIds = [...new Set([...ids, GOOD_CONTROL.id, BAD_CONTROL.id])];
  const rr = await pool(recIds, concurrency, async (id) => tally(await readOnce(fetchImpl, CORE_URL(id), { kind: 'json', ...opts })));
  recIds.forEach((id, i) => {
    const r = rr[i], t = r.json ? teamFrom(r.json) : null;
    raw.rec[id] = { status: r.status, error: r.error || null, idEcho: !!t && t.id === String(id), names: t ? t.names : null, logo: t ? t.logo : null };
  });
  return { raw, stats };
}

// ---------------------------------------------------------------- the report (pure)

const q = (s) => JSON.stringify(s);
const SEVERITY = ['BROKEN', 'NO-RECORD', 'LOGO-MISMATCH', 'UNCONFIRMED', 'CONFIRMED-WEAK', 'CONFIRMED'];

export function groupLines(groups, rowsById) {
  const sorted = [...groups].sort((a, b) => SEVERITY.indexOf(a.state) - SEVERITY.indexOf(b.state) || Number(a.id) - Number(b.id));
  return sorted.map((g) => {
    const n = g.rec ? g.rec.names : null;
    const rec = n ? `${q(n.displayName)}${n.shortDisplayName && n.shortDisplayName !== n.displayName ? ` / ${q(n.shortDisplayName)}` : ''}${n.abbreviation ? ` / ${n.abbreviation}` : ''}` : `no record (HTTP ${g.recStatus ?? 'none'})`;
    const crest = g.cdn.error ? `crest read failed (${g.cdn.error})` : `crest ${g.cdn.status}${g.cdn.png ? ` png ${g.cdn.bytes}B` : ''}`;
    const keys = (rowsById.get(g.id) || []).map((r) => `${r.key}=${r.verdict}`).join('; ');
    return `  ${String(g.id).padEnd(6)} ${g.state.padEnd(14)} ${crest.padEnd(24)} ${rec}  [logo ${g.logoState}${g.recFrom === 'list' ? ', names from a team list' : ''}]  keys: ${keys}${g.proposals.length ? `  -> proposes ${g.proposals.join(', ')}` : ''}`;
  });
}

export function rowLines(rows) {
  const show = rows.filter((r) => r.verdict !== 'MATCH');
  return show.map((r) => `  ${r.verdict.padEnd(16)} ${q(r.key).padEnd(30)} id ${String(r.id).padEnd(6)} (line ${r.line})  ${r.detail}${r.proposal ? `  => ${r.proposal.id} ${q(r.proposal.name)} [${r.proposal.kind} ${r.proposal.field}]` : ''}`);
}

const sha12 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
const utcStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

/**
 * The whole run, given what the CLI read. No file is touched and no network is used except through `fetchImpl`.
 * Returns {lines, verdict, raw} where `lines` is the log (it ends with the bare verdict word).
 */
export async function runCensus({ mapText, indexText = null, servedText = null, servedWhy = '', fetchImpl = null, regradeRaw = null, started = new Date(), labHead = 'unknown', clientHead = 'unknown', mapLabel = 'src/legacy/field.js', concurrency = 6, sleep = sleepMs, retries = 2 }) {
  const lines = [];
  const out = (s = '') => lines.push(s);
  let verdict = { word: 'NOT JUDGED', exit: 2, reason: 'the run did not reach a verdict' };
  let raw = null;
  try {
    out(`espn-soccer-logo-census 2026-12-09  (jubilant-bassoon SOCCER_ESPNID against ESPN's CDN, core API and team lists)`);
    out(`run        ${started.toISOString()}   lab HEAD ${String(labHead).slice(0, 12)}`);
    out(`client     ${clientHead}   map ${mapLabel}`);
    out(`mode       ${regradeRaw ? `OFFLINE REGRADE of the responses recorded at ${regradeRaw.stamp || 'an earlier run'}: crest and record statuses below are the RECORDED ones, not read now` : 'LIVE: every status below was read in this run'}`);

    const lit = findLiteral(mapText);
    let parse = lit.ok ? { ok: true, ...parseLiteral(lit.text, lit.line) } : { ok: false, why: lit.why };
    out(`map        ${lit.ok ? `SOCCER_ESPNID at line ${lit.line}, ${lit.text.length} characters sha256:${sha12(lit.text)}` : lit.why}`);
    const builder = builderCount(mapText);
    out(`builder    the page's URL template stands ${builder} time(s) in ${mapLabel} (must be 1): ${BUILDER_TEMPLATE}`);
    let sameCopy = null;
    if (indexText !== null) {
      const li = findLiteral(indexText);
      sameCopy = lit.ok && li.ok && li.text === lit.text;
      out(`index.html ${li.ok ? `literal ${li.text.length} characters sha256:${sha12(li.text)} at line ${li.line}: ${sameCopy ? 'identical to the source copy' : 'DIFFERENT from the source copy'}` : li.why}`);
    } else out('index.html not read (no checkout)');
    const entries = parse.ok ? parse.entries : [], ids = [...new Set(entries.map((e) => e.id))];
    if (parse.ok) {
      out(`literal    ${entries.length} entries, ${ids.length} distinct ids, ${new Set(entries.map((e) => e.key)).size} distinct keys, ${parse.unread.length} unread token(s)`);
      for (const u of parse.unread) out(`  UNREAD line ${u.line}: ${u.why}`);
    }
    // nothing is read from ESPN for an input that cannot be judged whatever ESPN says
    const inputVerdict = composeVerdict({ parse, builder, sameCopy: null, controls: [], lists: {}, uncovered: [], readErrors: [], graded: null, served: null });
    if (!parse.ok || parse.unread.length || entries.length === 0 || builder !== 1) {
      verdict = inputVerdict;
      out(`reason: ${verdict.reason}`);
      out(verdict.word);
      return { lines, verdict, raw };
    }

    let stats = { reads: 0, retried: 0, failed: 0 };
    if (regradeRaw) raw = { cdn: regradeRaw.cdn, rec: regradeRaw.rec, lists: regradeRaw.lists };
    else {
      if (typeof fetchImpl !== 'function') throw new Error('a live run needs a fetch');
      const got = await collect({ ids, fetchImpl, concurrency, retries, sleep });
      raw = got.raw; stats = got.stats;
    }
    if (!regradeRaw) out(`reads      ${stats.reads} reads, ${stats.retried} needed a retry, ${stats.failed} ended in an error`);

    const lists = raw.lists || {};
    out('lists');
    for (const slug of [...REQUIRED_SLUGS, ...EXTRA_SLUGS]) {
      const L = lists[slug];
      out(`  ${slug.padEnd(6)} ${REQUIRED_SLUGS.includes(slug) ? 'required' : 'extra   '}  ${L ? `HTTP ${L.status ?? 'none'}${L.error ? ` (${L.error})` : ''}  ${L.teams ? L.teams.length : 0} teams${L.year !== null && L.year !== undefined ? `  season ${L.year}` : ''}${L.name ? `  ${L.name}` : ''}` : 'not read'}`);
    }
    const controls = readControls(raw);
    out('controls');
    for (const c of controls) out(`  ${c.id} ${c.ok ? 'ok  ' : 'FAIL'} ${c.label}  (${c.detail})`);

    // an id that was read in a team list but not in the core API (a proposal, or an id a corrected map now uses) is named by its list entry
    const recs = { ...Object.fromEntries([...buildListIndex(lists).values()].map((t) => [t.id, { status: 200, error: null, idEcho: true, names: t.names, logo: t.logo || null, from: 'list' }])), ...raw.rec };
    const uncovered = ids.filter((id) => !raw.cdn[id] || !recs[id]);
    const readErrors = [];
    for (const id of ids) {
      if (raw.cdn[id] && raw.cdn[id].error) readErrors.push(`crest ${id}: ${raw.cdn[id].error}`);
      if (raw.rec[id] && raw.rec[id].error) readErrors.push(`record ${id}: ${raw.rec[id].error}`);
    }
    for (const [slug, L] of Object.entries(lists)) if (REQUIRED_SLUGS.includes(slug) && L.error) readErrors.push(`list ${slug}: ${L.error}`);
    const graded = uncovered.length ? null : gradeAll({ entries, raw: { ...raw, rec: recs }, lists });

    let served = null;
    if (servedText !== null || servedWhy) {
      if (servedText === null) served = { state: 'UNREAD', why: servedWhy || 'no answer', checked: entries.length, found: 0 };
      else { const p = servedPairs(servedText, entries); served = { state: p.missing.length ? 'STALE' : 'FRESH', checked: p.checked, found: p.found, missing: p.missing }; }
      out(`served     ${served.state === 'UNREAD' ? `NOT READ (${served.why})` : `${served.found} of ${served.checked} of the map's "key": id pairs stand in the served page text${served.missing && served.missing.length ? `; missing: ${served.missing.slice(0, 6).map((m) => `${m.key}:${m.id}`).join(', ')}${served.missing.length > 6 ? ', ...' : ''}` : ''}`}`);
    }

    if (graded) {
      const rowsById = new Map();
      for (const r of graded.rows) { if (!rowsById.has(r.id)) rowsById.set(r.id, []); rowsById.get(r.id).push(r); }
      out('');
      out(`ids (${graded.groups.length} distinct, worst first)`);
      for (const l of groupLines(graded.groups, rowsById)) out(l);
      out('');
      out('keys that are not a plain MATCH');
      const rl = rowLines(graded.rows);
      if (rl.length) for (const l of rl) out(l); else out('  none');
      if (graded.dupes.length) { out(''); out('duplicate keys'); for (const d of graded.dupes) out(`  ${q(d.key)} lines ${d.lines.join(' and ')}: ids ${d.ids.join(' and ')}${d.conflict ? '  CONFLICT' : '  (same id)'}`); }
    }
    verdict = composeVerdict({ parse, builder, sameCopy, controls, lists, uncovered, readErrors, graded, served });
    out('');
    if (graded) {
      const s = graded.summary;
      out(`coverage: checked ${graded.rows.length} of ${entries.length} map keys on ${s.ids} distinct ids: ${s.match} MATCH, ${s.weak} MATCH-WEAK, ${s.alias} ALIAS-UNVERIFIED (listed above for a person to read, not judged), ${s.failing} failing; ${s.duplicates} duplicate key(s), ${s.conflicts} conflicting`);
    } else out(`coverage: nothing graded (${uncovered.length} id(s) without a recorded read)`);
    out(`lists: ${REQUIRED_SLUGS.filter((s) => lists[s] && lists[s].status === 200).length} of ${REQUIRED_SLUGS.length} required, ${EXTRA_SLUGS.filter((s) => lists[s] && lists[s].status === 200).length} of ${EXTRA_SLUGS.length} extra answered 200`);
    out('not covered: an alias that matches no ESPN name (listed, not judged); a club in none of the lists that were read (judged by its record alone); the pixels of any crest (a 200 is checked for the PNG signature, not decoded); ESPN after this run; the page\'s other soccer logo source (sportsdbTeamLogos)');
    out(`reason: ${verdict.reason}`);
  } catch (e) {
    out('');
    out(`ERROR: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`);
    verdict = { word: 'NOT JUDGED', exit: 2, reason: `the run stopped: ${e && e.message ? e.message : e}` };
    out(`reason: ${verdict.reason}`);
  }
  out(verdict.word);
  return { lines, verdict, raw };
}

// ---------------------------------------------------------------- the self-test: designed inputs, then the whole run against a fake ESPN

function selfTest() {
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `   ${detail}`}`); };
  const J = (x) => JSON.stringify(x);

  // reading the literal
  const SRC = 'const A = 1;\n// not this one\nconst SOCCER_ESPNID = {\n  // ── Premier League ──\n  "arsenal":359,"brighton & hove albion":331,\n  "st. louis city sc":20128, /* block\n comment */ "fc montréal":9720,\n  "ac milan":103,"ac milan":103,\n};\nconst B = 2;\n';
  let lit = findLiteral(SRC);
  check('literal: found, with the line of its opening brace', lit.ok && lit.line === 3 && lit.text.startsWith('{') && lit.text.endsWith('}'), J(lit));
  let p = parseLiteral(lit.text, lit.line);
  check('literal: six pairs (the last two are the duplicate), each with its own line, nothing unread', p.entries.length === 6 && p.unread.length === 0 && p.entries[0].key === 'arsenal' && p.entries[0].id === '359' && p.entries[0].line === 5 && p.entries[5].line === 8 && p.entries[3].key === 'fc montréal' && p.entries[3].line === 7, J(p));
  check('literal: a comment holding braces, quotes and colons does not end or confuse it', (() => { const t = findLiteral('const SOCCER_ESPNID = {\n // a } " : \'\n "x":1 };'); return t.ok && parseLiteral(t.text).entries.length === 1; })(), '');
  check('literal: no declaration is not ok', !findLiteral('const X = {};').ok, '');
  check('literal: two declarations are not ok', !findLiteral('const SOCCER_ESPNID = {"a":1};\nconst SOCCER_ESPNID = {"b":2};').ok, '');
  check('literal: an unclosed literal is not ok', !findLiteral('const SOCCER_ESPNID = {"a":1').ok, '');
  p = parseLiteral('{ a:1, "b":"2", "c":3.5, "d" 4, @ }');
  check('literal: an unquoted key, a string value, a decimal, a missing colon and a stray character are all UNREAD, none skipped', p.entries.length === 0 && p.unread.length === 5, J(p));
  check('builder: counts the template string', builderCount(`x ${BUILDER_TEMPLATE} y`) === 1 && builderCount('none') === 0 && builderCount(`${BUILDER_TEMPLATE}${BUILDER_TEMPLATE}`) === 2, '');

  // names
  check('norm: accents, ampersands and the letters that do not decompose', norm('Atlético Madrid') === 'atletico madrid' && norm('Brighton & Hove Albion') === 'brighton and hove albion' && norm('1. FC Köln') === '1 fc koln' && norm('Bodø/Glimt') === 'bodo glimt', norm('Bodø/Glimt'));
  check('core: club-form words and bare numbers are dropped, the club is not', J(coreTokens('1. FC Köln')) === '["koln"]' && J(coreTokens('Bayer 04 Leverkusen')) === '["bayer","leverkusen"]' && J(coreTokens('AC Milan')) === '["milan"]' && J(coreTokens('Manchester United')) === '["manchester","united"]', '');
  const N = (displayName, o = {}) => ({ displayName, shortDisplayName: o.short ?? displayName, name: o.name ?? displayName, location: o.location ?? displayName, nickname: o.nick ?? '', abbreviation: o.abbr ?? '', slug: '' });
  const ATH = nameForms(N('Athletic Club', { short: 'Athletic', abbr: 'ATH' })), BAR = nameForms(N('Barcelona', { abbr: 'BAR', nick: 'Barça' })), MCI = nameForms(N('Manchester City', { abbr: 'MCI' })), MUN = nameForms(N('Manchester United', { short: 'Man United', abbr: 'MAN' }));
  check('match: Athletic Club is EXACT, Athletic Bilbao is only CONTAINED (shortDisplayName "Athletic")', matchKey('athletic club', ATH)?.kind === 'EXACT' && matchKey('athletic bilbao', ATH)?.kind === 'CONTAINED', J([matchKey('athletic club', ATH), matchKey('athletic bilbao', ATH)]));
  check('match: "fc barcelona" is CORE with Barcelona, "barça" is EXACT with the nickname, "bar" EXACT with the abbreviation only', matchKey('fc barcelona', BAR)?.kind === 'CORE' && matchKey('barça', BAR)?.kind === 'EXACT' && matchKey('bar', BAR)?.kind === 'EXACT' && matchKey('bar', BAR)?.field === 'abbreviation', J(matchKey('fc barcelona', BAR)));
  check('match: Manchester City is not Manchester United, and neither contains the other', matchKey('manchester city', MUN) === null && matchKey('manchester united', MCI) === null, J([matchKey('manchester city', MUN), matchKey('manchester united', MCI)]));
  check('match: an abbreviation never matches by containment', matchKey('bar and grill', BAR) === null && matchKey('ba', BAR) === null, J(matchKey('ba', BAR)));
  check('match: a key made only of club-form words matches nothing but an equal form', matchKey('fc', BAR) === null && matchKey('ac', nameForms(N('AC Milan'))) === null, '');

  // ESPN's shapes, as read from the live API on 2026-12-09 (the two records and the first list item, trimmed to the fields this script reads)
  const REC93 = { id: '93', slug: 'esp.athletic_club', location: 'Athletic Club', name: 'Athletic Club', abbreviation: 'ATH', displayName: 'Athletic Club', shortDisplayName: 'Athletic', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/93.png', rel: ['full', 'default'] }, { href: 'https://a.espncdn.com/i/teamlogos/soccer/500-dark/93.png', rel: ['full', 'dark'] }] };
  const REC83 = { id: '83', slug: 'esp.barcelona', location: 'Barcelona', name: 'Barcelona', nickname: 'Barça', abbreviation: 'BAR', displayName: 'Barcelona', shortDisplayName: 'Barcelona', logos: [{ href: 'https://a.espncdn.com/i/teamlogos/soccer/500/83.png' }] };
  const LIST = (...teams) => ({ sports: [{ id: '600', leagues: [{ id: '740', name: 'Spanish LALIGA', season: { year: 2026 }, slug: 'esp.1', teams: teams.map((t) => ({ team: t })) }] }] });
  const t93 = teamFrom(REC93), t83 = teamFrom(REC83);
  check('shapes: a core record and a list item read to the same team', J(t93) === J(teamFrom({ team: REC93 })) && t93.id === '93' && t93.names.shortDisplayName === 'Athletic' && t93.logo === CDN_URL('93') && t83.names.nickname === 'Barça', J(t93));
  const lf = listFrom(LIST(REC93, REC83));
  check('shapes: a team list reads as year, name and teams', lf && lf.year === 2026 && lf.teams.length === 2 && lf.teams[1]?.id === '83', J(lf));
  check('shapes: a page that is not a team list is null, not an empty list', listFrom({ sports: [] }) === null && listFrom({}) === null && listFrom(null) === null && teamFrom({}) === null && teamFrom(null) === null, '');

  // grading, on designed raw reads. Ids here are designed: 93 and 83 are ESPN's, the rest are not claims about ESPN.
  const png = { status: 200, bytes: 9000, png: true, error: null };
  const gone = { status: 404, bytes: 0, png: false, error: null };
  const REC = (id, names, logo = CDN_URL(id)) => ({ status: 200, error: null, idEcho: true, names, logo });
  const NOREC = { status: 404, error: null, idEcho: false, names: null, logo: null };
  const team = (id, displayName, o) => ({ id: String(id), names: N(displayName, o), logo: CDN_URL(id) });
  const E = (key, id, line = 1) => ({ key, id: String(id), line });
  const verdictsOf = (g) => J(g.rows.map((r) => [r.key, r.verdict]));
  let g = gradeAll({
    entries: [E('athletic bilbao', 77, 1), E('athletic club', 77, 2), E('rayo vallecano', 3843, 3)],
    raw: { cdn: { 77: gone, 3843: gone, 93: png, 3000: png }, rec: { 77: NOREC, 3843: NOREC } },
    lists: { 'esp.1': { status: 200, teams: [team(93, 'Athletic Club', { short: 'Athletic', abbr: 'ATH' }), team(3000, 'Rayo Vallecano', { short: 'Rayo Vallecano', abbr: 'RAY' })] } },
  });
  check('grade: the 2026-12-09 incident. Two 404ing ids are BROKEN; "athletic club" proposes 93 on its own, "athletic bilbao" has no proposal of its own but its id carries the group\'s, "rayo vallecano" proposes its listed id',
    verdictsOf(g) === J([['athletic bilbao', 'BROKEN'], ['athletic club', 'BROKEN'], ['rayo vallecano', 'BROKEN']]) && g.rows[1].proposal?.id === '93' && g.rows[0].proposal === null && g.groups.find((x) => x.id === '77')?.proposals.join() === '93' && g.rows[2].proposal?.id === '3000' && g.summary.failing === 3, verdictsOf(g));
  g = gradeAll({
    entries: [E('sunderland afc', 375, 1), E('sunderland', 375, 2), E('leicester city', 375, 3), E('leicester', 375, 4)],
    raw: { cdn: { 375: png, 366: png }, rec: { 375: REC('375', N('Leicester City', { abbr: 'LEI' })) } },
    lists: { 'eng.1': { status: 200, teams: [team(366, 'Sunderland', { abbr: 'SUN' })] } },
  });
  check('grade: two clubs on one id. The record is Leicester; "leicester city" MATCHes, "leicester" is weak, both Sunderland keys are OTHER-CLUB proposing the id the list gives Sunderland',
    verdictsOf(g) === J([['sunderland afc', 'OTHER-CLUB'], ['sunderland', 'OTHER-CLUB'], ['leicester city', 'MATCH'], ['leicester', 'MATCH-WEAK']]) && g.rows[0].proposal?.id === '366' && g.rows[1].proposal?.id === '366' && g.groups[0].state === 'CONFIRMED' && g.summary.failing === 2, verdictsOf(g));
  g = gradeAll({
    entries: [E('tottenham hotspur', 367, 1), E('tottenham', 367, 2), E('spurs', 367, 3)],
    raw: { cdn: { 367: png }, rec: { 367: REC('367', N('Tottenham Hotspur', { short: 'Tottenham', abbr: 'TOT' })) } }, lists: {},
  });
  check('grade: an alias no ESPN name matches is ALIAS-UNVERIFIED, it passes, and it is counted', verdictsOf(g) === J([['tottenham hotspur', 'MATCH'], ['tottenham', 'MATCH'], ['spurs', 'ALIAS-UNVERIFIED']]) && g.summary.alias === 1 && g.summary.failing === 0, verdictsOf(g));
  g = gradeAll({ entries: [E('koln', 3819, 1), E('1. fc köln', 3819, 2)], raw: { cdn: { 3819: png }, rec: { 3819: REC('3819', N('Bayer Leverkusen', { abbr: 'B04' })) } }, lists: {} });
  check('grade: an id none of whose keys its record names is UNCONFIRMED for every key, none left as an alias', verdictsOf(g) === J([['koln', 'UNCONFIRMED'], ['1. fc köln', 'UNCONFIRMED']]) && g.groups[0].state === 'UNCONFIRMED' && g.summary.alias === 0, verdictsOf(g));
  g = gradeAll({ entries: [E('celta vigo', 3840, 1)], raw: { cdn: { 3840: png, 85: png }, rec: { 3840: REC('3840', N('Real Betis', { abbr: 'BET' })) } }, lists: { 'esp.1': { status: 200, teams: [team(85, 'Celta Vigo', { abbr: 'CEL' })] } } });
  check('grade: a wrong id that answers 200 (another club\'s crest) is OTHER-CLUB with the listed id proposed: the class no 404 judge sees', g.rows[0].verdict === 'OTHER-CLUB' && g.rows[0].proposal?.id === '85' && g.groups[0].proposals.join() === '85', J(g.rows[0]));
  g = gradeAll({ entries: [E('celta vigo', 3840, 1)], raw: { cdn: { 3840: png, 85: gone }, rec: { 3840: REC('3840', N('Real Betis', { abbr: 'BET' })) } }, lists: { 'esp.1': { status: 200, teams: [team(85, 'Celta Vigo', { abbr: 'CEL' })] } } });
  check('grade: a proposal whose own crest does not answer 200 is not proposed (still OTHER-CLUB: the key is not this id)', g.rows[0].verdict === 'OTHER-CLUB' && g.rows[0].proposal === null && /did not answer 200/.test(g.rows[0].detail), J(g.rows[0]));
  g = gradeAll({ entries: [E('inter', 5, 1)], raw: { cdn: { 5: png, 6: png, 7: png }, rec: { 5: REC('5', N('Real Betis', { abbr: 'BET' })) } }, lists: { 'a': { status: 200, teams: [team(6, 'Inter'), team(7, 'Inter')] } } });
  check('grade: a key that names two different listed clubs and not its own is AMBIGUOUS, with no proposal', g.rows[0].verdict === 'AMBIGUOUS' && g.rows[0].proposal === null, J(g.rows[0]));
  g = gradeAll({ entries: [E('gone fc', 9, 1)], raw: { cdn: { 9: png }, rec: { 9: NOREC } }, lists: {} });
  check('grade: a crest with no record is NO-RECORD (fails: nothing to check the name against)', g.rows[0].verdict === 'NO-RECORD' && g.groups[0].state === 'NO-RECORD' && g.summary.failing === 1, J(g.rows[0]));
  g = gradeAll({ entries: [E('x club', 9, 1)], raw: { cdn: { 9: png }, rec: { 9: NOREC } }, lists: { a: { status: 200, teams: [team(9, 'X Club')] } } });
  check('grade: a crest with no record whose own id a list names does not propose itself', g.rows[0].verdict === 'NO-RECORD' && g.rows[0].proposal === null, J(g.rows[0]));
  g = gradeAll({ entries: [E('x', 9, 1)], raw: { cdn: { 9: { status: 200, bytes: 400, png: false, error: null } }, rec: { 9: NOREC } }, lists: {} });
  check('grade: a 200 that is not a PNG is BROKEN, and says so', g.rows[0].verdict === 'BROKEN' && /not a PNG/.test(g.rows[0].detail), J(g.rows[0]));
  g = gradeAll({ entries: [E('x', 9, 1)], raw: { cdn: { 9: { status: null, bytes: null, png: false, error: 'timed out after 25000 ms' } }, rec: { 9: NOREC } }, lists: {} });
  check('grade: a crest that could not be read at all is BROKEN with the read error in its detail', g.rows[0].verdict === 'BROKEN' && /timed out/.test(g.rows[0].detail), J(g.rows[0]));
  g = gradeAll({ entries: [E('barcelona', 83, 1)], raw: { cdn: { 83: png }, rec: { 83: REC('83', N('Barcelona', { abbr: 'BAR' }), 'https://a.espncdn.com/i/teamlogos/soccer/500/84.png') } }, lists: {} });
  check('grade: a record whose own crest is another URL than the page requests is LOGO-MISMATCH', g.rows[0].verdict === 'LOGO-MISMATCH' && g.groups[0].state === 'LOGO-MISMATCH', J(g.rows[0]));
  g = gradeAll({ entries: [E('lyon', 5765, 1), E('olympique lyonnais', 5765, 2)], raw: { cdn: { 5765: png, 167: png }, rec: { 5765: REC('5765', N('Lyon'), 'https://a.espncdn.com/i/teamlogos/ncaa/500/56.png') } }, lists: { 'fra.1': { status: 200, teams: [team(167, 'Lyon', { abbr: 'LYON' })] } } });
  check('grade: the 2026-12-09 Lyon row. Id 5765 is another entity that carries the name (an NCAA team): "lyon" is LOGO-MISMATCH and proposes the id the list gives the club, its alias has none of its own and the group carries the proposal',
    g.rows[0].verdict === 'LOGO-MISMATCH' && g.rows[0].proposal?.id === '167' && g.rows[1].verdict === 'LOGO-MISMATCH' && g.rows[1].proposal === null && g.groups[0].proposals.join() === '167', J(g.rows));
  g = gradeAll({ entries: [E('barcelona', 83, 1)], raw: { cdn: { 83: png }, rec: { 83: REC('83', N('Barcelona', { abbr: 'BAR' }), CDN_URL(84)) } }, lists: { 'esp.1': { status: 200, teams: [team(83, 'Barcelona', { abbr: 'BAR' })] } } });
  check('grade: a LOGO-MISMATCH row whose only listed club is its own id proposes nothing (a club does not propose itself)', g.rows[0].verdict === 'LOGO-MISMATCH' && g.rows[0].proposal === null, J(g.rows[0]));
  g = gradeAll({ entries: [E('barcelona', 83, 1)], raw: { cdn: { 83: png }, rec: { 83: { status: 200, error: null, idEcho: false, names: N('Barcelona'), logo: CDN_URL(83) } } }, lists: {} });
  check('grade: a record that answers as another id is no record (premise 4)', g.rows[0].verdict === 'NO-RECORD', J(g.rows[0]));
  g = gradeAll({ entries: [E('ac milan', 103, 1), E('milan', 103, 2), E('ac milan', 103, 3), E('lyon', 5, 4), E('lyon', 6, 5)], raw: { cdn: { 103: png, 5: png, 6: png }, rec: { 103: REC('103', N('AC Milan')), 5: REC('5', N('Lyon')), 6: REC('6', N('Lyon')) } }, lists: {} });
  check('grade: a repeated key with the same id is a duplicate and passes; with two ids it is a conflict', g.dupes.length === 2 && g.dupes[0].conflict === false && g.dupes[1].conflict === true && g.summary.conflicts === 1 && g.summary.duplicates === 2, J(g.dupes));
  g = gradeAll({ entries: [E('fc barcelona', 83, 1), E('barcelona', 83, 2)], raw: { cdn: { 83: png }, rec: { 83: REC('83', N('Barcelona', { abbr: 'BAR' })) } }, lists: {} });
  check('grade: the ordinary good id is MATCH for both its keys and CONFIRMED', verdictsOf(g) === J([['fc barcelona', 'MATCH'], ['barcelona', 'MATCH']]) && g.groups[0].state === 'CONFIRMED' && g.summary.failing === 0, verdictsOf(g));
  g = gradeAll({ entries: [E('athletic bilbao', 93, 1)], raw: { cdn: { 93: png }, rec: { 93: REC('93', N('Athletic Club', { short: 'Athletic', abbr: 'ATH' })) } }, lists: {} });
  check('grade: an id only a weak match names is CONFIRMED-WEAK and passes (listed for a person)', g.rows[0].verdict === 'MATCH-WEAK' && g.groups[0].state === 'CONFIRMED-WEAK' && g.summary.failing === 0, J(g.rows[0]));
  g = gradeAll({ entries: [E('new york city', 1, 1)], raw: { cdn: { 1: png, 2: png }, rec: { 1: REC('1', N('New York City FC', { abbr: 'NYC' })) } }, lists: { 'usa.1': { status: 200, teams: [team(2, 'New York Red Bulls')] } } });
  check('grade: a key that is CORE with its own record is MATCH even when another listed club shares two of its words', g.rows[0].verdict === 'MATCH' && g.rows[0].proposal === null, J(g.rows[0]));

  // the controls, on the designed raw reads
  const rawOk = { cdn: { 83: png, 99999999: gone }, rec: { 83: REC('83', N('Barcelona', { abbr: 'BAR', nick: 'Barça' })), 99999999: NOREC }, lists: {} };
  let cs = readControls(rawOk);
  check('controls: C0, C1 and C2 all read ok on a good raw', cs.length === 3 && cs.every((c) => c.ok), J(cs));
  cs = readControls({ ...rawOk, cdn: { ...rawOk.cdn, 83: gone } });
  check('controls: C0 fails when the known club\'s crest does not answer 200', !cs[0].ok && cs[1].ok && cs[2].ok, J(cs));
  cs = readControls({ ...rawOk, rec: { ...rawOk.rec, 83: REC('83', N('Real Madrid')) } });
  check('controls: C0 fails when the known id is not named by the key', !cs[0].ok, J(cs));
  cs = readControls({ ...rawOk, cdn: { ...rawOk.cdn, 99999999: png } });
  check('controls: C1 fails when the missing id answers 200', !cs[1].ok && cs[0].ok, J(cs));
  cs = readControls({ ...rawOk, cdn: { ...rawOk.cdn, 99999999: { status: null, bytes: null, png: false, error: 'timed out' } } });
  check('controls: C1 fails on a read error: a timeout is not "missing"', !cs[1].ok, J(cs));

  // the verdict
  const okParse = { ok: true, entries: [E('a', 1)], unread: [] };
  const okControls = [{ id: 'C0', ok: true }, { id: 'C1', ok: true }, { id: 'C2', ok: true }];
  const okLists = Object.fromEntries(REQUIRED_SLUGS.map((s) => [s, { status: 200, teams: new Array(MIN_TEAMS).fill({}) }]));
  const okGraded = { rows: [{ key: 'a', id: '1', verdict: 'MATCH' }], groups: [{ id: '1', state: 'CONFIRMED' }], dupes: [], summary: { conflicts: 0, ids: 1 } };
  const base = { parse: okParse, builder: 1, sameCopy: true, controls: okControls, lists: okLists, uncovered: [], readErrors: [], graded: okGraded, served: null };
  let v = composeVerdict(base);
  check('verdict: everything read and nothing failing is PASS (exit 0)', v.word === 'PASS' && v.exit === 0, J(v));
  v = composeVerdict({ ...base, graded: { ...okGraded, rows: [{ key: 'a', id: '1', verdict: 'OTHER-CLUB' }], groups: [{ id: '1', state: 'CONFIRMED' }] } });
  check('verdict: one failing key is FAIL (exit 1) and names its id', v.word === 'FAIL' && v.exit === 1 && /id\(s\): 1/.test(v.reason), J(v));
  v = composeVerdict({ ...base, graded: { ...okGraded, groups: [{ id: '1', state: 'UNCONFIRMED' }] } });
  check('verdict: a group that is not confirmed is FAIL even when no row names a failing verdict', v.word === 'FAIL', J(v));
  v = composeVerdict({ ...base, graded: { ...okGraded, summary: { conflicts: 1, ids: 1 } } });
  check('verdict: a key twice with two ids is FAIL', v.word === 'FAIL' && /twice/.test(v.reason), J(v));
  v = composeVerdict({ ...base, controls: [{ id: 'C0', ok: true }, { id: 'C1', ok: false }, { id: 'C2', ok: true }], graded: { ...okGraded, rows: [{ verdict: 'OTHER-CLUB' }] } });
  check('verdict: a control that does not read as it must is VOID (exit 2), even over a failing row', v.word === 'VOID' && v.exit === 2 && /C1/.test(v.reason), J(v));
  v = composeVerdict({ ...base, lists: { ...okLists, 'eng.1': { status: 500, teams: [] } } });
  check('verdict: a top-flight list that did not answer is NOT JUDGED', v.word === 'NOT JUDGED' && /eng\.1/.test(v.reason), J(v));
  v = composeVerdict({ ...base, lists: { ...okLists, 'eng.1': { status: 200, teams: [{}, {}] } } });
  check('verdict: a top-flight list of two teams is not a list', v.word === 'NOT JUDGED', J(v));
  v = composeVerdict({ ...base, lists: { ...okLists, 'eng.2': { status: 404, teams: [] } } });
  check('verdict: a lower-tier list that did not answer does not stop the run', v.word === 'PASS', J(v));
  v = composeVerdict({ ...base, parse: { ok: true, entries: [E('a', 1)], unread: [{ line: 9, why: 'x' }] } });
  check('verdict: one unread token of the literal is NOT JUDGED and says its line', v.word === 'NOT JUDGED' && /line 9/.test(v.reason), J(v));
  v = composeVerdict({ ...base, parse: { ok: true, entries: [], unread: [] } });
  check('verdict: an empty literal is NOT JUDGED, never PASS', v.word === 'NOT JUDGED', J(v));
  v = composeVerdict({ ...base, parse: { ok: false, why: 'no declaration' } });
  check('verdict: no literal is NOT JUDGED', v.word === 'NOT JUDGED' && /no declaration/.test(v.reason), J(v));
  v = composeVerdict({ ...base, builder: 0 });
  check('verdict: a builder template that is not in the source is NOT JUDGED', v.word === 'NOT JUDGED' && /template/.test(v.reason), J(v));
  v = composeVerdict({ ...base, builder: 2 });
  check('verdict: a builder template twice is NOT JUDGED', v.word === 'NOT JUDGED', J(v));
  v = composeVerdict({ ...base, sameCopy: false });
  check('verdict: an index.html literal that differs from the source is FAIL', v.word === 'FAIL' && /index\.html/.test(v.reason), J(v));
  v = composeVerdict({ ...base, uncovered: ['5', '6'] });
  check('verdict: an id with no recorded read is NOT JUDGED', v.word === 'NOT JUDGED' && /5, 6/.test(v.reason), J(v));
  v = composeVerdict({ ...base, readErrors: ['crest 5: timed out'] });
  check('verdict: a read that failed on the network is NOT JUDGED, not a pass and not a fail', v.word === 'NOT JUDGED' && /network/.test(v.reason), J(v));
  v = composeVerdict({ ...base, graded: { ...okGraded, rows: [] } });
  check('verdict: fewer rows than entries is NOT JUDGED', v.word === 'NOT JUDGED' && /0 of 1/.test(v.reason), J(v));
  v = composeVerdict({ ...base, served: { state: 'STALE', found: 3, checked: 4 } });
  check('verdict: a served page that lacks pairs is FAIL', v.word === 'FAIL' && /3 of 4/.test(v.reason), J(v));
  v = composeVerdict({ ...base, served: { state: 'UNREAD', why: 'HTTP 500' } });
  check('verdict: a served page asked for and not read is NOT JUDGED', v.word === 'NOT JUDGED', J(v));
  v = composeVerdict({ ...base, served: { state: 'FRESH', found: 4, checked: 4 } });
  check('verdict: a served page that carries every pair does not change PASS', v.word === 'PASS', J(v));

  // the served page
  const html = '<script>const x={"arsenal":359,"st. louis city sc": 20128,\'ac milan\':103,"brighton":3310};</script>';
  const sp = servedPairs(html, [E('arsenal', 359), E('st. louis city sc', 20128), E('ac milan', 103), E('brighton', 331), E('chelsea', 363)]);
  check('served: finds quoted pairs with either quote and any spacing, not a longer id that starts the same, not an absent key', sp.found === 3 && sp.missing.map((m) => m.key).join() === 'brighton,chelsea', J(sp));
  // the deployed page is esbuild's output, not field.js: it writes a non-ASCII character as an escape ("alavés" as "alav\xE9s"), which the 2026-12-09 build in a scratch copy of the client showed
  const escHtml = 'const x={"alav\\xE9s": 96,"fc bayern m\\xFCnchen":132,"dinamo \\u0107":7,"\\u{E9}toile":8,"\\u{1F600}":9};';
  const spEsc = servedPairs(escHtml, [E('alavés', 96), E('fc bayern münchen', 132), E('dinamo ć', 7), E('étoile', 8), E('\u{1F600}', 9), E('alaves', 96)]);
  check('served: a key the bundler wrote as an escape (\\xNN, \\uNNNN, \\u{N}) is found under its own spelling, and the unaccented spelling of it is not', spEsc.found === 5 && spEsc.missing.map((m) => m.key).join() === 'alaves', J(spEsc));
  const asciiHtml = 'const s="\\x22arsenal\\x22: 359 and \\x27chelsea\\x27: 363 and \\u0022brighton\\u0022: 331";';
  const spAscii = servedPairs(asciiHtml, [E('arsenal', 359), E('chelsea', 363), E('brighton', 331)]);
  check('served: an escape of an ASCII character is left as written, so a quote written as an escape inside a string does not make a pair', spAscii.found === 0 && spAscii.missing.length === 3, J(spAscii));

  // the reads, against a fake fetch
  const fakeRes = (status, body) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body ?? ''));
    return { status, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  };
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
  const calls = { n: 0, inFlight: 0, max: 0, flaky: 0 };
  const cdnStatus = { 83: 200, 93: 200, 96: 200, 77: 404, 99999999: 404 };
  const fake = async (url) => {
    calls.n++; calls.inFlight++; calls.max = Math.max(calls.max, calls.inFlight);
    await new Promise((r) => setTimeout(r, 2));
    calls.inFlight--;
    let m;
    if ((m = /teamlogos\/soccer\/500\/(\d+)\.png$/.exec(url))) {
      const id = m[1];
      if (id === '96' && calls.flaky++ === 0) throw Object.assign(new Error('socket hang up'), { name: 'TypeError' });
      const st = cdnStatus[id] ?? 404;
      return st === 200 ? fakeRes(200, PNG) : fakeRes(st, '');
    }
    if ((m = /soccer\/teams\/(\d+)$/.exec(url))) {
      const rec = { 83: REC83, 93: REC93, 96: { id: '96', displayName: 'Alavés', shortDisplayName: 'Alavés', name: 'Alavés', location: 'Alavés', abbreviation: 'ALA', logos: [{ href: CDN_URL('96') }] } }[m[1]];
      return rec ? fakeRes(200, rec) : fakeRes(404, '');
    }
    if (/\/soccer\/esp\.1\/teams/.test(url)) return fakeRes(200, LIST(REC93, REC83, { id: '96', displayName: 'Alavés', shortDisplayName: 'Alavés', name: 'Alavés', location: 'Alavés', abbreviation: 'ALA', logos: [{ href: CDN_URL('96') }] }, ...Array.from({ length: 8 }, (_, i) => ({ id: String(500 + i), displayName: `Club ${i}`, shortDisplayName: `Club ${i}`, name: `Club ${i}`, location: `Club ${i}`, abbreviation: `C0${i}`, logos: [] }))));
    const other = /\/soccer\/(eng\.1|ger\.1|fra\.1|ita\.1|usa\.1)\/teams/.exec(url);
    if (other) { const at = REQUIRED_SLUGS.indexOf(other[1]); return fakeRes(200, LIST(...Array.from({ length: 12 }, (_, i) => ({ id: String(700 + at * 100 + i), displayName: `${other[1]} Team ${i}`, shortDisplayName: `T${at}${i}`, name: `T${at}${i}`, location: `T${at}${i}`, abbreviation: `Q${at}${i}`, logos: [] })))); }
    return fakeRes(404, '');
  };
  const MAP = 'const SOCCER_ESPNID = {\n  "fc barcelona":83,"barcelona":83,\n  "athletic bilbao":77,"athletic club":77,\n  "deportivo alavés":96,"alavés":96,\n};\nfunction g(){ return `' + BUILDER_TEMPLATE + '`; }\n';
  const rehearse = async (over = {}) => {
    calls.n = 0; calls.max = 0; calls.flaky = 0;
    return runCensus({ mapText: MAP, indexText: MAP, fetchImpl: fake, started: new Date('2026-12-09T10:00:00Z'), labHead: 'abcdef0123456789', clientHead: 'c0ffee', sleep: async () => {}, concurrency: 3, ...over });
  };
  return (async () => {
    let r = await rehearse();
    const text = r.lines.join('\n');
    check('run: a fake ESPN with the incident in it ends FAIL (exit 1): 77 does not answer 200', r.verdict.word === 'FAIL' && r.verdict.exit === 1 && r.lines[r.lines.length - 1] === 'FAIL', r.verdict.reason);
    check('run: the log names the broken id, its two keys, and the id the list proposes (93)', /77\s+BROKEN/.test(text) && /athletic club=BROKEN/.test(text) && /proposes 93/.test(text) && /=> 93 "Athletic Club"/.test(text), text.slice(0, 1500));
    check('run: the coverage line says checked N of N, with the alias and weak counts', /coverage: checked 6 of 6 map keys on 3 distinct ids: \d+ MATCH, \d+ MATCH-WEAK, \d+ ALIAS-UNVERIFIED/.test(text), text.split('\n').filter((l) => /coverage/.test(l)).join('|'));
    check('run: the controls are printed and read ok', /C0 ok/.test(text) && /C1 ok/.test(text) && /C2 ok/.test(text), text);
    check('run: a read that threw once is retried, and the log counts it, and nothing ended in an error', /, 1 needed a retry, 0 ended in an error/.test(text), text.split('\n').filter((l) => /reads/.test(l)).join('|'));
    check('run: reads are limited to the pool size (3)', calls.max <= 3, `max in flight ${calls.max}`);
    check('run: the lists and the live mode are printed, the end of the log is the bare verdict', /LIVE: every status below was read in this run/.test(text) && /esp\.1\s+required\s+HTTP 200/.test(text) && /eng\.2\s+extra\s+HTTP 404/.test(text) && r.lines[r.lines.length - 1] === r.verdict.word, text);
    check('run: the raw is returned for the committed evidence and holds the crests (every listed team too), the records of the map\'s ids and the lists', r.raw && r.raw.cdn['77']?.status === 404 && r.raw.cdn['93']?.status === 200 && r.raw.rec['83']?.idEcho === true && r.raw.rec['77']?.status === 404 && r.raw.rec['77']?.idEcho === false && r.raw.rec['93'] === undefined && r.raw.lists['esp.1'].teams.length === 11, J(Object.keys(r.raw || {})));
    // a 200 that is not a PNG (a soft 404 page) is read as such
    const soft = await collect({ ids: ['5'], fetchImpl: async (url) => (/soccer\/500\/5\.png$/.test(url) ? fakeRes(200, '<html>not found</html>') : fakeRes(404, '')), concurrency: 2, sleep: async () => {} });
    check('collect: a 200 that is not a PNG (a soft 404 page) reads png false, with the status kept', soft.raw.cdn['5']?.status === 200 && soft.raw.cdn['5']?.png === false && soft.raw.cdn['5']?.bytes > 0, J(soft.raw.cdn['5']));
    // the same raw, graded offline against a fixed map: the fix for the incident
    const FIXED = MAP.replace('"athletic bilbao":77,"athletic club":77', '"athletic bilbao":93,"athletic club":93');
    r = await runCensus({ mapText: FIXED, indexText: FIXED, regradeRaw: { stamp: 'designed', ...(await rehearse()).raw }, started: new Date('2026-12-09T10:00:00Z') });
    check('regrade: the corrected map passes offline against the recorded reads, and the log says the statuses are recorded', r.verdict.word === 'PASS' && /OFFLINE REGRADE/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason}`);
    r = await runCensus({ mapText: FIXED.replace('"alavés":96', '"alavés":97'), regradeRaw: { stamp: 'designed', ...(await rehearse()).raw }, started: new Date('2026-12-09T10:00:00Z') });
    check('regrade: an id the recorded reads do not cover is NOT JUDGED, never a pass', r.verdict.word === 'NOT JUDGED' && /97/.test(r.verdict.reason), `${r.verdict.word} ${r.verdict.reason}`);
    r = await rehearse({ mapText: MAP.replace(BUILDER_TEMPLATE, 'x'), indexText: null });
    check('run: a source whose builder template is gone is NOT JUDGED before any read', r.verdict.word === 'NOT JUDGED' && calls.n === 0 && /template/.test(r.verdict.reason), `${r.verdict.word} ${r.verdict.reason} reads ${calls.n}`);
    r = await rehearse({ mapText: MAP.replace('"alavés":96,', '"alavés":96.5,') });
    check('run: a literal with a token the scan cannot read is NOT JUDGED before any read, naming the token', r.verdict.word === 'NOT JUDGED' && calls.n === 0 && /alavés/.test(r.lines.join('\n')) && /UNREAD line/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason} reads ${calls.n}`);
    r = await rehearse({ mapText: FIXED, indexText: FIXED.replace('"alavés":96', '"alavés":97') });
    check('run: an index.html whose literal differs is FAIL, on a map that would otherwise PASS, and the log says which', r.verdict.word === 'FAIL' && /index\.html carries a different/.test(r.verdict.reason) && /DIFFERENT from the source copy/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason}`);
    r = await rehearse({ mapText: 'const nothing = 1;' });
    check('run: a source with no literal is NOT JUDGED and makes no read', r.verdict.word === 'NOT JUDGED' && calls.n === 0, `${r.verdict.word} reads ${calls.n}`);
    const fixedPairs = '<html>"fc barcelona":83 "barcelona":83 "athletic bilbao":93 "athletic club":93 "deportivo alavés":96 "alavés":96</html>';
    r = await rehearse({ mapText: FIXED, indexText: FIXED, servedText: fixedPairs });
    check('run: the corrected map against the fake ESPN, with a served page that carries every pair, is PASS (exit 0) and the log says so', r.verdict.word === 'PASS' && r.verdict.exit === 0 && /6 of 6 of the map's "key": id pairs stand in the served page text/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason}`);
    r = await rehearse({ mapText: FIXED, indexText: FIXED, servedText: fixedPairs.replace('"athletic club":93', '"athletic club":77') });
    check('run: the same map against a served page still carrying the old id is FAIL, and the log names the missing pair', r.verdict.word === 'FAIL' && /served page carries 5 of 6/.test(r.verdict.reason) && /missing: athletic club:93/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason}`);
    r = await rehearse({ mapText: FIXED, indexText: FIXED, servedWhy: 'HTTP 503' });
    check('run: a served page that was asked for and not read is NOT JUDGED', r.verdict.word === 'NOT JUDGED' && /NOT READ \(HTTP 503\)/.test(r.lines.join('\n')), `${r.verdict.word} ${r.verdict.reason}`);
    r = await rehearse({ fetchImpl: async () => { throw new Error('offline'); } });
    check('run: with every read failing the run is VOID or NOT JUDGED (a dead network is not a verdict on the map), exit 2, the log ends with the word', r.verdict.exit === 2 && ['VOID', 'NOT JUDGED'].includes(r.verdict.word) && r.lines[r.lines.length - 1] === r.verdict.word, `${r.verdict.word} ${r.verdict.reason}`);

    const failed = results.filter((x) => !x.ok).length;
    console.log(`${results.length - failed}/${results.length} checks passed`);
    return failed === 0;
  })();
}

// ---------------------------------------------------------------- entry

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
  const has = (name) => argv.includes(name);
  const clientArg = arg('--client'), servedArg = arg('--served'), regradeArg = arg('--regrade'), outDir = arg('--out-dir') || 'outbox';
  if (!clientArg) { console.error('--client <a jubilant-bassoon checkout> is required'); return 2; }
  if (servedArg && regradeArg) { console.error('--served is a live read of the deployed page and is not used with --regrade'); return 2; }
  const client = path.resolve(clientArg);
  const mapPath = path.join(client, 'src/legacy/field.js'), indexPath = path.join(client, 'index.html');
  for (const f of [mapPath, indexPath]) if (!fs.existsSync(f)) { console.error(`${f} is missing`); return 2; }
  const git = (cwd, ...a) => { try { return execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'not a git checkout'; } };
  const started = new Date();
  let servedText = null, servedWhy = '';
  if (servedArg) {
    try {
      const res = await fetch(servedArg, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
      if (res.status === 200) servedText = await res.text(); else servedWhy = `HTTP ${res.status}`;
    } catch (e) { servedWhy = String(e && e.message ? e.message : e); }
  }
  const regradeRaw = regradeArg ? JSON.parse(fs.readFileSync(regradeArg, 'utf8')) : null;
  const res = await runCensus({
    mapText: fs.readFileSync(mapPath, 'utf8'), indexText: fs.readFileSync(indexPath, 'utf8'), servedText, servedWhy,
    fetchImpl: regradeRaw ? null : fetch, regradeRaw, started, labHead: git(process.cwd(), 'rev-parse', 'HEAD'), clientHead: git(client, 'rev-parse', 'HEAD'),
  });
  for (const l of res.lines) console.log(l);
  if (!has('--no-log')) {
    fs.mkdirSync(outDir, { recursive: true });
    const stamp = utcStamp(started), kind = regradeRaw ? 'regrade' : 'census';
    const file = path.join(outDir, `espn-soccer-logo-${kind}-${stamp}.txt`);
    fs.writeFileSync(file, res.lines.join('\n') + '\n');
    console.log(`log: ${file}`);
    if (!regradeRaw && res.raw) {
      const rawFile = path.join(outDir, `espn-soccer-logo-census-raw-${stamp}.json`);
      fs.writeFileSync(rawFile, JSON.stringify({ stamp: started.toISOString(), ...res.raw }) + '\n');
      console.log(`raw: ${rawFile}`);
    }
  }
  return res.verdict.exit;
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) selfTest().then((ok) => process.exit(ok ? 0 : 1), (e) => { console.error(e); process.exit(1); });
  else main(argv).then((code) => process.exit(code), (e) => { console.error(e); process.exit(2); });
}
