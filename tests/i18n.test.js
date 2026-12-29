// Übersetzungen: Rückfall auf Deutsch, Platzhalter, und jede Sprachdatei passt zum Code (tools/lang.js)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUAGES, UNCHECKED, setTexts, tr } from '../src/app/i18n.js';
import { dynamicCalls, usedTexts } from '../tools/lang.js';

const read = (/** @type {string} */ p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const files = readdirSync(new URL('../src/app/lang', import.meta.url));
const holders = (/** @type {string} */ s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();

afterEach(() => setTexts({}));

test('tr: ohne oder mit leerer Übersetzung deutsch, sonst übersetzt', () => {
  assert.equal(tr('Weiter'), 'Weiter');
  setTexts({ Weiter: 'Continue', Fertig: '' });
  assert.equal(tr('Weiter'), 'Continue');
  assert.equal(tr('Fertig'), 'Fertig');
  assert.equal(tr('constructor'), 'constructor');
});

test('tr: Platzhalter dürfen in der Übersetzung woanders stehen, Werte werden nicht erneut ersetzt', () => {
  setTexts({ '{no}. Schaufel {kg}': 'Scoop {no}: {kg}' });
  assert.equal(tr('{no}. Schaufel {kg}', { no: 2, kg: '+5 kg' }), 'Scoop 2: +5 kg');
  assert.equal(tr('Danach: {name}', { name: '{kg} $& Heu' }), 'Danach: {kg} $& Heu');
});

test('Alle Aufrufe von tr nennen ihren Text fest, sonst fehlt er in den Sprachdateien', () => {
  assert.deepEqual(dynamicCalls(), []);
});

test('Jede wählbare Sprache hat eine Datei und umgekehrt, jede ist offline dabei', () => {
  assert.deepEqual(files.map((f) => f.replace('.json', '')).sort(), Object.keys(LANGUAGES).filter((l) => l !== 'de').sort());
  const { assets } = JSON.parse(read('version.json'));
  for (const f of files) assert.ok(assets.includes(`src/app/lang/${f}`), `nicht im Service Worker: ${f}`);
});

for (const f of files) {
  test(`${f}: passt zum Code (sonst node tools/lang.js), Platzhalter gleich, kein HTML`, () => {
    const list = JSON.parse(read(`src/app/lang/${f}`));
    assert.deepEqual(Object.keys(list).sort(), usedTexts().sort());
    for (const [german, text] of Object.entries(list)) {
      assert.equal(typeof text, 'string', german);
      if (!text) continue; // noch nicht übersetzt: erscheint deutsch
      assert.deepEqual(holders(text), holders(german), german);
      assert.ok(!/[<>&"]/.test(text), `HTML-Zeichen in: ${text}`);
    }
  });
}

test('Englisch ist vollständig', () => {
  assert.deepEqual(Object.entries(JSON.parse(read('src/app/lang/en.json'))).filter(([, text]) => !text), []);
});

test('Nur wählbare Sprachen sind als ungeprüft gekennzeichnet, und ihr Hinweis steht bei der Auswahl', () => {
  for (const [lang, note] of Object.entries(UNCHECKED)) {
    assert.ok(LANGUAGES[lang], lang);
    assert.ok(note.length > 10, lang);
  }
});
