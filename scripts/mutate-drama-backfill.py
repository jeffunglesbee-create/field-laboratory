#!/usr/bin/env python3
"""Rule 90 for check-drama-backfill.py: the check must go red when drama-backfill.mjs regresses.

A regression check that has only ever been green proves nothing about the regressions it was written for.
This breaks field-relay-nba's scripts/drama-backfill.mjs one clause at a time, on a COPY in a temporary tree
(src/ is linked, never copied, and the relay checkout is never touched, so an interrupted run leaves nothing
mutated), and runs the named scenarios of scripts/check-drama-backfill.py against the copy. Every mutation
must turn them red.

Each mutation asserts its anchor matches exactly once; "NOT CAUGHT" with nothing mutated would be worse than
no test. The scenarios listed are the ones that are SUPPOSED to catch the mutation.

The second list breaks scripts/reset-drama-refused-read.mjs (the one-shot that resets the 10-31 row through the
relay's /d1/execute) the same way, against the `reset_row` scenario.

Usage (repository root):
  python3 scripts/mutate-drama-backfill.py [--script PATH] [--reset-script PATH] [--jobs N]
"""
import argparse
import concurrent.futures
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
CHECK = HERE / "check-drama-backfill.py"
DEFAULT_SCRIPT = ".relay-src/scripts/drama-backfill.mjs"
DEFAULT_RESET = ".relay-src/scripts/reset-drama-refused-read.mjs"

