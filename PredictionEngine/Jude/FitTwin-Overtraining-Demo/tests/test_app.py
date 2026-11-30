from pathlib import Path
import json
from streamlit.testing.v1 import AppTest
from algorithm import DAY, RecordedSession
from config import DEFAULTS
from demo_data import END


def button(at,label):
    return next(b for b in at.button if b.label==label)


def test_demo_flow():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py"), default_timeout=20).run()
    assert not at.exception
    button(at,"Add session").click().run()
    assert any(m.label.startswith("Daily Load") and m.value == "270 AU" for m in at.metric)
    button(at,"Next").click().run()
    button(at,"Day 8").click().run()
    assert at.session_state["day"]==8 and not at.exception
    button(at,"Next").click().run()
    assert at.header[0].value=="Building Baseline"
    at.selectbox(key="profile").select("Missing Records").run()
    button(at,"Add missing session").click().run()
    assert at.header[0].value=="Marked Load Increase" and len(at.dataframe)==1
    at.number_input(key="cfg_marked").set_value(2.).run()
    assert at.header[0].value=="Increased Load"
    button(at,"Reset to V5 Defaults").click().run()
    assert at.header[0].value=="Marked Load Increase"
    button(at,"Reset Demo Data").click().run()
    assert at.session_state["page"]==0 and not at.exception


def test_input_and_metric_formats():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py")).run()
    assert "Training type" not in [w.label for w in at.selectbox]
    assert "Session date" in [w.label for w in at.date_input]
    for widget in at.number_input:
        assert isinstance(widget.value, int) and widget.proto.step == 1
    assert [m.value for m in at.metric] == ["0 AU", "157.14", "128.57", "1.22"]
    chart = json.loads(at.get("plotly_chart")[0].proto.spec)
    assert chart["layout"]["yaxis"]["tickformat"] == ",.0f"
    assert "%{y:,.0f}" in chart["data"][0]["hovertemplate"]
    assert any("1,100 / 7 = 157.14" in m.value for m in at.markdown)
    button(at,"Next").click().run()
    button(at,"Day 14").click().run()
    assert [m.value for m in at.metric] == ["700", "1,000", "300", "42.86%"]
    results = at.dataframe[0].value.set_index("Metric")["Result"]
    assert results["Total Load"] == "1,700 AU"
    assert results["Estimated Baseline"] == "121.43 AU/day"
    button(at,"Next").click().run()
    at.selectbox(key="profile").select("Missing Records").run()
    assert [m.value for m in at.metric] == ["150.00", "126.79", "1.18", "28", "12"]
    for widget in at.number_input:
        if widget.label in ("Duration (min)", "sRPE"):
            assert isinstance(widget.value, int) and widget.proto.step == 1


def test_stable_preset_after_adding_a_session():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py")).run()
    button(at, "Add session").click().run()
    button(at, "Next").click().run()
    button(at, "Next").click().run()
    assert at.header[0].value == "Increased Load"
    assert [m.value for m in at.metric] == ["195.71", "138.21", "1.42", "28", "13"]
    assert "Stable Load (ratio 1.22)" in at.info[0].value
    button(at, "Restore this preset's records").click().run()
    assert at.header[0].value == "Stable Load"
    assert [m.value for m in at.metric] == ["157.14", "128.57", "1.22", "28", "12"]
    assert not at.info and not at.exception


def test_v5_pages_and_shared_edits():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py")).run()
    at.selectbox(key="profile").select("Sparse Training History").run()
    assert any("Sparse Training History" in c.value for c in at.caption)
    button(at, "Add session").click().run()
    button(at, "Next").click().run()
    availability = at.dataframe[0].value.set_index("Metric").Access
    assert availability["Preliminary Classification"] == "Available"
    assert availability["Full Classification"] == "Not Available"
    button(at, "Day 14").click().run()
    assert not at.exception
    availability = at.dataframe[0].value.set_index("Metric").Access
    assert availability["Preliminary Classification"] == "Not Available"
    button(at, "Day 28").click().run()
    button(at, "Next").click().run()
    assert at.header[0].value == "Preliminary Classification"
    assert at.metric[-1].value == "4"
    assert any("Not yet" in m.value and "Training Days ≥ 8" in m.value for m in at.markdown)
    at.number_input(key="cfg_low").set_value(100.0).run()
    assert at.header[0].value == "Low Baseline"
    assert any("Relative Load Change" in info.value for info in at.info)
    button(at, "Previous").click().run()
    assert at.dataframe[0].value.set_index("Metric").Access["Preliminary Classification"] == "Not Available"
    button(at, "Previous").click().run()
    assert any("Current status · Low Baseline" in c.value for c in at.caption)
    assert at.metric[0].value == "270 AU"
    button(at, "Next").click().run()
    button(at, "Next").click().run()
    button(at, "Reset to V5 Defaults").click().run()
    assert at.session_state["thresholds"] == DEFAULTS and at.header[0].value == "Preliminary Classification"
    button(at, "Reset Demo Data").click().run()
    assert at.selectbox(key="profile").value == "Stable Load" and at.metric[-1].value == "1.22"


def test_v5_add_eighth_day_and_delete():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py")).run()
    at.selectbox(key="profile").select("Preliminary Classification").run()
    for date in (END - 3*DAY, END - DAY, END):
        next(w for w in at.date_input if w.label == "Session date").set_value(date).run()
        button(at, "Add session").click().run()
    button(at, "Add session").click().run()
    button(at, "Next").click().run()
    availability = at.dataframe[0].value.set_index("Metric").Access
    assert availability["Preliminary Classification"] == "Not Required"
    assert availability["Full Classification"] == "Available"
    button(at, "Next").click().run()
    assert at.metric[-1].value == "8"
    button(at, "Previous").click().run()
    button(at, "Previous").click().run()
    for index in (8, 7, 6, 5, 4, 3):
        next(w for w in at.selectbox if w.label == "Session to edit").select(index).run()
        button(at, "Delete session").click().run()
        if index == 7:
            assert any("Current status · Preliminary Classification" in c.value for c in at.caption)
    assert any("Current status · Sparse Training History" in c.value for c in at.caption)


def test_v5_incomplete_record_can_be_repaired():
    at = AppTest.from_file(str(Path(__file__).resolve().parents[1]/"app.py")).run()
    at.session_state["histories"]["Stable Load"].add(RecordedSession(END, duration=None, srpe=4))
    at.run()
    assert not at.exception and all(m.value == "N/A" for m in at.metric)
    next(w for w in at.selectbox if w.label == "Session to edit").select(14).run()
    next(w for w in at.number_input if w.label == "Minutes").set_value(30)
    next(w for w in at.number_input if w.label == "Effort").set_value(4)
    button(at, "Save changes").click().run()
    assert not at.exception and at.metric[0].value == "120 AU"
    assert not at.warning
