import { API_BASE } from '../config.js';

const esc = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[ch]);

const dash = '—';
const num = (v, digits = 1) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? dash : Number(v).toFixed(digits);
const int = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? dash : String(Math.round(Number(v))));
const pct = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? dash : `${(Number(v) * 100).toFixed(1)}%`);

const CHART_META = [
  ['difficulty_distribution', 'Difficulty distribution'],
  ['kill_death_by_mode', 'Kills vs deaths by mode'],
  ['mission_completion', 'Mission completion'],
  ['survival_duration', 'Estimated survival time'],
  ['ability_usage', 'Ability usage by mode'],
  ['player_performance', 'Top players by kills'],
];

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function kpi(label, value, hint = '') {
  return `<div class="kpi-card"><span>${esc(label)}</span><b>${esc(value)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
}

function renderMlSection(info, error) {
  if (error) {
    return `<section class="codex-sec ai-lab-sec">
      <h3><span>01</span>Machine Learning Pipeline</h3>
      <div class="ai-honesty warn">Could not load /api/ml/info (${esc(error)}). Start the FastAPI backend to inspect the local model: <code>cd backend &amp;&amp; .venv\\Scripts\\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000</code></div>
    </section>`;
  }
  const meta = info.metadata || {};
  const metrics = info.metrics || {};
  const ds = meta.dataset || {};
  const split = meta.split || {};
  const features = info.features || [];
  const featureLabels = meta.feature_labels || {};
  const modelOn = !!info.model_loaded;
  const badge = modelOn
    ? `<span class="ai-pill ok">MODEL LOADED · ${esc(meta.model_type || 'model')} v${esc(meta.model_version || '?')}</span>`
    : `<span class="ai-pill warn">FALLBACK ACTIVE · ${esc(info.load_error || 'model unavailable')}</span>`;

  const featureRows = features
    .map((f) => {
      const bounds = meta.feature_bounds?.[f];
      const range = Array.isArray(bounds) ? `${bounds[0]} – ${bounds[1]}` : dash;
      return `<tr><td><code>${esc(f)}</code></td><td>${esc(featureLabels[f] || '')}</td><td>${esc(range)}</td></tr>`;
    })
    .join('');

  const cv = metrics.candidate_cv || {};
  const cvRows = Object.entries(cv)
    .map(
      ([name, m]) => `<tr class="${name === metrics.selected_model ? 'selected-row' : ''}">
        <td>${esc(name)}${name === metrics.selected_model ? ' <span class="ai-pill gold">SELECTED</span>' : ''}</td>
        <td>${num(m.cv_accuracy_mean, 4)} ± ${num(m.cv_accuracy_std, 4)}</td>
        <td>${num(m.cv_f1_macro_mean, 4)} ± ${num(m.cv_f1_macro_std, 4)}</td>
      </tr>`
    )
    .join('');

  const cm = metrics.confusion_matrix || { labels: [], matrix: [] };
  const cmHead = `<tr><th>actual \\ predicted</th>${(cm.labels || []).map((l) => `<th>${esc(l)}</th>`).join('')}</tr>`;
  const cmRows = (cm.labels || [])
    .map(
      (label, i) =>
        `<tr><th>${esc(label)}</th>${(cm.matrix?.[i] || [])
          .map((v) => `<td>${esc(v)}</td>`)
          .join('')}</tr>`
    )
    .join('');

  const report = metrics.classification_report || {};
  const classRows = Object.keys(report)
    .filter((k) => !['accuracy', 'macro avg', 'weighted avg'].includes(k))
    .map(
      (cls) =>
        `<tr><td>${esc(cls)}</td><td>${num(report[cls].precision, 3)}</td><td>${num(report[cls].recall, 3)}</td><td>${num(report[cls]['f1-score'], 3)}</td><td>${int(report[cls].support)}</td></tr>`
    )
    .join('');

  let interpretHtml = '';
  const interp = metrics.interpretability;
  if (interp?.values) {
    interpretHtml = Object.entries(interp.values)
      .map(([cls, vals]) => {
        const top = Object.entries(vals)
          .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
          .slice(0, 4)
          .map(([f, v]) => `<li><code>${esc(f)}</code><b>${v > 0 ? '+' : ''}${num(v, 3)}</b></li>`)
          .join('');
        return `<div class="interp-col"><h5>${esc(cls)}</h5><ul>${top}</ul></div>`;
      })
      .join('');
  }

  const libs = Object.entries(meta.libraries || {})
    .map(([k, v]) => `<span class="ai-pill">${esc(k)} ${esc(v)}</span>`)
    .join('');

  return `<section class="codex-sec ai-lab-sec">
    <h3><span>01</span>Machine Learning Pipeline</h3>
    <div class="ai-badges">
      ${badge}
      <span class="ai-pill gold">ADVISORY ONLY</span>
      <span class="ai-pill">CONTROLS REALTIME COMBAT: NO</span>
      <span class="ai-pill">CONTROLS MULTIPLAYER: NO</span>
    </div>
    <div class="ai-honesty">
      <b>Dataset label: ${esc(ds.label || 'unknown')}.</b>
      ${esc(ds.description || '')}
      Metrics are measured on a held-out split of synthetic data and are <b>not</b> a claim about real player populations.
    </div>
    <div class="ai-grid">
      <div class="ai-fact"><span>Model</span><b>${esc(meta.model_name || 'Difficulty classifier')}</b><small>${esc(meta.task || '')}</small></div>
      <div class="ai-fact"><span>Dataset</span><b>${int(ds.rows)} rows · seed ${esc(ds.seed ?? dash)}</b><small>SHA-256 ${esc(String(ds.sha256 || '').slice(0, 16))}…</small></div>
      <div class="ai-fact"><span>Split</span><b>${int(split.train_rows)} train / ${int(split.test_rows)} test</b><small>${esc(split.method || '')} (test_size=${esc(split.test_size ?? dash)})</small></div>
      <div class="ai-fact"><span>Artifact</span><b>${esc(meta.model_file || 'difficulty_model.joblib')}</b><small>Trained ${esc(String(meta.trained_at || '').replace('T', ' ').slice(0, 19))} UTC</small></div>
    </div>
    <h4>Features used at inference (${features.length})</h4>
    <div class="table-wrap"><table class="ai-table">
      <thead><tr><th>Feature</th><th>Meaning</th><th>Valid range (clamped)</th></tr></thead>
      <tbody>${featureRows}</tbody>
    </table></div>
    <p class="ai-note">Class mapping: ${Object.entries(info.label_to_difficulty || {})
      .map(([k, v]) => `<code>${esc(k)}</code> → difficulty ×${esc(v)}`)
      .join(' · ')}</p>
    <h4>Held-out test metrics (20% stratified split, never seen in training)</h4>
    <div class="kpi-grid">
      ${kpi('Test accuracy', num(metrics.test_accuracy, 4))}
      ${kpi('Balanced accuracy', num(metrics.test_balanced_accuracy, 4))}
      ${kpi('F1 macro', num(metrics.test_f1_macro, 4))}
      ${kpi('Precision macro', num(metrics.test_precision_macro, 4))}
      ${kpi('Recall macro', num(metrics.test_recall_macro, 4))}
      ${kpi('Test rows', int(metrics.test_rows))}
    </div>
    <h4>Candidate model selection (5-fold cross-validation on the training split)</h4>
    <div class="table-wrap"><table class="ai-table">
      <thead><tr><th>Candidate</th><th>CV accuracy (mean ± std)</th><th>CV F1 macro (mean ± std)</th></tr></thead>
      <tbody>${cvRows || `<tr><td colspan="3">${dash}</td></tr>`}</tbody>
    </table></div>
    <div class="ai-two-col">
      <div>
        <h4>Confusion matrix (test split)</h4>
        <div class="table-wrap"><table class="ai-table compact">
          <thead>${cmHead}</thead><tbody>${cmRows || `<tr><td>${dash}</td></tr>`}</tbody>
        </table></div>
      </div>
      <div>
        <h4>Per-class test report</h4>
        <div class="table-wrap"><table class="ai-table compact">
          <thead><tr><th>Class</th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr></thead>
          <tbody>${classRows || `<tr><td colspan="5">${dash}</td></tr>`}</tbody>
        </table></div>
      </div>
    </div>
    ${
      interpretHtml
        ? `<h4>Interpretability (${esc(interp.kind || '')}) — strongest features per class</h4>
           <div class="interp-grid">${interpretHtml}</div>`
        : ''
    }
    <p class="ai-note">${esc(metrics.note || '')}</p>
    <h4>Reproducible pipeline &amp; retraining</h4>
    <ol class="ai-steps">
      <li><b>Generate labelled data</b> — <code>backend/app/ml/dataset.py</code> writes <code>training_data.csv</code> with explicit <code>data_origin=synthetic_generated</code> and <code>is_synthetic=true</code> columns.</li>
      <li><b>Validate features</b> — <code>backend/app/ml/features.py</code> clamps and sanitises every input before training and inference.</li>
      <li><b>Split &amp; select</b> — stratified 80/20 train/test split, then 5-fold CV compares LogisticRegression vs RandomForest; the best macro-F1 model is kept.</li>
      <li><b>Evaluate</b> — accuracy, balanced accuracy, precision/recall/F1, confusion matrix and classification report are measured on the untouched test split.</li>
      <li><b>Persist</b> — <code>joblib</code> model + metadata JSON (SHA-256, seed, split, libraries) are saved under <code>backend/ml/artifacts/</code>.</li>
      <li><b>Serve</b> — FastAPI loads the artifact lazily; if it is missing or corrupt, <code>/api/ml/predict</code> returns a documented rule-based fallback marked <code>source=fallback_heuristic</code>.</li>
    </ol>
    <pre class="ai-code">cd backend
.venv\\Scripts\\python.exe ml\\train_model.py          # regenerate dataset + retrain + evaluate
.venv\\Scripts\\python.exe ml\\generate_data.py        # regenerate dataset CSV only
.venv\\Scripts\\python.exe -m unittest tests.test_act4 -v</pre>
    <h4>Inference API</h4>
    <p class="ai-note">Endpoints: <code>GET /api/ml/info</code>, <code>POST /api/ml/predict</code> (8 numeric features), <code>GET /api/ml/recommend/{player_key}</code> (aggregates the player's recent stored runs). Fallback behaviour: ${esc(info.fallback_behavior || '')}</p>
    ${libs ? `<div class="ai-badges">${libs}</div>` : ''}
    <h4>Try the advisory model for this browser</h4>
    <p class="ai-note">The recommendation below is shown at the end of a run on the results screen as advice only. It never modifies enemy scaling during a live match and never touches multiplayer combat or scores.</p>
    <div class="ai-recommend-row">
      <button id="ailab-recommend-btn" class="btn small-btn primary" type="button">GET MY ADVISORY DIFFICULTY</button>
      <span id="ailab-recommend-status" class="ai-note"></span>
    </div>
    <div id="ailab-recommend-output"></div>
  </section>`;
}

function renderRecommendation(r) {
  const probs = Object.entries(r.probabilities || {})
    .map(([k, v]) => `<li><code>${esc(k)}</code><b>${(Number(v) * 100).toFixed(1)}%</b></li>`)
    .join('');
  const featRows = Object.entries(r.features || {})
    .map(([k, v]) => `<tr><td><code>${esc(k)}</code></td><td>${typeof v === 'number' ? num(v, 3) : dash}</td></tr>`)
    .join('');
  return `<div class="ai-recommend-card">
    <div class="ai-badges">
      <span class="ai-pill ${r.fallback ? 'warn' : 'ok'}">${r.fallback ? 'FALLBACK HEURISTIC' : 'ML MODEL'}</span>
      <span class="ai-pill">source: ${esc(r.source || '')}</span>
      <span class="ai-pill gold">ADVISORY ONLY</span>
    </div>
    <div class="ai-recommend-main">
      <div><span>LABEL</span><b>${esc(String(r.label || '').toUpperCase())}</b></div>
      <div><span>DIFFICULTY</span><b>×${esc(r.recommended_difficulty ?? dash)}</b></div>
      <div><span>${r.fallback ? 'HEURISTIC SCORE' : 'CONFIDENCE'}</span><b>${r.fallback ? num(r.heuristic_score, 3) : pct(r.confidence)}</b></div>
    </div>
    <p class="ai-note">${esc(r.label_description || '')}</p>
    ${probs ? `<ul class="interp-list">${probs}</ul>` : ''}
    ${r.fallback_reason ? `<p class="ai-note">Fallback reason: <code>${esc(r.fallback_reason)}</code></p>` : ''}
    <p class="ai-note"><b>Feature basis:</b> ${esc(r.feature_basis || '')} · runs used: ${esc(r.runs_used ?? dash)}. ${esc(r.feature_note || '')}</p>
    <div class="table-wrap"><table class="ai-table compact"><thead><tr><th>Feature</th><th>Value</th></tr></thead><tbody>${featRows}</tbody></table></div>
    <p class="ai-note">${esc(r.note || '')}</p>
  </div>`;
}

function renderAnalyticsSection(summary, error) {
  if (error) {
    return `<section class="codex-sec ai-lab-sec">
      <h3><span>02</span>Data Science Analytics Dashboard</h3>
      <div class="ai-honesty warn">Could not load /api/analytics/summary (${esc(error)}). Start the local FastAPI backend to compute analytics from SQLite.</div>
    </section>`;
  }
  const src = summary.data_source || {};
  const rec = src.records_used || {};
  const k = summary.kpis || {};
  const cov = summary.coverage || {};
  const stamp = Date.now();
  const charts = CHART_META.map(
    ([name, label]) => `<figure class="ai-chart">
      <img src="${API_BASE}/api/analytics/chart/${name}.png?t=${stamp}" alt="${esc(label)} chart" loading="lazy" width="640" height="360" />
      <figcaption>${esc(label)}</figcaption>
    </figure>`
  ).join('');
  const modeRows = (summary.modes || [])
    .map(
      (m) => `<tr><td>${esc(m.mode)}</td><td>${int(m.runs)}</td><td>${int(m.total_kills)}</td><td>${int(m.total_deaths)}</td><td>${num(m.avg_kills, 2)}</td><td>${num(m.avg_deaths, 2)}</td><td>${num(m.avg_duration_s, 1)}s</td></tr>`
    )
    .join('');
  const failureRows = (summary.level_failures || [])
    .map((l) => `<tr><td>Level ${esc(l.level)}</td><td>${int(l.runs)}</td><td>${int(l.failures)}</td><td>${pct(l.failure_rate)}</td></tr>`)
    .join('');
  const topRows = (summary.top_players || [])
    .map(
      (p) => `<tr><td>${esc(p.player_name)}</td><td>${int(p.runs)}</td><td>${int(p.total_kills)}</td><td>${int(p.total_deaths)}</td><td>${num(p.avg_kills, 2)}</td><td>${pct(p.avg_accuracy)}</td><td>${num(p.avg_survival_s, 1)}s</td></tr>`
    )
    .join('');
  const emptyNote = summary.empty
    ? `<div class="ai-honesty warn"><b>No gameplay records stored yet.</b> The analytics tables are empty, KPIs honestly show ${dash}, the CSV export contains only headers and each chart renders an empty-state placeholder. Play a run to populate real data.</div>`
    : summary.no_run_data
      ? `<div class="ai-honesty warn"><b>No run records (difficulty_stats) yet.</b> Only ${int(rec.matches)} match summary row(s) exist in the matches table, so run-based metrics are unavailable rather than invented.</div>`
      : '';

  return `<section class="codex-sec ai-lab-sec">
    <h3><span>02</span>Data Science Analytics Dashboard</h3>
    <p class="ai-note">Live descriptive analytics computed with pandas + numpy from stored SQLite gameplay records. Charts are rendered server-side with Matplotlib. Generated ${esc(String(summary.generated_at || '').replace('T', ' ').slice(0, 19))} UTC from <code>${esc(src.database || 'SQLite')}</code> (${esc((src.tables || []).join(', '))}).</p>
    <div class="ai-badges">
      <span class="ai-pill">RUN ROWS: ${int(rec.difficulty_stats ?? k.total_runs)}</span>
      <span class="ai-pill">MATCH ROWS: ${int(rec.matches ?? k.total_matches)}</span>
      <span class="ai-pill">ENRICHED ROWS: ${int(src.enriched_rows)}</span>
      <span class="ai-pill">LEGACY ROWS: ${int(src.legacy_rows)}</span>
    </div>
    ${emptyNote}
    <div class="kpi-grid">
      ${kpi('Stored runs', int(k.total_runs))}
      ${kpi('Unique players', int(k.unique_players))}
      ${kpi('Average kills / run', num(k.avg_kills, 2))}
      ${kpi('Average deaths / run', num(k.avg_deaths, 2))}
      ${kpi('K / D ratio', num(k.kd_ratio, 2), 'null when total deaths = 0')}
      ${kpi('Average bolt accuracy', pct(k.avg_accuracy))}
      ${kpi('Avg estimated survival', k.avg_survival_s === null ? dash : `${num(k.avg_survival_s, 1)}s`, 'duration / (deaths + 1)')}
      ${kpi('Average run score', num(k.avg_run_score, 1), 'enriched rows only')}
      ${kpi('Average score (matches)', num(k.avg_score, 1), `from ${int(k.total_matches)} match rows`)}
      ${kpi('Highest score', int(k.max_score))}
      ${kpi('Average difficulty', num(k.avg_difficulty, 3))}
      ${kpi('Mission completion', pct(k.mission_completion_rate), `${int(cov.mission_rows ?? 0)} rows with missions`)}
      ${kpi('Win rate', pct(k.win_rate), `${int(cov.outcome_known_rows ?? 0)} rows with outcome`)}
      ${kpi('Level failure rate', pct(k.level_failure_rate), 'enriched rows only')}
      ${kpi('Avg ability uses / run', num(k.avg_ability_uses, 2), `${int(cov.ability_rows ?? 0)} enriched rows`)}
      ${kpi('Ability uses / min', num(k.ability_usage_per_min, 2))}
    </div>
    <div class="ai-download-row">
      <a class="btn small-btn primary" href="${API_BASE}/api/analytics/csv" download="superhero_arena_runs.csv">EXPORT RUNS CSV</a>
      <span class="ai-note">Raw rows from difficulty_stats with player names joined (legacy missing fields are blank, never fabricated).</span>
    </div>
    <h4>Charts</h4>
    <div class="ai-chart-grid">${charts}</div>
    <details class="ai-details" open>
      <summary>Coverage &amp; data-honesty notes</summary>
      <ul class="ai-notes-list">${(summary.coverage_notes || []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
    </details>
    <div class="ai-two-col">
      <div>
        <h4>Mode breakdown</h4>
        <div class="table-wrap"><table class="ai-table compact">
          <thead><tr><th>Mode</th><th>Runs</th><th>Kills</th><th>Deaths</th><th>Avg K</th><th>Avg D</th><th>Avg duration</th></tr></thead>
          <tbody>${modeRows || `<tr><td colspan="7">No run data yet</td></tr>`}</tbody>
        </table></div>
      </div>
      <div>
        <h4>Story level failures</h4>
        <div class="table-wrap"><table class="ai-table compact">
          <thead><tr><th>Level</th><th>Runs</th><th>Failures</th><th>Failure rate</th></tr></thead>
          <tbody>${failureRows || `<tr><td colspan="4">No story outcome data yet</td></tr>`}</tbody>
        </table></div>
      </div>
    </div>
    <h4>Top players by kills (stored runs)</h4>
    <div class="table-wrap"><table class="ai-table compact">
      <thead><tr><th>Player</th><th>Runs</th><th>Kills</th><th>Deaths</th><th>Avg K</th><th>Avg accuracy</th><th>Avg survival</th></tr></thead>
      <tbody>${topRows || `<tr><td colspan="7">No player run data yet</td></tr>`}</tbody>
    </table></div>
  </section>`;
}

function renderRulesVsMl() {
  return `<section class="codex-sec ai-lab-sec">
    <h3><span>03</span>Rule-Based Game AI vs Machine Learning</h3>
    <div class="table-wrap"><table class="ai-table">
      <thead><tr><th>System</th><th>What it actually is</th><th>How it affects gameplay</th></tr></thead>
      <tbody>
        <tr><td>Voidbots, Director, NEXUS-9 boss, AEGIS</td><td>Rule-based / heuristic game AI written in JavaScript (state machines, weighted rolls, cooldown tokens, adaptive difficulty tweaks). No ML model runs inside a live match.</td><td>Runs locally at 60 FPS: enemy movement, attack tokens, boss phases, companion support, adaptive scaling.</td></tr>
        <tr><td>Advisory difficulty classifier</td><td><b>Real machine learning:</b> scikit-learn LogisticRegression pipeline trained offline on a labelled synthetic dataset, evaluated on a held-out split, saved with joblib.</td><td>Called after a run finishes; shows a label (easy/standard/hard) as advice on the results screen. Never changes live combat or multiplayer outcomes.</td></tr>
        <tr><td>Analytics dashboard</td><td>Descriptive data science with pandas/numpy/matplotlib over real SQLite rows.</td><td>Read-only reporting: KPIs, charts, CSV export. Missing data is reported as missing, not estimated.</td></tr>
      </tbody>
    </table></div>
  </section>`;
}

export async function renderAiLab(container, { getPlayerKey } = {}) {
  container.innerHTML = `<section class="codex-sec"><p class="ai-note">Loading local ML registry and analytics from the FastAPI backend…</p></section>`;
  const [mlRes, anRes] = await Promise.allSettled([
    fetchJson(`${API_BASE}/api/ml/info`),
    fetchJson(`${API_BASE}/api/analytics/summary`),
  ]);
  const mlInfo = mlRes.status === 'fulfilled' ? mlRes.value : null;
  const mlErr = mlRes.status === 'rejected' ? mlRes.reason?.message || 'unreachable' : null;
  const anInfo = anRes.status === 'fulfilled' ? anRes.value : null;
  const anErr = anRes.status === 'rejected' ? anRes.reason?.message || 'unreachable' : null;

  container.innerHTML = `
    <div class="ai-lab-head">
      <span class="codex-kicker">LOCAL ML + DATA SCIENCE</span>
      <p class="ai-note">100% free and local: scikit-learn training offline, FastAPI serving predictions, pandas + matplotlib analytics from SQLite. No paid APIs, no cloud services, no fabricated data.</p>
    </div>
    ${renderMlSection(mlInfo, mlErr)}
    ${renderAnalyticsSection(anInfo, anErr)}
    ${renderRulesVsMl()}
  `;

  const btn = container.querySelector('#ailab-recommend-btn');
  const status = container.querySelector('#ailab-recommend-status');
  const out = container.querySelector('#ailab-recommend-output');
  btn?.addEventListener('click', async () => {
    btn.disabled = true;
    status.textContent = 'Asking FastAPI /api/ml/recommend…';
    out.innerHTML = '';
    try {
      const key = encodeURIComponent((getPlayerKey?.() || 'anonymous').slice(0, 64));
      const data = await fetchJson(`${API_BASE}/api/ml/recommend/${key}`);
      out.innerHTML = renderRecommendation(data);
      status.textContent = '';
    } catch (err) {
      status.textContent = `Request failed: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}
