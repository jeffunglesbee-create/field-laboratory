#!/usr/bin/env python3
"""Regression check for field-relay-nba's scripts/drama-backfill.mjs: a read that failed is not a score.

WHAT IT HOLDS. On 2026-10-31 at 19:37Z the backfill asked the relay for ESPN's summary of Bayern v Dortmund
(event 401884754), was answered HTTP 403, and its error path wrote drama_peak = 0 "to clear this game from the
missing queue". /archive/drama-by-id writes only while drama_peak IS NULL (CC-CMD-2026-07-06), so that 0 is
final: the same request answers 200 today and the row still says 0, next to five Bundesliga rows of that day
that hold 52 to 70. This check runs the script UNMODIFIED against a local copy of the relay routes it calls
(the missing-queue list, the guarded write, the ESPN proxy with the relay's own pass-through of upstream
statuses, the two recompute posts) and requires:

  * a read that failed (403, 429, 500, 503, a dropped connection, a body that is not JSON) writes NOTHING for
    that game: the row stays NULL, the game is fetched once in the run, the rest of the batch is still scored,
    the run ends non-zero and says "deferred", and the NEXT run scores it;
  * only ESPN saying the event does not exist (404, 410) stores the 0 "cannot be scored" mark, once, through
    each reader (soccer, MLB, WNBA), and the run still counts it as an error;
  * the error line of a read that failed names where the answer came from: the relay's X-RELAY-Error stamp and
    the Cloudflare data centre (cf-ray), through each reader (soccer, MLB, WNBA). The 403s of 10-31 and 11-03
    stayed unattributed because only the status was logged;
  * a batch in which every game is deferred ends the loop (the relay keeps listing a NULL row, 20 at a time);
  * what already worked is kept: a game is scored, an unsupported sport and an empty reading store 0, and a
    write the relay refused is not stored as a score;
  * (CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard, field-relay-nba) a soccer reading is held to the game's
    own final: the key events must rebuild the stored home and away score, or nothing is written, the game stays
    NULL, the log says [disagree] with both finals, and the run ends non-zero. Both sides are compared, not the
    total. Serie A, EFL Championship, FA Cup, EFL Cup and EFL Trophy are soccer by exact name (they were stored 0
    by a substring match: 628 finals, 2026-12-11) and are read under the default slug (the relay refuses
    eng.league_cup); a converted penalty (ESPN's type text "Penalty - Scored") is a goal, a saved, missed or
    woodwork-hit one is not;
  * (same CC-CMD, D3, owner ruling 2026-12-11: "bounded retry, 7 days") a soccer game that is still NULL and was played
    more than 7 days before the run is not read again: nothing is written (no 0 either: that mark is write-once and
    would forfeit the game), it stays NULL, the log says [stale], it does not fail the run and it does not trigger a
    recompute; a game exactly 7 days old is still read. Other sports are not bound, and a soccer row with no ESPN event
    id still stores its 0. A batch of only stale rows ends the loop (rows behind the relay's 20-row window are not
    reached: the known limit, with its trigger in the CC-CMD);
  * scripts/reset-drama-refused-read.mjs, the one-shot that sets the 10-31 row back to NULL through the relay's
    authenticated /d1/execute, touches nothing unless the row is exactly the stored refusal, ESPN answers for the
    event now and the update changes exactly one row, and checks it by reading the row back.

WHAT IT DOES NOT HOLD. The real relay and the real ESPN. The stand-in answers the shapes the script reads
(the relay's relayFetch passes an upstream status through with the body "espn-summary returned N"; probed live
2026-11-03: a missing event answers 404 for soccer and MLB). It does not run the AFL reader, which fetches
ESPN directly.

Usage (repository root; stdlib only, needs `node`):
  python3 scripts/check-drama-backfill.py [--script PATH] [--only NAME[,NAME]]
  --script  default .relay-src/scripts/drama-backfill.mjs (verify.yml checks the relay out there); the
            script imports ../src/identity-resolver.js, so it must sit in a tree with a src/ beside scripts/
  --reset-script  default .relay-src/scripts/reset-drama-refused-read.mjs (scenario reset_row)
  --only    run only the named scenarios (the mutation harness uses this)
"""
import argparse
import json
import os
import pathlib
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DEFAULT_SCRIPT = ".relay-src/scripts/drama-backfill.mjs"
DEFAULT_RESET = ".relay-src/scripts/reset-drama-refused-read.mjs"
RESET_ID, RESET_EVENT = "Bundesliga_2026-10-31_e401884754", "401884754"
NOKEYEVENTS = "nokeyevents"
OK, EMPTY, RESET, BADJSON = "ok", "empty", "reset", "badjson"
LIST_FIELDS = ("id", "sport", "date", "home", "away", "home_score", "away_score", "espn_event_id")

SOCCER_OK = {
    "header": {"competitions": [{"competitors": [
        {"homeAway": "home", "team": {"id": "10"}}, {"homeAway": "away", "team": {"id": "20"}}]}]},
    "keyEvents": [
        {"type": {"text": "Goal", "abbreviation": "g"}, "team": {"id": "10"}, "period": {"number": 1}, "clock": {"displayValue": "30'"}},
        {"type": {"text": "Goal", "abbreviation": "g"}, "team": {"id": "20"}, "period": {"number": 2}, "clock": {"displayValue": "70'"}},
    ],
}
MLB_OK = {"plays": [
    {"homeScore": 0, "awayScore": 0, "period": {"number": 1}, "clock": {"displayValue": ""}, "outs": 0},
    {"homeScore": 3, "awayScore": 3, "period": {"number": 9}, "clock": {"displayValue": ""}, "outs": 2,
     "onSecond": {}, "pitchCount": {"balls": 3, "strikes": 2}},
]}
def hoops(*states, column=None):
    """An ESPN basketball summary. A state is (period, clock text, home points so far, away points so far); each side's
    increase becomes a scoring play. `column` overwrites ESPN's running score on the last play, as some real games do."""
    plays, seen = [], {"10": 0, "20": 0}
    for q, c, h, a in states:
        for team, now in (("10", h), ("20", a)):
            if now != seen[team]:
                value, seen[team] = now - seen[team], now
                plays.append({"period": {"number": q}, "clock": {"displayValue": c}, "homeScore": seen["10"], "awayScore": seen["20"],
                              "scoringPlay": True, "scoreValue": value, "team": {"id": team}})
        if not plays:
            plays.append({"period": {"number": q}, "clock": {"displayValue": c}, "homeScore": 0, "awayScore": 0})
    if column:
        plays[-1]["homeScore"], plays[-1]["awayScore"] = column
    return {"header": {"competitions": [{"competitors": [{"homeAway": "home", "team": {"id": "10"}}, {"homeAway": "away", "team": {"id": "20"}}]}]},
            "plays": plays}


BASKETBALL_OK = hoops((1, "12:00", 0, 0), (4, "1:00", 1, 1))


HEADER = {"competitions": [{"competitors": [{"homeAway": "home", "team": {"id": "10"}}, {"homeAway": "away", "team": {"id": "20"}}]}]}


