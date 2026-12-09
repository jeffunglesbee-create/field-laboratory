#!/usr/bin/env node
// TASK 0 of the Lineup Edge quality-signal CC-CMD (jubilant-bassoon docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md), filed with this probe. LAB-FIRST-A: the measurement lives here.
//
// The question the owner's note of 2026-12-09 raises: can the one number "Lineup Edge" takes from BallDontLie (a season plus/minus per player, 100 players, fetched once a day) come
// from stats.nba.com for $0 and for all ~450 players instead, and does that change what the page prints? Five things are measured, each by one read, none of them assumed:
//
//   R1  does stats.nba.com answer a runner, with the headers the relay sends (field-relay-nba src/index.js:345)?        leaguedashplayerstats Base and Advanced, leaguedashlineups (5-man)
//   R2  does the Worker's own egress to stats.nba.com work now?   the relay's R2 clutch object (`updated`, `source`, `gp`) is written only by the Worker's cron (src/nba-clutch-r2.js)
//   R3  what does the client's BDL request return, and for which season?          the client sends season=2025 (field.js fetchBDLSeasonAverages); season=2026 is read beside it
//   R4  JOIN COVERAGE on tonight's real box scores: of the five players the page reads out of each team's box score (field.js bsTeamActive), how many does the client's own match
//       rule (computeQuality: exact lowercased full name, else the FIRST key that ends with " " + the last token) find in each list, how many of those are the same player a strict
//       name join finds, and how many are a different one?   The last-token fallback is the reason this is measured: it picks the first of several "williams".
//   R5  how many 5-man lineups carry enough minutes to be worth looking up
//
// WHAT IT COMMITS: counts, distributions, header lists, and per-ESPN-player join outcomes keyed by ESPN's own display name. It commits NO per-player NBA statistic: the relay's own
// note on the stats.nba.com source (src/index.js:328-342, ADR-003) records terms that restrict redistribution, and whether anything beyond measurement is covered is a Rule 45 decision
// for the owner, not one this probe makes. It reads three stats.nba.com endpoints once each from a runner; nothing in production changes.
//
// THE CLIENT'S RULES ARE COPIES. qKeysOf, clientMatch and activeTop below are written from field.js at the commit the driver reads; a copy is locally true and says nothing about the
// source (CLAUDE.md, "Is this the source, or a copy of the source?"). So the driver fetches the client's file at run time and checks that each expression this file copies is still
// there exactly once (DRIFT, below); a missing or doubled expression makes R4 NOT JUDGED and names it. The sha256 of the file read is printed.
//
// PREMISES (Rule 100), each with the one reading that refutes it:
//   P1  the client keys a player by the lowercased "first last" of the BDL record and keeps one with a non-null plus_minus            refuted by: DRIFT D1 or D2 not found once
//   P2  it finds a player by exact key, else by the first key ending with " " + the last space-separated token                      refuted by: DRIFT D3 or D4 not found once
//   P3  it reads the box score's five most-minutes active players per team                                                           refuted by: DRIFT D5 to D7 not found once
//   P4  stats.nba.com answers a GitHub runner                                                                                        refuted by: R1 reads a timeout or a non-200 (printed, and R4 for the NBA list is then NOT MEASURED)
//   P5  the Worker's R2 clutch object is fresh (a cron that writes it ran lately)                                                    refuted by: R2's age in hours
//
//   node scripts/nba-ratings-source-probe.mjs --self-test        no network: designed cases for the pure functions
//   node scripts/nba-ratings-source-probe.mjs                    needs the network (the sandbox reaches neither workers.dev nor stats.nba.com): run it on a runner
//        env: RELAY_URL, OUT_DIR (default outbox), ET_DATE (default today in America/New_York), SEASON (default derived from ET_DATE), CLIENT_REF (default main)
import fs from 'node:fs'
import crypto from 'node:crypto'
import { isMain } from './checks.mjs'

// ── pure: numbers ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const toNum = (x) => (typeof x === 'number' ? (Number.isFinite(x) ? x : null) : typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : null)
const r2 = (x) => Math.round(x * 100) / 100

export function dist(values) {
  const v = values.map(toNum).filter((x) => x !== null).sort((a, b) => a - b)
  if (!v.length) return { n: 0, min: null, median: null, max: null, mean: null }
  const mid = v.length >> 1
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
  return { n: v.length, min: r2(v[0]), median: r2(median), max: r2(v[v.length - 1]), mean: r2(v.reduce((s, x) => s + x, 0) / v.length) }
}

export const gateCounts = (rows, field, gates) => Object.fromEntries(gates.map((g) => [`>=${g}`, rows.filter((r) => { const n = toNum(r[field]); return n !== null && n >= g }).length]))

export function ageHours(iso, nowMs) {
  const t = Date.parse(iso)
  return Number.isFinite(t) && Number.isFinite(nowMs) ? Math.round(((nowMs - t) / 3.6e6) * 10) / 10 : null
}

// stats.nba.com answers as { resultSets: [{ name, headers, rowSet }] } (leaguedash*) or { resultSet: {...} } (leagueLeaders)
export function parseResultSet(doc, name) {
  const sets = Array.isArray(doc && doc.resultSets) ? doc.resultSets : doc && doc.resultSet ? [doc.resultSet] : null
  if (!sets) return null
  const s = name ? sets.find((x) => x && x.name === name) : sets[0]
  if (!s || !Array.isArray(s.headers) || !Array.isArray(s.rowSet)) return null
  return { name: s.name == null ? null : s.name, headers: s.headers, rows: s.rowSet.map((r) => Object.fromEntries(s.headers.map((h, i) => [h, r[i]]))) }
}

