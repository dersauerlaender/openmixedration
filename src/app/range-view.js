// Rechnung zur Reichweite eines Futtermittels: Entnahmen der letzten Tage, Zeitraum, Verbrauch je Tag, Reichweite

import { esc } from './home.js';
import { formatStock, formatDate } from './format.js';

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const n = (/** @type {number} */ x, d = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }).format(x);
const KIND = { feeding: 'Fütterung', bales: 'Ballen vorgelegt', supplement: 'Zufütterung' };

/**
 * @param {ReturnType<typeof import('../core/ranges.js').feedRanges>[number]} r
 * @param {{name:string, usage:any, plannedText?:string}} info
 */
export function renderRangeDetail(r, info) {
  const u = info.usage;
  // Laufende Vorlage nach Bedarf zählt nicht, solange es fertige gibt
  const skipsRunning = (u?.entries ?? []).some((/** @type {any} */ w) => !w.running) && (u?.entries ?? []).some((/** @type {any} */ w) => w.running);
  const rows = (u?.entries ?? []).map((/** @type {any} */ w) => `<tr class="${w.running && skipsRunning ? 'faded' : ''}">
      <td>${esc(when(w.at))}<br><span class="muted small">${esc(KIND[/** @type {keyof typeof KIND} */ (w.kind)] ?? '')}${w.label ? ` · ${esc(w.label)}` : ''}${w.kind === 'supplement' ? (w.source === 'actual' ? ' · Ist' : ' · geschätzt') : ''}</span></td>
      <td class="num">${esc(formatStock(w.fmKg))}<br><span class="muted small">${w.until ? `bis ${esc(when(w.until))}` : skipsRunning ? 'läuft noch, zählt erst ab der nächsten Vorlage' : 'läuft noch'}</span></td></tr>`).join('');
  const calc = r.basis === 'actual' && u ? `
    <h3>Rechnung</h3>
    <table class="summary"><tbody>
      <tr><td>Verbraucht im Zeitraum</td><td class="num">${esc(formatStock(u.totalFmKg))}</td></tr>
      <tr><td>Zeitraum<br><span class="muted small">${esc(when(u.from))} bis ${esc(when(u.to))}</span></td><td class="num">${n(u.days, 2)} Tage</td></tr>
      <tr class="total"><td>Verbrauch je Tag</td><td class="num">${esc(formatStock(r.perDayFmKg))}</td></tr>
      <tr><td>Bestand jetzt</td><td class="num">${esc(formatStock(r.remainingFmKg))}</td></tr>
      <tr class="total"><td>Reichweite</td><td class="num">${r.daysLeft === null ? '–' : `${n(r.daysLeft)} Tage`}</td></tr>
      ${r.emptyOn ? `<tr><td>Leer am</td><td class="num">${esc(formatDate(r.emptyOn))}</td></tr>` : ''}
    </tbody></table>
    <p class="muted small">Der Zeitraum beginnt mit der ersten Entnahme der letzten ${u.rangeDays} Tage und endet, wenn die letzte aufgebraucht ist: Eine Fütterung reicht für ihre Stunden, Zufütterung bis zum Ende ihres Tagesabschnitts, Ballen nach Bedarf bis zur nächsten Vorlage derselben Gruppen. Eine gerade laufende Vorlage nach Bedarf zählt noch nicht; der Zeitraum endet dann an ihrem Beginn. Sonst mindestens bis jetzt, höchstens ${u.rangeDays} Tage${u.capped ? ' (hier gekürzt)' : ''}. Verwurf und Inventurdifferenzen zählen nicht als Verbrauch, ändern aber den Bestand.</p>` : `
    <h3>Rechnung</h3>
    <p>${r.basis === 'plan' ? `In den letzten Tagen nichts verbraucht. Gerechnet mit der Ration: ${esc(formatStock(r.perDayFmKg))} je Tag${info.plannedText ? ` (${esc(info.plannedText)})` : ''}.` : 'Kein Verbrauch und keine Menge aus einer Ration bekannt.'}</p>
    ${r.daysLeft !== null ? `<p>${esc(formatStock(r.remainingFmKg))} ÷ ${esc(formatStock(r.perDayFmKg))} je Tag = <strong>${n(r.daysLeft)} Tage</strong>${r.emptyOn ? `, leer am ${esc(formatDate(r.emptyOn))}` : ''}.</p>` : ''}`;
  return `<section class="card">
    <h2>${esc(info.name)}</h2>
    ${rows ? `<h3>Entnahmen der letzten Tage</h3><table class="summary compact"><tbody>${rows}</tbody></table>` : ''}
    ${calc}
  </section>`;
}
