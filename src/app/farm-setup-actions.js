// Ablauf des Einrichtungs-Assistenten: Vorlagen wählen, jeden Schritt beim „Weiter“ als Stammdaten speichern. Jeder Schritt ist eine
// Ansicht, alle zeigen denselben Entwurf (runtime.js, isWizardView). Der Fortschritt kommt aus den Daten (setupProgress im Kern).

import { tr } from './i18n.js';
import {
  activeEntities, activeRation, DM_SOURCE_TEXT, dmStatus, EVENT_TYPES, farmSetupOf, FEED_TEMPLATES, GROUP_TEMPLATES, makeEvent, masterDataChange, newSetupStore, normalizeThresholds,
  ownCategoryPath, rationsUsingFeed, refreshDmSuggestions, setupFeeds, setupGroups, setupMixedStores, setupNutrientRows, setupNutrients, setupStock, setupStockLines, suggestDm, validateFarmTechnique,
} from '../core/index.js';
import { markChangelogSeen } from './changelog-view.js';
import { SETUP_STEPS } from './farm-setup-view.js';
import { startGroups } from './feeding-start.js';
import { formatStock } from './format.js';
import { uuidv7 } from './ids.js';
import { saveMasterData } from './masterdata-actions.js';
import { feedTable, feedTableReady } from './nutrient-actions.js';
import {
  afterPop, currentStock, goBack, goBackTimes, limits, now, openView, openViews, rationOfGroup, reloadEvents, setupState, state, todayLocal, trackDraft, update, wizardDepth,
} from './runtime.js';
import { applyGroupDefaults, setScaleMode } from './start-setup.js';
import * as store from './store.js';

/** TS-Vorschlag, der noch gilt: weder gemessen noch von Hand geändert @param {any} feed @returns {{dmFraction:number, source:'template'|'table'}|undefined} */
function currentSuggestion(feed) {
  const s = dmStatus(state.events, feed, todayLocal());
  const source = s.kind === 'estimated' ? /** @type {const} */ (['template', 'table']).find((x) => DM_SOURCE_TEXT[x] === s.reasonText) : undefined;
  return source && { dmFraction: feed.dmFraction, source };
}

/** Entwurf aus den vorhandenen Stammdaten, damit man später weitermachen kann */
function setupDraft() {
  const { master } = state;
  const setup = farmSetupOf(master);
  const templateOf = (/** @type {readonly {key:string, name:string}[]} */ list, /** @type {string} */ name) => list.find((t) => t.name === name)?.key;
  const draft = {
    animals: activeEntities(master.feedGroup).map((g) => ({ id: g.id, saved: true, template: templateOf(GROUP_TEMPLATES, g.name), name: g.name, animalCount: g.animalCount })),
    technique: { scaleMode: state.setup.scaleMode, scaleStepKg: limits().scaleStepKg, station: setup.station, stationGroupIds: setup.stationGroupIds, pasture: setup.pasture, pastureGroupIds: setup.pastureGroupIds, refusalAllowance: setup.refusalAllowance ?? 0 },
    feeds: activeEntities(master.feed).map((f) => ({ id: f.id, saved: true, template: templateOf(FEED_TEMPLATES, f.name), name: f.name, feedType: f.feedType, dmFraction: f.dmFraction, homeGrown: !!f.homeGrown, suggested: currentSuggestion(f) })),
    // Gewählter Tabelleneintrag je Futtermittel, null = ohne Nährstoffe
    nutrients: {},
  };
  prepareStock(draft);
  return draft;
}

/** Lagerzeilen zu den heutigen Futtermitteln und Lagerorten; was schon eingetragen ist, bleibt @param {any} draft */
function prepareStock(draft) {
  const { batches } = currentStock();
  draft.stock = setupStockLines({ feeds: activeEntities(state.master.feed), storages: activeEntities(state.master.storage).filter((s) => s.kind !== 'temporary'),
    usedStorageIds: Object.values(batches).filter((b) => !b.empty).map((b) => b.storageId), previous: draft.stock, newId: uuidv7 });
}

