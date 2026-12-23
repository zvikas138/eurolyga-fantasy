"""Žaidėjų vardų susiejimas tarp šaltinių ("LAST, FIRST" ir "First Last")."""
from __future__ import annotations

import re
import unicodedata

ALIASES = {"nathan": "nate", "nikolaos": "nikos", "georgios": "giorgos", "yorgos": "giorgos",
           "ioannis": "giannis", "panagiotis": "panos", "alexander": "aleksander",
           "alex": "aleksander", "nicholas": "nick", "daniel": "dan", "danny": "dan"}
SUFFIXES = {"jr", "sr", "ii", "iii", "iv"}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9 ]+", " ", s).strip()


def tokens(name: str) -> tuple[str, list[str]]:
    """Grąžina (pavardė, vardų tokenai). Palaiko "LAST, FIRST" ir "First Last"."""
    if "," in (name or ""):
        last, first = name.split(",", 1)
        lt = [t for t in norm(last).split() if t not in SUFFIXES]
        ft = [t for t in norm(first).split() if t not in SUFFIXES]
    else:
        t = [x for x in norm(name).split() if x not in SUFFIXES]
        lt, ft = t[-1:], t[:-1]
    return " ".join(lt), [ALIASES.get(x, x) for x in ft]


def key(name: str) -> str:
    last, first = tokens(name)
    return f"{last}|{first[0][0] if first else ''}"


def match(name: str, team: str | None, candidates: list[dict]) -> dict | None:
    """candidates: [{"id","name","team"}]. Pirmenybė – ta pati komanda."""
    last, first = tokens(name)
    bag = sorted(norm(name.replace(",", " ")).split())
    best, best_score = None, 0
    for c in candidates:
        cl, cf = tokens(c["name"])
        score = 0
        cbag = sorted(norm(c["name"].replace(",", " ")).split())
        if cbag == bag:
            score = 4
        elif cl and set(cl.split()) <= set(bag) and len(cl) >= 4:
            # Pavardė (gali būti dviguba) yra kito šaltinio varde: "Alvaro Cardenas Torre".
            score = 2 + (1 if first and cf and cf[0][0] in {b[0] for b in bag} else 0)
        elif cl.replace(" ", "") == last.replace(" ", ""):
            score = 2
            if first and cf:
                if cf[0] == first[0]:
                    score += 2
                elif cf[0][0] == first[0][0]:
                    score += 1
        if score and team and c.get("team") == team:
            score += 3
        if score > best_score:
            best, best_score = c, score
    # Reikia bent pavardės + vardo sutapimo (4) arba pavardės + komandos (5).
    return best if best_score >= 4 else None


TEAM_ALIASES = {"barca": "BAR", "barcelona": "BAR", "real": "MAD", "zalgiris": "ZAL", "zalgiris kaunas": "ZAL"}


def team_code(team_name: str, clubs: dict[str, list[str]]) -> str | None:
    """Komandos pavadinimas -> klubo kodas pagal žodžių persidengimą."""
    alias = TEAM_ALIASES.get(norm(team_name))
    if alias:
        return alias
    words = set(norm(team_name).split()) - {"fc", "bc", "basket", "basketball", "club"}
    best, score = None, 0
    for code, names in clubs.items():
        for n in names:
            s = len(words & (set(norm(n).split()) - {"fc", "bc", "basket", "basketball", "club"}))
            if s > score:
                best, score = code, s
    return best if score else None
