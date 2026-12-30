// Einstellungen: erste Seite als Inhaltsverzeichnis mit dem aktuellen Stand, je Bereich eine Unterseite. Nur Darstellung.

import { noticeConfirm, noticeAcceptedAt, renderNoticeText } from './use-notice.js';
import { formatPercent } from './format.js';
import { esc } from './home.js';
import { searchSettings } from './settings-search.js';
import { installState, renderUpdateBar } from './shell.js';
import { APP_VERSION } from './version.js';
import { LANGUAGES, UNCHECKED, languagePref, tr } from './i18n.js';

/** Bereiche in ihrer Reihenfolge; „feeding“ öffnet gleich die Schieber */
export const SETTINGS_SECTIONS = /** @type {const} */ ([
  { key: 'feeding', get title() { return tr('Beladen und Füttern'); } },
  { key: 'farm', get title() { return tr('Betrieb'); } },
  { key: 'sync', get title() { return tr('Abgleich und Sicherung'); } },
  { key: 'weather', get title() { return tr('Wetter'); } },
  { key: 'app', get title() { return tr('App und Anzeige'); } },
  { key: 'about', get title() { return tr('Über und Datenschutz'); } },
]);
/** @typedef {typeof SETTINGS_SECTIONS[number]['key']} SettingsSection */

/** @param {string|undefined} key */
export const settingsTitle = (key) => SETTINGS_SECTIONS.find((s) => s.key === key)?.title ?? tr('Einstellungen');

/**
 * @typedef {{backup: {days:number|null, remind:boolean}, eventCount:number, update?: {version:string, newer:boolean}|null,
 *   updateText?: string, sizeText?: string, theme: 'system'|'light'|'dark', dataMode: 'real'|'demo', syncCard?: string, weatherCard?: string, clockCard?: string, foodCard?: string, guideCard?: string,
 *   limits: import('../core/thresholds.js').Thresholds, weatherOn: boolean, conflicts: number, relay?: {connected:boolean, notice:string|null}, usage?: {enabled:boolean, count:number|null}, loading?: boolean}} SettingsInfo
 */

/** Stand eines Bereichs in einer Zeile; `warn`: dort ist etwas zu tun @param {SettingsSection} key @param {SettingsInfo} info @returns {{text:string, warn?:boolean}} */
export function sectionStatus(key, info) {
  const days = info.backup.days;
  switch (key) {
    case 'feeding': return { text: tr('Fast am Ziel ab {percent} unter Soll, Waage in {value}-kg-Stufen', { percent: formatPercent(info.limits.load.below), value: info.limits.scaleStepKg }) };
    case 'farm': return { text: tr('Höchstmengen, Richtwerte, Restfutter-Zuschlag, TS und Lagerdichte, Zeitumstellung') };
    case 'sync':
      if (info.conflicts) return { text: info.conflicts === 1 ? tr('1 Konflikt bei Stammdaten prüfen') : tr('{count} Konflikte bei Stammdaten prüfen', { count: info.conflicts }), warn: true };
      if (info.relay?.connected) return info.relay.notice ? { text: tr('Automatischer Abgleich: bitte ansehen'), warn: true } : { text: tr('Automatischer Abgleich ein') };
      return { text: days === null ? tr('Noch keine Sicherung') : days === 0 ? tr('Zuletzt gesichert: heute') : days === 1 ? tr('Zuletzt gesichert: vor 1 Tag') : tr('Zuletzt gesichert: vor {days} Tagen', { days }), warn: info.backup.remind };
    case 'weather': return { text: info.weatherOn ? tr('Ein') : tr('Aus') };
    case 'app':
      if (info.update?.newer) return { text: tr('Neue Version {date} verfügbar', { date: info.update.version }), warn: true };
      return { text: `${info.dataMode === 'demo' ? `${tr('Demo ein,')} ` : ''}${{ system: tr('Hell oder dunkel wie das System'), light: tr('Hell'), dark: tr('Dunkel') }[info.theme]}${tr(', Installation, Updates, Demo')}` };
    default: return { text: `${tr('Version {value}, Lizenz', { value: APP_VERSION })}${info.dataMode === 'demo' ? '' : tr(', Daten löschen')}` };
  }
}

