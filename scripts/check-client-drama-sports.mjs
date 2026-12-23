#!/usr/bin/env node
// CLIENT-DRAMA-SPORTS-A: the sports the client's drama backfill asks the relay for are labels the relay writes, and every soccer label the relay writes is either asked for or left out by name.
//
// THE GAP. jubilant-bassoon's backfill (runDramaBackfillDiscovery in src/legacy/field.js) sends GET /archive/drama-missing?limit=20&sport=<DRAMA_BACKFILL_SPORTS>, and its
// _backfillOneDramaGame refuses a row whose sport is not on that list. The list is the client's own (field-relay-nba docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md,
// "The client owns its list": MLB and the 19 labels of the relay's SOCCER_LEAGUE_LABELS, a league entering after its events are shown readable on the default slug). Three things can
// go wrong with a list typed by hand, and nothing held the list to the relay's tables:
//   - a label that is not a label the relay writes (a typo, a renamed league) is a dead entry: the rows of the real league are never asked for, and nothing fails;
//   - a list the relay's route refuses (an empty label, a label with a space at either end or over 64 characters, more than 40 labels) makes every discovery request answer 400 and
//     the backfill do nothing; and a list it accepts but reads wrongly or wastefully (a label with a comma in it, which the route splits into two labels; the same label twice, which it
//     binds twice and counts twice toward the 40) asks for something other than what was typed;
//   - a soccer competition added to the relay's tables that the list leaves out is left out silently. Leaving it out is the client's right; leaving it out unseen is not.
// scripts/check-client-soccer-reader.mjs holds the client's guard to a list typed in its own fixtures, and the client's smoke assertion DRAMA-BACKFILL-006 holds the text to the 20
// labels typed in smoke.js. Neither reads the relay. This check does.
//
// WHAT IT ASSERTS, on the client's text (src/legacy/field.js) and the relay's (src/index.js and scripts/drama-backfill.mjs), each read from a checkout:
//   E2  the list is one the relay's route reads as typed. Refused with HTTP 400: E2b a label of 1 to 64 characters; E2c no space at either end; E2e 1 to 40 labels. Accepted and read
//       otherwise: E2d no comma (the route splits on it); E2a no label twice (the route accepts the repeat, binds it twice and counts it twice toward the 40: a slip in the list, not a
//       refusal). Verified 2026-12-18 by curl on the deployed relay (Deploy RELAY Worker run 50195268335): sport=MLB,MLB answered HTTP 200 {"ok":true,"games":[]} and
//       sport=MLB&sport=MLB answered HTTP 400.
//   E3  every label on the list is a soccer label the relay writes (a row of LEAGUES whose sport is soccer, or a value of SOCCER_LEAGUE_LABELS), or one of the non-soccer labels this
//       file names as the client's own (CLIENT_NON_SOCCER: MLB). A label of another sport, NBA for one, is not on the client's list because the client has no reconstructor for it.
//   E4  every soccer label the relay writes is on the list or is named in EXCLUDED with a reason. EXCLUDED is empty today: all 19 are listed.
//   E5  EXCLUDED is honest: each entry names a soccer label the relay writes, that is not on the list, with a reason.
//   E6  each label of CLIENT_NON_SOCCER is a label the relay writes (a row of LEAGUES carries it).
// Two lists that merely happen to be equal today are not the invariant: the client's own rule says a league enters after it is shown readable, so an omission can be right. E4 makes
// it a decision with a name and a reason in this file, in place of an absence nobody chose.
//
// HOW IT READS THE TEXTS. The client's list by scripts/client-drama-sports-lib.mjs (a strict plain-text reader: one single-quoted label per line, anything else is VOID with the line
// named; nothing is evaluated). The relay's two tables by the anchors and the evaluation of scripts/check-backfill-soccer-labels.mjs (imported: one definition of where the tables are),
// and that check is run on the same texts first: a relay text it cannot read twice (VOID) is VOID here, and the number of distinct soccer labels this file reads must equal the
// number that check reports (its denominator comes from a second, textual reading of each table).
//
// EXIT: 0 every assertion holds; 1 at least one does not (each is named); 2 VOID: a text could not be read, a piece could not be found once, the relay's tables could not be read
// twice, the two counts disagree, or a source could not be read (VOID prints no stack trace and names its reason); 3 usage.
//
// LAB-FIRST-A: built here, run in verify.yml's client-soccer-reader job on the client's and the relay's main, which that job checks out unpinned. A new soccer label in the relay's
// tables therefore turns this check red until the client's list or EXCLUDED names it, which is the point; the cost is that a relay commit can turn this repository's verify red.
// --self-test holds it (Rule 90): claims over fixtures, each outcome declared before the first run, and then each rule switched off in turn, which must flip the one fixture that
// only that rule catches from exit 1 to exit 0.
//
//   node scripts/check-client-drama-sports.mjs --client DIR --relay DIR   DIR holds src/legacy/field.js (client) / src/index.js and scripts/drama-backfill.mjs (relay)
//   node scripts/check-client-drama-sports.mjs --self-test
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PIECES, pieceOf, analyse as analyseLabels, INDEX, BACKFILL } from './check-backfill-soccer-labels.mjs'
import { clientSports, START as LIST_START } from './client-drama-sports-lib.mjs'

