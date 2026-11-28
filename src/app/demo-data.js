// Beispieldaten für die Vorschau, solange es noch keine Stammdatenpflege gibt.
// Ration der Laktierenden, wie sie bisher in der alten App lief. TS-Gehalte außer Gras 2. Schnitt sind angenommen.

/** @type {Record<string, import('../core/types.js').Feed>} */
export const demoFeeds = {
  fhk: { id: 'fhk', name: 'Frischhaltekonzentrat', dmFraction: 0.9 },
  gras2: { id: 'gras2', name: 'Gras 2. Schnitt', dmFraction: 0.285 },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
  af: { id: 'af', name: 'Ausgleichsfutter', dmFraction: 0.88 },
};

const fmGroup60 = (value) => ({ value, basis: /** @type {const} */ ('fm'), per: /** @type {const} */ ('group'), referenceAnimalCount: 60 });

/** @type {import('../core/types.js').Ration} */
export const demoRation = {
  id: 'demo-lakt',
  groupId: 'demo-lakt',
  name: 'Laktierende (Beispiel)',
  validFrom: '2026-08-13',
  refusalAllowance: 0.06,
  defaultIntervalHours: 24,
  items: [
    { kind: 'feed', id: 'i-fhk', feedId: 'fhk', amount: fmGroup60(3.3) },
    { kind: 'feed', id: 'i-gras', feedId: 'gras2', amount: fmGroup60(2358) },
    { kind: 'feed', id: 'i-ps', feedId: 'ps', amount: fmGroup60(840) },
    { kind: 'feed', id: 'i-af', feedId: 'af', amount: fmGroup60(218) },
  ],
  sequence: {
    free: false,
    timing: true,
    steps: [
      { kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'range', minFmKg: 500, maxFmKg: 700 } },
      { kind: 'load', id: 's2', itemId: 'i-fhk', quantity: { type: 'fixed' } },
      { kind: 'load', id: 's3', itemId: 'i-gras', quantity: { type: 'remainder' } },
      { kind: 'load', id: 's4', itemId: 'i-ps', quantity: { type: 'fixed' } },
      { kind: 'load', id: 's5', itemId: 'i-af', quantity: { type: 'fixed' } },
      { kind: 'instruction', id: 's6', text: 'Mischschnecke an, Zapfwelle 520 U/min' },
      { kind: 'timer', id: 's7', label: 'Nachmischen', targetSeconds: 600, minSeconds: 540 },
    ],
  },
};

// ---------- Demo-Modus ----------
// Vollständige Beispieldaten für die getrennte Demo-Datenbank: Stammdaten, Lager, 21 Tage Fütterungen bis gestern,
// Verwurf und Inventur. Die Mengen schwanken reproduzierbar (fester Startwert), einzelne Tage bewusst stärker.

import {
  makeEvent, EVENT_TYPES, masterDataChange, feedingTargets, startLoading, addReading, completeStep, startTimer, stopTimer,
  buildFeedingCompletedPayload, periodPreset,
} from '../core/index.js';

const DEMO_DAYS = 21;

/**
 * @param {{today: string, newId: () => string, deviceId: string}} input today = YYYY-MM-DD (Europe/Berlin)
 * @returns {import('../core/events.js').OmrEvent[]}
 */
