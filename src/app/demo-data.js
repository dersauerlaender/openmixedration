// Beispieldaten für die Vorschau, solange es noch keine Stammdatenpflege gibt.
// Ration der Laktierenden, wie sie bisher in der alten App lief. TS-Gehalte außer Gras 2. Schnitt sind angenommen.

/** @type {Record<string, import('../core/types.js').Feed>} */
export const demoFeeds = {
  fhk: { id: 'fhk', name: 'Frischhaltekonzentrat', dmFraction: 0.9, feedType: 'mineral' },
  gras2: { id: 'gras2', name: 'Gras 2. Schnitt', dmFraction: 0.285, feedType: 'grass', homeGrown: true },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22, feedType: 'maize' },
  af: { id: 'af', name: 'Ausgleichsfutter', dmFraction: 0.88, feedType: 'protein' },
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
      { kind: 'load', id: 's4', itemId: 'i-ps', quantity: { type: 'fixed' }, compensate: true },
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
  buildFeedingCompletedPayload, periodPreset, buildManualFeedingPayload, projectMasterData, computeStock, coGroupDmPerAnimal,
  buildBaleFeedingPayload, mixDmFraction, temperatureHumidityIndex, weatherDayAt,
} from '../core/index.js';

/** Weitere Futtermittel der Rinder-Demo */
const heiferFeeds = {
  ballen1: { id: 'ballen1', name: 'Ballensilage 1. Schnitt', dmFraction: 0.4, categoryId: 'gs', homeGrown: true },
  stroh: { id: 'stroh', name: 'Stroh', dmFraction: 0.86 },
};

/** Rinder: Grassilage 300 kg TM für 30 Tiere frei aus Fahrsilo und Ballen (Ballen höchstens 150 kg TM), dann 25 kg FM Stroh */
const heiferRation = {
  id: 'demo-rinder-r', groupId: 'demo-rinder', name: 'Rinder Grassilage frei', validFrom: '2026-01-01', refusalAllowance: 0, defaultIntervalHours: 24,
  items: [
    { kind: 'category', id: 'i-gs', categoryId: 'gs', target: { value: 300, basis: 'dm', per: 'group', referenceAnimalCount: 30 },
      feeds: [{ feedId: 'gras2' }, { feedId: 'ballen1', max: { value: 150, basis: 'dm', per: 'group', referenceAnimalCount: 30 } }] },
    { kind: 'feed', id: 'i-stroh', feedId: 'stroh', amount: { value: 25, basis: 'fm', per: 'group', referenceAnimalCount: 30 } },
  ],
  sequence: { free: true, timing: false, steps: [
    { kind: 'load', id: 'r1', itemId: 'i-gs', quantity: { type: 'fixed' } },
    { kind: 'load', id: 'r2', itemId: 'i-stroh', quantity: { type: 'fixed' } },
  ] },
};

const DEMO_DAYS = 21;

