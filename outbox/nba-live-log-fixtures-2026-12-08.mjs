#!/usr/bin/env node
// FIXTURE GENERATOR for field-relay-nba's check 19, verdict `nba_oncourt_thresholds` (scripts/staged-verdicts.mjs there; docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "PROBE RESULTS AND PLAN
// 2026-12-08", section 6). LAB-FIRST-A: a proof artifact, so it lives here; the relay keeps only the two logs it produces, as fixtures, with this file's path and commit as their provenance.
//
// WHAT IT IS FOR. The relay's verdict reads the L1 to L5 lines of the logs that `outbox/nba-espn-box-probe-2026-12-08.mjs --mode live` writes. Those lines are the PRODUCER's text. A parser
// written from a description of them, or from a copy typed by hand, can match a format that does not exist (Rule 100's source-versus-copy question). So the relay's fixtures are produced by
// the real probe: this script serves the probe a local relay (two routes, the ones the probe calls), runs the probe's own live mode against it, and keeps the log the probe wrote.
//
// WHAT IT IS NOT. The summaries served are DESIGNED, not an ESPN game in play: the client's real final (`docs/adapter-fixtures-espn-nba-summary-ok.json` in jubilant-bassoon, 10,203 bytes, hash
// in outbox/nba-espn-summary-fixture-provenance-2026-12-08.md) with its status flipped to in play and, per variant, `active` flags set or removed. They say what the producer's TEXT looks like
// and nothing about what ESPN's `active` means in play: that is tonight's live probe. Nothing here is evidence for U0 to U2.
//
//   node outbox/nba-live-log-fixtures-2026-12-08.mjs --fixture <path to adapter-fixtures-espn-nba-summary-ok.json> --out <directory>
//
// VARIANTS (each is run through the real probe; the numbers in `expect` are by construction, and the script exits 1 when the probe prints different ones):
//   a-clean   12 samples, one game in play, all readable, five `active` per team, `active` equal to the replay of the Substitution plays            -> L1 12 of 12 (12), L2 24 of 24, L3 24 of 24, L4 24 of 24, L5 12 of 12
//   b-mixed    4 samples, two games: one readable (as served by the fixture for two samples, then one team clean and the other with four `active`), one answering 403
//                                                                                                                                                 -> L1 4 of 8 (4), L2 6 of 8, L3 2 of 8, L4 8 of 8, L5 4 of 4
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.join(HERE, 'nba-espn-box-probe-2026-12-08.mjs');
const FIXTURE = flag('--fixture'), OUT = flag('--out');
if (!FIXTURE || !OUT) { console.error('usage: node outbox/nba-live-log-fixtures-2026-12-08.mjs --fixture <adapter-fixtures-espn-nba-summary-ok.json> --out <directory>'); process.exit(2); }

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const base = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const etToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); // the probe's own date rule

// A tiny replay, used ONLY to build an input whose `active` equals the replay. The probe's own replay is what prints L3, so a wrong construction here shows up as a number that differs from `expect`.
const replaySet = (sum, tid) => {
  const e = sum.boxscore.players.find((p) => String(p.team.id) === tid);
  const cur = new Set(e.statistics[0].athletes.filter((a) => a.starter === true).map((a) => String(a.athlete.id)));
  const plays = [...sum.plays].sort((x, y) => Number(x.sequenceNumber) - Number(y.sequenceNumber));
  for (const p of plays) {
    if (!p.type || p.type.text !== 'Substitution' || String(p.team.id) !== tid) continue;
    cur.delete(String(p.participants[1].athlete.id));
    cur.add(String(p.participants[0].athlete.id));
  }
  return cur;
};
const inPlay = (sum, period, clock) => {
  const comp = sum.header.competitions[0];
  comp.status = { period, displayClock: clock, type: { id: '2', name: 'STATUS_IN_PROGRESS', state: 'in', completed: false } };
  return sum;
};
const asServed = (period, clock) => inPlay(clone(base), period, clock);
const clean = (period, clock) => {
  const s = asServed(period, clock);
  for (const e of s.boxscore.players) { const set = replaySet(s, String(e.team.id)); for (const a of e.statistics[0].athletes) a.active = set.has(String(a.athlete.id)); }
  return s;
};
const oneTeamShort = (period, clock) => {
  const s = clean(period, clock);
  const e = s.boxscore.players.find((p) => String(p.team.id) === '11');
  e.statistics[0].athletes.find((a) => a.active === true).active = false;
  return s;
};

