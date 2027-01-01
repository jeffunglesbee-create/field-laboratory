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
// LAST SEASON (player plan step 4: "Store last season the same way. ... Done when the same count holds for 2025-26."). The same answer carries two more records.
// `fill` is left by the relay's fill of a past season: the provider's own season lists (how many matches each competition lists, how many it calls finished) and
// every finished match that is not stored, by name. `past` is the hourly pass's record of the stored past matches. Until the fill has left a record, last season is
// NOT JUDGED and the first line says so. Once it has:
//   7. The fill's record, or the pass's record of the past matches, is unreadable, stalled or does not add up; or the pass reported an error or a failed write.
//   8. In a competition, fewer than 95% of the matches the provider's season list calls finished have player rows (the table's own count for that season).
//   9. A finished match is still to be asked for and carries no recorded reason: the fill has not finished.
//  10. A stored past match still waits for its rows, or for the rest of its files, more than 24 hours after its files were written.
// A finished match the provider refused (given up after three tries, or waiting for another) and one the definition refused are listed with the reason and count
// against the 95%, as this season's do. There is no day of grace in rule 8: a past season's matches are all old.
//
// WHAT A GREEN RUN DOES NOT SAY (its first line carries the numbers). It covers the matches in the relay's store for 11 competitions. Stored matches outside them
// (the World Cup folder) are counted by the relay as `outside` and not judged. A match the store never captured is not in any count. It judges the relay's own
// record of its pass; it does not read the provider.
// Last season is judged only once the relay's fill has left its record; before that the first line says NOT JUDGED. Its count is over the matches the provider's own
// season list called finished when the fill last read it: a match that list does not carry is in no count.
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
// last season: the relay's states for a stored past match without rows, and the states its fill gives a finished match it could not store
const PAST_STATE_FIELD = { 'refused': 'refused', 'waiting-rows': 'waitingRows', 'waiting-files': 'waitingFiles' }
const PAST_WAITING = ['waiting-rows', 'waiting-files']
const PAST_COUNT_FIELDS = ['stored', 'rows', 'stale', ...Object.values(PAST_STATE_FIELD)]
const FILL_STATE_FIELD = { 'given-up': 'givenUp', 'waiting': 'waiting', 'to-ask': 'toAsk' }
const FILL_COUNT_FIELDS = ['listed', 'finished', 'stored', 'inStore', ...Object.values(FILL_STATE_FIELD)]
const FILL_LANE = 'past-season-fill'
const PAST_LANE = 'players-past'
const FINISHED_STATUS = 'finished'

/**
 * Last season, from the same answer. Not judged (and not red) until the relay's fill has left its record: before that there is nothing to count against.
 * `rows` is one line per competition, `rest` every finished match without rows that one of the two records names.
 */
