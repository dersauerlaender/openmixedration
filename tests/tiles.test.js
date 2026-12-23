// Kacheln auf Startseite und im Lager anordnen und ausblenden
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOME_TILES, arrangeButton, intakeGroup, moveTile, renderArrange, renderTiles, stockTiles, tileOrder, toggleTile } from '../src/app/tiles.js';

const s = (id) => ({ id, name: `Lager ${id}` });
const stock = stockTiles([s('a'), s('b')]);
const DEFAULT = ['ranges', 'consumption', 'silos', 'storage:a', 'storage:b', 'empty'];

test('Ohne eigene Anordnung gilt die Standard-Reihenfolge', () => {
  assert.deepEqual(tileOrder(stock), DEFAULT);
  assert.deepEqual(tileOrder(stock, {}), DEFAULT);
});

test('Verschieben: ganz oben, hoch, runter; am Rand passiert nichts', () => {
  const top = moveTile(stock, {}, 'storage:b', 'top');
  assert.deepEqual(top.order, ['storage:b', 'ranges', 'consumption', 'silos', 'storage:a', 'empty']);
  assert.deepEqual(moveTile(stock, top, 'storage:b', 'up').order, top.order);
  assert.deepEqual(moveTile(stock, top, 'storage:b', 'down').order, ['ranges', 'storage:b', 'consumption', 'silos', 'storage:a', 'empty']);
  assert.deepEqual(moveTile(stock, {}, 'empty', 'down').order, DEFAULT);
  assert.deepEqual(moveTile(stock, {}, 'gibt-es-nicht', 'up'), {});
});

test('Neuer Lagerort steht hinter seinem Vorgänger, ein archivierter entfällt', () => {
  const layout = moveTile(stock, {}, 'storage:b', 'top');
  assert.deepEqual(tileOrder(stockTiles([s('a'), s('b'), s('c')]), layout), ['storage:b', 'storage:c', 'ranges', 'consumption', 'silos', 'storage:a', 'empty']);
  assert.deepEqual(tileOrder(stockTiles([s('a')]), layout), ['ranges', 'consumption', 'silos', 'storage:a', 'empty']);
});

test('Ausgeblendete Kacheln werden weder gezeigt noch berechnet und lassen sich wieder einblenden', () => {
  const off = toggleTile(HOME_TILES, {}, 'intake');
  const calls = [];
  const html = Object.fromEntries(HOME_TILES.map((t) => [t.key, () => { calls.push(t.key); return `<${t.key}>`; }]));
  assert.equal(renderTiles(HOME_TILES, off, html), '<quick><troughs><news><history><ranges>');
  assert.ok(!calls.includes('intake'));
  assert.match(arrangeButton('feed', HOME_TILES, off), /Kacheln anordnen \(1 ausgeblendet\)/);
  assert.deepEqual(toggleTile(HOME_TILES, off, 'intake').hidden, []);
});

test('„Füttern“ lässt sich verschieben, aber nicht ausblenden', () => {
  assert.deepEqual(toggleTile(HOME_TILES, {}, 'quick'), {});
  assert.match(renderTiles(HOME_TILES, { hidden: ['quick'] }, { quick: () => 'Q' }), /Q/);
  assert.equal(moveTile(HOME_TILES, {}, 'quick', 'down').order[1], 'quick');
});

test('Ansicht „Kacheln anordnen“: ohne Auswahl sind die Pfeile gesperrt, oben gibt es kein „Hoch“', () => {
  const none = renderArrange(HOME_TILES, {}, { area: 'feed' });
  assert.equal((none.match(/ disabled/g) ?? []).length, 3);
  assert.ok(!none.includes('Standard wiederherstellen'));
  const first = renderArrange(HOME_TILES, { hidden: ['intake'] }, { area: 'feed', selected: 'quick' });
  assert.match(first, /data-value="up" disabled/);
  assert.ok(!/data-value="down" disabled/.test(first));
  assert.match(first, /Einblenden/);
  assert.match(first, /Standard wiederherstellen/);
});

test('Futteraufnahme: ohne Einstellung die zuletzt gefütterte Gruppe, sonst die eingestellte, solange sie aktiv ist', () => {
  const [cows, dry, bulls] = [{ id: 'a', name: 'Laktierende' }, { id: 'b', name: 'Trockensteher' }, { id: 'c', name: 'Bullen' }];
  const fed = { a: '2026-12-22T06:00:00.000Z', b: '2026-12-23T06:00:00.000Z' };
  assert.equal(intakeGroup([cows, dry, bulls], [cows, dry], fed)?.id, 'b');
  assert.equal(intakeGroup([cows, dry, bulls], [cows, dry], {})?.id, 'a');
  assert.equal(intakeGroup([cows, dry, bulls], [cows, dry], fed, 'c')?.id, 'c', 'auch eine Gruppe, die nur mitgefüttert wird');
  assert.equal(intakeGroup([cows, dry], [cows, dry], fed, 'c')?.id, 'b', 'archiviert: wie ohne Einstellung');
  assert.equal(intakeGroup([], [], {}), undefined);
});

test('„Kacheln anordnen“: Gruppe der Futteraufnahme nur auf der Startseite, ab zwei Gruppen und mit sichtbarer Kachel', () => {
  const groups = [{ id: 'a', name: 'Laktierende' }, { id: 'c', name: 'Bullen' }];
  const html = renderArrange(HOME_TILES, { intakeGroupId: 'c' }, { area: 'feed' }, groups);
  assert.match(html, /<option value="c" selected>Bullen/);
  assert.match(html, /Standard wiederherstellen/);
  for (const other of [renderArrange(HOME_TILES, {}, { area: 'feed' }, groups.slice(0, 1)), renderArrange(HOME_TILES, { hidden: ['intake'] }, { area: 'feed' }, groups), renderArrange(HOME_TILES, {}, { area: 'stock' }, groups)]) {
    assert.ok(!other.includes('data-intake-group'));
  }
});
