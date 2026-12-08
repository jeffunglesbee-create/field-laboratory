#!/usr/bin/env node
// RULE 90 HARNESS for jubilant-bassoon's scripts/check-chrome-inventory.mjs (its page router, its self-test and its
// live-run guards) and, since 2026-12-08 (Task 6 of docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md),
// for scripts/lib/js-comments.mjs, where the comment scanner itself now lives. The scanner was MOVED, not rewritten:
// the mutation list below is the list that was run against the single file, unchanged. What changed is the
// harness's reading of it: each row's anchor must occur exactly once in exactly ONE of the two files (a row whose
// anchor is in neither, in both, or twice aborts the run), that file is the one mutated in its copy, and the oracle
// is pointed at the copy of the scanner module. A copy directory holds both files, the untouched one included,
// because the script imports `./lib/js-comments.mjs` relative to itself.
//
// "An assertion is not trusted until it has failed on purpose." Every row below breaks ONE thing the scanner
// is supposed to get right, in a COPY of the script, and then asks the instruments that are meant to notice:
//   A. the script's own `--self-test` — each mutant declares which checks must go red, by label;
//   B. the parity oracle (outbox/chrome-inventory-lexer-oracle-2026-12-08.mjs) — red means it found a comment
//      the scanner got wrong somewhere in 28 MB of real source ("any" rows record what it did, no claim);
//   C. three live-run fixtures (a clean page, a page the scanner cannot lex, a page holding a 20,006-character
//      "comment") — for the mutants aimed at the live block.
//
// THE RED SETS BELOW WERE WRITTEN BEFORE THE FIRST RUN, and the first run's output is kept beside the final
// one. A row is AS DECLARED only if every declared label is red (extra reds are recorded and welcome). The
// harness asserts its own anchors: a mutation whose anchor is not found exactly once, that changes nothing, or
// that does not parse, ABORTS the run — "NOT CAUGHT" with no mutation applied would be worse than no test
// (Rule 90, corollary).
//
// FOUR ROWS WERE DECLARED KNOWING THEY MIGHT SURVIVE, which is the point of declaring them: M25 and M45 (the
// existing fixture for each reads the same under the wrong rule — no apostrophe in the JSX body, one division
// per number), and M39 and M50 (no check named for them existed yet). A declared label that no check carries is
// reported as MISSING, which is how a missing check shows up here.
//
// AFTER THE FIRST RUN (kept as chrome-inventory-lexer-mutation-first-run-2026-12-08.{txt,json}, harness sha256
// 3ba4c7942c59c389): 46 of 50 as declared. M45, M50 and M39 survived the self-test as predicted above (M45 was
// caught by the oracle on 42 real files). M25 did NOT survive — that prediction was wrong: read without JSX, `/b>`
// opens a regex that never ends, so the fixture throws. M17 survived and had not been predicted: the "templates
// nest" fixture read the same with a substitution treated as text. Four checks were strengthened in the script, and
// M56 and M57 were ADDED because the `;` and `{` arms of the block rule share the new check with M50 and a check
// that is only ever shown failing for one arm has not been shown for the other two. No declared red set was changed.
// The final run is of a harness that differs from the first only by those two rows and this paragraph.
//
// usage: node chrome-inventory-lexer-mutation-2026-12-08.mjs [--client DIR] [--tmp DIR] [--out PREFIX]
//                                                          [--only M01,M02] [--anchors-only] [--jobs N]

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
const tmp = resolve(opt('--tmp', '/tmp/chrome-inventory-mutation'))
const out = opt('--out', '')
const only = opt('--only', '') ? new Set(opt('--only', '').split(',')) : null
const jobs = Math.max(1, Number(opt('--jobs', '4')))
const anchorsOnly = args.includes('--anchors-only')
const here = dirname(fileURLToPath(import.meta.url))
const oracle = join(here, 'chrome-inventory-lexer-oracle-2026-12-08.mjs')
const target = join(client, 'scripts/check-chrome-inventory.mjs')
const targetLib = join(client, 'scripts/lib/js-comments.mjs')
const original = readFileSync(target, 'utf8')
const originalLib = readFileSync(targetLib, 'utf8')
const R = String.raw
const harnessSha = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 16)
const scriptSha = createHash('sha256').update(original).digest('hex').slice(0, 16)
const libSha = createHash('sha256').update(originalLib).digest('hex').slice(0, 16)

