// Does the CLIENT's live slate give every sport that has games today a section
// of cards? Runs a real Chromium against the deployed client page and writes a
// manifest and a screenshot to outbox/.
//
// MOVED here 2026-10-24 from jubilant-bassoon (`today_sections_probe.js`, its
// commit 6e4b3947), on the owner's word: LAB-FIRST-A says new proofs belong in
// this repo. The client's own manifests from 2026-10-24 stay where they were
// written, in jubilant-bassoon outbox/today-sections-probe-*.
//
// WHY IT EXISTS. On 2026-10-24 the live client held 12 NHL and 8 NBA games in
// `espnScores` and rendered no card for either, because nothing created their
// sections. Every check that read source or ran a harness was green. This is the
// check that reads the page. It was red at 16:12Z (NHL 0 of 12, NBA 0 of 8) and
// green at 16:55Z (12 and 8), the day the client was fixed
// (jubilant-bassoon docs/CC-CMD-2026-10-24-nhl-nba-today-sections.md).
//
// THE VERDICT, per watched V2 sport:
//   PASS            it has games today in espnScores, and cards
//   FAIL            it has games today in espnScores, and no cards
//   NO GAMES TODAY  not judged
//   UNJUDGEABLE     its games' days cannot be read, or the page gives no section
//                   label for the key. Fails: a probe that cannot judge must not
//                   pass as "no games".
// The ET day is computed here with Intl, not with the page's `isToday`: the
// probe must not trust the code it judges.
//
// The section label for a key comes from the page's own V2_SECTION_LABEL, parsed
// out of the served HTML, so this file holds no copy of it (a copy drifts; the
// first version of this probe carried a six-entry one and called every other sport
// a FAIL). It is parsed from the source and not read at runtime because the
// client's script is a module: its top-level consts are not globals (measured
// 2026-10-24, `typeof V2_SECTION_LABEL` is 'undefined' on the live page).
//
//   node scripts/client-sections-probe.mjs --self-test   (the verdict and the read helper need no browser; the
//                                                         first-render recorder runs once against a fixture page,
//                                                         so Chromium must be installed)
//   FIELD_URL=... WATCH=nhl,nba node scripts/client-sections-probe.mjs

import fs from 'node:fs'
import { isMain } from './checks.mjs'

const FIELD_URL = (process.env.FIELD_URL || 'https://jubilant-bassoon.jeffunglesbee.workers.dev') + '?wpt'
const OUT = process.env.OUT_DIR || 'outbox'
const WATCH = (process.env.WATCH || 'nhl,nba').split(',').map(s => s.trim()).filter(Boolean)

/**
 * One sport's verdict from what the page showed. Exported so the self-test runs
 * the real function.
 * @param {{scoresToday:number, unknownDay:number}} s  espnScores entries for this key
 * @param {number} cards  cards whose data-sport is this key's section label
 * @param {string|null} label  the page's section label for the key
 */
export function verdictFor (s, cards, label) {
  if (!label) return 'UNJUDGEABLE'
  if (s.scoresToday > 0) return cards > 0 ? 'PASS' : 'FAIL'
  return s.unknownDay > 0 ? 'UNJUDGEABLE' : 'NO GAMES TODAY'
}

/**
 * WHEN THE AMBIENT PANEL FIRST RENDERS (report only; it does not feed the verdict).
 * jubilant-bassoon 5c1e83b removed the fixed 1200 ms `renderAmbientPanel` timer, which left one render
 * chained on initFIELDBrief's network calls; a790b36 put it back. The page's own tests run that timer
 * block on a virtual clock; this measures it on the live page. The client mounts the panel on the FIRST
 * call of renderAmbientPanel (`panel._solidMounted = true`, then removes `.ambient-skeleton`), before the
 * viewport-width gate, so the mount is observable at any width: at 1440 px wide the panel stays hidden by
 * CSS, so this is the time the function first ran, not a visual paint.
 *
 * The recorder is installed before any page script (context.addInitScript) and, per document, keeps the
 * performance.now() of: the skeleton first seen, the panel first mounted (flag set, or the skeleton gone
 * after it was seen), and the first `.game-card[data-sport]`. The page reloads itself about 0.8 s after
 * its first load in a fresh browser (the `navigations` list shows it), so only the LAST document's record
 * is read; performance.now() is relative to that document's own navigation start.
 */
