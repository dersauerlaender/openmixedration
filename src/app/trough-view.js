// Futterreste seit der letzten Fütterung: im Trog bei der Beladung, in der Raufe beim Ballenvorlegen. Menge (geschätzt
// oder gewogen) und was damit passiert, auch: an eine andere Gruppe verfüttern. Nur Darstellung.

import { actionBar, moreFields } from './form.js';
import { esc } from './home.js';
import { formatKg, formatPercent } from './format.js';
import { REST_PERCENT_STEPS, NEGLIGIBLE_REST_SHARE, negligibleRest } from '../core/index.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

const cap = (/** @type {string} */ t) => t.charAt(0).toUpperCase() + t.slice(1);
const LABELS = { leave: 'Liegen lassen', discard: 'Entnehmen, verwerfen', store: 'Entnehmen ins Zwischenlager', transfer: 'An andere Gruppe verfüttern' };

/**
 * Eingaben zu Resten. prefix: Pfad im Entwurf („“ für die Trog-Seite, „rest.“ im Ballenformular).
 * @param {any} d Rest-Entwurf {fmKg, weighed, action, storageId, targetGroupId, none}
 * @param {{prefix:string, place:string (z. B. „im Trog“), fedFmKg?:number, actions:string[], leftLastTime:boolean, groupName:string, targets:{id:string, name:string}[], temporaryStorages:{id:string, name:string}[], hint?:string, group?:string}} info
 *   group: Gruppe im Ballenformular (eine Angabe je Gruppe)
 */
