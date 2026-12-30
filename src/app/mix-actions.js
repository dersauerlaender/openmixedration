// Mischfutter-Empfehlung: erlaubte Futtermittel wählen, Rezept rechnen, als neues Futtermittel in das offene Rationsformular übernehmen.
// Auswahl und Preise bleiben auf diesem Gerät gemerkt (nicht in Sicherung und Abgleich).

import { inGerman, tr } from './i18n.js';
import { planDisclaimer } from './disclaimer.js';
import { applyMix, compareRations, effectiveNutrients, EVENT_TYPES, matchComponent, MINERAL_ENTRIES, componentEntry, pastureOf, PLAN_GOALS, planMix, rationGroupIds, rationResult, usualMaxPercent, validateFeed } from '../core/index.js';
import { foodLimits } from './food-limits-actions.js';
import { saveMasterData } from './masterdata-actions.js';
import { currentNutrientsOf, feedTable, nutrientsOf } from './nutrient-actions.js';
import { positionsOf } from './plan-actions.js';
import { atIntake, herdData, milkPriceNow, rationParts, resultOf } from './ration-assess.js';
import { uuidv7 } from './ids.js';
import { goBackTimes, now, openView, openViews, recordEvent, reloadEvents, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';

/** @typedef {import('./mix-view.js').MixDraft} MixDraft */
/** @typedef {import('./mix-view.js').MixRow} MixRow */

export const WISH_KEY = 'mixWish';
/** Danach gelten Preise als veraltet, Tage */
const PRICE_DAYS = 28;

/** Offenes Rationsformular unter den Seiten der Empfehlung */
const rationForm = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'ration'));
/** Entwurf der Ration, auf die gewählte Futteraufnahme umgerechnet @param {MixDraft|undefined} d */
const workingRation = (d) => atIntake(rationForm()?.draft, d?.intake);
const mixForm = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'ration-mix'));

/** Kraftfutter am Trog, das sich ersetzen lässt; `any`: auch Silage und Saftfutter @param {any} draft @param {boolean} [any] */
export function replaceable(draft, any = false) {
  const r = rationParts(draft);
  if (!r) return [];
  const all = positionsOf(draft, r);
  const total = all.reduce((s, p) => s + p.dmKg, 0);
  // Mineralfutter und Konservierer bleiben, Silage und Pressschnitzel sowieso
  return all.filter((p) => p.place === 'mix' && !p.fixed && p.parts.length === 1 && p.dmKg >= total * 0.01 && r.feeds[p.id] && !r.feeds[p.id].components?.length && (any || r.feeds[p.id].dmFraction >= 0.8 && !((p.parts[0].nutrients?.values.passageRate ?? 3.5) < 3)))
    .map((p) => ({ id: p.id, name: p.name, dmKg: p.dmKg })).sort((a, b) => b.dmKg - a.dmKg);
}

/** Zusammensetzung des ersetzten Futters @param {string[]} ids */
const compositionOf = (ids) => ids.flatMap((id) => currentNutrientsOf(id)?.own?.analysis.components ?? []);

/** @param {NonNullable<import('../core/feedmix.js').FeedComponent['entry']>} entry @returns {MixRow} */
const newRow = (entry) => ({ entry, name: entry.name, maxPercent: usualMaxPercent(entry.name, foodLimits()) });

/** Bestandteile des heutigen Mischfutters und Mineralisches dazunehmen, soweit noch nicht da @param {MixDraft} d */
function addCurrent(d) {
  const entries = feedTable()?.entries ?? [];
  const found = compositionOf(d.replaces).flatMap((c) => { const e = c.entry ?? matchComponent(c.name, entries); return e ? [e] : []; });
  for (const e of [...found, ...MINERAL_ENTRIES.slice(0, 3).map(componentEntry)]) if (!d.rows.some((r) => r.entry.id === e.id)) d.rows.push(newRow(e));
}

