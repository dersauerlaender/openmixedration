// Gemeinsamer Laufzeit-Zustand der Oberfläche: Zustand, Arbeitsstand (Ration, Futtermittel), Speichern von Ereignissen,
// Navigation zwischen Unterseiten und update(). Die Abschnitte der Oberfläche importieren von hier, nicht aus main.js;
// main.js meldet Zeichnen und Sichern über setHooks an. So gibt es keine gegenseitigen Importe.

import { thresholdsOf, projectMasterData, activeRation, feedingRation, computeStock, setupProgress, storageMixFeeds, restFeeds, makeEvent, masterDataConflicts, readableEvents } from '../core/index.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { localKey } from './settings.js';

/** Zeitpunkt der letzten Sicherung (oder des letzten Ordnerabgleichs), je Datenmodus getrennt */
export const BACKUP_KEY = localKey('lastBackupAt');

/** Von main.js gesetzt: neu zeichnen, laufende Beladung sichern, nach dem Neuladen der Ereignisse (Ordnerabgleich) */
const hooks = { render: () => {}, persist: () => {}, afterReload: () => {}, /** Nachfrage vor dem Verlassen nötig? @type {(v: any) => boolean} */ holdView: () => false };

/** @param {Partial<typeof hooks>} h */
export function setHooks(h) {
  Object.assign(hooks, h);
}

// Ration und Futtermittel, mit denen gerade gearbeitet wird: während einer Beladung der beim Start gesicherte
// Stand (Stammdaten-Änderungen wirken erst bei der nächsten Fütterung), sonst die gültige Ration der Gruppe.
/** @type {import('../core/types.js').Ration} */
export let ration;

/** @type {Record<string, import('../core/types.js').Feed>} */
export let feeds = {};

/** Arbeitsstand setzen (nur main.js, vor jedem Zeichnen) @param {any} r @param {Record<string, any>} f */
export function setWorking(r, f) {
  ration = r;
  feeds = f;
}


/**
 * @typedef {Object} Setup
 * @property {number} animalCount
 * @property {string} [animalCountAt] Zeitpunkt, zu dem die Tierzahl auf dem Startbildschirm geändert wurde
 * @property {any} refusalAllowance Anteil; undefined, solange die Gruppe keine Ration hat
 * @property {number} hours Stunden bis zur nächsten Fütterung; vor dem Start wie gewählt, in einer Beladung mit Zeitumstellung (plannedSetup)
 * @property {boolean} [hoursExact] Stunden frei eingegeben: ohne Anpassung an die Zeitumstellung
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading
 * @property {string} [groupId]
 * @property {string[]} [coGroups] eingeschaltete mitgefütterte Gruppen
 * @property {string[]} [reserves] Gruppen, für die ein Rest mitgeladen wird (Restbeladung)
 * @property {number} [refusalOffset] Restfutter-Regelung: Änderung von Hand, verschiebt das Ziel für diese Fütterung
 */

/**
 * @typedef {Object} Active
 * @property {Setup} setup
 * @property {string} startedAt
 * @property {string} feedingId ID des späteren Ereignisses; macht das Speichern wiederholbar ohne Duplikat
 * @property {import('../core/types.js').Ration} [ration] Stand der Ration beim Start
 * @property {Record<string, import('../core/types.js').Feed>} [feeds] Stand der Futtermittel beim Start
 * @property {string} [groupName]
 * @property {{groupId:string, groupName:string, animalCount:number, refusalAllowance:number}[]} [groups] Hauptgruppe und mitgefütterte Gruppen
 * @property {'load'|'unload'|'unloadDone'} [phase]
 * @property {import('../core/unloading.js').UnloadSession} [unload]
 * @property {ReturnType<typeof import('../core/wagon.js').carriedOverEntry>[]} [carriedOver] aus dem Wagen übernommener Rest
 * @property {{target:number}} [allowanceAdjusted] Zuschlag beim Start nach Resten angepasst (Ziel aus der Ration)
 * @property {boolean} [unloadDeclined] Frage „Jetzt entladen?“ mit Nein beantwortet
 * @property {import('../core/loading.js').LoadingSession} session
 * @property {{input:string, dismissedCompensation?:string, confirmCompensation?:string, confirmTimerStop?:string,viewStepId?:string, editingReadingId?:string, feedMenu?:{feedId:string, input:string, problem?:string}, selectedFeedId?:string, dismissedReadingId?:string, viewUnloadId?:string, editingUnloadId?:string, dismissedUnloadId?:string}} ui
 */

