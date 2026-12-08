#!/usr/bin/env node
// PARITY ORACLE for the comment scanner in jubilant-bassoon's scripts/lib/js-comments.mjs (written in
// scripts/check-chrome-inventory.mjs and moved out of it on 2026-12-08, Task 6 of
// docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md; the code was moved, not rewritten).
//
// THE CLAIM UNDER TEST. The scanner finds every comment in a piece of JavaScript by lexing it, and the one
// thing the characters alone cannot decide is whether a `/` divides or opens a regular expression. The scanner
// settles that with a previous-token rule. A rule is a hypothesis. This is the experiment: take every
// JavaScript, TypeScript and JSX source in the three repositories (and every <script> block in every HTML file),
// ask a real parser — espree, or @babel/parser for TypeScript — where the comments are, ask the scanner, and
// compare START AND END OFFSETS, not counts.
//
// WHAT IT REPORTS, in the form Rule 91 requires: the coverage in the same breath as the verdict.
//   `compared X of Y candidate files (Z not parseable by the oracle)` — a file the oracle cannot parse is
//   listed, not silently dropped, because a probe that checks a subset must say so where the result is read.
//
// LAB-FIRST-A: this is a proof, so it lives in the laboratory. It reads the client's scanner and the client's
// node_modules (espree and @babel/parser are already installed there); it writes nothing but its own output.
//
// usage: node chrome-inventory-lexer-oracle-2026-12-08.mjs [--client DIR] [--module FILE] [--roots A,B,C] [--out PREFIX]
//   --client  the jubilant-bassoon checkout (default /home/user/jubilant-bassoon)
//   --module  the scanner module to test (default <client>/scripts/lib/js-comments.mjs); the mutation
//             harness points this at mutated copies
//   --roots   comma-separated directories to walk (default: the client, field-relay-nba, field-laboratory)
//   --out     write <PREFIX>.txt and <PREFIX>.json
// exit 0 only if at least one file was compared and there were no mismatches.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, extname, resolve, relative, basename } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'

const SKIP_DIRS = new Set(['node_modules', '.git', 'build', 'public', 'dist', '.wrangler'])
const EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.html'])
const JS_TYPES = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i

export function walk(root) {
  const out = []
  const go = d => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) go(join(d, e.name)); continue }
      if (EXTS.has(extname(e.name))) out.push(join(d, e.name))
    }
  }
  go(root)
  return out.sort()
}

export function loadParsers(client) {
  const req = createRequire(join(client, 'package.json'))
  return { espree: req('espree'), babel: req('@babel/parser') }
}

const isComment = c => c.type === 'Line' || c.type === 'Block'

/// One comment list from one parser, or throws.
function parseWith(p, name, text, jsx) {
  if (name === 'espree-module' || name === 'espree-script') {
    const ast = p.espree.parse(text, {
      ecmaVersion: 'latest', sourceType: name === 'espree-module' ? 'module' : 'script', comment: true, range: true,
      ecmaFeatures: { jsx, globalReturn: name === 'espree-script' },
    })
    return ast.comments.filter(isComment).map(c => [c.range[0], c.range[1]])
  }
  const plugins = name === 'babel-ts' ? ['typescript'] : name === 'babel-tsx' ? ['typescript', 'jsx'] : []
  const ast = p.babel.parse(text, {
    sourceType: 'module', plugins, errorRecovery: false, allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true, allowUndeclaredExports: true,
  })
  return ast.comments.map(c => [c.start, c.end])
}

/// The oracle's answer for one source text: which parser, and the ranges.
export function oracleFor(parsers, ext, text, { moduleHint = false } = {}) {
  const jsx = ext === '.jsx' || ext === '.tsx'
  const ladder = ext === '.ts' ? ['babel-ts'] : ext === '.tsx' ? ['babel-tsx'] :
    moduleHint ? ['espree-module', 'espree-script'] : ['espree-module', 'espree-script', 'babel-js']
  const errors = []
  for (const name of ladder) {
    try { return { by: name, ranges: parseWith(parsers, name, text, jsx) } } catch (e) { errors.push(`${name}: ${String(e.message).slice(0, 90)}`) }
  }
  return { error: errors.join(' | ') }
}

