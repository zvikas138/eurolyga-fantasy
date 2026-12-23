"""Pagrindinis įėjimo taškas: python -m elf.build

Surenka duomenis -> (prognozė) -> (optimizavimas) -> rašo data/*.json, kuriuos skaito PWA.
"""
from __future__ import annotations

import argparse
import logging
from collections import defaultdict
from datetime import datetime, timezone

from . import collect
from .collect import now_iso, write_json
from .model import PARAMS, Context, absence_boosts, expected_margin, fixtures_by_team, reasons, win_prob
from .optimizer import candidate_lists, optimize_squad
from .settings import DATA, SEASON

log = logging.getLogger("elf")


def iso_week(utc: str | None) -> str:
    if not utc:
        return ""
    d = datetime.fromisoformat(utc.replace("Z", "+00:00"))
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}"


def build_schedule(games: list[dict]) -> dict:
    """Turai, artimiausias turas, terminas, dvigubos savaitės."""
    rounds: dict[int, list[dict]] = defaultdict(list)
    for g in games:
        rounds[g["round"]].append(g)
    week_rounds: dict[str, set] = defaultdict(set)
    for r, gs in rounds.items():
        week_rounds[iso_week(min(g["utc"] for g in gs if g["utc"]))].add(r)

    out_rounds = []
    for r in sorted(rounds):
        gs = sorted(rounds[r], key=lambda g: g["utc"] or "")
        start = gs[0]["utc"]
        wk = iso_week(start)
        out_rounds.append({
            "round": r,
            "start": start,
            "end": gs[-1]["utc"],
            "played": all(g["played"] for g in gs),
            "started": any(g["played"] for g in gs),
            "week": wk,
            "double_week": len(week_rounds[wk]) > 1,
            "week_rounds": sorted(week_rounds[wk]),
            "games": [{k: g[k] for k in ("code", "utc", "home", "away", "home_name", "away_name",
                                         "played", "home_score", "away_score")} for g in gs],
        })
    now = datetime.now(timezone.utc).isoformat()
    upcoming = [r for r in out_rounds if not r["played"]]
    # "Kitas turas" – pirmas, kurio pirmos rungtynės dar neprasidėjo (terminas ateityje).
    nxt = next((r for r in upcoming if (r["start"] or "") > now), upcoming[0] if upcoming else None)
    current = next((r for r in upcoming if r["started"] or (r["start"] or "") <= now), None)
    return {
        "season": SEASON,
        "updated": now_iso(),
        "next_round": nxt["round"] if nxt else None,
        "deadline": nxt["start"] if nxt else None,
        "live_round": current["round"] if current and current is not nxt else None,
        "rounds": out_rounds,
    }


def player_summary(rows: list[dict]) -> dict[str, dict]:
    """Sezono suvestinė ir paskutinės rungtynės kiekvienam žaidėjui."""
    by: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        by[r["id"]].append(r)
    out = {}
    for pid, rs in by.items():
        played = [r for r in rs if r["min"] > 0]
        n = len(played) or 1
        out[pid] = {
            "gp": len(played),
            "min": round(sum(r["min"] for r in played) / n, 1),
            "pts": round(sum(r["pts"] for r in played) / n, 1),
            "reb": round(sum(r["reb"] for r in played) / n, 1),
            "ast": round(sum(r["ast"] for r in played) / n, 1),
            "pir": round(sum(r["pir"] for r in played) / n, 1),
            "fp": round(sum(r["fp"] for r in played) / n, 1),
            "log": [{"r": r["round"], "opp": r["opp"], "h": r["home"], "w": r["won"],
                     "min": r["min"], "pir": r["pir"], "fp": r["fp"]} for r in rs[-15:]],
        }
    return out


