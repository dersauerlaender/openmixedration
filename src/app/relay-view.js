// Automatischer Abgleich über einen Vermittlungsserver: Karte in den Einstellungen, Einrichten, Betriebscode, Hinweis. Nur Darstellung.

import { esc } from './home.js';
import { actionBar } from './form.js';
import { tr, trMessage } from './i18n.js';

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const entries = (/** @type {number} */ n) => (n === 1 ? tr('1 Eintrag') : tr('{count} Einträge', { count: n }));

/** @typedef {{demo:boolean, connected:boolean, host:string, secure:boolean, running:boolean, permission:string, pending:number, notice:string|null, lastOkAt?:string, error?:string, clockDriftMs?:number|null, unreadable?:number, conflicts?:number, errorKind?:string, searching?:boolean, searchable?:boolean, canScan?:boolean}} RelayInfo */

/** Text zum Hinweis @param {RelayInfo} info */
function noticeText(info) {
  const minutes = Math.round(Math.abs(info.clockDriftMs ?? 0) / 60_000);
  return {
    permission: tr('Der Abgleich braucht einmal die Erlaubnis, auf dein lokales Netz zuzugreifen.'),
    farmRenewed: tr('Dein Betrieb hat einen neuen Betriebscode. Bitte dieses Gerät damit neu verbinden. Deine Einträge bleiben hier und werden danach abgeglichen.'),
    unknownFarm: tr('Der Server kennt deinen Betrieb nicht mehr.'),
    newerFormat: tr('Ein anderes Gerät hat eine neuere App-Version. Bitte diese App aktualisieren, dann kommen die übrigen Einträge an.'),
    clock: `${(info.clockDriftMs ?? 0) > 0 ? tr('Die Uhr dieses Geräts geht {count} Minuten vor.', { count: minutes }) : tr('Die Uhr dieses Geräts geht {count} Minuten nach.', { count: minutes })} ${tr('Bitte stellen, sonst kann bei Stammdaten die falsche Änderung gelten.')}`,
    stale: tr('Seit über 24 Stunden kein Abgleich, {entries} noch nicht gesendet.', { entries: entries(info.pending) }),
  }[info.notice ?? ''] ?? '';
}

/** Bei jeder Veröffentlichung aus `server/` gepackt (tools/pack-server.js) */
const SERVER_ZIP = 'server/openmixedration-server.zip';

/** Hinweis auf der Startseite @param {RelayInfo} info */
export function renderRelayNotice(info) {
  if (!info.connected || !info.notice) return '';
  const button = info.notice === 'permission' ? `<button class="primary" data-action="relay-sync">${tr('Zugriff erlauben')}</button>`
    : ['farmRenewed', 'unknownFarm', 'stale'].includes(info.notice) ? `<button class="secondary" data-action="open-settings" data-section="sync">${tr('Ansehen')}</button>` : '';
  return `<div class="message reminder relay-notice"><span>${esc(noticeText(info))}</span>${button}</div>`;
}

