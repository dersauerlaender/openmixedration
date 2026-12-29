// Rationsübergang: Text und Hinweis, z. B. „Übergang Tag 2 von 4: 40 % neue Ration“

import { esc } from './home.js';
import { tr } from './i18n.js';

/** „Übergang Tag 2 von 4: 40 % neue Ration“ @param {{day:number, days:number, share:number}} t */
export const transitionText = (t) => tr('Übergang Tag {day} von {days}: {percent} neue Ration', { day: t.day, days: t.days, percent: `${Math.round(t.share * 100)}\u00a0%` });

/** Hinweis zum laufenden Übergang @param {any} t aus rationOnDay oder der Fütterung @param {boolean} [canEnd] mit „Übergang beenden“ */
export function renderTransition(t, canEnd = false) {
  if (!t) return '';
  if (t.failed) return `<p class="message small">${tr('Kein Übergang möglich: „{name}“ lässt sich nicht mehr rechnen, z. B. weil ein Mischlager leer ist. Es gilt voll die neue Ration.', { name: esc(t.fromRationName) })}</p>`;
  return `<div class="message small transition-note"><strong>${esc(transitionText(t))}</strong><br>${tr('Rest aus „{name}“.', { name: esc(t.fromRationName) })}${canEnd ? ` <button class="link small" data-action="transition-end">${tr('Übergang beenden')}</button>` : ''}</div>`;
}
