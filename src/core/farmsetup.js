// Einrichtung eines neuen Betriebs: Gruppen und Futtermittel aus dem Einrichtungs-Assistenten prüfen und in Stammdaten übersetzen,
// Fortschritt aus den vorhandenen Daten ableiten. Es gelten dieselben Prüfungen wie in den einzelnen Formularen.

import { MAIN_CATEGORIES, mainCategoryId } from './feedcategories.js';
import { nutrientsFromEntry, suggestFeedTableEntries } from './feedtable.js';
import { DM_SOURCE_TEXT, FEED_TEMPLATES, suggestDm } from './feedtemplates.js';
import { activeEntities, validateFeed, validateFeedGroup, validateStorage } from './masterdata.js';
import { sameDm } from './dm.js';
import { batchProblems, withdrawalMode } from './stock.js';

/** @typedef {import('./feedtable.js').FeedTableEntry} FeedTableEntry */

/** Vorlagen für Gruppen */
export const GROUP_TEMPLATES = Object.freeze([
  Object.freeze({ key: 'lactating', name: 'Laktierende', lactating: /** @type {true} */ (true) }),
  Object.freeze({ key: 'dry', name: 'Trockensteher', dryPhase: /** @type {'single'} */ ('single') }),
  Object.freeze({ key: 'young', name: 'Jungvieh' }),
  Object.freeze({ key: 'calves', name: 'Kälber' }),
]);

/**
 * Angaben des Betriebs aus dem Assistenten (Einstellung „farmSetup“, wird abgeglichen). Archivierte Gruppen fallen weg.
 * @param {any} master
 * @returns {{station?:boolean, stationGroupIds:string[], stationFeedId?:string, pasture?:boolean, pastureGroupIds:string[], refusalAllowance?:number, stockLater?:true}}
 */
export function farmSetupOf(master) {
  const s = master.setting?.farmSetup;
  const known = (/** @type {any} */ ids) => (Array.isArray(ids) ? ids : []).filter((id) => master.feedGroup?.[id] && !master.feedGroup[id].archived);
  return {
    ...(typeof s?.station === 'boolean' ? { station: s.station } : {}),
    stationGroupIds: s?.station ? known(s.stationGroupIds) : [],
    ...(s?.stationFeedId && master.feed?.[s.stationFeedId] && !master.feed[s.stationFeedId].archived ? { stationFeedId: s.stationFeedId } : {}),
    ...(typeof s?.pasture === 'boolean' ? { pasture: s.pasture } : {}),
    pastureGroupIds: s?.pasture ? known(s.pastureGroupIds) : [],
    ...(Number.isFinite(s?.refusalAllowance) ? { refusalAllowance: s.refusalAllowance } : {}),
    // Hinweis „Lager eintragen“ ausgeblendet
    ...(s?.stockLater === true ? { stockLater: /** @type {true} */ (true) } : {}),
  };
}

/**
 * Kraftfutterstation und Weidegang einer Gruppe ändern (Formular der Gruppe). Ohne Änderung kommt die bisherige Einstellung zurück, damit ein
 * Betrieb ohne diese Angaben beim Speichern einer Gruppe keine bekommt.
 * @param {any} setting bisherige Einstellung „farmSetup“ @param {any} master @param {string} groupId @param {{station:boolean, pasture:boolean}} o
 */
export function withGroupTechnique(setting, master, groupId, { station, pasture }) {
  const now = farmSetupOf({ ...master, setting: { ...master.setting, farmSetup: setting } });
  const change = (/** @type {'station'|'pasture'} */ key, /** @type {string[]} */ ids, /** @type {boolean} */ on) => {
    if (ids.includes(groupId) === on) return {};
    const next = on ? [...ids, groupId] : ids.filter((id) => id !== groupId);
    return { [key]: next.length > 0, [`${key}GroupIds`]: next };
  };
  const changes = { ...change('station', now.stationGroupIds, station), ...change('pasture', now.pastureGroupIds, pasture) };
  return Object.keys(changes).length ? { ...(setting ?? {}), id: 'farmSetup', name: 'Einrichtung', ...changes } : setting;
}

