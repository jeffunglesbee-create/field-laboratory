#!/usr/bin/env node
// player-rows-daily-check.mjs: does every match in the relay's store have its player rows? Player plan step 3 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md):
// "Safeguards: a daily check fails when a finished match has no player rows, so a key that stops working or a stalled pass shows up the next day."
//
// It reads ONE public route of the relay, GET /quality/player-rows (field-relay-nba CONTRACTS.md, "GET /quality/player-rows"), and nothing else: no secret, no write.
// The answer has two halves. `table` is the relay's D1 table read at the time of the request. `lane` is the record the relay's hourly pass left: when it ran, what its
// two halves did, and every stored match without rows with its state and its reason.
//
// WHAT TURNS IT RED
//   1. The route does not answer, or not in the contracted shape. NOT VERIFIED is red: a check that could not look has not seen green.
//   2. The hourly pass is stalled: no record, or a record older than LANE_MAX_AGE_MS (three hours; the pass runs every hour).
//   3. The pass reported an error, could not read its record of tries, or failed to write a match.
//   4. The provider refused the last pass outright (401, 402, 403, 429): the key or the rate.
//   5. A stored match is still WAITING (for its full-time copy, its files or its rows) more than GRACE_MS (24 hours) after the store last wrote it: it has no player
//      rows and NO RECORDED REASON. These are listed.
//   6. In a competition, fewer than 95% of stored matches have player rows. The plan's bar, so the matches that do carry a recorded reason cannot pile up unseen.
//
// WHICH MATCHES COUNT. Every match in the relay's store for 11 competitions. The relay stores a match while it is in play (field-relay-nba src/bsd-finalize.js, its
// header), so a stored match is one that kicked off, and a day later it is counted as finished whether or not the relay holds its full-time copy. That is on purpose.
// The relay's finishing pass is what marks a match finished; it uses the same provider key as the player pass, and nothing else watches it. A check that counted
// only marked matches would stay green while a dead key kept every new match from being marked, which is the failure the plan's sentence names.
//   waiting (no recorded reason): for the full-time copy, for the files, for the rows. Left out of rule 6's count for 24 hours, then red under rule 5. `stored` is the
//     time of the store's last write to the match, and each try of the finishing pass is such a write, so a pass that is alive keeps a waiting match young.
//   recorded reason: no full-time copy after 8 asks, files refused three times, rows refused by the definition. Listed, never red one by one, counted against the 95%.
//
// WHAT A GREEN RUN DOES NOT SAY (its first line carries the numbers). It covers the matches in the relay's store for 11 competitions. Stored matches outside them
// (the World Cup folder) are counted by the relay as `outside` and not judged. A match the store never captured is not in any count. It judges the relay's own
// record of its pass; it does not read the provider.
//
// Usage:  node scripts/player-rows-daily-check.mjs [--list]                 the live relay; --list prints every match without rows
//         node scripts/player-rows-daily-check.mjs --answer-file <path> [--now <ISO>] [--list]     a saved answer (the output says it is not a live read)
//         node scripts/player-rows-daily-check.mjs --self-test            the rules on made-up answers, and the exit codes through child processes
//         node scripts/player-rows-daily-check.mjs --mutate               each rule broken on purpose in a temporary copy; every break must turn --self-test red
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const ROUTE = '/quality/player-rows'
const COMPETITIONS = ['bundesliga', 'conference', 'eflchamp', 'eflcup', 'epl', 'europa', 'laliga', 'ligue1', 'mls', 'seriea', 'ucl']
const LANE_MAX_AGE_MS = 3 * 3_600_000
const CLOCK_SLACK_MS = 600_000
const GRACE_MS = 24 * 3_600_000
const BAR_PERCENT = 95
// the relay's states for a stored match without rows, and the count each one is kept under in its record
const STATE_FIELD = { 'refused': 'refused', 'waiting-rows': 'waitingRows', 'given-up': 'givenUp', 'waiting-files': 'waitingFiles', 'no-full-time': 'noFullTime', 'waiting-full-time': 'waitingFullTime' }
// a waiting match has no recorded reason yet; the other three states carry one
const WAITING = ['waiting-full-time', 'waiting-files', 'waiting-rows']
const COUNT_FIELDS = ['stored', 'final', 'filed', 'rows', 'stale', ...Object.values(STATE_FIELD)]
const TABLE_FIELDS = ['matches', 'withRows', 'refused', 'playerRows', 'otherDefinition']
const SHOWN = 12

const isCount = v => typeof v === 'number' && Number.isInteger(v) && v >= 0
const hours = ms => (ms / 3_600_000).toFixed(1)