# (name, anchor, replacement, scenarios that must catch it, what going unnoticed would mean)
MUTATIONS = [
    ("D01 every failed read is stored as 0 again", "if (err instanceof EspnStatusError && ESPN_EVENT_ABSENT.has(err.status)) {", "if (true) {",
     ["refused_read", "next_run_scores_it"], "the 10-31 defect: a refusal becomes a permanent 0 behind the IS NULL guard"),
    ("D02 a 403 counts as the event being absent", "new Set([404, 410])", "new Set([404, 410, 403])",
     ["refused_read", "next_run_scores_it"], "ESPN's edge refusing us is stored as a measurement"),
    ("D03 a 429 counts as the event being absent", "new Set([404, 410])", "new Set([404, 410, 429])",
     ["refused_read"], "a rate limit is stored as a measurement"),
    ("D04 a 5xx counts as the event being absent", "new Set([404, 410])", "new Set([404, 410, 500, 503])",
     ["refused_read"], "an ESPN outage is stored as a measurement"),
    ("D05 a 404 is no longer absent", "new Set([404, 410])", "new Set([410])",
     ["absent_event"], "a game ESPN does not have is retried every two hours forever"),
    ("D06 a 410 is no longer absent", "new Set([404, 410])", "new Set([404])",
     ["absent_event"], "a game ESPN no longer has is retried every two hours forever"),
    ("D07 a deferred game is not remembered", "        } else {\n          deferred.add(game.id);\n", "        } else {\n",
     ["refused_read", "all_deferred"], "the loop refetches a NULL row in every batch"),
    ("D08 the deferred filter is ignored", "const fresh = games.filter(g => !deferred.has(g.id));", "const fresh = games;",
     ["refused_read", "all_deferred"], "a refused game is fetched again in every batch of the run"),
    ("D09 a batch of only deferred games does not stop the loop", "    if (fresh.length === 0) {\n      const outside = ", "    if (false) {\n      const outside = ",
     ["all_deferred"], "the run spins through all 30 batches on a list that cannot shrink"),
    ("D10 a failure is no longer counted as an error", "        totalErrors++;\n        totalProcessed++;\n      }\n\n      await sleep(DELAY_MS);", "        totalProcessed++;\n      }\n\n      await sleep(DELAY_MS);",
     ["refused_read", "absent_event", "all_deferred", "refused_write"], "a run that could not read a game ends green"),
    ("D11 the soccer reader drops the status", "throw new EspnStatusError(`ESPN soccer ${res.status} for event ${espnEventId} (${leagueSlug}) [${servedBy(res)}]`, res.status);", "throw new Error(`ESPN soccer ${res.status} for event ${espnEventId} (${leagueSlug}) [${servedBy(res)}]`);",
     ["absent_event"], "a soccer event ESPN does not have is never marked"),
    ("D12 the MLB reader drops the status", "throw new EspnStatusError(`ESPN MLB ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);", "throw new Error(`ESPN MLB ${res.status} for event ${espnEventId} [${servedBy(res)}]`);",
     ["absent_event"], "an MLB event ESPN does not have is never marked"),
    ("D13 the WNBA reader drops the status", "throw new EspnStatusError(`ESPN ${league.toUpperCase()} ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);", "throw new Error(`ESPN ${league.toUpperCase()} ${res.status} for event ${espnEventId} [${servedBy(res)}]`);",
     ["absent_event"], "a WNBA event ESPN does not have is never marked"),
    ("D14 a refused 0 write is forgotten", "            deferred.add(game.id);\n            console.error(`  [deferred] ${label}: the 0 was not stored", "            console.error(`  [deferred] ${label}: the 0 was not stored",
     ["refused_write"], "a game whose mark the relay refused is refetched in every batch"),
    ("D15 a failed score write is swallowed", "          await writeGameDrama(game.id, peak, arc);\n          console.log(`  [ok]", "          await writeGameDrama(game.id, peak, arc).catch(() => {});\n          console.log(`  [ok]",
     ["refused_write"], "a score the relay refused is reported as written"),
    ("D16 the soccer reader stops naming where its refusal came from", "(${leagueSlug}) [${servedBy(res)}]", "(${leagueSlug})",
     ["refused_read", "absent_event"], "the next 403 is again a bare status: ESPN, the relay and Cloudflare cannot be told apart"),
    ("D17 the MLB reader stops naming where its refusal came from", "ESPN MLB ${res.status} for event ${espnEventId} [${servedBy(res)}]", "ESPN MLB ${res.status} for event ${espnEventId}",
     ["absent_event"], "an MLB refusal is a bare status"),
    ("D18 the WNBA reader stops naming where its refusal came from", "ESPN ${league.toUpperCase()} ${res.status} for event ${espnEventId} [${servedBy(res)}]", "ESPN ${league.toUpperCase()} ${res.status} for event ${espnEventId}",
     ["absent_event"], "a WNBA refusal is a bare status"),
    ("D19 the relay's X-RELAY-Error stamp is dropped from the line", "${relayError === null ? 'none' : relayError}", "${'none'}",
     ["refused_read", "absent_event"], "the line cannot say whether the relay reached ESPN and ESPN refused"),
    ("D20 the data centre is dropped from the line", "ray === null ? 'unknown' : ray.split('-').pop()", "'unknown'",
     ["refused_read", "absent_event"], "the line cannot say which Cloudflare data centre served the refusal"),
    # CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard (field-relay-nba): the goal filter, the five names, the tally guard
    ("D21 the goal filter drops a converted penalty again", " || abbr === 'g' || txt === 'penalty - scored';", " || abbr === 'g';",
     ["penalty_goals_count"], "every game with a converted penalty reads short: a 0-0 series for a one-goal game, or a deferral that never clears"),
    ("D22 every penalty-typed event counts as a goal", "txt === 'penalty - scored';", "txt.includes('penalty');",
     ["penalty_goals_count"], "a saved, missed or woodwork-hit penalty is scored as a goal"),
    ("D23 the guard compares the total, not both sides", "if (last.homeScore !== sh || last.awayScore !== sa) {", "if (last.homeScore + last.awayScore !== sh + sa) {",
     ["tally_guard"], "goals credited to the wrong team are scored as the game"),
    ("D24 the guard compares only the home side", "if (last.homeScore !== sh || last.awayScore !== sa) {", "if (last.homeScore !== sh) {",
     ["tally_guard"], "a wrong away tally is scored as the game"),
    ("D25 the guard compares only the away side", "if (last.homeScore !== sh || last.awayScore !== sa) {", "if (last.awayScore !== sa) {",
     ["tally_guard"], "a wrong home tally is scored as the game"),
    ("D26 the guard is not called", "          assertTallyMatches(states, game);\n", "",
     ["tally_guard"], "a reading that does not rebuild the game's own final is stored as its score"),
    ("D27 a disagreement is stored as the absent 0", "if (err instanceof EspnStatusError && ESPN_EVENT_ABSENT.has(err.status)) {", "if ((err instanceof EspnStatusError && ESPN_EVENT_ABSENT.has(err.status)) || err instanceof TallyMismatchError) {",
     ["tally_guard"], "a disagreement becomes a permanent 0 behind the IS NULL guard"),
    ("D28 an unreadable stored final is not told apart", "if (!Number.isInteger(sh) || !Number.isInteger(sa)) {", "if (false) {",
     ["tally_guard"], "a game with no away score is reported as a tally disagreement of the wrong kind"),
    ("D29 the disagreement line is the generic error line", "'disagree' : 'error'", "'error' : 'error'",
     ["tally_guard"], "the log cannot be searched for the games the guard held back"),
    ("D30 Serie A is no longer soccer", "s === 'serie a' || ", "",
     ["five_competitions"], "140 Serie A finals are stored 0 again"),
    ("D31 EFL Championship is no longer soccer", "s === 'efl championship' || ", "",
     ["five_competitions"], "240 EFL Championship finals are stored 0 again"),
    ("D32 FA Cup is no longer soccer", "s === 'fa cup' || ", "",
     ["five_competitions"], "60 FA Cup finals are stored 0 again"),
    ("D33 EFL Cup is no longer soccer", "s === 'efl cup' || ", "",
     ["five_competitions"], "81 EFL Cup finals are stored 0 again"),
    ("D34 EFL Trophy is no longer soccer", "s === 'efl trophy' || ", "",
     ["five_competitions"], "107 EFL Trophy finals are stored 0 again"),
    ("D35 FA Cup is matched as a substring", "s === 'fa cup'", "s.includes('fa cup')",
     ["five_competitions"], "the women's FA Cup and any name holding it is scored as the men's"),
    ("D36 EFL Cup is matched as a substring", "s === 'efl cup'", "s.includes('efl cup')",
     ["five_competitions"], "a name holding \"efl cup\" is scored as the EFL Cup"),
    ("D37 EFL Cup is read under its own slug, which the relay refuses", "  if (s === 'epl') return 'eng.1';\n", "  if (s === 'epl') return 'eng.1';\n  if (s === 'efl cup') return 'eng.league_cup';\n",
     ["five_competitions"], "81 EFL Cup finals answer 403 espn-summary-path-not-whitelisted and are deferred for good"),
    # D3, owner ruling 2026-12-11: a soccer game still NULL 8 or more days after its date is not read again (bounded retry, 7 days)
    ("D38 the retry window is 8 days, not 7", "const SOCCER_RETRY_DAYS = 7;", "const SOCCER_RETRY_DAYS = 8;",
     ["soccer_retry_window"], "a game 8 days old is read again, a day past the ruling"),
    ("D39 the retry window is 6 days, not 7", "const SOCCER_RETRY_DAYS = 7;", "const SOCCER_RETRY_DAYS = 6;",
     ["soccer_retry_window"], "a game 7 days old, inside the ruling, is dropped a day early"),
    ("D40 a game exactly 7 days old is outside the window", "game.espn_event_id && game.date < retryCutoff) {", "game.espn_event_id && game.date <= retryCutoff) {",
     ["soccer_retry_window"], "the boundary day is lost: off by one against the ruling"),
    ("D41 the window binds every sport, not only soccer", "if (sport === 'soccer' && game.espn_event_id && game.date < retryCutoff) {", "if (game.espn_event_id && game.date < retryCutoff) {",
     ["soccer_retry_window"], "an old MLB, WNBA or AFL game is never scored, and the ruling was about soccer"),
    ("D42 a soccer row with no event id is stale instead of stored 0", "if (sport === 'soccer' && game.espn_event_id && game.date < retryCutoff) {", "if (sport === 'soccer' && game.date < retryCutoff) {",
     ["soccer_retry_window"], "a game ESPN has no event for is left NULL for good instead of marked cannot-be-scored"),
    ("D43 a stale row is stored as the 0 mark", "        stale.add(game.id);\n        console.log(`  [stale]", "        stale.add(game.id);\n        await writeGameDrama(game.id, 0, null);\n        console.log(`  [stale]",
     ["soccer_retry_window"], "the write-once 0 the owner ruled against: a game forfeited for good, and Rule 45 implicated"),
    ("D44 a stale row is read anyway", "not read, nothing written, stays NULL`);\n        continue;\n", "not read, nothing written, stays NULL`);\n",
     ["soccer_retry_window"], "the bound only changes a log line: every old row is still read on every run"),
    ("D45 a stale row is not remembered as deferred", "        deferred.add(game.id);\n        stale.add(game.id);\n", "        stale.add(game.id);\n",
     ["soccer_retry_window"], "the loop refetches the same stale rows in every batch"),
    ("D46 a stale row fails the run", "not read, nothing written, stays NULL`);\n        continue;\n", "not read, nothing written, stays NULL`);\n        totalErrors++;\n        continue;\n",
     ["soccer_retry_window"], "the scheduled workflow is red every two hours for a row the owner ruled to leave"),
    ("D47 a stale row's date triggers a recompute", "        stale.add(game.id);\n        console.log(`  [stale]", "        stale.add(game.id);\n        touchedDates.add(game.date);\n        console.log(`  [stale]",
     ["soccer_retry_window"], "night stars and jinx are recomputed for a date nothing was scored on"),
    ("D48 the clock the run is given is ignored", "const given = process.env.DRAMA_BACKFILL_TODAY;", "const given = undefined;",
     ["soccer_retry_window"], "the window cannot be checked on any day but the one the check is run on"),
    ("D49 a clock that is not a date falls back to the real one", "    throw new Error(`DRAMA_BACKFILL_TODAY must be a YYYY-MM-DD date, got ${JSON.stringify(given)}`);", "    return new Date().toISOString().slice(0, 10);",
     ["soccer_retry_window"], "a misspelled date is scored against the wrong day without a word"),
    ("D50 the stop message does not say the rows are stale", "${outside} older than ${SOCCER_RETRY_DAYS} days: not read, not retried", "${outside} not read",
     ["soccer_retry_window"], "a run that ends on a batch of stale rows says nothing about why"),
    ("D51 the stale line does not name the game", "console.log(`  [stale] ${label}: older than", "console.log(`  [stale] : older than",
     ["soccer_retry_window"], "a row left NULL for good cannot be found in the log"),
    ("D52 the stale line does not say why", "older than ${SOCCER_RETRY_DAYS} days (dated before ${retryCutoff}); not read, nothing written", "not read, nothing written",
     ["soccer_retry_window"], "a row left NULL for good is not explained where it is named"),
    ("D53 the Done line drops the stale count", "${stale.size > 0 ? ` (${stale.size} older than ${SOCCER_RETRY_DAYS} days, not read)` : ''}", "",
     ["soccer_retry_window"], "the run's own total does not say how many rows were left"),
    ("D54 the window is counted forward from the run", "- SOCCER_RETRY_DAYS * 86400000", "+ SOCCER_RETRY_DAYS * 86400000",
     ["soccer_retry_window"], "every current game is outside the window and no soccer row is ever scored"),
    # basketball: the NBA was filed under 'other' and stored 0 without a read (534 finals, 2026-10-03 to 2026-12-25)
    ("D55 the NBA is filed under 'other' again", "  if (s === 'nba') return 'nba';\n", "",
     ["basketball"], "every NBA final is stored as a permanent 0"),
    ("D56 the NBA has no scoring of its own", "sport === 'wnba' || sport === 'nba') {\n    base", "sport === 'wnba') {\n    base",
     ["basketball"], "an NBA game is scored on the soccer scale"),
    ("D57 a clock of bare seconds is read as minutes again", "const mins = clock.includes(':') ? (parseInt(clock) || 0) : 0;", "const mins = parseInt(clock) || 0;",
     ["basketball"], "the last minute of every basketball game is read as the middle of the quarter"),
    ("D58 the basketball reading is not held to the final", "fetchBasketballHistoricalStates(game.espn_event_id, sport);\n          // A value is written once, so the plays have to rebuild the game's own final first.\n          if (states.length > 0) assertTallyMatches(states, game);\n", "fetchBasketballHistoricalStates(game.espn_event_id, sport);\n",
     ["basketball"], "plays of another game, or a short feed, are stored as the score"),
    ("D59 the NBA is read under the WNBA's path", "fetchBasketballHistoricalStates(game.espn_event_id, sport);", "fetchBasketballHistoricalStates(game.espn_event_id, 'wnba');",
     ["basketball"], "no NBA event is found"),
    ("D60 basketball trusts ESPN's running score again", "return { homeScore, awayScore, period: p.period?.number ?? 1,", "return { homeScore: p.homeScore, awayScore: p.awayScore, period: p.period?.number ?? 1,",
     ["basketball"], "a game whose running score ends a few points off is never scored"),
    ("D61 an old disagreeing basketball game fails the run again", "['nba', 'wnba', 'nhl', 'football'].includes(sport) && game.date < retryCutoff) {", "false) {",
     ["basketball"], "the scheduled workflow is red every two hours for a game whose plays never add up"),
    ("D62 a new basketball disagreement is silenced too", "['nba', 'wnba', 'nhl', 'football'].includes(sport) && game.date < retryCutoff) {", "['nba', 'wnba', 'nhl', 'football'].includes(sport)) {",
     ["basketball"], "a disagreement on a game played yesterday ends green"),
    ("D63 the NHL is filed under 'other' again", "  if (s === 'nhl') return 'nhl';\n", '',
     ['hockey'], 'every hockey game is stored 0 without being read'),
    ("D64 the NFL and college football are filed under 'other' again", "  if (s === 'nfl' || s === 'cfb') return 'football';\n", '',
     ['football'], 'every football game is stored 0 without being read'),
    ('D65 football is matched by a piece of the name', "if (s === 'nfl' || s === 'cfb') return 'football';", "if (s === 'nfl' || s === 'cfb' || s.includes('fl')) return 'football';",
     ['five_competitions'], "CFL and UFL are read from the NFL's path"),
    ('D66 the hockey clock is read as time left', 'const left = 20 * 60 - (m * 60 + sec);', 'const left = m * 60 + sec;',
     ['hockey'], 'the late bonus lands on the first five minutes of the third'),
    ('D67 the hockey late bonus starts a minute early', 'else if (period===3 && mins<5) timeBonus=18;', 'else if (period===3 && mins<=5) timeBonus=18;',
     ['hockey'], "not the app's formula"),
    ('D68 hockey overtime earns nothing', 'if (period>3) timeBonus=25;', 'if (period>4) timeBonus=25;',
     ['hockey'], 'an overtime winner is scored as the third period'),
    ('D69 the third period earns nothing', 'else if (period===3) timeBonus=8;', '',
     ['hockey'], "not the app's formula"),
    ('D70 a power play is never seen', "powerPlay: strength === 'Shorthanded' || (strength === 'Power Play' && !p.scoringPlay),", 'powerPlay: false,',
     ['hockey'], 'the situation bonus is silently gone'),
    ('D71 a short-handed play is not a power play', "strength === 'Shorthanded' || ", '',
     ['hockey'], 'half the plays of a power play are missed'),
    ('D72 a power-play goal keeps its power play', ' && !p.scoringPlay),', '),',
     ['hockey'], 'the bonus is paid after the penalty has ended'),
    ('D73 a tied power play is paid as a one-goal one', 'if (st.powerPlay && diff===0) sitBonus += 18;', 'if (st.powerPlay && diff===0) sitBonus += 15;',
     ['hockey'], "not the app's formula"),
    ('D74 a two-goal power play is paid', 'else if (st.powerPlay && diff<=1)', 'else if (st.powerPlay && diff<=2)',
     ['hockey'], "not the app's formula"),
    ("D75 hockey trusts ESPN's running score", 'return {\n      homeScore, awayScore, period:', 'return {\n      homeScore: p.homeScore, awayScore: p.awayScore, period:',
     ['hockey'], 'a shootout game ends on the shootout tally'),
    ('D76 a hockey summary with no home team is added up', 'if (!homeId) throw new Error(`ESPN NHL event', 'if (false) throw new Error(`ESPN NHL event',
     ['hockey'], 'every goal is given to the visitors'),
    ('D77 a league id is asked of ESPN', 'if (/^\\d{10}$/.test(game.espn_event_id)) {', 'if (false) {',
     ['hockey'], "a second copy of a game turns the run red or is read as ESPN's"),
    ('D78 the hockey reading is not held to the final', 'states = await fetchHockeyHistoricalStates(game.espn_event_id);\n          if (states.length > 0) assertTallyMatches(states, game);\n', 'states = await fetchHockeyHistoricalStates(game.espn_event_id);\n',
     ['hockey'], 'a wrong reconstruction is written once, for good'),
    ('D79 the football reading is not held to the final', "'college-football');\n          if (states.length > 0) assertTallyMatches(states, game);\n", "'college-football');\n",
     ['football'], 'a wrong reconstruction is written once, for good'),
    ('D80 the hockey reader drops the status', 'throw new EspnStatusError(`ESPN NHL ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);', 'throw new Error(`ESPN NHL ${res.status}`);',
     ['hockey'], 'a hockey event ESPN does not have is never marked'),
    ('D81 the football reader drops the status', 'throw new EspnStatusError(`ESPN ${league} ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);', 'throw new Error(`ESPN ${league} ${res.status}`);',
     ['football'], 'a football event ESPN does not have is never marked'),
    ('D82 only the first drive is read', '(data.drives?.previous || []).flatMap(', '(data.drives?.previous || []).slice(0, 1).flatMap(',
     ['football'], "the peak is the first drive's"),
    ("D83 college football is read under the NFL's path", "game.sport === 'NFL' ? 'nfl' : 'college-football'", "'nfl'",
     ['football'], 'every college game is a 404 and stored 0'),
    ('D84 football overtime earns nothing', 'if (period>4) timeBonus=20;', 'if (period>5) timeBonus=20;',
     ['football'], "not the app's formula"),
    ('D85 the last two minutes start a minute late', 'mins<2) timeBonus=18;\n      else if (period===4) timeBonus=8;', 'mins<1) timeBonus=18;\n      else if (period===4) timeBonus=8;',
     ['football'], "not the app's formula"),
    ('D86 under a minute is read as unknown, as the app does', "const mins = clock.includes(':') ? parseInt(clock) : NaN;", 'const mins = parseInt(clock) || 12;',
     ['football'], 'the closing seconds lose the late bonus'),
    ('D87 the fourth quarter is paid wrong', 'else if (period===4) timeBonus=8;', 'else if (period===4) timeBonus=10;',
     ['football'], "not the app's formula"),
    ('D88 the end of the first half earns nothing', 'else if (period===2 && mins<2) timeBonus=5;', '',
     ['football'], "not the app's formula"),
    ('D89 a fourth down earns nothing', 'if (st.down===4) sitBonus += period>=4 ? 8 : 5;', '',
     ['football'], 'the situation bonus is silently gone'),
    ('D90 a late fourth down is paid as an early one', 'period>=4 ? 8 : 5', '5',
     ['football'], "not the app's formula"),
    ('D91 the red zone ends a yard early', 'st.yardsToEndzone<=20', 'st.yardsToEndzone<=19',
     ['football'], "not the app's formula"),
    ('D92 a kickoff or a try counts as the red zone', 'st.down>0 && ', '',
     ['football'], 'a play with no down is paid'),
    ('D93 the football margin table is changed', "// The app's table for hockey and both kinds of American football.\n    base = diff===0 ? 1.0 : diff<=3 ? 0.82", "// The app's table for hockey and both kinds of American football.\n    base = diff===0 ? 1.0 : diff<=3 ? 0.72",
     ['football'], "not the app's formula"),
    ('D94 an old disagreeing hockey or football game fails the run', "['nba', 'wnba', 'nhl', 'football'].includes(sport)", "['nba', 'wnba'].includes(sport)",
     ['hockey', 'football'], 'every scheduled run is red for ever'),
    ('D95 shootout attempts are counted as goals', "if (p.period?.displayValue === 'SO') {", 'if (false) {',
     ['hockey'], 'a game listing every attempt never rebuilds its final'),
    ('D96 a second overtime is read as a shootout', "if (p.period?.displayValue === 'SO') {", 'if (p.period?.number >= 5) {',
     ['hockey'], 'a playoff overtime winner is not counted'),
    ('D97 a home shootout win adds nothing', 'states[states.length - 1].homeScore++;', 'states[states.length - 1].homeScore += 0;',
     ['hockey'], 'the game never rebuilds its final'),
    ('D98 an away shootout win is not looked for', 'else if (awayShootout > homeShootout) states[states.length - 1].awayScore++;', '',
     ['hockey'], 'half the shootout games never rebuild'),
    ('D99 the score is never taken from the scoring plays', 'if (score) { ({ homeScore, awayScore } = score); found++; }', 'if (score) { found++; }',
     ['football'], 'every football game reads as 0-0 throughout'),
    ('D100 the running score on the play is read instead', '      homeScore,\n      awayScore,\n      period:    p.period?.number ?? 1,', '      homeScore: p.homeScore ?? 0,\n      awayScore: p.awayScore ?? 0,\n      period:    p.period?.number ?? 1,',
     ['football'], 'stray scores reach the arc and games with a wrong last play never rebuild'),
    ('D101 a scoring play missing from the drives is ignored', 'if (plays.length && found !== scored.size) {', 'if (false) {',
     ['football'], 'a score change is read late and the value is stored anyway'),
]

