// A3 of docs/CC-CMD-2026-08-23-finality-dimension.md, the per-day tabulation: for each day, how many figures the relay's write-time record calls a mislabel (the two verdicts
// GAME-LEADER-WITH-SEASON-WINDOW and SEASON-LEADER-WITH-GAME-WINDOW) PRINTED BESIDE how many the stage 1 census calls GAME-LABELLED-SEASON for the same day. Owner, 2026-12-18:
// "We want whatever gets us the most information without deleting or overwriting anything." So this reads and records and changes nothing; every run writes a NEW dated file.
//
// THE TWO COUNTS ARE NOT ONE POPULATION, AND THE OUTPUT SAYS SO IN NUMBERS.
//   census   one row per count figure of the FINAL stored text of an NBA or NHL game brief of a final game; judged against the ESPN box score (game line, NHL year-to-date goals).
//   relay    one row per WRITE of a brief by the game-brief queue consumer (insert-only: a brief rewritten every 15 minutes is many rows, and an earlier text that was later replaced
//            is still there); judged against the prompt's own labelled leaders line ("Season leaders:" / "Game leaders:"), not against a box score.
// So the relay's mislabel figures are counted three ways (every write's row, distinct figures, briefs), the census's by its own denominator (figures that had a season value), and the
// two are joined on brief id: of the census's GAME-LABELLED-SEASON figures, how many did the relay flag at some write; of the relay's distinct mislabel figures, which census class
// does the same figure (same brief, player, value, unit) have in the final text, or none.
//
// THE DAY. The relay's own `date` is the date given at write time and is NOT the census day for a game that crosses UTC midnight (measured 2026-12-21: of 120 brief-and-date pairs of the
// census population, 57 had the census's day and 63 did not; one brief's rows moved from 2026-12-18 to 2026-12-19 at 00:00Z). So a relay row of a brief the census holds is counted under the
// CENSUS day of that brief; a relay row of any other brief is counted in a separate block under its own `date`, and none is dropped (Rule 91).
//
// Usage: node scripts/figure-window-per-day.mjs --self-test
//        node scripts/figure-window-per-day.mjs --census=outbox/figure-window-census-<stamp>.json [--out=outbox]   (reads the relay; writes outbox/figure-window-per-day-<UTC stamp>.json, never over an existing file)
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
/** The two verdicts of src/figure-window.js MISLABEL_VERDICTS (field-relay-nba). A copy, held to the relay's by scripts/check-figure-window-drift.mjs. */
export const MISLABEL_VERDICTS = ['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW']
/** The census classes that had a season value to compare: its own denominator (scripts/figure-window-census.mjs `tally`). */
export const CENSUS_SEASON_VALUE_CLASSES = ['GAME-LABELLED-SEASON', 'COULD-BE-EITHER', 'SEASON-OK', 'SEASON-DURING-THE-GAME', 'BOTH', 'MATCHES-NEITHER']

const count = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n }
/** The key of one figure across the two records: the brief, the player the pairing named, the number and its unit. Pure. */
export const figureKey = (briefId, player, value, unit) => [briefId, player ?? '', value, unit].join('|')

/**
 * @param censusRows rows of a census file (`rows`): { day, briefId, player, value, unit, window, class }
 * @param relayRows  rows of GET /quality/figure-window (`results`): { date, brief_id, coverage, figures:[{ player, value, unit, verdict }] }
 * Pure. Returns the per-day table, the block of relay rows outside the census population, and the join counts.
 */
