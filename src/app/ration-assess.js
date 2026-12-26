// Bewertung einer Ration im Formular: Futter je Tier und Tag, Nährstoffe und Milch, eigene Grenzen, Vergleich. Gerechnet wird im Kern.

import { checkAmounts, combineRanges, compareRations, feedRanges, rangeChanges, cowOf, feedAmounts, isBaleRation, measuredSupplements, milkPriceFor, nutritionParts, pastureOf, planningPrices, rationLimits, rationNutrition, rationOverview, rationResult,
  rationSupplements, recentIntakePerAnimal, recentMilkContents, recentMilkPerCow, silageRisk, stockCaps, withMeasuredSupplements } from '../core/index.js';
import { baleStats } from './bale-actions.js';
import { moreFields } from './form.js';
import { formatDate } from './format.js';
import { renderAmountChecks } from './limits-view.js';
import { currentNutrientsOf } from './nutrient-actions.js';
import { renderPlanEntry } from './plan-view.js';
import { renderRationCompare } from './ration-compare.js';
import { renderRationNutrition } from './ration-nutrition.js';
import { renderSilageRisk } from './silage-risk-view.js';
import { currentStock, derived, masterForRations, rationOfGroup, state, stockNow, todayLocal } from './runtime.js';

/** Futter der Hauptgruppe je Tier und Tag, mit gemessener Zufütterung @param {any} draft */
export function rationParts(draft) {
  const group = /** @type {any} */ (state.master.feedGroup[draft?.groupId]);
  if (!group || isBaleRation(draft)) return null;
  const feeds = masterForRations().feed;
  const plan = rationOverview(draft, feeds, derived('planningPrices', stockNow().asOf, () => planningPrices(currentStock(), feeds)));
  if (!plan) return null;
  const today = todayLocal();
  const active = rationOfGroup(group.id);
  const recent = active ? derived('measuredSupplements', `${group.id}|${today}|${stockNow().asOf}`, () => measuredSupplements(state.events, active, group.id, { today, asOf: stockNow().asOf, feeds: state.master.feed })) : [];
  const { overview, used } = withMeasuredSupplements(plan, draft, active, recent, feeds);
  return { group, feeds, draft, plan, used, overview, costs: [...overview.rows, ...overview.supplements].map((x) => ({ key: x.key, name: (x.feedId ? feeds[x.feedId]?.name : state.master.feedCategory[x.categoryId ?? '']?.name) ?? '?', dmKg: x.dmKg, eur: x.eur })), parts: nutritionParts(overview, feeds, currentNutrientsOf, pastureOf(draft, draft.groupId)) };
}

/** Kuhdaten und zuletzt gemolkene Milch einer Gruppe; milkFactor: Tiere der Gruppe je gemolkener Kuh @param {any} group */
export function herdData(group) {
  const today = todayLocal();
  const cow = cowOf(group, group.lactating ? recentMilkContents(state.events, group.id, { today }) : undefined);
  const recentMilk = group.lactating ? derived('recentMilk', `${group.id}|${today}`, () => recentMilkPerCow(state.events, group.id, { today, groups: state.master.feedGroup })) : undefined;
  return { cow, recentMilk, milkFactor: recentMilk?.herd ? recentMilk.herd.animals / recentMilk.herd.cows : 1 };
}

/** Milchpreis des Monats, sonst der letzte bekannte */
export const milkPriceNow = () => milkPriceFor(state.events, todayLocal().slice(0, 7));

/** Ergebnis für Vergleich und Vorschlag @param {ReturnType<typeof rationParts>} r @param {any} cow */
export const resultOf = (r, cow) => (r ? rationResult({ parts: r.parts, costs: r.costs, cow, lactating: !!r.group.lactating, dryPhase: r.group.dryPhase, milkCt: milkPriceNow().ctPerKg }) : null);

/** Kennzahlen über der Maske; Kosten und IOFC nur, wenn für alles außer Kleinmengen ein Preis da ist @param {any} draft */
export function rationFigures(draft) {
  const r = rationParts(draft);
  if (!r) return null;
  const { cow, milkFactor } = herdData(r.group);
  const lactating = !!r.group.lactating;
  const dmKg = r.costs.reduce((s, c) => s + c.dmKg, 0) + pastureOf(draft, draft.groupId);
  const result = resultOf(r, cow);
  const priced = r.costs.every((c) => c.eur !== null || c.dmKg < 0.01 * dmKg) && r.costs.some((c) => c.eur !== null);
  const eur = priced ? r.costs.reduce((s, c) => s + (c.eur ?? 0), 0) : null;
  return { dmKg, lactating, eur, ...(result?.milkKg !== undefined ? { milkKg: result.milkKg * milkFactor } : {}), iofcEur: priced ? result?.iofcEur ?? null : null };
}

