// Nährstoffe: Futterwerttabelle einlesen und Futtermitteln einen Eintrag zuordnen. Die Tabelle bleibt auf diesem Gerät (nicht in Sicherung und
// Abgleich); zugeordnete Werte stehen als Stammdatum am Futtermittel (Feld `nutrients`) und gelten damit auf allen Geräten.
// Eigene Werte (Laborbericht, Lieferschein) sind Ereignisse `feed.analysed`, für ein Futtermittel oder eine Charge.

import { tr } from './i18n.js';
import { analysesByFeed, batchLineage, cleanComponents, componentEntry, effectiveNutrients, EVENT_TYPES, inputFromAnalysis, matchComponent, MINERAL_ENTRIES, nutrientsFromEntry, openBatches, ownCategoryPath, parseLabelText, parseFeedTable, PASTURE_FEED, PASTURE_ID, pastureNutrientsOn, percentToFraction, scaleAdditives, searchFeedTable, suggestFeedTableEntries, validateFeedAnalysis, valuesFromInput } from '../core/index.js';
import { confirmDialog, voidReasonDialog } from './dialog.js';
import { rememberMore } from './form.js';
import { formatDate } from './format.js';
import { saveMasterData } from './masterdata-actions.js';
import { setMixEntry } from './mix-actions.js';
import { compositionResultHtml, renderEntryList } from './nutrient-view.js';
import { currentStock, derived, goBack, goBackTimes, hasUnsavedInput, now, occurredOn, openView, openViews, recordEvent, reloadEvents, renderQuietly, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';
import { readFromZip } from './zip.js';

const TABLE_KEY = 'feedTable';

/** @typedef {{format:1, readAt:string, fixedSodium:boolean, entries:import('../core/feedtable.js').FeedTableEntry[]}} StoredTable */

/** undefined = noch nicht geladen, null = keine eingelesen @type {StoredTable|null|undefined} */
let table;
let loading = false;

/** Eingelesene Tabelle dieses Geräts; lädt sie beim ersten Aufruf und zeichnet dann neu */
export function feedTable() {
  if (table === undefined && !loading) {
    loading = true;
    store.get(TABLE_KEY).then((t) => { table = t?.format === 1 && Array.isArray(t.entries) ? t : null; }, () => { table = null; }).finally(() => { loading = false; renderQuietly(); });
  }
  return table;
}

/** Wie `feedTable`, wartet aber, bis sie geladen ist */
export async function feedTableReady() {
  if (table === undefined) table = await store.get(TABLE_KEY).then((t) => (t?.format === 1 && Array.isArray(t.entries) ? t : null), () => null);
  return table;
}

/** ZIP der DLG oder die JSON-Datei daraus @param {File} file */
export async function loadFeedTable(file) {
  try {
    const buffer = await file.arrayBuffer();
    const head = new Uint8Array(buffer.slice(0, 4));
    let bytes = new Uint8Array(buffer);
    if (head[0] === 0x50 && head[1] === 0x4b) {
      const json = await readFromZip(buffer, (n) => /\.json$/i.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n));
      if (!json) throw new Error(tr('Im ZIP ist keine JSON-Datei. Bitte das ZIP „Downloadbare Dateien für Programmierer“ der DLG wählen.'));
      bytes = new Uint8Array(json);
    } else if (head[0] === 0x25 && head[1] === 0x50) {
      throw new Error(tr('Das ist das PDF. Die App braucht das ZIP „Downloadbare Dateien für Programmierer“ von derselben Seite.'));
    }
    const parsed = parseFeedTable(new TextDecoder().decode(bytes));
    const next = /** @type {StoredTable} */ ({ format: 1, readAt: now(), ...parsed });
    await store.set(TABLE_KEY, next);
    table = next;
    update(() => { state.message = tr('Futterwerttabelle gespeichert: {count} Einträge.', { count: next.entries.length }); });
  } catch (err) {
    update(() => { state.message = tr('Tabelle nicht eingelesen: {value}', { value: err instanceof Error ? err.message : err }); });
  }
}

/** Eigene Werte je Futtermittel, neueste zuerst */
const analyses = () => derived('feedAnalyses', '', () => analysesByFeed(state.events));

/** Futtermittel oder die Weide @param {string} id @returns {any} */
export const feedOf = (id) => (id === PASTURE_ID ? PASTURE_FEED : state.master.feed[id]);

/** Nährstoffe der Weide an einem Tag @param {string} date */
export const pastureOn = (date) => pastureNutrientsOn(analyses().get(PASTURE_ID), date);

