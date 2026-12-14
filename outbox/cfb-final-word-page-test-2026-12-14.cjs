'use strict'
// Page-level test, throwaway: does the real client page turn a relay CFB final into a Night Owl archive POST?
// usage: node cfb-final-page-test.cjs <state: post|final> [windowSeconds] [--espn-bootstrap]
// No production writes: every request that is not the local static server is stubbed or aborted.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright')

const ROOT = '/tmp/claude-0/-home-user/7beb3c5b-25a3-51d8-aaa5-0e60686228de/scratchpad/cb' // bundled copy of the client at HEAD
const STATE = process.argv[2]
const WINDOW = parseInt(process.argv[3] || '45', 10)
const ESPN_BOOT = process.argv.includes('--espn-bootstrap')
const dArg = process.argv.find((a) => a.startsWith('--espn-delay='))
const ESPN_DELAY = dArg ? parseInt(dArg.split('=')[1], 10) : 0
if (STATE !== 'post' && STATE !== 'final') { console.error('ABORT: state must be post or final'); process.exit(2) }

const today = new Date().toISOString().slice(0, 10)
// fields copied from the live relay answer GET /v2/games?sport=cfb&date=2026-12-12 on 2026-12-14 (the Celebration Bowl);
// the start moved to today so the client's own date guard on finals admits it
const fixture = {
  id: 'espn:401874421', espnEventId: '401874421', sport: 'cfb', league: 'NCAAF', state: STATE,
  start: today + 'T10:00Z',
  home: { name: 'South Carolina State Bulldogs', score: 34 },
  away: { name: 'Prairie View A&M Panthers', score: 51 },
  periodNum: 4, periodLabel: 'F', clock: '0:00', round: 1, streams: [],
}
// the ESPN scoreboard answer for the bootstrap variant: one finished college-football event
const espnEvent = {
  id: '401874421', date: today + 'T10:00Z', name: 'Prairie View A&M Panthers at South Carolina State Bulldogs',
  status: { type: { name: 'STATUS_FINAL', state: 'post', completed: true, description: 'Final', detail: 'Final' }, period: 4, displayClock: '0:00' },
  competitions: [{ id: '401874421', date: today + 'T10:00Z', status: { type: { name: 'STATUS_FINAL', state: 'post', completed: true } }, competitors: [
    { homeAway: 'home', score: '34', team: { id: '2569', displayName: 'South Carolina State Bulldogs', shortDisplayName: 'SC State', abbreviation: 'SCST', location: 'South Carolina State', name: 'Bulldogs' } },
    { homeAway: 'away', score: '51', team: { id: '2504', displayName: 'Prairie View A&M Panthers', shortDisplayName: 'Prairie View', abbreviation: 'PV', location: 'Prairie View A&M', name: 'Panthers' } } ] }],
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const miss = []
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0])
  const f = path.join(ROOT, u === '/' ? 'index.html' : u)
  if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return }
  fs.readFile(f, (err, buf) => {
    if (err) { miss.push(u); res.writeHead(404); res.end('nf'); return }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(buf)
  })
})

