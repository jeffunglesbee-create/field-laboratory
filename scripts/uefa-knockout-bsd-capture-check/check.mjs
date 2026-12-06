// Rule 90 for scripts/uefa-knockout-bsd-capture.mjs. Part 1: the script against a local stub of the relay's /bsd/events/by-date (no network), asserting what it
// prints, writes and when it goes red. Part 2: each mutant breaks one rule; the self-test or a stub run must go red for it. Every anchor must occur exactly once
// (a harness that mutates nothing proves nothing) and the baseline must be green first.   Run: node scripts/uefa-knockout-bsd-capture-check/check.mjs
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const SRC = fs.readFileSync(path.join(here, '..', 'uefa-knockout-bsd-capture.mjs'), 'utf8');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'ko-cap-'));

const ev = o => ({ id: 0, league_id: 7, season_id: 268, event_date: '2026-02-18T20:00:00+00:00', status: 'finished', stage: 'playoff-round', round_name: 'Playoff round',
  home_team_id: 1, home_team: 'A', away_team_id: 2, away_team: 'B', home_score: 0, away_score: 0, home_score_ht: 0, away_score_ht: 0, penalty_shootout: null, extra_time_score: null,
  previous_leg_event_id: null, period: '', ...o });
const withCopy = (e, h, a) => ({ ...e, head_to_head: { recent_matches: [{ event_id: e.id, home_score: h, away_score: a }] } });
const E = {
  1: withCopy(ev({ id: 1, home_score: 3, away_score: 3 }), 3, 3),
  2: withCopy(ev({ id: 2, home_team_id: 3, home_team: 'C', away_team_id: 4, away_team: 'D', home_score: 0, away_score: 2 }), 0, 2),
  3: withCopy(ev({ id: 3, event_date: '2026-02-24T20:00:00+00:00', home_team_id: 2, home_team: 'B', away_team_id: 1, away_team: 'A', home_score: 0, away_score: 0, extra_time_score: { home: 1, away: 0 }, previous_leg_event_id: 1 }), 1, 0),
  4: withCopy(ev({ id: 4, event_date: '2026-02-24T20:00:00+00:00', home_team_id: 4, home_team: 'D', away_team_id: 3, away_team: 'C', home_score: 1, away_score: 0, previous_leg_event_id: 2 }), 1, 0),
  5: withCopy(ev({ id: 5, league_id: 8, event_date: '2026-05-20T19:00:00+00:00', stage: 'final', home_team_id: 5, home_team: 'E', away_team_id: 6, away_team: 'F', home_score: 1, away_score: 1, extra_time_score: { home: 0, away: 0 }, penalty_shootout: { home: 5, away: 4 } }), 1, 1),
};
const PAIRS = [[7, '2026-02-18', 2], [7, '2026-02-24', 2], [8, '2026-05-20', 1]];
let MODE = 'ok'; let LOG = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); LOG.push(u.pathname + '?' + u.searchParams.toString());
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if (u.pathname !== '/bsd/events/by-date') return send(404, { error: 'no route in stub: ' + u.pathname });
  const key = `${u.searchParams.get('league_id')}|${u.searchParams.get('date')}`;
  let events = { '7|2026-02-18': [E[1], E[2]], '7|2026-02-24': [E[3], E[4]], '8|2026-05-20': [E[5]] }[key];
  if (!events) return send(200, { count: 0, next: null, previous: null, results: [] });
  if (MODE === 'fail500' && key === '7|2026-02-18') return send(500, 'boom');
  if (MODE === 'count' && key === '7|2026-02-18') events = [E[1]];
  if (MODE === 'badjson' && key === '7|2026-02-24') return send(200, 'not json');
  if (MODE === 'etbreak') events = events.map(e => e.id === 3 ? withCopy(e, 9, 9) : e);
  if (MODE === 'badlegs') events = events.map(e => e.id === 4 ? { ...e, home_team_id: 3, home_team: 'C', away_team_id: 4, away_team: 'D' } : e);
  if (MODE === 'missingfield') events = events.map(e => { if (e.id !== 5) return e; const c = { ...e }; delete c.stage; return c; });
  send(200, { count: events.length, next: MODE === 'paged' && key === '8|2026-05-20' ? 'http://x/next' : null, previous: null, results: events });
});
const port = await new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));

