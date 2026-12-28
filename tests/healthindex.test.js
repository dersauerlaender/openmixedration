// Gesundheitsindex der Ration (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRations, DEFAULT_GUIDE, effectiveNutrients, healthChange, healthIndex, healthLines, rationNutrition, rationResult, structureIndex } from '../src/core/index.js';
import { areaJudgement, healthResult, renderHealth, shownPoints } from '../src/app/health-view.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const M = { ca: 8, p: 4.5, mg: 3, na: 3, k: 20, cl: 8, s: 3 };
const V = {
  gras: { ash: 95, cp: 150, ge: 18.6, omd: 74, me: 10.5, sidP: 82, rmd: 1, fat: 32, starch: 0, sugar: 40, resistantStarch: 0, andfom: 470, passageRate: 2.6, ...M },
  schnitzel: { ash: 70, cp: 90, ge: 17.2, omd: 86, me: 12.2, sidP: 105, rmd: 1, fat: 8, starch: 0, sugar: 60, resistantStarch: 0, andfom: 420, passageRate: 2.9, ...M },
  weizen: { ash: 20, cp: 130, ge: 18.4, omd: 89, me: 13.4, sidP: 105, rmd: 1, fat: 20, starch: 660, sugar: 30, resistantStarch: 40, andfom: 130, passageRate: 3.5, ...M },
};
const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: false };
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const parts = (dm, values = V) => Object.entries(dm).map(([key, dmKg]) => /** @type {any} */ ({ key, name: key, dmKg, nutrients: eff(values[key]) }));
const rate = (dm, values = V, c = cow) => healthIndex(/** @type {any} */ (rationNutrition(parts(dm, values), { cow: c, lactating: true })));
const area = (h, key) => h.areas.find((a) => a.key === key);
const nutrition = (perKg, more = {}) => /** @type {any} */ ({ dmKg: 20, rmdMin: -4, missing: {}, milk: { kg: 30 }, perKg: { forageNdf: 300, fibreFeedNdf: 308, rumenStarchSugar: 150, sugar: 50, forage: 60, rmd: 0, fat: 40, ca: 9, p: 6, mg: 4, na: 4, k: 30, cl: 9, s: 5, ...perKg }, ...more });

test('Strukturindex: Beispiele A, B, C der Gruber Tabelle 2024 (44, 50, 56)', () => {
  for (const [ndf, carbs, dm, want] of [[0.282, 0.265, 20.4, 44], [0.308, 0.247, 20.8, 50], [0.308, 0.224, 20.8, 56]]) near(structureIndex(ndf * dm, carbs * dm), want, 0.7);
  assert.equal(structureIndex(5, 2), 100);
});

test('Punkte: mit Abstand 100, am Richtwert 70, daneben schnell weniger, nie unter 0', () => {
  near(/** @type {any} */ (healthIndex(nutrition({}))).score, 100);
  const forage = (x) => area(healthIndex(nutrition({ forage: x })), 'forage').points;
  [[60, 100], [55, 85], [50, 70], [40, 35], [30, 0], [10, 0]].forEach(([x, want]) => near(forage(x), want));
  near(area(healthIndex(nutrition({ fat: 45 })), 'fat').points, 70);
  const rmd = (x) => area(healthIndex(nutrition({ rmd: x })), 'nitrogen').points;
  [[-2, 100], [0, 100], [1, 85], [2, 70], [4.8, 0], [-4, 70], [-8.8, 0]].forEach(([x, want]) => near(rmd(x), want));
  // Faserregel: Der bessere der beiden Fälle zählt
  near(area(healthIndex(nutrition({ fibreFeedNdf: 220, rumenStarchSugar: 189 })), 'rumen').points, 100);
  assert.ok(area(healthIndex(nutrition({ fibreFeedNdf: 220, rumenStarchSugar: 235 })), 'rumen').points < 30);
});

test('Ein schlechter Bereich zieht herunter; Mengenelemente nur im Mittel', () => {
  const bad = healthIndex(nutrition({ forage: 30 }));
  near(/** @type {number} */ (bad.score), (0 + 85) / 2);
  const mineral = healthIndex(nutrition({ ca: 1 }));
  near(/** @type {number} */ (mineral.score), (100 + 85) / 2);
  assert.equal(area(mineral, 'minerals').worst.key, 'ca');
});

test('Gras ersetzen: Weizen drückt den Pansen, Schnitzel nicht, beide den Grobfutteranteil', () => {
  const base = rate({ gras: 12.5, schnitzel: 3, weizen: 5.5 });
  const wheat = rate({ gras: 10.5, schnitzel: 3, weizen: 7.5 }), pulp = rate({ gras: 10.5, schnitzel: 5, weizen: 5.5 });
  assert.ok(area(wheat, 'rumen').points < area(pulp, 'rumen').points - 10);
  near(area(wheat, 'forage').points, area(pulp, 'forage').points);
  assert.ok(Number(wheat.score) < Number(pulp.score) && Number(pulp.score) < Number(base.score));
});

