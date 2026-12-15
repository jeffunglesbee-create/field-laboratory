// gio-breadth-sweep-lib.mjs: the sweep itself. Asks the relay's GET /v2/gio for one game per sport and per state (pre, live, final) and says, in one line, how many of
// the sport x state cells it was able to ask about ("checked N of M"). The command line, the self-test and the mutation harness are in gio-breadth-sweep.mjs.
//
// Why it exists (2026-12-15): GET /v2/gio has been read live for two games (NBA 401910098, NFL 401873119) and the relay serves 31 sports (V2_LEAGUES). By reading
// field-relay-nba src/gio-v1.js the summary leg is gated on `espnSport && espnLeague`, and only seven of the 31 entries carry `espnSport` (nba, mlb, wnba, afl, nfl, cfb, cbb; the first version of this comment said six and omitted afl, corrected 2026-12-15). That is a reading of source,
// not a measurement; this asks the Worker. docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md, "Follow-up 2026-12-15: breadth".
//
// PASS means checkGio's shape rules held (scripts/check-gio-live.mjs), not that every field is populated: the richness of each answer is recorded beside the verdict.
// A cell with no game in the scanned dates is NONE and says so; a sport whose slate never answered is NO-SLATE. Neither is dropped from the denominator.
import { checkGio } from './check-gio-live.mjs'

// The keys of V2_LEAGUES in field-relay-nba src/index.js at a90f941 (lines 1486-1594), extracted by a script on 2026-12-15: 31.
export const SLUGS = [
  'nba', 'nhl', 'mlb', 'wnba', 'epl', 'mls', 'ucl', 'europa', 'conference', 'uclqual', 'europaqual', 'conferencequal', 'eflchamp', 'eflone', 'efltwo', 'eflcup',
  'efltrophy', 'facup', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'wc26', 'pga', 'afl', 'aflw', 'atp', 'wta', 'nfl', 'cfb', 'cbb',
]
export const STATES = ['pre', 'live', 'final']
const BACK_DAYS = 10

export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// The date the relay's own clients ask for: the calendar date in Eastern time.
export function etToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)
}

function richness(body) {
  if (!body || typeof body !== 'object') return null
  const inj = body.context?.injuriesCount
  return {
    sources: body.provenance?.sources ?? null,
    venueName: Boolean(body.venue?.name),
    venueCity: Boolean(body.venue?.city),
    indoor: body.venue?.indoor ?? null,
    market: body.market != null,
    leaders: Array.isArray(body.leaders) ? body.leaders.length : null,
    streams: Array.isArray(body.broadcast?.streams) ? body.broadcast.streams.length : null,
    briefType: body.context?.briefType ?? null,
    briefChars: typeof body.context?.brief === 'string' ? body.context.brief.length : 0,
    injuries: inj ? (inj.away ?? 0) + (inj.home ?? 0) : null,
    archiveId: body.archiveId ?? null,
  }
}

// One sport: walk the dates (today, tomorrow, the day after, yesterday, then back to BACK_DAYS only while no final game has been found), keep the first game of each
// state, then ask /v2/gio about each kept game.
export async function sweepSport(slug, today, io) {
  const found = { pre: null, live: null, final: null }
  const otherStates = []
  const slateErrors = []
  let slateCalls = 0
  const offsets = [0, 1, 2, -1]
  for (let k = 2; k <= BACK_DAYS; k++) offsets.push(-k)
  for (const off of offsets) {
    if (off < -1 && found.final) break
    if (STATES.every(s => found[s])) break
    const date = addDays(today, off)
    slateCalls++
    const r = await io.get(`/v2/games?sport=${slug}&date=${date}`)
    if (r.status !== 200) {
      slateErrors.push({ date, status: r.status, error: r.error ?? null })
      continue
    }
    let slate
    try { slate = JSON.parse(r.text) } catch {
      slateErrors.push({ date, status: r.status, error: 'slate body is not JSON' })
      continue
    }
    for (const g of (slate.games ?? [])) {
      const st = g.state
      if (!STATES.includes(st)) {
        otherStates.push({ date, id: g.id ?? null, state: st ?? null })
        continue
      }
      if (!found[st]) found[st] = { date, game: g }
    }
  }
  const slateDown = slateCalls > 0 && slateErrors.length === slateCalls
  const cells = {}
  const bodies = {}
  for (const st of STATES) {
    const f = found[st]
    if (!f) {
      cells[st] = { verdict: slateDown ? 'NO-SLATE' : 'NONE' }
      continue
    }
    const g = f.game
    const event = g.espnEventId ?? g.id
    const asked = g.espnEventId ?? undefined
    const r = await io.get(`/v2/gio?sport=${slug}&date=${f.date}&event=${encodeURIComponent(event)}`)
    let body = null
    let parseError = null
    try { body = JSON.parse(r.text) } catch (e) { parseError = `body is not JSON (${String(e.message).slice(0, 60)})` }
    const fails = parseError ? [parseError] : (r.status === 200 ? checkGio(body, asked) : [`HTTP ${r.status}${body?.error ? `: ${body.error}` : ''}`])
    const verdict = r.status === 200 && !parseError && fails.length === 0 ? 'PASS' : 'FAIL'
    cells[st] = {
      verdict,
      date: f.date,
      event,
      eventFrom: g.espnEventId != null ? 'espnEventId' : 'id',
      gameId: g.id ?? null,
      slateState: g.state,
      httpStatus: r.status,
      fails,
      richness: richness(body),
    }
    if (body && r.status === 200) bodies[st] = body
  }
  return { slug, slateCalls, slateErrors, slateDown, otherStates, cells, bodies }
}

