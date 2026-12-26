// Einrichtung eines neuen Betriebs: Gruppen und Futtermittel aus dem Einrichtungs-Assistenten prüfen und in Stammdaten übersetzen,
// Fortschritt aus den vorhandenen Daten ableiten. Es gelten dieselben Prüfungen wie in den einzelnen Formularen.

import { MAIN_CATEGORIES, mainCategoryId } from './feedcategories.js';
import { DM_SOURCE_TEXT } from './feedtemplates.js';
import { activeEntities, validateFeed, validateFeedGroup } from './masterdata.js';
import { sameDm } from './dm.js';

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
 * @returns {{station?:boolean, stationGroupIds:string[], stationFeedId?:string, pasture?:boolean, pastureGroupIds:string[], refusalAllowance?:number}}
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
  };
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
    after.push({ feed, ...(!before && s && sameDm(s.dmFraction, row.dmFraction) ? { estimate: { dmFraction: row.dmFraction, reasonText: DM_SOURCE_TEXT[s.source] } } : {}) });
    all = { ...all, [feed.id]: feed };
  }
  return { after, problems };
}

/** Schritte der Einrichtung in ihrer Reihenfolge */
export const SETUP_PARTS = /** @type {const} */ (['animals', 'technique', 'feeds', 'rations']);

/**
 * Fortschritt der Einrichtung, abgeleitet aus den Stammdaten. `active`: begonnen, aber noch ohne Ration.
 * @param {any} master @returns {{done:Record<typeof SETUP_PARTS[number], boolean>, next:typeof SETUP_PARTS[number]|null, empty:boolean, active:boolean}}
 */
export function setupProgress(master) {
  const some = (/** @type {string} */ entity) => activeEntities(master[entity] ?? {}).length > 0;
  const setup = farmSetupOf(master);
  const done = { animals: some('feedGroup'), technique: setup.station !== undefined && setup.pasture !== undefined && (!setup.station || setup.stationGroupIds.length > 0), feeds: some('feed'), rations: some('ration') };
  const empty = !Object.values(done).some(Boolean);
  return { done, next: SETUP_PARTS.find((p) => !done[p]) ?? null, empty, active: !empty && !done.rations };
}