// ── the self-test labels, by the fragment that identifies each ──────────────
const L = {
  incident: 'THE INCIDENT', trailing: 'a trailing // comment naming a glyph', glyphBeside: 'a glyph in a string beside a comment is still counted',
  htmlStr: 'a <!-- inside a script string', scriptInComment: 'a <script> inside an HTML comment', module: 'a module script is read like a classic one',
  nonJs: 'a script that is not JavaScript is read as markup', strings: 'comment openers inside strings are text',
  klass: 'a regex class holding /* is a regex', regexEsc: 'an escaped slash in a regex', divides: 'after a value a slash divides',
  regexStarts: 'after an operator, a keyword or an opening bracket a slash starts a regex', ctl: 'after the parenthesis of if, while, for or with',
  member: 'a keyword after a dot is a property name', blockRegex: 'a block } is followed by a regex', elseBlock: 'an else block is a block too',
  objDiv: 'an object } is followed by a division', flags: 'a regex flag run belongs to the regex', tmpl: 'template literals: the text is text',
  nest: 'templates nest', eol: 'a line comment ends at CR, LF or U+2028', strNl: 'a string continues across an escaped newline',
  space: 'a block comment between two tokens leaves a space', jsxText: 'JSX element text is text', jsxAttr: 'a JSX attribute string and a spread',
  frag: 'a JSX fragment', refuse1: 'it refuses what it cannot lex', refuse2: '...and unbalanced or mismatched brackets',
  names: 'a refusal names the source it came from', counts: 'it counts what it removes', extraJsx: 'an extra body is lexed exactly, JSX included',
  extraRefuse: 'an extra body the scanner cannot lex is refused', sanity: 'a comment far longer than any real one is reported',
  htmlComment: 'an HTML comment is stripped', lineComment: 'a line comment naming a glyph is not a glyph on the page',
  extraStrip: 'an extra body is comment-stripped like the page is',
  hashbang: 'a hashbang line is not code',                 // no check carries this label yet — declared, expected MISSING on the first run
  arrowBlock: 'a { after =>, ; or { is a block',            // likewise
}

