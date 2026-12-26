// Reichweite mit geänderter Ration (erfundene Mengen)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalState, rangeChanges, stockCaps } from '../src/core/index.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const asOf = '2026-12-01T11:00:00.000Z';
const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, ps: { id: 'ps', name: 'Schnitzel', dmFraction: 0.25 }, mais: { id: 'mais', name: 'Mais', dmFraction: 0.35 }, mlf: { id: 'mlf', name: 'Kraftfutter', dmFraction: 0.9 }, frei: { id: 'frei', name: 'Ohne Lager', dmFraction: 0.5, stockTracked: false } };
/** Mengen in kg TM je Tier @param {Record<string, number>} dm @param {any} [more] */
const ration = (dm, more = {}) => ({ id: 'r', name: 'R', groupId: 'a', validFrom: '2026-11-01', refusalAllowance: 0,
  items: Object.entries(dm).map(([feedId, value]) => ({ id: `i-${feedId}`, kind: 'feed', feedId, amount: { value, basis: 'dm', per: 'animal' } })),
  sequence: { free: false, timing: false, steps: Object.keys(dm).map((f) => ({ id: `s-${f}`, kind: 'load', itemId: `i-${f}`, quantity: { type: 'fixed' } })) }, ...more });
const feedGroup = { a: { id: 'a', name: 'Kühe', animalCount: 50 }, b: { id: 'b', name: 'Rinder', animalCount: 20 } };
const range = (feedId, remainingDmKg, perDayDmKg, more = {}) => ({ feedId, remainingDmKg, remainingFmKg: remainingDmKg / feeds[feedId].dmFraction, perDayDmKg, perDayFmKg: perDayDmKg / feeds[feedId].dmFraction, ...more });
const stock = { feeds: { mais: { remainingFmKg: 100000, remainingDmKg: 35000 } } };
const active = ration({ gras: 10, ps: 4 });
const run = (now, { ranges, before = active, rations = [active], measured = [], activeMeasured = [], current = active } = /** @type {any} */ ({})) => Object.fromEntries(rangeChanges({ ranges, stock, feeds, today: '2026-12-01', asOf,
  master: /** @type {any} */ ({ feed: feeds, feedGroup, ration: Object.fromEntries(rations.map((r) => [r.id, r])) }), now: { ration: now, measured }, before: { ration: before, measured: activeMeasured }, active: current && { ration: current, measured: activeMeasured } }).map((x) => [x.feedId, x]));

test('Verbrauch nach Plan: Reichweite im Verhältnis der Mengen, Unverändertes fehlt', () => {
  const r = run(ration({ gras: 8, ps: 4 }), { ranges: [range('gras', 40000, 520), range('ps', 6000, 200)] });
  assert.deepEqual(Object.keys(r), ['gras']);
  near(r.gras.before.daysLeft, 40000 / 520);
  near(r.gras.now.daysLeft, 40000 / (520 * 0.8));
  assert.equal(r.gras.before.emptyOn, '2027-02-16');
});

test('Andere Gruppen fressen weiter; wegfallendes Futter wird nicht mehr verbraucht', () => {
  const rinder = ration({ gras: 5 }, { id: 'q', groupId: 'b' });
  const r = run(ration({ gras: 0.001, mais: 10 }), { rations: [active, rinder], ranges: [range('gras', 40000, 600), range('ps', 6000, 200)] });
  near(r.gras.now.perDayDmKg, 100.05);
  assert.deepEqual([r.ps.now.daysLeft, r.ps.now.emptyOn], [null, null]);
  // Neues Futter aus dem Lager
  near(r.mais.now.daysLeft, 35000 / 500);
  assert.equal(r.mais.before.daysLeft, null);
  assert.equal(Object.keys(r)[0], 'mais');
});

test('Verbrauch weit über dem Plan: nur der geplante Teil ändert sich', () => {
  near(run(ration({ gras: 5, ps: 4 }), { ranges: [range('gras', 40000, 900)] }).gras.now.perDayDmKg, 650);
});