export const PAINT_INIT_SCRIPT = `(() => {
  const rec = { skeletonSeenAt: null, mountedAt: null, firstCardAt: null }
  window.__fieldPaint = rec
  const now = () => Math.round(performance.now())
  const check = () => {
    const p = document.getElementById('ambient-panel')
    if (p && rec.skeletonSeenAt === null && p.querySelector('.ambient-skeleton')) rec.skeletonSeenAt = now()
    if (p && rec.mountedAt === null && (p._solidMounted === true || (rec.skeletonSeenAt !== null && !p.querySelector('.ambient-skeleton')))) rec.mountedAt = now()
    if (rec.firstCardAt === null && document.querySelector('.game-card[data-sport]')) rec.firstCardAt = now()
  }
  new MutationObserver(check).observe(document, { childList: true, subtree: true })
  document.addEventListener('DOMContentLoaded', check)
  check()
})()`

/** The budget the manifest compares the panel's first render against: the 1200 ms timer plus 300 ms of slack. */
export const AMBIENT_BUDGET_MS = 1500

/**
 * The manifest's `ambient_first_render` from the recorder's record and the page's own numbers.
 * `afterFirstCardMs` is the mount minus the first game card (about when renderAll painted the schedule,
 * the instant the 1200 ms timer starts from, give or take the schedule's own render), so it isolates the
 * timer from the page's boot time. Null whenever either end is unobserved: a number is never guessed.
 * @param {{skeletonSeenAt:?number, mountedAt:?number, firstCardAt:?number}|null} rec
 * @param {{loadEventEnd?:?number, viewportWidth?:?number, panelDisplay?:?string}} [page]
 */
export function ambientFirstRender (rec, page = {}) {
  const r = rec || { skeletonSeenAt: null, mountedAt: null, firstCardAt: null }
  const after = r.mountedAt != null && r.firstCardAt != null ? r.mountedAt - r.firstCardAt : null
  return {
    recorded: !!rec,
    mounted_ms: r.mountedAt ?? null,
    skeleton_seen_ms: r.skeletonSeenAt ?? null,
    first_card_ms: r.firstCardAt ?? null,
    after_first_card_ms: after,
    budget_ms: AMBIENT_BUDGET_MS,
    within_budget_of_first_card: after === null ? null : after <= AMBIENT_BUDGET_MS,
    load_event_end_ms: page.loadEventEnd ?? null,
    viewport_width: page.viewportWidth ?? null,
    panel_display: page.panelDisplay ?? null,
    note: 'ms since the last document\'s navigation start (the page reloads itself once); the mount is the first renderAmbientPanel call, observable at any width; at 1440 px the panel is hidden by CSS, so this is not a visual paint',
  }
}

/**
 * The key -> section label map, from the served page's `V2_SECTION_LABEL = {...}`.
 * Null when the declaration is absent or yields nothing, so the probe reports
 * UNJUDGEABLE instead of guessing.
 */
export function parseSectionLabels (html) {
  const m = /V2_SECTION_LABEL\s*=\s*\{([^}]*)\}/.exec(html)
  if (!m) return null
  const out = {}
  for (const [, k, v] of m[1].matchAll(/([A-Za-z0-9_]+)\s*:\s*["']([^"']+)["']/g)) out[k] = v
  return Object.keys(out).length ? out : null
}

const failing = judged => judged.some(j => j.verdict === 'FAIL' || j.verdict === 'UNJUDGEABLE')

const NAV_ERROR = /Execution context was destroyed/

