// Ziehen in der Beladereihenfolge: Zielstelle aus der Verschiebung
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropIndex } from '../src/app/step-drag.js';

test('Zielstelle: Nachbarzeilen machen ab ihrer Mitte Platz, auch bei verschiedenen Höhen', () => {
  // Höhen 40, 100, 40, 40 mit 10 Abstand
  const rows = [{ top: 0, bottom: 40 }, { top: 50, bottom: 150 }, { top: 160, bottom: 200 }, { top: 210, bottom: 250 }];
  assert.equal(dropIndex(rows, 0, 0), 0);
  assert.equal(dropIndex(rows, 0, 59), 0);
  assert.equal(dropIndex(rows, 0, 61), 1);
  assert.equal(dropIndex(rows, 0, 210), 3);
  assert.equal(dropIndex(rows, 3, -29), 3);
  assert.equal(dropIndex(rows, 3, -31), 2);
  assert.equal(dropIndex(rows, 3, -210), 0);
  assert.equal(dropIndex(rows, 1, -31), 0);
});
