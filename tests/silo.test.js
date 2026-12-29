// Silomaße: Volumen aus Länge, Breite und Höhenprofil (Abschnitte oder Messpunkte), Restmenge aus der Restlänge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siloVolume, validateSiloGeometry, siloCheck } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-3) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

test('Volumen mit Abschnitten: Höhe gilt im Abschnitt als Mittelwert', () => {
  const g = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] };
  close(siloVolume(g), 1000);
  const two = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 10, heightM: 1.5 }, { fromM: 10, toM: 40, heightM: 3 }] };
  close(siloVolume(two), 10 * 10 * 1.5 + 30 * 10 * 3);
  close(siloVolume(two, 5, 15), 5 * 10 * 1.5 + 5 * 10 * 3);
});

test('Volumen mit Messpunkten: dazwischen linear, vor dem ersten und nach dem letzten gleichbleibend', () => {
  const g = { lengthM: 40, widthM: 10, heights: [{ atM: 0, heightM: 1 }, { atM: 20, heightM: 3 }, { atM: 40, heightM: 3 }] };
  close(siloVolume(g), 10 * (20 * 2 + 20 * 3)); // Trapez 0–20 m (Mittel 2 m), dann 3 m
  const inner = { lengthM: 30, widthM: 8, heights: [{ atM: 10, heightM: 2 }, { atM: 20, heightM: 4 }] };
  close(siloVolume(inner), 8 * (10 * 2 + 10 * 3 + 10 * 4));
});

test('validateSiloGeometry: Maße, Abschnitte lückenlos, nicht gemischt', () => {
  assert.deepEqual(validateSiloGeometry({ lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] }), []);
  assert.match(validateSiloGeometry({ lengthM: 0, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2 }] }).join(), /Länge/);
  assert.match(validateSiloGeometry({ lengthM: 40, widthM: 10, heights: [] }).join(), /Höhe/);
  assert.match(validateSiloGeometry({ lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 20, heightM: 2 }, { fromM: 25, toM: 40, heightM: 2 }] }).join(), /lückenlos/);
  assert.match(validateSiloGeometry({ lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2 }, { atM: 10, heightM: 2 }] }).join(), /Abschnitte oder Messpunkte/);
  assert.match(validateSiloGeometry({ lengthM: 40, widthM: 10, heights: [{ atM: 50, heightM: 2 }] }).join(), /innerhalb/);
});

test('siloCheck: Restmenge aus der Restlänge, Dichte angegeben oder aus der Einlagerung', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start' };
  // Bestand 200 t FM mit 30 % TS = 60 t TM; eingelagert 250 t TM in 1000 m³ → 250 kg TM/m³
  const stock = { stockFmKg: 200000, stockDmKg: 60000, storedDmKg: 250000 };
  const c = siloCheck({ geometry, remainingLengthM: 20, ...stock });
  close(c.remainingVolumeM3, 500);
  assert.equal(c.densitySource, 'stored');
  close(c.densityKgDmPerM3, 250);
  close(c.estimatedDmKg, 125000);
  close(c.estimatedFmKg, 125000 / 0.3);
  close(c.diffFmKg, 125000 / 0.3 - 200000);
  // Angegebene Dichte geht vor; Anschnitt am Ende: Rest liegt von 0 bis zur Restlänge
  const d = siloCheck({ geometry: { ...geometry, densityKgDmPerM3: 200, faceAt: 'end', heights: [{ fromM: 0, toM: 10, heightM: 2 }, { fromM: 10, toM: 40, heightM: 3 }] }, remainingLengthM: 10, ...stock });
  assert.equal(d.densitySource, 'given');
  close(d.remainingVolumeM3, 200);
  close(d.estimatedDmKg, 40000);
  // Ohne Bestand und ohne Dichte keine Schätzung
  assert.equal(siloCheck({ geometry, remainingLengthM: 20, stockFmKg: 0, stockDmKg: 0, storedDmKg: 0 }).estimatedFmKg, null);
});

test('siloCheckFor: Bestand und eingelagerte TM des Lagers aus der Bestandsrechnung', async () => {
  const { siloCheckFor } = await import('../src/core/index.js');
  const storage = { id: 's1', geometry: { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] } };
  const stock = {
    storages: { s1: { remainingFmKg: 200000, remainingDmKg: 60000 } },
    batches: { b1: { storageId: 's1', feedId: 'gras', storedFmKg: 500000, remainingFmKg: 200000 }, b2: { storageId: 'x', feedId: 'gras', storedFmKg: 9, remainingFmKg: 9 } },
  };
  const c = siloCheckFor({ stock, storage, feeds: { gras: { dmFraction: 0.3 } }, remainingLengthM: 20 });
  close(c.densityKgDmPerM3, 150); // 150 t TM eingelagert in 1000 m³
  assert.equal(c.batchIds.length, 1);
});

import { makeEvent, EVENT_TYPES, siloMeasurements, siloDensity } from '../src/core/index.js';

test('siloMeasurements: gespeicherte Restlängen eines Silos, ohne stornierte, zeitlich sortiert', () => {
  const m = (id, at, storageId, remainingLengthM) => makeEvent({ id, type: EVENT_TYPES.siloMeasured, deviceId: 'd', occurredAt: at, recordedAt: at, payload: { storageId, remainingLengthM } });
  const events = [m('m2', '2026-11-20T08:00:00.000Z', 's1', 30), m('m1', '2026-10-01T08:00:00.000Z', 's1', 40), m('m3', '2026-11-25T08:00:00.000Z', 's1', 28), m('x', '2026-11-25T08:00:00.000Z', 's2', 5),
    makeEvent({ id: 'v', type: EVENT_TYPES.entryVoided, deviceId: 'd', occurredAt: '2026-11-26T08:00:00.000Z', recordedAt: '2026-11-26T08:00:00.000Z', payload: { eventId: 'm3' } })];
  assert.deepEqual(siloMeasurements(events, 's1'), [{ id: 'm1', at: '2026-10-01T08:00:00.000Z', remainingLengthM: 40 }, { id: 'm2', at: '2026-11-20T08:00:00.000Z', remainingLengthM: 30 }]);
});