/**
 * Run one browser read; if the page navigated underneath it (Playwright:
 * "Execution context was destroyed, most likely because of a navigation"), wait
 * for the new document with `settle` and read again, at most `tries` attempts in
 * all. Any other error is thrown at once, and so is the navigation error of the
 * last attempt, so a page that never stops navigating fails loudly instead of
 * being read as empty. Run 47014588570 (2026-12-03) died on the probe's first
 * in-page read, right after `goto(..., 'domcontentloaded')`, before it had
 * judged anything. Exported so the self-test runs the real function.
 * @param {() => Promise<any>} read
 * @param {() => Promise<any>} settle
 * @param {number} [tries]
 */
export async function readAcrossNavigation (read, settle, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try { return await read() } catch (e) {
      if (attempt >= tries || !NAV_ERROR.test(String(e?.message))) throw e
      await settle()
    }
  }
}

async function selfTest () {
  const cases = [
    [{ scoresToday: 12, unknownDay: 0 }, 12, 'NHL', 'PASS', 'games today and cards'],
    [{ scoresToday: 12, unknownDay: 0 }, 0, 'NHL', 'FAIL', 'the 2026-10-24 defect: 12 games and no cards'],
    [{ scoresToday: 0, unknownDay: 0 }, 0, 'NHL', 'NO GAMES TODAY', 'nothing to judge'],
    [{ scoresToday: 0, unknownDay: 5 }, 0, 'NHL', 'UNJUDGEABLE', 'days unreadable is not "no games"'],
    [{ scoresToday: 12, unknownDay: 0 }, 12, null, 'UNJUDGEABLE', 'a key with no section label is not a FAIL'],
    [{ scoresToday: 3, unknownDay: 2 }, 0, 'MLS Soccer', 'FAIL', 'a readable game today and no cards fails whatever else is unreadable'],
  ]
  let bad = 0
  for (const [s, cards, label, want, why] of cases) {
    const got = verdictFor(s, cards, label)
    const ok = got === want
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${want.padEnd(15)} got ${got}  (${why})`)
  }
  const exits = [
    [[{ verdict: 'PASS' }, { verdict: 'NO GAMES TODAY' }], false],
    [[{ verdict: 'PASS' }, { verdict: 'FAIL' }], true],
    [[{ verdict: 'UNJUDGEABLE' }], true],
  ]
  for (const [j, want] of exits) {
    const ok = failing(j) === want
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  exit ${want ? 'red' : 'green'} for ${j.map(x => x.verdict).join(', ')}`)
  }
  // The parse, on a snippet of the real declaration (served 2026-10-24) and on
  // two shapes that must yield null rather than a guess.
  const real = 'const V2_SECTION_LABEL = {\n  nba: "NBA", nhl: "NHL", wnba: "WNBA", nfl: "NFL", cfb: "College Football",\n  mls: "MLS Soccer", epl: "Premier League", ucl: "UEFA Champions League",\n};\nreturn V2_SECTION_LABEL[sportKey]'
  const parsed = parseSectionLabels(real)
  const parseCases = [
    [parsed?.nhl === 'NHL' && parsed?.nba === 'NBA' && parsed?.cfb === 'College Football' && Object.keys(parsed).length === 8, 'the real declaration parses to 8 keys'],
    [parseSectionLabels('<html>no map here</html>') === null, 'no declaration -> null'],
    [parseSectionLabels('const V2_SECTION_LABEL = {};') === null, 'an empty map -> null'],
    [parseSectionLabels('V2_SECTION_LABEL[sportKey]') === null, 'a use without a declaration -> null'],
    [(() => { const r = parseSectionLabels('x = V2_SECTION_LABEL[k] || { a: "b" }; const V2_SECTION_LABEL = { nba: "NBA" };')
              return r && Object.keys(r).join() === 'nba' })(), 'a use before the declaration does not shadow it'],
  ]
  for (const [ok, why] of parseCases) {
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${why}`)
  }
  // The read helper: a navigation under a read is waited out and the read made again; nothing else is retried.
  const navErr = () => new Error('page.evaluate: Execution context was destroyed, most likely because of a navigation')
  const helperCases = []
  {
    let reads = 0, settles = 0
    let v = null
    try { v = await readAcrossNavigation(async () => { if (++reads <= 2) throw navErr(); return 'read' }, async () => { settles++ }) } catch (_) { /* v stays null: the case below reports it */ }
    helperCases.push([v === 'read' && reads === 3 && settles === 2, 'two navigations under the read are waited out, the third read returns'])
  }
  {
    let reads = 0, settles = 0, thrown = null
    try { await readAcrossNavigation(async () => { reads++; throw new Error('page.evaluate: ReferenceError: x is not defined') }, async () => { settles++ }) } catch (e) { thrown = e }
    helperCases.push([thrown && /ReferenceError/.test(thrown.message) && reads === 1 && settles === 0, 'any other error is thrown at once, not retried'])
  }
  {
    let reads = 0, settles = 0, thrown = null
    try { await readAcrossNavigation(async () => { reads++; throw navErr() }, async () => { settles++ }) } catch (e) { thrown = e }
    helperCases.push([thrown && NAV_ERROR.test(thrown.message) && reads === 3 && settles === 2, 'a page that never stops navigating fails after 3 reads with the navigation error'])
  }
  for (const [ok, why] of helperCases) {
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${why}`)
  }
  // The first-render summary: derived numbers, and null (never a guess) wherever an end is unobserved.
  const af = (rec, pg) => ambientFirstRender(rec, pg)
  const paintCases = [
    [(() => { const r = af({ skeletonSeenAt: 120, mountedAt: 2100, firstCardAt: 900 }, { loadEventEnd: 800, viewportWidth: 1440, panelDisplay: 'none' }); return r.after_first_card_ms === 1200 && r.within_budget_of_first_card === true && r.mounted_ms === 2100 && r.viewport_width === 1440 })(), 'a mount 1200 ms after the first card is inside the 1500 ms budget'],
    [(() => { const r = af({ skeletonSeenAt: 120, mountedAt: 5200, firstCardAt: 900 }); return r.after_first_card_ms === 4300 && r.within_budget_of_first_card === false })(), 'a mount 4300 ms after the first card (the panel waiting on the brief) is outside it'],
    [(() => { const r = af({ skeletonSeenAt: 120, mountedAt: 2400, firstCardAt: 900 }); return r.after_first_card_ms === 1500 && r.within_budget_of_first_card === true })(), 'exactly the budget is inside it'],
    [(() => { const r = af({ skeletonSeenAt: 120, mountedAt: null, firstCardAt: 900 }); return r.after_first_card_ms === null && r.within_budget_of_first_card === null && r.mounted_ms === null })(), 'a panel that never mounted has no number and no verdict, not zero'],
    [(() => { const r = af({ skeletonSeenAt: 120, mountedAt: 2100, firstCardAt: null }); return r.after_first_card_ms === null && r.within_budget_of_first_card === null })(), 'a mount with no card seen has no derived number'],
    [(() => { const r = af(null); return r.recorded === false && r.mounted_ms === null && r.after_first_card_ms === null })(), 'a page with no recorder at all reports recorded:false'],
  ]
  for (const [ok, why] of paintCases) {
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${why}`)
  }
  // The recorder itself, once, in a real browser, against a fixture that mounts like the client does: a skeleton in the
  // served HTML, a game card at 300 ms, then at 900 ms `_solidMounted = true`, a child added, the skeleton removed.
  const fixture = `<!doctype html><html><body><aside id="ambient-panel"><div class="ambient-skeleton"></div></aside><script>
    setTimeout(() => { const d = document.createElement('div'); d.className = 'game-card'; d.setAttribute('data-sport', 'NBA'); document.body.appendChild(d) }, 300)
    setTimeout(() => { const p = document.getElementById('ambient-panel'); p.appendChild(document.createElement('section')); p._solidMounted = true; p.querySelector('.ambient-skeleton').remove() }, 900)
  </script></body></html>`
  const fixtureNoMount = fixture.replace(/setTimeout\(\(\) => \{ const p[\s\S]*?\}, 900\)/, '')
  const record = async html => {
    const { chromium } = await import('playwright')
    const b = await chromium.launch()
    try {
      const ctx = await b.newContext()
      await ctx.addInitScript(PAINT_INIT_SCRIPT)
      const pg = await ctx.newPage()
      await pg.route('https://fixture.test/', route => route.fulfill({ contentType: 'text/html', body: html }))
      await pg.goto('https://fixture.test/', { waitUntil: 'load' })
      await pg.waitForTimeout(1600)
      return await pg.evaluate(() => window.__fieldPaint)
    } finally { await b.close() }
  }
  const mounted = await record(fixture)
  const unmounted = await record(fixtureNoMount)
  const browserCases = [
    [mounted && mounted.skeletonSeenAt !== null && mounted.skeletonSeenAt < 300, 'recorder: the skeleton in the served HTML is seen before the first card'],
    [mounted && mounted.firstCardAt >= 250 && mounted.firstCardAt <= 800, 'recorder: the first game card is stamped near its 300 ms insertion'],
    [mounted && mounted.mountedAt >= 850 && mounted.mountedAt <= 1500, 'recorder: the mount is stamped near the 900 ms removal of the skeleton'],
    [mounted && mounted.mountedAt - mounted.firstCardAt >= 450 && mounted.mountedAt - mounted.firstCardAt <= 950, 'recorder: the gap between card and mount is about the 600 ms the fixture waited'],
    [unmounted && unmounted.skeletonSeenAt !== null && unmounted.mountedAt === null, 'recorder: a panel whose skeleton is never removed is seen but never reported mounted'],
  ]
  for (const [ok, why] of browserCases) {
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${why}`)
  }
  const total = cases.length + exits.length + parseCases.length + helperCases.length + paintCases.length + browserCases.length
  console.log(`\nself-test: ${total - bad}/${total}`)
  process.exit(bad ? 1 : 0)
}

