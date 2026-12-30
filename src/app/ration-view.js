// Rationen: Liste und Editor. Nur Darstellung. Eingaben werden über data-bind in den Entwurf geschrieben
// (siehe main.js), Prüfen und Rechnen übernimmt der Kern.

import { trMessage, tr } from './i18n.js';
import { applyPasture, transitionState, entryAnimalCount, canCompensateAt, activeEntities, feedingTargets, inLoadOrder, rationStatus, feedsInCategory, sortedCategories, rationGroupIds, rationCoGroups, coGroupFmForGroup } from '../core/index.js';
import { formatKg } from './format.js';
import { esc } from './home.js';
import { formatTarget } from './format.js';
import { renderRationExtras } from './supplement-view.js';
import { actionBar, moreFields, pageActions } from './form.js';
import { categoryOptions } from './masterdata-view.js';
import { transitionText } from './transition-view.js';
import { renderPastureNote } from './pasture-view.js';

/** @typedef {import('../core/types.js').Ration} Ration */
/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Mengenbezüge in der Oberfläche */
export const AMOUNT_UNITS = /** @type {const} */ ([
  { key: 'fm-group', get label() { return tr('kg FM Gruppe'); }, basis: 'fm', per: 'group' },
  { key: 'dm-group', get label() { return tr('kg TM Gruppe'); }, basis: 'dm', per: 'group' },
  { key: 'fm-animal', get label() { return tr('kg FM je Tier'); }, basis: 'fm', per: 'animal' },
  { key: 'dm-animal', get label() { return tr('kg TM je Tier'); }, basis: 'dm', per: 'animal' },
  { key: 'fm-mix1000', get label() { return tr('kg FM je 1000 kg Mischung'); }, basis: 'fm', per: 'mix1000' },
]);

/** @param {{basis:string, per:string}} amount */
export const unitKey = (amount) => `${amount.basis}-${amount.per}`;

const STATUS_TEXT = { active: 'gilt heute', get future() { return tr('ab'); }, get past() { return tr('abgelöst'); }, get archived() { return tr('archiviert'); } };

const dateText = (iso) => (iso ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)) : '');

/** Zahl für ein Eingabefeld @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');

/** Menge wie im Eingabefeld @param {number|undefined} x */
export const amountText = (x) => num(x);

/** @param {string[]} problems */
export const problemList = (problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : '');

// ---------- Liste ----------

/** @param {MasterData} master @param {string} today @param {(r:Ration) => string} [dmPerAnimal] kg TM je Tier als Text vor der Zahl der Futtermittel (nur am PC) */
export function renderRationList(master, today, dmPerAnimal) {
  const rations = Object.values(master.ration);
  // Gruppen mit eigener Ration zuerst, nur mitgefütterte danach
  const own = (/** @type {any} */ g) => rations.some((r) => r.groupId === g.id && !r.archived);
  const groups = activeEntities(master.feedGroup).sort((a, b) => Number(own(b)) - Number(own(a)));
  const sections = groups.map((g) => {
    const list = rations
      .filter((r) => r.groupId === g.id && !r.archived)
      .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
    const rows = list.map((r) => {
      const status = rationStatus(master.ration, r, today);
      const t = transitionState(master.ration, r, today);
      const statusText = status === 'future' ? tr('ab {date}', { date: dateText(r.validFrom) }) : `${STATUS_TEXT[status]} · ${tr('seit {date}{value}', { date: dateText(r.validFrom), value: t ? ` · ${transitionText(t)}` : '' })}`;
      const co = rationCoGroups(r).map((c) => master.feedGroup[c.groupId]?.name ?? '?');
      return `<button class="list-row ${status === 'past' ? 'faded' : ''}" data-action="edit-ration" data-id="${esc(r.id)}">
        <span>${esc(r.name)}<br><span class="muted small">${esc(statusText)}${co.length ? ` · ${tr('mit {list}', { list: esc(co.join(', ')) })}` : ''}</span></span>
        <span class="num">${dmPerAnimal?.(r) ?? ''}${(r).mode === 'bales' ? `${tr('Ballen{count}', { count: (/** @type {any} */ (r).baleFeeds ?? []).length ? ` · ${(/** @type {any} */ (r).baleFeeds).length}` : '' })}` : tr('{count} Futter', { count: r.items.length })}</span></button>`;
    });
    // Nur mitgefüttert: kein eigener Eintrag, nur der Hinweis, in welcher Ration die Gruppe steckt
    const coIn = rations.filter((r) => !r.archived && r.groupId !== g.id && rationGroupIds(r).includes(g.id) && rationStatus(master.ration, r, today) !== 'past')
      .map((r) => `<button class="list-row" data-action="edit-ration" data-id="${esc(r.id)}"><span class="muted">${tr('mitgefüttert bei {name}', { name: esc(master.feedGroup[r.groupId ?? '']?.name ?? '?') })} · ${esc(r.name)}</span><span class="num muted">›</span></button>`);
    const empty = coIn.length ? '' : `<p class="muted">${tr('Noch keine Ration.')}</p>`;
    return `<div class="ration-group"><div class="group-head"><h3>${esc(g.name)}</h3><button class="secondary" data-action="new-ration" data-group="${esc(g.id)}" aria-label="${tr('Neue Ration für {name}', { name: esc(g.name) })}">${tr('＋ Neue Ration')}</button></div>
      <div class="list">${rows.join('')}${coIn.join('')}${rows.length ? '' : empty}</div></div>`;
  });
  return `
    <section class="card">
      <h2>${tr('Rationen')}</h2>
      ${groups.length ? `<div class="ration-groups">${sections.join('')}</div>` : `<p class="muted">${tr('Lege zuerst eine Gruppe an.')}</p><button class="primary" data-action="open-view" data-view="groups">${tr('Gruppen')}</button>`}
      <p class="muted small help-text">${tr('Je Gruppe gilt an einem Tag die Ration mit dem spätesten „Gültig ab“ bis zu diesem Tag. Eine neue Ration löst die bisherige also ab ihrem Startdatum ab. Eine Ration ist entweder eine Mischration (Beladung am Mischwagen) oder „Ballen frei“ (Vorlage nach Bedarf).')}</p>
    </section>`;
}