const forageMinerals = { ca: 6, p: 3.5, mg: 2.2, na: 1, k: 26, cl: 9, s: 2.4 };
const concentrateMinerals = { ca: 9, p: 6, mg: 4, na: 3, k: 11, cl: 5, s: 3 };
/** Abbau des Proteins im Pansen: Grundfutter, Kraftfutter */
const forageDeg = { degA: 50, degB: 40, degC: 8, passageRate: 2.5, siDUdp: 70 };
const concentrateDeg = { degA: 25, degB: 70, degC: 8, passageRate: 6, siDUdp: 85 };
/** Nährstoffe je kg TM: frei gewählte, gerundete Beispielwerte, keine Tabellen- oder Laborwerte @type {Record<string, import('../core/feedtable.js').FeedValues>} */
const DEMO_VALUES = {
  gras2: { ...forageMinerals, ...forageDeg, me: 10.8, cp: 155, fat: 38, ash: 95, starch: 0, sugar: 40, andfom: 460, adfom: 280, omd: 74 },
  gras1: { ...forageMinerals, ...forageDeg, me: 11.2, cp: 150, fat: 36, ash: 85, starch: 0, sugar: 60, andfom: 440, adfom: 260, omd: 76 },
  ballen1: { ...forageMinerals, ...forageDeg, me: 10.4, cp: 140, fat: 32, ash: 90, starch: 0, sugar: 70, andfom: 490, adfom: 290, omd: 72 },
  'g4-24': { ...forageMinerals, ...forageDeg, me: 10.4, cp: 170, fat: 36, ash: 100, starch: 0, sugar: 60, andfom: 450, adfom: 270, omd: 72 },
  'g5-24': { ...forageMinerals, ...forageDeg, me: 10.2, cp: 180, fat: 38, ash: 110, starch: 0, sugar: 50, andfom: 440, adfom: 265, omd: 71 },
  heu26: { ...forageMinerals, ...forageDeg, me: 9.2, cp: 110, fat: 20, ash: 75, starch: 0, sugar: 100, andfom: 560, adfom: 320, omd: 65 },
  mais: { ...forageDeg, me: 11.2, cp: 75, fat: 32, ash: 38, starch: 330, sugar: 10, andfom: 400, adfom: 220, omd: 75, ca: 2, p: 2, mg: 1.3, na: 0.1, k: 11, cl: 2, s: 1 },
  ps: { ...concentrateDeg, me: 12.6, cp: 85, fat: 10, ash: 70, starch: 0, sugar: 30, andfom: 430, adfom: 230, omd: 85, ca: 10, p: 1, mg: 2, na: 0.5, k: 5, cl: 1, s: 2 },
  af: { ...concentrateMinerals, ...concentrateDeg, me: 12, cp: 300, fat: 35, ash: 80, starch: 120, sugar: 90, andfom: 230, adfom: 150, omd: 80 },
  mlf: { ...concentrateMinerals, ...concentrateDeg, me: 12.4, cp: 215, fat: 35, ash: 75, starch: 280, sugar: 80, andfom: 230, adfom: 120, omd: 83 },
  kkf: { ...concentrateMinerals, ...concentrateDeg, me: 12.6, cp: 205, fat: 35, ash: 70, starch: 320, sugar: 80, andfom: 200, adfom: 100, omd: 84 },
  stroh: { ...forageDeg, me: 6.6, cp: 40, fat: 14, ash: 65, starch: 0, sugar: 5, andfom: 760, adfom: 480, omd: 48, ca: 3, p: 1, mg: 1, na: 0.5, k: 11, cl: 3, s: 1 },
  fhk: { me: 0, sidP: 0, rmd: 0, cp: 0, fat: 0, ash: 900, starch: 0, sugar: 0, andfom: 0, adfom: 0, omd: 0, ca: 60, p: 0, mg: 10, na: 200, k: 0, cl: 200, s: 5 },
};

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

  md('device', { id: deviceId, name: 'Demo-Handy' });
  for (const f of Object.values(demoFeeds)) md('feed', { ...f, stockTracked: true });
  // Kälber und junge Rinder bekommen etwas von der Mischung der Laktierenden (Mitfüttern, Entladen):
  // erst 120 kg bei den Kälbern, dann die Kühe, dann 200 kg bei Rinder jung
  md('feedGroup', { id: 'demo-lakt', name: 'Laktierende', animalCount: 60, lactating: true, unloadOrder: ['demo-kalb', 'demo-lakt', 'demo-jung'] });
  md('feedGroup', { id: 'demo-kalb', name: 'Kälber', animalCount: 11 });
  md('feedGroup', { id: 'demo-jung', name: 'Rinder jung', animalCount: 9 });
  const co = (groupId, fmKg, animalCount) => ({ groupId, dmKgPerAnimal: coGroupDmPerAnimal(demoRation, demoFeeds, { fmKg, animalCount }), referenceAnimalCount: animalCount, canFeedAlone: false });
  // Kraftfutter außerhalb des Mischwagens: am Melkroboter und von Hand für die Kälber
  md('feed', { id: 'mlf', name: 'Milchleistungsfutter 19/4', dmFraction: 0.88, stockTracked: true });
  md('feed', { id: 'kkf', name: 'Kälberkraftfutter', dmFraction: 0.88, stockTracked: true });
  md('storage', { id: 'robot', name: 'Silo Melkroboter', kind: 'tank', capacityFmKg: 12000 });
  md('ration', {
    ...demoRation, name: 'Laktierende 2. Schnitt', validFrom: start, coGroups: [co('demo-kalb', 120, 11), co('demo-jung', 200, 9)],
    supplements: [
      { id: 'z-robot', groupId: 'demo-lakt', feedId: 'mlf', mode: 'station', stationName: 'Melkroboter', storageId: 'robot', amount: { value: 3.5, basis: 'fm', per: 'animal' } },
      { id: 'z-kalb', groupId: 'demo-kalb', feedId: 'kkf', mode: 'manual', amount: { value: 1, basis: 'fm', per: 'animal' } },
    ],
  });
  ev(EVENT_TYPES.batchStored, at(start, 7), { feedId: 'mlf', storageId: 'robot', fmKg: 11000, pricePerT: 380 });
  ev(EVENT_TYPES.batchStored, at(start, 7), { feedId: 'kkf', storageId: 'halle', fmKg: 1000, pricePerT: 520 });
  md('storage', { id: 'fs1', name: 'Fahrsilo 1', kind: 'bunker', capacityFmKg: 600000, weatherExposed: true });
  md('storage', { id: 'fs2', name: 'Fahrsilo 2', kind: 'bunker', capacityFmKg: 400000, weatherExposed: true });
  md('storage', { id: 'halle', name: 'Halle', kind: 'hall' });
  md('storage', { id: 'ballen', name: 'Ballenlager', kind: 'bales' });
  md('storage', { id: 'fs3', name: 'Fahrsilo 3', kind: 'bunker', capacityFmKg: 500000, weatherExposed: true, withdrawal: 'together' });
  md('feedCategory', { id: 'gs', name: 'Grassilage', parentId: 'main-grass' });
  for (const f of Object.values(heiferFeeds)) md('feed', { ...f, stockTracked: true });
  md('feed', { ...demoFeeds.gras2, stockTracked: true, categoryId: 'gs' });
  md('feedCategory', { id: 'ms', name: 'Maissilage', parentId: 'main-maize' });
  md('feed', { id: 'gras1', name: 'Gras 1. Schnitt', dmFraction: 0.33, stockTracked: true, homeGrown: true, categoryId: 'gs' });
  md('feed', { id: 'mais', name: 'Maissilage 26', dmFraction: 0.34, stockTracked: true, homeGrown: true, categoryId: 'ms' });
  md('feedGroup', { id: 'demo-rinder', name: 'Rinder', animalCount: 30 });
  md('ration', { ...heiferRation, validFrom: start });
  // Trockensteher: Rest der Laktierenden-Mischung, mit Stroh verdünnt (Restbeladung)
  md('feedGroup', { id: 'demo-tro', name: 'Trockensteher', animalCount: 8 });
  md('storage', { id: 'zw', name: 'Zwischenlager', kind: 'temporary' });
  md('ration', {
    id: 'demo-tro-r', groupId: 'demo-tro', name: 'Trockensteher (Rest + Stroh)', validFrom: start, refusalAllowance: 0, defaultIntervalHours: 24,
    items: [
      { kind: 'feed', id: 'i-rest', feedId: '@rest:demo-lakt', amount: { value: 200, basis: 'fm', per: 'group', referenceAnimalCount: 8 } },
      { kind: 'feed', id: 'i-stroh-t', feedId: 'stroh', amount: { value: 40, basis: 'fm', per: 'group', referenceAnimalCount: 8 } },
    ],
    sequence: { free: false, timing: false, steps: [
      { kind: 'load', id: 't1', itemId: 'i-rest', quantity: { type: 'fixed' } },
      { kind: 'load', id: 't2', itemId: 'i-stroh-t', quantity: { type: 'fixed' } },
    ] },
  });

  const gras1 = ev(EVENT_TYPES.batchStored, at(dayOffset(-170), 12), { feedId: 'gras2', storageId: 'fs1', fmKg: 45000, pricePerT: 38, note: 'Restmenge Altsilo' });
  const gras2 = ev(EVENT_TYPES.batchStored, at(dayOffset(-140), 12), { feedId: 'gras2', storageId: 'fs2', fmKg: 380000, dmFraction: 0.285, pricePerT: 38 });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'ps', storageId: 'fs1', fmKg: 40000, pricePerT: 40, priceProvisional: false });
  const afBatch = ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'af', storageId: 'halle', fmKg: 8000, pricePerT: 385, priceProvisional: true, count: 8 });
  // Rechnung da: Preis endgültig
  ev(EVENT_TYPES.batchPriceChanged, at(dayOffset(-20), 9), { batchId: afBatch.id, pricePerT: 392, provisional: false });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'fhk', storageId: 'halle', fmKg: 250, pricePerT: 2400 });

  // Jungvieh bekommt Ballen vor dem Gitter, ohne gewogene Mischration
  md('feedGroup', { id: 'demo-jv', name: 'Jungvieh', animalCount: 25 });
  md('feed', { id: 'g4-24', name: '4. Schnitt 2024', dmFraction: 0.45, stockTracked: true, homeGrown: true, categoryId: 'gs' });
  md('feed', { id: 'g5-24', name: '5. Schnitt 2024', dmFraction: 0.5, stockTracked: true, homeGrown: true, categoryId: 'gs' });
  const g4 = ev(EVENT_TYPES.batchStored, at(dayOffset(-120), 12), { feedId: 'g4-24', storageId: 'ballen', fmKg: 20000, count: 40, pricePerT: 60, note: 'Rundballen' });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-120), 12), { feedId: 'g5-24', storageId: 'ballen', fmKg: 9000, count: 20, pricePerT: 65, note: 'Rundballen' });
  md('ration', { id: 'demo-jv-r', groupId: 'demo-jv', name: 'Ballen Jungvieh', mode: 'bales', validFrom: start, refusalAllowance: 0, defaultIntervalHours: 24,
    baleFeeds: [{ feedId: 'g4-24' }, { feedId: 'g5-24' }], items: [], sequence: { free: false, timing: false, steps: [] } });
  // Alle drei Tage drei Rundballen vor das Gitter (nach Bedarf, ohne Stunden)
  for (let n = -DEMO_DAYS; n <= -1; n += 3) {
    ev(EVENT_TYPES.feedingCompleted, at(dayOffset(n), 16, 30), buildBaleFeedingPayload({
      groups: [{ groupId: 'demo-jv', groupName: 'Jungvieh', animalCount: 25 }], completedAt: at(dayOffset(n), 16, 30), newId, rationId: 'demo-jv-r', rationName: 'Ballen Jungvieh',
      lines: [{ batchId: g4.id, feedId: 'g4-24', name: '4. Schnitt 2024', dmFraction: 0.45, count: 3, kgPerBale: 500 }],
    }));
  }
  // Heu für Kälber und Abkalbebox: Verbrauch ohne Futteraufnahme, gezählt über neu geöffnete Ballen
  md('feed', { id: 'heu26', name: 'Heu 26', dmFraction: 0.86, stockTracked: true, homeGrown: true, consumption: { input: 'bales' } });
  const heu = ev(EVENT_TYPES.batchStored, at(dayOffset(-150), 12), { feedId: 'heu26', storageId: 'ballen', fmKg: 9600, count: 30, pricePerT: 180, note: 'Quaderballen' });
  for (const n of [-20, -15, -10, -5]) ev(EVENT_TYPES.feedLevelRecorded, at(dayOffset(n), 17), { feedId: 'heu26', opened: true, batchId: heu.id, kgPerBale: 320 });

  /** @type {any} */
  let lastLakt = null;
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
    lastLakt = ev(EVENT_TYPES.feedingCompleted, completedAt, payload);
  }
  // Fahrsilo 3: Gras 1. Schnitt mit Mais obendrauf (Mischsilo, 2 : 1), noch in keiner Ration
  ev(EVENT_TYPES.batchStored, at(dayOffset(-190), 12), { feedId: 'gras1', storageId: 'fs3', fmKg: 220000, dmFraction: 0.33, pricePerT: 42 });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-60), 12), { feedId: 'mais', storageId: 'fs3', fmKg: 110000, dmFraction: 0.34, pricePerT: 45 });
  // Rinder: Grassilage frei aus Fahrsilo und Ballen, danach Stroh; als Ist je Schritt erfasst
  ev(EVENT_TYPES.batchStored, at(dayOffset(-120), 12), { feedId: 'ballen1', storageId: 'ballen', fmKg: 24000, count: 40, pricePerT: 55, priceProvisional: true });
  ev(EVENT_TYPES.batchStored, at(dayOffset(-120), 12), { feedId: 'stroh', storageId: 'halle', fmKg: 6000, count: 20, pricePerT: 120 });
  const allFeeds = { ...demoFeeds, ...heiferFeeds };
  for (let n = -DEMO_DAYS; n <= -1; n++) {
    const day = dayOffset(n);
    const fromBales = Math.round(jitter(n % 3 === 0 ? 300 : 120, 0.1));
    const gras = Math.round(jitter(300 * 1.0 / 0.285 - (fromBales * 0.4) / 0.285, 0.03));
    const payload = buildManualFeedingPayload({
      ration: heiferRation, feedsById: allFeeds, groupName: 'Rinder', completedAt: at(day, 7, 40), newId,
      setup: { animalCount: 30, refusalAllowance: 0, hours: 24 },
      amounts: { r1: { gras2: gras, ballen1: fromBales }, r2: Math.round(jitter(25, 0.08)) },
    });
    // Am Mischwagen erfasst, nicht nachgetragen
    delete payload.manual;
    ev(EVENT_TYPES.feedingCompleted, at(day, 7, 40), payload);
  }
  ev(EVENT_TYPES.discardRecorded, at(dayOffset(-12), 7, 15), { batchId: gras1.id, feedId: 'gras2', storageId: 'fs1', fmKg: 50, reason: 'Schimmel' });
  ev(EVENT_TYPES.discardRecorded, at(dayOffset(-4), 7, 15), { batchId: gras2.id, feedId: 'gras2', storageId: 'fs2', fmKg: 25, reason: 'Nacherwärmung' });
  // Verbrauch am Roboter laut Robotersoftware für eine Woche
  ev(EVENT_TYPES.supplementConsumed, at(dayOffset(-6), 9), { feedId: 'mlf', from: dayOffset(-14), to: dayOffset(-8), fmKg: 1520 });
  // Inventur: gut 1 % weniger als berechnet
  const atInventory = at(dayOffset(-2), 12);
  const mdNow = projectMasterData(events);
  const before = computeStock(events, { feeds: mdNow.feed, storages: mdNow.storage, asOf: atInventory }).batches[gras2.id].remainingFmKg;
  ev(EVENT_TYPES.inventoryCounted, atInventory, { batchId: gras2.id, fmKg: Math.round((before * 0.988) / 100) * 100 });
  // TS gemessen: Grassilage in Fahrsilo 2 (Mikrowelle) und die Mischung der letzten Fütterung
  ev(EVENT_TYPES.dmMeasured, at(dayOffset(-9), 10), { feedId: 'gras2', method: 'microwave', validFrom: at(dayOffset(-9), 10), storageId: 'fs2', wetG: 100, dryG: 28.5, dmFraction: 0.285 });
  const mixComputed = /** @type {number} */ (mixDmFraction(lastLakt.payload));
  const dryG = Math.round(100 * mixComputed + 1);
  ev(EVENT_TYPES.mixDmMeasured, at(dayOffset(-1), 9), { feedingId: lastLakt.id, method: 'microwave', wetG: 100, dryG, dmFraction: dryG / 100, computedDmFraction: mixComputed });
  // Fahrsilo 2: Maße des Silostocks (30 × 6 m, 2,75 m hoch, Anschnitt vorn) und eine Restlänge, passend zum Bestand
  ev(EVENT_TYPES.siloDimensioned, at(dayOffset(-139), 12), { storageId: 'fs2', geometry: { lengthM: 30, section: 'chamber', widthM: 6, heights: [{ fromM: 0, toM: 30, heightM: 2.75 }], faceAt: 'start' } });
  const atSilo = at(dayOffset(-1), 11);
  const mdSilo = projectMasterData(events);
  const left = computeStock(events, { feeds: mdSilo.feed, storages: mdSilo.storage, asOf: atSilo }).batches[gras2.id].remainingFmKg;
  ev(EVENT_TYPES.siloMeasured, atSilo, { storageId: 'fs2', remainingLengthM: Math.round((30 * left) / 380000 * 0.98 * 10) / 10 });
  // Milch: Abholung alle zwei Tage (Milchwagen), Preis für den Vormonat; der laufende Monat gilt vorläufig weiter
  for (let n = -DEMO_DAYS; n <= -2; n += 2) {
    ev(EVENT_TYPES.milkRecorded, at(dayOffset(n + 1), 8), { from: dayOffset(n), to: dayOffset(n + 1), source: 'tanker', totalKg: Math.round(jitter(2 * 60 * 31.5, 0.04)) });
  }
  // Wetter je Tag, zur Jahreszeit passend; eine frühere TS-Messung, damit sich beides vergleichen lässt
  for (let n = -30; n <= -1; n++) {
    const date = dayOffset(n);
    const season = Math.sin(((Date.parse(date) / 864e5) % 365.25 - 105) / 365.25 * 2 * Math.PI);
    const wave = Math.sin(n * 1.3) + Math.sin(n * 0.47);
    const mean = 8 + 9 * season + 1.8 * wave, spread = 3 + 2.5 * (season + 1);
    const one = (/** @type {number} */ x) => Math.round(x * 10) / 10;
    ev(EVENT_TYPES.weatherDayRecorded, weatherDayAt(date), { date, source: 'open-meteo', rainMm: wave < -0.4 ? one(-wave * 5) : 0, et0Mm: one(Math.max(0.2, 1.6 + 1.5 * season + 0.3 * wave)),
      tempMinC: one(mean - spread), tempMeanC: one(mean), tempMaxC: one(mean + spread), humidityMean: Math.round(80 - 6 * wave), thiMean: one(temperatureHumidityIndex(mean, 80)), thiMax: one(temperatureHumidityIndex(mean + spread, 60)),
      thiHours: Math.round(Math.max(0, Math.min(24, (temperatureHumidityIndex(mean + spread, 60) - 68) * 1.2))) });
  }
  ev(EVENT_TYPES.dmMeasured, at(dayOffset(-19), 10), { feedId: 'gras2', method: 'microwave', validFrom: at(dayOffset(-19), 10), storageId: 'fs2', wetG: 100, dryG: 30, dmFraction: 0.3 });
  // Nährstoffe: damit Milch aus dem Futter, Rationsbewertung und Futterkosten je kg Milch etwas zeigen
  for (const [feedId, values] of Object.entries(DEMO_VALUES)) ev(EVENT_TYPES.feedAnalysed, at(start, 9), { feedId, source: 'lab', date: start, values, note: 'Beispielwerte' });
  ev(EVENT_TYPES.milkPriceSet, at(dayOffset(-1), 20), { month: dayOffset(-35).slice(0, 7), ctPerKg: 48.6 });
  return events;
}
