#!/usr/bin/env node
// player-intel-chance.mjs: does the player analyses' safeguard against luck hold on players whose numbers are chance and nothing else?
// Player plan step 5 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "A run of 1,000 chance-only players gives a claim to at most 70 of them across the three
// analyses (1 in 20 is 50, the rest is allowance for sampling), and that run fails with the safeguard switched off."
//
// SIMULATED. No real player is read. Every player, match and number here is made up from the model below and a fixed seed, so the run gives the same counts every
// time and on every machine. The percentages say how the safeguard behaves on this model. They are not forecasts for real players.
//
// WHAT IT RUNS. The compiled analyses themselves (src/PlayerIntel.fs `claimsJson`, read from build/PlayerIntel.js), not a copy of their arithmetic:
//   1. CHANCE ONLY. 1,000 players in 10 leagues of 100. Every match of every player is drawn from the same model, so no player changed, none has a direction and none
//      differs from the others. Each player is checked by the three analyses (last five against before, direction, against the same position in the league, where
//      the other 99 players of his league are the ones compared with). A player counts once when ANY of the three gives him a claim. The limit is 70.
//   2. A REAL CHANGE. 50 players who came off the bench for 15 matches and then started the last five. The change analysis must give every one of them a claim.
//      Without this floor a run in which the analyses found nothing at all (a broken input, a player nobody could be compared with) would read as a pass.
//
// WHAT A GREEN RUN SAYS, AND WHAT IT DOES NOT. It says that on exchangeable made-up matches the three analyses together claim something for at most 70 players in
// 1,000, and that a blatant real change is still claimed. It does not say the claims about a real player are right: a run of weak opponents is not chance, and ruling
// that out is the evidence test's job (the `Not tested` / `Still possible` lines of a record). It reads build/, a copy: it says nothing about src/ until the F# has
// been compiled (`npm run build`, or `dotnet fable src/Laboratory.fsproj --outDir build`).
//
// THAT IT CAN FAIL. The mutation table (scripts/mutation-check.mjs, the `player-chance-run-` ids) switches the safeguard off in src/PlayerIntel.fs and src/Trend.fs
// and this run must go red; the same table breaks the limit and the floor below and `--self-test` must go red.
//
// Usage:  node scripts/player-intel-chance.mjs [--lab <built module>]
//         node scripts/player-intel-chance.mjs --self-test

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const SEED = 20261231;
export const LEAGUES = 10;
export const PER_LEAGUE = 100;
export const LIMIT = 70;
export const STARTERS = 50;
// How many matches a player has, in turn: 7 is the most whose every order is tried, 9 the fewest the change analysis can pass on, 38 a full league season.
export const MATCHES = [7, 9, 12, 16, 20, 24, 30, 38];

// mulberry32: a small generator with a 32-bit state, the same on every JavaScript engine.
export const stream = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const normal = u => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
const between = (u, low, high) => low + Math.floor(u() * (high - low + 1));
const poisson = (u, rate) => {
  const floor = Math.exp(-rate);
  let count = 0;
  let product = u();
  while (product > floor) {
    count += 1;
    product *= u();
  }
  return count;
};

const day = i => new Date(Date.UTC(2026, 7, 1 + 6 * i, 15)).toISOString().replace('.000Z', 'Z');

