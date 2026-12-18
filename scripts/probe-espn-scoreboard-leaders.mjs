#!/usr/bin/env node
// probe-espn-scoreboard-leaders.mjs: what do ESPN's scoreboard `leaders` look like for NBA and NHL events that have not started, are in play and are over?
//
// WHY (A3 stage 2, docs/CC-CMD-2026-08-23-finality-dimension.md, owner choice 2026-12-18: "A, and B only if the question is left open"). Comparator A is the prompt's own labelled
// lines. field-relay-nba src/game-line.js buildGameLine renders `${state === 'pre' ? 'Season' : 'Game'} leaders: TEAM: Name displayValue cat, ... · TEAM2: ...` from each competitor's
// scoreboard `leaders` (the cron's own fetch: src/index.js:10123, `${ESPN_API_BASE}/sports/${sport}/${league}/scoreboard?dates=${espnDate}`, no headers). The probe of 2026-12-18 found NO
// committed capture of that shape (the lab's gio-* records are the relay's own normalised leaders, and the summary's `leaders` is a different object), and ESPN is not reachable from the
// authoring sandbox. A record that parses a line whose real text nobody has read would be written from memory (Rule 87), so this reads it, from a runner.
//
// WHAT IT READS: for NBA and NHL, the scoreboard of the Eastern-time day and the two days before it, bare (the cron sends no headers). Each event is trimmed to its status and, per competitor,
// the `leaders` categories with their first three leaders (buildGameLine reads only the first). Nothing is rendered here: the relay's own buildGameLine is run over the captured events
// afterwards, so the line a prompt carried is produced by the code that produced it, not by a copy.
//
// CONTROLS: POSITIVE, at least one event must come back for NBA or NHL (a probe that read no event is blind and exits 1). NEGATIVE, a league path that does not exist must not answer with
// events. A broken control makes the run exit 1: its other rows then say nothing.
//
// COVERAGE (Rule 91) is printed in the result: leagues, days, events read, events with leaders, per state. NOT read: any other league, any day outside the three, the summary endpoint, and
// what the relay's own fetch returns from the Worker's egress (this reads from a runner).
//
//   node scripts/probe-espn-scoreboard-leaders.mjs --self-test
//   node scripts/probe-espn-scoreboard-leaders.mjs --live [--out outbox/espn-scoreboard-leaders-<stamp>]
import { writeFileSync } from 'node:fs'
import { isMain } from './checks.mjs'

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
export const LEAGUES = [['basketball', 'nba', 'NBA'], ['hockey', 'nhl', 'NHL']]
export const NEGATIVE = ['hockey', 'no-such-league']

/** The Eastern-time day of `now` and the two before it, as ESPN's YYYYMMDD. Dates are stepped on the calendar at noon UTC, not by 24-hour subtraction, so a clock change cannot skip a day. */
export const dayKeys = (now, n = 3) => {
  const et = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const base = Date.parse(`${et}T12:00:00Z`)
  return Array.from({ length: n }, (_, i) => new Date(base - i * 86400000).toISOString().slice(0, 10).replace(/-/g, ''))
}

/** One scoreboard event, cut down to what the prompt's leaders line is built from. */
export const trimEvent = ev => {
  const comp = ev?.competitions?.[0]
  return {
    id: ev?.id ?? null,
    name: ev?.shortName ?? ev?.name ?? null,
    state: comp?.status?.type?.state ?? null,
    description: comp?.status?.type?.description ?? null,
    competitors: (comp?.competitors ?? []).map(c => ({
      homeAway: c.homeAway ?? null,
      abbr: c.team?.abbreviation ?? null,
      score: c.score ?? null,
      leaders: (c.leaders ?? []).map(l => ({
        name: l.name ?? null, displayName: l.displayName ?? null, shortDisplayName: l.shortDisplayName ?? null, abbreviation: l.abbreviation ?? null,
        leaders: (l.leaders ?? []).slice(0, 3).map(x => ({ displayValue: x.displayValue ?? null, value: x.value ?? null, athlete: x.athlete?.displayName ?? null, team: x.team?.abbreviation ?? null })),
      })),
    })),
  }
}

const hasLeaders = e => e.competitors.some(c => c.leaders.length > 0)

/** Per league and state: events, events with leaders, the category names seen and one rendered example of the first leader of the first category. */
export const summarise = rows => {
  const out = {}
  for (const { league, event } of rows) {
    const key = `${league} ${event.state ?? 'unknown'}`
    const s = (out[key] ??= { events: 0, withLeaders: 0, categories: {}, example: null })
    s.events++
    if (hasLeaders(event)) {
      s.withLeaders++
      for (const c of event.competitors) for (const l of c.leaders) {
        const cat = l.shortDisplayName || l.abbreviation || l.name || '?'
        s.categories[cat] = (s.categories[cat] ?? 0) + 1
        const top = l.leaders[0]
        if (!s.example && top?.athlete) s.example = `${c.abbr}: ${top.athlete} ${top.displayValue} ${cat} (name=${l.name}, displayName=${l.displayName})`
      }
    }
  }
  return out
}