// ---------- Editor ----------

/**
 * Mitgefütterte Gruppen: Menge der Mischung in kg FM je Tag für die Gruppe; gespeichert wird kg TM je Tier.
 * @param {Ration} draft @param {{id:string, name:string, animalCount:number}[]} groups @param {MasterData} master
 */
export function renderCoGroupFields(draft, groups, master) {
  const co = rationCoGroups(draft);
  const rows = groups.filter((g) => g.id !== draft.groupId).map((g) => {
    const c = /** @type {any} */ (co.find((x) => x.groupId === g.id));
    if (!c) return `<div class="cogroup"><label class="check"><input type="checkbox" data-ration-group="${esc(g.id)}"> ${esc(g.name)}</label></div>`;
    const animals = c.referenceAnimalCount ?? g.animalCount;
    let fm = c.inputFmKg;
    if (fm === undefined && c.dmKgPerAnimal > 0 && animals > 0) { try { fm = coGroupFmForGroup(draft, master.feed, { dmKgPerAnimal: c.dmKgPerAnimal, animalCount: animals }); } catch { fm = undefined; } }
    const perAnimal = c.inputFmKg !== undefined && animals > 0 ? c.inputFmKg / animals : fm !== undefined && animals > 0 ? fm / animals : undefined;
    return `<div class="cogroup on">
      <label class="check"><input type="checkbox" data-ration-group="${esc(g.id)}" checked> ${esc(g.name)}</label>
      <div class="two">
        <label class="input"><span class="label">${tr('kg FM Mischung je Tag')}</span>
          <input data-cg="${esc(g.id)}:inputFmKg" type="text" inputmode="decimal" value="${fm === undefined ? '' : num(Math.round(fm * 10) / 10)}"></label>
        <label class="input"><span class="label">${tr('für Tiere')}</span>
          <input data-cg="${esc(g.id)}:referenceAnimalCount" type="text" inputmode="numeric" value="${num(animals)}"></label>
      </div>
      <p class="muted small" id="cg-hint-${esc(g.id)}">${perAnimal === undefined ? tr('Menge für die ganze Gruppe eingeben.') : tr('≈ {kg} FM je Tier und Tag', { kg: formatKg(perAnimal) })}</p>
      <label class="check"><input type="checkbox" data-cg-alone="${esc(g.id)}" ${c.canFeedAlone ? 'checked' : ''}> ${tr('auch allein füttern (eigene Beladung nur für {name})', { name: esc(g.name) })}</label>
      <label class="input"><span class="label">${tr('Restfutter-Zuschlag')}</span>
        <span class="with-unit"><input data-cg="${esc(g.id)}:refusalAllowance" type="text" inputmode="decimal" value="${num((c.refusalAllowance ?? 0) * 100)}"> %</span></label>
      <label class="check small"><input type="checkbox" data-cg-adjust="${esc(g.id)}" ${c.adjustAllowance ? 'checked' : ''}> ${tr('nach Resten anpassen')}</label>
    </div>`;
  }).join('');
  return `<div class="field cogroups"><span class="label">${tr('Mitgefütterte Gruppen')}</span>${rows}
    <p class="muted small help-text">${tr('Diese Gruppen bekommen einen Teil derselben Mischung. Gespeichert wird je Tier in TM; ändert sich der TS-Gehalt, passt sich die FM-Menge an. Beim Start lassen sie sich mitfüttern, jede mit eigener Tierzahl und eigenem Restfutter. Der Zuschlag hier ist das Ziel; beim Start gilt der zuletzt gefütterte, außer er wird nach Resten angepasst.')}</p></div>`;
}

