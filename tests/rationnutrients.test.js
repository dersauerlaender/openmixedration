// Nährstoffe der Ration und Milchschätzung. Rechenbeispiele der DLG als Prüfung der Formeln; Futterwerte erfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cowOf, cowRequirement, degradationOf, effectiveNutrients, equalShareCategories, EVENT_TYPES, gfe2023Values, intakeGaps, intakeLevel, makeEvent, methaneAt, microbialYield, mineralNeed, mixValues, nutritionParts, omdAt, passageRateAt, rationHints, rationNutrition, rationOverview, recentMilkPerCow, validateCow, valuesAtIntake } from '../src/core/index.js';
import { renderNutritionRows, renderRationNutrition } from '../src/app/ration-nutrition.js';
import { renderGroupForm } from '../src/app/masterdata-view.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const eff = (/** @type {any} */ values) => /** @type {any} */ (effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []));
const cow = { bodyMassKg: 700, fatPercent: 4, proteinPercent: 3.4, assumed: false };

test('Bedarf wie im Rechenbeispiel der DLG-Information 1/2025: 700 kg, 30 kg Milch, 20,5 kg TM', () => {
  const r = cowRequirement(cow, 20.5);
  near(r.me, 87, 0.5);
  near(30 * r.mePerKgMilk, 143, 0.5);
  near(r.sidP, 590, 0.6);
  near(r.sidPPerKgMilk, 45.2, 0.05);
  near(r.ecmPerKgMilk, 1, 0.005);
});

test('ME beim Futteraufnahmeniveau wie in den Beispielen der DLG', () => {
  // DLG-Information 1/2025: OMD 80 %, Rohprotein 175 g, GE 20,6 MJ je kg OM, 100 g Rohasche: 12,00 MJ bei FAN 1, 11,56 bei FAN 3,5
  const v = { ash: 100, cp: 157.5, ge: 20.6 * 0.9, omd: 80 };
  const me1 = v.ge * 0.767 - 0.9 * methaneAt(80, 1) - 0.0037 * v.cp;
  near(me1, 12, 0.005);
  near(Number(valuesAtIntake(eff({ ...v, me: me1 }), 3.5).me), 11.56, 0.015);
  // Merkblatt 503, FAN 3,57: OMD 74,0 → 69,0 %, Methan 1,13 MJ
  near(omdAt(74, 3.57), 69, 0.05);
  near(methaneAt(74, 3.57), 1.13, 0.01);
  near(methaneAt(74, 1), 1.736);
});

test('FAN, mikrobielles Protein und Passagerate', () => {
  near(intakeLevel(6.5, 650), 1.01, 0.01);
  assert.equal(microbialYield(1), 150);
  assert.equal(microbialYield(3.4), 150);
  near(microbialYield(3.8), 167.98);
  assert.equal(microbialYield(5), 180);
  near(passageRateAt(2.6, 1), 2.6, 0.02); near(passageRateAt(2.9, 1), 2.9, 0.03); near(passageRateAt(3.5, 1), 3.5, 0.03);
  const v = { degA: 40, degB: 50, degC: 10, passageRate: 2.6 };
  assert.ok(Number(degradationOf(v, 3.5)) < Number(degradationOf(v)), 'schnellere Passage, weniger Abbau');
});

const gras = { ash: 100, cp: 150, fat: 35, starch: 0, sugar: 50, andfom: 480, omd: 74, degA: 55, degB: 35, degC: 11, passageRate: 2.6, siDUdp: 86, resistantStarch: 0 };
const kraft = { ash: 70, cp: 200, fat: 35, starch: 400, sugar: 50, andfom: 200, omd: 85, degA: 25, degB: 65, degC: 10, passageRate: 3.5, siDUdp: 88, resistantStarch: 100 };
for (const v of [gras, kraft]) Object.assign(v, gfe2023Values(v));

