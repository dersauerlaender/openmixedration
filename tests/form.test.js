// Formular-Bausteine: Aufbau der Knöpfe, Escaping, Zuklappen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionBar, moreFields, pageActions } from '../src/app/form.js';

test('actionBar: Abbrechen links, Hauptaktion rechts, Daten escaped', () => {
  const h = actionBar({ ok: 'Einlagern', okAction: 'save-batch', okData: { id: 'a"b' }, cancelAction: 'cancel-batch' });
  assert.ok(h.indexOf('Abbrechen') < h.indexOf('Einlagern'));
  assert.match(h, /class="secondary big" data-action="cancel-batch">Abbrechen/);
  assert.match(h, /class="primary big" data-action="save-batch" data-id="a&quot;b">Einlagern/);
});

test('actionBar: Abbrechen geht standardmäßig zurück (nicht „cancel“ der Beladung)', () => {
  assert.match(actionBar({ ok: 'Speichern', okAction: 'save-feed', cancel: 'Abbrechen' }), /data-action="back">Abbrechen/);
});

test('actionBar: ohne Abbrechen nur die Hauptaktion, danger färbt sie', () => {
  const h = actionBar({ ok: 'Verwurf buchen', okAction: 'discard', danger: true });
  assert.ok(!h.includes('Abbrechen'));
  assert.match(h, /primary big danger/);
});

test('moreFields: zu, offen und ohne Inhalt', () => {
  assert.match(moreFields('<p>x</p>'), /<details class="extras more-fields"><summary>Weitere Angaben<\/summary><p>x<\/p>/);
  assert.match(moreFields('<p>x</p>', { open: true }), /<details [^>]*open>/);
  assert.equal(moreFields('  '), '');
});

test('pageActions: höchstens 3 sichtbar, Rest und Warnaktionen unter „Weitere Aktionen“', () => {
  const a = (label, danger) => ({ label, action: label, danger });
  const h = pageActions({ main: [a('A'), a('B'), a('C'), a('D')], more: [a('Leer melden', true)] });
  const [visible, hidden] = h.split('<details');
  assert.equal((visible.match(/<button/g) ?? []).length, 3);
  assert.equal((hidden.match(/<button/g) ?? []).length, 2);
  assert.match(hidden, /secondary danger" data-action="Leer melden"/);
  assert.equal(pageActions({ main: [] }), '');
});

import { renderFeedForm } from '../src/app/masterdata-view.js';

test('Futtermittel-Formular: Seltenes zugeklappt, öffnet sich bei vorhandenem Wert, Abbrechen vorhanden', () => {
  const info = { isNew: true, problems: [], usedIn: [] };
  const neu = renderFeedForm({ stockTracked: true }, info);
  assert.match(neu, /<details class="extras more-fields"><summary>Weitere Angaben/);
  assert.match(neu, /data-action="back">Abbrechen/);
  assert.match(neu, /if-consumption/);
  const mit = renderFeedForm({ rangeGroup: 'Ballen' }, { ...info, isNew: false });
  assert.match(mit, /<details class="extras more-fields" open>/);
});

import { renderBatchForm } from '../src/app/stock-view.js';

test('Charge einlagern: Ballenfelder nur bei Ballenlager oder Ballen-Futtermittel im Hauptteil, Optionales zugeklappt', () => {
  const master = {
    feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86, stockTracked: true }, f2: { id: 'f2', name: 'Silage', dmFraction: 0.35, stockTracked: true } },
    storage: { s1: { id: 's1', name: 'Ballenlager', kind: 'bales' }, s2: { id: 's2', name: 'Fahrsilo', kind: 'bunker' } },
  };
  const info = { master, problems: [] };
  const mainPart = (h) => h.split('<details')[0];
  const bales = renderBatchForm({ feedId: 'f2', storageId: 's1' }, info);
  assert.ok(mainPart(bales).includes('data-bind="count"'));
  const silo = renderBatchForm({ feedId: 'f2', storageId: 's2' }, info);
  assert.ok(!mainPart(silo).includes('data-bind="count"'));
  assert.ok(silo.includes('data-bind="count"')); // bleibt unter „Weitere Angaben“ erreichbar
  assert.match(silo, /<details class="extras more-fields"><summary>/);
  assert.match(silo, /data-action="back">Abbrechen/);
  assert.match(renderBatchForm({ feedId: 'f2', storageId: 's2', pricePerT: 30 }, info), /<details class="extras more-fields" open>/);
  // TS-Gehalt steht im Hauptteil, nicht unter „Weitere Angaben“
  assert.ok(mainPart(silo).includes('data-bind="dmPercent"'));
  // Preis je t FM eingegeben: TM-Feld zeigt den berechneten Wert (grau), das FM-Feld nicht
  const priced = renderBatchForm({ feedId: 'f1', storageId: 's2', pricePerT: 86 }, info);
  assert.match(priced, /data-bind="pricePerTDm"[^>]*value="100" class="computed"/);
  assert.match(priced, /data-bind="pricePerT"[^>]*value="86" class=""/);
});

