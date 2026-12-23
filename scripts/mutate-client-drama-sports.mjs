#!/usr/bin/env node
// Rule 90 for scripts/check-client-drama-sports.mjs and the list reader it runs on (scripts/client-drama-sports-lib.mjs): the check is not trusted until it has been made to fail on
// purpose, and each failure it is made to have is declared first.
//
// WHAT IS MUTATED. A copy of the check (family K) or of the list reader (family L) is edited in a temporary directory, beside unmutated copies of the other two files it imports, and the
// copy's own --self-test must turn exactly the declared cases red. A rule weakened, a comparison inverted, a bound moved by one, a guard removed, a printed number swapped: each is a way
// for the check to go on saying PASS (or to go on saying FAIL for the wrong thing) that the self-test is supposed to notice. This is what shows that each self-test case can fail, and
// that no clause of the check is held up by nothing. The check's own cases are fixtures made from the anchors of scripts/check-backfill-soccer-labels.mjs, so they are the input mutants:
// a typo, a label left out, a list of 41, a reason of 7 characters. There is no second family of input mutants here as there is beside the label-coverage check, because that check reads
// the relay's text and this one reads text only through those fixtures and the real run in verify.yml.
//
// DECLARED BEFORE THE FIRST RUN. Every red set below was derived from the code each mutant changes and the fixtures that reach it, in the order the check's text runs, before any mutant
// was executed. Only the unmutated control had run (39 of 39). A set that names a case which does not exist is an ABORT. A set that is wrong is not corrected silently: the session record
// says which set was wrong and why (docs: outbox/cc-session-2026-12-18-lab-client-reader-span.md, Part 5).
//
// GREEN ON PURPOSE (K35, K59), each with its reason in its line: a mutant that no input the check can read tells from the original. A declared green counts as one only if it stays green.
//
// ABORTS (exit 3) unless every anchor of every mutant occurs exactly once in its text and changes it, the declared sets name only cases that exist, and the three files are there. A
// mutant whose anchor did not apply is not a NOT CAUGHT: it is no test at all, and a harness that printed one would let a check pass on clean source (Rule 90's own corollary). EVERY
// ANCHOR IS CHECKED BEFORE ANYTHING RUNS.
//
// THE CONTROL RUNS FIRST. The unmutated copy must pass its own --self-test, print the tally line, and print the same list of cases the harness read from the check's text (exit 0 alone
// is also what a copy that never ran produces). If it does not, the run stops with UNMUTATED in its line and exit 1. scripts/mutate-copy-check.mjs looks for that word, for
// `positive control: the unmutated copy passes` and for `N of N mutations caught`.
//
// THE TEMPORARY DIRECTORY IS THE REAL PATH and is removed on every way out (node reports a copy's import.meta.url as its real path and leaves argv[1] as the symlinked one; the check
// compares real paths, and the control requires the tally line all the same).
//
// SELF-CONTAINED. It reads the three files beside itself and nothing else, and writes only under the temporary directory.
//
//   node scripts/mutate-client-drama-sports.mjs        (no arguments)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { EXCLUDED } from './check-client-drama-sports.mjs'

// S26 and S28 run the real command on checkouts built from the check's own declared tables, so a label named in EXCLUDED reaches them. A mutant that ignores EXCLUDED turns them red only while the table holds one.
const WHEN_EXCLUDED = Object.keys(EXCLUDED).length > 0 ? ['S26', 'S28'] : []

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FILES = { check: 'check-client-drama-sports.mjs', lib: 'client-drama-sports-lib.mjs', labels: 'check-backfill-soccer-labels.mjs' }
const abort = (msg) => { console.error(`ABORT: ${msg}`); process.exit(3) }
if (process.argv.length > 2) abort('usage: node scripts/mutate-client-drama-sports.mjs   (no arguments)')
const read = (f) => { try { return fs.readFileSync(path.join(HERE, f), 'utf8') } catch (e) { return abort(`cannot read ${f}: ${e.message}`) } }
const TEXT = { check: read(FILES.check), lib: read(FILES.lib), labels: read(FILES.labels) }

