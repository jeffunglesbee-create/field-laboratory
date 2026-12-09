#!/usr/bin/env node
// Rule 90 for .github/workflows/served-page-names.yml: the step's own `run:` block is cut out of the workflow file and run against designed pages served by a local HTTP server,
// then mutated, each mutant of a COPY of the block run against the same cases. Written 2026-12-09 BEFORE its first run; the verdicts and flip sets below are the declaration.
//
//   node outbox/served-page-names-test-2026-12-09.mjs --post P --pre Q --ctrl C --ctrl0 D      (from the laboratory root; needs bash, curl and node)
//
// The four fixtures are the real artifacts, so a case reads real page text, and are named by hash and size in the output:
//   --post   the deploy artifact of the RETIRE commit a8ad9a8b: `git worktree add W a8ad9a8b`, node_modules linked in, `node scripts/build-bundle.mjs`, `node scripts/strip-comments.js index.html`,
//            W/index.deploy.html. That is the file .github/workflows/deploy-gate.yml uploads after `mv index.deploy.html index.html`.
//   --pre    the same two steps at the parent 7e392f7c: the page the deploy would have served BEFORE the retire.
//   --ctrl   `git show 7e392f7c:index.html`, the positive control's shape (a source file, as the workflow's control URL serves it).
//   --ctrl0  `git show a8ad9a8b:index.html`, a source file that holds none of the names: a control that cannot see them.
//
// DECLARED CASES (id: what; the verdict the block must print; a substring one FAIL line must hold). C1 is the only PASS.
//   C1  post page, ctrl control, min SW 2026-12-09c                          PASS
//   C2  pre page (names still served), ctrl control                          FAIL  "the served page names 35 of the eight"
//   C3  post page, ctrl0 control (the count cannot see the names)            FAIL  "the control counted 0"
//   C4  served URL unreachable (a closed port)                               FAIL  "answered HTTP 000"
//   C5  served URL answers 404 with a short body                             FAIL  "answered HTTP 404"
//   C6  a short page that has the title and a SW_VERSION and no names        FAIL  "under half"
//   C7  post page with its <title>FIELD line altered                         FAIL  "no <title>FIELD line"
//   C8  post page with its SW_VERSION text altered                           FAIL  "no SW_VERSION in the served page"
//   C9  post page with SW_VERSION 2026-12-09b (older than the minimum)       FAIL  "is older than"
//   C10 post page, min SW 2026-12-10a (the minimum is later than the page)   FAIL  "is older than"
//   C11 post page plus ONE occurrence of homeStintPM                         FAIL  "the served page names 1 of the eight"
//   C12 post page body, served with HTTP 404                                 FAIL  "answered HTTP 404"
//   C13 post page, ctrl body served with HTTP 404 as the control             FAIL  "the control answered HTTP 404"
//   C14 post page plus one lowercase homeoncourt (not one of the eight)      PASS  and "wider spelling, not judged: ... 1" (the case-sensitive boundary, pinned on purpose)
//
// DECLARED MUTANTS (id: the edit to the block; the cases whose verdict flips from their declared one).
//   M1  the control-must-count check removed                                 flips C3
//   M2  the served-must-be-zero check removed                                flips C2, C11
//   M3  the served HTTP-status check removed                                 flips C12 (AMENDED after the first run, see below: also C4 and C5)
//   M4  the title check removed                                              flips C7
//   M5  the SW_VERSION-present check removed                                 flips C8
//   M6  the version comparison reversed (sort -r)                            flips C9, C10
//   M7  the size check removed                                               flips C6
//   M10 the served count read from the control file                          flips C1, C14 (AMENDED after the first run, see below: also C2 and C11)
//   M11 the size check inverted                                              flips C1, C6, C14
//   M12 the control HTTP-status check removed                                flips C13
//
// AMENDED 2026-12-09 after the first run, which is kept in outbox/served-page-names-test-first-run-2026-12-09.txt (8 of 10 mutants as declared, exit 1). M3 was observed to flip C4, C5 and C12 and M10 to
// flip C1, C2, C11 and C14. Both declarations above were written from the block's VERDICTS, and this harness counts a case as flipped when its verdict differs from the declared one OR the declared reason
// line is no longer printed. Under M3, C4 (a closed port) and C5 (a short 404 body) still print FAIL, by the title and SW_VERSION checks, but no longer say "answered HTTP"; under M10, C2 and C11 still
// print FAIL but with the control's count, 43, in place of 35 and 1. The block was not wrong in either case; the declaration was. The stricter rule is the one kept: a mutant that makes a case fail for
// a reason other than the declared one has changed what the block is able to say. The harness's output now names each flip as `verdict` or `reason`. The added cases and their kinds: M3 C4 C5 (reason),
// M10 C2 C11 (reason). Re-run after this edit; that run is the committed one.
//
// ABORTS (exit 3) unless the unmutated block reproduces every declared verdict first, each anchor occurs exactly once in the block and changes its text, and the printed totals of the fixtures
// equal an independent count made here in JavaScript. Prints its coverage.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const WF = '.github/workflows/served-page-names.yml'
const abort = (m) => { console.error(`ABORT: ${m}`); process.exit(3) }
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null }
const files = { post: arg('--post'), pre: arg('--pre'), ctrl: arg('--ctrl'), ctrl0: arg('--ctrl0') }
for (const [k, v] of Object.entries(files)) if (!v || !fs.existsSync(v)) abort(`--${k} is not a file: ${v}`)
const NAMES = ['buildNBAOncourtContext', 'homeOncourt', 'awayOncourt', 'homeStintPM', 'awayStintPM', 'homeStintNet', 'awayStintNet', 'stintLabel']
const NAMES_RE = new RegExp(NAMES.join('|'), 'g')
const jsCount = (buf) => (buf.toString('latin1').match(NAMES_RE) || []).length