// ── the mutants ─────────────────────────────────────────────────────────────
// selfTest: labels that MUST go red.  oracle: 'red' = the oracle must find mismatches; 'any' = recorded, no claim.
// live: fixtures that MUST fail their expectation (see EXPECT).
const MUTANTS = [
  // — stripping —
  { id: 'M01', name: 'a removed comment is kept, not replaced', anchor: R`{ out += src.slice(p, a) + ' '; p = b }`, repl: R`{ out += src.slice(p, b); p = b }`, selfTest: [L.trailing, L.space, L.extraStrip, L.glyphBeside], oracle: 'any' },
  { id: 'M28', name: 'a removed comment leaves nothing, not a space', anchor: R`{ out += src.slice(p, a) + ' '; p = b }`, repl: R`{ out += src.slice(p, a); p = b }`, selfTest: [L.space], oracle: 'any' },
  { id: 'M29', name: 'removed comments are not counted', anchor: R`stats.comments++; stats.chars += b - a`, repl: R`stats.chars += b - a`, selfTest: [L.counts], oracle: 'any' },
  { id: 'M31', name: 'a string extra body is not stripped', anchor: R`? stripJsComments(e, { stats })`, repl: R`? e`, selfTest: [L.extraStrip], oracle: 'any' },
  { id: 'M25', name: 'an extra body ignores its jsx flag', anchor: R`: stripJsComments(e.text, { jsx: !!e.jsx, where: e.name, stats })`, repl: R`: stripJsComments(e.text, { jsx: false, where: e.name, stats })`, selfTest: [L.extraJsx], oracle: 'any' },
  { id: 'M52', name: 'an extra body does not say which file it is', anchor: R`: stripJsComments(e.text, { jsx: !!e.jsx, where: e.name, stats })`, repl: R`: stripJsComments(e.text, { jsx: !!e.jsx, stats })`, selfTest: [L.extraRefuse], oracle: 'any' },
  { id: 'M26', name: 'the comment-length guard never fires', anchor: R`return stats.longest > max`, repl: R`return false && stats.longest > max`, selfTest: [L.sanity], oracle: 'any' },
  { id: 'M27', name: 'markup keeps its comment lines', anchor: R`g, ' ')` + '\n' + R`  .split('\n').filter(l => !/^\s*(\/\/|\*(?!\/))/.test(l)).join('\n')`, repl: R`g, ' ')`, selfTest: [L.lineComment], oracle: 'any' },
  // — the page router —
  { id: 'M02', name: 'script bodies are read by the markup rule', anchor: R`(isJsScript(m[1])`, repl: R`(false`, selfTest: [L.incident, L.trailing, L.glyphBeside, L.module], oracle: 'any' },
  { id: 'M22', name: 'an HTML comment is not recognised outside scripts', anchor: R`const PAGE_TOKEN = /<!--[\s\S]*?-->|`, repl: R`const PAGE_TOKEN = /`, selfTest: [L.htmlComment, L.scriptInComment], oracle: 'any' },
  { id: 'M23', name: 'every script type is JavaScript', anchor: R`return JS_TYPE.test(m ? (m[1] ?? m[2] ?? m[3]).trim() : '')`, repl: R`return true`, selfTest: [L.nonJs], oracle: 'any' },
  { id: 'M24', name: 'a module script is not JavaScript', anchor: R`const JS_TYPE = /^(?:|module|`, repl: R`const JS_TYPE = /^(?:|`, selfTest: [L.module], oracle: 'any' },
  { id: 'M36', name: 'HTML comments are removed before scripts are found', anchor: R`return stripPageComments(html.slice(i), stats).replace(`, repl: R`return stripPageComments(html.slice(i).replace(/<!--[\s\S]*?-->/g, ' '), stats).replace(`, selfTest: [L.htmlStr], oracle: 'any' },
  { id: 'M38', name: 'the page router does not name the script', anchor: '{ stats, where: `the <script> element at body offset ${m.index}` }', repl: R`{ stats }`, selfTest: [L.names], oracle: 'any' },
  { id: 'M30', name: 'a refusal does not say where', anchor: "${where ? where + ': ' : ''}", repl: '', selfTest: [L.names, L.extraRefuse], oracle: 'any' },
  // — regex or division —
  { id: 'M03', name: 'a slash never starts a regex', anchor: R`const regexOk = () => pk === 'S' || pk === 'P' || (pk === 'W' && !pf && REGEX_AFTER_WORD.has(pt)) || ((pk === ')' || pk === '}') && pf)`, repl: R`const regexOk = () => false`, selfTest: [L.klass, L.regexEsc, L.regexStarts, L.ctl, L.blockRegex, L.flags, L.jsxText, L.frag], oracle: 'red' },
  { id: 'M04', name: 'a slash always starts a regex', anchor: R`const regexOk = () => pk === 'S' || pk === 'P' || (pk === 'W' && !pf && REGEX_AFTER_WORD.has(pt)) || ((pk === ')' || pk === '}') && pf)`, repl: R`const regexOk = () => true`, selfTest: [L.divides, L.member, L.objDiv], oracle: 'red' },
  { id: 'M05', name: 'a word after a dot may be a keyword', anchor: R`pf = pk === 'P' && (pt === '.' || pt === '?.')`, repl: R`pf = false`, selfTest: [L.member], oracle: 'any' },
  { id: 'M06', name: '`?.` does not mark a property name', anchor: R`pf = pk === 'P' && (pt === '.' || pt === '?.')`, repl: R`pf = pk === 'P' && pt === '.'`, selfTest: [L.member], oracle: 'any' },
  { id: 'M07', name: 'no parenthesis is a control parenthesis', anchor: R`open.push({ ch: 40, f: pk === 'W' && !pf && CONTROL_WORD.has(pt) })`, repl: R`open.push({ ch: 40, f: false })`, selfTest: [L.ctl], oracle: 'any' },
  { id: 'M08', name: 'only `if` is a control word', anchor: R`const CONTROL_WORD = new Set(['if', 'while', 'for', 'with'])`, repl: R`const CONTROL_WORD = new Set(['if'])`, selfTest: [L.ctl], oracle: 'any' },
  { id: 'M09', name: 'no `}` closes a block', anchor: R`open.push({ ch: 123, f: block })`, repl: R`open.push({ ch: 123, f: false })`, selfTest: [L.blockRegex, L.elseBlock], oracle: 'any' },
  { id: 'M10', name: 'every `}` closes a block', anchor: R`open.push({ ch: 123, f: block })`, repl: R`open.push({ ch: 123, f: true })`, selfTest: [L.objDiv], oracle: 'any' },
  { id: 'M11', name: '`else {` is not a block', anchor: R`(BLOCK_AFTER_WORD.has(pt) || !REGEX_AFTER_WORD.has(pt))`, repl: R`(!REGEX_AFTER_WORD.has(pt))`, selfTest: [L.elseBlock], oracle: 'any' },
  { id: 'M12', name: '`typeof` does not start an expression', anchor: R`'return', 'typeof', 'instanceof'`, repl: R`'return', 'instanceof'`, selfTest: [L.regexStarts], oracle: 'any' },
  { id: 'M49', name: 'no keyword starts an expression', anchor: R`const REGEX_AFTER_WORD = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await'])`, repl: R`const REGEX_AFTER_WORD = new Set([])`, selfTest: [L.regexStarts], oracle: 'any' },
  { id: 'M13', name: 'a slash after `++` starts a regex', anchor: R`if (code(i + 1) === c) { i += 2; pk = 'N' }`, repl: R`if (code(i + 1) === c) { i += 2; pk = 'P' }`, selfTest: [L.divides], oracle: 'any' },
  { id: 'M45', name: 'a number is not a value', anchor: R`if (isDigit(c) || (c === 46 && isDigit(code(i + 1)))) { scanNumber(); pk = 'N'; continue }`, repl: R`if (isDigit(c) || (c === 46 && isDigit(code(i + 1)))) { scanNumber(); pk = 'P'; continue }`, selfTest: [L.divides], oracle: 'any' },
  { id: 'M46', name: 'a `]` is not a value', anchor: R`fail('unbalanced "]"'); i++; pk = 'N'; break }`, repl: R`fail('unbalanced "]"'); i++; pk = 'P'; break }`, selfTest: [L.divides], oracle: 'any' },
  { id: 'M47', name: 'a `)` is not a value', anchor: R`i++; pk = ')'; pf = o.f; break }`, repl: R`i++; pk = 'P'; pf = false; break }`, selfTest: [L.divides], oracle: 'any' },
  { id: 'M50', name: 'a `{` after `=>` is an object', anchor: R`(pk === 'P' && (pt === '=>' || pt === ';' || pt === '{'))`, repl: R`(pk === 'P' && (pt === ';' || pt === '{'))`, selfTest: [L.arrowBlock], oracle: 'any' },
  { id: 'M56', name: 'a `{` after `;` is an object', anchor: R`(pk === 'P' && (pt === '=>' || pt === ';' || pt === '{'))`, repl: R`(pk === 'P' && (pt === '=>' || pt === '{'))`, selfTest: [L.arrowBlock], oracle: 'any' },
  { id: 'M57', name: 'a `{` after `{` is an object', anchor: R`(pk === 'P' && (pt === '=>' || pt === ';' || pt === '{'))`, repl: R`(pk === 'P' && (pt === '=>' || pt === ';'))`, selfTest: [L.arrowBlock], oracle: 'any' },
  // — regexes, strings, templates, line ends —
  { id: 'M14', name: 'a regex class is not tracked', anchor: R`if (c === 91) inClass = true`, repl: R`if (c === 91) inClass = false`, selfTest: [L.klass, L.regexStarts, L.ctl, L.blockRegex, L.elseBlock], oracle: 'any' },
  { id: 'M15', name: 'a backslash in a regex does not escape', anchor: '      if (c === 92) { i += 2; continue }\n      if (c === 91) inClass = true', repl: '      if (c === 91) inClass = true', selfTest: [L.regexEsc, L.flags], oracle: 'any' },
  { id: 'M16', name: 'a backslash in a string skips one character, not two', anchor: R`if (c === 92) { i += code(i + 1) === 13 && code(i + 2) === 10 ? 3 : 2; continue }`, repl: R`if (c === 92) { i++; continue }`, selfTest: [L.strings, L.strNl], oracle: 'red' },
  { id: 'M17', name: 'a template substitution is not entered', anchor: R`if (c === 36 && code(i + 1) === 123) { i += 2; scanCode(true); continue }`, repl: '', selfTest: [L.tmpl, L.nest], oracle: 'any' },
  { id: 'M18', name: 'a line comment ends only at LF', anchor: R`const isLineEnd = c => c === 10 || c === 13 || c === 0x2028 || c === 0x2029`, repl: R`const isLineEnd = c => c === 10`, selfTest: [L.eol], oracle: 'any' },
  { id: 'M21', name: 'an unterminated regex is accepted', anchor: R`if (i >= n || isLineEnd(code(i))) fail('unterminated regular expression', s)`, repl: R`if (i >= n || isLineEnd(code(i))) break`, selfTest: [L.refuse1], oracle: 'any' },
  { id: 'M39', name: 'a hashbang line is not skipped', anchor: R`if (code(0) === 35 && code(1) === 33) while (i < n && !isLineEnd(code(i))) i++`, repl: '', selfTest: [L.hashbang], oracle: 'any' },
  // — brackets —
  { id: 'M20', name: 'an unbalanced `)` is accepted', anchor: `if (!o || o.ch !== 40) fail('unbalanced ")"'); i++; pk = ')'; pf = o.f; break }`, repl: R`i++; pk = ')'; pf = o ? o.f : false; break }`, selfTest: [L.refuse2], oracle: 'any' },
  { id: 'M40', name: 'an unbalanced `]` is accepted', anchor: `if (!o || o.ch !== 91) fail('unbalanced "]"'); `, repl: '', selfTest: [L.refuse2], oracle: 'any' },
  { id: 'M41', name: 'an unbalanced `}` is accepted', anchor: `if (!o || o.ch !== 123) fail('unbalanced "}"')`, repl: R`if (!o) { i++; pk = '}'; pf = false; break }`, selfTest: [L.refuse2], oracle: 'any' },
  { id: 'M42', name: 'input that ends inside a bracket is accepted', anchor: 'if (open.length) fail(`input ends with ${open.length} unclosed bracket(s)`)', repl: '', selfTest: [L.refuse2], oracle: 'any' },
  // — JSX —
  { id: 'M19', name: 'JSX elements are never entered', anchor: R`if (jsx && regexOk() &&`, repl: R`if (false && regexOk() &&`, selfTest: [L.jsxText, L.frag], oracle: 'any' },
  { id: 'M54', name: 'a comment inside a JSX tag is not recognised', anchor: R`else if (c === 47 && code(i + 1) === 42) blockComment()`, repl: '', selfTest: [L.jsxAttr], oracle: 'any' },
  { id: 'M55', name: 'a { } container in JSX children is not entered', anchor: R`if (code(i) === 123) { i++; scanCode(true); continue }`, repl: '', selfTest: [L.jsxText], oracle: 'any' },
  // — the live run (fixtures, not self-test labels) —
  { id: 'ML1', name: 'the live run exits 0 after a lex failure', anchor: '${e.message}`)\n    process.exit(1)', repl: '${e.message}`)\n    process.exit(0)', selfTest: [], oracle: 'any', live: ['lostsync'] },
  { id: 'ML2', name: 'the live run lets a lex failure crash', anchor: R`if (!(e instanceof CommentScanError)) throw e`, repl: R`throw e`, selfTest: [], oracle: 'any', live: ['lostsync'] },
  { id: 'ML3', name: 'the live run drops the error detail', anchor: '${e.message}`)', repl: '`)', selfTest: [], oracle: 'any', live: ['lostsync'] },
  { id: 'ML4', name: 'the live run never applies the comment-length guard', anchor: R`const insane = commentSanity(stats)`, repl: R`const insane = null`, selfTest: [], oracle: 'any', live: ['giant'] },
  { id: 'ML5', name: 'the live run does not collect statistics', anchor: R`text: readFileSync(f, 'utf8') })), stats)`, repl: R`text: readFileSync(f, 'utf8') })))`, selfTest: [], oracle: 'any', live: ['clean', 'giant'] },
]

