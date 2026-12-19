"""Turnyrinė lentelė ir sezono pabaigos prognozė.

Lentelė skaičiuojama iš sužaistų reguliaraus sezono rungtynių. Lygiosios sprendžiamos kaip
Eurolygoje: pergalės → tarpusavio pergalės → tarpusavio taškų skirtumas → bendras skirtumas →
įmesti taškai.

Prognozė: likusios rungtynės „sužaidžiamos“ daug kartų pagal pergalės tikimybes iš
model.team_ratings (Monte Carlo); rodomas vidutinis pergalių skaičius ir tikimybės
baigti top-4 (namų aikštė atkrintamosiose), top-6 (tiesiai į atkrintamąsias) ir top-10 (play-in).
"""
from __future__ import annotations

import random
from collections import defaultdict

from .model import PARAMS, expected_margin

SHORT = {
    "ASV": "ASVEL", "BAR": "Barcelona", "BAS": "Baskonia", "BES": "Besiktas", "DUB": "Dubai",
    "HTA": "Hapoel TA", "IST": "Anadolu Efes", "MAD": "Real Madrid", "MIL": "Milano", "MUN": "Bayern",
    "OLY": "Olympiacos", "PAM": "Valencia", "PAN": "Panathinaikos", "PAR": "Partizan", "PRS": "Paris",
    "RED": "Crvena Zvezda", "TEL": "Maccabi", "ULK": "Fenerbahce", "VIR": "Virtus", "ZAL": "Žalgiris",
}


def _played(g: dict) -> bool:
    return bool(g["played"]) and g["home_score"] is not None and g["away_score"] is not None


def _rs(games: list[dict]) -> list[dict]:
    return [g for g in games if g.get("phase", "RS") == "RS"]


def rank(teams: list[str], results: list[tuple[str, str, int, int]]) -> list[str]:
    """Surikiuoja komandas. results: (šeimininkai, svečiai, šeim. taškai, svečių taškai)."""
    w = defaultdict(int)
    diff = defaultdict(int)
    pf = defaultdict(int)
    for h, a, hs, as_ in results:
        w[h if hs > as_ else a] += 1
        diff[h] += hs - as_
        diff[a] += as_ - hs
        pf[h] += hs
        pf[a] += as_

    def h2h(group: set) -> tuple[dict, dict]:
        hw, hd = defaultdict(int), defaultdict(int)
        for h, a, hs, as_ in results:
            if h in group and a in group:
                hw[h if hs > as_ else a] += 1
                hd[h] += hs - as_
                hd[a] += as_ - hs
        return hw, hd

    by_wins: dict[int, list[str]] = defaultdict(list)
    for t in teams:
        by_wins[w[t]].append(t)
    out = []
    for wins in sorted(by_wins, reverse=True):
        grp = by_wins[wins]
        if len(grp) > 1:
            hw, hd = h2h(set(grp))
            grp = sorted(grp, key=lambda t: (-hw[t], -hd[t], -diff[t], -pf[t], t))
        out += grp
    return out


def build_standings(games: list[dict], ratings: dict[str, float], p=PARAMS, sims: int = 5000,
                    seed: int = 1, top=(4, 6, 10), coach: dict[str, dict] | None = None) -> dict:
    rs = _rs(games)
    names = {}
    for g in rs:
        names[g["home"]] = g.get("home_name") or g["home"]
        names[g["away"]] = g.get("away_name") or g["away"]
    teams = sorted(names)
    done = [g for g in rs if _played(g)]
    done.sort(key=lambda g: g["utc"] or "")
    left = [g for g in rs if not _played(g)]
    results = [(g["home"], g["away"], g["home_score"], g["away_score"]) for g in done]

    st = {t: {"w": 0, "l": 0, "pf": 0, "pa": 0, "hw": 0, "hl": 0, "aw": 0, "al": 0, "last": []} for t in teams}
    for h, a, hs, as_ in results:
        hw = hs > as_
        for t, won, f, ag, home in ((h, hw, hs, as_, True), (a, not hw, as_, hs, False)):
            s = st[t]
            s["w" if won else "l"] += 1
            s["pf"] += f
            s["pa"] += ag
            s[("h" if home else "a") + ("w" if won else "l")] += 1
            s["last"].append("W" if won else "L")
    order = rank(teams, results)

    # Monte Carlo likusioms rungtynėms (komandų jėga laikoma pastovia).
    rng = random.Random(seed)
    mus = [(g["home"], g["away"], expected_margin(g["home"], g["away"], True, ratings, p)) for g in left]
    sd = p["margin_sd"]
    wins_sum = defaultdict(float)
    finish = {k: defaultdict(int) for k in top}
    first = defaultdict(int)
    for _ in range(sims if left else 0):
        sim = list(results)
        for h, a, mu in mus:
            # Rezultato skirtumas ~ N(tikėtinas skirtumas, margin_sd) – tas pats kaip win_prob.
            m = round(rng.gauss(mu, sd)) or (1 if rng.random() < 0.5 else -1)
            sim.append((h, a, 80 + max(m, 0), 80 + max(-m, 0)))
        ordr = rank(teams, sim)
        for i, t in enumerate(ordr):
            for k in top:
                if i < k:
                    finish[k][t] += 1
        first[ordr[0]] += 1
        for h, a, hs, as_ in sim[len(results):]:
            wins_sum[h if hs > as_ else a] += 1

    rows = []
    for pos, t in enumerate(order, 1):
        s = st[t]
        streak = ""
        if s["last"]:
            k = 1
            while k < len(s["last"]) and s["last"][-k - 1] == s["last"][-1]:
                k += 1
            streak = f"{s['last'][-1]}{k}"
        row = {
            "pos": pos, "team": t, "name": names[t], "short": SHORT.get(t, names[t]),
            "gp": s["w"] + s["l"], "w": s["w"], "l": s["l"], "pf": s["pf"], "pa": s["pa"],
            "diff": s["pf"] - s["pa"], "home": f"{s['hw']}-{s['hl']}", "away": f"{s['aw']}-{s['al']}",
            "last5": s["last"][-5:], "streak": streak, "rating": round(ratings.get(t, 0.0), 1),
        }
        c = (coach or {}).get(t)
        if c:
            row["coach"] = c["name"]
            if c.get("since"):
                row["coach_since"] = c["since"]
                since_res = [x for x in done if t in (x["home"], x["away"]) and (x["utc"] or "") >= c["since"]]
                row["coach_record"] = [sum(1 for x in since_res if (x["home_score"] > x["away_score"]) == (x["home"] == t)),
                                       sum(1 for x in since_res if (x["home_score"] > x["away_score"]) != (x["home"] == t))]
        if left:
            row["proj_w"] = round(s["w"] + wins_sum[t] / sims, 1)
            for k in top:
                row[f"p_top{k}"] = round(finish[k][t] / sims, 3)
            row["p_first"] = round(first[t] / sims, 3)
        rows.append(row)
    return {"games_played": len(done), "games_left": len(left), "sims": sims if left else 0,
            "zones": {"playoffs": 6, "playin": 10}, "teams": rows}
