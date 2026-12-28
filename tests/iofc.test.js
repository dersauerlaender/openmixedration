// IOFC: Milcherlös − Futterkosten je laktierender Gruppe und für die ganze Herde
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, iofc, iofcByDay, iofcTable, iofcSeries, analysisSeries, validateAnalysis, masterDataChange, groupAnimalsOn } from '../src/core/index.js';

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
/** Fütterung ab 0 Uhr Ortszeit für `hours` Stunden (Standard 3 volle Tage) */
function feeding(d, groupId, count, byFeed, hours = 72, at = new Date(Date.parse(day(d, 0)) - 3600_000).toISOString()) {
  const items = Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId }));
  const steps = Object.entries(byFeed).map(([feedId, fmKg]) => ({ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), fmKg }] }));
  const total = Object.values(byFeed).reduce((s, x) => s + x, 0);
  return ev(EVENT_TYPES.feedingCompleted, at, { groupId, groupName: groupId, animalCount: count, hours, items, steps, totals: { actualFmKg: total } });
}
const level = (d, h, fmKg) => ev(EVENT_TYPES.feedLevelRecorded, day(d, h), { feedId: 'lock', fmKg });
const milk = (from, to, payload) => ev(EVENT_TYPES.milkRecorded, day(to, 8), { from: ymd(from), to: ymd(to), source: 'tanker', ...payload });
const price = (month, ctPerKg) => ev(EVENT_TYPES.milkPriceSet, '2026-11-01T09:00:00.000Z', { month, ctPerKg });

const opts = { from: ymd(1), to: ymd(5), feeds, storages, groups, asOf: day(6, 0), today: ymd(6) };
/** Verbrauch ohne Futteraufnahme vom 3. bis 5. in € */
const REST = 25 + (12.5 * 16) / 24;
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
  // Herde an Tagen mit Milch (3.–5.): Futter 82 (inkl. Jungvieh) + Verbrauch ohne Futteraufnahme 12,5 € je Tag am 3. und 4.,
  // am 5. nach dem Stand um 8 Uhr für 16 h bis „jetzt“ geschätzt weiter (8,33 €);
  // Verwurf am 2. zählt nicht
  close(r.herd.milkKg, 4500);
  close(r.herd.revenueEur, 2250);
  close(r.herd.consumptionEur, REST);
  close(r.herd.lossEur, 0);
  close(r.herd.feedEur, 82 + REST);
  close(r.herd.iofcEur, 2250 - 82 - REST);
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
  close(days[2].groups.a.feedEur, 50 / 3); // Gras 40 + Lockfutter 10, für 72 h ab dem 3. auf drei Tage
  close(days[4].groups.a.feedEur, 50 / 3);
  close(days[2].groups.b.feedEur, 20 / 3);
  close(days[1].herd.lossEur, 4); // Verwurf am 2.
  close(days.slice(2).reduce((s, d) => s + d.herd.feedEur, 0), iofc(events, opts).herd.feedEur); // Tage mit Milch: 3.–5.
  close(days.reduce((s, d) => s + d.groups.a.revenueEur, 0), 1500);
});

test('Freie Analyse: Milch und IOFC je Tag, nur je Tag wählbar', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)];
  const common = { from: ymd(1), to: ymd(5), granularity: 'day', feeds, storages, groups, asOf: day(6, 0), today: ymd(6) };
  const r = analysisSeries(events, { ...common, series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }, { metric: 'iofcHerd' }] });
  assert.deepEqual(r.series[0].values.slice(0, 2), [null, null]);
  close(r.series[0].values[2], 1500 / 60);
  close(r.series[0].values[4], 1500 / 60); // 5.: fortgeschrieben
  close(r.series[1].values[2], (750 - 70 / 3) / 60); // Futter der laktierenden Gruppen 40 + 10 + 20, auf drei Tage
  close(r.series[1].values[3], (750 - 70 / 3) / 60);
  const days = iofcByDay(events, opts).days;
  close(r.series[2].values[2], days[2].herd.revenueEur - days[2].herd.feedEur);
  assert.equal(r.series[2].values[0], null);
  assert.equal(r.series[0].axis, 'left');
  assert.equal(r.series[1].axis, 'right'); // € auf der zweiten Achse
  // mit Gruppe: nur diese, Jungvieh ohne Wert
  const a = analysisSeries(events, { ...common, groupId: 'a', series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }] });
  close(a.series[0].values[2], 1000 / 40);
  close(a.series[1].values[2], (500 - 50 / 3) / 40);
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
  // Herde an Tagen mit Milch: 1800 − (82 + REST)
  close(t.herdIofc.perDay, (1800 - 82 - REST) / 3);
  close(t.herdIofc.perCow, (1800 - 82 - REST) / 180);
  close(t.herdIofc.per100, (1800 - 82 - REST) / 45);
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
    stored('b1', 1, 'gras', 20000, 40), feeding(1, 'a', 10, { gras: 400 }, 48),
    milk(1, 2, { totalKg: 600 }), price('2026-11', 50),
  ];
  const r = iofc(events, { ...opts, feeds: { ...feeds, kf }, groups: { a: { id: 'a', lactating: true } }, from: ymd(1), to: ymd(2), today: ymd(3), asOf: day(2, 23) });
  const a = r.groups.a;
  // Zufütterung: 2 kg × 10 Tiere × 2 Tage × 0,40 €/kg = 16 €, 40 kg FM × 0,88 TM
  close(a.supplementEur, 16);
  close(a.supplementDmKg, 35.2);
  close(a.mixEur, 16);
  close(a.mixDmKg, 120);
  close(a.feedEur, a.mixEur + a.supplementEur);
  // Zufütterung als selbst erzeugt markiert (z. B. eigenes Getreide): nur Gras bleibt als Zukauf
  const o = iofc(events, { ...opts, feeds: { ...feeds, kf: { ...kf, homeGrown: true } }, groups: { a: { id: 'a', lactating: true } }, from: ymd(1), to: ymd(2), today: ymd(3), asOf: day(2, 23) }).groups.a;
  close(o.iofcPurchasedEur, o.revenueEur - 16);
});

