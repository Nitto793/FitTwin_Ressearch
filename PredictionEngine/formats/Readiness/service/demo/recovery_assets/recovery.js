(() => {
  const el = id => document.getElementById(id);
  const show = (id, text) => { el(id).textContent = text; };
  const { formatNumber: format, formatSigned: signed, describeDifference, logSample, saveActiveAssessment, readinessNote } = window.FitTwinShared;
  const { icon, renderSleepComparison, renderLoadDecayChart } = window.FitTwinCharts;

  const baseSample = JSON.parse(el('initial').textContent);
  const statusLabels = { below_recent_range: 'below', within_recent_range: 'within', above_recent_range: 'above' };
  const exerciseLabels = { barbell_bench_press: 'Barbell bench press', back_squat: 'Barbell back squat', other: 'Selected lift' };
  const dateLabel = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' });

  let activeScenario = 'regular';
  let records = null;
  let revision = 0;

  function hydrateIcons() {
    for (const slot of document.querySelectorAll('[data-icon]')) {
      slot.replaceChildren(icon(slot.dataset.icon, 18));
    }
  }

  function showSignals(signals, research) {
    const { sleep, training_load: load } = signals;
    show('sleepValue', format(sleep.hours));
    el('sleepUnit').hidden = sleep.hours == null;
    show(
      'sleepBasis',
      sleep.hours == null
        ? 'No sleep record for last night'
        : sleep.difference_hours == null
          ? 'No personal sleep average available'
          : describeDifference(sleep.difference_hours, sleep.typical_hours, 'h', 'above', 'below'),
    );
    renderSleepComparison(el('sleepChart'), sleep, research);

    const weightedLoad = load?.observed_weighted_load;
    show('loadValue', format(weightedLoad));
    el('loadUnit').hidden = weightedLoad == null;
    show(
      'loadBasis',
      !load
        ? 'No 72-hour training log supplied'
        : !load.complete
          ? (weightedLoad == null ? 'Incomplete log; load is unknown' : 'Partial load only; no baseline comparison')
          : load.difference == null
            ? 'No personal load average available'
            : describeDifference(load.difference, load.typical_weighted_load, 'sRPE', 'above', 'below'),
    );
    renderLoadDecayChart(el('loadChart'), load, research);

    const observed = [];
    if (research.very_short_sleep) observed.push(`Last night's sleep: ${format(sleep.hours)} h`);
    if (research.very_high_load) {
      observed.push(
        research.load_ratio == null
          ? 'Recent load is well above your average'
          : `Recent load: ${format(research.load_ratio)} times your average`,
      );
    }
    show('notice', observed.join('. '));
    el('notice').hidden = observed.length === 0;
    el('sleepValue').classList.toggle('extreme', research.very_short_sleep);
    el('loadValue').classList.toggle('extreme', research.very_high_load);
  }

  function drawRuler(lift) {
    const range = lift?.observed_range_reps;
    el('ruler').hidden = !range;
    if (!range) return;
    const [low, high] = range;
    const observed = lift.observed_reps;
    const start = Math.max(0, Math.min(low, observed ?? low) - 2);
    const end = Math.max(high, observed ?? high, start + 5) + 2;
    const position = value => `${8 + 84 * (value - start) / (end - start)}%`;
    el('repRange').style.left = position(low);
    el('repRange').style.right = `calc(100% - ${position(high)})`;
    const ticks = [];
    const steps = Math.max(1, Math.ceil((end - start) / 6));
    for (let index = 0; index <= 6; index++) {
      const value = start + index * steps;
      if (value > end) break;
      const tick = document.createElement('span');
      tick.className = 'tick';
      tick.style.left = position(value);
      tick.textContent = format(value, 0);
      ticks.push(tick);
    }
    el('repTicks').replaceChildren(...ticks);
    el('todayMarker').hidden = observed == null;
    if (observed != null) {
      el('todayMarker').style.left = position(observed);
      show('todayLabel', `Today: ${format(observed, 0)}`);
    }
    show('rangeLabel', `Recent range: ${format(low, 0)}${low === high ? '' : ` to ${format(high, 0)}`} reps (median ${format(lift.typical_reps)})`);
  }

  function showLift(lift) {
    show('liftTitle', lift ? exerciseLabels[lift.exercise] ?? lift.exercise : 'No reference lift');
    show('liftLoad', lift ? `${format(lift.load_kg, 2)} kg` : '');
    show('liftContext', lift ? `Comparable sessions in 90 days: ${lift.reference_sets}` : '');
    const reps = lift?.observed_reps;
    let summary = 'Log first sets with the same lift, equipment and weight to build a reference.';
    if (lift) {
      if (!lift.observed_range_reps) summary = `${reps == null ? '' : `Reps today: ${format(reps, 0)}. `}At least three comparable sessions are needed.`;
      else if (reps == null) summary = 'Enter your reps after the first set to see where they fall.';
      else summary = `Today's first set (${format(reps, 0)}) falls ${statusLabels[lift.status]} your recent range.`;
    }
    show('liftSummary', summary);
    show(
      'protocol',
      !lift
        ? ''
        : lift.effort_matched
          ? `Reference sets match your target reps in reserve (RIR ${lift.target_rir}). Use the same technique and stopping point today.`
          : 'Effort was not matched. Stopping earlier can change the rep count.',
    );
    el('repForm').hidden = !lift;
    el('reps').value = reps ?? '';
    drawRuler(lift);
  }

  function showTraining(load, bout, context) {
    show('loadCoverage', load ? `${load.sessions_with_load} of ${load.sessions} logged sessions scored` : '');
    show(
      'loadIntro',
      !load
        ? 'No 72-hour training log supplied.'
        : !load.sessions
          ? (load.complete ? 'Confirmed rest: no sessions in the past 72 hours.' : 'No sessions logged; training load is unknown.')
          : 'More recent sessions carry more weight.',
    );
    el('ledger').hidden = !load?.sessions;
    const rows = (load?.contributions ?? []).map(session => {
      const row = document.createElement('tr');
      row.insertCell().textContent = `${format(session.hours_ago)} h`;
      row.insertCell().textContent = `${format(session.duration_minutes)} x ${format(session.session_rpe)}`;
      row.insertCell().textContent = format(session.weighted_load);
      return row;
    });
    el('sessions').replaceChildren(...rows);
    show('boutHeading', bout ? `Last session: ${exerciseLabels[bout.exercise]}` : 'Previous session');
    let detail = 'No set or effort records for the last session of this lift.';
    if (bout) {
      const effort = bout.sets_with_rir
        ? `Of ${bout.sets_with_rir} sets with effort recorded, ${bout.near_failure_sets} ended with at most one rep in reserve.`
        : 'Reps in reserve were not recorded.';
      const caveat = bout.status === 'possible_residual_fatigue' ? ' Compare a familiar first set to check today\'s performance.' : '';
      detail = `Ended ${format(bout.hours_since_end)} h ago. ${effort}${caveat}`;
    }
    show('bout', detail);
    const facts = [];
    if (context.training_load_last_24h != null) facts.push(`Unweighted 24-hour load: ${format(context.training_load_last_24h)} sRPE`);
    if (context.hours_since_last_training != null) facts.push(`Time since last session: ${format(context.hours_since_last_training)} h`);
    show('context', facts.join('. '));
    el('context').hidden = !facts.length;
  }

  function showResearch(research) {
    const result = research.estimate;
    el('researchScores').hidden = !result;
    if (!result) {
      show('researchBreakdown', readinessNote(research));
      return;
    }
    show('baselineScore', result.baseline.toFixed(2));
    show('standardScore', result.standard_score.toFixed(2));
    show('stressScore', result.stress_test_score == null ? 'Unavailable' : result.stress_test_score.toFixed(2));
    const adjustment = result.adjustments;
    const note = readinessNote(research);
    const breakdown = `Formula adjustments: sleep ${signed(adjustment.sleep)}, load ${signed(adjustment.training_load)}, prior-day soreness ${signed(adjustment.prior_day_soreness)}.`;
    show(
      'researchBreakdown',
      note ? `${note} ${breakdown}` : `${breakdown} Stress test only: extra sleep adjustment ${signed(adjustment.extra_sleep)}, extra load adjustment ${signed(adjustment.extra_load)}.`,
    );
  }

  function render(result, data) {
    const asOf = data.training_history?.as_of ?? data.lift?.as_of;
    show('recordDate', asOf ? dateLabel.format(new Date(asOf)) : 'Training record');
    showSignals(result.recovery_signals, result.research);
    showLift(result.exercise_performance);
    showTraining(result.recovery_signals.training_load, result.recent_exercise, result.recorded_context);
    showResearch(result.research);
  }

  function errorAt(id, message = '') {
    show(id, message);
    el(id).hidden = !message;
  }

  async function update(data, scenario = activeScenario, errorId = 'error') {
    const request = ++revision;
    errorAt('error');
    errorAt('recordError');
    try {
      const response = await fetch('/api/recovery/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) {
        const fields = result.error?.fields?.map(issue => issue.field).filter(Boolean) ?? [];
        throw new Error(fields.length ? `Check these fields: ${[...new Set(fields)].join(', ')}` : 'Could not read the record. Check your input and try again.');
      }
      if (request !== revision) return;
      render(result, data);
      records = data;
      activeScenario = scenario;
      saveActiveAssessment({ scenario, record: data, calculation: result });
      show('source', scenario == null ? 'Custom record' : 'Synthetic record');
      for (const button of document.querySelectorAll('[data-scenario]')) {
        button.setAttribute('aria-pressed', String(button.dataset.scenario === scenario));
      }
      el('records').value = JSON.stringify(records, null, 2);
      show('announcement', ['Record updated', el('notice').textContent, el('liftSummary').textContent].filter(Boolean).join('. '));
    } catch (error) {
      if (request === revision) {
        errorAt(errorId, error instanceof TypeError ? 'Could not reach the local server. Check that it is running.' : error.message);
      }
    }
  }

  function setReps(reps) {
    if (!records?.lift) return;
    const data = structuredClone(records);
    data.lift.observed_reps = reps;
    update(data);
  }

  for (const button of document.querySelectorAll('[data-scenario]')) {
    button.addEventListener('click', () => update(logSample(button.dataset.scenario, baseSample), button.dataset.scenario));
  }
  el('repForm').addEventListener('submit', event => {
    event.preventDefault();
    setReps(el('reps').value === '' ? null : Number(el('reps').value));
  });
  el('clearReps').addEventListener('click', () => setReps(null));
  el('researchLink').addEventListener('click', () => { el('research').open = true; });
  el('logForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      update(JSON.parse(el('records').value), null, 'recordError');
    } catch {
      errorAt('recordError', 'Invalid JSON. Check the braces, commas and double quotes.');
    }
  });
  el('resetRecords').addEventListener('click', () => {
    el('records').value = JSON.stringify(records ?? logSample(activeScenario, baseSample), null, 2);
    errorAt('recordError');
  });

  hydrateIcons();
  update(logSample(activeScenario, baseSample));
})();