// Everything below runs the probe, so it runs only when this file is the
// program. Importing it (verdictFor is exported) must not open a browser:
// check:import-purity found it doing exactly that (verify 40116546191).
if (isMain(import.meta.url)) {
if (process.argv.includes('--self-test')) await selfTest()

const { chromium } = await import('playwright')
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(PAINT_INIT_SCRIPT)
const page = await context.newPage()
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
// Every main-frame navigation, with the ms since the probe started: the manifest says what moved the page under a read.
const navigations = []
const tStart = Date.now()
page.on('framenavigated', f => { if (f === page.mainFrame()) navigations.push({ ms: Date.now() - tStart, url: f.url().replace(/\?.*$/, '') }) })
const settle = () => page.waitForLoadState('domcontentloaded')
await page.goto(FIELD_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })

const read = () => page.evaluate(() => {
  const cards = {}
  document.querySelectorAll('.game-card[data-sport]').forEach(e => {
    const s = e.getAttribute('data-sport'); cards[s] = (cards[s] || 0) + 1
  })
  const todayIso = (typeof TODAY_ISO !== 'undefined' && TODAY_ISO) || window.TODAY_ISO || null
  const etDay = iso => {
    const t = Date.parse(iso || '')
    return Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t)) : null
  }
  const scores = {}
  for (const v of Object.values(window.espnScores || {})) {
    const k = (v && v._sport) || '?'
    const day = v && etDay(v.start_time)
    const today = day && todayIso ? day === todayIso : null
    scores[k] = scores[k] || { all: 0, scoresToday: 0, unknownDay: 0 }
    scores[k].all++
    if (today === true) scores[k].scoresToday++
    else if (today === null) scores[k].unknownDay++
  }
  const chips = [...document.querySelectorAll('.chip, .filter-chip, [data-filter]')]
    .map(c => c.textContent.trim()).filter(Boolean).slice(0, 60)
  const nav = performance.getEntriesByType('navigation')[0]
  const panel = document.getElementById('ambient-panel')
  return { cards, scores, chips, sw: window.SW_VERSION || null, today: todayIso,
           paint: window.__fieldPaint || null, loadEventEnd: nav ? Math.round(nav.loadEventEnd) : null,
           viewportWidth: window.innerWidth, panelDisplay: panel ? getComputedStyle(panel).display : null }
})

