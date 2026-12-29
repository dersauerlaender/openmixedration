// Silomaße und Restmenge: Silostock mit Länge, Querschnitt und Höhenprofil. Höhen (an der Wand bzw. Schulter) als
// Abschnitte (von–bis, Höhe gilt als Mittelwert) oder als Messpunkte (bei x m, dazwischen linear, davor und danach
// gleichbleibend). Aus der gemessenen Restlänge und der Lagerdichte ergibt sich die Restmenge, zum Abgleich mit dem
// Bestand aus den Ereignissen. Die Maße gehören zum Silostock (Ereignis silo.dimensioned), nicht zum Lagerort.

import { DEFAULT_THRESHOLDS } from './thresholds.js';

const EPS = 1e-9;
const STEPS = 4000;
const DAY_MS = 86_400_000;
/** Wölbung als Parabelsegment: ⅔ × Breite × Stich */
const PARABOLA = 2 / 3;

/** Querschnitte: Kammer (Standard), freier Haufen, Kammer überfüllt, Siloschlauch, Fläche direkt */
export const SILO_SECTIONS = /** @type {const} */ (['chamber', 'heap', 'overfilled', 'bag', 'area']);

/** @typedef {{fromM:number, toM:number, heightM:number} | {atM:number, heightM:number}} HeightEntry */
/**
 * Maße eines Silostocks. widthM ist die Breite (Kammer) bzw. Breite unten (Haufen, überfüllt); topWidthM die Breite
 * oben an der Schulter; crownM die Wölbung über der Höhe an Wand/Schulter; wallHeightM die Wandhöhe (überfüllt);
 * diameterM und bagHeightM beim Schlauch; areaM2 bei „Fläche direkt“. Ohne section gilt „Kammer“.
 * @typedef {{lengthM:number, section?:typeof SILO_SECTIONS[number], widthM?:number, topWidthM?:number, crownM?:number, wallHeightM?:number,
 *   diameterM?:number, bagHeightM?:number, areaM2?:number, heights?:HeightEntry[], faceAt?:'start'|'end', densityKgDmPerM3?:number}} SiloGeometry
 */

const sectionOf = (/** @type {SiloGeometry} */ g) => g.section ?? 'chamber';
/** Querschnitt ohne Höhenprofil (gleich über die ganze Länge) */
const constantSection = (/** @type {SiloGeometry} */ g) => sectionOf(g) === 'bag' || sectionOf(g) === 'area';

/** Umfang einer Ellipse mit den Achsen a und b (Näherung nach Ramanujan) */
function ellipsePerimeter(/** @type {number} */ a, /** @type {number} */ b) {
  const x = a / 2; const y = b / 2;
  return Math.PI * (3 * (x + y) - Math.sqrt((3 * x + y) * (x + 3 * y)));
}

/**
 * Querschnitt des liegenden Siloschlauchs: Ellipse mit der gemessenen Höhe und dem Umfang des Schlauchs
 * (π × Nenndurchmesser); ohne Höhe (oder Höhe ≥ Durchmesser) als Kreis.
 * @param {number} diameterM @param {number} [heightM]
 */
export function bagSectionArea(diameterM, heightM) {
  if (!(diameterM > 0)) return 0;
  if (!(heightM !== undefined && heightM > 0 && heightM < diameterM)) return (Math.PI * diameterM * diameterM) / 4;
  const perimeter = Math.PI * diameterM;
  let lo = diameterM; let hi = perimeter / 2;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (ellipsePerimeter(mid, heightM) < perimeter) lo = mid; else hi = mid;
  }
  return (Math.PI * ((lo + hi) / 2) * heightM) / 4;
}

/**
 * Querschnittsfläche in m² bei der Höhe h (an Wand bzw. Schulter). Wölbung als Parabelsegment über der Breite oben.
 * @param {SiloGeometry} g @param {number} h
 */
export function sectionArea(g, h) {
  const section = sectionOf(g);
  if (section === 'bag') return bagSectionArea(/** @type {number} */ (g.diameterM), g.bagHeightM);
  if (section === 'area') return g.areaM2 ?? 0;
  if (!(h > EPS)) return 0;
  const w = g.widthM ?? 0; const top = g.topWidthM ?? 0; const crown = g.crownM ?? 0;
  if (section === 'heap') return ((w + top) / 2) * h + PARABOLA * top * crown;
  if (section === 'overfilled') {
    const wall = g.wallHeightM ?? 0;
    if (h <= wall) return w * h + PARABOLA * w * crown;
    return w * wall + ((w + top) / 2) * (h - wall) + PARABOLA * top * crown;
  }
  return w * h + PARABOLA * w * crown;
}

const isSection = (/** @type {any} */ h) => h.fromM !== undefined;

/** Höhe an Stelle x @param {SiloGeometry} g @param {number} x */
function heightAt(g, x) {
  const hs = /** @type {any[]} */ (g.heights ?? []);
  if (hs.some(isSection)) return hs.find((h) => x >= h.fromM - EPS && x <= h.toM + EPS)?.heightM ?? 0;
  const pts = [...hs].sort((a, b) => a.atM - b.atM);
  if (!pts.length) return 0;
  if (x <= pts[0].atM) return pts[0].heightM;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].atM) {
      const a = pts[i - 1]; const b = pts[i];
      return a.heightM + ((b.heightM - a.heightM) * (x - a.atM)) / Math.max(EPS, b.atM - a.atM);
    }
  }
  return pts[pts.length - 1].heightM;
}

