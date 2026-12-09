#!/usr/bin/env node
// RULE 90 HARNESS for the three ceilings lowered on 2026-12-09 in jubilant-bassoon's docs/chrome-inventory.txt
// (Task 10 of docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md):
//
//   decorative-emoji 9 -> 4     decorative-emoji-labelled 5 -> 0     glyph-singleton 5 -> 0
//
// "An assertion is not trusted until it has failed on purpose." The five captioned singleton glyphs were deleted
// from the page and the three ceilings were lowered to what is left. That a lowered number passes on the tree
// that lowered it proves nothing; what matters is whether bringing a glyph BACK turns the check red, on the lines
// it should and on no others. Each row below puts one thing back (or adds one) in a COPY of the client's
// index.html and runs the client's own scripts/check-chrome-inventory.mjs against the copy.
//
// THE RED SETS WERE WRITTEN BEFORE THE FIRST RUN. A row is AS DECLARED only when the set of FAIL lines equals its
// declared set exactly (extra or missing lines are a failure of the row, not "welcome": the point of M7 and M9 is
// that a line must stay GREEN where the row says it does). Every anchor must occur exactly once in the text it is
// applied to and the replacement must change the text; otherwise the run ABORTS ("NOT CAUGHT" with no mutation
// applied would be worse than no test: Rule 90, corollary). The control row (C0) is the unmutated copy and must be
// green on every line.
//
// AFTER THE FIRST RUN (kept as chrome-inventory-ceiling-mutation-first-run-2026-12-09.txt, harness sha256
// 56b57e4a22bf3c37): 9 of 10 rows as declared. M9 was not, and the fault was the declaration, not the check: a new
// uncaptioned glyph with no aria-hidden is its own accessible name, which is what the `emoji-announced` line counts
// (3 of 2), and that line was left out of the declared set. M9's set was amended to include it. Nothing else in the
// harness changed, and no ceiling was touched: on M9 the labelled and singleton lines stayed green, which is what
// the row exists to show.
//
// WHAT THIS DOES NOT COVER (Rule 91): nine mutants of three lines, at one moment, on the tree named by the four
// sha256 values it prints. It does not test the other eleven lines of the inventory, the scanner (that is
// chrome-inventory-lexer-mutation-2026-12-08.mjs, 52 mutants), or the deploy gate that runs the check.
//
// usage: node chrome-inventory-ceiling-mutation-2026-12-09.mjs [--client DIR] [--out FILE]

import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
const outFile = opt('--out', null)

const FILES = ['index.html', 'docs/chrome-inventory.txt', 'scripts/check-chrome-inventory.mjs', 'scripts/lib/js-comments.mjs']
const sha = f => createHash('sha256').update(readFileSync(join(client, f))).digest('hex').slice(0, 16)

// The five sites as they read AFTER the deletion (the anchors) and as they read BEFORE it (the replacements).
const SITE = {
  cross:  { find: "showShareToast('No time data for this game')",
            put:  "showShareToast('\\u274c No time data for this game')" },
  bolt:   { find: '<div class="mlb-header">${liveGames.length} Live</div>',
            put:  '<div class="mlb-header">\\u26a1 ${liveGames.length} Live</div>' },
  lens:   { find: "scoutEl.textContent='Scout\\u2019s Pick: '+",
            put:  "scoutEl.textContent='\\uD83D\\uDD0D Scout\\u2019s Pick: '+" },
  tick:   { find: "showShareToast('.ics downloaded \\u2014 open to add to calendar')",
            put:  "showShareToast('\\u2705 .ics downloaded \\u2014 open to add to calendar')" },
  mute:   { find: "chips.push({ label: 'MUTED', cls: 'mute' })",
            put:  "chips.push({ label: '\\uD83D\\uDD07 MUTED', cls: 'mute' })" },
}
const back = k => ({ find: SITE[k].find, put: SITE[k].put })