def build_players(d: dict) -> list[dict]:
    summ = player_summary(d["rows"])
    inj_by = {i["player_id"]: i for i in d["injuries"] if i.get("player_id")}
    out = []
    for p in d["players"]:
        pr = d["prices"].get(p["id"], {})
        s = summ.get(p["id"], {"gp": 0, "min": 0, "pts": 0, "reb": 0, "ast": 0, "pir": 0, "fp": 0, "log": []})
        inj = inj_by.get(p["id"])
        out.append({
            "id": p["id"], "name": p["name"], "team": p["team"],
            "pos": pr.get("positions") or p.get("pos") or [],
            "price": pr.get("price"), "price_change": pr.get("price_change"),
            "price_src": pr.get("source"),
            "injury": {"status": inj["status"], "label": inj["label"], "note": inj["note"],
                       "until": inj["until"]} if inj else None,
            "img": p.get("img"), "inactive": p.get("inactive", False),
            **{k: s[k] for k in ("gp", "min", "pts", "reb", "ast", "pir", "fp")},
            "log": s["log"],
        })
    for c in d["coaches"]:
        pr = d["prices"].get(c["id"], {})
        crs = [r for r in d["coach_rows"] if r["id"] == c["id"]]
        out.append({
            "id": c["id"], "name": c["name"], "team": c["team"], "pos": ["HC"],
            "price": pr.get("price"), "price_change": None, "price_src": pr.get("source"),
            "injury": None, "img": None, "inactive": False,
            "gp": len(crs), "min": 0, "pts": 0, "reb": 0, "ast": 0, "pir": 0,
            "fp": round(sum(r["fp"] for r in crs) / max(1, len(crs)), 1),
            "log": [{"r": r["round"], "opp": r["opp"], "h": r["home"], "w": r["won"], "min": 0,
                     "pir": r["margin"], "fp": r["fp"]} for r in crs[-15:]],
        })
    estimate_coach_prices(out)
    return out


# Trenerių kainų intervalas 2026-27 (BasketballSphere, po 11 turo). Naudojamas tik įvertinimui,
# kai trenerio kainos nėra data/prices.csv.
COACH_PRICE_RANGE = (4.0, 10.6)


def estimate_coach_prices(players: list[dict]) -> None:
    """Treneriams be kainos – įvertinimas pagal sezono taškų vidurkį (pažymima price_src='įvertinta')."""
    coaches = [p for p in players if p["pos"] == ["HC"]]
    if not coaches:
        return
    lo, hi = COACH_PRICE_RANGE
    fmin = min(c["fp"] for c in coaches)
    fmax = max(c["fp"] for c in coaches)
    for c in coaches:
        if c["price"] is None:
            t = (c["fp"] - fmin) / (fmax - fmin) if fmax > fmin else 0.5
            c["price"] = round(lo + t * (hi - lo), 1)
            c["price_src"] = "įvertinta"


HORIZON_WEIGHTS = [1.0, 0.85, 0.7]  # tolimesni turai – mažesnis svoris (neapibrėžtumas, dar bus mainų)


def build_optimizer(players: list[dict], schedule: dict, rules: dict) -> dict:
    """Ideali komanda kitam turui ir keliems turams į priekį (svertinė suma)."""
    nxt = schedule["next_round"]
    out = {"updated": now_iso(), "round": nxt, "ideal": None, "ideal_h": None,
           "horizon_weights": HORIZON_WEIGHTS, "candidates": candidate_lists(players)}
    pool = [p for p in players if p.get("price") is not None]
    if nxt is None or not pool:
        return out
    out["ideal"] = optimize_squad(pool, rules, points_key="proj")
    rounds = sorted({r for p in pool for r in (p.get("proj_h") or {})}, key=int)[:len(HORIZON_WEIGHTS)]
    if len(rounds) > 1:
        for p in pool:
            p["_h"] = sum(w * (p.get("proj_h") or {}).get(r, 0) for w, r in zip(HORIZON_WEIGHTS, rounds))
        sol = optimize_squad(pool, rules, points_key="_h")
        out["ideal_h"] = {"rounds": [int(r) for r in rounds], **sol} if sol else None
        for p in pool:
            p.pop("_h", None)
    return out


