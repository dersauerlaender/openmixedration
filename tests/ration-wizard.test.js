// Eingabehilfe für Rationen: Schrittfolge und Darstellung (Ablauf im Browser: ui.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextWizardStep, renderPerAnimal, renderRationWizard, replacedText, wizardSteps } from '../src/app/ration-wizard.js';
import { feeds, lactatingRation } from './fixtures.js';

const ration = lactatingRation();
const master = { feed: feeds, feedGroup: { [ration.groupId]: { id: ration.groupId, name: 'Kühe', animalCount: 60 } }, feedCategory: {}, storage: {}, ration: { [ration.id]: ration } };
const info = { sourceId: '', problems: [], master, batches: [], replaced: null };

test('Schrittfolge: Mischration sechs Schritte, Ballen frei drei', () => {
  assert.deepEqual(wizardSteps(ration), ['base', 'items', 'sequence', 'duration', 'extras', 'review']);
  assert.deepEqual(wizardSteps({ ...ration, mode: 'bales' }), ['base', 'bales', 'review']);
  assert.equal(nextWizardStep(ration, 'extras'), 'review');
  assert.equal(nextWizardStep({ ...ration, mode: 'bales' }, 'base'), 'bales');
});

test('Jeder Schritt zeigt nur seinen Abschnitt, Knöpfe fest unten', () => {
  const items = renderRationWizard(ration, { ...info, step: 'items' });
  assert.match(items, /Schritt 2 von 6/);
  assert.match(items, /data-bind="items\.0\.amount\.value"/);
  assert.ok(!/data-bind="name"|class="sequence"|save-ration/.test(items));
  assert.match(items, /action-bar[\s\S]*data-action="back">Zurück[\s\S]*data-action="ration-next">Weiter/);
  assert.match(renderRationWizard(ration, { ...info, step: 'base' }), /data-action="back">Abbrechen/);
  assert.match(renderRationWizard(ration, { ...info, step: 'duration', fromReview: true }), /data-action="ration-next">Fertig/);
  const review = renderRationWizard(ration, { ...info, step: 'review' });
  assert.equal((review.match(/data-action="ration-edit-step"/g) ?? []).length, 5);
  assert.match(review, /data-action="save-ration">Speichern/);
});

test('Menge je Tier: unvollständige Positionen werden genannt, nicht mitgerechnet', () => {
  assert.match(renderPerAnimal({ ...ration, items: [] }, master), /Sobald Mengen eingetragen sind/);
  const open = { ...ration, items: [...ration.items, { kind: 'feed', id: 'neu', feedId: '', amount: { value: NaN, basis: 'fm', per: 'group', referenceAnimalCount: 60 } }] };
  const html = renderPerAnimal(open, master);
  assert.match(html, /Eine Position ist noch unvollständig/);
  assert.match(html, /<tr class="total">/);
});

test('Hinweis zur abgelösten Ration', () => {
  assert.equal(replacedText({ name: 'Alt', endsOn: '2026-12-31' }, '2027-01-01'), 'Löst ab 01.01.2027 „Alt“ ab. Diese gilt noch bis 31.12.2026.');
  assert.match(replacedText({ name: 'Alt', endsOn: null }, '2027-01-01'), /am selben Tag/);
  assert.equal(replacedText(null, '2027-01-01'), '');
});

test('„Das kommt noch“ nennt die übrigen Schritte mit dem, was ohne Eingabe gilt', () => {
  const html = renderRationWizard(ration, { ...info, step: 'items' });
  assert.deepEqual([...html.matchAll(/ration-edit-step" data-step="(\w+)"/g)].map((m) => m[1]), ['sequence', 'duration', 'extras']);
  assert.match(html, /Restfutter-Zuschlag/);
  assert.match(html, /data-action="ration-to-review"/);
  assert.match(renderRationWizard(ration, { ...info, step: 'items', pastureGroup: true }), /Gruppe mit Weidegang, zurzeit keine Weide/);
  assert.match(renderRationWizard(ration, { ...info, step: 'review', pastureGroup: true }), /Gruppe mit Weidegang, zurzeit keine Weide/);
  // Vom Prüfen aus, ohne Futtermittel oder bei leerer Vorlage nicht; mit Vorlage schon bei der Grundlage
  assert.ok(!/Das kommt noch/.test(renderRationWizard(ration, { ...info, step: 'items', fromReview: true })));
  assert.ok(!/Das kommt noch/.test(renderRationWizard({ ...ration, items: [] }, { ...info, step: 'items' })));
  assert.ok(!/Das kommt noch/.test(renderRationWizard(ration, { ...info, step: 'base' })));
  const base = renderRationWizard(ration, { ...info, step: 'base', sourceId: ration.id });
  assert.deepEqual([...base.matchAll(/ration-edit-step" data-step="(\w+)"/g)].map((m) => m[1]), ['items', 'sequence', 'duration', 'extras']);
});
