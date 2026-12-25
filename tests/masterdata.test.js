import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent,
  EVENT_TYPES,
  diffFields,
  masterDataChange,
  projectMasterData,
  validateFeed,
  validateFeedGroup,
  activeEntities,
} from '../src/core/index.js';

let n = 0;
const nextId = () => `0190a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
/** Zeitpunkte in aufsteigender Reihenfolge */
const t = (minute) => `2026-11-28T10:${String(minute).padStart(2, '0')}:00.000Z`;

/** Hilfsfunktion: Änderung als fertiges Ereignis */
function change(entity, before, after, minute, deviceId = 'dev-a') {
  const payload = masterDataChange({ entity, before, after });
  assert.ok(payload, 'Änderung erwartet');
  return makeEvent({ id: nextId(), type: EVENT_TYPES.masterDataChanged, deviceId, occurredAt: t(minute), recordedAt: t(minute), payload });
}

test('diffFields liefert nur geänderte Felder mit altem und neuem Wert', () => {
  assert.deepEqual(diffFields(undefined, { id: 'f1', name: 'Gras', dmFraction: 0.3 }), [
    { field: 'dmFraction', from: undefined, to: 0.3 },
    { field: 'name', from: undefined, to: 'Gras' },
  ]);
  assert.deepEqual(diffFields({ id: 'f1', name: 'Gras', dmFraction: 0.3 }, { id: 'f1', name: 'Gras', dmFraction: 0.32 }), [
    { field: 'dmFraction', from: 0.3, to: 0.32 },
  ]);
  // Verschachtelte Werte werden als Ganzes verglichen, Schlüsselreihenfolge ist egal
  assert.deepEqual(diffFields({ id: 'r', items: [{ a: 1, b: 2 }] }, { id: 'r', items: [{ b: 2, a: 1 }] }), []);
  // Entfernte Felder werden als Änderung auf undefined geführt
  assert.deepEqual(diffFields({ id: 'f1', name: 'Gras', categoryId: 'k' }, { id: 'f1', name: 'Gras' }), [
    { field: 'categoryId', from: 'k', to: undefined },
  ]);
});

test('masterDataChange: keine Änderung ergibt null, die ID darf sich nicht ändern', () => {
  const feed = { id: 'f1', name: 'Gras', dmFraction: 0.3 };
  assert.equal(masterDataChange({ entity: 'feed', before: feed, after: { ...feed } }), null);
  assert.throws(() => masterDataChange({ entity: 'feed', before: feed, after: { ...feed, id: 'f2' } }), /ID/);
  assert.throws(() => masterDataChange({ entity: 'kuh', after: feed }), /Stammdaten-Art/);
  assert.throws(() => masterDataChange({ entity: 'feed', after: { name: 'ohne ID' } }), /ID/);
});

test('Das Ereignis übersteht JSON (Sicherung) ohne Verlust, auch mit entfernten Feldern', () => {
  const e = change('feed', { id: 'f1', name: 'Gras', categoryId: 'k' }, { id: 'f1', name: 'Gras' }, 1);
  const back = JSON.parse(JSON.stringify(e));
  const data = projectMasterData([change('feed', undefined, { id: 'f1', name: 'Gras', categoryId: 'k' }, 0), back]);
  assert.deepEqual(data.feed.f1, { id: 'f1', name: 'Gras' });
});

test('projectMasterData baut den aktuellen Stand aus Ereignissen', () => {
  const v1 = { id: 'f1', name: 'Gras 2. Schnitt', dmFraction: 0.3 };
  const v2 = { ...v1, dmFraction: 0.285 };
  const group = { id: 'g1', name: 'Laktierende', animalCount: 60 };
  const events = [change('feed', undefined, v1, 1), change('feedGroup', undefined, group, 2), change('feed', v1, v2, 3)];
  const data = projectMasterData(events);
  assert.deepEqual(data.feed.f1, v2);
  assert.deepEqual(data.feedGroup.g1, group);
  assert.deepEqual(data.ration, {});
  assert.deepEqual(Object.keys(data.feedCategory).filter((id) => !id.startsWith('main-')), [], 'nur die festen Hauptkategorien');
});

test('projectMasterData: Reihenfolge der Ereignisse im Speicher spielt keine Rolle, maßgeblich ist recordedAt', () => {
  const v1 = { id: 'f1', name: 'Gras', dmFraction: 0.3 };
  const a = change('feed', undefined, v1, 1);
  const b = change('feed', v1, { ...v1, dmFraction: 0.35 }, 5, 'dev-a');
  const c = change('feed', v1, { ...v1, dmFraction: 0.32 }, 4, 'dev-b');
  for (const order of [[a, b, c], [c, b, a], [b, a, c]]) {
    assert.equal(projectMasterData(order).feed.f1.dmFraction, 0.35);
  }
});

test('projectMasterData: Änderungen verschiedener Felder auf zwei Geräten bleiben beide erhalten', () => {
  const v1 = { id: 'f1', name: 'Gras', dmFraction: 0.3 };
  const base = change('feed', undefined, v1, 1);
  const onA = change('feed', v1, { ...v1, name: 'Gras 2. Schnitt' }, 2, 'dev-a');
  const onB = change('feed', v1, { ...v1, dmFraction: 0.285 }, 3, 'dev-b');
  assert.deepEqual(projectMasterData([base, onA, onB]).feed.f1, { id: 'f1', name: 'Gras 2. Schnitt', dmFraction: 0.285 });
});

test('projectMasterData ignoriert andere Ereignistypen und gibt neue Objekte zurück', () => {
  const v1 = { id: 'f1', name: 'Gras', dmFraction: 0.3 };
  const events = [change('feed', undefined, v1, 1), { id: 'x', type: 'feeding.completed', payload: {}, recordedAt: t(2) }];
  const data = projectMasterData(/** @type {any} */ (events));
  data.feed.f1.name = 'verändert';
  assert.equal(projectMasterData(/** @type {any} */ (events)).feed.f1.name, 'Gras');
});

test('activeEntities blendet archivierte aus und sortiert nach Name', () => {
  const list = activeEntities({
    a: { id: 'a', name: 'Pressschnitzel' },
    b: { id: 'b', name: 'Ausgleichsfutter' },
    c: { id: 'c', name: 'Altes Heu', archived: true },
  });
  assert.deepEqual(list.map((x) => x.id), ['b', 'a']);
  assert.deepEqual(activeEntities({ c: { id: 'c', name: 'Altes Heu', archived: true } }, { includeArchived: true }).map((x) => x.id), ['c']);
});

test('validateFeed prüft Name, TS-Gehalt und doppelte Namen', () => {
  const others = { f2: { id: 'f2', name: 'Pressschnitzel', dmFraction: 0.22 } };
  assert.deepEqual(validateFeed({ id: 'f1', name: 'Gras', dmFraction: 0.285 }, others), []);
  assert.match(validateFeed({ id: 'f1', name: '  ', dmFraction: 0.3 }, others).join(), /Name/);
  assert.match(validateFeed({ id: 'f1', name: 'Gras', dmFraction: 0 }, others).join(), /TS-Gehalt/);
  assert.match(validateFeed({ id: 'f1', name: 'Gras', dmFraction: 1.2 }, others).join(), /TS-Gehalt/);
  assert.match(validateFeed({ id: 'f1', name: 'Gras', dmFraction: NaN }, others).join(), /TS-Gehalt/);
  assert.match(validateFeed({ id: 'f1', name: ' pressschnitzel ', dmFraction: 0.22 }, others).join(), /gibt es schon/);
  // dasselbe Futtermittel darf seinen Namen behalten, archivierte zählen nicht
  assert.deepEqual(validateFeed({ id: 'f2', name: 'Pressschnitzel', dmFraction: 0.23 }, others), []);
  assert.deepEqual(validateFeed({ id: 'f1', name: 'Pressschnitzel', dmFraction: 0.22 }, { f2: { ...others.f2, archived: true } }), []);
  // Verbrauch ohne Futteraufnahme: Ballen oder Menge, Startschätzung > 0, nur mit Lagerführung
  assert.deepEqual(validateFeed({ id: 'f1', name: 'Heu', dmFraction: 0.86, consumption: { input: 'bales' } }, others), []);
  assert.deepEqual(validateFeed({ id: 'f1', name: 'Lockfutter', dmFraction: 0.88, consumption: { input: 'amount', perDayFmKg: 12 } }, others), []);
  assert.match(validateFeed({ id: 'f1', name: 'Heu', dmFraction: 0.86, consumption: { input: 'x' } }, others).join(), /Ballen oder Menge/);
  assert.match(validateFeed({ id: 'f1', name: 'Heu', dmFraction: 0.86, consumption: { input: 'amount', perDayFmKg: 0 } }, others).join(), /Startschätzung/);
  assert.match(validateFeed({ id: 'f1', name: 'Heu', dmFraction: 0.86, stockTracked: false, consumption: { input: 'bales' } }, others).join(), /Lagerführung/);
});

test('validateFeedGroup prüft Name und Tierzahl', () => {
  assert.deepEqual(validateFeedGroup({ id: 'g1', name: 'Laktierende', animalCount: 60 }, {}), []);
  assert.match(validateFeedGroup({ id: 'g1', name: '', animalCount: 60 }, {}).join(), /Name/);
  assert.match(validateFeedGroup({ id: 'g1', name: 'Trocken', animalCount: 0 }, {}).join(), /Tierzahl/);
  assert.match(validateFeedGroup({ id: 'g1', name: 'Trocken', animalCount: 2.5 }, {}).join(), /Tierzahl/);
  assert.match(validateFeedGroup({ id: 'g1', name: 'Trocken', animalCount: 8 }, { g2: { id: 'g2', name: 'trocken', animalCount: 9 } }).join(), /gibt es schon/);
});

test('activeRation: gültige Ration einer Gruppe zum Datum', async () => {
  const { activeRation } = await import('../src/core/index.js');
  const r = (id, groupId, validFrom, extra = {}) => ({ id, groupId, name: id, validFrom, refusalAllowance: 0.06, items: [], sequence: { free: false, timing: false, steps: [] }, ...extra });
  const rations = {
    alt: r('alt', 'g1', '2026-08-01'),
    neu: r('neu', 'g1', '2026-11-01'),
    zukunft: r('zukunft', 'g1', '2026-12-01'),
    andere: r('andere', 'g2', '2026-01-01'),
    archiviert: r('archiviert', 'g1', '2026-11-15', { archived: true }),
  };
  assert.equal(activeRation(rations, 'g1', '2026-11-28')?.id, 'neu');
  assert.equal(activeRation(rations, 'g1', '2026-12-01')?.id, 'zukunft');
  assert.equal(activeRation(rations, 'g1', '2026-10-31')?.id, 'alt');
  assert.equal(activeRation(rations, 'g1', '2026-07-31'), undefined);
  assert.equal(activeRation(rations, 'g3', '2026-11-28'), undefined);
  // Ein Enddatum gilt einschließlich
  const ended = { e: r('e', 'g4', '2026-11-01', { validTo: '2026-11-27' }) };
  assert.equal(activeRation(ended, 'g4', '2026-11-27')?.id, 'e');
  assert.equal(activeRation(ended, 'g4', '2026-11-28'), undefined);
});

test('rationsUsingFeed findet aktive Rationen, die ein Futtermittel direkt oder in einer Kategorie nutzen', async () => {
  const { rationsUsingFeed } = await import('../src/core/index.js');
  const base = { refusalAllowance: 0, validFrom: '2026-01-01', sequence: { free: false, timing: false, steps: [] } };
  const amount = { value: 1, basis: 'dm', per: 'animal' };
  const rations = {
    a: { ...base, id: 'a', groupId: 'g', name: 'Laktierende', items: [{ kind: 'feed', id: 'i1', feedId: 'gras' }] },
    b: { ...base, id: 'b', groupId: 'g', name: 'Rinder', items: [{ kind: 'category', id: 'i1', categoryId: 'k', target: amount, feeds: [{ feedId: 'ballen' }, { feedId: 'gras' }] }] },
    c: { ...base, id: 'c', groupId: 'g', name: 'Alt', archived: true, items: [{ kind: 'feed', id: 'i1', feedId: 'gras' }] },
  };
  assert.deepEqual(rationsUsingFeed(/** @type {any} */ (rations), 'gras').map((r) => r.id), ['a', 'b']);
  assert.deepEqual(rationsUsingFeed(/** @type {any} */ (rations), 'ballen').map((r) => r.id), ['b']);
  assert.deepEqual(rationsUsingFeed(/** @type {any} */ (rations), 'stroh'), []);
});

test('rationStatus: aktiv, künftig, abgelöst, archiviert', async () => {
  const { rationStatus } = await import('../src/core/index.js');
  const r = (id, validFrom, extra = {}) => ({ id, groupId: 'g1', name: id, validFrom, refusalAllowance: 0, items: [], sequence: { free: false, timing: false, steps: [] }, ...extra });
  const rations = { alt: r('alt', '2026-08-01'), neu: r('neu', '2026-11-01'), dez: r('dez', '2026-12-01'), weg: r('weg', '2026-11-10', { archived: true }) };
  const status = (id) => rationStatus(rations, rations[id], '2026-11-28');
  assert.equal(status('alt'), 'past');
  assert.equal(status('neu'), 'active');
  assert.equal(status('dez'), 'future');
  assert.equal(status('weg'), 'archived');
});

test('validateFeedCategory: Name, übergeordnete Kategorie und keine Schleifen', async () => {
  const { validateFeedCategory, mainCategories } = await import('../src/core/index.js');
  const cats = {
    ...mainCategories(),
    grund: { id: 'grund', name: 'Grundfutter', parentId: 'main-grass' },
    gras: { id: 'gras', name: 'Grassilage', parentId: 'grund' },
    kraft: { id: 'kraft', name: 'Kraftfutter' },
  };
  assert.deepEqual(validateFeedCategory({ id: 'mais', name: 'Maissilage', parentId: 'grund' }, cats), []);
  assert.match(validateFeedCategory({ id: 'x', name: ' ' }, cats).join(), /Namen/);
  assert.match(validateFeedCategory({ id: 'x', name: 'grassilage' }, cats).join(), /gibt es schon/);
  assert.match(validateFeedCategory({ id: 'x', name: 'X', parentId: 'weg' }, cats).join(), /übergeordnete/);
  // Grundfutter unter Grassilage hängen wäre eine Schleife
  assert.match(validateFeedCategory({ ...cats.grund, parentId: 'gras' }, cats).join(), /Schleife/);
  assert.match(validateFeedCategory({ ...cats.kraft, parentId: 'kraft' }, cats).join(), /Schleife/);
});

test('feedsInCategory: Futtermittel der Kategorie und ihrer Unterkategorien', async () => {
  const { feedsInCategory, categoryPath } = await import('../src/core/index.js');
  const cats = { grund: { id: 'grund', name: 'Grundfutter' }, gras: { id: 'gras', name: 'Grassilage', parentId: 'grund' }, mais: { id: 'mais', name: 'Maissilage', parentId: 'grund' } };
  const f = {
    a: { id: 'a', name: '3. Schnitt', dmFraction: 0.38, categoryId: 'gras' },
    b: { id: 'b', name: 'Ballensilage', dmFraction: 0.4, categoryId: 'gras' },
    c: { id: 'c', name: 'Mais 25', dmFraction: 0.33, categoryId: 'mais' },
    d: { id: 'd', name: 'Stroh', dmFraction: 0.86 },
    e: { id: 'e', name: 'Altes Gras', dmFraction: 0.3, categoryId: 'gras', archived: true },
  };
  assert.deepEqual(feedsInCategory('gras', f, cats).map((x) => x.id), ['a', 'b']);
  assert.deepEqual(feedsInCategory('grund', f, cats).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(feedsInCategory('weg', f, cats), []);
  assert.equal(categoryPath('gras', cats), 'Grundfutter › Grassilage');
  assert.equal(categoryPath('weg', cats), '');
});

test('validateFeed: Abstand der TS-Messung als ganze Tage', () => {
  const ok = { id: 'f1', name: 'Gras', dmFraction: 0.3 };
  assert.deepEqual(validateFeed({ ...ok, dmIntervalDays: 7 }, {}), []);
  assert.match(validateFeed({ ...ok, dmIntervalDays: 0 }, {}).join(), /Tage/);
  assert.match(validateFeed({ ...ok, dmIntervalDays: 2.5 }, {}).join(), /Tage/);
});