test('siloDensity: verbrauchte TM zwischen zwei Messungen ÷ entnommenes Volumen, je Abschnitt und gesamt', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start' };
  const measurements = [{ id: 'a', at: '2026-10-01T08:00:00.000Z', remainingLengthM: 40 }, { id: 'b', at: '2026-10-21T08:00:00.000Z', remainingLengthM: 36 }, { id: 'c', at: '2026-11-10T08:00:00.000Z', remainingLengthM: 32 }];
  // 4 m × 10 m × 2,5 m = 100 m³ je Abschnitt; 20 t TM bzw. 25 t TM entnommen
  const withdrawals = [{ at: '2026-10-01T07:00:00.000Z', fmKg: 1, dmKg: 999 }, { at: '2026-10-10T07:00:00.000Z', fmKg: 1, dmKg: 20000 },
    { at: '2026-11-01T07:00:00.000Z', fmKg: 1, dmKg: 25000 }];
  const d = siloDensity({ geometry, measurements, withdrawals });
  assert.equal(d.sections.length, 2);
  close(d.sections[0].volumeM3, 100);
  close(d.sections[0].densityKgDmPerM3, 200);
  close(d.sections[1].densityKgDmPerM3, 250);
  close(d.overall?.densityKgDmPerM3 ?? 0, 225);
  close(d.overall?.dmKg ?? 0, 45000);
  // Ohne entnommenes Volumen keine Dichte
  assert.equal(siloDensity({ geometry, measurements: measurements.slice(0, 1), withdrawals }).overall, null);
  assert.equal(siloDensity({ geometry, measurements: [measurements[0], { ...measurements[1], remainingLengthM: 40 }], withdrawals }).overall, null);
});

test('siloCheck: Dichte aus dem Verbrauch geht vor der eingetragenen und der aus der Einlagerung', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start', densityKgDmPerM3: 230 };
  const c = siloCheck({ geometry, remainingLengthM: 20, stockFmKg: 150000, stockDmKg: 45000, storedDmKg: 150000, measuredDensityKgDmPerM3: 210 });
  assert.equal(c.densitySource, 'measured');
  close(c.estimatedDmKg ?? 0, 500 * 210);
});

import { validateSiloMeasurement } from '../src/core/index.js';

test('validateSiloMeasurement: Restlänge zwischen 0 und Silolänge, Datum nicht in der Zukunft', () => {
  assert.deepEqual(validateSiloMeasurement({ remainingLengthM: 30, lengthM: 45, date: '2026-11-29', today: '2026-11-29' }), []);
  assert.equal(validateSiloMeasurement({ remainingLengthM: 50, lengthM: 45, date: '2026-11-29', today: '2026-11-29' }).length, 1);
  assert.equal(validateSiloMeasurement({ remainingLengthM: undefined, lengthM: 45, date: '2026-11-29', today: '2026-11-29' }).length, 1);
  assert.equal(validateSiloMeasurement({ remainingLengthM: 30, lengthM: 45, date: '2026-11-30', today: '2026-11-29' }).length, 1);
});

import { sectionArea, bagSectionArea, siloStock, siloDimensions, currentSiloGeometry } from '../src/core/index.js';

test('Querschnitte: Kammer, Haufen, überfüllt, Schlauch, Fläche; Wölbung als Parabelsegment', () => {
  // Kammer 10 m breit, 2,5 m an der Wand, 30 cm Wölbung
  close(sectionArea({ lengthM: 1, widthM: 10, crownM: 0.3 }, 2.5), 25 + (2 / 3) * 10 * 0.3);
  close(sectionArea({ lengthM: 1, section: 'chamber', widthM: 10 }, 0), 0);
  // Freier Haufen: unten 12 m, oben 6 m, 2 m an der Schulter, 50 cm Wölbung
  close(sectionArea({ lengthM: 1, section: 'heap', widthM: 12, topWidthM: 6, crownM: 0.5 }, 2), 18 + 2);
  // Überfüllt: Wand 2 m, Kammer 10 m, oben 8 m bei 3 m Schulterhöhe, 40 cm Wölbung
  const over = { lengthM: 1, section: 'overfilled', widthM: 10, wallHeightM: 2, topWidthM: 8, crownM: 0.4 };
  close(sectionArea(over, 3), 20 + 9 + (2 / 3) * 8 * 0.4);
  close(sectionArea(over, 1.5), 15 + (2 / 3) * 10 * 0.4); // unter der Wandhöhe wie Kammer
  // Schlauch: ohne Höhe Kreis; flach liegend Ellipse mit gleichem Umfang (kleinere Fläche, breiter)
  close(bagSectionArea(2.7), Math.PI * 2.7 * 2.7 / 4);
  const flat = bagSectionArea(2.7, 2.2);
  assert.ok(flat < Math.PI * 2.7 * 2.7 / 4 && flat > 4.5, `Ellipse ${flat}`);
  close(sectionArea({ lengthM: 1, section: 'bag', diameterM: 2.7, bagHeightM: 2.2 }, 0), flat);
  close(sectionArea({ lengthM: 1, section: 'area', areaM2: 7.5 }, 0), 7.5);
});

test('siloVolume mit Querschnitt: Schlauch und Fläche gleich über die Länge, Haufen über das Höhenprofil', () => {
  close(siloVolume({ lengthM: 60, section: 'bag', diameterM: 2.7 }), 60 * Math.PI * 2.7 * 2.7 / 4);
  close(siloVolume({ lengthM: 60, section: 'area', areaM2: 5, faceAt: 'start' }, 50, 60), 50);
  close(siloVolume({ lengthM: 20, section: 'heap', widthM: 12, topWidthM: 6, crownM: 0.5, heights: [{ fromM: 0, toM: 20, heightM: 2 }] }), 20 * 20);
});

