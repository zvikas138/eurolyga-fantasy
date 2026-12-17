"""Bendri nustatymai: keliai, sezonai, komandų kodų atitikmenys."""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
CACHE = DATA / "cache"

SEASON = os.environ.get("ELF_SEASON", "E2026")
# Ankstesnis sezonas naudojamas backtest'ui ir "praeitų metų" vidurkiams.
PREV_SEASON = os.environ.get("ELF_PREV_SEASON", "E2025")
COMPETITION = "E"

USER_AGENT = "eurolyga-fantasy-pwa/1.0 (personal, non-commercial; few requests per day)"
REQUEST_PAUSE_SEC = float(os.environ.get("ELF_PAUSE", "0.4"))

# Trečiųjų šalių (givemestats, basketnews) komandų kodai -> Eurolygos API klubų kodai.
TEAM_ALIASES = {
    "EFS": "IST", "RMB": "MAD", "CZV": "RED", "BAY": "MUN", "PAO": "PAN",
    "BKN": "BAS", "MTA": "TEL", "EA7": "MIL", "BSK": "BES", "VBC": "PAM",
    "FBB": "ULK", "FBT": "ULK", "MIL": "MIL", "HTA": "HTA", "PAR": "PAR",
    "OLY": "OLY", "BAR": "BAR", "PRS": "PRS", "DUB": "DUB", "VIR": "VIR",
    "ZAL": "ZAL", "ASV": "ASV",
}

POSITION_MAP = {"Guard": "G", "Forward": "F", "Center": "C",
                "PG": "G", "SG": "G", "G": "G", "SF": "F", "PF": "F", "F": "F", "C": "C"}