/** exit 1 when the probe was blind (no event read) or a control broke. */
export const verdictOf = ({ eventsRead, negativeEvents }) => {
  const problems = []
  if (eventsRead === 0) problems.push('POSITIVE control broke: no NBA or NHL event came back, so every row below is blind')
  if (negativeEvents > 0) problems.push('NEGATIVE control broke: a league that does not exist answered with events')
  return { ok: problems.length === 0, problems }
}

const getJson = async (fetchFn, url) => {
  try {
    const r = await fetchFn(url, { signal: AbortSignal.timeout(20000) })
    return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null }
  } catch (e) { return { status: 0, body: null, error: String(e.message ?? e) } }
}

/** The whole read, with the network and the pause injected so the self-test can run it. */
export const readAll = async ({ now, fetchFn, pause = () => Promise.resolve() }) => {
  const days = dayKeys(now)
  const rows = [], reads = []
  for (const [sport, league, label] of LEAGUES) {
    for (const day of days) {
      const r = await getJson(fetchFn, `${ESPN}/${sport}/${league}/scoreboard?dates=${day}`)
      const events = Array.isArray(r.body?.events) ? r.body.events : []
      reads.push({ league: label, day, status: r.status, events: events.length, ...(r.error ? { error: r.error } : {}) })
      for (const ev of events) rows.push({ league: label, day, event: trimEvent(ev) })
      await pause()
    }
  }
  const neg = await getJson(fetchFn, `${ESPN}/${NEGATIVE[0]}/${NEGATIVE[1]}/scoreboard?dates=${days[0]}`)
  const negativeEvents = Array.isArray(neg.body?.events) ? neg.body.events.length : 0
  const summary = summarise(rows)
  const verdict = verdictOf({ eventsRead: rows.length, negativeEvents })
  const withLeaders = rows.filter(r => hasLeaders(r.event)).length
  const coverage = `read ${LEAGUES.map(l => l[2]).join(' and ')} scoreboards for ${days.join(', ')} (ET): ${rows.length} events, ${withLeaders} with leaders; ${reads.filter(r => r.status !== 200).length} of ${reads.length} reads were not HTTP 200. NOT read: any other league, any other day, the summary endpoint, the Worker's own egress.`
  return { generatedAt: now.toISOString(), days, coverage, reads, negative: { path: `${NEGATIVE[0]}/${NEGATIVE[1]}`, status: neg.status, events: negativeEvents }, summary, verdict, rows }
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  eq('the ET day of 01:30 UTC on the 18th is the 17th, with the two before it', dayKeys(new Date('2026-12-18T01:30:00Z')), ['20261217', '20261216', '20261215'])
  eq('the ET day of 15:00 UTC on the 1st is the 1st, and the days step back across a month end', dayKeys(new Date('2026-12-01T15:00:00Z')), ['20261201', '20261130', '20261129'])
  eq('a day count of 1 is one day', dayKeys(new Date('2026-12-18T15:00:00Z'), 1), ['20261218'])
  eq('the day does not skip across the November clock change (the 1st is 05:00 UTC at 00:00 ET after the change)', dayKeys(new Date('2026-11-02T06:00:00Z')), ['20261102', '20261101', '20261031'])
  const ev = { id: '9', shortName: 'EDM @ DAL', competitions: [{ status: { type: { state: 'in', description: 'In Progress' } }, competitors: [
    { homeAway: 'home', score: '2', team: { abbreviation: 'DAL' }, leaders: [{ name: 'goals', displayName: 'Goals', shortDisplayName: 'G', abbreviation: 'G', leaders: [
      { displayValue: '1', value: 1, athlete: { displayName: 'Jason Robertson' }, team: { abbreviation: 'DAL' } }, { displayValue: '1', value: 1, athlete: { displayName: 'Matt Duchene' } },
      { displayValue: '0', value: 0, athlete: { displayName: 'C' } }, { displayValue: '0', value: 0, athlete: { displayName: 'D' } }] }] },
    { homeAway: 'away', score: '3', team: { abbreviation: 'EDM' } }] }] }
  const t = trimEvent(ev)
  eq('state and description are the competition status', [t.state, t.description], ['in', 'In Progress'])
  eq('a competitor keeps its abbreviation, score and home or away', t.competitors.map(c => [c.abbr, c.score, c.homeAway]), [['DAL', '2', 'home'], ['EDM', '3', 'away']])
  eq('a category keeps name, displayName, shortDisplayName and abbreviation', [t.competitors[0].leaders[0].name, t.competitors[0].leaders[0].displayName, t.competitors[0].leaders[0].shortDisplayName, t.competitors[0].leaders[0].abbreviation], ['goals', 'Goals', 'G', 'G'])
  eq('only the first three leaders of a category are kept', t.competitors[0].leaders[0].leaders.map(x => x.athlete), ['Jason Robertson', 'Matt Duchene', 'C'])
  eq('a competitor with no leaders has an empty list, not a missing one', t.competitors[1].leaders, [])
  eq('an event with no competition reads as state null and no competitors', [trimEvent({ id: '1' }).state, trimEvent({ id: '1' }).competitors], [null, []])
  const s = summarise([{ league: 'NHL', event: t }, { league: 'NHL', event: trimEvent({ id: '2', competitions: [{ status: { type: { state: 'in' } }, competitors: [{ team: { abbreviation: 'X' } }] }] }) }, { league: 'NBA', event: trimEvent({ id: '3' }) }])
  eq('events are counted per league and state, and an event with no leaders is counted but not as having them', [s['NHL in'].events, s['NHL in'].withLeaders, s['NBA unknown'].events, s['NBA unknown'].withLeaders], [2, 1, 1, 0])
  eq('a category is named by its short name', s['NHL in'].categories, { G: 1 })
  eq('the example shows the first leader of the first category with the raw category names', s['NHL in'].example, 'DAL: Jason Robertson 1 G (name=goals, displayName=Goals)')
  eq('summarising nothing is empty', summarise([]), {})
  eq('a probe that read no event is blind', verdictOf({ eventsRead: 0, negativeEvents: 0 }).ok, false)
  eq('a league that does not exist answering with events breaks the negative control', verdictOf({ eventsRead: 5, negativeEvents: 2 }).ok, false)
  eq('events read and none from the league that does not exist is a pass', verdictOf({ eventsRead: 5, negativeEvents: 0 }), { ok: true, problems: [] })
  // the whole read, with a fake network: NBA returns an event on one day only, NHL returns the event above, the league that does not exist 404s
  const calls = []
  const fakeFetch = async url => {
    calls.push(url)
    const ok = b => ({ ok: true, status: 200, json: async () => b })
    if (url.includes('no-such-league')) return { ok: false, status: 404, json: async () => ({}) }
    if (url.includes('/nhl/') && url.endsWith('20261217')) return ok({ events: [ev] })
    if (url.includes('/nba/') && url.endsWith('20261216')) return ok({ events: [{ id: '5', competitions: [{ status: { type: { state: 'post' } }, competitors: [] }] }] })
    return ok({ events: [] })
  }
  const run = readAll({ now: new Date('2026-12-18T15:00:00Z'), fetchFn: fakeFetch })
  return run.then(r => {
    eq('every league is read for every one of the three days, then the negative control: 7 reads', calls.length, 7)
    eq('the URLs are ESPN\'s scoreboard with ?dates=YYYYMMDD and no other query', calls.slice(0, 3), [`${ESPN}/basketball/nba/scoreboard?dates=20261218`, `${ESPN}/basketball/nba/scoreboard?dates=20261217`, `${ESPN}/basketball/nba/scoreboard?dates=20261216`])
    eq('two events were read and one has leaders', [r.rows.length, r.rows.filter(x => hasLeaders(x.event)).length], [2, 1])
    eq('the verdict passes and the negative control read zero events', [r.verdict.ok, r.negative.events, r.negative.status], [true, 0, 404])
    eq('the coverage line names the days, the counts and what was not read (the negative control 404 is not a failed read)', /20261218, 20261217, 20261216 \(ET\): 2 events, 1 with leaders; 0 of 6 reads were not HTTP 200\. NOT read:/.test(r.coverage), true)
    // Rule 90: a wrong expectation must be refused, or this self-test cannot fail
    const n0 = bad.length; eq('MUST-FAIL', dayKeys(new Date('2026-12-18T15:00:00Z'), 1), ['20261217'])
    if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
    if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
    console.log('probe-espn-scoreboard-leaders self-test: ok (the deliberately wrong expectation was refused)')
    console.log(`${checks}/${checks} checks passed`)
  })
}

