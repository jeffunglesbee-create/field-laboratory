#!/usr/bin/env python3
"""Luck check for the held player plan, step 5 (docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md).

SIMULATED. No real player data is read. The match model below is made up, so the percentages show how large the
effect is. They are not forecasts for real players.

Question 1: 13 measures are checked on one player (last five matches against the ones before) and nothing is real.
            How often does at least one check pass?
Question 2: what does a stricter cutoff cost when something IS real?
Question 3: which stricter cutoff still lets a blatant change through when a player has few matches?

Three ways to decide, all from the same shuffles of whole matches:
  off      every check on its own at 1 in 20 (the plan before this safeguard)
  holm     Holm's step-down: the strongest result must beat the level divided by the number of checks, the next
           one the level divided by one fewer, and so on until one fails
  largest  a measure passes when its difference beats the largest difference ANY measure shows in all but `level`
           of the shuffles (Westfall and Young's largest-statistic method)

Levels: 1 in 20 is one analysis on its own. 1 in 60 is a third of that, for a player checked by three analyses
(change, trend, comparison) so that all his claims together stay within 1 in 20.

Run: python3 outbox/player-intelligence-luck-2026-12-31.py > outbox/player-intelligence-luck-2026-12-31.out
"""
from itertools import combinations
from math import comb

import numpy as np

SEED = 20261231
MEASURES = ["minutes", "start", "position", "shots", "on target", "xG", "goals", "assists", "passes",
            "tackles", "interceptions", "duels", "cards"]
SHOTS, SHOT_FAMILY, MINUTES = 3, [3, 4, 5, 6], 0
RECENT = 5
EPS = 1e-9
SAMPLED = 20000
WAYS = ("off", "holm", "largest")


def matches(rng, shot_rate, bench):
    """One player's matches, oldest first. shot_rate: shots per 90 in each match. bench: True where he comes on late."""
    n = len(bench)
    full = rng.random(n) < 0.75
    minutes = np.where(bench, rng.integers(10, 31, n), np.where(full, 90, rng.integers(60, 90, n))).astype(float)
    share = minutes / 90.0
    day = np.exp(rng.normal(0.0, 0.25, n))  # how much of the ball his side had that day: ties the measures together
    shots = rng.poisson(shot_rate * day * share)
    on_target = rng.binomial(shots, 0.36)
    xg, goals = np.zeros(n), np.zeros(n)
    for i in range(n):
        if shots[i]:
            each = rng.beta(1.2, 9.0, shots[i])
            xg[i] = each.sum()
            goals[i] = (rng.random(shots[i]) < each).sum()
    assists = rng.poisson(0.15 * day * share)
    passes = rng.poisson(32.0 * day * share)
    tackles = rng.poisson(1.6 * share / day)
    interceptions = rng.poisson(0.9 * share / day)
    duels = tackles + rng.poisson(6.0 * share)
    cards = (rng.random(n) < 0.12).astype(float)
    position = rng.normal(62.0, 6.0, n) + 8.0 * np.log(day)
    return np.column_stack([minutes, (~bench).astype(float), position, shots, on_target, xg, goals, assists,
                            passes, tackles, interceptions, duels, cards]).astype(float)


def differences(x, idx):
    """For each arrangement (a row of RECENT match numbers): every measure's |average of those five - average of the
    rest|, in units of that measure's spread across all the matches (the spread does not change under a shuffle)."""
    n = x.shape[0]
    spread = x.std(axis=0)
    picked = x[idx].sum(axis=1)
    diff = picked / RECENT - (x.sum(axis=0) - picked) / (n - RECENT)
    return np.abs(np.divide(diff, spread, out=np.zeros_like(diff), where=spread > 0))


def figures(x, idx):
    """Per measure: `alone`, how often a shuffle moves THIS measure at least as far as it really moved, and `any`,
    how often a shuffle moves SOME measure that far. idx must contain the real arrangement (the last RECENT)."""
    z = differences(x, idx)
    seen = differences(x, np.arange(x.shape[0] - RECENT, x.shape[0])[None, :])[0]
    alone = (z >= seen - EPS).mean(axis=0)
    any_ = (z.max(axis=1)[:, None] >= seen[None, :] - EPS).mean(axis=0)
    return alone, any_


def claimed(alone, any_, level):
    holm = np.zeros(len(alone), dtype=bool)
    for rank, j in enumerate(np.argsort(alone, kind="stable")):
        if alone[j] > level / (len(alone) - rank):
            break
        holm[j] = True
    return {"off": alone <= 0.05, "holm": holm, "largest": any_ <= level}


def arrangements(rng, n):
    """Every way to pick the five when there are few enough; otherwise SAMPLED random ways plus the real one."""
    if comb(n, RECENT) <= SAMPLED:
        return np.array(list(combinations(range(n), RECENT)))
    some = np.argpartition(rng.random((SAMPLED, n)), RECENT, axis=1)[:, :RECENT]
    return np.vstack([some, np.arange(n - RECENT, n)[None, :]])


def scenario(rng, players, n, levels, shot_rate, bench_fn):
    fixed = arrangements(rng, n) if comb(n, RECENT) <= SAMPLED else None
    out = {level: {w: [] for w in WAYS} for level in levels}
    for _ in range(players):
        x = matches(rng, shot_rate, bench_fn(rng, n))
        alone, any_ = figures(x, fixed if fixed is not None else arrangements(rng, n))
        for level in levels:
            for w, flags in claimed(alone, any_, level).items():
                out[level][w].append(flags)
    return {level: {w: np.array(v) for w, v in by.items()} for level, by in out.items()}


