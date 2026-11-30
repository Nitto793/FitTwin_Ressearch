import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from algorithm import Session, analyze, total_load
from config import (
    DEFAULTS, ESTIMATED_BASELINE_START_DAY, FULL_CLASSIFICATION_MIN_TRAINING_DAYS, MAX_RATIO,
    PRELIMINARY_MIN_TRAINING_DAYS, STRAIN_WINDOW, TOLERANCE_WINDOW, WEEKLY_COMPARISON_START_DAY,
    Thresholds, number,
)
from demo_data import START, make_history

s = st.session_state


def fmt(value):
    return "N/A" if value is None else f"{float(value):,.2f}"


def whole(value):
    return "N/A" if value is None else f"{round(value):,d}"


def with_unit(value, unit, formatter=whole):
    return "N/A" if value is None else f"{formatter(value)} {unit}"


def cards(items):
    for col, (label, value) in zip(st.columns(len(items)), items):
        col.metric(label, value, border=True)


def quality(r):
    if r.missing:
        st.warning(f"{r.missing} Assumed Rest day(s) since registration. Add missing sessions for a better estimate.")
    if r.incomplete:
        st.warning(f"{r.incomplete} Incomplete Record day(s) since registration. Edit the affected sessions to restore their load.")


def commit():
    s.before.pop(s.user, None)
    st.rerun()


def calculation(h, as_of, r):
    st.caption(f"Current status · {r.status}" + (f" · {r.load_category}" if r.classification_level == "Preliminary" else ""))
    a, b = st.columns([1, 1.6], gap="large")
    with a:
        st.subheader("Session input")
        day = st.date_input("Session date", as_of, min_value=START, max_value=as_of,
                            key=f"entry_{s.user}_{as_of}")
        x, y = st.columns(2)
        mins = x.number_input("Duration (min)", min_value=1, value=45, step=1)
        effort = y.number_input("sRPE (1–10)", 1, 10, 6, step=1)
        y.caption("Session Rating of Perceived Exertion")
        session = Session(day, duration=mins, srpe=effort)
        st.markdown(f"**Session Load**  \n{mins:d} min × {effort:d} = **{whole(session.load)} AU**")
        if st.button("Add session", type="primary"):
            h.add(session)
            commit()
        daily = r.days[(day - START).days]
        st.metric(f"Daily Load · {day:%d %b}", with_unit(daily.load, "AU"), border=True)
    with b:
        st.subheader("Load over time")
        cards([("Strain · AU/day", fmt(r.strain)), ("Tolerance · AU/day", fmt(r.tolerance)),
               ("Load Ratio", fmt(r.ratio))])
        window = r.days[-TOLERANCE_WINDOW:]
        fig = go.Figure(go.Bar(x=[d.day for d in window], y=[None if d.load is None else float(d.load) for d in window],
                               marker_color=["#175e58" if d in window[-STRAIN_WINDOW:] else "#81b4ae" for d in window],
                               hovertemplate="%{x|%d %b} · %{y:,.0f} AU<extra></extra>"))
        fig.update_layout(height=245, margin=dict(l=0, r=8, t=10, b=0), yaxis_title="Daily Load (AU)",
                          yaxis_tickformat=",.0f", xaxis=dict(tickformat="%d %b"), bargap=0.25)
        st.plotly_chart(fig, width="stretch")
        st.caption("Dark bars show the most recent seven days.")
        if any(d.load is None for d in window):
            st.caption("Incomplete days have no load bar. See Training history for the dates.")
    quality(r)
    with st.expander("Calculation Details"):
        for i in range(0, len(window), STRAIN_WINDOW):
            load = total_load(window[i:i + STRAIN_WINDOW])
            st.write(f"Days {i+1}–{min(i+STRAIN_WINDOW,len(window))} · {with_unit(load, 'AU')}")
        loads = [whole(t.load) for t in h.sessions if t.day == day]
        st.write(f"Daily Load ({day:%d %b}) = {' + '.join(loads) or '0'} = {with_unit(daily.load, 'AU')}")
        for label, metric, length in [("Strain", r.strain, STRAIN_WINDOW), ("Tolerance", r.tolerance, TOLERANCE_WINDOW)]:
            st.write(f"{label} = N/A" if metric is None else
                     f"{label} = {whole(metric * length)} / {length} = {fmt(metric)} AU/day")
        if r.ratio is None:
            st.write("Load Ratio = N/A")
        else:
            st.write(f"Load Ratio = ({whole(r.strain * STRAIN_WINDOW)} / {STRAIN_WINDOW}) ÷ "
                     f"({whole(r.tolerance * TOLERANCE_WINDOW)} / {TOLERANCE_WINDOW}) = {fmt(r.ratio)}")
            st.caption(f"Baseline checks and classification use exact values. Tolerance = {r.tolerance} AU/day. "
                       f"Load Ratio = {r.ratio}. Display values are rounded to two decimals.")
    with st.expander("Training history · edit sessions and rest days"):
        st.dataframe(pd.DataFrame([{"Date": d.day, "Day type": d.state, "Daily Load (AU)": whole(d.load)}
                                  for d in reversed(window)]), hide_index=True, width="stretch")
        ids = sorted((i for i,t in enumerate(h.sessions) if t.day <= as_of), key=lambda i: h.sessions[i].day)
        if ids:
            def label(i):
                t = h.sessions[i]
                details = "Incomplete Record" if t.load is None else f"{whole(t.duration)} min × {whole(t.srpe)} · {whole(t.load)} AU"
                return f"{t.day} · {details}"
            i = st.selectbox("Session to edit", ids, format_func=label)
            old = h.sessions[i]
            with st.form(f"edit_{s.user}_{i}_{old}"):
                cols = st.columns(3)
                moved = cols[0].date_input("Date", old.day, min_value=START, max_value=as_of)
                minutes = cols[1].number_input("Minutes", min_value=1, value=int(old.duration) if old.load is not None else None, step=1)
                rate = cols[2].number_input("Effort", 1, 10, int(old.srpe) if old.load is not None else None, step=1)
                if st.form_submit_button("Save changes"):
                    try:
                        updated = Session(moved, old.kind, minutes, rate)
                    except ValueError as exc:
                        st.error(str(exc))
                    else:
                        h.sessions[i] = updated
                        h.rest.discard(moved)
                        commit()
                if st.form_submit_button("Delete session"):
                    h.sessions.pop(i)
                    commit()
        restday = st.date_input("Rest date", as_of, min_value=START, max_value=as_of, key=f"rest_{as_of}")
        if st.button("Confirm rest day", disabled=any(t.day == restday for t in h.sessions)):
            h.rest.add(restday)
            commit()


