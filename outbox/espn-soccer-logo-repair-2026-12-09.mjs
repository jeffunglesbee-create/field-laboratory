#!/usr/bin/env node
// The repair of the client's SOCCER_ESPNID map, 2026-12-09 (CC-CMD 2026-12-09, "the soccer logo ids"). A one-time tool, kept as the record of HOW each id was chosen.
//
//   node outbox/espn-soccer-logo-repair-2026-12-09.mjs --client <checkout> --raw outbox/espn-soccer-logo-census-raw-<UTC>.json [--write]
//
// It reads the client's map (src/legacy/field.js), grades it with the census's own grader against the RECORDED ESPN reads, and decides every key. Nothing is read from ESPN here and no id comes from memory:
//   KEEP      MATCH, MATCH-WEAK and ALIAS-UNVERIFIED rows stay as they are.
//   PROPOSAL  a failing row takes the id ESPN's team list gives the club its key names (EXACT or CORE name, crest answers 200, one id): the census's own proposal. When the grader gave a failing row
//             no proposal of its own (a LOGO-MISMATCH row: the grader has no proposal branch for it, found by this run), the same rule is applied here to the row's list hits.
//   ALIAS_OF  a failing row with no proposal of its own takes the NEW id of a sibling key that stood on the SAME original id (the author grouped them). Each pair below was read by a person: both
//             spellings name one club. The regrade lists these rows as ALIAS-UNVERIFIED (pass, "listed for a person to read, not judged"): this table IS that reading.
//   REMOVE    a failing row with neither is deleted: the page draws its initials badge for an unmapped club (getTeamLogo returns null), which is what it drew for a 404 anyway, and never a wrong crest.
// Every failing key must stand in exactly one of PROPOSAL, ALIAS_OF or REMOVE, and every key of ALIAS_OF and REMOVE must really be a failing key without a proposal of its own, or the tool stops
// and writes nothing. The new text is parsed by the census's own parser and must equal the decided list, pair for pair and in order.

import fs from 'node:fs';
import path from 'node:path';
import { findLiteral, parseLiteral, gradeAll, buildListIndex, FAIL_VERDICTS } from '../scripts/espn-soccer-logo-census.mjs';

// [alias key, sibling key on the same original id, what a person read]. Both spellings name one club.
export const ALIAS_OF = [
  ['athletic bilbao', 'athletic club', 'Athletic Club is the club English writing calls Athletic Bilbao'],
  ['real mallorca', 'mallorca', 'Real Mallorca is Mallorca'],
  ['deportivo alavés', 'alavés', 'Deportivo Alavés is Alavés'],
  ['celta', 'celta vigo', 'Celta is Celta Vigo'],
  ['hertha bsc', 'hertha berlin', 'Hertha BSC is Hertha Berlin'],
  ['olympique lyonnais', 'lyon', 'Olympique Lyonnais is Lyon'],
  ['olympique de marseille', 'marseille', 'Olympique de Marseille is Marseille'],
  ['losc lille', 'lille', 'LOSC Lille is Lille'],
  ['stade brestois 29', 'brest', 'Stade Brestois 29 is Brest'],
  ['rc strasbourg alsace', 'rc strasbourg', 'RC Strasbourg Alsace is RC Strasbourg'],
  ['montpellier hsc', 'montpellier', 'Montpellier HSC is Montpellier'],
  ['clermont', 'clermont foot 63', 'Clermont is Clermont Foot 63'],
  ['atalanta bc', 'atalanta', 'Atalanta BC is Atalanta'],
  ['acf fiorentina', 'fiorentina', 'ACF Fiorentina is Fiorentina'],
  ['uc sampdoria', 'sampdoria', 'UC Sampdoria is Sampdoria'],
  ['los angeles galaxy', 'la galaxy', 'Los Angeles Galaxy is LA Galaxy'],
  ['los angeles fc', 'lafc', 'Los Angeles FC is LAFC'],
  ['new york red bulls', 'red bull new york', 'New York Red Bulls is Red Bull New York (ESPN writes it the second way)'],
];