test('validateSiloGeometry je Querschnitt', () => {
  assert.deepEqual(validateSiloGeometry({ lengthM: 60, section: 'bag', diameterM: 2.7 }), []);
  assert.match(validateSiloGeometry({ lengthM: 60, section: 'bag' }).join(), /Durchmesser/);
  assert.match(validateSiloGeometry({ lengthM: 60, section: 'bag', diameterM: 2.7, bagHeightM: 3 }).join(), /Höhe des Schlauchs/);
  assert.match(validateSiloGeometry({ lengthM: 60, section: 'area' }).join(), /Querschnittsfläche/);
  const heights = [{ fromM: 0, toM: 20, heightM: 2 }];
  assert.deepEqual(validateSiloGeometry({ lengthM: 20, section: 'heap', widthM: 12, topWidthM: 6, crownM: 0.5, heights }), []);
  assert.match(validateSiloGeometry({ lengthM: 20, section: 'heap', widthM: 12, topWidthM: 14, heights }).join(), /Breite oben/);
  assert.match(validateSiloGeometry({ lengthM: 20, section: 'overfilled', widthM: 10, topWidthM: 8, heights }).join(), /Wandhöhe/);
  assert.match(validateSiloGeometry({ lengthM: 20, widthM: 10, crownM: -0.1, heights }).join(), /Wölbung/);
  assert.match(validateSiloGeometry({ lengthM: 20, section: 'egg', heights }).join(), /Querschnitt/);
});

const ev = (id, type, at, payload, recordedAt = at) => makeEvent({ id, type, deviceId: 'd', occurredAt: at, recordedAt, payload });
const geo = (lengthM) => ({ lengthM, widthM: 10, heights: [{ fromM: 0, toM: lengthM, heightM: 2.5 }] });

test('siloStock: Chargen mit Bestand, Beginn mit der ältesten; leeres Lager ohne Silostock', () => {
  const stock = { batches: {
    rest: { storageId: 's1', storedAt: '2025-06-01T08:00:00.000Z', remainingFmKg: 20000, empty: false },
    neu: { storageId: 's1', storedAt: '2026-05-20T08:00:00.000Z', remainingFmKg: 400000, empty: false },
    alt: { storageId: 's1', storedAt: '2024-06-01T08:00:00.000Z', remainingFmKg: 0, empty: true },
    anders: { storageId: 's2', storedAt: '2023-01-01T08:00:00.000Z', remainingFmKg: 9000, empty: false },
  } };
  assert.deepEqual(siloStock(stock, 's1'), { startAt: '2025-06-01T08:00:00.000Z', batchIds: ['rest', 'neu'] });
  assert.equal(siloStock(stock, 's3'), null);
});

test('currentSiloGeometry: neueste Maße seit Beginn des Silostocks, laufen aus, wenn das Lager leer war; alte Maße als Umstellung', () => {
  const storage = { id: 's1', geometry: geo(30) };
  const full = { batches: { b1: { storageId: 's1', storedAt: '2026-05-20T08:00:00.000Z', remainingFmKg: 400000, empty: false } } };
  // Ohne Ereignis gelten die alten Maße am Lagerort ab dem Beginn des Silostocks
  const legacy = currentSiloGeometry({ events: [], stock: full, storage });
  assert.equal(legacy?.geometry?.lengthM, 30);
  assert.equal(legacy?.validFrom, '2026-05-20T08:00:00.000Z');
  // Maße als Ereignis gehen vor; das neueste gilt, stornierte nicht; am Vortag erfasst zählt mit
  const events = [
    ev('d0', 'silo.dimensioned', '2025-05-01T08:00:00.000Z', { storageId: 's1', geometry: geo(10) }), // voriger Silostock
    ev('d1', 'silo.dimensioned', '2026-05-19T18:00:00.000Z', { storageId: 's1', geometry: geo(40) }),
    ev('d2', 'silo.dimensioned', '2026-06-01T08:00:00.000Z', { storageId: 's1', geometry: geo(42) }),
    ev('v', 'entry.voided', '2026-06-02T08:00:00.000Z', { eventId: 'd2' }),
    ev('x', 'silo.dimensioned', '2026-07-01T08:00:00.000Z', { storageId: 's2', geometry: geo(5) }),
  ];
  assert.deepEqual(siloDimensions(events, 's1').map((d) => d.id), ['d0', 'd1']);
  const c = currentSiloGeometry({ events, stock: full, storage });
  assert.equal(c?.geometry?.lengthM, 40);
  assert.equal(c?.dimensionId, 'd1');
  assert.deepEqual(c?.batchIds, ['b1']);
  // Nur Maße eines früheren Silostocks: keine gültigen Maße, auch nicht die alten am Lagerort
  const none = currentSiloGeometry({ events: events.slice(0, 1), stock: full, storage });
  assert.equal(none?.geometry, null);
  // Leeres Lager: kein Silostock
  assert.equal(currentSiloGeometry({ events, stock: { batches: {} }, storage }), null);
});

test('siloMeasurements mit Beginn des Silostocks: nur Messungen des aktuellen Silostocks', () => {
  const m = (id, at) => ev(id, 'silo.measured', at, { storageId: 's1', remainingLengthM: 10 });
  const events = [m('alt', '2026-03-01T08:00:00.000Z'), m('vortag', '2026-05-19T18:00:00.000Z'), m('neu', '2026-06-01T08:00:00.000Z')];
  assert.deepEqual(siloMeasurements(events, 's1', '2026-05-20T08:00:00.000Z').map((x) => x.id), ['vortag', 'neu']);
});

