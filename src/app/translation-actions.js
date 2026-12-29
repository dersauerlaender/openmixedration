// Übersetzung prüfen: Eingaben merken (nur auf diesem Gerät) und auf Wunsch weitergeben. Nichts geht von selbst hinaus.
import { currentLanguage, currentTexts, tr } from './i18n.js';
import { goBack, openView, state, update } from './runtime.js';
import { currentCheck, emptyCheck, missingHolders, translationReport } from './translation-view.js';
import { APP_VERSION } from './version.js';

const key = () => `omr-translation-check-${currentLanguage()}`;
const HIDE_KEY = 'omr-translation-hidden';

/** Bisher Geprüftes in der gezeigten Sprache @returns {import('./translation-view.js').TranslationCheck} */
export function translationCheck() {
  try { return { ...emptyCheck(), ...JSON.parse(localStorage.getItem(key()) ?? '{}') }; } catch { return emptyCheck(); }
}

/** @param {(c: import('./translation-view.js').TranslationCheck) => void} change */
function changeCheck(change) {
  const check = currentCheck(translationCheck(), currentTexts());
  change(check);
  try { localStorage.setItem(key(), JSON.stringify(check)); } catch (err) { state.message = tr('Speichern fehlgeschlagen: {error}', { error: /** @type {any} */ (err)?.message ?? '' }); }
}

export const translationHidden = () => { try { return localStorage.getItem(HIDE_KEY) === currentLanguage(); } catch { return false; } };
export function hideTranslationTile() { update(() => { try { localStorage.setItem(HIDE_KEY, currentLanguage()); } catch { /* privater Modus */ } }); }

/** „Passt“ setzen oder zurücknehmen; ein eigener Vorschlag entfällt dabei @param {string} german */
export function toggleTranslationOk(german) {
  update(() => changeCheck((c) => {
    delete c.fix[german];
    if (Object.hasOwn(c.ok, german)) delete c.ok[german];
    else c.ok[german] = currentTexts()[german];
  }));
}

/** @param {string} german */
export function openTranslationEdit(german) {
  const now = currentTexts()[german] ?? '';
  update(() => openView({ kind: 'translation-edit', draft: { german, text: translationCheck().fix[german] ?? now }, problems: [] }));
}

export function saveTranslationEdit() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'translation-edit') return;
  const { german } = v.draft;
  const text = v.draft.text.trim();
  const missing = missingHolders(german, text);
  if (!text || missing.length) return update(() => { v.problems = [text ? tr('Bitte {list} stehen lassen.', { list: missing.join(', ') }) : tr('Bitte einen Text eingeben.')]; });
  update(() => changeCheck((c) => {
    delete c.ok[german];
    delete c.fix[german];
    (text === currentTexts()[german] ? c.ok : c.fix)[german] = text;
  }));
  goBack();
}

export async function shareTranslation() {
  const text = translationReport({ lang: currentLanguage(), texts: currentTexts(), check: translationCheck(), version: APP_VERSION });
  try {
    if (navigator.share) {
      await navigator.share({ title: 'OpenMixedRation', text });
      return update(() => { state.message = tr('Danke! Dein Vorschlag erscheint nach einer Prüfung mit einem der nächsten Updates.'); state.okMessage = state.message; });
    }
    await navigator.clipboard.writeText(text);
    update(() => { state.message = tr('Vorschläge kopiert. Du kannst sie jetzt in eine Nachricht einfügen.'); state.okMessage = state.message; });
  } catch (err) {
    if (/** @type {any} */ (err)?.name !== 'AbortError') update(() => { state.message = tr('Senden hat nicht geklappt.'); });
  }
}
