#!/usr/bin/env python3
"""The relay's "Recent form drift" note, put against chance on real NBA games.

Commands, from the repository root:

    python3 -I outbox/form-note-chance-2026-12-31.py outbox/form-note-chance-2026-12-31-input.json data/nba-team-runs-2026-12-31.json
    python3 -I outbox/form-note-chance-2026-12-31.py --break-it

`form-note-chance-2026-12-31.out` is the first command's output followed by the second's.

The note (field-relay-nba src/gio-journalism.js at dc03c8672):
  lines 919 to 923   the games it reads: the newest 250 scored rows of the sport in regular_season_games
                     (ORDER BY date DESC LIMIT 250; nothing orders the games of one date)
  lines 442 to 447   a team's earlier games: those of the 250 dated before the game that the team played
  lines 480 to 497   with 8 or more of them: the average margin of the last four less the average of the rest;
                     at 4.5 points or more either way it says the team is on a climb or a fade
  lines 851 to 856   the sentence goes into the writers' brief ("Active team beat threads")
field-tonight shows the same sentence in the Dossier's "Beat notebook" (src/GioJournalism.fs line 151,
src/DossierView.fs lines 838 to 848). Both were read in code. No page and no writer's brief was opened.

The question: when the note speaks, could the order of the games alone have done it? For each team every way of
calling four of its games "the last four" is tried. All of them are tried, so nothing here is random.

Nothing here changes the note. This file reads two files and prints.
"""

import itertools
import json
import os
import statistics
import subprocess
import sys
import tempfile

BAR = 4.5  # points of scoring margin at which the note speaks
RECENT = 4  # the note's "last four"
NEED = 8  # earlier games the note asks for
ONE_IN = 20  # the chance bar applied here: fewer than 1 way in 20


def margin(row, team):
    """The team's winning margin in one archive row (negative for a loss)."""
    diff = row["home_score"] - row["away_score"]
    return diff if row["home"] == team else -diff


def gap(margins):
    """The average of the last four less the average of the ones before."""
    return sum(margins[-RECENT:]) / RECENT - sum(margins[:-RECENT]) / (len(margins) - RECENT)


def speaks(margins):
    """Whether the note would say climb or fade for this run of earlier games."""
    return len(margins) >= NEED and abs(gap(margins)) >= BAR


def ways(margins):
    """Every way of calling four of these games the last four.

    Returns (how many ways, how many clear the bar, how many are at least as far apart as the order played)."""
    n = len(margins)
    total = sum(margins)
    played = abs(gap(margins))
    count = clear = far = 0
    for chosen in itertools.combinations(range(n), RECENT):
        four = sum(margins[i] for i in chosen)
        apart = abs(four / RECENT - (total - four) / (n - RECENT))
        count += 1
        if apart >= BAR:
            clear += 1
        if apart >= played - 1e-9:
            far += 1
    return count, clear, far


def beats_chance(count, far):
    """Fewer than 1 way in ONE_IN is as far apart as the order played. The played order is one of the ways."""
    return far * ONE_IN < count


def scored(rows):
    return [r for r in rows if r["home_score"] is not None and r["away_score"] is not None]


def relay_window(rows, edge_date, edge_ids):
    """The rows the note's query returned: every scored row after the edge date, and the rows of the edge date
    that the database kept."""
    return [r for r in scored(rows) if r["date"] > edge_date or r["id"] in edge_ids]


def earlier(window, team, before=None, skip=None):
    """A team's games in the window, oldest first; with `before`, only those dated before it."""
    mine = [
        r
        for r in window
        if team in (r["home"], r["away"]) and r["id"] != skip and (before is None or r["date"] < before)
    ]
    return sorted(mine, key=lambda r: r["date"])