def set_day(day):
    s.day = day
    s.history_slider = day


def cold_start(h, as_of, r):
    s.history_slider = s.day
    st.slider("History length (days)", 1, TOLERANCE_WINDOW, key="history_slider",
              on_change=lambda: s.update(day=s.history_slider))
    for c, day in zip(st.columns(5), (1, STRAIN_WINDOW, ESTIMATED_BASELINE_START_DAY, WEEKLY_COMPARISON_START_DAY, TOLERANCE_WINDOW)):
        c.button(f"Day {day}", on_click=set_day, args=(day,), width="stretch")
    left, right = st.columns(2)
    left.progress(min(s.day / TOLERANCE_WINDOW, 1.0), text=f"History Days: {s.day} / {TOLERANCE_WINDOW}")
    right.progress(min(r.training_days / FULL_CLASSIFICATION_MIN_TRAINING_DAYS, 1.0),
                   text=f"Training Days: {r.training_days} / {FULL_CLASSIFICATION_MIN_TRAINING_DAYS}")
    right.caption(f"Preliminary: {PRELIMINARY_MIN_TRAINING_DAYS} training days  \nFull: {FULL_CLASSIFICATION_MIN_TRAINING_DAYS} training days")
    st.subheader(r.status)
    st.caption("Compare Stable Load and Sparse Training History using the simulated user menu.")
    values = [("Daily Load", with_unit(r.days[-1].load, "AU"), r.days[-1].load is not None),
              ("Total Load", with_unit(r.total, "AU"), r.total is not None),
              ("Strain", fmt(r.strain)+" AU/day", r.strain is not None),
              ("Estimated Baseline", fmt(r.estimated)+" AU/day", r.estimated is not None),
              ("Weekly Load Comparison", r.weekly.feedback if r.weekly else "", r.weekly is not None and r.weekly.difference is not None),
              ("Tolerance", fmt(r.tolerance)+" AU/day", r.tolerance is not None),
              ("Load Ratio", fmt(r.ratio), r.ratio is not None)]
    rows = [{"Metric": name, "Access": "Available" if ok else "Not Available",
             "Result": val if ok else "N/A"} for name, val, ok in values]
    preliminary = r.classification_level == "Preliminary"
    rows.extend([
        {"Metric": "Preliminary Classification",
         "Access": "Not Required" if r.eligible else "Available" if preliminary else "Not Available",
         "Result": r.load_category if preliminary else "Full classification is available." if r.eligible else r.rule},
        {"Metric": "Full Classification", "Access": "Available" if r.eligible else "Not Available",
         "Result": r.load_category if r.eligible else
         f"Requires {FULL_CLASSIFICATION_MIN_TRAINING_DAYS} training days." if preliminary else r.rule},
    ])
    st.dataframe(pd.DataFrame(rows), hide_index=True, width="stretch")
    if r.weekly:
        w = r.weekly
        st.subheader("Weekly load comparison")
        cards([("Previous 7 days · AU", whole(w.previous)), ("Recent 7 days · AU", whole(w.recent)),
               ("Difference · AU", whole(w.difference)), ("Weekly change", fmt(w.percent)+"%" if w.percent is not None else "N/A")])
        if w.difference is None:
            st.write("An incomplete record affects this comparison.")
        else:
            st.write(f"Weekly load {w.feedback.lower()}." if w.difference else "Weekly load stayed the same.")
    quality(r)