/**
 * Volumen in m³ zwischen zwei Stellen (Standard: ganzes Silo). Mittelpunktregel mit feinen Schritten; bei Abschnitten
 * und linearen Messpunkten praktisch genau.
 * @param {SiloGeometry} g @param {number} [fromM] @param {number} [toM]
 */
export function siloVolume(g, fromM = 0, toM = g.lengthM) {
  const a = Math.max(0, Math.min(fromM, toM)); const b = Math.min(g.lengthM, Math.max(fromM, toM));
  if (!(b - a > EPS)) return 0;
  if (constantSection(g)) return sectionArea(g, 0) * (b - a);
  const dx = (b - a) / STEPS;
  let volume = 0;
  for (let i = 0; i < STEPS; i++) volume += sectionArea(g, heightAt(g, a + (i + 0.5) * dx)) * dx;
  return volume;
}

/** @typedef {'shape'|'length'|'cut'} SiloSection Abschnitt der Eingabe, zu dem eine Meldung gehört: Querschnitt, Länge und Höhen, Anschnitt und Dichte */

/**
 * Prüft die Maße, je Meldung mit dem Abschnitt, in dem man sie behebt. Leere Liste = in Ordnung.
 * @param {any} g @returns {{section:SiloSection, text:string}[]}
 */
export function siloGeometryProblems(g) {
  /** @type {{section:SiloSection, text:string}[]} */
  const problems = [];
  const add = (/** @type {SiloSection} */ section, /** @type {string} */ text) => { problems.push({ section, text }); };
  if (!(g.lengthM > 0)) add('length', 'Bitte die Länge des Silos in m eingeben.');
  const section = g.section ?? 'chamber';
  if (!SILO_SECTIONS.includes(section)) { add('shape', 'Bitte einen Querschnitt wählen.'); return problems; }
  if (section === 'bag') {
    if (!(g.diameterM > 0)) add('shape', 'Bitte den Durchmesser des Schlauchs in m eingeben.');
    if (g.bagHeightM !== undefined && !(g.bagHeightM > 0 && g.bagHeightM <= g.diameterM)) add('shape', 'Die Höhe des Schlauchs muss größer als 0 und höchstens so groß wie der Durchmesser sein.');
    return problems;
  }
  if (section === 'area') {
    if (!(g.areaM2 > 0)) add('shape', 'Bitte die Querschnittsfläche in m² eingeben.');
    return problems;
  }
  if (!(g.widthM > 0)) add('shape', section === 'chamber' ? 'Bitte die Breite des Silos in m eingeben.' : 'Bitte die Breite unten in m eingeben.');
  if (section !== 'chamber' && !(g.topWidthM > 0 && g.topWidthM <= g.widthM)) add('shape', 'Die Breite oben muss größer als 0 und höchstens so groß wie die Breite unten sein.');
  if (section === 'overfilled' && !(g.wallHeightM > 0)) add('shape', 'Bitte die Wandhöhe in m eingeben.');
  if (g.crownM !== undefined && !(g.crownM >= 0)) add('shape', 'Die Wölbung darf nicht negativ sein.');
  const hs = g.heights ?? [];
  if (!hs.length) { add('length', 'Bitte mindestens eine Höhe eingeben.'); return problems; }
  if (hs.some((/** @type {any} */ h) => !(h.heightM > 0))) add('length', 'Jede Höhe muss größer als 0 m sein.');
  const sections = hs.filter(isSection);
  if (sections.length && sections.length !== hs.length) { add('length', 'Bitte entweder Abschnitte oder Messpunkte verwenden, nicht beides.'); return problems; }
  if (sections.length) {
    const s = [...sections].sort((a, b) => a.fromM - b.fromM);
    let at = 0;
    for (const x of s) {
      if (!(x.toM > x.fromM)) { add('length', 'Ein Abschnitt muss bei „bis“ weiter sein als bei „von“.'); break; }
      if (Math.abs(x.fromM - at) > 0.01) { add('length', 'Die Abschnitte müssen das Silo lückenlos von 0 m bis zur Länge abdecken.'); break; }
      at = x.toM;
    }
    if (!problems.length && Math.abs(at - g.lengthM) > 0.01) add('length', 'Die Abschnitte müssen das Silo lückenlos von 0 m bis zur Länge abdecken.');
  } else if (hs.some((/** @type {any} */ h) => !(h.atM >= 0 && h.atM <= g.lengthM))) {
    add('length', 'Messpunkte müssen innerhalb der Silolänge liegen.');
  }
  return problems;
}

/** Meldungen ohne Abschnitt, siehe siloGeometryProblems @param {any} g @returns {string[]} */
export const validateSiloGeometry = (g) => siloGeometryProblems(g).map((p) => p.text);

/**
 * Restmenge aus der gemessenen Restlänge (vom Anschnitt bis zum Siloende). Dichte in kg TM/m³: aus dem Verbrauch
 * zwischen gespeicherten Messungen (siloDensity), sonst angegeben, sonst eingelagerte TM ÷ Volumen des ganzen Silos
 * (stimmt nur, wenn das Silo voll eingelagert wurde). FM über den TS-Gehalt des Bestands.
 * @param {{geometry:SiloGeometry, remainingLengthM:number, stockFmKg:number, stockDmKg:number, storedDmKg:number, measuredDensityKgDmPerM3?:number|null}} input
 */