/** Einen Schritt öffnen @param {string} step @param {any} draft @param {boolean} [edit] aus der Übersicht: danach dorthin zurück */
function openStep(step, draft, edit = false) {
  if (step === 'stock') prepareStock(draft);
  openView(/** @type {any} */ ({ kind: 'farm-setup', step, draft, problems: [], ...(edit ? { edit } : {}) }));
}

/** Einrichtung beginnen oder beim nächsten offenen Schritt fortsetzen */
export function startFarmSetup() {
  const { next, empty } = setupState();
  update(() => {
    // Wer neu anfängt, braucht keine Hinweise zu früheren Versionen
    if (empty) markChangelogSeen();
    openStep(next ?? 'animals', setupDraft());
  });
}

/** @returns {any} gezeigter Schritt des Assistenten, sonst undefined */
const current = () => (/** @type {any} */ (state.view)?.kind === 'farm-setup' ? state.view : undefined);

/** Warum lässt sich eine gespeicherte Zeile nicht abwählen? Leer: es geht. @param {'animals'|'feeds'} list @param {any} row */
function inUse(list, row) {
  if (!row.saved) return '';
  const used = list === 'feeds' ? rationsUsingFeed(state.master.ration, row.id, state.master.feedGroup).length : activeRation(state.master.ration, row.id, todayLocal());
  return used ? tr('„{name}“ gehört zu einer Ration und bleibt deshalb angelegt.', { name: row.name }) : '';
}

/** Zeile entfernen: neue ganz, gespeicherte werden beim „Weiter“ archiviert @param {any} v @param {'animals'|'feeds'} list @param {any} row */
function dropRow(v, list, row) {
  const reason = inUse(list, row);
  v.problems = reason ? [reason] : [];
  if (reason) { window.scrollTo(0, 0); return; }
  if (row.saved) row.removed = true; else v.draft[list] = v.draft[list].filter((/** @type {any} */ x) => x !== row);
}

/** Vorlage an- oder abwählen @param {string|undefined} list @param {string|undefined} key */
export async function pickTemplate(list, key) {
  const v = current();
  if (!v || (list !== 'animals' && list !== 'feeds')) return;
  const rows = v.draft[list];
  const row = rows.find((/** @type {any} */ x) => x.template === key);
  if (row) return update(() => { if (row.removed) row.removed = false; else dropRow(v, list, row); });
  if (list === 'animals') {
    const t = GROUP_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    update(() => { rows.push({ id: uuidv7(), template: key, name: t.name, animalCount: NaN }); });
    return focusField(`animals.${rows.length - 1}.animalCount`);
  }
  const t = FEED_TEMPLATES.find((x) => x.key === key);
  if (!t) return;
  const entries = (await feedTableReady())?.entries ?? [];
  if (current() !== v || v.draft.feeds.some((/** @type {any} */ x) => x.template === key)) return;
  const suggested = suggestDm(t, entries);
  update(() => { v.draft.feeds.push({ id: uuidv7(), template: key, name: t.name, feedType: t.feedType, dmFraction: suggested.dmFraction, homeGrown: !!t.homeGrown, suggested }); });
}

/** Futterwerttabelle neu eingelesen: noch nicht geänderte TS-Vorschläge auffrischen */
export async function refreshSetupFeeds() {
  const v = current();
  const table = await feedTableReady();
  if (v?.step === 'feeds' && current() === v && table) update(() => { v.draft.feeds = refreshDmSuggestions(v.draft.feeds, table.entries); });
}

/** Futtermittel mit Tabelleneintrag für die Seite „Nährstoffe zuordnen“ @param {any} v */
const nutrientRows = (v) => setupNutrientRows({ feeds: activeEntities(state.master.feed), entries: feedTable()?.entries ?? [], choices: v.draft.nutrients,
  categoryOf: (f) => (f.categoryId ? ownCategoryPath(f.categoryId, state.master.feedCategory) : '') });

/** Eintrag für ein Futtermittel suchen @param {string} id */
export const pickSetupEntry = (id) => update(() => { if (current()?.step === 'nutrients') openView({ kind: 'nutrient-pick', id, q: '', setup: true }); });

