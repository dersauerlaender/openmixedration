// Einrichtung: Vorlagen, TS-Vorschlag, Gruppen und Futtermittel aus dem Assistenten, Fortschritt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DM_SOURCE_TEXT, EVENT_TYPES, FEED_TEMPLATES, dmBase, dmEstimate, dmStatus, farmSetupOf, makeEvent, masterDataChange, projectMasterData,
  setupFeeds, setupGroups, setupProgress, suggestDm, templatesByCategory, validateDmMeasurement, validateFarmTechnique,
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
  assert.deepEqual(setupProgress(base), { done: { animals: false, technique: false, feeds: false, rations: false }, next: 'animals', empty: true, active: false });
  const farmSetup = { id: 'farmSetup', station: true, stationGroupIds: ['a', 'weg', 'alt'], stationFeedId: 'mlf', pasture: false, pastureGroupIds: ['a'], refusalAllowance: 0.05 };
  const some = { ...base, feedGroup: { a: { id: 'a', name: 'A' }, alt: { id: 'alt', name: 'Alt', archived: true } }, setting: { farmSetup } };
  assert.equal(setupProgress(some).next, 'feeds');
  assert.equal(setupProgress(some).active, true);
  // Unbekannte und archivierte Gruppen und Futtermittel fallen weg; bei „nein“ zählt keine Gruppe
  assert.deepEqual(farmSetupOf(some), { station: true, stationGroupIds: ['a'], pasture: false, pastureGroupIds: [], refusalAllowance: 0.05 });
  assert.equal(farmSetupOf({ ...some, feed: { mlf: { id: 'mlf' } } }).stationFeedId, 'mlf');
  assert.deepEqual(farmSetupOf(base), { stationGroupIds: [], pastureGroupIds: [] });
  // Stand von 0.150.0 ohne Gruppen: Technik noch einmal fragen
  assert.equal(setupProgress({ ...some, setting: { farmSetup: { id: 'farmSetup', station: true, refusalAllowance: 0 } } }).next, 'technique');
  // Betriebe von früher: Ration vorhanden, Technik nie abgefragt – keine Einrichtung mehr anbieten
  assert.equal(setupProgress({ ...some, setting: {}, feed: { f: { id: 'f' } }, ration: { r: { id: 'r' } } }).active, false);
  assert.equal(setupProgress({ ...base, feedGroup: { a: { id: 'a', name: 'A', archived: true } } }).empty, true);
  const ok = { refusalAllowance: 0.05, scaleStepKg: 5, station: true, stationGroupIds: ['a'], pasture: false, pastureGroupIds: [] };
  assert.deepEqual(validateFarmTechnique(ok), []);
  assert.deepEqual(validateFarmTechnique({ ...ok, stationGroupIds: [], pasture: true }), ['Kraftfutterstation: Bitte mindestens eine Gruppe anhaken.', 'Weidegang: Bitte mindestens eine Gruppe anhaken.']);
  assert.equal(validateFarmTechnique({ refusalAllowance: NaN, scaleStepKg: 0 }).length, 4);
});
