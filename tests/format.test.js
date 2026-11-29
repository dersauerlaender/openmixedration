// Anzeige von Waagenständen: immer auf den Anzeigeschritt der Waage gerundet, auch unter 10 kg
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReading, formatTarget } from '../src/app/format.js';

test('formatReading rundet Waagenstände immer auf den Waagenschritt', () => {
  assert.equal(formatReading(0.52, 5), '0 kg'); // Entladen bis: Wagen leer
  assert.equal(formatReading(0.68, 5), '0 kg');
  assert.equal(formatReading(7.4, 5), '5 kg');
  assert.equal(formatReading(2573.48, 5), '2.575 kg');
  assert.equal(formatReading(-0.4, 5), '0 kg');
  // Feinwaage-Mengen bleiben bei formatTarget genau
  assert.equal(formatTarget(3.5, 5), '3,50 kg');
});
