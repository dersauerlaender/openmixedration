// Neue Futtermittel aus der Futterwerttabelle vergleichen und in das offene Rationsformular einsetzen. Preise bleiben auf diesem Gerät gemerkt.

import { applyNewFeed, compareRations, entryNutrients, FOOD_LIMITS, nutrientsFromEntry, partsWithNewFeed, pastureOf, rankNewFeeds, rationResult, syncSequence, tradeFeeds, validateFeed } from '../core/index.js';
import { uuidv7 } from './ids.js';
import { saveMasterData } from './masterdata-actions.js';
import { replaceable, WISH_KEY } from './mix-actions.js';
import { feedTable, feedTableReady, nutrientsOf } from './nutrient-actions.js';
import { entryTitle } from './nutrient-view.js';
import { positionsOf } from './plan-actions.js';
import { herdData, milkPriceNow, rationParts, resultOf } from './ration-assess.js';
import { goBackTimes, openView, openViews, reloadEvents, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';

const PRICES_KEY = 'newFeedPrices';
const rationForm = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'ration'));
const listView = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'new-feeds'));

export async function openNewFeeds() {
  const form = /** @type {any} */ (state.view);
  if (form?.kind !== 'ration') return;
  const [own, wish] = await Promise.all([store.get(PRICES_KEY).catch(() => undefined), store.get(WISH_KEY).catch(() => undefined), feedTableReady()]);
  if (state.view !== form) return;
  // Preise aus der Mischfutter-Empfehlung gelten auch hier
  const prices = { ...Object.fromEntries((wish?.format === 1 ? wish.rows : []).filter((/** @type {any} */ r) => Number.isFinite(r.priceDt)).map((/** @type {any} */ r) => [r.entry.id, { priceDt: r.priceDt, date: r.priceDate }])), ...(own?.format === 1 ? own.prices : {}) };
  const first = replaceable(form.draft)[0] ?? replaceable(form.draft, true)[0];
  update(() => openView({ kind: 'new-feeds', replaces: first?.id ?? '', dmKg: 1, prices }));
}

/** @param {{replaces?:string, dmKg?:number}} change */
export const setNewFeeds = (change) => update(() => { if (state.view?.kind === 'new-feeds') Object.assign(state.view, change); });

/** Grundlage für Liste und Einzelseite @param {any} v */
function base(v) {
  const draft = rationForm()?.draft;
  const r = rationParts(draft);
  if (!r) return null;
  const { cow, milkFactor } = herdData(r.group);
  const dmKg = pastureOf(draft, draft.groupId);
  const pasture = dmKg > 0 ? { key: '@pasture', name: 'Weide', dmKg, nutrients: nutrientsOf('@pasture') } : undefined;
  const positions = positionsOf(draft, r);
  const input = { positions, replaces: v.replaces, dmKg: v.dmKg, cow, milkCt: milkPriceNow().ctPerKg, daily: FOOD_LIMITS, feeds: r.feeds, ...(pasture ? { pasture } : {}) };
  return { draft, r, cow, milkFactor, pasture, positions, input };
}

/** Angaben für die Liste @param {any} v */
export function newFeedsInfo(v) {
  const table = feedTable();
  const b = base(v);
  const info = { table: table === undefined ? undefined : !!table, options: replaceable(rationForm()?.draft, true), replaces: v.replaces, dmKg: v.dmKg, milkFactor: b?.milkFactor ?? 1, missing: null };
  if (!b || !table) return { ...info, result: /** @type {const} */ ({ status: 'none' }) };
  // Was schon in der Ration ist, ist nicht neu
  const used = new Set(b.positions.flatMap((p) => p.parts.map((q) => q.nutrients?.table?.entryId)));
  const entries = tradeFeeds(table.entries).filter((e) => !used.has(e.id));
  const ranked = rankNewFeeds({ ...b.input, entries });
  const byId = new Map(entries.map((e) => [e.id, e]));
  const missing = /** @type {'price'|'milk'|null} */ (b.input.milkCt === null ? 'milk' : b.positions.find((p) => p.place === 'mix' && p.id === v.replaces)?.eurPerKg === null ? 'price' : null);
  return { ...info, missing, result: ranked.status === 'ok' ? { ...ranked, feeds: ranked.feeds.map((f) => ({ ...f, title: entryTitle(/** @type {any} */ (byId.get(f.id))), price: v.prices[f.id] })) } : ranked };
}

