"""Oficialus Eurolygos API (tie patys endpoint'ai, kuriuos naudoja paketas `euroleague-api`)."""
from __future__ import annotations

from .. import net
from ..settings import COMPETITION

V2 = "https://api-live.euroleague.net/v2"
LIVE = "https://live.euroleague.net/api"


def fetch_games(season: str) -> list[dict]:
    """Visos sezono rungtynės (sužaistos ir būsimos), suplokštintos."""
    raw = net.get(f"{V2}/competitions/{COMPETITION}/seasons/{season}/games")
    games = raw.get("data", raw) if isinstance(raw, dict) else raw
    out = []
    for g in games:
        loc, road = g["local"], g["road"]
        out.append({
            "code": g["gameCode"],
            "round": g["round"],
            "phase": (g.get("phaseType") or {}).get("code"),
            "utc": g.get("utcDate"),
            "played": bool(g.get("played")),
            "home": loc["club"]["code"],
            "away": road["club"]["code"],
            "home_name": loc["club"]["name"],
            "away_name": road["club"]["name"],
            "home_score": loc.get("score"),
            "away_score": road.get("score"),
            "overtime": bool((loc.get("partials") or {}).get("extraPeriods")),
        })
    return out


def fetch_clubs_people(season: str, club: str) -> list[dict]:
    raw = net.get(f"{V2}/competitions/{COMPETITION}/seasons/{season}/clubs/{club}/people")
    return raw.get("data", raw) if isinstance(raw, dict) else raw


def _minutes(v) -> float:
    if not v or not isinstance(v, str) or ":" not in v:
        return 0.0
    m, s = v.split(":")[:2]
    try:
        return round(int(m) + int(s) / 60.0, 2)
    except ValueError:
        return 0.0


_EXT = {"fgm2": "FieldGoalsMade2", "fga2": "FieldGoalsAttempted2", "fgm3": "FieldGoalsMade3",
        "fga3": "FieldGoalsAttempted3", "ftm": "FreeThrowsMade", "fta": "FreeThrowsAttempted",
        "oreb": "OffensiveRebounds", "dreb": "DefensiveRebounds", "blka": "BlocksAgainst",
        "pf": "FoulsCommited", "fd": "FoulsReceived", "pm": "Plusminus"}
_BASIC = {"pts": "Points", "reb": "TotalRebounds", "ast": "Assistances", "stl": "Steals",
          "blk": "BlocksFavour", "tov": "Turnovers", "pir": "Valuation"}


def parse_boxscore(raw: dict) -> tuple[list[dict], dict[str, str], dict[str, dict]]:
    """Žaidėjų eilutės, trenerių vardai {komanda: vardas} ir komandų sumos {komanda: {...}}."""
    rows, coaches, totals = [], {}, {}
    for team in raw.get("Stats", []):
        plist = team.get("PlayersStats") or []
        tcode = (plist[0].get("Team") or "").strip() if plist else ""
        for p in plist:
            code = str(p.get("Player_ID", "")).strip().lstrip("P")
            if not code:
                continue
            row = {"id": code, "name": p.get("Player"), "team": (p.get("Team") or "").strip(),
                   "min": _minutes(p.get("Minutes")), "st": int(p.get("IsStarter") or 0)}
            row.update({k: p.get(v) or 0 for k, v in _BASIC.items()})
            row.update({k: p.get(v) or 0 for k, v in _EXT.items()})
            rows.append(row)
        if tcode and team.get("Coach"):
            coaches[tcode] = team["Coach"]
        tot = team.get("totr") or {}
        if tcode and tot:
            t = {k: tot.get(v) or 0 for k, v in {**_BASIC, **_EXT}.items() if k != "pm"}
            t["min"] = _minutes(tot.get("Minutes"))
            tmr = team.get("tmr") or {}
            t["team_oreb"] = tmr.get("OffensiveRebounds") or 0
            t["team_dreb"] = tmr.get("DefensiveRebounds") or 0
            totals[tcode] = t
    return rows, coaches, totals


def fetch_boxscore_full(season: str, gamecode: int) -> tuple[list[dict], dict[str, str], dict[str, dict]]:
    # Šis serveris riboja užklausų dažnį, todėl ilgesnė pauzė.
    raw = net.get(f"{LIVE}/Boxscore", params={"gamecode": gamecode, "seasoncode": season}, pause=1.5)
    return parse_boxscore(raw)


def fetch_boxscore(season: str, gamecode: int) -> tuple[list[dict], dict[str, str]]:
    """Žaidėjų eilutės iš vienų rungtynių ir trenerių vardai {komanda: vardas}."""
    rows, coaches, _ = fetch_boxscore_full(season, gamecode)
    return rows, coaches


def fetch_playbyplay(season: str, gamecode: int) -> dict:
    """Rungtynių eiga (įvykiai su keitimais) – On/Off statistikai."""
    return net.get(f"{LIVE}/PlayByPlay", params={"gamecode": gamecode, "seasoncode": season}, pause=1.5)
