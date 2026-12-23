"""On/Off statistika iš rungtynių eigos (play-by-play): kaip komandai sekasi, kai žaidėjas aikštėje ir kai ne.

Kiekvienam įvykiui (metimas, bauda, atkovotas, klaida) žinome abiejų komandų penketus aikštėje. Sumuojame:
taškus, metimus, baudas, atkovotus, klaidas ir laiką – atskirai „žaidėjas aikštėje“ ir visai komandai.
  valdymai  = FGA + 0.44·FTA − ORB + TOV
  ORtg      = 100 · taškai / savi valdymai;  DRtg = 100 · praleisti / varžovų valdymai
  POSS%     = komandos valdymų dalis, kai žaidėjas aikštėje (iš rungtynių, kuriose jis žaidė)
  REB%      = komandos atkovoti / visi atkovoti, kai žaidėjas aikštėje
  DIFF      = rodiklis aikštėje − rodiklis, kai žaidėjas ant suolo (tose pačiose rungtynėse)
"""
from __future__ import annotations

from collections import defaultdict

QUARTERS = ("FirstQuarter", "SecondQuarter", "ThirdQuarter", "ForthQuarter", "ExtraTime")
FIELDS = ("pts", "fga", "fta", "oreb", "dreb", "tov", "fga3", "fgm2", "fga2", "fgm3")
# PLAYTYPE -> (laukas, kiekis) komandai, kuri atliko veiksmą
EVENTS = {
    "2FGM": [("pts", 2), ("fga", 1), ("fga2", 1), ("fgm2", 1)], "2FGA": [("fga", 1), ("fga2", 1)],
    "3FGM": [("pts", 3), ("fga", 1), ("fga3", 1), ("fgm3", 1)], "3FGA": [("fga", 1), ("fga3", 1)],
    "FTM": [("pts", 1), ("fta", 1)], "FTA": [("fta", 1)],
    "O": [("oreb", 1)], "D": [("dreb", 1)], "TO": [("tov", 1)],
}


def _sec(q: int, marker: str, qlen: float) -> float | None:
    """Sekundės nuo rungtynių pradžios."""
    if not marker or ":" not in marker:
        return None
    m, s = marker.split(":")[:2]
    left = int(m) * 60 + int(s)
    start = 4 * 600 + (q - 4) * 300 if q >= 4 else q * 600
    return start + (qlen - left)


def _pid(v) -> str:
    return str(v or "").strip().lstrip("P")


def game_onoff(pbp: dict, starters: dict[str, set[str]]) -> dict:
    """Vienų rungtynių sumos: {"teams": {kom: {...}}, "on": {žaid: {"team", "sec", "f": {...}, "o": {...}}}}.

    f – komandos veiksmai, o – varžovų veiksmai, kol žaidėjas aikštėje.
    """
    a, b = pbp.get("CodeTeamA", "").strip(), pbp.get("CodeTeamB", "").strip()
    opp = {a: b, b: a}
    on = {t: set(starters.get(t, set())) for t in (a, b)}
    tot = {t: defaultdict(float) for t in (a, b)}
    pl: dict[str, dict] = {}
    entered: dict[str, float] = {}
    team_of: dict[str, str] = {}

    def ensure(pid: str, team: str) -> dict:
        team_of[pid] = team
        if pid not in pl:
            pl[pid] = {"team": team, "sec": 0.0, "f": defaultdict(float), "o": defaultdict(float)}
        return pl[pid]

    for t in (a, b):
        for p in on[t]:
            ensure(p, t)
            entered[p] = 0.0
    now = 0.0
    events = []
    for qi, qn in enumerate(QUARTERS):
        evs = list(pbp.get(qn) or [])
        # Tuo pačiu laiku vykę keitimai ir baudos: baudos priskiriamos penketui, buvusiam aikštėje pražangos metu,
        # todėl keitimus perkeliame į tos laiko akimirkos pabaigą (kaip įprasta On/Off skaičiavimuose).
        i = 0
        while i < len(evs):
            j = i
            mt = (evs[i].get("MARKERTIME") or "").strip()
            while j + 1 < len(evs) and (evs[j + 1].get("MARKERTIME") or "").strip() == mt:
                j += 1
            grp = evs[i:j + 1]
            if any((x.get("PLAYTYPE") or "").strip() in ("FTM", "FTA") for x in grp):
                subs = [x for x in grp if (x.get("PLAYTYPE") or "").strip() in ("IN", "OUT")]
                rest = [x for x in grp if (x.get("PLAYTYPE") or "").strip() not in ("IN", "OUT")]
                grp = rest + subs
            events.extend((qi, x) for x in grp)
            i = j + 1
    for qi, e in events:
        qlen = 600.0 if qi < 4 else 300.0
        s = _sec(qi, (e.get("MARKERTIME") or "").strip(), qlen)
        if s is not None:
            now = max(now, s)
        typ = (e.get("PLAYTYPE") or "").strip()
        team = (e.get("CODETEAM") or "").strip()
        pid = _pid(e.get("PLAYER_ID"))
        if typ == "IN" and team in on and pid:
            ensure(pid, team)
            on[team].add(pid)
            entered[pid] = now
            continue
        if typ == "OUT" and team in on and pid:
            if pid in on[team]:
                on[team].discard(pid)
                pl[pid]["sec"] += now - entered.pop(pid, now)
            continue
        if typ not in EVENTS or team not in on:
            continue
        for k, v in EVENTS[typ]:
            tot[team][k] += v
            for p in on[team]:
                pl[p]["f"][k] += v
            for p in on[opp[team]]:
                pl[p]["o"][k] += v
    end = max(now, 2400.0)
    for t in (a, b):
        for p in list(on[t]):
            pl[p]["sec"] += end - entered.pop(p, end)
    return {"teams": {t: dict(v) for t, v in tot.items()},
            "on": {p: {"team": v["team"], "sec": round(v["sec"], 1), "f": dict(v["f"]), "o": dict(v["o"])}
                   for p, v in pl.items()},
            "sec": end}


