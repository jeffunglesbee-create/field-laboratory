#!/usr/bin/env node
// check-gio-live.mjs: reads the object `scripts/gio-lib.mjs --live` printed and says whether it is a well-formed `field.gio.v1`
// for the event that was asked for. Run by .github/workflows/gio-live-probe.yml on a runner (the sandbox cannot reach the deployed relay).
//
// What it checks, each against the shape assembleGio in gio-lib.mjs produces:
//   1. schema is exactly `field.gio.v1`
//   2. provenance.sources.slate is `ok` (a game was found, so the slate answered)
//   3. provenance.sources.context is one of ok | not_archived | unavailable, and .summary is one of ok | unavailable
//   4. espnEventId equals the event that was asked for
//   5. both competitors carry a name
//   6. context.briefType is present, a string or null, and null whenever context.brief is not a text
// It does NOT judge the content (scores, odds, leaders): the committed object is the evidence and a reader judges it.
//
// Usage:  node scripts/check-gio-live.mjs <file.json> --event <espn event id>
//         node scripts/check-gio-live.mjs --self-test   (a good object passes; each of fourteen broken ones must fail, by name; six legitimate variants pass; four non-objects fail)
import { readFileSync } from 'node:fs'
import { isMain } from './checks.mjs'

const CONTEXT_STATES = ['ok', 'not_archived', 'unavailable']
const SUMMARY_STATES = ['ok', 'unavailable']

export function checkGio(gio, eventId) {
  const fails = []
  if (!gio || typeof gio !== 'object') return ['not an object']
  if (gio.schema !== 'field.gio.v1') fails.push(`schema is ${JSON.stringify(gio.schema)}, not "field.gio.v1"`)
  const src = gio.provenance?.sources
  if (!src) fails.push('provenance.sources is missing')
  else {
    if (src.slate !== 'ok') fails.push(`provenance.sources.slate is ${JSON.stringify(src.slate)}, not "ok"`)
    if (!CONTEXT_STATES.includes(src.context)) fails.push(`provenance.sources.context is ${JSON.stringify(src.context)}`)
    if (!SUMMARY_STATES.includes(src.summary)) fails.push(`provenance.sources.summary is ${JSON.stringify(src.summary)}`)
  }
  if (eventId !== undefined && String(gio.espnEventId) !== String(eventId)) {
    fails.push(`espnEventId is ${JSON.stringify(gio.espnEventId)}, asked for ${JSON.stringify(String(eventId))}`)
  }
  for (const side of ['away', 'home']) {
    if (!gio.competitors?.[side]?.name) fails.push(`competitors.${side}.name is missing`)
  }
  // The type of the brief is served beside its text (owner, 2026-12-15: "Besides the text"): the key is there, it is a string or null, and a type with no text is not a thing.
  const ctx = gio.context
  if (!ctx || typeof ctx !== 'object') fails.push('context is missing')
  else if (ctx.briefType === undefined) fails.push('context.briefType is missing')
  else if (ctx.briefType !== null && typeof ctx.briefType !== 'string') fails.push(`context.briefType is ${JSON.stringify(ctx.briefType)}, not a string or null`)
  else if (ctx.briefType !== null && (typeof ctx.brief !== 'string' || ctx.brief === '')) fails.push('context.briefType is set but context.brief is not a text: a type with no text')
  return fails
}

