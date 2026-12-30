// Rationen bearbeiten: neuer Entwurf, Kopie, Änderungen am Entwurf, Speichern und Archivieren.
// Geprüft wird im Kern (validateRation); gespeichert als Stammdaten-Änderung.

import { tr } from './i18n.js';
import { applyPasture, canCompensateAt, farmSetupOf, canFeedAlone, coGroupDmPerAnimal, copyRation, feedingTargets, rationCoGroups, rationSupplements, rationProblems, rationFromTemplate, validateRationExtras, isBaleRation, rationAllowsBatch, transitionState, pastureFullProblems, suggestedPastureFactors, validatePastureEffect } from '../core/index.js';
import { batchName } from './stock-view.js';
import { confirmDialog } from './dialog.js';
import { uuidv7 } from './ids.js';
import { commitMasterData, saveMasterData } from './masterdata-actions.js';
import { afterPop, allFeeds, currentStock, goBack, goBackTimes, isWizardView, openView, openViews, rationOfGroup, reloadEvents, state, todayLocal, trackDraft, update, wizardDepth, masterAtOpen } from './runtime.js';
import { tabOfProblem } from './ration-tabs.js';
import { nextWizardStep } from './ration-wizard.js';
import { localKey, RATION_AS_FORM } from './settings.js';
import { applyGroupDefaults } from './start-setup.js';
import { isWide } from './wide.js';

/** Dieses Gerät legt Rationen lieber in der Maske an („Alles auf einer Seite“) */
const FORM_KEY = localKey(RATION_AS_FORM);
// Ohne eigene Wahl am PC die Maske: Dort stehen die Kennzahlen daneben, und alles passt auf eine Seite
const prefersForm = () => { try { const v = localStorage.getItem(FORM_KEY); return v === null ? isWide() : v === '1'; } catch { return isWide(); } };
const setPrefersForm = (/** @type {boolean} */ on) => { try { localStorage.setItem(FORM_KEY, on ? '1' : '0'); } catch { /* privater Modus */ } };

/** Leerer Entwurf mit den Vorgaben der bisherigen Ration @param {string} groupId @param {'bales'} [mode] @returns {any} */
function emptyRation(groupId, mode) {
  const current = rationOfGroup(groupId);
  const bales = mode === 'bales' || isBaleRation(current);
  const setup = farmSetupOf(state.master);
  return {
    id: uuidv7(), groupId, name: '', validFrom: todayLocal(),
    refusalAllowance: current?.refusalAllowance ?? setup.refusalAllowance ?? 0, ...(current?.adjustAllowance ? { adjustAllowance: true } : {}), defaultIntervalHours: current?.defaultIntervalHours ?? 24,
    items: [], sequence: { free: false, timing: false, steps: [] },
    // Gruppe bekommt gerade Ballen frei: neue Ration gleicher Art vorschlagen
    ...(bales ? { mode: 'bales', baleFeeds: [] } : {}),
    // Gruppe mit Kraftfutterstation (Einrichtung): Zeile dafür vorbereiten
    ...(!bales && setup.stationGroupIds.includes(groupId) ? { supplements: [{ id: uuidv7(), groupId, feedId: setup.stationFeedId ?? '', mode: 'station', stationName: '', storageId: '', amount: { value: NaN, basis: 'fm', per: 'animal' } }] } : {}),
  };
}

/** Vorschlag für den Namen: Gruppe und Startmonat, bei schon vergebenem Namen mit Tag @param {string} groupId @param {string} validFrom */
function suggestRationName(groupId, validFrom) {
  const group = state.master.feedGroup[groupId]?.name;
  if (!group || !/^\d{4}-\d{2}-\d{2}$/.test(validFrom ?? '')) return '';
  const date = (/** @type {Intl.DateTimeFormatOptions} */ o) => new Intl.DateTimeFormat('de-DE', { ...o, timeZone: 'UTC' }).format(new Date(`${validFrom}T00:00:00Z`));
  const name = `${group} ${date({ month: 'short', year: 'numeric' })}`;
  return Object.values(state.master.ration).some((r) => r.name === name) ? `${group} ${date({ day: '2-digit', month: '2-digit', year: 'numeric' })}` : name;
}

