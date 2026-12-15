#!/usr/bin/env node
// gio-breadth-sweep.mjs: one game per sport and per state, asked of the DEPLOYED relay's GET /v2/gio. The sweep is in gio-breadth-sweep-lib.mjs.
//
//   node scripts/gio-breadth-sweep.mjs --self-test    thirteen rows against a mocked relay (eight sports built to hit each branch); exit 1 on any red row
//   node scripts/gio-breadth-sweep.mjs --mutate       Rule 90: eleven weakened copies of the lib, each must turn exactly the declared rows red
//   node scripts/gio-breadth-sweep.mjs --live [--out outbox/gio-breadth-sweep-<stamp>] [--base URL] [--today YYYY-MM-DD] [--slugs a,b] [--pace ms]
//
// --live is run by .github/workflows/gio-breadth-sweep.yml on a runner (the sandbox cannot reach *.workers.dev). It writes <out>.json (every answer, byte for byte, plus
// the per-cell verdicts) and <out>.txt (the summary line, the matrix, the richness of each answered cell). Its exit code is 0 unless no sport's slate answered at all:
// a FAIL or a NONE cell is a finding, not a broken harness.
//
// The red sets in MUTATIONS are declared here before any run, from the row ids S1..S13 below. Every anchor must occur exactly once in the lib and every mutant must
// run and print its rows, or it is not counted and the gate fails (Rule 90's corollary: NOT CAUGHT with no mutation applied is worse than no test).
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMain } from './checks.mjs'
import * as productionLib from './gio-breadth-sweep-lib.mjs'

const HERE = fileURLToPath(import.meta.url)
const LIB_PATH = fileURLToPath(new URL('./gio-breadth-sweep-lib.mjs', import.meta.url))
const CHECK_URL = new URL('./check-gio-live.mjs', import.meta.url).href
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev'

// The production path uses the statically imported lib; --mutate points GIO_SWEEP_LIB at a weakened copy and runs the self-test against that instead.
const loadLib = () => (process.env.GIO_SWEEP_LIB ? import(process.env.GIO_SWEEP_LIB) : Promise.resolve(productionLib))

// ---- the mocked relay ---------------------------------------------------------------------------------------------------------------------------------------
const TODAY = '2026-12-15'
const names = { away: { name: 'Away Club' }, home: { name: 'Home Club' } }
const gioBody = (event, sources = { slate: 'ok', context: 'ok', summary: 'ok' }, over = {}) => ({
  schema: 'field.gio.v1', id: event == null ? 'afl:7' : `espn:${event}`, espnEventId: event, sport: 'x', league: 'X', state: 'final',
  venue: { name: 'Arena', city: 'Town', state: 'ST', indoor: true }, broadcast: { streams: [], hasOta: false }, competitors: names, market: null, leaders: [],
  context: { brief: null, briefType: null, injuriesCount: { away: 0, home: 0 }, seasonSeriesSummary: null }, provenance: { assembledAt: '2026-12-15T00:00:00Z', sources }, ...over,
})
const g = (event, state) => ({ id: `espn:${event}`, espnEventId: String(event), state })
const slate = games => ({ status: 200, text: JSON.stringify({ games }) })
const gio = (sport, date, event, body, status = 200) => [`/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(event)}`, { status, text: JSON.stringify(body) }]

