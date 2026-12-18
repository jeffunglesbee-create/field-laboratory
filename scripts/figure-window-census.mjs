// A3 of docs/CC-CMD-2026-08-23-finality-dimension.md, stage 1: MEASURE how often a stored brief puts a window word on a figure it does not belong to.
// Owner, 2026-12-18, asked which route A3 should take: "We want whatever gets us the most information without deleting or overwriting anything."
// So this reads and records and changes nothing: no stored brief is touched, no score or era moves, no check refuses anything, and every run writes a NEW dated file
// (it will not overwrite one that exists). What a check should do about a mismatch is decided after this has said how common one is.
//
// THE PREMISE IT TESTS (F5): a box-score figure is labelled "this season". Measured by hand on 2026-12-18 on one slate, 3 of the 3 sentences that could be checked against a
// final box score were game figures labelled as season figures (Avdija 22 points and 10 rebounds = his game line, "this season"; McTavish "2 goals this season" = his game goals,
// his year-to-date goals are 12; Draisaitl "2 goals this season" = game goals, year-to-date 31). A fourth could not be checked (Aldama, live brief, final line later). This script
// turns that into a rate over every stored game brief of the days it is given.
//
// HOW A FIGURE IS JUDGED. For each stored `game_live`, `game_recap` and `pre_game` brief of an NBA or NHL game, each sentence is split into clauses; each COUNT figure ("22 points",
// "2 goals"; an average such as "24.8 PPG" or "10 points per game" is not one) is given the player named before it in its clause and the window phrase of its clause ("this season",
// "tonight", ...). The player's FINAL game line and, where the box score carries it, the season value (NHL `YTDG`, year-to-date goals; the NBA box score carries none) come from the
// relay's own ESPN summary route. The class says what the figure equals. It is evidence, not a verdict: the file keeps every sentence so a reader can overrule any row.
//
// Rule 91: the coverage is printed in the result and in the record, and every figure the pairing could not place is counted by name, never dropped.
//
// Usage: node scripts/figure-window-census.mjs --self-test
//        node scripts/figure-window-census.mjs [--days=14] [--end=YYYY-MM-DD] [--out=outbox]   (reads the relay; writes outbox/figure-window-census-<UTC stamp>.json, never over an existing file)
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'
export const LEAGUE = { NBA: 'basketball/nba', NHL: 'hockey/nhl' }
/** unit word -> the box-score label(s) of that count, per sport; several labels are summed (NHL points = goals + assists) */
export const BOX = { NBA: { point: ['PTS'], rebound: ['REB'], assist: ['AST'] }, NHL: { goal: ['G'], assist: ['A'], point: ['G', 'A'] } }
/** unit word -> the box-score label that carries the SEASON value of the same count, where the box score has one (NHL year-to-date goals only) */
export const SEASON = { NHL: { goal: ['YTDG'] } }
export const BRIEF_TYPES = ['game_live', 'game_recap', 'pre_game']
export const CLASSES = ['GAME-LABELLED-SEASON', 'COULD-BE-EITHER', 'SEASON-OK', 'SEASON-DURING-THE-GAME', 'BOTH', 'EQUALS-GAME-LINE-NO-SEASON-VALUE', 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED', 'MATCHES-NEITHER', 'GAME-OK', 'GAME-OK-EARLIER', 'EXCEEDS-GAME-LINE', 'BELOW-FINAL-LINE', 'NO-WINDOW', 'NOT-IN-BOX-SCORE', 'AVERAGE', 'NO-PLAYER', 'AMBIGUOUS-PLAYER']

const deburr = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Sentences of a brief. The relay's own header line ("FIELD Game Brief", a scoreline banner) is just another sentence here; it carries no count figure. Pure. */
export const sentencesOf = text => String(text ?? '').split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean)