/** Fachlicher Inhalt ohne Name, Gruppe und Start: zeigt, ob schon etwas eingetragen ist @param {any} d */
const contentOf = (d) => JSON.stringify({ ...d, id: undefined, name: undefined, groupId: undefined, validFrom: undefined });
const isTouched = (/** @type {any} */ v) => contentOf(v.draft) !== v.flow.baseline;

/** Vorgabe beim Anlegen: die gültige eigene Ration der Gruppe, sonst leer @param {string} groupId @param {'bales'} [mode] */
function defaultSource(groupId, mode) {
  const r = rationOfGroup(groupId);
  return r && r.groupId === groupId && (mode !== 'bales' || isBaleRation(r)) ? r.id : '';
}

/** Entwurf mit Vorlage (oder leer) neu beginnen; Name und Start bleiben @param {any} v @param {string} sourceId @param {'bales'} [mode] */
function applySource(v, sourceId, mode) {
  const { groupId, name, validFrom } = v.draft;
  const source = state.master.ration[sourceId];
  v.draft = source ? rationFromTemplate(source, { id: uuidv7(), name, validFrom, groupId }) : { ...emptyRation(groupId, mode), name, validFrom };
  v.entryAnimals = undefined;
  Object.assign(v.flow, { sourceId: source ? sourceId : '', baseline: contentOf(v.draft) });
}

/** Vorgeschlagenen Namen nachziehen, solange er nicht von Hand geändert ist @param {any} v */
function refreshName(v) {
  const name = suggestRationName(v.draft.groupId, v.draft.validFrom);
  if ((v.draft.name ?? '') === v.flow.autoName) v.draft.name = name;
  v.flow.autoName = name;
}

/** Neue Ration: Eingabehilfe, oder die Maske, wenn dieses Gerät sie bevorzugt @param {string} groupId @param {'bales'} [mode] Art vorgeben (z. B. aus dem Ballenformular) */
export function newRationDraft(groupId, mode) {
  const v = /** @type {any} */ ({ kind: 'ration', draft: emptyRation(groupId, mode), problems: [], flow: { sourceId: '', baseline: '', autoName: '' } });
  applySource(v, defaultSource(groupId, mode), mode);
  refreshName(v);
  if (!prefersForm()) v.step = 'base';
  openView(v);
}

/** Vorlage gewählt; schon Eingetragenes nur nach Rückfrage überschreiben @param {string} sourceId */
export async function chooseRationSource(sourceId) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration' || !v.flow) return;
  const ok = !isTouched(v) || await confirmDialog(tr('Deine bisherigen Eingaben werden durch die Auswahl ersetzt.'), { ok: tr('Ersetzen') });
  update(() => { if (ok) applySource(v, sourceId, isBaleRation(v.draft) ? 'bales' : undefined); });
}

/** Gruppe oder Start beim Anlegen geändert @param {string} field @param {string} before vorige Gruppe */
export function rationBaseChanged(field, before) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration' || !v.flow) return;
  if (field === 'groupId' && before !== v.draft.groupId) {
    // Noch nichts eingetragen: mit der Ration der neuen Gruppe beginnen. Sonst den Entwurf auf die neue Gruppe umstellen.
    if (!isTouched(v)) applySource(v, defaultSource(v.draft.groupId));
    else v.draft = rationFromTemplate({ ...v.draft, groupId: before }, { id: v.draft.id, name: v.draft.name, validFrom: v.draft.validFrom, groupId: v.draft.groupId });
  }
  refreshName(v);
}

/** Steht das Kraftfutter der Station schon im Schritt „Futtermittel“? Bei Gruppen mit Station laut Einrichtung @param {any} draft */
export const stationInItems = (draft) => farmSetupOf(state.master).stationGroupIds.includes(draft.groupId);

/** Weiter: nur den gezeigten Schritt prüfen; die Station zählt zu dem Schritt, in dem sie zuerst steht @param {import('./ration-wizard.js').WizardStep} [to] statt des nächsten */
export function nextRationStep(to) {
  const v = /** @type {any} */ (state.view);
  if (!isWizardView(v)) return;
  const problems = problemsOf(normalizeRation(v.draft)).filter((p) => p.section === v.step || (v.step === 'items' && stationInItems(v.draft) && p.section === 'extras' && p.text.startsWith(tr('Zufütterung')))).map((p) => p.text);
  if (problems.length) { update(() => { v.problems = problems; }); window.scrollTo(0, 0); return; }
  v.problems = [];
  if (v.fromReview) return goBack();
  openRationStep(to ?? nextWizardStep(v.draft, v.step));
}