test('Mehr Futteraufnahme: weniger Energie je kg, mehr Protein am Darm; Futterkalk bleibt ohne Wirkung', () => {
  const low = valuesAtIntake(eff(kraft), 1);
  const high = valuesAtIntake(eff(kraft), 3.5);
  near(low.me, /** @type {any} */ (kraft).me);
  assert.ok(Number(high.me) < Number(low.me) && Number(high.sidP) > Number(low.sidP) && Number(high.rmd) < Number(low.rmd));
  assert.deepEqual(valuesAtIntake(eff({ ash: 1000, me: 0 }), 3), { me: 0, sidP: 0, rmd: 0, microbial: 0 });
  // Gemessene ME bleibt der Ausgangspunkt
  near(Number(valuesAtIntake(eff({ ...gras, me: 11 }), 3).me) - Number(valuesAtIntake(eff({ ...gras, me: 10 }), 3).me), 1);
  // Ohne Verdaulichkeit bleibt der bekannte Wert
  assert.deepEqual(valuesAtIntake(eff({ me: 12, sidP: 100 }), 3), { me: 12, sidP: 100, rmd: undefined });
});

test('Mischfutter: Abbau je Bestandteil beim FAN', () => {
  const components = [{ percent: 60, name: 'k', entry: { id: 'k', name: 'k', dmFraction: 0.88, values: kraft } }, { percent: 40, name: 'g', entry: { id: 'g', name: 'g', dmFraction: 0.88, values: { ...gras, passageRate: 3.5 } } }];
  const n = /** @type {any} */ (effectiveNutrients(undefined, [{ id: '1', analysis: { feedId: 'f', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: { cp: 180 }, components } }]));
  const at = valuesAtIntake(n, 3.4);
  const m = /** @type {any} */ (mixValues(components, 3.4).values);
  const microbial = (((1000 - m.ash) * omdAt(m.omd, 3.4)) / 100) * 0.15;
  near(at.sidP, microbial * 0.663 + (180 * (100 - m.edg) * m.siDUdp) / 10000, 1e-6);
  assert.ok(m.edg < /** @type {any} */ (mixValues(components).values).edg);
});

const part = (/** @type {string} */ key, /** @type {number} */ dmKg, /** @type {any} */ v) => ({ key, name: key, dmKg, nutrients: v && eff(v) });

test('Ration: Mittel je kg TM, Milch aus dem knapperen Wert', () => {
  const r = /** @type {any} */ (rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow, lactating: true }));
  near(r.dmKg, 21);
  near(r.perKg.cp, (14 * 150 + 7 * 200) / 21);
  near(r.perKg.fibreFeedNdf, (14 * 480) / 21);
  near(r.perKg.rumenStarchSugar, (7 * 300) / 21 + 50);
  const need = cowRequirement(cow, 21);
  const at = (/** @type {any} */ v) => valuesAtIntake(eff(v), r.fan);
  near(r.milk.fromEnergy, (14 * Number(at(gras).me) + 7 * Number(at(kraft).me) - need.me) / need.mePerKgMilk, 1e-6);
  near(r.milk.fromProtein, (14 * Number(at(gras).sidP) + 7 * Number(at(kraft).sidP) - need.sidP) / need.sidPPerKgMilk, 1e-6);
  near(r.milk.kg, Math.min(r.milk.fromEnergy, r.milk.fromProtein));
  assert.ok(r.milk.kg > 20 && r.milk.kg < 40);
  // Fettere Milch kostet mehr Energie, schwerere Kühe brauchen mehr für sich
  const less = (/** @type {any} */ c) => Number(rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow: { ...cow, ...c }, lactating: true })?.milk?.fromEnergy);
  assert.ok(less({ fatPercent: 5 }) < r.milk.fromEnergy && less({ bodyMassKg: 800 }) < r.milk.fromEnergy);
});

test('Futter ohne Werte: kleine Mengen zählen wie das Mittel, größere verhindern die Schätzung', () => {
  const few = /** @type {any} */ (rationNutrition([part('g', 20, gras), part('m', 0.2, undefined)], { cow, lactating: true }));
  assert.ok(few.milk);
  near(few.perKg.cp, 150);
  assert.deepEqual(few.unknown, [{ key: 'm', name: 'm', dmKg: 0.2 }]);
  const many = /** @type {any} */ (rationNutrition([part('g', 15, gras), part('m', 5, { cp: 200, nel: 8 })], { cow, lactating: true }));
  assert.equal(many.milk, undefined);
  assert.equal(many.perKg.me, undefined);
  near(many.perKg.cp, (15 * 150 + 5 * 200) / 20, 1e-9);
});

