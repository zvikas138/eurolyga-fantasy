"""Traumų sąrašas iš basketnews.com (jis perteikia oficialias Eurolygos traumų ataskaitas).

Oficiali ataskaita euroleaguebasketball.com generuojama JavaScript'u, todėl jos
statinis HTML neturi duomenų – naudojamas basketnews kaip šaltinis.
"""
from __future__ import annotations

from html.parser import HTMLParser

from .. import net

URL = "https://basketnews.com/leagues/25-euroleague/injured.html"

STATUS = {
    "out": "out", "out for season": "out", "doubtful": "doubtful", "questionable": "doubtful",
    "uncertain": "doubtful", "game-time": "doubtful", "game time decision": "doubtful",
    "probable": "probable", "expected": "probable", "day-to-day": "doubtful",
}


class _Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows: list[dict] = []
        self.team = ""
        self.in_tr = self.in_td = self.team_row = False
        self.cells: list[str] = []
        self.buf: list[str] = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "tr":
            self.in_tr, self.cells = True, []
            self.team_row = "injury_reports__team-row" in (a.get("class") or "")
        elif tag == "td" and self.in_tr:
            self.in_td, self.buf = True, []
        elif tag == "img" and self.team_row and self.in_td and a.get("alt") and not self.buf:
            pass

    def handle_data(self, data):
        if self.in_td:
            t = " ".join(data.split())
            if t:
                self.buf.append(t)

    def handle_endtag(self, tag):
        if tag == "td" and self.in_td:
            self.cells.append(" ".join(self.buf).strip())
            self.in_td = False
        elif tag == "tr" and self.in_tr:
            self.in_tr = False
            if self.team_row:
                self.team = self.cells[0] if self.cells else ""
            elif self.team and len(self.cells) >= 3 and self.cells[1]:
                label = self.cells[2]
                status = STATUS.get(label.lower())
                if status:
                    self.rows.append({
                        "name": self.cells[1], "team_name": self.team, "label": label,
                        "status": status,
                        "until": self.cells[3] if len(self.cells) > 3 else "",
                        "note": self.cells[4] if len(self.cells) > 4 else "",
                    })


def parse(html: str) -> list[dict]:
    p = _Parser()
    p.feed(html)
    return p.rows


def fetch() -> list[dict]:
    rows = parse(net.get(URL, accept_json=False))
    if not rows:
        raise net.SourceError("Traumų lentelė tuščia – galbūt pasikeitė puslapio struktūra")
    return rows
