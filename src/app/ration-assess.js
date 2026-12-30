// Bewertung einer Ration im Formular: Futter je Tier und Tag, Nährstoffe und Milch, eigene Grenzen, Vergleich. Gerechnet wird im Kern.

import { tr } from './i18n.js';
import { checkAmounts, combineRanges, compareRations, healthIndex, feedRanges, intakeRisk, rangeChanges, cowOf, feedAmounts, isBaleRation, measuredSupplements, milkPriceFor, equalShareCategories, nutritionParts, pastureOf, planningPrices, rationHints, rationLimits, rationNutrition, rationOverview, rationResult,
  rationSupplements, recentIntakePerAnimal, recentMilkContents, recentMilkPerCow, silageRisk, stockCaps, withIntake, withMeasuredSupplements } from '../core/index.js';
import { baleStats } from './bale-actions.js';
import { moreFields, resultRow } from './form.js';
import { formatDate } from './format.js';
import { healthResult, renderHealth, weakAreas } from './health-view.js';
import { renderIntakeRisk } from './intake-risk-view.js';
import { renderAmountChecks } from './limits-view.js';
import { currentNutrientsOf } from './nutrient-actions.js';
import { nutrientGuide } from './nutrient-guide-actions.js';
import { renderMixEntry } from './mix-view.js';
import { renderNewFeedEntry } from './newfeed-view.js';
import { renderPlanEntry } from './plan-view.js';
import { compareResult, renderRationCompare } from './ration-compare.js';
import { renderNutritionRows, renderRationNutrition } from './ration-nutrition.js';
import { renderSilageRisk } from './silage-risk-view.js';
import { currentStock, derived, masterForRations, rationOfGroup, state, stockNow, todayLocal } from './runtime.js';

/** Preise zum Planen, € je t TM */
export const feedPrices = () => { const feeds = masterForRations().feed; return derived('planningPrices', stockNow().asOf, () => planningPrices(currentStock(), feeds)); };

/** Futter der Hauptgruppe je Tier und Tag, mit gemessener Zufütterung @param {any} draft */
export function rationParts(draft) {
  const group = /** @type {any} */ (state.master.feedGroup[draft?.groupId]);
  if (!group || isBaleRation(draft)) return null;
  const feeds = masterForRations().feed;
  const plan = rationOverview(draft, feeds, feedPrices());
  if (!plan) return null;
  const today = todayLocal();
  const active = rationOfGroup(group.id);
  const recent = active ? derived('measuredSupplements', `${group.id}|${today}|${stockNow().asOf}`, () => measuredSupplements(state.events, active, group.id, { today, asOf: stockNow().asOf, feeds: state.master.feed })) : [];
  const { overview, used } = withMeasuredSupplements(plan, draft, active, recent, feeds);
  return { group, feeds, draft, plan, used, overview, costs: [...overview.rows, ...overview.supplements].map((x) => ({ key: x.key, name: (x.feedId ? feeds[x.feedId]?.name : state.master.feedCategory[x.categoryId ?? '']?.name) ?? '?', dmKg: x.dmKg, eur: x.eur })), parts: nutritionParts(overview, feeds, currentNutrientsOf, pastureOf(draft, draft.groupId)) };
}

/** Milch bei mehr oder weniger Futteraufnahme @param {NonNullable<ReturnType<typeof rationParts>>} r @param {any} cow */
export const intakeRiskOf = ({ overview, feeds, draft }, cow) => intakeRisk(nutritionParts({ ...overview, supplements: [] }, feeds, currentNutrientsOf), nutritionParts({ ...overview, rows: [] }, feeds, currentNutrientsOf, pastureOf(draft, draft.groupId)), cow);

/** Zuletzt gefressene TM je Tier und Tag, mit Zufütterung und Weide @param {string} groupId */
export function recentIntakeOf(groupId) {
  const today = todayLocal();
  return derived('recentIntake', `${groupId}|${today}|${stockNow().asOf}`, () => recentIntakePerAnimal(state.events, groupId, { today, feeds: state.master.feed, ...stockNow() }));
}

/**
 * Jetzige Mischung am Trog auf die gewählte Futteraufnahme umrechnen, Grundlage für alle Empfehlungen
 * @param {any} draft @param {string} [choice] Abweichung in kg TM je Tier oder „eaten“ für die zuletzt gefressene Menge
 * @returns {{draft:any, intake:import('./intake-risk-view.js').IntakeChoice|null}} outside: Richtwerte, die nur durch die andere Aufnahme verletzt sind
 */