import { renderBatchDetail } from '../src/app/stock-view.js';

test('Charge-Detail: drei Aktionen sichtbar, Rest und Warnaktionen unter „Weitere Aktionen“, Formulare mit Aktionszeile', () => {
  const master = { feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86 } }, storage: { s1: { id: 's1', name: 'Halle', kind: 'hall' } } };
  const b = { id: 'b1', feedId: 'f1', storageId: 's1', storedAt: '2026-10-01T10:00:00Z', storedFmKg: 1000, remainingFmKg: 800, remainingDmKg: 688, fedFmKg: 200, discardedFmKg: 0, movedFmKg: 0 };
  const h = renderBatchDetail(b, master, {});
  const [visible, hidden] = h.split('<details');
  for (const a of ['batch-feed', 'new-discard']) assert.ok(visible.includes(`data-action="${a}"`), a);
  assert.ok(visible.includes('data-mode="move"'));
  assert.ok(!visible.includes('batch-empty') && !visible.includes('void-batch'));
  assert.match(hidden, /secondary danger" data-action="batch-empty"/);
  assert.match(hidden, /secondary danger" data-action="void-batch"/);
  const price = renderBatchDetail(b, master, { mode: 'price' });
  assert.match(price, /class="form-actions"><button class="secondary big" data-action="batch-mode">Abbrechen<\/button><button class="primary big" data-action="save-price">Preis speichern/);
  assert.ok(!price.includes('data-action="batch-feed"')); // im Formular keine Seitenaktionen
});

import { renderDiscardForm, renderLevelForm, renderStorageForm } from '../src/app/stock-view.js';
import { renderSiloCheck } from '../src/app/silo-view.js';

test('Verwurf, Stand, Lagerort und Silo-Prüfung: Aktionszeile mit Abbrechen links', () => {
  const master = { feed: { f1: { id: 'f1', name: 'Heu', dmFraction: 0.86 } }, storage: {} };
  const barOf = (h, ok, action) => assert.match(h, new RegExp(`data-action="back">Abbrechen</button><button class="primary big" data-action="${action}">${ok}`), action);
  barOf(renderDiscardForm({}, { master, stock: { batches: {} }, problems: [] }), 'Verwurf buchen', 'save-discard');
  barOf(renderLevelForm({ feedId: 'f1', mode: 'amount' }, { master, batches: [], problems: [] }), 'Speichern', 'save-level');
  const st = renderStorageForm({ kind: 'hall' }, { isNew: true, problems: [] });
  barOf(st, 'Speichern', 'save-storage');
  assert.match(st, /<details class="extras more-fields"><summary>Weitere Angaben/);
  assert.match(renderStorageForm({ kind: 'hall', capacityFmKg: 5000 }, { isNew: true, problems: [] }), /<details class="extras more-fields" open>/);
  barOf(renderSiloCheck({}, { storageName: 'Silo', problems: [], measurements: [], density: null, today: '2026-12-15', lengthM: 20 }), 'Messung speichern', 'silo-measure');
});

import { renderFeedList, renderGroupList, renderGroupForm, renderCategoryList, renderCategoryForm } from '../src/app/masterdata-view.js';
import { renderStorageList } from '../src/app/stock-view.js';

test('Listenseiten: „＋ Neu …“ oben als secondary big; Gruppe und Kategorie mit Aktionszeile, Archivieren in Warnfarbe', () => {
  const master = { feed: {}, feedGroup: {}, feedCategory: {}, storage: {}, ration: {} };
  const topButton = (h, action) => assert.match(h, new RegExp(`<h2>[^<]*</h2>\\s*<button class="secondary big" data-action="${action}">＋ `), action);
  topButton(renderFeedList(master, false), 'new-feed');
  topButton(renderGroupList(master, {}), 'new-group');
  topButton(renderCategoryList(master), 'new-category');
  topButton(renderStorageList(master, { storages: {} }), 'new-storage');
  const g = renderGroupForm({ id: 'g1', name: 'Kühe' }, { isNew: false, problems: [] });
  assert.match(g, /data-action="back">Abbrechen<\/button><button class="primary big" data-action="save-group">Speichern/);
  assert.match(g, /secondary big danger" data-action="archive-group" data-value="1">Archivieren/);
  assert.match(renderGroupForm({ id: 'g1', name: 'Kühe', archived: true }, { isNew: false, problems: [] }), /secondary big" data-action="archive-group" data-value="0">Wiederherstellen/);
  const c = renderCategoryForm({ id: 'c1', name: 'Silage' }, { isNew: false, problems: [], master });
  assert.match(c, /data-action="back">Abbrechen<\/button><button class="primary big" data-action="save-category">Speichern/);
  assert.match(c, /danger" data-action="archive-category"/);
});
