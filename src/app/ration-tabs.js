// Ration bearbeiten am Handy: Kennzahlen oben fest, vier Bereiche, Futter und Beladeschritte als kurze Zeilen. Antippen öffnet die Felder der langen Maske.

import { tr } from './i18n.js';
import { activeEntities, applyPasture, feedingTargets, rationCoGroups, rationGroupIds, rationPerAnimal, rationSupplements, plannedSupplementUse, stepTargets } from '../core/index.js';
import { actionBar, moreFields, resultRow } from './form.js';
import { formatTarget } from './format.js';
import { esc } from './home.js';
import { dayTotalText, modeLabels, renderRationExtras } from './supplement-view.js';
import { AMOUNT_UNITS, amountText, dragGrip, problemList, rationBaseFields, rationDurationFields, rationItemFields, rationModeSwitch, rationPageActions, rationSequenceFields, renderCoGroupFields, renderExclusions, renderRationPreview, unitKey } from './ration-view.js';

/** @typedef {import('../core/types.js').Ration} Ration */
/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Bereiche der Maske am Handy */
export const RATION_TABS = /** @type {const} */ ({ get feed() { return tr('Futter'); }, get load() { return tr('Beladen'); }, get rating() { return tr('Bewertung'); }, get base() { return tr('Angaben'); } });
/** @typedef {keyof typeof RATION_TABS} RationTab */

/**
 * Aus „Neue Beladung“ geöffnet: Warum stehen dort andere Mengen? Ohne Unterschied leer.
 * @param {{refusalAllowance?:number, coGroups?:string[]}} setup
 */
export function setupDifference({ refusalAllowance = 0, coGroups = [] }) {
  const parts = [Math.abs(refusalAllowance) >= 0.0005 ? tr('Restfutter-Zuschlag ({value} %)', { value: amountText(Math.round(refusalAllowance * 1000) / 10) }) : '', coGroups.length ? tr('mitgefütterte Gruppen') : ''].filter(Boolean);
  return parts.length ? tr('Mengen ohne {list}. Die Beladung rechnet das dazu, deshalb stehen dort andere Zahlen.', { list: parts.join(tr(' und ')) }) : '';
}

/** In welchem Bereich steht das Feld zu einer Meldung? @param {{section:string, text:string}} problem @returns {RationTab} */
export const tabOfProblem = ({ section, text }) => (section === 'items' ? 'feed' : section === 'sequence' || section === 'duration' ? 'load'
  : section === 'extras' && /^(Zufütterung|Weide)/.test(text) ? 'feed' : 'base');

/**
 * Kennzahlen über den Bereichen; bleiben beim Blättern stehen
 * @param {{dmKg:number, milkKg?:number, eur:number|null, iofcEur:number|null, lactating:boolean, unpriced?:string[]}|null} f je Tier und Tag, Milch je gemolkener Kuh; null = noch keine Mengen
 */
export function renderRationFigures(f) {
  if (!f) return `<p class="muted small">${tr('Kennzahlen stehen hier, sobald Mengen eingetragen sind.')}</p>`;
  const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  const cell = (/** @type {string} */ label, /** @type {number|null|undefined} */ x, /** @type {number} */ d, /** @type {string} */ unit) => `<span><strong>${typeof x === 'number' ? `${n(x, d)}\u00a0${unit}` : '–'}</strong><small>${label}</small></span>`;
  return `${cell(tr('TM je Tier'), f.dmKg, 1, 'kg')}${f.lactating ? cell(tr('Milch je Kuh'), f.milkKg, 1, 'kg') : ''}${cell(tr('Futterkosten'), f.eur, 2, '€')}${f.lactating ? cell(tr('IOFC je Tier'), f.iofcEur, 2, '€') : ''}${f.eur === null && f.unpriced?.length ? `<p class="muted small figures-note">${tr('Kosten fehlen: kein Preis für {list}', { list: esc(f.unpriced.join(', ')) })}</p>` : ''}`;
}

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);

/**
 * Texte der Zeilen, die sich beim Tippen ändern: TM je Tier je Position, Ziel je Beladeschritt, unter `day:ID` die Gesamtmenge der Gruppe am Tag
 * @param {Ration} draft @param {MasterData} master @returns {Record<string, string>} ID der Position oder des Schritts → Text
 */