// ---- the step's own run: block
const lines = fs.readFileSync(WF, 'utf8').split('\n')
const heads = lines.flatMap((l, i) => (l === '      - name: Count the eight names on the served page, with the controls beside it' ? [i] : []))
if (heads.length !== 1) abort(`the step heading occurs ${heads.length} times in ${WF}`)
const runAt = lines.findIndex((l, i) => i > heads[0] && l === '        run: |')
if (runAt < 0) abort('no `run: |` after the step heading')
const body = []
for (let i = runAt + 1; i < lines.length; i++) { const l = lines[i]; if (l.trim() !== '' && !l.startsWith('          ')) break; body.push(l.startsWith('          ') ? l.slice(10) : l) }
const BLOCK = body.join('\n').replace(/\n+$/, '\n')
if (BLOCK.length < 500) abort(`the run block is only ${BLOCK.length} characters`)

// ---- fixtures
const read = (p) => fs.readFileSync(p)
const post = read(files.post), pre = read(files.pre), ctrl = read(files.ctrl), ctrl0 = read(files.ctrl0)
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16)
const swify = (b, from, to) => { const s = b.toString('latin1'); if (s.split(from).length !== 2) abort(`fixture edit anchor "${from}" occurs ${s.split(from).length - 1} times`); return Buffer.from(s.replace(from, to), 'latin1') }
const SW_RE = /SW_VERSION = "2026-12-09c"/
if (!SW_RE.test(post.toString('latin1'))) abort('the post fixture does not carry SW_VERSION = "2026-12-09c"')
const variants = {
  post, pre, ctrl, ctrl0,
  tiny: Buffer.from('<title>FIELD</title>\nconst SW_VERSION = "2026-12-09c";\n'),
  notitle: swify(post, '<title>FIELD', '<title>XIELD'),
  nosw: swify(post, 'SW_VERSION = "2026-12-09c"', 'SW_VERSIOX = "2026-12-09c"'),
  oldsw: swify(post, 'SW_VERSION = "2026-12-09c"', 'SW_VERSION = "2026-12-09b"'),
  onename: Buffer.concat([post, Buffer.from('\n// homeStintPM\n')]),
  lowercase: Buffer.concat([post, Buffer.from('\n// homeoncourt\n')]),
  small404: Buffer.from('not found'),
}
const expectCount = { post: 0, pre: jsCount(pre), ctrl: jsCount(ctrl), ctrl0: 0 }
if (expectCount.post !== 0 || expectCount.ctrl0 !== 0) abort(`the post or ctrl0 fixture names ${expectCount.post} / ${expectCount.ctrl0} of the eight`)
if (!(expectCount.pre > 0 && expectCount.ctrl > 0)) abort(`the pre or ctrl fixture names none of the eight (${expectCount.pre} / ${expectCount.ctrl})`)