export async function openMix() {
  const form = /** @type {any} */ (state.view);
  if (form?.kind !== 'ration') return;
  const options = replaceable(form.draft);
  const wish = await store.get(WISH_KEY).catch(() => undefined);
  if (state.view !== form) return;
  const first = options.find((o) => compositionOf([o.id]).length) ?? options[0];
  /** @type {MixDraft} */
  const draft = { replaces: first ? [first.id] : [], daily: true, name: '', rows: [], ...(wish?.format === 1 ? { surchargeDt: wish.surchargeDt, daily: wish.daily, rows: structuredClone(wish.rows) } : {}) };
  if (!draft.rows.length) addCurrent(draft);
  update(() => openView({ kind: 'ration-mix', draft, stored: structuredClone(draft.rows), problems: [] }));
}

/** @param {any} v */
export function mixFormInfo(v) {
  const d = /** @type {MixDraft} */ (v.draft);
  const limit = new Date(Date.parse(`${todayLocal()}T12:00:00Z`) - PRICE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const old = d.rows.filter((r) => priced(r) && r.priceDate && r.priceDate < limit && unchanged(v, r)).map((r) => /** @type {string} */ (r.priceDate)).sort()[0];
  const { draft, intake } = workingRation(d);
  return { intake, options: replaceable(draft), hasTable: !!feedTable(), foodLimits: foodLimits(), problems: v.problems ?? [], oldPrices: old, canCopy: compositionOf(d.replaces).length > 0 };
}
const priced = (/** @type {MixRow} */ r) => typeof r.priceDt === 'number' && Number.isFinite(r.priceDt);
/** Kalk, Salz und Ähnliches aus der festen Liste */
const isMineral = (/** @type {MixRow} */ r) => r.entry.id.startsWith('@');
/** Preis noch wie beim Öffnen? @param {any} v @param {MixRow} r */
const unchanged = (v, r) => v.stored.some((/** @type {MixRow} */ s) => s.entry.id === r.entry.id && s.priceDt === r.priceDt);

/** @param {(d:MixDraft, v:any) => void} change */
const edit = (change) => update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'ration-mix') change(v.draft, v); });
export const toggleReplaced = (/** @type {string} */ id) => edit((d) => { d.replaces = d.replaces.includes(id) ? d.replaces.filter((x) => x !== id) : [...d.replaces, id]; });
export const setMixIntake = (/** @type {string} */ choice) => edit((d) => { d.intake = choice; });
export const removeMixRow = (/** @type {number} */ index) => edit((d) => { d.rows.splice(index, 1); });
export const copyCurrentMix = () => edit((d) => addCurrent(d));
/** Alte Preise bestätigen */
export const confirmPrices = () => edit((d) => { for (const r of d.rows) if (priced(r)) r.priceDate = todayLocal(); });

/** Gewählter Tabelleneintrag aus der Auswahl; ohne Eintrag bleibt alles, wie es ist @param {any} form @param {number|undefined} index @param {MixRow['entry']|undefined} entry */
export function setMixEntry(form, index, entry) {
  if (!entry || form.draft.rows.some((/** @type {MixRow} */ r, /** @type {number} */ i) => r.entry.id === entry.id && i !== index)) return;
  if (index === undefined) form.draft.rows.push(newRow(entry));
  else form.draft.rows[index] = { ...form.draft.rows[index], ...newRow(entry) };
}

/** @param {MixDraft} d @returns {string[]} */
function check(d) {
  const problems = [];
  if (!d.replaces.length) problems.push(tr('Bitte wählen, welches Futter ersetzt wird.'));
  if (!d.rows.length) problems.push(tr('Bitte mindestens ein Futtermittel auswählen.'));
  const set = (/** @type {number|undefined} */ x) => typeof x === 'number' && !Number.isNaN(x);
  for (const r of d.rows) {
    if (priced(r) && Number(r.priceDt) < 0) problems.push(tr('{name}: Der Preis darf nicht negativ sein.', { name: r.entry.name }));
    if ([r.minPercent, r.maxPercent].some((x) => set(x) && (Number(x) < 0 || Number(x) > 100))) problems.push(tr('{name}: Anteile müssen zwischen 0 und 100 % liegen.', { name: r.entry.name }));
    else if (set(r.minPercent) && set(r.maxPercent) && Number(r.minPercent) > Number(r.maxPercent)) problems.push(tr('{name}: Der Mindestanteil ist größer als der Höchstanteil.', { name: r.entry.name }));
  }
  if (d.rows.reduce((s, r) => s + (set(r.minPercent) ? Number(r.minPercent) : 0), 0) > 100) problems.push(tr('Die Mindestanteile ergeben zusammen mehr als 100 %.'));
  if (d.surchargeDt !== undefined && Number(d.surchargeDt) < 0) problems.push(tr('Der Aufschlag darf nicht negativ sein.'));
  return problems;
}
const optional = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);

