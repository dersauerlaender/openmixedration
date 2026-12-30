// Kacheln auf Startseite und im Lager selbst anordnen und ausblenden (je Gerät). Nur Darstellung: Reihenfolge und
// Ansicht „Kacheln anordnen“; gespeichert wird in main.js.

import { esc } from './home.js';
import { tr } from './i18n.js';

/**
 * intakeGroupId: feste Gruppe der Kachel „Futteraufnahme“, ohne Angabe die zuletzt gefütterte
 * @typedef {{order?:string[], hidden?:string[], intakeGroupId?:string}} TileLayout
 */
/**
 * @typedef {Object} TileInfo
 * @property {string} key fest, z. B. „ranges“ oder „storage:<ID>“
 * @property {string} name
 * @property {boolean} [required] nicht ausblendbar (z. B. „Füttern“, sonst ließe sich keine Beladung mehr starten)
 */

/** Kacheln der Startseite in der Standard-Reihenfolge @type {TileInfo[]} */
export const HOME_TILES = [
  { key: 'quick', get name() { return tr('Füttern'); }, required: true },
  { key: 'troughs', get name() { return tr('Futter im Trog'); } },
  { key: 'news', get name() { return tr('Neu in dieser Version'); } },
  { key: 'history', get name() { return tr('Letzte Fütterungen'); } },
  { key: 'intake', get name() { return tr('Futteraufnahme'); } },
  { key: 'ranges', get name() { return tr('Reichweite'); } },
];

/** Kacheln im Lager in der Standard-Reihenfolge @param {{id:string, name:string}[]} storages aktive Lagerorte @returns {TileInfo[]} */
export const stockTiles = (storages) => [
  { key: 'ranges', name: tr('Reichweite je Futtermittel') },
  { key: 'consumption', name: tr('Ohne Futteraufnahme') },
  { key: 'silos', name: tr('Silos: Restlänge und Vorschub') },
  ...storages.map((s) => ({ key: `storage:${s.id}`, name: s.name })),
  { key: 'empty', name: tr('Leere Lagerorte') },
];

/**
 * Schlüssel in der Reihenfolge des Nutzers. Neue Kacheln (z. B. ein neuer Lagerort) stehen hinter ihrem Vorgänger aus der
 * Standard-Reihenfolge, nicht mehr vorhandene entfallen.
 * @param {TileInfo[]} tiles Standard-Reihenfolge @param {TileLayout} [layout]
 * @returns {string[]}
 */
export function tileOrder(tiles, layout = {}) {
  const keys = tiles.map((t) => t.key);
  const out = [...new Set(layout.order ?? [])].filter((k) => keys.includes(k));
  keys.forEach((k, i) => {
    if (out.includes(k)) return;
    const prev = keys.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
  });
  return out;
}

/** Ausgeblendete Kacheln, ohne die nicht ausblendbaren @param {TileInfo[]} tiles @param {TileLayout} [layout] @returns {Set<string>} */
export const hiddenTiles = (tiles, layout = {}) => new Set((layout.hidden ?? []).filter((k) => tiles.some((t) => t.key === k && !t.required)));

/**
 * Sichtbare Kacheln in der Reihenfolge des Nutzers; ausgeblendete werden gar nicht erst berechnet.
 * @param {TileInfo[]} tiles @param {TileLayout|undefined} layout @param {Record<string, () => string>} html
 * @param {(key: string) => boolean} [right] nur auf breiten Bildschirmen: Welche Kacheln stehen in der rechten von zwei Spalten?
 */
export function renderTiles(tiles, layout, html, right) {
  const hidden = hiddenTiles(tiles, layout);
  const shown = tileOrder(tiles, layout).filter((k) => !hidden.has(k)).map((k) => ({ k, html: html[k]?.() ?? '' }));
  const join = (/** @type {typeof shown} */ list) => list.map((x) => x.html).join('');
  return right ? `<div class="cols"><div>${join(shown.filter((x) => !right(x.k)))}</div><div>${join(shown.filter((x) => right(x.k)))}</div></div>` : join(shown);
}

/**
 * Kachel verschieben: eine Stelle nach oben oder unten, oder ganz nach oben.
 * @param {TileInfo[]} tiles @param {TileLayout} layout @param {string} key @param {'top'|'up'|'down'} to @returns {TileLayout}
 */
export function moveTile(tiles, layout, key, to) {
  const order = tileOrder(tiles, layout);
  const i = order.indexOf(key);
  if (i < 0) return layout;
  order.splice(i, 1);
  order.splice(to === 'top' ? 0 : Math.max(0, i + (to === 'up' ? -1 : 1)), 0, key);
  return { ...layout, order };
}

