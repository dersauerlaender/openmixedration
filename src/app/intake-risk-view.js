// Milch bei mehr oder weniger Futteraufnahme: im Rationsformular und beim Vorschlag. Nur Darstellung.

import { hintText } from './ration-compare.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/intakerisk.js').intakeRisk>>} IntakeRisk */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** @param {IntakeRisk} risk Ration, beim Vorschlag die neue @param {number} f Tiere der Gruppe je gemolkener Kuh @param {IntakeRisk|null} [before] Ration vor dem Vorschlag @param {string} [was] Spaltenname dafür */
export function renderIntakeRisk(risk, f, before, was = 'jetzt') {
  const old = (/** @type {number} */ d) => { const x = d === 0 ? before?.milkKg : before?.cases.find((c) => c.deltaKg === d)?.milkKg; return x === undefined ? '–' : n(x * f); };
  const row = (/** @type {number} */ d, /** @type {number} */ milk) => `<tr><td>${d === 0 ? `wie geplant (${n(risk.dmKg)} kg TM)` : `${Math.abs(d)} kg TM ${d > 0 ? 'mehr' : 'weniger'}`}</td>${before ? `<td class="num">${old(d)}</td>` : ''}<td class="num">${n(milk * f)}</td></tr>`;
  const rows = [...risk.cases, { deltaKg: 0, milkKg: risk.milkKg }].sort((a, b) => a.deltaKg - b.deltaKg);
  const hints = (/** @type {boolean} */ more) => {
    const list = [...new Set(risk.cases.filter((c) => c.deltaKg > 0 === more).flatMap((c) => c.hints))];
    return list.length ? `<p class="small"><strong>Bei ${more ? 'mehr' : 'weniger'} Futteraufnahme außerhalb der Richtwerte:</strong> ${list.map(hintText).join(', ')}</p>` : '';
  };
  return `<table class="summary compact"><thead><tr><th>kg Milch je Kuh</th>${before ? `<th class="num">${was}</th><th class="num">neu</th>` : '<th class="num">reicht für</th>'}</tr></thead><tbody>${rows.map((c) => row(c.deltaKg, c.milkKg)).join('')}</tbody></table>
    ${hints(false)}${hints(true)}
    <p class="muted small help-text">Je Tier und Tag. Gerechnet ist, dass die Kühe am Trog mehr oder weniger von derselben Mischung fressen; Kraftfutter außerhalb des Trogs und Weide bleiben gleich. Eingerechnet ist, dass sie das Futter bei höherer Aufnahme etwas schlechter verwerten.</p>`;
}