test('Fehlende Werte zählen nie als gut; ohne Pansen kein Index', () => {
  const { passageRate, ...unknown } = V.weizen;
  assert.ok(passageRate);
  const h = rate({ gras: 12, weizen: 8 }, { ...V, weizen: unknown });
  assert.deepEqual([h.score, h.complete, area(h, 'forage').points], [null, false, null]);
  assert.match(healthResult(h), /nicht bewertbar/);
  assert.match(renderHealth(h), /fehlen Angaben/);
  const open = healthIndex(nutrition({ fat: undefined }, { missing: { ca: ['X'] } }));
  assert.deepEqual([open.complete, area(open, 'fat').points, area(open, 'minerals').open], [false, null, ['ca']]);
  near(/** @type {number} */ (open.score), 100);
  // Anders bewertet lässt sich nicht vergleichen
  assert.equal(healthChange(open, healthIndex(nutrition({}))), undefined);
  assert.equal(area(healthIndex(nutrition({ rmd: -1 }, { rmdMin: undefined })), 'nitrogen').points, null);
});

test('Eigene Richtwerte gelten, 0 schaltet Grobfutter aus', () => {
  const guide = (x) => ({ guide: { ...DEFAULT_GUIDE, ration: { ...DEFAULT_GUIDE.ration, ...x } } });
  near(area(healthIndex(nutrition({ forage: 55 }, guide({ forageMin: 55 }))), 'forage').points, 70);
  assert.equal(area(healthIndex(nutrition({ forage: 10 }, guide({ forageMin: 0 }))), 'forage'), undefined);
  assert.ok(Number.isFinite(healthIndex(nutrition({ rmd: 0.5 }, guide({ rmdMax: 0, fibreMin: 0, fibreMinLowStarch: 0 }))).score));
});

test('„Wenig Stärke“ ab 0 g: Der erleichterte Fall der Faserregel gilt nie, der Index bleibt streng und der Optimierer rechnet mit Zahlen', () => {
  const guide = (/** @type {number} */ starchSugarLow) => ({ guide: { ...DEFAULT_GUIDE, ration: { ...DEFAULT_GUIDE.ration, starchSugarLow } } });
  const r = (/** @type {number} */ low) => nutrition({ fibreFeedNdf: 210, rumenStarchSugar: 240 }, guide(low));
  assert.equal(area(healthIndex(r(0)), 'rumen').points, area(healthIndex(r(1)), 'rumen').points);
  assert.equal(area(healthIndex(r(0)), 'rumen').points, 0);
  near(/** @type {number} */ (healthIndex(nutrition({ rumenStarchSugar: 0 }, guide(0))).score), 100);
  const lines = /** @type {any[]} */ (healthLines(r(0), { intake: 20, milkKg: 30, lowFibre: true })).flatMap((a) => a.lines);
  assert.ok(lines.every((l) => Number.isFinite(l.c0) && Number.isFinite(l.c1)));
});

test('Vergleich nennt den Unterschied, bei Trockenstehern gibt es keinen Index; Anzeige unter dem Richtwert nie 70', () => {
  const result = (dm, lactating = true) => /** @type {any} */ (rationResult({ parts: parts(dm), costs: [], cow, lactating, milkCt: 45 }));
  const now = result({ gras: 9, weizen: 11 }), before = result({ gras: 13, weizen: 7 });
  near(/** @type {number} */ (compareRations(now, before).health), now.health.score - before.health.score);
  assert.ok(now.health.score < before.health.score);
  assert.equal(result({ gras: 13 }, false).health, undefined);
  assert.deepEqual([shownPoints(69.9), shownPoints(70), shownPoints(12.4)], [69, 70, 12]);
});

test('Neben dem Richtwert steht zu hoch oder zu niedrig mit Folge, sonst nichts', () => {
  const says = (perKg, key) => areaJudgement(area(healthIndex(nutrition(perKg)), key));
  assert.match(says({ rmd: 3.7 }, 'nitrogen'), /^Zu hoch\. Die Leber/);
  assert.match(says({ rmd: -5 }, 'nitrogen'), /^Zu niedrig\. Den Pansenmikroben/);
  assert.match(says({ sugar: 90 }, 'rumen'), /^Zu hoch\..*übersäuern/);
  assert.equal(says({ forage: 45 }, 'forage'), 'Zu niedrig.');
  assert.equal(says({ rmd: 2 }, 'nitrogen'), '');
});

test('Grobfutter ohne Laborbericht wird genannt, Kraftfutter und kleine Mengen nicht', () => {
  const own = (source) => effectiveNutrients(undefined, [{ id: 'x', analysis: /** @type {any} */ ({ feedId: 'g', source, date: '2026-12-01', values: V.gras }) }]);
  const list = (source, small = 0.5) => /** @type {any[]} */ ([{ key: 'g', name: '<Silage>', dmKg: 12, nutrients: source ? own(source) : eff(V.gras) }, { key: 'h', name: 'Heu', dmKg: small, nutrients: eff(V.gras) }, { key: 'w', name: 'Weizen', dmKg: 7, nutrients: eff(V.weizen) }]);
  const of = (parts2) => healthIndex(/** @type {any} */ (rationNutrition(parts2, { cow, lactating: true })));
  assert.deepEqual(of(list('')).untested, ['<Silage>']);
  assert.deepEqual(of(list('lab')).untested, []);
  assert.deepEqual(of(list('lab', 2)).untested, ['Heu']);
  assert.match(renderHealth(of(list(''))), /Ohne Laborwerte gerechnet: &lt;Silage&gt;/);
  near(/** @type {number} */ (of(list('')).score), /** @type {number} */ (of(list('lab')).score));
});
