// Futterkosten: Abbuchungen je Charge × aktueller Preis der Charge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, masterDataChange, feedCosts, feedingCost, feedingReport, computeStock } from '../src/core/index.js';
import { renderReport } from '../src/app/report-view.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });

const feeds = {
  gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
  min: { id: 'min', name: 'Mineral', dmFraction: 0.95, stockTracked: false },
  kf: { id: 'kf', name: 'Kraftfutter', dmFraction: 0.88 },
  lock: { id: 'lock', name: 'Lockfutter', dmFraction: 0.88, consumption: { input: 'amount' } },
};
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' }, fs2: { id: 'fs2', name: 'Fahrsilo 2' } };
const NOW = '2026-12-10T08:00:00.000Z';
const period = { from: '2026-11-01', to: '2026-11-30', feeds, storages, asOf: NOW };

const stored = (batchId, d, feedId, fmKg, extra = {}) => ev(EVENT_TYPES.batchStored, day(d), { feedId, storageId: 'fs1', fmKg, ...extra }, batchId);
/** Fütterung: kg FM je Futtermittel, eine Gruppe oder mehrere mit Entladen */
function feeding(d, byFeed, extra = {}, eventId = id()) {
  const items = Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId }));
  const steps = Object.entries(byFeed).map(([feedId, fmKg]) => ({ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), fmKg }] }));
  const total = Object.values(byFeed).reduce((s, x) => s + x, 0);
  return ev(EVENT_TYPES.feedingCompleted, day(d, 7), { groupId: 'lakt', groupName: 'Laktierende', animalCount: 50, hours: 24, items, steps, totals: { actualFmKg: total }, ...extra }, eventId);
}

test('Kosten = Menge je Charge × Preis der Charge, über zwei Chargen', () => {
  const events = [stored('b1', 1, 'gras', 1000, { pricePerT: 40 }), stored('b2', 2, 'gras', 5000, { pricePerT: 60 }), feeding(3, { gras: 1500 })];
  const c = feedCosts(events, period);
  close(c.totalEur, 1000 * 0.04 + 500 * 0.06);
  close(c.byGroup.lakt.eur, 70);
  close(c.byGroup.lakt.closedEur, 70);
  close(c.byFeed.gras.fmKg, 1500);
  assert.deepEqual(c.unpriced, {});
  assert.equal(c.provisional, false);
});

test('Preis später geändert: der aktuelle Preis gilt, auch rückwirkend; vorläufig wird gemeldet', () => {
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 40, priceProvisional: true }), feeding(3, { gras: 1000 })];
  assert.equal(feedCosts(events, period).provisional, true);
  const changed = [...events, ev(EVENT_TYPES.batchPriceChanged, '2026-12-05T10:00:00.000Z', { batchId: 'b1', pricePerT: 50, provisional: false })];
  const c = feedCosts(changed, period);
  close(c.totalEur, 50);
  assert.equal(c.provisional, false);
});

test('Altbestand und Charge ohne Preis: geschätzt mit dem Preis der zuletzt eingelagerten Charge', () => {
  const events = [feeding(2, { gras: 1000 }), stored('b1', 3, 'gras', 2000, { pricePerT: 30 }), stored('b2', 4, 'gras', 2000), stored('b3', 5, 'gras', 2000, { pricePerT: 50 }), feeding(6, { gras: 3000 })];
  const c = feedCosts(events, period);
  // Altbestand 1000 und b2 1000 kg geschätzt mit b3 (zuletzt eingelagert, mit Preis); b1 2000 kg zu 30 €/t
  close(c.totalEur, 1000 * 0.05 + 2000 * 0.03 + 1000 * 0.05);
  close(c.estimated.gras, 2000);
});

test('Futtermittel ohne Lagerführung und ohne Preis: Menge „ohne Preis“, keine Kosten', () => {
  const c = feedCosts([stored('b1', 1, 'gras', 5000, { pricePerT: 40 }), feeding(3, { gras: 1000, min: 20 })], period);
  close(c.totalEur, 40);
  close(c.unpriced.min, 20);
  close(c.byFeed.min.eur, 0);
});

