// Abgleich zwischen Geräten: Gerätename, Stand senden und empfangen, Konflikte bei Stammdaten. Nur Darstellung.

import { mainCategoryId } from '../core/index.js';
import { esc } from './home.js';
import { dateLocale, tr } from './i18n.js';
import { formatDate, formatPercent, formatStock } from './format.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */
/** @typedef {import('../core/sync.js').FieldConflict} FieldConflict */

/** Name eines Geräts für die Anzeige @param {MasterData} master @param {string} deviceId @param {string} [ownId] */
export function deviceName(master, deviceId, ownId) {
  const name = master.device?.[deviceId]?.name;
  // Gleicher Name auf mehreren Geräten (z. B. neu installiert): mit dem Ende der Geräte-ID unterscheidbar machen
  const twin = !!name && Object.values(master.device ?? {}).some((d) => d.id !== deviceId && d.name === name);
  const base = name ? (twin ? `${name} (…${deviceId.slice(-4)})` : name) : tr('Gerät {id}', { id: deviceId.slice(-4) });
  return deviceId === ownId ? tr('{name} (dieses Gerät)', { name: base }) : base;
}

const dateTime = (iso) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/**
 * Karte in den Einstellungen.
 * @param {{master: MasterData, deviceId: string, backup: {days:number|null, remind:boolean}, eventCount: number, conflicts: number, storageText?: string, folder?: any, relayCard?: string}} info
 */
export function renderSyncCard(info) {
  const own = info.master.device?.[info.deviceId]?.name ?? '';
  const others = Object.values(info.master.device ?? {}).filter((d) => d.id !== info.deviceId);
  const age = info.backup.days === null ? tr('Noch nichts gesendet oder gesichert.') : info.backup.days === 0 ? tr('Zuletzt gesendet oder gesichert: heute.') : info.backup.days === 1 ? tr('Zuletzt gesendet oder gesichert: vor 1 Tag.') : tr('Zuletzt gesendet oder gesichert: vor {days} Tagen.', { days: info.backup.days });
  return `
    <section class="card">
      <h2>${tr('Abgleich und Sicherung')}</h2>
      ${info.conflicts ? `<div class="message reminder"><span>${info.conflicts === 1 ? tr('1 Konflikt bei Stammdaten nach dem Abgleich.') : tr('{count} Konflikte bei Stammdaten nach dem Abgleich.', { count: info.conflicts })}</span><button class="secondary" data-action="open-view" data-view="conflicts">${tr('Prüfen')}</button></div>` : ''}
      <p class="${info.backup.remind ? 'warn-text' : 'muted'}">${age} ${info.eventCount === 1 ? tr('1 Eintrag auf diesem Gerät.') : tr('{count} Einträge auf diesem Gerät.', { count: info.eventCount })}</p>
      <div class="page-actions">
        <button class="secondary big" data-action="backup-load">${tr('Stand empfangen')}</button>
        <button class="primary big" data-action="backup-save">${tr('Stand senden')}</button>
      </div>
      <details class="small">
        <summary>${tr('So gleichen zwei Geräte ab')}</summary>
        <ol>
          <li>${tr('Auf Gerät A „Stand senden“ und die Datei z. B. per WhatsApp an Gerät B schicken.')}</li>
          <li>${tr('Auf Gerät B: in WhatsApp die Datei teilen → „OpenMixedRation“ (Android, installierte App), oder „Stand empfangen“ und die Datei auswählen.')}</li>
          <li>${tr('Danach dasselbe von B nach A. Dann haben beide alles.')}</li>
        </ol>
        <p>${tr('Beim Empfangen wird zusammengeführt, nichts überschrieben und nichts doppelt angelegt. Haben beide Geräte dieselben Stammdaten unterschiedlich geändert, zeigt die App den Konflikt zum Bestätigen.')}</p>
      </details>
      <p class="muted small help-text">${tr('Die Datei ist zugleich die vollständige Sicherung: am besten auch auf dem PC oder in einer eigenen Cloud ablegen. Sie ist auch der Weg auf ein neues Gerät.')}</p>
      ${info.storageText ? `<p class="muted small">${esc(info.storageText)}</p>` : ''}
    </section>
    ${info.relayCard ?? ''}
    ${renderFolderCard(info.folder)}
    <section class="card">
      <h2>${tr('Dieses Gerät')}</h2>
      <div class="form inline">
        <label class="input"><span class="label">${tr('Name')}</span><input id="device-name" type="text" value="${esc(own)}" placeholder="${tr('z. B. Handy, Stall-PC')}"></label>
        <button class="secondary" data-action="save-device-name">${tr('Speichern')}</button>
      </div>
      ${others.length ? `<p class="muted small">${tr('Bekannte andere Geräte: {name}', { name: others.map((d) => esc(deviceName(info.master, d.id))).join(', ') })}</p>` : ''}
      <p class="muted small">${tr('Geräte-ID …{value}', { value: esc(String(info.deviceId).slice(-4)) })}</p>
    </section>`;
}

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/**
 * Automatischer Abgleich über einen gemeinsamen Ordner.
 * @param {{supported:boolean, demo?:boolean, connected:boolean, name?:string, permission:string|null, running:boolean, lastAt?:string, lastText?:string, error?:string}|undefined} f
 */
