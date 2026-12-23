// TS-Messung: Rechnung, Prüfung, Verlauf, Erinnerung, rückwirkende Geltung in Auswertungen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dmFromWeights, validateDmMeasurement, dmHistory, dmReminders, dmStatus, weatherExposedFeeds, makeEvent, EVENT_TYPES, feedingReport } from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, recordedAt = occurredAt) => makeEvent({ id: id(), type, deviceId: 'dev', occurredAt, recordedAt, payload });
const measured = (feedId, dmFraction, validFrom, extra = {}, recordedAt = validFrom) =>
  ev(EVENT_TYPES.dmMeasured, validFrom, { feedId, method: 'microwave', dmFraction, validFrom, ...extra }, recordedAt);

test('dmFromWeights: TS aus Nass- und Trockengewicht, mit Schale', () => {
  close(dmFromWeights({ wetG: 100, dryG: 32 }), 0.32);
  close(dmFromWeights({ wetG: 250, dryG: 182, tareG: 150 }), 0.32); // Schale 150 g, nass 100 g, trocken 32 g
});

test('validateDmMeasurement prüft Gewichte und Ergebnis', () => {
  assert.deepEqual(validateDmMeasurement({ feedId: 'gras2', method: 'microwave', wetG: 100, dryG: 32, validFrom: '2026-11-28T10:00:00.000Z' }, { feeds, now: '2026-11-28T12:00:00.000Z' }), []);
  const check = (m) => validateDmMeasurement({ feedId: 'gras2', method: 'microwave', validFrom: '2026-11-28T10:00:00.000Z', ...m }, { feeds, now: '2026-11-28T12:00:00.000Z' }).join();
  assert.match(check({ wetG: 100, dryG: 120 }), /trocken.*leichter/i);
  assert.match(check({ wetG: 0, dryG: 0 }), /Nassgewicht/);
  assert.match(check({ wetG: 100, dryG: 32, tareG: 100 }), /Schale/);
  assert.match(check({ feedId: 'weg', wetG: 100, dryG: 32 }), /Futtermittel/);
  assert.match(check({ wetG: 100, dryG: 32, validFrom: '2026-11-29T10:00:00.000Z' }), /Zukunft/);
  assert.match(check({ method: 'sonne', wetG: 100, dryG: 32 }), /Verfahren/);
  // Labor: TS direkt
  assert.deepEqual(validateDmMeasurement({ feedId: 'gras2', method: 'lab', dmFraction: 0.336, validFrom: '2026-11-20T10:00:00.000Z' }, { feeds, now: '2026-11-28T12:00:00.000Z' }), []);
  assert.match(validateDmMeasurement({ feedId: 'gras2', method: 'lab', dmFraction: 1.3, validFrom: '2026-11-20T10:00:00.000Z' }, { feeds, now: '2026-11-28T12:00:00.000Z' }).join(), /TS-Gehalt/);
});

test('dmHistory: neueste zuerst, stornierte ausgenommen', () => {
  const a = measured('gras2', 0.3, '2026-11-01T08:00:00.000Z');
  const b = measured('gras2', 0.32, '2026-11-15T08:00:00.000Z');
  const c = measured('ps', 0.22, '2026-11-15T08:00:00.000Z');
  const voided = measured('gras2', 0.5, '2026-11-20T08:00:00.000Z');
  const h = dmHistory([a, b, c, voided, ev(EVENT_TYPES.entryVoided, '2026-11-20T09:00:00.000Z', { eventId: voided.id })], 'gras2');
  assert.deepEqual(h.map((e) => e.payload.dmFraction), [0.32, 0.3]);
});

test('dmReminders: nur Futtermittel aus aktiven Rationen mit eingestelltem Abstand', () => {
  const master = {
    feed: { ...feeds, gras2: { ...feeds.gras2, dmIntervalDays: 7 }, ps: { ...feeds.ps, dmIntervalDays: 14 }, stroh: { ...feeds.stroh, dmIntervalDays: 7 } },
    feedGroup: { 'g-lakt': { id: 'g-lakt', name: 'Laktierende', animalCount: 60 } },
    ration: { r: lactatingRation() }, storage: {}, feedCategory: {}, device: {},
  };
  const events = [measured('gras2', 0.3, '2026-11-18T08:00:00.000Z'), measured('ps', 0.22, '2026-11-20T08:00:00.000Z')];
  const r = dmReminders({ events, master, today: '2026-11-28' });
  // Gras: 10 Tage alt bei 7 Tagen Abstand → fällig; PS: 8 von 14 → nicht fällig; Stroh in keiner Ration; FHK ohne Abstand
  assert.deepEqual(r.map((x) => [x.feedId, x.days]), [['gras2', 10]]);
  // Nie gemessen, aber Abstand eingestellt → fällig
  const never = dmReminders({ events: [], master, today: '2026-11-28' });
  assert.deepEqual(never.map((x) => [x.feedId, x.days]).sort(), [['gras2', null], ['ps', null]]);
});

