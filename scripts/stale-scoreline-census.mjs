// A10 of docs/CC-CMD-2026-08-23-finality-dimension.md: MEASURE how many served `game_live` briefs carry a scoreline the card does not show (F8: the card read 86-109, the brief said "99-77 victory").
// The item (split from A5, owner ruling 2026-12-18): "take the score pair a live brief claims and compare it with the card's live score; if it differs, drop that sentence or mark it." Done: (i) that count
// with its denominator; (ii) a table of brief and card pairs, including a historical-window sentence that must be left alone, all pass; (iii) a mutation that removes the comparison goes red.
//
// This reads and records and changes nothing: no stored brief is touched, no check refuses anything (as A3 stage 1 and A8 (ii): what a check should do about a difference is decided after this has said how
// common one is). Every run writes a NEW dated file in outbox/ and will not overwrite one that exists.
//
// THE CLAIM. `Scoreline.scorelinesIn` (src/Scoreline.fs, imported from the build: ONE definition of "what counts as a scoreline", as scoreline-check.mjs does) is run on each SENTENCE of the brief, so a claim
// carries the sentence that bounds it. (The sentence split can lose a cue that sat in the next sentence; the record counts the claims the whole text gives and the claims the sentences give, side by side.)
// THE WINDOW (F5, "the window bound to the figure"): the nearest window marker to the pair, in the sentence.
//   PERIOD   a past point of the game, left alone: "entering the third period", "heading into the fourth quarter", "through two periods", "after two periods", "at halftime", "at the end of the third period",
//            "through the end of regulation", and a list of period scores ("31-24 in the first, 28-33 in the second").
//   EARLIER  another game: "earlier this season", "last meeting", "last time", "last season", "previously".
//   NOW      the game as it stood when the brief was written: a clock ("with 3:01 remaining", "13.7 seconds remaining", "in the 55th minute", "at 85 minutes", "in the final seconds", "midway through the fourth
//            quarter", "following the two-minute warning", "in stoppage time", "during this first quarter"), or, when no marker is near, a present-tense lead verb ("leads", "holds a ... lead", "remain tied").
//   RESULT   a claim about the end ("a 5-4 victory", "a 1-0 win", "past Chicago 5-2"): compared like NOW, because a result the card does not show is as wrong as a running score it does not show.
//   UNBOUND  none of the above. Compared and recorded, NOT counted in the headline.
//   RECORD   a team's record named before its club ("leads the 15-13 Knicks"): not a score; read first, whatever the extractor's cue word says.
// THE CARD (what the page shows): the archive row's final once `finalized_at` is set; before that, the relay's live feed (`/v2/games?sport=<key>&date=<day>`, the route the card polls: src/LiveScore.fs, src/LiveFeed.fs)
// when it says live or final with both scores; a `pre` game, a game the feed does not carry and a sport with no feed key have NO card score, and say so by name. The feed is asked only for a sport and day that has a
// served game_live brief on an unfinished game. WHICH BRIEF THE CARD SHOWS is `Desk.briefsByGame`'s rule: on a finished game the game_recap, otherwise the first brief that joins in payload order; `shown` is that.
// THE COMPARISON: the claimed pair equals the card's pair in either order (home-away or away-home). It cannot see a pair whose teams are swapped (NOT_COVERED).
// THE VERDICT per claim: NOT-A-SCORE (RECORD), LEAVE (PERIOD, EARLIER), CURRENT (NOW/RESULT, card shows it), DIFFERS (NOW/RESULT, card does not), UNBOUND-MATCH / UNBOUND-DIFFERS (not counted), NO-CARD. DIFFERS does not say WHY: a score that was true when
// written and is stale now, and a score the brief misreported when written, look the same here (the prompt's own Game data line separates them; it is not read here).
//
// Rule 91: the coverage is printed in the result and in the record: days read and how many answered, game_live briefs read, how many joined to a game, how many had a card score, how many made a claim, how many made
// a comparable one, and every shortfall by name. What this does NOT read is stated in NOT_COVERED.
//
// Usage: node scripts/stale-scoreline-census.mjs --self-test
//        node scripts/stale-scoreline-census.mjs [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--out=outbox]   (reads /context/date/<day> and, for an unfinished game, /v2/games; writes
//        outbox/stale-scoreline-census-<UTC stamp>.json, never over an existing file; needs build/Scoreline.js: `npm run build`)
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { scorelinesIn } from '../build/Scoreline.js'
import { toArray } from './checks.mjs'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'

export const NOT_COVERED = [
  'a pair the extractor does not read: no cue word ("combined for 108-105"), a three-part record, a parenthesised pair, a zero-padded pair; the claim count is a floor',
  'a claim worded in the past tense ("led 52-48", "trailed 3-1"): Scoreline\'s cue list has "leads", "leading", "trails", "trailing", not "led" or "trailed", so the extractor does not read it at all (the self-test pins it)',
  'a score within 55 characters after the word "record" ("a 6-0 record as they battle the Ravens to a 13-13 tie"): Scoreline drops it, so such a claim is never counted (the self-test pins it)',
  'a score written without a pair ("up by eight", "a 12-point lead", "scored 100 points"): only the pair is compared',
  'a pair whose TEAMS are swapped ("Nashville leads 3-1" when the card has Nashville on 1): the pair is compared in either order, so such a claim reads as MATCH',
  'why a pair differs: true when written and stale now, or misreported when written (the prompt\'s Game data line separates them and is not read here)',
  'a window marker the lists below do not have: such a claim reads NOW (present tense), RESULT or UNBOUND, and the record names the marker it matched, so a wrong class is visible on the row',
  'a sentence the splitter cut wrongly (an abbreviation it does not know); the whole-text and per-sentence claim counts are both recorded',
  'any brief that is not game_live: a pre_game or a game_recap that states a score is A9\'s (finality) and A3\'s, not this census\'s',
  'a card that is not on the page: the census reads the archive and the live feed, the two sources the card reads, not the rendered page',
]

// ── the card's feed key per /context sport label (src/LiveScore.fs `liveSportKey`; the labels are the `sport` of /context games, read 2026-12-21). A label not here has no card score and is counted as such.
export const SPORT_KEY = {
  NBA: 'nba', WNBA: 'wnba', NHL: 'nhl', MLB: 'mlb', NFL: 'nfl', CFB: 'cfb', AFL: 'afl', AFLW: 'aflw',
  EPL: 'epl', MLS: 'mls', 'La Liga': 'laliga', 'Serie A': 'seriea', Bundesliga: 'bundesliga', 'Ligue 1': 'ligue1',
  'EFL Championship': 'eflchamp', 'EFL League One': 'eflone', 'EFL League Two': 'efltwo',
}

