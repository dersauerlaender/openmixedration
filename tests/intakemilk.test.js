// Gefressenes Futter je Tag und daraus geschätzte Milch: Futterreste, Verteilung auf Tage, Zufütterung, Vergleich mit der gemolkenen Milch
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderIntakeMilk } from '../src/app/intake-milk-view.js';
import { analysesByFeed, analysisSeries, computeStock, EVENT_TYPES, effectiveNutrients, intakeByDay, makeEvent, measuredSupplements, milkFromIntake, PASTURE_ID, pastureNutrientsOn, rationNutrition, recentIntakePerAnimal, withMeasuredSupplements } from '../src/core/index.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
let n = 0;
const id = () => `0195d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ymd = (d) => `2026-11-${String(d).padStart(2, '0')}`;
/** Ortszeit (Winterzeit) */
const at = (d, h = 0) => new Date(Date.parse(`${ymd(d)}T${String(h).padStart(2, '0')}:00:00+01:00`)).toISOString();
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const master = (entity, entityId, fields) => ev(EVENT_TYPES.masterDataChanged, '2026-10-01T08:00:00.000Z', { entity, entityId, changes: Object.entries(fields).map(([field, to]) => ({ field, from: undefined, to })) });

const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.4 }, kraft: { id: 'kraft', name: 'Kraftfutter', dmFraction: 0.8 }, robo: { id: 'robo', name: 'Roboterfutter', dmFraction: 0.8, stockTracked: false } };
const groups = { a: { id: 'a', name: 'Kühe', lactating: true, animalCount: 50, bodyMassKg: 700, milkFatPercent: 4, milkProteinPercent: 3.4 } };
const cow = { bodyMassKg: 700, fatPercent: 4, proteinPercent: 3.4, assumed: false };
const values = { gras: { ash: 100, cp: 150, ge: 18.5, omd: 74, me: 10.6, sidP: 85, rmd: 2 }, kraft: { ash: 60, cp: 200, ge: 18.6, omd: 86, me: 13, sidP: 130, rmd: 2 } };
const eff = (v) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values: v }), []);
const nutrientsOf = (feedId) => (values[feedId] ? eff(values[feedId]) : undefined);

const base = [master('feedGroup', 'a', { name: 'Kühe', animalCount: 50, lactating: true }), ...Object.values(feeds).map((f) => master('feed', f.id, f)),
  ev(EVENT_TYPES.batchStored, at(1), { feedId: 'gras', storageId: 's', fmKg: 60000, dmFraction: 0.4 }, 'b-gras'), ev(EVENT_TYPES.batchStored, at(1), { feedId: 'kraft', storageId: 's', fmKg: 20000, dmFraction: 0.8 }, 'b-kraft')];
/** 50 Kühe, 24 h: 700 kg TM Gras und 300 kg TM Kraftfutter = 20 kg TM je Kuh */
function feeding(d, h, trough, hours = 24) {
  const eid = id();
  return ev(EVENT_TYPES.feedingCompleted, at(d, h), { groupId: 'a', groupName: 'Kühe', animalCount: 50, hours, items: [{ itemId: 'g', feedId: 'gras' }, { itemId: 'k', feedId: 'kraft' }],
    steps: [{ stepId: '1', kind: 'load', itemId: 'g', readings: [{ id: id(), fmKg: 1750 }] }, { stepId: '2', kind: 'load', itemId: 'k', readings: [{ id: id(), fmKg: 375 }] }],
    feeds: { gras: { name: 'Gras', dmFraction: 0.4 }, kraft: { name: 'Kraftfutter', dmFraction: 0.8 } }, totals: { actualFmKg: 2125, actualDmKg: 1000 }, ...(trough ? { trough } : {}) }, eid);
}
const robot = (d, totalKg, cows = 48) => ev(EVENT_TYPES.milkRecorded, at(d, 23), { from: ymd(d), to: ymd(d), source: 'robot', totalKg: totalKg - 80, robot: { totalKg, separatedKg: 80, cows } });
const run = (events, more = {}) => {
  const asOf = at(8, 12);
  const opts = { from: ymd(3), to: ymd(8), today: ymd(8), asOf, feeds, stock: computeStock(events, { feeds, storages: { s: { id: 's', name: 'S' } }, asOf }), groups, nutrientsOf, ...more };
  return { recent: recentIntakePerAnimal(events, 'a', opts), intake: intakeByDay(events, 'a', opts), milk: milkFromIntake(events, 'a', opts) };
};

test('Futterreste gehen anteilig ab, die Menge verteilt sich auf die Fresszeit', () => {
  const f3 = feeding(3, 0), f4 = feeding(4, 0, { previousFeedingId: f3.id, action: 'discard', fmKg: 212.5, dmKg: 100, dmFraction: 0.47 }), f5 = feeding(5, 12), f6 = feeding(6, 12);
  const { intake } = run([...base, f3, f4, f5, f6]);
  const dm = (d) => intake[ymd(d)].parts.reduce((s, p) => s + p.dmKg, 0);
  near(dm(3), 900);
  near(intake[ymd(3)].parts.find((p) => p.feedId === 'gras').dmKg, 630);
  assert.equal(intake[ymd(3)].parts.find((p) => p.feedId === 'gras').batchId, 'b-gras');
  // Am 5. erst ab 12 Uhr neu gefüttert: Die vorige Fütterung reicht 12 h länger
  near(dm(4) + dm(5), 1500, 1e-6);
  near(dm(4), (1000 * 24) / 36, 1e-6);
  assert.deepEqual([3, 4, 5, 6, 7].map((d) => intake[ymd(d)].complete), [true, true, true, false, false], 'Die letzte Fütterung zählt erst, wenn ihre Reste feststehen');
});

test('Auf Vorrat gefüttert (36 h, dann 12 h): Das neue Futter wird erst nach dem alten gefressen', () => {
  const at7 = (/** @type {number} */ d, hours = 24, scale = 1, trough = undefined) => { const f = feeding(d, 7, trough, hours); f.payload.totals = { actualFmKg: 2125 * scale, actualDmKg: 1000 * scale }; f.payload.steps[0].readings[0].fmKg *= scale; f.payload.steps[1].readings[0].fmKg *= scale; return f; };
  const dm = (/** @type {any} */ intake, /** @type {number} */ d) => intake[ymd(d)].parts.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + p.dmKg, 0);
  const { intake } = run([...base, at7(2), at7(3, 36, 1.5), at7(4, 12, 0.5), at7(5), at7(6), at7(7)]);
  for (const d of [3, 4, 5, 6]) near(dm(intake, d), 1000, 1e-6);
  // Reste bei der nächsten Fütterung angegeben: Das alte Futter ist bis dahin gefressen, der Rest zählt zum neuen
  const f3 = at7(3, 36, 1.5);
  const left = run([...base, at7(2), f3, at7(4, 12, 0.5, { previousFeedingId: f3.id, action: 'leave', fmKg: 1062.5, dmKg: 500, dmFraction: 0.47 }), at7(5), at7(6), at7(7)]).intake;
  for (const d of [3, 4, 5]) near(dm(left, d), 1000, 1e-6);
});

test('Zwei Vorlagen zur selben Zeit werden nebeneinander gefressen', () => {
  const { intake } = run([...base, ...[3, 4, 5].flatMap((d) => [feeding(d, 0), feeding(d, 1)])]);
  for (const d of [3, 4]) assert.ok(Math.abs(intake[ymd(d)].parts.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + p.dmKg, 0) - 2000) < 60, String(d));
});

test('Zufütterung nach der Ration zählt mit, auch ohne Lagerführung', () => {
  const ration = master('ration', 'r', { groupId: 'a', name: 'R', validFrom: '2026-10-01', items: [], supplements: [{ id: 's1', groupId: 'a', feedId: 'robo', mode: 'station', amount: { value: 2.5, basis: 'fm', per: 'animal' } }] });
  const { intake } = run([...base, ration, feeding(3, 0), feeding(4, 0), feeding(5, 0)]);
  const p = intake[ymd(3)].parts.find((x) => x.feedId === 'robo');
  near(p?.dmKg ?? 0, 100, 1e-3);
  assert.equal(intake[ymd(3)].supplementEstimated, true);
});

test('Geschätzte und gemolkene Milch: gleiche Tage, Mittel wie die Ration mit denselben Mengen', () => {
  const list = [3, 4, 5, 6, 7, 8].map((d) => feeding(d, 0));
  const { milk } = run([...base, ...list, robot(4, 1584), robot(5, 1632), robot(7, 1536)]);
  const expected = rationNutrition([{ key: 'g', name: 'Gras', dmKg: 14, nutrients: eff(values.gras) }, { key: 'k', name: 'Kraftfutter', dmKg: 6, nutrients: eff(values.kraft) }], { cow, lactating: true });
  near(milk.nutrition.dmKg, 20);
  // 50 Tiere fressen, 48 werden gemolken: Die Milch aus dem Futter der ganzen Gruppe verteilt sich auf die gemolkenen
  near(milk.nutrition.milk.kg, (expected.milk.kg * 50) / 48);
  near(milk.nutrition.milk.fromProtein, (expected.milk.fromProtein * 50) / 48);
  assert.deepEqual(milk.herd, { animals: 50, cows: 48 });
  near(milk.milked, (33 + 34 + 32) / 3);
  assert.equal(milk.delivered, false);
  assert.equal(milk.countedDays, 3);
  // Fett und Eiweiß aus dem Milch-Eintrag gelten ab ihrem Tag: fettere Milch braucht mehr Energie
  const rich = run([...base, ...list, ev(EVENT_TYPES.milkAnalysed, at(6), { from: ymd(6), to: ymd(6), source: 'tanker', fatPercent: 5, proteinPercent: 3.8 }), ev(EVENT_TYPES.milkAnalysed, at(6), { from: ymd(3), to: ymd(5), source: 'tanker', fatPercent: 4, proteinPercent: 3.4 })]).milk;
  const byDay = Object.fromEntries(rich.days.map((d) => [d.date, d.kg]));
  near(byDay[ymd(5)] ?? 0, expected.milk.kg);
  assert.ok((byDay[ymd(6)] ?? 0) < expected.milk.kg - 2);
  assert.equal(byDay[ymd(6)], byDay[ymd(7)]);
  near(rich.cow.fatPercent, (3 * 4 + 2 * 5) / 5);
  assert.equal(rich.cow.recorded, true);
  assert.equal(milk.periodDays, 5);
  near(milk.days.find((d) => d.date === ymd(3)).kg, (expected.milk.kg * 50) / 48, 1e-6);
  assert.equal(milk.days.find((d) => d.date === ymd(3)).milked, undefined);
  assert.equal(milk.days.at(-1)?.date, ymd(7), 'heute zählt nicht');
  assert.equal(run([...base, ...list]).recent?.days, 5);
  near(run([...base, ...list]).recent?.dmKg ?? 0, 20);
  assert.equal(run(base).recent, undefined);
  // Ohne Milch bleibt die Schätzung stehen
  const none = run([...base, ...list]).milk;
  assert.equal(none.milked, undefined);
  assert.equal(none.herd, undefined);
  near(none.nutrition.milk.kg, expected.milk.kg);
  assert.equal(none.countedDays, 5);
});

test('Ohne Nährstoffe für einen großen Teil gibt es keine Schätzung, das Futter wird einmal genannt', () => {
  const { milk } = run([...base, feeding(3, 0), feeding(4, 0)], { nutrientsOf: (f) => (f === 'gras' ? undefined : nutrientsOf(f)) });
  assert.equal(milk.nutrition.milk, undefined);
  assert.deepEqual(milk.nutrition.unknown.map((u) => [u.key, u.name, Math.round(u.dmKg)]), [['gras', 'Gras', 14]]);
  assert.equal(run(base).milk.nutrition, null);
});

test('Futter ohne eingerechnete Futteraufnahme wird in der Karte einmal genannt', () => {
  const list = [3, 4, 5, 6, 7, 8].map((d) => feeding(d, 0));
  const more = { degA: 40, degB: 45, degC: 10, passageRate: 2.6, siDUdp: 85 };
  const full = (/** @type {string} */ f) => (values[f] ? eff({ ...values[f], ...more }) : undefined);
  const { milk } = run([...base, ...list], { nutrientsOf: (f) => (f === 'gras' ? eff({ ...values.gras, ...more, omd: undefined }) : full(f)) });
  assert.deepEqual(milk.nutrition.uncorrected.map((u) => [u.key, Math.round(u.dmKg), u.missing]), [['gras', 14, ['omd']]]);
  assert.match(renderIntakeMilk([{ groupId: 'a', name: 'Kühe', result: milk }]), /nicht eingerechnet[^]*Gras/);
  assert.deepEqual(run([...base, ...list], { nutrientsOf: full }).milk.nutrition.uncorrected, []);
});

test('Karte: Unterschied, Namen maskiert, ohne Nährstoffe gar nicht', () => {
  const list = [3, 4, 5, 6, 7, 8].map((d) => feeding(d, 0));
  const card = (/** @type {any} */ result) => renderIntakeMilk([{ groupId: 'a', name: 'Kühe', result }]);
  const html = card(run([...base, ...list, robot(4, 1920), robot(5, 1920)]).milk);
  assert.match(html, /Gemolken wurden <strong>[\d,]+ kg mehr<\/strong> als geschätzt/);
  assert.match(html, /Gerechnet mit 2 von 5 Tagen/);
  assert.match(html, /50 Tiere fressen in der Gruppe, 48 davon werden gemolken/);
  assert.match(html, /series-2/);
  assert.equal(card(run([...base, ...list], { nutrientsOf: () => undefined }).milk), '');
  assert.equal(card(run(base).milk), '');
  const evil = card(run([...base, ...list], { feeds: { ...feeds, gras: { ...feeds.gras, name: '<b>x' } }, nutrientsOf: (/** @type {string} */ f) => (f === 'gras' ? undefined : nutrientsOf(f)) }).milk);
  assert.match(evil, /Keine Schätzung/);
  assert.doesNotMatch(evil, /<b>x/);
});

test('Freie Analyse: gemolkene und geschätzte Milch, ECM, Fett und Eiweiß je Tag', () => {
  const events = [...base, ...[3, 4, 5, 6, 7, 8].map((d) => feeding(d, 0)), robot(4, 1584), robot(5, 1632), ev(EVENT_TYPES.milkAnalysed, at(4), { from: ymd(4), to: ymd(4), source: 'tanker', fatPercent: 4.5, proteinPercent: 3.6 })];
  const asOf = at(8, 12), storages = { s: { id: 's', name: 'S' } };
  const series = (/** @type {string[]} */ keys, more = {}) => Object.fromEntries(analysisSeries(events, { from: ymd(3), to: ymd(8), granularity: 'day', series: keys.map((metric) => ({ metric })), feeds, storages, groups, today: ymd(8), asOf,
    intake: { stock: computeStock(events, { feeds, storages, asOf }), asOf, nutrientsOf }, ...more }).series.map((s) => [s.metric, s.values]));
  const a = series(['milkedPerCow', 'milkedEcmPerCow', 'feedMilk']);
  assert.deepEqual(a.milkedPerCow, [null, 33, 34, null, null, null]);
  const factor = (38.5 * 4.5 + 24.2 * 3.6 + 16.5 * 4.8) / 100 / 3.15;
  near(a.milkedEcmPerCow[1], 33 * factor);
  const own = run(events).milk.days;
  assert.deepEqual(a.feedMilk, [...own.map((d) => d.kg ?? null), null]);
  const b = series(['feedEcm', 'milkFat', 'milkProtein']);
  near(b.feedEcm[1], own[1].kg * factor);
  assert.deepEqual(b.milkFat, [null, 4.5, null, null, null, null]);
  assert.equal(b.milkProtein[1], 3.6);
  assert.equal(series(['feedMilk'], { intake: undefined }).feedMilk[1], null);
  assert.equal(series(['ecmPerCowDay']).ecmPerCowDay.length, 6);
});

test('Weide: Nährstoffe nach Datum, die Schätzung rechnet mit den Werten des Tages', () => {
  const entry = (/** @type {number} */ d, /** @type {string} */ name, /** @type {any} */ v, /** @type {any} */ more = {}) => ev(EVENT_TYPES.feedAnalysed, at(d), { feedId: PASTURE_ID, source: 'table', date: ymd(d), values: v, table: { source: 'table', table: 'T', entryId: name, name, values: v }, ...more });
  const young = { ...values.gras, me: 11.8, sidP: 100 }, old = { ...values.gras, me: 9.5, sidP: 80 };
  const list = [entry(4, 'jung', young), entry(5, 'alt', old), ev(EVENT_TYPES.feedAnalysed, at(6), { feedId: PASTURE_ID, source: 'lab', date: ymd(6), values: { me: 11 } })];
  const of = (/** @type {number} */ d) => pastureNutrientsOn(analysesByFeed(list).get(PASTURE_ID), ymd(d))?.nutrients;
  assert.equal(of(3)?.values.me, 11.8, 'vor dem ersten gilt der erste');
  assert.equal(of(4)?.table?.name, 'jung');
  assert.equal(of(5)?.values.me, 9.5);
  assert.equal(of(6)?.values.me, 11);
  assert.equal(of(6)?.values.sidP, 80, 'Lücken aus dem Tabelleneintrag');
  assert.equal(pastureNutrientsOn(undefined, ymd(3)), undefined);

  const ration = master('ration', 'r', { groupId: 'a', name: 'R', validFrom: '2026-10-01', items: [], pasture: [{ groupId: 'a', hoursPerDay: 8, quality: 'medium', dmKgPerAnimal: 5 }] });
  const events = [...base, ration, ...[3, 4, 5, 6, 7].map((d) => feeding(d, 0)), ...list];
  const without = run(events).milk;
  assert.equal(without.nutrition.milk, undefined);
  assert.deepEqual(without.nutrition.unknown.map((u) => u.name), ['Weide']);
  const analyses = analysesByFeed(events).get(PASTURE_ID);
  const milk = run(events, { pastureOn: (/** @type {string} */ d) => pastureNutrientsOn(analyses, d) }).milk;
  const kg = Object.fromEntries(milk.days.map((d) => [d.date, d.kg]));
  near(milk.days[1].dmKg, 25, 0.01);
  assert.ok(kg[ymd(4)] > kg[ymd(5)] + 1, 'junges Gras gibt mehr Milch her');
  near(kg[ymd(3)], kg[ymd(4)]);
  assert.deepEqual(milk.nutrition.unknown, []);
});

test('Ration: Ist-Verbrauch der Zufütterung geht vor, bis die Menge in der Ration geändert wird', () => {
  const sup = (/** @type {number} */ value) => [{ id: 's1', groupId: 'a', feedId: 'robo', mode: 'station', stationName: 'Melkroboter', amount: { value, basis: 'fm', per: 'animal' } }];
  const change = (/** @type {string} */ when, /** @type {any} */ fields) => ev(EVENT_TYPES.masterDataChanged, when, { entity: 'ration', entityId: 'r', changes: Object.entries(fields).map(([field, to]) => ({ field, to })) });
  const used = (/** @type {number} */ d, /** @type {number} */ fmKg) => ev(EVENT_TYPES.supplementConsumed, at(d, 23), { feedId: 'robo', from: ymd(d), to: ymd(d), fmKg });
  const events = [...base, change('2026-10-01T08:00:00.000Z', { groupId: 'a', name: 'R', validFrom: '2026-10-01', items: [], supplements: sup(4) }), used(3, 200), used(4, 250), used(5, 270)];
  const opts = { today: ymd(8), asOf: at(8, 12), feeds };
  const ration = (/** @type {number} */ x, more = {}) => ({ id: 'r', groupId: 'a', validFrom: '2026-10-01', supplements: sup(x), ...more });
  const m = measuredSupplements(events, ration(4), 'a', opts);
  assert.deepEqual(m.map((x) => [x.feedId, x.days]), [['robo', 3]]);
  near(m[0].fmKg, 4.8);
  near(m[0].plannedFmKg, 4);
  assert.deepEqual(measuredSupplements(events, ration(4), 'a', { ...opts, today: ymd(25) }), [], 'zu alt');
  // Menge am 4. geändert: Nur der 5. zählt noch
  const changed = [...events, change(at(4, 12), { supplements: sup(5) })];
  near(measuredSupplements(changed, ration(5), 'a', opts)[0].fmKg, 5.4);
  assert.deepEqual(measuredSupplements([...events, change(at(8, 9), { supplements: sup(3) })], ration(3), 'a', opts), [], 'neue Planung gilt, bis neue Messwerte da sind');
  // Andere Änderung an der Zufütterung ohne neue Menge
  assert.equal(measuredSupplements([...events, change(at(8, 9), { supplements: sup(4).map((s) => ({ ...s, storageId: 'x' })) })], ration(4), 'a', opts)[0].days, 3);

  const overview = { supplements: [{ feedId: 'robo', dmKg: 3.2 }] };
  const same = withMeasuredSupplements(overview, ration(4, { id: undefined }), ration(4), m, feeds);
  near(same.overview.supplements[0].dmKg, 4.8 * 0.8);
  // Auch FM und Summen folgen der gemessenen Menge
  const full = withMeasuredSupplements({ supplements: [{ feedId: 'robo', dmKg: 3.2, fmKg: 4, eur: 1 }, { feedId: 'gras', dmKg: 1, fmKg: 2.5, eur: null }], supplementDmKg: 4.2, supplementEur: 1 }, ration(4, { id: undefined }), ration(4), m, feeds).overview;
  near(full.supplements[0].fmKg, 4.8);
  near(full.supplementDmKg, 4.84);
  near(full.supplementEur, 1.2);
  assert.equal(same.used.length, 1);
  assert.equal(overview.supplements[0].dmKg, 3.2, 'Vorlage bleibt unverändert');
  const edited = withMeasuredSupplements(overview, ration(6), ration(4), m, feeds);
  assert.deepEqual([edited.overview.supplements[0].dmKg, edited.used.length], [3.2, 0], 'im Formular geänderte Menge gilt');
});
