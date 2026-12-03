// Checks for Candidate E's data step and pipeline: scripts/uefa-candidate-e-data.mjs, scripts/uefa-candidate-e-pipeline.mjs and the four workflows that run them
// (uefa-candidate-e-data.yml, uefa-candidate-e-pipeline.yml, uefa-candidate-e-gate.yml, uefa-candidate-e-rehearsal.yml). No network: ESPN is a fake built from a synthetic universe of five seasons whose shape is the real one
// (36 clubs a competition, 8 / 8 / 6 league-phase matches each, 252 matches dated on or before the freeze and 144 after it). No real forward match is read here, and nothing here writes the tracked tree.
// Every assertion is meant to be killed by a mutation (scripts/mutate-uefa-candidate-e-pipeline.mjs): a check that has only ever passed has proven nothing (Rule 90).
//
//   node scripts/check-uefa-candidate-e-pipeline.mjs [--self-test]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createChecks, finish } from './checks.mjs'
import { RULE, LABELS, evaluatePipeline } from './uefa-candidate-e-score.mjs'
import { checkForwardBundleIntegrity } from './uefa-candidate-e-run.mjs'
import * as data from './uefa-candidate-e-data.mjs'
import * as pipe from './uefa-candidate-e-pipeline.mjs'

const { check, summarize } = createChecks()
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = new URL('.', import.meta.url)
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'uefa-candidate-e-pipeline-check-'))
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }))
const workflow = name => fs.readFileSync(new URL(`../.github/workflows/${name}`, here), 'utf8')