test('Austauschbare Futtermittel zählen zusammen, Futter ohne Lagerführung nicht', () => {
  const pooled = { ...range('gras', 40000, 500), feedId: '@range:Silage', name: 'Silage', members: [range('gras', 20000, 500), range('mais', 20000, 0)] };
  const r = run(ration({ gras: 5, mais: 5.5, ps: 4, frei: 1 }), { ranges: [pooled] });
  assert.deepEqual(Object.keys(r), ['@range:Silage']);
  near(r['@range:Silage'].now.perDayDmKg, 525);
});

test('Gemessene Zufütterung ist der Ausgangspunkt, geänderte Menge gilt wie eingegeben', () => {
  const station = (kg) => ration({ gras: 10, ps: 4 }, { supplements: [{ id: 'z', groupId: 'a', feedId: 'mlf', mode: 'station', amount: { value: kg, basis: 'dm', per: 'animal' } }] });
  const saved = station(3);
  const r = run(station(5), { current: saved, before: saved, rations: [saved], activeMeasured: [{ feedId: 'mlf', fmKg: 4, plannedFmKg: 3 }], ranges: [range('mlf', 10000, 200)] });
  near(r.mlf.before.perDayDmKg, 200);
  near(r.mlf.now.perDayDmKg, 250);
});

test('Künftige und auslaufende Mengen: heute kein Verbrauch, im Übergang zählt die Menge danach', () => {
  const r = run(ration({ gras: 10, mais: 4 }), { ranges: [range('mais', 20000, 500, { startsOn: '2027-01-01' }), range('ps', 6000, 50, { transition: { fullFrom: '2026-12-05', afterPerDayFmKg: 800 } })] });
  near(r.mais.now.perDayDmKg, 200);
  assert.equal(r.mais.before.daysLeft, null);
  near(r.ps.before.perDayDmKg, 200);
});

test('Vorratsziel: fehlende Menge, nötiger Anteil und Bewertung im Lager', () => {
  // 1.12. 12 Uhr bis 1.3. 0 Uhr = 89,5 Tage
  const withGoal = (until) => ({ ...feeds, gras: { ...feeds.gras, lastUntil: until } });
  const input = (until, r = range('gras', 40000, 500)) => ({ ranges: [r], stock, feeds: withGoal(until), today: '2026-12-01', asOf, master: /** @type {any} */ ({ feed: feeds, feedGroup, ration: { r: active } }), active: { ration: active, measured: [] } });
  const same = { ration: active, measured: [] };
  const [row] = rangeChanges({ ...input('2027-03-01'), now: { ration: ration({ gras: 8, ps: 4 }), measured: [] }, before: same });
  near(row.before.missingFmKg, (500 * 89.5 - 40000) / 0.3, 1e-3);
  assert.equal(row.now.missingFmKg, 0);
  assert.equal(row.until, '2027-03-01');
  // Mit Ziel steht das Futter auch ohne Änderung dabei
  assert.equal(rangeChanges({ ...input('2027-03-01'), now: same, before: same }).length, 1);
  const [cap] = stockCaps(input('2027-03-01'), same);
  near(cap.maxShare, 40000 / 89.5 / 500);
  // Verbrauch weit über dem Plan: der Rest läuft weiter
  near(stockCaps(input('2027-03-01', range('gras', 40000, 650)), same)[0].maxShare, (40000 / 89.5 - 150) / 500);
  // Vergangenes Ziel zählt nicht
  assert.deepEqual(stockCaps(input('2026-12-01'), same), []);
  const state = /** @type {any} */ (goalState(range('gras', 40000, 500), withGoal('2027-03-01'), '2026-12-01', asOf));
  assert.equal(state.ok, false);
  near(state.restFmKg, (40000 - 500 * 89.5) / 0.3, 1e-3);
  assert.equal(goalState(range('ps', 1, 1), withGoal('2027-03-01'), '2026-12-01', asOf), null);
  // Austauschbare: das späteste Ziel gilt
  const pooled = { ...range('gras', 40000, 500), members: [{ feedId: 'gras' }, { feedId: 'mais' }] };
  assert.equal(goalState(pooled, { ...withGoal('2027-01-01'), mais: { ...feeds.mais, lastUntil: '2027-02-01' } }, '2026-12-01', asOf)?.until, '2027-02-01');
});
