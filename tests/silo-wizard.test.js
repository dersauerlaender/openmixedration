// Eingabehilfe „Silomaße“: Schritte und Prüfseite
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionsForKind, siloDensity, siloGeometryProblems, siloVolume, validateSiloGeometry } from '../src/core/index.js';
import { renderSiloWizard, SILO_STEPS } from '../src/app/silo-wizard.js';
import { renderSiloCheck, renderSiloDims } from '../src/app/silo-view.js';

const geometry = { section: 'chamber', widthM: 6, crownM: 0.2, lengthM: 30, heights: [{ fromM: 0, toM: 30, heightM: 2.5 }], mode: 'sections', faceAt: 'start' };
const draft = { date: '2026-12-24', geometry };
const info = { storageName: 'Fahrsilo 1', sections: sectionsForKind('bunker'), problems: [], volumeM3: siloVolume(/** @type {any} */ (geometry)) };
const show = (step, g = geometry, extra = {}) => renderSiloWizard({ ...draft, geometry: g }, { ...info, step, ...extra });
const binds = (html) => [...html.matchAll(/data-bind="([\w.]+)"/g)].map((m) => m[1]);

test('Die Schritte enthalten zusammen genau die Felder der Maske', () => {
  const all = ['shape', 'length', 'cut'].flatMap((s) => binds(show(s)));
  assert.deepEqual(all, binds(renderSiloDims(draft, { ...info, prompt: false })));
  assert.deepEqual(binds(show('review')), []);
  assert.equal(SILO_STEPS.length, 4);
});

test('Prüfseite: Volumen, Querschnitt, Höhen; Schlauch ohne Höhen', () => {
  const html = show('review');
  assert.match(html, /<strong>\d{3} m³<\/strong>/);
  assert.match(html, /Breite 6 m, Wölbung 20 cm/);
  assert.match(html, /0 bis 30 m: 2,5 m hoch/);
  assert.match(html, /Lagerdichte aus der eingelagerten Menge/);
  assert.match(html, /data-action="save-silo-dims">Speichern/);
  const bag = show('review', { section: 'bag', diameterM: 2.7, lengthM: 60, heights: [{ fromM: 0 }] });
  assert.match(bag, /Siloschlauch<\/strong><br>Durchmesser 2,7 m/);
  assert.ok(!bag.includes('hoch'));
});

test('Maske bietet „Schritt für Schritt“ nur bei den ersten Maßen an', () => {
  assert.match(renderSiloDims(draft, { ...info, prompt: false, canWizard: true }), /form-as-wizard/);
  assert.ok(!renderSiloDims(draft, { ...info, prompt: true }).includes('form-as-wizard'));
});

test('Meldungen nennen ihren Abschnitt, die Texte bleiben', () => {
  const bad = { section: 'overfilled', lengthM: 0, widthM: 6, topWidthM: 7, heights: [] };
  assert.deepEqual(siloGeometryProblems(bad).map((p) => p.section), ['length', 'shape', 'shape', 'length']);
  assert.deepEqual(validateSiloGeometry(bad), siloGeometryProblems(bad).map((p) => p.text));
  // Querschnitt in Ordnung, Länge fehlt noch: Schritt 1 darf weiter
  assert.deepEqual(siloGeometryProblems({ section: 'chamber', widthM: 6 }).filter((p) => p.section === 'shape'), []);
});

test('Restlänge messen: Hinweis mit bisherigem Abstand, solange die Dichte aus dem Verbrauch noch nicht zählt', () => {
  const g = { lengthM: 40, widthM: 10, heights: [{ fromM: 0, toM: 40, heightM: 2.5 }] };
  const measurements = [{ id: 'a', at: '2026-12-01T08:00:00.000Z', remainingLengthM: 29 }, { id: 'b', at: '2026-12-20T08:00:00.000Z', remainingLengthM: 25 }];
  const density = siloDensity({ geometry: g, measurements, withdrawals: [], limits: { minAdvanceM: 5, minVolumeShare: 0.2, minDensity: 120, maxDensity: 320 } });
  const html = renderSiloCheck({ remainingLengthM: undefined, date: '2026-12-20' }, { storageName: 'S', lengthM: 40, check: null, stockFmKg: 0, canInventory: true, problems: [], measurements, density, today: '2026-12-20' });
  assert.match(html, /4 m Vorschub, 10\s% des Silos/);
  assert.match(html, /erst ab 5 m und 20\s% zwischen erster und letzter Messung/);
});

test('Restlänge messen: Hinweis, dass die Dichte nach dem Nachfüllen neu beginnt, nur mit älteren Messungen', () => {
  const measurements = [{ id: 'a', at: '2026-12-01T08:00:00.000Z', remainingLengthM: 40 }];
  const html = (/** @type {string|null} */ densitySince) => renderSiloCheck({ remainingLengthM: undefined, date: '2026-12-20' }, /** @type {any} */ ({ storageName: 'S', lengthM: 40, check: null, stockFmKg: 0, canInventory: true, problems: [], measurements, density: { sections: [], overall: null, pending: null }, densitySince, today: '2026-12-20' }));
  assert.match(html('2026-12-05T08:00:00.000Z'), /Am 05\.12\.\S* wurde nachgefüllt oder umgelagert/);
  assert.doesNotMatch(html('2026-11-30T08:00:00.000Z'), /nachgefüllt oder umgelagert/);
  assert.doesNotMatch(html(null), /nachgefüllt oder umgelagert/);
});

test('Lager, Karte „Silos“: Ein Tipp auf das Silo öffnet „Restlänge messen“', async () => {
  const { renderSiloRanges } = await import('../src/app/silo-view.js');
  const html = renderSiloRanges([{ id: 's1', name: 'Fahrsilo', status: { face: { remainingLengthM: 27.1, advanceCmPerDay: 24, lastMeasured: null, basis: 'stock' } } }]);
  assert.match(html, /<button class="range-row mini-row" data-action="silo-check" data-id="s1">/);
  assert.match(html, /27,1 m ›<small>24 cm\/Tag/);
});