/** @param {{refusalAllowance:number, scaleStepKg:number, station?:boolean, stationGroupIds?:string[], pasture?:boolean, pastureGroupIds?:string[]}} t @returns {string[]} */
export function validateFarmTechnique(t) {
  const problems = [];
  if (!(t.scaleStepKg > 0 && t.scaleStepKg <= 100)) problems.push('Bitte die Stufe der Waage wählen.');
  if (typeof t.station !== 'boolean') problems.push('Bitte angeben, ob es Kraftfutter an einer Station gibt.');
  else if (t.station && !t.stationGroupIds?.length) problems.push('Kraftfutterstation: Bitte mindestens eine Gruppe anhaken.');
  if (typeof t.pasture !== 'boolean') problems.push('Bitte angeben, ob eine Gruppe Weidegang hat.');
  else if (t.pasture && !t.pastureGroupIds?.length) problems.push('Weidegang: Bitte mindestens eine Gruppe anhaken.');
  if (!(Number.isFinite(t.refusalAllowance) && t.refusalAllowance >= 0 && t.refusalAllowance <= 0.5)) problems.push('Der Restfutter-Zuschlag muss zwischen 0 und 50 % liegen.');
  return problems;
}

/** Meldungen einer Zeile mit ihrem Namen davor @param {string} name @param {string[]} texts */
const named = (name, texts) => texts.map((t) => (name.trim() ? `${name.trim()}: ${t}` : t));

/**
 * Gruppen des Assistenten als Stammdaten. Schon angelegte (gleiche ID) werden geändert, ihre übrigen Angaben bleiben.
 * @param {{id:string, template?:string, name:string, animalCount:number}[]} rows @param {Record<string, any>} groups vorhandene Gruppen
 * @returns {{after:any[], problems:string[]}}
 */
export function setupGroups(rows, groups) {
  /** @type {any[]} */
  const after = [];
  const problems = rows.length ? [] : ['Bitte mindestens eine Gruppe wählen.'];
  let all = groups;
  for (const row of rows) {
    const t = /** @type {any} */ (GROUP_TEMPLATES.find((x) => x.key === row.template));
    const before = groups[row.id];
    const group = { ...(before ?? { ...(t?.lactating ? { lactating: true } : {}), ...(t?.dryPhase ? { dryPhase: t.dryPhase } : {}) }), id: row.id, name: (row.name ?? '').trim(), animalCount: row.animalCount };
    problems.push(...named(group.name, validateFeedGroup(group, all)));
    after.push(group);
    all = { ...all, [group.id]: group };
  }
  return { after, problems };
}

/**
 * Futtermittel des Assistenten als Stammdaten. Ein unverändert übernommener TS-Vorschlag gilt als geschätzt: `estimate` nennt dann die Herkunft.
 * Schon angelegte bekommen nur eine neue Schätzung, wenn sich ihr Vorschlag geändert hat.
 * @param {{id:string, name:string, feedType?:string, dmFraction:number, homeGrown?:boolean, suggested?:{dmFraction:number, source:'template'|'table'}}[]} rows
 * @param {Record<string, any>} feeds vorhandene Futtermittel
 * @returns {{after:{feed:any, estimate?:{dmFraction:number, reasonText:string}}[], problems:string[]}}
 */
export function setupFeeds(rows, feeds) {
  /** @type {{feed:any, estimate?:{dmFraction:number, reasonText:string}}[]} */
  const after = [];
  const problems = rows.length ? [] : ['Bitte mindestens ein Futtermittel wählen.'];
  let all = feeds;
  for (const row of rows) {
    const before = feeds[row.id];
    const known = MAIN_CATEGORIES.some((m) => m.feedType === row.feedType);
    const feed = { ...(before ?? { stockTracked: true, ...(known ? { categoryId: mainCategoryId(/** @type {string} */ (row.feedType)), feedType: row.feedType } : {}) }),
      id: row.id, name: (row.name ?? '').trim(), dmFraction: row.dmFraction, homeGrown: row.homeGrown ? true : undefined };
    problems.push(...named(feed.name, Number.isFinite(row.dmFraction) ? validateFeed(feed, all) : ['Bitte den TS-Gehalt eintragen, geschätzt reicht.']));
    const s = row.suggested;
    after.push({ feed, ...(s && sameDm(s.dmFraction, row.dmFraction) && !(before && sameDm(before.dmFraction, row.dmFraction)) ? { estimate: { dmFraction: row.dmFraction, reasonText: DM_SOURCE_TEXT[s.source] } } : {}) });
    all = { ...all, [feed.id]: feed };
  }
  return { after, problems };
}

/**
 * TS-Vorschläge nach dem Einlesen der Futterwerttabelle auffrischen. Von Hand geänderte Werte und eigene Futtermittel bleiben.
 * @template {{template?:string, dmFraction:number, suggested?:{dmFraction:number, source:'template'|'table'}}} T
 * @param {T[]} rows @param {FeedTableEntry[]} entries @returns {T[]}
 */
