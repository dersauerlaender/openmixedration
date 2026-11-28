// Auswertung: Zeitraum, Mengen in FM und TM, vorgelegte TM je Tier, Mischgenauigkeit, Verluste.
// Nur Darstellung; gerechnet wird im Kern (feedingReport).

import { esc } from './home.js';
import { formatStock, formatPercent, formatDate, devBadge } from './format.js';

/** @typedef {ReturnType<typeof import('../core/reports.js').feedingReport>} Report */

export const PRESETS = /** @type {const} */ ([
  { key: '7d', label: '7 Tage' },
  { key: '30d', label: '30 Tage' },
  { key: 'month', label: 'Monat' },
  { key: 'lastMonth', label: 'Vormonat' },
  { key: 'year', label: 'Jahr' },
]);

const SEVERITY_TEXT = { excellent: 'unter 1 %', good: '1–3 %', fair: '3–5 %', poor: '5–7 %', bad: 'über 7 %', none: 'ohne Soll' };
const MAX_BAR_DAYS = 62;

const kgPerAnimal = (x) => (x === null ? '–' : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(x)} kg`);
const weekday = (iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/**
 * @param {Report} r
 * @param {{preset?:string, groups:{id:string, name:string}[], selectedDay?:string, feedNames?:Record<string,string>}} ui
 */
export function renderReport(r, ui) {
  const controls = `
    <section class="card filters">
      <div class="chip-row">${PRESETS.map((p) => `<button data-action="report-preset" data-value="${p.key}" class="${ui.preset === p.key ? 'on' : ''}">${p.label}</button>`).join('')}</div>
      <div class="two">
        <label class="input"><span class="label">von</span><input type="date" data-report="from" value="${esc(r.from)}"></label>
        <label class="input"><span class="label">bis</span><input type="date" data-report="to" value="${esc(r.to)}"></label>
      </div>
      ${ui.groups.length > 1 ? `<label class="input"><span class="label">Gruppe</span><select data-report="groupId">
        <option value="">alle Gruppen</option>${ui.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === r.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}
    </section>`;

  if (!r.feedingCount && !r.losses.discardFmKg && !r.losses.inventoryDiffFmKg) {
    return `${controls}<section class="card"><p class="muted">Im Zeitraum ${formatDate(r.from)} bis ${formatDate(r.to)} gibt es keine Fütterungen.</p></section>`;
  }

  // Überblick
  const groups = Object.values(r.byGroup).sort((a, b) => b.dmKg - a.dmKg);
  const overview = `
    <section class="card">
      <div class="tiles">
        <div class="tile"><span class="label">Fütterungen</span><strong>${r.feedingCount}</strong></div>
        <div class="tile"><span class="label">verfüttert FM</span><strong>${formatStock(r.totals.fmKg)}</strong></div>
        <div class="tile"><span class="label">verfüttert TM</span><strong>${formatStock(r.totals.dmKg)}</strong></div>
      </div>
      ${groups.map((g) => `<div class="group-line"><span>${esc(g.name)}</span>
          <span class="num"><strong>${kgPerAnimal(g.dmPerAnimalDay)} TM</strong> · ${kgPerAnimal(g.fmPerAnimalDay)} FM<br><span class="muted small">je Tier und Tag vorgelegt</span></span></div>`).join('')}
      <p class="muted small">Vorgelegt heißt: inklusive Restfutter-Zuschlag, Futterreste sind nicht abgezogen. Tiertage = Tierzahl × Stunden ÷ 24.</p>
      ${r.dmAdjusted ? '<p class="message small">TM teils mit rückwirkend gültigen TS-Messungen gerechnet. Die gespeicherten Fütterungen und ihre Abweichungen bleiben unverändert.</p>' : ''}
    </section>`;

  // Tagesdiagramm (eine Reihe, daher ohne Legende; der Titel benennt sie)
  let chart = '';
  if (r.days.length <= MAX_BAR_DAYS) {
    const max = Math.max(...r.days.map((d) => d.fmKg), 1);
    const sel = r.days.find((d) => d.date === ui.selectedDay);
    const fed = r.days.filter((d) => d.fmKg > 0);
    const avg = fed.length ? fed.reduce((s, d) => s + d.fmKg, 0) / fed.length : 0;
    const caption = sel
      ? `<strong>${esc(weekday(sel.date))}</strong>: ${formatStock(sel.fmKg)} FM · ${formatStock(sel.dmKg)} TM`
      : `Ø ${formatStock(avg)} FM an Tagen mit Fütterung · Balken antippen für den Tag`;
    chart = `
      <section class="card">
        <h2>Verfüttert je Tag (FM)</h2>
        <p class="chart-caption small">${caption}</p>
        <div class="bars" role="img" aria-label="Verfütterte Frischmasse je Tag">
          ${r.days.map((d) => `<button class="bar ${d.date === ui.selectedDay ? 'on' : ''}" data-action="report-day" data-value="${d.date}" title="${esc(weekday(d.date))}: ${esc(formatStock(d.fmKg))} FM" aria-label="${esc(weekday(d.date))}: ${esc(formatStock(d.fmKg))} FM"><span style="height:${((d.fmKg / max) * 100).toFixed(1)}%"></span></button>`).join('')}
        </div>
        <div class="bar-axis small muted"><span>${formatDate(r.from)}</span><span>max. ${formatStock(max)}</span><span>${formatDate(r.to)}</span></div>
        <details class="small"><summary>Als Tabelle</summary>
          <table class="summary"><thead><tr><th>Tag</th><th class="num">FM</th><th class="num">TM</th></tr></thead>
          <tbody>${r.days.map((d) => `<tr><td>${esc(weekday(d.date))}</td><td class="num">${formatStock(d.fmKg)}</td><td class="num">${formatStock(d.dmKg)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>`;
  }

  // Je Futtermittel
  const feeds = Object.entries(r.byFeed).sort(([, a], [, b]) => b.dmKg - a.dmKg);
  const feedTable = `
    <section class="card">
      <h2>Je Futtermittel</h2>
      <table class="summary compact">
        <thead><tr><th>Futtermittel</th><th class="num">FM</th><th class="num">TM</th><th class="num">Anteil</th></tr></thead>
        <tbody>${feeds.map(([, f]) => `<tr><td>${esc(f.name)}</td><td class="num">${formatStock(f.fmKg)}</td><td class="num">${formatStock(f.dmKg)}</td><td class="num">${formatPercent(f.dmShare)}</td></tr>`).join('')}
          <tr class="total"><td>Gesamt</td><td class="num">${formatStock(r.totals.fmKg)}</td><td class="num">${formatStock(r.totals.dmKg)}</td><td></td></tr>
        </tbody>
      </table>
    </section>`;

  // Mischgenauigkeit
  const a = r.accuracy;
  const counts = /** @type {Record<string, number>} */ (a.severityCounts);
  const accuracy = r.feedingCount ? `
    <section class="card">
      <h2>Mischgenauigkeit</h2>
      <div class="tiles">
        <div class="tile"><span class="label">Ø Abweichung FM</span><strong>${devBadge(a.meanAbsDeviationFm, false)}</strong></div>
        <div class="tile"><span class="label">Ø Abweichung TM</span><strong>${devBadge(a.meanAbsDeviationDm, false)}</strong></div>
        <div class="tile"><span class="label">größte FM</span><strong>${devBadge(a.maxAbsDeviationFm, false)}</strong></div>
      </div>
      <p class="label">Fütterungen nach Abweichung gesamt FM</p>
      <div class="sev-dist">${['excellent', 'good', 'fair', 'poor', 'bad'].map((k) => `<span class="sev sev-${k}">${SEVERITY_TEXT[/** @type {keyof typeof SEVERITY_TEXT} */ (k)]}: ${counts[k] ?? 0}</span>`).join('')}</div>
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ø Abweichung</th></tr></thead>
        <tbody>${Object.entries(a.byFeed).sort(([, x], [, y]) => y.meanAbsDeviation - x.meanAbsDeviation)
          .map(([feedId, d]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? feedId)}</td><td class="num">${devBadge(d.meanAbsDeviation, false)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="muted small">Mittel der Beträge: +2 % und −2 % ergeben 2 %, nicht 0 %.</p>
    </section>` : '';

  // Verluste
  const l = r.losses;
  const lossFeeds = Object.entries(l.byFeed);
  const losses = l.discardFmKg || l.inventoryDiffFmKg ? `
    <section class="card">
      <h2>Verluste und Differenzen</h2>
      <div class="tiles">
        <div class="tile"><span class="label">Verwurf</span><strong>${formatStock(l.discardFmKg)}</strong></div>
        <div class="tile"><span class="label">Inventurdifferenz</span><strong>${l.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(l.inventoryDiffFmKg)}</strong></div>
      </div>
      ${Object.keys(l.byReason).length ? `<p class="small">${Object.entries(l.byReason).map(([reason, kg]) => `${esc(reason)}: ${formatStock(kg)}`).join(' · ')}</p>` : ''}
      <table class="summary"><thead><tr><th>Futtermittel</th><th class="num">Verwurf</th><th class="num">Inventur</th></tr></thead>
        <tbody>${lossFeeds.map(([feedId, x]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? ui.feedNames?.[feedId] ?? feedId)}</td><td class="num">${formatStock(x.discardFmKg)}</td><td class="num">${x.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(x.inventoryDiffFmKg)}</td></tr>`).join('')}</tbody></table>
      <p class="muted small">Inventurdifferenz: gezählt minus berechnet. Negativ heißt, es war weniger da als gerechnet.</p>
    </section>` : '';

  return controls + overview + chart + feedTable + accuracy + losses;
}
