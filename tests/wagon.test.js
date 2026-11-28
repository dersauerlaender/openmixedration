// Rest im Wagen: aus Fütterungen berechnet, später entladen, verwerfen oder in die nächste Mischung übernehmen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, buildManualFeedingPayload, restComposition, wagonContents, validateWagonAction,
  feedingGroupShares, feedingReport, carriedOverEntry,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0194b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (h) => `2026-11-28T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, payload, h) => makeEvent({ id: id(), type, deviceId: 'd', occurredAt: at(h), recordedAt: at(h), payload });

/** Fütterung der Laktierenden mit Kälbern: 3634,55 kg geladen, 120 + 3474,55 entladen, 40 kg bleiben im Wagen */
function feedingWithRest(h = 6) {
  const p = buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, groupName: 'Laktierende', setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24 }, amounts: { s1: 640, s2: 3.55, s3: 1871, s4: 885, s5: 235 }, completedAt: at(h), newId: id });
  p.groups = [{ groupId: 'g-lakt', groupName: 'Laktierende', animalCount: 60, refusalAllowance: 0.06, targetFmKg: 3500 }, { groupId: 'g-kalb', groupName: 'Kälber', animalCount: 11, refusalAllowance: 0, targetFmKg: 120 }];
  p.unloads = [{ id: 'u1', groupId: 'g-kalb', fmKg: 120 }, { id: 'u2', groupId: 'g-lakt', fmKg: 3474.55 }];
  p.wagonRemainderFmKg = 40;
  return ev(EVENT_TYPES.feedingCompleted, p, h);
}

test('Zusammensetzung eines Rests: Anteile der Futtermittel in FM und TS-Gehalt der Mischung', () => {
  const p = feedingWithRest().payload;
  const c = restComposition(p);
  close(c.components.reduce((s, x) => s + x.share, 0), 1);
  const gras = c.components.find((x) => x.feedId === 'gras2');
  close(gras.share, 2511 / 3634.55);
  close(gras.dmFraction, 0.285);
  close(c.dmFraction, p.totals.actualDmKg / p.totals.actualFmKg);
});

test('Wageninhalt: Rest der letzten Fütterung, vermindert um späteres Entladen und Verwurf', () => {
  const f = feedingWithRest();
  let w = wagonContents([f]);
  assert.equal(w.length, 1);
  close(w[0].fmKg, 40);
  assert.equal(w[0].sourceFeedingId, f.id);
  const u = ev(EVENT_TYPES.wagonUnloaded, { sourceFeedingId: f.id, groupId: 'g-jung', groupName: 'Rinder jung', animalCount: 9, fmKg: 30 }, 7);
  close(wagonContents([f, u])[0].fmKg, 10);
  const d = ev(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: f.id, fmKg: 10 }, 8);
  assert.deepEqual(wagonContents([f, u, d]), []);
  // Storno eines Entladens: der Rest ist wieder da
  const v = ev(EVENT_TYPES.entryVoided, { eventId: u.id }, 9);
  close(wagonContents([f, u, d, v])[0].fmKg, 30);
  // Stornierte Fütterung hinterlässt keinen Rest
  const fv = ev(EVENT_TYPES.feedingVoided, { feedingId: f.id }, 9);
  assert.deepEqual(wagonContents([f, fv]), []);
});

test('Übernahme in die nächste Mischung leert den Rest der vorigen Fütterung', () => {
  const f = feedingWithRest(6);
  const w = wagonContents([f]);
  const entry = carriedOverEntry(w[0]);
  close(entry.fmKg, 40);
  assert.equal(entry.sourceFeedingId, f.id);
  const next = feedingWithRest(18);
  next.payload.carriedOver = [entry];
  next.payload.wagonRemainderFmKg = 0;
  assert.deepEqual(wagonContents([f, next]), []);
});

test('Aktion am Rest prüfen: Menge größer 0 und höchstens der Rest', () => {
  const w = wagonContents([feedingWithRest()])[0];
  assert.deepEqual(validateWagonAction(w, { fmKg: 40 }), []);
  assert.match(validateWagonAction(w, { fmKg: 0 }).join(), /Menge/);
  assert.match(validateWagonAction(w, { fmKg: 45 }).join(), /mehr als/);
  assert.match(validateWagonAction(w, { fmKg: 20, groupId: '' }).join(), /Gruppe/);
});

test('Auswertung: später entladener Rest zählt für die Gruppe, verworfener als Verlust', () => {
  const f = feedingWithRest();
  const u = ev(EVENT_TYPES.wagonUnloaded, { sourceFeedingId: f.id, groupId: 'g-jung', groupName: 'Rinder jung', animalCount: 9, fmKg: 30 }, 7);
  const d = ev(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: f.id, fmKg: 10, reason: 'Rest im Wagen' }, 8);
  const rep = feedingReport([f, u, d], { from: '2026-11-28', to: '2026-11-28' });
  close(rep.byGroup['g-jung'].fmKg, 30);
  close(rep.byGroup['g-kalb'].fmKg, 120);
  // Gesamtmenge ohne den verworfenen Rest
  close(rep.totals.fmKg, 3634.55 - 10);
  close(rep.losses.discardFmKg, 10);
  const jung = feedingReport([f, u, d], { from: '2026-11-28', to: '2026-11-28', groupId: 'g-jung' });
  close(jung.totals.fmKg, 30);
});

test('Auswertung: übernommener Rest zählt in der neuen Fütterung mit seiner Zusammensetzung, nicht doppelt', () => {
  const f = feedingWithRest(6);
  const next = feedingWithRest(18);
  next.payload.carriedOver = [carriedOverEntry(wagonContents([f])[0])];
  next.payload.unloads = [{ id: 'x1', groupId: 'g-kalb', fmKg: 120 }, { id: 'x2', groupId: 'g-lakt', fmKg: 3554.55 }];
  next.payload.wagonRemainderFmKg = 0;
  const rep = feedingReport([f, next], { from: '2026-11-28', to: '2026-11-28' });
  close(rep.totals.fmKg, 3634.55 * 2);
  const shares = feedingGroupShares(next.payload);
  close(shares.reduce((s, g) => s + g.fmKg, 0), 3674.55);
  close(rep.byGroup['g-lakt'].fmKg, 3474.55 + 3554.55);
});

test('Protokoll: Aktionen am Rest gehören zu den Fütterungen', async () => {
  const { journalEntries } = await import('../src/core/index.js');
  const f = feedingWithRest();
  const d = ev(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: f.id, fmKg: 10 }, 8);
  assert.equal(journalEntries([f, d]).find((x) => x.event.id === d.id).category, 'feeding');
});

test('Fütterung mit übernommenem Rest: Rest im Wagen danach = geladen + übernommen − entladen', async () => {
  const { startLoading, addReading, completeStep, startTimer, stopTimer, buildFeedingCompletedPayload, startUnloading, addUnloadReading } = await import('../src/core/index.js');
  const ration = lactatingRation();
  // Einfache Waage startet mit 40 kg Rest im Wagen
  let s = startLoading({ scaleMode: 'cumulative', startReading: 40 });
  s = completeStep(addReading(s, ration, { id: 'a', value: 680, at: at(1) }), ration, 's1', at(1));
  for (const st of ['s2', 's3', 's4', 's5', 's6']) s = completeStep(s, ration, st, at(1));
  s = stopTimer(startTimer(s, ration, 's7', at(1)), ration, 's7', at(1));
  const carried = carriedOverEntry(wagonContents([feedingWithRest()])[0]);
  let u = startUnloading({ scaleMode: 'cumulative', startReading: 680, loadedFmKg: 680, groups: [{ groupId: 'g-lakt', targetFmKg: 680 }] });
  u = addUnloadReading(u, { id: 'x', groupId: 'g-lakt', value: 5, at: at(2) });
  const p = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: 'L', setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 40 }, session: s, startedAt: at(0), completedAt: at(3), carriedOver: [carried], unloading: u });
  close(p.totals.actualFmKg, 640);
  close(p.carriedOver[0].fmKg, 40);
  close(p.wagonRemainderFmKg, 5);
});
