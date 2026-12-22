// Nutzungsprotokoll: Einträge enthalten nie eingegebene Werte, IDs oder Namen; Exportformat mit Version
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapEntry, inputEntry, viewEntry, usageExport, USAGE_FORMAT, USAGE_FORMAT_VERSION, viewKeyOf } from '../src/app/usage-log.js';

const ctx = { view: 'trough', session: 's1', at: 1000 };

test('Tipp: Aktion und Lage in %, keine IDs oder Werte aus data-Attributen', () => {
  const e = tapEntry({ action: 'rest-kg', data: { action: 'rest-kg', value: '150', id: '01a22266-c9e5-7684', group: 'g1', mode: 'price', tab: 'stock' }, tag: 'button', x: 195, y: 422, vw: 390, vh: 844, scrolled: true, fixed: false }, ctx);
  assert.deepEqual(e, { s: 's1', at: 1000, view: 'trough', kind: 'tap', action: 'rest-kg', nav: { mode: 'price', tab: 'stock' }, x: 50, y: 50, scrolled: true });
  const text = JSON.stringify(e);
  for (const forbidden of ['150', '01a22266', 'g1']) assert.ok(!text.includes(forbidden), forbidden);
});

test('Tipp ohne Aktion: nur die Art des Elements', () => {
  assert.equal(tapEntry({ tag: 'summary', x: 0, y: 0, vw: 390, vh: 844, scrolled: false, fixed: true }, ctx).action, 'summary');
});

test('Eingabe: nur der Feldname, Positionsnummern verallgemeinert', () => {
  assert.deepEqual(inputEntry('items.3.amount.value', ctx), { s: 's1', at: 1000, view: 'trough', kind: 'input', field: 'items.#.amount.value' });
});

test('Ansicht: Dauer und Scrolltiefe in %', () => {
  assert.deepEqual(viewEntry({ view: 'ration', from: 1000, to: 6000, maxScroll: 300, scrollable: 1200 }, 's1'), { s: 's1', at: 6000, view: 'ration', kind: 'view', ms: 5000, depth: 25 });
  assert.equal(viewEntry({ view: 'x', from: 0, to: 1, maxScroll: 0, scrollable: 0 }, 's').depth, 0);
});

test('Export: eigenes Format mit Version', () => {
  const f = usageExport([{ kind: 'tap' }], { createdAt: '2026-12-15T19:00:00Z', appVersion: '0.85.0' });
  assert.equal(f.format, USAGE_FORMAT);
  assert.equal(f.formatVersion, USAGE_FORMAT_VERSION);
  assert.equal(f.entryCount, 1);
});

test('Ansichts-Schlüssel: der Bereich des Verlaufs steht nur beim Verlauf', () => {
  assert.equal(viewKeyOf({ view: null, active: null, tab: 'stock', historyMode: 'journal' }), 'tab:stock');
  assert.equal(viewKeyOf({ view: null, active: null, tab: 'history', historyMode: 'journal' }), 'tab:history:journal');
  assert.equal(viewKeyOf({ view: null, active: {}, tab: 'feed' }), 'loading');
  assert.equal(viewKeyOf({ view: { kind: 'bales' }, active: {}, tab: 'feed' }), 'bales');
});