test('siloCheckFor mit batchIds: eingelagerte TM nur aus dem aktuellen Silostock', async () => {
  const { siloCheckFor } = await import('../src/core/index.js');
  const storage = { id: 's1', geometry: geo(40) };
  const stock = {
    storages: { s1: { remainingFmKg: 200000, remainingDmKg: 60000 } },
    batches: { b1: { storageId: 's1', feedId: 'gras', storedFmKg: 500000, remainingFmKg: 200000 }, alt: { storageId: 's1', feedId: 'gras', storedFmKg: 300000, remainingFmKg: 0 } },
  };
  const all = siloCheckFor({ stock, storage, feeds: { gras: { dmFraction: 0.3 } }, remainingLengthM: 20 });
  close(all.densityKgDmPerM3, 240);
  const cur = siloCheckFor({ stock, storage, feeds: { gras: { dmFraction: 0.3 } }, remainingLengthM: 20, batchIds: ['b1'] });
  close(cur.densityKgDmPerM3, 150);
});

import { remainingVolume, remainingLengthForVolume, faceAtM, siloFace, siloFaceFor } from '../src/core/index.js';

test('remainingLengthForVolume: Umkehrung von remainingVolume über das Höhenprofil, beide Anschnittseiten', () => {
  const stepped = { lengthM: 40, widthM: 10, faceAt: 'start', heights: [{ fromM: 0, toM: 10, heightM: 1.5 }, { fromM: 10, toM: 40, heightM: 3 }] };
  for (const g of [stepped, { ...stepped, faceAt: 'end' }]) {
    for (const r of [0, 5, 12.5, 30, 40]) close(remainingLengthForVolume(g, remainingVolume(g, r)), r, 1e-6);
  }
  assert.equal(remainingLengthForVolume(stepped, 0), 0);
  assert.equal(remainingLengthForVolume(stepped, 1e9), 40); // mehr als das ganze Silo
});

test('faceAtM: Stelle des Anschnitts ab Siloanfang', () => {
  close(faceAtM({ lengthM: 40, faceAt: 'start' }, 30), 10);
  close(faceAtM({ lengthM: 40, faceAt: 'end' }, 30), 30);
  close(faceAtM({ lengthM: 40 }, 99), 0);
});

test('siloFace: virtuelle Kante aus Rest-TM und Dichte, Vorschub über das Profil an der Kante', () => {
  // Anschnitt am Anfang; vorne (0–10 m) 1,5 m hoch, danach 3 m; 10 m breit
  const geometry = { lengthM: 40, widthM: 10, faceAt: 'start', densityKgDmPerM3: 200, heights: [{ fromM: 0, toM: 10, heightM: 1.5 }, { fromM: 10, toM: 40, heightM: 3 }] };
  // Rest 150 t TM / 200 = 750 m³ → 30 m à 300 m³ = 9000? nein: 300 m³ je 1 m·... 10 m × 3 m = 30 m³ je m → 25 m Rest
  const f = siloFace({ geometry, stockDmKg: 150000, storedDmKg: 0, usePerDayDmKg: 6000 });
  close(f.remainingVolumeM3, 750);
  close(f.remainingLengthM, 25);
  close(f.faceAtM, 15);
  close(f.usedLengthM, 15);
  assert.equal(f.densitySource, 'given');
  assert.equal(f.estimated, true);
  assert.equal(f.lastMeasured, null);
  assert.equal(f.clamped, null);
  // 6 t TM/Tag ÷ 200 = 30 m³ je Tag; an der Kante 30 m³ je m → 100 cm/Tag
  close(f.advanceCmPerDay, 100, 1e-4);
  // Kante im niedrigen Vorderteil (Rest 35 m): 6 t TM/Tag = 30 m³ → 5 m bei 15 m² … hier die 3-m-Höhe bis 10 m, danach 1,5
  const g2 = { ...geometry, faceAt: 'end' };
  const e = siloFace({ geometry: g2, stockDmKg: 6000 * 2, storedDmKg: 0, usePerDayDmKg: 6000 }); // Rest 60 m³ ab 0 m: 1,5 m hoch = 15 m³ je m → 4 m
  close(e.remainingLengthM, 4);
  close(e.faceAtM, 4);
  close(e.advanceCmPerDay, 200, 1e-4); // 30 m³ je Tag ÷ 15 m³ je m
});

test('siloFace: Dichte aus dem Verbrauch geht vor; Messung macht die Kante „gemessen“; ohne Dichte keine Kante; Silo über voll', () => {
  const geometry = { lengthM: 40, widthM: 10, faceAt: 'start', densityKgDmPerM3: 200, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] };
  const m = siloFace({ geometry, stockDmKg: 100000, storedDmKg: 0, measuredDensityKgDmPerM3: 250, measurements: [{ at: '2026-11-01T08:00:00.000Z', remainingLengthM: 30 }, { at: '2026-11-20T08:00:00.000Z', remainingLengthM: 22 }] });
  assert.equal(m.densitySource, 'measured');
  assert.equal(m.estimated, false);
  close(m.remainingLengthM, 100000 / 250 / 25); // 16 m
  assert.deepEqual(m.lastMeasured, { at: '2026-11-20T08:00:00.000Z', remainingLengthM: 22, faceAtM: 18 });
  assert.equal(m.advanceCmPerDay, null); // ohne Verbrauch
  const none = siloFace({ geometry: { ...geometry, densityKgDmPerM3: undefined }, stockDmKg: 100000, storedDmKg: 0 });
  assert.equal(none.densitySource, 'none');
  assert.equal(none.faceAtM, null);
  const over = siloFace({ geometry, stockDmKg: 1e9, storedDmKg: 0 });
  assert.equal(over.clamped, 'full');
  close(over.remainingLengthM, 40);
  close(over.faceAtM, 0);
  assert.equal(siloFace({ geometry, stockDmKg: 0, storedDmKg: 0 }).remainingLengthM, 0);
});

