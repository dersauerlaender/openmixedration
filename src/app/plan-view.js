// Rationsvorschläge: Einstieg in der Ration und Seite mit dem Vorschlag. Nur Darstellung.

import { PLAN_GOALS } from '../core/index.js';
import { renderDisclaimer } from './disclaimer.js';
import { actionBar } from './form.js';
import { formatStock } from './format.js';
import { esc } from './home.js';
import { renderIntakeRisk } from './intake-risk-view.js';
import { hintText, renderCompareBody } from './ration-compare.js';
import { HINT_NAMES } from './ration-nutrition.js';
import { goalText } from './stock-goals-view.js';
import { renderSilageRisk } from './silage-risk-view.js';

/** @typedef {import('../core/rationplan.js').PlanGoal} PlanGoal */
/** @typedef {import('../core/rationplan.js').Binding} Binding */
/**
 * @typedef {{choice:string, planDmKg:number, dmKg:number, eatenDmKg?:number, outside?:string[]}} PlanIntake Futteraufnahme in kg TM je Tier und Tag: laut Ration, gewählt, zuletzt gefressen; outside: dadurch zusätzlich außerhalb der Richtwerte
 * @typedef {{compare:{now:any, before:any, diff:any}, ranges:ReturnType<typeof import('../core/rationrange.js').rangeChanges>}} PlanAdapt gleiche Mischung für die gewählte Futteraufnahme
 */
/**
 * @typedef {{status:'ok'|'none', goal:PlanGoal, step:number, binding:Binding[], compare?:{now:any, before:any, diff:any}, stationChanged?:boolean, closer?:string[], risk?:import('./silage-risk-view.js').Risk|null, ranges?:ReturnType<typeof import('../core/rationrange.js').rangeChanges>, saves?:boolean, missing?:{name:string, until:string, fmKg:number}[], riskBefore?:import('./silage-risk-view.js').Risk|null, intakeRisk?:import('./intake-risk-view.js').IntakeRisk|null, intakeBefore?:import('./intake-risk-view.js').IntakeRisk|null}
 *   |{status:'nutrients'|'price', goal:PlanGoal, step:number, names:string[]}|{status:'milkPrice'|'healthy', goal:PlanGoal, step:number}} PlanView
 */

/** @type {Record<PlanGoal, {name:string, text:string}>} */
export const GOALS = {
  iofc: { name: 'Günstiger', text: 'Höchster IOFC: Mehr Milch zählt mehr als niedrige Futterkosten, wenn unter dem Strich mehr übrig bleibt.' },
  milk: { name: 'Mehr Milch', text: 'Möglichst viel Milch aus dem Futter, ohne Rücksicht auf die Kosten.' },
  healthy: { name: 'Gesünder', text: 'Bringt Werte näher an die Richtwerte, die jetzt daneben liegen. Die Milch darf dabei höchstens 1 % sinken.' },
  both: { name: 'Günstiger und gesünder', text: 'Näher an die Richtwerte, ohne dass der IOFC sinkt.' },
};
export const PLAN_STEPS = [0.05, 0.1, 0.2, 0.5];
/** Wählbare Futteraufnahme: Abweichung von der Ration in kg TM je Tier und Tag */
export const PLAN_INTAKES = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2];
const kg = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** Auswahl der Futteraufnahme @param {PlanIntake} i */
function intakeSelect(i) {
  const option = (/** @type {string} */ value, /** @type {string} */ text) => `<option value="${value}" ${value === i.choice ? 'selected' : ''}>${text}</option>`;
  return `<label class="input"><span class="label">Futteraufnahme je Tier und Tag</span><select data-plan-intake>${i.eatenDmKg === undefined ? '' : option('eaten', `zuletzt gefressen: ${kg(i.eatenDmKg)} kg TM`)}${PLAN_INTAKES.map((d) => option(String(d), d === 0 ? `wie in der Ration: ${kg(i.planDmKg)} kg TM` : `${kg(i.planDmKg + d)} kg TM (${d > 0 ? '+' : '−'}${kg(Math.abs(d))})`)).join('')}</select></label>`;
}