function judgePast(answer, now) {
  const found = [], said = [], lines = [], named = []
  const result = extra => ({ judged: false, red: found, notes: said, rows: lines, rest: named, finished: 0, withRows: 0, unasked: 0, late: 0, fillAt: null, pastAt: null, ...extra })
  const fill = answer.fill, past = answer.past
  const pastIs = past !== null && past !== undefined
  if (fill === null || fill === undefined) {
    if (pastIs && past.error) found.push(`last season: the hourly pass reported an error about the past matches: ${past.error}`)
    return result()
  }
  if (fill.lane !== FILL_LANE || !Number.isFinite(Date.parse(fill.at))) {
    found.push(`last season: the fill's record is not readable${fill.error ? ` (${fill.error})` : ''}`)
    return result({ judged: true })
  }
  if (fill.finished !== FINISHED_STATUS) found.push(`last season: the fill counts the status ${JSON.stringify(fill.finished ?? null)} as finished, and this check knows only ${FINISHED_STATUS}`)
  const fc = fill.competitions, seasons = fill.seasons, unstored = fill.notStored, held = fill.inStore
  if (!fc || !seasons || !Array.isArray(unstored) || !Array.isArray(held)) {
    found.push("last season: the fill's record has no per-competition counts, no seasons or no lists")
    return result({ judged: true, fillAt: fill.at })
  }
  if (Object.keys(fc).sort().join() !== COMPETITIONS.join() || Object.keys(seasons).sort().join() !== COMPETITIONS.join()) {
    found.push(`last season: the fill's competitions are not the ${COMPETITIONS.length} this check knows: ${Object.keys(fc).sort().join(', ') || 'none'}`)
    return result({ judged: true, fillAt: fill.at })
  }
  const strayFill = [...unstored.filter(m => !m || !COMPETITIONS.includes(m.competition) || !Object.hasOwn(FILL_STATE_FIELD, m.state)), ...held.filter(m => !m || !COMPETITIONS.includes(m.competition))]
  if (strayFill.length) found.push(`last season: the fill's record lists ${strayFill.length} match(es) under a competition or a state this check does not know (first: ${JSON.stringify(strayFill[0]).slice(0, 120)})`)

  // the hourly pass's record of the stored past matches
  let pc = null, plist = []
  const pastAt = pastIs ? Date.parse(past.at) : NaN
  if (!pastIs || past.lane !== PAST_LANE || !Number.isFinite(pastAt)) found.push(`last season: the hourly pass has left no readable record of the stored past matches${pastIs && past.error ? ` (${past.error})` : ''}`)
  else {
    if (now - pastAt > LANE_MAX_AGE_MS) found.push(`last season: the hourly pass's record of the past matches is of ${past.at}, ${hours(now - pastAt)} hours ago (limit ${hours(LANE_MAX_AGE_MS)})`)
    if (past.error) found.push(`last season: the hourly pass reported an error about the past matches: ${past.error}`)
    const pr = past.rows
    if (!pr) found.push('last season: the hourly pass left no result for the past matches it wrote')
    else {
      if (pr.error) found.push(`last season: writing the past matches reported an error: ${pr.error}`)
      if (pr.failed !== 0) found.push(`last season: the hourly pass failed to write ${pr.failed} past match(es) in its last pass`)
      if (pr.stopped) said.push(`last season: the last pass stopped taking past matches (${pr.stopped}) and left the rest for the next one`)
    }
    if (!past.competitions || !Array.isArray(past.withoutRows)) found.push("last season: the hourly pass's record of the past matches has no per-competition counts or no list")
    else if (Object.keys(past.competitions).sort().join() !== COMPETITIONS.join()) found.push(`last season: the competitions in the hourly pass's record of the past matches are not the ${COMPETITIONS.length} this check knows`)
    else { pc = past.competitions; plist = past.withoutRows }
  }
  const strayPast = plist.filter(m => !m || !COMPETITIONS.includes(m.competition) || !Object.hasOwn(PAST_STATE_FIELD, m.state))
  if (strayPast.length) found.push(`last season: the hourly pass's record lists ${strayPast.length} past match(es) under a competition or a state this check does not know (first: ${JSON.stringify(strayPast[0]).slice(0, 120)})`)

  const known = { fillAt: fill.at, pastAt: pc ? past.at : null }
  const tcs = answer.table.competitions
  if (!tcs) { found.push("last season: the answer's table has no per-competition counts"); return result({ judged: true, ...known }) }
  const late = [], toAsk = []
  const sum = { finished: 0, withRows: 0, unasked: 0 }
  for (const slug of COMPETITIONS) {
    const c = fc[slug], season = seasons[slug]
    if (!c || !FILL_COUNT_FIELDS.every(k => isCount(c[k])) || !c.byStatus || !Number.isInteger(season)) { found.push(`${slug}, last season: the fill's counts are not whole numbers, or it names no season`); continue }
    const statuses = Object.values(c.byStatus)
    if (!statuses.every(isCount) || statuses.reduce((n, x) => n + x, 0) !== c.listed || (c.byStatus[FINISHED_STATUS] ?? 0) !== c.finished) { found.push(`${slug}, last season: the fill's statuses do not add up to its ${c.listed} listed and ${c.finished} finished matches`); continue }
    if (c.stored + c.inStore + c.givenUp + c.waiting + c.toAsk !== c.finished) { found.push(`${slug}, last season: the fill's counts do not add up: ${c.stored} stored, ${c.inStore} held by the store, ${c.givenUp} given up, ${c.waiting} waiting and ${c.toAsk} to ask are not its ${c.finished} finished matches`); continue }
    const mine = unstored.filter(m => m && m.competition === slug)
    const namedAs = state => mine.filter(m => m.state === state).length
    if (namedAs('given-up') !== c.givenUp) found.push(`${slug}, last season: the fill counts ${c.givenUp} given up and lists ${namedAs('given-up')}`)
    if (namedAs('waiting') !== c.waiting) found.push(`${slug}, last season: the fill counts ${c.waiting} waiting and lists ${namedAs('waiting')}`)
    if (namedAs('to-ask') > c.toAsk) found.push(`${slug}, last season: the fill counts ${c.toAsk} to ask and lists ${namedAs('to-ask')}`)
    const heldHere = held.filter(m => m && m.competition === slug).length
    if (heldHere !== c.inStore) found.push(`${slug}, last season: the fill counts ${c.inStore} held by the store and lists ${heldHere}`)
    const unasked = Math.max(0, c.toAsk - namedAs('to-ask'))
    if (unasked > 0) toAsk.push(`${slug} ${unasked}`)
    for (const m of mine) named.push({ ...m, from: 'fill' })
    // the stored past matches, as the hourly pass last saw them
    const p = pc ? pc[slug] : null
    if (pc) {
      if (!p || !PAST_COUNT_FIELDS.every(k => isCount(p[k]))) { found.push(`${slug}, last season: the counts in the hourly pass's record of the past matches are not whole numbers`); continue }
      const theirs = plist.filter(m => m && m.competition === slug)
      for (const [state, field] of Object.entries(PAST_STATE_FIELD)) {
        const n = theirs.filter(m => m.state === state).length
        if (n !== p[field]) found.push(`${slug}, last season: the hourly pass's record counts ${p[field]} ${state} and lists ${n}`)
      }
      if (p.rows + p.refused + p.waitingRows + p.waitingFiles !== p.stored) { found.push(`${slug}, last season: the hourly pass's counts do not add up: ${p.rows} with rows and ${p.refused + p.waitingRows + p.waitingFiles} without are not its ${p.stored} stored past matches`); continue }
      for (const m of theirs) {
        named.push({ ...m, from: 'pass' })
        if (!PAST_WAITING.includes(m.state)) continue
        const filed = Date.parse(m.stored)
        const inGrace = Number.isFinite(filed) && now - filed <= GRACE_MS
        if (!inGrace) late.push(m)
      }
    }
    // the numerator is the table's own count for that season
    const tc = tcs[slug]
    if (tc !== undefined && (!tc || !tc.bySeason)) { found.push(`${slug}, last season: the table's counts are not split by season`); continue }
    const ofSeason = tc ? tc.bySeason[String(season)] : undefined
    if (ofSeason !== undefined && (!ofSeason || !isCount(ofSeason.withRows))) { found.push(`${slug}, last season: the table's count for season ${season} is not a whole number`); continue }
    const seasonRows = ofSeason ? ofSeason.withRows : 0
    if (seasonRows > c.finished) found.push(`${slug}, last season: the table holds rows for ${seasonRows} matches of season ${season} and the season list has ${c.finished} finished`)
    const short = seasonRows * 100 < BAR_PERCENT * c.finished
    if (short) found.push(`${slug}, last season: ${seasonRows} of ${c.finished} finished matches have player rows (${(100 * seasonRows / c.finished).toFixed(1)}%), under ${BAR_PERCENT}%`)
    lines.push({ slug, season, listed: c.listed, finished: c.finished, withRows: seasonRows, under: short, inStore: c.inStore, givenUp: c.givenUp, waiting: c.waiting, toAsk: c.toAsk, unasked, refused: p ? p.refused : null, waitingRows: p ? p.waitingRows : null, waitingFiles: p ? p.waitingFiles : null })
    sum.finished += c.finished; sum.withRows += seasonRows; sum.unasked += unasked
  }
  if (toAsk.length) found.push(`last season: ${sum.unasked} finished match(es) are still to be asked for and carry no recorded reason (${toAsk.join(', ')}): the fill has not finished`)
  if (late.length) {
    const firstLate = late.slice(0, SHOWN).map(m => `${m.competition}/${m.id} (${m.state}, files written ${m.stored ?? 'at an unknown time'})`).join('; ')
    found.push(`last season: ${late.length} stored past match(es) have no player rows and no recorded reason more than ${hours(GRACE_MS)} hours after their files were written: ${firstLate}${late.length > SHOWN ? `; and ${late.length - SHOWN} more (--list)` : ''}`)
  }
  return result({ judged: true, ...sum, late: late.length, ...known })
}

/** What the first line says of last season: the count, or that it was not judged and why. */
const lastSeasonLine = p => (!p ? 'NOT JUDGED (the answer could not be read that far)' : p.judged ? `${p.withRows} of ${p.finished} finished matches have player rows` : "NOT JUDGED (the relay's fill has left no record)")
/** PASS, FAIL or NOT JUDGED for last season alone. */
const lastSeasonVerdict = p => (p && p.red.length ? 'FAIL' : p && p.judged ? 'PASS' : 'NOT JUDGED')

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
  const past = judgePast(answer, now)
  red.push(...past.red); notes.push(...past.notes)
  return done({ at: lane.at, outside: lane.outside ?? null, ...sum, overdue: overdue.length, table: { matches: t.matches, withRows: t.withRows, refused: t.refused, playerRows: t.playerRows }, past })
}