test('Futteraufnahme nicht eingerechnet: je Wert erkannt, welche Angabe fehlt', () => {
  const without = (/** @type {any} */ v, /** @type {string[]} */ ...keys) => Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k)));
  const gaps = (/** @type {any} */ v, fan = 3.5) => intakeGaps(eff(v), fan);
  assert.deepEqual(gaps(gras), {});
  assert.deepEqual(gaps(kraft), {});
  // GE rechnet die App aus den Rohnährstoffen nach, erst ohne diese bleibt ME unverändert
  assert.deepEqual(gaps(without(kraft, 'ge')), {});
  const noGe = without(kraft, 'ge', 'fat');
  assert.deepEqual(gaps(noGe), { me: ['fat'] });
  assert.equal(valuesAtIntake(eff(noGe), 3.5).me, /** @type {any} */ (kraft).me);
  assert.deepEqual(gaps(without(kraft, 'degA')), { sidP: ['degradation'], rmd: ['degradation'] });
  assert.deepEqual(gaps(without(kraft, 'siDUdp')), { sidP: ['siDUdp'] });
  assert.deepEqual(gaps(without(kraft, 'omd')), { me: ['omd'], sidP: ['omd'], rmd: ['omd'] });
  assert.deepEqual(gaps(without(kraft, 'ash')), { me: ['ash'], sidP: ['ash'], rmd: ['ash'] });
  // Nur der fertige Abbau bei FAN 1: Er sinkt bei hoher Futteraufnahme nicht mit
  assert.deepEqual(gaps({ ...without(kraft, 'degA', 'degB', 'degC'), edg: 70 }), { sidP: ['degradation'], rmd: ['degradation'] });
  assert.deepEqual(gaps({ ...without(kraft, 'degA', 'degB', 'degC'), edg: 100 }), {}, 'voll abbaubar, z. B. Futterharnstoff');
  // Beim Erhaltungsniveau ist nichts umzurechnen; ohne Energie und Eiweiß (Mineralfutter) auch nicht
  assert.deepEqual(gaps(without(kraft, 'omd'), 1), {});
  assert.deepEqual(gaps({ ash: 900, me: 0, sidP: 0, rmd: 0 }), {});
  assert.deepEqual(gaps({ ash: 1000, me: 0 }), {});
  assert.deepEqual(gaps({ cp: 200 }), {}, 'unbekannte Werte nennt die Ration schon als „ohne Werte“');
});

test('Futteraufnahme nicht eingerechnet: Mischfutter zählt nach seinen Bestandteilen', () => {
  const fixed = { ...kraft, degA: undefined, edg: 70 };
  const mix = (/** @type {number} */ percent) => /** @type {any} */ (effectiveNutrients(undefined, [{ id: '1', analysis: { feedId: 'f', source: 'label', date: '2026-12-01', dmFraction: 0.88, values: { cp: 200 },
    components: [{ percent: 100 - percent, name: 'k', entry: { id: 'k', name: 'k', values: kraft } }, { percent, name: 'x', entry: { id: 'x', name: 'x', values: fixed } }] } }]));
  assert.deepEqual(intakeGaps(mix(5), 3.5), {});
  assert.deepEqual(intakeGaps(mix(40), 3.5), { sidP: ['degradation'], rmd: ['degradation'] });
});

test('Ration nennt Futter, bei dem die Futteraufnahme nicht eingerechnet ist; vollständige Daten bleiben ohne Hinweis', () => {
  const info = { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true };
  const full = /** @type {any} */ (rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow, lactating: true }));
  assert.deepEqual(full.uncorrected, []);
  assert.ok(!renderRationNutrition(full, info).includes('nicht eingerechnet'));
  const r = /** @type {any} */ (rationNutrition([part('g', 14, gras), part('<i>', 7, { ...kraft, omd: undefined, siDUdp: undefined })], { cow, lactating: true }));
  assert.ok(r.milk, 'die Schätzung bleibt stehen');
  assert.deepEqual(r.uncorrected, [{ key: '<i>', name: '<i>', dmKg: 7, values: ['me', 'sidP', 'rmd'], missing: ['omd', 'siDUdp'] }]);
  const html = renderRationNutrition(r, info);
  assert.match(html, /class="message small"[^]*nicht eingerechnet[^]*&lt;i&gt; \(7,0 kg\u00a0TM\): Energie, Eiweiß und RMD; fehlende Angaben: Verdaulichkeit \(OMD\), Verdaulichkeit des UDP/);
  assert.match(renderNutritionRows(r, info)?.milk ?? '', /unvollständig gerechnet/);
  // Kleinmenge: genannt, aber ohne Warnfarbe
  const few = renderRationNutrition(rationNutrition([part('g', 20, gras), part('k', 0.5, { ...kraft, omd: undefined })], { cow, lactating: true }), info);
  assert.match(few, /class="muted small"[^>]*>[^<]*<strong>Höhe der Futteraufnahme/);
});

