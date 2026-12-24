// Wetter-Hinweise: Einstellungsseite und Hinweis auf dem Startbildschirm

import { actionBar } from './form.js';
import { esc } from './home.js';
import { DEFAULT_WEATHER_THRESHOLDS } from '../core/index.js';

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(x).replace('.', ',') : '');

const PROVIDER_LABELS = { 'open-meteo': 'Open-Meteo', 'bright-sky': 'Bright Sky (DWD)' };
const fmt1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const fmt2 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const fmtCoord = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(x);

/** Karte in den Einstellungen @param {{settings:any, fetchedAt?:string, error?:string}} st */
export function renderWeatherCard(st) {
  const s = st.settings;
  const line = s.enabled
    ? `Ein · ${esc(PROVIDER_LABELS[/** @type {keyof typeof PROVIDER_LABELS} */ (s.provider)] ?? '')} · ${fmtCoord(s.latitude)}, ${fmtCoord(s.longitude)}${st.error ? ` · letzter Abruf fehlgeschlagen: ${esc(st.error)}` : ''}`
    : 'Aus';
  return `<section class="card">
    <h2>Wetter-Hinweise</h2>
    <p class="muted small help-text">Erinnert an eine TS-Prüfung bei wetteroffenen Silos, wenn es seit der letzten Fütterung viel geregnet hat oder viel verdunstet ist.</p>
    <p class="small">${line}</p>
    <button class="secondary big" data-action="weather-open">Einrichten</button>
  </section>`;
}

const hhmm = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Ergebnis des Testknopfs @param {any} t */
function renderTestResult(t) {
  if (!t || t.loading) return '';
  if (t.error) return `<div class="message error">${esc(t.error)}</div>`;
  const c = t.check;
  const l = c.latest;
  const w = c.last24;
  const parts = (/** @type {any} */ x, /** @type {boolean} */ hour) => [`${fmt1(x.precipitationMm)} mm Regen`,
    x.et0Mm !== null ? `${hour ? fmt2(x.et0Mm) : fmt1(x.et0Mm)} mm Verdunstung` : '',
    hour ? (x.sunshineMin !== null ? `${Math.round(x.sunshineMin)} min Sonne` : '') : (x.sunshineH !== null ? `${fmt1(x.sunshineH)} h Sonne` : '')].filter(Boolean).join(' · ');
  const rows = l ? `<p class="small"><strong>Stunde bis ${esc(hhmm(l.at))}:</strong> ${parts(l, true)}<br><strong>Letzte 24 h:</strong> ${parts(c.last24, false)}</p>` : '';
  return `<div class="message ${c.warnings.length ? 'reminder' : 'ok'}"><span>${c.warnings.length ? c.warnings.map(esc).join('<br>') : '✓ Verbindung in Ordnung, Werte plausibel.'}</span></div>${rows}`;
}