/**
 * @typedef {Object} RationFlow Zustand beim Anlegen einer Ration, von allen Schritten geteilt
 * @property {string} sourceId Vorlage, leer = ohne
 * @property {string} baseline Inhalt direkt nach dem Anlegen bzw. Übernehmen (zeigt, ob schon etwas geändert ist)
 * @property {string} autoName vorgeschlagener Name
 * @property {boolean} [done] gespeichert oder verworfen: ohne Nachfrage verlassen
 */

/**
 * @typedef {null
 *   | {kind:'feeding', id:string, showOriginal?:boolean}
 *   | {kind:'manual', draft:any, problems:string[]}
 *   | {kind:'feeds', showArchived?:boolean}
 *   | {kind:'feed', id?:string, draft:any, problems:string[]}
 *   | {kind:'nutrients'}
 *   | {kind:'nutrient-feed', id:string, batchId?:string}
 *   | {kind:'nutrient-own', id:string, eventId?:string, draft:any, problems:string[]}
 *   | {kind:'nutrient-pick', id:string, q:string, component?:{index?:number, name:string, mix?:boolean}, setup?:boolean}
 *   | {kind:'nutrient-entry', id:string, entryId:string}
 *   | {kind:'groups'}
 *   | {kind:'group', id?:string, draft:any, problems:string[]}
 *   | {kind:'rations'}
 *   | {kind:'ration', id?:string, draft:import('../core/types.js').Ration, problems:string[], flow?:RationFlow, step?:import('./ration-wizard.js').WizardStep, fromReview?:boolean, entryAnimals?:number}
 *   | {kind:'settings', section?:string, q?:string}
 *   | {kind:'setup'}
 *   | {kind:'changelog'}
 *   | {kind:'translation', q?:string}
 *   | {kind:'translation-edit', draft:{german:string, text:string}, problems:string[]}
 *   | {kind:'arrange', area:'feed'|'stock', selected?:string}
 *   | {kind:'thresholds', part:'feeding'|'farm', draft:any, problems:string[]}
 *   | {kind:'nutrient-guide', draft:{values:Record<string, number>}, problems:string[]}
 *   | {kind:'food-limits', draft:{rows:Record<string, any>}, problems:string[]}
 *   | {kind:'clock-change', draft:import('../core/clockchange.js').ClockChangeSettings, problems:string[]}
 *   | {kind:'range-detail', feedId?:string, group?:string, sim:{mode:'change'|'date', percent:number, kg:string, date:string}}
 *   | {kind:'weather', draft:any, problems:string[]}
 *   | {kind:'conflicts'}
 *   | {kind:'dm', draft:any, problems:string[]}
 *   | {kind:'supplement-reading', draft:any, problems:string[]}
 *   | {kind:'withdrawal', draft:{choice:string}, storageId:string, pending:{payload:any, occurredAt:string}}
 *   | {kind:'categories'}
 *   | {kind:'category', id?:string, draft:any, problems:string[]}
 *   | {kind:'storages'}
 *   | {kind:'storage', id?:string, draft:any, problems:string[]}
 *   | {kind:'batch-new', draft:any, step?:string, fromReview?:boolean, problems:string[]}
 *   | {kind:'batch', id:string, mode?:'inventory'|'price', problems:string[]}
 *   | {kind:'discard', draft:any, problems:string[]}
 *   | {kind:'level', draft:any, problems:string[]}
 *   | {kind:'wagon-start'}
 *   | {kind:'allowance'}
 *   | {kind:'new-feeds', mode:string, replaces:string, dmKg:number, prices:Record<string, {priceDt:number, date:string}>, q:string, draft:{percent?:number}}
 *   | {kind:'feed-check', id:string, step:number, row?:number, draft:{name:string, priceDt?:number}, view:any, problems:string[]}
 *   | {kind:'new-feed', id:string, draft:{name:string, priceDt?:number}, view:any, problems:string[]}
 *   | {kind:'ration-mix', draft:import('./mix-view.js').MixDraft, stored:import('./mix-view.js').MixRow[], problems:string[]}
 *   | {kind:'ration-mix-result', draft:{name:string}, result:import('./mix-view.js').MixView, components?:any[], problems:string[]}
 *   | {kind:'trough', groupId:string, draft:any, question:any, problems:string[]}
 *   | {kind:'silo-check', id:string, draft:any, problems:string[]}
 *   | {kind:'relay', mode:'create'|'join', draft:any, secret:string, deviceKey:string, problems:string[], busy:boolean, given?:boolean}
 *   | {kind:'relay-code', fresh?:boolean, renewed?:boolean, qr?:string}
 *   | {kind:'pasture', id:string, draft:any, problems:string[]}
 *   | {kind:'silo-dims', id:string, draft:any, prompt?:boolean, isNew?:boolean, step?:string, fromReview?:boolean, problems:string[]}
 *   | {kind:'archive'}
 *   | {kind:'entry', id:string}
 *   | {kind:'wipe', draft:{confirm:string}, problems:string[]}
 *   | {kind:'bales', draft:any, problems:string[]}
 *   | {kind:'bale-count', draft:any, problems:string[]}
 *   | {kind:'wagon', draft:{mode:'unload'|'discard'|'store', sourceFeedingId:string, fromStorageId?:string, fmKg?:number, groupId?:string, storageId?:string, reason?:string}, problems:string[]}} View
 */


