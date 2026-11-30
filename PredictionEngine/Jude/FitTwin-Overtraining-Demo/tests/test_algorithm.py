from fractions import Fraction as F

import pytest
from algorithm import DAY, Session, analyze, decide, level
from config import Thresholds
from demo_data import START, END, NAMES, make_history


def result(day=28, name="Stable Load"):
    h = make_history(name)
    return analyze(START, START + (day-1)*DAY, h.sessions, h.rest)


def test_load_formulas():
    r = result()
    assert Session(END,"Strength",45,6).load == 270
    assert [sum(d.load for d in r.days[i:i+7]) for i in (0,7,14,21)] == [700,1000,800,1100]
    assert r.days[26].load == 400 and r.training_days == 12
    assert (r.strain,r.tolerance,r.ratio) == (F(1100,7),F(3600,28),F(11,9))


@pytest.mark.parametrize("day", [1,6,7,8,13,14,27,28])
def test_unlocks(day):
    r = result(day)
    assert len(r.days) == day
    assert (r.strain is not None) == (day >= 7)
    assert (r.estimated is not None) == (8 <= day <= 27)
    assert (r.weekly is not None) == (day >= 14)
    assert (r.tolerance is not None) == r.eligible == (day == 28)
    if day == 8:
        assert r.total == 1000 and r.estimated == 125 and r.strain == F(800,7)
    if day == 14:
        assert (r.weekly.previous,r.weekly.recent,r.weekly.difference,r.weekly.percent) == (700,1000,300,F(300,7))


@pytest.mark.parametrize("day,n", [(8,2),(8,3),(28,7),(28,8)])
def test_unique_day_gates(day,n):
    sessions = [Session(START+i*DAY,"Cardio",40,5) for i in range(n)]
    r = analyze(START,START+(day-1)*DAY,sessions+[sessions[0]],set())
    assert r.training_days == n
    assert (r.estimated is not None) == (day==8 and n>=3)
    assert r.eligible == (day==28 and n>=8)


@pytest.mark.parametrize("ratio,status",zip(["0.79","0.79999","0.80","1.29","1.30","1.50","1.50001","1.51"],
    [NAMES[0],NAMES[0],NAMES[1],NAMES[1],NAMES[2],NAMES[2],NAMES[3],NAMES[3]]))
def test_ratio_edges(ratio,status):
    assert level(F(ratio)) == status


@pytest.mark.parametrize("tolerance,status", [("0","No Baseline"),("19.99","Low Baseline"),("20","Stable Load")])
def test_baseline_edges(tolerance,status):
    assert decide(28,8,F(tolerance),F(1))[0] == status


@pytest.mark.parametrize("name", NAMES)
def test_scenarios(name):
    r = result(name=name)
    assert r.status == ("Stable Load" if name=="Missing Records" else name)
    if name=="Low Baseline":
        assert (r.strain,r.tolerance,r.ratio,r.secondary)==(36,18,2,NAMES[3])
    if name=="No Baseline":
        assert r.ratio is None
    if name=="Sparse Training History":
        assert r.ratio is not None and not r.eligible


def test_missing_and_backfill():
    h = make_history("Missing Records")
    before = analyze(START,END,h.sessions,h.rest)
    assert before.missing == 2 and before.strain == 150
    assert before.days[-1].state == "Confirmed Rest" and before.days[-1].load == 0
    assert before.days[22].state == "Assumed Rest"
    h.add(Session(START+22*DAY,"Cardio",50,10))
    after = analyze(START,END,h.sessions,h.rest)
    assert after.missing == 1 and after.strain == F(1550,7)
    assert after.tolerance > before.tolerance and after.ratio > before.ratio
    assert after.status == NAMES[3]


def test_windows_and_registration():
    sessions = [Session(START+i*DAY,"Cardio",20,5) for i in (-1,0,21,28,29)]
    r = analyze(START,START+28*DAY,sessions,set())
    assert len(r.days)==29 and r.total==300
    assert r.training_days==2 and r.strain==F(100,7) and r.tolerance==F(200,28)
    with pytest.raises(ValueError):
        analyze(START,START-DAY,sessions,set())


@pytest.mark.parametrize("minutes,srpe", [(0,1),(-1,6),(1,0),(1,11),(float("nan"),5),(30,float("inf"))])
def test_bad_session(minutes,srpe):
    with pytest.raises(ValueError):
        Session(START,"Strength",minutes,srpe)


@pytest.mark.parametrize("previous,recent,word", [(0,0,"Unchanged"),(0,500,"Increased"),(500,200,"Decreased")])
def test_comparison(previous,recent,word):
    sessions = [Session(START+i*DAY,"Cardio",n,1) for i,n in [(0,previous),(8,recent)] if n]
    w = analyze(START,START+13*DAY,sessions,set()).weekly
    assert w.feedback==word and (w.percent is None)==(previous==0)


def test_threshold_settings():
    with pytest.raises(ValueError):
        Thresholds(.8,1.5,1.5,20)
    assert level(F("1.4"),Thresholds(.8,1.45,1.6,20)) == "Stable Load"