// ---- a local server standing in for the Worker and for raw.githubusercontent.com
const routes = {
  '/post': [200, variants.post], '/pre': [200, variants.pre], '/ctrl': [200, variants.ctrl], '/ctrl0': [200, variants.ctrl0], '/tiny': [200, variants.tiny],
  '/notitle': [200, variants.notitle], '/nosw': [200, variants.nosw], '/oldsw': [200, variants.oldsw], '/onename': [200, variants.onename], '/lowercase': [200, variants.lowercase],
  '/missing': [404, variants.small404], '/post-as-404': [404, variants.post], '/ctrl-as-404': [404, variants.ctrl],
}
const server = http.createServer((q, r) => { const [code, b] = routes[q.url] || [404, variants.small404]; r.writeHead(code, { 'content-type': 'text/html' }); r.end(b) })
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${server.address().port}`

const CASES = [
  { id: 'C1', url: '/post', control: '/ctrl', min: '2026-12-09c', want: 'PASS' },
  { id: 'C2', url: '/pre', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: `the served page names ${expectCount.pre} of the eight` },
  { id: 'C3', url: '/post', control: '/ctrl0', min: '2026-12-09c', want: 'FAIL', has: 'the control counted 0' },
  { id: 'C4', url: 'http://127.0.0.1:1/', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'answered HTTP 000', abs: true },
  { id: 'C5', url: '/missing', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'answered HTTP 404' },
  { id: 'C6', url: '/tiny', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'under half' },
  { id: 'C7', url: '/notitle', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'no <title>FIELD line' },
  { id: 'C8', url: '/nosw', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'no SW_VERSION in the served page' },
  { id: 'C9', url: '/oldsw', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'is older than' },
  { id: 'C10', url: '/post', control: '/ctrl', min: '2026-12-10a', want: 'FAIL', has: 'is older than' },
  { id: 'C11', url: '/onename', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'the served page names 1 of the eight' },
  { id: 'C12', url: '/post-as-404', control: '/ctrl', min: '2026-12-09c', want: 'FAIL', has: 'answered HTTP 404' },
  { id: 'C13', url: '/post', control: '/ctrl-as-404', min: '2026-12-09c', want: 'FAIL', has: 'the control answered HTTP 404' },
  { id: 'C14', url: '/lowercase', control: '/ctrl', min: '2026-12-09c', want: 'PASS', has: 'wider spelling, not judged: \'oncourt\' or \'stint\' in any case, on the served page: 1' },
]
const MUTANTS = [
  { id: 'M1', what: 'the control-must-count check removed', from: '[ "$CONTROL" -gt 0 ] || bad "the control counted $CONTROL: this count cannot see the names, so 0 on the page would mean nothing"', to: 'true', flips: ['C3'] },
  { id: 'M2', what: 'the served-must-be-zero check removed', from: '[ "$SERVED" -eq 0 ] || bad "the served page names $SERVED of the eight"', to: 'true', flips: ['C2', 'C11'] },
  { id: 'M3', what: 'the served HTTP-status check removed', from: '[ "$CODE" = 200 ] || bad "the served page answered HTTP $CODE"', to: 'true', flips: ['C4', 'C5', 'C12'] },
  { id: 'M4', what: 'the title check removed', from: '[ "$TITLE" -ge 1 ] || bad "the served page has no <title>FIELD line, so it is not the app"', to: 'true', flips: ['C7'] },
  { id: 'M5', what: 'the SW_VERSION-present check removed', from: '[ -n "$SERVED_SW" ] || bad "no SW_VERSION in the served page, so it cannot be told from an older deploy"', to: 'true', flips: ['C8'] },
  { id: 'M6', what: 'the version comparison reversed', from: 'LC_ALL=C sort | head -1', to: 'LC_ALL=C sort -r | head -1', flips: ['C9', 'C10'] },
  { id: 'M7', what: 'the size check removed', from: '[ $((BYTES * 2)) -ge "$CBYTES" ] || bad "the served page is $BYTES bytes against a control of $CBYTES, under half: it was not read whole"', to: 'true', flips: ['C6'] },
  { id: 'M10', what: 'the served count read from the control file', from: 'SERVED=$(count "$NAMES" page.html)', to: 'SERVED=$(count "$NAMES" control.html)', flips: ['C1', 'C2', 'C11', 'C14'] },
  { id: 'M11', what: 'the size check inverted', from: '[ $((BYTES * 2)) -ge "$CBYTES" ] ||', to: '[ $((BYTES * 2)) -lt "$CBYTES" ] ||', flips: ['C1', 'C6', 'C14'] },
  { id: 'M12', what: 'the control HTTP-status check removed', from: '[ "$CCODE" = 200 ] || bad "the control answered HTTP $CCODE"', to: 'true', flips: ['C13'] },
]
for (const m of MUTANTS) { const n = BLOCK.split(m.from).length - 1; if (n !== 1) abort(`${m.id}: anchor occurs ${n} times in the block`); if (BLOCK.replace(m.from, () => m.to) === BLOCK) abort(`${m.id}: the edit changed nothing`) }
const known = new Set(CASES.map((c) => c.id)); for (const m of MUTANTS) for (const f of m.flips) if (!known.has(f)) abort(`${m.id} declares a flip on ${f}, which is no case`)

// ---- run one case against one block text
const run = (block, c) => new Promise((ok) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'spn-'))
  const env = { PATH: process.env.PATH, HOME: dir, LC_ALL: 'C', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1',
    URL: c.abs ? c.url : base + c.url, CONTROL_URL: base + c.control, MIN_SW: c.min }
  const p = spawn('bash', ['-c', block], { cwd: dir, env })
  let out = ''; p.stdout.on('data', (d) => { out += d }); p.stderr.on('data', (d) => { out += d })
  const t = setTimeout(() => p.kill('KILL'), 120000)
  p.on('close', (code) => { clearTimeout(t); fs.rmSync(dir, { recursive: true, force: true }); const m = /^RESULT: (PASS|FAIL)/m.exec(out); ok({ code, verdict: m ? m[1] : 'NONE', out }) })
})
const judged = async (block) => { const r = {}; for (const c of CASES) r[c.id] = await run(block, c); return r }
const asDeclared = (c, r) => r.verdict === c.want && (!c.has || r.out.includes(c.has)) && (c.want === 'PASS' ? r.code === 0 : r.code === 1)

console.log(`block: ${BLOCK.length} characters cut from ${WF}; sha256[0:16] ${sha(Buffer.from(BLOCK))}`)
for (const k of ['post', 'pre', 'ctrl', 'ctrl0']) console.log(`fixture ${k}: sha256[0:16] ${sha(variants[k])}, ${variants[k].length} bytes, names (independent JavaScript count) ${expectCount[k]}`)

// ---- the control: every case as declared, and the printed totals equal the independent count
const base0 = await judged(BLOCK)
let controlOk = true
for (const c of CASES) { const ok = asDeclared(c, base0[c.id]); if (!ok) { controlOk = false; console.log(`control ${c.id} NOT AS DECLARED: want ${c.want}${c.has ? ` with "${c.has}"` : ''}, got ${base0[c.id].verdict} exit ${base0[c.id].code}\n${base0[c.id].out.split('\n').map((l) => '      ' + l).join('\n')}`) } else console.log(`control ${c.id} ok  ${c.want}${c.has ? `  "${c.has}"` : ''}`) }
const tot = (r, k) => { const m = new RegExp(`TOTAL +served (\\d+)   control (\\d+)`).exec(r.out); return m ? Number(m[k]) : null }
const crossOk = tot(base0.C1, 1) === 0 && tot(base0.C1, 2) === expectCount.ctrl && tot(base0.C2, 1) === expectCount.pre
console.log(`cross-check: the block's printed totals (C1 served ${tot(base0.C1, 1)} / control ${tot(base0.C1, 2)}, C2 served ${tot(base0.C2, 1)}) ${crossOk ? 'equal' : 'DO NOT EQUAL'} the independent counts (0 / ${expectCount.ctrl} / ${expectCount.pre})`)
if (!controlOk || !crossOk) { server.close(); abort('the unmutated block does not reproduce its declaration') }

