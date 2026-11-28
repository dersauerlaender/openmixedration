// TS-Gehalt während einer laufenden Beladung ändern
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  feedingTargets,
  startLoading,
  addReading,
  completeStep,
  reopenStep,
  evaluateLoading,
  changeDmFraction,
  sessionFeeds,
  feedsInOpenSteps,
  buildFeedingCompletedPayload,
  startTimer,
  stopTimer,
} from '../src/core/index.js';
import { feeds, lactatingRation, heiferRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const at = (s = 0) => `2026-11-28T06:00:${String(s).padStart(2, '0')}.000Z`;
const step = (e, id) => e.steps.find((s) => s.stepId === id);

/** Laktierenden-Ration, Gras 2. Schnitt aber in kg TM je Tier (wie es das Konzept als Standard vorsieht) */
function dmRation() {
  const r = lactatingRation();
  r.items = r.items.map((i) => (i.kind === 'feed' && i.feedId === 'gras2' ? { ...i, amount: { value: 11, basis: 'dm', per: 'animal' } } : i));
  return r;
}

/** Ziele und Auswertung mit den Futtermitteln der Sitzung */
function evaluate(session, ration) {
  const f = sessionFeeds(session, feeds);
  const targets = feedingTargets(ration, f, { animalCount: 60, refusalAllowance: 0.06 });
  return { targets, e: evaluateLoading(session, ration, f, targets) };
}

test('Ein neuer TS-Gehalt ändert das FM-Ziel offener Schritte eines TM-Futtermittels', () => {
  const ration = dmRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  const fm285 = (11 * 60 * 1.06) / 0.285;
  close(step(evaluate(session, ration).e, 's3').target.fmKg, fm285 - 600); // s1 noch nicht geladen: Mitte des Bereichs

  session = addReading(session, ration, { id: 'a', value: 640, at: at(1) });
  session = completeStep(session, ration, 's1', at(2));
  session = changeDmFraction(session, ration, 'gras2', 0.31, at(3));

  const { e } = evaluate(session, ration);
  const fm31 = (11 * 60 * 1.06) / 0.31;
  close(step(e, 's3').target.fmKg, fm31 - 640);
  // Das bereits geladene FM von s1 bleibt, gerechnet wird es mit dem neuen TS-Gehalt
  close(step(e, 's1').actualFmKg, 640);
  close(step(e, 's1').actualDmKg, 640 * 0.31);
  assert.equal(sessionFeeds(session, feeds).gras2.dmFraction, 0.31);
  // Die übergebenen Futtermittel werden nicht verändert
  assert.equal(feeds.gras2.dmFraction, 0.285);
});

test('Bei einer FM-Vorgabe bleibt das FM-Ziel, nur die TM ändert sich', () => {
  const ration = lactatingRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  const before = evaluate(session, ration).targets.items.find((i) => i.itemId === 'i-ps');
  session = changeDmFraction(session, ration, 'ps', 0.25, at(1));
  const after = evaluate(session, ration).targets.items.find((i) => i.itemId === 'i-ps');
  close(after.fmKg, before.fmKg);
  close(after.dmKg, before.fmKg * 0.25);
});

test('Kategorie-Position: neuer TS-Gehalt ändert die FM-Restmenge dieses Futtermittels', () => {
  const ration = heiferRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'q1', value: 500, at: at(1), feedId: 'ecken' });
  session = changeDmFraction(session, ration, 'ecken', 0.3, at(2));
  const f = sessionFeeds(session, feeds);
  const targets = feedingTargets(ration, f, { animalCount: 30 });
  const r1 = step(evaluateLoading(session, ration, f, targets), 'r1');
  close(r1.actualDmKg, 500 * 0.3);
  close(r1.category.remainingFmByFeed.ecken, (300 - 150) / 0.3);
  close(r1.category.remainingFmByFeed.ballen, (300 - 150) / 0.4);
});