/** Clause boundaries inside a sentence: [start, end) pairs, split at , ; : and dashes. Pure. */
export const clausesOf = s => {
  const out = []; let start = 0
  for (const m of s.matchAll(/[,;:()\u2013\u2014]/g)) { out.push([start, m.index]); start = m.index + 1 }
  out.push([start, s.length]); return out
}

const WINDOWS = [
  ['THIS_SEASON', /\b(this season|on the year|this year)\b/gi],
  ['GAME', /\b(tonight|this game|today|in regulation|in the (?:first|second|third|fourth|final|opening) (?:quarter|period|frame|half))\b/gi],
]
/** Is this window phrase the end of a record ("24-7-4 record this season", "home mark this season")? Then it dates the record, not a figure beside it. Pure. */
export const attachedToRecord = (s, at) => /(\d+-\d+(?:-\d+)?\s+(?:home\s+|road\s+)?(?:record|mark)?\s*|\b(?:record|mark)\s*)$/i.test(s.slice(Math.max(0, at - 30), at))
/** Every window phrase of a sentence that dates a figure (not a record), with its place. Pure. */
export const windowsOf = s => WINDOWS.flatMap(([kind, re]) => [...s.matchAll(re)].map(m => ({ kind, at: m.index, end: m.index + m[0].length }))).filter(w => !attachedToRecord(s, w.at)).sort((a, b) => a.at - b.at)

/** Count figures ("22 points", "2 goals") with their unit and place; an average ("per game", "a game", PPG) is returned with `average: true`. Pure. */
export const figuresOf = s => [...s.matchAll(/(?<![\d.])(\d{1,3})\s+(points?|rebounds?|assists?|goals?)\b(\s+(?:per game|a game|a night|per night))?/gi)]
  .map(m => ({ value: Number(m[1]), unit: m[2].toLowerCase().replace(/s$/, ''), at: m.index, end: m.index + m[1].length + 1 + m[2].length, average: Boolean(m[3]) }))

/** The window that governs a figure, { kind, from }: in its own clause the nearest following phrase ('following'), else the nearest preceding ('preceding'); failing that a phrase that opens the sentence ('lead'). `{ kind: 'NONE' }` when there is none. Pure. */
export const windowFor = (s, fig) => {
  const [cs, ce] = clausesOf(s).find(([a, b]) => fig.at >= a && fig.at < b + 1) ?? [0, s.length]
  const here = windowsOf(s).filter(w => w.at >= cs && w.end <= ce)
  const after = here.find(w => w.at >= fig.end)
  if (after) return { kind: after.kind, from: 'following' }
  const before = [...here].reverse().find(w => w.end <= fig.at)
  if (before) return { kind: before.kind, from: 'preceding' }
  const lead = windowsOf(s).find(w => w.at < 12 && w.at < fig.at)
  return lead ? { kind: lead.kind, from: 'lead' } : { kind: 'NONE', from: null }
}