export const NAME = 'scripts/check-client-drama-sports.mjs'
export const CLIENT_FILE = 'src/legacy/field.js'

// What GET /archive/drama-missing accepts in `sport` (field-relay-nba CONTRACTS.md, "GET /archive/drama-missing: the sport filter"): 1 to 40 exact labels of 1 to 64 characters,
// no space at either end, separated by commas. The live route's answer to the client's own request is read by scripts/probe-drama-missing-sport-filter.mjs (its case A10).
export const LIMITS = { labels: 40, chars: 64 }

// The labels on the client's list that are not soccer. The relay must write each one (E6). Their reason is the client's: _backfillOneDramaGame has a baseball branch.
export const CLIENT_NON_SOCCER = { MLB: 'the client rebuilds MLB finals from the MLB feed in _backfillOneDramaGame, and the relay writes the label (LEAGUES, sport baseball)' }

// Soccer labels the relay writes that the client's list leaves out on purpose: { label: reason }. A label enters the client's list after its events are shown readable on the default
// slug (the client's own rule); one that is not yet shown readable is named here with that reason and the date it was read. The client's 20 labels are MLB and 19 soccer labels.
export const EXCLUDED = {
  'Scottish Championship': 'the relay serves it on demand only (/v2/games?sport=scochamp) and its cron LEAGUES table does not walk it, so no archive row carries the label: ARCHIVE_DB read 2026-12-23, 0 rows in both game tables. Add it to the client list when a path starts writing those rows',
}

const evalDecl = (code, name) => new Function(`${code}\nreturn ${name};`)()
const HEAD = "CLIENT-DRAMA-SPORTS-A: the sports the client's drama backfill asks the relay for are labels the relay writes, and every soccer label the relay writes is asked for or left out by name"
const voided = (why) => ({ code: 2, labels: [], soccer: [], violations: [], ran: {}, lines: [HEAD, ...why.map((w) => `VOID  ${w}`), 'verdict: VOID: no verdict was reached, and a check that read nothing does not pass'] })

const repeated = (labels) => [...new Set(labels.filter((l, i) => labels.indexOf(l) !== i))]

// The rules, as data, so the self-test can switch each off. A rule gets { labels, soccer, written, excluded, nonSoccer } and returns violations { label, why }.
export const RULES = [
  { id: 'E2a', run: ({ labels }) => repeated(labels).map((label) => ({ label, why: 'is on the list more than once; the relay accepts the repeat (it binds the label twice and counts it twice toward the 40 labels), so it is a slip in the list and not a refusal' })) },
  { id: 'E2b', run: ({ labels }) => labels.filter((l) => l.length < 1 || l.length > LIMITS.chars).map((label) => ({ label, why: `is ${label.length} characters, and the relay accepts 1 to ${LIMITS.chars}` })) },
  { id: 'E2c', run: ({ labels }) => labels.filter((l) => l !== l.trim()).map((label) => ({ label, why: 'has a space at one end, and the relay answers 400 to a label that is not exact' })) },
  { id: 'E2d', run: ({ labels }) => labels.filter((l) => l.includes(',')).map((label) => ({ label, why: 'has a comma in it, which the request would read as two labels' })) },
  { id: 'E2e', run: ({ labels }) => (labels.length < 1 || labels.length > LIMITS.labels ? [{ label: null, why: `the list holds ${labels.length} labels, and the relay accepts 1 to ${LIMITS.labels}` }] : []) },
  { id: 'E3', run: ({ labels, soccer, nonSoccer }) => labels.filter((l) => !soccer.includes(l) && !Object.hasOwn(nonSoccer, l)).map((label) => ({ label, why: `is not a soccer label the relay writes (LEAGUES, SOCCER_LEAGUE_LABELS) and not one of the non-soccer labels named here (${Object.keys(nonSoccer).join(', ') || 'none'}), so no row is ever asked for under it` })) },
  { id: 'E4', run: ({ labels, soccer, excluded }) => soccer.filter((l) => !labels.includes(l) && !Object.hasOwn(excluded, l)).map((label) => ({ label, why: 'is a soccer label the relay writes that is neither on the list nor named in EXCLUDED, so the client never asks for its rows and nobody decided that' })) },
  { id: 'E5', run: ({ labels, soccer, excluded }) => Object.entries(excluded).flatMap(([label, reason]) => [
    ...(soccer.includes(label) ? [] : [{ label, why: 'is named in EXCLUDED but is not a soccer label the relay writes, so the entry is stale' }]),
    ...(labels.includes(label) ? [{ label, why: 'is named in EXCLUDED and is on the list, so the two contradict' }] : []),
    ...(typeof reason === 'string' && reason.trim().length >= 8 ? [] : [{ label, why: 'is named in EXCLUDED with no reason (a string of at least 8 characters is required)' }]),
  ]) },
  { id: 'E6', run: ({ written, nonSoccer }) => Object.keys(nonSoccer).filter((l) => !written.includes(l)).map((label) => ({ label, why: 'is named here as a non-soccer label of the client, and no row of the relay\'s LEAGUES carries it' })) },
]

