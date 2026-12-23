from elf import advanced, verify_stats


def _p(pid, team, **kw):
    base = {"id": pid, "name": pid, "team": team, "min": 20.0, "st": 1, "pts": 10, "reb": 4, "ast": 2, "stl": 1,
            "blk": 0, "tov": 2, "pir": 10, "fgm2": 3, "fga2": 6, "fgm3": 1, "fga3": 3, "ftm": 1, "fta": 2,
            "oreb": 1, "dreb": 3, "blka": 0, "pf": 2, "fd": 2, "pm": 0}
    base.update(kw)
    return base


def _tot(pts, **kw):
    t = {"pts": pts, "fgm2": 20, "fga2": 40, "fgm3": 8, "fga3": 24, "ftm": 14, "fta": 20, "oreb": 10, "dreb": 25,
         "reb": 35, "ast": 18, "stl": 7, "blk": 3, "blka": 2, "tov": 12, "pf": 20, "fd": 20, "pir": 90, "min": 200.0}
    t.update(kw)
    return t


def _logs(n=6, pir_last=None):
    logs = {}
    for i in range(n):
        pir = pir_last if (pir_last is not None and i >= n - 3) else 10
        logs[str(i + 1)] = {"g": {"code": i + 1, "round": i + 1, "utc": f"2026-10-{i + 1:02d}T18:00:00Z",
                                  "home": "AAA", "away": "BBB", "home_score": 82, "away_score": 78, "overtime": False},
                            "p": [_p("x", "AAA", pir=pir), _p("y", "BBB")],
                            "t": {"AAA": _tot(82), "BBB": _tot(78)}, "v": 2}
    return logs


def test_team_formulas():
    ts = advanced.team_stats(_logs())
    a = ts["AAA"]["all"]
    poss = 64 + 0.44 * 20 - 10 + 12
    assert a["poss"] == round(poss, 1)
    assert a["ortg"] == round(100 * 82 / poss, 1)
    assert a["drtg"] == round(100 * 78 / poss, 1)
    assert a["ts_pct"] == round(100 * 82 / (2 * (64 + 0.44 * 20)), 1)
    assert a["orb_pct"] == round(100 * 10 / 35, 1)
    assert ts["AAA"]["all"]["rank"]["ortg"] == 1 and ts["BBB"]["all"]["rank"]["ortg"] == 2
    assert ts["AAA"]["home"]["gp"] == 6 and ts["AAA"]["away"]["gp"] == 0


def test_player_formulas_and_form():
    rows = {r["id"]: r for r in advanced.player_stats(_logs(pir_last=25), {})}
    x = rows["x"]
    assert x["gp"] == 6
    assert x["usg_pct"] == round(100 * (9 + 0.44 * 2 + 2) * 40 / (20 * (64 + 0.44 * 20 + 12)), 1)
    assert x["form"]["state"] == "hot"
    cold = {r["id"]: r for r in advanced.player_stats(_logs(pir_last=-2), {})}["x"]
    assert cold["form"]["state"] == "cold"
    steady = {r["id"]: r for r in advanced.player_stats(_logs(), {})}["x"]
    assert steady["form"]["state"] == "steady"


def test_game_verdict():
    assert advanced.game_verdict(25, 25, 10, 25) == "hot"
    assert advanced.game_verdict(0, 25, 12, 25) == "cold"
    assert advanced.game_verdict(11, 25, 10, 25) == "steady"


def test_verify_compares_and_flags():
    logs = _logs()
    ts = advanced.team_stats(logs)
    pr = advanced.player_stats(logs, {})
    a = ts["AAA"]["all"]
    bn = {"overview": {"extra": {"total_games": 6}, "teams": [{"id": 1, "name": "AAA Club"}],
                       "stats": [{"team_id": 1, "games_played": {"total": {"value": 6}},
                                  "points": {"total": {"value": a["pts"]}},
                                  "offensive_rating": {"total": {"value": a["ortg"] + 5}}}]},
          "players": {"players": [{"id": 9, "full_name": "x"}], "teams": [{"id": 1, "name": "AAA Club"}],
                      "stats": [{"player_id": 9, "team_id": 1, "games_played": 6,
                                 "points": {"value": 10}, "usage_percentage": {"value": pr[0]["usg_pct"]}}]}}
    v = verify_stats.verify(bn, ts, pr, {"AAA": ["AAA Club"], "BBB": ["BBB Club"]}, 6)
    assert v["in_sync"]
    assert v["players_compared"] == 1
    assert any(i["stat"] == "ORtg" for i in v["issues"])
    assert v["ok"] == v["checks"] - 1