/** Nutzungsprotokoll: Schalter, Anzahl, Export, Löschen @param {{enabled:boolean, count:number|null}|undefined} u */
export function renderUsageCard(u) {
  if (!u) return '';
  const seg = (v, label) => `<button data-action="usage-toggle" data-value="${v}" class="${(v === '1') === u.enabled ? 'on' : ''}">${label}</button>`;
  return `<section class="card">
      <h2>${tr('Nutzung protokollieren')}</h2>
      <div class="segmented">${seg('0', tr('Aus'))}${seg('1', tr('Ein'))}</div>
      <p class="muted small">${u.count === null ? tr('Einträge werden gezählt …') : u.count === 1 ? tr('1 Eintrag auf diesem Gerät.') : tr('{count} Einträge auf diesem Gerät.', { count: u.count })}</p>
      <p class="muted small help-text">${tr('Hilft, die App einfacher zu machen: Die App merkt sich, welche Knöpfe in welcher Ansicht getippt werden, wie weit gescrollt wird und wie lange eine Ansicht offen ist. Keine eingegebenen Werte, keine Namen. Das Protokoll bleibt auf diesem Gerät, wird nie gesendet und ist nicht Teil der Sicherung. Zum Auswerten als Datei speichern und selbst weitergeben.')}</p>
      ${u.count ? `<div class="page-actions"><button class="secondary danger" data-action="usage-clear">${tr('Löschen')}</button><button class="secondary" data-action="usage-export">${tr('Exportieren')}</button></div>` : ''}
    </section>`;
}

/** Bereiche oder, sobald etwas eingegeben ist, die Treffer @param {SettingsInfo} info @param {string} [q] */
export function renderSettingsList(info, q = '') {
  if (!q.trim()) return renderIndex(info);
  const hits = searchSettings(q, info.dataMode === 'demo');
  return hits.length ? `<section class="card settings-index">${hits.map((e) => `<button class="list-row" data-action="settings-hit" data-id="${e.id}"><span class="row-main"><strong>${esc(e.title)}</strong><span class="muted small">${esc(e.where)}</span></span><span class="muted" aria-hidden="true">›</span></button>`).join('')}</section>`
    : `<p class="muted">${tr('Nichts gefunden. Versuch ein anderes Wort, zum Beispiel „Toleranz“, „Waage“ oder „Sicherung“.')}</p>`;
}

/** @param {SettingsInfo} info */
const renderIndex = (info) => `<section class="card settings-index">${SETTINGS_SECTIONS.map((s) => {
  const st = sectionStatus(s.key, info);
  return `<button class="list-row" data-action="settings-section" data-value="${s.key}"><span class="row-main"><strong>${esc(s.title)}</strong><span class="${st.warn ? 'warn-text' : 'muted'} small">${esc(st.text)}</span></span><span class="muted" aria-hidden="true">›</span></button>`;
}).join('')}</section>`;

/** @param {SettingsInfo} info */
const farm = (info) => `${info.foodCard ?? ''}
    ${info.guideCard ?? ''}
    <section class="card">
      <h2>${tr('Zuschlag, TS und Lagerdichte')}</h2>
      <p class="muted small">${tr('Restfutter-Zuschlag für neue Rationen, wann die App ans TS-Messen erinnert und wie sie die Lagerdichte aus dem Verbrauch rechnet.')}</p>
      <button class="secondary big" data-action="thresholds-open" data-value="farm">${tr('Einstellen')}</button>
    </section>
    ${info.clockCard ?? ''}`;