/**
 * The relay's soccer labels and every label LEAGUES carries, from the two texts, or why they cannot be read.
 * The label-coverage check runs first and is the only reader that decides whether the tables CAN be read: it VOIDs unless each piece occurs once, evaluates, holds rows that are objects
 * with a sport, holds a soccer label as a non-empty string in each table, and reads each table the same way twice (a text scan and the evaluation). A text it passes is read here
 * with no guard of its own, because every one would be unreachable behind it; what is added is the tie below, which fails when the two checks stop counting the same labels.
 */
function relayLabels(indexSrc, backfillSrc, labelsCheck) {
  const lab = labelsCheck(indexSrc, backfillSrc)
  if (lab.code === 2) return { void: lab.lines.filter((l) => l.startsWith('VOID')).map((l) => `the label-coverage check cannot read the relay's tables twice: ${l.replace(/^VOID\s+/, '')}`) }
  const lp = pieceOf(indexSrc, PIECES.leagues)
  const tp = pieceOf(indexSrc, PIECES.labels)
  const rows = evalDecl(lp.code, PIECES.leagues.decl)
  const table = evalDecl(tp.code, PIECES.labels.decl)
  const soccer = [...new Set([...rows.filter((r) => r.sport === 'soccer').map((r) => r.label), ...Object.values(table)])].sort()
  if (soccer.length !== lab.checked) return { void: [`this check reads ${soccer.length} distinct soccer labels in the relay's tables and the label-coverage check reports ${lab.checked}: one reading is blind to a label`] }
  return { soccer, written: [...new Set(rows.map((r) => r.label))], nSoccerRows: rows.filter((r) => r.sport === 'soccer').length, nRows: rows.length, nTable: Object.keys(table).length, of: lab.of, linesL: lp.line, linesT: tp.line }
}

/**
 * The verdict on three texts: { code, labels, soccer, violations: [{ rule, label, why }], ran, lines }.
 * opts: excluded and nonSoccer (the two declared tables), disable (rule ids, for the self-test), labelsCheck (the label-coverage check, injected for the self-test).
 */
export function analyse(clientSrc, indexSrc, backfillSrc, opts = {}) {
  const { excluded = EXCLUDED, nonSoccer = CLIENT_NON_SOCCER, disable = [], labelsCheck = analyseLabels } = opts
  const c = clientSports(clientSrc)
  if (c.void) return voided([c.void])
  const r = relayLabels(indexSrc, backfillSrc, labelsCheck)
  if (r.void) return voided(r.void)

  const ctx = { labels: c.labels, soccer: r.soccer, written: r.written, excluded, nonSoccer }
  const violations = []
  const ran = {}
  for (const rule of RULES) {
    if (disable.includes(rule.id)) continue
    ran[rule.id] = (ran[rule.id] || 0) + 1
    for (const v of rule.run(ctx)) violations.push({ rule: rule.id, ...v })
  }
  const listed = r.soccer.filter((l) => c.labels.includes(l)).length
  const left = r.soccer.filter((l) => !c.labels.includes(l) && Object.hasOwn(excluded, l)).length
  const lines = [
    HEAD,
    `client list: DRAMA_BACKFILL_SPORTS (${CLIENT_FILE} line ${c.line}): ${c.labels.length} labels over ${c.lines} lines, read by the strict reader, which refuses any line that is not one label`,
    `relay tables: LEAGUES (${INDEX} line ${r.linesL}, the cron table) ${r.nSoccerRows} soccer rows of ${r.nRows}; SOCCER_LEAGUE_LABELS (line ${r.linesT}) ${r.nTable} labels; ${r.soccer.length} distinct soccer labels, and the label-coverage check's text scans of the same tables count ${r.of}`,
  ]
  for (const v of violations) lines.push(`FAIL  ${v.rule}  ${v.label === null ? '(the list)' : JSON.stringify(v.label)}  ${v.why}`)
  if (violations.some((v) => v.rule === 'E4')) lines.push(`repair: add the label to DRAMA_BACKFILL_SPORTS in jubilant-bassoon ${CLIENT_FILE} once its events are shown readable on the default slug, or name it in EXCLUDED in ${NAME} with the reason`)
  lines.push(
    `checked ${c.labels.length} client labels (every line of the declaration was read, or the run is VOID) against ${r.soccer.length} of ${r.of} relay soccer labels (the second number is the label-coverage check's text scan): ${listed} are on the list, ${left} left out by name, ${r.soccer.length - listed - left} neither; ${Object.keys(nonSoccer).length} non-soccer label${Object.keys(nonSoccer).length === 1 ? '' : 's'} of the client held to the relay's rows`,
    `rules run: ${RULES.map((x) => x.id).filter((id) => !disable.includes(id)).join(' ')}`,
    'not covered: whether the client can read each listed league\'s events on the default slug (a fact of the client\'s runtime, and the condition of entry the client states); a label D1 holds that neither table lists; whether the list holds MLB or any one label (only the soccer side is required complete); the client\'s reconstructor for a label (scripts/check-client-soccer-reader.mjs holds the guard); the live route\'s answer to the list (scripts/probe-drama-missing-sport-filter.mjs sends it)',
    violations.length === 0 ? `verdict: PASS: the ${c.labels.length} labels of the client's list are held to the relay's tables and the ${r.soccer.length} soccer labels of the relay are each on it or left out by name` : `verdict: FAIL: ${violations.length} violation${violations.length === 1 ? '' : 's'} (${[...new Set(violations.map((v) => v.rule))].join(', ')})`,
  )
  return { code: violations.length === 0 ? 0 : 1, labels: c.labels, soccer: r.soccer, violations, ran, lines }
}

