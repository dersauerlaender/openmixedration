// Fressstunden und Aufteilung gemeinsamer Ballen-Vorlagen (Stand 12.12.2026): jede Gruppe hat ihren eigenen Trog,
// „leer seit“ kürzt die Fresszeit, das Gefressene wird nach Rate × Tiere × Fressstunden aufgeteilt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, buildBaleFeedingPayload, baleRestQuestion, troughEntry, troughNoneEntry, feedingIntake, eatingHours,
  feedingReport, residueRecords,
} from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
/** Stunde h ab 01.12.2026 00:00 UTC */
const t = (h) => new Date(Date.UTC(2026, 11, 1) + h * 3600_000).toISOString();
const GROUPS = { 'g-a': ['Bulle', 1], 'g-b': ['B', 5], 'g-c': ['C', 5] };

/** Vorlage (TS 50 %, dmKg TM) zur Stunde h; rests: je Gruppe {fmKg, action} oder {empty: Stunde} für „Keine Reste“ */
function vorlage(events, h, groupIds, dmKg, rests = {}) {
  const groups = groupIds.map((g) => ({ groupId: g, groupName: GROUPS[g][0], animalCount: GROUPS[g][1] }));
  const p = buildBaleFeedingPayload({ groups, completedAt: t(h), newId: id, lines: [{ feedId: 'heu', name: 'Heu', dmFraction: 0.5, fmKg: dmKg * 2 }] });
  const q = baleRestQuestion(events, groupIds, t(h));
  if (q) {
    p.troughs = q.groups.map((g) => {
      const r = rests[g.groupId] ?? {};
      return r.fmKg ? troughEntry(q, { groupId: g.groupId, fmKg: r.fmKg, weighed: false, action: r.action ?? 'discard' })
        : troughNoneEntry(q, { groupId: g.groupId, emptyAt: r.empty !== undefined ? t(r.empty) : undefined });
    });
  }
  const e = makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: t(h), recordedAt: t(h), payload: p });
  events.push(e);
  return e;
}

/** Vorgeschichte: Bulle 12 kg TM in 24 h (0,5 je Tier und Stunde), B+C 72 kg TM in 24 h (je 0,3) */
function history() {
  const ev = [];
  vorlage(ev, 0, ['g-a'], 12);
  vorlage(ev, 0, ['g-b', 'g-c'], 72);
  return ev;
}

test('eatingHours: bis zur nächsten Vorlage, gekürzt durch „leer seit“, offen = null', () => {
  const ev = history();
  const v1 = vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 500);
  vorlage(ev, 44, ['g-a'], 12, { 'g-a': { empty: 42 } });
  const h = eatingHours(ev).get(v1.id);
  close(h.get('g-a'), 18);
  assert.equal(h.get('g-b'), null);
  assert.equal(h.get('g-c'), null);
});

test('Praxisfall: Bulle früher leer, B und C mit Resten → Aufteilung nach Rate × Tiere × Fressstunden', () => {
  const ev = history();
  const v1 = vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 500);
  // Bulle nach 18 h leer, neu nach 20 h; B und C nach 30 h mit je 20 kg TM Rest
  vorlage(ev, 44, ['g-a'], 12, { 'g-a': { empty: 42 } });
  // Vor dem Abschluss aller Gruppen: vorläufig nach Tierzahl
  close(feedingIntake(ev)[v1.id].byGroup['g-a'].fedDmKg, 500 / 11);
  assert.equal(feedingIntake(ev)[v1.id].byGroup['g-a'].allocated, undefined);
  vorlage(ev, 54, ['g-b', 'g-c'], 100, { 'g-b': { fmKg: 40 }, 'g-c': { fmKg: 40 } });
  const g = feedingIntake(ev)[v1.id].byGroup;
  // Gewichte 0,5×1×18 = 9, 0,3×5×30 = 45, 45; gefressen 460
  close(g['g-a'].intakeDmKg, 460 * 9 / 99);
  close(g['g-b'].intakeDmKg, 460 * 45 / 99);
  close(g['g-a'].fedDmKg, 460 * 9 / 99);
  close(g['g-b'].fedDmKg, 460 * 45 / 99 + 20);
  close(g['g-a'].fedDmKg + g['g-b'].fedDmKg + g['g-c'].fedDmKg, 500);
  close(g['g-c'].share, (460 * 45 / 99 + 20) / 500);
  assert.equal(g['g-a'].allocated, true);
  // Auswertung: Bulle frisst 41,8 kg TM in 18 h
  const r = feedingReport(ev, { from: '2026-12-02', to: '2026-12-02', feeds: {} });
  close(r.byGroup['g-a'].dmPerAnimalDay, (460 * 9 / 99) / (18 / 24));
  close(r.byGroup['g-b'].intakeDmPerAnimalDay, (460 * 45 / 99) / (5 * 30 / 24));
});