def settings():
    with st.expander("Research Settings"):
        st.markdown("**Ratio Thresholds** · Evaluated — Defaults Retained.  \n"
                    "**Preliminary Classification** · Experimental Feature — For Limited Training History.  \n"
                    "**Low Baseline** · Insufficient Validation Data.")
        fields = ("reduced","increased","marked","low")
        labels = ("Reduced Load Threshold","Increased Load Threshold","Marked Load Increase Threshold","Low Baseline Threshold (AU/day)")
        def reset_thresholds():
            s.thresholds = DEFAULTS
            for f in fields:
                s["cfg_"+f] = getattr(DEFAULTS, f)
        for f in fields:
            s.setdefault("cfg_"+f, float(getattr(s.thresholds, f)))
        vals = [c.number_input(l, min_value=0.0, step=0.01, key="cfg_"+f)
                for c,l,f in zip(st.columns(4, vertical_alignment="bottom"), labels, fields)]
        try:
            s.thresholds = Thresholds(*vals)
        except ValueError as exc:
            st.error(f"{exc} Results use the last valid settings.")
        st.button("Reset to V5 Defaults", on_click=reset_thresholds)


def scale(r, t):
    edges = [0, t.reduced, t.increased, t.marked, min(MAX_RATIO, max(t.marked*1.3, float(r.ratio or 0)*1.1))]
    colors = ("#72a3c0","#5ba89d","#e5bd6d","#d98270")
    fig = go.Figure()
    for i, color in enumerate(colors):
        fig.add_shape(type="rect", x0=edges[i], x1=edges[i+1], y0=0, y1=.3,
                      fillcolor=color, line_width=0)
    if r.ratio is not None:
        fig.add_annotation(x=float(r.ratio), y=.32, text=f"Ratio {fmt(r.ratio)}", showarrow=True,
                           ax=0, ay=-27, arrowhead=2)
    fig.update_layout(height=112, margin=dict(t=4,b=24,l=15,r=30), xaxis=dict(range=[0,edges[-1]],
                      tickformat=".2f", tickvals=sorted(set(edges[:-1])),fixedrange=True), yaxis=dict(visible=False,range=[0,1],fixedrange=True))
    st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    st.caption(f"Reduced < {t.reduced:.2f}   ·   Stable {t.reduced:.2f} to < {t.increased:.2f}   ·   "
               f"Increased {t.increased:.2f} to {t.marked:.2f}   ·   Marked > {t.marked:.2f}")


