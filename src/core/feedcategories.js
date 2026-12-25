// Feste Hauptkategorien der Futtermittel (zugleich die Futterart für die Wirkung der Weide). Darunter legt der Betrieb eigene
// Unterkategorien an. Kategorien aus älteren Ständen ohne Hauptkategorie gelten weiter, bis sie zugeordnet sind.

import { rationStatus } from './masterdata.js';

/** @typedef {import('./types.js').FeedCategory & {archived?:boolean}} Category */

/** Hauptkategorien in der Reihenfolge der Anzeige */
export const MAIN_CATEGORIES = /** @type {const} */ ([
  { feedType: 'grass', name: 'Grassilage, Grünfutter' },
  { feedType: 'maize', name: 'Maissilage, Pressschnitzel' },
  { feedType: 'straw', name: 'Heu, Stroh' },
  { feedType: 'protein', name: 'Eiweißkraftfutter' },
  { feedType: 'energy', name: 'Energie- oder Ausgleichskraftfutter' },
  { feedType: 'mineral', name: 'Mineralfutter, Zusatz' },
  { feedType: 'other', name: 'Sonstiges' },
]);

/** Kennung der Hauptkategorie einer Futterart @param {string} feedType */
export const mainCategoryId = (feedType) => `main-${feedType}`;

const MAIN_BY_ID = new Map(MAIN_CATEGORIES.map((m, order) => [mainCategoryId(m.feedType), { ...m, order }]));

/** @param {string|undefined} id */
export const isMainCategory = (id) => MAIN_BY_ID.has(id ?? '');

/** Die Hauptkategorien als Stammdaten, nach ID @returns {Record<string, Category>} */
export const mainCategories = () => Object.fromEntries(MAIN_CATEGORIES.map((m) => [mainCategoryId(m.feedType), { id: mainCategoryId(m.feedType), name: m.name }]));

/** Kategorie und alle übergeordneten, von unten nach oben @param {string|undefined} id @param {Record<string, Category>} categories */
function chain(id, categories) {
  const out = [];
  for (let c = id; c && categories[c] && out.length < 50; c = categories[c].parentId) out.push(c);
  return out;
}

/** Futterart einer Kategorie laut Hauptkategorie, undefined ohne Hauptkategorie @param {string|undefined} categoryId @param {Record<string, Category>} categories @returns {string|undefined} */
export const categoryFeedType = (categoryId, categories) => MAIN_BY_ID.get(chain(categoryId, categories).at(-1) ?? '')?.feedType;

/**
 * Ergänzt die berechneten Stammdaten um die Hauptkategorien und gleicht Kategorie und Futterart am Futtermittel ab: Die Futterart folgt der
 * Hauptkategorie; nur mit Futterart (älterer Stand) gehört es direkt zur passenden Hauptkategorie. Ändert `data`.
 * @template {{feed:Record<string, any>, feedCategory:Record<string, any>}} T
 * @param {T} data @returns {T}
 */
export function addMainCategories(data) {
  Object.assign(data.feedCategory, mainCategories());
  for (const feed of Object.values(data.feed)) {
    if (feed.feedType && !feed.categoryId && isMainCategory(mainCategoryId(feed.feedType))) feed.categoryId = mainCategoryId(feed.feedType);
    const type = categoryFeedType(feed.categoryId, data.feedCategory);
    if (type) feed.feedType = type;
  }
  return data;
}

/**
 * Futterart beim Speichern eines Futtermittels: laut Hauptkategorie; bei einer noch nicht zugeordneten Kategorie bleibt die bisherige.
 * @param {string|undefined} categoryId @param {string|undefined} previous @param {Record<string, Category>} categories
 */
export const feedTypeForCategory = (categoryId, previous, categories) => categoryFeedType(categoryId, categories) ?? (categoryId ? previous : undefined);

/** Pfad ohne die Hauptkategorie, leer für die Hauptkategorie selbst @param {string|undefined} categoryId @param {Record<string, Category>} categories */
export const ownCategoryPath = (categoryId, categories) => chain(categoryId, categories).filter((id) => !isMainCategory(id)).reverse().map((id) => categories[id].name).join(' › ');

