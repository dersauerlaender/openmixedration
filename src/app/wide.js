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
  { title: 'Auswerten', items: [{ key: 'report', icon: '📊', label: 'Auswertung' }, { key: 'analysis', icon: '📈', label: 'Diagramme' }] },
  { title: 'Planen', items: [{ key: 'rations', icon: '📝', label: 'Rationen' }, { key: 'stock', icon: '🏚', label: 'Lager und Reichweite' }] },
  { title: 'Stall', items: [{ key: 'feed', icon: '🐄', label: 'Füttern' }, { key: 'list', icon: '📋', label: 'Fütterungen' }, { key: 'journal', icon: '🗒', label: 'Protokoll' }] },
  { title: 'Betrieb', items: [{ key: 'master', icon: '🗂', label: 'Stammdaten' }] },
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
  return `<p class="nav-brand">OpenMixedRation</p>${GROUPS.map((g) => `<div class="nav-group"><span class="nav-title">${g.title}</span>${g.items.map((x) => `<button data-action="wide-nav" data-value="${x.key}" class="${x.key === active ? 'active' : ''}" ${x.key === active ? 'aria-current="page"' : ''}>
      <span class="ni" aria-hidden="true">${x.icon}</span><span>${x.label}</span>${x.key === 'feed' && o.hints ? '<span class="nav-dot" title="Hinweise auf der Seite Füttern"><span class="sr-only">Hinweise vorhanden</span></span>' : ''}</button>`).join('')}</div>`).join('')}`;
}
