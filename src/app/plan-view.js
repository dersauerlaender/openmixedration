// Rationsvorschläge: Einstieg in der Ration und Seite mit dem Vorschlag. Nur Darstellung.

import { tr } from './i18n.js';
import { PLAN_GOALS } from '../core/index.js';
import { renderDisclaimer } from './disclaimer.js';
import { actionBar } from './form.js';
import { formatStock } from './format.js';
import { esc } from './home.js';
import { intakeBasis, intakeMoved, intakeSelect, renderIntakeRisk } from './intake-risk-view.js';
import { hintText, renderCompareBody } from './ration-compare.js';
import { HINT_NAMES } from './ration-nutrition.js';
import { goalText } from './stock-goals-view.js';
import { renderSilageRisk } from './silage-risk-view.js';

/** @typedef {import('../core/rationplan.js').PlanGoal} PlanGoal */
/** @typedef {import('../core/rationplan.js').Binding} Binding */
/**
 * @typedef {{compare:{now:any, before:any, diff:any}, ranges:ReturnType<typeof import('../core/rationrange.js').rangeChanges>}} PlanAdapt gleiche Mischung für die gewählte Futteraufnahme
 */
/**
 * @typedef {{status:'ok'|'none', goal:PlanGoal, step:number, binding:Binding[], compare?:{now:any, before:any, diff:any}, stationChanged?:boolean, closer?:string[], risk?:import('./silage-risk-view.js').Risk|null, ranges?:ReturnType<typeof import('../core/rationrange.js').rangeChanges>, saves?:boolean, missing?:{name:string, until:string, fmKg:number}[], riskBefore?:import('./silage-risk-view.js').Risk|null, intakeRisk?:import('./intake-risk-view.js').IntakeRisk|null, intakeBefore?:import('./intake-risk-view.js').IntakeRisk|null}
 *   |{status:'nutrients'|'price', goal:PlanGoal, step:number, names:string[]}|{status:'milkPrice'|'healthy', goal:PlanGoal, step:number}} PlanView
 */

/** @type {Record<PlanGoal, {name:string, text:string}>} */
export const GOALS = {
  iofc: { get name() { return tr('Günstiger'); }, get text() { return tr('Höchster IOFC: Mehr Milch zählt mehr als niedrige Futterkosten, wenn unter dem Strich mehr übrig bleibt.'); } },
  milk: { get name() { return tr('Mehr Milch'); }, get text() { return tr('Möglichst viel Milch aus dem Futter, ohne Rücksicht auf die Kosten. Der Gesundheitsindex darf nur wenig sinken.'); } },
  healthy: { get name() { return tr('Gesünder'); }, get text() { return tr('Höchster Gesundheitsindex. Die Milch darf dabei höchstens 1 % sinken.'); } },
  both: { get name() { return tr('Günstiger und gesünder'); }, get text() { return tr('Höherer Gesundheitsindex, ohne dass der IOFC sinkt.'); } },
};
export const PLAN_STEPS = [0.05, 0.1, 0.2, 0.5];

/** Abschnitt in der Ration */
export const renderPlanEntry = () => `<h3>${tr('Vorschlag für die Mengen')}</h3>
    <div class="plan-goals">${PLAN_GOALS.map((g) => `<button class="secondary" data-action="plan-open" data-value="${g}">${GOALS[g].name}</button>`).join('')}</div>
    <p class="muted small help-text">${tr('Die App ändert nur die Mengen der Futtermittel, die schon in der Ration sind, in kleinen Schritten und innerhalb deiner Mindest- und Höchstmengen. Hast du Vorratsziele festgelegt, gehen sie vor. Du siehst zuerst, was sich ändert. Gespeichert wird nichts von selbst.')}</p>`;

