// Einrichtung: Vorlagen, TS-Vorschlag, Gruppen und Futtermittel aus dem Assistenten, Fortschritt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DM_SOURCE_TEXT, EVENT_TYPES, computeStock, FEED_TEMPLATES, dmBase, dmEstimate, dmStatus, farmSetupOf, makeEvent, masterDataChange, projectMasterData,
  newSetupStore, refreshDmSuggestions, setupFeeds, setupGroups, setupMixedStores, setupNutrientRows, setupNutrients, setupProgress, setupStock, setupStockLines, suggestDm, withGroupTechnique, templatesByCategory, validateDmMeasurement, validateFarmTechnique,
} from '../src/core/index.js';

const template = (key) => /** @type {any} */ (FEED_TEMPLATES.find((t) => t.key === key));

test('Vorlagen: Grundwerte des Nutzers, eindeutige Namen, Station nur auf Wunsch', () => {
  const dm = Object.fromEntries(FEED_TEMPLATES.map((t) => [t.key, t.dmFraction]));
  assert.deepEqual([dm.grassSilage1, dm.freshGrass, dm.maizeSilage, dm.beetPulp, dm.hay, dm.straw, dm.grain, dm.rapeseedMeal, dm.mineral], [0.35, 0.18, 0.3, 0.22, 0.86, 0.86, 0.88, 0.88, 0.95]);
  assert.equal(new Set(FEED_TEMPLATES.map((t) => t.name)).size, FEED_TEMPLATES.length);
  const keys = (o) => templatesByCategory(o).flatMap((c) => c.templates.map((t) => t.key));
  assert.equal(keys({ station: true }).includes('stationFeed'), true);
  assert.equal(keys({ station: false }).includes('stationFeed'), false);
  assert.equal(templatesByCategory()[0].name, 'Grassilage, Grünfutter');
});

test('TS-Vorschlag: bester Treffer der Tabelle, sonst Grundwert', () => {
  // Erfundene Einträge, keine Tabellenwerte
  const entries = [
    { id: 'e1', name: 'Maissilage', conservation: 'siliert', dmFraction: 0.37, values: {} },
    { id: 'e2', name: 'Pressschnitzel', conservation: 'siliert', values: {} },
  ];
  assert.deepEqual(suggestDm(template('maizeSilage')), { dmFraction: 0.3, source: 'template' });
  assert.deepEqual(suggestDm(template('maizeSilage'), entries), { dmFraction: 0.37, source: 'table', entryId: 'e1' });
  // Treffer ohne TS und kein Treffer: Grundwert
  assert.equal(suggestDm(template('beetPulp'), entries).source, 'template');
  assert.equal(suggestDm(template('mineral'), entries).source, 'template');
});

test('Gruppen: Eigenschaften aus der Vorlage, dieselben Prüfungen wie im Formular, Vorhandenes bleibt erhalten', () => {
  const { after, problems } = setupGroups([
    { id: 'a', template: 'lactating', name: ' Kühe ', animalCount: 60 }, { id: 'b', template: 'dry', name: 'Trockensteher', animalCount: 8 }, { id: 'c', name: 'Bullen', animalCount: 12 }], {});
  assert.deepEqual(problems, []);
  assert.deepEqual(after, [{ lactating: true, id: 'a', name: 'Kühe', animalCount: 60 }, { dryPhase: 'single', id: 'b', name: 'Trockensteher', animalCount: 8 }, { id: 'c', name: 'Bullen', animalCount: 12 }]);
  assert.deepEqual(setupGroups([], {}).problems, ['Bitte mindestens eine Gruppe wählen.']);
  assert.match(setupGroups([{ id: 'a', name: 'Kühe', animalCount: NaN }], {}).problems[0], /^Kühe: Die Tierzahl/);
  assert.match(setupGroups([{ id: 'a', name: 'Kühe', animalCount: 1 }, { id: 'b', name: 'kühe', animalCount: 1 }], {}).problems[0], /gibt es schon/);
  // Zurück und Tierzahl ändern: übrige Angaben der Gruppe bleiben
  const kept = setupGroups([{ id: 'a', template: 'lactating', name: 'Kühe', animalCount: 62 }], { a: { id: 'a', name: 'Kühe', animalCount: 60, lactating: true, bodyMassKg: 700 } });
  assert.deepEqual(kept.after, [{ id: 'a', name: 'Kühe', animalCount: 62, lactating: true, bodyMassKg: 700 }]);
});

