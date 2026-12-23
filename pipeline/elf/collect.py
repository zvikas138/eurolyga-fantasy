"""1 etapas: duomenų surinkimas.

Kiekvienas šaltinis apgaubtas atskirai: jei jis neveikia, naudojami ankstesni
duomenys iš data/, o meta.json pažymima, kad jie pasenę (stale).
"""
from __future__ import annotations

import json
import logging
import traceback
from datetime import datetime, timezone
from pathlib import Path

from . import names
from .net import SourceError
from .scoring import coach_points, load_rules, player_points
from .settings import CACHE, DATA, PREV_SEASON, SEASON
from .sources import euroleague, injuries, prices

log = logging.getLogger("elf")


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def write_json(path: Path, obj, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if compact:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)


class Meta:
    """Šaltinių būsena: paskutinė sėkmė, klaida, ar duomenys pasenę."""

    def __init__(self):
        self.path = DATA / "meta.json"
        self.data = read_json(self.path, {"sources": {}})
        self.data.setdefault("sources", {})

    def ok(self, name: str, **extra):
        self.data["sources"][name] = {"ok": True, "stale": False, "last_success": now_iso(),
                                      "error": None, **extra}

    def fail(self, name: str, err: Exception):
        prev = self.data["sources"].get(name, {})
        self.data["sources"][name] = {**prev, "ok": False, "stale": True,
                                      "last_attempt": now_iso(), "error": str(err)[:300]}
        log.warning("Šaltinis %s nepavyko: %s", name, err)

    def save(self):
        self.data["generated_at"] = now_iso()
        self.data["season"] = SEASON
        self.data["any_stale"] = any(s.get("stale") for s in self.data["sources"].values())
        write_json(self.path, self.data)


# ---------------------------------------------------------------- schedule

def collect_schedule(meta: Meta, season: str = SEASON, name: str = "schedule") -> list[dict]:
    path = CACHE / f"games_{season}.json"
    try:
        games = euroleague.fetch_games(season)
        if not games:
            raise SourceError("tuščias tvarkaraštis")
        write_json(path, games, compact=True)
        meta.ok(name, games=len(games), played=sum(g["played"] for g in games))
        return games
    except Exception as e:  # noqa: BLE001 – šaltinis neturi lūžti
        meta.fail(name, e)
        return read_json(path, [])


# ---------------------------------------------------------------- box scores

def collect_gamelogs(meta: Meta, games: list[dict], season: str = SEASON,
                     name: str = "boxscores", max_new: int = 120, upgrade: bool = True) -> dict:
    """Atsisiunčia tik naujų sužaistų rungtynių boxscore'us (podėlis data/cache)."""
    path = CACHE / f"gamelogs_{season}.json"
    logs: dict = read_json(path, {})
    # v2: išplėstiniai laukai (metimai, atkovoti, pražangos) ir komandų sumos – senus įrašus atnaujiname.
    todo = [g for g in games if g["played"] and (
        str(g["code"]) not in logs or (upgrade and logs[str(g["code"])].get("v") != 2))]
    todo.sort(key=lambda g: str(g["code"]) in logs)  # pirmiausia naujos rungtynės
    todo = todo[:max_new]
    errors = 0
    for g in todo:
        try:
            rows, coaches, totals = euroleague.fetch_boxscore_full(season, g["code"])
            if rows:
                logs[str(g["code"])] = {"g": {k: g[k] for k in ("code", "round", "utc", "home", "away",
                                                               "home_score", "away_score", "overtime")},
                                        "p": rows, "c": coaches, "t": totals, "v": 2}
        except Exception as e:  # noqa: BLE001
            errors += 1
            log.warning("Boxscore %s/%s: %s", season, g["code"], e)
            if errors >= 3 or "429" in str(e):
                break
    if todo:
        write_json(path, logs, compact=True)
    missing = sum(1 for g in games if g["played"] and str(g["code"]) not in logs)
    if errors:
        meta.fail(name, SourceError(f"{errors} boxscore klaidos, trūksta {missing}"))
    else:
        meta.ok(name, games=len(logs), new=len(todo), missing=missing)
    return logs


# ---------------------------------------------------------------- rosters

