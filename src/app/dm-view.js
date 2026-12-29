// TS-Messung: Formular mit Anleitung je Verfahren, Verlauf je Futtermittel. Nur Darstellung.

import { actionBar } from './form.js';
import { activeEntities } from '../core/index.js';
import { esc } from './home.js';
import { dateLocale, tr, trMessage } from './i18n.js';
import { formatPercent, formatDate } from './format.js';

/** Verfahren in der gewählten Sprache @returns {Record<string, string>} */
export const methodLabels = () => ({ microwave: tr('Mikrowelle'), fryer: tr('Heißluftfritteuse'), oven: tr('Trockenschrank'), lab: tr('Labor'), estimate: tr('Schätzung') });

/** Gründe einer Schätzung (Codes im Kern: DM_ESTIMATE_REASONS) */
const reasonLabels = () => /** @type {Record<string, string>} */ ({ rain: tr('Regen'), sun: tr('Sonne'), other: tr('Anderer Grund') });

/** Kurztext zu Messung oder Schätzung, z. B. „Schätzung · Regen“ @param {any} p */
export const dmSourceText = (p) => p.method === 'estimate'
  ? `${tr('Schätzung')} · ${p.reason === 'other' ? (p.reasonText ?? '') : reasonLabels()[p.reason] ?? ''}`
  : methodLabels()[p.method] ?? p.method;