const J = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'no-store' }
const STUB_TEXT = 'Page-test stub text: a short recap long enough to pass the length gate, produced by the test and not by any model.'

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  const page = await context.newPage()
  const seen = new Map()
  const posts = []
  const gens = []
  const errors = []
  const counts = { v2cfb: 0, espnCfb: 0 }
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message || e).slice(0, 200)))
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = req.url()
    if (url.startsWith(origin)) return route.continue()
    let u
    try { u = new URL(url) } catch (_) { return route.abort('failed') }
    const key = req.method() + ' ' + u.host + u.pathname + (u.pathname === '/v2/games' ? '?sport=' + u.searchParams.get('sport') : '')
    seen.set(key, (seen.get(key) || 0) + 1)
    if (u.host === 'field-relay-nba.jeffunglesbee.workers.dev') {
      if (u.pathname === '/v2/games') {
        const sp = u.searchParams.get('sport')
        if (sp === 'cfb') { counts.v2cfb++; return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ games: [fixture] }) }) }
        return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ games: [] }) })
      }
      if (u.pathname === '/archive/brief' && req.method() === 'POST') {
        let b = null
        try { b = JSON.parse(req.postData() || 'null') } catch (_) { b = { raw: String(req.postData() || '').slice(0, 120) } }
        const slim = {}
        for (const [k, v] of Object.entries(b || {})) slim[k] = typeof v === 'string' && v.length > 60 ? '[' + v.length + ' chars]' : v
        posts.push(slim)
        return route.fulfill({ status: 200, headers: J, body: '{"ok":true}' })
      }
      if (u.pathname === '/journalism/generate' && req.method() === 'POST') {
        let b = null
        try { b = JSON.parse(req.postData() || 'null') } catch (_) { b = null }
        gens.push({ briefType: b && b.briefType, sport: b && b.sport, league: b && b.game && b.game.league, home: b && b.game && b.game.home, away: b && b.game && b.game.away })
        return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ text: STUB_TEXT, score: 250, retries: 0, layers_fired: [], ms: 1, briefType: b && b.briefType }) })
      }
      return route.fulfill({ status: 200, headers: J, body: '{}' })
    }
    if (/espn\.com$|espncdn\.com$/.test(u.host)) {
      if (ESPN_BOOT && /college-football\/scoreboard/.test(u.pathname)) { counts.espnCfb++; if (ESPN_DELAY) await new Promise((r) => setTimeout(r, ESPN_DELAY)); return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ events: [espnEvent], leagues: [] }) }) }
      return route.fulfill({ status: 200, headers: J, body: JSON.stringify({ events: [], leagues: [] }) })
    }
    return route.abort('failed')
  })
  const t0 = Date.now()
  await page.goto(origin + '/?wpt', { waitUntil: 'domcontentloaded', timeout: 30000 })
  const snaps = []
  while (Date.now() - t0 < WINDOW * 1000) {
    await page.waitForTimeout(1000)
    const s = await page.evaluate(() => {
      const es = window.espnScores || {}
      const cfb = Object.entries(es).filter(([k, v]) => /South Carolina State|Prairie View/i.test(k)).map(([k, v]) => ({ k, state: v.state, home: v.homeScore, away: v.awayScore, gid: v._gameId || null, sport: v._sport || null }))
      let finalsKeys = []
      try { finalsKeys = Object.keys(localStorage).filter((k) => /field_tonight_finals/.test(k)).map((k) => k + ':' + (JSON.parse(localStorage.getItem(k) || '[]').length)) } catch (_) { finalsKeys = ['unreadable'] }
      let all = null
      try { all = typeof window.allData === 'function' ? window.allData() : window.allData } catch (_) { all = null }
      const secs = ((all && all.sports) || []).map((s) => s.sport + ':' + (s.games || []).length)
      const owl = document.getElementById('night-owl')
      return { nEspn: Object.keys(es).length, cfb, finalsKeys, secs, owlDisplay: owl ? owl.style.display : 'no-el', owlText: owl ? owl.textContent.slice(0, 90) : null }
    }).catch((e) => ({ err: String(e.message || e).slice(0, 100) }))
    snaps.push({ t: Math.round((Date.now() - t0) / 1000), ...s })
  }
  const last = snaps[snaps.length - 1]
  console.log('relay stub serves state     :', STATE, '| espn bootstrap variant:', ESPN_BOOT, '| espn delay ms:', ESPN_DELAY, '| fixture start', fixture.start, '| window', WINDOW + 's')
  console.log('v2 cfb answers / espn cfb   :', counts.v2cfb, '/', counts.espnCfb)
  console.log('espnScores keys / cfb entry :', last.nEspn, '/', JSON.stringify(last.cfb))
  console.log('allData sections            :', JSON.stringify(last.secs))
  console.log('field_tonight_finals keys   :', JSON.stringify(last.finalsKeys))
  console.log('night-owl el display / text :', last.owlDisplay, '/', JSON.stringify(last.owlText))
  console.log('journalism/generate POSTs   :', gens.length, JSON.stringify(gens))
  console.log('archive POSTs recorded      :', posts.length)
  for (const p of posts) console.log('   POST /archive/brief', JSON.stringify(p))
  console.log('cfb state over time         :', snaps.map((s) => s.t + 's:' + (s.cfb && s.cfb[0] ? s.cfb[0].state : '-')).join(' '))
  console.log('local 404s                  :', JSON.stringify([...new Set(miss)].slice(0, 8)))
  console.log('console errors (first 6)    :', JSON.stringify(errors.slice(0, 6)))
  console.log('requests seen (top 12)      :'); for (const [k, n] of [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('   ', String(n).padStart(3), k)
  await browser.close()
  server.close()
})().catch((e) => { console.error('FATAL', e); try { server.close() } catch (_) {} process.exit(1) })