def self_test():
    results = []

    def check(name, got, want):
        results.append((name, got == want, got, want))

    game = {"home": "A", "away": "B", "home_score": 110, "away_score": 100}
    check("gap, last four 5 higher", gap([0, 0, 0, 0, 5, 5, 5, 5]), 5.0)
    check("speaks on a climb", speaks([0, 0, 0, 0, 5, 5, 5, 5]), True)
    check("speaks on a fade", speaks([5, 5, 5, 5, 0, 0, 0, 0]), True)
    check("speaks at the bar exactly", speaks([0, 0, 0, 0, 9, 0, 9, 0]), True)
    check("silent just under the bar", speaks([0, 0, 0, 0, 9, 0, 8, 0]), False)
    check("silent on a flat run", speaks([3] * 8), False)
    check("silent on seven games", speaks([0, 0, 0, 5, 5, 5, 5]), False)
    check("ways, two levels", ways([0, 0, 0, 0, 5, 5, 5, 5]), (70, 2, 2))
    check("ways, one big game", ways([0, 0, 0, 0, 0, 0, 0, 8]), (70, 0, 70))
    check("beats chance at 2 of 70", beats_chance(70, 2), True)
    check("does not at 4 of 70", beats_chance(70, 4), False)
    check("does not at exactly 1 in 20", beats_chance(80, 4), False)
    check("margin, home side", margin(game, "A"), 10)
    check("margin, away side", margin(game, "B"), -10)
    rows = [
        {"id": "g4", "date": "d4", "home": "A", "away": "B", "home_score": 1, "away_score": 0},
        {"id": "g3", "date": "d3", "home": "A", "away": "C", "home_score": 1, "away_score": 0},
        {"id": "g2", "date": "d3", "home": "B", "away": "C", "home_score": 1, "away_score": 0},
        {"id": "g1", "date": "d2", "home": "A", "away": "B", "home_score": 1, "away_score": 0},
        {"id": "g0", "date": "d4", "home": "A", "away": "C", "home_score": None, "away_score": None},
    ]
    check("window keeps the named edge rows only", [r["id"] for r in relay_window(rows, "d3", {"g2"})], ["g4", "g2"])
    check("earlier games, oldest first, before a date", [r["id"] for r in earlier(rows[:4], "A", before="d4")], ["g1", "g3"])
    check("earlier games leave out the game itself", [r["id"] for r in earlier(rows[:4], "A", skip="g4")], ["g1", "g3"])
    failed = [r for r in results if not r[1]]
    for name, _, got, want in failed:
        print("self-test FAILED: %s: got %r, want %r" % (name, got, want))
    return len(results), len(failed)


# Each entry breaks one rule on purpose. The "@@" keeps an anchor from matching its own line in this table.
BREAKS = [
    ("the bar lowered to 4.0", "BAR = @@4.5", "BAR = 4.0"),
    ("at the bar is not enough", "abs(gap(margins)) @@>= BAR", "abs(gap(margins)) > BAR"),
    ("a fade is missed", "abs@@(gap(margins)) >= BAR", "(gap(margins)) >= BAR"),
    ("seven games are enough", "NEED = @@8", "NEED = 7"),
    ("the last five, not four", "RECENT = @@4", "RECENT = 5"),
    ("the order played is not counted", "apart >= played @@- 1e-9", "apart > played + 1e-9"),
    ("home and away swapped", "return diff if @@row", "return -diff if row"),
    ("the edge rows are dropped", '> edge_date @@or r["id"] in edge_ids', "> edge_date"),
    ("every edge row is kept", 'r["date"] > edge_date @@or r["id"] in edge_ids', 'r["date"] >= edge_date'),
    ("exactly 1 in 20 passes", "far * ONE_IN @@< count", "far * ONE_IN <= count"),
    ("tonight's game counts as earlier", 'r["date"] @@< before', 'r["date"] <= before'),
]


