#!/usr/bin/env node
// player-intel-bundle.mjs: builds the one file the relay runs for a player's record, from the compiled analyses and the reading of the player tables.
// Player plan step 6 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md).
//
// WHAT IT BUILDS. scripts/player-intel-entry.mjs and everything it imports (scripts/player-intel-input.mjs, build/PlayerIntel.js and the compiled modules and
// Fable library files that one needs), as one file with no import left in it. The relay carries that file byte for byte as src/player-intel.bundle.js, so
// there is one set of analyses and one reading of the tables, not a second copy written by hand.
//
// IT READS build/, A COPY. The file says nothing about src/ until the F# has been compiled (`dotnet fable src/Laboratory.fsproj --outDir build`). What ties
// the tracked file to the source is scripts/check-player-intel.mjs: it runs the tracked file and the fresh build on the same players and fails when any
// answer differs. That check compares answers, not bytes, so a compiler that lays the same code out differently on another machine fails nothing.
//
// Usage:  node scripts/player-intel-bundle.mjs --out <file>      build to a file of the caller's and print its size and sha256
// The tracked copy (test/player-intel.bundle.mjs) and its pin are written by `node scripts/check-player-intel.mjs --write`, which calls `bundle` here.

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build, version } from 'esbuild';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BANNER = [
  '// GENERATED, DO NOT EDIT. One player\'s record: the laboratory\'s analyses (field-laboratory src/PlayerIntel.fs, compiled) and its reading of the relay\'s',
  '// player tables (field-laboratory scripts/player-intel-input.mjs), in one file. Built by field-laboratory scripts/player-intel-bundle.mjs.',
  '// The same bytes are field-laboratory test/player-intel.bundle.mjs and field-relay-nba src/player-intel.bundle.js; a check in each repository fails',
  '// when its copy is not the pinned one. To change anything here, change the laboratory\'s source and build again.',
].join('\n');

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// Nothing in the built file may reach outside it: the relay runs it inside a request, with no file system and no code made from strings.
const OUTSIDE = [['an import', /^\s*import\s|\bimport\(/m], ['a require', /\brequire\(/], ['code made from a string', /\beval\(|new Function\(/]];

/** What a built file has in it that reaches outside it; none when it is whole. */
export const reachesOutside = text => OUTSIDE.filter(([, pattern]) => pattern.test(text)).map(([what]) => what);

/** The one file, as text. `entry` is the file to build from: scripts/player-intel-entry.mjs, unless a check gives another to try the guard. */
export async function bundle(entry = 'scripts/player-intel-entry.mjs') {
  const result = await build({
    absWorkingDir: ROOT,
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    legalComments: 'none',
    banner: { js: BANNER },
    write: false,
    logLevel: 'silent',
  });
  if (result.errors.length > 0 || result.warnings.length > 0) throw new Error(`esbuild: ${JSON.stringify([...result.errors, ...result.warnings].map(m => m.text))}`);
  if (result.outputFiles.length !== 1) throw new Error(`esbuild wrote ${result.outputFiles.length} files, not one`);
  const text = result.outputFiles[0].text;
  const outside = reachesOutside(text);
  if (outside.length > 0) throw new Error(`the built file has ${outside.join(' and ')} in it`);
  return text;
}

export { version };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--out') {
    console.error('usage: node scripts/player-intel-bundle.mjs --out <file>');
    process.exit(2);
  }
  const text = await bundle();
  writeFileSync(resolve(args[1]), text);
  console.log(`player-intel-bundle: ${resolve(args[1])}: ${Buffer.byteLength(text)} bytes, sha256 ${sha256(text)} (esbuild ${version})`);
}