test('siloFaceFor: Bestand, eingelagerte TM und Verbrauch je Tag aus der Bestandsrechnung', () => {
  const storage = { id: 's1', geometry: { lengthM: 40, widthM: 10, faceAt: 'start', heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] } };
  const stock = {
    storages: { s1: { remainingFmKg: 200000, remainingDmKg: 60000, usePerDayDmKg: 2500 } },
    batches: { b1: { storageId: 's1', feedId: 'gras', storedFmKg: 500000, remainingFmKg: 200000 }, alt: { storageId: 's1', feedId: 'gras', storedFmKg: 300000, remainingFmKg: 0 } },
  };
  const f = siloFaceFor({ stock, storage, feeds: { gras: { dmFraction: 0.3 } }, batchIds: ['b1'] });
  close(f.densityKgDmPerM3, 150); // 150 t TM in 1000 m³
  close(f.remainingLengthM, 16); // 60 t ÷ 150 = 400 m³ ÷ 25 m³ je m
  close(f.faceAtM, 24);
  close(f.advanceCmPerDay, 2500 / 150 / 25 * 100, 1e-4);
});

import { isSiloKind, sectionsForKind, newSiloDraft, switchSiloSection, cleanSiloGeometry, siloDraftOf } from '../src/core/index.js';

test('Lagerarten und Querschnitte: Fahrsilo, Haufen, Schlauch', () => {
  assert.equal(isSiloKind('bunker') && isSiloKind('heap') && isSiloKind('bag'), true);
  assert.equal(isSiloKind('bales') || isSiloKind(undefined), false);
  assert.deepEqual(sectionsForKind('bunker'), ['chamber', 'overfilled', 'heap', 'area']);
  assert.deepEqual(sectionsForKind('bag'), ['bag', 'area']);
  assert.deepEqual(sectionsForKind('heap'), ['heap', 'area']);
});

test('newSiloDraft und switchSiloSection: Vorschläge aus den Stammdaten, Länge und Höhen bleiben', () => {
  const st = { chamberWidthM: 9.5, wallHeightM: 2.2 };
  assert.equal(newSiloDraft('chamber', st).widthM, 9.5);
  assert.equal(newSiloDraft('overfilled', st).wallHeightM, 2.2);
  assert.equal(newSiloDraft('heap', st).widthM, undefined);
  const d = { section: 'chamber', mode: 'sections', lengthM: 40, widthM: 10, crownM: 0.3, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'end' };
  const o = switchSiloSection(d, 'overfilled', st);
  assert.equal(o.section, 'overfilled');
  assert.equal(o.widthM, 10); // eigene Eingabe geht vor dem Vorschlag
  assert.equal(o.wallHeightM, 2.2);
  assert.equal(o.lengthM, 40);
  assert.equal(o.crownM, 0.3);
  assert.equal(o.faceAt, 'end');
  const b = switchSiloSection(o, 'bag', st);
  assert.equal(b.widthM, undefined);
  assert.equal(b.wallHeightM, undefined);
});

test('cleanSiloGeometry: nur die Felder des Querschnitts, leere Höhenzeilen weg, Schlauch ohne Höhenprofil', () => {
  const heap = cleanSiloGeometry({ section: 'heap', mode: 'sections', lengthM: 20, widthM: 12, topWidthM: 6, crownM: 0.5, diameterM: 3, heights: [{ fromM: 0, toM: 20, heightM: 2 }, { fromM: 20 }], faceAt: 'start', densityKgDmPerM3: NaN });
  assert.deepEqual(heap, { lengthM: 20, section: 'heap', widthM: 12, crownM: 0.5, topWidthM: 6, heights: [{ fromM: 0, toM: 20, heightM: 2 }], faceAt: 'start' });
  assert.deepEqual(validateSiloGeometry(heap), []);
  const bag = cleanSiloGeometry({ section: 'bag', lengthM: 60, diameterM: 2.7, bagHeightM: NaN, widthM: 10, heights: [{ heightM: 2 }] });
  assert.deepEqual(bag, { lengthM: 60, section: 'bag', diameterM: 2.7, faceAt: 'start' });
  assert.deepEqual(validateSiloGeometry(bag), []);
  const pts = cleanSiloGeometry({ section: 'chamber', mode: 'points', lengthM: 40, widthM: 10, heights: [{ atM: 0, heightM: 1 }, { atM: 40, heightM: 3 }], faceAt: 'end' });
  assert.deepEqual(pts.heights, [{ atM: 0, heightM: 1 }, { atM: 40, heightM: 3 }]);
  assert.equal(pts.faceAt, 'end');
  assert.equal(cleanSiloGeometry({ section: 'egg', lengthM: 1 }).section, 'chamber');
});

test('siloDraftOf: Entwurf aus gespeicherten Maßen, alte Maße ohne Querschnitt gelten als Kammer', () => {
  const g = geo(40);
  const d = siloDraftOf(g);
  assert.equal(d.section, 'chamber');
  assert.equal(d.mode, 'sections');
  d.heights[0].heightM = 9;
  assert.equal(g.heights[0].heightM, 2.5); // tiefe Kopie
  assert.equal(siloDraftOf({ lengthM: 10, widthM: 5, heights: [{ atM: 2, heightM: 1 }] }).mode, 'points');
});

import { siloProfile, siloStatus } from '../src/core/index.js';

test('siloProfile: Höhen entlang der Länge, Schlauch und Fläche gleichbleibend', () => {
  const p = siloProfile({ lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 10, heightM: 1.5 }, { fromM: 10, toM: 40, heightM: 3 }] }, 40);
  assert.equal(p.length, 41);
  assert.equal(p[0].atM, 0);
  assert.equal(p[40].atM, 40);
  close(p[2].heightM, 1.5);
  close(p[30].heightM, 3);
  assert.equal(siloProfile({ lengthM: 60, section: 'bag', diameterM: 2.7, bagHeightM: 2.2 }, 4)[2].heightM, 2.2);
  assert.equal(siloProfile({ lengthM: 60, section: 'bag', diameterM: 2.7 }, 4)[2].heightM, 2.7);
});