test('Mischlager: Kosten nach Anteilen auf die Futtermittel und ihre Chargen', () => {
  const mixStorages = { ...storages, mix: { id: 'mix', name: 'Mischsilo', withdrawalMode: 'together' } };
  const components = [{ feedId: 'gras', name: 'Gras', share: 0.75, dmFraction: 0.3 }, { feedId: 'ps', name: 'PS', share: 0.25, dmFraction: 0.22 }];
  const events = [
    ev(EVENT_TYPES.batchStored, day(1), { feedId: 'gras', storageId: 'mix', fmKg: 3000, pricePerT: 40 }, 'm1'),
    ev(EVENT_TYPES.batchStored, day(1), { feedId: 'ps', storageId: 'mix', fmKg: 1000, pricePerT: 80 }, 'm2'),
    feeding(3, { '@storage:mix': 400 }, { feeds: { '@storage:mix': { name: 'Mischsilo', dmFraction: 0.28, components } } }),
  ];
  const c = feedCosts(events, { ...period, storages: mixStorages });
  close(c.byFeed.gras.eur, 300 * 0.04);
  close(c.byFeed.ps.eur, 100 * 0.08);
});

test('Mehrere Gruppen: Kosten nach Entlade-Anteil; Gruppenfilter liefert nur den Anteil', () => {
  const groups = [{ groupId: 'lakt', groupName: 'Laktierende', animalCount: 50, targetFmKg: 900 }, { groupId: 'jung', groupName: 'Jungrinder', animalCount: 10, targetFmKg: 100 }];
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 50 }), feeding(3, { gras: 1000 }, { groups, unloads: [{ groupId: 'lakt', fmKg: 800 }, { groupId: 'jung', fmKg: 200 }] })];
  const c = feedCosts(events, period);
  close(c.byGroup.lakt.eur, 40);
  close(c.byGroup.jung.eur, 10);
  const only = feedCosts(events, { ...period, groupId: 'jung' });
  close(only.totalEur, 10);
  assert.deepEqual(Object.keys(only.byGroup), ['jung']);
});

test('Verwurf ist Verlust, nicht Futterkosten; stornierte Fütterung zählt nicht; außerhalb des Zeitraums auch nicht', () => {
  const events = [
    stored('b1', 1, 'gras', 5000, { pricePerT: 40 }),
    ev(EVENT_TYPES.discardRecorded, day(2), { feedId: 'gras', batchId: 'b1', fmKg: 500, reason: 'Schimmel' }),
    feeding(3, { gras: 1000 }, {}, 'weg'),
    ev(EVENT_TYPES.entryVoided, day(3, 9), { eventId: 'weg' }),
    feeding(4, { gras: 1000 }),
    ev(EVENT_TYPES.feedingCompleted, '2026-12-02T07:00:00.000Z', feeding(1, { gras: 2000 }).payload),
  ];
  const c = feedCosts(events, period);
  close(c.lossEur, 20);
  close(c.totalEur, 40);
});

test('Vorlage nach Bedarf noch offen: in den Kosten, aber nicht je Tier und Tag', () => {
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 40 }),
    feeding(3, { gras: 500 }, { baleFeeding: true, openEnded: true, hours: null, groups: [{ groupId: 'lakt', groupName: 'Laktierende', animalCount: 50 }] })];
  const c = feedCosts(events, period);
  close(c.byGroup.lakt.eur, 20);
  close(c.byGroup.lakt.closedEur, 0);
});

