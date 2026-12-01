// Capture US streaming listings for EFL matches (Paramount+, CBS Sports Network, CBS Sports Golazo Network).
//
// Five public sources, each decoded to a SMALL JSON so a daily commit stays in the tens of kilobytes (the Roku guide alone is 37 MB raw, so the raw XML is never kept):
//   paramount : paramountplus.com/shows/english-football-league/ "Live Schedule" grid. Names the fixture; the stamp is the STREAM START, about 40 minutes before kickoff.
//   wst       : worldsoccertalk.com/championship-tv-schedule/ . Names every service per match, including CBS Sports Network.
//   cbs       : cbssports.com/soccer/efl-championship/schedule/YYYYMMDD/ for today and the next 8 days. Lists "Paramount+" only, never CBS Sports Network. A match absent here is not streamed by CBS.
//   roku      : i.mjh.nz/Roku/all.xml.gz, the Golazo channel only (about 3 days ahead). Match entries read "Competition: Home vs Away".
//   pluto     : api.pluto.tv/v2/channels, the Golazo channel only (about 14 hours ahead). Competition in `title`, teams in `episode.name`.
//
// A source that fails is recorded as { ok: false, error } and the script exits 1 AFTER writing what it has: nothing is silently defaulted, and a green run means all five decoded.
// Output: data/efl-listings/latest.json and data/efl-listings/YYYY-MM-DD-HHMMZ.json (the same object).

import { mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'
const OUT = process.env.EFL_OUT || 'data/efl-listings'
const CBS_DAYS = Number(process.env.EFL_CBS_DAYS || 8)
const GOLAZO = { pluto: '63a0e33a45264d000850ed7e', roku: 'b18a1af4fa8b5c58acd43dbc2cf5cc9f' }

const now = new Date()

async function get(url, binary = false) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(90000) })
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`)
  return binary ? Buffer.from(await res.arrayBuffer()) : await res.text()
}

const decode = s => s
  .replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim()

const pad = n => String(n).padStart(2, '0')
const ymd = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`
// XMLTV start "20261201150000 +0000" -> ISO
const xmltvIso = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:00Z`

// ── Paramount+ ────────────────────────────────────────────────────────
export function decodeParamount(html) {
  const at = html.indexOf('id="live-events-grid"')
  if (at < 0) throw new Error('paramount: no live-events-grid in the page')
  const grid = html.slice(at)
  const total = Number((html.match(/data-total="(\d+)"/) || [])[1] || 0)
  const events = []
  for (const a of grid.match(/<article class="grid-view-item">[\s\S]*?<\/article>/g) || []) {
    const ms = (a.match(/type="hidden" value="(\d+)"/) || [])[1]
    const title = (a.match(/<span class="title">\s*([^<]+?)\s*<\/span>/) || [])[1]
    if (!ms || !title) continue
    const m = decode(title).match(/^(.+?) vs\.? (.+)$/)
    events.push({ title: decode(title), home: m ? m[1] : null, away: m ? m[2] : null, streamStart: new Date(Number(ms)).toISOString(), upcoming: /link[^"]*upcoming/.test(a) })
  }
  if (events.length === 0) throw new Error('paramount: grid present but no events decoded')
  return { declaredTotal: total, events }
}

// ── World Soccer Talk ─────────────────────────────────────────────────
export function decodeWst(html, year) {
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '\n')
  const lines = text.split('\n').map(s => decode(s)).filter(Boolean)
  const events = []
  let day = null
  for (let i = 0; i < lines.length; i++) {
    const d = lines[i].match(/^(?:Mon|Tues?|Wednes|Thurs?|Fri|Satur|Sun)day, (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})$/)
    if (d) { day = { month: d[1], dom: Number(d[2]) }; continue }
    const t = lines[i].match(/^(\d{1,2}:\d{2} [AP]M) ET$/)
    const noTime = !t && /^[^()]+ vs\. [^()]+$/.test(lines[i]) && lines[i + 1] === '(' && /^English (?:Championship|League One|League Two)$/.test(lines[i + 2] || '')
    if (!day || !(t || noTime)) continue
    const j = t ? i + 1 : i
    const m = (lines[j] || '').match(/^(.+?) vs\. (.+)$/)
    if (!m || lines[j + 1] !== '(') continue
    const services = []
    for (let k = j + 4; k < lines.length; k++) {
      const s = lines[k]
      if (/^(\d{1,2}:\d{2} [AP]M ET)$/.test(s) || / vs\. /.test(s) || /day, [A-Z][a-z]+ \d/.test(s)) break
      if (s === ',' || s === ')' || s === '(') continue
      if (!services.includes(s)) services.push(s)
    }
    events.push({ month: day.month, day: day.dom, year, timeEt: t ? t[1] : null, home: m[1], away: m[2], services })
    // The fixture line was consumed here; without this it is read a second time as an untimed match.
    i = j
  }
  if (events.length === 0) throw new Error('wst: no events decoded')
  return { events }
}

// ── CBS Sports ────────────────────────────────────────────────────────
export function decodeCbs(html) {
  const events = []
  for (const part of html.split('<h2 class="TableBase-title').slice(1)) {
    const date = (part.match(/>\s*([A-Z][a-z]+day, [^<]+?)\s*</) || [])[1]
    for (const r of part.match(/<tr class="TableBase-bodyTr[\s\S]*?<\/tr>/g) || []) {
      const teams = [...r.matchAll(/class="TeamName">\s*([^<]+?)\s*</g)].map(m => decode(m[1]))
      const g = r.match(/CellGame">\s*([^<]*?)\s*<div class="CellGame-tv"><div class="CellGameTv">\s*([^<]*?)\s*</)
      if (teams.length === 2) events.push({ date: decode(date || ''), home: teams[0], away: teams[1], time: g ? g[1] : null, tv: g && g[2] ? g[2] : null })
    }
  }
  return events
}

// ── Roku and Pluto (Golazo channel only) ──────────────────────────────
export function decodeRoku(xml) {
  const out = []
  for (const b of xml.match(new RegExp(`<programme [^>]*channel="${GOLAZO.roku}"[^>]*>[\\s\\S]*?</programme>`, 'g')) || []) {
    const start = (b.match(/start="(\d{14})/) || [])[1]
    const stop = (b.match(/stop="(\d{14})/) || [])[1]
    const title = decode((b.match(/<title[^>]*>([^<]*)/) || [])[1] || '')
    const desc = decode((b.match(/<desc[^>]*>([^<]*)/) || [])[1] || '')
    const m = title.match(/^(.+?): (.+?) vs\.? (.+)$/)
    out.push({ start: xmltvIso(start), stop: xmltvIso(stop), title, desc, competition: m ? m[1] : null, home: m ? m[2] : null, away: m ? m[3] : null })
  }
  if (out.length === 0) throw new Error('roku: Golazo channel has no programmes (channel id changed?)')
  return out
}

export function decodePluto(channels) {
  const c = channels.find(x => x._id === GOLAZO.pluto) || channels.find(x => /golazo/i.test(x.name || ''))
  if (!c) throw new Error('pluto: no Golazo channel')
  return c.timelines.map(t => {
    const e = t.episode || {}
    const m = (e.name || '').match(/^(.+?) vs\.? (.+)$/)
    return { start: t.start, stop: t.stop, title: t.title, episode: e.name || null, desc: (e.description || '').slice(0, 120), competition: m ? t.title : null, home: m ? m[1] : null, away: m ? m[2] : null }
  })
}

async function step(name, fn) {
  try { const v = await fn(); console.log(`${name}: ok`); return { ok: true, ...v } }
  catch (e) { console.error(`${name}: FAIL ${e.message}`); return { ok: false, error: String(e.message) } }
}

async function main() {
  const sources = {}
  const yr = now.getUTCFullYear()
  sources.paramount = await step('paramount', async () => decodeParamount(await get('https://www.paramountplus.com/shows/english-football-league/')))
  sources.wst = await step('wst', async () => decodeWst(await get('https://worldsoccertalk.com/championship-tv-schedule/'), yr))
  sources.wst_l1 = await step('wst_l1', async () => decodeWst(await get('https://worldsoccertalk.com/english-league-one-tv-schedule/'), yr))
  sources.wst_l2 = await step('wst_l2', async () => decodeWst(await get('https://worldsoccertalk.com/english-league-two-tv-schedule/'), yr))
  sources.cbs = await step('cbs', async () => {
    const events = []
    for (let i = 0; i < CBS_DAYS; i++) {
      const d = new Date(now.getTime() + i * 86400000)
      events.push(...decodeCbs(await get(`https://www.cbssports.com/soccer/efl-championship/schedule/${ymd(d)}/`)))
    }
    return { days: CBS_DAYS, events }
  })
  sources.roku = await step('roku', async () => ({ programmes: decodeRoku(gunzipSync(await get('https://i.mjh.nz/Roku/all.xml.gz', true)).toString('utf8')) }))
  sources.pluto = await step('pluto', async () => {
    const stop = new Date(now.getTime() + 7 * 86400000).toISOString()
    return { programmes: decodePluto(JSON.parse(await get(`https://api.pluto.tv/v2/channels?start=${now.toISOString()}&stop=${stop}`))) }
  })

  const snapshot = { capturedAt: now.toISOString(), sources }
  mkdirSync(OUT, { recursive: true })
  const body = JSON.stringify(snapshot, null, 1) + '\n'
  writeFileSync(`${OUT}/latest.json`, body)
  writeFileSync(`${OUT}/${now.toISOString().slice(0, 10)}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}Z.json`, body)
  const failed = Object.entries(sources).filter(([, v]) => !v.ok).map(([k]) => k)
  if (failed.length) { console.error(`FAILED SOURCES: ${failed.join(', ')}`); process.exit(1) }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
