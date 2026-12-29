// Startseite: Schnellzugriffe und kompakte Übersichten (Reichweite, Futteraufnahme)

import { esc } from './home.js';
import { formatStock, formatDate } from './format.js';
import { dateLocale, tr } from './i18n.js';

/** Mischwagen (Futtermischwagen mit Schnecke) für Gruppen mit Mischration */
export const MIXER_ICON = `<svg class="feed-icon" viewBox="0 0 64 64" aria-hidden="true">
  <g stroke-linejoin="round" stroke-linecap="round">
    <path d="M20 46 L4 50" stroke="#e8962a" stroke-width="4.5" fill="none"/>
    <path d="M10 49 L10 57 M7 57 L13 57" stroke="#e8962a" stroke-width="4" fill="none"/>
    <rect x="17" y="43" width="30" height="6" rx="1.5" fill="#6b6b6b" stroke="#3a3a3a" stroke-width="2"/>
    <path d="M9 13 L55 13 L47 44 L17 44 Z" fill="#e2463b" stroke="#7a1d17" stroke-width="2.5"/>
    <path d="M9 13 Q32 9 55 13" fill="none" stroke="#7a1d17" stroke-width="2.5"/>
    <rect x="28" y="14" width="8" height="29" fill="#a52a22"/>
    <path d="M32 12 L32 43" stroke="#4a4a4a" stroke-width="2.5"/>
    <path d="M27 19 Q32 15.5 37 20 M27 25 Q32 21.5 37 26 M27 31 Q32 27.5 37 32 M27 37 Q32 33.5 37 38" stroke="#a8a8a8" stroke-width="2.4" fill="none"/>
    <path d="M47 31 L53 31 L52 37 L46 37 Z" fill="#e2463b" stroke="#7a1d17" stroke-width="2"/>
    <circle cx="36" cy="52" r="7.5" fill="#2e2e2e" stroke="#1a1a1a" stroke-width="2"/>
    <circle cx="36" cy="52" r="3" fill="#9aa3ad"/>
    <g fill="#c9a227" stroke="#7d6410" stroke-width="1.2">
      <circle cx="54" cy="41" r="2.2"/><circle cx="57" cy="46" r="2.6"/><circle cx="53.5" cy="49.5" r="2.2"/>
      <circle cx="58.5" cy="53" r="2.6"/><circle cx="54" cy="56" r="2.4"/><circle cx="59.5" cy="58.5" r="2"/>
    </g>
  </g>
</svg>`;

/** Rund- und Quaderballen für Ballen frei */
export const BALE_ICON = `<svg class="feed-icon" viewBox="0 0 64 64" aria-hidden="true">
  <g stroke="#2c5520" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
    <path d="M28 17 L54 13 L60 18 L60 46 L34 50 L28 45 Z" fill="#5e9a43"/>
    <path d="M28 17 L34 22 L60 18 M34 22 L34 50" fill="none"/>
    <path d="M47 20 L47 48 M34 37 L60 33.5" fill="none" stroke-width="1.8"/>
    <path d="M14 19 C4 19 4 53 14 53 L30 53 L30 19 Z" fill="#6fae50"/>
    <ellipse cx="30" cy="36" rx="12" ry="17" fill="#7cbb5c"/>
    <path d="M10 26 C8 32 8 40 10 46 M17 21 C14 28 14 44 17 51" fill="none" stroke-width="1.8"/>
    <path d="M30 26 C26 27 24 32 25 37 C26 42 31 45 34 41 C36.5 38 34.5 33 31 34" fill="none" stroke-width="1.8"/>
  </g>
</svg>`;

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
/** Höchstzahl Zeilen je Übersichtskarte; der Rest steht auf der Zielseite */
const MINI_ROWS = 5;
const kg1 = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x);

/** Abstand zu jetzt als Text („in 3 h“, „seit 2 h fällig“) @param {string} iso @param {number} nowMs */
function dueText(iso, nowMs) {
  const h = Math.round((Date.parse(iso) - nowMs) / 3600e3);
  if (h > 0) return tr('nächste {time}', { time: when(iso) });
  return h === 0 ? tr('jetzt fällig') : tr('seit {hours} h fällig', { hours: -h });
}

