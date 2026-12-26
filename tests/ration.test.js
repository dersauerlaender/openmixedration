import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeItemUnit, entryAnimalCount, withEntryAnimals, fmToDm, dmToFm, percentToFraction, amountToDmPerAnimal, feedingTargets, inLoadOrder, rationPerAnimal, validateCategoryItem } from '../src/core/index.js';
import { feeds, lactatingRation, heiferGrassItem } from './fixtures.js';

const close = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

test('FM ↔ TM über den TS-Gehalt', () => {
  close(fmToDm(1000, 0.285), 285);
  close(dmToFm(285, 0.285), 1000);
  close(percentToFraction(28.5), 0.285);
  assert.throws(() => fmToDm(100, 0));
  assert.throws(() => fmToDm(100, 1.2));
  assert.throws(() => percentToFraction(-5));
});

test('Mengenangaben werden auf kg TM pro Tier umgerechnet', () => {
  close(amountToDmPerAnimal({ value: 22, basis: 'dm', per: 'animal' }, 0.3), 22);
  close(amountToDmPerAnimal({ value: 100, basis: 'fm', per: 'animal' }, 0.3), 30);
  close(amountToDmPerAnimal({ value: 600, basis: 'dm', per: 'group', referenceAnimalCount: 60 }, 0.3), 10);
  close(amountToDmPerAnimal({ value: 3000, basis: 'fm', per: 'group', referenceAnimalCount: 60 }, 0.3), 15);
  assert.throws(() => amountToDmPerAnimal({ value: 600, basis: 'dm', per: 'group' }, 0.3));
  assert.throws(() => amountToDmPerAnimal({ value: -1, basis: 'dm', per: 'animal' }, 0.3));
});

test('Referenz-Testfall: Soll der Fütterung vom 09.10.26 (60 Tiere, 6 % Restfutter)', () => {
  const t = feedingTargets(lactatingRation(), feeds, { animalCount: 60 });
  close(t.factor, 63.6);
  const fm = Object.fromEntries(t.items.map((i) => [i.itemId, i.fmKg]));
  close(fm['i-fhk'], 3.3 * 1.06);
  close(fm['i-gras'], 2358 * 1.06);
  close(fm['i-ps'], 840 * 1.06);
  close(fm['i-af'], 218 * 1.06);
  // Summe der Einzelwerte 3419,3 kg (die alte App zeigte gerundet 3420) × 1,06
  close(t.totalFmKg, 3419.3 * 1.06, 1e-6);
  // TM über den TS-Gehalt, FM unabhängig von den angenommenen TS-Werten
  close(t.items[1].dmKg, 2358 * 1.06 * 0.285, 1e-6);
});

test('Das FM-Soll hängt nicht von den angenommenen TS-Gehalten ab', () => {
  const other = { ...feeds, ps: { ...feeds.ps, dmFraction: 0.3 }, af: { ...feeds.af, dmFraction: 0.85 } };
  const a = feedingTargets(lactatingRation(), feeds, { animalCount: 60 });
  const b = feedingTargets(lactatingRation(), other, { animalCount: 60 });
  close(a.totalFmKg, b.totalFmKg, 1e-6);
});

test('Ration pro Gruppe für 60 Tiere ergibt bei 50 Tieren 5/6 der Menge', () => {
  const r60 = feedingTargets(lactatingRation(), feeds, { animalCount: 60, refusalAllowance: 0 });
  const r50 = feedingTargets(lactatingRation(), feeds, { animalCount: 50, refusalAllowance: 0 });
  close(r50.totalFmKg / r60.totalFmKg, 5 / 6);
  close(r60.totalFmKg, 3419.3, 1e-6);
});

test('Fütterung für x Stunden: Menge linear zu 24 Stunden', () => {
  const day = feedingTargets(lactatingRation(), feeds, { animalCount: 60 });
  const explicit24 = feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 24 });
  close(explicit24.totalFmKg, day.totalFmKg, 1e-9);
  // Samstag für 25 Stunden, Sonntag für 23: zusammen genau zwei Tagesrationen
  const sat = feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 25 });
  const sun = feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 23 });
  close(sat.totalFmKg, (day.totalFmKg * 25) / 24, 1e-9);
  close(sat.totalFmKg + sun.totalFmKg, 2 * day.totalFmKg, 1e-9);
  // 36 und 48 Stunden
  close(feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 36 }).totalFmKg, day.totalFmKg * 1.5, 1e-9);
  close(feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 48 }).totalFmKg, day.totalFmKg * 2, 1e-9);
});

