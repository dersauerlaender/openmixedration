// Mindest- und Höchstmengen je Futtermittel: Anzeige in der Ration und eigene Seite. Nur Darstellung.

import { limitHint } from '../core/index.js';
import { actionBar, moreFields } from './form.js';
import { makerText } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/amountlimits.js').LimitUnit} LimitUnit */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
const plain = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const UNIT = /** @type {Record<LimitUnit, string>} */ ({ fm: 'kg FM', dm: 'kg TM', percent: '% der TM' });
const inputText = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(x).replace('.', ',') : '');

/**
 * Abschnitt in der Ration: Überschreitungen offen, alle Grenzen zum Aufklappen
 * @param {ReturnType<typeof import('../core/amountlimits.js').checkAmounts>} checks @param {{groupId:string, groupName:string, any:boolean, lactating?:boolean}} info any: Für die Gruppe gibt es Grenzen
 */
export function renderAmountChecks(checks, { groupId, groupName, any, lactating }) {
  const button = (/** @type {string} */ label) => `<button class="secondary" data-action="feed-limits" data-id="${esc(groupId)}">${label}</button>`;
  if (!any) return `<h3>Mindest- und Höchstmengen</h3><p class="muted small">Lege je Futtermittel fest, wie viel ${esc(groupName)} mindestens und höchstens bekommen sollen${lactating ? ', auch für Kraftfutter am Roboter' : ''}.</p>${button('Grenzen festlegen')}`;
  const bad = checks.filter((c) => c.kind);
  const line = (/** @type {typeof checks[number]} */ c) => `${esc(c.name)}: ${n(c.value)}\u00a0${UNIT[c.unit]}, ${c.kind === 'low' ? `mindestens ${plain(Number(c.min))}` : `höchstens ${plain(Number(c.max))}`}.`;
  const range = (/** @type {typeof checks[number]} */ c) => (c.min === undefined ? `bis ${plain(Number(c.max))}` : c.max === undefined ? `ab ${plain(c.min)}` : `${plain(c.min)} bis ${plain(c.max)}`);
  return `<h3>Mindest- und Höchstmengen</h3>
    ${bad.length ? `<p class="message small"><strong>Außerhalb deiner Grenzen</strong><br>${bad.map(line).join('<br>')}</p>` : `<p class="small">${checks.length ? 'Alle Mengen liegen in deinen Grenzen.' : 'Für die Futtermittel dieser Ration sind keine Grenzen festgelegt.'}</p>`}
    ${checks.length ? moreFields(`<table class="summary compact"><thead><tr><th>je Tier und Tag</th><th class="num">Ration</th><th class="num">Grenze</th></tr></thead><tbody>
      ${checks.map((c) => `<tr><td>${esc(c.name)}<br><span class="muted small">${UNIT[c.unit]}</span></td><td class="num">${n(c.value)}${c.kind ? `<br><strong class="small nutrition-warn">${c.kind === 'low' ? 'zu wenig' : 'zu viel'}</strong>` : ''}</td><td class="num">${range(c)}</td></tr>`).join('')}</tbody></table>`, { title: 'Alle Grenzen', key: 'ration-amounts' }) : ''}
    ${button('Grenzen ändern')}`;
}

/**
 * Seite: Grenzen einer Gruppe
 * @param {{rows:{feedId:string, unit:LimitUnit, min?:number, max?:number}[]}} draft
 * @param {{groupName:string, feeds:Record<string, any>, amounts:ReturnType<typeof import('../core/amountlimits.js').feedAmounts>, makerMax:Record<string, import('../core/nutrients.js').MakerLimit|undefined>, addable:{id:string, name:string}[], lactating:boolean, foodLimits?:readonly import('../core/mixrules.js').FoodLimit[], problems:string[]}} info
 */
export function renderFeedLimits(draft, info) {
  const row = (/** @type {typeof draft.rows[number]} */ r, /** @type {number} */ i) => {
    const name = info.feeds[r.feedId]?.name ?? 'Unbekanntes Futter';
    const a = info.amounts[r.feedId];
    const hint = info.lactating ? limitHint(name, info.foodLimits) : undefined;
    const field = (/** @type {'min'|'max'} */ key, /** @type {string} */ label) => `<label class="input"><span class="label">${label}</span><input data-bind="rows.${i}.${key}" data-type="number" type="text" inputmode="decimal" value="${inputText(r[key])}" placeholder="–"></label>`;
    return `<h3>${esc(name)}</h3>
        <p class="muted small">${a ? `In der Ration: ${a.fm === undefined ? '' : `${n(a.fm)}\u00a0kg FM, `}${n(a.dm)}\u00a0kg TM, ${n(a.percent)}\u00a0% der TM` : 'Nicht in dieser Ration'}${info.makerMax[r.feedId] ? `<br>Laut Hersteller höchstens ${makerText(/** @type {any} */ (info.makerMax[r.feedId]))}` : ''}${hint ? `<br>Üblich: ${esc(hint)}` : ''}</p>
        <div class="limit-row">${field('min', 'mindestens')}${field('max', 'höchstens')}
          <label class="input"><span class="label">Einheit</span><select data-limit-unit="${i}">${Object.entries(UNIT).map(([key, text]) => `<option value="${key}" ${key === r.unit ? 'selected' : ''} ${key === 'fm' && !(info.feeds[r.feedId]?.dmFraction > 0) ? 'disabled' : ''}>${text}</option>`).join('')}</select></label></div>`;
  };
  return `<section class="card"><h2>${esc(info.groupName)}</h2>
      ${info.problems.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${info.problems.map(esc).join('<br>')}</div>` : ''}
      <p class="muted small">Mengen je Tier und Tag. Leere Felder heißen: keine Grenze.</p>
      <p class="muted small help-text">Die Ration zeigt, wenn eine Menge außerhalb liegt. Gespeichert werden kann sie trotzdem. Die Mindestmenge zählt nur, wenn das Futter in der Ration ist. Wechselst du die Einheit, rechnet die App die Grenze über die Menge in der Ration um. „Üblich“ nennt die Höchstmengen für Milchkühe aus den Einstellungen; entscheidend ist die ganze Ration.</p>
      <div class="form">${draft.rows.map(row).join('')}
        ${info.addable.length ? `<label class="input"><span class="label">Weiteres Futtermittel</span><select data-limit-add><option value="">auswählen …</option>${info.addable.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select></label>` : ''}</div>
      ${actionBar({ ok: 'Speichern', okAction: 'feed-limits-save', cancel: 'Abbrechen' })}
    </section>`;
}