function mockRelay() {
  const table = new Map([
    // aa: all three states and a postponed game on the first date scanned, so it stops after one slate call
    [`/v2/games?sport=aa&date=${TODAY}`, slate([g(11, 'pre'), g(12, 'live'), g(13, 'final'), g(14, 'postponed')])],
    gio('aa', TODAY, '11', gioBody('11')), gio('aa', TODAY, '12', gioBody('12')), gio('aa', TODAY, '13', gioBody('13')),
    // bb: one final game three days back, answered with a context that is not archived and a summary that is unavailable (both legitimate)
    ['/v2/games?sport=bb&date=2026-12-12', slate([g(21, 'final')])],
    gio('bb', '2026-12-12', '21', gioBody('21', { slate: 'ok', context: 'not_archived', summary: 'unavailable' })),
    // dd: the first slate call is a 502, the next day has a final game, and /v2/gio answers 404 for it
    [`/v2/games?sport=dd&date=${TODAY}`, { status: 502, text: '{"error":"upstream"}' }],
    ['/v2/games?sport=dd&date=2026-12-14', slate([g(31, 'final')])],
    gio('dd', '2026-12-14', '31', { ok: false, error: 'game not found on slate' }, 404),
    // ee: a 200 whose schema is another one
    [`/v2/games?sport=ee&date=${TODAY}`, slate([g(41, 'final')])],
    gio('ee', TODAY, '41', gioBody('41', undefined, { schema: 'field.gio.v2' })),
    // ff: a 200, well formed, about another game than the one asked for
    [`/v2/games?sport=ff&date=${TODAY}`, slate([g(51, 'final')])],
    gio('ff', TODAY, '51', gioBody('99')),
    // gg: a game that has no ESPN event id: the event asked for is the game's own id, and the answer carries espnEventId null
    [`/v2/games?sport=gg&date=${TODAY}`, slate([{ id: 'afl:7', espnEventId: null, state: 'final' }])],
    gio('gg', TODAY, 'afl:7', gioBody(null)),
  ])
  const calls = []
  const io = {
    async get(p) {
      calls.push(p)
      if (table.has(p)) return table.get(p)
      if (p.startsWith('/v2/games?sport=hh&')) return { status: 502, text: '{"error":"upstream"}' }
      if (p.startsWith('/v2/games?')) return slate([])
      return { status: 404, text: '{"ok":false,"error":"game not found on slate"}' }
    },
  }
  return { io, calls }
}

const SLUGS_MOCK = ['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh']
const EXPECTED_LINE = 'checked 8 of 24 cells (8 sports x 3 states): 5 PASS, 3 FAIL, 13 had no game in the window, 3 not measurable (the sport\'s slate did not answer)'

async function selfTest({ rowsOnly }) {
  const lib = await loadLib()
  const { io, calls } = mockRelay()
  const rows = await lib.sweep(SLUGS_MOCK, TODAY, io)
  const summary = lib.summarize(rows)
  const by = Object.fromEntries(rows.map(r => [r.slug, r]))
  const v = (slug, st) => by[slug].cells[st]
  const ROWS = [
    ['S1', 'the denominator is every sport x state, 24, not the cells that were asked', () => summary.total === 24],
    ['S2', 'the one-line summary says exactly what was checked', () => summary.line === EXPECTED_LINE],
    ['S3', 'a cell with no game in the window is NONE and stays in the denominator', () => ['pre', 'live', 'final'].every(s => v('cc', s).verdict === 'NONE') && v('bb', 'pre').verdict === 'NONE' && v('bb', 'live').verdict === 'NONE'],
    ['S4', 'a well formed answer is PASS (also with context not_archived and summary unavailable) and a wrong schema is FAIL', () => ['pre', 'live', 'final'].every(s => v('aa', s).verdict === 'PASS') && v('bb', 'final').verdict === 'PASS' && v('ee', 'final').verdict === 'FAIL' && v('ee', 'final').fails.some(f => f.includes('schema'))],
    ['S5', 'an HTTP 404 from /v2/gio is FAIL and its status is recorded as served', () => v('dd', 'final').verdict === 'FAIL' && v('dd', 'final').httpStatus === 404 && v('dd', 'final').fails[0].includes('HTTP 404')],
    ['S6', 'an answer about another event than the one asked for is FAIL, naming espnEventId', () => v('ff', 'final').verdict === 'FAIL' && v('ff', 'final').fails.some(f => f.includes('espnEventId'))],
    ['S7', 'a slate that did not answer 200 is kept with its date and status, not swallowed', () => by.dd.slateErrors.length === 1 && by.dd.slateErrors[0].status === 502 && by.dd.slateErrors[0].date === TODAY],
    ['S8', 'the scan walks back to find a final game (bb final is three days back)', () => v('bb', 'final').date === '2026-12-12'],
    ['S9', 'the scan stops when all three states are found (aa: one slate call)', () => by.aa.slateCalls === 1],
    ['S10', 'a game with no ESPN event id is asked for by its own id and still checked', () => v('gg', 'final').verdict === 'PASS' && v('gg', 'final').event === 'afl:7' && v('gg', 'final').eventFrom === 'id' && calls.includes(`/v2/gio?sport=gg&date=${TODAY}&event=afl%3A7`)],
    ['S11', 'a game whose state is not pre, live or final is listed, not dropped', () => by.aa.otherStates.length === 1 && by.aa.otherStates[0].state === 'postponed'],
    ['S12', 'a sport whose slate never answered is NO-SLATE, not NONE', () => ['pre', 'live', 'final'].every(s => v('hh', s).verdict === 'NO-SLATE') && by.hh.slateDown === true && by.cc.slateDown === false],
    ['S13', 'once a final game is found the scan goes no further back (bb: six slate calls)', () => by.bb.slateCalls === 6],
  ]
  let red = 0
  for (const [id, name, fn] of ROWS) {
    let ok = false
    try { ok = fn() === true } catch { ok = false }
    if (!ok) red++
    console.log(`ROW ${id} ${ok ? 'ok  ' : 'FAIL'} ${name}`)
  }
  if (!rowsOnly) console.log(`gio-breadth-sweep self-test ${red ? 'FAIL' : 'PASS'} (${ROWS.length - red} of ${ROWS.length} rows; mocked relay, 8 sports, 24 cells, ${calls.length} requests)`)
  process.exit(red ? 1 : 0)
}

