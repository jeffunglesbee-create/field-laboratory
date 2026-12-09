#!/usr/bin/env node
// PROOF (ii) of the owner's choice (b), 2026-12-08: field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "Done condition", item 3:
// "a live NBA game's box score read through the client's path with per-player lines, committed as a probe log".
//
// nba-espn-box-probe-2026-12-08.mjs reads the RELAY from a runner. This file reads the CLIENT: it loads the deployed page in Chromium, lets the page's own code request
// /espn-summary for the games in play, and judges the prompt the page then builds. The per-player lines the client takes out of the box score ([LEADERS], [FOUL TROUBLE],
// [OFFICIALS]) are compared with per-player lines this file derives from the same answer on the wire. It holds no copy of the client's shaping code: the page runs it.
//
// HOW THE PAGE IS MADE TO BUILD THE PROMPT (measured 2026-12-08, jubilant-bassoon src/legacy/field.js):
//   initFIELDBrief -> fetchPrerenderedJournalism -> when the relay holds a brief the client returns before fetchCompoundEditorial (the hash it compares is set in the block above it),
//   so on a normal evening the compound prompt is never built. This probe answers GET /journalism/tonight with the relay's own documented "no brief yet" body
//   {"brief":null,"generatedAt":null} (the client treats that exact body as "not a fault"), so fetchCompoundEditorial runs: it reads the box score of up to two live NBA games
//   (fetchNBALiveBoxscore) and builds the prompt. The POST that carries it to field-claude-proxy is read and then ABORTED: no AI call is made, nothing is written.
//   The module-scoped caches (_nbaLiveBoxscoreCache, _nbaScoreLeaders) are not reachable from a page script (the page is a module: measured 2026-10-24, 2026-12-08), so the
//   prompt is the observable. window._lastCompoundPrompt is the page's own copy of it, read at each POST and compared.
//
// PREMISES (Rule 100), each with the one reading that refutes it:
//   P1  with the journalism stub the page builds a compound prompt          refuted by: zero POSTs to the proxy in the window (the survey run, no live game needed)
//   P2  the prompt's game blocks name tonight's NBA games                   refuted by: a live NBA game on the board named in no compound prompt (the coverage line says so)
//   P3  the latest 200 read of the event before the POST is what the client used   refuted by: a [LEADERS] line that matches an earlier read and not that one (case C03)
//   P4  window._lastCompoundPrompt is the prompt that was sent               refuted by: exposed_equals_post false on a compound POST
//   P5  a relay-held brief ends the client's compound path before the prompt is built (the reason for the journalism stub)   refuted by: one load without the stub that POSTs a compound prompt while the relay holds a brief (read from source, not yet run)
//   P6  the page treats a V2 NBA game with state "live", a clock and a period as in play, and takes its box-score event id from the V2 id   refuted by: the clean rehearsal does not PASS
//   P7  a real ESPN summary restated as in play is shaped by the page like a live one                                      refuted by: the clean rehearsal does not PASS
//
// WHAT A PASS MEANS, and what it does not (Rule 91): every live NBA game block found in a compound prompt was judged. Games on the board that no prompt named, or that were not
// in play when the prompt was built, are counted and named in the coverage line (the last line of the log). [ON COURT] is not judged: the client no longer prints it (retired 2026-12-09, field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, section 6).
//
//   node scripts/nba-client-path-probe.mjs --self-test          no browser, no network: designed timelines, the judge only
//   node scripts/nba-client-path-probe.mjs [--window 420] [--reload-every 120 [--clear-storage]]       FIELD_URL, OUT_DIR   needs the network and Chromium: run it on a runner
//   node scripts/nba-client-path-probe.mjs --rehearse --fixture <espn nba summary.json> [--tamper] [--window 75] [--reload-every 30]
//        the rehearsal: a stubbed board and box score, the clean run must PASS and the tampered run must FAIL (exit 0 when the verdict is the expected one); files are nba-client-path-rehearsal-*
import fs from 'node:fs'
import crypto from 'node:crypto'
import { isMain } from './checks.mjs'

const FIELD_URL = (process.env.FIELD_URL || 'https://jubilant-bassoon.jeffunglesbee.workers.dev') + '?wpt'
const OUT = process.env.OUT_DIR || 'outbox'
const PROXY_RE = /field-claude-proxy\.jeffunglesbee\.workers\.dev/
const JOURNALISM_RE = /\/journalism\/tonight(\?|$)/
export const SUMMARY_RE = /\/espn-summary\/sports\/basketball\/nba\/summary\?event=(\d+)/
const NO_BRIEF_BODY = '{"brief":null,"generatedAt":null}'

const toInt = (x) => (Number.isInteger(x) ? x : (typeof x === 'string' && /^-?\d+$/.test(x.trim()) ? parseInt(x, 10) : null))
// The contract the printed name follows (jubilant-bassoon docs/CC-CMD-2026-12-08-nba-suffix-names-last-token.md): the last token of the display name, and the last two when the
// last is a generational suffix. Written here from the CC-CMD's rule, not from the client's lastNameOf.
const SUFFIX = /^(?:Jr\.?|Sr\.?|II|III|IV)$/i
export function expectedPrinted(displayName) {
  const t = String(displayName).trim().split(/\s+/)
  const last = t[t.length - 1]
  return t.length >= 2 && SUFFIX.test(last) ? t.slice(-2).join(' ') : last
}

// ── the reader: one ESPN summary -> what a person would read off its box score ───────────────────────────────────────────────
export function readOf(sum) {
  const comp = sum && sum.header && Array.isArray(sum.header.competitions) ? sum.header.competitions[0] : null
  const cps = comp && Array.isArray(comp.competitors) ? comp.competitors : null
  const bp = sum && sum.boxscore && Array.isArray(sum.boxscore.players) ? sum.boxscore.players : null
  if (!comp || !cps || cps.length !== 2 || !bp || bp.length !== 2) return null
  const st = comp.status || {}
  const out = { state: st.type && st.type.state ? st.type.state : null, period: toInt(st.period), clock: st.displayClock != null ? String(st.displayClock) : null, teams: {}, officials: [] }
  for (const e of bp) {
    const abbr = e && e.team && e.team.abbreviation
    const grp = e && Array.isArray(e.statistics) ? e.statistics[0] : null
    if (typeof abbr !== 'string' || !abbr || !grp || !Array.isArray(grp.names) || !Array.isArray(grp.athletes)) return null
    const [iPts, iReb, iAst, iPf] = ['PTS', 'REB', 'AST', 'PF'].map((n) => grp.names.indexOf(n))
    if ([iPts, iReb, iAst, iPf].some((i) => i < 0)) return null
    const cp = cps.find((c) => c && c.team && String(c.team.id) === String(e.team.id)) || null
    const rows = []
    for (const a of grp.athletes) {
      const name = a && a.athlete && a.athlete.displayName
      if (typeof name !== 'string' || !name) continue
      if (!Array.isArray(a.stats) || a.stats.length !== grp.names.length) continue // a did-not-play row has no stats
      rows.push({ name, pts: toInt(a.stats[iPts]), reb: toInt(a.stats[iReb]), ast: toInt(a.stats[iAst]), pf: toInt(a.stats[iPf]), starter: a.starter === true })
    }
    out.teams[abbr] = { abbr, homeAway: cp ? cp.homeAway : null, athletes: grp.athletes.length, rows }
  }
  if (Object.keys(out.teams).length !== 2) return null
  const offs = sum && sum.gameInfo && sum.gameInfo.officials
  out.officials = Array.isArray(offs) ? offs.map((o) => o && o.displayName).filter((n) => typeof n === 'string' && n) : []
  return out
}