export const tabulate = ({ censusRows, relayRows }) => {
  const dayOfBrief = new Map()
  for (const r of censusRows) if (!dayOfBrief.has(r.briefId)) dayOfBrief.set(r.briefId, r.day)
  const days = [...new Set(censusRows.map(r => r.day))].sort()
  const mk = () => ({
    census: { briefs: new Set(), figures: 0, seasonWindowed: 0, seasonValueKnown: 0, gameLabelledSeason: 0 },
    relay: { briefsRecorded: new Set(), writes: 0, comparedWrites: 0, figures: 0, mislabelFigureRows: {}, distinctMislabelFigures: {}, briefsWithMislabel: new Set() },
    join: { censusGameLabelledSeason: 0, ofThoseFlaggedByRelay: 0, relayDistinctMislabelByCensusClass: {} },
  })
  const per = Object.fromEntries(days.map(d => [d, mk()]))
  const censusClassesOf = new Map()   // figure key -> Set of census classes
  const censusGls = []                // { day, key }
  for (const r of censusRows) {
    const p = per[r.day]
    p.census.briefs.add(r.briefId); p.census.figures++
    if (r.window === 'THIS_SEASON') p.census.seasonWindowed++
    if (CENSUS_SEASON_VALUE_CLASSES.includes(r.class)) p.census.seasonValueKnown++
    const k = figureKey(r.briefId, r.player, r.value, r.unit)
    if (!censusClassesOf.has(k)) censusClassesOf.set(k, new Set())
    censusClassesOf.get(k).add(r.class)
    if (r.class === 'GAME-LABELLED-SEASON') { p.census.gameLabelledSeason++; censusGls.push({ day: r.day, key: k }) }
  }
  const outside = {}   // relay `date` -> { writes, comparedWrites, figures, mislabelFigureRows, briefs }
  const flaggedKeys = new Set()
  const distinctSeen = new Set()
  for (const w of relayRows) {
    const day = dayOfBrief.get(w.brief_id)
    const figs = w.figures ?? []
    if (day === undefined) {
      const o = (outside[w.date] ??= { writes: 0, comparedWrites: 0, figures: 0, mislabelFigureRows: {}, briefs: new Set() })
      o.writes++; if (w.coverage === 'compared') o.comparedWrites++
      o.figures += figs.length; o.briefs.add(w.brief_id)
      for (const f of figs) if (MISLABEL_VERDICTS.includes(f.verdict)) count(o.mislabelFigureRows, f.verdict)
      continue
    }
    const p = per[day].relay
    p.writes++; if (w.coverage === 'compared') p.comparedWrites++
    p.figures += figs.length; p.briefsRecorded.add(w.brief_id)
    for (const f of figs) {
      if (!MISLABEL_VERDICTS.includes(f.verdict)) continue
      count(p.mislabelFigureRows, f.verdict); p.briefsWithMislabel.add(w.brief_id)
      const k = figureKey(w.brief_id, f.player, f.value, f.unit)
      flaggedKeys.add(k)
      const dk = `${k}|${f.verdict}`
      if (!distinctSeen.has(dk)) {
        distinctSeen.add(dk); count(p.distinctMislabelFigures, f.verdict)
        const classes = censusClassesOf.get(k)
        if (!classes) count(per[day].join.relayDistinctMislabelByCensusClass, 'no census row for this figure')
        else for (const c of [...classes].sort()) count(per[day].join.relayDistinctMislabelByCensusClass, c)
      }
    }
  }
  for (const g of censusGls) { per[g.day].join.censusGameLabelledSeason++; if (flaggedKeys.has(g.key)) per[g.day].join.ofThoseFlaggedByRelay++ }
  const shown = Object.fromEntries(days.map(d => {
    const { census, relay, join } = per[d]
    return [d, {
      census: { briefs: census.briefs.size, figures: census.figures, seasonWindowed: census.seasonWindowed, seasonValueKnown: census.seasonValueKnown, gameLabelledSeason: census.gameLabelledSeason },
      relay: { briefsRecorded: relay.briefsRecorded.size, writes: relay.writes, comparedWrites: relay.comparedWrites, figures: relay.figures, mislabelFigureRows: relay.mislabelFigureRows, distinctMislabelFigures: relay.distinctMislabelFigures, briefsWithMislabel: relay.briefsWithMislabel.size },
      join,
    }]
  }))
  const outsideShown = Object.fromEntries(Object.keys(outside).sort().map(d => [d, { writes: outside[d].writes, comparedWrites: outside[d].comparedWrites, figures: outside[d].figures, mislabelFigureRows: outside[d].mislabelFigureRows, briefs: outside[d].briefs.size }]))
  const censusBriefsWithNoRelayRow = [...dayOfBrief.keys()].filter(b => !relayRows.some(w => w.brief_id === b)).length
  return { days: shown, outsideCensusPopulation: outsideShown, censusBriefs: dayOfBrief.size, censusBriefsWithNoRelayRow }
}

