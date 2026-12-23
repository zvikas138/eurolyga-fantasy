import json
from datetime import datetime, timezone

from elf import tracking
from elf.model import absence_boosts
from elf.scoring import load_rules

R = load_rules()


def T(i, pos, base, rot=1.0, absent=0.0):
    return {"id": i, "pos": pos, "base": base, "rot": rot, "absent": absent}


def total(b, pid):
    return sum(v for _, v in b.get(pid, []))


def test_absence_redistributes_alpha_share():
    tp = [T("star", "G", 20, absent=1.0), T("g2", "G", 10), T("f1", "F", 10), T("c1", "C", 10)]
    b = absence_boosts(tp, alpha=0.5, same_pos_w=3.0)
    assert "star" not in b
    assert abs(sum(total(b, x) for x in ("g2", "f1", "c1")) - 10.0) < 1e-9   # 20 × 0.5
    assert total(b, "g2") > total(b, "f1")                                   # ta pati pozicija gauna daugiau
    assert abs(total(b, "g2") - 6.0) < 1e-9                                  # 3/(3+1+1) × 10


def test_long_absent_player_not_counted_again():
    # rot = 0: seniai nežaidžia, jo nebuvimas jau atsispindi draugų formoje
    tp = [T("x", "G", 20, rot=0.0, absent=1.0), T("g2", "G", 10)]
    assert absence_boosts(tp, 0.5, 3.0) == {}


def test_doubtful_half_and_receivers_discounted():
    tp = [T("a", "F", 10, absent=0.5), T("b", "F", 10, absent=0.5), T("c", "F", 10)]
    b = absence_boosts(tp, 1.0, 1.0)
    # c gauna daugiau nei a ar b (jie patys gali nežaisti)
    assert total(b, "c") > total(b, "a")


def test_snapshot_only_before_deadline(tmp_path, monkeypatch):
    monkeypatch.setattr(tracking, "HIST", tmp_path)
    sch = {"next_round": 5, "deadline": "2030-01-10T18:00:00Z"}
    pl = [{"id": "1", "proj": 10, "fp": 9, "price": 8, "pos": ["G"], "team": "A"}]
    before = datetime(2030, 1, 10, 17, 0, tzinfo=timezone.utc)
    after = datetime(2030, 1, 10, 19, 0, tzinfo=timezone.utc)
    assert tracking.snapshot(sch, pl, {"ideal": None}, now=before)
    assert (tmp_path / "pred_R5.json").exists()
    assert tracking.snapshot(sch, pl, {"ideal": None}, now=after) is None


def test_evaluate_round_metrics_and_ideal():
    snap = {"round": 3, "saved_at": "x", "players": {
        "a": [20, 15, 10, ["G"], "A"], "b": [10, 12, 8, ["G"], "B"]}, "ideal": {
        "players": [{"id": "a", "role": "captain"}, {"id": "b", "role": "bench"}], "coach": "HC_A", "points": 45}}
    rows = [{"id": "a", "round": 3, "fp": 25, "min": 30}, {"id": "b", "round": 3, "fp": 5, "min": 20}]
    coach = [{"id": "HC_A", "round": 3, "fp": 10}]
    ev = tracking.evaluate_round(snap, rows, coach, R, top_n=1)
    assert ev["model"]["mae"] == 5.0          # |20-25| ir |10-5|
    assert ev["baseline"]["mae"] == 8.5       # |15-25| ir |12-5|
    assert ev["top20_model"] == 1.0
    assert ev["ideal_actual"] == 25 * 2 + 5 * 0.5 + 10


def test_game_predictions_frozen_and_scored(tmp_path, monkeypatch):
    monkeypatch.setattr(tracking, "HIST", tmp_path)
    g1 = {"code": 1, "round": 5, "home": "A", "away": "B", "played": False, "home_score": None, "away_score": None,
          "pred": {"p_home": 0.7, "margin": 5.0}}
    g2 = {"code": 2, "round": 5, "home": "C", "away": "D", "played": False, "home_score": None, "away_score": None,
          "pred": {"p_home": 0.4, "margin": -2.0}}
    sch = {"next_round": 5, "deadline": "2030-01-10T18:00:00Z",
           "rounds": [{"round": 5, "started": False, "games": [g1, g2]}]}
    tracking.snapshot(sch, [], {"ideal": None}, now=datetime(2030, 1, 10, 17, 0, tzinfo=timezone.utc))
    snap = json.loads((tmp_path / "pred_R5.json").read_text())
    assert snap["games"] == {"1": [0.7, 5.0], "2": [0.4, -2.0]}
    # A laimėjo (atspėta), C laimėjo (neatspėta)
    played = [{**g1, "played": True, "home_score": 80, "away_score": 70},
              {**g2, "played": True, "home_score": 90, "away_score": 85}]
    assert tracking.win_record(snap, played) == {"n": 2, "correct": 1}
    sch2 = {"rounds": [{"round": 5, "started": True, "games": [{k: v for k, v in g.items() if k != "pred"}
                                                              for g in played]}]}
    tracking.attach_frozen_game_preds(sch2)
    assert sch2["rounds"][0]["games"][0]["pred"] == {"p_home": 0.7, "margin": 5.0, "frozen": True}


def test_team_alias_barca():
    from elf import names
    assert names.team_code("Barça", {"BAR": ["FC Barcelona"], "MAD": ["Real Madrid"]}) == "BAR"
