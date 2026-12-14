#!/usr/bin/env node
// PROOF for the owner's choice (a) of 2026-12-14 ("A, please"): field-relay-nba docs/CC-CMD-2026-10-24-v2-final-word.md, "Done condition", item 2 ("mapV2ToESPN run on each
// adapter's real final returns 'post', with a check that goes red when the misreading is restored") and the page-level artifact its 2026-12-14 addendum added (a College Football
// final, in the word the relay really serves, through the real page: espnScores 'post' and a Night Owl POST). outbox/cfb-final-word-page-test-2026-12-14.txt is the run of the
// misreading; this is the run after the fix, on bytes the relay itself served.
//
// THREE LAYERS, ONE RUN, on answer bodies the workflow fetched from the live relay with curl (so nothing is typed in):
//   R  the relay's word: every finished game on a board says state "final", and says periodLabel "F" on every board but nhl (P7)
//   P  the page: the real client, bundled from jubilant-bassoon, is served those bodies and holds every finished game of the sports it polls as "post" in espnScores
//   O  the Night Owl chain: with only the College Football board served, the page makes a night_owl POST for a College Football game
// then the same three layers on a COPY of the same bytes with every "final" put back to "post" (the word the relay said until 2026-12-14). The copy must FAIL in every layer
// and on every board: a check that has only ever passed has proven nothing (Rule 90).
//
// PREMISES (Rule 100), each with the one reading that refutes it:
//   P1  a past date on /v2/games returns that day's real finals through the same adapter as a live day   refuted by: a board with no finished game (NOT JUDGED, named in the coverage line)
//   P2  a game is finished when its start is 8 hours past, a side has scored and a period was played: a rule that does not read the word under test, so a relay that served "live"
//       or "pre" for a finished game fails as well as one that served "post"          refuted by: a board where the rule and the relay disagree, which the log names game by game
//   P3  an answer fetched after the deploy is not a cached answer from before it   refuted by: a body whose own ts is before --after (NOT JUDGED); the log prints every ts
//   P4  the page polls nba, nhl, mlb, wnba, afl, nfl and cfb through V2 and does not poll cbb   refuted by: a V2 request for cbb in the page run (the page row for it would exist)
//   P5  the page reads a relay "final" as "post" and a relay "post" with a score and a period as "in"   refuted by: the clean page run not reading "post", or the tampered run not FAILING
//   P6  Night Owl ranks every final the page holds and archives ONE game, so the O run serves College Football alone   refuted by: no College Football night_owl POST in the clean O run
//   P7  a finished game is labelled "F" on every board this change touched (the five adapters, and nba through the basketball adapter); nhl is judged on the word alone, because adaptNhle labels a
//       regulation final "", an overtime final "F/OT" and a shootout final "F/SO" and was not changed   refuted by: a moved board whose finals carry another label (FAIL, the label named) and, on
//       2026-12-14, by the first dispatch (run 49354162289), which judged nhl against "F" and read label "" on 4 of 4 finals (outbox/v2-final-word-20261214T180247Z.txt)
// What a PASS does not say (Rule 91, printed again in the coverage line): the MLB statsapi and WNBA KV secondaries have no live route (field-relay-nba scripts/check-v2-games-final-word.mjs
// covers them on synthetic fixtures); cbb is not a page sport; every board is a past date, so no game in play is judged; the page is the bundle of the checked-out client, not the deployed bytes; nhl is judged on the word and not on the label (P7).
//
//   node scripts/v2-final-word-probe.mjs --self-test                          no browser, no network: the judges on designed bodies
//   node scripts/v2-final-word-probe.mjs --list-targets                       the boards to fetch, one "sport date" per line (the workflow's curl loop reads it)
//   node scripts/v2-final-word-probe.mjs --bodies <dir> --client <dir> [--after <ISO>] [--window 45]     needs Chromium: run it on a runner (OUT_DIR, default outbox)
//        <dir>/<sport>-<date>.json for every target; --client is the built client directory (index.html with the bundle injected)
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import crypto from 'node:crypto'
import { isMain } from './checks.mjs'

const OUT = process.env.OUT_DIR || 'outbox'
export const WORD = 'final'
export const OLD_WORD = 'post'
export const LABEL = 'F'
export const PAGE_WORD = 'post'
export const OWL_SPORT = 'College Football'
export const FINISHED_AFTER_MS = 8 * 3600 * 1000
export const PAGE_SPORTS = ['nba', 'nhl', 'mlb', 'wnba', 'afl', 'nfl', 'cfb']
// role 'moved': the board's adapter said "post" until 2026-12-14; role 'control': it already said "final". Every date is past, so its games are finished and stay so.
// label: "F" where this change produces the label (the five adapters, and nba through the basketball adapter, whose `sportKey === 'nba'` case the change removed); null for nhl, whose adapter
// (adaptNhle) was not changed and labels a finished game "", "F/OT" or "F/SO": that board is judged on the word alone (P7).
export const TARGETS = [
  { sport: 'nfl', date: '2026-12-13', role: 'moved', label: LABEL },
  { sport: 'cfb', date: '2026-12-12', role: 'moved', label: LABEL },
  { sport: 'cbb', date: '2026-12-13', role: 'moved', label: LABEL },
  { sport: 'wnba', date: '2026-09-20', role: 'moved', label: LABEL },
  { sport: 'afl', date: '2026-09-26', role: 'moved', label: LABEL },
  { sport: 'mlb', date: '2026-10-23', role: 'moved', label: LABEL },
  { sport: 'nba', date: '2026-12-13', role: 'control', label: LABEL },
  { sport: 'nhl', date: '2026-12-13', role: 'control', label: null },
]

// ── the pure judges ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)
const games = (body) => (body && Array.isArray(body.games) ? body.games : [])
export const pairKey = (g) => `${g.home.name}|${g.away.name}`

export function isFinished(g, nowMs) {
  if (!g || typeof g !== 'object') return false
  const t = Date.parse(g.start)
  return Number.isFinite(t) && nowMs - t >= FINISHED_AFTER_MS && num(g.home && g.home.score) + num(g.away && g.away.score) > 0 && Number.isInteger(g.periodNum) && g.periodNum >= 1
}

export const finishedOf = (body, nowMs) => games(body).filter((g) => isFinished(g, nowMs) && g.home && g.away && g.home.name && g.away.name)

const tally = (rows) => {
  const t = {}
  for (const r of rows) t[r.state] = (t[r.state] || 0) + 1
  return Object.keys(t).sort().map((k) => `${k}x${t[k]}`).join(' ')
}