/// The JavaScript <script> blocks of one HTML text, in order: [{ text, type }]. One left-to-right pass, the way a
/// browser reads the page: whichever of "a comment" and "a script" starts first consumes its own text, so a
/// `<script` mentioned inside a comment is not a block and a `<!--` inside a script's body is not a comment.
export function scriptBlocksOf(html) {
  const out = []
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (m[1] === undefined || !m[2].trim()) continue
    const type = (m[1].match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [, ''])[1]
    if (!JS_TYPES.test(type)) continue
    out.push({ text: m[2], type })
  }
  return out
}

/// The extraction is part of the apparatus, so it is checked before it is trusted. A page that MENTIONS a
/// `<script` inside an HTML comment must not lose the real script that follows it, and a `<!--` inside a
/// script's body is JavaScript, not a comment. field-laboratory's own index.html is the first kind.
export function extractionSelfCheck() {
  const page = '<!-- a plain <script\n type="module"> mention -->\n<script>var a = 1 // c\n</script>\n' +
    '<script>var s = "<!-- x -->" /* d */\n</script>\n<script type="importmap">{"imports":{}}</script>'
  const got = scriptBlocksOf(page).map(b => b.text)
  return { ok: got.length === 2 && got[0] === 'var a = 1 // c\n' && got[1] === 'var s = "<!-- x -->" /* d */\n', got }
}

/// Every comparable text in `roots`: files, and each JavaScript <script> block of each HTML file.
export function buildCorpus(roots, parsers) {
  const items = [], unparseable = []
  let candidates = 0, htmlFiles = 0, scriptBlocks = 0
  for (const root of roots) {
    for (const file of walk(root)) {
      const ext = extname(file)
      const text = readFileSync(file, 'utf8')
      const label = join(basename(root), relative(root, file))
      if (ext === '.html') {
        htmlFiles++; candidates++
        for (const b of scriptBlocksOf(text)) {
          scriptBlocks++
          const o = oracleFor(parsers, '.js', b.text, { moduleHint: /module/i.test(b.type) })
          const name = `${label} <script #${scriptBlocks}>`
          if (o.error) unparseable.push({ file: name, why: o.error })
          else items.push({ file: name, ext: '.js', jsx: false, text: b.text, ranges: o.ranges, by: o.by })
        }
        continue
      }
      candidates++
      const o = oracleFor(parsers, ext, text)
      if (o.error) unparseable.push({ file: label, why: o.error })
      else items.push({ file: label, ext, jsx: ext === '.jsx' || ext === '.tsx', text, ranges: o.ranges, by: o.by })
    }
  }
  return { items, unparseable, candidates, htmlFiles, scriptBlocks }
}

/// The scanner against the oracle's ranges, text by text.
export function compare(items, jsCommentRanges, CommentScanError) {
  const mismatches = []
  let comments = 0, chars = 0
  for (const it of items) {
    let got
    try { got = jsCommentRanges(it.text, { jsx: it.jsx }) } catch (e) {
      mismatches.push({ file: it.file, kind: e instanceof CommentScanError ? 'scanner threw' : 'scanner crashed', detail: String(e.message).slice(0, 160) })
      continue
    }
    const want = it.ranges
    const n = Math.max(want.length, got.length)
    let bad = -1
    for (let k = 0; k < n; k++) { const w = want[k], g = got[k]; if (!w || !g || w[0] !== g[0] || w[1] !== g[1]) { bad = k; break } }
    if (bad >= 0) {
      const at = (want[bad] || got[bad])[0]
      mismatches.push({
        file: it.file, kind: 'ranges differ', oracle: it.by, index: bad, oracleHas: want.length, scannerHas: got.length,
        want: want[bad] || null, got: got[bad] || null,
        near: it.text.slice(Math.max(0, at - 60), at + 50).replace(/\n/g, '\\n'),
      })
    } else { comments += want.length; chars += it.text.length }
  }
  return { mismatches, comments, chars }
}

