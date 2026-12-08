#!/usr/bin/env node
// TASK 6 PREMISES (Rule 100) for jubilant-bassoon docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md:
// the three readers of src/legacy/field.js that find comments by something other than lexing, each measured
// against the lexer (scripts/lib/js-comments.mjs, itself shown equal to espree and @babel/parser by
// chrome-inventory-lexer-oracle-2026-12-08.mjs) on the REAL text, not read from their source.
//
//   P1  scripts/check-js-var-tokens.mjs `stripComments`, a state machine, misreads field.js
//       (what it blanks that is code; what comment text it leaves behind)
//   P2  smoke.js `blankComments` (FA-3/FA-4/FA-8) and `blank` (PD-1..PD-3) are the same machine as P1's
//       (function bodies compared after dropping semicolons and whitespace)
//   P3  scripts/check-v2-section-labels.mjs strips the FIELD_V2_SOURCES block with two regexes: does it misread
//       the real block? (the keys each rule leaves, and what the block holds that could trip the regex rule)
//
// Prints coverage with the verdict (Rule 91): the text read, its size and how many comments the lexer found.
// usage: node chrome-inventory-task6-readers-2026-12-08.mjs [--client DIR] [--module FILE]
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
const modulePath = resolve(opt('--module', join(client, 'scripts/lib/js-comments.mjs')))
const { jsCommentRanges, stripJsComments } = await import(pathToFileURL(modulePath).href)

const field = readFileSync(join(client, 'src/legacy/field.js'), 'utf8')
const lineOf = (s, at) => s.slice(0, at).split('\n').length

// the machine as it is written in check-js-var-tokens.mjs (copied by reading its text; P2 proves the copies equal)
function machine(src) {
  const out = src.split('')
  let i = 0, state = 'code', quote = ''
  while (i < src.length) {
    const c = src[i], d = src[i + 1]
    if (state === 'code') {
      if (c === '/' && d === '*') { state = 'block'; out[i] = out[i + 1] = ' '; i += 2; continue }
      if (c === '/' && d === '/') { state = 'line'; out[i] = out[i + 1] = ' '; i += 2; continue }
      if (c === '"' || c === "'" || c === '`') { state = 'str'; quote = c }
    } else if (state === 'str') {
      if (c === '\\') { i += 2; continue }
      if (c === quote) state = 'code'
    } else if (state === 'line') {
      if (c === '\n') { state = 'code'; i++; continue }
      out[i] = ' '
    } else if (state === 'block') {
      if (c === '*' && d === '/') { out[i] = out[i + 1] = ' '; state = 'code'; i += 2; continue }
      if (c !== '\n') out[i] = ' '
    }
    i++
  }
  return out.join('')
}

// the truth: blank exactly the lexer's comment ranges, keep newlines and length
function truth(src) {
  const out = src.split('')
  for (const [a, b] of jsCommentRanges(src, { where: 'src/legacy/field.js' })) for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '
  return out.join('')
}

function diff(label, a, b) {
  // a = what the reader produced, b = the truth; both the same length
  let lost = 0, kept = 0
  const lostLines = new Set(), keptLines = new Set()
  for (let k = 0; k < b.length; k++) {
    if (a[k] === b[k]) continue
    if (a[k] === ' ' && b[k] !== ' ') { lost++; lostLines.add(lineOf(b, k)) }       // reader blanked code
    else if (a[k] !== ' ' && b[k] === ' ') { kept++; keptLines.add(lineOf(b, k)) }  // reader kept comment text
    else { lost++; lostLines.add(lineOf(b, k)) }
  }
  console.log(`${label}: length ${a.length === b.length ? 'equal' : `DIFFERENT (${a.length} vs ${b.length})`}; code blanked or altered by the reader: ${lost} chars on ${lostLines.size} line(s); comment text the reader kept: ${kept} chars on ${keptLines.size} line(s)`)
  if (lostLines.size) console.log(`   first lines with code blanked: ${[...lostLines].slice(0, 12).join(', ')}`)
  if (keptLines.size) console.log(`   first lines with comment text kept: ${[...keptLines].slice(0, 12).join(', ')}`)
  return { lost, kept }
}

console.log(`COVERAGE  1 text read (src/legacy/field.js: ${field.length} chars, ${field.split('\n').length} lines, ${jsCommentRanges(field, { where: 'src/legacy/field.js' }).length} comments by the lexer), outputs compared against the lexer: the state machine of check-js-var-tokens.mjs on the whole text (P1) and the two regexes of check-v2-section-labels.mjs on the FIELD_V2_SOURCES block (P3); smoke.js's two copies are shown TEXTUALLY equal to the machine (P2), not run; scanner module ${modulePath}`)
const T = truth(field)
const M = machine(field)
console.log('P1 check-js-var-tokens state machine vs the lexer:')
const p1 = diff('   field.js', M, T)

// P2: are the three copies the same text? (functions compared after normalising semicolons and whitespace)
const norm = s => s.replace(/;/g, '').replace(/\s+/g, ' ').trim()
const cut = (src, startRe, endMarker) => { const m = src.match(startRe); if (!m) return null; const i = m.index; const j = src.indexOf(endMarker, i); return norm(src.slice(i, j + endMarker.length)) }
const tokens = readFileSync(join(client, 'scripts/check-js-var-tokens.mjs'), 'utf8')
const smoke = readFileSync(join(client, 'smoke.js'), 'utf8')
const A = cut(tokens, /function stripComments\(src\) \{/, "return out.join('')")
const B = cut(smoke, /const blankComments = src => \{/, "return out.join('')")
const C = cut(smoke, /const blank = src => \{/, "return out.join('')")
const bodyOf = s => s && s.slice(s.indexOf('const out'))
console.log(`P2 smoke.js copies: blankComments body equals check-js-var-tokens body: ${bodyOf(A) === bodyOf(B)}; blank body equals: ${bodyOf(A) === bodyOf(C)} (sizes ${bodyOf(A)?.length}, ${bodyOf(B)?.length}, ${bodyOf(C)?.length})`)

// P3: check-v2-section-labels, the block it strips (same extraction as the gate, line 43)
const block = (field.match(/const FIELD_V2_SOURCES = \{[\s\S]*?\n\};/) || [''])[0]
const oldStrip = block.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
const newStrip = stripJsComments(block)
const keysOf = t => new Set([...t.matchAll(/(?:^|[{,\s])([a-z0-9]+)\s*:/g)].map(m => m[1]))
const ko = keysOf(oldStrip), kn = keysOf(newStrip)
const onlyOld = [...ko].filter(k => !kn.has(k)), onlyNew = [...kn].filter(k => !ko.has(k))
console.log(`P3 FIELD_V2_SOURCES block: ${block.length} chars, ${block.split('\n').length} lines; old rule leaves ${oldStrip.length} chars and ${ko.size} keys; lexer leaves ${newStrip.length} chars and ${kn.size} keys; keys only the old rule sees: [${onlyOld}]; keys only the lexer sees: [${onlyNew}]`)
const blockComments = jsCommentRanges(block)
console.log(`   the lexer finds ${blockComments.length} comment(s) in the block: ${blockComments.map(([a, b]) => block.slice(a, b).startsWith('//') ? '//' : '/*').join(' ')}; "*/" occurrences in the block: ${block.split('*/').length - 1}; "/*" occurrences: ${block.split('/*').length - 1}`)
console.log(`   old and lexer outputs equal after collapsing whitespace: ${oldStrip.replace(/\s+/g, ' ').trim() === newStrip.replace(/\s+/g, ' ').trim()}`)
