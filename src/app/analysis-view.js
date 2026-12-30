// Freie Analyse: Auswahl, Diagramm (eigenes SVG), Tabelle, Beladestatistik

import { dateLocale, tr, trMessage } from './i18n.js';
import { renderWeatherCredit } from './weather-view.js';
import { esc } from './home.js';
import { presets } from './report-view.js';
import { formatPercent } from './format.js';

/** Farben je Platz (fest, nicht nach Rang), geprüft auf Farbsehschwächen; Werte in style.css als --series-1…3 */
const SLOTS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];

const nf = (/** @type {number} */ d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });
/** Wert je Einheit für die Anzeige @param {number|null} v @param {string} unit */
export function formatValue(v, unit) {
  if (v === null || !Number.isFinite(v)) return '–';
  if (unit === 'share') return formatPercent(v, true);
  if (unit === 'kg') return `${nf(Math.abs(v) < 100 ? 1 : 0).format(v)} kg`;
  if (unit === 'min') return `${nf(Math.abs(v) < 10 ? 1 : 0).format(v)} min`;
  if (unit === '€') return `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} €`;
  if (unit === 'mm' || unit === '°C' || unit === 'h') return `${nf(1).format(v)} ${unit}`;
  if (unit === '%') return `${nf(2).format(v)} %`;
  if (unit === 'THI' || unit === 'Index') return nf(1).format(v);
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
/** Bezeichnung einer Reihe; je Futtermittel steht dessen Name hinter dem Doppelpunkt @param {string} label */
function seriesLabel(label) {
  const i = label.indexOf(': ');
  return i < 0 ? trMessage(label) : `${trMessage(label.slice(0, i))}: ${label.slice(i + 2)}`;
}
const pointLabel = (/** @type {any} */ p, /** @type {string} */ g) => (g === 'feeding'
  ? new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(p.at))
  : new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${p.date}T12:00:00Z`)));

/**
 * Diagramm: je Einheit ein Feld übereinander mit gemeinsamer Zeitachse, oder auf Wunsch (dual) beide Einheiten in
 * einem Feld mit Achse links und rechts.
 * @param {ReturnType<typeof import('../core/analysis.js').analysisSeries>} r @param {'line'|'bar'} kind @param {number|undefined} selected @param {boolean} dual @param {boolean} [wide] größer gezeichnet, mit mehr Zeitangaben
 */
function renderChart(r, kind, selected, dual, wide = false) {
  const n = r.x.length;
  if (!n) return `<p class="muted">${tr('Keine Fütterungen im Zeitraum.')}</p>`;
  const units = [...new Set(r.series.map((s) => s.unit))];
  const twoAxes = dual && units.length === 2;
  const W = wide ? 860 : 340, L = 46, R = twoAxes ? 46 : 8, PH = wide ? (units.length === 1 || twoAxes ? 340 : 220) : twoAxes ? 180 : 130, GAP = 26, XB = 22;
  const panels = twoAxes ? [units] : units.map((u) => [u]);
  const iw = W - L - R;
  const band = iw / n;
  const cx = (/** @type {number} */ i) => L + band * (i + 0.5);
  const H = panels.length * PH + (panels.length - 1) * GAP + XB;
  const parts = [];
  // Balken: alle Werte eines Felds nebeneinander je Zeitpunkt
  const barSlots = (/** @type {string[]} */ us) => r.series.map((s, si) => ({ s, si })).filter((x) => us.includes(x.s.unit));
  panels.forEach((us, pi) => {
    const top = pi * (PH + GAP) + 6;
    const inPanel = barSlots(us);
    us.forEach((unit, side) => {
      const ss = inPanel.filter((x) => x.s.unit === unit);
      const vals = ss.flatMap((x) => x.s.values).filter((v) => v !== null && Number.isFinite(v));
      if (!vals.length) { parts.push(`<text x="${side ? W - R : L}" y="${top + PH / 2 + side * 14}" class="an-empty" text-anchor="${side ? 'end' : 'start'}">${tr('keine Werte')}</text>`); return; }
      let lo = Math.min(...vals), hi = Math.max(...vals);
      if (kind === 'bar') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      const ticks = niceTicks(lo, hi);
      const t0 = ticks[0], t1 = /** @type {number} */ (ticks.at(-1));
      const y = (/** @type {number} */ v) => top + PH - ((v - t0) / (t1 - t0)) * PH;
      for (const t of ticks) {
        // Gitterlinien nur für die linke Achse; die rechte bekommt nur Beschriftung und kurze Striche
        if (side === 0) parts.push(`<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="${t === 0 ? 'an-zero' : 'an-grid'}"/>`);
        else parts.push(`<line x1="${W - R}" x2="${W - R + 4}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="an-zero"/>`);
        parts.push(`<text x="${side ? W - R + 7 : L - 5}" y="${(y(t) + 4).toFixed(1)}" class="an-tick" text-anchor="${side ? 'start' : 'end'}">${esc(tickText(t, unit, ticks[1] - ticks[0]))}</text>`);
      }
      ss.forEach(({ s, si }) => {
        const color = SLOTS[si];
        if (kind === 'bar') {
          const k = inPanel.findIndex((x) => x.si === si);
          const m = inPanel.length;
          const gap = m > 1 ? 2 : 0;
          const bw = Math.max(1, (band * 0.8) / m - gap);
          s.values.forEach((v, i) => {
            if (v === null || !Number.isFinite(v)) return;
            const x0 = L + band * i + band * 0.1 + k * (bw + gap);
            const ya = y(Math.max(0, v)), yb = y(Math.min(0, v));
            parts.push(`<rect x="${x0.toFixed(1)}" y="${ya.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yb - ya).toFixed(1)}" rx="${Math.min(2, bw / 2)}" fill="${color}"/>`);
          });
        } else {
          let seg = [];
          const flush = () => { if (seg.length > 1) parts.push(`<polyline points="${seg.join(' ')}" class="an-line${side ? ' an-right' : ''}" stroke="${color}"/>`); seg = []; };
          s.values.forEach((v, i) => { if (v === null || !Number.isFinite(v)) flush(); else seg.push(`${cx(i).toFixed(1)},${y(v).toFixed(1)}`); });
          flush();
          if (n <= 45) s.values.forEach((v, i) => { if (v !== null && Number.isFinite(v)) parts.push(`<circle cx="${cx(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${n <= 20 ? 4 : 2.5}" fill="${color}" class="an-dot"/>`); });
        }
      });
    });
  });
  // Zeitachse: Anfang, Mitte, Ende; breit bis zu 7 Angaben
  const marks = wide ? Math.min(n - 1, 6) : 2;
  const xi = [...new Set(Array.from({ length: marks + 1 }, (_, i) => Math.floor(((n - 1) * i) / Math.max(1, marks))))];
  for (const i of xi) parts.push(`<text x="${cx(i).toFixed(1)}" y="${H - 6}" class="an-tick" text-anchor="${i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}">${esc(shortDate(r.x[i].date))}</text>`);
  if (selected !== undefined && selected < n) parts.push(`<line x1="${cx(selected).toFixed(1)}" x2="${cx(selected).toFixed(1)}" y1="4" y2="${H - XB}" class="an-cross"/>`);
  // Tippflächen je Zeitpunkt (größer als die Marken)
  const hits = r.x.map((_, i) => `<rect x="${(L + band * i).toFixed(1)}" y="0" width="${band.toFixed(1)}" height="${H - XB}" class="an-hit" data-action="analysis-pick" data-index="${i}">${wide ? `<title>${esc([pointLabel(r.x[i], r.granularity), ...r.series.map((s) => `${seriesLabel(s.label)}: ${formatValue(s.values[i], s.unit)}`)].join('\n'))}</title>` : ''}</rect>`).join('');
  return `<svg class="an-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tr('Diagramm der gewählten Werte')}">${parts.join('')}${hits}</svg>`;
}

