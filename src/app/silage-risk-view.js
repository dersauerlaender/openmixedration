// Milch bei schlechterer Silage: im Rationsformular und beim Vorschlag. Nur Darstellung.

import { WORSE_DM, WORSE_OMD } from '../core/index.js';
import { esc } from './home.js';
import { hintText } from './ration-compare.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/silagerisk.js').silageRisk>>} Risk */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
const NAMES = { dm: `TS ${Math.round(WORSE_DM * 100)} Punkte niedriger`, quality: `Verdaulichkeit ${WORSE_OMD} Punkte niedriger`, both: 'beides zusammen' };

/** @param {Risk} risk Ration, beim Vorschlag die neue @param {number} f Tiere der Gruppe je gemolkener Kuh @param {Risk|null} [before] Ration vor dem Vorschlag @param {string} [was] Spaltenname dafür */
export function renderSilageRisk(risk, f, before, was = 'jetzt') {
  const old = (/** @type {string} */ key) => { const x = key === 'base' ? before?.milkKg : before?.cases.find((c) => c.key === key)?.milkKg; return x === undefined ? '–' : n(x * f); };
  const row = (/** @type {string} */ key, /** @type {string} */ name, /** @type {number} */ milk) => `<tr><td>${name}</td>${before ? `<td class="num">${old(key)}</td>` : ''}<td class="num">${n(milk * f)}</td></tr>`;
  const hints = [...new Set(risk.cases.flatMap((c) => c.hints))];
  return `<table class="summary compact"><thead><tr><th>kg Milch je Kuh</th>${before ? `<th class="num">${was}</th><th class="num">neu</th>` : '<th class="num">reicht für</th>'}</tr></thead><tbody>
      ${row('base', 'Silage wie eingetragen', risk.milkKg)}${risk.cases.map((c) => row(c.key, NAMES[c.key], c.milkKg)).join('')}</tbody></table>
    ${hints.length ? `<p class="small"><strong>Dann${before ? ' mit den neuen Mengen' : ''} außerhalb der Richtwerte:</strong> ${hints.map(hintText).join(', ')}</p>` : ''}
    ${risk.unknown.length ? `<p class="muted small">Ohne Angabe zur Verdaulichkeit (OMD): ${risk.unknown.map(esc).join(', ')}. Deshalb steht hier nur der TS-Gehalt.</p>` : ''}
    <p class="muted small help-text">Gerechnet für ${risk.names.map(esc).join(', ')}, bei gleicher Menge FM. So viel Abweichung kommt leicht vor, etwa nach Regen, am Siloanschnitt oder bei spätem Schnitt. Fressen die Kühe bei niedrigerem TS-Gehalt mehr FM, fällt der Verlust kleiner aus.</p>`;
}
