"""2 etapas: tikėtinų fantasy taškų prognozė.

Paprastas, skaidrus modelis (kiekvienas veiksnys matomas ir paaiškinamas):

  bazė      = svertinis (forma paskutinėse 5 rungt., sezono vidurkis), „sutrauktas“
              link praeito sezono vidurkio, kai šiemet sužaista mažai rungtynių
  × minutės = paskutinių 3 rungtynių minučių tendencija (apribota)
  × varžovas= kiek fantasy taškų varžovas leidžia tos pozicijos žaidėjams (vs lygos vidurkis)
  × namai   = namų / išvykos koeficientas (apskaičiuotas iš duomenų)
  × pergalė = tikėtinas +10 % bonusas pagal pergalės tikimybę (komandų taškų skirtumas)
  × trauma  = nežais 0, abejotinas 0.5, tikėtinai žais 0.9
  × rungtynių skaičius ture (0, jei komanda nežaidžia)

Visi parametrai – PARAMS žodyne; backtest.py juos įvertina su praeitų turų duomenimis.
"""
from __future__ import annotations

import math
from collections import defaultdict
from statistics import mean, pstdev

PARAMS = {
    "form_n": 5,
    "form_weights": [1.0, 0.85, 0.7, 0.55, 0.4],   # naujausios rungtynės pirmos
    # form_share / minutes_exp / prior_games parinkti backtest'u su E2025 sezonu
    # ir patikrinti su E2026 (MAE 6.02 vs 6.20 paprasto vidurkio).
    "form_share": 0.3,          # formos dalis bazėje (likusi – sezono vidurkis)
    "prior_games": 2.0,         # kiek "rungtynių" verta praeito sezono informacija
    "default_prior": 4.0,       # jei žaidėjas neturi istorijos
    "minutes_n": 3,
    "minutes_exp": 0.0,         # minučių tendencijos stiprumas (0 – išjungta; backtest'e nepagerino)
    "minutes_clip": (0.85, 1.15),
    "opp_shrink_games": 8.0,
    "opp_clip": (0.88, 1.12),
    "home_adv_pts": 3.0,        # namų pranašumas taškais pergalės tikimybei
    "margin_sd": 12.0,
    "injury_factor": {"out": 0.0, "doubtful": 0.5, "probable": 0.9, "healthy": 1.0},
    # Traumų poveikis komandos draugams (žr. absence_boosts). alpha – kokia dalis
    # nežaidžiančio žaidėjo produkcijos atitenka likusiems; parenkama backtest'u.
    # Backtest (tikri nebuvimai, E2025 ir E2026): alpha 0.5 + same_pos_w 3 pakelia koreliaciją
    # (0.488→0.494, 0.400→0.405) ir sumažina per mažo prognozavimo poslinkį; MAE beveik nekinta.
    "absence_alpha": 0.5,
    "absence_same_pos_w": 3.0,
    "absence_prob": {"out": 1.0, "doubtful": 0.5, "probable": 0.1, "healthy": 0.0},
    "rotation_n": 5,            # kiek paskutinių komandos rungtynių žiūrima "rotacijai"
}


def absence_boosts(team_players: list[dict], alpha: float, same_pos_w: float = 1.5) -> dict[str, list[tuple[str, float]]]:
    """Kiek papildomų taškų gauna kiekvienas komandos žaidėjas dėl nežaidžiančių draugų.

    team_players: [{id, pos, base, rot, absent}] – base: prognozė sveikam (1 turui),
      rot: kokią dalį paskutinių komandos rungtynių žaidė (0..1),
      absent: tikimybė, kad nežais (out 1, doubtful 0.5).
    Prarandama produkcija = base × rot × absent (jei žaidėjas seniai nežaidžia, rot≈0 –
    jo nebuvimas jau atsispindi draugų formoje). Ji × alpha paskirstoma likusiems pagal
    base × rot (tos pačios pozicijos – × same_pos_w).
    Grąžina {gavėjo id: [(nežaidžiančio id, taškai), ...]}.
    Ta pati logika TypeScript'e: web/src/lib/boost.ts.
    """
    out: dict[str, list[tuple[str, float]]] = {}
    for miss in team_players:
        lost = max(0.0, miss["base"]) * miss["rot"] * miss["absent"] * alpha
        if lost <= 0.01:
            continue
        recv = [t for t in team_players if t["id"] != miss["id"] and t["absent"] < 1 and t["rot"] > 0]
        weights = [max(0.0, t["base"]) * t["rot"] * (1 - t["absent"]) *
                   (same_pos_w if t["pos"] == miss["pos"] else 1.0) for t in recv]
        tot = sum(weights)
        if tot <= 0:
            continue
        for t, w in zip(recv, weights):
            if w > 0:
                out.setdefault(t["id"], []).append((miss["id"], lost * w / tot))
    return out


def phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


# ------------------------------------------------------------ pagalbinės lentelės

def team_ratings(games: list[dict], before_utc: str | None = None) -> dict[str, float]:
    """Vidutinis taškų skirtumas per rungtynes (be namų pranašumo korekcijos)."""
    acc: dict[str, list[int]] = defaultdict(list)
    for g in games:
        if not g["played"] or g["home_score"] is None:
            continue
        if before_utc and (g["utc"] or "") >= before_utc:
            continue
        d = g["home_score"] - g["away_score"]
        acc[g["home"]].append(d)
        acc[g["away"]].append(-d)
    # Sutraukiame link 0, kai rungtynių mažai.
    return {t: sum(v) / (len(v) + 3) for t, v in acc.items()}


def win_prob(team: str, opp: str, home: bool, ratings: dict, p=PARAMS) -> float:
    mu = ratings.get(team, 0) - ratings.get(opp, 0) + (p["home_adv_pts"] if home else -p["home_adv_pts"])
    return phi(mu / p["margin_sd"])


def expected_margin(team: str, opp: str, home: bool, ratings: dict, p=PARAMS) -> float:
    return ratings.get(team, 0) - ratings.get(opp, 0) + (p["home_adv_pts"] if home else -p["home_adv_pts"])


def opponent_factors(rows: list[dict], pos_of: dict[str, str], p=PARAMS) -> dict[tuple[str, str], float]:
    """(varžovas, pozicija) -> koeficientas. >1 reiškia, kad varžovas leidžia daugiau."""
    per_game: dict[tuple[str, int, str], float] = defaultdict(float)
    for r in rows:
        pos = pos_of.get(r["id"])
        if pos:
            per_game[(r["opp"], r["code"], pos)] += r["fp"]
    by_team_pos: dict[tuple[str, str], list[float]] = defaultdict(list)
    for (opp, _code, pos), v in per_game.items():
        by_team_pos[(opp, pos)].append(v)
    league = {pos: mean([v for (o, ps), vs in by_team_pos.items() if ps == pos for v in vs] or [1.0])
              for pos in ("G", "F", "C")}
    out = {}
    lo, hi = p["opp_clip"]
    for (opp, pos), vs in by_team_pos.items():
        ratio = mean(vs) / league[pos] if league[pos] else 1.0
        w = len(vs) / (len(vs) + p["opp_shrink_games"])
        out[(opp, pos)] = min(hi, max(lo, 1 + w * (ratio - 1)))
    return out


def home_factor(rows: list[dict]) -> tuple[float, float]:
    h = [r["fp"] for r in rows if r["home"] and r["min"] > 0]
    a = [r["fp"] for r in rows if not r["home"] and r["min"] > 0]
    if len(h) < 200 or len(a) < 200:
        return 1.02, 0.98
    m = (mean(h) + mean(a)) / 2
    return mean(h) / m, mean(a) / m


def prior_map(prev_rows: list[dict]) -> dict[str, float]:
    acc: dict[str, list[float]] = defaultdict(list)
    for r in prev_rows:
        if r["min"] > 0:
            acc[r["id"]].append(r["fp"])
    return {k: mean(v) for k, v in acc.items() if len(v) >= 5}


# ------------------------------------------------------------ žaidėjo prognozė

