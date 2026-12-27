// Nährstoff-Richtwerte aus den Einstellungen: Vorgaben, eigene Werte, Wirkung auf Bewertung und Vorschläge (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GUIDE, dryHints, effectiveNutrients, GUIDE_FIELDS, GUIDE_GROUPS, guideChanges, guideDefault, guideDistances, guideValues, mineralNeed, nutrientGuideOf, planRation, rationHints, rationLimits, rationNutrition, validateGuide } from '../src/core/index.js';

const M = { ca: 8, p: 4.5, mg: 3, na: 3, k: 20, cl: 8, s: 3 };
const V = {
  gras: { ash: 95, cp: 150, ge: 18.6, omd: 74, me: 10.5, sidP: 82, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, cu: 8, ...M },
  kraft: { ash: 70, cp: 190, ge: 18.5, omd: 86, me: 12.9, sidP: 130, rmd: 1, fat: 38, starch: 330, sugar: 70, resistantStarch: 50, andfom: 220, passageRate: 3.5, cu: 8, ...M },
};
const eff = (/** @type {any} */ values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const parts = (/** @type {number} */ gras, /** @type {number} */ kraft) => /** @type {any[]} */ ([{ key: 'gras', name: 'gras', dmKg: gras, nutrients: eff(V.gras) }, { key: 'kraft', name: 'kraft', dmKg: kraft, nutrients: eff(V.kraft) }]);
const master = (/** @type {any} */ values) => ({ setting: { nutrientGuide: { id: 'nutrientGuide', ...values } } });
const cow = (/** @type {any} */ values = {}) => ({ bodyMassKg: 650, fatPercent: 4.2, proteinPercent: 3.5, assumed: false, guide: nutrientGuideOf(master(values)) });
const run = (/** @type {any} */ values, gras = 13, kraft = 8) => /** @type {any} */ (rationNutrition(parts(gras, kraft), { cow: cow(values), lactating: true }));
const keys = (/** @type {any} */ r) => rationHints(r).map((h) => `${h.key}:${h.kind}`);

test('Ohne eigene Werte gelten die Vorgaben, jedes Feld ist eindeutig und in einer Gruppe', () => {
  assert.deepEqual(nutrientGuideOf({}), JSON.parse(JSON.stringify(DEFAULT_GUIDE)));
  assert.equal(new Set(GUIDE_FIELDS.map((f) => f.key)).size, GUIDE_FIELDS.length);
  for (const f of GUIDE_FIELDS) { assert.ok(GUIDE_GROUPS.some((g) => g.id === f.group), f.key); assert.ok(Number.isFinite(guideDefault(f)), f.key); }
  assert.deepEqual(validateGuide(guideValues(DEFAULT_GUIDE)), []);
  // Jede Zahl der Vorgaben ist einstellbar
  const count = (/** @type {any} */ x) => (typeof x === 'number' ? 1 : /** @type {any[]} */ (Object.values(x)).reduce((s, y) => s + count(y), 0));
  assert.equal(count(DEFAULT_GUIDE), GUIDE_FIELDS.length);
  const { guide, ...plain } = cow();
  assert.ok(guide);
  assert.deepEqual(keys(run({})), rationHints(/** @type {any} */ (rationNutrition(parts(13, 8), { cow: plain, lactating: true }))).map((h) => `${h.key}:${h.kind}`));
});

test('Gespeichert werden nur Abweichungen; die Vorgaben selbst bleiben unverändert', () => {
  const values = { ...guideValues(DEFAULT_GUIDE), fatMax: 50, caMilk: 3, closeDcabMax: -50 };
  const changes = guideChanges(values);
  assert.deepEqual(Object.fromEntries(Object.entries(changes).filter(([, x]) => x !== undefined)), { fatMax: 50, caMilk: 3, closeDcabMax: -50 });
  const own = nutrientGuideOf(master(changes));
  assert.deepEqual([own.ration.fatMax, own.mineral.ca[1], own.dry.close.dcab?.max], [50, 3, -50]);
  assert.deepEqual([DEFAULT_GUIDE.ration.fatMax, DEFAULT_GUIDE.mineral.ca[1], DEFAULT_GUIDE.dry.close.dcab?.max], [45, 2.5, 200]);
  assert.deepEqual(guideValues(own), values);
});

test('Laktierende: eigene Werte ändern Meldungen, Bedarf und Abstand', () => {
  assert.deepEqual(keys(run({})), []);
  assert.ok(keys(run({ fibreMin: 400, fibreMinLowStarch: 400 })).includes('fibre:low'));
  assert.ok(keys(run({ fatMax: 30 })).includes('fat:high'));
  assert.ok(guideDistances(run({ fatMax: 30 }))['fat:high'] > 0.1);
  assert.ok(keys(run({ sugarMax: 40 })).includes('sugar:high'));
  assert.ok(keys(run({ rmdMax: 0 })).includes('rmd:high'));
  assert.ok(Number.isFinite(guideDistances(run({ rmdMax: 0 }))['rmd:high']));
  const need = /** @type {any} */ (mineralNeed(run({ caBase: 9 }))), usual = /** @type {any} */ (mineralNeed(run({})));
  assert.ok(Math.abs(need.ca - usual.ca - 7) < 1e-9);
  assert.ok(keys(run({ caBase: 9 })).includes('ca:low'));
  assert.ok(!keys(run({ caBase: 0, caMilk: 0 })).includes('ca:low'));
  // Untergrenze der RMD braucht den Abbau im Pansen
  const degraded = parts(13, 8).map((p) => ({ ...p, nutrients: eff({ .../** @type {any} */ (V)[p.key], edg: 75 }) }));
  const rmdMin = (/** @type {any} */ values) => /** @type {any} */ (rationNutrition(degraded, { cow: cow(values), lactating: true })).rmdMin;
  assert.ok(rmdMin({}) < 0 && Math.abs(rmdMin({ rmdLowPercent: 20 }) / rmdMin({}) - 2) < 1e-9);
  assert.equal(run({ fatMax: 30 }).milk.kg, run({}).milk.kg, 'Milch hängt nicht am Richtwert');
});

test('Vorschlag für die Mengen hält den eigenen Richtwert ein', () => {
  const positions = parts(13, 8).map((p) => /** @type {any} */ ({ id: p.key, name: p.name, place: 'mix', dmKg: p.dmKg, eurPerKg: 0.2, parts: [p] }));
  const plan = (/** @type {any} */ values) => /** @type {any} */ (planRation({ positions, cow: cow(values), milkCt: 45, goal: 'milk', step: 0.2, feeds: {} })).amounts['mix:kraft'];
  const starch = (/** @type {number} */ kraft) => /** @type {any} */ (rationNutrition(parts(21 - kraft, kraft), { cow: cow(), lactating: true })).perKg.rumenStarchSugar;
  assert.ok(starch(plan({})) > 170);
  assert.ok(starch(plan({ starchSugarMax: 170, starchSugarLow: 100 })) <= 170 + 1e-6);
  assert.ok(plan({ rmdMax: 0, caBase: 0, caMilk: 0 }) > 0, 'rechnet auch mit 0');
});

test('Trockensteher und Spurenelemente', () => {
  const r = /** @type {any} */ (rationNutrition(parts(12, 1), { cow: cow({ earlyCpMin: 170, dryIntakePercent: 3 }), lactating: false }));
  const plain = /** @type {any} */ (rationNutrition(parts(12, 1), { cow: cow(), lactating: false }));
  const of = (/** @type {any} */ x) => dryHints(x, 'early', 650).map((h) => `${h.key}:${h.kind}`);
  assert.ok(of(r).includes('cp:low') && of(r).includes('dm:low'));
  assert.ok(!of(plain).includes('cp:low') && !of(plain).includes('dm:low'));
  const cu = (/** @type {any} */ need) => rationLimits(parts(13, 8), need).trace.find((t) => t.key === 'cu');
  assert.equal(cu(undefined)?.low, true);
  assert.equal(cu(nutrientGuideOf(master({ cuMin: 5 })).trace)?.low, false);
});

test('Prüfen: leer, außerhalb, widersprüchlich', () => {
  const v = guideValues(DEFAULT_GUIDE);
  assert.match(validateGuide({ ...v, fatMax: NaN })[0], /Rohfett.*Bitte einen Wert/);
  assert.match(validateGuide({ ...v, fatMax: 0 })[0], /größer als 0/);
  assert.match(validateGuide({ ...v, caBase: -1 })[0], /Kalzium/);
  assert.match(validateGuide({ ...v, starchSugarLow: 260 })[0], /Wenig/);
  assert.match(validateGuide({ ...v, closeMeMin: 11 })[0], /Vorbereitung, Energie.*Mindestwert/);
});

test('Grobfutteranteil: Saftfutter und Kraftfutter zählen nicht, Weide schon; ohne Passagerate offen', () => {
  const forage = (/** @type {any[]} */ list) => /** @type {any} */ (rationNutrition(list, { cow: cow(), lactating: true }));
  const pulp = { ...V.gras, passageRate: 2.9 };
  const part = (/** @type {string} */ key, /** @type {number} */ dmKg, /** @type {any} */ values) => ({ key, name: key, dmKg, nutrients: eff(values) });
  const r = forage([part('gras', 9, V.gras), part('schnitzel', 4, pulp), part('kraft', 7, V.kraft)]);
  assert.ok(Math.abs(r.perKg.forage - 45) < 1e-9);
  assert.ok(keys(r).includes('forage:low'));
  assert.ok(Math.abs(guideDistances(r)['forage:low'] - 0.1) < 1e-9);
  const grazing = forage([part('gras', 9, V.gras), part('@pasture', 4, V.gras), part('kraft', 7, V.kraft)]);
  assert.ok(Math.abs(grazing.perKg.forage - 65) < 1e-9);
  assert.ok(!keys(grazing).includes('forage:low'));
  const { passageRate, ...unknown } = V.kraft;
  assert.ok(passageRate);
  const open = forage([part('gras', 9, V.gras), part('kraft', 11, unknown)]);
  assert.equal(open.perKg.forage, undefined);
  assert.ok(!keys(open).includes('forage:low'));
  assert.ok(!keys(run({ forageMin: 0 }, 5, 16)).includes('forage:low') && keys(run({}, 5, 16)).includes('forage:low'));
});

test('Grobfutteranteil: Mischfutter aus der Zusammensetzung hat keine Passagerate und zählt als Kraftfutter', () => {
  const entry = { id: 'k', name: 'Kraft', dmFraction: 0.88, values: V.kraft };
  const mixed = effectiveNutrients(undefined, [{ id: 'x', analysis: /** @type {any} */ ({ feedId: 'af', source: 'label', date: '2026-12-01', values: {}, components: [{ percent: 100, name: 'Kraft', entry }] }) }]);
  assert.equal(mixed?.values.passageRate, undefined);
  const r = /** @type {any} */ (rationNutrition([{ key: 'gras', name: 'gras', dmKg: 9, nutrients: eff(V.gras) }, { key: 'af', name: 'af', dmKg: 11, nutrients: mixed }], { cow: cow(), lactating: true }));
  assert.ok(Math.abs(r.perKg.forage - 45) < 1e-9);
  assert.ok(keys(r).includes('forage:low'));
});