def classification(h, as_of, r):
    settings()
    r = analyze(START, as_of, h.sessions, h.rest, s.thresholds)
    preset = make_history(s.user)
    if h != preset:
        original = analyze(START, as_of, preset.sessions, preset.rest, s.thresholds)
        st.info(f"Training records edited. Original preset on this date: "
                f"{original.status} (ratio {fmt(original.ratio)}).")
        if st.button("Restore this preset's records"):
            s.histories[s.user] = preset
            commit()
    st.caption("Current status · Edited records" if h != preset else "Current status · Preset records")
    st.header(r.status)
    if r.classification_level == "Preliminary":
        st.markdown(f"**Load Category** · {r.load_category}")
    st.write(r.rule)
    if r.secondary:
        st.info(f"Relative Load Change · {r.secondary}")
    cards([("Strain · AU/day",fmt(r.strain)), ("Tolerance · AU/day",fmt(r.tolerance)),
           ("Load Ratio",fmt(r.ratio)), ("History Days",len(r.days)), ("Training Days",r.training_days)])
    scale(r, s.thresholds)
    st.subheader("Baseline checks")
    checks = [
        (f"History ≥ {TOLERANCE_WINDOW} days", len(r.days) >= TOLERANCE_WINDOW, "Not yet"),
        ("Required load data valid", r.tolerance is not None, "Not yet" if len(r.days) < TOLERANCE_WINDOW else "Incomplete"),
        ("Tolerance > 0.00", r.tolerance is not None and r.tolerance > 0, "N/A" if r.tolerance is None else "Below requirement"),
        (f"Training Days ≥ {PRELIMINARY_MIN_TRAINING_DAYS}", r.training_days >= PRELIMINARY_MIN_TRAINING_DAYS, "Not yet"),
        (f"Tolerance ≥ {s.thresholds.low:.2f} AU/day", r.tolerance is not None and r.tolerance >= number(s.thresholds.low),
         "N/A" if r.tolerance is None else "Below requirement"),
        (f"Training Days ≥ {FULL_CLASSIFICATION_MIN_TRAINING_DAYS}", r.training_days >= FULL_CLASSIFICATION_MIN_TRAINING_DAYS, "Not yet"),
    ]
    for start in (0, 3):
        for col, (label, ok, otherwise) in zip(st.columns(3), checks[start:start+3]):
            col.write(f"**{'Pass' if ok else otherwise}** · {label}")
    quality(r)
    if s.user == "Missing Records":
        st.subheader("Add a missing session")
        gaps = [d.day for d in r.days if d.state == "Assumed Rest"]
        if gaps:
            cols = st.columns(3)
            date = cols[0].selectbox("Missing date", gaps)
            mins = cols[1].number_input("Duration (min)", min_value=1, value=50, step=1)
            rate = cols[2].number_input("sRPE", 1, 10, 10, step=1)
            if st.button("Add missing session",type="primary"):
                s.before[s.user] = (list(h.sessions), set(h.rest), as_of)
                h.add(Session(date, duration=mins, srpe=rate))
                st.rerun()
        if s.user in s.before:
            sessions, rest, date = s.before[s.user]
            if date == as_of:
                old = analyze(START,as_of,sessions,rest,s.thresholds)
                st.dataframe(pd.DataFrame([{"Record":label,"Strain (AU/day)":fmt(v.strain),
                    "Tolerance (AU/day)":fmt(v.tolerance),"Load Ratio":fmt(v.ratio),"Final Status":v.status}
                    for label,v in [("Before",old),("After",r)]]), hide_index=True, width="stretch")