test('Ohne Angabe gilt der Standardabstand der Ration', () => {
  const ration = { ...lactatingRation(), defaultIntervalHours: 12 };
  const half = feedingTargets(ration, feeds, { animalCount: 60 });
  const day = feedingTargets(lactatingRation(), feeds, { animalCount: 60 });
  close(half.totalFmKg, day.totalFmKg / 2, 1e-9);
  assert.equal(half.hours, 12);
});

test('Ungültige Stundenzahl wird abgelehnt', () => {
  assert.throws(() => feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: 0 }));
  assert.throws(() => feedingTargets(lactatingRation(), feeds, { animalCount: 60, hours: -5 }));
});

test('Frischhaltekonzentrat je 1000 kg FM Mischung', () => {
  const ration = lactatingRation();
  ration.items[0] = { kind: 'feed', id: 'i-fhk', feedId: 'fhk', amount: { value: 1, basis: 'fm', per: 'mix1000' } };
  const perAnimal = rationPerAnimal(ration, feeds);
  const others = (2358 + 840 + 218) / 60;
  close(perAnimal[0].fmKg, others / 1000);
});

test('Kategorie-Position Aufzuchtrinder ist gültig', () => {
  const r = validateCategoryItem(heiferGrassItem(), feeds);
  assert.equal(r.valid, true, r.errors.join('; '));
  close(r.targetDmKg, 20);
  close(r.minDmKg, 200 / 30);
  assert.equal(r.maxDmKg, Infinity);
});

test('Kategorie-Position mit 650 kg TM Mindestmenge ist ungültig', () => {
  const r = validateCategoryItem(heiferGrassItem({ min3: 650 }), feeds);
  assert.equal(r.valid, false);
  assert.match(r.errors.join(' '), /Mindestmengen/);
});

test('Kategorie-Position, deren Höchstmengen das Ziel nicht erreichen, ist ungültig', () => {
  const item = heiferGrassItem({ max5: 250 });
  item.feeds[1].max = { value: 200, basis: 'dm', per: 'group', referenceAnimalCount: 30 };
  const r = validateCategoryItem(item, feeds);
  assert.equal(r.valid, false);
  assert.match(r.errors.join(' '), /Höchstmengen/);
});

test('Mindest- und Höchstmengen dürfen in FM angegeben sein', () => {
  const item = heiferGrassItem();
  // 200 kg TM aus dem 3. Schnitt mit 38 % TS = 526,3 kg FM
  item.feeds[1].min = { value: 200 / 0.38, basis: 'fm', per: 'group', referenceAnimalCount: 30 };
  const r = validateCategoryItem(item, feeds);
  close(r.minDmKg, 200 / 30, 1e-9);
});

const U = { fmGroup: { basis: 'fm', per: 'group' }, dmGroup: { basis: 'dm', per: 'group' }, fmAnimal: { basis: 'fm', per: 'animal' }, dmAnimal: { basis: 'dm', per: 'animal' }, fmMix: { basis: 'fm', per: 'mix1000' } };
const dmList = (r) => rationPerAnimal(r, feeds).map((x) => x.dmKg);
const sameRation = (a, b) => dmList(a).forEach((x, i) => close(x, dmList(b)[i], 1e-7));

test('Bezug wechseln: Wert wird umgerechnet, die Ration bleibt gleich', () => {
  const r = lactatingRation();
  const i = r.items.findIndex((x) => x.feedId === 'ps');
  assert.deepEqual([r.items[i].amount.value, r.items[i].amount.referenceAnimalCount], [840, 60]);
  const animal = changeItemUnit(r, i, U.fmAnimal, feeds, 60);
  assert.deepEqual(animal.items[i].amount, { value: 14, ...U.fmAnimal }); // 840 ÷ 60, ohne Tierzahl
  const dm = changeItemUnit(r, i, U.dmAnimal, feeds, 60);
  close(dm.items[i].amount.value, 14 * feeds.ps.dmFraction);
  const dmGroup = changeItemUnit(dm, i, U.dmGroup, feeds, 50); // zurück auf Gruppe, andere Tierzahl
  close(dmGroup.items[i].amount.value, 14 * feeds.ps.dmFraction * 50);
  assert.equal(dmGroup.items[i].amount.referenceAnimalCount, 50);
  for (const x of [animal, dm, dmGroup]) sameRation(x, r);
  // Reihum durch alle Bezüge und zurück: wieder genau 840
  const round = [U.dmGroup, U.fmMix, U.dmAnimal, U.fmAnimal, U.fmGroup].reduce((x, u) => changeItemUnit(x, i, u, feeds, 60), r);
  assert.equal(round.items[i].amount.value, 840);
  assert.equal(r.items[i].amount.per, 'group'); // Eingabe unverändert
});