/** Art der Ration: Mischration oder Ballen frei @param {Ration} draft */
export function rationModeSwitch(draft) {
  const bales = /** @type {any} */ (draft).mode === 'bales';
  return `<div class="segmented">
      <button data-action="ration-mode" data-value="mix" class="${bales ? '' : 'on'}">${tr('Mischration')}</button>
      <button data-action="ration-mode" data-value="bales" class="${bales ? 'on' : ''}">${tr('Ballen frei')}</button></div>`;
}

/** Übergang aus der bisherigen Ration @param {any} draft @param {string} [from] Name der vorherigen Mischration */
function rationTransitionField(draft, from) {
  if (draft.mode === 'bales') return '';
  return `<label class="input"><span class="label">${tr('Übergang über')}</span>
          <span class="with-unit"><input data-bind="transitionDays" data-type="number" type="text" inputmode="numeric" value="${num(draft.transitionDays)}" placeholder="0"> ${tr('Tage')}</span></label>
        <p class="muted small">${from ? `Mischt die ersten Tage aus „${esc(from)}“ und der neuen Ration, z. B. bei 4 Tagen 20, 40, 60 und 80\u00a0% neu. 0 = sofort umstellen.` : tr('Ohne bisherige Mischration für diese Gruppe gilt die neue sofort.')}</p>`;
}