test('Futtermittel: übernommener Vorschlag ist geschätzt, eigener Wert nicht; ohne TS eine verständliche Meldung', () => {
  const suggested = { dmFraction: 0.35, source: /** @type {'template'} */ ('template') };
  const rows = [
    { id: 'g', name: 'Grassilage 1. Schnitt', feedType: 'grass', dmFraction: 0.35, homeGrown: true, suggested },
    { id: 'h', name: 'Grassilage 2. Schnitt', feedType: 'grass', dmFraction: 0.285, homeGrown: true, suggested },
    { id: 'x', name: 'Melasse', feedType: 'other', dmFraction: 0.75 },
  ];
  const { after, problems } = setupFeeds(rows, {});
  assert.deepEqual(problems, []);
  assert.deepEqual(after[0], { feed: { stockTracked: true, categoryId: 'main-grass', feedType: 'grass', id: 'g', name: 'Grassilage 1. Schnitt', dmFraction: 0.35, homeGrown: true }, estimate: { dmFraction: 0.35, reasonText: 'Grundwert' } });
  assert.equal(after[1].estimate, undefined);
  assert.equal(after[2].estimate, undefined);
  assert.deepEqual(setupFeeds([{ id: 'x', name: 'Treber', dmFraction: NaN }], {}).problems, ['Treber: Bitte den TS-Gehalt eintragen, geschätzt reicht.']);
  // Schon angelegt: keine zweite Schätzung
  assert.equal(setupFeeds([rows[0]], { g: after[0].feed }).after[0].estimate, undefined);
});

test('Grundwert steht als „geschätzt“, bis gemessen oder von Hand geändert wurde; ein Ursprungswert zum Zurückstellen bleibt derselbe', () => {
  let n = 0;
  const ev = (type, at, payload) => makeEvent({ id: `0193f000-0000-7000-8000-${String(++n).padStart(12, '0')}`, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });
  const at = '2026-12-26T18:00:00.000Z';
  const feed = { id: 'g', name: 'Gras', dmFraction: 0.35 };
  const m = { feedId: 'g', method: 'estimate', reason: 'other', reasonText: DM_SOURCE_TEXT.template, dmFraction: 0.35, validFrom: at };
  assert.deepEqual(validateDmMeasurement(m, { feeds: { g: feed }, now: at }), []);
  const events = [ev(EVENT_TYPES.masterDataChanged, at, masterDataChange({ entity: 'feed', after: feed })), ev(EVENT_TYPES.dmMeasured, at, m)];
  const status = (list) => dmStatus(list, projectMasterData(list).feed.g, '2026-12-27');
  assert.deepEqual([status(events).kind, status(events).reasonText], ['estimated', 'Grundwert']);
  assert.equal(dmEstimate(events, feed), null, 'nichts zurückzustellen');
  assert.equal(dmBase(events, 'g')?.dmFraction, 0.35);

  const later = '2026-12-27T08:00:00.000Z';
  const byHand = [...events, ev(EVENT_TYPES.masterDataChanged, later, masterDataChange({ entity: 'feed', before: feed, after: { ...feed, dmFraction: 0.32 } }))];
  assert.equal(status(byHand).kind, 'masterdata');
  const measured = [...byHand, ev(EVENT_TYPES.dmMeasured, later, { feedId: 'g', method: 'lab', dmFraction: 0.32, validFrom: later })];
  assert.equal(status(measured).kind, 'measured');
});