function runCapture(file, mode, extraEnv = {}) {
  MODE = mode; LOG = [];
  const out = path.join(WORK, `bundle-${mode}-${Object.keys(extraEnv).join('+')}-${path.basename(path.dirname(file))}.json`);
  return new Promise(resolve => {
    const p = spawn('node', [file], { env: { ...process.env, RELAY_URL: `http://127.0.0.1:${port}`, KO_DELAY_MS: '0', KO_PAIRS_JSON: JSON.stringify(PAIRS), KO_OUT: out, ...extraEnv } });
    let so = ''; let se = '';
    p.stdout.on('data', d => so += d); p.stderr.on('data', d => se += d);
    const t = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('close', code => { clearTimeout(t); let json = null; const i = so.indexOf('{'); if (i >= 0) { try { json = JSON.parse(so.slice(i)); } catch (e) { json = null; } }
      let bundle = null; try { bundle = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { bundle = null; }
      resolve({ code, err: se, json, bundle, urls: [...LOG] }); });
  });
}
let bad = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (cond ? '' : ' ' + (extra || ''))); if (!cond) bad++; };
async function integration(file) {
  const a = await runCapture(file, 'ok'); const j = a.json || {}; const s = j.summary || {}; const b = a.bundle || {};
  ok('ok: exit 0, 3 requests all answered 200, 5 events against 5 archive rows, complete', a.code === 0 && j.requests === '3 (3 answered 200, 0 not ok, 0 unreadable, 0 paged)' && s.events === 5 && s.archiveRowsExpected === 5 && j.complete === true, JSON.stringify([a.code, j.requests, s.events, j.complete]));
  ok('ok: 2 extra-time events, 1 shootout, the rule held on 5 of 5 and on 2 of 2 extra-time events', s.extraTimeEvents === 2 && s.penaltyShootouts === 1 && s.ruleHeld === '5 of 5' && s.ruleHeldOnExtraTime === '2 of 2', JSON.stringify([s.extraTimeEvents, s.penaltyShootouts, s.ruleHeld, s.ruleHeldOnExtraTime]));
  ok('ok: 2 second legs, both first legs in the bundle with the teams swapped', s.secondLegs === 2 && s.firstLegInBundle === '2 of 2' && s.teamsSwapped === '2 of 2', JSON.stringify([s.secondLegs, s.firstLegInBundle, s.teamsSwapped]));
  ok('ok: the 90-minute results are D 3, A 1, H 1 (the row score, extra time not added)', JSON.stringify(s.ninetyResults) === '{"D":3,"A":1,"H":1}', JSON.stringify(s.ninetyResults));
  const e3 = (b.events || []).find(x => x.id === 3);
  ok('ok: event 3 (row 0-0, extra time 1-0) is a 90-minute 0-0 draw, and its extra time is kept', e3 && e3.ninety.home === 0 && e3.ninety.away === 0 && e3.ninety.result === 'D' && e3.extraTime.home === 1, JSON.stringify(e3 && e3.ninety));
  ok('ok: the bundle on disk has 5 events, sorted by date, with its coverage line', Array.isArray(b.events) && b.events.length === 5 && b.events.every((x, i, arr) => i === 0 || arr[i - 1].eventDate <= x.eventDate) && /3 \(league, date\) pairs read; 5 events decoded against 5 archive rows expected; 5 of 5 events carry a head_to_head copy; 2 of 2 extra-time events among them; no ESPN request/.test(b.coverage || ''), b.coverage);
  ok('ok: only /bsd/events/by-date was requested, once per pair, with date and league_id', a.urls.length === 3 && PAIRS.every(([lg, d]) => a.urls.includes(`/bsd/events/by-date?date=${d}&league_id=${lg}`)), JSON.stringify(a.urls));
  const f = await runCapture(file, 'fail500');
  ok('fail500: a failed request goes red, is counted, and the bundle says incomplete', f.code === 2 && f.json && /1 not ok/.test(f.json.requests) && f.bundle && f.bundle.complete === false, `${f.code} ${f.json && f.json.requests}`);
  ok('fail500: WITHOUT the stop flag the failure does not stop the run (all 3 pairs are requested, as in the 2025-26 captures)', f.urls.length === 3, JSON.stringify(f.urls));
  const fs1 = await runCapture(file, 'fail500', { KO_STOP_ON_NOT_OK: '1' });
  ok('stop: with KO_STOP_ON_NOT_OK=1 the run stops at the first non-200: exactly 1 request is made, the run goes red, the stop is named with how many pairs were not read', fs1.code === 2 && fs1.urls.length === 1 && fs1.json && fs1.json.problems.some(p => /stopped after the first request that did not answer 200 \(league 7 on 2026-02-18\): 2 of 3 pairs were not read/.test(p)) && /^1 \(0 answered 200, 1 not ok/.test(fs1.json.requests), `${fs1.code} ${fs1.urls.length} ${fs1.json && fs1.json.requests} ${fs1.json && JSON.stringify(fs1.json.problems)}`);
  const fs2 = await runCapture(file, 'ok', { KO_STOP_ON_NOT_OK: '1' });
  ok('stop-ok: with the flag set and every request answered 200, all 3 pairs are read and the run is green', fs2.code === 0 && fs2.urls.length === 3 && fs2.json && fs2.json.complete === true && !fs2.json.problems.some(p => /stopped/.test(p)), `${fs2.code} ${fs2.urls.length}`);
  const qt = await runCapture(file, 'ok', { KO_NO_OUTCOME_COUNTS: '1' });
  ok('quiet: with KO_NO_OUTCOME_COUNTS=1 the printed summary has no ninetyResults, and the bundle on disk still has them and its 5 events', qt.code === 0 && qt.json && qt.json.summary && qt.json.summary.ninetyResults === undefined && qt.json.summary.events === 5 && qt.bundle && JSON.stringify(qt.bundle.summary.ninetyResults) === '{"D":3,"A":1,"H":1}' && qt.bundle.events.length === 5, `${qt.code} ${qt.json && JSON.stringify(qt.json.summary.ninetyResults)}`);
  const c = await runCapture(file, 'count');
  ok('count: a pair whose BSD count differs from the archive goes red and names it', c.code === 2 && c.json && c.json.problems.some(p => /BSD has 1 event\(s\), the archive has 2/.test(p)), `${c.code} ${c.json && JSON.stringify(c.json.problems)}`);
  const pg = await runCapture(file, 'paged');
  ok('paged: a paged answer goes red and is counted', pg.code === 2 && pg.json && /1 paged/.test(pg.json.requests), `${pg.code} ${pg.json && pg.json.requests}`);
  const bj = await runCapture(file, 'badjson');
  ok('badjson: a body that is not JSON goes red and is counted', bj.code === 2 && bj.json && /1 unreadable/.test(bj.json.requests), `${bj.code} ${bj.json && bj.json.requests}`);
  const eb = await runCapture(file, 'etbreak');
  ok('etbreak: an extra-time event that breaks the 90-minute rule goes red', eb.code === 2 && eb.json && eb.json.problems.some(p => /does not equal the head_to_head copy/.test(p)) && eb.json.summary.ruleHeldOnExtraTime === '1 of 2', `${eb.code} ${eb.json && JSON.stringify(eb.json.problems)}`);
  const bl = await runCapture(file, 'badlegs');
  ok('badlegs: a second leg with the same home team as its first leg goes red', bl.code === 2 && bl.json && bl.json.problems.some(p => /teams swapped/.test(p)), `${bl.code} ${bl.json && JSON.stringify(bl.json.problems)}`);
  const mf = await runCapture(file, 'missingfield');
  ok('missingfield: an event without a stage goes red and is counted unreadable', mf.code === 2 && mf.json && /1 unreadable/.test(mf.json.requests) && mf.json.samples.some(x => /field stage/.test(x)), `${mf.code} ${mf.json && mf.json.requests}`);
}

const once = (text, anchor, label) => { const n = text.split(anchor).length - 1; if (n !== 1) { console.error(`HARNESS ERROR: anchor for ${label} occurs ${n} times, not 1`); process.exit(3); } };
const patch = (text, anchor, repl, label) => { once(text, anchor, label); return text.replace(anchor, () => repl); };
const build = (name, anchor, repl) => { const dir = path.join(WORK, name); fs.mkdirSync(dir); const f = path.join(dir, 'uefa-knockout-bsd-capture.mjs'); fs.writeFileSync(f, anchor ? patch(SRC, anchor, repl, name) : SRC); return f; };
const selfTest = file => { const r = spawnSync('node', [file, '--self-test'], { encoding: 'utf8', timeout: 60000 }); return { status: r.status, fails: (r.stdout.match(/^FAIL .*/gm) || []).map(x => x.slice(0, 100)) }; };

const MUTANTS = [
  ['ninety-includes-extra-time', 'out.ninety = { home: out.rowHome, away: out.rowAway, result: resultOf(out.rowHome, out.rowAway) };', 'const x = out.extraTime || { home: 0, away: 0 }; out.ninety = { home: out.rowHome + x.home, away: out.rowAway + x.away, result: resultOf(out.rowHome + x.home, out.rowAway + x.away) };'],
  ['rule-ignores-extra-time', 'const et = d.extraTime || { home: 0, away: 0 };', 'const et = { home: 0, away: 0 };'],
  ['h2h-copy-by-position', 'h.recent_matches.find(x => x && x.event_id === e.id)', 'h.recent_matches[0]'],
  ['count-check-removed', 'if (found !== expected) problems.push(', 'if (false) problems.push('],
  ['rule-break-not-a-problem', 'for (const e of broke) problems.push(', 'for (const e of []) problems.push('],
  ['teams-swapped-not-checked', 'p.homeTeamId === e.awayTeamId && p.awayTeamId === e.homeTeamId', 'true'],
  ['not-finished-ignored', 'for (const e of notFinished) problems.push(', 'for (const e of []) problems.push('],
  ['paged-not-flagged', 'if (j.next !== null && j.next !== undefined) { tally.paged++;', 'if (false) { tally.paged++;'],
  ['non-200-not-counted', 'if (r.status !== 200) { tally.notOk++;', 'if (r.status !== 200) {'],
  ['unreadable-body-not-counted', 'catch (e) { tally.unreadable++; tally.samples.push(`${leagueId} ${date}: body is not JSON`)', 'catch (e) { tally.samples.push(`${leagueId} ${date}: body is not JSON`)'],
  ['route-changed', '${RELAY}/bsd/events/by-date?date=${date}', '${RELAY}/bsd/events/season?date=${date}'],
  ['league-id-dropped', '&league_id=${leagueId}', ''],
  ['result-mapping-swapped', "home > away ? 'H' : home < away ? 'A' : 'D'", "home > away ? 'A' : home < away ? 'H' : 'D'"],
  ['archive-total-changed', "[7, '2026-02-17', 4],", "[7, '2026-02-17', 5],"],
  ['stage-made-optional', "stage: must(e, 'stage', v => typeof v === 'string' && v.length > 0, 'a non-empty string'),", "stage: must(e, 'stage', v => true, 'anything'),"],
  ['stop-flag-ignored', 'if (STOP_ON_NOT_OK && tally.notOk > 0) {', 'if (false) {'],
  ['stop-on-first-request-of-any-kind', 'if (STOP_ON_NOT_OK && tally.notOk > 0) {', 'if (STOP_ON_NOT_OK) {'],
  ['stop-not-named-as-a-problem', 'if (stoppedAt) s.problems.push(', 'if (false) s.problems.push('],
  ['stop-flag-always-on', "const STOP_ON_NOT_OK = process.env.KO_STOP_ON_NOT_OK === '1';", 'const STOP_ON_NOT_OK = true;'],
  ['quiet-flag-ignored', "...(QUIET ? { ninetyResults: undefined } : {})", '...({})'],
  ['quiet-flag-always-on', "const QUIET = process.env.KO_NO_OUTCOME_COUNTS === '1';", 'const QUIET = true;'],
  ['red-exit-removed', 'if (s.problems.length) { console.error(', 'if (false) { console.error('],
];

const baseFile = build('clean');
const bs = selfTest(baseFile);
console.log(`BASELINE clean: self-test status ${bs.status}`);
await integration(baseFile);
if (bs.status !== 0 || bad) { console.error('baseline is not green, stop'); server.close(); process.exit(4); }
let notCaught = 0;
for (const [name, anchor, repl] of MUTANTS) {
  const f = build(name, anchor, repl);
  const st = selfTest(f); let how;
  if (st.status !== 0) how = `self-test (${st.fails[0] || 'exit ' + st.status})`;
  else { const before = bad; await integration(f); if (bad > before) { how = `stub run (${bad - before} assertion(s) red)`; bad = before; } else { how = 'NOT CAUGHT'; notCaught++; } }
  console.log(`${how.startsWith('NOT') ? 'NOT CAUGHT' : 'CAUGHT    '}  ${name}  <- ${how}`);
}
console.log(`mutants: ${MUTANTS.length}, caught: ${MUTANTS.length - notCaught}, not caught: ${notCaught}`);
server.close();
process.exit(notCaught ? 1 : 0);