/** Karte in den Einstellungen @param {RelayInfo|undefined} info */
export function renderRelayCard(info) {
  if (!info) return '';
  const head = `<h2>${tr('Automatischer Abgleich')}</h2>`;
  if (info.demo) return `<section class="card">${head}<p class="muted">${tr('Im Demo-Modus aus.')}</p></section>`;
  if (!info.connected) {
    return `<section class="card">${head}
      <p class="muted">${tr('Hält Handy und PC über einen eigenen kleinen Server auf demselben Stand. Der Server bekommt nur verschlüsselte Einträge und kann sie nicht lesen. Füttern geht weiter ohne Netz.')}</p>
      ${info.canScan ? `<button class="primary big" data-action="relay-scan">${tr('QR-Code scannen')}</button>` : ''}
      <div class="page-actions">
        <button class="secondary big" data-action="relay-setup" data-mode="join">${tr('Mit Betrieb verbinden')}</button>
        <button class="${info.canScan ? 'secondary' : 'primary'} big" data-action="relay-setup" data-mode="create">${tr('Neu einrichten')}</button>
      </div>
      <p class="muted small help-text">${tr('„Neu einrichten“ auf dem ersten Gerät. Es zeigt danach einen Betriebscode. Mit ihm verbindest du die weiteren Geräte.')}${info.canScan ? ` ${tr('Schneller geht es mit dem QR-Code: beim ersten Gerät vom Server-PC, danach von einem verbundenen Gerät.')}` : ''}</p>
      <details class="small">
        <summary>${tr('Noch kein Server? So wird ein Windows-PC dazu')}</summary>
        <ol>
          <li>${tr('Diese App am PC öffnen, z. B. am Stall-PC, und hier herunterladen.')}</li>
          <li>${tr('Rechtsklick auf die ZIP-Datei → „Alle extrahieren“, dann im neuen Ordner „start-windows.bat“ öffnen. Der Server installiert sich, danach kann der Ordner weg. Warnt Windows vor einer unbekannten App: „Weitere Informationen“ → „Trotzdem ausführen“.')}</li>
          <li>${tr('Fehlt PHP, bietet der Server die Installation an. Fragt die Firewall, nur „Private Netzwerke“ erlauben.')}</li>
          <li>${tr('Im Browser öffnet sich die Startseite. Dort „Diesen PC einrichten“ wählen. Danach zeigt die App am PC den QR-Code für die Handys.')}</li>
          <li>${tr('Der Server läuft als Symbol neben der Uhr, eventuell hinter dem Pfeil: grün heißt läuft, rot heißt läuft nicht. Ein Klick darauf öffnet das Menü. Dort „Mit Windows starten“ wählen, dann startet er nach jeder Windows-Anmeldung von selbst. Der PC muss an sein.')}</li>
        </ol>
        <a class="button secondary big" href="${SERVER_ZIP}" download>${tr('Server herunterladen')}</a>
      </details>
    </section>`;
  }
  const extra = [
    info.unreadable ? info.unreadable === 1 ? tr('1 Paket war nicht lesbar und wurde übersprungen.') : tr('{count} Pakete waren nicht lesbar und wurden übersprungen.', { count: info.unreadable }) : '',
    info.conflicts ? tr('{value} mit gleicher ID, aber anderem Inhalt nicht übernommen.', { value: entries(info.conflicts) }) : '',
  ].filter(Boolean).join(' ');
  return `<section class="card">${head}
    ${info.notice ? `<div class="message reminder relay-notice"><span>${esc(noticeText(info))}</span>${info.notice === 'permission' ? `<button class="primary" data-action="relay-sync">${tr('Zugriff erlauben')}</button>` : info.notice === 'unknownFarm' ? `<button class="primary" data-action="relay-setup" data-mode="create">${tr('Neu anlegen')}</button>` : ''}</div>` : ''}
    ${info.notice === 'farmRenewed' ? `${info.canScan ? `<button class="primary big" data-action="relay-scan">${tr('QR-Code scannen')}</button>` : ''}<button class="${info.canScan ? 'secondary' : 'primary'} big" data-action="relay-setup" data-mode="join">${tr('Neu verbinden')}</button>` : ''}
    <p><strong>${info.searching ? tr('Sucht den Server im WLAN …') : info.running ? tr('Gleicht gerade ab …') : info.lastOkAt ? tr('Zuletzt abgeglichen {value}', { value: esc(when(info.lastOkAt)) }) : tr('Noch nicht abgeglichen')}</strong><br>
      <span class="muted small">${info.pending ? tr('{value} noch nicht gesendet', { value: entries(info.pending) }) : tr('Alles gesendet')} · ${tr('Server {value}', { value: esc(info.host) })}</span></p>
    ${info.error && !info.running && !info.searching && info.notice !== 'farmRenewed' ? `<p class="warn-text small">${esc(info.error)}</p>` : ''}
    ${extra ? `<p class="warn-text small">${esc(extra)}</p>` : ''}
    ${info.notice === 'farmRenewed' ? '' : `<button class="primary big" data-action="relay-sync" ${info.running || info.searching ? 'disabled' : ''}>${tr('Jetzt abgleichen')}</button>`}
    ${info.searchable && info.errorKind === 'unreachable' ? `<button class="secondary big" data-action="relay-search" ${info.running || info.searching ? 'disabled' : ''}>${tr('Server suchen')}</button>` : ''}
    <div class="page-actions">
      <button class="secondary big" data-action="relay-disconnect">${tr('Beenden')}</button>
      <button class="secondary big" data-action="relay-code">${tr('Betriebscode')}</button>
    </div>
    <details class="small">
      <summary>${tr('Gerät verloren oder Server aufräumen')}</summary>
      <p><strong>${tr('Gerät verloren:')}</strong> ${tr('Du bekommst einen neuen Betriebscode. Das verlorene Gerät sieht über den Server keine neuen Einträge mehr und kann dort nichts mehr ändern. Die übrigen Geräte verbindest du neu.')}</p>
      <p><strong>${tr('Nutzt du auch den Ordnerabgleich?')}</strong> ${tr('Der neue Code gilt dafür nicht. Entferne das verlorene Gerät auch dort, z. B. in Syncthing auf allen anderen Geräten. Sonst bekommt es weiter alle Einträge.')}</p>
      <button class="secondary big" data-action="relay-renew">${tr('Neuer Betriebscode')}</button>
      <p><strong>${tr('Daten auf dem Server löschen:')}</strong> ${tr('beendet den Abgleich auf allen Geräten. Die Daten auf den Geräten bleiben.')}</p>
      <button class="secondary big danger" data-action="relay-delete">${tr('Auf dem Server löschen')}</button>
    </details>
    ${info.secure ? '' : `<details class="small">
      <summary>${tr('Server auf dem Windows-PC aktualisieren')}</summary>
      <p>${tr('Der Server aktualisiert sich selbst. Im Menü des Symbols neben der Uhr steht „Jetzt nach Updates suchen“.')}</p>
      <p>${tr('Fehlt dieser Menüpunkt oder läuft noch ein schwarzes Fenster, ist der Server älter. Dann einmal am Server-PC herunterladen, die ZIP-Datei entpacken und darin „start-windows.bat“ öffnen. Der neue Server beendet den alten und übernimmt alles, die Geräte bleiben verbunden.')}</p>
      <a class="button secondary big" href="${SERVER_ZIP}" download>${tr('Server herunterladen')}</a>
    </details>`}
    <p class="muted small help-text">${tr('Läuft beim Start, kurz nach jeder Änderung und jede Minute, solange die App offen ist. Die Sicherung als Datei bleibt nötig: Auch ein Storno wird abgeglichen.')}${info.secure ? '' : ` ${tr('Hat der PC eine neue Adresse bekommen, sucht die App ihn im WLAN, höchstens einmal pro Stunde. Die Verbindung im eigenen Netz läuft ohne https, der Inhalt der Einträge ist trotzdem verschlüsselt.')}`}</p>
  </section>`;
}