/**
 * @type {{active: Active|null, setup: Setup, message: string, okMessage: string, events: import('../core/events.js').OmrEvent[],
 *   master: import('../core/masterdata.js').MasterData, deviceId: string, lastBackupAt?: string, view: View}}
 */
export const state = {
  /** Gespeicherte Einträge, die sich nicht auswerten lassen @type {any[]} */
  skippedEvents: [],
  /** @type {import('./shell.js').TabKey} */
  tab: 'feed',
  fabOpen: false,
  showEmptyBatches: false,
  /** Starteinstellungen je Gruppe, auch ohne gestartete Fütterung gemerkt @type {Record<string, {animalCount:number, animalCountAt?:string, refusalAllowance:number, hours:number, scaleMode:string}>} */
  setupByGroup: {},
  /** @type {'list'|'report'|'journal'|'analysis'} */
  historyMode: 'list',
  /** Freie Analyse @type {{preset?:string, from:string, to:string, groupId?:string, granularity:'day'|'feeding', chart:'line'|'bar', dualAxis?:boolean, viewId?:string, series:{metric:string, feedId?:string}[], selected?:number}} */
  analysis: { preset: '30d', from: '', to: '', granularity: 'day', chart: 'line', series: [{ metric: 'dmPerAnimalDay' }] },
  /** @type {{categories:string[], preset?:string, from:string, to:string, deviceId:string, q:string, limit:number}} */
  journal: { categories: [], preset: '30d', from: '', to: '', deviceId: '', q: '', limit: 150 },
  /** @type {{preset?:string, from:string, to:string, groupId:string, selectedDay?:string, iofcGroup?:string, iofcFeeds?:boolean}} */
  report: { preset: '30d', from: '', to: '', groupId: '' },
  /** @type {null | {version:string, assets:string[], newer:boolean}} */
  update: null,
  updateText: '',
  active: null,
  master: projectMasterData([]),
  setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 0 },
  message: '',
  okMessage: '',
  events: [],
  deviceId: '',
  lastBackupAt: undefined,
  view: null,
};

export const now = () => new Date().toISOString();

/** Uhrzeit jetzt in Europe/Berlin als HH:MM */
export const hhmm = () => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date());

/** Heutiges Datum in Europe/Berlin als YYYY-MM-DD */
export const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

/** Grenzwerte (Einstellungen, für alle Geräte) */
export const limits = () => thresholdsOf(state.master);

/** Waagenschritt: in einer laufenden Beladung der beim Start gültige, sonst aus den Einstellungen */
export const scaleStep = () => state.active?.session?.scaleStep ?? limits().scaleStepKg;

/** Ereignisse neu laden und Stammdaten daraus berechnen */
export async function reloadEvents() {
  const all = await store.allEvents();
  const read = (/** @type {any[]} */ events) => { state.events = events; state.master = projectMasterData(events); };
  // Dieselben Rechnungen braucht das Zeichnen ohnehin, der Bestand ist danach zwischengespeichert
  const { events, skipped } = readableEvents(all, (list) => { read(list); masterDataConflicts(list); currentStock(); });
  if (state.events !== events) read(events);
  if (skipped.length > state.skippedEvents.length) state.message = `${skipped.length} ${skipped.length === 1 ? 'Eintrag ist' : 'Einträge sind'} beschädigt und ${skipped.length === 1 ? 'wird' : 'werden'} übergangen. Alle anderen Daten sind da.`;
  state.skippedEvents = skipped;
  hooks.afterReload();
}