def ice(*states, column=None):
    """An ESPN hockey summary. A state is (period, ELAPSED clock text, strength, home goals so far, away goals so far);
    a goal is a scoring play. `column` overwrites ESPN's running score on the last play, as after a shootout."""
    plays, seen = [], (0, 0)
    for q, c, strength, h, a in states:
        period = {"number": q, "displayValue": {4: "OT", 5: "SO", 6: "2OT"}.get(q, str(q))}
        play = {"period": period, "clock": {"displayValue": c}, "strength": {"text": strength}, "homeScore": h, "awayScore": a}
        if (h, a) != seen:
            play.update(scoringPlay=True, scoreValue=(h - seen[0]) + (a - seen[1]), team={"id": "10" if h != seen[0] else "20"})
            seen = (h, a)
        plays.append(play)
    if column:
        plays[-1]["homeScore"], plays[-1]["awayScore"] = column
    return {"header": HEADER, "plays": plays}


def gridiron(*states, column=None):
    """An ESPN football summary: the plays sit in drives, two here, and the scoring plays are also listed apart. A state
    is (period, clock text, home points, away points, down, yards to the end zone). `column` maps a play's number to the
    running score ESPN wrongly prints on it."""
    plays, scoring, seen = [], [], (0, 0)
    for i, (q, c, h, a, down, yte) in enumerate(states):
        if (h, a) != seen:
            scoring.append({"id": f"p{i}", "homeScore": h, "awayScore": a})
            seen = (h, a)
        ch, ca = (column or {}).get(i, (h, a))
        plays.append({"id": f"p{i}", "period": {"number": q}, "clock": {"displayValue": c}, "homeScore": ch, "awayScore": ca,
                      "start": {"down": down, "yardsToEndzone": yte}})
    half = len(plays) // 2
    return {"header": HEADER, "scoringPlays": scoring, "drives": {"previous": [{"plays": plays[:half]}, {"plays": plays[half:]}]}}


DROP = object()  # answer by closing the connection
# Every answer from a Cloudflare Worker carries cf-ray, whose last segment is the data centre that served it;
# the relay's ESPN pass-through also stamps X-RELAY-Error: espn-summary-<status> on a non-OK answer
# (src/cache-helpers.js, relayFetch). The 403s of 2026-10-31 and 2026-11-03 could not be told apart
# (ESPN through the Worker, the relay, Cloudflare in front of it) because the log kept only the status.
STAND_IN_COLO = "IAD"
STAND_IN_RAY = f"8f0a1b2c3d4e5f60-{STAND_IN_COLO}"


def game(n, sport="Bundesliga", event=None, date="2026-10-31", score=(1, 1)):
    # The stored final defaults to 1-1: the final the stand-in's SOCCER_OK answer rebuilds. A soccer reading is held
    # to the game's own final (the tally guard), so a stored 2-2 against that answer would be deferred, not scored.
    ev = str(event if event is not None else 4000000 + n)
    return {"id": f"{sport}_{date}_e{ev}", "sport": sport, "date": date, "home": f"Home{n}", "away": f"Away{n}",
            "home_score": score[0], "away_score": score[1], "espn_event_id": ev}


class Relay:
    """The routes the script calls, with the guard the real /archive/drama-by-id has."""

    def __init__(self, games, espn=None, fail_write=(), update_changes=None, update_noop=False):
        self.rows = {g["id"]: dict(g, drama_peak=None, drama_arc=None) for g in games}
        self.order = [g["id"] for g in games]
        self.espn = dict(espn or {})
        self.fail_write = set(fail_write)
        self.writes = []      # (id, peak, arc, "stored" | "skipped" | "refused")
        self.espn_hits = {}   # event id -> requests
        self.slugs = {}       # event id -> the league slug it was asked under
        self.recomputes = []  # (path, date)
        self.unknown = []
        self.listings = 0
        self.runaway = None  # set when one event is fetched more often than any correct run needs
        self.update_changes = update_changes  # /d1/execute UPDATE reports this many changes (None: the real count)
        self.update_noop = update_noop        # ... and reports changes without applying them
        self.d1 = []                          # (kind, params) of every /d1/execute call
        self.lock = threading.Lock()

    def stored(self, gid):
        return [w for w in self.writes if w[0] == gid and w[3] == "stored"]

    def handle(self, method, path, query, body, headers=None):
        headers = headers or {}
        with self.lock:
            if method == "GET" and path == "/archive/drama-missing":
                self.listings += 1
                limit = min(20, int((query.get("limit") or ["5"])[0] or 5))
                rows = [self.rows[i] for i in self.order if self.rows[i]["drama_peak"] is None][:limit]
                return 200, {"ok": True, "games": [{k: r[k] for k in LIST_FIELDS} for r in rows]}, "application/json"
            if method == "POST" and path == "/archive/drama-by-id":
                doc = json.loads(body or b"{}")
                gid = doc.get("id")
                if gid in self.fail_write:
                    self.writes.append((gid, doc.get("drama_peak"), doc.get("drama_arc"), "refused"))
                    return 500, {"ok": False, "error": "d1 busy", "id": gid}, "application/json"
                row = self.rows.get(gid)
                if row is not None and row["drama_peak"] is not None:
                    self.writes.append((gid, doc.get("drama_peak"), doc.get("drama_arc"), "skipped"))
                    return 200, {"ok": True, "skipped": True, "reason": "already_scored", "id": gid}, "application/json"
                if row is not None:
                    row["drama_peak"], row["drama_arc"] = doc.get("drama_peak"), doc.get("drama_arc")
                self.writes.append((gid, doc.get("drama_peak"), doc.get("drama_arc"), "stored"))
                return 200, {"ok": True, "id": gid, "changes": 1}, "application/json"
            m = re.match(r"^/espn-summary/sports/([a-z]+)/([a-z0-9.-]+)/summary$", path)
            if method == "GET" and m:
                ev = (query.get("event") or [""])[0]
                self.espn_hits[ev] = self.espn_hits.get(ev, 0) + 1
                self.slugs[ev] = m.group(2)
                if self.espn_hits[ev] > 3 and not self.runaway:
                    self.runaway = f"event {ev} fetched {self.espn_hits[ev]} times"
                how = self.espn.get(ev, OK)
                if how is RESET:
                    return DROP
                if how == BADJSON:
                    return 200, "<html>maintenance</html>", "text/html"
                if isinstance(how, int):
                    return how, f"espn-summary returned {how}", "text/plain"
                if isinstance(how, dict):
                    return 200, how, "application/json"
                if how == EMPTY:
                    return 200, {"plays": []}, "application/json"
                if how == NOKEYEVENTS:
                    return 200, {"keyEvents": []}, "application/json"
                return 200, (MLB_OK if m.group(1) == "baseball" else BASKETBALL_OK if m.group(1) == "basketball" else SOCCER_OK), "application/json"
            if method == "POST" and path == "/d1/execute":
                if headers.get("X-FIELD-Relay") != "stand-in":
                    return 401, "unauthorized", "text/plain"
                doc = json.loads(body or b"{}")
                sql, params = doc.get("sql", ""), doc.get("params") or []
                if sql.strip().upper().startswith("SELECT"):
                    self.d1.append(("select", params))
                    row = self.rows.get(params[0])
                    return 200, {"success": True, "results": [dict(row)] if row else [], "meta": {}}, "application/json"
                self.d1.append(("update", params))
                row = self.rows.get(params[0]) if params else None
                hit = bool(row) and row["drama_peak"] == 0 and row["drama_arc"] == params[1] and row["espn_event_id"] == params[2]
                if hit and not self.update_noop:
                    row["drama_peak"], row["drama_arc"] = None, None
                changes = self.update_changes if self.update_changes is not None else (1 if hit else 0)
                return 200, {"success": True, "results": [], "meta": {"changes": changes}}, "application/json"
            if method == "GET" and path.startswith("/fifa-rankings/"):
                return 404, "no ranking", "text/plain"
            if method == "POST" and path in ("/analytics/night-stars/recompute", "/analytics/jinx/recompute"):
                self.recomputes.append((path, (query.get("date") or [""])[0]))
                return 200, {}, "application/json"
            self.unknown.append((method, path))
            return 404, {"ok": False, "error": "not in the stand-in"}, "application/json"