// ---- Rule 90 ------------------------------------------------------------------------------------------------------------------------------------------------
// [name, [[from, to], ...], the rows that must go red]. Each `from` must occur exactly once in gio-breadth-sweep-lib.mjs.
const MUTATIONS = [
  ['M1 the denominator is the cells that were asked', [['const total = slugs.length * STATES.length', 'const total = asked']], ['S1', 'S2']],
  ['M2 a failing shape check no longer fails the cell', [["r.status === 200 && !parseError && fails.length === 0 ? 'PASS' : 'FAIL'", "r.status === 200 && !parseError ? 'PASS' : 'FAIL'"]], ['S2', 'S4', 'S6']],
  ['M3 the HTTP status is recorded as 200 whatever was served', [['httpStatus: r.status,', 'httpStatus: 200,']], ['S5']],
  ['M4 the scan goes back one day, not ten', [['const BACK_DAYS = 10', 'const BACK_DAYS = 1']], ['S2', 'S4', 'S8', 'S13']],
  ['M5 the scan does not stop when all three states are found', [['if (STATES.every(s => found[s])) break', '']], ['S9']],
  ['M6 the event asked for is no longer cross-checked against the answer', [['checkGio(body, asked)', 'checkGio(body)']], ['S2', 'S6']],
  ['M7 a game in another state is dropped without a trace', [['otherStates.push({ date, id: g.id ?? null, state: st ?? null })', 'void 0']], ['S11']],
  ['M8 a slate that did not answer is not recorded', [['slateErrors.push({ date, status: r.status, error: r.error ?? null })', 'void 0']], ['S2', 'S7', 'S12']],
  ['M9 a game with no ESPN event id is asked for as null', [['const event = g.espnEventId ?? g.id', 'const event = g.espnEventId']], ['S2', 'S10']],
  ['M10 a sport whose slate never answered reads as having no game', [['const slateDown = slateCalls > 0 && slateErrors.length === slateCalls', 'const slateDown = false']], ['S2', 'S12']],
  ['M11 the scan keeps walking back after a final game is found', [['if (off < -1 && found.final) break', '']], ['S13']],
]

function runSelfTestOn(libPath) {
  const r = spawnSync(process.execPath, [HERE, '--self-test', '--rows'], { env: { ...process.env, GIO_SWEEP_LIB: pathToFileURL(libPath).href }, encoding: 'utf8' })
  const rows = [...r.stdout.matchAll(/^ROW (S\d+) (ok  |FAIL)/gm)].map(m => [m[1], m[2].trim()])
  return { rows, status: r.status, stderr: r.stderr }
}

function mutate() {
  const code = mutateIn()
  process.exit(code)
}