/** @param {SettingsInfo} info */
function app(info) {
  const seg = (/** @type {string} */ action, /** @type {string} */ value, /** @type {string} */ label, /** @type {string} */ current) => `<button data-action="${action}" data-value="${value}" class="${current === value ? 'on' : ''}">${label}</button>`;
  const inst = installState();
  const installed = inst.state === 'standalone' || inst.state === 'elsewhere';
  return `<section class="card">
      <h2>${tr('Darstellung')}</h2>
      <div class="segmented">${seg('theme', 'system', tr('wie System'), info.theme)}${seg('theme', 'light', tr('Hell'), info.theme)}${seg('theme', 'dark', tr('Dunkel'), info.theme)}</div>
    </section>
    <section class="card">
      <h2>${tr('Sprache')} · ${tr('Language')}</h2>
      <div class="segmented wrap">${Object.entries(LANGUAGES).map(([key, name]) => seg('language', key, `${name}${UNCHECKED[key] ? ' *' : ''}`, languagePref())).join('')}</div>
      ${UNCHECKED[languagePref()] ? `<p class="message small">${UNCHECKED[languagePref()]}<br>${tr('Ungeprüfte Übersetzung: Beim Beladen im Zweifel auf Deutsch umstellen.')}</p>` : ''}
      ${languagePref() === 'de' ? '' : `<button class="secondary" data-action="open-view" data-view="translation">${tr('Übersetzung prüfen')}</button>`}
      <p class="muted small">${tr('* ungeprüft, noch nicht von einer sprachkundigen Person gegengelesen.')}</p>
      <p class="muted small">${tr('Gilt nur auf diesem Gerät. Deutsch bleiben die Versionshinweise, das Rationsblatt als PDF und die Namen von Futter und Gruppen. Zahlen stehen immer mit Komma, wie auf dem Ziffernblock.')}</p>
    </section>
    <section class="card">
      <h2>${tr('App')}</h2>
      <button class="${installed ? 'secondary' : 'primary'} big" data-action="install" ${installed ? 'disabled' : ''}>${installed ? tr('✓ App ist installiert') : tr('📲 Als App installieren')}</button>
      <p class="muted small">${esc(inst.text)}</p>
      <details class="small">
        <summary>${tr('Was bringt die Installation?')}</summary>
        <ul>
          <li>${tr('Eigenes Symbol auf dem Startbildschirm, Start ohne Browser und im Vollbild.')}</li>
          <li>${tr('Der Browser räumt die Daten einer installierten App nicht von selbst auf.')}</li>
          <li>${tr('Die App startet auch ohne Netz im Stall.')}</li>
        </ul>
        <p class="warn-text">${tr('Browser und installierte App haben getrennte Daten. Am besten zuerst installieren und dann in der App arbeiten, oder vorher eine Sicherung speichern und in der App einlesen.')}</p>
      </details>
      ${info.sizeText ? `<p class="muted small">${tr('Speicher: {value}', { value: esc(info.sizeText) })}</p>` : ''}
      <button class="secondary big" data-action="check-update">${tr('Nach Updates suchen')}</button>
      ${info.update?.newer ? renderUpdateBar(info.update, !!info.loading) : info.updateText ? `<p class="muted small">${esc(info.updateText)}</p>` : ''}
    </section>
    <section class="card">
      <h2>${tr('Daten')}</h2>
      <div class="segmented">${seg('data-mode', 'real', tr('Echte Daten'), info.dataMode)}${seg('data-mode', 'demo', tr('Demo'), info.dataMode)}</div>
      <p class="muted small">${tr('Der Demo-Modus hat eine eigene Datenbank mit einem Beispielbetrieb: Mischration mit mitgefütterten Gruppen, Ballen nach Bedarf, Heu ohne Futteraufnahme, Silo mit Maßen, Milch und Milchpreis, TS-Messungen, Verwurf und Inventur, 21 Tage bis gestern. Zum Ausprobieren, ohne die echten Daten zu berühren. Die Kopfleiste ist im Demo-Modus braun und zeigt „DEMO“.')}</p>
      ${info.dataMode === 'demo' ? `<button class="secondary big" data-action="demo-reset">${tr('Demo-Daten zurücksetzen')}</button>` : ''}
    </section>
    ${renderUsageCard(info.usage)}`;
}

