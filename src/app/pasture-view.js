// Weide: Angaben je Gruppe, Wirkung auf die Mischration und Hinweis vor dem Beladen. Nur Darstellung; rechnet der Kern (pasture.js).

import { MAIN_CATEGORIES, pastureFactorSum, itemFeedType } from '../core/index.js';
import { actionBar, pageActions } from './form.js';
import { formatPercent } from './format.js';
import { esc } from './home.js';
import { tr, trMessage } from './i18n.js';

export const QUALITY_LABELS = { low: 'wenig', medium: 'mittel', high: 'viel' };
const FEED_TYPE_LABELS = /** @type {Record<string, string>} */ (Object.fromEntries(MAIN_CATEGORIES.map((m) => [m.feedType, m.name])));
const EFFECT_LABELS = { off: 'gar nicht', get even() { return tr('gleichmäßig kürzen'); }, get feeds() { return tr('je Futtermittel kürzen'); }, get between() { return tr('zwischen zwei Rationen'); } };

const num = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');
const n1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const n2 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const options = (/** @type {Record<string,string>} */ labels, /** @type {string} */ current) => Object.entries(labels).map(([k, l]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(l)}</option>`).join('');

/** Weide je Gruppe @param {any[]} pasture @param {any} master @param {boolean} [removable] */
export function pastureRows(pasture, master, removable = false) {
  return pasture.map((p, i) => `<div class="extra-row">
      <div class="seq-head"><strong>${esc(master.feedGroup[p.groupId]?.name ?? tr('Gruppe'))}</strong>
        ${removable ? `<button class="icon" data-action="ration-remove-pasture" data-index="${i}" aria-label="${tr('Weide entfernen')}">✕</button>` : ''}</div>
      <div class="two">
        <label class="input"><span class="label">${tr('Weidezeit h/Tag')}</span><input data-bind="pasture.${i}.hoursPerDay" data-type="number" type="text" inputmode="decimal" value="${num(p.hoursPerDay)}"></label>
        <label class="input"><span class="label">${tr('Aufwuchs')}</span><select data-bind="pasture.${i}.quality">${options(QUALITY_LABELS, p.quality)}</select></label>
      </div>
      <label class="input"><span class="label">${tr('Geschätzte Aufnahme in kg TM je Tier und Tag')}</span><input data-bind="pasture.${i}.dmKgPerAnimal" data-type="number" type="text" inputmode="decimal" value="${num(p.dmKgPerAnimal)}"></label>
    </div>`).join('');
}

/** Wirkung der Weide auf die Mischration @param {any} draft Ration @param {any} master */
export function renderPastureEffect(draft, master) {
  if (!draft.pasture?.length) return '';
  const e = draft.pastureEffect ?? { mode: 'off' };
  const name = (/** @type {any} */ i) => (i.kind === 'category' ? tr('{name} (frei)', { name: master.feedCategory[i.categoryId]?.name ?? tr('Kategorie') }) : master.feed[i.feedId]?.name ?? '?');
  const items = draft.items.filter((/** @type {any} */ i) => (i.kind === 'category' ? i.categoryId : i.feedId));
  const type = (/** @type {any} */ i) => itemFeedType(i, master.feed);
  const body = {
    off: () => `<p class="muted small">${tr('Die Mischung bleibt, wie sie ist. Die Weide steht nur in der Auswertung.')}</p>`,
    even: () => `<label class="input"><span class="label">${tr('1 kg TM Weide ersetzt')}</span>
          <span class="with-unit"><input data-bind="pastureEffect.perKg" data-type="number" type="text" inputmode="decimal" value="${num(e.perKg ?? 1)}"> ${tr('kg TM Mischung')}</span></label>
        <p class="muted small">${tr('Die Verhältnisse bleiben gleich.')} ${items.some((/** @type {any} */ i) => type(i) === 'mineral') ? tr('Mineralfutter behält seine Menge.') : tr('Mineralfutter soll seine Menge behalten? Dann unter Stammdaten beim Futtermittel die Kategorie „Mineralfutter, Zusatz“ wählen, sonst wird es mitgekürzt.')}</p>`,
    feeds: () => {
      const sum = pastureFactorSum({ ...draft, items });
      const unknown = items.filter((/** @type {any} */ i) => !type(i)).map(name);
      return `<span class="label">${tr('1 kg TM Weide ersetzt so viel kg TM')}</span>
        ${items.map((/** @type {any} */ i) => `<label class="factor-row"><span>${esc(name(i))}${type(i) ? `<small>${esc(FEED_TYPE_LABELS[type(i) ?? ''])}</small>` : ''}</span>
          <input data-bind="pastureEffect.factors.${esc(i.id)}" data-type="number" data-rerender type="text" inputmode="decimal" value="${num(e.factors?.[i.id])}" placeholder="0"></label>`).join('')}
        <p><strong>${tr('Zusammen {value} kg TM', { value: n2(Number.isFinite(sum) ? sum : 0) })}</strong> ${tr('je kg TM Weide')}</p>
        <button class="secondary" data-action="pasture-suggest">${tr('Empfohlene Werte eintragen')}</button>
        ${unknown.length ? `<p class="muted small">${tr('Ohne Hauptkategorie, deshalb ohne Empfehlung: {list}. Die Kategorie wählst du unter Stammdaten beim Futtermittel.', { list: esc(unknown.join(', ')) })}</p>` : ''}
        <p class="muted small help-text">${tr('Empfohlen sind 0,8 für Grassilage und 0,2 für Eiweißkraftfutter, alles andere 0. Mehrere Futtermittel einer Art teilen sich den Wert. Weidegras enthält mehr Eiweiß als Grassilage, deshalb wird vor allem Eiweißkraftfutter überflüssig. Die Werte sind so gewählt, dass Energie und nutzbares Eiweiß ungefähr gleich bleiben; ein Versuch hat sie so nicht gemessen. Prüfe sie am Milchharnstoff, an der Milchmenge und an den Futterresten.')}</p>`;
    },
    between: () => `<label class="input"><span class="label">${tr('Volle Weide heißt')}</span>
          <span class="with-unit"><input data-bind="pastureEffect.fullDmKg" data-type="number" type="text" inputmode="decimal" value="${num(e.fullDmKg)}"> ${tr('kg TM je Tier')}</span></label>
        <p class="muted small">${e.full?.items?.length ? tr('Ration bei voller Weide: {name}.', { name: esc(e.full.items.map(name).join(', ')) }) : tr('Die Ration oben gilt ohne Weide. Trag dazu die Ration bei voller Weide ein.')} ${tr('Bei weniger Weide rechnet die App dazwischen, z. B. bei der halben Aufnahme genau in der Mitte.')}</p>
        <button class="secondary" data-action="pasture-full">${e.full?.items?.length ? tr('Ration bei voller Weide ändern') : tr('Ration bei voller Weide eintragen')}</button>`,
  }[/** @type {'off'|'even'|'feeds'|'between'} */ (e.mode)];
  return `<div class="extra-row"><label class="input"><span class="label">${tr('Weide ändert die Mischration')}</span><select data-pasture-mode>${options(EFFECT_LABELS, e.mode)}</select></label>
      ${body?.() ?? ''}</div>`;
}

/** „Weide 6 kg TM je Tier: Mischung 18,2 → 12,2 kg TM (−33 %)“ @param {any} a pastureApplied */
export function pastureText(a) {
  const cut = 1 - a.afterDmKg / a.beforeDmKg;
  return tr('Weide {kg} kg TM je Tier: Mischung {before} → {after} kg TM ({percent})', { kg: n1(a.dmKg), before: n1(a.beforeDmKg), after: n1(a.afterDmKg), percent: `${cut >= 0 ? '−' : '+'}${formatPercent(Math.abs(cut)).replace(' ', '\u00a0')}` });
}

/**
 * Hinweis, wie die Weide die Mischung geändert hat
 * @param {any} a pastureApplied aus dem Kern @param {string} [rationId] mit „Weide ändern“
 */
export function renderPastureNote(a, rationId) {
  const edit = rationId ? ` <button class="link small" data-action="pasture-edit" data-id="${esc(rationId)}">${tr('Weide ändern')}</button>` : '';
  if (!a) return edit ? `<p class="muted small">${tr('Weide ist eingetragen und ändert die Mischung nicht.')}${edit}</p>` : '';
  if (a.failed) return `<div class="message small">${tr('Die Weide lässt sich nicht einrechnen, die Ration gilt ohne Kürzung. Bitte die Angaben zur Weide in der Ration prüfen.')}${edit}</div>`;
  if (!(a.dmKg > 0)) return edit ? `<p class="muted small">${tr('Weide ist eingetragen.')}${edit}</p>` : '';
  const half = a.afterDmKg < a.beforeDmKg * 0.5;
  return `<div class="message small pasture-note"><strong>${esc(pastureText(a))}</strong>${half ? `<br>${tr('Mehr als die Hälfte der Stallration entfällt. Bitte langsam anweiden und Kraftfutter und Struktur prüfen.')}` : ''}${edit ? `<br>${edit}` : ''}</div>`;
}

/** Weide einer Ration schnell ändern, z. B. bei anderer Weidezeit @param {{pasture:any[]}} draft @param {{rationName:string, master:any, applied:any, problems:string[]}} info */
export function renderPastureForm(draft, info) {
  return `<section class="card">
      <h2>${tr('Weide')}</h2>
      <p class="muted">${tr('Ration: {name}', { name: esc(info.rationName) })}</p>
      ${info.problems.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <div class="form">${pastureRows(draft.pasture, info.master)}</div>
      <div id="pasture-result">${renderPastureNote(info.applied)}</div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'pasture-save', cancel: tr('Abbrechen') })}
      ${pageActions({ main: [{ label: tr('Weide beenden'), action: 'pasture-stop' }] })}
      <p class="muted small help-text">${tr('Gilt ab dem Speichern für die nächste Beladung. „Weide beenden“ entfernt die Angabe, die Einstellung zur Mischration bleibt für die nächste Weidezeit erhalten.')}</p>
    </section>`;
}