test('Auswertung: rückwirkende Messung rechnet die TM älterer Fütterungen neu, ohne diese zu ändern', () => {
  const feeding = (at) => ev(EVENT_TYPES.feedingCompleted, at, {
    groupId: 'g', items: [{ itemId: 'i', feedId: 'gras2' }], feeds: { gras2: { name: 'Gras', dmFraction: 0.285 } },
    steps: [{ kind: 'load', itemId: 'i', readings: [{ fmKg: 1000 }] }], totals: {},
  });
  const f1 = feeding('2026-11-10T06:00:00.000Z');
  const f2 = feeding('2026-11-12T06:00:00.000Z');
  const later = '2026-11-14T10:00:00.000Z';
  const plain = feedingReport([f1, f2, measured('gras2', 0.33, '2026-11-11T00:00:00.000Z', {}, later)], { from: '2026-11-01', to: '2026-11-30' });
  close(plain.byFeed.gras2.dmKg, 2 * 285); // nicht rückwirkend: Fütterungen behalten ihren TS-Gehalt
  const retro = feedingReport([f1, f2, measured('gras2', 0.33, '2026-11-11T00:00:00.000Z', { retroactive: true }, later)], { from: '2026-11-01', to: '2026-11-30' });
  close(retro.byFeed.gras2.dmKg, 285 + 330); // nur die Fütterung ab dem 11.11.
  assert.equal(retro.dmAdjusted, true);
  assert.equal(f2.payload.feeds.gras2.dmFraction, 0.285);
});

test('Schätzung: TS direkt mit Pflichtgrund (Regen, Sonne oder eigener Text)', () => {
  const base = { feedId: 'gras2', method: 'estimate', dmFraction: 0.27, validFrom: '2026-11-28T10:00:00.000Z' };
  const check = (m) => validateDmMeasurement({ ...base, ...m }, { feeds, now: '2026-11-28T12:00:00.000Z' }).join();
  assert.equal(check({ reason: 'rain' }), '');
  assert.equal(check({ reason: 'sun', storageId: 's1', source: 'manual' }), '');
  assert.match(check({}), /Grund/);
  assert.match(check({ reason: 'hagel' }), /Grund/);
  assert.match(check({ reason: 'other' }), /Grund/);
  assert.match(check({ reason: 'other', reasonText: '  ' }), /Grund/);
  assert.equal(check({ reason: 'other', reasonText: 'Folie offen' }), '');
  assert.match(check({ reason: 'rain', dmFraction: 0 }), /TS-Gehalt/);
});

test('dmStatus: aktueller TS-Gehalt mit letzter Messung oder Schätzung und deren Alter', () => {
  const f = { ...feeds.gras2, dmFraction: 0.27 };
  // ohne Messung: nur der Wert aus den Stammdaten
  assert.deepEqual(dmStatus([], f, '2026-11-28'), { dmFraction: 0.27, kind: 'masterdata', ageDays: null });
  const m = measured('gras2', 0.3, '2026-11-20T08:00:00.000Z');
  const e = measured('gras2', 0.27, '2026-11-27T08:00:00.000Z', { method: 'estimate', reason: 'rain', storageId: 's1' });
  const s = dmStatus([m, e], f, '2026-11-28');
  assert.deepEqual(s, { dmFraction: 0.27, kind: 'estimated', ageDays: 1, method: 'estimate', reason: 'rain', reasonText: undefined, validFrom: '2026-11-27T08:00:00.000Z' });
  const same = { ...f, dmFraction: 0.3 };
  assert.equal(dmStatus([m], same, '2026-11-28').kind, 'measured');
  assert.equal(dmStatus([m], same, '2026-11-28').ageDays, 8);
});

test('dmStatus: nach der Messung von Hand geänderter TS gilt nicht als gemessen, die Messung bleibt genannt', () => {
  const m = measured('gras2', 0.29, '2026-11-20T08:00:00.000Z');
  const s = dmStatus([m], { ...feeds.gras2, dmFraction: 0.35 }, '2026-11-29');
  assert.equal(s.kind, 'changed');
  assert.equal(s.dmFraction, 0.35);
  assert.equal(s.lastMeasured, 0.29);
  assert.equal(s.ageDays, 9);
  // Rundung beim Speichern des Formulars (28,53 % → 28,5 %) ist keine Änderung
  assert.equal(dmStatus([measured('gras2', 0.2853, '2026-11-20T08:00:00.000Z')], { ...feeds.gras2, dmFraction: 0.285 }, '2026-11-29').kind, 'measured');
});

test('weatherExposedFeeds: Futtermittel mit Bestand in wetteroffenen Lagern', () => {
  const stock = { batches: {
    b1: { feedId: 'gras2', storageId: 'aussen', empty: false },
    b2: { feedId: 'ps', storageId: 'halle', empty: false },
    b3: { feedId: 'mais', storageId: 'aussen', empty: true },
  } };
  const master = { storage: { aussen: { id: 'aussen', weatherExposed: true }, halle: { id: 'halle' } } };
  assert.deepEqual(weatherExposedFeeds(stock, master), { gras2: ['aussen'] });
});
