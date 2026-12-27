import { deviationSeverity, ratedInDm } from '../core/reports.js';

/** Bewertungsstufen der Abweichung (aus den Einstellungen; setzt main.js vor dem Zeichnen) */
let grades;
/** @param {{excellent:number, good:number, fair:number, poor:number}} g */
export function setSeverityGrades(g) { grades = g; }

// Anzeige-Formatierung. Gerundet wird nur hier, nie im Rechenkern.

const kgFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const kgFormatFine = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

/**
 * kg mit einer Nachkommastelle, unter 10 kg mit zwei (Feinwaage).
 * @param {number} kg
 */
export function formatKg(kg) {
  return `${(Math.abs(kg) < 10 ? kgFormatFine : kgFormat).format(kg)} kg`;
}

/**
 * Zielgewicht für die Anzeige: auf den Anzeigeschritt der Waage gerundet, unter 10 kg genau.
 * @param {number} kg
 * @param {number} [scaleStep] z. B. 5 kg
 */
export function formatTarget(kg, scaleStep = 5) {
  if (Math.abs(kg) < 0.005) return '0 kg';
  if (Math.abs(kg) < 10) return formatKg(kg);
  const rounded = Math.round(kg / scaleStep) * scaleStep;
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(rounded)} kg`;
}

/**
 * Waagenstand für die Anzeige („Laden bis“, „Entladen bis“, Rest, im Wagen): immer auf den Anzeigeschritt der Waage
 * gerundet, auch unter 10 kg. Die Waage zeigt keine Feinwaage-Mengen an.
 * @param {number} kg @param {number} [scaleStep]
 */
export function formatReading(kg, scaleStep = 5) {
  const rounded = Math.round(kg / scaleStep) * scaleStep;
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(rounded === 0 ? 0 : rounded)} kg`;
}

/**
 * Eingabe vom Ziffernblock („1.234,5“ oder „1234,5“) → Zahl
 * @param {string} text
 */
export function parseInput(text) {
  const t = String(text).trim().replace(/\s/g, '');
  if (!t) return NaN;
  // Mit Komma: Punkte sind Tausenderpunkte. Ohne Komma: „2.358“ (genau drei Ziffern) ist ein Tausenderpunkt,
  // „3.3“ ein Dezimalpunkt, weil manche Handytastaturen nur einen Punkt anbieten.
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Bereich in kg, ganze Kilogramm, z. B. „500–700 kg“.
 * @param {number} minKg
 * @param {number} maxKg
 */
export function formatKgRange(minKg, maxKg) {
  const f = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  return `${f.format(minKg)}–${f.format(maxKg)} kg`;
}

/**
 * Prozent ohne Nachkommastelle, mit Vorzeichen auf Wunsch.
 * @param {number} fraction Anteil, z. B. 0.06
 * @param {boolean} [signed]
 */
export function formatPercent(fraction, signed = false) {
  // Erst runden, dann das Vorzeichen bestimmen: −0,04 % wird zu „0 %“, nicht „−0 %“
  const rounded = Math.round(fraction * 1000) / 10;
  if (rounded === 0) return '0 %';
  const value = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(rounded);
  return `${signed && rounded > 0 ? '+' : ''}${value} %`;
}

/**
 * Lagermengen: ab 10 t in t mit einer Nachkommastelle, darunter ganze kg.
 * @param {number} kg
 */
export function formatStock(kg) {
  if (Math.abs(kg) >= 10000) return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(kg / 1000)} t`;
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(kg)} kg`;
}

/** Datum TT.MM.JJ aus ISO-Zeitpunkt oder ISO-Datum, in Europe/Berlin @param {string} iso */
export function formatDate(iso) {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }).format(d);
}

/** Euro mit zwei Nachkommastellen @param {number} x */
export const formatEuro = (x) => `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)} €`;

/** Euro je t @param {number} x */
export const formatEuroPerT = (x) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x)} €/t`;

/** Abweichung als Prozent mit Farbstufe; die Zahl steht immer dabei @param {number|null|undefined} dev @param {boolean} [signed] */
export function devBadge(dev, signed = true) {
  if (dev === null || dev === undefined || !Number.isFinite(dev)) return '<span class="sev sev-none">–</span>';
  return `<span class="sev sev-${deviationSeverity(dev, grades)}">${formatPercent(dev, signed)}</span>`;
}


/**
 * FM-Abweichung einer Fütterung: mit freier Kategorie ohne Farbe, weil dort die TM zählt
 * @param {number|null|undefined} dev @param {{basis?:string}[]|undefined} items Positionen der Fütterung
 */
export function fmDevBadge(dev, items) {
  if (!ratedInDm(items) || dev === null || dev === undefined || !Number.isFinite(dev)) return devBadge(dev);
  return `<span class="sev sev-none">${formatPercent(dev, true)}</span>`;
}

/** Grenze laut Hersteller: „20 % der Ration, 5 kg FM je Tier und Tag“ @param {import('../core/nutrients.js').MakerLimit} m */
export function makerText(m) {
  const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(x);
  return [...(m.maxPercent === undefined ? [] : [`${n(m.maxPercent)}\u00a0% der Ration`]), ...(m.maxFmKg === undefined ? [] : [`${n(m.maxFmKg)}\u00a0kg FM je Tier und Tag`])].join(' und ');
}