/** Everything this check says about one answer of the route. `red` empty is a pass. `rows` is one line per competition, `rest` every stored match without rows. */
function judge(answer, now) {
  const red = [], notes = [], rows = [], rest = []
  const done = extra => ({ red, notes, rows, rest, at: null, outside: null, stored: 0, counted: 0, withRows: 0, young: 0, ...extra })
  if (!answer || typeof answer !== 'object' || answer.ok !== true) { red.push(`the route did not answer ok: true (${JSON.stringify(answer ?? null).slice(0, 160)})`); return done() }
  if (typeof answer.definition !== 'string' || !answer.definition) red.push('the answer names no definition')
  const t = answer.table
  if (!t || typeof t !== 'object' || !TABLE_FIELDS.every(k => isCount(t[k]))) { red.push("the answer's table counts are not whole numbers"); return done() }
  const lane = answer.lane
  const at = lane && typeof lane === 'object' ? Date.parse(lane.at) : NaN
  if (!Number.isFinite(at)) { red.push(`the hourly pass has left no readable record${lane && lane.error ? ` (${lane.error})` : ''}`); return done() }
  if (now - at > LANE_MAX_AGE_MS) red.push(`the hourly pass is stalled: its last record is of ${lane.at}, ${hours(now - at)} hours ago (limit ${hours(LANE_MAX_AGE_MS)})`)
  if (at - now > CLOCK_SLACK_MS) red.push(`the hourly pass's record is dated ${lane.at}, after this check's clock`)
  if (lane.error) red.push(`the hourly pass reported an error: ${lane.error}`)
  const f = lane.files, r = lane.rows
  if (!f || typeof f !== 'object') red.push('the hourly pass left no result for its files half')
  else {
    if (f.error) red.push(`the files half reported an error: ${f.error}`)
    if (f.ledger !== 'ok') red.push(`the files half could not read its record of tries (${f.ledger})`)
    if (f.ended === 'provider-stop') red.push(`the provider refused the last pass with status ${f.stopped}: the key or the rate`)
    else if (f.ended) notes.push(`the files half ended its last pass early: ${f.ended}`)
  }
  if (!r || typeof r !== 'object') red.push('the hourly pass left no result for its rows half')
  else {
    if (r.error) red.push(`the rows half reported an error: ${r.error}`)
    if (r.failed !== 0) red.push(`the rows half failed to write ${r.failed} match(es) in its last pass`)
  }
  const comps = lane.competitions, list = lane.withoutRows
  if (!comps || typeof comps !== 'object' || !Array.isArray(list)) { red.push("the hourly pass's record has no per-competition counts or no list of matches without rows"); return done({ at: lane.at }) }
  const served = Object.keys(comps).sort()
  if (served.join() !== COMPETITIONS.join()) red.push(`the record's competitions are not the ${COMPETITIONS.length} this check knows: ${served.join(', ') || 'none'}`)
  const stray = list.filter(m => !m || !served.includes(m.competition) || !Object.hasOwn(STATE_FIELD, m.state))
  if (stray.length) red.push(`the record lists ${stray.length} match(es) under a competition or a state this check does not know (first: ${JSON.stringify(stray[0]).slice(0, 120)})`)
  const overdue = []
  const sum = { stored: 0, counted: 0, withRows: 0, young: 0 }
  for (const slug of served) {
    const c = comps[slug]
    if (!c || typeof c !== 'object' || !COUNT_FIELDS.every(k => isCount(c[k]))) { red.push(`${slug}: the record's counts are not whole numbers`); continue }
    const mine = list.filter(m => m && m.competition === slug)
    for (const [state, field] of Object.entries(STATE_FIELD)) {
      const listed = mine.filter(m => m.state === state).length
      if (listed !== c[field]) red.push(`${slug}: the record counts ${c[field]} ${state} and lists ${listed}`)
    }
    const without = Object.values(STATE_FIELD).reduce((n, field) => n + c[field], 0)
    if (c.rows + without !== c.stored) { red.push(`${slug}: the record's counts do not add up: ${c.rows} with rows and ${without} without are not its ${c.stored} stored matches`); continue }
    let young = 0
    for (const m of mine) {
      rest.push(m)
      if (!WAITING.includes(m.state)) continue
      const stored = Date.parse(m.stored)
      if (Number.isFinite(stored) && now - stored <= GRACE_MS) young++
      else overdue.push(m)
    }
    const withRows = c.rows
    const counted = c.stored - young
    const under = counted > 0 && withRows * 100 < BAR_PERCENT * counted
    if (under) red.push(`${slug}: ${withRows} of ${counted} stored matches have player rows (${(100 * withRows / counted).toFixed(1)}%), under ${BAR_PERCENT}%`)
    rows.push({ slug, stored: c.stored, counted, withRows, young, under, noFullTime: c.noFullTime, givenUp: c.givenUp, refused: c.refused, waitingFullTime: c.waitingFullTime, waitingFiles: c.waitingFiles, waitingRows: c.waitingRows, stale: c.stale })
    sum.stored += c.stored; sum.counted += counted; sum.withRows += withRows; sum.young += young
  }
  if (overdue.length) {
    const shown = overdue.slice(0, SHOWN).map(m => `${m.competition}/${m.id} (${m.state}, stored ${m.stored ?? 'at an unknown time'})`).join('; ')
    red.push(`${overdue.length} stored match(es) have no player rows and no recorded reason more than ${hours(GRACE_MS)} hours after the store last wrote them: ${shown}${overdue.length > SHOWN ? `; and ${overdue.length - SHOWN} more (--list)` : ''}`)
  }
  if (t.otherDefinition > 0) notes.push(`${t.otherDefinition} match(es) in the table were written under another definition and wait to be written again`)
  return done({ at: lane.at, outside: lane.outside ?? null, ...sum, overdue: overdue.length, table: { matches: t.matches, withRows: t.withRows, refused: t.refused, playerRows: t.playerRows } })
}

