// IOFC: Milcherlös − Futterkosten je laktierender Gruppe und für die ganze Herde
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, iofc, iofcByDay, iofcTable, iofcSeries, analysisSeries, validateAnalysis, masterDataChange } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const ymd = (d) => `2026-11-${String(d).padStart(2, '0')}`;

const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, lock: { id: 'lock', name: 'Lockfutter', dmFraction: 0.88, consumption: { input: 'amount' } } };
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' } };
const groups = { a: { id: 'a', lactating: true }, b: { id: 'b', lactating: true }, j: { id: 'j' } };
const animals = (g, count) => ev(EVENT_TYPES.masterDataChanged, '2026-10-01T08:00:00.000Z', { entity: 'feedGroup', entityId: g, changes: [{ field: 'animalCount', from: undefined, to: count }] });
const stored = (batchId, d, feedId, fmKg, pricePerT) => ev(EVENT_TYPES.batchStored, day(d), { feedId, storageId: 'fs1', fmKg, pricePerT }, batchId);
function feeding(d, groupId, count, byFeed) {
  const items = Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId }));
  const steps = Object.entries(byFeed).map(([feedId, fmKg]) => ({ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), fmKg }] }));
  const total = Object.values(byFeed).reduce((s, x) => s + x, 0);
  return ev(EVENT_TYPES.feedingCompleted, day(d, 7), { groupId, groupName: groupId, animalCount: count, hours: 24, items, steps, totals: { actualFmKg: total } });
}
const level = (d, h, fmKg) => ev(EVENT_TYPES.feedLevelRecorded, day(d, h), { feedId: 'lock', fmKg });
const milk = (from, to, payload) => ev(EVENT_TYPES.milkRecorded, day(to, 8), { from: ymd(from), to: ymd(to), source: 'tanker', ...payload });
const price = (month, ctPerKg) => ev(EVENT_TYPES.milkPriceSet, '2026-11-01T09:00:00.000Z', { month, ctPerKg });

const opts = { from: ymd(1), to: ymd(5), feeds, storages, groups, asOf: day(5, 8), today: ymd(5) };
const base = [animals('a', 40), animals('b', 20), animals('j', 15), stored('b1', 1, 'gras', 20000, 40), stored('b2', 1, 'lock', 1000, 100), level(1, 8, 1000),
  feeding(3, 'a', 40, { gras: 1000 }), feeding(3, 'b', 20, { gras: 500 }), feeding(3, 'j', 15, { gras: 300 }), feeding(3, 'a', 40, { lock: 100 }), level(5, 8, 400),
  ev(EVENT_TYPES.discardRecorded, day(2), { feedId: 'gras', batchId: 'b1', fmKg: 100, reason: 'Schimmel' })];

test('IOFC je Gruppe und Herde von Hand nachgerechnet, mit Fortschreibung und vorläufigem Preis', () => {
  // Milch 3000 kg am 3.–4. = je Tag 1500 (a 1000, b 500); 5. fortgeschrieben; Preis nur für Oktober (50 ct) → vorläufig
  const r = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)], opts);
  close(r.groups.a.milkKg, 3000);
  close(r.groups.a.revenueEur, 1500);
  close(r.groups.a.feedEur, 40 + 10);
  close(r.groups.a.iofcEur, 1450);
  assert.equal(r.groups.a.cowDays, 3 * 40); // nur Tage mit Milch (3.–5.)
  close(r.groups.a.perCowDayEur, 1450 / 120);
  close(r.groups.b.revenueEur, 750);
  close(r.groups.b.iofcEur, 730);
  close(r.groups.b.perCowDayEur, 730 / 60);
  assert.equal(r.groups.j, undefined);
  assert.equal(r.groups.a.milkDays, 3);
  assert.equal(r.groups.a.days, 3);
  assert.equal(r.groups.a.periodDays, 5);
  // Herde an Tagen mit Milch (3.–5.): Futter 82 (inkl. Jungvieh) + Verbrauch ohne Futteraufnahme 12,5 € je Tag am 3. und 4.;
  // Verwurf am 2. zählt nicht
  close(r.herd.milkKg, 4500);
  close(r.herd.revenueEur, 2250);
  close(r.herd.consumptionEur, 25);
  close(r.herd.lossEur, 0);
  close(r.herd.feedEur, 82 + 25);
  close(r.herd.iofcEur, 2250 - 107);
  assert.equal(r.carried, true);
  assert.equal(r.priceProvisional, true);
  assert.equal(r.provisional, true);
  assert.equal(r.groups.a.provisional, true);
  assert.equal(r.noPrice, false);
});

