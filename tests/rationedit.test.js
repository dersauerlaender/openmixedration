import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rationFromTemplate, replacedRation, rationProblems, validateRation, syncSequence, splitStep, moveStep, removeStep, copyRation, feedingTargets } from '../src/core/index.js';
import { feeds, lactatingRation, heiferRation } from './fixtures.js';

const groups = { 'g-lakt': { id: 'g-lakt', name: 'Laktierende', animalCount: 60 }, 'g-rinder': { id: 'g-rinder', name: 'Rinder', animalCount: 30 } };
let n = 0;
const newId = () => `neu-${++n}`;
const stepIds = (r) => r.sequence.steps.map((s) => s.id);

test('validateRation: die Referenz-Rationen sind in Ordnung', () => {
  assert.deepEqual(validateRation(lactatingRation(), feeds, groups), []);
  assert.deepEqual(validateRation(heiferRation(), feeds, groups), []);
});

test('validateRation: Grunddaten', () => {
  const r = lactatingRation();
  assert.match(validateRation({ ...r, name: ' ' }, feeds, groups).join(), /Namen/);
  assert.match(validateRation({ ...r, groupId: 'weg' }, feeds, groups).join(), /Gruppe/);
  assert.match(validateRation({ ...r, validFrom: '13.08.2026' }, feeds, groups).join(), /Gültig ab/);
  assert.match(validateRation({ ...r, refusalAllowance: -0.1 }, feeds, groups).join(), /Restfutter/);
  assert.match(validateRation({ ...r, refusalAllowance: NaN }, feeds, groups).join(), /Restfutter/);
  assert.match(validateRation({ ...r, defaultIntervalHours: 0 }, feeds, groups).join(), /Stunden/);
  assert.match(validateRation({ ...r, items: [], sequence: { ...r.sequence, steps: [] } }, feeds, groups).join(), /mindestens ein Futtermittel/);
});

test('validateRation: Positionen mit Futtermittelnamen in der Meldung', () => {
  const r = lactatingRation();
  const withAmount = (amount) => ({ ...r, items: r.items.map((i) => (i.id === 'i-ps' ? { ...i, amount } : i)) });
  assert.match(validateRation(withAmount({ value: 0, basis: 'fm', per: 'group', referenceAnimalCount: 60 }), feeds, groups).join(), /Pressschnitzel: Menge/);
  assert.match(validateRation(withAmount({ value: NaN, basis: 'fm', per: 'group', referenceAnimalCount: 60 }), feeds, groups).join(), /Pressschnitzel: Menge/);
  assert.match(validateRation(withAmount({ value: 840, basis: 'fm', per: 'group' }), feeds, groups).join(), /Pressschnitzel: .*Tierzahl/);
  const unknown = { ...r, items: r.items.map((i) => (i.id === 'i-ps' ? { ...i, feedId: 'weg' } : i)) };
  assert.match(validateRation(unknown, feeds, groups).join(), /Futtermittel auswählen/);
});

test('validateRation: Beladereihenfolge mit Schrittnummern', () => {
  const r = lactatingRation();
  // Ausgleichsfutter ohne Ladeschritt
  const noStep = { ...r, sequence: { ...r.sequence, steps: r.sequence.steps.filter((s) => s.id !== 's5') } };
  assert.match(validateRation(noStep, feeds, groups).join(), /Ausgleichsfutter hat keinen Ladeschritt/);
  // ungültiger Bereich in Schritt 1
  const badRange = structuredClone(r);
  badRange.sequence.steps[0].quantity = { type: 'range', minFmKg: 700, maxFmKg: 500 };
  assert.match(validateRation(badRange, feeds, groups).join(), /Schritt 1 \(Gras 2\. Schnitt\): Bereich/);
  const emptyRange = structuredClone(r);
  emptyRange.sequence.steps[0].quantity = { type: 'range', minFmKg: NaN, maxFmKg: 700 };
  assert.match(validateRation(emptyRange, feeds, groups).join(), /Schritt 1 .*Bereich/);
  // Rest an erster Stelle
  const restFirst = structuredClone(r);
  [restFirst.sequence.steps[0], restFirst.sequence.steps[2]] = [restFirst.sequence.steps[2], restFirst.sequence.steps[0]];
  assert.match(validateRation(restFirst, feeds, groups).join(), /Rest.*letzter/);
  // leere Anweisung, Zeit ohne Dauer
  const texts = structuredClone(r);
  texts.sequence.steps[5] = { kind: 'instruction', id: 's6', text: ' ' };
  texts.sequence.steps[6] = { kind: 'timer', id: 's7', label: 'Nachmischen', targetSeconds: 0 };
  const msg = validateRation(texts, feeds, groups).join();
  assert.match(msg, /Schritt 6: Anweisung/);
  assert.match(msg, /Schritt 7: Dauer/);
});