/** The verdict on a client checkout and a relay checkout. */
export function runDirs(clientDir, relayDir, opts) {
  const read = (d, f) => { try { return fs.readFileSync(path.join(d, f), 'utf8') } catch (e) { return { err: `${path.join(d, f)} cannot be read (${(e && e.code) || (e && e.message)})` } } }
  const cl = read(clientDir, CLIENT_FILE)
  const idx = read(relayDir, INDEX)
  const bf = read(relayDir, BACKFILL)
  const why = [cl, idx, bf].filter((x) => typeof x !== 'string').map((x) => x.err)
  return why.length ? voided(why) : analyse(cl, idx, bf, opts)
}

const IS_MAIN = (() => {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) } catch { return false }
})()

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// --self-test. Each claim is named and its outcome was written from the rules above before the first run. The fixtures are made here from the anchors of
// scripts/check-backfill-soccer-labels.mjs, so they cannot drift from the shape the check reads; they are not copies of the relay's or the client's text.
const rowOf = (sport, league, label) => `    {sport:'${sport}', league:'${league}', label:'${label}'},`
const entryOf = (key, label) => `    ${key}: '${label}',`
const nolead = (s) => s.replace(/^\n/, '')
const mkIndex = ({ rows, entries, decoy = true }) => [
  '// head of a Worker', 'const SOMETHING = 1', '// SOCCER_LEAGUE_LABELS is described here',
  PIECES.labels.from, ...entries, nolead(PIECES.labels.to),
  'async function handleJournalismCycle(env) {', nolead(PIECES.leagues.from), ...rows, nolead(PIECES.leagues.to), '}',
  ...(decoy ? ['function probe() {', '          const LEAGUES = [', rowOf('soccer', 'x', 'Copa del Rey'), '          ];', '}'] : []),
].join('\n')
const mkBackfill = ({ names, empty = 'other' }) => [
  '// === Sport classification ===', 'function classifySport(sport) {', `  if (!sport) return '${empty}';`, '  const s = sport.toLowerCase();', "  if (s === 'mlb') return 'mlb';",
  `  if (${names.map((n) => `s === ${JSON.stringify(n.toLowerCase())}`).join(' || ') || 'false'}) return 'soccer';`, "  return 'other';", '}', '', PIECES.classifier.to, 'const rankCache = new Map();',
].join('\n')
/** A relay pair of texts whose soccer labels are `soccer`; `mlb` false leaves the MLB row out; `extraRows` are non-soccer rows. */
const mkRelay = (soccer, { mlb = true, entries = soccer, rows = [], backfillNames = soccer, empty } = {}) => ({
  idx: mkIndex({
    rows: [rowOf('basketball', 'nba', 'NBA'), ...(mlb ? [rowOf('baseball', 'mlb', 'MLB')] : []), ...soccer.map((l, i) => rowOf('soccer', `x.${i}`, l)), rowOf('golf', 'pga', 'PGA Tour'), ...rows],
    entries: entries.map((l, i) => entryOf(`k${i}`, l)),
  }),
  bf: mkBackfill({ names: backfillNames, empty }),
})
/** A client text whose list is `labels`; `body` replaces the list lines whole. */
const mkClient = (labels, { body, closer = '];', pre = [] } = {}) => [
  '// head of the client', 'const SOMETHING = 1', '// DRAMA_BACKFILL_SPORTS is described here and declared below', ...pre,
  `${LIST_START}`, ...(body || labels.map((l) => `  '${l}',`)), closer, 'function after() {}',
].join('\n')

const tmpRoots = []
process.on('exit', () => { for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true }) })

const SOCCER = ['EPL', 'La Liga', 'Serie A', 'EFL Cup', 'UEFA Champions League']
const BASE_LIST = ['MLB', ...SOCCER]
// The fixtures hold the two declared tables themselves (FX_NON here, no EXCLUDED), so that the edit this check's own repair line asks for, a name added to EXCLUDED or a label to
// CLIENT_NON_SOCCER in this file, cannot turn the self-test red. S26 and S28 run the real command and build their checkouts from the real tables instead.
const FX_NON = { MLB: 'fixture: the client rebuilds MLB finals' }
const gen = (n) => Array.from({ length: n }, (_, i) => `T${String(i + 1).padStart(2, '0')}`)
const an = (client, relay, opts) => analyse(client, relay.idx, relay.bf, { excluded: {}, nonSoccer: FX_NON, ...opts })
const run = (list = BASE_LIST, relay = mkRelay(SOCCER), opts) => an(mkClient(list), relay, opts)
const text = (r) => r.lines.join('\n')
const ruleSet = (r) => [...new Set(r.violations.map((v) => v.rule))].sort().join(',')
const named = (r) => r.violations.map((v) => `${v.rule}:${v.label}`).sort().join(' ')
const J = JSON.stringify

