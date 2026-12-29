// Versionshinweise: Kachel auf der Startseite (was seit der zuletzt gelesenen Version neu ist) und Liste aller Hinweise

import { CHANGELOG } from './changelog.js';
import { compareVersions } from './shell.js';
import { APP_VERSION } from './version.js';
import { localKey } from './settings.js';
import { esc } from './home.js';
import { tr } from './i18n.js';

const SEEN_KEY = localKey('seenVersion');
const dateText = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** Zuletzt gelesene Version auf diesem Gerät */
function seenVersion() {
  try { return localStorage.getItem(SEEN_KEY); } catch { return null; }
}

/** Hinweise als gelesen merken */
export function markChangelogSeen() {
  try { localStorage.setItem(SEEN_KEY, APP_VERSION); } catch { /* privater Modus */ }
}

/** Kachel für die Startseite: Einträge neuer als die gelesene Version (beim ersten Start nur die aktuelle) */
export function renderChangelogTile() {
  const seen = seenVersion();
  const fresh = CHANGELOG.filter((e) => compareVersions(e.version, APP_VERSION) <= 0 && (seen ? compareVersions(e.version, seen) > 0 : e.version === APP_VERSION));
  if (!fresh.length) return '';
  const items = fresh.flatMap((e) => e.items);
  const shown = items.slice(0, 5);
  const title = fresh.length === 1 ? tr('Neu in Version {version}', { version: esc(fresh[0].version) }) : tr('Neu seit Version {version}', { version: esc(/** @type {string} */ (seen)) });
  return `<section class="card news">
    <div class="mini-head"><h2>✨ ${title}</h2><button class="link small" data-action="open-view" data-view="changelog">${tr('Alle')} ›</button></div>
    <ul class="small">${shown.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    ${items.length > shown.length ? `<p class="muted small">und ${items.length - shown.length} weitere</p>` : ''}
    <button class="secondary" data-action="changelog-seen">${tr('Gelesen')}</button>
  </section>`;
}

/** Alle Versionshinweise */
export function renderChangelog() {
  return CHANGELOG.map((e) => `<section class="card">
    <h2>Version ${esc(e.version)}${e.version === APP_VERSION ? ' <span class="muted small">(diese)</span>' : ''}</h2>
    <p class="muted small">${dateText(e.date)}</p>
    <ul>${e.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
  </section>`).join('');
}