test('siloStatus: Maße, Messungen des Silostocks, Dichte und Kante; null ohne Silostock oder Maße', () => {
  const storage = { id: 's1', geometry: undefined };
  const stock = {
    storages: { s1: { remainingFmKg: 200000, remainingDmKg: 60000, usePerDayDmKg: 2500 } },
    withdrawals: { s1: [{ at: '2026-10-10T07:00:00.000Z', fmKg: 1, dmKg: 20000 }, { at: '2026-11-01T07:00:00.000Z', fmKg: 1, dmKg: 25000 }] },
    batches: { b1: { storageId: 's1', feedId: 'gras', storedAt: '2026-05-20T08:00:00.000Z', storedFmKg: 500000, remainingFmKg: 200000, empty: false } },
  };
  const events = [
    ev('d', 'silo.dimensioned', '2026-05-20T09:00:00.000Z', { storageId: 's1', geometry: geo(40) }),
    ev('m1', 'silo.measured', '2026-10-01T08:00:00.000Z', { storageId: 's1', remainingLengthM: 40 }),
    ev('m2', 'silo.measured', '2026-10-21T08:00:00.000Z', { storageId: 's1', remainingLengthM: 36 }),
    ev('m3', 'silo.measured', '2026-11-10T08:00:00.000Z', { storageId: 's1', remainingLengthM: 32 }),
  ];
  const s = siloStatus({ events, stock, storage, feeds: { gras: { dmFraction: 0.3 } } });
  assert.equal(s?.measurements.length, 3);
  close(s?.density.overall?.densityKgDmPerM3 ?? 0, 225); // 45 t TM aus 200 m³
  assert.equal(s?.face.densitySource, 'measured');
  assert.equal(s?.face.estimated, false);
  // Seit der letzten Messung nichts entnommen: die gemessene Länge gilt, nicht der Bestand (60 t ÷ 225 ÷ 25 = 10,67 m)
  close(s?.face.remainingLengthM ?? 0, 32);
  assert.equal(s?.face.basis, 'measured');
  // 11,25 t TM seit der Messung ÷ 225 = 50 m³ → 2 m weniger
  const used = { ...stock, withdrawals: { s1: [...stock.withdrawals.s1, { at: '2026-11-12T07:00:00.000Z', fmKg: 1, dmKg: 11250 }] } };
  const opt = { events, storage, feeds: { gras: { dmFraction: 0.3 } } };
  close(siloStatus({ ...opt, stock: used })?.face.remainingLengthM ?? 0, 30);
  close(siloStatus({ ...opt, stock: used })?.face.faceAtM ?? 0, 10);
  // Danach Inventur, Einlagerung oder Umlagerung: wieder aus dem Bestand; stornierte Umlagerung und ältere Inventur ändern nichts
  const fromStock = (/** @type {any} */ x) => { const f = siloStatus({ ...opt, stock: used, ...x })?.face; assert.equal(f?.basis, 'stock'); return f?.remainingLengthM ?? 0; };
  close(fromStock({ stock: { ...used, inventoryLog: [{ at: '2026-11-13T08:00:00.000Z', batchId: 'b1' }] } }), 60000 / 225 / 25);
  assert.equal(siloStatus({ ...opt, stock: { ...used, inventoryLog: [{ at: '2026-11-01T08:00:00.000Z', batchId: 'b1' }] } })?.face.basis, 'measured');
  // Aus der letzten Messung übernommene Inventur (Augenblicke danach gespeichert): die gemessene Kante gilt weiter
  const taken = (/** @type {string} */ at, /** @type {string} */ note) => ({ events: [...events, ev('iv', 'inventory.counted', at, { batchId: 'b1', fmKg: 1, note })],
    stock: { ...stock, inventoryLog: [{ at, batchId: 'b1' }] } });
  const own = siloStatus({ ...opt, ...taken('2026-11-10T08:00:00.060Z', 'aus Restlänge 32 m') })?.face;
  assert.equal(own?.basis, 'measured');
  close(own?.remainingLengthM ?? 0, 32);
  // Andere Restlänge, viel später oder ohne Bezug zur Messung: der Bestand gilt
  fromStock(taken('2026-11-10T08:00:00.060Z', 'aus Restlänge 30 m'));
  fromStock(taken('2026-11-13T08:00:00.000Z', 'aus Restlänge 32 m'));
  fromStock(taken('2026-11-10T08:00:00.060Z', ''));
  fromStock({ stock: { ...used, batches: { ...used.batches, b2: { storageId: 's1', feedId: 'gras', storedAt: '2026-11-13T08:00:00.000Z', storedFmKg: 1000, remainingFmKg: 1000, empty: false } } } });
  const moved = ev('mv', 'batch.moved', '2026-11-13T08:00:00.000Z', { batchId: 'b1', toStorageId: 's2', fmKg: 1000 });
  fromStock({ events: [...events, moved] });
  assert.equal(siloStatus({ ...opt, stock: used, events: [...events, moved, ev('vo', 'entry.voided', '2026-11-13T09:00:00.000Z', { eventId: 'mv' })] })?.face.basis, 'measured');
  assert.equal(s?.profile.length, 41);
  assert.equal(siloStatus({ events: [], stock, storage, feeds: {} }), null); // keine Maße
  assert.equal(siloStatus({ events, stock: { ...stock, batches: {} }, storage, feeds: {} }), null); // leeres Lager
});

