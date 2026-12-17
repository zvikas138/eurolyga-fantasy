from elf.standings import build_standings, rank


def G(code, h, a, hs, as_, played=True):
    return {"code": code, "round": code, "utc": f"2026-10-{code:02d}T18:00:00Z", "phase": "RS", "played": played,
            "home": h, "away": a, "home_name": h, "away_name": a,
            "home_score": hs if played else None, "away_score": as_ if played else None}


def test_tiebreak_head_to_head_before_point_diff():
    # A ir B po 1 pergalę; B laimėjo tarpusavio, nors A bendras skirtumas didesnis.
    res = [("A", "C", 120, 60), ("B", "A", 80, 79), ("D", "A", 80, 79), ("D", "B", 100, 70)]
    assert rank(["A", "B", "C", "D"], res) == ["D", "B", "A", "C"]


def test_three_way_tie_uses_mini_table():
    res = [("A", "B", 80, 70), ("B", "C", 80, 70), ("C", "A", 100, 70)]
    # visi po 1 pergalę; tarpusavio skirtumas: C +20, A -20, B 0
    assert rank(["A", "B", "C"], res) == ["C", "B", "A"]


def test_standings_counts_and_simulation():
    games = [G(1, "A", "B", 80, 70), G(2, "B", "A", 75, 70), G(3, "A", "C", 90, 60),
             G(4, "C", "B", 0, 0, played=False), G(5, "A", "C", 0, 0, played=False)]
    out = build_standings(games, {"A": 10.0, "B": 0.0, "C": -10.0}, sims=500, top=(1, 2))
    t = {r["team"]: r for r in out["teams"]}
    assert (t["A"]["w"], t["A"]["l"], t["A"]["diff"]) == (2, 1, 35)
    assert t["A"]["last5"] == ["W", "L", "W"] and t["A"]["streak"] == "W1"
    assert t["A"]["home"] == "2-0" and t["B"]["away"] == "0-1"
    assert out["teams"][0]["team"] == "A"
    assert out["games_left"] == 2
    assert 2 <= t["A"]["proj_w"] <= 3 and 1 <= t["B"]["proj_w"] <= 2
    assert t["A"]["p_top1"] > 0.5
    assert abs(sum(r["p_top2"] for r in out["teams"]) - 2) < 1e-6