def player_base(hist: list[dict], prior: float | None, p=PARAMS) -> dict:
    """hist – žaidėjo šio sezono rungtynės (chronologiškai), tik sužaistos (min>0)."""
    n = len(hist)
    if n == 0:
        base = prior if prior is not None else p["default_prior"]
        return {"base": base, "n": 0, "season": None, "form": None, "min_season": 0, "min_recent": 0,
                "min_factor": 1.0, "std": 6.0}
    fps = [r["fp"] for r in hist]
    season = mean(fps)
    last = fps[-p["form_n"]:][::-1]
    w = p["form_weights"][:len(last)]
    form = sum(a * b for a, b in zip(last, w)) / sum(w)
    base = p["form_share"] * form + (1 - p["form_share"]) * season if n >= 3 else season
    pr = prior if prior is not None else min(season, p["default_prior"])
    k = p["prior_games"]
    base = (n * base + k * pr) / (n + k)

    mins = [r["min"] for r in hist]
    m_season = mean(mins)
    m_recent = mean(mins[-p["minutes_n"]:])
    lo, hi = p["minutes_clip"]
    mf = (m_recent / m_season) ** p["minutes_exp"] if m_season > 0 else 1.0
    mf = min(hi, max(lo, mf))
    return {"base": base, "n": n, "season": season, "form": form, "min_season": m_season,
            "min_recent": m_recent, "min_factor": mf, "std": pstdev(fps) if n > 1 else 6.0}


def fixtures_by_team(games: list[dict], rnd: int) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        if g["round"] != rnd:
            continue
        out[g["home"]].append({"opp": g["away"], "home": True, "utc": g["utc"], "code": g["code"]})
        out[g["away"]].append({"opp": g["home"], "home": False, "utc": g["utc"], "code": g["code"]})
    return out


class Context:
    """Viskas, ko reikia prognozei „nuo tam tikro momento“ (be ateities duomenų)."""

    def __init__(self, rows, games, prev_rows, pos_of, cutoff_utc=None, p=PARAMS):
        self.p = p
        self.rows = [r for r in rows if not cutoff_utc or (r["utc"] or "") < cutoff_utc]
        self.games = games
        self.ratings = team_ratings(games, cutoff_utc)
        self.opp = opponent_factors(self.rows, pos_of, p)
        self.home_f, self.away_f = home_factor(self.rows + [r for r in prev_rows])
        self.prior = prior_map(prev_rows)
        self.pos_of = pos_of
        self.hist: dict[str, list[dict]] = defaultdict(list)
        for r in self.rows:
            if r["min"] > 0:
                self.hist[r["id"]].append(r)
        self.win_rate: dict[str, float] = {}
        tw: dict[str, list[bool]] = defaultdict(list)
        seen = set()
        for r in self.rows:
            if (r["code"], r["team"]) not in seen:
                seen.add((r["code"], r["team"]))
                tw[r["team"]].append(r["won"])
        self.win_rate = {t: sum(v) / len(v) for t, v in tw.items() if v}
        # Rotacija: kokią dalį paskutinių N komandos rungtynių žaidėjas žaidė (min > 0).
        team_games: dict[str, list[tuple[str, int]]] = defaultdict(list)
        played_in: dict[str, set] = defaultdict(set)
        for r in self.rows:
            team_games[r["team"]].append((r["utc"] or "", r["code"]))
            if r["min"] > 0:
                played_in[r["id"]].add(r["code"])
        self.last_codes = {t: [c for _, c in sorted(set(v))[-p["rotation_n"]:]] for t, v in team_games.items()}
        self.team_of_last: dict[str, str] = {}
        for r in self.rows:
            self.team_of_last[r["id"]] = r["team"]
        self.rot = {}
        for pid, team in self.team_of_last.items():
            codes = self.last_codes.get(team, [])
            self.rot[pid] = sum(1 for c in codes if c in played_in[pid]) / len(codes) if codes else 0.0

    def project(self, pid: str, team: str, rnd: int, injury: str = "healthy",
                fixtures: dict | None = None) -> dict:
        p = self.p
        fx = (fixtures or fixtures_by_team(self.games, rnd)).get(team, [])
        b = player_base(self.hist.get(pid, []), self.prior.get(pid), p)
        pos = self.pos_of.get(pid, "F")
        inj = p["injury_factor"].get(injury, 1.0)
        bonus = 0.1
        wr = self.win_rate.get(team, 0.5)
        # Bazė jau turi vidutinį pergalės bonusą – jį pašaliname ir pridedame pagal šio turo tikimybę.
        neutral = b["base"] / (1 + bonus * wr) if b["base"] > 0 else b["base"]
        total, games = 0.0, []
        for f in fx:
            of = self.opp.get((f["opp"], pos), 1.0)
            hf = self.home_f if f["home"] else self.away_f
            pw = win_prob(team, f["opp"], f["home"], self.ratings, p)
            val = neutral * b["min_factor"] * of * hf
            val = val * (1 + bonus * pw) if val > 0 else val
            val *= inj
            total += val
            games.append({"opp": f["opp"], "home": f["home"], "utc": f["utc"], "opp_f": round(of, 3),
                          "p_win": round(pw, 3), "proj": round(val, 1)})
        return {"proj": round(total, 1), "games": games, **{k: (round(v, 2) if isinstance(v, float) else v)
                                                              for k, v in b.items()},
                "inj_factor": inj, "pos": pos}

    def project_coach(self, team: str, rnd: int, fixtures: dict | None = None, rules: dict | None = None) -> dict:
        """Tikėtini trenerio taškai: integruojame skirtumo pasiskirstymą per taškų lentelę."""
        from .scoring import coach_points
        fx = (fixtures or fixtures_by_team(self.games, rnd)).get(team, [])
        total, games = 0.0, []
        for f in fx:
            mu = expected_margin(team, f["opp"], f["home"], self.ratings, self.p)
            sd = self.p["margin_sd"]
            ev = 0.0
            for m in range(-60, 61):
                if m == 0:
                    continue
                pr = phi((m + 0.5 - mu) / sd) - phi((m - 0.5 - mu) / sd)
                ev += pr * coach_points(m, False, rules)
            total += ev
            games.append({"opp": f["opp"], "home": f["home"], "utc": f["utc"],
                          "p_win": round(win_prob(team, f["opp"], f["home"], self.ratings, self.p), 3),
                          "proj": round(ev, 1)})
        return {"proj": round(total, 1), "games": games, "std": 12.0, "n": len(fx), "pos": "HC"}