test('Fortschritt aus den Daten; Angaben zur Technik', () => {
  const base = { feedGroup: {}, feed: {}, ration: {}, setting: {} };
  assert.deepEqual(setupProgress(base, false), { done: { animals: false, technique: false, feeds: false, rations: false, stock: false }, next: 'animals', empty: true, active: false });
  const farmSetup = { id: 'farmSetup', station: true, stationGroupIds: ['a', 'weg', 'alt'], stationFeedId: 'mlf', pasture: false, pastureGroupIds: ['a'], refusalAllowance: 0.05 };
  const some = { ...base, feedGroup: { a: { id: 'a', name: 'A' }, alt: { id: 'alt', name: 'Alt', archived: true } }, setting: { farmSetup } };
  assert.equal(setupProgress(some, false).next, 'feeds');
  assert.equal(setupProgress(some, false).active, true);
  // Unbekannte und archivierte Gruppen und Futtermittel fallen weg; bei „nein“ zählt keine Gruppe
  assert.deepEqual(farmSetupOf(some), { station: true, stationGroupIds: ['a'], pasture: false, pastureGroupIds: [], refusalAllowance: 0.05 });
  assert.equal(farmSetupOf({ ...some, feed: { mlf: { id: 'mlf' } } }).stationFeedId, 'mlf');
  assert.deepEqual(farmSetupOf(base), { stationGroupIds: [], pastureGroupIds: [] });
  // Stand von 0.150.0 ohne Gruppen: Technik noch einmal fragen
  assert.equal(setupProgress({ ...some, setting: { farmSetup: { id: 'farmSetup', station: true, refusalAllowance: 0 } } }, false).next, 'technique');
  // Betriebe von früher: Ration vorhanden, Technik nie abgefragt – keine Einrichtung mehr anbieten
  assert.equal(setupProgress({ ...some, setting: {}, feed: { f: { id: 'f' } }, ration: { r: { id: 'r' } } }, false).active, false);
  assert.equal(setupProgress({ ...base, feedGroup: { a: { id: 'a', name: 'A', archived: true } } }, false).empty, true);
  const ok = { refusalAllowance: 0.05, scaleStepKg: 5, station: true, stationGroupIds: ['a'], pasture: false, pastureGroupIds: [] };
  assert.deepEqual(validateFarmTechnique(ok), []);
  assert.deepEqual(validateFarmTechnique({ ...ok, stationGroupIds: [], pasture: true }), ['Kraftfutterstation: Bitte mindestens eine Gruppe anhaken.', 'Weidegang: Bitte mindestens eine Gruppe anhaken.']);
  assert.equal(validateFarmTechnique({ refusalAllowance: NaN, scaleStepKg: 0 }).length, 4);
});

test('Fortschritt: nur das Lager fehlt – Hinweis bis zur ersten Einlagerung oder bis er ausgeblendet wird', () => {
  const setting = { farmSetup: { id: 'farmSetup', station: false, pasture: false } };
  const m = { feedGroup: { a: { id: 'a', name: 'A' } }, feed: { f: { id: 'f' } }, ration: { r: { id: 'r' } }, setting };
  assert.deepEqual([setupProgress(m, false).next, setupProgress(m, false).active], ['stock', true]);
  assert.deepEqual([setupProgress(m, true).next, setupProgress(m, true).active], [null, false]);
  assert.equal(setupProgress({ ...m, setting: { farmSetup: { ...setting.farmSetup, stockLater: true } } }, false).active, false);
  // Ohne Ration bleibt die Einrichtung offen, auch wenn schon eingelagert wurde
  assert.deepEqual([setupProgress({ ...m, ration: {} }, true).next, setupProgress({ ...m, ration: {} }, true).active], ['rations', true]);
});

const stockFeeds = { g1: { id: 'g1', name: 'Grassilage 1. Schnitt', feedType: 'grass' }, g2: { id: 'g2', name: 'Grassilage 2. Schnitt', feedType: 'grass' }, s: { id: 's', name: 'Stroh', feedType: 'straw' },
  r: { id: 'r', name: 'Rapsschrot', feedType: 'protein' }, m: { id: 'm', name: 'Mineralfutter', feedType: 'mineral' }, x: { id: 'x', name: 'Melasse', feedType: 'other' } };
const noStock = computeStock([], { feeds: stockFeeds, storages: {}, asOf: '2026-12-26T18:00:00.000Z' });
const lines = (o = {}) => { let n = 0; return setupStockLines({ feeds: Object.values(stockFeeds), storages: [], newId: () => `n${++n}`, ...o }); };