// ── live-run fixtures and what each must print ──────────────────────────────
const FIXTURES = {
  clean: '<html><head><style>a{color:red}</style></head><body><p>hi</p><script>// c /* d\nconst a = "x" /* real */\n</script></body></html>',
  lostsync: '<html><head><style>a{color:red}</style></head><body><script>const s = "unterminated\n</script></body></html>',
  giant: `<html><head><style>a{color:red}</style></head><body><script>/* ${'x'.repeat(20000)} */\nconst a = 1\n</script></body></html>`,
}
const EXPECT = {
  clean: { exit: 0, has: ['comments removed by the scanner: 2 (19 characters, longest 10)'] },
  lostsync: { exit: 1, has: ['the comment scanner lost sync', 'unterminated string'] },
  giant: { exit: 1, has: ['the longest comment removed is 20006 characters'] },
}
const NAMES = ['decorative-emoji', 'decorative-emoji-labelled', 'decorative-emoji-alone', 'flag-emoji', 'status-glyph', 'gradient', 'gradient-text', 'backdrop-filter', 'coloured-shadow', 'keyframes', 'icon-in-a-box', 'emoji-announced', 'glyph-ambiguity', 'glyph-singleton']
const meets = (res, fx) => res.exit === EXPECT[fx].exit && EXPECT[fx].has.every(s => res.text.includes(s))