const THREE = ['decorative-emoji', 'decorative-emoji-labelled', 'glyph-singleton']
const ROWS = [
  { id: 'C0', what: 'control: the unmutated copy', edits: [], red: [] },
  { id: 'M1', what: 'the cross mark is put back in the no-start-time toast', edits: [back('cross')], red: THREE },
  { id: 'M2', what: 'the lightning bolt is put back in the mobile live bar header', edits: [back('bolt')], red: THREE },
  { id: 'M3', what: 'the magnifier is put back in the Scout\'s Pick note', edits: [back('lens')], red: THREE },
  { id: 'M4', what: 'the check mark is put back in the .ics toast', edits: [back('tick')], red: THREE },
  { id: 'M5', what: 'the muted speaker is put back in the MUTED chip', edits: [back('mute')], red: THREE },
  { id: 'M6', what: 'all five are put back (the page as it was before 2026-12-09: 9, 5, 5)',
    edits: ['cross', 'bolt', 'lens', 'tick', 'mute'].map(back), red: THREE },
  { id: 'M7', what: 'the cross mark is used TWICE (put back, and added to the .ics toast): no longer a singleton',
    edits: [back('cross'), { find: SITE.tick.find, put: "showShareToast('\\u274c .ics downloaded \\u2014 open to add to calendar')" }],
    red: ['decorative-emoji', 'decorative-emoji-labelled'] },
  { id: 'M8', what: 'a NEW captioned glyph (not one of the five) is added once, in the live bar header',
    edits: [{ find: SITE.bolt.find, put: '<div class="mlb-header">\\u{1F3AF} ${liveGames.length} Live</div>' }], red: THREE },
  { id: 'M9', what: 'a NEW uncaptioned glyph is added beside the two that already live in dramaTierMark: the labelled and singleton lines must stay green',
    edits: [{ find: "tier === 'warm' ? '●' : ''", put: "tier === 'warm' ? '\\u{1F3AF}' : ''" }],
    red: ['decorative-emoji', 'decorative-emoji-alone', 'emoji-announced'] },
]

const count = (s, sub) => { let n = 0, i = 0; while ((i = s.indexOf(sub, i)) >= 0) { n++; i += sub.length } return n }
const out = []
const log = s => { out.push(s); console.log(s) }

const real = realpathSync(tmpdir())
const tmp = mkdtempSync(join(real, 'cic-'))
let aborted = null
try {
  mkdirSync(join(tmp, 'docs'), { recursive: true }); mkdirSync(join(tmp, 'scripts/lib'), { recursive: true })
  for (const f of FILES.filter(f => f !== 'index.html')) cpSync(join(client, f), join(tmp, f))
  cpSync(join(client, 'src'), join(tmp, 'src'), { recursive: true, filter: p => !/[\\/]src[\\/]legacy([\\/]|$)/.test(p) && !/node_modules/.test(p) })
  const base = readFileSync(join(client, 'index.html'), 'utf8')

  log(`client ${client}`)
  for (const f of FILES) log(`sha256 ${sha(f)}  ${f}`)
  log(`copy dir ${tmp}`)

  const run = html => {
    writeFileSync(join(tmp, 'index.html'), html)
    const r = spawnSync(process.execPath, ['scripts/check-chrome-inventory.mjs'], { cwd: tmp, encoding: 'utf8', timeout: 120000 })
    const text = (r.stdout || '') + (r.stderr || '')
    const fails = [...text.matchAll(/^\s*FAIL\s+([a-z][a-z-]+)\s+(\d+)\s+— declared at most (\d+)/gm)].map(m => ({ name: m[1], n: +m[2], max: +m[3] }))
    return { status: r.status, text, fails }
  }

  let okRows = 0
  for (const row of ROWS) {
    let html = base
    for (const e of row.edits) {
      const n = count(html, e.find)
      if (n !== 1) { aborted = `${row.id}: anchor occurs ${n} times, not once: ${e.find}`; throw new Error(aborted) }
      const next = html.replace(e.find, () => e.put)
      if (next === html) { aborted = `${row.id}: replacement changed nothing`; throw new Error(aborted) }
      html = next
    }
    const r = run(html)
    const got = r.fails.map(f => f.name).sort(), want = [...row.red].sort()
    const asDeclared = JSON.stringify(got) === JSON.stringify(want) && (want.length ? r.status === 1 : r.status === 0)
    if (asDeclared) okRows++
    const reading = r.fails.map(f => `${f.name} ${f.n} of ${f.max}`).join('; ')
    log(`${asDeclared ? 'AS DECLARED' : 'NOT AS DECLARED'}  ${row.id}  exit ${r.status}  red [${got.join(', ')}]  declared [${want.join(', ')}]${reading ? '  readings: ' + reading : ''}  — ${row.what}`)
    if (!asDeclared) log(r.text.split('\n').filter(l => /FAIL|ok /.test(l)).join('\n'))
  }
  log(`RESULT  ${okRows} of ${ROWS.length} rows as declared (1 control + ${ROWS.length - 1} mutants); anchors unique and applied in every row; coverage: 9 mutants of 3 inventory lines, one moment, the four files above`)
  if (okRows !== ROWS.length) process.exitCode = 1
} catch (e) {
  log(`ABORT  ${aborted || e.message}`)
  process.exitCode = 2
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
if (outFile) writeFileSync(outFile, out.join('\n') + '\n')