// ── sentences. A full stop ends a sentence only before a space and a capital; not after an initial ("L. Smith"), "St.", "U.S." and the like. "13.7" and "3:43" have no space after the dot.
const NO_END = /(?:^|[\s(.])(?:[A-Z]|St|Mt|Jr|Sr|No|vs|Dr|Mr|Ms)\.$/
export const sentencesOf = text => {
  const out = []
  let start = 0
  for (const m of text.matchAll(/[.!?]["\u201d\u2019)]*\s+(?=["\u201c\u2018(]?[A-Z0-9])/g)) {
    const before = text.slice(start, m.index + 1)
    if (m[0][0] === '.' && NO_END.test(before)) continue
    out.push(text.slice(start, m.index + m[0].length).trim())
    start = m.index + m[0].length
  }
  out.push(text.slice(start).trim())
  return out.filter(Boolean)
}

/** The claims of one sentence, from Scoreline.scorelinesIn: [{ A, B, Window }]. */
export const claimsIn = sentence => toArray(scorelinesIn(sentence)).map(c => ({ A: c.A, B: c.B }))

// ── the window
const ORD = '(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|final|opening)'
const NUM = '(?:one|two|three|four|five|six|seven|eight|nine|\\d+)'
const UNIT = '(?:quarters?|periods?|innings?|frames?|halves)'
export const EARLIER = [
  ['earlier', /\b(?:earlier this season|last meeting|last time|last season|last year|previously)\b/i],
]
export const PERIOD = [
  ['entering', new RegExp(`\\b(?:entering|heading into|going into)\\s+the\\s+${ORD}\\b`, 'i')],
  ['through-n', new RegExp(`\\b(?:through|after)\\s+${NUM}\\s+${UNIT}\\b`, 'i')],
  ['at-half', /\b(?:at|by|after)\s+(?:the\s+)?(?:half|halftime|intermission)\b/i],
  ['end-of', new RegExp(`\\b(?:at|through|by)\\s+the\\s+end\\s+of\\s+(?:the\\s+)?(?:${ORD}|regulation)\\b`, 'i')],
]
export const NOW = [
  ['clock-remaining', /\bwith\s+\d{1,2}:\d{2}\s+(?:remaining|left|to play|on the clock)\b/i],
  ['time-remaining', /\b\d+(?:\.\d+)?\s+(?:seconds?|minutes?)\s+(?:remaining|left|to play)\b/i],
  ['minute-mark', /\b(?:in|at|by|through)\s+the\s+\d{1,3}(?:st|nd|rd|th)\s+minute\b/i],
  ['minutes-in', /\b(?:at|through|after)\s+\d{1,3}\s+minutes\b/i],
  ['final-seconds', /\bin the final (?:seconds|minutes|moments)\b/i],
  ['midway', /\b(?:midway|early|late)\s+(?:through|in)\s+the\s+\w+\s+(?:quarter|period|half|inning)\b/i],
  ['stoppage', /\bstoppage time\b/i],
  ['two-minute-warning', /\btwo-minute warning\b/i],
  ['during-this', /\bduring (?:this|the) (?:\w+ )?(?:quarter|period|half|inning|game|match)\b/i],
]
export const RESULT = /\b(?:victory|win|won|beat|defeated|defeat|past|rout|routed)\b/i
export const PRESENT = /\b(?:leads?|leading|holds?|trails?|trailing|sits?|remains?|tied|deadlocked|ahead)\b/i
const LIST_AFTER = new RegExp(`^\\s*(?:\\w+\\s+){0,2}in the (?:first|second|third|fourth)\\b`, 'i')

const pairAt = (sentence, A, B) => new RegExp(`\\b${A}\\s*[-\u2013]\\s*${B}\\b`).exec(sentence)

/** The window of one claim in its sentence: { cls, by }. The nearest marker to the pair decides; on a tie PERIOD wins, then EARLIER (leaving a sentence alone is the safe error). Pure. */
export const windowOf = (sentence, claim) => {
  const m = pairAt(sentence, claim.A, claim.B)
  // a team's record named before its club ("leads the 15-13 Knicks"): `the` + pair + a capitalised word. Not a score, whatever the extractor's cue says.
  if (m && /\bthe\s+$/i.test(sentence.slice(0, m.index)) && /^\s*[A-Z][a-z]/.test(sentence.slice(m.index + m[0].length))) return { cls: 'RECORD', by: 'team-record' }
  const at = m ? [m.index, m.index + m[0].length] : [0, sentence.length]
  const found = []
  const scan = (cls, list) => { for (const [by, re] of list) { const g = new RegExp(re.source, re.flags + 'g'); for (const x of sentence.matchAll(g)) {
    const s = x.index, e = x.index + x[0].length
    found.push({ cls, by, d: Math.max(s - at[1], at[0] - e) }) } } }   // the gap between the pair and the marker, on whichever side the marker is (negative, and so nearest, if they overlap)
  scan('PERIOD', PERIOD); scan('EARLIER', EARLIER); scan('NOW', NOW)   // the order is the tie-break: the sort below is stable, so on equal distance the first scanned wins
  // a list of period scores: two or more pairs in the sentence and this one is followed by "in the first/second/third/fourth"
  const pairs = [...sentence.matchAll(/\d{1,3}\s*[-\u2013]\s*\d{1,3}/g)]
  if (pairs.length >= 2 && m && LIST_AFTER.test(sentence.slice(at[1], at[1] + 24))) found.push({ cls: 'PERIOD', by: 'period-list', d: 0 })
  if (found.length) {
    found.sort((a, b) => a.d - b.d)
    return { cls: found[0].cls, by: found[0].by }
  }
  if (RESULT.test(sentence)) return { cls: 'RESULT', by: 'result-word' }
  if (PRESENT.test(sentence)) return { cls: 'NOW', by: 'present-tense' }
  return { cls: 'UNBOUND', by: null }
}

// ── the comparison and the verdict
/** The claimed pair against the card, in either order. `NO-CARD` when there is no card score. Pure. */
export const compare = (claim, card) => {
  if (!card) return 'NO-CARD'
  return (claim.A === card.home && claim.B === card.away) || (claim.A === card.away && claim.B === card.home) ? 'MATCH' : 'DIFFERS'
}
/** The verdict of one claim from its window class and its comparison. Pure. */
export const verdictOf = (cls, cmp) => {
  if (cls === 'RECORD') return 'NOT-A-SCORE'
  if (cls === 'PERIOD' || cls === 'EARLIER') return 'LEAVE'
  if (cmp === 'NO-CARD') return 'NO-CARD'
  if (cls === 'UNBOUND') return cmp === 'MATCH' ? 'UNBOUND-MATCH' : 'UNBOUND-DIFFERS'
  return cmp === 'MATCH' ? 'CURRENT' : 'DIFFERS'
}

// ── the game and the card
/** Which game a brief belongs to: the game's own id, or its ESPN event id (bare or `espn:`-prefixed). src/Desk.fs `briefKeyMatches`. Pure. */
export const briefMatches = (game, brief) => {
  const raw = brief.game_id
  const stripped = String(raw).startsWith('espn:') ? String(raw).slice(5) : String(raw)
  return raw === game.id || (game.espn_event_id != null && String(game.espn_event_id) === stripped)
}
/** The brief the card shows for a game: on a finished game the game_recap, otherwise the first that joins, in payload order. src/Desk.fs `briefsByGame`. Pure. */
export const shownBrief = (game, briefs) => {
  const mine = briefs.filter(b => (b.brief_text ?? '').trim() !== '' && briefMatches(game, b))
  if (game.finalized_at) { const after = mine.find(b => b.brief_type === 'game_recap'); if (after) return after }
  return mine[0] ?? null
}
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()
const sameTeam = (cardName, feedName) => { const a = norm(cardName), b = norm(feedName); return a !== '' && b !== '' && (a === b || b.endsWith(' ' + a) || a.endsWith(' ' + b)) }
/** The feed's game for a card: by ESPN event id, else (the feed carries none, as NHL) by the two club names. Pure. */
export const feedGameFor = (feedGames, game) => {
  if (game.espn_event_id != null) { const f = feedGames.find(x => String(x.espnEventId ?? '') === String(game.espn_event_id)); if (f) return f }
  const byName = feedGames.filter(x => !x.espnEventId && sameTeam(game.home, x.home?.name) && sameTeam(game.away, x.away?.name))
  return byName.length === 1 ? byName[0] : null
}
/** What the card shows for a game's score, and why not when it shows none: { card } or { why }. The archive's final once `finalized_at` is set; before that the feed. Pure. */
export const cardScoreOf = (game, feedBody) => {
  if (game.finalized_at && Number.isInteger(game.home_score) && Number.isInteger(game.away_score)) return { card: { home: game.home_score, away: game.away_score, state: 'final', source: 'archive' } }
  const key = SPORT_KEY[game.sport]
  if (!key) return { why: 'no-feed-key' }
  if (!feedBody) return { why: 'feed-not-read' }
  const f = feedGameFor(feedBody.games ?? [], game)
  if (!f) return { why: 'feed-has-no-game' }
  if (f.state === 'pre') return { why: 'feed-pre' }
  if ((f.state === 'live' || f.state === 'final') && Number.isInteger(f.home?.score) && Number.isInteger(f.away?.score)) return { card: { home: f.home.score, away: f.away.score, state: f.state, source: 'feed' } }
  return { why: `feed-${f.state ?? 'no-state'}-no-score` }
}

// ── reading
/** Every calendar day from `from` to `to`, inclusive, as YYYY-MM-DD. Pure. */
export const daysBetween = (from, to) => { const out = []; for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out }
/** /context/date/<day> also serves the narratives of earlier days; only a brief dated the day itself is this day's. Pure. */
export const briefsOfDay = (body, day) => (body?.briefs ?? []).filter(b => b.date === day)
export const gamesOf = body => [...(body?.games?.regular ?? []), ...(body?.games?.postseason ?? [])]
/** The feeds a run must read: one per sport key and day that has a game_live brief on a game not yet final in the archive. Pure. */
export const neededFeeds = reads => {
  const need = new Map()
  for (const r of reads) {
    const briefs = briefsOfDay(r.body, r.day).filter(b => b.brief_type === 'game_live' && (b.brief_text ?? '').trim() !== '')
    for (const g of gamesOf(r.body)) {
      if (g.finalized_at) continue
      const key = SPORT_KEY[g.sport]
      if (key && briefs.some(b => briefMatches(g, b))) need.set(`${key}|${r.day}`, { key, day: r.day })
    }
  }
  return [...need.values()]
}

/** Rows and counts over the answers of the day route: `reads` is [{ day, status, body }], `feeds` is { 'key|day': body }. Pure. */
export const collect = (reads, feeds = {}) => {
  const seen = new Set(), claimRows = [], briefRows = []
  const c = { briefsDated: 0, liveBriefs: 0, liveWithText: 0, duplicateIds: 0, joined: 0, notJoined: 0, claimsWholeText: 0, claimsBySentence: 0 }
  const perDay = {}
  for (const r of reads) {
    if (!r.body) continue
    const games = gamesOf(r.body)
    const dayBriefs = briefsOfDay(r.body, r.day)
    perDay[r.day] = { briefs: dayBriefs.length, games: games.length }
    for (const b of dayBriefs) {
      if (seen.has(b.id)) { c.duplicateIds++; continue }
      seen.add(b.id); c.briefsDated++
      if (b.brief_type !== 'game_live') continue
      c.liveBriefs++
      if ((b.brief_text ?? '').trim() === '') continue
      c.liveWithText++
      const game = games.find(g => briefMatches(g, b))
      if (!game) { c.notJoined++; briefRows.push({ day: r.day, briefId: b.id, gameId: b.game_id ?? null, sport: b.sport ?? null, joined: false, verdict: 'NOT-JOINED' }); continue }
      c.joined++
      const key = SPORT_KEY[game.sport]
      const cs = cardScoreOf(game, key ? feeds[`${key}|${r.day}`] ?? null : null)
      const shown = shownBrief(game, dayBriefs)?.id === b.id
      c.claimsWholeText += toArray(scorelinesIn(b.brief_text)).length
      const mine = []
      for (const s of sentencesOf(b.brief_text)) for (const cl of claimsIn(s)) {
        c.claimsBySentence++
        const w = windowOf(s, cl)
        const cmp = compare(cl, cs.card ?? null)
        mine.push({ day: r.day, briefId: b.id, gameId: game.id, sport: game.sport, updatedAt: b.updated_at ?? null, shown, sentence: s, claim: `${cl.A}-${cl.B}`, cls: w.cls, by: w.by,
          card: cs.card ?? null, noCard: cs.why ?? null, cmp, verdict: verdictOf(w.cls, cmp) })
      }
      claimRows.push(...mine)
      const vs = mine.map(x => x.verdict)
      const brief = vs.includes('DIFFERS') ? 'DIFFERS' : vs.includes('CURRENT') ? 'CURRENT' : vs.includes('NO-CARD') ? 'NO-CARD' : vs.some(v => v.startsWith('UNBOUND')) ? 'UNBOUND' : vs.includes('LEAVE') ? 'LEAVE-ONLY' : mine.length ? 'NOT-A-SCORE-ONLY' : 'NO-CLAIM'
      briefRows.push({ day: r.day, briefId: b.id, gameId: game.id, sport: game.sport, joined: true, shown, finalInArchive: !!game.finalized_at, card: cs.card ?? null, noCard: cs.why ?? null, claims: mine.length, verdict: brief })
    }
  }
  return { claimRows, briefRows, counts: c, perDay }
}

const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1 }
/** The numbers a reader needs, with their denominators. Pure. */
export const tally = ({ claimRows, briefRows, counts }) => {
  const joined = briefRows.filter(b => b.joined)
  const byVerdict = {}; for (const b of briefRows) bump(byVerdict, b.verdict)
  const claimVerdict = {}; for (const r of claimRows) bump(claimVerdict, r.verdict)
  const claimClass = {}; for (const r of claimRows) bump(claimClass, r.cls)
  const by = {}; for (const r of claimRows) bump(by, `${r.cls}:${r.by ?? '-'}`)
  const noCard = {}; for (const b of joined) if (b.noCard) bump(noCard, b.noCard)
  const comparable = joined.filter(b => b.verdict === 'DIFFERS' || b.verdict === 'CURRENT')
  const differs = joined.filter(b => b.verdict === 'DIFFERS')
  const bySport = {}
  for (const b of joined) { const s = (bySport[b.sport ?? 'none'] ??= { liveBriefs: 0, comparable: 0, differs: 0 }); s.liveBriefs++; if (b.verdict === 'DIFFERS' || b.verdict === 'CURRENT') s.comparable++; if (b.verdict === 'DIFFERS') s.differs++ }
  const cardState = {}; for (const b of joined) if (b.card) bump(cardState, `${b.card.source}:${b.card.state}`)
  return {
    headline: { differs: differs.length, ofComparable: comparable.length, ofServedLiveBriefsWithText: counts.liveWithText, differsShownOnTheCard: differs.filter(b => b.shown).length, differsBehindARecap: differs.filter(b => !b.shown).length,
      comparableShownOnTheCard: comparable.filter(b => b.shown).length },
    briefVerdict: byVerdict, claimVerdict, claimClass, claimWindowMarker: by, noCardScore: noCard, cardStateSeen: cardState, bySport,
    unboundDiffers: claimRows.filter(r => r.verdict === 'UNBOUND-DIFFERS').length, leftAlone: claimRows.filter(r => r.verdict === 'LEAVE').length,
  }
}

