"""Fantasy taškų formulės. Visos reikšmės imamos iš data/rules.json."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .settings import DATA


@lru_cache(maxsize=4)
def load_rules(path: str | None = None) -> dict:
    return json.loads(Path(path or DATA / "rules.json").read_text(encoding="utf-8"))


def player_points(pir: float, team_won: bool, rules: dict | None = None) -> float:
    """Žaidėjo fantasy taškai: PIR + win_bonus_pct %, jei komanda laimėjo.

    Ar bonusas taikomas neigiamam PIR, valdo rules.json `win_bonus_on_negative`
    (oficialiai nepatvirtinta; numatyta – netaikoma).
    """
    r = (rules or load_rules())["player_scoring"]
    apply = team_won and (pir > 0 or r.get("win_bonus_on_negative", False))
    pts = pir * (1 + r["win_bonus_pct"] / 100.0) if apply else float(pir)
    return round(pts, r.get("round_to", 1))


def coach_points(margin: int, overtime: bool = False, rules: dict | None = None) -> float:
    """Trenerio taškai pagal rezultatų skirtumą (margin > 0 – pergalė)."""
    c = (rules or load_rules())["coach_scoring"]
    if margin == 0:
        return 0.0
    if overtime:
        return float(c["overtime_win"] if margin > 0 else c["overtime_loss"])
    table = c["win"] if margin > 0 else c["loss"]
    m = abs(margin)
    for row in table:
        if m <= row["max_margin"]:
            return float(row["points"])
    return float(table[-1]["points"])


def lineup_multiplier(role: str, rules: dict | None = None) -> float:
    """role: starter | sixth_man | bench | coach | captain"""
    return float((rules or load_rules())["multipliers"][role])