/** Alles, was auf diesem Gerät gespeichert ist, auch Übergangenes: für den Abgleich, sonst käme es immer wieder als neu */
export const storedEvents = () => (state.skippedEvents.length ? [...state.events, ...state.skippedEvents] : state.events);

/** @param {string} groupId */
export const rationOfGroup = (groupId) => activeRation(state.master.ration, groupId, todayLocal());
/** Ration, wie sie an einem Tag gefüttert wird: im Rationsübergang gemischt @param {string} groupId @param {string} [date] @returns {any} */
export const feedingRationOf = (groupId, date = todayLocal()) => feedingRation(state.master.ration, groupId, date, allFeeds());

/** Zustand ändern, speichern, neu zeichnen */
export function update(fn) {
  try {
    fn();
  } catch (err) {
    state.message = err instanceof Error ? err.message : String(err);
  }
  hooks.render();
  // Beim ersten Zeichnen ergänzen manche Formulare Vorgaben im Entwurf: erst danach zählen Änderungen
  if (justOpened && justOpened === state.view) trackDraft(justOpened);
  justOpened = null;
  hooks.persist();
}

/** Neu zeichnen, ohne den Zustand zu ändern */
export const render = () => hooks.render();

/** Liegt gerade ein Finger (oder die Maustaste) auf der Seite? Neu gezeichnet ginge der Tipp ins Leere; der Klick kommt kurz nach dem Loslassen */
let pressed = false;
/** @type {ReturnType<typeof setTimeout>|undefined} */
let releaseTimer;
document.addEventListener('pointerdown', () => { clearTimeout(releaseTimer); pressed = true; }, true);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { clearTimeout(releaseTimer); releaseTimer = setTimeout(() => { pressed = false; }, 100); }, true);
export const isPressed = () => pressed;

/** Neu zeichnen, ohne zu stören: Steht der Cursor in einem Feld, erst nach dem Verlassen, während eines Tipps erst danach */
let renderLater = false;
export function renderQuietly() {
  const typing = () => !!document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]), select, textarea');
  if (renderLater) return;
  if (!typing()) {
    if (!pressed) return render();
    setTimeout(renderQuietly, 150);
    return;
  }
  renderLater = true;
  const later = () => setTimeout(() => {
    if (typing()) return;
    document.removeEventListener('focusout', later);
    renderLater = false;
    renderQuietly();
  }, 300);
  document.addEventListener('focusout', later);
}

/** Bestand zwischenspeichern, solange sich die Ereignisse nicht ändern (Beladung zeichnet bei jeder Eingabe neu) */
let stockCache = { events: /** @type {any} */ (null), minute: '', asOf: '', stock: /** @type {any} */ (null) };

/** Futtermittel einschließlich der Silos als Mischung (für Rationen) */
export function allFeeds() {
  if (restCache.events !== state.events || restCache.master !== state.master) restCache = { events: state.events, master: state.master, feeds: restFeeds(state.events, state.master) };
  return { ...state.master.feed, ...storageMixFeeds(currentStock(), state.master), ...restCache.feeds };
}

/** Restbeladung je Herkunftsgruppe, neu berechnet nur wenn sich Ereignisse oder Stammdaten ändern */
let restCache = /** @type {{events: any, master: any, feeds: Record<string, any>}} */ ({ events: null, master: null, feeds: {} });

/** Stammdaten für den Rations-Editor: Futtermittel einschließlich Silos */
export const masterForRations = () => ({ ...state.master, feed: allFeeds() });

/** Bestand jetzt (aus allen Ereignissen) */
export const currentStock = () => stockNow().stock;

/** Stand der Einrichtung eines neuen Betriebs */
export const setupState = () => setupProgress(state.master, Object.keys(currentStock().batches).length > 0);

/** Bestand jetzt mit dem Zeitpunkt der Rechnung, für Auswertungen, die darauf aufbauen @returns {{stock: any, asOf: string}} */
export function stockNow() {
  const t = now();
  if (stockCache.events !== state.events || stockCache.minute !== t.slice(0, 16)) {
    stockCache = { events: state.events, minute: t.slice(0, 16), asOf: t, stock: computeStock(state.events, { feeds: state.master.feed, storages: state.master.storage, asOf: t }) };
  }
  return stockCache;
}