// Layer R. notBeforeMs: the answer's own ts must not be earlier (a cached answer from before the deploy is not an answer after it).
export function judgeBoard(target, body, nowMs, notBeforeMs = null) {
  const head = { sport: target.sport, date: target.date, role: target.role, label: target.label === undefined ? null : target.label }
  const ts = body && Number.isFinite(body.ts) ? body.ts : null
  const none = (reason, n = 0) => ({ ...head, verdict: 'NOT JUDGED', reason, games: n, finished: 0, rows: [], ts })
  if (target.label !== null && typeof target.label !== 'string') return none('the target declares no label rule (label "F", or null for a board judged on the word alone)')
  if (!body || typeof body !== 'object' || !Array.isArray(body.games)) return none('the answer has no games array')
  if (body.sport !== target.sport || body.date !== target.date) return none(`the answer is for ${body.sport} ${body.date}, not ${target.sport} ${target.date}`, body.games.length)
  if (notBeforeMs != null && !(ts != null && ts >= notBeforeMs)) return none(`the answer's ts ${ts == null ? 'is missing' : new Date(ts).toISOString()} is before the floor ${new Date(notBeforeMs).toISOString()}`, body.games.length)
  const fin = finishedOf(body, nowMs)
  if (!fin.length) return none(`none of the ${body.games.length} game(s) on the board is finished by its start, score and period`, body.games.length)
  const rows = fin.map((g) => ({ id: g.id, state: g.state, label: g.periodLabel, ok: g.state === WORD && (target.label === null || g.periodLabel === target.label) }))
  const bad = rows.filter((r) => !r.ok)
  const verdict = bad.length ? 'FAIL' : 'PASS'
  const rule = target.label === null ? `state "${WORD}" (its label is not judged)` : `state "${WORD}" with label "${target.label}"`
  const wrong = (r) => ({ state: r.state === WORD ? `${WORD} labelled ${JSON.stringify(r.label)}` : r.state })
  const reason = bad.length ? `${bad.length} of ${fin.length} finished game(s) are not ${rule}: ${tally(bad.map(wrong))}` : `${fin.length} finished game(s), all ${rule}`
  return { ...head, verdict, reason, games: body.games.length, finished: fin.length, rows, ts }
}

// the word the relay said until 2026-12-14, put back on a copy
export function tamper(body) {
  const b = JSON.parse(JSON.stringify(body))
  for (const g of games(b)) if (g && g.state === WORD) g.state = OLD_WORD
  return b
}

// the page drops a final whose start date is not today's (its own stale-final guard), so every start becomes the instant of the answer; nothing else is touched
export function shiftStarts(body, iso) {
  const b = JSON.parse(JSON.stringify(body))
  for (const g of games(b)) if (g && typeof g === 'object') g.start = iso
  return b
}

// Layer P. obs: what the page held after the window; expected: the finished games that were served to it.
export function judgePage(obs, expected) {
  const none = (reason) => ({ verdict: 'NOT JUDGED', reason, rows: [] })
  if (!obs || !(obs.v2Answered > 0)) return none('the page asked the relay for no board')
  if (!expected.length) return none('no finished game was served to the page')
  const by = new Map((obs.entries || []).map((e) => [e.key, e.state]))
  const rows = expected.map((x) => ({ sport: x.sport, key: x.key, state: by.has(x.key) ? by.get(x.key) : null, ok: by.get(x.key) === PAGE_WORD }))
  const bad = rows.filter((r) => !r.ok)
  const reason = bad.length ? `${bad.length} of ${rows.length} finished game(s) are not held as "${PAGE_WORD}": ${tally(bad.map((r) => ({ state: r.state == null ? 'absent' : r.state })))}` : `${rows.length} finished game(s) of ${[...new Set(rows.map((r) => r.sport))].length} sport(s), all held as "${PAGE_WORD}"`
  return { verdict: bad.length ? 'FAIL' : 'PASS', reason, rows }
}

// Layer O
export function judgeOwl(obs) {
  if (!obs || !(obs.v2Answered > 0)) return { verdict: 'NOT JUDGED', reason: 'the page asked the relay for no board', owlPosts: 0, ids: [] }
  const owl = (obs.posts || []).filter((p) => p && p.brief_type === 'night_owl' && p.sport === OWL_SPORT)
  return { verdict: owl.length >= 1 ? 'PASS' : 'FAIL', reason: owl.length ? `${owl.length} night_owl POST(s) for ${OWL_SPORT}` : `no night_owl POST for ${OWL_SPORT} (${(obs.posts || []).length} POST(s) to /archive/brief in all)`, owlPosts: owl.length, ids: owl.map((p) => p.id) }
}

const worst = (vs) => (vs.some((v) => v === 'NOT JUDGED') ? 'NOT JUDGED' : vs.some((v) => v === 'FAIL') ? 'FAIL' : vs.length ? 'PASS' : 'NOT JUDGED')
export const layersOf = (run) => ({ R: worst(run.R.map((b) => b.verdict)), P: run.P.verdict, O: run.O.verdict })

// The run: the clean copy must PASS in every layer, and the tampered copy must FAIL in every layer and on every board.
export function judgeRun(clean, tampered) {
  const c = layersOf(clean)
  const t = layersOf(tampered)
  const named = (l) => Object.keys(l).map((k) => `${k} ${l[k]}`).join(', ')
  if (Object.values(c).includes('NOT JUDGED')) return { verdict: 'NOT JUDGED', reason: `the clean run did not judge every layer (${named(c)})`, clean: c, tampered: t }
  if (Object.values(c).includes('FAIL')) return { verdict: 'FAIL', reason: `the clean run did not pass every layer (${named(c)})`, clean: c, tampered: t }
  const tamperedBoardsFail = tampered.R.length > 0 && tampered.R.every((b) => b.verdict === 'FAIL')
  if (!(tamperedBoardsFail && t.P === 'FAIL' && t.O === 'FAIL')) return { verdict: 'FAIL', reason: `the clean run passed, but the copy with "${OLD_WORD}" put back did not fail everywhere (${named(t)}; boards failing ${tampered.R.filter((b) => b.verdict === 'FAIL').length} of ${tampered.R.length}): the probe cannot tell the two words apart`, clean: c, tampered: t }
  return { verdict: 'PASS', reason: `the clean run passed in every layer and the copy with "${OLD_WORD}" put back failed in every layer and on every board`, clean: c, tampered: t }
}