export function buildDemoEvents({ today, newId, deviceId }) {
  /** @type {import('../core/events.js').OmrEvent[]} */
  const events = [];
  const ev = (type, occurredAt, payload, id = newId()) => {
    const e = makeEvent({ id, type, deviceId, occurredAt, recordedAt: occurredAt, payload });
    events.push(e);
    return e;
  };
  const start = periodPreset('30d', today).from; // Stammdaten und Lager vor der ersten Fütterung
  const at = (day, hh = 6, mm = 30) => new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).toISOString();
  const md = (entity, after) => ev(EVENT_TYPES.masterDataChanged, at(start, 8), masterDataChange({ entity, after }));
  const dayOffset = (n) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  for (const f of Object.values(demoFeeds)) md('feed', { ...f, stockTracked: true });
  md('feedGroup', { id: 'demo-lakt', name: 'Laktierende', animalCount: 60 });
  md('ration', { ...demoRation, name: 'Laktierende 2. Schnitt', validFrom: start });
  md('storage', { id: 'fs1', name: 'Fahrsilo 1', kind: 'bunker', capacityFmKg: 600000, weatherExposed: true });
  md('storage', { id: 'fs2', name: 'Fahrsilo 2', kind: 'bunker', capacityFmKg: 400000, weatherExposed: true });
  md('storage', { id: 'halle', name: 'Halle', kind: 'hall' });

  const gras1 = ev(EVENT_TYPES.batchStored, at(dayOffset(-170), 12), { feedId: 'gras2', storageId: 'fs1', fmKg: 45000, note: 'Restmenge Altsilo' });
  const gras2 = ev(EVENT_TYPES.batchStored, at(dayOffset(-140), 12), { feedId: 'gras2', storageId: 'fs2', fmKg: 380000, dmFraction: 0.285 });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'ps', storageId: 'fs1', fmKg: 40000, pricePerT: 40, priceProvisional: false });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'af', storageId: 'halle', fmKg: 8000, pricePerT: 385, priceProvisional: true, count: 8 });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'fhk', storageId: 'halle', fmKg: 250, pricePerT: 2400 });

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const jitter = (x, pct) => x * (1 + (rnd() * 2 - 1) * pct);
  for (let n = -DEMO_DAYS; n <= -1; n++) {
    const day = dayOffset(n);
    const t0 = Date.parse(at(day));
    let k = 0;
    const t = () => new Date(t0 + (k += 25) * 1000).toISOString();
    const animalCount = n < -10 ? 58 : 60;
    const hours = n === -8 ? 36 : n === -7 ? 12 : 24;
    const setup = { animalCount, refusalAllowance: 0.06, hours, scaleMode: /** @type {const} */ ('cumulative'), startReading: 0 };
    const targets = feedingTargets(demoRation, demoFeeds, setup);
    const fm = Object.fromEntries(targets.items.map((i) => [i.itemId, i.fmKg]));
    let s = startLoading({ scaleMode: 'cumulative' });
    let w = 0;
    const load = (stepId, kg) => {
      w += kg;
      s = addReading(s, demoRation, { id: newId(), value: Math.round(w / 5) * 5, at: t() });
      s = completeStep(s, demoRation, stepId, t());
    };
    load('s1', Math.round(jitter(600, 0.12) / 5) * 5);
    s = addReading(s, demoRation, { id: newId(), kind: 'direct', value: Math.round(jitter(fm['i-fhk'], 0.03) * 100) / 100, at: t() });
    s = completeStep(s, demoRation, 's2', t());
    const firstGras = Math.round(w / 5) * 5;
    load('s3', jitter(fm['i-gras'], n % 6 === 0 ? 0.08 : 0.02) - firstGras);
    load('s4', jitter(fm['i-ps'], 0.04));
    load('s5', jitter(fm['i-af'], 0.03));
    s = completeStep(s, demoRation, 's6', t());
    s = startTimer(s, demoRation, 's7', t());
    k += 600;
    s = stopTimer(s, demoRation, 's7', t());
    const completedAt = t();
    const payload = buildFeedingCompletedPayload({ ration: { ...demoRation, name: 'Laktierende 2. Schnitt' }, feedsById: demoFeeds, groupName: 'Laktierende', setup, session: s, startedAt: at(day), completedAt });
    ev(EVENT_TYPES.feedingCompleted, completedAt, payload);
  }
  ev(EVENT_TYPES.discardRecorded, at(dayOffset(-12), 7, 15), { batchId: gras1.id, feedId: 'gras2', storageId: 'fs1', fmKg: 50, reason: 'Schimmel' });
  ev(EVENT_TYPES.discardRecorded, at(dayOffset(-4), 7, 15), { batchId: gras2.id, feedId: 'gras2', storageId: 'fs2', fmKg: 25, reason: 'Nacherwärmung' });
  ev(EVENT_TYPES.inventoryCounted, at(dayOffset(-2), 12), { batchId: gras2.id, fmKg: 368000 });
  return events;
}
