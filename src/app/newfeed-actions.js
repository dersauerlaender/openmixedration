// Futter am Trog ersetzen und einzelne Futtermittel prüfen: eigene Futtermittel und die Futterwerttabelle. Übernommen wird in das offene Rationsformular. Preise bleiben auf diesem Gerät gemerkt.

import { tr } from './i18n.js';
import { applyTroughAmounts, bestCombination, feedFits, checkFeed, compareRations, nutrientsFromEntry, pastureOf, rankNewFeeds, rationResult, roughFeeds, searchFeedTable, syncSequence, tableCandidate, tradeFeeds, validateFeed } from '../core/index.js';
import { uuidv7 } from './ids.js';
import { foodLimits } from './food-limits-actions.js';
import { saveMasterData } from './masterdata-actions.js';
import { replaceable, WISH_KEY } from './mix-actions.js';
import { currentNutrientsOf, feedTable, feedTableReady, nutrientsOf } from './nutrient-actions.js';
import { entryTitle } from './nutrient-view.js';
import { positionsOf } from './plan-actions.js';
import { atIntake, feedPrices, herdData, milkPriceNow, rangesOf, rationParts, resultOf, stockCapsOf } from './ration-assess.js';
import { goBackTimes, openView, openViews, reloadEvents, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';

/** @typedef {import('../core/newfeeds.js').Candidate} Candidate */
const PRICES_KEY = 'newFeedPrices';
/** Kennzeichen der Futter aus der Tabelle, sonst ist es ein eigenes Futtermittel */
const NEW = '@new:';
/** Kennung der Seite für mehrere Futter zusammen */
const COMBINATION = '@combination';
const rationForm = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'ration'));
const listView = () => /** @type {any} */ (openViews().findLast((v) => v.kind === 'new-feeds'));
const optional = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined);
const entryOf = (/** @type {string} */ id) => (id.startsWith(NEW) ? feedTable()?.entries.find((e) => e.id === id.slice(NEW.length)) : undefined);

export async function openNewFeeds() {
  const form = /** @type {any} */ (state.view);
  if (form?.kind !== 'ration') return;
  const [own, wish] = await Promise.all([store.get(PRICES_KEY).catch(() => undefined), store.get(WISH_KEY).catch(() => undefined), feedTableReady()]);
  if (state.view !== form) return;
  // Preise aus der Mischfutter-Empfehlung gelten auch hier
  const prices = { ...Object.fromEntries((wish?.format === 1 ? wish.rows : []).filter((/** @type {any} */ r) => Number.isFinite(r.priceDt)).map((/** @type {any} */ r) => [r.entry.id, { priceDt: r.priceDt, date: r.priceDate }])), ...(own?.format === 1 ? own.prices : {}) };
  // Reicht ein Futter nicht bis zum Vorratsziel, geht es wahrscheinlich darum
  const options = replaceable(form.draft, true);
  const short = shortages(form.draft).find((s) => options.some((o) => o.id === s.feedId));
  const first = short?.feedId ?? (replaceable(form.draft)[0] ?? options[0])?.id ?? '';
  update(() => openView({ kind: 'new-feeds', mode: 'replace', replaces: first, dmKg: 1, prices, q: '', draft: { percent: short?.percent } }));
}

/** Futter, die für ihr Vorratsziel weniger werden müssen, größte Kürzung zuerst @param {any} draft @returns {{feedId:string, percent:number}[]} */
function shortages(draft) {
  const r = rationParts(draft);
  return (r ? stockCapsOf(r) : []).filter((c) => c.maxShare < 0.995).flatMap((c) => c.feedIds.map((feedId) => ({ feedId, percent: Math.ceil((1 - c.maxShare) * 100 - 1e-9) }))).sort((a, b) => b.percent - a.percent);
}

/** @param {{intake?:string, replaces?:string, dmKg?:number, percent?:number, mode?:string, sort?:string}} change */
export const setNewFeeds = ({ percent, ...change }) => update(() => {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'new-feeds') return;
  Object.assign(v, change);
  if (percent !== undefined || change.dmKg !== undefined) v.draft.percent = percent;
});