test('siloDensity: nur Messungen mit Mindestabstand, dazwischen übersprungen; unplausible Dichte markiert statt gestrichen', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start' };
  const at = (d) => `2026-12-${String(d).padStart(2, '0')}T08:00:00.000Z`;
  // 1 m = 25 m³; 1 m Vorschub reicht nicht (unter 3 m und unter 10 % von 1000 m³)
  const short = siloDensity({ geometry, measurements: [{ id: 'a', at: at(7), remainingLengthM: 29 }, { id: 'b', at: at(16), remainingLengthM: 28 }],
    withdrawals: [{ at: at(10), fmKg: 1, dmKg: 7470 }] });
  assert.equal(short.overall, null);
  assert.equal(short.sections.length, 0);
  close(short.pending?.advanceM ?? 0, 1);
  assert.equal(short.pending?.minAdvanceM, 3);
  // 29 → 28 → 22: Paar 29 → 22, die 28 wird übersprungen
  const w = [{ at: at(10), fmKg: 1, dmKg: 5000 }, { at: at(20), fmKg: 1, dmKg: 30000 }];
  const d = siloDensity({ geometry, measurements: [{ id: 'a', at: at(7), remainingLengthM: 29 }, { id: 'b', at: at(16), remainingLengthM: 28 }, { id: 'c', at: at(25), remainingLengthM: 22 }], withdrawals: w });
  assert.equal(d.sections.length, 1);
  assert.equal(d.sections[0].fromLengthM, 29);
  assert.equal(d.sections[0].toLengthM, 22);
  close(d.overall?.densityKgDmPerM3 ?? 0, 35000 / 175);
  assert.equal(d.overall?.implausible, undefined);
  assert.equal(d.pending, null);
  // 433 kg TM/m³ bei genug Vorschub: wird verwendet, aber markiert
  const high = siloDensity({ geometry, measurements: [{ id: 'a', at: at(7), remainingLengthM: 29 }, { id: 'c', at: at(25), remainingLengthM: 25 }], withdrawals: [{ at: at(10), fmKg: 1, dmKg: 43300 }] });
  close(high.overall?.densityKgDmPerM3 ?? 0, 433);
  assert.equal(high.overall?.implausible, 'high');
  // Vorschub UND Anteil am Volumen müssen erreicht sein: 29 → 25 m sind 4 m und 100 m³ = 10 %
  const pair = (/** @type {number} */ minAdvanceM, /** @type {number} */ minVolumeShare) => siloDensity({ geometry, withdrawals: [{ at: at(10), fmKg: 1, dmKg: 20000 }],
    measurements: [{ id: 'a', at: at(7), remainingLengthM: 29 }, { id: 'c', at: at(25), remainingLengthM: 25 }], limits: { minAdvanceM, minVolumeShare, minDensity: 120, maxDensity: 320 } });
  close(pair(4, 0.1).overall?.densityKgDmPerM3 ?? 0, 200);
  for (const d of [pair(5, 0.1), pair(4, 0.2)]) {
    assert.equal(d.overall, null);
    assert.equal(d.sections.length, 0);
    close(d.pending?.advanceM ?? 0, 4);
    close(d.pending?.volumeShare ?? 0, 0.1);
  }
});

test('siloDensity: gesamt immer von der ersten bis zur letzten Messung, auch wenn die letzte nah an der vorigen liegt', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start' };
  const m = [[1, 30], [10, 26], [12, 25]].map(([d, l]) => ({ id: `m${d}`, at: `2026-12-${String(d).padStart(2, '0')}T08:00:00.000Z`, remainingLengthM: l }));
  const d = siloDensity({ geometry, measurements: m, withdrawals: [{ at: '2026-12-05T08:00:00.000Z', dmKg: 20000 }, { at: '2026-12-11T08:00:00.000Z', dmKg: 7500 }] });
  assert.deepEqual([d.overall?.fromLengthM, d.overall?.toLengthM], [30, 25]);
  close(d.overall?.densityKgDmPerM3 ?? 0, 27500 / 125);
  assert.deepEqual(d.sections.map((/** @type {any} */ x) => [x.fromLengthM, x.toLengthM]), [[30, 26]]); // nur zur Orientierung
  assert.equal(d.pending, null);
});

test('siloCheck: Abweichung in TM; FM von Maß und Bestand mit demselben TS', () => {
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: 'start', densityKgDmPerM3: 200 };
  const c = siloCheck({ geometry, remainingLengthM: 20, stockFmKg: 100000 / 0.25, stockDmKg: 100000, storedDmKg: 0 });
  close(c.estimatedDmKg ?? 0, 100000); // 500 m³ × 200
  close(c.diffDmKg ?? 1, 0);
  close(c.diffShare ?? 1, 0);
  close(c.estimatedFmKg ?? 0, 400000);
});

test('siloCheckEntered: die eingegebene Restlänge zählt schon in der Dichte, Restmenge und Kante passen nach dem Speichern zusammen', async () => {
  const { siloCheckEntered } = await import('../src/core/index.js');
  const geometry = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }], faceAt: /** @type {const} */ ('start'), densityKgDmPerM3: 215 };
  const e = (/** @type {string} */ id, /** @type {any} */ type, /** @type {string} */ at, /** @type {any} */ payload) => makeEvent({ id, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });
  const events = [e('d', 'silo.dimensioned', '2026-11-01T09:00:00.000Z', { storageId: 's1', geometry }), e('m1', 'silo.measured', '2026-12-01T08:00:00.000Z', { storageId: 's1', remainingLengthM: 30 })];
  const stock = { storages: { s1: { remainingFmKg: 500000, remainingDmKg: 150000, usePerDayDmKg: 0 } }, inventoryLog: [],
    withdrawals: { s1: [{ at: '2026-12-10T08:00:00.000Z', fmKg: 1, dmKg: 30000 }] },
    batches: { b1: { storageId: 's1', feedId: 'gras', storedAt: '2026-11-01T08:00:00.000Z', storedFmKg: 600000, remainingFmKg: 500000, empty: false } } };
  const opt = { stock, storage: { id: 's1' }, feeds: { gras: { dmFraction: 0.3 } } };
  const status = /** @type {any} */ (siloStatus({ ...opt, events }));
  const at = '2026-12-20T08:00:00.000Z';
  const c = siloCheckEntered({ ...opt, status, remainingLengthM: 24, at });
  assert.equal(c.densitySource, 'measured');
  close(c.densityKgDmPerM3 ?? 0, 200); // 30 t aus 6 m × 25 m²
  close(c.estimatedDmKg ?? 0, 24 * 25 * 200);
  const after = siloStatus({ ...opt, events: [...events, e('m2', 'silo.measured', at, { storageId: 's1', remainingLengthM: 24 })] });
  close(after?.face.densityKgDmPerM3 ?? 0, c.densityKgDmPerM3 ?? 1);
  // Zu wenig Abstand oder noch kein gültiges Datum: eingetragene Dichte
  close(siloCheckEntered({ ...opt, status, remainingLengthM: 28, at }).densityKgDmPerM3 ?? 0, 215);
  close(siloCheckEntered({ ...opt, status, remainingLengthM: 24, at: null }).densityKgDmPerM3 ?? 0, 215);
});

