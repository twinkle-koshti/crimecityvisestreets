// Rendering for the in-game Data Lab and the adaptive-difficulty chip.
// Pure string builders; all values come from the live FastAPI endpoints.

import { iconSVG } from './portraits.js';
import {
  formatPercent,
  formatNumber,
  formatDuration,
  barPercent,
  trendGeometry,
} from './analytics.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);
}

const esc = escapeHtml;

export function adaptiveChipHtml(view, level = null) {
  const levelName = level ? `${level.codename} · ${level.name}` : '';
  if (!view || !view.available) {
    return `<span class="adaptive-ico">${iconSVG('chart')}</span>
      <div class="adaptive-meta">
        <span class="eyebrow">ADAPTIVE DIFFICULTY</span>
        <b>Standard baseline</b>
        <small>${esc(view?.reason || 'No live recommendation yet.')}</small>
      </div>`;
  }
  const tag = view.isDemo
    ? '<span class="tag demo">SYNTHETIC DEMO MODEL</span>'
    : '<span class="tag live">REAL-DATA MODEL</span>';
  const chance = view.successPercent
    ? `Predicted clear chance <b>${view.successPercent}</b>`
    : 'Probability unavailable';
  return `<span class="adaptive-ico">${iconSVG('chart')}</span>
    <div class="adaptive-meta">
      <span class="eyebrow">ADAPTIVE DIFFICULTY ${tag}</span>
      <b>${esc(view.mode.toUpperCase())} · guard vision ×${formatNumber(view.multiplier, 2)}</b>
      <small>${chance}${levelName ? ` · ${esc(levelName)}` : ''} · ${view.runsUsed} prior run${view.runsUsed === 1 ? '' : 's'} used</small>
    </div>`;
}

export function dataLabStatusHtml(data) {
  const d = data || {};
  if (d.offline) {
    return '<span class="dl-dot bad"></span> Backend unreachable — Data Lab needs the live API. Showing empty states only.';
  }
  const when = new Date(d.fetchedAt || Date.now()).toLocaleTimeString();
  return `<span class="dl-dot good"></span> Live backend data · fetched ${when}`;
}

function bars(items, labelKey, valueKey, maxValue, noteKey) {
  return (items || [])
    .map(
      (item) => `<div class="dl-bar-row">
        <span class="dl-bar-label">${esc(item[labelKey])}</span>
        <span class="dl-bar-track"><i style="width:${barPercent(item[valueKey], maxValue).toFixed(1)}%"></i></span>
        <b>${item[valueKey]}${noteKey && item[noteKey] != null ? ` · ${esc(item[noteKey])}` : ''}</b>
      </div>`,
    )
    .join('');
}

function section(title, note, body) {
  return `<section class="dl-section"><header><div><h3>${title}</h3>${note ? `<p>${note}</p>` : ''}</div></header>${body}</section>`;
}

function empty(msg) {
  return `<div class="dl-empty">${esc(msg || 'No data available yet.')}</div>`;
}

