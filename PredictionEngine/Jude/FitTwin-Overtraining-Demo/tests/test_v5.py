from datetime import datetime
from fractions import Fraction

import pytest

from algorithm import DAY, RecordedSession, Session, analyze, decide
from config import DEFAULTS, Thresholds
from demo_data import END, START, make_history


def session(day, load):
    return Session(START + (day - 1) * DAY, duration=load, srpe=1)


def evaluate(sessions, as_of=END, thresholds=DEFAULTS):
    return analyze(START, as_of, sessions, set(), thresholds)


@pytest.mark.parametrize("count,expected", [
    (1, None), (3, None), (4, "Preliminary"), (5, "Preliminary"), (6, "Preliminary"),
    (7, "Preliminary"), (8, "Full"), (9, "Full"), (28, "Full"),
])
def test_training_day_boundaries(count, expected):
    r = evaluate([session(day, 600 if count == 1 else 200) for day in range(1, count + 1)])
    assert r.training_days == count
    assert r.tolerance >= 20
    assert r.classification_level == expected
    if expected == "Full":
        assert r.status == r.load_category
    elif expected == "Preliminary":
        assert r.status == "Preliminary Classification" and r.load_category is not None
    else:
        assert r.status == "Sparse Training History" and r.load_category is None


@pytest.mark.parametrize("count,tier", [(5, "Preliminary"), (8, "Full")])
@pytest.mark.parametrize("ratio,category", [
    ("0", "Reduced Load"), ("0.79", "Reduced Load"), ("0.80", "Stable Load"),
    ("1.29", "Stable Load"), ("1.2999", "Stable Load"), ("1.30", "Increased Load"),
    ("1.50", "Increased Load"), ("1.5001", "Marked Load Increase"),
    ("1.51", "Marked Load Increase"), ("4", "Marked Load Increase"),
])
def test_ratio_boundaries(count, tier, ratio, category):
    decision = decide(28, count, Fraction(20), Fraction(ratio))
    assert (decision.classification_level, decision.load_category) == (tier, category)
    assert decision.status == (category if tier == "Full" else "Preliminary Classification")


@pytest.mark.parametrize("count,total,status,tier", [
    (3, 559, "Sparse Training History", None),
    (5, 559, "Low Baseline", None),
    (8, 559, "Low Baseline", None),
    (5, 560, "Preliminary Classification", "Preliminary"),
    (8, 560, "Reduced Load", "Full"),
])
def test_real_sessions_at_baseline_boundary(count, total, status, tier):
    sessions = [session(day, 50) for day in range(1, count)]
    sessions.append(session(count, total - 50*(count-1)))
    r = evaluate(sessions)
    assert r.total == total and r.tolerance == Fraction(total, 28)
    assert r.status == status and r.classification_level == tier
    if status == "Low Baseline":
        assert r.secondary == "Reduced Load" and r.load_category is None
    if tier:
        assert r.classification_level == tier and r.missing == 28-count


def test_day_27_priority_and_no_baseline():
    sessions = [session(day, 90) for day in range(1, 9)]
    assert evaluate(sessions, END - DAY).status == "Preliminary Analysis"
    empty = evaluate([])
    assert empty.tolerance == 0 and empty.ratio is None and empty.status == "No Baseline"


def test_preliminary_preset_exact_calculation():
    h = make_history("Preliminary Classification")
    r = analyze(START, END, h.sessions, h.rest)
    assert (r.total, r.strain, r.tolerance, r.ratio) == (1000, Fraction(355, 7), Fraction(250, 7), Fraction(71, 50))
    assert r.load_category == "Increased Load" and r.training_days == 5 and r.missing == 0


@pytest.mark.parametrize("day,duration,srpe", [(19, None, 4), (28, 0, 5), (28, 4, 11), (28, 1.5, 4)])
def test_incomplete_record_invalidates_only_affected_windows(day, duration, srpe):
    invalid = RecordedSession(START + (day-1)*DAY, duration=duration, srpe=srpe)
    good = [session(1, 200), session(23, 200), session(25, 200)]
    r = analyze(START, END, [*good, invalid], {invalid.day})
    assert r.status == "Incomplete Data" and r.total is None and r.tolerance is None and r.ratio is None
    assert r.days[day-1].state == "Incomplete Record" and r.days[day-1].load is None and r.incomplete == 1
    assert (r.strain is None) == (day >= 22)
    assert (r.weekly.previous is None) == (day < 22)
    assert r.weekly.difference is None and r.weekly.percent is None
    assert evaluate([invalid], END - DAY).status == "Preliminary Analysis"
    restored = evaluate([*good, session(day, 200)])
    assert restored.classification_level == "Preliminary"


def test_same_day_partial_load_and_rollout():
    sessions = [session(day, 200) for day in (1, 4, 8, 27)]
    sessions.append(session(27, 100))
    assert evaluate(sessions).training_days == 4
    mixed = evaluate([*sessions, RecordedSession(sessions[-1].day, duration=None, srpe=4)])
    assert mixed.training_days == 4 and mixed.days[-2].load is None and mixed.status == "Incomplete Data"
    r = evaluate(sessions, END + DAY)
    assert r.training_days == 3 and r.status == "Sparse Training History"
    assert r.tolerance == Fraction(700, 28)


def test_old_incomplete_record_does_not_block_current_ratio():
    records = [RecordedSession(START), *[session(day, 210) for day in (3, 4, 8, 10)]]
    r = evaluate(records, END + DAY)
    assert r.total is None and r.incomplete == 1
    assert r.classification_level == "Preliminary" and r.ratio == 0


def test_add_delete_and_edit_recalculate():
    records = [session(day, 150) for day in range(1, 4)]
    assert evaluate(records).status == "Sparse Training History"
    records.append(session(4, 100))
    assert evaluate(records).status == "Low Baseline"
    records[-1] = session(4, 110)
    assert evaluate(records).classification_level == "Preliminary"
    records.extend(session(day, 100) for day in range(5, 8))
    assert evaluate(records).classification_level == "Preliminary"
    records.append(session(28, 100))
    assert evaluate(records).classification_level == "Full"
    records.pop()
    assert evaluate(records).classification_level == "Preliminary"
    del records[3:]
    assert evaluate(records).status == "Sparse Training History"


@pytest.mark.parametrize("duration,srpe", [(1.5, 3), (10, 3.5), (None, 3), (True, 3)])
def test_invalid_new_input(duration, srpe):
    with pytest.raises(ValueError):
        Session(END, duration=duration, srpe=srpe)


def test_valid_date_required():
    with pytest.raises(ValueError):
        Session(datetime(2026, 11, 29), duration=30, srpe=5)


@pytest.mark.parametrize("values", [(0, 1.3, 4.01, 20), (.8, 1.3, 1.5, 0), (.8, 1.3, 1.5, float("inf"))])
def test_invalid_research_thresholds(values):
    with pytest.raises(ValueError):
        Thresholds(*values)


def test_ratio_four_and_research_boundaries():
    r = evaluate([session(day, 150) for day in (22, 23, 24, 25)])
    assert r.ratio == 4 and r.load_category == "Marked Load Increase"
    custom = Thresholds(0, 1.3, 4, 20)
    assert evaluate([session(day, 150) for day in (22, 23, 24, 25)], thresholds=custom).load_category == "Increased Load"
