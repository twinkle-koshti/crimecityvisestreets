// Small, dependency-free helpers behind the in-game Data Lab and the adaptive
// difficulty recommendation. Pure functions so they are unit-testable.

export const DIFFICULTY_MULTIPLIER = { easy: 0.88, standard: 1.0, hard: 1.08 };

// The backend uses null for "not measurable yet" (e.g. no runs stored), so the
// formatters must distinguish null from a genuine zero. Otherwise an empty
// dashboard would display 0.0% instead of an honest placeholder.
function toNumber(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

export function formatPercent(value, digits = 1) {
  const n = toNumber(value);
  if (!Number.isFinite(n)) return '—';
  return `${(n * 100).toFixed(digits)}%`;
}

export function formatNumber(value, digits = 2) {
  const n = toNumber(value);
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatDuration(seconds) {
  const n = toNumber(seconds);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 60) return `${n.toFixed(1)}s`;
  const m = Math.floor(n / 60);
  const s = Math.round(n - m * 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function barPercent(value, max) {
  const v = toNumber(value);
  const m = toNumber(max);
  if (!Number.isFinite(v) || !Number.isFinite(m) || m <= 0) return 0;
  return Math.max(0, Math.min(100, (v / m) * 100));
}

// Returns an SVG polyline point string plus the max value used for scaling.
export function trendGeometry(points, key, width = 320, height = 78, padding = 4) {
  const list = Array.isArray(points) ? points : [];
  const values = list.map((p) => Math.max(0, Number(p?.[key]) || 0));
  const max = Math.max(1, ...values);
  if (list.length === 0) return { polyline: '', max, width, height };
  const step = list.length > 1 ? (width - padding * 2) / (list.length - 1) : 0;
  const coords = values.map((value, index) => {
    const x = padding + step * index;
    const y = height - padding - (value / max) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return { polyline: coords.join(' '), max, width, height };
}

export function adaptiveView(rec) {
  if (!rec || rec.available === false || !rec.label) {
    return {
      available: false,
      reason: rec?.reason || 'Recommendation unavailable — playing the standard baseline.',
    };
  }
  const multiplier = Number(rec.difficulty_multiplier ?? DIFFICULTY_MULTIPLIER[rec.label] ?? 1);
  const success = Number(rec.success_probability);
  return {
    available: true,
    label: rec.label,
    mode: rec.label,
    multiplier,
    successProbability: Number.isFinite(success) ? success : null,
    successPercent: Number.isFinite(success) ? formatPercent(success) : null,
    confidence: Number.isFinite(Number(rec.confidence)) ? Number(rec.confidence) : null,
    source: rec.source || 'unknown',
    isDemo: rec.dataset_is_synthetic === true || rec.dataset_origin === 'synthetic_generated',
    datasetOrigin: rec.dataset_origin || 'unknown',
    modelVersion: rec.model_version || null,
    runsUsed: Number(rec.runs_used) || 0,
    chance: Number.isFinite(success)
      ? success >= 0.6
        ? 'comfortable'
        : success >= 0.4
          ? 'balanced'
          : 'risky'
      : 'unknown',
  };
}

// Conservative, bounded nudge applied to the level's own vision scale.
export function applyAdaptiveVision(baseVisionScale, view) {
  const base = Number.isFinite(Number(baseVisionScale)) ? Number(baseVisionScale) : 1;
  if (!view || !view.available) return base;
  const multiplier = Number(view.multiplier);
  if (!Number.isFinite(multiplier)) return base;
  return Math.round(Math.min(2, Math.max(0.5, base * multiplier)) * 1000) / 1000;
}

export function nextTrendWindow(points) {
  const list = Array.isArray(points) ? points : [];
  return {
    hasData: list.some((p) => Number(p?.runs) > 0),
    totalRuns: list.reduce((sum, p) => sum + (Number(p?.runs) || 0), 0),
    totalCompletions: list.reduce((sum, p) => sum + (Number(p?.completions) || 0), 0),
    peakRuns: Math.max(0, ...list.map((p) => Number(p?.runs) || 0)),
  };
}