test('Lagerzeilen: Silo je Futtermittel, Halle und Ballenlager gemeinsam, angelegte Orte zuerst, Eingetragenes bleibt', () => {
  const a = lines();
  const place = (l) => Object.fromEntries(l.rows.map((r) => [r.feedId, l.stores.find((s) => s.id === r.storeId).name]));
  assert.deepEqual(place(a), { g1: 'Fahrsilo 1', g2: 'Fahrsilo 2', s: 'Ballenlager', r: 'Halle', m: 'Halle', x: 'Halle' });
  const again = lines({ previous: { ...a, rows: a.rows.filter((r) => r.feedId !== 'g2').map((r) => ({ ...r, tonnes: 5 })) }, newId: () => 'neu' });
  assert.equal(again.rows[0].tonnes, 5);
  assert.equal(place(again).g2, 'Fahrsilo 2');
  const storages = [{ id: 'west', name: 'Silo West', kind: 'bunker' }, { id: 'ost', name: 'Silo Ost', kind: 'bunker' }, { id: 'h', name: 'Halle', kind: 'other' }];
  assert.deepEqual(place(lines({ storages, usedStorageIds: ['west'] })), { g1: 'Silo Ost', g2: 'Fahrsilo 1', s: 'Ballenlager', r: 'Halle 2', m: 'Halle 2', x: 'Halle 2' });
  const names = [];
  for (const kind of ['bunker', 'bunker', 'tank', 'tank', 'tank']) names.push(newSetupStore(kind, names.map((name) => ({ id: name, name, kind })), 'i').name);
  assert.deepEqual(names, ['Fahrsilo 1', 'Fahrsilo 2', 'Kraftfuttersilo', 'Kraftfuttersilo 2', 'Kraftfuttersilo 3']);
});

test('Lagerzeilen speichern: Tonnen in kg, Ballen × Gewicht, leere Zeilen und unbenutzte Orte fallen weg', () => {
  const l = lines();
  const ctx = { feeds: stockFeeds, storages: {}, stock: noStock, today: '2026-12-26' };
  assert.deepEqual(setupStock(l, ctx), { storages: [], batches: [], problems: [] });
  Object.assign(l.rows[0], { tonnes: 312.5 });
  Object.assign(l.rows[2], { count: 40, kgPerBale: 280 });
  const bunker = l.rows[0].storeId;
  const bales = l.rows[2].storeId;
  assert.deepEqual(setupStock(l, ctx), { problems: [],
    storages: [{ id: bunker, name: 'Fahrsilo 1', kind: 'bunker', withdrawal: 'separate' }, { id: bales, name: 'Ballenlager', kind: 'bales', withdrawal: 'separate' }],
    batches: [{ feedId: 'g1', storageId: bunker, fmKg: 312500 }, { feedId: 's', storageId: bales, fmKg: 11200, count: 40, balesWeighed: false }] });
  l.rows[0].tonnes = 0;
  l.rows[2].kgPerBale = NaN;
  l.stores.find((s) => s.id === bales).name = 'Fahrsilo 1';
  assert.deepEqual(setupStock(l, ctx).problems, ['Fahrsilo 1: Einen Lagerort „Fahrsilo 1“ gibt es schon.', 'Grassilage 1. Schnitt: Die Menge muss größer als 0 sein.',
    'Stroh: Bitte die Zahl der Ballen und das Gewicht je Ballen eintragen, geschätzt reicht.']);
});