export function siloCheck({ geometry: g, remainingLengthM, stockFmKg, stockDmKg, storedDmKg, measuredDensityKgDmPerM3 }) {
  const fullVolumeM3 = siloVolume(g);
  const remainingVolumeM3 = remainingVolume(g, remainingLengthM);
  const { densityKgDmPerM3, densitySource } = resolveDensity(g, fullVolumeM3, storedDmKg, measuredDensityKgDmPerM3);
  const dmFraction = stockFmKg > EPS ? stockDmKg / stockFmKg : null;
  const estimatedDmKg = densityKgDmPerM3 === null ? null : remainingVolumeM3 * densityKgDmPerM3;
  const estimatedFmKg = estimatedDmKg === null || !dmFraction ? null : estimatedDmKg / dmFraction;
  // Verglichen wird in TM; die FM von Maß und Bestand stehen mit demselben TS (dem des Bestands)
  return {
    fullVolumeM3, remainingVolumeM3, densityKgDmPerM3, densitySource,
    estimatedDmKg, estimatedFmKg,
    diffDmKg: estimatedFmKg === null || estimatedDmKg === null ? null : estimatedDmKg - stockDmKg,
    diffFmKg: estimatedFmKg === null ? null : estimatedFmKg - stockFmKg,
    diffShare: estimatedFmKg === null || estimatedDmKg === null || !(stockDmKg > EPS) ? null : estimatedDmKg / stockDmKg - 1,
  };
}

/**
 * Lagerdichte in kg TM/m³ in der Reihenfolge: aus dem Verbrauch (gemessen), sonst angegeben, sonst eingelagerte TM ÷
 * Volumen des ganzen Silos (stimmt nur bei voll eingelagertem Silo).
 * @param {SiloGeometry} g @param {number} fullVolumeM3 @param {number} storedDmKg @param {number|null} [measuredDensityKgDmPerM3]
 * @returns {{densityKgDmPerM3:number|null, densitySource:'measured'|'given'|'stored'|'none'}}
 */
function resolveDensity(g, fullVolumeM3, storedDmKg, measuredDensityKgDmPerM3) {
  const measured = /** @type {number} */ (measuredDensityKgDmPerM3) > 0;
  const given = !measured && /** @type {number} */ (g.densityKgDmPerM3) > 0;
  const stored = fullVolumeM3 > EPS && storedDmKg > EPS;
  const densityKgDmPerM3 = measured ? /** @type {number} */ (measuredDensityKgDmPerM3) : given ? /** @type {number} */ (g.densityKgDmPerM3) : stored ? storedDmKg / fullVolumeM3 : null;
  return { densityKgDmPerM3, densitySource: measured ? 'measured' : given ? 'given' : densityKgDmPerM3 === null ? 'none' : 'stored' };
}

/**
 * siloCheck für einen Lagerort aus der Bestandsrechnung: Bestand, eingelagerte TM der Chargen (TS der Charge, sonst
 * des Futtermittels) und die Chargen mit Bestand. Mit batchIds zählen nur diese Chargen (der aktuelle Silostock).
 * @param {{stock:any, storage:{id:string, geometry:SiloGeometry}, feeds:Record<string, {dmFraction?:number}>, remainingLengthM:number, measuredDensityKgDmPerM3?:number|null, batchIds?:string[]}} input
 */
export function siloCheckFor({ stock, storage, feeds, remainingLengthM, measuredDensityKgDmPerM3, batchIds }) {
  const s = stockOfSilo(stock, storage.id, feeds, batchIds);
  return {
    ...siloCheck({ geometry: storage.geometry, remainingLengthM, stockFmKg: s.stockFmKg, stockDmKg: s.stockDmKg, storedDmKg: s.storedDmKg, measuredDensityKgDmPerM3 }),
    batchIds: s.openBatchIds,
  };
}

/**
 * Prüfung einer eingegebenen, noch nicht gespeicherten Restlänge: Sie zählt schon als Messung für die Dichte aus dem
 * Verbrauch, damit die übernommene Inventur dieselbe Dichte nutzt wie die Kante danach. Ohne Zeitpunkt (at) nur die
 * gespeicherten Messungen.
 * @param {{status:{geometry:SiloGeometry, batchIds:string[], densitySince?:string|null, measurements:{id:string, at:string, remainingLengthM:number}[]}, stock:any, storage:{id:string},
 *   feeds:Record<string, {dmFraction?:number}>, limits?:import('./thresholds.js').SiloLimits, remainingLengthM:number, at:string|null}} input
 */
export function siloCheckEntered({ status, stock, storage, feeds, limits, remainingLengthM, at }) {
  const { geometry, batchIds } = status;
  const measurements = at === null ? status.measurements
    : [...status.measurements, { id: 'entered', at, remainingLengthM }].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const density = siloDensity({ geometry, measurements: measuredSince(measurements, status.densitySince), withdrawals: stock.withdrawals?.[storage.id] ?? [], limits });
  return siloCheckFor({ stock, storage: { id: storage.id, geometry }, feeds, remainingLengthM, measuredDensityKgDmPerM3: density.overall?.densityKgDmPerM3, batchIds });
}