/**
 * Schnellzugriffe: eine Zeile je Gruppe mit Mischwagen, darunter „Futter vorlegen“ mit einer Zeile je Gruppen-Kombination
 * @param {{groups:{id:string, name:string, rationName?:string, status:ReturnType<typeof import('../core/overview.js').groupFeedingStatus>}[],
 *   onDemand?: {groupIds:string[], names:string, sinceText:string, due?:boolean}[], nowMs:number}} info
 */
export function renderQuickStart(info) {
  const rows = info.groups.map((g) => {
    const s = g.status;
    const due = s?.dueAt && Date.parse(s.dueAt) <= info.nowMs;
    // Eine Unterzeile: letzte Fütterung und Fälligkeit; die Ration steht nur da, wenn sie fehlt (Einzelheiten auf der Zielseite)
    const sub = g.rationName ? [s ? tr('zuletzt {value}', { value: when(s.at) }) : tr('noch nie gefüttert'), s?.dueAt ? dueText(s.dueAt, info.nowMs) : ''].filter(Boolean).join(' · ') : tr('keine gültige Ration');
    return `<button class="quick-row ${due ? 'due' : ''}" data-action="open-setup" data-id="${esc(g.id)}">
      <span class="q-icon" aria-hidden="true">${MIXER_ICON}</span><span class="q-main"><strong class="row-name"${due ? ` data-due="${tr('fällig')}"` : ''}>${esc(g.name)}</strong><span class="row-sub">${esc(sub)}</span></span><span class="q-go" aria-hidden="true">›</span></button>`;
  }).join('');
  const bales = (info.onDemand ?? []).map((o) => `<button class="quick-row ${o.due ? 'due' : ''}" data-action="start-bales" data-groups="${esc(o.groupIds.join(','))}">
      <span class="q-icon" aria-hidden="true">${BALE_ICON}</span><span class="q-main"><strong class="row-name"${o.due ? ` data-due="${tr('fällig')}"` : ''}>${esc(o.names)}</strong><span class="row-sub">${tr('Futter vorlegen')} · ${esc(o.sinceText)}</span></span><span class="q-go" aria-hidden="true">›</span></button>`).join('');
  if (!rows && !bales) return '';
  return `<section class="card quick"><div class="mini-head"><h2>${tr('Füttern')}</h2><button class="link small" data-action="open-view" data-view="rations">${tr('Rationen ›')}</button></div>${rows}${bales}</section>`;
}

/**
 * Virtueller Trog: je Gruppe, wie viel Futter wahrscheinlich noch vorliegt (geschätzt aus ihrem Verbrauch)
 * @param {{name:string, text:string, empty:boolean}[]} rows
 */
export function renderTroughLevels(rows) {
  if (!rows.length) return '';
  /** @param {{name:string, text:string, empty:boolean}} r */
  const row = (r) => `<div class="mini-row ${r.empty ? 'short' : ''}"><span class="row-main"><span class="row-name">${esc(r.name)}</span><span class="row-sub">${esc(r.text)}</span></span></div>`;
  return `<section class="card mini"><div class="mini-head"><h2>${tr('Futter im Trog')}</h2></div>
    ${rows.slice(0, MINI_ROWS).map(row).join('')}
    ${rows.length > MINI_ROWS ? `<details class="more-groups"><summary>${tr('Alle {count} Gruppen anzeigen', { count: rows.length })}</summary>${rows.slice(MINI_ROWS).map(row).join('')}</details>` : ''}
    <p class="muted small help-text">${tr('Geschätzt aus dem Verbrauch der letzten Fütterungen je Gruppe.')}</p></section>`;
}

/**
 * Kurze Reichweite: die knappsten Futtermittel
 * @param {ReturnType<typeof import('../core/ranges.js').feedRanges>} ranges @param {Record<string, {name:string}>} feeds
 */