test('Zufütterung von Hand: Kosten bei ihrer Gruppe', () => {
  const md = (entity, before, after, at) => ev(EVENT_TYPES.masterDataChanged, at, masterDataChange({ entity, before, after }));
  const ration = {
    id: 'r', groupId: 'lakt', name: 'L', validFrom: '2026-10-01', refusalAllowance: 0, coGroups: [{ groupId: 'kalb', canFeedAlone: true }],
    items: [{ kind: 'feed', id: 'i-gras', feedId: 'gras', amount: { value: 40, basis: 'fm', per: 'animal' } }],
    sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'fixed' } }] },
    supplements: [{ id: 'z', groupId: 'kalb', feedId: 'kf', mode: 'manual', amount: { value: 2, basis: 'fm', per: 'animal' } }],
  };
  const t0 = '2026-10-31T23:00:00.000Z'; // 1. November 00:00 Berlin
  const events = [
    md('feed', undefined, feeds.kf, '2026-10-01T08:00:00.000Z'), md('feed', undefined, feeds.gras, '2026-10-01T08:00:00.000Z'),
    md('feedGroup', undefined, { id: 'lakt', name: 'L', animalCount: 50 }, '2026-10-01T08:00:00.000Z'),
    md('feedGroup', undefined, { id: 'kalb', name: 'K', animalCount: 10 }, '2026-10-01T08:00:00.000Z'),
    md('ration', undefined, ration, t0),
    ev(EVENT_TYPES.batchStored, '2026-10-30T08:00:00.000Z', { feedId: 'kf', storageId: 'fs1', fmKg: 5000, pricePerT: 400 }, 'k1'),
  ];
  const c = feedCosts(events, { ...period, from: '2026-11-01', to: '2026-11-02' });
  // 2 kg × 10 Tiere × 2 Tage × 0,40 €/kg
  close(c.byGroup.kalb.eur, 16);
  close(c.supplementEur, 16);
  assert.equal(c.byGroup.lakt, undefined);
});

test('Auswertung: mit Stichtag Kosten je Tier und Tag; ohne Stichtag keine Kosten', () => {
  const events = [stored('b1', 1, 'gras', 50000, { pricePerT: 40 }), feeding(3, { gras: 2000 }), feeding(4, { gras: 2000 })];
  const r = feedingReport(events, { ...period, from: '2026-11-03', to: '2026-11-04' });
  close(/** @type {any} */ (r.costs).totalEur, 160);
  // 160 € über 2 × 50 Tiertage
  close(/** @type {any} */ (r.costs).perAnimalDayEur, 1.6);
  close(/** @type {any} */ (r.costs).byGroup.lakt.perAnimalDayEur, 1.6);
  assert.equal(feedingReport(events, { from: '2026-11-03', to: '2026-11-04', feeds }).costs, undefined);
  // Bestand und Reichweite unverändert durch das Kostenprotokoll
  close(computeStock(events, { feeds, storages, asOf: NOW }).batches.b1.remainingFmKg, 46000);
});

test('Kosten je Fütterung: ganz, mit Anteilen je Gruppe; auch mit Gruppenfilter vollständig', () => {
  const groups = [{ groupId: 'lakt', groupName: 'Laktierende', animalCount: 50, targetFmKg: 900 }, { groupId: 'jung', groupName: 'Jungrinder', animalCount: 10, targetFmKg: 100 }];
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 50, priceProvisional: true }), feeding(3, { gras: 1000, min: 10 }, { groups, unloads: [{ groupId: 'lakt', fmKg: 808 }, { groupId: 'jung', fmKg: 202 }] }, 'f1'), feeding(4, { gras: 500 }, {}, 'f2')];
  const c = feedingCost(events, 'f1', { feeds, storages, asOf: NOW });
  close(/** @type {any} */ (c).eur, 50);
  close(/** @type {any} */ (c).byGroup.jung, 10);
  close(/** @type {any} */ (c).unpricedFmKg, 10);
  assert.equal(/** @type {any} */ (c).provisional, true);
  close(feedCosts(events, { ...period, groupId: 'jung' }).byFeeding.f1.eur, 50);
  close(/** @type {any} */ (feedingCost(events, 'f2', { feeds, storages, asOf: NOW })).eur, 25);
  assert.equal(feedingCost(events, 'gibtsnicht', { feeds, storages, asOf: NOW }), null);
});

