#!/usr/bin/env node
// player-intel-record.mjs: one player's record, made by the laboratory's analyses from an input file, with the check that a preseason match and a match with no
// competition marked change nothing in it.
// Player plan step 5 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "Done when one real player's record is saved and each kind of claim has a case that must
// not produce it", and under "Which matches count": "Done when adding a preseason match and an unmarked match to that player's input changes no claim."
//
// WHAT IT RUNS. The compiled analyses themselves (src/PlayerIntel.fs `recordJson`, read from build/PlayerIntel.js), three times on the same input:
//   1. AS GIVEN. This is the record that is saved.
//   2. WITH TWO MATCHES ADDED after the last one: a preseason match and a match with no competition marked, both with numbers no match of his has (`extras`
//      below). Every entry of the record must be the same as in 1, and the record must list both matches as left out.
//   3. THE SAME TWO MATCHES MARKED AS LEAGUE MATCHES. The entries must NOT be the same as in 1. Without this control, two matches too small to move anything
//      would pass 2 and the check would have shown nothing.
// "Changes no claim" is held to the stricter "changes no entry": the matches each answer rests on, the day of its last match and every sentence stay the same.
//
// WHAT IT READS AND WRITES. The input is a file the caller made: the player's rows under the table's column names, the others of his league, the shots of his
// matches, and the source of anything the rows do not carry (the format is `inputOf` in src/PlayerIntel.fs). This script reads no network and no database. It
// writes one file: the record of run 1, the sha256 of the input's bytes and the three results of the check. It prints counts only: how many answers of each
// analysis and outcome. It never prints a player's numbers.
//
// It reads build/, a copy: it says nothing about src/ until the F# has been compiled (`npm run build`, or `dotnet fable src/Laboratory.fsproj --outDir build`).
//
// THAT IT CAN FAIL. `--self-test` runs the whole check on made-up players (no real player is read) and tries the verdict and the left-out reading on made-up
// results that must each fail. The mutation table (scripts/mutation-check.mjs, the `player-record-` ids) breaks the verdict, the reading and the added matches,
// and `--self-test` must go red.
//
// Usage:  node scripts/player-intel-record.mjs --input <input.json> --out <record.json> [--lab <built module>]
//         node scripts/player-intel-record.mjs --self-test [--lab <built module>]

import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { SEED, chancePlayer, stream } from './player-intel-chance.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The numbers of the two added matches: a full match with more of everything than a match has, so that counting either one would move every figure.
const LOUD = { minutes: 90, start: 1, position: 'F', shot: 12, on_target: 9, xg: 4.5, goal: 4, assist: 3, pass: 120, tackle: 12, interception: 12, duel_won: 20, duel_lost: 0, yellow: 1, red: 1 };

// The two matches added for the check, after the player's last match so that, counted, they would sit among the last five. `as` is 'left out' for the check
// itself (one preseason match, one match with no competition and no kind) and 'league' for the control (the same two, marked as league matches).
export const extras = (rows, league, as) => {
  const last = rows.reduce((latest, row) => (row.event_date > latest.event_date ? row : latest), rows[0]);
  const after = days => new Date(Date.parse(last.event_date) + days * 86400000).toISOString().replace('.000Z', 'Z');
  const top = Math.max(...rows.map(row => row.event_id));
  const match = (step, mark) => ({ event_id: top + step, event_date: after(3 * step), written_at: last.written_at, ...mark, ...LOUD });
  if (as === 'league') return [match(1, { competition: league, kind: 'league' }), match(2, { competition: league, kind: 'league' })];
  return [match(1, { competition: league, kind: 'preseason' }), match(2, {})];
};

// How many preseason or friendly matches a record says it left out.
const friendlies = record => {
  for (const line of record.left_out) {
    const found = /^([\d,]+) preseason or friendly match/.exec(line);
    if (found) return Number(found[1].replace(/,/g, ''));
  }
  return 0;
};

// Does the record with the two matches added list both as left out: one more preseason or friendly match than before, and the unmarked match by its event id?
export const listedIn = (base, added, unmarkedEvent) =>
  friendlies(added) === friendlies(base) + 1 &&
  added.left_out.some(line => line.includes('no competition marked') && new RegExp(`event ${unmarkedEvent}(?!\\d)`).test(line));

// The verdict, apart from the runs, so that it can be tried on made-up results (`--self-test`).
export const verdict = ({ same, listed, moved }) => {
  const faults = [];
  if (!same) faults.push('a preseason match and a match with no competition marked changed the record: they were counted');
  if (!listed) faults.push('the record does not list the two added matches as left out');
  if (!moved) faults.push('the same two matches marked as league matches changed nothing, so the check shows nothing');
  return faults;
};