/** Grundlage für Reichweiten mit anderen Rationen @param {NonNullable<ReturnType<typeof rationParts>>} r */
function rangeBase({ feeds, group }) {
  const { stock, asOf } = stockNow();
  const today = todayLocal();
  const ranges = derived('combinedRanges', `${today}|${asOf}`, () => combineRanges(feedRanges({ stock, master: state.master, feeds, today, asOf, bales: baleStats() }), state.master.feed, asOf));
  const active = rationParts(rationOfGroup(group.id));
  return { ranges, stock, master: state.master, feeds, today, asOf, active: active && side(active) };
}
const side = (/** @type {NonNullable<ReturnType<typeof rationParts>>} */ x) => ({ ration: x.draft, measured: x.used });

/** Höchstmengen aus den Vorratszielen @param {NonNullable<ReturnType<typeof rationParts>>} r */
export const stockCapsOf = (r) => (r.plan.open ? [] : stockCaps(rangeBase(r), side(r)));

/** Reichweite mit beiden Rationen, ohne Angabe bei unvollständigen Mengen @param {ReturnType<typeof rationParts>} now @param {ReturnType<typeof rationParts>} before */
export function rangesOf(now, before) {
  if (!now || !before || now.plan.open || before.plan.open) return [];
  return rangeChanges({ ...rangeBase(now), now: side(now), before: side(before) });
}

/** Vergleich des Entwurfs mit einer anderen Ration der Gruppe: der gespeicherten, sonst der gültigen, oder der gewählten @param {any} draft @param {NonNullable<ReturnType<typeof rationParts>>} r @param {any} cow @param {number} milkFactor */
function rationCompareHtml(draft, r, cow, milkFactor) {
  const v = /** @type {any} */ (state.view);
  const lactating = !!r.group.lactating;
  const active = rationOfGroup(r.group.id);
  const list = Object.values(/** @type {Record<string, any>} */ (state.master.ration)).filter((x) => x.groupId === r.group.id && !isBaleRation(x)).sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1)).slice(0, 15);
  const ids = new Set(list.map((x) => x.id));
  const selected = [v?.compareId, v?.id, active?.id].find((id) => ids.has(id)) ?? list[0]?.id;
  if (!selected) return { html: '', changed: false };
  const price = milkPriceNow();
  const other = rationParts(state.master.ration[selected]);
  const now = resultOf(r, cow), before = resultOf(other, cow);
  if (!now) return { html: '', changed: false };
  const diff = before && compareRations(now, before);
  const options = list.map((x) => ({ id: x.id, name: x.id === v?.id ? `Gespeichert: ${x.name}` : `${x.name}${x.id === active?.id ? ' (gilt heute)' : ` (ab ${formatDate(x.validFrom)})`}` }));
  return { html: renderRationCompare({ now, before, diff }, { options, selected, lactating, milkCt: price.ctPerKg, provisional: price.provisional, milkFactor, ranges: diff && !diff.same ? rangesOf(r, other) : [] }), changed: !!diff && !diff.same };
}

/** Nährstoffe, geschätzte Milch und eigene Grenzen der Hauptgruppe @param {any} draft */
export function rationNutritionHtml(draft) {
  const r = rationParts(draft);
  if (!r) return '';
  const { group, feeds, plan, used, parts } = r;
  const today = todayLocal();
  const lactating = !!group.lactating;
  const { cow, recentMilk, milkFactor } = herdData(group);
  const compare = rationCompareHtml(draft, r, cow, milkFactor);
  const amounts = renderAmountChecks(checkAmounts(feedAmounts(parts, state.master.feed), group.feedLimits), { groupId: group.id, groupName: group.name, any: !!group.feedLimits, lactating });
  const values = rationNutrition(parts, { cow, lactating });
  const risk = lactating ? silageRisk(parts, feeds, cow) : null;
  const nutrition = renderRationNutrition(values, {
    limits: rationLimits(parts),
    planDmKg: plan.dmKg + plan.supplementDmKg + pastureOf(draft, draft.groupId),
    measured: used.map((m) => ({ ...m, name: feeds[m.feedId]?.name ?? '', canTake: rationSupplements(draft).filter((s) => s.groupId === group.id && s.feedId === m.feedId).length === 1 })),
    dryPhase: group.dryPhase, cow, lactating, groupId: group.id, groupName: group.name, bodyMassKnown: group.bodyMassKg !== undefined,
    recent: recentMilk,
    eaten: derived('recentIntake', `${group.id}|${today}|${stockNow().asOf}`, () => recentIntakePerAnimal(state.events, group.id, { today, feeds: state.master.feed, ...stockNow() })),
  }) + (risk ? moreFields(renderSilageRisk(risk, milkFactor), { title: 'Wenn die Silage schlechter ist', key: 'silage-risk' }) : '');
  // Ohne Grenzen ist der Abschnitt nur ein Angebot und steht unten
  const plans = lactating && values?.milk ? renderPlanEntry() : '';
  const rest = plans + (group.feedLimits ? amounts + nutrition : nutrition + amounts);
  // Solange nichts geändert ist, gibt es nichts zu vergleichen: dann steht nur die Auswahl unten
  return compare.changed ? compare.html + rest : rest + compare.html;
}
