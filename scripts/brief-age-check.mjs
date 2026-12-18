// A5 of docs/CC-CMD-2026-08-23-finality-dimension.md, driven in a real browser:
// a live brief older than the next cron tick says when it is from, and no other
// brief does.
//
// The committed fixture (data/context-briefs-fixture.json) carries no timestamps,
// and the rule reads the page's clock, so a static capture could only ever show
// one side of it. The fixture is therefore rewritten IN FLIGHT, at the network
// layer, with timestamps taken from this script's own clock at the moment it
// runs. Four briefs are given four situations:
//
//   row 0  game_live, written 40 minutes ago   -> must carry the label
//   row 1  game_live, written 1 minute ago     -> must carry none (current)
//   row 2  game_recap, written 40 minutes ago  -> must carry none (not a live brief)
//   row 3  game_live, no updated_at            -> must carry none (no time to say)
//
// The expected label text is computed HERE, with `Intl` in this process, not read
// back from the page, so the page's formatter is checked against an independent one.
//
// Rule 91: the coverage is printed in the result, "N flippable cards: K labelled".
//
// Usage:  node scripts/brief-age-check.mjs      (server must be up on :8080)

import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createChecks, finish } from './checks.mjs'

const BASE = process.env.URL || 'http://localhost:8080/'
const URL = `${BASE}${BASE.includes('?') ? '&' : '?'}data=context-briefs-fixture`
const { check, summarize } = createChecks()

const stamp = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ')   // "YYYY-MM-DD HH:MM:SS", UTC, the relay's shape
const etClock = ms => new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hourCycle: 'h12',
}).format(new Date(ms)).replace(/\u202f/g, ' ')

const now = Date.now()
const staleAt = now - 40 * 60_000
const freshAt = now - 1 * 60_000
const expectedLabel = `as of ${etClock(staleAt)} ET`

const sessionChromium = '/opt/pw-browsers/chromium'
const browser = await chromium.launch(
  existsSync(sessionChromium) ? { executablePath: sessionChromium } : {})
const page = await browser.newPage()
const errors = []
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })

let rewrote = null
await page.route('**/data/context-briefs-fixture.json', async route => {
  const response = await route.fetch()
  const body = await response.json()
  const rows = body.briefs
  rows[0] = { ...rows[0], brief_type: 'game_live', updated_at: stamp(staleAt) }
  rows[1] = { ...rows[1], brief_type: 'game_live', updated_at: stamp(freshAt) }
  rows[2] = { ...rows[2], brief_type: 'game_recap', updated_at: stamp(staleAt) }
  rows[3] = { ...rows[3], brief_type: 'game_live' }
  delete rows[3].updated_at
  rewrote = rows.slice(0, 4).map(r => ({ id: r.id, type: r.brief_type, updated_at: r.updated_at ?? null, text: r.brief_text }))
  await route.fulfill({ response, json: body })
})

await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForSelector('.desk-card', { timeout: 15_000 })

const cards = await page.$$eval('.desk-card--flippable', cs => cs.map(c => ({
  briefText: c.querySelector('.desk-card__brief-text')?.textContent ?? '',
  kind: c.querySelector('.desk-card__brief-kind')?.textContent ?? '',
  asof: [...c.querySelectorAll('.desk-card__brief-asof')].map(n => n.textContent),
  order: [...c.querySelector('.desk-card__brief')?.children ?? []].map(n => n.className),
})))
const textOf = i => (rewrote?.[i]?.text ?? '').trim()
const cardOf = i => cards.find(c => c.briefText.trim() === textOf(i))
const labelled = cards.filter(c => c.asof.length > 0)

console.log(`coverage: ${cards.length} flippable card(s), ${labelled.length} labelled; the fixture was rewritten to 4 situations (1 stale live, 1 fresh live, 1 stale recap, 1 live without a time)`)

check('the in-flight rewrite reached the page: four flippable cards', rewrote !== null && cards.length === 4,
  `rewrote=${rewrote !== null}, ${cards.length} flippable card(s)`)

check('the stale live brief carries exactly one label, in ET, matching an independent formatter',
  cardOf(0)?.asof.length === 1 && cardOf(0)?.asof[0] === expectedLabel,
  `expected "${expectedLabel}", got ${JSON.stringify(cardOf(0)?.asof)}`)

check('the fresh live brief carries no label',
  cardOf(1) !== undefined && cardOf(1).asof.length === 0,
  JSON.stringify(cardOf(1)?.asof))

check('a stale recap carries no label (only a live brief is labelled)',
  cardOf(2) !== undefined && cardOf(2).asof.length === 0,
  JSON.stringify(cardOf(2)?.asof))

check('a live brief with no updated_at carries no label',
  cardOf(3) !== undefined && cardOf(3).asof.length === 0,
  JSON.stringify(cardOf(3)?.asof))

check('exactly one card on the page is labelled',
  labelled.length === 1,
  `${labelled.length} labelled of ${cards.length}`)

// The label sits between the brief's kind line and its text, so it reads as
// belonging to the prose and is not mistaken for a footnote.
const order = cardOf(0)?.order ?? []
check('the label sits after the kind line and before the prose',
  order.indexOf('desk-card__brief-kind') >= 0 &&
  order.indexOf('desk-card__brief-kind') < order.indexOf('desk-card__brief-asof') &&
  order.indexOf('desk-card__brief-asof') < order.indexOf('desk-card__brief-text'),
  JSON.stringify(order))

check('no page or console errors', errors.length === 0, errors.join(' | '))

await browser.close()
finish(summarize())
