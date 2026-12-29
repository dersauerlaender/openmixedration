// Automatischer Abgleich über einen Vermittlungsserver: Karte in den Einstellungen, Einrichten, Betriebscode, Hinweis. Nur Darstellung.

import { esc } from './home.js';
import { actionBar } from './form.js';
import { tr } from './i18n.js';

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
  const head = '<h2>Automatischer Abgleich</h2>';
  if (info.demo) return `<section class="card">${head}<p class="muted">Im Demo-Modus aus.</p></section>`;
  if (!info.connected) {
    return `<section class="card">${head}
      <p class="muted">Hält Handy und PC über einen eigenen kleinen Server auf demselben Stand. Der Server bekommt nur verschlüsselte Einträge und kann sie nicht lesen. Füttern geht weiter ohne Netz.</p>
      ${info.canScan ? '<button class="primary big" data-action="relay-scan">QR-Code scannen</button>' : ''}
      <div class="page-actions">
        <button class="secondary big" data-action="relay-setup" data-mode="join">Mit Betrieb verbinden</button>
        <button class="${info.canScan ? 'secondary' : 'primary'} big" data-action="relay-setup" data-mode="create">Neu einrichten</button>
      </div>
      <p class="muted small help-text">„Neu einrichten“ auf dem ersten Gerät. Es zeigt danach einen Betriebscode. Mit ihm verbindest du die weiteren Geräte.${info.canScan ? ' Schneller geht es mit dem QR-Code: beim ersten Gerät vom Server-PC, danach von einem verbundenen Gerät.' : ''}</p>
      <details class="small">
        <summary>Noch kein Server? So wird ein Windows-PC dazu</summary>
        <ol>
          <li>Diese App am PC öffnen, z. B. am Stall-PC, und hier herunterladen.</li>
          <li>Rechtsklick auf die ZIP-Datei → „Alle extrahieren“, dann im neuen Ordner „start-windows.bat“ öffnen. Warnt Windows vor einer unbekannten App: „Weitere Informationen“ → „Trotzdem ausführen“.</li>
          <li>Fehlt PHP, bietet das Fenster die Installation an. Fragt die Firewall, nur „Private Netzwerke“ erlauben.</li>
          <li>Im Browser öffnet sich die Startseite. Dort „Diesen PC einrichten“ wählen. Danach zeigt die App am PC den QR-Code für die Handys.</li>
          <li>Das schwarze Fenster muss offen bleiben und der PC an sein. Damit der Server nach jeder Windows-Anmeldung von selbst startet, einmal „autostart-windows.bat“ öffnen.</li>
        </ol>
        <a class="button secondary big" href="server/openmixedration-server.zip" download>Server herunterladen</a>
      </details>
    </section>`;
  }
  const extra = [
    info.unreadable ? `${info.unreadable} ${info.unreadable === 1 ? 'Paket war' : 'Pakete waren'} nicht lesbar und ${info.unreadable === 1 ? 'wurde' : 'wurden'} übersprungen.` : '',
    info.conflicts ? `${entries(info.conflicts)} mit gleicher ID, aber anderem Inhalt nicht übernommen.` : '',
  ].filter(Boolean).join(' ');
  return `<section class="card">${head}
    ${info.notice ? `<div class="message reminder relay-notice"><span>${esc(noticeText(info))}</span>${info.notice === 'permission' ? `<button class="primary" data-action="relay-sync">${tr('Zugriff erlauben')}</button>` : info.notice === 'unknownFarm' ? '<button class="primary" data-action="relay-setup" data-mode="create">Neu anlegen</button>' : ''}</div>` : ''}
    ${info.notice === 'farmRenewed' ? `${info.canScan ? '<button class="primary big" data-action="relay-scan">QR-Code scannen</button>' : ''}<button class="${info.canScan ? 'secondary' : 'primary'} big" data-action="relay-setup" data-mode="join">Neu verbinden</button>` : ''}
    <p><strong>${info.searching ? 'Sucht den Server im WLAN …' : info.running ? 'Gleicht gerade ab …' : info.lastOkAt ? `Zuletzt abgeglichen ${esc(when(info.lastOkAt))}` : 'Noch nicht abgeglichen'}</strong><br>
      <span class="muted small">${info.pending ? `${entries(info.pending)} noch nicht gesendet` : 'Alles gesendet'} · Server ${esc(info.host)}</span></p>
    ${info.error && !info.running && !info.searching && info.notice !== 'farmRenewed' ? `<p class="warn-text small">${esc(info.error)}</p>` : ''}
    ${extra ? `<p class="warn-text small">${esc(extra)}</p>` : ''}
    ${info.notice === 'farmRenewed' ? '' : `<button class="primary big" data-action="relay-sync" ${info.running || info.searching ? 'disabled' : ''}>Jetzt abgleichen</button>`}
    ${info.searchable && info.errorKind === 'unreachable' ? `<button class="secondary big" data-action="relay-search" ${info.running || info.searching ? 'disabled' : ''}>Server suchen</button>` : ''}
    <div class="page-actions">
      <button class="secondary big" data-action="relay-disconnect">Beenden</button>
      <button class="secondary big" data-action="relay-code">Betriebscode</button>
    </div>
    <details class="small">
      <summary>Gerät verloren oder Server aufräumen</summary>
      <p><strong>Gerät verloren:</strong> Du bekommst einen neuen Betriebscode. Das verlorene Gerät sieht über den Server keine neuen Einträge mehr und kann dort nichts mehr ändern. Die übrigen Geräte verbindest du neu.</p>
      <p><strong>Nutzt du auch den Ordnerabgleich?</strong> Der neue Code gilt dafür nicht. Entferne das verlorene Gerät auch dort, z. B. in Syncthing auf allen anderen Geräten. Sonst bekommt es weiter alle Einträge.</p>
      <button class="secondary big" data-action="relay-renew">Neuer Betriebscode</button>
      <p><strong>Daten auf dem Server löschen:</strong> beendet den Abgleich auf allen Geräten. Die Daten auf den Geräten bleiben.</p>
      <button class="secondary big danger" data-action="relay-delete">Auf dem Server löschen</button>
    </details>
    <p class="muted small help-text">Läuft beim Start, kurz nach jeder Änderung und jede Minute, solange die App offen ist. Die Sicherung als Datei bleibt nötig: Auch ein Storno wird abgeglichen.${info.secure ? '' : ' Hat der PC eine neue Adresse bekommen, sucht die App ihn im WLAN, höchstens einmal pro Stunde. Die Verbindung im eigenen Netz läuft ohne https, der Inhalt der Einträge ist trotzdem verschlüsselt.'}</p>
  </section>`;
}

