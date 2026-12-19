"""2 etapas: tikėtinų fantasy taškų prognozė.

Paprastas, skaidrus modelis (kiekvienas veiksnys matomas ir paaiškinamas):

  bazė      = svertinis (forma paskutinėse 5 rungt., sezono vidurkis), „sutrauktas“
              link praeito sezono vidurkio, kai šiemet sužaista mažai rungtynių
  × minutės = paskutinių 3 rungtynių minučių tendencija (apribota)
  × varžovas= kiek fantasy taškų varžovas leidžia tos pozicijos žaidėjams (vs lygos vidurkis)
  × namai   = namų / išvykos koeficientas (apskaičiuotas iš duomenų)
  × pergalė = tikėtinas +10 % bonusas pagal pergalės tikimybę (žr. team_ratings:
              komandų jėga pagal taškų skirtumą, įvertinant varžovus, naujausioms rungtynėms
              didesnis svoris, pradžia – praeito sezono jėga; minus nežaidžiančių žaidėjų indėlis)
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
    # Pergalės modelis (parinkta backtest'u: E2025 – be praeito sezono, E2026 – su juo).
    # E2026: atspėta 58.6 % → ~63 %, log loss 0.670 → ~0.634; E2025: 61.3 % → ~64 %.
    "home_adv_pts": 3.0,        # namų pranašumas taškais
    "margin_sd": 12.5,          # rezultato skirtumo neapibrėžtumas
    "rating_half_life": 30.0,   # dienos: po tiek dienų rungtynės sveria perpus mažiau
    "rating_ridge": 10.0,       # kiek "rungtynių" verta pradinė (praeito sezono) jėga
    "rating_carry": 1.0,        # kokia praeito sezono jėgos dalis perkeliama
    "team_absence_k": 0.1,
    # Trenerio pakeitimas (žr. coach_since): ankstesnės rungtynės tai komandai sveria mažiau,
    # praeito sezono jėga – taip pat; žaidėjų formoje – tik rungtynės su nauju treneriu.
    # Backtest: E2025 (10 komandų keitė trenerį) – beveik neutralu, E2026 – log loss 0.633 → 0.627.
    # Didesnis svoris žaidėjų formai su nauju treneriu backtest'e prognozes pablogino – išjungta.
    "coach_old_w": 0.3,
    "coach_prior_w": 0.5,
    "coach_form_share": None,   # None – žaidėjų forma skaičiuojama kaip įprastai     # taškų skirtumo pokytis už 1 nežaidžiančio žaidėjo PIR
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

def _days(utc: str) -> float:
    from datetime import datetime
    return datetime.fromisoformat(utc.replace("Z", "+00:00")).timestamp() / 86400


def coach_since(stints: dict[str, list[dict]] | None, at_utc: str) -> dict[str, str]:
    """Komanda -> data, nuo kurios dirba dabartinis treneris (tik jei prieš jį sezone dirbo kitas).

    stints: komanda -> [{"name", "start", "end", "active"}] iš Eurolygos API (clubs/{club}/people)."""
    out = {}
    at = at_utc[:19]
    for team, lst in (stints or {}).items():
        lst = sorted([x for x in lst if x.get("start")], key=lambda x: x["start"])
        cur = [x for x in lst if x["start"][:19] <= at and (x.get("active") or not x.get("end") or x["end"][:19] > at)]
        if not cur:
            continue
        c = cur[-1]
        if any(x["start"] < c["start"] and x["name"] != c["name"] for x in lst):
            out[team] = c["start"][:19] + "Z"
    return out


def team_ratings(games: list[dict], before_utc: str | None = None, prior: dict | None = None,
                 now_utc: str | None = None, p=PARAMS, half_life: float | None = -1,
                 ridge: float | None = None, iters: int = 60,
                 coach: dict[str, str] | None = None) -> dict[str, float]:
    """Komandų jėga taškais (vs vidutinę komandą), įvertinant varžovus ir namų pranašumą.

    Svertinė „ridge“ regresija: skirtumas = jėga_namų − jėga_svečių + namų pranašumas.
    Rungtynių svoris mažėja perpus kas `rating_half_life` dienų; jėga traukiama link
    `prior` (praeito sezono jėgos) tiek, kiek verta `rating_ridge` rungtynių.
    """
    half = p["rating_half_life"] if half_life == -1 else half_life
    lam = p["rating_ridge"] if ridge is None else ridge
    prior = prior or {}
    played = [g for g in games if g["played"] and g["home_score"] is not None and g.get("utc")
              and (not before_utc or g["utc"] < before_utc)]
    if not played:
        return dict(prior)
    now = _days(now_utc or before_utc or max(g["utc"] for g in played))
    h = p["home_adv_pts"]
    per_team: dict[str, list[tuple[str, float, float]]] = defaultdict(list)   # (varžovas, skirtumas be namų, svoris)
    coach = coach or {}
    ow = p.get("coach_old_w", 1.0)

    def tw(team: str, utc: str, w: float) -> float:
        # Rungtynės iki trenerio pakeitimo tai komandai sveria mažiau.
        return w * ow if team in coach and utc < coach[team] else w

    for g in played:
        w = 0.5 ** (max(now - _days(g["utc"]), 0) / half) if half else 1.0
        d = g["home_score"] - g["away_score"] - h
        per_team[g["home"]].append((g["away"], d, tw(g["home"], g["utc"], w)))
        per_team[g["away"]].append((g["home"], -d, tw(g["away"], g["utc"], w)))
    teams = set(per_team) | set(prior)
    r = {t: prior.get(t, 0.0) for t in teams}
    lam_t = {t: lam * (p.get("coach_prior_w", 1.0) if t in coach and t in prior else 1.0) for t in teams}
    for _ in range(iters):
        for t, lst in per_team.items():
            num = lam_t[t] * prior.get(t, 0.0) + sum(w * (d + r[o]) for o, d, w in lst)
            den = lam_t[t] + sum(w for _, _, w in lst)
            r[t] = num / den if den else 0.0
    return r


def season_ratings(prev_games: list[dict], p=PARAMS) -> dict[str, float]:
    """Praeito sezono galutinė jėga (be laiko svorių) × rating_carry – pradžia šiam sezonui."""
    if not prev_games or p["rating_carry"] <= 0:
        return {}
    r = team_ratings(prev_games, p=p, half_life=None, ridge=0.5)
    return {t: p["rating_carry"] * v for t, v in r.items()}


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

def player_base(hist: list[dict], prior: float | None, p=PARAMS, since: str | None = None) -> dict:
    """hist – žaidėjo šio sezono rungtynės (chronologiškai), tik sužaistos (min>0).
    since – jei komandoje naujas treneris: forma skaičiuojama tik iš rungtynių nuo šios datos."""
    n = len(hist)
    if n == 0:
        base = prior if prior is not None else p["default_prior"]
        return {"base": base, "n": 0, "season": None, "form": None, "min_season": 0, "min_recent": 0,
                "min_factor": 1.0, "std": 6.0}
    fps = [r["fp"] for r in hist]
    season = mean(fps)
    share = p["form_share"]
    new = [r["fp"] for r in hist if since and (r.get("utc") or "") >= since]
    if since and new and p.get("coach_form_share") is not None:
        last = new[-p["form_n"]:][::-1]
        share = p["coach_form_share"] * min(1.0, len(new) / 2)
    else:
        last = fps[-p["form_n"]:][::-1]
    w = p["form_weights"][:len(last)]
    form = sum(a * b for a, b in zip(last, w)) / sum(w)
    base = share * form + (1 - share) * season if (n >= 3 or share != p["form_share"]) else season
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

    def __init__(self, rows, games, prev_rows, pos_of, cutoff_utc=None, p=PARAMS,
                 prev_games=None, now_utc=None, coach_stints=None):
        self.p = p
        self.rows = [r for r in rows if not cutoff_utc or (r["utc"] or "") < cutoff_utc]
        self.games = games
        from datetime import datetime, timezone
        at = cutoff_utc or now_utc or datetime.now(timezone.utc).isoformat()
        self.coach_since = coach_since(coach_stints, at)
        self.base_ratings = team_ratings(games, cutoff_utc, prior=season_ratings(prev_games or [], p),
                                         now_utc=now_utc, p=p, coach=self.coach_since)
        self.ratings = dict(self.base_ratings)
        self.team_absent: dict[str, float] = {}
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

    def recent_pir(self, pid: str) -> float:
        """Vidutinis PIR paskutinėse komandos rungtynėse (tik jei žaidėjas – rotacijoje)."""
        team = self.team_of_last.get(pid)
        codes = set(self.last_codes.get(team, []))
        v = [r["pir"] for r in self.hist.get(pid, []) if r["code"] in codes]
        return sum(v) / len(v) if v else 0.0

    def apply_absences(self, status_of: dict[str, str]) -> dict[str, float]:
        """Sumažina komandų jėgą pagal nežaidžiančius rotacijos žaidėjus.

        status_of: žaidėjo id -> traumos statusas. Grąžina komanda -> prarastas PIR."""
        lost: dict[str, float] = defaultdict(float)
        for pid, st in status_of.items():
            pr = self.p["absence_prob"].get(st, 0.0)
            team = self.team_of_last.get(pid)
            if pr <= 0 or not team or self.rot.get(pid, 0) < 0.6:
                continue
            recent = self.hist.get(pid, [])[-self.p["rotation_n"]:]
            if not recent or sum(r["min"] for r in recent) / len(recent) < 12:
                continue
            lost[team] += pr * max(self.recent_pir(pid), 0.0)
        self.team_absent = {t: round(v, 1) for t, v in lost.items()}
        k = self.p["team_absence_k"]
        self.ratings = {t: v - k * lost.get(t, 0.0) for t, v in self.base_ratings.items()}
        return self.team_absent

    def project(self, pid: str, team: str, rnd: int, injury: str = "healthy",
                fixtures: dict | None = None) -> dict:
        p = self.p
        fx = (fixtures or fixtures_by_team(self.games, rnd)).get(team, [])
        b = player_base(self.hist.get(pid, []), self.prior.get(pid), p, since=self.coach_since.get(team))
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