test('Freie Kategorie: Hinweis auf gleiche TM-Anteile nur bei mehreren Futtermitteln', () => {
  const row = (/** @type {any} */ x) => ({ key: 'x', dmKg: 5, fmKg: 10, dmShare: 0.5, eur: null, ...x });
  assert.deepEqual(equalShareCategories({ rows: [row({ feedId: 'a', feedIds: ['a'] }), row({ categoryId: 'c1', feedIds: ['a', 'b'] }), row({ categoryId: 'c2', feedIds: ['a'] })] }), ['c1']);
  const info = { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true };
  const r = rationNutrition([part('g', 14, gras)], { cow, lactating: true });
  assert.match(renderRationNutrition(r, { ...info, equalShares: ['<b>Silage'] }), /&lt;b&gt;Silage: Das Verhältnis[^<]*gleichen Anteilen an der TM/);
  assert.ok(!renderRationNutrition(r, { ...info, equalShares: [] }).includes('Das Verhältnis'));
});

test('Nicht laktierend ohne Milch, leere Ration null, zu wenig Futter nicht negativ', () => {
  assert.equal(rationNutrition([part('g', 10, gras)], { cow, lactating: false })?.milk, undefined);
  assert.equal(rationNutrition([part('g', 0, gras)], { cow, lactating: true }), null);
  assert.equal(rationNutrition([part('g', 3, gras)], { cow, lactating: true })?.milk?.kg, 0);
});

test('Richtwerte: weniger Faser reicht nur bei wenig Stärke und Zucker', () => {
  const keys = (/** @type {any} */ perKg, rmdMin = -1.5) => rationHints(/** @type {any} */ ({ perKg, rmdMin })).map((h) => `${h.key}:${h.kind}`);
  assert.deepEqual(keys({ fibreFeedNdf: 290, rumenStarchSugar: 240, sugar: 60, rmd: 0 }), []);
  assert.deepEqual(keys({ fibreFeedNdf: 250, rumenStarchSugar: 200, sugar: 60, rmd: 0 }), []);
  assert.deepEqual(keys({ fibreFeedNdf: 250, rumenStarchSugar: 240, sugar: 80, rmd: 3 }), ['fibre:low', 'sugar:high', 'rmd:high']);
  assert.deepEqual(keys({ fibreFeedNdf: 190, rumenStarchSugar: 260, rmd: -2 }), ['fibre:low', 'starch:high', 'rmd:low']);
  assert.deepEqual(keys({}), []);
});

test('Mineralstoffe: Bedarf nach TM und Milch, Lücken verhindern die Meldung, Rohfett nach oben', () => {
  // Gegenprobe Gruber Tabelle 2026, Tab. 19: 30 kg Milch bei 20,3 kg TM (dort gerundet)
  const need = mineralNeed({ dmKg: 20.3, milk: { kg: 30 } });
  for (const [key, x] of /** @type {[string, number][]} */ ([['ca', 5.6], ['p', 3], ['mg', 1.8], ['na', 1.6], ['k', 13], ['cl', 4.1], ['s', 2.2]])) near(/** @type {any} */ (need)[key], x, 0.1);
  assert.equal(mineralNeed({ dmKg: 10 }), undefined);
  const minerals = { ca: 6, p: 3.5, mg: 2.2, na: 1.0, k: 20, cl: 6, s: 2.5 };
  const full = (/** @type {any} */ v) => ({ ...gras, ...minerals, ...v });
  const run = (/** @type {any[]} */ parts, lactating = true) => /** @type {any} */ (rationNutrition(parts, { cow, lactating }));
  const keys = (/** @type {any} */ r) => rationHints(r).map((h) => `${h.key}:${h.kind}`);
  const r = run([part('g', 20, full({}))]);
  assert.deepEqual(r.missing, {});
  assert.deepEqual(keys(r).filter((k) => /low$/.test(k) && /^(ca|p|mg|na|k|cl|s):/.test(k)), ['na:low']);
  // Etwas Mineralfutter ohne Werte: nicht melden, sondern nennen
  const gap = run([part('g', 20, full({})), part('Mineral', 0.15, undefined)]);
  assert.deepEqual(gap.missing.na, ['Mineral']);
  assert.ok(!keys(gap).includes('na:low'));
  assert.ok(!keys(run([part('g', 20, full({}))], false)).includes('na:low'), 'ohne Milch kein Bedarf');
  assert.ok(keys(run([part('g', 20, full({ fat: 46 }))])).includes('fat:high'));
  assert.ok(!keys(run([part('g', 20, full({ fat: 44 }))])).includes('fat:high'));
  const html = renderRationNutrition(gap, { cow, lactating: true, groupId: 'g', groupName: 'Kühe', bodyMassKnown: true });
  assert.match(html, /Natrium<br><span class="muted small">Richtwert ab 1,\d g/);
  assert.match(html, /Für Mineral fehlen Mineralstoffwerte/);
  assert.match(html, /20 : 1/);
});

