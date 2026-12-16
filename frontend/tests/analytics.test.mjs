import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DIFFICULTY_MULTIPLIER,
  formatPercent,
  formatNumber,
  formatDuration,
  barPercent,
  trendGeometry,
  adaptiveView,
  applyAdaptiveVision,
  nextTrendWindow,
} from '../src/analytics.js';
import { escapeHtml, adaptiveChipHtml, dataLabHtml } from '../src/DataLab.js';

// ---------------------------------------------------------------- formatting

test('formatPercent renders percentages and a dash for missing values', () => {
  assert.equal(formatPercent(0.5), '50.0%');
  assert.equal(formatPercent(0), '0.0%');
  assert.equal(formatPercent(null), '—');
  assert.equal(formatPercent(undefined), '—');
  assert.equal(formatPercent('nonsense'), '—');
});

test('formatNumber trims trailing zeros without breaking integers', () => {
  assert.equal(formatNumber(1.5), '1.5');
  assert.equal(formatNumber(2), '2');
  assert.equal(formatNumber(2.25, 2), '2.25');
  assert.equal(formatNumber(0.6667, 3), '0.667');
  assert.equal(formatNumber(NaN), '—');
});

test('formatDuration uses seconds under a minute and minutes above', () => {
  assert.equal(formatDuration(0), '0.0s');
  assert.equal(formatDuration(45.5), '45.5s');
  assert.equal(formatDuration(75), '1m 15s');
  assert.equal(formatDuration(120), '2m 00s');
  assert.equal(formatDuration(-4), '—');
  assert.equal(formatDuration(null), '—');
});

test('barPercent clamps between 0 and 100 and guards bad input', () => {
  assert.equal(barPercent(5, 10), 50);
  assert.equal(barPercent(0, 10), 0);
  assert.equal(barPercent(20, 10), 100);
  assert.equal(barPercent(5, 0), 0);
  assert.equal(barPercent(NaN, 10), 0);
});

// ------------------------------------------------------------- trend geometry

test('trendGeometry returns an empty polyline without points', () => {
  const geo = trendGeometry([], 'runs');
  assert.equal(geo.polyline, '');
  assert.equal(geo.max, 1);
});

test('trendGeometry scales points across the chart width', () => {
  const points = [{ runs: 0 }, { runs: 5 }, { runs: 10 }];
  const geo = trendGeometry(points, 'runs', 200, 100, 0);
  assert.equal(geo.max, 10);
  const coords = geo.polyline.split(' ').map((pair) => pair.split(',').map(Number));
  assert.equal(coords.length, 3);
  // First point sits at the left edge, last at the right edge.
  assert.equal(coords[0][0], 0);
  assert.equal(coords[2][0], 200);
  // Lower value => larger y (SVG grows downward).
  assert.ok(coords[0][1] > coords[2][1]);
});

test('trendGeometry treats a single point safely (no divide by zero)', () => {
  const geo = trendGeometry([{ runs: 3 }], 'runs', 200, 100, 0);
  assert.equal(geo.polyline.split(' ').length, 1);
  assert.ok(Number.isFinite(geo.max));
});

// ------------------------------------------------------------ adaptive view

test('adaptiveView reports unavailable without a recommendation', () => {
  const view = adaptiveView(null);
  assert.equal(view.available, false);
  assert.match(view.reason, /Recommendation unavailable/);
  assert.equal(applyAdaptiveVision(1.25, view), 1.25);
});

test('adaptiveView flags the synthetic demo dataset', () => {
  const view = adaptiveView({
    label: 'hard',
    difficulty_multiplier: 1.08,
    success_probability: 0.81,
    confidence: 0.72,
    dataset_is_synthetic: true,
    dataset_origin: 'synthetic_generated',
    runs_used: 4,
  });
  assert.equal(view.available, true);
  assert.equal(view.label, 'hard');
  assert.equal(view.isDemo, true);
  assert.equal(view.successPercent, '81.0%');
  assert.equal(view.runsUsed, 4);
  assert.equal(view.chance, 'comfortable');
});

test('adaptiveView falls back to band multipliers when none supplied', () => {
  const view = adaptiveView({ label: 'easy', success_probability: 0.2 });
  assert.equal(view.multiplier, DIFFICULTY_MULTIPLIER.easy);
  assert.equal(view.isDemo, false);
  assert.equal(view.chance, 'risky');
});