function renderFolderCard(f) {
  if (!f) return '';
  const head = `<h2>${tr('Ordnerabgleich (automatisch)')}</h2>`;
  if (f.demo) return `<section class="card">${head}<p class="muted">${tr('Im Demo-Modus aus, damit keine Beispieldaten in einen gemeinsamen Ordner geraten.')}</p></section>`;
  if (!f.supported) {
    return `<section class="card">${head}<p class="muted">${tr('Dieser Browser kann keine Ordner abgleichen. Das geht mit Chrome oder Edge am PC, z. B. am Stall-PC. Hier weiter mit „Stand senden“ und „Stand empfangen“.')}</p></section>`;
  }
  if (!f.connected) {
    return `<section class="card">${head}
      <p class="muted">${tr('Wähle einen Ordner, den auch die anderen Geräte sehen: ein Netzlaufwerk, einen USB-Stick oder einen Ordner, den Nextcloud, Syncthing oder OneDrive abgleicht. Die App schreibt dort eine Datei für dieses Gerät und liest die Dateien der anderen.')}</p>
      <button class="primary big" data-action="folder-choose">${tr('Ordner wählen')}</button>
    </section>`;
  }
  const status = f.running ? tr('Gleicht gerade ab …')
    : f.error ? tr('Fehler: {value}', { value: f.error })
    : f.lastAt ? tr('Zuletzt {value}: {value2}', { value: when(f.lastAt), value2: f.lastText ?? '' }) : tr('Noch nicht abgeglichen.');
  return `<section class="card">${head}
    <p>${tr('Ordner:')} <strong>${esc(f.name ?? '')}</strong></p>
    ${f.permission !== 'granted' ? `<div class="message reminder"><span>${tr('Der Browser braucht nach dem Neustart einmal die Erlaubnis für den Ordner.')}</span><button class="primary" data-action="folder-sync">${tr('Zugriff erlauben')}</button></div>` : ''}
    <p class="${f.error ? 'warn-text' : 'muted'} small">${esc(status)}</p>
    <div class="row">
      <button class="secondary" data-action="folder-sync" ${f.running ? 'disabled' : ''}>${tr('Jetzt abgleichen')}</button>
      <button class="secondary" data-action="folder-choose">${tr('Anderer Ordner')}</button>
      <button class="secondary" data-action="folder-disconnect">${tr('Beenden')}</button>
    </div>
    <p class="muted small help-text">${tr('Läuft beim Start, kurz nach jeder Änderung und alle zwei Minuten, solange die App offen ist. Die Datei dieses Geräts enthält immer den vollständigen Stand und zählt als Sicherung.')}</p>
  </section>`;
}

const FIELD_LABELS = {
  get name() { return tr('Name'); }, get dmFraction() { return tr('TS-Gehalt'); }, get stockTracked() { return tr('Lagerführung'); }, get homeGrown() { return tr('Selbst erzeugt'); }, get lastUntil() { return tr('Soll reichen bis'); }, get emptyAppointment() { return tr('Kalendertermin'); }, get categoryId() { return tr('Kategorie'); }, get feedType() { return tr('Futterart'); }, get animalCount() { return tr('Tierzahl'); },
  get refusalAllowance() { return tr('Restfutter-Zuschlag'); }, get defaultIntervalHours() { return tr('Stunden'); }, get validFrom() { return tr('Gültig ab'); }, get items() { return tr('Positionen'); },
  get sequence() { return tr('Beladereihenfolge'); }, get groupId() { return tr('Gruppe'); }, get archived() { return tr('Archiviert'); }, get kind() { return tr('Art'); }, get capacityFmKg() { return tr('Kapazität'); },
  get gentle() { return tr('Sanft'); }, get gentleDays() { return tr('Tage'); }, get gentleWhen() { return tr('Wann'); }, get weatherExposed() { return tr('wetteroffen'); }, get parentId() { return tr('übergeordnete Kategorie'); }, get nutrients() { return tr('Nährstoffe'); }, get lactating() { return tr('Laktierend'); }, get dryPhase() { return tr('Trockensteher'); }, get bodyMassKg() { return tr('Gewicht je Tier'); }, get milkFatPercent() { return tr('Fett in %'); }, get milkProteinPercent() { return tr('Eiweiß in %'); }, get feedLimits() { return tr('Mindest- und Höchstmengen'); },
};
const ENTITY_LABELS = { get feed() { return tr('Futtermittel'); }, get feedGroup() { return tr('Gruppe'); }, get ration() { return tr('Ration'); }, get storage() { return tr('Lagerort'); }, get feedCategory() { return tr('Kategorie'); }, get device() { return tr('Gerät'); }, get setting() { return tr('Einstellung'); } };

