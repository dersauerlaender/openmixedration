// TS-Messung: Formular mit Anleitung je Verfahren, Verlauf je Futtermittel. Nur Darstellung.

import { actionBar } from './form.js';
import { activeEntities } from '../core/index.js';
import { esc } from './home.js';
import { formatPercent, formatDate } from './format.js';

export const METHOD_LABELS = { microwave: 'Mikrowelle', fryer: 'Heißluftfritteuse', oven: 'Trockenschrank', lab: 'Labor', estimate: 'Schätzung' };

/** Gründe einer Schätzung (Codes im Kern: DM_ESTIMATE_REASONS) */
export const REASON_LABELS = { rain: 'Regen', sun: 'Sonne', other: 'Anderer Grund' };

/** Kurztext zu Messung oder Schätzung, z. B. „Schätzung · Regen“ @param {any} p */
export const dmSourceText = (p) => p.method === 'estimate'
  ? `Schätzung · ${p.reason === 'other' ? (p.reasonText ?? '') : REASON_LABELS[/** @type {keyof typeof REASON_LABELS} */ (p.reason)] ?? ''}`
  : METHOD_LABELS[/** @type {keyof typeof METHOD_LABELS} */ (p.method)] ?? p.method;

const HELP = {
  microwave: 'Etwa 100 g Probe auf einem Teller wiegen und in Intervallen trocknen (anfangs 2–3 Minuten, später 30 Sekunden), dazwischen wiegen. Fertig, wenn das Gewicht gleich bleibt. Ein Glas Wasser mit in die Mikrowelle stellen: Wenn die Probe fast trocken ist, nimmt sie kaum noch Energie auf; das Wasser fängt sie auf, damit die Probe nicht verbrennt und das Gerät nicht leer läuft.',
  fryer: 'Probe im Korb der Heißluftfritteuse wiegen, bei rund 100 °C 20–30 Minuten trocknen, wiegen. Danach eventuell noch 10 Minuten nachtrocknen und erneut wiegen; fertig, wenn sich das Gewicht nicht mehr ändert. Mit Korb wiegen und den Korb als Schale eintragen.',
  oven: 'Probe in der Schale wiegen, bei 105 °C bis zur Gewichtskonstanz trocknen (meist über Nacht), wiegen.',
  lab: 'TS-Gehalt aus dem Laborbericht eintragen.',
  estimate: 'Ohne Messung den TS-Gehalt schätzen, z. B. nach Regen auf den offenen Anschnitt oder nach Sonne. Der Grund wird mitgespeichert; bei der nächsten Messung gilt wieder der gemessene Wert.',
};

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${problems.map(esc).join('<br>')}</div>` : '');

/**
 * @param {any} draft {feedId, method, tareG, wetG, dryG, dmPercent, date, time, retroactive, note}
 * @param {{master: import('../core/masterdata.js').MasterData, problems: string[], result: string, current?: number, feedOrder: string[], exposedIn?: string[],
 *   mixOptions?: {id:string, at:string, groupName:string, rationName:string, computed:number}[], computed?: number}} info
 */
export function renderDmForm(draft, info) {
  if (draft.target === 'mix') return renderMixDmForm(draft, info);
  const feeds = activeEntities(info.master.feed);
  const ordered = [...info.feedOrder.map((id) => info.master.feed[id]).filter(Boolean), ...feeds.filter((f) => !info.feedOrder.includes(f.id))];
  const lab = draft.method === 'lab';
  const estimate = draft.method === 'estimate';
  const exposed = (info.exposedIn ?? []).map((id) => info.master.storage[id]?.name).filter(Boolean);
  const reasons = Object.entries(REASON_LABELS).map(([k, label]) => `<button data-action="dm-reason" data-value="${k}" class="${draft.reason === k ? 'on' : ''}">${label}</button>`).join('');
  const seg = Object.entries(METHOD_LABELS).map(([k, label]) => `<button data-action="dm-method" data-value="${k}" class="${draft.method === k ? 'on' : ''}">${label}</button>`).join('');
  return `
    <section class="card">
      <h2>${estimate ? 'TS schätzen' : 'TS messen'}</h2>
      ${problemList(info.problems)}
      <div class="form">
        ${targetToggle(draft)}
        <label class="input"><span class="label">Futtermittel</span>
          <select data-bind="feedId" data-rerender><option value="">wählen …</option>${ordered.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        ${info.current !== undefined ? `<p class="muted small">Bisher: TS ${formatPercent(info.current)}</p>` : ''}
        <div class="input"><span class="label">Verfahren</span><div class="segmented pairs">${seg}</div></div>
        <p class="muted small help-text">${esc(HELP[/** @type {keyof typeof HELP} */ (draft.method)] ?? '')}</p>
        ${exposed.length ? `<p class="muted small">Liegt wetteroffen: ${esc(exposed.join(', '))}</p>` : ''}
        ${estimate
          ? `<label class="input"><span class="label">Geschätzter TS-Gehalt</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>
            <div class="segmented">${[-2, -1, 1, 2].map((d) => `<button data-action="dm-step" data-value="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)} %</button>`).join('')}</div>
            <div class="input"><span class="label">Grund</span><div class="segmented">${reasons}</div></div>
            ${draft.reason === 'other' ? `<label class="input"><span class="label">Welcher Grund?</span><input data-bind="reasonText" type="text" value="${esc(draft.reasonText ?? '')}" placeholder="z. B. Folie offen, neuer Anschnitt"></label>` : ''}`
          : lab
          ? `<label class="input"><span class="label">TS-Gehalt</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>`
          : `<div class="three">
              <label class="input"><span class="label">Schale (optional)</span><span class="with-unit"><input data-bind="tareG" data-type="number" type="text" inputmode="decimal" value="${num(draft.tareG)}" placeholder="0"> g</span></label>
              <label class="input"><span class="label">nass</span><span class="with-unit"><input data-bind="wetG" data-type="number" type="text" inputmode="decimal" value="${num(draft.wetG)}"> g</span></label>
              <label class="input"><span class="label">trocken</span><span class="with-unit"><input data-bind="dryG" data-type="number" type="text" inputmode="decimal" value="${num(draft.dryG)}"> g</span></label>
            </div>
            <p class="muted small help-text">Mit Schale: alle Gewichte inklusive Schale eintragen, die Schale wird abgezogen.</p>`}
        <div class="dm-result" id="dm-result">${info.result}</div>
        <div class="two">
          <label class="input"><span class="label">Gilt ab</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <label class="check"><input data-bind="retroactive" data-type="check" type="checkbox" ${draft.retroactive ? 'checked' : ''}> rückwirkend für Fütterungen ab diesem Zeitpunkt (Auswertungen rechnen die TM neu)</label>
        <label class="input"><span class="label">Notiz (optional)</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="z. B. Anschnitt Mitte"></label>
      </div>
      ${actionBar({ ok: estimate ? 'Schätzung speichern' : 'Messung speichern', okAction: 'save-dm', cancel: 'Abbrechen' })}
      <p class="muted small help-text">Die Messung wird zum aktuellen TS-Gehalt des Futtermittels für künftige Fütterungen. Gespeicherte Fütterungen behalten ihren Wert, außer „rückwirkend“ ist angekreuzt – dann gilt die Messung in den Auswertungen.</p>
    </section>`;
}

/** Umschalter: Futtermittel oder Mischung einer Fütterung @param {any} draft */
const targetToggle = (draft) => `<div class="segmented"><button data-action="dm-target" data-value="feed" class="${draft.target !== 'mix' ? 'on' : ''}">Futtermittel</button><button data-action="dm-target" data-value="mix" class="${draft.target === 'mix' ? 'on' : ''}">Mischung</button></div>`;

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Probe der gefütterten Mischung: nur zum Vergleich mit dem berechneten Wert @param {any} draft @param {any} info */
function renderMixDmForm(draft, info) {
  const options = info.mixOptions ?? [];
  const lab = draft.method === 'lab';
  const seg = Object.entries(METHOD_LABELS).filter(([k]) => k !== 'estimate').map(([k, label]) => `<button data-action="dm-method" data-value="${k}" class="${draft.method === k ? 'on' : ''}">${label}</button>`).join('');
  return `
    <section class="card">
      <h2>TS der Mischung messen</h2>
      ${problemList(info.problems)}
      <div class="form">
        ${targetToggle(draft)}
        ${options.length
          ? `<label class="input"><span class="label">Fütterung</span>
            <select data-bind="feedingId" data-rerender>${options.map((o) => `<option value="${esc(o.id)}" ${o.id === draft.feedingId ? 'selected' : ''}>${esc(`${o.groupName} · ${when(o.at)} · berechnet ${formatPercent(o.computed)}`)}</option>`).join('')}</select></label>`
          : '<p class="message">Keine Fütterung mit Mischwagen in den letzten 7 Tagen.</p>'}
        <div class="input"><span class="label">Verfahren</span><div class="segmented pairs">${seg}</div></div>
        <p class="muted small help-text">${esc(HELP[/** @type {keyof typeof HELP} */ (draft.method)] ?? '')} Probe aus mehreren Stellen am Futtertisch nehmen.</p>
        ${lab
          ? `<label class="input"><span class="label">TS-Gehalt</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>`
          : `<div class="three">
              <label class="input"><span class="label">Schale (optional)</span><span class="with-unit"><input data-bind="tareG" data-type="number" type="text" inputmode="decimal" value="${num(draft.tareG)}" placeholder="0"> g</span></label>
              <label class="input"><span class="label">nass</span><span class="with-unit"><input data-bind="wetG" data-type="number" type="text" inputmode="decimal" value="${num(draft.wetG)}"> g</span></label>
              <label class="input"><span class="label">trocken</span><span class="with-unit"><input data-bind="dryG" data-type="number" type="text" inputmode="decimal" value="${num(draft.dryG)}"> g</span></label>
            </div>`}
        <div class="dm-result" id="dm-result">${info.result}</div>
        <div class="two">
          <label class="input"><span class="label">Gemessen am</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <label class="input"><span class="label">Notiz (optional)</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="z. B. Probe von 5 Stellen am Futtertisch"></label>
      </div>
      ${actionBar({ ok: 'Messung speichern', okAction: 'save-dm', cancel: 'Abbrechen', disabled: !options.length })}
      <p class="muted small help-text">Nur zum Vergleich: Die Fütterung wird weiter mit den TS-Gehalten der Futtermittel gerechnet. Weicht die Messung stark ab (Einstellungen → Grenzwerte), erinnert die App, die Futtermittel mit veränderlichem TS-Gehalt zu messen.</p>
    </section>`;
}

/**
 * Ergebnis-Anzeige im Formular
 * @param {number|null} dmFraction @param {number|undefined} current bisheriger Wert bzw. berechneter TS der Mischung @param {boolean} [mix]
 */
export function dmResultText(dmFraction, current, mix = false) {
  if (dmFraction === null || !Number.isFinite(dmFraction) || dmFraction <= 0 || dmFraction > 1) return `<span class="muted">TS-Gehalt: –${mix && current !== undefined ? ` · berechnet ${formatPercent(current)}` : ''}</span>`;
  if (mix && current !== undefined) return `TS-Gehalt: <strong>${formatPercent(dmFraction)}</strong> <span class="muted small">(berechnet ${formatPercent(current)}, ${ppText(dmFraction - current)})</span>`;
  const diff = current !== undefined ? ` <span class="muted small">(bisher ${formatPercent(current)})</span>` : '';
  return `TS-Gehalt: <strong>${formatPercent(dmFraction)}</strong>${diff}`;
}

/** Abweichung in Prozentpunkten mit Vorzeichen @param {number} d Anteil */
export const ppText = (d) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(Math.abs(d) * 100)} Prozentpunkte`;

/** Verlauf der Messungen eines Futtermittels (für die Futtermittel-Ansicht) @param {any[]} history */
export function renderDmHistory(history, feedId) {
  const rows = history.slice(0, 8).map((e) => `<div class="dm-row"><span>${esc(formatDate(e.payload.validFrom))} · ${esc(dmSourceText(e.payload))}${e.payload.retroactive ? ' · rückwirkend' : ''}${e.payload.note ? `<br><span class="muted small">${esc(e.payload.note)}</span>` : ''}</span><strong>${formatPercent(e.payload.dmFraction)}</strong></div>`).join('');
  return `<h3>TS-Messungen</h3>${rows || '<p class="muted small">Noch keine Messung.</p>'}
    <button class="secondary" data-action="new-dm" data-feed="${esc(feedId)}">TS messen</button>`;
}