/** Gewählten Eintrag merken, null = ohne Nährstoffe; gespeichert wird beim „Weiter“ @param {string|null} entryId */
export function setSetupEntry(entryId) {
  const v = /** @type {any} */ (state.view);
  const form = openViews().at(-2);
  if (v?.kind !== 'nutrient-pick' || !v.setup || form?.kind !== 'farm-setup') return;
  form.draft.nutrients[v.id] = entryId;
  goBack();
}

/** Eigene Gruppe oder eigenes Futter @param {string|undefined} list */
export function addSetupRow(list) {
  const v = current();
  if (!v || (list !== 'animals' && list !== 'feeds')) return;
  update(() => { v.draft[list].push(list === 'animals' ? { id: uuidv7(), name: '', animalCount: NaN } : { id: uuidv7(), name: '', feedType: 'other', dmFraction: NaN, homeGrown: false }); });
  focusField(`${list}.${v.draft[list].length - 1}.name`);
}

/** @param {string|undefined} list @param {number} index */
export function removeSetupRow(list, index) {
  const v = current();
  if (v && (list === 'animals' || list === 'feeds') && v.draft[list][index]) update(() => dropRow(v, list, v.draft[list][index]));
}

/** Auswahl zur Technik @param {string|undefined} field @param {string|undefined} value */
export function setTechnique(field, value) {
  const t = current()?.draft.technique;
  if (!t) return;
  update(() => {
    if (field === 'station' || field === 'pasture') {
      t[field] = value === 'true';
      // Nur eine Gruppe: gleich angehakt
      const ids = current().draft.animals.filter((/** @type {any} */ x) => !x.removed).map((/** @type {any} */ x) => x.id);
      if (t[field] && ids.length === 1) t[`${field}GroupIds`] = ids;
    }
    else if (field === 'scaleStepKg') t.scaleStepKg = Number(value);
    else if (field === 'scaleMode') t.scaleMode = value;
  });
}

/** Gruppe bei Station oder Weide an- oder abhaken @param {string|undefined} field @param {string} groupId @param {boolean} on */
export function toggleSetupGroup(field, groupId, on) {
  const t = current()?.draft.technique;
  if (!t || (field !== 'station' && field !== 'pasture')) return;
  const key = `${field}GroupIds`;
  t[key] = [...t[key].filter((/** @type {string} */ id) => id !== groupId), ...(on ? [groupId] : [])];
}

/** Heute gültige Ration je Gruppe des Assistenten @param {any} v @returns {Record<string, {id:string, name:string}>} */
const setupRations = (v) => Object.fromEntries(v.draft.animals.flatMap((/** @type {any} */ x) => { const r = rationOfGroup(x.id); return r ? [[x.id, { id: r.id, name: r.name }]] : []; }));

/** Erste Fütterung: laktierende Gruppe mit Ration, sonst die erste, die sich mit dem Wagen füttern lässt */
function firstFeedingGroup() {
  const groups = startGroups().filter((g) => rationOfGroup(g.id));
  return groups.find((g) => g.lactating) ?? groups[0];
}

/** Schon Eingelagertes je Futtermittel als Text („312,5 t in Fahrsilo 1“) @returns {Record<string, string>} */
function bookedStock() {
  /** @type {Record<string, {kg:number, places:Set<string>}>} */
  const by = {};
  for (const b of Object.values(currentStock().batches)) {
    const x = by[b.feedId] ??= { kg: 0, places: new Set() };
    x.kg += b.remainingFmKg;
    x.places.add(state.master.storage[b.storageId]?.name ?? '?');
  }
  return Object.fromEntries(Object.entries(by).map(([id, x]) => [id, tr('{amount} in {list}', { amount: formatStock(x.kg), list: [...x.places].join(', ') })]));
}