/** Anleitung je Verfahren @returns {Record<string, string>} */
const helpTexts = () => ({
  microwave: tr('Etwa 100 g Probe auf einem Teller wiegen und in Intervallen trocknen (anfangs 2–3 Minuten, später 30 Sekunden), dazwischen wiegen. Fertig, wenn das Gewicht gleich bleibt. Ein Glas Wasser mit in die Mikrowelle stellen: Wenn die Probe fast trocken ist, nimmt sie kaum noch Energie auf; das Wasser fängt sie auf, damit die Probe nicht verbrennt und das Gerät nicht leer läuft.'),
  fryer: tr('Probe im Korb der Heißluftfritteuse wiegen, bei rund 100 °C 20–30 Minuten trocknen, wiegen. Danach eventuell noch 10 Minuten nachtrocknen und erneut wiegen; fertig, wenn sich das Gewicht nicht mehr ändert. Mit Korb wiegen und den Korb als Schale eintragen.'),
  oven: tr('Probe in der Schale wiegen, bei 105 °C bis zur Gewichtskonstanz trocknen (meist über Nacht), wiegen.'),
  lab: tr('TS-Gehalt aus dem Laborbericht eintragen.'),
  estimate: tr('Ohne Messung den TS-Gehalt schätzen, z. B. nach Regen auf den offenen Anschnitt oder nach Sonne. Der Grund wird mitgespeichert; bei der nächsten Messung gilt wieder der gemessene Wert.'),
});

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((p) => esc(trMessage(p))).join('<br>')}</div>` : '');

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
  const reasons = Object.entries(reasonLabels()).map(([k, label]) => `<button data-action="dm-reason" data-value="${k}" class="${draft.reason === k ? 'on' : ''}">${label}</button>`).join('');
  const seg = Object.entries(methodLabels()).map(([k, label]) => `<button data-action="dm-method" data-value="${k}" class="${draft.method === k ? 'on' : ''}">${label}</button>`).join('');
  return `
    <section class="card">
      <h2>${estimate ? tr('TS schätzen') : tr('TS messen')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        ${targetToggle(draft)}
        <label class="input"><span class="label">${tr('Futtermittel')}</span>
          <select data-bind="feedId" data-rerender><option value="">${tr('wählen …')}</option>${ordered.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        ${info.current !== undefined ? `<p class="muted small">${tr('Bisher: TS {percent}', { percent: formatPercent(info.current) })}</p>` : ''}
        <div class="input"><span class="label">${tr('Verfahren')}</span><div class="segmented pairs">${seg}</div></div>
        <p class="muted small help-text">${esc(helpTexts()[draft.method] ?? '')}</p>
        ${exposed.length ? `<p class="muted small">${tr('Liegt wetteroffen: {list}', { list: esc(exposed.join(', ')) })}</p>` : ''}
        ${estimate
          ? `<label class="input"><span class="label">${tr('Geschätzter TS-Gehalt')}</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>
            <div class="segmented">${[-2, -1, 1, 2].map((d) => `<button data-action="dm-step" data-value="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)} %</button>`).join('')}</div>
            <div class="input"><span class="label">${tr('Grund')}</span><div class="segmented">${reasons}</div></div>
            ${draft.reason === 'other' ? `<label class="input"><span class="label">${tr('Welcher Grund?')}</span><input data-bind="reasonText" type="text" value="${esc(draft.reasonText ?? '')}" placeholder="${tr('z. B. Folie offen, neuer Anschnitt')}"></label>` : ''}`
          : lab
          ? `<label class="input"><span class="label">${tr('TS-Gehalt')}</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>`
          : `<div class="three">
              <label class="input"><span class="label">${tr('Schale (optional)')}</span><span class="with-unit"><input data-bind="tareG" data-type="number" type="text" inputmode="decimal" value="${num(draft.tareG)}" placeholder="0"> g</span></label>
              <label class="input"><span class="label">${tr('nass')}</span><span class="with-unit"><input data-bind="wetG" data-type="number" type="text" inputmode="decimal" value="${num(draft.wetG)}"> g</span></label>
              <label class="input"><span class="label">${tr('trocken')}</span><span class="with-unit"><input data-bind="dryG" data-type="number" type="text" inputmode="decimal" value="${num(draft.dryG)}"> g</span></label>
            </div>
            <p class="muted small help-text">${tr('Mit Schale: alle Gewichte inklusive Schale eintragen, die Schale wird abgezogen.')}</p>`}
        <div class="dm-result" id="dm-result">${info.result}</div>
        <div class="two">
          <label class="input"><span class="label">${tr('Gilt ab')}</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">${tr('Uhrzeit')}</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <label class="check"><input data-bind="retroactive" data-type="check" type="checkbox" ${draft.retroactive ? 'checked' : ''}> ${tr('rückwirkend für Fütterungen ab diesem Zeitpunkt (Auswertungen rechnen die TM neu)')}</label>
        <label class="input"><span class="label">${tr('Notiz (optional)')}</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="${tr('z. B. Anschnitt Mitte')}"></label>
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-dm', cancel: tr('Abbrechen') })}
      <p class="muted small help-text">${tr('Die Messung wird zum aktuellen TS-Gehalt des Futtermittels für künftige Fütterungen. Gespeicherte Fütterungen behalten ihren Wert, außer „rückwirkend“ ist angekreuzt – dann gilt die Messung in den Auswertungen.')}</p>
    </section>`;
}

/** Umschalter: Futtermittel oder Mischung einer Fütterung @param {any} draft */
const targetToggle = (draft) => `<div class="segmented"><button data-action="dm-target" data-value="feed" class="${draft.target !== 'mix' ? 'on' : ''}">${tr('Futtermittel')}</button><button data-action="dm-target" data-value="mix" class="${draft.target === 'mix' ? 'on' : ''}">${tr('Mischung')}</button></div>`;

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Probe der gefütterten Mischung: nur zum Vergleich mit dem berechneten Wert @param {any} draft @param {any} info */
function renderMixDmForm(draft, info) {
  const options = info.mixOptions ?? [];
  const lab = draft.method === 'lab';
  const seg = Object.entries(methodLabels()).filter(([k]) => k !== 'estimate').map(([k, label]) => `<button data-action="dm-method" data-value="${k}" class="${draft.method === k ? 'on' : ''}">${label}</button>`).join('');
  return `
    <section class="card">
      <h2>${tr('TS der Mischung messen')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        ${targetToggle(draft)}
        ${options.length
          ? `<label class="input"><span class="label">${tr('Fütterung')}</span>
            <select data-bind="feedingId" data-rerender>${options.map((o) => `<option value="${esc(o.id)}" ${o.id === draft.feedingId ? 'selected' : ''}>${esc(`${o.groupName} · ${when(o.at)} · ${tr('berechnet {percent}', { percent: formatPercent(o.computed) })}`)}</option>`).join('')}</select></label>`
          : `<p class="message">${tr('Keine Fütterung mit Mischwagen in den letzten 7 Tagen.')}</p>`}
        <div class="input"><span class="label">${tr('Verfahren')}</span><div class="segmented pairs">${seg}</div></div>
        <p class="muted small help-text">${esc(helpTexts()[draft.method] ?? '')} ${tr('Probe aus mehreren Stellen am Futtertisch nehmen.')}</p>
        ${lab
          ? `<label class="input"><span class="label">${tr('TS-Gehalt')}</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.dmPercent)}"> %</span></label>`
          : `<div class="three">
              <label class="input"><span class="label">${tr('Schale (optional)')}</span><span class="with-unit"><input data-bind="tareG" data-type="number" type="text" inputmode="decimal" value="${num(draft.tareG)}" placeholder="0"> g</span></label>
              <label class="input"><span class="label">${tr('nass')}</span><span class="with-unit"><input data-bind="wetG" data-type="number" type="text" inputmode="decimal" value="${num(draft.wetG)}"> g</span></label>
              <label class="input"><span class="label">${tr('trocken')}</span><span class="with-unit"><input data-bind="dryG" data-type="number" type="text" inputmode="decimal" value="${num(draft.dryG)}"> g</span></label>
            </div>`}
        <div class="dm-result" id="dm-result">${info.result}</div>
        <div class="two">
          <label class="input"><span class="label">${tr('Gemessen am')}</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">${tr('Uhrzeit')}</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <label class="input"><span class="label">${tr('Notiz (optional)')}</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="${tr('z. B. Probe von 5 Stellen am Futtertisch')}"></label>
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-dm', cancel: tr('Abbrechen'), disabled: !options.length })}
      <p class="muted small help-text">${tr('Nur zum Vergleich: Die Fütterung wird weiter mit den TS-Gehalten der Futtermittel gerechnet. Weicht die Messung stark ab (Einstellungen → Betrieb), erinnert die App, die Futtermittel mit veränderlichem TS-Gehalt zu messen.')}</p>
    </section>`;
}

/**
 * Ergebnis-Anzeige im Formular
 * @param {number|null} dmFraction @param {number|undefined} current bisheriger Wert bzw. berechneter TS der Mischung @param {boolean} [mix]
 */
export function dmResultText(dmFraction, current, mix = false) {
  if (dmFraction === null || !Number.isFinite(dmFraction) || dmFraction <= 0 || dmFraction > 1) return `<span class="muted">${tr('TS-Gehalt')}: –${mix && current !== undefined ? ` · ${tr('berechnet {percent}', { percent: formatPercent(current) })}` : ''}</span>`;
  if (mix && current !== undefined) return `${tr('TS-Gehalt')}: <strong>${formatPercent(dmFraction)}</strong> <span class="muted small">(${tr('berechnet {percent}', { percent: formatPercent(current) })}, ${ppText(dmFraction - current)})</span>`;
  const diff = current !== undefined ? ` <span class="muted small">(${tr('bisher {percent}', { percent: formatPercent(current) })})</span>` : '';
  return `${tr('TS-Gehalt')}: <strong>${formatPercent(dmFraction)}</strong>${diff}`;
}

/** Abweichung in Prozentpunkten mit Vorzeichen @param {number} d Anteil */
export const ppText = (d) => tr('{value} Prozentpunkte', { value: `${d > 0 ? '+' : d < 0 ? '−' : '±'}${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(Math.abs(d) * 100)}` });

/** Verlauf der Messungen eines Futtermittels (für die Futtermittel-Ansicht) @param {any[]} history */
export function renderDmHistory(history, feedId) {
  const rows = history.slice(0, 8).map((e) => `<div class="dm-row"><span>${esc(formatDate(e.payload.validFrom))} · ${esc(dmSourceText(e.payload))}${e.payload.retroactive ? ` · ${tr('rückwirkend')}` : ''}${e.payload.note ? `<br><span class="muted small">${esc(e.payload.note)}</span>` : ''}</span><strong>${formatPercent(e.payload.dmFraction)}</strong></div>`).join('');
  return `<h3>${tr('TS-Messungen')}</h3>${rows || `<p class="muted small">${tr('Noch keine Messung.')}</p>`}
    <button class="secondary" data-action="new-dm" data-feed="${esc(feedId)}">${tr('TS messen')}</button>`;
}