// ── CLI ─────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2)
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
  const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
  const modulePath = resolve(opt('--module', join(client, 'scripts/lib/js-comments.mjs')))
  const roots = (opt('--roots', `${client},/home/user/field-relay-nba,/home/user/field-laboratory`)).split(',').map(r => resolve(r))
  const out = opt('--out', '')

  const lines = []
  const say = s => { lines.push(s); console.log(s) }
  const ex = extractionSelfCheck()
  say(`${ex.ok ? 'PASS' : 'FAIL'}  page extraction: a script mentioned inside an HTML comment is not a block, a real one after it is; the test page yielded ${ex.got.length} blocks (2 expected), starting ${ex.got.map(t => JSON.stringify(t.slice(0, 14))).join(' ')}`)
  if (!ex.ok) process.exit(2)

  const parsers = loadParsers(client)
  const { jsCommentRanges, CommentScanError } = await import(pathToFileURL(modulePath).href)
  const t0 = Date.now()
  const corpus = buildCorpus(roots, parsers)
  const r = compare(corpus.items, jsCommentRanges, CommentScanError)

  const byOracle = {}, byExt = {}
  for (const it of corpus.items) { byOracle[it.by] = (byOracle[it.by] || 0) + 1; byExt[it.ext] = (byExt[it.ext] || 0) + 1 }
  const compared = corpus.items.length
  say(`COVERAGE  compared ${compared} texts of ${compared + corpus.unparseable.length} (${corpus.candidates} candidate files in ${roots.length} roots, ${corpus.htmlFiles} of them HTML holding ${corpus.scriptBlocks} JavaScript <script> blocks); ${corpus.unparseable.length} not parseable by the oracle`)
  say(`          by oracle: ${Object.entries(byOracle).map(([k, v]) => `${k} ${v}`).join(', ')}; by extension: ${Object.entries(byExt).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  say(`          scanner module: ${modulePath}`)
  say(`          agreed on ${r.comments} comments in ${(r.chars / 1e6).toFixed(1)} MB of source; mismatches ${r.mismatches.length}; ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  for (const m of r.mismatches.slice(0, 25)) say(`  MISMATCH ${m.file}: ${m.kind}${m.detail ? ' — ' + m.detail : ''}${m.near ? `\n      oracle(${m.oracle}) #${m.index}: ${JSON.stringify(m.want)} scanner: ${JSON.stringify(m.got)}  (oracle ${m.oracleHas} comments, scanner ${m.scannerHas})\n      …${m.near}…` : ''}`)
  if (r.mismatches.length > 25) say(`  … and ${r.mismatches.length - 25} more`)
  for (const u of corpus.unparseable.slice(0, 40)) say(`  NOT PARSEABLE ${u.file}: ${u.why}`)
  const ok = compared > 0 && r.mismatches.length === 0
  say(`${ok ? 'PASS' : 'FAIL'}  scanner agrees with the parsers on ${compared} of ${compared + corpus.unparseable.length} texts`)
  if (out) {
    writeFileSync(`${out}.txt`, lines.join('\n') + '\n')
    writeFileSync(`${out}.json`, JSON.stringify({
      compared, unparseable: corpus.unparseable, candidates: corpus.candidates, htmlFiles: corpus.htmlFiles, scriptBlocks: corpus.scriptBlocks,
      comments: r.comments, megabytes: +(r.chars / 1e6).toFixed(2), mismatches: r.mismatches, byOracle, byExt, roots, ok,
    }, null, 2) + '\n')
  }
  process.exit(ok ? 0 : 1)
}