// ── running things ──────────────────────────────────────────────────────────
const occurrences = (t, a) => t.split(a).length - 1
const exec = (file, argv, cwd, timeout) => new Promise(res => {
  const p = spawn(process.execPath, [file, ...argv], { cwd })
  let text = '', timedOut = false
  const k = setTimeout(() => { timedOut = true; p.kill('SIGKILL') }, timeout)
  p.stdout.on('data', d => { text += d }); p.stderr.on('data', d => { text += d })
  p.on('close', code => { clearTimeout(k); res({ exit: timedOut ? null : code, text, timedOut }) })
})
async function selfTest(file) {
  const r = await exec(file, ['--self-test'], client, 90000)
  const fails = [...r.text.matchAll(/^FAIL  (.*)$/gm)].map(m => m[1]).filter(l => !l.startsWith('chrome inventory self-test:'))
  const passes = (r.text.match(/^PASS  (?!chrome inventory self-test)/gm) || []).length
  const summary = /^(PASS|FAIL)  chrome inventory self-test: \d+ failing/m.test(r.text)
  return { exit: r.exit, timedOut: r.timedOut, fails, passes, summary, text: r.text }
}
async function oracleRun(file) {                      // `file` is a copy of the scanner module (scripts/lib/js-comments.mjs)
  const r = await exec(oracle, ['--client', client, '--module', file], client, 300000)
  const m = r.text.match(/mismatches (\d+)/)
  return { exit: r.exit, timedOut: r.timedOut, mismatches: m ? +m[1] : null, compared: (r.text.match(/compared (\d+) texts of (\d+)/) || []).slice(1).join(' of '), text: r.text }
}
async function live(file, fx, dirName) {
  const dir = join(tmp, `live-${dirName}-${fx}`)
  rmSync(dir, { recursive: true, force: true }); mkdirSync(join(dir, 'docs'), { recursive: true }); mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'index.html'), FIXTURES[fx])
  writeFileSync(join(dir, 'docs/chrome-inventory.txt'), NAMES.map(n => `100 ${n}`).join('\n') + '\n')
  return exec(file, [], dir, 30000)
}

rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
const lines = []
const say = s => { lines.push(s); console.log(s) }
let rows = [], base = null, baseOracle = null

function finish(code) {
  if (out) {
    writeFileSync(`${out}.txt`, lines.join('\n') + '\n')
    writeFileSync(`${out}.json`, JSON.stringify({ code, harnessSha256_16: harnessSha, scriptSha256_16: scriptSha, scannerModuleSha256_16: libSha, rows, baseline: { selfTestPass: base?.passes, oracle: baseOracle?.compared, oracleMismatches: baseOracle?.mismatches } }, null, 2) + '\n')
  }
  process.exit(code)
}

const list = only ? MUTANTS.filter(m => only.has(m.id)) : MUTANTS
say(`HARNESS  ${list.length} of ${MUTANTS.length} mutants selected; harness sha256 ${harnessSha}…; script under test sha256 ${scriptSha}…; scanner module sha256 ${libSha}…`)

// ── anchors first: every one unique and applied, and every mutated copy must parse ──
const ids = new Set()
let problems = 0
for (const m of MUTANTS) {
  if (ids.has(m.id)) { problems++; say(`ANCHOR  ${m.id}: duplicate id`) }
  ids.add(m.id)
}
const IN_SCRIPT = 'check-chrome-inventory.mjs', IN_LIB = 'lib/js-comments.mjs'
for (const m of list) {
  const nScript = occurrences(original, m.anchor), nLib = occurrences(originalLib, m.anchor)
  const changed = m.anchor !== m.repl
  // exactly once in exactly one of the two files, and the text changes
  if (nScript + nLib !== 1 || !changed) { problems++; say(`ANCHOR  ${m.id} ${m.name}: found ${nScript} time(s) in the script and ${nLib} in the scanner module (exactly 1 in total is required), changes the text: ${changed}`); continue }
  m.in = nScript === 1 ? 'script' : 'lib'
  if (m.oracle === 'red' && m.in !== 'lib') { problems++; say(`ANCHOR  ${m.id}: declared oracle-red but the anchor is not in the scanner module, which is all the oracle reads`); continue }
  const dir = join(tmp, m.id); mkdirSync(join(dir, 'lib'), { recursive: true })
  const mutated = m.in === 'script' ? original.replace(m.anchor, () => m.repl) : originalLib.replace(m.anchor, () => m.repl)
  if (mutated === (m.in === 'script' ? original : originalLib)) { problems++; say(`ANCHOR  ${m.id}: the mutated copy is byte-identical to the original`); continue }
  // BOTH files go into the copy: the script imports ./lib/js-comments.mjs relative to itself
  writeFileSync(join(dir, IN_SCRIPT), m.in === 'script' ? mutated : original)
  writeFileSync(join(dir, IN_LIB), m.in === 'lib' ? mutated : originalLib)
  const file = join(dir, m.in === 'script' ? IN_SCRIPT : IN_LIB)
  const chk = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (chk.status !== 0) { problems++; say(`ANCHOR  ${m.id} ${m.name}: the mutated copy does not parse: ${String(chk.stderr).split('\n').find(l => /Error/.test(l)) || ''}`) }
}
if (problems) { say(`ABORT  ${problems} problem(s) in the mutation list; nothing was run`); finish(2) }
say(`ANCHORS  each found exactly once in exactly one of the two files (${list.filter(m => m.in === 'lib').length} in the scanner module, ${list.filter(m => m.in === 'script').length} in the script), each changing the text, each mutated copy parsing: ${list.length} of ${list.length}`)
if (anchorsOnly) finish(0)

