// Freie Analyse: Auswahl, Diagramm (eigenes SVG), Tabelle, Beladestatistik

import { esc } from './home.js';
import { PRESETS } from './report-view.js';
import { formatPercent } from './format.js';

/** Farben je Platz (fest, nicht nach Rang), geprüft auf Farbsehschwächen; Werte in style.css als --series-1…3 */
const SLOTS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];

const nf = (/** @type {number} */ d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
/** Wert je Einheit für die Anzeige @param {number|null} v @param {string} unit */
export function formatValue(v, unit) {
  if (v === null || !Number.isFinite(v)) return '–';
  if (unit === 'share') return formatPercent(v, true);
  if (unit === 'kg') return `${nf(Math.abs(v) < 100 ? 1 : 0).format(v)} kg`;
  if (unit === 'min') return `${nf(0).format(v)} min`;
  return nf(0).format(v);
}
/** Achsenwert mit so vielen Nachkommastellen, wie der Schritt braucht @param {number} v @param {string} unit @param {number} step */
const tickText = (v, unit, step) => {
  const s = unit === 'share' ? step * 100 : step;
  const d = Math.min(3, Math.max(0, -Math.floor(Math.log10(s) + 1e-9) + (s / 10 ** Math.floor(Math.log10(s) + 1e-9) === 2.5 ? 1 : 0)));
  return unit === 'share' ? `${nf(d).format(v * 100)} %` : nf(d).format(v);
};

/** Runde Achsenwerte @param {number} lo @param {number} hi */
function niceTicks(lo, hi) {
  if (lo === hi) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; }
  const raw = (hi - lo) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(lo / step) * step;
  const ticks = [];
  for (let t = start; t <= hi + step * 0.001; t += step) ticks.push(Math.round(t / step) * step);
  if (ticks.at(-1) < hi) ticks.push(ticks.at(-1) + step);
  return ticks;
}

