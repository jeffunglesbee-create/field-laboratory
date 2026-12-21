#!/usr/bin/env node
// check-figure-window-drift.mjs: are the functions this repository ported from the relay's write-time figure-window record (field-relay-nba src/figure-window.js) still level with it?
// A3 of docs/CC-CMD-2026-08-23-finality-dimension.md, stage 2, the drift check. The census (scripts/figure-window-census.mjs) judges a stored brief against a box score; the relay judges the
// same text against the prompt's leaders line; both begin with the SAME reading of a sentence, and the two records are only comparable while that reading is the same. The seven functions are
// ported by copy, not shared: sentencesOf, clausesOf, attachedToRecord, windowsOf, figuresOf, windowFor, playerFor. (What each does with what it reads - `classify` here, `verdictOf` and
// `judgeBrief` there - differs on purpose and is NOT compared; the per-day tabulation joins the two on the figure, which is where those verdicts are put side by side.)
//
// It runs BOTH implementations on the SAME sentences and fails on any difference in what they return, naming the function and the sentence. The sentences are every sentence of every committed
// census file (outbox/figure-window-census-*.json: real stored briefs) plus a built-in set that reaches every branch the real ones may not (a record's window, a window that opens the sentence,
// two players with one surname, a newline, a dash, a decimal, an accent). Nothing is fetched: both are pure, so the answer is the same on a laptop, in a sandbox and on a runner.
// It also holds the copy of the relay's mislabel verdict list (scripts/figure-window-per-day.mjs) to the relay's `MISLABEL_VERDICTS`.
//
// WHAT IT PROVES, AND WHAT IT DOES NOT (Rule 91). It proves the two agree on the sentences it prints a count of. It does not prove they agree on a sentence it was not given, and a run that
// reached fewer cases than its floors FAILS rather than passes on less. Per-call comparison of the exported functions only: the `WINDOWS` table is private to each file and is compared through
// what `windowsOf` returns, not as text.
//
// Usage:  node scripts/check-figure-window-drift.mjs [--relay-src <dir>] [--lab <module>] [--per-day <module>]   (default relay: ../field-relay-nba, then .relay-src; file src/figure-window.js)
//         node scripts/check-figure-window-drift.mjs --mutate [--relay-src <dir>]    (each mutation of the lab's or the relay's copy must turn the check red, naming the function)
//         node scripts/check-figure-window-drift.mjs --self-test                      (the comparison engine, no relay needed)
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SHARED = ['sentencesOf', 'clausesOf', 'attachedToRecord', 'windowsOf', 'figuresOf', 'windowFor', 'playerFor']
/** What a run must have reached, or it fails (Rule 91: a pass on less than this proves less than it says). */
export const FLOORS = { sentences: 100, figures: 100, followingWindows: 20, precedingWindows: 1, leadWindows: 1, noWindows: 1, attachedToRecord: 1, playersNamed: 20, playersAmbiguous: 1, playersNone: 1 }

