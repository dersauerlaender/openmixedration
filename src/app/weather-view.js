// Wetter-Hinweise: Einstellungsseite und Hinweis auf dem Startbildschirm

import { esc } from './home.js';

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(x).replace('.', ',') : '');

const PROVIDER_LABELS = { 'open-meteo': 'Open-Meteo', 'bright-sky': 'Bright Sky (DWD)' };
const fmt1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const fmtCoord = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(x);

/** Karte in den Einstellungen @param {{settings:any, fetchedAt?:string, error?:string}} st */
export function renderWeatherCard(st) {
  const s = st.settings;
  const line = s.enabled
    ? `Ein · ${esc(PROVIDER_LABELS[/** @type {keyof typeof PROVIDER_LABELS} */ (s.provider)] ?? '')} · ${fmtCoord(s.latitude)}, ${fmtCoord(s.longitude)}${st.error ? ` · letzter Abruf fehlgeschlagen: ${esc(st.error)}` : ''}`
    : 'Aus';
  return `<section class="card">
    <h2>Wetter-Hinweise</h2>
    <p class="muted small">Erinnert an eine TS-Prüfung bei wetteroffenen Silos, wenn es seit der letzten Fütterung viel geregnet hat oder viel verdunstet ist.</p>
    <p class="small">${line}</p>
    <button class="secondary big" data-action="weather-open">Einrichten</button>
  </section>`;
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
      ? 'Messwerte und Analysen des Deutschen Wetterdienstes, nur Deutschland. Ohne Verdunstung; für Trockenheit zählt die Sonnenscheindauer.'
      : 'Weltweit, Modell- und Messdaten, mit Verdunstung (ET0). Kostenlos und ohne Konto.'}</p>
    <span class="label">Standort der Silos</span>
    <div class="silo-row">
      <label class="input"><span class="label">Breite</span><input data-bind="latitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.latitude)}"></label>
      <label class="input"><span class="label">Länge</span><input data-bind="longitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.longitude)}"></label>
    </div>
    <button class="secondary" data-action="weather-locate">📍 Standort dieses Geräts verwenden</button>
    <p class="muted small">An den Dienst gehen nur diese Koordinaten und der Zeitraum seit der letzten Fütterung, sonst nichts. Abgerufen wird höchstens einmal pro Stunde, wenn der Startbildschirm offen ist.</p>` : ''}
    ${problems.length ? `<div class="message error">${problems.map(esc).join('<br>')}</div>` : ''}
    <button class="primary big" data-action="weather-save">Speichern</button>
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
