import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryFeedType, categorySuggestions, feedsInCategory, feedTypeForCategory, itemFeedType, MAIN_CATEGORIES, mainCategories, mainCategoryId, masterDataChange, ownCategoryPath, projectMasterData, sortedCategories, suggestedPastureFactors, validateFeed, validateFeedCategory } from '../src/core/index.js';

let n = 0;
const change = (entity, before, after) => /** @type {any} */ ({ id: String(++n).padStart(4, '0'), type: 'masterdata.changed', recordedAt: String(n).padStart(4, '0'), payload: masterDataChange({ entity, before, after }) });
const project = (...list) => projectMasterData(list.map(([entity, obj]) => change(entity, undefined, obj)));
const feed = (id, extra = {}) => ['feed', { id, name: id, dmFraction: 0.35, ...extra }];
const category = (id, name, parentId) => ['feedCategory', { id, name, parentId }];
const TODAY = '2026-12-25';

test('Hauptkategorien sind immer da, in fester Reihenfolge und nicht änderbar', () => {
  const data = project(category('main-grass', 'Umbenannt'), category('b', 'Ballen', 'main-grass'), category('a', 'Alt'));
  assert.equal(data.feedCategory['main-grass'].name, 'Grassilage, Grünfutter');
  assert.deepEqual(sortedCategories(data.feedCategory).map((r) => r.category.id), ['main-grass', 'b', 'main-maize', 'main-straw', 'main-protein', 'main-energy', 'main-mineral', 'main-other', 'a']);
  assert.match(validateFeedCategory({ id: 'main-grass', name: 'X' }, data.feedCategory).join(), /fest/);
  assert.equal(MAIN_CATEGORIES.length, 7);
});

test('Eigene Kategorien brauchen eine Hauptkategorie, auch über eine andere Unterkategorie', () => {
  const { feedCategory } = project(category('b', 'Ballen', 'main-grass'), category('grund', 'Grundfutter'));
  assert.deepEqual(validateFeedCategory({ id: 'x', name: 'Rund', parentId: 'main-grass' }, feedCategory), []);
  assert.deepEqual(validateFeedCategory({ id: 'x', name: 'Rund', parentId: 'b' }, feedCategory), []);
  assert.match(validateFeedCategory({ id: 'x', name: 'Rund' }, feedCategory).join(), /Hauptkategorie wählen/);
  assert.match(validateFeedCategory({ id: 'x', name: 'Rund', parentId: 'grund' }, feedCategory).join(), /Hauptkategorie wählen/);
});

test('Futterart folgt der Hauptkategorie und wirkt so auf die Weide', () => {
  const data = project(category('b', 'Ballen', 'main-grass'), category('grund', 'Grundfutter'),
    feed('unter', { categoryId: 'b' }), feed('direkt', { categoryId: 'main-mineral' }), feed('anders', { categoryId: 'b', feedType: 'maize' }),
    feed('alt', { categoryId: 'grund', feedType: 'grass' }), feed('ohne'));
  assert.equal(data.feed.unter.feedType, 'grass');
  assert.equal(data.feed.direkt.feedType, 'mineral');
  assert.equal(data.feed.anders.feedType, 'grass', 'Kategorie geht vor');
  assert.equal(data.feed.alt.feedType, 'grass', 'nicht zugeordnete Kategorie: bisherige Futterart bleibt');
  assert.equal(data.feed.ohne.feedType, undefined);
  assert.equal(itemFeedType({ kind: 'category', feeds: [{ feedId: 'unter' }, { feedId: 'alt' }] }, data.feed), 'grass');
});

test('Älterer Stand nur mit Futterart gehört direkt zur Hauptkategorie; die Unterkategorien zählen mit', () => {
  const data = project(category('b', 'Ballen', 'main-grass'), feed('nurart', { feedType: 'grass' }), feed('unter', { categoryId: 'b' }), feed('mais', { feedType: 'maize' }));
  assert.equal(data.feed.nurart.categoryId, 'main-grass');
  assert.deepEqual(feedsInCategory('main-grass', data.feed, data.feedCategory).map((f) => f.id), ['nurart', 'unter']);
});