// ── baseline: the script as it is ───────────────────────────────────────────
base = await selfTest(target)
baseOracle = await oracleRun(targetLib)
const baseLive = {}
for (const fx of Object.keys(FIXTURES)) baseLive[fx] = await live(target, fx, 'base')
const baseLiveOk = Object.keys(FIXTURES).every(fx => meets(baseLive[fx], fx))
say(`BASELINE  self-test ${base.passes} PASS, ${base.fails.length} FAIL (exit ${base.exit}); oracle compared ${baseOracle.compared}, mismatches ${baseOracle.mismatches}; live fixtures as expected: ${Object.keys(FIXTURES).map(fx => `${fx} ${meets(baseLive[fx], fx)}`).join(', ')}`)
if (!(base.exit === 0 && base.fails.length === 0 && baseOracle.exit === 0 && baseOracle.mismatches === 0 && baseLiveOk)) {
  for (const fx of Object.keys(FIXTURES)) if (!meets(baseLive[fx], fx)) say(`  fixture ${fx} exit ${baseLive[fx].exit}:\n${baseLive[fx].text.split('\n').slice(0, 8).map(l => '    ' + l).join('\n')}`)
  say('ABORT  the unmodified script does not pass its own instruments; no mutant can be read against that'); finish(2)
}

// ── the mutants, in a small pool ────────────────────────────────────────────
async function runOne(m) {
  const file = join(tmp, m.id, IN_SCRIPT)
  const st = await selfTest(file)
  // the oracle reads only the scanner module's ranges, so it is run for the mutants that are IN the scanner module
  const needOracle = m.in === 'lib' && (m.oracle === 'red' || !m.live)
  const orc = needOracle ? await oracleRun(join(tmp, m.id, IN_LIB))
    : { exit: null, mismatches: null, compared: m.in === 'lib' ? 'not run (live-block mutant)' : 'not run (the mutant is outside the scanner module)', timedOut: false }
  const lv = {}
  if (m.live) for (const fx of m.live) { const r = await live(file, fx, m.id); lv[fx] = { red: !meets(r, fx), exit: r.exit } }
  const crashed = st.exit !== 0 && !st.summary                // the self-test died before its summary line
  const unreached = crashed ? m.selfTest.filter(l => !st.fails.some(f => f.includes(l))) : []
  const missing = crashed ? [] : m.selfTest.filter(l => !st.fails.some(f => f.includes(l)))
  const selfOk = missing.length === 0 && (m.selfTest.length === 0 || st.exit !== 0)
  const orcOk = m.oracle !== 'red' || (orc.exit !== 0 && !orc.timedOut)
  const liveBad = Object.entries(lv).filter(([, v]) => !v.red).map(([k]) => k)
  const asDeclared = selfOk && orcOk && liveBad.length === 0
  const row = {
    id: m.id, name: m.name, asDeclared, selfTestRed: st.fails.length, selfTestExit: st.exit, selfTestTimedOut: st.timedOut, selfTestCrashed: crashed,
    declared: m.selfTest, missing, unreachedBecauseCrashed: unreached, extraRed: st.fails.filter(f => !m.selfTest.some(l => f.includes(l))),
    oracleMismatches: orc.mismatches, oracleExit: orc.exit, oracleDeclared: m.oracle, live: lv, liveNotRed: liveBad,
  }
  const o = orc.mismatches === null ? 'n/a' : orc.exit === 0 ? 'green' : `RED ${orc.mismatches}`
  row.line = `${asDeclared ? 'CAUGHT ' : 'MISSED '} ${m.id} ${m.name.padEnd(56)} self-test red ${String(st.fails.length).padStart(2)}${crashed ? ' (CRASHED before its summary)' : ''}${st.timedOut ? ' (TIMED OUT)' : ''} declared ${m.selfTest.length}${missing.length ? ` MISSING: ${missing.join(' | ')}` : ''}  oracle ${o}${m.oracle === 'red' ? ' (declared red)' : ''}${Object.keys(lv).length ? '  live ' + Object.entries(lv).map(([k, v]) => `${k}:${v.red ? 'red' : 'NOT RED'}`).join(',') : ''}`
  return row
}
const results = new Array(list.length)
let next = 0
await Promise.all(Array.from({ length: Math.min(jobs, list.length) }, async () => {
  for (;;) { const k = next++; if (k >= list.length) return; results[k] = await runOne(list[k]); process.stderr.write('.') }
}))
process.stderr.write('\n')
rows = results
for (const r of rows) say(r.line)
const caught = rows.filter(r => r.asDeclared).length
const survivors = rows.filter(r => !r.asDeclared).map(r => r.id)
say(`RESULT  ${caught} of ${rows.length} mutants as declared${survivors.length ? `; NOT as declared: ${survivors.join(', ')}` : ''}; anchors unique and applied ${list.length} of ${list.length}; baseline clean`)
finish(caught === rows.length ? 0 : 1)