def break_it():
    source = open(os.path.abspath(__file__), encoding="utf-8").read()
    folder = tempfile.mkdtemp(prefix="form-note-break-")
    caught = 0
    print("")
    print("Breaking each rule on purpose (the self-test must fail every time)")
    for name, marked, new in BREAKS:
        old = marked.replace("@@", "")
        found = source.count(old)
        if found != 1:
            print("  STOPPED: the anchor for %r is in this file %d times, not once" % (name, found))
            return 1
        broken = source.replace(old, new)
        if broken == source:
            print("  STOPPED: %r changed nothing" % name)
            return 1
        path = os.path.join(folder, "broken.py")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(broken)
        run = subprocess.run([sys.executable, "-I", path, "--self-test"], capture_output=True, text=True)
        if run.returncode != 0 and "self-test FAILED" in run.stdout:
            caught += 1
            print("  caught: %s" % name)
        else:
            print("  NOT CAUGHT: %s" % name)
    print("  %d of %d caught; each anchor was found once and applied" % (caught, len(BREAKS)))
    return 0 if caught == len(BREAKS) else 1


def span(games):
    return "%s to %s" % (games[0]["date"], games[-1]["date"]) if games else "none"


def team_lists(fixture):
    """Every list of games in the laboratory's fixture, with the team all of its games share."""
    lists = []

    def is_game(x):
        return isinstance(x, dict) and "date" in x and isinstance(x.get("espn"), dict)

    def walk(x):
        if isinstance(x, dict):
            for value in x.values():
                if isinstance(value, list) and value and all(is_game(i) for i in value):
                    lists.append(value)
                else:
                    walk(value)
        elif isinstance(x, list):
            for value in x:
                walk(value)

    walk(fixture)
    named = []
    for games in lists:
        shared = set.intersection(*[{g["home"], g["away"]} for g in games])
        named.append((sorted(shared)[0] if shared else "?", sorted(games, key=lambda g: g["date"])))
    return named