test('Zwei Futtermittel in einem Silo: Entnahme angeben, bei „nacheinander“ auch, was zuerst kommt; in der Halle keine Frage', () => {
  const l = lines();
  const ctx = { feeds: stockFeeds, storages: {}, stock: noStock, today: '2026-12-26' };
  const silo = l.stores[0];
  Object.assign(l.rows[0], { tonnes: 100 });
  Object.assign(l.rows[1], { storeId: silo.id });
  Object.assign(l.rows[3], { tonnes: 5 });
  Object.assign(l.rows[4], { tonnes: 1 });
  assert.deepEqual(setupStock(l, ctx).problems, [], 'zweite Zeile noch leer');
  l.rows[1].tonnes = 80;
  assert.deepEqual(setupMixedStores(l, noStock), [{ storeId: silo.id, feedIds: ['g1', 'g2'] }]);
  assert.match(setupStock(l, ctx).problems.join(), /Fahrsilo 1: Bitte angeben, wie/);
  silo.withdrawal = 'sequential';
  assert.match(setupStock(l, ctx).problems.join(), /was zuerst verbraucht wird/);
  silo.firstFeedId = 'g2';
  const { problems, batches, storages } = setupStock(l, ctx);
  assert.deepEqual(problems, []);
  assert.deepEqual(batches.map((b) => b.feedId), ['g2', 'g1', 'r', 'm']);
  assert.equal(storages[0].withdrawal, 'sequential');

  // Im angelegten Silo liegt schon etwas anderes: Entnahme gilt weiter und wird nur bei einer Änderung gespeichert, Maße bleiben
  const at = '2026-12-20T08:00:00.000Z';
  const west = { id: 'west', name: 'Silo West', kind: 'bunker', wallHeightM: 2, withdrawal: 'separate' };
  const stored = makeEvent({ id: '0193f000-0000-7000-8000-000000000001', type: EVENT_TYPES.batchStored, deviceId: 'd', occurredAt: at, recordedAt: at, payload: { feedId: 'g1', storageId: 'west', fmKg: 1000 } });
  const stock = computeStock([stored], { feeds: stockFeeds, storages: { west }, asOf: '2026-12-26T18:00:00.000Z' });
  const more = { stores: [{ id: 'west', name: 'Silo West', kind: 'bunker', saved: true, withdrawal: 'separate' }], rows: [{ feedId: 'g2', storeId: 'west', tonnes: 10, count: NaN, kgPerBale: NaN }] };
  const c2 = { ...ctx, storages: { west }, stock };
  assert.deepEqual(setupMixedStores(more, stock), [{ storeId: 'west', feedIds: ['g1', 'g2'] }]);
  assert.deepEqual(setupStock(more, c2).storages, []);
  more.stores[0].withdrawal = 'together';
  assert.deepEqual(setupStock(more, c2).storages, [{ ...west, withdrawal: 'together' }]);
});

// Erfundene Einträge, keine Tabellenwerte
const TABLE = [
  { id: 'gs1', name: 'Dauergrünland, 1. Aufwuchs', conservation: 'siliert', growth: '1', dmFraction: 0.33, values: { me: 10, cp: 151 } },
  { id: 'gs2', name: 'Dauergrünland, 2. Aufwuchs', conservation: 'siliert', growth: '2', dmFraction: 0.37, values: { me: 9, cp: 141 } },
  { id: 'raps', name: 'Rapsextraktionsschrot', conservation: 'trocken', values: { me: 11, cp: 391 } },
];

test('DLG-Tabelle eingelesen: Vorschläge werden aufgefrischt, eigene Werte bleiben; geänderter Vorschlag ist eine neue Schätzung', () => {
  const suggested = { dmFraction: 0.35, source: /** @type {'template'} */ ('template') };
  const rows = [{ id: 'g', template: 'grassSilage1', name: 'Grassilage 1. Schnitt', feedType: 'grass', dmFraction: 0.35, suggested }, { id: 'h', template: 'grassSilage2', name: 'Grassilage 2. Schnitt', feedType: 'grass', dmFraction: 0.29, suggested },
    { id: 'x', name: 'Melasse', feedType: 'other', dmFraction: 0.75 }];
  const after = refreshDmSuggestions(rows, TABLE);
  assert.deepEqual(after.map((r) => r.dmFraction), [0.33, 0.29, 0.75]);
  assert.deepEqual(after[0].suggested, { dmFraction: 0.33, source: 'table', entryId: 'gs1' });
  const before = { g: { id: 'g', name: 'Grassilage 1. Schnitt', dmFraction: 0.35, feedType: 'grass' } };
  assert.deepEqual(setupFeeds([after[0]], before).after[0].estimate, { dmFraction: 0.33, reasonText: 'DLG-Tabelle' });
});