export function atIntake(draft, choice = '0') {
  const r = rationParts(draft);
  if (!r) return { draft, intake: null };
  const planDmKg = r.parts.reduce((s, p) => s + p.dmKg, 0);
  const eatenDmKg = recentIntakeOf(r.group.id)?.dmKg;
  const delta = choice === 'eaten' ? (eatenDmKg ?? planDmKg) - planDmKg : Number(choice);
  const scaled = withIntake(draft, r.overview.rows.reduce((s, x) => s + x.dmKg, 0), delta);
  const same = scaled === draft;
  return { draft: scaled, intake: { choice, planDmKg, dmKg: same ? planDmKg : planDmKg + delta, ...(eatenDmKg !== undefined ? { eatenDmKg } : {}), outside: same ? [] : newHints(rationParts(scaled), r) } };
}

/** Richtwerte, die erst mit der anderen Ration verletzt sind, „Stoff:low“ oder „Stoff:high“ @param {ReturnType<typeof rationParts>} now @param {NonNullable<ReturnType<typeof rationParts>>} before */
export function newHints(now, before) {
  const { cow } = herdData(before.group);
  const hints = (/** @type {ReturnType<typeof rationParts>} */ x) => { const n = x && rationNutrition(x.parts, { cow, lactating: true }); return n ? rationHints(n).map((h) => `${h.key}:${h.kind}`) : []; };
  const known = new Set(hints(before));
  return hints(now).filter((h) => !known.has(h));
}

/** Kuhdaten und zuletzt gemolkene Milch einer Gruppe; milkFactor: Tiere der Gruppe je gemolkener Kuh @param {any} group */
export function herdData(group) {
  const today = todayLocal();
  const cow = { ...cowOf(group, group.lactating ? recentMilkContents(state.events, group.id, { today }) : undefined), guide: nutrientGuide() };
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
  const unpriced = r.costs.filter((c) => c.eur === null && c.dmKg >= 0.01 * dmKg).map((c) => c.name);
  return { dmKg, lactating, eur, unpriced, ...(result?.milkKg !== undefined ? { milkKg: result.milkKg * milkFactor } : {}), iofcEur: priced ? result?.iofcEur ?? null : null };
}

/** Grundlage für Reichweiten mit anderen Rationen @param {NonNullable<ReturnType<typeof rationParts>>} r */
function rangeBase({ feeds, group }) {
  const { stock, asOf } = stockNow();
  const today = todayLocal();
  const ranges = derived('combinedRanges', `${today}|${asOf}`, () => combineRanges(feedRanges({ stock, master: state.master, feeds, today, asOf, bales: baleStats(), events: state.events }), state.master.feed, asOf));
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
  const options = list.map((x) => ({ id: x.id, name: x.id === v?.id ? tr('Gespeichert: {name}', { name: x.name }) : `${x.name}${x.id === active?.id ? ` (${tr('gilt heute')})` : ` ${tr('(ab {date})', { date: formatDate(x.validFrom) })}`}` }));
  return { html: renderRationCompare({ now, before, diff }, { options, selected, lactating, milkCt: price.ctPerKg, provisional: price.provisional, milkFactor, ranges: diff && !diff.same ? rangesOf(r, other) : [] }), changed: !!diff && !diff.same, result: diff ? compareResult(diff, milkFactor) : tr('nicht möglich, Mengen fehlen') };
}

/** Angaben zur Bewertung neben den Nährstoffen, für Anzeige und PDF @param {NonNullable<ReturnType<typeof rationParts>>} r @param {Pick<ReturnType<typeof herdData>, 'cow'|'recentMilk'>} herd */
export function nutritionInfo({ group, feeds, draft, plan, used, overview, parts }, { cow, recentMilk }) {
  const lactating = !!group.lactating;
  return {
    limits: rationLimits(parts, cow.guide.trace),
    equalShares: equalShareCategories(overview).map((id) => state.master.feedCategory[id]?.name ?? tr('Kategorie')),
    planDmKg: plan.dmKg + plan.supplementDmKg + pastureOf(draft, draft.groupId),
    measured: used.map((m) => ({ ...m, name: feeds[m.feedId]?.name ?? '', canTake: rationSupplements(draft).filter((s) => s.groupId === group.id && s.feedId === m.feedId).length === 1 })),
    dryPhase: group.dryPhase, cow, lactating, groupId: group.id, groupName: group.name, bodyMassKnown: group.bodyMassKg !== undefined,
    recent: recentMilk,
    eaten: recentIntakeOf(group.id),
  };
}