/** The printed result. Its first line carries the verdict and what was covered (a PASS whose denominator is invisible is a claim about everything). */
function render(v, { source, now, list }) {
  const out = []
  const verdict = v.red.length === 0 ? 'PASS' : 'FAIL'
  out.push(`player-rows-daily-check ${verdict} at ${new Date(now).toISOString()} (${source}): ${v.withRows} of ${v.counted} stored matches have player rows, in ${COMPETITIONS.length} competitions; not counted yet: ${v.young} stored under 24 hours ago and still waiting; not judged: ${v.outside ?? 'an unknown number of'} stored matches outside those competitions; in no count: a match the store never captured`)
  if (v.at) out.push(`the relay's hourly record is of ${v.at}${v.table ? `; its table holds ${v.table.matches} matches now: ${v.table.withRows} with rows (${v.table.playerRows} player rows), ${v.table.refused} refused` : ''}`)
  if (v.rows.length) {
    out.push('                                                  with a recorded reason        waiting')
    out.push('competition   stored counted with-rows   share  no-full-time given-up refused  full-time files  rows under-24h')
    for (const r of v.rows) {
      const share = r.counted > 0 ? `${(100 * r.withRows / r.counted).toFixed(1)}%` : 'n/a'
      out.push(`${r.slug.padEnd(12)} ${String(r.stored).padStart(7)} ${String(r.counted).padStart(7)} ${String(r.withRows).padStart(9)} ${share.padStart(7)} ${String(r.noFullTime).padStart(13)} ${String(r.givenUp).padStart(8)} ${String(r.refused).padStart(7)} ${String(r.waitingFullTime).padStart(10)} ${String(r.waitingFiles).padStart(5)} ${String(r.waitingRows).padStart(5)} ${String(r.young).padStart(9)}${r.under ? '   UNDER' : ''}`)
    }
  }
  const reasons = new Map()
  for (const m of v.rest) if (!WAITING.includes(m.state)) reasons.set(`${m.state}: ${m.reason ?? 'no reason recorded'}`, (reasons.get(`${m.state}: ${m.reason ?? 'no reason recorded'}`) ?? 0) + 1)
  if (reasons.size) {
    out.push('stored matches without rows that carry a recorded reason:')
    for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) out.push(`  ${String(n).padStart(5)}  ${reason}`)
  }
  if (list && v.rest.length) {
    out.push(`every stored match without rows (${v.rest.length}):`)
    for (const m of v.rest) out.push(`  ${m.competition}/${m.id}  ${m.state}  stored ${m.stored ?? 'unknown'}  ${m.reason ?? ''}`.trimEnd())
  }
  for (const n of v.notes) out.push(`note: ${n}`)
  for (const f of v.red) out.push(`FAIL ${f}`)
  return out.join('\n')
}

/** The relay's answer, or the reason there is none. RELAY_BASE may point only at this machine (the self-test's stand-in). */
async function ask() {
  const base = process.env.RELAY_BASE || RELAY
  if (base !== RELAY && !/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return { error: `RELAY_BASE may only be a stand-in on this machine, not ${base}` }
  let res
  try { res = await fetch(base + ROUTE, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) }) } catch (e) { return { error: `the relay did not answer (${e.message})` } }
  const text = await res.text()
  if (res.status !== 200) return { error: `the relay answered ${res.status}: ${text.slice(0, 200)}` }
  try { return { answer: JSON.parse(text), source: `live read of ${base}${ROUTE}` } } catch { return { error: `the relay's answer is not JSON: ${text.slice(0, 120)}` } }
}

async function main(args) {
  const value = name => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1] }
  const file = value('--answer-file'), nowArg = value('--now')
  let got, now = Date.now()
  if (file) {
    if (nowArg !== null) { now = Date.parse(nowArg); if (!Number.isFinite(now)) { console.log(`player-rows-daily-check NOT VERIFIED: --now is not a time (${nowArg})`); return 1 } }
    try { got = { answer: JSON.parse(fs.readFileSync(file, 'utf8')), source: `a saved answer, ${path.basename(file)}, NOT a live read` } } catch (e) { got = { error: `the saved answer could not be read (${e.message})` } }
  } else if (nowArg !== null) got = { error: '--now is only for a saved answer; a live read uses the clock' }
  else got = await ask()
  if (got.error) { console.log(`player-rows-daily-check NOT VERIFIED: ${got.error}`); return 1 }
  const v = judge(got.answer, now)
  console.log(render(v, { source: got.source, now, list: args.includes('--list') }))
  return v.red.length === 0 ? 0 : 1
}

// ---- everything below is the test of what is above: --mutate changes one thing ABOVE this line at a time ----------------------------------------------------------

const NOW = Date.parse('2027-01-02T13:20:00Z')
const ago = h => new Date(NOW - h * 3_600_000).toISOString()

/** A made-up answer. `comps` gives, per competition, how many stored matches have rows and which matches do not: [state, hours since the store last wrote it, reason]. */
function made({ at = ago(0.5), comps = {}, files = {}, rows = {}, lane = {}, table = {}, top = {} } = {}) {
  const competitions = {}, withoutRows = []
  let id = 1000, withRowsAll = 0
  for (const slug of COMPETITIONS) {
    const spec = comps[slug] ?? { rows: 20 }
    const c = { stored: 0, final: 0, filed: 0, rows: spec.rows ?? 0, stale: 0, refused: 0, waitingRows: 0, givenUp: 0, waitingFiles: 0, noFullTime: 0, waitingFullTime: 0 }
    c.stored = c.final = c.filed = c.rows
    withRowsAll += c.rows
    for (const [state, h, reason] of spec.without ?? []) {
      c.stored++
      if (state !== 'no-full-time' && state !== 'waiting-full-time') c.final++
      c[STATE_FIELD[state]]++
      withoutRows.push({ competition: slug, id: String(id++), state, reason: reason ?? null, stored: h === null ? null : ago(h) })
    }
    competitions[slug] = c
  }
  return {
    ok: true, definition: 'made-up-1', coverage: 'made up',
    table: { matches: withRowsAll, withRows: withRowsAll, refused: 0, playerRows: withRowsAll * 30, otherDefinition: 0, competitions: {}, refusedMatches: [], ...table },
    lane: { lane: 'players', at, definition: 'made-up-1', outside: 49, orphans: 0,
      files: { lane: 'player-files', ended: null, stopped: null, ledger: 'ok', error: null, ...files },
      rows: { lane: 'player-rows', failed: 0, error: null, ...rows },
      competitions, withoutRows, error: null, ...lane },
    ...top,
  }
}

