import pytest

from elf.scoring import coach_points, load_rules, player_points

R = load_rules()


def test_player_points_win_bonus():
    assert player_points(20, True, R) == 22.0
    assert player_points(20, False, R) == 20.0
    assert player_points(15, True, R) == 16.5


def test_player_points_negative_no_bonus_by_default():
    assert player_points(-4, True, R) == -4.0


def test_player_points_negative_bonus_configurable():
    r = {**R, "player_scoring": {**R["player_scoring"], "win_bonus_on_negative": True}}
    assert player_points(-10, True, r) == -11.0


@pytest.mark.parametrize("margin,ot,exp", [
    (5, False, 10), (10, False, 10), (11, False, 20), (20, False, 20), (21, False, 25),
    (-3, False, -5), (-15, False, -10), (-30, False, -20), (4, True, 10), (-2, True, -5),
])
def test_coach_points(margin, ot, exp):
    assert coach_points(margin, ot, R) == exp


def test_rules_shape():
    assert R["budget"] == 100
    assert R["squad"] == {"G": 4, "F": 4, "C": 2, "HC": 1}
    assert all(sum(f.values()) == R["starters"] for f in R["formations"])
    assert R["multipliers"]["captain"] == 2