/** The printed result. Its first line carries the verdict and what was covered (a PASS whose denominator is invisible is a claim about everything). */
function render(v, { source, now, list }) {
  const out = []
  const verdict = v.red.length === 0 ? 'PASS' : 'FAIL'
  out.push(`player-rows-daily-check ${verdict} at ${new Date(now).toISOString()} (${source}): ${v.withRows} of ${v.counted} stored matches have player rows, in ${COMPETITIONS.length} competitions; not counted yet: ${v.young} stored under 24 hours ago and still waiting; not judged: ${v.outside ?? 'an unknown number of'} stored matches outside those competitions; in no count: a match the store never captured; last season: ${lastSeasonLine(v.past)}`)
  const ownRed = v.red.length - (v.past ? v.past.red.length : 0)
  out.push(`this season: ${ownRed > 0 ? 'FAIL' : 'PASS'}; last season: ${lastSeasonVerdict(v.past)}`)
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
  const p = v.past
  if (p && p.judged) {
    out.push(`last season: the fill's record is of ${p.fillAt ?? 'an unknown time'}; the hourly pass's record of the stored past matches is of ${p.pastAt ?? 'an unknown time'}`)
    if (p.rows.length) {
      out.push('last season                                           finished, not stored (the fill)       stored, no rows (the pass)')
      out.push('competition  season listed finished with-rows   share  in-store given-up waiting to-ask no-reason  refused wait-rows wait-files')
      const cell = (x, w) => String(x ?? '?').padStart(w)
      for (const r of p.rows) {
        const share = r.finished > 0 ? `${(100 * r.withRows / r.finished).toFixed(1)}%` : 'n/a'
        out.push(`${r.slug.padEnd(12)} ${cell(r.season, 6)} ${cell(r.listed, 6)} ${cell(r.finished, 8)} ${cell(r.withRows, 9)} ${share.padStart(7)} ${cell(r.inStore, 9)} ${cell(r.givenUp, 8)} ${cell(r.waiting, 7)} ${cell(r.toAsk, 6)} ${cell(r.unasked, 9)} ${cell(r.refused, 8)} ${cell(r.waitingRows, 9)} ${cell(r.waitingFiles, 10)}`)
      }
    }
    const why = new Map()
    for (const m of p.rest) { const k = `${m.state}: ${m.reason ?? 'no reason recorded'}`; why.set(k, (why.get(k) ?? 0) + 1) }
    if (why.size) {
      out.push('last season, finished matches without rows that a record names:')
      for (const [reason, n] of [...why].sort((a, b) => b[1] - a[1])) out.push(`  ${String(n).padStart(5)}  ${reason}`)
    }
    if (list && p.rest.length) {
      out.push(`last season, every named match without rows (${p.rest.length}):`)
      for (const m of p.rest) out.push(`  ${m.competition}/${m.id}  ${m.state}  ${m.from === 'fill' ? `tries ${m.tries}, last asked ${m.last}` : `files written ${m.stored ?? 'unknown'}`}  ${m.reason ?? ''}`.trimEnd())
    }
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

// last season: the provider's ids of the past season, as the relay's fill names them
const SEASON = { bundesliga: 228, conference: 1607, eflchamp: 243, eflcup: 1093, epl: 337, europa: 280, laliga: 294, ligue1: 317, mls: 159, seriea: 358, ucl: 268 }
/**
 * A made-up answer with last season in it. `last` gives, per competition: `rows` (stored past matches with rows), `without` (stored ones with none:
 * [state, hours since the files were written, reason]), `unstored` (finished ones the fill could not store: [state, reason]), `inStore` (finished ones the store
 * holds, with rows), `unasked` (finished, never asked for), `others` (the season list's other statuses) and `tableRows` (the table's count, when it differs).
 */
function madeLast({ last = {}, fillAt = ago(20), pastAt = ago(0.5), fill = {}, past = {}, pastRows = {}, ...rest } = {}) {
  const a = made(rest)
  const fc = {}, pc = {}, notStored = [], inStore = [], withoutRows = []
  let id = 5000
  for (const slug of COMPETITIONS) {
    const spec = last[slug] ?? { rows: 30 }
    const n = spec.rows ?? 0
    const c = { listed: 0, byStatus: {}, finished: 0, stored: n, inStore: spec.inStore ?? 0, givenUp: 0, waiting: 0, toAsk: spec.unasked ?? 0 }
    const p = { stored: n, rows: n, stale: 0, refused: 0, waitingRows: 0, waitingFiles: 0 }
    for (const [state, h, reason] of spec.without ?? []) {
      p.stored++; p[PAST_STATE_FIELD[state]]++
      // a folder without its four files is not stored whole: the fill still has it to ask, with no refusal recorded
      if (state === 'waiting-files') c.toAsk++; else c.stored++
      withoutRows.push({ competition: slug, id: String(id++), state, reason: reason ?? null, stored: h === null ? null : ago(h) })
    }
    for (const [state, reason] of spec.unstored ?? []) {
      c[FILL_STATE_FIELD[state]]++
      notStored.push({ competition: slug, id: String(id++), state, reason: reason ?? 'player-stats_http_404', tries: state === 'given-up' ? 3 : 1, last: ago(30) })
    }
    for (let i = 0; i < c.inStore; i++) inStore.push({ competition: slug, id: String(id++) })
    c.finished = c.stored + c.inStore + c.givenUp + c.waiting + c.toAsk
    c.byStatus = { ...(c.finished ? { finished: c.finished } : {}), ...(spec.others ?? {}) }
    c.listed = Object.values(c.byStatus).reduce((x, y) => x + y, 0)
    fc[slug] = c; pc[slug] = p
    // the table: a made-up season of this year first (so a count read from the wrong season is another number), then last season's
    const tableRows = spec.tableRows ?? n + c.inStore
    a.table.competitions[slug] = { withRows: [], refused: 0, playerRows: 0, seasons: [], bySeason: { 1: { withRows: 7, refused: 0, playerRows: 210 }, [SEASON[slug]]: { withRows: tableRows, refused: p.refused, playerRows: tableRows * 30 } } }
  }
  a.fill = { lane: 'past-season-fill', at: fillAt, finished: 'finished', seasons: { ...SEASON }, counts: {}, competitions: fc, notStored, inStore, ...fill }
  a.past = { lane: 'players-past', at: pastAt, definition: 'made-up-1', matches: 0, partial: 0, outside: 0, shadowed: 0, rows: { lane: 'player-rows', failed: 0, stopped: null, error: null, ...pastRows }, competitions: pc, withoutRows, error: null, ...past }
  return a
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
  check('the first line carries the verdict and what was covered', /^player-rows-daily-check PASS at 2027-01-02T13:20:00\.000Z \(a made-up answer\): 238 of 240 stored matches have player rows, in 11 competitions; not counted yet: 1 stored under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions; in no count: a match the store never captured; last season: NOT JUDGED \(the relay's fill has left no record\)\n/.test(shown), shown.split('\n')[0])
  check('the recorded reasons and the full list are printed', /    1  given-up: player-stats: 404/.test(shown) && /    1  refused: a side has no starters/.test(shown) && /every stored match without rows \(3\):/.test(shown) && /epl\/1002  waiting-files  stored /.test(shown), shown.slice(-400))
  check('the competition line shows the share over the counted matches', /epl +41 +40 +38 +95\.0% +0 +1 +1 +0 +1 +0 +1\n/.test(shown), shown.split('\n').find(l => l.startsWith('epl')))
  const redShown = render(judge(made({ at: ago(9) }), NOW), { source: 'x', now: NOW, list: false })
  check('a failing result says FAIL first and names the finding', /^player-rows-daily-check FAIL /.test(redShown) && /\nFAIL the hourly pass is stalled/.test(redShown))

  // ── last season (rules 7 to 10) ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const notYet = judge(made(), NOW)
  check('before the fill has left a record, last season is not judged and not red', notYet.red.length === 0 && notYet.past.judged === false && notYet.past.finished === 0 && notYet.past.rows.length === 0)
  redIs('with no fill record, an error about the past matches is still red', made({ top: { past: { error: 'the past record did not decode' } } }), /^last season: the hourly pass reported an error about the past matches: the past record did not decode$/)
  clean('last season complete: clean', madeLast())
  const full = judge(madeLast(), NOW)
  check('the counts behind a clean last season are the made-up ones', full.past.judged === true && full.past.finished === 330 && full.past.withRows === 330 && full.past.rows.length === 11 && full.past.unasked === 0 && full.past.late === 0 && full.past.fillAt === ago(20) && full.past.pastAt === ago(0.5), JSON.stringify({ ...full.past, rows: undefined }).slice(0, 300))
  const withFill = f => { const a = madeLast(); f(a); return a }

  // rule 7: the two records are there, readable, recent and add up
  redIs('a fill record that did not decode', withFill(a => { a.fill = { error: 'the fill record did not decode' } }), /^last season: the fill's record is not readable \(the fill record did not decode\)$/)
  redIs('a fill record with no time', withFill(a => { a.fill.at = 'soon' }), /^last season: the fill's record is not readable$/)
  redIs('a record under the fill key that another pass wrote', withFill(a => { a.fill.lane = 'players-past' }), /^last season: the fill's record is not readable$/)
  redIs('the fill counts another status as finished', withFill(a => { a.fill.finished = 'ended' }), /^last season: the fill counts the status "ended" as finished, and this check knows only finished$/)
  redIs('the fill names no lists', withFill(a => { a.fill.notStored = null }), /^last season: the fill's record has no per-competition counts, no seasons or no lists$/)
  redIs('the fill names no seasons', withFill(a => { delete a.fill.seasons }), /no per-competition counts, no seasons or no lists/)
  redIs('the fill names no competitions', withFill(a => { a.fill.competitions = null }), /no per-competition counts, no seasons or no lists/)
  redIs('the fill names no list of the matches the store holds', withFill(a => { a.fill.inStore = undefined }), /no per-competition counts, no seasons or no lists/)
  redIs('a competition is missing from the fill', withFill(a => { delete a.fill.competitions.mls }), /^last season: the fill's competitions are not the 11 this check knows/)
  redIs('a season is missing from the fill', withFill(a => { delete a.fill.seasons.mls }), /^last season: the fill's competitions are not the 11 this check knows/)
  redIs('the fill lists a match in a state this check does not know', withFill(a => { a.fill.notStored.push({ competition: 'epl', id: '1', state: 'lost', reason: 'x', tries: 1, last: ago(1) }) }), /^last season: the fill's record lists 1 match\(es\) under a competition or a state this check does not know/)
  redIs('the fill lists a store-held match in a competition this check does not know', withFill(a => { a.fill.inStore.push({ competition: 'wc26', id: '1' }) }), /^last season: the fill's record lists 1 match/)
  redIs('the fill lists an unstored match in a competition this check does not know', withFill(a => { a.fill.notStored.push({ competition: 'wc26', id: '1', state: 'given-up', reason: 'x', tries: 3, last: ago(1) }) }), /^last season: the fill's record lists 1 match/)
  redIs('the fill lists an entry that is not a match', withFill(a => { a.fill.notStored.push(null) }), /^last season: the fill's record lists 1 match\(es\) under a competition or a state this check does not know \(first: null\)$/)
  redIs('the fill lists a store-held entry that is not a match', withFill(a => { a.fill.inStore.push(null) }), /^last season: the fill's record lists 1 match/)
  redIs('the fill has a record and the hourly pass left none of the past matches', withFill(a => { a.past = null }), /^last season: the hourly pass has left no readable record of the stored past matches$/)
  redIs('a past record that did not decode', withFill(a => { a.past = { error: 'the past record did not decode' } }), /no readable record of the stored past matches \(the past record did not decode\)$/)
  redIs('a past record with no time', withFill(a => { a.past.at = 'soon' }), /^last season: the hourly pass has left no readable record of the stored past matches$/)
  redIs('a record under the past key that another pass wrote', withFill(a => { a.past.lane = 'players' }), /^last season: the hourly pass has left no readable record of the stored past matches$/)
  clean('a past record exactly three hours old is not stalled', madeLast({ pastAt: ago(3) }))
  redIs('a past record three hours and one minute old', madeLast({ pastAt: ago(3 + 1 / 60) }), /^last season: the hourly pass's record of the past matches is of .* 3\.0 hours ago \(limit 3\.0\)$/)
  redIs('the pass reported an error about the past matches', madeLast({ past: { error: 'the listing of this season did not complete, so the past matches were not read' } }), /^last season: the hourly pass reported an error about the past matches: the listing of this season did not complete/)
  redIs('no result for the past matches written', madeLast({ past: { rows: null } }), /^last season: the hourly pass left no result for the past matches it wrote$/)
  redIs('writing the past matches reported an error', madeLast({ pastRows: { error: 'D1_ERROR' } }), /^last season: writing the past matches reported an error: D1_ERROR$/)
  redIs('a past match failed to write', madeLast({ pastRows: { failed: 3 } }), /^last season: the hourly pass failed to write 3 past match/)
  redIs('the past half says nothing about failures', madeLast({ pastRows: { failed: undefined } }), /failed to write undefined past match/)
  const timed = judge(madeLast({ pastRows: { stopped: 'time' } }), NOW)
  check('a pass that ran out of time on the past matches is a note, not a failure', timed.red.length === 0 && /last season: the last pass stopped taking past matches \(time\)/.test(timed.notes.join('\n')), JSON.stringify([timed.red, timed.notes]).slice(0, 300))
  redIs('the past record has no list', madeLast({ past: { withoutRows: 4 } }), /^last season: the hourly pass's record of the past matches has no per-competition counts or no list$/)
  redIs('the past record has no counts', madeLast({ past: { competitions: null } }), /has no per-competition counts or no list$/)
  redIs('a competition is missing from the past record', withFill(a => { delete a.past.competitions.ucl }), /^last season: the competitions in the hourly pass's record of the past matches are not the 11 this check knows$/)
  redIs('the past record lists an entry that is not a match', withFill(a => { a.past.withoutRows.push(null) }), /^last season: the hourly pass's record lists 1 past match\(es\) under a competition or a state this check does not know \(first: null\)$/)
  redIs('the past record lists a match in a competition this check does not know', withFill(a => { a.past.withoutRows.push({ competition: 'wc26', id: '1', state: 'refused', reason: 'x', stored: ago(1) }) }), /^last season: the hourly pass's record lists 1 past match/)
  redIs('the past record lists a match in a state this check does not know', withFill(a => { a.past.withoutRows.push({ competition: 'epl', id: '1', state: 'given-up', reason: 'x', stored: ago(1) }) }), /^last season: the hourly pass's record lists 1 past match\(es\) under a competition or a state this check does not know/)
  redIs('the table has no per-competition counts', withFill(a => { a.table.competitions = null }), /^last season: the answer's table has no per-competition counts$/)
  redIs('a fill count served as text', withFill(a => { a.fill.competitions.epl.finished = '30' }), /^epl, last season: the fill's counts are not whole numbers, or it names no season$/)
  redIs('a season that is not a number', withFill(a => { a.fill.seasons.epl = '337' }), /^epl, last season: the fill's counts are not whole numbers, or it names no season$/)
  redIs('statuses that do not add up to the listed matches', withFill(a => { a.fill.competitions.epl.listed = 99 }), /^epl, last season: the fill's statuses do not add up to its 99 listed and 30 finished matches$/)
  redIs('a finished count that is not the finished status', withFill(a => { a.fill.competitions.epl.byStatus = { finished: 29, postponed: 1 } }), /^epl, last season: the fill's statuses do not add up/)
  redIs('status counts that are not whole numbers, though they add up', withFill(a => { a.fill.competitions.epl.byStatus = { finished: 30, postponed: 1.5, cancelled: -1.5 } }), /^epl, last season: the fill's statuses do not add up/)
  redIs('a competition whose fill counts are missing', withFill(a => { a.fill.competitions.epl = null }), /^epl, last season: the fill's counts are not whole numbers, or it names no season$/)
  redIs('a competition whose fill names no statuses', withFill(a => { delete a.fill.competitions.epl.byStatus }), /^epl, last season: the fill's counts are not whole numbers, or it names no season$/)
  redIs('fill counts that do not add up to the finished matches', withFill(a => { a.fill.competitions.epl.stored = 28 }), /^epl, last season: the fill's counts do not add up: 28 stored, 0 held by the store, 0 given up, 0 waiting and 0 to ask are not its 30 finished matches$/)
  redIs('the fill counts a given-up match it does not list', (() => { const a = madeLast({ last: { epl: { rows: 39, unstored: [['given-up']] } } }); a.fill.notStored = []; return a })(), /^epl, last season: the fill counts 1 given up and lists 0$/)
  redIs('the fill counts a waiting match it does not list', (() => { const a = madeLast({ last: { epl: { rows: 39, unstored: [['waiting']] } } }); a.fill.notStored = []; return a })(), /^epl, last season: the fill counts 1 waiting and lists 0$/)
  redIs('the fill lists more matches to ask than it counts', withFill(a => { a.fill.notStored.push({ competition: 'epl', id: '1', state: 'to-ask', reason: 'event_http_500', tries: 1, last: ago(9) }) }), /^epl, last season: the fill counts 0 to ask and lists 1$/)
  redIs('the fill counts a store-held match it does not list', (() => { const a = madeLast({ last: { epl: { rows: 38, inStore: 2 } } }); a.fill.inStore.pop(); return a })(), /^epl, last season: the fill counts 2 held by the store and lists 1$/)
  redIs('a competition whose past counts are missing', withFill(a => { a.past.competitions.epl = null }), /^epl, last season: the counts in the hourly pass's record of the past matches are not whole numbers$/)
  redIs('a past count served as text', withFill(a => { a.past.competitions.epl.rows = '30' }), /^epl, last season: the counts in the hourly pass's record of the past matches are not whole numbers$/)
  redIs('the past record counts a refused match it does not list', (() => { const a = madeLast({ last: { epl: { rows: 39, without: [['refused', 50, 'the match events name no goal and the score has 2']] } } }); a.past.withoutRows = []; return a })(), /^epl, last season: the hourly pass's record counts 1 refused and lists 0$/)
  redIs('past counts that do not add up', withFill(a => { a.past.competitions.epl.stored = 35 }), /^epl, last season: the hourly pass's counts do not add up: 30 with rows and 0 without are not its 35 stored past matches$/)
  redIs('the table is not split by season', withFill(a => { delete a.table.competitions.epl.bySeason }), /^epl, last season: the table's counts are not split by season$/)
  redIs('a competition whose table counts are missing', withFill(a => { a.table.competitions.epl = null }), /^epl, last season: the table's counts are not split by season$/)
  redIs('a season whose table counts are missing', withFill(a => { a.table.competitions.epl.bySeason[337] = null }), /^epl, last season: the table's count for season 337 is not a whole number$/)
  redIs('the table count for the season is text', withFill(a => { a.table.competitions.epl.bySeason[337].withRows = '30' }), /^epl, last season: the table's count for season 337 is not a whole number$/)
  redIs('more matches with rows than the season list has finished', withFill(a => { a.table.competitions.epl.bySeason[337].withRows = 31 }), /^epl, last season: the table holds rows for 31 matches of season 337 and the season list has 30 finished$/)

  // rule 8: the 95% bar, per competition, over the matches the season list calls finished
  clean('38 of 40 is exactly 95%', madeLast({ last: { eflcup: { rows: 38, unstored: [['given-up'], ['given-up']] } } }))
  redIs('37 of 40 is under 95%', madeLast({ last: { eflcup: { rows: 37, unstored: [['given-up'], ['given-up'], ['given-up']] } } }), /^eflcup, last season: 37 of 40 finished matches have player rows \(92\.5%\), under 95%$/)
  redIs("the table's count is the numerator, whatever the pass's record says", madeLast({ last: { ucl: { rows: 30, tableRows: 20 } } }), /^ucl, last season: 20 of 30 finished matches have player rows \(66\.7%\), under 95%$/)
  redIs('matches the definition refused count against the bar', madeLast({ last: { ucl: { rows: 18, without: [['refused', 300, 'r'], ['refused', 300, 'r']] } } }), /^ucl, last season: 18 of 20 finished matches have player rows \(90\.0%\)/)
  redIs('matches the store holds are among the finished matches', madeLast({ last: { laliga: { rows: 30, inStore: 10, tableRows: 30 } } }), /^laliga, last season: 30 of 40 finished matches have player rows \(75\.0%\)/)
  clean('matches the store holds and has written count as having rows', madeLast({ last: { laliga: { rows: 30, inStore: 10 } } }))
  clean('a competition with no finished match last season is not red', madeLast({ last: { mls: { rows: 0, others: { postponed: 3 } } } }))
  const others = judge(madeLast({ last: { epl: { rows: 30, others: { postponed: 5, cancelled: 2 } } } }), NOW)
  check('matches the season list carries under another status are listed and not counted', others.red.length === 0 && others.past.rows.find(x => x.slug === 'epl').listed === 37 && others.past.rows.find(x => x.slug === 'epl').finished === 30 && others.past.finished === 330)
  redIs('a competition with no row in the table has none with rows', withFill(a => { delete a.table.competitions.epl }), /^epl, last season: 0 of 30 finished matches have player rows \(0\.0%\), under 95%$/)
  redIs('a season with no row in the table has none with rows', withFill(a => { delete a.table.competitions.epl.bySeason[337] }), /^epl, last season: 0 of 30 finished/)
  const twoSeasons = reds(madeLast({ comps: { ligue1: { rows: 9, without: [['given-up', 99, 'r']] } }, last: { ligue1: { rows: 9, unstored: [['given-up']] } } }))
  check('this season under the bar and last season under the bar are two findings', twoSeasons.length === 2 && /^ligue1: 9 of 10 stored/.test(twoSeasons[0]) && /^ligue1, last season: 9 of 10 finished/.test(twoSeasons[1]), JSON.stringify(twoSeasons).slice(0, 300))

  // rule 9: a finished match still to be asked for, with no recorded reason
  redIs('finished matches never asked for', madeLast({ last: { epl: { rows: 300, unasked: 2 }, mls: { rows: 500, unasked: 1 } } }), /^last season: 3 finished match\(es\) are still to be asked for and carry no recorded reason \(epl 2, mls 1\): the fill has not finished$/)
  clean('a finished match asked once, refused and due another try is named, and not red alone', madeLast({ last: { epl: { rows: 39, unstored: [['to-ask', 'event_http_500']] } } }))
  const pilot = reds(madeLast({ last: { epl: { rows: 3, unasked: 377 } } }))
  check('after a pilot, a competition is under the bar and its unasked matches are counted', pilot.length === 2 && /^epl, last season: 3 of 380 finished matches have player rows \(0\.8%\), under 95%$/.test(pilot[0]) && /^last season: 377 finished match\(es\) are still to be asked for .*\(epl 377\)/.test(pilot[1]), JSON.stringify(pilot).slice(0, 300))

  // rule 10: a stored past match with no rows and no recorded reason, a day after its files
  clean('a stored past match 23 hours after its files, still waiting for rows', madeLast({ last: { epl: { rows: 39, without: [['waiting-rows', 23]] } } }))
  clean('exactly 24 hours after its files is inside the grace', madeLast({ last: { epl: { rows: 39, without: [['waiting-rows', 24]] } } }))
  redIs('25 hours after its files and still no rows', madeLast({ last: { epl: { rows: 39, without: [['waiting-rows', 25]] } } }), /^last season: 1 stored past match\(es\) have no player rows and no recorded reason more than 24\.0 hours after their files were written: epl\/5000 \(waiting-rows, files written /)
  redIs('a stored past match whose files carry no time', madeLast({ last: { epl: { rows: 39, without: [['waiting-rows', null]] } } }), /files written at an unknown time/)
  const partial = reds(madeLast({ last: { epl: { rows: 39, without: [['waiting-files', 30, 'the fill stored 3 of its four files']] } } }))
  check('a folder without its four files, a day on: still to be asked for, and late', partial.length === 2 && /^last season: 1 finished match\(es\) are still to be asked for .*\(epl 1\)/.test(partial[0]) && /^last season: 1 stored past match\(es\) have no player rows .*epl\/5000 \(waiting-files/.test(partial[1]), JSON.stringify(partial).slice(0, 300))
  clean('a past match the definition refused is named and not red alone', madeLast({ last: { epl: { rows: 39, without: [['refused', 400, 'the match events name no goal and the score has 2']] } } }))
  const fifteen = judge(madeLast({ last: { mls: { rows: 500, without: Array.from({ length: 15 }, () => ['waiting-rows', 90]) } } }), NOW)
  check('fifteen late past matches: all counted, twelve shown, the rest pointed at', fifteen.red.length === 1 && /^last season: 15 stored past/.test(fifteen.red[0]) && /and 3 more \(--list\)/.test(fifteen.red[0]) && fifteen.past.late === 15, fifteen.red.join(' | ').slice(0, 200))

  // last season, printed
  const lastShown = render(judge(madeLast({ last: { epl: { rows: 56, inStore: 2, unstored: [['given-up', 'player-stats_http_404'], ['waiting', 'event_http_500']], without: [['refused', 300, 'the match events name no goal and the score has 2']], others: { postponed: 4 } } } }), NOW), { source: 'a made-up answer', now: NOW, list: true })
  check('the first line carries last season: how many of how many', /^player-rows-daily-check PASS at 2027-01-02T13:20:00\.000Z \(a made-up answer\): 220 of 220 stored matches have player rows, in 11 competitions; not counted yet: 0 stored under 24 hours ago and still waiting; not judged: 49 stored matches outside those competitions; in no count: a match the store never captured; last season: 358 of 361 finished matches have player rows\n/.test(lastShown), lastShown.split('\n')[0])
  check('the second line gives each season its own verdict', lastShown.split('\n')[1] === 'this season: PASS; last season: PASS', lastShown.split('\n')[1])
  check("last season's competition line shows the share over the finished matches", /\nepl +337 +65 +61 +58 +95\.1% +2 +1 +1 +0 +0 +1 +0 +0\n/.test(lastShown), lastShown.split('\n').find(l => /^epl +337/.test(l)))
  check("last season's reasons and named matches are printed", /\nlast season: the fill's record is of 2027-01-01T17:20:00\.000Z; the hourly pass's record of the stored past matches is of 2027-01-02T12:50:00\.000Z\n/.test(lastShown) && /    1  given-up: player-stats_http_404/.test(lastShown) && /    1  refused: the match events name no goal and the score has 2/.test(lastShown) && /last season, every named match without rows \(3\):/.test(lastShown) && /  epl\/5001  given-up  tries 3, last asked 2027-01-01T07:20:00\.000Z  player-stats_http_404/.test(lastShown) && /  epl\/5000  refused  files written /.test(lastShown), lastShown)
  const lastShort = render(judge(madeLast({ last: { epl: { rows: 56, inStore: 2, unstored: [['given-up', 'player-stats_http_404']] } } }), NOW), { source: 'x', now: NOW, list: false })
  check('without --list the named past matches are counted by reason and not printed one by one', /last season, finished matches without rows that a record names:/.test(lastShort) && !/every named match without rows/.test(lastShort), lastShort.slice(-300))
  const unjudged = render(judge(made(), NOW), { source: 'x', now: NOW, list: false })
  check('before the fill, the first two lines say last season was not judged', / last season: NOT JUDGED \(the relay's fill has left no record\)\n/.test(unjudged.split('\n')[0] + '\n') && unjudged.split('\n')[1] === 'this season: PASS; last season: NOT JUDGED' && !/last season: the fill's record is of/.test(unjudged), unjudged.split('\n').slice(0, 2).join(' | '))
  const unreadShown = render(judge({ ok: false }, NOW), { source: 'x', now: NOW, list: false })
  check('an answer that could not be read says last season was not judged either', / last season: NOT JUDGED \(the answer could not be read that far\)$/.test(unreadShown.split('\n')[0]) && unreadShown.split('\n')[1] === 'this season: FAIL; last season: NOT JUDGED', unreadShown.split('\n').slice(0, 2).join(' | '))
  const lastRedShown = render(judge(madeLast({ last: { epl: { rows: 3, unasked: 377 } } }), NOW), { source: 'x', now: NOW, list: false })
  check('a red last season alone: this season PASS, last season FAIL, the whole FAIL', /^player-rows-daily-check FAIL /.test(lastRedShown) && lastRedShown.split('\n')[1] === 'this season: PASS; last season: FAIL' && /\nFAIL epl, last season: 3 of 380/.test(lastRedShown), lastRedShown.split('\n').slice(0, 2).join(' | '))
  const thisRedShown = render(judge(madeLast({ at: ago(9) }), NOW), { source: 'x', now: NOW, list: false })
  check('a red this season alone: this season FAIL, last season PASS', thisRedShown.split('\n')[1] === 'this season: FAIL; last season: PASS', thisRedShown.split('\n')[1])

  // the exit codes, through child processes
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'player-rows-daily-'))
  const save = (name, a) => { const p = path.join(dir, name); fs.writeFileSync(p, typeof a === 'string' ? a : JSON.stringify(a)); return p }
  const iso = new Date(NOW).toISOString()
  const good = await run(['--answer-file', save('good.json', made()), '--now', iso])
  check('a clean saved answer exits 0 and says it is not a live read', good.code === 0 && /PASS at .*\(a saved answer, good\.json, NOT a live read\)/.test(good.out), good.out.slice(0, 200))
  const bad = await run(['--answer-file', save('bad.json', made({ comps: { epl: { rows: 40, without: [['waiting-files', 25]] } } })), '--now', iso])
  check('a saved answer with an overdue match exits 1', bad.code === 1 && /^player-rows-daily-check FAIL /.test(bad.out) && /\nFAIL 1 stored match/.test(bad.out), bad.out.slice(0, 200))
  const lastGood = await run(['--answer-file', save('last-good.json', madeLast()), '--now', iso])
  check('a saved answer with last season complete exits 0 and says so first', lastGood.code === 0 && /^player-rows-daily-check PASS .*; last season: 330 of 330 finished matches have player rows\n/.test(lastGood.out), lastGood.out.slice(0, 400))
  const lastBad = await run(['--answer-file', save('last-bad.json', madeLast({ last: { epl: { rows: 3, unasked: 377 } } })), '--now', iso])
  check('a saved answer with last season unfinished exits 1', lastBad.code === 1 && /^player-rows-daily-check FAIL /.test(lastBad.out) && /\nthis season: PASS; last season: FAIL\n/.test(lastBad.out) && /\nFAIL epl, last season: 3 of 380/.test(lastBad.out), lastBad.out.slice(0, 400))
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
  // last season (rules 7 to 10)
  ['last season is judged before the fill has left a record', "if (fill === null || fill === undefined) {", "if (fill === 'never') {"],
  ['with no fill record, an error about the past matches is dropped', "if (pastIs && past.error) found.push(", "if (false) found.push("],
  ['a record under the fill key that another pass wrote is accepted', "fill.lane !== FILL_LANE || ", ""],
  ['a fill record with no time is accepted', " || !Number.isFinite(Date.parse(fill.at))", ""],
  ['the fill may count another status as finished', "if (fill.finished !== FINISHED_STATUS) found.push(", "if (false) found.push("],
  ['a fill record without competitions is judged anyway', "if (!fc || ", "if ("],
  ['a fill record without seasons is judged anyway', "!seasons || ", ""],
  ['a fill record without its unstored list is judged anyway', "!Array.isArray(unstored) || ", ""],
  ['a fill record without its store-held list is judged anyway', " || !Array.isArray(held)", ""],
  ["the fill's competitions are not held to the eleven", "Object.keys(fc).sort().join() !== COMPETITIONS.join() || ", ""],
  ["the fill's seasons are not held to the eleven", " || Object.keys(seasons).sort().join() !== COMPETITIONS.join()", ""],
  ['an unstored match in an unknown state is accepted', " || !Object.hasOwn(FILL_STATE_FIELD, m.state)", ""],
  ['an unstored match in an unknown competition is accepted', "unstored.filter(m => !m || !COMPETITIONS.includes(m.competition) || ", "unstored.filter(m => !m || "],
  ['an unstored entry that is not a match is read', "unstored.filter(m => !m || ", "unstored.filter(m => "],
  ['a store-held match in an unknown competition is accepted', "held.filter(m => !m || !COMPETITIONS.includes(m.competition))", "held.filter(m => !m)"],
  ['a store-held entry that is not a match is read', "held.filter(m => !m || ", "held.filter(m => "],
  ['stray fill entries are not reported', "if (strayFill.length) found.push(", "if (false) found.push("],
  ['a missing past record is read', "if (!pastIs || ", "if ("],
  ['a record under the past key that another pass wrote is accepted', "past.lane !== PAST_LANE || ", ""],
  ['a past record with no time is accepted', " || !Number.isFinite(pastAt)) found.push(", ") found.push("],
  ['a stalled past record is accepted', "if (now - pastAt > LANE_MAX_AGE_MS) found.push(", "if (false) found.push("],
  ['a past record exactly three hours old is called stalled', "now - pastAt > LANE_MAX_AGE_MS", "now - pastAt >= LANE_MAX_AGE_MS"],
  ['an error in the past record is dropped', "    if (past.error) found.push(", "    if (false) found.push("],
  ['a past pass with no result is accepted', "if (!pr) found.push('last season: the hourly pass left no result for the past matches it wrote')", "if (!pr) void 0"],
  ['an error writing the past matches is dropped', "if (pr.error) found.push(", "if (false) found.push("],
  ['failed past writes are accepted', "if (pr.failed !== 0) found.push(", "if (false) found.push("],
  ['a past pass that says nothing about failures is accepted', "if (pr.failed !== 0) found.push(", "if (pr.failed > 0) found.push("],
  ['a pass that ran out of time on the past matches is red', "if (pr.stopped) said.push(", "if (pr.stopped) found.push("],
  ['the time stop on the past matches is not noted', "if (pr.stopped) said.push(", "if (false) said.push("],
  ['a past record without counts is judged anyway', "if (!past.competitions || ", "if ("],
  ['a past record without a list is judged anyway', " || !Array.isArray(past.withoutRows)) found.push(", ") found.push("],
  ["the past record's competitions are not held to the eleven", "else if (Object.keys(past.competitions).sort().join() !== COMPETITIONS.join()) found.push(", "else if (false) found.push("],
  ['a past match in an unknown state is accepted', " || !Object.hasOwn(PAST_STATE_FIELD, m.state)", ""],
  ['a past match in an unknown competition is accepted', "plist.filter(m => !m || !COMPETITIONS.includes(m.competition) || ", "plist.filter(m => !m || "],
  ['a past entry that is not a match is read', "plist.filter(m => !m || ", "plist.filter(m => "],
  ['stray past entries are not reported', "if (strayPast.length) found.push(", "if (false) found.push("],
  ['a table without per-competition counts is read', "if (!tcs) {", "if (false) {"],
  ['a competition whose fill counts are missing is read', "if (!c || !FILL_COUNT_FIELDS", "if (!FILL_COUNT_FIELDS"],
  ['fill counts that are not whole numbers are accepted', "!FILL_COUNT_FIELDS.every(k => isCount(c[k])) || ", ""],
  ['a competition whose fill names no statuses is read', "!c.byStatus || ", ""],
  ['a season that is not a whole number is accepted', " || !Number.isInteger(season)", ""],
  ['status counts that are not whole numbers are accepted', "!statuses.every(isCount) || ", ""],
  ['statuses that do not add up are accepted', "statuses.reduce((n, x) => n + x, 0) !== c.listed || ", ""],
  ['the finished count is not held to the finished status', " || (c.byStatus[FINISHED_STATUS] ?? 0) !== c.finished", ""],
  ['fill counts that do not add up are accepted', "if (c.stored + c.inStore + c.givenUp + c.waiting + c.toAsk !== c.finished) {", "if (false) {"],
  ['given-up matches need not be listed', "if (namedAs('given-up') !== c.givenUp) found.push(", "if (false) found.push("],
  ['waiting matches need not be listed', "if (namedAs('waiting') !== c.waiting) found.push(", "if (false) found.push("],
  ['more matches to ask may be listed than counted', "if (namedAs('to-ask') > c.toAsk) found.push(", "if (false) found.push("],
  ['store-held matches need not be listed', "if (heldHere !== c.inStore) found.push(", "if (false) found.push("],
  ['a competition whose past counts are missing is read', "if (!p || !PAST_COUNT_FIELDS", "if (!PAST_COUNT_FIELDS"],
  ['past counts that are not whole numbers are accepted', "!PAST_COUNT_FIELDS.every(k => isCount(p[k]))", "false"],
  ['the past record need not list what it counts', "if (n !== p[field]) found.push(", "if (false) found.push("],
  ['past counts that do not add up are accepted', "if (p.rows + p.refused + p.waitingRows + p.waitingFiles !== p.stored) {", "if (false) {"],
  ['a refused past match is late', "if (!PAST_WAITING.includes(m.state)) continue", "void 0"],
  ['the day of grace is not given to a past match', "const inGrace = Number.isFinite(filed) && now - filed <= GRACE_MS", "const inGrace = false"],
  ['a past match is late at exactly 24 hours', "now - filed <= GRACE_MS", "now - filed < GRACE_MS"],
  ['a past match whose files carry no time is not late', "Number.isFinite(filed) && now - filed <= GRACE_MS", "!Number.isFinite(filed) || now - filed <= GRACE_MS"],
  ['a past match is never late', "if (!inGrace) late.push(m)", "void 0"],
  ['late past matches are not reported', "if (late.length) {", "if (false) {"],
  ['the late past matches beyond twelve are not pointed at', "late.length > SHOWN ? ", "false ? "],
  ['a competition whose table counts are missing is read', "(!tc || !tc.bySeason)", "(!tc.bySeason)"],
  ['a table not split by season is read', "(!tc || !tc.bySeason)", "(!tc)"],
  ['a season whose table counts are missing is read', "(!ofSeason || !isCount(ofSeason.withRows))", "(!isCount(ofSeason.withRows))"],
  ['a table count that is not a whole number is accepted', "(!ofSeason || !isCount(ofSeason.withRows))", "(!ofSeason)"],
  ['the count of another season is read', "tc.bySeason[String(season)]", "tc.bySeason['1']"],
  ["the pass's count is the numerator", "const seasonRows = ofSeason ? ofSeason.withRows : 0", "const seasonRows = p ? p.rows : 0"],
  ['more rows than finished matches is accepted', "if (seasonRows > c.finished) found.push(", "if (false) found.push("],
  ['last season is never under the bar', "const short = seasonRows * 100 < BAR_PERCENT * c.finished", "const short = false"],
  ["last season's bar is not met at exactly 95%", "seasonRows * 100 < BAR_PERCENT * c.finished", "seasonRows * 100 <= BAR_PERCENT * c.finished"],
  ["last season's bar is 90%", "seasonRows * 100 < BAR_PERCENT * c.finished", "seasonRows * 100 < 90 * c.finished"],
  ['a named match to ask counts as never asked', "const unasked = Math.max(0, c.toAsk - namedAs('to-ask'))", "const unasked = c.toAsk"],
  ['finished matches never asked for are accepted', "if (toAsk.length) found.push(", "if (false) found.push("],
  ['the named unstored matches are not kept', "for (const m of mine) named.push({ ...m, from: 'fill' })", "void 0"],
  ['the named past matches are not kept', "named.push({ ...m, from: 'pass' })", "void 0"],
  ["last season's totals leave out the rows", "sum.withRows += seasonRows", "sum.withRows += 0"],
  ["last season's totals leave out the finished matches", "sum.finished += c.finished", "sum.finished += 0"],
  ['the count of late past matches is not returned', "late: late.length", "late: 0"],
  ["the time of the pass's past record is not returned", "pastAt: pc ? past.at : null", "pastAt: null"],
  ["last season's findings do not fail the check", "red.push(...past.red); ", ""],
  ["last season's notes are dropped", "notes.push(...past.notes)", "void 0"],
  ['the first line does not carry last season', "; last season: ${lastSeasonLine(v.past)}", ""],
  ['an unjudged last season is printed as counted', "p.judged ? `${p.withRows} of", "p ? `${p.withRows} of"],
  ['a red last season reads PASS on its own line', "(p && p.red.length ? 'FAIL' : ", "(false ? 'FAIL' : "],
  ['an unjudged last season reads PASS on its own line', "p && p.judged ? 'PASS' : 'NOT JUDGED'", "'PASS'"],
  ["this season's verdict takes last season's findings", "const ownRed = v.red.length - (v.past ? v.past.red.length : 0)", "const ownRed = v.red.length"],
  ["the line with each season's verdict is not printed", "out.push(`this season: ", "void (`this season: "],
  ["last season's records are printed before the fill", "if (p && p.judged) {", "if (p) {"],
  ["the times of last season's records are not printed", "out.push(`last season: the fill's record is of", "void (`last season: the fill's record is of"],
  ["last season's table is not printed", "if (p.rows.length) {", "if (false) {"],
  ["last season's reasons are not printed", "if (why.size) {", "if (false) {"],
  ['the named past matches are not printed under --list', "if (list && p.rest.length) {", "if (false) {"],
  ['the named past matches are printed without --list', "if (list && p.rest.length) {", "if (p.rest.length) {"],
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