/** Vergleich der Ration mit dem neuen Futter @param {any} list @param {any} entry @param {number|undefined} priceDt */
function detail(list, entry, priceDt) {
  const b = base(list);
  const ranked = b && rankNewFeeds({ ...b.input, entries: [entry] });
  if (!b || ranked?.status !== 'ok' || !ranked.feeds.length) return null;
  const [f] = ranked.feeds;
  const { r, cow, pasture, positions } = b;
  const dmFraction = Number(entry.dmFraction);
  const key = `@new:${entry.id}`;
  const old = /** @type {any} */ (positions.find((p) => p.place === 'mix' && p.id === list.replaces));
  const left = 1 - ranked.dmKg / old.dmKg;
  const rows = r.overview.rows;
  const costs = r.costs.flatMap((c, i) => (i < rows.length && rows[i].feedId === list.replaces ? (left > 1e-6 ? [{ ...c, dmKg: c.dmKg * left, eur: c.eur === null ? null : c.eur * left }] : []) : [c]));
  const parts = [...partsWithNewFeed(positions, list.replaces, ranked.dmKg, { key, name: entry.name, dmKg: ranked.dmKg, nutrients: entryNutrients(entry) }), ...(pasture ? [pasture] : [])];
  const price = milkPriceNow();
  const now = rationResult({ parts, costs: [...costs, { key, name: entry.name, dmKg: ranked.dmKg, eur: priceDt === undefined ? null : (priceDt / 100 / dmFraction) * ranked.dmKg }], cow, lactating: true, milkCt: price.ctPerKg });
  const before = resultOf(r, cow);
  if (!now || !before) return null;
  return { title: entryTitle(entry), dmKg: ranked.dmKg, dmFraction, oldDmKg: old.dmKg, replacedName: r.feeds[list.replaces]?.name ?? '?', maxEurPerKg: f.maxEurPerKg, over: f.over, compare: { now, before, diff: compareRations(now, before) },
    milkCt: price.ctPerKg, provisional: price.provisional, milkFactor: b.milkFactor };
}
const optional = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined);
const entryOf = (/** @type {string} */ id) => feedTable()?.entries.find((e) => e.id === id);

/** @param {string} id Tabelleneintrag */
export function openNewFeed(id) {
  const list = /** @type {any} */ (state.view);
  const entry = entryOf(id);
  if (list?.kind !== 'new-feeds' || !entry) return;
  const known = list.prices[id];
  const view = detail(list, entry, known?.priceDt);
  if (!view) return;
  const used = new Set(Object.values(state.master.feed).map((f) => f.name.trim().toLowerCase()));
  let name = entry.name;
  for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${entry.name} ${i}`;
  update(() => openView({ kind: 'new-feed', id, draft: { name, priceDt: known?.priceDt }, view: { ...view, priceDate: known?.date }, problems: [] }));
}

/** Preis geändert: merken und Kosten neu rechnen */
export function refreshNewFeed() {
  const v = /** @type {any} */ (state.view);
  const list = listView();
  const entry = v?.kind === 'new-feed' ? entryOf(v.id) : undefined;
  if (!entry || !list) return;
  const priceDt = optional(v.draft.priceDt);
  const date = priceDt === undefined ? undefined : priceDt === list.prices[v.id]?.priceDt ? list.prices[v.id].date : todayLocal();
  if (priceDt === undefined) delete list.prices[v.id]; else list.prices[v.id] = { priceDt, date };
  store.set(PRICES_KEY, { format: 1, prices: { ...list.prices } }).catch(() => { /* nur Bequemlichkeit */ });
  const view = detail(list, entry, priceDt);
  if (view) v.view = { ...view, priceDate: date };
}

let saving = false;

/** Futtermittel anlegen und in den Entwurf der Ration setzen */
export async function applyNew() {
  const v = /** @type {any} */ (state.view);
  const form = rationForm();
  const list = listView();
  const entry = v?.kind === 'new-feed' ? entryOf(v.id) : undefined;
  if (!entry || !form || !list || saving) return;
  refreshNewFeed();
  const dmFraction = Number(entry.dmFraction);
  const priceDt = optional(v.draft.priceDt);
  // Futterart für Kategorie und Weide; am Futtermittel änderbar
  const feedType = /schnitzel|rübe|möhre|kartoffel/i.test(entry.name) && !/protein/i.test(entry.name) ? 'maize' : (entry.values.cp ?? 0) >= 180 ? 'protein' : 'energy';
  const feed = /** @type {any} */ ({ id: uuidv7(), name: String(v.draft.name ?? '').trim(), dmFraction, stockTracked: true, feedType,
    nutrients: nutrientsFromEntry(entry), ...(priceDt === undefined ? {} : { planPricePerTDm: Math.round((priceDt * 1000) / dmFraction) / 100 }) });
  const problems = validateFeed(feed, state.master.feed);
  if (problems.length) return update(() => { v.problems = problems; });
  saving = true;
  try {
    const next = syncSequence(applyNewFeed(form.draft, list.replaces, v.view.dmKg, v.view.oldDmKg, feed, uuidv7()), uuidv7);
    await saveMasterData('feed', undefined, feed);
    await reloadEvents();
    form.draft = next;
    form.tab = 'feed';
    state.message = `„${feed.name}“ ist angelegt und in der Ration eingesetzt. Die Ration ist noch nicht gespeichert: Prüfe Mengen und Beladereihenfolge und tippe auf „Speichern“.`;
    goBackTimes(openViews().length - 1 - openViews().indexOf(form));
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  } finally { saving = false; }
}