def pct(flags):
    return "%5.1f%%" % (100.0 * np.mean(flags))


def how(n):
    c = comb(n, RECENT)
    return "all %d arrangements" % c if c <= SAMPLED else "%d sampled arrangements of %d" % (SAMPLED, c)


def usual_bench(rng, n):
    return rng.random(n) >= 0.85


def bench_then_start(rng, n):
    return np.concatenate([np.ones(n - RECENT, dtype=bool), np.zeros(RECENT, dtype=bool)])


LEVELS = ((1 / 20, "1 in 20"), (1 / 60, "1 in 60"))


def main():
    rng = np.random.default_rng(SEED)
    flat = lambda n: np.full(n, 2.2)
    doubled = lambda n: np.concatenate([np.full(n - RECENT, 2.2), np.full(RECENT, 4.4)])
    both = [level for level, _ in LEVELS]
    print("SIMULATED: no real player data. A made-up match model (rates in the script), seed %d, numpy %s." % (SEED, np.__version__))
    print("Measures checked on each player: %d (%s)." % (len(MEASURES), ", ".join(MEASURES)))
    print("Check: last five matches against the ones before. A claim = that measure passes.")
    print("off = each check alone at 1 in 20. holm = divide by the number of checks. largest = beat the largest")
    print("difference any measure shows in the shuffles.")
    print()

    print("1. NOTHING REAL: every match drawn the same way, so any claim is a fluke.")
    print("   independent checks at 1 in 20 would give %.1f%% (1 - 0.95^13); 39 checks, %.1f%%" % (100 * (1 - 0.95 ** 13), 100 * (1 - 0.95 ** 39)))
    players, n = 2000, 20
    r = scenario(rng, players, n, both, flat(n), usual_bench)
    print("   %d players, %d matches each, %s" % (players, n, how(n)))
    print("     players with at least one claim, off:      %s  (%.2f claims per player)" % (pct(r[both[0]]["off"].any(axis=1)), r[both[0]]["off"].sum(axis=1).mean()))
    for level, name in LEVELS:
        print("     players with at least one claim, %s:  holm %s   largest %s" % (name, pct(r[level]["holm"].any(axis=1)), pct(r[level]["largest"].any(axis=1))))
    print()

    print("2. SHOTS REALLY DOUBLED over the last five (2.2 to 4.4 per 90). Nothing else changed.")
    others = [j for j in range(len(MEASURES)) if j not in SHOT_FAMILY]
    for players, n in ((1000, 20), (600, 38)):
        r = scenario(rng, players, n, both, doubled(n), usual_bench)
        print("   %d players, %d matches each, %s" % (players, n, how(n)))
        print("     shots claimed, off:                          %s" % pct(r[both[0]]["off"][:, SHOTS]))
        for level, name in LEVELS:
            print("     shots claimed, %s:                      holm %s   largest %s" % (name, pct(r[level]["holm"][:, SHOTS]), pct(r[level]["largest"][:, SHOTS])))
        print("     shots, on target, xG or goals claimed, off:  %s" % pct(r[both[0]]["off"][:, SHOT_FAMILY].any(axis=1)))
        for level, name in LEVELS:
            print("     shots, on target, xG or goals, %s:      holm %s   largest %s" % (name, pct(r[level]["holm"][:, SHOT_FAMILY].any(axis=1)), pct(r[level]["largest"][:, SHOT_FAMILY].any(axis=1))))
        print("     a measure that did NOT change claimed, off:  %s" % pct(r[both[0]]["off"][:, others].any(axis=1)))
        for level, name in LEVELS:
            print("     a measure that did NOT change, %s:      holm %s   largest %s" % (name, pct(r[level]["holm"][:, others].any(axis=1)), pct(r[level]["largest"][:, others].any(axis=1))))
    print()

    print("3. ROLE REALLY CHANGED: off the bench, then started the last five. Minutes claimed, at 1 in 60.")
    for players, n in ((400, 20), (400, 10)):
        r = scenario(rng, players, n, [1 / 60], flat(n), bench_then_start)[1 / 60]
        print("   %d players, %2d matches each (%d on the bench first), %s:  off %s   holm %s   largest %s" % (
            players, n, n - RECENT, how(n), pct(r["off"][:, MINUTES]), pct(r["holm"][:, MINUTES]), pct(r["largest"][:, MINUTES])))
    print("   holm's strictest cutoff at 1 in 60 over 13 checks is 1 in %d; 10 matches have only %d arrangements," % (60 * len(MEASURES), comb(10, RECENT)))
    print("   so holm cannot pass anything on 10 matches, whatever the numbers are.")
    print()

    print("4. TOO FEW MATCHES: the smallest chance figure a split of n matches (last five, the rest) can ever give is")
    print("   1 in the number of arrangements, so below some n nothing can pass at 1 in 60 whatever the numbers are.")
    for n in range(7, 12):
        c = comb(n, RECENT)
        print("     %2d matches: %4d arrangements, best possible 1 in %d: %s" % (n, c, c, "can pass" if 1 / c <= 1 / 60 else "can never pass"))


if __name__ == "__main__":
    main()