/** Angaben aus den gespeicherten Daten für die Anzeige @param {any} v @returns {import('./farm-setup-view.js').SetupInfo} */
export function setupInfo(v) {
  const { master } = state;
  const rations = setupRations(v);
  const booked = bookedStock();
  const feedNames = Object.fromEntries(Object.values(master.feed).map((f) => [f.id, f.name]));
  const mixed = v.step === 'stock' ? setupMixedStores({ ...v.draft.stock, rows: v.draft.stock.rows.filter((/** @type {any} */ r) => !booked[r.feedId]) }, currentStock()) : [];
  const tableSize = feedTable()?.entries.length ?? 0;
  if (v.step !== 'done') return { rations, booked, feedNames, mixed, tableSize, nutrientRows: v.step === 'nutrients' ? nutrientRows(v) : [], summary: [], firstGroup: '' };
  const groups = activeEntities(master.feedGroup);
  const feeds = activeEntities(master.feed);
  const setup = farmSetupOf(master);
  const names = (/** @type {string[]} */ ids) => ids.map((id) => master.feedGroup[id]?.name).join(', ') || tr('keine Gruppe');
  const withRation = groups.filter((g) => rationOfGroup(g.id)).length;
  const inStock = feeds.filter((f) => booked[f.id]).length;
  return { rations, booked, feedNames, mixed, tableSize, nutrientRows: [], firstGroup: firstFeedingGroup()?.id ?? '', summary: [
    { key: 'animals', text: groups.map((g) => `${g.name}: ${g.animalCount}`).join(', ') },
    { key: 'technique', text: tr('Waage in Stufen von {value} kg. Station: {name}. Weidegang: {name2}.', { value: limits().scaleStepKg, name: names(setup.stationGroupIds), name2: names(setup.pastureGroupIds) }) },
    { key: 'feeds', text: feeds.map((f) => f.name).join(', ') },
    ...(tableSize ? [{ key: 'nutrients', label: tr('Nährstoffe'), text: tr('{count} von {total} Futtermitteln mit Tabelleneintrag', { count: feeds.filter((f) => /** @type {any} */ (f).nutrients).length, total: feeds.length }) }] : []),
    { key: 'rations', text: tr('{value} von {name} Gruppen mit Ration', { value: withRation, name: groups.length }) },
    { key: 'stock', text: inStock ? tr('{value} von {name} Futtermitteln mit Bestand', { value: inStock, name: feeds.length }) : tr('Noch nichts eingetragen') },
  ] };
}

/** Lagerort einer Zeile wählen, „new:<Art>“ legt einen neuen an @param {number} index @param {string} value */
export function setSetupStore(index, value) {
  const s = current()?.draft.stock;
  if (!s?.rows[index]) return;
  update(() => {
    if (value.startsWith('new:')) { const store = newSetupStore(value.slice(4), s.stores, uuidv7()); s.stores.push(store); s.rows[index].storeId = store.id; }
    else s.rows[index].storeId = value;
  });
}

/** Entnahme eines Lagers mit mehreren Futtermitteln @param {string|undefined} storeId @param {{withdrawal?:any, firstFeedId?:string}} change */
export function changeSetupStore(storeId, change) {
  const store = current()?.draft.stock?.stores.find((/** @type {any} */ s) => s.id === storeId);
  if (store) update(() => { Object.assign(store, change); });
}

/** Lager überspringen: weiter zur Übersicht, ohne zu speichern */
export function skipSetupStock() {
  const v = current();
  if (v?.step === 'stock') update(() => openStep('done', v.draft));
}

/** Aus der Übersicht einen Teil ändern, mit dem gespeicherten Stand @param {string|undefined} step */
export function editSetupStep(step) {
  if (current()?.step === 'done' && step) update(() => openStep(step, setupDraft(), true));
}

/** Einrichtung verlassen: zur Startseite oder gleich zur ersten Fütterung @param {boolean} feed */
export function leaveSetup(feed) {
  if (!current()) return;
  const group = feed ? firstFeedingGroup() : undefined;
  state.tab = 'feed';
  if (group) afterPop(() => update(() => { applyGroupDefaults(group.id); openView({ kind: 'setup' }); }));
  goBackTimes(wizardDepth());
}