/** Einrichten oder verbinden @param {any} v @param {{eventCount:number}} info */
export function renderRelaySetup(v, info) {
  const join = v.mode === 'join';
  const d = v.draft;
  return `<section class="card">
    <h2>${join ? 'Mit Betrieb verbinden' : 'Abgleich einrichten'}</h2>
    ${v.problems.length ? `<div class="message">${v.problems.map(esc).join('<br>')}</div>` : ''}
    ${v.given ? `<p>Die Angaben sind schon eingetragen. Ist das dein Server, dann tippe auf „${join ? 'Verbinden' : 'Einrichten'}“.</p>` : ''}
    <div class="form">
      <label class="input"><span class="label">Adresse des Servers</span>
        <input data-bind="url" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="z. B. 192.168.1.20:8787" value="${esc(d.url ?? '')}"></label>
      ${join
        ? `<label class="input"><span class="label">Betriebscode (28 Zeichen)</span>
        <input data-bind="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-…" value="${esc(d.code ?? '')}"></label>
        <p class="muted small">Steht am anderen Gerät unter Einstellungen → Abgleich und Sicherung → Betriebscode.</p>`
        : `<label class="input"><span class="label">Einladungscode</span>
        <input data-bind="invite" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(d.invite ?? '')}"></label>
        <p class="muted small">Steht im Fenster des Servers. Er wird nur dieses eine Mal gebraucht.</p>`}
      ${join && info.eventCount ? `<p class="warn-text small">Auf diesem Gerät sind schon ${entries(info.eventCount)}. Sie werden zusammengeführt.</p><button class="secondary big" data-action="backup-save">Vorher Sicherung speichern</button>` : ''}
    </div>
    <p class="muted small">Fragt der Browser nach dem Zugriff auf Geräte im lokalen Netz, bitte erlauben. Im eigenen Netz geht das mit Chrome und Edge.</p>
    ${actionBar({ ok: v.busy ? 'Verbindet …' : join ? 'Verbinden' : 'Einrichten', okAction: 'relay-connect', cancel: 'Abbrechen', disabled: v.busy })}
  </section>`;
}

/** Betriebscode zeigen @param {string} code @param {{fresh?:boolean, renewed?:boolean, qr?:string}} o qr: fertiges SVG, renewed: ersetzt einen alten Code */
export function renderFarmCode(code, o) {
  return `<section class="card">
    <h2>Betriebscode</h2>
    ${o.fresh ? `<p>${o.renewed ? 'Das ist dein neuer Betriebscode, der alte gilt nicht mehr.' : 'Der Abgleich ist eingerichtet.'} <strong>Bitte den Code jetzt aufschreiben</strong> und sicher aufbewahren.</p>${o.renewed ? '<p>Danach die übrigen Geräte neu verbinden: dort Einstellungen → Automatischer Abgleich.</p>' : ''}` : ''}
    <p class="farm-code">${code.split('-').map((g) => `<span>${esc(g)}</span>`).join('')}</p>
    ${o.qr ? `<div class="join-qr">${o.qr}</div><p class="muted small">Am neuen Gerät: Einstellungen → Abgleich und Sicherung → „QR-Code scannen“. Verschwindet nach einer Minute. Bitte nicht fotografieren oder verschicken.</p>`
      : '<button class="secondary big" data-action="relay-qr">QR-Code zeigen</button>'}
    <button class="secondary big" data-action="relay-copy">Kopieren</button>
    <ul class="small">
      <li>Damit verbindest du weitere Geräte: dort „QR-Code scannen“ oder „Mit Betrieb verbinden“ wählen.</li>
      <li><strong>Wer den Code und die Serveradresse hat, kann alle Daten deines Betriebs lesen und ändern.</strong> Nur an Geräte deines Betriebs geben.</li>
      <li>Ohne den Code und ohne ein verbundenes Gerät sind die Daten auf dem Server nicht mehr lesbar. Niemand kann ihn wiederherstellen.</li>
    </ul>
    ${o.fresh ? '<button class="primary big" data-action="back">Aufgeschrieben</button>' : ''}
  </section>`;
}
