"""Mūsų apskaičiuotos išplėstinės statistikos patikra su basketnews.com.

Lyginami rodikliai, kuriuos galima apskaičiuoti iš boxscore'ų. basketnews procentus dažnai apvalina iki
sveikųjų, todėl leistina paklaida = max(nurodyta tolerancija, 0.5 jei jų reikšmė sveikas skaičius).
Basketnews duomenys nepublikuojami – į rezultatą patenka tik suvestinė ir neatitikimai.
"""
from __future__ import annotations

import statistics

from . import names

TEAM_MAP = {  # basketnews raktas -> (mūsų raktas, tolerancija)
    "points": ("pts", 0.15), "points_opponent": ("opp_pts", 0.15),
    "possessions": ("poss", 1.0), "offensive_rating": ("ortg", 1.5), "defensive_rating": ("drtg", 1.5),
    "ts_percentage": ("ts_pct", 0.6), "3p_percentage": ("fg3_pct", 0.3), "2p_percentage": ("fg2_pct", 0.4),
    "ft_percentage": ("ft_pct", 0.3), "3p_attempted_rate": ("fg3_rate", 0.6),
    "turnover_percentage": ("tov_pct", 0.4), "offensive_rebound_percentage": ("orb_pct", 0.5),
    "defensive_rebound_percentage": ("drb_pct", 0.5), "assists": ("ast", 0.15), "turnovers": ("tov", 0.2),
    "offensive_rebounds": ("oreb", 0.15), "steals": ("stl", 0.15), "assist_percentage": ("ast_pct", 1.5),
    "ts_percentage_opponent": ("opp_ts_pct", 0.6), "3p_percentage_opponent": ("opp_fg3_pct", 0.3),
}
PLAYER_MAP = {
    "time_played": ("min", 0.2), "points": ("pts", 0.1), "pir": ("pir", 0.1), "fg_percentage": ("fg_pct", 0.2),
    "3p_attempted_rate": ("fg3_rate", 0.3), "ts_percentage": ("ts_pct", 1.0), "usage_percentage": ("usg_pct", 1.0),
    "assist_percentage": ("ast_pct", 1.5), "turnover_percentage": ("tov_pct", 1.0),
    "offensive_rebound_percentage": ("orb_pct", 1.0), "defensive_rebound_percentage": ("drb_pct", 1.5),
    "steal_percentage": ("stl_pct", 0.3), "block_percentage": ("blk_pct", 0.3), "assist_turnover_ratio": ("ast_tov", 0.06),
}
ONOFF_MAP = {
    "offensive_rating_lineup": ("ortg", 1.5), "offensive_rating_lineup_diff": ("ortg_diff", 2.0),
    "defensive_rating_lineup": ("drtg", 1.5), "defensive_rating_lineup_diff": ("drtg_diff", 2.0),
    "net_rating_lineup": ("nrtg", 2.0), "net_rating_lineup_diff": ("nrtg_diff", 3.0),
    "possessions_lineup": ("poss", 6), "possession_percentage_lineup": ("poss_pct", 1.0),
    "points_lineup": ("pts", 3), "points_opponent_lineup": ("pts_a", 3), "net_points_lineup": ("pm", 4),
    "rebound_percentage_lineup": ("reb_pct", 0.5), "rebound_percentage_lineup_diff": ("reb_diff", 1.0),
}
ONOFF_LABELS = {"ortg": "On ORTG", "ortg_diff": "ORTG (DIFF)", "drtg": "On DRTG", "drtg_diff": "DRTG (DIFF)",
                "nrtg": "On NRTG", "nrtg_diff": "NRTG (DIFF)", "poss": "On POSS", "poss_pct": "POSS%",
                "pts": "On PTS", "pts_a": "On PTSA", "pm": "On +/-", "reb_pct": "On REB%", "reb_diff": "REB% (DIFF)"}
LABELS = {"pts": "PTS", "opp_pts": "Varž. PTS", "poss": "Valdymai", "ortg": "ORtg", "drtg": "DRtg", "ts_pct": "TS%",
          "fg3_pct": "3P%", "fg2_pct": "2P%", "ft_pct": "FT%", "fg3_rate": "3PA rate", "tov_pct": "TOV%",
          "orb_pct": "ORB%", "drb_pct": "DRB%", "ast": "AST", "tov": "TOV", "oreb": "OREB", "stl": "STL",
          "ast_pct": "AST%", "opp_ts_pct": "Varž. TS%", "opp_fg3_pct": "Varž. 3P%", "min": "MIN", "pir": "PIR",
          "fg_pct": "FG%", "usg_pct": "USG%", "stl_pct": "STL%", "blk_pct": "BLK%", "ast_tov": "AST/TO"}


def _tol(b: float, tol: float) -> float:
    return max(tol, 0.5) if float(b).is_integer() and tol < 0.5 and abs(b) > 3 else tol


def _cmp(ours: float | None, b: float | None, tol: float) -> tuple[bool, float] | None:
    if ours is None or b is None:
        return None
    d = ours - b
    return abs(d) <= _tol(b, tol) + 1e-9, d


def _summ(acc: dict) -> list[dict]:
    out = []
    for k, v in acc.items():
        if not v:
            continue
        out.append({"key": k, "label": LABELS.get(k, k), "n": len(v), "ok": sum(1 for x in v if x[0]),
                    "mae": round(statistics.mean(abs(x[1]) for x in v), 3)})
    return out


