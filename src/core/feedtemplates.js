// Futtervorlagen für die Einrichtung: übliche Futtermittel mit Kategorie, TS-Grundwert und Lagerart. Die Grundwerte sind Angaben des
// Nutzers (26.12.2026), keine Tabellenwerte. Ist eine Futterwerttabelle eingelesen, kommt der TS-Vorschlag aus ihrem besten Treffer.

import { MAIN_CATEGORIES, mainCategoryId } from './feedcategories.js';
import { suggestFeedTableEntries } from './feedtable.js';

/**
 * @typedef {Object} FeedTemplate
 * @property {string} key @property {string} name @property {string} feedType Hauptkategorie
 * @property {number} dmFraction TS-Grundwert
 * @property {'bunker'|'bag'|'bales'|'hall'|'tank'} storageKind übliche Lagerart
 * @property {true} [homeGrown] meist selbst erzeugt @property {true} [station] Kraftfutter an der Station (Melkroboter, Transponder)
 */

/** @type {readonly Readonly<FeedTemplate>[]} */
export const FEED_TEMPLATES = Object.freeze([
  ...[1, 2, 3, 4].map((n) => /** @type {FeedTemplate} */ ({ key: `grassSilage${n}`, name: `Grassilage ${n}. Schnitt`, feedType: 'grass', dmFraction: 0.35, storageKind: 'bunker', homeGrown: true })),
  { key: 'freshGrass', name: 'Grünfutter', feedType: 'grass', dmFraction: 0.18, storageKind: 'hall', homeGrown: true },
  { key: 'maizeSilage', name: 'Maissilage', feedType: 'maize', dmFraction: 0.3, storageKind: 'bunker', homeGrown: true },
  { key: 'beetPulp', name: 'Pressschnitzel', feedType: 'maize', dmFraction: 0.22, storageKind: 'bag' },
  { key: 'hay', name: 'Heu', feedType: 'straw', dmFraction: 0.86, storageKind: 'bales', homeGrown: true },
  { key: 'straw', name: 'Stroh', feedType: 'straw', dmFraction: 0.86, storageKind: 'bales' },
  { key: 'stationFeed', name: 'Milchleistungsfutter', feedType: 'energy', dmFraction: 0.88, storageKind: 'tank', station: true },
  { key: 'balancer', name: 'Ausgleichsfutter', feedType: 'energy', dmFraction: 0.88, storageKind: 'hall' },
  { key: 'grain', name: 'Getreideschrot', feedType: 'energy', dmFraction: 0.88, storageKind: 'hall' },
  { key: 'rapeseedMeal', name: 'Rapsschrot', feedType: 'protein', dmFraction: 0.88, storageKind: 'hall' },
  { key: 'soybeanMeal', name: 'Sojaschrot', feedType: 'protein', dmFraction: 0.88, storageKind: 'hall' },
  { key: 'mineral', name: 'Mineralfutter', feedType: 'mineral', dmFraction: 0.95, storageKind: 'hall' },
].map((t) => Object.freeze(/** @type {FeedTemplate} */ (t))));

/** Vorlagen je Hauptkategorie, in deren Reihenfolge; Stationsfutter nur, wenn der Betrieb eine Station hat @param {{station?:boolean}} [o] */
export const templatesByCategory = (o = {}) => MAIN_CATEGORIES
  .map((m) => ({ feedType: m.feedType, name: m.name, templates: FEED_TEMPLATES.filter((t) => t.feedType === m.feedType && (!t.station || o.station)) }))
  .filter((x) => x.templates.length);

/** Herkunft eines vorgeschlagenen TS-Gehalts, steht als Grund an der Schätzung */
export const DM_SOURCE_TEXT = Object.freeze({ template: 'Grundwert', table: 'DLG-Tabelle' });

/**
 * TS-Vorschlag für eine Vorlage: bester Treffer der Futterwerttabelle, sonst der Grundwert.
 * @param {FeedTemplate} template @param {import('./feedtable.js').FeedTableEntry[]} [entries]
 * @returns {{dmFraction:number, source:'template'|'table', entryId?:string}}
 */
export function suggestDm(template, entries = []) {
  // Ohne Kategorienamen: „Maissilage, Pressschnitzel“ würde bei Pressschnitzeln auch Maissilage treffen
  const best = suggestFeedTableEntries(template, '', entries, 1)[0];
  return best?.dmFraction !== undefined && best.dmFraction > 0 && best.dmFraction <= 1
    ? { dmFraction: best.dmFraction, source: 'table', entryId: best.id } : { dmFraction: template.dmFraction, source: 'template' };
}

/** Kategorie einer Vorlage @param {{feedType:string}} t */
export const templateCategoryId = (t) => mainCategoryId(t.feedType);
