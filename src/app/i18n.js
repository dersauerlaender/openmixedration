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

/** Meldung oder Prüfhinweis aus dem Rechenkern oder einer Aktion bei der Anzeige übersetzen; unbekannte bleiben deutsch @param {string} text */
export const trMessage = (text) => tr(text);