export const refreshDmSuggestions = (rows, entries) => rows.map((row) => {
  const t = FEED_TEMPLATES.find((x) => x.key === row.template);
  if (!t || !row.suggested || !sameDm(row.suggested.dmFraction, row.dmFraction)) return row;
  const suggested = suggestDm(t, entries);
  return { ...row, dmFraction: suggested.dmFraction, suggested };
});

/**
 * Tabelleneintrag je Futtermittel für die Einrichtung: gewählter, schon zugeordneter oder bester Treffer; ohne Treffer zuerst. Futter mit dem
 * Namen einer Vorlage wird wie beim TS-Vorschlag gesucht, damit beides aus demselben Eintrag kommt.
 * @param {{feeds:any[], entries:FeedTableEntry[], choices?:Record<string, string|null>, categoryOf?:(feed:any) => string}} o `choices`: gewählter Eintrag, null = ohne Nährstoffe
 * @returns {{feed:any, state:'open'|'none'|'kept'|'entry', entry?:FeedTableEntry}[]}
 */
export function setupNutrientRows({ feeds, entries, choices = {}, categoryOf = () => '' }) {
  const rows = feeds.map((feed) => {
    const choice = choices[feed.id];
    if (choice === null) return { feed, state: /** @type {'none'} */ ('none') };
    const chosen = choice && entries.find((e) => e.id === choice);
    if (!chosen && feed.nutrients) return { feed, state: /** @type {'kept'} */ ('kept') };
    const template = FEED_TEMPLATES.find((t) => t.name === feed.name);
    const entry = chosen || (template ? suggestFeedTableEntries(template, '', entries, 1) : suggestFeedTableEntries(feed, categoryOf(feed), entries, 1))[0];
    return entry ? { feed, state: /** @type {'entry'} */ ('entry'), entry } : { feed, state: /** @type {'open'} */ ('open') };
  });
  return [...rows.filter((r) => r.state === 'open'), ...rows.filter((r) => r.state !== 'open')];
}

/**
 * Zuordnungen als geänderte Futtermittel. Der TS-Gehalt folgt dem Eintrag nur, solange er ein Vorschlag ist (`estimated`).
 * @param {ReturnType<typeof setupNutrientRows>} rows @param {ReadonlySet<string>} estimated Futtermittel, deren TS-Gehalt noch vorgeschlagen ist
 * @returns {{feed:any, estimate?:{dmFraction:number, reasonText:string}}[]}
 */
export function setupNutrients(rows, estimated) {
  return rows.flatMap(({ feed, state, entry }) => {
    if (state === 'none') return feed.nutrients ? [{ feed: { ...feed, nutrients: undefined } }] : [];
    if (!entry) return [];
    const dm = entry.dmFraction;
    const follows = estimated.has(feed.id) && dm !== undefined && dm > 0 && dm <= 1 && !sameDm(dm, feed.dmFraction);
    if (feed.nutrients?.entryId === entry.id && !follows) return [];
    return [{ feed: { ...feed, nutrients: nutrientsFromEntry(entry), ...(follows ? { dmFraction: dm } : {}) }, ...(follows ? { estimate: { dmFraction: dm, reasonText: DM_SOURCE_TEXT.table } } : {}) }];
  });
}

/** Namen neuer Lagerorte je Art; Silos und Schläuche werden immer nummeriert */
const STORE_NAMES = /** @type {Record<string, string>} */ ({ bunker: 'Fahrsilo', heap: 'Freier Haufen', bag: 'Siloschlauch', tower: 'Hochsilo', bales: 'Ballenlager', hall: 'Halle', tank: 'Kraftfuttersilo', other: 'Lager' });
/** Hier liegen die Futtermittel nebeneinander: ein Ort für alle, entnommen wird einzeln */
const SHARED_KINDS = ['bales', 'hall'];
/** Hier können Futtermittel über- oder hintereinander liegen: nach der Entnahme fragen */
const LAYERED_KINDS = ['bunker', 'heap', 'bag', 'tower'];

/**
 * @typedef {{id:string, name:string, kind:string, saved?:boolean, withdrawal?:'together'|'sequential'|'separate', firstFeedId?:string}} SetupStore Lagerort im Entwurf
 * @typedef {{feedId:string, storeId:string, tonnes:number, count:number, kgPerBale:number}} SetupStockRow Zeile je Futtermittel: Tonnen FM, im Ballenlager Ballen × kg
 */

