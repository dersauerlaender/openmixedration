// Futterreste seit der letzten Fütterung: im Trog bei der Beladung, in der Raufe beim Ballenvorlegen. Menge (geschätzt
// oder gewogen) und was damit passiert, auch: an eine andere Gruppe verfüttern. Nur Darstellung.

import { actionBar, moreFields } from './form.js';
import { esc } from './home.js';
import { formatKg, formatPercent } from './format.js';
import { dateLocale, tr, trMessage } from './i18n.js';
import { REST_PERCENT_STEPS, NEGLIGIBLE_REST_SHARE, negligibleRest } from '../core/index.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');

/**
 * Eingaben zu Resten. prefix: Pfad im Entwurf („“ für die Trog-Seite, „rest.“ im Ballenformular).
 * @param {any} d Rest-Entwurf {fmKg, weighed, action, storageId, targetGroupId, none}
 * @param {{prefix:string, atFeeder?:boolean (Futterplatz statt Trog), fedFmKg?:number, actions:string[], leftLastTime:boolean, groupName:string, targets:{id:string, name:string}[], temporaryStorages:{id:string, name:string}[], hint?:string, group?:string}} info
 *   group: Gruppe im Ballenformular (eine Angabe je Gruppe)
 */
export function renderRestFields(d, info) {
  const g = info.group ? ` data-group="${esc(info.group)}"` : '';
  const labels = { leave: info.atFeeder ? tr('Am Futterplatz lassen') : tr('Im Trog lassen'), discard: tr('Entnehmen, verwerfen'), store: tr('Entnehmen ins Zwischenlager'), transfer: tr('An andere Gruppe verfüttern') };
  const choice = (/** @type {string} */ action) => `<button data-action="rest-action"${g} data-value="${action}" class="${d.action === action ? 'on' : ''}">${labels[/** @type {keyof typeof labels} */ (action)]}</button>`;
  return `<div class="form">
      <label class="input"><span class="label">${info.atFeeder ? tr('Reste am Futterplatz') : tr('Reste im Trog')}</span><span class="with-unit"><input data-bind="${info.prefix}fmKg" data-type="number" type="text" inputmode="decimal" value="${num(d.fmKg)}" placeholder="${tr('z. B. {value}', { value: 150 })}"> kg</span></label>
      ${(info.fedFmKg ?? 0) > 0 ? `<div class="segmented rest-pct">${REST_PERCENT_STEPS.map((p) => {
        const kg = Math.round(/** @type {number} */ (info.fedFmKg) * p);
        return `<button data-action="rest-kg"${g} data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}"><strong>${Math.round(p * 100)} %</strong><span class="small">${kg} kg</span></button>`;
      }).join('')}</div>` : ''}
      <div class="segmented">${[50, 100, 200, 300].map((kg) => `<button data-action="rest-kg"${g} data-value="${kg}" class="${d.fmKg === kg ? 'on' : ''}">${kg} kg</button>`).join('')}</div>
      ${(info.fedFmKg ?? 0) > 0 ? `<p class="muted small">${tr('Gefüttert {fed} FM. Unter {percent} % ({kg} kg) zählt als keine Reste: das sind Steine und Erde, nichts Essbares mehr.', { fed: formatKg(/** @type {number} */ (info.fedFmKg)), percent: Math.round(NEGLIGIBLE_REST_SHARE * 100), kg: Math.round(/** @type {number} */ (info.fedFmKg) * NEGLIGIBLE_REST_SHARE) })}</p>` : ''}
      <label class="check"><input data-bind="${info.prefix}weighed" data-type="check" type="checkbox" ${d.weighed ? 'checked' : ''}> ${tr('gewogen (sonst geschätzt)')}</label>
      <div class="input"><span class="label">${tr('Was passiert damit?')}</span><div class="segmented pairs">${info.actions.map(choice).join('')}</div></div>
      ${d.action === 'leave' ? `<p class="muted small">${esc(info.hint ?? '')}${info.leftLastTime ? ` <strong>${tr('Achtung: zweimal hintereinander liegen gelassen.')}</strong>` : ''}</p>` : ''}
      ${d.action === 'transfer' ? `<div class="field"><span class="label">${tr('Welche Gruppe bekommt die Reste?')}</span><div class="segmented groups">
          ${info.targets.map((t) => `<button data-action="rest-target"${g} data-value="${esc(t.id)}" class="${d.targetGroupId === t.id ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div></div>
        <p class="muted small">${tr('Zählt bei dieser Gruppe als gefressen, bei {name} nicht. Die Wahl wird für das nächste Mal vorgeschlagen.', { name: esc(info.groupName) })}</p>` : ''}
      ${d.action === 'store' ? (info.temporaryStorages.length
        ? `<label class="input"><span class="label">${tr('Zwischenlager')}</span><select data-bind="${info.prefix}storageId"><option value="">${tr('wählen …')}</option>${info.temporaryStorages.map((s) => `<option value="${esc(s.id)}" ${s.id === d.storageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
           <p class="muted small">${tr('Dort stehen sie als „Futterreste {name}“: in einer Ration einsetzen, bei einer Gruppe füttern oder später verwerfen.', { name: esc(info.groupName) })}</p>`
        : `<button class="secondary" data-action="create-temporary-storage">${tr('Zwischenlager anlegen')}</button>`) : ''}
      ${d.action === 'discard' && Number.isFinite(d.fmKg) && d.fmKg > 0 ? `<p class="muted small">${tr('{kg} zählen als Verlust, nicht als gefressen.', { kg: formatKg(d.fmKg) })}</p>` : ''}
    </div>`;
}

const whenText = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/**
 * Seite vor der Beladung
 * @param {any} draft {fmKg, weighed, action, storageId, targetGroupId}
 * @param {{groupName:string, previousAt:string, fedFmKg?:number, leftLastTime:boolean, coFed?:boolean, temporaryStorages:{id:string, name:string}[], targets:{id:string, name:string}[], problems:string[]}} info
 */
export function renderTroughQuestion(draft, info) {
  const warn = info.leftLastTime ? `<div class="message warn"><strong>${tr('Schon bei der letzten Fütterung im Trog gelassen.')}</strong> ${tr('Zweimal hintereinander ist schlecht für die Futterhygiene: Reste besser entnehmen.')}</div>` : '';
  return `<section class="card">
    <h2>${tr('Futterreste bei {name}?', { name: esc(info.groupName) })}</h2>
    ${info.coFed ? `<p class="muted small">${tr('Mitgefütterte Gruppe: eigener Trog, eigene Reste.')}</p>` : ''}
    <p class="muted">${tr('Seit der letzten Fütterung ({time}).', { time: esc(whenText(info.previousAt)) })}</p>
    ${warn}
    ${info.problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((p) => esc(trMessage(p))).join('<br>')}</div>` : ''}
    ${renderRestFields(draft, { prefix: '', fedFmKg: info.fedFmKg, actions: ['leave', 'discard', 'store', 'transfer'], leftLastTime: info.leftLastTime, groupName: info.groupName,
      targets: info.targets, temporaryStorages: info.temporaryStorages, hint: tr('Die neue Fütterung für {name} wird um diese Menge gekürzt, alle Futtermittel anteilig.', { name: info.groupName }) })}
    ${emptySinceRelevant(draft, info.fedFmKg) ? moreFields(renderEmptySince(draft, { prefix: '' }), { title: tr('Weitere Angaben'), key: 'trough-empty', open: hasEmptySince(draft) }) : ''}
    ${actionBar({ ok: tr('Weiter mit Resten'), okAction: 'trough-confirm', cancel: tr('Keine Reste'), cancelAction: 'trough-none', fixed: true })}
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
  return `<div class="input"><span class="label">${tr('Trog leer seit ca. (wenn bekannt)')}</span>
      <div class="segmented empty-since"><button data-action="rest-empty"${g} data-value="0" class="${!d.emptyHours && !hasTime ? 'on' : ''}">${tr('unbekannt')}</button>${EMPTY_HOURS_STEPS.map((h) => `<button data-action="rest-empty"${g} data-value="${h}" class="${!hasTime && d.emptyHours === h ? 'on' : ''}">${h} h</button>`).join('')}</div>
      <label class="input"><span class="label">${tr('oder Uhrzeit')}</span><input data-bind="${info.prefix}emptyTime" type="time" value="${esc(d.emptyTime ?? '')}"></label>
      <p class="muted small help-text">${tr('Stunden ohne Futter zählen nicht als Fresszeit.')}</p>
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
    <div class="segmented"><button data-action="rest-none"${g} class="${rest.none ? 'on' : ''}">${tr('Keine Reste')}</button><button data-action="rest-some"${g} class="${rest.none === false ? 'on' : ''}">${tr('Reste da')}</button></div>
    ${rest.none === true ? renderEmptySince(rest, { prefix, group: grp.groupId }) : ''}
    ${rest.none === false ? renderRestFields(rest, { prefix, atFeeder: true, fedFmKg: grp.fedFmKg, actions: ['leave', 'discard', 'transfer'], leftLastTime: false, groupName: grp.groupName,
      targets: info.targets, temporaryStorages: [], hint: tr('Bleiben liegen und zählen zur neuen Vorlage.'), group: grp.groupId }) : ''}`;
  };
  return `<div class="field cogroups"><span class="label">${tr('Reste der letzten Vorlage ({time})', { time: esc(whenText(info.previousAt)) })}</span>
    ${many ? `<p class="muted small">${tr('Jede Gruppe hat ihren eigenen Trog.')}</p><button class="secondary" data-action="rest-none-all">${tr('Bei allen keine Reste')}</button>` : ''}
    ${info.groups.map(block).join('')}
  </div>`;
}

/** Hinweis bei großer Änderung des Zuschlags von Hand (Regel in largeManualChange) */
export const largeChangeHint = () => `<p class="message small">${tr('Größere Änderung? Für einmalig mehr oder weniger lieber die Fütterungszeit anpassen (z. B. 26 h statt 24 h), für dauerhaft die Ration.')}</p>`;

/**
 * Seite „Zuschlag“ nach den Futterresten: je Gruppe der Zuschlag (änderbar) und das Soll der Fütterung.
 * @param {{groupId:string, groupName:string, main:boolean, allowance:number, adjusted:boolean, target:number, feedings:number, trough?:any, largeChange?:boolean}[]} rows
 * @param {number} totalFmKg Soll FM der Fütterung gesamt (inkl. Kürzung durch im Trog gelassene Reste)
 */
export function renderAllowancePage(rows, totalFmKg) {
  const done = { leave: tr('im Trog gelassen'), discard: tr('entnommen, verworfen'), store: tr('ins Zwischenlager'), transfer: tr('an andere Gruppe verfüttert') };
  const prefix = (/** @type {boolean} */ main) => (main ? 'refusal' : 'co-refusal');
  const card = (/** @type {typeof rows[number]} */ r) => {
    const sub = r.adjusted
      ? `${tr('Ziel {percent}', { percent: formatPercent(r.target) })} · ${!r.feedings ? tr('noch keine Angaben zu Resten') : r.feedings === 1 ? tr('angepasst nach Resten der letzten Fütterung') : tr('angepasst nach Resten der letzten {count} Fütterungen', { count: r.feedings })}`
      : tr('Zuschlag {percent}', { percent: formatPercent(r.allowance) });
    const t = r.trough;
    const rest = t ? (t.none || !(t.fmKg > 0) ? tr('Keine Reste') : tr('Reste heute: {kg}, {where}', { kg: formatKg(t.fmKg), where: done[/** @type {keyof typeof done} */ (t.action)] ?? '' })) : '';
    const g = r.main ? '' : ` data-group="${esc(r.groupId)}"`;
    return `<div class="cogroup on"><strong>${esc(r.groupName)}</strong>
      <div class="co-steppers"><span class="co-step"><button data-action="${prefix(r.main)}-dec"${g} aria-label="${tr('Zuschlag {name} verringern', { name: esc(r.groupName) })}">−</button><output>${formatPercent(r.allowance)}</output><button data-action="${prefix(r.main)}-inc"${g} aria-label="${tr('Zuschlag {name} erhöhen', { name: esc(r.groupName) })}">+</button><span class="hint">${tr('Zuschlag')}</span></span></div>
      <span class="row-sub wrap">${esc(sub)}</span>${rest ? `<span class="row-sub wrap">${esc(rest)}</span>` : ''}${r.largeChange ? largeChangeHint() : ''}</div>`;
  };
  return `<section class="card">
    <h2>${tr('Zuschlag')}</h2>
    ${rows.map(card).join('')}
    <p class="muted">${tr('Soll der Fütterung: {kg}', { kg: `<strong>${tr('{kg} FM', { kg: formatKg(totalFmKg) })}</strong>` })}</p>
    ${actionBar({ ok: tr('Beladung starten'), okAction: 'allowance-start', fixed: true })}
  </section>`;
}