test('iofcSeries: je Tag, Lücke ohne Milch oder Preis, vorläufig markiert; passt zur freien Analyse', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
  const r = iofc(events, opts);
  const all = iofcSeries(r.days);
  assert.deepEqual(all.map((x) => x.date), [1, 2, 3, 4, 5].map(ymd));
  assert.equal(all[0].perCowDayEur, null);
  assert.equal(all[0].provisional, false);
  close(/** @type {number} */ (all[2].perCowDayEur), (600 - 70 / 3) / 60);
  close(/** @type {number} */ (all[3].perCowDayEur), (600 - 70 / 3) / 60);
  assert.equal(all[3].provisional, false);
  assert.equal(all[4].provisional, true); // 5.: fortgeschrieben
  const a = iofcSeries(r.days, 'a');
  close(/** @type {number} */ (a[2].perCowDayEur), (400 - 50 / 3) / 40);
  const an = analysisSeries(events, { from: ymd(1), to: ymd(5), granularity: 'day', feeds, storages, groups, asOf: day(6, 0), today: ymd(6), series: [{ metric: 'iofcPerCowDay' }] });
  all.forEach((x, i) => (x.perCowDayEur === null ? assert.equal(an.series[0].values[i], null) : close(x.perCowDayEur, /** @type {number} */ (an.series[0].values[i]))));
  // ohne Milchpreis: alles null
  assert.ok(iofcSeries(iofc([...base, milk(3, 4, { totalKg: 3000 })], opts).days).every((x) => x.perCowDayEur === null));
});