test('Speichern: Kategorie wechseln oder entfernen gilt auch nach abgeleiteter Zuordnung', () => {
  const first = change('feed', undefined, { id: 'f', name: 'F', dmFraction: 0.3, feedType: 'grass' });
  const before = projectMasterData([first]).feed.f;
  const cats = mainCategories();
  const save = (categoryId) => projectMasterData([first, change('feed', before, { ...before, categoryId, feedType: feedTypeForCategory(categoryId, before.feedType, cats) })]).feed.f;
  assert.deepEqual([save('main-maize').categoryId, save('main-maize').feedType], ['main-maize', 'maize']);
  assert.deepEqual([save(undefined).categoryId, save(undefined).feedType], [undefined, undefined]);
  assert.equal(masterDataChange({ entity: 'feed', before, after: { ...before, feedType: feedTypeForCategory('main-grass', 'grass', cats) } }), null, 'ohne Änderung kein Ereignis');
  assert.equal(feedTypeForCategory('grund', 'grass', { ...cats, grund: { id: 'grund', name: 'Grundfutter' } }), 'grass');
});

test('Sonstiges: gültige Hauptkategorie, bei der Weide Vorschlag 0 und nicht als fehlend gemeldet', () => {
  const { feed } = project(['feed', { id: 'lock', name: 'Lockfutter', dmFraction: 0.88, categoryId: 'main-other' }]);
  assert.deepEqual(validateFeed(feed.lock, feed), []);
  const ration = { items: [{ kind: 'feed', id: 'i', feedId: 'lock', amount: { value: 1, basis: 'dm', per: 'animal' } }] };
  assert.deepEqual(suggestedPastureFactors(ration, feed), { factors: { i: 0 }, unknown: [] });
});

test('Pfad ohne Hauptkategorie', () => {
  const { feedCategory } = project(category('b', 'Ballen', 'main-straw'), category('r', 'Rund', 'b'));
  assert.equal(ownCategoryPath('r', feedCategory), 'Ballen › Rund');
  assert.equal(ownCategoryPath('main-straw', feedCategory), '');
  assert.equal(ownCategoryPath(undefined, feedCategory), '');
  assert.equal(categoryFeedType('r', feedCategory), 'straw');
});

const short = (master) => Object.fromEntries(categorySuggestions(master, TODAY).map((s) => [s.category.id, s.feedType ?? s.action]));
const old = [category('grund', 'Grundfutter'), category('gs', 'Grassilage', 'grund'), category('ms', 'Maissilage', 'grund'), category('b', 'Ballen', 'main-grass')];

test('Vorschlag: nach Futterart der Futtermittel, sonst nach Name; Sammelkategorie entfällt', () => {
  assert.deepEqual(short(project(...old, category('k', 'Zukauf'), feed('s5', { categoryId: 'gs', feedType: 'grass' }), feed('k1', { categoryId: 'k', feedType: 'protein' }))),
    { grund: 'drop', gs: 'grass', ms: 'maize', k: 'protein' });
});

test('Vorschlag: gemischte oder unklare Kategorien bleiben offen, die Sammelkategorie dann auch', () => {
  assert.deepEqual(short(project(...old, category('x', 'Reste', 'grund'), feed('a', { categoryId: 'gs', feedType: 'grass' }), feed('b', { categoryId: 'gs', feedType: 'maize' }))),
    { grund: 'none', gs: 'none', ms: 'maize', x: 'none' });
});

test('Vorschlag: Nutzt eine laufende Ration die Sammelkategorie, bleibt sie samt Unterkategorien stehen', () => {
  const ration = (validTo) => ['ration', { id: 'r', name: 'R', groupId: 'g', mode: 'bales', validFrom: '2026-01-01', validTo, items: [], baleFeeds: [{ categoryId: 'grund' }] }];
  assert.deepEqual(short(project(...old, ration())), { grund: 'none' });
  assert.deepEqual(short(project(...old, ration('2026-02-01'))), { grund: 'drop', gs: 'grass', ms: 'maize' });
});

test('Vorschläge übernehmen: danach ist nichts mehr offen', () => {
  const events = old.map(([entity, obj]) => change(entity, undefined, obj));
  for (const { category: c, action, feedType } of categorySuggestions(projectMasterData(events), TODAY)) {
    events.push(change('feedCategory', c, action === 'drop' ? { ...c, archived: true } : { ...c, parentId: mainCategoryId(feedType ?? '') }));
  }
  const data = projectMasterData(events);
  assert.deepEqual(categorySuggestions(data, TODAY), []);
  assert.equal(data.feedCategory.gs.parentId, 'main-grass');
});
