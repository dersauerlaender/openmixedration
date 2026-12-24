// Rationen bearbeiten: Prüfung mit verständlichen Meldungen und Änderungen an der Beladereihenfolge.
// Alle Funktionen sind rein und verändern ihre Eingaben nicht. Neue IDs werden übergeben.

import { isBaleRation, validateBaleFeeds } from './balerations.js';
import { validateCategoryItem, feedingTargets } from './ration.js';
import { activeRation, rationCoGroups, rationGroupIds } from './masterdata.js';
import { canCompensateAt } from './compensation.js';
import { MAX_TRANSITION_DAYS } from './transition.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').Feed} Feed */
/** @typedef {import('./types.js').LoadStep} LoadStep */
/** @typedef {import('./types.js').RationItem} RationItem */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const positive = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/**
 * Name einer Position für Meldungen.
 * @param {RationItem|undefined} item @param {Record<string, Feed>} feedsById
 */
function itemName(item, feedsById) {
  if (!item) return 'unbekannte Position';
  if (item.kind === 'feed') return feedsById[item.feedId]?.name ?? 'Position ohne Futtermittel';
  if (item.kind === 'category') return 'Kategorie-Position';
  return 'Ration als Baustein';
}

/**
 * Prüft eine Mengenangabe. Gibt eine Meldung ohne Präfix zurück oder null.
 * @param {import('./types.js').AmountSpec|undefined} spec
 * @param {string} what
 */
function checkAmount(spec, what) {
  if (!spec || !positive(spec.value)) return `${what} muss größer als 0 sein`;
  if (spec.per === 'group' && !(Number.isInteger(spec.referenceAnimalCount) && /** @type {number} */ (spec.referenceAnimalCount) >= 1)) {
    return `${what} für die Gruppe braucht die Tierzahl, auf die sie sich bezieht`;
  }
  return null;
}

/** @typedef {'base'|'items'|'sequence'|'duration'|'extras'|'bales'} RationSection Abschnitt der Ration, zu dem eine Meldung gehört */

/**
 * Prüft eine Ration vor dem Speichern, je Meldung mit dem Abschnitt, in dem man sie behebt. Leere Liste = in Ordnung.
 * Die Meldungen nennen Futtermittel und Schrittnummern, damit man sie in der Oberfläche zuordnen kann.
 * @param {Ration} ration
 * @param {Record<string, Feed>} feedsById
 * @param {Record<string, {id:string, name:string}>} groupsById
 * @param {Record<string, any>} [categoriesById] für Ballen-Rationen mit Kategorien
 * @returns {{section:RationSection, text:string}[]}
 */
