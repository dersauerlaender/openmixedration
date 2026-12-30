// Futter ersetzen oder prüfen: Liste mit Höchstpreis, Seite zum Einsetzen, passende Menge eines Futters. Nur Darstellung.

import { trMessage, tr } from './i18n.js';
import { renderDisclaimer } from './disclaimer.js';
import { actionBar, moreFields } from './form.js';
import { formatDate } from './format.js';
import { feedFits } from '../core/index.js';
import { esc } from './home.js';
import { renderTableHelp } from './nutrient-view.js';
import { intakeBasis, intakeMoved, intakeSelect } from './intake-risk-view.js';
import { hintText, renderCompareBody } from './ration-compare.js';
import { amountText } from './ration-view.js';

const n = (/** @type {number} */ x, /** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x) < 0.5 * 10 ** -d ? 0 : x);
const signed = (/** @type {number} */ x, /** @type {number} */ d, /** @type {string} */ unit) => (Math.abs(x) < 0.5 * 10 ** -d ? tr('gleich') : `${x > 0 ? '+' : '−'}${n(Math.abs(x), d)}\u00a0${unit}`);
/** Kürzung zum Antippen: kg TM oder % des Futters */
const AMOUNTS = [0.5, 1, 2];
const PERCENTS = [5, 10, 20];
const CHECK_STEPS = [0.1, 0.2, 0.5];

/** Einstieg im Rationsformular */
export const renderNewFeedEntry = () => `<p class="muted small">${tr('Womit ersetzt du ein Futter am besten, zum Beispiel wenn die Silage nicht reicht? Welche Menge Biertreber passt, und was darf er kosten? Gerechnet wird mit deinen Futtermitteln und der DLG-Tabelle.')}</p>
    <button class="secondary" data-action="new-feeds">${tr('Ersetzen oder prüfen')}</button>`;

/** @typedef {{id:string, title:string, own:boolean, rough:boolean, priceDt?:number}} FeedLabel */
/** @typedef {import('../core/newfeeds.js').NewFeedResult & FeedLabel} NewFeedRow */

/** Höchstpreis in Worten @param {number|null} eurPerKg */
const maxPrice = (eurPerKg) => (eurPerKg === null ? '–' : eurPerKg <= 0 ? tr('lohnt nie') : `${n(eurPerKg * 100, 1)}\u00a0€/dt`);
const amount = (/** @type {number} */ dmKg, /** @type {number} */ fmKg) => tr('{count} kg TM ({count2} kg FM)', { count: n(dmKg, 2), count2: n(fmKg, 2) });
const page = (/** @type {string} */ body) => `<section class="card new-feeds"><h2>${tr('Futter ersetzen oder prüfen')}</h2>${body}</section>`;
const nutrientsMissing = (/** @type {string[]} */ names) => `<p class="message small">${tr('Für {name} fehlen Nährstoffe. Trage sie unter Stammdaten → Nährstoffe ein.', { name: names.map(esc).join(', ') })}</p>`;

/**
 * @param {{intake?:import('./intake-risk-view.js').IntakeChoice|null, sort?:string, maxLoss?:number, mode:string, q:string, percent?:number, need:number|null, table:boolean|undefined, options:{id:string, name:string, dmKg:number}[], replaces:string, dmKg:number, milkFactor:number, reference:string|null, combination:{components:{id:string, name:string, dmKg:number}[], milkKg:number, moreEur:number|null}|null,
 *   result:{status:'ok', dmKg:number, feeds:NewFeedRow[]}|{status:'nutrients', names:string[]}|{status:'none'}, missing:'price'|'milk'|null}} info
 * @param {string} [checkList] Auswahl beim Prüfen
 */