def coach_stints(people: list[dict]) -> list[dict]:
    """Vyr. trenerių darbo laikotarpiai sezone (iš clubs/{club}/people)."""
    return [{"name": (p.get("person") or {}).get("name"), "start": p.get("startDate"),
             "end": p.get("endDate"), "active": bool(p.get("active"))}
            for p in people if p.get("typeName") == "Coach"]


def collect_prev_coach_stints(games: list[dict]) -> dict[str, list[dict]]:
    """Praeito sezono trenerių pakeitimai (backtest'ui). Pasibaigęs sezonas nesikeičia – siunčiama kartą."""
    path = CACHE / f"coach_stints_{PREV_SEASON}.json"
    old = read_json(path, None)
    if old:
        return old
    out = {}
    for club in sorted({g["home"] for g in games} | {g["away"] for g in games}):
        try:
            out[club] = coach_stints(euroleague.fetch_clubs_people(PREV_SEASON, club))
        except Exception as e:  # noqa: BLE001
            log.warning("Praeito sezono treneriai %s: %s", club, e)
            return out          # nesaugom nepilno – bandysim kitą kartą
    write_json(path, out)
    return out

def collect_rosters(meta: Meta, games: list[dict]) -> dict:
    path = CACHE / f"rosters_{SEASON}.json"
    old = read_json(path, {"players": [], "coaches": []})
    clubs = sorted({g["home"] for g in games} | {g["away"] for g in games})
    players, coaches, failed = [], [], []
    stints: dict[str, list[dict]] = {}
    for club in clubs:
        try:
            people = euroleague.fetch_clubs_people(SEASON, club)
            stints[club] = coach_stints(people)
            for p in people:
                person = p.get("person") or {}
                if not p.get("active"):
                    continue
                if p.get("typeName") == "Player":
                    players.append({"id": str(person.get("code", "")).strip(), "name": person.get("name"),
                                    "team": club, "pos": names_pos(p.get("positionName")),
                                    "img": (p.get("images") or {}).get("headshot"),
                                    "dorsal": p.get("dorsal")})
                elif p.get("typeName") == "Coach":
                    coaches.append({"id": f"HC_{club}", "name": person.get("name"), "team": club})
        except Exception as e:  # noqa: BLE001
            failed.append(club)
            log.warning("Sudėtis %s: %s", club, e)
            players += [x for x in old["players"] if x["team"] == club]
            coaches += [x for x in old["coaches"] if x["team"] == club]
            if club in (old.get("coach_stints") or {}):
                stints[club] = old["coach_stints"][club]
    res = {"players": players, "coaches": coaches, "coach_stints": stints}
    if players:
        write_json(path, res, compact=True)
    if failed:
        meta.fail("rosters", SourceError("nepavyko: " + ",".join(failed)))
    else:
        meta.ok("rosters", players=len(players))
    return res if players else old


def names_pos(position_name: str | None) -> list[str]:
    return prices.parse_positions(position_name or "")


def collect_onoff(meta: Meta, logs: dict, season: str = SEASON, max_new: int = 120) -> dict:
    """Rungtynių eiga -> On/Off sumos (podėlyje saugomos tik sumos, ne visi įvykiai)."""
    from . import onoff
    path = CACHE / f"onoff_{season}.json"
    cache: dict = read_json(path, {})
    todo = [c for c in logs if c not in cache][:max_new]
    errors = 0
    for code in todo:
        try:
            pbp = euroleague.fetch_playbyplay(season, int(code))
            starters: dict[str, set[str]] = {}
            for p in logs[code]["p"]:
                if p.get("st"):
                    starters.setdefault(p["team"], set()).add(p["id"])
            g = onoff.game_onoff(pbp, starters)
            # Patikra: komandų taškai turi sutapti su protokolu, kitaip rungtynių eiga nepilna.
            tot = logs[code].get("t") or {}
            if all(abs(g["teams"].get(t, {}).get("pts", 0) - v.get("pts", 0)) < 0.5 for t, v in tot.items()):
                cache[code] = g
            else:
                log.warning("Rungtynių eiga %s nepilna – praleidžiama", code)
        except Exception as e:  # noqa: BLE001
            errors += 1
            log.warning("Rungtynių eiga %s: %s", code, e)
            if errors >= 3 or "429" in str(e):
                break
    if todo:
        write_json(path, cache, compact=True)
    if errors:
        meta.fail("playbyplay", SourceError(f"{errors} klaidos"))
    else:
        meta.ok("playbyplay", games=len(cache), new=len(todo))
    return cache