test('Ohne Futteraufnahme: Rest zwischen zwei Ständen als eigene Zeile, nicht in Gruppen, Gesamt und je Tier und Tag', () => {
  const level = (d, h, fmKg) => ev(EVENT_TYPES.feedLevelRecorded, day(d, h), { feedId: 'lock', fmKg });
  const events = [stored('b1', 1, 'lock', 1000, { pricePerT: 100 }), level(1, 8, 1000), feeding(3, { lock: 100 }), level(5, 8, 400)];
  const atStand = { ...period, asOf: day(5, 8) };
  const c = feedCosts(events, atStand);
  // 1000 − 400 − 100 gefüttert = 500 kg Rest × 100 €/t
  close(c.consumptionEur, 50);
  close(c.consumptionByFeed.lock.fmKg, 500);
  // Fütterungsanteil bleibt bei der Gruppe, Gesamt ohne den Rest
  close(c.byGroup.lakt.eur, 10);
  close(c.totalEur, 10);
  assert.deepEqual(Object.keys(c.byGroup), ['lakt']);
  assert.equal(c.byFeed.lock.fmKg, 100);
  // Mit Gruppenfilter nicht enthalten
  const only = feedCosts(events, { ...atStand, groupId: 'lakt' });
  assert.equal(only.consumptionEur, 0);
  close(only.totalEur, 10);
  // Auswertung: Rest nicht je Tier und Tag, Fütterungsanteil schon (10 € über 50 Tiertage)
  const r = /** @type {any} */ (feedingReport(events, { ...atStand, from: '2026-11-01', to: '2026-11-30' }).costs);
  close(r.consumptionEur, 50);
  close(r.perAnimalDayEur, 10 / 50);
  // Nach dem letzten Stand wird der Rest je Tag weitergebucht, höchstens bis der Bestand (400 kg) leer ist
  const later = feedCosts(events, period).consumptionEur;
  assert.ok(later > 50 && later <= 90 + 1e-6, `erhalten ${later}`);
  // Ohne Preis: Rest 0 €
  assert.equal(feedCosts([stored('b1', 1, 'lock', 1000), level(1, 8, 1000), level(5, 8, 400)], period).consumptionEur, 0);
});

test('Kosten mit TM-Preis: €/t TM × aktueller TS-Gehalt, spätere TS-Messung ändert den FM-Preis', () => {
  const events = [stored('b1', 1, 'gras', 5000, { pricePerTDm: 200, dmFraction: 0.35 }), feeding(3, { gras: 1000 })];
  close(feedCosts(events, period).totalEur, 70);
  // neue TS-Messung 40 %: der eingegebene TM-Preis bleibt, FM-Preis steigt auf 80 €/t
  const measured = [stored('b1', 1, 'gras', 5000, { pricePerTDm: 200, dmFraction: 0.4 }), feeding(3, { gras: 1000 })];
  close(feedCosts(measured, period).totalEur, 80);
  // ohne Charge-TS gilt der TS-Gehalt des Futtermittels (30 %)
  close(feedCosts([stored('b1', 1, 'gras', 5000, { pricePerTDm: 200 }), feeding(3, { gras: 1000 })], period).totalEur, 60);
});

test('Kosten in TM: nasser Anschnitt (niedrigerer TS) kostet je kg TM nicht mehr; Preis je t FM gilt beim TS der Einlagerung', () => {
  const dmChange = (at, from, to) => ev(EVENT_TYPES.masterDataChanged, at, { entity: 'feed', entityId: 'gras', changes: [{ field: 'dmFraction', from, to }] });
  const wet = (d, fmKg, dmFraction) => ev(EVENT_TYPES.feedingCompleted, day(d, 7), {
    groupId: 'lakt', groupName: 'Laktierende', animalCount: 50, hours: 24, items: [{ itemId: 'i', feedId: 'gras' }], feeds: { gras: { name: 'Gras', dmFraction } },
    steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), feedId: 'gras', fmKg, dmKg: fmKg * dmFraction }] }], totals: { actualFmKg: fmKg },
  });
  const f27 = { ...feeds, gras: { ...feeds.gras, dmFraction: 0.27 } };
  const events = [dmChange(day(1, 5), undefined, 0.29), stored('b1', 1, 'gras', 100000, { pricePerT: 58 }), wet(2, 2900, 0.29), dmChange(day(3, 5), 0.29, 0.27), wet(3, 3115, 0.27)];
  const c = feedCosts(events, { ...period, feeds: f27 });
  const perTDm = 58 / 0.29; // 200 € je t TM
  close(c.byFeeding[events[2].id].eur, 2900 * 0.29 * perTDm / 1000, 1e-6);
  close(c.byFeeding[events[4].id].eur, 3115 * 0.27 * perTDm / 1000, 1e-6);
  // Beide Fütterungen haben ≈ gleich viel TM, also ≈ gleiche Kosten (nicht 7 % mehr für Wasser)
  close(c.byFeeding[events[2].id].eur, c.byFeeding[events[4].id].eur, 0.2);
  // Preis je t TM eingegeben: unabhängig vom TS
  const t = feedCosts([dmChange(day(1, 5), undefined, 0.29), stored('b2', 1, 'gras', 100000, { pricePerTDm: 200 }), wet(3, 3115, 0.27)], { ...period, feeds: f27 });
  close(t.totalEur, 3115 * 0.27 * 0.2, 1e-6);
});