/** Geltende Nährstoffe eines Futtermittels oder einer Charge, bei der Weide die von heute @param {string} feedId @param {string} [batchId] */
export const nutrientsOf = (feedId, batchId) => (feedId === PASTURE_ID ? pastureOn(todayLocal())?.nutrients : effectiveNutrients(/** @type {any} */ (state.master.feed[feedId])?.nutrients, analyses().get(feedId), batchId ? batchLineage(batchId, currentStock().batches) : []));

/** Nährstoffe der Charge, von der als Nächstes gefüttert wird, sonst die allgemeinen (für Listen) @param {string} feedId */
export const currentNutrientsOf = (feedId) => nutrientsOf(feedId, openBatches(currentStock(), feedId)[0]?.id);

/** Futtermittel mit Tabelleneintrag oder eigenen Werten */
export const feedsWithNutrients = () => Object.values(state.master.feed).filter((f) => !(/** @type {any} */ (f).archived) && currentNutrientsOf(f.id)).length;

/** Chargen zur Auswahl: mit Bestand und die, für die es eigene Werte gibt, neueste zuerst @param {string} feedId @param {string} [keep] */
function batchOptions(feedId, keep) {
  const known = new Set([keep, ...(analyses().get(feedId) ?? []).map((x) => x.analysis.batchId)]);
  return Object.values(currentStock().batches).filter((b) => b.feedId === feedId && (!b.empty || known.has(b.id)))
    .sort((a, b) => (a.storedAt < b.storedAt ? 1 : -1))
    .map((b) => ({ id: b.id, label: `${tr('eingelagert {date}{name}', { date: formatDate(b.storedAt), name: state.master.storage[b.storageId] ? `, ${state.master.storage[b.storageId].name}` : '' })}` }));
}

/** Angaben für die Seite eines Futtermittels @param {{id:string, batchId?:string}} v */
export const feedNutrientsInfo = (v) => ({ effective: nutrientsOf(v.id, v.batchId), analyses: analyses().get(v.id) ?? [], batches: batchOptions(v.id, v.batchId), batchId: v.batchId });

/** Angaben für das Formular @param {any} v */
export const analysisFormInfo = (v) => ({ feed: feedOf(v.id), batches: batchOptions(v.id, v.draft.batchId), problems: v.problems, isNew: !v.eventId, hasTable: feedTable() !== null });

/** Neuer Eintrag eigener Werte; zugekauftes Futter mit hohem TS-Gehalt beginnt mit dem Lieferschein */
export function openNewAnalysis() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-feed') return;
  const feed = /** @type {any} */ (feedOf(v.id));
  const label = !feed.homeGrown && feed.dmFraction >= 0.8;
  update(() => openView({ kind: 'nutrient-own', id: v.id, draft: { source: label ? 'label' : 'lab', date: todayLocal(), batchId: v.batchId ?? '', dmPercent: label ? Math.round(feed.dmFraction * 1000) / 10 : undefined, values: {}, components: [], additives: {}, maxPercent: undefined, maxFmKg: undefined, text: '', note: '' }, problems: [] }));
}

/** @param {string} eventId */
export function openAnalysis(eventId) {
  const v = /** @type {any} */ (state.view);
  const a = v?.kind === 'nutrient-feed' ? analyses().get(v.id)?.find((x) => x.id === eventId)?.analysis : undefined;
  if (a) update(() => openView({ kind: 'nutrient-own', id: v.id, eventId, draft: { source: a.source, date: a.date, batchId: a.batchId ?? '', dmPercent: a.dmFraction === undefined ? undefined : a.dmFraction * 100, values: inputFromAnalysis(a), components: structuredClone(a.components ?? []), additives: scaleAdditives(a.additives, a.dmFraction ?? 1) ?? {}, maxPercent: a.maxPercent, maxFmKg: a.maxFmKg, text: '', note: a.note ?? '' }, problems: [] }));
}

/** @param {string|undefined} source */
export const setAnalysisSource = (source) => update(() => {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-own') return;
  v.draft.source = source === 'label' ? 'label' : 'lab';
  if (source === 'label' && !Number.isFinite(v.draft.dmPercent)) v.draft.dmPercent = Math.round(feedOf(v.id).dmFraction * 1000) / 10;
});

