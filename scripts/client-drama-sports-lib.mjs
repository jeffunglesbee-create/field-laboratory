// The client's DRAMA_BACKFILL_SPORTS, read from the client's own text (jubilant-bassoon src/legacy/field.js) by a strict reader.
//
// WHAT IT READS. The array the client sends to the relay as `?sport=` (GET /archive/drama-missing) and tests every row against before it asks for a summary. The text is
//
//   const DRAMA_BACKFILL_SPORTS = [
//     'MLB',
//     'FIFA World Cup',
//     ...
//   ];
//
// One single-quoted label per line, each line ending in a comma or not, an optional // comment after it, blank lines and whole-line comments between. Anything else inside the
// brackets (a spread, a template literal, a double-quoted label, a label with a backslash or a quote in it, two labels on a line) makes the reading VOID with the line named. It is
// not evaluated: the file is the client's, the reader runs in this repository's CI, and a list that is not plain text is a list this reader has not read.
//
// WHY ONE READER. scripts/probe-drama-missing-sport-filter.mjs sends the client's exact request to the live relay and scripts/check-client-drama-sports.mjs holds the list to the
// relay's label tables. Both need the same labels, and a second reading that disagreed with the first would be a check measuring something else.
//
// Returns { labels, line, lines } on success (line is the 1-based line of the declaration, lines the number of text lines the list spans) or { void: reason }.
export const START = 'const DRAMA_BACKFILL_SPORTS = ['
export const END = '];'

const count = (text, s) => text.split(s).length - 1
const LABEL_LINE = /^\s*'([^'\\\r\n]*)'\s*,?\s*(?:\/\/.*)?$/

export function clientSports(src) {
  if (typeof src !== 'string') return { void: 'the client text is not a string' }
  const n = count(src, START)
  if (n !== 1) return { void: `src/legacy/field.js: the declaration ${JSON.stringify(START)} occurs ${n} times, not once, so the list cannot be told from another` }
  const a = src.indexOf(START)
  const afterStart = src.slice(a + START.length)
  const eol = afterStart.indexOf('\n')
  if (eol < 0 || afterStart.slice(0, eol).trim() !== '') return { void: 'src/legacy/field.js: the declaration is not followed by a line break, so the list is not one label per line' }
  const startLine = src.slice(0, a).split('\n').length
  const body = afterStart.slice(eol + 1).split('\n')
  const labels = []
  for (let i = 0; i < body.length; i++) {
    const raw = body[i].replace(/\r$/, '')
    if (raw.trim() === '' || /^\s*\/\//.test(raw)) continue
    if (raw.trim() === END) return { labels, line: startLine, lines: i + 2 }
    const m = LABEL_LINE.exec(raw)
    if (!m) return { void: `src/legacy/field.js line ${startLine + 1 + i}: ${JSON.stringify(raw.trim().slice(0, 80))} is not one single-quoted label, so the list is not plain text` }
    labels.push(m[1])
  }
  return { void: `src/legacy/field.js: the list that starts on line ${startLine} has no closing ${JSON.stringify(END)} line` }
}
