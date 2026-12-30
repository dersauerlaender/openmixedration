// Übersetzungen: Rückfall auf Deutsch, Platzhalter, und jede Sprachdatei passt zum Code (tools/lang.js)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LANGUAGES, UNCHECKED, inGerman, isTextOf, setTexts, tr, trMessage } from '../src/app/i18n.js';
import { searchSettings } from '../src/app/settings-search.js';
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

test('trMessage: Meldungen mit Werten über nummerierte Platzhalter, unbekannte bleiben deutsch', () => {
  setTexts({ 'Schritt {1}: Die Menge darf nicht negativ sein.': 'Step {1}: The amount must not be negative.', '{1} bis {2} (ohne Punkt)': '{2} until {1}', 'Bitte einen Namen eingeben.': 'Please enter a name.' }, 'en');
  assert.equal(trMessage('Schritt 3: Die Menge darf nicht negativ sein.'), 'Step 3: The amount must not be negative.');
  assert.equal(trMessage('a bis b (ohne Punkt)'), 'b until a');
  assert.equal(trMessage('Bitte einen Namen eingeben.'), 'Please enter a name.');
  assert.equal(trMessage('Unbekannt'), 'Unbekannt');
});

test('trMessage: eigener Name vor dem Doppelpunkt bleibt, die Meldung dahinter wird übersetzt', () => {
  setTexts({ 'Bitte einen Wert eintragen.': 'Please enter a value.' }, 'en');
  assert.equal(trMessage('Heu: Bitte einen Wert eintragen.'), 'Heu: Please enter a value.');
  assert.equal(trMessage('Heu: unbekannt'), 'Heu: unbekannt');
});

test('Suche in den Einstellungen findet Wörter der eingestellten Sprache und weiter die deutschen', () => {
  for (const [lang, word, title] of [['en', 'tolerance', 'Almost there when loading'], ['pl', 'ZAŁADUNKU', 'Prawie u celu przy załadunku'], ['ro', 'incarcare', 'Aproape de țintă la încărcare'], ['en', 'toleranz', 'Almost there when loading']]) {
    setTexts(JSON.parse(read(`src/app/lang/${lang}.json`)));
    assert.equal(searchSettings(word).find((e) => e.id === 'load-below')?.title, title);
  }
});

test('inGerman: Rationsblatt entsteht deutsch, danach gilt wieder die eingestellte Sprache, auch nach einem Fehler', () => {
  setTexts({ Weiter: 'Continue' }, 'en');
  assert.equal(inGerman(() => tr('Weiter')), 'Weiter');
  assert.throws(() => inGerman(() => { throw new Error('x'); }));
  assert.equal(tr('Weiter'), 'Continue');
});

test('isTextOf: Erfolgsmeldung auch übersetzt erkannt', () => {
  setTexts({ '{name} eingelagert.': '{name} stored.', 'Einlagern fehlgeschlagen: {error}': 'Storing failed: {error}' }, 'en');
  assert.equal(isTextOf('Gras (1.) stored.', /eingelagert\.$/), true);
  assert.equal(isTextOf('Storing failed: x', /eingelagert\.$/), false);
  assert.equal(isTextOf('Gras stored!', /eingelagert\.$/), false);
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