/** Sentences that reach branches the stored briefs may not. `players` is the pool given to playerFor for that sentence (the stored ones carry their own). */
export const BUILT_IN = [
  { s: "Deni Avdija's 22 points and 10 rebounds this season powered Portland's road win.", players: ['Deni Avdija'] },
  { s: 'Mason McTavish scored 2 goals this season to lead St. Louis.', players: ['Mason McTavish'] },
  { s: "The Oilers' league-best 24-7-4 record this season cannot overcome Larkin's 1 goal and 2 assists through 14:42 of the third period.", players: ['Dylan Larkin'] },
  { s: "Pittsburgh's home mark this season is 7-8-1, and Crosby had 2 assists tonight.", players: ['Sidney Crosby'] },
  { s: 'Pittsburgh is 7-8-1 home this season, and Malkin had 1 goal.', players: ['Evgeni Malkin'] },
  { s: 'Tonight, Booker scored 40 points; he is a star.', players: ['Devin Booker'] },
  { s: 'Tonight Avdija scored 22 points this season.', players: ['Deni Avdija'] },
  { s: 'He led all scorers tonight with 40 points.', players: ['Devin Booker'] },
  { s: 'Jokić scored 30 points tonight.', players: ['Nikola Jokić'] },
  { s: 'Jokic scored 30 points tonight.', players: ['Nikola Jokić'] },
  { s: 'Williams scored 20 points tonight.', players: ['Jalen Williams', 'Grant Williams'] },
  { s: 'The Trail Blazers got 22 points this season.', players: ['Deni Avdija'] },
  { s: 'Booker averages 10 points per game this season.', players: ['Devin Booker'] },
  { s: 'He is at 24.8 points a night.', players: ['Devin Booker'] },
  { s: 'Santi Aldama and Cooper Flagg combined for 12 assists tonight.', players: ['Santi Aldama', 'Cooper Flagg'] },
  { s: 'Santi Aldama leads the Mavericks with 21 points this season, while Cooper Flagg anchors their playmaking with 12 assists and 12 rebounds tonight.', players: ['Santi Aldama', 'Cooper Flagg'] },
  { s: 'Jokic had 30 points \u2013 a season high \u2014 tonight, and Murray had 25 points (his best this season).', players: ['Nikola Jokić', 'Jamal Murray'] },
  { s: 'Draisaitl had 1 goal today; Nugent-Hopkins had 3 points in regulation.', players: ['Leon Draisaitl', 'Ryan Nugent-Hopkins'] },
  { s: 'He scored 2 goals in the second period and 1 goal on the year.', players: ['Leon Draisaitl'] },
  { s: 'Leon Draisaitl.', players: [] },
]
/** Multi-sentence texts: sentencesOf's own input (a newline, a ? and a !, trailing space). */
export const BUILT_IN_TEXTS = ['FIELD Game Brief\nEDM 3, DAL 0! Draisaitl had 2 goals tonight. Was Hyman the second? Yes, 1 goal.', 'One. Two!  Three?\n\nFour.', '', '   ']

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const deburr = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** The corpus: every sentence of every census file in `outboxDir`, each with the player names the census paired with it, plus the built-ins. */
export const corpusFrom = outboxDir => {
  const bySentence = new Map(), texts = []
  let files = 0
  if (existsSync(outboxDir)) for (const f of readdirSync(outboxDir).filter(f => /^figure-window-census-.*\.json$/.test(f)).sort()) {
    files++
    const rows = JSON.parse(readFileSync(join(outboxDir, f), 'utf8')).rows ?? []
    const byBrief = new Map()
    for (const r of rows) {
      if (!bySentence.has(r.sentence)) bySentence.set(r.sentence, new Set())
      if (r.player) bySentence.get(r.sentence).add(r.player)
      if (!byBrief.has(r.briefId)) byBrief.set(r.briefId, [])
      byBrief.get(r.briefId).push(r.sentence)
    }
    for (const ss of byBrief.values()) texts.push([...new Set(ss)].join(' '), [...new Set(ss)].join('\n'))
  }
  const sentences = [...bySentence].map(([s, names]) => ({ s, players: [...names] }))
  const stored = sentences.length
  for (const b of BUILT_IN) if (!bySentence.has(b.s)) sentences.push(b)
  return { sentences, texts: [...texts, ...BUILT_IN_TEXTS], files, stored, builtIn: BUILT_IN.length }
}

/** A pool of players for playerFor: the real ones, then a decoy with each surname (so two names can match the same token), then none. */
const pools = names => {
  const real = names.map(name => ({ name, team: '', line: {} }))
  const decoy = [...real, ...names.map(n => ({ name: `Zed ${deburr(n).split(/\s+/).slice(-1)[0]}`, team: '', line: {} }))]
  return [real, decoy, []]
}

/**
 * Run both implementations over the corpus. Pure apart from calling the two modules.
 * @returns {{ failures: object[], coverage: object }}  failures name the function and the sentence; coverage is what was reached.
 */