test('validateRation: Kategorie-Position mit Grenzen', () => {
  const r = heiferRation();
  const cat = /** @type {any} */ (r.items[0]);
  cat.feeds = [{ feedId: 'ecken', max: { value: 50, basis: 'dm', per: 'group', referenceAnimalCount: 30 } }, { feedId: 'ballen', max: { value: 50, basis: 'dm', per: 'group', referenceAnimalCount: 30 } }];
  assert.match(validateRation(r, feeds, groups).join(), /Höchstmengen/);
});

test('syncSequence ergänzt Ladeschritte für neue Positionen vor den Schluss-Schritten und entfernt verwaiste', () => {
  const r = lactatingRation();
  r.items.push({ kind: 'feed', id: 'i-stroh', feedId: 'stroh', amount: { value: 0.5, basis: 'fm', per: 'animal' } });
  r.items = r.items.filter((i) => i.id !== 'i-fhk');
  const synced = syncSequence(r, newId);
  assert.deepEqual(stepIds(synced), ['s1', 's3', 's4', 's5', stepIds(synced)[4], 's6', 's7']);
  const added = synced.sequence.steps[4];
  assert.deepEqual({ kind: added.kind, itemId: /** @type {any} */ (added).itemId, quantity: /** @type {any} */ (added).quantity }, { kind: 'load', itemId: 'i-stroh', quantity: { type: 'fixed' } });
  assert.deepEqual(validateRation(synced, feeds, groups), []);
  // Ohne Änderung bleibt alles gleich, das Original wird nicht verändert
  assert.deepEqual(syncSequence(lactatingRation(), newId), lactatingRation());
  assert.equal(r.sequence.steps.length, 7);
});

test('splitStep macht aus einer ganzen Position einen Bereich plus Rest', () => {
  const r = syncSequence({ ...lactatingRation(), sequence: { free: false, timing: false, steps: [] } }, newId);
  const psStep = r.sequence.steps.find((s) => s.kind === 'load' && s.itemId === 'i-ps');
  const split = splitStep(r, psStep.id, 'rest-1');
  const ps = split.sequence.steps.filter((s) => s.kind === 'load' && s.itemId === 'i-ps');
  assert.deepEqual(ps.map((s) => /** @type {any} */ (s).quantity.type), ['range', 'remainder']);
  assert.equal(ps[1].id, 'rest-1');
  // Der Rest steht direkt hinter dem aufgeteilten Schritt
  assert.equal(stepIds(split).indexOf('rest-1'), stepIds(split).indexOf(psStep.id) + 1);
  // Bereich muss noch eingegeben werden
  assert.match(validateRation(split, feeds, groups).join(), /Pressschnitzel\): Bereich/);
  assert.throws(() => splitStep(lactatingRation(), 's6', 'x'), /Ladeschritt/);
});

test('moveStep und removeStep', () => {
  const r = lactatingRation();
  assert.deepEqual(stepIds(moveStep(r, 's2', -1)), ['s2', 's1', 's3', 's4', 's5', 's6', 's7']);
  assert.deepEqual(stepIds(moveStep(r, 's1', -1)), stepIds(r)); // am Anfang bleibt er
  assert.deepEqual(stepIds(moveStep(r, 's7', 1)), stepIds(r));
  assert.deepEqual(stepIds(removeStep(r, 's6')), ['s1', 's2', 's3', 's4', 's5', 's7']);
  // Entfernt man einen Teil einer aufgeteilten Position, wird der übrige wieder zur ganzen Menge
  const merged = removeStep(r, 's3');
  assert.deepEqual(/** @type {any} */ (merged.sequence.steps.find((s) => s.id === 's1')).quantity, { type: 'fixed' });
  assert.deepEqual(validateRation(merged, feeds, groups), []);
});

test('copyRation übernimmt Positionen und Reihenfolge mit neuer ID, Name und Startdatum', () => {
  const r = { ...lactatingRation(), validTo: '2026-12-31', archived: true };
  const copy = copyRation(r, { id: 'r-neu', name: 'Laktierende ab Dezember', validFrom: '2026-12-01' });
  assert.equal(copy.id, 'r-neu');
  assert.equal(copy.name, 'Laktierende ab Dezember');
  assert.equal(copy.validFrom, '2026-12-01');
  assert.equal(copy.validTo, undefined);
  assert.equal(/** @type {any} */ (copy).archived, undefined);
  assert.deepEqual(copy.items, r.items);
  assert.deepEqual(copy.sequence, r.sequence);
  copy.items[0].amount.value = 99;
  assert.equal(r.items[0].amount.value, 3.3);
  // gleiche Zielmengen
  const t = (x) => feedingTargets(x, feeds, { animalCount: 60 }).totalFmKg;
  assert.equal(t(copyRation(lactatingRation(), { id: 'x', name: 'x', validFrom: '2026-12-01' })), t(lactatingRation()));
});

