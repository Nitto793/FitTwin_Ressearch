(() => {
  const STORAGE_KEY = 'fittwin.activeAssessment.v1';
  const numberCache = new Map();

  function getFormatter(precision) {
    if (!numberCache.has(precision)) {
      numberCache.set(precision, new Intl.NumberFormat('en-GB', { maximumFractionDigits: precision }));
    }
    return numberCache.get(precision);
  }

  function formatNumber(value, precision = 1) {
    if (value == null || Number.isNaN(value)) return '--';
    return getFormatter(precision).format(value);
  }

  function formatSigned(value, precision = 2) {
    if (value == null || Number.isNaN(value)) return '--';
    if (Object.is(value, -0) || Math.abs(value) < 10 ** -(precision + 1)) return '0';
    return value < 0 ? `-${formatNumber(-value, precision)}` : `+${formatNumber(value, precision)}`;
  }

  function describeDifference(delta, baseline, unit, higher, lower) {
    const usual = `${formatNumber(baseline)} ${unit}`;
    if (delta === 0) return `Matches your average of ${usual}`;
    return `${formatNumber(Math.abs(delta), 2)} ${unit} ${delta < 0 ? lower : higher} your average of ${usual}`;
  }

  const inputNames = { sleep: 'last night’s sleep', training_load: 'a complete workout log', prior_day_soreness: 'yesterday’s soreness' };
  const averageNames = { readiness: 'usual readiness', sleep: 'usual sleep', training_load: 'usual workout total', prior_day_soreness: 'usual soreness' };
  const omissionNotes = {
    sleep: 'Sleep is left out because your usual sleep duration is missing.',
    training_load: 'Recent workouts are left out because your usual workout total is missing.',
    prior_day_soreness: 'Soreness is left out because neither yesterday’s rating nor your usual rating is available.',
  };

  function readinessNote(research) {
    if (!research.estimate) {
      const missing = research.missing_inputs.map(field => inputNames[field]);
      missing.push(...research.missing_averages.map(field => averageNames[field]));
      return `Missing inputs: ${missing.join(', ')}.`;
    }
    for (const [field, input] of Object.entries(research.estimate.imputed_inputs)) {
      if (input.source === 'recorded_lower_bound') {
        return `Provisional estimate using the workouts logged so far (${formatNumber(input.value, 1)} sRPE). The log is incomplete.`;
      }
      const units = { sleep: 'hours', training_load: 'sRPE', prior_day_soreness: 'out of 5' };
      return `Provisional estimate using your ${averageNames[field]} (${formatNumber(input.value, 2)} ${units[field]}).`;
    }
    for (const field of research.estimate.omitted_inputs ?? []) {
      return `Provisional estimate. ${omissionNotes[field]}`;
    }
    return '';
  }

  function demoSample(name, baseSample) {
    const data = structuredClone({
      sleep_hours: baseSample.sleep_hours,
      personal_baseline: baseSample.personal_baseline,
      prior_day_soreness_pmdata: 2,
      training_history: baseSample.training_history,
    });
    Object.assign(data.personal_baseline, { readiness: 7.2, soreness_pmdata: 3 });
    if (name === 'extreme') {
      data.sleep_hours = 2;
      Object.assign(data.personal_baseline, { readiness: 8, sleep_hours: 8, weighted_load_72h: 200 });
      data.prior_day_soreness_pmdata = 3;
      data.training_history.sessions = [
        { ended_at: '2026-11-24T00:00:00+08:00', duration_minutes: 120, session_rpe: 10 },
        { ended_at: '2026-11-23T04:00:00+08:00', duration_minutes: 90, session_rpe: 9 },
      ];
    } else if (name === 'missing') {
      data.sleep_hours = null;
      data.prior_day_soreness_pmdata = null;
      data.training_history.complete = false;
    }
    return data;
  }

  function logSample(scenario, baseSample) {
    const sample = structuredClone(baseSample);
    Object.assign(sample.personal_baseline, { readiness: 7.2, soreness_pmdata: 3 });
    sample.lift.target_rir = 2;
    sample.lift.history.forEach(set => { set.rir = 2; });
    if (scenario === 'extreme') {
      sample.sleep_hours = 2;
      Object.assign(sample.personal_baseline, { readiness: 8, sleep_hours: 8, weighted_load_72h: 200 });
      sample.prior_day_soreness_pmdata = 3;
      sample.previous_rating = { score: 10, hours_ago: 24 };
      sample.training_history.sessions = [
        { ended_at: '2026-11-24T00:00:00+08:00', duration_minutes: 120, session_rpe: 10 },
        { ended_at: '2026-11-23T04:00:00+08:00', duration_minutes: 90, session_rpe: 9 },
      ];
      sample.lift.observed_reps = null;
      sample.last_bout = null;
    } else if (scenario === 'missing') {
      sample.sleep_hours = null;
      sample.training_history.complete = false;
      sample.training_history.sessions[0].session_rpe = null;
      sample.lift.history = sample.lift.history.slice(-2);
      sample.lift.observed_reps = null;
      sample.last_bout = null;
    }
    return sample;
  }

  function saveActiveAssessment(state) {
    try {
      if (!state || !state.record) return;
      const payload = {
        scenario: state.scenario ?? null,
        record: state.record,
        calculation: state.calculation ?? null,
        explanation: state.explanation ?? null,
        updatedAt: Date.now(),
      };
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private-mode restrictions.
    }
  }

  function loadActiveAssessment() {
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.record || typeof parsed.record !== 'object') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  window.FitTwinShared = {
    formatNumber,
    formatSigned,
    describeDifference,
    readinessNote,
    demoSample,
    logSample,
    saveActiveAssessment,
    loadActiveAssessment,
  };
})();
