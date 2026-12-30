// Übersetzung am Gerät prüfen: Texte nebeneinander zeigen, bestätigen oder verbessern, Vorschläge als Text weitergeben.
// Nur Darstellung und Text; gespeichert und gesendet wird in translation-actions.js.
import { actionBar } from './form.js';
import { esc } from './home.js';
import { LANGUAGES, UNCHECKED, tr } from './i18n.js';

const REPO = 'https://github.com/dersauerlaender/openmixedration';
/** Längere Adressen nimmt GitHub nicht mehr an */
const MAX_URL = 7000;
/** So viele Treffer der Suche auf einmal */
const MAX_HITS = 40;

/** Begriffe, bei denen auch die Gegenprobe mit DeepL unsicher blieb; sie stehen in vielen Texten und kommen deshalb zuerst, mit Erklärung in der eingestellten Sprache */
export const UNSURE_TEXTS = {
  get Futterreste() { return tr('Was die Tiere übrig lassen.'); },
  get Ration() { return tr('Welche Futter ein Tier am Tag bekommt und wie viel davon.'); },
  get FM() { return tr('Kurz für Frischmasse: Gewicht des Futters, wie es ist, mit Wasser.'); },
  get TM() { return tr('Kurz für Trockenmasse: Gewicht des Futters ohne Wasser.'); },
  get Mischration() { return tr('Alles Futter zusammen aus dem Mischwagen.'); },
  get Mischfutter() { return tr('Fertig gemischtes Kraftfutter, zum Beispiel vom Händler.'); },
};

/** Texte, bei denen ein Fehler zu einer Fehlbeladung führen kann oder die man bei jeder Fütterung sieht; damit fängt die Prüfung an */
export const CORE_TEXTS = [
  ...Object.keys(UNSURE_TEXTS),
  'Beladung starten', 'Laden bis', 'Laden bis höchstens', 'Waage bis', 'Fehlt:', 'Noch', 'Fast am Ziel', 'Danach: {name}', 'max. erreicht', 'min. fehlt', 'über max.',
  'Schritt abschließen', 'Feinwaage', '↶ Letzte löschen', 'Eingabe korrigieren', 'Die Waage zeigt weniger als vorher. Bitte die Eingabe prüfen.',
  '{name}: {percent} zu viel geladen', '{name}: {percent} zu wenig geladen', 'Beladung abbrechen? Die Eingaben dieser Beladung gehen verloren.',
  'Entladen', 'Entladen bis', 'Komplett leer', 'Rest im Wagen', 'Fütterung speichern', 'Zuschlag', 'Futter vorlegen', 'Verwurf erfassen', 'TS messen',
];

/** Geprüfte Texte und Vorschläge einer Sprache: deutscher Text → bestätigte Übersetzung bzw. Vorschlag @typedef {{ok:Record<string, string>, fix:Record<string, string>}} TranslationCheck */
/** @returns {TranslationCheck} */
export const emptyCheck = () => ({ ok: {}, fix: {} });

/** Bestätigt gilt nur, solange die Übersetzung noch dieselbe ist; ein übernommener Vorschlag zählt als bestätigt @param {TranslationCheck} check @param {Record<string, string>} texts @returns {TranslationCheck} */
export function currentCheck(check, texts) {
  const known = Object.entries(check.fix).filter(([german]) => Object.hasOwn(texts, german));
  return {
    ok: Object.fromEntries([...Object.entries(check.ok), ...known].filter(([german, text]) => Object.hasOwn(texts, german) && texts[german] === text)),
    fix: Object.fromEntries(known.filter(([german, text]) => texts[german] !== text)),
  };
}

/** Platzhalter, die im Vorschlag fehlen @param {string} german @param {string} text */
export const missingHolders = (german, text) => [...new Set(german.match(/\{\w+\}/g) ?? [])].filter((h) => !text.includes(h));