export async function sweep(slugs, today, io) {
  const rows = []
  for (const slug of slugs) rows.push(await sweepSport(slug, today, io))
  return rows
}

export function summarize(rows, slugs = rows.map(r => r.slug)) {
  let asked = 0, pass = 0, fail = 0, none = 0, noSlate = 0
  const total = slugs.length * STATES.length
  const ctx = { ok: 0, not_archived: 0, unavailable: 0 }
  const sum = { ok: 0, unavailable: 0 }
  for (const row of rows) {
    for (const st of STATES) {
      const c = row.cells[st]
      if (c.verdict === 'NONE') none++
      else if (c.verdict === 'NO-SLATE') noSlate++
      else {
        asked++
        if (c.verdict === 'PASS') pass++
        else fail++
        const s = c.richness?.sources
        if (s && s.context in ctx) ctx[s.context]++
        if (s && s.summary in sum) sum[s.summary]++
      }
    }
  }
  const line = `checked ${asked} of ${total} cells (${slugs.length} sports x ${STATES.length} states): ${pass} PASS, ${fail} FAIL, ${none} had no game in the window, ${noSlate} not measurable (the sport's slate did not answer)`
  return { total, asked, pass, fail, none, noSlate, ctx, sum, line }
}

const cellText = c => {
  if (c.verdict === 'NONE' || c.verdict === 'NO-SLATE') return c.verdict
  if (c.verdict === 'FAIL') return `FAIL ${String(c.fails[0]).slice(0, 38)}`
  const s = c.richness?.sources
  return `PASS c=${s?.context} s=${s?.summary}`
}

export function report(rows, summary, { today, base, slugCount }) {
  const out = []
  out.push(`GIO breadth sweep, ET date ${today}, relay ${base}`)
  out.push(summary.line)
  out.push(`Coverage: ${slugCount} sports (the V2_LEAGUES keys of field-relay-nba src/index.js) x ${STATES.length} states. PASS means checkGio's shape rules held, not that every field is populated.`)
  out.push(`Among the ${summary.asked} answered cells: context ok ${summary.ctx.ok}, not_archived ${summary.ctx.not_archived}, unavailable ${summary.ctx.unavailable}; summary ok ${summary.sum.ok}, unavailable ${summary.sum.unavailable}.`)
  out.push('')
  out.push(`${'sport'.padEnd(15)}${'pre'.padEnd(38)}${'live'.padEnd(38)}final`)
  for (const row of rows) out.push(`${row.slug.padEnd(15)}${STATES.map(st => cellText(row.cells[st]).padEnd(38)).join('').trimEnd()}`)
  out.push('')
  out.push('Answered cells (date, event asked, richness):')
  for (const row of rows) {
    for (const st of STATES) {
      const c = row.cells[st]
      if (c.verdict === 'NONE' || c.verdict === 'NO-SLATE') continue
      const r = c.richness
      const rich = r
        ? `venue ${r.venueName ? 'name' : '-'}${r.venueCity ? '+city' : ''} indoor=${r.indoor} market=${r.market ? 'yes' : 'no'} leaders=${r.leaders} streams=${r.streams} injuries=${r.injuries} brief=${r.briefType ?? 'none'}(${r.briefChars}) archiveId=${r.archiveId ? 'yes' : 'no'}`
        : 'no object'
      out.push(`  ${row.slug} ${st} ${c.verdict} ${c.date} ${c.event} (${c.eventFrom}) HTTP ${c.httpStatus}; ${rich}`)
      if (c.verdict === 'FAIL') for (const f of c.fails) out.push(`      fail: ${f}`)
    }
  }
  const noted = rows.filter(r => r.slateErrors.length || r.otherStates.length)
  if (noted.length) {
    out.push('')
    out.push('Slate answers that were not a clean 200, and games whose state is not pre, live or final:')
    for (const row of noted) {
      for (const e of row.slateErrors) out.push(`  ${row.slug} slate ${e.date}: HTTP ${e.status}${e.error ? ` (${e.error})` : ''}`)
      for (const o of row.otherStates) out.push(`  ${row.slug} ${o.date} ${o.id}: state ${JSON.stringify(o.state)}`)
    }
  }
  return out.join('\n')
}