test('Futter aus Ration, Kategorie, Zufütterung, Mischlager und Weide', () => {
  const feeds = /** @type {any} */ ({ a: { id: 'a', name: 'A', dmFraction: 0.5 }, b: { id: 'b', name: 'B', dmFraction: 0.5 }, s: { id: 's', name: 'S', dmFraction: 0.88 },
    '@storage:x': { id: '@storage:x', name: 'Silo', dmFraction: 0.35, components: [{ feedId: 'a', share: 0.5, dmFraction: 0.3 }, { feedId: 'b', share: 0.5, dmFraction: 0.4 }] } });
  const dm = (/** @type {number} */ value) => ({ value, basis: 'dm', per: 'animal' });
  const ration = { id: 'r', groupId: 'g', items: [{ kind: 'feed', id: '1', feedId: 'a', amount: dm(4) }, { kind: 'category', id: '2', categoryId: 'c', feeds: [{ feedId: 'a' }, { feedId: 'b' }], target: dm(6) }, { kind: 'feed', id: '3', feedId: '@storage:x', amount: dm(7) }],
    sequence: { steps: [] }, supplements: [{ id: 's1', groupId: 'g', feedId: 's', mode: 'station', amount: dm(3) }] };
  const parts = nutritionParts(/** @type {any} */ (rationOverview(ration, feeds, {})), feeds, (id) => (id === 'a' ? eff(gras) : undefined), 2);
  const of = (/** @type {string} */ k) => parts.find((p) => p.key === k);
  near(of('a')?.dmKg, 4 + 3 + 3); near(of('b')?.dmKg, 3 + 4); near(of('s')?.dmKg, 3); near(of('@pasture')?.dmKg, 2);
  assert.ok(of('a')?.nutrients && !of('b')?.nutrients);
});

test('Kuhdaten: Vorgabe, eigene Werte, Prüfung', () => {
  assert.deepEqual(cowOf({}), { bodyMassKg: 700, fatPercent: 4, proteinPercent: 3.4, assumed: true });
  assert.deepEqual(cowOf({ bodyMassKg: 600, milkFatPercent: 4.5, milkProteinPercent: 3.6 }), { bodyMassKg: 600, fatPercent: 4.5, proteinPercent: 3.6, assumed: false });
  assert.deepEqual(validateCow({}), []);
  assert.equal(validateCow({ bodyMassKg: 6500, milkFatPercent: 45, milkProteinPercent: NaN }).length, 3);
});

