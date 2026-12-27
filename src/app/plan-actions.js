// Rationsvorschläge: rechnen, Ziel und Schrittweite wechseln, in das offene Rationsformular übernehmen.

import { applyPlan, compareRations, guideDistances, nutritionParts, pastureOf, planHelps, PLAN_GOALS, planRation, rationHints, rationNutrition, silageRisk, withIntake } from '../core/index.js';
import { foodLimits } from './food-limits-actions.js';
import { currentNutrientsOf, nutrientsOf } from './nutrient-actions.js';
import { herdData, intakeRiskOf, milkPriceNow, rangesOf, rationParts, recentIntakeOf, resultOf, stockCapsOf } from './ration-assess.js';
import { goBack, openView, openViews, state, update } from './runtime.js';

/** @typedef {import('../core/rationplan.js').PlanGoal} PlanGoal */
/** @typedef {import('../core/rationplan.js').PlanPosition} PlanPosition */

/** Futter der Ration als änderbare Positionen, gleiche Futtermittel zusammen @param {any} draft @param {NonNullable<ReturnType<typeof rationParts>>} r @returns {PlanPosition[]} */
export function positionsOf(draft, r) {
  // „je 1000 kg Mischung“ folgt der übrigen Mischung und wird nicht eigens geändert
  const relative = new Set(draft.items.filter((/** @type {any} */ i) => i.amount?.per === 'mix1000').map((/** @type {any} */ i) => i.feedId));
  /** @type {Map<string, PlanPosition>} */
  const out = new Map();
  for (const place of /** @type {const} */ (['mix', 'station'])) for (const row of place === 'mix' ? r.overview.rows : r.overview.supplements) {
    if (!(row.dmKg > 0)) continue;
    const id = row.feedId ?? row.key;
    const parts = nutritionParts(/** @type {any} */ ({ rows: [row], supplements: [] }), r.feeds, currentNutrientsOf);
    const have = out.get(`${place}:${id}`);
    if (have) {
      have.eurPerKg = have.eurPerKg === null || row.eur === null ? null : (have.eurPerKg * have.dmKg + row.eur) / (have.dmKg + row.dmKg);
      have.dmKg += row.dmKg;
      for (const p of parts) { const same = have.parts.find((q) => q.key === p.key); if (same) same.dmKg += p.dmKg; else have.parts.push(p); }
      continue;
    }
    out.set(`${place}:${id}`, { id, name: (row.feedId ? r.feeds[row.feedId]?.name : state.master.feedCategory[row.categoryId ?? '']?.name) ?? '?', place, dmKg: row.dmKg, eurPerKg: row.eur === null ? null : row.eur / row.dmKg, fixed: !row.feedId || relative.has(row.feedId), parts });
  }
  return [...out.values()];
}

/**
 * Vorschlag für die gewählte Futteraufnahme: Zuerst wird die jetzige Mischung am Trog darauf umgerechnet, dann wie sonst nach besseren Mengen gesucht.
 * @param {any} draft @param {PlanGoal} goal @param {number} step @param {string} choice Abweichung in kg TM je Tier oder „eaten“ für die zuletzt gefressene Menge
 * @returns {{plan:import('./plan-view.js').PlanView & {intake?:import('./plan-view.js').PlanIntake}, next?:any}}
 */
function compute(draft, goal, step, choice) {
  const r = rationParts(draft);
  if (!r) return computeFor(draft, goal, step);
  const { cow } = herdData(r.group);
  const mixDmKg = r.overview.rows.reduce((s, x) => s + x.dmKg, 0);
  const planDmKg = r.parts.reduce((s, p) => s + p.dmKg, 0);
  const eatenDmKg = recentIntakeOf(r.group.id)?.dmKg;
  const delta = choice === 'eaten' ? (eatenDmKg ?? planDmKg) - planDmKg : Number(choice);
  const scaled = withIntake(draft, mixDmKg, delta);
  const intake = { choice, planDmKg, dmKg: scaled === draft ? planDmKg : planDmKg + delta, ...(eatenDmKg !== undefined ? { eatenDmKg } : {}) };
  const result = computeFor(scaled, goal, step);
  if (scaled === draft) return { ...result, plan: { ...result.plan, intake } };
  // Was allein durch die andere Futteraufnahme aus den Richtwerten fällt, zeigt der Vergleich bei gleicher Aufnahme nicht
  const hints = (/** @type {ReturnType<typeof rationParts>} */ x) => { const n = x && rationNutrition(x.parts, { cow, lactating: true }); return n ? rationHints(n).map((h) => `${h.key}:${h.kind}`) : []; };
  const known = new Set(hints(r));
  const outside = hints(rationParts(result.next ?? scaled)).filter((h) => !known.has(h));
  if (result.plan.status !== 'none' && result.plan.status !== 'healthy') return { ...result, plan: { ...result.plan, intake: { ...intake, outside } } };
  // Keine bessere Mischung: Die jetzige lässt sich trotzdem an die Futteraufnahme anpassen
  const after = rationParts(scaled);
  const now = resultOf(after, cow), before = resultOf(r, cow);
  if (!now || !before) return { ...result, plan: { ...result.plan, intake } };
  return { plan: { ...result.plan, intake: { ...intake, outside }, adapt: { compare: { now, before, diff: compareRations(now, before) }, ranges: rangesOf(after, r) } }, next: scaled };
}

