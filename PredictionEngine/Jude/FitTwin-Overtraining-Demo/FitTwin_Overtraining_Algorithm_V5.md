# FitTwin Training Load Monitoring V5

## 1. Algorithm Overview

FitTwin uses a training log to describe recent load relative to the last four weeks. A baseline check determines whether the output is preliminary or full. A data-quality message can appear alongside any status.

## 2. Input Data

Enter a calendar date, a positive whole number of minutes and a whole sRPE score from 1 to 10. sRPE stands for Session Rating of Perceived Exertion. Several sessions may share a date. The analysis uses records between registration and the selected analysis date, including both dates. A day with at least one valid session counts once as a training day.

## 3. Final Parameters

| Parameter | Default |
|---|---:|
| Strain window | 7 days |
| Tolerance window | 28 days |
| Estimated Baseline | Days 8–27, at least 3 training days |
| Weekly Load Comparison starts | Day 14 |
| Preliminary Classification | 4–7 training days in the last 28 days |
| Full Classification | At least 8 training days in the last 28 days |
| Ratio thresholds | 0.8 / 1.3 / 1.5 |
| Low Baseline threshold | 20 AU/day |

Research Settings changes the current demo session. The formal defaults live in `config.py`. Alternate cutoffs must satisfy `0 ≤ Reduced < Increased < Marked ≤ 4`, with a finite positive baseline threshold.

## 4. Core Calculation

```text
Session Load = Duration × sRPE
Daily Load = Sum of Session Loads for that date
Strain = Last 7 Days Total Load / 7
Tolerance = Last 28 Days Total Load / 28
Load Ratio = Strain / Tolerance
```

Session and daily load use AU. Strain and tolerance use AU/day. Both calendar windows end on the analysis date. The last 28 days include the last 7. With complete nonnegative loads and positive tolerance, the ratio ranges from 0 to 4. The engine uses exact fractions for calculation and decisions. The demo rounds displayed averages, ratios and percentages to two decimal places.

## 5. Cold Start

| History | Metrics added |
|---|---|
| Day 1–6 | Daily Load and Total Load |
| Day 7+ | Strain |
| Day 8–27 with 3 training days | Estimated Baseline |
| Day 14+ | Weekly Load Comparison |
| Day 28+ | Tolerance and, with positive valid tolerance, Load Ratio |
| Day 28+ with enough days and valid baseline | Preliminary or Full Classification |

Day 1 is the registration date. Estimated Baseline equals total load since registration divided by history days. It expires after Day 27. Ratio always uses 28-day Tolerance.

Weekly Difference equals the recent seven-day total minus the previous seven-day total. Weekly Change equals the difference divided by the previous total × 100. When the previous total is zero, the percentage is N/A. Both totals, the difference and its direction can still be shown.

## 6. Rest Days and Missing Records

| Day label | Treatment |
|---|---|
| Training Day | Sum all valid sessions on a complete date |
| Confirmed Rest | Explicit rest, 0 AU |
| Assumed Rest | No record after registration, 0 AU with a reminder |
| Incomplete Record | A session has missing or invalid duration or sRPE. Daily load is N/A. |

A session record takes precedence over a rest mark on the same date. A day with both valid and invalid sessions counts as a known training day, with unknown daily load. An incomplete day makes every metric that needs its load unavailable. For instance, an incomplete day 10 days ago affects Tolerance and the earlier week of the Weekly Comparison, while Strain remains available. Editing the record restores affected metrics. An incomplete day outside the last 28 days can still affect Total Load since registration.

## 7. Four-level Classification

| Exact Load Ratio | Load category |
|---|---|
| Below 0.8 | Reduced Load |
| 0.8 to below 1.3 | Stable Load |
| 1.3 through 1.5 | Increased Load |
| Above 1.5 | Marked Load Increase |

Preliminary and full classifications use the same boundaries. For example, an exact ratio of 1.2999 belongs to Stable Load. Calculation Details shows the exact fraction used.

## 8. Preliminary Classification

With a complete 28-day window, 4–7 distinct training days and Tolerance of at least 20 AU/day, the main status is **Preliminary Classification**. The load category appears separately. The message reads **Limited training history. This result is preliminary.** The tier describes the amount of recorded training history. Statistical confidence has not been estimated for this tier.

## 9. Final Decision Logic

1. Under 28 history days gives a cold-start status and the metrics available on that date.
2. Missing or invalid load in the required window gives Incomplete Data.
3. Zero Tolerance gives No Baseline and N/A Ratio.
4. Fewer than 4 training days gives Sparse Training History. A valid Ratio can still be shown.
5. Positive Tolerance below 20 AU/day gives Low Baseline, with the ratio category shown as Relative Load Change.
6. Four to seven training days gives Preliminary Classification with a separate load category.
7. Eight or more training days gives Full Classification. The category is the main status.

Assumed Rest and Incomplete Record messages are tracked separately from the decision.

## 10. Worked Examples

- **Stable Load.** Four weekly totals of 700, 1,000, 800 and 1,100 AU come from 12 training dates. Strain is 157.14 AU/day, Tolerance is 128.57 AU/day and Ratio is 1.22. The tier is Full.
- **Preliminary Classification.** Sessions on days 3, 10, 17, 20 and 26 contribute 150, 150, 180, 165 and 355 AU. All other days are confirmed rest. Strain is 355 / 7 = 50.71 AU/day. Tolerance is 1,000 / 28 = 35.71 AU/day. Ratio is 1.42. The load category is Increased Load.
- **Low Baseline.** The 12-day preset has 504 AU in 28 days and 252 AU in the last seven days. Strain is 36.00 AU/day, Tolerance is 18.00 AU/day and Ratio is 2.00. The main status is Low Baseline and Relative Load Change is Marked Load Increase.

## 11. Research Evidence

SoccerMon and PMData supplied direct sRPE load and self-reported fatigue. Fit20 and Long-distance Running supplied proxy loads to study history coverage and the stability of the ratio. Proxies use their own units.

Step 5 compared ten regression models and candidate thresholds. Development cross-validation and the locked Holdout evaluation gave insufficient evidence to change the default Ratio thresholds. Lower training-day requirements increased coverage for low-frequency users, motivating a separate 4–7 day tier. Validation data near 20 AU/day remained scarce. The demo runs calendar calculations only. The regression models were used for research.

- [Preliminary research report](../threshold_study/results/threshold_study_report.md)
- [Step 5 regression and calibration report](../threshold_study/step5/results/step5_report.md)
- [Locked Step 5 research configuration](../threshold_study/step5/results/locked_candidate.json)

## 12. Limitations

Assumed Rest can hide unlogged training. Incomplete records can block an entire rolling window. The preliminary tier and the 20 AU/day engineering threshold need more validation, particularly in low-frequency training. The data support a description of logged training load. Diagnosing Overtraining Syndrome requires clinical evidence beyond these metrics.