/** @param {import('./ration-wizard.js').WizardStep} step @param {boolean} [fromReview] danach dorthin zurück: zum Prüfen oder zu „Das kommt noch“ */
export function openRationStep(step, fromReview = false) {
  const v = /** @type {any} */ (state.view);
  if (!isWizardView(v)) return;
  update(() => openView({ ...v, step, fromReview, problems: [] }));
}

/** „Alles auf einer Seite“: gleicher Entwurf in der Maske; das Gerät merkt sich die Wahl */
export function rationAsForm() {
  if (!isWizardView(state.view)) return;
  setPrefersForm(true);
  const toForm = () => update(() => { const v = /** @type {any} */ (state.view); if (isWizardView(v)) { delete v.step; delete v.fromReview; } });
  const depth = wizardDepth();
  if (depth === 1) { toForm(); window.scrollTo(0, 0); return; }
  afterPop(toForm);
  goBackTimes(depth - 1);
}

/** „Schritt für Schritt“: aus der Maske in die Eingabehilfe */
export function rationAsWizard() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration' || !v.flow) return;
  setPrefersForm(false);
  update(() => { v.step = 'base'; v.problems = []; });
  window.scrollTo(0, 0);
}

/** Wurde in der Eingabehilfe schon etwas eingegeben, das noch nicht gespeichert ist? @param {any} v */
export const rationWizardTouched = (v) => !!v.flow && !v.flow.done && (isTouched(v) || (v.draft.name ?? '') !== v.flow.autoName);

/** Eingabehilfe mit Eingaben verlassen: erst nachfragen @param {any} v @returns {boolean} true = Ansicht bleibt vorerst */
export function holdRationWizard(v) {
  if (!isWizardView(v) || v.fromReview || !rationWizardTouched(v)) return false;
  confirmDialog(tr('Neue Ration verwerfen? Deine Eingaben gehen verloren.'), { ok: tr('Verwerfen'), cancel: tr('Weiter bearbeiten'), danger: true }).then((ok) => {
    if (!ok || state.view !== v) return;
    v.flow.done = true;
    goBack();
  });
  return true;
}

export function copyRationDraft() {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const source = state.master.ration[v.id];
  state.view = { kind: 'ration', draft: copyRation(source, { id: uuidv7(), name: `${source.name} (Kopie)`, validFrom: todayLocal() }), problems: [] };
  trackDraft(state.view);
  state.message = tr('Kopie angelegt, noch nicht gespeichert. Bitte Name und „Gültig ab“ prüfen.');
  window.scrollTo(0, 0);
}

/** Entwurf strukturell ändern und neu zeichnen @param {(d: import('../core/types.js').Ration) => import('../core/types.js').Ration} fn */
export function editDraft(fn) {
  const v = state.view;
  if (v?.kind !== 'ration') return;
  update(() => { v.draft = fn(v.draft); });
}

/**
 * Entwurf so, wie er gespeichert wird: leere Angaben weg, Mengen mitgefütterter Gruppen in kg TM je Tier.
 * @param {any} input @returns {any}
 */