/** Texte zur Suche: im deutschen Text oder in der Übersetzung; ohne Suche die wichtigsten @param {Record<string, string>} texts @param {string} q */
export function findTexts(texts, q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return CORE_TEXTS.filter((t) => Object.hasOwn(texts, t));
  return Object.keys(texts).filter((german) => german.toLowerCase().includes(needle) || texts[german].toLowerCase().includes(needle)).slice(0, MAX_HITS);
}

/** Ergebnis zum Weitergeben, auf Deutsch, nur Texte der App @param {{lang:string, texts:Record<string, string>, check:TranslationCheck, version:string}} o */
export function translationReport({ lang, texts, check, version }) {
  const { ok, fix } = currentCheck(check, texts);
  const fixes = Object.entries(fix).map(([german, text]) => `Deutsch: ${german}\nBisher: ${texts[german] || '(fehlt)'}\nVorschlag: ${text}`);
  const confirmed = Object.keys(ok).map((german) => `- ${german}`);
  return [
    `Übersetzung ${LANGUAGES[lang]} (${lang}), OpenMixedRation ${version}`,
    ...(fixes.length ? [`Vorschläge (${fixes.length}):`, ...fixes] : []),
    ...(confirmed.length ? [`Passt (${confirmed.length}):\n${confirmed.join('\n')}`] : []),
    `Ich stimme der Beitragsvereinbarung von OpenMixedRation zu.\nBitte weiterleiten an: ${REPO}/issues`,
  ].join('\n\n');
}

/** Adresse für eine vorausgefüllte Meldung auf GitHub, null wenn zu lang @param {string} lang @param {string} report */
export function issueUrl(lang, report) {
  const url = `${REPO}/issues/new?title=${encodeURIComponent(`Übersetzung ${LANGUAGES[lang]}`)}&body=${encodeURIComponent(report)}`;
  return url.length > MAX_URL ? null : url;
}

/** Einladung auf der Startseite, nur bei einer ungeprüften Sprache @param {string} lang @param {boolean} hidden */
export function renderTranslationTile(lang, hidden) {
  if (!UNCHECKED[lang] || hidden) return '';
  return `<section class="card">
    <h2>🌍 ${tr('Übersetzung prüfen')}</h2>
    <p>${tr('Diese Übersetzung hat noch niemand geprüft, der die Sprache spricht und füttert. Hilfst du mit? Es dauert nur wenige Minuten.')}</p>
    <div class="actions-row"><button class="secondary" data-action="translation-hide">${tr('Nicht jetzt')}</button><button class="primary" data-action="open-view" data-view="translation">${tr('Mitmachen')}</button></div>
  </section>`;
}

/** Liste der Texte @param {Record<string, string>} texts @param {TranslationCheck} check @param {string} q */
export function renderTranslationList(texts, check, q) {
  const { ok, fix } = currentCheck(check, texts);
  const rows = findTexts(texts, q);
  if (!rows.length) return `<p class="muted">${tr('Nichts gefunden.')}</p>`;
  const hints = /** @type {Record<string, string>} */ (UNSURE_TEXTS);
  const unsure = (/** @type {string} */ german) => Object.hasOwn(hints, german);
  // Ohne Suche stehen die unsicheren Begriffe oben, mit eigener Überschrift
  const head = (/** @type {string} */ german, /** @type {number} */ i) => (q.trim() ? '' : i === 0 && unsure(german) ? `<h3>${tr('Hier sind wir am unsichersten')}</h3>` : i > 0 && unsure(rows[i - 1]) && !unsure(german) ? `<h3>${tr('Danach die wichtigsten Texte beim Füttern')}</h3>` : '');
  return rows.map((german, i) => {
    const good = Object.hasOwn(ok, german);
    const better = Object.hasOwn(fix, german);
    return `${head(german, i)}<section class="card">
      <p class="muted small" lang="de">${esc(german)}</p>${unsure(german) ? `
      <p class="small">${hints[german]}</p>` : ''}
      <p><b>${esc(better ? fix[german] : texts[german] || '–')}</b></p>
      ${better ? `<p class="muted small">${tr('Bisher: {text}', { text: esc(texts[german] || '–') })}</p>` : ''}
      <div class="segmented">${texts[german] ? `<button data-action="translation-ok" data-text="${esc(german)}" class="${good ? 'on' : ''}" aria-pressed="${good}">✓ ${tr('Passt')}</button>` : ''}<button data-action="translation-edit" data-text="${esc(german)}" class="${better ? 'on' : ''}">✏️ ${tr('Verbessern')}</button></div>
    </section>`;
  }).join('');
}

