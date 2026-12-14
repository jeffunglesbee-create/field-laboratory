// Night Owl College Football read: break a COPY of scripts/night-owl-cfb-read.mjs one way at a time and
// require the copy's own --self-test to go red. Written 2026-12-14 for
// outbox/cc-session-2026-12-14-night-owl-cfb-read-lab.md. A record, wired into no workflow.
//
// Run from anywhere: node outbox/night-owl-cfb-read-file-mutants-2026-12-14.mjs
// It reads scripts/ and writes only to a temporary directory it removes. About a minute.
//
// Two rules the harness holds itself to (CLAUDE.md Rule 90's corollary):
//   1. The unmutated copy must pass first. If it does not, every mutant would read "red" for the wrong
//      reason, so the harness stops there with exit 1 and reports nothing about the mutants.
//   2. Each anchor must occur exactly once. NOT APPLIED is a failure, never a pass.
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync, rmSync, realpathSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../scripts/', import.meta.url))
const src = readFileSync(join(root, 'night-owl-cfb-read.mjs'), 'utf8')

// [what is broken, text that must occur exactly once, its replacement]
const MUTANTS = [
  ['the door lets a second statement through', "&& !sql.includes(';')", ''],
  ['the door lets a non-SELECT through', '/^\\s*SELECT\\b/i.test(sql) && ', ''],
  ['the door lets everything through', "(sql) => typeof sql === 'string' && /^\\s*SELECT\\b/i.test(sql) && !sql.includes(';')", '() => true'],
  ['the floor moves from 3 to 2', 'export const FLOOR_N = 3', 'export const FLOOR_N = 2'],
  ['the verdict floor is off by one', 'if (n < floor) return', 'if (n < floor - 1) return'],
  ['the verdict ignores clean sheet', 'num(a.xg) > 0 || num(a.clean_sheet) > 0', 'num(a.xg) > 0'],
  ['no secret is sent', "'X-FIELD-Relay': secret,", "'X-FIELD-Relay': '',"],
  ['the secret is no longer redacted', "const redact = (s, secret) => (secret ? String(s).split(secret).join('***') : String(s))", 'const redact = (s) => String(s)'],
  ['the label-stored control cannot fail', 'ok: cfbAll > 0,', 'ok: true,'],
  ['the positive control wants 0 old briefs', 'export const CONTROL_FLOOR_N = 20', 'export const CONTROL_FLOOR_N = 0'],
  ['the window-vs-labels control compares with <=', 'ok: num(a?.n) === cfbWindow', 'ok: num(a?.n) <= cfbWindow'],
  ['a failed control no longer blocks the verdict', "problems.length ? `NOT ESTABLISHED: ${problems.map(p => p.code).join(', ')}` : verdictOf(a)", 'verdictOf(a)'],
  ['brief_text becomes an allowed result key', "export const ALLOWED_KEYS = [\n  'sport',", "export const ALLOWED_KEYS = [\n  'brief_text', 'sport',"],
]

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cfbmut-')))
let caught = 0
let bad = 0
try {
  copyFileSync(join(root, 'checks.mjs'), join(dir, 'checks.mjs'))
  const selfTest = (text) => {
    writeFileSync(join(dir, 'night-owl-cfb-read.mjs'), text)
    return spawnSync('node', ['--no-warnings', join(dir, 'night-owl-cfb-read.mjs'), '--self-test'], { encoding: 'utf8' })
  }
  const base = selfTest(src)
  if (base.status !== 0) {
    console.log(`STOP  the unmutated copy FAILS its own self-test (status ${base.status}); no mutant was run`)
    process.exitCode = 1
  } else {
    console.log('positive control: the unmutated copy passes')
    for (const [why, find, repl] of MUTANTS) {
      const parts = src.split(find)
      if (parts.length !== 2) {
        bad++
        console.log(`NOT APPLIED  ${why}: anchor found ${parts.length - 1} times`)
        continue
      }
      const r = selfTest(parts.join(repl))
      const red = (r.stdout.match(/^FAIL  .*/gm) ?? []).map(l => l.slice(6, 80))
      if (r.status !== 0 && red.length) {
        caught++
        console.log(`caught       ${why}  [${red.length} check(s) red: ${red[0]}${red.length > 1 ? ' …' : ''}]`)
      } else {
        bad++
        console.log(`NOT CAUGHT   ${why}  (status ${r.status}, red checks ${red.length})`)
      }
    }
    console.log(`${caught} of ${MUTANTS.length} file mutants caught; ${bad} not caught or not applied`)
    process.exitCode = bad === 0 && caught === MUTANTS.length ? 0 : 1
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
