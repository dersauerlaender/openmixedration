// Übersetzung am Gerät prüfen: Auswahl der Texte, Vorschläge, Bericht zum Weitergeben
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CORE_TEXTS, currentCheck, findTexts, issueUrl, missingHolders, renderTranslationList, renderTranslationTile, translationReport } from '../src/app/translation-view.js';

const pl = JSON.parse(readFileSync(new URL('../src/app/lang/pl.json', import.meta.url), 'utf8'));
const texts = { 'Laden bis': 'Ładuj do', 'Danach: {name}': 'Następnie: {name}', Waage: 'Waga' };

test('Die wichtigsten Texte gibt es alle in den Sprachdateien', () => {
  assert.deepEqual(CORE_TEXTS.filter((t) => !pl[t]), []);
  assert.deepEqual(findTexts(pl, ''), CORE_TEXTS);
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