// ── pure: the client's rules (COPIES of jubilant-bassoon src/legacy/field.js, fetchRosterAdvantage; DRIFT below says when the source moved) ──────────────────────────────────
// D1, D2: the qMap a BDL season-averages answer builds. Only the KEYS matter to a join, and they are kept in insertion order, which is the order Object.entries walks.
export function qKeysOf(rows) {
  const q = {}
  for (const p of rows) {
    const key = `${(p.player && p.player.first_name) || ''} ${(p.player && p.player.last_name) || ''}`.trim().toLowerCase()
    if (key && p.plus_minus != null) q[key] = 1
  }
  return Object.keys(q)
}
// The same construction for a source with one name field (stats.nba.com PLAYER_NAME): lowercased and trimmed, nothing else, so a diacritic stays.
export function qKeysOfName(rows, field) {
  const q = {}
  for (const r of rows) { const key = String(r[field] == null ? '' : r[field]).trim().toLowerCase(); if (key) q[key] = 1 }
  return Object.keys(q)
}
// D3, D4: computeQuality's lookup. `qMap[name] ?? first entry whose key ends with ' ' + lastName`. via says which of the two found it, and how many keys the second could have chosen.
export function clientMatch(keys, rawName) {
  const name = String(rawName).toLowerCase()
  const lastName = name.split(' ').slice(-1)[0] || ''
  if (keys.includes(name)) return { key: name, via: 'exact', candidates: 1 }
  const hits = keys.filter((k) => k.endsWith(' ' + lastName))
  if (hits.length) return { key: hits[0], via: hits.length === 1 ? 'last-unique' : 'last-ambiguous', candidates: hits.length }
  return { key: null, via: 'none', candidates: 0 }
}
// D5, D6, D7: bsTeamActive. mins is parseFloat of the first stat ("32:41" reads 32), a starter with no minutes stays, ties keep ESPN's order.
export function activeTop(athletes, n) {
  return (athletes || [])
    .filter((a) => !a.didNotPlay && a.active !== false)
    .map((a) => ({ name: ((a.athlete && a.athlete.displayName) || '').toLowerCase(), mins: parseFloat((a.stats || [])[0] || '0') || 0, starter: !!a.starter }))
    .filter((a) => a.mins > 0 || a.starter)
    .sort((a, b) => b.mins - a.mins)
    .slice(0, n)
}

// ── pure: the strict join the client's rule is compared with (this file's own, not the client's) ───────────────────────────────────────────────
// Accents removed, case folded, periods and apostrophes dropped, a hyphen read as a space, a generational suffix removed. "P.J. Washington" and "pj washington" are one key.
const SUFFIX = /^(?:jr|sr|ii|iii|iv|v)$/
export function strictKey(name) {
  const s = String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.'’`]/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
  const t = s.split(' ')
  if (t.length >= 2 && SUFFIX.test(t[t.length - 1])) t.pop()
  return t.join(' ')
}
export function strictIndex(keys) {
  const m = new Map()
  for (const k of keys) { const s = strictKey(k); if (!m.has(s)) m.set(s, []); m.get(s).push(k) }
  return m
}
// What the client's rule did with one ESPN player, judged against the strict join. `cls`:
//   exact           the client found the full name
//   last-confirmed  found by the last token, and the strict join names the same player
//   last-differs    found by the last token, and the strict join names a DIFFERENT player (the client matched someone else)
//   last-unconfirmed found by the last token, and the strict join finds nobody to confirm it
//   missed          the client found nobody, and the strict join does (a name-spelling miss: accents, suffix, punctuation)
//   absent          neither finds anybody (the player is not in the list)
export function classify(keys, sIdx, displayName) {
  const c = clientMatch(keys, displayName)
  const refKeys = sIdx.get(strictKey(displayName)) || []
  let cls
  if (c.via === 'exact') cls = 'exact'
  else if (c.via === 'none') cls = refKeys.length ? 'missed' : 'absent'
  else cls = refKeys.includes(c.key) ? 'last-confirmed' : refKeys.length ? 'last-differs' : 'last-unconfirmed'
  return { name: displayName, via: c.via, candidates: c.candidates, cls }
}
export function tally(results) {
  const by = (c) => results.filter((r) => r.cls === c).length
  const t = { n: results.length, exact: by('exact'), lastConfirmed: by('last-confirmed'), lastDiffers: by('last-differs'), lastUnconfirmed: by('last-unconfirmed'), missed: by('missed'), absent: by('absent') }
  t.matched = t.exact + t.lastConfirmed + t.lastDiffers + t.lastUnconfirmed // the client counts these as a real quality value
  t.sure = t.exact + t.lastConfirmed
  t.ambiguousLast = results.filter((r) => r.via === 'last-ambiguous').length
  return t
}

// ── pure: drift sentinel ───────────────────────────────────────────────────────────────────────────────────────────────────────
export const DRIFT = [
  { id: 'D1', what: 'a qMap key is the lowercased "first last" of the BDL player', re: /const key = `\$\{p\.player\?\.first_name\|\|''\} \$\{p\.player\?\.last_name\|\|''\}`\.trim\(\)\.toLowerCase\(\);/g },
  { id: 'D2', what: 'a player enters qMap only with a non-null plus_minus', re: /if \(key && p\.plus_minus != null\) qMap\[key\] = parseFloat\(p\.plus_minus\) \|\| 0;/g },
  { id: 'D3', what: 'the last name is the last space-separated token', re: /const lastName = name\.split\(' '\)\.slice\(-1\)\[0\] \|\| '';/g },
  { id: 'D4', what: 'a player is found by exact key, else the first key ending with " " + last name', re: /const qVal = qMap\[name\]\s*\?\? Object\.entries\(qMap\)\.find\(\(\[k\]\) => k\.endsWith\(' ' \+ lastName\)\)\?\.\[1\]/g },
  { id: 'D5', what: 'a box-score player counts when not DNP and not inactive', re: /\.filter\(a => !a\.didNotPlay && a\.active !== false\)/g },
  { id: 'D6', what: 'minutes are parseFloat of the first stat', re: /mins: parseFloat\(\(a\.stats\|\|\[\]\)\[0\]\|\|'0'\) \|\| 0,/g },
  { id: 'D7', what: 'players with minutes or a start, most minutes first, top five', re: /\.filter\(a => a\.mins > 0 \|\| a\.starter\)\s*\.sort\(\(a,b\) => b\.mins - a\.mins\)\s*\.slice\(0, 5\)/g },
]
export const driftCheck = (text) => DRIFT.map((d) => ({ id: d.id, what: d.what, found: (String(text).match(d.re) || []).length })).filter((d) => d.found !== 1)