/** Hinweis „Lager eintragen“ auf der Startseite ausblenden, für alle Geräte des Betriebs */
export async function hideStockReminder() {
  const before = state.master.setting?.farmSetup;
  if (before) await saveMasterData('setting', before, { ...before, stockLater: true });
  update(() => { state.message = tr('Ausgeblendet. Einlagern kannst du jederzeit im Lager.'); });
}

/** Gleich in das Feld springen, das als Nächstes ausgefüllt wird @param {string} bind */
function focusField(bind) {
  const el = /** @type {HTMLInputElement|null} */ (document.querySelector(`[data-bind="${bind}"]`));
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'center' });
}

/** Zeilen des Schritts als Änderungen an den Stammdaten @param {any} v @returns {{problems:string[], changes:{entity:any, before:any, after:any}[], estimates:any[], batches?:any[]}} */
function changesOf(v) {
  const { master } = state;
  const d = v.draft;
  const archived = (/** @type {string} */ list, /** @type {'feedGroup'|'feed'} */ entity) => d[list].filter((/** @type {any} */ x) => x.removed && master[entity][x.id])
    .map((/** @type {any} */ x) => ({ entity, before: master[entity][x.id], after: { ...master[entity][x.id], archived: true } }));
  const kept = (/** @type {string} */ list) => d[list].filter((/** @type {any} */ x) => !x.removed);
  // Abgewählte zählen bei der Prüfung auf doppelte Namen nicht mehr mit
  const without = (/** @type {string} */ list, /** @type {Record<string, any>} */ all) => Object.fromEntries(Object.entries(all).filter(([id]) => !d[list].some((/** @type {any} */ x) => x.removed && x.id === id)));
  if (v.step === 'animals') {
    const { after, problems } = setupGroups(kept('animals'), without('animals', master.feedGroup));
    return { problems, estimates: [], changes: [...archived('animals', 'feedGroup'), ...after.map((g) => ({ entity: 'feedGroup', before: master.feedGroup[g.id], after: g }))] };
  }
  if (v.step === 'rations') return { problems: Object.keys(setupRations(v)).length ? [] : [tr('Bitte mindestens eine Ration anlegen. Mit „Zurück“ kannst du die Einrichtung auch später fortsetzen.')], changes: [], estimates: [] };
  if (v.step === 'nutrients') {
    const estimated = new Set(Object.values(master.feed).filter((f) => currentSuggestion(f)).map((f) => f.id));
    const after = setupNutrients(nutrientRows(v), estimated);
    return { problems: [], estimates: after.filter((x) => x.estimate).map((x) => ({ feedId: x.feed.id, ...x.estimate })), changes: after.map(({ feed }) => ({ entity: 'feed', before: master.feed[feed.id], after: feed })) };
  }
  if (v.step === 'stock') {
    const booked = bookedStock();
    const lines = { stores: d.stock.stores, rows: d.stock.rows.filter((/** @type {any} */ r) => !booked[r.feedId]) };
    const { storages, batches, problems } = setupStock(lines, { feeds: master.feed, storages: master.storage, stock: currentStock(), today: todayLocal() });
    return { problems, estimates: [], batches, changes: storages.map((s) => ({ entity: 'storage', before: master.storage[s.id], after: s })) };
  }
  const setting = master.setting ?? {};
  if (v.step === 'feeds') {
    const { after, problems } = setupFeeds(kept('feeds'), without('feeds', master.feed));
    // Welches Futter an der Station liegt: Vorgabe für neue Rationen
    const stationFeedId = kept('feeds').find((/** @type {any} */ x) => FEED_TEMPLATES.find((t) => t.key === x.template)?.station)?.id;
    return { problems, estimates: after.filter((x) => x.estimate).map((x) => ({ feedId: x.feed.id, ...x.estimate })),
      changes: [...archived('feeds', 'feed'), ...after.map(({ feed }) => ({ entity: 'feed', before: master.feed[feed.id], after: feed })),
        { entity: 'setting', before: setting.farmSetup, after: { ...(setting.farmSetup ?? { id: 'farmSetup', name: 'Einrichtung' }), stationFeedId } }] };
  }
  const groupIds = new Set(kept('animals').map((/** @type {any} */ x) => x.id));
  const only = (/** @type {boolean} */ on, /** @type {string[]} */ ids) => (on ? ids.filter((id) => groupIds.has(id)) : []);
  const t = { ...d.technique, stationGroupIds: only(d.technique.station, d.technique.stationGroupIds), pastureGroupIds: only(d.technique.pasture, d.technique.pastureGroupIds) };
  return { problems: validateFarmTechnique(t), estimates: [], changes: [
    { entity: 'setting', before: setting.farmSetup, after: { ...(setting.farmSetup ?? {}), id: 'farmSetup', name: 'Einrichtung', station: t.station, stationGroupIds: t.stationGroupIds, pasture: t.pasture, pastureGroupIds: t.pastureGroupIds, refusalAllowance: t.refusalAllowance } },
    ...(t.scaleStepKg === limits().scaleStepKg ? [] : [{ entity: 'setting', before: setting.thresholds, after: { ...(setting.thresholds ?? {}), id: 'thresholds', ...normalizeThresholds({ ...limits(), scaleStepKg: t.scaleStepKg }) } }]),
  ] };
}