export function rationProblems(ration, feedsById, groupsById, categoriesById = {}) {
  /** @type {{section:RationSection, text:string}[]} */
  const problems = [];
  const add = (/** @type {RationSection} */ section, /** @type {string} */ text) => { problems.push({ section, text }); };
  if (typeof ration.name !== 'string' || !ration.name.trim()) add('base', 'Bitte einen Namen eingeben.');
  const groupIds = rationGroupIds(ration);
  if (!groupIds.length || groupIds.some((g) => !groupsById[g])) add(ration.groupId && groupsById[ration.groupId] ? 'extras' : 'base', 'Bitte die Gruppe(n) auswählen.');
  for (const g of /** @type {any} */ (ration).coGroups ?? []) {
    if (g.groupId === ration.groupId) add('extras', 'Die Hauptgruppe kann nicht zusätzlich mitgefüttert werden.');
    else if (groupsById[g.groupId] && !(g.dmKgPerAnimal > 0)) add('extras', `${groupsById[g.groupId].name}: Bitte die Menge der Mischung je Tag angeben.`);
    if (groupsById[g.groupId] && g.refusalAllowance !== undefined && !(g.refusalAllowance >= 0 && g.refusalAllowance < 1)) {
      add('extras', `${groupsById[g.groupId].name}: Der Restfutter-Zuschlag muss zwischen 0 und 100 % liegen.`);
    }
  }
  if (typeof ration.validFrom !== 'string' || !DATE.test(ration.validFrom)) add('base', 'Bitte ein Datum für „Gültig ab“ eingeben.');
  const days = ration.transitionDays;
  if (days !== undefined && !isBaleRation(ration) && !(Number.isInteger(days) && days >= 0 && days <= MAX_TRANSITION_DAYS)) add('base', `Der Übergang muss zwischen 0 und ${MAX_TRANSITION_DAYS} ganzen Tagen liegen.`);
  // Ballen frei: keine Positionen und keine Beladung, nur erlaubte Futtermittel bzw. Kategorien
  if (isBaleRation(ration)) return [...problems, ...validateBaleFeeds(ration, feedsById, categoriesById).map((text) => ({ section: /** @type {const} */ ('bales'), text }))];
  if (!(typeof ration.refusalAllowance === 'number' && ration.refusalAllowance >= 0 && ration.refusalAllowance < 1)) {
    add('duration', 'Der Restfutter-Zuschlag muss zwischen 0 und 100 % liegen.');
  }
  if (ration.defaultIntervalHours !== undefined && !(positive(ration.defaultIntervalHours) && ration.defaultIntervalHours <= 240)) {
    add('duration', 'Die Stunden bis zur nächsten Fütterung müssen zwischen 0 und 240 liegen.');
  }
  if (!ration.items.length) {
    add('items', 'Die Ration braucht mindestens ein Futtermittel.');
    return problems;
  }

  // Positionen
  let itemsOk = true;
  for (const item of ration.items) {
    if (item.kind === 'feed') {
      if (!feedsById[item.feedId]) { add('items', 'Bitte für jede Position ein Futtermittel auswählen.'); itemsOk = false; continue; }
      const p = checkAmount(item.amount, 'Menge');
      if (p) { add('items', `${itemName(item, feedsById)}: ${p}.`); itemsOk = false; }
    } else if (item.kind === 'category') {
      const p = checkAmount(item.target, 'Ziel');
      if (p) { add('items', `Kategorie-Position: ${p}.`); itemsOk = false; continue; }
      if (item.feeds.some((f) => !feedsById[f.feedId])) { add('items', 'Kategorie-Position: unbekanntes Futtermittel.'); itemsOk = false; continue; }
      try {
        const r = validateCategoryItem(item, feedsById);
        r.errors.forEach((e) => add('items', `Kategorie-Position: ${e}.`));
        if (!r.valid) itemsOk = false;
      } catch (err) {
        add('items', `Kategorie-Position: ${err instanceof Error ? err.message : err}.`);
        itemsOk = false;
      }
    }
  }

  // Beladereihenfolge
  const itemsById = new Map(ration.items.map((i) => [i.id, i]));
  /** @type {Map<string, number[]>} Schrittnummern (ab 1) je Position */
  const stepNumbers = new Map();
  ration.sequence.steps.forEach((step, index) => {
    const no = index + 1;
    if (step.kind === 'instruction' && !step.text?.trim()) add('sequence', `Schritt ${no}: Anweisung ohne Text.`);
    if (/** @type {any} */ (step).compensate && !canCompensateAt(ration, step.id)) add('sequence', `Schritt ${no}: Ausgleich einer Fehlbeladung geht nur bei fester Menge eines Futtermittels und nicht beim letzten Ladeschritt.`);
    if (step.kind === 'timer') {
      if (!step.label?.trim()) add('sequence', `Schritt ${no}: Zeitschritt ohne Bezeichnung.`);
      if (!positive(step.targetSeconds)) add('sequence', `Schritt ${no}: Dauer muss größer als 0 sein.`);
    }
    if (step.kind !== 'load') return;
    if (!itemsById.has(step.itemId)) { add('sequence', `Schritt ${no}: gehört zu keiner Position.`); return; }
    stepNumbers.set(step.itemId, [...(stepNumbers.get(step.itemId) ?? []), no]);
  });
  for (const item of ration.items) {
    if (item.kind === 'ration') continue;
    const name = itemName(item, feedsById);
    const numbers = stepNumbers.get(item.id) ?? [];
    if (!numbers.length) { add('sequence', `${name} hat keinen Ladeschritt.`); continue; }
    numbers.forEach((no, i) => {
      const q = /** @type {import('./types.js').LoadLoadStep} */ (ration.sequence.steps[no - 1]).quantity;
      const label = `Schritt ${no} (${name})`;
      if (q.type === 'remainder' && (i !== numbers.length - 1 || numbers.length < 2)) add('sequence', `${label}: „Rest“ geht nur als letzter von mehreren Schritten.`);
      if (q.type === 'fixed' && q.fmKg === undefined && numbers.length > 1) add('sequence', `${label}: Die Position ist aufgeteilt, bitte eine Menge oder einen Bereich angeben.`);
      if (q.type === 'fixed' && q.fmKg !== undefined && !positive(q.fmKg)) add('sequence', `${label}: Menge muss größer als 0 sein.`);
      if (q.type === 'range' && !(Number.isFinite(q.minFmKg) && Number.isFinite(q.maxFmKg) && q.minFmKg >= 0 && q.maxFmKg > 0 && q.maxFmKg >= q.minFmKg)) {
        add('sequence', `${label}: Bereich bitte mit „von“ kleiner oder gleich „bis“ angeben.`);
      }
    });
  }

  // Zum Schluss: lässt sich die Ration rechnen? (z. B. „je 1000 kg Mischung“ ohne übrige Mischung)
  if (itemsOk) {
    try {
      feedingTargets(ration, feedsById, { animalCount: 1 });
    } catch (err) {
      // Bei ungültigem Zuschlag liegt es daran, nicht an den Futtermitteln
      add(problems.some((p) => p.section === 'duration') ? 'duration' : 'items', `Die Ration lässt sich nicht berechnen: ${err instanceof Error ? err.message : err}`);
    }
  }
  return problems;
}