const home = { abbr: 'IND', score: 138 }, away = { abbr: 'MIA', score: 110 };
const row = (eid, h, a) => ({ id: `espn:${eid}`, espnEventId: eid, state: 'live', periodNum: 3, clock: '4:12', home: h, away: a });
const VARIANTS = [
  { name: 'a-clean', samples: 12, games: [row('111', home, away)],
    summary: (eid) => ({ status: 200, body: clean(3, '4:12') }),
    expect: { L1: [12, 12, 12], L2: [24, 24], L3: [24, 24], L4: [24, 24], L5: [12, 12] } },
  { name: 'b-mixed', samples: 4, games: [row('111', home, away), row('222', { abbr: 'DEN', score: 50 }, { abbr: 'LAL', score: 52 })],
    summary: (eid, nth) => eid !== '111' ? { status: 403, body: { error: 'forbidden' } } : { status: 200, body: nth <= 2 ? asServed(2, '9:30') : oneTeamShort(3, '4:12') },
    expect: { L1: [4, 8, 4], L2: [6, 8], L3: [2, 8], L4: [8, 8], L5: [4, 4] } },
];

const runProbe = (url, samples, outDir) => new Promise((resolve) => {
  const child = spawn(process.execPath, [PROBE, '--mode', 'live', '--samples', String(samples), '--every', '0', '--relay', url, '--out', outDir], { cwd: path.dirname(HERE) });
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('close', (code) => resolve({ code, stdout, stderr }));
});

const nums = (log, tag, re) => { const m = log.match(re); return m ? m.slice(1).map(Number) : null; };
fs.mkdirSync(OUT, { recursive: true });
console.log(`probe ${path.relative(path.dirname(HERE), PROBE)} sha256[0:16] ${sha(fs.readFileSync(PROBE))}; client fixture ${sha(fs.readFileSync(FIXTURE))} (${fs.statSync(FIXTURE).size} bytes); node ${process.version}`);
let bad = 0;
for (const v of VARIANTS) {
  const nth = {};
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (u.pathname === '/v2/games') return send(200, { source: 'designed-mock', games: u.searchParams.get('date') === etToday() ? v.games : [] });
    if (u.pathname === '/espn-summary/sports/basketball/nba/summary') {
      const eid = u.searchParams.get('event');
      nth[eid] = (nth[eid] || 0) + 1;
      const r = v.summary(eid, nth[eid]);
      return send(r.status, r.body);
    }
    return send(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nba-live-fixture-'));
  const r = await runProbe(`http://127.0.0.1:${server.address().port}`, v.samples, tmp);
  server.close();
  const files = fs.readdirSync(tmp).filter((f) => /^nba-espn-box-probe-live-\d{8}T\d{6}Z\.txt$/.test(f));
  if (r.code === 2 || files.length !== 1) { console.log(`FAIL ${v.name}: probe exit ${r.code}, ${files.length} log file(s) in ${tmp}\n${r.stderr.slice(0, 400)}`); bad++; continue; }
  const log = fs.readFileSync(path.join(tmp, files[0]), 'utf8');
  const got = {
    L1: nums(log, 'L1', /^L1 summary read as a box score in play: (\d+) of (\d+) readings \(200 and readable: (\d+)\)$/m),
    L2: nums(log, 'L2', /^L2 five active:true per team: (\d+) of (\d+) team-readings$/m),
    L3: nums(log, 'L3', /^L3 replay of Substitution plays equals active: (\d+) of (\d+) team-readings$/m),
    L4: nums(log, 'L4', /^L4 per-player points equal the header score: (\d+) of (\d+) team-readings$/m),
    L5: nums(log, 'L5', /^L5 no inconsistent Substitution play: (\d+) of (\d+) readable readings$/m),
  };
  const ok = Object.keys(v.expect).every((k) => JSON.stringify(got[k]) === JSON.stringify(v.expect[k]));
  const dest = path.join(OUT, `nba-live-log-${v.name}.txt`);
  fs.writeFileSync(dest, log);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${v.name}: probe exit ${r.code}; ${v.samples} samples; wrote ${path.basename(dest)} ${log.length} chars sha256[0:16] ${sha(Buffer.from(log))}`);
  for (const k of Object.keys(v.expect)) console.log(`     ${k} expected ${JSON.stringify(v.expect[k])} printed ${JSON.stringify(got[k])}`);
  if (!ok) bad++;
}
console.log(bad ? `\n${bad} variant(s) did not print what they were built to print` : `\nall ${VARIANTS.length} variants printed what they were built to print`);
process.exit(bad ? 1 : 0);