// ── the self-test: every row below is a REAL served sentence or a REAL archive/feed row unless it says SYNTHETIC. ──────────────────────────────────────────────────────────────────────────────
// WINDOW_TABLE: the sentences of 2026-12-18..21 served game_live briefs (relay GET /context/date/<day>, read 2026-12-21), the pair read in each, and the window the census must give it.
const WINDOW_TABLE = [
 {
  "sentence": "Brooklyn leads Washington 104-100 with 13.7 seconds remaining at Barclays Center.",
  "pair": "104-100",
  "cls": "NOW",
  "by": "time-remaining"
 },
 {
  "sentence": "Warriors lead 73-72 with 3:01 remaining in the third quarter at Fiserv Forum.",
  "pair": "73-72",
  "cls": "NOW",
  "by": "clock-remaining"
 },
 {
  "sentence": "Sevilla leads 2-0 in the 55th minute at Ramón Sánchez Pizjuán Stadium on ESPN Deportes.",
  "pair": "2-0",
  "cls": "NOW",
  "by": "minute-mark"
 },
 {
  "sentence": "D. Osorio leads Crystal Palace to a 2-1 lead at the Stadium of Light through 57 minutes of this match by scoring twice this game.",
  "pair": "2-1",
  "cls": "NOW",
  "by": "minutes-in"
 },
 {
  "sentence": "Wizards lead the Knicks 108-105 in the final seconds at Capital One Arena.",
  "pair": "108-105",
  "cls": "NOW",
  "by": "final-seconds"
 },
 {
  "sentence": "New York leads 35-13 midway through the fourth quarter at State Farm Stadium.",
  "pair": "35-13",
  "cls": "NOW",
  "by": "midway"
 },
 {
  "sentence": "Leeds holds a 3-0 lead over Fulham at Elland Road during second-half stoppage time.",
  "pair": "3-0",
  "cls": "NOW",
  "by": "stoppage"
 },
 {
  "sentence": "Rams lead 30-23 at SoFi Stadium with the Cowboys facing 2nd & 6 at the DAL 40 following the two-minute warning.",
  "pair": "30-23",
  "cls": "NOW",
  "by": "two-minute-warning"
 },
 {
  "sentence": "Jacksonville leads Houston 16-10 at Reliant Stadium during this first quarter.",
  "pair": "16-10",
  "cls": "NOW",
  "by": "during-this"
 },
 {
  "sentence": "Raptors lead 113-112 at Scotiabank Arena during this Prime Video broadcast.",
  "pair": "113-112",
  "cls": "NOW",
  "by": "present-tense"
 },
 {
  "sentence": "Montreal leads Buffalo 2-1 entering the third period at KeyBank Center on Disney+.",
  "pair": "2-1",
  "cls": "PERIOD",
  "by": "entering"
 },
 {
  "sentence": "Florida leads Calgary 4-1 heading into the third period at Amerant Bank Arena.",
  "pair": "4-1",
  "cls": "PERIOD",
  "by": "entering"
 },
 {
  "sentence": "Ducks and Wild remain tied at 2-2 through two periods at Grand Casino Arena.",
  "pair": "2-2",
  "cls": "PERIOD",
  "by": "through-n"
 },
 {
  "sentence": "Colorado holds a 3-2 lead over Seattle at Ball Arena after two periods.",
  "pair": "3-2",
  "cls": "PERIOD",
  "by": "through-n"
 },
 {
  "sentence": "Detroit and Minnesota remain deadlocked at 10-10 at halftime inside U.S. Bank Stadium.",
  "pair": "10-10",
  "cls": "PERIOD",
  "by": "at-half"
 },
 {
  "sentence": "Zach Benson recorded 3 points tonight to lead Buffalo to a 5-2 lead over Los Angeles at the end of the third period.",
  "pair": "5-2",
  "cls": "PERIOD",
  "by": "end-of"
 },
 {
  "sentence": "Nick Suzuki and Kirill Kaprizov each recorded 2 points tonight to force a 3-3 tie through the end of regulation at Grand Casino Arena.",
  "pair": "3-3",
  "cls": "PERIOD",
  "by": "end-of"
 },
 {
  "sentence": "Sacramento holds a 31-24 edge in the first, 28-33 in the second, and 25-22 in the third.",
  "pair": "28-33",
  "cls": "PERIOD",
  "by": "period-list"
 },
 {
  "sentence": "Erik Karlsson recorded 2 goals and 3 points tonight to lead Pittsburgh to a 5-4 victory over Seattle at PPG Paints Arena.",
  "pair": "5-4",
  "cls": "RESULT",
  "by": "result-word"
 },
 {
  "sentence": "Alex Laferriere recorded 3 goals tonight at Nationwide Arena, fueling a 4-4 tie between the Kings and Blue Jackets in the third period.",
  "pair": "4-4",
  "cls": "UNBOUND",
  "by": null
 },
 {
  "sentence": "Karl-Anthony Towns leads the 15-13 Knicks with 21.3 PPG this season, while Donovan Mitchell averages 25.4 PPG for the 12-17 Cavaliers.",
  "pair": "15-13",
  "cls": "RECORD",
  "by": "team-record"
 }
]
// FIXTURES: trimmed to the fields the census reads. `days` are the day bodies of 2026-12-20 and 2026-12-18 (games and briefs verbatim); `live` is the live game of the capture
// outbox/live-capture-nba-2026-11-11-0200Z.json (the raw /v2/games game and its archive row, unfinished at the time).
const FIXTURES = {
 "days": {
  "2026-12-20": {
   "ok": true,
   "date": "2026-12-20",
   "games": {
    "regular": [
     {
      "id": "NBA_2026-12-20_e401910149",
      "sport": "NBA",
      "league": "NBA",
      "date": "2026-12-20",
      "home": "Nets",
      "away": "Wizards",
      "home_score": 105,
      "away_score": 102,
      "espn_event_id": "401910149",
      "finalized_at": "2026-12-20 22:45:25"
     },
     {
      "id": "NBA_2026-12-20_e401910157",
      "sport": "NBA",
      "league": "NBA",
      "date": "2026-12-20",
      "home": "Bucks",
      "away": "Warriors",
      "home_score": 101,
      "away_score": 116,
      "espn_event_id": "401910157",
      "finalized_at": "2026-12-21 10:00:34"
     },
     {
      "id": "NFL_2026-12-20_e401873133",
      "sport": "NFL",
      "league": "NFL",
      "date": "2026-12-20",
      "home": "Packers",
      "away": "Dolphins",
      "home_score": 28,
      "away_score": 7,
      "espn_event_id": "401873133",
      "finalized_at": "2026-12-20 21:00:26"
     }
    ],
    "postseason": []
   },
   "briefs": [
    {
     "id": "game_live_nba_401910149",
     "date": "2026-12-20",
     "brief_type": "game_live",
     "sport": "NBA",
     "game_id": "401910149",
     "brief_text": "Brooklyn leads Washington 104-100 with 13.7 seconds remaining at Barclays Center. Trey Murphy III leads the Nets with 22 points tonight, while Anthony Davis paces the Wizards with 23 points tonight. Julius Randle records 8 assists tonight for Brooklyn, matching Trae Young’s 9 assists tonight for Washington in this NBA League Pass broadcast.",
     "updated_at": "2026-12-20 22:30:54"
    },
    {
     "id": "game_recap_nba_401910149",
     "date": "2026-12-20",
     "brief_type": "game_recap",
     "sport": "NBA",
     "game_id": "401910149",
     "brief_text": "Brooklyn edged Washington 105-102 at Barclays Center behind Trey Murphy III’s 22 points tonight. Anthony Davis paced the Wizards with 23 points tonight, while Julius Randle recorded 8 assists tonight. Brooklyn improved to 4-10 at home this season, while Washington dropped to 5-12 on the road this season.",
     "updated_at": "2026-12-21 02:30:57"
    },
    {
     "id": "game_live_nba_401910157",
     "date": "2026-12-20",
     "brief_type": "game_live",
     "sport": "NBA",
     "game_id": "401910157",
     "brief_text": "Warriors lead 73-72 with 3:01 remaining in the third quarter at Fiserv Forum. Stephen Curry recorded 14 points and 6 assists tonight, while Gary Trent Jr. leads the Bucks with 23 points tonight. Golden State holds a narrow edge as they attempt to improve upon their 4-11 road record this season.",
     "updated_at": "2026-12-21 02:46:14"
    },
    {
     "id": "game_live_nfl_401873133",
     "date": "2026-12-20",
     "brief_type": "game_live",
     "sport": "NFL",
     "game_id": "401873133",
     "brief_text": "Green Bay leads Miami 28-7 at Lambeau Field during this Week 14 game broadcast on Fox. The Packers hold a 7-6 record this season, while the Dolphins enter this matchup with a 1-12 record this season. Miami currently faces a 1st and 10 situation at the Green Bay 18-yard line.",
     "updated_at": "2026-12-20 20:45:58"
    },
    {
     "id": "game_recap_nfl_401873133",
     "date": "2026-12-20",
     "brief_type": "game_recap",
     "sport": "NFL",
     "game_id": "401873133",
     "brief_text": "Green Bay improved to 8-6 this season by defeating the 1-13 Dolphins 28-7 at Lambeau Field. Malik Willis struggled throughout this season, while Christian Watson entered this game with 10 receiving touchdowns this season. The Packers dominated the second and fourth quarters this game to secure the home victory.",
     "updated_at": "2026-12-21 02:01:29"
    }
   ]
  },
  "2026-12-18": {
   "ok": true,
   "date": "2026-12-18",
   "games": {
    "regular": [
     {
      "id": "NHL_2026-12-18_e401892954",
      "sport": "NHL",
      "league": "NHL",
      "date": "2026-12-18",
      "home": "Sabres",
      "away": "Canadiens",
      "home_score": 4,
      "away_score": 3,
      "espn_event_id": "401892954",
      "finalized_at": "2026-12-19 10:00:49"
     }
    ],
    "postseason": []
   },
   "briefs": [
    {
     "id": "game_live_nhl_401892954",
     "date": "2026-12-18",
     "brief_type": "game_live",
     "sport": "NHL",
     "game_id": "401892954",
     "brief_text": "Montreal leads Buffalo 2-1 entering the third period at KeyBank Center on Disney+. Nick Suzuki recorded 1 goal and 1 assist tonight for the Canadiens. Jack Quinn scored 1 goal tonight for the Sabres, while Rasbal Dahlin added 1 assist tonight. Jakub Dobes and Colten Ellis remain the probable goaltenders tonight.",
     "updated_at": "2026-12-19 02:31:22"
    }
   ]
  }
 },
 "live": {
  "feedBody": {
   "sport": "nba",
   "date": "2026-11-11",
   "games": [
    {
     "id": "espn:401909966",
     "espnEventId": "401909966",
     "sport": "nba",
     "league": "NBA",
     "state": "live",
     "start": "2026-11-12T00:00Z",
     "home": {
      "name": "Indiana Pacers",
      "abbr": "IND",
      "score": 91
     },
     "away": {
      "name": "Washington Wizards",
      "abbr": "WSH",
      "score": 77
     },
     "periodNum": 4,
     "periodLabel": "Q4",
     "clock": "8:57",
     "venue": "Gainbridge Fieldhouse",
     "situation": {
      "quarter": 4,
      "clock": "8:57",
      "possession": null
     },
     "linescores": {
      "home": [
       26,
       29,
       22,
       14
      ],
      "away": [
       25,
       25,
       27,
       0
      ]
     },
     "round": null,
     "streams": [
      {
       "label": "MNMT",
       "market": "Away",
       "type": "TV"
      },
      {
       "label": "DAZN IND",
       "market": "Home",
       "type": "Streaming"
      }
     ]
    }
   ]
  },
  "game": {
   "id": "NBA_2026-11-11_e401909966",
   "sport": "NBA",
   "league": "NBA",
   "date": "2026-11-11",
   "home": "Pacers",
   "away": "Wizards",
   "home_score": null,
   "away_score": null,
   "espn_event_id": "401909966",
   "finalized_at": null
  }
 }
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  const clone = o => JSON.parse(JSON.stringify(o))
  const D20 = FIXTURES.days['2026-12-20'], D18 = FIXTURES.days['2026-12-18']
  const reads = [{ day: '2026-12-20', status: 200, body: D20 }, { day: '2026-12-18', status: 200, body: D18 }]
  const pairOf = s => { const [A, B] = s.split('-').map(Number); return { A, B } }
  try {

  // the sentence splitter
  const S1 = 'Brooklyn leads Washington 104-100 with 13.7 seconds remaining at Barclays Center. Trey Murphy III leads the Nets with 22 points tonight.'
  eq('two sentences are two (and "13.7" is not a stop)', sentencesOf(S1), ['Brooklyn leads Washington 104-100 with 13.7 seconds remaining at Barclays Center.', 'Trey Murphy III leads the Nets with 22 points tonight.'])
  const US = WINDOW_TABLE.find(r => r.by === 'at-half').sentence
  eq('"U.S." does not end a sentence', sentencesOf(US + ' Next one.'), [US, 'Next one.'])
  eq('an initial ("L. Ayinde") does not end a sentence', sentencesOf('Doncaster leads 1-0 at Adams Park after L. Ayinde scored his 67th-minute goal this match.').length, 1)
  eq('SYNTHETIC: "St. James" does not end a sentence', sentencesOf('West Ham leads 2-0 at St. James Park in the 55th minute.').length, 1)
  eq('a stop before a capital does end one, and a question mark too', sentencesOf('Who leads? Spurs lead 2-1. Then more.').length, 3)
  eq('an empty text has no sentence', sentencesOf(''), [])

  // the extractor is the build's, and it reads what the build reads
  const SAC = WINDOW_TABLE.find(r => r.by === 'period-list').sentence
  eq('a list of period scores is three claims', claimsIn(SAC).map(c => `${c.A}-${c.B}`), ['31-24', '28-33', '25-22'])
  eq('a score within 55 characters after the word "record" is not read either (Scoreline.RECORD filters the whole window): the claim count is a floor, and the real Steelers sentence shows it', claimsIn('Steelers remain undefeated at home this season with a 6-0 record as they battle the Ravens to a 13-13 tie at Acrisure Stadium.').map(c => `${c.A}-${c.B}`), [])
  eq('...and the same tie without the record word is read', claimsIn('Steelers battle the Ravens to a 13-13 tie at Acrisure Stadium.').map(c => `${c.A}-${c.B}`), ['13-13'])
  eq('the CC-CMD\'s own example, "led 52-48 at the half", is not read as a claim at all: Scoreline\'s cue list has "leads" and "leading", not "led" (a tripwire: if the cue list grows, this goes red and the PERIOD rows above apply)', claimsIn('Dallas led 52-48 at the half.').length, 0)
  eq('...and the present-tense form of it is read, and is PERIOD', ((s) => windowOf(s, claimsIn(s)[0]))('Dallas leads 52-48 at the half.'), { cls: 'PERIOD', by: 'at-half' })
  eq('a sentence with no cue word has no claim', claimsIn('The Wizards and Knicks combined for 108-105 points.').length, 0)

  // the window of every real sentence
  for (const r of WINDOW_TABLE) eq(`window ${r.cls}/${r.by}: ${r.sentence.slice(0, 60)}`, windowOf(r.sentence, pairOf(r.pair)), { cls: r.cls, by: r.by })
  eq('the table has every class the census reads except EARLIER (no real sentence of 120)', [...new Set(WINDOW_TABLE.map(r => r.cls))].sort(), ['NOW', 'PERIOD', 'RECORD', 'RESULT', 'UNBOUND'])
  eq('every NOW marker of the list is exercised by a real sentence', NOW.map(([by]) => by).filter(by => !WINDOW_TABLE.some(r => r.by === by)), [])
  eq('every PERIOD marker of the list is exercised by a real sentence', PERIOD.map(([by]) => by).filter(by => !WINDOW_TABLE.some(r => r.by === by)), [])
  // EVERY ALTERNATIVE of the lists is read at least once: SYNTHETIC sentences, "Boston leads 90-87 <phrase>.", because no real sentence of 120 uses most of them
  const ALT = [
    ['EARLIER', 'earlier', ['earlier this season', 'last meeting', 'last time', 'last season', 'last year', 'previously']],
    ['PERIOD', 'entering', ['entering the third period', 'heading into the fourth quarter', 'going into the second half', 'entering the final period', 'entering the opening frame']],
    ['PERIOD', 'through-n', ['through two periods', 'after three quarters', 'through 6 innings', 'after one period']],
    ['PERIOD', 'at-half', ['at halftime', 'by halftime', 'after halftime', 'at the half', 'at half-time', 'at intermission']],
    ['PERIOD', 'end-of', ['at the end of the third period', 'through the end of regulation', 'by the end of the first quarter', 'at the end of regulation']],
    ['NOW', 'clock-remaining', ['with 3:01 remaining', 'with 3:01 left', 'with 3:01 to play', 'with 3:01 on the clock']],
    ['NOW', 'time-remaining', ['13.7 seconds remaining', '2 minutes left', '5 seconds to play', '3.2 minutes remaining']],
    ['NOW', 'minute-mark', ['in the 55th minute', 'at the 55th minute', 'by the 55th minute', 'through the 55th minute']],
    ['NOW', 'minutes-in', ['at 85 minutes', 'through 58 minutes', 'after 60 minutes']],
    ['NOW', 'final-seconds', ['in the final seconds', 'in the final minutes', 'in the final moments']],
    ['NOW', 'midway', ['midway through the fourth quarter', 'early in the second half', 'late in the third period', 'midway in the first inning']],
    ['NOW', 'stoppage', ['in stoppage time', 'during second-half stoppage time']],
    ['NOW', 'two-minute-warning', ['after the two-minute warning']],
    ['NOW', 'during-this', ['during this quarter', 'during the second half', 'during this match', 'during this first quarter', 'during the game', 'during this period', 'during the seventh inning']],
  ]
  for (const [cls, by, phrases] of ALT) for (const p of phrases) eq(`SYNTHETIC ${cls}/${by}: "${p}"`, windowOf(`Boston leads 90-87 ${p}.`, { A: 90, B: 87 }), { cls, by })
  for (const w of ['victory', 'win', 'won', 'beat', 'defeated', 'defeat', 'past', 'rout', 'routed']) eq(`SYNTHETIC RESULT: "${w}"`, windowOf(`Boston ${w} Dallas 90-87.`, { A: 90, B: 87 }), { cls: 'RESULT', by: 'result-word' })
  for (const w of ['lead', 'leads', 'leading', 'hold', 'holds', 'trail', 'trails', 'trailing', 'sit', 'sits', 'remain', 'remains', 'tied', 'deadlocked', 'ahead']) eq(`SYNTHETIC NOW/present-tense: "${w}"`, windowOf(`Boston ${w} 90-87.`, { A: 90, B: 87 }), { cls: 'NOW', by: 'present-tense' })
  eq('SYNTHETIC: "the 4-3 edge" is not a team record (a lowercase word follows)', windowOf('Tampa Bay protects the 4-3 edge over Boston.', { A: 4, B: 3 }), { cls: 'UNBOUND', by: null })
  eq('SYNTHETIC: "the 4-3 Bruins" is a team record', windowOf('Tampa Bay leads the 4-3 Bruins in the standings.', { A: 4, B: 3 }), { cls: 'RECORD', by: 'team-record' })
  eq('SYNTHETIC: "a 4-3 Bruins" is not read as a record (only "the" names a team record)', windowOf('Tampa Bay leads a 4-3 Bruins team.', { A: 4, B: 3 }), { cls: 'NOW', by: 'present-tense' })
  eq('SYNTHETIC: one pair "in the fourth quarter" is not a list of period scores', windowOf('Boston leads 90-87 in the fourth quarter.', { A: 90, B: 87 }), { cls: 'NOW', by: 'present-tense' })
  // the nearest marker decides (SYNTHETIC sentences: no real one has two markers apart)
  const TWO = 'Boston leads 90-87 with 2:27 remaining after being tied 40-40 at halftime.'
  eq('SYNTHETIC: the pair near the clock is NOW', windowOf(TWO, { A: 90, B: 87 }), { cls: 'NOW', by: 'clock-remaining' })
  eq('SYNTHETIC: the pair near "at halftime" is PERIOD', windowOf(TWO, { A: 40, B: 40 }), { cls: 'PERIOD', by: 'at-half' })
  eq('SYNTHETIC: a marker on each side at the same distance is PERIOD (leaving a sentence alone is the safe error)', windowOf('Tied at halftime 5-4 with 3:00 remaining.', { A: 5, B: 4 }), { cls: 'PERIOD', by: 'at-half' })
  eq('SYNTHETIC: a marker after the pair is measured from the pair\'s end, so a nearer clock beats a farther "at halftime"', windowOf('Dallas tied at halftime and 90-87 with 3:00 remaining.', { A: 90, B: 87 }), { cls: 'NOW', by: 'clock-remaining' })
  eq('SYNTHETIC: a marker before the pair is measured from the pair\'s start, so a nearer "at halftime" beats a farther clock', windowOf('Dallas leads with 3:00 remaining and then 90-87 at halftime.', { A: 90, B: 87 }), { cls: 'PERIOD', by: 'at-half' })
  eq('SYNTHETIC: an earlier meeting is EARLIER', windowOf('The Lakers beat the Suns 112-104 earlier this season.', { A: 112, B: 104 }), { cls: 'EARLIER', by: 'earlier' })
  eq('SYNTHETIC: a result word with no marker is RESULT', windowOf('Dallas won it 108-105.', { A: 108, B: 105 }), { cls: 'RESULT', by: 'result-word' })
  eq('SYNTHETIC: a pair with no marker, no result word and no verb is UNBOUND', windowOf('A 108-105 night in Dallas.', { A: 108, B: 105 }), { cls: 'UNBOUND', by: null })
  eq('a pair the sentence does not hold reads the whole sentence (no crash)', windowOf('Dallas leads with 3:00 remaining.', { A: 9, B: 9 }), { cls: 'NOW', by: 'clock-remaining' })

  // the comparison
  eq('a different pair differs', compare({ A: 104, B: 100 }, { home: 105, away: 102 }), 'DIFFERS')
  eq('the same pair, home first, matches', compare({ A: 105, B: 102 }, { home: 105, away: 102 }), 'MATCH')
  eq('the same pair, away first, matches', compare({ A: 102, B: 105 }, { home: 105, away: 102 }), 'MATCH')
  eq('one side equal is not a match', compare({ A: 105, B: 100 }, { home: 105, away: 102 }), 'DIFFERS')
  eq('a 0-0 claim against a 0-0 card matches', compare({ A: 0, B: 0 }, { home: 0, away: 0 }), 'MATCH')
  eq('the away number first and the home number second is not a match unless both do', [compare({ A: 102, B: 100 }, { home: 105, away: 102 }), compare({ A: 100, B: 105 }, { home: 105, away: 102 }), compare({ A: 105, B: 100 }, { home: 105, away: 102 }), compare({ A: 100, B: 102 }, { home: 105, away: 102 })], ['DIFFERS', 'DIFFERS', 'DIFFERS', 'DIFFERS'])
  eq('no card is NO-CARD, not a difference', compare({ A: 1, B: 0 }, null), 'NO-CARD')

  // the verdict of one claim: the whole matrix
  const V = (cls, cmp) => verdictOf(cls, cmp)
  for (const cmp of ['MATCH', 'DIFFERS', 'NO-CARD']) {
    eq(`PERIOD ${cmp}: left alone`, V('PERIOD', cmp), 'LEAVE')
    eq(`EARLIER ${cmp}: left alone`, V('EARLIER', cmp), 'LEAVE')
    eq(`RECORD ${cmp}: not a score`, V('RECORD', cmp), 'NOT-A-SCORE')
  }
  for (const cls of ['NOW', 'RESULT']) { eq(`${cls} MATCH`, V(cls, 'MATCH'), 'CURRENT'); eq(`${cls} DIFFERS`, V(cls, 'DIFFERS'), 'DIFFERS'); eq(`${cls} NO-CARD`, V(cls, 'NO-CARD'), 'NO-CARD') }
  eq('UNBOUND MATCH', V('UNBOUND', 'MATCH'), 'UNBOUND-MATCH'); eq('UNBOUND DIFFERS is not a headline difference', V('UNBOUND', 'DIFFERS'), 'UNBOUND-DIFFERS'); eq('UNBOUND NO-CARD', V('UNBOUND', 'NO-CARD'), 'NO-CARD')

  // the join and the brief the card shows
  const G = { id: 'NBA_2026-12-20_e401910149', espn_event_id: '401910149' }
  eq('a brief joins by the game id', briefMatches(G, { game_id: 'NBA_2026-12-20_e401910149' }), true)
  eq('a brief joins by a bare ESPN id', briefMatches(G, { game_id: '401910149' }), true)
  eq('a brief joins by an espn:-prefixed id', briefMatches(G, { game_id: 'espn:401910149' }), true)
  eq('another game does not join', briefMatches(G, { game_id: '401910150' }), false)
  eq('a brief with no game id does not join', briefMatches(G, { game_id: null }), false)
  eq('a game with no ESPN id joins only by its own id', briefMatches({ id: 'X', espn_event_id: null }, { game_id: '401910149' }), false)
  eq('SYNTHETIC: a game with no ESPN id is not joined by a brief whose id is the word "null"', briefMatches({ id: 'X', espn_event_id: null }, { game_id: 'null' }), false)
  eq('a brief with no game_id key does not join', briefMatches(G, {}), false)
  const NETS = D20.games.regular.find(g => g.espn_event_id === '401910149')
  eq('on a finished game the card shows the recap, not the game_live (the real Nets game)', shownBrief(NETS, D20.briefs)?.id, 'game_recap_nba_401910149')
  eq('on a finished game with no recap the card shows the game_live (the real Warriors game)', shownBrief(D20.games.regular.find(g => g.espn_event_id === '401910157'), D20.briefs)?.id, 'game_live_nba_401910157')
  eq('on an unfinished game the first brief that joins is shown, recap or not', shownBrief({ ...NETS, finalized_at: null }, D20.briefs)?.id, 'game_live_nba_401910149')
  eq('a brief with no text is not shown', shownBrief(NETS, [{ id: 'x', brief_type: 'game_recap', game_id: '401910149', brief_text: '  ' }]), null)
  eq('a game no brief joins has nothing shown', shownBrief(NETS, []), null)

  // the card
  const LIVE = FIXTURES.live
  eq('a finalised game shows the archive final (the real Nets game)', cardScoreOf(NETS, null), { card: { home: 105, away: 102, state: 'final', source: 'archive' } })
  eq('an unfinished game shows the live feed (the real capture: 91-77)', cardScoreOf(LIVE.game, LIVE.feedBody), { card: { home: 91, away: 77, state: 'live', source: 'feed' } })
  eq('an unfinished game with no feed read has no card score', cardScoreOf(LIVE.game, null), { why: 'feed-not-read' })
  eq('a sport with no feed key has none (CBB)', cardScoreOf({ ...LIVE.game, sport: 'CBB' }, LIVE.feedBody), { why: 'no-feed-key' })
  eq('a game the feed does not carry has none', cardScoreOf({ ...LIVE.game, espn_event_id: '1' }, LIVE.feedBody), { why: 'feed-has-no-game' })
  const feedWith = patch => ({ ...LIVE.feedBody, games: [{ ...LIVE.feedBody.games[0], ...patch }] })
  eq('a pre game has none (its 0 is never read)', cardScoreOf(LIVE.game, feedWith({ state: 'pre' })), { why: 'feed-pre' })
  eq('a final feed game shows its score when the archive has not finalised it', cardScoreOf(LIVE.game, feedWith({ state: 'final' })), { card: { home: 91, away: 77, state: 'final', source: 'feed' } })
  eq('a live feed game with no score has none', cardScoreOf(LIVE.game, feedWith({ home: { name: 'Indiana Pacers', abbr: 'IND' } })), { why: 'feed-live-no-score' })
  eq('a state this census does not read has none', cardScoreOf(LIVE.game, feedWith({ state: 'delayed' })), { why: 'feed-delayed-no-score' })
  eq('finalized_at with no away score falls to the feed', cardScoreOf({ ...LIVE.game, finalized_at: '2026-12-20 22:45:25', home_score: 105, away_score: null }, LIVE.feedBody), { card: { home: 91, away: 77, state: 'live', source: 'feed' } })
  eq('a live feed game with no away score has none', cardScoreOf(LIVE.game, feedWith({ away: { name: 'Washington Wizards', abbr: 'WSH' } })), { why: 'feed-live-no-score' })
  eq('finalized_at without a score falls to the feed', cardScoreOf({ ...LIVE.game, finalized_at: '2026-12-20 22:45:25', home_score: null, away_score: null }, LIVE.feedBody), { card: { home: 91, away: 77, state: 'live', source: 'feed' } })
  eq('an unfinalised game with a score in the archive row is still the feed\'s (only a final is the archive\'s)', cardScoreOf({ ...LIVE.game, home_score: 5, away_score: 5 }, LIVE.feedBody), { card: { home: 91, away: 77, state: 'live', source: 'feed' } })
  // the feed's game for a card that carries no ESPN id (NHL: the feed has none either; the two club names join)
  const NHL = { espn_event_id: null, home: 'Sabres', away: 'Canadiens' }
  const nhlFeed = (...names) => names.map(([h, a]) => ({ state: 'live', home: { name: h, score: 1 }, away: { name: a, score: 0 } }))
  eq('SYNTHETIC: a feed game with no ESPN id joins by the two club names', feedGameFor(nhlFeed(['Buffalo Sabres', 'Montreal Canadiens']), NHL)?.home.name, 'Buffalo Sabres')
  eq('SYNTHETIC: two feed games with the same names are ambiguous, so none', feedGameFor(nhlFeed(['Buffalo Sabres', 'Montreal Canadiens'], ['Buffalo Sabres', 'Montreal Canadiens']), NHL), null)
  eq('SYNTHETIC: names that do not both match, none', feedGameFor(nhlFeed(['Buffalo Sabres', 'Boston Bruins']), NHL), null)
  eq('SYNTHETIC: home and away are not swapped', feedGameFor(nhlFeed(['Montreal Canadiens', 'Buffalo Sabres']), NHL), null)
  eq('SYNTHETIC: an empty club name joins nothing', feedGameFor(nhlFeed(['', '']), { espn_event_id: null, home: '', away: '' }), null)
  eq('SYNTHETIC: a short club name is the end of the feed\'s full name (Sabres of Buffalo Sabres), and the reverse too', [feedGameFor(nhlFeed(['Sabres', 'Canadiens']), { espn_event_id: null, home: 'Buffalo Sabres', away: 'Montreal Canadiens' }) !== null, feedGameFor(nhlFeed(['Buffalo Sabres', 'Montreal Canadiens']), { espn_event_id: null, home: 'Sabres', away: 'Canadiens' }) !== null], [true, true])
  eq('SYNTHETIC: a name that only shares the last letters does not join (abres vs Buffalo Sabres)', feedGameFor(nhlFeed(['Buffalo Sabres', 'Montreal Canadiens']), { espn_event_id: null, home: 'abres', away: 'Canadiens' }), null)
  eq('a feed game that has an ESPN id is joined by it, not by names', feedGameFor([{ espnEventId: '9', home: { name: 'Buffalo Sabres' }, away: { name: 'Montreal Canadiens' } }], NHL), null)

  // the feeds a run must read
  eq('a day of finalised games needs no feed', neededFeeds(reads), [])
  const liveDay = { ok: true, date: '2026-11-11', games: { regular: [LIVE.game], postseason: [] }, briefs: [{ id: 'game_live_nba_401909966', date: '2026-11-11', brief_type: 'game_live', sport: 'NBA', game_id: '401909966', brief_text: 'SYNTHETIC', updated_at: null }] }
  eq('an unfinished game with a game_live brief needs its sport and day', neededFeeds([{ day: '2026-11-11', status: 200, body: liveDay }]), [{ key: 'nba', day: '2026-11-11' }])
  eq('an unfinished game with no game_live brief needs none', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, briefs: [] } }]), [])
  eq('an unfinished game of a sport with no key needs none', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, games: { regular: [{ ...LIVE.game, sport: 'CBB' }], postseason: [] } } }]), [])
  eq('an unfinished game whose only brief is another type needs none', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, briefs: [{ ...liveDay.briefs[0], brief_type: 'pre_game' }] } }]), [])
  eq('an unfinished game whose game_live brief has no text needs none', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, briefs: [{ ...liveDay.briefs[0], brief_text: '  ' }] } }]), [])
  eq('a game_live brief dated another day needs none', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, briefs: [{ ...liveDay.briefs[0], date: '2026-11-10' }] } }]), [])
  eq('a day that did not answer needs none', neededFeeds([{ day: '2026-11-11', status: 500, body: null }]), [])
  eq('the same sport and day twice is one feed', neededFeeds([{ day: '2026-11-11', status: 200, body: { ...liveDay, games: { regular: [LIVE.game, { ...LIVE.game, id: 'NBA_2026-11-11_e2', espn_event_id: '2' }], postseason: [] }, briefs: [...liveDay.briefs, { ...liveDay.briefs[0], id: 'game_live_nba_2', game_id: '2' }] } }]).length, 1)

  // the census over the real day bodies: four game_live briefs, two of them on a final the card has moved past
  const col = collect(reads)
  const by = id => col.briefRows.find(b => b.briefId === id)
  eq('four game_live briefs read, four joined', [col.counts.liveBriefs, col.counts.liveWithText, col.counts.joined, col.counts.notJoined], [4, 4, 4, 0])
  eq('the Nets brief (104-100 with 13.7 s left; the card shows 105-102) differs, behind the recap', [by('game_live_nba_401910149').verdict, by('game_live_nba_401910149').shown], ['DIFFERS', false])
  eq('the Warriors brief (73-72 with 3:01 left; the card shows 101-116) differs, and the card shows it', [by('game_live_nba_401910157').verdict, by('game_live_nba_401910157').shown], ['DIFFERS', true])
  eq('the Packers brief (28-7, the card 28-7) is current', by('game_live_nfl_401873133').verdict, 'CURRENT')
  eq('the Montreal brief ("leads 2-1 entering the third period"; the card 4-3) is LEFT ALONE, not a difference', [by('game_live_nhl_401892954').verdict, by('game_live_nhl_401892954').shown], ['LEAVE-ONLY', true])
  const t = tally(col)
  eq('the headline: 2 differ, of 3 comparable, of 4 served; 1 of the 2 on a card that shows it', t.headline, { differs: 2, ofComparable: 3, ofServedLiveBriefsWithText: 4, differsShownOnTheCard: 1, differsBehindARecap: 1, comparableShownOnTheCard: 1 })
  eq('the claims: 2 differ, 1 current, 1 left alone', [t.claimVerdict.DIFFERS, t.claimVerdict.CURRENT, t.claimVerdict.LEAVE], [2, 1, 1])
  eq('the card was the archive on every claim', t.cardStateSeen, { 'archive:final': 4 })
  eq('by sport', t.bySport, { NBA: { liveBriefs: 2, comparable: 2, differs: 2 }, NFL: { liveBriefs: 1, comparable: 1, differs: 0 }, NHL: { liveBriefs: 1, comparable: 0, differs: 0 } })
  eq('claims are counted by sentence and by whole text, and the two agree here', [col.counts.claimsBySentence, col.counts.claimsWholeText], [4, 4])
  eq('a day read twice counts each brief once and says so', collect([...reads, ...reads]).counts.duplicateIds, 6)
  eq('a day that did not answer is not read', collect([{ day: '2026-12-20', status: 500, body: null }]).counts.liveBriefs, 0)
  eq('...and has no entry in the per-day counts', collect([{ day: '2026-12-20', status: 500, body: null }]).perDay, {})
  eq('the per-day counts are the day\'s own briefs and games', collect(reads).perDay, { '2026-12-20': { briefs: 5, games: 3 }, '2026-12-18': { briefs: 1, games: 1 } })
  eq('a brief dated another day is not this day\'s', collect([{ day: '2026-12-19', status: 200, body: D20 }]).counts.liveBriefs, 0)
  eq('a game_live brief no game joins is counted and kept as NOT-JOINED', ((c) => [c.counts.notJoined, c.briefRows[0].verdict])(collect([{ day: '2026-12-20', status: 200, body: { ...clone(D20), games: { regular: [], postseason: [] } } }])), [3, 'NOT-JOINED'])
  eq('a game_live brief with no text is not read', collect([{ day: '2026-12-20', status: 200, body: { ...clone(D20), briefs: D20.briefs.map(b => ({ ...b, brief_text: ' ' })) } }]).counts.liveWithText, 0)
  eq('a brief that is not game_live is not read (a recap with a score is A9\'s)', collect(reads).briefRows.filter(b => b.briefId.startsWith('game_recap')).length, 0)

  // the live path: the real unfinished game, with a game_live brief (SYNTHETIC text) against the real live feed
  const liveRun = (text, feeds) => collect([{ day: '2026-11-11', status: 200, body: { ...liveDay, briefs: [{ ...liveDay.briefs[0], brief_text: text }] } }], feeds)
  const FEEDS = { 'nba|2026-11-11': LIVE.feedBody }
  eq('SYNTHETIC: the brief says 88-77 with 10:57 left, the live card reads 91-77: differs', liveRun('Pacers lead the Wizards 88-77 with 10:57 remaining in the fourth quarter.', FEEDS).briefRows[0].verdict, 'DIFFERS')
  eq('SYNTHETIC: the brief says 91-77, the live card reads 91-77: current', liveRun('Pacers lead the Wizards 91-77 with 8:57 remaining in the fourth quarter.', FEEDS).briefRows[0].verdict, 'CURRENT')
  eq('SYNTHETIC: the same brief with the feed unread has no card score, and the row says why', ((r) => [r.briefRows[0].verdict, r.briefRows[0].noCard])(liveRun('Pacers lead the Wizards 88-77 with 10:57 remaining in the fourth quarter.', {})), ['NO-CARD', 'feed-not-read'])
  eq('SYNTHETIC: a historical sentence is left alone against the live card', liveRun('Pacers lead the Wizards 52-48 at halftime.', FEEDS).claimRows[0].verdict, 'LEAVE')
  eq('SYNTHETIC: the window is the claim\'s own SENTENCE\'s (a later sentence "through two periods" does not move the first one)', liveRun('Pacers lead the Wizards 91-77. The Wizards trailed all night through two periods.', FEEDS).claimRows[0], { ...liveRun('Pacers lead the Wizards 91-77. The Wizards trailed all night through two periods.', FEEDS).claimRows[0], cls: 'NOW', by: 'present-tense', verdict: 'CURRENT' })
  eq('SYNTHETIC: a brief with a current claim and a different one differs (the difference wins)', liveRun('Pacers lead the Wizards 91-77 with 8:57 remaining. Indiana was ahead 88-77 with 10:57 remaining.', FEEDS).briefRows[0].verdict, 'DIFFERS')
  eq('SYNTHETIC: the same two claims, the other way round, differ too', liveRun('Indiana was ahead 88-77 with 10:57 remaining. Pacers lead the Wizards 91-77 with 8:57 remaining.', FEEDS).briefRows[0].verdict, 'DIFFERS')
  const KNICKS = 'Karl-Anthony Towns leads the 15-13 Knicks with 21.3 PPG this season.'
  eq('SYNTHETIC: a brief of one team record only is NOT-A-SCORE-ONLY and is not compared', ((r) => [r.briefRows[0].verdict, r.claimRows[0].verdict, r.claimRows.length])(liveRun(KNICKS, FEEDS)), ['NOT-A-SCORE-ONLY', 'NOT-A-SCORE', 1])
  eq('SYNTHETIC: a team record beside a real current claim does not change the brief\'s verdict', liveRun(KNICKS + ' Pacers lead the Wizards 91-77 with 8:57 remaining.', FEEDS).briefRows[0].verdict, 'CURRENT')
  const UNB = 'Alex Laferriere recorded 3 goals tonight at Nationwide Arena, fueling a 4-4 tie between the Kings and Blue Jackets in the third period.'
  const tu = tally(liveRun(UNB, FEEDS))
  eq('a real UNBOUND sentence against the live card: counted apart from the headline', [tu.briefVerdict, tu.unboundDiffers, tu.headline.differs, tu.headline.ofComparable], [{ UNBOUND: 1 }, 1, 0, 0])
  eq('a brief with no card score is named by why (feed not read)', tally(liveRun('Pacers lead the Wizards 88-77 with 10:57 remaining in the fourth quarter.', {})).noCardScore, { 'feed-not-read': 1 })
  const noRecap = { ...clone(D20), briefs: D20.briefs.filter(b => b.brief_type !== 'game_recap') }
  eq('with the recaps gone every brief of the day is on a card that shows it', tally(collect([{ day: '2026-12-20', status: 200, body: noRecap }])).headline, { differs: 2, ofComparable: 3, ofServedLiveBriefsWithText: 3, differsShownOnTheCard: 2, differsBehindARecap: 0, comparableShownOnTheCard: 3 })
  eq('the left-alone and unbound counts of the real day bodies', [t.leftAlone, t.unboundDiffers], [1, 0])
  const tl = tally(liveRun('Pacers lead the Wizards 88-77 with 10:57 remaining in the fourth quarter.', FEEDS))
  eq('the live card is counted as the feed\'s', tl.cardStateSeen, { 'feed:live': 1 })

  // days
  eq('a day list is inclusive at both ends', daysBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  eq('a one-day list is that day', daysBetween('2026-12-21', '2026-12-21'), ['2026-12-21'])
  eq('/context serves the narratives of earlier days; only the day\'s own briefs are read', briefsOfDay({ briefs: [{ id: 1, date: '2026-12-21' }, { id: 2, date: '2026-12-20' }] }, '2026-12-21').map(b => b.id), [1])
  eq('both the regular and the post-season games are the day\'s games', gamesOf({ games: { regular: [{ id: 'a' }], postseason: [{ id: 'b' }] } }).map(g => g.id), ['a', 'b'])

  } catch (e) { bad.push('the self-test itself threw: ' + String(e.stack ?? e).split('\n').slice(0, 3).join(' | ')) }
  if (bad.length) { for (const b of bad) console.error('FAIL ' + b); process.exit(1) }
  console.log(`${checks}/${checks} checks passed`)
}