export function renderNewFeeds(info, checkList = '') {
  if (info.table === undefined) return `<p class="muted">${tr('Lädt …')}</p>`;
  const tab = (/** @type {string} */ mode, /** @type {string} */ text) => `<button class="secondary${info.mode === mode ? ' on' : ''}" data-action="new-feeds-mode" data-value="${mode}" aria-pressed="${info.mode === mode}">${text}</button>`;
  const tabs = `<div class="segmented">${tab('replace', tr('Futter ersetzen'))}${tab('check', tr('Futter prüfen'))}</div>`;
  const help = info.table ? '' : moreFields(renderTableHelp(), { title: tr('Mehr Futtermittel aus der DLG-Tabelle'), key: 'new-feeds-table' });
  const intake = info.intake ? `<div class="form">${intakeSelect(info.intake)}</div>` : '';
  if (info.mode === 'check') return page(`${tabs}${intake}<p class="muted small">${tr('Wähle ein Futter. Die App sucht die passende Menge und den Höchstpreis.')}</p>
      <label class="input"><span class="label">${tr('Suchen')}</span><input type="search" data-check-search value="${esc(info.q)}" placeholder="${tr('z. B. Biertreber')}" autocomplete="off"></label>
      <div id="check-list">${checkList}</div>${help}`);
  const old = info.options.find((o) => o.id === info.replaces);
  if (!old) return page(`${tabs}<p class="message small">${tr('In dieser Ration steht kein Futtermittel am Trog, das sich ersetzen lässt.')}</p>`);
  const own = info.percent !== undefined && info.percent > 0;
  const button = (/** @type {'dm'|'percent'} */ kind, /** @type {number} */ x) => { const on = kind === 'dm' ? !own && x === info.dmKg : own && x === info.percent; return `<button class="secondary${on ? ' on' : ''}" data-action="new-feeds-amount" data-kind="${kind}" data-value="${x}" aria-pressed="${on}">${kind === 'dm' ? tr('{count} kg TM', { count: n(x, x % 1 ? 1 : 0) }) : `${x} %`}</button>`; };
  const head = `${tabs}${intake}<h3>${tr('Was soll weniger werden?')}</h3>
      <div class="segmented feeds stacked">${info.options.map((o) => `<button class="secondary${o.id === info.replaces ? ' on' : ''}" data-action="new-feeds-replace" data-id="${esc(o.id)}" aria-pressed="${o.id === info.replaces}">${esc(o.name)}<small>${tr('{count} kg TM je Tier', { count: n(o.dmKg, 1) })}</small></button>`).join('')}</div>
      <h3>${tr('Wie viel je Tier und Tag?')}</h3>
      ${info.need === null ? '' : `<p class="message small">${tr('Für dein Vorratsziel muss {name} um {value} % weniger werden.', { name: esc(old.name), value: info.need })}${info.percent === info.need ? '' : ` <button class="secondary" data-action="new-feeds-amount" data-kind="percent" data-value="${info.need}">${tr('{value} % nehmen', { value: info.need })}</button>`}</p>`}
      <div class="segmented">${AMOUNTS.map((x) => button('dm', x)).join('')}</div>
      <div class="segmented">${PERCENTS.map((x) => button('percent', x)).join('')}</div>
      <div class="form"><label class="input"><span class="label">${tr('Eigener Wert')}</span><span class="with-unit"><input data-bind="percent" data-type="number" data-rerender type="text" inputmode="decimal" value="${amountText(info.percent)}" placeholder="–"><span class="unit">%</span></span></label></div>`;
  if (info.result.status === 'nutrients') return page(`${head}${nutrientsMissing(info.result.names)}`);
  if (info.result.status !== 'ok') return page(`${head}<p class="message small">${tr('Damit lässt sich nichts rechnen.')}</p>`);
  const { feeds, dmKg } = info.result;
  const row = (/** @type {NewFeedRow} */ f) => {
    const why = [...f.worse.map((h) => hintText(`${h.key}:${h.kind}`)), ...(f.unhealthy ? [tr('Gesundheitsindex sinkt zu stark')] : []), ...(f.over ? [f.overMaker ? tr('Grenze laut Hersteller überschritten: {list}', { list: f.over }) : tr('Tagesmenge überschritten: {list}', { list: f.over })] : [])];
    const gain = f.gainEur === null || f.title === info.reference ? '' : f.gainEur > 0.005 ? tr(', lohnt sich') : f.gainEur < -0.005 ? tr(', zu teuer') : '';
    return `<button class="list-row" data-action="table-feed" data-id="${esc(f.id)}"><span>${esc(f.title)}<br><span class="muted small">${tr('Milch {value}', { value: signed(f.milkKg * info.milkFactor, 1, 'kg') })}${f.health === undefined ? '' : ` · ${tr('Gesundheit {value}', { value: signed(f.health, 0, tr('Punkte')) })}`}${why.length ? ` · <span class="nutrition-warn">${why.map(esc).join(', ')}</span>` : ''}${f.uncorrected ? `<br>${tr('ungenauer gerechnet, Angaben fehlen')}` : ''}${f.priceDt === undefined ? '' : `<br>${tr('dein Preis {count} €/dt{value}', { count: n(f.priceDt, 1), value: gain })}`}</span></span>
        <span class="num"><strong>${maxPrice(f.maxEurPerKg)}</strong> ›${f.gainEur === null ? '' : `<br><span class="muted small">${signed(f.gainEur, 2, '€')}</span>`}</span></button>`;
  };
  // Mit Preis zählt der Vorteil, nicht der Höchstpreis
  const byGain = (/** @type {NewFeedRow} */ a, /** @type {NewFeedRow} */ b) => (b.gainEur ?? -Infinity) - (a.gainEur ?? -Infinity) || 0;
  const health = info.sort === 'health';
  // Bei gleichen Punkten bleibt die Reihenfolge nach Geld
  const points = (/** @type {NewFeedRow} */ f) => (f.health === undefined ? -Infinity : Math.round(f.health));
  const byHealth = (/** @type {NewFeedRow} */ a, /** @type {NewFeedRow} */ b) => points(b) - points(a) || 0;
  const ordered = (/** @type {NewFeedRow[]} */ list, own = false) => { const x = own ? [...list].sort(byGain) : [...list]; return health ? x.sort(byHealth) : x; };
  const good = feeds.filter(feedFits), rest = ordered(feeds.filter((f) => !feedFits(f)));
  const sortButton = (/** @type {string} */ value, /** @type {string} */ text, /** @type {boolean} */ on) => `<button class="secondary${on ? ' on' : ''}" data-action="new-feeds-sort" data-value="${value}" aria-pressed="${on}">${text}</button>`;
  const sorting = feeds.some((f) => f.health !== undefined) ? `<h3>${tr('Zuerst zeigen')}</h3><div class="segmented">${sortButton('money', tr('Bestes fürs Geld'), !health)}${sortButton('health', tr('Gesündestes'), health)}</div>` : '';
  const part = (/** @type {string} */ title, /** @type {NewFeedRow[]} */ list) => (list.length ? `<h3>${title}</h3><div class="list">${list.map(row).join('')}</div>` : '');
  const missing = info.missing === 'milk' ? `<p class="message small">${tr('Es fehlt der Milchpreis (unter „Milch eintragen“), deshalb gibt es keinen Höchstpreis. Oben steht, was am meisten Milch bringt.')}</p>`
    : info.missing === 'price' ? `<p class="message small">${tr('Für {name} fehlt der Preis.', { name: esc(old.name) })} ${info.reference ? tr('Verglichen wird deshalb mit {value}, dem besten Ersatz mit bekanntem Preis.', { value: esc(info.reference) }) : tr('Ohne ihn und ohne Ersatz mit Preis gibt es keinen Höchstpreis. Tippe ein Futter an und trage einen Preis ein.')}</p>` : '';
  const c = info.combination;
  const combination = c ? `<h3>${tr('Beste Kombination')}</h3><div class="list"><button class="list-row" data-action="table-feed" data-id="@combination"><span>${c.components.map((x) => tr('{count} kg TM {name}', { count: n(x.dmKg, 2), name: esc(x.name) })).join('<br>')}<br><span class="muted small">${tr('Milch {value}', { value: signed(c.milkKg * info.milkFactor, 1, 'kg') })}</span></span><span class="num">${c.moreEur === null ? '' : `<strong>${signed(c.moreEur, 2, '€')}</strong> `}›</span></button></div>
      <p class="muted small">${c.moreEur === null ? tr('Allein passt keines der Futter mit Preis.') : tr('Mehr als das beste einzelne Futter mit Preis, je Tier und Tag.')}</p>` : '';
  return page(`${head}${missing}
      <p class="muted small">${!own && dmKg < info.dmKg - 1e-6 ? `${tr('Mehr als {count} kg TM {name} sind nicht in der Ration.', { count: n(dmKg, 1), name: esc(old.name) })} ` : own ? `${tr('Das sind {count} kg TM je Tier.', { count: n(dmKg, 2) })} ` : ''}${tr('Rechts steht der Höchstpreis frei Hof')}${info.missing === 'price' && info.reference ? '' : intakeMoved(info.intake) ? tr(': Bis dahin ist der IOFC mindestens so gut wie mit der jetzigen Mischung bei dieser Futteraufnahme') : tr(': Bis dahin ist der IOFC mindestens so gut wie heute')}. ${tr('Darunter steht bei Futter mit Preis der Vorteil je Tier und Tag')}${info.missing === 'price' && info.reference ? ` ${tr('gegenüber {value}', { value: esc(info.reference) })}` : ''}. ${tr('Gesundheit ist die Änderung des Gesundheitsindex der Ration.')} ${(info.maxLoss ?? 3) >= 100 ? '' : tr('Futter, das ihn um mehr als {count} Punkte senkt, passt nicht; liegt er schon unter 70, darf er gar nicht sinken.', { count: n(info.maxLoss ?? 3, 0) })}</p>
      ${sorting}
      ${combination}
      ${good.length ? `${part(tr('Deine Futtermittel'), ordered(good.filter((f) => f.own), true))}${part(tr('Kraft- und Saftfutter zum Zukaufen'), ordered(good.filter((f) => !f.own && !f.rough)))}${part(tr('Grobfutter zum Zukaufen'), ordered(good.filter((f) => !f.own && f.rough)))}` : `<p class="message small">${tr('Kein Futtermittel hält alle Richtwerte und die Grenze beim Gesundheitsindex ein. Versuche eine kleinere Menge oder ein anderes Futter, das weicht.')}</p>`}
      ${rest.length ? moreFields(`<div class="list">${rest.map(row).join('')}</div>`, { title: tr('Passt nicht ({count})', { count: rest.length }), key: 'new-feeds-rest' }) : ''}${help}
      <p class="muted small help-text">${tr('Verschoben wird nur zwischen dem Futter, das weicht, und dem Ersatz, alles andere bleibt gleich. Futter zum Zukaufen ist mit mittleren Tabellenwerten gerechnet. Die beste Kombination nutzt nur Futter mit Preis. „Ungenauer gerechnet“ heißt: Es fehlen Angaben, um die Höhe der Futteraufnahme einzurechnen. Tippe das Futter an, dann siehst du, welche.')}</p>
      <button class="link" data-action="food-limits-open">${tr('Höchstmengen je Futter ansehen oder ändern')}</button>`);
}

