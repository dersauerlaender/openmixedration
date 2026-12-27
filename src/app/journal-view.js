// Protokoll im Verlauf: alle Einträge lesbar, mit Filter. Nur Darstellung; Einordnung und Filter im Kern.

import { esc } from './home.js';
import { formatStock, formatPercent, formatEuroPerT, formatKg, formatDate } from './format.js';
import { deviceName } from './sync-view.js';
import { mainCategoryId, MILK_SOURCES, PASTURE_ID } from '../core/index.js';
import { monthLabel, formatCt, formatContents } from './milk-view.js';
import { METHOD_LABELS } from './dm-view.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Preis mit Bezug (FM/TM), wie eingegeben; leer ohne Preis @param {any} p */
const priceNote = (p) => p.pricePerTDm !== undefined ? ` · ${formatEuroPerT(p.pricePerTDm)} TM` : p.pricePerT !== undefined ? ` · ${formatEuroPerT(p.pricePerT)} FM` : '';

export const JOURNAL_CATEGORIES = /** @type {const} */ ([
  { key: 'feeding', label: 'Fütterungen' },
  { key: 'stock', label: 'Lager' },
  { key: 'dm', label: 'TS-Messungen' },
  { key: 'masterData', label: 'Stammdaten' },
]);

const ENTITY = { feed: 'Futtermittel', feedGroup: 'Gruppe', ration: 'Ration', storage: 'Lagerort', feedCategory: 'Kategorie', device: 'Gerät', analysisView: 'Ansicht', setting: 'Einstellung' };
const FIELD = {
  name: 'Name', dmFraction: 'TS-Gehalt', stockTracked: 'Lagerführung', homeGrown: 'Selbst erzeugt', categoryId: 'Kategorie', rangeGroup: 'Reichweite zusammen mit', lastUntil: 'Soll reichen bis', emptyAppointment: 'Kalendertermin', animalCount: 'Tierzahl', lactating: 'Laktierend', dryPhase: 'Trockensteher', bodyMassKg: 'Gewicht je Tier', milkFatPercent: 'Fett in %', milkProteinPercent: 'Eiweiß in %', feedLimits: 'Mindest- und Höchstmengen',
  refusalAllowance: 'Restfutter', defaultIntervalHours: 'Stunden', validFrom: 'gültig ab', transitionDays: 'Übergang in Tagen', pasture: 'Weide', pastureEffect: 'Wirkung der Weide', feedType: 'Futterart', items: 'Positionen', sequence: 'Beladereihenfolge',
  groupId: 'Gruppe', archived: 'archiviert', kind: 'Art', capacityFmKg: 'Kapazität', weatherExposed: 'wetteroffen', parentId: 'übergeordnet',
  withdrawal: 'Entnahme', mixed: 'Mischlager', dmIntervalDays: 'TS-Erinnerung', nutrients: 'Nährstoffe', gentle: 'Sanft', gentleDays: 'Tage', gentleWhen: 'Wann',
};
const WITHDRAWAL = { together: 'zusammen', sequential: 'nacheinander', separate: 'einzeln' };

