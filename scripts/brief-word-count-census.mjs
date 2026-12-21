// A7 of docs/CC-CMD-2026-08-23-finality-dimension.md, enforcement question, owner 2026-12-21 "Pick approved": the pick was OPTION 2, RECORD ONLY. Count the words of the stored NBA briefs and
// report them; no retry, no refusal, nothing is stored or changed. Whether a word count should trigger a retry stays open until the comparison (field-relay-nba nba-brief-prompt-compare.yml) and
// this record say how far the texts sit from the target; the band, if there is one, is the owner's to name (so no band is chosen here: the shares are printed for three widths side by side).
//
// WHAT IS COUNTED. A word is a whitespace-separated token of the stored text (`brief_text`), the same count the relay stores in `word_count`: measured 2026-12-21 on the 28 NBA rows dated 2026-12-20,
// the stored `word_count` equalled this count on 28 of 28 and none was missing. The census still counts from the text and prints how many rows the stored number disagrees with (a premise stated
// in the result, not assumed). Percentiles are nearest-rank: the p-th percentile of n sorted values is the value at position ceil(p/100 * n), so the median of four values is the second.
//
// THE NUMBERS PRINTED, per brief type, for one sport (NBA by default): n, min, p25, median, p75, max, mean (one decimal); how many fall within 10, 20 and 30 words of the target (75, the owner's ruling
// of 2026-12-17, both ends included); how many fall inside the OLD prompt's "40-60 words" (both ends included). Per day and type: n and median, so a change of prompt shows as a step by day. The deployed
// prompt changes only when the R3 commit is pushed and deployed; the rows carry no prompt version, so before and after is read by day, and the census says so (NOT_COVERED).
//
// Rule 91: the coverage is printed in the result and in the record: days read and how many answered, distinct stored briefs searched, how many were this sport, the sports seen with their counts, and
// the cross-check against the stored `word_count`. What it does NOT read is stated in NOT_COVERED.
//
// Usage: node scripts/brief-word-count-census.mjs --self-test
//        node scripts/brief-word-count-census.mjs [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--sport=NBA] [--out=outbox]   (reads the relay's /context/date/<day> per day; writes
//        outbox/brief-word-count-census-<UTC stamp>.json, never over an existing file)
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { daysBetween, briefsOfDay } from './record-concession-census.mjs'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'

/** The length target the owner ruled on 2026-12-17 ("A7 about 75 words"). */
export const TARGET = 75
/** The half-widths printed around the target; a text is inside when |words - TARGET| <= width. */
export const BAND_WIDTHS = [10, 20, 30]
/** The old prompt's "Rules: 40-60 words" (both ends included). */
export const OLD_RANGE = [40, 60]

export const NOT_COVERED = [
  'which prompt wrote a brief: a row carries created_at, source and model but no prompt version, so before and after the R3 deploy is read by day, not by prompt',
  'the first-pass text: the quality chain retries and rewrites before a text is stored, so this is the length of what is served, not of what the model first said',
  'whether a text is good: a length is not a judgement, and a text inside a band can still be wrong or thin',
]

/** The number of whitespace-separated tokens: the count the relay stores as `word_count` (28 of 28 NBA rows of 2026-12-20). Pure. */
export const wordsOf = text => String(text ?? '').split(/\s+/).filter(Boolean).length

/** Nearest-rank percentile of an ascending array: the value at position ceil(p/100 * n); null for an empty array. Pure. */
export const pct = (sorted, p) => (sorted.length ? sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] : null)

/** One stored brief as a row. `stored` is the relay's own word_count, or null when the row has none. Pure. */
export const rowOf = b => ({
  briefId: b.id,
  day: b.date,
  briefType: b.brief_type ?? 'none',
  sport: b.sport ?? 'none',
  gameId: b.game_id ?? null,
  source: b.source ?? null,
  words: wordsOf(b.brief_text),
  stored: Number.isFinite(b.word_count) ? b.word_count : null,
})

/** The spread of a list of word counts and where it sits against the target and the old range. Pure. */
export const summarize = words => {
  const s = [...words].sort((a, b) => a - b)
  const n = s.length
  const inBand = Object.fromEntries(BAND_WIDTHS.map(w => [w, s.filter(x => Math.abs(x - TARGET) <= w).length]))
  return {
    n,
    min: n ? s[0] : null,
    p25: pct(s, 25),
    median: pct(s, 50),
    p75: pct(s, 75),
    max: n ? s[n - 1] : null,
    mean: n ? Math.round((s.reduce((a, b) => a + b, 0) / n) * 10) / 10 : null,
    inBand,
    inOldRange: s.filter(x => x >= OLD_RANGE[0] && x <= OLD_RANGE[1]).length,
  }
}