// the counts the coverage line prints, taken from the two runs (a function of its own so the self-test reads them)
export const metaOf = (cleanRun, tamperedRun) => ({
  clean: { R: cleanRun.R, Prows: cleanRun.Prows.length, Ppost: cleanRun.P.rows.filter((r) => r.ok).length, owlPosts: cleanRun.O.owlPosts },
  tampered: { boardsFail: tamperedRun.R.filter((b) => b.verdict === 'FAIL').length, boards: tamperedRun.R.length, Pbad: tamperedRun.P.rows.filter((r) => !r.ok).length, Prows: tamperedRun.P.rows.length, owlPosts: tamperedRun.O.owlPosts },
})

// ── the log ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function coverageLine(m) {
  const boards = m.clean.R
  const judged = boards.filter((b) => b.verdict !== 'NOT JUDGED')
  const fin = judged.reduce((a, b) => a + b.finished, 0)
  const isFinal = judged.reduce((a, b) => a + b.rows.filter((r) => r.state === WORD).length, 0)
  const labelled = judged.filter((b) => b.label != null).length
  const wordOnly = judged.filter((b) => b.label == null).map((b) => b.sport).join(', ') || 'none'
  const pageRows = m.clean.Prows
  return `coverage: relay words, ${judged.length} of ${boards.length} boards judged (${judged.map((b) => `${b.sport} ${b.date}`).join(', ') || 'none'}), ${fin} finished game(s) read, ${isFinal} say "${WORD}", label "${LABEL}" judged on ${labelled} of ${judged.length} boards (the word alone: ${wordOnly}); `
    + `page, ${pageRows} finished game(s) of ${m.pageSports.length} polled sport(s) served (${m.pageSports.join(', ')}), ${m.clean.Ppost} held as "${PAGE_WORD}"; night owl, ${m.clean.owlPosts} POST(s) for ${OWL_SPORT} with that board alone; `
    + `the same bodies with "${OLD_WORD}" put back, ${m.tampered.boardsFail} of ${m.tampered.boards} boards, ${m.tampered.Pbad} of ${m.tampered.Prows} page games and ${m.tampered.owlPosts} night owl POST(s); `
    + `NOT reached: cbb is not a page sport (relay words only), the MLB statsapi and WNBA KV secondaries have no live route (field-relay-nba scripts/check-v2-games-final-word.mjs holds them on synthetic fixtures), `
    + `every board is a past date so no game in play was judged, the page is the bundle of the checked-out client (${m.client}) and not the deployed bytes, ${m.floor ? `answers earlier than ${m.floor} were refused` : 'no freshness floor was given (--after)'}`
}

export function renderLog(res, m) {
  const L = []
  L.push(`V2 final word: the relay's word for a finished game and the page's reading of it, ${m.stamp}`)
  L.push('='.repeat(100))
  L.push(`relay: ${m.relay}   client: ${m.client}   window: ${m.windowSec}s per page run   the bodies are the answers /v2/games gave this run, kept as bytes (sha256 below)`)
  L.push('')
  L.push('Layer R, the relay\'s word (finished = start 8 h past, a side has scored, a period played; the word under test is not part of that rule)')
  for (const b of res.cleanRun.R) {
    const f = m.files[`${b.sport}-${b.date}`] || {}
    L.push(`  ${b.verdict.padEnd(10)} ${b.sport.padEnd(5)} ${b.date} ${b.role.padEnd(8)} games ${String(b.games).padStart(3)} finished ${String(b.finished).padStart(3)}  ${b.reason}`)
    L.push(`             ts ${b.ts ? new Date(b.ts).toISOString() : 'none'}  ${f.bytes == null ? '' : `${f.bytes} bytes sha256 ${f.sha256}`}`)
    if (b.rows.length) L.push(`             ids ${b.rows.map((r) => r.id).join(' ')}`)
    for (const r of b.rows.filter((x) => !x.ok)) L.push(`             NOT OK ${r.id} state ${JSON.stringify(r.state)} label ${JSON.stringify(r.label)}`)
  }
  L.push('')
  L.push(`Layer P, the page (every sport the page polls, served at once; ${res.cleanRun.Prows.length} finished game(s))`)
  L.push(`  ${res.cleanRun.P.verdict.padEnd(10)} ${res.cleanRun.P.reason}`)
  L.push(`             boards with games served to the page: ${res.cleanRun.obsP.served.join(' ') || 'none'}   the page asked /v2/games for: ${res.cleanRun.obsP.v2Sports.join(' ') || 'none'}`)
  for (const s of m.pageSports) {
    const rs = res.cleanRun.P.rows.filter((r) => r.sport === s)
    L.push(`             ${s.padEnd(5)} ${rs.length} game(s): ${rs.length ? tally(rs.map((r) => ({ state: r.state == null ? 'absent' : r.state }))) : 'none served'}`)
  }
  L.push('')
  L.push(`Layer O, the Night Owl chain (the ${OWL_SPORT} board served alone)`)
  L.push(`  ${res.cleanRun.O.verdict.padEnd(10)} ${res.cleanRun.O.reason}${res.cleanRun.O.ids.length ? `  ids ${res.cleanRun.O.ids.join(' ')}` : ''}`)
  L.push(`             boards with games served to the page: ${res.cleanRun.obsO.served.join(' ') || 'none'}   the page asked /v2/games for: ${res.cleanRun.obsO.v2Sports.join(' ') || 'none'}`)
  L.push('')
  L.push(`The same bodies with "${WORD}" put back to "${OLD_WORD}" (the word until 2026-12-14): every layer and every board must FAIL`)
  for (const b of res.tamperedRun.R) L.push(`  ${b.verdict.padEnd(10)} ${b.sport.padEnd(5)} ${b.date}  ${b.reason}`)
  L.push(`  ${res.tamperedRun.P.verdict.padEnd(10)} page  ${res.tamperedRun.P.reason}`)
  L.push(`  ${res.tamperedRun.O.verdict.padEnd(10)} owl   ${res.tamperedRun.O.reason}`)
  L.push('')
  L.push(`verdict: ${res.verdict.verdict} — ${res.verdict.reason}`)
  L.push(coverageLine(m))
  return L.join('\n') + '\n'
}

// ── the page driver (needs Chromium; the self-test never reaches it) ─────────────────────────────────────────────────────────
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const J = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
const STUB_TEXT = 'Probe stub text: a short recap long enough to pass the length gate, produced by the probe and not by any model.'
const RELAY_HOST = 'field-relay-nba.jeffunglesbee.workers.dev'