const mkRoot = () => { const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cdsc-'))); tmpRoots.push(root); return root }
const put = (root, d, f, body) => { fs.mkdirSync(path.dirname(path.join(root, d, f)), { recursive: true }); fs.writeFileSync(path.join(root, d, f), body) }
const cmd = (...a) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...a], { encoding: 'utf8' })
/** A root holding c1 (a client checkout), r1 (a relay the real command passes on) and r2 (one it fails on): built from the real declared tables, so adding to either cannot turn a claim red. */
const mkPair = () => {
  const root = mkRoot()
  const non = Object.keys(CLIENT_NON_SOCCER); const exc = Object.keys(EXCLUDED)
  const rows = non.map((l, i) => rowOf('baseball', `n.${i}`, l))
  const written = [...new Set([...SOCCER, ...exc])]
  const good = mkRelay(written, { mlb: false, rows }); const bad = mkRelay([...written, 'Zz Test League'], { mlb: false, rows })
  put(root, 'c1', CLIENT_FILE, mkClient([...non, ...SOCCER.filter((l) => !exc.includes(l))]))
  put(root, 'r1', INDEX, good.idx); put(root, 'r1', BACKFILL, good.bf); put(root, 'r2', INDEX, bad.idx); put(root, 'r2', BACKFILL, bad.bf)
  return root
}

