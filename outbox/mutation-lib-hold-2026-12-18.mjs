// Holds the writer of the watched source of `scripts/mutation-lib.mjs --self-test` between the truncate and the write. It reproduces the failure of
// lab verify run 50212179909 (attempt 1, 2026-12-18) and shows that the fix survives the same hold. The record is
// `outbox/cc-session-2026-12-18-mutation-lib-flake-fix.md`; the runs it made are `outbox/mutation-lib-hold-2026-12-18.txt`.
//
// Use, from the repository root:
//   HOLD_MODE=one|all HOLD_MS=<ms> node --import ./outbox/mutation-lib-hold-2026-12-18.mjs scripts/mutation-lib.mjs --self-test
//
// A string write to a file whose name starts with `src.txt`, inside a directory whose path contains `/mutlib-` (the self-test's own work directory, and
// the name of the watched source or of the sibling that is renamed over it), is replaced by: open the file for writing (which truncates it), wait HOLD_MS
// with the file empty, write, close. That is a writer the scheduler has stopped between two system calls, which a starved process can be; to anything
// that polls the file, the first visible damage is an empty file.
//
//   HOLD_MODE=one  (the default; HOLD_MS defaults to 290)  only the write of 'clean\n' made while `src.txt` holds 'TYPE_ERROR\n': the restore after a refused
//                  compile, which is the write of the row "the build recovers to clean after a failed compile". Every other write passes through.
//   HOLD_MODE=all  (HOLD_MS defaults to 300)  every string write to such a file.
//
// Coverage is printed on exit: the mode, the hold, how many writes were held, and under which names. `0 write(s) held` means the instrument did not
// apply to that run, and nothing else about that run should be read as a result.
import fs from 'node:fs'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'

const mode = process.env.HOLD_MODE || 'one'
if (mode !== 'one' && mode !== 'all') {
  console.error(`[mutation-lib-hold] HOLD_MODE must be one or all, got ${JSON.stringify(mode)}`)
  process.exit(2)
}
const holdMs = Number(process.env.HOLD_MS || (mode === 'one' ? 290 : 300))
if (!Number.isFinite(holdMs) || holdMs < 1) {
  console.error(`[mutation-lib-hold] HOLD_MS must be a positive number, got ${JSON.stringify(process.env.HOLD_MS)}`)
  process.exit(2)
}
const real = fs.writeFileSync
const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const held = []

const wanted = (p, data) => {
  if (typeof p !== 'string' || typeof data !== 'string') return false
  if (!p.includes('/mutlib-') || !path.basename(p).startsWith('src.txt')) return false
  if (mode === 'all') return true
  if (data !== 'clean\n') return false
  let current = null
  try { current = fs.readFileSync(path.join(path.dirname(p), 'src.txt'), 'utf8') } catch { current = null }
  return current === 'TYPE_ERROR\n'
}

fs.writeFileSync = function (p, data, opts) {
  if (!wanted(p, data)) return real.apply(this, arguments)
  const fd = fs.openSync(p, 'w') // O_TRUNC: the file being written is empty from here
  sleepSync(holdMs)              // the writer is held up
  fs.writeSync(fd, data)
  fs.closeSync(fd)
  held.push(path.basename(p).replace(/\.\d+\.tmp$/, '.<pid>.tmp'))
}
syncBuiltinESMExports()
process.on('exit', () => console.error(`[mutation-lib-hold] mode=${mode} hold=${holdMs} ms: ${held.length} write(s) held between truncate and write${held.length ? `: ${held.join(', ')}` : ''}`))