/** Grundlage für alle Seiten @param {any} v Liste */
function base(v) {
  const { draft, intake } = atIntake(rationForm()?.draft, v.intake);
  const r = rationParts(draft);
  if (!r) return null;
  const { cow, milkFactor } = herdData(r.group);
  const pastureDmKg = pastureOf(draft, draft.groupId);
  const pasture = pastureDmKg > 0 ? { key: '@pasture', name: tr('Weide'), dmKg: pastureDmKg, nutrients: nutrientsOf('@pasture') } : undefined;
  const positions = positionsOf(draft, r);
  const old = positions.find((p) => p.place === 'mix' && p.id === v.replaces);
  const percent = optional(v.draft.percent);
  const dmKg = percent > 0 && old ? (old.dmKg * Math.min(100, Number(percent))) / 100 : v.dmKg;
  const input = { positions, cow, milkCt: milkPriceNow().ctPerKg, daily: foodLimits(), limits: r.group.feedLimits, feeds: r.feeds, ...(pasture ? { pasture } : {}) };
  return { draft, intake, r, cow, milkFactor, pasture, positions, old, dmKg, input };
}

/** Eigene Futtermittel mit Nährstoffen; Mineralfutter, Lager mit mehreren Futtermitteln und Archiviertes nicht @param {NonNullable<ReturnType<typeof base>>} b @returns {Candidate[]} */
function ownFeeds(b) {
  const prices = feedPrices();
  return Object.values(/** @type {Record<string, any>} */ (state.master.feed)).filter((f) => !f.archived && f.feedType !== 'mineral' && f.dmFraction > 0 && b.r.feeds[f.id] && !b.r.feeds[f.id].components?.length)
    .map((f) => ({ id: f.id, name: f.name, dmFraction: f.dmFraction, nutrients: currentNutrientsOf(f.id), eurPerKg: Number.isFinite(prices[f.id]) ? prices[f.id] / 1000 : null }))
    .filter((c) => c.nutrients?.values.me !== undefined && c.nutrients.values.sidP !== undefined);
}

/** Futter der Tabelle mit den gemerkten Preisen @param {any} v @returns {Candidate[]} */
function tableFeeds(v) {
  const entries = feedTable()?.entries ?? [];
  return [...tradeFeeds(entries), ...roughFeeds(entries)].map((e) => tableCandidate(e, v.prices[e.id] ? v.prices[e.id].priceDt / 100 : null));
}

/** @param {any} v @param {NonNullable<ReturnType<typeof base>>} b @param {string} id @returns {Candidate|undefined} */
const candidateOf = (v, b, id) => (id.startsWith(NEW) ? tableFeeds(v) : ownFeeds(b)).find((c) => c.id === id);

/** Titel und Preis für die Anzeige @param {any} v @param {Candidate} c */
function labelOf(v, c) {
  const e = entryOf(c.id);
  return { id: c.id, title: e ? entryTitle(e) : c.name, own: !e, rough: (c.nutrients?.values.passageRate ?? 3.5) < 2.75, priceDt: e ? v.prices[e.id]?.priceDt : c.eurPerKg === null ? undefined : c.eurPerKg * c.dmFraction * 100 };
}

/** Beste Kombination, wenn sie mehr bringt als das beste einzelne Futter mit Preis @param {NonNullable<ReturnType<typeof base>>} b @param {any} v @param {Candidate[]} candidates @param {number} dmKg @param {import('../core/newfeeds.js').NewFeedResult[]} feeds */
function combinationOf(b, v, candidates, dmKg, feeds) {
  if (b.input.milkCt === null) return null;
  const priced = candidates.filter((c) => c.eurPerKg !== null);
  const found = bestCombination({ ...b.input, replaces: v.replaces, dmKg, candidates: priced });
  if (!found) return null;
  const single = Math.max(...feeds.flatMap((f) => { const c = priced.find((x) => x.id === f.id); return c && feedFits(f) ? [(f.milkKg * Number(b.input.milkCt)) / 100 - dmKg * Number(c.eurPerKg)] : []; }));
  // Kein einzelnes passt: Die Kombination ist auf jeden Fall wertvoll
  const more = Number.isFinite(single) ? found.netEur - single : null;
  return more !== null && more < 0.01 ? null : { components: found.components, milkKg: found.milkKg, moreEur: more };
}

