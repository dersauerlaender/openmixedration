// Stammdaten (Futtermittel, Kategorien, Gruppen, Rationen) als Ereignisse.
// Jede Änderung ist ein Ereignis „Stammdaten-Änderung“ mit Objekt, Feld, altem und neuem Wert.
// Der aktuelle Stand wird immer daraus berechnet: je Feld gilt die zuletzt erfasste Änderung (recordedAt, dann ID).
// So bleiben Änderungen verschiedener Felder auf zwei Geräten beide erhalten. Die Bestätigung widersprüchlicher
// Änderungen beim Abgleich kommt mit dem Sync (Stufe 2).

import { DRY_PHASES } from './dryguide.js';
import { stableStringify } from './backup.js';
import { addDerivedBaleRations } from './balerations.js';
import { addMainCategories, categoryFeedType, isMainCategory, MAIN_CATEGORIES } from './feedcategories.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

export const MASTER_DATA_ENTITIES = /** @type {const} */ (['feed', 'feedCategory', 'feedGroup', 'ration', 'storage', 'device', 'analysisView', 'setting']);

/** @typedef {typeof MASTER_DATA_ENTITIES[number]} MasterDataEntity */

/**
 * @typedef {Object} FieldChange
 * @property {string} field
 * @property {any} [from] fehlt, wenn das Feld vorher nicht gesetzt war
 * @property {any} [to] fehlt, wenn das Feld entfernt wurde
 */

/**
 * @typedef {Object} MasterDataPayload
 * @property {MasterDataEntity} entity
 * @property {string} entityId
 * @property {FieldChange[]} changes
 */

/**
 * @typedef {Object} MasterData
 * @property {Record<string, import('./types.js').Feed & {archived?:boolean}>} feed
 * @property {Record<string, import('./types.js').FeedCategory & {archived?:boolean}>} feedCategory
 * @property {Record<string, import('./types.js').FeedGroup & {archived?:boolean}>} feedGroup
 * @property {Record<string, import('./types.js').Ration & {archived?:boolean}>} ration
 * @property {Record<string, import('./types.js').Storage & {archived?:boolean}>} storage
 * @property {Record<string, {id:string, name:string}>} device Gerätenamen (ID = deviceId)
 */

/**
 * Geänderte Felder zweier Stände eines Objekts (oberste Ebene; verschachtelte Werte werden als Ganzes verglichen).
 * Die ID ist kein Feld. Ergebnis nach Feldname sortiert.
 * @param {Record<string, any>|undefined} before
 * @param {Record<string, any>} after
 * @returns {FieldChange[]}
 */
export function diffFields(before, after) {
  const old = before ?? {};
  const fields = [...new Set([...Object.keys(old), ...Object.keys(after)])].filter((f) => f !== 'id').sort();
  /** @type {FieldChange[]} */
  const changes = [];
  for (const field of fields) {
    const from = old[field];
    const to = after[field];
    if (from === undefined && to === undefined) continue;
    if (from !== undefined && to !== undefined && stableStringify(from) === stableStringify(to)) continue;
    changes.push({ field, from, to });
  }
  return changes;
}

/**
 * Inhalt eines Ereignisses „Stammdaten-Änderung“. null, wenn sich nichts geändert hat.
 * @param {{entity: string, before?: Record<string, any>, after: Record<string, any>}} input
 * @returns {MasterDataPayload|null}
 */
export function masterDataChange({ entity, before, after }) {
  if (!MASTER_DATA_ENTITIES.includes(/** @type {any} */ (entity))) throw new Error(`Unbekannte Stammdaten-Art: ${entity}`);
  if (typeof after?.id !== 'string' || !after.id) throw new Error('Stammdaten brauchen eine ID');
  if (before && before.id !== after.id) throw new Error('Die ID eines Stammdatums darf sich nicht ändern');
  const changes = diffFields(before, after);
  if (!changes.length) return null;
  // Als reines JSON, damit Speicher und Sicherungsdatei denselben Inhalt haben (undefined fällt weg)
  return JSON.parse(JSON.stringify({ entity, entityId: after.id, changes }));
}

