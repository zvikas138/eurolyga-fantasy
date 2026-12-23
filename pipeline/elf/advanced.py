"""Išplėstinė statistika iš rungtynių boxscore'ų (komandos ir žaidėjai) + forma (užsidegęs / atšalęs).

Formulės – standartinės (Dean Oliver / Basketball-Reference):
  valdymai  POSS = FGA + 0.44·FTA − ORB + TOV (abiejų komandų vidurkis)
  ORtg/DRtg = 100 · taškai / valdymai
  TS%       = PTS / (2 · (FGA + 0.44·FTA))
  USG%      = (FGA + 0.44·FTA + TOV) · (komandos min / 5) / (min · (kom. FGA + 0.44·kom. FTA + kom. TOV))
  AST%      = žaidėjo: AST / (kom. valdymai jam esant aikštėje − jo paties panaudoti valdymai);
              komandos: asistai per 100 valdymų
  ORB%/DRB% = ORB · (kom. min / 5) / (min · (kom. ORB + varž. DRB))
  STL%      = STL · (kom. min / 5) / (min · varž. valdymai)
  BLK%      = BLK · (kom. min / 5) / (min · varž. valdymai)
  TOV%      = TOV / (FGA + 0.44·FTA + TOV)
"""
from __future__ import annotations

import math
from collections import defaultdict

STAT_KEYS = ("pts", "fgm2", "fga2", "fgm3", "fga3", "ftm", "fta", "oreb", "dreb", "reb", "ast", "stl",
             "blk", "blka", "tov", "pf", "fd", "pir", "min", "pm")


def _div(a: float, b: float) -> float | None:
    return a / b if b else None


def _r(v: float | None, n: int = 1) -> float | None:
    return None if v is None else round(v, n)


def _poss(t: dict) -> float:
    return (t["fga2"] + t["fga3"]) + 0.44 * t["fta"] - t["oreb"] + t["tov"]


def game_team_rows(logs: dict) -> list[dict]:
    """Kiekvienoms rungtynėms – abiejų komandų sumos (iš boxscore 'totr')."""
    out = []
    for code, e in logs.items():
        t = e.get("t") or {}
        g = e["g"]
        if g["home"] not in t or g["away"] not in t:
            continue
        for side, opp in (("home", "away"), ("away", "home")):
            me, op = t[g[side]], t[g[opp]]
            poss = (_poss(me) + _poss(op)) / 2
            out.append({"code": int(code), "round": g["round"], "utc": g["utc"], "team": g[side], "opp": g[opp],
                        "home": side == "home", "me": me, "op": op, "poss": poss,
                        "w": (me["pts"] > op["pts"])})
    return out


def _team_line(rows: list[dict]) -> dict:
    n = len(rows)
    S = defaultdict(float)
    O = defaultdict(float)
    poss = 0.0
    for r in rows:
        for k, v in r["me"].items():
            S[k] += v
        for k, v in r["op"].items():
            O[k] += v
        poss += r["poss"]
    fga, ofga = S["fga2"] + S["fga3"], O["fga2"] + O["fga3"]
    fgm = S["fgm2"] + S["fgm3"]
    tsa, otsa = fga + 0.44 * S["fta"], ofga + 0.44 * O["fta"]
    # be komandinių atkovotų (taip skaičiuoja ir basketnews)
    orb, drb = S["oreb"], S["dreb"]
    oorb, odrb = O["oreb"], O["dreb"]
    pg = lambda v: _r(v / n) if n else None  # noqa: E731
    pct = lambda a, b: _r(100 * a / b) if b else None  # noqa: E731
    return {
        "gp": n, "w": sum(1 for r in rows if r["w"]),
        "poss": pg(poss), "ortg": _r(100 * S["pts"] / poss) if poss else None,
        "drtg": _r(100 * O["pts"] / poss) if poss else None,
        "net": _r(100 * (S["pts"] - O["pts"]) / poss) if poss else None,
        "pts": pg(S["pts"]), "opp_pts": pg(O["pts"]),
        "fg2_pct": pct(S["fgm2"], S["fga2"]), "fg3_pct": pct(S["fgm3"], S["fga3"]), "ft_pct": pct(S["ftm"], S["fta"]),
        "fga2": pg(S["fga2"]), "fga3": pg(S["fga3"]), "fta": pg(S["fta"]),
        "ts_pct": pct(S["pts"], 2 * tsa), "efg_pct": pct(fgm + 0.5 * S["fgm3"], fga),
        "fg3_rate": pct(S["fga3"], fga), "ft_rate": pct(S["fta"], fga),
        "ast": pg(S["ast"]), "ast_pct": pct(S["ast"], poss), "ast_fgm_pct": pct(S["ast"], fgm), "tov": pg(S["tov"]),
        "tov_pct": pct(S["tov"], tsa + S["tov"]),
        "oreb": pg(S["oreb"]), "dreb": pg(S["dreb"]),
        "orb_pct": pct(orb, orb + odrb), "drb_pct": pct(drb, drb + oorb),
        "stl": pg(S["stl"]), "blk": pg(S["blk"]), "pf": pg(S["pf"]), "fd": pg(S["fd"]),
        # varžovų
        "opp_ts_pct": pct(O["pts"], 2 * otsa), "opp_fg3_pct": pct(O["fgm3"], O["fga3"]),
        "opp_fg2_pct": pct(O["fgm2"], O["fga2"]), "opp_tov_pct": pct(O["tov"], otsa + O["tov"]),
        "opp_ast_pct": pct(O["ast"], poss), "opp_fta": pg(O["fta"]),
    }