def run_backtests(d: dict, players: list[dict]) -> dict:
    from . import backtest
    pos_of = {p["id"]: p["pos"][0] for p in players if p["pos"] and p["pos"][0] != "HC"}
    res = {"updated": now_iso(), "note": "Vertinami tik žaidę žaidėjai (min>0); istorinių traumų duomenų nėra."}
    if d["prev_rows"]:
        res["prev_season"] = backtest.run_season(d["prev_rows"], d["prev_games"], [], pos_of,
                                                 coach_stints=d.get("prev_coach_stints"),
                                                 params_grid=backtest.default_grid())
    res["season"] = backtest.run_season(d["rows"], d["games"], d["prev_rows"], pos_of,
                                        prev_games=d.get("prev_games"), coach_stints=d.get("coach_stints"))
    # Rungtynių laimėtojų prognozė (naudojama +10 % bonusui ir trenerio taškams).
    res["win"] = {"season": backtest.run_win_season(d["rows"], d["games"], d["prev_rows"], pos_of,
                                                    prev_games=d.get("prev_games"),
                                                    coach_stints=d.get("coach_stints"))}
    if d["prev_rows"]:
        res["win"]["prev_season"] = backtest.run_win_season(d["prev_rows"], d["prev_games"], [], pos_of,
                                                            coach_stints=d.get("prev_coach_stints"))
    return res


HORIZON = 3  # kiek turų į priekį prognozuojama (mainų planavimui)


def add_projections(players: list[dict], d: dict, schedule: dict) -> dict:
    """Prideda kiekvienam žaidėjui prognozę kitam turui (ir HORIZON turų į priekį)."""
    nxt = schedule["next_round"]
    if nxt is None:
        return {}
    rounds = [r["round"] for r in schedule["rounds"] if r["round"] >= nxt][:HORIZON]
    dbl = {r["round"]: r["double_week"] for r in schedule["rounds"]}
    pos_of = {p["id"]: (p["pos"] or ["F"])[0] for p in players if p["pos"] and p["pos"][0] != "HC"}
    ctx = Context(d["rows"], d["games"], d["prev_rows"], pos_of, prev_games=d.get("prev_games"),
                  now_utc=now_iso(), coach_stints=d.get("coach_stints"))
    # Komandų jėga sumažinama pagal traumų sąraše esančius rotacijos žaidėjus.
    ctx.apply_absences({p["id"]: (p.get("injury") or {}).get("status", "healthy")
                        for p in players if p["pos"] != ["HC"]})
    fx = {r: fixtures_by_team(d["games"], r) for r in rounds}
    d["_ctx"] = ctx
    # Rungtynių baigčių prognozė (tvarkaraščiui): šeimininkų pergalės tikimybė ir tikėtinas skirtumas.
    for rd in schedule["rounds"]:
        for g in rd["games"]:
            if not g["played"]:
                g["pred"] = {"p_home": round(win_prob(g["home"], g["away"], True, ctx.ratings, ctx.p), 3),
                             "margin": round(expected_margin(g["home"], g["away"], True, ctx.ratings, ctx.p), 1)}
    for p in players:
        inj = (p.get("injury") or {}).get("status", "healthy")
        per_round = {}
        detail = None
        for r in rounds:
            if p["pos"] == ["HC"]:
                pr = ctx.project_coach(p["team"], r, fx[r], d["rules"])
            else:
                pr = ctx.project(p["id"], p["team"], r, "healthy", fx[r])
            per_round[str(r)] = pr["proj"]
            if r == nxt:
                detail = pr
        p["proj_fit"] = per_round            # jei sveikas, be draugų traumų įtakos
        p["rot"] = round(ctx.rot.get(p["id"], 0.0), 2)
        p["_detail"] = detail

    # Komandos draugų traumos: prarasta produkcija perskirstoma likusiems (žr. model.absence_boosts).
    names = {p["id"]: p["name"] for p in players}
    boosts: dict[str, dict[str, list]] = defaultdict(dict)   # id -> {round: [(from, pts)]}
    by_team: dict[str, list[dict]] = defaultdict(list)
    for p in players:
        if p["pos"] != ["HC"]:
            by_team[p["team"]].append(p)
    for team, tps in by_team.items():
        for r in rounds:
            tp = [{"id": p["id"], "pos": (p["pos"] or ["F"])[0], "base": p["proj_fit"].get(str(r), 0),
                   "rot": p["rot"], "absent": PARAMS["absence_prob"].get((p.get("injury") or {}).get("status", "healthy"), 0)}
                  for p in tps]
            for pid, lst in absence_boosts(tp, PARAMS["absence_alpha"], PARAMS["absence_same_pos_w"]).items():
                boosts[pid][str(r)] = lst

    for p in players:
        detail = p.pop("_detail")
        inj = (p.get("injury") or {}).get("status", "healthy")
        f = PARAMS["injury_factor"].get(inj, 1.0)
        b = {r: sum(v for _, v in lst) for r, lst in boosts.get(p["id"], {}).items()}
        p["proj"] = round((p["proj_fit"].get(str(nxt), 0) + b.get(str(nxt), 0)) * f, 1)
        p["proj_h"] = {r: round((v + b.get(r, 0)) * f, 1) for r, v in p["proj_fit"].items()}
        p["std"] = round(detail.get("std", 6.0), 1) if detail else 6.0
        p["next"] = detail["games"] if detail else []
        if detail and p["pos"] != ["HC"]:
            p["form"] = detail.get("form")
            p["min_recent"] = detail.get("min_recent")
        p["value"] = round(p["proj"] / p["price"], 2) if p.get("price") else None
        p["why"] = reasons(detail or {"games": [], "pos": None, "proj": 0}, p.get("injury"), p.get("price"),
                           dbl.get(nxt, False))
        if p["pos"] == ["HC"] and p["team"] in ctx.coach_since:
            p["why"].insert(0, f"Komandoje naujas treneris (nuo {ctx.coach_since[p['team']][5:10].replace('-', '.')}): "
                               "komandos jėga vertinama daugiausia pagal rungtynes su juo.")
        nb = boosts.get(p["id"], {}).get(str(nxt), [])
        big = sorted([x for x in nb if x[1] >= 0.5], key=lambda x: -x[1])[:2]
        for src, v in big:
            p["why"].insert(0, f"Komandos draugas {short(names.get(src, src))} nežais/abejotinas: +{v:.1f} tšk.")
    add_live_projections(players, d, schedule, ctx)
    return {"next_round": nxt, "rounds": rounds,
            "injury_factor": PARAMS["injury_factor"],
            "absence": {"alpha": PARAMS["absence_alpha"], "same_pos_w": PARAMS["absence_same_pos_w"],
                        "prob": PARAMS["absence_prob"]},
            "params": {k: v for k, v in PARAMS.items() if not isinstance(v, (dict, tuple))}}