function mutateIn() {
  const src = readFileSync(LIB_PATH, 'utf8')
  const dir = mkdtempSync(path.join(tmpdir(), 'gio-sweep-mut-'))
  let bad = 0
  try {
    const importAnchor = "from './check-gio-live.mjs'"
    if (src.split(importAnchor).length !== 2) { console.error(`FAIL: the import anchor ${importAnchor} must occur exactly once in the lib`); return 1 }
    const base = path.join(dir, 'lib-clean.mjs')
    writeFileSync(base, src.replace(importAnchor, `from '${CHECK_URL}'`))
    const clean = runSelfTestOn(base)
    const cleanRed = clean.rows.filter(([, s]) => s !== 'ok').map(([id]) => id)
    if (clean.rows.length !== 13 || cleanRed.length) {
      console.error(`FAIL: the unmutated lib must run 13 rows and pass them all (ran ${clean.rows.length}, red: ${cleanRed.join(',') || 'none'})`)
      return 1
    }
    console.log('clean copy: 13 of 13 rows ok')
    for (const [name, edits, declared] of MUTATIONS) {
      let text = src.replace(importAnchor, `from '${CHECK_URL}'`)
      let applied = true
      for (const [from, to] of edits) {
        const n = text.split(from).length - 1
        if (n !== 1) { console.error(`FAIL ${name}: the anchor must occur exactly once in the lib, found ${n}: ${from}`); applied = false; break }
        text = text.replace(from, () => to)
      }
      if (!applied) { bad++; continue }
      const file = path.join(dir, `lib-${name.split(' ')[0]}.mjs`)
      writeFileSync(file, text)
      const r = runSelfTestOn(file)
      if (r.rows.length !== 13) { console.error(`FAIL ${name}: the mutant did not run (${r.rows.length} rows printed; ${String(r.stderr).split('\n')[0]})`); bad++; continue }
      const red = r.rows.filter(([, s]) => s !== 'ok').map(([id]) => id)
      const want = [...declared].sort().join(',')
      const got = [...red].sort().join(',')
      const ok = want === got
      if (!ok) bad++
      console.log(`${ok ? 'CAUGHT' : 'WRONG '} ${name}: red ${got || 'none'}${ok ? '' : `, declared ${want}`}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(`gio-breadth-sweep mutate ${bad ? 'FAIL' : 'PASS'} (${MUTATIONS.length - bad} of ${MUTATIONS.length} mutants turned exactly the declared rows red)`)
  return bad ? 1 : 0
}

// ---- live ---------------------------------------------------------------------------------------------------------------------------------------------------
function liveIo(base, pace) {
  let last = 0
  return {
    async get(p) {
      const wait = last + pace - Date.now()
      if (wait > 0) await new Promise(r => setTimeout(r, wait))
      last = Date.now()
      let error = null
      // A request that threw (network, timeout) is tried once more; an HTTP status is never retried and is recorded as served.
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const res = await fetch(base + p, { signal: AbortSignal.timeout(30000), headers: { accept: 'application/json' } })
          return { status: res.status, text: await res.text() }
        } catch (e) { error = `network: ${e.message}` }
      }
      return { status: 0, text: '', error }
    },
  }
}

async function live(args) {
  const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
  const lib = await loadLib()
  const base = arg('--base', RELAY)
  const today = arg('--today', lib.etToday())
  const slugs = arg('--slugs') ? arg('--slugs').split(',') : lib.SLUGS
  const pace = Number(arg('--pace', '150'))
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const out = arg('--out', `outbox/gio-breadth-sweep-${stamp}`)
  const rows = await lib.sweep(slugs, today, liveIo(base, pace))
  const summary = lib.summarize(rows, slugs)
  const text = lib.report(rows, summary, { today, base, slugCount: slugs.length })
  const bodies = {}
  for (const r of rows) { for (const [st, b] of Object.entries(r.bodies)) bodies[`${r.slug}|${st}`] = b; delete r.bodies }
  writeFileSync(`${out}.json`, JSON.stringify({ schema: 'field.gio-breadth-sweep.v1', measuredAt: new Date().toISOString(), relay: base, etDate: today, summary, rows, bodies }, null, 1))
  writeFileSync(`${out}.txt`, `${text}\n`)
  console.log(text)
  console.log(`\nwrote ${out}.json and ${out}.txt`)
  if (rows.every(r => r.slateDown)) { console.error('gio-breadth-sweep: no sport\'s slate answered; nothing was measured'); process.exit(1) }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) await selfTest({ rowsOnly: args.includes('--rows') })
  else if (args.includes('--mutate')) mutate()
  else if (args.includes('--live')) await live(args)
  else { console.error('usage: gio-breadth-sweep.mjs --self-test | --mutate | --live [--out base] [--base URL] [--today YYYY-MM-DD] [--slugs a,b] [--pace ms]'); process.exit(2) }
}
