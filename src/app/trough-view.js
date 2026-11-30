// Futterreste seit der letzten Fütterung: im Trog bei der Beladung, in der Raufe beim Ballenvorlegen. Menge (geschätzt
// oder gewogen) und was damit passiert, auch: an eine andere Gruppe verfüttern. Nur Darstellung.

import { esc } from './home.js';
import { formatKg } from './format.js';
import { REST_PERCENT_STEPS, NEGLIGIBLE_REST_SHARE } from '../core/index.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

const cap = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
const LABELS = { leave: 'Liegen lassen', discard: 'Entnehmen, verwerfen', store: 'Entnehmen ins Zwischenlager', transfer: 'An andere Gruppe verfüttern' };

/**
 * Eingaben zu Resten. prefix: Pfad im Entwurf („“ für die Trog-Seite, „rest.“ im Ballenformular).
 * @param {any} d Rest-Entwurf {fmKg, weighed, action, storageId, targetGroupId, none}
 * @param {{prefix:string, place:string (z. B. „im Trog“), fedFmKg?:number, actions:string[], leftLastTime:boolean, groupName:string, targets:{id:string, name:string}[], temporaryStorages:{id:string, name:string}[], hint?:string}} info
 */
export function renderRestFields(d, info) {
  const choice = (/** @type {string} */ action) => `<button data-action="rest-action" data-value="${action}" class="${d.action === action ? 'on' : ''}">${action === 'leave' ? `${esc(cap(info.place))} lassen` : LABELS[/** @type {keyof typeof LABELS} */ (action)]}</button>`;
  return `<div class="form">
      <label class="input"><span class="label">Reste ${esc(info.place)}</span><span class="with-unit"><input data-bind="${info.prefix}fmKg" data-type="number" type="text" inputmode="decimal" value="${num(d.fmKg)}" placeholder="z. B. 150"> kg</span></label>
      ${(info.fedFmKg ?? 0) > 0 ? `<div class="segmented rest-pct">${REST_PERCENT_STEPS.map((p) => {
        const kg = Math.round(/** @type {number} */ (info.fedFmKg) * p);
        return `<button data-action="rest-kg" data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}"><strong>${Math.round(p * 100)} %</strong><span class="small">${kg} kg</span></button>`;
      }).join('')}</div>` : ''}
      <div class="segmented">${[50, 100, 200, 300].map((kg) => `<button data-action="rest-kg" data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}">${kg} kg</button>`).join('')}</div>
      ${(info.fedFmKg ?? 0) > 0 ? `<p class="muted small">Gefüttert ${formatKg(/** @type {number} */ (info.fedFmKg))} FM. Unter ${Math.round(NEGLIGIBLE_REST_SHARE * 100)} % (${Math.round(/** @type {number} */ (info.fedFmKg) * NEGLIGIBLE_REST_SHARE)} kg) zählt als keine Reste: das sind Steine und Erde, nichts Essbares mehr.</p>` : ''}
      <label class="check"><input data-bind="${info.prefix}weighed" data-type="check" type="checkbox" ${d.weighed ? 'checked' : ''}> gewogen (sonst geschätzt)</label>
      <div class="input"><span class="label">Was passiert damit?</span><div class="segmented pairs">${info.actions.map(choice).join('')}</div></div>
      ${d.action === 'leave' ? `<p class="muted small">${esc(info.hint ?? '')}${info.leftLastTime ? ' <strong>Achtung: zweimal hintereinander liegen gelassen.</strong>' : ''}</p>` : ''}
      ${d.action === 'transfer' ? `<div class="field"><span class="label">Welche Gruppe bekommt die Reste?</span><div class="segmented groups">
          ${info.targets.map((g) => `<button data-action="rest-target" data-value="${esc(g.id)}" class="${d.targetGroupId === g.id ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div></div>
        <p class="muted small">Zählt bei dieser Gruppe als gefressen, bei ${esc(info.groupName)} nicht. Die Wahl wird für das nächste Mal vorgeschlagen.</p>` : ''}
      ${d.action === 'store' ? (info.temporaryStorages.length
        ? `<label class="input"><span class="label">Zwischenlager</span><select data-bind="${info.prefix}storageId"><option value="">wählen …</option>${info.temporaryStorages.map((s) => `<option value="${esc(s.id)}" ${s.id === d.storageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
           <p class="muted small">Dort stehen sie als „Futterreste ${esc(info.groupName)}“: in einer Ration einsetzen, bei einer Gruppe füttern oder später verwerfen.</p>`
        : '<button class="secondary" data-action="create-temporary-storage">Zwischenlager anlegen</button>') : ''}
      ${d.action === 'discard' && Number.isFinite(d.fmKg) && d.fmKg > 0 ? `<p class="muted small">${formatKg(d.fmKg)} zählen als Verlust, nicht als gefressen.</p>` : ''}
    </div>`;
}

const whenText = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/**
 * Seite vor der Beladung
 * @param {any} draft {fmKg, weighed, action, storageId, targetGroupId}
 * @param {{groupName:string, previousAt:string, fedFmKg?:number, leftLastTime:boolean, coFed?:boolean, temporaryStorages:{id:string, name:string}[], targets:{id:string, name:string}[], problems:string[]}} info
 */
export function renderTroughQuestion(draft, info) {
  const warn = info.leftLastTime ? `<div class="message warn"><strong>Schon bei der letzten Fütterung im Trog gelassen.</strong> Zweimal hintereinander ist schlecht für die Futterhygiene: Reste besser entnehmen.</div>` : '';
  return `<section class="card">
    <h2>Futterreste bei ${esc(info.groupName)}?</h2>
    ${info.coFed ? '<p class="muted small">Mitgefütterte Gruppe: eigener Trog, eigene Reste.</p>' : ''}
    <p class="muted">Seit der letzten Fütterung (${esc(whenText(info.previousAt))}).</p>
    ${warn}
    ${info.problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
    <button class="primary big" data-action="trough-none">Keine Reste</button>
    ${renderRestFields(draft, { prefix: '', place: 'im Trog', fedFmKg: info.fedFmKg, actions: ['leave', 'discard', 'store', 'transfer'], leftLastTime: info.leftLastTime, groupName: info.groupName,
      targets: info.targets, temporaryStorages: info.temporaryStorages, hint: `Die neue Fütterung für ${info.groupName} wird um diese Menge gekürzt, alle Futtermittel anteilig.` })}
    <button class="primary big" data-action="trough-confirm">Weiter zur Beladung</button>
  </section>`;
}

/**
 * Abschnitt im Ballenformular: Reste der letzten Vorlage
 * @param {any} rest @param {{previousAt:string, fedFmKg?:number, groupName:string, targets:{id:string, name:string}[]}} info
 */
export function renderBaleRest(rest, info) {
  return `<div class="field cogroups"><span class="label">Reste der letzten Vorlage (${esc(whenText(info.previousAt))})</span>
    <div class="segmented"><button data-action="rest-none" class="${rest.none ? 'on' : ''}">Keine Reste</button><button data-action="rest-some" class="${rest.none === false ? 'on' : ''}">Reste da</button></div>
    ${rest.none === false ? renderRestFields(rest, { prefix: 'rest.', place: 'am Futterplatz', fedFmKg: info.fedFmKg, actions: ['leave', 'discard', 'transfer'], leftLastTime: false, groupName: info.groupName,
      targets: info.targets, temporaryStorages: [], hint: 'Bleiben liegen und zählen zur neuen Vorlage.' }) : ''}
  </div>`;
}