// Claims about the check. Each was declared before the first run.
const CLAIMS = [
  ['S01', 'a list that is MLB and every soccer label the relay writes passes: exit 0, every printed line as declared (6 client labels over 8 lines, 5 of 5 relay soccer labels by the label-coverage check\'s text scan, all 5 on the list, all nine rules run, no FAIL line and no repair line)', () => {
    const r = run(); const t = text(r)
    return r.code === 0 && r.lines[0] === HEAD
      && r.lines[1] === 'client list: DRAMA_BACKFILL_SPORTS (src/legacy/field.js line 4): 6 labels over 8 lines, read by the strict reader, which refuses any line that is not one label'
      && r.lines[2] === "relay tables: LEAGUES (src/index.js line 12, the cron table) 5 soccer rows of 8; SOCCER_LEAGUE_LABELS (line 4) 5 labels; 5 distinct soccer labels, and the label-coverage check's text scans of the same tables count 5"
      && /^checked 6 client labels \(every line of the declaration was read, or the run is VOID\) against 5 of 5 relay soccer labels \(the second number is the label-coverage check's text scan\): 5 are on the list, 0 left out by name, 0 neither; 1 non-soccer label of the client held to the relay's rows$/m.test(t)
      && /^rules run: E2a E2b E2c E2d E2e E3 E4 E5 E6$/m.test(t) && /^not covered: whether the client can read each listed league's events on the default slug/m.test(t)
      && !/^FAIL/m.test(t) && !/^repair:/m.test(t) && /^verdict: PASS: the 6 labels of the client's list are held to the relay's tables and the 5 soccer labels of the relay are each on it or left out by name$/m.test(t)
  }],
  ['S02', 'a client label the relay does not write (a typo) is E3 and names it, in a FAIL line and a verdict line that count one violation', () => {
    const r = run([...BASE_LIST, 'Premier Leauge']); const t = text(r)
    return r.code === 1 && named(r) === 'E3:Premier Leauge' && /^FAIL  E3  "Premier Leauge"  is not a soccer label the relay writes/m.test(t) && /^verdict: FAIL: 1 violation \(E3\)$/m.test(t) && !/^repair:/m.test(t)
  }],
  ['S03', 'a soccer label the relay writes that the list leaves out is E4, names it, counts it as neither listed nor left out by name, and prints the repair', () => {
    const r = run(BASE_LIST, mkRelay([...SOCCER, 'Ligue 1'])); const t = text(r)
    return r.code === 1 && named(r) === 'E4:Ligue 1' && /^FAIL  E4  "Ligue 1"  is a soccer label the relay writes that is neither on the list nor named in EXCLUDED/m.test(t)
      && /: 5 are on the list, 0 left out by name, 1 neither;/.test(t) && /^repair: add the label to DRAMA_BACKFILL_SPORTS in jubilant-bassoon src\/legacy\/field\.js/m.test(t)
  }],
  ['S04', 'the same label named in EXCLUDED with a reason passes, and the count says one was left out by name', () => {
    const r = run(BASE_LIST, mkRelay([...SOCCER, 'Ligue 1']), { excluded: { 'Ligue 1': 'not yet shown readable on the default slug (read 2026-12-18)' } })
    return r.code === 0 && /5 are on the list, 1 left out by name, 0 neither/.test(text(r))
  }],
  ['S05', 'an EXCLUDED entry with an empty reason, or with no string at all (undefined, a number), is E5 and nothing else', () => {
    const relay = mkRelay([...SOCCER, 'Ligue 1'])
    const forms = ['', undefined, 12345678].map((reason) => run(BASE_LIST, relay, { excluded: { 'Ligue 1': reason } }))
    return forms.every((r) => r.code === 1 && named(r) === 'E5:Ligue 1') && /^FAIL  E5  "Ligue 1"  is named in EXCLUDED with no reason/m.test(text(forms[0]))
  }],
  ['S06', 'an EXCLUDED entry with a reason of 7 characters, or of 7 characters and a space, or of 8 spaces, is E5, and one of 8 characters passes (the floor counts characters that are not space at either end)', () => {
    const relay = mkRelay([...SOCCER, 'Ligue 1'])
    const go = (reason) => run(BASE_LIST, relay, { excluded: { 'Ligue 1': reason } })
    const short = ['1234567', '1234567 ', ' 1234567', '        '].map(go)
    return short.every((r) => r.code === 1 && named(r) === 'E5:Ligue 1') && go('12345678').code === 0
  }],
  ['S07', 'an EXCLUDED entry for a label the relay does not write is stale: E5, and the line says so', () => {
    const r = run(BASE_LIST, mkRelay(SOCCER), { excluded: { Bundesliga: 'not yet shown readable on the default slug' } })
    return r.code === 1 && named(r) === 'E5:Bundesliga' && /^FAIL  E5  "Bundesliga"  is named in EXCLUDED but is not a soccer label the relay writes, so the entry is stale/m.test(text(r))
  }],
  ['S08', 'an EXCLUDED entry for a label that is also on the list is a contradiction: E5, and the label is counted as on the list and not as left out', () => {
    const r = run(BASE_LIST, mkRelay(SOCCER), { excluded: { EPL: 'not yet shown readable on the default slug' } }); const t = text(r)
    return r.code === 1 && named(r) === 'E5:EPL' && /^FAIL  E5  "EPL"  is named in EXCLUDED and is on the list, so the two contradict/m.test(t) && /: 5 are on the list, 0 left out by name, 0 neither;/.test(t)
  }],
  ['S09', 'a label on the list twice is E2a and nothing else (the relay writes it once)', () => { const r = run([...BASE_LIST, 'EPL']); return r.code === 1 && named(r) === 'E2a:EPL' }],
  ['S10', 'a label with a leading space and one with a trailing space (both written by the relay) are E2c, each named', () => {
    const lead = run(['MLB', ' EPL2'], mkRelay([' EPL2'])); const trail = run(['MLB', 'EPL2 '], mkRelay(['EPL2 ']))
    return lead.code === 1 && named(lead) === 'E2c: EPL2' && trail.code === 1 && named(trail) === 'E2c:EPL2 '
  }],
  ['S11', 'a label with a comma (written by the relay) is E2d', () => { const r = run(['MLB', 'A,B'], mkRelay(['A,B'])); return r.code === 1 && named(r) === 'E2d:A,B' }],
  ['S12', 'a label of 64 characters passes and one of 65 is E2b (the relay writes both)', () => {
    const l64 = 'x'.repeat(64); const l65 = 'y'.repeat(65)
    const ok = run(['MLB', l64], mkRelay([l64])); const bad = run(['MLB', l65], mkRelay([l65]))
    return ok.code === 0 && bad.code === 1 && named(bad) === `E2b:${l65}`
  }],
  ['S13', '40 labels pass and 41 are E2e, with the relay writing every one; with no non-soccer label declared the coverage line says "0 non-soccer labels"', () => {
    const ok = run(gen(40), mkRelay(gen(40)), { nonSoccer: {} }); const bad = run(gen(41), mkRelay(gen(41)), { nonSoccer: {} })
    return ok.code === 0 && /; 0 non-soccer labels of the client held to the relay's rows$/m.test(text(ok)) && bad.code === 1 && named(bad) === 'E2e:null'
  }],
  ['S14', 'an empty list is E2e (the relay answers 400 to sport=) and, with every soccer label named in EXCLUDED, nothing else', () => {
    const ex = Object.fromEntries(SOCCER.map((l) => [l, 'not yet shown readable on the default slug']))
    const r = an(mkClient([]), mkRelay(SOCCER), { excluded: ex })
    return r.code === 1 && named(r) === 'E2e:null'
  }],
  ['S15', 'a non-soccer label that is not the client\'s own (NBA, which the relay writes) is E3: the list is not a list of everything the relay writes', () => { const r = run([...BASE_LIST, 'NBA']); return r.code === 1 && named(r) === 'E3:NBA' }],
  ['S16', 'MLB on the list while the relay\'s LEAGUES has no MLB row is E6 and nothing else', () => { const r = run(BASE_LIST, mkRelay(SOCCER, { mlb: false })); return r.code === 1 && named(r) === 'E6:MLB' }],
  ['S17', 'a list without MLB passes (only the soccer side is required complete) and says so under not covered', () => { const r = run(SOCCER); return r.code === 0 && /whether the list holds MLB or any one label/.test(text(r)) }],
  ['S18', 'the order of the list is not part of the verdict', () => run([...BASE_LIST].reverse()).code === 0],
  ['S19', 'a list with a trailing comment, a blank line, no trailing comma and an indented closer is read; a commented-out label and a decoy mention of the name in a comment are not read', () => {
    const body = ["  'MLB', // the client's baseball path", '', ...SOCCER.slice(0, -1).map((l) => `  '${l}',`), `  '${SOCCER[SOCCER.length - 1]}'`, '  // a commented-out league: \'Ligue 1\',']
    const r = an(mkClient([], { body, closer: '  ];' }), mkRelay(SOCCER))
    return r.code === 0 && r.labels.length === 6
  }],
  ['S20', 'the declaration absent is VOID (exit 2) and names it; present twice is VOID; a client text that is not a string is VOID', () => {
    const relay = mkRelay(SOCCER)
    const none = an('const x = 1\n', relay); const two = an(`${mkClient(BASE_LIST)}\n${mkClient(BASE_LIST)}`, relay); const nostr = an(undefined, relay)
    return none.code === 2 && /occurs 0 times, not once/.test(text(none)) && two.code === 2 && /occurs 2 times, not once/.test(text(two)) && nostr.code === 2 && /the client text is not a string/.test(text(nostr))
  }],
  ['S21', 'a list that is not plain text is VOID and names the line: a double-quoted label, a spread, two labels on a line, a backslash, a one-line array, a label on the declaration line, an unclosed list (code after it, and the text ending)', () => {
    const relay = mkRelay(SOCCER)
    const cases = [
      ['"EPL"', mkClient([], { body: ['  \'MLB\',', '  "EPL",'] })], ['spread', mkClient([], { body: ['  ...OTHER,'] })], ['two', mkClient([], { body: ["  'MLB', 'EPL',"] })],
      ['backslash', mkClient([], { body: ["  'it\\'s',"] })], ['one line', `const x = 1\n${LIST_START} 'MLB', 'EPL' ];\n`], ['first label on the declaration line', `const x = 1\n${LIST_START} 'MLB',\n  'EPL',\n];\n`], ['unclosed, code follows', mkClient([], { closer: '' })], ['unclosed, the text ends', `const x = 1\n${LIST_START}\n  'MLB',\n  'EPL',\n`],
    ]
    return cases.every(([name, src]) => { const r = an(src, relay); return r.code === 2 && /^VOID/m.test(text(r)) && !/^PASS|verdict: PASS/m.test(text(r)) })
  }],
  ['S22', 'the relay\'s LEAGUES anchor absent is VOID; its table empty is VOID; a classifier that calls the empty name soccer is VOID (the label-coverage check\'s own controls)', () => {
    const relay = mkRelay(SOCCER); const cl = mkClient(BASE_LIST)
    const noLeagues = an(cl, { idx: relay.idx.replace(PIECES.leagues.from, '\n  const OTHER = ['), bf: relay.bf })
    const emptyTable = an(cl, { idx: mkRelay(SOCCER, { entries: [] }).idx, bf: relay.bf })
    const stub = an(cl, mkRelay(SOCCER, { empty: 'soccer' }))
    return noLeagues.code === 2 && emptyTable.code === 2 && stub.code === 2
  }],
  ['S23', 'a relay with no soccer label at all is VOID (the label-coverage check says so): a comparison against nothing does not pass', () => {
    const r = an(mkClient(['MLB']), mkRelay([]))
    return r.code === 2
  }],
  ['S24', 'the two counts must agree: a label-coverage check that reports a different number of soccer labels makes the run VOID', () => {
    const r = an(mkClient(BASE_LIST), mkRelay(SOCCER), { labelsCheck: () => ({ code: 0, checked: 4, of: 4, lines: [] }) })
    return r.code === 2 && /reads 5 distinct soccer labels .* reports 4/.test(text(r))
  }],
  ['S25', 'a label-coverage check that is itself VOID makes the run VOID and carries its reason', () => {
    const r = an(mkClient(BASE_LIST), mkRelay(SOCCER), { labelsCheck: () => ({ code: 2, checked: 0, of: 0, lines: ['x', 'VOID  src/index.js: a table was blind'] }) })
    return r.code === 2 && /cannot read the relay's tables twice: src\/index\.js: a table was blind/.test(text(r))
  }],
  ['S26', 'the command, on checkouts built from the file\'s own declared tables, exits 0 on a pair that passes, 1 on a violation (the label is named on stdout) and 2 on a checkout it cannot read (the path is named)', () => {
    const root = mkPair(); const at = (d) => path.join(root, d)
    const ok = cmd('--client', at('c1'), '--relay', at('r1')); const red = cmd('--client', at('c1'), '--relay', at('r2')); const gone = cmd('--client', at('nope'), '--relay', at('r1'))
    return ok.status === 0 && /verdict: PASS/.test(ok.stdout) && red.status === 1 && /FAIL  E4  "Zz Test League"/.test(red.stdout) && gone.status === 2 && /nope.*cannot be read/.test(gone.stdout)
  }],
  ['S27', 'violations of two rules are all named and counted, and the verdict lists each rule once: two typos and one soccer label left out are 3 violations of E3 and E4', () => {
    const r = run([...BASE_LIST, 'Premier Leauge', 'La Lga'], mkRelay([...SOCCER, 'Ligue 1'])); const t = text(r)
    return r.code === 1 && named(r) === 'E3:La Lga E3:Premier Leauge E4:Ligue 1' && /^verdict: FAIL: 3 violations \(E3, E4\)$/m.test(t) && /^repair:/m.test(t)
  }],
  ['S28', 'the command refuses what it cannot read as a request with exit 3, a usage line on stderr and nothing on stdout: no arguments, --client alone, --relay alone, an unknown flag beside good directories, a flag where a directory belongs (after --client, then after --relay)', () => {
    const root = mkPair(); const c = path.join(root, 'c1'); const r = path.join(root, 'r1')
    const good = cmd('--client', c, '--relay', r)
    const forms = [[], ['--client', c], ['--relay', r], ['--client', c, '--relay', r, '--frobnicate'], ['--client', '--relay', r], ['--client', c, '--relay', '--client']]
    return good.status === 0 && forms.every((a) => { const x = cmd(...a); return x.status === 3 && /^usage: node scripts\/check-client-drama-sports\.mjs --client DIR --relay DIR/.test(x.stderr) && x.stdout === '' })
  }],
  ['S29', 'an empty label on the list is E2b (the relay answers 400 to an empty element) and nothing else', () => {
    const relay = mkRelay(SOCCER, { rows: [rowOf('golf', 'x', '')] })
    const r = an(mkClient(['MLB', '', ...SOCCER]), relay, { nonSoccer: { ...FX_NON, '': 'fixture: an empty label of the client' } })
    return r.code === 1 && named(r) === 'E2b:'
  }],
  ['S30', 'a relay whose classifier leaves one soccer label unclassified (the label-coverage check\'s own FAIL) is still compared with the list: this check answers about the list, and a FAIL elsewhere is not a VOID here', () => {
    const r = run(BASE_LIST, mkRelay(SOCCER, { backfillNames: SOCCER.slice(0, -1) }))
    return r.code === 0 && /^verdict: PASS/m.test(text(r))
  }],
]

// Each rule switched off in turn. SOLO names, for each rule, a fixture that only that rule catches: with every rule on it must be red on exactly that rule, and with that one rule
// disabled it must pass. The rule's run count (`ran`) shows the first run applied it and the second did not (a disable that applied to nothing proves nothing).
const SOLO = [
  ['E2a', () => [[...BASE_LIST, 'EPL'], mkRelay(SOCCER), {}]],
  ['E2b', () => { const l = 'y'.repeat(65); return [['MLB', l], mkRelay([l]), {}] }],
  ['E2c', () => [['MLB', ' EPL2'], mkRelay([' EPL2']), {}]],
  ['E2d', () => [['MLB', 'A,B'], mkRelay(['A,B']), {}]],
  ['E2e', () => [gen(41), mkRelay(gen(41)), { nonSoccer: {} }]],
  ['E3', () => [[...BASE_LIST, 'Premier Leauge'], mkRelay(SOCCER), {}]],
  ['E4', () => [BASE_LIST, mkRelay([...SOCCER, 'Ligue 1']), {}]],
  ['E5', () => [BASE_LIST, mkRelay(SOCCER), { excluded: { Bundesliga: 'not yet shown readable on the default slug' } }]],
  ['E6', () => [BASE_LIST, mkRelay(SOCCER, { mlb: false }), {}]],
]

if (IS_MAIN) {
  const argv = process.argv.slice(2)
  if (argv.includes('--self-test')) {
    let pass = 0, fail = 0
    for (const [id, what, fn] of CLAIMS) {
      let ok = false, err = ''
      try { ok = fn() } catch (e) { err = ` (threw: ${String((e && e.message) || e).slice(0, 160)})` }
      ok ? pass++ : fail++
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${what}${ok ? '' : err}`)
    }
    for (const [id, make] of SOLO) {
      let ok = false, why = ''
      try {
        const [list, relay, opts] = make()
        const on = run(list, relay, opts)
        const off = run(list, relay, { ...opts, disable: [id] })
        const said = (r) => ((/^rules run: (.*)$/m.exec(text(r)) || [])[1] || '').split(' ')
        ok = on.code === 1 && ruleSet(on) === id && on.ran[id] === 1 && off.code === 0 && off.ran[id] === undefined && said(on).includes(id) && !said(off).includes(id)
        why = ok ? '' : `rules on: exit ${on.code}, red on [${ruleSet(on)}], ran ${J(on.ran[id])}, line names it ${said(on).includes(id)}; ${id} off: exit ${off.code}, ran ${J(off.ran[id])}, line names it ${said(off).includes(id)}`
      } catch (e) { why = `threw: ${String((e && e.message) || e).slice(0, 160)}` }
      ok ? pass++ : fail++
      console.log(`${ok ? 'PASS' : 'FAIL'}  R-${id} its fixture is red on exactly ${id} with every rule on, passes with ${id} switched off, and the rules-run line names ${id} only in the first${ok ? '' : `: ${why}`}`)
    }
    console.log(`self-test: ${pass}/${pass + fail}; ${CLAIMS.length} claims over fixtures, ${SOLO.length} rules each switched off in turn`)
    process.exit(fail ? 1 : 0)
  }
  const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined }
  const known = new Set(['--client', '--relay'])
  const bad = argv.filter((a, i) => a.startsWith('--') && !known.has(a))
  const client = flag('--client'); const relay = flag('--relay')
  if (bad.length || !client || !relay || client.startsWith('--') || relay.startsWith('--')) {
    console.error('usage: node scripts/check-client-drama-sports.mjs --client DIR --relay DIR | --self-test   (DIR holds src/legacy/field.js, or src/index.js and scripts/drama-backfill.mjs)')
    process.exit(3)
  }
  const r = runDirs(client, relay)
  console.log(r.lines.join('\n'))
  process.exit(r.code)
}
