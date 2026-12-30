// Vergleich mit einer anderen Ration im Rationsformular: was sich bei Milch, Kosten, IOFC, Mengen und Nährstoffen ändert. Nur Darstellung.

import { tr } from './i18n.js';
import { uncorrectedHtml } from './intake-milk-view.js';
import { moreFields } from './form.js';
import { formatDate } from './format.js';
import { renderHealthChange, shownPoints } from './health-view.js';
import { esc } from './home.js';
import { goalText } from './stock-goals-view.js';
import { HINT_NAMES } from './ration-nutrition.js';

/** @typedef {import('../core/rationcompare.js').RationResult} RationResult */
/** @typedef {ReturnType<typeof import('../core/rationcompare.js').compareRations>} Comparison */
/** @typedef {ReturnType<typeof import('../core/rationrange.js').rangeChanges>} RangeChanges */

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x);
/** Unterschied mit Vorzeichen, „gleich“ unter der Anzeigegenauigkeit @param {number} x @param {number} d @param {string} unit */
const signed = (x, d, unit) => (Math.abs(x) < 0.5 * 10 ** -d ? tr('gleich') : `${x > 0 ? '+' : '−'}${n(Math.abs(x), d)}\u00a0${unit}`);

/** Verletzter Richtwert „key:kind“ in Worten @param {string} h */
export const hintText = (h) => { const [key, kind] = h.split(':'); return kind === 'low' ? tr('{name} zu niedrig', { name: HINT_NAMES[key] ?? key }) : tr('{name} zu hoch', { name: HINT_NAMES[key] ?? key }); };

const compareValues = () => /** @type {[string, string, string, number][]} */ ([
  ['me', tr('Energie (ME)'), 'MJ', 1], ['sidP', tr('Dünndarmverdauliches Protein'), 'g', 0], ['rmd', tr('Stickstoffbilanz im Pansen'), 'g N', 1], ['cp', tr('Rohprotein'), 'g', 0], ['forage', tr('Grobfutteranteil'), tr('% der TM'), 1], ['fibreFeedNdf', tr('Faser aus Grob- und Saftfutter'), 'g', 0],
  ['rumenStarchSugar', tr('Abbaubare Stärke und Zucker'), 'g', 0], ['sugar', tr('Zucker'), 'g', 0], ['fat', tr('Rohfett'), 'g', 0], ['ca', tr('Kalzium'), 'g', 1], ['p', tr('Phosphor'), 'g', 1], ['mg', tr('Magnesium'), 'g', 1], ['na', tr('Natrium'), 'g', 1], ['k', tr('Kalium'), 'g', 1], ['dcab', tr('DCAB'), 'meq', 0]]);

/**
 * @param {{now:RationResult, before:RationResult|null, diff:Comparison|null}} c
 * @param {{options:{id:string, name:string}[], selected:string, lactating:boolean, milkCt:number|null, provisional:boolean, milkFactor:number, ranges?:RangeChanges}} info
 *   milkFactor: Tiere der Gruppe je gemolkener Kuh, wie bei der Kachel „Milch geschätzt“
 */
