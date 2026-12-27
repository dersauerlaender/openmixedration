// Suche in den Einstellungen: Alltagswörter, Reihenfolge, vollständige Liste (Sprung zur Stelle: ui.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_SEARCH, searchSettings } from '../src/app/settings-search.js';
import { renderThresholds } from '../src/app/thresholds-view.js';
import { normalizeThresholds } from '../src/core/index.js';

const ids = (/** @type {string} */ q, demo = false) => searchSettings(q, demo).map((e) => e.id);

test('Suche: Alltagswörter, Umlaute, Endungen, mehrere Wörter; Treffer im Namen zuerst', () => {
  assert.equal(ids('fast am ziel')[0], 'load-below');
  assert.ok(ids('Toleranzen').includes('load-below'));
  assert.ok(ids('Abweichung').includes('load-above'));
  assert.equal(ids('dunkel')[0], 'theme');
  assert.equal(ids('waage')[0], 'scale');
  assert.deepEqual(ids('Biertreber'), ['food-limits']);
  assert.deepEqual(ids('hoechstmengen'), ids('Höchstmengen'));
  assert.ok(ids('melkroboter').includes('group-station'));
  assert.deepEqual(ids('entladen zu viel'), ['unload-above']);
  assert.deepEqual(ids('  '), []);
  assert.deepEqual(ids('xyz'), []);
});

test('„Alle Daten löschen“ gibt es im Demo-Modus nicht', () => {
  assert.ok(ids('löschen').includes('wipe'));
  assert.ok(!ids('löschen', true).includes('wipe'));
});

test('Jeder Schieber und jedes Thema ist zu finden, jeder Eintrag hat ein Ziel, IDs sind eindeutig', () => {
  for (const part of /** @type {const} */ (['feeding', 'farm'])) {
    const html = renderThresholds(normalizeThresholds(undefined), [], part);
    const found = (/** @type {RegExp} */ re) => [...new Set([...html.matchAll(re)].map((m) => m[1]))].sort();
    const listed = (/** @type {'path'|'more'} */ key) => [...new Set(SETTINGS_SEARCH.filter((e) => e.to.part === part && e.to[key]).map((e) => String(e.to[key])))].sort();
    const sliders = found(/data-threshold="([^"]+)"/g);
    for (const p of listed('path')) assert.ok(sliders.includes(p), p);
    // Die vier Stufen der Bewertung haben einen gemeinsamen Eintrag
    assert.deepEqual(sliders.filter((p) => !p.startsWith('grades.')), listed('path'));
    assert.deepEqual(listed('more'), found(/data-more="([^"]+)"/g));
  }
  assert.equal(new Set(SETTINGS_SEARCH.map((e) => e.id)).size, SETTINGS_SEARCH.length);
  for (const e of SETTINGS_SEARCH) assert.ok(e.to.part || e.to.action || e.to.view || (e.to.section && e.to.h2), e.id);
});