try {
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// A synthetic universe in ESPN's shape: five seasons, six slugs, boundary events (a first qualifying round on June 27, a final on June 10 of the following year).
const mulberry32 = seed => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const slugOf = Object.fromEntries(Object.entries({ ...RULE.mainSlugs, ...RULE.qualSlugs }).map(([s, l]) => [l, s]))

function buildUniverse(seed = 7) {
  const rng = mulberry32(seed)
  const clubs = {}
  let nextClub = 1001
  for (const l of LABELS) clubs[l] = Array.from({ length: 36 }, () => String(nextClub++))
  const skill = new Map()
  for (const l of LABELS) clubs[l].forEach((id, i) => skill.set(id, (i - 17.5) / 9))
  let eid = 900000
  const events = []
  const score = (h, a) => {
    const d = skill.get(h) - skill.get(a) + 0.3
    const u = rng()
    const pH = 0.8 / (1 + Math.exp(-d * 1.6)), pD = 0.2
    const g = () => (rng() < 0.5 ? 0 : rng() < 0.8 ? 1 : 2)
    if (u < pH) { const a0 = g(); return [a0 + 1 + (rng() < 0.3 ? 1 : 0), a0] }
    if (u < pH + pD) { const x = g(); return [x, x] }
    const h0 = g(); return [h0, h0 + 1 + (rng() < 0.3 ? 1 : 0)]
  }
  const push = (label, date, time, home, away, phase, status = 'STATUS_FULL_TIME') => {
    const [hs, as] = score(home, away)
    events.push({ slug: slugOf[label], label, date, start: `${date}T${time}Z`, id: String(eid++), home, away, hs, as, phase, status })
  }
  for (let Y = 2022; Y <= 2026; Y++) {
    const season = `${Y}-${String((Y + 1) % 100).padStart(2, '0')}`
    const lpPhase = Y >= 2024 ? 'league-phase' : 'group-stage'
    for (const l of LABELS) {
      const q = `${l} Qualifying`, c = clubs[l]
      for (let i = 0; i < 18; i++) push(q, `${Y}-08-10`, '18:00', c[i], c[35 - i], 'qualifying-round-3')
      push(q, `${Y}-06-27`, '17:00', c[0], c[1], 'qualifying-round-1')
      const dates = RULE.N[l] === 8
        ? [`${Y}-09-17`, `${Y}-10-01`, `${Y}-10-22`, `${Y}-11-05`, `${Y}-11-25`, `${Y}-12-10`, `${Y + 1}-01-21`, `${Y + 1}-01-29`]
        : [`${Y}-10-03`, `${Y}-10-24`, `${Y}-11-07`, `${Y}-11-26`, `${Y}-12-12`, `${Y}-12-19`]
      const arr = c.slice()
      for (let md = 0; md < RULE.N[l]; md++) {
        for (let i = 0; i < 18; i++) {
          const flip = (md + i) % 2 === 1
          push(l, dates[md], '20:00', flip ? arr[35 - i] : arr[i], flip ? arr[i] : arr[35 - i], lpPhase)
        }
        arr.splice(1, 0, arr.pop())
      }
      if (Y <= 2025) {
        push(l, `${Y + 1}-02-18`, '20:00', c[2], c[3], 'knockout-round-playoffs')
        if (l === 'UEFA Champions League') push(l, `${Y + 1}-06-10`, '19:00', c[0], c[1], 'final')
      }
    }
  }
  const byKey = new Map()
  for (const e of events) { const k = `${e.slug}|${e.date}`; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(e) }
  return { events, byKey, clubs }
}

const OUTCOME_KEYS = new Set(['score', 'winner', 'records', 'form', 'advance', 'statistics', 'leaders', 'linescores', 'shootoutScore'])
const team = (id, name) => ({ id: String(id), shortDisplayName: name, displayName: `${name} FC` })
/** ESPN's shape for one event. `today`: a forward-dated event after it is scheduled, not completed. `trap`: a competitor that throws if an outcome-bearing key is read. */
function payloadEvent(e, { today, trap }) {
  const future = e.date >= RULE.forward.forwardFrom && e.date > today
  const done = !future
  const comp = (side, id, sc) => {
    const o = { homeAway: side, team: team(id, `Club${id}`), score: done ? String(sc) : '', winner: done && (side === 'home' ? e.hs > e.as : e.as > e.hs), records: [{ summary: '2-1-3' }], form: 'WWLDW', advance: false }
    const trapIt = trap === 'all' || (trap && e.date >= RULE.forward.forwardFrom)
    return trapIt ? new Proxy(o, { get(t, k) { if (OUTCOME_KEYS.has(k)) throw new Error(`OUTCOME READ: ${String(k)}`); return t[k] } }) : o
  }
  return { id: e.id, date: e.start, season: { slug: e.phase }, competitions: [{ status: { type: { name: done ? e.status : 'STATUS_SCHEDULED', completed: done } }, competitors: [comp('home', e.home, e.hs), comp('away', e.away, e.as)] }] }
}
/** A fake `get` over the universe. `trap`: true or 'forward' traps the outcome keys of forward-dated events, 'all' of every event. `edit(events)` may change the events of a (slug, day) before they are served (to drop, move, postpone or repeat one). */
function fakeGet(u, { today = '2099-01-01', trap = false, edit = null, log = null } = {}) {
  return async url => {
    const m = /\/soccer\/([a-z._]+)\/scoreboard\?dates=(\d{4})(\d{2})(\d{2})$/.exec(url)
    if (log) log.push(url)
    if (!m) return { status: 404, json: async () => ({}) }
    const slug = m[1], day = `${m[2]}-${m[3]}-${m[4]}`
    let evs = u.byKey.get(`${slug}|${day}`) ?? []
    if (edit) evs = edit(evs, slug, day)
    return { status: 200, json: async () => ({ events: evs.map(e => payloadEvent(e, { today, trap })) }) }
  }
}
const mk = (status, body) => ({ status, json: async () => body })

const U = buildUniverse()
const seasonOfDate = d => { const y = Number(d.slice(0, 4)); const m = Number(d.slice(5, 7)); const s = (m > 6 || (m === 6 && Number(d.slice(8, 10)) >= 15)) ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}` }
const completedBefore = (season) => U.events.filter(e => seasonOfDate(e.date) === season)

// ---- A. windows and plan ---------------------------------------------------------------------------------------------------------------------------------------
{
  const w = data.windowsOf('2025-26')
  check('the season window is June 15 to June 14 of the next year; main slugs from Aug 1, qualifying slugs June 15 to Sep 10',
    JSON.stringify(w) === JSON.stringify({ season: { from: '2025-06-15', to: '2026-06-14' }, main: { from: '2025-08-01', to: '2026-06-14' }, qualifying: { from: '2025-06-15', to: '2025-09-10' } }), JSON.stringify(w))
  const bad = s => { try { data.windowsOf(s); return false } catch { return true } }
  check('a season label that is not two consecutive years is refused', bad('2025-27') && bad('2025-2') && bad('2025/26') && bad(''), '')
  check('consecutive seasons tile the calendar: each starts the day after the one before ends',
    data.SEASONS.slice(0, -1).every((s, i) => new Date(Date.parse(data.windowsOf(s).season.to + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10) === data.windowsOf(data.SEASONS[i + 1]).season.from))
  const p = data.planFor({ season: '2025-26' })
  check('2025-26: 318 days for each main slug, 88 for each qualifying slug (1218 reads)',
    p.filter(x => x.kind === 'main').every(x => x.days.length === 318) && p.filter(x => x.kind === 'qualifying').every(x => x.days.length === 88) && p.reduce((s, x) => s + x.days.length, 0) === 1218, p.map(x => x.days.length).join(','))
  const t = data.planFor({ season: '2026-27', through: RULE.forward.frozenThrough })
  check('`through` clips every slug: 2026-27 up to the freeze is 118 main days and 88 qualifying days, and a `through` before a window leaves it empty',
    t.filter(x => x.kind === 'main').every(x => x.days.length === 118 && x.days.at(-1) === '2026-11-26') && t.filter(x => x.kind === 'qualifying').every(x => x.days.length === 88) && data.planFor({ season: '2026-27', through: '2026-05-01' }).every(x => x.days.length === 0))
  check('`full` reads every slug over the whole season (the census guard band)', data.planFor({ season: '2025-26', full: true }).every(x => x.days.length === 365))
  check('the slugs are the rule\'s own six (three main, three qualifying), in that order, and the history seasons are the rule\'s seasons without the test season',
    JSON.stringify(data.SLUGS.map(s => s.slug)) === JSON.stringify([...Object.keys(RULE.mainSlugs), ...Object.keys(RULE.qualSlugs)]) && data.SLUGS.filter(s => s.kind === 'main').length === 3 && JSON.stringify(data.HISTORY_SEASONS) === JSON.stringify(RULE.seasons.slice(0, 4)))
}

// ---- B. extraction ---------------------------------------------------------------------------------------------------------------------------------------------
{
  const entry = { slug: 'uefa.champions', label: 'UEFA Champions League', kind: 'main' }
  const ev = (id, date, home, away, hs, as, completed = true, order = 'home-first', name = 'STATUS_FULL_TIME') => {
    const h = { homeAway: 'home', team: team(home[0], home[1]), score: hs, winner: true, form: 'WWLDW', records: [{ summary: '2-1-3' }], advance: false }
    const a = { homeAway: 'away', team: team(away[0], away[1]), score: as, winner: false, form: 'LDLWD', records: [{ summary: '1-1-4' }], advance: false }
    return { id: String(id), date, season: { slug: 'league-phase' }, competitions: [{ status: { type: { name: completed ? name : 'STATUS_SCHEDULED', completed } }, competitors: order === 'home-first' ? [h, a] : [a, h] }] }
  }
  const day1 = { events: [ev(101, '2024-09-17T16:45Z', [10, 'Alpha'], [20, 'Beta'], '2', '1'), ev(102, '2024-09-17T19:00Z', [30, 'Gamma'], [40, 'Delta'], '0', '0'), ev(103, '2024-09-17T19:00Z', [50, 'Eps'], [60, 'Zeta'], '', '', false), ev(104, '2024-09-17T19:00Z', [70, 'Eta'], [80, 'Theta'], '3', '1', true, 'away-first')] }
  const rows = data.rowsOfScoreboard(day1, entry, '2024-09-17')
  check('scored extraction: a completed event becomes a row, a scheduled one does not', rows.length === 3 && !rows.some(r => r.espn_event_id === '103'), JSON.stringify(rows.map(r => r.espn_event_id)))
  check('a row carries exactly the allow-listed fields in order, ids as strings, the slug and the label', rows.every(r => JSON.stringify(Object.keys(r)) === JSON.stringify(data.FIELDS)) && rows[0].home === '10' && rows[0].away === '20' && typeof rows[0].home === 'string' && rows[0].slug === 'uefa.champions' && rows[0].sport === 'UEFA Champions League', JSON.stringify(rows[0]))
  const r104 = rows.find(r => r.espn_event_id === '104')
  check('home and away come from homeAway, not from the order of the competitors', r104.home === '70' && r104.home_score === 3 && r104.away_score === 1, JSON.stringify(r104))
  check('a draw keeps both zeros (0 is a score, not a missing one); status, phase and the UTC start are kept', rows[1].home_score === 0 && rows[1].away_score === 0 && rows[0].status === 'STATUS_FULL_TIME' && rows[0].phase === 'league-phase' && rows[0].start_time === '2024-09-17T16:45Z', JSON.stringify(rows[1]))
  const sc = v => data.rowsOfScoreboard({ events: [ev(300, '2024-10-01T19:00Z', [1, 'A'], [2, 'B'], v, '1')] }, entry, '2024-10-01')[0].home_score
  check('a score text must match ^[0-9]+$: 2.5, x, 1e2, " 2", -1 and "" are null; "10" is 10, "007" is 7, the number 3 is 3', [sc('2.5'), sc('x'), sc('1e2'), sc(' 2'), sc('-1'), sc('')].every(v => v === null) && sc('10') === 10 && sc('007') === 7 && sc(3) === 3, JSON.stringify([sc('2.5'), sc('x'), sc('1e2'), sc(' 2'), sc('-1'), sc(''), sc('10'), sc('007'), sc(3)]))
  const t = data.newTally()
  data.rowsOfScoreboard({ events: [ev(301, '2024-10-01T19:00Z', [1, 'A'], [2, 'B'], '2.5', '1'), ev(305, '2024-10-01T19:00Z', [3, 'C'], [4, 'D'], '', '', false)] }, entry, '2024-10-01', t)
  check('an invalid score text and a not-completed event are counted, not hidden', t.invalidScore === 1 && t.completed === 1 && t.nonCompleted === 1 && t.events === 2, JSON.stringify(t))
  const noId = ev(310, '2024-10-01T19:00Z', [1, 'A'], [2, 'B'], '1', '0'); delete noId.id
  const emptyTeam = ev(311, '2024-10-01T19:00Z', [1, 'A'], [2, 'B'], '1', '0'); emptyTeam.competitions[0].competitors[0].team.id = ''
  const twoHomes = ev(302, '2024-10-01T19:00Z', [1, 'A'], [2, 'B'], '1', '0'); twoHomes.competitions[0].competitors.push({ homeAway: 'home', team: team(9, 'Z'), score: '5' })
  const skipped = e => { const tl = data.newTally(); const r = data.rowsOfScoreboard({ events: [e] }, entry, '2024-10-01', tl); return r.length === 0 && tl.skipped === 1 }
  check('an event with no event id, an empty team id or two home sides is skipped and counted, never a row with "undefined"', [noId, emptyTeam, twoHomes].every(skipped))
  const dm = (requested, start) => { const tl = data.newTally(); data.rowsOfScoreboard({ events: [ev(306, start, [1, 'A'], [2, 'B'], '1', '0')] }, entry, requested, tl); return tl.dateMismatch }
  check('the requested day may be the UTC day of the start or the day before it; a day after, two away, a bare local time or garbage is a mismatch',
    dm('2024-10-01', '2024-10-01T19:00Z') === 0 && dm('2024-10-01', '2024-10-02T00:30Z') === 0 && dm('2024-10-02', '2024-10-01T19:00Z') === 1 && dm('2024-10-05', '2024-10-01T19:00Z') === 1 && dm('2024-10-01', '2024-10-01T19:00') === 1 && dm('2024-10-01', 'garbage') === 1)
  check('a payload without an events array is refused (null), not read as an empty day', data.rowsOfScoreboard({}, entry, 'd') === null && data.rowsOfScoreboard(null, entry, 'd') === null && data.blindRowsOfScoreboard({}, entry, 'd') === null)

  // outcome-blind extraction: a payload that THROWS on any outcome-bearing key
  const trapEv = e => ({ ...e, competitions: [{ ...e.competitions[0], competitors: e.competitions[0].competitors.map(c => new Proxy(c, { get(tg, k) { if (OUTCOME_KEYS.has(k)) throw new Error(`OUTCOME READ: ${String(k)}`); return tg[k] } })) }] })
  let blind = null, threw = ''
  try { blind = data.blindRowsOfScoreboard({ events: day1.events.map(trapEv) }, entry, '2024-09-17') } catch (e) { threw = String(e.message) }
  check('the outcome-blind extractor never touches a score, winner, record, form or advance flag (the payload throws if one is read)', blind !== null && threw === '', threw)
  check('the trap CAN fire: the scored extractor on the same payload throws (negative control)', (() => { try { data.rowsOfScoreboard({ events: day1.events.map(trapEv) }, entry, '2024-09-17'); return false } catch { return true } })())
  check('blind rows are every event (scheduled too), carry exactly the blind fields and the completed flag, and no score key', blind !== null && blind.length === 4 && blind.every(r => JSON.stringify(Object.keys(r)) === JSON.stringify(data.BLIND_FIELDS)) && blind.find(r => r.espn_event_id === '103').completed === false && blind.find(r => r.espn_event_id === '101').completed === true && data.leakedKeys(blind).length === 0, JSON.stringify(blind?.[2]))
  const mustThrow = doc => { try { data.assertOutcomeBlind(doc); return false } catch { return true } }
  check('assertOutcomeBlind rejects a score, a winner, a nested outcome key in any case, and a row with an extra or missing field; it accepts clean blind rows',
    mustThrow({ rows: [{ ...blind[0], home_score: 1 }] }) && mustThrow({ rows: [{ ...blind[0], winner: true }] }) && mustThrow({ meta: { homeScore: 2 } }) && mustThrow({ a: [{ b: { Form: 'WL' } }] }) && mustThrow({ rows: [{ ...blind[0], extra: 1 }] }) && mustThrow({ rows: [{ id: 'x' }] }) && data.assertOutcomeBlind({ rows: blind }) === true)
  check('the leak scan CAN fail: a polluted row is named (negative control)', data.leakedKeys([{ ...blind[0], winner: true }]).join() === 'winner' && data.leakedKeys({ x: { points: 3 } }).join() === 'points' && data.leakedKeys(blind).length === 0)
}

// ---- C. reading: retries, stops, de-duplication, ordering -----------------------------------------------------------------------------------------------------
{
  const entry = { slug: 'uefa.champions', label: 'UEFA Champions League', kind: 'main' }
  const day = (id, start, hs = '1', as = '0') => ({ id: String(id), date: start, season: { slug: 'league-phase' }, competitions: [{ status: { type: { name: 'STATUS_FULL_TIME', completed: true } }, competitors: [{ homeAway: 'home', team: team(1, 'A'), score: hs }, { homeAway: 'away', team: team(2, 'B'), score: as }] }] })
  let c429 = 0
  const r429 = await data.collect({ plan: [{ ...entry, days: ['2024-09-17', '2024-09-18'] }], get: async () => { c429++; return mk(429, {}) } })
  check('a 429 stops the run at once and is asked ONCE (a rate limit is not hammered); a 403 the same', r429.stopped && /429/.test(r429.stopped) && c429 === 1 && await (async () => { let c = 0; const r = await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: async () => { c++; return mk(403, {}) } }); return r.stopped && c === 1 })(), `${c429} calls`)
  const seq = (...statuses) => { let i = 0; return async () => { const s = statuses[Math.min(i++, statuses.length - 1)]; return s === 200 ? mk(200, { events: [] }) : mk(s, {}) } }
  check('a 500 is read again: 500,200 recovers; 500,500,200 recovers (three attempts); 500,500,500 stops the run', (await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: seq(500, 200) })).rows !== undefined && (await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: seq(500, 500, 200) })).rows !== undefined && (await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: seq(500, 500, 500) })).stopped !== undefined)
  let cBad = 0
  const rBad = await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: async () => { cBad++; return mk(200, { nope: 1 }) } })
  check('a 200 with the wrong shape is read three times and then stops the run (a missing day is never an empty day)', rBad.stopped && rBad.rows === undefined && cBad === 3, `${cBad} calls`)
  const rJson = await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: async () => ({ status: 200, json: async () => { throw new SyntaxError('Unexpected token <') } }) })
  const rNet = await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: async () => { throw new Error('socket hang up') } })
  check('a non-JSON body and a network error each stop the run, naming the cause', /Unexpected token/.test(rJson.stopped ?? '') && /socket hang up/.test(rNet.stopped ?? ''), `${rJson.stopped} | ${rNet.stopped}`)
  const asked = []
  await data.collect({ plan: [{ ...entry, days: ['2024-09-17', '2024-09-18', '2024-09-19'] }, { slug: 'uefa.europa', label: 'UEFA Europa League', kind: 'main', days: ['2024-09-17'] }], get: async u => { asked.push(u); return mk(200, { events: [] }) } })
  check('every slug and every day is asked once, in order, with the date in the URL form YYYYMMDD', asked.length === 4 && new Set(asked).size === 4 && asked[0].endsWith('/uefa.champions/scoreboard?dates=20240917') && asked[3].endsWith('/uefa.europa/scoreboard?dates=20240917'), asked.join(' '))
  const dup = await data.collect({ plan: [{ ...entry, days: ['2024-09-17', '2024-09-18'] }, { slug: 'uefa.champions_qual', label: 'UEFA Champions League Qualifying', kind: 'qualifying', days: ['2024-09-17'] }], get: async u => mk(200, { events: [day(101, '2024-09-17T20:00Z')] }) })
  check('an event seen on two days, or under a main and a qualifying slug, is kept ONCE (the main slug first), and both are counted', dup.rows.length === 1 && dup.rows[0].sport === 'UEFA Champions League' && dup.duplicates === 2 && dup.crossLabelDuplicates['UEFA Champions League|UEFA Champions League Qualifying'] === 1 && dup.crossLabelDuplicates['UEFA Champions League|UEFA Champions League'] === 1, JSON.stringify([dup.rows.length, dup.duplicates, dup.crossLabelDuplicates]))
  const ord = await data.collect({ plan: [{ ...entry, days: ['2024-09-17'] }], get: async () => mk(200, { events: [day(300, '2024-09-17T20:00Z'), day(100, '2024-09-17T20:00Z'), day(200, '2024-09-17T16:45Z')] }) })
  check('rows are sorted by (date, start_time, event id), the rule\'s own order', ord.rows.map(r => r.espn_event_id).join() === '200,100,300', ord.rows.map(r => r.espn_event_id).join())
  const bf = await data.collect({ plan: [{ ...entry, days: ['2026-11-26', '2026-11-27'] }], blindFrom: '2026-11-27', get: async u => mk(200, { events: [day(u.endsWith('20261126') ? 1 : 2, u.endsWith('20261126') ? '2026-11-26T20:00Z' : '2026-11-27T20:00Z', '3', '1')] }) })
  const b1 = bf.rows.find(r => r.espn_event_id === '1'), b2 = bf.rows.find(r => r.espn_event_id === '2')
  check('--blind-from: the day before it is read with its score, the day itself and later WITHOUT (null scores)', b1.home_score === 3 && b1.away_score === 1 && b2.home_score === null && b2.away_score === null, JSON.stringify([b1, b2]))
}

// ---- D. history, season, frozen, progress on the universe ----------------------------------------------------------------------------------------------------
const hist = await data.collectHistory({ get: fakeGet(U, { today: '2026-12-01' }) })
const histRows = hist.bundle.seasonRows
{
  const expectedBySeason = Object.fromEntries(data.HISTORY_SEASONS.map(s => [s, completedBefore(s).length]))
  check('history: four seasons keyed by label, each holding every event of its window (counts equal the universe\'s)', JSON.stringify(Object.keys(histRows)) === JSON.stringify(data.HISTORY_SEASONS) && data.HISTORY_SEASONS.every(s => histRows[s].length === expectedBySeason[s]), JSON.stringify(Object.fromEntries(data.HISTORY_SEASONS.map(s => [s, [histRows[s].length, expectedBySeason[s]]]))))
  const planned = data.HISTORY_SEASONS.reduce((n, s) => n + data.planFor({ season: s }).reduce((m, x) => m + x.days.length, 0), 0)
  check('history: every planned day is read once (4875: 1218 a season, one more main-slug day per slug in the leap-year season 2023-24), and no event id repeats', hist.bundle.counts.reads === planned && planned === 4875 && hist.bundle.counts.duplicateEventIds === 0, `${hist.bundle.counts.reads} of ${planned}`)
  check('history: a first qualifying round on June 27 lands in the season it opens, a final on June 10 in the season it ends (the June 14/15 boundary)',
    data.HISTORY_SEASONS.every(s => { const Y = Number(s.slice(0, 4)); const rows = histRows[s]; return rows.some(r => r.date === `${Y}-06-27`) && rows.some(r => r.date === `${Y + 1}-06-10` && r.sport === 'UEFA Champions League') }))
  check('history: every row of a season is dated inside that season\'s window, and the rows carry the rule\'s labels (qualifying ones too)', data.HISTORY_SEASONS.every(s => histRows[s].every(r => r.date >= data.windowsOf(s).season.from && r.date <= data.windowsOf(s).season.to)) && histRows['2025-26'].some(r => r.sport === 'UEFA Champions League Qualifying'))
  const hc = data.historyChecks(histRows)
  check('historyChecks passes on a well-formed history (the development season is 144 / 144 / 108, 36 clubs a competition, every club on N)', hc.ok, hc.checks.filter(c => !c.ok).map(c => `${c.name} ${c.detail}`).join(' | '))
  const without = f => { const c = structuredClone(histRows); c['2025-26'] = f(c['2025-26']); return data.historyChecks(c) }
  const mainLp = histRows['2025-26'].find(r => r.sport === 'UEFA Champions League' && r.phase === 'league-phase')
  const qRow = histRows['2025-26'].find(r => r.sport === 'UEFA Champions League Qualifying')
  check('historyChecks fails when the development season is 395, has a null score, a non-full-time status, or a duplicate league-phase event',
    !without(rs => rs.filter(r => r.espn_event_id !== mainLp.espn_event_id)).ok && !without(rs => rs.map(r => (r.espn_event_id === mainLp.espn_event_id ? { ...r, home_score: null } : r))).ok &&
    !without(rs => rs.map(r => (r.espn_event_id === mainLp.espn_event_id ? { ...r, status: 'STATUS_FINAL_AET' } : r))).ok && !without(rs => rs.concat([{ ...mainLp }])).ok)
  check('historyChecks fails on a row dated AFTER its season window and on one dated BEFORE it (a qualifying row, so no league-phase count moves: only the window can catch it)',
    !without(rs => rs.map(r => (r.espn_event_id === qRow.espn_event_id ? { ...r, date: '2026-07-01' } : r))).ok && !without(rs => rs.map(r => (r.espn_event_id === qRow.espn_event_id ? { ...r, date: '2025-06-01' } : r))).ok)
  check('historyChecks fails on an event id repeated INSIDE a season (a qualifying row, so no league-phase count moves)', !without(rs => rs.concat([{ ...qRow }])).ok)
  const dupAcross = structuredClone(histRows); dupAcross['2024-25'].push({ ...histRows['2025-26'].find(r => r.sport === 'UEFA Champions League Qualifying') })
  const noStart = structuredClone(histRows); noStart['2023-24'][0].start_time = null
  check('historyChecks fails on an event id in two seasons and on an unparseable start_time', !data.historyChecks(dupAcross).ok && !data.historyChecks(noStart).ok)
  const archive = histRows['2025-26'].filter(r => LABELS.includes(r.sport)).map(r => ({ sport: r.sport, espn_event_id: r.espn_event_id, home_score: r.home_score, away_score: r.away_score }))
  const ac = (f) => data.historyChecks(histRows, f(archive.map(r => ({ ...r }))))
  check('the archive cross-check passes on equal rows and fails on a missing id, an extra id and a changed score',
    ac(a => a).ok && !ac(a => a.slice(1)).ok && !ac(a => a.concat([{ sport: 'UEFA Europa League', espn_event_id: '1', home_score: 0, away_score: 0 }])).ok && !ac(a => { a[3].home_score += 1; return a }).ok)
}
const frozenRows = U.events.filter(e => e.date <= RULE.forward.frozenThrough && seasonOfDate(e.date) === '2026-27' && LABELS.includes(e.label)).map(e => ({ espn_event_id: e.id, home_score: e.hs, away_score: e.as, start_time: e.start }))
{
  const s = await data.collectSeason({ get: fakeGet(U, { today: '2026-12-01' }), through: RULE.forward.frozenThrough })
  const rows = s.bundle.rows
  check('season: 2026-27 up to the freeze holds 252 main-competition matches, the qualifying rows too, and nothing dated after the freeze', rows.filter(r => LABELS.includes(r.sport)).length === 252 && rows.some(r => r.sport.endsWith('Qualifying')) && rows.every(r => r.date <= RULE.forward.frozenThrough) && s.bundle.counts.nullScores === 0, JSON.stringify(s.bundle.counts.byLabel))
  check('frozen-check: the collected rows equal the frozen bundle as E4(f) reads it (252, ids, scores, start_time)', data.compareFrozen(rows, frozenRows).ok, JSON.stringify(data.compareFrozen(rows, frozenRows)))
  const cf = f => data.compareFrozen(rows, f(frozenRows.map(r => ({ ...r }))))
  check('compareFrozen fails for a missing id, an extra id, a home score, an away score and a start_time that differ',
    !cf(f => f.slice(1)).ok && !cf(f => f.concat([{ espn_event_id: '5', home_score: 0, away_score: 0, start_time: 'x' }])).ok && !cf(f => { f[0].home_score += 1; return f }).ok && !cf(f => { f[1].away_score += 1; return f }).ok && !cf(f => { f[2].start_time = f[2].start_time.replace('Z', ':00Z'); return f }).ok)
  const cfExtra = cf(f => f.slice(1)), cfMissing = cf(f => f.concat([{ espn_event_id: '5', home_score: 0, away_score: 0, start_time: 'x' }])), cfField = cf(f => { f[0].start_time = 'other'; return f })
  const sameSmaller = data.compareFrozen(rows.filter(r => r.espn_event_id !== frozenRows[0].espn_event_id), frozenRows.slice(1))
  check('compareFrozen fails on the COUNT alone (251 collected, 251 frozen, nothing missing, extra or different: the rule says 252)', sameSmaller.count === 251 && sameSmaller.missing.length === 0 && sameSmaller.extra.length === 0 && sameSmaller.mismatch.length === 0 && sameSmaller.ok === false, JSON.stringify(sameSmaller.count))
  check('compareFrozen names the cause: a collected match the frozen bundle lacks is `extra`, a frozen match not collected is `missing`, and a differing field is named in `mismatch`', cfExtra.extra.length === 1 && cfExtra.missing.length === 0 && cfMissing.missing.join() === '5' && cfMissing.extra.length === 0 && cfField.mismatch.length === 1 && /^start_time /.test(cfField.mismatch[0].why[0]) && cfField.missing.length === 0 && cfField.extra.length === 0, JSON.stringify([cfExtra.extra, cfMissing.missing, cfField.mismatch]))
  const bl = await data.collectSeason({ get: fakeGet(U, { today: '2026-12-01', trap: 'forward' }), through: '2027-01-31', blindFrom: RULE.forward.forwardFrom })
  check('--blind-from through the whole forward window never reads a forward outcome (the trap would throw) and leaves every forward row without a score',
    bl.bundle !== undefined && bl.bundle.rows.filter(r => r.date >= RULE.forward.forwardFrom).length > 0 && bl.bundle.rows.filter(r => r.date >= RULE.forward.forwardFrom).every(r => r.home_score === null && r.away_score === null) && bl.bundle.rows.filter(r => r.date < RULE.forward.forwardFrom).every(r => r.home_score !== null))
}
{
  const prog = (today, opts = {}) => data.progress({ get: fakeGet(U, { today: opts.fakeToday ?? today, trap: 'all', edit: opts.edit, log: opts.log }), today, through: opts.through ?? null })
  const before = await prog('2026-11-26')
  check('progress: before the forward window opens nothing is read and nothing is complete', before.complete === false && before.reads === 0 && before.stage === 'cheap', JSON.stringify(before))
  const log1 = []
  const mid = await prog('2026-12-13', { log: log1 })
  check('progress, cheap stage: only the forward days are read (17 days x 3 main slugs), counts are partial (18 / 18 / 18), not complete', mid.stage === 'cheap' && mid.reads === 51 && log1.length === 51 && mid.complete === false && LABELS.every(l => mid.forwardCompleted[l] === 18), JSON.stringify([mid.reads, mid.forwardCompleted, log1.length]))
  const end = await prog('2027-01-30')
  check('progress, full stage: every forward league-phase match completed and every club on N is COMPLETE', end.complete === true && end.stage === 'full' && end.leaguePhase.rows === 396 && end.leaguePhase.clubsNotOnN === 0 && end.badStatus === 0 && JSON.stringify(end.leaguePhaseForward) === JSON.stringify(RULE.forward.expectedForward), JSON.stringify([end.complete, end.stage, end.leaguePhase, end.leaguePhaseForward]))
  const oneMissing = (slug, day) => (evs, s, d) => (s === slug && d === day ? evs.slice(1) : evs)
  const postponed = await prog('2027-01-30', { edit: (evs, s, d) => (s === 'uefa.europa' && d === '2027-01-29' ? evs.map((e, i) => (i === 0 ? { ...e, date: '2099-01-01', start: '2099-01-01T20:00Z' } : e)) : evs), fakeToday: '2027-01-30' })
  check('progress: a forward match that was not played (one fewer completed) is NOT complete, at the cheap stage', (await prog('2027-01-30', { edit: oneMissing('uefa.europa', '2027-01-29') })).complete === false && (await prog('2027-01-30', { edit: oneMissing('uefa.europa', '2027-01-29') })).stage === 'cheap' && postponed.complete === false, JSON.stringify(postponed.forwardCompleted))
  const frozenGap = await prog('2027-01-30', { edit: oneMissing('uefa.champions', '2026-09-17') })
  check('progress: the forward counts are complete but a FROZEN-part match is missing: the full stage says NOT complete (395, not 396)', frozenGap.stage === 'full' && frozenGap.complete === false && frozenGap.leaguePhase.rows === 395, JSON.stringify([frozenGap.stage, frozenGap.complete, frozenGap.leaguePhase?.rows]))
  const aet = await prog('2027-01-30', { edit: (evs, s, d) => (s === 'uefa.champions' && d === '2027-01-21' ? evs.map((e, i) => (i === 0 ? { ...e, status: 'STATUS_FINAL_AET' } : e)) : evs) })
  check('progress: a league-phase match that did not end STATUS_FULL_TIME is NOT complete (E4(e) would stop on it)', aet.stage === 'full' && aet.complete === false && aet.badStatus === 1, JSON.stringify([aet.complete, aet.badStatus]))
  const look = await prog('2026-12-11', { through: '2027-02-01', fakeToday: '2026-12-11' })
  check('progress with a lookahead lists what is still scheduled (6 + 6 + 4 matchdays of 18, from 2026-12-12 to 2027-01-29)', look.remainingListed === 108 && look.lastRemainingDate === '2027-01-29' && look.firstRemainingDate === '2026-12-12', JSON.stringify([look.remainingListed, look.firstRemainingDate, look.lastRemainingDate]))
  check('progress with a lookahead counts COMPLETED and LISTED apart: 18 / 18 / 0 completed, 54 / 54 / 36 listed', look.forwardCompleted['UEFA Champions League'] === 18 && look.forwardCompleted['UEFA Europa League'] === 18 && look.forwardCompleted['UEFA Europa Conference League'] === 0 && LABELS.every(l => look.forwardListed[l] === RULE.forward.expectedForward[l]), JSON.stringify([look.forwardCompleted, look.forwardListed]))
  const playoff = (evs, slug, day) => (slug === 'uefa.champions' && day === '2027-02-18' ? [{ ...U.events[0], id: '777', slug, label: 'UEFA Champions League', date: day, start: `${day}T20:00Z`, phase: 'knockout-round-playoffs' }] : evs)
  const logLate = []
  const late = await prog('2027-03-01', { edit: playoff, log: logLate, fakeToday: '2027-03-01' })
  check('progress never reads past the forward horizon (2027-02-01): a knockout play-off dated 2027-02-18 neither is requested nor spoils the counts, on a run made a month late', late.complete === true && late.through === '2027-02-01' && !logLate.some(u => /dates=20270(2(0[2-9]|[1-3]\d)|3\d\d)/.test(u)) && logLate.every(u => !u.endsWith('20270218')), JSON.stringify([late.complete, late.through, logLate.length]))
  const logSeason = []
  const clipped = await data.collectSeason({ get: fakeGet(U, { today: '2027-03-01', log: logSeason, edit: playoff }), through: '2027-03-01' })
  check('collectSeason for the test season is clipped to the horizon too (the bundle says what it really covers), and a season that is not the test season is not clipped', clipped.bundle.through === '2027-02-01' && !logSeason.some(u => u.endsWith('20270218')) && !clipped.bundle.rows.some(r => r.espn_event_id === '777') && (await data.collectSeason({ get: fakeGet(U, { today: '2027-03-01' }), season: '2025-26', through: '2027-03-01' })).bundle.through === '2027-03-01')
  check('every progress result is outcome-blind: no forbidden key anywhere (and the check of that CAN fail)', [before, mid, end, postponed, frozenGap, aet, look].every(o => data.leakedKeys(o).length === 0) && data.leakedKeys({ ...end, winner: 1 }).length === 1)
}

// ---- D2. census and the command lines ---------------------------------------------------------------------------------------------------------------------
{
  const stray = (evs, slug, day) => (slug === 'uefa.champions_qual' && day === '2026-01-15' ? [{ ...U.events[0], id: '1', slug, label: 'UEFA Champions League Qualifying', date: day, start: `${day}T18:00Z`, phase: 'qualifying-round-1' }] : evs)
  const cen = await data.census({ plan: data.planFor({ season: '2025-26', full: true }), get: fakeGet(U, { today: '2026-12-01', trap: 'all', edit: stray }), season: '2025-26' })
  const total = Object.values(cen.perSlug).reduce((n, p) => n + p.listed, 0)
  check('census: counts per slug (listed, completed, by phase), reads every day of every slug, and finds the stray qualifying event OUTSIDE its window (1) and nothing else outside', cen.reads === 6 * 365 && total === completedBefore('2025-26').length + 1 && cen.perSlug['uefa.champions_qual'].outsideStandardWindow === 1 && Object.entries(cen.perSlug).filter(([k]) => k !== 'uefa.champions_qual').every(([, p]) => p.outsideStandardWindow === 0) && cen.perSlug['uefa.champions'].completed === cen.perSlug['uefa.champions'].listed, JSON.stringify([cen.reads, total, cen.perSlug['uefa.champions_qual']]))
  check('census reads no outcome (the trap on every event did not fire) and holds no forbidden key', data.leakedKeys(cen).length === 0)
  const clean = await data.census({ plan: data.planFor({ season: '2025-26', full: true }), get: fakeGet(U, { today: '2026-12-01' }), season: '2025-26' })
  check('census: with no stray event nothing is outside any standard window', Object.values(clean.perSlug).every(p => p.outsideStandardWindow === 0))
  // the command lines are driven IN PROCESS (the arguments are a parameter), with the console captured; only the entry-point guard and the exit status are checked through a real child process
  const capture = async fn => { const lg = console.log, er = console.error; let out = '', err = ''; console.log = (...x) => { out += x.join(' ') + '\n' }; console.error = (...x) => { err += x.join(' ') + '\n' }; try { const status = await fn(); return { status, stdout: out, stderr: err } } finally { console.log = lg; console.error = er } }
  const d = (...a) => capture(() => data.cli(a)), p = (...a) => capture(() => pipe.cli(a))
  const usage = [await d(), await d('--mode', 'history', '--out', 'x.json'), await d('--mode', 'season', '--through', 'soon', '--out', 'x.json'), await d('--mode', 'census'), await d('--mode', 'history', '--out', 'uefa-candidate-e-history-x.json', '--seasons', '2099-00'), await d('--mode', 'progress', '--today', 'today')]
  check('data CLI: no mode, a history out-path that is not named like a history bundle, a season with a bad through, a census with no range, an unknown season and a bad day all print usage and return 2 (nothing is read)', usage.every(r => r.status === 2) && /usage: node scripts\/uefa-candidate-e-data\.mjs/.test(usage[0].stderr), JSON.stringify(usage.map(r => r.status)))
  const entry = spawnSync(process.execPath, [fileURLToPath(new URL('uefa-candidate-e-data.mjs', here))], { encoding: 'utf8' }), entry2 = spawnSync(process.execPath, [fileURLToPath(new URL('uefa-candidate-e-pipeline.mjs', here)), 'state', '--today', '2026-12-01', '--outbox', os.tmpdir() + '/does-not-exist-uefa', '--no-git'], { encoding: 'utf8' })
  check('the two entry points run as commands: the data script with no arguments exits 2 with its usage, the pipeline script\'s state on an empty outbox exits 0 and prints JSON', entry.status === 2 && /usage:/.test(entry.stderr) && entry2.status === 0 && JSON.parse(entry2.stdout).decisionIfComplete === 'INERT', `${entry.status} ${entry2.status} ${entry2.stderr}`)
  const dir = fs.mkdtempSync(path.join(tmp, 'cli-'))
  const hf = path.join(dir, 'h.json'), ff = path.join(dir, 'f.json'), rf = path.join(dir, 'r.json'), of = path.join(dir, 'o.json')
  fs.writeFileSync(hf, JSON.stringify({ seasonRows: histRows }))
  const fwd = { rows: U.events.filter(e => seasonOfDate(e.date) === '2026-27').map(e => ({ sport: e.label, slug: e.slug, date: e.date, home: e.home, away: e.away, home_score: e.hs, away_score: e.as, start_time: e.start, espn_event_id: e.id, status: e.status })) }
  fs.writeFileSync(ff, JSON.stringify(fwd))
  const sc = evaluatePipeline({ seasonRows: pipe.combine({ seasonRows: histRows }, fwd).seasonRows, integrityOk: true })
  fs.writeFileSync(rf, JSON.stringify({ ruleBlockSha256: 'r', ...sc }))
  const rc = (await p('recompute', '--history', hf, '--forward', ff, '--result', rf, '--out', of))
  const rec = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : null
  check('pipeline CLI: recompute writes the record (agrees, the three input sha256), prints one line, exits 0; with a missing argument it exits 2 and writes nothing', rc.status === 0 && rec !== null && rec.agrees === true && rec.inputs.historySha256 === pipe.sha256(fs.readFileSync(hf)) && rec.inputs.forwardSha256 === pipe.sha256(fs.readFileSync(ff)) && rec.inputs.resultSha256 === pipe.sha256(fs.readFileSync(rf)) && /agrees=true/.test(rc.stdout) && (await p('recompute', '--history', hf)).status === 2, rc.stderr)
  const cf2 = path.join(dir, 'c.json'), bf = path.join(dir, 'b.json'), sf = path.join(dir, 's.json')
  const comb = await p('combine', '--history', hf, '--forward', ff, '--out', cf2), combBad = await p('combine', '--history', hf)
  const synReal = await p('synthesize', '--in', ff, '--out', sf)
  fs.writeFileSync(bf, JSON.stringify({ what: 'x', rows: [{ sport: 'UEFA Champions League', date: '2026-12-10', espn_event_id: '9', home_score: null, away_score: null, completed: false }] }))
  const synBlind = await p('synthesize', '--in', bf, '--out', sf)
  check('pipeline CLI: combine writes the season-keyed file the independent scorer reads and exits 2 on a missing argument; synthesize refuses a bundle with a real forward score (status 1, the reason on stderr) and writes a flagged file for a blind one',
    comb.status === 0 && Object.keys(JSON.parse(fs.readFileSync(cf2, 'utf8')).seasonRows).length === 5 && combBad.status === 2 && synReal.status === 1 && /REFUSED/.test(synReal.stderr) && synBlind.status === 0 && JSON.parse(fs.readFileSync(sf, 'utf8')).rehearsal === true, JSON.stringify([comb.status, combBad.status, synReal.status, synBlind.status]))
  const log = path.join(dir, 'l.txt'); fs.writeFileSync(log, 'FAIL  E4(f) x (count=1)\nz=1 n=2\nVERDICT: STOPPED AT E4\n')
  check('pipeline CLI: stop-record writes the text, and refuses a malformed stamp (exit 2)', (await p('stop-record', '--log', log, '--out', path.join(dir, 'stop.txt'), '--checkout', 'abc', '--stamp', '20270130T062312Z')).status === 0 && /FAIL  E4\(f\)/.test(fs.readFileSync(path.join(dir, 'stop.txt'), 'utf8')) && (await p('stop-record', '--log', log, '--out', path.join(dir, 'stop2.txt'), '--checkout', 'abc', '--stamp', 'now')).status === 2)
  const ob = path.join(dir, 'outbox'); fs.mkdirSync(ob)
  const goh = path.join(dir, 'gh.txt')
  const sres = (await p('state', '--today', '2026-12-01', '--outbox', ob, '--no-git', '--github-output', goh))
  fs.writeFileSync(path.join(ob, pipe.RESULT_FILE), '{}'); fs.writeFileSync(path.join(ob, pipe.FORWARD_FILE), '{}')
  const sres2 = await p('state', '--today', '2026-12-01', '--outbox', ob, '--no-git', '--github-output', path.join(dir, 'gh2.txt'))
  fs.rmSync(path.join(ob, pipe.RESULT_FILE)); fs.rmSync(path.join(ob, pipe.FORWARD_FILE))
  check('pipeline CLI: state with an empty outbox exits 0, prints the JSON, and appends history=, stops=, repairs=, verdict_committed=, decision_if_complete=INERT to the GitHub output file; a bad date exits 2', sres.status === 0 && /decision_if_complete=INERT/.test(fs.readFileSync(goh, 'utf8')) && /^history=$/m.test(fs.readFileSync(goh, 'utf8')) && /^stops=0$/m.test(fs.readFileSync(goh, 'utf8')) && /^verdict_committed=false$/m.test(fs.readFileSync(goh, 'utf8')) && /^recompute_needed=false$/m.test(fs.readFileSync(goh, 'utf8')) && /^recompute_needed=true$/m.test(fs.readFileSync(path.join(dir, 'gh2.txt'), 'utf8')) && (await p('state', '--today', 'x')).status === 2, sres.stderr + sres2.stderr)
  fs.writeFileSync(path.join(ob, 'uefa-candidate-e-history-a.json'), 'x'); fs.writeFileSync(path.join(ob, 'uefa-candidate-e-history-b.json'), 'x')
  const ambig = await p('state', '--today', '2026-12-01', '--outbox', ob, '--no-git')
  check('pipeline CLI: state with an ambiguous history exits 1 and says so on stderr', ambig.status === 1 && /more than one history bundle/.test(ambig.stderr))
}

// ---- E. the pipeline's file steps ---------------------------------------------------------------------------------------------------------------------------
const goodHistory = JSON.stringify({ schema: 'uefa-candidate-e-history-v1', seasonRows: histRows })
const goodSha = pipe.sha256(Buffer.from(goodHistory))
const mkOutbox = (name, files) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(d, f), body); return d }
const HNAME = 'uefa-candidate-e-history-2026-11-30.json'
const pinsGood = () => ({ bundleSha256: goodSha, bytes: goodHistory.length, scoringSha256: 'a'.repeat(64) })
{
  const st = (files, today = '2026-12-01', pins = pinsGood) => pipe.stateOf({ today, outbox: mkOutbox(`o${Math.random().toString(36).slice(2)}`, files), pins })
  const e0 = st({})
  check('state: no history bundle -> not ready, and the rule\'s function says INERT', e0.history === '' && e0.historyCount === 0 && e0.decisionIfComplete === 'INERT' && e0.ok === true)
  const e1 = st({ [HNAME]: goodHistory })
  check('state: one valid history bundle (its sha256 is the one its commit recorded) -> ready, the pinned scoring sha256 is read from that commit, and a complete forward bundle would mean RUN', e1.history.endsWith(HNAME) && e1.scoringSha256 === 'a'.repeat(64) && e1.decisionIfComplete === 'RUN' && e1.ok, JSON.stringify(e1))
  check('state: a committed result -> DONE', st({ [HNAME]: goodHistory, [pipe.RESULT_FILE]: '{}' }).decisionIfComplete === 'DONE')
  const stop = (n) => `forecast-candidate-e-uefa-stop-2027010${n}T062312Z.txt`, rep = (n) => `forecast-candidate-e-uefa-repair-2027010${n}T090000Z.txt`
  check('state: one stop and no repair -> WAIT; stop and repair -> RUN; three stops with two repairs -> NO VERDICT; the stamped names are the ones that count',
    st({ [HNAME]: goodHistory, [stop(1)]: 'x' }).decisionIfComplete === 'WAIT' && st({ [HNAME]: goodHistory, [stop(1)]: 'x', [rep(2)]: 'y' }).decisionIfComplete === 'RUN' &&
    st({ [HNAME]: goodHistory, [stop(1)]: 'x', [stop(2)]: 'x', [stop(3)]: 'x', [rep(1)]: 'y', [rep(2)]: 'y' }).decisionIfComplete === 'NO VERDICT' &&
    st({ [HNAME]: goodHistory, 'forecast-candidate-e-uefa-stop-notes.txt': 'x', 'forecast-candidate-e-uefa-stop-20270101T062312.txt': 'x' }).stops === 0 && st({ [HNAME]: goodHistory, [stop(1)]: 'x', [rep(1)]: 'y' }).repairs === 1)
  check('state: after the deadline 2027-02-15 the rule says NO VERDICT; on the deadline day it does not', st({ [HNAME]: goodHistory }, '2027-02-16').decisionIfComplete === 'NO VERDICT' && st({ [HNAME]: goodHistory }, '2027-02-15').decisionIfComplete === 'RUN')
  const catchUp = st({ [HNAME]: goodHistory, [pipe.RESULT_FILE]: '{}', [pipe.FORWARD_FILE]: '{}' })
  check('state: a committed verdict and forward bundle without a recomputation record means the catch-up is NEEDED; with the record, or with no forward bundle, or with no verdict, it is not', catchUp.recomputeNeeded === true && st({ [HNAME]: goodHistory, [pipe.RESULT_FILE]: '{}', [pipe.FORWARD_FILE]: '{}', [pipe.RECOMPUTE_FILE]: '{}' }).recomputeNeeded === false && st({ [HNAME]: goodHistory, [pipe.RESULT_FILE]: '{}' }).recomputeNeeded === false && st({ [HNAME]: goodHistory, [pipe.FORWARD_FILE]: '{}' }).recomputeNeeded === false && e1.recomputeNeeded === false)
  const amb = st({ [HNAME]: goodHistory, 'uefa-candidate-e-history-2026-12-02.json': goodHistory })
  check('state: two history bundles is an error naming both, and the history is NOT ready', !amb.ok && amb.history === '' && amb.historyCount === 2 && /more than one history bundle/.test(amb.errors.join()))
  const tampered = st({ [HNAME]: goodHistory.replace('"schema"', '"schema "') })
  check('state: a history whose sha256 is not the one its commit recorded is an error, and not ready', !tampered.ok && tampered.history === '' && /is not the one its commit recorded/.test(tampered.errors.join()))
  const noBundlePin = st({ [HNAME]: goodHistory }, '2026-12-01', () => ({ bundleSha256: null, bytes: null, scoringSha256: 'a'.repeat(64) })), noScoringPin = st({ [HNAME]: goodHistory }, '2026-12-01', () => ({ bundleSha256: goodSha, bytes: 1, scoringSha256: null }))
  check('state: a commit that records no bundle sha256 is an error that says so, and one that records no scoring sha256 is an error that says so', !noBundlePin.ok && /does not record 'bundle sha256/.test(noBundlePin.errors.join()) && !/is not the one its commit recorded/.test(noBundlePin.errors.join()) && !noScoringPin.ok && /does not record 'scoring sha256/.test(noScoringPin.errors.join()), JSON.stringify([noBundlePin.errors, noScoringPin.errors]))
  const broken = structuredClone(histRows)
  const gone = broken['2025-26'].find(r => r.sport === 'UEFA Champions League' && r.phase === 'league-phase')
  broken['2025-26'] = broken['2025-26'].filter(r => r.espn_event_id !== gone.espn_event_id)
  const brokenText = JSON.stringify({ seasonRows: broken })
  check('state: a history that fails its own checks (the development season is 395) is an error even when its sha256 matches', !st({ [HNAME]: brokenText }, '2026-12-01', () => ({ bundleSha256: pipe.sha256(Buffer.from(brokenText)), bytes: 1, scoringSha256: 'a'.repeat(64) })).ok)
  check('state: a history file that is not JSON, or lacks a season, is an error', !st({ [HNAME]: 'not json' }, '2026-12-01', () => ({ bundleSha256: pipe.sha256(Buffer.from('not json')), bytes: 1, scoringSha256: 'a'.repeat(64) })).ok && !st({ [HNAME]: '{"seasonRows":{}}' }, '2026-12-01', () => ({ bundleSha256: pipe.sha256(Buffer.from('{"seasonRows":{}}')), bytes: 1, scoringSha256: 'a'.repeat(64) })).ok)
  const msg = `data: x\n\nbundle sha256: ${'b'.repeat(64)} 1234 bytes outbox/${HNAME}\ncollector sha256: ${'c'.repeat(64)} scripts/x.mjs\nscoring sha256: ${'d'.repeat(64)}\ncheckout: abc\n`
  const p = pipe.pinsOf(`outbox/${HNAME}`, { git: () => msg })
  check('pinsOf reads the bundle sha256, its bytes and the scoring sha256 from the commit message that added the file, and only for THAT path', p.bundleSha256 === 'b'.repeat(64) && p.bytes === 1234 && p.scoringSha256 === 'd'.repeat(64) && pipe.pinsOf('outbox/other.json', { git: () => msg }).bundleSha256 === null && pipe.pinsOf(`outbox/${HNAME}`, { git: () => { throw new Error('x') } }).bundleSha256 === null)
}
{
  const forward = { rows: U.events.filter(e => seasonOfDate(e.date) === '2026-27').map(e => ({ sport: e.label, slug: e.slug, date: e.date, home: e.home, away: e.away, home_score: e.hs, away_score: e.as, start_time: e.start, espn_event_id: e.id, status: e.status })) }
  const c = pipe.combine({ seasonRows: histRows }, forward)
  check('combine: the history\'s seasons plus the forward rows as the test season (what the runner builds in memory), and the forward file REPLACES any 2026-27 in the history',
    Object.keys(c.seasonRows).join() === [...data.HISTORY_SEASONS, '2026-27'].join() && c.seasonRows['2026-27'].length === forward.rows.length && pipe.combine({ seasonRows: { ...histRows, '2026-27': [{ x: 1 }] } }, forward).seasonRows['2026-27'].length === forward.rows.length)
  const out = evaluatePipeline({ seasonRows: c.seasonRows, integrityOk: true })
  const result = JSON.parse(JSON.stringify({ ruleBlockSha256: 'r', ...out }))
  check('the pinned scorer scores the universe\'s 144 forward matches (a sanity base for the recomputation checks)', out.stats.n === 144 && typeof out.verdict === 'string', out.verdict)
  const rec = pipe.recompute(c, result)
  check('recompute: the independent implementation agrees with the pinned scorer on the universe (verdict, n, constants, z, the three fold z, slope, SE)', rec.agrees === true && rec.compared.folds.length === 3 && rec.compared.folds.every(f => f.equal), JSON.stringify(rec.compared))
  const tweak = f => { const r = JSON.parse(JSON.stringify(result)); f(r); return pipe.recompute(c, r).agrees }
  check('recompute: a changed verdict, n, constant, z, fold z, slope or slope SE is NOT agreement (each on its own)',
    !tweak(r => { r.verdict = r.verdict === 'BUILD' ? 'DO NOT BUILD' : 'BUILD' }) && !tweak(r => { r.stats.n += 1 }) && !tweak(r => { r.constants.home += 0.01 }) && !tweak(r => { r.constants.share += 0.01 }) && !tweak(r => { r.stats.z += 1e-6 }) &&
    !tweak(r => { r.stats.folds[1].z += 1e-6 }) && !tweak(r => { r.stats.slope += 1e-6 }) && !tweak(r => { r.stats.slopeSE += 1e-6 }) && !tweak(r => { r.stats.folds[2].name = 'x' }) && !tweak(r => { r.stats.folds = r.stats.folds.slice(0, 2) }))
  check('recompute: a difference inside the rule\'s tolerance (1e-9) still agrees', tweak(r => { r.stats.z += 1e-12; r.stats.slope += 1e-12 }))
  const nul = JSON.parse(JSON.stringify(result)); nul.stats.slope = null; nul.stats.slopeSE = null
  check('recompute: a result with a null slope against a finite independent slope is NOT agreement (null is not close to everything)', pipe.recompute(c, nul).agrees === false)

  // synthesize: the rehearsal's way
  const blind = { what: 'x', rows: [
    { sport: 'UEFA Champions League', date: '2026-11-25', espn_event_id: '1', home_score: 2, away_score: 1, status: 'STATUS_FULL_TIME' },
    { sport: 'UEFA Champions League', date: '2026-11-27', espn_event_id: '2', home_score: null, away_score: null, status: 'STATUS_SCHEDULED', completed: false },
    { sport: 'UEFA Europa League', date: '2027-01-29', espn_event_id: '3', home_score: null, away_score: null, status: 'STATUS_SCHEDULED', completed: false },
    { sport: 'UEFA Champions League Qualifying', date: '2026-08-10', espn_event_id: '4', home_score: 1, away_score: 0, status: 'STATUS_FULL_TIME' }] }
  const s1 = pipe.synthesize(blind), s2 = pipe.synthesize(blind), s3 = pipe.synthesize(blind, { seed: 5 })
  check('synthesize: forward-dated main rows get seeded scores in 0..5, STATUS_FULL_TIME, synthetic: true and no `completed`; the bundle says rehearsal: true', s1.rehearsal === true && s1.syntheticRows === 2 && s1.rows.filter(r => r.synthetic === true).length === 2 && s1.rows.filter(r => r.synthetic).every(r => Number.isInteger(r.home_score) && r.home_score >= 0 && r.home_score <= 5 && Number.isInteger(r.away_score) && r.away_score <= 5 && r.status === 'STATUS_FULL_TIME' && !('completed' in r)) && /REHEARSAL, NOT A RESULT/.test(s1.what))
  const many = { what: 'x', rows: Array.from({ length: 60 }, (_, i) => ({ sport: 'UEFA Champions League', date: '2026-12-10', espn_event_id: String(1000 + i), home_score: null, away_score: null, status: 'STATUS_SCHEDULED', completed: false })) }
  const m1 = pipe.synthesize(many, { seed: 1 }), m1b = pipe.synthesize(many, { seed: 1 }), m2 = pipe.synthesize(many, { seed: 2 })
  check('synthesize: rows before the forward date and the qualifying rows are untouched; the same seed gives the same file, another seed another (60 rows), and the scores vary', JSON.stringify(s1.rows[0]) === JSON.stringify(blind.rows[0]) && JSON.stringify(s1.rows[3]) === JSON.stringify(blind.rows[3]) && JSON.stringify(s1) === JSON.stringify(s2) && JSON.stringify(m1) === JSON.stringify(m1b) && JSON.stringify(m1.rows) !== JSON.stringify(m2.rows) && new Set(m1.rows.map(r => r.home_score)).size >= 3 && s3.rehearsal === true)
  check('synthesize REFUSES a forward-dated row that already carries a real score', (() => { try { pipe.synthesize({ rows: [{ ...blind.rows[1], home_score: 1, away_score: 0 }] }); return false } catch (e) { return /REFUSED/.test(String(e.message)) } })() && (() => { try { pipe.synthesize({ rows: [{ ...blind.rows[1], home_score: 0, away_score: null }] }); return false } catch { return true } })())
  const sl = `PASS  E4(a) x\nz=-1.23 n=144 slope=1 SE=0.2\nFAIL  E4(f) frozen (count=251 missing=1 extra=0 mismatch=0)\nVERDICT: STOPPED AT E4\nsome other line with 0.5`
  const sr = pipe.stopRecord({ log: sl, checkout: 'abc123', stamp: '20270130T062312Z' })
  check('stop-record: the check lines and the verdict line only; a z/n line and any other line are left out; the checkout and stamp and the repair instruction are in', /PASS  E4\(a\) x/.test(sr) && /FAIL  E4\(f\)/.test(sr) && /VERDICT: STOPPED AT E4/.test(sr) && !/z=-1\.23/.test(sr) && !/some other line/.test(sr) && /abc123/.test(sr) && /20270130T062312Z/.test(sr) && /repair record/.test(sr))

  // the rehearsal end to end, in process: blind season -> synthetic scores -> E4 -> the pinned scorer -> the independent recomputation
  const bl = await data.collectSeason({ get: fakeGet(U, { today: '2026-12-01', trap: 'forward' }), through: '2027-01-31', blindFrom: RULE.forward.forwardFrom })
  const hybrid = pipe.synthesize(bl.bundle)
  const e4 = checkForwardBundleIntegrity(hybrid.rows, { frozenRows })
  check('rehearsal in process: the hybrid (real frozen part, scheduled forward part with synthetic scores) passes E4 (396 league-phase, 54 / 54 / 36 forward, 36 clubs on N, frozen equal)', e4.ok, JSON.stringify(e4.checks.filter(x => !x.ok)))
  const hyb = evaluatePipeline({ seasonRows: pipe.combine({ seasonRows: histRows }, hybrid).seasonRows, integrityOk: true })
  const hybRes = JSON.parse(JSON.stringify({ ruleBlockSha256: 'r', ...hyb }))
  check('rehearsal in process: the pinned scorer scores it (n 144) and the independent recomputation agrees', hyb.scored === true && hyb.stats.n === 144 && pipe.recompute(pipe.combine({ seasonRows: histRows }, hybrid), hybRes).agrees === true)
  const tampered = pipe.tamperFrozen(hybrid)
  const changedRows = tampered.rows.filter((r, i) => JSON.stringify(r) !== JSON.stringify(hybrid.rows[i]))
  const beforeRow = hybrid.rows.find(r => r.espn_event_id === tampered.tamperedFrozen)
  check('tamperFrozen changes exactly ONE row, a frozen league-phase main-competition match (its home score +1) and nothing else; the bundle names it, says TAMPERED and still says rehearsal', changedRows.length === 1 && changedRows[0].espn_event_id === tampered.tamperedFrozen && changedRows[0].date <= RULE.forward.frozenThrough && LABELS.includes(changedRows[0].sport) && changedRows[0].home_score === beforeRow.home_score + 1 && changedRows[0].away_score === beforeRow.away_score && /TAMPERED/.test(tampered.what) && tampered.rehearsal === true && tampered.rows.length === hybrid.rows.length, JSON.stringify(changedRows.length))
  const intNo = checkForwardBundleIntegrity(tampered.rows), intWith = checkForwardBundleIntegrity(tampered.rows, { frozenRows })
  check('the stop scenario is the one case the gate cannot see: integrity WITHOUT the frozen comparison still passes (so the gate says RUN), and WITH it exactly ONE check fails and it is E4(f)', intNo.ok === true && intWith.ok === false && intWith.checks.filter(c => !c.ok).length === 1 && /E4\(f\)/.test(intWith.checks.find(c => !c.ok).name), JSON.stringify(intWith.checks.filter(c => !c.ok)))
  const refuses = f => { try { f(); return false } catch (e) { return /REFUSED/.test(String(e.message)) } }
  check('tamperFrozen REFUSES a bundle that does not say rehearsal: true (a real forward bundle looks like that), null, and a rehearsal bundle with no frozen league-phase row', refuses(() => pipe.tamperFrozen({ rows: hybrid.rows })) && refuses(() => pipe.tamperFrozen({ ...hybrid, rehearsal: false })) && refuses(() => pipe.tamperFrozen(null)) && refuses(() => pipe.tamperFrozen({ ...hybrid, rows: hybrid.rows.filter(r => r.date >= RULE.forward.forwardFrom) })))
  {
    const dirT = fs.mkdtempSync(path.join(tmp, 'tf-'))
    const lg = console.log, er = console.error
    const cli = argv => { let out = '', err = ''; console.log = (...x) => { out += x.join(' ') + '\n' }; console.error = (...x) => { err += x.join(' ') + '\n' }; try { return { status: pipe.cli(argv), stdout: out, stderr: err } } finally { console.log = lg; console.error = er } }
    const hy = path.join(dirT, 'hy.json'), ty = path.join(dirT, 'ty.json'), realish = path.join(dirT, 'real.json'), ty2 = path.join(dirT, 'ty2.json')
    fs.writeFileSync(hy, JSON.stringify(hybrid)); fs.writeFileSync(realish, JSON.stringify({ rows: hybrid.rows }))
    const okRun = cli(['tamper-frozen', '--in', hy, '--out', ty]), noRehearsal = cli(['tamper-frozen', '--in', realish, '--out', ty2]), noArgs = cli(['tamper-frozen', '--in', hy])
    check('pipeline CLI: tamper-frozen writes the tampered rehearsal bundle and says which frozen event; it refuses a bundle without rehearsal: true (status 1, REFUSED, nothing written); a missing argument is status 2', okRun.status === 0 && JSON.parse(fs.readFileSync(ty, 'utf8')).tamperedFrozen === tampered.tamperedFrozen && /STOP SCENARIO/.test(okRun.stdout) && noRehearsal.status === 1 && /REFUSED/.test(noRehearsal.stderr) && !fs.existsSync(ty2) && noArgs.status === 2, JSON.stringify([okRun.status, noRehearsal.status, noArgs.status]))
  }
  const short = { ...hybrid, rows: hybrid.rows.filter(r => r.espn_event_id !== hybrid.rows.find(x => x.date >= RULE.forward.forwardFrom && LABELS.includes(x.sport)).espn_event_id) }
  check('rehearsal in process: a forward bundle one match short is STOPPED AT E4, not scored', !checkForwardBundleIntegrity(short.rows, { frozenRows }).ok && evaluatePipeline({ seasonRows: {}, integrityOk: false }).scored === false)
}

// ---- F. the workflows ---------------------------------------------------------------------------------------------------------------------------------------------
const jobsOf = text => {
  const lines = text.split('\n')
  const start = lines.findIndex(l => /^jobs:\s*$/.test(l))
  const jobs = {}
  let cur = null
  for (const line of lines.slice(start + 1)) {
    const h = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line)
    if (h) { cur = h[1]; jobs[cur] = [] } else if (cur) jobs[cur].push(line)
  }
  return Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.join('\n')]))
}
const stepsOf = jobText => jobText.split(/\n(?= {6}- )/)
const code = text => text.split('\n').filter(l => !/^\s*#/.test(l)).join('\n')
/** The YAML mistake a text reader cannot see and GitHub rejects the whole file for: a plain (unquoted) scalar that holds `: ` or ` #` (found 2026-11-30 in two step names of the pipeline: "mapping values are not allowed here"),
 *  and a tab. Lines inside a block scalar (`run: |`) are skipped. This is not a YAML parser: it is the one mistake this file's own authoring made. */
const yamlProblems = text => {
  const bad = []
  let block = null
  text.split('\n').forEach((l, i) => {
    if (l.includes('\t')) bad.push(`line ${i + 1}: a tab`)
    if (block !== null) { if (l.trim() === '' || l.length - l.trimStart().length > block) return; block = null }
    if (/^\s*#/.test(l) || l.trim() === '') return
    const m = /^(\s*)(- )?([A-Za-z0-9_.-]+):(\s+(.*))?$/.exec(l)
    if (!m) return
    const val = (m[5] ?? '').trim()
    if (/^[|>][+-]?\d*$/.test(val)) { block = m[1].length + (m[2] ? 2 : 0); return }
    if (val === '' || /^['"{\[&*!%@`]/.test(val)) return
    if (val.includes(': ') || val.includes(' #') || val.endsWith(':')) bad.push(`line ${i + 1}: a plain scalar holds ': ' or ' #': ${l.trim().slice(0, 80)}`)
  })
  return bad
}
{
  const pl = code(workflow('uefa-candidate-e-pipeline.yml'))
  const jobs = jobsOf(pl)
  check('pipeline: it is a reusable workflow only (workflow_call, a boolean `rehearsal` defaulting to false) and nothing triggers it but a caller', /^on:\n {2}workflow_call:/m.test(pl) && !/^ {2}(push|schedule|workflow_dispatch|pull_request):/m.test(pl) && /rehearsal:\n {8}description:.*\n {8}type: boolean\n {8}required: false\n {8}default: false/.test(pl))
  check('pipeline: the jobs are gate, score, commit, recompute, record, in that order of need', Object.keys(jobs).join() === 'gate,score,commit,recompute,record' && /needs: gate/.test(jobs.score) && /needs: \[gate, score\]/.test(jobs.commit) && /needs: \[gate, score, commit\]/.test(jobs.recompute) && /needs: \[score, commit, recompute\]/.test(jobs.record))
  check('pipeline: the score job runs only when the gate says RUN AND the event is the schedule or a rehearsal (a manual dispatch of the gate never scores)', /if: \$\{\{ needs\.gate\.outputs\.decision == 'RUN' && \(github\.event_name == 'schedule' \|\| inputs\.rehearsal\) \}\}/.test(jobs.score))
  check('pipeline: only a scheduled run collects the forward bundle with scores (the real path), and a rehearsal collects blind and synthesizes', /Collect the forward bundle, with scores[\s\S]*?if: \$\{\{ !inputs\.rehearsal && github\.event_name == 'schedule' && steps\.progress\.outputs\.complete == 'true' \}\}/.test(jobs.gate) && /--blind-from 2026-11-27/.test(jobs.gate) && /uefa-candidate-e-pipeline\.mjs synthesize/.test(jobs.gate))
  check('pipeline: the forward collection is reached only after an outcome-blind progress says complete, and progress runs only when the rule\'s function says RUN if complete', /id: progress\n\s+if: \$\{\{ !inputs\.rehearsal && steps\.state\.outputs\.decision_if_complete == 'RUN' \}\}/.test(jobs.gate) && /uefa-candidate-e-data\.mjs --mode progress/.test(jobs.gate))
  check('pipeline: the gate step passes the history, the forward bundle, the stops and the repairs to the runner\'s gate (the wiring that was missing), and a rehearsal passes 0 and 0',
    /--mode gate --today "\$TODAY" --stops "\$STOPS" --repairs "\$REPAIRS"/.test(jobs.gate) && /ARGS\+=\(--history "\$HISTORY"\)/.test(jobs.gate) && /ARGS\+=\(--forward "\$RUNNER_TEMP\/forward\.json"\)/.test(jobs.gate) && /STOPS: \$\{\{ inputs\.rehearsal && '0' \|\| steps\.state\.outputs\.stops \}\}/.test(jobs.gate) && /REPAIRS: \$\{\{ inputs\.rehearsal && '0' \|\| steps\.state\.outputs\.repairs \}\}/.test(jobs.gate))
  check('pipeline: the score step passes the pinned scoring sha256 from the history\'s commit, and tells a stop (STOPPED AT E4) from a crash (neither a result nor a stop fails the job)', /--scoring-sha256 "\$PINNED"/.test(jobs.score) && /grep -q '\^VERDICT: STOPPED AT E4\$'/.test(jobs.score) && /a crash, not a verdict/.test(jobs.score) && /stop-record/.test(jobs.score))
  check('pipeline: the recompute job also runs as a CATCH-UP (a verdict committed by an earlier run whose recomputation failed): on a scheduled run only, never in a rehearsal, with always() so the skipped score and commit jobs do not skip it, and its artifact downloads only when this run scored',
    /always\(\) && \(\(needs\.score\.outputs\.outcome == 'scored' && needs\.commit\.result == 'success'\) \|\| \(needs\.gate\.outputs\.recompute_needed == 'true' && github\.event_name == 'schedule' && !inputs\.rehearsal\)\)/.test(jobs.recompute) && /recompute_needed: \$\{\{ steps\.state\.outputs\.recompute_needed \}\}/.test(jobs.gate) &&
    (jobs.recompute.match(/if: \$\{\{ needs\.score\.outputs\.outcome == 'scored' \}\}/g) ?? []).length === 2 && /if \[ "\$OUTCOME" = "scored" \]; then\n\s+cmp "\$FWD"/.test(jobs.recompute) && /if: \$\{\{ always\(\) && needs\.recompute\.result == 'success' \}\}/.test(jobs.record))
  const perm = j => (/permissions:\n\s+contents: (read|write)/.exec(jobs[j]) ?? [])[1] ?? 'none'
  check('pipeline: gate, score and recompute hold contents: read, commit and record hold contents: write, and nothing else is granted', perm('gate') === 'none' && perm('score') === 'read' && perm('recompute') === 'read' && perm('commit') === 'write' && perm('record') === 'write' && /^permissions:\n {2}contents: read$/m.test(pl) && !/(actions|id-token|pull-requests|packages|issues): write/.test(pl))
  check('pipeline: no repository script runs with the write credential (the commit and record jobs have no node, npm or scripts/ invocation)', ['commit', 'record'].every(j => !/\bnode\b|\bnpm\b|scripts\//.test(jobs[j])) && ['gate', 'score', 'recompute'].every(j => !/git push/.test(jobs[j])))
  const pushSteps = Object.entries(jobs).flatMap(([j, t]) => stepsOf(t).filter(s => /git push/.test(s)).map(s => ({ j, s })))
  check('pipeline: every step that can push to main first branches on REHEARSAL and pushes --dry-run there, as the real loop does (pull --rebase first); the real push comes after that branch', pushSteps.length === 2 && pushSteps.every(({ s }) => { const dry = s.indexOf('git push --dry-run origin HEAD:main'); const real = s.indexOf('git push origin HEAD:main'); return dry > 0 && real > dry && /if \[ "\$REHEARSAL" = "true" \]; then\n\s+(PUSHED=no\n\s+)?for i in 1 2 3 4; do\n\s+if git pull --rebase origin main && git push --dry-run origin HEAD:main; then/.test(s) && /REHEARSAL: \$\{\{ inputs\.rehearsal \}\}/.test(s) }), `${pushSteps.length} push steps`)
  // Found 2026-12-03: a rehearsal's bare `git push --dry-run` was rejected (non-fast-forward) after three commits landed on main during the run. The rehearsal must take the real loop's sequence; --dry-run is the ONLY difference.
  check('pipeline: in both jobs that push, the rehearsal\'s loop condition is the real loop\'s condition with --dry-run as the only difference (the same `git pull --rebase origin main` first)', pushSteps.length === 2 && pushSteps.every(({ s }) => { const c = s.match(/if git pull --rebase origin main && git push (?:--dry-run )?origin HEAD:main; then/g) ?? []; return c.length === 2 && c[0].includes('--dry-run') && !c[1].includes('--dry-run') && c[0].replace(' --dry-run', '') === c[1] }))
  check('pipeline: a rehearsal says in the step summary, BEFORE the scorer\'s log, that its verdict is not a result', /if \[ "\$REHEARSAL" = "true" \]; then echo "### REHEARSAL, NOT A RESULT: the forward scores of this run are SYNTHETIC/.test(jobs.score) && jobs.score.indexOf('REHEARSAL, NOT A RESULT') < jobs.score.indexOf('cat "$RUNNER_TEMP/score/score.log"') && /REHEARSAL: \$\{\{ inputs\.rehearsal \}\}/.test(jobs.score))
  check('pipeline: the verdict is committed once (the commit step refuses an existing forward bundle or result) and the recomputation record the same', /already exists: a verdict is committed once/.test(jobs.commit) && /\[ ! -e "\$REC" \]/.test(jobs.record))
  check('pipeline: the record job\'s push-retry loop is followed by a check that the push LANDED (a loop whose last command is a sleep exits 0 when every attempt failed), and the commit job\'s loop fails the step after four attempts',
    /done\n\s+git fetch -q origin main\n\s+git merge-base --is-ancestor HEAD origin\/main \|\| \{ echo "FAIL: push did not land after retries"; exit 1; \}/.test(jobs.record) && /echo "push failed after 4 attempts"\n\s+exit 1/.test(jobs.commit))
  check('pipeline: the run fails when the independent implementation disagrees, after the record is committed', /jq -e '\.agrees == true' "\$REC"/.test(jobs.record) && jobs.record.indexOf('git commit') < jobs.record.indexOf("jq -e '.agrees == true'"))
  check('pipeline: the recompute job reads the COMMITTED files on a real run (checkout of the pushed commit, and cmp against the scored artifacts)', /ref: \$\{\{ needs\.commit\.outputs\.sha \|\| github\.sha \}\}/.test(jobs.recompute) && /cmp "\$FWD" "\$RUNNER_TEMP\/in\/forward\.json"/.test(jobs.recompute) && /cmp "\$RES" "\$RUNNER_TEMP\/score\/result\.json"/.test(jobs.recompute))
  check('pipeline: the commit message of the scored commit carries the forward bundle sha256, the result sha256, the history sha256, the scoring sha256, the RULE block sha256 and the checkout', ['bundle sha256:', 'result sha256:', 'history sha256:', 'scoring sha256:', 'RULE block sha256:', 'checkout:'].every(k => jobs.commit.includes(`echo "${k}`)))
  check('pipeline: the real result path is written only by the commit job (and read by the recompute job); the pipeline never names another repository path for it', (pl.match(/forecast-candidate-e-uefa-result-2026-11-29\.json/g) ?? []).length >= 2 && !/\bsecrets\./.test(pl))

  const tamperSteps = stepsOf(jobs.gate).filter(s => s.includes('tamper-frozen'))
  check('pipeline: a `scenario` input (string, default empty), and the tamper is reached ONLY inside the rehearsal-only collection step, after the scenario was validated (normal, stop or empty) and after the synthetic scores were given, and only when the scenario is stop',
    /scenario:\n {8}description: .*\n {8}type: string\n {8}required: false\n {8}default: ''/.test(pl) && (pl.match(/tamper-frozen/g) ?? []).length === 1 && tamperSteps.length === 1 && /if: \$\{\{ inputs\.rehearsal \}\}/.test(tamperSteps[0]) &&
    /case "\$SCENARIO" in ''\|normal\|stop\) ;; \*\) echo "unknown scenario '\$SCENARIO' \(normal or stop\)"; exit 1 ;; esac/.test(tamperSteps[0]) &&
    /if \[ "\$SCENARIO" = "stop" \]; then\n\s+node scripts\/uefa-candidate-e-pipeline\.mjs tamper-frozen --in "\$RUNNER_TEMP\/forward\.json" --out "\$RUNNER_TEMP\/forward-tampered\.json"[^\n]*\n\s+mv "\$RUNNER_TEMP\/forward-tampered\.json" "\$RUNNER_TEMP\/forward\.json"\n\s+fi/.test(tamperSteps[0]) &&
    tamperSteps[0].indexOf('synthesize') < tamperSteps[0].indexOf('tamper-frozen') && tamperSteps[0].indexOf('case "$SCENARIO"') < tamperSteps[0].indexOf('synthesize') && /SCENARIO: \$\{\{ inputs\.scenario \}\}/.test(tamperSteps[0]))
  check('pipeline: a rehearsal that does not reach RUN FAILS the run (it would rehearse nothing), placed after the gate and before the hand-off; the commit job fails a rehearsal whose score job did not end the way its scenario says (scored for normal, stopped for stop) and prints the stop record',
    /name: A rehearsal must reach RUN[^\n]*\n\s+if: \$\{\{ inputs\.rehearsal \}\}[\s\S]*?\[ "\$DECISION" = "RUN" \] \|\| \{[^\n]*exit 1; \}/.test(jobs.gate) && jobs.gate.indexOf('A rehearsal must reach RUN') > jobs.gate.indexOf('id: decide') && jobs.gate.indexOf('A rehearsal must reach RUN') < jobs.gate.indexOf('Hand the forward bundle') &&
    /EXPECT=scored\n\s+if \[ "\$SCENARIO" = "stop" \]; then EXPECT=stopped; fi\n\s+\[ "\$OUTCOME" = "\$EXPECT" \] \|\| \{[^\n]*exit 1; \}/.test(jobs.commit) && /SCENARIO: \$\{\{ inputs\.scenario \}\}/.test(jobs.commit) && /cp "\$RUNNER_TEMP\/score\/stop\.txt" "\$STOP"\n\s+cat "\$STOP"\n\s+git add "\$STOP"/.test(jobs.commit))
  check('exactly two steps read the scenario (the rehearsal-only collection step and the commit job\'s expectation), and the gate caller never mentions one (a scheduled run or a dispatch of the gate cannot ask for a tamper)', (pl.match(/inputs\.scenario/g) ?? []).length === 2 && !/scenario/i.test(code(workflow('uefa-candidate-e-gate.yml'))))
  const all4 = ['uefa-candidate-e-pipeline.yml', 'uefa-candidate-e-gate.yml', 'uefa-candidate-e-rehearsal.yml', 'uefa-candidate-e-data.yml']
  check('the four workflows have no YAML plain scalar holding ": " or " #" and no tab (GitHub would reject the whole file), and the lint CAN fire (negative control)',
    all4.every(f => yamlProblems(workflow(f)).length === 0) && yamlProblems('a:\n  - name: State (the files: history)\n').length === 1 && yamlProblems('a: b # c\n').length === 1 && yamlProblems('a:\n\tb: c\n').length >= 1 && yamlProblems("a:\n  - name: 'quoted: ok'\n  - run: |\n      echo x: y\n").length === 0, all4.map(f => `${f}: ${yamlProblems(workflow(f)).join('; ')}`).join(' | '))
  const gt = code(workflow('uefa-candidate-e-gate.yml')), rh = code(workflow('uefa-candidate-e-rehearsal.yml'))
  check('gate: the schedule (twice a day) and a manual dispatch, calling the pipeline with rehearsal: false; the caller grants contents: write for the commit jobs', /schedule:\n\s+- cron: '23 6 \* \* \*'\n\s+- cron: '47 18 \* \* \*'/.test(gt) && /workflow_dispatch:/.test(gt) && /uses: \.\/\.github\/workflows\/uefa-candidate-e-pipeline\.yml\n\s+with:\n\s+rehearsal: false/.test(gt) && /^permissions:\n {2}contents: write$/m.test(gt))
  check('rehearsal: a manual dispatch only (no schedule, no push trigger) with ONE choice input, scenario (normal or stop, default normal), calling the pipeline with rehearsal: true and passing the scenario on', /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}scenario:\n(?: {8}.*\n)*? {8}default: normal\n {8}type: choice\n {8}options:\n {10}- normal\n {10}- stop\n/m.test(rh) && !/schedule:|push:|pull_request:/.test(rh) && /rehearsal: true\n\s+scenario: \$\{\{ inputs\.scenario \}\}/.test(rh) && !/rehearsal: false/.test(rh) && (rh.match(/inputs:/g) ?? []).length === 1)
  check('gate and rehearsal share one concurrency group with the pipeline, so two runs never commit at once', /group: uefa-candidate-e-pipeline/.test(gt) && /group: uefa-candidate-e-pipeline/.test(rh))
  const dt = code(workflow('uefa-candidate-e-data.yml')), dj = jobsOf(dt)
  check('data: dispatch only; collect holds no write credential and the commit job holds it and runs no repository script', /^on:\n {2}workflow_dispatch:/m.test(dt) && !/schedule:|push:/.test(dt) && /^permissions:\n {2}contents: read$/m.test(dt) && /permissions:\n\s+contents: write/.test(dj.commit) && !/\bnode\b|\bnpm\b|\bbash scripts\/|\.\/scripts\//.test(dj.commit))
  check('data: the history commit records the bundle sha256 line the gate reads back, the collector\'s and the scorer\'s sha256, and the modes are exactly census, history, frozen-check, progress', /echo "bundle sha256: \$\(sha256sum "\$DEST"/.test(dj.commit) && /echo "scoring sha256: \$\(sha256sum scripts\/uefa-candidate-e-score\.mjs/.test(dj.commit) && /echo "collector sha256:/.test(dj.commit) && ['census', 'history', 'frozen-check', 'progress'].every(m => dj.collect.includes(`"$MODE" = "${m}"`)))
  check('data: the history is collected with the archive cross-check and refuses an existing path', /--archive outbox\/forecast-uefa-data-2025-26-2026-11-27\.json/.test(dj.collect) && /already exists/.test(dj.collect))
  const skip = '[skip' + ' ci]', skip2 = '[ci' + ' skip]'
  check('no workflow of these four carries the CI skip directive anywhere, comments included (it would suppress the very runs that deliver the evidence)', ['uefa-candidate-e-pipeline.yml', 'uefa-candidate-e-gate.yml', 'uefa-candidate-e-rehearsal.yml', 'uefa-candidate-e-data.yml'].every(f => { const t = workflow(f).toLowerCase(); return !t.includes(skip) && !t.includes(skip2) && !/\[(skip|no) (ci|actions)\]|\[actions skip\]/.test(t) }))
  check('the old manual-dispatch rule holds in text: the gate file says a dispatch never scores, and its dispatch cannot reach the collection or score steps (they are conditioned on the schedule event)', /never scores/.test(workflow('uefa-candidate-e-gate.yml')) && /github\.event_name == 'schedule'/.test(jobs.gate) && /github\.event_name == 'schedule'/.test(jobs.score))
}

// ---- G. the rehearsal's push, EXECUTED ------------------------------------------------------------------------------------------------------------------------------
// Found 2026-12-03 (the normal-scenario re-run, run 47161628469): the rehearsal's bare `git push --dry-run origin HEAD:main` was REJECTED as non-fast-forward, because three commits landed on main during the ~9 minutes between the run's
// checkout and its commit job. The real push loop runs `git pull --rebase origin main` first and would have survived. The first rehearsal and the stop-scenario run passed only because main did not move during them (n = 2, a race).
// The two rehearsal pushes (the commit job's and the record job's) are cut out of the workflow's OWN text and run under bash against a local bare repository that moves, so the text that failed on a runner is the text executed here; the
// old bare text is the negative control (it must fail on a moved origin, or this section could not have caught the defect). Nothing here touches GitHub or the tracked tree: origin is a bare repository under the check's temp directory,
// git reads no user or system configuration, and `sleep` is a no-op on the PATH so the retries cost nothing.
{
  const pl = code(workflow('uefa-candidate-e-pipeline.yml'))
  const jobs = jobsOf(pl)
  const scriptOf = step => { const m = /\n( +)run: \|\n([\s\S]*)$/.exec(step); if (m === null) throw new Error('a push step with no run block'); return m[2].split('\n').map(l => l.slice(m[1].length + 2)).join('\n') }
  const COMMIT = 'git commit -q -F "$RUNNER_TEMP/msg.txt"\n'
  const tailOf = j => { const s = scriptOf(stepsOf(jobs[j]).find(t => /git push/.test(t))); const i = s.indexOf(COMMIT); if (i < 0) throw new Error(`${j}: no git commit line`); return s.slice(i + COMMIT.length) }
  const commitTail = tailOf('commit')
  const recordTail = tailOf('record').split("jq -e '.agrees")[0]
  // The text of the commit job's rehearsal branch BEFORE the fix (a bare dry-run push), kept as the negative control.
  const OLD_BARE = 'if [ "$REHEARSAL" = "true" ]; then\n  git push --dry-run origin HEAD:main\n  echo "sha=" >> "$GITHUB_OUTPUT"\n  exit 0\nfi\n'
  const env0 = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'check', GIT_AUTHOR_EMAIL: 'check@example.invalid', GIT_COMMITTER_NAME: 'check', GIT_COMMITTER_EMAIL: 'check@example.invalid', GIT_TERMINAL_PROMPT: '0' }
  const run = (cmd, args, cwd, env = env0) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env }); if (r.error) throw r.error; return r }
  const git = (cwd, ...args) => { const r = run('git', args, cwd); if (r.status !== 0) throw new Error(`git ${args.join(' ')} -> ${r.status}: ${r.stderr}`); return r.stdout.trim() }
  const fx = fs.mkdtempSync(path.join(tmp, 'push-'))
  const origin = path.join(fx, 'origin.git'), seed = path.join(fx, 'seed')
  git(fx, 'init', '-q', '--bare', '-b', 'main', origin)
  git(fx, 'clone', '-q', origin, seed)
  git(seed, 'checkout', '-q', '-B', 'main')
  fs.writeFileSync(path.join(seed, 'base.txt'), 'base\n'); git(seed, 'add', 'base.txt'); git(seed, 'commit', '-q', '-m', 'base'); git(seed, 'push', '-q', 'origin', 'main')
  const bin = path.join(fx, 'bin'); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  let n = 0
  /** A runner's checkout with its rehearsal commit, optionally with main moving after the checkout (as on 2026-12-03), a detached HEAD (the record job checks out a SHA), or an unreachable origin. */
  const tryPush = (tail, { moved = false, unreachable = false, detached = false } = {}) => {
    const dir = path.join(fx, `runner-${++n}`)
    git(fx, 'clone', '-q', origin, dir)
    if (detached) git(dir, 'checkout', '-q', '--detach')
    // Each scenario must be independent of the damage an earlier one did (a mutant that really pushes leaves its commit on origin): unique file names, a recursive mkdir, and the seed is reset to origin before it moves main.
    fs.mkdirSync(path.join(dir, 'outbox'), { recursive: true }); fs.writeFileSync(path.join(dir, 'outbox', `rehearsal-${n}.txt`), 'x\n'); git(dir, 'add', `outbox/rehearsal-${n}.txt`); git(dir, 'commit', '-q', '-m', `rehearsal commit ${n}`)
    if (moved) { git(seed, 'fetch', '-q', 'origin'); git(seed, 'reset', '-q', '--hard', 'origin/main'); git(seed, 'commit', '-q', '--allow-empty', '-m', `main moved ${n}`); git(seed, 'push', '-q', 'origin', 'main') }
    if (unreachable) git(dir, 'remote', 'set-url', 'origin', path.join(fx, 'does-not-exist.git'))
    const outFile = path.join(fx, `github-output-${n}.txt`)
    const r = run('bash', ['--noprofile', '--norc', '-c', `set -euo pipefail\n${tail}`], dir, { ...env0, PATH: `${bin}${path.delimiter}${process.env.PATH}`, REHEARSAL: 'true', GITHUB_OUTPUT: outFile })
    return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, output: fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '', subjects: git(origin, 'log', '--format=%s', 'main').split('\n') }
  }
  const landed = r => r.subjects.some(s => s.startsWith('rehearsal commit'))
  const oldUnmoved = tryPush(OLD_BARE), oldMoved = tryPush(OLD_BARE, { moved: true })
  check('push (executed): the negative control: the OLD bare dry-run push passes when main has not moved and is REJECTED when main moved after the checkout (the 2026-12-03 failure, reproduced here)',
    oldUnmoved.status === 0 && oldMoved.status !== 0 && /rejected/.test(oldMoved.out), `unmoved exit ${oldUnmoved.status}, moved exit ${oldMoved.status}`)
  const cMoved = tryPush(commitTail, { moved: true })
  check('push (executed): the commit job\'s rehearsal push SURVIVES main moving during the run (pull --rebase, then a dry-run push), writes an empty sha=, and lands nothing on origin',
    cMoved.status === 0 && /^sha=$/m.test(cMoved.output) && !landed(cMoved) && cMoved.subjects[0].startsWith('main moved'), `exit ${cMoved.status}, origin tip "${cMoved.subjects[0]}"`)
  const cUnmoved = tryPush(commitTail)
  check('push (executed): the commit job\'s rehearsal push also passes when main has not moved, and lands nothing on origin', cUnmoved.status === 0 && /^sha=$/m.test(cUnmoved.output) && !landed(cUnmoved), `exit ${cUnmoved.status}`)
  const rMoved = tryPush(recordTail, { moved: true, detached: true })
  check('push (executed): the record job\'s rehearsal push SURVIVES main moving, from a detached HEAD (it checks out a SHA), and lands nothing on origin', rMoved.status === 0 && !landed(rMoved) && rMoved.subjects[0].startsWith('main moved'), `exit ${rMoved.status}, origin tip "${rMoved.subjects[0]}"`)
  const cDown = tryPush(commitTail, { unreachable: true }), rDown = tryPush(recordTail, { unreachable: true, detached: true })
  check('push (executed): a rehearsal push that cannot reach origin FAILS the step with the rehearsal\'s own message in both jobs (a loop that ends quietly, or falls through to the real push loop, would go green having rehearsed nothing)',
    cDown.status !== 0 && /rehearsal push \(a dry run\) failed after 4 attempts/.test(cDown.out) && rDown.status !== 0 && /rehearsal push \(a dry run\) failed after 4 attempts/.test(rDown.out), `commit exit ${cDown.status}, record exit ${rDown.status}`)
}

} catch (e) {
  // A crash must read as a FAILED check, never as a silent exit: the mutation harness counts FAIL lines.
  check('the check ran to its end without throwing', false, String(e && e.stack ? e.stack : e).split('\n').slice(0, 6).join(' | '))
}

finish(summarize())
