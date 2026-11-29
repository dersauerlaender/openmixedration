// Futterreste im Trog beim Start einer Beladung: Menge (geschätzt oder gewogen) und was damit passiert. Nur Darstellung.

import { esc } from './home.js';
import { formatKg } from './format.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

/**
 * @param {any} draft {fmKg, weighed, action, storageId}
 * @param {{groupName:string, previousAt:string, leftLastTime:boolean, temporaryStorages:{id:string, name:string}[], problems:string[]}} info
 */
export function renderTroughQuestion(draft, info) {
  const when = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(info.previousAt));
  const choice = (/** @type {string} */ action, /** @type {string} */ label) => `<button data-action="trough-action" data-value="${action}" class="${draft.action === action ? 'on' : ''}">${label}</button>`;
  const warn = info.leftLastTime ? `<div class="message warn"><strong>Schon bei der letzten Fütterung im Trog gelassen.</strong> Zweimal hintereinander ist schlecht für die Futterhygiene: Reste besser entnehmen.</div>` : '';
  return `<section class="card">
    <h2>Futterreste bei ${esc(info.groupName)}?</h2>
    <p class="muted">Seit der letzten Fütterung (${esc(when)}).</p>
    ${warn}
    ${info.problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
    <button class="primary big" data-action="trough-none">Keine Reste</button>
    <div class="form">
      <label class="input"><span class="label">Reste im Trog</span><span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}" placeholder="z. B. 150"> kg</span></label>
      <div class="segmented">${[50, 100, 200, 300].map((kg) => `<button data-action="trough-kg" data-value="${kg}" class="${draft.fmKg === kg ? 'on' : ''}">${kg} kg</button>`).join('')}</div>
      <label class="check"><input data-bind="weighed" data-type="check" type="checkbox" ${draft.weighed ? 'checked' : ''}> gewogen (sonst geschätzt)</label>
      <div class="input"><span class="label">Was passiert damit?</span><div class="segmented pairs">
        ${choice('leave', 'Im Trog lassen')}${choice('discard', 'Entnehmen, verwerfen')}${choice('store', 'Entnehmen ins Zwischenlager')}</div></div>
      ${draft.action === 'leave' ? `<p class="muted small">Die neue Fütterung wird um diese Menge gekürzt, alle Futtermittel anteilig.${info.leftLastTime ? ' <strong>Achtung: zweimal hintereinander im Trog.</strong>' : ''}</p>` : ''}
      ${draft.action === 'store' ? (info.temporaryStorages.length
        ? `<label class="input"><span class="label">Zwischenlager</span><select data-bind="storageId"><option value="">wählen …</option>${info.temporaryStorages.map((s) => `<option value="${esc(s.id)}" ${s.id === draft.storageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
           <p class="muted small">Dort stehen sie als „Futterreste ${esc(info.groupName)}“: in einer Ration einsetzen, bei einer Gruppe füttern oder später verwerfen.</p>`
        : '<button class="secondary" data-action="create-temporary-storage">Zwischenlager anlegen</button>') : ''}
      ${draft.action === 'discard' && Number.isFinite(draft.fmKg) && draft.fmKg > 0 ? `<p class="muted small">${formatKg(draft.fmKg)} zählen als Verlust, nicht als gefressen.</p>` : ''}
    </div>
    <button class="primary big" data-action="trough-confirm">Weiter zur Beladung</button>
  </section>`;
}