export function renderRangeOverview(ranges, feeds, limit = MINI_ROWS) {
  const known = ranges.filter((r) => r.daysLeft !== null).sort((a, b) => /** @type {number} */ (a.daysLeft) - /** @type {number} */ (b.daysLeft));
  if (!known.length) return '';
  const rows = known.slice(0, limit).map((r) => {
    const d = /** @type {number} */ (r.daysLeft);
    const days = d < 1 ? tr('unter 1 Tag') : Math.floor(d) === 1 ? tr('1 Tag') : tr('{count} Tage', { count: Math.floor(d) });
    return `<button class="mini-row ${d < 7 ? 'short' : ''}" data-action="range-detail" ${/** @type {any} */ (r).members?.length > 1 ? `data-group="${esc(/** @type {any} */ (r).name)}"` : `data-feed="${esc(r.feedId)}"`}><span class="row-main"><span class="row-name">${esc(/** @type {any} */ (r).name ?? feeds[r.feedId]?.name ?? r.feedId)}</span><span class="row-sub">${tr('Bestand {kg}', { kg: formatStock(r.remainingFmKg) })}</span></span><span class="num">${esc(days)} ›${r.emptyOn ? `<small>${tr('leer {date}', { date: esc(formatDate(r.emptyOn)) })}</small>` : ''}</span></button>`;
  }).join('');
  return `<section class="card mini"><div class="mini-head"><h2>${tr('Reichweite')}</h2><button class="link small" data-action="tab" data-tab="stock">${tr('Lager ›')}</button></div>${rows}${known.length > limit ? `<button class="link small more-link" data-action="tab" data-tab="stock">${tr('Alle {count} Futtermittel', { count: known.length })} ›</button>` : ''}</section>`;
}

/**
 * Kleine Kurve: TM je Tier und Tag (vorgelegt) der letzten Tage
 * @param {{date:string, dmPerAnimalDay:number|null}[]} days @param {string} groupName @param {string} groupId
 */
export function renderIntakeSpark(days, groupName, groupId = '') {
  const pts = days.map((d, i) => ({ i, y: d.dmPerAnimalDay })).filter((p) => p.y !== null);
  if (pts.length < 2) {
    return `<section class="card mini"><div class="mini-head"><h2>${tr('Futteraufnahme')}</h2></div>
      <p class="muted small">${tr('{name}: Die Kurve erscheint, sobald an zwei Tagen gefüttert wurde.', { name: esc(groupName) })}</p></section>`;
  }
  const ys = pts.map((p) => /** @type {number} */ (p.y));
  const lo = Math.floor(Math.min(...ys) - 0.5), hi = Math.ceil(Math.max(...ys) + 0.5);
  const W = 300, H = 70, n = days.length - 1;
  const x = (/** @type {number} */ i) => (i / n) * W;
  const y = (/** @type {number} */ v) => H - ((v - lo) / (hi - lo)) * H;
  const line = pts.map((p) => `${x(p.i).toFixed(1)},${y(/** @type {number} */ (p.y)).toFixed(1)}`).join(' ');
  const last = pts.at(-1);
  const avg = ys.reduce((s, v) => s + v, 0) / ys.length;
  const fmtDay = (/** @type {string} */ d) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  return `<section class="card mini">
    <div class="mini-head"><h2>${tr('Futteraufnahme')}</h2><button class="link small" data-action="open-intake-analysis" data-group="${esc(groupId)}">${tr('Diagramme ›')}</button></div>
    <p class="row-sub wrap">${esc(groupName)} · ${tr('kg TM je Tier und Tag, vorgelegt')} · ${tr('letzte {count} Tage', { count: days.length })}</p>
    <svg class="spark" data-action="open-intake-analysis" data-group="${esc(groupId)}" viewBox="-4 -6 ${W + 8} ${H + 12}" role="img" aria-label="${tr('Verlauf TM je Tier und Tag')}">
      <line x1="0" x2="${W}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}" class="spark-avg"/>
      <polyline points="${line}" class="spark-line"/>
      <circle cx="${x(/** @type {any} */ (last).i).toFixed(1)}" cy="${y(/** @type {number} */ (last?.y)).toFixed(1)}" r="3.5" class="spark-dot"/>
    </svg>
    <div class="spark-legend small"><span class="muted">${fmtDay(days[0].date)}</span><span>${tr('zuletzt {value}', { value: `<strong>${kg1(/** @type {number} */ (last?.y))} kg</strong>` })} · Ø ${kg1(avg)} kg</span><span class="muted">${fmtDay(days.at(-1)?.date ?? '')}</span></div>
  </section>`;
}