/** Angaben für die Liste @param {any} v */
export function newFeedsInfo(v) {
  const table = feedTable();
  const b = base(v);
  const need = shortages(b?.draft).find((s) => s.feedId === v.replaces);
  const info = { intake: b?.intake ?? null, sort: v.sort, maxLoss: b?.cow.guide?.health.maxLoss, mode: v.mode, q: v.q, percent: optional(v.draft.percent), need: need?.percent ?? null, table: table === undefined ? undefined : !!table, options: replaceable(b?.draft, true), replaces: v.replaces, dmKg: v.dmKg, milkFactor: b?.milkFactor ?? 1, missing: null, reference: null, combination: null };
  if (!b || table === undefined || v.mode === 'check') return { ...info, result: /** @type {const} */ ({ status: 'none' }) };
  const own = ownFeeds(b);
  // Steht das Futter schon in den Stammdaten, zählen dessen Werte
  const used = new Set(own.map((c) => c.nutrients?.table?.entryId));
  const candidates = [...own, ...tableFeeds(v).filter((c) => !used.has(c.id.slice(NEW.length)))];
  const ranked = rankNewFeeds({ ...b.input, replaces: v.replaces, dmKg: b.dmKg, candidates });
  const missing = /** @type {'price'|'milk'|null} */ (b.input.milkCt === null ? 'milk' : b.old?.eurPerKg === null ? 'price' : null);
  if (ranked.status !== 'ok') return { ...info, missing, result: ranked };
  const byId = new Map(candidates.map((c) => [c.id, labelOf(v, c)]));
  return { ...info, missing, reference: ranked.reference?.name ?? null, combination: combinationOf(b, v, candidates, ranked.dmKg, ranked.feeds), result: { ...ranked, feeds: ranked.feeds.map((f) => ({ ...f, ...(/** @type {ReturnType<typeof labelOf>} */ (byId.get(f.id))) })) } };
}

/** Futter zur Auswahl beim Prüfen @param {any} v */
export function checkOptions(v) {
  const b = base(v);
  if (!b) return { own: [], table: [] };
  const q = v.q.trim().toLowerCase();
  const table = tableFeeds(v);
  const found = q ? new Set(searchFeedTable(feedTable()?.entries ?? [], v.q).map((e) => NEW + e.id)) : null;
  return { own: ownFeeds(b).filter((c) => c.name.toLowerCase().includes(q)).map((c) => labelOf(v, c)).sort((x, y) => x.title.localeCompare(y.title, 'de')), table: table.filter((c) => !found || found.has(c.id)).map((c) => labelOf(v, c)) };
}

/**
 * Ration mit neuen Mengen am Trog gegen die jetzige @param {NonNullable<ReturnType<typeof base>>} b @param {Record<string, number>} next kg TM je Tier @param {Candidate[]} added Futter, die noch nicht am Trog sind
 */
function comparison(b, next, added) {
  const { r, cow, pasture, positions } = b;
  const share = Object.fromEntries(positions.filter((p) => p.place === 'mix' && next[p.id] !== undefined).map((p) => [p.id, next[p.id] / p.dmKg]));
  const fresh = added.filter((c) => share[c.id] === undefined && next[c.id] > 1e-6);
  const mixRows = r.overview.rows;
  const parts = [...positions.flatMap((p) => { const f = p.place === 'mix' ? share[p.id] ?? 1 : 1; return f > 1e-6 ? p.parts.map((q) => ({ ...q, dmKg: q.dmKg * f })) : []; }), ...fresh.map((c) => ({ key: c.id, name: c.name, dmKg: next[c.id], nutrients: c.nutrients })), ...(pasture ? [pasture] : [])];
  const costs = [...r.costs.flatMap((c, i) => { const f = i < mixRows.length ? share[mixRows[i].feedId ?? ''] ?? 1 : 1; return f > 1e-6 ? [{ ...c, dmKg: c.dmKg * f, eur: c.eur === null ? null : c.eur * f }] : []; }), ...fresh.map((c) => ({ key: c.id, name: c.name, dmKg: next[c.id], eur: c.eurPerKg === null ? null : c.eurPerKg * next[c.id] }))];
  const price = milkPriceNow();
  const now = rationResult({ parts, costs, cow, lactating: true, milkCt: price.ctPerKg });
  const before = resultOf(r, cow);
  if (!now || !before) return null;
  // Reichweite des Futters auf dem Betrieb; ein neues hat noch keinen Bestand
  const known = Object.fromEntries(Object.entries(next).filter(([id]) => r.feeds[id]));
  const ranges = rangesOf(rationParts(applyTroughAmounts(b.draft, troughNow(b), known, r.feeds, uuidv7)), r);
  return { compare: { now, before, diff: compareRations(now, before) }, ranges, intake: b.intake, milkCt: price.ctPerKg, provisional: price.provisional, milkFactor: b.milkFactor };
}
/** Heute am Trog, kg TM je Tier @param {NonNullable<ReturnType<typeof base>>} b */
const troughNow = (b) => Object.fromEntries(b.positions.filter((p) => p.place === 'mix' && !p.fixed).map((p) => [p.id, p.dmKg]));

