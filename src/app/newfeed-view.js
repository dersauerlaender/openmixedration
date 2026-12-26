// Neue Futtermittel aus der Futterwerttabelle: Liste mit Höchstpreis und Seite zum Einsetzen. Nur Darstellung.

import { actionBar, moreFields } from './form.js';
import { formatDate } from './format.js';
import { esc } from './home.js';
import { renderTableHelp } from './nutrient-view.js';
import { hintText, renderCompareBody } from './ration-compare.js';
import { amountText } from './ration-view.js';

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x);
const signed = (/** @type {number} */ x, /** @type {number} */ d, /** @type {string} */ unit) => (Math.abs(x) < 0.5 * 10 ** -d ? 'gleich' : `${x > 0 ? '+' : '−'}${n(Math.abs(x), d)}\u00a0${unit}`);
export const NEW_FEED_AMOUNTS = [0.5, 1, 2];

/** Einstieg im Rationsformular */
export const renderNewFeedEntry = () => `<h3>Neue Futtermittel</h3>
    <p class="muted small">Welche Kraft- und Saftfutter aus der DLG-Tabelle passen zu dieser Ration, und was dürfen sie höchstens kosten?</p>
    <button class="secondary" data-action="new-feeds">Futtermittel vergleichen</button>`;

/** @typedef {import('../core/newfeeds.js').NewFeedResult & {title:string, price?:{priceDt:number, date:string}}} NewFeedRow */

/** Höchstpreis in Worten @param {number|null} eurPerKg */
const maxPrice = (eurPerKg) => (eurPerKg === null ? '–' : eurPerKg <= 0 ? 'lohnt nie' : `${n(eurPerKg * 100, 1)}\u00a0€/dt`);

/**
 * @param {{table:boolean|undefined, options:{id:string, name:string, dmKg:number}[], replaces:string, dmKg:number, milkFactor:number, result:{status:'ok', dmKg:number, feeds:NewFeedRow[]}|{status:'nutrients', names:string[]}|{status:'none'}, missing:'price'|'milk'|null}} info
 */