test('Bezug wechseln: andere Positionen je 1000 kg Mischung behalten ihre Menge', () => {
  const r = lactatingRation();
  const one = changeItemUnit(r, 0, U.fmMix, feeds, 60);
  const two = changeItemUnit(one, 1, U.fmMix, feeds, 60);
  sameRation(one, r);
  sameRation(two, r);
  sameRation(changeItemUnit(two, 1, U.fmGroup, feeds, 60), r);
});

test('Bezug wechseln ohne Menge oder Futtermittel: nichts erfinden', () => {
  const r = { ...lactatingRation(), items: [
    { kind: 'feed', id: 'a', feedId: 'ps', amount: { value: NaN, ...U.fmGroup, referenceAnimalCount: 60 } },
    { kind: 'feed', id: 'b', feedId: '', amount: { value: 120, ...U.fmGroup, referenceAnimalCount: 60 } },
  ] };
  assert.ok(Number.isNaN(changeItemUnit(r, 0, U.dmAnimal, feeds, 60).items[0].amount.value));
  assert.equal(changeItemUnit(r, 1, U.fmAnimal, feeds, 60).items[1].amount.value, 2); // geht ohne TS-Gehalt
  assert.equal(changeItemUnit(r, 1, U.dmGroup, feeds, 60).items[1].amount.value, 120); // braucht den TS-Gehalt: bleibt stehen
  assert.equal(changeItemUnit(r, 1, U.fmMix, feeds, 60).items[1].amount.value, 120); // keine übrige Mischung
});

test('Kategorie-Position: Ziel und Grenzen werden mit umgerechnet', () => {
  const item = structuredClone(heiferGrassItem());
  item.feeds[0].max = { ...item.target, value: item.target.value / 2 };
  const r = { ...lactatingRation(), items: [item] };
  const before = validateCategoryItem(item, feeds);
  const other = item.target.basis === 'dm' ? U.fmAnimal : U.dmAnimal;
  const next = changeItemUnit(r, 0, other, feeds, 30).items[0];
  assert.equal(next.target.per, 'animal');
  assert.equal(next.feeds[0].max.per, 'animal');
  const after = validateCategoryItem(next, feeds);
  close(after.targetDmKg, before.targetDmKg, 1e-7);
  if (Number.isFinite(before.maxDmKg)) close(after.maxDmKg, before.maxDmKg, 1e-7);
});

test('Tierzahl zum Umrechnen: Gruppen-Mengen folgen, die Ration bleibt gleich', () => {
  const r = changeItemUnit(lactatingRation(), 0, U.dmAnimal, feeds, 60);
  assert.equal(entryAnimalCount(r, 99), 60);
  const r57 = withEntryAnimals(r, 57);
  const i = r.items.findIndex((x) => x.feedId === 'ps');
  assert.equal(r57.items[i].amount.value, 798);
  assert.equal(entryAnimalCount(r57, 99), 57);
  assert.deepEqual(r57.items[0], r.items[0]); // je Tier bleibt stehen
  sameRation(r57, r);
  // Zwischenstände beim Tippen („5“, dann „57“, dann zurück) hinterlassen keinen Rest
  assert.equal(withEntryAnimals(withEntryAnimals(withEntryAnimals(r, 5), 57), 60).items[i].amount.value, 840);
  assert.equal(entryAnimalCount({ ...r, items: [] }, 12), 12);
});

test('Positionen in Beladereihenfolge: aufgeteiltes Futter beim ersten Schritt, ohne Ladeschritt am Ende', () => {
  const load = (/** @type {string} */ itemId) => ({ kind: 'load', id: `s-${itemId}`, itemId });
  const rows = ['gras', 'mais', 'extra', 'stroh'].map((itemId) => ({ itemId }));
  const ids = (/** @type {any} */ r) => inLoadOrder(r, rows).map((x) => x.itemId);
  assert.deepEqual(ids({ sequence: { steps: [load('stroh'), { kind: 'timer', id: 't' }, load('mais'), load('gras'), load('mais')] } }), ['stroh', 'mais', 'gras', 'extra']);
  assert.deepEqual(ids({}), ['gras', 'mais', 'extra', 'stroh']);
  assert.deepEqual(rows.map((x) => x.itemId), ['gras', 'mais', 'extra', 'stroh'], 'Eingabe bleibt unverändert');
});