test('Milch je Kuh: Mittel der letzten Tage mit Eintrag, fortgeschriebene Tage zählen nicht', () => {
  let n = 0;
  const ev = (/** @type {string} */ type, /** @type {any} */ payload, /** @type {string} */ day) => makeEvent({ id: `e${++n}`, type, deviceId: 'd', occurredAt: `${day}T08:00:00.000Z`, recordedAt: `${day}T08:00:00.000Z`, payload });
  const group = ev(EVENT_TYPES.masterDataChanged, { entity: 'feedGroup', entityId: 'g', changes: [{ field: 'animalCount', to: 50 }] }, '2026-11-01');
  const milk = (/** @type {string} */ d, /** @type {number} */ totalKg) => ev(EVENT_TYPES.milkRecorded, { from: d, to: d, source: 'tanker', totalKg }, d);
  const info = { today: '2026-12-25', groups: { g: { id: 'g', lactating: true } } };
  assert.deepEqual(recentMilkPerCow([group, milk('2026-12-20', 1500), milk('2026-12-21', 1700)], 'g', info), { kg: 32, days: 2, delivered: true });
  // Roboter-Tabelle: alles Gemolkene samt separierter Milch, geteilt durch die gemolkenen Kühe; geht vor der Ablieferung
  const robot = (/** @type {string} */ d, /** @type {any} */ r, /** @type {any} */ more = {}) => ev(EVENT_TYPES.milkRecorded, { from: d, to: d, source: 'robot', totalKg: r.totalKg - r.separatedKg, robot: r, ...more }, d);
  const two = [group, milk('2026-12-21', 1500), robot('2026-12-21', { totalKg: 1680, separatedKg: 180, cows: 48 }), robot('2026-12-22', { totalKg: 1650, separatedKg: 100 })];
  assert.deepEqual(recentMilkPerCow(two, 'g', info), { kg: (35 + 33) / 2, days: 2, herd: { animals: 50, cows: 49 } }, 'ohne Kuhzahl zählt die Tierzahl der Gruppe');
  const voided = ev(EVENT_TYPES.entryVoided, { eventId: two[2].id }, '2026-12-23');
  assert.deepEqual(recentMilkPerCow([...two, voided], 'g', info), { kg: 33, days: 1, herd: { animals: 50, cows: 50 } });
  // Mehrere laktierende Gruppen: Die Summe des Roboters lässt sich nicht aufteilen
  const groups = { ...info.groups, h: { id: 'h', lactating: true } };
  assert.equal(recentMilkPerCow(two, 'g', { ...info, groups })?.delivered, true);
  assert.equal(recentMilkPerCow([group, milk('2026-12-01', 1500)], 'g', info), undefined, 'zu alt');
  assert.equal(recentMilkPerCow([group], 'g', info), undefined);
});

test('Anzeige: Schätzung und gemolkene Milch, Annahmen genannt, Namen maskiert, ohne Werte nur ein Hinweis', () => {
  const info = { cow: { ...cow, assumed: true }, lactating: true, groupId: 'g', groupName: '<b>', bodyMassKnown: false, recent: { kg: 31.4, days: 7 } };
  const html = renderRationNutrition(rationNutrition([part('g', 14, gras), part('<i>', 7, kraft)], { cow, lactating: true }), info);
  assert.match(html, /Milch geschätzt/); assert.match(html, /31,4 kg/); assert.match(html, /mit Annahmen/);
  assert.ok(!html.includes('<b>') && !html.includes('NaN') && !html.includes('undefined'));
  const none = renderRationNutrition(rationNutrition([part('<i>', 10, undefined)], { cow, lactating: true }), info);
  assert.match(html, /Zuletzt gemolken/);
  assert.doesNotMatch(html, /Zuletzt gefressen/);
  assert.match(renderRationNutrition(rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow, lactating: true }), { ...info, eaten: { dmKg: 22.4, days: 6 } }), /Zuletzt gefressen: <strong>22,4 kg TM<\/strong>[^<]*Mittel aus 6 Tagen[^<]*sind es 21,0 kg/);
  assert.match(renderRationNutrition(rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow, lactating: true }), { ...info, recent: { kg: 30, days: 3, delivered: true } }), /Zuletzt abgeliefert/);
  assert.match(none, /noch keine Nährstoffe hinterlegt/);
  const own = renderRationNutrition(rationNutrition([part('g', 14, gras), part('k', 7, kraft)], { cow, lactating: true }), { ...info, measured: [{ feedId: 'k', name: 'K <b>', fmKg: 4.83, plannedFmKg: 4.5, days: 7, canTake: true }] });
  assert.match(own, /K &lt;b&gt;: gerechnet mit <strong>4,8 kg<\/strong>[^<]*In der Ration stehen 4,5 kg\. <button[^>]*data-value="4\.8"/);
  const missing = renderRationNutrition(rationNutrition([part('g', 10, gras), part('<i>', 5, undefined)], { cow, lactating: true }), info);
  assert.ok(missing.includes('&lt;i&gt;') && !missing.includes('Milch geschätzt'));
  assert.equal(renderRationNutrition(null, info), '');
  assert.match(renderGroupForm({ name: 'A', bodyMassKg: 650, milkFatPercent: 4.43 }, { isNew: false, problems: [] }), /value="4,43"/);
});
