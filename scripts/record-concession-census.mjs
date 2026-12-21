// A8 (ii) of docs/CC-CMD-2026-08-23-finality-dimension.md: MEASURE how many stored briefs put a concession on a poor record after a loss ("fell to 15-12 overall despite their 6-7 home record").
// Owner, 2026-12-17: "small discrepancy on the phrasing of the home record in the last sentence which is A, under .500 and B, not as good as the road record". The item (G3, A8): "a narrow
// detector for the owner's case: a loss verb in the clause and `despite <possessive> W-L <home|road|overall> record` with W not above L. Not every 'despite': G3 shows valid ones."
//
// This reads and records and changes nothing: no stored brief is touched, no check refuses anything (as A3 stage 1: what a check should do about a hit is decided after this has said how
// common one is). Every run writes a NEW dated file in outbox/ and will not overwrite one that exists.
//
// THE DETECTOR (pure; text only, no context is read). For each sentence with "despite" followed, within the same sentence, by a figure W-L and the word "record" (or "mark"):
//   shape     `despite` + a possessive ("their", "its", "his", "her", "the team's", "LA's", "the Pistons'") + up to two words + W-L[-X] + (home|road|away|overall|season|total)? + record|mark
//   clause    the stretch around "despite" bounded by ; : a dash ( and by the words while / but / whereas / though / although / as / and / when. A comma does not bound it: "fell to 15-12,
//             despite their 6-7 home record" is one clause.
//   verb      one of LOSS_VERBS inside that clause
//   record    W not above L (the first two numbers; a tie counts, as the item words it; `tie: true` is on the row)
// CLASS: HIT when all four hold. SHORTFALL (shape and record hold, no loss verb, but a shortfall verb: "failed to overcome the deficit", "trails"; added after the first run found two such sentences, below).
// NO-LOSS-VERB (shape and record hold, neither verb in the clause), W-ABOVE-L (a record above .500 after "despite": valid after a loss, incoherent after a win;
// `lossVerb` says which), OTHER-SHAPE (a "despite" with a W-L figure and a record word that the shape does not read: no possessive, "carrying", a score). The class is evidence, not a verdict:
// the file keeps every sentence so a reader can overrule any row.
//
// HAND CLASSIFICATION (G3_HAND): the four NBA briefs of G3 that put a record directly after "despite", judged by hand against ESPN's own records (summary header and team schedule, read
// 2026-12-21; method below), so the detector is judged against them. --self-test requires the detector to give each its expected class on the verbatim stored sentence.
//
// Rule 91: the coverage is printed in the result and in the record: days read and how many answered, briefs read, briefs with "despite", sentences with a W-L figure and a record word, and the
// ones the shape did not read are counted by name, never dropped. What the detector does NOT read is stated in NOT_COVERED.
//
// Usage: node scripts/record-concession-census.mjs --self-test
//        node scripts/record-concession-census.mjs [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--out=outbox]   (reads the relay's /context/date/<day> per day; writes outbox/record-concession-census-<UTC stamp>.json,
//        never over an existing file)
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'

/** Words that make the clause a loss. "dropped" and "drops" count only before "to", "a", "its", "their" or "the" ("dropped to 6-7"), never as slang for scoring ("dropped 30 points"). */
export const LOSS_VERBS = ['fell', 'falls', 'lost', 'loses', 'losing', 'slipped', 'slid', 'suffered', 'stumbled', 'tumbled', 'sank', 'beaten', 'came up short', 'dropped (?:to|a|its|their|the)', 'drops (?:to|a|its|their|the)']
const LOSS = new RegExp(`\\b(?:${LOSS_VERBS.join('|')})\\b`, 'i')