function run(args, env = {}) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [SELF, ...args], { env: { ...process.env, ...env } })
    let out = ''
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { out += d })
    child.on('close', code => resolve({ code, out }))
  })
}

async function selfTest() {
  let failed = 0, n = 0
  const check = (label, ok, detail = '') => { n++; if (!ok) { failed++; console.log(`FAIL ${label}${detail ? `: ${detail}` : ''}`) } else console.log(`ok   ${label}`) }
  // a case that throws is a failed case, named, and the cases after it still run
  const reds = a => { try { return judge(a, NOW).red } catch (e) { return [`threw: ${e.message}`, 'threw'] } }
  const redIs = (label, a, re, count = 1) => { const r = reds(a); check(label, r.length === count && re.test(r.join('\n')), JSON.stringify(r).slice(0, 300)) }
  const clean = (label, a) => { const r = reds(a); check(label, r.length === 0, JSON.stringify(r).slice(0, 300)) }

  clean('every stored match has rows: clean', made())
  const healthy = judge(made(), NOW)
  check('the counts behind a clean verdict are the made-up ones', healthy.counted === 220 && healthy.withRows === 220 && healthy.stored === 220 && healthy.young === 0 && healthy.outside === 49 && healthy.rows.length === 11)

  // the answer's shape
  redIs('ok is not true', { ...made(), ok: false }, /did not answer ok: true/)
  redIs('an error answer', { ok: false, error: 'query_failed' }, /did not answer ok: true/)
  redIs('nothing at all', null, /did not answer ok: true/)
  redIs('no definition named', made({ top: { definition: '' } }), /names no definition/)
  redIs('a table count served as text', made({ table: { withRows: '220' } }), /table counts are not whole numbers/)
  redIs('no table', made({ top: { table: null } }), /table counts are not whole numbers/)

  // the hourly pass is there, recent and well
  redIs('no record of the hourly pass', made({ top: { lane: null } }), /left no readable record/)
  redIs('a record that did not decode', made({ top: { lane: { error: 'the lane record did not decode' } } }), /left no readable record \(the lane record did not decode\)/)
  clean('a record exactly three hours old is not stalled', made({ at: ago(3) }))
  redIs('a record three hours and one minute old is stalled', made({ at: ago(3 + 1 / 60) }), /stalled: its last record is of .* 3\.0 hours ago/)
  clean('a record nine minutes ahead of this clock is tolerated', made({ at: ago(-0.15) }))
  redIs('a record dated an hour ahead', made({ at: ago(-1) }), /after this check's clock/)
  redIs('the pass reported an error', made({ lane: { error: 'list: boom' } }), /reported an error: list: boom/)
  redIs('no result for the files half', made({ lane: { files: null } }), /no result for its files half/)
  redIs('the files half reported an error', made({ files: { error: 'put failed' } }), /files half reported an error: put failed/)
  redIs('the record of tries is unreadable', made({ files: { ledger: 'corrupt' } }), /could not read its record of tries \(corrupt\)/)
  redIs('no result for the rows half', made({ lane: { rows: null } }), /no result for its rows half/)
  redIs('the rows half reported an error', made({ rows: { error: 'ARCHIVE_DB is not bound' } }), /rows half reported an error: ARCHIVE_DB is not bound/)
  redIs('a match failed to write', made({ rows: { failed: 2 } }), /failed to write 2 match/)
  redIs('the rows half says nothing about failures', made({ rows: { failed: undefined } }), /failed to write undefined match/)
  for (const status of [401, 402, 403, 429]) redIs(`the provider refused the last pass with ${status}`, made({ files: { ended: 'provider-stop', stopped: status } }), new RegExp(`refused the last pass with status ${status}`))
  const early = judge(made({ files: { ended: 'transient-streak' } }), NOW)
  check('a pass the provider did not answer is a note, not a failure', early.red.length === 0 && /ended its last pass early: transient-streak/.test(early.notes.join('\n')))

  // the record's own counts
  redIs('a competition is missing from the record', (() => { const a = made(); delete a.lane.competitions.mls; return a })(), /competitions are not the 11 this check knows/)
  redIs('a competition this check does not know', (() => { const a = made(); a.lane.competitions.wc26 = { ...a.lane.competitions.epl }; return a })(), /competitions are not the 11 this check knows/)
  redIs('no per-competition counts', made({ lane: { competitions: null } }), /no per-competition counts/)
  redIs('no list of matches without rows', made({ lane: { withoutRows: 7 } }), /no per-competition counts or no list/)
  redIs('a count served as text', (() => { const a = made(); a.lane.competitions.epl.final = '20'; return a })(), /epl: the record's counts are not whole numbers/)
  redIs('the list is shorter than the count', (() => { const a = made({ comps: { epl: { rows: 40, without: [['given-up', 50, 'player-stats: 404']] } } }); a.lane.withoutRows = []; return a })(), /epl: the record counts 1 given-up and lists 0/)
  redIs('a listed match in a state this check does not know', (() => { const a = made(); a.lane.withoutRows.push({ competition: 'epl', id: '1', state: 'lost', reason: null, stored: ago(1) }); return a })(), /a competition or a state this check does not know/)
  redIs('a listed match in a competition the record does not count', (() => { const a = made(); a.lane.withoutRows.push({ competition: 'wc26', id: '1', state: 'given-up', reason: 'x', stored: ago(1) }); return a })(), /a competition or a state this check does not know/)
  redIs('more stored matches than the record accounts for', (() => { const a = made({ comps: { epl: { rows: 40, without: [['given-up', 50, 'r']] } } }); a.lane.competitions.epl.stored = 50; return a })(), /epl: the record's counts do not add up: 40 with rows and 1 without are not its 50 stored matches/)
  redIs('more matches with rows than the stored matches allow', (() => { const a = made({ comps: { epl: { rows: 40, without: [['given-up', 50, 'r']] } } }); a.lane.competitions.epl.rows = 45; return a })(), /epl: the record's counts do not add up: 45 with rows and 1 without are not its 41 stored matches/)

  // rule 5: a stored match with no rows and no recorded reason, after the grace
  clean('a match 23 hours in the store and still waiting for its files', made({ comps: { epl: { rows: 40, without: [['waiting-files', 23]] } } }))
  clean('exactly 24 hours is inside the grace', made({ comps: { epl: { rows: 40, without: [['waiting-files', 24]] } } }))
  redIs('25 hours and still waiting for its files', made({ comps: { epl: { rows: 40, without: [['waiting-files', 25]] } } }), /1 stored match\(es\) have no player rows and no recorded reason more than 24\.0 hours after the store last wrote them: epl\/1000 \(waiting-files/)
  redIs('25 hours with its files and still no rows', made({ comps: { epl: { rows: 40, without: [['waiting-rows', 25]] } } }), /no recorded reason .*epl\/1000 \(waiting-rows/)
  redIs('25 hours and still no full-time copy asked for (a dead key stops the finishing pass first)', made({ comps: { epl: { rows: 40, without: [['waiting-full-time', 25]] } } }), /no recorded reason .*epl\/1000 \(waiting-full-time/)
  redIs('a waiting match whose time in the store is unknown', made({ comps: { epl: { rows: 40, without: [['waiting-files', null]] } } }), /stored at an unknown time/)
  redIs('a waiting match carrying an earlier refusal is still overdue', made({ comps: { epl: { rows: 40, without: [['waiting-files', 30, 'player-stats: 500']] } } }), /1 stored match/)
  const many = judge(made({ comps: { mls: { rows: 400, without: Array.from({ length: 15 }, () => ['waiting-files', 90]) } } }), NOW)
  check('fifteen overdue: all counted, twelve shown, the rest pointed at', many.red.length === 1 && /^15 stored/.test(many.red[0]) && /and 3 more \(--list\)/.test(many.red[0]) && many.overdue === 15 && many.rest.length === 15, many.red.join(' | ').slice(0, 200))

  // rule 6: the 95% bar, per competition, over the stored matches
  clean('19 of 20 with one given up is exactly 95%', made({ comps: { eflcup: { rows: 19, without: [['given-up', 200, 'player-stats: 404']] } } }))
  redIs('18 of 20 with two given up is under 95%', made({ comps: { eflcup: { rows: 18, without: [['given-up', 200, 'player-stats: 404'], ['given-up', 200, 'player-stats: 404']] } } }), /eflcup: 18 of 20 stored matches have player rows \(90\.0%\), under 95%/)
  redIs('matches the definition refused count against the bar too', made({ comps: { ucl: { rows: 18, without: [['refused', 200, 'no lineup'], ['refused', 200, 'no lineup']] } } }), /ucl: 18 of 20/)
  clean('19 of 20 with one match that never got a full-time copy is exactly 95%', made({ comps: { seriea: { rows: 19, without: [['no-full-time', 900, 'the finishing pass asked 8 times and got no full-time copy']] } } }))
  redIs('matches that never got a full-time copy count against the bar too', made({ comps: { seriea: { rows: 18, without: [['no-full-time', 900, 'asked 8 times'], ['no-full-time', 900, 'asked 8 times']] } } }), /seriea: 18 of 20 stored matches have player rows/)
  clean('matches under 24 hours in the store and still waiting are left out of the count', made({ comps: { eflcup: { rows: 19, without: [['given-up', 200, 'r'], ['waiting-files', 2], ['waiting-files', 2], ['waiting-rows', 3], ['waiting-files', 5], ['waiting-full-time', 1], ['waiting-full-time', 6]] } } }))
  redIs('one competition under the bar is red whatever the other ten hold', made({ comps: { ligue1: { rows: 9, without: [['given-up', 99, 'r']] } } }), /ligue1: 9 of 10/)
  const both = reds(made({ comps: { epl: { rows: 10, without: [['waiting-files', 80], ['given-up', 80, 'r']] } } }))
  check('an overdue match and a competition under the bar are two findings', both.length === 2 && /epl: 10 of 12/.test(both[0]) && /1 stored match/.test(both[1]), JSON.stringify(both).slice(0, 300))

  // what is not red
  const inPlay = judge(made({ comps: { seriea: { rows: 30, without: [['waiting-full-time', 1], ['waiting-full-time', 23]] } } }), NOW)
  check('a match in play, or finished within the day and not yet marked, is listed, not counted yet and not red', inPlay.red.length === 0 && inPlay.young === 2 && inPlay.counted === 230 && inPlay.stored === 232 && inPlay.rest.length === 2 && inPlay.rows.find(x => x.slug === 'seriea').counted === 30)
  const empty = judge(made({ comps: { mls: { rows: 0 } } }), NOW)
  check('a competition with no stored match is not red', empty.red.length === 0 && empty.rows.find(x => x.slug === 'mls').counted === 0)
  const other = judge(made({ table: { otherDefinition: 4 } }), NOW)
  check('rows written under another definition are a note', other.red.length === 0 && /4 match\(es\) in the table were written under another definition/.test(other.notes.join('\n')))

  // the printed result
  const shown = render(judge(made({ comps: { epl: { rows: 38, without: [['given-up', 70, 'player-stats: 404'], ['refused', 70, 'a side has no starters'], ['waiting-files', 3]] } } }), NOW), { source: 'a made-up answer', now: NOW, list: true })
  check('the first line carries the verdict and what was covered', /^player-rows-daily-check PASS at 2027-01-02T13:20:00\.000Z \(a made-up answer\): 238 of 240 stored matches have player rows, in 11 competitions; not counted yet: 1 stored under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions; in no count: a match the store never captured\n/.test(shown), shown.split('\n')[0])
  check('the recorded reasons and the full list are printed', /    1  given-up: player-stats: 404/.test(shown) && /    1  refused: a side has no starters/.test(shown) && /every stored match without rows \(3\):/.test(shown) && /epl\/1002  waiting-files  stored /.test(shown), shown.slice(-400))
  check('the competition line shows the share over the counted matches', /epl +41 +40 +38 +95\.0% +0 +1 +1 +0 +1 +0 +1\n/.test(shown), shown.split('\n').find(l => l.startsWith('epl')))
  const redShown = render(judge(made({ at: ago(9) }), NOW), { source: 'x', now: NOW, list: false })
  check('a failing result says FAIL first and names the finding', /^player-rows-daily-check FAIL /.test(redShown) && /\nFAIL the hourly pass is stalled/.test(redShown))

  // the exit codes, through child processes
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-rows-daily-'))
  const save = (name, a) => { const p = path.join(dir, name); fs.writeFileSync(p, typeof a === 'string' ? a : JSON.stringify(a)); return p }
  const iso = new Date(NOW).toISOString()
  const good = await run(['--answer-file', save('good.json', made()), '--now', iso])
  check('a clean saved answer exits 0 and says it is not a live read', good.code === 0 && /PASS at .*\(a saved answer, good\.json, NOT a live read\)/.test(good.out), good.out.slice(0, 200))
  const bad = await run(['--answer-file', save('bad.json', made({ comps: { epl: { rows: 40, without: [['waiting-files', 25]] } } })), '--now', iso])
  check('a saved answer with an overdue match exits 1', bad.code === 1 && /^player-rows-daily-check FAIL /.test(bad.out) && /\nFAIL 1 stored match/.test(bad.out), bad.out.slice(0, 200))
  const real = await run(['--answer-file', save('old.json', made({ at: '2026-06-01T00:00:00.000Z' }))])
  check('without --now a saved answer is judged by the real clock (a record of last June is stalled)', real.code === 1 && /\nFAIL the hourly pass is stalled: its last record is of 2026-06-01T00:00:00\.000Z/.test(real.out), real.out.slice(0, 200))
  const unread = await run(['--answer-file', path.join(dir, 'absent.json'), '--now', iso])
  check('an unreadable saved answer is NOT VERIFIED and exits 1', unread.code === 1 && /NOT VERIFIED: the saved answer could not be read/.test(unread.out), unread.out.slice(0, 200))
  const notJson = await run(['--answer-file', save('text.json', '<html>'), '--now', iso])
  check('a saved answer that is not JSON is NOT VERIFIED and exits 1', notJson.code === 1 && /NOT VERIFIED/.test(notJson.out), notJson.out.slice(0, 200))
  const badNow = await run(['--answer-file', save('good2.json', made()), '--now', 'yesterday'])
  check('a --now that is not a time exits 1', badNow.code === 1 && /--now is not a time/.test(badNow.out), badNow.out.slice(0, 200))
  const liveNow = await run(['--now', iso], { RELAY_BASE: 'http://127.0.0.1:9' })
  check('a live read refuses --now', liveNow.code === 1 && /--now is only for a saved answer/.test(liveNow.out), liveNow.out.slice(0, 200))

  // the live path, against a stand-in on this machine
  const fresh = () => made({ at: new Date(Date.now() - 600_000).toISOString() })
  let reply = { status: 200, body: () => JSON.stringify(fresh()) }
  const asked = []
  const server = http.createServer((req, res) => { asked.push(`${req.method} ${req.url}`); res.writeHead(reply.status, { 'content-type': 'application/json' }); res.end(reply.body()) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const live = await run([], { RELAY_BASE: base })
  check('a clean live answer exits 0, from one GET of the route', live.code === 0 && /PASS at .*\(live read of http:\/\/127\.0\.0\.1:\d+\/quality\/player-rows\)/.test(live.out) && asked.join() === 'GET /quality/player-rows', `${live.out.slice(0, 200)} ${asked.join()}`)
  reply = { status: 200, body: () => JSON.stringify({ ...fresh(), lane: null }) }
  const liveRed = await run([], { RELAY_BASE: base })
  check('a live answer with no record of the pass exits 1', liveRed.code === 1 && /FAIL the hourly pass has left no readable record/.test(liveRed.out), liveRed.out.slice(0, 200))
  reply = { status: 503, body: () => JSON.stringify({ ok: false, error: 'query_failed' }) }
  const live503 = await run([], { RELAY_BASE: base })
  check('a 503 is NOT VERIFIED and exits 1', live503.code === 1 && /NOT VERIFIED: the relay answered 503: \{"ok":false,"error":"query_failed"\}/.test(live503.out), live503.out.slice(0, 200))
  reply = { status: 200, body: () => 'not json' }
  const liveText = await run([], { RELAY_BASE: base })
  check('a 200 that is not JSON is NOT VERIFIED and exits 1', liveText.code === 1 && /NOT VERIFIED: the relay's answer is not JSON/.test(liveText.out), liveText.out.slice(0, 200))
  await new Promise(r => server.close(r))
  const down = await run([], { RELAY_BASE: base })
  check('a relay that does not answer is NOT VERIFIED and exits 1', down.code === 1 && /NOT VERIFIED: the relay did not answer/.test(down.out), down.out.slice(0, 200))
  const foreign = await run([], { RELAY_BASE: 'https://example.com' })
  check('RELAY_BASE may only be a stand-in on this machine', foreign.code === 1 && /NOT VERIFIED: RELAY_BASE may only be a stand-in on this machine/.test(foreign.out), foreign.out.slice(0, 200))
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(`player-rows-daily-check --self-test ${failed === 0 ? 'PASS' : 'FAIL'}: ${n - failed} of ${n} cases (made-up answers; the live relay is not read)`)
  return failed === 0 ? 0 : 1
}

const MUTANTS = [
  ['an answer that is not ok is judged anyway', "|| answer.ok !== true) {", "|| answer.ok === 'never') {"],
  ['a missing definition is accepted', "red.push('the answer names no definition')", 'void 0'],
  ['table counts are not checked', '!TABLE_FIELDS.every(k => isCount(t[k]))', 'false'],
  ['text passes as a count', "typeof v === 'number' && Number.isInteger(v)", 'Number.isInteger(Number(v))'],
  ['a missing record of the pass is accepted', 'if (!Number.isFinite(at)) {', 'if (false) {'],
  ['the stall limit is a day', 'const LANE_MAX_AGE_MS = 3 * 3_600_000', 'const LANE_MAX_AGE_MS = 24 * 3_600_000'],
  ['a record at the limit is stalled', 'if (now - at > LANE_MAX_AGE_MS)', 'if (now - at >= LANE_MAX_AGE_MS)'],
  ['a stalled pass is not red', "red.push(`the hourly pass is stalled:", "notes.push(`the hourly pass is stalled:"],
  ['a record from the future is accepted', 'if (at - now > CLOCK_SLACK_MS)', 'if (false)'],
  ['no slack for the two clocks', 'const CLOCK_SLACK_MS = 600_000', 'const CLOCK_SLACK_MS = 0'],
  ["the pass's own error is ignored", 'if (lane.error) red.push', 'if (false) red.push'],
  ['a missing files result is accepted', "red.push('the hourly pass left no result for its files half')", 'void 0'],
  ["the files half's error is ignored", 'if (f.error) red.push', 'if (false) red.push'],
  ['an unreadable record of tries is ignored', "if (f.ledger !== 'ok') red.push", 'if (false) red.push'],
  ['a refusal by the provider is a note', "if (f.ended === 'provider-stop') red.push", "if (f.ended === 'provider-stop') notes.push"],
  ['any early end is a failure', 'else if (f.ended) notes.push', 'else if (f.ended) red.push'],
  ['a missing rows result is accepted', "red.push('the hourly pass left no result for its rows half')", 'void 0'],
  ["the rows half's error is ignored", 'if (r.error) red.push', 'if (false) red.push'],
  ['a failed write is ignored', 'if (r.failed !== 0) red.push', 'if (r.failed > 1e9) red.push'],
  ['a silent failure count is accepted', 'if (r.failed !== 0) red.push', 'if (r.failed > 0) red.push'],
  ['missing counts or list are accepted', "|| !Array.isArray(list)) {", "|| false) {"],
  ['any set of competitions is accepted', 'if (served.join() !== COMPETITIONS.join()) red.push', 'if (false) red.push'],
  ['unknown states and competitions are accepted', 'if (stray.length) red.push', 'if (false) red.push'],
  ['per-competition counts are not checked', '!COUNT_FIELDS.every(k => isCount(c[k]))', 'false'],
  ['the list is not held to the counts', 'if (listed !== c[field]) red.push', 'if (false) red.push'],
  ['the grace is a week', 'const GRACE_MS = 24 * 3_600_000', 'const GRACE_MS = 168 * 3_600_000'],
  ['the grace ends an hour early', 'now - stored <= GRACE_MS) young++', 'now - stored <= GRACE_MS - 3_600_000) young++'],
  ['a match with no stored time is young', 'if (Number.isFinite(stored) && now - stored', 'if (!Number.isFinite(stored) || now - stored'],
  ['a match waiting for its rows can never be overdue', "const WAITING = ['waiting-full-time', 'waiting-files', 'waiting-rows']", "const WAITING = ['waiting-full-time', 'waiting-files']"],
  ['a match waiting for its files can never be overdue', "const WAITING = ['waiting-full-time', 'waiting-files', 'waiting-rows']", "const WAITING = ['waiting-full-time', 'waiting-rows']"],
  ['a match waiting for its full-time copy can never be overdue', "const WAITING = ['waiting-full-time', 'waiting-files', 'waiting-rows']", "const WAITING = ['waiting-files', 'waiting-rows']"],
  ['overdue matches are not red', 'if (overdue.length) {', 'if (false) {'],
  ['the bar is 90%', 'const BAR_PERCENT = 95', 'const BAR_PERCENT = 90'],
  ['exactly at the bar is under it', 'withRows * 100 < BAR_PERCENT * counted', 'withRows * 100 <= BAR_PERCENT * counted'],
  ['a competition under the bar is not red', 'if (under) red.push', 'if (false) red.push'],
  ['young matches are kept in the count', 'const counted = c.stored - young', 'const counted = c.stored'],
  ['only matches with the full-time mark are counted', 'const counted = c.stored - young', 'const counted = c.final - young'],
  ['matches with a recorded reason are left out of the count', 'const counted = c.stored - young', 'const counted = c.stored - young - c.refused - c.givenUp - c.noFullTime'],
  ['every marked match counts as having rows', 'const withRows = c.rows', 'const withRows = c.final'],
  ['counts that do not add up are accepted', 'if (c.rows + without !== c.stored) {', 'if (false) {'],
  ['one state is left out of the sum', 'const without = Object.values(STATE_FIELD).reduce(', 'const without = Object.values(STATE_FIELD).slice(1).reduce('],
  ['the verdict line always says PASS', "const verdict = v.red.length === 0 ? 'PASS' : 'FAIL'", "const verdict = 'PASS'"],
  ['the findings are not printed', 'for (const f of v.red) out.push(`FAIL ${f}`)', ''],
  ['the first line drops what is not judged', "; not judged: ${v.outside ?? 'an unknown number of'} stored matches outside those competitions", ''],
  ['the first line drops what is not counted yet', '; not counted yet: ${v.young} stored under 24 hours ago and still waiting', ''],
  ['the first line counts over every stored match', '${v.withRows} of ${v.counted} stored matches have player rows', '${v.withRows} of ${v.stored} stored matches have player rows'],
  ['a red verdict exits 0', 'return v.red.length === 0 ? 0 : 1', 'return 0'],
  ['NOT VERIFIED exits 0', "if (got.error) { console.log(`player-rows-daily-check NOT VERIFIED: ${got.error}`); return 1 }", "if (got.error) { console.log(`player-rows-daily-check NOT VERIFIED: ${got.error}`); return 0 }"],
  ['a saved answer is presented as a live read', ', NOT a live read`', '`'],
  ['a live read may be given a clock', "else if (nowArg !== null) got = { error: '--now is only for a saved answer; a live read uses the clock' }", 'else if (false) got = {}'],
  ['any host may stand in for the relay', "if (base !== RELAY && !/^http:\\/\\/127\\.0\\.0\\.1:\\d+$/.test(base))", 'if (false)'],
  ['a non-200 answer is judged', 'if (res.status !== 200) return', 'if (false) return'],
  ['another route is read', "const ROUTE = '/quality/player-rows'", "const ROUTE = '/quality/player-row'"],
]

async function mutate() {
  const text = fs.readFileSync(SELF, 'utf8')
  const cut = text.indexOf('\n// ---- everything below is the test of what is above')
  if (cut === -1 || text.indexOf('\n// ---- everything below is the test of what is above', cut + 1) !== -1) { console.log('player-rows-daily-check --mutate: the line that divides the check from its test is not there exactly once'); return 1 }
  const subject = text.slice(0, cut), test = text.slice(cut)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-rows-daily-mutate-'))
  const tryOne = async (label, body) => {
    const p = path.join(dir, 'player-rows-daily-check.mjs')
    fs.writeFileSync(p, body)
    return new Promise(resolve => {
      const child = spawn(process.execPath, [p, '--self-test'])
      let out = ''
      child.stdout.on('data', d => { out += d })
      child.stderr.on('data', d => { out += d })
      child.on('close', code => resolve({ code, out }))
    })
  }
  let caught = 0, applied = 0, bad = 0
  const control = await tryOne('control', text)
  if (control.code !== 0) { console.log(`player-rows-daily-check --mutate: an unchanged copy does not pass its own self-test, so a red result below would mean nothing\n${control.out.split('\n').filter(l => l.startsWith('FAIL')).slice(0, 5).join('\n')}`); fs.rmSync(dir, { recursive: true, force: true }); return 1 }
  console.log('control: an unchanged copy passes its self-test')
  for (const [label, find, put] of MUTANTS) {
    const count = subject.split(find).length - 1
    if (count !== 1 || find === put) { bad++; console.log(`NOT APPLIED  ${label}  (the anchor occurs ${count} times above the dividing line; it must occur once)`); continue }
    applied++
    const res = await tryOne(label, subject.replace(find, () => put) + test)
    const red = res.code === 1 && /^FAIL /m.test(res.out)
    if (red) { caught++; console.log(`CAUGHT       ${label}`) } else { bad++; console.log(`NOT CAUGHT   ${label}  (exit ${res.code})`) }
  }
  fs.rmSync(dir, { recursive: true, force: true })
  console.log(`player-rows-daily-check --mutate: ${caught} of ${MUTANTS.length} breaks caught (${applied} applied; control passes)`)
  return bad === 0 ? 0 : 1
}

const ARGS = process.argv.slice(2)
process.exit(ARGS.includes('--self-test') ? await selfTest() : ARGS.includes('--mutate') ? await mutate() : await main(ARGS))
