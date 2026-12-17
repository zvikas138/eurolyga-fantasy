"""Tikro tikslumo sekimas.

1) snapshot(): kol turo terminas nepraėjęs, kiekvienas paleidimas perrašo data/history/pred_R{turas}.json
   (paskutinė versija prieš terminą lieka "užšaldyta").
2) evaluate(): sužaistiems turams palygina užšaldytas prognozes su realiais fantasy taškais:
   modelio ir paprasto vidurkio paklaida, kiek top-20 atspėta, kiek būtų surinkusi siūlyta
   ideali komanda ir kiek – geriausia įmanoma komanda žinant rezultatus.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone

from .backtest import _metrics
from .collect import now_iso, read_json, write_json
from .optimizer import optimize_squad
from .settings import DATA

HIST = DATA / "history"


def snapshot(schedule: dict, players: list[dict], optimizer: dict, now: datetime | None = None) -> str | None:
    nxt, deadline = schedule.get("next_round"), schedule.get("deadline")
    if nxt is None or not deadline:
        return None
    now = now or datetime.now(timezone.utc)
    if now >= datetime.fromisoformat(deadline.replace("Z", "+00:00")):
        return None
    doc = {
        "round": nxt, "saved_at": now.replace(microsecond=0).isoformat(), "deadline": deadline,
        # id -> [prognozė, sezono vidurkis tuo metu, kaina, pozicijos, komanda]
        "players": {p["id"]: [p.get("proj", 0), p.get("fp", 0), p.get("price"), p["pos"], p["team"]]
                    for p in players},
        "ideal": optimizer.get("ideal"),
        # rungtynių kodas -> [šeimininkų pergalės tikimybė, tikėtinas skirtumas]
        "games": {str(g["code"]): [g["pred"]["p_home"], g["pred"]["margin"]]
                  for r in schedule.get("rounds", []) if r["round"] == nxt
                  for g in r["games"] if g.get("pred")},
    }
    path = HIST / f"pred_R{nxt}.json"
    write_json(path, doc, compact=True)
    return str(path)


def _lineup_actual(sol: dict, actual: dict[str, float], rules: dict) -> float:
    m = rules["multipliers"]
    mult = {"captain": m["captain"], "starter": m["starter"], "sixth": m["sixth_man"], "bench": m["bench"]}
    tot = sum(actual.get(p["id"], 0.0) * mult[p["role"]] for p in sol["players"])
    return round(tot + actual.get(sol["coach"], 0.0) * m["coach"], 1)


def win_record(snap: dict, games: list[dict]) -> dict | None:
    """Kiek užšaldytų rungtynių baigčių prognozių pasitvirtino."""
    preds = snap.get("games") or {}
    res = [(preds[str(g["code"])][0] >= 0.5) == (g["home_score"] > g["away_score"])
           for g in games if g["round"] == snap["round"] and g["played"] and g["home_score"] is not None
           and str(g["code"]) in preds]
    return {"n": len(res), "correct": sum(res)} if res else None


def attach_frozen_game_preds(schedule: dict) -> None:
    """Sužaistoms rungtynėms prideda prieš terminą užšaldytą prognozę (kad matytųsi, ar atspėta)."""
    if not HIST.exists():
        return
    for r in schedule["rounds"]:
        f = HIST / f"pred_R{r['round']}.json"
        if not r["started"] or not f.exists():
            continue
        preds = json.loads(f.read_text(encoding="utf-8")).get("games") or {}
        for g in r["games"]:
            pr = preds.get(str(g["code"]))
            if g["played"] and pr:
                g["pred"] = {"p_home": pr[0], "margin": pr[1], "frozen": True}


def evaluate_round(snap: dict, rows: list[dict], coach_rows: list[dict], rules: dict, top_n: int = 20) -> dict | None:
    rnd = snap["round"]
    played = {}
    actual: dict[str, float] = defaultdict(float)
    for r in rows:
        if r["round"] == rnd:
            actual[r["id"]] += r["fp"]
            if r["min"] > 0:
                played[r["id"]] = True
    for r in coach_rows:
        if r["round"] == rnd:
            actual[r["id"]] += r["fp"]
    if not played:
        return None
    ids = [i for i in played if i in snap["players"]]
    pred = [snap["players"][i][0] for i in ids]
    base = [snap["players"][i][1] for i in ids]
    act = [actual[i] for i in ids]
    top_act = set(sorted(ids, key=lambda i: -actual[i])[:top_n])
    top_pred = set(sorted(ids, key=lambda i: -snap["players"][i][0])[:top_n])
    top_base = set(sorted(ids, key=lambda i: -snap["players"][i][1])[:top_n])
    out = {
        "round": rnd, "saved_at": snap["saved_at"],
        "model": _metrics(pred, act), "baseline": _metrics(base, act),
        "top20_model": round(len(top_act & top_pred) / top_n, 2),
        "top20_baseline": round(len(top_act & top_base) / top_n, 2),
    }
    if snap.get("ideal"):
        out["ideal_pred"] = snap["ideal"]["points"]
        out["ideal_actual"] = _lineup_actual(snap["ideal"], actual, rules)
        pool = [{"id": i, "name": i, "team": v[4] if len(v) > 4 else "", "pos": v[3], "price": v[2],
                 "act": actual.get(i, 0.0)} for i, v in snap["players"].items() if v[2] is not None]
        # „Lubos“ palyginimui: geriausia įmanoma komanda, žinant rezultatus (tos pačios taisyklės).
        best = optimize_squad(pool, rules, points_key="act", time_limit=30)
        out["hindsight_best"] = best["points"] if best else None
        if best:
            out["hindsight_captain"] = best["captain"]
    return out


def evaluate(rows: list[dict], coach_rows: list[dict], games: list[dict], rules: dict) -> dict:
    done_rounds = defaultdict(lambda: [0, 0])
    for g in games:
        done_rounds[g["round"]][0] += 1
        done_rounds[g["round"]][1] += int(g["played"])
    prev = read_json(DATA / "tracking.json", {"rounds": []})
    cached = {r["round"]: r for r in prev.get("rounds", [])}
    out = []
    for f in sorted(HIST.glob("pred_R*.json")) if HIST.exists() else []:
        snap = json.loads(f.read_text(encoding="utf-8"))
        rnd = snap["round"]
        total, played = done_rounds.get(rnd, (0, 0))
        if not total or played < total:
            continue
        if rnd in cached and cached[rnd].get("saved_at") == snap["saved_at"]:
            ev = cached[rnd]                 # jau įvertinta – neperskaičiuojame
        else:
            ev = evaluate_round(snap, rows, coach_rows, rules)
        if ev:
            ev["win"] = win_record(snap, games)
            out.append(ev)
    out.sort(key=lambda r: r["round"])
    summary = {}
    if out:
        n = len(out)
        summary = {
            "rounds": n,
            "model_mae": round(sum(r["model"]["mae"] for r in out) / n, 2),
            "baseline_mae": round(sum(r["baseline"]["mae"] for r in out) / n, 2),
            "top20_model": round(sum(r["top20_model"] for r in out) / n, 2),
            "top20_baseline": round(sum(r["top20_baseline"] for r in out) / n, 2),
        }
        wins = [r["win"] for r in out if r.get("win")]
        if wins:
            summary["win_n"] = sum(w["n"] for w in wins)
            summary["win_correct"] = sum(w["correct"] for w in wins)
    doc = {"updated": now_iso(), "summary": summary, "rounds": out}
    write_json(DATA / "tracking.json", doc)
    return doc
