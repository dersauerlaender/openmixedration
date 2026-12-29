// Reichweite je Futtermittel aus aktiven und künftigen Rationen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, feedRanges, combineRanges, emptyDate, simulateRange, requiredUse, baleBatchStats } from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;

const groups = { 'g-lakt': { id: 'g-lakt', name: 'Laktierende', animalCount: 60 } };
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' } };

function master(extraRations = {}) {
  return { feed: feeds, feedGroup: groups, storage: storages, feedCategory: {}, device: {}, ration: { 'r-lakt': lactatingRation(), ...extraRations } };
}

/** Fahrsilo mit Gras und Pressschnitzeln, sieben Tage gefüttert */
function events() {
  const list = [
    ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'gras2', storageId: 'fs1', fmKg: 50000 }),
    ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'ps', storageId: 'fs1', fmKg: 9000 }),
  ];
  for (let d = 2; d <= 8; d++) {
    list.push(ev(EVENT_TYPES.feedingCompleted, day(d), {
      items: [{ itemId: 'i-gras', feedId: 'gras2' }, { itemId: 'i-ps', feedId: 'ps' }],
      steps: [{ kind: 'load', itemId: 'i-gras', readings: [{ fmKg: 2500 }] }, { kind: 'load', itemId: 'i-ps', readings: [{ fmKg: 900 }] }],
    }));
  }
  return list;
}

test('Reichweite je Futtermittel statt je Silo: Gras und Pressschnitzel im selben Fahrsilo getrennt', () => {
  const m = master();
  const stock = computeStock(events(), { feeds, storages, asOf: day(8, 12) });
  const r = Object.fromEntries(feedRanges({ stock, master: m, today: '2026-11-08', asOf: day(8, 12) }).map((x) => [x.feedId, x]));
  close(r.gras2.remainingFmKg, 50000 - 7 * 2500);
  close(r.gras2.perDayFmKg, 2500);
  assert.equal(r.gras2.basis, 'actual');
  close(r.gras2.daysLeft, 32500 / 2500);
  close(r.ps.daysLeft, (9000 - 6300) / 900);
  assert.equal(r.ps.emptyOn, '2026-11-11');
  // Nie eingelagert: nach Ration geplant, Bestand unbekannt statt leer (Regel vom 26.12.2026)
  assert.equal(r.af.basis, 'plan');
  close(r.af.perDayFmKg, 218 * 1.06);
  assert.deepEqual([r.af.noStock, r.af.daysLeft, r.af.emptyOn], [true, null, null]);
  assert.equal(r.gras2.noStock, undefined);
  // Sortiert: kürzeste Reichweite zuerst
  const order = feedRanges({ stock, master: m, today: '2026-11-08', asOf: day(8, 12) }).map((x) => x.feedId);
  assert.equal(order[0], 'ps');
  assert.equal(order.at(-1) === 'ps' || order.at(-1) === 'gras2', false);
});

test('Futtermittel nur in einer künftigen Ration: Verbrauch ab deren Start nach Plan', () => {
  const future = {
    ...lactatingRation(), id: 'r-neu', name: 'ab Dezember', validFrom: '2026-12-01',
    items: [{ kind: 'feed', id: 'i-stroh', feedId: 'stroh', amount: { value: 1, basis: 'fm', per: 'animal' } }],
    sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 'x1', itemId: 'i-stroh', quantity: { type: 'fixed' } }] },
  };
  const list = [...events(), ev(EVENT_TYPES.batchStored, day(5, 10), { feedId: 'stroh', storageId: 'fs1', fmKg: 1500 })];
  const stock = computeStock(list, { feeds, storages, asOf: day(8, 12) });
  const r = feedRanges({ stock, master: master({ 'r-neu': future }), today: '2026-11-08', asOf: day(8, 12) }).find((x) => x.feedId === 'stroh');
  assert.equal(r.basis, 'plan');
  assert.equal(r.startsOn, '2026-12-01');
  close(r.perDayFmKg, 60 * 1 * 1.06);
  close(r.daysLeft, 1500 / 63.6);
  // leer am = Start + Reichweite
  assert.equal(r.emptyOn, '2026-12-24');
});

test('Futtermittel, die in keiner aktiven oder künftigen Ration stehen, erscheinen nicht', () => {
  const stock = computeStock([ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'stroh', storageId: 'fs1', fmKg: 1000 })], { feeds, storages, asOf: day(8) });
  const ids = feedRanges({ stock, master: master(), today: '2026-11-08', asOf: day(8) }).map((x) => x.feedId);
  assert.ok(!ids.includes('stroh'));
  assert.deepEqual([...ids].sort(), ['af', 'fhk', 'gras2', 'ps']);
});