// ── the prompt: game blocks and the lines the client builds from the box score ───────────────────────────────────────────────
// A game's block runs from its header to the next game's header, or to the first line of a section that follows the slate. buildCompoundPrompt joins a game's items with
// "\n" and the games with "\n\n", and its NBA item (parts30.join('\n  ')) starts at COLUMN 0 and continues indented, so a rule of "indented lines only" ends the block at the
// first of the three lines and reads none of them. That was this function until run 48169230077: the rehearsal's clean run judged 4 of 4 blocks FAIL on a page that had printed
// the lines, and its tampered run "failed as expected" for the same wrong reason. C37 holds a prompt in the client's layout, which the client's own three line builders
// produced when run on the rehearsal's stub (outbox/nba-client-path-probe-2026-12-08.md, "What the first rehearsal found").
const HEADER_RE = /^- (.+?) (@|vs) (.+)$/
const LEAGUE_RE = /^\s+\[LEAGUE: ([^\]]+)\]/
const SLATE_END_RE = /^(SOCCER FIXTURES|REGULAR-SEASON GAMES|Return this exact JSON structure)/
const TAG_RE = /^\s*\[(LEADERS|FOUL TROUBLE|OFFICIALS|ON COURT)\]/
export function gameBlocks(prompt) {
  const lines = String(prompt).split('\n')
  const isHeader = (i) => i + 1 < lines.length && HEADER_RE.test(lines[i]) && LEAGUE_RE.test(lines[i + 1])
  const blocks = []
  for (let i = 0; i < lines.length; i++) {
    if (!isHeader(i)) continue
    const h = HEADER_RE.exec(lines[i])
    const lg = LEAGUE_RE.exec(lines[i + 1])
    const body = []
    for (let j = i + 1; j < lines.length && !isHeader(j) && !SLATE_END_RE.test(lines[j]); j++) body.push(lines[j])
    const pick = (tag) => body.filter((l) => l.trim().startsWith(tag))
    blocks.push({ header: lines[i], away: h[1], home: h[3], neutral: h[2] === 'vs', league: lg[1], body, leaders: pick('[LEADERS]'), foul: pick('[FOUL TROUBLE]'), officials: pick('[OFFICIALS]'), oncourt: pick('[ON COURT]') })
  }
  return blocks
}
// How many game blocks a compound prompt carries and under which league tags. The page prints at most 12 (buildCompoundPrompt keeps the twelve highest-ranked games, ties in the order the
// sections arrived), and a rehearsal that ended NOT JUDGED had no NBA block in any of its three compound prompts although both games were in play on the board and both reads were made
// (run 48197453139, 22.4 K characters a prompt against 23.3 K for the rehearsal beside it that was judged). This is the field that says whether such a prompt was full of other games or had
// none. It is recorded in the JSON and never judged.
export function leagueCounts(prompt) {
  const blocks = gameBlocks(prompt)
  const leagues = {}
  for (const b of blocks) leagues[b.league] = (leagues[b.league] || 0) + 1
  return { games: blocks.length, leagues }
}
export function parseLeaders(line) {
  const m = /^\s*\[LEADERS\] (.+)$/.exec(line)
  if (!m) return null
  const entries = []
  for (const p of m[1].split(' · ')) {
    const q = /^(.+?) (\d+)pts(?:\/(\d+)reb)?(?:\/(\d+)ast)? \(([A-Z0-9]{2,4})\)$/.exec(p)
    if (!q) return { bad: p, entries }
    entries.push({ name: q[1], pts: +q[2], reb: q[3] == null ? null : +q[3], ast: q[4] == null ? null : +q[4], tri: q[5] })
  }
  return { bad: null, entries }
}
export function parseFoul(line) {
  const m = /^\s*\[FOUL TROUBLE\] (.+)$/.exec(line)
  if (!m) return null
  const entries = []
  for (const p of m[1].split(' · ')) {
    const q = /^(.+?) (\d+) fouls \(([A-Z0-9]{2,4})\)$/.exec(p)
    if (!q) return { bad: p, entries }
    entries.push({ name: q[1], fouls: +q[2], tri: q[3] })
  }
  return { bad: null, entries }
}
export function parseOfficials(line) {
  const m = /^\s*\[OFFICIALS\] (.+)$/.exec(line)
  return m ? m[1].split('/') : null
}

// ── the judge: one game block against the latest 200 read of its event before the POST ──────────────────────────────────────
const nameOk = (displayName, printed) => printed === expectedPrinted(displayName) && (displayName === printed || displayName.endsWith(' ' + printed))
export function judgeBlock(block, R, boardEntry) {
  const checks = []
  const add = (id, ok, why) => checks.push({ id, ok: !!ok, why: ok ? '' : why })
  const tris = Object.keys(R.teams)
  const awayTri = tris.find((t) => R.teams[t].homeAway === 'away') || null
  const homeTri = tris.find((t) => R.teams[t].homeAway === 'home') || null
  // [LEADERS]: the top scorer of each side that has one, away first, with the stats the line prints
  const expectLead = {}
  for (const t of tris) {
    const sc = R.teams[t].rows.filter((r) => r.pts != null && r.pts > 0)
    if (sc.length) { const top = Math.max(...sc.map((r) => r.pts)); expectLead[t] = sc.filter((r) => r.pts === top) }
  }
  const nLead = Object.keys(expectLead).length
  if (block.leaders.length !== 1) add('leaders-line', nLead === 0 && block.leaders.length === 0, `${block.leaders.length} [LEADERS] lines in the block, the read has ${nLead} side(s) with a scorer`)
  else {
    const p = parseLeaders(block.leaders[0])
    if (!p || p.bad) add('leaders-parse', false, `unreadable part: ${p && p.bad}`)
    else {
      add('leaders-sides', p.entries.length === nLead && p.entries.every((e) => expectLead[e.tri]), `printed ${p.entries.map((e) => e.tri).join('+')}, the read has scorers for ${Object.keys(expectLead).join('+')}`)
      const order = p.entries.map((e) => (R.teams[e.tri] ? R.teams[e.tri].homeAway : '?'))
      add('leaders-order', order.every((x, i) => i === 0 || order[i - 1] !== 'home' || x === 'home') && !order.includes('?'), `away must print before home, printed ${order.join(',')}`)
      for (const e of p.entries) {
        const cand = expectLead[e.tri] || []
        const hit = cand.find((r) => r.pts === e.pts && nameOk(r.name, e.name))
        add(`leader-${e.tri}`, !!hit, `printed ${e.name} ${e.pts}pts, the read's top scorer for ${e.tri}: ${cand.map((r) => `${r.name} ${r.pts}`).join(' / ') || 'none'}`)
        if (hit) {
          add(`leader-${e.tri}-reb`, e.reb === hit.reb, `printed reb ${e.reb}, the read has ${hit.reb}`)
          add(`leader-${e.tri}-ast`, e.ast === hit.ast, `printed ast ${e.ast}, the read has ${hit.ast}`)
        }
      }
    }
  }
  // [FOUL TROUBLE]: starters at 3+ fouls in period 1 or 2, 4+ after; none when the period is unknown; the three highest
  const thr = R.period == null ? null : R.period <= 2 ? 3 : 4
  const qual = thr == null ? [] : tris.flatMap((t) => R.teams[t].rows.filter((r) => r.starter && r.pf != null && r.pf >= thr).map((r) => ({ name: r.name, fouls: r.pf, tri: t })))
  const wantN = Math.min(3, qual.length)
  if (block.foul.length > 1) add('foul-line', false, `${block.foul.length} [FOUL TROUBLE] lines`)
  else if (!block.foul.length) add('foul-line', wantN === 0, `no [FOUL TROUBLE] line, the read has ${qual.length} starter(s) at ${thr}+ fouls in period ${R.period}: ${qual.map((q) => `${q.name} ${q.fouls}`).join(', ')}`)
  else {
    const p = parseFoul(block.foul[0])
    if (!p || p.bad) add('foul-parse', false, `unreadable part: ${p && p.bad}`)
    else {
      const topSum = qual.map((q) => q.fouls).sort((a, b) => b - a).slice(0, 3).reduce((n, x) => n + x, 0)
      add('foul-count', p.entries.length === wantN, `printed ${p.entries.length}, expected ${wantN}`)
      add('foul-sum', p.entries.reduce((n, e) => n + e.fouls, 0) === topSum, `printed fouls sum ${p.entries.reduce((n, e) => n + e.fouls, 0)}, the top ${wantN} qualifying starters sum to ${topSum}`)
      add('foul-order', p.entries.every((e, i) => i === 0 || p.entries[i - 1].fouls >= e.fouls), 'printed order is not by fouls, highest first')
      for (const e of p.entries) {
        const hit = qual.find((q) => q.tri === e.tri && q.fouls === e.fouls && nameOk(q.name, e.name))
        add(`foul-${e.tri}-${e.name}`, !!hit, `printed ${e.name} ${e.fouls} fouls (${e.tri}), no starter of that team at that count in period ${R.period}`)
      }
    }
  }
  // [OFFICIALS]: every official the document lists, in order
  if (block.officials.length > 1) add('officials-line', false, `${block.officials.length} [OFFICIALS] lines`)
  else if (!block.officials.length) add('officials-line', R.officials.length === 0, `no [OFFICIALS] line, the read lists ${R.officials.length}`)
  else {
    const printed = parseOfficials(block.officials[0])
    add('officials-count', printed.length === R.officials.length, `printed ${printed.length}, the read lists ${R.officials.length}`)
    printed.forEach((n, i) => add(`official-${i + 1}`, i < R.officials.length && nameOk(R.officials[i], n), `printed ${n}, the read's official ${i + 1} is ${R.officials[i]}`))
  }
  return { ok: checks.every((c) => c.ok), checks, awayTri, homeTri, expectLead }
}