// ── the Worker read (Amendment A2, 2026-12-09): the same list through the relay's /nba-stats route, the path the client will use. Rules 2 to 4 are read on THIS list. ─────────────────
// `getFn(url, opts)` is the driver's `get`, and a designed stub in --self-test. Each parameter set is tried once, the smaller first; the first answer that is HTTP 200 and parses as a result set with at least one
// row wins. Every attempt is kept, with the response's headers as the transport printed them, so a cache hit and a fresh fetch can be told apart in the log.
export async function relayListCall(getFn, relay, endpoint, sets) {
  const attempts = []
  for (const [label, p] of sets) {
    const qs = new URLSearchParams(p).toString()
    const r = await getFn(`${relay}/nba-stats/${endpoint}?${qs}`, { timeoutMs: 45000 })
    const rs = r.ok && r.json ? parseResultSet(r.json) : null
    attempts.push({ label, qs, status: r.status == null ? null : r.status, ms: r.ms, bytes: r.bytes, error: r.error || null, head: r.head || null, hdrs: r.hdrs || [] })
    if (rs && rs.headers.length && rs.rows.length) return { ok: true, label, qs, attempts, doc: r.json, rs }
  }
  return { ok: false, label: null, qs: null, attempts, doc: null, rs: null }
}
// The numbers rule 2 reads from a list (players, the largest games-played, players with at least ten games), and the distribution of one value among those players: rule 5 reads two of these,
// PLUS_MINUS (Base) and NET_RATING (Advanced).
export function listDist(rows, valueField) {
  const gp10 = rows.filter((r) => { const n = toNum(r.GP); return n !== null && n >= 10 })
  return { players: rows.length, gpMax: dist(rows.map((r) => r.GP)).max, playersGp10: gp10.length, valueGp10: dist(gp10.map((r) => r[valueField])), minGp10: dist(gp10.map((r) => r.MIN)) }
}

// ── pure: the log────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function coverageLine(c) {
  return `coverage: ${c.gamesRead} of ${c.gamesOnBoard} NBA games on the board read a box score; ${c.playersJudged} players judged (top ${c.topN} per team, ${c.teamsJudged} teams); lists: BDL ${c.bdlRows} rows, stats.nba.com base ${c.nbaRows == null ? 'NOT READ' : c.nbaRows + ' rows'}; ` +
    `stats.nba.com from this runner: ${c.nbaReach}; client drift sentinel: ${c.drift}; this is ONE evening's rosters, not the season's`
}

