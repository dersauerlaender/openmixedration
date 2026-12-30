// Milch bei mehr oder weniger Futteraufnahme: im Rationsformular und beim Vorschlag. Nur Darstellung.

import { tr } from './i18n.js';
import { hintText } from './ration-compare.js';

/** @typedef {NonNullable<ReturnType<typeof import('../core/intakerisk.js').intakeRisk>>} IntakeRisk */

const n = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** @typedef {{choice:string, planDmKg:number, dmKg:number, eatenDmKg?:number, outside?:string[]}} IntakeChoice Futteraufnahme in kg TM je Tier und Tag: laut Ration, gewählt, zuletzt gefressen; outside: dadurch zusätzlich außerhalb der Richtwerte */
/** Wählbare Futteraufnahme: Abweichung von der Ration in kg TM je Tier und Tag */
const CHOICES = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2];

/** Auswahl der Futteraufnahme @param {IntakeChoice} i */
export function intakeSelect(i) {
  const option = (/** @type {string} */ value, /** @type {string} */ text) => `<option value="${value}" ${value === i.choice ? 'selected' : ''}>${text}</option>`;
  return `<label class="input"><span class="label">${tr('Futteraufnahme je Tier und Tag')}</span><select data-plan-intake>${i.eatenDmKg === undefined ? '' : option('eaten', tr('zuletzt gefressen: {count} kg TM', { count: n(i.eatenDmKg) }))}${CHOICES.map((d) => option(String(d), d === 0 ? tr('wie in der Ration: {count} kg TM', { count: n(i.planDmKg) }) : tr('{count} kg TM ({value}{count2})', { count: n(i.planDmKg + d), value: d > 0 ? '+' : '−', count2: n(Math.abs(d)) }))).join('')}</select></label>`;
}

/** Andere Futteraufnahme als in der Ration gewählt? @param {IntakeChoice|null|undefined} i */
export const intakeMoved = (i) => !!i && Math.abs(i.dmKg - i.planDmKg) > 1e-6;

/** Worauf sich „bisher“ bezieht, nur bei anderer Futteraufnahme @param {IntakeChoice|null|undefined} i */
export const intakeBasis = (i) => (!i || !intakeMoved(i) ? '' : `<p class="small">${tr('Gerechnet mit')} <strong>${tr('{count} kg TM', { count: n(i.dmKg) })}</strong> ${tr('je Tier statt {count}. „Bisher“ ist deine jetzige Mischung, am Trog auf diese Menge umgerechnet. Übernehmen ändert deshalb alle Mengen am Trog.', { count: n(i.planDmKg) })}</p>
    ${i.outside?.length ? `<p class="message small"><strong>${tr('Durch die andere Futteraufnahme außerhalb der Richtwerte:')}</strong> ${i.outside.map(hintText).join(', ')}</p>` : ''}`);

/** @param {IntakeRisk} risk Ration, beim Vorschlag die neue @param {number} f Tiere der Gruppe je gemolkener Kuh @param {IntakeRisk|null} [before] Ration vor dem Vorschlag @param {string} [was] Spaltenname dafür */
export function renderIntakeRisk(risk, f, before, was = tr('jetzt')) {
  const old = (/** @type {number} */ d) => { const x = d === 0 ? before?.milkKg : before?.cases.find((c) => c.deltaKg === d)?.milkKg; return x === undefined ? '–' : n(x * f); };
  const row = (/** @type {number} */ d, /** @type {number} */ milk) => `<tr><td>${d === 0 ? tr('wie geplant ({count} kg TM)', { count: n(risk.dmKg) }) : d > 0 ? tr('{count} kg TM mehr', { count: d }) : tr('{count} kg TM weniger', { count: -d })}</td>${before ? `<td class="num">${old(d)}</td>` : ''}<td class="num">${n(milk * f)}</td></tr>`;
  const rows = [...risk.cases, { deltaKg: 0, milkKg: risk.milkKg }].sort((a, b) => a.deltaKg - b.deltaKg);
  const hints = (/** @type {boolean} */ more) => {
    const list = [...new Set(risk.cases.filter((c) => c.deltaKg > 0 === more).flatMap((c) => c.hints))];
    return list.length ? `<p class="small"><strong>${more ? tr('Bei mehr Futteraufnahme außerhalb der Richtwerte:') : tr('Bei weniger Futteraufnahme außerhalb der Richtwerte:')}</strong> ${list.map(hintText).join(', ')}</p>` : '';
  };
  return `<table class="summary compact"><thead><tr><th>${tr('kg Milch je Kuh')}</th>${before ? `<th class="num">${was}</th><th class="num">${tr('neu')}</th>` : `<th class="num">${tr('reicht für')}</th>`}</tr></thead><tbody>${rows.map((c) => row(c.deltaKg, c.milkKg)).join('')}</tbody></table>
    ${hints(false)}${hints(true)}
    <p class="muted small help-text">${tr('Je Tier und Tag. Gerechnet ist, dass die Kühe am Trog mehr oder weniger von derselben Mischung fressen; Kraftfutter außerhalb des Trogs und Weide bleiben gleich. Eingerechnet ist, dass sie das Futter bei höherer Aufnahme etwas schlechter verwerten.')}</p>`;
}
