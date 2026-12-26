// Einstellungen dieses Geräts: Darstellung (hell, dunkel, wie das System) und Datenmodus (echte Daten oder Demo).
// Beides liegt in localStorage, weil es vor dem Öffnen der Datenbank feststehen muss.

const THEME_KEY = 'omr-theme';
const MODE_KEY = 'omr-dataMode';

/** @returns {'system'|'light'|'dark'} */
export function themePref() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

/** @param {'system'|'light'|'dark'} pref */
export function setThemePref(pref) {
  try {
    if (pref === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch { /* privater Modus: nur für diese Sitzung */ }
  applyTheme();
}

/** Schlüssel (für localKey): Rationen lieber in der Maske anlegen; gilt auch für andere Eingabehilfen ohne eigene Wahl */
export const RATION_AS_FORM = 'rationAsForm';

const ECM_KEY = 'omr-iofcEcm';
let ecmNow = /** @type {boolean|undefined} */ (undefined);
/** IOFC mit ECM statt Milch zeigen; je Gerät gemerkt */
export function iofcEcmPref() {
  if (ecmNow === undefined) { try { ecmNow = localStorage.getItem(ECM_KEY) === '1'; } catch { ecmNow = false; } }
  return ecmNow;
}
/** @param {boolean} on */
export function setIofcEcm(on) {
  ecmNow = on;
  try { if (on) localStorage.setItem(ECM_KEY, '1'); else localStorage.removeItem(ECM_KEY); } catch { /* privater Modus: nur für diese Sitzung */ }
}

const SIMPLE_KEY = 'omr-simpleView';

/** Einfachansicht beim Beladen und Entladen (Standard: an) */
export function simpleViewPref() {
  try { return localStorage.getItem(SIMPLE_KEY) !== '0'; } catch { return true; }
}

/** @param {boolean} on */
export function setSimpleViewPref(on) {
  try {
    if (on) localStorage.removeItem(SIMPLE_KEY);
    else localStorage.setItem(SIMPLE_KEY, '0');
  } catch { /* privater Modus: nur für diese Sitzung */ }
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');

/** Darstellung auf das Dokument anwenden (data-theme, color-scheme, Farbe der Browserleiste) */
export function applyTheme() {
  const pref = themePref();
  const dark = pref === 'dark' || (pref === 'system' && systemDark.matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', DATA_MODE === 'demo' ? '#7a5200' : dark ? '#1d2621' : '#2f5d3a');
}
systemDark.addEventListener?.('change', () => { if (themePref() === 'system') applyTheme(); });

/** @type {'real'|'demo'} */
export const DATA_MODE = (() => {
  try { return localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real'; } catch { return 'real'; }
})();

/** Datenmodus wechseln; wirkt nach dem Neuladen @param {'real'|'demo'} mode */
export function setDataMode(mode) {
  try {
    if (mode === 'demo') localStorage.setItem(MODE_KEY, 'demo');
    else localStorage.removeItem(MODE_KEY);
  } catch { /* egal */ }
}

/** Name der Datenbank: Demo und echte Daten sind vollständig getrennt */
export const DB_NAME = DATA_MODE === 'demo' ? 'omr-demo' : 'omr-main';

/** Schlüssel in localStorage, im Demo-Modus getrennt von den echten Daten @param {string} name */
export const localKey = (name) => (DATA_MODE === 'demo' ? `omr-demo-${name}` : `omr-${name}`);