test('applyAdaptiveVision applies a bounded multiplier to the base scale', () => {
  assert.equal(applyAdaptiveVision(1, { available: true, multiplier: 1.08 }), 1.08);
  assert.equal(applyAdaptiveVision(1, { available: true, multiplier: 0.88 }), 0.88);
  // Clamped to the documented 0.5 - 2.0 window.
  assert.equal(applyAdaptiveVision(2, { available: true, multiplier: 2 }), 2);
  assert.equal(applyAdaptiveVision(0.25, { available: true, multiplier: 1 }), 0.5);
  // A missing base scale defaults to 1, never NaN.
  assert.equal(applyAdaptiveVision(undefined, { available: true, multiplier: 1 }), 1);
});

// -------------------------------------------------------------- trend window

test('nextTrendWindow summarises an activity window', () => {
  const stats = nextTrendWindow([
    { runs: 0, completions: 0 },
    { runs: 3, completions: 2 },
    { runs: 5, completions: 4 },
  ]);
  assert.equal(stats.hasData, true);
  assert.equal(stats.totalRuns, 8);
  assert.equal(stats.totalCompletions, 6);
  assert.equal(stats.peakRuns, 5);
});

test('nextTrendWindow handles empty windows', () => {
  const stats = nextTrendWindow([]);
  assert.equal(stats.hasData, false);
  assert.equal(stats.totalRuns, 0);
  assert.equal(stats.peakRuns, 0);
});

// ----------------------------------------------------------- Data Lab markup

test('escapeHtml neutralises markup injection', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(escapeHtml('a & b "q" \'s\''), 'a &amp; b &quot;q&quot; &#39;s&#39;');
});

test('adaptiveChipHtml labels a synthetic model clearly', () => {
  const html = adaptiveChipHtml(
    {
      available: true,
      label: 'standard',
      mode: 'standard',
      multiplier: 1,
      successPercent: '55.0%',
      isDemo: true,
      runsUsed: 2,
    },
    { codename: 'GHOST WALK', name: 'Quiet Exit' },
  );
  assert.match(html, /SYNTHETIC DEMO MODEL/);
  assert.match(html, /STANDARD/);
  assert.match(html, /55\.0%/);
  assert.match(html, /GHOST WALK/);
});

test('adaptiveChipHtml shows the baseline state when unavailable', () => {
  const html = adaptiveChipHtml({ available: false, reason: 'offline' });
  assert.match(html, /Standard baseline/);
  assert.match(html, /offline/);
});

test('dataLabHtml shows explicit empty states when nothing is stored', () => {
  const html = dataLabHtml({ offline: false, summary: { available: false, reason: 'No gameplay runs have been recorded yet.' } });
  assert.match(html, /No gameplay runs have been recorded yet/);
  assert.match(html, /Data quality/);
  // Never invents numbers: no KPI grid is rendered without data.
  assert.doesNotMatch(html, /dl-kpi-grid/);
});

test('dataLabHtml renders KPIs from real summary rows', () => {
  const html = dataLabHtml({
    summary: {
      available: true,
      totals: { players: 2, runs: 10, missions_attempted: 3, completions: 6, failures: 4 },
      kpis: {
        completion_rate: 0.6,
        failure_rate: 0.4,
        avg_survival_s: 72,
        median_survival_s: 70,
        avg_completion_time_s: 61,
        takedown_accuracy: 0.5,
        avg_ability_uses_per_run: 2,
        avg_ability_uses_per_minute: 1.5,
        avg_guard_encounters: 3,
        avg_alerts_per_run: 1.2,
      },
    },
    dataset: { available: true, telemetry_coverage: 1, data_quality: { valid_rows: 10, cleaning_rules: ['rule'] } },
  });
  assert.match(html, /60\.0%/);
  assert.match(html, /Strike accuracy/);
  assert.match(html, /dl-kpi-grid/);
});

test('dataLabHtml marks the model card as a synthetic demo artifact', () => {
  const html = dataLabHtml({
    model: {
      available: true,
      dataset_is_synthetic: true,
      dataset_label: 'SYNTHETIC_GENERATED_DATASET_NOT_REAL_PLAYER_DATA',
      recommendation_bands: { easy_below: 0.42, hard_from: 0.72, label_to_difficulty: { easy: 0.88 } },
      metrics: {
        selected_model: 'random_forest',
        test_accuracy: 0.66,
        test_f1: 0.54,
        confusion_matrix: { labels: [0, 1], matrix: [[10, 5], [4, 12]] },
        candidate_cv: { random_forest: { cv_accuracy_mean: 0.7, cv_f1_mean: 0.6, cv_roc_auc_mean: 0.75 } },
        feature_importance: { kind: 'feature_importances', values: { prior_completion_rate: 0.3 } },
      },
    },
  });
  assert.match(html, /SYNTHETIC DEMONSTRATION MODEL/);
  assert.match(html, /do not describe real player behaviour/);
  assert.match(html, /random_forest/);
  assert.match(html, /Confusion matrix/);
});