def _poss(d: dict) -> float:
    return d.get("fga", 0) + 0.44 * d.get("fta", 0) - d.get("oreb", 0) + d.get("tov", 0)


def _rate(a: float, b: float, n: int = 1) -> float | None:
    return round(100 * a / b, n) if b else None


def season_onoff(games: dict[str, dict]) -> list[dict]:
    """Sezono On/Off kiekvienam žaidėjui (iš game_onoff rezultatų, raktas – rungtynių kodas)."""
    acc: dict[str, dict] = {}
    for g in games.values():
        teams = g["teams"]
        for pid, v in g["on"].items():
            if v["sec"] <= 0:
                continue
            t = v["team"]
            o = next((x for x in teams if x != t), None)
            if o is None:
                continue
            a = acc.setdefault(pid, {"team": t, "gp": 0, "sec": 0.0, "on_f": defaultdict(float),
                                     "on_o": defaultdict(float), "tm_f": defaultdict(float), "tm_o": defaultdict(float)})
            a["team"] = t
            a["gp"] += 1
            a["sec"] += v["sec"]
            for k, x in v["f"].items():
                a["on_f"][k] += x
            for k, x in v["o"].items():
                a["on_o"][k] += x
            for k, x in teams[t].items():
                a["tm_f"][k] += x
            for k, x in teams[o].items():
                a["tm_o"][k] += x
    out = []
    for pid, a in acc.items():
        on_f, on_o, tm_f, tm_o = a["on_f"], a["on_o"], a["tm_f"], a["tm_o"]
        off_f = {k: tm_f.get(k, 0) - on_f.get(k, 0) for k in FIELDS}
        off_o = {k: tm_o.get(k, 0) - on_o.get(k, 0) for k in FIELDS}
        p_on, op_on = _poss(on_f), _poss(on_o)
        p_off, op_off = _poss(off_f), _poss(off_o)
        ortg, drtg = _rate(on_f["pts"], p_on), _rate(on_o["pts"], op_on)
        ortg_off, drtg_off = _rate(off_f["pts"], p_off), _rate(off_o["pts"], op_off)
        nrtg = None if ortg is None or drtg is None else round(ortg - drtg, 1)
        nrtg_off = None if ortg_off is None or drtg_off is None else round(ortg_off - drtg_off, 1)
        reb_on = _rate(on_f["oreb"] + on_f["dreb"], on_f["oreb"] + on_f["dreb"] + on_o["oreb"] + on_o["dreb"])
        reb_off = _rate(off_f["oreb"] + off_f["dreb"], off_f["oreb"] + off_f["dreb"] + off_o["oreb"] + off_o["dreb"])
        d = lambda x, y: None if x is None or y is None else round(x - y, 1)  # noqa: E731
        out.append({
            "id": pid, "team": a["team"], "gp": a["gp"], "min": round(a["sec"] / 60 / a["gp"], 2),
            "ortg": ortg, "ortg_diff": d(ortg, ortg_off), "drtg": drtg, "drtg_diff": d(drtg, drtg_off),
            "nrtg": nrtg, "nrtg_diff": d(nrtg, nrtg_off),
            "poss": round(p_on), "poss_pct": _rate(p_on, _poss(tm_f), 0),
            "pts": int(on_f["pts"]), "pts_a": int(on_o["pts"]), "pm": int(on_f["pts"] - on_o["pts"]),
            "reb_pct": reb_on, "reb_diff": d(reb_on, reb_off),
            "orb_pct": _rate(on_f["oreb"], on_f["oreb"] + on_o["dreb"]),
            "drb_pct": _rate(on_f["dreb"], on_f["dreb"] + on_o["oreb"]),
            "ts_pct": _rate(on_f["pts"], 2 * (on_f["fga"] + 0.44 * on_f["fta"])),
            "opp_ts_pct": _rate(on_o["pts"], 2 * (on_o["fga"] + 0.44 * on_o["fta"])),
            "tov_pct": _rate(on_f["tov"], p_on), "opp_tov_pct": _rate(on_o["tov"], op_on),
            "fg3_pct": _rate(on_f["fgm3"], on_f["fga3"]), "opp_fg3_pct": _rate(on_o["fgm3"], on_o["fga3"]),
        })
    return out