/** @param {MixDraft} d @param {import('../core/rationplan.js').PlanGoal} goal @returns {{result:import('./mix-view.js').MixView, components?:any[]}} */
function compute(d, goal) {
  const { draft, intake } = workingRation(d);
  const r = rationParts(draft);
  if (!r) return { result: { status: 'none', goal } };
  const { cow } = herdData(r.group);
  const milkCt = milkPriceNow().ctPerKg;
  const pastureDmKg = pastureOf(draft, draft.groupId);
  const positions = positionsOf(draft, r);
  const nutrientsOfEntry = (/** @type {MixRow['entry']} */ e) => effectiveNutrients({ source: 'table', table: '', entryId: e.id, name: e.name, values: e.values }, undefined);
  const plan = planMix({
    positions, replaces: d.replaces, cow, milkCt, goal, limits: r.group.feedLimits, daily: d.daily ? foodLimits() : [], feeds: r.feeds,
    ...(pastureDmKg > 0 ? { pasture: { key: '@pasture', name: tr('Weide'), dmKg: pastureDmKg, nutrients: nutrientsOf('@pasture') } } : {}),
    mixes: [{ id: 'mix', name: tr('Mischfutter'), surchargeEurPerKg: (optional(d.surchargeDt) ?? 0) / 100, components: d.rows.map((x) => ({ id: x.entry.id, name: x.entry.name, dmFraction: x.entry.dmFraction ?? 0.88, nutrients: nutrientsOfEntry(x.entry),
      eurPerKg: priced(x) ? Number(x.priceDt) / 100 : isMineral(x) ? 0 : null, minPercent: optional(x.minPercent), maxPercent: optional(x.maxPercent) })) }],
  });
  if (!('recipes' in plan)) return { result: { ...plan, goal } };
  const [recipe] = plan.recipes;
  const components = recipe.components.map((c) => ({ percent: c.percent, name: c.name, entry: /** @type {MixRow} */ (d.rows.find((x) => x.entry.id === c.id)).entry }));
  const nutrients = mixNutrients('@mix', components);
  // Vergleich mit derselben Rechnung wie in der Ration, das Rezept als ein Futtermittel
  const gone = new Set(d.replaces);
  const trough = r.overview.rows;
  const costs = r.costs.filter((_, i) => !(i < trough.length && gone.has(trough[i].feedId ?? '')));
  const kept = positions.filter((p) => !(p.place === 'mix' && gone.has(p.id))).flatMap((p) => p.parts);
  const label = 'Neues Mischfutter';
  const parts = [...kept, { key: '@mix', name: label, dmKg: recipe.dmKg, nutrients }, ...(pastureDmKg > 0 ? [{ key: '@pasture', name: tr('Weide'), dmKg: pastureDmKg, nutrients: nutrientsOf('@pasture') }] : [])];
  const result = rationResult({ parts, costs: [...costs, { key: '@mix', name: label, dmKg: recipe.dmKg, eur: recipe.eurPerKg === null ? null : recipe.eurPerKg * recipe.fmKg }], cow, lactating: true, milkCt });
  const before = resultOf(r, cow);
  if (!result || !before || !nutrients) return { result: { status: 'none', goal } };
  return { components, result: { status: plan.status, goal, ...(intake ? { intake } : {}), name: d.name, recipe, values: nutrients.values, dmFraction: recipe.dmKg / recipe.fmKg, compare: { now: result, before, diff: compareRations(result, before) },
    unhealthy: plan.unhealthy, worse: plan.worse.map((h) => `${h.key}:${h.kind}`), binding: plan.binding, animals: r.group.animalCount, replaced: d.replaces.map((id) => r.feeds[id]?.name ?? '?'), notes: notesFor(d, components, draft) } };
}

