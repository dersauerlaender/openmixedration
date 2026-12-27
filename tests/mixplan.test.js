// Mischfutter-Empfehlung: Rezept aus erlaubten Bestandteilen, Anteile, Krümel, Rundung, Richtwerte (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMix, DEFAULT_GUIDE, effectiveNutrients, FOOD_LIMITS, healthEffect, healthIndex, limitedFmKg, MIN_COMPONENT_PERCENT, MINERAL_ENTRIES, planMix, planningPrices, rationHints, rationNutrition, roundShares, usualMaxPercent } from '../src/core/index.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const M = { ca: 7, p: 4.5, mg: 3, na: 2, k: 20, cl: 8, s: 3, cu: 8, zn: 40, mn: 60, se: 0.05 };
const V = {
  gras: { ash: 95, cp: 135, ge: 18.6, omd: 74, me: 10.5, sidP: 80, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
  schnitzel: { ash: 70, cp: 90, ge: 17.2, omd: 86, me: 12.2, sidP: 105, rmd: -7, fat: 8, starch: 0, sugar: 60, resistantStarch: 0, andfom: 420, passageRate: 2.9, ...M },
  alt: { ash: 80, cp: 200, ge: 18.4, omd: 84, me: 12.4, sidP: 120, rmd: 1, fat: 35, starch: 330, sugar: 60, resistantStarch: 60, andfom: 220, passageRate: 3.5, ...M, na: 6 },
  mlf: { ash: 70, cp: 215, ge: 18.5, omd: 85, me: 12.8, sidP: 135, rmd: 3, fat: 38, starch: 260, sugar: 70, resistantStarch: 50, andfom: 250, passageRate: 3.5, ...M },
  korn: { ash: 20, cp: 100, ge: 18.6, omd: 88, me: 13.6, sidP: 100, rmd: -8, fat: 40, starch: 680, sugar: 20, resistantStarch: 200, andfom: 120, passageRate: 3.5, ca: 0.4, p: 3.3, mg: 1.4, na: 0.2, k: 5, cl: 0.8, s: 1.4 },
  schrot: { ash: 70, cp: 360, ge: 19.2, omd: 82, me: 12.1, sidP: 155, rmd: 24, fat: 30, starch: 50, sugar: 70, resistantStarch: 0, andfom: 270, passageRate: 3.5, ca: 6, p: 9, mg: 4.5, na: 0.6, k: 16, cl: 1, s: 5 },
};
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const cow = { bodyMassKg: 650, fatPercent: 4.2, proteinPercent: 3.5, assumed: false };
const base = { gras: 11.3, schnitzel: 3.2, alt: 3.2, mlf: 4 };
const PRICE = { gras: 0.16, schnitzel: 0.19, alt: 0.36, mlf: 0.38 };
const positions = Object.entries(base).map(([id, dmKg]) => /** @type {any} */ ({ id, name: id, place: id === 'mlf' ? 'station' : 'mix', dmKg, eurPerKg: PRICE[id], parts: [{ key: id, name: id, dmKg, nutrients: eff(V[id]) }] }));
const korn = { id: 'korn', name: 'Korn', dmFraction: 0.88, eurPerKg: 0.19, nutrients: eff(V.korn) };
const schrot = { id: 'schrot', name: 'Schrot', dmFraction: 0.9, eurPerKg: 0.29, nutrients: eff(V.schrot) };
const salz = { id: '@NaCl', name: 'Salz', dmFraction: 1, eurPerKg: 0.15, maxPercent: 3, nutrients: eff(MINERAL_ENTRIES[1].values) };
const run = (components, more = {}) => /** @type {any} */ (planMix({ positions, replaces: ['alt'], cow, milkCt: 45, goal: 'iofc', feeds: {}, mixes: [{ id: 'm', name: 'Mischfutter', components }], ...more }));
const share = (r, id, m = 0) => r.recipes[m].components.find((c) => c.id === id)?.percent ?? 0;
const total = (r, m = 0) => r.recipes[m].components.reduce((s, c) => s + c.percent, 0);
/** Ganze Ration mit einem Rezept, unabhängig vom Planer gerechnet; Anteile in % der FM */
function ration(recipe) {
  const list = [korn, schrot, salz];
  const dm = list.map((c) => (recipe[c.id] ?? 0) * c.dmFraction);
  const sum = dm.reduce((s, x) => s + x, 0);
  const parts = [...positions.filter((p) => p.id !== 'alt').flatMap((p) => p.parts), ...list.map((c, i) => ({ key: c.id, name: c.name, dmKg: (dm[i] / sum) * 3.2, nutrients: c.nutrients }))];
  const r = /** @type {any} */ (rationNutrition(parts, { cow, lactating: true }));
  const fm = list.map((c, i) => ((dm[i] / sum) * 3.2) / c.dmFraction);
  const cost = positions.filter((p) => p.id !== 'alt').reduce((s, p) => s + p.dmKg * p.eurPerKg, 0) + fm.reduce((s, x, i) => s + x * list[i].eurPerKg, 0);
  return { r, iofc: r.milk.kg * 0.45 - cost };
}

test('Rezept: so gut wie das beste Raster, Summe 100, gleiche Futtermenge, Bewertung stimmt', () => {
  const p = run([korn, schrot, salz]);
  assert.equal(p.status, 'ok');
  near(total(p), 100);
  near(p.recipes[0].dmKg, 3.2);
  let best = -Infinity;
  const before = new Set(p.before.hints.map((h) => h.key));
  for (let k = 0; k <= 100; k += 1) for (let s = 0; s <= 3; s += 0.25) {
    if (k + s > 100) continue;
    const x = ration({ korn: k, schrot: 100 - k - s, '@NaCl': s });
    // Der Gesundheitsindex darf höchstens 3 Punkte sinken
    if (!rationHints(x.r).some((h) => !before.has(h.key)) && Number(healthEffect(healthIndex(x.r), p.before.health)?.change) >= -3) best = Math.max(best, x.iofc);
  }
  const own = ration(Object.fromEntries(p.recipes[0].components.map((c) => [c.id, c.percent])));
  near(p.now.milkKg, own.r.milk.kg, 1e-9);
  near(p.now.iofcEur, own.iofc, 1e-9);
  assert.ok(own.iofc >= best - 0.01, `${own.iofc} gegen Raster ${best}`);
  assert.deepEqual([p.worse, p.unhealthy], [[], false]);
  // Strenger eingestellt kostet es Geld, dafür bleibt der Index höher
  const strict = run([korn, schrot, salz], { cow: { ...cow, guide: { ...DEFAULT_GUIDE, health: { maxLoss: 0 } } } });
  assert.equal(strict.status, 'ok');
  assert.ok(Number(healthEffect(strict.now.health, strict.before.health)?.change) >= -0.5);
  assert.ok(strict.now.iofcEur < p.now.iofcEur && Number(healthEffect(p.now.health, p.before.health)?.change) < -0.5);
});

test('Hält kein Rezept die Grenze beim Gesundheitsindex, wird das gesagt', () => {
  const r = run([{ ...korn, minPercent: 90 }, schrot], { cow: { ...cow, guide: { ...DEFAULT_GUIDE, health: { maxLoss: 0 } } } });
  assert.deepEqual([r.status, r.unhealthy], ['short', true]);
});

test('Höchst- und Mindestanteil gelten für die FM, Aufschlag nur im Preis', () => {
  const free = run([korn, schrot, salz]);
  const capped = run([{ ...korn, maxPercent: share(free, 'korn') - 10 }, schrot, salz]);
  near(share(capped, 'korn'), share(free, 'korn') - 10, 1e-9);
  assert.ok(capped.binding.some((b) => b.type === 'share' && b.name === 'Korn' && b.kind === 'high'));
  assert.ok(share(run([korn, schrot, { ...salz, minPercent: 2 }]), '@NaCl') >= 2);
  const dear = run([korn, schrot, salz], { mixes: [{ id: 'm', name: 'M', surchargeEurPerKg: 0.05, components: [korn, schrot, salz] }] });
  assert.deepEqual(dear.recipes[0].components, free.recipes[0].components);
  near(dear.recipes[0].eurPerKg, free.recipes[0].eurPerKg + 0.05);
  assert.equal(run([{ ...korn, maxPercent: 40 }, { ...schrot, maxPercent: 40 }]).status, 'none', 'zusammen höchstens 80 %');
});

test('Krümel fallen weg, Mineralisches darf klein sein', () => {
  const free = run([korn, schrot, salz]);
  // Zweites Korn, das nur einen winzigen Platz ausfüllt
  const limit = share(free, 'korn');
  const p = run([{ ...korn, maxPercent: limit - 1.5 }, { ...korn, id: 'korn2', name: 'Korn 2', eurPerKg: 0.2 }, schrot, salz]);
  assert.equal(p.status, 'ok');
  for (const c of p.recipes[0].components) assert.ok(c.id === '@NaCl' || c.percent >= MIN_COMPONENT_PERCENT, `${c.name} ${c.percent}`);
  near(total(p), 100);
  // Ohne den Krümel geht es nicht: dann mit mindestens 3 %
  const forced = run([{ ...korn, maxPercent: 50 }, { ...schrot, maxPercent: 49 }, { ...korn, id: 'korn2', name: 'Korn 2', eurPerKg: 0.9 }]);
  assert.ok(share(forced, 'korn2') >= MIN_COMPONENT_PERCENT);
});

test('Geht es nicht auf, kommt das beste Rezept mit dem, was fehlt', () => {
  const poor = positions.map((p) => (p.id === 'alt' ? p : { ...p, parts: p.parts.map((q) => ({ ...q, nutrients: eff({ ...V[p.id], na: 1 }) })) }));
  const p = run([korn, schrot], { positions: poor });
  assert.equal(p.status, 'short');
  assert.ok(p.worse.some((h) => h.key === 'na' && h.kind === 'low'));
  near(total(p), 100);
  assert.ok(!run([korn, schrot, salz], { positions: poor }).worse.some((h) => h.key === 'na'));
});

test('Eigene Höchstmenge zählt das Futter in der übrigen Ration mit', () => {
  const p = run([korn, { ...schrot, feedId: 'mlf' }, salz], { goal: 'milk', limits: { mlf: { unit: 'dm', max: 4.3 } }, feeds: { mlf: { name: 'mlf', dmFraction: 0.88 } } });
  const r = p.recipes[0];
  // Aus den gerundeten Anteilen: ein halbes Prozent Spielraum
  assert.ok((share(p, 'schrot') / 100) * r.fmKg * 0.9 <= 0.3 + 0.02);
});

test('Andere Menge geht anteilig vom übrigen Trogfutter ab', () => {
  const p = run([korn, schrot, salz], { dmKg: 4 });
  near(p.recipes[0].dmKg, 4);
  assert.ok(p.now.milkKg > run([korn, schrot, salz]).now.milkKg);
  assert.equal(run([korn], { dmKg: 40 }).status, 'none');
  assert.equal(run([korn, schrot, salz], { replaces: [] }).status, 'none', 'ohne Menge');
});

test('Zwei Mischungen teilen sich die Menge, jede mit eigener Summe', () => {
  const p = run([], { mixes: [{ id: 'e', name: 'Energie', components: [korn] }, { id: 'p', name: 'Eiweiß', components: [schrot, { ...salz, maxPercent: 10 }] }] });
  assert.deepEqual(p.recipes.map((r) => r.id), ['e', 'p']);
  near(p.recipes[0].dmKg + p.recipes[1].dmKg, 3.2);
  near(total(p, 0), 100);
  near(total(p, 1), 100);
  // Ohne Grenzen je Mischung ist es dieselbe Ration wie mit einer
  near(p.now.milkKg, run([korn, schrot, salz]).now.milkKg, 0.05);
});

test('Fehlende Angaben werden genannt', () => {
  assert.deepEqual(run([korn, { ...schrot, nutrients: undefined }]), { status: 'nutrients', names: ['Schrot'] });
  assert.deepEqual(run([{ ...korn, eurPerKg: null }, schrot]), { status: 'price', names: ['Korn'] });
  assert.deepEqual(run([korn, schrot], { milkCt: null }), { status: 'milkPrice' });
  const p = run([{ ...korn, eurPerKg: null }, schrot, salz], { goal: 'milk' });
  assert.equal(p.recipes[0].eurPerKg, null);
  assert.equal(p.now.iofcEur, null);
  assert.equal(run([]).status, 'none');
});

test('Runden: Rest an den größten mit Platz, Mineralisches aufwärts', () => {
  const row = (exact, more = {}) => ({ exact, min: 0, max: 100, digits: 0, up: false, ...more });
  assert.deepEqual(roundShares([row(60.4), row(38.37), row(1.23, { digits: 1, up: true })]), [60.7, 38, 1.3]);
  assert.deepEqual(roundShares([row(40, { max: 40 }), row(58.63), row(1.37, { digits: 1, up: true })]), [40, 58.6, 1.4]);
});

test('Übliche Mengen: Zuordnung nach dem Namen in der Tabelle, Silage und Nebenprodukte zählen nicht als Getreide', () => {
  assert.deepEqual(['Körnermais', 'Gerste', 'Weizenkleie, stärkereich', 'Rapsextraktionsschrot unbehandelt', 'Maissilage, Sorte', 'GPS, Weizen'].map((n) => usualMaxPercent(n)), [50, 40, 20, undefined, undefined, undefined]);
  const ids = (n) => FOOD_LIMITS.filter((l) => l.re.test(n)).map((l) => l.id);
  assert.deepEqual(ids('Mais'), ['maize', 'grain']);
  assert.deepEqual(ids('Rapsextraktionsschrotfutter, geschützt'), ['rapeseedMeal']);
  assert.deepEqual(ids('Maiskleberfutter'), ['glutenFeed']);
  assert.deepEqual(ids('Weizenkleberfutter'), ['wheatGluten']);
});

test('Tagesmenge zählt Bestandteile anderer Mischfutter der Ration mit', () => {
  // Roboterfutter: 4 kg TM bei 80 % TS = 5 kg FM, davon 60 % Raps = 3 kg
  const nutrients = effectiveNutrients(undefined, [{ id: 'l', analysis: /** @type {any} */ ({ feedId: 'mlf', source: 'label', date: '2026-12-01', dmFraction: 0.8, values: V.mlf, components: [{ percent: 60, name: 'Rapsschrot' }, { percent: 40, name: 'Mais' }] }) }]);
  const pos = positions.map((p) => (p.id === 'mlf' ? { ...p, parts: [{ ...p.parts[0], nutrients }] } : p));
  const feeds = { mlf: { name: 'mlf', dmFraction: 0.8 } };
  const raps = FOOD_LIMITS.find((l) => l.id === 'rapeseedMeal');
  near(limitedFmKg(/** @type {any} */ (raps), pos[3].parts, feeds), 3);
  const mix = [{ ...korn, name: 'Kornersatz' }, { ...schrot, name: 'Rapsextraktionsschrot', minPercent: 0 }, salz];
  const free = run(mix, { positions: pos, feeds, goal: 'milk' });
  const daily = run(mix, { positions: pos, feeds, goal: 'milk', daily: [{ ...raps, maxFmKg: 3.2 }] });
  assert.ok((share(free, 'schrot') / 100) * free.recipes[0].fmKg > 0.3, 'ohne Grenze mehr');
  assert.ok((share(daily, 'schrot') / 100) * daily.recipes[0].fmKg <= 0.2 + 0.02);
  assert.ok(daily.binding.some((b) => b.type === 'daily' && /Raps/.test(b.name)));
});

test('Eintragen: gleiche TM an der Stelle des alten Futters, weitere ersetzte Positionen und ihre Schritte entfallen', () => {
  const load = (itemId) => ({ kind: 'load', id: `s${itemId}`, itemId, quantity: { type: 'fixed', ...(itemId === 'b' ? { fmKg: 100 } : {}) } });
  const ration = { items: [{ id: 'a', kind: 'feed', feedId: 'gras', amount: { value: 11, basis: 'dm', per: 'animal' } }, { id: 'b', kind: 'feed', feedId: 'alt', amount: { value: 200, basis: 'fm', per: 'group', referenceAnimalCount: 60 } },
    { id: 'c', kind: 'feed', feedId: 'korn', amount: { value: 1, basis: 'dm', per: 'animal' } }], sequence: { steps: [load('a'), load('b'), load('c')] } };
  const feeds = { gras: { dmFraction: 0.35 }, alt: { dmFraction: 0.9 }, korn: { dmFraction: 0.88 } };
  const next = applyMix(ration, ['alt', 'korn'], { id: 'neu', dmFraction: 0.88 }, feeds, [{ id: 'alt', dmKg: 3 }, { id: 'korn', dmKg: 1 }]);
  assert.deepEqual(next.items.map((i) => i.feedId), ['gras', 'neu']);
  // 200 kg × 0,9 = 180 kg TM (3 kg je Tier) → 4 kg je Tier = 240 kg TM = 272,7 kg FM
  assert.deepEqual(next.items[1].amount, { value: 273, basis: 'fm', per: 'group', referenceAnimalCount: 60 });
  assert.deepEqual(next.sequence.steps.map((s) => s.itemId), ['a', 'b']);
  near(next.sequence.steps[1].quantity.fmKg, 100 * (4 / 3) * (0.9 / 0.88));
  assert.equal(ration.items.length, 3, 'Eingabe bleibt');
});

test('Geplanter Preis gilt, bis eine Charge einen Preis hat', () => {
  const feeds = { neu: { id: 'neu', dmFraction: 0.88, planPricePerTDm: 300 } };
  assert.equal(planningPrices({ batches: {} }, feeds).neu, 300);
  assert.equal(planningPrices({ batches: { b: { id: 'b', feedId: 'neu', storedAt: '2026-12-01', pricePerTDm: 320 } } }, feeds).neu, 320);
});

test('Mineralisches ist kein Füllstoff: nur so viel, wie der Bedarf höchstens verlangt', () => {
  const kalk = { id: '@CaCO3', name: 'Futterkalk', dmFraction: 1, eurPerKg: 0.05, nutrients: eff(MINERAL_ENTRIES[0].values) };
  // Kalzium reicht aus dem übrigen Futter, Korn und Schrot füllen die Mischung nicht: früher kamen 20 % Kalk hinein
  const p = run([{ ...korn, maxPercent: 40 }, { ...schrot, maxPercent: 40 }, kalk]);
  assert.equal(p.status, 'none');
  // Überschuss im Pansen begrenzt den Schrot, Korn ist gedeckelt: lieber ein gemeldeter Richtwert als Kalk
  const capped = run([{ ...korn, maxPercent: 50 }, schrot, kalk]);
  assert.equal(share(capped, '@CaCO3'), 0);
  // Mit Mindestanteil kommt er trotzdem hinein, und bei Mangel, so viel wie nötig
  assert.ok(share(run([korn, schrot, { ...kalk, minPercent: 1 }]), '@CaCO3') >= 1);
  const poor = positions.map((q) => (q.id === 'alt' ? q : { ...q, parts: q.parts.map((x) => ({ ...x, nutrients: eff({ ...V[q.id], ca: 5 }) })) }));
  const needed = run([korn, schrot, kalk], { positions: poor });
  assert.equal(needed.status, 'ok');
  assert.ok(share(needed, '@CaCO3') > 0 && share(needed, '@CaCO3') < 3, `${share(needed, '@CaCO3')}`);
});
