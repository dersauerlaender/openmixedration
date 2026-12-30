// Wetter-Hinweise: Einstellungsseite und Hinweis auf dem Startbildschirm

import { actionBar } from './form.js';
import { esc } from './home.js';
import { dateLocale, tr, trMessage } from './i18n.js';
import { formatDate } from './format.js';
import { DEFAULT_WEATHER_THRESHOLDS, DEFAULT_WIND_HEIGHT_M } from '../core/index.js';

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(x).replace('.', ',') : '');

/** @returns {Record<string, string>} */
const providerLabels = () => ({ 'open-meteo': 'Open-Meteo', 'bright-sky': 'Bright Sky (DWD)', ecowitt: tr('Eigene Station (Ecowitt)') });
const fmt1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x);
const fmt2 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(x);
const fmtCoord = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(x);

const ext = (/** @type {string} */ url, /** @type {string} */ text) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const CC_BY = ext('https://creativecommons.org/licenses/by/4.0/deed.de', 'CC BY 4.0');
/** Vorgeschriebene Quellenangabe je Dienst; die eigene Station braucht keine */
const credits = () => /** @type {Record<string, string>} */ ({
  'open-meteo': tr('Wetterdaten: {source}', { source: ext('https://open-meteo.com/', tr('Open-Meteo.com')) }),
  'bright-sky': tr('Quelle: {source}, abgerufen über {via}', { source: ext('https://www.dwd.de/', tr('Deutscher Wetterdienst')), via: ext('https://brightsky.dev/', tr('Bright Sky')) }),
});

/** Quellenangabe, gehört überall unter angezeigte Wetterwerte @param {readonly string[]} sources */
export function renderWeatherCredit(sources) {
  const list = Object.entries(credits()).filter(([s]) => sources.includes(s)).map(([, text]) => text);
  return list.length ? `<p class="muted small weather-credit">${list.join(' · ')} (${CC_BY}), ${tr('Werte zusammengefasst.')}</p>` : '';
}

/** Karte in den Einstellungen @param {{settings:any, fetchedAt?:string, error?:string, days?:number, lastDay?:string}} st days: gespeicherte Tageswerte */
export function renderWeatherCard(st) {
  const s = st.settings;
  const line = s.enabled
    ? `${tr('Ein')} · ${esc(providerLabels()[s.provider ?? ''] ?? '')}${s.provider === 'ecowitt' ? '' : ` · ${fmtCoord(s.latitude)}, ${fmtCoord(s.longitude)}`}${st.error ? ` · ${tr('letzter Abruf fehlgeschlagen: {value}', { value: esc(st.error) })}` : ''}`
    : tr('Aus');
  return `<section class="card">
    <h2>${tr('Wetter')}</h2>
    <p class="muted small help-text">${tr('Erinnert an eine TS-Prüfung bei wetteroffenen Silos, wenn es seit der letzten Fütterung viel geregnet hat oder viel verdunstet ist. Dazu speichert die App das Wetter jedes Tages für Auswertung und Diagramme.')}</p>
    <p class="small">${line}</p>
    ${st.days ? `<p class="muted small">${st.days === 1 ? tr('1 Tag gespeichert, zuletzt {date}', { date: esc(formatDate(/** @type {string} */ (st.lastDay))) }) : tr('{count} Tage gespeichert, zuletzt {date}', { count: st.days, date: esc(formatDate(/** @type {string} */ (st.lastDay))) })}</p>` : ''}
    <button class="secondary big" data-action="weather-open">${tr('Einrichten')}</button>
  </section>`;
}