function normalizeRation(input) {
  const draft = { ...input, name: (input.name ?? '').trim() };
  draft.excludedBatchIds = draft.excludedBatchIds?.length ? draft.excludedBatchIds : undefined;
  // Leeres Feld oder 0: sofort umstellen
  if (!draft.transitionDays) draft.transitionDays = undefined;
  if (isBaleRation(draft)) {
    // Ballen frei: keine Positionen, keine Beladung, kein Restfutter-Zuschlag
    Object.assign(draft, { items: [], sequence: { free: false, timing: false, steps: [] }, refusalAllowance: 0, adjustAllowance: undefined, coGroups: undefined, supplements: undefined, pasture: undefined, defaultIntervalHours: undefined, transitionDays: undefined, pastureEffect: undefined });
    draft.baleFeeds = (draft.baleFeeds ?? []).filter((/** @type {any} */ x) => x.feedId || x.categoryId);
    return draft;
  }
  draft.mode = undefined;
  draft.baleFeeds = undefined;
  // Mitgefütterte Gruppen: Eingabe kg FM je Gruppe in kg TM je Tier umrechnen (TM bleibt bei TS-Änderungen gleich)
  const co = rationCoGroups(draft).filter((g) => g.groupId !== draft.groupId).map((/** @type {any} */ g) => {
    const out = { groupId: g.groupId, dmKgPerAnimal: g.dmKgPerAnimal, referenceAnimalCount: g.referenceAnimalCount, canFeedAlone: g.canFeedAlone,
      ...(g.refusalAllowance ? { refusalAllowance: g.refusalAllowance } : {}), ...(g.adjustAllowance ? { adjustAllowance: true } : {}) };
    if (g.inputFmKg !== undefined) {
      try { out.dmKgPerAnimal = g.inputFmKg > 0 ? coGroupDmPerAnimal(draft, allFeeds(), { fmKg: g.inputFmKg, animalCount: g.referenceAnimalCount }) : 0; } catch { out.dmKgPerAnimal = 0; }
    } else if (out.dmKgPerAnimal === undefined) {
      // ältere Fassung ohne Menge: gleiche Menge je Tier wie die Hauptgruppe
      try { out.dmKgPerAnimal = feedingTargets(draft, allFeeds(), { animalCount: 1, refusalAllowance: 0, hours: 24 }).totalDmKg; } catch { out.dmKgPerAnimal = 0; }
    }
    return out;
  });
  draft.coGroups = co.length ? co : undefined;
  delete draft.groupIds;
  // Zufütterung und Weide: leere Angaben weglassen
  const sup = rationSupplements(draft).map((/** @type {any} */ x) => ({ ...x, stationName: x.mode === 'station' ? x.stationName?.trim() || undefined : undefined, storageId: x.storageId || undefined }));
  draft.supplements = sup.length ? sup : undefined;
  draft.pasture = draft.pasture?.length ? draft.pasture : undefined;
  if (draft.pastureEffect) {
    const e = draft.pastureEffect;
    // Leere Felder: Vorgabe 1 bzw. 0; Werte entfernter Positionen weglassen
    const factors = e.factors && Object.fromEntries(draft.items.filter((/** @type {any} */ i) => i.id in e.factors && !Number.isNaN(e.factors[i.id])).map((/** @type {any} */ i) => [i.id, e.factors[i.id]]));
    draft.pastureEffect = { ...e, perKg: Number.isNaN(e.perKg) ? undefined : e.perKg, factors, fullDmKg: Number.isNaN(e.fullDmKg) ? undefined : e.fullDmKg };
  }
  return draft;
}

/** Meldungen mit Abschnitt für einen Entwurf aus normalizeRation @param {any} draft @returns {{section:string, text:string}[]} */
const problemsOf = (draft) => (isBaleRation(draft) ? rationProblems(draft, allFeeds(), state.master.feedGroup, state.master.feedCategory)
  : [...rationProblems(draft, allFeeds(), state.master.feedGroup), ...validateRationExtras(draft, allFeeds(), state.master.storage).map((text) => ({ section: 'extras', text })),
    ...validatePastureEffect(draft, allFeeds(), state.master.feedGroup).map((text) => ({ section: 'extras', text }))]);

/** Ration bei voller Weide bearbeiten; der Entwurf der Ration darunter bekommt sie beim Übernehmen */
export function openFullPasture() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration' || !v.draft.pastureEffect) return;
  const { id, groupId, name, validFrom, refusalAllowance, defaultIntervalHours, items, sequence } = v.draft;
  const full = v.draft.pastureEffect.full ?? { items, sequence };
  update(() => openView(/** @type {any} */ ({ kind: 'ration', fullPasture: true, parent: v, problems: [], draft: { id, groupId, name, validFrom, refusalAllowance, defaultIntervalHours, ...structuredClone(full) } })));
}

