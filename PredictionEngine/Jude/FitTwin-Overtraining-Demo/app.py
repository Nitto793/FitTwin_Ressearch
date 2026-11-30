import streamlit as st

from algorithm import DAY, analyze
from config import DEFAULTS, TOLERANCE_WINDOW
from demo_data import START, NAMES, make_history
from views import calculation, cold_start, classification

st.set_page_config(page_title="FitTwin | Training Load Monitoring", page_icon="📊", layout="wide")
s = st.session_state


def reset():
    s.clear()
    s.histories = {name: make_history(name) for name in NAMES}
    s.user = "Stable Load"
    s.day = TOLERANCE_WINDOW
    s.page = 0
    s.thresholds = DEFAULTS
    s.before = {}


def change_user():
    s.user = s.profile
    s.day = TOLERANCE_WINDOW


if "histories" not in s:
    reset()

st.markdown("""<style>
.block-container {max-width:1230px;padding-top:2.4rem;padding-bottom:3rem}
h1 {letter-spacing:-0.045em}
[data-testid="stMetricValue"] {font-variant-numeric:tabular-nums;font-weight:650}
[data-testid="stMetricLabel"] {color:#355452}
.brand {font-weight:750;color:#155d55;letter-spacing:.015em;font-size:1.15rem}
</style>""", unsafe_allow_html=True)
st.markdown('<div class="brand">FitTwin | Training Load Monitoring · V5</div>', unsafe_allow_html=True)
profile_col, reset_col = st.columns([3, 1], vertical_alignment="bottom")
with profile_col:
    st.selectbox("Scenario preset", NAMES, index=NAMES.index("Stable Load"),
                 key="profile", on_change=change_user)
reset_col.button("Reset Demo Data", on_click=reset, width="stretch")
titles = ("Training Load Calculation", "Cold Start & Data Requirements", "Classification & Special Conditions")
st.caption(f"Page {s.page + 1} / 3")
st.title(titles[s.page])
h = s.histories[s.user]
as_of = START + (s.day - 1) * DAY
r = analyze(START, as_of, h.sessions, h.rest, s.thresholds)
st.caption(f"{s.user} · Analysis date {as_of:%d %b %Y}")
(calculation, cold_start, classification)[s.page](h, as_of, r)
st.divider()
prev, nxt, _ = st.columns([1, 1, 4])
prev.button("Previous", disabled=s.page == 0, on_click=s.update, args=({"page": s.page - 1},), width="stretch")
nxt.button("Next", disabled=s.page == 2, on_click=s.update, args=({"page": s.page + 1},), width="stretch")
