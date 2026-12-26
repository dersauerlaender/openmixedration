// Vergleich zweier Rationen (erfundene Werte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRations, effectiveNutrients, rationResult } from '../src/core/index.js';
import { renderRationCompare } from '../src/app/ration-compare.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const gras = eff({ ash: 100, cp: 150, ge: 18.5, omd: 74, me: 10.6, sidP: 85, rmd: 2, sugar: 60 });
const kraft = eff({ ash: 60, cp: 200, ge: 18.6, omd: 86, me: 13, sidP: 130, rmd: 2, sugar: 140 });
const cow = { bodyMassKg: 650, fatPercent: 4, proteinPercent: 3.4, assumed: false };
const result = (g, k, more = {}) => /** @type {any} */ (rationResult({ parts: [{ key: 'g', name: 'Gras <b>', dmKg: g, nutrients: gras }, ...(k ? [{ key: 'k', name: 'Kraft', dmKg: k, nutrients: kraft }] : [])],
  costs: [{ key: 'g', name: 'Gras', dmKg: g, eur: g * 0.2 }, ...(k ? [{ key: 'k', name: 'Kraft', dmKg: k, eur: k * 0.4 }] : [])], cow, lactating: true, milkCt: 45, ...more }));

test('IOFC aus geschätzter Milch, Preis und Kosten; fehlende Preise bleiben offen', () => {
  const a = result(16, 5);
  near(a.eur, 16 * 0.2 + 5 * 0.4);
  near(a.iofcEur, a.milkKg * 0.45 - a.eur);
  assert.equal(result(16, 5, { milkCt: null }).iofcEur, null);
  // Futter ohne Preis: stört den Unterschied nur, wenn sich seine Menge ändert
  const open = (g, dmKg) => result(g, 5, { costs: [{ key: 'g', name: 'Gras', dmKg: g, eur: g * 0.2 }, { key: 'x', name: 'X', dmKg, eur: null }] });
  assert.deepEqual([open(15, 1).eur, open(15, 1).unpriced], [3, { x: { name: 'X', dmKg: 1 } }]);
  near(compareRations(open(16, 1), open(15, 1)).eur, 0.2);
  assert.equal(compareRations(open(16, 2), open(15, 1)).eur, undefined);
  assert.equal(compareRations(open(16, 2), open(15, 1)).iofcEur, undefined);
  assert.equal(result(16, 5, { costs: [{ key: 'g', name: 'Gras', dmKg: 16, eur: null }] }).eur, null);
  const dry = result(12, 0, { lactating: false });
  assert.deepEqual([dry.milkKg, dry.iofcEur], [undefined, null]);
  assert.equal(rationResult({ parts: [], costs: [], cow, lactating: true, milkCt: 45 }), null);
});

test('Unterschiede: mehr Kraftfutter, neues und entferntes Futter, gleiche Mengen', () => {
  const now = result(16, 6), before = result(17, 5);
  const d = compareRations(now, before);
  assert.equal(d.same, false);
  assert.ok(Number(d.milkKg) > 0 && Number(d.eur) > 0);
  near(d.iofcEur, Number(d.milkKg) * 0.45 - Number(d.eur));
  near(d.dmKg, 0);
  assert.deepEqual(d.feeds.map((f) => [f.key, f.now, f.before]), [['g', 16, 17], ['k', 6, 5]]);
  assert.equal(compareRations(now, now).same, true);
  assert.deepEqual(compareRations(result(20, 0), before).feeds.find((f) => f.key === 'k'), { key: 'k', name: 'Kraft', now: 0, before: 5 });
  assert.equal(compareRations(result(16, 6, { milkCt: null }), before).iofcEur, undefined);
});

test('Richtwerte: neu verletzt und wieder eingehalten, nur bei bekannten Werten', () => {
  const now = result(12, 10), before = result(20, 1);
  assert.ok(compareRations(now, before).worse.includes('sugar:high'));
  assert.ok(compareRations(before, now).better.includes('sugar:high'));
  const gone = { ...before, perKg: { ...before.perKg } };
  delete gone.perKg.sugar;
  assert.ok(!compareRations(gone, now).better.includes('sugar:high'), 'Wert fehlt jetzt');
  assert.ok(!compareRations(now, gone).worse.includes('sugar:high'), 'Wert fehlte vorher');
});

test('Anzeige: Vorzeichen, Farbe, Namen maskiert, Auswahl', () => {
  const now = result(16, 6), before = result(17, 5);
  const info = { options: [{ id: 'a', name: 'Alt <i>' }, { id: 'b', name: 'Neu' }], selected: 'b', lactating: true, milkCt: 45, provisional: true, milkFactor: 1 };
  const html = renderRationCompare({ now, before, diff: compareRations(now, before) }, info);
  assert.match(html, /value="b" selected/);
  assert.match(html, /Milch je Kuh<\/span><strong class="compare-good">\+/);
  assert.match(html, /Futterkosten je Tier<\/span><strong class="compare-bad">\+0,20/);
  assert.match(html, /Gras &lt;b&gt;<\/td><td class="num">17,00<\/td><td class="num">16,00<\/td><td class="num">−1,00/);
  assert.match(html, /letzter bekannter/);
  assert.ok(!/<b>|<i>/.test(html.replace(/<\/?strong/g, '')));
  assert.match(renderRationCompare({ now, before: now, diff: compareRations(now, now) }, info), /Mengen sind gleich/);
  assert.equal(renderRationCompare({ now, before: null, diff: null }, { ...info, options: [] }), '');
});
