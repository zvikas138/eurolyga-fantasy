"""Fantasy kainos.

1) data/prices.csv – rankinis failas (turi pirmenybę).
2) givemestats.com viešas sąrašas (c variantas) – automatinis papildymas.
"""
from __future__ import annotations

import csv
import html
import json
import re
from pathlib import Path

from .. import net
from ..settings import DATA, POSITION_MAP, TEAM_ALIASES

CSV_PATH = DATA / "prices.csv"
CSV_FIELDS = ["id", "name", "team", "position", "price", "note"]
GMS_URL = "https://givemestats.com/euroleague/fantasy-basketball-risers/2026"


def parse_positions(value: str) -> list[str]:
    """"G", "G/F", "F-C" -> ["G"], ["G","F"], ["F","C"]."""
    out = []
    for part in re.split(r"[/,\- ]+", value or ""):
        p = POSITION_MAP.get(part.strip().upper()) or POSITION_MAP.get(part.strip().title())
        if part.strip().upper() == "HC":
            p = "HC"
        if p and p not in out:
            out.append(p)
    return out


def load_csv(path: Path = CSV_PATH) -> list[dict]:
    if not path.exists():
        return []
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            if not (r.get("name") or r.get("id")) or not (r.get("price") or "").strip():
                continue
            try:
                price = float(str(r["price"]).replace(",", "."))
            except ValueError:
                continue
            rows.append({
                "id": (r.get("id") or "").strip(),
                "name": (r.get("name") or "").strip(),
                "team": TEAM_ALIASES.get((r.get("team") or "").strip().upper(), (r.get("team") or "").strip().upper()),
                "positions": parse_positions(r.get("position", "")),
                "price": price,
                "note": (r.get("note") or "").strip(),
                "source": "csv",
            })
    return rows


def parse_givemestats(page: str) -> list[dict]:
    m = re.search(r'data-page="([^"]+)"', page)
    if not m:
        raise net.SourceError("givemestats: nerasta data-page")
    stats = json.loads(html.unescape(m.group(1)))["props"]["fantasyStats"]
    out = []
    for x in stats:
        team = x.get("shortTeamTitle3letters")
        if not team or not x.get("price"):
            continue
        out.append({
            "id": "",
            "name": x["player"],
            "team": TEAM_ALIASES.get(team, team),
            "positions": parse_positions(x.get("position", "")),
            "price": float(x["price"]),
            "price_change": float(x.get("priceChange") or 0),
            "price_3r_ago": float(x.get("price3roundsAgo") or x["price"]),
            "source": "givemestats",
        })
    return out


def fetch_givemestats() -> list[dict]:
    rows = parse_givemestats(net.get(GMS_URL, accept_json=False))
    if len(rows) < 150:
        raise net.SourceError(f"givemestats: per mažai žaidėjų ({len(rows)})")
    return rows