/** The player a figure belongs to: the latest player name before it in the sentence (a surname alone counts, an accent does not matter). `players`: [{ name, team, line }]. Pure. */
export const playerFor = (s, fig, players) => {
  const hay = deburr(s)
  const found = []
  for (const p of players) {
    const full = deburr(p.name), last = full.split(/\s+/).slice(-1)[0]
    for (const token of new Set([full, last])) {
      if (token.length < 3) continue
      for (const m of hay.matchAll(new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'))) if (m.index < fig.at) found.push({ p, at: m.index, len: token.length })
    }
  }
  if (found.length === 0) return null
  const latest = Math.max(...found.map(f => f.at))
  const names = [...new Set(found.filter(f => f.at === latest).map(f => f.p.name))]
  return names.length === 1 ? { player: found.find(f => f.at === latest).p } : { ambiguous: names }
}

/** What the figure equals. `game`/`season`: the player's final game value and season value for this count (undefined when the box score has none).
 *  A season total as of ANY moment of the game lies in [season - game, season + game] (whether the box score's season value counts tonight's goals is not stated), so a figure equal to the
 *  game line is called a game figure only when no such total equals it; when one could, it is COULD-BE-EITHER and nothing more is said. Pure. */
export const classify = ({ window, value, game, season, briefType }) => {
  if (window === 'NONE') return 'NO-WINDOW'
  if (game === undefined) return 'NOT-IN-BOX-SCORE'
  if (window === 'THIS_SEASON') {
    if (season !== undefined) {
      if (value === season && value === game) return 'BOTH'
      if (value === season) return 'SEASON-OK'
      const couldBeSeason = value >= season - game && value <= season + game
      if (value === game) return couldBeSeason ? 'COULD-BE-EITHER' : 'GAME-LABELLED-SEASON'
      return couldBeSeason ? 'SEASON-DURING-THE-GAME' : 'MATCHES-NEITHER'
    }
    return value === game ? 'EQUALS-GAME-LINE-NO-SEASON-VALUE' : 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED'
  }
  if (value === game) return 'GAME-OK'
  if (value > game) return 'EXCEEDS-GAME-LINE'
  return briefType === 'game_live' ? 'GAME-OK-EARLIER' : 'BELOW-FINAL-LINE'
}

/** The players of one ESPN summary, with the counts the census reads. NBA: PTS/REB/AST; NHL: G, A and YTDG. Pure. */
export const playersOf = (summary, sport) => {
  const out = []
  for (const t of summary?.boxscore?.players ?? []) for (const g of t.statistics ?? []) for (const a of g.athletes ?? []) {
    const line = {}; (g.labels ?? []).forEach((l, i) => { const n = Number(a.stats?.[i]); if (Number.isFinite(n) && a.stats?.[i] !== '') line[l] = n })
    if (a.athlete?.displayName) out.push({ name: a.athlete.displayName, team: t.team?.abbreviation ?? '', line, sport })
  }
  return out
}

/** Every figure of one brief, judged. Pure. */
export const rowsOf = ({ brief, game, players }) => {
  const rows = []
  for (const s of sentencesOf(brief.brief_text)) for (const fig of figuresOf(s)) {
    const base = { day: game.day, sport: game.sport, game: game.id, briefId: brief.id, briefType: brief.brief_type, unit: fig.unit, value: fig.value, sentence: s.slice(0, 260) }
    if (fig.average) { rows.push({ ...base, window: 'NONE', windowFrom: null, class: 'AVERAGE' }); continue }
    const { kind: window, from: windowFrom } = windowFor(s, fig)
    base.windowFrom = windowFrom
    const who = playerFor(s, fig, players)
    if (who === null) { rows.push({ ...base, window, class: 'NO-PLAYER' }); continue }
    if (who.ambiguous) { rows.push({ ...base, window, class: 'AMBIGUOUS-PLAYER', candidates: who.ambiguous }); continue }
    const total = labels => labels && labels.every(l => who.player.line[l] !== undefined) ? labels.reduce((n, l) => n + who.player.line[l], 0) : undefined
    const g = total(BOX[game.sport]?.[fig.unit]), se = total(SEASON[game.sport]?.[fig.unit])
    rows.push({ ...base, window, player: who.player.name, finalGame: g ?? null, season: se ?? null, class: classify({ window, value: fig.value, game: g, season: se, briefType: brief.brief_type }) })
  }
  return rows
}

/** Counts by class, overall and by brief type and sport, and the share of season-labelled figures that are game figures where the season value is known. Pure. */
export const tally = rows => {
  const by = (key, f = r => r[key]) => rows.reduce((a, r) => { const k = f(r); a[k] ??= {}; a[k][r.class] = (a[k][r.class] ?? 0) + 1; return a }, {})
  const all = rows.reduce((a, r) => (a[r.class] = (a[r.class] ?? 0) + 1, a), {})
  const withSeasonValue = ['GAME-LABELLED-SEASON', 'COULD-BE-EITHER', 'SEASON-OK', 'SEASON-DURING-THE-GAME', 'BOTH', 'MATCHES-NEITHER']
  const known = withSeasonValue.reduce((n, c) => n + (all[c] ?? 0), 0)
  const mis = rows.filter(r => r.class === 'GAME-LABELLED-SEASON')
  return { all, byType: by('briefType'), bySport: by('sport'), byWindowFromOfGameLabelledSeason: mis.reduce((a, r) => (a[r.windowFrom] = (a[r.windowFrom] ?? 0) + 1, a), {}), seasonLabelledWithKnownSeasonValue: known, ofThoseGameFigures: all['GAME-LABELLED-SEASON'] ?? 0 }
}

const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  // the four sentences of the 2026-12-18 hand measurement, against the final lines read from the relay's ESPN summaries
  const P = (name, team, line) => ({ name, team, line })
  const nba = [P('Deni Avdija', 'POR', { PTS: 22, REB: 10, AST: 7 }), P('Santi Aldama', 'DAL', { PTS: 23, REB: 9, AST: 5 }), P('Cooper Flagg', 'DAL', { PTS: 19, REB: 13, AST: 13 })]
  const nhl = [P('Mason McTavish', 'STL', { G: 2, YTDG: 12, A: 0 }), P('Leon Draisaitl', 'EDM', { G: 2, YTDG: 31, A: 2 })]
  const R = (text, game, players, type = 'game_live') => rowsOf({ brief: { id: 'b', brief_type: type, brief_text: text }, game: { day: 'd', sport: game, id: 'g' }, players }).map(r => [r.value, r.unit, r.window, r.player ?? null, r.class])
  eq('Avdija: 22 points and 10 rebounds "this season" equal his game line (NBA has no season value to separate them)', R("Deni Avdija's 22 points and 10 rebounds this season powered Portland's road win.", 'NBA', nba),
    [[22, 'point', 'THIS_SEASON', 'Deni Avdija', 'EQUALS-GAME-LINE-NO-SEASON-VALUE'], [10, 'rebound', 'THIS_SEASON', 'Deni Avdija', 'EQUALS-GAME-LINE-NO-SEASON-VALUE']])
  eq('McTavish: "2 goals this season" equals his game goals and differs from his year-to-date 12', R('Mason McTavish scored 2 goals this season to lead St. Louis.', 'NHL', nhl), [[2, 'goal', 'THIS_SEASON', 'Mason McTavish', 'GAME-LABELLED-SEASON']])
  eq('Draisaitl: "2 goals this season" equals his game goals and differs from his year-to-date 31', R('Leon Draisaitl scored 2 goals this season to lead Edmonton, which built a 3-0 lead through two periods against Dallas tonight.', 'NHL', nhl), [[2, 'goal', 'THIS_SEASON', 'Leon Draisaitl', 'GAME-LABELLED-SEASON']])
  eq('Aldama and Flagg in one sentence: each figure takes its own clause\'s player and window; a live brief\'s earlier line is not the final one', R('Santi Aldama leads the Mavericks with 21 points this season, while Cooper Flagg anchors their playmaking with 12 assists and 12 rebounds tonight.', 'NBA', nba),
    [[21, 'point', 'THIS_SEASON', 'Santi Aldama', 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED'], [12, 'assist', 'GAME', 'Cooper Flagg', 'GAME-OK-EARLIER'], [12, 'rebound', 'GAME', 'Cooper Flagg', 'GAME-OK-EARLIER']])
  eq('a season value that matches is SEASON-OK, not a mislabel', R('Mason McTavish has 12 goals this season.', 'NHL', nhl), [[12, 'goal', 'THIS_SEASON', 'Mason McTavish', 'SEASON-OK']])
  eq('a window that dates a RECORD is not the window of a figure beside it ("24-7-4 record this season" is not Larkin\'s)', [windowsOf("The Oilers' league-best 24-7-4 record this season cannot overcome Larkin's 1 goal."), windowsOf("Pittsburgh's home mark this season is poor."), windowsOf('Tampa Bay (18-11-4 this season, 10-5-2 at home) lost.')], [[], [], []])
  eq('"home" or "road" between the record and the window still dates the record', windowsOf('Pittsburgh is 7-8-1 home this season.'), [])
  eq('an accent in the sentence matches the same name with the accent in the box score', R('Jokić scored 30 points tonight.', 'NBA', [P('Nikola Jokić', 'DEN', { PTS: 30 })]).map(r => r[4]), ['GAME-OK'])
  eq('...so that figure has no window at all', R("The Oilers' league-best 24-7-4 record this season cannot overcome Larkin's 1 goal and 2 assists through 14:42 of the third period.", 'NHL', [P('Dylan Larkin', 'MTL', { G: 1, A: 2, YTDG: 6 })]).map(r => [r[2], r[4]]), [['NONE', 'NO-WINDOW'], ['NONE', 'NO-WINDOW']])
  eq('a window that follows a figure in its clause is "following"; one before it is "preceding"; one that opens the sentence is "lead"',
    [windowFor('Draisaitl scored 2 goals this season to lead.', figuresOf('Draisaitl scored 2 goals this season to lead.')[0]).from, windowFor('He led all scorers tonight with 40 points.', figuresOf('He led all scorers tonight with 40 points.')[0]).from, windowFor('Tonight, Booker scored 40 points; he is a star.', figuresOf('Tonight, Booker scored 40 points; he is a star.')[0]).from], ['following', 'preceding', 'lead'])
  eq('a game line the season total could not equal is GAME-LABELLED-SEASON (2 goals, 12 on the year: 12-2=10 > 2)', classify({ window: 'THIS_SEASON', value: 2, game: 2, season: 12, briefType: 'game_live' }), 'GAME-LABELLED-SEASON')
  eq('a game line a small season total COULD equal is COULD-BE-EITHER, not a mislabel (2 tonight, 3 on the year: it may have been 2)', classify({ window: 'THIS_SEASON', value: 2, game: 2, season: 3, briefType: 'game_live' }), 'COULD-BE-EITHER')
  eq('a figure one tick under the season value that fits "before the game" is SEASON-DURING-THE-GAME', classify({ window: 'THIS_SEASON', value: 10, game: 2, season: 12, briefType: 'game_live' }), 'SEASON-DURING-THE-GAME')
  eq('a season-labelled figure that is neither the game line nor any season total is MATCHES-NEITHER', classify({ window: 'THIS_SEASON', value: 7, game: 2, season: 12, briefType: 'game_live' }), 'MATCHES-NEITHER')
  eq('a season-labelled figure with no season value that is not the game line is NOT-THE-GAME-LINE-SEASON-UNVERIFIED', classify({ window: 'THIS_SEASON', value: 20, game: 1, season: undefined, briefType: 'game_recap' }), 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED')
  eq('a season total possible AFTER tonight\'s goals (box score season value excludes them) is SEASON-DURING-THE-GAME too', classify({ window: 'THIS_SEASON', value: 14, game: 2, season: 12, briefType: 'game_recap' }), 'SEASON-DURING-THE-GAME')
  eq('a figure just outside the possible season range on the low side is MATCHES-NEITHER', classify({ window: 'THIS_SEASON', value: 9, game: 2, season: 12, briefType: 'game_recap' }), 'MATCHES-NEITHER')
  eq('a figure just outside the possible season range on the high side is MATCHES-NEITHER', classify({ window: 'THIS_SEASON', value: 15, game: 2, season: 12, briefType: 'game_recap' }), 'MATCHES-NEITHER')
  eq('with a window before and a window after the figure in one clause, the one after governs ("Tonight Avdija scored 22 points this season")', (() => { const t = 'Tonight Avdija scored 22 points this season.'; return windowFor(t, figuresOf(t)[0]) })(), { kind: 'THIS_SEASON', from: 'following' })
  eq('a window in ANOTHER clause does not govern a figure (21 has none; 12 assists has "tonight")', R('Santi Aldama had 21 points, while Cooper Flagg had 12 assists tonight.', 'NBA', nba).map(r => [r[0], r[2]]), [[21, 'NONE'], [12, 'GAME']])
  eq('the player is the LATEST name before the figure, not the first ("Aldama ... Flagg ... 12 assists" is Flagg\'s)', R('Santi Aldama and Cooper Flagg combined for 12 assists tonight.', 'NBA', nba).map(r => r[3]), ['Cooper Flagg'])
  eq('NHL points need both goals and assists in the box score (goals alone is not a points total)', R('Brandon Montour had 4 points tonight.', 'NHL', [P('Brandon Montour', 'SEA', { G: 1 })]).map(r => r[4]), ['NOT-IN-BOX-SCORE'])
  eq('NHL points are goals plus assists', R('Brandon Montour had 4 points tonight.', 'NHL', [P('Brandon Montour', 'SEA', { G: 1, A: 3 })]).map(r => r[4]), ['GAME-OK'])
  eq('NHL points with no goals or assists in the box score are NOT-IN-BOX-SCORE, not zero', R('Brandon Montour had 4 points tonight.', 'NHL', [P('Brandon Montour', 'SEA', { PIM: 0 })]).map(r => r[4]), ['NOT-IN-BOX-SCORE'])
  eq('the same number as game and season value is BOTH', classify({ window: 'THIS_SEASON', value: 2, game: 2, season: 2, briefType: 'game_recap' }), 'BOTH')
  eq('an average is not a count figure and is never judged', R('Booker averages 10 points per game this season.', 'NBA', [P('Devin Booker', 'PHX', { PTS: 40 })]).map(r => r[4]), ['AVERAGE'])
  eq('a decimal is not read as a count ("24.8 points" is not "8 points")', figuresOf('He is at 24.8 points a night.'), [])
  eq('a figure with no window word is NO-WINDOW (the presence check\'s business, not this one)', R('Avdija had 22 points.', 'NBA', nba).map(r => r[4]), ['NO-WINDOW'])
  eq('a figure with no player named before it is NO-PLAYER, counted, not dropped', R('The Trail Blazers got 22 points this season.', 'NBA', nba).map(r => r[4]), ['NO-PLAYER'])
  eq('a count with no box-score label for this sport is NOT-IN-BOX-SCORE', classify({ window: 'GAME', value: 3, game: undefined, season: undefined, briefType: 'game_recap' }), 'NOT-IN-BOX-SCORE')
  eq('a "tonight" figure above the final line is EXCEEDS-GAME-LINE', classify({ window: 'GAME', value: 30, game: 22, briefType: 'game_recap' }), 'EXCEEDS-GAME-LINE')
  eq('a "tonight" figure below the final line in a recap is BELOW-FINAL-LINE, in a live brief GAME-OK-EARLIER', [classify({ window: 'GAME', value: 20, game: 22, briefType: 'game_recap' }), classify({ window: 'GAME', value: 20, game: 22, briefType: 'game_live' })], ['BELOW-FINAL-LINE', 'GAME-OK-EARLIER'])
  eq('a "tonight" figure equal to the final line is GAME-OK', classify({ window: 'GAME', value: 22, game: 22, briefType: 'game_recap' }), 'GAME-OK')
  eq('two players sharing a last name are AMBIGUOUS-PLAYER, not guessed', R('Williams scored 20 points tonight.', 'NBA', [P('Jalen Williams', 'OKC', { PTS: 20 }), P('Grant Williams', 'DAL', { PTS: 11 })]).map(r => r[4]), ['AMBIGUOUS-PLAYER'])
  eq('a name with a diacritic matches the text without one', R('Jokic scored 30 points tonight.', 'NBA', [P('Nikola Jokić', 'DEN', { PTS: 30 })]).map(r => r[4]), ['GAME-OK'])
  eq('a window that opens the sentence governs a figure in a later clause', R('Tonight, Booker scored 40 points; he is a star.', 'NBA', [P('Devin Booker', 'PHX', { PTS: 40 })]).map(r => [r[2], r[4]]), [['GAME', 'GAME-OK']])
  eq('the singular unit counts too ("1 goal")', R('Draisaitl had 1 goal tonight.', 'NHL', nhl).map(r => r[1]), ['goal'])
  // playersOf reads the shape the relay serves (checked against the NBA and NHL summaries of 2026-12-17)
  const sum = { boxscore: { players: [{ team: { abbreviation: 'EDM' }, statistics: [{ labels: ['G', 'YTDG', 'A'], athletes: [{ athlete: { displayName: 'Leon Draisaitl' }, stats: ['2', '31', '2'] }, { athlete: { displayName: 'DNP Guy' }, stats: ['--', '', '0'] }] }] }] } }
  eq('playersOf reads labels against stats and skips what is not a number', playersOf(sum, 'NHL'), [{ name: 'Leon Draisaitl', team: 'EDM', line: { G: 2, YTDG: 31, A: 2 }, sport: 'NHL' }, { name: 'DNP Guy', team: 'EDM', line: { A: 0 }, sport: 'NHL' }])
  const t6 = ['GAME-LABELLED-SEASON', 'COULD-BE-EITHER', 'SEASON-OK', 'SEASON-DURING-THE-GAME', 'BOTH', 'MATCHES-NEITHER'].map(c => ({ class: c, briefType: 'game_live', sport: 'NHL', windowFrom: 'following' }))
  const tl = tally([...t6, { class: 'GAME-OK', briefType: 'game_recap', sport: 'NBA', windowFrom: 'following' }, { class: 'EQUALS-GAME-LINE-NO-SEASON-VALUE', briefType: 'game_live', sport: 'NBA', windowFrom: 'following' }])
  eq('tally: the six classes that had a season value to compare are the denominator; only GAME-LABELLED-SEASON is the numerator', [tl.seasonLabelledWithKnownSeasonValue, tl.ofThoseGameFigures, tl.all['GAME-OK'], tl.byWindowFromOfGameLabelledSeason], [6, 1, 1, { following: 1 }])
  eq('tally counts by type and sport', [tl.byType.game_recap, tl.bySport.NBA], [{ 'GAME-OK': 1 }, { 'GAME-OK': 1, 'EQUALS-GAME-LINE-NO-SEASON-VALUE': 1 }])
  eq('CLASSES is exactly the set a row can take (written out here, so a class dropped from the list is seen)', [...CLASSES].sort(), ['AMBIGUOUS-PLAYER', 'AVERAGE', 'BELOW-FINAL-LINE', 'BOTH', 'COULD-BE-EITHER', 'EQUALS-GAME-LINE-NO-SEASON-VALUE', 'EXCEEDS-GAME-LINE', 'GAME-LABELLED-SEASON', 'GAME-OK', 'GAME-OK-EARLIER', 'MATCHES-NEITHER', 'NOT-IN-BOX-SCORE', 'NOT-THE-GAME-LINE-SEASON-UNVERIFIED', 'NO-PLAYER', 'NO-WINDOW', 'SEASON-DURING-THE-GAME', 'SEASON-OK'].sort())
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', classify({ window: 'THIS_SEASON', value: 2, game: 2, season: 12, briefType: 'game_live' }), 'SEASON-OK')
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('figure-window-census self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── the read (not run by --self-test) ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const getJson = async url => {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, body: r.ok ? await r.json().catch(() => null) : null } }
  catch (e) { return { status: 0, body: null, error: String(e).slice(0, 120) } }
}
const pool = async (items, n, f) => { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]) } })); return out }