export const healthReason = () => tr('Der Gesundheitsindex darf nicht weiter sinken (Einstellungen → Nährstoff-Richtwerte)');
/** Was einen weitergehenden Vorschlag aufhält @param {Binding[]} binding @param {number} step */
function reasons(binding, step) {
  const percent = `${Math.round(step * 100)}\u00a0%`;
  return binding.map((b) => {
    if (b.type === 'health') return healthReason();
    if (b.type === 'step') return b.kind === 'high' ? tr('{name} ist schon {percent} mehr', { name: esc(b.name), percent }) : tr('{name} ist schon {percent} weniger', { name: esc(b.name), percent });
    if (b.type === 'limit') return b.kind === 'high' ? tr('deine Höchstmenge bei {name}', { name: esc(b.name) }) : tr('deine Mindestmenge bei {name}', { name: esc(b.name) });
    if (b.type === 'daily') return tr('übliche Höchstmenge für {name} (Einstellungen)', { name: esc(b.name) });
    if (b.type === 'stock') return tr('dein Vorratsziel bei {name}', { name: esc(b.name) });
    if (b.type === 'maker') return tr('Grenze laut Hersteller bei {name}', { name: esc(b.name) });
    return tr('Richtwert für {value}', { value: HINT_NAMES[b.key] ?? b.key });
  });
}

/**
 * @param {PlanView & {intake?:import('./intake-risk-view.js').IntakeChoice, adapt?:PlanAdapt}} plan
 * @param {{rationName:string, milkCt:number|null, provisional:boolean, milkFactor:number}} info
 */