test('Futtermittel ohne Lagerführung stehen nicht in der Reichweite', () => {
  const untracked = { ...feeds, fhk: { ...feeds.fhk, stockTracked: false } };
  const m = { ...master(), feed: untracked };
  const stock = computeStock(events(), { feeds: untracked, storages, asOf: day(8, 12) });
  const ids = feedRanges({ stock, master: m, feeds: untracked, today: '2026-11-08', asOf: day(8, 12) }).map((x) => x.feedId);
  assert.ok(!ids.includes('fhk'), 'Frischhaltekonzentrat ohne Lagerführung');
  assert.ok(ids.includes('gras2'));
});

test('Reichweite zusammenfassen: austauschbare Futtermittel (gleiche Reichweiten-Gruppe) als eine Zeile', () => {
  const fs = {
    b4: { id: 'b4', name: '4. Schnitt', rangeGroup: 'Ballen 4./5.' },
    b5: { id: 'b5', name: '5. Schnitt', rangeGroup: ' Ballen 4./5. ' },
    gs: { id: 'gs', name: 'Grassilage' },
  };
  const asOf = '2026-11-30T12:00:00.000Z';
  const r = (feedId, remainingFmKg, perDayFmKg, basis, extra = {}) => ({ feedId, remainingFmKg, remainingDmKg: remainingFmKg / 2, perDayFmKg, basis, daysLeft: perDayFmKg ? remainingFmKg / perDayFmKg : null, emptyOn: null, rationNames: [], ...extra });
  const ranges = [
    r('b4', 3000, 300, 'actual', { useDays: 7, bales: { remainingCount: 10, perDay: 1, daysPerBale: 1 } }),
    r('b5', 1500, 200, 'actual', { useDays: 4, bales: { remainingCount: 5, perDay: 2 / 3, daysPerBale: 1.5 } }),
    r('gs', 50000, 2500, 'actual'),
  ];
  const out = combineRanges(ranges, fs, asOf);
  assert.equal(out.length, 2);
  const c = out.find((x) => x.name === 'Ballen 4./5.');
  assert.deepEqual(c.members.map((m) => m.feedId), ['b4', 'b5']);
  // Verbrauch addiert sich: was vom einen nicht gefüttert wird, kommt vom anderen
  close(c.remainingFmKg, 4500);
  close(c.perDayFmKg, 500);
  close(c.daysLeft, 9);
  assert.equal(c.emptyOn, '2026-12-09');
  assert.equal(c.basis, 'actual');
  assert.equal(c.bales.remainingCount, 15);
  close(c.bales.perDay, 5 / 3);
  // Kürzeste Reichweite zuerst
  assert.equal(out[0], c);
  // Nur Plan: die Futtermittel ersetzen sich, der größte Plan zählt (nicht die Summe)
  const plan = combineRanges([r('b4', 3000, 300, 'plan'), r('b5', 1500, 200, 'plan')], fs, asOf);
  close(plan[0].perDayFmKg, 300);
  // Ein einzelnes Futtermittel einer Gruppe bleibt eine normale Zeile
  assert.deepEqual(combineRanges([ranges[0], ranges[2]], fs, asOf).map((x) => x.feedId), ['b4', 'gs']);
});