test('siloStatus: nach Nachfüllen oder Umlagern beginnt die Dichte aus dem Verbrauch neu', async () => {
  const { siloCheckEntered, computeStock } = await import('../src/core/index.js');
  // 10 m³ je m, 2.100 kg TM je m: Die wahre Dichte ist immer 210 kg TM/m³
  const at = (/** @type {number} */ d, h = 6) => new Date(Date.UTC(2026, 10, d, h)).toISOString();
  const e = (/** @type {string} */ id, /** @type {any} */ type, /** @type {string} */ when, /** @type {any} */ payload) => makeEvent({ id, type, deviceId: 'd', occurredAt: when, recordedAt: when, payload });
  const store = (/** @type {string} */ id, /** @type {number} */ d, /** @type {number} */ m, storageId = 's') => e(id, 'batch.stored', at(d, 5), { feedId: 'g', storageId, fmKg: m * 7000, dmFraction: 0.3 });
  const dims = (/** @type {number} */ d, /** @type {number} */ lengthM) => e(`dim${d}`, 'silo.dimensioned', at(d, 5), { storageId: 's', geometry: { lengthM, widthM: 5, heights: [{ fromM: 0, toM: lengthM, heightM: 2 }], faceAt: 'start', densityKgDmPerM3: 200 } });
  const meas = (/** @type {number} */ d, /** @type {number} */ remainingLengthM) => e(`mess${d}`, 'silo.measured', at(d, 10), { storageId: 's', remainingLengthM });
  /** 1 m Verbrauch je Tag */
  const use = (/** @type {number} */ from, /** @type {number} */ to) => Array.from({ length: to - from + 1 }, (_, i) => e(`f${from + i}`, 'feeding.completed', at(from + i, 8),
    { groupId: 'k', animalCount: 60, hours: 24, items: [{ itemId: 'i', feedId: 'g' }], steps: [{ stepId: 'i', itemId: 'i', kind: 'load', readings: [{ id: `r${from + i}`, fmKg: 7000, dmKg: 2100 }] }] }));
  const move = (/** @type {number} */ d, /** @type {string} */ batchId, /** @type {string} */ toStorageId) => e(`um${d}`, 'batch.moved', at(d, 7), { batchId, toStorageId, fmKg: 5 * 7000 });
  const feeds = { g: { id: 'g', name: 'Gras', dmFraction: 0.3, stockTracked: true } };
  const run = (/** @type {any[]} */ events, /** @type {number} */ d) => {
    const stock = computeStock(events, { feeds: /** @type {any} */ (feeds), storages: /** @type {any} */ ({ s: { id: 's' }, t: { id: 't' } }), asOf: at(d, 11) });
    return { stock, status: /** @type {any} */ (siloStatus({ events, stock, storage: { id: 's' }, feeds })) };
  };
  const start = [store('a', 2, 40), dims(2, 40), meas(2, 40), ...use(3, 12), meas(12, 30)];
  close(run(start, 12).status.density.overall.densityKgDmPerM3, 210);
  assert.equal(run(start, 12).status.densitySince, null);

  // 10 m nachgefüllt: erst eingetragene Dichte, ab genug Vorschub danach wieder die aus dem Verbrauch
  const refilled = [...start, store('b', 13, 10), dims(13, 50), meas(13, 40), ...use(14, 15), meas(15, 38)];
  const early = run(refilled, 15).status;
  assert.equal(early.densitySince, at(13, 5));
  assert.equal(early.density.overall, null);
  assert.equal(early.face.densitySource, 'given');
  assert.equal(early.measurements.length, 4, 'ältere Messungen bleiben sichtbar');
  close(run([...refilled, ...use(16, 18), meas(18, 35)], 18).status.density.overall.densityKgDmPerM3, 210);

  // Am Vortag gemessen, dann nachgefüllt: Auch wenn die alte Charge inzwischen leer ist, zählt die Messung von davor nicht für die Dichte
  const oldEmpty = run([store('a', 2, 20), dims(2, 20), ...use(3, 12), meas(12, 10), store('b', 13, 20), dims(13, 30), ...use(13, 24), meas(24, 18), ...use(25, 28), meas(28, 14)], 28);
  assert.equal(oldEmpty.stock.batches.a.empty, true);
  assert.equal(oldEmpty.status.densitySince, at(13, 5));
  close(oldEmpty.status.density.overall.densityKgDmPerM3, 210);

  // Umgelagert, hinaus und herein; eine stornierte Umlagerung zählt nicht
  const out = [store('a', 2, 40), dims(2, 40), meas(2, 40), ...use(3, 7), move(8, 'a', 't'), ...use(9, 13)];
  const { status, stock } = run(out, 13);
  const check = siloCheckEntered({ status, stock, storage: { id: 's' }, feeds, remainingLengthM: 25, at: at(13, 10) });
  assert.equal(check.densitySource, 'given');
  close(check.estimatedDmKg ?? 0, 25 * 10 * 200);
  assert.equal(run([...start, store('x', 2, 20, 't'), move(13, 'x', 's'), meas(14, 35)], 14).status.density.overall, null);
  assert.equal(run([...start, move(13, 'a', 't'), e('st', 'entry.voided', at(13, 9), { eventId: 'um13' })], 14).status.densitySince, null);
});