/** The table of one sport's rows: by brief type, by day and type, and the cross-check against the stored count. `sportsSeen` counts EVERY row read, so the sport filter is visible. Pure. */
export const tally = (rows, sport = 'NBA') => {
  const mine = rows.filter(r => r.sport === sport)
  const sportsSeen = {}
  for (const r of rows) sportsSeen[r.sport] = (sportsSeen[r.sport] ?? 0) + 1
  const types = [...new Set(mine.map(r => r.briefType))].sort()
  const byType = Object.fromEntries(types.map(t => [t, summarize(mine.filter(r => r.briefType === t).map(r => r.words))]))
  const perDay = {}
  for (const r of mine) { ((perDay[r.day] ??= {})[r.briefType] ??= []).push(r.words) }
  const perDaySummary = Object.fromEntries(Object.entries(perDay).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, t]) => [d, Object.fromEntries(Object.entries(t).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, w]) => { const m = summarize(w); return [k, { n: m.n, median: m.median }] }))]))
  return {
    sport,
    rowsOfSport: mine.length,
    sportsSeen,
    byType,
    perDay: perDaySummary,
    storedDiffers: mine.filter(r => r.stored !== null && r.stored !== r.words).length,
    storedMissing: mine.filter(r => r.stored === null).length,
  }
}

/** Rows over the answers of the day route: `reads` is [{ day, status, body }]. A brief id is read once; one seen again is counted in `duplicateIds`. Pure. */
export const collect = reads => {
  const seen = new Set(), rows = [], perDay = {}
  let briefsRead = 0, duplicateIds = 0
  for (const r of reads) {
    if (!r.body) continue
    const mine = briefsOfDay(r.body, r.day)
    perDay[r.day] = mine.length
    for (const b of mine) {
      if (seen.has(b.id)) { duplicateIds++; continue }
      seen.add(b.id); briefsRead++
      rows.push(rowOf(b))
    }
  }
  return { rows, perDay, briefsRead, duplicateIds }
}

/** The lines a reader sees, one per brief type: the spread, then the three bands and the old range, each as "k of n". Pure. */
export const lines = t => Object.entries(t.byType).map(([type, m]) =>
  `${type}: n ${m.n}, min ${m.min}, p25 ${m.p25}, median ${m.median}, p75 ${m.p75}, max ${m.max}, mean ${m.mean}; within ${BAND_WIDTHS.map(w => `${w} of ${TARGET}: ${m.inBand[w]} of ${m.n}`).join(', ')}; inside ${OLD_RANGE[0]}-${OLD_RANGE[1]}: ${m.inOldRange} of ${m.n}`)

