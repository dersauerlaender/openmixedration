// Silomaße und Restmenge: Fahrsilo mit Länge, Breite und Höhenprofil. Höhen als Abschnitte (von–bis, Höhe gilt als
// Mittelwert) oder als Messpunkte (bei x m, dazwischen linear, davor und danach gleichbleibend). Aus der gemessenen
// Restlänge und der Lagerdichte ergibt sich die Restmenge, zum Abgleich mit dem Bestand aus den Ereignissen.

const EPS = 1e-9;
const STEPS = 4000;

/** @typedef {{fromM:number, toM:number, heightM:number} | {atM:number, heightM:number}} HeightEntry */
/** @typedef {{lengthM:number, widthM:number, heights:HeightEntry[], faceAt?:'start'|'end', densityKgDmPerM3?:number}} SiloGeometry */

const isSection = (/** @type {any} */ h) => h.fromM !== undefined;

/** Höhe an Stelle x @param {SiloGeometry} g @param {number} x */
function heightAt(g, x) {
  const hs = /** @type {any[]} */ (g.heights);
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
  const dx = (b - a) / STEPS;
  let area = 0;
  for (let i = 0; i < STEPS; i++) area += heightAt(g, a + (i + 0.5) * dx) * dx;
  return area * g.widthM;
}

/** Prüft die Maße. Leere Liste = in Ordnung. @param {any} g */
export function validateSiloGeometry(g) {
  const problems = [];
  if (!(g.lengthM > 0)) problems.push('Bitte die Länge des Silos in m eingeben.');
  if (!(g.widthM > 0)) problems.push('Bitte die Breite des Silos in m eingeben.');
  const hs = g.heights ?? [];
  if (!hs.length) { problems.push('Bitte mindestens eine Höhe eingeben.'); return problems; }
  if (hs.some((/** @type {any} */ h) => !(h.heightM > 0))) problems.push('Jede Höhe muss größer als 0 m sein.');
  const sections = hs.filter(isSection);
  if (sections.length && sections.length !== hs.length) { problems.push('Bitte entweder Abschnitte oder Messpunkte verwenden, nicht beides.'); return problems; }
  if (sections.length) {
    const s = [...sections].sort((a, b) => a.fromM - b.fromM);
    let at = 0;
    for (const x of s) {
      if (!(x.toM > x.fromM)) { problems.push('Ein Abschnitt muss bei „bis“ weiter sein als bei „von“.'); break; }
      if (Math.abs(x.fromM - at) > 0.01) { problems.push('Die Abschnitte müssen das Silo lückenlos von 0 m bis zur Länge abdecken.'); break; }
      at = x.toM;
    }
    if (!problems.length && Math.abs(at - g.lengthM) > 0.01) problems.push('Die Abschnitte müssen das Silo lückenlos von 0 m bis zur Länge abdecken.');
  } else if (hs.some((/** @type {any} */ h) => !(h.atM >= 0 && h.atM <= g.lengthM))) {
    problems.push('Messpunkte müssen innerhalb der Silolänge liegen.');
  }
  return problems;
}

/**
 * Restmenge aus der gemessenen Restlänge (vom Anschnitt bis zum Siloende). Dichte in kg TM/m³: angegeben, sonst
 * eingelagerte TM ÷ Volumen des ganzen Silos (stimmt nur, wenn das Silo voll eingelagert wurde). FM über den
 * TS-Gehalt des Bestands.
 * @param {{geometry:SiloGeometry, remainingLengthM:number, stockFmKg:number, stockDmKg:number, storedDmKg:number}} input
 */
export function siloCheck({ geometry: g, remainingLengthM, stockFmKg, stockDmKg, storedDmKg }) {
  const fullVolumeM3 = siloVolume(g);
  const r = Math.max(0, Math.min(remainingLengthM, g.lengthM));
  const remainingVolumeM3 = g.faceAt === 'end' ? siloVolume(g, 0, r) : siloVolume(g, g.lengthM - r, g.lengthM);
  const given = g.densityKgDmPerM3 > 0;
  const densityKgDmPerM3 = given ? /** @type {number} */ (g.densityKgDmPerM3) : fullVolumeM3 > EPS && storedDmKg > EPS ? storedDmKg / fullVolumeM3 : null;
  const dmFraction = stockFmKg > EPS ? stockDmKg / stockFmKg : null;
  const estimatedDmKg = densityKgDmPerM3 === null ? null : remainingVolumeM3 * densityKgDmPerM3;
  const estimatedFmKg = estimatedDmKg === null || !dmFraction ? null : estimatedDmKg / dmFraction;
  return {
    fullVolumeM3, remainingVolumeM3, densityKgDmPerM3, densitySource: given ? 'given' : densityKgDmPerM3 === null ? 'none' : 'stored',
    estimatedDmKg, estimatedFmKg,
    diffFmKg: estimatedFmKg === null ? null : estimatedFmKg - stockFmKg,
    diffShare: estimatedFmKg === null || !(stockFmKg > EPS) ? null : estimatedFmKg / stockFmKg - 1,
  };
}

/**
 * siloCheck für einen Lagerort aus der Bestandsrechnung: Bestand, eingelagerte TM der Chargen (TS der Charge, sonst
 * des Futtermittels) und die Chargen mit Bestand.
 * @param {{stock:any, storage:{id:string, geometry:SiloGeometry}, feeds:Record<string, {dmFraction?:number}>, remainingLengthM:number}} input
 */
export function siloCheckFor({ stock, storage, feeds, remainingLengthM }) {
  const s = stock.storages[storage.id] ?? { remainingFmKg: 0, remainingDmKg: 0 };
  const batches = Object.entries(stock.batches).filter(([, b]) => /** @type {any} */ (b).storageId === storage.id);
  const storedDmKg = batches.reduce((x, [, b]) => x + /** @type {any} */ (b).storedFmKg * (/** @type {any} */ (b).dmFraction ?? feeds[/** @type {any} */ (b).feedId]?.dmFraction ?? 0), 0);
  return {
    ...siloCheck({ geometry: storage.geometry, remainingLengthM, stockFmKg: s.remainingFmKg, stockDmKg: s.remainingDmKg, storedDmKg }),
    batchIds: batches.filter(([, b]) => /** @type {any} */ (b).remainingFmKg > 0.5).map(([id]) => id),
  };
}
