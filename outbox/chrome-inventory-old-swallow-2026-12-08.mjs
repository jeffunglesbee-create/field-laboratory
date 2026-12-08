#!/usr/bin/env node
// PREMISE PROBE for docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md (jubilant-bassoon), premise 2:
// "the old block-comment rule deletes real code, not a few characters".
//
// For each page given, it runs the rule the chrome inventory used — /\/\*[\s\S]*?\*\//g over the body — and
// reports how many matches there were, how many characters they removed, and how many were longer than 10,000
// characters. Beside that it asks espree for the REAL comments in the page's JavaScript <script> blocks and
// reports the longest. A "comment" 300 times the longest real one is not a comment.
//
// usage: node chrome-inventory-old-swallow-2026-12-08.mjs [--client DIR] PAGE.html [PAGE.html ...]
// Read-only. Coverage is printed per page: how many <script> blocks espree could and could not parse.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, join } from 'node:path'

const argv = process.argv.slice(2)
const ci = argv.indexOf('--client')
const client = resolve(ci >= 0 ? argv[ci + 1] : '/home/user/jubilant-bassoon')
const pages = argv.filter((a, i) => a !== '--client' && (ci < 0 || i !== ci + 1))
if (!pages.length) { console.error('usage: node chrome-inventory-old-swallow-2026-12-08.mjs [--client DIR] PAGE.html ...'); process.exit(2) }
const espree = createRequire(join(client, 'package.json'))('espree')

for (const page of pages) {
  const html = readFileSync(page, 'utf8')
  const body = html.slice(html.indexOf('<body'))
  const re = /\/\*[\s\S]*?\*\//g
  let m, n = 0, total = 0, longest = 0
  const big = []
  while ((m = re.exec(body))) { n++; total += m[0].length; if (m[0].length > longest) longest = m[0].length; if (m[0].length > 10000) big.push(m[0].length) }
  let scripts = 0, parsed = 0, comments = 0, realLongest = 0
  for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!s[2].trim() || !/^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i.test((s[1].match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [, ''])[1])) continue
    scripts++
    try {
      const ast = espree.parse(s[2], { ecmaVersion: 'latest', sourceType: /module/.test(s[1]) ? 'module' : 'script', comment: true, range: true })
      parsed++
      for (const c of ast.comments) if (c.type === 'Line' || c.type === 'Block') { comments++; realLongest = Math.max(realLongest, c.range[1] - c.range[0]) }
    } catch { /* counted in the coverage line below */ }
  }
  console.log(`${page}`)
  console.log(`  old block rule on the body: ${n} matches, ${total} characters removed in all, longest ${longest}, ${big.length} over 10000 characters${big.length ? ': ' + big.sort((a, b) => b - a).join(', ') : ''}`)
  console.log(`  real comments (espree): ${comments} in ${parsed} of ${scripts} JavaScript <script> blocks parsed, longest ${realLongest}`)
}