/** @param {any} draft @param {PlanGoal} goal @param {number} step @returns {{plan:import('./plan-view.js').PlanView, next?:any}} */
function computeFor(draft, goal, step) {
  const r = rationParts(draft);
  const none = { plan: /** @type {const} */ ({ status: 'none', goal, step, binding: [] }) };
  if (!r) return none;
  const { cow } = herdData(r.group);
  const positions = positionsOf(draft, r);
  const pastureDmKg = pastureOf(draft, draft.groupId);
  const result = planRation({ positions, ...(pastureDmKg > 0 ? { pasture: { key: '@pasture', name: 'Weide', dmKg: pastureDmKg, nutrients: nutrientsOf('@pasture') } } : {}),
    cow, milkCt: milkPriceNow().ctPerKg, goal, step, limits: r.group.feedLimits, daily: foodLimits(), stock: stockCapsOf(r), feeds: r.feeds });
  if (result.status === 'none') return none;
  if (result.status !== 'ok') return { plan: { ...result, goal, step } };
  // Eintragen und mit derselben Rechnung wie im Formular prüfen: gezeigt wird, was nach dem Runden herauskommt
  const next = applyPlan(draft, positions, result.amounts, r.feeds);
  const after = rationParts(next);
  const now = resultOf(after, cow), before = resultOf(r, cow);
  const distances = (/** @type {typeof after} */ x) => { const n = x && rationNutrition(x.parts, { cow, lactating: true }); return n ? guideDistances(n) : {}; };
  const sum = (/** @type {Record<string, number>} */ d) => Object.values(d).reduce((s, x) => s + x, 0);
  const far = distances(r), near = distances(after);
  const diff = now && before && compareRations(now, before);
  const ranges = rangesOf(after, r);
  // Spart Futter, das sonst nicht bis zum Vorratsziel reicht
  const saves = ranges.some((x) => x.before.missingFmKg > x.now.missingFmKg * 1.005) && !ranges.some((x) => x.now.missingFmKg > x.before.missingFmKg * 1.005);
  if (!diff || !planHelps(diff, goal, { now: sum(near), before: sum(far) }, saves)) return { plan: { ...none.plan, binding: result.binding, missing: ranges.filter((x) => x.before.missingFmKg > 0).map((x) => ({ name: x.name, until: /** @type {string} */ (x.until), fmKg: x.before.missingFmKg })) } };
  return { plan: { status: 'ok', goal, step, binding: result.binding, stationChanged: result.stationChanged,
    closer: Object.keys(near).filter((k) => far[k] > near[k] + 0.005), compare: { now, before, diff },
    risk: after && silageRisk(after.parts, after.feeds, cow), ranges, saves, riskBefore: silageRisk(r.parts, r.feeds, cow), intakeRisk: after && intakeRiskOf(after, cow), intakeBefore: intakeRiskOf(r, cow) }, next };
}

/** @param {string} goal */
export function openPlan(goal) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration' || !PLAN_GOALS.includes(/** @type {any} */ (goal))) return;
  const step = 0.1;
  update(() => openView({ kind: 'ration-plan', ...compute(v.draft, /** @type {PlanGoal} */ (goal), step, '0') }));
}

/** Offenen Vorschlag neu rechnen, auch wenn eine andere Seite darüber liegt @param {{goal?:string, step?:number, intake?:string}} [change] */
export function recomputePlan(change = {}) {
  const views = /** @type {any[]} */ (openViews());
  const i = views.findLastIndex((x) => x?.kind === 'ration-plan');
  const v = views[i], form = views[i - 1];
  if (form?.kind !== 'ration') return;
  Object.assign(v, { next: undefined }, compute(form.draft, /** @type {PlanGoal} */ (change.goal ?? v.plan.goal), change.step ?? v.plan.step, change.intake ?? v.plan.intake?.choice ?? '0'));
}

/** @param {{goal?:string, step?:number, intake?:string}} change */
export const setPlan = (change) => update(() => recomputePlan(change));

/** Angaben für die Seite @param {any} _v */
export function planInfo(_v) {
  const form = /** @type {any} */ (openViews().at(-2));
  const price = milkPriceNow();
  return { rationName: form?.draft?.name ?? '', milkCt: price.ctPerKg, provisional: price.provisional, milkFactor: form?.draft ? herdData(state.master.feedGroup[form.draft.groupId]).milkFactor : 1 };
}

export function applyOpenPlan() {
  const v = /** @type {any} */ (state.view);
  const form = /** @type {any} */ (openViews().at(-2));
  if (v?.kind !== 'ration-plan' || !v.next || form?.kind !== 'ration') return;
  form.draft = v.next;
  // Am Handy gleich die Mengen zeigen
  form.tab = 'feed';
  state.message = 'Vorschlag eingetragen, aber noch nicht gespeichert. Prüfe die Mengen und tippe auf „Speichern“. Soll die alte Ration bleiben, kopiere sie vorher.';
  goBack();
}