/** Auswahl beim Prüfen @param {{own:FeedLabel[], table:FeedLabel[]}} o */
export function renderCheckList({ own, table }) {
  const list = (/** @type {string} */ title, /** @type {FeedLabel[]} */ rows) => (rows.length ? `<h3>${title}</h3><div class="list">${rows.map((f) => `<button class="list-row" data-action="feed-check" data-id="${esc(f.id)}"><span>${esc(f.title)}</span><span class="num">${f.priceDt === undefined ? '' : `${tr('{count} €/dt', { count: n(f.priceDt, 1) })} `}›</span></button>`).join('')}</div>` : '');
  return list(tr('Deine Futtermittel'), own) + list(tr('Aus der DLG-Tabelle'), table) || `<p class="muted">${tr('Nichts gefunden. Versuche ein kürzeres Wort.')}</p>`;
}

const compareHtml = (/** @type {any} */ view) => intakeBasis(view.intake) + renderCompareBody(view.compare, { lactating: true, milkCt: view.milkCt, provisional: view.provisional, milkFactor: view.milkFactor, ranges: view.ranges, words: [intakeMoved(view.intake) ? tr('bisher') : tr('jetzt'), tr('neu')] });

/** Preis und bei neuem Futter der Name @param {any} v @param {boolean} [name] */
const newFeedFields = ({ view, draft }, name = true) => `<div class="form">${name ? `<label class="input"><span class="label">${tr('Name')}</span><input data-bind="name" type="text" value="${esc(draft.name)}" autocomplete="off"></label>` : ''}
        <label class="input"><span class="label">${tr('Preis frei Hof')}${view.priceDate ? ` ${tr('(vom {date})', { date: formatDate(view.priceDate) })}` : ''}</span><span class="with-unit"><input data-bind="priceDt" data-type="number" data-rerender type="text" inputmode="decimal" value="${amountText(draft.priceDt)}" placeholder="–"><span class="unit">${tr('€/dt')}</span></span></label></div>`;