TEAM_RANK_LOW = {"drtg", "opp_pts", "tov", "tov_pct", "pf", "opp_ts_pct", "opp_fg3_pct", "opp_fg2_pct",
                 "opp_ast_pct", "opp_fta"}


def team_stats(logs: dict, last: int | None = None) -> dict[str, dict]:
    by = defaultdict(list)
    for r in sorted(game_team_rows(logs), key=lambda r: r["utc"]):
        by[r["team"]].append(r)
    out = {}
    for team, rows in by.items():
        sel = rows[-last:] if last else rows
        out[team] = {"all": _team_line(sel),
                     "home": _team_line([r for r in sel if r["home"]]),
                     "away": _team_line([r for r in sel if not r["home"]])}
    # vietos lygoje (1 = geriausia)
    for loc in ("all", "home", "away"):
        keys = [k for k, v in next(iter(out.values()))[loc].items() if isinstance(v, (int, float)) and k not in ("gp", "w")]
        for k in keys:
            vals = sorted(((t[loc][k], code) for code, t in out.items() if t[loc][k] is not None),
                          reverse=k not in TEAM_RANK_LOW)
            for i, (_, code) in enumerate(vals):
                out[code][loc].setdefault("rank", {})[k] = i + 1
    return out


# ------------------------------------------------------------------ žaidėjai

def player_games(logs: dict) -> dict[str, list[dict]]:
    """Žaidėjo rungtynės (tik sužaidęs > 0 min) su komandos ir varžovo sumomis."""
    out = defaultdict(list)
    for code, e in logs.items():
        t = e.get("t") or {}
        g = e["g"]
        for p in e["p"]:
            if not p.get("min") or p["team"] not in t:
                continue
            opp = g["away"] if p["team"] == g["home"] else g["home"]
            if opp not in t:
                continue
            out[p["id"]].append({"code": int(code), "round": g["round"], "utc": g["utc"], "p": p,
                                 "tm": t[p["team"]], "op": t[opp], "opp": opp, "home": p["team"] == g["home"],
                                 "won": t[p["team"]]["pts"] > t[opp]["pts"]})
    for v in out.values():
        v.sort(key=lambda r: r["utc"])
    return out