test('Jede Meldung nennt den Abschnitt der Ration, in dem man sie behebt', () => {
  const at = (r) => rationProblems(r, feeds, groups).map((p) => p.section);
  const r = lactatingRation();
  assert.deepEqual(at(r), []);
  assert.deepEqual(at({ ...r, name: ' ', validFrom: '' }), ['base', 'base']);
  assert.deepEqual([...new Set(at({ ...r, refusalAllowance: NaN, defaultIntervalHours: 0 }))], ['duration']);
  assert.deepEqual(at({ ...r, items: [], sequence: { ...r.sequence, steps: [] } }), ['items']);
  const step = structuredClone(r);
  step.sequence.steps.push({ kind: 'instruction', id: 'x', text: '' });
  assert.deepEqual(at(step), ['sequence']);
  // Mitgefütterte Gruppe ohne Menge: Hauptgruppe ist in Ordnung, also „Zusätzlich“
  const other = Object.keys(groups).find((g) => g !== r.groupId);
  assert.deepEqual(at({ ...r, coGroups: [{ groupId: other, canFeedAlone: false }] }), ['extras']);
  assert.deepEqual(at({ ...r, coGroups: [{ groupId: 'weg', dmKgPerAnimal: 1, canFeedAlone: false }] }), ['extras']);
  assert.deepEqual(rationProblems({ ...r, name: '' }, feeds, groups).map((p) => p.text), validateRation({ ...r, name: '' }, feeds, groups));
});

test('Vorlage für eine andere Gruppe: Zufütterung und Weide ziehen um, die neue Hauptgruppe wird nicht zusätzlich mitgefüttert', () => {
  const src = { ...lactatingRation(), groupId: 'a', coGroups: [{ groupId: 'b', dmKgPerAnimal: 5, canFeedAlone: false }, { groupId: 'c', dmKgPerAnimal: 6, canFeedAlone: true }],
    supplements: [{ id: 's1', groupId: 'a', feedId: 'x' }, { id: 's2', groupId: 'b', feedId: 'y' }, { id: 's3', groupId: 'c', feedId: 'z' }], pasture: [{ groupId: 'a' }, { groupId: 'b' }], virtual: true };
  const input = { id: 'neu', name: 'Neu', validFrom: '2026-12-22' };
  const r = rationFromTemplate(src, { ...input, groupId: 'b' });
  assert.equal(r.groupId, 'b');
  assert.deepEqual(r.coGroups.map((g) => g.groupId), ['c']);
  assert.deepEqual(r.supplements.map((s) => [s.id, s.groupId]), [['s1', 'b'], ['s3', 'c']]);
  assert.deepEqual(r.pasture, [{ groupId: 'b' }]);
  assert.ok(!('virtual' in r));
  assert.equal(src.supplements[0].groupId, 'a'); // Vorlage unverändert
  // Gleiche Gruppe: alles bleibt
  assert.deepEqual(rationFromTemplate(src, { ...input, groupId: 'a' }).coGroups, src.coGroups);
});

test('Abgelöste Ration: die am Start gültige der Gruppe, sie endet am Vortag', () => {
  const rations = { alt: { id: 'alt', name: 'Alt', groupId: 'g', validFrom: '2026-01-01', items: [] }, jetzt: { id: 'jetzt', name: 'Jetzt', groupId: 'g', validFrom: '2026-11-01', items: [] },
    fremd: { id: 'fremd', name: 'Fremd', groupId: 'h', validFrom: '2026-12-01', items: [], coGroups: [{ groupId: 'g' }] } };
  assert.deepEqual(replacedRation(rations, { id: 'n', groupId: 'g', validFrom: '2027-01-01' }), { name: 'Jetzt', endsOn: '2026-12-31' });
  assert.deepEqual(replacedRation(rations, { id: 'n', groupId: 'g', validFrom: '2026-11-01' }), { name: 'Jetzt', endsOn: null });
  assert.equal(replacedRation(rations, { id: 'n', groupId: 'g', validFrom: '2025-01-01' }), null);
  assert.equal(replacedRation(rations, { id: 'n', groupId: 'g', validFrom: '' }), null);
});