/** Sum the per-day table (the totals line). Pure. */
export const totals = t => {
  const z = { census: { briefs: 0, figures: 0, seasonWindowed: 0, seasonValueKnown: 0, gameLabelledSeason: 0 }, relay: { briefsRecorded: 0, writes: 0, comparedWrites: 0, figures: 0, mislabelFigureRows: {}, distinctMislabelFigures: {}, briefsWithMislabel: 0 }, join: { censusGameLabelledSeason: 0, ofThoseFlaggedByRelay: 0, relayDistinctMislabelByCensusClass: {} } }
  for (const d of Object.values(t.days)) {
    for (const k of Object.keys(z.census)) z.census[k] += d.census[k]
    for (const k of ['briefsRecorded', 'writes', 'comparedWrites', 'figures', 'briefsWithMislabel']) z.relay[k] += d.relay[k]
    for (const k of ['mislabelFigureRows', 'distinctMislabelFigures']) for (const [v, n] of Object.entries(d.relay[k])) count(z.relay[k], v, n)
    z.join.censusGameLabelledSeason += d.join.censusGameLabelledSeason; z.join.ofThoseFlaggedByRelay += d.join.ofThoseFlaggedByRelay
    for (const [c, n] of Object.entries(d.join.relayDistinctMislabelByCensusClass)) count(z.join.relayDistinctMislabelByCensusClass, c, n)
  }
  return z
}

