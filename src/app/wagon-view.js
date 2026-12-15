// Rest im Wagen: Hinweis auf der Startseite, Frage beim Start einer neuen Beladung, Entladen und Verwerfen.
// Nur Darstellung; gerechnet wird im Kern.

import { actionBar } from './form.js';
import { esc } from './home.js';
import { formatKg } from './format.js';

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const num = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

/** @typedef {import('../core/wagon.js').RestLot} WagonRest */

/** Kurzbeschreibung eines Rests @param {WagonRest} w */
const restText = (w) => `${w.kind === 'refusal' ? `Futterreste ${esc(w.groupName ?? '')}` : `Rest ${esc(w.rationName ?? 'Mischung')}`} vom ${esc(when(w.occurredAt))}`;

/** Hinweis auf der Startseite @param {WagonRest[]} rests */
export function renderWagonCard(rests) {
  if (!rests.length) return '';
  return `<section class="card wagon-card">
    <h2>Im Wagen</h2>
    ${rests.map((w) => `<div class="wagon-rest">
      <p><strong>${formatKg(w.fmKg)}</strong> Rest ${restText(w)}</p>
      <div class="row">
        <button class="secondary" data-action="wagon-unload" data-source="${esc(w.sourceFeedingId)}">Bei Gruppe entladen</button>
        <button class="secondary" data-action="wagon-store" data-source="${esc(w.sourceFeedingId)}">Ins Zwischenlager</button>
        <button class="secondary" data-action="wagon-discard" data-source="${esc(w.sourceFeedingId)}">Verwerfen</button>
      </div></div>`).join('')}
    <p class="muted small help-text">Beim Start einer neuen Beladung kannst du den Rest auch in die neue Mischung übernehmen.</p>
  </section>`;
}

/**
 * Frage beim Start, wenn noch ein Rest im Wagen ist.
 * @param {WagonRest[]} rests @param {{restLoad: boolean, rationName: string, storages: number}} info restLoad: Ration hat eine passende Restbeladung
 */
export function renderWagonStartQuestion(rests, info) {
  const total = rests.reduce((s, w) => s + w.fmKg, 0);
  return `<section class="card">
    <h2>Noch ${formatKg(total)} im Wagen</h2>
    ${rests.map((w) => `<p>${restText(w)}: ${formatKg(w.fmKg)}</p>`).join('')}
    <p class="muted">Was passiert damit, bevor die neue Beladung beginnt?</p>
    <div class="form">
      ${info.restLoad ? `<button class="primary big" data-action="wagon-start-restload">Als Restbeladung verwenden</button>
      <p class="muted small">„${esc(info.rationName)}“ hat eine Restbeladung. Der Rest wird dort als schon geladen eingetragen.</p>` : ''}
      <button class="${info.restLoad ? 'secondary' : 'primary'} big" data-action="wagon-start-carry">In die neue Mischung übernehmen</button>
      <p class="muted small">Der Rest zählt mit seiner Zusammensetzung zur neuen Fütterung. Bei der einfachen Waage beginnt die Beladung bei ${formatKg(total)}. Die Ladeziele bleiben gleich.</p>
      <button class="secondary big" data-action="wagon-unload" data-source="${esc(rests[0].sourceFeedingId)}">Erst bei einer Gruppe entladen</button>
      <button class="secondary big" data-action="wagon-store" data-source="${esc(rests[0].sourceFeedingId)}">Erst ins Zwischenlager</button>
      <button class="secondary big" data-action="wagon-start-discard">Verwerfen und starten</button>
    </div>
  </section>`;
}

/**
 * Rest entladen, verwerfen oder ins Zwischenlager bringen.
 * @param {{mode:'unload'|'discard'|'store', sourceFeedingId:string, fmKg?:number, groupId?:string, storageId?:string, reason?:string}} draft
 * @param {{rest: WagonRest|undefined, groups: {id:string, name:string, animalCount:number}[], storages: {id:string, name:string}[], storageName?: string, problems:string[]}} info
 */