/** Während gespeichert wird, zählt ein zweiter Tipp nicht */
let saving = false;

/** „Weiter“: gezeigten Schritt prüfen und speichern, dann zum nächsten; aus der Übersicht geöffnet, dorthin zurück */
export async function nextSetupStep() {
  const v = current();
  if (!v || saving) return;
  const { problems, changes, estimates, batches = [] } = changesOf(v);
  if (problems.length) { update(() => { v.problems = problems; }); window.scrollTo(0, 0); return; }
  saving = true;
  try {
    const at = now();
    const event = (/** @type {any} */ type, /** @type {any} */ payload) => makeEvent({ id: uuidv7(), type, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload });
    const events = changes.flatMap(({ entity, before, after }) => { const p = masterDataChange({ entity, before, after }); return p ? [event(EVENT_TYPES.masterDataChanged, p)] : []; });
    for (const e of estimates) events.push(event(EVENT_TYPES.dmMeasured, { feedId: e.feedId, method: 'estimate', reason: 'other', reasonText: e.reasonText, dmFraction: e.dmFraction, validFrom: at, source: 'manual' }));
    // Je Charge eine Millisekunde: Bei „nacheinander“ zählt die Reihenfolge
    batches.forEach((payload, i) => events.push({ ...event(EVENT_TYPES.batchStored, payload), occurredAt: new Date(Date.parse(at) - batches.length + i).toISOString() }));
    if (events.length) { await store.addEvents(events); await reloadEvents(); }
  } catch (err) {
    saving = false;
    return update(() => { v.problems = [tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err })]; });
  }
  saving = false;
  for (const list of ['animals', 'feeds']) {
    if (v.step === list) v.draft[list] = v.draft[list].filter((/** @type {any} */ x) => !x.removed).map((/** @type {any} */ x) => ({ ...x, saved: true }));
  }
  if (v.step === 'technique') {
    // Die Art der Waage gehört wie bisher zum Gerät, für alle Gruppen
    setScaleMode(v.draft.technique.scaleMode);
  }
  // Der TS-Gehalt kann dem gewählten Eintrag gefolgt sein: Der Futter-Schritt darf ihn nicht zurückstellen
  if (v.step === 'nutrients') v.draft.feeds = v.draft.feeds.map((/** @type {any} */ x) => { const f = state.master.feed[x.id]; return f && x.saved ? { ...x, dmFraction: f.dmFraction, suggested: currentSuggestion(f) } : x; });
  prepareStock(v.draft);
  // Gespeichert: alle Schritte zeigen diesen Stand, beim Verlassen nicht mehr nachfragen
  for (const x of openViews()) if (x.kind === 'farm-setup') { x.draft = v.draft; trackDraft(x); }
  if (v.edit) return goBack();
  const table = v.step === 'feeds' ? await feedTableReady() : null;
  if (current() !== v) return;
  update(() => openStep(table ? 'nutrients' : SETUP_STEPS[SETUP_STEPS.indexOf(v.step === 'nutrients' ? 'feeds' : v.step) + 1], v.draft));
}
