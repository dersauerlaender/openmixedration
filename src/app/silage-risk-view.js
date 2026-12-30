// Milch bei schlechterer Silage: im Rationsformular und beim Vorschlag. Nur Darstellung.

import { tr } from './i18n.js';
import { WORSE_DM, WORSE_OMD } from '../core/index.js';
import { esc } from './home.js';
import { hintText } from './ration-compare.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/silagerisk.js').silageRisk>>} Risk */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
const caseNames = () => ({ dm: tr('TS {value} Punkte niedriger', { value: Math.round(WORSE_DM * 100) }), quality: tr('Verdaulichkeit {value} Punkte niedriger', { value: WORSE_OMD }), both: tr('beides zusammen') });

/** @param {Risk} risk Ration, beim Vorschlag die neue @param {number} f Tiere der Gruppe je gemolkener Kuh @param {Risk|null} [before] Ration vor dem Vorschlag @param {string} [was] Spaltenname dafür */
export function renderSilageRisk(risk, f, before, was = tr('jetzt')) {
  const old = (/** @type {string} */ key) => { const x = key === 'base' ? before?.milkKg : before?.cases.find((c) => c.key === key)?.milkKg; return x === undefined ? '–' : n(x * f); };
  const row = (/** @type {string} */ key, /** @type {string} */ name, /** @type {number} */ milk) => `<tr><td>${name}</td>${before ? `<td class="num">${old(key)}</td>` : ''}<td class="num">${n(milk * f)}</td></tr>`;
  const hints = [...new Set(risk.cases.flatMap((c) => c.hints))];
  return `<table class="summary compact"><thead><tr><th>${tr('kg Milch je Kuh')}</th>${before ? `<th class="num">${was}</th><th class="num">${tr('neu')}</th>` : `<th class="num">${tr('reicht für')}</th>`}</tr></thead><tbody>
      ${row('base', tr('Silage wie eingetragen'), risk.milkKg)}${risk.cases.map((c) => row(c.key, caseNames()[c.key], c.milkKg)).join('')}</tbody></table>
    ${hints.length ? `<p class="small"><strong>${before ? tr('Dann mit den neuen Mengen außerhalb der Richtwerte:') : tr('Dann außerhalb der Richtwerte:')}</strong> ${hints.map(hintText).join(', ')}</p>` : ''}
    ${risk.unknown.length ? `<p class="muted small">${tr('Ohne Angabe zur Verdaulichkeit (OMD): {list}. Deshalb steht hier nur der TS-Gehalt.', { list: risk.unknown.map(esc).join(', ') })}</p>` : ''}
    <p class="muted small help-text">${tr('Gerechnet für {name}, bei gleicher Menge FM. So viel Abweichung kommt leicht vor, etwa nach Regen, am Siloanschnitt oder bei spätem Schnitt. Fressen die Kühe bei niedrigerem TS-Gehalt mehr FM, fällt der Verlust kleiner aus.', { name: risk.names.map(esc).join(', ') })}</p>`;
}
