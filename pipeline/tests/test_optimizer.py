import itertools
import random

from elf.optimizer import lineup_points, optimize_squad
from elf.scoring import load_rules

R = load_rules()


def P(i, pos, team, price, proj):
    return {"id": str(i), "name": f"P{i}", "pos": pos, "team": team, "price": price, "proj": proj}


def best_lineup_brute(squad):
    """Perrinkimas: geriausias penketas (leistina formacija), 6-asis ir kapitonas."""
    pl = [p for p in squad if p["pos"] != ["HC"]]
    best = -1e9
    for starters in itertools.combinations(pl, 5):
        # starteriai turi tilpti į bent vieną formaciją (keliapozicininkai – bet kuri pozicija)
        ok = False
        for f in R["formations"]:
            for assign in itertools.product(*[s["pos"] for s in starters]):
                if all(assign.count(q) == f[q] for q in ("G", "F", "C")):
                    ok = True
                    break
            if ok:
                break
        if not ok:
            continue
        cap = max(starters, key=lambda p: p["proj"])
        rest = [p for p in pl if p not in starters]
        six = max(rest, key=lambda p: p["proj"])
        lu = {"starters": {p["id"] for p in starters}, "sixth": six["id"], "captain": cap["id"]}
        best = max(best, lineup_points(squad, lu, R))
    return best


def squad_valid(sol, pool):
    by = {p["id"]: p for p in pool}
    ids = [p["id"] for p in sol["players"]]
    slots = [p["slot"] for p in sol["players"]]
    assert slots.count("G") == 4 and slots.count("F") == 4 and slots.count("C") == 2
    for p in sol["players"]:
        assert p["slot"] in by[p["id"]]["pos"]
    assert sum(by[i]["price"] for i in ids) + by[sol["coach"]]["price"] <= R["budget"] + 1e-6
    teams = [by[i]["team"] for i in ids]
    assert max(teams.count(t) for t in set(teams)) <= R["max_per_club"]
    starters = [p for p in sol["players"] if p["role"] in ("starter", "captain")]
    assert len(starters) == 5
    f = {q: sum(1 for p in starters if p["slot"] == q) for q in ("G", "F", "C")}
    assert f in R["formations"]
    assert sum(1 for p in sol["players"] if p["role"] == "sixth") == 1
    assert sum(1 for p in sol["players"] if p["role"] == "captain") == 1


def test_small_pool_matches_brute_force():
    rnd = random.Random(7)
    pool, i = [], 0
    for pos, n in (("G", 5), ("F", 5), ("C", 3)):
        for _ in range(n):
            i += 1
            pool.append(P(i, [pos], rnd.choice("ABCDE"), round(rnd.uniform(5, 14), 1), round(rnd.uniform(4, 22), 1)))
    pool.append(P(90, ["HC"], "A", 6.0, 10.0))
    pool.append(P(91, ["HC"], "B", 4.0, 5.0))
    budget = 105.0
    sol = optimize_squad(pool, R, budget=budget)
    assert sol is not None
    squad_valid({**sol}, pool) if sum(p["price"] for p in pool) else None

    # Perrinkimas per visas legalias sudėtis.
    G = [p for p in pool if p["pos"] == ["G"]]
    F = [p for p in pool if p["pos"] == ["F"]]
    C = [p for p in pool if p["pos"] == ["C"]]
    H = [p for p in pool if p["pos"] == ["HC"]]
    best = -1e9
    for g in itertools.combinations(G, 4):
        for f in itertools.combinations(F, 4):
            for c in itertools.combinations(C, 2):
                for h in H:
                    sq = list(g + f + c) + [h]
                    if sum(p["price"] for p in sq) > budget:
                        continue
                    teams = [p["team"] for p in sq if p["pos"] != ["HC"]]
                    if max(teams.count(t) for t in set(teams)) > 6:
                        continue
                    best = max(best, best_lineup_brute(sq))
    assert abs(sol["points"] - best) < 0.05


def test_multi_position_player_used_in_any_slot():
    pool = [P(1, ["G", "F"], "A", 10, 30)]  # superžvaigždė G/F
    pool += [P(10 + k, ["G"], "B", 8, 5) for k in range(4)]
    pool += [P(20 + k, ["F"], "C", 8, 5) for k in range(4)]
    pool += [P(30 + k, ["C"], "D", 8, 5) for k in range(2)]
    pool += [P(40, ["HC"], "E", 5, 5)]
    sol = optimize_squad(pool, R)
    assert sol and sol["captain"] == "1"
    squad_valid(sol, pool)


def test_budget_and_club_limit():
    pool = [P(k, ["G"], "A", 40, 30) for k in range(4)]          # per brangūs
    pool += [P(10 + k, ["G"], "A" if k < 6 else "B", 7, 10 + k) for k in range(8)]
    pool += [P(30 + k, ["F"], "A", 7, 12) for k in range(4)]
    pool += [P(40 + k, ["F"], "C", 7, 8) for k in range(4)]
    pool += [P(50 + k, ["C"], "D", 7, 9) for k in range(3)]
    pool += [P(60, ["HC"], "E", 5, 5)]
    sol = optimize_squad(pool, R)
    assert sol is not None
    squad_valid(sol, pool)
    assert not ({"0", "1", "2", "3"} & {p["id"] for p in sol["players"]})


def test_infeasible_returns_none():
    pool = [P(k, ["G"], "A", 30, 10) for k in range(4)] + [P(9, ["HC"], "A", 5, 1)]
    assert optimize_squad(pool, R) is None