/**
 * Meldungen ohne Abschnitt, siehe rationProblems.
 * @param {Ration} ration @param {Record<string, Feed>} feedsById @param {Record<string, {id:string, name:string}>} groupsById @param {Record<string, any>} [categoriesById]
 * @returns {string[]}
 */
export const validateRation = (ration, feedsById, groupsById, categoriesById = {}) => rationProblems(ration, feedsById, groupsById, categoriesById).map((p) => p.text);

/** @param {Ration} ration @param {LoadStep[]} steps @returns {Ration} */
const withSteps = (ration, steps) => ({ ...structuredClone(ration), sequence: { ...structuredClone(ration.sequence), steps } });

/**
 * Hat eine Position nur noch einen Ladeschritt, wird er wieder zur ganzen Menge.
 * @param {LoadStep[]} steps
 */
function normalizeSingles(steps) {
  /** @type {Map<string, number>} */
  const count = new Map();
  for (const s of steps) if (s.kind === 'load') count.set(s.itemId, (count.get(s.itemId) ?? 0) + 1);
  return steps.map((s) => (s.kind === 'load' && count.get(s.itemId) === 1 && s.quantity.type !== 'fixed' ? { ...s, quantity: { type: /** @type {const} */ ('fixed') } } : s));
}

/**
 * Beladereihenfolge an die Positionen anpassen: Ladeschritte entfernter Positionen fallen weg, neue Positionen
 * bekommen einen Ladeschritt mit der ganzen Menge vor den abschließenden Anweisungen und Zeitschritten.
 * @param {Ration} ration
 * @param {() => string} newId
 * @returns {Ration}
 */
export function syncSequence(ration, newId) {
  const itemIds = new Set(ration.items.filter((i) => i.kind !== 'ration').map((i) => i.id));
  let steps = ration.sequence.steps.filter((s) => s.kind !== 'load' || itemIds.has(s.itemId)).map((s) => structuredClone(s));
  const covered = new Set(steps.filter((s) => s.kind === 'load').map((s) => /** @type {any} */ (s).itemId));
  const lastLoad = steps.map((s) => s.kind).lastIndexOf('load');
  const insertAt = lastLoad + 1;
  /** @type {LoadStep[]} */
  const added = [...itemIds].filter((id) => !covered.has(id)).map((itemId) => ({ kind: 'load', id: newId(), itemId, quantity: { type: 'fixed' } }));
  steps = normalizeSingles([...steps.slice(0, insertAt), ...added, ...steps.slice(insertAt)]);
  return withSteps(ration, steps);
}

/**
 * Ladeschritt aufteilen: Der Schritt wird zum Bereich (Werte noch einzugeben), direkt dahinter kommt ein
 * Rest-Schritt derselben Position.
 * @param {Ration} ration
 * @param {string} stepId
 * @param {string} newId ID des Rest-Schritts
 * @returns {Ration}
 */
