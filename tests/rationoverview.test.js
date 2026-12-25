// Kennzahlen beim Gestalten einer Ration: TM, Anteile, TS der Mischung und Kosten je Tier und Tag
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStock, makeEvent, EVENT_TYPES, planningPrices, rationOverview } from '../src/core/index.js';
import { renderRationOverview } from '../src/app/ration-overview.js';
import { feeds, heiferRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const dm = (value) => ({ value, basis: 'dm', per: 'animal' });
const item = (id, feedId, amount) => ({ kind: 'feed', id, feedId, amount });
const ration = (extra = {}) => ({ id: 'r', groupId: 'g', name: 'R', validFrom: '2026-01-01', refusalAllowance: 0.06, items: [item('g', 'gras2', dm(12)), item('p', 'ps', dm(3)), item('k', 'af', dm(3))], sequence: { free: false, timing: false, steps: [] }, ...extra });
const prices = { gras2: 150, ps: 200, af: 400, stroh: 100 };

test('Je Tier und Tag ohne Restfutter-Zuschlag: TM, FM, Anteile, TS der Mischung und Kosten', () => {
  const o = rationOverview(ration(), feeds, prices);
  close(o.dmKg, 18);
  close(o.fmKg, 12 / 0.285 + 3 / 0.22 + 3 / 0.88);
  close(o.dmFraction, 18 / o.fmKg);
  close(o.rows[0].dmShare, 12 / 18);
  close(o.eur, 12 * 0.15 + 3 * 0.2 + 3 * 0.4);
  assert.equal(o.unpriced, 0);
});

test('Ohne Preis bleiben die Kosten der Position offen und werden gezählt; unvollständige Positionen zählen nicht mit', () => {
  const r = ration();
  r.items.push(item('x', '', dm(2)), item('y', 'stroh', { value: NaN, basis: 'dm', per: 'animal' }));
  const o = rationOverview(r, feeds, { af: 400 });
  assert.deepEqual(o.rows.map((x) => x.eur === null), [true, true, false]);
  close(o.eur, 1.2);
  assert.equal(o.unpriced, 2);
  assert.equal(o.open, 2);
  assert.equal(rationOverview({ ...r, items: [] }, feeds, prices), null);
});

test('Zufütterung nur der Hauptgruppe und getrennt von der Mischung', () => {
  const s = (groupId) => ({ id: `s-${groupId}`, feedId: 'af', groupId, mode: 'station', amount: { value: 2, basis: 'fm', per: 'animal' } });
  const o = rationOverview(ration({ supplements: [s('g'), s('andere')] }), feeds, prices);
  assert.equal(o.supplements.length, 1);
  close(o.dmKg, 18);
  close(o.supplementDmKg, 1.76);
  close(o.supplementEur, 1.76 * 0.4);
});

test('Freie Kategorie: Mittel der Preise, ohne Preis für eines der Futtermittel bleibt sie offen', () => {
  const o = rationOverview(heiferRation(), feeds, { ecken: 100, ballen: 200, stroh: 100 });
  close(o.rows[0].dmKg, 10);
  close(o.rows[0].eur, 1.5);
  assert.equal(rationOverview(heiferRation(), feeds, { ecken: 100, stroh: 100 }).rows[0].eur, null);
});

test('Weide kürzt die Mischung auch in den Kennzahlen', () => {
  const o = rationOverview(ration({ pasture: [{ groupId: 'g', hoursPerDay: 6, quality: 'medium', dmKgPerAnimal: 6 }], pastureEffect: { mode: 'even' } }), feeds, prices);
  close(o.dmKg, 12);
  assert.equal(o.pasture.dmKg, 6);
});

test('Preis zum Planen: nächste Charge, sonst die zuletzt eingelagerte mit Preis; „zusammen“ nach TM-Anteil', () => {
  let n = 0;
  const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
  const stored = (day, feedId, extra) => makeEvent({ id: id(), type: EVENT_TYPES.batchStored, deviceId: 'dev', occurredAt: `2026-11-0${day}T06:00:00.000Z`, recordedAt: `2026-11-0${day}T06:00:00.000Z`, payload: { feedId, storageId: 'fs1', fmKg: 1000, ...extra } });
  const all = { ...feeds, mix: { id: 'mix', name: 'Mix', dmFraction: 0.3, components: [{ feedId: 'gras2', name: '', share: 0.5, dmFraction: 0.2 }, { feedId: 'af', name: '', share: 0.5, dmFraction: 0.6 }] } };
  const stock = computeStock([stored(1, 'gras2', { pricePerT: 57 }), stored(2, 'gras2', { pricePerT: 28.5 }), stored(1, 'ps', {}), stored(2, 'ps', { pricePerT: 44 }), stored(3, 'af', { pricePerTDm: 400 }), stored(3, 'stroh', {})], { feeds: all, storages: { fs1: { id: 'fs1', name: 'Fahrsilo 1' } }, asOf: '2026-12-01T00:00:00.000Z' });
  const p = planningPrices(stock, all);
  close(p.gras2, 200);
  close(p.ps, 200);
  close(p.af, 400);
  assert.equal(p.stroh, undefined);
  close(p.mix, (0.2 * 200 + 0.6 * 400) / 0.8);
});

test('Anzeige: „bisher“ nur bei einer Änderung, weggefallene Futtermittel werden genannt', () => {
  const master = /** @type {any} */ ({ feed: feeds, feedCategory: {} });
  const before = rationOverview(ration(), feeds, prices);
  assert.doesNotMatch(renderRationOverview(before, before, master, 'Alt'), /bisher/);
  const now = rationOverview(ration({ items: [item('g', 'gras2', dm(13)), item('p', 'ps', dm(3))] }), feeds, prices);
  const html = renderRationOverview(now, before, master, 'Alt <1>');
  assert.match(html, /−2,0 kg zu bisher/);
  assert.match(html, /Ausgleichsfutter<br><span class="small">nicht mehr dabei/);
  assert.match(html, /Alt &lt;1&gt;/);
});