test('Milchpreis des Monats gilt ohne Markierung „vorläufig“', () => {
  const r = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)], opts);
  close(r.groups.a.revenueEur, 3000 * 0.4);
  assert.equal(r.groups.a.priceProvisional, false);
  assert.equal(r.priceProvisional, false);
  // Tag 5 ist fortgeschrieben, die Gruppe damit vorläufig
  assert.equal(r.groups.a.provisional, true);
  // Milch bis heute eingetragen: nichts vorläufig
  const full = iofc([...base, milk(3, 5, { totalKg: 4500 }), price('2026-11', 40)], opts);
  assert.equal(full.groups.a.carried, false);
  assert.equal(full.groups.a.provisional, false);
  assert.equal(full.provisional, false);
});

test('Ohne Milch oder ohne Milchpreis kein IOFC, mit Hinweis', () => {
  const noMilk = iofc([...base, price('2026-11', 40)], opts);
  assert.equal(noMilk.groups.a.iofcEur, null);
  assert.equal(noMilk.groups.a.perCowDayEur, null);
  assert.equal(noMilk.herd.iofcEur, null);
  close(noMilk.groups.a.feedEur, 0); // ohne Tage mit Milch zählt kein Futter
  const noPrice = iofc([...base, milk(3, 4, { totalKg: 3000 })], opts);
  assert.equal(noPrice.groups.a.iofcEur, null);
  assert.equal(noPrice.herd.iofcEur, null);
  assert.equal(noPrice.noPrice, true);
  close(noPrice.herd.milkKg, 4500);
});

test('Zeitraum ab morgen oder ohne laktierende Gruppe: leer', () => {
  const none = iofc(base, { ...opts, groups: { j: { id: 'j' } } });
  assert.deepEqual(none.groups, {});
  assert.equal(none.herd.iofcEur, null);
  const future = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)], { ...opts, from: ymd(7), to: ymd(9) });
  assert.equal(future.groups.a.days, 0);
  assert.equal(future.groups.a.iofcEur, null);
});

test('iofcByDay: Summe der Tage passt zum Zeitraum, Futterkosten je Tag', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)];
  const { days } = iofcByDay(events, opts);
  assert.equal(days.length, 5);
  close(days[2].groups.a.feedEur, 50); // 3.: Gras 40 + Lockfutter 10
  close(days[2].groups.b.feedEur, 20);
  close(days[1].herd.lossEur, 4); // Verwurf am 2.
  close(days.slice(2).reduce((s, d) => s + d.herd.feedEur, 0), iofc(events, opts).herd.feedEur); // Tage mit Milch: 3.–5.
  close(days.reduce((s, d) => s + d.groups.a.revenueEur, 0), 1500);
});