// ── the read (not run by --self-test) ─────────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}
const pool = async (items, n, f) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]) } })); return out }

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1]
  const today = new Date().toISOString().slice(0, 10)
  const to = arg('to', today)
  const from = arg('from', new Date(Date.parse(`${to}T12:00:00Z`) - 2 * 86400000).toISOString().slice(0, 10))
  const days = daysBetween(from, to)
  const out = { generatedAt: new Date().toISOString(), relay: RELAY, from, to, window: { classes: ['PERIOD', 'EARLIER', 'NOW', 'RESULT', 'UNBOUND'], notCovered: NOT_COVERED } }
  const reads = await pool(days, 3, async day => ({ day, ...(await getJson(`${RELAY}/context/date/${day}?include=cbb`)) }))
  const need = neededFeeds(reads)
  const feedReads = await pool(need, 3, async n => ({ ...n, ...(await getJson(`${RELAY}/v2/games?sport=${n.key}&date=${n.day}`)) }))
  const feeds = Object.fromEntries(feedReads.filter(f => f.status === 200 && f.body).map(f => [`${f.key}|${f.day}`, f.body]))
  const col = collect(reads, feeds)
  const t = tally(col)
  const answered = reads.filter(r => r.status === 200 && r.body).length
  out.coverage = `read ${days.length} day(s) ${from}..${to} (the day the stored brief is dated); ${answered} answered 200 and ${days.length - answered} did not; ${col.counts.briefsDated} distinct stored briefs dated those days, `
    + `${col.counts.liveBriefs} game_live (${col.counts.liveWithText} with text), ${col.counts.joined} joined to a game and ${col.counts.notJoined} did not; feeds read ${Object.keys(feeds).length} of ${need.length} needed; `
    + `claims: ${col.counts.claimsBySentence} by sentence, ${col.counts.claimsWholeText} by whole text; ${t.headline.differs} of ${t.headline.ofComparable} comparable game_live briefs carry a scoreline the card does not show (${t.headline.differsShownOnTheCard} of those on a card that shows them)`
  out.daysNotAnswered = reads.filter(r => !(r.status === 200 && r.body)).map(r => ({ day: r.day, status: r.status }))
  out.feedsNotAnswered = feedReads.filter(f => !(f.status === 200 && f.body)).map(f => ({ key: f.key, day: f.day, status: f.status }))
  out.perDay = col.perDay
  out.counts = col.counts
  out.tally = t
  out.briefRows = col.briefRows
  out.claimRows = col.claimRows
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/stale-scoreline-census-${stamp}.json`
  if (existsSync(path)) { console.error(`${path} exists; this census never overwrites a record`); process.exit(1) }
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ wrote: path, coverage: out.coverage, headline: t.headline, briefVerdict: t.briefVerdict, claimVerdict: t.claimVerdict, noCardScore: t.noCardScore, unboundDiffers: t.unboundDiffers, leftAlone: t.leftAlone }, null, 1))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