export function renderNewFeeds(info) {
  if (info.table === undefined) return '<p class="muted">Lädt …</p>';
  if (!info.table) return renderTableHelp();
  const old = info.options.find((o) => o.id === info.replaces);
  const page = (/** @type {string} */ body) => `<section class="card new-feeds"><h2>Neue Futtermittel</h2>${body}</section>`;
  if (!old) return page('<p class="message small">In dieser Ration steht kein Futtermittel am Trog, das sich ersetzen lässt.</p>');
  const head = `<h3>Dafür weniger</h3>
      <div class="segmented feeds stacked">${info.options.map((o) => `<button class="secondary${o.id === info.replaces ? ' on' : ''}" data-action="new-feeds-replace" data-id="${esc(o.id)}" aria-pressed="${o.id === info.replaces}">${esc(o.name)}<small>${n(o.dmKg, 1)} kg TM je Tier</small></button>`).join('')}</div>
      <h3>Menge je Tier und Tag</h3>
      <div class="segmented">${NEW_FEED_AMOUNTS.map((a) => `<button class="secondary${a === info.dmKg ? ' on' : ''}" data-action="new-feeds-amount" data-value="${a}" aria-pressed="${a === info.dmKg}">${n(a, a % 1 ? 1 : 0)} kg TM</button>`).join('')}</div>`;
  if (info.result.status === 'nutrients') return page(`${head}<p class="message small">Für ${info.result.names.map(esc).join(', ')} fehlen Nährstoffe. Trage sie unter Stammdaten → Nährstoffe ein.</p>`);
  if (info.result.status !== 'ok') return page(`${head}<p class="message small">Damit lässt sich nichts rechnen.</p>`);
  const { feeds, dmKg } = info.result;
  const row = (/** @type {NewFeedRow} */ f) => {
    const why = [...f.worse.map((h) => hintText(`${h.key}:${h.kind}`)), ...(f.over ? [`übliche Tagesmenge überschritten: ${f.over}`] : [])];
    const gain = f.price && f.maxEurPerKg !== null ? f.maxEurPerKg * 100 - f.price.priceDt : null;
    return `<button class="list-row" data-action="table-feed" data-id="${esc(f.id)}"><span>${esc(f.title)}<br><span class="muted small">Milch ${signed(f.milkKg * info.milkFactor, 1, 'kg')}${why.length ? ` · <span class="nutrition-warn">${why.map(esc).join(', ')}</span>` : ''}${f.price ? `<br>dein Preis ${n(f.price.priceDt, 1)} €/dt${gain === null ? '' : gain > 0 ? ', lohnt sich' : ', zu teuer'}` : ''}</span></span>
        <span class="num"><strong>${maxPrice(f.maxEurPerKg)}</strong> ›</span></button>`;
  };
  const good = feeds.filter((f) => !f.worse.length && !f.over);
  const rest = feeds.filter((f) => f.worse.length || f.over);
  const missing = info.missing === 'price' ? `<p class="message small">Für ${esc(old.name)} fehlt der Preis, deshalb gibt es keinen Höchstpreis. Trage ihn bei der Charge im Lager ein.</p>` : info.missing === 'milk' ? '<p class="message small">Es fehlt der Milchpreis (unter „Milch eintragen“), deshalb gibt es keinen Höchstpreis.</p>' : '';
  return page(`${head}${missing}
      <p class="muted small">${dmKg < info.dmKg - 1e-6 ? `Mehr als ${n(dmKg, 1)} kg TM ${esc(old.name)} sind nicht in der Ration. ` : ''}Rechts steht, was das Futter frei Hof je dt höchstens kosten darf, damit der IOFC gleich bleibt. Oben steht, was je kg TM am meisten wert ist; feuchtes Futter ist deshalb je dt billiger.</p>
      ${good.length ? `<h3>Passt zur Ration</h3><div class="list">${good.map(row).join('')}</div>` : '<p class="message small">Kein Futtermittel hält alle Richtwerte ein. Versuche eine kleinere Menge oder ein anderes Futter, das weicht.</p>'}
      ${rest.length ? moreFields(`<div class="list">${rest.map(row).join('')}</div>`, { title: `Verletzt einen Richtwert (${rest.length})`, key: 'new-feeds-rest' }) : ''}
      <p class="muted small help-text">Gerechnet mit mittleren Tabellenwerten. Verschoben wird nur zwischen den beiden Futtermitteln, alles andere bleibt gleich. Soll das neue Futter in ein Mischfutter, nimm „Mischfutter empfehlen“. Frage beim Händler nach Mindestmenge, Haltbarkeit und Lagerung, besonders bei feuchtem Futter.</p>`);
}

/** @param {any} v */
export function renderNewFeed(v) {
  const { view, draft, problems } = v;
  return `<section class="card"><h2>${esc(view.title)}</h2>
      <p>${n(view.dmKg, 2)} kg TM (${n(view.dmKg / view.dmFraction, 2)} kg FM) statt ${esc(view.replacedName)}, je Tier und Tag.</p>
      ${view.maxEurPerKg === null ? '' : view.maxEurPerKg <= 0 ? '<p class="message small">Lohnt sich auch geschenkt nicht.</p>' : `<p>Höchstens <strong>${n(view.maxEurPerKg * 100, 2)} €/dt</strong> frei Hof.</p>`}
      ${view.over ? `<p class="message small">Damit wäre die übliche Tagesmenge überschritten: ${esc(view.over)}.</p>` : ''}
      <h3>Veränderung</h3>${renderCompareBody(view.compare, { lactating: true, milkCt: view.milkCt, provisional: view.provisional, milkFactor: view.milkFactor, words: ['jetzt', 'neu'] })}
      <h3>In die Ration übernehmen</h3>
      ${problems.length ? `<div class="message">${problems.map(esc).join('<br>')}</div>` : ''}
      <div class="form"><label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(draft.name)}" autocomplete="off"></label>
        <label class="input"><span class="label">Preis frei Hof${view.priceDate ? ` (vom ${formatDate(view.priceDate)})` : ''}</span><span class="with-unit"><input data-bind="priceDt" data-type="number" data-rerender type="text" inputmode="decimal" value="${amountText(draft.priceDt)}" placeholder="–"><span class="unit">€/dt</span></span></label></div>
      <p class="muted small">Legt das Futtermittel mit den Tabellenwerten an und setzt es in den Entwurf. Die Ration speicherst du danach selbst.</p>
      ${actionBar({ ok: 'Anlegen und einsetzen', okAction: 'new-feed-apply', cancel: 'Zurück' })}</section>`;
}