// ── the run: events in arrival order -> a verdict and its coverage ───────────────────────────────────────────────────────────
// events: { kind: 'board', seq, t, nba: [{ key, gid, state, period, clock, home, away }] }
//         { kind: 'read',  seq, t, eid, status, json }
//         { kind: 'post',  seq, t, prompt, exposed: boolean|null, board: [...] }
export function judgeRun(events, meta = {}) {
  const ev = [...events].sort((a, b) => a.seq - b.seq)
  const reads = ev.filter((e) => e.kind === 'read')
  const posts = ev.filter((e) => e.kind === 'post')
  const boards = ev.filter((e) => e.kind === 'board')
  const loads = ev.filter((e) => e.kind === 'load')
  const eidOf = (gid) => { const m = /^espn:(\d+)$/.exec(String(gid || '')); return m ? m[1] : null }
  const liveKeys = new Map()
  for (const b of [...boards, ...posts.map((p) => ({ nba: p.board || [] }))]) for (const g of b.nba || []) if (g.state === 'in') liveKeys.set(g.key, eidOf(g.gid))
  const judged = []
  const unjudged = []
  const compound = posts.filter((p) => /\[LEAGUE: /.test(String(p.prompt)))
  for (const p of compound) {
    for (const blk of gameBlocks(p.prompt).filter((b) => b.league === 'NBA')) {
      const key = `${blk.home}|${blk.away}`
      const ent = (p.board || []).find((g) => g.key === key) || null
      const rec = { postSeq: p.seq, header: blk.header.trim(), key, eid: ent ? eidOf(ent.gid) : null, boardState: ent ? ent.state : null, status: null, readSeq: null, checks: [], read: null,
        bodyLines: blk.body.length, printed: blk.body.filter((l) => TAG_RE.test(l)).map((l) => l.trim().slice(0, 400)) }
      if (!ent) { rec.status = 'FAIL'; rec.checks.push({ id: 'map', ok: false, why: `no board entry for ${key}` }); judged.push(rec); continue }
      if (ent.state !== 'in') { rec.status = 'NOT LIVE'; unjudged.push(rec); continue }
      const prior = reads.filter((r) => r.eid === rec.eid && r.status === 200 && r.seq < p.seq && readOf(r.json))
      const last = prior[prior.length - 1] || null
      if (!last) { rec.status = 'FAIL'; rec.checks.push({ id: 'read', ok: false, why: `no readable 200 answer for event ${rec.eid} before the POST (${reads.filter((r) => r.eid === rec.eid && r.seq < p.seq).map((r) => r.status).join(',') || 'no request at all'})` }); judged.push(rec); continue }
      rec.readSeq = last.seq
      rec.read = readOf(last.json)
      const j = judgeBlock(blk, rec.read, ent)
      rec.checks = j.checks
      rec.status = j.ok ? 'PASS' : 'FAIL'
      judged.push(rec)
    }
  }
  const liveN = liveKeys.size
  const named = new Set(judged.concat(unjudged).filter((r) => r.boardState === 'in').map((r) => r.key))
  const failN = judged.filter((r) => r.status === 'FAIL').length
  const passN = judged.filter((r) => r.status === 'PASS').length
  let verdict, reason
  if (liveN === 0) { verdict = 'NOT JUDGED'; reason = 'no NBA game was in play on the board in any sample' }
  else if (!judged.length) { verdict = 'NOT JUDGED'; reason = compound.length ? 'a live NBA game was on the board and no compound prompt carried a block for one' : 'a live NBA game was on the board and the page built no compound prompt' }
  else if (failN) { verdict = 'FAIL'; reason = `${failN} of ${judged.length} judged game block(s) failed` }
  else { verdict = 'PASS'; reason = `${passN} judged game block(s) passed` }
  const counts = { loads: loads.length, boards: boards.length, reads: reads.length, reads200: reads.filter((r) => r.status === 200).length, posts: posts.length, compound: compound.length,
    exposedEqual: compound.filter((p) => p.exposed === true).length, exposedUnequal: compound.filter((p) => p.exposed === false).length, liveGames: liveN, liveGamesNamed: [...named].filter((k) => liveKeys.has(k)).length,
    judged: judged.length, pass: passN, fail: failN, notLive: unjudged.length }
  const coverage = `coverage: ${counts.loads} page load(s); ${counts.compound} compound prompt(s) of ${counts.posts} POST(s) to the proxy; ${counts.judged} live NBA game block(s) judged (${passN} pass, ${failN} fail) and ${counts.notLive} block(s) skipped as not in play; ` +
    `${counts.liveGamesNamed} of ${counts.liveGames} live NBA game(s) on the board named in a prompt; ${counts.reads} /espn-summary read(s) captured (${counts.reads200} answered 200); ${counts.boards} board sample(s); ` +
    `window.${'_lastCompoundPrompt'} equal to the POST on ${counts.exposedEqual} of ${counts.compound}; [ON COURT] not judged (retired from the client 2026-12-09; it prints no such line); service worker blocked; journalism route answered with the no-brief body; proxy POSTs aborted${meta.clearStorage ? '; storage emptied at the start of every page load' : ''}${meta.rehearse ? `; REHEARSAL: /v2/games (NBA) and /espn-summary (NBA) were answered by the driver from a fixture${meta.tamper ? ', and the judge was given a copy of each read with every PTS raised by one' : ''}; this is evidence about the probe, not about the relay or a game` : ''}${meta.windowSec ? `; window ${meta.windowSec} s` : ''}`
  return { verdict, reason, counts, judged, unjudged, liveKeys: [...liveKeys.entries()], coverage }
}

// ── the rehearsal's expectation ──────────────────────────────────────────────────────────────────────────────────────────────
// A clean rehearsal is met by a PASS. A tampered rehearsal is met only by the tamper's own FAIL: every judged block failed, and only on the printed leaders' points (check ids
// leader-<TRI>). Run 48169230077 gave a tampered FAIL for another reason (the judge read none of the lines the page had printed), which "any FAIL" called MET.
export const failedIds = (res) => [...new Set(res.judged.flatMap((r) => r.checks.filter((c) => !c.ok).map((c) => c.id)))].sort()
export function rehearsalMet(res, expect) {
  const ids = failedIds(res)
  if (expect === 'PASS') return { met: res.verdict === 'PASS', ids }
  return { met: res.judged.length > 0 && res.judged.every((r) => r.status === 'FAIL') && ids.every((id) => /^leader-[A-Z0-9]+$/.test(id)), ids }
}

// ── the log: what is committed ───────────────────────────────────────────────────────────────────────────────────────────────
export function renderLog(res, meta = {}) {
  const L = []
  L.push(`nba-client-path probe  ${meta.stamp || ''}  page ${meta.url || FIELD_URL}  sw ${meta.sw || '?'}${meta.rehearse ? '  REHEARSAL (a stubbed board and box score: evidence about the probe, not about the relay or a game)' : ''}`)
  L.push(`verdict: ${meta.rehearse ? 'REHEARSAL ' : ''}${res.verdict} — ${res.reason}`)
  if (meta.rehearse) { const m = rehearsalMet(res, meta.expect); L.push(`rehearsal expected ${meta.expect === 'FAIL' ? "FAIL on the printed leaders' points only" : meta.expect}, observed ${res.verdict}${res.judged.length ? ` (failing checks: ${m.ids.join(', ') || 'none'})` : ''}: ${m.met ? 'MET' : 'NOT MET'}`) }
  L.push(`live NBA games on the board: ${res.liveKeys.length ? res.liveKeys.map(([k, e]) => `${k} (event ${e})`).join('; ') : 'none'}`)
  for (const r of res.judged) {
    L.push(`${r.status}  POST seq ${r.postSeq}  ${r.header}  event ${r.eid}  read seq ${r.readSeq}`)
    const R = r.read
    if (R) {
      L.push(`    box score read: period ${R.period} clock ${R.clock} state ${R.state}; officials ${R.officials.join(', ') || 'none'}`)
      for (const t of Object.keys(R.teams)) {
        const top = [...R.teams[t].rows].filter((x) => x.pts != null).sort((a, b) => b.pts - a.pts).slice(0, 5)
        L.push(`    ${t} (${R.teams[t].homeAway}) ${R.teams[t].athletes} athletes listed, ${R.teams[t].rows.length} with stats; top by points: ${top.map((x) => `${x.name} ${x.pts}pts/${x.reb}reb/${x.ast}ast/${x.pf}pf${x.starter ? '*' : ''}`).join(' | ')}`)
      }
    }
    if (r.printed) { L.push(`    block: ${r.bodyLines} line(s), ${r.printed.length} of them lines this probe reads ([LEADERS], [FOUL TROUBLE], [OFFICIALS], [ON COURT])`); for (const p of r.printed) L.push(`    printed: ${p}`) }
    for (const c of r.checks) L.push(`    ${c.ok ? 'ok  ' : 'FAIL'} ${c.id}${c.ok ? '' : ': ' + c.why}`)
  }
  for (const r of res.unjudged) L.push(`SKIPPED  POST seq ${r.postSeq}  ${r.header}  board state ${r.boardState}`)
  L.push(res.coverage)
  return L.join('\n') + '\n'
}

// ── the rehearsal's world: the two answers the driver gives in place of the relay's, as pure functions ─────────────────────────────
// WHY A REHEARSAL. Nothing in the self-test runs the page's own code: its prompt strings are written from a reading of the client's source, and a reading is not an
// execution (CLAUDE.md, "Probe-first"). With no NBA game in play the live path cannot be exercised by waiting, so the driver answers GET /v2/games?sport=nba with the
// relay's own answer patched so the first two games are in play, and GET /espn-summary (NBA) with a real ESPN summary (jubilant-bassoon docs/adapter-fixtures-espn-nba-
// summary-ok.json, captured per outbox/nba-espn-summary-fixture-provenance-2026-12-08.md) restated as in play. The page's code does the rest, and the prompt it builds is read and
// judged like any other. A second, tampered run gives the judge a copy of each read with every PTS raised by one: it must go red, or the judge cannot see a wrong number
// in a real prompt. The log says REHEARSAL on its first two lines and in its coverage line, and its files are named nba-client-path-rehearsal-*.
export const REHEARSAL_SPECS = [{ period: 2, clock: '5:30', label: 'Q2', home: 52, away: 47 }, { period: 4, clock: '2:10', label: 'Q4', home: 101, away: 98 }]
export function liveV2Nba(answer, nowMs) {
  const body = answer === undefined ? null : JSON.parse(JSON.stringify(answer))
  const live = []
  const games = body && Array.isArray(body.games) ? body.games : []
  for (const fg of games) {
    if (live.length >= REHEARSAL_SPECS.length) break
    const m = fg && typeof fg.id === 'string' ? /^espn:(\d+)$/.exec(fg.id) : null
    if (!m) continue
    const spec = REHEARSAL_SPECS[live.length]
    fg.state = 'live'; fg.clock = spec.clock; fg.periodNum = spec.period; fg.periodLabel = spec.label
    fg.home = { ...fg.home, score: spec.home }; fg.away = { ...fg.away, score: spec.away }
    if (typeof fg.start === 'string') fg.start = new Date(nowMs - 3600000).toISOString()
    live.push({ eid: m[1], ...spec })
  }
  return { body, live }
}
export function inPlaySummary(fixture, spec) {
  const s = JSON.parse(JSON.stringify(fixture))
  s.header.competitions[0].status = { type: { id: '2', name: 'STATUS_IN_PROGRESS', state: 'in', completed: false }, period: spec.period, displayClock: spec.clock }
  return s
}
export function tamperedRead(doc) {
  const s = JSON.parse(JSON.stringify(doc))
  for (const e of (s && s.boxscore && s.boxscore.players) || []) {
    for (const g of e.statistics || []) {
      const i = (g.names || []).indexOf('PTS')
      if (i < 0) continue
      for (const a of g.athletes || []) if (Array.isArray(a.stats) && /^\d+$/.test(String(a.stats[i]))) a.stats[i] = String(Number(a.stats[i]) + 1)
    }
  }
  return s
}
// --clear-storage: the driver installs this as an init script, so EVERY document the page loads starts with empty localStorage and sessionStorage, whatever the page wrote while it unloaded.
// Measured 2026-12-09 (runs 48197453139 and 48203926137, 10 loads in the second): a browser context that has made one compound attempt makes no second one on a reload, so a long watch judged
// only the moment of its first load. fetchCompoundEditorial returns before it builds a prompt when the day's budget or a 429 back-off says so (field.js:27493; both are kept in the page's storage,
// read from source, NOT yet shown to be the guard that holds: the run with this flag is that measurement). The helper takes the window so that reading a store that throws (an opaque origin
// at about:blank) happens inside its own try, and so that the self-test can hand it a window that behaves like that.
export const resetStorage = (w) => {
  try { w.localStorage.clear() } catch (_) { /* a store that will not clear is read as it is */ }
  try { w.sessionStorage.clear() } catch (_) { /* the same */ }
}

// ── designed timelines for the self-test ─────────────────────────────────────────────────────────────────────────────────────
const NAMES = ['MIN', 'PTS', 'FG', '3PT', 'FT', 'REB', 'AST', 'TO', 'STL', 'BLK', 'OREB', 'DREB', 'PF', '+/-']
const row = (name, pts, reb, ast, pf, starter = true, dnp = false, rebCell = null) => ({ athlete: { id: name, displayName: name }, starter, stats: dnp ? [] : ['20', String(pts), '1-2', '0-1', '0-0', rebCell != null ? rebCell : String(reb), String(ast), '0', '0', '0', '0', '0', String(pf), '0'] })
const summary = ({ state = 'in', period = 2, away, home, officials = ['Scott Foster', 'Tony Brothers', 'Ed Malloy'] }) => ({
  header: { competitions: [{ status: { type: { state }, period, displayClock: '5:12' }, competitors: [{ homeAway: 'home', team: { id: '1' }, score: '41' }, { homeAway: 'away', team: { id: '2' }, score: '40' }] }] },
  boxscore: { players: [{ team: { id: '2', abbreviation: 'BOS' }, statistics: [{ names: NAMES, athletes: away }] }, { team: { id: '1', abbreviation: 'ATL' }, statistics: [{ names: NAMES, athletes: home }] }] },
  gameInfo: { officials: officials.map((n) => ({ displayName: n, position: { name: 'Referee' } })) },
})
const AWAY1 = [row('Jayson Tatum', 20, 7, 5, 2), row('Jaylen Brown', 12, 3, 2, 3), row('Derrick White', 8, 2, 4, 1), row('Bench Guy', 3, 1, 0, 0, false), row('Never Played', 0, 0, 0, 0, false, true)]
const AWAY2 = [row('Jayson Tatum', 24, 7, 5, 2), row('Jaylen Brown', 12, 3, 2, 3), row('Derrick White', 8, 2, 4, 1), row('Bench Guy', 3, 1, 0, 0, false), row('Never Played', 0, 0, 0, 0, false, true)]
const HOME = [row('Jalen Johnson', 25, 9, 6, 1), row('Dyson Daniels', 10, 4, 3, 2), row('Bench Two', 5, 2, 1, 1, false)]
const S1 = summary({ away: AWAY1, home: HOME })
const S2 = summary({ away: AWAY2, home: HOME })
const BOARD_LIVE = [{ key: 'Atlanta Hawks|Boston Celtics', gid: 'espn:401937079', state: 'in', period: 2, clock: '5:12', home: 41, away: 40 }]
const BOARD_PRE = [{ key: 'Atlanta Hawks|Boston Celtics', gid: 'espn:401937079', state: 'pre', period: 0, clock: '0.0', home: 0, away: 0 }]
const LEAD_OK = '  [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Johnson 25pts/9reb/6ast (ATL)'
const FOUL_OK = '  [FOUL TROUBLE] Brown 3 fouls (BOS)'
const OFF_OK = '  [OFFICIALS] Foster/Brothers/Malloy'
// The layout buildCompoundPrompt prints for a game in play: one item per line, the NBA item (its lines joined by "\n  ") starting at column 0, an indented line after it,
// and a blank line before the next game. The designed prompts below used to indent every line, which no page prints (see gameBlocks).
const NBA_ITEM = (parts) => parts.map((l) => l.trim()).filter(Boolean).join('\n  ')
const GAME_FLOW = '  [GAME FLOW: CHAOTIC — drama swinging significantly this period]'
const prompt = (...parts) => ['Tonight\'s slate', '- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', ...(NBA_ITEM(parts) ? [NBA_ITEM(parts)] : []), GAME_FLOW, '', '- Other Away @ Other Home', '  [LEAGUE: NHL]', '  plain'].join('\n')
const OK_PROMPT = prompt(LEAD_OK, FOUL_OK, OFF_OK)
// a timeline: board sample, reads, POST; every case builds on it
const tl = (over = {}) => {
  const o = { reads: [{ seq: 2, eid: '401937079', status: 200, json: S1 }, { seq: 3, eid: '401937079', status: 200, json: S2 }], post: { seq: 5, prompt: OK_PROMPT, exposed: true, board: BOARD_LIVE }, board: BOARD_LIVE, ...over }
  const ev = [{ kind: 'board', seq: 1, t: 0, nba: o.board }]
  for (const r of o.reads) ev.push({ kind: 'read', t: 0, ...r })
  if (o.post) ev.push({ kind: 'post', t: 0, ...o.post })
  return ev
}
const withPost = (p, extra = {}) => ({ post: { seq: 5, exposed: true, board: BOARD_LIVE, prompt: p, ...extra } })
const SUFFIX_HOME = [row('Jaren Jackson Jr.', 25, 9, 6, 1), row('Dyson Daniels', 10, 4, 3, 2)]
const SUF = summary({ away: AWAY2, home: SUFFIX_HOME })
const AWAY_PF4 = [row('Jayson Tatum', 24, 7, 5, 2), row('Jaylen Brown', 12, 3, 2, 4), row('Derrick White', 8, 2, 4, 1), row('Bench Guy', 3, 1, 0, 0, false)]
const S4A = summary({ period: 4, away: AWAY2, home: HOME }) // Brown at 3 fouls in the 4th: below the threshold of 4
const S4B = summary({ period: 4, away: AWAY_PF4, home: HOME }) // Brown at 4 fouls in the 4th: at it
const S2F = summary({ away: AWAY2, home: [row('Jalen Johnson', 25, 9, 6, 1), row('Dyson Daniels', 10, 4, 3, 4), row('Bench Two', 5, 2, 1, 1, false)] }) // Brown at 3 and Daniels at 4 fouls in period 2
const BOARD_MEM_PRE = { key: 'San Antonio Spurs|Memphis Grizzlies', gid: 'espn:401937080', state: 'pre', period: 0, clock: '0.0', home: 0, away: 0 }
// two games in play, as the rehearsal puts them on the board; the second is `- San Antonio Spurs @ Memphis Grizzlies`, so its board key is home|away
const BOARD_TWO = [BOARD_LIVE[0], { key: 'Memphis Grizzlies|San Antonio Spurs', gid: 'espn:401937080', state: 'in', period: 2, clock: '5:12', home: 41, away: 40 }]
const TWO_GAMES = (aParts) => ['Tonight\'s slate', '- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', NBA_ITEM(aParts), GAME_FLOW, '', '- San Antonio Spurs @ Memphis Grizzlies', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 9:30 PM ET', NBA_ITEM([LEAD_OK, FOUL_OK, OFF_OK]), GAME_FLOW].join('\n')
// the client's layout and an older one, as literal text (C37 to C39)
const REAL_LAYOUT = ['Tonight\'s slate', '- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', '  [WHEN: tonight]', LEAD_OK.trim(), FOUL_OK, OFF_OK, GAME_FLOW, '', '- Other Away @ Other Home', '  [LEAGUE: NHL]', '  plain'].join('\n')
const ALL_INDENTED = ['Tonight\'s slate', '- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', LEAD_OK, FOUL_OK, OFF_OK, GAME_FLOW, '', '- Other Away @ Other Home', '  [LEAGUE: NHL]', '  plain'].join('\n')
const BLANK_INSIDE = ['Tonight\'s slate', '- Boston Celtics @ Atlanta Hawks', '  [LEAGUE: NBA]', '  Start: Tue, Dec 8, 7:00 PM ET', LEAD_OK.trim(), '', FOUL_OK, OFF_OK, GAME_FLOW, '', '- Other Away @ Other Home', '  [LEAGUE: NHL]', '  plain'].join('\n')
// results written by hand, so that the cases for the rehearsal's expectation and its log do not depend on the judge (a record of one block, with the checks that failed in it)
const rec = (status, failing = []) => ({ status, postSeq: 1, header: '- A @ B', key: 'B|A', eid: '1', boardState: 'in', readSeq: 1, read: null, bodyLines: 4, printed: [], checks: failing.length ? failing.map((id) => ({ id, ok: false, why: 'x' })) : [{ id: 'leaders-line', ok: true, why: '' }] })
const fake = (...recs) => ({ verdict: recs.some((r) => r.status === 'FAIL') ? 'FAIL' : recs.length ? 'PASS' : 'NOT JUDGED', reason: 'written by hand', judged: recs, unjudged: [], liveKeys: [], coverage: 'coverage: written by hand' })
const R_PASS = fake(rec('PASS'))
const R_OWN = fake(rec('FAIL', ['leader-ATL', 'leader-BOS']), rec('FAIL', ['leader-BOS'])) // the tamper's own failure: leader points, in every block
const R_OTHER = fake(rec('FAIL', ['leaders-line', 'foul-line', 'officials-line'])) // what run 48169230077 gave
const R_MIXED = fake(rec('FAIL', ['leader-ATL', 'officials-line']))
const R_ONE = fake(rec('FAIL', ['leader-ATL']), rec('PASS'))
const R_NONE = fake()
// a verdict with the checks that failed behind it, so that a FAIL for the wrong reason is not the same answer as a FAIL for the right one
const verdictOn = (r) => (r.verdict === 'FAIL' ? `FAIL on ${failedIds(r).join(',')}` : r.verdict)
export const CASES = [
  { id: 'C01', what: 'a live game, the prompt built from the latest read: leaders, fouls and officials all match', ev: tl(), want: 'PASS' },
  { id: 'C02', what: 'the printed points differ from the read by one', ev: tl(withPost(prompt('  [LEADERS] Tatum 23pts/7reb/5ast (BOS) · Johnson 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C03', what: 'the prompt carries the numbers of the first read although a second 200 read arrived before the POST', ev: tl(withPost(prompt('  [LEADERS] Tatum 20pts/7reb/5ast (BOS) · Johnson 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C04', what: 'a live game with scorers and no [LEADERS] line', ev: tl(withPost(prompt(FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C05', what: 'a suffix name printed as the suffix alone', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: SUF }], ...withPost(prompt('  [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Jr. 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK)) }), want: 'FAIL' },
  { id: 'C06', what: 'a suffix name printed with its surname', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: SUF }], ...withPost(prompt('  [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Jackson Jr. 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK)) }), want: 'PASS' },
  { id: 'C07', what: 'the only NBA game is not in play: not judged, never a pass', ev: tl({ board: BOARD_PRE, post: { seq: 5, exposed: true, board: BOARD_PRE, prompt: prompt() } }), want: 'NOT JUDGED' },
  { id: 'C08', what: 'a game in play and no compound prompt captured: not judged, never a pass', ev: tl({ post: null }), want: 'NOT JUDGED' },
  { id: 'C09', what: 'a starter at 3 fouls in period 2 and no [FOUL TROUBLE] line', ev: tl(withPost(prompt(LEAD_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C10', what: 'a [FOUL TROUBLE] line naming a starter who is below the threshold', ev: tl(withPost(prompt(LEAD_OK, '  [FOUL TROUBLE] Brown 3 fouls (BOS) · White 1 fouls (BOS)', OFF_OK))), want: 'FAIL' },
  { id: 'C11', what: 'two officials printed of the three the document lists', ev: tl(withPost(prompt(LEAD_OK, FOUL_OK, '  [OFFICIALS] Foster/Brothers'))), want: 'FAIL' },
  { id: 'C12', what: 'only a read AFTER the POST matches the printed numbers', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S1 }, { seq: 9, eid: '401937079', status: 200, json: S2 }], ...withPost(prompt(LEAD_OK, FOUL_OK, OFF_OK)) }), want: 'FAIL' },
  { id: 'C13', what: 'two scorers tie for the lead: either is accepted', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: summary({ away: AWAY2, home: [row('Jalen Johnson', 25, 9, 6, 1), row('Dyson Daniels', 25, 4, 3, 2)] }) }], ...withPost(prompt('  [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Daniels 25pts/4reb/3ast (ATL)', FOUL_OK, OFF_OK)) }), want: 'PASS' },
  { id: 'C14', what: 'the prompt\'s game has no board entry under its names', ev: tl({ board: [{ ...BOARD_LIVE[0], key: 'Some Other|Pair' }], post: { seq: 5, exposed: true, board: [{ ...BOARD_LIVE[0], key: 'Some Other|Pair' }], prompt: OK_PROMPT } }), want: 'FAIL' },
  { id: 'C15', what: 'a [LEADERS] line for a game whose event was never requested', ev: tl({ reads: [] }), want: 'FAIL' },
  { id: 'C16', what: 'home leader printed before the away leader', ev: tl(withPost(prompt('  [LEADERS] Johnson 25pts/9reb/6ast (ATL) · Tatum 24pts/7reb/5ast (BOS)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C17', what: 'the latest read answered 503 with a readable body of older numbers: the earlier 200 read is the source', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S2 }, { seq: 3, eid: '401937079', status: 503, json: S1 }] }), want: 'PASS' },
  { id: 'C18', what: 'one side with a scorer left out of the line', ev: tl(withPost(prompt('  [LEADERS] Tatum 24pts/7reb/5ast (BOS)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C19', what: 'a rebounds cell ESPN left unreadable is left out of the line', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: summary({ away: AWAY2, home: [row('Jalen Johnson', 25, 9, 6, 1, true, false, '--'), row('Dyson Daniels', 10, 4, 3, 2)] }) }], ...withPost(prompt('  [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Johnson 25pts/6ast (ATL)', FOUL_OK, OFF_OK)) }), want: 'PASS' },
  { id: 'C20', what: 'the last line of the log is the coverage line', run: (res) => renderLog(res).trimEnd().split('\n').pop().startsWith('coverage: '), ev: tl(), want: true },
  { id: 'C21', what: 'the coverage line names the live games it did and did not reach', run: (res) => /1 of 1 live NBA game\(s\) on the board named in a prompt/.test(res.coverage) && /1 live NBA game block\(s\) judged \(1 pass, 0 fail\)/.test(res.coverage), ev: tl(), want: true },
  { id: 'C22', what: 'a live NBA game on the board that no prompt names is counted, not passed', ev: tl({ board: [...BOARD_LIVE, { key: 'San Antonio Spurs|Memphis Grizzlies', gid: 'espn:401937080', state: 'in', period: 1, clock: '9:00', home: 2, away: 4 }], post: { seq: 5, exposed: true, board: BOARD_LIVE, prompt: OK_PROMPT } }), run: (res) => /1 of 2 live NBA game\(s\) on the board named in a prompt/.test(res.coverage), want: true },
  { id: 'C23', what: 'the exposed copy that differs from the POST is counted', ev: tl(withPost(OK_PROMPT, { exposed: false })), run: (res) => res.counts.exposedUnequal === 1 && res.counts.exposedEqual === 0, want: true },
  { id: 'C24', what: 'a [FOUL TROUBLE] name printed under the other team\'s tricode', ev: tl(withPost(prompt(LEAD_OK, '  [FOUL TROUBLE] Brown 3 fouls (ATL)', OFF_OK))), want: 'FAIL' },
  { id: 'C25', what: 'period 4, a starter at 3 fouls: below the threshold, no [FOUL TROUBLE] line expected', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S4A }], ...withPost(prompt(LEAD_OK, OFF_OK)) }), want: 'PASS' },
  { id: 'C26', what: 'period 4, a starter at 4 fouls and no [FOUL TROUBLE] line', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S4B }], ...withPost(prompt(LEAD_OK, OFF_OK)) }), want: 'FAIL' },
  { id: 'C27', what: 'the printed rebounds differ from the read', ev: tl(withPost(prompt('  [LEADERS] Tatum 24pts/6reb/5ast (BOS) · Johnson 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C29', what: 'the printed assists differ from the read', ev: tl(withPost(prompt('  [LEADERS] Tatum 24pts/7reb/4ast (BOS) · Johnson 25pts/9reb/6ast (ATL)', FOUL_OK, OFF_OK))), want: 'FAIL' },
  { id: 'C30', what: 'two starters in foul trouble printed lowest fouls first', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S2F }], ...withPost(prompt(LEAD_OK, '  [FOUL TROUBLE] Brown 3 fouls (BOS) · Daniels 4 fouls (ATL)', OFF_OK)) }), want: 'FAIL' },
  { id: 'C31', what: 'three officials printed, the third a different person from the document\'s third', ev: tl(withPost(prompt(LEAD_OK, FOUL_OK, '  [OFFICIALS] Foster/Brothers/Smith'))), want: 'FAIL' },
  { id: 'C32', what: 'two starters in foul trouble printed highest fouls first', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S2F }], ...withPost(prompt(LEAD_OK, '  [FOUL TROUBLE] Daniels 4 fouls (ATL) · Brown 3 fouls (BOS)', OFF_OK)) }), want: 'PASS' },
  { id: 'C28', what: 'a game not yet in play is skipped and the game in play beside it is judged', ev: tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S2 }], board: [BOARD_LIVE[0], BOARD_MEM_PRE], post: { seq: 5, exposed: true, board: [BOARD_LIVE[0], BOARD_MEM_PRE], prompt: OK_PROMPT + '\n- Memphis Grizzlies @ San Antonio Spurs\n  [LEAGUE: NBA]\n  Start: Tue, Dec 8, 9:30 PM ET' } }), want: 'PASS' },
  { id: 'C33', what: 'page loads are counted from the load events, not from the POSTs', ev: [...tl(), { kind: 'load', seq: 0, t: 0 }, { kind: 'load', seq: 9, t: 120 }], want: 2, run: (res) => res.counts.loads },
  { id: 'C34', what: 'the log of a rehearsal says REHEARSAL in its title, its verdict and its coverage line, and the log of a live run says it nowhere', ev: tl(), want: 'labelled', run: (res) => {
    const a = renderLog(res, { rehearse: true, expect: 'PASS' }).split('\n')
    const live = renderLog(res, {})
    return /REHEARSAL/.test(a[0]) && a[1].startsWith(`verdict: REHEARSAL ${res.verdict} `) && /REHEARSAL/.test(judgeRun(tl(), { rehearse: true }).coverage) && !/REHEARSAL/i.test(live) ? 'labelled' : 'not' } },
  { id: 'C35', what: 'the expectation line of a clean rehearsal says MET for a PASS and NOT MET for a FAIL, names the checks that failed, and a live log has none', ev: [], want: 'right', run: () => {
    const met = renderLog(R_PASS, { rehearse: true, expect: 'PASS' }).split('\n')
    const notMet = renderLog(R_OTHER, { rehearse: true, expect: 'PASS' }).split('\n')
    return met.includes('rehearsal expected PASS, observed PASS (failing checks: none): MET') && notMet.includes('rehearsal expected PASS, observed FAIL (failing checks: foul-line, leaders-line, officials-line): NOT MET')
      && !renderLog(R_PASS, {}).split('\n').some((l) => l.startsWith('rehearsal expected')) ? 'right' : 'wrong' } },
  { id: 'C36', what: 'a copy of each read with every PTS raised by one, against a prompt built from the untouched reads, is a FAIL on the printed leaders\' points and on nothing else (the tampered rehearsal must go red for the right reason)', ev: [], want: 'FAIL on leader-ATL,leader-BOS', run: () => verdictOn(judgeRun(tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: tamperedRead(S1) }, { seq: 3, eid: '401937079', status: 200, json: tamperedRead(S2) }] }), {})) },
  { id: 'C37', what: 'the layout a page prints (first NBA line at column 0, the next ones indented, an indented line after them) is read in full', ev: tl(withPost(REAL_LAYOUT)), want: 'PASS' },
  { id: 'C38', what: 'every line indented, as an older build printed them, is read in full', ev: tl(withPost(ALL_INDENTED)), want: 'PASS' },
  { id: 'C39', what: 'a blank line inside a game\'s block does not end it', ev: tl(withPost(BLANK_INSIDE)), want: 'PASS' },
  { id: 'C40', what: 'the [LEADERS] line of the next game is not this game\'s: a game with no such line fails on that alone while the game below it, complete, passes', ev: [], want: 'FAIL on leaders-line', run: () => verdictOn(judgeRun(tl({ reads: [{ seq: 2, eid: '401937079', status: 200, json: S2 }, { seq: 3, eid: '401937080', status: 200, json: S2 }], board: BOARD_TWO, post: { seq: 5, exposed: true, board: BOARD_TWO, prompt: TWO_GAMES([FOUL_OK, OFF_OK]) } }), {})) },
  { id: 'C41', what: 'the expectation line of a tampered rehearsal says MET for its own failure and NOT MET for a failure of another kind, and names the checks', ev: [], want: 'right', run: () => {
    const own = renderLog(R_OWN, { rehearse: true, expect: 'FAIL' }).split('\n')
    const other = renderLog(R_OTHER, { rehearse: true, expect: 'FAIL' }).split('\n')
    return own.includes('rehearsal expected FAIL on the printed leaders\' points only, observed FAIL (failing checks: leader-ATL, leader-BOS): MET') && other.includes('rehearsal expected FAIL on the printed leaders\' points only, observed FAIL (failing checks: foul-line, leaders-line, officials-line): NOT MET') ? 'right' : 'wrong' } },
  { id: 'C42', what: 'a clean rehearsal is met by a PASS and by nothing else', ev: [], want: true, run: () => rehearsalMet(R_PASS, 'PASS').met === true && rehearsalMet(R_OTHER, 'PASS').met === false && rehearsalMet(R_NONE, 'PASS').met === false },
  { id: 'C43', what: 'a tampered rehearsal is met by a FAIL on the leaders\' points in every judged block', ev: [], want: true, run: () => rehearsalMet(R_OWN, 'FAIL').met },
  { id: 'C44', what: 'a tampered rehearsal is not met by a FAIL on the lines being missing (what run 48169230077 gave)', ev: [], want: false, run: () => rehearsalMet(R_OTHER, 'FAIL').met },
  { id: 'C45', what: 'a tampered rehearsal is not met by a PASS, nor by a run that judged nothing', ev: [], want: true, run: () => rehearsalMet(R_PASS, 'FAIL').met === false && rehearsalMet(R_NONE, 'FAIL').met === false },
  { id: 'C46', what: 'a tampered rehearsal is not met by the leaders\' points failing together with another check', ev: [], want: false, run: () => rehearsalMet(R_MIXED, 'FAIL').met },
  { id: 'C47', what: 'a tampered rehearsal is not met when one judged block failed and another passed', ev: [], want: false, run: () => rehearsalMet(R_ONE, 'FAIL').met },
  { id: 'C48', what: 'the log prints the lines the page printed in each judged block, so a FAIL can be read against them', ev: tl(), want: true, run: (res) => { const t = renderLog(res, {}); return t.includes('    printed: [LEADERS] Tatum 24pts/7reb/5ast (BOS) · Johnson 25pts/9reb/6ast (ATL)') && /block: \d+ line\(s\), 3 of them lines this probe reads/.test(t) } },
  { id: 'C49', what: 'the record of a judged block carries the lines the page printed and the block\'s length', ev: tl(), want: true, run: (res) => { const r = res.judged[0]; return !!r && r.printed.length === 3 && r.printed[0].startsWith('[LEADERS]') && r.bodyLines >= 5 } },
  { id: 'C50', what: 'the coverage line says the storage was emptied at the start of every page load when the run was started with --clear-storage, and does not say so otherwise', ev: tl(), want: true, run: () => {
    const on = judgeRun(tl(), { clearStorage: true }).coverage, off = judgeRun(tl(), {}).coverage
    return on.includes('; storage emptied at the start of every page load') && !off.includes('storage emptied') } },
]