/** Abschnitt in der Ration */
export const renderPlanEntry = () => `<h3>Vorschlag für die Mengen</h3>
    <div class="plan-goals">${PLAN_GOALS.map((g) => `<button class="secondary" data-action="plan-open" data-value="${g}">${GOALS[g].name}</button>`).join('')}</div>
    <p class="muted small help-text">Die App ändert nur die Mengen der Futtermittel, die schon in der Ration sind, in kleinen Schritten und innerhalb deiner Mindest- und Höchstmengen. Hast du Vorratsziele festgelegt, gehen sie vor. Du siehst zuerst, was sich ändert. Gespeichert wird nichts von selbst.</p>`;

/** Was einen weitergehenden Vorschlag aufhält @param {Binding[]} binding @param {number} step */
function reasons(binding, step) {
  const percent = `${Math.round(step * 100)}\u00a0%`;
  return binding.map((b) => {
    if (b.type === 'step') return `${esc(b.name)} ist schon ${percent} ${b.kind === 'high' ? 'mehr' : 'weniger'}`;
    if (b.type === 'limit') return `deine ${b.kind === 'high' ? 'Höchstmenge' : 'Mindestmenge'} bei ${esc(b.name)}`;
    if (b.type === 'daily') return `übliche Höchstmenge für ${esc(b.name)} (Einstellungen)`;
    if (b.type === 'stock') return `dein Vorratsziel bei ${esc(b.name)}`;
    if (b.type === 'maker') return `Grenze laut Hersteller bei ${esc(b.name)}`;
    return `Richtwert für ${HINT_NAMES[b.key] ?? b.key}`;
  });
}

/**
 * @param {PlanView & {intake?:PlanIntake, adapt?:PlanAdapt}} plan
 * @param {{rationName:string, milkCt:number|null, provisional:boolean, milkFactor:number}} info
 */