const labels = parseSectionLabels(await readAcrossNavigation(() => page.evaluate(() => fetch(location.origin + '/').then(r => r.text())), settle))

// The client injects sections after its first V2 poll. Sample until the per-sport
// card counts are equal three times in a row, or 90 s pass.
const samples = []
let last = '', same = 0, state = null
const t0 = Date.now()
while (Date.now() - t0 < 90000) {
  await page.waitForTimeout(5000)
  state = await readAcrossNavigation(read, settle)
  const key = JSON.stringify(state.cards)
  samples.push({ t: Math.round((Date.now() - t0) / 1000), cards: state.cards })
  same = key === last ? same + 1 : 0
  last = key
  if (same >= 2) break
}

const judged = WATCH.map(k => {
  const s = state.scores[k] || { all: 0, scoresToday: 0, unknownDay: 0 }
  const label = labels?.[k] ?? null
  const cards = label ? (state.cards[label] || 0) : 0
  return { key: k, label, scoresToday: s.scoresToday, scoresAll: s.all, unknownDay: s.unknownDay, cards,
           verdict: verdictFor(s, cards, label) }
})

fs.mkdirSync(OUT, { recursive: true })
const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const shot = `${OUT}/client-sections-probe-${ts}.png`
try { await page.screenshot({ path: shot, fullPage: false, timeout: 10000 }) } catch (_) { /* recorded as null below */ }
const manifest = {
  probed_at: new Date().toISOString(), url: FIELD_URL, sw_version: state.sw, today_iso: state.today,
  judged, cards_by_sport: state.cards, espn_scores_by_sport: state.scores, section_labels_read: !!labels,
  chips: state.chips, settle_samples: samples, navigations, console_errors: errors.slice(0, 20),
  ambient_first_render: ambientFirstRender(state.paint, state),
  screenshot: fs.existsSync(shot) ? shot : null,
  coverage: `judged ${judged.filter(j => j.verdict === 'PASS' || j.verdict === 'FAIL').length} of ${judged.length} watched sports (${WATCH.join(', ')}); a sport with no games today in espnScores is not judged; one whose games' days or section label cannot be read fails`,
}
fs.writeFileSync(`${OUT}/client-sections-probe-manifest-${ts}.json`, JSON.stringify(manifest, null, 2))
fs.writeFileSync(`${OUT}/client-sections-probe-manifest-latest.json`, JSON.stringify(manifest, null, 2))
for (const j of judged) console.log(`${j.verdict.padEnd(15)} ${j.key} (${j.label ?? 'no label'}): ${j.cards} cards, ${j.scoresToday} games today in espnScores`)
console.log(manifest.coverage)
const afr = manifest.ambient_first_render
console.log(`ambient panel first render: mounted ${afr.mounted_ms ?? 'never seen'} ms, first card ${afr.first_card_ms ?? 'never seen'} ms, ${afr.after_first_card_ms === null ? 'no gap' : `${afr.after_first_card_ms} ms after the first card (budget ${afr.budget_ms} ms: ${afr.within_budget_of_first_card ? 'inside' : 'OUTSIDE'})`} (report only)`)
await browser.close()
process.exit(failing(judged) || !state.today ? 1 : 0)
}
