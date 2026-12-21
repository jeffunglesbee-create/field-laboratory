// A4 of docs/CC-CMD-2026-08-23-finality-dimension.md, the measurement its Done asks for: "for 20 tonight games, the share of cited figures found in the GIO, printed with the 20 (Rule 91),
// before any prompt change." Owner ruling R2, 2026-12-21: "go, limited to the four figure classes P4 found in the GIO (scores, margins, period scores, leader values; 65 of 170 cited figures,
// 38%); the other classes (79 of 170 absent) are not attempted."
//
// BUILT ON P4 (BUILD-ON-A): the extractor and the number-equals-number idea come from outbox/p4-p5-reads-2026-12-20/p4-gio-figures.mjs, kept so the denominator is comparable (a figure is a pair "119-108",
// a decimal, a number of two or more digits, or a one-digit count with a unit; each figure is counted once per brief). What changes is that P4's "in the GIO as a value" is split into what R2 names:
//   SCORE    a pair equal to the final score (either order), or a number that follows the team it is the score of ("Brooklyn Nets 105");
//   PERIOD   a pair equal to one period's pair of scores (a one-digit pair only with a period word in the sentence), or a team's period score named with the team and a period word;
//   MARGIN   a number equal to the final margin, in a sentence that is about a result (margin, win, lead, by, ...);
//   LEADER   a number equal to a leader's value, with that leader named before it in the sentence and, where the figure names a unit, the leader's category.
// Everything else is counted by name and NOT as found: VALUE-ONLY (the number equals a SCORE, PERIOD, MARGIN or LEADER value but the sentence does not tie it to it: P4 counted these as found),
// TOTAL (the two scores added), ELSEWHERE (equals a number in the GIO's market, series or injury fields), NOT-JUDGED (a small pair or one-digit count matches by accident), ABSENT.
//
// It reads and records and changes nothing. Each real run writes a NEW dated file. The share it prints is the four classes' share of ALL cited figures, with N beside it (Rule 91); it is a lookup
// share, not a verdict that the cited figure is right (a cited figure that equals a GIO value is found; a cited figure that contradicts one is ABSENT or VALUE-ONLY and is printed with its sentence).
//
// Usage: node scripts/gio-figure-lookup.mjs --self-test
//        node scripts/gio-figure-lookup.mjs --dates=YYYY-MM-DD[,YYYY-MM-DD] [--sports=nba,nhl] [--limit=20] [--out=outbox]   (reads the relay; writes outbox/gio-figure-lookup-<UTC stamp>.json, never over an existing file)
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
export const CLASSES = ['SCORE', 'PERIOD', 'MARGIN', 'LEADER', 'VALUE-ONLY', 'TOTAL', 'ELSEWHERE', 'NOT-JUDGED', 'ABSENT']
/** The four classes R2 names; a figure in one of them is "found". */
export const FOUND = ['SCORE', 'PERIOD', 'MARGIN', 'LEADER']

const deburr = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const norm = s => deburr(s).toLowerCase()

/** The sentences of a brief. Pure. */
export const sentencesOf = text => String(text ?? '').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean)

/** Figures of ONE sentence, P4's rules, with the place. A pair is consumed before an integer is read. Pure. */
export const figuresOfSentence = s => {
  const out = []
  const mask = (re, f) => { for (const m of s.matchAll(re)) out.push(f(m)); s = s.replace(re, x => ' '.repeat(x.length)) }
  const at = (m, raw) => ({ at: m.index, end: m.index + raw.length })
  s = s.replace(/\b\d{1,2}:\d{2}\b/g, x => ' '.repeat(x.length))
  mask(/\b(\d{1,3})\s?[-\u2013]\s?(\d{1,3})\b/g, m => ({ kind: 'pair', raw: m[0], a: +m[1], b: +m[2], ...at(m, m[0]) }))
  mask(/(?<![\d])(\d*\.\d+)\b/g, m => ({ kind: 'decimal', raw: m[1], a: +m[1], ...at(m, m[1]) }))
  for (const m of s.matchAll(/\b\d{2,}\b/g)) out.push({ kind: 'int', raw: m[0], a: +m[0], ...at(m, m[0]) })
  for (const m of s.matchAll(/\b([2-9]|1[01])[- ]?(point|goal|game|run|assist|rebound|win|loss|straight|minute|shot|save|period)s?\b/gi)) out.push({ kind: 'small', raw: m[0], a: +m[1], ...at(m, m[0]) })
  return out
}

