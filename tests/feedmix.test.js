// Mischfutter: Lieferschein-Text auslesen, Bestandteile zuordnen, Werte rechnen. Futterwerte und Lieferscheine sind erfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanComponents, effectiveNutrients, matchComponent, MINERAL_ENTRIES, mixValues, parseLabelText, validateFeedAnalysis } from '../src/core/index.js';
import { compositionResultHtml, renderAnalysisForm } from '../src/app/nutrient-view.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} statt ${b}`);
const names = (/** @type {any[]} */ c) => c.map((x) => `${x.percent} ${x.name}`);
const entry = (/** @type {string} */ name, /** @type {any} */ values = {}, conservation = 'trocken') => ({ id: name, name, conservation, dmFraction: 0.9, values });

test('Text mit Zahl vor dem Namen, Umbrüche mitten im Wort', () => {
  const r = parseLabelText(`Analytische Bestandteile:\n16,0% Rohprotein\n2,50% Rohfett\n9,1% Rohfaser\n7,2% Rohasche\n0,70% Calcium\n0,50% Phosphor\n0,20% Natrium\n0,30% Magnesium\n6,50MJ NEL/kg\nZusatzstoffe:\n9000I.E. Vitamin A, 12mg Kupfer als Kupfer-(II)-sulfat
Zusammensetzung:\n40,0 %  Mais, 30,5 %  Raps\nextraktionsschrotfutter mit Soapstock, geschützt,\n28,0 %  Getreideschlem\npe, getrocknet (DDGS), 1,0 %  Calci\numcarbonat, 0,5\n%  Natriumchlorid\nFütterungshinweis:\nnur bis 50% der Ration füttern. 2,56% Stickstoff (N), 1,1% Phosphorpentoxid`);
  assert.deepEqual(r.values, { cp: 16, fat: 2.5, crudeFibre: 9.1, ash: 7.2, ca: 0.7, p: 0.5, na: 0.2, mg: 0.3, nel: 6.5 });
  assert.deepEqual(names(r.components), ['40 Mais', '30.5 Raps extraktionsschrotfutter mit Soapstock, geschützt', '28 Getreideschlem pe, getrocknet (DDGS)', '1 Calci umcarbonat', '0.5 Natriumchlorid']);
});

test('Text mit Zahl hinter dem Namen und weiteren Angaben', () => {
  const r = parseLabelText('Rohprotein 18,0 % Rohfett: 3 % Rohasche 6.5 % NEL 6,7 MJ/kg nXP 165 g\nZusammensetzung: Weizen 40 %, Sojaextraktionsschrot (aus GVO) 35,5 %, Gerste 24,5 %');
  assert.deepEqual(r.values, { cp: 18, fat: 3, ash: 6.5, nel: 6.7, nxp: 165 });
  assert.deepEqual(names(r.components), ['40 Weizen', '35.5 Sojaextraktionsschrot (aus GVO)', '24.5 Gerste']);
});

test('Nur die Zusammensetzung, nur Gehalte, nichts', () => {
  assert.deepEqual(names(parseLabelText('60 % Gerste, 40 % Hafer').components), ['60 Gerste', '40 Hafer']);
  assert.deepEqual(parseLabelText('18 % Rohprotein, 0,6 % Natriumchlorid'), { values: { cp: 18 }, components: [], additives: {} });
  assert.deepEqual(parseLabelText('Guten Tag'), { values: {}, components: [], additives: {} });
  assert.deepEqual(parseLabelText('0,6 % Natriumchlorid 0,1 % Magnesiumoxid').values, {}, 'Natriumchlorid ist nicht Natrium');
});

test('Lieferdatum: das häufigste Datum, nicht die Haltbarkeit', () => {
  const date = (/** @type {string} */ t) => parseLabelText(t).date;
  assert.equal(date('Datum 03.09.2026\nHaltbar bis:02.12.2026\n1 03.09.2026 14:47\n2 03.09.2026'), '2026-09-03');
  assert.equal(date('Lieferung 03.09.2026, Rechnung 05.09.2026'), '2026-09-03');
  assert.equal(date('mind. halt\nbar bis: 02.12.2026'), undefined);
  assert.equal(date('45.13.2026'), undefined);
});