def add_live_projections(players: list[dict], d: dict, schedule: dict, ctx: Context) -> None:
    """Vykstantis turas: prognozė dar nesužaistoms rungtynėms (kapitono perkėlimo patarimui)."""
    live = schedule.get("live_round")
    if not live:
        return
    left = {g["code"] for g in d["games"] if g["round"] == live and not g["played"]}
    fx = {t: [f for f in lst if f["code"] in left] for t, lst in fixtures_by_team(d["games"], live).items()}
    fx = {t: v for t, v in fx.items() if v}
    for p in players:
        if p["team"] not in fx:
            continue
        if p["pos"] == ["HC"]:
            pr = ctx.project_coach(p["team"], live, fx, d["rules"])
            f = 1.0
        else:
            pr = ctx.project(p["id"], p["team"], live, "healthy", fx)
            f = PARAMS["injury_factor"].get((p.get("injury") or {}).get("status", "healthy"), 1.0)
        g = pr["games"][0] if pr["games"] else None
        p["live"] = {"round": live, "proj": round(pr["proj"] * f, 1), "std": round(pr.get("std", 6.0) or 6.0, 1),
                     "utc": g["utc"] if g else None, "opp": g["opp"] if g else None, "home": g["home"] if g else None}


def build_advanced(d: dict, players: list[dict]) -> dict:
    """Išplėstinė statistika (mūsų skaičiavimas) + patikra su basketnews po naujų rungtynių."""
    from . import advanced, verify_stats
    from .collect import read_json
    from .sources import basketnews_stats
    logs = d.get("logs") or {}
    meta = {p["id"]: p for p in players}
    teams = advanced.team_stats(logs)
    last5 = advanced.team_stats(logs, last=5)
    names_by = {c: v[0] for c, v in (d.get("club_names") or {}).items()}
    prows = advanced.player_stats(logs, meta)
    from . import onoff
    orows = onoff.season_onoff(d.get("onoff") or {})
    by_on = {r["id"]: r for r in orows}
    for r in prows:
        o = by_on.get(r["id"])
        if o:
            r["onoff"] = {k: v for k, v in o.items() if k not in ("id", "team")}
            o["name"] = r["name"]
    prev = read_json(DATA / "advanced.json", {}).get("verify") or {}
    n_games = len(logs)
    ver = prev
    need = (not prev or prev.get("our_games") != n_games or not prev.get("in_sync")
            or "onoff" not in prev)
    if need and n_games:
        try:
            bn = basketnews_stats.fetch(int(SEASON[1:]))
            ver = verify_stats.verify(bn, teams, prows, d.get("club_names") or {}, n_games, orows)
            ver["checked_at"] = now_iso()
            log.info("Patikra su basketnews: %s/%s sutampa (%.1f%%), sinchronizuota: %s",
                     ver["ok"], ver["checks"], ver["agree_pct"] or 0, ver["in_sync"])
        except Exception as e:  # noqa: BLE001
            log.warning("Patikra su basketnews nepavyko: %s", e)
            ver = {**prev, "error": str(e)[:200], "error_at": now_iso()}
    # žaidėjo ID -> fantasy kaina / pozicija (rodymui)
    for r in prows:
        p = meta.get(r["id"])
        if p:
            r["price"] = p.get("price")
            r["fpos"] = p.get("pos")
    return {"updated": now_iso(), "games": n_games,
            "teams": {c: {"name": names_by.get(c, c), **v, "last5": last5.get(c, {}).get("all")} for c, v in teams.items()},
            "players": prows, "verify": ver}