// Keys no id can be verified for. What ESPN's lists name them is recorded so the next decision starts from evidence.
export const REMOVE = [
  ['1. fc köln', 'ESPN lists "FC Cologne" (ger.1, 122); no key of this id is spelled the way ESPN spells it, so no key confirms the id'],
  ['köln', 'same group: ESPN lists "FC Cologne" (122)'],
  ['koln', 'same group: ESPN lists "FC Cologne" (122)'],
  ['hamburger sv', 'ESPN lists "Hamburg SV" (ger.1, 127); no key of this id is spelled the way ESPN spells it'],
  ['hamburger', 'same group: ESPN lists "Hamburg SV" (127)'],
  ['us salernitana 1919', 'in none of the thirteen lists read (an id only a crest read could confirm)'],
  ['salernitana', 'same group: in none of the thirteen lists read'],
  ['dc united', 'ESPN lists "D.C. United" (usa.1, 193); the census\'s name comparison reads "d c united" for it, so the key matches nothing'],
];

const cdnOkOf = (raw) => (id) => !!(raw.cdn[id] && raw.cdn[id].status === 200 && raw.cdn[id].png === true);

/** The unique id among `hits` whose crest answers 200 (the census's rule), or null. */
const proposalOfHits = (hits, cdnOk) => {
  const ids = [...new Set(hits.filter((h) => cdnOk(h.id)).map((h) => h.id))];
  return ids.length === 1 ? hits.find((h) => h.id === ids[0]) : null;
};

/** Decide every key. Returns {decisions: [{key, oldId, action, newId, why}], errors: []}. Pure. */
export function decide({ entries, raw }) {
  const errors = [];
  const lists = raw.lists || {};
  const recs = { ...Object.fromEntries([...buildListIndex(lists).values()].map((t) => [t.id, { status: 200, error: null, idEcho: true, names: t.names, logo: t.logo || null, from: 'list' }])), ...raw.rec };
  const graded = gradeAll({ entries, raw: { ...raw, rec: recs }, lists });
  const cdnOk = cdnOkOf(raw);
  const aliasOf = new Map(ALIAS_OF.map(([k, sib, why]) => [k, { sib, why }]));
  const remove = new Map(REMOVE);
  const rowOf = new Map();
  for (const r of graded.rows) if (!rowOf.has(r.key)) rowOf.set(r.key, r);

  const decisions = new Map();
  // pass 1: keep, proposal (the grader's, or the same rule on the row's own list hits)
  for (const r of graded.rows) {
    if (decisions.has(r.key)) continue;
    if (!FAIL_VERDICTS.has(r.verdict)) { decisions.set(r.key, { key: r.key, oldId: r.id, action: 'KEEP', newId: r.id, why: r.verdict }); continue; }
    const own = r.proposal || proposalOfHits(r.hits || [], cdnOk);
    if (own) decisions.set(r.key, { key: r.key, oldId: r.id, action: 'PROPOSAL', newId: own.id, why: `${r.verdict}: ESPN's list names "${own.name}" (${own.kind} ${own.field})${r.proposal ? '' : ', rule applied by this tool: the grader proposes nothing for this verdict'}` });
  }
  // the tables must name only failing keys that have no proposal of their own
  for (const [k] of [...aliasOf, ...remove]) {
    const r = rowOf.get(k);
    if (!r) errors.push(`${JSON.stringify(k)} is in a table but is not a key of the map`);
    else if (!FAIL_VERDICTS.has(r.verdict)) errors.push(`${JSON.stringify(k)} is in a table but grades ${r.verdict}, not failing`);
    else if (decisions.has(k)) errors.push(`${JSON.stringify(k)} is in a table but already has a proposal of its own (${decisions.get(k).newId})`);
  }
  for (const k of aliasOf.keys()) if (remove.has(k)) errors.push(`${JSON.stringify(k)} is in both tables`);
  // pass 2: aliases take the sibling's new id (sibling decided in pass 1, on the same original id)
  for (const [k, { sib, why }] of aliasOf) {
    const r = rowOf.get(k), s = decisions.get(sib);
    if (!r || decisions.has(k)) continue;
    if (!s) { errors.push(`${JSON.stringify(k)}: its sibling ${JSON.stringify(sib)} has no decision`); continue; }
    if (rowOf.get(sib).id !== r.id) { errors.push(`${JSON.stringify(k)} stands on id ${r.id}, its sibling ${JSON.stringify(sib)} on ${rowOf.get(sib).id}: not the same original group`); continue; }
    decisions.set(k, { key: k, oldId: r.id, action: 'ALIAS_OF', newId: s.newId, why: `${why}; takes the id of ${JSON.stringify(sib)}` });
  }
  for (const [k, why] of remove) {
    const r = rowOf.get(k);
    if (r && !decisions.has(k)) decisions.set(k, { key: k, oldId: r.id, action: 'REMOVE', newId: null, why });
  }
  for (const r of graded.rows) if (!decisions.has(r.key)) errors.push(`${JSON.stringify(r.key)} (${r.verdict}, id ${r.id}) is in no table and has no proposal: unclassified`);
  return { decisions, errors, graded };
}