/** Name für ein neues Futtermittel, der noch frei ist @param {string} wanted */
function freeName(wanted) {
  const used = new Set(Object.values(state.master.feed).map((f) => f.name.trim().toLowerCase()));
  let name = wanted;
  for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${wanted} ${i}`;
  return name;
}

/** Seite für den Tausch: ein Futter oder die beste Kombination @param {any} list @param {string} id */
function detail(list, id) {
  const b = base(list);
  if (!b?.old) return null;
  const amount = Math.min(b.dmKg, b.old.dmKg);
  const all = [...ownFeeds(b), ...tableFeeds(list)];
  const found = id === COMBINATION ? newFeedsInfo(list).combination?.components : [{ id, dmKg: amount }];
  const items = (found ?? []).flatMap((x) => { const c = all.find((y) => y.id === x.id); return c ? [{ c, dmKg: x.dmKg }] : []; });
  if (!items.length) return null;
  const now = troughNow(b);
  const next = { [b.old.id]: Math.max(0, b.old.dmKg - amount), ...Object.fromEntries(items.map(({ c, dmKg }) => [c.id, (now[c.id] ?? 0) + dmKg])) };
  const view = comparison(b, next, items.map((x) => x.c));
  if (!view) return null;
  const single = items.length === 1 && id !== COMBINATION ? items[0].c : undefined;
  // Vergleich wie in der Liste, mit denselben Futtern
  const ranked = single && rankNewFeeds({ ...b.input, replaces: list.replaces, dmKg: amount, candidates: all });
  const f = ranked?.status === 'ok' ? ranked.feeds.find((x) => x.id === id) : undefined;
  return { ...view, next, dmKg: amount, title: single ? labelOf(list, single).title : tr('Beste Kombination'), own: !!single && !single.id.startsWith(NEW), single: !!single, replacedName: b.old.name, reference: ranked?.status === 'ok' ? ranked.reference?.name ?? null : null,
    items: items.map(({ c, dmKg }) => ({ id: c.id, name: labelOf(list, c).title, dmKg, fmKg: dmKg / c.dmFraction })), maxEurPerKg: f?.maxEurPerKg ?? null, over: f?.over, overMaker: f?.overMaker, unhealthy: f?.unhealthy };
}

/** @param {string} id Futter, @new: + Tabelleneintrag oder @combination */
export function openNewFeed(id) {
  const list = /** @type {any} */ (state.view);
  if (list?.kind !== 'new-feeds') return;
  const view = detail(list, id);
  const entry = entryOf(id);
  const known = entry && list.prices[entry.id];
  if (view) update(() => openView({ kind: 'new-feed', id, draft: { name: entry ? freeName(entry.name) : '', priceDt: known?.priceDt }, view: { ...view, priceDate: known?.date }, problems: [] }));
}

/** Futter prüfen @param {any} list @param {string} id @param {number} step */
function check(list, id, step) {
  const b = base(list);
  const candidate = b && candidateOf(list, b, id);
  if (!b || !candidate) return null;
  // Futter, das sonst nicht bis zum Vorratsziel reicht, wird nicht mehr
  const most = Object.fromEntries((b.r.plan.open ? [] : stockCapsOf(b.r)).flatMap((c) => c.feedIds.map((f) => [f, Math.max(1, c.maxShare)])));
  return { b, candidate, result: checkFeed({ ...b.input, candidate, step, most }) };
}

/** Seite nach Futter, Spielraum, Preis und gewählter Menge aufbauen @param {any} list @param {any} v */
function checkView(list, v) {
  const x = check(list, v.id, v.step);
  if (!x) return null;
  const { b, candidate, result } = x;
  const label = labelOf(list, candidate);
  const common = { title: label.title, own: label.own, dmFraction: candidate.dmFraction, priceDt: label.priceDt, animals: b.r.group.animalCount, milkFactor: b.milkFactor, milkCt: b.input.milkCt, result, selected: -1, shown: null, next: null };
  if (result.status !== 'ok') return common;
  const selected = v.row !== undefined && v.row < result.rows.length ? v.row : result.best;
  if (selected < 0) return common;
  const row = result.rows[selected];
  const next = { ...row.amounts, [candidate.id]: (troughNow(b)[candidate.id] ?? 0) + row.dmKg };
  return { ...common, selected, next, shown: comparison(b, next, [candidate]) };
}

/** @param {string} id */
export function openFeedCheck(id) {
  const list = listView();
  if (!list) return;
  const entry = entryOf(id);
  const known = entry && list.prices[entry.id];
  const v = { kind: /** @type {const} */ ('feed-check'), id, step: 0.2, draft: { name: entry ? freeName(entry.name) : '', priceDt: known?.priceDt }, problems: [] };
  const view = checkView(list, v);
  if (view) update(() => openView({ ...v, view: { ...view, priceDate: known?.date } }));
}

/** @param {{step?:number, row?:number}} change */
export const setFeedCheck = (change) => update(() => {
  const v = /** @type {any} */ (state.view), list = listView();
  if (v?.kind !== 'feed-check' || !list) return;
  Object.assign(v, { row: undefined }, change);
  const view = checkView(list, v);
  if (view) v.view = { ...view, priceDate: v.view.priceDate };
});

/** Preis geändert: merken und neu rechnen */
export function refreshNewFeed() {
  const v = /** @type {any} */ (state.view);
  const list = listView();
  const entry = v && ['new-feed', 'feed-check'].includes(v.kind) ? entryOf(v.id) : undefined;
  if (!entry || !list) return;
  const priceDt = optional(v.draft.priceDt);
  const same = priceDt === list.prices[entry.id]?.priceDt;
  const date = priceDt === undefined ? undefined : same ? list.prices[entry.id].date : todayLocal();
  if (priceDt === undefined) delete list.prices[entry.id]; else list.prices[entry.id] = { priceDt, date };
  store.set(PRICES_KEY, { format: 1, prices: { ...list.prices } }).catch(() => { /* nur Bequemlichkeit */ });
  // Mit Preis kann eine andere Menge die beste sein
  if (v.kind === 'feed-check' && !same) v.row = undefined;
  const view = v.kind === 'new-feed' ? detail(list, v.id) : checkView(list, v);
  if (view) v.view = { ...view, priceDate: date };
}

let saving = false;

/** Neue Futtermittel anlegen und die Mengen in den Entwurf der Ration setzen */
export async function applyNew() {
  const v = /** @type {any} */ (state.view);
  const form = rationForm(), list = listView();
  if (!form || !list || saving || !['new-feed', 'feed-check'].includes(v?.kind)) return;
  refreshNewFeed();
  const b = base(list);
  if (!b || !v.view.next) return;
  /** @type {Record<string, number>} */
  const next = {};
  const created = [];
  for (const [id, dmKg] of Object.entries(/** @type {Record<string, number>} */ (v.view.next))) {
    const entry = entryOf(id);
    if (!entry) { next[id] = dmKg; continue; }
    const dmFraction = Number(entry.dmFraction);
    const priceDt = list.prices[entry.id]?.priceDt;
    const rough = Number(entry.values.passageRate) < 2.75;
    // Futterart für Kategorie und Weide; am Futtermittel änderbar
    const feedType = rough ? (/mais/i.test(entry.name) ? 'maize' : undefined) : /schnitzel|rübe|möhre|kartoffel/i.test(entry.name) && !/protein/i.test(entry.name) ? 'maize' : (entry.values.cp ?? 0) >= 180 ? 'protein' : 'energy';
    const feed = /** @type {any} */ ({ id: uuidv7(), name: v.id === id ? String(v.draft.name ?? '').trim() : freeName(entry.name), dmFraction, stockTracked: true, ...(feedType ? { feedType } : {}),
      nutrients: nutrientsFromEntry(entry), ...(priceDt === undefined ? {} : { planPricePerTDm: Math.round((priceDt * 1000) / dmFraction) / 100 }) });
    const problems = validateFeed(feed, state.master.feed);
    if (problems.length) return update(() => { v.problems = problems; });
    created.push(feed);
    next[feed.id] = dmKg;
  }
  saving = true;
  try {
    const draft = syncSequence(applyTroughAmounts(b.draft, troughNow(b), next, { ...b.r.feeds, ...Object.fromEntries(created.map((f) => [f.id, f])) }, uuidv7, v.kind === 'new-feed' ? list.replaces : undefined), uuidv7);
    for (const feed of created) await saveMasterData('feed', undefined, feed);
    if (created.length) await reloadEvents();
    form.draft = draft;
    form.tab = 'feed';
    const names = created.map((f) => `„${f.name}“`).join(tr(' und '));
    state.message = `${names ? created.length > 1 ? tr('{name} sind angelegt und in der Ration eingesetzt.', { name: names }) : tr('{name} ist angelegt und in der Ration eingesetzt.', { name: names }) : tr('Die neuen Mengen sind eingetragen.')} Die Ration ist noch nicht gespeichert: Prüfe Mengen und Beladereihenfolge und tippe auf „Speichern“.`;
    goBackTimes(openViews().length - 1 - openViews().indexOf(form));
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  } finally { saving = false; }
}