/** Text vom Lieferschein in die Felder übernehmen; was nicht erkannt wird, bleibt, wie es ist */
export const readLabelText = () => update(() => {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-own') return;
  const { values, components, date, additives, maxPercent, maxFmKg } = parseLabelText(v.draft.text ?? '');
  const n = Object.keys(values).length + Object.keys(additives).length;
  if (!n && !components.length) { state.message = tr('Im Text wurden keine Werte gefunden.'); window.scrollTo(0, 0); return; }
  Object.assign(v.draft.values, values);
  v.draft.additives = { ...v.draft.additives, ...additives };
  if (maxPercent !== undefined) v.draft.maxPercent = maxPercent;
  if (maxFmKg !== undefined) v.draft.maxFmKg = maxFmKg;
  if (date && date <= todayLocal()) v.draft.date = date;
  v.draft.text = '';
  rememberMore('label-text', false);
  const entries = feedTable()?.entries ?? [];
  if (components.length) v.draft.components = components.map((c) => ({ ...c, entry: matchComponent(c.name, entries) }));
  const open = v.draft.components.filter((/** @type {any} */ c) => !c.entry).length;
  state.message = `${tr('Ausgelesen: {values} und {components}', { values: n === 1 ? tr('1 Wert') : tr('{count} Werte', { count: n }), components: components.length === 1 ? tr('1 Bestandteil') : tr('{count} Bestandteile', { count: components.length }) })}${components.length && open ? tr(', davon {value} ohne Zuordnung', { value: open }) : ''}${tr('. Bitte prüfen.')}`;
  window.scrollTo(0, 0);
});

/** Bestandteil zuordnen; ohne `index` kommt ein neuer dazu @param {number} [index] */
export const pickComponent = (index) => update(() => {
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'nutrient-own') openView({ kind: 'nutrient-pick', id: v.id, q: '', component: { index, name: index === undefined ? '' : v.draft.components[index].name } });
  if (v?.kind === 'ration-mix') openView({ kind: 'nutrient-pick', id: '', q: '', component: { index, name: index === undefined ? '' : v.draft.rows[index].entry.name, mix: true } });
});

/** Gewählten Eintrag (oder keinen) beim Bestandteil eintragen @param {string|undefined} entryId */
export function setComponent(entryId) {
  const v = /** @type {any} */ (state.view);
  const form = openViews().at(-2);
  if (v?.kind !== 'nutrient-pick' || !v.component || !['nutrient-own', 'ration-mix'].includes(form?.kind)) return;
  const found = [...MINERAL_ENTRIES, ...(feedTable()?.entries ?? [])].find((e) => e.id === entryId);
  const entry = found && componentEntry(found);
  const { index } = v.component;
  if (form.kind === 'ration-mix') { setMixEntry(form, index, entry); return goBack(); }
  if (index !== undefined) form.draft.components[index].entry = entry;
  else if (entry) form.draft.components.push({ percent: undefined, name: entry.name, entry });
  goBack();
}

/** Ergebnis der Zusammensetzung beim Tippen nachführen */
export function refreshComposition() {
  const v = /** @type {any} */ (state.view);
  const box = document.getElementById('composition-result');
  if (box && v?.kind === 'nutrient-own') box.innerHTML = compositionResultHtml(v.draft);
}

let saving = false;

export async function saveAnalysis() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-own' || saving) return;
  const d = v.draft;
  let dmFraction = Number.isFinite(d.dmPercent) ? NaN : undefined;
  try { if (dmFraction !== undefined) dmFraction = percentToFraction(d.dmPercent); } catch { /* ungültig: meldet validateFeedAnalysis */ }
  const analysis = /** @type {import('../core/nutrients.js').FeedAnalysis} */ ({ feedId: v.id, batchId: d.batchId || undefined, source: d.source, date: d.date, dmFraction, values: valuesFromInput(d.source, d.values, dmFraction), components: d.source === 'label' ? cleanComponents(d.components) : undefined, ...(d.source === 'label' ? { additives: scaleAdditives(d.additives, 1 / Number(dmFraction)), maxPercent: Number.isFinite(d.maxPercent) ? d.maxPercent : undefined, maxFmKg: Number.isFinite(d.maxFmKg) ? d.maxFmKg : undefined } : {}), note: d.note.trim() || undefined });
  const problems = validateFeedAnalysis(analysis, { today: todayLocal() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  saving = true;
  try {
    // Erst der neue Eintrag, dann das Storno: bricht es dazwischen ab, gehen keine Werte verloren
    await recordEvent(EVENT_TYPES.feedAnalysed, analysis, occurredOn(d.date));
    if (v.eventId) await recordEvent(EVENT_TYPES.entryVoided, { eventId: v.eventId, reason: 'Eigene Werte geändert' });
    state.message = tr('Eigene Werte für „{name}“ gespeichert.', { name: feedOf(v.id).name });
    // Gleich zeigen, was gilt: die Charge, für die eingetragen wurde
    const page = openViews().at(-2);
    if (page?.kind === 'nutrient-feed') page.batchId = analysis.batchId;
    goBack();
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  } finally { saving = false; }
}

/** Tabelleneintrag der Weide stornieren @param {string} eventId */
export async function voidPastureEntry(eventId) {
  const reason = await voidReasonDialog(tr('Diesen Eintrag für die Weide stornieren?'));
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId, reason: reason.trim() || undefined });
  update(() => { state.message = tr('Eintrag storniert.'); });
}

