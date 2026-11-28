// TS-Messung: Formular mit Anleitung je Verfahren, Verlauf je Futtermittel. Nur Darstellung.

import { activeEntities } from '../core/index.js';
import { esc } from './home.js';
import { formatPercent, formatDate } from './format.js';

export const METHOD_LABELS = { microwave: 'Mikrowelle', fryer: 'Heißluftfritteuse', oven: 'Trockenschrank', lab: 'Labor' };

const HELP = {
  microwave: 'Etwa 100 g Probe auf einem Teller wiegen und in Intervallen trocknen (anfangs 2–3 Minuten, später 30 Sekunden), dazwischen wiegen. Fertig, wenn das Gewicht gleich bleibt. Ein Glas Wasser mit in die Mikrowelle stellen: Wenn die Probe fast trocken ist, nimmt sie kaum noch Energie auf; das Wasser fängt sie auf, damit die Probe nicht verbrennt und das Gerät nicht leer läuft.',
  fryer: 'Probe im Korb der Heißluftfritteuse wiegen, bei rund 100 °C 20–30 Minuten trocknen, wiegen. Danach eventuell noch 10 Minuten nachtrocknen und erneut wiegen; fertig, wenn sich das Gewicht nicht mehr ändert. Mit Korb wiegen und den Korb als Schale eintragen.',
  oven: 'Probe in der Schale wiegen, bei 105 °C bis zur Gewichtskonstanz trocknen (meist über Nacht), wiegen.',
  lab: 'TS-Gehalt aus dem Laborbericht eintragen.',
};

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${problems.map(esc).join('<br>')}</div>` : '');

/**
 * @param {any} draft {feedId, method, tareG, wetG, dryG, dmPercent, date, time, retroactive, note}
 * @param {{master: import('../core/masterdata.js').MasterData, problems: string[], result: string, current?: number, feedOrder: string[]}} info
 */
export function renderDmForm(draft, info) {
  const feeds = activeEntities(info.master.feed);
  const ordered = [...info.feedOrder.map((id) => info.master.feed[id]).filter(Boolean), ...feeds.filter((f) => !info.feedOrder.includes(f.id))];
  const lab = draft.method === 'lab';
  const seg = Object.entries(METHOD_LABELS).map(([k, label]) => `<button data-action="dm-method" data-value="${k}" class="${draft.method === k ? 'on' : ''}">${label}</button>`).join('');
  return `
    <section class="card">
      <h2>TS messen</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">Futtermittel</span>
          <select data-bind="feedId" data-rerender><option value="">wählen …</option>${ordered.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        ${info.current !== undefined ? `<p class="muted small">Bisher: TS ${formatPercent(info.current)}</p>` : ''}
        <div class="input"><span class="label">Verfahren</span><div class="segmented pairs">${seg}</div></div>
        <p class="muted small">${esc(HELP[/** @type {keyof typeof HELP} */ (draft.method)] ?? '')}</p>
        ${lab
          ? `<label class="input"><span class="label">TS-Gehalt</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>`
          : `<div class="three">
              <label class="input"><span class="label">Schale (optional)</span><span class="with-unit"><input data-bind="tareG" data-type="number" type="text" inputmode="decimal" value="${num(draft.tareG)}" placeholder="0"> g</span></label>
              <label class="input"><span class="label">nass</span><span class="with-unit"><input data-bind="wetG" data-type="number" type="text" inputmode="decimal" value="${num(draft.wetG)}"> g</span></label>
              <label class="input"><span class="label">trocken</span><span class="with-unit"><input data-bind="dryG" data-type="number" type="text" inputmode="decimal" value="${num(draft.dryG)}"> g</span></label>
            </div>
            <p class="muted small">Mit Schale: alle Gewichte inklusive Schale eintragen, die Schale wird abgezogen.</p>`}
        <div class="dm-result" id="dm-result">${info.result}</div>
        <div class="two">
          <label class="input"><span class="label">Gilt ab</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <label class="check"><input data-bind="retroactive" data-type="check" type="checkbox" ${draft.retroactive ? 'checked' : ''}> rückwirkend für Fütterungen ab diesem Zeitpunkt (Auswertungen rechnen die TM neu)</label>
        <label class="input"><span class="label">Notiz (optional)</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="z. B. Anschnitt Mitte, Probe aus 5 Stellen"></label>
      </div>
      <button class="primary big" data-action="save-dm">Messung speichern</button>
      <p class="muted small">Die Messung wird zum aktuellen TS-Gehalt des Futtermittels für künftige Fütterungen. Gespeicherte Fütterungen behalten ihren Wert, außer „rückwirkend“ ist angekreuzt – dann gilt die Messung in den Auswertungen.</p>
    </section>`;
}

/** Ergebnis-Anzeige im Formular @param {number|null} dmFraction @param {number|undefined} current */
export function dmResultText(dmFraction, current) {
  if (dmFraction === null || !Number.isFinite(dmFraction) || dmFraction <= 0 || dmFraction > 1) return '<span class="muted">TS-Gehalt: –</span>';
  const diff = current !== undefined ? ` <span class="muted small">(bisher ${formatPercent(current)})</span>` : '';
  return `TS-Gehalt: <strong>${formatPercent(dmFraction)}</strong>${diff}`;
}

/** Verlauf der Messungen eines Futtermittels (für die Futtermittel-Ansicht) @param {any[]} history */
export function renderDmHistory(history, feedId) {
  const rows = history.slice(0, 8).map((e) => `<div class="dm-row"><span>${esc(formatDate(e.payload.validFrom))} · ${esc(METHOD_LABELS[/** @type {keyof typeof METHOD_LABELS} */ (e.payload.method)] ?? e.payload.method)}${e.payload.retroactive ? ' · rückwirkend' : ''}${e.payload.note ? `<br><span class="muted small">${esc(e.payload.note)}</span>` : ''}</span><strong>${formatPercent(e.payload.dmFraction)}</strong></div>`).join('');
  return `<h3>TS-Messungen</h3>${rows || '<p class="muted small">Noch keine Messung.</p>'}
    <button class="secondary" data-action="new-dm" data-feed="${esc(feedId)}">TS messen</button>`;
}