/** Figures of a brief, each once (by kind and text), each with its sentence. Pure. */
export const figuresOf = text => {
  const out = [], seen = new Set()
  for (const s of sentencesOf(text)) for (const f of figuresOfSentence(s)) {
    const k = f.kind + f.raw
    if (seen.has(k)) continue
    seen.add(k); out.push({ ...f, sentence: s })
  }
  return out
}

const numbersIn = (obj, acc = []) => {
  if (typeof obj === 'number') acc.push(obj)
  else if (typeof obj === 'string') { for (const m of obj.matchAll(/\d+(?:\.\d+)?/g)) acc.push(+m[0]) }
  else if (obj && typeof obj === 'object') for (const v of Object.values(obj)) numbersIn(v, acc)
  return acc
}
const PERIOD_WORD = /\b(first|second|third|fourth|period|quarter|frame|overtime|ot|half|opening|closing)\b/i
const MARGIN_CUE = /\b(margin|win|won|lead|led|lost|loss|defeat|victory|by|edge|deficit|cushion|decid\w*|outscor\w*|beat|beating|shy)\b/i
const UNIT_AFTER = /^\s*[- ]?(point|rebound|assist|goal|save|shot|steal|block)s?\b/i
const CATEGORY = { point: 'points', pt: 'points', pts: 'points', rebound: 'rebounds', assist: 'assists', goal: 'goals', save: 'saves', shot: 'shots', steal: 'steals', block: 'blocks' }

