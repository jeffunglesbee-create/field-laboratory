#!/usr/bin/env node
// Rule 90 for scripts/check-no-bdl.mjs: each mutant of a COPY must turn exactly its declared self-test cases red.
// The red sets below were declared from each mutation's mechanism BEFORE the first run; the guard's case list (N01 to N42) is the other half. A mutant whose declared set is
// empty is an EQUIVALENT: it changes the text and not the behaviour (a speed-up taken out, a safety net that a correct count never reaches, two classes that cannot both match a
// line), and it is declared green so that a reader can see which parts of the guard no case can tell apart, and why.
// ABORTS unless the control self-test is green, each anchor occurs once and changes the text, and the declared sets name only cases that exist.
// scripts/mutate-copy-check.mjs runs this script as it runs every scripts/mutate-*: $TMPDIR behind a symlink, a guard that refuses any write under scripts/, and two more runs
// in which every copy's --self-test exits 1, or exits 0 printing nothing. So the temporary directory is the real path, the control requires the tally line the self-test prints at
// its end (not only exit 0) and stops with UNMUTATED in its line and exit 1, and the directory is removed on every way out.
// Prints its coverage: the mutants exercise the matching, the exemptions, the accounting, the report and the command line. What no mutant touches is listed at the end.
//
// This file names the provider on purpose (the mutants spell the tokens): the guard does not read it (scripts/check-no-bdl.mjs, EXEMPT).
//
//   node scripts/mutate-no-bdl.mjs        (from the repository root)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const FILE = 'scripts/check-no-bdl.mjs'
const SRC = fs.readFileSync(FILE, 'utf8')
const R = String.raw

const ISB64 = R`const isBase64 = (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run) && (run.split('/').length - 1) * 16 <= run.length`
const PRE = R`if (!/bdl|ball/i.test(l)) continue`
const NET = 'if (out.scanned + out.exempt + out.binary + out.unreadable !== out.tracked) {'
const COUNT = 'if (e) { out.exempt += 1; out.exemptBy[e.id]'
const CONST_L = R`  { id: 'const', raw: false, re: /BDL_[A-Za-z0-9_]*/ },`
const IDENT_L = R`  { id: 'ident', raw: false, re: /[A-Za-z0-9_$]bdl|bdl[A-Za-z0-9_$]/i },`
const OWN = R`const OWN_NAMES = /NO-BDL-A|(?<![A-Za-z0-9_$-])(?:check[-:]no-bdl|mutate-no-bdl)(?![A-Za-z0-9_$-])/g`
const WORD_L = R`  { id: 'word', raw: false, re: /(?<![A-Za-z0-9_$])bdl(?![A-Za-z0-9_$])/i },`