/** Nährstoffe wie beim gespeicherten Futtermittel @param {string} feedId @param {any[]} components */
const mixNutrients = (feedId, components) => effectiveNutrients(undefined, [{ id: 'mix', analysis: { feedId, source: 'label', date: todayLocal(), values: {}, components } }]);

/** Was die Rechnung nicht weiß @param {MixDraft} d @param {any[]} components @param {any} draft @returns {string[]} */
function notesFor(d, components, draft) {
  const out = [];
  const had = compositionOf(d.replaces);
  const has = (/** @type {RegExp} */ re, /** @type {any[]} */ list) => list.some((c) => re.test(c.entry?.name ?? c.name));
  const lost = [[tr('Futterkalk'), /calciumcarbonat|futterkalk/i], [tr('Magnesiumoxid'), /magnesiumoxid/i], [tr('Viehsalz'), /natriumchlorid|viehsalz/i]].filter(([, re]) => has(/** @type {RegExp} */ (re), had) && !has(/** @type {RegExp} */ (re), components)).map(([name]) => name);
  if (lost.length) out.push(`${tr('Ohne {list}: Nach dieser Rechnung reicht, was im übrigen Futter steckt. Lass vorher die Mineralstoffe der Silage untersuchen.', { list: lost.join(tr(' und ')) })}`);
  const additives = d.replaces.some((id) => currentNutrientsOf(id)?.own?.analysis.additives);
  out.push(`${additives ? `${tr('Das bisherige Mischfutter enthält zugesetzte Spurenelemente.')} ` : ''}${tr('Spurenelemente und Vitamine sind im Rezept nicht enthalten. Kläre, ob sie über Mineralfutter kommen.')}`);
  if (has(/^(raps|soja).*(sehr stabil|hoch pansenstabil)/i, components)) out.push(tr('Sehr stabiles Eiweiß ist angenommen. In Versuchen lag geschütztes Rapsschrot oft nur wenig über normalem. Lass dir den Wert vom Händler nachweisen.'));
  const free = components.flatMap((c) => { const x = d.rows.find((r) => r.entry.id === c.entry.id); return x && isMineral(x) && !priced(x) ? [x.entry.name] : []; });
  if (free.length && components.length > free.length && d.rows.some(priced)) out.push(tr('Ohne Preis gerechnet: {list}.', { list: free.join(', ') }));
  if (rationGroupIds(draft).length > 1) out.push(tr('Andere Gruppen bekommen dieselbe Mischung. Das Rezept ist nur für die Hauptgruppe gerechnet.'));
  return out;
}

/** Auswahl prüfen, merken und rechnen */
export function runMix() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration-mix') return;
  const d = /** @type {MixDraft} */ (v.draft);
  const problems = check(d);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  for (const r of d.rows) if (priced(r) && !(r.priceDate && unchanged(v, r))) r.priceDate = todayLocal();
  v.stored = structuredClone(d.rows);
  store.set(WISH_KEY, { format: 1, savedAt: now(), surchargeDt: optional(d.surchargeDt), daily: d.daily, rows: v.stored }).catch(() => { /* nur Bequemlichkeit */ });
  d.name ||= freeName();
  const goal = d.rows.every((r) => priced(r) || isMineral(r)) && milkPriceNow().ctPerKg !== null ? 'iofc' : 'milk';
  update(() => { v.problems = []; openView({ kind: 'ration-mix-result', draft: { name: d.name }, problems: [], ...compute(d, goal) }); });
}

/** Noch nicht vergebener Name */
function freeName() {
  const used = new Set(Object.values(state.master.feed).map((f) => f.name.trim().toLowerCase()));
  for (let i = 1; ; i += 1) { const name = i === 1 ? 'Mischfutter neu' : `Mischfutter neu ${i}`; if (!used.has(name.toLowerCase())) return name; }
}

