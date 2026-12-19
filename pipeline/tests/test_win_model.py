from elf.model import Context, PARAMS, coach_since, season_ratings, team_ratings, win_prob

P = {**PARAMS, "home_adv_pts": 0.0}


def G(code, utc, home, away, hs, as_):
    return {"code": code, "round": 1, "utc": utc, "played": True, "home": home, "away": away,
            "home_score": hs, "away_score": as_}


def test_ratings_account_for_opponent_strength():
    # A sumuša stiprų B per 5, C sumuša silpną D per 5: A turi būti stipresnė už C.
    games = [G(1, "2026-10-01T18:00:00Z", "B", "D", 100, 70),
             G(2, "2026-10-08T18:00:00Z", "A", "B", 85, 80),
             G(3, "2026-10-08T18:00:00Z", "C", "D", 85, 80)]
    r = team_ratings(games, p=P, half_life=None, ridge=0.1)
    assert r["A"] > r["C"]
    assert abs(sum(r.values())) < 1.0          # jėgos sukasi apie 0


def test_recent_games_weigh_more():
    old_win = G(1, "2026-09-01T18:00:00Z", "A", "B", 100, 70)
    new_loss = G(2, "2026-12-01T18:00:00Z", "A", "B", 70, 85)
    r = team_ratings([old_win, new_loss], now_utc="2026-12-02T00:00:00Z", p=P, ridge=0.1)
    assert r["A"] < r["B"]                     # be svorių A būtų stipresnė (+30 vs −15)


def test_prior_from_previous_season_and_before_cutoff():
    prev = [G(1, "2025-10-01T18:00:00Z", "A", "B", 100, 80)]
    prior = season_ratings(prev, P)
    assert prior["A"] > 0 > prior["B"]
    games = [G(5, "2026-10-01T18:00:00Z", "B", "A", 90, 70)]
    # Prieš pirmas rungtynes – tik praeito sezono jėga.
    r = team_ratings(games, before_utc="2026-09-30T00:00:00Z", prior=prior, p=P)
    assert r == prior
    assert win_prob("A", "B", True, r, P) > 0.5


def test_absences_lower_team_strength():
    games = [G(i, f"2026-10-{i:02d}T18:00:00Z", "A", "B", 80, 80) for i in range(1, 6)]
    rows = []
    for g in games:
        for pid, team, pir in (("a1", "A", 20), ("a2", "A", 5), ("b1", "B", 10)):
            rows.append({"id": pid, "team": team, "code": g["code"], "utc": g["utc"], "min": 25,
                         "pir": pir, "fp": pir, "won": False, "round": 1, "opp": "x", "home": team == "A"})
    ctx = Context(rows, games, [], {"a1": "G", "a2": "F", "b1": "C"})
    before = win_prob("A", "B", True, ctx.ratings, ctx.p)
    lost = ctx.apply_absences({"a1": "out", "b1": "healthy"})
    assert lost == {"A": 20.0}
    assert win_prob("A", "B", True, ctx.ratings, ctx.p) < before
    ctx.apply_absences({})                     # atstato
    assert abs(win_prob("A", "B", True, ctx.ratings, ctx.p) - before) < 1e-12


def test_coach_since_detects_change_and_interim():
    stints = {"ZAL": [{"name": "OLD", "start": "2026-09-09T00:00:00", "end": "2026-12-14T00:00:00", "active": False},
                      {"name": "NEW", "start": "2026-12-14T10:00:00", "end": "2027-06-30T00:00:00", "active": True}],
              "OLY": [{"name": "ONE", "start": "2026-09-09T00:00:00", "end": "2027-06-30T00:00:00", "active": True}]}
    assert coach_since(stints, "2026-12-20T00:00:00Z") == {"ZAL": "2026-12-14T10:00:00Z"}
    assert coach_since(stints, "2026-12-01T00:00:00Z") == {}        # backtest'e – dar senas treneris


def test_games_before_coach_change_weigh_less():
    # A: blogai su senu treneriu, gerai su nauju.
    games = [G(1, "2026-11-01T18:00:00Z", "A", "B", 60, 90), G(2, "2026-11-08T18:00:00Z", "A", "B", 60, 90),
             G(3, "2026-12-15T18:00:00Z", "A", "B", 90, 80)]
    p = {**P, "coach_old_w": 0.3}
    base = team_ratings(games, now_utc="2026-12-16T00:00:00Z", p=p, ridge=0.1)
    new = team_ratings(games, now_utc="2026-12-16T00:00:00Z", p=p, ridge=0.1, coach={"A": "2026-12-14T00:00:00Z"})
    assert new["A"] > base["A"]
