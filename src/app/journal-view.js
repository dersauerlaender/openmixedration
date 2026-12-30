// Protokoll im Verlauf: alle Einträge lesbar, mit Filter. Nur Darstellung; Einordnung und Filter im Kern.

import { esc } from './home.js';
import { formatStock, formatPercent, formatEuroPerT, formatKg, formatDate } from './format.js';
import { deviceName } from './sync-view.js';
import { mainCategoryId, PASTURE_ID } from '../core/index.js';
import { milkSourceName, monthLabel, formatCt, formatContents } from './milk-view.js';
import { methodLabels } from './dm-view.js';
import { dateLocale, tr, trMessage } from './i18n.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Preis mit Bezug (FM/TM), wie eingegeben; leer ohne Preis @param {any} p */
const priceNote = (p) => p.pricePerTDm !== undefined ? ` · ${formatEuroPerT(p.pricePerTDm)} ${tr('TM')}` : p.pricePerT !== undefined ? ` · ${formatEuroPerT(p.pricePerT)} ${tr('FM')}` : '';

const categories = () => ([
  { key: 'feeding', label: tr('Fütterungen') },
  { key: 'stock', label: tr('Lager') },
  { key: 'dm', label: tr('TS-Messungen') },
  { key: 'masterData', label: tr('Stammdaten') },
]);

/** @type {() => Record<string, string>} */
const entityNames = () => ({ feed: tr('Futtermittel'), feedGroup: tr('Gruppe'), ration: tr('Ration'), storage: tr('Lagerort'), feedCategory: tr('Kategorie'), device: tr('Gerät'), analysisView: tr('Ansicht'), setting: tr('Einstellung') });
/** @type {() => Record<string, string>} */
const fieldNames = () => ({
  name: tr('Name'), dmFraction: tr('TS-Gehalt'), stockTracked: tr('Lagerführung'), homeGrown: tr('Selbst erzeugt'), categoryId: tr('Kategorie'), rangeGroup: tr('Reichweite zusammen mit'), lastUntil: tr('Soll reichen bis'), emptyAppointment: tr('Kalendertermin'), animalCount: tr('Tierzahl'), lactating: tr('Laktierend'), dryPhase: tr('Trockensteher'), bodyMassKg: tr('Gewicht je Tier'), milkFatPercent: tr('Fett in %'), milkProteinPercent: tr('Eiweiß in %'), feedLimits: tr('Mindest- und Höchstmengen'),
  refusalAllowance: tr('Restfutter'), defaultIntervalHours: tr('Stunden'), validFrom: tr('gültig ab'), transitionDays: tr('Übergang in Tagen'), pasture: tr('Weide'), pastureEffect: tr('Wirkung der Weide'), feedType: tr('Futterart'), items: tr('Positionen'), sequence: tr('Beladereihenfolge'),
  groupId: tr('Gruppe'), archived: tr('archiviert'), kind: tr('Art'), capacityFmKg: tr('Kapazität'), weatherExposed: tr('wetteroffen'), parentId: tr('übergeordnet'),
  withdrawal: tr('Entnahme'), mixed: tr('Mischlager'), dmIntervalDays: tr('TS-Erinnerung'), nutrients: tr('Nährstoffe'), gentle: tr('Sanft'), gentleDays: tr('Tage'), gentleWhen: tr('Wann'),
});
/** @type {() => Record<string, string>} */
const withdrawalNames = () => ({ together: tr('zusammen'), sequential: tr('nacheinander'), separate: tr('einzeln') });