function selfTest() {
  const good = () => ({
    schema: 'field.gio.v1',
    espnEventId: '401910098',
    competitors: { away: { name: 'Boston Celtics' }, home: { name: 'Brooklyn Nets' } },
    context: { brief: 'Boston closed it out.', briefType: 'game_brief' },
    provenance: { sources: { slate: 'ok', context: 'ok', summary: 'ok' } },
  })
  const cases = [
    ['wrong schema', g => { g.schema = 'field.gio.v2' }, 'schema is'],
    ['slate not ok', g => { g.provenance.sources.slate = 'unavailable' }, 'sources.slate'],
    ['context state outside the enumeration', g => { g.provenance.sources.context = 'maybe' }, 'sources.context'],
    ['another event', g => { g.espnEventId = '1' }, 'espnEventId'],
    ['a home competitor without a name', g => { g.competitors.home.name = null }, 'competitors.home.name'],
    ['an away competitor without a name', g => { g.competitors.away.name = null }, 'competitors.away.name'],
    ['no competitors at all (named, not a crash)', g => { delete g.competitors }, 'competitors.away.name'],
    ['no provenance.sources', g => { delete g.provenance.sources }, 'provenance.sources is missing'],
    ['a summary state outside the enumeration', g => { g.provenance.sources.summary = 'maybe' }, 'sources.summary'],
    ['not_archived is a context state and not a summary state', g => { g.provenance.sources.summary = 'not_archived' }, 'sources.summary'],
    ['no context block', g => { delete g.context }, 'context is missing'],
    ['no briefType beside the brief', g => { delete g.context.briefType }, 'context.briefType is missing'],
    ['a briefType that is not a string', g => { g.context.briefType = 7 }, 'not a string or null'],
    ['a briefType with no text beside it', g => { g.context.brief = null }, 'a type with no text'],
  ]
  // What must be ACCEPTED matters as much: a checker that rejects a legitimate object fails the probe for a reason the relay did not give.
  const accepted = [
    ['a context that is not archived', g => { g.provenance.sources.context = 'not_archived' }, '401910098'],
    ['a context that is unavailable', g => { g.provenance.sources.context = 'unavailable' }, '401910098'],
    ['a summary that is unavailable', g => { g.provenance.sources.summary = 'unavailable' }, '401910098'],
    ['any event, when none was asked for', g => { g.espnEventId = '7' }, undefined],
    ['no stored brief: no text and no type', g => { g.context.brief = null; g.context.briefType = null }, '401910098'],
    ['a stored brief that has no type', g => { g.context.briefType = null }, '401910098'],
  ]
  const clean = checkGio(good(), '401910098')
  if (clean.length) { console.error(`check-gio-live self-test FAIL: the good object was rejected: ${clean.join('; ')}`); process.exit(1) }
  for (const [name, mutate, asked] of accepted) {
    const g = good(); mutate(g)
    const r = checkGio(g, asked)
    if (r.length) { console.error(`check-gio-live self-test FAIL: "${name}" was rejected (${r.join('; ')})`); process.exit(1) }
  }
  for (const v of [null, undefined, 'text', 7]) {
    const r = checkGio(v, '401910098')
    if (r.length !== 1 || r[0] !== 'not an object') { console.error(`check-gio-live self-test FAIL: ${JSON.stringify(v)} was not rejected as "not an object" (got: ${r.join('; ') || 'nothing'})`); process.exit(1) }
  }
  for (const [name, mutate, needle] of cases) {
    const g = good(); mutate(g)
    const r = checkGio(g, '401910098')
    if (!r.some(m => m.includes(needle))) {
      console.error(`check-gio-live self-test FAIL: "${name}" was not caught by name (got: ${r.join('; ') || 'nothing'})`)
      process.exit(1)
    }
  }
  console.log(`check-gio-live self-test PASS (1 good object accepted, ${cases.length} of ${cases.length} broken objects rejected by name, ${accepted.length} legitimate variants accepted, 4 non-objects rejected)`)
}

// Importing this file (for checkGio) must not run the command line: scripts/import-purity-check.mjs imports every exporting module, and failed this file's first version (exit 2 on import).
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) selfTest()
  else {
    const file = args.find(a => !a.startsWith('--') && a !== args[args.indexOf('--event') + 1])
    const ei = args.indexOf('--event')
    const eventId = ei >= 0 ? args[ei + 1] : undefined
    if (!file) { console.error('usage: check-gio-live.mjs <file.json> --event <id> | --self-test'); process.exit(2) }
    let gio
    try { gio = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { console.error(`check-gio-live: ${file} is not JSON (${e.message})`); process.exit(1) }
    const fails = checkGio(gio, eventId)
    if (fails.length) { for (const f of fails) console.error(`FAIL: ${f}`); console.error(`check-gio-live: ${fails.length} failing`); process.exit(1) }
    console.log(`check-gio-live PASS: ${file} is field.gio.v1 for event ${eventId ?? '(any)'}; sources ${JSON.stringify(gio.provenance.sources)}`)
  }
}
