// Rationen: Liste und Editor. Nur Darstellung. Eingaben werden über data-bind in den Entwurf geschrieben
// (siehe main.js), Prüfen und Rechnen übernimmt der Kern.

import { applyPasture, transitionState, entryAnimalCount, canCompensateAt, activeEntities, feedingTargets, rationStatus, feedsInCategory, sortedCategories, rationGroupIds, rationCoGroups, coGroupFmForGroup } from '../core/index.js';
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
  { key: 'fm-group', label: 'kg FM Gruppe', basis: 'fm', per: 'group' },
  { key: 'dm-group', label: 'kg TM Gruppe', basis: 'dm', per: 'group' },
  { key: 'fm-animal', label: 'kg FM je Tier', basis: 'fm', per: 'animal' },
  { key: 'dm-animal', label: 'kg TM je Tier', basis: 'dm', per: 'animal' },
  { key: 'fm-mix1000', label: 'kg FM je 1000 kg Mischung', basis: 'fm', per: 'mix1000' },
]);

/** @param {{basis:string, per:string}} amount */
export const unitKey = (amount) => `${amount.basis}-${amount.per}`;

const STATUS_TEXT = { active: 'gilt heute', future: 'ab', past: 'abgelöst', archived: 'archiviert' };

const dateText = (iso) => (iso ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)) : '');

/** Zahl für ein Eingabefeld @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');

/** Menge wie im Eingabefeld @param {number|undefined} x */
export const amountText = (x) => num(x);

/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${problems.map(esc).join('<br>')}</div>` : '');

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
      const statusText = status === 'future' ? `ab ${dateText(r.validFrom)}` : `${STATUS_TEXT[status]} · seit ${dateText(r.validFrom)}${t ? ` · ${transitionText(t)}` : ''}`;
      const co = rationCoGroups(r).map((c) => master.feedGroup[c.groupId]?.name ?? '?');
      return `<button class="list-row ${status === 'past' ? 'faded' : ''}" data-action="edit-ration" data-id="${esc(r.id)}">
        <span>${esc(r.name)}<br><span class="muted small">${esc(statusText)}${co.length ? ` · mit ${esc(co.join(', '))}` : ''}</span></span>
        <span class="num">${dmPerAnimal?.(r) ?? ''}${/** @type {any} */ (r).mode === 'bales' ? `Ballen${(/** @type {any} */ (r).baleFeeds ?? []).length ? ` · ${(/** @type {any} */ (r).baleFeeds).length}` : ''}` : `${r.items.length} Fm.`}</span></button>`;
    });
    // Nur mitgefüttert: kein eigener Eintrag, nur der Hinweis, in welcher Ration die Gruppe steckt
    const coIn = rations.filter((r) => !r.archived && r.groupId !== g.id && rationGroupIds(r).includes(g.id) && rationStatus(master.ration, r, today) !== 'past')
      .map((r) => `<button class="list-row" data-action="edit-ration" data-id="${esc(r.id)}"><span class="muted">mitgefüttert bei ${esc(master.feedGroup[r.groupId ?? '']?.name ?? '?')} · ${esc(r.name)}</span><span class="num muted">›</span></button>`);
    const empty = coIn.length ? '' : '<p class="muted">Noch keine Ration.</p>';
    return `<div class="ration-group"><div class="group-head"><h3>${esc(g.name)}</h3><button class="secondary" data-action="new-ration" data-group="${esc(g.id)}" aria-label="Neue Ration für ${esc(g.name)}">＋ Neue Ration</button></div>
      <div class="list">${rows.join('')}${coIn.join('')}${rows.length ? '' : empty}</div></div>`;
  });
  return `
    <section class="card">
      <h2>Rationen</h2>
      ${groups.length ? `<div class="ration-groups">${sections.join('')}</div>` : '<p class="muted">Lege zuerst eine Gruppe an.</p><button class="primary" data-action="open-view" data-view="groups">Gruppen</button>'}
      <p class="muted small help-text">Je Gruppe gilt an einem Tag die Ration mit dem spätesten „Gültig ab“ bis zu diesem Tag. Eine neue Ration löst die bisherige also ab ihrem Startdatum ab. Eine Ration ist entweder eine Mischration (Beladung am Mischwagen) oder „Ballen frei“ (Vorlage nach Bedarf).</p>
    </section>`;
}

// ---------- Editor ----------

/**
 * Mitgefütterte Gruppen: Menge der Mischung in kg FM je Tag für die Gruppe; gespeichert wird kg TM je Tier.
 * @param {Ration} draft @param {{id:string, name:string, animalCount:number}[]} groups @param {MasterData} master
 */
function renderCoGroupFields(draft, groups, master) {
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
        <label class="input"><span class="label">kg FM Mischung je Tag</span>
          <input data-cg="${esc(g.id)}:inputFmKg" type="text" inputmode="decimal" value="${fm === undefined ? '' : num(Math.round(fm * 10) / 10)}"></label>
        <label class="input"><span class="label">für Tiere</span>
          <input data-cg="${esc(g.id)}:referenceAnimalCount" type="text" inputmode="numeric" value="${num(animals)}"></label>
      </div>
      <p class="muted small" id="cg-hint-${esc(g.id)}">${perAnimal === undefined ? 'Menge für die ganze Gruppe eingeben.' : `≈ ${formatKg(perAnimal)} FM je Tier und Tag`}</p>
      <label class="check"><input type="checkbox" data-cg-alone="${esc(g.id)}" ${c.canFeedAlone ? 'checked' : ''}> auch allein füttern (eigene Beladung nur für ${esc(g.name)})</label>
      <label class="input"><span class="label">Restfutter-Zuschlag</span>
        <span class="with-unit"><input data-cg="${esc(g.id)}:refusalAllowance" type="text" inputmode="decimal" value="${num((c.refusalAllowance ?? 0) * 100)}"> %</span></label>
      <label class="check small"><input type="checkbox" data-cg-adjust="${esc(g.id)}" ${c.adjustAllowance ? 'checked' : ''}> nach Resten anpassen</label>
    </div>`;
  }).join('');
  return `<div class="field cogroups"><span class="label">Mitgefütterte Gruppen</span>${rows}
    <p class="muted small help-text">Diese Gruppen bekommen einen Teil derselben Mischung. Gespeichert wird je Tier in TM; ändert sich der TS-Gehalt, passt sich die FM-Menge an. Beim Start lassen sie sich mitfüttern, jede mit eigener Tierzahl und eigenem Restfutter. Der Zuschlag hier ist das Ziel; beim Start gilt der zuletzt gefütterte, außer er wird nach Resten angepasst.</p></div>`;
}

