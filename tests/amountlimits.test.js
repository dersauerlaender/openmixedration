// Eigene Mindest- und Höchstmengen je Futtermittel (erfundene Werte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeLimitUnit, checkAmounts, cleanLimits, feedAmounts, limitHint, validateLimits } from '../src/core/index.js';
import { renderAmountChecks, renderFeedLimits } from '../src/app/limits-view.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const feeds = { g: { id: 'g', name: 'Gras', dmFraction: 0.3 }, k: { id: 'k', name: 'Kraft <b>', dmFraction: 0.8 }, o: { id: 'o', name: 'Ohne TS' } };
const amounts = feedAmounts([{ key: 'g', name: 'Gras', dmKg: 15 }, { key: 'k', name: 'Kraft <b>', dmKg: 4 }, { key: 'o', name: 'Ohne TS', dmKg: 1 }, { key: 'x', name: 'Null', dmKg: 0 }], feeds);

test('Mengen in FM, TM und Anteil', () => {
  near(amounts.g.fm, 50); near(amounts.k.fm, 5); near(amounts.k.percent, 20);
  assert.equal(amounts.o.fm, undefined);
  assert.equal(amounts.x, undefined);
});

test('Prüfung: zu wenig, zu viel, genau auf der Grenze, nicht in der Ration', () => {
  const kind = (/** @type {any} */ l) => checkAmounts(amounts, { k: l })[0].kind;
  assert.equal(kind({ unit: 'fm', min: 5, max: 5 }), undefined);
  assert.equal(kind({ unit: 'fm', max: 4.9 }), 'high');
  assert.equal(kind({ unit: 'dm', min: 4.1 }), 'low');
  assert.equal(kind({ unit: 'percent', max: 19 }), 'high');
  assert.deepEqual(checkAmounts(amounts, { fehlt: { unit: 'fm', min: 2 }, o: { unit: 'fm', max: 1 } }), [], 'Mindestmenge gilt nur in der Ration, FM braucht den TS-Gehalt');
  assert.deepEqual(checkAmounts(amounts, undefined), []);
});

test('Formular: leere Zeilen entfallen, ungültige Grenzen, Einheit umrechnen', () => {
  assert.equal(cleanLimits([{ feedId: 'g', unit: 'fm', min: NaN, max: undefined }]), undefined);
  assert.deepEqual(cleanLimits([{ feedId: 'k', unit: 'fm', min: 0, max: 6 }, { feedId: 'g', unit: 'percent', max: 60 }]), { k: { unit: 'fm', min: 0, max: 6 }, g: { unit: 'percent', max: 60 } });
  const bad = (/** @type {any} */ l) => validateLimits({ k: l }, feeds).length;
  assert.equal(bad({ unit: 'fm', min: 2, max: 6 }), 0);
  for (const l of [{ unit: 'fm', min: 6, max: 2 }, { unit: 'fm', min: -1 }, { unit: 'percent', max: 120 }, { unit: 'fm', max: 0 }, { unit: 'fm', max: Infinity }]) assert.equal(bad(l), 1, JSON.stringify(l));
  assert.deepEqual(changeLimitUnit({ unit: 'fm', min: 2.5, max: 6 }, 'dm', amounts.k), { unit: 'dm', min: 2, max: 4.8 });
  assert.deepEqual(changeLimitUnit({ unit: 'fm', max: 6 }, 'percent', undefined), { unit: 'percent', min: undefined, max: undefined });
});

test('Anhaltswerte: nur passendes Futter', () => {
  assert.match(limitHint('Pressschnitzel 26') ?? '', /25 %/);
  assert.match(limitHint('Rapsextraktionsschrot') ?? '', /4 kg/);
  assert.match(limitHint('Weizen gequetscht') ?? '', /Getreide/);
  assert.equal(limitHint('Weizenstroh'), 'bis 5 % der TM', 'Stroh, nicht Getreide');
  assert.equal(limitHint('Biertreber siliert'), 'bis 12 kg FM oder 15 % der TM');
  for (const name of ['Gerste GPS', 'Weizenkleie', 'Grassilage 1. Schnitt', 'Milchleistungsfutter 18/3']) assert.equal(limitHint(name), undefined, name);
});

test('Anzeige: Namen maskiert, Warnung offen, ohne Grenzen nur der Einstieg', () => {
  const info = { groupId: 'a', groupName: 'Kühe', any: true };
  const html = renderAmountChecks(checkAmounts(amounts, { k: { unit: 'fm', min: 2, max: 4 } }), info);
  assert.match(html, /Außerhalb deiner Grenzen.*Kraft &lt;b&gt;: 5,0\u00a0kg FM, höchstens 4\./s);
  assert.match(html, /2 bis 4/);
  assert.match(renderAmountChecks(checkAmounts(amounts, { k: { unit: 'fm', max: 6 } }), info), /in deinen Grenzen/);
  assert.match(renderAmountChecks([], { ...info, any: false }), /Grenzen festlegen/);
  const page = renderFeedLimits({ rows: [{ feedId: 'k', unit: 'fm', min: 2.5, max: undefined }, { feedId: 'o', unit: 'dm' }] }, { groupName: 'Kühe', feeds, amounts, makerMax: { k: { id: 'l', date: '2026-12-01', maxPercent: 20 } }, addable: [], lactating: true, problems: [] });
  assert.match(page, /rows\.0\.min"[^>]*value="2,5"/);
  assert.match(page, /Laut Hersteller höchstens 20\u00a0%/);
  assert.match(page, /value="fm"\s+disabled/);
  assert.ok(!page.includes('Kraft <b>'));
});