export function renderPlan(plan, info) {
  const goal = GOALS[plan.goal];
  const head = `<div class="plan-goals">${PLAN_GOALS.map((g) => `<button class="secondary${g === plan.goal ? ' on' : ''}" data-action="plan-goal" data-value="${g}" aria-pressed="${g === plan.goal}">${GOALS[g].name}</button>`).join('')}</div>
      <p class="muted small">${goal.text}</p>
      <div class="form"><label class="input"><span class="label">Größte Änderung je Futtermittel</span><select data-plan-step>${PLAN_STEPS.map((s) => `<option value="${s}" ${s === plan.step ? 'selected' : ''}>${Math.round(s * 100)} %</option>`).join('')}</select></label>${plan.intake ? intakeSelect(plan.intake) : ''}</div>`;
  const moved = !!plan.intake && Math.abs(plan.intake.dmKg - plan.intake.planDmKg) > 1e-6;
  const was = moved ? 'bisher' : 'jetzt';
  const outside = plan.intake?.outside?.length ? `<p class="message small"><strong>Durch die andere Futteraufnahme außerhalb der Richtwerte:</strong> ${plan.intake.outside.map(hintText).join(', ')}</p>` : '';
  const page = (/** @type {string} */ body, ok = false) => `<section class="card"><h2>${esc(info.rationName || 'Ration')}</h2>${head}${body}
      ${ok ? renderDisclaimer() + actionBar({ ok: 'Übernehmen', okAction: 'plan-apply', cancel: 'Abbrechen' }) : actionBar({ ok: 'Zurück', okAction: 'back' })}</section>`;
  if (plan.status === 'nutrients') return page(`<p class="message small">Für ${plan.names.map(esc).join(', ')} fehlen Nährstoffe. Ohne sie lässt sich nichts vorschlagen.</p><button class="secondary" data-action="open-view" data-view="nutrients">Nährstoffe eintragen</button>`);
  if (plan.status === 'price') return page(`<p class="message small">Für ${plan.names.map(esc).join(', ')} fehlt der Preis. Trage ihn bei der Charge im Lager ein, bei eigenem Futter zum Beispiel die Herstellungskosten.</p>`);
  if (plan.status === 'milkPrice') return page('<p class="message small">Es fehlt der Milchpreis (unter „Milch eintragen“).</p>');
  // Keine bessere Mischung, aber eine andere Futteraufnahme: die jetzige Mischung darauf anpassen
  const adapt = (/** @type {string} */ intro, rest = '') => {
    const a = /** @type {PlanAdapt} */ (plan.adapt);
    return page(`<p class="message small">${intro} Übernehmen passt die Mengen am Trog an die gewählte Futteraufnahme an, die Mischung bleibt gleich. Die geschätzte Milch gilt nur, wenn die Kühe wirklich so viel fressen.</p><h3>Veränderung</h3>${renderCompareBody(a.compare, { lactating: true, milkCt: info.milkCt, provisional: info.provisional, milkFactor: info.milkFactor, ranges: a.ranges, words: ['bisher', 'neu'] })}${rest}`, true);
  };
  if (plan.status === 'healthy' && plan.adapt) return adapt('Alle Richtwerte sind eingehalten.');
  if (plan.status === 'healthy') return page('<p class="message ok small">Alle Richtwerte sind eingehalten. Hier gibt es nichts zu verbessern.</p>');
  const why = reasons(plan.binding, plan.step);
  const more = why.length ? `<p class="small"><strong>Weiter geht es nicht wegen:</strong></p><ul class="small plan-why">${why.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
  const goals = '<button class="secondary" data-action="stock-goals">Vorratsziele festlegen</button>';
  const missing = plan.missing?.length ? `<p class="small">${plan.missing.map((m) => `${esc(m.name)}: ${esc(goalText(m.until, m.fmKg))}`).join('<br>')}</p>` : '';
  if (plan.status === 'none' && plan.adapt) return adapt('Eine bessere Mischung findet die App mit diesen Futtermitteln und Grenzen nicht.', `${missing}${more}${goals}`);
  if (plan.status === 'none' || !plan.compare) return page(`<p class="message small">Mit diesen Futtermitteln und Grenzen findet die App nichts Besseres.</p>${missing}${more}${goals}`);
  const closer = plan.closer?.length ? `<p class="small"><strong>Näher am Richtwert, aber noch außerhalb:</strong> ${plan.closer.map(hintText).join(', ')}</p>` : '';
  const short = (plan.ranges ?? []).filter((r) => r.now.missingFmKg > 0);
  const saving = plan.saves ? `<p class="message small">Dieser Vorschlag spart Futter für deine Vorratsziele. Das geht vor, auch wenn es Milch oder Geld kostet.${short.length ? ` Mit dieser Schrittweite fehlen aber noch: ${short.map((r) => `${esc(r.name)} ${esc(formatStock(r.now.missingFmKg))}`).join(', ')}.` : ''}</p>` : '';
  const basis = moved && plan.intake ? `<p class="small">Gerechnet mit <strong>${kg(plan.intake.dmKg)} kg TM</strong> je Tier statt ${kg(plan.intake.planDmKg)}. „Bisher“ ist deine jetzige Mischung, am Trog auf diese Menge umgerechnet.</p>${outside}` : '';
  return page(`${saving}${basis}<h3>Veränderung</h3>${renderCompareBody(plan.compare, { lactating: true, milkCt: info.milkCt, provisional: info.provisional, milkFactor: info.milkFactor, ranges: plan.ranges, words: [was, 'neu'] })}${goals}${closer}${more}
      ${plan.risk ? `<h3>Wenn die Silage schlechter ist</h3>${renderSilageRisk(plan.risk, info.milkFactor, plan.riskBefore, was)}` : ''}
      ${plan.intakeRisk?.cases.length ? `<h3>Wenn die Kühe mehr oder weniger fressen</h3>${renderIntakeRisk(plan.intakeRisk, info.milkFactor, plan.intakeBefore, was)}` : ''}
      ${plan.stationChanged ? '<p class="muted small">Kraftfutter außerhalb des Trogs: Die Menge ist der Durchschnitt der Gruppe. Am Roboter musst du die Zuteilung selbst anpassen. Gerechnet ist, dass 1 kg TM mehr Kraftfutter etwa 0,5 kg TM am Trog verdrängt.</p>' : ''}
      <p class="muted small help-text">Der Vorschlag ist so gut wie die Futterwerte: Lass Silagen untersuchen und miss den TS-Gehalt. Stelle langsam um und beobachte Fressen, Kot, Wiederkauen und Milchinhaltsstoffe.</p>`, true);
}