const R = String.raw
const TALLY = /^self-test: ([1-9]\d*)\/\1; /m
const idsIn = (out) => [...out.matchAll(/^FAIL {2}(S\d+|R-E\w+) /gm)].map((m) => m[1]).sort()
// The cases, read from the check's text: the claims open with ['S..', and the rule fixtures with ['E..', () =>, and print as R-E...
const caseIds = [
  ...[...TEXT.check.matchAll(/^ {2}\['(S\d+)', /gm)].map((m) => m[1]),
  ...[...TEXT.check.matchAll(/^ {2}\['(E\d\w*)', \(\) =>/gm)].map((m) => `R-${m[1]}`),
]
const known = new Set(caseIds)
const ALL = caseIds
const R9 = ALL.filter((id) => id.startsWith('R-'))
const not = (...ids) => ALL.filter((id) => !ids.includes(id))
const ids = (s) => s.split(' ')

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// { id, what, file, from, to, red }  file is 'check' (family K) or 'lib' (family L); red is the declared set of self-test cases that must turn red ([] = declared green, with its reason).
const M = [
  // E2: the list is one the relay's route accepts
  { id: 'K01', what: 'E2a never fires (a label listed twice goes unseen)', file: 'check', from: "{ id: 'E2a', run: ({ labels }) => repeated(labels).map(", to: "{ id: 'E2a', run: ({ labels }) => [].map(", red: ['S09', 'R-E2a'] },
  { id: 'K02', what: 'E2b refuses a label of exactly 64 characters (>= for >)', file: 'check', from: 'l.length < 1 || l.length > LIMITS.chars', to: 'l.length < 1 || l.length >= LIMITS.chars', red: ['S12'] },
  { id: 'K03', what: 'E2b accepts a label of 65 characters (the bound is one too high)', file: 'check', from: 'l.length < 1 || l.length > LIMITS.chars', to: 'l.length < 1 || l.length > LIMITS.chars + 1', red: ['S12', 'R-E2b'] },
  { id: 'K04', what: 'E2b accepts an empty label (the lower bound is gone)', file: 'check', from: 'l.length < 1 || l.length > LIMITS.chars', to: 'l.length > LIMITS.chars', red: ['S29'] },
  { id: 'K05', what: 'E2c sees only a space at the end of a label (trimEnd for trim)', file: 'check', from: 'labels.filter((l) => l !== l.trim())', to: 'labels.filter((l) => l !== l.trimEnd())', red: ['S10', 'R-E2c'] },
  { id: 'K06', what: 'E2c sees only a space at the start of a label (trimStart for trim)', file: 'check', from: 'labels.filter((l) => l !== l.trim())', to: 'labels.filter((l) => l !== l.trimStart())', red: ['S10'] },
  { id: 'K07', what: "E2d looks for a semicolon, not a comma", file: 'check', from: "labels.filter((l) => l.includes(','))", to: "labels.filter((l) => l.includes(';'))", red: ['S11', 'R-E2d'] },
  { id: 'K08', what: 'E2e refuses a list of exactly 40 labels (>= for >)', file: 'check', from: 'labels.length < 1 || labels.length > LIMITS.labels', to: 'labels.length < 1 || labels.length >= LIMITS.labels', red: ['S13'] },
  { id: 'K09', what: 'E2e accepts a list of 41 labels (the bound is one too high)', file: 'check', from: 'labels.length < 1 || labels.length > LIMITS.labels', to: 'labels.length < 1 || labels.length > LIMITS.labels + 1', red: ['S13', 'R-E2e'] },
  { id: 'K10', what: 'E2e accepts an empty list (the lower bound is gone)', file: 'check', from: 'labels.length < 1 || labels.length > LIMITS.labels', to: 'labels.length > LIMITS.labels', red: ['S14'] },
  { id: 'K11', what: 'the label-length limit is 63, not 64', file: 'check', from: '{ labels: 40, chars: 64 }', to: '{ labels: 40, chars: 63 }', red: ['S12'] },
  { id: 'K12', what: 'the label-count limit is 39, not 40', file: 'check', from: '{ labels: 40, chars: 64 }', to: '{ labels: 39, chars: 64 }', red: ['S13'] },
  // E3: every label on the list is one the relay writes
  { id: 'K13', what: 'E3 never fires (a typo goes unseen)', file: 'check', from: 'labels.filter((l) => !soccer.includes(l) && !Object.hasOwn(nonSoccer, l)).map(', to: '[].map(', red: ['S02', 'S15', 'S27', 'R-E3'] },
  { id: 'K14', what: "E3 forgets the client's own non-soccer labels (MLB on the list is a violation)", file: 'check', from: '!soccer.includes(l) && !Object.hasOwn(nonSoccer, l))', to: '!soccer.includes(l))', red: not('S13', 'S14', 'S17', 'S20', 'S21', 'S22', 'S23', 'S24', 'S25', 'R-E2e', 'R-E3') },
  { id: 'K15', what: 'E3 accepts any label the relay writes in any sport (NBA is on the list and passes)', file: 'check', from: "{ id: 'E3', run: ({ labels, soccer, nonSoccer }) => labels.filter((l) => !soccer.includes(l) &&", to: "{ id: 'E3', run: ({ labels, written, nonSoccer }) => labels.filter((l) => !written.includes(l) &&", red: ['S15'] },
  // E4: every soccer label the relay writes is on the list or left out by name
  { id: 'K16', what: 'E4 never fires (a soccer label left out of the list goes unseen)', file: 'check', from: 'soccer.filter((l) => !labels.includes(l) && !Object.hasOwn(excluded, l)).map(', to: '[].map(', red: ['S03', 'S26', 'S27', 'R-E4'] },
  { id: 'K17', what: 'E4 ignores EXCLUDED (a label named there is still a violation)', file: 'check', from: 'soccer.filter((l) => !labels.includes(l) && !Object.hasOwn(excluded, l))', to: 'soccer.filter((l) => !labels.includes(l))', red: ['S04', 'S05', 'S06', 'S14', ...WHEN_EXCLUDED] },
  { id: 'K18', what: 'the repair line is printed on every run, a pass too', file: 'check', from: "if (violations.some((v) => v.rule === 'E4')) lines.push(", to: 'if (true) lines.push(', red: ['S01', 'S02'] },
  { id: 'K19', what: 'the repair line is printed for any violation, not only E4', file: 'check', from: "if (violations.some((v) => v.rule === 'E4')) lines.push(", to: 'if (violations.length > 0) lines.push(', red: ['S02'] },
  { id: 'K20', what: 'the repair line is never printed', file: 'check', from: "if (violations.some((v) => v.rule === 'E4')) lines.push(", to: 'if (false) lines.push(', red: ['S03', 'S27'] },
  // E5: EXCLUDED is honest
  { id: 'K21', what: 'E5 does not see a stale entry (a label the relay does not write)', file: 'check', from: "...(soccer.includes(label) ? [] : [{ label, why: 'is named in EXCLUDED but is not a soccer label the relay writes, so the entry is stale' }]),", to: '', red: ['S07', 'R-E5'] },
  { id: 'K22', what: 'E5 does not see a contradiction (an entry for a label that is on the list)', file: 'check', from: "...(labels.includes(label) ? [{ label, why: 'is named in EXCLUDED and is on the list, so the two contradict' }] : []),", to: '', red: ['S08'] },
  { id: 'K23', what: 'E5 does not ask for a reason', file: 'check', from: "typeof reason === 'string' && reason.trim().length >= 8 ? [] :", to: 'true ? [] :', red: ['S05', 'S06'] },
  { id: 'K24', what: 'the reason floor is 7 characters, not 8', file: 'check', from: 'reason.trim().length >= 8', to: 'reason.trim().length >= 7', red: ['S06'] },
  { id: 'K25', what: 'the reason floor is 9 characters, not 8', file: 'check', from: 'reason.trim().length >= 8', to: 'reason.trim().length >= 9', red: ['S06'] },
  { id: 'K26', what: 'a reason is not trimmed before it is counted (spaces count as characters)', file: 'check', from: "typeof reason === 'string' && reason.trim().length >= 8", to: "typeof reason === 'string' && reason.length >= 8", red: ['S06'] },
  { id: 'K27', what: 'a reason is not tested for being a string (a missing one throws)', file: 'check', from: "typeof reason === 'string' && reason.trim().length >= 8 ? [] :", to: 'reason.trim().length >= 8 ? [] :', red: ['S05'] },
  // E6: each non-soccer label of the client is one the relay writes
  { id: 'K28', what: 'E6 never fires (MLB on the list with no MLB row in the relay goes unseen)', file: 'check', from: 'Object.keys(nonSoccer).filter((l) => !written.includes(l)).map(', to: '[].map(', red: ['S16', 'R-E6'] },
  { id: 'K29', what: 'E6 asks the soccer labels, not every label LEAGUES carries (MLB is a baseball row)', file: 'check', from: "{ id: 'E6', run: ({ written, nonSoccer }) => Object.keys(nonSoccer).filter((l) => !written.includes(l))", to: "{ id: 'E6', run: ({ soccer, nonSoccer }) => Object.keys(nonSoccer).filter((l) => !soccer.includes(l))", red: not('S13', 'S16', 'S20', 'S21', 'S22', 'S23', 'S24', 'S25', 'R-E2e', 'R-E6') },
  { id: 'K30', what: 'the labels LEAGUES carries are read from its soccer rows only (the same blindness by another route)', file: 'check', from: 'written: [...new Set(rows.map((r) => r.label))]', to: "written: [...new Set(rows.filter((r) => r.sport === 'soccer').map((r) => r.label))]", red: not('S13', 'S16', 'S20', 'S21', 'S22', 'S23', 'S24', 'S25', 'R-E2e', 'R-E6') },
  // what is VOID, and what a VOID carries
  { id: 'K31', what: "a client text that could not be read is not VOID (the rules run on nothing and throw)", file: 'check', from: '  if (c.void) return voided([c.void])\n', to: '', red: ['S20', 'S21'] },
  { id: 'K32', what: "a relay text that could not be read is not VOID (the rules run on nothing and throw)", file: 'check', from: '  if (r.void) return voided(r.void)\n', to: '', red: ['S22', 'S23', 'S24', 'S25'] },
  { id: 'K33', what: "the label-coverage check's own VOID is not carried (the run goes on with texts it could not read twice)", file: 'check', from: "  if (lab.code === 2) return { void: lab.lines.filter((l) => l.startsWith('VOID')).map((l) => `the label-coverage check cannot read the relay's tables twice: ${l.replace(/^VOID\\s+/, '')}`) }\n", to: '', red: ['S22', 'S23', 'S25'] },
  { id: 'K34', what: 'the tie between the two counts of soccer labels is removed', file: 'check', from: "  if (soccer.length !== lab.checked) return { void: [`this check reads ${soccer.length} distinct soccer labels in the relay's tables and the label-coverage check reports ${lab.checked}: one reading is blind to a label`] }\n", to: '', red: ['S24'] },
  { id: 'K35', what: "EQUIVALENT: the tie compares with the label-coverage check's text-scan count, not its evaluated count (a run that reaches the tie has the two equal: they differ only when its readings disagree, which it turns VOID before this line, and the stub of S24 sets them equal)", file: 'check', from: 'if (soccer.length !== lab.checked)', to: 'if (soccer.length !== lab.of)', red: [] },
  { id: 'K36', what: 'the soccer labels of the two tables are not de-duplicated (every label is counted twice)', file: 'check', from: "const soccer = [...new Set([...rows.filter((r) => r.sport === 'soccer').map((r) => r.label), ...Object.values(table)])].sort()", to: "const soccer = [...rows.filter((r) => r.sport === 'soccer').map((r) => r.label), ...Object.values(table)].sort()", red: not('S20', 'S21', 'S22', 'S23', 'S25') },
  { id: 'K60', what: "the label-coverage check's FAIL (a soccer label its classifier does not call soccer) is treated as a VOID here", file: 'check', from: 'if (lab.code === 2) return', to: 'if (lab.code !== 0) return', red: ['S30'] },
  { id: 'K61', what: "the label-coverage check's VOID reason is carried with its own VOID prefix", file: 'check', from: R`l.replace(/^VOID\s+/, '')`, to: 'l', red: ['S25'] },
  { id: 'K62', what: "the label-coverage check's VOID reasons are filtered out (a VOID with no reason)", file: 'check', from: "lab.lines.filter((l) => l.startsWith('VOID'))", to: "lab.lines.filter((l) => l.startsWith('x'))", red: ['S25'] },
  // what is printed, and the exit code
  { id: 'K37', what: 'the count of soccer labels on the list is the count of the client\'s labels', file: 'check', from: 'const listed = r.soccer.filter((l) => c.labels.includes(l)).length', to: 'const listed = c.labels.length', red: ['S01', 'S03', 'S04', 'S08'] },
  { id: 'K38', what: 'the count of labels left out by name includes a label that is also on the list', file: 'check', from: 'const left = r.soccer.filter((l) => !c.labels.includes(l) && Object.hasOwn(excluded, l)).length', to: 'const left = r.soccer.filter((l) => Object.hasOwn(excluded, l)).length', red: ['S08'] },
  { id: 'K39', what: 'the count of labels that are neither listed nor left out forgets the ones left out', file: 'check', from: '${r.soccer.length - listed - left} neither', to: '${r.soccer.length - listed} neither', red: ['S04'] },
  { id: 'K40', what: 'the coverage line says "label" for none and "labels" for one', file: 'check', from: "Object.keys(nonSoccer).length === 1 ? '' : 's'", to: "Object.keys(nonSoccer).length === 0 ? '' : 's'", red: ['S01', 'S13'] },
  { id: 'K41', what: 'the verdict line says "1 violations" and "3 violation"', file: 'check', from: "violation${violations.length === 1 ? '' : 's'}", to: "violation${violations.length === 1 ? 's' : ''}", red: ['S02', 'S27'] },
  { id: 'K42', what: 'the verdict line lists a rule once per violation, not once', file: 'check', from: "[...new Set(violations.map((v) => v.rule))].join(', ')", to: "violations.map((v) => v.rule).join(', ')", red: ['S27'] },
  { id: 'K43', what: 'a violation does not change the exit code (every run says 0)', file: 'check', from: 'code: violations.length === 0 ? 0 : 1, labels:', to: 'code: 0, labels:', red: [...ids('S02 S03 S05 S06 S07 S08 S09 S10 S11 S12 S13 S14 S15 S16 S26 S27 S29'), ...R9] },
  { id: 'K44', what: 'the rules-run line names a rule that was switched off', file: 'check', from: "RULES.map((x) => x.id).filter((id) => !disable.includes(id)).join(' ')", to: "RULES.map((x) => x.id).join(' ')", red: R9 },
  { id: 'K45', what: 'a rule is counted as run before the switch-off is looked at', file: 'check', from: '    if (disable.includes(rule.id)) continue\n    ran[rule.id] = (ran[rule.id] || 0) + 1\n', to: '    ran[rule.id] = (ran[rule.id] || 0) + 1\n    if (disable.includes(rule.id)) continue\n', red: R9 },
  { id: 'K46', what: 'switching a rule off changes nothing (the switch is ignored)', file: 'check', from: 'if (disable.includes(rule.id)) continue', to: 'if (false) continue', red: R9 },
  { id: 'K56', what: 'a VOID exits 1, the code of a violation', file: 'check', from: 'const voided = (why) => ({ code: 2,', to: 'const voided = (why) => ({ code: 1,', red: ['S20', 'S21', 'S22', 'S23', 'S24', 'S25', 'S26'] },
  { id: 'K57', what: 'the relay-tables line prints the line of the labels table where the cron table is', file: 'check', from: 'LEAGUES (${INDEX} line ${r.linesL}, the cron table)', to: 'LEAGUES (${INDEX} line ${r.linesT}, the cron table)', red: ['S01'] },
  { id: 'K58', what: 'the relay-tables line swaps the number of soccer rows and the number of rows', file: 'check', from: '${r.nSoccerRows} soccer rows of ${r.nRows}', to: '${r.nRows} soccer rows of ${r.nSoccerRows}', red: ['S01'] },
  { id: 'K59', what: "EQUIVALENT: the denominator of the coverage line is the evaluated count, not the label-coverage check's text-scan count (the two readings agreed label for label, or the run was VOID, so they cannot differ on a run that prints the line)", file: 'check', from: 'against ${r.soccer.length} of ${r.of} relay soccer labels', to: 'against ${r.soccer.length} of ${r.soccer.length} relay soccer labels', red: [] },
  // the command
  { id: 'K47', what: 'a source that cannot be read is not VOID at the command (the check goes on with the error object)', file: 'check', from: 'return why.length ? voided(why) : analyse(cl, idx, bf, opts)', to: 'return analyse(cl, idx, bf, opts)', red: ['S26'] },
  { id: 'K48', what: 'the command exits 0 whatever the verdict', file: 'check', from: 'process.exit(r.code)', to: 'process.exit(0)', red: ['S26'] },
  { id: 'K49', what: 'a usage error exits 1, the code of a violation', file: 'check', from: 'process.exit(3)', to: 'process.exit(1)', red: ['S28'] },
  { id: 'K50', what: 'an unknown flag beside good directories is not a usage error', file: 'check', from: 'if (bad.length || !client || !relay ||', to: 'if (!client || !relay ||', red: ['S28'] },
  { id: 'K51', what: '--client may be missing (the command throws instead of printing the usage)', file: 'check', from: 'if (bad.length || !client || !relay ||', to: 'if (bad.length || !relay ||', red: ['S28'] },
  { id: 'K52', what: '--relay may be missing (the command throws instead of printing the usage)', file: 'check', from: 'if (bad.length || !client || !relay ||', to: 'if (bad.length || !client ||', red: ['S28'] },
  { id: 'K53', what: "a flag is accepted as the value of --client", file: 'check', from: "client.startsWith('--') || relay.startsWith('--')", to: "relay.startsWith('--')", red: ['S28'] },
  { id: 'K54', what: "a flag is accepted as the value of --relay", file: 'check', from: "client.startsWith('--') || relay.startsWith('--')", to: "client.startsWith('--')", red: ['S28'] },
  { id: 'K55', what: 'the usage line goes to stdout, not stderr', file: 'check', from: "console.error('usage:", to: "console.log('usage:", red: ['S28'] },
  // family L: the list reader
  { id: 'L01', what: 'a declaration that occurs twice is not VOID', file: 'lib', from: 'if (n !== 1) return { void:', to: 'if (n < 1) return { void:', red: ['S20'] },
  { id: 'L02', what: 'a declaration that occurs nowhere is not VOID for that reason', file: 'lib', from: 'if (n !== 1) return { void:', to: 'if (n > 1) return { void:', red: ['S20'] },
  { id: 'L03', what: 'a whole-line comment inside the list is read as a label line', file: 'lib', from: R`if (raw.trim() === '' || /^\s*\/\//.test(raw)) continue`, to: R`if (raw.trim() === '') continue`, red: ['S19'] },
  { id: 'L04', what: 'a blank line inside the list is read as a label line', file: 'lib', from: R`if (raw.trim() === '' || /^\s*\/\//.test(raw)) continue`, to: R`if (/^\s*\/\//.test(raw)) continue`, red: ['S19'] },
  { id: 'L05', what: 'a trailing // comment after a label is not allowed', file: 'lib', from: R`const LABEL_LINE = /^\s*'([^'\\\r\n]*)'\s*,?\s*(?:\/\/.*)?$/`, to: R`const LABEL_LINE = /^\s*'([^'\\\r\n]*)'\s*,?\s*$/`, red: ['S19'] },
  { id: 'L06', what: 'a comma after every label is required (the last label of a list has none)', file: 'lib', from: R`const LABEL_LINE = /^\s*'([^'\\\r\n]*)'\s*,?\s*(?:\/\/.*)?$/`, to: R`const LABEL_LINE = /^\s*'([^'\\\r\n]*)'\s*,\s*(?:\/\/.*)?$/`, red: ['S19'] },
  { id: 'L07', what: 'the closing bracket must start in column 0', file: 'lib', from: 'if (raw.trim() === END) return', to: 'if (raw === END) return', red: ['S19'] },
  { id: 'L08', what: 'the number of lines the list spans is one short', file: 'lib', from: 'lines: i + 2', to: 'lines: i + 1', red: ['S01'] },
  { id: 'L09', what: 'the line of the declaration is one too high', file: 'lib', from: R`const startLine = src.slice(0, a).split('\n').length`, to: R`const startLine = src.slice(0, a).split('\n').length + 1`, red: ['S01'] },
  { id: 'L10', what: 'a list that never closes is returned as read', file: 'lib', from: 'return { void: `src/legacy/field.js: the list that starts on line ${startLine} has no closing ${JSON.stringify(END)} line` }', to: 'return { labels, line: startLine, lines: body.length }', red: ['S21'] },
  { id: 'L11', what: 'a label on the declaration line itself is skipped, not refused', file: 'lib', from: "if (eol < 0 || afterStart.slice(0, eol).trim() !== '') return {", to: 'if (eol < 0) return {', red: ['S21'] },
  { id: 'L12', what: 'a text that is not a string is not VOID (the reader throws)', file: 'lib', from: "  if (typeof src !== 'string') return { void: 'the client text is not a string' }\n", to: '', red: ['S20'] },
]

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
for (const m of M) for (const id of m.red) if (!known.has(id)) abort(`${m.id} declares ${id}, which is not a case of ${FILES.check}`)
if (new Set(M.map((m) => m.id)).size !== M.length) abort('duplicate mutant ids')
for (const m of M) if (!TEXT[m.file] || m.file === 'labels') abort(`${m.id} names the file ${m.file}, which is not mutated here`)
if (caseIds.length === 0) abort(`no case read from ${FILES.check}: the harness does not know its subject`)

/** The text of the mutant's file with its edit applied, or an ABORT: the anchor must occur exactly once and change the text. */
const apply = (m) => {
  const src = TEXT[m.file]
  const n = src.split(m.from).length - 1
  if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times in ${FILES[m.file]}, not once (${JSON.stringify(m.from.slice(0, 70))})`)
  const next = src.replace(m.from, () => m.to)
  if (next === src) abort(`${m.id}: the edit changed nothing`)
  return next
}
// EVERY ANCHOR IS CHECKED BEFORE ANYTHING RUNS. A mutant that cannot be applied is no test, and no line printed below may be read as a result until all of them can be.
const MUTATED = new Map(M.map((m) => [m.id, apply(m)]))

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cdsm-')))
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }))
const text = (r) => (r.stdout || '') + (r.stderr || '')
/** A directory holding the three files, with `mutatedFile` replaced by `body`, and the check's --self-test run in it. */
const runIn = (name, mutatedFile, body) => {
  const d = path.join(dir, name)
  fs.mkdirSync(d, { recursive: true })
  for (const k of Object.keys(FILES)) fs.writeFileSync(path.join(d, FILES[k]), k === mutatedFile ? body : TEXT[k])
  return spawnSync(process.execPath, [path.join(d, FILES.check), '--self-test'], { encoding: 'utf8' })
}

// CONTROL: the unmutated copy runs its own self-test and says it reached the end.
const control = runIn('control', null, '')
const controlOut = text(control)
const controlRed = idsIn(controlOut)
const tallied = TALLY.test(controlOut)
if (control.status !== 0 || controlRed.length || !tallied) {
  console.log(`FAIL — the UNMUTATED copy is red, or its --self-test never ran, so no verdict below would be about the mutation (exit ${control.status}, red [${controlRed}], tally line ${tallied ? 'present' : 'ABSENT'})`)
  process.exit(1)
}
// The case list is read twice, from the check's text and from what the unmutated run printed. A case one reading has and the other lacks is a harness that does not know its subject.
const printedIds = [...controlOut.matchAll(/^PASS {2}(S\d+|R-E\w+) /gm)].map((m) => m[1]).sort()
if (JSON.stringify(printedIds) !== JSON.stringify([...caseIds].sort())) {
  console.log(`FAIL — the UNMUTATED run printed ${printedIds.length} cases (${printedIds.join(' ')}) and the check's text lists ${caseIds.length} (${[...caseIds].sort().join(' ')}), so a declared red set could name a case that never runs`)
  process.exit(1)
}
console.log('positive control: the unmutated copy passes')
console.log(`control: ${controlOut.match(TALLY)[0]}(${caseIds.length} cases; the check's text and its printed run list the same ${caseIds.length})`)

let applied = 0
let caught = 0
let stayed = 0
const missed = []
for (const m of M) {
  const r = runIn(m.id, m.file, MUTATED.get(m.id))
  applied += 1
  const out = text(r)
  const red = idsIn(out)
  const declared = [...m.red].sort()
  const same = JSON.stringify(red) === JSON.stringify(declared)
  const ran = TALLY.test(out) || red.length > 0 // a mutant that crashed before the tally is not green: it is a defect of the mutant
  const ok = same && (declared.length === 0 ? r.status === 0 && TALLY.test(out) : r.status !== 0 && ran)
  if (ok) { if (declared.length === 0) stayed += 1; else caught += 1 } else missed.push(m.id)
  const short = (a) => (a.length > 12 ? `${a.slice(0, 12).join(',')},... ${a.length} cases` : a.join(','))
  console.log(`${ok ? 'ok  ' : 'MISS'}  ${m.id} ${m.what}: red [${short(red)}]${ok ? '' : `, declared [${short(declared)}], exit ${r.status}, tally line ${/^self-test: \d+\/\d+; /m.test(out) ? 'present' : 'ABSENT'}${same ? '' : `, declared but not red [${short(declared.filter((x) => !red.includes(x)))}], red but not declared [${short(red.filter((x) => !declared.includes(x)))}]`}`}`)
}

const green = M.filter((m) => m.red.length === 0).length
const need = M.length - green
console.log(`\n${caught} of ${need} mutations caught: each turned exactly its declared set of cases red (a mutant that turned any other set is not counted); ${stayed} of ${green} declared-green mutants (EQUIVALENT, each with its reason in its line) stayed green`)
const covered = new Set(M.flatMap((m) => m.red))
const uncovered = ALL.filter((id) => !covered.has(id))
console.log(`coverage: ${applied} of ${M.length} mutants applied (anchors unique, text changed): ${M.filter((m) => m.file === 'check').length} of the check (${FILES.check}, ${TEXT.check.split('\n').length} lines) and ${M.filter((m) => m.file === 'lib').length} of the list reader (${FILES.lib}, ${TEXT.lib.split('\n').length} lines); ${covered.size} of ${ALL.length} self-test cases are the declared red set of at least one mutant${uncovered.length ? `; no mutant turns red: ${uncovered.join(' ')}` : ''}`)
console.log("not covered: the wording of the FAIL lines other than the first words of E3, E4 and the three clauses of E5; the order of several FAIL lines of one rule; the test runner's own tally and exit lines (the control above and every red set here depend on them, but no mutant of them is run); the check when it is imported rather than run; the two declared tables CLIENT_NON_SOCCER and EXCLUDED (the real run on the real texts in verify.yml reads them, and the self-test builds its checkouts from them); the label-coverage check the check imports (scripts/mutate-backfill-soccer-labels.mjs holds it); the wording of the list reader's VOID reasons; what the real client text and the real relay text hold (the real run reads them)")
process.exit(caught === need && stayed === green && missed.length === 0 ? 0 : 1)