/** One printed line per day, the two counts beside each other. Pure. */
export const lines = t => {
  const m = o => MISLABEL_VERDICTS.map(v => o[v] ?? 0).join('/')
  const out = [`day         | census: figs, season-valued, GAME-LABELLED-SEASON | relay: briefs, writes, distinct mislabel figs (G-L-S-W/S-L-G-W), mislabel rows | join: census GLS flagged by relay`]
  for (const [d, x] of Object.entries(t.days)) out.push(`${d}  | ${x.census.figures}, ${x.census.seasonValueKnown}, ${x.census.gameLabelledSeason} | ${x.relay.briefsRecorded}, ${x.relay.writes}, ${m(x.relay.distinctMislabelFigures)}, ${m(x.relay.mislabelFigureRows)} | ${x.join.ofThoseFlaggedByRelay} of ${x.join.censusGameLabelledSeason}`)
  const s = totals(t)
  out.push(`ALL         | ${s.census.figures}, ${s.census.seasonValueKnown}, ${s.census.gameLabelledSeason} | ${s.relay.briefsRecorded}, ${s.relay.writes}, ${m(s.relay.distinctMislabelFigures)}, ${m(s.relay.mislabelFigureRows)} | ${s.join.ofThoseFlaggedByRelay} of ${s.join.censusGameLabelledSeason}`)
  return out
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  const C = (day, briefId, player, value, unit, window, cls) => ({ day, briefId, player, value, unit, window, class: cls })
  const F = (player, value, unit, verdict) => ({ player, value, unit, verdict })
  const W = (date, brief_id, coverage, ...figures) => ({ date, brief_id, coverage, figures })
  const censusRows = [
    C('2026-12-18', 'b1', 'Matt Boldy', 1, 'goal', 'THIS_SEASON', 'GAME-LABELLED-SEASON'),
    C('2026-12-18', 'b1', 'Matt Boldy', 3, 'assist', 'GAME', 'GAME-OK'),
    C('2026-12-18', 'b2', 'Deni Avdija', 22, 'point', 'THIS_SEASON', 'EQUALS-GAME-LINE-NO-SEASON-VALUE'),
    C('2026-12-19', 'b3', 'Timo Meier', 2, 'goal', 'THIS_SEASON', 'GAME-LABELLED-SEASON'),
    C('2026-12-19', 'b3', 'Timo Meier', 12, 'goal', 'THIS_SEASON', 'SEASON-OK'),
    C('2026-12-19', 'b4', 'Leon Draisaitl', 2, 'goal', 'THIS_SEASON', 'COULD-BE-EITHER'),
    C('2026-12-20', 'b5', 'Nils Hoglander', 1, 'goal', 'THIS_SEASON', 'GAME-LABELLED-SEASON'),
  ]
  const relayRows = [
    // b1: three writes; the third and fourth flag Boldy's goal (same figure twice = one distinct figure, two rows); the date is the day AFTER the census day (crossed UTC midnight)
    W('2026-12-18', 'b1', 'compared', F('Matt Boldy', 1, 'goal', 'GAME-LEADER-GAME-WINDOW')),
    W('2026-12-19', 'b1', 'compared', F('Matt Boldy', 1, 'goal', 'GAME-LEADER-WITH-SEASON-WINDOW')),
    W('2026-12-19', 'b1', 'compared', F('Matt Boldy', 1, 'goal', 'GAME-LEADER-WITH-SEASON-WINDOW'), F('Matt Boldy', 9, 'point', 'VALUE-DIFFERS')),
    // b2: a write with no mislabel, and a write with no comparator (a write that is not 'compared' is still a write)
    W('2026-12-18', 'b2', 'compared', F('Deni Avdija', 22, 'point', 'SEASON-LEADER-SEASON-WINDOW')),
    W('2026-12-18', 'b2', 'no-comparator'),
    // b3: flags Meier's 2 goals (census GLS) and a figure the final text no longer has (7 assists); flags his 12 goals under BOTH verdicts (two distinct figures, one census class)
    W('2026-12-19', 'b3', 'compared', F('Timo Meier', 2, 'goal', 'GAME-LEADER-WITH-SEASON-WINDOW'), F('Timo Meier', 7, 'assist', 'GAME-LEADER-WITH-SEASON-WINDOW'), F('Timo Meier', 12, 'goal', 'GAME-LEADER-WITH-SEASON-WINDOW')),
    W('2026-12-19', 'b3', 'compared', F('Timo Meier', 12, 'goal', 'SEASON-LEADER-WITH-GAME-WINDOW')),
    // b4 has no relay row at all (counted, not hidden). b5: the census calls Hoglander's goal a mislabel and the relay never flagged it (the join must not call it flagged). b9 is a brief the census does not hold: it is outside, by the relay's own date
    W('2026-12-20', 'b5', 'compared', F('Nils Hoglander', 1, 'goal', 'GAME-LEADER-GAME-WINDOW')),
    W('2026-12-19', 'b9', 'no-comparator', F(null, 5, 'point', 'NO-COMPARATOR')),
    W('2026-12-20', 'b9', 'compared', F('Someone', 1, 'goal', 'GAME-LEADER-WITH-SEASON-WINDOW')),
  ]
  const t = tabulate({ censusRows, relayRows })
  eq('per-day census side: briefs, figures, season-windowed, season-valued, GAME-LABELLED-SEASON', [t.days['2026-12-18'].census, t.days['2026-12-19'].census],
    [{ briefs: 2, figures: 3, seasonWindowed: 2, seasonValueKnown: 1, gameLabelledSeason: 1 }, { briefs: 2, figures: 3, seasonWindowed: 3, seasonValueKnown: 3, gameLabelledSeason: 1 }])
  eq('a relay row is counted under the CENSUS day of its brief, not its own date (b1 rows dated 12-19 sit on 12-18; the b2 write with no comparator is a write, not a compared one)', [t.days['2026-12-18'].relay.writes, t.days['2026-12-18'].relay.briefsRecorded, t.days['2026-12-18'].relay.comparedWrites], [5, 2, 4])
  eq('mislabel rows are every write; distinct figures count one per (brief, player, value, unit, verdict)', [t.days['2026-12-18'].relay.mislabelFigureRows, t.days['2026-12-18'].relay.distinctMislabelFigures, t.days['2026-12-18'].relay.briefsWithMislabel],
    [{ 'GAME-LEADER-WITH-SEASON-WINDOW': 2 }, { 'GAME-LEADER-WITH-SEASON-WINDOW': 1 }, 1])
  eq('both verdicts are tabulated, each by its own name, and a figure flagged under both verdicts is two distinct figures (12-19: Meier 12 goals)', [t.days['2026-12-19'].relay.distinctMislabelFigures, t.days['2026-12-19'].relay.mislabelFigureRows],
    [{ 'GAME-LEADER-WITH-SEASON-WINDOW': 3, 'SEASON-LEADER-WITH-GAME-WINDOW': 1 }, { 'GAME-LEADER-WITH-SEASON-WINDOW': 3, 'SEASON-LEADER-WITH-GAME-WINDOW': 1 }])
  eq('figures counts every figure of every write, a mislabel or not', [t.days['2026-12-18'].relay.figures, t.days['2026-12-19'].relay.figures], [5, 4])
  eq('join: a census GAME-LABELLED-SEASON figure the relay flagged at some write counts, one it did not is still in the denominator (12-20: Hoglander, written, never flagged)', [t.days['2026-12-20'].join.ofThoseFlaggedByRelay, t.days['2026-12-20'].join.censusGameLabelledSeason], [0, 1])
  eq('join: both days that were flagged', [t.days['2026-12-18'].join.ofThoseFlaggedByRelay, t.days['2026-12-18'].join.censusGameLabelledSeason, t.days['2026-12-19'].join.ofThoseFlaggedByRelay, t.days['2026-12-19'].join.censusGameLabelledSeason], [1, 1, 1, 1])
  eq('join: a relay mislabel figure takes the census class of the same figure, or says there is none', [t.days['2026-12-19'].join.relayDistinctMislabelByCensusClass], [{ 'GAME-LABELLED-SEASON': 1, 'no census row for this figure': 1, 'SEASON-OK': 2 }])
  eq('a relay row of a brief the census does not hold is outside, by the relay\'s own date, and its mislabel is counted there', t.outsideCensusPopulation,
    { '2026-12-19': { writes: 1, comparedWrites: 0, figures: 1, mislabelFigureRows: {}, briefs: 1 }, '2026-12-20': { writes: 1, comparedWrites: 1, figures: 1, mislabelFigureRows: { 'GAME-LEADER-WITH-SEASON-WINDOW': 1 }, briefs: 1 } })
  eq('census briefs with no relay row at all are counted (b4)', [t.censusBriefs, t.censusBriefsWithNoRelayRow], [5, 1])
  eq('every relay write is somewhere: per-day writes + outside writes = all writes', Object.values(t.days).reduce((n, d) => n + d.relay.writes, 0) + Object.values(t.outsideCensusPopulation).reduce((n, d) => n + d.writes, 0), relayRows.length)
  const s = totals(t)
  eq('totals sum the days', [s.census.figures, s.census.gameLabelledSeason, s.relay.writes, s.relay.distinctMislabelFigures, s.join.ofThoseFlaggedByRelay, s.join.censusGameLabelledSeason],
    [7, 3, 8, { 'GAME-LEADER-WITH-SEASON-WINDOW': 4, 'SEASON-LEADER-WITH-GAME-WINDOW': 1 }, 2, 3])
  eq('the printed lines carry the two counts beside each other for each day and a total', lines(t).slice(1), [
    '2026-12-18  | 3, 1, 1 | 2, 5, 1/0, 2/0 | 1 of 1',
    '2026-12-19  | 3, 3, 1 | 1, 2, 3/1, 3/1 | 1 of 1',
    '2026-12-20  | 1, 1, 1 | 1, 1, 0/0, 0/0 | 0 of 1',
    'ALL         | 7, 5, 3 | 4, 8, 4/1, 5/1 | 2 of 3'])
  eq('the verdict list is the relay\'s two', MISLABEL_VERDICTS, ['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW'])
  eq('the census denominator is the six classes that had a season value', CENSUS_SEASON_VALUE_CLASSES.length, 6)
  eq('an empty relay read tabulates to zeros and still lists every census day', Object.values(tabulate({ censusRows, relayRows: [] }).days).map(d => d.relay.writes), [0, 0, 0])
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', t.days['2026-12-18'].relay.writes, 99)
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('figure-window-per-day self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── the read (not run by --self-test) ────────────────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=')
  const censusPath = arg('census', '')
  if (!censusPath) { console.error('--census=<a census file from scripts/figure-window-census.mjs> is required: its days are the window.'); process.exit(2) }
  const census = JSON.parse(readFileSync(censusPath, 'utf8'))
  const days = [...new Set(census.rows.map(r => r.day))].sort()
  if (days.length === 0) { console.error(`${censusPath} has no rows: there is no window to tabulate.`); process.exit(2) }
  // the relay's `date` can run past the census day (a game that crosses UTC midnight), so the day after the last census day is read too
  const last = new Date(Date.parse(`${days[days.length - 1]}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  const dates = [...new Set([...days, last])]
  const relayRows = [], reads = {}, failures = []
  for (const date of dates) {
    let offset = 0, total = null, got = 0
    for (;;) {
      const r = await getJson(`${RELAY}/quality/figure-window?date=${date}&limit=200&offset=${offset}`)
      if (r.status !== 200 || !r.body?.ok) { failures.push({ date, offset, status: r.status }); break }
      total = r.body.total; got += r.body.results.length; relayRows.push(...r.body.results)
      if (!r.body.hasMore || r.body.results.length === 0) break
      offset += r.body.results.length
    }
    reads[date] = { routeTotal: total, rowsRead: got }
  }
  const t = tabulate({ censusRows: census.rows, relayRows })
  const rowsRead = relayRows.length, routeTotal = Object.values(reads).reduce((n, r) => n + (r.routeTotal ?? 0), 0)
  const out = {
    generatedAt: new Date().toISOString(), relay: RELAY, censusFile: censusPath, censusCoverage: census.coverage,
    coverage: `census window ${days[0]}..${days[days.length - 1]} (ET days of the census file; ${t.censusBriefs} briefs, ${census.rows.length} figures); relay record read for date(s) ${dates.join(', ')}: ${rowsRead} of ${routeTotal} rows the route reports for those dates, ${failures.length} failed page read(s); ${t.censusBriefsWithNoRelayRow} census briefs have no relay row (the relay record is written only by the game-brief queue consumer); every relay row is in a day below or in outsideCensusPopulation`,
    reads, failures, totals: totals(t), ...t,
  }
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/figure-window-per-day-${stamp}.json`
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(`wrote ${path}`); console.log(out.coverage); console.log(lines(t).join('\n'))
  console.log(`outside the census population (relay rows by their own date): ${JSON.stringify(t.outsideCensusPopulation)}`)
  console.log(`join, all days: relay distinct mislabel figures by the census class of the same figure: ${JSON.stringify(out.totals.join.relayDistinctMislabelByCensusClass)}`)
  if (failures.length) { console.error(`FAILED page reads: ${JSON.stringify(failures)}`); process.exit(1) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
