(() => {
  const el = id => document.getElementById(id);
  const { formatNumber, demoSample, saveActiveAssessment, loadActiveAssessment, readinessNote } = window.FitTwinShared;
  const { icon, renderReadinessGauge, renderContributionChart } = window.FitTwinCharts;

  const initial = JSON.parse(el('initial').textContent);
  const errorMessages = {
    DEEPSEEK_NOT_CONFIGURED: 'No DeepSeek API key is configured. You can still use the local formula.',
    DEEPSEEK_TIMEOUT: 'DeepSeek timed out. Try again or use the local result.',
    DEEPSEEK_CONNECTION_ERROR: 'Could not reach DeepSeek. Check the connection and try again.',
    DEEPSEEK_AUTH_ERROR: 'DeepSeek rejected the credentials. Check the local API key.',
    DEEPSEEK_BALANCE: 'The demo is out of DeepSeek credits. Please let Ethan know. You can still calculate readiness.',
    DEEPSEEK_RATE_LIMITED: 'DeepSeek is rate limiting requests. Try again later.',
    DEEPSEEK_INVALID_OUTPUT: 'The reply did not pass validation. No explanation is shown.',
  };

  let running = false;
  let activeScenario = 'extreme';
  let editableRecord;

  function hydrateIcons() {
    for (const slot of document.querySelectorAll('[data-icon]')) {
      const name = slot.dataset.icon;
      slot.replaceChildren(icon(name, name === 'arrowRight' ? 16 : 18));
    }
  }

  function selectSample(name, customLabel = false) {
    activeScenario = name;
    for (const button of document.querySelectorAll('[data-sample]')) {
      button.setAttribute('aria-pressed', String(button.dataset.sample === name));
    }
    el('sampleNote').textContent = name ? 'Synthetic record' : customLabel ? 'Custom record' : 'Edited record';
    if (name) el('demoInput').value = JSON.stringify(demoSample(name, initial), null, 2);
  }

  function formulaRow(label, value) {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const definition = document.createElement('dd');
    term.textContent = label;
    definition.textContent = value;
    row.append(term, definition);
    return row;
  }

  function narrativeRow(iconName, label, text) {
    const row = document.createElement('div');
    row.className = 'narrative-item';
    const dt = document.createElement('dt');
    dt.append(icon(iconName, 16), document.createTextNode(label));
    const dd = document.createElement('dd');
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  }

  function showCalculation(calculation, record = null) {
    const { research } = calculation;
    const { estimate } = research;
    editableRecord = record;
    showMissingFields(research.missing_inputs, record);
    el('formulaEmpty').hidden = Boolean(estimate);
    el('formulaResult').hidden = !estimate;
    el('estimateAssumption').textContent = estimate ? readinessNote(research) : '';
    el('estimateAssumption').hidden = !el('estimateAssumption').textContent;
    if (!estimate) {
      el('formulaEmpty').textContent = readinessNote(research);
      return;
    }

    renderReadinessGauge(el('demoGauge'), calculation);
    renderContributionChart(el('demoContribs'), calculation, record);

    const { sleep, training_load: load } = calculation.recovery_signals;
    const parts = estimate.adjustments;
    const adjustment = value => value == null ? 'Left out of estimate' : `${value > 0 ? '+' : ''}${value.toFixed(3)}`;
    const used = estimate.imputed_inputs;

    el('scoreLedger').replaceChildren(
      formulaRow('Personal baseline', estimate.baseline.toFixed(2)),
      formulaRow(`Last night's sleep (${formatNumber(used.sleep?.value ?? sleep.hours, 2)} h)`, adjustment(parts.sleep)),
      formulaRow(`72-hour load (${formatNumber(used.training_load?.value ?? load?.observed_weighted_load, 2)} sRPE)`, adjustment(parts.training_load)),
      formulaRow('Prior-day soreness', adjustment(parts.prior_day_soreness)),
    );

    const stress = estimate.stress_test_score != null && (research.very_short_sleep || research.very_high_load);
    el('stressNote').hidden = !stress;
    el('stressNote').textContent = stress
      ? `Stress test: ${estimate.stress_test_score.toFixed(2)} / 10 with extra penalties for sleep (${adjustment(parts.extra_sleep)}) and load (${adjustment(parts.extra_load)}). These penalties are experimental.`
      : '';
  }

  function showMissingFields(missing, record) {
    const form = el('missingDataForm');
    form.reset();
    el('missingData').open = false;
    el('missingData').hidden = !missing.length;
    for (const [id, field] of Object.entries({ missingSleep: 'sleep', missingSoreness: 'prior_day_soreness', missingTraining: 'training_load' })) {
      el(id).hidden = !missing.includes(field);
    }
    el('missingDataError').hidden = true;
    const incomplete = el('incompleteSessions');
    incomplete.replaceChildren();
    if (!missing.includes('training_load')) return;
    const history = record.training_history;
    const start = Date.parse(history?.as_of) - 72 * 3600000;
    const sessions = history?.sessions ?? [];
    el('confirmRest').hidden = sessions.some(session => Date.parse(session.ended_at) >= start);
    sessions.forEach((session, index) => {
      if (Date.parse(session.ended_at) < start || (session.duration_minutes != null && session.session_rpe != null)) return;
      const fields = document.createElement('fieldset');
      fields.className = 'session-fields';
      const legend = document.createElement('legend');
      legend.textContent = `Workout ended ${new Date(session.ended_at).toLocaleString('en-GB')}`;
      fields.append(legend);
      if (session.duration_minutes == null) addSessionField(fields, `duration-${index}`, 'Duration (minutes)', 1, 1440);
      if (session.session_rpe == null) addSessionField(fields, `effort-${index}`, 'Effort (0 to 10)', 0, 10);
      incomplete.append(fields);
    });
  }

  function addSessionField(container, name, caption, min, max) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    label.textContent = caption;
    Object.assign(input, { type: 'number', name, min, max, step: 'any' });
    label.append(input);
    container.append(label);
  }

  function applyWorkoutFields(record, values) {
    const endedAt = values.get('endedAt');
    const duration = values.get('duration');
    const effort = values.get('effort');
    const hasNewSession = Boolean(endedAt || duration || effort);
    const rest = !el('confirmRest').hidden && values.has('rest');
    const confirm = values.has('complete');
    const history = record.training_history ?? {
      as_of: record.lift?.as_of ?? new Date().toISOString(),
      complete: false,
      sessions: [],
    };
    const assessmentTime = Date.parse(history.as_of);
    const from = assessmentTime - 72 * 3600000;
    if (rest && hasNewSession) throw Error('Choose either to add a workout or to confirm that you rested.');
    if (hasNewSession) {
      if (!endedAt || !duration || !effort) throw Error('Enter the end time, duration and effort for the new workout, or leave it blank.');
      const end = Date.parse(endedAt);
      if (!(end >= from && end <= assessmentTime)) throw Error('The workout must end within the 72 hours before this assessment.');
      if (history.sessions.some(session => Date.parse(session.ended_at) === end)) throw Error('A workout with that end time is already logged.');
      history.sessions.push({ ended_at: new Date(end).toISOString(), duration_minutes: Number(duration), session_rpe: Number(effort) });
    }
    let edited = false;
    history.sessions.forEach((session, index) => {
      for (const [name, field] of [['duration', 'duration_minutes'], ['effort', 'session_rpe']]) {
        const value = values.get(`${name}-${index}`);
        if (value == null || value === '') continue;
        session[field] = Number(value);
        edited = true;
      }
    });
    const recent = history.sessions.filter(session => Date.parse(session.ended_at) >= from);
    if (confirm && !rest && !recent.length) throw Error('Use the rest option to confirm a window without workouts.');
    if (confirm && recent.some(session => session.duration_minutes == null || session.session_rpe == null)) {
      throw Error('Fill in the remaining durations and effort ratings before marking the log complete.');
    }
    if (rest || confirm) history.complete = true;
    if (rest || confirm || hasNewSession || edited) record.training_history = history;
  }

  function showExplanation(explanation) {
    el('modelLabel').textContent = explanation?.model ?? '';
    const summary = document.createElement('p');
    const output = el('modelOutput');
    if (!explanation?.narrative) {
      summary.className = explanation ? 'notice' : 'subtle';
      summary.textContent = explanation
        ? errorMessages[explanation.error] ?? 'DeepSeek is unavailable. The formula result is still shown.'
        : 'Calculated locally. Choose "Explain with DeepSeek" to interpret this record.';
      output.replaceChildren(summary);
      return;
    }
    const narrative = explanation.narrative;
    summary.textContent = narrative.summary;
    const list = document.createElement('dl');
    list.className = 'narrative-dl';
    list.append(
      narrativeRow('sleep', 'Sleep', narrative.sleep),
      narrativeRow('load', 'Recent workouts', narrative.training_load),
      narrativeRow('soreness', 'Yesterday\'s soreness', narrative.prior_day_soreness),
      narrativeRow('readiness', 'What this can tell you', narrative.limitation),
    );
    output.replaceChildren(summary, list);
  }

  function resetResults() {
    el('formulaEmpty').textContent = 'Run the formula to see how each input changes the score.';
    el('formulaEmpty').hidden = false;
    el('formulaResult').hidden = true;
    el('estimateAssumption').hidden = true;
    el('missingData').hidden = true;
    el('modelLabel').textContent = '';
    const prompt = document.createElement('p');
    prompt.className = 'subtle';
    prompt.textContent = 'Choose "Explain with DeepSeek" to see what shaped this score.';
    el('modelOutput').replaceChildren(prompt);
    el('rawPanel').hidden = true;
    el('demoError').hidden = true;
    el('demoStatus').textContent = '';
  }

  async function run(withModel) {
    if (running) return;
    resetResults();
    let input;
    try {
      input = JSON.parse(el('demoInput').value);
    } catch {
      el('demoError').textContent = 'Invalid JSON. Check the braces, commas and double quotes.';
      el('demoError').hidden = false;
      return;
    }

    running = true;
    el('demoInput').readOnly = true;
    for (const button of document.querySelectorAll('#demoForm button, [data-sample]')) button.disabled = true;
    el('demoStatus').textContent = withModel ? 'Waiting for DeepSeek...' : 'Calculating...';

    try {
      const response = await fetch(`/api/recovery/${withModel ? 'analyze' : 'estimate'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const payload = await response.json();
      if (!response.ok) {
        const fields = payload.error?.fields?.map(item => item.field).filter(Boolean) ?? [];
        throw Error(fields.length ? `Check these fields: ${[...new Set(fields)].join(', ')}` : 'Could not process this record. Enter a valid JSON object.');
      }
      const calculation = withModel ? payload.calculation : payload;
      const explanation = withModel ? payload.explanation : null;
      showCalculation(calculation, input);
      showExplanation(explanation);
      saveActiveAssessment({ scenario: activeScenario, record: input, calculation, explanation });

      el('rawResponse').textContent = JSON.stringify(payload, null, 2);
      el('rawPanel').hidden = false;
      let status = 'Local calculation complete.';
      if (explanation?.source === 'deepseek') status = 'Explanation ready.';
      else if (explanation?.error === 'DEEPSEEK_BALANCE') status = 'DeepSeek credits exhausted.';
      else if (withModel) status = 'DeepSeek explanation unavailable.';
      el('demoStatus').textContent = status;
    } catch (error) {
      el('demoStatus').textContent = '';
      el('demoError').textContent = error instanceof TypeError ? 'Could not reach the local server. Check that it is running.' : error.message;
      el('demoError').hidden = false;
    } finally {
      running = false;
      el('demoInput').readOnly = false;
      for (const button of document.querySelectorAll('#demoForm button, [data-sample]')) button.disabled = false;
    }
  }

  for (const button of document.querySelectorAll('[data-sample]')) {
    button.addEventListener('click', () => {
      selectSample(button.dataset.sample);
      run(false);
    });
  }

  el('demoInput').addEventListener('input', () => {
    selectSample(null);
    resetResults();
  });
  el('demoForm').addEventListener('submit', event => {
    event.preventDefault();
    run(true);
  });
  el('localButton').addEventListener('click', () => run(false));

  el('missingDataForm').addEventListener('submit', event => {
    event.preventDefault();
    if (running || !editableRecord) return;
    const record = structuredClone(editableRecord);
    const values = new FormData(event.currentTarget);
    const error = el('missingDataError');
    error.hidden = true;
    try {
      if (!el('missingSleep').hidden && values.get('sleep') !== '') record.sleep_hours = Number(values.get('sleep'));
      if (!el('missingSoreness').hidden && values.get('soreness') !== '') record.prior_day_soreness_pmdata = Number(values.get('soreness'));
      if (!el('missingTraining').hidden) applyWorkoutFields(record, values);
      if (JSON.stringify(record) === JSON.stringify(editableRecord)) throw Error('Add a value to update the estimate.');
      selectSample(null);
      el('demoInput').value = JSON.stringify(record, null, 2);
      run(false);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
    }
  });

  hydrateIcons();
  const saved = loadActiveAssessment();
  if (saved?.record) {
    selectSample(saved.scenario ?? null, !saved.scenario);
    el('demoInput').value = JSON.stringify(saved.record, null, 2);
  } else {
    selectSample('extreme');
  }
  run(false);
})();
