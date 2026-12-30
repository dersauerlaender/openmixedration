// Eingabehilfe für neue Rationen: dieselbe Ration wie in der Maske (ration-view.js), aber Abschnitt für Abschnitt.
// Nur Darstellung und Schrittfolge; Prüfen und Rechnen übernimmt der Kern, Ablauf in ration-actions.js.

import { tr } from './i18n.js';
import { activeEntities, isBaleRation, categoryPath, rationCoGroups, rationSupplements, rationPasture, rationPerAnimal } from '../core/index.js';
import { formatKg, formatPercent } from './format.js';
import { esc } from './home.js';
import { reviewBlock, wizardFrame } from './form.js';
import { modeLabels, renderRationExtras, renderStationFields } from './supplement-view.js';
import { rationModeSwitch, rationBaseFields, rationItemFields, rationSequenceFields, rationDurationFields, rationMoreFields, rationBaleFields, renderRationPreview } from './ration-view.js';

/** @typedef {import('../core/types.js').Ration} Ration */
/** @typedef {import('../core/masterdata.js').MasterData} MasterData */
/** @typedef {'base'|'items'|'sequence'|'duration'|'extras'|'bales'|'review'} WizardStep */

const TITLES = { get base() { return tr('Grundlage'); }, get items() { return tr('Futtermittel'); }, get sequence() { return tr('Beladereihenfolge'); }, get duration() { return tr('Dauer und Futterreste'); }, get extras() { return tr('Zusätzlich'); }, get bales() { return tr('Erlaubte Ballen'); }, get review() { return tr('Prüfen und speichern'); } };

/** Schritte je Art der Ration @param {any} draft @returns {WizardStep[]} */
export const wizardSteps = (draft) => (isBaleRation(draft) ? ['base', 'bales', 'review'] : ['base', 'items', 'sequence', 'duration', 'extras', 'review']);

/** @param {any} draft @param {WizardStep} step @returns {WizardStep} */
export const nextWizardStep = (draft, step) => {
  const steps = wizardSteps(draft);
  return steps[Math.min(steps.indexOf(step) + 1, steps.length - 1)];
};

const dateText = (/** @type {string} */ iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const n1 = (/** @type {number} */ x, d = 2) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: d }).format(x);
const n0 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const n2 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);

/**
 * Auswahl „Beginnen mit“: leer oder eine vorhandene Ration, die der Gruppe zuerst.
 * @param {Ration} draft @param {MasterData} master @param {string} sourceId
 */
export function rationSourceField(draft, master, sourceId) {
  const all = activeEntities(master.ration).sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1));
  const option = (/** @type {any} */ r) => `<option value="${esc(r.id)}" ${r.id === sourceId ? 'selected' : ''}>${esc(r.name)} (${esc(dateText(r.validFrom ?? '').replace(/\d\d(\d\d)$/, '$1'))})</option>`;
  const own = all.filter((r) => r.groupId === draft.groupId);
  const others = all.filter((r) => r.groupId !== draft.groupId);
  if (!all.length) return '';
  return `<label class="input"><span class="label">${tr('Beginnen mit')}</span>
      <select data-ration-source>
        <option value="" ${sourceId ? '' : 'selected'}>${tr('leerer Ration')}</option>
        ${own.length ? `<optgroup label="Rationen dieser Gruppe">${own.map(option).join('')}</optgroup>` : ''}
        ${others.length ? `<optgroup label="Rationen anderer Gruppen">${others.map(option).join('')}</optgroup>` : ''}
      </select></label>`;
}

/** Welche Ration löst die neue ab? @param {{name:string, endsOn:string|null}|null} replaced @param {string} validFrom */
export function replacedText(replaced, validFrom) {
  if (!replaced) return '';
  return replaced.endsOn ? tr('Löst ab {date} „{name}“ ab. Diese gilt noch bis {date2}.', { date: dateText(validFrom), name: replaced.name, date2: dateText(replaced.endsOn) }) : tr('Ersetzt „{name}“, die am selben Tag beginnt.', { name: replaced.name });
}

/** Name einer Position @param {any} item @param {MasterData} master */
const itemName = (item, master) => (item.kind === 'category' ? tr('{name} (frei)', { name: item.categoryId && master.feedCategory[item.categoryId] ? categoryPath(item.categoryId, master.feedCategory) : tr('Kategorie') }) : master.feed[item.feedId]?.name ?? '?');

/**
 * Mitlaufend beim Eintragen: kg TM und FM je Tier und Tag. Positionen ohne Futtermittel oder Menge fehlen noch.
 * @param {Ration} draft @param {MasterData} master
 */