# ------------------------------------------------------------ paaiškinimai

TEAM_LT = "komanda"


def reasons(pr: dict, injury: dict | None, price: float | None, double_week: bool) -> list[str]:
    """Trumpos priežastys lietuviškai – kodėl žaidėjas siūlomas (ar ne)."""
    out = []
    if pr.get("pos") == "HC":
        for g in pr["games"]:
            out.append(f"Pergalės tikimybė prieš {g['opp']}: {round(g['p_win'] * 100)} %")
        if double_week:
            out.append("Dviguba savaitė: 2 turai per savaitę")
        return out
    if injury and injury.get("status") in ("out", "doubtful", "probable"):
        lbl = {"out": "Nežais", "doubtful": "Abejotinas", "probable": "Tikėtinai žais"}[injury["status"]]
        out.append(f"⚠ {lbl}" + (f": {injury.get('note')}" if injury.get("note") else ""))
    if not pr["games"]:
        out.append("Komanda šiame ture nežaidžia")
        return out
    f, s = pr.get("form"), pr.get("season")
    if f is not None and s is not None and pr.get("n", 0) >= 3:
        if f > s * 1.12:
            out.append(f"Gera forma: {f:.1f} tšk. (paskutinės 5) vs {s:.1f} sezono")
        elif f < s * 0.88:
            out.append(f"Prastesnė forma: {f:.1f} tšk. vs {s:.1f} sezono")
        else:
            out.append(f"Stabilus: ~{s:.1f} tšk. per rungtynes")
    elif pr.get("n", 0) < 3:
        out.append("Mažai šio sezono rungtynių – remiamasi praeitu sezonu")
    ms, mr = pr.get("min_season") or 0, pr.get("min_recent") or 0
    if ms and mr > ms * 1.1:
        out.append(f"Minutės auga: {ms:.0f} → {mr:.0f} min.")
    elif ms and mr < ms * 0.9:
        out.append(f"Minutės mažėja: {ms:.0f} → {mr:.0f} min.")
    for g in pr["games"]:
        where = "namuose" if g["home"] else "išvykoje"
        tag = ""
        if g["opp_f"] >= 1.04:
            tag = f", silpna varžovo gynyba prieš {pr['pos']} (+{round((g['opp_f'] - 1) * 100)} %)"
        elif g["opp_f"] <= 0.96:
            tag = f", stipri varžovo gynyba prieš {pr['pos']} ({round((g['opp_f'] - 1) * 100)} %)"
        out.append(f"Prieš {g['opp']} {where}{tag}; pergalės tikimybė {round(g['p_win'] * 100)} %")
    if double_week:
        out.append("Dviguba savaitė: 2 turai per savaitę")
    if price and pr["proj"] > 0:
        out.append(f"Vertė: {pr['proj'] / price:.2f} tšk./kreditą")
    return out
