// Startseite: Historie der Fütterungen, Detailansicht und Datensicherung. Nur Darstellung.

import { formatKg, formatPercent } from './format.js';

/** @param {unknown} text */
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const dateTime = (iso) =>
  new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const pct = (x) => (x === null || x === undefined ? '–' : formatPercent(x, true));
const signedKg = (kg) => `${kg > 0.005 ? '+' : ''}${formatKg(kg)}`;

/**
 * @param {ReturnType<typeof import('../core/events.js').feedingHistory>} history
 */
export function renderHistory(history) {
  if (!history.length) {
    return `<section class="card"><h2>Letzte Fütterungen</h2><p class="muted">Noch keine Fütterung gespeichert.</p></section>`;
  }
  const rows = history.slice(0, 20).map(({ event, voided }) => {
    const p = event.payload;
    return `<button class="history-row ${voided ? 'voided' : ''}" data-action="open-feeding" data-id="${esc(event.id)}">
      <span class="h-main">${esc(dateTime(event.occurredAt))} · ${esc(p.rationName)}</span>
      <span class="h-num">${formatKg(p.totals.actualFmKg)}</span>
      <span class="h-sub">${p.animalCount} Tiere · ${p.hours} h${voided ? ' · storniert' : ''}</span>
      <span class="h-dev">FM ${pct(p.totals.deviationFm)} · TM ${pct(p.totals.deviationDm)}</span>
    </button>`;
  });
  return `<section class="card"><h2>Letzte Fütterungen</h2><div class="history">${rows.join('')}</div></section>`;
}

/**
 * @param {import('../core/events.js').OmrEvent} event
 * @param {import('../core/events.js').OmrEvent|undefined} voided
 */
export function renderFeedingDetail(event, voided) {
  const p = event.payload;
  const name = (i) => p.feeds[i.feedId]?.name ?? i.itemId;
  const rows = p.items
    .map((i) => `<tr><td>${esc(name(i))}<br><span class="muted small">Soll ${formatKg(i.targetFmKg)}</span></td>
      <td class="num">${formatKg(i.actualFmKg)}</td>
      <td class="num">${signedKg(i.deviationFmKg)}<br><span class="muted small">${pct(i.deviation)}</span></td></tr>`)
    .join('');
  const t = p.totals;
  const shovels = p.steps.reduce((n, s) => n + (s.readings?.length ?? 0), 0);
  return `
    <section class="card">
      <button class="link back" data-action="close-view">← Zurück</button>
      <h2>${esc(p.rationName)}</h2>
      <p class="muted">${esc(dateTime(event.occurredAt))} · ${p.animalCount} Tiere · ${p.hours} h · ${Math.round(p.refusalAllowance * 100)} % Restfutter · ${shovels} Eingaben</p>
      ${voided ? `<p class="message">Storniert am ${esc(dateTime(voided.occurredAt))}${voided.payload.reason ? `: ${esc(voided.payload.reason)}` : ''}</p>` : ''}
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ist FM</th><th class="num">Abweichung</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="totals">
        <div class="totals-row"><span class="label">Gesamt FM</span><span class="num">${formatKg(t.actualFmKg)}</span><strong>${pct(t.deviationFm)}</strong>
          <span class="sub">Soll ${formatKg(t.targetFmKg)} · ${signedKg(t.deviationFmKg)}</span></div>
        <div class="totals-row"><span class="label">Gesamt TM</span><span class="num">${formatKg(t.actualDmKg)}</span><strong>${pct(t.deviationDm)}</strong>
          <span class="sub">Soll ${formatKg(t.targetDmKg)} · ${signedKg(t.deviationDmKg)}</span></div>
      </div>
      ${voided ? '' : `<button class="secondary big" data-action="void-feeding" data-id="${esc(event.id)}">Fütterung stornieren</button>`}
    </section>`;
}

/**
 * @param {{days:number|null, remind:boolean}} status
 * @param {number} eventCount
 */
export function renderBackupCard(status, eventCount) {
  const age = status.days === null ? 'Noch keine Sicherung gespeichert.' : status.days === 0 ? 'Letzte Sicherung: heute.' : `Letzte Sicherung: vor ${status.days} ${status.days === 1 ? 'Tag' : 'Tagen'}.`;
  return `
    <section class="card">
      <h2>Datensicherung</h2>
      <p class="${status.remind ? 'warn-text' : 'muted'}">${age} ${eventCount} ${eventCount === 1 ? 'Eintrag' : 'Einträge'} auf diesem Gerät.</p>
      <div class="row">
        <button class="primary" data-action="backup-save">Sicherung speichern</button>
        <button class="secondary" data-action="backup-load">Sicherung einlesen</button>
      </div>
      <p class="muted small">Die Daten liegen nur auf diesem Gerät. Die Sicherungsdatei am besten auf dem PC oder in einer eigenen Cloud ablegen. Beim Einlesen wird zusammengeführt, nichts überschrieben.</p>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
    </section>`;
}