test('Aufteilung ohne Rate einer Gruppe: Tierzahl × Fressstunden', () => {
  const ev = [];
  const v1 = vorlage(ev, 0, ['g-a', 'g-b'], 120);
  vorlage(ev, 24, ['g-a', 'g-b'], 120, { 'g-a': { empty: 12 } });
  const g = feedingIntake(ev)[v1.id].byGroup;
  // Gewichte 1×12 und 5×24
  close(g['g-a'].intakeDmKg, 120 * 12 / 132);
  close(g['g-b'].intakeDmKg, 120 * 120 / 132);
});

test('Ältere Ballen-Vorlagen ohne Angabe je Gruppe: keine Aufteilung', () => {
  const ev = [];
  const v1 = vorlage(ev, 0, ['g-a', 'g-b'], 120);
  const v2 = vorlage(ev, 24, ['g-a', 'g-b'], 120);
  delete v2.payload.troughs;
  close(feedingIntake(ev)[v1.id].byGroup['g-a'].fedDmKg, 20);
});

test('Restfutter-Regelung: 24 h-Ration nach 20 h leer → Anteil gefressen 1,2', () => {
  const mix = (d, extra = {}) => makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: t(d * 24), recordedAt: t(d * 24),
    payload: { groupId: 'g-l', groupName: 'L', refusalAllowance: 0, animalCount: 60, hours: 24, completedAt: t(d * 24),
      totals: { targetFmKg: 2500, targetDmKg: 1000, actualFmKg: 2500, actualDmKg: 1000 }, ...extra } });
  const f1 = mix(1);
  const f2 = mix(2, { trough: troughNoneEntry({ previousFeedingId: f1.id }, { emptyAt: t(44) }) });
  close(residueRecords([f1, f2], 'g-l')[0].eatenShare, 1.2);
  // Noch nicht gespeicherte Angabe beim Start
  close(residueRecords([f1], 'g-l', [troughNoneEntry({ previousFeedingId: f1.id }, { emptyAt: t(44) })])[0].eatenShare, 1.2);
  close(residueRecords([f1], 'g-l', [troughNoneEntry({ previousFeedingId: f1.id })])[0].eatenShare, 1);
});