def main(input_path, fixture_path):
    total, failed = self_test()
    print('The relay\'s "Recent form drift" note against chance: NBA, read 2026-12-31 04:16 to 04:36 UTC')
    print("self-test: %d of %d" % (total - failed, total))
    if failed:
        return 1

    data = json.load(open(input_path, encoding="utf-8"))
    rows = data["archive"]
    read = data["about"]["read"]
    edge = read["relay_window_edge"]
    edge_ids = set(edge["ids_kept_on_the_edge_date"])
    have = scored(rows)
    season = [r for r in have if r["date"] >= "2026-10-01"]
    spring = [r for r in have if r["date"] < "2026-10-01"]
    unscored = [r for r in rows if r not in have]

    print("")
    print("1. What was read")
    print("   archive answer (%s): %d rows, %d with a score" % (read["archive"]["at"], len(rows), len(have)))
    print("   scored rows since 2026-10-01: %d (%s). The database counted %d in regular_season_games at %s."
          % (len(season), span(sorted(season, key=lambda r: r["date"])), edge["counts_read_beside_it"]["scored_rows_regular_table"], edge["at"]))
    print("   scored rows before that: %d (%s). The database has %d NBA rows in postseason_games, which the note does not read."
          % (len(spring), span(sorted(spring, key=lambda r: r["date"])), edge["counts_read_beside_it"]["rows_postseason_table"]))
    late = [r for r in unscored if r["date"] >= "2026-10-01"]
    print("   rows with no score: %d. %d are dated %s (games not finished at the read); %d are dated before 2026-10-01."
          % (len(unscored), len(late), ", ".join(sorted({r["date"] for r in late})) or "none", len(unscored) - len(late)))
    marked = lambda group: sum(1 for r in group if r["phase"])
    before = [r for r in season if r["date"] < "2026-11-30"]
    after = [r for r in season if r["date"] >= "2026-11-30"]
    pre = [r for r in season if r["date"] <= "2026-10-16"]
    opening = sorted({r["date"] for r in season if r["date"] > "2026-10-16"})[0]
    print("   season marked (the `phase` column): %d of %d rows before 2026-11-30, %d of %d from then on" % (marked(before), len(before), marked(after), len(after)))
    print("   rows dated 2026-10-16 or earlier: %d, with a season marked on %d. The next games are on %s (%d of them)."
          % (len(pre), marked(pre), opening, sum(1 for r in season if r["date"] == opening)))

    window = relay_window(rows, edge["edge_date"], edge_ids)
    on_edge = [r for r in have if r["date"] == edge["edge_date"]]
    print("")
    print("2. The window the note reads")
    print("   %d rows, %s" % (len(window), span(sorted(window, key=lambda r: r["date"]))))
    print("   %d of the %d games dated %s are in it. Which ones is the database's pick (read at %s):"
          % (sum(1 for r in on_edge if r["id"] in edge_ids), len(on_edge), edge["edge_date"], edge["at"]))
    for r in on_edge:
        print("     %-3s %s at %s" % ("in" if r["id"] in edge_ids else "out", r["away"], r["home"]))
    print("   rows dated 2026-10-16 or earlier in the window: %d" % sum(1 for r in window if r["date"] <= "2026-10-16"))
    if len(window) != 250:
        print("   STOPPED: the window is %d rows, not the note's 250" % len(window))
        return 1

    print("")
    games = data["journalism"]
    print("3. Does this file's copy of the note match the live route?")
    print("   checked %d of 30 teams: the %d games of 2026-12-30 that had finished (route read at %s)" % (2 * len(games), len(games), read["journalism"]["at"]))
    same_speak = same_sample = with_sample = 0
    for doc in games:
        threads = doc.get("beatNotebook") or []
        for team in (doc["away"], doc["home"]):
            drift = next((t for t in threads if t["team"] == team and t["topic"] == "Recent form drift"), None)
            mine = earlier(window, team, before=doc["date"], skip=doc["gameId"])
            margins = [margin(r, team) for r in mine]
            says = speaks(margins)
            same_speak += says == (drift is not None)
            route = "silent"
            if drift is not None:
                with_sample += 1
                same_sample += drift["sample"] == len(mine) and drift["window"] == span(mine)
                route = "speaks, %d earlier games, %s" % (drift["sample"], drift["window"])
            print("   %-9s route: %-48s copy: %s, %d earlier games, %s, gap %+.2f"
                  % (team, route, "speaks" if says else "silent", len(mine), span(mine), gap(margins)))
            if drift is not None:
                print("             \"%s\"" % drift["summary"])
    print("   speaks or silent: the copy agrees on %d of %d teams" % (same_speak, 2 * len(games)))
    print("   earlier games counted and their dates: the copy agrees on %d of %d (the route gives them only where it speaks)" % (same_sample, with_sample))

    print("")
    print("4. Every team, as if it played next")
    print("   The last four against the earlier ones in the window, the note's own rule, then every way of calling")
    print("   four of the same games the last four.")
    print("   %-14s %5s %7s %7s %14s %22s %9s" % ("team", "games", "gap", "note", "ways over 4.5", "ways as far as played", "1 in 20"))
    teams = sorted({r["home"] for r in window} | {r["away"] for r in window})
    table = []
    for team in teams:
        margins = [margin(r, team) for r in earlier(window, team)]
        count, clear, far = ways(margins)
        table.append((team, margins, count, clear, far))
        print("   %-14s %5d %+7.1f %7s %13.1f%% %14d of %-5d %9s"
              % (team, len(margins), gap(margins), "speaks" if speaks(margins) else "silent", 100.0 * clear / count, far, count,
                 ("beats" if beats_chance(count, far) else "does not") if speaks(margins) else ""))
    speaking = [t for t in table if speaks(t[1])]
    beating = [t for t in speaking if beats_chance(t[2], t[4])]
    shares = [100.0 * t[3] / t[2] for t in table]
    print("   teams: %d, earlier games per team %d to %d" % (len(table), min(len(t[1]) for t in table), max(len(t[1]) for t in table)))
    print("   the note speaks for %d of %d" % (len(speaking), len(table)))
    print("   of those %d, the order played is matched by fewer than 1 way in %d for %d (%s)"
          % (len(speaking), ONE_IN, len(beating), ", ".join(t[0] for t in beating) or "none"))
    print("   share of ways that clear 4.5 points, per team: lowest %.1f%%, middle %.1f%%, highest %.1f%%" % (min(shares), statistics.median(shares), max(shares)))
    print("   if the order of each team's games were arbitrary, the note would speak for %.1f of %d on average" % (sum(shares) / 100.0, len(table)))

    print("")
    print("5. How much rides on the edge of the window")
    every = relay_window(rows, edge["edge_date"], {r["id"] for r in on_edge})
    none = relay_window(rows, edge["edge_date"], set())
    base = {t[0] for t in speaking}
    for label, other in (("all %d games of %s in" % (len(on_edge), edge["edge_date"]), every), ("none of them in", none)):
        said = {team for team in teams if speaks([margin(r, team) for r in earlier(other, team)])}
        print("   with %s (%d rows): speaks for %d of %d; gained %s; lost %s"
              % (label, len(other), len(said), len(teams), ", ".join(sorted(said - base)) or "none", ", ".join(sorted(base - said)) or "none"))
    doc = next(d for d in games if "Wizards" in (d["home"], d["away"]))
    kept = earlier(window, "Wizards", before=doc["date"], skip=doc["gameId"])
    wider = earlier(every, "Wizards", before=doc["date"], skip=doc["gameId"])
    for label, run in (("the %d earlier games the window kept" % len(kept), kept), ("with the Wizards' %s game counted (%d)" % (edge["edge_date"], len(wider)), wider)):
        margins = [margin(r, "Wizards") for r in run]
        print("   Wizards on %s, %s: gap %+.2f, %s" % (doc["date"], label, gap(margins), "speaks" if speaks(margins) else "silent"))

    print("")
    print("6. Season-long lists, with and without preseason (not what the live note reads)")
    if fixture_path is None:
        print("   not run: no fixture file was given")
    else:
        lists = team_lists(json.load(open(fixture_path, encoding="utf-8")))
        print("   from %s: %s" % (fixture_path, ", ".join("%s %d" % (team, len(g)) for team, g in lists)))
        for team, listed in lists:
            regular = [margin(g, team) for g in listed if g["espn"]["season"] == "regular-season"]
            whole = [margin(g, team) for g in listed]
            count, clear, _ = ways(regular)
            print("   %-14s regular season %d games: gap %+.1f, %s; with the %d preseason games in: gap %+.1f, %s; ways over 4.5: %.1f%%"
                  % (team, len(regular), gap(regular), "speaks" if speaks(regular) else "silent", len(whole) - len(regular),
                     gap(whole), "speaks" if speaks(whole) else "silent", 100.0 * clear / count))

    print("")
    print("7. Limits")
    print("   - One sport, one night. The window moves each time a game is scored: three games of 2026-12-30 were")
    print("     not finished at the read, and each one pushes a game of %s out." % edge["edge_date"])
    print("   - Section 4 asks about each team's next game. The note itself is written on a finished game.")
    print("   - The live route was read for %d of 30 teams. For the other %d this is the copy alone." % (2 * len(games), 30 - 2 * len(games)))
    print("   - Calling any four games the last four treats games as interchangeable. Opponents, venue and who was")
    print("     available are not accounted for.")
    print("   - Four games are few. How large a real change would have to be to pass 1 in %d was not measured." % ONE_IN)
    print("   - The season of the %d rows dated 2026-10-16 or earlier is read from the dates here, not from a marker." % len(pre))
    return 0


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        ran, bad = self_test()
        print("self-test: %d of %d" % (ran - bad, ran))
        sys.exit(1 if bad else 0)
    if "--break-it" in sys.argv:
        sys.exit(break_it())
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None))