function kpi(label, value, hint = '') {
  return `<div class="dl-kpi"><span>${label}</span><b>${value}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
}

function renderKpis(summary) {
  if (!summary?.available) {
    return empty(summary?.reason || 'No runs stored yet. Play a contract to populate the dashboard.');
  }
  const k = summary.kpis;
  const t = summary.totals;
  return `<div class="dl-kpi-grid">
    ${kpi('Total players', t.players, `${t.missions_attempted} distinct missions`)}
    ${kpi('Missions played', t.runs, `${t.completions} completed · ${t.failures} failed`)}
    ${kpi('Completion rate', formatPercent(k.completion_rate), 'completed / all runs')}
    ${kpi('Failure rate', formatPercent(k.failure_rate), 'failed / all runs')}
    ${kpi('Avg survival', formatDuration(k.avg_survival_s), `${formatDuration(k.median_survival_s)} median`)}
    ${kpi('Avg clear time', formatDuration(k.avg_completion_time_s), 'completed runs only')}
    ${kpi('Strike accuracy', formatPercent(k.takedown_accuracy), 'strikes that connected')}
    ${kpi('Ability uses', formatNumber(k.avg_ability_uses_per_run, 2), `${formatNumber(k.avg_ability_uses_per_minute, 2)} per minute`)}
    ${kpi('Guard encounters', formatNumber(k.avg_guard_encounters, 2), 'distinct guards that alerted')}
    ${kpi('Avg alerts', formatNumber(k.avg_alerts_per_run, 2), 'per run')}
  </div>`;
}

function renderTrends(trends) {
  if (!trends?.available || !trends.points?.length) {
    return empty(trends?.reason || 'No activity in the selected window.');
  }
  const runsLine = trendGeometry(trends.points, 'runs');
  const compLine = trendGeometry(trends.points, 'completions');
  const first = trends.points[0]?.date || '';
  const last = trends.points[trends.points.length - 1]?.date || '';
  return `<div class="dl-chart">
    <svg viewBox="0 0 ${runsLine.width} ${runsLine.height}" role="img" aria-label="Runs and completions per day">
      <polyline class="dl-line runs" points="${runsLine.polyline}" />
      <polyline class="dl-line comp" points="${compLine.polyline}" />
    </svg>
    <div class="dl-legend"><span class="runs">Runs / day</span><span class="comp">Completions / day</span><span class="dl-axis">${esc(first)} → ${esc(last)}</span></div>
    <small>${trends.window_runs} runs in the last ${trends.days} days · peak ${runsLine.max}/day</small>
  </div>`;
}

function renderMissions(missions) {
  if (!missions?.available || !missions.missions?.length) {
    return empty(missions?.reason || 'No mission attempts stored yet.');
  }
  const top = missions.missions.slice(0, 10);
  const maxAttempts = Math.max(1, ...top.map((m) => m.attempts));
  return `<div class="dl-bars">${top
    .map(
      (m) => `<div class="dl-bar-row">
        <span class="dl-bar-label">#${String(m.level_id).padStart(3, '0')}</span>
        <span class="dl-bar-track"><i style="width:${barPercent(m.attempts, maxAttempts).toFixed(1)}%"></i></span>
        <b>${m.attempts} runs · ${formatPercent(m.completion_rate)}</b>
      </div>`,
    )
    .join('')}</div>
    <div class="dl-table-wrap"><table class="dl-table">
      <thead><tr><th>Mission</th><th>Attempts</th><th>Completion</th><th>Avg time</th><th>Best</th><th>Avg alerts</th><th>Strike acc.</th></tr></thead>
      <tbody>${top
        .map(
          (m) => `<tr><td>#${String(m.level_id).padStart(3, '0')}</td><td>${m.attempts}</td><td>${formatPercent(m.completion_rate)}</td><td>${formatDuration(m.avg_time_s)}</td><td>${formatDuration(m.best_time_s)}</td><td>${formatNumber(m.avg_alerts, 2)}</td><td>${formatPercent(m.takedown_accuracy)}</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>`;
}

function renderDifficulty(difficulty) {
  if (!difficulty?.available) {
    return empty(difficulty?.reason || 'No difficulty telemetry stored yet.');
  }
  const applied = difficulty.applied || [];
  const recommended = difficulty.recommended || [];
  return `<div class="dl-two-col">
    <div><h4>Applied bands (real runs)</h4>${
      applied.length
        ? bars(applied, 'difficulty', 'runs', Math.max(...applied.map((a) => a.runs)), 'completion_rate')
        : empty('No applied difficulty recorded yet.')
    }</div>
    <div><h4>Recommended bands (logged predictions)</h4>${
      recommended.length
        ? bars(recommended, 'difficulty', 'predictions', Math.max(...recommended.map((r) => r.predictions)))
        : empty('No ML recommendations logged yet.')
    }</div>
  </div>`;
}

function renderSurvival(survival) {
  if (!survival?.available) {
    return empty(survival?.reason || 'No survival durations stored yet.');
  }
  const maxBucket = Math.max(1, ...survival.buckets.map((b) => b.runs));
  return `<div class="dl-bars">${bars(survival.buckets, 'bucket', 'runs', maxBucket)}</div>
    <div class="dl-inline-stats">
      <span>Completed avg <b>${formatDuration(survival.avg_completed_s)}</b></span>
      <span>Failed avg <b>${formatDuration(survival.avg_failed_s)}</b></span>
      <span>Completed median <b>${formatDuration(survival.median_completed_s)}</b></span>
      <span>Failed median <b>${formatDuration(survival.median_failed_s)}</b></span>
    </div>`;
}

function renderAbilities(abilities) {
  if (!abilities?.available || !abilities.characters?.length) {
    return empty(abilities?.reason || 'No ability usage stored yet.');
  }
  return `<div class="dl-table-wrap"><table class="dl-table">
    <thead><tr><th>Character</th><th>Runs</th><th>Completion</th><th>Ability uses</th><th>Per minute</th><th>Avg takedowns</th><th>Strike acc.</th></tr></thead>
    <tbody>${abilities.characters
      .map(
        (c) => `<tr><td>${esc(c.character_id)}</td><td>${c.runs}</td><td>${formatPercent(c.completion_rate)}</td><td>${c.ability_uses}</td><td>${formatNumber(c.ability_uses_per_minute, 2)}</td><td>${formatNumber(c.avg_takedowns, 2)}</td><td>${formatPercent(c.takedown_accuracy)}</td></tr>`,
      )
      .join('')}</tbody></table></div>`;
}

function renderSegments(segments) {
  if (!segments?.available) {
    return empty(segments?.reason || 'Player segmentation needs at least two distinct players with runs.');
  }
  return `<div class="dl-segments">${segments.segments
    .map(
      (s) => `<div class="dl-segment">
        <span class="dl-segment-count">${s.players} player${s.players === 1 ? '' : 's'} · ${s.runs} runs</span>
        <b>${esc(s.label)}</b>
        <small>Completion ${formatPercent(s.profile.completion_rate)} · alerts ${formatNumber(s.profile.avg_alerts, 2)} · strike acc. ${formatPercent(s.profile.takedown_accuracy)} · death rate ${formatPercent(s.profile.death_rate)}</small>
      </div>`,
    )
    .join('')}</div>
    <p class="dl-note">KMeans over standardized real aggregates · ${segments.n_clusters} clusters${
      segments.silhouette != null ? ` · silhouette ${formatNumber(segments.silhouette, 3)}` : ''
    }.</p>`;
}

function renderRetention(retention) {
  if (!retention?.available) {
    return empty(retention?.reason || 'Insufficient timestamped history for retention analysis.');
  }
  return `<div class="dl-inline-stats">
    <span>Players <b>${retention.players}</b></span>
    <span>Returning <b>${retention.returning_players}</b> (${formatPercent(retention.returning_player_rate)})</span>
    <span>Span <b>${retention.span_days} days</b></span>
    <span>Avg active days <b>${formatNumber(retention.avg_active_days, 2)}</b></span>
  </div>`;
}

function renderModel(model) {
  if (!model) {
    return empty('Model information unavailable — the backend did not return /api/ml/model.');
  }
  const metrics = model.metrics || {};
  const bands = model.recommendation_bands || {};
  const featureImportance = metrics.feature_importance?.values || {};
  const topFeatures = Object.entries(featureImportance)
    .map(([name, value]) => ({ name, value: Math.abs(Number(value)) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  const maxFeature = Math.max(0.0001, ...topFeatures.map((f) => f.value));
  const matrix = metrics.confusion_matrix?.matrix || [];
  const labels = metrics.confusion_matrix?.labels || [0, 1];
  const cv = metrics.candidate_cv || {};
  const demo = model.dataset_is_synthetic === true;
  const fallback = model.available === false;
  return `<div class="dl-model-head">
      <div>
        <span class="dl-badge ${demo ? 'demo' : 'live'}">${demo ? 'SYNTHETIC DEMONSTRATION MODEL' : 'REAL-DATA MODEL'}</span>
        <h4>${esc(metrics.selected_model || model.metadata?.model_type || 'Model artifact unavailable')}</h4>
        <p>${esc(model.dataset_label || 'Dataset label unavailable')} · ${metrics.dataset_rows ?? '—'} rows · ${metrics.train_rows ?? '—'} train / ${metrics.test_rows ?? '—'} test</p>
        ${fallback ? `<p class="dl-warn">${esc(model.note || model.load_error || 'Artifact missing; inference is using the documented fallback heuristic.')}</p>` : ''}
        ${demo ? '<p class="dl-warn">This artifact is trained on code-generated demonstration data. Its metrics do not describe real player behaviour.</p>' : ''}
      </div>
      <div class="dl-metric-grid">
        ${kpi('Accuracy', formatPercent(metrics.test_accuracy))}
        ${kpi('Precision', formatPercent(metrics.test_precision))}
        ${kpi('Recall', formatPercent(metrics.test_recall))}
        ${kpi('F1', formatPercent(metrics.test_f1))}
        ${kpi('ROC AUC', formatNumber(metrics.test_roc_auc, 3))}
        ${kpi('Easy below', formatPercent(bands.easy_below), `hard from ${formatPercent(bands.hard_from)}`)}
      </div>
    </div>
    <div class="dl-two-col">
      <div>
        <h4>Confusion matrix (held-out test)</h4>
        <table class="dl-matrix"><thead><tr><th></th><th>pred failed</th><th>pred completed</th></tr></thead>
        <tbody>
          <tr><th>actual failed</th><td>${matrix?.[0]?.[0] ?? '—'}</td><td>${matrix?.[0]?.[1] ?? '—'}</td></tr>
          <tr><th>actual completed</th><td>${matrix?.[1]?.[0] ?? '—'}</td><td>${matrix?.[1]?.[1] ?? '—'}</td></tr>
        </tbody></table>
        <small>Labels ${labels.join(' / ')} · decision threshold ${metrics.threshold ?? 0.5}</small>
      </div>
      <div>
        <h4>Cross-validation comparison (train split)</h4>
        <table class="dl-table compact"><thead><tr><th>Model</th><th>Acc</th><th>F1</th><th>AUC</th></tr></thead>
        <tbody>${Object.entries(cv)
          .map(
            ([name, row]) => `<tr><td>${esc(name)}</td><td>${formatNumber(row.cv_accuracy_mean, 3)}</td><td>${formatNumber(row.cv_f1_mean, 3)}</td><td>${formatNumber(row.cv_roc_auc_mean, 3)}</td></tr>`,
          )
          .join('')}</tbody></table>
      </div>
    </div>
    <div class="dl-two-col">
      <div><h4>Top feature importances</h4>
        ${topFeatures.length
          ? `<div class="dl-bars">${topFeatures
              .map(
                (f) => `<div class="dl-bar-row"><span class="dl-bar-label">${esc(f.name)}</span><span class="dl-bar-track"><i style="width:${barPercent(f.value, maxFeature).toFixed(1)}%"></i></span><b>${formatNumber(f.value, 3)}</b></div>`,
              )
              .join('')}</div>`
          : empty('No interpretability values in the artifact.')}
      </div>
      <div><h4>Recommendation policy</h4>
        <p class="dl-note">Predicted completion probability maps to guard-vision nudges: <b>${esc(JSON.stringify(bands.label_to_difficulty || {}))}</b>.</p>
        <p class="dl-note">Inference is advisory, runs before the mission, and never changes combat decisions mid-run. The frontend applies a bounded multiplier to each level's own vision scale.</p>
        <p class="dl-note">${esc(metrics.note || '')}</p>
      </div>
    </div>`;
}

function renderQuality(data) {
  const quality = data.dataset?.data_quality || data.summary?.data_quality;
  if (!quality) return empty('No stored rows to validate yet.');
  return `<div class="dl-inline-stats">
    <span>Stored rows <b>${quality.valid_rows ?? 0}</b></span>
    <span>Tutorial rows excluded <b>${quality.tutorial_rows_excluded ?? 0}</b></span>
    <span>Invalid rows excluded <b>${quality.invalid_rows_excluded ?? 0}</b></span>
    <span>Rows without telemetry <b>${quality.rows_without_telemetry ?? 0}</b></span>
    <span>Telemetry coverage <b>${formatPercent(data.dataset?.telemetry_coverage)}</b></span>
  </div>
  <p class="dl-note">Cleaning: ${esc((quality.cleaning_rules || []).join(' '))}</p>`;
}

export function dataLabHtml(data) {
  const d = data || {};
  return `
    ${d.offline ? empty('The live backend could not be reached. Start the API or check VITE_API_BASE_URL.') : ''}
    ${section('Mission KPIs', 'Computed only from real rows in <code>hunter_runs</code>; empty states are shown instead of invented numbers.', renderKpis(d.summary))}
    ${section('Player activity trends', 'Daily runs and completions over the selected window.', renderTrends(d.trends))}
    ${section('Mission performance', 'Top missions by attempts, with completion rate and time.', renderMissions(d.missions))}
    ${section('Difficulty distribution', 'ML-recommended bands plus the bands actually applied to runs.', renderDifficulty(d.difficulty))}
    ${section('Survival-time analysis', 'Run duration buckets and outcome-specific averages.', renderSurvival(d.survival))}
    ${section('Ability usage', 'Signature-ability activations by operative.', renderAbilities(d.abilities))}
    ${section('Player segments', `KMeans clustering over real stored behaviour. ${d.segments?.note || ''}`, renderSegments(d.segments))}
    ${section('Retention &amp; engagement', 'Only reported when enough timestamped history exists.', renderRetention(d.retention))}
    ${section('Model card &amp; evaluation', 'Artifact, held-out metrics, confusion matrix, CV comparison and explainability.', renderModel(d.model))}
    ${section('Data quality &amp; validation', 'Coverage of stored telemetry and cleaning rules applied.', renderQuality(d))}
  `;
}