const dateTime = (iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** @param {string} field @param {any} v @param {MasterData} master */
function value(field, v, master) {
  if (v === undefined || v === null) return '–';
  if (field === 'categoryId' || field === 'parentId') return master.feedCategory[v]?.name ?? '?';
  if (field === 'feedType') return master.feedCategory[mainCategoryId(v)]?.name ?? v;
  if (field === 'dmFraction' || field === 'refusalAllowance') return formatPercent(v);
  if (field === 'capacityFmKg') return formatStock(v);
  if (field === 'withdrawal') return WITHDRAWAL[/** @type {keyof typeof WITHDRAWAL} */ (v)] ?? v;
  if (field === 'gentleWhen') return v === 'after' ? 'ab der Umstellung' : 'davor';
  if (field === 'dryPhase') return { single: 'ganze Zeit', early: 'früh', close: 'Vorbereitung' }[/** @type {string} */ (v)] ?? v;
  if (typeof v === 'boolean') return v ? 'ja' : 'nein';
  if (field === 'emptyAppointment') return formatDate(v.date);
  if (field === 'nutrients') return String(v.name ?? 'geändert');
  if (typeof v === 'object') return 'geändert';
  return String(v);
}

/**
 * Titel und Detail eines Eintrags.
 * @param {{event: any, category: string, targetId?: string}} x @param {MasterData} master @param {Map<string, any>} byId
 * @returns {{title: string, detail: string, action?: string, actionId?: string}}
 */
export function describe(x, master, byId) {
  const e = x.event;
  const p = e.payload ?? {};
  const feed = (id) => master.feed[id]?.name ?? p.feeds?.[id]?.name ?? id ?? '';
  const store = (id) => master.storage[id]?.name ?? id ?? '';
  switch (e.type) {
    case 'feeding.completed':
      return { title: `Fütterung${p.manual ? ' nachgetragen' : ''}`, detail: `${p.rationName ?? ''} · ${p.totals ? formatKg(p.totals.actualFmKg) : ''} FM · ${p.animalCount ?? ''} Tiere`, action: 'open-feeding', actionId: e.id };
    case 'feeding.corrected':
      return { title: 'Fütterung korrigiert', detail: `${p.replacement?.rationName ?? ''} · ${p.reason ?? ''}`, action: 'open-feeding', actionId: p.feedingId };
    case 'feeding.voided':
      return { title: 'Fütterung storniert', detail: p.reason ?? '', action: 'open-feeding', actionId: p.feedingId };
    case 'batch.corrected':
      return { title: 'Einlagerung korrigiert', detail: p.storedAt ? `eingelagert am ${new Date(p.storedAt).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })}` : '', action: 'open-batch', actionId: p.batchId };
    case 'supplement.consumed': {
      const d = (/** @type {string} */ x) => new Date(`${x}T12:00:00Z`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      return { title: 'Verbrauch Zufütterung', detail: `${feed(p.feedId)} · ${formatStock(p.fmKg)} ${p.from === p.to ? `am ${d(p.from)}` : `vom ${d(p.from)} bis ${d(p.to)}`}${p.source === 'robot' ? ' · Roboter-Tabelle' : ''}${p.note ? ` · ${p.note}` : ''}` };
    }
    case 'batch.moved':
      return { title: 'Umgelagert', detail: `${formatKg(p.fmKg)} nach ${master.storage[p.toStorageId]?.name ?? '?'}`, action: 'open-batch', actionId: p.batchId };
    case 'bales.counted':
      return { title: 'Ballen gezählt', detail: `${p.fedCount} verfüttert${p.discardedCount ? `, ${p.discardedCount} verworfen` : ''}${p.fmKg ? ` · ${formatKg(p.fmKg)} gewogen` : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'wagon.unloaded':
      return { title: 'Rest entladen', detail: `${formatKg(p.fmKg)} FM bei ${p.groupName ?? ''}`, action: 'open-feeding', actionId: p.sourceFeedingId };
    case 'wagon.discarded':
      return { title: 'Rest verworfen', detail: `${formatKg(p.fmKg)} FM${p.reason ? ` · ${p.reason}` : ''}`, action: 'open-feeding', actionId: p.sourceFeedingId };
    case 'batch.stored':
      return { title: 'Eingelagert', detail: `${feed(p.feedId)} · ${formatStock(p.fmKg)} in ${store(p.storageId)}${priceNote(p)}`, action: 'open-batch', actionId: e.id };
    case 'batch.priceChanged':
      return { title: 'Preis geändert', detail: `${feed(byId.get(p.batchId)?.payload.feedId)} · ${priceNote(p).slice(3) || '–'}${p.provisional ? ' (vorläufig)' : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'discard.recorded':
      return { title: 'Verwurf', detail: `${feed(p.feedId)} · ${formatStock(p.fmKg)} · ${p.reason ?? ''}${p.feedingId ? ' · während der Fütterung' : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'inventory.counted':
      return { title: p.fmKg === 0 ? 'Als leer gemeldet' : 'Inventur', detail: `${feed(byId.get(p.batchId)?.payload.feedId)} · gezählt ${formatStock(p.fmKg)}`, action: 'open-batch', actionId: p.batchId };
    case 'feed.levelRecorded': {
      const fr = (/** @type {number} */ f) => (f >= 0.999 ? 'voll' : Math.abs(f - 0.75) < 0.01 ? '¾' : Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 0.25) < 0.01 ? '¼' : f <= 0.001 ? 'leer' : `${Math.round(f * 100)} %`);
      if (p.opened) return { title: 'Stand', detail: `${feed(p.feedId)}: neuer Ballen geöffnet · ${formatKg(p.kgPerBale)}`, action: 'open-batch', actionId: p.batchId };
      if (p.openFraction !== undefined) return { title: 'Stand', detail: `${feed(p.feedId)}: ${p.openFraction <= 0 ? 'offener Ballen leer' : `Stand ${fr(p.openFraction)} Ballen`}` };
      return { title: 'Stand', detail: `${feed(p.feedId)}: ${formatStock(p.fmKg)}${p.fmKg === 0 ? ' (leer)' : ''}` };
    }
    case 'silo.measured':
      return { title: 'Restlänge gemessen', detail: `${store(p.storageId)} · ${String(p.remainingLengthM).replace('.', ',')} m` };
    case 'silo.dimensioned':
      return { title: 'Silomaße eingetragen', detail: `${store(p.storageId)} · ${String(p.geometry?.lengthM ?? '').replace('.', ',')} m lang` };
    case 'milk.priceSet':
      return { title: 'Milchpreis', detail: `${monthLabel(p.month)} · ${formatCt(p.ctPerKg)}` };
    case 'milk.recorded': {
      const days = p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`;
      const amount = p.totalKg !== undefined ? formatKg(p.totalKg) : `${formatKg(p.perCowKg)} je Kuh und Tag`;
      return { title: 'Milch', detail: `${amount} (${MILK_SOURCES.find((s) => s.key === p.source)?.label ?? 'andere Quelle'}) · ${days} · ${p.groupId ? master.feedGroup[p.groupId]?.name ?? p.groupId : 'alle laktierenden'}` };
    }
    case 'milk.analysed':
      return { title: 'Fett und Eiweiß der Milch', detail: `${formatContents(p)} · ${p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`} · ${p.source === 'robot' ? 'Roboter' : p.source === 'tanker' ? 'Molkerei' : 'andere Quelle'} · ${p.groupId ? master.feedGroup[p.groupId]?.name ?? p.groupId : 'alle laktierenden'}` };
    case 'mix.dmMeasured':
      return { title: `TS der Mischung gemessen: ${formatPercent(p.dmFraction)}`, detail: p.computedDmFraction ? `berechnet ${formatPercent(p.computedDmFraction)}` : '' };
    case 'feed.analysed':
      return { title: p.source === 'label' ? 'Werte laut Lieferschein' : p.source === 'table' ? 'Richtwerte aus der Tabelle' : 'Laborwerte', detail: `${p.feedId === PASTURE_ID ? 'Weide' : feed(p.feedId)}${p.table?.name ? ` · ${p.table.name}` : ''} · ${formatDate(p.date)}${p.batchId ? ' · für eine Charge' : ''}${p.note ? ` · ${p.note}` : ''}`, action: 'nutrient-feed', actionId: p.feedId };
    case 'dm.measured':
      return { title: 'TS-Messung', detail: `${feed(p.feedId)} · ${formatPercent(p.dmFraction)} · ${METHOD_LABELS[/** @type {keyof typeof METHOD_LABELS} */ (p.method)] ?? p.method}${p.retroactive ? ' · rückwirkend' : ''}${p.note ? ` · ${p.note}` : ''}` };
    case 'masterdata.changed': {
      const obj = /** @type {any} */ (master)[p.entity]?.[p.entityId];
      const created = p.changes?.some((c) => c.field === 'name' && c.from === undefined);
      const fields = (p.changes ?? []).filter((c) => !created || c.field === 'name').map((c) => (created ? '' : `${FIELD[/** @type {keyof typeof FIELD} */ (c.field)] ?? c.field}: ${value(c.field, c.from, master)} → ${value(c.field, c.to, master)}`)).filter(Boolean);
      return { title: `${ENTITY[/** @type {keyof typeof ENTITY} */ (p.entity)] ?? p.entity} ${created ? 'angelegt' : 'geändert'}`, detail: `${obj?.name ?? p.entityId}${fields.length ? ` · ${fields.join(', ')}` : ''}` };
    }
    case 'masterdata.conflictResolved':
      return { title: 'Konflikt erledigt', detail: '' };
    case 'duplicate.confirmed':
      return { title: 'Zwei Fütterungen behalten', detail: 'nicht doppelt erfasst' };
    case 'entry.voided': {
      const t = byId.get(p.eventId);
      const inner = t ? describe({ event: t, category: x.category }, master, byId) : { title: 'Eintrag', detail: '' };
      return { title: `Storniert: ${inner.title}`, detail: `${inner.detail}${p.reason ? ` · ${p.reason}` : ''}` };
    }
    default:
      return { title: e.type, detail: '' };
  }
}

/**
 * @param {ReturnType<typeof import('../core/journal.js').filterJournal>} entries bereits gefiltert
 * @param {{master: MasterData, byId: Map<string, any>, ownDeviceId: string, q: string, limit: number}} info
 */
export function renderJournalList(entries, info) {
  const q = info.q.trim().toLocaleLowerCase('de');
  const rows = [];
  for (const x of entries) {
    const d = describe(x, info.master, info.byId);
    const who = deviceName(info.master, x.event.deviceId, info.ownDeviceId);
    if (q && !`${d.title} ${d.detail} ${who}`.toLocaleLowerCase('de').includes(q)) continue;
    // Fütterungen öffnen ihre eigene Ansicht (mit Storno), alles andere die Eintragsansicht (öffnen, stornieren)
    const feeding = x.event.type.startsWith('feeding.');
    const action = feeding ? d.action : 'journal-entry';
    const actionId = feeding ? d.actionId : x.event.id;
    rows.push(`<${action ? `button class="journal-row" data-action="${action}" data-id="${esc(actionId ?? '')}"` : 'div class="journal-row"'}>
      <span class="j-main"><strong>${esc(d.title)}</strong>${d.detail ? ` · ${esc(d.detail)}` : ''}</span>
      <span class="j-sub muted small">${esc(dateTime(x.event.occurredAt))}${x.event.deviceId === info.ownDeviceId ? '' : ` · ${esc(who)}`}</span>
    </${action ? 'button' : 'div'}>`);
    if (rows.length >= info.limit) break;
  }
  return rows.length
    ? rows.join('') + (rows.length >= info.limit ? `<button class="link" data-action="journal-more">Weitere anzeigen</button>` : '')
    : '<p class="muted">Keine Einträge für diesen Filter.</p>';
}

/**
 * @param {{categories: string[], preset?: string, from: string, to: string, deviceId: string, q: string}} f
 * @param {{devices: {id:string, name:string}[], presets: readonly {key:string, label:string}[], list: string, count: number}} info
 */
export function renderJournal(f, info) {
  const chip = (action, value, label, on) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  return `
    <section class="card filters">
      <div class="chip-row">${chip('journal-cat', '', 'Alle', !f.categories.length)}${JOURNAL_CATEGORIES.map((c) => chip('journal-cat', c.key, c.label, f.categories.includes(c.key))).join('')}</div>
      <div class="chip-row">${info.presets.map((p) => chip('journal-preset', p.key, p.label, f.preset === p.key)).join('')}${chip('journal-preset', 'all', 'Gesamt', f.preset === 'all')}</div>
      <div class="two">
        <label class="input"><span class="label">von</span><input type="date" data-journal="from" value="${esc(f.from)}"></label>
        <label class="input"><span class="label">bis</span><input type="date" data-journal="to" value="${esc(f.to)}"></label>
      </div>
      ${info.devices.length > 1 ? `<label class="input"><span class="label">Gerät</span><select data-journal="deviceId"><option value="">alle Geräte</option>${info.devices.map((d) => `<option value="${esc(d.id)}" ${d.id === f.deviceId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : ''}
      <label class="input"><span class="label">Suchen</span><input type="search" data-journal="q" value="${esc(f.q)}" placeholder="z. B. Gras, Schimmel, Stall-PC"></label>
    </section>
    <section class="card"><h2>${info.count} ${info.count === 1 ? 'Eintrag' : 'Einträge'}</h2><div class="journal" id="journal-list">${info.list}</div></section>`;
}

/**
 * Ein Eintrag aus dem Protokoll: was, wann, welches Gerät; öffnen und stornieren.
 * @param {any} event @param {{master: MasterData, byId: Map<string, any>, ownDeviceId: string, category: string, canVoid: boolean, voidedBy?: any}} info
 */
export function renderEntry(event, info) {
  const d = describe({ event, category: info.category }, info.master, info.byId);
  return `<section class="card">
    <h2>${esc(d.title)}</h2>
    ${d.detail ? `<p>${esc(d.detail)}</p>` : ''}
    <p class="muted small">${esc(dateTime(event.occurredAt))} · ${esc(deviceName(info.master, event.deviceId, info.ownDeviceId))}</p>
    ${info.voidedBy ? `<p class="message">Storniert am ${esc(dateTime(info.voidedBy.occurredAt))}${info.voidedBy.payload.reason ? ` · ${esc(info.voidedBy.payload.reason)}` : ''}</p>` : ''}
    <div class="form">
      ${d.action ? `<button class="secondary big" data-action="${d.action}" data-id="${esc(d.actionId ?? '')}">Öffnen</button>` : ''}
      ${info.canVoid ? '<button class="secondary big danger" data-action="void-entry">Stornieren</button>' : ''}
    </div>
    ${info.canVoid ? '<p class="muted small">Storno nimmt nur diesen Eintrag zurück; der Stand davor gilt wieder. Der Eintrag bleibt im Protokoll, mit dem Storno dazu.</p>' : ''}
  </section>`;
}
