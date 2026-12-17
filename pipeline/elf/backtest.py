"""Backtest: prognozuojame kiekvieną praėjusį turą naudodami TIK ankstesnius duomenis
ir lyginame su tikrais fantasy taškais. Palyginimui – paprastas sezono vidurkis.

Pastaba: istorinių traumų ataskaitų neturime, todėl vertinami tik žaidę žaidėjai (min > 0).
"""
from __future__ import annotations

import itertools
import math
from collections import defaultdict
from statistics import mean

from .model import PARAMS, Context, fixtures_by_team


def _corr(a: list[float], b: list[float]) -> float:
    if len(a) < 3:
        return float("nan")
    ma, mb = mean(a), mean(b)
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return num / den if den else float("nan")


def _metrics(pred: list[float], act: list[float]) -> dict:
    n = len(pred)
    if not n:
        return {"n": 0}
    err = [p - a for p, a in zip(pred, act)]
    return {"n": n, "mae": round(sum(abs(e) for e in err) / n, 2),
            "rmse": round(math.sqrt(sum(e * e for e in err) / n), 2),
            "bias": round(sum(err) / n, 2), "corr": round(_corr(pred, act), 3)}


def round_starts(games: list[dict]) -> dict[int, str]:
    st: dict[int, str] = {}
    for g in games:
        if g["utc"] and (g["round"] not in st or g["utc"] < st[g["round"]]):
            st[g["round"]] = g["utc"]
    return st


def run_season(rows, games, prev_rows, pos_of, first_round=5, params_grid=None, top_n=20):
    """Grąžina metrikas modeliui ir baziniam sezono vidurkiui (+ kiekvieno parametrų rinkinio)."""
    starts = round_starts(games)
    played_rounds = sorted({r["round"] for r in rows})
    variants = params_grid or [PARAMS]
    preds = defaultdict(list)          # variant idx -> list
    base_pred, actual = [], []
    per_round = []
    top_hits_model, top_hits_base = [], []
    for rnd in played_rounds:
        if rnd < first_round or rnd not in starts:
            continue
        ctx = Context(rows, games, prev_rows, pos_of, cutoff_utc=starts[rnd])
        fx = fixtures_by_team(games, rnd)
        actual_rows = [r for r in rows if r["round"] == rnd and r["min"] > 0]
        if not actual_rows:
            continue
        r_pred, r_base, r_act = [], [], []
        for r in actual_rows:
            hist = ctx.hist.get(r["id"], [])
            b = mean(x["fp"] for x in hist) if hist else ctx.prior.get(r["id"], PARAMS["default_prior"])
            for i, v in enumerate(variants):
                ctx.p = v
                preds[i].append(ctx.project(r["id"], r["team"], rnd, fixtures=fx)["proj"])
            r_pred.append(preds[0][-1])
            r_base.append(b)
            r_act.append(r["fp"])
        base_pred += r_base
        actual += r_act
        # Kiek iš prognozuotų top-N iš tikrųjų pateko į turo top-N?
        top_act = set(sorted(range(len(r_act)), key=lambda i: -r_act[i])[:top_n])
        top_hits_model.append(len(top_act & set(sorted(range(len(r_pred)), key=lambda i: -r_pred[i])[:top_n])) / top_n)
        top_hits_base.append(len(top_act & set(sorted(range(len(r_base)), key=lambda i: -r_base[i])[:top_n])) / top_n)
        per_round.append({"round": rnd, **_metrics(r_pred, r_act),
                          "base_mae": _metrics(r_base, r_act)["mae"]})
    res = {
        "model": {**_metrics(preds[0], actual), "top20_hit": round(mean(top_hits_model), 3) if top_hits_model else None},
        "baseline_season_avg": {**_metrics(base_pred, actual),
                                "top20_hit": round(mean(top_hits_base), 3) if top_hits_base else None},
        "per_round": per_round,
    }
    if params_grid:
        res["grid"] = [{"params": {k: variants[i][k] for k in ("form_share", "minutes_exp", "prior_games")},
                        **_metrics(preds[i], actual)} for i in range(len(variants))]
    return res


def default_grid() -> list[dict]:
    grid = []
    for fs, me, pg in itertools.product([0.3, 0.5, 0.7], [0.0, 0.5, 1.0], [2.0, 3.0, 5.0]):
        grid.append({**PARAMS, "form_share": fs, "minutes_exp": me, "prior_games": pg})
    # Pirmas – dabartiniai parametrai.
    return [PARAMS] + grid


def eval_absences(rows, games, prev_rows, pos_of, alphas=(0.0, 0.25, 0.5, 0.75, 1.0),
                  first_round=5, rot_min=0.6):
    """Įvertina absence_boosts: laikome, kad iš anksto žinojome, kurie reguliarūs žaidėjai
    (žaidė ≥ rot_min paskutinių komandos rungtynių) nežais. Lyginame MAE su įvairiais alpha –
    visiems žaidusiems ir tik tiems, kuriems boost'as pritaikytas."""
    from .model import absence_boosts
    starts = round_starts(games)
    res = {a: {"pred": [], "act": [], "aff_pred": [], "aff_act": []} for a in alphas}
    n_absent = 0
    for rnd in sorted({r["round"] for r in rows}):
        if rnd < first_round or rnd not in starts:
            continue
        ctx = Context(rows, games, prev_rows, pos_of, cutoff_utc=starts[rnd])
        fx = fixtures_by_team(games, rnd)
        actual = {r["id"]: r for r in rows if r["round"] == rnd and r["min"] > 0}
        by_team: dict[str, list[dict]] = defaultdict(list)
        for pid, team in ctx.team_of_last.items():
            if team not in fx or ctx.rot.get(pid, 0) <= 0:
                continue
            played = pid in actual and actual[pid]["team"] == team
            absent = 0.0 if played else (1.0 if ctx.rot[pid] >= rot_min else None)
            if absent is None:
                continue  # retai žaidžiantis – neaišku, ar "traumuotas"
            pr = ctx.project(pid, team, rnd, fixtures=fx)["proj"]
            by_team[team].append({"id": pid, "pos": pos_of.get(pid, "F"), "base": pr,
                                  "rot": ctx.rot[pid], "absent": absent})
        for team, tp in by_team.items():
            n_absent += sum(1 for t in tp if t["absent"] >= 1)
            for a in alphas:
                boosts = absence_boosts(tp, a, ctx.p["absence_same_pos_w"])
                for t in tp:
                    if t["absent"] >= 1 or t["id"] not in actual:
                        continue
                    b = sum(v for _, v in boosts.get(t["id"], []))
                    res[a]["pred"].append(t["base"] + b)
                    res[a]["act"].append(actual[t["id"]]["fp"])
                    if t["id"] in boosts:
                        res[a]["aff_pred"].append(t["base"] + b)
                        res[a]["aff_act"].append(actual[t["id"]]["fp"])
    return {"absences": n_absent,
            "by_alpha": [{"alpha": a, "all": _metrics(v["pred"], v["act"]),
                          "affected": _metrics(v["aff_pred"], v["aff_act"])} for a, v in res.items()]}