test('Freie Analyse: Milch und IOFC je Tag, nur je Tag wählbar', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)];
  const common = { from: ymd(1), to: ymd(5), granularity: 'day', feeds, storages, groups, asOf: day(5, 8), today: ymd(5) };
  const r = analysisSeries(events, { ...common, series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }, { metric: 'iofcHerd' }] });
  assert.deepEqual(r.series[0].values.slice(0, 2), [null, null]);
  close(r.series[0].values[2], 1500 / 60);
  close(r.series[0].values[4], 1500 / 60); // 5.: fortgeschrieben
  close(r.series[1].values[2], (750 - 70) / 60); // Futter der laktierenden Gruppen am 3.: 40 + 10 + 20
  close(r.series[1].values[3], 750 / 60);
  const days = iofcByDay(events, opts).days;
  close(r.series[2].values[2], days[2].herd.revenueEur - days[2].herd.feedEur);
  assert.equal(r.series[2].values[0], null);
  assert.equal(r.series[0].axis, 'left');
  assert.equal(r.series[1].axis, 'right'); // € auf der zweiten Achse
  // mit Gruppe: nur diese, Jungvieh ohne Wert
  const a = analysisSeries(events, { ...common, groupId: 'a', series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }] });
  close(a.series[0].values[2], 1000 / 40);
  close(a.series[1].values[2], (500 - 50) / 40);
  const j = analysisSeries(events, { ...common, groupId: 'j', series: [{ metric: 'milkPerCowDay' }] });
  assert.ok(j.series[0].values.every((v) => v === null));
  // ohne Milchpreis kein IOFC
  const noPrice = analysisSeries([...base, milk(3, 4, { totalKg: 3000 })], { ...common, series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }] });
  close(noPrice.series[0].values[2], 25);
  assert.ok(noPrice.series[1].values.every((v) => v === null));
  // Auswahl
  assert.deepEqual(validateAnalysis([{ metric: 'milkPerCowDay' }], 'day'), []);
  assert.match(validateAnalysis([{ metric: 'iofcHerd' }], 'feeding').join(), /nur je Tag/);
});

test('Aufteilung Mischration/Zufütterung, Summe aller laktierenden und Tabelle je Kuh, je Tag, je 100 kg', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
  const r = iofc(events, opts);
  // a: Mischration Gras 1000 kg FM (40 €, 300 kg TM) + Lockfutter 100 kg FM (10 €, 88 kg TM), keine Zufütterung
  close(r.groups.a.mixEur, 50);
  close(r.groups.a.supplementEur, 0);
  close(r.groups.a.mixDmKg, 388);
  close(r.groups.b.mixDmKg, 150);
  close(r.groups.a.mixDmByFeed.gras, 300);
  close(r.groups.a.mixDmByFeed.lock, 88);
  const l = /** @type {any} */ (r.lactating);
  close(l.milkKg, 4500);
  close(l.revenueEur, 1800);
  close(l.feedEur, 70);
  close(l.iofcEur, 1730);
  assert.equal(l.cowDays, 3 * 60); // Tage mit Milch: 3.–5.
  assert.equal(l.days, 3);
  assert.equal(l.milkDays, 3);
  assert.equal(l.periodDays, 5);
  close(l.perCowDayEur, 1730 / 180);
  assert.equal(l.carried, true);
  const t = Object.fromEntries(iofcTable(l, r.herd).map((x) => [x.key, x]));
  assert.equal(t.cows.perCow, 1);
  close(t.cows.perDay, 60);
  assert.equal(t.cows.per100, null);
  close(t.milk.perCow, 25);
  close(t.milk.perDay, 1500);
  assert.equal(t.milk.per100, null);
  close(t.mixDm.perCow, 538 / 180);
  close(t.mixDm.per100, 538 / 45);
  // aufklappbar: TM Mischration je Futtermittel, nach Menge absteigend, direkt nach mixDm
  const keys = iofcTable(l).map((x) => x.key + (x.feedId ? `:${x.feedId}` : ''));
  assert.deepEqual(keys.slice(2, 5), ['mixDm', 'mixDmFeed:gras', 'mixDmFeed:lock']);
  close(/** @type {number} */ (iofcTable(l)[3].perCow), 450 / 180);
  close(t.revenue.per100, 40);
  close(t.mixCost.perDay, 70 / 3);
  close(t.iofc.per100, 1730 / 45);
  // Herde an Tagen mit Milch: 1800 − (82 + 25)
  close(t.herdIofc.perDay, 1693 / 3);
  close(t.herdIofc.perCow, 1693 / 180);
  close(t.herdIofc.per100, 1693 / 45);
  // Ohne Milch: je 100 kg und IOFC null statt Division durch 0
  const none = iofc(base, opts);
  const tn = Object.fromEntries(iofcTable(/** @type {any} */ (none.lactating)).map((x) => [x.key, x]));
  assert.equal(tn.mixCost.per100, null);
  assert.equal(tn.iofc.perCow, null);
  assert.equal(tn.herdIofc, undefined);
  assert.equal(tn.mixCost.perDay, null); // keine Tage mit Milch
  // ohne laktierende Gruppe kein Wert
  assert.equal(iofc(base, { ...opts, groups: { j: { id: 'j' } } }).lactating, null);
});

