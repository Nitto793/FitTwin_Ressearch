# FitTwin | Training Load Monitoring V5

A local Streamlit demo with three pages and nine simulated training scenarios. Requires Python 3.10 or later.

## Run

From this folder:

```powershell
python -m pip install -r requirements.txt
python -m streamlit run app.py --server.address 127.0.0.1
```

Run the tests with `python -m pytest -q -p no:cacheprovider`.

## Group demonstration

1. Start with **Stable Load**. The chart uses 2–29 November 2026. Open **Calculation Details** for the weekly totals and exact Ratio. Select 28 November to see a day with multiple sessions. Add a session or use **Training history** to edit, delete or confirm rest.
2. Choose **Next** and try **Day 8** and **Day 14**. At Day 28, compare the Preliminary and Full rows for **Preliminary Classification** and **Stable Load**. The two tiers require 4–7 and at least 8 distinct training days respectively, with valid load and enough Tolerance.
3. Choose **Next**. **Preliminary Classification** should show five training days, Ratio 1.42 and Increased Load. **Sparse Training History** starts with three training days. In **Missing Records**, add the suggested 50 min at sRPE 10 and compare the before/after results. **Research Settings** applies valid temporary thresholds. **Reset to V5 Defaults** restores the formal thresholds.

Edits and settings are shared across pages for the current session. Selecting a new preset opens its Day 28 view. **Reset Demo Data** restores scenarios, dates and settings.

## Integration

`algorithm.py` is independent of Streamlit. Call `analyze(start, as_of, sessions, confirmed_rest, thresholds)` with date-only values, training records and a set of confirmed rest dates. Create new records with `Session(day, duration=30, srpe=5)`. For imported records with known dates but invalid or missing load fields, use `RecordedSession(day, duration=None, srpe=5)` so they remain identifiable as incomplete.

Use `status` for the displayed main status, `load_category` for a valid preliminary or full category, `classification_level` for the tier and `secondary` for relative load change under Low Baseline. Missing and incomplete counts are independent. Preserve exact values until formatting for the UI. Store session and confirmed rest records in the host application, then call the same function after additions, edits or deletions. `config.py` contains the defaults.

[Full V5 algorithm specification](FitTwin_Overtraining_Algorithm_V5.md)