/** The team tokens a sentence may use for a competitor: the full name, the abbreviation, the name without its first word (the club), the last word (the mascot). */
const teamTokens = c => {
  const name = norm(c?.name ?? ''), words = name.split(/\s+/).filter(Boolean)
  return [...new Set([name, norm(c?.abbr ?? ''), words.slice(1).join(' '), words.slice(-1)[0] ?? '', words[0] ?? ''].filter(t => t.length >= 3))]
}
/** Does the text before position `at` end with a token of the team, with only a verb or punctuation between? Pure. */
const teamBefore = (sentence, at, c) => {
  const head = norm(sentence.slice(0, at))
  return teamTokens(c).some(t => { const i = head.lastIndexOf(t); return i >= 0 && /^[\s,:(]*(?:scored|with|had|at|put up|posted|managed|for|to)?[\s,:(]*$/.test(head.slice(i + t.length)) })
}

/**
 * The class of one figure against one GIO body. Evidence is the structural fields only: scores, linescores, leaders, market, series, injury counts. Never the brief (the thing judged),
 * and never ids, dates, venue or provenance (digits that match by accident). Pure.
 * @returns {{ class: string, evidence: string }}
 */
export const classify = (fig, gio) => {
  const home = gio.competitors?.home, away = gio.competitors?.away
  const sc = [home?.score, away?.score].map(Number)
  const scOk = sc.every(Number.isFinite)
  const sentence = fig.sentence ?? ''
  const periods = []
  const lh = home?.linescores, la = away?.linescores
  if (Array.isArray(lh) && Array.isArray(la)) for (let i = 0; i < Math.min(lh.length, la.length); i++) periods.push({ i, h: Number(lh[i]?.value ?? lh[i]), a: Number(la[i]?.value ?? la[i]) })
  const leaders = (Array.isArray(gio.leaders) ? gio.leaders : []).map(l => ({ ...l, v: Number(l.displayValue) })).filter(l => Number.isFinite(l.v))
  const margin = scOk ? Math.abs(sc[0] - sc[1]) : null, total = scOk ? sc[0] + sc[1] : null
  const small = x => x <= 9
  if (fig.kind === 'pair') {
    if (scOk && ((fig.a === sc[0] && fig.b === sc[1]) || (fig.a === sc[1] && fig.b === sc[0]))) return { class: 'SCORE', evidence: `final ${sc[0]}-${sc[1]}` }
    const p = periods.find(p => (fig.a === p.h && fig.b === p.a) || (fig.a === p.a && fig.b === p.h))
    if (p) return small(fig.a) && small(fig.b) && !PERIOD_WORD.test(sentence) ? { class: 'NOT-JUDGED', evidence: 'a small pair that equals a period pair, with no period word' } : { class: 'PERIOD', evidence: `period ${p.i + 1}: ${p.h}-${p.a}` }
    if (JSON.stringify([home?.record, away?.record, home?.records, away?.records, gio.context?.seasonSeriesSummary]).includes(fig.a + '-' + fig.b)) return { class: 'ELSEWHERE', evidence: 'a record or the series summary' }
    if (small(fig.a) && small(fig.b)) return { class: 'NOT-JUDGED', evidence: 'a small pair matches by accident' }
    return { class: 'ABSENT', evidence: 'no pair of that value' }
  }
  const v = fig.a
  // SCORE: the number follows the team it is the score of
  for (const [c, s] of [[home, Number(home?.score)], [away, Number(away?.score)]]) if (Number.isFinite(s) && v === s && teamBefore(sentence, fig.at, c)) return { class: 'SCORE', evidence: `${c.abbr ?? c.name} scored ${s}` }
  // PERIOD: a team's period score, named with the team and a period word
  if (PERIOD_WORD.test(sentence)) for (const [c, key] of [[home, 'h'], [away, 'a']]) for (const p of periods) if (v === p[key] && teamBefore(sentence, fig.at, c)) return { class: 'PERIOD', evidence: `${c.abbr ?? c.name} period ${p.i + 1}: ${p[key]}` }
  // LEADER: a leader named before the figure, the value theirs, the unit (when the figure names one) their category
  const unitM = UNIT_AFTER.exec(sentence.slice(fig.end ?? 0)) ?? (fig.kind === 'small' ? /(point|rebound|assist|goal|save|shot|steal|block)/i.exec(fig.raw) : null)
  const unit = unitM ? CATEGORY[unitM[1].toLowerCase()] : null
  const head = norm(sentence.slice(0, fig.at))
  const named = [...new Set(leaders.map(l => l.player))].filter(p => { const full = norm(p), last = full.split(/\s+/).filter(w => !/^(jr|sr|ii|iii|iv)\.?$/.test(w)).slice(-1)[0] ?? ''; return head.includes(full) || (last.length >= 3 && new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(head)) })
  const hit = leaders.find(l => named.includes(l.player) && l.v === v && (!unit || l.category === unit))
  // for a hand reading: a figure beside a named leader that is not that leader's value says what the GIO holds for that player
  const note = named.length ? ` (names ${named.join(' and ')}; the GIO's ${unit ?? 'leader'} value: ${leaders.filter(l => named.includes(l.player) && (!unit || l.category === unit)).map(l => l.displayValue).join(' or ') || 'none listed'})` : ''
  if (hit) return { class: 'LEADER', evidence: `${hit.player} ${hit.category} ${hit.displayValue}` }
  // MARGIN: the number is the final margin, in a sentence about the result
  if (margin !== null && v === margin && MARGIN_CUE.test(sentence)) return { class: 'MARGIN', evidence: `|${sc[0]}-${sc[1]}| = ${margin}` }
  // by value only
  const byValue = []
  if (scOk && (v === sc[0] || v === sc[1])) byValue.push('a final score')
  if (periods.some(p => v === p.h || v === p.a)) byValue.push('a period score')
  if (margin !== null && v === margin) byValue.push('the margin')
  if (leaders.some(l => l.v === v)) byValue.push('a leader value')
  if (byValue.length) return { class: 'VALUE-ONLY', evidence: `equals ${byValue.join(' and ')}, but the sentence does not tie it to that${note}` }
  if (total !== null && v === total) return { class: 'TOTAL', evidence: `${sc[0]}+${sc[1]}` }
  const ev = { market: gio.market, seasonSeriesSummary: gio.context?.seasonSeriesSummary, injuriesCount: gio.context?.injuriesCount, suspensionsCount: gio.context?.suspensionsCount }
  if (new Set(numbersIn(ev)).has(v)) return { class: 'ELSEWHERE', evidence: 'market, series or injury count' }
  if (fig.kind === 'small') return { class: 'NOT-JUDGED', evidence: 'a one-digit count matches by accident' }
  return { class: 'ABSENT', evidence: `no GIO value equals it${note}` }
}

/** How many of the games read fall on each date, in the order the dates were asked: the Done names "20 tonight games", so a read that spans two nights says how many of each. Pure. */
export const perDate = games => games.reduce((a, g) => (a[g.date] = (a[g.date] ?? 0) + 1, a), {})

/** Count by class, overall and by brief type; the share is the four classes over ALL figures. Pure. */
export const tally = rows => {
  const figs = rows.flatMap(r => r.figures)
  const by = (f = x => true) => Object.fromEntries(CLASSES.map(c => [c, figs.filter(x => x.class === c && f(x)).length]))
  const all = by()
  const found = FOUND.reduce((n, c) => n + all[c], 0)
  const types = {}
  for (const r of rows) { const t = (types[r.briefType ?? 'none'] ??= { games: 0, figures: 0, found: 0 }); t.games++; t.figures += r.figures.length; t.found += r.figures.filter(f => FOUND.includes(f.class)).length }
  return { games: rows.length, briefs: rows.filter(r => r.briefType).length, figures: figs.length, byClass: all, found, foundShare: figs.length ? found / figs.length : null, byBriefType: types }
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  // real GIO bodies of 2026-12-20, trimmed to the fields read (WSH at BKN, NBA; OTT at CHI, NHL)
  const nba = { competitors: { away: { name: 'Washington Wizards', abbr: 'WSH', score: 102, linescores: [33, 16, 26, 27] }, home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105, linescores: [28, 23, 28, 26] } },
    market: { overUnder: 224.5 }, context: { injuriesCount: 4, seasonSeriesSummary: 'Series tied 1-1' },
    leaders: [{ category: 'points', player: 'Trey Murphy III', teamAbbr: 'BKN', displayValue: '22' }, { category: 'assists', player: 'Julius Randle', teamAbbr: 'BKN', displayValue: '8' }, { category: 'points', player: 'Anthony Davis', teamAbbr: 'WSH', displayValue: '23' }, { category: 'rebounds', player: 'Anthony Davis', teamAbbr: 'WSH', displayValue: '9' }] }
  const nhl = { competitors: { away: { name: 'Ottawa Senators', abbr: 'OTT', score: 5, linescores: [2, 1, 2] }, home: { name: 'Chicago Blackhawks', abbr: 'CHI', score: 2, linescores: [0, 0, 2] } },
    market: { overUnder: 5.5 }, context: {},
    leaders: [{ category: 'goals', player: 'Drake Batherson', teamAbbr: 'OTT', displayValue: '2' }, { category: 'points', player: 'Drake Batherson', teamAbbr: 'OTT', displayValue: '3' }, { category: 'assists', player: 'Tyler Kleven', teamAbbr: 'OTT', displayValue: '2' }] }
  const C = (text, gio) => figuresOf(text).map(f => [f.raw, classify(f, gio).class])
  eq('SCORE: a pair equal to the final score in either order, and a number that follows its team', C('Brooklyn Nets 105, Washington Wizards 102 ended 105-102.', nba), [['105-102', 'SCORE'], ['105', 'SCORE'], ['102', 'SCORE']])
  eq('SCORE: a number that follows the OTHER team is not that team\'s score ("Washington 105")', C('Washington 105 in the second half.', nba), [['105', 'VALUE-ONLY']])
  eq('MARGIN: the final margin in a sentence about the result, both the unit form and the bare number', C('A 3-point win, decided by 3.', nba), [['3-point', 'MARGIN']])
  eq('MARGIN: the margin is the absolute difference, whichever side won (the NHL home team lost 2-5)', C('A 3-goal margin.', nhl), [['3-goal', 'MARGIN']])
  eq('MARGIN: the margin\'s number in a sentence with no result cue is only a value (Randle had 3 assists; the margin is 3)', C('Randle had 3 assists.', nba), [['3 assists', 'VALUE-ONLY']])
  eq('MARGIN: a margin that is not the final margin is absent (two digits are read as an integer, whatever follows)', C('A 12-point win for the Nets.', nba), [['12', 'ABSENT']])
  eq('PERIOD: a pair equal to one period\'s pair of scores', C('Washington outscored Brooklyn 33-28 in the first quarter.', nba), [['33-28', 'PERIOD']])
  eq('PERIOD: a team\'s period score with the team and a period word', C('Washington scored 33 in the first quarter.', nba), [['33', 'PERIOD']])
  eq('PERIOD: a team\'s period score with no period word in the sentence is only a value', C('Washington scored 33 in a loss.', nba), [['33', 'VALUE-ONLY']])
  eq('PERIOD: the same number with no team before it is only a value', C('There were 33 in the first quarter.', nba), [['33', 'VALUE-ONLY']])
  eq('PERIOD: a one-digit pair that equals a period pair needs a period word', [C('Ottawa led 2-2 after the third period.', nhl), C('The sides split 2-2 in the end.', nhl)], [[['2-2', 'PERIOD']], [['2-2', 'NOT-JUDGED']]])
  eq('the final-score pair is SCORE even when it is small', C('Ottawa secured a 5\u20132 win.', nhl), [['5\u20132', 'SCORE']])
  eq('LEADER: the named leader and the value, with the unit the figure names', C('Anthony Davis had 23 points and 9 rebounds.', nba), [['23', 'LEADER'], ['9 rebounds', 'LEADER']])
  eq('LEADER: a surname is enough, an accent does not matter', C('Batherson finished with 2 goals.', nhl), [['2 goals', 'LEADER']])
  eq('LEADER: a leader\'s value in the wrong category is not found ("Davis had 23 assists")', C('Anthony Davis had 23 assists.', nba), [['23', 'VALUE-ONLY']])
  eq('LEADER: a value that is a leader\'s but with no leader named is only a value', C('Washington recorded 22 assists tonight.', nba), [['22', 'VALUE-ONLY']])
  eq('LEADER: a named leader\'s other number is ABSENT and the evidence says what the GIO holds for that player', classify(figuresOf('Anthony Davis had 25 points.')[0], nba), { class: 'ABSENT', evidence: "no GIO value equals it (names Anthony Davis; the GIO's points value: 23)" })
  eq('LEADER: the wrong player\'s number is not found (Cam Thomas 25: no such leader)', C('Cam Thomas led the Nets with 25 points.', nba), [['25', 'ABSENT']])
  eq('LEADER: a leader named AFTER the figure is not the figure\'s player', C('That was 23 for Anthony Davis.', nba), [['23', 'VALUE-ONLY']])
  eq('TOTAL: the two scores added is its own class, not found', C('A combined 207 points.', nba), [['207', 'TOTAL']])
  eq('ELSEWHERE: a number of the market, series or injury fields', C('The 224.5 total and 4 injured.', nba).slice(0, 1), [['224.5', 'ELSEWHERE']])
  eq('ELSEWHERE: a pair that is in the record or the series summary is ELSEWHERE even when small; one that is in neither is ABSENT', C('Series tied 1-1 and 13-12 elsewhere.', nba), [['1-1', 'ELSEWHERE'], ['13-12', 'ABSENT']])
  eq('NOT-JUDGED: a small pair that is in no GIO field matches by accident', C('A 47-3 run and a 1-0 start.', nba), [['47-3', 'ABSENT'], ['1-0', 'NOT-JUDGED']])
  eq('ABSENT: a decimal no GIO value equals', C('Brooklyn shot 45.0 percent.', nba), [['45.0', 'ABSENT']])
  eq('an empty GIO finds nothing (the pair, then the two integers; "by 3" and "22 points" are not figures of their own)', C('Brooklyn Nets 105 won 105-102 by 3 on 22 points.', { competitors: {}, context: {} }), [['105-102', 'ABSENT'], ['105', 'ABSENT'], ['22', 'ABSENT']])
  eq('digits of an id, a date or a venue are not evidence', classify({ kind: 'int', raw: '401910149', a: 401910149, sentence: 'x', at: 0, end: 9 }, { id: 'espn:401910149', archiveId: 'NBA_2026-12-20_e401910149', start: '2026-12-20T23:00Z', venue: { capacity: 18000 }, competitors: {}, context: {} }).class, 'ABSENT')
  eq('the brief is not its own evidence', classify({ kind: 'int', raw: '47', a: 47, sentence: 'a 47 point night', at: 2, end: 4 }, { competitors: {}, context: { brief: 'a 47 point night' } }).class, 'ABSENT')
  eq('a figure is counted once per brief, by kind and text', figuresOf('A 3-point win. Again, a 3-point win.').length, 1)
  eq('a clock time is not a figure, a decimal is not read as its fraction', figuresOf('At 12:45 he hit 45.0 percent.').map(f => [f.kind, f.raw]), [['decimal', '45.0']])
  eq('a pair with an en dash is a pair', figuresOf('won 5\u20132').map(f => [f.kind, f.a, f.b]), [['pair', 5, 2]])
  const rows = [
    { briefType: 'night_owl', figures: [{ class: 'SCORE' }, { class: 'LEADER' }, { class: 'ABSENT' }, { class: 'VALUE-ONLY' }] },
    { briefType: 'game_live', figures: [{ class: 'MARGIN' }, { class: 'PERIOD' }] },
    { briefType: null, figures: [] },
  ]
  const t = tally(rows)
  eq('tally: found is the four classes only, over ALL figures (VALUE-ONLY is not found)', [t.games, t.briefs, t.figures, t.found, t.foundShare], [3, 2, 6, 4, 4 / 6])
  eq('tally: by brief type, with games, figures and found', t.byBriefType, { night_owl: { games: 1, figures: 4, found: 2 }, game_live: { games: 1, figures: 2, found: 2 }, none: { games: 1, figures: 0, found: 0 } })
  eq('tally: every class is counted, none dropped', Object.keys(t.byClass), CLASSES)
  eq('perDate counts the games of each night, in the order read (a read of 20 that spans two nights says so)', perDate([{ date: '2026-12-21' }, { date: '2026-12-21' }, { date: '2026-12-20' }]), { '2026-12-21': 2, '2026-12-20': 1 })
  eq('FOUND is R2\'s four classes', FOUND, ['SCORE', 'PERIOD', 'MARGIN', 'LEADER'])
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', C('Brooklyn Nets 105 won.', nba)[0][1], 'ABSENT')
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('gio-figure-lookup self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── the read (not run by --self-test) ────────────────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=')
  const dates = arg('dates', '').split(',').filter(Boolean)
  if (dates.length === 0) { console.error('--dates=YYYY-MM-DD[,YYYY-MM-DD] is required.'); process.exit(2) }
  const sports = arg('sports', 'nba,nhl').split(',').filter(Boolean)
  const limit = Number(arg('limit', 20))
  const listed = [], listFailures = []
  for (const date of dates) for (const sport of sports) {
    const r = await getJson(`${RELAY}/v2/games?sport=${sport}&date=${date}`)
    if (r.status !== 200 || !r.body?.games) { listFailures.push({ date, sport, status: r.status }); continue }
    for (const g of r.body.games) listed.push({ date, sport, id: g.id, state: g.state, label: `${g.away?.abbr} @ ${g.home?.abbr}` })
  }
  const finals = listed.filter(g => g.state === 'final')
  const chosen = finals.slice(0, limit)
  const rows = [], gioFailures = []
  for (const g of chosen) {
    const r = await getJson(`${RELAY}/v2/gio?sport=${g.sport}&date=${g.date}&event=${encodeURIComponent(g.id)}`)
    if (r.status !== 200 || !r.body) { gioFailures.push({ game: g.id, status: r.status }); continue }
    const text = r.body.context?.brief
    const figures = text ? figuresOf(text).map(f => ({ kind: f.kind, raw: f.raw, sentence: f.sentence.slice(0, 260), ...classify(f, r.body) })) : []
    rows.push({ ...g, briefType: text ? r.body.context.briefType ?? 'unknown' : null, words: text ? text.split(/\s+/).length : 0, figures })
  }
  const t = tally(rows)
  const out = {
    generatedAt: new Date().toISOString(), relay: RELAY, dates, sports, limit,
    coverage: `${listed.length} game(s) listed for ${dates.join(', ')} (${sports.join(', ')}), ${finals.length} final, ${chosen.length} read (${Object.entries(perDate(chosen)).map(([d, n]) => `${d}: ${n}`).join(', ')})${chosen.length < limit ? ` (FEWER THAN THE ${limit} ASKED FOR: ${finals.length} were final)` : ''}; the GIO answered ${rows.length}, ${gioFailures.length} failed; ${t.briefs} carry a brief, ${rows.length - t.briefs} carry none; ${t.figures} figures cited (each once per brief); a figure is FOUND only in one of the four classes ${FOUND.join(', ')}. NOT read: any sport but ${sports.join(', ')}, games not final, the window label beside a figure, whether a found figure is the RIGHT figure.`,
    listFailures, gioFailures, tally: t, rows,
  }
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/gio-figure-lookup-${stamp}.json`
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(`wrote ${path}`); console.log(out.coverage)
  console.log(`FOUND ${t.found} of ${t.figures} cited figures (${t.foundShare === null ? 'n/a' : (100 * t.foundShare).toFixed(1) + '%'}) in ${t.briefs} briefs of ${t.games} games`)
  console.log(`by class: ${CLASSES.map(c => `${c} ${t.byClass[c]}`).join(' | ')}`)
  console.log(`by brief type: ${JSON.stringify(t.byBriefType)}`)
  for (const c of ['VALUE-ONLY', 'ABSENT']) { console.log(`\n${c} figures (each with its sentence, for a hand reading):`); for (const r of rows) for (const f of r.figures.filter(f => f.class === c)) console.log(` ${r.sport} ${r.label} ${r.id} | ${f.kind} ${f.raw} | ${f.evidence ?? ''} | ${f.sentence.slice(0, 160)}`) }
  if (listFailures.length || gioFailures.length) { console.error(`FAILED reads: ${JSON.stringify({ listFailures, gioFailures })}`); process.exit(1) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
