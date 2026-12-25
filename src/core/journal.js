// Protokoll: alle Einträge (Ereignisse) eingeordnet nach Art, zum Filtern im Verlauf.

import { localDate } from './stock.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {'feeding'|'stock'|'dm'|'masterData'|'other'} JournalCategory */

/** @param {string} type @returns {JournalCategory} */
function categoryOf(type) {
  if (type === 'feed.analysed') return 'masterData';
  if (type.startsWith('feeding.') || type.startsWith('wagon.')) return 'feeding';
  if (/^(batch\.|discard\.|inventory\.|bales\.|supplement\.|silo\.|feed\.)/.test(type)) return 'stock';
  if (type.startsWith('dm.') || type === 'mix.dmMeasured') return 'dm';
  if (type.startsWith('masterdata.')) return 'masterData';
  return 'other';
}

/**
 * Alle Einträge, neueste (nach Zeitpunkt) zuerst. Stornos und Korrekturen gehören zur Art des betroffenen
 * Eintrags und verweisen auf ihn (targetId). Wetter-Tageswerte legt die App selbst an, sie stehen nicht im Protokoll.
 * @param {OmrEvent[]} events
 * @returns {{event: OmrEvent, category: JournalCategory, targetId?: string}[]}
 */
export function journalEntries(events) {
  const byId = new Map(events.map((e) => [e.id, e]));
  return events
    .filter((e) => e.type !== 'weather.dayRecorded')
    .map((e) => {
      const targetId = e.type === 'entry.voided' ? e.payload.eventId : e.type === 'feeding.voided' || e.type === 'feeding.corrected' ? e.payload.feedingId : e.payload?.batchId;
      const target = targetId ? byId.get(targetId) : undefined;
      const category = e.type === 'entry.voided' && target ? categoryOf(target.type) : categoryOf(e.type);
      return { event: e, category, ...(targetId ? { targetId } : {}) };
    })
    .sort((a, b) => (a.event.occurredAt < b.event.occurredAt ? 1 : a.event.occurredAt > b.event.occurredAt ? -1 : a.event.recordedAt < b.event.recordedAt ? 1 : -1));
}

/**
 * @param {ReturnType<typeof journalEntries>} entries
 * @param {{categories?: JournalCategory[], from?: string, to?: string, deviceId?: string}} filter from/to als Datum in Europe/Berlin
 */
export function filterJournal(entries, { categories, from, to, deviceId }) {
  return entries.filter((x) => {
    if (categories?.length && !categories.includes(x.category)) return false;
    if (deviceId && x.event.deviceId !== deviceId) return false;
    if (from || to) {
      const d = localDate(Date.parse(x.event.occurredAt));
      if (from && d < from) return false;
      if (to && d > to) return false;
    }
    return true;
  });
}