/** Neuer Lagerort mit freiem Namen („Fahrsilo 2“) @param {string} kind @param {SetupStore[]} stores @param {string} id @returns {SetupStore} */
export function newSetupStore(kind, stores, id) {
  const base = STORE_NAMES[kind] ?? STORE_NAMES.other;
  const taken = new Set(stores.map((s) => s.name.trim().toLowerCase()));
  const free = (/** @type {string} */ name) => !taken.has(name.toLowerCase());
  let name = base;
  for (let n = kind === 'bunker' || kind === 'bag' ? 1 : 2; name === base ? n === 1 || !free(name) : !free(name); n++) name = `${base} ${n}`;
  return { id, name, kind, ...(LAYERED_KINDS.includes(kind) ? {} : { withdrawal: /** @type {'separate'} */ ('separate') }) };
}

/**
 * Lagerzeilen der Einrichtung: je Futtermittel eine Zeile mit der üblichen Lagerart. Schon Eingetragenes (`previous`) bleibt; angelegte
 * Lagerorte werden zuerst genommen, Silos je Futtermittel eins, Halle und Ballenlager gemeinsam.
 * @param {{feeds:any[], storages:any[], usedStorageIds?:string[], previous?:{stores:SetupStore[], rows:SetupStockRow[]}, newId:() => string}} o `usedStorageIds`: Orte mit Bestand
 * @returns {{stores:SetupStore[], rows:SetupStockRow[]}}
 */
export function setupStockLines({ feeds, storages, usedStorageIds = [], previous, newId }) {
  const known = new Set(storages.map((s) => s.id));
  /** @type {SetupStore[]} */
  const stores = [...storages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, withdrawal: withdrawalMode(s), saved: true })), ...(previous?.stores ?? []).filter((s) => !s.saved && !known.has(s.id))];
  const ids = new Set(stores.map((s) => s.id));
  const before = (previous?.rows ?? []).filter((r) => ids.has(r.storeId));
  const taken = new Set([...usedStorageIds, ...before.map((r) => r.storeId)]);
  const rows = feeds.map((feed) => {
    const kept = before.find((r) => r.feedId === feed.id);
    if (kept) return kept;
    const kind = (FEED_TEMPLATES.find((t) => t.name === feed.name) ?? FEED_TEMPLATES.find((t) => t.feedType === feed.feedType))?.storageKind ?? 'hall';
    let store = stores.find((s) => s.kind === kind && (SHARED_KINDS.includes(kind) || !taken.has(s.id)));
    if (!store) { store = newSetupStore(kind, stores, newId()); stores.push(store); }
    taken.add(store.id);
    return { feedId: feed.id, storeId: store.id, tonnes: NaN, count: NaN, kgPerBale: NaN };
  });
  return { stores, rows };
}

/** Steht in der Zeile etwas? Es zählen nur die Felder, die zur Lagerart gehören @param {SetupStockRow} row @param {SetupStore|undefined} store */
const isFilled = (row, store) => (store?.kind === 'bales' ? !Number.isNaN(row.count) || !Number.isNaN(row.kgPerBale) : !Number.isNaN(row.tonnes));

/**
 * Lagerorte mit mehreren Futtermitteln übereinander oder hintereinander: Hier fragt die App, wie entnommen wird. Gezählt werden der Bestand und alle übergebenen Zeilen, auch ohne Menge.
 * @param {{stores:SetupStore[], rows:SetupStockRow[]}} lines @param {ReturnType<typeof import('./stock.js').computeStock>} stock
 * @returns {{storeId:string, feedIds:string[]}[]}
 */
export function setupMixedStores({ stores, rows }, stock) {
  return stores.filter((s) => LAYERED_KINDS.includes(s.kind)).flatMap((s) => {
    const added = rows.filter((r) => r.storeId === s.id).map((r) => r.feedId);
    const there = Object.values(stock.batches).filter((b) => b.storageId === s.id && !b.empty).map((b) => b.feedId);
    const feedIds = [...new Set([...there, ...added])];
    return added.length && feedIds.length > 1 ? [{ storeId: s.id, feedIds }] : [];
  });
}

