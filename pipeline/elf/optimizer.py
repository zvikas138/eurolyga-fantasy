"""3 etapas: optimizavimas su PuLP (CBC).

Ideali komanda nuo nulio: 4G/4F/2C + treneris, biudžetas, ≤6 iš vieno klubo,
starto penketas pagal leistinas formacijas, 6-asis žaidėjas, kapitonas.

Tikslo funkcija (taškai = prognozė × daugiklis):
  suolelis 0.5, starto penketas ir 6-asis 1.0, kapitonas 2.0, treneris 1.0.
Žaidėjai su keliomis pozicijomis gali užimti bet kurią iš jų (bet tik vieną).
"""
from __future__ import annotations

import pulp

from .scoring import load_rules


def optimize_squad(pool: list[dict], rules: dict | None = None, *, budget: float | None = None,
                   points_key: str = "proj", must_include: set[str] | None = None,
                   exclude: set[str] | None = None, time_limit: int = 60) -> dict | None:
    """pool: [{id, name, team, pos: [..], price, <points_key>}]. Grąžina sprendinį arba None."""
    R = rules or load_rules()
    budget = R["budget"] if budget is None else budget
    mult = R["multipliers"]
    exclude = exclude or set()
    players = [p for p in pool if p.get("price") is not None and p["pos"] and p["pos"] != ["HC"]
               and p["id"] not in exclude]
    coaches = [p for p in pool if p.get("price") is not None and p["pos"] == ["HC"] and p["id"] not in exclude]
    if not players or not coaches:
        return None
    pts = {p["id"]: float(p.get(points_key) or 0) for p in players + coaches}

    m = pulp.LpProblem("ideal_team", pulp.LpMaximize)
    x = {p["id"]: pulp.LpVariable(f"x_{i}", cat="Binary") for i, p in enumerate(players)}
    s = {p["id"]: pulp.LpVariable(f"s_{i}", cat="Binary") for i, p in enumerate(players)}
    six = {p["id"]: pulp.LpVariable(f"six_{i}", cat="Binary") for i, p in enumerate(players)}
    cap = {p["id"]: pulp.LpVariable(f"cap_{i}", cat="Binary") for i, p in enumerate(players)}
    y = {(p["id"], q): pulp.LpVariable(f"y_{i}_{q}", cat="Binary")
         for i, p in enumerate(players) for q in p["pos"] if q in ("G", "F", "C")}
    z = {(p["id"], q): pulp.LpVariable(f"z_{i}_{q}", cat="Binary")
         for i, p in enumerate(players) for q in p["pos"] if q in ("G", "F", "C")}
    h = {p["id"]: pulp.LpVariable(f"h_{i}", cat="Binary") for i, p in enumerate(coaches)}
    forms = R["formations"]
    f = [pulp.LpVariable(f"f_{k}", cat="Binary") for k in range(len(forms))]

    bench_w, start_w = mult["bench"], mult["starter"]
    m += (pulp.lpSum(pts[i] * (bench_w * x[i] + (start_w - bench_w) * s[i]
                               + (mult["sixth_man"] - bench_w) * six[i]
                               + (mult["captain"] - start_w) * cap[i]) for i in x)
          + pulp.lpSum(pts[c] * mult["coach"] * h[c] for c in h))

    for p in players:
        i = p["id"]
        qs = [q for q in p["pos"] if q in ("G", "F", "C")]
        m += pulp.lpSum(y[i, q] for q in qs) == x[i]
        m += pulp.lpSum(z[i, q] for q in qs) == s[i]
        for q in qs:
            m += z[i, q] <= y[i, q]
        m += s[i] + six[i] <= x[i]
        m += cap[i] <= s[i]
    for q in ("G", "F", "C"):
        m += pulp.lpSum(v for (i, qq), v in y.items() if qq == q) == R["squad"][q]
        m += pulp.lpSum(v for (i, qq), v in z.items() if qq == q) == pulp.lpSum(
            forms[k][q] * f[k] for k in range(len(forms)))
    m += pulp.lpSum(f) == 1
    m += pulp.lpSum(six.values()) == 1
    m += pulp.lpSum(cap.values()) == 1
    m += pulp.lpSum(h.values()) == R["squad"]["HC"]
    m += pulp.lpSum(p["price"] * x[p["id"]] for p in players) + pulp.lpSum(
        c["price"] * h[c["id"]] for c in coaches) <= budget + 1e-6
    for team in {p["team"] for p in players}:
        m += pulp.lpSum(x[p["id"]] for p in players if p["team"] == team) <= R["max_per_club"]
    for i in must_include or set():
        if i in x:
            m += x[i] == 1
        elif i in h:
            m += h[i] == 1

    m.solve(pulp.PULP_CBC_CMD(msg=False, timeLimit=time_limit))
    if pulp.LpStatus[m.status] != "Optimal":
        return None

    by_id = {p["id"]: p for p in players + coaches}
    chosen = [i for i in x if x[i].value() > 0.5]
    slot = {i: next(q for q in ("G", "F", "C") if (i, q) in y and y[i, q].value() > 0.5) for i in chosen}
    starters = [i for i in chosen if s[i].value() > 0.5]
    sixth = next(i for i in chosen if six[i].value() > 0.5)
    captain = next(i for i in chosen if cap[i].value() > 0.5)
    coach = next(c for c in h if h[c].value() > 0.5)
    formation = forms[next(k for k in range(len(forms)) if f[k].value() > 0.5)]
    cost = sum(by_id[i]["price"] for i in chosen) + by_id[coach]["price"]
    return {
        "players": [{"id": i, "slot": slot[i],
                     "role": "captain" if i == captain else "starter" if i in starters else
                     "sixth" if i == sixth else "bench"} for i in chosen],
        "coach": coach,
        "formation": formation,
        "captain": captain,
        "cost": round(cost, 1),
        "points": round(pulp.value(m.objective), 1),
    }


def lineup_points(squad: list[dict], lineup: dict, rules: dict | None = None, points_key: str = "proj") -> float:
    """Patikrinimui: suskaičiuoja sudėties taškus pagal pasirinktą penketą/6-ąjį/kapitoną."""
    R = rules or load_rules()
    mult = R["multipliers"]
    total = 0.0
    for p in squad:
        v = float(p.get(points_key) or 0)
        if p["pos"] == ["HC"]:
            total += v * mult["coach"]
        elif p["id"] == lineup["captain"]:
            total += v * mult["captain"]
        elif p["id"] in lineup["starters"]:
            total += v * mult["starter"]
        elif p["id"] == lineup["sixth"]:
            total += v * mult["sixth_man"]
        else:
            total += v * mult["bench"]
    return round(total, 1)


def candidate_lists(players: list[dict], per_pos: int = 25) -> dict:
    """Kandidatai mainams programėlėje: geriausi pagal prognozę ir pagal vertę kiekvienai pozicijai."""
    out = {}
    for q in ("G", "F", "C", "HC"):
        pool = [p for p in players if q in (p["pos"] or []) and p.get("price") and p.get("proj") is not None]
        by_pts = sorted(pool, key=lambda p: -p["proj"])[:per_pos]
        by_val = sorted(pool, key=lambda p: -(p.get("value") or 0))[:per_pos]
        out[q] = list(dict.fromkeys([p["id"] for p in by_pts + by_val]))
    return out