// ── the self-test ───────────────────────────────────────────────────────────────────────────────────
function selfTest() {
  let checks = 0
  const bad = []
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) }
  // the count
  eq('an empty text has no words', wordsOf(''), 0)
  eq('a null text has no words', wordsOf(null), 0)
  eq('a text of spaces and line breaks has no words', wordsOf(' \n\t '), 0)
  eq('words are split on any whitespace and runs of it count once', wordsOf('  a  b\nc\t d '), 4)
  eq('a hyphenated or decimal token is one word, like the stored count', wordsOf('Brooklyn leads 104-100 with 13.7 seconds'), 6)
  eq('a lone dash between spaces is a token, like the stored count', wordsOf('Detroit — Phoenix'), 3)
  // percentiles (nearest rank), hand-derived
  eq('p25 of four values is the first', pct([10, 20, 30, 40], 25), 10)
  eq('p50 of four values is the second', pct([10, 20, 30, 40], 50), 20)
  eq('p75 of four values is the third', pct([10, 20, 30, 40], 75), 30)
  eq('p100 of four values is the last', pct([10, 20, 30, 40], 100), 40)
  eq('every percentile of one value is that value', [pct([7], 25), pct([7], 50), pct([7], 75)], [7, 7, 7])
  eq('no percentile of nothing', pct([], 50), null)
  // the spread
  const s10 = summarize([92, 48, 60, 75, 52, 61, 85, 50, 86, 65])
  eq('the spread of ten values (unsorted in, sorted inside)', [s10.n, s10.min, s10.p25, s10.median, s10.p75, s10.max, s10.mean], [10, 48, 52, 61, 85, 92, 67.4])
  eq('the bands count both ends: 65, 75 and 85 are within 10; 60..92 within 20 is seven; all ten are within 30', s10.inBand, { 10: 3, 20: 7, 30: 10 })
  eq('the old range counts both ends: 48, 50, 52 and 60', s10.inOldRange, 4)
  eq('the edges of the 20 band are in (55 and 95 count, 54 and 96 do not)', summarize([55, 95, 54, 96]).inBand[20], 2)
  eq('the edges of the 30 band are in (45 and 105 count, 44 and 106 do not)', summarize([45, 105, 44, 106]).inBand[30], 2)
  eq('the edges of the old range are in (40 and 60 count, 39 and 61 do not)', summarize([39, 40, 60, 61]).inOldRange, 2)
  eq('the mean is rounded to one decimal (151 / 3 is 50.3)', summarize([50, 50, 51]).mean, 50.3)
  eq('values sort as numbers, not as text (9, 80 and 100)', (({ min, median, max }) => [min, median, max])(summarize([100, 9, 80])), [9, 80, 100])
  eq('nothing in, nothing out', summarize([]), { n: 0, min: null, p25: null, median: null, p75: null, max: null, mean: null, inBand: { 10: 0, 20: 0, 30: 0 }, inOldRange: 0 })
  eq('the target is 75 and the widths are 10, 20, 30 (written out here, so a changed constant is seen)', [TARGET, BAND_WIDTHS, OLD_RANGE], [75, [10, 20, 30], [40, 60]])
  // one stored brief as a row
  const b1 = { id: 'a', date: '2026-12-20', brief_type: 'game_live', sport: 'NBA', game_id: 'g1', source: 'cron-game', brief_text: 'one two three four', word_count: 4 }
  eq('a row carries the ids, the type, the sport, the source and both counts', rowOf(b1), { briefId: 'a', day: '2026-12-20', briefType: 'game_live', sport: 'NBA', gameId: 'g1', source: 'cron-game', words: 4, stored: 4 })
  eq('a row keeps the text count and the stored count apart when they disagree (2 words in the text, 9 stored)', (({ words, stored }) => [words, stored])(rowOf({ ...b1, brief_text: 'a b', word_count: 9 })), [2, 9])
  eq('a row with no word_count keeps stored null', rowOf({ ...b1, word_count: undefined }).stored, null)
  eq('a row with a null word_count keeps stored null', rowOf({ ...b1, word_count: null }).stored, null)
  eq('a stored count of zero is a stored count, not a missing one', rowOf({ ...b1, brief_text: '', word_count: 0 }).stored, 0)
  eq('a row with no type, sport or game id says so', (({ briefType, sport, gameId }) => [briefType, sport, gameId])(rowOf({ id: 'x', date: 'd', brief_text: 'a' })), ['none', 'none', null])
  // the table over rows
  const R = (id, day, type, sport, words, stored = words) => ({ briefId: id, day, briefType: type, sport, gameId: id, source: null, words, stored })
  const rows = [R('5', '2026-12-20', 'night_owl', 'NBA', 90, null), R('4', '2026-12-20', 'game_recap', 'NBA', 49, 50), R('3', '2026-12-20', 'game_live', 'NBA', 74),
    R('1', '2026-12-19', 'game_live', 'NBA', 50), R('2', '2026-12-19', 'game_live', 'NBA', 54), R('8', '2026-12-19', 'game_live', 'NBA', 56), R('6', '2026-12-20', 'game_live', 'NHL', 60), R('7', '2026-12-20', 'game_live', 'none', 61)]
  const t = tally(rows, 'NBA')
  eq('the table counts the rows of the sport and every sport seen', [t.rowsOfSport, t.sportsSeen], [6, { NBA: 6, NHL: 1, none: 1 }])
  eq('the table has one spread per brief type of the sport, in name order (the rows come in another order)', Object.keys(t.byType), ['game_live', 'game_recap', 'night_owl'])
  eq('the game_live spread is over the four NBA game_live rows only (50, 54, 56, 74)', [t.byType.game_live.n, t.byType.game_live.min, t.byType.game_live.median, t.byType.game_live.max, t.byType.game_live.inBand], [4, 50, 54, 74, { 10: 1, 20: 2, 30: 4 }])
  eq('the table has n and median per day and type, days and types in name order (the rows come in another order)', t.perDay, { '2026-12-19': { game_live: { n: 3, median: 54 } }, '2026-12-20': { game_live: { n: 1, median: 74 }, game_recap: { n: 1, median: 49 }, night_owl: { n: 1, median: 90 } } })
  eq('a stored count that differs from the text count is counted, and a missing one is counted apart', [t.storedDiffers, t.storedMissing], [1, 1])
  eq('another sport is another table', [tally(rows, 'NHL').rowsOfSport, Object.keys(tally(rows, 'NHL').byType)], [1, ['game_live']])
  eq('a sport with no row has an empty table, not an error', [tally(rows, 'MLB').rowsOfSport, tally(rows, 'MLB').byType], [0, {}])
  // the read: which briefs of a day's answer are the day's, and that a brief is read once
  const body = { briefs: [{ id: 'x', date: '2026-12-16', brief_type: 'game_live', sport: 'NBA', brief_text: 'a b c', word_count: 3 }, { id: 'n1', date: '2026-07-04', brief_type: 'narrative_context', sport: 'NBA', brief_text: 'old narrative text that rides along' }, { id: 'y', date: '2026-12-16', brief_type: 'game_recap', sport: 'NBA', brief_text: 'a b' }] }
  const c1 = collect([{ day: '2026-12-16', status: 200, body }, { day: '2026-12-15', status: 500, body: null }])
  eq('only the briefs dated the day itself are read, and a day that did not answer is skipped', [c1.briefsRead, c1.rows.map(r => r.briefId), c1.perDay], [2, ['x', 'y'], { '2026-12-16': 2 }])
  const c2 = collect([{ day: '2026-12-16', status: 200, body }, { day: '2026-12-16', status: 200, body }])
  eq('a brief id seen twice is read once and counted', [c2.briefsRead, c2.rows.length, c2.duplicateIds], [2, 2, 2])
  // the lines a reader sees
  eq('a line per type says each band as "k of n"', lines(tally([R('1', 'd', 'game_live', 'NBA', 50), R('2', 'd', 'game_live', 'NBA', 74)], 'NBA')),
    ['game_live: n 2, min 50, p25 50, median 50, p75 74, max 74, mean 62; within 10 of 75: 1 of 2, 20 of 75: 1 of 2, 30 of 75: 2 of 2; inside 40-60: 1 of 2'])
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', wordsOf('a b c'), 4)
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('brief-word-count-census self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── the read (not run by --self-test) ──────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}
const pool = async (items, n, f) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]) } })); return out }

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1]
  const today = new Date().toISOString().slice(0, 10)
  const from = arg('from', '2026-12-01'), to = arg('to', today), sport = arg('sport', 'NBA')
  const days = daysBetween(from, to)
  const out = { generatedAt: new Date().toISOString(), relay: RELAY, from, to, sport, target: TARGET, bandWidths: BAND_WIDTHS, oldRange: OLD_RANGE, notCovered: NOT_COVERED }
  const reads = await pool(days, 3, async day => ({ day, ...(await getJson(`${RELAY}/context/date/${day}?include=cbb`)) }))
  const { rows, perDay, briefsRead, duplicateIds } = collect(reads)
  const answered = reads.filter(r => r.status === 200 && r.body).length
  const t = tally(rows, sport)
  out.coverage = `read ${days.length} day(s) ${from}..${to} (the day the stored brief is dated); ${answered} answered 200 and ${days.length - answered} did not; ${briefsRead} distinct stored briefs searched (${duplicateIds} id(s) seen twice and read once); ${t.rowsOfSport} of them ${sport}; stored word_count differs from the text count on ${t.storedDiffers} of ${t.rowsOfSport} and is missing on ${t.storedMissing}`
  out.daysNotAnswered = reads.filter(r => !(r.status === 200 && r.body)).map(r => ({ day: r.day, status: r.status }))
  out.briefsPerDay = perDay
  out.tally = t
  out.rows = rows.filter(r => r.sport === sport)
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/brief-word-count-census-${stamp}.json`
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(`wrote ${path}`)
  console.log(`coverage: ${out.coverage}`)
  console.log(`sports seen: ${JSON.stringify(t.sportsSeen)}`)
  for (const l of lines(t)) console.log(l)
  console.log(`not covered: ${NOT_COVERED.join('; ')}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