test('Nährstoffe zuordnen: Treffer, Wahl, ohne, schon zugeordnet; ohne Treffer zuerst; TS folgt nur einem Vorschlag', () => {
  const kept = { source: 'table', table: 'T', entryId: 'alt', name: 'Alt', values: {} };
  const feeds = [{ id: 'g1', name: 'Grassilage 1. Schnitt', feedType: 'grass', dmFraction: 0.35 }, { id: 'g2', name: 'Grassilage 2. Schnitt', feedType: 'grass', dmFraction: 0.29 },
    { id: 'm', name: 'Mineralfutter', feedType: 'mineral', dmFraction: 0.95 }, { id: 'r', name: 'Rapsschrot', feedType: 'protein', dmFraction: 0.88 }, { id: 'k', name: 'Heu', feedType: 'straw', dmFraction: 0.86, nutrients: kept }];
  const rows = setupNutrientRows({ feeds, entries: TABLE });
  assert.deepEqual(rows.map((r) => [r.feed.id, r.state, r.entry?.id]), [['m', 'open', undefined], ['g1', 'entry', 'gs1'], ['g2', 'entry', 'gs2'], ['r', 'entry', 'raps'], ['k', 'kept', undefined]]);
  // g1 noch Vorschlag: TS folgt; g2 von Hand; Raps ohne TS in der Tabelle; Heu und Mineralfutter unverändert
  const after = setupNutrients(rows, new Set(['g1', 'r']));
  assert.deepEqual(after.map((x) => [x.feed.id, x.feed.dmFraction, x.feed.nutrients.entryId, x.estimate?.reasonText]), [['g1', 0.33, 'gs1', 'DLG-Tabelle'], ['g2', 0.29, 'gs2', undefined], ['r', 0.88, 'raps', undefined]]);
  // Noch einmal „Weiter“ ändert nichts
  const saved = feeds.map((f) => after.find((x) => x.feed.id === f.id)?.feed ?? f);
  assert.deepEqual(setupNutrients(setupNutrientRows({ feeds: saved, entries: TABLE }), new Set(['g1', 'r'])), []);
  // Anderer Eintrag und „Ohne Nährstoffe“, auch wenn schon etwas zugeordnet war
  const changed = setupNutrients(setupNutrientRows({ feeds: saved, entries: TABLE, choices: { g1: 'gs2', k: null, m: null } }), new Set(['g1']));
  assert.deepEqual(changed.map((x) => [x.feed.id, x.feed.dmFraction, x.feed.nutrients?.entryId]), [['g1', 0.37, 'gs2'], ['k', 0.86, undefined]]);
});

test('Station und Weidegang im Formular der Gruppe: anhaken, wegnehmen, ohne Änderung bleibt alles, wie es ist', () => {
  const master = { feedGroup: { a: { id: 'a' }, b: { id: 'b' }, alt: { id: 'alt', archived: true } }, feed: {}, setting: {} };
  const off = { station: false, pasture: false };
  assert.equal(withGroupTechnique(undefined, master, 'a', off), undefined, 'Betrieb ohne Angaben bekommt keine');
  const first = withGroupTechnique(undefined, master, 'a', { station: true, pasture: false });
  assert.deepEqual(first, { id: 'farmSetup', name: 'Einrichtung', station: true, stationGroupIds: ['a'] });
  const setting = { id: 'farmSetup', name: 'Einrichtung', station: true, stationGroupIds: ['a', 'alt'], stationFeedId: 'f', pasture: false, pastureGroupIds: [], refusalAllowance: 0.05 };
  assert.equal(withGroupTechnique(setting, master, 'a', { station: true, pasture: false }), setting);
  assert.deepEqual(withGroupTechnique(setting, master, 'b', { station: true, pasture: true }), { ...setting, stationGroupIds: ['a', 'b'], pasture: true, pastureGroupIds: ['b'] });
  assert.deepEqual(withGroupTechnique(setting, master, 'a', off), { ...setting, station: false, stationGroupIds: [] }, 'letzte Gruppe weg: keine Station');
});