/** Einrichten oder verbinden @param {any} v @param {{eventCount:number}} info */
export function renderRelaySetup(v, info) {
  const join = v.mode === 'join';
  const d = v.draft;
  return `<section class="card">
    <h2>${join ? tr('Mit Betrieb verbinden') : tr('Abgleich einrichten')}</h2>
    ${v.problems.length ? `<div class="message">${v.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    ${v.given ? `<p>${tr('Die Angaben sind schon eingetragen. Ist das dein Server, dann tippe auf „{button}“.', { button: join ? tr('Verbinden') : tr('Einrichten') })}</p>` : ''}
    <div class="form">
      <label class="input"><span class="label">${tr('Adresse des Servers')}</span>
        <input data-bind="url" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="z. B. 192.168.1.20:8787" value="${esc(d.url ?? '')}"></label>
      ${join
        ? `<label class="input"><span class="label">${tr('Betriebscode (28 Zeichen)')}</span>
        <input data-bind="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${tr('XXXX-XXXX-…')}" value="${esc(d.code ?? '')}"></label>
        <p class="muted small">${tr('Steht am anderen Gerät unter Einstellungen → Abgleich und Sicherung → Betriebscode.')}</p>`
        : `<label class="input"><span class="label">${tr('Einladungscode')}</span>
        <input data-bind="invite" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(d.invite ?? '')}"></label>
        <p class="muted small">${tr('Steht auf der Startseite des Servers. Er wird nur dieses eine Mal gebraucht.')}</p>`}
      ${join && info.eventCount ? `<p class="warn-text small">${tr('Auf diesem Gerät sind schon {count}. Sie werden zusammengeführt.', { count: entries(info.eventCount) })}</p><button class="secondary big" data-action="backup-save">${tr('Vorher Sicherung speichern')}</button>` : ''}
    </div>
    <p class="muted small">${tr('Fragt der Browser nach dem Zugriff auf Geräte im lokalen Netz, bitte erlauben. Im eigenen Netz geht das mit Chrome und Edge.')}</p>
    ${actionBar({ ok: v.busy ? tr('Verbindet …') : join ? tr('Verbinden') : tr('Einrichten'), okAction: 'relay-connect', cancel: tr('Abbrechen'), disabled: v.busy })}
  </section>`;
}

/** Betriebscode zeigen @param {string} code @param {{fresh?:boolean, renewed?:boolean, qr?:string}} o qr: fertiges SVG, renewed: ersetzt einen alten Code */
export function renderFarmCode(code, o) {
  return `<section class="card">
    <h2>${tr('Betriebscode')}</h2>
    ${o.fresh ? `<p>${o.renewed ? tr('Das ist dein neuer Betriebscode, der alte gilt nicht mehr.') : tr('Der Abgleich ist eingerichtet.')} <strong>${tr('Bitte den Code jetzt aufschreiben')}</strong> ${tr('und sicher aufbewahren.')}</p>${o.renewed ? `<p>${tr('Danach die übrigen Geräte neu verbinden: dort Einstellungen → Automatischer Abgleich.')}</p>` : ''}` : ''}
    <p class="farm-code">${code.split('-').map((g) => `<span>${esc(g)}</span>`).join('')}</p>
    ${o.qr ? `<div class="join-qr">${o.qr}</div><p class="muted small">${tr('Am neuen Gerät: Einstellungen → Abgleich und Sicherung → „QR-Code scannen“. Verschwindet nach einer Minute. Bitte nicht fotografieren oder verschicken.')}</p>`
      : `<button class="secondary big" data-action="relay-qr">${tr('QR-Code zeigen')}</button>`}
    <button class="secondary big" data-action="relay-copy">${tr('Kopieren')}</button>
    <ul class="small">
      <li>${tr('Damit verbindest du weitere Geräte: dort „QR-Code scannen“ oder „Mit Betrieb verbinden“ wählen.')}</li>
      <li><strong>${tr('Wer den Code und die Serveradresse hat, kann alle Daten deines Betriebs lesen und ändern.')}</strong> ${tr('Nur an Geräte deines Betriebs geben.')}</li>
      <li>${tr('Ohne den Code und ohne ein verbundenes Gerät sind die Daten auf dem Server nicht mehr lesbar. Niemand kann ihn wiederherstellen.')}</li>
    </ul>
    ${o.fresh ? `<button class="primary big" data-action="back">${tr('Aufgeschrieben')}</button>` : ''}
  </section>`;
}