def _player_line(games: list[dict]) -> dict:
    n = len(games)
    P = defaultdict(float)
    # sumos, reikalingos procentams (tik tos minutės, kai žaidėjas aikštėje, aproksimuojamos min / (kom. min / 5))
    tm_min = tm_fgm = tm_use = tm_orb_ch = tm_drb_ch = op_poss = op_fga2 = tm_poss = 0.0
    a_min = a_fgm = 0.0
    for r in games:
        p, tm, op = r["p"], r["tm"], r["op"]
        for k in STAT_KEYS:
            P[k] += p.get(k, 0) or 0
        share = p["min"] / (tm["min"] / 5) if tm.get("min") else 0
        tm_fgm += share * (tm["fgm2"] + tm["fgm3"])
        a_fgm += p["fgm2"] + p["fgm3"]
        tm_use += share * (tm["fga2"] + tm["fga3"] + 0.44 * tm["fta"] + tm["tov"])
        tm_orb_ch += share * (tm["oreb"] + op["dreb"])
        tm_drb_ch += share * (tm["dreb"] + op["oreb"])
        op_poss += share * _poss(op)
        tm_poss += share * _poss(tm)
        op_fga2 += share * op["fga2"]
        tm_min += tm.get("min", 0)
        a_min += p["min"]
    fga = P["fga2"] + P["fga3"]
    fgm = P["fgm2"] + P["fgm3"]
    tsa = fga + 0.44 * P["fta"]
    use = tsa + P["tov"]
    pg = lambda v: _r(v / n) if n else None  # noqa: E731
    pct = lambda a, b: _r(100 * a / b) if b else None  # noqa: E731
    return {
        "gp": n, "min": pg(P["min"]), "pts": pg(P["pts"]), "pir": pg(P["pir"]),
        "reb": pg(P["reb"]), "oreb": pg(P["oreb"]), "dreb": pg(P["dreb"]), "ast": pg(P["ast"]),
        "stl": pg(P["stl"]), "blk": pg(P["blk"]), "tov": pg(P["tov"]), "pf": pg(P["pf"]), "fd": pg(P["fd"]),
        "fga2": pg(P["fga2"]), "fga3": pg(P["fga3"]), "fta": pg(P["fta"]),
        "fg2_pct": pct(P["fgm2"], P["fga2"]), "fg3_pct": pct(P["fgm3"], P["fga3"]), "ft_pct": pct(P["ftm"], P["fta"]),
        "fg_pct": pct(fgm, fga),
        "ts_pct": pct(P["pts"], 2 * tsa), "efg_pct": pct(fgm + 0.5 * P["fgm3"], fga),
        "fg3_rate": pct(P["fga3"], fga),
        "usg_pct": pct(use, tm_use), "ast_pct": pct(P["ast"], tm_poss - use),
        "tov_pct": pct(P["tov"], use), "ast_tov": _r(P["ast"] / P["tov"], 2) if P["tov"] else None,
        "orb_pct": pct(P["oreb"], tm_orb_ch), "drb_pct": pct(P["dreb"], tm_drb_ch),
        "stl_pct": pct(P["stl"], op_poss), "blk_pct": pct(P["blk"], op_poss),
        "pir_per40": _r(40 * P["pir"] / P["min"]) if P["min"] else None,
        "pm": pg(P.get("pm", 0)),
    }


def form(games: list[dict], k: int = 3, min_games: int = 5) -> dict | None:
    """Užsidegęs / atšalęs: paskutinių k rungtynių PIR prieš sezono vidurkį, išreikštas standartinėmis paklaidomis."""
    if len(games) < min_games:
        return None
    pirs = [g["p"]["pir"] for g in games]
    base = pirs[:-k]
    mu = sum(base) / len(base)
    sd = math.sqrt(sum((x - mu) ** 2 for x in base) / max(1, len(base) - 1)) or 5.0
    sd = max(sd, 4.0)
    last = pirs[-k:]
    lm = sum(last) / len(last)
    z = (lm - mu) / (sd / math.sqrt(len(last)))
    mins = [g["p"]["min"] for g in games]
    min_delta = sum(mins[-k:]) / k - sum(mins[:-k]) / len(mins[:-k])
    gap = lm - mu
    state = "hot" if z >= 1.5 and gap >= 3 else "cold" if z <= -1.5 and gap <= -3 else "steady"
    return {"state": state, "z": round(z, 2), "last": round(lm, 1), "season": round(mu, 1),
            "last_pirs": last, "min_delta": round(min_delta, 1)}


def game_verdict(pir: float, mins: float, avg_pir: float | None, avg_min: float | None, sd: float = 6.0) -> str:
    """Vienų rungtynių įvertinimas pagal žaidėjo vidurkį (perskaičiuotą pagal sužaistas minutes)."""
    if avg_pir is None or not avg_min:
        return "steady"
    exp = avg_pir * min(1.3, mins / avg_min) if mins else 0
    d = pir - exp
    return "hot" if d >= max(6.0, 0.9 * sd) else "cold" if d <= -max(6.0, 0.9 * sd) else "steady"


PLAYER_RANK_LOW = {"tov", "tov_pct", "pf"}


def player_stats(logs: dict, players: dict[str, dict], last: int | None = None, min_gp: int = 1) -> list[dict]:
    pg = player_games(logs)
    out = []
    for pid, games in pg.items():
        sel = games[-last:] if last else games
        if len(sel) < min_gp:
            continue
        line = _player_line(sel)
        meta = players.get(pid, {})
        out.append({"id": pid, "name": meta.get("name") or sel[-1]["p"]["name"], "team": sel[-1]["p"]["team"],
                    "pos": meta.get("pos") or [], **line, "form": form(games),
                    "log": [{"r": g["round"], "opp": g["opp"], "h": g["home"], "w": g["won"], "min": g["p"]["min"],
                             "pts": g["p"]["pts"], "pir": g["p"]["pir"], "reb": g["p"]["reb"], "ast": g["p"]["ast"]}
                            for g in games[-5:]]})
    return out