/** Name, Gruppe und Start @param {Ration} draft @param {MasterData} master @param {string} [transitionFrom] Name der vorherigen Mischration */
export function rationBaseFields(draft, master, transitionFrom) {
  const groups = activeEntities(master.feedGroup);
  return `        <label class="input"><span class="label">${tr('Name')}</span>
          <input data-bind="name" type="text" value="${esc(draft.name ?? '')}" autocomplete="off"></label>
        <div class="two">
          <label class="input"><span class="label">${tr('Gruppe')}</span>
            <select data-bind="groupId" data-rerender>${groups.map((g) => `<option value="${esc(g.id)}" ${g.id === draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
          <label class="input"><span class="label">${tr('Gültig ab')}</span>
            <input data-bind="validFrom" type="date" value="${esc(draft.validFrom ?? '')}"></label>
        </div>
        ${rationTransitionField(draft, transitionFrom)}`;
}

/** Restfutter-Zuschlag und Stunden je Fütterung @param {Ration} draft */
export function rationDurationFields(draft) {
  return `        <div class="two">
          <label class="input"><span class="label">${tr('Restfutter-Zuschlag')}</span>
            <span class="with-unit"><input data-bind="refusalAllowance" data-type="percent" type="text" inputmode="decimal" value="${num(draft.refusalAllowance * 100)}"> %</span></label>
          <label class="input"><span class="label">${tr('Fütterung für')}</span>
            <span class="with-unit"><input data-bind="defaultIntervalHours" data-type="number" type="text" inputmode="decimal" value="${num(draft.defaultIntervalHours ?? 24)}"> h</span></label>
        </div>
        <label class="check small"><input type="checkbox" data-bind="adjustAllowance" data-type="check" data-rerender ${draft.adjustAllowance ? 'checked' : ''}> ${tr('Zuschlag nach Resten anpassen')}</label>
        ${draft.adjustAllowance ? `<p class="muted small">${tr('Der Zuschlag oben ist das Ziel. Beim Start passt die App ihn an die Reste der letzten Fütterungen an; die Ration ändert sich nicht.')}</p>` : ''}`;
}

/**
 * Positionen mit Menge und Bezug, darüber die Tierzahl, auf die sich Mengen „Gruppe“ beziehen.
 * @param {Ration} draft @param {MasterData} master @param {number} [entryAnimals] beim Bearbeiten eingegebene Tierzahl
 * @param {(item:any, i:number, full:string) => string} [wrap] Kurzform einer Position am Handy
 */
export function rationItemFields(draft, master, entryAnimals, wrap = (_item, _i, full) => full) {
  const feeds = activeEntities(master.feed, { includeArchived: true }).filter((f) => !f.archived || draft.items.some((i) => i.kind === 'feed' && i.feedId === f.id));
  const animals = entryAnimals ?? entryAnimalCount(draft, master.feedGroup[draft.groupId]?.animalCount);
  const items = draft.items.map((item, i) => {
    if (item.kind === 'category') return wrap(item, i, renderCategoryItem(item, i, master, animals));
    if (item.kind !== 'feed') {
      return `<div class="item-row static"><span>${tr('Ration als Baustein')}</span><span class="muted small">${tr('Bearbeitung folgt')}</span></div>`;
    }
    const refNote = item.amount.per === 'group' && item.amount.referenceAnimalCount !== animals ? `<span class="muted small ref">${tr('bezogen auf {count} Tiere', { count: item.amount.referenceAnimalCount ?? '?' })}</span>` : '';
    return wrap(item, i, `<div class="item-row">
        <select data-bind="items.${i}.feedId" data-rerender aria-label="${tr('Futtermittel')}">
          <option value="">${tr('Futtermittel wählen …')}</option>
          <optgroup label="Futtermittel">${feeds.filter((f) => !f.storageId && !f.restGroupId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>
          ${feeds.some((f) => f.restGroupId) ? `<optgroup label="Restbeladung (Rest einer anderen Mischung)">${feeds.filter((f) => f.restGroupId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>` : ''}
          ${feeds.some((f) => f.storageId) ? `<optgroup label="Silos (Mischung nach eingelagerter Menge)">${feeds.filter((f) => f.storageId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>` : ''}
        </select>
        <button class="icon" data-action="ration-remove-item" data-index="${i}" aria-label="${tr('Position entfernen')}">✕</button>
        <input data-bind="items.${i}.amount.value" data-type="number" type="text" inputmode="decimal" value="${num(item.amount.value)}" placeholder="0" aria-label="${tr('Menge')}">
        <select data-unit="${i}" aria-label="${tr('Bezug')}">
          ${AMOUNT_UNITS.map((u) => `<option value="${u.key}" ${u.key === unitKey(item.amount) ? 'selected' : ''}>${u.label}</option>`).join('')}
        </select>
        ${refNote}
      </div>`);
  });
  return `      <label class="entry-animals"><span>${tr('Tierzahl zum Umrechnen')}<small>${tr('Die Menge je Tier bleibt gleich.')}</small></span>
        <input data-entry-animals type="text" inputmode="numeric" value="${num(animals)}"></label>
      <div class="items">${items.join('') || `<p class="muted">${tr('Noch keine Futtermittel in der Ration.')}</p>`}</div>
      ${feeds.length ? `<div class="row"><button class="secondary" data-action="ration-add-item">${tr('+ Futtermittel')}</button>
        <button class="secondary" data-action="ration-add-category">${tr('+ Kategorie')}</button></div>`
        : `<p class="muted small">${tr('Lege zuerst unter Stammdaten Futtermittel an.')}</p>`}`;
}

/** Griff zum Ziehen eines Beladeschritts (step-drag.js); zum Bedienen ohne Ziehen gibt es die Pfeile @param {number} i */
export const dragGrip = (i) => `<span class="drag-grip" data-drag-step="${i}" aria-hidden="true">≡</span>`;

/** Beladereihenfolge mit Anweisungen und Zeiten @param {Ration} draft @param {MasterData} master @param {(step:any, i:number, full:string, name:string) => string} [wrap] Kurzform eines Schritts am Handy */
export function rationSequenceFields(draft, master, wrap = (_step, _i, full) => full) {
  const loadCount = new Map();
  for (const s of draft.sequence.steps) if (s.kind === 'load') loadCount.set(s.itemId, (loadCount.get(s.itemId) ?? 0) + 1);
  const itemLabel = (itemId) => {
    const item = draft.items.find((x) => x.id === itemId);
    if (!item) return '?';
    if (item.kind === 'feed') return master.feed[item.feedId]?.name ?? tr('Futtermittel wählen');
    if (item.kind === 'category') return tr('{name} (frei)', { name: master.feedCategory[item.categoryId]?.name ?? tr('Kategorie wählen') });
    return tr('Baustein');
  };

  const last = draft.sequence.steps.length - 1;
  const steps = draft.sequence.steps.map((step, i) => {
    const tools = `<span class="step-tools">
        <button class="icon" data-action="ration-move-step" data-index="${i}" data-delta="-1" ${i === 0 ? 'disabled' : ''} aria-label="${tr('nach oben')}">↑</button>
        <button class="icon" data-action="ration-move-step" data-index="${i}" data-delta="1" ${i === last ? 'disabled' : ''} aria-label="${tr('nach unten')}">↓</button>
        ${step.kind === 'load' && loadCount.get(step.itemId) === 1 ? '' : `<button class="icon" data-action="ration-remove-step" data-index="${i}" aria-label="${tr('Schritt entfernen')}">✕</button>`}
      </span>`;
    let body = '';
    if (step.kind === 'load') {
      const split = loadCount.get(step.itemId) > 1;
      const q = step.quantity;
      const type = q.type === 'fixed' ? (q.fmKg === undefined ? 'whole' : 'fixed') : q.type;
      const qty = !split
        ? `<span class="muted">${tr('ganze Menge')}</span>`
        : `<select data-qty="${i}" aria-label="${tr('Menge des Schritts')}">
            <option value="range" ${type === 'range' ? 'selected' : ''}>${tr('Bereich')}</option>
            <option value="fixed" ${type === 'fixed' ? 'selected' : ''}>${tr('feste Menge')}</option>
            <option value="remainder" ${type === 'remainder' ? 'selected' : ''}>${tr('Rest')}</option>
          </select>
          ${type === 'range' ? `<input data-bind="sequence.steps.${i}.quantity.minFmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).minFmKg)}" placeholder="${tr('von')}" aria-label="${tr('von kg FM')}">
            <span>–</span><input data-bind="sequence.steps.${i}.quantity.maxFmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).maxFmKg)}" placeholder="${tr('bis')}" aria-label="${tr('bis kg FM')}"><span>${tr('kg FM')}</span>` : ''}
          ${type === 'fixed' ? `<input data-bind="sequence.steps.${i}.quantity.fmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).fmKg)}" placeholder="0" aria-label="${tr('kg FM')}"><span>${tr('kg FM')}</span>` : ''}`;
      const comp = canCompensateAt(draft, step.id);
      const splitButton = `<button class="link small" data-action="ration-split-step" data-index="${i}">${tr('aufteilen')}</button>`;
      body = split ? `<div class="step-main"><span></span>${splitButton}</div><div class="step-qty">${qty}</div>` : `<div class="step-main">${qty}${splitButton}</div>
        
        ${comp || /** @type {any} */ (step).compensate ? `<label class="check small"><input type="checkbox" data-bind="sequence.steps.${i}.compensate" data-type="check" ${(step).compensate ? 'checked' : ''}> ${tr('Fehlbeladung ausgleichen')}</label>` : ''}`;
    } else if (step.kind === 'instruction') {
      body = `<input data-bind="sequence.steps.${i}.text" type="text" value="${esc(step.text ?? '')}" placeholder="${tr('z. B. Schnecke an')}" aria-label="${tr('Anweisung')}">`;
    } else {
      body = `<div class="step-qty"><input data-bind="sequence.steps.${i}.label" type="text" value="${esc(step.label ?? '')}" placeholder="${tr('Nachmischen')}" aria-label="${tr('Bezeichnung')}">
        <input data-bind="sequence.steps.${i}.targetSeconds" data-type="minutes" type="text" inputmode="decimal" value="${num(step.targetSeconds === undefined ? undefined : step.targetSeconds / 60)}" placeholder="${tr('Min.')}" aria-label="${tr('Dauer in Minuten')}" class="short"><span>${tr('Min.')}</span></div>`;
    }
    const kind = step.kind === 'load' ? '' : step.kind === 'instruction' ? tr('Anweisung') : tr('Zeit');
    return wrap(step, i, `<li class="seq-step"><div class="seq-head">${last > 0 ? dragGrip(i) : ''}<span class="seq-name"><span class="seq-no">${i + 1}${kind ? ` · ${kind}` : ''}</span>${step.kind === 'load' ? ` <strong>${esc(itemLabel(step.itemId))}</strong>` : ''}</span>${tools}</div>${body}</li>`, step.kind === 'load' ? itemLabel(step.itemId) : '');
  });
  return `      <ol class="sequence">${steps.join('')}</ol>
      <div class="row">
        <button class="secondary" data-action="ration-add-step" data-kind="instruction">${tr('+ Anweisung')}</button>
        <button class="secondary" data-action="ration-add-step" data-kind="timer">${tr('+ Zeit')}</button>
      </div>
      <p class="muted small help-text">${tr('„Aufteilen“ lädt ein Futtermittel in mehreren Schritten, z. B. erst 500–700 kg, später den Rest. „Fehlbeladung ausgleichen“: Liegt dieser Schritt außerhalb der Toleranz, bietet die App an, die folgenden Futtermittel im gleichen Verhältnis anzupassen (nur bei fester Menge, nicht beim letzten Ladeschritt).')}</p>`;
}

/** Mitgefütterte Gruppen und ausgeschlossene Chargen, eingeklappt @param {Ration} draft @param {MasterData} master @param {any[]} batches */
export function rationMoreFields(draft, master, batches) {
  const groups = activeEntities(master.feedGroup);
  const co = /** @type {any} */ (draft).mode !== 'bales' && groups.length > 1 ? renderCoGroupFields(draft, groups, master) : '';
  return rationMore(draft, `${co}${renderExclusions(draft, batches)}`);
}

/** Erlaubte Ballen @param {Ration} draft @param {MasterData} master */
export const rationBaleFields = (draft, master) => renderBaleFeeds(/** @type {any} */ (draft).baleFeeds ?? [], master);

/**
 * @param {Ration} draft
 * @param {{isNew:boolean, problems:string[], master:MasterData, status?:string, batches?:any[], sourceHtml?:string, entryAnimals?:number, overviewHtml?:string}} info overviewHtml: Kennzahlen für die Spalte daneben (nur am PC), `sourceHtml`: beim Anlegen „Beginnen mit“ und der Weg zur Eingabehilfe
 */
export function renderRationForm(draft, info) {
  const { master } = info;
  const group = master.feedGroup[draft.groupId];

  const bales = /** @type {any} */ (draft).mode === 'bales';
  const head = `
    <section class="card ration-form">
      <h2>${info.isNew ? tr('Neue Ration') : esc(draft.name)}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${(draft).virtual ? `<p class="message small">${tr('Übernommen aus der früheren Einstellung „Ballen nach Bedarf“ der Gruppe. Mit dem Speichern wird daraus eine eigene Ration.')}</p>` : ''}
      ${problemList(info.problems)}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}`;
  const footer = `
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-ration', cancel: tr('Abbrechen') })}
      ${info.isNew || /** @type {any} */ (draft).virtual ? '' : rationPageActions(draft)}
    </section>`;
  if (bales) {
    return `${head}
      <div class="form">
${rationBaseFields(draft, master)}
      </div>
      <h3>${tr('Ballen für diese Gruppe')}</h3>
      ${rationBaleFields(draft, master)}
      ${rationMoreFields(draft, master, info.batches ?? [])}
      <p class="muted small help-text">${tr('Beim Vorlegen werden nur Ballen dieser Futtermittel bzw. Kategorien angeboten, ohne die ausgeschlossenen Chargen. Wie lange die Ballen reichen, ergibt sich aus der nächsten Vorlage.')}</p>
      ${footer}`;
  }
  // Ration bei voller Weide: nur Futtermittel und Reihenfolge, alles andere gilt aus der Ration
  if (info.fullPasture) {
    return `
    <section class="card ration-form">
      <h2>${tr('Ration bei voller Weide')}</h2>
      <p class="muted small">${tr('So soll die Mischung bei voller Weide aussehen, je Tier ohne das Weidegras. Vorbelegt ist die Ration ohne Weide. Futter, das ganz wegfällt, hier entfernen.')}</p>
      ${problemList(info.problems)}
      <h3>${tr('Futtermittel')}</h3>
${rationItemFields(draft, master, info.entryAnimals)}
      <h3>${tr('Beladereihenfolge')}</h3>
${rationSequenceFields(draft, master)}
      <h3>${group ? tr('Zielgewichte für {count} Tiere', { count: group.animalCount }) : tr('Zielgewichte')}</h3>
      <div id="ration-preview">${renderRationPreview(draft, master)}</div>
      ${actionBar({ ok: tr('Übernehmen'), okAction: 'save-ration', cancel: tr('Abbrechen') })}
    </section>`;
  }
  const targets = `
      <h3>${group ? tr('Zielgewichte für {count} Tiere', { count: group.animalCount }) : tr('Zielgewichte')}</h3>
      <p class="muted small">${tr('mit Restfutter-Zuschlag, für die eingestellten Stunden')}${(draft).transitionDays > 0 && info.transitionFrom ? tr(', nach dem Übergang') : ''}</p>
      <div id="ration-preview">${renderRationPreview(draft, master)}</div>
`;
  // PC: Eingaben links, Kennzahlen und Zielgewichte daneben; sie bleiben beim Blättern stehen
  const wide = info.overviewHtml !== undefined;
  return `
    <section class="card ration-form${wide ? ' ration-wide' : ''}">
      <h2>${info.isNew ? tr('Neue Ration') : esc(draft.name)}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${problemList(info.problems)}
      ${wide ? '<div class="ration-cols"><div>' : ''}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}
      <div class="form">
${rationBaseFields(draft, master, info.transitionFrom)}
${rationDurationFields(draft)}
      </div>

      <h3>${tr('Futtermittel')}</h3>
${rationItemFields(draft, master, info.entryAnimals)}

      <h3>${tr('Beladereihenfolge')}</h3>
${rationSequenceFields(draft, master)}
${wide ? '' : targets}${wide || info.nutritionHtml === undefined ? '' : `<div id="ration-nutrition">${info.nutritionHtml}</div>`}
      ${renderRationExtras(draft, master)}
      ${rationMoreFields(draft, master, info.batches ?? [])}
      ${wide ? `</div><aside><h3>${tr('Diese Ration')}</h3><div id="ration-overview">${info.overviewHtml}</div><div id="ration-nutrition">${info.nutritionHtml ?? ''}</div>${targets}</aside></div>` : ''}

      ${actionBar({ ok: tr('Speichern'), okAction: 'save-ration', cancel: tr('Abbrechen') })}
      ${info.isNew ? '' : rationPageActions(draft)}
    </section>`;
}

/** Kopieren sichtbar, Archivieren (rot, mit Rückfrage) unter „Weitere Aktionen“ @param {any} draft */
export function rationPageActions(draft) {
  return pageActions({
    main: [{ label: tr('Als neue Ration kopieren'), action: 'copy-ration' }],
    more: [draft.archived ? { label: tr('Wiederherstellen'), action: 'archive-ration', data: { value: 0 } } : { label: tr('Archivieren'), action: 'archive-ration', data: { value: 1 }, danger: true }],
  });
}

/** Teilen-Symbol: drei verbundene Punkte */
const SHARE_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8.2 10.7l7.6-4.4M8.2 13.3l7.6 4.4"/><g fill="currentColor" stroke="none"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/></g></svg>';

/** Kopfzeile der geöffneten Ration: als PDF teilen; nicht bei neuer Ration, „Ballen frei“ und voller Weide @param {any} view */
export function rationTopbarActions(view) {
  if (view?.kind !== 'ration' || !view.id || view.fullPasture || view.draft.virtual || view.draft.mode === 'bales') return '';
  return `<button class="topbar-icon" data-action="ration-pdf" aria-label="${tr('Als PDF teilen')}" title="${tr('Als PDF teilen')}">${SHARE_ICON}</button>`;
}

/** Seltenes der Ration: Mitfüttern und Chargen ausschließen; offen, wenn dort schon etwas steht @param {any} draft @param {string} inner */
function rationMore(draft, inner) {
  return moreFields(inner, { key: 'ration', open: !!(draft.coGroups?.length || draft.excludedBatchIds?.length) });
}

/**
 * Zielgewichte des Entwurfs für die aktuelle Tierzahl der Gruppe (24 h bzw. Standardabstand).
 * @param {Ration} draft @param {MasterData} master
 */
export function renderRationPreview(draft, master) {
  const group = master.feedGroup[draft.groupId];
  if (!group) return `<p class="muted">${tr('Gruppe wählen.')}</p>`;
  let t;
  const r = applyPasture(draft, master.feed);
  try {
    t = feedingTargets(r, master.feed, { animalCount: group.animalCount, refusalAllowance: draft.refusalAllowance, hours: draft.defaultIntervalHours ?? 24 });
  } catch {
    return `<p class="muted">${tr('Sobald alle Mengen eingetragen sind, stehen hier die Zielgewichte.')}</p>`;
  }
  if (!Number.isFinite(t.totalFmKg)) return `<p class="muted">${tr('Sobald alle Mengen eingetragen sind, stehen hier die Zielgewichte.')}</p>`;
  const name = (it) => (it.feedId ? master.feed[it.feedId]?.name : tr('{name} (frei)', { name: master.feedCategory[it.categoryId]?.name ?? tr('Kategorie') })) ?? '?';
  return `${renderPastureNote(r.pastureApplied)}<table class="targets">
      <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('FM')}</th><th class="num">${tr('TM')}</th></tr></thead>
      <tbody>${inLoadOrder(r, t.items).map((it) => `<tr><td>${esc(name(it))}</td><td class="num">${formatTarget(it.fmKg, 5)}</td><td class="num">${formatTarget(it.dmKg, 5)}</td></tr>`).join('')}
        <tr class="total"><td>${tr('Gesamt')}</td><td class="num">${formatTarget(t.totalFmKg, 5)}</td><td class="num">${formatTarget(t.totalDmKg, 5)}</td></tr>
      </tbody></table>`;
}

/**
 * Kategorie-Position: Kategorie, Ziel (ohne „je 1000 kg Mischung“), aktive Futtermittel mit optionalen Grenzen.
 * Grenzen haben denselben Bezug wie das Ziel.
 * @param {any} item @param {number} i @param {MasterData} master @param {number|undefined} animals Tierzahl zum Umrechnen
 */
function renderCategoryItem(item, i, master, animals) {
  const candidates = item.categoryId ? feedsInCategory(item.categoryId, master.feed, master.feedCategory) : [];
  // Aktive Futtermittel, die (inzwischen) nicht mehr in der Kategorie sind, bleiben sichtbar
  const extra = item.feeds.filter((f) => !candidates.some((c) => c.id === f.feedId)).map((f) => master.feed[f.feedId]).filter(Boolean);
  const unit = AMOUNT_UNITS.find((u) => u.key === unitKey(item.target))?.label ?? '';
  const limitInput = (feedId, kind, spec) => `<input data-limit="${i}:${esc(feedId)}:${kind}" type="text" inputmode="decimal" value="${num(spec?.value)}" placeholder="${kind === 'min' ? 'min.' : 'max.'}" aria-label="${kind === 'min' ? tr('Mindestmenge') : tr('Höchstmenge')}">`;
  const feedRows = [...candidates, ...extra].map((f) => {
    const active = item.feeds.find((x) => x.feedId === f.id);
    return `<div class="cat-feed ${active ? 'on' : ''}">
      <label class="check"><input type="checkbox" data-cat-feed="${i}:${esc(f.id)}" ${active ? 'checked' : ''}> ${esc(f.name)}</label>
      ${active ? `<span class="limits">${limitInput(f.id, 'min', active.min)}<span>–</span>${limitInput(f.id, 'max', active.max)}</span>` : ''}
    </div>`;
  }).join('');
  return `<div class="item-row category">
      <select data-bind="items.${i}.categoryId" data-rerender data-cat-select="${i}" aria-label="${tr('Kategorie')}">
        <option value="">${tr('Kategorie wählen …')}</option>
        ${categoryOptions(master.feedCategory, item.categoryId)}
      </select>
      <button class="icon" data-action="ration-remove-item" data-index="${i}" aria-label="${tr('Position entfernen')}">✕</button>
      <input data-bind="items.${i}.target.value" data-type="number" type="text" inputmode="decimal" value="${num(item.target.value)}" placeholder="${tr('Ziel')}" aria-label="${tr('Ziel')}">
      <select data-unit="${i}" aria-label="${tr('Bezug')}">
        ${AMOUNT_UNITS.filter((u) => u.per !== 'mix1000').map((u) => `<option value="${u.key}" ${u.key === unitKey(item.target) ? 'selected' : ''}>${u.label}</option>`).join('')}
      </select>
      ${item.target.per === 'group' && item.target.referenceAnimalCount !== animals ? `<span class="muted small ref">${tr('bezogen auf {count} Tiere', { count: item.target.referenceAnimalCount ?? '?' })}</span>` : ''}
      <div class="cat-feeds">
        <span class="label">${tr('Aktive Futtermittel')} · ${tr('Mindest- und Höchstmenge optional, in {value}', { value: esc(unit) })}</span>
        ${feedRows || `<p class="muted small">${tr('In dieser Kategorie gibt es noch keine Futtermittel. Ordne sie unter Stammdaten › Futtermittel zu.')}</p>`}
      </div>
      <span class="muted small cat-note">${tr('Geladen wird frei in beliebiger Mischung; bewertet wird in TM.')}</span>
    </div>`;
}

/**
 * Erlaubte Ballen einer Ballen-Ration: Futtermittel oder ganze Kategorien
 * @param {{feedId?:string, categoryId?:string}[]} list @param {MasterData} master
 */
function renderBaleFeeds(list, master) {
  const cats = sortedCategories(master.feedCategory);
  const feeds = activeEntities(master.feed).filter((f) => !/** @type {any} */ (f).storageId && !/** @type {any} */ (f).restGroupId);
  const rows = list.map((x, i) => `<div class="item-row">
      <select data-bale-feed="${i}" aria-label="${tr('Futtermittel oder Kategorie')}">
        <option value="">${tr('wählen …')}</option>
        ${cats.length ? `<optgroup label="Kategorie (alle Futtermittel darin)">${cats.map(({ category: c, path }) => `<option value="cat:${esc(c.id)}" ${x.categoryId === c.id ? 'selected' : ''}>${esc(path)}</option>`).join('')}</optgroup>` : ''}
        <optgroup label="Futtermittel">${feeds.map((f) => `<option value="feed:${esc(f.id)}" ${x.feedId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>
      </select>
      <button class="icon" data-action="ration-remove-bale-feed" data-index="${i}" aria-label="${tr('Eintrag entfernen')}">✕</button></div>`).join('');
  return `<div class="items">${rows || `<p class="muted small">${tr('Keine Einschränkung: alle Ballen werden angeboten.')}</p>`}</div>
    <button class="secondary" data-action="ration-add-bale-feed">${tr('+ Futtermittel oder Kategorie')}</button>`;
}

/**
 * Chargen ausschließen: werden für diese Ration nicht angeboten und nicht nach FIFO abgebucht
 * @param {any} draft @param {{id:string, name:string, detail:string}[]} batches
 */
export function renderExclusions(draft, batches) {
  if (!batches.length) return '';
  const ex = new Set(draft.excludedBatchIds ?? []);
  return `<h3>${tr('Chargen ausschließen')}</h3>
    <div class="items">${batches.map((b) => `<label class="check"><input type="checkbox" data-ration-exclude="${esc(b.id)}" ${ex.has(b.id) ? 'checked' : ''}> ${esc(b.name)} <span class="muted small">${esc(b.detail)}</span></label>`).join('')}</div>
    <p class="muted small help-text">${tr('Ausgeschlossene Chargen werden bei dieser Ration nicht angeboten und nicht automatisch abgebucht (z. B. eine Charge, die nur das Jungvieh bekommt).')}</p>`;
}