// One page load. served: { sport: body } for the boards that carry games; every other V2 sport answers an empty board. No request leaves the runner but the local static server's.
export async function runPage(client, served, windowSec) {
  const { chromium } = await import('playwright')
  const root = path.resolve(client)
  const miss = []
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0])
    const f = path.join(root, u === '/' ? 'index.html' : u)
    if (!f.startsWith(root)) { res.writeHead(403); res.end(); return }
    fs.readFile(f, (err, buf) => {
      if (err) { miss.push(u); res.writeHead(404); res.end('nf'); return }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(buf)
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = `http://127.0.0.1:${server.address().port}`
  // the session's own Chromium where there is one (the lab's other browser scripts do the same); a runner has none and uses the one `npx playwright install chromium` put there
  const sessionChromium = '/opt/pw-browsers/chromium'
  const browser = await chromium.launch(fs.existsSync(sessionChromium) ? { executablePath: sessionChromium } : {})
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
    const page = await context.newPage()
    const out = { v2Answered: 0, v2Sports: [], served: Object.keys(served), posts: [], gens: 0, errors: [], entries: [], local404: [] }
    page.on('console', (m) => { if (m.type() === 'error') out.errors.push(m.text().slice(0, 160)) })
    page.on('pageerror', (e) => out.errors.push(`pageerror: ${String(e.message || e).slice(0, 160)}`))
    // a route does not see a WebSocket (measured 2026-12-14: the page opened wss://field-relay-nba.../ws/game/... through the session proxy), so every socket is answered here and none is connected to a server
    await context.routeWebSocket(/.*/, () => {})
    await context.route('**/*', async (route) => {
      const req = route.request()
      let u
      try { u = new URL(req.url()) } catch (_) { return route.abort('failed') }
      if (req.url().startsWith(origin)) return route.continue()
      if (u.host === RELAY_HOST) {
        if (u.pathname === '/v2/games') {
          const sp = u.searchParams.get('sport')
          out.v2Answered++
          if (!out.v2Sports.includes(sp)) out.v2Sports.push(sp)
          const body = served[sp] ? shiftStarts(served[sp], new Date().toISOString()) : { games: [] }
          return route.fulfill({ status: 200, headers: J, body: JSON.stringify(body) })
        }
        if (u.pathname === '/archive/brief' && req.method() === 'POST') {
          let b = null
          try { b = JSON.parse(req.postData() || 'null') } catch (_) { b = null }
          out.posts.push({ id: b && b.id, brief_type: b && b.brief_type, sport: b && b.sport, game_id: b && b.game_id })
          return route.fulfill({ status: 200, headers: J, body: '{"ok":true}' })
        }
        if (u.pathname === '/journalism/generate' && req.method() === 'POST') {
          out.gens++
          return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ text: STUB_TEXT, score: 250, retries: 0, layers_fired: [], ms: 1 }) })
        }
        return route.fulfill({ status: 200, headers: J, body: '{}' })
      }
      if (/espn\.com$|espncdn\.com$/.test(u.host)) return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ events: [], leagues: [] }) })
      return route.abort('failed')
    })
    await page.goto(`${origin}/?wpt`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    const t0 = Date.now()
    while (Date.now() - t0 < windowSec * 1000) await page.waitForTimeout(1000)
    out.entries = await page.evaluate(() => Object.entries(window.espnScores || {}).map(([k, v]) => ({ key: k, state: v && v.state, sport: v && v._sport })))
    out.local404 = [...new Set(miss)].slice(0, 6)
    return out
  } finally {
    await browser.close()
    server.close()
  }
}