// ---- the mutants
let caught = 0
for (const m of MUTANTS) {
  const r = await judged(BLOCK.replace(m.from, () => m.to))
  const flipped = CASES.filter((c) => !asDeclared(c, r[c.id])).map((c) => c.id)
  const same = flipped.length === m.flips.length && m.flips.every((f) => flipped.includes(f))
  if (same) caught++
  const kinds = flipped.map((id) => `${id}(${r[id].verdict !== CASES.find((c) => c.id === id).want ? 'verdict' : 'reason'})`)
  console.log(`${same ? 'as-declared' : 'NOT AS DECLARED'}  ${m.id} ${m.what}: declared flips [${m.flips.join(',')}], observed [${kinds.join(',')}]`)
}
server.close()
console.log(`coverage: ${CASES.length} cases, the control reproduced all ${CASES.length} first; ${MUTANTS.length} of ${MUTANTS.length} mutants applied (anchors unique, text changed); ${caught} turned exactly their declared flip set. Mutated: the verdict conditions, the count source, the version comparison. NOT covered: the real network (a local HTTP server stands in for the Worker and for raw.githubusercontent.com), the Actions expression layer (inputs to env), the runner's own curl and grep versions, a page that arrives truncated by a connection drop after a 200.`)
process.exit(caught === MUTANTS.length ? 0 : 1)