// ── designed cases ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function selfTest() {
  const sIdx = (k) => strictIndex(k)
  // designed responses for relayListCall (A2): `stub` answers its requests in order and records the URLs it was asked for; one past its list is a 599
  const SETS = [['minimal', { Season: '2026-27', PerMode: 'PerGame' }], ['full', { Season: '2026-27', PerMode: 'PerGame', Rank: 'N' }]]
  const answer = (rows) => ({ ok: true, status: 200, ms: 5, bytes: 100, json: { resultSets: [{ name: 'LeagueDashPlayerStats', headers: ['PLAYER_NAME', 'GP'], rowSet: rows.map((r) => [r.PLAYER_NAME, r.GP]) }] }, head: null, hdrs: ['cache-control: max-age=21600'] })
  const failure = (status) => ({ ok: false, status, ms: 5, bytes: 3, json: null, head: 'no', hdrs: [] })
  const stub = (...responses) => { const urls = []; let i = 0; return { urls, get: async (url) => { urls.push(url); return responses[i++] || failure(599) } } }
  const ath = (name, o = {}) => ({ athlete: { displayName: name }, stats: [o.min == null ? '0' : String(o.min)], starter: !!o.starter, didNotPlay: !!o.dnp, ...(o.active === false ? { active: false } : {}) })
  const CASES = [
    ['C01', 'the full name is found by its exact lowercased key', () => { const m = clientMatch(['jayson tatum', 'jaylen brown'], 'Jayson Tatum'); return m.via === 'exact' && m.key === 'jayson tatum' && m.candidates === 1 }],
    ['C02', 'a last token that one key ends with finds that key (last-unique)', () => { const m = clientMatch(['jaylen brown', 'jayson tatum'], 'Jabari Brown'); return m.via === 'last-unique' && m.key === 'jaylen brown' && m.candidates === 1 }],
    ['C03', 'a last token two keys end with picks the FIRST of them, and says it could have picked two (last-ambiguous)', () => { const m = clientMatch(['jalen williams', 'jaylin williams', 'jayson tatum'], 'Ziaire Williams'); return m.via === 'last-ambiguous' && m.key === 'jalen williams' && m.candidates === 2 }],
    ['C04', 'an accented name finds nothing against an unaccented key: the client lowercases and does nothing else', () => { const m = clientMatch(['nikola jokic'], 'Nikola Jokić'); return m.via === 'none' && m.key === null }],
    ['C05', 'a name without its suffix finds nothing against a key with one, and with it is exact', () => clientMatch(['jaren jackson jr.'], 'Jaren Jackson').via === 'none' && clientMatch(['jaren jackson jr.'], 'Jaren Jackson Jr.').via === 'exact'],
    ['C06', 'the exact full name wins over an earlier key that only shares the last token', () => { const m = clientMatch(['jalen williams', 'ziaire williams'], 'Ziaire Williams'); return m.via === 'exact' && m.key === 'ziaire williams' }],
    ['C07', 'an empty name finds nothing', () => clientMatch(['jayson tatum'], '').via === 'none'],
    ['C08', 'qKeysOf drops a player with a null plus_minus, keeps 0, collapses a repeated name to its first position, and lowercases', () => {
      const k = qKeysOf([{ player: { first_name: 'Jayson', last_name: 'Tatum' }, plus_minus: 5.1 }, { player: { first_name: 'No', last_name: 'Value' }, plus_minus: null }, { player: { first_name: 'Zero', last_name: 'Pm' }, plus_minus: 0 }, { player: { first_name: 'Jayson', last_name: 'TATUM' }, plus_minus: 4 }, { player: { first_name: 'Ann', last_name: 'Other' }, plus_minus: 1 }])
      return JSON.stringify(k) === JSON.stringify(['jayson tatum', 'zero pm', 'ann other']) }],
    ['C09', 'qKeysOfName lowercases and trims one name field and keeps an accent', () => JSON.stringify(qKeysOfName([{ PLAYER_NAME: ' Nikola Jokić ' }, { PLAYER_NAME: '' }, { PLAYER_NAME: null }, { PLAYER_NAME: 'Nikola Jokić' }], 'PLAYER_NAME')) === JSON.stringify(['nikola jokić'])],
    ['C10', 'strictKey folds accents, drops periods and apostrophes, reads a hyphen as a space and removes a generational suffix', () => [['Nikola Jokić', 'nikola jokic'], ["De'Aaron Fox", 'deaaron fox'], ['P.J. Washington', 'pj washington'], ['Jaren Jackson Jr.', 'jaren jackson'], ['Karl-Anthony Towns', 'karl anthony towns'], ['Marvin Bagley III', 'marvin bagley'], ['Alperen Şengün', 'alperen sengun'], ['Jr', 'jr']].every(([a, b]) => strictKey(a) === b)],
    ['C11', 'classify: exact', () => classify(['jayson tatum'], sIdx(['jayson tatum']), 'Jayson Tatum').cls === 'exact'],
    ['C12', 'classify: last-confirmed (found by the last token, and the strict join names the same player: "P.J. Washington" against the key "pj washington")', () => { const r = classify(['pj washington'], sIdx(['pj washington']), 'P.J. Washington'); return r.via === 'last-unique' && r.cls === 'last-confirmed' }],
    ['C13', 'classify: missed (the ESPN name carries a suffix the list lacks: the client finds nobody, the strict join finds the player)', () => { const k = ['jalen williams', 'jaylin williams']; const r = classify(k, sIdx(k), 'Jaylin Williams Jr.'); return r.via === 'none' && r.cls === 'missed' }],
    ['C14', 'classify: last-differs when the last token is ambiguous and the FIRST key is the wrong player ("P.J. Williams" is given Jalen Williams)', () => { const k = ['jalen williams', 'pj williams']; const r = classify(k, sIdx(k), 'P.J. Williams'); return r.via === 'last-ambiguous' && r.candidates === 2 && r.cls === 'last-differs' }],
    ['C15', 'classify: last-differs when the last token is unique and the key it names is the wrong player ("Jaylin Williams" is given Jalen Williams because the list holds "jaylin williams jr.")', () => { const k = ['jalen williams', 'jaylin williams jr.']; const r = classify(k, sIdx(k), 'Jaylin Williams'); return r.via === 'last-unique' && r.cls === 'last-differs' }],
    ['C16', 'classify: an ambiguous last token that happens to choose the right first key is last-confirmed, and still counted ambiguous', () => { const k = ['pj williams', 'jalen williams']; const r = classify(k, sIdx(k), 'P.J. Williams'); return r.via === 'last-ambiguous' && r.cls === 'last-confirmed' }],
    ['C17', 'classify: last-unconfirmed (found by the last token, nobody for the strict join to confirm: "Alex Sarr" against "alexandre sarr")', () => classify(['alexandre sarr'], sIdx(['alexandre sarr']), 'Alex Sarr').cls === 'last-unconfirmed'],
    ['C18', 'classify: missed (the client finds nobody, the strict join does) and absent (neither does)', () => classify(['wendell carter jr.'], sIdx(['wendell carter jr.']), 'Wendell Carter').cls === 'missed' && classify(['wendell carter jr.'], sIdx(['wendell carter jr.']), 'Somebody Else').cls === 'absent'],
    ['C19', 'tally: matched counts exact and every last-* class, sure counts only exact and last-confirmed, ambiguousLast counts the ambiguous ones', () => {
      const t = tally([{ cls: 'exact', via: 'exact' }, { cls: 'last-confirmed', via: 'last-unique' }, { cls: 'last-differs', via: 'last-ambiguous' }, { cls: 'last-unconfirmed', via: 'last-ambiguous' }, { cls: 'missed', via: 'none' }, { cls: 'absent', via: 'none' }])
      return t.n === 6 && t.exact === 1 && t.lastConfirmed === 1 && t.lastDiffers === 1 && t.lastUnconfirmed === 1 && t.missed === 1 && t.absent === 1 && t.matched === 4 && t.sure === 2 && t.ambiguousLast === 2 }],
    ['C20', 'activeTop: a player who did not play, an inactive player and a bench player with no minutes are left out; a starter with none stays; most minutes first; "32:41" reads 32; top n only', () => {
      const a = activeTop([ath('A', { min: '12:00' }), ath('B', { dnp: true, min: 30 }), ath('C', { active: false, min: 30 }), ath('D'), ath('E', { starter: true }), ath('F', { min: '32:41' }), ath('G', { min: 20 })], 3)
      return JSON.stringify(a.map((x) => x.name)) === JSON.stringify(['f', 'g', 'a']) && a[0].mins === 32 }],
    ['C21', 'activeTop: a starter with no minutes is kept, and two players with equal minutes keep ESPN\'s order', () => JSON.stringify(activeTop([ath('P', { min: 10 }), ath('Q', { min: 10 }), ath('S', { starter: true })], 5).map((x) => x.name)) === JSON.stringify(['p', 'q', 's'])],
    ['C22', 'dist: n, min, median (the mean of the middle two when n is even), max and mean over the numbers only', () => { const d = dist([3, -2, null, 'x', 7, 5, '4']); return d.n === 5 && d.min === -2 && d.median === 4 && d.max === 7 && d.mean === 3.4 && dist([1, 2, 3, 4]).median === 2.5 && dist([]).n === 0 && dist([]).min === null }],
    ['C23', 'gateCounts counts the rows at or above each gate and skips a row with no number', () => JSON.stringify(gateCounts([{ MIN: 120 }, { MIN: 50 }, { MIN: '20.5' }, { MIN: null }, { MIN: 5 }], 'MIN', [20, 50, 100])) === JSON.stringify({ '>=20': 3, '>=50': 2, '>=100': 1 })],
    ['C24', 'parseResultSet reads resultSets (a named set, or the first) and resultSet, maps headers to values, and refuses anything else', () => {
      const doc = { resultSets: [{ name: 'A', headers: ['X', 'Y'], rowSet: [[1, 2], [3, 4]] }, { name: 'B', headers: ['Z'], rowSet: [[9]] }] }
      const a = parseResultSet(doc), b = parseResultSet(doc, 'B'), c = parseResultSet({ resultSet: { name: 'L', headers: ['Q'], rowSet: [[7]] } })
      return a.rows.length === 2 && a.rows[1].Y === 4 && b.rows[0].Z === 9 && c.rows[0].Q === 7 && parseResultSet({}) === null && parseResultSet({ resultSets: [{ name: 'A', headers: 'no', rowSet: [] }] }) === null && parseResultSet(doc, 'nope') === null }],
    ['C25', 'ageHours is the hours between an ISO time and now to one place, and null for a time that is not one', () => ageHours('2026-12-01T00:00:00Z', Date.parse('2026-12-02T12:00:00Z')) === 36 && ageHours('nope', 1) === null],
    ['C26', 'driftCheck: every anchor once is clean; one removed is named as found 0; one doubled is named as found 2', () => {
      const text = ["const key = `${p.player?.first_name||''} ${p.player?.last_name||''}`.trim().toLowerCase();", 'if (key && p.plus_minus != null) qMap[key] = parseFloat(p.plus_minus) || 0;', "const lastName = name.split(' ').slice(-1)[0] || '';",
        "const qVal = qMap[name]\n          ?? Object.entries(qMap).find(([k]) => k.endsWith(' ' + lastName))?.[1]", '.filter(a => !a.didNotPlay && a.active !== false)', "mins: parseFloat((a.stats||[])[0]||'0') || 0,",
        '.filter(a => a.mins > 0 || a.starter)\n        .sort((a,b) => b.mins - a.mins)\n        .slice(0, 5)'].join('\n')
      const clean = driftCheck(text), without = driftCheck(text.replace('.filter(a => !a.didNotPlay && a.active !== false)', '')), doubled = driftCheck(text + '\n' + text.split('\n')[2])
      return clean.length === 0 && without.length === 1 && without[0].id === 'D5' && without[0].found === 0 && doubled.length === 1 && doubled[0].id === 'D3' && doubled[0].found === 2 }],
    ['C27', 'coverageLine prints every denominator: games read of games on the board, players, teams, both list sizes, the reach of stats.nba.com, the drift state', () => {
      const l = coverageLine({ gamesRead: 2, gamesOnBoard: 3, playersJudged: 20, topN: 5, teamsJudged: 4, bdlRows: 100, nbaRows: 540, nbaReach: 'base 200 in 900 ms', drift: 'CLEAN (7 of 7 expressions found once)' })
      return ['2 of 3 NBA games', '20 players judged (top 5 per team, 4 teams)', 'BDL 100 rows', 'stats.nba.com base 540 rows', 'base 200 in 900 ms', 'CLEAN (7 of 7', 'ONE evening'].every((s) => l.includes(s)) && coverageLine({ gamesRead: 0, gamesOnBoard: 0, playersJudged: 0, topN: 5, teamsJudged: 0, bdlRows: 0, nbaRows: null, nbaReach: 'timeout', drift: 'NOT CHECKED' }).includes('NOT READ') }],
    ['C28', 'relayListCall: the first parameter set answering ends the reading after ONE request, the request is the relay route with that set\'s own query string, and the response headers pass through', async () => {
      const s = stub(answer([{ PLAYER_NAME: 'A', GP: 20 }]))
      const r = await relayListCall(s.get, 'https://r.example', 'leaguedashplayerstats', SETS)
      return r.ok === true && r.label === 'minimal' && s.urls.length === 1 && s.urls[0] === 'https://r.example/nba-stats/leaguedashplayerstats?Season=2026-27&PerMode=PerGame' && r.qs === 'Season=2026-27&PerMode=PerGame' && r.attempts.length === 1 && r.attempts[0].hdrs[0] === 'cache-control: max-age=21600' && r.rs.rows[0].PLAYER_NAME === 'A' }],
    ['C29', 'relayListCall: a failure, an answer with no rows and an answer with no result set each fall through to the next set; the second set answering is read as the answer, and both attempts are kept', async () => {
      const a = stub(failure(400), answer([{ PLAYER_NAME: 'B', GP: 12 }]))
      const ra = await relayListCall(a.get, 'https://r.example', 'leaguedashplayerstats', SETS)
      const b = stub(answer([]), answer([{ PLAYER_NAME: 'B', GP: 12 }]))
      const rb = await relayListCall(b.get, 'https://r.example', 'leaguedashplayerstats', SETS)
      const c = stub({ ok: true, status: 200, ms: 1, bytes: 9, json: { foo: 1 }, head: null, hdrs: [] }, answer([{ PLAYER_NAME: 'B', GP: 12 }]))
      const rc = await relayListCall(c.get, 'https://r.example', 'leaguedashplayerstats', SETS)
      return [ra, rb, rc].every((r) => r.ok && r.label === 'full' && r.attempts.length === 2) && ra.attempts[0].status === 400 && rb.attempts[0].status === 200 && rc.attempts[0].status === 200 && a.urls.length === 2 }],
    ['C30', 'relayListCall: no set answering is ok false with no list, every attempt kept with its status or error, and a timeout is kept as its error', async () => {
      const s = stub(failure(403), { ok: false, status: null, ms: 45000, bytes: 0, json: null, error: 'TimeoutError', hdrs: [] })
      const r = await relayListCall(s.get, 'https://r.example', 'leaguedashplayerstats', SETS)
      return r.ok === false && r.rs === null && r.doc === null && r.label === null && r.attempts.length === 2 && r.attempts[0].status === 403 && r.attempts[1].status === null && r.attempts[1].error === 'TimeoutError' }],
    ['C31', 'listDist: players, the largest GP over every player, players with GP of 10 or more (10 counts, a numeric string counts, null does not), and the value and MIN distributions among those players only', () => {
      const rows = [{ GP: 82, PLUS_MINUS: 2, NET_RATING: 8, MIN: 30 }, { GP: 10, PLUS_MINUS: -2, NET_RATING: -4, MIN: 20 }, { GP: 9, PLUS_MINUS: 50, NET_RATING: 99, MIN: 5 }, { GP: '12', PLUS_MINUS: 0, NET_RATING: 0, MIN: 10 }, { GP: null, PLUS_MINUS: 70, NET_RATING: 70, MIN: 70 }]
      const d = listDist(rows, 'PLUS_MINUS'), n = listDist(rows, 'NET_RATING')
      return d.players === 5 && d.gpMax === 82 && d.playersGp10 === 3 && d.valueGp10.n === 3 && d.valueGp10.min === -2 && d.valueGp10.max === 2 && d.valueGp10.median === 0 && d.minGp10.max === 30 && n.valueGp10.min === -4 && n.valueGp10.max === 8 }],
  ]
  let bad = 0
  for (const [id, what, f] of CASES) { let ok = false; try { ok = (await f()) === true } catch (_) { ok = false } if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${id} ${what}`) }
  console.log(`self-test: ${CASES.length - bad}/${CASES.length}`)
  process.exitCode = bad ? 1 : 0
}

// ── the driver ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const RELAY = process.env.RELAY_URL || 'https://field-relay-nba.jeffunglesbee.workers.dev'
const OUT = process.env.OUT_DIR || 'outbox'
const NBA_STATS = 'https://stats.nba.com/stats'
// copied from field-relay-nba src/index.js:345 (NBA_STATS_HEADERS)
const NBA_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nba.com/stats/', Origin: 'https://www.nba.com', Accept: 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9', 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, { headers = {}, timeoutMs = 30000 } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) })
    const text = await r.text()
    let json = null
    try { json = JSON.parse(text) } catch (_) { /* not JSON: the first bytes are kept */ }
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, bytes: text.length, json, head: json ? null : text.slice(0, 160).replace(/\s+/g, ' '), xSource: r.headers.get('x-source'), hdrs: [...r.headers].map(([k, v]) => `${k}: ${String(v).slice(0, 140)}`), text }
  } catch (e) {
    return { ok: false, status: null, ms: Date.now() - t0, bytes: 0, json: null, head: null, error: String((e && e.cause && e.cause.code) || (e && e.name) || (e && e.message)).slice(0, 80), text: '' }
  }
}
const etDateNow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const seasonOf = (d) => { const y = parseInt(d.slice(0, 4), 10), m = parseInt(d.slice(5, 7), 10); const s = m >= 10 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}` }
const PLAYER_BASE = { College: '', Conference: '', Country: '', DateFrom: '', DateTo: '', Division: '', DraftPick: '', DraftYear: '', GameScope: '', GameSegment: '', Height: '', ISTRound: '', LastNGames: '0', LeagueID: '00', Location: '', Month: '0', OpponentTeamID: '0', Outcome: '', PORound: '0', PaceAdjust: 'N', Period: '0', PlayerExperience: '', PlayerPosition: '', PlusMinus: 'N', Rank: 'N', SeasonSegment: '', SeasonType: 'Regular Season', ShotClockRange: '', StarterBench: '', TeamID: '0', TwoWay: '0', VsConference: '', VsDivision: '', Weight: '' }
const LINEUP_BASE = { Conference: '', DateFrom: '', DateTo: '', Division: '', GameSegment: '', GroupQuantity: '5', LastNGames: '0', LeagueID: '00', Location: '', Month: '0', OpponentTeamID: '0', Outcome: '', PORound: '0', PaceAdjust: 'N', Period: '0', PlusMinus: 'N', Rank: 'N', SeasonSegment: '', SeasonType: 'Regular Season', ShotClockRange: '', TeamID: '0', VsConference: '', VsDivision: '' }
const MINIMAL = (season, measure, perMode) => ({ LeagueID: '00', Season: season, SeasonType: 'Regular Season', PerMode: perMode, MeasureType: measure })