test('Zufütterung von Hand: eigene Kosten und TM, nicht in der Mischration', () => {
  const md = (entity, before, after, at) => ev(EVENT_TYPES.masterDataChanged, at, masterDataChange({ entity, before, after }));
  const kf = { id: 'kf', name: 'Kraftfutter', dmFraction: 0.88 };
  const ration = {
    id: 'r', groupId: 'a', name: 'A', validFrom: '2026-10-01', refusalAllowance: 0, coGroups: [],
    items: [{ kind: 'feed', id: 'i-gras', feedId: 'gras', amount: { value: 40, basis: 'fm', per: 'animal' } }],
    sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'fixed' } }] },
    supplements: [{ id: 'z', groupId: 'a', feedId: 'kf', mode: 'manual', amount: { value: 2, basis: 'fm', per: 'animal' } }],
  };
  const events = [
    md('feed', undefined, kf, '2026-10-01T08:00:00.000Z'), md('feed', undefined, feeds.gras, '2026-10-01T08:00:00.000Z'),
    md('feedGroup', undefined, { id: 'a', name: 'A', animalCount: 10, lactating: true }, '2026-10-01T08:00:00.000Z'),
    md('ration', undefined, ration, '2026-10-31T23:00:00.000Z'),
    ev(EVENT_TYPES.batchStored, '2026-10-30T08:00:00.000Z', { feedId: 'kf', storageId: 'fs1', fmKg: 5000, pricePerT: 400 }, 'k1'),
    stored('b1', 1, 'gras', 20000, 40), feeding(1, 'a', 10, { gras: 400 }),
    milk(1, 2, { totalKg: 600 }), price('2026-11', 50),
  ];
  const r = iofc(events, { ...opts, feeds: { ...feeds, kf }, groups: { a: { id: 'a', lactating: true } }, from: ymd(1), to: ymd(2), today: ymd(2), asOf: day(2, 23) });
  const a = r.groups.a;
  // Zufütterung: 2 kg × 10 Tiere × 2 Tage × 0,40 €/kg = 16 €, 40 kg FM × 0,88 TM
  close(a.supplementEur, 16);
  close(a.supplementDmKg, 35.2);
  close(a.mixEur, 16);
  close(a.mixDmKg, 120);
  close(a.feedEur, a.mixEur + a.supplementEur);
  // Zufütterung als selbst erzeugt markiert (z. B. eigenes Getreide): nur Gras bleibt als Zukauf
  const o = iofc(events, { ...opts, feeds: { ...feeds, kf: { ...kf, homeGrown: true } }, groups: { a: { id: 'a', lactating: true } }, from: ymd(1), to: ymd(2), today: ymd(2), asOf: day(2, 23) }).groups.a;
  close(o.iofcPurchasedEur, o.revenueEur - 16);
});