/** Words that make the clause a shortfall, not yet a loss: a deficit or a failure ("trails", "failed to overcome"). Read 2026-12-21: the first run of this census found two stored sentences
 *  that are the owner's inversion with a verb outside LOSS_VERBS ("The Kansas City Royals failed to overcome the 1-run deficit despite their 67-89 record"; "Despite Rotherham's 3-7-8 record this
 *  season, the home side failed to generate meaningful chances"); they are their own class so the count of the item's detector (HIT) stays the item's. */
export const SHORTFALL_VERBS = ['failed to', 'failing to', 'trail', 'trails', 'trailed', 'trailing']
const SHORTFALL = new RegExp(`\\b(?:${SHORTFALL_VERBS.join('|')})\\b`, 'i')

/** What the word between the figure and "record" says: home, road (away is the same split) or the overall record (a season or total record, or none written). */
export const KINDS = { home: 'home', road: 'road', away: 'road', overall: 'overall', season: 'overall', total: 'overall' }

/** The words that end a clause (a comma does not). */
const BOUNDARY = /;|:|\u2014|\u2013|\(|\s(?:while|but|whereas|though|although|as|and|when)\s/gi

const SHAPE = /\bdespite\s+(their|its|his|her|(?:[A-Za-z.]+\s+){0,3}[A-Za-z.]+['\u2019]s?)\s+(?:\w+\s+){0,2}?(\d{1,2})-(\d{1,2})(?:-(\d{1,2}))?\s+(?:(home|road|away|overall|season|total)\s+)?(?:record|mark)\b/i
/** A "despite" followed by a W-L looking figure and a record word, in whatever shape (the shape above reads some of these). */
const NEAR = /\bdespite\b[^.!?]{0,80}?\d{1,2}-\d{1,2}(?:-\d{1,2})?[^.!?]{0,30}?\b(?:record|mark|at home|on the road)\b/i

/** Sentences of a brief. Pure. */
export const sentencesOf = text => String(text ?? '').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean)

/** The clause around [from, to) in s: from the last boundary before `from` to the first boundary at or after `to`. Pure. */
export const clauseAround = (s, from, to) => {
  let start = 0, end = s.length
  for (const m of s.matchAll(BOUNDARY)) {
    if (m.index + m[0].length <= from) start = m.index + m[0].length
    else if (m.index >= to) { end = m.index; break }
  }
  return s.slice(start, end)
}

/** Judge one sentence: null when it has no "despite" with a W-L figure and a record word, else the row. Pure. */
export const judge = s => {
  if (!NEAR.test(s)) return null
  const m = SHAPE.exec(s)
  if (!m) return { class: 'OTHER-SHAPE', sentence: s }
  const [text, possessive, w, l, third, kindWord] = m
  const clause = clauseAround(s, m.index, m.index + text.length)
  const verb = LOSS.exec(clause)?.[0] ?? null
  const win = Number(w), loss = Number(l)
  const row = { sentence: s, clause: clause.trim(), possessive, record: `${w}-${l}${third !== undefined ? `-${third}` : ''}`, kind: KINDS[String(kindWord ?? 'overall').toLowerCase()], kindWritten: kindWord ? kindWord.toLowerCase() : 'bare', lossVerb: verb, tie: win === loss }
  if (win > loss) return { class: 'W-ABOVE-L', ...row }
  if (!verb) {
    const shortfall = SHORTFALL.exec(clause)?.[0] ?? null
    return shortfall ? { class: 'SHORTFALL', ...row, shortfallVerb: shortfall } : { class: 'NO-LOSS-VERB', ...row }
  }
  return { class: 'HIT', ...row }
}

export const CLASSES = ['HIT', 'SHORTFALL', 'NO-LOSS-VERB', 'W-ABOVE-L', 'OTHER-SHAPE']

/** One row per sentence of a brief that the detector read at all. Pure. */
export const rowsOf = brief => sentencesOf(brief.brief_text).map(judge).filter(Boolean).map(r => ({ briefId: brief.id, gameId: brief.game_id ?? null, briefType: brief.brief_type, sport: brief.sport ?? null, date: brief.date, ...r }))

/** Counts by class, overall and by brief type and sport, and the distinct sentences (live and recap rows of one game carry the same sentence). Pure. */
export const tally = rows => {
  const by = f => rows.reduce((a, r) => { const k = f(r) ?? 'none'; a[k] ??= {}; a[k][r.class] = (a[k][r.class] ?? 0) + 1; return a }, {})
  const all = rows.reduce((a, r) => (a[r.class] = (a[r.class] ?? 0) + 1, a), {})
  const distinct = rows.reduce((a, r) => { const k = `${r.gameId}|${r.sentence}`; (a[r.class] ??= new Set()).add(k); return a }, {})
  const distinctByClass = Object.fromEntries(Object.entries(distinct).map(([c, set]) => [c, set.size]))
  const hits = rows.filter(r => r.class === 'HIT')
  return { all, distinctByClass, byType: by(r => r.briefType), bySport: by(r => r.sport), hitsByKind: hits.reduce((a, r) => (a[r.kind] = (a[r.kind] ?? 0) + 1, a), {}), hitsTied: hits.filter(r => r.tie).length, hitsBareRecord: hits.filter(r => r.kindWritten === 'bare').length }
}

/** What this detector does not read, printed with the result (Rule 91). */
export const NOT_COVERED = [
  'a concession on a record written without "despite" ("although their home record is 6-7", "even with a 6-7 home mark")',
  'a W-L figure that is not directly after "despite <possessive>" (OTHER-SHAPE rows say how many there are)',
  'a loss named by something other than LOSS_VERBS or SHORTFALL_VERBS ("took the L", "was handed", "came out on the wrong end"); a verb in a clause the boundary words did not separate',
  'whether the figure is the right split or the right number (A9 compares a record claim with the context; this reads only the sentence)',
  'a record above .500 after "despite" in a WIN ("led the team despite their 10-3 road record"): counted as W-ABOVE-L with lossVerb null, not judged',
]

/** The four NBA briefs of G3 that put a record directly after "despite", judged by hand. Source: the stored brief_text (D1 `briefs`, read 2026-12-21) and ESPN (site.api.espn.com summary header
 *  and team schedule of each team, read 2026-12-21: records counted from the completed regular-season games, the NBA Cup quarterfinal counted as ESPN's own header counts it).
 *  `expect` is the class the detector must give the sentence. */
export const G3_HAND = [
  { gameId: '401910119', date: '2026-12-16', briefIds: ['game_live_nba_401910119', 'game_recap_nba_401910119'], sentence: 'Duncan Robinson led Detroit with 17 points tonight but couldn\'t generate enough offense as the Pistons fell to 15-12 overall despite their 6-7 home record.',
    espn: 'Detroit (home) lost 108-120 to Phoenix. Before the game 15-10, home 6-6, road 9-4; ESPN header after the game 15-11, home 6-7, so road 9-4 (.692).', verdict: 'DEFECT',
    why: 'the home record 6-7 is under .500 (.462) and worse than the road record 9-4 (.692), so the loss cannot have been "despite" it; the sentence also says 15-12 where ESPN says 15-11 (G3 computed a road record of 9-5 from the brief\'s own 15-12)', expect: 'HIT' },
  { gameId: '401910129', date: '2026-12-16', briefIds: ['game_live_nba_401910129', 'pre_game_NBA_2026-12-16_e401910129'], sentence: 'The line sits at Lakers -1.5, suggesting oddsmakers view this as a coin flip despite LA\'s 19-6 season record versus Minnesota\'s 20-7.',
    espn: 'LAL at MIN. Before the game LAL 19-6 (home 9-3, road 10-3) and MIN 20-7 (home 10-4, road 10-3).', verdict: 'VALID', why: 'both records are exact as of the tip and both halves of the comparison are in the sentence; no loss is described', expect: 'W-ABOVE-L' },
  { gameId: '401910076', date: '2026-12-02', briefIds: ['game_live_nba_401910076', 'game_recap_nba_401910076'], sentence: 'The Pistons improved to 6-4 at home this season, while Ty Jerome led the Grizzlies with 17 points tonight despite the team\'s 10-3 road record this season.',
    espn: 'Memphis (away) lost 89-97 at Detroit. Memphis road record 10-2 before the game, 10-3 after (the sentence has the post-game record).', verdict: 'INCOHERENT',
    why: 'the figure is right but a good road record (10-3) is nothing to lead a scoring column "despite"; a different defect from the owner\'s, and one the detector does not claim (W above L, no loss verb)', expect: 'W-ABOVE-L' },
  { gameId: '401910082', date: '2026-12-02', briefIds: ['game_live_nba_401910082', 'pre_game_NBA_2026-12-02_e401910082'], sentence: 'Brooklyn holds a narrow edge despite their 4-8 road record this season.',
    espn: 'Brooklyn (away) won 119-111 at Oklahoma City. Brooklyn road record 4-8 before the game (5-8 after).', verdict: 'VALID', why: 'Brooklyn is the road team, 4-8 is the road split that applies, the number is exact as of the tip, and an edge despite a poor road record is a coherent concession', expect: 'NO-LOSS-VERB' },
]

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  const C = s => judge(s)?.class ?? null
  // the four G3 sentences, verbatim from the stored briefs
  for (const g of G3_HAND) eq(`G3 ${g.gameId} (${g.verdict}): the detector gives ${g.expect}`, C(g.sentence), g.expect)
  eq('G3 hand classification: exactly one of the four is the owner\'s defect', G3_HAND.filter(g => g.verdict === 'DEFECT').length, 1)
  eq('the defect row carries the loss verb, the record and the split the detector read', (({ lossVerb, record, kind, possessive }) => ({ lossVerb, record, kind, possessive }))(judge(G3_HAND[0].sentence)), { lossVerb: 'fell', record: '6-7', kind: 'home', possessive: 'their' })
  // the branches
  eq('a loss verb is required: a win with a poor record is a valid concession', C('Brooklyn won 119-111 despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('a record above .500 after a loss is a valid concession, not a hit', C('Memphis lost 97-89 despite their 10-3 road record.'), 'W-ABOVE-L')
  eq('...and the row says a loss verb was there', judge('Memphis lost 97-89 despite their 10-3 road record.').lossVerb, 'lost')
  eq('a tie counts as "W not above L" (the item\'s wording) and is flagged', [C('The Pistons fell to 13-13 despite their 6-6 home record.'), judge('The Pistons fell to 13-13 despite their 6-6 home record.').tie], ['HIT', true])
  eq('a comma before "despite" does not end the clause', C('The Pistons fell to 15-12, despite their 6-7 home record.'), 'HIT')
  eq('a loss verb in ANOTHER clause does not count ("while" ends the clause)', C('Boston fell 100-90, while Brooklyn holds an edge despite their 4-8 road record.'), 'NO-LOSS-VERB')
  for (const w of ['but', 'whereas', 'though', 'although', 'as', 'and', 'when']) eq(`"${w}" ends the clause`, C(`Boston lost 100-90 ${w} Brooklyn won despite their 4-8 road record.`), 'NO-LOSS-VERB')
  eq('a semicolon ends the clause', C('Boston lost 100-90; Brooklyn won despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('a dash ends the clause', C('Boston lost 100-90 \u2014 Brooklyn won despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('an en dash ends the clause', C('Boston lost 100-90 \u2013 Brooklyn won despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('a colon ends the clause', C('Boston lost 100-90: Brooklyn won despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('a parenthesis ends the clause', C('Boston lost 100-90 (Brooklyn won despite their 4-8 road record).'), 'NO-LOSS-VERB')
  eq('a sentence that OPENS with "Despite" takes the verb that follows it in the clause', C('Despite their 6-7 home record, the Pistons lost 120-108.'), 'HIT')
  eq('...and not a verb after a boundary word that follows it', C('Despite their 6-7 home record the Pistons won, but Phoenix lost 120-108.'), 'NO-LOSS-VERB')
  // written out here: a loop over LOSS_VERBS would lose the test of a verb with the verb
  eq('LOSS_VERBS is exactly this list (written out here, so a verb dropped from it is seen)', LOSS_VERBS, ['fell', 'falls', 'lost', 'loses', 'losing', 'slipped', 'slid', 'suffered', 'stumbled', 'tumbled', 'sank', 'beaten', 'came up short', 'dropped (?:to|a|its|their|the)', 'drops (?:to|a|its|their|the)'])
  for (const word of ['fell', 'falls', 'lost', 'loses', 'losing', 'slipped', 'slid', 'suffered', 'stumbled', 'tumbled', 'sank', 'beaten', 'came up short', 'dropped to', 'drops to'])
    eq(`the loss verb "${word}" is read`, C(`The Pistons ${word} 6-7 on the night despite their 6-7 home record.`), 'HIT')
  // the shortfall verbs, written out (a loop over the exported list would lose a verb's test with the verb)
  eq('SHORTFALL_VERBS is exactly this list (written out here, so a verb dropped from it is seen)', SHORTFALL_VERBS, ['failed to', 'failing to', 'trail', 'trails', 'trailed', 'trailing'])
  for (const word of ['failed to', 'failing to', 'trail', 'trails', 'trailed', 'trailing']) eq(`the shortfall verb "${word}" is read`, C(`The Pistons ${word} Phoenix on the night despite their 6-7 home record.`), 'SHORTFALL')
  eq('the two stored sentences the first run found: a failure and a poor record, verbatim', [C('The Kansas City Royals failed to overcome the 1-run deficit despite their 67-89 record.'), C("Despite Rotherham's 3-7-8 record this season, the home side failed to generate meaningful chances at the AESSEAL New York Stadium.")], ['SHORTFALL', 'SHORTFALL'])
  eq('a loss verb outranks a shortfall verb in the same clause', C('The Pistons lost, trailing throughout despite their 6-7 home record.'), 'HIT')
  eq('a shortfall with a record above .500 is a valid concession, not a shortfall hit (the Giants, verbatim)', C('The Giants trail by three points tonight despite their 5-2-1 record this season.'), 'W-ABOVE-L')
  eq('a shortfall verb in another clause does not count', C('Boston trails 100-90, while Brooklyn holds an edge despite their 4-8 road record.'), 'NO-LOSS-VERB')
  eq('a shortfall verb is a whole word ("trailer" is not "trail")', C('The trailer for the game was good despite their 6-7 home record.'), 'NO-LOSS-VERB')
  eq('a shortfall verb at the start of a sentence is read in either case', C('Trailing at the half despite their 6-7 home record, Detroit rallied.'), 'SHORTFALL')
  eq('the row of a shortfall names the verb it read', judge('The Pistons trailed despite their 6-7 home record.').shortfallVerb, 'trailed')
  eq('a loss verb is a whole word ("fellow" is not "fell")', C("The Pistons' fellow starters shot well despite their 6-7 home record."), 'NO-LOSS-VERB')
  eq('a loss verb at the start of a sentence is read in either case', C('Lost 120-108 despite their 6-7 home record.'), 'HIT')
  eq('a kind word in capitals is the same split', judge('The Pistons lost despite their 6-7 Home record.')?.kind, 'home')
  eq('"dropped" as slang for scoring is not a loss', C('Robinson dropped 30 points despite their 6-7 home record.'), 'NO-LOSS-VERB')
  eq('"drops" as slang for scoring is not a loss', C('Robinson drops 30 points despite their 6-7 home record.'), 'NO-LOSS-VERB')
  eq('a possessive is required: "a 6-7 home record" is OTHER-SHAPE, counted, not read', C('The Pistons lost despite a 6-7 home record.'), 'OTHER-SHAPE')
  eq('"carrying" is OTHER-SHAPE', C('The Pistons lost despite carrying a 6-7 home record.'), 'OTHER-SHAPE')
  for (const [p, name] of [['their', 'their'], ['its', 'its'], ['his', 'his'], ['her', 'her'], ["the team's", "the team's"], ["LA's", "LA's"], ["the Pistons'", "the Pistons'"], ['the Pistons\u2019', 'a curly apostrophe'], ["Detroit's", "Detroit's"]])
    eq(`the possessive ${name} is read`, C(`The Pistons lost despite ${p} 6-7 home record.`), 'HIT')
  for (const [w, k] of [['home', 'home'], ['road', 'road'], ['away', 'road'], ['overall', 'overall'], ['season', 'overall'], ['total', 'overall']])
    eq(`"${w} record" is the ${k} split`, judge(`The Pistons lost despite their 6-7 ${w} record.`)?.kind, k)
  eq('a bare "record" is the overall record and says it was bare', (({ kind, kindWritten }) => ({ kind, kindWritten }))(judge('The Pistons lost despite their 6-7 record.')), { kind: 'overall', kindWritten: 'bare' })
  eq('"mark" reads as "record"', C('The Pistons lost despite their 6-7 home mark.'), 'HIT')
  eq('a W-L-T record is read and keeps its third number', judge('The Oilers lost despite their 10-14-2 road record.').record, '10-14-2')
  eq('up to two words between the possessive and the figure are allowed ("winless 0-4")', C("Boston lost despite the Nets' winless 0-4 record."), 'HIT')
  eq('three words between the possessive and the figure are not', C('The Pistons lost despite their very very poor 6-7 home record.'), 'OTHER-SHAPE')
  eq('a possessive of seven words is not read (the shape allows a possessive of up to four)', C("The Pistons lost despite the long and winding history of the Pistons' 6-7 home record."), 'OTHER-SHAPE')
  eq('"at home" after a figure is counted as a record sentence the shape did not read', C('The Pistons lost despite being 6-7 at home.'), 'OTHER-SHAPE')
  eq('"on the road" after a figure is counted as a record sentence the shape did not read', C('Brooklyn won despite going 4-8 on the road.'), 'OTHER-SHAPE')
  eq('"despite" with no figure and no record word is not a row at all', judge('The Pistons lost despite a late rally.'), null)
  eq('a score after "despite" is not a record unless a record word follows', judge('The Pistons lost despite a 20-8 run in the fourth.'), null)
  eq('a sentence with no "despite" is not a row', judge('The Pistons fell to 15-12 overall with a 6-7 home record.'), null)
  eq('"Despite" in capitals at the start is read', C('Despite their 6-7 home record, Detroit fell 120-108.'), 'HIT')
  // rows and tally
  const b = (id, type, sport, text, gameId = 'g1') => ({ id, game_id: gameId, brief_type: type, sport, date: '2026-12-16', brief_text: text })
  const t1 = 'The Pistons fell to 15-12 overall despite their 6-7 home record.'
  const rows = [...rowsOf(b('a', 'game_live', 'NBA', `Intro. ${t1}`)), ...rowsOf(b('b', 'game_recap', 'NBA', t1)), ...rowsOf(b('c', 'pre_game', 'NHL', 'Brooklyn won despite their 4-8 road record.', 'g2')), ...rowsOf(b('d', 'night_owl', 'EFL', 'Hull lost despite carrying a 6-7 record.', 'g3'))]
  eq('rowsOf reads only the sentence that has a row, and carries the brief\'s ids', rows.map(r => [r.briefId, r.briefType, r.class]), [['a', 'game_live', 'HIT'], ['b', 'game_recap', 'HIT'], ['c', 'pre_game', 'NO-LOSS-VERB'], ['d', 'night_owl', 'OTHER-SHAPE']])
  const tl = tally(rows)
  eq('tally counts rows by class', tl.all, { HIT: 2, 'NO-LOSS-VERB': 1, 'OTHER-SHAPE': 1 })
  eq('tally counts the same sentence of one game once (live and recap rows are one sentence)', tl.distinctByClass, { HIT: 1, 'NO-LOSS-VERB': 1, 'OTHER-SHAPE': 1 })
  eq('tally counts by type and by sport', [tl.byType.game_recap, tl.bySport.NHL], [{ HIT: 1 }, { 'NO-LOSS-VERB': 1 }])
  eq('tally says which split the hits were about and how many were ties or bare', [tl.hitsByKind, tl.hitsTied, tl.hitsBareRecord], [{ home: 2 }, 0, 0])
  const tie = rowsOf(b('e', 'game_recap', 'NBA', 'The Pistons fell to 13-13 despite their 6-6 record.', 'g1'))
  const tl2 = tally([...rows, ...rowsOf(b('f', 'game_recap', 'NBA', t1, 'g4')), ...tie, ...rowsOf({ id: 'g', brief_type: 'game_live', date: 'd', brief_text: t1 })])
  eq('tally counts the same sentence of two games twice, and a brief with no game id or sport under "none"', [tl2.all.HIT, tl2.distinctByClass.HIT, tl2.bySport.none], [5, 4, { HIT: 1 }])
  eq('tally counts the ties and the bare records among the hits', [tl2.hitsTied, tl2.hitsBareRecord, tl2.hitsByKind], [1, 1, { home: 4, overall: 1 }])
  // the read: which briefs of a day's answer are the day's, and that a brief is read once
  eq('a day list is inclusive at both ends', daysBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  eq('a day list of one day is that day', daysBetween('2026-12-16', '2026-12-16'), ['2026-12-16'])
  const dayBody = { briefs: [{ id: 'x', date: '2026-12-16', brief_text: t1 }, { id: 'n1', date: '2026-07-04', brief_type: 'narrative_context', brief_text: 'despite their 6-7 home record the Pistons lost' }, { id: 'y', date: '2026-12-15', brief_text: 'plain' }] }
  eq('only the briefs dated the day itself are the day\'s (narratives dated earlier ride along on every answer)', briefsOfDay(dayBody, '2026-12-16').map(x => x.id), ['x'])
  eq('a day with no body has no briefs', briefsOfDay(null, '2026-12-16'), [])
  const cl = collect([{ day: '2026-12-16', status: 200, body: dayBody }, { day: '2026-12-15', status: 200, body: dayBody }, { day: '2026-12-14', status: 500, body: null }])
  eq('collect counts the briefs and the "despite" ones, and skips a day that did not answer', [cl.briefsRead, cl.withDespite, cl.rows.length, cl.perDay, cl.duplicateIds], [2, 1, 1, { '2026-12-16': 1, '2026-12-15': 1 }, 0])
  const dupBody = { briefs: [{ id: 'x', date: '2026-12-16', brief_text: t1 }, { id: 'x', date: '2026-12-16', brief_text: t1 }] }
  eq('a brief id seen twice is read once and counted', (({ briefsRead, withDespite, rows, duplicateIds }) => [briefsRead, withDespite, rows.length, duplicateIds])(collect([{ day: '2026-12-16', status: 200, body: dupBody }])), [1, 1, 1, 1])
  eq('a sentence is split like the stored text: a heading line is another sentence', sentencesOf('FIELD Game Brief\nThe Pistons lost. Next.'), ['FIELD Game Brief', 'The Pistons lost.', 'Next.'])
  eq('CLASSES is exactly the set a row can take (written out here, so a class dropped from the list is seen)', [...CLASSES].sort(), ['HIT', 'NO-LOSS-VERB', 'OTHER-SHAPE', 'SHORTFALL', 'W-ABOVE-L'])
  eq('every class the detector returns is in CLASSES', [...new Set([...G3_HAND.map(g => C(g.sentence)), C('The Pistons lost despite a 6-7 home record.')])].every(c => CLASSES.includes(c)), true)
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', C(G3_HAND[0].sentence), 'NO-LOSS-VERB')
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('record-concession-census self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── the read (not run by --self-test) ────────────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}
const pool = async (items, n, f) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]) } })); return out }
/** Every calendar day from `from` to `to`, inclusive, as YYYY-MM-DD. Pure. */
export const daysBetween = (from, to) => { const out = []; for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out }

/** /context/date/<day> serves the briefs whose `date` is the day AND every narrative_context and standings_snapshot dated on or before it (read 2026-12-21: 256 briefs for 2026-12-16, 73 of them dated
 *  that day, and D1 holds 73 for that date). Only a brief dated the day itself is this day's, so each stored brief is read once. Pure. */
export const briefsOfDay = (body, day) => (body?.briefs ?? []).filter(b => b.date === day)

/** Rows and counts over the answers of the day route: `reads` is [{ day, status, body }]. A brief id is read once; one seen again is counted in `duplicateIds` (the premise that `briefs.id` is
 *  unique and each brief is dated one day is stated in the result, not assumed). Pure. */
export const collect = reads => {
  const seen = new Set(), rows = [], perDay = {}
  let briefsRead = 0, withDespite = 0, duplicateIds = 0
  for (const r of reads) {
    if (!r.body) continue
    const mine = briefsOfDay(r.body, r.day)
    perDay[r.day] = mine.length
    for (const b of mine) {
      if (seen.has(b.id)) { duplicateIds++; continue }
      seen.add(b.id); briefsRead++
      if (/despite/i.test(b.brief_text ?? '')) withDespite++
      rows.push(...rowsOf(b))
    }
  }
  return { rows, perDay, briefsRead, withDespite, duplicateIds }
}

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1]
  const today = new Date().toISOString().slice(0, 10)
  const from = arg('from', '2025-09-16'), to = arg('to', today)
  const days = daysBetween(from, to)
  const out = { generatedAt: new Date().toISOString(), relay: RELAY, from, to, detector: { lossVerbs: LOSS_VERBS, kinds: KINDS, notCovered: NOT_COVERED }, g3Hand: G3_HAND }
  const reads = await pool(days, 3, async day => ({ day, ...(await getJson(`${RELAY}/context/date/${day}?include=cbb`)) }))
  const { rows, perDay, briefsRead, withDespite, duplicateIds } = collect(reads)
  const answered = reads.filter(r => r.status === 200 && r.body).length
  out.coverage = `read ${days.length} day(s) ${from}..${to} (the day the stored brief is dated); ${answered} answered 200 and ${days.length - answered} did not; ${briefsRead} distinct stored briefs searched (${duplicateIds} brief id(s) seen twice and read once), ${withDespite} of them hold "despite"; ${rows.length} sentence(s) with "despite", a W-L figure and a record word were read, of which ${rows.filter(r => r.class === 'OTHER-SHAPE').length} the shape did not read (OTHER-SHAPE)`
  out.daysNotAnswered = reads.filter(r => !(r.status === 200 && r.body)).map(r => ({ day: r.day, status: r.status }))
  out.briefsPerDay = perDay
  out.tally = tally(rows)
  out.hitRows = rows.filter(r => r.class === 'HIT')
  out.rows = rows
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/record-concession-census-${stamp}.json`
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ wrote: path, coverage: out.coverage, tally: out.tally.all, distinctByClass: out.tally.distinctByClass, hitsByKind: out.tally.hitsByKind, hitsTied: out.tally.hitsTied, hitsBareRecord: out.tally.hitsBareRecord, bySport: out.tally.bySport, byType: out.tally.byType, notCovered: NOT_COVERED }, null, 1))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
