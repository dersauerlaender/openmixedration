// Anordnung für breite Bildschirme (PC): Seitenleiste statt Leiste unten, Inhalte in Spalten. Am Handy ändert sich nichts.
// Nur Darstellung; beim Beladen gilt immer die schmale Anordnung.

/** Ab dieser Fensterbreite. Tablets im Querformat gehören dazu */
const query = matchMedia('(min-width: 1100px)');

/** Ist das Fenster breit genug? */
export const isWide = () => query.matches;

/** Bei jedem Wechsel zwischen schmal und breit @param {() => void} fn */
export const onWideChange = (fn) => query.addEventListener('change', fn);

/** @typedef {'report'|'analysis'|'rations'|'stock'|'feed'|'list'|'journal'|'master'} WideKey */

/** Seitenleiste: Auswerten und Planen zuerst, der Stall danach */
const GROUPS = /** @type {{title:string, items:{key:WideKey, icon:string, label:string}[]}[]} */ ([
  { get title() { return tr('Auswerten'); }, items: [{ key: 'report', icon: '📊', get label() { return tr('Auswertung'); } }, { key: 'analysis', icon: '📈', get label() { return tr('Diagramme'); } }] },
  { get title() { return tr('Planen'); }, items: [{ key: 'rations', icon: '📝', get label() { return tr('Rationen'); } }, { key: 'stock', icon: '🏚', get label() { return tr('Lager und Reichweite'); } }] },
  { get title() { return tr('Stall'); }, items: [{ key: 'feed', icon: '🐄', get label() { return tr('Füttern'); } }, { key: 'list', icon: '📋', get label() { return tr('Fütterungen'); } }, { key: 'journal', icon: '🗒', get label() { return tr('Protokoll'); } }] },
  { get title() { return tr('Betrieb'); }, items: [{ key: 'master', icon: '🗂', get label() { return tr('Stammdaten'); } }] },
]);

/** Bezeichnung eines Bereichs @param {WideKey|''} key */
export const wideLabel = (key) => GROUPS.flatMap((g) => g.items).find((x) => x.key === key)?.label ?? '';

/** Welcher Eintrag gehört zur gezeigten Ansicht? @param {{tab:string, historyMode:string, view:{kind:string}|null}} s @returns {WideKey|''} '' = keiner (Einstellungen) */
export function wideKey(s) {
  if (s.view?.kind === 'settings') return '';
  if (['rations', 'ration', 'pasture'].includes(s.view?.kind ?? '')) return 'rations';
  return /** @type {WideKey} */ (s.tab === 'history' ? s.historyMode : s.tab);
}

/** @param {WideKey|''} active @param {{hints?: boolean}} [o] hints: bei „Füttern“ steht ein Hinweis, der auf der Startseite auffällt */
export function renderWideNav(active, o = {}) {
  return `<p class="nav-brand">${tr('OpenMixedRation')}</p>${GROUPS.map((g) => `<div class="nav-group"><span class="nav-title">${g.title}</span>${g.items.map((x) => `<button data-action="wide-nav" data-value="${x.key}" class="${x.key === active ? 'active' : ''}" ${x.key === active ? 'aria-current="page"' : ''}>
      <span class="ni" aria-hidden="true">${x.icon}</span><span>${x.label}</span>${x.key === 'feed' && o.hints ? `<span class="nav-dot" title="${tr('Hinweise auf der Seite Füttern')}"><span class="sr-only">${tr('Hinweise vorhanden')}</span></span>` : ''}</button>`).join('')}</div>`).join('')}`;
}import { tr } from './i18n.js';