// { id, what, from, to, red }  from/to are one string or two parallel lists applied in order; red is the declared set of failing cases ([] = an equivalent: nothing may turn red)
const M = [
  // the five classes: delete one and the plants for it must turn red, or take another label (the guard's cases assert the label, so a demotion is seen)
  { id: 'M01', what: 'the host class never matches', from: R`{ id: 'host', raw: true, re: /ball[\s._-]*dont[\s._-]*lie/i },`, to: R`{ id: 'host', raw: true, re: /(?!)/ },`, red: ['N01', 'N02', 'N32', 'N34'] },
  { id: 'M02', what: 'the host spelling takes no separator (Ball-Dont-Lie, ball dont lie)', from: R`re: /ball[\s._-]*dont[\s._-]*lie/i }`, to: R`re: /balldontlie/i }`, red: ['N02'] },
  { id: 'M03', what: 'the route class never matches (a /bdl route falls to the word class)', from: R`{ id: 'route', raw: true, re: /\/bdl(?![A-Za-z0-9])/i },`, to: R`{ id: 'route', raw: true, re: /(?!)/ },`, red: ['N03', 'N09', 'N12', 'N13', 'N40'] },
  { id: 'M04', what: 'the const class never matches (BDL_ names fall to the ident class)', from: CONST_L, to: R`  { id: 'const', raw: false, re: /(?!)/ },`, red: ['N04', 'N09', 'N11', 'N17', 'N38', 'N40'] },
  { id: 'M05', what: 'the ident class never matches (a name with bdl inside it is read as clean)', from: IDENT_L, to: R`  { id: 'ident', raw: false, re: /(?!)/ },`, red: ['N05', 'N13', 'N37', 'N40', 'N41'] },
  { id: 'M06', what: 'the word class never matches (a standalone BDL is read as clean)', from: WORD_L, to: R`  { id: 'word', raw: false, re: /(?!)/ },`, red: ['N06', 'N14', 'N15', 'N19', 'N41'] },
  { id: 'M07', what: 'const is tried after ident (the order of the classes decides the label)', from: `${CONST_L}\n${IDENT_L}`, to: `${IDENT_L}\n${CONST_L}`, red: ['N04', 'N09', 'N11', 'N17', 'N38', 'N40'] },
  // the rule's own name
  { id: 'M08', what: 'nothing is removed from a line before it is read (the rule name and the names of the guard and its harness are hits)', from: OWN, to: 'const OWN_NAMES = /(?!)/g', red: ['N08', 'N39'] },
  { id: 'M09', what: 'a line that names the rule is skipped whole, whatever else it holds', from: 'const noRule = line.replace(OWN_NAMES, blank)', to: "const noRule = line.includes('NO-BDL-A') ? '' : line", red: ['N09', 'N39'] },
  // base64
  { id: 'M10', what: 'no base64 run is ever removed', from: '(m) => (isBase64(m) ? blank(m) : m)', to: '(m) => m', red: ['N10', 'N36'] },
  { id: 'M11', what: 'every run of 40 characters is taken for base64', from: ISB64, to: 'const isBase64 = () => true', red: ['N13'] },
  { id: 'M12', what: 'a run is base64 without needing a lower-case letter, an upper-case letter and a digit', from: ISB64, to: "const isBase64 = (run) => (run.split('/').length - 1) * 16 <= run.length", red: ['N13'] },
  { id: 'M13', what: 'a path with many slashes is taken for base64', from: ISB64, to: R`const isBase64 = (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run)`, red: ['N13'] },
  { id: 'M14', what: 'the removal starts at 20 characters, not 40', from: R`const B64_RUN = /[A-Za-z0-9+/]{40,}={0,2}/g`, to: R`const B64_RUN = /[A-Za-z0-9+/]{20,}={0,2}/g`, red: ['N37'] },
  { id: 'M15', what: 'the removal starts at 400 characters, not 40', from: R`const B64_RUN = /[A-Za-z0-9+/]{40,}={0,2}/g`, to: R`const B64_RUN = /[A-Za-z0-9+/]{400,}={0,2}/g`, red: ['N10', 'N36'] },
  { id: 'M16', what: 'the route class is read with base64 runs removed (a /bdl inside a long run is hidden)', from: "{ id: 'route', raw: true,", to: "{ id: 'route', raw: false,", red: ['N12'] },
  { id: 'M17', what: 'the host class is read with base64 runs removed', from: "{ id: 'host', raw: true,", to: "{ id: 'host', raw: false,", red: ['N32'] },
  { id: 'M18', what: 'the ident class is read on the whole line (a lockfile integrity string is a hit)', from: "{ id: 'ident', raw: false,", to: "{ id: 'ident', raw: true,", red: ['N10'] },
  { id: 'M19', what: 'the word class is read on the whole line (a +bdl+ inside a run is a hit)', from: "{ id: 'word', raw: false,", to: "{ id: 'word', raw: true,", red: ['N36'] },
  // what is not scanned, by name
  { id: 'M20', what: 'docs/ is scanned', from: "{ id: 'docs/', test: (p) => p.startsWith('docs/'),", to: "{ id: 'docs/', test: (p) => false,", red: ['N18', 'N35'] },
  { id: 'M21', what: 'outbox/ is scanned', from: "{ id: 'outbox/', test: (p) => p.startsWith('outbox/'),", to: "{ id: 'outbox/', test: (p) => false,", red: ['N18'] },
  { id: 'M22', what: 'any path that contains docs/ is exempt (src/docs/, xdocs/)', from: "test: (p) => p.startsWith('docs/'),", to: "test: (p) => p.includes('docs/'),", red: ['N33'] },
  { id: 'M23', what: 'any path that contains outbox/ is exempt (src/outbox/, moutbox/)', from: "test: (p) => p.startsWith('outbox/'),", to: "test: (p) => p.includes('outbox/'),", red: ['N33'] },
  { id: 'M24', what: 'CLAUDE.md is scanned', from: "{ id: 'CLAUDE.md', test: (p) => p === 'CLAUDE.md',", to: "{ id: 'CLAUDE.md', test: (p) => false,", red: ['N19'] },
  { id: 'M25', what: 'HANDOFF.md is scanned', from: "{ id: 'HANDOFF.md', test: (p) => p === 'HANDOFF.md',", to: "{ id: 'HANDOFF.md', test: (p) => false,", red: ['N19'] },
  { id: 'M26', what: 'the guard and its harness are scanned', from: 'test: (p) => p === NAME || p === HARNESS,', to: 'test: (p) => false,', red: ['N20'] },
  { id: 'M27', what: 'the harness is scanned', from: 'test: (p) => p === NAME || p === HARNESS,', to: 'test: (p) => p === NAME,', red: ['N20'] },
  // what is read
  { id: 'M28', what: 'untracked files are read too', from: "['ls-files', '-z']", to: "['ls-files', '-z', '-o', '-c']", red: ['N21'] },
  { id: 'M29', what: 'a binary file is read as text', from: 'if (looksBinary(abs)) { out.binary += 1; continue }', to: 'if (false) { out.binary += 1; continue }', red: ['N22'] },
  { id: 'M30', what: 'a NUL byte does not make a file binary', from: 'return buf.subarray(0, n).includes(0)', to: 'return buf.subarray(0, n).includes(255)', red: ['N22'] },
  { id: 'M31', what: 'a directory that is not a repository is not VOID', from: 'if (top.error || top.status !== 0) return { void:', to: 'if (false) return { void:', red: ['N23'] },
  { id: 'M32', what: 'a subdirectory of a repository is read as if it were the repository', from: 'if (fs.realpathSync(top.stdout.trim()) !== fs.realpathSync(root)) return { void:', to: 'if (false) return { void:', red: ['N31'] },
  { id: 'M33', what: 'a repository with nothing tracked passes', from: 'if (files.length === 0) return { void:', to: 'if (false) return { void:', red: ['N24'] },
  // the accounting
  { id: 'M34', what: 'a file that is not scanned by name is not counted (the net turns it into VOID)', from: COUNT, to: 'if (e) { out.exemptBy[e.id]', red: ['N18', 'N19', 'N20', 'N25', 'N35'] },
  { id: 'M35', what: 'a file that is not scanned by name is not counted and the net is gone (the sum case sees it)', from: [COUNT, NET], to: ['if (e) { out.exemptBy[e.id]', 'if (false) {'], red: ['N18', 'N19', 'N20', 'N25', 'N35'] },
  { id: 'M36', what: 'an unreadable file is counted as scanned', from: 'out.unreadable += 1\n      out.unreadableNames.push(p)', to: 'out.scanned += 1\n      out.unreadableNames.push(p)', red: ['N26'] },
  { id: 'M37', what: 'the unreadable files are not named', from: 'if (r.unreadable) L.push(', to: 'if (false) L.push(', red: ['N26'] },
  // lines, snippets, the pre-filter
  { id: 'M38', what: 'lines are numbered from 0', from: 'line: i + 1,', to: 'line: i,', red: ['N15', 'N17', 'N27', 'N34', 'N38'] },
  { id: 'M39', what: 'the pre-filter looks for bdl only (a host line has none)', from: PRE, to: R`if (!/bdl/i.test(l)) continue`, red: ['N34'] },
  { id: 'M40', what: 'the pre-filter is case sensitive (BDL_API_KEY has no lower-case bdl)', from: PRE, to: R`if (!/bdl|ball/.test(l)) continue`, red: ['N14', 'N15', 'N17', 'N19', 'N20', 'N27', 'N30', 'N33', 'N38'] },
  { id: 'M41', what: 'the snippet is the raw line around the token', from: 'snippet: snippet(l, h.at, h.len)', to: 'snippet: l.slice(Math.max(0, h.at - 20), h.at + h.len + 20)', red: ['N14'] },
  { id: 'M42', what: 'a short run that holds a digit is not masked', from: R`(r.length >= 10 || (r.length >= 4 && /[0-9]/.test(r)) ? '<run>' : r)`, to: R`(r.length >= 10 ? '<run>' : r)`, red: ['N14'] },
  { id: 'M43', what: 'a long run with no digit is not masked', from: R`(r.length >= 10 || (r.length >= 4 && /[0-9]/.test(r)) ? '<run>' : r)`, to: R`((r.length >= 4 && /[0-9]/.test(r)) ? '<run>' : r)`, red: ['N14'] },
  // the report and the command
  { id: 'M44', what: 'the PASS verdict does not say 0 hits', from: "'verdict: PASS: 0 hits'", to: "'verdict: PASS'", red: ['N16', 'N38'] },
  { id: 'M45', what: 'a hit does not change the exit code', from: 'code: r.hits.length === 0 ? 0 : 1', to: 'code: 0', red: ['N17', 'N19', 'N20', 'N30', 'N33', 'N34', 'N38'] },
  { id: 'M46', what: 'VOID exits 1, the code of a hit', from: 'return { lines: L, code: 2 }', to: 'return { lines: L, code: 1 }', red: ['N23', 'N24', 'N31'] },
  { id: 'M47', what: 'the coverage line counts only what was scanned', from: 'checked ${r.scanned + r.exempt + r.binary + r.unreadable} of', to: 'checked ${r.scanned} of', red: ['N35'] },
  { id: 'M48', what: 'the not-covered line is empty', from: "'not covered: files that are not tracked (untracked and ignored); the content of binary files; for const, ident and word, base64 runs of 40 or more characters; the text a build generates; the rule name NO-BDL-A and the names check-no-bdl, check:no-bdl and mutate-no-bdl, which are removed from a line before it is read (any other token on that line still counts)',", to: "'',", red: ['N21', 'N42'] },
  { id: 'M49', what: 'the not-scanned entries and their reasons are not printed', from: 'for (const e of EXEMPT) L.push(', to: 'for (const e of []) L.push(', red: ['N29'] },
  { id: 'M50', what: 'the report prints 41 hits, not 40', from: 'r.hits.slice(0, 40)', to: 'r.hits.slice(0, 41)', red: ['N30'] },
  { id: 'M51', what: 'the command exits 0 whatever the report says', from: 'process.exit(rep.code)', to: 'process.exit(0)', red: ['N38'] },
  { id: 'M52', what: 'the command ignores --root and reads the current directory', from: 'const root = i >= 0 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : process.cwd()', to: 'const root = process.cwd()', red: ['N38', 'N44'] },
  // over-eager: what is clean must stay clean
  { id: 'M53', what: 'the host separator takes any text (ball, dont lie; ball dont tell a lie)', from: R`re: /ball[\s._-]*dont[\s._-]*lie/i }`, to: R`re: /ball[^\n]*dont[^\n]*lie/i }`, red: ['N07'] },
  { id: 'M54', what: 'the word class also takes bd (the L is optional)', from: WORD_L, to: R`  { id: 'word', raw: false, re: /(?<![A-Za-z0-9_$])bdl?(?![A-Za-z0-9_$])/i },`, red: ['N07', 'N28'] },  // N07 and N28 both carry the text "bd l" in a comment; the first run declared N07 alone
  { id: 'M55', what: 'a line that passes the pre-filter and matches no class is reported as a hit', from: 'if (h) hits.push(', to: 'if (true) hits.push(', red: ['N28'] },
  // the names of the guard and its harness: removed whole, from a line, before it is read
  { id: 'M56', what: 'the names of the guard and its harness are not removed (only the rule name is)', from: OWN, to: R`const OWN_NAMES = /NO-BDL-A/g`, red: ['N39'] },
  { id: 'M57', what: 'a name is removed inside a longer name (no check on the character before it)', from: OWN, to: R`const OWN_NAMES = /NO-BDL-A|(?:check[-:]no-bdl|mutate-no-bdl)(?![A-Za-z0-9_$-])/g`, red: ['N41'] },
  { id: 'M58', what: 'a name is removed when a longer name begins with it (no check on the character after it)', from: OWN, to: R`const OWN_NAMES = /NO-BDL-A|(?<![A-Za-z0-9_$-])(?:check[-:]no-bdl|mutate-no-bdl)/g`, red: ['N41'] },
  { id: 'M59', what: 'the npm alias with a colon (check:no-bdl) is not removed', from: OWN, to: R`const OWN_NAMES = /NO-BDL-A|(?<![A-Za-z0-9_$-])(?:check-no-bdl|mutate-no-bdl)(?![A-Za-z0-9_$-])/g`, red: ['N39'] },
  { id: 'M60', what: 'the harness name is not removed', from: OWN, to: R`const OWN_NAMES = /NO-BDL-A|(?<![A-Za-z0-9_$-])(?:check[-:]no-bdl)(?![A-Za-z0-9_$-])/g`, red: ['N39'] },
  { id: 'M61', what: 'a line that holds one of the names is skipped whole, whatever else it holds', from: 'const noRule = line.replace(OWN_NAMES, blank)', to: "const noRule = /check[-:]no-bdl|mutate-no-bdl/.test(line) ? '' : line.replace(OWN_NAMES, blank)", red: ['N40', 'N41'] },
  { id: 'M62', what: 'the report does not say that the names are removed from a line', from: '; the rule name NO-BDL-A and the names check-no-bdl, check:no-bdl and mutate-no-bdl, which are removed from a line before it is read (any other token on that line still counts)', to: '', red: ['N42'] },
  // git's own variables: a named repository is reached by its directory, the caller's own with the variables git was given
  { id: 'M63', what: 'the scratch repositories of the self-test are made with the variables the caller was given', from: "spawnSync('git', args, { cwd, encoding: 'utf8', env: scratchEnv() })", to: "spawnSync('git', args, { cwd, encoding: 'utf8' })", red: ['N43', 'N46'] },
  { id: 'M64', what: 'a named repository is read with the variables the caller was given', from: 'export function scanRepo(root, env = namedRepoEnv()) {', to: 'export function scanRepo(root, env = process.env) {', red: ['N43'] },
  { id: 'M65', what: 'a --root run keeps the variables the caller was given', from: 'i >= 0 && process.argv[i + 1] ? namedRepoEnv() : process.env))', to: 'process.env))', red: ['N44'] },
  { id: 'M66', what: 'a run with no --root drops the variables git was given (the default index is read, not the one the hook names)', from: 'i >= 0 && process.argv[i + 1] ? namedRepoEnv() : process.env))', to: 'namedRepoEnv()))', red: ['N45'] },
  { id: 'M67', what: 'only GIT_DIR is removed (GIT_INDEX_FILE still names the index of the caller)', from: ".filter(([k]) => !/^GIT_/.test(k))", to: ".filter(([k]) => k !== 'GIT_DIR')", red: ['N43', 'N44'] },
  { id: 'M68', what: 'no variable is removed', from: ".filter(([k]) => !/^GIT_/.test(k))", to: '.filter(() => true)', red: ['N43', 'N44'] },
  { id: 'M69', what: 'a scratch repository reads the git configuration of the home directory', from: "({ ...namedRepoEnv(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' })", to: '({ ...namedRepoEnv() })', red: ['N46'] },
  // EQUIVALENTS: declared green. Each says why no case can tell it from the original.
  { id: 'E01', what: 'EQUIVALENT: the pre-filter is removed (it only skips lines the classes would reject anyway; it is a speed-up)', from: `    ${PRE} // a line with neither spelling cannot hold a hit; the cheap test keeps a 2 MB single-line page fast\n`, to: '', red: [] },
  { id: 'E02', what: 'EQUIVALENT: the accounting net alone is removed (a correct count never reaches it; M34 shows it turning a wrong count into VOID)', from: NET, to: 'if (false) {', red: [] },
  { id: 'E03', what: 'EQUIVALENT: ident and word are tried the other way round (no line matches both: one needs a letter beside bdl, the other forbids it)', from: `${IDENT_L}\n${WORD_L}`, to: `${WORD_L}\n${IDENT_L}`, red: [] },
  { id: 'E04', what: 'EQUIVALENT: the binary test reads 4000 bytes, not 8000 (no fixture has its first NUL beyond 4000)', from: ['Buffer.alloc(8000)', 'fs.readSync(fd, buf, 0, 8000, 0)'], to: ['Buffer.alloc(4000)', 'fs.readSync(fd, buf, 0, 4000, 0)'], red: [] },
]