test('Nur Tage mit Milch zählen: Futterkosten, Tiertage und Tage davor oder ohne Milch bleiben außen vor', () => {
  // Fütterung am 1. (vor der ersten Milch) und am 3.; Milch nur am 3. und 4., bis heute (5.) fortgeschrieben
  const events = [...base, feeding(1, 'a', 40, { gras: 1000 }, 48), milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)];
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
  close(r.herd.feedEur, 82 + REST);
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

test('Fütterung für 48 h: Kosten nach Stunden auf die Tage, nicht alles am Fütterungstag', () => {
  // 48 h ab dem 1. und dem 3., 6 Uhr Ortszeit (5 Uhr UTC): 2. bis 4. voll gedeckt, der 1. erst ab 6 Uhr
  const at = (d) => day(d, 5);
  const one = { ...opts, groups: { a: { id: 'a', lactating: true } } };
  const events = [animals('a', 40), stored('b1', 1, 'gras', 20000, 40), feeding(1, 'a', 40, { gras: 4800 }, 48, at(1)), feeding(3, 'a', 40, { gras: 2400 }, 48, at(3)),
    milk(1, 5, { totalKg: 5000 }), price('2026-11', 40)];
  const { days } = iofcByDay(events, one);
  // 4800 kg = 192 € für 48 h → 4 €/h; 2400 kg = 96 € → 2 €/h
  assert.deepEqual(days.map((d) => Math.round(d.groups.a.mixEur * 1e6) / 1e6), [18 * 4, 24 * 4, 6 * 4 + 18 * 2, 24 * 2, 6 * 2]);
  assert.deepEqual(days.map((d) => d.groups.a.complete), [false, true, true, true, false]);
  const r = iofc(events, one);
  assert.equal(r.groups.a.days, 3);
  assert.equal(r.groups.a.periodDays, 5);
  close(r.groups.a.mixEur, 96 + 60 + 48);
  close(r.groups.a.revenueEur, 3 * 400);
  // Zeitraum beginnt mitten in der Fütterung: der Anteil von davor zählt mit
  close(iofc(events, { ...one, from: ymd(2), to: ymd(2) }).groups.a.mixEur, 96);
  close(/** @type {number} */ (iofcSeries(r.days)[1].perCowDayEur), (400 - 96) / 40);
});

test('Der laufende Tag zählt nie, auch wenn schon gefüttert ist', () => {
  const daily = [1, 2, 3].map((d) => feeding(d, 'a', 40, { gras: 1000 }, 24));
  const events = [animals('a', 40), stored('b1', 1, 'gras', 20000, 40), ...daily, milk(1, 2, { totalKg: 2000 }), price('2026-11', 40)];
  const r = iofc(events, { ...opts, groups: { a: { id: 'a', lactating: true } }, to: ymd(3), today: ymd(3), asOf: day(3, 20) });
  assert.deepEqual(iofcSeries(r.days).map((x) => x.perCowDayEur !== null), [true, true, false]);
  assert.equal(r.groups.a.days, 2);
  assert.equal(r.groups.a.periodDays, 2);
  close(r.groups.a.mixEur, 80);
});

test('Verspätet gefüttert bis 12 h: Kosten bis zur nächsten Fütterung, der Tag bleibt vollständig; längere Lücke nicht', () => {
  const run = (/** @type {string} */ second) => iofcByDay([animals('a', 40), stored('b1', 1, 'gras', 20000, 40), feeding(1, 'a', 40, { gras: 1000 }, 24),
    feeding(2, 'a', 40, { gras: 1000 }, 48, second), milk(1, 3, { totalKg: 3000 }), price('2026-11', 40)], { ...opts, groups: { a: { id: 'a', lactating: true } } }).days;
  // Nächste Fütterung am 2. um 6 Uhr statt 0 Uhr: 40 € auf 30 h
  const late = run(day(2, 5));
  assert.equal(late[1].groups.a.complete, true);
  close(late[0].groups.a.mixEur, (40 * 24) / 30);
  close(late[1].groups.a.mixEur, (40 * 6) / 30 + (40 * 18) / 48);
  // Erst um 13 Uhr: 13 h ohne Futter, der 2. zählt nicht
  const gap = run(day(2, 12));
  close(gap[0].groups.a.mixEur, 40);
  assert.equal(gap[1].groups.a.complete, false);
});

test('Zwei laktierende Gruppen, eine nicht gefüttert: kein Tag für „alle“ und die Herde', () => {
  const events = [animals('a', 40), animals('b', 20), stored('b1', 1, 'gras', 20000, 40), feeding(3, 'a', 40, { gras: 1000 }), milk(3, 5, { totalKg: 4500 }), price('2026-11', 40)];
  const r = iofc(events, opts);
  assert.equal(r.groups.a.days, 3);
  assert.equal(r.groups.b.days, 0);
  assert.equal(/** @type {any} */ (r.lactating).days, 0);
  assert.equal(r.herd.iofcEur, null);
});

test('Auf Vorrat gefüttert (36 h, dann 12 h): Die Kosten je Tag bleiben gleich', () => {
  const at7 = (/** @type {number} */ d) => day(d, 6);
  const list = [animals('a', 40), stored('b1', 1, 'gras', 50000, 40), feeding(1, 'a', 40, { gras: 1000 }, 24, at7(1)), feeding(2, 'a', 40, { gras: 1500 }, 36, at7(2)), feeding(3, 'a', 40, { gras: 500 }, 12, at7(3)),
    feeding(4, 'a', 40, { gras: 1000 }, 24, at7(4)), feeding(5, 'a', 40, { gras: 1000 }, 24, at7(5))];
  const { days } = iofcByDay(list, { ...opts, groups: { a: groups.a } });
  for (const d of [2, 3, 4]) close(days.find((x) => x.date === ymd(d)).groups.a.feedEur, 40);
});

test('ECM: Fett und Eiweiß aus Einträgen, sonst Gruppe; Tabelle je 100 kg ECM, IOFC je Kuh bleibt', () => {
  const list = [animals('a', 40), stored('b1', 1, 'gras', 50000, 40), ...[1, 2, 3, 4].map((d) => feeding(d, 'a', 40, { gras: 1000 }, 24, day(d, 0))), milk(1, 3, { totalKg: 3600 }), price('2026-11', 50)];
  const run = (/** @type {any[]} */ ev2, /** @type {any} */ g = {}) => iofc([...list, ...ev2], { ...opts, groups: { a: { ...groups.a, ...g } } }).groups.a;
  assert.equal(run([]).ecmKg, null, 'ohne Fett und Eiweiß keine Annahme');
  const std = run([], { milkFatPercent: 4, milkProteinPercent: 3.4 });
  close(std.ecmKg / std.milkKg, (38.5 * 4 + 24.2 * 3.4 + 16.5 * 4.8) / 100 / 3.15, 1e-9);
  close(std.ecmKg / std.milkKg, 1, 0.01);
  const rich = run([ev(EVENT_TYPES.milkAnalysed, day(3), { from: ymd(1), to: ymd(3), source: 'tanker', fatPercent: 5, proteinPercent: 3.8 })], { milkFatPercent: 4, milkProteinPercent: 3.4 });
  assert.ok(rich.ecmKg > rich.milkKg * 1.1);
  const real = iofcTable(rich), ecm = iofcTable(rich, undefined, { ecm: true });
  const row = (/** @type {any[]} */ t, /** @type {string} */ k) => t.find((x) => x.key === k);
  close(row(ecm, 'milk').perDay, rich.ecmKg / rich.days, 1e-9);
  close(row(ecm, 'iofc').per100, (row(real, 'iofc').per100 * rich.milkKg) / rich.ecmKg, 1e-9);
  assert.equal(row(ecm, 'iofc').perCow, row(real, 'iofc').perCow);
});

/** Gruppe a mit 50 Kühen vom 1. bis 6.11. täglich gefüttert (je Tag 100 €) und 1500 kg Milch am Tag zu 45 ct: 11,50 € IOFC je Kuh und Tag */
const daily = (/** @type {any[]} */ more = [], from = ymd(1)) => {
  const run = Array.from({ length: 7 }, (_, i) => feeding(i + 1, 'a', 50, { gras: 2500 }, 24));
  const events = [animals('a', 50), ev(EVENT_TYPES.batchStored, '2026-10-02T06:00:00.000Z', { feedId: 'gras', storageId: 'fs1', fmKg: 900000, pricePerT: 40 }, 'gross'), ...run, price('2026-11', 45), ...more];
  return { events, options: (/** @type {any} */ g) => ({ ...opts, groups: { a: groups.a, ...g }, from, to: ymd(6), asOf: day(8), today: ymd(8) }) };
};

test('Tage ohne Milchpreis zählen nicht als Verlust, sobald andere einen haben', () => {
  const october = Array.from({ length: 6 }, (_, i) => ev(EVENT_TYPES.feedingCompleted, new Date(Date.parse('2026-10-25T23:00:00.000Z') + i * 86_400_000).toISOString(), feeding(1, 'a', 50, { gras: 2500 }, 24).payload));
  const { events, options } = daily([...october, ev(EVENT_TYPES.milkRecorded, day(7), { from: '2026-10-26', to: ymd(6), source: 'tanker', totalKg: 12 * 1500 })], '2026-10-26');
  const r = iofc(events, options({}));
  for (const g of [r.groups.a, /** @type {any} */ (r.lactating)]) {
    assert.deepEqual([g.days, g.periodDays, g.noPrice], [6, 12, true]);
    close(g.milkKg, 9000);
    close(g.perCowDayEur, 11.5);
  }
  close(r.herd.iofcEur, 6 * 575);
});

test('Archivierte und leere laktierende Gruppen bekommen keine Milch und blockieren den IOFC nicht', () => {
  const total = milk(1, 6, { totalKg: 9000 });
  const archived = (/** @type {number} */ d, to = true) => ev(EVENT_TYPES.masterDataChanged, day(d), { entity: 'feedGroup', entityId: 'b', changes: [{ field: 'archived', to: to || undefined }] });
  const before = ev(EVENT_TYPES.masterDataChanged, '2026-10-20T08:00:00.000Z', { entity: 'feedGroup', entityId: 'b', changes: [{ field: 'archived', to: true }] });
  for (const more of [[animals('b', 20), before], [animals('b', 0)]]) {
    const { events, options } = daily([...more, total]);
    const r = iofc(events, options({ b: groups.b }));
    close(r.groups.a.milkKg, 9000);
    assert.equal(r.lactating?.days, 6);
    close(/** @type {any} */ (r.lactating).perCowDayEur, 11.5);
    close(r.herd.iofcEur, 6 * 575);
  }
  // Bis zum Archivieren hatte die Gruppe Milch, danach auch keine fortgeschriebene
  const own = [animals('b', 25), feeding(1, 'b', 25, { gras: 1250 }, 48), archived(3), milk(1, 2, { totalKg: 4500 })];
  const { events, options } = daily(own);
  const r = iofc(events, options({ b: groups.b }));
  close(r.groups.b.milkKg, 1500);
  assert.deepEqual([r.groups.b.days, r.lactating?.days], [2, 6]);
  // Wiederhergestellt gilt die alte Tierzahl
  const back = [animals('b', 25), archived(2), archived(4, false)];
  assert.deepEqual([1, 2, 3, 4].map((d) => groupAnimalsOn(back, 'b', ymd(d))), [25, 0, 0, 25]);
});