export function renderRestFields(d, info) {
  const g = info.group ? ` data-group="${esc(info.group)}"` : '';
  const choice = (/** @type {string} */ action) => `<button data-action="rest-action"${g} data-value="${action}" class="${d.action === action ? 'on' : ''}">${action === 'leave' ? `${esc(cap(info.place))} lassen` : LABELS[/** @type {keyof typeof LABELS} */ (action)]}</button>`;
  return `<div class="form">
      <label class="input"><span class="label">Reste ${esc(info.place)}</span><span class="with-unit"><input data-bind="${info.prefix}fmKg" data-type="number" type="text" inputmode="decimal" value="${num(d.fmKg)}" placeholder="z. B. 150"> kg</span></label>
      ${(info.fedFmKg ?? 0) > 0 ? `<div class="segmented rest-pct">${REST_PERCENT_STEPS.map((p) => {
        const kg = Math.round(/** @type {number} */ (info.fedFmKg) * p);
        return `<button data-action="rest-kg"${g} data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}"><strong>${Math.round(p * 100)} %</strong><span class="small">${kg} kg</span></button>`;
      }).join('')}</div>` : ''}
      <div class="segmented">${[50, 100, 200, 300].map((kg) => `<button data-action="rest-kg"${g} data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}">${kg} kg</button>`).join('')}</div>
      ${(info.fedFmKg ?? 0) > 0 ? `<p class="muted small">Gefüttert ${formatKg(/** @type {number} */ (info.fedFmKg))} FM. Unter ${Math.round(NEGLIGIBLE_REST_SHARE * 100)} % (${Math.round(/** @type {number} */ (info.fedFmKg) * NEGLIGIBLE_REST_SHARE)} kg) zählt als keine Reste: das sind Steine und Erde, nichts Essbares mehr.</p>` : ''}
      <label class="check"><input data-bind="${info.prefix}weighed" data-type="check" type="checkbox" ${d.weighed ? 'checked' : ''}> gewogen (sonst geschätzt)</label>
      <div class="input"><span class="label">Was passiert damit?</span><div class="segmented pairs">${info.actions.map(choice).join('')}</div></div>
      ${d.action === 'leave' ? `<p class="muted small">${esc(info.hint ?? '')}${info.leftLastTime ? ' <strong>Achtung: zweimal hintereinander liegen gelassen.</strong>' : ''}</p>` : ''}
      ${d.action === 'transfer' ? `<div class="field"><span class="label">Welche Gruppe bekommt die Reste?</span><div class="segmented groups">
          ${info.targets.map((t) => `<button data-action="rest-target"${g} data-value="${esc(t.id)}" class="${d.targetGroupId === t.id ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div></div>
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
    ${renderRestFields(draft, { prefix: '', place: 'im Trog', fedFmKg: info.fedFmKg, actions: ['leave', 'discard', 'store', 'transfer'], leftLastTime: info.leftLastTime, groupName: info.groupName,
      targets: info.targets, temporaryStorages: info.temporaryStorages, hint: `Die neue Fütterung für ${info.groupName} wird um diese Menge gekürzt, alle Futtermittel anteilig.` })}
    ${emptySinceRelevant(draft, info.fedFmKg) ? moreFields(renderEmptySince(draft, { prefix: '' }), { key: 'trough-empty', open: hasEmptySince(draft) }) : ''}
    ${actionBar({ ok: 'Weiter mit Resten', okAction: 'trough-confirm', cancel: 'Keine Reste', cancelAction: 'trough-none', fixed: true })}
  </section>`;
}

/** „Leer seit“ ist schon gewählt (Stunden oder Uhrzeit) @param {any} d */
const hasEmptySince = (d) => (d.emptyHours ?? 0) > 0 || /^\d{2}:\d{2}$/.test(d.emptyTime ?? '');

/** „Leer seit“ zählt nur ohne Reste: keine Menge, 0 oder unter der Schwelle @param {any} d @param {number|undefined} fedFmKg */
const emptySinceRelevant = (d, fedFmKg) => !(Number.isFinite(d.fmKg) && d.fmKg > 0) || negligibleRest({ fedFmKg }, d.fmKg);

/** Schnellwahl „leer seit ca.“: Stunden vor der neuen Fütterung */
export const EMPTY_HOURS_STEPS = Object.freeze([2, 4, 6, 8]);

/**
 * „Leer seit ca.“ bei „Keine Reste“ (optional): Schnellwahl in Stunden vor der Fütterung oder Uhrzeit.
 * @param {any} d Rest-Entwurf {emptyHours, emptyTime} @param {{prefix:string, group?:string}} info
 */
export function renderEmptySince(d, info) {
  const g = info.group ? ` data-group="${esc(info.group)}"` : '';
  const hasTime = /^\d{2}:\d{2}$/.test(d.emptyTime ?? '');
  return `<div class="input"><span class="label">Trog leer seit ca. (wenn bekannt)</span>
      <div class="segmented empty-since"><button data-action="rest-empty"${g} data-value="0" class="${!d.emptyHours && !hasTime ? 'on' : ''}">unbekannt</button>${EMPTY_HOURS_STEPS.map((h) => `<button data-action="rest-empty"${g} data-value="${h}" class="${!hasTime && d.emptyHours === h ? 'on' : ''}">${h} h</button>`).join('')}</div>
      <label class="input"><span class="label">oder Uhrzeit</span><input data-bind="${info.prefix}emptyTime" type="time" value="${esc(d.emptyTime ?? '')}"></label>
      <p class="muted small help-text">Stunden ohne Futter zählen nicht als Fresszeit.</p>
    </div>`;
}

/**
 * Abschnitt im Ballenformular: Reste der letzten Vorlage, je Gruppe (eigener Trog)
 * @param {Record<string, any>} rests Entwurf je Gruppe
 * @param {{previousAt:string, groups:{groupId:string, groupName:string, fedFmKg:number}[], targets:{id:string, name:string}[]}} info
 */
export function renderBaleRest(rests, info) {
  const many = info.groups.length > 1;
  const block = (/** @type {{groupId:string, groupName:string, fedFmKg:number}} */ grp) => {
    const rest = rests[grp.groupId] ?? {};
    const g = ` data-group="${esc(grp.groupId)}"`;
    const prefix = `rests.${grp.groupId}.`;
    return `${many ? `<span class="label">${esc(grp.groupName)}</span>` : ''}
    <div class="segmented"><button data-action="rest-none"${g} class="${rest.none ? 'on' : ''}">Keine Reste</button><button data-action="rest-some"${g} class="${rest.none === false ? 'on' : ''}">Reste da</button></div>
    ${rest.none === true ? renderEmptySince(rest, { prefix, group: grp.groupId }) : ''}
    ${rest.none === false ? renderRestFields(rest, { prefix, place: 'am Futterplatz', fedFmKg: grp.fedFmKg, actions: ['leave', 'discard', 'transfer'], leftLastTime: false, groupName: grp.groupName,
      targets: info.targets, temporaryStorages: [], hint: 'Bleiben liegen und zählen zur neuen Vorlage.', group: grp.groupId }) : ''}`;
  };
  return `<div class="field cogroups"><span class="label">Reste der letzten Vorlage (${esc(whenText(info.previousAt))})</span>
    ${many ? '<p class="muted small">Jede Gruppe hat ihren eigenen Trog.</p><button class="secondary" data-action="rest-none-all">Bei allen keine Reste</button>' : ''}
    ${info.groups.map(block).join('')}
  </div>`;
}

const TROUGH_ACTION = { leave: 'im Trog gelassen', discard: 'entnommen, verworfen', store: 'ins Zwischenlager', transfer: 'an andere Gruppe verfüttert' };

/** Hinweis bei großer Änderung des Zuschlags von Hand (Regel in largeManualChange) */
export const LARGE_CHANGE_HINT = '<p class="message small">Größere Änderung? Für einmalig mehr oder weniger lieber die Fütterungszeit anpassen (z. B. 26 h statt 24 h), für dauerhaft die Ration.</p>';

/**
 * Seite „Zuschlag“ nach den Futterresten: je Gruppe der Zuschlag (änderbar) und das Soll der Fütterung.
 * @param {{groupId:string, groupName:string, main:boolean, allowance:number, adjusted:boolean, target:number, feedings:number, trough?:any, largeChange?:boolean}[]} rows
 * @param {number} totalFmKg Soll FM der Fütterung gesamt (inkl. Kürzung durch im Trog gelassene Reste)
 */
export function renderAllowancePage(rows, totalFmKg) {
  const prefix = (/** @type {boolean} */ main) => (main ? 'refusal' : 'co-refusal');
  const card = (/** @type {typeof rows[number]} */ r) => {
    const sub = r.adjusted
      ? `Ziel ${formatPercent(r.target)} · ${r.feedings ? `angepasst nach Resten der letzten ${r.feedings === 1 ? 'Fütterung' : `${r.feedings} Fütterungen`}` : 'noch keine Angaben zu Resten'}`
      : `Zuschlag ${formatPercent(r.allowance)}`;
    const t = r.trough;
    const rest = t ? (t.none || !(t.fmKg > 0) ? 'Keine Reste' : `Reste heute: ${formatKg(t.fmKg)}, ${TROUGH_ACTION[/** @type {keyof typeof TROUGH_ACTION} */ (t.action)] ?? ''}`) : '';
    const g = r.main ? '' : ` data-group="${esc(r.groupId)}"`;
    return `<div class="cogroup on"><strong>${esc(r.groupName)}</strong>
      <div class="co-steppers"><span class="co-step"><button data-action="${prefix(r.main)}-dec"${g} aria-label="Zuschlag ${esc(r.groupName)} verringern">−</button><output>${formatPercent(r.allowance)}</output><button data-action="${prefix(r.main)}-inc"${g} aria-label="Zuschlag ${esc(r.groupName)} erhöhen">+</button><span class="hint">Zuschlag</span></span></div>
      <span class="row-sub wrap">${esc(sub)}</span>${rest ? `<span class="row-sub wrap">${esc(rest)}</span>` : ''}${r.largeChange ? LARGE_CHANGE_HINT : ''}</div>`;
  };
  return `<section class="card">
    <h2>Zuschlag</h2>
    ${rows.map(card).join('')}
    <p class="muted">Soll der Fütterung: <strong>${formatKg(totalFmKg)} FM</strong></p>
    ${actionBar({ ok: 'Beladung starten', okAction: 'allowance-start', fixed: true })}
  </section>`;
}
