// Übersetzung am Gerät prüfen: Auswahl der Texte, Vorschläge, Bericht zum Weitergeben
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORE_TEXTS, currentCheck, findTexts, issueUrl, missingHolders, renderTranslationList, renderTranslation, renderTranslationTile, translationReport, UNSURE_TEXTS } from '../src/app/translation-view.js';

const pl = JSON.parse(readFileSync(new URL('../src/app/lang/pl.json', import.meta.url), 'utf8'));
const texts = { 'Laden bis': 'Ładuj do', 'Danach: {name}': 'Następnie: {name}', Waage: 'Waga' };

test('Die wichtigsten Texte gibt es alle in den Sprachdateien', () => {
  assert.deepEqual(CORE_TEXTS.filter((t) => !pl[t]), []);
  assert.deepEqual(findTexts(pl, ''), CORE_TEXTS);
});

test('Unsichere Begriffe stehen zuerst, mit Überschrift und Erklärung; bei der Suche ohne Überschrift', () => {
  const unsure = Object.keys(UNSURE_TEXTS);
  assert.deepEqual(CORE_TEXTS.slice(0, unsure.length), unsure);
  assert.equal(new Set(CORE_TEXTS).size, CORE_TEXTS.length);
  const html = renderTranslationList(pl, { ok: {}, fix: {} }, '');
  assert.ok(html.indexOf('am unsichersten') < html.indexOf('Futterreste') && html.indexOf('data-text="Mischfutter"') < html.indexOf('Danach die wichtigsten'));
  assert.match(html, /Was die Tiere übrig lassen/);
  assert.doesNotMatch(renderTranslationList(pl, { ok: {}, fix: {} }, 'futterreste'), /am unsichersten/);
});

test('Ein einzelner verbesserter Begriff lässt sich senden, der Rest steht nicht im Bericht', () => {
  const check = { ok: {}, fix: { Futterreste: 'Resztki paszy' } };
  assert.match(renderTranslation({ lang: 'pl', texts: pl, check, q: '', version: '1.2.3' }), /data-action="translation-share"/);
  const report = translationReport({ lang: 'pl', texts: pl, check, version: '1.2.3' });
  assert.match(report, /Vorschläge \(1\):/);
  assert.equal(report.match(/^Deutsch: /gm)?.length, 1);
  assert.doesNotMatch(report, /Passt/);
});

test('Suche findet deutschen Text und Übersetzung', () => {
  assert.deepEqual(findTexts(texts, ' laden '), ['Laden bis']);
  assert.deepEqual(findTexts(texts, 'waga'), ['Waage']);
  assert.deepEqual(findTexts(texts, 'xyz'), []);
});

test('Fehlende Platzhalter werden erkannt', () => {
  assert.deepEqual(missingHolders('{name}: {percent} zu viel', '{name} za dużo'), ['{percent}']);
  assert.deepEqual(missingHolders('Waage', 'Waga'), []);
});

test('Nach einem Update: übernommener Vorschlag gilt als bestätigt, geänderte Übersetzung ist wieder offen, entfallene Texte sind weg', () => {
  const check = { ok: { Waage: 'Waga stara', Alt: 'x' }, fix: { 'Laden bis': 'Ładuj do', 'Danach: {name}': 'Potem: {name}', Weg: 'y' } };
  assert.deepEqual(currentCheck(check, texts), { ok: { 'Laden bis': 'Ładuj do' }, fix: { 'Danach: {name}': 'Potem: {name}' } });
});

test('Bericht nennt Sprache, Version, Vorschläge, Bestätigtes und die Zustimmung', () => {
  const report = translationReport({ lang: 'pl', texts, version: '1.2.3', check: { ok: { Waage: 'Waga' }, fix: { 'Danach: {name}': 'Potem: {name}' } } });
  assert.match(report, /Polski \(pl\), OpenMixedRation 1\.2\.3/);
  assert.match(report, /Deutsch: Danach: \{name\}\nBisher: Następnie: \{name\}\nVorschlag: Potem: \{name\}/);
  assert.match(report, /Passt \(1\):\n- Waage/);
  assert.match(report, /Ich stimme der Beitragsvereinbarung/);
  assert.equal(new URL(/** @type {string} */ (issueUrl('pl', report))).searchParams.get('body'), report);
  assert.equal(issueUrl('pl', 'x'.repeat(8000)), null);
});

test('Einladung nur bei ungeprüfter Sprache; Eingaben stehen nicht als HTML in der Liste', () => {
  assert.equal(renderTranslationTile('de', false), '');
  assert.match(renderTranslationTile('en', false), /data-view="translation"/);
  assert.equal(renderTranslationTile('pl', true), '');
  assert.match(renderTranslationTile('pl', false), /data-view="translation"/);
  assert.doesNotMatch(renderTranslationList(texts, { ok: {}, fix: { Waage: '<img src=x>' } }, 'Waage'), /<img/);
});
