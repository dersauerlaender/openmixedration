// Einstellungen: übliche Höchstmengen je Futter ansehen, ändern und auf die Vorgabe zurücksetzen. Nur Darstellung.

import { tr, trMessage } from './i18n.js';
import { FOOD_LIMITS } from '../core/index.js';
import { actionBar, resultRow } from './form.js';
import { esc } from './home.js';
import { amountText } from './ration-view.js';

/** @typedef {import('../core/mixrules.js').FoodLimitValues} FoodLimitValues */
const isSet = (/** @type {number|undefined} */ x) => typeof x === 'number' && !Number.isNaN(x);
const num = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);

/** Grenzen in einer Zeile @param {FoodLimitValues} v */
export const limitText = (v) => [...(isSet(v.maxFmKg) ? [tr('{value}\u00a0kg FM', { value: num(Number(v.maxFmKg)) })] : []), ...(isSet(v.maxDmPercent) ? [tr('{percent}\u00a0% der TM', { percent: num(Number(v.maxDmPercent)) })] : []), ...(isSet(v.maxPercent) ? [tr('{percent}\u00a0% im Mischfutter', { percent: num(Number(v.maxPercent)) })] : [])].join(' · ') || tr('keine Grenze');

/** Karte in den Einstellungen */
export const renderFoodLimitsCard = () => `<section class="card">
      <h2>${tr('Höchstmengen je Futter')}</h2>
      <p class="muted small">${tr('Wie viel Biertreber, Raps oder Getreide eine Kuh höchstens bekommt, wenn die App Mengen vorschlägt.')}</p>
      <button class="secondary big" data-action="food-limits-open">${tr('Ansehen und ändern')}</button>
    </section>`;

/** @param {{rows:Record<string, FoodLimitValues>}} draft @param {string[]} problems */
export function renderFoodLimits(draft, problems) {
  const row = (/** @type {import('../core/mixrules.js').FoodLimit} */ l) => {
    const v = draft.rows[l.id];
    const changed = limitText(v) !== limitText(l);
    const field = (/** @type {keyof FoodLimitValues} */ key, /** @type {string} */ label) => `<label class="input"><span class="label">${label}</span><input data-bind="rows.${l.id}.${key}" data-type="number" data-rerender type="text" inputmode="decimal" value="${isSet(v[key]) ? amountText(v[key]) : ''}" placeholder="–" aria-label="${esc(trMessage(l.name))}: ${label}"></label>`;
    return resultRow(trMessage(l.name), `${limitText(v)}${changed ? ` · ${tr('geändert')}` : ''}`, `<div class="limit-row even">${field('maxFmKg', tr('kg FM am Tag'))}${field('maxDmPercent', tr('% der TM'))}${field('maxPercent', tr('% im Mischfutter'))}</div>
        <p class="muted small">${l.source ? tr('Vorgabe: {value} ({value2})', { value: limitText(l), value2: esc(trMessage(l.source)) }) : tr('Keine Vorgabe, weil keine gute Quelle gefunden wurde.')}</p>
        ${changed ? `<button class="secondary" data-action="food-limit-reset" data-id="${l.id}">${tr('Auf Vorgabe zurücksetzen')}</button>` : ''}`, `food-limit-${l.id}`);
  };
  const known = FOOD_LIMITS.filter((l) => l.source), open = FOOD_LIMITS.filter((l) => !l.source);
  const anyChanged = FOOD_LIMITS.some((l) => limitText(draft.rows[l.id]) !== limitText(l));
  return `<section class="card form"><h2>${tr('Höchstmengen je Futter')}</h2>
      ${problems.length ? `<div class="message">${problems.map((x) => esc(x.split(': ').map(trMessage).join(': '))).join('<br>')}</div>` : ''}
      <p class="muted small">${tr('Für Milchkühe, je Kuh und Tag. Tippe ein Futter an, um es zu ändern. Ein leeres Feld heißt: keine Grenze.')}</p>
      ${known.map(row).join('')}
      <h3>${tr('Ohne Vorgabe')}</h3>
      <p class="muted small">${tr('Hier fehlt eine gute Quelle. Trage bei Bedarf einen eigenen Wert ein.')}</p>
      ${open.map(row).join('')}
      <p class="muted small help-text">${tr('Gilt bei „Vorschlag für die Mengen“, „Mischfutter empfehlen“ und „Futter ersetzen oder prüfen“, auf allen Geräten. Alles Futter zählt zusammen, auch Bestandteile im Mischfutter, wenn dessen Zusammensetzung eingetragen ist. Liegt die Ration schon darüber, schlägt die App nichts davon zusätzlich vor. Die Zahlen sind Erfahrungswerte aus der Beratung, keine Gesetze, und die Quellen weichen voneinander ab. Grenzen nur für eine Gruppe oder ein bestimmtes Futtermittel legst du in der Ration unter „Bewertung“ fest.')}</p>
      ${anyChanged ? `<button class="secondary" data-action="food-limits-defaults">${tr('Alle auf Vorgabe zurücksetzen')}</button>` : ''}
      ${actionBar({ ok: tr('Speichern'), okAction: 'food-limits-save', cancel: tr('Abbrechen') })}</section>`;
}
