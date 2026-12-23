from elf import onoff


def _ev(t, team="", pid="", mt=""):
    return {"PLAYTYPE": t, "CODETEAM": team, "PLAYER_ID": f"P{pid}" if pid else "", "MARKERTIME": mt}


def test_game_onoff_lineups_and_free_throws():
    sa = {"a1", "a2", "a3", "a4", "a5"}
    sb = {"b1", "b2", "b3", "b4", "b5"}
    pbp = {"CodeTeamA": "AAA", "CodeTeamB": "BBB",
           "FirstQuarter": [
               _ev("2FGM", "AAA", "a1", "09:30"),
               # pražanga, tuo pačiu metu keitimas ir baudos – baudos priskiriamos penketui su a2
               _ev("CM", "BBB", "b1", "05:00"), _ev("OUT", "AAA", "a2", "05:00"), _ev("IN", "AAA", "a6", "05:00"),
               _ev("FTM", "AAA", "a2", "05:00"), _ev("FTM", "AAA", "a2", "05:00"),
               _ev("3FGM", "BBB", "b2", "04:00"), _ev("D", "AAA", "a6", "03:00"), _ev("TO", "AAA", "a1", "02:00")],
           "SecondQuarter": [], "ThirdQuarter": [], "ForthQuarter": [], "ExtraTime": []}
    g = onoff.game_onoff(pbp, {"AAA": sa, "BBB": sb})
    assert g["teams"]["AAA"]["pts"] == 4 and g["teams"]["BBB"]["pts"] == 3
    a2, a6 = g["on"]["a2"], g["on"]["a6"]
    assert a2["f"]["pts"] == 4 and a2["sec"] == 300
    assert a6["f"].get("pts", 0) == 0 and a6["o"]["pts"] == 3 and a6["f"]["dreb"] == 1
    assert a6["sec"] == 2400 - 300
    rows = {r["id"]: r for r in onoff.season_onoff({"1": g})}
    assert rows["a6"]["pm"] == -3 and rows["a2"]["pm"] == 4
    assert rows["a1"]["poss_pct"] == 100
