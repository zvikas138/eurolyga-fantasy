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


def fetch_boxscore(season: str, gamecode: int) -> tuple[list[dict], dict[str, str]]:
    """Žaidėjų eilutės iš vienų rungtynių ir trenerių vardai {komanda: vardas}."""
    # Šis serveris riboja užklausų dažnį, todėl ilgesnė pauzė.
    raw = net.get(f"{LIVE}/Boxscore", params={"gamecode": gamecode, "seasoncode": season}, pause=1.5)
    rows, coaches = [], {}
    for team in raw.get("Stats", []):
        for p in team.get("PlayersStats", []):
            code = str(p.get("Player_ID", "")).strip().lstrip("P")
            if not code:
                continue
            rows.append({
                "id": code,
                "name": p.get("Player"),
                "team": (p.get("Team") or "").strip(),
                "min": _minutes(p.get("Minutes")),
                "st": int(p.get("IsStarter") or 0),
                "pts": p.get("Points") or 0,
                "reb": p.get("TotalRebounds") or 0,
                "ast": p.get("Assistances") or 0,
                "stl": p.get("Steals") or 0,
                "blk": p.get("BlocksFavour") or 0,
                "tov": p.get("Turnovers") or 0,
                "pir": p.get("Valuation") or 0,
            })
        plist = team.get("PlayersStats") or []
        if plist and team.get("Coach"):
            coaches[(plist[0].get("Team") or "").strip()] = team["Coach"]
    return rows, coaches
