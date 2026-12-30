// Mindest- und Höchstmengen je Futtermittel: Anzeige in der Ration und eigene Seite. Nur Darstellung.

import { tr, trMessage } from './i18n.js';
import { limitHint } from '../core/index.js';
import { actionBar, moreFields } from './form.js';
import { makerText } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/amountlimits.js').LimitUnit} LimitUnit */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
const plain = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const UNIT = /** @type {Record<LimitUnit, string>} */ ({ get fm() { return tr('kg FM'); }, get dm() { return tr('kg TM'); }, get percent() { return tr('% der TM'); } });
const inputText = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(x).replace('.', ',') : '');

/**
 * Abschnitt in der Ration: Überschreitungen offen, alle Grenzen zum Aufklappen
 * @param {ReturnType<typeof import('../core/amountlimits.js').checkAmounts>} checks @param {{groupId:string, groupName:string, any:boolean, lactating?:boolean}} info any: Für die Gruppe gibt es Grenzen
 */
export function renderAmountChecks(checks, { groupId, groupName, any, lactating }) {
  const button = (/** @type {string} */ label) => `<button class="secondary" data-action="feed-limits" data-id="${esc(groupId)}">${label}</button>`;
  if (!any) return `<h3>${tr('Mindest- und Höchstmengen')}</h3><p class="muted small">${tr('Lege je Futtermittel fest, wie viel {name} mindestens und höchstens bekommen sollen', { name: esc(groupName) })}${lactating ? tr(', auch für Kraftfutter am Roboter') : ''}.</p>${button(tr('Grenzen festlegen'))}`;
  const bad = checks.filter((c) => c.kind);
  const line = (/** @type {typeof checks[number]} */ c) => `${esc(c.name)}: ${n(c.value)}\u00a0${UNIT[c.unit]}, ${c.kind === 'low' ? tr('mindestens {value}', { value: plain(Number(c.min)) }) : tr('höchstens {value}', { value: plain(Number(c.max)) })}.`;
  const range = (/** @type {typeof checks[number]} */ c) => (c.min === undefined ? tr('bis {value}', { value: plain(Number(c.max)) }) : c.max === undefined ? tr('ab {value}', { value: plain(c.min) }) : tr('{value} bis {value2}', { value: plain(c.min), value2: plain(c.max) }));
  return `<h3>${tr('Mindest- und Höchstmengen')}</h3>
    ${bad.length ? `<p class="message small"><strong>${tr('Außerhalb deiner Grenzen')}</strong><br>${bad.map(line).join('<br>')}</p>` : `<p class="small">${checks.length ? tr('Alle Mengen liegen in deinen Grenzen.') : tr('Für die Futtermittel dieser Ration sind keine Grenzen festgelegt.')}</p>`}
    ${checks.length ? moreFields(`<table class="summary compact"><thead><tr><th>${tr('je Tier und Tag')}</th><th class="num">${tr('Ration')}</th><th class="num">${tr('Grenze')}</th></tr></thead><tbody>
      ${checks.map((c) => `<tr><td>${esc(c.name)}<br><span class="muted small">${UNIT[c.unit]}</span></td><td class="num">${n(c.value)}${c.kind ? `<br><strong class="small nutrition-warn">${c.kind === 'low' ? tr('zu wenig') : tr('zu viel')}</strong>` : ''}</td><td class="num">${range(c)}</td></tr>`).join('')}</tbody></table>`, { title: tr('Alle Grenzen'), key: 'ration-amounts' }) : ''}
    ${button(tr('Grenzen ändern'))}`;
}

/**
 * Seite: Grenzen einer Gruppe
 * @param {{rows:{feedId:string, unit:LimitUnit, min?:number, max?:number}[]}} draft
 * @param {{groupName:string, feeds:Record<string, any>, amounts:ReturnType<typeof import('../core/amountlimits.js').feedAmounts>, makerMax:Record<string, import('../core/nutrients.js').MakerLimit|undefined>, addable:{id:string, name:string}[], lactating:boolean, foodLimits?:readonly import('../core/mixrules.js').FoodLimit[], problems:string[]}} info
 */
export function renderFeedLimits(draft, info) {
  const row = (/** @type {typeof draft.rows[number]} */ r, /** @type {number} */ i) => {
    const name = info.feeds[r.feedId]?.name ?? tr('Unbekanntes Futter');
    const a = info.amounts[r.feedId];
    const hint = info.lactating ? limitHint(name, info.foodLimits) : undefined;
    const field = (/** @type {'min'|'max'} */ key, /** @type {string} */ label) => `<label class="input"><span class="label">${label}</span><input data-bind="rows.${i}.${key}" data-type="number" type="text" inputmode="decimal" value="${inputText(r[key])}" placeholder="–"></label>`;
    return `<h3>${esc(name)}</h3>
        <p class="muted small">${a ? `${tr('In der Ration:')} ${a.fm === undefined ? '' : `${tr('{count}\u00a0kg FM,', { count: n(a.fm) })} `}${tr('{count}\u00a0kg TM, {percent}\u00a0% der TM', { count: n(a.dm), percent: n(a.percent) })}` : tr('Nicht in dieser Ration')}${info.makerMax[r.feedId] ? `<br>${tr('Laut Hersteller höchstens {name}', { name: makerText(/** @type {any} */ (info.makerMax[r.feedId])) })}` : ''}${hint ? `<br>${tr('Üblich: {value}', { value: esc(trMessage(hint)) })}` : ''}</p>
        <div class="limit-row">${field('min', tr('mindestens'))}${field('max', tr('höchstens'))}
          <label class="input"><span class="label">${tr('Einheit')}</span><select data-limit-unit="${i}">${Object.entries(UNIT).map(([key, text]) => `<option value="${key}" ${key === r.unit ? 'selected' : ''} ${key === 'fm' && !(info.feeds[r.feedId]?.dmFraction > 0) ? 'disabled' : ''}>${text}</option>`).join('')}</select></label></div>`;
  };
  return `<section class="card"><h2>${esc(info.groupName)}</h2>
      ${info.problems.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <p class="muted small">${tr('Mengen je Tier und Tag. Leere Felder heißen: keine Grenze.')}</p>
      <p class="muted small help-text">${tr('Die Ration zeigt, wenn eine Menge außerhalb liegt. Gespeichert werden kann sie trotzdem. Die Mindestmenge zählt nur, wenn das Futter in der Ration ist. Wechselst du die Einheit, rechnet die App die Grenze über die Menge in der Ration um. „Üblich“ nennt die Höchstmengen für Milchkühe aus den Einstellungen; entscheidend ist die ganze Ration.')}</p>
      <div class="form">${draft.rows.map(row).join('')}
        ${info.addable.length ? `<label class="input"><span class="label">${tr('Weiteres Futtermittel')}</span><select data-limit-add><option value="">${tr('auswählen …')}</option>${info.addable.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>` : ''}</div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'feed-limits-save', cancel: tr('Abbrechen') })}
    </section>`;
}