/**
 * @param {any} a Zustand der Analyse
 * @param {{result: ReturnType<typeof import('../core/analysis.js').analysisSeries>|null, problems:string[], metrics: readonly any[], groups:{id:string, name:string}[],
 *   feeds:{id:string, name:string}[], stats: ReturnType<typeof import('../core/analysis.js').loadingStats>, scoops?: ReturnType<typeof import('../core/analysis.js').scoopStats>, views:{id:string, name:string}[], wide?:boolean, weatherSources?:string[]}} info weatherSources: Dienste der gezeigten Wetterwerte; wide: Anordnung für den PC
 */
export function renderAnalysis(a, info) {
  const chip = (/** @type {string} */ action, /** @type {string} */ value, /** @type {string} */ label, /** @type {boolean} */ on) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  const options = (/** @type {readonly any[]} */ list, /** @type {any} */ s) => list.map((m) => `<option value="${m.key}" ${m.key === s.metric ? 'selected' : ''}>${esc(trMessage(m.label))}</option>`).join('');
  const metricSelect = (/** @type {any} */ s, /** @type {number} */ i) => `<select data-analysis-series="${i}" data-field="metric" aria-label="${tr('Wert {value}', { value: i + 1 })}">
      ${options(info.metrics.filter((m) => !m.weather && !m.milk), s)}<optgroup label="Milch und Marge">${options(info.metrics.filter((m) => m.milk), s)}</optgroup>${info.metrics.some((m) => m.weather) ? `<optgroup label="Wetter">${options(info.metrics.filter((m) => m.weather), s)}</optgroup>` : ''}</select>`;
  const feedSelect = (/** @type {any} */ s, /** @type {number} */ i) => (info.metrics.find((m) => m.key === s.metric)?.needsFeed
    ? `<select data-analysis-series="${i}" data-field="feedId" aria-label="${tr('Futtermittel')}"><option value="">${tr('Futtermittel wählen …')}</option>
        ${info.feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === s.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>` : '');
  const rows = a.series.map((/** @type {any} */ s, /** @type {number} */ i) => `<div class="an-series">
      <span class="an-swatch" style="background:${SLOTS[i]}" aria-hidden="true"></span>
      <div class="an-pick">${metricSelect(s, i)}${feedSelect(s, i)}</div>
      ${a.series.length > 1 ? `<button class="icon" data-action="analysis-remove" data-index="${i}" aria-label="${tr('Wert entfernen')}">✕</button>` : ''}</div>`).join('');
  const r = info.result;
  const sel = r && a.selected !== undefined && a.selected < r.x.length ? a.selected : undefined;
  const twoUnits = !!r && new Set(r.series.map((s) => s.unit)).size === 2;
  const dual = twoUnits && !!a.dualAxis;
  const side = (/** @type {any} */ s) => (dual ? (s.axis === 'right' ? ` · ${tr('rechte Achse')}` : ` · ${tr('linke Achse')}`) : '');
  const legend = r ? `<div class="an-legend small">${r.series.map((s, i) => `<span><span class="an-swatch" style="background:${SLOTS[i]}"></span>${esc(seriesLabel(s.label))}<span class="muted">${side(s)}</span>${sel !== undefined ? ` <strong>${esc(formatValue(s.values[sel], s.unit))}</strong>` : ''}</span>`).join('')}</div>` : '';
  const table = r && r.x.length ? `<details class="small"><summary>${tr('Tabelle')}</summary><div class="table-scroll"><table class="summary compact">
      <thead><tr><th>${r.granularity === 'feeding' ? tr('Fütterung') : tr('Tag')}</th>${r.series.map((s) => `<th class="num">${esc(seriesLabel(s.label))}</th>`).join('')}</tr></thead>
      <tbody>${r.x.map((p, i) => `<tr><td>${esc(pointLabel(p, r.granularity))}</td>${r.series.map((s) => `<td class="num">${esc(formatValue(s.values[i], s.unit))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : '';
  const current = info.views.find((v) => v.id === a.viewId);
  const viewsCard = `<section class="card">
      <div class="mini-head"><h2>${tr('Ansichten')}</h2>${current ? `<button class="link small" data-action="analysis-view-remove">${tr('Entfernen')}</button>` : ''}</div>
      ${info.views.length ? `<div class="chip-row">${info.views.map((v) => chip('analysis-view', v.id, esc(v.name), v.id === a.viewId)).join('')}</div>` : `<p class="muted small">${tr('Noch keine gespeichert. Stell Zeitraum, Gruppe und Werte ein und speichere sie als Ansicht.')}</p>`}
      <div class="row">${current ? `<button class="secondary" data-action="analysis-view-save">${tr('„{name}“ aktualisieren', { name: esc(current.name) })}</button>` : ''}
        <button class="secondary" data-action="analysis-view-save-new">${tr('Als neue Ansicht speichern')}</button></div>
    </section>`;
  const settings = `<section class="card filters">
      <div class="chip-row">${presets().map((p) => chip('analysis-preset', p.key, p.label, a.preset === p.key)).join('')}</div>
      <div class="two">
        <label class="input"><span class="label">${tr('von')}</span><input type="date" data-analysis="from" value="${esc(a.from)}"></label>
        <label class="input"><span class="label">${tr('bis')}</span><input type="date" data-analysis="to" value="${esc(a.to)}"></label>
      </div>
      <label class="input"><span class="label">${tr('Gruppe (Hauptgruppe der Fütterung)')}</span><select data-analysis="groupId"><option value="">${tr('alle Gruppen')}</option>
        ${info.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === a.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
      <div class="segmented">${chip('analysis-gran', 'day', tr('je Tag'), a.granularity === 'day')}${chip('analysis-gran', 'feeding', tr('je Fütterung'), a.granularity === 'feeding')}</div>
    </section>
    <section class="card">
      <h2>${tr('Werte')}</h2>
      ${rows}
      ${a.series.length < 3 ? `<button class="link" data-action="analysis-add">${tr('+ Wert')}</button>` : ''}
      ${info.problems.length ? `<div class="message">${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    </section>`;
  const chart = r ? `<section class="card">
      <div class="mini-head"><h2>${tr('Verlauf')}</h2><div class="segmented small-seg">${chip('analysis-chart', 'line', tr('Linie'), a.chart === 'line')}${chip('analysis-chart', 'bar', tr('Balken'), a.chart === 'bar')}</div></div>
      ${legend}
      ${twoUnits ? `<label class="check small"><input type="checkbox" data-analysis="dualAxis" ${dual ? 'checked' : ''}> ${tr('In einem Feld mit zwei Achsen (links und rechts)')}</label>` : ''}
      ${renderChart(r, a.chart, sel, dual, info.wide)}
      <p class="muted small">${sel !== undefined ? `${tr('Gewählt: {value}.', { value: esc(pointLabel(r.x[sel], r.granularity)) })} ` : (info.wide ? `${tr('Mit der Maus über das Diagramm fahren oder klicken für die Werte eines Zeitpunkts.')} ` : `${tr('Tippe ins Diagramm für die Werte eines Zeitpunkts.')} `)}${twoUnits && !dual ? tr('Je Einheit ein eigenes Feld, gemeinsame Zeitachse.') : ''}</p>
      ${renderWeatherCredit(info.weatherSources ?? [])}
      ${table}
      <button class="secondary big" data-action="analysis-csv">${tr('CSV exportieren')}</button>
    </section>` : '';
  const loading = renderLoadingStats(info.stats);
  const scoops = info.scoops ? renderScoopStats(info.scoops) : '';
  // PC: Einstellungen links, Diagramm groß daneben, Statistik darunter
  if (info.wide) return `<div class="cols analysis-cols"><div>${settings}${viewsCard}</div><div>${chart}<div class="cols"><div>${loading}</div><div>${scoops}</div></div></div></div>`;
  // Handy: das Diagramm zuerst, davor nur gespeicherte Ansichten zum Umschalten; ohne Diagramm die Einstellungen
  return `${info.views.length ? viewsCard : ''}${chart}${settings}${info.views.length ? '' : viewsCard}${loading}${scoops}`;
}

/** Zeit als m:ss @param {number|null} sec */
const mmss = (sec) => (sec === null ? '–' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

/** @param {ReturnType<typeof import('../core/analysis.js').scoopStats>} s */
function renderScoopStats(s) {
  if (!s.scoops) return '';
  const kg = (/** @type {number|null} */ x) => (x === null ? '–' : nf(0).format(x));
  const rows = s.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${tr('{count} Schaufeln', { count: f.scoops })} · ${tr('Ø {value} je Beladung', { value: nf(1).format(f.scoopsPerLoading) })}${f.topUps ? ` · ${tr('{count}× nachgelegt', { count: f.topUps })}` : ''}</span></td>
      <td class="num">${kg(f.meanFullKg ?? f.meanKg)}<br><span class="muted small">Ø ${kg(f.meanKg)}</span></td>
      <td class="num">${kg(f.maxKg)}</td>
      <td class="num">${mmss(f.meanSeconds)}<br><span class="muted small">${f.kgPerMinute === null ? '' : `${kg(f.kgPerMinute)} kg/min`}</span></td></tr>`).join('');
  return `<section class="card">
    <h2>${tr('Schaufeln')}</h2>
    <p class="muted small">${tr('{count} Schaufeln in {feedings} Fütterungen.', { count: s.scoops, feedings: s.feedings })}</p>
    <table class="summary compact"><thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('volle kg')}</th><th class="num">${tr('max kg')}</th><th class="num">${tr('Zeit')}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small help-text">${tr('„volle kg“: mittleres Gewicht ohne Nachlegen (letzte Schaufel eines Schritts unter der Hälfte der größten), darunter der Mittelwert aller Schaufeln. „Zeit“: im Mittel je Schaufel, gemessen ab der vorigen Eingabe oder Bestätigung; Abstände über 20 Minuten gelten als Pause. Feinwaage zählt nicht.')}</p>
  </section>`;
}

/** @param {ReturnType<typeof import('../core/analysis.js').loadingStats>} s */
function renderLoadingStats(s) {
  if (!s.feedings) return '';
  const rows = s.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${tr('{count}× geladen', { count: f.count })}</span></td>
      <td class="num">${formatPercent(f.meanDeviation, true)}</td><td class="num">${formatPercent(f.meanAbsDeviation)}</td><td class="num">${formatPercent(f.withinShare)}</td></tr>`).join('');
  return `<section class="card">
    <h2>${tr('Beladestatistik')}</h2>
    <p class="muted small">${tr('{count} Fütterungen mit Mischwagen im Zeitraum', { count: s.feedings })}${s.meanLoadMinutes !== null ? ` · ${tr('Beladedauer im Mittel {value} min', { value: nf(0).format(s.meanLoadMinutes) })}` : ''}.</p>
    <table class="summary compact"><thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Ø Abw.')}</th><th class="num">${tr('Ø Betrag')}</th><th class="num">${tr('bis 3 %')}</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted small">${tr('Ø Abw. mit Vorzeichen zeigt, ob eher zu viel oder zu wenig geladen wird; Ø Betrag, wie genau. „bis 3 %“: Anteil der Beladungen höchstens 3 % daneben.')}</p>
  </section>`;
}
