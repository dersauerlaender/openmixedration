// Eingabehilfe „Charge einlagern“: Schritte und Prüfseite (Ablauf im Browser: ui.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batchProblems, validateBatch } from '../src/core/index.js';
import { BATCH_STEPS, renderBatchWizard } from '../src/app/batch-wizard.js';

const master = /** @type {any} */ ({
  feed: { heu: { id: 'heu', name: 'Heu', dmFraction: 0.86 }, gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 } },
  storage: { b: { id: 'b', name: 'Ballenlager', kind: 'bales' }, f: { id: 'f', name: 'Fahrsilo', kind: 'bunker' } },
});
const draft = { feedId: 'gras', storageId: 'f', date: '2026-12-24', fmKg: 450000, pricePerT: 30 };
const show = (step, d = draft, extra = {}) => renderBatchWizard(d, { master, problems: [], step, ...extra });

test('Vier Schritte, jeder zeigt nur seine Felder', () => {
  assert.equal(BATCH_STEPS.length, 4);
  const binds = (html) => [...html.matchAll(/data-bind="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(binds(show('base')), ['feedId', 'storageId', 'date']);
  assert.deepEqual(binds(show('amount')), ['fmKg', 'dmPercent', 'count', 'kgPerBale']);
  assert.deepEqual(binds(show('price')), ['pricePerT', 'pricePerTDm', 'priceProvisional', 'note']);
  assert.deepEqual(binds(show('review')), []);
  assert.match(show('base'), /Schritt 1 von 4[\s\S]*data-action="back">Abbrechen[\s\S]*data-action="wizard-next">Weiter/);
  assert.match(show('amount', draft, { fromReview: true }), /data-action="wizard-next">Fertig/);
  assert.match(show('review'), /data-action="save-batch">Einlagern/);
});

test('Stückzahl: bei Ballen im Hauptteil, sonst zugeklappt', () => {
  assert.ok(!show('amount', { ...draft, storageId: 'b' }).includes('batch-pieces'));
  assert.match(show('amount'), /data-more="batch-pieces"><summary>/);
  assert.match(show('amount', { ...draft, count: 10 }), /data-more="batch-pieces" open>/);
});

test('Prüfseite: Menge, TS, Preis in FM und TM, Hinweis auf anderes Futter im Lager', () => {
  const html = show('review', draft, { mixesWith: ['Mais'] });
  assert.match(html, /Gras<\/strong><br>Fahrsilo/);
  assert.match(html, /450(,0)?\s?t FM/);
  assert.match(html, /vom Futtermittel/);
  assert.match(html, /FM = [\s\S]*TM/);
  assert.match(html, /Dort liegt schon Mais/);
  assert.match(show('review', { ...draft, pricePerT: undefined }), /Kein Preis/);
  assert.equal((html.match(/data-action="wizard-edit"/g) ?? []).length, 3);
});

test('Meldungen nennen ihren Abschnitt, Texte und Reihenfolge bleiben', () => {
  const ctx = { feeds: master.feed, storages: master.storage, today: '2026-12-24' };
  const bad = { feedId: '', storageId: 'f', fmKg: 0, date: '2026-12-25', count: 1.5, pricePerT: -1 };
  assert.deepEqual(batchProblems(bad, ctx).map((p) => p.section), ['base', 'amount', 'base', 'amount', 'price']);
  assert.deepEqual(validateBatch(bad, ctx), batchProblems(bad, ctx).map((p) => p.text));
});