/** Funktionsweise und Genauigkeit des gewählten Dienstes @param {string} provider */
function renderProviderInfo(provider) {
  const t = DEFAULT_WEATHER_THRESHOLDS;
  const items = provider === 'bright-sky'
    ? ['Vergangene Stunden sind Messwerte der nächsten Wetterstation des Deutschen Wetterdienstes. Sie kann viele Kilometer entfernt sein und höher oder tiefer liegen. Örtliche Schauer kann sie verpassen oder zu viel melden.',
      'Für die neueste Stunde liegt oft noch keine Messung vor. Dann steht dort ein Vorhersagewert.',
      `Verdunstung liefert der Dienst nicht. Der Hinweis auf Trockenheit kommt deshalb ab ${fmt1(t.sunshineH)} Stunden Sonne.`]
    : ['Die Werte sind mit Wettermodellen berechnet, auch für vergangene Stunden. Am Silo selbst wird nichts gemessen.',
      'Ein Modell rechnet mit Rasterflächen von etwa 2 bis 13 km. Schauer, Staulagen und Täler trifft es oft schlecht. Der Regen kann um ein Mehrfaches zu niedrig oder zu hoch sein.',
      `Die Verdunstung ist ebenfalls berechnet. Der Hinweis auf Trockenheit kommt ab ${fmt1(t.et0Mm)} mm.`];
  const common = [`Gezählt wird ab der letzten Fütterung mit dem Mischwagen, in ganzen Stunden. „Futter vorlegen“ zählt nicht. Der Hinweis auf Regen kommt ab ${fmt1(t.rainMm)} mm.`,
    'Die Daten sind bis zu einer Stunde alt. Fehlt ein Regenwert, zählt er als 0 mm.',
    'Der TS-Gehalt ändert sich nie von selbst. Im Zweifel gelten der eigene Regenmesser und die TS-Messung.'];
  return `<details class="extras weather-info"><summary>So genau sind die Werte</summary><ul class="small">${[...items, ...common].map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
}

/** Einstellungsseite @param {any} draft @param {string[]} problems */
export function renderWeatherSettings(draft, problems) {
  const seg = (/** @type {string} */ value, /** @type {string} */ label) => `<button data-action="weather-provider" data-value="${value}" class="${draft.provider === value ? 'on' : ''}">${label}</button>`;
  return `<section class="card form">
    <label class="check"><input type="checkbox" data-bind="enabled" data-type="check" data-rerender ${draft.enabled ? 'checked' : ''}> Wetter-Hinweise einschalten</label>
    ${draft.enabled ? `
    <span class="label">Wetterdienst</span>
    <div class="segmented">${seg('open-meteo', 'Open-Meteo')}${seg('bright-sky', 'Bright Sky (DWD)')}</div>
    <p class="muted small">${draft.provider === 'bright-sky'
      ? 'Messwerte der nächsten Station des Deutschen Wetterdienstes, nur Deutschland. Ohne Verdunstung.'
      : 'Berechnete Modellwerte, keine Messung vor Ort. Weltweit, mit Verdunstung (ET0).'}</p>
    ${renderProviderInfo(draft.provider)}
    <span class="label">Standort der Silos</span>
    <div class="silo-row">
      <label class="input"><span class="label">Breite</span><input data-bind="latitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.latitude)}"></label>
      <label class="input"><span class="label">Länge</span><input data-bind="longitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.longitude)}"></label>
    </div>
    <button class="secondary" data-action="weather-locate">📍 Standort dieses Geräts verwenden</button>
    <button class="secondary" data-action="weather-test" ${draft.test?.loading ? 'disabled' : ''}>${draft.test?.loading ? 'Frage ab …' : '🔎 Abfrage testen'}</button>
    ${renderTestResult(draft.test)}
    <p class="muted small help-text">An den Dienst gehen nur diese Koordinaten und der Zeitraum seit der letzten Fütterung, sonst nichts. Abgerufen wird höchstens einmal pro Stunde, wenn der Startbildschirm offen ist.</p>` : ''}
    ${problems.length ? `<div class="message error">${problems.map(esc).join('<br>')}</div>` : ''}
    ${actionBar({ ok: 'Speichern', okAction: 'weather-save', cancel: 'Abbrechen' })}
  </section>`;
}

/**
 * Hinweis auf dem Startbildschirm, je Art zusammengefasst
 * @param {{kind:'rain'|'dry', feedId:string, storageId:string, precipitationMm:number, et0Mm:number|null, sunshineH:number|null}[]} hints
 * @param {{feed:Record<string,{name:string}>, storage:Record<string,{name:string}>}} master
 */
export function renderWeatherHints(hints, master) {
  if (!hints.length) return '';
  const names = (/** @type {typeof hints} */ list) => list.map((h) => `${esc(master.feed[h.feedId]?.name ?? '')} (${esc(master.storage[h.storageId]?.name ?? '')})`).join(', ');
  const bar = (/** @type {string} */ text, /** @type {typeof hints} */ list) => `<div class="message reminder"><span>${text}: ${names(list)}. TS prüfen oder schätzen?</span>
    <button class="secondary" data-action="new-dm" data-feed="${esc(list[0].feedId)}" data-storage="${esc(list[0].storageId)}">TS ›</button></div>`;
  const rain = hints.filter((h) => h.kind === 'rain');
  const dry = hints.filter((h) => h.kind === 'dry');
  return (rain.length ? bar(`🌧 ${fmt1(rain[0].precipitationMm)} mm Niederschlag seit der letzten Fütterung`, rain) : '')
    + (dry.length ? bar(dry[0].et0Mm !== null ? `☀️ Hohe Verdunstung seit der letzten Fütterung (${fmt1(dry[0].et0Mm)} mm)` : `☀️ ${fmt1(dry[0].sunshineH ?? 0)} Stunden Sonne seit der letzten Fütterung`, dry) : '');
}