/** The literal text with `decisions` applied: ids replaced, removed pairs cut (with their comma, and a line left empty). Offsets-safe: comments are blanked for the scan only. */
export function rewrite(text, decisions) {
  const blank = text.replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length)).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const re = /"((?:[^"\\]|\\.)*)"(\s*):(\s*)(\d+)/g;
  const edits = [];
  let m;
  while ((m = re.exec(blank))) {
    const key = m[1];
    const d = decisions.get(key);
    if (!d) throw new Error(`no decision for key ${JSON.stringify(key)} at offset ${m.index}`);
    edits.push({ start: m.index, end: m.index + m[0].length, key, d, head: `"${key}"${m[2]}:${m[3]}` });
  }
  let out = text;
  for (const e of edits.slice().reverse()) {
    if (e.d.action === 'REMOVE') {
      let end = e.end;
      if (out[end] === ',') end++;
      while (out[end] === ' ' || out[end] === '\t') end++;
      out = out.slice(0, e.start) + out.slice(end);
    } else if (e.d.newId !== e.d.oldId) out = out.slice(0, e.start) + e.head + e.d.newId + out.slice(e.end);
  }
  // a line the cuts left holding only spaces goes with its newline; no line of the original map held only spaces (the dry run prints the line count)
  return out.replace(/\n[ \t]+(?=\n)/g, '');
}

/** What parseLiteral must read back: every kept, proposed or aliased key in the original order, once per original entry, at its new id. */
export const expectedPairs = (entries, decisions) => entries.filter((e) => decisions.get(e.key).action !== 'REMOVE').map((e) => `${e.key}:${decisions.get(e.key).newId}`);

function main(argv) {
  const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
  const client = arg('--client'), rawFile = arg('--raw'), write = argv.includes('--write');
  if (!client || !rawFile) { console.error('usage: node outbox/espn-soccer-logo-repair-2026-12-09.mjs --client <checkout> --raw <raw.json> [--write]'); return 2; }
  const file = path.join(client, 'src/legacy/field.js');
  const src = fs.readFileSync(file, 'utf8');
  const lit = findLiteral(src);
  if (!lit.ok) { console.error(lit.why); return 2; }
  if (src.split(lit.text).length !== 2) { console.error('the literal text does not stand exactly once in the file'); return 2; }
  const parsed = parseLiteral(lit.text, lit.line);
  if (parsed.unread.length) { console.error(`${parsed.unread.length} unread token(s) in the map`); return 2; }
  const raw = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
  const { decisions, errors, graded } = decide({ entries: parsed.entries, raw: { cdn: raw.cdn, rec: raw.rec, lists: raw.lists } });
  if (errors.length) { console.error(`${errors.length} problem(s), nothing written:\n  ${errors.join('\n  ')}`); return 1; }
  const by = {};
  for (const d of decisions.values()) by[d.action] = (by[d.action] || 0) + 1;
  const newLit = rewrite(lit.text, decisions);
  const back = parseLiteral(newLit, lit.line);
  const want = expectedPairs(parsed.entries, decisions), got = back.entries.map((e) => `${e.key}:${e.id}`);
  if (back.unread.length || want.length !== got.length || want.some((w, i) => w !== got[i])) { console.error('the rewritten literal does not read back as the decided list; nothing written'); return 1; }
  console.log(`map ${lit.text.length} -> ${newLit.length} characters, ${parsed.entries.length} -> ${back.entries.length} pairs; ${JSON.stringify(by)}`);
  for (const d of decisions.values()) if (d.action !== 'KEEP') console.log(`${d.action.padEnd(8)} ${JSON.stringify(d.key).padEnd(30)} ${String(d.oldId).padStart(6)} -> ${String(d.newId ?? '(removed)').padEnd(8)} ${d.why}`);
  if (!write) { console.log('dry run (no --write): the file is unchanged'); return 0; }
  fs.writeFileSync(file, src.replace(lit.text, () => newLit));
  console.log(`wrote ${file}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) process.exit(main(process.argv.slice(2)));
