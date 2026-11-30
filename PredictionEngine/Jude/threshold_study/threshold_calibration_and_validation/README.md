# FitTwin Step 5

The [Chinese research report](results/step5_report.md) covers the regression study, training-day gates, nested threshold calibration, frozen holdout and external evaluation. All inputs are existing Parquet files and CSV summaries one directory up. The original research and demo are separate from this project.

## Offline reproduction on this workstation

Use the installed Python environment recorded in [versions.json](results/logs/versions.json). The parent project supplies its local DuckDB package and canonical rolling/classification functions. No download or installation step is required on this machine.

```powershell
cd "C:\Users\Qbz64\Documents\ChatGPT\GRP-Fitness\threshold_study\step5"
$replica = Join-Path 'reproductions' (Get-Date -Format 'yyyyMMdd-HHmmss')
python run_all.py --output $replica
```

A reproduction writes to a new directory, including its own lock and receipts. Frozen statistical rules and the existing participant split are reused. Timestamps and derived lock hashes identify the particular run. A reproduction of the same evaluation is not new independent validation. To inspect and retest the delivered results without refitting or reading holdout outcomes for model selection:

```powershell
python -m pytest -q tests -p no:cacheprovider
python -m pytest -q ../tests -p no:cacheprovider
```

## Inputs and stages

1. `calibration_protocol.json` records the selection rules, candidate grid, the 0.05-point engineering reference, sample support and sampling design. `preflight.py` checks the Development panel against its original session and wellness records. The end-of-day prediction target is feedback on the following calendar day.
2. `develop.py` fits M0–M9, grouped out-of-fold predictions, participant-clustered OLS intervals and random-intercept models. `regression.py` ranks fixed candidates inside training data, evaluates the selection procedure on five outer groups and refits the prespecified comparators using Development. The frozen estimators, JSON candidate lock and its SHA-256 are in results.
3. `validate.py` checks the lock, participant-split hash and fitted-model hash. It evaluates held-out participants and external PMData with the frozen estimators. Separate gate comparisons use SoccerMon Development training only. Feedback association tables use all eligible matched feedback days; prediction comparisons also require current-day fatigue.
4. `history.py` reads full-population coverage summaries, computes new-window and new-user distributions, tier membership, and paired missing-day simulations. Large proxy cohorts use whole-population coverage and distinct frequency-stratified simulation samples. Each participant's masks are shared across gates and all examined cuts within a simulation.
5. `publish.py` reads experimental results to build the figures, parameter recommendations and Markdown report. The output contains direct and proxy series with distinct load-type labels.

## Reading the tables

- `user_mae` is the arithmetic mean of participant MAEs. `gain` is reference MAE minus evaluated MAE; positive favors the evaluated model. Default reference is M5 in the model-performance tables, and default M9 in the fixed-candidate ranking. Intervals use 2,000 participant draws unless otherwise labelled.
- `regression_model_comparison.csv` labels in-sample and OOF results. `regression_predictions.csv` is long-format: each participant-date appears once per model per outcome and analysis scope. Fold identifies the model that did not train on that person.
- `context=full_development` in candidate tables refers to the full Development CV used to fix the lock. `outer_N_inner` uses only that outer fold's training participants. In participant coverage, fold 0 describes the complete calibration cohort for that context, folds 1–5 describe its validation partitions. `candidate_vs_default.csv` evaluates selection using untouched outer-fold observations.
- `training_days_coverage.csv` uses eligible users divided by all observed users and eligible windows divided by full-length windows. `new_users` means people who never met the complete default gate; `new_windows` counts dates admitted by relaxing 8. `configuration=common` always refers to original 8-day-eligible windows. `own` uses each gate's eligible windows. For each missing-data replication, changed + unchanged + lost equals n. Transition tables pool 100 repetitions. High-load downgrade uses originally high categories still eligible after omission. Repeated exposure windows do not represent independent people.
- SoccerMon Holdout only appears in final validation outputs. PMData is exploratory transfer. The best continuous comparator is selected among M6/M7/M8, all conditional on current fatigue. Fit20 and Running have no fatigue targets here.
