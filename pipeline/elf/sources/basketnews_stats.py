"""basketnews.com išplėstinė statistika – naudojama TIK mūsų skaičiavimų patikrai (ne publikuojama).

Tie patys JSON, kuriuos naudoja viešas puslapis basketnews.com/advanced-stats/25-euroleague/<sezonas>
(lietuviškai basketnews.lt/isplestine-statistika/25-eurolyga/<sezonas>). Trys užklausos per patikrą.
"""
from __future__ import annotations

from .. import net

BASE = "https://basketnews.com/advanced-stats/team-profile"
PAGE = "https://basketnews.com/advanced-stats/25-euroleague/{season}"
LEAGUE_ID = 25


def fetch(season_year: int) -> dict:
    data = {"ajax": "true", "league_id": LEAGUE_ID, "season": season_year}
    hdr = {"X-Requested-With": "XMLHttpRequest", "Referer": PAGE.format(season=season_year)}
    out = {}
    for kind in ("overview", "players", "on-off"):
        raw = net.post(f"{BASE}/{kind}.json", data=data, headers=hdr, pause=2.0)
        if not raw.get("success"):
            raise RuntimeError(f"basketnews {kind}: {raw.get('data')}")
        out[kind] = raw["data"]
    return out