// The three runs on one input. Throws when the analyses refuse the input as given.
export const make = (recordJson, text) => {
  const ask = input => {
    const answer = JSON.parse(recordJson(typeof input === 'string' ? input : JSON.stringify(input)));
    if (answer.error) throw new Error(`the analyses refused the input: ${answer.error}`);
    return answer;
  };
  const record = ask(text);
  const input = JSON.parse(text);
  if (!Array.isArray(input.rows) || input.rows.length === 0) throw new Error('the input has no rows, so no match can be added after the last one');
  const league = input.league ?? '';
  const leftOut = extras(input.rows, league, 'left out');
  const added = ask({ ...input, rows: [...input.rows, ...leftOut] });
  const control = ask({ ...input, rows: [...input.rows, ...extras(input.rows, league, 'league')] });
  const entries = answer => JSON.stringify(answer.entries);
  const check = {
    same: entries(added) === entries(record),
    listed: listedIn(record, added, leftOut[1].event_id),
    moved: entries(control) !== entries(record),
  };
  return { record, check, faults: verdict(check) };
};

const sha256 = text => createHash('sha256').update(text).digest('hex');

// Counts only: how many answers of each analysis and outcome.
const counts = record => {
  const table = new Map();
  for (const entry of record.entries) {
    const row = table.get(entry.analysis) ?? new Map();
    row.set(entry.outcome, (row.get(entry.outcome) ?? 0) + 1);
    table.set(entry.analysis, row);
  }
  return [...table].map(([analysis, row]) => `${analysis}: ${[...row].map(([outcome, n]) => `${n} ${outcome}`).join(', ')}`);
};

const load = async built => {
  if (!existsSync(built)) throw new Error(`${built} is not there. Compile the F# first (npm run build).`);
  const { recordJson } = await import(pathToFileURL(built).href);
  if (typeof recordJson !== 'function') throw new Error(`${built} has no recordJson`);
  return recordJson;
};

const selfTest = async built => {
  let failed = 0;
  let cases = 0;
  const check = (name, ok) => {
    cases += 1;
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  };

  const good = { same: true, listed: true, moved: true };
  check('unchanged, both listed and a control that moved is a pass', verdict(good).length === 0);
  check('a record the two matches changed fails', verdict({ ...good, same: false }).length === 1);
  check('a record that does not list the two matches fails', verdict({ ...good, listed: false }).length === 1);
  check('a control that did not move fails: the check would have shown nothing', verdict({ ...good, moved: false }).length === 1);
  check('all three at once are three faults', verdict({ same: false, listed: false, moved: false }).length === 3);

  const friendly = n => `${n} preseason or friendly ${n === 1 ? 'match' : 'matches'} left out: only league, cup and playoff matches count`;
  const unmarked = events => `${events.length} ${events.length === 1 ? 'match' : 'matches'} with no competition marked left out, not guessed: ${events.map(e => `event ${e}`).join(', ')}`;
  check('one more preseason match and the unmarked event named is listed', listedIn({ left_out: [] }, { left_out: [friendly(1), unmarked([2002])] }, 2002));
  check('a record that had one preseason match already must say two', listedIn({ left_out: [friendly(1)] }, { left_out: [friendly(2), unmarked([2002])] }, 2002) && !listedIn({ left_out: [friendly(1)] }, { left_out: [friendly(1), unmarked([2002])] }, 2002));
  check('no preseason line is not listed', !listedIn({ left_out: [] }, { left_out: [unmarked([2002])] }, 2002));
  check('another event is not the added one: event 20021 is not event 2002', !listedIn({ left_out: [] }, { left_out: [friendly(1), unmarked([20021])] }, 2002));
  check('the event named in a line of another kind is not the unmarked match listed', !listedIn({ left_out: [] }, { left_out: [friendly(1), 'event 2002 was read'] }, 2002));

  const player = chancePlayer(stream(SEED), 7001, 20);
  const added = extras(player.rows, 'epl', 'left out');
  const last = player.rows[player.rows.length - 1];
  check(
    'the added matches come after the last match, under new event ids: a preseason match, and one with no competition and no kind',
    added.length === 2 &&
      added.every(row => row.event_date > last.event_date && !player.rows.some(mine => mine.event_id === row.event_id)) &&
      added[0].kind === 'preseason' &&
      !('kind' in added[1]) &&
      !('competition' in added[1]),
  );
  check('the control marks the same two matches as league matches', extras(player.rows, 'epl', 'league').every(row => row.kind === 'league' && row.competition === 'epl'));

  const recordJson = await load(built);
  const whole = make(recordJson, JSON.stringify({ ...player, league: 'epl' }));
  check('on a made-up player the record is unchanged by the two matches, lists both, and is changed by them as league matches', whole.faults.length === 0 && whole.check.same && whole.check.listed && whole.check.moved);
  const withFriendly = { ...player, league: 'epl', rows: player.rows.map((row, i) => (i === 3 ? { ...row, kind: 'friendly' } : row)) };
  check('a made-up player who has a friendly already still passes: two are then listed', make(recordJson, JSON.stringify(withFriendly)).faults.length === 0);
  // The check has to be able to fail on the analyses themselves. Two broken stand-ins for them, each made from the real one.
  const countsEverything = text => {
    const input = JSON.parse(text);
    return recordJson(JSON.stringify({ ...input, rows: input.rows.map(row => ({ ...row, competition: 'epl', kind: 'league' })) }));
  };
  const counted = make(countsEverything, JSON.stringify({ ...player, league: 'epl' }));
  check('analyses that count every match fail: the record changed and the two matches are not listed', !counted.check.same && !counted.check.listed && counted.check.moved && counted.faults.length === 2);
  const seesNoAddedMatch = text => {
    const input = JSON.parse(text);
    return recordJson(JSON.stringify({ ...input, rows: input.rows.slice(0, player.rows.length) }));
  };
  const unseen = make(seesNoAddedMatch, JSON.stringify({ ...player, league: 'epl' }));
  check('analyses that never see an added match fail on the control: it did not move', unseen.check.same && !unseen.check.listed && !unseen.check.moved && unseen.faults.length === 2);
  let refused = '';
  try {
    make(recordJson, '{"player":');
  } catch (error) {
    refused = error.message;
  }
  check('an input the analyses refuse is an error, not an empty record', refused.startsWith('the analyses refused the input'));
  let empty = '';
  try {
    make(recordJson, JSON.stringify({ player: { id: 7002, name: 'Made Up 7002' }, rows: [] }));
  } catch (error) {
    empty = error.message;
  }
  check('an input with no rows is an error', empty.startsWith('the input has no rows'));

  // The file: written when the check holds, and not written when it fails.
  const folder = mkdtempSync(join(tmpdir(), 'player-intel-record-'));
  try {
    const text = JSON.stringify({ ...player, league: 'epl' });
    const quiet = () => {};
    const kept = join(folder, 'kept.json');
    const code = save(recordJson, text, kept, quiet);
    const written = existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) : null;
    check(
      'a record whose check holds is written with the hash of its input and the three results of the check',
      code === 0 &&
        written !== null &&
        written.input_sha256 === sha256(text) &&
        JSON.stringify(written.record) === JSON.stringify(whole.record) &&
        JSON.stringify(Object.values(written.added_matches_check)) === '[true,true,true]',
    );
    const refusedFile = join(folder, 'refused.json');
    check('a record whose check fails is not written, and the exit code says so', save(countsEverything, text, refusedFile, quiet) === 1 && !existsSync(refusedFile));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  console.log(`player-intel-record --self-test: ${cases - failed} of ${cases} cases held (made-up players only)`);
  return failed === 0 ? 0 : 1;
};