test('iofcSeries: je Tag, Lücke ohne Milch oder Preis, vorläufig markiert; passt zur freien Analyse', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
  const r = iofc(events, opts);
  const all = iofcSeries(r.days);
  assert.deepEqual(all.map((x) => x.date), [1, 2, 3, 4, 5].map(ymd));
  assert.equal(all[0].perCowDayEur, null);
  assert.equal(all[0].provisional, false);
  close(/** @type {number} */ (all[2].perCowDayEur), (600 - 70) / 60);
  close(/** @type {number} */ (all[3].perCowDayEur), 10);
  assert.equal(all[3].provisional, false);
  assert.equal(all[4].provisional, true); // 5.: fortgeschrieben
  const a = iofcSeries(r.days, 'a');
  close(/** @type {number} */ (a[2].perCowDayEur), (400 - 50) / 40);
  const an = analysisSeries(events, { from: ymd(1), to: ymd(5), granularity: 'day', feeds, storages, groups, asOf: day(5, 8), today: ymd(5), series: [{ metric: 'iofcPerCowDay' }] });
  all.forEach((x, i) => (x.perCowDayEur === null ? assert.equal(an.series[0].values[i], null) : close(x.perCowDayEur, /** @type {number} */ (an.series[0].values[i]))));
  // ohne Milchpreis: alles null
  assert.ok(iofcSeries(iofc([...base, milk(3, 4, { totalKg: 3000 })], opts).days).every((x) => x.perCowDayEur === null));
});

test('Nur Tage mit Milch zählen: Futterkosten, Tiertage und Tage davor oder ohne Milch bleiben außen vor', () => {
  // Fütterung am 1. (vor der ersten Milch) und am 3.; Milch nur am 3. und 4., bis heute (5.) fortgeschrieben
  const events = [...base, feeding(1, 'a', 40, { gras: 1000 }), milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
  const r = iofc(events, opts);
  const a = r.groups.a;
  close(a.feedEur, 50); // nicht + 40 € vom 1.
  close(a.mixDmKg, 388);
  assert.equal(a.cowDays, 3 * 40);
  assert.equal(a.days, 3); // Tage mit Milch
  assert.equal(a.periodDays, 5);
  close(/** @type {number} */ (a.perCowDayEur), (3 * 1000 * 0.4 - 50) / 120); // 3 Tage × 1000 kg × 0,40 € − 50 €
  const l = /** @type {any} */ (r.lactating);
  assert.equal(l.cowDays, 3 * 60);
  const t = Object.fromEntries(iofcTable(l, r.herd).map((x) => [x.key, x]));
  close(t.cows.perDay, 60); // Ø Tierzahl an Tagen mit Milch
  close(t.milk.perDay, 1500); // je Tag mit Milch
  close(t.milk.perCow, 25);
  // Herde: Futterkosten nur an Tagen mit Milch (Verwurf am 2. und Futter am 1. zählen nicht)
  close(r.herd.feedEur, 82 + 25);
  assert.equal(r.herd.days, 3);
});

test('IOFC Zukauf: Kosten selbst erzeugter Futtermittel zählen nicht, in Mischration und Zufütterung', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
  const own = { ...feeds, gras: { ...feeds.gras, homeGrown: true } };
  const r = iofc(events, { ...opts, feeds: own });
  // a: Erlös 1200, Gras 40 € (eigen), Lockfutter 10 € (Zukauf); b: Erlös 600, nur Gras 20 €
  close(r.groups.a.homeGrownEur, 40);
  close(r.groups.a.iofcEur, 1150);
  close(r.groups.a.iofcPurchasedEur, 1190);
  close(r.groups.b.iofcPurchasedEur, 600);
  const l = /** @type {any} */ (r.lactating);
  close(l.iofcEur, 1730); // normaler IOFC unverändert
  close(l.iofcPurchasedEur, 1790);
  assert.equal(r.homeGrownMarked, true);
  const rows = iofcTable(l, r.herd);
  assert.deepEqual(rows.slice(-3).map((x) => x.key), ['iofc', 'iofcPurchased', 'herdIofc']);
  const p = rows[rows.length - 2];
  close(p.perCow, 1790 / 180);
  close(p.perDay, 1790 / 3);
  close(p.per100, 1790 / 45);
  // nichts markiert: alles Zukauf
  const none = iofc(events, opts);
  assert.equal(none.homeGrownMarked, false);
  close(/** @type {any} */ (none.lactating).iofcPurchasedEur, 1730);
  // ohne Milchpreis kein Wert
  assert.equal(iofc([...base, milk(3, 4, { totalKg: 3000 })], { ...opts, feeds: own }).groups.a.iofcPurchasedEur, null);
});
