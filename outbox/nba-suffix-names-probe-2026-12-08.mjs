#!/usr/bin/env node
// PROBE for jubilant-bassoon docs/CC-CMD-2026-12-08-nba-suffix-names-last-token.md (LAB-FIRST-A: a proof artifact lives here; the client keeps the CC-CMD and the fix).
//
// QUESTION. The NBA display builders take a player's last name as the last space-separated token (`name.split(' ').slice(-1)[0]`). For a suffixed name that token is the suffix. Does the client, run through its own
// code path on ESPN's real summary, print "Jr." where a name belongs? And what does the client's existing shared helper, lastNameOf() (MLBKEY-002), return for the same names?
//
// HOW. The functions are the CLIENT'S OWN TEXT, cut out of src/legacy/field.js by name and run in a vm; nothing is re-typed here. The only stand-ins are the network (fetch returns the real ESPN summary the client keeps as
// docs/adapter-fixtures-espn-nba-summary-ok.json) and four globals the functions read (the caches, teamNick, _gameSport, captureFieldError). Path A runs fetchNBAFinalBox -> shapeNBAEspnBox -> buildNBAPlayerContext and
// buildNBAScoreLeadersContext on that real summary. Path B (DESIGNED, labelled as designed) sets the summary's status to in play, period 2, and gives the three suffixed starters three fouls, then runs fetchNBALiveBoxscore
// -> buildFoulTroubleContext.
//
// WHAT IT DOES NOT COVER (printed again in the output, Rule 91): the officials line (inline in a long function, not extractable), the qMap name matcher (a closure inside fetchRosterAdvantage) and the clutch lookup are READ,
// not run: see the CC-CMD. 3 of the 6 sites are executed here (4 of 8 until 2026-12-09, see AMENDED).
//
// AMENDED 2026-12-09, declared before the re-run. Two things broke this probe and neither was a defect of its own: (1) the NBA on-court list was retired from the client (field-relay-nba docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, section 6),
//   so buildNBAOncourtContext and its designed entry are gone; run on the retired page the unamended probe stops with "function buildNBAOncourtContext found 0 times" (outbox/nba-suffix-names-probe-abort-before-amendment-2026-12-09.txt).
//   (2) fetchNBALiveBoxscore became a single-flight wrapper over readNBALiveBoxscore (client, A762 R11 to R13) and this probe was not re-run then: run on the page as committed before the retire (7e392f7c), path B stops with
//   "ReferenceError: _nbaLiveBoxscoreInflight is not defined" (outbox/nba-suffix-names-probe-abort-single-flight-2026-12-09.txt). It now cuts readNBALiveBoxscore as well and hands the vm the in-flight map.
//   Declared: every line of the output that does not name the client commit, a file hash, the list of cut functions, the stand-ins or the on-court builder is the same as outbox/nba-suffix-names-probe-after-2026-12-08.txt;
//   the sites executed fall from 4 of 8 to 3 of 6 (the on-court builder and Tier 0's qMap matcher left the client).
//
//   node outbox/nba-suffix-names-probe-2026-12-08.mjs --client <path to a jubilant-bassoon checkout> [--out <file>]
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const flag = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const CLIENT = flag('--client'), OUT = flag('--out');
if (!CLIENT) { console.error('usage: node outbox/nba-suffix-names-probe-2026-12-08.mjs --client <path to a jubilant-bassoon checkout> [--out <file>]'); process.exit(2); }
const SRC = path.join(CLIENT, 'src/legacy/field.js'), FIX = path.join(CLIENT, 'docs/adapter-fixtures-espn-nba-summary-ok.json');
const src = fs.readFileSync(SRC, 'utf8'), fixtureText = fs.readFileSync(FIX, 'utf8');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

// One top-level function, cut from its `function NAME(` (or `async function NAME(`) to the first `}` at the start of a line, the convention smoke.js already relies on for lastNameOf.
const fnText = (name) => {
  const re = new RegExp(`(?:^|\\n)((?:async )?function ${name}\\([^\\n]*\\{[\\s\\S]*?\\n\\})(?=\\n)`);
  const hits = src.split(new RegExp(`\\n(?:async )?function ${name}\\(`)).length - 1;
  if (hits !== 1) throw new Error(`function ${name} found ${hits} times in ${SRC}, expected 1`);
  return re.exec(src)[1];
};
const constText = (re, what) => { const m = re.exec(src); if (!m) throw new Error(`${what} not found`); return m[0]; };

