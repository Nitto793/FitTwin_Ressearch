(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const shared = () => window.FitTwinShared;

  function svgEl(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value != null) node.setAttribute(key, String(value));
    }
    for (const child of children) {
      if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else if (child) {
        node.appendChild(child);
      }
    }
    return node;
  }

  function htmlEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  const ICON_PATHS = {
    readiness: [
      { tag: 'path', d: 'M3.5 13.5a6.5 6.5 0 1 1 13 0' },
      { tag: 'path', d: 'M10 13.5l3.2-3.7' },
      { tag: 'circle', cx: 10, cy: 13.5, r: 1.2 },
    ],
    sleep: [
      { tag: 'path', d: 'M15.8 12.6A6.3 6.3 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4z' },
    ],
    load: [
      { tag: 'path', d: 'M2.5 11h3l2-5.5 3.2 9 2.3-5.5 1.8 2H17.5' },
    ],
    soreness: [
      { tag: 'circle', cx: 10, cy: 10, r: 7 },
      { tag: 'path', d: 'M10 6.5v4.2' },
      { tag: 'circle', cx: 10, cy: 13.3, r: 0.7, fill: 'currentColor', stroke: 'none' },
    ],
    sessions: [
      { tag: 'path', d: 'M4 15.5V10m4 5.5V6.5m4 9V8.5m4 7V4.5' },
    ],
    ask: [
      { tag: 'path', d: 'M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.8 2.8v-2.8H4A1.5 1.5 0 0 1 2.5 13V7A1.5 1.5 0 0 1 4 5.5z' },
    ],
    warning: [
      { tag: 'path', d: 'M10 3.4L17.2 16H2.8L10 3.4z' },
      { tag: 'path', d: 'M10 8.2v3.6' },
      { tag: 'circle', cx: 10, cy: 13.8, r: 0.7, fill: 'currentColor', stroke: 'none' },
    ],
    check: [
      { tag: 'circle', cx: 10, cy: 10, r: 7 },
      { tag: 'path', d: 'M6.8 10.2l2.2 2.2 4.3-4.6' },
    ],
    missing: [
      { tag: 'circle', cx: 10, cy: 10, r: 7, 'stroke-dasharray': '2.5 2.5' },
      { tag: 'path', d: 'M7.5 10h5' },
    ],
    arrowRight: [
      { tag: 'path', d: 'M4 10h11.5M11.5 5.5L16 10l-4.5 4.5' },
    ],
  };

  function icon(name, size = 18) {
    const specs = ICON_PATHS[name] || ICON_PATHS.readiness;
    const nodes = specs.map(({ tag, ...attrs }) => svgEl(tag, attrs));
    return svgEl('svg', {
      viewBox: '0 0 20 20',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.75,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: `ft-icon ft-icon-${name}`,
      'aria-hidden': 'true',
    }, nodes);
  }

  function polarPoint(cx, cy, radius, value) {
    const clamped = Math.max(0, Math.min(10, value));
    const angle = Math.PI - (clamped / 10) * Math.PI;
    return {
      x: cx + radius * Math.cos(angle),
      y: cy - radius * Math.sin(angle),
    };
  }

  function arcPath(cx, cy, radius, startValue, endValue) {
    const start = polarPoint(cx, cy, radius, startValue);
    const end = polarPoint(cx, cy, radius, endValue);
    const sweepFlag = endValue >= startValue ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 0 ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  function renderReadinessGauge(container, calculation) {
    const { formatNumber } = shared();
    const estimate = calculation?.research?.estimate;
    const research = calculation?.research;
    if (!estimate) {
      const empty = htmlEl('div', 'chart-empty');
      const svg = svgEl('svg', {
        viewBox: '0 0 280 124',
        class: 'gauge-svg',
        role: 'img',
        'aria-label': 'Readiness gauge unavailable because required inputs are missing',
      }, [
        svgEl('path', {
          d: arcPath(140, 108, 86, 0, 10),
          fill: 'none',
          stroke: 'var(--border-strong)',
          'stroke-width': 12,
          'stroke-dasharray': '5 6',
          'stroke-linecap': 'round',
        }),
        svgEl('text', {
          x: 140,
          y: 94,
          'text-anchor': 'middle',
          class: 'gauge-value-muted',
        }, '-- / 10'),
      ]);
      const caption = htmlEl('p', 'chart-caption', shared().readinessNote(research));
      empty.append(svg, caption);
      container.replaceChildren(empty);
      return;
    }

    const score = estimate.standard_score;
    const baseline = estimate.baseline;
    const stressActive = estimate.stress_test_score != null && Boolean(research?.very_short_sleep || research?.very_high_load);
    const stressScore = estimate.stress_test_score;
    const diff = score - baseline;
    const cx = 140;
    const cy = 114;
    const radius = 88;
    const accentColor = stressActive ? 'var(--warning)' : 'var(--accent)';

    const baseInner = polarPoint(cx, cy, radius - 11, baseline);
    const baseOuter = polarPoint(cx, cy, radius + 11, baseline);
    const baseLabelPt = polarPoint(cx, cy, radius + 21, baseline);
    const scorePt = polarPoint(cx, cy, radius, score);

    const children = [
      svgEl('path', {
        d: arcPath(cx, cy, radius, 0, 10),
        fill: 'none',
        stroke: 'var(--surface-subtle)',
        'stroke-width': 14,
        'stroke-linecap': 'round',
      }),
    ];

    if (score > 0.02) {
      children.push(svgEl('path', {
        d: arcPath(cx, cy, radius, 0, score),
        fill: 'none',
        stroke: accentColor,
        'stroke-width': 14,
        'stroke-linecap': 'round',
      }));
    }

    if (stressActive && Math.abs(stressScore - score) > 0.05) {
      const stressPt = polarPoint(cx, cy, radius, stressScore);
      children.push(
        svgEl('circle', {
          cx: stressPt.x.toFixed(2),
          cy: stressPt.y.toFixed(2),
          r: 6,
          fill: 'var(--surface)',
          stroke: 'var(--warning)',
          'stroke-width': 2.5,
        }),
      );
    }

    children.push(
      svgEl('line', {
        x1: baseInner.x.toFixed(2),
        y1: baseInner.y.toFixed(2),
        x2: baseOuter.x.toFixed(2),
        y2: baseOuter.y.toFixed(2),
        stroke: 'var(--chart-baseline)',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
      }),
      svgEl('circle', {
        cx: scorePt.x.toFixed(2),
        cy: scorePt.y.toFixed(2),
        r: 5.5,
        fill: 'var(--surface)',
        stroke: accentColor,
        'stroke-width': 3,
      }),
      svgEl('text', {
        x: 42,
        y: 134,
        'text-anchor': 'middle',
        class: 'gauge-tick',
      }, '0'),
      svgEl('text', {
        x: 238,
        y: 134,
        'text-anchor': 'middle',
        class: 'gauge-tick',
      }, '10'),
      svgEl('text', {
        x: baseLabelPt.x.toFixed(1),
        y: Math.max(14, baseLabelPt.y).toFixed(1),
        'text-anchor': baseline < 3.5 ? 'end' : baseline > 6.5 ? 'start' : 'middle',
        class: 'gauge-baseline-label',
      }, `Usual ${baseline.toFixed(1)}`),
    );

    const svg = svgEl('svg', {
      viewBox: '0 0 280 144',
      class: 'gauge-svg',
      role: 'img',
      'aria-label': `Estimated readiness ${score.toFixed(2)} out of 10 compared with baseline ${baseline.toFixed(2)}`,
    }, children);

    const readout = htmlEl('div', 'gauge-readout');
    const scoreFigure = htmlEl('div', 'gauge-score-line');
    const numSpan = htmlEl('span', `gauge-num${stressActive ? ' is-warning' : ''}`, score.toFixed(2));
    const unitSpan = htmlEl('span', 'gauge-unit', '/ 10');
    scoreFigure.append(numSpan, unitSpan);

    const deltaText = Math.abs(diff) < 0.005
      ? `Matches your usual baseline (${baseline.toFixed(2)})`
      : `${Math.abs(diff).toFixed(2)} ${diff < 0 ? 'below' : 'above'} your baseline (${baseline.toFixed(2)})`;
    const deltaEl = htmlEl('p', 'gauge-delta', deltaText);
    readout.append(scoreFigure, deltaEl);

    const legend = htmlEl('div', 'gauge-legend');
    const scoreLegend = htmlEl('span', 'legend-item');
    scoreLegend.append(htmlEl('span', `legend-swatch ${stressActive ? 'swatch-warning' : 'swatch-accent'}`), document.createTextNode('Formula estimate'));
    const baseLegend = htmlEl('span', 'legend-item');
    baseLegend.append(htmlEl('span', 'legend-tick'), document.createTextNode(`Baseline ${formatNumber(baseline, 2)}`));
    legend.append(scoreLegend, baseLegend);

    if (stressActive) {
      const stressLegend = htmlEl('span', 'legend-item');
      stressLegend.append(htmlEl('span', 'legend-ring'), document.createTextNode(`Stress test ${stressScore.toFixed(2)}`));
      legend.append(stressLegend);
    }

    const wrap = htmlEl('div', 'gauge-wrap');
    wrap.append(svg, readout, legend);
    container.replaceChildren(wrap);
  }

  const STATUS_STOPS = [
    { at: 0, rgb: [194, 46, 39] },
    { at: 25, rgb: [220, 91, 36] },
    { at: 50, rgb: [212, 154, 26] },
    { at: 75, rgb: [78, 157, 81] },
    { at: 100, rgb: [21, 127, 83] },
  ];

  function interpolateStatusRgb(score) {
    const clamped = Math.max(0, Math.min(100, score));
    for (let i = 0; i < STATUS_STOPS.length - 1; i += 1) {
      const low = STATUS_STOPS[i];
      const high = STATUS_STOPS[i + 1];
      if (clamped <= high.at) {
        const t = (clamped - low.at) / (high.at - low.at);
        return low.rgb.map((channel, idx) => Math.round(channel + (high.rgb[idx] - channel) * t));
      }
    }
    return STATUS_STOPS[STATUS_STOPS.length - 1].rgb;
  }

  function statusColors(score) {
    const base = interpolateStatusRgb(score);
    const tip = interpolateStatusRgb(Math.min(100, score + 10));
    const darker = base.map(c => Math.max(0, Math.round(c * 0.88)));
    return {
      start: `rgb(${darker[0]}, ${darker[1]}, ${darker[2]})`,
      end: `rgb(${tip[0]}, ${tip[1]}, ${tip[2]})`,
      text: `rgb(${darker[0]}, ${darker[1]}, ${darker[2]})`,
    };
  }

  function statusTierLabel(score) {
    if (score >= 80) return 'Strong';
    if (score >= 60) return 'Good';
    if (score >= 40) return 'Fair';
    if (score >= 20) return 'Low';
    return 'Poor';
  }

  function renderContributionChart(container, calculation, record = null) {
    const { formatNumber } = shared();
    const sleep = calculation?.recovery_signals?.sleep;
    const load = calculation?.recovery_signals?.training_load;
    const soreness = record?.prior_day_soreness_pmdata ?? null;

    const sleepHours = sleep?.hours ?? null;
    const sleepScore = sleepHours == null
      ? null
      : (sleepHours <= 0 ? 0 : Math.round(Math.max(4, Math.min(100, (sleepHours / 8) * 100))));

    const observedLoad = load?.observed_weighted_load ?? null;
    const loadScore = observedLoad == null
      ? null
      : Math.round(Math.max(8, Math.min(100, 100 - (observedLoad / 1350) * 100)));

    const sorenessScores = { 1: 15, 2: 35, 3: 60, 4: 80, 5: 100 };
    const sorenessLabels = {
      1: 'Much worse',
      2: 'Worse than normal',
      3: 'Normal',
      4: 'Better than normal',
      5: 'Much better',
    };
    const sorenessScore = soreness != null ? (sorenessScores[soreness] ?? null) : null;

    const rowsData = [
      {
        key: 'sleep',
        icon: 'sleep',
        label: 'Sleep duration',
        score: sleepScore,
        detail: sleepScore == null ? 'Not recorded' : `${statusTierLabel(sleepScore)} (${sleepScore}/100)`,
        valueText: sleepHours == null ? 'Missing' : `${formatNumber(sleepHours)} h`,
      },
      {
        key: 'training_load',
        icon: 'load',
        label: '72-hour load',
        score: loadScore,
        detail: loadScore == null
          ? 'Not recorded'
          : `${statusTierLabel(loadScore)} (${loadScore}/100)${load?.complete ? '' : ', partial log'}`,
        valueText: observedLoad == null ? 'Missing' : `${formatNumber(observedLoad)} sRPE`,
      },
      {
        key: 'prior_day_soreness',
        icon: 'soreness',
        label: 'Prior-day soreness',
        score: sorenessScore,
        detail: sorenessScore == null
          ? 'Not recorded'
          : `${sorenessLabels[soreness]} (${sorenessScore}/100)`,
        valueText: soreness == null ? 'Missing' : `${soreness} / 5`,
      },
    ];

    const list = htmlEl('div', 'contrib-list');

    for (const item of rowsData) {
      const row = htmlEl('div', 'contrib-row');
      const meta = htmlEl('div', 'contrib-meta');
      const title = htmlEl('div', 'contrib-title');
      title.append(icon(item.icon, 16), htmlEl('span', null, item.label));
      meta.append(title, htmlEl('span', 'contrib-detail', item.detail));

      const trackWrap = htmlEl('div', 'contrib-bar-wrap');
      const track = htmlEl('div', `status-bar-track${item.score == null ? ' is-missing' : ''}`);
      track.setAttribute('role', 'img');
      track.setAttribute(
        'aria-label',
        item.score == null
          ? `${item.label}: not recorded`
          : `${item.label}: ${item.valueText}, status score ${item.score} out of 100`,
      );

      if (item.score != null) {
        const colors = statusColors(item.score);
        const fill = htmlEl('div', 'status-bar-fill');
        fill.style.width = `${Math.max(4, item.score)}%`;
        fill.style.background = `linear-gradient(90deg, ${colors.start} 0%, ${colors.end} 100%)`;
        track.appendChild(fill);
      }
      trackWrap.appendChild(track);

      const valEl = htmlEl('span', item.score == null ? 'contrib-val is-muted' : 'contrib-val', item.valueText);
      if (item.score != null) {
        valEl.style.color = statusColors(item.score).text;
      }

      row.append(meta, trackWrap, valEl);
      list.appendChild(row);
    }

    const scaleLegend = htmlEl('div', 'status-scale-legend');
    const stops = [
      { cls: 'swatch-poor', label: 'Poor' },
      { cls: 'swatch-low', label: 'Low' },
      { cls: 'swatch-fair', label: 'Fair' },
      { cls: 'swatch-good', label: 'Good' },
      { cls: 'swatch-strong', label: 'Strong' },
    ];
    for (const stop of stops) {
      const item = htmlEl('span', 'legend-item');
      item.append(htmlEl('span', `legend-swatch ${stop.cls}`), document.createTextNode(stop.label));
      scaleLegend.appendChild(item);
    }

    const wrap = htmlEl('div', 'status-breakdown');
    wrap.append(list, scaleLegend);
    container.replaceChildren(wrap);
  }

  function renderSleepComparison(container, sleepSignal, research) {
    const { formatNumber } = shared();
    if (!sleepSignal || sleepSignal.hours == null) {
      const msg = htmlEl('p', 'chart-empty-note', 'No sleep duration recorded for last night.');
      container.replaceChildren(msg);
      return;
    }

    const actual = sleepSignal.hours;
    const usual = sleepSignal.typical_hours;
    const maxHours = Math.max(10, Math.ceil(Math.max(actual, usual ?? 0) + 1));
    const width = 540;
    const pad = 8;
    const span = width - pad * 2;
    const toX = hours => pad + (Math.max(0, Math.min(maxHours, hours)) / maxHours) * span;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${width} 28`,
      class: 'sleep-svg',
      role: 'img',
      'aria-label': `Sleep ${formatNumber(actual)} hours${usual != null ? ` versus usual ${formatNumber(usual)} hours` : ''}`,
    });

    svg.appendChild(svgEl('rect', {
      x: pad,
      y: 9,
      width: span,
      height: 10,
      rx: 5,
      fill: 'var(--surface-subtle)',
    }));

    if (usual != null) {
      const zoneStart = toX(Math.max(0, usual - 1.5));
      const zoneEnd = toX(usual);
      svg.appendChild(svgEl('rect', {
        x: zoneStart.toFixed(1),
        y: 6,
        width: Math.max(4, zoneEnd - zoneStart).toFixed(1),
        height: 16,
        rx: 4,
        fill: 'var(--accent-tint)',
      }));
    }

    const barColor = research?.very_short_sleep
      ? 'var(--warning)'
      : (usual != null && usual - actual > 1.5 ? 'var(--warning)' : 'var(--accent)');
    const actualX = toX(actual);
    svg.appendChild(svgEl('rect', {
      x: pad,
      y: 10,
      width: Math.max(6, actualX - pad).toFixed(1),
      height: 8,
      rx: 4,
      fill: barColor,
    }));

    if (research?.very_short_sleep || actual < 4) {
      const fourX = toX(4);
      svg.appendChild(svgEl('line', {
        x1: fourX.toFixed(1),
        y1: 2,
        x2: fourX.toFixed(1),
        y2: 26,
        stroke: 'var(--warning)',
        'stroke-width': 2,
        'stroke-dasharray': '3 2',
      }));
    }

    if (usual != null) {
      const usualX = toX(usual);
      svg.appendChild(svgEl('line', {
        x1: usualX.toFixed(1),
        y1: 2,
        x2: usualX.toFixed(1),
        y2: 26,
        stroke: 'var(--chart-baseline)',
        'stroke-width': 2.5,
        'stroke-linecap': 'round',
      }));
    }

    svg.appendChild(svgEl('circle', {
      cx: actualX.toFixed(1),
      cy: 14,
      r: 5,
      fill: 'var(--surface)',
      stroke: barColor,
      'stroke-width': 2.5,
    }));

    const axisRow = htmlEl('div', 'chart-axis-row');
    axisRow.append(htmlEl('span', null, '0 h'));
    if (research?.very_short_sleep || actual < 4) {
      axisRow.append(htmlEl('span', 'axis-warning', '4 h stress threshold'));
    }
    if (usual != null) {
      axisRow.append(htmlEl('span', null, `Usual ${formatNumber(usual)} h`));
    }
    axisRow.append(htmlEl('span', null, `${maxHours} h`));

    const caption = htmlEl(
      'p',
      'chart-caption',
      usual != null
        ? 'Shaded band shows the 1.5 h window below your usual sleep before deductions begin.'
        : 'Add a personal usual sleep duration to compare against your baseline.',
    );

    const wrap = htmlEl('div', 'metric-viz');
    wrap.append(svg, axisRow, caption);
    container.replaceChildren(wrap);
  }

  function renderLoadDecayChart(container, loadSignal, research) {
    const { formatNumber } = shared();
    if (!loadSignal) {
      container.replaceChildren(htmlEl('p', 'chart-empty-note', 'No 72-hour training history supplied.'));
      return;
    }

    const contributions = loadSignal.contributions || [];
    if (!contributions.length) {
      const msg = loadSignal.complete
        ? 'Confirmed rest: 0 sRPE across the 72-hour window.'
        : 'No logged sessions in this 72-hour window; load is unknown.';
      container.replaceChildren(htmlEl('p', 'chart-empty-note', msg));
      return;
    }

    const wrap = htmlEl('div', 'metric-viz');
    const observed = loadSignal.observed_weighted_load;
    const usual = loadSignal.typical_weighted_load;

    if (observed != null && usual != null && usual > 0) {
      const maxTotal = Math.max(observed, usual) * 1.08;
      const ratio = research?.load_ratio;
      const width = 540;
      const cmpSvg = svgEl('svg', {
        viewBox: `0 0 ${width} 28`,
        class: 'load-compare-svg',
        role: 'img',
        'aria-label': `72-hour weighted load ${formatNumber(observed)} sRPE versus usual ${formatNumber(usual)} sRPE`,
      });
      const obsW = Math.max(8, (observed / maxTotal) * width);
      const usuW = Math.max(8, (usual / maxTotal) * width);
      const isExtreme = Boolean(research?.very_high_load);
      cmpSvg.appendChild(svgEl('rect', {
        x: 0,
        y: 2,
        width,
        height: 10,
        rx: 5,
        fill: 'var(--surface-subtle)',
      }));
      cmpSvg.appendChild(svgEl('rect', {
        x: 0,
        y: 2,
        width: obsW.toFixed(1),
        height: 10,
        rx: 5,
        fill: isExtreme ? 'var(--warning)' : 'var(--accent)',
      }));
      cmpSvg.appendChild(svgEl('rect', {
        x: 0,
        y: 17,
        width,
        height: 8,
        rx: 4,
        fill: 'var(--surface-subtle)',
      }));
      cmpSvg.appendChild(svgEl('rect', {
        x: 0,
        y: 17,
        width: usuW.toFixed(1),
        height: 8,
        rx: 4,
        fill: 'var(--chart-baseline)',
      }));

      const cmpLegend = htmlEl('div', 'load-compare-legend');
      const obsItem = htmlEl('span', 'legend-item');
      obsItem.append(
        htmlEl('span', `legend-swatch ${isExtreme ? 'swatch-warning' : 'swatch-accent'}`),
        document.createTextNode(`Observed ${formatNumber(observed)} sRPE${ratio != null ? ` (${formatNumber(ratio)}x usual)` : ''}`),
      );
      const usuItem = htmlEl('span', 'legend-item');
      usuItem.append(
        htmlEl('span', 'legend-swatch swatch-baseline'),
        document.createTextNode(`Usual ${formatNumber(usual)} sRPE`),
      );
      cmpLegend.append(obsItem, usuItem);

      wrap.append(cmpSvg, cmpLegend);
    }

    const sessionRows = htmlEl('div', 'session-bars');
    const maxRaw = Math.max(
      1,
      ...contributions.map(s => (s.duration_minutes != null && s.session_rpe != null ? s.duration_minutes * s.session_rpe : 0)),
    );

    for (const session of contributions) {
      const row = htmlEl('div', 'session-bar-row');
      const hasLoad = session.duration_minutes != null && session.session_rpe != null;
      const raw = hasLoad ? session.duration_minutes * session.session_rpe : null;
      const weighted = session.weighted_load;
      const timeLabel = htmlEl('span', 'session-time', `${formatNumber(session.hours_ago)} h ago`);

      const barSvg = svgEl('svg', { viewBox: '0 0 160 16', class: 'session-bar-svg', 'aria-hidden': 'true' });
      barSvg.appendChild(svgEl('rect', { x: 0, y: 4, width: 160, height: 8, rx: 4, fill: 'var(--surface-subtle)' }));
      if (raw != null && weighted != null) {
        const rawW = Math.max(4, (raw / maxRaw) * 160);
        const wW = Math.max(3, (weighted / maxRaw) * 160);
        barSvg.appendChild(svgEl('rect', {
          x: 0,
          y: 4,
          width: rawW.toFixed(1),
          height: 8,
          rx: 4,
          fill: 'var(--border-strong)',
        }));
        barSvg.appendChild(svgEl('rect', {
          x: 0,
          y: 4,
          width: wW.toFixed(1),
          height: 8,
          rx: 4,
          fill: research?.very_high_load ? 'var(--warning)' : 'var(--accent)',
        }));
      }
      const valueLabel = htmlEl(
        'span',
        'session-val',
        weighted != null ? `${formatNumber(weighted)} sRPE (raw ${formatNumber(raw, 0)})` : 'Missing RPE',
      );
      row.append(timeLabel, barSvg, valueLabel);
      sessionRows.appendChild(row);
    }

    wrap.appendChild(sessionRows);
    container.replaceChildren(wrap);
  }

  function renderSorenessScale(container, priorDaySoreness) {
    const labels = {
      1: '1 - Much worse than normal',
      2: '2 - Worse than normal',
      3: '3 - Normal',
      4: '4 - Better than normal',
      5: '5 - Much better than normal',
    };

    const wrap = htmlEl('div', 'soreness-wrap');
    const track = htmlEl('div', 'soreness-segments');
    track.setAttribute('role', 'img');
    track.setAttribute(
      'aria-label',
      priorDaySoreness != null ? `Prior-day soreness rated ${labels[priorDaySoreness]}` : 'Prior-day soreness not recorded',
    );

    for (let level = 1; level <= 5; level += 1) {
      const seg = htmlEl('div', 'soreness-seg');
      if (priorDaySoreness === level) {
        seg.classList.add('is-active');
        if (level <= 2) seg.classList.add('is-worse');
        else if (level >= 4) seg.classList.add('is-better');
      }
      seg.textContent = String(level);
      track.appendChild(seg);
    }

    const scaleEnds = htmlEl('div', 'soreness-ends');
    scaleEnds.append(htmlEl('span', null, '1 Worse'), htmlEl('span', null, '3 Normal'), htmlEl('span', null, '5 Better'));

    const status = htmlEl(
      'p',
      'chart-caption',
      priorDaySoreness != null ? labels[priorDaySoreness] : 'Not recorded (skipped in formula).',
    );
    wrap.append(track, scaleEnds, status);
    container.replaceChildren(wrap);
  }

  window.FitTwinCharts = {
    icon,
    renderReadinessGauge,
    renderContributionChart,
    renderSleepComparison,
    renderLoadDecayChart,
    renderSorenessScale,
  };
})();
