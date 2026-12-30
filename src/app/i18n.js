// Sprache der Oberfläche, je Gerät. Schlüssel ist der deutsche Text selbst: Fehlt eine Übersetzung, erscheint Deutsch.
// Die Übersetzungen liegen als einfache Listen in lang/<Sprache>.json (Anleitung: docs/uebersetzen.md).
// `tr` erst beim Zeichnen aufrufen, nie beim Laden eines Moduls: Vorher ist die Sprache noch nicht da.

const KEY = 'omr-language';

/** Wählbare Sprachen, jeweils in ihrer eigenen Sprache benannt; Deutsch braucht keine Datei */
export const LANGUAGES = /** @type {Record<string, string>} */ ({ de: 'Deutsch', en: 'English', pl: 'Polski', ro: 'Română' });

/** Noch von niemandem gegengelesen, der die Sprache spricht und füttert: Hinweis bei der Auswahl, in der Sprache selbst und auf Deutsch */
export const UNCHECKED = /** @type {Record<string, string>} */ ({
  en: 'Unchecked translation. If in doubt, switch to German and ask.',
  pl: 'Tłumaczenie niesprawdzone. W razie wątpliwości przełącz na niemiecki i zapytaj.',
  ro: 'Traducere neverificată. Dacă ai îndoieli, treci pe germană și întreabă.',
});

/** @type {Record<string, string>} */
let texts = {};
let current = 'de';

/** Schreibweise von Wochentagen und Daten (nicht von Zahlen, die bleiben deutsch); Englisch mit 24 Stunden und Tag vor Monat */
export const dateLocale = () => ({ de: 'de-DE', en: 'en-GB' }[current] ?? current);

/** Gerade gezeigte Sprache und ihre Texte (deutscher Text → Übersetzung) */
export const currentLanguage = () => current;
export const currentTexts = () => texts;

/** Gewählte Sprache dieses Geräts */
export function languagePref() {
  try {
    const v = localStorage.getItem(KEY) ?? 'de';
    return Object.hasOwn(LANGUAGES, v) ? v : 'de';
  } catch {
    return 'de';
  }
}

/** Etwas auf Deutsch erzeugen, egal welche Sprache eingestellt ist (Rationsblatt als PDF) @template T @param {() => T} make @returns {T} */
export function inGerman(make) {
  const was = texts, lang = current;
  setTexts({});
  try { return make(); } finally { setTexts(was, lang); }
}

/** @param {Record<string, string>} list deutscher Text → Übersetzung @param {string} [lang] */
export function setTexts(list, lang = 'de') { texts = list; current = lang; }

/** Übersetzungen der gewählten Sprache laden. Geht das nicht, bleibt die App deutsch und benutzbar. */
export async function loadLanguage() {
  const lang = languagePref();
  if (lang === 'de') return setTexts({});
  try {
    const res = await fetch(new URL(`./lang/${lang}.json`, import.meta.url));
    if (!res.ok) throw new Error(String(res.status));
    setTexts(await res.json(), lang);
  } catch (err) {
    setTexts({});
    console.warn('Übersetzung nicht geladen:', err);
  }
}

/** Sprache wählen und laden @param {string} lang */
export async function setLanguage(lang) {
  try {
    if (lang === 'de') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, lang);
  } catch { /* privater Modus: bleibt bei der bisherigen Sprache */ }
  await loadLanguage();
}

/**
 * Text in der gewählten Sprache. Platzhalter in geschweiften Klammern: tr('Danach: {name}', { name }).
 * Escaped nichts: Werte vom Nutzer vorher mit `esc` behandeln, wenn das Ergebnis in HTML landet.
 * @param {string} german @param {Record<string, string|number>} [values]
 */
export function tr(german, values) {
  const text = (Object.hasOwn(texts, german) && texts[german]) || german;
  return values ? text.replace(/\{(\w+)\}/g, (all, name) => (Object.hasOwn(values, name) ? String(values[name]) : all)) : text;
}

const escapeRegExp = (/** @type {string} */ s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

/**
 * Meldung oder Prüfhinweis aus dem Rechenkern oder einer Aktion bei der Anzeige übersetzen; unbekannte bleiben deutsch.
 * Meldungen mit Werten stehen in den Sprachdateien mit nummerierten Platzhaltern: „Schritt {1}: Die Menge darf nicht negativ sein.“
 * @param {string} text
 */
export function trMessage(text) {
  if (Object.hasOwn(texts, text) || current === 'de') return tr(text);
  for (const key of Object.keys(texts)) {
    if (!texts[key] || !key.includes('{1}')) continue;
    const m = new RegExp(`^${escapeRegExp(key).replace(/\{\d\}/g, '(.*)')}$`, 's').exec(text);
    if (m) return tr(key, Object.fromEntries([...key.matchAll(/\{(\d)\}/g)].map((h, i) => [h[1], m[i + 1]])));
  }
  // „Gras 1. Schnitt: Meldung“: Der eigene Name davor bleibt, wie er ist
  const at = text.indexOf(': ');
  if (at < 0) return text;
  return text.slice(0, at + 2) + trMessage(text.slice(at + 2));
}

/**
 * Ist `message` die Übersetzung eines deutschen Textes, auf den `german` passt? Für Meldungen, die schon übersetzt gespeichert sind.
 * @param {string} message @param {RegExp} german
 */
export const isTextOf = (message, german) => Object.entries(texts).some(([de, text]) => text && german.test(de)
  && new RegExp(`^${escapeRegExp(text).replace(/\{\w+\}/g, '.*')}$`, 's').test(message));