/**
 * Nicht archivierte Kategorien in der Reihenfolge der Anzeige: je Hauptkategorie ihre Unterkategorien nach Name, am Ende die ohne Hauptkategorie.
 * @param {Record<string, Category>} categories
 * @returns {{category:Category, mainId?:string, depth:number, path:string}[]} depth 0 = oberste Ebene
 */
export function sortedCategories(categories) {
  return Object.values(categories).filter((c) => !c.archived).map((category) => {
    const ids = chain(category.id, categories);
    const root = /** @type {string} */ (ids.at(-1));
    return { category, depth: ids.length - 1, path: [...ids].reverse().map((id) => categories[id].name).join(' › '), ...(isMainCategory(root) ? { mainId: root } : {}) };
  }).sort((a, b) => (MAIN_BY_ID.get(a.mainId ?? '')?.order ?? 99) - (MAIN_BY_ID.get(b.mainId ?? '')?.order ?? 99) || a.path.localeCompare(b.path, 'de'));
}

/** Übliche Namen von Kategorien, nur für den Vorschlag */
const NAME_HINTS = /** @type {[string, RegExp][]} */ ([['grass', /gras|grün|schnitt|luzerne|klee/], ['maize', /maissil|schnitzel|^mais$/], ['straw', /\bheu\b|stroh/], ['protein', /eiwei|raps|soja/],
  ['energy', /energie|ausgleich|getreide/], ['mineral', /mineral|salz|zusatz/], ['other', /sonstig|lockfutter|austauscher/]]);

/** @param {string} name */
function typeFromName(name) {
  const hits = NAME_HINTS.filter(([, re]) => re.test(name.toLocaleLowerCase('de')));
  return hits.length === 1 ? hits[0][0] : undefined;
}

/**
 * Kategorien ohne Hauptkategorie mit einem Vorschlag, wohin sie gehören: nach der Futterart ihrer Futtermittel, sonst nach dem Namen.
 * Eine reine Sammelkategorie (z. B. Grundfutter) entfällt, wenn alle Unterkategorien zugeordnet werden können. Nutzt eine laufende oder
 * künftige Ration sie, bleibt sie samt Unterkategorien stehen, weil sich sonst die Ration ändern würde.
 * @param {import('./masterdata.js').MasterData} master @param {string} today ISO-Datum
 * @returns {{category:Category, action:'assign'|'drop'|'none', feedType?:string}[]}
 */
export function categorySuggestions(master, today) {
  const all = Object.values(master.feedCategory).filter((c) => !c.archived);
  const open = all.filter((c) => !categoryFeedType(c.id, master.feedCategory));
  const feeds = Object.values(master.feed).filter((f) => !f.archived);
  const used = new Set(Object.values(master.ration).filter((r) => ['active', 'future'].includes(rationStatus(master.ration, r, today)))
    .flatMap((/** @type {any} */ r) => [...(r.items ?? []), ...(r.pastureEffect?.full?.items ?? []), ...(r.baleFeeds ?? [])]).map((/** @type {any} */ x) => x.categoryId).filter(Boolean));
  /** @type {ReturnType<typeof categorySuggestions>} */
  const out = [];
  const visit = (/** @type {Category} */ category) => {
    const own = feeds.filter((f) => f.categoryId === category.id);
    const children = open.filter((c) => c.parentId === category.id);
    if (children.length && !own.length) {
      const entry = /** @type {typeof out[number]} */ ({ category, action: 'none' });
      out.push(entry);
      if (used.has(category.id)) return false;
      const done = children.map(visit).every(Boolean);
      if (done) entry.action = 'drop';
      return done;
    }
    const types = new Set(own.map((f) => f.feedType).filter(Boolean));
    const feedType = children.length || types.size > 1 ? undefined : [...types][0] ?? typeFromName(category.name);
    out.push(feedType ? { category, action: 'assign', feedType } : { category, action: 'none' });
    return !!feedType;
  };
  open.filter((c) => !open.some((p) => p.id === c.parentId)).sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach(visit);
  return out;
}