const problemsHtml = (/** @type {string[]} */ problems) => (problems.length ? `<div class="message">${problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : '');

/** Tausch ansehen und einsetzen @param {any} v */
export function renderNewFeed(v) {
  const { view, problems } = v;
  const fresh = view.items.filter((/** @type {any} */ i) => i.id.startsWith('@new:'));
  return `<section class="card"><h2>${esc(view.title)}</h2>
      ${view.single ? `<p>${tr('{value} statt {name}, je Tier und Tag.', { value: amount(view.items[0].dmKg, view.items[0].fmKg), name: esc(view.replacedName) })}</p>` : `<p>${tr('Statt {count} kg TM {name}, je Tier und Tag:', { count: n(view.dmKg, 2), name: esc(view.replacedName) })}</p><ul>${view.items.map((/** @type {any} */ i) => `<li>${amount(i.dmKg, i.fmKg)} ${esc(i.name)}</li>`).join('')}</ul>`}
      ${view.maxEurPerKg === null ? '' : view.maxEurPerKg <= 0 ? `<p class="message small">${tr('Lohnt sich auch geschenkt nicht.')}</p>` : `<p>${tr('Höchstens')} <strong>${tr('{count} €/dt', { count: n(view.maxEurPerKg * 100, 2) })}</strong> ${tr('frei Hof')}${view.reference && view.reference !== view.items[0].name ? tr(', verglichen mit {value}', { value: esc(view.reference) }) : ''}.</p>`}
      ${view.over ? `<p class="message small">${view.overMaker ? tr('Damit wäre die Grenze laut Hersteller überschritten: {list}.', { list: esc(view.over) }) : tr('Damit wäre die Tagesmenge überschritten: {list}.', { list: esc(view.over) })}</p>` : ''}
      ${view.unhealthy ? `<p class="message small">${tr('Damit sinkt der Gesundheitsindex der Ration weiter als erlaubt. Den Grund siehst du unter „Veränderung“.')}</p>` : ''}
      ${view.single ? `<button class="secondary" data-action="feed-check" data-id="${esc(v.id)}">${tr('Passende Menge suchen')}</button>` : ''}
      <h3>${tr('Veränderung')}</h3>${compareHtml(view)}
      <h3>${tr('In die Ration übernehmen')}</h3>
      ${problemsHtml(problems)}${view.single && !view.own ? newFeedFields(v) : ''}
      <p class="muted small">${fresh.length ? tr('Legt neue Futtermittel mit den Tabellenwerten an und setzt sie in den Entwurf.') : tr('Trägt die Mengen in den Entwurf ein.')} ${tr('Die Ration speicherst du danach selbst.')}</p>
      ${renderDisclaimer()}
      ${actionBar({ ok: fresh.length ? tr('Anlegen und einsetzen') : tr('Mengen eintragen'), okAction: 'new-feed-apply', cancel: tr('Zurück') })}</section>`;
}

/** Warum mehr nicht geht @param {any} stop @param {number} step */
const stopText = (stop, step) => (stop.type === 'step' ? tr('weil das übrige Futter sonst um mehr als {value} % sinkt', { value: Math.round(step * 100) }) : stop.type === 'health' ? tr('weil der Gesundheitsindex sonst zu stark sinkt') : stop.type === 'amount' ? (stop.maker ? tr('wegen der Grenze laut Hersteller für {name}', { name: esc(stop.name) }) : tr('wegen der Tagesmenge für {name}', { name: esc(stop.name) })) : `${tr('wegen der Richtwerte{count}', { count: stop.hints.length ? ` (${stop.hints.map((/** @type {any} */ h) => hintText(`${h.key}:${h.kind}`)).join(', ')})` : '' })}`);

/** Passende Menge und Höchstpreis eines Futters @param {any} v */
export function renderFeedCheck(v) {
  const { view, step, problems } = v;
  const { result: r } = view;
  const steps = `<h3>${tr('Übriges Futter am Trog ändert sich höchstens um')}</h3><div class="segmented">${CHECK_STEPS.map((s) => `<button class="secondary${s === step ? ' on' : ''}" data-action="feed-check-step" data-value="${s}" aria-pressed="${s === step}">${Math.round(s * 100)} %</button>`).join('')}</div>`;
  const card = (/** @type {string} */ body) => `<section class="card feed-check"><h2>${esc(view.title)}</h2>${body}</section>`;
  if (r.status === 'nutrients') return card(nutrientsMissing(r.names));
  if (r.status === 'none') return card(`${steps}<p class="message small">${tr('Damit lässt sich nichts rechnen.')}</p>`);
  if (r.status === 'unfit') return card(`${steps}<p class="message small">${tr('Passt so nicht in die Ration. Schon eine kleine Menge geht nicht, {value}.', { value: stopText(r.stop, step) })}</p>`);
  const fields = view.own ? (view.priceDt === undefined ? '' : `<p class="small">${tr('Dein Preis: {count} €/dt', { count: n(view.priceDt, 1) })}</p>`) : newFeedFields(v, false);
  const row = r.rows[view.selected];
  const fm = row ? row.dmKg / view.dmFraction : 0;
  const priced = r.rows[0].maxEurPerKg !== null, gain = r.rows[0].gainEur !== null;
  const never = priced && r.rows.every((/** @type {any} */ x) => x.maxEurPerKg <= 0);
  const head = !row ? `<p class="message small">${tr('Zu diesem Preis lohnt sich keine Menge.')}</p>` : never ? `<p class="message small">${tr('Lohnt sich auch geschenkt nicht.')}</p>` : `<p>${view.selected === r.best ? tr('Passende Menge') : tr('Gewählte Menge')}: <strong>${amount(row.dmKg, fm)}</strong> ${tr('je Tier und Tag.')}</p>
      ${priced ? `<p>${tr('Höchstens')} <strong>${tr('{count} €/dt', { count: n(row.maxEurPerKg * 100, 1) })}</strong> ${tr('frei Hof.')}${gain ? ` ${tr('Zu deinem Preis {value} IOFC je Tier und Tag.', { value: signed(row.gainEur, 2, '€') })}` : ''}</p>` : ''}
      <p class="muted small">${tr('Für {value} Tiere {count} kg FM am Tag, {count2} t in 30 Tagen. Achte bei feuchtem Futter auf Liefermenge und Haltbarkeit.', { value: view.animals, count: n(fm * view.animals, 0), count2: n((fm * view.animals * 30) / 1000, 1) })}</p>`;
  const rows = r.rows.map((/** @type {any} */ x, /** @type {number} */ i) => `<button class="list-row${i === view.selected ? ' on' : ''}" data-action="feed-check-row" data-value="${i}" aria-pressed="${i === view.selected}"><span>${i === view.selected ? '<strong>' : ''}${tr('{count} kg TM', { count: n(x.dmKg, 2) })}${i === view.selected ? '</strong>' : ''}${i === r.best ? ' ✓' : ''}<br><span class="muted small">${tr('{count} kg FM', { count: n(x.dmKg / view.dmFraction, 1) })} · ${tr('Milch {value}', { value: signed(x.milkKg * view.milkFactor, 1, 'kg') })}${x.health === undefined ? '' : ` · ${tr('Gesundheit {value}', { value: signed(x.health, 0, tr('Punkte')) })}`}</span></span>
        <span class="num">${priced ? maxPrice(x.maxEurPerKg) : ''}${gain ? `<br><span class="muted small">${signed(x.gainEur, 2, '€')}</span>` : ''}</span></button>`).join('');
  return card(`${head}${fields}
      <h3>${tr('Mengen im Vergleich')}</h3><div class="list">${rows}</div>
      <p class="muted small">${tr('Mehr geht nicht, {reason}.', { reason: stopText(r.stop, step) })}${priced ? '' : ` ${view.milkCt === null ? tr('Es fehlt der Milchpreis') : tr('Am Trog hat kein Futter einen Preis')}${tr(', deshalb gibt es keinen Höchstpreis, und die Menge mit der meisten Milch gilt als passend.')}`}${r.fixed.length ? ` ${tr('Ohne Preis und deshalb unverändert: {list}.', { list: r.fixed.map(esc).join(', ') })}` : ''}</p>
      ${steps}
      ${view.shown ? `<h3>${tr('Veränderung')}</h3>${compareHtml(view.shown)}
      ${r.baseGainEur > 0.01 ? `<p class="muted small">${tr('Davon gehen {count} € IOFC auch ohne dieses Futter, nur durch Verschieben (siehe „Vorschlag für die Mengen“). Im Höchstpreis steckt das nicht.', { count: n(r.baseGainEur, 2) })}</p>` : ''}
      <h3>${tr('In die Ration übernehmen')}</h3>${problemsHtml(problems)}
      ${view.own ? '' : `<div class="form"><label class="input"><span class="label">${tr('Name')}</span><input data-bind="name" type="text" value="${esc(v.draft.name)}" autocomplete="off"></label></div>`}
      <p class="muted small">${view.own ? tr('Trägt die Mengen in den Entwurf ein.') : tr('Legt das Futtermittel mit den Tabellenwerten an und setzt alle Mengen in den Entwurf.')} ${tr('Die Ration speicherst du danach selbst.')}</p>
      ${renderDisclaimer()}
      ${actionBar({ ok: view.own ? tr('Mengen eintragen') : tr('Anlegen und einsetzen'), okAction: 'new-feed-apply', cancel: tr('Zurück') })}` : ''}
      <p class="muted small help-text">${tr('Die App erhöht die Menge schrittweise und verteilt das übrige Futter am Trog jedes Mal neu, ohne einen Richtwert zu verschlechtern. Der Höchstpreis vergleicht mit der besten Ration ohne dieses Futter.')}${gain ? '' : ` ${tr('Ohne Preis gilt die größte Menge als passend, deren Höchstpreis noch fast der beste ist.')}`}</p>`);
}
