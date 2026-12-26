// Neue Futtermittel aus der Tabelle: Höchstpreis, Richtwerte, Tagesmengen, Eintragen (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyNewFeed, effectiveNutrients, FOOD_LIMITS, rankNewFeeds, rationNutrition, syncSequence, tradeFeeds } from '../src/core/index.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const M = { ca: 7, p: 4.5, mg: 3, na: 3, k: 20, cl: 8, s: 3 };
const V = {
  gras: { ash: 95, cp: 135, ge: 18.6, omd: 74, me: 10.5, sidP: 80, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
  alt: { ash: 80, cp: 180, ge: 18.4, omd: 84, me: 12.4, sidP: 120, rmd: -1, fat: 35, starch: 330, sugar: 60, resistantStarch: 60, andfom: 220, passageRate: 3.5, ...M },
  mlf: { ash: 70, cp: 200, ge: 18.5, omd: 85, me: 12.8, sidP: 135, rmd: 1, fat: 38, starch: 260, sugar: 70, resistantStarch: 50, andfom: 250, passageRate: 3.5, ...M },
};
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const cow = { bodyMassKg: 650, fatPercent: 4.2, proteinPercent: 3.5, assumed: false };
const make = (dm, price) => Object.entries(dm).map(([id, dmKg]) => /** @type {any} */ ({ id, name: id, place: id === 'mlf' ? 'station' : 'mix', dmKg, eurPerKg: price[id] ?? null, parts: [{ key: id, name: id, dmKg, nutrients: eff(V[id]) }] }));
// Silage ohne Preis: Für den Höchstpreis zählt nur das ersetzte Futter
const positions = make({ gras: 14, alt: 3, mlf: 4 }, { alt: 0.35, mlf: 0.38 });
const entry = (id, name, values = {}, dmFraction = 0.88) => ({ id, name, dmFraction, values: { ...V.alt, ...values } });
const run = (entries, more = {}) => /** @type {any} */ (rankNewFeeds({ positions, replaces: 'alt', dmKg: 1, entries, cow, milkCt: 45, feeds: {}, ...more }));
const milk = (parts) => /** @type {any} */ (rationNutrition(parts, { cow, lactating: true }));

test('Gleiches Futter darf genau so viel kosten wie das ersetzte, umgerechnet auf seinen TS-Gehalt', () => {
  const r = run([entry('a', 'Gleich'), entry('b', 'Gleich feucht', {}, 0.25)]);
  for (const f of r.feeds) { near(f.milkKg, 0, 1e-9); near(f.maxEurPerKg, 0.35 * f.dmFraction, 1e-9); assert.deepEqual(f.worse, []); }
});

test('Zum Höchstpreis bleibt der IOFC gleich', () => {
  const e = entry('a', 'Reicher', { me: 13.6, omd: 90, sidP: 130 });
  const [f] = run([e]).feeds;
  const parts = [...positions.flatMap((p) => p.parts.map((q) => (p.id === 'alt' ? { ...q, dmKg: 2 } : q))), { key: 'n', name: 'n', dmKg: 1, nutrients: eff(e.values) }];
  const before = milk(positions.flatMap((p) => p.parts)).milk.kg * 0.45 - 3 * 0.35;
  near(milk(parts).milk.kg * 0.45 - 2 * 0.35 - f.maxEurPerKg / 0.88, before, 1e-9);
  assert.ok(f.milkKg > 0 && f.maxEurPerKg > 0.35 * 0.88);
  assert.equal(run([e], { milkCt: null }).feeds[0].maxEurPerKg, null);
  assert.equal(run([e], { replaces: 'gras' }).feeds[0].maxEurPerKg, null, 'Silage ohne Preis');
});

test('Reihenfolge: passende nach Wert, danach die mit verletzten Richtwerten oder zu großer Tagesmenge', () => {
  const rows = [entry('z', 'Zucker', { sugar: 900, starch: 0, me: 14 }), entry('m', 'Mager', { me: 10, omd: 68 }), entry('g', 'Gut', { me: 13.5, omd: 90 }), entry('w', 'Weizen', { me: 13.9, omd: 91 })];
  const r = run(rows, { dmKg: 3, daily: [{ .../** @type {any} */ (FOOD_LIMITS.find((l) => l.id === 'wheat')), maxFmKg: 3 }] });
  assert.deepEqual(r.feeds.slice(0, 2).map((f) => f.name), ['Gut', 'Mager']);
  const by = Object.fromEntries(r.feeds.map((f) => [f.name, f]));
  assert.ok(by.Zucker.worse.some((h) => h.key === 'sugar'));
  assert.equal(by.Weizen.over, 'Weizen');
  assert.equal(by.Gut.over, undefined);
});

test('Menge höchstens so groß wie das ersetzte Futter; ohne Nährstoffe wird gefragt', () => {
  assert.equal(run([entry('a', 'A')], { dmKg: 9 }).dmKg, 3);
  assert.equal(run([], { replaces: 'mlf' }).status, 'none', 'Futter an der Station');
  const blind = positions.map((p) => (p.id === 'gras' ? { ...p, parts: [{ ...p.parts[0], nutrients: undefined }] } : p));
  assert.deepEqual(run([entry('a', 'A')], { positions: blind }), { status: 'nutrients', names: ['gras'] });
});

test('Handelsfutter: ohne Grobfutter, Harnstoff, Öl, Lücken und Spielarten der Stabilität', () => {
  const list = [entry('1', 'Gerste'), entry('2', 'Biertreber', { passageRate: 2.9 }, 0.25), entry('3', 'Heu', { passageRate: 2.6 }), entry('4', 'Futterharnstoff', { cp: 2800 }), entry('5', 'Rapsöl', { fat: 999 }),
    entry('6', 'Kartoffelprotein', { sidP: undefined }), entry('7', 'Rapsextraktionsschrot unbehandelt, hoch pansenstabil'), entry('8', 'Rapsextraktionsschrot, gezielt therm. beh., sehr stabil'), entry('10', 'Glycerin', { cp: 0 }), entry('11', 'Sojaschrot, höhere Pansenstabilität'), entry('9', 'Sojaschrot, gezielt behandelt, pansenstabil')];
  assert.deepEqual(tradeFeeds(list).map((e) => e.id), ['1', '2', '9']);
});

test('Eintragen: altes Futter kleiner, neues dahinter mit Ladeschritt; ganz ersetzt entfällt es', () => {
  const ration = { items: [{ id: 'a', kind: 'feed', feedId: 'alt', amount: { value: 200, basis: 'fm', per: 'group', referenceAnimalCount: 60 } }, { id: 'g', kind: 'feed', feedId: 'gras', amount: { value: 14, basis: 'dm', per: 'animal' } }],
    sequence: { steps: [{ kind: 'load', id: 's1', itemId: 'a', quantity: { type: 'fixed' } }, { kind: 'load', id: 's2', itemId: 'g', quantity: { type: 'fixed' } }] } };
  let n = 0;
  const part = syncSequence(applyNewFeed(ration, 'alt', 1, 3, { id: 'neu', dmFraction: 0.88 }, 'x'), () => `n${++n}`);
  assert.deepEqual(part.items.map((i) => [i.feedId, i.amount.value]), [['alt', 133], ['neu', 1.14], ['gras', 14]]);
  assert.deepEqual(part.sequence.steps.map((s) => s.itemId), ['a', 'g', 'x']);
  const all = syncSequence(applyNewFeed(ration, 'alt', 3, 3, { id: 'neu', dmFraction: 0.88 }, 'x'), () => `n${++n}`);
  assert.deepEqual(all.items.map((i) => i.feedId), ['neu', 'gras']);
  assert.deepEqual(all.sequence.steps.map((s) => s.itemId), ['g', 'x']);
});