/** Wert eines Felds lesbar @param {string} field @param {any} value @param {MasterData} master */
function fieldValue(field, value, master) {
  if (value === undefined || value === null) return '–';
  if (field === 'categoryId' || field === 'parentId') return master.feedCategory[value]?.name ?? '?';
  if (field === 'emptyAppointment') return formatDate(value.date);
  if (field === 'feedType') return master.feedCategory[mainCategoryId(value)]?.name ?? value;
  if (field === 'dmFraction' || field === 'refusalAllowance') return formatPercent(value);
  if (typeof value === 'boolean') return value ? tr('ja') : tr('nein');
  if (field === 'nutrients') return String(value.name ?? tr('geändert'));
  if (typeof value === 'object') return tr('geändert');
  return String(value);
}

/**
 * Hinweis auf der Startseite: Fütterungen, die zwei Geräte vielleicht doppelt erfasst haben
 * @param {ReturnType<typeof import('../core/sync.js').duplicateFeedings>} pairs @param {MasterData} master @param {string} ownId
 */
export function renderDuplicateHint(pairs, master, ownId) {
  return pairs.map(({ groupId, feedings }) => `<section class="message duplicate-hint">
    <strong>${tr('Doppelt erfasst?')}</strong> ${tr('Zwei Fütterungen für {name} von verschiedenen Geräten innerhalb von 2 Stunden. Beide richtig?', { name: esc(master.feedGroup[groupId]?.name ?? feedings[0].payload.groupName ?? '') })}
    ${feedings.map((f) => `<div class="conflict-option">
      <span><strong>${esc(dateTime(f.occurredAt))}</strong><br><span class="muted small">${formatStock(f.payload.totals?.actualFmKg ?? 0)} · ${esc(deviceName(master, f.deviceId, ownId))}</span></span>
      <button class="secondary" data-action="void-feeding" data-id="${esc(f.id)}">${tr('Stornieren')}</button></div>`).join('')}
    <button class="primary big" data-action="keep-both" data-id="${esc(feedings[0].id)}" data-other="${esc(feedings[1].id)}">${tr('Beide behalten')}</button>
  </section>`).join('');
}

/** @param {FieldConflict[]} conflicts @param {MasterData} master @param {string} ownId */
export function renderConflicts(conflicts, master, ownId) {
  if (!conflicts.length) return `<section class="card"><h2>${tr('Konflikte')}</h2><p class="muted">${tr('Keine offenen Konflikte.')}</p></section>`;
  const cards = conflicts.map((c) => {
    const obj = /** @type {any} */ (master)[c.entity]?.[c.entityId];
    const rows = c.changes.map((x) => {
      const isCurrent = JSON.stringify(x.to) === JSON.stringify(c.current);
      return `<div class="conflict-option ${isCurrent ? 'on' : ''}">
        <span><strong>${esc(fieldValue(c.field, x.to, master))}</strong><br><span class="muted small">${esc(deviceName(master, x.deviceId, ownId))} · ${esc(dateTime(x.recordedAt))}</span></span>
        ${isCurrent ? `<span class="muted small">${tr('gilt jetzt')}</span>` : `<button class="secondary" data-action="conflict-choose" data-key="${esc(c.key)}" data-event="${esc(x.eventId)}">${tr('Diesen Wert nehmen')}</button>`}
      </div>`;
    }).join('');
    return `<section class="card">
      <h2>${esc(ENTITY_LABELS[/** @type {keyof typeof ENTITY_LABELS} */ (c.entity)] ?? c.entity)}: ${esc(obj?.name ?? c.entityId)}</h2>
      <p class="muted">${tr('{value} wurde auf mehreren Geräten gleichzeitig geändert. Vorher: {value2}', { value: esc(FIELD_LABELS[/** @type {keyof typeof FIELD_LABELS} */ (c.field)] ?? c.field), value2: esc(fieldValue(c.field, c.from, master)) })}</p>
      ${rows}
      <button class="primary big" data-action="conflict-confirm" data-key="${esc(c.key)}">${tr('So lassen ({value})', { value: esc(fieldValue(c.field, c.current, master)) })}</button>
    </section>`;
  });
  return cards.join('') + `<p class="muted small help-text">${tr('Ohne Entscheidung gilt die zuletzt erfasste Änderung. Die Entscheidung wird beim nächsten Abgleich an die anderen Geräte weitergegeben.')}</p>`;
}