export const compare = ({ lab, relay, perDay, relayVerdicts, corpus }) => {
  const failures = []
  const cov = { sentences: 0, texts: 0, figures: 0, followingWindows: 0, precedingWindows: 0, leadWindows: 0, noWindows: 0, attachedToRecord: 0, attachedChecked: 0, playersNamed: 0, playersAmbiguous: 0, playersNone: 0, poolsRun: 0 }
  const missing = []
  for (const n of SHARED) for (const [side, m] of [['lab', lab], ['relay', relay]]) if (typeof m?.[n] !== 'function') missing.push({ fn: n, missing: `${side} does not export a function ${n}` })
  if (missing.length) return { failures: missing, coverage: cov }
  const note = (fn, input, a, b) => failures.push({ fn, input: String(input).slice(0, 140), lab: JSON.stringify(a)?.slice(0, 160), relay: JSON.stringify(b)?.slice(0, 160) })
  const both = (fn, input, ...args) => { const a = lab[fn](...args), b = relay[fn](...args); if (!same(a, b)) note(fn, input, a, b); return b }
  for (const t of corpus.texts) { both('sentencesOf', t, t); cov.texts++ }
  for (const { s, players } of corpus.sentences) {
    cov.sentences++
    both('clausesOf', s, s)
    both('windowsOf', s, s)
    const figs = both('figuresOf', s, s)
    for (let i = 0; i <= s.length; i++) { const r = both('attachedToRecord', `${s} @${i}`, s, i); cov.attachedChecked++; if (r) cov.attachedToRecord++ }
    for (const fig of figs) {
      cov.figures++
      const w = both('windowFor', `${s} [${fig.value} ${fig.unit}]`, s, fig)
      if (w.kind === 'NONE') cov.noWindows++; else if (w.from === 'following') cov.followingWindows++; else if (w.from === 'preceding') cov.precedingWindows++; else if (w.from === 'lead') cov.leadWindows++
      for (const pool of pools(players)) {
        const r = both('playerFor', `${s} [${fig.value} ${fig.unit}] pool=${pool.map(p => p.name).join(',')}`, s, fig, pool)
        cov.poolsRun++
        if (r === null) cov.playersNone++; else if (r.ambiguous) cov.playersAmbiguous++; else cov.playersNamed++
      }
    }
  }
  // the copy of the relay's verdict list this repository holds
  const rv = [...(relayVerdicts ?? [])].sort(), pv = [...(perDay?.MISLABEL_VERDICTS ?? [])].sort()
  if (!same(rv, pv) || rv.length === 0) failures.push({ fn: 'MISLABEL_VERDICTS', input: 'the two verdicts that count as a mislabel', lab: JSON.stringify(pv), relay: JSON.stringify(rv) })
  for (const [k, floor] of Object.entries(FLOORS)) if ((cov[k] ?? 0) < floor) failures.push({ fn: 'coverage', input: `floor ${k}`, lab: `reached ${cov[k] ?? 0}`, relay: `needs ${floor}` })
  return { failures, coverage: cov }
}

const importCopy = async (file, tag) => import(`${pathToFileURL(file).href}?v=${tag}`)
const relayFile = dir => join(resolve(dir), 'src', 'figure-window.js')
export const defaultRelayDir = () => ['../field-relay-nba', '.relay-src'].map(d => resolve(HERE, '..', d)).find(d => existsSync(relayFile(d)))

const report = ({ failures, coverage }, header) => {
  console.log(header)
  console.log(`coverage: ${coverage.sentences} sentences (${coverage.texts} texts for sentencesOf), ${coverage.figures} figures; windowFor reached following ${coverage.followingWindows}, preceding ${coverage.precedingWindows}, lead ${coverage.leadWindows}, none ${coverage.noWindows}; attachedToRecord ${coverage.attachedChecked} positions of which ${coverage.attachedToRecord} true; playerFor ${coverage.poolsRun} calls: named ${coverage.playersNamed}, ambiguous ${coverage.playersAmbiguous}, none ${coverage.playersNone}`)
  if (failures.length === 0) { console.log(`ok: ${SHARED.length} functions return the same on every one of them, and the verdict list is the relay's`); return }
  const byFn = failures.reduce((a, f) => ((a[f.fn] ??= []).push(f), a), {})
  for (const [fn, fs] of Object.entries(byFn)) {
    console.log(`DRIFT in ${fn}: ${fs.length} difference(s); first ${Math.min(3, fs.length)}:`)
    for (const f of fs.slice(0, 3)) console.log(`  input: ${f.input ?? ''}\n    lab:   ${f.lab ?? f.missing ?? ''}\n    relay: ${f.relay ?? ''}`)
  }
}