const live = async args => {
  const i = args.indexOf('--out')
  const base = i >= 0 ? args[i + 1] : `outbox/espn-scoreboard-leaders-${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`
  const r = await readAll({ now: new Date(), fetchFn: fetch, pause: () => new Promise(res => setTimeout(res, 400)) })
  const txt = [
    `espn-scoreboard-leaders ${r.generatedAt}`, r.coverage, '',
    ...Object.entries(r.summary).map(([k, v]) => `${k}: ${v.events} events, ${v.withLeaders} with leaders, categories ${JSON.stringify(v.categories)}; example ${v.example ?? '(none)'}`),
    '', `negative control (${r.negative.path}): HTTP ${r.negative.status}, ${r.negative.events} events`,
    r.verdict.ok ? 'verdict: ok' : `verdict: FAIL, ${r.verdict.problems.join('; ')}`,
  ].join('\n') + '\n'
  writeFileSync(`${base}.json`, JSON.stringify(r, null, 1) + '\n', { flag: 'wx' })
  writeFileSync(`${base}.txt`, txt, { flag: 'wx' })
  console.log(txt)
  process.exit(r.verdict.ok ? 0 : 1)
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) await selfTest()
  else if (args.includes('--live')) await live(args)
  else { console.error('usage: probe-espn-scoreboard-leaders.mjs --self-test | --live [--out base]'); process.exit(2) }
}
