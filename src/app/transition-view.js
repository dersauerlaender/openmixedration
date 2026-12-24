// Rationsübergang: Text und Hinweis, z. B. „Übergang Tag 2 von 4: 40 % neue Ration“

import { esc } from './home.js';

/** „Übergang Tag 2 von 4: 40 % neue Ration“ @param {{day:number, days:number, share:number}} t */
export const transitionText = (t) => `Übergang Tag ${t.day} von ${t.days}: ${Math.round(t.share * 100)}\u00a0% neue Ration`;

/** Hinweis zum laufenden Übergang @param {any} t aus rationOnDay oder der Fütterung @param {boolean} [canEnd] mit „Übergang beenden“ */
export function renderTransition(t, canEnd = false) {
  if (!t) return '';
  if (t.failed) return `<p class="message small">Kein Übergang möglich: „${esc(t.fromRationName)}“ lässt sich nicht mehr rechnen, z. B. weil ein Mischlager leer ist. Es gilt voll die neue Ration.</p>`;
  return `<div class="message small transition-note"><strong>${esc(transitionText(t))}</strong><br>Rest aus „${esc(t.fromRationName)}“.${canEnd ? ' <button class="link small" data-action="transition-end">Übergang beenden</button>' : ''}</div>`;
}