export function splitStep(ration, stepId, newId) {
  const index = ration.sequence.steps.findIndex((s) => s.id === stepId);
  const step = ration.sequence.steps[index];
  if (!step || step.kind !== 'load') throw new Error('Nur ein Ladeschritt lässt sich aufteilen');
  const steps = structuredClone(ration.sequence.steps);
  // War der Schritt ein Rest, übernimmt der neue Schritt diese Rolle
  steps[index] = { ...step, quantity: { type: 'range', minFmKg: NaN, maxFmKg: NaN } };
  /** @type {LoadStep} */
  const rest = { kind: 'load', id: newId, itemId: step.itemId, quantity: { type: 'remainder' } };
  steps.splice(index + 1, 0, rest);
  // Frühere Schritte derselben Position, die noch „ganze Menge“ sind, brauchen jetzt eine Menge: als Bereich
  return withSteps(ration, steps.map((s, i) => (i < index && s.kind === 'load' && s.itemId === step.itemId && s.quantity.type === 'fixed' && s.quantity.fmKg === undefined
    ? { ...s, quantity: { type: 'range', minFmKg: NaN, maxFmKg: NaN } } : s)));
}

/**
 * Schritt um delta Stellen verschieben (an den Enden bleibt er stehen).
 * @param {Ration} ration @param {string} stepId @param {number} delta
 */
export function moveStep(ration, stepId, delta) {
  const steps = structuredClone(ration.sequence.steps);
  const from = steps.findIndex((s) => s.id === stepId);
  const to = Math.max(0, Math.min(steps.length - 1, from + delta));
  if (from < 0 || from === to) return withSteps(ration, steps);
  const [step] = steps.splice(from, 1);
  steps.splice(to, 0, step);
  return withSteps(ration, steps);
}

/**
 * Schritt entfernen. Bleibt für eine Position nur ein Ladeschritt, wird er wieder zur ganzen Menge.
 * @param {Ration} ration @param {string} stepId
 */
export function removeStep(ration, stepId) {
  return withSteps(ration, normalizeSingles(structuredClone(ration.sequence.steps.filter((s) => s.id !== stepId))));
}

/**
 * Neue Ration aus einer bestehenden, samt Beladereihenfolge. Enddatum, Archivierung und Übergang werden nicht übernommen.
 * @param {Ration & {archived?: boolean}} ration
 * @param {{id:string, name:string, validFrom:string}} input
 * @returns {Ration}
 */
export function copyRation(ration, { id, name, validFrom }) {
  const { validTo, archived, transitionDays, ...rest } = structuredClone(ration);
  return { ...rest, id, name, validFrom };
}

/**
 * Neue Ration nach einer Vorlage, auch für eine andere Gruppe: Zufütterung und Weide der bisherigen Hauptgruppe gelten dann
 * für die neue. Ist die neue Hauptgruppe in der Vorlage mitgefüttert, entfallen ihre Angaben dort.
 * @param {any} source @param {{id:string, name:string, validFrom:string, groupId:string}} input
 * @returns {any}
 */
export function rationFromTemplate(source, { id, name, validFrom, groupId }) {
  const { virtual, ...r } = /** @type {any} */ (copyRation(source, { id, name, validFrom }));
  if (r.groupId === groupId) return r;
  const move = (/** @type {any[]|undefined} */ list) => list?.filter((x) => x.groupId !== groupId).map((x) => (x.groupId === source.groupId ? { ...x, groupId } : x));
  const co = rationCoGroups(r).filter((g) => g.groupId !== groupId);
  delete r.groupIds;
  return { ...r, groupId, coGroups: co.length ? co : undefined, supplements: move(r.supplements), pasture: move(r.pasture) };
}

/**
 * Welche Ration der Gruppe löst eine neue mit diesem Startdatum ab? `endsOn`: ihr letzter Tag, null bei gleichem Start.
 * @param {Record<string, any>} rations @param {{id:string, groupId:string, validFrom:string}} draft
 * @returns {{name:string, endsOn:string|null}|null}
 */
export function replacedRation(rations, draft) {
  if (!DATE.test(draft.validFrom ?? '')) return null;
  const own = Object.fromEntries(Object.entries(rations).filter(([id, r]) => id !== draft.id && r.groupId === draft.groupId));
  const old = activeRation(own, draft.groupId, draft.validFrom);
  if (!old) return null;
  return { name: old.name, endsOn: old.validFrom === draft.validFrom ? null : new Date(Date.parse(`${draft.validFrom}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) };
}