/** @param {any} v */
function saveFullPasture(v) {
  // „Fehlbeladung ausgleichen“ aus der Vorlage geht am letzten Ladeschritt nicht mehr, wenn dahinter Futter weggefallen ist
  const steps = v.draft.sequence.steps.map((/** @type {any} */ s) => { if (!s.compensate || canCompensateAt(v.draft, s.id)) return s; const { compensate, ...rest } = s; return rest; });
  const full = { items: v.draft.items, sequence: { ...v.draft.sequence, steps } };
  const problems = pastureFullProblems(v.draft, full, allFeeds(), state.master.feedGroup);
  if (problems.length) { update(() => { v.problems = problems; }); window.scrollTo(0, 0); return; }
  v.parent.draft.pastureEffect = { ...v.parent.draft.pastureEffect, full };
  goBack();
}

/** Weide einer Ration schnell ändern, z. B. vor dem Beladen @param {string} id */
export function openPasture(id) {
  const ration = /** @type {any} */ (state.master.ration[id]);
  if (!ration?.pasture?.length) return;
  update(() => openView(/** @type {any} */ ({ kind: 'pasture', id, draft: { pasture: structuredClone(ration.pasture) }, problems: [] })));
}

/** Wirkung der eingegebenen Weide auf die Mischung (rechnet der Kern) @param {any} v */
export const pasturePreview = (v) => applyPasture({ ...state.master.ration[v.id], pasture: v.draft.pasture.filter((/** @type {any} */ p) => p.dmKgPerAnimal > 0) }, allFeeds()).pastureApplied;

/** @param {any} pasture undefined = keine Weide mehr @param {string} message */
async function storePasture(pasture, message) {
  const v = /** @type {any} */ (state.view);
  const ration = masterAtOpen(v, 'ration', v.id);
  try {
    await saveMasterData('ration', ration, { ...ration, pasture });
    await reloadEvents();
    state.message = message;
    goBack();
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err }); });
  }
}

export async function savePasture() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'pasture') return;
  const next = { ...state.master.ration[v.id], pasture: v.draft.pasture };
  // Nur Meldungen zur Weide: Der Rest der Ration ist hier nicht zu ändern
  const problems = [...validateRationExtras(next, allFeeds(), state.master.storage), ...validatePastureEffect(next, allFeeds(), state.master.feedGroup)].filter((t) => t.startsWith(tr('Weide')));
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await storePasture(v.draft.pasture, tr('Weide gespeichert.'));
}

export async function stopPasture() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'pasture') return;
  if (!(await confirmDialog(tr('Weide beenden? Ab jetzt gilt die volle Mischration. Gespeicherte Fütterungen bleiben, wie sie sind.'), { ok: tr('Weide beenden') }))) return;
  await storePasture(undefined, tr('Weide beendet, die volle Mischration gilt.'));
}

/** Wirkung der Weide wählen, mit Vorgaben @param {string} mode */
export function setPastureMode(mode) {
  editDraft((d) => {
    const x = /** @type {any} */ (d);
    const e = x.pastureEffect ?? {};
    x.pastureEffect = { ...e, mode, ...(mode === 'even' ? { perKg: e.perKg ?? 1 } : mode === 'feeds' ? { factors: e.factors ?? {} } : mode === 'between' ? { fullDmKg: e.fullDmKg ?? 12 } : {}) };
    return d;
  });
}

/** Empfohlene Werte je Futtermittel eintragen */
export function suggestPastureFactors() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration') return;
  try {
    const { factors } = suggestedPastureFactors(v.draft, allFeeds());
    editDraft((d) => { const x = /** @type {any} */ (d); x.pastureEffect = { ...x.pastureEffect, factors }; return d; });
    if (!Object.values(factors).some((f) => f > 0)) update(() => { state.message = tr('Keine Empfehlung möglich: Bitte zuerst bei den Futtermitteln die Kategorie wählen.'); });
  } catch {
    update(() => { state.message = tr('Bitte zuerst alle Futtermittel und Mengen der Ration eintragen.'); });
  }
}