def verify(bn: dict, team_stats: dict, player_rows: list[dict], clubs: dict, our_games: int,
           onoff_rows: list[dict] | None = None) -> dict:
    """our_games – mūsų sužaistų rungtynių skaičius (patikra kartojama, kai jis pasikeičia)."""
    ov, pl = bn["overview"], bn["players"]
    bn_games = (ov.get("extra") or {}).get("total_games")
    teams = {t["id"]: t for t in ov["teams"]}
    tacc: dict[str, list] = {v[0]: [] for v in TEAM_MAP.values()}
    issues = []
    team_gp_diff = []
    for s in ov["stats"]:
        code = names.team_code(teams[s["team_id"]]["name"], clubs)
        if not code or code not in team_stats:
            issues.append({"kind": "team", "who": teams[s["team_id"]]["name"], "stat": "?", "msg": "komanda neatpažinta"})
            continue
        ours = team_stats[code]["all"]
        if (s.get("games_played") or {}).get("total", {}).get("value") != ours["gp"]:
            team_gp_diff.append(code)
            continue  # skirtingas rungtynių skaičius – lyginti neverta
        for bk, (ok, tol) in TEAM_MAP.items():
            b = ((s.get(bk) or {}).get("total") or {}).get("value")
            r = _cmp(ours.get(ok), b, tol)
            if r is None:
                continue
            tacc[ok].append(r)
            if not r[0]:
                issues.append({"kind": "team", "who": code, "stat": LABELS.get(ok, ok), "ours": ours.get(ok), "bn": b})

    bpl = {p["id"]: p for p in pl["players"]}
    bteams = {t["id"]: t for t in pl["teams"]}
    cand = [{"id": r["id"], "name": r["name"], "team": r["team"]} for r in player_rows]
    by_id = {r["id"]: r for r in player_rows}
    pacc: dict[str, list] = {v[0]: [] for v in PLAYER_MAP.values()}
    unmatched, gp_diff, compared = [], 0, 0
    for s in pl["stats"]:
        bp = bpl.get(s["player_id"]) or {}
        code = names.team_code((bteams.get(s["team_id"]) or {}).get("name", ""), clubs)
        m = names.match(bp.get("full_name", ""), code, cand)
        if not m:
            unmatched.append(bp.get("full_name"))
            continue
        ours = by_id[m["id"]]
        if ours["gp"] != s.get("games_played"):
            gp_diff += 1
            continue
        compared += 1
        for bk, (ok, tol) in PLAYER_MAP.items():
            b = (s.get(bk) or {}).get("value")
            if b is not None and bk == "time_played":
                b = b / 60.0
            r = _cmp(ours.get(ok), b, tol)
            if r is None:
                continue
            pacc[ok].append(r)
            # mažų imčių procentai (pvz., 2 metimai) – didelis apvalinimo triukšmas
            if not r[0] and ours["gp"] >= 3 and ours.get("min", 0) >= 8:
                issues.append({"kind": "player", "who": ours["name"], "id": ours["id"], "team": ours["team"],
                               "stat": LABELS.get(ok, ok), "ours": ours.get(ok), "bn": round(b, 1)})
    oacc: dict[str, list] = {v[0]: [] for v in ONOFF_MAP.values()}
    oo = bn.get("on-off")
    if oo and onoff_rows:
        obpl = {p["id"]: p for p in oo["players"]}
        obt = {t["id"]: t for t in oo["teams"]}
        ocand = [{"id": r["id"], "name": r.get("name", r["id"]), "team": r["team"]} for r in onoff_rows]
        oby = {r["id"]: r for r in onoff_rows}
        for s in oo["stats"]:
            bp = obpl.get(s["player_id"]) or {}
            code = names.team_code((obt.get(s["team_id"]) or {}).get("name", ""), clubs)
            m = names.match(bp.get("full_name", ""), code, ocand)
            if not m:
                continue
            ours = oby[m["id"]]
            if ours["gp"] != s.get("games_played") or ours["gp"] < 3:
                continue
            for bk, (ok, tol) in ONOFF_MAP.items():
                b = (s.get(bk) or {}).get("value")
                r = _cmp(ours.get(ok), b, tol)
                if r is None:
                    continue
                oacc[ok].append(r)
                if not r[0] and ours.get("min", 0) >= 10 and ours["gp"] >= 5:
                    issues.append({"kind": "player", "who": ours.get("name", ours["id"]), "id": ours["id"],
                                   "team": ours["team"], "stat": ONOFF_LABELS[ok], "ours": ours.get(ok), "bn": b})
    osum = _summ(oacc)
    for x in osum:
        x["label"] = ONOFF_LABELS.get(x["key"], x["label"])
    tsum, psum = _summ(tacc), _summ(pacc)
    n = sum(x["n"] for x in tsum + psum + osum)
    ok = sum(x["ok"] for x in tsum + psum + osum)
    issues.sort(key=lambda i: -abs((i.get("ours") or 0) - (i.get("bn") or 0)))
    return {
        "bn_games": bn_games, "our_games": our_games,
        # basketnews atnaujina su vėlavimu: kol skiriasi sužaistų rungtynių skaičius – laukiame
        "in_sync": not team_gp_diff,
        "teams": tsum, "players": psum, "onoff": osum, "players_compared": compared, "players_gp_diff": gp_diff,
        "teams_gp_diff": team_gp_diff, "unmatched": unmatched[:20],
        "checks": n, "ok": ok, "agree_pct": round(100 * ok / n, 1) if n else None,
        "issues": issues[:40],
    }