def build_matchups(ctx: Context, players: list[dict]) -> dict:
    """Kiekvienai komandai ir pozicijai: kiek fantasy taškų ji leidžia tos pozicijos žaidėjams
    (ir kelinta lygoje), bei pagrindiniai tos pozicijos žaidėjai, kurie jiems priešinsis."""
    pos_of = ctx.pos_of
    per_game: dict[tuple[str, int, str], float] = defaultdict(float)
    for r in ctx.rows:
        ps = pos_of.get(r["id"])
        if ps:
            per_game[(r["opp"], r["code"], ps)] += r["fp"]
    allowed: dict[tuple[str, str], list[float]] = defaultdict(list)
    for (team, _c, ps), v in per_game.items():
        allowed[(team, ps)].append(v)
    by_team: dict[str, list[dict]] = defaultdict(list)
    for p in players:
        if p["pos"] and p["pos"] != ["HC"] and not p.get("inactive"):
            by_team[p["team"]].append(p)
    teams = sorted({t for t, _ in allowed})
    out: dict[str, dict] = {}
    for ps in ("G", "F", "C"):
        league = [v for (t, q), vs in allowed.items() if q == ps for v in vs]
        lg = sum(league) / len(league) if league else 0.0
        order = sorted(teams, key=lambda t: -ctx.opp.get((t, ps), 1.0))
        for rank, t in enumerate(order, 1):
            vs = allowed.get((t, ps), [])
            defs = []
            for p in by_team.get(t, []):
                if ps not in p["pos"] or ctx.rot.get(p["id"], 0) < 0.4:
                    continue
                rec = ctx.hist.get(p["id"], [])[-5:]
                if not rec:
                    continue
                n = len(rec)
                defs.append({"id": p["id"], "name": short(p["name"]), "min": round(sum(r["min"] for r in rec) / n, 1),
                             "reb": round(sum(r["reb"] for r in rec) / n, 1),
                             "stl": round(sum(r["stl"] for r in rec) / n, 1),
                             "blk": round(sum(r["blk"] for r in rec) / n, 1),
                             "pir": round(sum(r["pir"] for r in rec) / n, 1),
                             "inj": (p.get("injury") or {}).get("status")})
            defs.sort(key=lambda x: -x["min"])
            out.setdefault(t, {})[ps] = {
                "factor": round(ctx.opp.get((t, ps), 1.0), 3), "rank": rank, "teams": len(order),
                "allowed": round(sum(vs) / len(vs), 1) if vs else None, "league": round(lg, 1),
                "defenders": defs[:3],
            }
    return out