/** Löschen ganz am Ende, weit weg vom Rest @param {SettingsInfo} info */
const about = (info) => `<section class="card">
      <h2>${tr('Über OpenMixedRation')}</h2>
      <p>${tr('Version')} <strong>${APP_VERSION}</strong> · ${tr('offene Fütterungsdokumentation für Milchviehbetriebe.')}</p>
      <button class="secondary" data-action="open-view" data-view="changelog">${tr('Versionshinweise')}</button>
      <p class="small">${tr('© 2026 Christian Osebold (dersauerlaender), entwickelt zusammen mit Claude (KI von Anthropic).')}</p>
      <p class="small">${tr('Open Source unter der')} <a href="https://github.com/dersauerlaender/openmixedration/blob/main/LICENSE" target="_blank" rel="noopener">${tr('GNU AGPL-3.0')}</a> ${tr('oder später. Quellcode:')} <a href="https://github.com/dersauerlaender/openmixedration" target="_blank" rel="noopener">${tr('github.com/dersauerlaender/openmixedration')}</a>${tr('. Der QR-Code beruht auf dem')} <a href="https://www.nayuki.io/page/qr-code-generator-library" target="_blank" rel="noopener">${tr('QR Code generator')}</a> ${tr('von Project Nayuki (MIT-Lizenz). Schrift:')} <a href="src/app/fonts/OFL.txt" target="_blank" rel="noopener">${tr('Atkinson Hyperlegible Next')}</a> ${tr('vom Braille Institute (SIL Open Font License).')}</p>
      <h3>${tr('Datenschutz')}</h3>
      <ul class="small">
        <li>${tr('Ab Werk bleiben alle Daten auf diesem Gerät. Es gibt kein Konto und kein Tracking.')}</li>
        <li>${tr('Weitergegeben wird nur, was du selbst als Sicherungsdatei teilst oder über einen gemeinsamen Ordner abgleichst.')}</li>
        <li>${tr('Der automatische Abgleich ist freiwillig. Nur wenn du ihn einrichtest, gehen deine Einträge verschlüsselt an den Server, den du einträgst. Dessen Betreiber kann sie nicht lesen, sieht aber IP-Adresse, Zeitpunkt und Datenmenge.')}</li>
        <li>${tr('Die Updatesuche fragt nur die Versionsnummer bei GitHub Pages ab.')}</li>
        <li>${tr('Das Wetter ist freiwillig. Nur wenn du es einschaltest, gehen die Koordinaten und der Zeitraum an den gewählten Wetterdienst (Open-Meteo oder Bright Sky), bei der eigenen Station deren Schlüssel an Ecowitt. Die gespeicherten Tageswerte enthalten keinen Standort.')}</li>
      </ul>
      <details class="small"><summary>${tr('Nutzungshinweis')}${noticeAcceptedAt() ? tr(', auf diesem Gerät bestätigt am {date}', { date: new Date(/** @type {string} */ (noticeAcceptedAt())).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) }) : ''}</summary>${renderNoticeText()}<p>${noticeConfirm()}</p></details>
      <p class="muted small">${tr('Ohne Gewähr. Bewertungen und Vorschläge zur Ration sind Rechnungen, keine Fütterungsberatung. Lass sie vor dem Füttern von einer Fachperson prüfen. Die App enthält keine Daten aus geschützten Futterwerttabellen.')}</p>
    </section>
    ${info.dataMode === 'demo' ? '' : `<section class="card">
      <h2>${tr('Alle Daten löschen')}</h2>
      <p class="muted small">${tr('Löscht alle Fütterungen, Lager und Stammdaten auf diesem Gerät. Vorher eine Sicherung speichern.')}</p>
      <button class="secondary big danger" data-action="wipe-open">${tr('Alle Daten löschen …')}</button>
    </section>`}`;

/** @param {SettingsInfo} info @param {string} [section] ohne: Suche und Inhaltsverzeichnis @param {string} [q] */
export function renderSettings(info, section, q = '') {
  if (section === 'farm') return farm(info);
  if (section === 'sync') return info.syncCard ?? '';
  if (section === 'weather') return info.weatherCard ?? '';
  if (section === 'app') return app(info);
  if (section === 'about') return about(info);
  return `<div class="settings-search"><label class="input"><span class="label">${tr('Einstellung suchen')}</span><input type="search" data-settings-search value="${esc(q)}" placeholder="${tr('z. B. Toleranz')}" autocomplete="off" enterkeyhint="search"></label></div>
    <div id="settings-list">${renderSettingsList(info, q)}</div>`;
}