/** @param {{lang:string, texts:Record<string, string>, check:TranslationCheck, q:string, version:string}} o */
export function renderTranslation({ lang, texts, check, q, version }) {
  const { ok, fix } = currentCheck(check, texts);
  const core = findTexts(texts, '');
  const done = core.filter((t) => Object.hasOwn(ok, t) || Object.hasOwn(fix, t)).length;
  const any = Object.keys(ok).length + Object.keys(fix).length > 0;
  const url = any ? issueUrl(lang, translationReport({ lang, texts, check, version })) : null;
  return `<section class="card">
      <p>${tr('Stimmt der Text, tippe auf „Passt“. Sonst tippe auf „Verbessern“.')}</p>
      <p>${tr('Du musst nicht alles prüfen: Schon ein einziger Begriff hilft. Was du nicht antippst, bleibt, wie es ist.')}</p>
      <label class="input"><span class="label">${tr('Alle Texte durchsuchen')}</span><input type="search" data-translation-search value="${esc(q)}" autocomplete="off"></label>
      <p class="muted small">${tr('Die wichtigsten Texte beim Füttern')}: ${tr('{count} von {total} geprüft', { count: done, total: core.length })}</p>
    </section>
    <div id="translation-list">${renderTranslationList(texts, check, q)}</div>
    ${any ? `<section class="card">
      <h2>${tr('Vorschläge senden')}</h2>
      <p class="small">${tr('Die App verschickt nichts von selbst. Du wählst aus, an wen es geht, zum Beispiel an den Betriebsleiter.')}</p>
      <p class="small">${tr('Mit dem Senden stimmst du der Beitragsvereinbarung zu: Alle dürfen deine Texte kostenlos nutzen, ändern und weitergeben.')}
        <a href="${REPO}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">${tr('Beitragsvereinbarung lesen')}</a></p>
      <button class="primary big" data-action="translation-share">${tr('Vorschläge senden')}</button>
      ${url ? `<p><a href="${esc(url)}" target="_blank" rel="noopener">${tr('Auf GitHub senden (öffentlich, mit Konto)')}</a></p>` : ''}
    </section>` : ''}`;
}

/** Einen Text verbessern @param {{german:string, text:string}} draft @param {string} now bisherige Übersetzung @param {string[]} problems fertig übersetzt */
export function renderTranslationEdit(draft, now, problems) {
  return `<section class="card">
      <p class="muted small" lang="de">${esc(draft.german)}</p>
      <p>${tr('Bisher: {text}', { text: esc(now || '–') })}</p>
      <label class="input"><span class="label">${tr('Dein Vorschlag')}</span><textarea class="wide-text" data-bind="text" rows="4">${esc(draft.text)}</textarea></label>
      ${/\{\w+\}/.test(draft.german) ? `<p class="muted small">${tr('In geschweiften Klammern setzt die App Namen und Mengen ein, zum Beispiel {kg}. Bitte stehen lassen.')}</p>` : ''}
      ${problems.map((p) => `<p class="message">${esc(p)}</p>`).join('')}
    </section>${actionBar({ ok: tr('Speichern'), okAction: 'translation-save', cancel: tr('Abbrechen') })}`;
}