test('Bestandteile zuordnen, Unsicheres bleibt offen', () => {
  const table = ['Körnermais', 'Rapsextraktionsschrot unbehandelt, hoch pansenstabil', 'Rapsextraktionsschrot unbehandelt', 'Rapsextraktionsschrot, gezielt therm. beh.', 'Getreidetrockenschlempe (ohne Mais)', 'Weizen', 'Weizenkleie', 'GPS, Weizen', 'Melasseschnitzel', 'Melasse, Zuckerrübe', 'Triticale'].map((n) => entry(n));
  table.push(entry('Maiskleberfutter', {}, 'siliert'), { ...entry('Maiskleberfutter'), id: 'trocken' });
  const match = (/** @type {string} */ n) => matchComponent(n, table)?.name;
  assert.equal(match('Mais'), 'Körnermais');
  assert.equal(match('Rapsextraktionsschrotfutter'), 'Rapsextraktionsschrot unbehandelt');
  assert.equal(match('Rapsextraktionschrotfutter, geschützt'), 'Rapsextraktionsschrot, gezielt therm. beh.');
  assert.equal(match('Getreideschlem pe, getrocknet (DDGS)'), 'Getreidetrockenschlempe (ohne Mais)');
  assert.equal(match('Weizen'), 'Weizen');
  assert.equal(match('Weizen kleie'), 'Weizenkleie');
  assert.equal(match('Trockenschnitzel'), 'Melasseschnitzel');
  assert.equal(match('Zuckerrübenmelasse'), 'Melasse, Zuckerrübe');
  assert.equal(match('Triti cale'), 'Triticale');
  assert.equal(match('Calciumcarbonat'), 'Calciumcarbonat (Futterkalk)');
  assert.equal(matchComponent('Maiskleberfutter', table)?.id, 'trocken');
  for (const n of ['Molke (Süßmolkenkonzentrat)', 'Weizenkeime', 'Maisschlempe', 'Pflanzenöl', 'Gerste']) assert.equal(match(n), undefined, n);
});

/** Zwei Futtermittel, Rechnung von Hand */
const A = entry('A', { ash: 50, cp: 100, fat: 20, starch: 600, sugar: 30, omd: 90, me: 13, sidP: 100, rmd: -5, degA: 20, degB: 70, degC: 7, passageRate: 3.5, siDUdp: 90, edg: 1 });
const B = { ...entry('B', { ash: 100, cp: 400, fat: 40, starch: 0, sugar: 90, omd: 80, me: 12, sidP: 160, rmd: 25, edg: 75, siDUdp: 80 }), dmFraction: 0.6 };

test('Mischung nach Trockenmasse, Verdaulichkeiten nach ihrer Bezugsmenge', () => {
  // TM: 60 × 0,9 = 54 und 40 × 0,6 = 24
  const { sum, known, values: v } = mixValues([{ percent: 60, name: 'a', entry: A }, { percent: 40, name: 'b', entry: B }]);
  assert.deepEqual([sum, known], [100, 100]);
  assert.ok(v);
  near(v.cp, (54 * 100 + 24 * 400) / 78);
  near(v.me, (54 * 13 + 24 * 12) / 78);
  near(v.omd, (54 * 950 * 90 + 24 * 900 * 80) / (54 * 950 + 24 * 900));
  // Abbau A: 20 + 70·7/10,5 = 66,67 % (nicht die gerundete Angabe)
  const degA = 20 + (70 * 7) / 10.5;
  near(v.edg, (5400 * degA + 9600 * 75) / 15000);
  near(v.siDUdp, (5400 * (100 - degA) * 90 + 9600 * 25 * 80) / (5400 * (100 - degA) + 9600 * 25));
  assert.equal(v.ndfd, undefined);
});

test('Ohne Werte: bis ein Zehntel wird auf den Rest bezogen, darüber nicht gerechnet', () => {
  const few = mixValues([{ percent: 95, name: 'a', entry: A }, { percent: 5, name: 'Molke' }]);
  near(few.values?.cp, 100);
  assert.deepEqual([few.sum, few.known], [100, 95]);
  assert.equal(mixValues([{ percent: 80, name: 'a', entry: A }, { percent: 20, name: '?' }]).values, undefined);
  assert.equal(mixValues([{ percent: 80, name: 'a', entry: A }]).values, undefined, 'unvollständige Zusammensetzung');
  const gap = mixValues([{ percent: 50, name: 'a', entry: A }, { percent: 50, name: 'c', entry: entry('C', { cp: 200 }) }]);
  near(gap.values?.cp, 150);
  assert.equal(gap.values?.me, undefined, 'bei der Hälfte unbekannt');
});

