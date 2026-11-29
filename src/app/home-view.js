// Startseite: Schnellzugriffe und kompakte Übersichten (Reichweite, Futteraufnahme)

import { esc } from './home.js';
import { formatStock } from './format.js';

/** Rundballen von der Seite: Stirnfläche mit Wickellagen */
export const BALE_ICON = `<svg class="bale-icon" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
  <rect x="9" y="4" width="20" height="24" rx="3" fill="#7fa65a"/><path d="M12 4h14M12 28h14" stroke="#5d8240" stroke-width="2"/>
  <circle cx="11" cy="16" r="10" fill="#9cc36f" stroke="#5d8240" stroke-width="2"/>
  <path d="M11 16m-6.5 0a6.5 6.5 0 1 0 6.5-6.5M11 16m-3 0a3 3 0 1 0 3-3" fill="none" stroke="#5d8240" stroke-width="1.6" stroke-linecap="round"/></svg>`;

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const kg1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** Abstand zu jetzt als Text („in 3 h“, „seit 2 h fällig“) @param {string} iso @param {number} nowMs */
function dueText(iso, nowMs) {
  const h = Math.round((Date.parse(iso) - nowMs) / 3600e3);
  if (h > 0) return `nächste ${when(iso)}`;
  return h === 0 ? 'jetzt fällig' : `seit ${-h} h fällig`;
}

/**
 * Schnellzugriffe: eine Zeile je Gruppe mit Mischwagen, darunter Ballen nach Bedarf
 * @param {{groups:{id:string, name:string, rationName?:string, status:ReturnType<typeof import('../core/overview.js').groupFeedingStatus>}[],
 *   onDemand?: {names:string, sinceText:string}|null, nowMs:number}} info
 */
export function renderQuickStart(info) {
  const rows = info.groups.map((g) => {
    const s = g.status;
    const due = s?.dueAt && Date.parse(s.dueAt) <= info.nowMs;
    const sub = [g.rationName ?? 'keine gültige Ration', s ? `zuletzt ${when(s.at)}` : 'noch nie gefüttert', s?.dueAt ? dueText(s.dueAt, info.nowMs) : ''].filter(Boolean).join(' · ');
    return `<button class="quick-row ${due ? 'due' : ''}" data-action="open-setup" data-id="${esc(g.id)}">
      <span class="q-icon" aria-hidden="true">🍽️</span><span class="q-main"><strong>${esc(g.name)}</strong><span class="muted small">${esc(sub)}</span></span><span class="q-go" aria-hidden="true">›</span></button>`;
  }).join('');
  const bales = info.onDemand
    ? `<button class="quick-row" data-action="start-bales">
      <span class="q-icon" aria-hidden="true">${BALE_ICON}</span><span class="q-main"><strong>Ballen vorlegen</strong><span class="muted small">${esc(info.onDemand.names)} · ${esc(info.onDemand.sinceText)}</span></span><span class="q-go" aria-hidden="true">›</span></button>`
    : '';
  if (!rows && !bales) return '';
  return `<section class="card quick"><h2>Füttern</h2>${rows}${bales}</section>`;
}

/**
 * Kurze Reichweite: die knappsten Futtermittel
 * @param {ReturnType<typeof import('../core/ranges.js').feedRanges>} ranges @param {Record<string, {name:string}>} feeds
 */
export function renderRangeOverview(ranges, feeds, limit = 4) {
  const known = ranges.filter((r) => r.daysLeft !== null).sort((a, b) => /** @type {number} */ (a.daysLeft) - /** @type {number} */ (b.daysLeft));
  if (!known.length) return '';
  const rows = known.slice(0, limit).map((r) => {
    const d = /** @type {number} */ (r.daysLeft);
    const days = d < 1 ? 'unter 1 Tag' : `${Math.floor(d)} ${Math.floor(d) === 1 ? 'Tag' : 'Tage'}`;
    return `<div class="mini-row ${d < 7 ? 'short' : ''}"><span>${esc(feeds[r.feedId]?.name ?? r.feedId)}</span><span class="num"><strong>${esc(days)}</strong> <span class="muted small">${formatStock(r.remainingFmKg)}</span></span></div>`;
  }).join('');
  return `<section class="card mini"><div class="mini-head"><h2>Reichweite</h2><button class="link small" data-action="tab" data-tab="stock">Lager ›</button></div>${rows}</section>`;
}

/**
 * Kleine Kurve: TM je Tier und Tag (vorgelegt) der letzten Tage
 * @param {{date:string, dmPerAnimalDay:number|null}[]} days @param {string} groupName
 */
export function renderIntakeSpark(days, groupName) {
  const pts = days.map((d, i) => ({ i, y: d.dmPerAnimalDay })).filter((p) => p.y !== null);
  if (pts.length < 2) {
    return `<section class="card mini"><div class="mini-head"><h2>Futteraufnahme</h2></div>
      <p class="muted small">${esc(groupName)}: Die Kurve erscheint, sobald an zwei Tagen gefüttert wurde.</p></section>`;
  }
  const ys = pts.map((p) => /** @type {number} */ (p.y));
  const lo = Math.floor(Math.min(...ys) - 0.5), hi = Math.ceil(Math.max(...ys) + 0.5);
  const W = 300, H = 70, n = days.length - 1;
  const x = (/** @type {number} */ i) => (i / n) * W;
  const y = (/** @type {number} */ v) => H - ((v - lo) / (hi - lo)) * H;
  const line = pts.map((p) => `${x(p.i).toFixed(1)},${y(/** @type {number} */ (p.y)).toFixed(1)}`).join(' ');
  const last = pts.at(-1);
  const avg = ys.reduce((s, v) => s + v, 0) / ys.length;
  const fmtDay = (/** @type {string} */ d) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  return `<section class="card mini">
    <div class="mini-head"><h2>Futteraufnahme</h2><button class="link small" data-action="tab" data-tab="history">Auswertung ›</button></div>
    <p class="muted small">${esc(groupName)} · kg TM je Tier und Tag, vorgelegt · letzte ${days.length} Tage</p>
    <svg class="spark" viewBox="-4 -6 ${W + 8} ${H + 12}" role="img" aria-label="Verlauf TM je Tier und Tag">
      <line x1="0" x2="${W}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}" class="spark-avg"/>
      <polyline points="${line}" class="spark-line"/>
      <circle cx="${x(/** @type {any} */ (last).i).toFixed(1)}" cy="${y(/** @type {number} */ (last?.y)).toFixed(1)}" r="3.5" class="spark-dot"/>
    </svg>
    <div class="spark-legend small"><span class="muted">${fmtDay(days[0].date)}</span><span>zuletzt <strong>${kg1(/** @type {number} */ (last?.y))} kg</strong> · Ø ${kg1(avg)} kg</span><span class="muted">${fmtDay(days.at(-1)?.date ?? '')}</span></div>
  </section>`;
}