/** Bestand, eingelagerte TM und Chargen mit Bestand eines Lagerorts (mit batchIds nur diese Chargen) */
function stockOfSilo(/** @type {any} */ stock, /** @type {string} */ storageId, /** @type {Record<string, {dmFraction?:number}>} */ feeds, /** @type {string[]|undefined} */ batchIds) {
  const s = stock.storages[storageId] ?? { remainingFmKg: 0, remainingDmKg: 0 };
  const only = batchIds ? new Set(batchIds) : null;
  const batches = Object.entries(stock.batches).filter(([id, b]) => /** @type {any} */ (b).storageId === storageId && (!only || only.has(id)));
  // Eingelagerte TM der Charge (Bezugs-TS); ältere Bestandsrechnung ohne storedDmKg: FM × TS
  const storedDmKg = batches.reduce((x, [, b]) => x + (/** @type {any} */ (b).storedDmKg ?? /** @type {any} */ (b).storedFmKg * (/** @type {any} */ (b).dmFraction ?? feeds[/** @type {any} */ (b).feedId]?.dmFraction ?? 0)), 0);
  return { stockFmKg: /** @type {number} */ (s.remainingFmKg), stockDmKg: /** @type {number} */ (s.remainingDmKg), storedDmKg, usePerDayDmKg: /** @type {number} */ (s.usePerDayDmKg ?? 0),
    openBatchIds: batches.filter(([, b]) => /** @type {any} */ (b).remainingFmKg > 0.5).map(([id]) => id) };
}

/** Volumen der Restlänge vom Anschnitt bis zum Siloende @param {SiloGeometry} g @param {number} remainingLengthM */
export function remainingVolume(g, remainingLengthM) {
  const r = Math.max(0, Math.min(remainingLengthM, g.lengthM));
  return g.faceAt === 'end' ? siloVolume(g, 0, r) : siloVolume(g, g.lengthM - r, g.lengthM);
}

/**
 * Gespeicherte Restlängen-Messungen eines Silos (Ereignis silo.measured), ohne stornierte, zeitlich sortiert. Mit
 * sinceAt (Beginn des Silostocks) nur Messungen des aktuellen Silostocks (bis einen Tag vor dem Beginn).
 * @param {import('./events.js').OmrEvent[]} events @param {string} storageId @param {string} [sinceAt]
 */
