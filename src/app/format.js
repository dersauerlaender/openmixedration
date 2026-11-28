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
 * Eingabe vom Ziffernblock („1.234,5“ oder „1234,5“) → Zahl
 * @param {string} text
 */
export function parseInput(text) {
  const n = Number(text.replace(/\./g, '').replace(',', '.'));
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
  const value = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(fraction * 100);
  return `${signed && fraction > 0 ? '+' : ''}${value} %`;
}