// ── the self-test: the judges on designed bodies ─────────────────────────────────────────────────────────────────────────────
const NOW = Date.parse('2026-12-14T18:00:00Z')
const game = (id, home, away, o = {}) => ({ id: `espn:${id}`, sport: 'nfl', state: 'final', start: '2026-12-13T18:00Z', home: { name: home, score: 24 }, away: { name: away, score: 17 }, periodNum: 4, periodLabel: 'F', clock: '0:00', ...o })
const board = (sport, date, gs, o = {}) => ({ sport, date, games: gs, count: gs.length, source: 'espn-wc', ts: NOW - 60000, ...o })
const T_NFL = { sport: 'nfl', date: '2026-12-13', role: 'moved', label: 'F' }
const T_NHL = { sport: 'nhl', date: '2026-12-13', role: 'control', label: null }
const nhlGames = () => [game(1, 'Alpha', 'Beta', { sport: 'nhl', periodNum: 3, periodLabel: '' }), game(2, 'Gamma', 'Delta', { sport: 'nhl', periodNum: 4, periodLabel: 'F/OT' }), game(3, 'Eps', 'Zeta', { sport: 'nhl', periodNum: 5, periodLabel: 'F/SO' })]
const G3 = () => [game(1, 'Alpha', 'Beta'), game(2, 'Gamma', 'Delta'), game(3, 'Eps', 'Zeta')]
const clean = () => board('nfl', '2026-12-13', G3())
const obsOf = (entries, extra = {}) => ({ v2Answered: 3, entries, posts: [], ...extra })
const EXP = [{ sport: 'nfl', key: 'Alpha|Beta' }, { sport: 'nfl', key: 'Gamma|Delta' }]
const passRun = () => ({ R: [{ ...judgeBoard(T_NFL, clean(), NOW), rows: [] }], P: judgePage(obsOf([{ key: 'Alpha|Beta', state: 'post' }, { key: 'Gamma|Delta', state: 'post' }]), EXP), O: judgeOwl({ v2Answered: 1, posts: [{ brief_type: 'night_owl', sport: OWL_SPORT, id: 'night_owl_x' }] }) })
const failRun = () => ({ R: [judgeBoard(T_NFL, tamper(clean()), NOW)], P: judgePage(obsOf([{ key: 'Alpha|Beta', state: 'in' }, { key: 'Gamma|Delta', state: 'in' }]), EXP), O: judgeOwl({ v2Answered: 1, posts: [] }) })
// designed runs for the log and its counts: every count is a different number, so a count read from the wrong field changes the line
const bRow = (id, state) => ({ id, state, label: 'F', ok: state === 'final' })
const pRow = (sport, key, state) => ({ sport, key, state, ok: state === 'post' })
const bd = (sport, date, role, verdict, reason, games, finished, ts, rows, label = 'F') => ({ sport, date, role, verdict, reason, games, finished, ts, rows, label })
const logFix = () => {
  const P = { verdict: 'FAIL', reason: 'P-reason', rows: [pRow('nfl', 'A|B', 'post'), pRow('nfl', 'C|D', 'post'), pRow('nfl', 'E|F', 'in'), pRow('nfl', 'G|H', 'post'), pRow('cfb', 'I|J', 'post'), pRow('cfb', 'K|L', 'post'), pRow('cfb', 'M|N', null), pRow('nba', 'O|Q', 'post')] }
  const cleanRun = {
    R: [
      bd('nfl', '2026-12-13', 'moved', 'FAIL', 'R-nfl', 7, 4, NOW - 60000, [bRow('espn:1', 'final'), bRow('espn:2', 'final'), bRow('espn:3', 'final'), bRow('espn:4', 'post')]),
      bd('cfb', '2026-12-12', 'moved', 'NOT JUDGED', 'R-cfb', 0, 0, null, []),
      bd('wnba', '2026-09-20', 'moved', 'PASS', 'R-wnba', 3, 2, NOW - 45000, [bRow('espn:21', 'final'), bRow('espn:22', 'final')]),
      bd('nhl', '2026-12-13', 'control', 'PASS', 'R-nhl', 1, 1, NOW - 30000, [bRow('nhl:9', 'final')], null),
    ],
    P, O: { verdict: 'PASS', reason: 'O-reason', owlPosts: 2, ids: ['night_owl_x', 'night_owl_y'] }, Prows: P.rows.map((r) => ({ sport: r.sport, key: r.key })),
    obsP: { v2Sports: PAGE_SPORTS, served: ['nfl', 'cfb', 'nba'] }, obsO: { v2Sports: PAGE_SPORTS, served: ['cfb'] },
  }
  const tamperedRun = {
    R: [bd('nfl', '2026-12-13', 'moved', 'FAIL', 'T-nfl', 7, 4, null, []), bd('cfb', '2026-12-12', 'moved', 'NOT JUDGED', 'T-cfb', 0, 0, null, []), bd('wnba', '2026-09-20', 'moved', 'FAIL', 'T-wnba', 3, 2, null, []), bd('nhl', '2026-12-13', 'control', 'FAIL', 'T-nhl', 1, 1, null, [], null)],
    P: { verdict: 'FAIL', reason: 'TP-reason', rows: P.rows.map((r, i) => ({ ...r, ok: i === 0 })) }, O: { verdict: 'FAIL', reason: 'TO-reason', owlPosts: 0, ids: [] },
  }
  const res = { cleanRun, tamperedRun, verdict: { verdict: 'FAIL', reason: 'V-reason' } }
  const m = { stamp: '20261214T180000Z', relay: 'https://relay.test', client: 'abc1234', windowSec: 45, files: { 'nfl-2026-12-13': { bytes: 1234, sha256: 'ab12cd' } }, pageSports: PAGE_SPORTS, floor: null, ...metaOf(cleanRun, tamperedRun) }
  return { res, m }
}
const COUNTS = 'coverage: relay words, 3 of 4 boards judged (nfl 2026-12-13, wnba 2026-09-20, nhl 2026-12-13), 7 finished game(s) read, 6 say "final", label "F" judged on 2 of 3 boards (the word alone: nhl); page, 8 finished game(s) of 7 polled sport(s) served (nba, nhl, mlb, wnba, afl, nfl, cfb), 6 held as "post"; night owl, 2 POST(s) for College Football with that board alone; the same bodies with "post" put back, 3 of 4 boards, 7 of 8 page games and 0 night owl POST(s); '
const LOG_PARTS = [
  ['title', /V2 final word: the relay's word for a finished game and the page's reading of it, 20261214T180000Z/],
  ['client', /client: abc1234 {3}window: 45s per page run/],
  ['board-line', /FAIL\s+nfl\s+2026-12-13 moved\s+games\s+7 finished\s+4\s+R-nfl/],
  ['ts-and-bytes', /ts 2026-12-14T17:59:00\.000Z\s+1234 bytes sha256 ab12cd/],
  ['ids', /ids espn:1 espn:2 espn:3 espn:4/],
  ['not-ok', /NOT OK espn:4 state "post" label "F"/],
  ['p-header', /Layer P, the page \(every sport the page polls, served at once; 8 finished game\(s\)\)/],
  ['p-served', /boards with games served to the page: nfl cfb nba\s+the page asked \/v2\/games for: nba nhl mlb wnba afl nfl cfb/],
  ['p-sport-nfl', /nfl\s+4 game\(s\): inx1 postx3/],
  ['p-sport-cfb', /cfb\s+3 game\(s\): absentx1 postx2/],
  ['p-sport-none', /nhl\s+0 game\(s\): none served/],
  ['o-line', /PASS\s+O-reason\s+ids night_owl_x night_owl_y/],
  ['o-served', /boards with games served to the page: cfb\s+the page asked/],
  ['t-board', /FAIL\s+nfl\s+2026-12-13\s+T-nfl/],
  ['t-board-nj', /NOT JUDGED\s+cfb\s+2026-12-12\s+T-cfb/],
  ['t-page', /FAIL\s+page\s+TP-reason/],
  ['t-owl', /FAIL\s+owl\s+TO-reason/],
  ['verdict', /^verdict: FAIL — V-reason$/m],
]
const CASES = [
  { id: 'S01', what: 'a board of finished games that all say final with F passes, and names how many it read', run: () => { const r = judgeBoard(T_NFL, clean(), NOW); return r.verdict === 'PASS' && r.finished === 3 && r.games === 3 && /3 finished/.test(r.reason) && r.label === 'F' }, want: true },
  { id: 'S02', what: 'the same board with one game saying post fails and says which word', run: () => { const b = clean(); b.games[1].state = 'post'; const r = judgeBoard(T_NFL, b, NOW); return r.verdict === 'FAIL' && /1 of 3/.test(r.reason) && /postx1/.test(r.reason) && r.rows.filter((x) => !x.ok).length === 1 }, want: true },
  { id: 'S03', what: 'a finished game served live fails as well: the rule that finds it does not read the word under test', run: () => { const b = clean(); b.games[0].state = 'live'; return judgeBoard(T_NFL, b, NOW).verdict === 'FAIL' }, want: true },
  { id: 'S04', what: 'a finished game served pre fails', run: () => { const b = clean(); b.games[0].state = 'pre'; return judgeBoard(T_NFL, b, NOW).verdict === 'FAIL' }, want: true },
  { id: 'S05', what: 'a final whose label is not F fails', run: () => { const b = clean(); b.games[2].periodLabel = 'Q4'; const r = judgeBoard(T_NFL, b, NOW); return r.verdict === 'FAIL' && r.rows[2].ok === false && /final labelled "Q4"x1/.test(r.reason) }, want: true },
  { id: 'S06', what: 'a board with no finished game is NOT JUDGED, never a pass', run: () => judgeBoard(T_NFL, board('nfl', '2026-12-13', [game(1, 'A', 'B', { state: 'pre', home: { name: 'A', score: 0 }, away: { name: 'B', score: 0 }, periodNum: 0 })]), NOW).verdict, want: 'NOT JUDGED' },
  { id: 'S07', what: 'an empty board is NOT JUDGED', run: () => judgeBoard(T_NFL, board('nfl', '2026-12-13', []), NOW).verdict, want: 'NOT JUDGED' },
  { id: 'S08', what: 'a body with no games array, or no body, is NOT JUDGED', run: () => [judgeBoard(T_NFL, { sport: 'nfl', date: '2026-12-13' }, NOW).verdict, judgeBoard(T_NFL, null, NOW).verdict, judgeBoard(T_NFL, 'x', NOW).verdict].join(), want: 'NOT JUDGED,NOT JUDGED,NOT JUDGED' },
  { id: 'S09', what: 'an answer for another sport or another date is NOT JUDGED', run: () => [judgeBoard(T_NFL, board('cfb', '2026-12-13', G3()), NOW).verdict, judgeBoard(T_NFL, board('nfl', '2026-12-12', G3()), NOW).verdict].join(), want: 'NOT JUDGED,NOT JUDGED' },
  { id: 'S10', what: 'a game that started an hour ago is not finished and is not counted', run: () => { const b = clean(); b.games[0].start = new Date(NOW - 3600000).toISOString(); b.games[0].state = 'live'; const r = judgeBoard(T_NFL, b, NOW); return r.verdict === 'PASS' && r.finished === 2 && r.games === 3 }, want: true },
  { id: 'S11', what: 'a game with no score, a null score, or no period played is not finished (a postponed game is not a failure)', run: () => { const b = clean(); b.games[0].home.score = 0; b.games[0].away.score = 0; b.games[1].home.score = null; b.games[1].away.score = null; b.games[2].periodNum = 0; b.games[2].state = 'pre'; return judgeBoard(T_NFL, b, NOW).verdict }, want: 'NOT JUDGED' },
  { id: 'S12', what: 'an answer older than the floor is NOT JUDGED and one at the floor is judged', run: () => [judgeBoard(T_NFL, clean(), NOW, NOW).verdict, judgeBoard(T_NFL, clean(), NOW, NOW - 60000).verdict].join(), want: 'NOT JUDGED,PASS' },
  { id: 'S13', what: 'an answer with no ts is NOT JUDGED when a floor is given and judged when none is', run: () => { const b = clean(); delete b.ts; return [judgeBoard(T_NFL, b, NOW, NOW - 1).verdict, judgeBoard(T_NFL, b, NOW).verdict].join() }, want: 'NOT JUDGED,PASS' },
  { id: 'S14', what: 'tamper puts post back on every final, leaves every other state, and does not edit the input', run: () => { const b = clean(); b.games[1].state = 'live'; const keep = JSON.stringify(b); const t = tamper(b); return JSON.stringify(b) === keep && t.games.map((g) => g.state).join() === 'post,live,post' }, want: true },
  { id: 'S15', what: 'shiftStarts sets every start to the given instant, touches nothing else, and does not edit the input', run: () => { const b = clean(); const keep = JSON.stringify(b); const s = shiftStarts(b, '2026-12-14T18:00:00.000Z'); const back = JSON.parse(JSON.stringify(s)); for (const g of back.games) g.start = '2026-12-13T18:00Z'; return JSON.stringify(b) === keep && s.games.every((g) => g.start === '2026-12-14T18:00:00.000Z') && JSON.stringify(back) === keep }, want: true },
  { id: 'S16', what: 'a tampered board fails on every board it is given', run: () => ['nfl', 'cfb'].map((s) => judgeBoard({ sport: s, date: 'D', role: 'moved', label: 'F' }, tamper(board(s, 'D', G3())), NOW).verdict).join(), want: 'FAIL,FAIL' },
  { id: 'S17', what: 'finishedOf lists the finished games that have both names', run: () => { const b = clean(); b.games[0].home = {}; return finishedOf(b, NOW).map((g) => pairKey(g)).join() }, want: 'Gamma|Delta,Eps|Zeta' },
  { id: 'S18', what: 'the page passes when every served finished game is held as post', run: () => judgePage(obsOf([{ key: 'Alpha|Beta', state: 'post' }, { key: 'Gamma|Delta', state: 'post' }, { key: 'Other|Pair', state: 'in' }]), EXP).verdict, want: 'PASS' },
  { id: 'S19', what: 'the page fails when one is held as in, and when one is absent, and says which', run: () => { const a = judgePage(obsOf([{ key: 'Alpha|Beta', state: 'post' }, { key: 'Gamma|Delta', state: 'in' }]), EXP); const b = judgePage(obsOf([{ key: 'Alpha|Beta', state: 'post' }]), EXP); return a.verdict === 'FAIL' && /inx1/.test(a.reason) && b.verdict === 'FAIL' && /absentx1/.test(b.reason) }, want: true },
  { id: 'S20', what: 'the page is NOT JUDGED when it asked for no board, or when nothing finished was served', run: () => [judgePage({ v2Answered: 0, entries: [] }, EXP).verdict, judgePage(null, EXP).verdict, judgePage(obsOf([]), []).verdict].join(), want: 'NOT JUDGED,NOT JUDGED,NOT JUDGED' },
  { id: 'S21', what: 'the owl passes on a night_owl POST for College Football, and fails on none, on another sport, or on another brief type', run: () => { const p = (o) => judgeOwl({ v2Answered: 2, posts: [o] }).verdict; return [p({ brief_type: 'night_owl', sport: OWL_SPORT }), judgeOwl({ v2Answered: 2, posts: [] }).verdict, p({ brief_type: 'night_owl', sport: 'NFL' }), p({ brief_type: 'slate', sport: OWL_SPORT })].join() }, want: 'PASS,FAIL,FAIL,FAIL' },
  { id: 'S22', what: 'the owl is NOT JUDGED when the page asked for no board', run: () => judgeOwl({ v2Answered: 0, posts: [] }).verdict, want: 'NOT JUDGED' },
  { id: 'S23', what: 'the run passes only when the clean run passes everywhere and the tampered run fails everywhere', run: () => judgeRun(passRun(), failRun()).verdict, want: 'PASS' },
  { id: 'S24', what: 'the run fails when the clean run has a failing layer', run: () => { const c = passRun(); c.P = { ...c.P, verdict: 'FAIL' }; return judgeRun(c, failRun()).verdict }, want: 'FAIL' },
  { id: 'S25', what: 'the run fails when the tampered run passes in any one layer: the probe cannot tell the words apart', run: () => { const out = []; for (const k of ['R', 'P', 'O']) { const t = failRun(); if (k === 'R') t.R = [{ ...t.R[0], verdict: 'PASS' }]; else t[k] = { ...t[k], verdict: 'PASS' }; out.push(judgeRun(passRun(), t).verdict) } return out.join() }, want: 'FAIL,FAIL,FAIL' },
  { id: 'S26', what: 'the run fails when only some tampered boards fail, and when one tampered board was not judged', run: () => { const a = failRun(); a.R = [a.R[0], { ...a.R[0], verdict: 'PASS' }]; const b = failRun(); b.R = [b.R[0], { ...b.R[0], verdict: 'NOT JUDGED' }]; return [judgeRun(passRun(), a).verdict, judgeRun(passRun(), b).verdict].join() }, want: 'FAIL,FAIL' },
  { id: 'S27', what: 'the run is NOT JUDGED when any clean layer was not judged, and a tampered page or owl layer that was not judged is a failure', run: () => { const c = passRun(); c.O = { ...c.O, verdict: 'NOT JUDGED' }; const tp = failRun(); tp.P = { ...tp.P, verdict: 'NOT JUDGED' }; const to = failRun(); to.O = { ...to.O, verdict: 'NOT JUDGED' }; return [judgeRun(c, failRun()).verdict, judgeRun(passRun(), tp).verdict, judgeRun(passRun(), to).verdict].join() }, want: 'NOT JUDGED,FAIL,FAIL' },
  { id: 'S28', what: 'the run is NOT JUDGED when the clean run has no board at all', run: () => { const c = passRun(); c.R = []; return judgeRun(c, failRun()).verdict }, want: 'NOT JUDGED' },
  { id: 'S29', what: 'the log ends with the coverage line, which names what was not reached (cbb, the two secondaries, past dates, the client, the floor)', run: () => {
    const { res, m } = logFix()
    const last = renderLog(res, m).trimEnd().split('\n').pop()
    return last.startsWith('coverage: relay words, ') && /NOT reached: cbb is not a page sport \(relay words only\)/.test(last) && /the MLB statsapi and WNBA KV secondaries have no live route/.test(last) && /every board is a past date so no game in play was judged/.test(last)
      && /the page is the bundle of the checked-out client \(abc1234\) and not the deployed bytes/.test(last) && /no freshness floor was given \(--after\)$/.test(last) }, want: true },
  { id: 'S30', what: 'the coverage line says the floor when one was given', run: () => { const m = { clean: { R: [], Prows: 0, Ppost: 0, owlPosts: 0 }, tampered: { boardsFail: 0, boards: 0, Pbad: 0, Prows: 0, owlPosts: 0 }, pageSports: [], client: 'c', floor: '2026-12-14T18:00:00Z' }; return /answers earlier than 2026-12-14T18:00:00Z were refused/.test(coverageLine(m)) }, want: true },
  { id: 'S31', what: 'the targets are one board per sport, the moved boards are the six the relay changed, and every sport the page polls has a board', run: () => new Set(TARGETS.map((t) => t.sport)).size === TARGETS.length && TARGETS.filter((t) => t.role === 'moved').map((t) => t.sport).sort().join() === 'afl,cbb,cfb,mlb,nfl,wnba' && TARGETS.filter((t) => t.role === 'control').map((t) => t.sport).sort().join() === 'nba,nhl' && PAGE_SPORTS.every((s) => TARGETS.some((t) => t.sport === s)), want: true },
  { id: 'S32', what: 'every target date is a past date, so every game on it is finished', run: () => TARGETS.every((t) => Date.parse(`${t.date}T23:59:59Z`) < NOW), want: true },
  { id: 'S33', what: 'the coverage line counts boards judged, finished games read, games saying final, page games held, owl POSTs and the tampered failures, each from its own field', run: () => { const { m } = logFix(); return coverageLine(m).startsWith(COUNTS) }, want: true },
  { id: 'S34', what: 'the log prints each board line, its ts and bytes, its ids and not-ok games, the page per sport, the owl ids, the boards served and asked, the tampered lines and the verdict', run: () => { const { res, m } = logFix(); const log = renderLog(res, m); return LOG_PARTS.filter(([, re]) => !re.test(log)).map(([n]) => n).join() }, want: '' },
  { id: 'S35', what: 'the run fails when the tampered run has no board at all (every over an empty list is true)', run: () => { const t = failRun(); t.R = []; return judgeRun(passRun(), t).verdict }, want: 'FAIL' },
  { id: 'S36', what: 'a layer is NOT JUDGED if any board in it was not, FAIL if any failed and none was not judged, PASS only when all passed, NOT JUDGED when it has none', run: () => { const L = (vs) => layersOf({ R: vs.map((v) => ({ verdict: v })), P: { verdict: 'PASS' }, O: { verdict: 'PASS' } }).R; return [L(['PASS', 'NOT JUDGED']), L(['PASS', 'FAIL']), L(['FAIL', 'NOT JUDGED']), L(['PASS', 'PASS']), L([])].join() }, want: 'NOT JUDGED,FAIL,NOT JUDGED,PASS,NOT JUDGED' },
  { id: 'S37', what: 'the page polls these seven sports and not cbb', run: () => PAGE_SPORTS.join() === 'nba,nhl,mlb,wnba,afl,nfl,cfb' && !PAGE_SPORTS.includes('cbb'), want: true },
  { id: 'S38', what: 'the owl counts and names only the College Football night_owl POSTs, in the order they were made', run: () => { const r = judgeOwl({ v2Answered: 2, posts: [{ brief_type: 'night_owl', sport: OWL_SPORT, id: 'a' }, { brief_type: 'night_owl', sport: 'NFL', id: 'b' }, { brief_type: 'slate', sport: OWL_SPORT, id: 'c' }, { brief_type: 'night_owl', sport: OWL_SPORT, id: 'd' }] }); return r.owlPosts === 2 && r.ids.join() === 'a,d' }, want: true },
  { id: 'S39', what: 'the nhl board is judged on the word alone: its labels "", "F/OT" and "F/SO" pass, a post fails and is named, and the same board judged against "F" fails by label, which is what the first dispatch did', run: () => {
    const b = board('nhl', '2026-12-13', nhlGames())
    const ok = judgeBoard(T_NHL, b, NOW)
    const p = board('nhl', '2026-12-13', nhlGames()); p.games[1].state = 'post'
    const bad = judgeBoard(T_NHL, p, NOW)
    const asF = judgeBoard({ ...T_NHL, label: 'F' }, b, NOW)
    return ok.verdict === 'PASS' && ok.rows.every((r) => r.ok) && /its label is not judged/.test(ok.reason) && ok.label === null
      && bad.verdict === 'FAIL' && /postx1/.test(bad.reason)
      && asF.verdict === 'FAIL' && asF.rows.filter((r) => !r.ok).length === 3 && /final labelled ""x1/.test(asF.reason) }, want: true },
  { id: 'S40', what: 'a target that declares no label rule is NOT JUDGED, never judged on the word alone by default', run: () => [judgeBoard({ sport: 'nfl', date: '2026-12-13', role: 'moved' }, clean(), NOW).verdict, judgeBoard({ ...T_NFL, label: 7 }, clean(), NOW).verdict].join(), want: 'NOT JUDGED,NOT JUDGED' },
  { id: 'S41', what: 'nhl is the only board judged on the word alone, and the other seven carry the label F', run: () => TARGETS.length === 8 && TARGETS.filter((t) => t.label === null).map((t) => t.sport).join() === 'nhl' && TARGETS.filter((t) => t.label === 'F').length === 7, want: true },
]
function selfTest() {
  let bad = 0
  for (const c of CASES) {
    let got
    try { got = c.run() } catch (e) { got = `threw ${e && e.message}` }
    const ok = got === c.want
    if (!ok) bad++
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${c.id} ${c.what}${ok ? '' : `  (want ${JSON.stringify(c.want)}, got ${JSON.stringify(got)})`}`)
  }
  console.log(`self-test: ${CASES.length - bad}/${CASES.length}`)
  process.exit(bad ? 1 : 0)
}

// ── the driver ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function live() {
  const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined }
  const bodiesDir = arg('--bodies')
  const client = arg('--client')
  const afterIso = arg('--after')
  const windowSec = arg('--window') === undefined ? 45 : parseInt(arg('--window'), 10)
  const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(2) }
  if (!bodiesDir || !client) abort('--bodies <dir> and --client <dir> are both required')
  if (!Number.isInteger(windowSec) || windowSec < 10 || windowSec > 300) abort('--window must be an integer from 10 to 300 seconds')
  const floor = afterIso ? Date.parse(afterIso) : null
  if (afterIso && !Number.isFinite(floor)) abort('--after must be an ISO time')
  if (!fs.existsSync(path.join(client, 'index.html'))) abort(`no index.html in ${client}`)
  const nowMs = Date.now()
  const files = {}
  const bodies = {}
  for (const t of TARGETS) {
    const f = path.join(bodiesDir, `${t.sport}-${t.date}.json`)
    if (!fs.existsSync(f)) { bodies[t.sport] = null; continue }
    const raw = fs.readFileSync(f)
    files[`${t.sport}-${t.date}`] = { bytes: raw.length, sha256: crypto.createHash('sha256').update(raw).digest('hex') }
    try { bodies[t.sport] = JSON.parse(raw.toString('utf8')) } catch (_) { bodies[t.sport] = null }
  }
  const runOf = async (tampered) => {
    const use = (b) => (tampered && b ? tamper(b) : b)
    const R = TARGETS.map((t) => judgeBoard(t, use(bodies[t.sport]), nowMs, floor))
    const pageBodies = {}
    const expected = []
    for (const s of PAGE_SPORTS) {
      const t = TARGETS.find((x) => x.sport === s)
      const b = t ? use(bodies[s]) : null
      if (!b) continue
      pageBodies[s] = b
      for (const g of finishedOf(b, nowMs)) expected.push({ sport: s, key: pairKey(g) })
    }
    const obsP = await runPage(client, pageBodies, windowSec)
    const obsO = await runPage(client, pageBodies.cfb ? { cfb: pageBodies.cfb } : {}, windowSec)
    return { R, P: judgePage(obsP, expected), O: judgeOwl(obsO), Prows: expected, obsP, obsO }
  }
  const cleanRun = await runOf(false)
  const tamperedRun = await runOf(true)
  const verdict = judgeRun(cleanRun, tamperedRun)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const m = {
    stamp, relay: `https://${RELAY_HOST}`, client: process.env.CLIENT_SHA || 'unknown', windowSec, files, pageSports: PAGE_SPORTS, floor: floor == null ? null : new Date(floor).toISOString(),
    ...metaOf(cleanRun, tamperedRun),
  }
  const log = renderLog({ cleanRun, tamperedRun, verdict }, m)
  const name = `v2-final-word-${stamp}`
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(`${OUT}/${name}.txt`, log)
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ stamp, verdict: verdict.verdict, reason: verdict.reason, layers: { clean: verdict.clean, tampered: verdict.tampered }, boards: cleanRun.R.map((b) => ({ sport: b.sport, date: b.date, role: b.role, verdict: b.verdict, games: b.games, finished: b.finished, ts: b.ts })), page: { sports: [...new Set(cleanRun.Prows.map((r) => r.sport))], games: cleanRun.Prows.length, held: m.clean.Ppost, served: cleanRun.obsP.served, v2Sports: cleanRun.obsP.v2Sports, errors: cleanRun.obsP.errors.length }, owl: { posts: cleanRun.O.owlPosts, ids: cleanRun.O.ids, served: cleanRun.obsO.served, v2Sports: cleanRun.obsO.v2Sports }, tampered: m.tampered, files, client: m.client, floor: m.floor, windowSec }, null, 2) + '\n')
  process.stdout.write(log)
  process.exit(verdict.verdict === 'PASS' ? 0 : verdict.verdict === 'FAIL' ? 1 : 2)
}

if (isMain(import.meta.url)) {
  if (process.argv.includes('--self-test')) selfTest()
  else if (process.argv.includes('--list-targets')) { for (const t of TARGETS) console.log(`${t.sport} ${t.date}`) }
  else await live()
}