// ── --self-test: the comparison engine, with two tiny fake modules ──────────────────────────────────────────────
const selfTest = () => {
  const bad = []
  let checks = 0
  const eq = (name, got, want) => { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  const fake = over => ({
    sentencesOf: t => String(t ?? '').split(/(?<=[.!?])\s+|\n+/).filter(Boolean),
    clausesOf: s => [[0, s.length]],
    attachedToRecord: () => false,
    windowsOf: s => [...s.matchAll(/tonight|this season/gi)].map(m => ({ kind: /season/i.test(m[0]) ? 'THIS_SEASON' : 'GAME', at: m.index, end: m.index + m[0].length })),
    figuresOf: s => [...s.matchAll(/(\d+) (points?)/g)].map(m => ({ value: Number(m[1]), unit: 'point', at: m.index, end: m.index + m[0].length, average: false })),
    windowFor: (s, fig) => (fig.at % 2 ? { kind: 'GAME', from: 'following' } : { kind: 'NONE', from: null }),
    playerFor: (s, fig, players) => (players.length === 0 ? null : players.length > 1 ? { ambiguous: players.map(p => p.name) } : { player: players[0] }),
    ...over,
  })
  const small = { texts: ['A one. B two!'], sentences: [{ s: 'Booker had 40 points tonight.', players: ['Devin Booker'] }, { s: 'He had 12 points this season.', players: ['A B'] }], files: 0, stored: 0, builtIn: 2 }
  const noFloors = r => r.failures.filter(f => f.fn !== 'coverage')
  const V = ['A-B', 'C-D']
  const run = (labOver, relayOver, over = {}) => compare({ lab: fake(labOver), relay: fake(relayOver), perDay: { MISLABEL_VERDICTS: V }, relayVerdicts: new Set(V), corpus: small, ...over })
  eq('two identical implementations differ nowhere (the floors are the only red on a tiny corpus)', [noFloors(run({}, {})).length, run({}, {}).failures.some(f => f.fn === 'coverage')], [0, true])
  const d1 = noFloors(run({}, { windowFor: () => ({ kind: 'NONE', from: null }) }))
  eq('one changed function is named, with its sentence', [d1.length > 0, [...new Set(d1.map(f => f.fn))]], [true, ['windowFor']])
  eq('the same change on the lab side is named the same', [...new Set(noFloors(run({ windowFor: () => ({ kind: 'NONE', from: null }) }, {})).map(f => f.fn))], ['windowFor'])
  eq('a changed clausesOf is named', [...new Set(noFloors(run({ clausesOf: s => [[0, 1], [1, s.length]] }, {})).map(f => f.fn))], ['clausesOf'])
  eq('a changed sentencesOf is named', [...new Set(noFloors(run({}, { sentencesOf: t => [String(t)] })).map(f => f.fn))], ['sentencesOf'])
  eq('a changed attachedToRecord is named', [...new Set(noFloors(run({ attachedToRecord: () => true }, {})).map(f => f.fn))], ['attachedToRecord'])
  eq('a changed playerFor is named', [...new Set(noFloors(run({}, { playerFor: () => null })).map(f => f.fn))], ['playerFor'])
  eq('a function the relay no longer exports is named, and nothing else is compared', run({}, { windowsOf: undefined }).failures.map(f => [f.fn, f.missing]), [['windowsOf', 'relay does not export a function windowsOf']])
  eq('a function the lab no longer exports is named', run({ figuresOf: 3 }, {}).failures.map(f => f.fn), ['figuresOf'])
  eq('a verdict list that differs from the relay\'s is named', noFloors(run({}, {}, { relayVerdicts: new Set(['A-B']) })).map(f => f.fn), ['MISLABEL_VERDICTS'])
  eq('an empty verdict list on both sides is not agreement', noFloors(run({}, {}, { perDay: { MISLABEL_VERDICTS: [] }, relayVerdicts: new Set() })).map(f => f.fn), ['MISLABEL_VERDICTS'])
  eq('a corpus below its floors fails by name, so an emptied corpus cannot pass', run({}, {}, { corpus: { texts: [], sentences: [], files: 0, stored: 0, builtIn: 0 } }).failures.filter(f => f.fn === 'coverage').map(f => f.input).slice(0, 2), ['floor sentences', 'floor figures'])
  eq('the coverage counts what was reached (2 sentences, 2 figures, 1 text)', (r => [r.sentences, r.figures, r.texts])(run({}, {}).coverage), [2, 2, 1])
  // the real corpus: a built-in sentence that reaches each rare branch of the REAL implementation must exist (so the floors can be met from the built-ins alone)
  const corpus = corpusFrom('/nonexistent-outbox-for-self-test')
  eq('the built-ins alone are a corpus (no census file needed to reach every rare branch)', [corpus.files, corpus.stored, corpus.sentences.length], [0, 0, BUILT_IN.length])
  eq('the built-ins include a text with a newline for sentencesOf', BUILT_IN_TEXTS.some(t => t.includes('\n')), true)
  eq('SHARED is the seven ported functions', SHARED, ['sentencesOf', 'clausesOf', 'attachedToRecord', 'windowsOf', 'figuresOf', 'windowFor', 'playerFor'])
  // Rule 90: a wrong expectation must be refused, or this self-test cannot fail.
  const n0 = bad.length; eq('MUST-FAIL', SHARED.length, 8)
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
  console.log('check-figure-window-drift self-test: ok (the deliberately wrong expectation was refused)')
  console.log(`${checks}/${checks} checks passed`)
}

// ── --mutate: break one function of either copy; the check must go red, naming it ───────────────────────────────
// side: 'lab' = scripts/figure-window-census.mjs, 'relay' = src/figure-window.js, 'perday' = scripts/figure-window-per-day.mjs. An anchor is the text of the SAME statement in the two ported files
// (the files differ only by a semicolon in one place), and must occur exactly once in the file it is applied to.
const MUTATIONS = [
  ['sentencesOf: a newline no longer ends a sentence', 'both', '.split(/(?<=[.!?])\\s+|\\n+/)', '.split(/(?<=[.!?])\\s+/)', 'sentencesOf'],
  ['clausesOf: a dash no longer ends a clause', 'both', '/[,;:()\\u2013\\u2014]/g', '/[,;:()]/g', 'clausesOf'],
  ['attachedToRecord: "home" or "road" between the record and its window is not allowed', 'both', '(?:home\\s+|road\\s+)?', '', 'attachedToRecord'],
  ['attachedToRecord: it looks 30 characters back, not 10', 'both', 'slice(Math.max(0, at - 30), at)', 'slice(Math.max(0, at - 8), at)', 'attachedToRecord'],
  ['windowsOf: a window that dates a record is still a window', 'both', '.filter(w => !attachedToRecord(s, w.at))', '', 'windowsOf'],
  ['figuresOf: a decimal is read as a count', 'both', '(?<![\\d.])', '', 'figuresOf'],
  ['figuresOf: goals are not read', 'both', 'assists?|goals?)', 'assists?)', 'figuresOf'],
  ['figuresOf: an average ("per game") is read as a count', 'both', '(\\s+(?:per game|a game|a night|per night))?', '()?', 'figuresOf'],
  ['windowFor: the window after a figure is called "preceding"', 'both', "if (after) return { kind: after.kind, from: 'following' }", "if (after) return { kind: after.kind, from: 'preceding' }", 'windowFor'],
  ['windowFor: a window in another clause governs a figure', 'both', 'const here = windowsOf(s).filter(w => w.at >= cs && w.end <= ce)', 'const here = windowsOf(s)', 'windowFor'],
  ['windowFor: a window that opens the sentence is never carried to a later clause', 'both', "return lead ? { kind: lead.kind, from: 'lead' } : { kind: 'NONE', from: null }", "return { kind: 'NONE', from: null }", 'windowFor'],
  ['windowFor: the window BEFORE a figure is not looked for', 'both', 'const before = [...here].reverse().find(w => w.end <= fig.at)', 'const before = undefined', 'windowFor'],
  ['playerFor: the FIRST name is the player, not the latest', 'both', 'const latest = Math.max(...found.map(f => f.at))', 'const latest = Math.min(...found.map(f => f.at))', 'playerFor'],
  ['playerFor: two players with one surname are guessed, not named', 'both', 'return names.length === 1 ? { player: found.find(f => f.at === latest).p } : { ambiguous: names }', 'return { player: found.find(f => f.at === latest).p }', 'playerFor'],
  ['playerFor: an accent in the box score must be in the sentence too', 'both', 'const hay = deburr(s)', 'const hay = s', 'playerFor'],
  ['playerFor: a name AFTER the figure can be its player', 'both', 'if (m.index < fig.at) found.push', 'found.push', 'playerFor'],
  ['an export is renamed (windowsOf)', 'both', 'export const windowsOf =', 'export const windowsOfRenamed =', 'windowsOf'],
  ['the relay\'s mislabel verdicts lose one', 'relay', "new Set(['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW'])", "new Set(['GAME-LEADER-WITH-SEASON-WINDOW'])", 'MISLABEL_VERDICTS'],
  ['the tabulation\'s copy of the verdicts loses one', 'perday', "export const MISLABEL_VERDICTS = ['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW']", "export const MISLABEL_VERDICTS = ['GAME-LEADER-WITH-SEASON-WINDOW']", 'MISLABEL_VERDICTS'],
]

const mutate = async relayDir => {
  const labSrc = readFileSync(join(HERE, 'figure-window-census.mjs'), 'utf8')
  const pdSrc = readFileSync(join(HERE, 'figure-window-per-day.mjs'), 'utf8')
  const relSrc = readFileSync(relayFile(relayDir), 'utf8')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'check-figure-window-drift-')))
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
  const corpus = corpusFrom(join(HERE, '..', 'outbox'))
  const files = { lab: join(dir, 'lab.mjs'), relay: join(dir, 'relay.mjs'), perday: join(dir, 'perday.mjs') }
  let tag = 0
  const go = async (labText, relText, pdText) => {
    writeFileSync(files.lab, labText); writeFileSync(files.relay, relText); writeFileSync(files.perday, pdText)
    const [lab, relay, perDay] = await Promise.all([importCopy(files.lab, ++tag), importCopy(files.relay, ++tag), importCopy(files.perday, ++tag)])
    return compare({ lab, relay, perDay, relayVerdicts: relay.MISLABEL_VERDICTS, corpus })
  }
  const control = await go(labSrc, relSrc, pdSrc)
  if (control.failures.length) { report(control, 'FAIL - the UNMUTATED copies already differ, so no verdict below would be about a mutation.'); process.exit(1) }
  console.log(`positive control: the unmutated copies agree (${control.coverage.sentences} sentences, ${control.coverage.figures} figures)\n`)
  let caught = 0, total = 0
  for (const [label, side, a, b, fn] of MUTATIONS) {
    for (const target of side === 'both' ? ['lab', 'relay'] : [side]) {
      total++
      const text = { lab: labSrc, relay: relSrc, perday: pdSrc }[target]
      const n = text.split(a).length - 1
      const name = `${label} [${target}]`
      if (n !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${n} times in ${target}, expected 1 - NOTHING MUTATED.`); continue }
      const mutated = text.replace(a, () => b)
      if (mutated === text) { console.log(`FAIL       ${name}\n            file unchanged - NOTHING MUTATED.`); continue }
      const r = await go(target === 'lab' ? mutated : labSrc, target === 'relay' ? mutated : relSrc, target === 'perday' ? mutated : pdSrc)
      const named = new Set(r.failures.filter(f => f.fn !== 'coverage').map(f => f.fn))
      if (named.has(fn)) { caught++; console.log(`CAUGHT     ${name}  (named ${[...named].join(', ')})`) }
      else console.log(`NOT CAUGHT ${name}  (expected ${fn}; named ${[...named].join(', ') || 'nothing'}${r.failures.some(f => f.fn === 'coverage') ? '; a floor failed' : ''})`)
    }
  }
  console.log(`\n${caught} of ${total} mutations caught (each must turn the check red AND name the function it broke).`)
  console.log(`COVERAGE: the seven ported functions and the verdict copy, on both the lab's copy and the relay's, over ${control.coverage.sentences} sentences. It does NOT prove agreement on a sentence outside the corpus.`)
  process.exit(caught === total ? 0 : 1)
}

const main = async args => {
  if (args.includes('--self-test')) return selfTest()
  const arg = k => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null }
  const relayDir = arg('relay-src') ? resolve(arg('relay-src')) : defaultRelayDir()
  if (!relayDir || !existsSync(relayFile(relayDir))) { console.error(`FAIL - the relay's src/figure-window.js was not found (looked in ${arg('relay-src') ?? '../field-relay-nba and .relay-src'}). Nothing is compared and nothing passes.`); process.exit(1) }
  if (args.includes('--mutate')) return mutate(relayDir)
  const labFile = arg('lab') ? resolve(arg('lab')) : join(HERE, 'figure-window-census.mjs')
  const pdFile = arg('per-day') ? resolve(arg('per-day')) : join(HERE, 'figure-window-per-day.mjs')
  const [lab, relay, perDay] = await Promise.all([importCopy(labFile, 'lab'), importCopy(relayFile(relayDir), 'relay'), importCopy(pdFile, 'pd')])
  const corpus = corpusFrom(join(HERE, '..', 'outbox'))
  const r = compare({ lab, relay, perDay, relayVerdicts: relay.MISLABEL_VERDICTS, corpus })
  report(r, `figure-window drift: lab ${labFile.replace(resolve(HERE, '..') + '/', '')} against relay ${relayFile(relayDir)} (${corpus.files} census file(s): ${corpus.stored} stored sentences, ${corpus.builtIn} built in)`)
  process.exit(r.failures.length === 0 ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