function selfTest() {
  let bad = 0
  for (const c of CASES) {
    const res = judgeRun(c.ev, {})
    const got = c.run ? c.run(res) : res.verdict
    const ok = got === c.want
    if (!ok) bad++
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${c.id} ${c.what}${ok ? '' : `  (want ${c.want}, got ${got}${res.judged.length ? '; ' + res.judged.flatMap((r) => r.checks.filter((k) => !k.ok).map((k) => k.id)).join(',') : ''})`}`)
  }
  // the parsers, on the client's own formats
  const pz = [
    ['P1', 'leaders with all three stats', () => JSON.stringify(parseLeaders('  [LEADERS] A 24pts/7reb/5ast (BOS) · B 3pts (ATL)')) === JSON.stringify({ bad: null, entries: [{ name: 'A', pts: 24, reb: 7, ast: 5, tri: 'BOS' }, { name: 'B', pts: 3, reb: null, ast: null, tri: 'ATL' }] })],
    ['P2', 'leaders with a missing rebounds', () => JSON.stringify(parseLeaders('  [LEADERS] A 24pts/5ast (BOS)').entries) === JSON.stringify([{ name: 'A', pts: 24, reb: null, ast: 5, tri: 'BOS' }])],
    ['P3', 'a suffix name in a leaders line', () => parseLeaders('  [LEADERS] Jackson Jr. 25pts/9reb/6ast (MEM)').entries[0].name === 'Jackson Jr.'],
    ['P4', 'an unreadable leaders part is reported', () => parseLeaders('  [LEADERS] nonsense').bad === 'nonsense'],
    ['P5', 'foul trouble entries', () => JSON.stringify(parseFoul('  [FOUL TROUBLE] Brown 3 fouls (BOS) · White 4 fouls (ATL)').entries) === JSON.stringify([{ name: 'Brown', fouls: 3, tri: 'BOS' }, { name: 'White', fouls: 4, tri: 'ATL' }])],
    ['P6', 'officials split on the slash', () => JSON.stringify(parseOfficials('  [OFFICIALS] A/B/C')) === JSON.stringify(['A', 'B', 'C'])],
    ['P7', 'expectedPrinted keeps the suffix and nothing else', () => expectedPrinted('Jaren Jackson Jr.') === 'Jackson Jr.' && expectedPrinted('Gary Payton II') === 'Payton II' && expectedPrinted('Karl-Anthony Towns') === 'Towns' && expectedPrinted('Nene') === 'Nene' && expectedPrinted('Jr.') === 'Jr.'],
    ['P8', 'a block is found only with a [LEAGUE:] line under its header', () => gameBlocks('- A @ B · extra\n- C @ D\n  [LEAGUE: NBA]\n  x').length === 1],
    ['P9', 'inPlaySummary restates a final document as in play with the given period and clock, and leaves the original alone', () => { const fin = summary({ state: 'post', period: null, away: AWAY1, home: HOME }); const r = readOf(inPlaySummary(fin, { period: 3, clock: '1:02' })); return !!r && r.state === 'in' && r.period === 3 && r.clock === '1:02' && readOf(fin).state === 'post' }],
    ['P10', 'liveV2Nba puts the first two NBA games in play (state, clock, period, scores, a start in the past) and leaves a third game, an id that is not an ESPN one, and the input alone', () => {
      const g = (id) => ({ id, state: 'pre', clock: '0:00', periodNum: 0, periodLabel: '', start: '2026-12-09T00:00:00Z', home: { name: 'H' + id, score: 0 }, away: { name: 'A' + id, score: 0 }, sport: 'nba' })
      const ans = { games: [g('espn:1'), g('nope'), g('espn:2'), g('espn:3')] }
      const keep = JSON.stringify(ans)
      const { body, live } = liveV2Nba(ans, Date.parse('2026-12-09T01:00:00Z'))
      const [a, odd, b, c] = body.games
      return JSON.stringify(live.map((l) => [l.eid, l.period])) === JSON.stringify([['1', 2], ['2', 4]]) && a.state === 'live' && a.clock === '5:30' && a.periodNum === 2 && a.home.score === 52 && a.away.score === 47 && a.start === '2026-12-09T00:00:00.000Z'
        && b.periodNum === 4 && b.home.score === 101 && odd.state === 'pre' && c.state === 'pre' && c.home.score === 0 && JSON.stringify(ans) === keep && liveV2Nba({ games: [] }, 0).live.length === 0 && liveV2Nba(null, 0).live.length === 0 }],
    ['P11', 'tamperedRead raises every numeric PTS by one in a copy and leaves the original alone', () => { const pts = (d, t, n) => readOf(d).teams[t].rows.find((r) => r.name === n).pts; const t = tamperedRead(S1); return pts(S1, 'BOS', 'Jayson Tatum') === 20 && pts(t, 'BOS', 'Jayson Tatum') === 21 && pts(t, 'ATL', 'Jalen Johnson') === 26 }],
    ['P12', 'a block runs from its header to the next header, past an unindented line, and one game\'s lines are not the next game\'s', () => {
      const b = gameBlocks('- A @ B\n  [LEAGUE: NBA]\n[LEADERS] x\n  [OFFICIALS] y\n\n- C @ D\n  [LEAGUE: NBA]\n  [FOUL TROUBLE] z')
      return b.length === 2 && b[0].leaders.length === 1 && b[0].officials.length === 1 && b[0].foul.length === 0 && b[1].foul.length === 1 && b[1].leaders.length === 0 }],
    ['P13', 'a block ends where the slate ends: a line of the section after it is not the block\'s', () => {
      const b = gameBlocks('- A @ B\n  [LEAGUE: NBA]\n  x\n\nSOCCER FIXTURES (write a 40-60 word match brief for each):\n[LEADERS] stray')
      return b.length === 1 && b[0].leaders.length === 0 }],
    ['P14', 'leagueCounts counts the game blocks of a prompt by league tag, and a header with no league line under it is not a block', () => {
      const c = leagueCounts('Tonight\'s slate\n- A @ B\n  [LEAGUE: NBA]\n  x\n\n- C @ D\n  [LEAGUE: NHL]\n\n- E @ F\n  [LEAGUE: NBA]\n- G @ H\n  Start: tonight')
      return c.games === 3 && JSON.stringify(c.leagues) === JSON.stringify({ NBA: 2, NHL: 1 }) && leagueCounts('nothing here').games === 0 && JSON.stringify(leagueCounts('').leagues) === '{}' }],
    ['P15', 'resetStorage empties both stores of the window it is given; a store whose clear() throws, and a window whose store cannot be read, do not stop the other store being emptied', () => {
      const store = (boom) => { const s = { cleared: 0, clear() { s.cleared++; if (boom) throw new Error('blocked') } }; return s }
      const win = (l, se) => ({ get localStorage() { if (l === 'unreadable') throw new Error('SecurityError'); return l }, get sessionStorage() { if (se === 'unreadable') throw new Error('SecurityError'); return se } })
      const a = store(false), b = store(false); resetStorage(win(a, b))
      const c = store(true), d = store(false); resetStorage(win(c, d))
      const e = store(false), f = store(true); resetStorage(win(e, f))
      const g = store(false); resetStorage(win('unreadable', g))
      const h = store(false); resetStorage(win(h, 'unreadable'))
      return [a, b, c, d, e, f, g, h].every((s) => s.cleared === 1) }],
  ]
  for (const [id, what, f] of pz) { let ok = false; try { ok = f() === true } catch (_) { ok = false } if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${id} ${what}`) }
  const total = CASES.length + pz.length
  console.log(`self-test: ${total - bad}/${total}`)
  process.exit(bad ? 1 : 0)
}