/** Anderes Ziel, mit derselben Auswahl @param {string|undefined} goal */
export const setMixGoal = (goal) => update(() => {
  const v = /** @type {any} */ (state.view);
  const form = mixForm();
  if (v?.kind === 'ration-mix-result' && form && PLAN_GOALS.includes(/** @type {any} */ (goal))) Object.assign(v, { components: undefined }, compute(form.draft, /** @type {any} */ (goal)));
});

/** @param {any} _v */
export function mixResultInfo(_v) {
  const price = milkPriceNow();
  const group = state.master.feedGroup[rationForm()?.draft?.groupId];
  return { milkCt: price.ctPerKg, provisional: price.provisional, milkFactor: group ? herdData(group).milkFactor : 1, problems: _v.problems, draft: _v.draft };
}

/** Rezept als Text weitergeben, ohne Daten des Betriebs. Bleibt deutsch: Es geht an den Händler oder die Beratung */
export async function shareMix() {
  const r = /** @type {any} */ (state.view)?.result;
  if (!r?.recipe) return;
  const num = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
  const text = `Mischfutter für Milchkühe, Anteile in % der Frischmasse:\n${r.recipe.components.map((/** @type {any} */ c) => `${num(c.percent)} % ${c.name}`).join('\n')}\n\nGerechnet mit Tabellenwerten: ${num((r.values.cp * r.dmFraction) / 10)} % Rohprotein, ${num(r.values.me * r.dmFraction)} MJ ME je kg. Ohne zugesetzte Spurenelemente und Vitamine.\n\n${inGerman(planDisclaimer)}`;
  try {
    if (navigator.share) return void await navigator.share({ title: tr('Mischfutter-Rezept'), text });
    await navigator.clipboard.writeText(text);
    update(() => { state.message = tr('Rezept kopiert.'); });
  } catch (err) {
    if (/** @type {any} */ (err)?.name !== 'AbortError') update(() => { state.message = tr('Teilen hat nicht geklappt.'); });
  }
}

let saving = false;

/** Futtermittel mit Zusammensetzung anlegen und in den Entwurf der Ration setzen */
export async function applyOpenMix() {
  const v = /** @type {any} */ (state.view);
  const form = rationForm();
  const wish = mixForm();
  if (v?.kind !== 'ration-mix-result' || !v.components || !form || !wish || saving) return;
  const { recipe } = v.result;
  const replaces = [...wish.draft.replaces];
  const old = /** @type {any} */ (state.master.feed[replaces[0]]);
  const dmFraction = Math.round((recipe.dmKg / recipe.fmKg) * 1000) / 1000;
  const feed = /** @type {any} */ ({ id: uuidv7(), name: String(v.draft.name ?? '').trim(), dmFraction, stockTracked: true, categoryId: old?.categoryId, feedType: old?.feedType,
    ...(recipe.eurPerKg === null ? {} : { planPricePerTDm: Math.round((recipe.eurPerKg / dmFraction) * 100000) / 100 }) });
  const problems = validateFeed(feed, state.master.feed);
  if (problems.length) return update(() => { v.problems = problems; });
  const { draft } = workingRation(wish.draft);
  const r = rationParts(draft);
  if (!r) return;
  saving = true;
  try {
    const amounts = positionsOf(draft, r).filter((p) => p.place === 'mix').map((p) => ({ id: p.id, dmKg: p.dmKg }));
    const next = applyMix(draft, replaces, feed, r.feeds, amounts);
    await saveMasterData('feed', undefined, feed);
    await recordEvent(EVENT_TYPES.feedAnalysed, { feedId: feed.id, source: 'label', date: todayLocal(), dmFraction, values: {}, components: v.components, note: 'Rezept aus der Mischfutter-Empfehlung' });
    await reloadEvents();
    form.draft = next;
    form.tab = 'feed';
    state.message = tr('„{name}“ ist angelegt und in der Ration eingesetzt. Die Ration ist noch nicht gespeichert: Prüfe die Mengen und tippe auf „Speichern“.', { name: feed.name });
    goBackTimes(openViews().length - 1 - openViews().indexOf(form));
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  } finally { saving = false; }
}