const hhmm = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Ergebnis des Testknopfs @param {any} t */
function renderTestResult(t) {
  if (!t || t.loading) return '';
  if (t.error) return `<div class="message error">${esc(t.error)}</div>`;
  const c = t.check;
  const l = c.latest;
  const w = c.last24;
  const parts = (/** @type {any} */ x, /** @type {boolean} */ hour) => [tr('{value} mm Regen', { value: fmt1(x.precipitationMm) }),
    x.et0Mm !== null ? tr('{value} mm Verdunstung', { value: hour ? fmt2(x.et0Mm) : fmt1(x.et0Mm) }) : '',
    hour ? (x.sunshineMin !== null ? tr('{value} min Sonne', { value: Math.round(x.sunshineMin) }) : '') : (x.sunshineH !== null ? tr('{value} h Sonne', { value: fmt1(x.sunshineH) }) : '')].filter(Boolean).join(' · ');
  const rows = !l ? '' : t.station ? `<p class="small"><strong>${tr('Neuester Messwert:')}</strong> ${esc(hhmm(l.at))}<br><strong>${tr('Letzte 24 h:')}</strong> ${tr('{value} mm Regen', { value: fmt1(w.precipitationMm) })} · ${w.et0Mm !== null ? tr('{value} mm Verdunstung', { value: fmt1(w.et0Mm) }) : tr('keine Verdunstung (Standort oder Messwerte fehlen)')}</p>` : `<p class="small"><strong>${tr('Stunde bis {time}:', { time: esc(hhmm(l.at)) })}</strong> ${parts(l, true)}<br><strong>${tr('Letzte 24 h:')}</strong> ${parts(c.last24, false)}</p>`;
  return `<div class="message ${c.warnings.length ? 'reminder' : 'ok'}"><span>${c.warnings.length ? c.warnings.map(esc).join('<br>') : tr('✓ Verbindung in Ordnung, Werte plausibel.')}</span></div>${rows}`;
}