// ── the driver ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
if (isMain(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest()
  const wi = process.argv.indexOf('--window')
  const WINDOW = wi >= 0 ? parseInt(process.argv[wi + 1], 10) : 420
  if (!Number.isInteger(WINDOW) || WINDOW < 30 || WINDOW > 1500) { console.error('ABORT: --window must be an integer from 30 to 1500 seconds'); process.exit(2) }
  // One page load builds at most one compound prompt (measured 2026-12-08, run 48166392877: 1 in 100 s). A reload in the SAME browser context builds none: measured 2026-12-09 (runs 48197453139 and 48203926137, 10 loads
  // in the second, one compound prompt), so a long window judges only the moment of its first load unless --clear-storage starts every load with empty storage (resetStorage, above).
  const ri = process.argv.indexOf('--reload-every')
  const RELOAD = ri >= 0 ? parseInt(process.argv[ri + 1], 10) : 0
  if (!Number.isInteger(RELOAD) || (RELOAD !== 0 && (RELOAD < 30 || RELOAD > 1500))) { console.error('ABORT: --reload-every must be 0 (never) or an integer from 30 to 1500 seconds'); process.exit(2) }
  const CLEAR = process.argv.includes('--clear-storage')
  if (CLEAR && !RELOAD) { console.error('ABORT: --clear-storage belongs to --reload-every (a run that never reloads has nothing to clear the storage for)'); process.exit(2) }
  const REHEARSE = process.argv.includes('--rehearse')
  const TAMPER = process.argv.includes('--tamper')
  if (TAMPER && !REHEARSE) { console.error('ABORT: --tamper belongs to --rehearse'); process.exit(2) }
  let FIXTURE = null
  let FIXTURE_SHA = null
  if (REHEARSE) {
    const fi = process.argv.indexOf('--fixture')
    if (fi < 0 || !process.argv[fi + 1]) { console.error('ABORT: --rehearse needs --fixture <path to an ESPN NBA summary>'); process.exit(2) }
    try { const raw = fs.readFileSync(process.argv[fi + 1]); FIXTURE = JSON.parse(raw.toString('utf8')); FIXTURE_SHA = crypto.createHash('sha256').update(raw).digest('hex') } catch (e) { console.error('ABORT: the fixture is not readable JSON: ' + e.message); process.exit(2) }
    if (!readOf(FIXTURE) || !readOf(inPlaySummary(FIXTURE, REHEARSAL_SPECS[0]))) { console.error('ABORT: the fixture is not a box score the judge can read'); process.exit(2) }
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  // runs before any page script of every document this context loads, so the page's budget and back-off (kept in its storage) are never there to be read; see resetStorage
  if (CLEAR) await context.addInitScript(`(${resetStorage.toString()})(window)`)
  const page = await context.newPage()
  const events = []
  const errors = []
  let seq = 0
  const t0 = Date.now()
  const boardNow = () => page.evaluate(() => Object.entries(window.espnScores || {})
    .filter(([, v]) => v && v._sport === 'nba')
    .map(([k, v]) => ({ key: k, gid: v._gameId || null, state: v.state || null, period: v.period ?? null, clock: v.clock ?? null, home: v.homeScore ?? null, away: v.awayScore ?? null })))
  // a failed resource names its URL in location(), not in the text; the query string is dropped
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    let at = ''
    try { const l = m.location(); if (l && l.url) { const u = new URL(l.url); at = ` @ ${u.origin}${u.pathname}` } } catch (_) { at = '' }
    errors.push(m.text().slice(0, 200) + at)
  })
  await context.route(JOURNALISM_RE, (route) => route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: NO_BRIEF_BODY }))
  await context.route(PROXY_RE, (route) => route.abort('failed'))
  const world = { v2Answers: 0, v2Patched: 0, summaryAnswers: 0 }
  if (REHEARSE) {
    const liveByEid = new Map()
    const JSON_HEADERS = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
    await context.route(/\/v2\/games\?sport=nba(&|$)/, async (route) => {
      try {
        const real = await route.fetch()
        let answer = null
        try { answer = await real.json() } catch (_) { answer = null }
        const { body, live } = liveV2Nba(answer, Date.now())
        world.v2Answers++
        world.v2Patched = Math.max(world.v2Patched, live.length)
        for (const l of live) liveByEid.set(l.eid, l)
        if (live.length) await route.fulfill({ status: real.status(), headers: JSON_HEADERS, body: JSON.stringify(body) })
        else await route.fulfill({ response: real })
      } catch (e) { errors.push('v2-stub: ' + String(e.message || e).slice(0, 120)); await route.abort('failed').catch(() => {}) }
    })
    await context.route(SUMMARY_RE, async (route) => {
      const m = SUMMARY_RE.exec(route.request().url())
      world.summaryAnswers++
      await route.fulfill({ status: 200, headers: JSON_HEADERS, body: JSON.stringify(inPlaySummary(FIXTURE, (m && liveByEid.get(m[1])) || REHEARSAL_SPECS[0])) })
    })
  }
  const pending = []
  page.on('response', (resp) => {
    const m = SUMMARY_RE.exec(resp.url())
    if (!m) return
    const rec = { kind: 'read', seq: ++seq, t: Date.now() - t0, eid: m[1], status: resp.status(), json: null }
    events.push(rec)
    pending.push(resp.json().then((j) => { rec.json = j }).catch((e) => { rec.bodyError = String(e.message || e).slice(0, 120) }))
  })
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !PROXY_RE.test(req.url())) return
    const rec = { kind: 'post', seq: ++seq, t: Date.now() - t0, prompt: '', exposed: null, board: [] }
    events.push(rec)
    let body = null
    try { body = JSON.parse(req.postData() || 'null') } catch (_) { /* recorded as an empty prompt */ }
    rec.prompt = body && body.messages && body.messages[0] && typeof body.messages[0].content === 'string' ? body.messages[0].content : ''
    pending.push(Promise.all([page.evaluate(() => window._lastCompoundPrompt || null), boardNow()]).then(([exp, b]) => { rec.exposed = exp === null ? null : exp === rec.prompt; rec.board = b }).catch((e) => { errors.push('post-state: ' + String(e.message || e).slice(0, 120)) }))
  })
  events.push({ kind: 'load', seq: ++seq, t: 0 })
  let lastLoad = Date.now()
  await page.goto(FIELD_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
  while (Date.now() - t0 < WINDOW * 1000) {
    await page.waitForTimeout(5000)
    try { events.push({ kind: 'board', seq: ++seq, t: Date.now() - t0, nba: await boardNow() }) } catch (e) { errors.push('board: ' + String(e.message || e).slice(0, 120)) }
    // not within 25 s of the end: a prompt built after the window closes would be cut off
    if (RELOAD && Date.now() - lastLoad >= RELOAD * 1000 && Date.now() - t0 + 25000 < WINDOW * 1000) {
      try { events.push({ kind: 'load', seq: ++seq, t: Date.now() - t0 }); await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }) } catch (e) { errors.push('reload: ' + String(e.message || e).slice(0, 120)) }
      lastLoad = Date.now()
    }
  }
  const sw = await page.evaluate(() => window.SW_VERSION || null).catch(() => null)
  await Promise.allSettled(pending)
  await browser.close()
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const expect = REHEARSE ? (TAMPER ? 'FAIL' : 'PASS') : null
  // the tampered rehearsal: the judge is given a copy of each read with every PTS raised by one, the page keeps what it was served
  const judgeInput = TAMPER ? events.map((e) => (e.kind === 'read' && e.json ? { ...e, json: tamperedRead(e.json) } : e)) : events
  const res = judgeRun(judgeInput, { windowSec: WINDOW, rehearse: REHEARSE, tamper: TAMPER, clearStorage: CLEAR })
  const log = renderLog(res, { stamp, sw, rehearse: REHEARSE, expect })
  const NAME = REHEARSE ? `nba-client-path-rehearsal-${TAMPER ? 'tampered' : 'clean'}-${stamp}` : `nba-client-path-${stamp}`
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(`${OUT}/${NAME}.txt`, log)
  const slim = events.map((e) => e.kind === 'read' ? { kind: e.kind, seq: e.seq, t: e.t, eid: e.eid, status: e.status, bodyError: e.bodyError || null, read: e.json ? readOf(e.json) : null }
    : e.kind === 'post' ? { kind: e.kind, seq: e.seq, t: e.t, exposed: e.exposed, promptChars: e.prompt.length, compound: /\[LEAGUE: /.test(e.prompt), ...leagueCounts(e.prompt), nbaBlocks: gameBlocks(e.prompt).filter((b) => b.league === 'NBA').map((b) => ({ header: b.header.trim(), leaders: b.leaders, foul: b.foul, officials: b.officials, oncourt: b.oncourt, body: b.body.slice(0, 16) })), board: e.board } : e)
  fs.writeFileSync(`${OUT}/${NAME}.json`, JSON.stringify({ stamp, url: FIELD_URL, sw, windowSec: WINDOW, reloadEverySec: RELOAD, clearStorage: CLEAR, rehearse: REHEARSE, tamper: TAMPER, expect, fixtureSha256: FIXTURE_SHA, world: REHEARSE ? world : null, verdict: res.verdict, reason: res.reason, counts: res.counts, coverage: res.coverage, judged: res.judged.map((r) => ({ ...r, read: undefined })), console_errors: errors.slice(0, 20), console_errors_total: errors.length, events: slim }, null, 2))
  process.stdout.write(log)
  // a rehearsal is a control: it passes only when its expectation is met (a clean run PASS; a tampered run FAIL on the printed leaders' points and nothing else, see rehearsalMet); a live run exits 1 only on FAIL
  process.exit(REHEARSE ? (rehearsalMet(res, expect).met ? 0 : 1) : (res.verdict === 'FAIL' ? 1 : 0))
}