async function statsCall(endpoint, full, minimal) {
  const attempts = []
  for (const [label, p] of [['full parameter set', full], ['minimal parameter set', minimal]]) {
    const url = `${NBA_STATS}/${endpoint}?${new URLSearchParams(p)}`
    const r = await get(url, { headers: NBA_HEADERS, timeoutMs: 40000 })
    attempts.push({ label, status: r.status, ms: r.ms, bytes: r.bytes, error: r.error || null, head: r.head })
    if (r.ok && r.json) return { ok: true, attempts, doc: r.json }
    await sleep(2500)
  }
  return { ok: false, attempts, doc: null }
}

async function main() {
  const L = []
  const log = (s = '') => { L.push(s); console.log(s) }
  const now = new Date()
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const etDate = process.env.ET_DATE || etDateNow()
  const season = process.env.SEASON || seasonOf(etDate)
  const ref = process.env.CLIENT_REF || 'main'
  const M = { stamp, etDate, season, relay: RELAY, clientRef: ref, sections: {}, joins: {} }
  log(`nba-ratings-source-probe  ${now.toISOString()}  ET date ${etDate}  season ${season}  relay ${RELAY}`)

  // R3: the client's BDL request, and the other season beside it
  const bdl = {}
  for (const s of [2025, 2026]) {
    const r = await get(`${RELAY}/bdl/nba/v1/season_averages?season=${s}&per_page=100`, { timeoutMs: 20000 })
    const rows = r.json && Array.isArray(r.json.data) ? r.json.data : null
    const gp = rows ? rows.map((p) => (p.games_played != null ? p.games_played : p.gp)) : []
    bdl[s] = { status: r.status, ms: r.ms, rows: rows ? rows.length : null, withPlusMinus: rows ? rows.filter((p) => p.plus_minus != null).length : null, plusMinus: dist(rows ? rows.map((p) => p.plus_minus) : []),
      gamesPlayed: dist(gp), topLevelKeys: rows && rows[0] ? Object.keys(rows[0]).slice(0, 40) : null, head: r.head, error: r.error || null, _rows: rows }
  }
  M.sections.bdl = Object.fromEntries(Object.entries(bdl).map(([k, v]) => { const { _rows, ...rest } = v; return [k, rest] }))
  log('')
  log('R3  BDL as the client asks for it (GET /bdl/nba/v1/season_averages?season=<s>&per_page=100)')
  for (const s of [2025, 2026]) { const b = bdl[s]; log(`    season=${s}${s === 2025 ? ' (the client\'s literal)' : ''}: HTTP ${b.status} in ${b.ms} ms, ${b.rows == null ? 'no data array' : b.rows + ' rows'}, plus_minus present on ${b.withPlusMinus}, plus_minus ${JSON.stringify(b.plusMinus)}, games played ${JSON.stringify(b.gamesPlayed)}${b.error ? `, error ${b.error}` : ''}${b.head ? `, head "${b.head}"` : ''}`) }
  log(`    first row's top-level keys (season=2025): ${JSON.stringify(bdl[2025].topLevelKeys)}`)

  // R2: the Worker's own egress, read from what the Worker last wrote
  M.sections.r2 = {}
  log('')
  log('R2  the Worker\'s own egress to stats.nba.com, read from the R2 clutch objects its cron writes (src/nba-clutch-r2.js)')
  for (const f of ['clutch_regular.json', 'clutch_playoffs.json']) {
    const r = await get(`${RELAY}/nba-clutch/${f}`, { timeoutMs: 20000 })
    const teams = r.json && r.json.teams ? Object.values(r.json.teams) : []
    const o = { status: r.status, xSource: r.xSource || null, updated: r.json ? r.json.updated || null : null, ageHours: r.json ? ageHours(r.json.updated, now.getTime()) : null, source: r.json ? r.json.source || null : null, seasonType: r.json ? r.json.seasonType || null : null, teams: teams.length, gpMax: teams.length ? Math.max(...teams.map((t) => toNum(t.gp) || 0)) : null, error: r.error || null }
    M.sections.r2[f] = o
    log(`    ${f}: HTTP ${o.status}, X-Source ${o.xSource}, updated ${o.updated} (${o.ageHours} h ago), source "${o.source}", ${o.teams} teams, largest games-played ${o.gpMax}${o.error ? `, error ${o.error}` : ''}`)
  }

  // R1 and R5: stats.nba.com from this runner
  log('')
  log(`R1  stats.nba.com from this runner, with the relay's headers, season ${season}`)
  const calls = {}
  calls.base = await statsCall('leaguedashplayerstats', { ...PLAYER_BASE, Season: season, MeasureType: 'Base', PerMode: 'PerGame' }, MINIMAL(season, 'Base', 'PerGame'))
  calls.adv = await statsCall('leaguedashplayerstats', { ...PLAYER_BASE, Season: season, MeasureType: 'Advanced', PerMode: 'PerGame' }, MINIMAL(season, 'Advanced', 'PerGame'))
  calls.lineups = await statsCall('leaguedashlineups', { ...LINEUP_BASE, Season: season, MeasureType: 'Advanced', PerMode: 'Totals' }, { ...MINIMAL(season, 'Advanced', 'Totals'), GroupQuantity: '5' })
  const rs = { base: parseResultSet(calls.base.doc), adv: parseResultSet(calls.adv.doc), lineups: parseResultSet(calls.lineups.doc) }
  M.sections.stats = {}
  for (const k of ['base', 'adv', 'lineups']) {
    const c = calls[k], s = rs[k]
    M.sections.stats[k] = { ok: c.ok, attempts: c.attempts, rows: s ? s.rows.length : null, headers: s ? s.headers : null }
    log(`    ${k}: ${c.ok ? 'answered' : 'NOT ANSWERED'}; ${c.attempts.map((a) => `${a.label} -> ${a.status == null ? a.error : 'HTTP ' + a.status} in ${a.ms} ms, ${a.bytes} bytes${a.head ? ` ("${a.head}")` : ''}`).join('; ')}; ${s ? s.rows.length + ' rows' : 'no result set'}`)
    if (s) log(`      headers: ${s.headers.join(',')}`)
  }
  if (rs.base) {
    const gp10 = rs.base.rows.filter((r) => toNum(r.GP) >= 10)
    M.sections.stats.baseDist = { players: rs.base.rows.length, gpMax: dist(rs.base.rows.map((r) => r.GP)).max, playersGp10: gp10.length, plusMinusPerGameGp10: dist(gp10.map((r) => r.PLUS_MINUS)), minGp10: dist(gp10.map((r) => r.MIN)) }
    log(`    base, players with GP >= 10: ${gp10.length} of ${rs.base.rows.length}; largest GP ${M.sections.stats.baseDist.gpMax}; PLUS_MINUS per game ${JSON.stringify(M.sections.stats.baseDist.plusMinusPerGameGp10)}`)
  }
  if (rs.adv) {
    const gp10 = rs.adv.rows.filter((r) => toNum(r.GP) >= 10)
    M.sections.stats.advDist = { players: rs.adv.rows.length, playersGp10: gp10.length, netRatingGp10: dist(gp10.map((r) => r.NET_RATING)) }
    log(`    advanced, players with GP >= 10: ${gp10.length} of ${rs.adv.rows.length}; NET_RATING (per 100 possessions) ${JSON.stringify(M.sections.stats.advDist.netRatingGp10)}`)
  }
  if (rs.lineups) {
    M.sections.stats.lineupGates = { lineups: rs.lineups.rows.length, minutes: dist(rs.lineups.rows.map((r) => r.MIN)), minutesGates: gateCounts(rs.lineups.rows, 'MIN', [20, 50, 100, 200]) }
    log(`    5-man lineups: ${rs.lineups.rows.length}; MIN ${JSON.stringify(M.sections.stats.lineupGates.minutes)}; with MIN at least a gate: ${JSON.stringify(M.sections.stats.lineupGates.minutesGates)}`)
  }
  // R1w (Amendment A2, 2026-12-09): the same list through the Worker, the path the client will use. Rules 2 to 4 read THIS list, and nothing else stands in for it.
  log('')
  log(`R1w the player list through the relay's /nba-stats/leaguedashplayerstats (the Worker's own egress), season ${season}; the minimal parameter set first, then the full one, each at most once`)
  const relayCalls = {}
  relayCalls.base = await relayListCall(get, RELAY, 'leaguedashplayerstats', [['minimal parameter set', MINIMAL(season, 'Base', 'PerGame')], ['full parameter set', { ...PLAYER_BASE, Season: season, MeasureType: 'Base', PerMode: 'PerGame' }]])
  relayCalls.adv = await relayListCall(get, RELAY, 'leaguedashplayerstats', [['minimal parameter set', MINIMAL(season, 'Advanced', 'PerGame')], ['full parameter set', { ...PLAYER_BASE, Season: season, MeasureType: 'Advanced', PerMode: 'PerGame' }]])
  M.sections.relay = {}
  for (const k of ['base', 'adv']) {
    const c = relayCalls[k], doc = c.doc
    M.sections.relay[k] = { ok: c.ok, label: c.label, qs: c.qs, attempts: c.attempts, bodyKeys: doc ? Object.keys(doc) : null, resource: doc ? doc.resource || null : null, seasonEcho: doc && doc.parameters ? doc.parameters.Season || null : null, setName: c.rs ? c.rs.name : null, rows: c.rs ? c.rs.rows.length : null, headers: c.rs ? c.rs.headers : null }
    log(`    ${k}: ${c.ok ? `answered by the ${c.label}` : 'NOT ANSWERED'}`)
    for (const a of c.attempts) {
      log(`      ${a.label}: GET /nba-stats/leaguedashplayerstats?${a.qs} -> ${a.status == null ? a.error : 'HTTP ' + a.status} in ${a.ms} ms, ${a.bytes} bytes${a.head ? ` ("${a.head}")` : ''}`)
      log(`        response headers, every one by name: ${a.hdrs.length ? a.hdrs.join(' | ') : '(none read)'}`)
    }
    if (c.ok) {
      log(`      body: top-level keys ${JSON.stringify(M.sections.relay[k].bodyKeys)}, resource ${JSON.stringify(M.sections.relay[k].resource)}, Season echoed ${JSON.stringify(M.sections.relay[k].seasonEcho)}, result set "${c.rs.name}" with ${c.rs.rows.length} rows`)
      log(`      headers: ${c.rs.headers.join(',')}`)
    }
  }
  if (relayCalls.base.rs) {
    const d = (M.sections.relay.baseDist = listDist(relayCalls.base.rs.rows, 'PLUS_MINUS'))
    log(`    base list: ${d.players} players, largest GP ${d.gpMax}, players with GP of 10 or more ${d.playersGp10}; PLUS_MINUS per game among them ${JSON.stringify(d.valueGp10)}; MIN per game ${JSON.stringify(d.minGp10)}`)
  }
  if (relayCalls.adv.rs) {
    const d = (M.sections.relay.advDist = listDist(relayCalls.adv.rs.rows, 'NET_RATING'))
    log(`    advanced list: ${d.players} players, largest GP ${d.gpMax}, players with GP of 10 or more ${d.playersGp10}; NET_RATING per 100 possessions among them ${JSON.stringify(d.valueGp10)}`)
  }
  M.listSource = relayCalls.base.rs ? 'relay' : null
  const relayReach = (c) => (c.ok ? `HTTP 200 (${c.label})` : c.attempts.map((a) => (a.status == null ? a.error : 'HTTP ' + a.status)).join('/'))
  const nbaReach = `base ${calls.base.ok ? 'HTTP 200' : calls.base.attempts.map((a) => (a.status == null ? a.error : 'HTTP ' + a.status)).join('/')}, advanced ${calls.adv.ok ? 'HTTP 200' : 'NOT ANSWERED'}, lineups ${calls.lineups.ok ? 'HTTP 200' : 'NOT ANSWERED'}; through the relay route: base ${relayReach(relayCalls.base)}, advanced ${relayReach(relayCalls.adv)}`

  // R4: the client's rules still where this file copied them from?
  log('')
  log('R4  join coverage on tonight\'s box scores')
  const raw = await get(`https://raw.githubusercontent.com/jeffunglesbee-create/jubilant-bassoon/${ref}/src/legacy/field.js`, { timeoutMs: 40000 })
  let drift
  if (!raw.ok || !raw.text) { drift = `NOT CHECKED (the client file was not read: ${raw.status == null ? raw.error : 'HTTP ' + raw.status})`; M.drift = { checked: false } }
  else {
    const missing = driftCheck(raw.text)
    const sha = crypto.createHash('sha256').update(raw.text).digest('hex')
    M.drift = { checked: true, ref, bytes: raw.text.length, sha256: sha, missing }
    drift = missing.length ? `DRIFT (${missing.map((d) => `${d.id} found ${d.found}x: ${d.what}`).join('; ')})` : `CLEAN (${DRIFT.length} of ${DRIFT.length} expressions found once in field.js at ${ref}, sha256 ${sha.slice(0, 12)})`
  }
  log(`    drift sentinel: ${drift}`)

  const board = await get(`${RELAY}/v2/games?sport=nba&date=${etDate}`, { timeoutMs: 20000 })
  const games = board.json && Array.isArray(board.json.games) ? board.json.games : []
  log(`    board ${etDate}: HTTP ${board.status}, ${games.length} NBA game(s): ${games.map((g) => `${g.away && g.away.abbr}@${g.home && g.home.abbr} ${g.state}`).join(', ')}`)
  const lists = { bdl: qKeysOf(bdl[2025]._rows || []), nba: relayCalls.base.rs ? qKeysOfName(relayCalls.base.rs.rows, 'PLAYER_NAME') : null }
  const idx = { bdl: strictIndex(lists.bdl), nba: lists.nba ? strictIndex(lists.nba) : null }
  const judged = drift.startsWith('CLEAN')
  const perTeam = []
  let gamesRead = 0
  for (const g of games) {
    if (!g.espnEventId) continue
    const s = await get(`${RELAY}/espn-summary/sports/basketball/nba/summary?event=${g.espnEventId}`, { timeoutMs: 20000 })
    const bp = s.json && s.json.boxscore && Array.isArray(s.json.boxscore.players) ? s.json.boxscore.players : null
    if (!bp || bp.length < 2 || !bp.some((t) => t && t.statistics && t.statistics[0] && (t.statistics[0].athletes || []).length)) { log(`    ${g.away.abbr}@${g.home.abbr} (${g.espnEventId}) ${g.state}: no box score to read (HTTP ${s.status})`); continue }
    gamesRead++
    for (const t of bp) {
      const top = activeTop(t.statistics && t.statistics[0] ? t.statistics[0].athletes : [], 5)
      const names = top.map((a) => a.name)
      const row = { game: `${g.away.abbr}@${g.home.abbr}`, event: g.espnEventId, state: g.state, team: t.team && t.team.abbreviation, players: names.length }
      for (const key of ['bdl', 'nba']) row[key] = lists[key] ? names.map((n) => classify(lists[key], idx[key], n)) : null
      perTeam.push(row)
    }
  }
  const playersJudged = perTeam.reduce((n, r) => n + r.players, 0)
  M.joins.perTeam = perTeam.map((r) => ({ game: r.game, event: r.event, state: r.state, team: r.team, players: r.players, bdl: r.bdl, nba: r.nba }))
  if (!judged) log('    NOT JUDGED: the client\'s rules are not confirmed at ' + ref + ' (the drift sentinel above), so no join count is printed')
  else for (const key of ['bdl', 'nba']) {
    if (!lists[key]) { log(`    ${key === 'bdl' ? 'BDL' : 'stats.nba.com'} list: NOT MEASURED (the list was not read)`); continue }
    const all = perTeam.flatMap((r) => r[key])
    const T = tally(all)
    M.joins[key] = T
    log(`    ${key === 'bdl' ? 'BDL season=2025, ' + lists.bdl.length + ' keys' : 'stats.nba.com PLAYER_NAME via the relay, ' + lists.nba.length + ' keys'}: of ${T.n} players the client's rule finds ${T.matched} (exact ${T.exact}, by last token ${T.matched - T.exact}, of which ambiguous ${T.ambiguousLast}); same player as the strict join: ${T.sure}; a DIFFERENT player: ${T.lastDiffers}; unconfirmed: ${T.lastUnconfirmed}; missed though the strict join finds them: ${T.missed}; not in the list: ${T.absent}`)
    for (const r of perTeam) { const ts = tally(r[key]); log(`      ${r.game} ${r.team} (${r.state}): ${ts.matched}/${ts.n} matched, ${ts.sure} sure, ${ts.lastDiffers} different, ${ts.missed} missed, ${ts.absent} absent${r[key].filter((x) => x.cls !== 'exact').length ? '  [' + r[key].filter((x) => x.cls !== 'exact').map((x) => `${x.name}: ${x.cls}${x.candidates > 1 ? ' of ' + x.candidates : ''}`).join('; ') + ']' : ''}`) }
  }

  const cov = { gamesRead, gamesOnBoard: games.length, playersJudged, topN: 5, teamsJudged: perTeam.length, bdlRows: bdl[2025].rows == null ? 0 : bdl[2025].rows, nbaRows: relayCalls.base.rs ? relayCalls.base.rs.rows.length : null, nbaReach, drift }
  M.coverage = cov
  log('')
  log(coverageLine(cov))

  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(`${OUT}/nba-ratings-source-${stamp}.txt`, L.join('\n') + '\n')
  fs.writeFileSync(`${OUT}/nba-ratings-source-${stamp}.json`, JSON.stringify(M, null, 1) + '\n')
  // exit 2: nothing could be read at all (an instrument that read nothing says nothing); a source that did not answer is a MEASUREMENT and exits 0
  process.exitCode = bdl[2025].rows == null && !rs.base && !relayCalls.base.rs && gamesRead === 0 ? 2 : 0
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest()
  else main().catch((e) => { console.error(`CRASH: ${e && e.stack ? e.stack : e}`); process.exitCode = 1 })
}