/** @type {Map<string, {events: any, master: any, key: string, value: any}>} */
const derivedCache = new Map();

/**
 * Teure Auswertung merken, solange sich Ereignisse, Stammdaten und `key` nicht ändern; je Name nur die letzte. Das Ergebnis nicht verändern.
 * @template T @param {string} name @param {string} key alles, wovon das Ergebnis sonst noch abhängt @param {() => T} compute @returns {T}
 */
export function derived(name, key, compute) {
  const have = derivedCache.get(name);
  if (have && have.events === state.events && have.master === state.master && have.key === key) return have.value;
  const value = compute();
  derivedCache.set(name, { events: state.events, master: state.master, key, value });
  return value;
}

/** Ereignis speichern und neu laden @param {string} type @param {any} payload @param {string} [occurredAt] */
export async function recordEvent(type, payload, occurredAt) {
  const at = now();
  await store.addEvent(makeEvent({ id: uuidv7(), type, deviceId: state.deviceId, occurredAt: occurredAt ?? at, recordedAt: at, payload: JSON.parse(JSON.stringify(payload)) }));
  await reloadEvents();
}

/** Zeitpunkt zu einem Datum: heute = jetzt, sonst 12 Uhr @param {string} date */
export const occurredOn = (date) => (date === todayLocal() ? now() : new Date(`${date}T12:00:00`).toISOString());

/** @type {View[]} */
const viewStack = [];

// ---------- Ungespeicherte Eingaben ----------

/** Formulare, bei denen „Zurück“ und „Abbrechen“ nachfragen, sobald etwas eingegeben wurde */
const GUARDED = new Set(['ration', 'feed', 'group', 'category', 'storage', 'silo-dims', 'silo-check', 'batch-new', 'bales', 'manual', 'dm', 'discard', 'level', 'milk', 'supplement-reading', 'thresholds', 'food-limits', 'nutrient-guide', 'clock-change', 'weather', 'pasture', 'nutrient-own', 'farm-setup', 'translation-edit']);
/** Angaben im Entwurf, die nur die Anzeige betreffen (aufgeklappt, Testergebnis, Schlüssel sichtbar): keine Eingabe */
const DISPLAY_KEYS = new Set(['open', 'showAll', 'test', 'showKeys']);
/** Eingaben eines Entwurfs als Text zum Vergleichen @param {any} draft */
const inputOf = (draft) => JSON.stringify(draft && Object.fromEntries(Object.entries(draft).filter(([k]) => !DISPLAY_KEYS.has(k))));
/** Stand des Entwurfs beim Öffnen je Ansicht @type {WeakMap<object, string>} */
const openedDrafts = new WeakMap();
/** Stand des Entwurfs merken; danach zählt nur, was sich seitdem geändert hat @param {any} v */
export function trackDraft(v) { if (GUARDED.has(v?.kind) && v.draft) openedDrafts.set(v, inputOf(v.draft)); }
/** Gerade geöffnete Ansicht, noch nicht gezeichnet @type {any} */
let justOpened = null;
/** Ansichten, in deren Felder getippt wurde; Futtermittel und Gruppe übernehmen ihre Felder erst beim Speichern in den Entwurf @type {WeakSet<object>} */
const typedInto = new WeakSet();
/** Eingabe in einem Feld der gezeigten Ansicht */
export function noteTyping() { const v = /** @type {any} */ (state.view); if (v && ['feed', 'group'].includes(v.kind)) typedInto.add(v); }
/** Wurde im Formular etwas eingegeben, das noch nicht gespeichert ist? @param {any} v */
export const hasUnsavedInput = (v) => typedInto.has(v) || (openedDrafts.has(v) && openedDrafts.get(v) !== inputOf(v.draft));
/** Das nächste Schließen kommt von der App selbst (gespeichert, archiviert, verworfen): nicht nachfragen */
let leaving = false;

/**
 * Stammdatum, wie es beim Öffnen des Formulars war. Gegen diesen Stand wird gespeichert: So werden nur die Felder geschrieben,
 * die im Formular geändert wurden, und inzwischen vom Abgleich gebrachte Änderungen bleiben erhalten (oder werden als Konflikt erkannt).
 * @param {any} v @param {string} entity @param {string|undefined} id @returns {any}
 */