/** Nährstoffe, geschätzte Milch und eigene Grenzen der Hauptgruppe @param {any} draft @param {boolean} [rows] als Zeilen mit Ergebnis (Bereich „Bewertung“ am Handy) */
export function rationNutritionHtml(draft, rows = false) {
  const r = rationParts(draft);
  if (!r) return '';
  const { group, feeds, parts } = r;
  const lactating = !!group.lactating;
  const { cow, recentMilk, milkFactor } = herdData(group);
  const compare = rationCompareHtml(draft, r, cow, milkFactor);
  const values = rationNutrition(parts, { cow, lactating });
  const risk = lactating ? silageRisk(parts, feeds, cow) : null;
  const intake = lactating ? intakeRiskOf(r, cow) : null;
  // Ohne einen einzigen bewertbaren Bereich gibt es nichts zu zeigen
  const index = lactating && values ? healthIndex(values) : null;
  const health = index?.areas.some((x) => x.points !== null) ? index : null;
  const checks = checkAmounts(feedAmounts(parts, state.master.feed), group.feedLimits);
  const amounts = renderAmountChecks(checks, { groupId: group.id, groupName: group.name, any: !!group.feedLimits, lactating });
  const info = nutritionInfo(r, { cow, recentMilk });
  if (rows) {
    const s = renderNutritionRows(values, info);
    const outside = checks.filter((c) => c.kind).length;
    const one = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);
    const worse = (risk?.cases ?? []).map((c) => c.milkKg * milkFactor);
    return `${s ? s.alerts : renderRationNutrition(values, info)}${health ? resultRow(tr('Gesundheitsindex'), healthResult(health), renderHealth(health, values), 'rating-health', weakAreas(health).length > 0) : ''}${s ? s.guide : ''}${s ? s.milk : ''}
      ${lactating && values?.milk ? resultRow(tr('Vorschlag für die Mengen'), tr('günstiger, mehr Milch, gesünder'), renderPlanEntry(), 'rating-plan') : ''}
      ${lactating && values?.milk ? resultRow(tr('Mischfutter empfehlen'), tr('Rezept passend zum Rest der Ration'), renderMixEntry(), 'rating-mix') : ''}
      ${lactating && values?.milk ? resultRow(tr('Futter ersetzen oder prüfen'), tr('passende Menge und Höchstpreis'), renderNewFeedEntry(), 'rating-new') : ''}
      ${resultRow(tr('Vergleich'), compare.result ?? '', compare.html, 'rating-compare')}
      ${risk ? resultRow(tr('Wenn die Silage schlechter ist'), tr('noch {value} bis {value2}\u00a0kg Milch', { value: one(Math.min(...worse)), value2: one(Math.max(...worse)) }), renderSilageRisk(risk, milkFactor), 'silage-risk') : ''}
      ${intake?.cases.length ? resultRow(tr('Wenn die Kühe mehr oder weniger fressen'), tr('{value} bis {value2}\u00a0kg Milch', { value: one(Math.min(...intake.cases.map((c) => c.milkKg)) * milkFactor), value2: one(Math.max(...intake.cases.map((c) => c.milkKg)) * milkFactor) }), renderIntakeRisk(intake, milkFactor), 'intake-risk') : ''}
      ${s ? s.limits : ''}
      ${resultRow(tr('Grenzen und Vorratsziele'), !group.feedLimits ? tr('keine Grenzen festgelegt') : outside ? (outside === 1 ? tr('eine Menge außerhalb deiner Grenzen') : tr('{count} Mengen außerhalb deiner Grenzen', { count: outside })) : tr('Mengen in deinen Grenzen'), `${amounts}<button class="secondary" data-action="stock-goals">${tr('Vorratsziele festlegen')}</button>`, 'rating-limits', outside > 0)}`;
  }
  const nutrition = renderRationNutrition(values, info) + (health ? moreFields(renderHealth(health, values), { title: tr('Gesundheitsindex: {value}', { value: healthResult(health) }), key: 'rating-health' }) : '') + (risk ? moreFields(renderSilageRisk(risk, milkFactor), { title: tr('Wenn die Silage schlechter ist'), key: 'silage-risk' }) : '')
    + (intake?.cases.length ? moreFields(renderIntakeRisk(intake, milkFactor), { title: tr('Wenn die Kühe mehr oder weniger fressen'), key: 'intake-risk' }) : '');
  // Ohne Grenzen ist der Abschnitt nur ein Angebot und steht unten
  const plans = lactating && values?.milk ? renderPlanEntry() + renderMixEntry() + renderNewFeedEntry() : '';
  const rest = plans + (group.feedLimits ? amounts + nutrition : nutrition + amounts);
  // Solange nichts geändert ist, gibt es nichts zu vergleichen: dann steht nur die Auswahl unten
  return compare.changed ? compare.html + rest : rest + compare.html;
}