const shortDate = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const pointLabel = (/** @type {any} */ p, /** @type {string} */ g) => (g === 'feeding'
  ? new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(p.at))
  : new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${p.date}T12:00:00Z`)));

/**
 * Diagramm: je Einheit ein Feld übereinander mit gemeinsamer Zeitachse (statt zwei y-Achsen in einem Feld)
 * @param {ReturnType<typeof import('../core/analysis.js').analysisSeries>} r @param {'line'|'bar'} kind @param {number|undefined} selected
 */
function renderChart(r, kind, selected) {
  const n = r.x.length;
  if (!n) return '<p class="muted">Keine Fütterungen im Zeitraum.</p>';
  const W = 340, L = 46, R = 8, PH = 130, GAP = 26, XB = 22;
  const units = [...new Set(r.series.map((s) => s.unit))];
  const iw = W - L - R;
  const band = iw / n;
  const cx = (/** @type {number} */ i) => L + band * (i + 0.5);
  const H = units.length * PH + (units.length - 1) * GAP + XB;
  const parts = [];
  units.forEach((unit, ui) => {
    const top = ui * (PH + GAP) + 6;
    const ss = r.series.map((s, si) => ({ s, si })).filter((x) => x.s.unit === unit);
    const vals = ss.flatMap((x) => x.s.values).filter((v) => v !== null && Number.isFinite(v));
    if (!vals.length) { parts.push(`<text x="${L}" y="${top + PH / 2}" class="an-empty">keine Werte</text>`); return; }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (kind === 'bar' || unit !== 'share') lo = Math.min(lo, kind === 'bar' ? 0 : lo);
    if (kind === 'bar') hi = Math.max(hi, 0);
    const ticks = niceTicks(lo, hi);
    const t0 = ticks[0], t1 = /** @type {number} */ (ticks.at(-1));
    const y = (/** @type {number} */ v) => top + PH - ((v - t0) / (t1 - t0)) * PH;
    for (const t of ticks) parts.push(`<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="${t === 0 ? 'an-zero' : 'an-grid'}"/><text x="${L - 5}" y="${(y(t) + 4).toFixed(1)}" class="an-tick" text-anchor="end">${esc(tickText(t, unit, ticks[1] - ticks[0]))}</text>`);
    ss.forEach(({ s, si }, k) => {
      const color = SLOTS[si];
      if (kind === 'bar') {
        const bw = Math.max(1, (band * 0.8) / ss.length - (ss.length > 1 ? 2 : 0));
        s.values.forEach((v, i) => {
          if (v === null || !Number.isFinite(v)) return;
          const x0 = L + band * i + band * 0.1 + k * (bw + (ss.length > 1 ? 2 : 0));
          const ya = y(Math.max(0, v)), yb = y(Math.min(0, v));
          parts.push(`<rect x="${x0.toFixed(1)}" y="${ya.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yb - ya).toFixed(1)}" rx="${Math.min(2, bw / 2)}" fill="${color}"/>`);
        });
      } else {
        let seg = [];
        const flush = () => { if (seg.length > 1) parts.push(`<polyline points="${seg.join(' ')}" class="an-line" stroke="${color}"/>`); seg = []; };
        s.values.forEach((v, i) => { if (v === null || !Number.isFinite(v)) flush(); else seg.push(`${cx(i).toFixed(1)},${y(v).toFixed(1)}`); });
        flush();
        if (n <= 45) s.values.forEach((v, i) => { if (v !== null && Number.isFinite(v)) parts.push(`<circle cx="${cx(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${n <= 20 ? 4 : 2.5}" fill="${color}" class="an-dot"/>`); });
      }
    });
  });
  // Zeitachse: Anfang, Mitte, Ende
  const xi = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  for (const i of xi) parts.push(`<text x="${cx(i).toFixed(1)}" y="${H - 6}" class="an-tick" text-anchor="${i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}">${esc(shortDate(r.x[i].date))}</text>`);
  if (selected !== undefined && selected < n) parts.push(`<line x1="${cx(selected).toFixed(1)}" x2="${cx(selected).toFixed(1)}" y1="4" y2="${H - XB}" class="an-cross"/>`);
  // Tippflächen je Zeitpunkt (größer als die Marken)
  const hits = r.x.map((_, i) => `<rect x="${(L + band * i).toFixed(1)}" y="0" width="${band.toFixed(1)}" height="${H - XB}" class="an-hit" data-action="analysis-pick" data-index="${i}"/>`).join('');
  return `<svg class="an-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagramm der gewählten Werte">${parts.join('')}${hits}</svg>`;
}

/**
 * @param {any} a Zustand der Analyse
 * @param {{result: ReturnType<typeof import('../core/analysis.js').analysisSeries>|null, problems:string[], metrics: readonly any[], groups:{id:string, name:string}[],
 *   feeds:{id:string, name:string}[], stats: ReturnType<typeof import('../core/analysis.js').loadingStats>}} info
 */
export function renderAnalysis(a, info) {
  const chip = (/** @type {string} */ action, /** @type {string} */ value, /** @type {string} */ label, /** @type {boolean} */ on) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  const metricSelect = (/** @type {any} */ s, /** @type {number} */ i) => `<select data-analysis-series="${i}" data-field="metric" aria-label="Wert ${i + 1}">
      ${info.metrics.map((m) => `<option value="${m.key}" ${m.key === s.metric ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>`;
  const feedSelect = (/** @type {any} */ s, /** @type {number} */ i) => (info.metrics.find((m) => m.key === s.metric)?.needsFeed
    ? `<select data-analysis-series="${i}" data-field="feedId" aria-label="Futtermittel"><option value="">Futtermittel wählen …</option>
        ${info.feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === s.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>` : '');
  const rows = a.series.map((/** @type {any} */ s, /** @type {number} */ i) => `<div class="an-series">
      <span class="an-swatch" style="background:${SLOTS[i]}" aria-hidden="true"></span>
      <div class="an-pick">${metricSelect(s, i)}${feedSelect(s, i)}</div>
      ${a.series.length > 1 ? `<button class="icon" data-action="analysis-remove" data-index="${i}" aria-label="Wert entfernen">✕</button>` : ''}</div>`).join('');
  const r = info.result;
  const sel = r && a.selected !== undefined && a.selected < r.x.length ? a.selected : undefined;
  const legend = r ? `<div class="an-legend small">${r.series.map((s, i) => `<span><span class="an-swatch" style="background:${SLOTS[i]}"></span>${esc(s.label)}${sel !== undefined ? ` <strong>${esc(formatValue(s.values[sel], s.unit))}</strong>` : ''}</span>`).join('')}</div>` : '';
  const table = r && r.x.length ? `<details class="small"><summary>Tabelle</summary><div class="table-scroll"><table class="summary compact">
      <thead><tr><th>${r.granularity === 'feeding' ? 'Fütterung' : 'Tag'}</th>${r.series.map((s) => `<th class="num">${esc(s.label)}</th>`).join('')}</tr></thead>
      <tbody>${r.x.map((p, i) => `<tr><td>${esc(pointLabel(p, r.granularity))}</td>${r.series.map((s) => `<td class="num">${esc(formatValue(s.values[i], s.unit))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
  return `<section class="card filters">
      <div class="chip-row">${PRESETS.map((p) => chip('analysis-preset', p.key, p.label, a.preset === p.key)).join('')}</div>
      <div class="two">
        <label class="input"><span class="label">von</span><input type="date" data-analysis="from" value="${esc(a.from)}"></label>
        <label class="input"><span class="label">bis</span><input type="date" data-analysis="to" value="${esc(a.to)}"></label>
      </div>
      <label class="input"><span class="label">Gruppe (Hauptgruppe der Fütterung)</span><select data-analysis="groupId"><option value="">alle Gruppen</option>
        ${info.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === a.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      <div class="segmented">${chip('analysis-gran', 'day', 'je Tag', a.granularity === 'day')}${chip('analysis-gran', 'feeding', 'je Fütterung', a.granularity === 'feeding')}</div>
    </section>
    <section class="card">
      <h2>Werte</h2>
      ${rows}
      ${a.series.length < 3 ? '<button class="link" data-action="analysis-add">+ Wert</button>' : ''}
      ${info.problems.length ? `<div class="message">${info.problems.map(esc).join('<br>')}</div>` : ''}
    </section>
    ${r ? `<section class="card">
      <div class="mini-head"><h2>Verlauf</h2><div class="segmented small-seg">${chip('analysis-chart', 'line', 'Linie', a.chart === 'line')}${chip('analysis-chart', 'bar', 'Balken', a.chart === 'bar')}</div></div>
      ${legend}
      ${renderChart(r, a.chart, sel)}
      <p class="muted small">${sel !== undefined ? `Gewählt: ${esc(pointLabel(r.x[sel], r.granularity))}. ` : 'Tippe ins Diagramm für die Werte eines Zeitpunkts. '}${new Set(r.series.map((s) => s.unit)).size > 1 ? 'Je Einheit ein eigenes Feld, gemeinsame Zeitachse.' : ''}</p>
      ${table}
      <button class="secondary big" data-action="analysis-csv">CSV exportieren</button>
    </section>` : ''}
    ${renderLoadingStats(info.stats)}`;
}

/** @param {ReturnType<typeof import('../core/analysis.js').loadingStats>} s */
function renderLoadingStats(s) {
  if (!s.feedings) return '';
  const rows = s.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${f.count}× geladen</span></td>
      <td class="num">${formatPercent(f.meanDeviation, true)}</td><td class="num">${formatPercent(f.meanAbsDeviation)}</td><td class="num">${formatPercent(f.withinShare)}</td></tr>`).join('');
  return `<section class="card">
    <h2>Beladestatistik</h2>
    <p class="muted small">${s.feedings} Fütterungen mit Mischwagen im Zeitraum${s.meanLoadMinutes !== null ? ` · Beladedauer im Mittel ${nf(0).format(s.meanLoadMinutes)} min` : ''}.</p>
    <table class="summary compact"><thead><tr><th>Futtermittel</th><th class="num">Ø Abw.</th><th class="num">Ø Betrag</th><th class="num">bis 3 %</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">Ø Abw. mit Vorzeichen zeigt, ob eher zu viel oder zu wenig geladen wird; Ø Betrag, wie genau. „bis 3 %“: Anteil der Beladungen höchstens 3 % daneben.</p>
  </section>`;
}