export const masterAtOpen = (v, entity, id) => (id ? (v?.openedMaster ?? state.master)[entity]?.[id] : undefined);

/** @param {View} v */
export function openView(v) {
  // Schritte einer Eingabehilfe übernehmen den Stand des ersten
  /** @type {any} */ (v).openedMaster ??= state.master;
  if (state.view) viewStack.push(state.view);
  state.view = v;
  trackDraft(v);
  justOpened = v;
  state.fabOpen = false;
  history.pushState({ omr: viewStack.length + 1 }, '');
  window.scrollTo(0, 0);
}

/** Ansicht gegen die nächste tauschen: „Zurück“ führt dann dorthin, wo man vorher war @param {any} v */
export function replaceView(v) {
  v.openedMaster ??= state.master;
  state.view = v;
  trackDraft(v);
  justOpened = v;
  window.scrollTo(0, 0);
}

/** Ansicht schließen, z. B. nach dem Speichern. „Zurück“ und „Abbrechen“ des Nutzers: `userBack` */
export function goBack() {
  if (!state.view) return;
  leaving = true;
  history.back();
}

/** „Zurück“ oder „Abbrechen“ in der App; wie die Zurück-Taste, fragt bei ungespeicherten Eingaben nach */
export function userBack() {
  if (state.view) history.back();
}

/** Schritt einer Eingabehilfe (Ration, Charge einlagern, Silomaße, Einrichtung)? @param {any} v */
export const isWizardView = (v) => ['ration', 'batch-new', 'silo-dims', 'farm-setup'].includes(v?.kind) && !!v.step;
/** Schritte derselben Eingabehilfe @param {any} a @param {any} b */
const sameWizard = (a, b) => isWizardView(a) && isWizardView(b) && a.kind === b.kind;

/** Wie viele Ansichten der Eingabehilfe liegen übereinander? Mindestens 1 (die gezeigte Ansicht) */
export function wizardDepth() {
  if (!isWizardView(state.view)) return 1;
  let n = 1;
  while (n <= viewStack.length && sameWizard(state.view, viewStack[viewStack.length - n])) n++;
  return n;
}

/** Alle offenen Unterseiten, die gezeigte zuletzt @returns {any[]} */
export const openViews = () => (state.view ? [...viewStack, state.view] : []);

/** Alle Unterseiten schließen, zurück zum Hauptbereich (z. B. nach dem Start einer Beladung) */
export function closeViews() {
  goBackTimes(viewStack.length + (state.view ? 1 : 0));
}

/** Mehrere Unterseiten auf einmal schließen (z. B. Nachfrage und Formular) @param {number} n */
export function goBackTimes(n) {
  const steps = Math.min(n, viewStack.length + (state.view ? 1 : 0));
  for (let i = 1; i < steps; i++) viewStack.pop();
  if (steps) { leaving = true; history.go(-steps); }
}

/** Einmal ausführen, wenn die nächste Rückwärts-Navigation fertig ist (nach goBack/goBackTimes, z. B. um eine Nachfrage zu öffnen) @param {() => void} fn */
export function afterPop(fn) {
  window.addEventListener('popstate', () => setTimeout(fn, 0), { once: true });
}

window.addEventListener('popstate', () => {
  state.fabOpen = false;
  const byApp = leaving;
  leaving = false;
  if (state.view) {
    const left = /** @type {any} */ (state.view);
    const next = /** @type {any} */ (viewStack.pop() ?? null);
    // Eingabehilfe: jeder Schritt ist eine Ansicht, alle zeigen denselben Entwurf
    if (sameWizard(left, next)) Object.assign(next, { draft: left.draft, entryAnimals: left.entryAnimals, problems: [] });
    else if (!byApp && hooks.holdView(left)) {
      // Erst nachfragen: Ansicht samt Eintrag im Browserverlauf wiederherstellen
      if (next) viewStack.push(next);
      history.pushState({ omr: viewStack.length + 1 }, '');
      return;
    }
    state.view = next;
  }
  // Zurück aus einem anderen Bereich (Lager, Verlauf, Stammdaten): zur Startseite
  else if (state.tab !== 'feed') state.tab = 'feed';
  hooks.render();
  window.scrollTo(0, 0);
});