/** Kachel ein- oder ausblenden @param {TileInfo[]} tiles @param {TileLayout} layout @param {string} key @returns {TileLayout} */
export function toggleTile(tiles, layout, key) {
  if (tiles.find((t) => t.key === key)?.required) return layout;
  const hidden = new Set(layout.hidden ?? []);
  if (!hidden.delete(key)) hidden.add(key);
  return { ...layout, hidden: [...hidden] };
}

/**
 * Gruppe der Kachel „Futteraufnahme“: die eingestellte, solange sie aktiv ist, sonst unter den Gruppen zum Starten die
 * mit der jüngsten Fütterung, sonst die erste.
 * @template {{id:string}} G
 * @param {G[]} active alle aktiven Gruppen @param {G[]} startable @param {Record<string, string|undefined>} lastFedAt je Gruppe
 * @param {string} [chosenId]
 * @returns {G|undefined}
 */
export function intakeGroup(active, startable, lastFedAt, chosenId) {
  const at = (/** @type {G} */ g) => lastFedAt[g.id] ?? '';
  return active.find((g) => g.id === chosenId) ?? [...startable].sort((a, b) => (at(a) === at(b) ? 0 : at(a) > at(b) ? -1 : 1))[0];
}

/** Knopf am Ende der Seite; nennt ausgeblendete Kacheln, damit nichts unbemerkt fehlt @param {'feed'|'stock'} area @param {TileInfo[]} tiles @param {TileLayout} [layout] */
export function arrangeButton(area, tiles, layout) {
  const n = hiddenTiles(tiles, layout).size;
  return `<button class="link arrange-link" data-action="open-arrange" data-value="${area}">${tr('Kacheln anordnen')}${n ? ` (${tr('{count} ausgeblendet', { count: n })})` : ''}</button>`;
}

/**
 * Ansicht „Kacheln anordnen“: Zeile antippen, dann mit den großen Knöpfen unten verschieben. Die Knöpfe stehen fest, damit
 * man mehrmals tippen kann, ohne dass die Zeile unter dem Finger wegrutscht.
 * @param {TileInfo[]} tiles @param {TileLayout} layout @param {{area:'feed'|'stock', selected?:string}} view
 * @param {{id:string, name:string}[]} [groups] aktive Gruppen, zur Wahl für die Futteraufnahme
 */
export function renderArrange(tiles, layout, view, groups = []) {
  const hidden = hiddenTiles(tiles, layout);
  const order = tileOrder(tiles, layout);
  const at = order.indexOf(view.selected ?? '');
  const rows = order.map((k) => {
    const t = /** @type {TileInfo} */ (tiles.find((x) => x.key === k));
    const off = hidden.has(k);
    return `<div class="tile-row${k === view.selected ? ' on' : ''}${off ? ' off' : ''}">
      <button class="tile-name" data-action="tile-select" data-tile="${esc(k)}" aria-pressed="${k === view.selected}">${esc(t.name)}${off ? `<small>${tr('ausgeblendet')}</small>` : ''}</button>
      ${t.required ? `<span class="muted small">${tr('immer sichtbar')}</span>` : `<button class="secondary" data-action="tile-toggle" data-tile="${esc(k)}">${off ? tr('Einblenden') : tr('Ausblenden')}</button>`}</div>`;
  }).join('');
  const move = (/** @type {string} */ to, /** @type {string} */ label, /** @type {boolean} */ ok) => `<button class="secondary big" data-action="tile-move" data-value="${to}"${ok ? '' : ' disabled'}>${label}</button>`;
  const changed = (layout.order ?? []).length > 0 || hidden.size > 0 || !!layout.intakeGroupId;
  const intake = view.area === 'feed' && groups.length > 1 && !hidden.has('intake')
    ? `<label class="input"><span class="label">${tr('Futteraufnahme zeigt')}</span><select data-intake-group>
        <option value="">${tr('Zuletzt gefütterte Gruppe')}</option>${groups.map((g) => `<option value="${esc(g.id)}"${g.id === layout.intakeGroupId ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`
    : '';
  return `<section class="card">
      <h2>${view.area === 'feed' ? tr('Startseite') : tr('Lager')}</h2>
      <p class="muted small">${tr('Kachel antippen und unten verschieben. Gilt nur auf diesem Gerät. Warnungen und Hinweise stehen immer oben.')}</p>
      <div class="tile-list">${rows}</div>
      ${intake}
      ${changed ? `<button class="link" data-action="tiles-reset">${tr('Standard wiederherstellen')}</button>` : ''}
    </section>
    <div class="action-bar tile-bar">${move('top', tr('⤒ Ganz oben'), at > 0)}${move('up', '↑ Hoch', at > 0)}${move('down', '↓ Runter', at >= 0 && at < order.length - 1)}</div>`;
}
