// Ablauf des Einrichtungs-Assistenten: Vorlagen wählen, jeden Schritt beim „Weiter“ als Stammdaten speichern. Jeder Schritt ist eine
// Ansicht, alle zeigen denselben Entwurf (runtime.js, isWizardView). Der Fortschritt kommt aus den Daten (setupProgress im Kern).

import {
  activeEntities, activeRation, EVENT_TYPES, farmSetupOf, FEED_TEMPLATES, GROUP_TEMPLATES, makeEvent, masterDataChange, normalizeThresholds, rationsUsingFeed,
  setupFeeds, setupGroups, setupProgress, suggestDm, validateFarmTechnique,
} from '../core/index.js';
import { markChangelogSeen } from './changelog-view.js';
import { SETUP_STEPS } from './farm-setup-view.js';
import { uuidv7 } from './ids.js';
import { feedTableReady } from './nutrient-actions.js';
import { goBackTimes, limits, now, openView, rationOfGroup, reloadEvents, state, todayLocal, update, wizardDepth } from './runtime.js';
import * as store from './store.js';

/** Entwurf aus den vorhandenen Stammdaten, damit man später weitermachen kann */
function setupDraft() {
  const { master } = state;
  const setup = farmSetupOf(master);
  const templateOf = (/** @type {readonly {key:string, name:string}[]} */ list, /** @type {string} */ name) => list.find((t) => t.name === name)?.key;
  return {
    animals: activeEntities(master.feedGroup).map((g) => ({ id: g.id, saved: true, template: templateOf(GROUP_TEMPLATES, g.name), name: g.name, animalCount: g.animalCount })),
    technique: { scaleMode: state.setup.scaleMode, scaleStepKg: limits().scaleStepKg, station: setup.station, stationGroupIds: setup.stationGroupIds, pasture: setup.pasture, pastureGroupIds: setup.pastureGroupIds, refusalAllowance: setup.refusalAllowance ?? 0 },
    feeds: activeEntities(master.feed).map((f) => ({ id: f.id, saved: true, template: templateOf(FEED_TEMPLATES, f.name), name: f.name, feedType: f.feedType, dmFraction: f.dmFraction, homeGrown: !!f.homeGrown })),
  };
}

/** Einrichtung beginnen oder beim nächsten offenen Schritt fortsetzen */
export function startFarmSetup() {
  const { next } = setupProgress(state.master);
  update(() => {
    // Wer neu anfängt, braucht keine Hinweise zu früheren Versionen
    if (setupProgress(state.master).empty) markChangelogSeen();
    openView(/** @type {any} */ ({ kind: 'farm-setup', step: next ?? 'animals', draft: setupDraft(), problems: [] }));
  });
}

/** @returns {any} gezeigter Schritt des Assistenten, sonst undefined */
const current = () => (/** @type {any} */ (state.view)?.kind === 'farm-setup' ? state.view : undefined);

/** Warum lässt sich eine gespeicherte Zeile nicht abwählen? Leer: es geht. @param {'animals'|'feeds'} list @param {any} row */
function inUse(list, row) {
  if (!row.saved) return '';
  const used = list === 'feeds' ? rationsUsingFeed(state.master.ration, row.id, state.master.feedGroup).length : activeRation(state.master.ration, row.id, todayLocal());
  return used ? `„${row.name}“ gehört zu einer Ration und bleibt deshalb angelegt.` : '';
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
export const setupRations = (v) => Object.fromEntries(v.draft.animals.flatMap((/** @type {any} */ x) => { const r = rationOfGroup(x.id); return r ? [[x.id, { id: r.id, name: r.name }]] : []; }));

/** Gleich in das Feld springen, das als Nächstes ausgefüllt wird @param {string} bind */
function focusField(bind) {
  const el = /** @type {HTMLInputElement|null} */ (document.querySelector(`[data-bind="${bind}"]`));
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'center' });
}

/** Zeilen des Schritts als Änderungen an den Stammdaten @param {any} v @returns {{problems:string[], changes:{entity:any, before:any, after:any}[], estimates:any[]}} */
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
  if (v.step === 'rations') return { problems: Object.keys(setupRations(v)).length ? [] : ['Bitte mindestens eine Ration anlegen. Mit „Zurück“ kannst du die Einrichtung auch später fortsetzen.'], changes: [], estimates: [] };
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

/** „Weiter“: gezeigten Schritt prüfen und speichern, dann zum nächsten; nach den Rationen ist die Einrichtung fertig */
export async function nextSetupStep() {
  const v = current();
  if (!v || saving) return;
  const { problems, changes, estimates } = changesOf(v);
  if (problems.length) { update(() => { v.problems = problems; }); window.scrollTo(0, 0); return; }
  saving = true;
  try {
    const at = now();
    const event = (/** @type {any} */ type, /** @type {any} */ payload) => makeEvent({ id: uuidv7(), type, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload });
    const events = changes.flatMap(({ entity, before, after }) => { const p = masterDataChange({ entity, before, after }); return p ? [event(EVENT_TYPES.masterDataChanged, p)] : []; });
    for (const e of estimates) events.push(event(EVENT_TYPES.dmMeasured, { feedId: e.feedId, method: 'estimate', reason: 'other', reasonText: e.reasonText, dmFraction: e.dmFraction, validFrom: at, source: 'manual' }));
    if (events.length) { await store.addEvents(events); await reloadEvents(); }
  } catch (err) {
    saving = false;
    return update(() => { v.problems = [`Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`]; });
  }
  saving = false;
  for (const list of ['animals', 'feeds']) {
    if (v.step === list) v.draft[list] = v.draft[list].filter((/** @type {any} */ x) => !x.removed).map((/** @type {any} */ x) => ({ ...x, saved: true }));
  }
  if (v.step === 'technique') {
    // Die Art der Waage gehört wie bisher zum Gerät, für alle Gruppen
    state.setup.scaleMode = v.draft.technique.scaleMode;
    for (const s of Object.values(state.setupByGroup)) s.scaleMode = v.draft.technique.scaleMode;
  }
  const next = SETUP_STEPS[SETUP_STEPS.indexOf(v.step) + 1];
  if (next) return update(() => openView(/** @type {any} */ ({ kind: 'farm-setup', step: next, draft: v.draft, problems: [] })));
  state.message = 'Einrichtung fertig. Tippe auf eine Gruppe, um die erste Fütterung zu starten.';
  state.tab = 'feed';
  goBackTimes(wizardDepth());
}