export function renderPerAnimal(draft, master) {
  const ready = draft.items.filter((/** @type {any} */ i) => (i.kind === 'feed' ? master.feed[i.feedId] && i.amount?.value > 0 : i.kind === 'category' && i.categoryId && i.target?.value > 0));
  const open = draft.items.length - ready.length;
  let rows;
  try { rows = rationPerAnimal({ ...draft, items: ready }, master.feed); } catch { rows = null; }
  if (!ready.length || !rows || rows.some((r) => !Number.isFinite(r.dmKg))) return `<p class="muted">${tr('Sobald Mengen eingetragen sind, steht hier die Menge je Tier und Tag.')}</p>`;
  const sum = (/** @type {'dmKg'|'fmKg'} */ k) => rows.reduce((s, r) => s + r[k], 0);
  return `<table class="targets">
      <thead><tr><th>${tr('Je Tier und Tag')}</th><th class="num">${tr('kg FM')}</th><th class="num">${tr('kg TM')}</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><td>${esc(itemName(ready[i], master))}</td><td class="num">${n2(r.fmKg)}</td><td class="num">${n2(r.dmKg)}</td></tr>`).join('')}
        <tr class="total"><td>${tr('Gesamt')}</td><td class="num">${n2(sum('fmKg'))}</td><td class="num">${n2(sum('dmKg'))}</td></tr></tbody></table>
    ${open ? `<p class="muted small">${open === 1 ? tr('Eine Position ist noch unvollständig und nicht mitgerechnet.') : tr('{count} Positionen sind noch unvollständig und nicht mitgerechnet.', { count: open })}</p>` : ''}`;
}

/** Ein Schritt der Beladereihenfolge als Text @param {any} step @param {Ration} draft @param {MasterData} master */
function stepText(step, draft, master) {
  if (step.kind === 'instruction') return step.text ?? '';
  if (step.kind === 'timer') return `${step.label ?? ''}${step.targetSeconds > 0 ? `, ${n1(step.targetSeconds / 60, 1).replace(/,0$/, '')} min` : ''}`;
  const item = draft.items.find((x) => x.id === step.itemId);
  const q = step.quantity;
  const qty = q.type === 'range' ? `, ${n0(q.minFmKg)}–${n0(q.maxFmKg)} kg` : q.type === 'remainder' ? ', Rest' : q.fmKg !== undefined ? `, ${formatKg(q.fmKg)}` : '';
  return `${item ? itemName(item, master) : '?'}${qty}`;
}

/** Zusätzliches als Zeilen; bei Gruppen mit Weidegang auch, dass noch keine Weide eingetragen ist @param {any} draft @param {MasterData} master @param {boolean} [pastureGroup] */
function extraLines(draft, master, pastureGroup) {
  return [
    ...rationSupplements(draft).map((s) => `${master.feed[s.feedId]?.name ?? '?'}: ${/** @type {any} */ (s.amount)?.value > 0 ? tr('{amount} kg {basis} je Tier und Tag', { amount: n1(/** @type {any} */ (s.amount).value), basis: s.amount?.basis === 'dm' ? tr('TM') : tr('FM') }) : tr('Menge fehlt')}, ${s.mode === 'station' ? s.stationName || modeLabels().station : modeLabels().manual} (${master.feedGroup[s.groupId]?.name ?? '?'})`),
    ...rationPasture(draft).map((p) => tr('Weide {name}: {value} h am Tag, {value2} kg TM je Tier', { name: master.feedGroup[p.groupId]?.name ?? '?', value: n1(p.hoursPerDay, 1), value2: n1(p.dmKgPerAnimal) })),
    ...(rationCoGroups(draft).length ? [tr('Mitgefüttert: {name}', { name: rationCoGroups(draft).map((c) => master.feedGroup[c.groupId]?.name ?? '?').join(', ') })] : []),
    ...(pastureGroup && !rationPasture(draft).length ? [tr('Gruppe mit Weidegang, zurzeit keine Weide eingetragen')] : []),
  ];
}

/** Dauer und Restfutter in einer Zeile @param {any} draft */
const durationText = (draft) => `${tr('Für {value} Stunden, Restfutter-Zuschlag {percent}', { value: n1(draft.defaultIntervalHours ?? 24, 1).replace(/,0$/, ''), percent: formatPercent(draft.refusalAllowance).replace(' ', '\u00a0') })}${draft.adjustAllowance ? tr(', nach Resten angepasst') : ''}`;

/**
 * „Das kommt noch“: die übrigen Schritte mit dem, was ohne weitere Eingabe gilt. Antippen öffnet einen Schritt und führt danach hierher zurück.
 * @param {any} draft @param {WizardStep} step gezeigter Schritt @param {{master:MasterData, pastureGroup?:boolean}} info
 */
export function renderUpcoming(draft, step, info) {
  const { master } = info;
  const steps = wizardSteps(draft);
  const excluded = (draft.excludedBatchIds ?? []).length;
  const text = (/** @type {WizardStep} */ s) => ({
    items: () => draft.items.map((/** @type {any} */ i) => itemName(i, master)).join(', '),
    // Zeilen ohne gewähltes Futtermittel gehören noch nicht dazu
    sequence: () => draft.sequence.steps.map((/** @type {any} */ x) => stepText(x, draft, master)).filter((/** @type {string} */ t) => t && !t.startsWith('?')).join(', ') || tr('Wie bei den Futtermitteln eingetragen'),
    duration: () => durationText(draft),
    extras: () => [...extraLines(draft, master, info.pastureGroup), ...(excluded ? [tr('Ausgeschlossene Chargen: {value}', { value: excluded })] : [])].join('. ') || tr('Kraftfutter an der Station, Weide, mitgefütterte Gruppen: nichts eingetragen'),
    bales: () => ((draft.baleFeeds ?? []).length ? tr('Auswahl übernommen') : tr('Alle Ballen werden angeboten')),
  }[/** @type {'items'} */ (s)]?.() ?? '');
  return `<div class="upcoming"><h3>${tr('Das kommt noch')}</h3>
      <p class="muted small">${tr('So gilt es, wenn du nichts änderst. Antippen zum Ändern.')}</p>
      ${steps.slice(steps.indexOf(step) + 1, -1).map((s) => `<button class="step-line" data-action="ration-edit-step" data-step="${s}"><span class="seq-no">${steps.indexOf(s) + 1}</span><span class="row-main"><span class="row-name">${TITLES[s]}</span><span class="row-sub">${esc(text(s))}</span></span><span></span><span class="muted" aria-hidden="true">›</span></button>`).join('')}
      <button class="secondary big" data-action="ration-to-review">${tr('Passt so, direkt zum Prüfen ›')}</button></div>`;
}

/** Prüfseite: je Abschnitt eine Zusammenfassung mit „Ändern“ @param {any} draft @param {MasterData} master @param {{replaced:any, batches:any[], transitionFrom?:string, nutritionHtml?:string, pastureGroup?:boolean}} info */
function reviewBody(draft, master, info) {
  const block = (/** @type {WizardStep} */ step, /** @type {string} */ html) => reviewBlock(TITLES[step], html, 'ration-edit-step', step);
  const line = (/** @type {string} */ t) => `<p>${esc(t)}</p>`;
  const group = master.feedGroup[draft.groupId];
  const base = `<p><strong>${esc(draft.name)}</strong><br>${esc(group?.name ?? '')} · ${tr('gültig ab {date}', { date: esc(draft.validFrom ? dateText(draft.validFrom) : '?') })}</p>${info.replaced ? `<p class="muted small">${esc(replacedText(info.replaced, draft.validFrom))}</p>` : ''}${draft.transitionDays > 0 && info.transitionFrom ? line(`${draft.transitionDays === 1 ? tr('Übergang über 1 Tag aus „{name}“', { name: info.transitionFrom }) : tr('Übergang über {days} Tage aus „{name}“', { days: draft.transitionDays, name: info.transitionFrom })}`) : ''}`;
  const excluded = info.batches.filter((b) => (draft.excludedBatchIds ?? []).includes(b.id)).map((b) => b.name);
  const excludedLine = excluded.length ? line(tr('Ausgeschlossene Chargen: {list}', { list: excluded.join(', ') })) : '';
  if (isBaleRation(draft)) {
    const allowed = (draft.baleFeeds ?? []).filter((/** @type {any} */ x) => x.feedId || x.categoryId)
      .map((/** @type {any} */ x) => (x.categoryId ? tr('alle aus {name}', { name: master.feedCategory[x.categoryId] ? categoryPath(x.categoryId, master.feedCategory) : '?' }) : master.feed[x.feedId]?.name ?? '?'));
    return block('base', base) + block('bales', line(allowed.length ? allowed.join(', ') : tr('Alle Ballen werden angeboten.')) + excludedLine);
  }
  return block('base', base)
    + block('items', `<p class="muted small">${group ? tr('Zielgewichte für {count} Tiere', { count: group.animalCount }) : tr('Zielgewichte')}${tr(', mit Zuschlag und für die eingestellten Stunden')}</p>${renderRationPreview(draft, master)}${info.nutritionHtml ?? ''}`)
    + block('sequence', `<ol class="review-steps">${draft.sequence.steps.map((/** @type {any} */ s) => `<li>${esc(stepText(s, draft, master))}</li>`).join('')}</ol>`)
    + block('duration', line(durationText(draft)))
    + block('extras', (extraLines(draft, master, info.pastureGroup).map(line).join('') || (excluded.length ? '' : `<p class="muted">${tr('Nichts eingetragen.')}</p>`)) + excludedLine);
}

/** Gruppe mit Weidegang: Weide nur eintragen, solange sie draußen ist @param {any} draft @param {MasterData} master */
const pastureHint = (draft, master) => `<div class="extra-row"><p><strong>${tr('Weidegang: {name}', { name: esc(master.feedGroup[draft.groupId]?.name ?? '') })}</strong><br>${tr('Geht die Gruppe zurzeit raus?')}</p>
    <button class="secondary" data-action="ration-add-pasture" data-group="${esc(draft.groupId)}">${tr('Ja, Weide eintragen')}</button>
    <p class="muted small">${tr('Im Stall einfach weiter. Zu Beginn der Weidezeit trägst du sie in der Ration unter „Weide“ nach.')}</p></div>`;

/**
 * @param {any} draft
 * @param {{step:WizardStep, fromReview?:boolean, sourceId:string, problems:string[], master:MasterData, batches:any[], replaced:{name:string, endsOn:string|null}|null, transitionFrom?:string, entryAnimals?:number, nutritionHtml?:string, station?:boolean, pastureGroup?:boolean}} info
 *   `station`, `pastureGroup`: Gruppe mit Kraftfutterstation bzw. Weidegang laut Einrichtung
 */
export function renderRationWizard(draft, info) {
  const { step, master } = info;
  const steps = wizardSteps(draft);
  const no = steps.indexOf(step) + 1;
  const hasFeeds = activeEntities(master.feed).length > 0;
  const body = {
    base: () => `${rationModeSwitch(draft)}
      <div class="form">${rationBaseFields(draft, master, info.transitionFrom)}
        ${info.replaced ? `<p class="muted small">${esc(replacedText(info.replaced, draft.validFrom))}</p>` : ''}
        ${rationSourceField(draft, master, info.sourceId)}
        ${info.sourceId ? `<p class="muted small">${tr('Futtermittel, Mengen, Reihenfolge und Zusätzliches sind übernommen. Die alte Ration bleibt, wie sie ist.')}</p>` : ''}</div>
      ${info.sourceId && !info.fromReview ? renderUpcoming(draft, 'base', info) : ''}`,
    items: () => `<p class="muted small">${tr('Welche Futtermittel kommen in den Mischwagen, und wie viel davon am Tag?')}</p>
      ${rationItemFields(draft, master, info.entryAnimals)}
      ${hasFeeds ? '' : `<button class="secondary" data-action="new-feed">${tr('Futtermittel anlegen')}</button>`}
      ${info.station ? renderStationFields(draft, master) : ''}
      <div id="ration-animal">${renderPerAnimal(draft, master)}</div>
      ${info.fromReview || !draft.items.length ? '' : `<div id="ration-upcoming">${renderUpcoming(draft, 'items', info)}</div>`}
      <div id="ration-nutrition">${info.nutritionHtml ?? ''}</div>`,
    sequence: () => `<p class="muted small">${tr('In dieser Reihenfolge führt die App durch die Beladung.')}${draft.sequence.steps.length > 1 ? ` ${tr('Zum Umsortieren am Griff ≡ ziehen oder die Pfeile nutzen.')}` : ''}</p>${rationSequenceFields(draft, master)}`,
    duration: () => `<div class="form">${rationDurationFields(draft)}</div>
      <p class="muted small">${tr('Um den Zuschlag wird mehr geladen, als die Tiere fressen sollen. So wird der Trog nicht leer.')}</p>`,
    extras: () => `<p class="muted small">${tr('Alles hier ist freiwillig. Ohne Eingabe einfach weiter.')}</p>${info.pastureGroup && !rationPasture(draft).length ? pastureHint(draft, master) : ''}${renderRationExtras(draft, master)}${rationMoreFields(draft, master, info.batches)}`,
    bales: () => `<p class="muted small">${tr('Beim Vorlegen werden nur diese Ballen angeboten. Ohne Eintrag sind es alle.')}</p>${rationBaleFields(draft, master)}${rationMoreFields(draft, master, info.batches)}`,
    review: () => reviewBody(draft, master, info),
  }[step];
  return wizardFrame({ no, count: steps.length, title: TITLES[step], body: body(), problems: info.problems, fromReview: info.fromReview, asForm: 'ration-as-form', next: 'ration-next',
    save: { ok: tr('Speichern'), action: 'save-ration' }, cls: 'ration-form' });
}
