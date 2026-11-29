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