/** Funktionsweise und Genauigkeit des gewählten Dienstes @param {string} provider */
function renderProviderInfo(provider) {
  const t = DEFAULT_WEATHER_THRESHOLDS;
  const items = provider === 'ecowitt'
    ? [tr('Der Regen kommt vom Regenmesser deiner Station, abgerufen über die Ecowitt-Cloud. Die Station muss dafür online sein.'),
      tr('Steht die Station nicht am Silo, kann es dort anders geregnet haben. Wind, Schmutz und Schnee verfälschen die Messung.'),
      tr('Die Verdunstung (ET0) wird aus Temperatur, Luftfeuchte, Sonne, Wind und Luftdruck deiner Station berechnet. Sie gilt für kurzes Gras und ist fürs Silo nur ein Anhaltspunkt.')]
    : provider === 'bright-sky'
    ? [tr('Vergangene Stunden sind Messwerte der nächsten Wetterstation des Deutschen Wetterdienstes. Sie kann viele Kilometer entfernt sein und höher oder tiefer liegen. Örtliche Schauer kann sie verpassen oder zu viel melden.'),
      tr('Für die neueste Stunde liegt oft noch keine Messung vor. Dann steht dort ein Vorhersagewert.'),
      tr('Verdunstung liefert der Dienst nicht. Der Hinweis auf Trockenheit kommt deshalb ab {value} Stunden Sonne.', { value: fmt1(t.sunshineH) })]
    : [tr('Die Werte sind mit Wettermodellen berechnet, auch für vergangene Stunden. Am Silo selbst wird nichts gemessen.'),
      tr('Ein Modell rechnet mit Rasterflächen von etwa 2 bis 13 km. Schauer, Staulagen und Täler trifft es oft schlecht. Der Regen kann um ein Mehrfaches zu niedrig oder zu hoch sein.'),
      tr('Die Verdunstung (ET0) ist ebenfalls berechnet. Sie gilt für kurzes Gras und ist fürs Silo nur ein Anhaltspunkt.')];
  const common = [`${provider === 'ecowitt' ? tr('Gezählt wird ab der letzten Fütterung mit dem Mischwagen.') : tr('Gezählt wird ab der letzten Fütterung mit dem Mischwagen, in ganzen Stunden.')} ${tr('„Futter vorlegen“ zählt nicht.')} ${provider === 'bright-sky' ? tr('Der Hinweis auf Regen kommt ab {value} mm.', { value: fmt1(t.rainMm) }) : tr('Verdunstung wird vom Regen abgezogen: Bleiben mindestens {rain} mm übrig, kommt der Hinweis auf Regen. Ist mindestens {dry} mm mehr verdunstet als gefallen, kommt der Hinweis auf Trockenheit.', { rain: fmt1(t.rainMm), dry: fmt1(t.et0Mm) })}`,
    provider === 'ecowitt' ? tr('Abgerufen wird höchstens alle 15 Minuten. War die Station offline, kann Regen fehlen oder erst später zählen.') : tr('Die Daten sind bis zu einer Stunde alt. Fehlt ein Regenwert, zählt er als 0 mm.'),
    tr('Der TS-Gehalt ändert sich nie von selbst. Im Zweifel gelten der eigene Regenmesser und die TS-Messung.')];
  return `<details class="extras weather-info"><summary>${tr('So genau sind die Werte')}</summary><ul class="small">${[...items, ...common].map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
}

/** Einstellungsseite @param {any} draft @param {string[]} problems */
export function renderWeatherSettings(draft, problems) {
  const seg = (/** @type {string} */ value, /** @type {string} */ label) => `<button data-action="weather-provider" data-value="${value}" class="${draft.provider === value ? 'on' : ''}">${label}</button>`;
  const station = draft.provider === 'ecowitt';
  const text = (/** @type {string} */ key, /** @type {string} */ label, /** @type {string} */ attrs) => `<label class="input"><span class="label">${label}</span><input data-bind="${key}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ${attrs} value="${esc(draft[key] ?? '')}"></label>`;
  const secret = draft.showKeys ? '' : 'class="secret"';
  const stationFields = `${text('applicationKey', tr('Application Key'), secret)}${text('apiKey', 'API Key', secret)}
    <button class="secondary" data-action="weather-show-keys">${draft.showKeys ? tr('Schlüssel verbergen') : tr('👁 Schlüssel anzeigen')}</button>
    ${text('mac', tr('MAC-Adresse der Station'), 'placeholder="AA:BB:CC:DD:EE:FF"')}
    <p class="muted small">${tr('Beide Schlüssel legst du auf ecowitt.net in deinem Benutzerprofil an. Die MAC-Adresse steht dort bei der Station.')}</p>
    <label class="input"><span class="label">${tr('Höhe des Windmessers (m)')}</span><input data-bind="windHeightM" data-type="number" type="text" inputmode="decimal" placeholder="${num(DEFAULT_WIND_HEIGHT_M)}" value="${num(draft.windHeightM)}"></label>`;
  return `<section class="card form">
    <label class="check"><input type="checkbox" data-bind="enabled" data-type="check" data-rerender ${draft.enabled ? 'checked' : ''}> ${tr('Wetter einschalten')}</label>
    ${draft.enabled ? `
    <span class="label">${tr('Wetterdienst')}</span>
    <div class="segmented">${seg('open-meteo', tr('Open-Meteo'))}${seg('bright-sky', tr('Bright Sky (DWD)'))}${seg('ecowitt', tr('Eigene Station (Ecowitt)'))}</div>
    <p class="muted small">${station ? tr('Messwerte deiner Station aus der Ecowitt-Cloud, mit berechneter Verdunstung (ET0).') : draft.provider === 'bright-sky'
      ? tr('Messwerte der nächsten Station des Deutschen Wetterdienstes, nur Deutschland. Ohne Verdunstung.')
      : tr('Berechnete Modellwerte, keine Messung vor Ort. Weltweit, mit Verdunstung (ET0).')}</p>
    ${renderProviderInfo(draft.provider)}
    ${station ? stationFields : ''}<span class="label">${station ? tr('Standort der Station (für die Verdunstung)') : tr('Standort der Silos')}</span>
    <div class="silo-row">
      <label class="input"><span class="label">${tr('Breite')}</span><input data-bind="latitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.latitude)}"></label>
      <label class="input"><span class="label">${tr('Länge')}</span><input data-bind="longitude" data-type="number" type="text" inputmode="decimal" value="${num(draft.longitude)}"></label>
    </div>
    <button class="secondary" data-action="weather-locate">${tr('📍 Standort dieses Geräts verwenden')}</button>
    <button class="secondary" data-action="weather-test" ${draft.test?.loading ? 'disabled' : ''}>${draft.test?.loading ? tr('Frage ab …') : tr('🔎 Abfrage testen')}</button>
    ${renderTestResult(draft.test)}
    ${renderWeatherCredit([draft.provider])}
    <p class="muted small help-text">${station ? tr('An Ecowitt gehen nur Schlüssel, MAC-Adresse und Zeitraum, nicht der Standort. Die Schlüssel bleiben auf diesem Gerät und sind nicht Teil von Sicherung oder Abgleich. Für ein weiteres Gerät kannst du sie anzeigen, kopieren und dort eintragen.') : tr('An den Dienst gehen nur diese Koordinaten und der Zeitraum, sonst nichts. Abgerufen wird höchstens einmal pro Stunde, wenn die App offen ist.')}</p>` : ''}
    ${draft.enabled ? `<p class="muted small">${tr('Jeder abgeschlossene Tag wird mit Regen, Verdunstung und Temperatur gespeichert, soweit der Dienst sie liefert. Ältere Tage holt die App nach. Die Tageswerte sind Teil von Sicherung und Abgleich, der Standort nicht.')}</p>` : ''}
    ${problems.length ? `<div class="message error">${problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    ${actionBar({ ok: tr('Speichern'), okAction: 'weather-save', cancel: tr('Abbrechen') })}
  </section>`;
}

const signed = (/** @type {number} */ x, /** @type {(x:number)=>string} */ f) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${f(Math.abs(x))}`;

/**
 * Karte „Wetter“ in der Auswertung
 * @param {ReturnType<typeof import('../core/index.js').weatherSummary>} w @param {ReturnType<typeof import('../core/index.js').dmWithWeather>} dm
 * @param {{totalDays:number, feedName:(id:string)=>string, storageName:(id:string)=>string}} info totalDays: abgeschlossene Tage im Zeitraum
 */
export function renderWeatherReport(w, dm, info) {
  if (!w) return '';
  const tile = (/** @type {string} */ label, /** @type {string} */ value, /** @type {string} */ note = '') => `<div class="tile"><span class="label">${label}</span><strong>${value}</strong>${note ? `<span class="muted small">${note}</span>` : ''}</div>`;
  const mm = (/** @type {number|null} */ x) => (x === null ? '–' : `${fmt1(x)} mm`);
  // Saldo nur, wenn die Verdunstung für alle Tage da ist
  const balance = w.et0Mm !== null && w.et0Days === w.days ? w.rainMm - w.et0Mm : null;
  return `<section class="card weather-report">
      <h2>${tr('Wetter')}</h2>
      <div class="tiles">
        ${tile(tr('Regen'), mm(w.rainMm), (w.rainDays === 1 ? tr('1 Tag ab 1 mm') : tr('{count} Tage ab 1 mm', { count: w.rainDays })))}
        ${w.et0Mm === null ? '' : tile(tr('Verdunstung'), mm(w.et0Mm), balance === null ? tr('an {count} von {total} Tagen', { count: w.et0Days, total: w.days }) : tr('Saldo {value} mm', { value: signed(balance, fmt1) }))}
        ${w.tempMeanC === null ? '' : tile(tr('Temperatur Ø'), `${fmt1(w.tempMeanC)} °C`, tr('{from} bis {to} °C', { from: fmt1(/** @type {number} */ (w.tempMinC)), to: fmt1(/** @type {number} */ (w.tempMaxC)) }))}
        ${w.heatDays ? tile(tr('THI ab 68'), `${fmt1(w.heatHours)} h`, (w.heatDays === 1 ? tr('an 1 Tag') : tr('an {count} Tagen', { count: w.heatDays }))) : ''}
      </div>
      ${w.days < info.totalDays ? `<p class="muted small">${tr('Werte für {count} von {total} Tagen.', { count: w.days, total: info.totalDays })}</p>` : ''}
      ${dm.length ? `<h3>${tr('TS in wetteroffenen Lagern')}</h3>
      <table class="summary compact">
        <thead><tr><th>${tr('Messung')}</th><th class="num">${tr('TS')}</th><th class="num">${tr('Regen')}</th><th class="num">${tr('Verdunstung')}</th></tr></thead>
        <tbody>${dm.map((x) => `<tr><td>${esc(info.feedName(x.feedId))}<br><span class="muted small">${esc(formatDate(x.date))}${x.storageId ? ` · ${esc(info.storageName(x.storageId))}` : ''}</span></td>
          <td class="num">${fmt1(x.dmFraction * 100)}&nbsp;%<br><span class="muted small">${Math.abs(x.change) < 0.0005 ? tr('gleich') : signed(x.change * 100, fmt1)}</span></td><td class="num">${mm(x.rainMm)}</td><td class="num">${mm(x.et0Mm)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="muted small help-text">${tr('Regen und Verdunstung seit der vorigen Messung desselben Futters im selben Lager, darunter die Änderung des TS in Prozentpunkten. Schätzungen zählen nicht. Ein Strich heißt: Für mindestens einen Tag fehlt der Wert. Auch Anschnitt, Abdeckung und Futterpartie ändern den TS.')}</p>` : ''}
      ${renderWeatherCredit(w.sources)}
      <button class="link" data-action="open-weather-analysis">${tr('Verlauf als Diagramm ›')}</button>
    </section>`;
}

/**
 * Hinweis auf dem Startbildschirm, je Art zusammengefasst
 * @param {{kind:'rain'|'dry', feedId:string, storageId:string, precipitationMm:number, et0Mm:number|null, sunshineH:number|null}[]} hints
 * @param {{feed:Record<string,{name:string}>, storage:Record<string,{name:string}>}} master
 * @param {string} [source] Wetterdienst der Werte
 */
export function renderWeatherHints(hints, master, source = '') {
  if (!hints.length) return '';
  const names = (/** @type {typeof hints} */ list) => list.map((h) => `${esc(master.feed[h.feedId]?.name ?? '')} (${esc(master.storage[h.storageId]?.name ?? '')})`).join(', ');
  const bar = (/** @type {string} */ text, /** @type {typeof hints} */ list) => `<div class="message reminder"><span>${text}: ${names(list)}. ${tr('TS prüfen oder schätzen?')}</span>
    <button class="secondary" data-action="new-dm" data-feed="${esc(list[0].feedId)}" data-storage="${esc(list[0].storageId)}" data-reason="${list[0].kind === 'rain' ? 'rain' : 'sun'}">${tr('TS')} ›</button></div>`;
  const rain = hints.filter((h) => h.kind === 'rain');
  const dry = hints.filter((h) => h.kind === 'dry');
  return (rain.length ? bar(`🌧 ${tr('{mm} mm Niederschlag seit der letzten Fütterung', { mm: fmt1(rain[0].precipitationMm) })}${(rain[0].et0Mm ?? 0) >= 0.5 ? ` (${tr('{mm} mm verdunstet', { mm: fmt1(rain[0].et0Mm ?? 0) })})` : ''}`, rain) : '')
    + (dry.length ? bar(dry[0].et0Mm !== null ? `☀️ ${tr('Hohe Verdunstung seit der letzten Fütterung')} (${fmt1(dry[0].et0Mm)} mm${dry[0].precipitationMm >= 0.1 ? `, ${tr('{mm} mm Regen', { mm: fmt1(dry[0].precipitationMm) })}` : ''})` : `☀️ ${tr('{hours} Stunden Sonne seit der letzten Fütterung', { hours: fmt1(dry[0].sunshineH ?? 0) })}`, dry) : '')
    + renderWeatherCredit([source]);
}