export function renderWagonForm(draft, info) {
  const w = info.rest;
  if (!w) return '<section class="card"><p class="muted">Dieser Rest ist nicht mehr da.</p></section>';
  const unload = draft.mode === 'unload';
  if (draft.mode === 'store') return renderStoreForm(draft, info, w);
  return `<section class="card">
    <h2>${unload ? 'Rest entladen' : 'Rest verwerfen'}</h2>
    <p class="muted">${formatKg(w.fmKg)} Rest ${restText(w)}${info.storageName ? ` · ${esc(info.storageName)}` : ' · im Wagen'}</p>
    ${info.problems.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
    <div class="form">
      ${unload ? `<div class="field"><span class="label">Gruppe</span><div class="segmented groups">${info.groups.map((g) => `<button data-action="wagon-group" data-id="${esc(g.id)}" class="${g.id === draft.groupId ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div></div>` : ''}
      <label class="input"><span class="label">Menge in kg FM</span>
        <input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}"></label>
      ${unload ? '' : `<label class="input"><span class="label">Grund (optional)</span><input data-bind="reason" type="text" value="${esc(draft.reason ?? '')}" placeholder="z. B. verdorben, Wagen gereinigt"></label>`}
      ${actionBar({ ok: unload ? 'Entladen speichern' : 'Verwerfen speichern', okAction: 'wagon-save', cancel: 'Abbrechen' })}
    </div>
    <p class="muted small">${unload ? 'Zählt in der Auswertung für die gewählte Gruppe, mit der Zusammensetzung der Mischung.' : 'Zählt in der Auswertung als Verlust.'}</p>
  </section>`;
}

/** @param {any} draft @param {any} info @param {WagonRest} w */
function renderStoreForm(draft, info, w) {
  return `<section class="card">
    <h2>Rest ins Zwischenlager</h2>
    <p class="muted">${formatKg(w.fmKg)} Rest ${restText(w)} · im Wagen</p>
    ${info.problems.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
    <div class="form">
      ${info.storages.length
        ? `<div class="field"><span class="label">Zwischenlager</span><div class="segmented groups">${info.storages.map((/** @type {any} */ st) => `<button data-action="wagon-storage" data-id="${esc(st.id)}" class="${st.id === draft.storageId ? 'on' : ''}">${esc(st.name)}</button>`).join('')}</div></div>`
        : '<p class="message">Es gibt noch kein Zwischenlager.</p><button class="secondary" data-action="create-temporary-storage">Zwischenlager anlegen</button>'}
      <label class="input"><span class="label">Menge in kg FM</span>
        <input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}"></label>
      ${actionBar({ ok: 'Ins Zwischenlager bringen', okAction: 'wagon-save', cancel: 'Abbrechen' })}
    </div>
    <p class="muted small help-text">Der Rest behält seine Zusammensetzung und kann in einer Ration als Restbeladung (z. B. „Rest Laktierende“) eingesetzt werden. Weitere Zwischenlager legst du unter Lagerorte an (Art „Zwischenlager“).</p>
  </section>`;
}

/**
 * Reste in Zwischenlagern (für den Lager-Tab).
 * @param {WagonRest[]} lots @param {{storage: Record<string, {name:string}>}} master
 */
export function renderStoredRests(lots, master) {
  if (!lots.length) return '';
  return `<section class="card wagon-card">
    <h2>Reste im Zwischenlager</h2>
    ${lots.map((w) => `<div class="wagon-rest">
      <p><strong>${formatKg(w.fmKg)}</strong> ${restText(w)} · ${esc(master.storage[w.storageId ?? '']?.name ?? 'Zwischenlager')}</p>
      <div class="row">
        <button class="secondary" data-action="wagon-unload" data-source="${esc(w.sourceFeedingId)}" data-storage="${esc(w.storageId ?? '')}">Bei Gruppe füttern</button>
        <button class="secondary" data-action="wagon-discard" data-source="${esc(w.sourceFeedingId)}" data-storage="${esc(w.storageId ?? '')}">Verwerfen</button>
      </div></div>`).join('')}
    <p class="muted small help-text">In einer Ration als Restbeladung eingesetzt, wird beim Laden zuerst der Rest im Wagen genommen, dann der älteste im Zwischenlager.</p>
  </section>`;
}