test('Reichweite zusammenfassen: Ballen im Wechsel an mehrere Gruppen, Verbrauch je Gruppe über alle Schnitte', () => {
  const fs = {
    b4: { id: 'b4', name: '4. Schnitt', dmFraction: 0.4, stockTracked: true, rangeGroup: 'Ballen' },
    b5: { id: 'b5', name: '5. Schnitt', dmFraction: 0.4, stockTracked: true, rangeGroup: 'Ballen' },
  };
  const m = { feed: fs, feedGroup: {}, storage: storages, feedCategory: {}, device: {}, ration: {} };
  const stored = ['b4', 'b5'].map((feedId) => ev(EVENT_TYPES.batchStored, day(1), { feedId, storageId: 'fs1', fmKg: 16000, count: 20 }));
  const bale = (d, h, groupId, feedId) => ev(EVENT_TYPES.feedingCompleted, day(d, h), {
    baleFeeding: true, openEnded: true, hours: null, groupId, groupName: groupId, animalCount: 10,
    bales: [{ batchId: stored[feedId === 'b4' ? 0 : 1].id, feedId, count: 1, kgPerBale: 800 }],
    items: [{ itemId: 'x', feedId }], feeds: { [feedId]: { name: feedId, dmFraction: 0.4 } }, totals: { actualFmKg: 800 },
    steps: [{ kind: 'load', itemId: 'x', readings: [{ feedId, fmKg: 800, dmKg: 320 }] }],
  });
  // Jede Gruppe bekommt alle 4 Tage einen Ballen (200 kg/Tag), um 2 Tage versetzt; ab dem 14. aus dem 5. Schnitt
  const list = [...stored, bale(6, 6, 'A', 'b4'), bale(8, 6, 'B', 'b4'), bale(10, 6, 'A', 'b4'), bale(12, 6, 'B', 'b4')];
  const at = (/** @type {any[]} */ events, /** @type {string} */ asOf) => {
    const stock = computeStock(events, { feeds: fs, storages, asOf });
    return combineRanges(feedRanges({ stock, master: m, today: asOf.slice(0, 10), asOf, bales: baleBatchStats(events) }), fs, asOf);
  };
  const check = (/** @type {any[]} */ events, /** @type {string} */ asOf, /** @type {number} */ left) => {
    const out = at(events, asOf);
    assert.equal(out.length, 1);
    const c = /** @type {any} */ (out[0]);
    close(c.perDayFmKg, 400);
    close(c.perDayDmKg, 160);
    close(c.bales.perDay, 0.5);
    assert.equal(c.bales.remainingCount, left);
    close(c.daysLeft, (left * 800) / 400);
    assert.deepEqual(c.groupUse.map((/** @type {any} */ g) => [g.name, Math.round(g.perDayFmKg)]).sort(), [['A', 200], ['B', 200]]);
    // Jeder Schnitt allein für alle Gruppen: zusammen die ganze Reichweite
    assert.ok(c.members.every((/** @type {any} */ x) => x.alone));
    close(c.members.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.daysLeft, 0), c.daysLeft);
  };
  // Vor dem Wechsel: der 5. Schnitt zählt mit seinem Bestand schon mit
  check(list, day(13), 36);
  // Nach dem Wechsel: die beiden laufenden Ballen machen den Verbrauch nicht höher
  check([...list, bale(14, 6, 'A', 'b5'), bale(16, 6, 'B', 'b5')], day(16, 7), 34);
  // Gemeinsame Vorlage: für jede Gruppe bis zu ihrer eigenen nächsten Vorlage
  const shared = ev(EVENT_TYPES.feedingCompleted, day(10, 6), { ...bale(10, 6, 'A', 'b4').payload, groups: [{ groupId: 'A', groupName: 'A', animalCount: 10, targetFmKg: 400 }, { groupId: 'B', groupName: 'B', animalCount: 10, targetFmKg: 400 }] });
  const c = /** @type {any} */ (at([...stored, shared, bale(12, 6, 'A', 'b5'), bale(14, 6, 'B', 'b5')], day(14, 7))[0]);
  close(c.perDayFmKg, 400 / 2 + 400 / 4);
});

test('Reichweitensimulation: Verbrauch in % und/oder kg je Tag ändern', () => {
  const asOf = '2026-11-30T12:00:00.000Z';
  const base = { remainingFmKg: 30000, perDayFmKg: 1000 };
  const a = simulateRange(base, { percent: -20 }, asOf);
  close(a.perDayFmKg, 800);
  close(a.changeKg, -200);
  close(a.daysLeft, 37.5);
  assert.equal(a.emptyOn, '2027-01-07'); // 30.11. 12 Uhr UTC + 37,5 Tage = 07.01. 01 Uhr in Berlin
  // kg dazu: zusätzlich zur prozentualen Änderung
  const b = simulateRange(base, { percent: 10, kgPerDay: -50 }, asOf);
  close(b.perDayFmKg, 1050);
  close(b.changePercent, 5);
  // Verbrauch null oder negativ: reicht unbegrenzt
  assert.equal(simulateRange(base, { percent: -100 }, asOf).daysLeft, null);
  // Plan einer künftigen Ration: Verbrauch beginnt erst am Start
  close(simulateRange({ ...base, startsOn: '2026-12-10' }, { percent: 0 }, asOf).daysLeft, 30);
  assert.equal(simulateRange({ ...base, startsOn: '2026-12-10' }, { percent: 0 }, asOf).emptyOn, '2027-01-09');
});