test('Für abgeschlossene Futtermittel lässt sich der TS-Gehalt nicht mehr ändern, nach Wiederöffnen schon', () => {
  const ration = lactatingRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  session = addReading(session, ration, { id: 'a', value: 640, at: at(1) });
  session = completeStep(session, ration, 's1', at(2));
  session = addReading(session, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(3) });
  session = completeStep(session, ration, 's2', at(4));
  assert.throws(() => changeDmFraction(session, ration, 'fhk', 0.88, at(5)), /abgeschlossen/);
  // Gras hat mit s3 noch einen offenen Schritt
  assert.doesNotThrow(() => changeDmFraction(session, ration, 'gras2', 0.3, at(5)));
  session = reopenStep(session, 's2');
  assert.equal(sessionFeeds(changeDmFraction(session, ration, 'fhk', 0.88, at(6)), feeds).fhk.dmFraction, 0.88);
});

test('changeDmFraction prüft Futtermittel und TS-Gehalt', () => {
  const ration = lactatingRation();
  const session = startLoading({ scaleMode: 'cumulative' });
  assert.throws(() => changeDmFraction(session, ration, 'stroh', 0.86, at()), /nicht in dieser Ration/);
  assert.throws(() => changeDmFraction(session, ration, 'gras2', 1.5, at()), /TS-Gehalt/);
  assert.throws(() => changeDmFraction(session, ration, 'gras2', 0, at()), /TS-Gehalt/);
});

test('feedsInOpenSteps listet Futtermittel mit offenen Ladeschritten', () => {
  const ration = lactatingRation();
  let session = startLoading({ scaleMode: 'cumulative' });
  assert.deepEqual(feedsInOpenSteps(session, ration).sort(), ['af', 'fhk', 'gras2', 'ps']);
  session = completeStep(addReading(session, ration, { id: 'a', value: 640, at: at(1) }), ration, 's1', at(2));
  session = completeStep(addReading(session, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(3) }), ration, 's2', at(4));
  assert.deepEqual(feedsInOpenSteps(session, ration).sort(), ['af', 'gras2', 'ps']);
  assert.deepEqual(feedsInOpenSteps(startLoading({ scaleMode: 'cumulative' }), heiferRation()).sort(), ['ballen', 'ecken', 'stroh']);
});

test('Die gespeicherte Fütterung enthält den geänderten TS-Gehalt und die Änderung selbst', () => {
  const ration = lactatingRation();
  let s = startLoading({ scaleMode: 'cumulative' });
  s = changeDmFraction(s, ration, 'gras2', 0.3, at(1));
  s = completeStep(addReading(s, ration, { id: 'a', value: 640, at: at(2) }), ration, 's1', at(3));
  s = completeStep(addReading(s, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(4) }), ration, 's2', at(5));
  s = completeStep(addReading(s, ration, { id: 'c', value: 2514.55, at: at(6) }), ration, 's3', at(7));
  s = completeStep(addReading(s, ration, { id: 'd', value: 3399.55, at: at(8) }), ration, 's4', at(9));
  s = completeStep(addReading(s, ration, { id: 'e', value: 3634.55, at: at(10) }), ration, 's5', at(11));
  s = completeStep(s, ration, 's6', at(12));
  s = stopTimer(startTimer(s, ration, 's7', at(13)), ration, 's7', at(14));
  const payload = buildFeedingCompletedPayload({
    ration, feedsById: feeds, session: s, startedAt: at(0), completedAt: at(15),
    setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 0 },
  });
  assert.equal(payload.feeds.gras2.dmFraction, 0.3);
  assert.deepEqual(payload.dmChanges, [{ feedId: 'gras2', from: 0.285, to: 0.3, at: at(1) }]);
  close(payload.totals.actualDmKg, 3.55 * 0.9 + 2511 * 0.3 + 885 * 0.22 + 235 * 0.88);
});