const dateTime = (iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** @param {string} field @param {any} v @param {MasterData} master */
function value(field, v, master) {
  if (v === undefined || v === null) return '–';
  if (field === 'categoryId' || field === 'parentId') return master.feedCategory[v]?.name ?? '?';
  if (field === 'feedType') return master.feedCategory[mainCategoryId(v)]?.name ?? v;
  if (field === 'dmFraction' || field === 'refusalAllowance') return formatPercent(v);
  if (field === 'capacityFmKg') return formatStock(v);
  if (field === 'withdrawal') return withdrawalNames()[v] ?? v;
  if (field === 'gentleWhen') return v === 'after' ? tr('ab der Umstellung') : tr('davor');
  if (field === 'dryPhase') return { single: tr('ganze Zeit'), early: tr('früh'), close: tr('Vorbereitung') }[/** @type {string} */ (v)] ?? v;
  if (typeof v === 'boolean') return v ? tr('ja') : tr('nein');
  if (field === 'emptyAppointment') return formatDate(v.date);
  if (field === 'nutrients') return String(v.name ?? tr('geändert'));
  if (typeof v === 'object') return tr('geändert');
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
      return { title: p.manual ? tr('Fütterung nachgetragen') : tr('Fütterung'), detail: `${p.rationName ?? ''} · ${tr('{kg} FM', { kg: p.totals ? formatKg(p.totals.actualFmKg) : '' })} · ${tr('{count} Tiere', { count: p.animalCount ?? '' })}`, action: 'open-feeding', actionId: e.id };
    case 'feeding.corrected':
      return { title: tr('Fütterung korrigiert'), detail: `${p.replacement?.rationName ?? ''} · ${p.reason ?? ''}`, action: 'open-feeding', actionId: p.feedingId };
    case 'feeding.voided':
      return { title: tr('Fütterung storniert'), detail: p.reason ?? '', action: 'open-feeding', actionId: p.feedingId };
    case 'batch.corrected':
      return { title: tr('Einlagerung korrigiert'), detail: p.storedAt ? tr('eingelagert am {date}', { date: new Date(p.storedAt).toLocaleDateString(dateLocale(), { timeZone: 'Europe/Berlin' }) }) : '', action: 'open-batch', actionId: p.batchId };
    case 'supplement.consumed': {
      const d = (/** @type {string} */ x) => new Date(`${x}T12:00:00Z`).toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
      return { title: tr('Verbrauch Zufütterung'), detail: `${feed(p.feedId)} · ${formatStock(p.fmKg)} ${p.from === p.to ? tr('am {date}', { date: d(p.from) }) : tr('vom {from} bis {to}', { from: d(p.from), to: d(p.to) })}${p.source === 'robot' ? ` · ${tr('Roboter-Tabelle')}` : ''}${p.note ? ` · ${p.note}` : ''}` };
    }
    case 'batch.moved':
      return { title: tr('Umgelagert'), detail: tr('{kg} nach {name}', { kg: formatKg(p.fmKg), name: master.storage[p.toStorageId]?.name ?? '?' }), action: 'open-batch', actionId: p.batchId };
    case 'bales.counted':
      return { title: tr('Ballen gezählt'), detail: `${tr('{count} verfüttert', { count: p.fedCount })}${p.discardedCount ? `, ${tr('{count} verworfen', { count: p.discardedCount })}` : ''}${p.fmKg ? ` · ${tr('{kg} gewogen', { kg: formatKg(p.fmKg) })}` : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'wagon.unloaded':
      return { title: tr('Rest entladen'), detail: tr('{kg} FM bei {name}', { kg: formatKg(p.fmKg), name: p.groupName ?? '' }), action: 'open-feeding', actionId: p.sourceFeedingId };
    case 'wagon.discarded':
      return { title: tr('Rest verworfen'), detail: `${tr('{kg} FM', { kg: formatKg(p.fmKg) })}${p.reason ? ` · ${p.reason}` : ''}`, action: 'open-feeding', actionId: p.sourceFeedingId };
    case 'batch.stored':
      return { title: tr('Eingelagert'), detail: `${feed(p.feedId)} · ${tr('{amount} in {name}', { amount: formatStock(p.fmKg), name: store(p.storageId) })}${priceNote(p)}`, action: 'open-batch', actionId: e.id };
    case 'batch.priceChanged':
      return { title: tr('Preis geändert'), detail: `${feed(byId.get(p.batchId)?.payload.feedId)} · ${priceNote(p).slice(3) || '–'}${p.provisional ? ` (${tr('vorläufig')})` : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'discard.recorded':
      return { title: tr('Verwurf'), detail: `${feed(p.feedId)} · ${formatStock(p.fmKg)} · ${trMessage(p.reason ?? '')}${p.feedingId ? ` · ${tr('während der Fütterung')}` : ''}`, action: 'open-batch', actionId: p.batchId };
    case 'inventory.counted':
      return { title: p.fmKg === 0 ? tr('Als leer gemeldet') : tr('Inventur'), detail: `${feed(byId.get(p.batchId)?.payload.feedId)} · ${tr('gezählt {amount}', { amount: formatStock(p.fmKg) })}`, action: 'open-batch', actionId: p.batchId };
    case 'feed.levelRecorded': {
      const fr = (/** @type {number} */ f) => (f >= 0.999 ? tr('voll') : Math.abs(f - 0.75) < 0.01 ? '¾' : Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 0.25) < 0.01 ? '¼' : f <= 0.001 ? tr('leer') : `${Math.round(f * 100)} %`);
      if (p.opened) return { title: tr('Stand'), detail: `${feed(p.feedId)}: ${tr('neuer Ballen geöffnet')} · ${formatKg(p.kgPerBale)}`, action: 'open-batch', actionId: p.batchId };
      if (p.openFraction !== undefined) return { title: tr('Stand'), detail: `${feed(p.feedId)}: ${p.openFraction <= 0 ? tr('offener Ballen leer') : tr('Stand {part} Ballen', { part: fr(p.openFraction) })}` };
      return { title: tr('Stand'), detail: `${feed(p.feedId)}: ${formatStock(p.fmKg)}${p.fmKg === 0 ? ` (${tr('leer')})` : ''}` };
    }
    case 'silo.measured':
      return { title: tr('Restlänge gemessen'), detail: `${store(p.storageId)} · ${String(p.remainingLengthM).replace('.', ',')} m` };
    case 'silo.dimensioned':
      return { title: tr('Silomaße eingetragen'), detail: `${store(p.storageId)} · ${tr('{length} m lang', { length: String(p.geometry?.lengthM ?? '').replace('.', ',') })}` };
    case 'milk.priceSet':
      return { title: tr('Milchpreis'), detail: `${monthLabel(p.month)} · ${formatCt(p.ctPerKg)}` };
    case 'milk.recorded': {
      const days = p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`;
      const amount = p.totalKg !== undefined ? formatKg(p.totalKg) : tr('{kg} je Kuh und Tag', { kg: formatKg(p.perCowKg) });
      return { title: tr('Milch'), detail: `${amount} (${milkSourceName(p.source)}) · ${days} · ${p.groupId ? master.feedGroup[p.groupId]?.name ?? p.groupId : tr('alle laktierenden')}` };
    }
    case 'milk.analysed':
      return { title: tr('Fett und Eiweiß der Milch'), detail: `${formatContents(p)} · ${p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`} · ${p.source === 'robot' ? tr('Roboter') : p.source === 'tanker' ? tr('Molkerei') : tr('andere Quelle')} · ${p.groupId ? master.feedGroup[p.groupId]?.name ?? p.groupId : tr('alle laktierenden')}` };
    case 'mix.dmMeasured':
      return { title: tr('TS der Mischung gemessen: {percent}', { percent: formatPercent(p.dmFraction) }), detail: p.computedDmFraction ? tr('berechnet {percent}', { percent: formatPercent(p.computedDmFraction) }) : '' };
    case 'feed.analysed':
      return { title: p.source === 'label' ? tr('Werte laut Lieferschein') : p.source === 'table' ? tr('Richtwerte aus der Tabelle') : tr('Laborwerte'), detail: `${p.feedId === PASTURE_ID ? tr('Weide') : feed(p.feedId)}${p.table?.name ? ` · ${p.table.name}` : ''} · ${formatDate(p.date)}${p.batchId ? ` · ${tr('für eine Charge')}` : ''}${p.note ? ` · ${p.note}` : ''}`, action: 'nutrient-feed', actionId: p.feedId };
    case 'dm.measured':
      return { title: tr('TS-Messung'), detail: `${feed(p.feedId)} · ${formatPercent(p.dmFraction)} · ${methodLabels()[p.method] ?? p.method}${p.retroactive ? ` · ${tr('rückwirkend')}` : ''}${p.note ? ` · ${p.note}` : ''}` };
    case 'masterdata.changed': {
      const obj = /** @type {any} */ (master)[p.entity]?.[p.entityId];
      const created = p.changes?.some((c) => c.field === 'name' && c.from === undefined);
      const fields = (p.changes ?? []).filter((c) => !created || c.field === 'name').map((c) => (created ? '' : `${fieldNames()[c.field] ?? c.field}: ${value(c.field, c.from, master)} → ${value(c.field, c.to, master)}`)).filter(Boolean);
      const entity = entityNames()[p.entity] ?? p.entity;
      return { title: created ? tr('{name} angelegt', { name: entity }) : tr('{name} geändert', { name: entity }), detail: `${obj?.name ?? p.entityId}${fields.length ? ` · ${fields.join(', ')}` : ''}` };
    }
    case 'masterdata.conflictResolved':
      return { title: tr('Konflikt erledigt'), detail: '' };
    case 'duplicate.confirmed':
      return { title: tr('Zwei Fütterungen behalten'), detail: tr('nicht doppelt erfasst') };
    case 'entry.voided': {
      const t = byId.get(p.eventId);
      const inner = t ? describe({ event: t, category: x.category }, master, byId) : { title: tr('Eintrag'), detail: '' };
      return { title: tr('Storniert: {title}', { title: inner.title }), detail: `${inner.detail}${p.reason ? ` · ${p.reason}` : ''}` };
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
    ? rows.join('') + (rows.length >= info.limit ? `<button class="link" data-action="journal-more">${tr('Weitere anzeigen')}</button>` : '')
    : `<p class="muted">${tr('Keine Einträge für diesen Filter.')}</p>`;
}

/**
 * @param {{categories: string[], preset?: string, from: string, to: string, deviceId: string, q: string}} f
 * @param {{devices: {id:string, name:string}[], presets: readonly {key:string, label:string}[], list: string, count: number}} info
 */
export function renderJournal(f, info) {
  const chip = (action, value, label, on) => `<button data-action="${action}" data-value="${value}" class="${on ? 'on' : ''}">${label}</button>`;
  return `
    <section class="card filters">
      <div class="chip-row">${chip('journal-cat', '', tr('Alle'), !f.categories.length)}${categories().map((c) => chip('journal-cat', c.key, c.label, f.categories.includes(c.key))).join('')}</div>
      <div class="chip-row">${info.presets.map((p) => chip('journal-preset', p.key, p.label, f.preset === p.key)).join('')}${chip('journal-preset', 'all', tr('Gesamt'), f.preset === 'all')}</div>
      <div class="two">
        <label class="input"><span class="label">${tr('von')}</span><input type="date" data-journal="from" value="${esc(f.from)}"></label>
        <label class="input"><span class="label">${tr('bis')}</span><input type="date" data-journal="to" value="${esc(f.to)}"></label>
      </div>
      ${info.devices.length > 1 ? `<label class="input"><span class="label">${tr('Gerät')}</span><select data-journal="deviceId"><option value="">${tr('alle Geräte')}</option>${info.devices.map((d) => `<option value="${esc(d.id)}" ${d.id === f.deviceId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>` : ''}
      <label class="input"><span class="label">${tr('Suchen')}</span><input type="search" data-journal="q" value="${esc(f.q)}" placeholder="${tr('z. B. Gras, Schimmel, Stall-PC')}"></label>
    </section>
    <section class="card"><h2>${info.count === 1 ? tr('1 Eintrag') : tr('{count} Einträge', { count: info.count })}</h2><div class="journal" id="journal-list">${info.list}</div></section>`;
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
    ${info.voidedBy ? `<p class="message">${tr('Storniert am {date}', { date: esc(dateTime(info.voidedBy.occurredAt)) })}${info.voidedBy.payload.reason ? ` · ${esc(info.voidedBy.payload.reason)}` : ''}</p>` : ''}
    <div class="form">
      ${d.action ? `<button class="secondary big" data-action="${d.action}" data-id="${esc(d.actionId ?? '')}">${tr('Öffnen')}</button>` : ''}
      ${info.canVoid ? `<button class="secondary big danger" data-action="void-entry">${tr('Stornieren')}</button>` : ''}
    </div>
    ${info.canVoid ? `<p class="muted small">${tr('Storno nimmt nur diesen Eintrag zurück; der Stand davor gilt wieder. Der Eintrag bleibt im Protokoll, mit dem Storno dazu.')}</p>` : ''}
  </section>`;
}