test('Reichweitensimulation: nötiger Verbrauch, damit es bis zu einem Datum reicht', () => {
  const asOf = '2026-11-30T23:00:00.000Z'; // 01.12. 00:00 in Berlin
  const base = { remainingFmKg: 30000, perDayFmKg: 1000 };
  // Bis 31.12. (leer am 31.12. um 0 Uhr): 30 Tage, also genau der heutige Verbrauch
  const same = requiredUse(base, '2026-12-31', asOf);
  close(same.days, 30);
  close(same.perDayFmKg, 1000);
  close(same.changeKg, 0);
  close(same.restAtCurrentFmKg, 0);
  const longer = requiredUse(base, '2027-01-30', asOf);
  close(longer.perDayFmKg, 500);
  close(longer.changePercent, -50);
  close(longer.restAtCurrentFmKg, -30000); // es fehlen 30 t
  // Mehr verfüttern dürfen, wenn es eher leer sein darf
  close(requiredUse(base, '2026-12-16', asOf).changePercent, 100);
  close(requiredUse(base, '2026-12-16', asOf).restAtCurrentFmKg, 15000);
  // Künftige Ration: gerechnet ab ihrem Start
  close(requiredUse({ ...base, startsOn: '2026-12-10' }, '2027-01-09', asOf).restAtCurrentFmKg, 0);
  // Datum heute oder vorbei: nicht möglich
  assert.equal(requiredUse(base, '2026-12-01', asOf), null);
  // Ohne bisherigen Verbrauch: nur kg je Tag, keine Prozent
  assert.equal(requiredUse({ remainingFmKg: 3000, perDayFmKg: 0 }, '2026-12-31', asOf).changePercent, null);
  close(requiredUse({ remainingFmKg: 3000, perDayFmKg: 0 }, '2026-12-31', asOf).restAtCurrentFmKg, 3000);
});

test('Reichweite in TM: Senkung des TS verkürzt die Reichweite nicht, FM je Tag mit aktuellem TS', () => {
  const silage = { gras: { id: 'gras', name: 'Grassilage', dmFraction: 0.25 } };
  const dmChange = (at, from, to) => ev(EVENT_TYPES.masterDataChanged, at, { entity: 'feed', entityId: 'gras', changes: [{ field: 'dmFraction', from, to }] });
  const fed = (d, fmKg, dmFraction) => ev(EVENT_TYPES.feedingCompleted, day(d, 7), {
    items: [{ itemId: 'i', feedId: 'gras' }], feeds: { gras: { name: 'gras', dmFraction } }, hours: 24,
    steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), feedId: 'gras', fmKg, dmKg: fmKg * dmFraction }] }], totals: {},
  });
  const events = [dmChange(day(1, 5), undefined, 0.3), ev(EVENT_TYPES.batchStored, day(1), { feedId: 'gras', storageId: 'fs1', fmKg: 30000 }),
    fed(2, 1000, 0.3), fed(3, 1000, 0.3), dmChange(day(3, 12), 0.3, 0.25), fed(4, 1200, 0.25)];
  const s = computeStock(events, { feeds: silage, storages, asOf: day(5, 7) });
  const f = s.feeds.gras;
  const dm = 30000 * 0.3 - 900;
  close(f.remainingDmKg, dm, 1e-6);
  close(f.usePerDayDmKg, 900 / 3, 1e-6);
  close(f.daysLeft, dm / 300, 1e-6);
  close(f.usePerDayFmKg, 300 / 0.25, 1e-6);
  close(s.storages.fs1.daysLeft, dm / 300, 1e-6);
  // Simulation und „Reichen bis“ rechnen mit derselben Reichweite
  const r = { remainingFmKg: 30000, remainingDmKg: 6000, perDayFmKg: 1000, perDayDmKg: 250 };
  close(/** @type {number} */ (simulateRange(r, {}, day(1, 0)).daysLeft), 24);
  close(/** @type {number} */ (requiredUse(r, '2026-11-14', day(1, 23)).restAtCurrentFmKg), 24000 - 12000);
});

test('Reichweite zusammenfassen: Tage aus der Summe der TM', () => {
  const feedsRG = { a: { id: 'a', rangeGroup: 'Ballen' }, b: { id: 'b', rangeGroup: 'Ballen' } };
  const r = (feedId, remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg) => ({ feedId, remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg, basis: 'actual', daysLeft: remainingDmKg / perDayDmKg, emptyOn: null, rationNames: [] });
  const [c] = combineRanges([r('a', 1000, 400, 100, 40), r('b', 1000, 200, 100, 20)], feedsRG, day(1));
  close(c.remainingDmKg, 600);
  close(c.perDayDmKg, 60);
  close(c.daysLeft, 10);
});

test('Leer-Datum: winziger Verbrauch ergibt kein Datum statt eines Fehlers', () => {
  const start = Date.parse('2026-12-26T18:00:00.000Z');
  assert.equal(emptyDate(start, 10), '2027-01-05');
  assert.equal(emptyDate(start, 1e12), null);
  assert.equal(simulateRange({ remainingFmKg: 1e6, perDayFmKg: 1e-6 }, {}, '2026-12-26T18:00:00.000Z').emptyOn, null);
});