# (name, anchor, replacement, what going unnoticed would mean)
RESET_MUTATIONS = [
    ("R01 the row is reset whatever it holds", "if (row.drama_peak !== 0 || row.drama_arc !== 'null' || row.espn_event_id !== EVENT) {", "if (false) {",
     "a real score on that row is wiped"),
    ("R02 the reset does not need ESPN to have key events", "if (keyEvents === 0) throw new Error(", "if (false) throw new Error(",
     "a reset that the next backfill run cannot score is done anyway"),
    ("R03 the number of rows changed is not checked", "if (changes !== 1) throw new Error(", "if (false) throw new Error(",
     "an update that touched two rows is reported as done"),
    ("R04 the row is not read back", "if (after.length !== 1 || after[0].drama_peak !== null || after[0].drama_arc !== null) {", "if (false) {",
     "a reset the database did not apply is reported as done"),
]


def run_check(script, scenarios, reset=None):
    cmd = [sys.executable, str(CHECK), "--script", str(script), "--only", ",".join(scenarios)]
    if reset is not None:
        cmd += ["--reset-script", str(reset)]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=400,
                       env={"PATH": __import__("os").environ["PATH"], "PYTHONDONTWRITEBYTECODE": "1"})
    return p.returncode, p.stdout + p.stderr


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", default=DEFAULT_SCRIPT)
    ap.add_argument("--reset-script", default=DEFAULT_RESET)
    ap.add_argument("--jobs", type=int, default=3)
    args = ap.parse_args()
    src = pathlib.Path(args.script).resolve()
    if not src.exists():
        print(f"FAIL: no script at {src}")
        return 1
    reset_src = pathlib.Path(args.reset_script).resolve()
    if not reset_src.exists():
        print(f"FAIL: no reset script at {reset_src}")
        return 1
    original = src.read_text()
    reset_original = reset_src.read_text()
    relay_src = src.parent.parent / "src"
    scenarios = sorted({s for m in MUTATIONS for s in m[3]})
    with tempfile.TemporaryDirectory() as td:
        td = pathlib.Path(td)

        def tree(name, text):
            d = td / name
            (d / "scripts").mkdir(parents=True)
            (d / "src").symlink_to(relay_src, target_is_directory=True)
            (d / "scripts" / "drama-backfill.mjs").write_text(text)
            return d / "scripts" / "drama-backfill.mjs"

        base_tree = tree("base", original)
        code, out = run_check(base_tree, scenarios + ["reset_row"], reset_src)
        if code != 0:
            print("FAIL: the check is already red on the clean scripts for the scenarios used here.")
            print(out[-1500:])
            return 1
        print(f"baseline: {len(scenarios) + 1} scenarios green on the clean scripts\n")

        jobs = []
        for i, (name, anchor, repl, scn, why) in enumerate(MUTATIONS):
            hits = original.count(anchor)
            if hits != 1 or original.replace(anchor, repl) == original:
                print(f"FAIL       {name}\n            anchor matched {hits} times, expected 1 -- NOTHING MUTATED.")
                jobs.append((name, why, scn, None))
                continue
            path = tree(f"m{i:02d}", original.replace(anchor, repl))
            jobs.append((name, why, scn, lambda path=path, scn=scn: run_check(path, scn)))

        for i, (name, anchor, repl, why) in enumerate(RESET_MUTATIONS):
            hits = reset_original.count(anchor)
            if hits != 1 or reset_original.replace(anchor, repl) == reset_original:
                print(f"FAIL       {name}\n            anchor matched {hits} times, expected 1 -- NOTHING MUTATED.")
                jobs.append((name, why, ["reset_row"], None))
                continue
            d = td / f"r{i:02d}"
            d.mkdir()
            mutated = d / "reset-drama-refused-read.mjs"
            mutated.write_text(reset_original.replace(anchor, repl))
            jobs.append((name, why, ["reset_row"], lambda mutated=mutated: run_check(base_tree, ["reset_row"], mutated)))

        def one(job):
            if job[3] is None:
                return None
            try:
                return job[3]()[0] != 0
            except subprocess.TimeoutExpired:
                return True  # a check that hangs on a regression is red, if slowly

        with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as ex:
            results = list(ex.map(one, jobs))

    caught = 0
    for (name, why, scn, _), red in zip(jobs, results):
        if red is None:
            continue
        print(f'{"CAUGHT    " if red else "NOT CAUGHT"} {name}\n            ({why}; by {", ".join(scn)})')
        caught += 1 if red else 0
    print(f"\n{caught} of {len(jobs)} mutations caught ({len(MUTATIONS)} of the backfill, {len(RESET_MUTATIONS)} of the reset).")
    print("COVERAGE: which failures are stored and which are retried, the loop's end, the error count, each reader's status,")
    print("the two writes, the soccer goal filter (a converted penalty counts, a saved or missed one does not), the five exact")
    print("competition names and their slug, and the tally guard (both sides, the unreadable final, the log line, the loop's end).")
    print("Basketball: the NBA's filing, scale, clock, path and final. Hockey and football: filing, margins, time bonuses, clock direction, power play, fourth down, red zone, path, drives, final.")
    print("It does NOT cover the AFL reader (it fetches ESPN directly), the FIFA-ranking lookup,")
    print("or the recompute posts' headers.")
    return 0 if caught == len(jobs) else 1


if __name__ == "__main__":
    sys.exit(main())