/**
 * Lagerzeilen als Stammdaten und Einlagerungen, mit denselben Prüfungen wie in den einzelnen Formularen. Leere Zeilen und Orte ohne Menge
 * fallen weg. Die Einlagerungen stehen in der Reihenfolge, in der sie verbraucht werden (wichtig bei „nacheinander“).
 * @param {{stores:SetupStore[], rows:SetupStockRow[]}} lines
 * @param {{feeds:Record<string, any>, storages:Record<string, any>, stock:ReturnType<typeof import('./stock.js').computeStock>, today:string}} context
 * @returns {{storages:any[], batches:{feedId:string, storageId:string, fmKg:number, count?:number, balesWeighed?:boolean}[], problems:string[]}}
 */
export function setupStock({ stores, rows }, { feeds, storages, stock, today }) {
  const storeOf = (/** @type {SetupStockRow} */ r) => stores.find((s) => s.id === r.storeId);
  const filled = rows.filter((r) => isFilled(r, storeOf(r)));
  /** @type {string[]} */
  const problems = [];
  /** @type {any[]} */
  const after = [];
  let all = storages;
  for (const s of stores.filter((x) => filled.some((r) => r.storeId === x.id))) {
    const mixed = setupMixedStores({ stores: [s], rows: filled }, stock)[0];
    if (mixed && !s.withdrawal) problems.push(`${s.name.trim()}: Bitte angeben, wie die Futtermittel entnommen werden.`);
    if (mixed && s.withdrawal === 'sequential' && !(s.firstFeedId && mixed.feedIds.includes(s.firstFeedId)) && !Object.values(stock.batches).some((b) => b.storageId === s.id && !b.empty)) problems.push(`${s.name.trim()}: Bitte angeben, was zuerst verbraucht wird.`);
    const before = storages[s.id];
    const { mixed: _old, ...rest } = before ?? {};
    const storage = before ? { ...rest, withdrawal: s.withdrawal ?? withdrawalMode(before) } : { id: s.id, name: s.name.trim(), kind: s.kind, withdrawal: s.withdrawal ?? 'separate' };
    problems.push(...named(storage.name, validateStorage(storage, all)));
    all = { ...all, [s.id]: storage };
    if (!before || withdrawalMode(before) !== storage.withdrawal) after.push(storage);
  }
  const first = (/** @type {SetupStockRow} */ r) => (storeOf(r)?.firstFeedId === r.feedId ? 0 : 1);
  const batches = [...filled].sort((a, b) => first(a) - first(b)).map((r) => {
    const bales = storeOf(r)?.kind === 'bales';
    const batch = { feedId: r.feedId, storageId: r.storeId, fmKg: bales ? r.count * r.kgPerBale : Math.round(r.tonnes * 1e6) / 1000, ...(bales ? { count: r.count, balesWeighed: false } : {}) };
    const text = bales && !(Number.isInteger(r.count) && r.count >= 1 && r.kgPerBale > 0) ? ['Bitte die Zahl der Ballen und das Gewicht je Ballen eintragen, geschätzt reicht.']
      : batchProblems({ ...batch, date: today }, { feeds, storages: all, today }).map((p) => p.text);
    problems.push(...named(feeds[r.feedId]?.name ?? '', text));
    return batch;
  });
  return { storages: after, batches, problems };
}

/** Teile der Einrichtung in ihrer Reihenfolge */
export const SETUP_PARTS = /** @type {const} */ (['animals', 'technique', 'feeds', 'rations', 'stock']);

/**
 * Fortschritt der Einrichtung, abgeleitet aus den Daten. `active`: begonnen und noch ohne Ration, oder nur das Lager fehlt und der Hinweis
 * darauf ist nicht ausgeblendet. Betriebe, die nie durch die Einrichtung gegangen sind, bekommen ihn nicht.
 * @param {any} master @param {boolean} hasStock wurde schon etwas eingelagert? @returns {{done:Record<typeof SETUP_PARTS[number], boolean>, next:typeof SETUP_PARTS[number]|null, empty:boolean, active:boolean}}
 */
export function setupProgress(master, hasStock) {
  const some = (/** @type {string} */ entity) => activeEntities(master[entity] ?? {}).length > 0;
  const setup = farmSetupOf(master);
  const done = { animals: some('feedGroup'), technique: setup.station !== undefined && setup.pasture !== undefined && (!setup.station || setup.stationGroupIds.length > 0), feeds: some('feed'), rations: some('ration'), stock: hasStock };
  const empty = !Object.values(done).some(Boolean);
  const next = SETUP_PARTS.find((p) => !done[p]) ?? null;
  return { done, next, empty, active: !empty && (!done.rations || (next === 'stock' && !setup.stockLater)) };
}