export async function voidAnalysis() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-own' || !v.eventId) return;
  const reason = await voidReasonDialog(tr('Diese eigenen Werte stornieren?'));
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: v.eventId, reason: reason.trim() || undefined });
  state.message = tr('Eintrag storniert.');
  goBack();
}

/** Nährstoffe eines Futtermittels, auf Wunsch für eine Charge @param {string} id @param {string} [batchId] */
export function openFeedNutrients(id, batchId) {
  const feed = feedOf(id);
  if (!feed) return;
  if (state.view?.kind === 'feed' && hasUnsavedInput(state.view)) return update(() => { state.message = tr('Bitte das Futtermittel zuerst speichern.'); window.scrollTo(0, 0); });
  // Aus der Liste: gleich die Charge zeigen, deren Werte dort stehen
  const shown = batchId ?? (currentNutrientsOf(id)?.own?.analysis.batchId ? openBatches(currentStock(), id)[0].id : undefined);
  update(() => openView({ kind: 'nutrient-feed', id, batchId: shown }));
}

/** Liste der Auswahl: ohne Suche erst die Vorschläge @param {{id:string, q:string, component?:{index?:number, name:string}}} v */
export function entryListHtml(v) {
  const feed = feedOf(v.id);
  const all = feedTable()?.entries ?? [];
  // Im Mischfutter steckt kaum Grobfutter: Kraftfutter und Nebenprodukte zuerst
  const entries = v.component ? [...MINERAL_ENTRIES, ...all.filter((e) => e.values.passageRate !== 2.6), ...all.filter((e) => e.values.passageRate === 2.6)] : all;
  if (v.component && !v.q.trim()) {
    const match = v.component.name ? matchComponent(v.component.name, entries) : undefined;
    const suggested = v.component.name ? suggestFeedTableEntries({ name: v.component.name, dmFraction: 0.88 }, '', entries) : [];
    return renderEntryList({ suggested: [...entries.filter((e) => e.id === match?.id), ...suggested.filter((e) => e.id !== match?.id)], found: entries });
  }
  if (v.q.trim()) return renderEntryList({ found: searchFeedTable(entries, v.q) });
  return renderEntryList({ suggested: suggestFeedTableEntries(feed, feed.categoryId ? ownCategoryPath(feed.categoryId, state.master.feedCategory) : '', entries), found: entries });
}

/** Alle Seiten zum Futtermittel schließen: zurück zur Liste oder zum Futtermittel */
function closeNutrientPages() {
  let n = 0;
  for (const v of openViews().reverse()) { if (!['nutrient-feed', 'nutrient-pick', 'nutrient-entry'].includes(v.kind)) break; n++; }
  goBackTimes(n);
}

/** @param {string} id Futtermittel @param {any} nutrients @param {string} okText */
async function save(id, nutrients, okText) {
  const before = state.master.feed[id];
  try {
    await saveMasterData('feed', before, { ...before, nutrients });
    await reloadEvents();
    state.message = okText;
    closeNutrientPages();
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  }
}

export async function saveFeedNutrients() {
  const v = /** @type {any} */ (state.view);
  const entry = v?.kind === 'nutrient-entry' ? feedTable()?.entries.find((e) => e.id === v.entryId) : undefined;
  if (entry && v.id === PASTURE_ID) {
    // Der Aufwuchs wechselt mit der Saison: datierter Eintrag statt eines festen Werts
    const date = v.draft?.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || date > todayLocal()) return update(() => { state.message = tr('Bitte ein Datum bis heute eingeben.'); window.scrollTo(0, 0); });
    await recordEvent(EVENT_TYPES.feedAnalysed, { feedId: PASTURE_ID, source: 'table', date, values: { ...entry.values }, table: nutrientsFromEntry(entry) }, occurredOn(date));
    state.message = tr('Weide: „{name}“ gilt ab {date}.', { name: entry.name, date: formatDate(date) });
    return closeNutrientPages();
  }
  if (entry) await save(v.id, nutrientsFromEntry(entry), tr('Nährstoffe für „{name}“ gespeichert.', { name: feedOf(v.id).name }));
}

export async function removeFeedNutrients() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-feed') return;
  const name = feedOf(v.id).name;
  if (await confirmDialog(tr('Tabelleneintrag von „{name}“ entfernen? Eigene Werte bleiben.', { name }), { ok: tr('Entfernen'), danger: true })) await save(v.id, undefined, tr('Nährstoffe von „{name}“ entfernt.', { name }));
}
