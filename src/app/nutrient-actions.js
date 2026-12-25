// Nährstoffe: Futterwerttabelle einlesen und Futtermitteln einen Eintrag zuordnen. Die Tabelle bleibt auf diesem Gerät (nicht in Sicherung und
// Abgleich); zugeordnete Werte stehen als Stammdatum am Futtermittel (Feld `nutrients`) und gelten damit auf allen Geräten.

import { categoryPath, nutrientsFromEntry, parseFeedTable, searchFeedTable, suggestFeedTableEntries } from '../core/index.js';
import { confirmDialog } from './dialog.js';
import { saveMasterData } from './masterdata-actions.js';
import { renderEntryList } from './nutrient-view.js';
import { goBackTimes, hasUnsavedInput, now, openView, openViews, reloadEvents, render, state, update } from './runtime.js';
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
    store.get(TABLE_KEY).then((t) => { table = t?.format === 1 && Array.isArray(t.entries) ? t : null; }, () => { table = null; }).finally(() => { loading = false; render(); });
  }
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
      if (!json) throw new Error('Im ZIP ist keine JSON-Datei. Bitte das ZIP „Downloadbare Dateien für Programmierer“ der DLG wählen.');
      bytes = new Uint8Array(json);
    } else if (head[0] === 0x25 && head[1] === 0x50) {
      throw new Error('Das ist das PDF. Die App braucht das ZIP „Downloadbare Dateien für Programmierer“ von derselben Seite.');
    }
    const parsed = parseFeedTable(new TextDecoder().decode(bytes));
    const next = /** @type {StoredTable} */ ({ format: 1, readAt: now(), ...parsed });
    await store.set(TABLE_KEY, next);
    table = next;
    update(() => { state.message = `Futterwerttabelle gespeichert: ${next.entries.length} Einträge.`; });
  } catch (err) {
    update(() => { state.message = `Tabelle nicht eingelesen: ${err instanceof Error ? err.message : err}`; });
  }
}

/** Nährstoffe eines Futtermittels: vorhandene Werte zeigen, sonst gleich zur Auswahl @param {string} id */
export function openFeedNutrients(id) {
  const feed = state.master.feed[id];
  if (!feed) return;
  if (state.view?.kind === 'feed' && hasUnsavedInput(state.view)) return update(() => { state.message = 'Bitte das Futtermittel zuerst speichern.'; window.scrollTo(0, 0); });
  update(() => openView(/** @type {any} */ (feed).nutrients ? { kind: 'nutrient-feed', id } : { kind: 'nutrient-pick', id, q: '' }));
}

/** Liste der Auswahl: ohne Suche erst die Vorschläge @param {{id:string, q:string}} v */
export function entryListHtml(v) {
  const feed = state.master.feed[v.id];
  const entries = feedTable()?.entries ?? [];
  if (v.q.trim()) return renderEntryList({ found: searchFeedTable(entries, v.q) });
  return renderEntryList({ suggested: suggestFeedTableEntries(feed, feed.categoryId ? categoryPath(feed.categoryId, state.master.feedCategory) : '', entries), found: entries });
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
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  }
}

export async function saveFeedNutrients() {
  const v = /** @type {any} */ (state.view);
  const entry = v?.kind === 'nutrient-entry' ? feedTable()?.entries.find((e) => e.id === v.entryId) : undefined;
  if (entry) await save(v.id, nutrientsFromEntry(entry), `Nährstoffe für „${state.master.feed[v.id].name}“ gespeichert.`);
}

export async function removeFeedNutrients() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-feed') return;
  const name = state.master.feed[v.id].name;
  if (await confirmDialog(`Nährstoffe von „${name}“ entfernen?`, { ok: 'Entfernen', danger: true })) await save(v.id, undefined, `Nährstoffe von „${name}“ entfernt.`);
}