export function renderPlan(plan, info) {
  const goal = GOALS[plan.goal];
  const head = `<div class="plan-goals">${PLAN_GOALS.map((g) => `<button class="secondary${g === plan.goal ? ' on' : ''}" data-action="plan-goal" data-value="${g}" aria-pressed="${g === plan.goal}">${GOALS[g].name}</button>`).join('')}</div>
      <p class="muted small">${goal.text}</p>
      <div class="form"><label class="input"><span class="label">${tr('Größte Änderung je Futtermittel')}</span><select data-plan-step>${PLAN_STEPS.map((s) => `<option value="${s}" ${s === plan.step ? 'selected' : ''}>${Math.round(s * 100)} %</option>`).join('')}</select></label>${plan.intake ? intakeSelect(plan.intake) : ''}</div>`;
  const was = intakeMoved(plan.intake) ? tr('bisher') : tr('jetzt');
  const page = (/** @type {string} */ body, ok = false) => `<section class="card"><h2>${esc(info.rationName || tr('Ration'))}</h2>${head}${body}
      ${ok ? renderDisclaimer() + actionBar({ ok: tr('Übernehmen'), okAction: 'plan-apply', cancel: tr('Abbrechen') }) : actionBar({ ok: tr('Zurück'), okAction: 'back' })}</section>`;
  if (plan.status === 'nutrients') return page(`<p class="message small">${tr('Für {name} fehlen Nährstoffe. Ohne sie lässt sich nichts vorschlagen.', { name: plan.names.map(esc).join(', ') })}</p><button class="secondary" data-action="open-view" data-view="nutrients">${tr('Nährstoffe eintragen')}</button>`);
  if (plan.status === 'price') return page(`<p class="message small">${tr('Für {name} fehlt der Preis. Trage ihn bei der Charge im Lager ein, bei eigenem Futter zum Beispiel die Herstellungskosten.', { name: plan.names.map(esc).join(', ') })}</p>`);
  if (plan.status === 'milkPrice') return page(`<p class="message small">${tr('Es fehlt der Milchpreis (unter „Milch eintragen“).')}</p>`);
  // Keine bessere Mischung, aber eine andere Futteraufnahme: die jetzige Mischung darauf anpassen
  const adapt = (/** @type {string} */ intro, rest = '') => {
    const a = /** @type {PlanAdapt} */ (plan.adapt);
    return page(`<p class="message small">${tr('{value} Übernehmen passt die Mengen am Trog an die gewählte Futteraufnahme an, die Mischung bleibt gleich. Die geschätzte Milch gilt nur, wenn die Kühe wirklich so viel fressen.', { value: intro })}</p><h3>${tr('Veränderung')}</h3>${renderCompareBody(a.compare, { lactating: true, milkCt: info.milkCt, provisional: info.provisional, milkFactor: info.milkFactor, ranges: a.ranges, words: [tr('bisher'), tr('neu')] })}${rest}`, true);
  };
  if (plan.status === 'healthy' && plan.adapt) return adapt(tr('Alle Richtwerte sind eingehalten.'));
  if (plan.status === 'healthy') return page(`<p class="message ok small">${tr('Alle Richtwerte sind mit Abstand eingehalten. Hier gibt es nichts zu verbessern.')}</p>`);
  const why = reasons(plan.binding, plan.step);
  const more = why.length ? `<p class="small"><strong>${tr('Weiter geht es nicht wegen:')}</strong></p><ul class="small plan-why">${why.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
  const goals = `<button class="secondary" data-action="stock-goals">${tr('Vorratsziele festlegen')}</button>`;
  const missing = plan.missing?.length ? `<p class="small">${plan.missing.map((m) => `${esc(m.name)}: ${esc(goalText(m.until, m.fmKg))}`).join('<br>')}</p>` : '';
  if (plan.status === 'none' && plan.adapt) return adapt(tr('Eine bessere Mischung findet die App mit diesen Futtermitteln und Grenzen nicht.'), `${missing}${more}${goals}`);
  if (plan.status === 'none' || !plan.compare) return page(`<p class="message small">${tr('Mit diesen Futtermitteln und Grenzen findet die App nichts Besseres.')}</p>${missing}${more}${goals}`);
  const closer = plan.closer?.length ? `<p class="small"><strong>${tr('Näher am Richtwert, aber noch außerhalb:')}</strong> ${plan.closer.map(hintText).join(', ')}</p>` : '';
  const short = (plan.ranges ?? []).filter((r) => r.now.missingFmKg > 0);
  const saving = plan.saves ? `<p class="message small">${tr('Dieser Vorschlag spart Futter für deine Vorratsziele. Das geht vor, auch wenn es Milch oder Geld kostet.')}${short.length ? ` ${tr('Mit dieser Schrittweite fehlen aber noch: {amount}.', { amount: short.map((r) => `${esc(r.name)} ${esc(formatStock(r.now.missingFmKg))}`).join(', ') })}` : ''}</p>` : '';
  return page(`${saving}${intakeBasis(plan.intake)}<h3>${tr('Veränderung')}</h3>${renderCompareBody(plan.compare, { lactating: true, milkCt: info.milkCt, provisional: info.provisional, milkFactor: info.milkFactor, ranges: plan.ranges, words: [was, tr('neu')] })}${goals}${closer}${more}
      ${plan.risk ? `<h3>${tr('Wenn die Silage schlechter ist')}</h3>${renderSilageRisk(plan.risk, info.milkFactor, plan.riskBefore, was)}` : ''}
      ${plan.intakeRisk?.cases.length ? `<h3>${tr('Wenn die Kühe mehr oder weniger fressen')}</h3>${renderIntakeRisk(plan.intakeRisk, info.milkFactor, plan.intakeBefore, was)}` : ''}
      ${plan.stationChanged ? `<p class="muted small">${tr('Kraftfutter außerhalb des Trogs: Die Menge ist der Durchschnitt der Gruppe. Am Roboter musst du die Zuteilung selbst anpassen. Gerechnet ist, dass 1 kg TM mehr Kraftfutter etwa 0,5 kg TM am Trog verdrängt.')}</p>` : ''}
      <p class="muted small help-text">${tr('Der Vorschlag ist so gut wie die Futterwerte: Lass Silagen untersuchen und miss den TS-Gehalt. Stelle langsam um und beobachte Fressen, Kot, Wiederkauen und Milchinhaltsstoffe.')}</p>`, true);
}