def _coach_info(d: dict, since: dict[str, str]) -> dict[str, dict]:
    """Komanda -> dabartinis treneris ir (jei keistas) nuo kada."""
    out = {}
    for c in d.get("coaches", []):
        out[c["team"]] = {"name": short(c["name"] or ""), "since": since.get(c["team"])}
    return out


def short(name: str) -> str:
    if "," not in name:
        return name
    last, first = [x.strip() for x in name.split(",", 1)]
    last = " ".join(w if w in {"II", "III", "IV", "JR"} else w.title() for w in last.split())
    return f"{first[:1]}. {last}"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-prev", action="store_true", help="nesiųsti praeito sezono duomenų")
    ap.add_argument("--backtest", action="store_true", help="perskaičiuoti backtest.json")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    d = collect.run(fetch_prev_season=not args.no_prev)
    if not d["games"]:
        log.error("Nėra tvarkaraščio duomenų nei iš API, nei iš podėlio – nieko nerašoma.")
        return 0  # nelaužiam workflow; meta.json jau pažymėtas kaip pasenęs
    schedule = build_schedule(d["games"])
    players = build_players(d)
    model_info = add_projections(players, d, schedule)
    write_json(DATA / "model.json", {"updated": now_iso(), **model_info})
    optimizer = build_optimizer(players, schedule, d["rules"])
    write_json(DATA / "optimizer.json", optimizer)
    from . import tracking
    try:
        tracking.snapshot(schedule, players, optimizer)
        tracking.evaluate(d["rows"], d["coach_rows"], d["games"], d["rules"])
        tracking.attach_frozen_game_preds(schedule)
    except Exception as e:  # noqa: BLE001 – sekimas neturi sustabdyti atnaujinimo
        log.warning("Tikslumo sekimas nepavyko: %s", e)
    write_json(DATA / "schedule.json", schedule)
    if d.get("_ctx"):
        write_json(DATA / "matchups.json", {"updated": now_iso(), "teams": build_matchups(d["_ctx"], players)})
    try:
        from .model import coach_since, season_ratings, team_ratings
        from .standings import build_standings
        since = coach_since(d.get("coach_stints"), now_iso())
        ratings = team_ratings(d["games"], prior=season_ratings(d.get("prev_games") or []), now_utc=now_iso(),
                               coach=since)
        write_json(DATA / "standings.json", {"updated": now_iso(),
                                             **build_standings(d["games"], ratings, coach=_coach_info(d, since))})
    except Exception as e:  # noqa: BLE001 – lentelė neturi sustabdyti atnaujinimo
        log.warning("Lentelės sudaryti nepavyko: %s", e)
    try:
        write_json(DATA / "advanced.json", build_advanced(d, players), compact=True)
    except Exception as e:  # noqa: BLE001 – statistika neturi sustabdyti atnaujinimo
        log.warning("Išplėstinės statistikos sudaryti nepavyko: %s", e)
    if args.backtest:
        write_json(DATA / "backtest.json", run_backtests(d, players))
    write_json(DATA / "players.json", {"updated": now_iso(), "season": SEASON, "players": players},
               compact=True)
    log.info("Žaidėjų: %d, su kaina: %d, traumų: %d, kitas turas: %s (terminas %s)",
             len(players), sum(1 for p in players if p["price"]), len(d["injuries"]),
             schedule["next_round"], schedule["deadline"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