export function rationRowTexts(draft, master) {
  /** @type {Record<string, string>} */
  const out = {};
  const group = master.feedGroup[draft.groupId];
  const animals = group?.animalCount;
  const named = rationGroupIds(draft).length > 1;
  const ready = draft.items.filter((/** @type {any} */ i) => (i.kind === 'feed' ? master.feed[i.feedId] && i.amount?.value > 0 : i.kind === 'category' && i.categoryId && i.target?.value > 0));
  try {
    for (const r of rationPerAnimal({ ...draft, items: ready }, master.feed)) {
      if (Number.isFinite(r.dmKg)) out[r.itemId] = tr('{count}\u00a0kg TM je Tier', { count: n(r.dmKg, r.dmKg < 0.1 ? 3 : 2) });
      if (group && r.fmKg > 0) out[`day:${r.itemId}`] = `${dayTotalText(r.fmKg * animals, group, named)}${draft.refusalAllowance > 0 ? tr(', ohne Restfutter-Zuschlag') : ''}`;
    }
  } catch { /* noch unvollständig */ }
  for (const i of draft.items) out[i.id] ??= tr('Menge fehlt');
  for (const s of rationSupplements(draft)) {
    const g = master.feedGroup[s.groupId];
    const fmKg = g && master.feed[s.feedId] ? plannedSupplementUse({ ...draft, supplements: [s] }, master.feed, g.id, g.animalCount)[s.feedId] : 0;
    if (fmKg > 0) out[`day:${s.id}`] = dayTotalText(fmKg, g, named);
  }
  try {
    const r = applyPasture(draft, master.feed);
    const targets = feedingTargets(r, master.feed, { animalCount: animals, refusalAllowance: draft.refusalAllowance, hours: draft.defaultIntervalHours ?? 24 });
    for (const s of stepTargets(r, targets)) {
      const x = /** @type {any} */ (s);
      if (x.type === 'range') { if (x.minFmKg >= 0 && x.maxFmKg > 0) out[x.stepId] = tr('{value} bis {kg}', { value: amountText(x.minFmKg), kg: formatTarget(x.maxFmKg, 5) }); }
      else if (Number.isFinite(x.fmKg)) out[x.stepId] = `${x.type === 'remainder' ? `${tr('Rest,')} ` : ''}${formatTarget(x.fmKg, 5)}`;
    }
    if (Number.isFinite(targets.totalFmKg)) out.total = formatTarget(targets.totalFmKg, 5);
  } catch { /* noch unvollständig */ }
  for (const s of draft.sequence.steps) if (s.kind === 'load') out[s.id] ??= tr('Menge fehlt');
  out.total ??= '–';
  return out;
}

/** Geöffnete Zeile: Felder wie in der langen Maske, dazu „Fertig“ @param {string} full */
const opened = (full) => `<div class="row-open">${full}<button class="secondary row-done" data-action="ration-row" data-key="">${tr('Fertig')}</button></div>`;
/** @param {string} key @param {string} name @param {string} sub HTML */
const nameButton = (key, name, sub) => `<button class="row-edit" data-action="ration-row" data-key="${esc(key)}" aria-label="${tr('{name} bearbeiten', { name: esc(name) })}"><span class="row-name">${esc(name)}</span><span class="row-sub">${sub}</span></button>`;

/**
 * Maske am Handy: Kennzahlen und Bereiche oben fest, darunter der gewählte Bereich
 * @param {Ration} draft
 * @param {{tab:RationTab, isNew:boolean, problems:string[], master:MasterData, openRow?:string, status?:string, batches?:any[], sourceHtml?:string, entryAnimals?:number, setupNote?:string, transitionFrom?:string, nutritionHtml?:string, figuresHtml?:string}} info
 *   openRow: ID der geöffneten Position, Zufütterung oder des Beladeschritts
 */
