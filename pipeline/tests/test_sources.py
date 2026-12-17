from elf import names
from elf.build import build_schedule
from elf.sources.injuries import parse as parse_injuries
from elf.sources.prices import parse_positions

HTML = """<table><tbody>
<tr class="injury_reports__team-row"><td colspan="5"><a>Zalgiris Kaunas</a></td></tr>
<tr><td> PG </td><td><a>Sylvain Francisco</a></td><td><span>Out</span></td><td>Round 18</td><td>Ankle</td></tr>
<tr><td> C </td><td><a>Moses Wright</a></td><td><span>Uncertain</span></td><td>Round 18</td><td></td></tr>
<tr class="injury_reports__team-row"><td colspan="5">Real Madrid</td></tr>
<tr><td> SF </td><td>Mario Hezonja</td><td>Probable</td><td></td><td></td></tr>
</tbody></table>"""


def test_injury_parser():
    rows = parse_injuries(HTML)
    assert [(r["name"], r["team_name"], r["status"]) for r in rows] == [
        ("Sylvain Francisco", "Zalgiris Kaunas", "out"),
        ("Moses Wright", "Zalgiris Kaunas", "doubtful"),
        ("Mario Hezonja", "Real Madrid", "probable"),
    ]


CANDS = [
    {"id": "1", "name": "FRANCISCO, SYLVAIN", "team": "ZAL"},
    {"id": "2", "name": "WRIGHT, MOSES", "team": "ZAL"},
    {"id": "3", "name": "WRIGHT, DELON", "team": "MAD"},
    {"id": "4", "name": "PAPAGIANNIS, GEORGIOS", "team": "PAN"},
    {"id": "5", "name": "HEZONJA, MARIO", "team": "MAD"},
]


def test_name_match():
    assert names.match("Sylvain Francisco", "ZAL", CANDS)["id"] == "1"
    assert names.match("Moses Wright", None, CANDS)["id"] == "2"
    assert names.match("Giorgos Papagiannis", "PAN", CANDS)["id"] == "4"
    assert names.match("Unknown Person", "ZAL", CANDS) is None


def test_team_code():
    clubs = {"ZAL": ["Zalgiris Kaunas"], "MAD": ["Real Madrid"], "IST": ["Anadolu Efes Istanbul"]}
    assert names.team_code("Zalgiris Kaunas", clubs) == "ZAL"
    assert names.team_code("Anadolu Efes", clubs) == "IST"


def test_positions():
    assert parse_positions("G/F") == ["G", "F"]
    assert parse_positions("Center") == ["C"]
    assert parse_positions("PF-C") == ["F", "C"]
    assert parse_positions("HC") == ["HC"]


def _g(code, rnd, utc, played=False):
    return {"code": code, "round": rnd, "utc": utc, "home": "A", "away": "B", "home_name": "A",
            "away_name": "B", "played": played, "home_score": None, "away_score": None}


def test_schedule_double_week():
    games = [_g(1, 1, "2030-01-08T18:00:00Z"),            # antradienis, savaitė W02
             _g(2, 2, "2030-01-10T18:00:00Z"),            # ketvirtadienis, ta pati savaitė
             _g(3, 3, "2030-01-15T18:00:00Z")]            # kita savaitė
    s = build_schedule(games)
    r = {x["round"]: x for x in s["rounds"]}
    assert r[1]["double_week"] and r[2]["double_week"] and not r[3]["double_week"]
    assert s["next_round"] == 1 and s["deadline"] == "2030-01-08T18:00:00Z"