test('Haltedauer je Gruppe: B und C behalten ihre Schätzung, wenn der Bulle schon neu hat', async () => {
  const { baleHoldEstimate, baleHoldPlan } = await import('../src/core/index.js');
  const ev = history();
  const v1 = vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 220);
  // Vorläufig nach Tierzahl: Bulle 20, B 100, C 100 kg TM
  const all = baleHoldEstimate(ev, v1.id, t(25));
  close(all.groups.find((g) => g.groupId === 'g-a').hours, 20 / 0.5);
  close(all.groups.find((g) => g.groupId === 'g-b').hours, 100 / (0.3 * 5));
  // zuerst leer: der Bulle nach 40 h, zuletzt B und C
  close(all.hours, 40);
  assert.equal(all.emptyAt, t(64));
  assert.equal(all.lastEmptyAt, t(24 + 100 / 1.5));
  close(all.availableDmKg, 220);
  // Bulle bekommt neu: für B und C läuft V1 weiter, mit Schätzung
  vorlage(ev, 44, ['g-a'], 12, { 'g-a': { empty: 42 } });
  const bc = baleHoldEstimate(ev, v1.id, t(45));
  assert.deepEqual(bc.groups.map((g) => g.groupId).sort(), ['g-b', 'g-c']);
  assert.deepEqual(baleHoldEstimate(ev, v1.id, t(45), ['g-a']), null);
  // Bulle allein: Rate aus seinen Vorlagen, auch aus der gemeinsamen V1 (vorläufig 20 kg TM in 18 h)
  const plan = baleHoldPlan(ev, { groups: [{ groupId: 'g-a', animalCount: 1 }], fedDmKg: 20, at: t(70), trough: null }, t(70));
  assert.equal(plan.groups.length, 1);
  // „leer seit“ der geplanten Angabe kürzt die Fressstunden der offenen Vorlage
  const ev2 = history();
  const w = vorlage(ev2, 24, ['g-a'], 24);
  const full = baleHoldPlan(ev2, { groups: [{ groupId: 'g-a', animalCount: 1 }], fedDmKg: 24, at: t(72), trough: null, previousFeedingId: w.id }, t(72));
  const early = baleHoldPlan(ev2, { groups: [{ groupId: 'g-a', animalCount: 1 }], fedDmKg: 24, at: t(72), previousFeedingId: w.id,
    trough: { dmKg: 0, leaveDmKg: 0, byGroup: { 'g-a': { dmKg: 0, leaveDmKg: 0, emptyAt: t(48) } } } }, t(72));
  assert.ok(early.dmPerAnimalHour > full.dmPerAnimalHour);
});

test('Virtueller Trog je Gruppe: Anteil + gelassene Reste − Rate × Tiere × Stunden', async () => {
  const { troughLevels } = await import('../src/core/index.js');
  const ev = history();
  vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 220, { 'g-b': { fmKg: 20, action: 'leave' } });
  // Bulle 20 kg TM (Rate 0,5): nach 0 h voll, nach 10 h 15, nach 40 h leer
  const [a0, b0] = troughLevels(ev, t(24), ['g-a', 'g-b']);
  close(a0.remainingDmKg, 20);
  close(a0.remainingFmKg, 40);
  close(b0.availableDmKg, 100 + 10);
  close(troughLevels(ev, t(34), ['g-a'])[0].remainingDmKg, 15);
  const a40 = troughLevels(ev, t(70), ['g-a'])[0];
  assert.equal(a40.remainingDmKg, 0);
  assert.equal(a40.empty, true);
  assert.equal(a40.emptyAt, t(64));
  // Zuerst leer steht oben, unabhängig von der Reihenfolge der Gruppen; ohne Schätzung am Ende
  const empties = troughLevels(ev, t(26), ['g-c', 'g-b', 'g-a']).map((l) => l.emptyAt);
  assert.equal(empties.length, 3);
  assert.deepEqual(empties, [...empties].sort());
  assert.ok(empties[0] < empties[2]);
  const ev3 = [];
  vorlage(ev3, 0, ['g-a'], 12);
  vorlage(ev3, 0, ['g-b'], 12);
  vorlage(ev3, 24, ['g-b'], 12);
  assert.deepEqual(troughLevels(ev3, t(26), ['g-a', 'g-b']).map((l) => l.groupId), ['g-b', 'g-a']);
  // Gruppe ohne frühere Fütterung: kein Stand; Gruppe ohne Fütterung: fehlt
  const ev2 = [];
  vorlage(ev2, 0, ['g-a'], 12);
  const [x] = troughLevels(ev2, t(5), ['g-a', 'g-b']);
  assert.equal(x.remainingDmKg, null);
  assert.equal(x.emptyAt, null);
  assert.equal(troughLevels(ev2, t(5), ['g-a', 'g-b']).length, 1);
});