# ---------------------------------------------------------------- injuries

def collect_injuries(meta: Meta, players: list[dict], club_names: dict) -> list[dict]:
    path = DATA / "injuries.json"
    try:
        rows = injuries.fetch()
        out = []
        for r in rows:
            team = names.team_code(r["team_name"], club_names)
            m = names.match(r["name"], team, players)
            out.append({**r, "team": team, "player_id": m["id"] if m else None,
                        "source": "basketnews"})
        doc = {"updated": now_iso(), "source": injuries.URL, "items": out}
        write_json(path, doc)
        meta.ok("injuries", items=len(out), unmatched=sum(1 for x in out if not x["player_id"]))
        return out
    except Exception as e:  # noqa: BLE001
        meta.fail("injuries", e)
        return read_json(path, {"items": []}).get("items", [])


# ---------------------------------------------------------------- prices

def collect_prices(meta: Meta, players: list[dict]) -> dict[str, dict]:
    """Grąžina {player_id: {price, positions, price_change, source}}. CSV turi pirmenybę."""
    cache = CACHE / "prices_auto.json"
    result: dict[str, dict] = {}
    auto = []
    try:
        auto = prices.fetch_givemestats()
        write_json(cache, {"updated": now_iso(), "rows": auto}, compact=True)
        meta.ok("prices_auto", rows=len(auto))
    except Exception as e:  # noqa: BLE001
        meta.fail("prices_auto", e)
        auto = read_json(cache, {"rows": []})["rows"]

    unmatched = []
    for r in auto:
        m = names.match(r["name"], r["team"], players)
        if m:
            result[m["id"]] = {k: r.get(k) for k in ("price", "positions", "price_change", "price_3r_ago", "source")}
        else:
            unmatched.append(r["name"])
    try:
        manual = prices.load_csv()
        by_id = {p["id"]: p for p in players}
        for r in manual:
            pid = r["id"] if r["id"] in by_id or r["id"].startswith("HC_") else None
            if not pid and r["name"]:
                m = names.match(r["name"], r["team"] or None, players)
                pid = m["id"] if m else None
            if not pid:
                unmatched.append(r["name"])
                continue
            entry = result.setdefault(pid, {})
            entry.update({"price": r["price"], "source": "csv"})
            if r["positions"]:
                entry["positions"] = r["positions"]
        meta.ok("prices_csv", rows=len(manual))
    except Exception as e:  # noqa: BLE001
        meta.fail("prices_csv", e)
    meta.data["sources"].setdefault("prices_auto", {})["unmatched"] = unmatched[:50]
    return result


# ---------------------------------------------------------------- assemble

def team_results(games: list[dict]) -> dict[tuple[int, str], dict]:
    """(gamecode, team) -> {won, margin, opp, home, round}"""
    out = {}
    for g in games:
        if not g["played"] or g["home_score"] is None:
            continue
        d = (g["home_score"] or 0) - (g["away_score"] or 0)
        out[(g["code"], g["home"])] = {"won": d > 0, "margin": d, "opp": g["away"], "home": True,
                                      "round": g["round"], "utc": g["utc"], "ot": g["overtime"]}
        out[(g["code"], g["away"])] = {"won": d < 0, "margin": -d, "opp": g["home"], "home": False,
                                      "round": g["round"], "utc": g["utc"], "ot": g["overtime"]}
    return out


def build_gamelog_rows(logs: dict, games: list[dict], rules: dict) -> list[dict]:
    """Viena eilutė = žaidėjas rungtynėse, su fantasy taškais."""
    res = team_results(games)
    rows = []
    for code, entry in logs.items():
        for p in entry["p"]:
            tr = res.get((int(code), p["team"]))
            if not tr:
                continue
            rows.append({**p, "code": int(code), "round": tr["round"], "utc": tr["utc"],
                         "opp": tr["opp"], "home": tr["home"], "won": tr["won"],
                         "fp": player_points(p["pir"], tr["won"], rules)})
    rows.sort(key=lambda r: (r["utc"] or "", r["code"]))
    return rows


