// Hinweis zur Prüfung steht an jeder Empfehlung, sichtbar und direkt über dem Knopf zum Übernehmen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderDisclaimer } from '../src/app/disclaimer.js';

const read = (/** @type {string} */ f) => readFileSync(new URL(`../src/app/${f}`, import.meta.url), 'utf8');

test('Hinweis: ohne Gewähr, Prüfung durch eine Fachperson, nicht hinter „? Erklärung“', () => {
  assert.match(renderDisclaimer(), /ohne Gewähr[\s\S]*Fachperson prüfen/);
  assert.doesNotMatch(renderDisclaimer(), /help-text/);
});

test('Hinweis: über jedem Knopf, der eine Empfehlung übernimmt', () => {
  for (const f of ['plan-view.js', 'mix-view.js', 'newfeed-view.js']) {
    const code = read(f);
    const apply = [...code.matchAll(/actionBar\(\{[^}]*okAction: '(?:plan|mix|new-feed)-apply'/g)];
    assert.ok(apply.length, f);
    for (const m of apply) assert.match(code.slice(Math.max(0, m.index - 60), m.index), /renderDisclaimer\(\)/, f);
  }
  assert.match(read('mix-actions.js'), /\$\{inGerman\(planDisclaimer\)\}`;/);
});