/** Art der Ration: Mischration oder Ballen frei @param {Ration} draft */
export function rationModeSwitch(draft) {
  const bales = /** @type {any} */ (draft).mode === 'bales';
  return `<div class="segmented">
      <button data-action="ration-mode" data-value="mix" class="${bales ? '' : 'on'}">Mischration</button>
      <button data-action="ration-mode" data-value="bales" class="${bales ? 'on' : ''}">Ballen frei</button></div>`;
}

/** Übergang aus der bisherigen Ration @param {any} draft @param {string} [from] Name der vorherigen Mischration */
function rationTransitionField(draft, from) {
  if (draft.mode === 'bales') return '';
  return `<label class="input"><span class="label">Übergang über</span>
          <span class="with-unit"><input data-bind="transitionDays" data-type="number" type="text" inputmode="numeric" value="${num(draft.transitionDays)}" placeholder="0"> Tage</span></label>
        <p class="muted small">${from ? `Mischt die ersten Tage aus „${esc(from)}“ und der neuen Ration, z. B. bei 4 Tagen 20, 40, 60 und 80\u00a0% neu. 0 = sofort umstellen.` : 'Ohne bisherige Mischration für diese Gruppe gilt die neue sofort.'}</p>`;
}

/** Name, Gruppe und Start @param {Ration} draft @param {MasterData} master @param {string} [transitionFrom] Name der vorherigen Mischration */
export function rationBaseFields(draft, master, transitionFrom) {
  const groups = activeEntities(master.feedGroup);
  return `        <label class="input"><span class="label">Name</span>
          <input data-bind="name" type="text" value="${esc(draft.name ?? '')}" autocomplete="off"></label>
        <div class="two">
          <label class="input"><span class="label">Gruppe</span>
            <select data-bind="groupId" data-rerender>${groups.map((g) => `<option value="${esc(g.id)}" ${g.id === draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
          <label class="input"><span class="label">Gültig ab</span>
            <input data-bind="validFrom" type="date" value="${esc(draft.validFrom ?? '')}"></label>
        </div>
        ${rationTransitionField(draft, transitionFrom)}`;
}

/** Restfutter-Zuschlag und Stunden je Fütterung @param {Ration} draft */
export function rationDurationFields(draft) {
  return `        <div class="two">
          <label class="input"><span class="label">Restfutter-Zuschlag</span>
            <span class="with-unit"><input data-bind="refusalAllowance" data-type="percent" type="text" inputmode="decimal" value="${num(draft.refusalAllowance * 100)}"> %</span></label>
          <label class="input"><span class="label">Fütterung für</span>
            <span class="with-unit"><input data-bind="defaultIntervalHours" data-type="number" type="text" inputmode="decimal" value="${num(draft.defaultIntervalHours ?? 24)}"> h</span></label>
        </div>
        <label class="check small"><input type="checkbox" data-bind="adjustAllowance" data-type="check" data-rerender ${draft.adjustAllowance ? 'checked' : ''}> Zuschlag nach Resten anpassen</label>
        ${draft.adjustAllowance ? '<p class="muted small">Der Zuschlag oben ist das Ziel. Beim Start passt die App ihn an die Reste der letzten Fütterungen an; die Ration ändert sich nicht.</p>' : ''}`;
}

/**
 * Positionen mit Menge und Bezug, darüber die Tierzahl, auf die sich Mengen „Gruppe“ beziehen.
 * @param {Ration} draft @param {MasterData} master @param {number} [entryAnimals] beim Bearbeiten eingegebene Tierzahl
 */
export function rationItemFields(draft, master, entryAnimals) {
  const feeds = activeEntities(master.feed, { includeArchived: true }).filter((f) => !f.archived || draft.items.some((i) => i.kind === 'feed' && i.feedId === f.id));
  const animals = entryAnimals ?? entryAnimalCount(draft, master.feedGroup[draft.groupId]?.animalCount);
  const items = draft.items.map((item, i) => {
    if (item.kind === 'category') return renderCategoryItem(item, i, master, animals);
    if (item.kind !== 'feed') {
      return `<div class="item-row static"><span>Ration als Baustein</span><span class="muted small">Bearbeitung folgt</span></div>`;
    }
    const refNote = item.amount.per === 'group' && item.amount.referenceAnimalCount !== animals ? `<span class="muted small ref">bezogen auf ${item.amount.referenceAnimalCount ?? '?'} Tiere</span>` : '';
    return `<div class="item-row">
        <select data-bind="items.${i}.feedId" data-rerender aria-label="Futtermittel">
          <option value="">Futtermittel wählen …</option>
          <optgroup label="Futtermittel">${feeds.filter((f) => !f.storageId && !f.restGroupId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>
          ${feeds.some((f) => f.restGroupId) ? `<optgroup label="Restbeladung (Rest einer anderen Mischung)">${feeds.filter((f) => f.restGroupId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>` : ''}
          ${feeds.some((f) => f.storageId) ? `<optgroup label="Silos (Mischung nach eingelagerter Menge)">${feeds.filter((f) => f.storageId).map((f) => `<option value="${esc(f.id)}" ${f.id === item.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>` : ''}
        </select>
        <button class="icon" data-action="ration-remove-item" data-index="${i}" aria-label="Position entfernen">✕</button>
        <input data-bind="items.${i}.amount.value" data-type="number" type="text" inputmode="decimal" value="${num(item.amount.value)}" placeholder="0" aria-label="Menge">
        <select data-unit="${i}" aria-label="Bezug">
          ${AMOUNT_UNITS.map((u) => `<option value="${u.key}" ${u.key === unitKey(item.amount) ? 'selected' : ''}>${u.label}</option>`).join('')}
        </select>
        ${refNote}
      </div>`;
  });
  return `      <label class="entry-animals"><span>Tierzahl zum Umrechnen<small>Die Menge je Tier bleibt gleich.</small></span>
        <input data-entry-animals type="text" inputmode="numeric" value="${num(animals)}"></label>
      <div class="items">${items.join('') || '<p class="muted">Noch keine Futtermittel in der Ration.</p>'}</div>
      ${feeds.length ? `<div class="row"><button class="secondary" data-action="ration-add-item">+ Futtermittel</button>
        <button class="secondary" data-action="ration-add-category">+ Kategorie</button></div>`
        : '<p class="muted small">Lege zuerst unter Stammdaten Futtermittel an.</p>'}`;
}

/** Beladereihenfolge mit Anweisungen und Zeiten @param {Ration} draft @param {MasterData} master */
export function rationSequenceFields(draft, master) {
  const loadCount = new Map();
  for (const s of draft.sequence.steps) if (s.kind === 'load') loadCount.set(s.itemId, (loadCount.get(s.itemId) ?? 0) + 1);
  const itemLabel = (itemId) => {
    const item = draft.items.find((x) => x.id === itemId);
    if (!item) return '?';
    if (item.kind === 'feed') return master.feed[item.feedId]?.name ?? 'Futtermittel wählen';
    if (item.kind === 'category') return `${master.feedCategory[item.categoryId]?.name ?? 'Kategorie wählen'} (frei)`;
    return 'Baustein';
  };

  const last = draft.sequence.steps.length - 1;
  const steps = draft.sequence.steps.map((step, i) => {
    const tools = `<span class="step-tools">
        <button class="icon" data-action="ration-move-step" data-index="${i}" data-delta="-1" ${i === 0 ? 'disabled' : ''} aria-label="nach oben">↑</button>
        <button class="icon" data-action="ration-move-step" data-index="${i}" data-delta="1" ${i === last ? 'disabled' : ''} aria-label="nach unten">↓</button>
        ${step.kind === 'load' && loadCount.get(step.itemId) === 1 ? '' : `<button class="icon" data-action="ration-remove-step" data-index="${i}" aria-label="Schritt entfernen">✕</button>`}
      </span>`;
    let body = '';
    if (step.kind === 'load') {
      const split = loadCount.get(step.itemId) > 1;
      const q = step.quantity;
      const type = q.type === 'fixed' ? (q.fmKg === undefined ? 'whole' : 'fixed') : q.type;
      const qty = !split
        ? '<span class="muted">ganze Menge</span>'
        : `<select data-qty="${i}" aria-label="Menge des Schritts">
            <option value="range" ${type === 'range' ? 'selected' : ''}>Bereich</option>
            <option value="fixed" ${type === 'fixed' ? 'selected' : ''}>feste Menge</option>
            <option value="remainder" ${type === 'remainder' ? 'selected' : ''}>Rest</option>
          </select>
          ${type === 'range' ? `<input data-bind="sequence.steps.${i}.quantity.minFmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).minFmKg)}" placeholder="von" aria-label="von kg FM">
            <span>–</span><input data-bind="sequence.steps.${i}.quantity.maxFmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).maxFmKg)}" placeholder="bis" aria-label="bis kg FM"><span>kg FM</span>` : ''}
          ${type === 'fixed' ? `<input data-bind="sequence.steps.${i}.quantity.fmKg" data-type="number" type="text" inputmode="decimal" value="${num(/** @type {any} */ (q).fmKg)}" placeholder="0" aria-label="kg FM"><span>kg FM</span>` : ''}`;
      const comp = canCompensateAt(draft, step.id);
      body = `<div class="step-main"><strong>${esc(itemLabel(step.itemId))}</strong>
          <button class="link small" data-action="ration-split-step" data-index="${i}">aufteilen</button></div>
        <div class="step-qty">${qty}</div>
        ${comp || /** @type {any} */ (step).compensate ? `<label class="check small"><input type="checkbox" data-bind="sequence.steps.${i}.compensate" data-type="check" ${/** @type {any} */ (step).compensate ? 'checked' : ''}> Fehlbeladung ausgleichen</label>` : ''}`;
    } else if (step.kind === 'instruction') {
      body = `<input data-bind="sequence.steps.${i}.text" type="text" value="${esc(step.text ?? '')}" placeholder="z. B. Schnecke an" aria-label="Anweisung">`;
    } else {
      body = `<div class="step-qty"><input data-bind="sequence.steps.${i}.label" type="text" value="${esc(step.label ?? '')}" placeholder="Nachmischen" aria-label="Bezeichnung">
        <input data-bind="sequence.steps.${i}.targetSeconds" data-type="minutes" type="text" inputmode="decimal" value="${num(step.targetSeconds === undefined ? undefined : step.targetSeconds / 60)}" placeholder="Min." aria-label="Dauer in Minuten" class="short"><span>Min.</span></div>`;
    }
    const kind = step.kind === 'load' ? '' : step.kind === 'instruction' ? 'Anweisung' : 'Zeit';
    return `<li class="seq-step"><div class="seq-head"><span class="seq-no">${i + 1}${kind ? ` · ${kind}` : ''}</span>${tools}</div>${body}</li>`;
  });
  return `      <ol class="sequence">${steps.join('')}</ol>
      <div class="row">
        <button class="secondary" data-action="ration-add-step" data-kind="instruction">+ Anweisung</button>
        <button class="secondary" data-action="ration-add-step" data-kind="timer">+ Zeit</button>
      </div>
      <p class="muted small help-text">„Aufteilen“ lädt ein Futtermittel in mehreren Schritten, z. B. erst 500–700 kg, später den Rest. „Fehlbeladung ausgleichen“: Liegt dieser Schritt außerhalb der Toleranz, bietet die App an, die folgenden Futtermittel im gleichen Verhältnis anzupassen (nur bei fester Menge, nicht beim letzten Ladeschritt).</p>`;
}

/** Mitgefütterte Gruppen und ausgeschlossene Chargen, eingeklappt @param {Ration} draft @param {MasterData} master @param {any[]} batches */
export function rationMoreFields(draft, master, batches) {
  const groups = activeEntities(master.feedGroup);
  const co = /** @type {any} */ (draft).mode !== 'bales' && groups.length > 1 ? renderCoGroupFields(draft, groups, master) : '';
  return rationMore(draft, `${co}${renderExclusions(draft, batches)}`);
}

/** Bereiche der Maske am Handy */
export const RATION_TABS = /** @type {const} */ ({ feed: 'Futter', load: 'Beladen', rating: 'Bewertung', base: 'Angaben' });
/** @typedef {keyof typeof RATION_TABS} RationTab */

/** In welchem Bereich steht das Feld zu einer Meldung? @param {{section:string, text:string}} problem @returns {RationTab} */
export const tabOfProblem = ({ section, text }) => (section === 'items' ? 'feed' : section === 'sequence' || section === 'duration' ? 'load'
  : section === 'extras' && /^(Zufütterung|Weide)/.test(text) ? 'feed' : 'base');

/**
 * Kennzahlen über den Bereichen; bleiben beim Blättern stehen
 * @param {{dmKg:number, milkKg?:number, eur:number|null, iofcEur:number|null, lactating:boolean}|null} f je Tier und Tag, Milch je gemolkener Kuh; null = noch keine Mengen
 */
export function renderRationFigures(f) {
  if (!f) return '<p class="muted small">Kennzahlen stehen hier, sobald Mengen eingetragen sind.</p>';
  const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  const cell = (/** @type {string} */ label, /** @type {number|null|undefined} */ x, /** @type {number} */ d, /** @type {string} */ unit) => `<span><strong>${typeof x === 'number' ? `${n(x, d)}\u00a0${unit}` : '–'}</strong><small>${label}</small></span>`;
  return `${cell('TM je Tier', f.dmKg, 1, 'kg')}${f.lactating ? cell('Milch je Kuh', f.milkKg, 1, 'kg') : ''}${cell('Futterkosten', f.eur, 2, '€')}${f.lactating ? cell('IOFC je Tier', f.iofcEur, 2, '€') : ''}`;
}

/** Erlaubte Ballen @param {Ration} draft @param {MasterData} master */
export const rationBaleFields = (draft, master) => renderBaleFeeds(/** @type {any} */ (draft).baleFeeds ?? [], master);

/**
 * @param {Ration} draft
 * @param {{isNew:boolean, problems:string[], master:MasterData, status?:string, batches?:any[], sourceHtml?:string, entryAnimals?:number, overviewHtml?:string, tab?:RationTab, figuresHtml?:string}} info tab: am Handy nur dieser Bereich, sonst alles untereinander; overviewHtml: Kennzahlen für die Spalte daneben (nur am PC), `sourceHtml`: beim Anlegen „Beginnen mit“ und der Weg zur Eingabehilfe
 */
export function renderRationForm(draft, info) {
  const { master } = info;
  const group = master.feedGroup[draft.groupId];

  const bales = /** @type {any} */ (draft).mode === 'bales';
  const head = `
    <section class="card ration-form">
      <h2>${info.isNew ? 'Neue Ration' : esc(draft.name)}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${/** @type {any} */ (draft).virtual ? '<p class="message small">Übernommen aus der früheren Einstellung „Ballen nach Bedarf“ der Gruppe. Mit dem Speichern wird daraus eine eigene Ration.</p>' : ''}
      ${problemList(info.problems)}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}`;
  const footer = `
      ${actionBar({ ok: 'Speichern', okAction: 'save-ration', cancel: 'Abbrechen' })}
      ${info.isNew || /** @type {any} */ (draft).virtual ? '' : rationPageActions(draft)}
    </section>`;
  if (bales) {
    return `${head}
      <div class="form">
${rationBaseFields(draft, master)}
      </div>
      <h3>Ballen für diese Gruppe</h3>
      ${rationBaleFields(draft, master)}
      ${rationMoreFields(draft, master, info.batches ?? [])}
      <p class="muted small help-text">Beim Vorlegen werden nur Ballen dieser Futtermittel bzw. Kategorien angeboten, ohne die ausgeschlossenen Chargen. Wie lange die Ballen reichen, ergibt sich aus der nächsten Vorlage.</p>
      ${footer}`;
  }
  // Ration bei voller Weide: nur Futtermittel und Reihenfolge, alles andere gilt aus der Ration
  if (info.fullPasture) {
    return `
    <section class="card ration-form">
      <h2>Ration bei voller Weide</h2>
      <p class="muted small">So soll die Mischung bei voller Weide aussehen, je Tier ohne das Weidegras. Vorbelegt ist die Ration ohne Weide. Futter, das ganz wegfällt, hier entfernen.</p>
      ${problemList(info.problems)}
      <h3>Futtermittel</h3>
${rationItemFields(draft, master, info.entryAnimals)}
      <h3>Beladereihenfolge</h3>
${rationSequenceFields(draft, master)}
      <h3>Zielgewichte${group ? ` für ${group.animalCount} Tiere` : ''}</h3>
      <div id="ration-preview">${renderRationPreview(draft, master)}</div>
      ${actionBar({ ok: 'Übernehmen', okAction: 'save-ration', cancel: 'Abbrechen' })}
    </section>`;
  }
  const targets = `
      <h3>Zielgewichte${group ? ` für ${group.animalCount} Tiere` : ''}</h3>
      <p class="muted small">mit Restfutter-Zuschlag, für die eingestellten Stunden${/** @type {any} */ (draft).transitionDays > 0 && info.transitionFrom ? ', nach dem Übergang' : ''}</p>
      <div id="ration-preview">${renderRationPreview(draft, master)}</div>
`;
  if (info.tab) return renderRationTabs(draft, /** @type {any} */ (info), targets);
  // PC: Eingaben links, Kennzahlen und Zielgewichte daneben; sie bleiben beim Blättern stehen
  const wide = info.overviewHtml !== undefined;
  return `
    <section class="card ration-form${wide ? ' ration-wide' : ''}">
      <h2>${info.isNew ? 'Neue Ration' : esc(draft.name)}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${problemList(info.problems)}
      ${wide ? '<div class="ration-cols"><div>' : ''}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}
      <div class="form">
${rationBaseFields(draft, master, info.transitionFrom)}
${rationDurationFields(draft)}
      </div>

      <h3>Futtermittel</h3>
${rationItemFields(draft, master, info.entryAnimals)}

      <h3>Beladereihenfolge</h3>
${rationSequenceFields(draft, master)}
${wide ? '' : targets}${wide || info.nutritionHtml === undefined ? '' : `<div id="ration-nutrition">${info.nutritionHtml}</div>`}
      ${renderRationExtras(draft, master)}
      ${rationMoreFields(draft, master, info.batches ?? [])}
      ${wide ? `</div><aside><h3>Diese Ration</h3><div id="ration-overview">${info.overviewHtml}</div><div id="ration-nutrition">${info.nutritionHtml ?? ''}</div>${targets}</aside></div>` : ''}

      ${actionBar({ ok: 'Speichern', okAction: 'save-ration', cancel: 'Abbrechen' })}
      ${info.isNew ? '' : rationPageActions(draft)}
    </section>`;
}

/**
 * Maske am Handy: Kennzahlen und Bereiche oben fest, darunter der gewählte Bereich
 * @param {Ration} draft @param {{tab:RationTab, isNew:boolean, problems:string[], master:MasterData, status?:string, batches?:any[], sourceHtml?:string, entryAnimals?:number, transitionFrom?:string, nutritionHtml?:string, figuresHtml?:string}} info @param {string} targets
 */
function renderRationTabs(draft, info, targets) {
  const { master, tab } = info;
  const co = renderCoGroupFields(draft, activeEntities(master.feedGroup), master);
  /** @type {Record<RationTab, () => string>} */
  const body = {
    feed: () => `<h2>Futtermittel</h2>
${rationItemFields(draft, master, info.entryAnimals)}
      ${renderRationExtras(draft, master)}`,
    load: () => `<h2>Beladereihenfolge</h2>
${rationSequenceFields(draft, master)}
${targets}
      <h3>Dauer und Futterreste</h3>
      <div class="form">
${rationDurationFields(draft)}
      </div>
      ${renderExclusions(draft, info.batches ?? [])}`,
    rating: () => `<div id="ration-nutrition">${info.nutritionHtml || '<p class="muted">Trage zuerst im Bereich „Futter“ Mengen ein.</p>'}</div>`,
    base: () => `<h2>${info.isNew ? 'Neue Ration' : 'Angaben'}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}
      <div class="form">
${rationBaseFields(draft, master, info.transitionFrom)}
      ${activeEntities(master.feedGroup).length > 1 ? co : ''}
      </div>
      ${info.isNew ? '' : rationPageActions(draft)}`,
  };
  return `<div class="ration-head"><div id="ration-figures" class="ration-figures">${info.figuresHtml ?? ''}</div>
      <div class="tabs" role="tablist">${Object.entries(RATION_TABS).map(([key, name]) => `<button role="tab" data-action="ration-tab" data-value="${key}" class="${key === tab ? 'on' : ''}" aria-selected="${key === tab}">${name}</button>`).join('')}</div></div>
    <section class="card ration-form">
      ${problemList(info.problems)}
      ${body[tab]()}
      ${actionBar({ ok: 'Speichern', okAction: 'save-ration', cancel: 'Abbrechen' })}
    </section>`;
}

/** Kopieren sichtbar, Archivieren (rot, mit Rückfrage) unter „Weitere Aktionen“ @param {any} draft */
function rationPageActions(draft) {
  return pageActions({
    main: [{ label: 'Als neue Ration kopieren', action: 'copy-ration' }],
    more: [draft.archived ? { label: 'Wiederherstellen', action: 'archive-ration', data: { value: 0 } } : { label: 'Archivieren', action: 'archive-ration', data: { value: 1 }, danger: true }],
  });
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
  if (!group) return '<p class="muted">Gruppe wählen.</p>';
  let t;
  const r = applyPasture(draft, master.feed);
  try {
    t = feedingTargets(r, master.feed, { animalCount: group.animalCount, refusalAllowance: draft.refusalAllowance, hours: draft.defaultIntervalHours ?? 24 });
  } catch {
    return '<p class="muted">Sobald alle Mengen eingetragen sind, stehen hier die Zielgewichte.</p>';
  }
  if (!Number.isFinite(t.totalFmKg)) return '<p class="muted">Sobald alle Mengen eingetragen sind, stehen hier die Zielgewichte.</p>';
  const name = (it) => (it.feedId ? master.feed[it.feedId]?.name : `${master.feedCategory[it.categoryId]?.name ?? 'Kategorie'} (frei)`) ?? '?';
  return `${renderPastureNote(r.pastureApplied)}<table class="targets">
      <thead><tr><th>Futtermittel</th><th class="num">FM</th><th class="num">TM</th></tr></thead>
      <tbody>${t.items.map((it) => `<tr><td>${esc(name(it))}</td><td class="num">${formatTarget(it.fmKg, 5)}</td><td class="num">${formatTarget(it.dmKg, 5)}</td></tr>`).join('')}
        <tr class="total"><td>Gesamt</td><td class="num">${formatTarget(t.totalFmKg, 5)}</td><td class="num">${formatTarget(t.totalDmKg, 5)}</td></tr>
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
  const limitInput = (feedId, kind, spec) => `<input data-limit="${i}:${esc(feedId)}:${kind}" type="text" inputmode="decimal" value="${num(spec?.value)}" placeholder="${kind === 'min' ? 'min.' : 'max.'}" aria-label="${kind === 'min' ? 'Mindestmenge' : 'Höchstmenge'}">`;
  const feedRows = [...candidates, ...extra].map((f) => {
    const active = item.feeds.find((x) => x.feedId === f.id);
    return `<div class="cat-feed ${active ? 'on' : ''}">
      <label class="check"><input type="checkbox" data-cat-feed="${i}:${esc(f.id)}" ${active ? 'checked' : ''}> ${esc(f.name)}</label>
      ${active ? `<span class="limits">${limitInput(f.id, 'min', active.min)}<span>–</span>${limitInput(f.id, 'max', active.max)}</span>` : ''}
    </div>`;
  }).join('');
  return `<div class="item-row category">
      <select data-bind="items.${i}.categoryId" data-rerender data-cat-select="${i}" aria-label="Kategorie">
        <option value="">Kategorie wählen …</option>
        ${categoryOptions(master.feedCategory, item.categoryId)}
      </select>
      <button class="icon" data-action="ration-remove-item" data-index="${i}" aria-label="Position entfernen">✕</button>
      <input data-bind="items.${i}.target.value" data-type="number" type="text" inputmode="decimal" value="${num(item.target.value)}" placeholder="Ziel" aria-label="Ziel">
      <select data-unit="${i}" aria-label="Bezug">
        ${AMOUNT_UNITS.filter((u) => u.per !== 'mix1000').map((u) => `<option value="${u.key}" ${u.key === unitKey(item.target) ? 'selected' : ''}>${u.label}</option>`).join('')}
      </select>
      ${item.target.per === 'group' && item.target.referenceAnimalCount !== animals ? `<span class="muted small ref">bezogen auf ${item.target.referenceAnimalCount ?? '?'} Tiere</span>` : ''}
      <div class="cat-feeds">
        <span class="label">Aktive Futtermittel · Mindest- und Höchstmenge optional, in ${esc(unit)}</span>
        ${feedRows || '<p class="muted small">In dieser Kategorie gibt es noch keine Futtermittel. Ordne sie unter Stammdaten › Futtermittel zu.</p>'}
      </div>
      <span class="muted small cat-note">Geladen wird frei in beliebiger Mischung; bewertet wird in TM.</span>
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
      <select data-bale-feed="${i}" aria-label="Futtermittel oder Kategorie">
        <option value="">wählen …</option>
        ${cats.length ? `<optgroup label="Kategorie (alle Futtermittel darin)">${cats.map(({ category: c, path }) => `<option value="cat:${esc(c.id)}" ${x.categoryId === c.id ? 'selected' : ''}>${esc(path)}</option>`).join('')}</optgroup>` : ''}
        <optgroup label="Futtermittel">${feeds.map((f) => `<option value="feed:${esc(f.id)}" ${x.feedId === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</optgroup>
      </select>
      <button class="icon" data-action="ration-remove-bale-feed" data-index="${i}" aria-label="Eintrag entfernen">✕</button></div>`).join('');
  return `<div class="items">${rows || '<p class="muted small">Keine Einschränkung: alle Ballen werden angeboten.</p>'}</div>
    <button class="secondary" data-action="ration-add-bale-feed">+ Futtermittel oder Kategorie</button>`;
}

/**
 * Chargen ausschließen: werden für diese Ration nicht angeboten und nicht nach FIFO abgebucht
 * @param {any} draft @param {{id:string, name:string, detail:string}[]} batches
 */
function renderExclusions(draft, batches) {
  if (!batches.length) return '';
  const ex = new Set(draft.excludedBatchIds ?? []);
  return `<h3>Chargen ausschließen</h3>
    <div class="items">${batches.map((b) => `<label class="check"><input type="checkbox" data-ration-exclude="${esc(b.id)}" ${ex.has(b.id) ? 'checked' : ''}> ${esc(b.name)} <span class="muted small">${esc(b.detail)}</span></label>`).join('')}</div>
    <p class="muted small help-text">Ausgeschlossene Chargen werden bei dieser Ration nicht angeboten und nicht automatisch abgebucht (z. B. eine Charge, die nur das Jungvieh bekommt).</p>`;
}