const run = async args => {
  const arg = (k, d) => (args.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1]
  const et = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d)
  const end = arg('end', et(new Date(Date.now() - 86400000)))
  const n = Number(arg('days', 14))
  const days = Array.from({ length: n }, (_, i) => et(new Date(Date.parse(`${end}T12:00:00Z`) - i * 86400000)))
  const out = { generatedAt: new Date().toISOString(), relay: RELAY, days }
  const ctx = await pool(days, 3, async day => ({ day, ...(await getJson(`${RELAY}/context/date/${day}?include=cbb`)) }))
  out.contextStatus = Object.fromEntries(ctx.map(c => [c.day, c.status]))
  // candidates: a game brief of an NBA or NHL game that has at least one count figure
  const want = []
  let briefsSeen = 0, briefsOfType = 0, nonFinal = 0
  for (const c of ctx) {
    if (!c.body) continue
    const games = [...(c.body.games?.regular ?? []), ...(c.body.games?.postseason ?? [])]
    for (const b of c.body.briefs ?? []) {
      briefsSeen++
      if (!BRIEF_TYPES.includes(b.brief_type)) continue
      briefsOfType++
      const raw = String(b.game_id ?? ''), stripped = raw.replace(/^espn:/, '')
      const g = games.find(x => x.id === raw || (x.espn_event_id != null && String(x.espn_event_id) === stripped))
      if (!g || !LEAGUE[g.sport] || !g.espn_event_id) continue
      if (!sentencesOf(b.brief_text).some(s => figuresOf(s).some(f => !f.average))) continue
      if (!g.finalized_at) { nonFinal++; continue }
      want.push({ day: c.day, brief: b, game: { day: c.day, sport: g.sport, id: g.id, event: String(g.espn_event_id) } })
    }
  }
  const events = [...new Map(want.map(w => [`${w.game.sport}/${w.game.event}`, w.game])).values()]
  const boxes = new Map()
  await pool(events, 4, async g => { const r = await getJson(`${RELAY}/espn-summary/sports/${LEAGUE[g.sport]}/summary?event=${g.event}`); boxes.set(`${g.sport}/${g.event}`, r) })
  const failed = [...boxes].filter(([, r]) => r.status !== 200 || !r.body).map(([k, r]) => ({ game: k, status: r.status }))
  const rows = []
  for (const w of want) {
    const r = boxes.get(`${w.game.sport}/${w.game.event}`)
    if (!r?.body) continue
    rows.push(...rowsOf({ brief: w.brief, game: w.game, players: playersOf(r.body, w.game.sport) }))
  }
  out.coverage = `read ${days.length} day(s) ${days[days.length - 1]}..${days[0]} (ET): ${briefsSeen} briefs, ${briefsOfType} of type ${BRIEF_TYPES.join('/')}; ${want.length} of those are NBA or NHL game briefs of a FINAL game with at least one count figure (${nonFinal} more have a count figure and a game not yet final: skipped); ${events.length} box scores asked for, ${events.length - failed.length} read, ${failed.length} failed; ${rows.length} count figures judged. NOT read: any sport but NBA and NHL, narrative_context briefs, the brief a card shows (every stored brief of the types above counts), figures that are not a count (averages, percentages, records), games outside these days.`
  out.boxScoreFailures = failed
  out.tally = tally(rows)
  out.rows = rows
  const stamp = out.generatedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(0, 13) + 'Z'
  const dir = arg('out', 'outbox'); mkdirSync(dir, { recursive: true })
  const path = `${dir}/figure-window-census-${stamp}.json`
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ wrote: path, coverage: out.coverage, tally: out.tally.all, byType: out.tally.byType, bySport: out.tally.bySport, byWindowFromOfGameLabelledSeason: out.tally.byWindowFromOfGameLabelledSeason, seasonLabelledWithKnownSeasonValue: out.tally.seasonLabelledWithKnownSeasonValue, ofThoseGameFigures: out.tally.ofThoseGameFigures }, null, 1))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { if (process.argv.includes('--self-test')) selfTest(); else await run(process.argv.slice(2)) }