const run = async (built, inputPath, outPath) => {
  if (!existsSync(inputPath)) {
    console.error(`player-intel-record: ${inputPath} is not there`);
    return 2;
  }
  return save(await load(built), readFileSync(inputPath, 'utf8'), outPath, console.log);
};

// The record of one input, written only when the check on the two added matches holds. Returns the exit code: 0 written, 1 not written.
export const save = (recordJson, text, outPath, say) => {
  const { record, check, faults } = make(recordJson, text);
  const input = JSON.parse(text);
  say(`player-intel-record: input sha256 ${sha256(text)}: ${input.rows.length} rows, ${(input.others ?? []).length} other players, ${(input.shots ?? []).length} shots`);
  for (const line of counts(record)) say(`  ${line}`);
  say(`  left out: ${record.left_out.length === 0 ? 'nothing' : record.left_out.join('; ')}`);
  say(`  a preseason match and an unmarked match added: entries ${check.same ? 'unchanged' : 'CHANGED'}; ${check.listed ? 'both listed as left out' : 'NOT both listed as left out'}; as league matches they ${check.moved ? 'change the record' : 'CHANGE NOTHING'}`);
  for (const fault of faults) say(`FAIL ${fault}`);
  if (faults.length > 0) {
    say('no record written');
    return 1;
  }
  const saved = {
    made_by: 'scripts/player-intel-record.mjs',
    input_sha256: sha256(text),
    added_matches_check: {
      a_preseason_match_and_an_unmarked_match_change_no_entry: check.same,
      both_are_listed_as_left_out: check.listed,
      marked_as_league_matches_they_change_the_record: check.moved,
    },
    record,
  };
  writeFileSync(outPath, `${JSON.stringify(saved, null, 1)}\n`);
  say(`PASS wrote ${outPath}`);
  return 0;
};

const main = async () => {
  const args = process.argv.slice(2);
  const valued = name => {
    const at = args.indexOf(name);
    if (at < 0) return null;
    if (!args[at + 1] || args[at + 1].startsWith('--')) throw new Error(`${name} needs a value`);
    return args[at + 1];
  };
  const built = resolve(valued('--lab') ?? resolve(ROOT, 'build/PlayerIntel.js'));
  if (args.includes('--self-test')) return selfTest(built);
  const inputPath = valued('--input');
  const outPath = valued('--out');
  if (!inputPath || !outPath) {
    console.error('usage: node scripts/player-intel-record.mjs --input <input.json> --out <record.json> [--lab <built module>]');
    return 2;
  }
  return run(built, resolve(inputPath), resolve(outPath));
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    code => {
      process.exitCode = code;
    },
    error => {
      console.error(`player-intel-record: ${error.message}`);
      process.exitCode = 2;
    },
  );
}