export function renderRationCompare({ now, before, diff }, info) {
  if (!info.options.length) return '';
  const select = `<label class="input"><span class="label">${tr('Vergleichen mit')}</span><select data-compare-ration>${info.options.map((o) => `<option value="${esc(o.id)}" ${o.id === info.selected ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>`;
  const head = `<h3>${tr('Vergleich')}</h3><div class="form">${select}</div>`;
  if (!before || !diff) return `${head}<p class="muted small">${tr('Diese Ration lässt sich nicht vergleichen, weil Mengen fehlen.')}</p>`;
  if (diff.same) return `${head}<p class="muted small">${info.lactating ? tr('Die Mengen sind gleich. Ändere eine Menge, dann steht hier, was sich bei Milch, Kosten und IOFC ändert.') : tr('Die Mengen sind gleich. Ändere eine Menge, dann steht hier, was sich bei Kosten und Nährstoffen ändert.')}</p>`;
  return head + renderCompareBody({ now, before, diff }, info);
}

/** Vergleich in wenigen Worten @param {Comparison} diff @param {number} milkFactor */
export function compareResult(diff, milkFactor) {
  if (diff.same) return tr('Mengen unverändert');
  const parts = [typeof diff.milkKg === 'number' ? tr('{value} Milch', { value: signed(diff.milkKg * milkFactor, 1, 'kg') }) : '', typeof diff.iofcEur === 'number' ? tr('{value} IOFC', { value: signed(diff.iofcEur, 2, '€') }) : typeof diff.eur === 'number' ? tr('{value} Futterkosten', { value: signed(diff.eur, 2, '€') }) : ''].filter(Boolean).map((x) => { const same = tr('gleich'); return x.startsWith(`${same} `) ? `${x.slice(same.length + 1)} ${same}` : x; });
  return parts.join(', ') || tr('Mengen geändert');
}

/** Reichweite der Futtermittel, deren Verbrauch sich ändert @param {RangeChanges} ranges @param {string} was @param {string} is */
function rangesHtml(ranges, was, is) {
  if (!ranges.length) return '';
  const cell = (/** @type {import('../core/rationrange.js').Reach} */ r, /** @type {number} */ stock) => (r.daysLeft === null ? tr('kein Verbrauch') : !(stock > 0) ? tr('kein Bestand')
    : r.daysLeft > 730 ? tr('über 2 Jahre') : `${formatDate(/** @type {string} */ (r.emptyOn))}<br><span class="muted small">${tr('{count} Tage', { count: n(r.daysLeft, r.daysLeft < 10 ? 1 : 0) })}</span>`);
  return `<table class="summary compact"><thead><tr><th>${tr('Bestand reicht bis')}</th><th class="num">${was}</th><th class="num">${is}</th></tr></thead><tbody>
      ${ranges.map((r) => `<tr><td>${esc(r.name)}${r.until ? `<br><span class="small ${r.now.missingFmKg > 0 ? 'nutrition-warn' : 'muted'}">${esc(goalText(r.until, r.now.missingFmKg))}</span>` : ''}</td><td class="num">${cell(r.before, r.remainingDmKg)}</td><td class="num">${cell(r.now, r.remainingDmKg)}</td></tr>`).join('')}</tbody></table>
    <p class="muted small help-text">${tr('Gerechnet mit dem Verbrauch der letzten Tage, als würden die Mengen ab sofort gelten. Andere Gruppen, die dasselbe Futter fressen, sind eingerechnet. Futter, dessen Verbrauch sich nicht ändert, steht nur mit Vorratsziel dabei. Der Text zum Ziel gilt für die neuen Mengen.')}</p>`;
}

/**
 * Veränderung ohne Auswahl, auch für Vorschläge
 * @param {{now:RationResult, before:RationResult, diff:Comparison}} c @param {{lactating:boolean, milkCt:number|null, provisional:boolean, milkFactor:number, ranges?:RangeChanges, words?:[string, string]}} info words: Spaltennamen für die alte und die neue Seite
 */
export function renderCompareBody({ now, before, diff }, info) {
  const [was, is] = info.words ?? [tr('vorher'), tr('jetzt')];
  /** @param {string} label @param {number|undefined} d @param {number|null|undefined} value @param {string} unit @param {number} digits @param {'up'|'down'|''} [good] @param {string} [bound] „ab“ oder „bis“, wenn Preise fehlen */
  const tile = (label, d, value, unit, digits, good = '', bound = '') => {
    const tone = d === undefined || !good || Math.abs(d) < 0.5 * 10 ** -digits ? '' : (d > 0) === (good === 'up') ? ' compare-good' : ' compare-bad';
    return `<div class="tile"><span class="label">${label}</span><strong class="${tone.trim()}">${d === undefined ? '–' : signed(d, digits, unit)}</strong><span class="muted small">${value === null || value === undefined ? tr('nicht bekannt') : `${is} ${bound}${n(value, digits)}\u00a0${unit}`}</span></div>`;
  };
  // Angezeigt werden ganze Punkte; der Unterschied passt zu den Zahlen beider Seiten
  const healthTile = () => {
    const x = now.health?.score, y = before.health?.score;
    const d = diff.health === undefined || typeof x !== 'number' || typeof y !== 'number' ? undefined : shownPoints(x) - shownPoints(y);
    return tile(tr('Gesundheitsindex'), d, typeof x === 'number' ? shownPoints(x) : undefined, tr('Punkte'), 0, 'up');
  };
  const f = info.milkFactor;
  const unpriced = [...new Set([...Object.values(now.unpriced), ...Object.values(before.unpriced)].map((x) => x.name))];
  const times = (/** @type {number|undefined} */ x) => (x === undefined ? undefined : x * f);
  const open = Object.keys(now.unpriced).length > 0;
  const tiles = `<div class="tiles nutrition-tiles">
      ${info.lactating ? tile(tr('Milch je Kuh'), times(diff.milkKg), times(now.milkKg), 'kg', 1, 'up') : ''}
      ${tile(tr('Futterkosten je Tier'), diff.eur, now.eur, '€', 2, 'down', open ? tr('ab ') : '')}
      ${info.lactating ? tile(tr('IOFC je Tier'), diff.iofcEur, now.iofcEur, '€', 2, 'up', open ? tr('bis ') : '') : ''}
      ${tile(tr('Futter je Tier'), diff.dmKg, now.dmKg, tr('kg TM'), 1)}
      ${info.lactating && now.health ? healthTile() : ''}
    </div>${info.lactating && now.health && before.health ? renderHealthChange(now.health, before.health) : ''}`;
  const guide = `${diff.worse.length ? `<p class="message small"><strong>${tr('Neu außerhalb der Richtwerte:')}</strong> ${diff.worse.map(hintText).join(', ')}</p>` : ''}${diff.better.length ? `<p class="small"><strong>${info.words ? tr('Dann im Richtwert:') : tr('Jetzt im Richtwert:')}</strong> ${was} ${diff.better.map(hintText).join(', ')}</p>` : ''}`;
  const change = (/** @type {number} */ d, /** @type {number} */ digits) => (Math.abs(d) < 0.5 * 10 ** -digits ? '–' : `${d > 0 ? '+' : '−'}${n(Math.abs(d), digits)}`);
  const feeds = `<table class="summary compact"><thead><tr><th>${tr('kg TM je Tier')}</th><th class="num">${was}</th><th class="num">${is}</th><th class="num">±</th></tr></thead><tbody>
      ${diff.feeds.map((x) => `<tr><td>${esc(x.name)}</td><td class="num">${n(x.before, 2)}</td><td class="num">${n(x.now, 2)}</td><td class="num">${change(x.now - x.before, 2)}</td></tr>`).join('')}</tbody></table>`;
  const byKey = new Map(diff.perKg.map((x) => [x.key, x]));
  const values = compareValues().flatMap(([key, label, unit, digits]) => { const x = byKey.get(key); return x ? [`<tr><td>${label}<br><span class="muted small">${unit}${key === 'forage' ? '' : ` ${tr('je kg TM')}`}</span></td><td class="num">${n(x.before, digits)}</td><td class="num">${n(x.now, digits)}</td><td class="num">${change(x.now - x.before, digits)}</td></tr>`] : []; });
  // Im Rationsformular steht der Hinweis schon bei den Nährstoffen
  return `${tiles}${info.words ? uncorrectedHtml(now) : ''}${guide}${feeds}${rangesHtml(info.ranges ?? [], was, is)}
    ${values.length ? moreFields(`<table class="summary compact"><thead><tr><th>${tr('Nährstoff')}</th><th class="num">${was}</th><th class="num">${is}</th><th class="num">±</th></tr></thead><tbody>${values.join('')}</tbody></table>`, { title: tr('Nährstoffe im Vergleich'), key: 'ration-compare' }) : ''}
    ${unpriced.length ? `<p class="${diff.eur === undefined ? 'message' : 'muted'} small">${tr('Ohne Preis und bei den Kosten nicht mitgezählt: {list}.', { list: unpriced.map(esc).join(', ') })}${diff.eur === undefined ? ` ${tr('Weil sich die Menge ändert, gibt es keinen Vergleich der Kosten.')}` : ''}</p>` : ''}
    ${info.lactating && info.milkCt === null ? `<p class="muted small">${tr('Für den IOFC fehlt der Milchpreis (unter „Milch eintragen“).')}</p>` : ''}
    <p class="muted small help-text">${tr('Geschätzt nach GfE 2023 für die geplanten Mengen')}${info.lactating ? `${info.milkCt === null ? '' : `${tr(', Milchpreis {count} ct', { count: n(info.milkCt, 1) })}${info.provisional ? ` (${tr('letzter bekannter')})` : ''}`}${tr('. Mehr Futter in der Ration bringt nur mehr Milch, wenn die Kühe es auch fressen')}` : ''}. ${tr('Der Unterschied ist meist verlässlicher als die einzelnen Zahlen, weil Fehler bei Futterwerten und TS-Gehalt auf beiden Seiten gleich wirken. Nährstoffe und Preise sind auf beiden Seiten die von heute.')}${f > 1.005 ? ` ${tr('Milch je gemolkener Kuh, Kosten und IOFC je Tier der Gruppe.')}` : ''}</p>`;
}