// One made-up match. `part` is 'unused' (on the bench all match), 'late' (came on for 10 to 30 minutes) or 'start'. One factor for the day ties the figures
// together, as a side that has more of the ball gives its players more shots and passes and fewer tackles, so the figures of one match are not independent.
export const match = (u, event, i, part) => {
  const row = { event_id: event, event_date: day(i), competition: 'epl', written_at: '2026-12-30T12:00:00Z' };
  if (part === 'unused') {
    return { ...row, minutes: 0, start: 0, position: null, shot: 0, on_target: 0, xg: 0, goal: 0, assist: 0, pass: 0, tackle: 0, interception: 0, duel_won: 0, duel_lost: 0, yellow: 0, red: 0 };
  }
  const minutes = part === 'late' ? between(u, 10, 30) : u() < 0.75 ? 90 : between(u, 60, 89);
  const share = minutes / 90;
  const ball = Math.exp(0.25 * normal(u));
  const shot = poisson(u, 2.2 * ball * share);
  let onTarget = 0;
  let xg = 0;
  let goal = 0;
  for (let s = 0; s < shot; s += 1) {
    const worth = 0.02 + 0.5 * u() ** 3;
    xg += worth;
    if (u() < 0.36) onTarget += 1;
    if (u() < worth) goal += 1;
  }
  const where = u();
  return {
    ...row,
    minutes,
    start: part === 'start' ? 1 : 0,
    position: where < 0.85 ? 'M' : where < 0.95 ? 'F' : 'D',
    shot,
    on_target: onTarget,
    // The provider leaves expected goals and assists out of some matches; an unrecorded value is null, never 0.
    xg: u() < 0.08 ? null : Math.round(xg * 100) / 100,
    goal,
    assist: u() < 0.1 ? null : poisson(u, 0.15 * ball * share),
    pass: poisson(u, 32 * ball * share),
    tackle: poisson(u, (1.6 * share) / ball),
    interception: poisson(u, (0.9 * share) / ball),
    duel_won: poisson(u, 3 * share),
    duel_lost: poisson(u, 3 * share),
    yellow: u() < 0.12 ? 1 : 0,
    red: u() < 0.01 ? 1 : 0,
  };
};

// A chance-only player: each match is unused, late or a start by the same odds, whenever it was played.
export const chancePlayer = (u, id, matches) => ({
  player: { id, name: `Made Up ${id}` },
  rows: Array.from({ length: matches }, (_, i) => {
    const part = u() < 0.1 ? 'unused' : u() < 0.15 ? 'late' : 'start';
    return match(u, id * 100 + i, i, part);
  }),
});

// A player with a real change: off the bench for 15 matches, then a starter for five.
export const starterPlayer = (u, id) => ({
  player: { id, name: `Made Up ${id}` },
  rows: Array.from({ length: 20 }, (_, i) => match(u, id * 100 + i, i, i < 15 ? 'late' : 'start')),
});

// The verdict, apart from the run, so that it can be tried on counts (`--self-test`).
export const verdict = ({ players, withClaim, starters, startersClaimed }) => {
  const faults = [];
  if (players !== LEAGUES * PER_LEAGUE) faults.push(`the chance-only run read ${players} players, not ${LEAGUES * PER_LEAGUE}`);
  if (withClaim > LIMIT) faults.push(`${withClaim} of ${players} chance-only players were given a claim; the limit is ${LIMIT}`);
  if (starters !== STARTERS) faults.push(`the real-change run read ${starters} players, not ${STARTERS}`);
  if (startersClaimed < STARTERS) faults.push(`the change from the bench to the start was claimed for ${startersClaimed} of ${starters} players; the floor is ${STARTERS}`);
  return faults;
};