test('Je Gruppe steht, welche Menge einen Preis hat und welche nicht', () => {
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 40 }), feeding(3, { gras: 1000, min: 20 }), feeding(3, { min: 30 }, { groupId: 'jung', groupName: 'Jungvieh' })];
  const c = feedCosts(events, period);
  close(c.byGroup.lakt.eur, 40);
  close(c.byGroup.lakt.pricedFmKg, 1000);
  close(c.byGroup.lakt.unpricedFmKg, 20);
  close(c.byGroup.jung.eur, 0);
  close(c.byGroup.jung.pricedFmKg, 0);
  close(c.byGroup.jung.unpricedFmKg, 30);
});

test('Anzeige: Verbrauch ohne Gruppe heißt „ohne Gruppe“, nicht „?“', () => {
  const events = [stored('b1', 1, 'kf', 5000, { pricePerT: 380 }), stored('b2', 1, 'gras', 5000, { pricePerT: 40 }), feeding(3, { gras: 1000 }),
    ev(EVENT_TYPES.supplementConsumed, day(8), { feedId: 'kf', from: '2026-11-02', to: '2026-11-07', fmKg: 600 })];
  const r = feedingReport(events, period);
  assert.ok(r.costs.byGroup['?']);
  const html = renderReport(r, { preset: '30d', groups: [{ id: 'lakt', name: 'Laktierende' }] });
  assert.match(html, /<td>ohne Gruppe/);
  assert.doesNotMatch(html, /<td>\?/);
});

test('Anzeige: Fehlt ein Teil der Preise, stehen Kosten als „ab …“ da, sonst ohne', async () => {
  const { renderRationFigures } = await import('../src/app/ration-tabs.js');
  const ui = { preset: '30d', groups: [{ id: 'lakt', name: 'Laktierende' }] };
  const html = (/** @type {any} */ min) => renderReport(feedingReport([stored('b1', 1, 'gras', 5000, { pricePerT: 40 }), stored('b2', 1, 'min', 500, min), feeding(3, { gras: 1000, min: 20 })], period), ui);
  assert.match(html({}), /<strong>ab 40,00/);
  assert.match(html({}), /Die Kosten sind deshalb zu niedrig/);
  assert.match(html({ pricePerT: 1000 }), /<strong>60,00/);
  assert.doesNotMatch(html({ pricePerT: 1000 }), /ab \d/);
  const f = { dmKg: 20, eur: null, iofcEur: null, lactating: true, unpriced: ['Gras'] };
  assert.match(renderRationFigures(f), /kein Preis für Gras/);
  assert.doesNotMatch(renderRationFigures({ ...f, eur: 4, unpriced: [] }), /kein Preis/);
});

test('Auswertung am Handy: Karten als Zeilen mit Ergebnis, am PC offen', () => {
  const events = [stored('b1', 1, 'gras', 5000, { pricePerT: 40 }), feeding(3, { gras: 1000 }), feeding(3, { gras: 100 }, { groupId: 'jung', groupName: 'Jungvieh' })];
  const ui = { preset: '30d', groups: [{ id: 'lakt', name: 'Laktierende' }, { id: 'jung', name: 'Jungvieh' }] };
  const phone = renderReport(feedingReport(events, period), ui);
  assert.match(phone, /<summary><span class="row-name">Futterkosten<\/span><span class="row-sub">44,00/);
  assert.match(phone, /<span class="row-name">Mischgenauigkeit/);
  assert.doesNotMatch(phone, /<h2>Futterkosten/);
  const pc = renderReport(feedingReport(events, period), { ...ui, wide: true });
  assert.match(pc, /<h2>Futterkosten/);
  assert.doesNotMatch(pc, /report-rows/);
});