export function renderRationTabs(draft, info) {
  const { master, tab, openRow } = info;
  const group = master.feedGroup[draft.groupId];
  const texts = rationRowTexts(draft, master);
  const amount = (/** @type {string} */ bind, /** @type {number|undefined} */ value, /** @type {string} */ name) => `<input data-bind="${bind}" data-type="number" type="text" inputmode="decimal" value="${amountText(value)}" placeholder="0" aria-label="${tr('Menge {name}', { name: esc(name) })}">`;

  const itemRow = (/** @type {any} */ item, /** @type {number} */ i, /** @type {string} */ full) => {
    const category = item.kind === 'category';
    const name = category ? master.feedCategory[item.categoryId]?.name : master.feed[item.feedId]?.name;
    if (item.id === openRow || !name) return opened(full.replace(/<\/div>\s*$/, `<p class="muted small row-day" data-row-text="day:${esc(item.id)}">${esc(texts[`day:${item.id}`] ?? '')}</p></div>`));
    const spec = category ? item.target : item.amount;
    return `<div class="feed-line">${nameButton(item.id, category ? tr('{name} (frei)', { name }) : name, `<span data-row-text="${esc(item.id)}">${esc(texts[item.id])}</span>`)}
        ${amount(category ? `items.${i}.target.value` : `items.${i}.amount.value`, spec.value, name)}<span class="unit">${esc(AMOUNT_UNITS.find((u) => u.key === unitKey(spec))?.label ?? '')}</span></div>`;
  };
  const several = rationGroupIds(draft).length > 1;
  const supplementRow = (/** @type {any} */ s, /** @type {number} */ i, /** @type {string} */ full) => {
    const name = master.feed[s.feedId]?.name;
    if (s.id === openRow || !name) return opened(full);
    const where = s.mode === 'station' ? s.stationName || tr('Station') : /** @type {Record<string, string>} */ (modeLabels())[s.mode];
    return `<div class="feed-line">${nameButton(s.id ?? '', name, esc([where, several ? master.feedGroup[s.groupId]?.name : ''].filter(Boolean).join(' · ')))}
        ${amount(`supplements.${i}.amount.value`, s.amount?.value, name)}<span class="unit">${tr('kg {basis} je Tier', { basis: s.amount?.basis === 'dm' ? tr('TM') : tr('FM') })}</span></div>`;
  };
  const stepRow = (/** @type {any} */ s, /** @type {number} */ i, /** @type {string} */ full, /** @type {string} */ label) => {
    if (s.id === openRow || (s.kind === 'instruction' && !s.text) || (s.kind === 'timer' && !s.targetSeconds)) return `<li>${opened(full.replace(/^<li/, '<div').replace(/<\/li>$/, '</div>'))}</li>`;
    const name = s.kind === 'load' ? label : s.kind === 'instruction' ? s.text : s.label || tr('Zeit');
    const sub = s.kind === 'instruction' ? tr('Anweisung') : s.kind === 'timer' ? tr('Zeit') : s.compensate ? tr('gleicht Fehlbeladung aus') : '';
    const right = s.kind === 'load' ? `<span data-row-text="${esc(s.id)}">${esc(texts[s.id])}</span>` : s.kind === 'timer' ? tr('{value} Min.', { value: amountText(s.targetSeconds / 60) }) : '';
    return `<li class="step-item">${draft.sequence.steps.length > 1 ? dragGrip(i) : ''}<button class="step-line" data-action="ration-row" data-key="${esc(s.id)}" aria-label="${tr('Schritt {value}, {name}, bearbeiten', { value: i + 1, name: esc(name) })}"><span class="seq-no">${i + 1}</span><span class="row-main"><span class="row-name">${esc(name)}</span>${sub ? `<span class="row-sub">${sub}</span>` : ''}</span><strong class="num">${right}</strong><span class="muted" aria-hidden="true">›</span></button></li>`;
  };

  /** @type {Record<RationTab, () => string>} */
  const body = {
    feed: () => `<div class="compact-rows"><h2>${tr('Mischung')}</h2>${info.setupNote ? `<p class="muted small">${esc(info.setupNote)}</p>` : ''}
${rationItemFields(draft, master, info.entryAnimals, itemRow)}
      ${renderRationExtras(draft, master, supplementRow)}</div>`,
    load: () => {
      const excluded = /** @type {any} */ (draft).excludedBatchIds?.length ?? 0;
      return `<h2>${tr('Beladereihenfolge')}</h2>
      <p class="muted small">${tr('Zusammen')} <strong data-row-text="total">${esc(texts.total)}</strong>${group ? tr(' FM für {count} Tiere, mit Restfutter-Zuschlag', { count: group.animalCount }) : tr(' FM, mit Restfutter-Zuschlag')}</p>
      <div class="compact-steps">${rationSequenceFields(draft, master, stepRow)}</div>
      ${moreFields(`<div id="ration-preview">${renderRationPreview(draft, master)}</div>`, { title: tr('Zielgewichte in FM und TM'), key: 'ration-targets' })}
      ${moreFields(`<div class="form">${rationDurationFields(draft)}</div>`, { title: tr('Dauer und Futterreste: {value} h, {value2} %', { value: amountText(draft.defaultIntervalHours ?? 24), value2: amountText(draft.refusalAllowance * 100) }), key: 'ration-duration' })}
      ${moreFields(renderExclusions(draft, info.batches ?? []), { title: tr('Chargen ausschließen: {value}', { value: excluded || tr('keine') }), key: 'ration-exclude' })}`;
    },
    rating: () => `<div id="ration-nutrition">${info.nutritionHtml || `<p class="muted">${tr('Trage zuerst im Bereich „Futter“ Mengen ein.')}</p>`}</div>`,
    base: () => `<h2>${info.isNew ? tr('Neue Ration') : tr('Angaben')}</h2>
      ${info.status ? `<p class="muted">${esc(info.status)}</p>` : ''}
      ${rationModeSwitch(draft)}${info.sourceHtml ?? ''}
      <div class="form">
${rationBaseFields(draft, master, info.transitionFrom)}
      </div>
      ${activeEntities(master.feedGroup).length > 1 ? resultRow(tr('Mitgefütterte Gruppen'), rationCoGroups(draft).map((c) => master.feedGroup[c.groupId]?.name ?? '?').join(', ') || tr('keine'), `<div class="form">${renderCoGroupFields(draft, activeEntities(master.feedGroup), master)}</div>`, 'ration-cogroups') : ''}
      ${info.isNew ? '' : rationPageActions(draft)}`,
  };
  return `<div class="ration-head"><div id="ration-figures" class="ration-figures">${info.figuresHtml ?? ''}</div>
      <div class="tabs" role="tablist">${Object.entries(RATION_TABS).map(([key, name]) => `<button role="tab" data-action="ration-tab" data-value="${key}" class="${key === tab ? 'on' : ''}" aria-selected="${key === tab}">${name}</button>`).join('')}</div></div>
    <section class="card ration-form">
      ${problemList(info.problems)}
      ${body[tab]()}
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-ration', cancel: tr('Abbrechen') })}
    </section>`;
}