def handler_for(relay):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _serve(self, method):
            u = urlparse(self.path)
            n = int(self.headers.get("Content-Length") or 0)
            res = relay.handle(method, u.path, parse_qs(u.query), self.rfile.read(n) if n else b"", self.headers)
            if res is DROP:
                self.close_connection = True
                try:
                    self.connection.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                return
            status, body, ctype = res
            data = (body if isinstance(body, str) else json.dumps(body)).encode()
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("cf-ray", STAND_IN_RAY)
            if isinstance(body, str) and body.startswith("espn-summary returned "):
                self.send_header("X-RELAY-Error", f"espn-summary-{status}")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            self._serve("GET")

        def do_POST(self):
            self._serve("POST")

    return H


DEFAULT_TODAY = "2026-11-01"  # one day after the default fixture date, so a default soccer row is inside the retry window


def run_script(script, relay, timeout=120, secret="stand-in", today=DEFAULT_TODAY):
    """One run of the script against `relay`, on the day `today` (its DRAMA_BACKFILL_TODAY). -> (exit code, stdout + stderr)."""
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(relay))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    root = pathlib.Path(script).resolve().parent.parent
    env = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", "/tmp"),
           "RELAY_BASE": f"http://127.0.0.1:{srv.server_address[1]}"}
    if secret is not None:
        env["RELAY_SHARED_SECRET"] = secret
    if today is not None:
        env["DRAMA_BACKFILL_TODAY"] = today
    try:
        p = subprocess.Popen(["node", str(pathlib.Path(script).resolve())], cwd=root, env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        out = []
        reader = threading.Thread(target=lambda: out.append(p.stdout.read()), daemon=True)
        reader.start()
        t0 = time.monotonic()
        while p.poll() is None:
            if relay.runaway or time.monotonic() - t0 > timeout:
                p.kill()
                p.wait()
                reader.join(5)
                why = relay.runaway or f"no exit in {timeout} s"
                return 125, "".join(out) + f"\nRUNAWAY: {why}"
            time.sleep(0.05)
        reader.join(10)
        return p.returncode, "".join(out)
    finally:
        srv.shutdown()
        srv.server_close()


class Tally:
    def __init__(self):
        self.n = 0
        self.fails = []

    def ok(self, label, cond, detail=""):
        self.n += 1
        if not cond:
            self.fails.append(f"{label}" + (f"  [{detail}]" if detail else ""))


SCENARIOS = {}


def scenario(fn):
    SCENARIOS[fn.__name__] = fn
    return fn


def scored(relay, gid):
    s = relay.stored(gid)
    return len(s) == 1 and isinstance(s[0][1], (int, float)) and s[0][1] > 0 and s[0][2] is not None


@scenario
def scores(t, script):
    games = [game(1), game(2), game(3, "MLB", event=5000003)]
    r = Relay(games)
    code, log = run_script(script, r)
    t.ok("scores: exit 0", code == 0, f"exit {code}: {log[-300:]}")
    t.ok("scores: every game stored once, as a measurement", all(scored(r, g["id"]) for g in games), str(r.writes))
    t.ok("scores: nothing deferred", "0 deferred" in log, log[-200:])
    t.ok("scores: night-stars and jinx recomputed for the touched date",
         sorted(set(r.recomputes)) == [("/analytics/jinx/recompute", "2026-10-31"), ("/analytics/night-stars/recompute", "2026-10-31")],
         str(r.recomputes))
    t.ok("scores: the stand-in saw no route it does not know", not r.unknown, str(r.unknown))
    t.ok("scores: no event fetched more than three times", not r.runaway, str(r.runaway))


@scenario
def refused_read(t, script):
    for how in (403, 429, 500, 503, RESET, BADJSON):
        tag = f"a read that failed ({how})"
        bad, good = game(1, event=4001), game(2, event=4002)
        r = Relay([bad, good], espn={"4001": how})
        code, log = run_script(script, r)
        t.ok(f"{tag}: nothing written for the game", not any(w[0] == bad["id"] for w in r.writes), str(r.writes))
        t.ok(f"{tag}: its row is still NULL", r.rows[bad["id"]]["drama_peak"] is None, str(r.rows[bad["id"]]))
        t.ok(f"{tag}: fetched once in the run", r.espn_hits.get("4001") == 1, str(r.espn_hits))
        t.ok(f"{tag}: the rest of the batch is still scored", scored(r, good["id"]), str(r.writes))
        t.ok(f"{tag}: the run ends non-zero", code == 1, f"exit {code}")
        t.ok(f"{tag}: the log says deferred, once", log.count("[deferred]") == 1 and "1 deferred" in log, log[-400:])
        if isinstance(how, int):
            t.ok(f"{tag}: the error line names the relay's stamp and the data centre",
                 f"X-RELAY-Error: espn-summary-{how}" in log and f"data centre: {STAND_IN_COLO}" in log, log[-400:])


@scenario
def absent_event(t, script):
    for sport, how in (("Bundesliga", 404), ("Bundesliga", 410), ("MLB", 404), ("MLB", 410), ("WNBA", 404)):
        tag = f"ESPN says {sport} event is absent ({how})"
        g = game(1, sport, event=4101)
        r = Relay([g], espn={"4101": how})
        code, log = run_script(script, r)
        s = r.stored(g["id"])
        t.ok(f"{tag}: the 0 mark is stored once", len(s) == 1 and s[0][1] == 0 and s[0][2] is None, str(r.writes))
        t.ok(f"{tag}: fetched once", r.espn_hits.get("4101") == 1, str(r.espn_hits))
        t.ok(f"{tag}: still counted as an error", code == 1, f"exit {code}")
        t.ok(f"{tag}: the log says absent, not deferred", "[absent]" in log and "[deferred]" not in log, log[-300:])
        t.ok(f"{tag}: the error line names the relay's stamp and the data centre",
             f"X-RELAY-Error: espn-summary-{how}" in log and f"data centre: {STAND_IN_COLO}" in log, log[-300:])


@scenario
def next_run_scores_it(t, script):
    g = game(1, event=4201)
    r = Relay([g], espn={"4201": 403})
    run_script(script, r)
    t.ok("run 1 (403): the row is still NULL", r.rows[g["id"]]["drama_peak"] is None, str(r.writes))
    r.espn["4201"] = OK
    code, log = run_script(script, r)
    t.ok("run 2 (ESPN answers): the game is scored for real", scored(r, g["id"]) and not [w for w in r.writes if w[3] == "skipped"], str(r.writes))
    t.ok("run 2: exit 0", code == 0, f"exit {code}")


@scenario
def all_deferred(t, script):
    games = [game(i, event=4300 + i, date="2026-10-31") for i in range(1, 26)]
    r = Relay(games, espn={g["espn_event_id"]: 403 for g in games})
    code, log = run_script(script, r)
    t.ok("25 games all refused: nothing written", not r.writes, str(r.writes[:3]))
    t.ok("25 games all refused: the loop ends in a few listings", r.listings <= 3, f"{r.listings} listings")
    t.ok("25 games all refused: the 20 listed are fetched once each, the other 5 not at all",
         sum(r.espn_hits.values()) == 20 and all(v == 1 for v in r.espn_hits.values()), str(r.espn_hits))
    t.ok("25 games all refused: ends non-zero and says why", code == 1 and "all deferred" in log, f"exit {code}: {log[-300:]}")


@scenario
def kept_behaviour(t, script):
    nhl, empty = game(1, "CFL", event=4401), game(2, "MLB", event=4402)
    r = Relay([nhl, empty], espn={"4402": EMPTY})
    code, log = run_script(script, r)
    t.ok("unsupported sport: stored 0 without asking ESPN", [w[1:] for w in r.stored(nhl["id"])] == [(0, None, "stored")] and "4401" not in r.espn_hits, str(r.writes))
    t.ok("empty reading: stored 0 as no-states", [w[1:] for w in r.stored(empty["id"])] == [(0, None, "stored")] and "[no-states]" in log, str(r.writes))
    t.ok("both: exit 0, nothing deferred", code == 0 and "0 deferred" in log, f"exit {code}")


@scenario
def refused_write(t, script):
    a, b = game(1, event=4501), game(2, event=4502)
    r = Relay([a], espn={}, fail_write={a["id"]})
    code, log = run_script(script, r)
    t.ok("a write the relay refused is not a stored score", not r.stored(a["id"]) and r.rows[a["id"]]["drama_peak"] is None, str(r.writes))
    t.ok("a refused write: the game is tried once, deferred, run non-zero", r.espn_hits.get("4501") == 1 and "[deferred]" in log and code == 1, f"hits {r.espn_hits} exit {code}")
    r = Relay([b], espn={"4502": 404}, fail_write={b["id"]})
    code, log = run_script(script, r)
    t.ok("an absent event whose 0 was refused: tried once, deferred, nothing stored", r.espn_hits.get("4502") == 1 and not r.stored(b["id"]) and "the 0 was not stored" in log and code == 1,
         f"hits {r.espn_hits} exit {code}: {log[-300:]}")


def soccer_summary(*evts):
    """A soccer summary the way ESPN serves it, measured 2026-12-11 on 875 games: type.text carries the kind and
    type.abbreviation is EMPTY. evts: (type text, side "home"|"away", minute). Team ids match SOCCER_OK's header."""
    return {"header": SOCCER_OK["header"], "keyEvents": [
        {"type": {"text": text, "abbreviation": ""}, "team": {"id": "10" if side == "home" else "20"},
         "period": {"number": 1 if minute <= 45 else 2}, "clock": {"displayValue": f"{minute}'"}}
        for text, side, minute in evts]}


EMPTY_SERIES = [52] * 14 + [57, 57, 62, 62, 70]  # the arc of a 0-0 game, the one a missing goal list used to produce
FIVE = ("Serie A", "EFL Championship", "FA Cup", "EFL Cup", "EFL Trophy")


def reading(r, gid):
    """The one stored (peak, arc as a list), or None."""
    s = r.stored(gid)
    if len(s) != 1:
        return None
    arc = s[0][2]
    return s[0][1], (json.loads(arc) if isinstance(arc, str) else arc)


@scenario
def five_competitions(t, script):
    games = [game(i + 1, sp, event=4600 + i) for i, sp in enumerate(FIVE)]
    r = Relay(games)
    code, log = run_script(script, r)
    for g in games:
        ev = g["espn_event_id"]
        t.ok(f"{g['sport']}: scored once, as a measurement", scored(r, g["id"]), str(r.writes))
        t.ok(f"{g['sport']}: read once, under the default slug", r.espn_hits.get(ev) == 1 and r.slugs.get(ev) == "fifa.world", f"{r.espn_hits} {r.slugs}")
    t.ok("five competitions: exit 0, nothing deferred", code == 0 and "0 deferred" in log, f"exit {code}: {log[-300:]}")
    t.ok("five competitions: no route the stand-in (and so the relay) does not serve was asked for", not r.unknown, str(r.unknown))
    # exact names, not a new substring: a name that merely contains one of them stays unsupported (0 without asking ESPN)
    others = [game(i + 10, sp, event=4650 + i) for i, sp in enumerate(("Serie B", "Women's FA Cup", "EFL Cup Women", "CFL", "UFL"))]
    r = Relay(others)
    code, log = run_script(script, r)
    for g in others:
        t.ok(f"{g['sport']}: not one of the five: stored 0 without asking ESPN", [w[1:] for w in r.stored(g["id"])] == [(0, None, "stored")] and g["espn_event_id"] not in r.espn_hits, f"{r.writes} {r.espn_hits}")


@scenario
def penalty_goals_count(t, script):
    # A converted penalty is a goal: the same game with its goals typed "Goal" and typed "Penalty - Scored" reads the
    # same. Read under Bundesliga, which is soccer today, so this isolates the goal filter from the classifier (a
    # Serie A game before the classifier fix is stored 0 both ways, and "the same" would pass on two zeros).
    cases = (
        ("one penalty goal", (1, 0), [("home", 30)]),
        ("two penalty goals, one each", (1, 1), [("home", 20), ("away", 70)]),
        ("a penalty goal in stoppage time", (0, 1), [("away", 90)]),
    )
    for label, score, goals in cases:
        a, b = game(1, "Bundesliga", event=4701, score=score), game(2, "Bundesliga", event=4702, score=score)
        r = Relay([a, b], espn={
            "4701": soccer_summary(*[("Penalty - Scored", side, m) for side, m in goals]),
            "4702": soccer_summary(*[("Goal", side, m) for side, m in goals]),
        })
        code, log = run_script(script, r)
        ra, rb = reading(r, a["id"]), reading(r, b["id"])
        t.ok(f"{label}: scored for real, and the same as the game typed Goal", ra is not None and ra[0] > 0 and ra == rb, f"{ra} {rb} {log[-300:]}")
        t.ok(f"{label}: not the 0-0 arc", ra is not None and ra[1] != EMPTY_SERIES, str(ra))
        t.ok(f"{label}: exit 0, nothing deferred", code == 0 and "0 deferred" in log and "[disagree]" not in log, f"exit {code}: {log[-300:]}")
    # only a converted penalty is a goal
    g, c = game(3, "Bundesliga", event=4703, score=(1, 0)), game(4, "Bundesliga", event=4704, score=(1, 0))
    r = Relay([g, c], espn={
        "4703": soccer_summary(("Goal", "home", 30), ("Penalty - Saved", "away", 60), ("Penalty - Missed", "home", 75), ("Penalty - Hit Woodwork", "away", 80)),
        "4704": soccer_summary(("Goal", "home", 30)),
    })
    code, log = run_script(script, r)
    t.ok("a saved, a missed and a woodwork-hit penalty are not goals", reading(r, g["id"]) is not None and reading(r, g["id"])[0] > 0 and reading(r, g["id"]) == reading(r, c["id"]), f"{reading(r, g['id'])} {reading(r, c['id'])} {log[-300:]}")
    t.ok("those games: exit 0, nothing deferred", code == 0 and "[disagree]" not in log, f"exit {code}: {log[-300:]}")


@scenario
def tally_guard(t, script):
    for sport in ("Serie A", "Bundesliga"):
        tag = f"{sport}, key events rebuild 0-0 and the stored final is 1-0"
        bad, good = game(1, sport, event=4801, score=(1, 0)), game(2, sport, event=4802)
        r = Relay([bad, good], espn={"4801": NOKEYEVENTS})
        code, log = run_script(script, r)
        t.ok(f"{tag}: nothing written, the row stays NULL", not any(w[0] == bad["id"] for w in r.writes) and r.rows[bad["id"]]["drama_peak"] is None, str(r.writes))
        t.ok(f"{tag}: the log says [disagree] and names both finals and the event", "[disagree]" in log and "rebuild 0-0" in log and "stored final is 1-0" in log and "4801" in log, log[-500:])
        t.ok(f"{tag}: deferred once, fetched once, the rest of the batch scored, the run ends non-zero",
             log.count("[deferred]") == 1 and r.espn_hits.get("4801") == 1 and scored(r, good["id"]) and code == 1, f"exit {code} {r.espn_hits} {log[-300:]}")
    # a true 0-0 is still a 0-0: the empty series is the right reading of it
    z = game(1, "Serie A", event=4811, score=(0, 0))
    r = Relay([z], espn={"4811": NOKEYEVENTS})
    code, log = run_script(script, r)
    t.ok("a stored 0-0 against no key events is scored, with the 0-0 arc", reading(r, z["id"]) == (70, EMPTY_SERIES) and code == 0 and "[disagree]" not in log, f"{reading(r, z['id'])} exit {code}: {log[-300:]}")
    # both sides, not the total: two home goals against a stored 0-2
    s = game(1, "EFL Cup", event=4821, score=(0, 2))
    r = Relay([s], espn={"4821": soccer_summary(("Goal", "home", 20), ("Goal", "home", 60))})
    code, log = run_script(script, r)
    t.ok("same total, other split (2-0 rebuilt, 0-2 stored): nothing written", not r.writes and "[disagree]" in log and "rebuild 2-0" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    # ... and the home side agreeing is not enough: one home goal rebuilt against a stored 1-1
    h = game(1, "EFL Trophy", event=4822, score=(1, 1))
    r = Relay([h], espn={"4822": soccer_summary(("Goal", "home", 30))})
    code, log = run_script(script, r)
    t.ok("home side equal, away side not (1-0 rebuilt, 1-1 stored): nothing written", not r.writes and "[disagree]" in log and "rebuild 1-0" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    # a stored final that cannot be read is not a final to compare with
    u = game(1, "Serie A", event=4831)
    u["away_score"] = None
    r = Relay([u])
    code, log = run_script(script, r)
    t.ok("a stored final with no away score: nothing written, deferred", not r.writes and "[deferred]" in log and "not readable" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    # the row stays NULL and is retried: once the final agrees, the next run scores it
    n = game(1, "Serie A", event=4841, score=(2, 2))
    r = Relay([n])
    run_script(script, r)
    t.ok("run 1 (rebuilt 1-1, stored 2-2): the row is still NULL", r.rows[n["id"]]["drama_peak"] is None and not r.writes, str(r.writes))
    r.rows[n["id"]]["home_score"], r.rows[n["id"]]["away_score"] = 1, 1
    code, log = run_script(script, r)
    t.ok("run 2 (stored 1-1): scored for real, exit 0", scored(r, n["id"]) and code == 0, f"exit {code}: {log[-300:]}")
    # a batch in which every game disagrees ends the loop, like one in which every read failed
    games = [game(i, "Serie A", event=4900 + i, score=(3, 3)) for i in range(1, 26)]
    r = Relay(games)
    code, log = run_script(script, r)
    t.ok("25 games that disagree: nothing written", not r.writes, str(r.writes[:3]))
    t.ok("25 games that disagree: the loop ends in a few listings, 20 fetched once each, the other 5 not at all",
         r.listings <= 3 and sum(r.espn_hits.values()) == 20 and all(v == 1 for v in r.espn_hits.values()), f"{r.listings} listings {r.espn_hits}")
    t.ok("25 games that disagree: ends non-zero and says why", code == 1 and "all deferred" in log, f"exit {code}: {log[-300:]}")


@scenario
def soccer_retry_window(t, script):
    today = "2027-03-01"   # far from any day this check is run on, so a script that reads the real clock is wrong
    d7, d8, d30 = "2027-02-22", "2027-02-21", "2027-01-30"
    # a soccer game older than 7 days is not read, not written (no 0), does not fail the run, and is named
    old, edge, fresh = game(1, "Serie A", event=5101, date=d8), game(2, "Bundesliga", event=5102, date=d7), game(3, "EFL Cup", event=5103, date=today)
    r = Relay([fresh, edge, old])
    code, log = run_script(script, r, today=today)
    t.ok("8 days old: not read, nothing written, the row stays NULL",
         "5101" not in r.espn_hits and not any(w[0] == old["id"] for w in r.writes) and r.rows[old["id"]]["drama_peak"] is None, f"{r.espn_hits} {r.writes[:3]}")
    t.ok("8 days old: the [stale] line names the game, its event and the 7 days",
         any("[stale]" in ln and old["home"] in ln and "5101" in ln and "older than 7 days" in ln for ln in log.splitlines()), log[-500:])
    t.ok("7 days old: still read and scored", r.espn_hits.get("5102") == 1 and scored(r, edge["id"]), f"{r.espn_hits} {r.writes}")
    t.ok("today: read and scored", scored(r, fresh["id"]), str(r.writes))
    t.ok("a stale row is not a failure: exit 0, counted as deferred and said to be older than 7 days in the Done line",
         code == 0 and "1 deferred (1 older than 7 days, not read)" in log and "[error]" not in log and "[deferred]" not in log, f"exit {code}: {log[-300:]}")
    t.ok("a stale row's date triggers no recompute", ("/analytics/night-stars/recompute", d8) not in r.recomputes and ("/analytics/jinx/recompute", d8) not in r.recomputes, str(r.recomputes))
    # all five competitions added on 2026-12-11 and a 30-day-old game are bound the same way
    olds = [game(i + 1, sp, event=5200 + i, date=d30) for i, sp in enumerate(FIVE)]
    r = Relay(olds)
    code, log = run_script(script, r, today=today)
    t.ok("30 days old, the five competitions: none read, none written", not r.espn_hits and not r.writes, f"{r.espn_hits} {r.writes}")
    t.ok("30 days old, the five competitions: five [stale] lines, exit 0", log.count("[stale]") == 5 and code == 0, f"exit {code}: {log[-300:]}")
    # inside the window a disagreement is still deferred and retried: the bound does not turn the guard off
    d = game(1, "Serie A", event=5301, date=d7, score=(2, 2))
    r = Relay([d])
    code, log = run_script(script, r, today=today)
    t.ok("7 days old and the tally disagrees: read once, [disagree], nothing written, exit 1",
         r.espn_hits.get("5301") == 1 and "[disagree]" in log and not r.writes and code == 1, f"exit {code} {r.espn_hits}: {log[-300:]}")
    # nothing was written for the stale row, so the same row is scored on a day when it is inside the window
    s = game(1, "Serie A", event=5401, date=d8)
    r = Relay([s])
    run_script(script, r, today=today)
    t.ok("stale on 03-01: the row is still NULL, no write of any kind", r.rows[s["id"]]["drama_peak"] is None and not r.writes, str(r.writes))
    code, log = run_script(script, r, today="2027-02-28")
    t.ok("the same row on 02-28 (7 days old): scored for real", scored(r, s["id"]) and code == 0, f"exit {code}: {log[-300:]}")
    # other sports are not bound, and a soccer row with no event id still stores its 0
    mlb, nhl = game(1, "MLB", event=5501, date=d30), game(2, "CFL", event=5502, date=d30)
    noev = game(3, "Serie A", event=5503, date=d30)
    noev["espn_event_id"] = None
    r = Relay([mlb, nhl, noev])
    code, log = run_script(script, r, today=today)
    t.ok("a 30-day-old MLB game is scored", scored(r, mlb["id"]), f"{r.espn_hits} {r.writes}")
    t.ok("a 30-day-old game of an unsupported sport stores its 0 as before", [w[1:] for w in r.stored(nhl["id"])] == [(0, None, "stored")], str(r.writes))
    t.ok("a 30-day-old soccer row with no event id stores its 0 as before", [w[1:] for w in r.stored(noev["id"])] == [(0, None, "stored")], str(r.writes))
    t.ok("those three: exit 0, nothing stale", code == 0 and "[stale]" not in log, f"exit {code}: {log[-300:]}")
    # a batch of only stale rows ends the loop: the rows behind the relay's 20-row window are not reached this run
    stale = [game(i, "Serie A", event=5600 + i, date=d30) for i in range(1, 26)]
    behind = game(99, "MLB", event=5699, date="2026-12-01")
    r = Relay(stale + [behind])
    code, log = run_script(script, r, today=today)
    t.ok("25 stale rows: nothing read, nothing written", not r.espn_hits and not r.writes, f"{len(r.espn_hits)} events read, {len(r.writes)} writes: {r.writes[:2]}")
    t.ok("25 stale rows: the loop ends in a few listings, exits 0, and the Batch line says 20 of the 20 are older than 7 days",
         r.listings <= 3 and code == 0 and any(ln.startswith("Batch") and "all deferred" in ln and "20 older than 7 days: not read, not retried" in ln for ln in log.splitlines()),
         f"{r.listings} listings exit {code}: {log[-300:]}")
    t.ok("25 stale rows: the row behind the 20-row window is not reached (the known limit)", r.rows[behind["id"]]["drama_peak"] is None, f"{len(r.writes)} writes")
    # the clock the run uses is the one it is given, and a clock that is not a date stops the run before it lists anything
    r = Relay([game(1, "Serie A", event=5701, date=d8)])
    code, log = run_script(script, r, today="not-a-date")
    t.ok("a clock that is not a date: the run stops before listing, nothing read or written, exit non-zero",
         code != 0 and r.listings == 0 and not r.espn_hits and not r.writes and "DRAMA_BACKFILL_TODAY" in log, f"exit {code} {r.listings}: {log[-300:]}")


def refusal_row():
    g = game(1, event=RESET_EVENT)
    g["id"] = RESET_ID
    return g


def reset_relay(peak=0, arc="null", espn=None, **kw):
    r = Relay([refusal_row()], espn=espn or {RESET_EVENT: OK}, **kw)
    r.rows[RESET_ID]["drama_peak"], r.rows[RESET_ID]["drama_arc"] = peak, arc
    return r


def updates(r):
    return [p for k, p in r.d1 if k == "update"]


@scenario
def reset_row(t, script):
    rs = RESET_SCRIPT[0]
    row = lambda r: (r.rows[RESET_ID]["drama_peak"], r.rows[RESET_ID]["drama_arc"])
    r = reset_relay()
    code, log = run_script(rs, r)
    t.ok("reset: the stored refusal is set back to NULL, once", code == 0 and row(r) == (None, None) and len(updates(r)) == 1, f"exit {code} row {row(r)} {log[-300:]}")
    t.ok("reset: the update is bound to the id, the 'null' arc and the event", updates(r) == [[RESET_ID, "null", RESET_EVENT]], str(updates(r)))
    t.ok("reset: the log shows before, proof, reset and after", all(x in log for x in ("[before]", "[proof]", "[reset] changes=1", "[after]")), log[-300:])
    r = reset_relay(peak=None, arc=None)
    code, log = run_script(rs, r)
    t.ok("reset: a row already NULL is left alone", code == 0 and not updates(r) and "nothing to reset" in log, f"exit {code} {log[-200:]}")
    for what, kw in (("a real score (57)", dict(peak=57, arc="[52, 57]")), ("a 0 with a real arc", dict(peak=0, arc="[52, 57]"))):
        r = reset_relay(**kw)
        code, log = run_script(rs, r)
        t.ok(f"reset: {what} is refused and untouched", code == 1 and not updates(r) and row(r) == (kw["peak"], kw["arc"]) and "refusing to touch it" in log, f"exit {code} {log[-250:]}")
    for what, how in (("ESPN refusing the event now", 403), ("ESPN answering with no key events", NOKEYEVENTS)):
        r = reset_relay(espn={RESET_EVENT: how})
        code, log = run_script(rs, r)
        t.ok(f"reset: {what} is not a reset", code == 1 and not updates(r) and row(r) == (0, "null"), f"exit {code} {log[-250:]}")
    r = reset_relay(update_changes=2)
    code, log = run_script(rs, r)
    t.ok("reset: an update that reports two changes fails the run", code == 1 and "expected exactly 1" in log, f"exit {code} {log[-250:]}")
    r = reset_relay(update_changes=0)
    code, log = run_script(rs, r)
    t.ok("reset: an update that reports no change fails the run", code == 1, f"exit {code} {log[-250:]}")
    r = reset_relay(update_noop=True)
    code, log = run_script(rs, r)
    t.ok("reset: a reset that did not take is caught by reading the row back", code == 1 and "read back after the reset" in log, f"exit {code} {log[-250:]}")
    r = Relay([], espn={})
    code, log = run_script(rs, r)
    t.ok("reset: a missing row fails the run", code == 1 and not updates(r) and "found 0" in log, f"exit {code} {log[-250:]}")
    r = reset_relay()
    code, log = run_script(rs, r, secret=None)
    t.ok("reset: no secret, no call", code == 1 and not r.d1 and "RELAY_SHARED_SECRET is not set" in log, f"exit {code} calls {r.d1} {log[-200:]}")


# The only close moment is inside the last minute, where ESPN writes the clock as seconds with no colon ("34.8").
# Three points apart in the fourth with under two minutes left is 0.82 * 52 + 18 = 61; read as 34 MINUTES it is 53,
# and on the soccer scale the opening tie (52) is the most this game reaches.
LAST_MINUTE = hoops((1, "12:00", 0, 0), (1, "6:00", 20, 2), (4, "5:00", 90, 72), (4, "34.8", 93, 90))


@scenario
def basketball(t, script):
    for sport, league in (("NBA", "nba"), ("WNBA", "wnba")):
        tag = f"{sport} final"
        g = game(1, sport, event=4301, score=(93, 90))
        r = Relay([g], espn={"4301": LAST_MINUTE})
        code, log = run_script(script, r)
        got = reading(r, g["id"])
        t.ok(f"{tag}: scored from the play-by-play, exit 0", got is not None and got[0] == 61 and code == 0, f"{got} exit {code}: {log[-300:]}")
        t.ok(f"{tag}: the arc holds one reading per play", got is not None and isinstance(got[1], list) and len(got[1]) == len(LAST_MINUTE["plays"]), str(got))
        t.ok(f"{tag}: asked under its own league", r.slugs.get("4301") == league, str(r.slugs))
        # the reading must rebuild the game's own final, as a soccer reading must
        bad = game(2, sport, event=4302, score=(100, 99))
        r = Relay([bad], espn={"4302": LAST_MINUTE})
        code, log = run_script(script, r)
        t.ok(f"{tag} whose plays rebuild another score: nothing written, deferred", not r.writes and "[disagree]" in log and "rebuild 93-90" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    # ESPN's running score column ends two points off in some games; the scoring plays still add up
    g = game(5, "NBA", event=4305, score=(93, 90))
    drift = hoops((1, "12:00", 0, 0), (1, "6:00", 20, 2), (4, "5:00", 90, 72), (4, "34.8", 93, 90), column=(95, 90))
    r = Relay([g], espn={"4305": drift})
    code, log = run_script(script, r)
    got = reading(r, g["id"])
    t.ok("NBA whose running score ends off: scored from the scoring plays", got is not None and got[0] == 61 and code == 0, f"{got} exit {code}: {log[-300:]}")
    # a week on, plays that still do not rebuild the final are left alone and stop failing the run
    old = game(6, "NBA", event=4306, date="2026-10-20", score=(100, 99))
    r = Relay([old], espn={"4306": LAST_MINUTE})
    code, log = run_script(script, r)
    t.ok("an old NBA game whose plays disagree: nothing written, the run is green, the line names it",
         not r.writes and code == 0 and any("[unbuildable]" in ln and "4306" in ln and "rebuild 93-90" in ln for ln in log.splitlines()) and "[error]" not in log, f"{r.writes} exit {code}: {log[-300:]}")
    # a summary that names no home team cannot be added up, so nothing is written
    g = game(7, "NBA", event=4307, score=(93, 90))
    r = Relay([g], espn={"4307": {"plays": LAST_MINUTE["plays"]}})
    code, log = run_script(script, r)
    t.ok("NBA summary with no home team: nothing written, deferred", not r.writes and "no home team" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    g = game(3, "NBA", event=4303)
    r = Relay([g], espn={"4303": 403})
    code, log = run_script(script, r)
    t.ok("NBA read refused (403): nothing written, the row stays NULL", not r.writes and "[deferred]" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    g = game(4, "NBA", event=4304)
    r = Relay([g], espn={"4304": 404})
    code, log = run_script(script, r)
    t.ok("NBA event ESPN does not have (404): the 0 mark, once", reading(r, g["id"]) == (0, None) and "[absent]" in log, f"{r.writes}: {log[-300:]}")


# Each reading is the app's formula for that state. In hockey the play clock is time ELAPSED, so 15:01 in the third is
# 4:59 left (the late bonus) and 2:00 is 18 minutes left (not). A power-play goal ends the power play; a short-handed one
# does not.
ICE = ice((1, "0:00", "Even Strength", 0, 0), (1, "5:00", "Power Play", 1, 0), (2, "3:00", "Power Play", 1, 0),
          (3, "2:00", "Even Strength", 1, 0), (3, "15:00", "Even Strength", 1, 0), (3, "15:01", "Even Strength", 1, 0),
          (3, "19:10", "Shorthanded", 1, 1), (4, "1:00", "Even Strength", 2, 1))
ICE_ARC = [52, 43, 58, 51, 51, 61, 88, 68]
GRID_STATES = ((1, "15:00", 0, 0, 0, 65), (1, "10:00", 0, 0, 1, 21), (1, "9:00", 0, 0, 1, 20), (1, "8:00", 0, 0, 0, 15),
                (1, "1:00", 0, 0, 4, 50), (2, "2:00", 0, 0, 1, 60), (2, "1:59", 0, 0, 1, 60), (4, "8:00", 7, 0, 4, 40),
                (4, "5:00", 7, 3, 1, 60), (4, "4:00", 7, 4, 1, 60), (4, "1:59", 7, 7, 1, 60), (4, "0:34", 7, 7, 1, 60),
                (5, "0:00", 7, 7, 1, 25), (5, "0:00", 15, 7, 0, 3), (5, "0:00", 23, 7, 0, 3))
GRID = gridiron(*GRID_STATES)
GRID_ARC = [52, 52, 57, 52, 57, 52, 57, 43, 35, 51, 70, 70, 72, 31, 23]


def refusals(t, script, tag, sport, summary, score, first):
    """What a reader must not do: store a value from a reading that disagrees, or from a read that failed."""
    wrong = (score[0] + 1, score[1])
    g = game(1, sport, event=first, score=wrong)
    r = Relay([g], espn={str(first): summary})
    code, log = run_script(script, r)
    t.ok(f"{tag} whose plays rebuild another score: nothing written, deferred", not r.writes and "[disagree]" in log and f"rebuild {score[0]}-{score[1]}" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    old = game(2, sport, event=first + 1, date="2026-10-20", score=wrong)
    r = Relay([old], espn={str(first + 1): summary})
    code, log = run_script(script, r)
    t.ok(f"an old {tag} whose plays disagree: nothing written, the run is green, the line names it",
         not r.writes and code == 0 and any("[unbuildable]" in ln and str(first + 1) in ln for ln in log.splitlines()), f"{r.writes} exit {code}: {log[-300:]}")
    g = game(3, sport, event=first + 2)
    r = Relay([g], espn={str(first + 2): 403})
    code, log = run_script(script, r)
    t.ok(f"{tag} read refused (403): nothing written, the row stays NULL", not r.writes and "[deferred]" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    g = game(4, sport, event=first + 3)
    r = Relay([g], espn={str(first + 3): 404})
    code, log = run_script(script, r)
    t.ok(f"{tag} event ESPN does not have (404): the 0 mark, once", reading(r, g["id"]) == (0, None) and "[absent]" in log, f"{r.writes}: {log[-300:]}")


@scenario
def hockey(t, script):
    g = game(1, "NHL", event=4701, score=(2, 1))
    r = Relay([g], espn={"4701": ICE})
    code, log = run_script(script, r)
    got = reading(r, g["id"])
    t.ok("NHL final: each play's reading, on time LEFT in the period and with the power play", got == (88, ICE_ARC) and code == 0, f"{got} exit {code}: {log[-300:]}")
    t.ok("NHL final: asked under the hockey summary", r.slugs.get("4701") == "nhl", str(r.slugs))
    g = game(2, "NHL", event=4702, score=(2, 0))
    r = Relay([g], espn={"4702": ice((1, "1:00", "Even Strength", 1, 0), (1, "2:00", "Even Strength", 2, 0), (1, "3:00", "Power Play", 2, 0))})
    code, log = run_script(script, r)
    t.ok("a power play with a two-goal lead adds nothing", reading(r, g["id"]) == (43, [43, 43, 43]), f"{r.writes}: {log[-300:]}")
    # after a shootout ESPN's running column holds the shootout tally; the scoring plays still add up to the final
    g = game(3, "NHL", event=4703, score=(3, 2))
    REGULATION = ((1, "1:00", "Even Strength", 1, 0), (2, "1:00", "Even Strength", 1, 1), (2, "2:00", "Even Strength", 2, 1), (3, "1:00", "Even Strength", 2, 2))
    # some summaries list only the deciding attempt, others every one that scored; either way it is one goal to the winner,
    # and the game reads as level until it is over
    for what, attempts in (("only the deciding attempt listed", ((5, "0:00", "Even Strength", 3, 2),)),
                           ("every scored attempt listed", ((5, "0:00", "Even Strength", 3, 2), (5, "0:00", "Even Strength", 3, 3), (5, "0:00", "Even Strength", 4, 3)))):
        so = ice(*REGULATION, *attempts, (5, "0:00", "Even Strength", *attempts[-1][3:]), column=(1, 0))
        r = Relay([g], espn={"4703": so})
        code, log = run_script(script, r)
        arc = [43, 52, 43, 60] + [77] * len(attempts) + [68]
        t.ok(f"NHL shootout, {what}: one goal to the winner, exit 0", reading(r, g["id"]) == (77, arc) and code == 0, f"{r.writes} exit {code}: {log[-300:]}")
    away = game(8, "NHL", event=4705, score=(2, 3))
    r = Relay([away], espn={"4705": ice(*REGULATION, (5, "0:00", "Even Strength", 2, 3), (5, "0:00", "Even Strength", 2, 3))})
    code, log = run_script(script, r)
    t.ok("NHL shootout won by the visitors: one goal to them", reading(r, away["id"]) == (77, [43, 52, 43, 60, 77, 68]) and code == 0, f"{r.writes} exit {code}: {log[-300:]}")
    g = game(7, "NHL", event=4704, score=(3, 2))
    r = Relay([g], espn={"4704": ice(*REGULATION, (6, "8:00", "Even Strength", 3, 2), (6, "8:00", "Even Strength", 3, 2))})
    code, log = run_script(script, r)
    t.ok("a second-overtime goal (not a shootout) counts as a goal when it is scored", reading(r, g["id"]) == (68, [43, 52, 43, 60, 68, 68]) and code == 0, f"{r.writes} exit {code}: {log[-300:]}")
    refusals(t, script, "NHL game", "NHL", ICE, (2, 1), 4710)
    g = game(5, "NHL", event=4720, score=(2, 1))
    r = Relay([g], espn={"4720": {"plays": ICE["plays"]}})
    code, log = run_script(script, r)
    t.ok("NHL summary with no home team: nothing written, deferred", not r.writes and "no home team" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    # a second copy of a game held under the league's own 10-digit id: ESPN has no such event, so none is asked for
    g = game(6, "NHL", event=2026020569)
    r = Relay([g])
    code, log = run_script(script, r)
    t.ok("NHL row under a league id: the 0 mark without asking ESPN, exit 0", reading(r, g["id"]) == (0, None) and not r.espn_hits and code == 0, f"{r.writes} {r.espn_hits} exit {code}: {log[-300:]}")


@scenario
def football(t, script):
    for sport, league in (("NFL", "nfl"), ("CFB", "college-football")):
        g = game(1, sport, event=4801, score=(23, 7))
        r = Relay([g], espn={"4801": GRID})
        code, log = run_script(script, r)
        got = reading(r, g["id"])
        t.ok(f"{sport} final: each play's reading, from every drive", got == (72, GRID_ARC) and code == 0, f"{got} exit {code}: {log[-300:]}")
        t.ok(f"{sport} final: asked under its own league", r.slugs.get("4801") == league, str(r.slugs))
        refusals(t, script, f"{sport} game", sport, GRID, (23, 7), 4810)
    # stray running scores: one play after a score, one in mid-drive, and the last play of the game
    g = game(8, "CFB", event=4825, score=(23, 7))
    r = Relay([g], espn={"4825": gridiron(*GRID_STATES, column={8: (7, 7), 10: (6, 3), 14: (16, 7)})})
    code, log = run_script(script, r)
    t.ok("stray running scores are not read: the scoring plays give each play its score", reading(r, g["id"]) == (72, GRID_ARC) and code == 0, f"{r.writes} exit {code}: {log[-300:]}")
    # a scoring play that is not among the drives' plays: where the score changed is unknown, though the final would agree
    lost = gridiron(*GRID_STATES)
    lost["scoringPlays"][1]["id"] = "not-in-the-drives"
    g = game(10, "CFB", event=4831, score=(23, 7))
    r = Relay([g], espn={"4831": lost})
    code, log = run_script(script, r)
    t.ok("a scoring play missing from the drives: nothing written, deferred",
         not r.writes and "[disagree]" in log and "not in the drives" in log and code == 1, f"{r.writes} exit {code}: {log[-300:]}")
    g = game(9, "CFB", event=4830)
    r = Relay([g], espn={"4830": {"header": HEADER}})
    code, log = run_script(script, r)
    t.ok("a game with no play-by-play: stored 0 as no-states", reading(r, g["id"]) == (0, None) and "[no-states]" in log and code == 0, f"{r.writes}: {log[-300:]}")


RESET_SCRIPT = [DEFAULT_RESET]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", default=DEFAULT_SCRIPT)
    ap.add_argument("--reset-script", default=DEFAULT_RESET)
    ap.add_argument("--only")
    a = ap.parse_args()
    RESET_SCRIPT[0] = a.reset_script
    script = pathlib.Path(a.script)
    if not script.exists():
        print(f"FAIL: no script at {script}")
        return 1
    names_wanted = a.only.split(",") if a.only else []
    if (not names_wanted or "reset_row" in names_wanted) and not pathlib.Path(a.reset_script).exists():
        print(f"FAIL: no reset script at {a.reset_script}")
        return 1
    if not shutil.which("node"):
        print("FAIL: node is not installed")
        return 1
    names = a.only.split(",") if a.only else list(SCENARIOS)
    unknown = [n for n in names if n not in SCENARIOS]
    if unknown:
        print(f"FAIL: no scenario {unknown}; have {sorted(SCENARIOS)}")
        return 1
    t = Tally()
    for n in names:
        before = len(t.fails)
        SCENARIOS[n](t, script)
        print(f"{'ok  ' if len(t.fails) == before else 'FAIL'} {n}")
    for f in t.fails:
        print(f"  FAIL: {f}")
    print(f"\n{t.n - len(t.fails)} of {t.n} checks passed in {len(names)} scenarios")
    return 0 if not t.fails else 1


if __name__ == "__main__":
    sys.exit(main())
