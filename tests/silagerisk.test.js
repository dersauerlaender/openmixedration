// Milch bei schlechterer Silage (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveNutrients, gfe2023Values, lessDigestible, rationNutrition, silageRisk } from '../src/core/index.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const raw = { ash: 95, cp: 150, fat: 32, starch: 0, sugar: 40, omd: 74, siDUdp: 80, edg: 80 };
const gras = { ...raw, ...gfe2023Values(raw) };
const schrot = { ash: 80, cp: 200, ge: 18.4, omd: 84, me: 12.6, sidP: 125, rmd: 1 };
const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: false };
const feeds = { gras: { dmFraction: 0.3 }, schrot: { dmFraction: 0.88 } };
const parts = (g = gras) => /** @type {any[]} */ ([{ key: 'gras', name: 'Gras', dmKg: 15, nutrients: eff(g) }, { key: 'schrot', name: 'Schrot', dmKg: 7, nutrients: eff(schrot) }]);

test('Schlechter verdaulich: gleiche Energie und gleiches Eiweiß wie neu geschätzt, gemessener Abstand bleibt', () => {
  const want = gfe2023Values({ ...raw, omd: 71 });
  const got = /** @type {any} */ (lessDigestible(eff(gras))).values;
  near(got.me, want.me, 1e-9);
  near(got.sidP, want.sidP, 1e-9);
  near(/** @type {any} */ (lessDigestible(eff({ ...gras, me: gras.me + 0.4 }))).values.me, want.me + 0.4);
  const without = eff({ me: 10, sidP: 80 });
  assert.equal(lessDigestible(without), without);
});

test('Niedrigerer TS-Gehalt zählt nur bei feuchtem Futter, beides zusammen kostet am meisten', () => {
  const r = /** @type {any} */ (silageRisk(parts(), feeds, cow));
  assert.deepEqual(r.names, ['Gras']);
  const [dm, quality, both] = r.cases;
  const drier = parts(); drier[0].dmKg = 14;
  near(dm.milkKg, /** @type {any} */ (rationNutrition(drier, { cow, lactating: true })).milk.kg);
  assert.ok(dm.milkKg < r.milkKg && quality.milkKg < r.milkKg && both.milkKg < Math.min(dm.milkKg, quality.milkKg));
});

test('Ohne feuchtes Futter oder Milchschätzung nichts; ohne Verdaulichkeit nur der TS-Gehalt; Weide zählt nicht', () => {
  assert.equal(silageRisk(parts().slice(1), feeds, cow), null);
  assert.equal(silageRisk([{ ...parts()[0], nutrients: undefined }, parts()[1]], feeds, cow), null);
  assert.equal(silageRisk([{ ...parts()[0], key: '@pasture' }, parts()[1]], { ...feeds, '@pasture': { dmFraction: 0.17 } }, cow), null);
  const r = /** @type {any} */ (silageRisk(parts(/** @type {any} */ ({ me: gras.me, sidP: gras.sidP })), feeds, cow));
  assert.deepEqual([r.unknown, r.cases.map((c) => c.key)], [['Gras'], ['dm']]);
});