const NAMES = ['espnEventIdOf', 'shapeNBAEspnBox', 'fetchNBAEspnSummary', 'readNBALiveBoxscore', 'fetchNBALiveBoxscore', 'fetchNBAFinalBox', 'lastNameOf', 'buildFoulTroubleContext', 'buildNBAScoreLeadersContext', 'buildNBAPlayerContext'];
const code = [constText(/const _MLB_SUFFIX_TOKENS = new Set\(\[[^\]]*\]\);/, '_MLB_SUFFIX_TOKENS'), ...NAMES.map(fnText)].join('\n');

const fixture = JSON.parse(fixtureText);
const clone = (o) => JSON.parse(JSON.stringify(o));

const makeCtx = (summary) => {
  const calls = [];
  const ctx = {
    console, AbortSignal,  // the ECMAScript built-ins are the vm's own; only these two are host objects
    FIELD_DEBUG: false, captureFieldError: () => {}, NBA_LIVE_BS_TTL: 90000,
    ESPN_SUMMARY_RELAY: 'http://mock/espn-summary',
    teamNick: (s) => String(s || '').split(' ').pop(),  // stand-in: the real one maps a team label to its nickname
    _gameSport: (g) => (g && g.sport) || '',
    fetch: async (url) => { calls.push(String(url)); return { ok: true, json: async () => summary }; },
    _nbaLiveBoxscoreCache: {}, _nbaLiveBoxscoreTs: {}, _nbaBoxscoreCache: {}, _nbaScoreLeaders: {}, _nbaLiveBoxscoreInflight: {},
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { ctx, calls };
};
const run = (ctx, expr) => vm.runInContext(expr, ctx);

const comp = fixture.header.competitions[0];
const home = comp.competitors.find((c) => c.homeAway === 'home'), away = comp.competitors.find((c) => c.homeAway === 'away');
const game = { _gameId: 'espn:401800001', home: home.team.displayName, away: away.team.displayName, sport: 'nba' };
const EID = '401800001';

say('# NBA suffix names probe, 2026-12-08');
const git = (...a) => { try { return execFileSync('git', ['-C', CLIENT, ...a], { encoding: 'utf8' }).trim(); } catch (e) { return `unreadable (${String(e.message).split('\n')[0]})`; } };
const dirty = git('status', '--porcelain', '--', 'src/legacy/field.js', 'docs/adapter-fixtures-espn-nba-summary-ok.json');
say(`client HEAD ${git('rev-parse', 'HEAD')}${dirty === '' ? ' (the two files read are unmodified)' : ` (the two files read have uncommitted changes: ${dirty.replace(/\s+/g, ' ')})`}`);
say(`src/legacy/field.js sha256[0:16] ${sha(src)}; docs/adapter-fixtures-espn-nba-summary-ok.json sha256[0:16] ${sha(fixtureText)}`);
say(`functions cut from the client's text and run in a vm: ${NAMES.join(', ')} (+ _MLB_SUFFIX_TOKENS)`);
say('stand-ins: fetch (returns the fixture), the four caches, the in-flight map, teamNick, _gameSport, captureFieldError, ESPN_SUMMARY_RELAY, NBA_LIVE_BS_TTL, FIELD_DEBUG');
say();

// The names in the real summary.
const SUFFIX = new Set(['jr.', 'sr.', 'ii', 'iii', 'iv', 'v', 'jr', 'sr']);
const athletes = fixture.boxscore.players.flatMap((t) => t.statistics[0].athletes.map((a) => a.athlete.displayName));
const suffixed = athletes.filter((n) => SUFFIX.has(n.split(' ').pop().toLowerCase()));
say(`## names in the real summary: ${athletes.length} athletes, ${suffixed.length} end in a suffix token: ${suffixed.join(', ')}`);
const offs = (fixture.gameInfo?.officials || []).map((o) => o.displayName);
say(`officials: ${offs.length} (${offs.join(', ')}), ${offs.filter((n) => SUFFIX.has(n.split(' ').pop().toLowerCase())).length} with a suffix token`);
say();

// What the two rules give for the same names.
const { ctx: c0 } = makeCtx(fixture);
say('## the two last-name rules, on every suffixed name in the real summary');
say('name                 | the NBA builders today: split(" ").slice(-1)[0] | the client helper lastNameOf(name)');
let todayJr = 0, helperKeeps = 0;
for (const n of suffixed) {
  const today = n.split(' ').slice(-1)[0], helper = run(c0, `lastNameOf(${JSON.stringify(n)})`);
  if (SUFFIX.has(today.toLowerCase())) todayJr++;
  if (helper.split(' ').length > 1) helperKeeps++;
  say(`${n.padEnd(20)} | ${JSON.stringify(today).padEnd(46)} | ${JSON.stringify(helper)}`);
}
say(`today's rule returns a bare suffix for ${todayJr} of ${suffixed.length}; lastNameOf keeps the surname beside the suffix for ${helperKeeps} of ${suffixed.length}`);
say();

// Path A: the real summary through the client's own final-box path.
{
  const { ctx, calls } = makeCtx(clone(fixture));
  await run(ctx, `fetchNBAFinalBox(${JSON.stringify(game)})`);
  say('## path A: fetchNBAFinalBox -> shapeNBAEspnBox -> the display builders, on the REAL summary');
  say(`requests made: ${JSON.stringify(calls)}`);
  say(`buildNBAPlayerContext  -> ${JSON.stringify(run(ctx, `buildNBAPlayerContext(${JSON.stringify(game)}, {})`))}`);
  say(`buildNBAScoreLeadersContext -> ${JSON.stringify(run(ctx, `buildNBAScoreLeadersContext(${JSON.stringify(EID)})`))}`);
  const cached = JSON.parse(run(ctx, `JSON.stringify(_nbaBoxscoreCache[${JSON.stringify(EID)}])`));
  say(`the top scorers the box holds, as the client stored them: ${[...cached.homePlayers, ...cached.awayPlayers].map((p) => p.name).join(', ')}`);
  say();
}

// Path B: DESIGNED in-play variant (period 2, the suffixed starters at three fouls), then the foul-trouble builder.
{
  const s = clone(fixture);
  const c = s.header.competitions[0];
  c.status = { ...(c.status || {}), period: 2, type: { ...((c.status || {}).type || {}), state: 'in', completed: false } };
  const names = s.boxscore.players[0].statistics[0].names;
  const iPf = names.indexOf('PF');
  let designed = 0;
  // Designed: every other athlete has no fouls, so the three-item cap on the line cannot push a suffixed player out of it.
  const noLine = [];
  for (const t of s.boxscore.players) for (const a of t.statistics[0].athletes) {
    if (a.stats.length !== names.length) { if (SUFFIX.has(a.athlete.displayName.split(' ').pop().toLowerCase())) noLine.push(a.athlete.displayName); continue; }  // a did-not-play row has no stat line
    if (SUFFIX.has(a.athlete.displayName.split(' ').pop().toLowerCase())) { a.starter = true; a.stats[iPf] = '3'; designed++; }
    else a.stats[iPf] = '0';
  }
  const { ctx } = makeCtx(s);
  await run(ctx, `fetchNBALiveBoxscore(${JSON.stringify(EID)})`);
  say(`## path B (DESIGNED, not an ESPN game in play): status.period 2, state in, ${designed} suffixed player(s) with a stat line made starters with PF 3, every other athlete with a stat line at PF 0` + (noLine.length ? `; ${noLine.join(', ')} has no stat line (did not play) and cannot be in foul trouble` : ''));
  say(`buildFoulTroubleContext -> ${JSON.stringify(run(ctx, `buildFoulTroubleContext(${JSON.stringify(EID)})`))}`);
  say();
}

say('## what path A shows and does not');
say('In the real summary none of the four top scorers is a suffixed player, so the two builders that read them print no suffix for THIS game. The defect appears when a suffixed player is a top-two scorer, a foul-trouble');
say('starter or on the floor; path B and the name table above show the text for those cases from designed inputs. How often a suffixed player is a top-two scorer over real games is NOT measured here.');
say();
say('## coverage (Rule 91)');
say('EXECUTED, from the client\'s own function text: 3 of 6 sites: buildFoulTroubleContext, buildNBAScoreLeadersContext, buildNBAPlayerContext.');
say('READ, not run: the officials line (inline in a long function, field.js "[OFFICIALS]"), the qMap matcher (a closure in fetchRosterAdvantage: computeQuality; Tier 0\'s matcher was retired 2026-12-09), and getNBAClutchProfile(name?.split(\' \').pop()).');
say('NOT COVERED: a live game; the real teamNick and _gameSport (stand-ins); what ESPN calls a player in prose; BDL season-average names (the qMap keys).');

if (OUT) fs.writeFileSync(OUT, lines.join('\n') + '\n');