test('Futterkalk und Salz: Mineralstoffe zählen, organische Masse sinkt, Verdaulichkeit bleibt', () => {
  const lime = MINERAL_ENTRIES.find((e) => e.id === '@CaCO3');
  const { values: v } = mixValues([{ percent: 90, name: 'a', entry: A }, { percent: 9, name: 'Kalk', entry: lime }]);
  near(v?.omd, 90);
  near(v?.ash, (81 * 50 + 9 * 1000) / 90);
  near(v?.cp, 90);
});

test('Lieferschein mit Zusammensetzung: Angaben gelten, ME und Eiweiß neu gerechnet, Tabelleneintrag bleibt außen vor', () => {
  const analysis = { feedId: 'f', source: /** @type {const} */ ('label'), date: '2026-12-01', dmFraction: 0.88, values: { cp: 210, ash: 80, nel: 7.9 }, components: [{ percent: 60, name: 'a', entry: A }, { percent: 40, name: 'b', entry: B }] };
  const table = /** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: { me: 5, sugar: 500, andfom: 700 } });
  const e = effectiveNutrients(table, [{ id: '1', analysis }]);
  assert.deepEqual([e?.values.cp, e?.origin.cp, e?.origin.sugar, e?.origin.me, e?.origin.sidP], [210, 'own', 'mix', 'calculated', 'calculated']);
  assert.ok(Number(e?.values.me) > 11 && Number(e?.values.me) < 13.5);
  assert.equal(e?.values.andfom, undefined, 'nicht aus dem fremden Tabelleneintrag');
  // Zu wenig zugeordnet: dann hilft wieder die Tabelle
  assert.equal(effectiveNutrients(table, [{ id: '1', analysis: { ...analysis, components: [{ percent: 50, name: '?' }] } }])?.origin.sugar, 'table');
});

test('Prüfung und Speicherform', () => {
  const check = (/** @type {any} */ components) => validateFeedAnalysis({ feedId: 'f', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: {}, components }, { today: '2026-12-25' });
  assert.deepEqual(check([{ percent: 100, name: 'a' }]), []);
  assert.match(check([{ percent: 70, name: 'a' }, { percent: 50, name: 'b' }])[0], /mehr als 100 %/);
  assert.match(check([{ percent: -5, name: 'a' }])[0], /zwischen 0 und 100/);
  assert.match(check(undefined)[0], /mindestens einen Wert/);
  assert.deepEqual(cleanComponents([{ percent: 60, name: 'a', entry: undefined }, { percent: NaN, name: 'b' }, { name: 'c' }]), [{ percent: 60, name: 'a' }]);
  assert.equal(cleanComponents([{ name: 'c' }]), undefined);
  assert.equal(cleanComponents(undefined), undefined);
});

test('Formular: Zusammensetzung nur beim Lieferschein, Namen maskiert, Vergleich mit dem Lieferschein', () => {
  const d = { source: 'label', date: '2026-12-01', dmPercent: 88, values: { cp: 17.6 }, components: [{ percent: 100, name: '<i>x', entry: A }], note: '' };
  const html = renderAnalysisForm(d, { feed: { name: 'F' }, batches: [], problems: [], isNew: true });
  assert.ok(html.includes('component-add') && !html.includes('<i>x'));
  assert.ok(!renderAnalysisForm({ ...d, source: 'lab' }, { feed: { name: 'F' }, batches: [], problems: [], isNew: true }).includes('component-add'));
  const result = compositionResultHtml(d);
  assert.match(result, /13,0 MJ ME/);
  assert.match(result, /<td class="num">100 g<\/td><td class="num">200 g<\/td>/);
  assert.ok(!compositionResultHtml({ ...d, dmPercent: NaN }).includes('NaN'));
  assert.equal(compositionResultHtml({ ...d, components: [] }), '');
});
