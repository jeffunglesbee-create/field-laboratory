#!/usr/bin/env node
// FIXTURE JUDGE for the four self-test checks added to jubilant-bassoon's scripts/check-chrome-inventory.mjs after
// the first mutation run (see chrome-inventory-lexer-mutation-first-run-2026-12-08.txt): a fixture is only worth
// writing if it is VALID JavaScript and means what it claims, and the person who wrote it is the wrong judge.
// espree is the judge. Each row prints what the fixture should yield, what espree yields (comments only; a hashbang
// is not a comment), and what the scanner yields, and the run exits 1 if any row differs.
//
// usage: node chrome-inventory-new-fixtures-2026-12-08.mjs [--client DIR] [--module FILE]
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'

const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const client = resolve(opt('--client', '/home/user/jubilant-bassoon'))
const mod = resolve(opt('--module', join(client, 'scripts/check-chrome-inventory.mjs')))
const espree = createRequire(join(client, 'package.json'))('espree')
const { jsCommentRanges } = await import(pathToFileURL(mod).href)

const F = {
  'number then division, with a // inside a string': ['n = 1.5 / 2 + "http://x" // c', ['// c']],
  'a comment after an inner template, inside the outer substitution': ['`${ `x` /* c1 */ } ` // c2', ['/* c1 */', '// c2']],
  'a hashbang line holding a quote': ["#!/usr/bin/env node 'x\n// c", ['// c']],
  'a { after => is a block': ['f = () => {}\n/[/*]/.test(s) // c', ['// c']],
  'a { after ; is a block': ['a;\n{}\n/[/*]/.test(s) // c', ['// c']],
  'a { after { is a block': ['if (a) { {}\n/[/*]/.test(s) // c\n}', ['// c']],
}
let bad = 0
for (const [name, [src, want]] of Object.entries(F)) {
  let es, sc
  try { es = espree.parse(src, { ecmaVersion: 'latest', sourceType: 'script', comment: true, range: true }).comments.filter(c => c.type === 'Line' || c.type === 'Block').map(c => src.slice(c.range[0], c.range[1])) } catch (e) { es = 'ESPREE THREW: ' + e.message }
  try { sc = jsCommentRanges(src).map(([a, b]) => src.slice(a, b)) } catch (e) { sc = 'SCANNER THREW: ' + e.message }
  const ok = JSON.stringify(es) === JSON.stringify(want) && JSON.stringify(sc) === JSON.stringify(want)
  if (!ok) bad++
  console.log(`${ok ? 'OK     ' : 'DIFFERS'} ${name}: want ${JSON.stringify(want)} | espree ${JSON.stringify(es)} | scanner ${JSON.stringify(sc)}`)
}
console.log(`${bad ? 'FAIL' : 'PASS'}  ${Object.keys(F).length - bad} of ${Object.keys(F).length} fixtures are valid JavaScript and mean what they claim`)
process.exit(bad ? 1 : 0)
