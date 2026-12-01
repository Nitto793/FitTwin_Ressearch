(() => {
  const el = id => document.getElementById(id);
  const { formatNumber, describeDifference, demoSample, saveActiveAssessment, loadActiveAssessment, readinessNote } = window.FitTwinShared;
  const {
    icon,
    renderReadinessGauge,
    renderContributionChart,
    renderSleepComparison,
    renderLoadDecayChart,
    renderSorenessScale,
  } = window.FitTwinCharts;

  const initial = JSON.parse(el('initial').textContent);
  const dateLabel = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' });
  const maxHistoryTurns = 4;
  const scenarioLabels = { extreme: 'Extreme record', regular: 'Typical record', missing: 'Missing data record' };
  const statusTitles = {
    answered: 'Answered',
    partial: 'Based on your records',
    out_of_scope: 'Out of scope',
    withheld: 'Withheld for safety',
    unavailable: 'Service unavailable',
  };

  let activeScenario = 'extreme';
  let currentAssessment = null;
  let estimateRevision = 0;
  let questionRequest = null;
  let questionHistory = [];

  function hydrateIcons() {
    for (const slot of document.querySelectorAll('[data-icon]')) {
      const name = slot.dataset.icon;
      slot.replaceChildren(icon(name, name === 'arrowRight' ? 16 : 18));
    }
  }

  function updateScenarioButtons(scenario, hasCustomRecord = false) {
    for (const button of document.querySelectorAll('[data-sample]')) {
      button.setAttribute('aria-pressed', String(button.dataset.sample === scenario));
    }
    el('recordSource').textContent = scenario ? 'Synthetic record' : hasCustomRecord ? 'Custom record' : 'Edited record';
  }

  function showError(message = '') {
    el('askPageError').textContent = message;
    el('askPageError').hidden = !message;
  }

  function renderTelemetry(record, calculation) {
    renderReadinessGauge(el('askGauge'), calculation);
    renderContributionChart(el('askContribs'), calculation, record);

    const estimate = calculation?.research?.estimate;
    const research = calculation?.research;
    el('baselineMeta').textContent = estimate
      ? `Personal baseline ${estimate.baseline.toFixed(2)} / 10`
      : 'Research formula';

    const note = estimate ? readinessNote(research) : '';
    el('askEstimateAssumption').textContent = note;
    el('askEstimateAssumption').hidden = !note;
    const stress = estimate?.stress_test_score != null && (research?.very_short_sleep || research?.very_high_load);
    el('askStressNote').hidden = !stress;
    if (stress) {
      const parts = estimate.adjustments;
      const extraSleep = parts.extra_sleep != null ? `${parts.extra_sleep.toFixed(2)} sleep` : '0 sleep';
      const extraLoad = parts.extra_load != null ? `${parts.extra_load.toFixed(2)} load` : '0 load';
      el('askStressNote').textContent = `Stress test estimate: ${estimate.stress_test_score.toFixed(2)} / 10 with experimental penalties (${extraSleep}, ${extraLoad}). These extra penalties are unvalidated.`;
    }

    const asOf = record.training_history?.as_of ?? record.lift?.as_of;
    el('recordDateMeta').textContent = asOf ? dateLabel.format(new Date(asOf)) : '';

    // Sleep metric
    const sleep = calculation.recovery_signals.sleep;
    const sleepStatEl = el('sleepStat');
    sleepStatEl.textContent = sleep.hours == null ? 'Missing' : `${formatNumber(sleep.hours)} h`;
    sleepStatEl.classList.toggle('is-warning', Boolean(research?.very_short_sleep));
    el('sleepSub').textContent = sleep.hours == null
      ? 'No sleep record for last night.'
      : sleep.difference_hours == null
        ? 'No personal sleep average available.'
        : describeDifference(sleep.difference_hours, sleep.typical_hours, 'h', 'above', 'below');
    renderSleepComparison(el('askSleepChart'), sleep, research);

    // 72-hour weighted load metric
    const load = calculation.recovery_signals.training_load;
    const loadStatEl = el('loadStat');
    loadStatEl.textContent = load?.observed_weighted_load == null ? 'Missing' : `${formatNumber(load.observed_weighted_load)} sRPE`;
    loadStatEl.classList.toggle('is-warning', Boolean(research?.very_high_load));
    if (!load) {
      el('loadSub').textContent = 'No 72-hour training history supplied.';
    } else if (!load.complete) {
      el('loadSub').textContent = load.observed_weighted_load == null
        ? 'Incomplete training log; 72-hour load is unknown.'
        : 'Partial training log; baseline comparison unavailable.';
    } else if (load.difference == null) {
      el('loadSub').textContent = 'No personal load average available.';
    } else {
      el('loadSub').textContent = describeDifference(load.difference, load.typical_weighted_load, 'sRPE', 'above', 'below');
    }
    renderLoadDecayChart(el('askLoadChart'), load, research);

    // Prior-day soreness metric
    const soreness = record.prior_day_soreness_pmdata ?? null;
    const sorenessStatEl = el('sorenessStat');
    sorenessStatEl.textContent = soreness == null ? 'Missing' : `${soreness} / 5`;
    sorenessStatEl.classList.toggle('is-warning', soreness != null && soreness <= 2);
    el('sorenessSub').textContent = soreness == null
      ? 'Not recorded for the previous day.'
      : 'PMData 1 to 5 scale, where higher means less soreness.';
    renderSorenessScale(el('askSorenessChart'), soreness);

    // Session summary table
    if (!load || !load.sessions) {
      el('sessionsStat').textContent = load?.complete ? '0 sessions' : 'Incomplete';
      el('sessionsSub').textContent = load?.complete
        ? 'Confirmed rest across the past 72 hours.'
        : 'No recent training sessions recorded in the 72-hour window.';
      el('askSessionLedger').hidden = true;
    } else {
      el('sessionsStat').textContent = `${load.sessions_with_load} of ${load.sessions} scored`;
      el('sessionsSub').textContent = 'Recent sessions contribute exponentially less weight over 72 hours.';
      const rows = (load.contributions || []).map(session => {
        const tr = document.createElement('tr');
        tr.insertCell().textContent = `${formatNumber(session.hours_ago)} h`;
        tr.insertCell().textContent = `${formatNumber(session.duration_minutes)} x ${formatNumber(session.session_rpe)}`;
        tr.insertCell().textContent = session.weighted_load == null ? '--' : formatNumber(session.weighted_load);
        return tr;
      });
      el('askSessionRows').replaceChildren(...rows);
      el('askSessionLedger').hidden = false;
    }
  }

  async function loadRecord(record, scenario) {
    const rev = ++estimateRevision;
    cancelQuestion();
    showError();
    el('askButton').disabled = true;
    try {
      const response = await fetch('/api/recovery/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      const payload = await response.json();
      if (!response.ok) {
        const fields = payload.error?.fields?.map(item => item.field).filter(Boolean) ?? [];
        throw new Error(fields.length ? `Check these fields: ${[...new Set(fields)].join(', ')}` : 'Could not evaluate this assessment record.');
      }
      if (rev !== estimateRevision) return;
      if (currentAssessment && scenario !== activeScenario) {
        questionHistory = [];
        appendContextDivider(scenarioLabels[scenario] || 'New record');
      }
      currentAssessment = record;
      activeScenario = scenario;
      updateScenarioButtons(scenario, scenario == null);
      renderTelemetry(record, payload);
      saveActiveAssessment({ scenario, record, calculation: payload });
    } catch (error) {
      if (rev === estimateRevision) {
        showError(error instanceof TypeError ? 'Could not reach the local server. Check that it is running.' : error.message);
      }
    } finally {
      if (rev === estimateRevision) el('askButton').disabled = !currentAssessment;
    }
  }

  function appendTurn(questionText) {
    const empty = el('qaEmpty');
    if (empty) empty.hidden = true;
    el('clearThreadButton').hidden = false;

    const turn = document.createElement('div');
    turn.className = 'qa-turn';

    const qEl = document.createElement('div');
    qEl.className = 'qa-question';
    qEl.textContent = questionText;

    const aEl = document.createElement('div');
    aEl.className = 'qa-answer';

    const statusEl = document.createElement('span');
    statusEl.className = 'qa-status';
    statusEl.textContent = 'Checking assessment...';

    const textEl = document.createElement('p');
    textEl.className = 'qa-answer-text';
    textEl.textContent = 'Reviewing the current readiness records.';

    aEl.append(statusEl, textEl);
    turn.append(qEl, aEl);

    const thread = el('qaThread');
    thread.appendChild(turn);
    thread.scrollTop = thread.scrollHeight;

    return { turn, statusEl, textEl, thread };
  }

  function cancelQuestion() {
    if (!questionRequest) return false;
    const { controller, turnNodes } = questionRequest;
    questionRequest = null;
    controller.abort();
    turnNodes.turn.remove();
    const hasTurns = Boolean(turnNodes.thread.querySelector('.qa-turn'));
    el('qaEmpty').hidden = hasTurns;
    el('clearThreadButton').hidden = !hasTurns;
    el('questionInput').readOnly = false;
    return true;
  }

  function appendContextDivider(label) {
    const thread = el('qaThread');
    if (!thread.querySelector('.qa-turn')) return;
    const note = document.createElement('p');
    note.className = 'qa-context-note';
    note.textContent = `Switched assessment to ${label}`;
    thread.appendChild(note);
    thread.scrollTop = thread.scrollHeight;
  }

  async function submitQuestion(rawQuestion) {
    const button = el('askButton');
    if (!currentAssessment || questionRequest || button.disabled) return;
    const question = rawQuestion.trim();
    if (!question) return;

    const input = el('questionInput');
    const turnNodes = appendTurn(question);
    const controller = new AbortController();
    const request = { controller, turnNodes };
    questionRequest = request;
    button.disabled = true;
    input.readOnly = true;

    input.value = '';

    try {
      const response = await fetch('/api/recovery/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, assessment: currentAssessment, history: questionHistory }),
        signal: controller.signal,
      });
      if (questionRequest !== request) return;
      if (!response.ok) {
        turnNodes.statusEl.textContent = 'Invalid request';
        turnNodes.statusEl.classList.add('is-warning');
        turnNodes.textEl.textContent = 'Check your question and try evaluating the assessment again.';
        return;
      }
      const payload = await response.json();
      if (questionRequest !== request) return;
      const canFollowUp = payload.status === 'answered' || payload.status === 'partial';
      if (canFollowUp) {
        questionHistory.push({ question, answer: payload.answer });
        if (questionHistory.length > maxHistoryTurns) questionHistory.shift();
      }
      turnNodes.statusEl.textContent = payload.error === 'DEEPSEEK_BALANCE'
        ? 'DeepSeek credits exhausted'
        : statusTitles[payload.status] || 'Response';
      turnNodes.statusEl.classList.toggle('is-warning', !canFollowUp);
      turnNodes.textEl.textContent = payload.answer;
      turnNodes.thread.scrollTop = turnNodes.thread.scrollHeight;
    } catch (error) {
      if (questionRequest === request && error.name !== 'AbortError') {
        turnNodes.statusEl.textContent = 'Connection error';
        turnNodes.statusEl.classList.add('is-warning');
        turnNodes.textEl.textContent = 'Could not reach the local server. Try again.';
      }
    } finally {
      if (questionRequest === request) {
        questionRequest = null;
        button.disabled = false;
        input.readOnly = false;
        input.focus();
      }
    }
  }

  for (const button of document.querySelectorAll('[data-sample]')) {
    button.addEventListener('click', () => {
      const scenario = button.dataset.sample;
      loadRecord(demoSample(scenario, initial), scenario);
    });
  }

  el('suggestionList').addEventListener('click', event => {
    const button = event.target.closest('[data-question]');
    if (!button || !currentAssessment || questionRequest) return;
    submitQuestion(button.dataset.question);
  });

  el('questionForm').addEventListener('submit', event => {
    event.preventDefault();
    submitQuestion(el('questionInput').value);
  });

  el('clearThreadButton').addEventListener('click', () => {
    if (cancelQuestion()) el('askButton').disabled = !currentAssessment;
    questionHistory = [];
    const thread = el('qaThread');
    for (const node of [...thread.children]) {
      if (node.id !== 'qaEmpty') node.remove();
    }
    el('qaEmpty').hidden = false;
    el('clearThreadButton').hidden = true;
  });

  hydrateIcons();
  const saved = loadActiveAssessment();
  if (saved?.record) {
    loadRecord(saved.record, saved.scenario ?? null);
  } else {
    loadRecord(demoSample('extreme', initial), 'extreme');
  }
})();