const idsIn = (out) => [...out.matchAll(/^FAIL {2}(N\d+) /gm)].map((m) => m[1]).sort()
const caseIds = [...SRC.matchAll(/^\s*\['(N\d+)', '/gm)].map((m) => m[1])
const known = new Set(caseIds)
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }

for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILE}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')

// THE TEMPORARY DIRECTORY IS THE REAL PATH, and it is removed on every way out. Reached through a symlink (macOS's $TMPDIR is under /var, which is one; scripts/mutate-copy-check.mjs runs
// this script with $TMPDIR behind one) node reports a copy's import.meta.url as its real path and leaves process.argv[1] as the symlinked one: a copy that tests whether it is the entry point
// by comparing them would skip its own self-test and exit 0 printing nothing. The guard compares real paths; the control below requires the tally line all the same.
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nobdlm-')))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
const run = (f) => spawnSync(process.execPath, [f, '--self-test'], { encoding: 'utf8' })
const copy = path.join(dir, 'control.mjs')
fs.writeFileSync(copy, SRC)
// POSITIVE CONTROL, and it must SEE A RUN. Exit 0 and no red case is also what a copy that never ran produces, so the tally line the self-test prints when it reached its end is required.
// Stopping here prints UNMUTATED in a line of its own and exits 1: scripts/mutate-copy-check.mjs looks for both.
const TALLY = /^self-test: ([1-9]\d*)\/\1$/m
const control = run(copy)
const controlOut = (control.stdout || '') + (control.stderr || '')
const controlRed = idsIn(controlOut)
const tallied = TALLY.test(controlOut)
if (control.status !== 0 || controlRed.length || !tallied) {
  console.log(`FAIL — the UNMUTATED copy is red, or its --self-test never ran, so no verdict below would be about the mutation (exit ${control.status}, red [${controlRed}], tally line ${tallied ? 'present' : 'absent'}).`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')
console.log(`control: ${controlOut.match(TALLY)[0]}  (${caseIds.length} cases)`)

let applied = 0
let asDeclared = 0
const lines = []
for (const m of M) {
  const froms = Array.isArray(m.from) ? m.from : [m.from]
  const tos = Array.isArray(m.to) ? m.to : [m.to]
  if (froms.length !== tos.length) abort(`${m.id}: ${froms.length} anchors and ${tos.length} replacements`)
  let text = SRC
  froms.forEach((from, i) => {
    const n = text.split(from).length - 1
    if (n !== 1) abort(`${m.id}: anchor ${i + 1} occurs ${n} times`)
    const next = text.replace(from, () => tos[i])
    if (next === text) abort(`${m.id}: anchor ${i + 1} changed nothing`)
    text = next
  })
  applied += 1
  const f = path.join(dir, `${m.id}.mjs`)
  fs.writeFileSync(f, text)
  const r = run(f)
  const out = (r.stdout || '') + (r.stderr || '')
  const red = idsIn(out)
  const declared = [...m.red].sort()
  const same = JSON.stringify(red) === JSON.stringify(declared)
  const ran = TALLY.test(out) || red.length > 0 // a mutant that crashed before the tally is not green: it is a defect of the mutant
  const ok = same && (declared.length === 0 ? r.status === 0 && TALLY.test(out) : r.status !== 0 && ran)
  if (ok) asDeclared += 1
  const line = `${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: red [${red.join(',')}]${ok ? '' : `, declared [${declared.join(',')}], exit ${r.status}${TALLY.test(out) ? '' : ', no tally line'}`}`
  lines.push(line)
  console.log(line)
}
const equivalents = M.filter((m) => m.red.length === 0).length
console.log(`\n${asDeclared} of ${M.length} mutations caught: each turned exactly its declared red set (a mutant that turned any other set red is not counted); ${equivalents} of them are declared equivalent and must turn none`)
const covered = new Set(M.flatMap((m) => m.red))
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed); ${asDeclared} turned exactly their declared red set; ${covered.size} of ${caseIds.length} cases are the declared red set of at least one mutant${caseIds.filter((c) => !covered.has(c)).length ? ` (not declared by any mutant: ${caseIds.filter((c) => !covered.has(c)).join(', ')})` : ''}`)
console.log('not covered: the process exit when the guard is imported rather than run; the wording of the explanatory lines; what a copy in another repository does with its files (each repository runs this guard on itself and prints its own coverage line); a real commit hook (N43 and N44 set the two variables a hook in a linked worktree sets, and no hook is run by this script)')
process.exit(asDeclared === M.length ? 0 : 1)