export async function saveRation() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration') return;
  if (v.fullPasture) return saveFullPasture(v);
  const draft = normalizeRation(v.draft);
  // Übernommene Ballen-Ration (aus „Ballen nach Bedarf“): wird jetzt eine eigene Ration
  const fromDerived = !!draft.virtual;
  if (fromDerived) { draft.id = uuidv7(); delete draft.virtual; }
  const problems = problemsOf(draft);
  if (problems.length) {
    // Am Handy zum Bereich mit dem ersten Fehler
    update(() => { v.problems = problems.map((p) => p.text); v.tab = tabOfProblem(problems[0]); });
    window.scrollTo(0, 0);
    return;
  }
  const before = fromDerived ? undefined : masterAtOpen(v, 'ration', draft.id);
  if (v.flow) v.flow.done = true;
  // Aus „Neue Beladung“ geöffnet: Die dort gewählten Stunden bleiben, außer die Ration bekommt einen neuen Abstand
  const { groupId, hours, hoursExact } = state.setup;
  const keepHours = openViews().some((x) => x.kind === 'setup') && before?.defaultIntervalHours === draft.defaultIntervalHours;
  await commitMasterData('ration', before, draft, { kind: 'rations' }, tr('„{name}“ gespeichert.', { name: draft.name }), wizardDepth());
  // Starteinstellungen an die (neue) gültige Ration der gewählten Gruppe anpassen
  if (state.setup.groupId === draft.groupId) update(() => {
    applyGroupDefaults(draft.groupId);
    if (keepHours && groupId === draft.groupId) Object.assign(state.setup, { hours, ...(hoursExact ? { hoursExact } : {}) });
  });
}

/** Laufenden Übergang der gewählten Gruppe beenden: ab sofort gilt voll die neue Ration (Korrektur der Ration) */
export async function endTransition() {
  const ration = state.setup.groupId ? rationOfGroup(state.setup.groupId) : undefined;
  if (!ration) return;
  if (!(await confirmDialog(tr('Übergang beenden? Ab jetzt gilt voll „{name}“. Gespeicherte Fütterungen bleiben, wie sie sind.', { name: ration.name }), { ok: tr('Übergang beenden') }))) return;
  try {
    await saveMasterData('ration', ration, { ...ration, transitionDays: undefined });
    await reloadEvents();
    update(() => { state.message = tr('„{name}“ gilt jetzt voll.', { name: ration.name }); });
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err }); });
  }
}

/** @param {boolean} archived */
export async function archiveRation(archived) {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const before = state.master.ration[v.id];
  // Läuft noch ein Übergang aus dieser Ration, gilt nach dem Archivieren die neue sofort voll
  const next = Object.values(state.master.ration).find((r) => !r.archived && transitionState(state.master.ration, r, todayLocal())?.from.id === before.id);
  if (archived && !(await confirmDialog(`${next ? `${tr('Der Übergang auf „{name}“ läuft noch und endet damit sofort.', { name: next.name })} ` : ''}${tr('„{name}“ archivieren? Sie erscheint nicht mehr zur Auswahl, alte Fütterungen bleiben erhalten. Unter Archiv lässt sie sich wiederherstellen.', { name: before.name })}`, { ok: tr('Archivieren'), danger: true }))) return;
  await commitMasterData('ration', before, { ...before, archived: archived || undefined }, { kind: 'rations' }, archived ? tr('„{name}“ archiviert.', { name: before.name }) : tr('„{name}“ wiederhergestellt.', { name: before.name }));
}

/**
 * Chargen, die sich für den Entwurf ausschließen lassen: mit Bestand, von Futtermitteln der Ration (Ballen-Ration:
 * Ballen der erlaubten Futtermittel bzw. Kategorien); schon ausgeschlossene bleiben in der Liste.
 * @param {any} draft
 */
export function exclusionCandidates(draft) {
  const stock = currentStock();
  const ex = new Set(draft.excludedBatchIds ?? []);
  const feedIds = new Set(/** @type {any[]} */ (draft.items ?? []).flatMap((i) => (i.kind === 'feed' ? [i.feedId] : i.kind === 'category' ? i.feeds.map((/** @type {any} */ f) => f.feedId) : [])));
  const fits = (/** @type {any} */ b) => (isBaleRation(draft)
    ? state.master.storage[b.storageId]?.kind === 'bales' && rationAllowsBatch({ ...draft, excludedBatchIds: [] }, b, state.master)
    : feedIds.has(b.feedId));
  return Object.values(stock.batches)
    .filter((b) => ex.has(b.id) || (!b.empty && fits(b)))
    .sort((a, b) => (a.storedAt < b.storedAt ? -1 : 1))
    .map((b) => ({ id: b.id, name: batchName(b, state.master), detail: `${state.master.storage[b.storageId]?.name ?? ''}${b.empty ? ` · ${tr('leer')}` : ''}` }));
}
