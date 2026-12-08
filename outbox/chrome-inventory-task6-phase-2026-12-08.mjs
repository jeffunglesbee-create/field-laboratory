#!/usr/bin/env node
// TASK 6, premise P1 follow-up (Rule 100) for jubilant-bassoon docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md.
//
// chrome-inventory-task6-readers-2026-12-08.mjs measured that the state machine of scripts/check-js-var-tokens.mjs blanks
// code on two lines of src/legacy/field.js (1337, 6010). This asks WHY, by instrumenting the same machine:
// where does it lose phase with the language, and for how long?
//
// A raw newline cannot occur inside a '...' or "..." string (bar a backslash continuation), so a line that STARTS with the
// machine inside one of those is a line the machine misreads. Template literals can span lines, so they are not counted.
//
// Prints coverage with the verdict (Rule 91): one text, one reader, every line of the text.
// usage: node chrome-inventory-task6-phase-2026-12-08.mjs [--client DIR]
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
const src = readFileSync(join(client, 'src/legacy/field.js'), 'utf8')
const lines = src.split('\n')

// the machine as it is written in check-js-var-tokens.mjs, recording its state at the start of every line and every string it opens
let i = 0, state = 'code', quote = '', line = 1
const stateAt = ['code'], quoteAt = ['']
const opened = []   // [offset, line, quote]
while (i < src.length) {
  const c = src[i], d = src[i + 1]
  if (c === '\n') { line++; stateAt[line - 1] = state === 'line' ? 'code' : state; quoteAt[line - 1] = quote }
  if (state === 'code') {
    if (c === '/' && d === '*') { state = 'block'; i += 2; continue }
    if (c === '/' && d === '/') { state = 'line'; i += 2; continue }
    if (c === '"' || c === "'" || c === '`') { state = 'str'; quote = c; opened.push([i, line, c]) }
  } else if (state === 'str') {
    if (c === '\\') { i += 2; continue }
    if (c === quote) state = 'code'
  } else if (state === 'line') {
    if (c === '\n') { state = 'code'; i++; continue }
  } else if (state === 'block') {
    if (c === '*' && d === '/') { state = 'code'; i += 2; continue }
  }
  i++
}

const bad = []
for (let n = 1; n <= lines.length; n++) if (stateAt[n - 1] === 'str' && (quoteAt[n - 1] === '"' || quoteAt[n - 1] === "'")) bad.push(n)
const isBad = new Set(bad)
const stretches = []
for (const n of bad) { const last = stretches[stretches.length - 1]; if (last && last[1] === n - 1) last[1] = n; else stretches.push([n, n]) }

console.log(`COVERAGE  1 text read (src/legacy/field.js: ${src.length} chars, ${lines.length} lines); the state machine of check-js-var-tokens.mjs run over every character of it; the state at the start of ${lines.length} of ${lines.length} lines recorded`)
console.log(`lines that start inside a quote-delimited (not template) string: ${bad.length} of ${lines.length}, in ${stretches.length} stretch(es)`)
console.log(`   first stretches: ${stretches.slice(0, 8).map(([a, b]) => a === b ? `${a}` : `${a}-${b}`).join(', ')}`)
for (const n of [1337, 6010]) {
  const st = stretches.find(([a, b]) => n >= a && n <= b)
  console.log(`line ${n}: starts in state ${stateAt[n - 1]} ${JSON.stringify(quoteAt[n - 1])}; inside a stretch of misread line starts: ${st ? `${st[0]}-${st[1]}` : 'no'}; text: ${lines[n - 1].trim().slice(0, 70)}`)
}
// where the first stretch began: the line before it, and the strings the machine opened on that line
const first = stretches[0]
if (first) {
  const p = first[0] - 1
  console.log(`first loss of phase: the stretch ${first[0]}-${first[1]} follows line ${p}:`)
  console.log(`   ${p}: ${lines[p - 1].trim().slice(0, 100)}`)
  const lineStart = src.split('\n').slice(0, p - 1).join('\n').length + (p > 1 ? 1 : 0)
  const ops = opened.filter(([, l]) => l === p).map(([off, , q]) => `${q} at column ${off - lineStart}`)
  console.log(`   strings the machine opened on that line: ${ops.join('; ')}`)
  const re = lines[p - 1].indexOf("/'/")
  console.log(`   the line holds the regex literal /'/ at column ${re}; the machine opened a string at its apostrophe (column ${re + 1}) because it cannot tell a regex from a string`)
}