const selfTest = () => {
  const good = { players: 1000, withClaim: 70, starters: 50, startersClaimed: 50 };
  const cases = [
    ['70 claims in 1,000 is inside the limit', good, 0],
    ['71 claims is over it', { ...good, withClaim: 71 }, 1],
    ['a run that read 999 players is not the run asked for', { ...good, players: 999 }, 1],
    ['49 of 50 real changes claimed is under the floor', { ...good, startersClaimed: 49 }, 1],
    ['a real-change run of 49 players is not the run asked for', { ...good, starters: 49, startersClaimed: 49 }, 2],
    ['no claims at all and no real change found is a failure, not a pass', { ...good, withClaim: 0, startersClaimed: 0 }, 1],
  ];
  let failed = 0;
  for (const [name, counts, faults] of cases) {
    const got = verdict(counts).length;
    const ok = got === faults;
    if (!ok) failed += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` (faults ${got}, expected ${faults})`}`);
  }
  // The generator is fixed: the same seed gives the same first matches, and another seed does not.
  const first = seed => JSON.stringify(chancePlayer(stream(seed), 1, 3).rows);
  const fixed = first(SEED) === first(SEED) && first(SEED) !== first(SEED + 1);
  if (!fixed) failed += 1;
  console.log(`${fixed ? 'PASS' : 'FAIL'} the same seed gives the same matches and another seed gives others`);
  // An unrecorded value is written as null, and the model does leave some out.
  const rows = chancePlayer(stream(SEED), 1, 400).rows.filter(r => r.minutes > 0);
  const unrecorded = rows.some(r => r.xg === null) && rows.some(r => r.assist === null) && rows.every(r => r.shot !== null);
  if (!unrecorded) failed += 1;
  console.log(`${unrecorded ? 'PASS' : 'FAIL'} some matches carry no expected goals or assists, written as null`);
  console.log(`player-intel-chance --self-test: ${cases.length + 2 - failed} of ${cases.length + 2} cases held`);
  return failed === 0 ? 0 : 1;
};

const run = async built => {
  if (!existsSync(built)) {
    console.error(`player-intel-chance: ${built} is not there. Compile the F# first (npm run build).`);
    return 2;
  }
  const { claimsJson } = await import(pathToFileURL(built).href);
  const ask = input => {
    const answer = JSON.parse(claimsJson(JSON.stringify(input)));
    if (answer.error) throw new Error(`the analyses refused the input: ${answer.error}`);
    return answer;
  };

  const u = stream(SEED);
  const started = Date.now();
  const total = { players: 0, withClaim: 0, change: 0, trend: 0, comparison: 0 };
  for (let league = 0; league < LEAGUES; league += 1) {
    const players = Array.from({ length: PER_LEAGUE }, (_, p) => {
      const id = 10000 + league * PER_LEAGUE + p;
      return chancePlayer(u, id, MATCHES[(league * PER_LEAGUE + p) % MATCHES.length]);
    });
    const others = players.map(each => ({ player_id: each.player.id, rows: each.rows }));
    const answer = ask({ league: 'epl', others, players });
    total.players += answer.players;
    total.withClaim += answer.with_claim;
    total.change += answer.change;
    total.trend += answer.trend;
    total.comparison += answer.comparison;
  }

  const starters = Array.from({ length: STARTERS }, (_, p) => starterPlayer(u, 90000 + p));
  const real = ask({ league: 'epl', others: [], players: starters });

  console.log(`player-intel-chance: SIMULATED, no real player is read (seed ${SEED}, a made-up match model, ${Math.round((Date.now() - started) / 1000)} s)`);
  console.log(`  chance only: ${total.players} players in ${LEAGUES} leagues of ${PER_LEAGUE}, ${Math.min(...MATCHES)} to ${Math.max(...MATCHES)} matches each, three analyses each`);
  console.log(`    given a claim: ${total.withClaim} of ${total.players} (change ${total.change}, direction ${total.trend}, comparison ${total.comparison}); the limit is ${LIMIT}`);
  console.log(`  a real change: ${real.players} players who left the bench for the last five of 20 matches; the change was claimed for ${real.change}; the floor is ${STARTERS}`);

  const faults = verdict({ players: total.players, withClaim: total.withClaim, starters: real.players, startersClaimed: real.change });
  for (const fault of faults) console.log(`FAIL ${fault}`);
  if (faults.length === 0) console.log('PASS chance alone is claimed for no more players than the limit, and a real change is still claimed');
  return faults.length === 0 ? 0 : 1;
};

const main = async () => {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const at = args.indexOf('--lab');
  if (at >= 0 && !args[at + 1]) {
    console.error('player-intel-chance: --lab needs the path of the built module');
    return 2;
  }
  return run(at >= 0 ? resolve(args[at + 1]) : resolve(ROOT, 'build/PlayerIntel.js'));
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    code => {
      process.exitCode = code;
    },
    error => {
      console.error(`player-intel-chance: ${error.message}`);
      process.exitCode = 2;
    },
  );
}