/** @param {OmrEvent} a @param {OmrEvent} b */
const byRecorded = (a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Aktueller Stand aller Stammdaten aus den Ereignissen.
 * @param {OmrEvent[]} events
 * @returns {MasterData}
 */
export function projectMasterData(events) {
  /** @type {any} */
  const data = Object.fromEntries(MASTER_DATA_ENTITIES.map((e) => [e, {}]));
  // Stornierte Änderungen zählen nicht: dann gilt wieder der Stand davor
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  const relevant = events.filter((e) => e.type === 'masterdata.changed' && !voided.has(e.id)).sort(byRecorded);
  for (const event of relevant) {
    const { entity, entityId, changes } = /** @type {MasterDataPayload} */ (event.payload);
    if (!data[entity]) continue; // unbekannte Art aus einer neueren Version: nicht anfassen
    const obj = data[entity][entityId] ?? { id: entityId };
    for (const c of changes) {
      if (c.to === undefined) delete obj[c.field];
      else obj[c.field] = structuredClone(c.to);
    }
    data[entity][entityId] = obj;
  }
  return addDerivedBaleRations(addMainCategories(data), events);
}

/**
 * Nicht archivierte Objekte, nach Name sortiert.
 * @template {{id:string, name:string, archived?:boolean}} T
 * @param {Record<string, T>} byId
 * @param {{includeArchived?: boolean}} [options]
 * @returns {T[]}
 */
export function activeEntities(byId, { includeArchived = false } = {}) {
  return Object.values(byId)
    .filter((x) => includeArchived || !x.archived)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** @param {string} name */
const normName = (name) => name.trim().toLocaleLowerCase('de');

/**
 * @param {{id:string, name:string}} obj
 * @param {Record<string, {id:string, name:string, archived?:boolean}>} others
 * @param {string} what
 * @returns {string[]}
 */
function checkName(obj, others, what) {
  if (typeof obj.name !== 'string' || !obj.name.trim()) return ['Bitte einen Namen eingeben.'];
  const clash = Object.values(others).find((o) => o.id !== obj.id && !o.archived && normName(o.name) === normName(obj.name));
  return clash ? [`${what} „${clash.name}“ gibt es schon.`] : [];
}

/**
 * Prüft ein Futtermittel vor dem Speichern. Leere Liste = in Ordnung.
 * @param {import('./types.js').Feed} feed
 * @param {Record<string, import('./types.js').Feed & {archived?:boolean}>} feeds alle Futtermittel
 * @returns {string[]}
 */
export function validateFeed(feed, feeds) {
  const problems = checkName(feed, feeds, 'Ein Futtermittel');
  if (!(Number.isFinite(feed.dmFraction) && feed.dmFraction > 0 && feed.dmFraction <= 1)) {
    problems.push('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  }
  const interval = /** @type {any} */ (feed).dmIntervalDays;
  if (interval !== undefined && !(Number.isInteger(interval) && interval >= 1 && interval <= 365)) problems.push('Die Erinnerung zur TS-Messung braucht ganze Tage zwischen 1 und 365.');
  if (feed.homeGrown !== undefined && typeof feed.homeGrown !== 'boolean') problems.push('Selbst erzeugt muss ja oder nein sein.');
  const type = /** @type {any} */ (feed).feedType;
  if (type !== undefined && !MAIN_CATEGORIES.some((m) => m.feedType === type)) problems.push('Bitte eine Futterart aus der Liste wählen.');
  const c = /** @type {any} */ (feed).consumption;
  if (c !== undefined) {
    if (!['bales', 'amount'].includes(c?.input)) problems.push('Verbrauch ohne Futteraufnahme: Bitte Ballen oder Menge wählen.');
    if (c?.perDayFmKg !== undefined && !(Number.isFinite(c.perDayFmKg) && c.perDayFmKg > 0)) problems.push('Die Startschätzung muss größer als 0 kg je Tag sein.');
    if (feed.stockTracked === false) problems.push('Verbrauch ohne Futteraufnahme braucht Lagerführung.');
  }
  return problems;
}

/**
 * Prüft eine Futtergruppe vor dem Speichern. Leere Liste = in Ordnung.
 * @param {import('./types.js').FeedGroup} group
 * @param {Record<string, import('./types.js').FeedGroup & {archived?:boolean}>} groups alle Gruppen
 * @returns {string[]}
 */
export function validateFeedGroup(group, groups) {
  const problems = checkName(group, groups, 'Eine Gruppe');
  if (!(Number.isInteger(group.animalCount) && group.animalCount >= 1)) problems.push('Die Tierzahl muss eine ganze Zahl ab 1 sein.');
  if (group.lactating !== undefined && typeof group.lactating !== 'boolean') problems.push('Laktierend muss ja oder nein sein.');
  if (group.dryPhase !== undefined && !DRY_PHASES.includes(group.dryPhase)) problems.push('Unbekannte Angabe bei Trockensteher.');
  if (group.lactating && group.dryPhase) problems.push('Eine Gruppe ist entweder laktierend oder Trockensteher.');
  return problems;
}

/**
 * Die an einem Tag gültige Ration einer Gruppe: die mit dem spätesten Startdatum bis zu diesem Tag,
 * sofern ihr Enddatum (einschließlich) nicht vorbei ist. Archivierte zählen nicht.
 * @param {Record<string, import('./types.js').Ration & {archived?:boolean}>} rations
 * @param {string} groupId
 * @param {string} date ISO-Datum (YYYY-MM-DD) in Ortszeit des Betriebs
 * @returns {import('./types.js').Ration|undefined}
 */
export function activeRation(rations, groupId, date) {
  return Object.values(rations)
    .filter((r) => !r.archived && rationGroupIds(r).includes(groupId) && r.validFrom <= date && (!r.validTo || r.validTo >= date))
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : a.id < b.id ? 1 : -1))[0];
}

/**
 * Nicht archivierte Rationen, die ein Futtermittel nutzen (als Position oder als aktives Futtermittel einer
 * Kategorie-Position). Solche Futtermittel dürfen nicht archiviert werden.
 * @param {Record<string, import('./types.js').Ration & {archived?:boolean}>} rations
 * @param {string} feedId
 */
export function rationsUsingFeed(rations, feedId, groups) {
  // Rationen, deren Gruppen alle archiviert sind, werden nicht mehr gefüttert
  const live = (/** @type {any} */ r) => !groups || rationGroupIds(r).some((g) => groups[g] && !groups[g].archived);
  return activeEntities(rations).filter(live).filter((r) =>
    [...r.items, ...(/** @type {any} */ (r).pastureEffect?.full?.items ?? [])].some((i) => (i.kind === 'feed' && i.feedId === feedId) || (i.kind === 'category' && i.feeds.some((/** @type {any} */ f) => f.feedId === feedId)))
    || (/** @type {any} */ (r).baleFeeds ?? []).some((/** @type {any} */ b) => b.feedId === feedId)
    || (r.supplements ?? []).some((/** @type {any} */ s) => s.feedId === feedId),
  );
}

/**
 * Status einer Ration an einem Tag: gültig, beginnt später, abgelöst bzw. beendet, oder archiviert.
 * @param {Record<string, import('./types.js').Ration & {archived?:boolean}>} rations
 * @param {import('./types.js').Ration & {archived?:boolean}} ration
 * @param {string} date ISO-Datum
 * @returns {'active'|'future'|'past'|'archived'}
 */
export function rationStatus(rations, ration, date) {
  if (ration.archived) return 'archived';
  if (ration.validFrom > date) return 'future';
  return rationGroupIds(ration).some((g) => activeRation(rations, g, date)?.id === ration.id) ? 'active' : 'past';
}

/**
 * Prüft einen Lagerort vor dem Speichern. Leere Liste = in Ordnung.
 * @param {import('./types.js').Storage} storage
 * @param {Record<string, import('./types.js').Storage & {archived?:boolean}>} storages alle Lagerorte
 * @returns {string[]}
 */
export function validateStorage(storage, storages) {
  const problems = checkName(storage, storages, 'Einen Lagerort');
  if (storage.capacityFmKg !== undefined && !(Number.isFinite(storage.capacityFmKg) && storage.capacityFmKg > 0)) {
    problems.push('Die Kapazität muss größer als 0 sein oder leer bleiben.');
  }
  return problems;
}

/**
 * Prüft eine eigene Kategorie: Sie gehört unter eine Hauptkategorie, auch über andere eigene Kategorien. Leere Liste = in Ordnung.
 * @param {import('./types.js').FeedCategory} category
 * @param {Record<string, import('./types.js').FeedCategory & {archived?:boolean}>} categories alle Kategorien
 * @returns {string[]}
 */
export function validateFeedCategory(category, categories) {
  if (isMainCategory(category.id)) return ['Hauptkategorien sind fest.'];
  const problems = checkName(category, categories, 'Eine Kategorie');
  if (category.parentId) {
    if (!categories[category.parentId] && category.parentId !== category.id) problems.push('Die übergeordnete Kategorie gibt es nicht.');
    // Schleife: von der übergeordneten Kategorie nach oben laufen und dabei nicht wieder bei sich selbst landen
    const seen = new Set([category.id]);
    let next = category.parentId;
    while (next) {
      if (seen.has(next)) { problems.push('Die Kategorie kann nicht unter sich selbst hängen (Schleife).'); break; }
      seen.add(next);
      next = categories[next]?.parentId;
    }
  }
  if (!problems.length && !categoryFeedType(category.parentId, categories)) problems.push('Bitte unter „Gehört zu“ eine Hauptkategorie wählen.');
  return problems;
}

/**
 * Nicht archivierte Futtermittel einer Kategorie und aller Unterkategorien, nach Name.
 * @param {string} categoryId
 * @param {Record<string, import('./types.js').Feed & {archived?:boolean}>} feeds
 * @param {Record<string, import('./types.js').FeedCategory>} categories
 */
export function feedsInCategory(categoryId, feeds, categories) {
  if (!categories[categoryId]) return [];
  const within = (id) => {
    for (let c = id, i = 0; c && i < 50; c = categories[c]?.parentId, i++) if (c === categoryId) return true;
    return false;
  };
  return activeEntities(feeds).filter((f) => f.categoryId && within(f.categoryId));
}

/** Pfad einer Kategorie, z. B. „Grassilage, Grünfutter › Ballensilage“ @param {string} categoryId @param {Record<string, import('./types.js').FeedCategory>} categories */
export function categoryPath(categoryId, categories) {
  const names = [];
  for (let c = categoryId, i = 0; c && categories[c] && i < 50; c = categories[c].parentId, i++) names.unshift(categories[c].name);
  return names.join(' › ');
}

/**
 * Gruppen einer Ration. Eine Ration kann mehreren Gruppen gehören (gemeinsame Grundration, Mitfüttern);
 * ältere Rationen haben nur groupId.
 * @param {import('./types.js').Ration & {groupIds?: string[]}} ration
 * @returns {string[]}
 */
export function rationGroupIds(ration) {
  const main = ration.groupId ? [ration.groupId] : [];
  return [...main, ...rationCoGroups(ration).map((g) => g.groupId)];
}

/**
 * @typedef {Object} CoGroup Mitgefütterte Gruppe einer Ration
 * @property {string} groupId
 * @property {number} [dmKgPerAnimal] kg TM je Tier und Tag aus dieser Mischung; ohne Angabe wie die Hauptgruppe
 * @property {number} [referenceAnimalCount] Tierzahl, für die die Menge eingegeben wurde (nur Anzeige)
 * @property {boolean} canFeedAlone auch allein (als eigene Beladung) fütterbar
 */

/**
 * Mitgefütterte Gruppen einer Ration. Fassung 0.18.0 hatte nur groupIds (gleiche Menge je Tier, allein fütterbar).
 * @param {any} ration
 * @returns {CoGroup[]}
 */
export function rationCoGroups(ration) {
  if (ration.coGroups?.length) return ration.coGroups.map((/** @type {any} */ g) => ({ ...g, canFeedAlone: g.canFeedAlone !== false }));
  return (ration.groupIds ?? []).filter((/** @type {string} */ g) => g !== ration.groupId).map((/** @type {string} */ groupId) => ({ groupId, canFeedAlone: true }));
}

/** Darf diese Gruppe mit dieser Ration allein gefüttert werden? @param {any} ration @param {string} groupId */
export function canFeedAlone(ration, groupId) {
  if (groupId === ration.groupId) return true;
  return rationCoGroups(ration).find((g) => g.groupId === groupId)?.canFeedAlone ?? false;
}

/**
 * Gruppen in der gespeicherten Reihenfolge; nicht genannte Gruppen behalten ihre Reihenfolge und kommen ans Ende.
 * @param {string[]} groupIds @param {string[] | undefined} saved
 */
export function orderGroups(groupIds, saved) {
  const known = (saved ?? []).filter((g) => groupIds.includes(g));
  return [...known, ...groupIds.filter((g) => !known.includes(g))];
}

/** Eine Gruppe in der Reihenfolge um eine Stelle verschieben @param {string[]} order @param {string} id @param {-1|1} dir */
export function moveInOrder(order, id, dir) {
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const out = [...order];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/**
 * Alles Archivierte zum Wiederherstellen; Rationen auch, wenn alle ihre Gruppen archiviert sind.
 * @param {any} master
 * @returns {{entity:string, id:string, name:string, reason:'archived'|'groupArchived'}[]}
 */
export function archivedEntities(master) {
  /** @type {{entity:string, id:string, name:string, reason:'archived'|'groupArchived'}[]} */
  const out = [];
  for (const entity of ['feed', 'feedCategory', 'feedGroup', 'ration', 'storage']) {
    const all = Object.values(master[entity] ?? {}).sort((/** @type {any} */ a, /** @type {any} */ b) => String(a.name).localeCompare(String(b.name), 'de'));
    for (const x of /** @type {any[]} */ (all)) {
      if (x.archived) out.push({ entity, id: x.id, name: x.name, reason: 'archived' });
      else if (entity === 'ration' && rationGroupIds(x).length && rationGroupIds(x).every((g) => master.feedGroup?.[g]?.archived)) out.push({ entity, id: x.id, name: x.name, reason: 'groupArchived' });
    }
  }
  return out;
}

const VOIDABLE = new Set(['masterdata.changed', 'wagon.unloaded', 'wagon.discarded', 'wagon.stored', 'bales.counted', 'dm.measured', 'discard.recorded', 'inventory.counted', 'batch.priceChanged', 'batch.moved', 'batch.corrected', 'supplement.consumed', 'silo.measured', 'silo.dimensioned', 'mix.dmMeasured', 'feed.levelRecorded', 'milk.recorded', 'milk.priceSet', 'feed.analysed', 'milk.analysed']);

/**
 * Kann dieser Eintrag storniert werden? Nicht doppelt, kein Storno eines Stornos, Gerätenamen nicht.
 * @param {any} event @param {any[]} events
 */
export function canVoidEntry(event, events) {
  if (!VOIDABLE.has(event.type)) return false;
  if (event.type === 'masterdata.changed' && event.payload.entity === 'device') return false;
  return !events.some((e) => e.type === 'entry.voided' && e.payload.eventId === event.id);
}