test('Eingelagert und aufgebraucht bleibt „leer“, nie eingelagert ist „kein Bestand eingetragen“; zusammengefasst zählt der bekannte Bestand', () => {
  const m = master();
  const at = (list) => {
    const stock = computeStock(list, { feeds, storages, asOf: day(8, 12) });
    return feedRanges({ stock, master: m, today: '2026-11-08', asOf: day(8, 12) });
  };
  const stored = ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'af', storageId: 'fs1', fmKg: 1000 }, 'b-af');
  const empty = at([stored, ev(EVENT_TYPES.inventoryCounted, day(7), { batchId: 'b-af', fmKg: 0 })]).find((x) => x.feedId === 'af');
  assert.equal(empty.noStock, undefined);
  close(empty.daysLeft, 0);
  assert.equal(empty.emptyOn, '2026-11-08');

  const grouped = { ...feeds, af: { ...feeds.af, rangeGroup: 'KF' }, fhk: { ...feeds.fhk, rangeGroup: 'KF' } };
  const both = (list) => combineRanges(at(list).filter((x) => ['af', 'fhk'].includes(x.feedId)), grouped, day(8, 12));
  assert.deepEqual(both([]).map((x) => [x.noStock, x.daysLeft]), [[true, null]]);
  const one = both([stored]);
  assert.equal(one.length, 1);
  assert.equal(one[0].noStock, undefined);
  assert.ok(one[0].daysLeft > 0);
});

test('Reichweite im Detail: Tage und Leer-Datum stehen vor den Entnahmen, Ballen mit Komma', async () => {
  const { renderRangeDetail } = await import('../src/app/range-view.js');
  const r = /** @type {any} */ ({ feedId: 'a', basis: 'actual', perDayFmKg: 200, perDayDmKg: 60, remainingFmKg: 3500, remainingDmKg: 1050, daysLeft: 17.5, emptyOn: '2027-01-16', bales: { remainingCount: 7.5 } });
  const usage = { rangeDays: 7, days: 7, from: '2026-12-22T06:00:00.000Z', to: '2026-12-29T06:00:00.000Z', totalFmKg: 1400, totalDmKg: 420, entries: [{ at: '2026-12-28T06:00:00.000Z', until: '2026-12-29T06:00:00.000Z', kind: 'feeding', fmKg: 200 }] };
  const html = renderRangeDetail(r, { name: 'Heu', usage });
  assert.match(html, /<strong>17 Tage<\/strong><span>leer am 16\.01\.27/);
  assert.ok(html.indexOf('17 Tage') < html.indexOf('Entnahmen der letzten Tage'));
  assert.match(html, /200,?0? kg je Tag · Bestand 3\.500 kg · 7,5 Ballen/);
  // Ohne Bestand oder im Übergang ohne Leer-Datum steht nur die Erklärung unten
  assert.doesNotMatch(renderRangeDetail({ ...r, noStock: true }, { name: 'Heu', usage }), /range-result/);
});

test('Reichweite im Detail: Fressen mehrere Gruppen, steht der Verbrauch je Gruppe statt eines gemeinsamen Zeitraums', async () => {
  const { renderRangeDetail } = await import('../src/app/range-view.js');
  const r = /** @type {any} */ ({ feedId: 'g', remainingFmKg: 13000, remainingDmKg: 3900, perDayFmKg: 1300, perDayDmKg: 390, basis: 'actual', daysLeft: 10, emptyOn: '2027-01-02', rationNames: [] });
  const groups = [{ groupId: 'k', name: 'Kühe', totalFmKg: 8000, days: 8 }, { groupId: 'r', name: '<b>Rinder', totalFmKg: 2400, days: 8 }];
  const usage = { rangeDays: 7, days: 8, from: '2026-12-16T06:00:00.000Z', to: '2026-12-24T06:00:00.000Z', totalFmKg: 10400, totalDmKg: 3120, entries: [], earlier: [], groups };
  const html = renderRangeDetail(r, { name: 'Gras', usage });
  assert.match(html, /Kühe.*8 Tagen.*1\.000 kg\/Tag/s);
  assert.match(html, /&lt;b&gt;Rinder/);
  assert.doesNotMatch(html, /Verbraucht im Zeitraum/);
  assert.match(renderRangeDetail(r, { name: 'Gras', usage: { ...usage, groups: groups.slice(0, 1) } }), /Verbraucht im Zeitraum/);
});
