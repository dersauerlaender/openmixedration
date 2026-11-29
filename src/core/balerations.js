// Ballen-Rationen: Eine Ration ist eine Mischration (Beladung) oder „Ballen frei“ (Vorlage nach Bedarf) mit den
// erlaubten Futtermitteln bzw. Kategorien. Je Ration lassen sich Chargen ausschließen. Gruppen, die noch auf
// „Ballen nach Bedarf“ stehen (älterer Stand), bekommen eine abgeleitete Ballen-Ration, bis eine echte angelegt ist.

/** Kennung der abgeleiteten Ballen-Ration einer Gruppe: Präfix + Gruppen-ID */
export const BALE_RATION_PREFIX = '@bales:';

/** @param {any} r */
export const isBaleRation = (r) => r?.mode === 'bales';

/** Alle Futtermittel-IDs einer Kategorie mit Unterkategorien (auch archivierte Futtermittel) */
function inCategory(/** @type {string} */ feedCategoryId, /** @type {string} */ categoryId, /** @type {Record<string, any>} */ categories) {
  for (let c = feedCategoryId, i = 0; c && i < 50; c = categories[c]?.parentId, i++) if (c === categoryId) return true;
  return false;
}

/**
 * Darf eine Charge für diese Ration verwendet werden? Ausgeschlossene Chargen nie; bei Ballen-Rationen nur Chargen
 * der erlaubten Futtermittel bzw. Kategorien (keine Angabe = alle Ballen).
 * @param {any} ration @param {{id:string, feedId:string}} batch @param {{feed:Record<string, any>, feedCategory:Record<string, any>}} master
 */
export function rationAllowsBatch(ration, batch, master) {
  if ((ration?.excludedBatchIds ?? []).includes(batch.id)) return false;
  if (!isBaleRation(ration)) return true;
  const allowed = /** @type {any[]} */ (ration.baleFeeds ?? []);
  if (!allowed.length) return true;
  const cat = master.feed[batch.feedId]?.categoryId;
  return allowed.some((a) => (a.feedId && a.feedId === batch.feedId) || (a.categoryId && cat && inCategory(cat, a.categoryId, master.feedCategory ?? {})));
}

/** Datum in Europe/Berlin @param {string} iso */
const berlinDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(iso));

/**
 * Abgeleitete Ballen-Rationen für Gruppen mit feedingMode „onDemand“ ohne eigene Ballen-Ration: gültig ab dem
 * früheren von erster Ballenvorlage der Gruppe und Umstellung der Gruppe, mit den bisher vorgelegten Futtermitteln.
 * Ändert data.ration (aus projectMasterData).
 * @param {any} data projizierte Stammdaten @param {import('./events.js').OmrEvent[]} events
 */
export function addDerivedBaleRations(data, events) {
  const voided = new Set(events.filter((e) => e.type === 'entry.voided' || e.type === 'feeding.voided').map((e) => e.payload.eventId ?? e.payload.feedingId));
  const own = new Set(Object.values(data.ration).filter((r) => isBaleRation(r) && !(/** @type {any} */ (r).archived))
    .flatMap((/** @type {any} */ r) => [r.groupId, ...(r.groupIds ?? [])]));
  for (const g of Object.values(data.feedGroup)) {
    const group = /** @type {any} */ (g);
    if (group.feedingMode !== 'onDemand' || group.archived || own.has(group.id)) continue;
    const switched = events.filter((e) => e.type === 'masterdata.changed' && e.payload.entity === 'feedGroup' && e.payload.entityId === group.id && !voided.has(e.id)
      && e.payload.changes.some((/** @type {any} */ c) => c.field === 'feedingMode' && c.to === 'onDemand')).map((e) => e.occurredAt).sort()[0];
    const bales = events.filter((e) => e.type === 'feeding.completed' && e.payload.baleFeeding && !voided.has(e.id)
      && (e.payload.groupId === group.id || (e.payload.groups ?? []).some((/** @type {any} */ x) => x.groupId === group.id)))
      .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
    const first = [switched, bales[0]?.occurredAt].filter(Boolean).sort()[0];
    const feedIds = [...new Set(bales.flatMap((e) => (e.payload.bales ?? []).map((/** @type {any} */ b) => b.feedId)).filter(Boolean))];
    const rid = `${BALE_RATION_PREFIX}${group.id}`;
    data.ration[rid] = {
      id: rid, virtual: true, mode: 'bales', groupId: group.id, name: `Ballen ${group.name}`,
      validFrom: first ? berlinDate(first) : '2000-01-01', refusalAllowance: 0, items: [], sequence: { free: false, timing: false, steps: [] },
      baleFeeds: feedIds.map((feedId) => ({ feedId })), excludedBatchIds: [],
    };
  }
  return data;
}

/**
 * Prüfung der Angaben einer Ballen-Ration (erlaubte Futtermittel und Kategorien).
 * @param {any} ration @param {Record<string, any>} feeds @param {Record<string, any>} categories @returns {string[]}
 */
export function validateBaleFeeds(ration, feeds, categories) {
  const list = /** @type {any[]} */ (ration.baleFeeds ?? []);
  if (list.some((a) => !(a.feedId && feeds[a.feedId]) && !(a.categoryId && categories[a.categoryId]))) return ['Bitte für jeden Eintrag ein Futtermittel oder eine Kategorie wählen.'];
  return [];
}

/**
 * Gruppen (aus einer gemeinsamen Vorlage), deren Ballen-Ration eine Charge nicht zulässt oder ausschließt. Gruppen
 * ohne Ballen-Ration schränken nicht ein.
 * @param {Record<string, any>} rationsByGroup gültige Ration je gewählter Gruppe
 * @param {{id:string, feedId:string}} batch @param {{feed:Record<string, any>, feedCategory:Record<string, any>}} master
 * @returns {string[]}
 */
export function groupsNotAllowing(rationsByGroup, batch, master) {
  return Object.entries(rationsByGroup).filter(([, r]) => isBaleRation(r) && !rationAllowsBatch(r, batch, master)).map(([g]) => g);
}