test('Futterkosten: gemeinsame Vorlage nach der Aufteilung, nicht nach Tierzahl', async () => {
  const { feedCosts } = await import('../src/core/index.js');
  const stored = makeEvent({ id: id(), type: EVENT_TYPES.batchStored, deviceId: 'd', occurredAt: t(-1), recordedAt: t(-1),
    payload: { feedId: 'heu', storageId: 'halle', fmKg: 10000, pricePerT: 100 } });
  const ev = [stored, ...history()];
  const v1 = vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 500);
  vorlage(ev, 44, ['g-a'], 12, { 'g-a': { empty: 42 } });
  vorlage(ev, 54, ['g-b', 'g-c'], 100, { 'g-b': { fmKg: 40 }, 'g-c': { fmKg: 40 } });
  const share = feedingIntake(ev)[v1.id].byGroup['g-a'].share;
  const c = feedCosts(ev, { from: '2026-12-02', to: '2026-12-02', feeds: { heu: { name: 'Heu', dmFraction: 0.5, stockTracked: true } }, storages: { halle: { id: 'halle', name: 'Halle', kind: 'bunker' } }, asOf: t(60) });
  // 1000 kg FM × 100 €/t = 100 €
  close(c.byFeeding[v1.id].eur, 100);
  close(c.byFeeding[v1.id].byGroup['g-a'], 100 * share);
  assert.ok(share < 1 / 11);
});

test('withEffectiveGroups: Fressstunden und aufgeteilte Anteile als gemeinsame Grundlage', async () => {
  const { withEffectiveGroups, feedingGroupShares, effectiveFeedings, analysisSeries, mainGroupDmPerAnimalDay } = await import('../src/core/index.js');
  // Mischration 24 h, nach 20 h leer: zählt 20 h, geplant bleiben 24 h
  const mix = (d, extra = {}) => makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: t(d * 24), recordedAt: t(d * 24),
    payload: { groupId: 'g-l', groupName: 'L', refusalAllowance: 0, animalCount: 50, hours: 24, completedAt: t(d * 24),
      totals: { targetFmKg: 2500, targetDmKg: 1000, actualFmKg: 2500, actualDmKg: 1000 }, ...extra } });
  const f1 = mix(1);
  const f2 = mix(2, { trough: troughNoneEntry({ previousFeedingId: f1.id }, { emptyAt: t(44) }) });
  const [e1, e2] = withEffectiveGroups(effectiveFeedings([f1, f2]), [f1, f2]);
  assert.equal(e1.payload.hours, 20);
  assert.equal(e1.payload.plannedHours, 24);
  assert.equal(e2.payload.hours, 24);
  close(mainGroupDmPerAnimalDay(e1.payload), 1000 / 50 / (20 / 24));
  // Analyse rechnet mit denselben Stunden
  const a = analysisSeries([f1, f2], { from: '2026-12-02', to: '2026-12-02', granularity: 'feeding', series: [{ metric: 'dmPerAnimalDay' }], feeds: {}, storages: {} });
  close(a.series[0].values[0], 24);
  // Gemeinsame Vorlage nach der Aufteilung: Anteile wie in feedingIntake
  const ev = history();
  const v1 = vorlage(ev, 24, ['g-a', 'g-b', 'g-c'], 500);
  vorlage(ev, 44, ['g-a'], 12, { 'g-a': { empty: 42 } });
  vorlage(ev, 54, ['g-b', 'g-c'], 100, { 'g-b': { fmKg: 40 }, 'g-c': { fmKg: 40 } });
  const eff = withEffectiveGroups(effectiveFeedings(ev), ev).find((f) => f.event.id === v1.id);
  const shares = feedingGroupShares(eff.payload);
  const by = feedingIntake(ev)[v1.id].byGroup;
  for (const sh of shares) close(sh.share, by[sh.groupId].share);
  assert.deepEqual(shares.map((sh) => sh.hours), [18, 30, 30]);
});