export function siloMeasurements(events, storageId, sinceAt) {
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  return events
    .filter((e) => e.type === 'silo.measured' && e.payload.storageId === storageId && !voided.has(e.id) && inStock(e.occurredAt, sinceAt))
    .map((e) => ({ id: e.id, at: e.occurredAt, remainingLengthM: /** @type {number} */ (e.payload.remainingLengthM) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * Lagerdichte aus dem Verbrauch: zwischen zwei Messungen entnommene TM (Fütterung und Verwurf, aus der
 * Bestandsrechnung) ÷ entnommenes Volumen. Gerechnet wird mit overall: immer von der ersten bis zur letzten Messung,
 * damit sich Messfehler herausmitteln, sobald sie den Mindestabstand haben (minAdvanceM Vorschub und minVolumeShare des
 * Silovolumens). sections (von einer Messung zur nächsten mit Mindestabstand) dienen nur der Orientierung. Eine Dichte
 * außerhalb minDensity–maxDensity gilt, ist aber markiert (implausible 'low'/'high'). pending: bisheriger Abstand,
 * solange er nicht reicht. Eine erste Messung mit der ganzen Silolänge am Tag des Anschnitts gilt als „voll“.
 * @param {{geometry:SiloGeometry, measurements:{id:string, at:string, remainingLengthM:number}[], withdrawals:{at:string, dmKg:number}[], limits?:import('./thresholds.js').SiloLimits}} input
 */
export function siloDensity({ geometry: g, measurements, withdrawals, limits = DEFAULT_THRESHOLDS.silo }) {
  const fullVolumeM3 = siloVolume(g);
  const between = (/** @type {any} */ a, /** @type {any} */ b) => {
    const volumeM3 = remainingVolume(g, a.remainingLengthM) - remainingVolume(g, b.remainingLengthM);
    const dmKg = withdrawals.filter((w) => w.at > a.at && w.at <= b.at).reduce((s, w) => s + w.dmKg, 0);
    const densityKgDmPerM3 = volumeM3 > 0.5 && dmKg > EPS ? dmKg / volumeM3 : null;
    const implausible = densityKgDmPerM3 === null ? undefined : densityKgDmPerM3 < limits.minDensity ? 'low' : densityKgDmPerM3 > limits.maxDensity ? 'high' : undefined;
    return { from: a.at, to: b.at, fromLengthM: a.remainingLengthM, toLengthM: b.remainingLengthM, volumeM3, dmKg, densityKgDmPerM3, ...(implausible ? { implausible } : {}) };
  };
  const distance = (/** @type {any} */ a, /** @type {any} */ b) => ({
    advanceM: Math.abs(a.remainingLengthM - b.remainingLengthM),
    volumeShare: fullVolumeM3 > EPS ? Math.abs(remainingVolume(g, a.remainingLengthM) - remainingVolume(g, b.remainingLengthM)) / fullVolumeM3 : 0,
  });
  const farEnough = (/** @type {any} */ a, /** @type {any} */ b) => {
    const d = distance(a, b);
    return d.advanceM >= limits.minAdvanceM - EPS && d.volumeShare >= limits.minVolumeShare - EPS;
  };
  /** @type {any[]} */
  const sections = [];
  let anchor = measurements[0];
  for (const m of measurements.slice(1)) {
    if (!farEnough(anchor, m)) continue;
    sections.push(between(anchor, m));
    anchor = m;
  }
  const first = measurements[0]; const last = measurements.at(-1);
  if (!first || !last || first === last) return { sections, overall: null, pending: null };
  if (!farEnough(first, last)) {
    return { sections, overall: null, pending: { fromAt: first.at, fromLengthM: first.remainingLengthM, toLengthM: last.remainingLengthM, ...distance(first, last), minAdvanceM: limits.minAdvanceM, minVolumeShare: limits.minVolumeShare } };
  }
  const overall = between(first, last);
  return { sections, overall: overall.densityKgDmPerM3 !== null ? overall : null, pending: null };
}

/**
 * Zeitpunkt, ab dem Messungen für die Dichte aus dem Verbrauch zählen: das letzte Nachfüllen oder Umlagern (hinein oder hinaus) im
 * aktuellen Silostock. Es ändert das Volumen ohne Verbrauch, über es hinweg käme eine falsche Dichte heraus. null: alle zählen.
 * @param {{events:import('./events.js').OmrEvent[], stock:any, storageId:string, startAt:string}} input @returns {string|null}
 */
export function siloDensitySince({ events, stock, storageId, startAt }) {
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  const stored = Object.values(stock.batches).filter((/** @type {any} */ b) => b.storageId === storageId).map((/** @type {any} */ b) => b.storedAt);
  const moved = events.filter((e) => e.type === 'batch.moved' && !voided.has(e.id) && (e.payload.toStorageId === storageId || stock.batches[e.payload.batchId]?.storageId === storageId)).map((e) => e.occurredAt);
  // Auch die Einlagerung, mit der der Silostock jetzt beginnt, war ein Nachfüllen, wenn danach noch aus einer älteren, inzwischen leeren Charge entnommen wurde
  const older = (/** @type {string|null} */ id) => !!id && stock.batches[id]?.storageId === storageId && stock.batches[id].storedAt < startAt;
  const onTop = [...(stock.costLog ?? []), ...(stock.inventoryLog ?? [])].some((/** @type {any} */ x) => x.at > startAt && older(x.batchId));
  return [...stored, ...moved].filter((at) => at > startAt || (onTop && at === startAt)).sort().at(-1) ?? null;
}

/** @template {{at:string}} M @param {M[]} measurements @param {string|null|undefined} since @returns {M[]} */
const measuredSince = (measurements, since) => (since ? measurements.filter((m) => m.at >= since) : measurements);

/** @param {{remainingLengthM:any, lengthM:number, date:string, today:string}} m @returns {string[]} */
export function validateSiloMeasurement({ remainingLengthM, lengthM, date, today }) {
  const problems = [];
  if (typeof remainingLengthM !== 'number' || !Number.isFinite(remainingLengthM) || remainingLengthM < 0 || remainingLengthM > lengthM + 0.01) {
    problems.push(`Die Restlänge muss zwischen 0 und ${String(lengthM).replace('.', ',')} m liegen.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) problems.push('Bitte das Datum der Messung angeben.');
  else if (date > today) problems.push('Eine Messung kann nicht in der Zukunft liegen.');
  return problems;
}

/** Liegt der Zeitpunkt im Silostock ab sinceAt? Einen Tag Spielraum für am Vortag erfasste Maße oder Messungen. */
function inStock(/** @type {string} */ at, /** @type {string|undefined} */ sinceAt) {
  return !sinceAt || Date.parse(at) >= Date.parse(sinceAt) - DAY_MS;
}

/**
 * Silostock eines Lagerorts: alle Chargen mit Bestand. Er beginnt mit der Einlagerung der ältesten davon (dem ersten
 * Einlagern in das leere Lager); ist das Lager leer, gibt es keinen Silostock.
 * @param {{batches:Record<string, any>}} stock @param {string} storageId
 * @returns {{startAt:string, batchIds:string[]}|null}
 */
export function siloStock(stock, storageId) {
  const batches = Object.entries(stock.batches)
    .filter(([, b]) => b.storageId === storageId && !b.empty && b.remainingFmKg > 0.5)
    .sort(([, a], [, b]) => (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : 0));
  if (!batches.length) return null;
  return { startAt: batches[0][1].storedAt, batchIds: batches.map(([id]) => id) };
}

/**
 * Gespeicherte Maße eines Lagerorts (Ereignis silo.dimensioned), ohne stornierte, zeitlich sortiert.
 * @param {import('./events.js').OmrEvent[]} events @param {string} storageId
 * @returns {{id:string, at:string, geometry:SiloGeometry}[]}
 */
export function siloDimensions(events, storageId) {
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  return events
    .filter((e) => e.type === 'silo.dimensioned' && e.payload.storageId === storageId && !voided.has(e.id))
    .map((e) => ({ id: e.id, at: e.occurredAt, recordedAt: e.recordedAt, geometry: /** @type {SiloGeometry} */ (e.payload.geometry) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.recordedAt < b.recordedAt ? -1 : 1))
    .map(({ id, at, geometry }) => ({ id, at, geometry }));
}

/**
 * Gültige Maße des aktuellen Silostocks: die neuesten Maße seit dem Beginn des Silostocks (einen Tag Spielraum).
 * Ist das Lager leer, laufen die Maße aus. Umstellung: Gibt es für den Lagerort noch keine Maße als Ereignis, gelten
 * die alten Maße am Lagerort (storage.geometry) ab dem Beginn des Silostocks.
 * @param {{events:import('./events.js').OmrEvent[], stock:{batches:Record<string, any>}, storage:{id:string, geometry?:SiloGeometry}}} input
 * @returns {{startAt:string, batchIds:string[], geometry:SiloGeometry|null, dimensionId:string|null, validFrom:string|null}|null}
 */
export function currentSiloGeometry({ events, stock, storage }) {
  const s = siloStock(stock, storage.id);
  if (!s) return null;
  const dims = siloDimensions(events, storage.id);
  if (!dims.length) {
    return storage.geometry ? { ...s, geometry: storage.geometry, dimensionId: null, validFrom: s.startAt } : { ...s, geometry: null, dimensionId: null, validFrom: null };
  }
  const d = dims.filter((x) => inStock(x.at, s.startAt)).at(-1);
  return d ? { ...s, geometry: d.geometry, dimensionId: d.id, validFrom: d.at } : { ...s, geometry: null, dimensionId: null, validFrom: null };
}

/**
 * Restlänge (vom Anschnitt bis zum Siloende), deren Volumen dem gegebenen entspricht; über das Höhenprofil rückwärts
 * gerechnet (Halbierung, das Volumen wächst mit der Restlänge). Über dem Volumen des ganzen Silos: ganze Länge.
 * @param {SiloGeometry} g @param {number} volumeM3
 */
export function remainingLengthForVolume(g, volumeM3) {
  if (!(volumeM3 > EPS)) return 0;
  if (volumeM3 >= siloVolume(g)) return g.lengthM;
  let lo = 0; let hi = g.lengthM;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (remainingVolume(g, mid) < volumeM3) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Stelle des Anschnitts ab Siloanfang bei der Restlänge @param {SiloGeometry} g @param {number} remainingLengthM */
export function faceAtM(g, remainingLengthM) {
  const r = Math.max(0, Math.min(remainingLengthM, g.lengthM));
  return g.faceAt === 'end' ? r : g.lengthM - r;
}

/**
 * Virtuelle Anschnittkante aus dem Bestand: Rest-TM ÷ Dichte = Restvolumen, daraus rückwärts die Restlänge und die
 * Stelle der Kante ab Siloanfang. Vorschub in cm/Tag aus dem Verbrauch je Tag (TM, wie bei der Reichweite): das
 * Volumen eines Tages, am Profil an der Kante in Länge umgerechnet. „Geschätzt“, solange es keine Messung im aktuellen
 * Silostock gibt. Mit der letzten Messung kommt deren Kante mit Datum dazu (durchgezogen dargestellt).
 * Mit `usedSinceDmKg` geht es von der letzten Messung aus weiter: gemessenes Restvolumen − seitdem entnommene TM ÷ Dichte
 * (`basis: 'measured'`), ohne Entnahme und ohne Dichte die gemessene Länge selbst.
 * @param {{geometry:SiloGeometry, stockDmKg:number, storedDmKg:number, measuredDensityKgDmPerM3?:number|null, usePerDayDmKg?:number,
 *   measurements?:{at:string, remainingLengthM:number}[], usedSinceDmKg?:number|null}} input
 * @returns {{basis:'measured'|'stock', densityKgDmPerM3:number|null, densitySource:'measured'|'given'|'stored'|'none', estimated:boolean, remainingVolumeM3:number|null,
 *   remainingLengthM:number|null, faceAtM:number|null, usedLengthM:number|null, clamped:'full'|null, advanceCmPerDay:number|null,
 *   lastMeasured:{at:string, remainingLengthM:number, faceAtM:number}|null}}
 */
export function siloFace({ geometry: g, stockDmKg, storedDmKg, measuredDensityKgDmPerM3, usePerDayDmKg = 0, measurements = [], usedSinceDmKg = null }) {
  const last = measurements.at(-1);
  const lastMeasured = last ? { at: last.at, remainingLengthM: last.remainingLengthM, faceAtM: faceAtM(g, last.remainingLengthM) } : null;
  const { densityKgDmPerM3, densitySource } = resolveDensity(g, siloVolume(g), storedDmKg, measuredDensityKgDmPerM3);
  const fromMeasured = !!last && usedSinceDmKg !== null;
  const base = { basis: /** @type {'measured'|'stock'} */ (fromMeasured ? 'measured' : 'stock'), densityKgDmPerM3, densitySource, estimated: !measurements.length, lastMeasured };
  if (densityKgDmPerM3 === null && fromMeasured && usedSinceDmKg <= EPS) {
    const lengthM = last.remainingLengthM;
    return { ...base, remainingVolumeM3: remainingVolume(g, lengthM), remainingLengthM: lengthM, faceAtM: faceAtM(g, lengthM), usedLengthM: g.lengthM - lengthM, clamped: null, advanceCmPerDay: null };
  }
  if (densityKgDmPerM3 === null) return { ...base, remainingVolumeM3: null, remainingLengthM: null, faceAtM: null, usedLengthM: null, clamped: null, advanceCmPerDay: null };
  const remainingVolumeM3 = fromMeasured ? Math.max(0, remainingVolume(g, last.remainingLengthM) - usedSinceDmKg / densityKgDmPerM3) : Math.max(0, stockDmKg) / densityKgDmPerM3;
  const full = siloVolume(g);
  const remainingLengthM = remainingLengthForVolume(g, remainingVolumeM3);
  let advanceCmPerDay = null;
  if (usePerDayDmKg > EPS && remainingVolumeM3 > EPS) {
    const after = remainingLengthForVolume(g, Math.max(0, remainingVolumeM3 - usePerDayDmKg / densityKgDmPerM3));
    advanceCmPerDay = (remainingLengthM - after) * 100;
  }
  return { ...base, remainingVolumeM3, remainingLengthM, faceAtM: faceAtM(g, remainingLengthM), usedLengthM: g.lengthM - remainingLengthM,
    clamped: remainingVolumeM3 > full + EPS ? 'full' : null, advanceCmPerDay };
}

/** Notiz einer aus der Restlänge übernommenen Inventur @param {number} remainingLengthM */
export const siloInventoryNote = (remainingLengthM) => `aus Restlänge ${String(remainingLengthM).replace('.', ',')} m`;

/** Mit der Messung zusammen gespeicherte Inventur aus ihrer Restlänge? Beide entstehen beim Übernehmen direkt nacheinander. */
function isInventoryOf(/** @type {import('./events.js').OmrEvent} */ e, /** @type {{at:string, remainingLengthM:number}} */ m) {
  return e.type === 'inventory.counted' && e.payload.note === siloInventoryNote(m.remainingLengthM)
    && Math.abs(Date.parse(e.occurredAt) - Date.parse(m.at)) < 60_000;
}

/**
 * Seit der letzten Messung entnommene TM (Fütterung und Verwurf). null, wenn die Messung nicht mehr als Ausgangspunkt taugt:
 * ohne Messung, wenn danach in dieses Silo eingelagert, umgelagert oder eine Inventur gemacht wurde (außer der aus dieser
 * Messung übernommenen), oder wenn die TM einer Entnahme fehlt. Dann gilt der Bestand.
 * @param {{events:import('./events.js').OmrEvent[], stock:any, storageId:string, measurements:{at:string, remainingLengthM:number}[]}} input @returns {number|null}
 */
export function siloUsedSinceMeasurement({ events, stock, storageId, measurements }) {
  const last = measurements.at(-1);
  if (!last) return null;
  const at = last.at;
  const here = (/** @type {string} */ batchId) => stock.batches[batchId]?.storageId === storageId;
  if (Object.values(stock.batches).some((/** @type {any} */ b) => b.storageId === storageId && b.storedAt > at)) return null;
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  const fromMeasurement = new Set(events.filter((e) => !voided.has(e.id) && isInventoryOf(e, last)).map((e) => `${e.occurredAt}|${e.payload.batchId}`));
  if ((stock.inventoryLog ?? []).some((/** @type {any} */ x) => x.at > at && here(x.batchId) && !fromMeasurement.has(`${x.at}|${x.batchId}`))) return null;
  if (events.some((e) => e.type === 'batch.moved' && e.occurredAt > at && !voided.has(e.id) && (e.payload.toStorageId === storageId || here(e.payload.batchId)))) return null;
  const since = (stock.withdrawals?.[storageId] ?? []).filter((/** @type {any} */ w) => w.at > at);
  if (since.some((/** @type {any} */ w) => w.fmKg > EPS && !(w.dmKg > 0))) return null;
  return since.reduce((/** @type {number} */ x, /** @type {any} */ w) => x + w.dmKg, 0);
}

/**
 * siloFace für einen Lagerort aus der Bestandsrechnung (Bestand, eingelagerte TM und Verbrauch je Tag in TM der
 * Chargen des aktuellen Silostocks).
 * @param {{stock:any, storage:{id:string, geometry:SiloGeometry}, feeds:Record<string, {dmFraction?:number}>, measurements?:{at:string, remainingLengthM:number}[], measuredDensityKgDmPerM3?:number|null, batchIds?:string[], usedSinceDmKg?:number|null}} input
 */
export function siloFaceFor({ stock, storage, feeds, measurements, measuredDensityKgDmPerM3, batchIds, usedSinceDmKg = null }) {
  const s = stockOfSilo(stock, storage.id, feeds, batchIds);
  return siloFace({ geometry: storage.geometry, stockDmKg: s.stockDmKg, storedDmKg: s.storedDmKg, measuredDensityKgDmPerM3, usePerDayDmKg: s.usePerDayDmKg, measurements, usedSinceDmKg });
}

/** Lagerarten, in denen ein Silostock mit Maßen liegen kann: Fahrsilo, freier Haufen, Siloschlauch */
export const SILO_KINDS = /** @type {const} */ (['bunker', 'heap', 'bag']);

/** @param {string|undefined} kind */
export const isSiloKind = (kind) => SILO_KINDS.includes(/** @type {any} */ (kind));

/** Querschnitte, die zur Lagerart passen (der erste ist der Standard) @param {string|undefined} kind */
export function sectionsForKind(kind) {
  if (kind === 'bag') return /** @type {const} */ (['bag', 'area']);
  if (kind === 'heap') return /** @type {const} */ (['heap', 'area']);
  return /** @type {const} */ (['chamber', 'overfilled', 'heap', 'area']);
}

/**
 * Entwurf der Maße für das Formular mit dem Querschnitt, Vorschlägen aus den Stammdaten (Kammerbreite, Wandhöhe) und
 * einer leeren Höhenzeile. @param {typeof SILO_SECTIONS[number]} section @param {{chamberWidthM?:number, wallHeightM?:number}} [storage]
 */
export function newSiloDraft(section, storage = {}) {
  const chamber = section === 'chamber' || section === 'overfilled';
  return { section, mode: 'sections', heights: [{ fromM: 0 }], faceAt: 'start',
    ...(chamber && storage.chamberWidthM ? { widthM: storage.chamberWidthM } : {}),
    ...(section === 'overfilled' && storage.wallHeightM ? { wallHeightM: storage.wallHeightM } : {}) };
}

/**
 * Querschnitt im Entwurf wechseln: Länge, Höhen, Anschnittseite, Dichte und Wölbung bleiben, fehlende Vorschläge
 * (Kammerbreite, Wandhöhe) kommen aus den Stammdaten dazu. @param {any} draft @param {typeof SILO_SECTIONS[number]} section @param {{chamberWidthM?:number, wallHeightM?:number}} [storage]
 */
export function switchSiloSection(draft, section, storage = {}) {
  const fresh = newSiloDraft(section, storage);
  const keep = (/** @type {string} */ k) => (draft[k] !== undefined ? draft[k] : fresh[/** @type {keyof typeof fresh} */ (k)]);
  const chamber = section === 'chamber' || section === 'overfilled';
  return { ...draft, section, widthM: chamber || section === 'heap' ? keep('widthM') : undefined,
    wallHeightM: section === 'overfilled' ? keep('wallHeightM') : undefined,
    topWidthM: section === 'heap' || section === 'overfilled' ? draft.topWidthM : undefined };
}

/**
 * Maße aus dem Formular: leere Zeilen weg, nur die Felder des gewählten Querschnitts. Beim Schlauch und bei „Fläche
 * direkt“ gibt es kein Höhenprofil. @param {any} g @returns {SiloGeometry}
 */
export function cleanSiloGeometry(g) {
  const fin = (/** @type {any} */ x) => (Number.isFinite(x) ? x : undefined);
  const section = SILO_SECTIONS.includes(g.section) ? g.section : 'chamber';
  const points = g.mode === 'points';
  const heights = constantSection({ ...g, section }) ? undefined : (g.heights ?? []).filter((/** @type {any} */ h) => Number.isFinite(h.heightM))
    .map((/** @type {any} */ h) => (points ? { atM: fin(h.atM), heightM: h.heightM } : { fromM: fin(h.fromM), toM: fin(h.toM), heightM: h.heightM }));
  const shape = section === 'bag' ? { diameterM: fin(g.diameterM), bagHeightM: fin(g.bagHeightM) }
    : section === 'area' ? { areaM2: fin(g.areaM2) }
      : { widthM: fin(g.widthM), crownM: fin(g.crownM), ...(section !== 'chamber' ? { topWidthM: fin(g.topWidthM) } : {}), ...(section === 'overfilled' ? { wallHeightM: fin(g.wallHeightM) } : {}) };
  return JSON.parse(JSON.stringify({ lengthM: fin(g.lengthM), section, ...shape, ...(heights ? { heights } : {}),
    faceAt: g.faceAt === 'end' ? 'end' : 'start', densityKgDmPerM3: fin(g.densityKgDmPerM3) }));
}

/** Maße einer gespeicherten Geometrie als Entwurf fürs Formular (Modus Abschnitte/Messpunkte ergänzen) @param {SiloGeometry} g */
export function siloDraftOf(g) {
  const draft = structuredClone(/** @type {any} */ (g));
  draft.section ??= 'chamber';
  draft.mode = draft.heights?.some((/** @type {any} */ h) => h.atM !== undefined) ? 'points' : 'sections';
  if (!draft.heights?.length) draft.heights = [{ fromM: 0 }];
  return draft;
}

/**
 * Höhenprofil entlang der Länge zum Zeichnen (nur Darstellung): Höhe an Wand bzw. Schulter an steps + 1 Stellen. Beim
 * Schlauch die Höhe des Schlauchs (sonst der Durchmesser), bei „Fläche direkt“ eine aus der Fläche abgeleitete Höhe.
 * @param {SiloGeometry} g @param {number} [steps]
 * @returns {{atM:number, heightM:number}[]}
 */
export function siloProfile(g, steps = 40) {
  const section = sectionOf(g);
  const flat = section === 'bag' ? (g.bagHeightM ?? g.diameterM ?? 0) : section === 'area' ? Math.sqrt(g.areaM2 ?? 0) : null;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const atM = (g.lengthM * i) / steps;
    return { atM, heightM: flat ?? heightAt(g, atM) };
  });
}

/**
 * Alles zum aktuellen Silostock eines Lagerorts auf einmal: gültige Maße, Messungen seit dem Beginn, Dichte aus dem
 * Verbrauch, virtuelle Anschnittkante samt Vorschub und das Profil zum Zeichnen. null ohne Silostock oder ohne Maße.
 * @param {{events:import('./events.js').OmrEvent[], stock:any, storage:{id:string, geometry?:SiloGeometry}, feeds:Record<string, {dmFraction?:number}>, limits?:import('./thresholds.js').SiloLimits}} input
 */
export function siloStatus({ events, stock, storage, feeds, limits }) {
  const current = currentSiloGeometry({ events, stock, storage });
  const geometry = current?.geometry;
  if (!current || !geometry) return null;
  const measurements = siloMeasurements(events, storage.id, current.startAt);
  const densitySince = siloDensitySince({ events, stock, storageId: storage.id, startAt: current.startAt });
  const density = siloDensity({ geometry, measurements: measuredSince(measurements, densitySince), withdrawals: stock.withdrawals?.[storage.id] ?? [], limits });
  const face = siloFaceFor({ stock, storage: { id: storage.id, geometry }, feeds, measurements, measuredDensityKgDmPerM3: density.overall?.densityKgDmPerM3, batchIds: current.batchIds,
    usedSinceDmKg: siloUsedSinceMeasurement({ events, stock, storageId: storage.id, measurements }) });
  return { geometry, startAt: current.startAt, batchIds: current.batchIds, measurements, densitySince, density, face, profile: siloProfile(geometry) };
}