def coach_rows(games: list[dict], rules: dict) -> list[dict]:
    rows = []
    for (code, team), tr in team_results(games).items():
        rows.append({"id": f"HC_{team}", "team": team, "code": code, "round": tr["round"],
                     "utc": tr["utc"], "opp": tr["opp"], "home": tr["home"], "won": tr["won"],
                     "margin": tr["margin"], "fp": coach_points(tr["margin"], tr["ot"], rules)})
    rows.sort(key=lambda r: (r["utc"] or "", r["code"]))
    return rows


def latest_coaches(logs: dict) -> dict[str, str]:
    """Naujausias kiekvienos komandos treneris pagal boxscore'us."""
    out: dict[str, tuple[str, str]] = {}
    for entry in logs.values():
        utc = entry["g"].get("utc") or ""
        for team, name in (entry.get("c") or {}).items():
            if team not in out or utc > out[team][0]:
                out[team] = (utc, name)
    return {t: v[1] for t, v in out.items()}


def pick_coaches(roster_coaches: list[dict], logs: dict) -> list[dict]:
    """Vienas treneris klubui: tas, kuris vadovavo paskutinėse rungtynėse."""
    latest = latest_coaches(logs)
    out = []
    for team in sorted({c["team"] for c in roster_coaches} | set(latest)):
        cands = [c for c in roster_coaches if c["team"] == team]
        name = latest.get(team)
        chosen = None
        if name:
            m = names.match(name, team, cands)
            chosen = m or {"id": f"HC_{team}", "name": name, "team": team}
        elif cands:
            chosen = cands[0]
        if chosen:
            out.append({**chosen, "id": f"HC_{team}"})
    return out


def run(fetch_prev_season: bool = True) -> dict:
    """Paleidžia visą surinkimą ir grąžina surinktus duomenis tolimesniems etapams."""
    rules = load_rules()
    meta = Meta()
    games = collect_schedule(meta)
    logs = collect_gamelogs(meta, games)
    onoff_games = collect_onoff(meta, logs)
    prev_games, prev_logs, prev_stints = [], {}, {}
    if fetch_prev_season:
        prev_games = collect_schedule(meta, PREV_SEASON, "schedule_prev")
        prev_logs = collect_gamelogs(meta, prev_games, PREV_SEASON, "boxscores_prev", upgrade=False)
        prev_stints = collect_prev_coach_stints(prev_games)
    rosters = collect_rosters(meta, games)
    rosters = {**rosters, "coaches": pick_coaches(rosters["coaches"], logs)}

    # Žaidėjai, kurie žaidė šį sezoną, bet nebėra aktyvių sudėtyse, irgi įtraukiami.
    players = {p["id"]: p for p in rosters["players"] if p["id"]}
    rows = build_gamelog_rows(logs, games, rules)
    for r in rows:
        if r["id"] not in players:
            players[r["id"]] = {"id": r["id"], "name": r["name"], "team": r["team"], "pos": [],
                                "inactive": True}
    plist = list(players.values())

    club_names: dict[str, list[str]] = {}
    for g in games:
        club_names.setdefault(g["home"], [g["home_name"]])
        club_names.setdefault(g["away"], [g["away_name"]])

    inj = collect_injuries(meta, plist, club_names)
    price_map = collect_prices(meta, plist + rosters["coaches"])
    meta.save()
    return {"rules": rules, "meta": meta, "games": games, "rows": rows,
            "prev_games": prev_games, "prev_rows": build_gamelog_rows(prev_logs, prev_games, rules),
            "coach_rows": coach_rows(games, rules), "players": plist,
            "coaches": rosters["coaches"], "injuries": inj, "prices": price_map,
            "club_names": club_names, "coach_stints": rosters.get("coach_stints") or {},
            "prev_coach_stints": prev_stints, "logs": logs,
            "onoff": onoff_games}
