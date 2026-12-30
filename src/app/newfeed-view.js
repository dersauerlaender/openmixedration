// Futter ersetzen oder prüfen: Liste mit Höchstpreis, Seite zum Einsetzen, passende Menge eines Futters. Nur Darstellung.

import { trMessage } from './i18n.js';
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
const signed = (/** @type {number} */ x, /** @type {number} */ d, /** @type {string} */ unit) => (Math.abs(x) < 0.5 * 10 ** -d ? 'gleich' : `${x > 0 ? '+' : '−'}${n(Math.abs(x), d)}\u00a0${unit}`);
/** Kürzung zum Antippen: kg TM oder % des Futters */
const AMOUNTS = [0.5, 1, 2];
const PERCENTS = [5, 10, 20];
const CHECK_STEPS = [0.1, 0.2, 0.5];

/** Einstieg im Rationsformular */
export const renderNewFeedEntry = () => `<p class="muted small">Womit ersetzt du ein Futter am besten, zum Beispiel wenn die Silage nicht reicht? Welche Menge Biertreber passt, und was darf er kosten? Gerechnet wird mit deinen Futtermitteln und der DLG-Tabelle.</p>
    <button class="secondary" data-action="new-feeds">Ersetzen oder prüfen</button>`;

/** @typedef {{id:string, title:string, own:boolean, rough:boolean, priceDt?:number}} FeedLabel */
/** @typedef {import('../core/newfeeds.js').NewFeedResult & FeedLabel} NewFeedRow */

/** Höchstpreis in Worten @param {number|null} eurPerKg */
const maxPrice = (eurPerKg) => (eurPerKg === null ? '–' : eurPerKg <= 0 ? 'lohnt nie' : `${n(eurPerKg * 100, 1)}\u00a0€/dt`);
const amount = (/** @type {number} */ dmKg, /** @type {number} */ fmKg) => `${n(dmKg, 2)} kg TM (${n(fmKg, 2)} kg FM)`;
const page = (/** @type {string} */ body) => `<section class="card new-feeds"><h2>Futter ersetzen oder prüfen</h2>${body}</section>`;
const nutrientsMissing = (/** @type {string[]} */ names) => `<p class="message small">Für ${names.map(esc).join(', ')} fehlen Nährstoffe. Trage sie unter Stammdaten → Nährstoffe ein.</p>`;

/**
 * @param {{intake?:import('./intake-risk-view.js').IntakeChoice|null, sort?:string, maxLoss?:number, mode:string, q:string, percent?:number, need:number|null, table:boolean|undefined, options:{id:string, name:string, dmKg:number}[], replaces:string, dmKg:number, milkFactor:number, reference:string|null, combination:{components:{id:string, name:string, dmKg:number}[], milkKg:number, moreEur:number|null}|null,
 *   result:{status:'ok', dmKg:number, feeds:NewFeedRow[]}|{status:'nutrients', names:string[]}|{status:'none'}, missing:'price'|'milk'|null}} info
 * @param {string} [checkList] Auswahl beim Prüfen
 */
export function renderNewFeeds(info, checkList = '') {
  if (info.table === undefined) return '<p class="muted">Lädt …</p>';
  const tab = (/** @type {string} */ mode, /** @type {string} */ text) => `<button class="secondary${info.mode === mode ? ' on' : ''}" data-action="new-feeds-mode" data-value="${mode}" aria-pressed="${info.mode === mode}">${text}</button>`;
  const tabs = `<div class="segmented">${tab('replace', 'Futter ersetzen')}${tab('check', 'Futter prüfen')}</div>`;
  const help = info.table ? '' : moreFields(renderTableHelp(), { title: 'Mehr Futtermittel aus der DLG-Tabelle', key: 'new-feeds-table' });
  const intake = info.intake ? `<div class="form">${intakeSelect(info.intake)}</div>` : '';
  if (info.mode === 'check') return page(`${tabs}${intake}<p class="muted small">Wähle ein Futter. Die App sucht die passende Menge und den Höchstpreis.</p>
      <label class="input"><span class="label">Suchen</span><input type="search" data-check-search value="${esc(info.q)}" placeholder="z. B. Biertreber" autocomplete="off"></label>
      <div id="check-list">${checkList}</div>${help}`);
  const old = info.options.find((o) => o.id === info.replaces);
  if (!old) return page(`${tabs}<p class="message small">In dieser Ration steht kein Futtermittel am Trog, das sich ersetzen lässt.</p>`);
  const own = info.percent !== undefined && info.percent > 0;
  const button = (/** @type {'dm'|'percent'} */ kind, /** @type {number} */ x) => { const on = kind === 'dm' ? !own && x === info.dmKg : own && x === info.percent; return `<button class="secondary${on ? ' on' : ''}" data-action="new-feeds-amount" data-kind="${kind}" data-value="${x}" aria-pressed="${on}">${kind === 'dm' ? `${n(x, x % 1 ? 1 : 0)} kg TM` : `${x} %`}</button>`; };
  const head = `${tabs}${intake}<h3>Was soll weniger werden?</h3>
      <div class="segmented feeds stacked">${info.options.map((o) => `<button class="secondary${o.id === info.replaces ? ' on' : ''}" data-action="new-feeds-replace" data-id="${esc(o.id)}" aria-pressed="${o.id === info.replaces}">${esc(o.name)}<small>${n(o.dmKg, 1)} kg TM je Tier</small></button>`).join('')}</div>
      <h3>Wie viel je Tier und Tag?</h3>
      ${info.need === null ? '' : `<p class="message small">Für dein Vorratsziel muss ${esc(old.name)} um ${info.need} % weniger werden.${info.percent === info.need ? '' : ` <button class="secondary" data-action="new-feeds-amount" data-kind="percent" data-value="${info.need}">${info.need} % nehmen</button>`}</p>`}
      <div class="segmented">${AMOUNTS.map((x) => button('dm', x)).join('')}</div>
      <div class="segmented">${PERCENTS.map((x) => button('percent', x)).join('')}</div>
      <div class="form"><label class="input"><span class="label">Eigener Wert</span><span class="with-unit"><input data-bind="percent" data-type="number" data-rerender type="text" inputmode="decimal" value="${amountText(info.percent)}" placeholder="–"><span class="unit">%</span></span></label></div>`;
  if (info.result.status === 'nutrients') return page(`${head}${nutrientsMissing(info.result.names)}`);
  if (info.result.status !== 'ok') return page(`${head}<p class="message small">Damit lässt sich nichts rechnen.</p>`);
  const { feeds, dmKg } = info.result;
  const row = (/** @type {NewFeedRow} */ f) => {
    const why = [...f.worse.map((h) => hintText(`${h.key}:${h.kind}`)), ...(f.unhealthy ? ['Gesundheitsindex sinkt zu stark'] : []), ...(f.over ? [`${f.overMaker ? 'Grenze laut Hersteller' : 'Tagesmenge'} überschritten: ${f.over}`] : [])];
    const gain = f.gainEur === null || f.title === info.reference ? '' : f.gainEur > 0.005 ? `, lohnt sich` : f.gainEur < -0.005 ? `, zu teuer` : '';
    return `<button class="list-row" data-action="table-feed" data-id="${esc(f.id)}"><span>${esc(f.title)}<br><span class="muted small">Milch ${signed(f.milkKg * info.milkFactor, 1, 'kg')}${f.health === undefined ? '' : ` · Gesundheit ${signed(f.health, 0, 'Punkte')}`}${why.length ? ` · <span class="nutrition-warn">${why.map(esc).join(', ')}</span>` : ''}${f.uncorrected ? '<br>ungenauer gerechnet, Angaben fehlen' : ''}${f.priceDt === undefined ? '' : `<br>dein Preis ${n(f.priceDt, 1)} €/dt${gain}`}</span></span>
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
  const sorting = feeds.some((f) => f.health !== undefined) ? `<h3>Zuerst zeigen</h3><div class="segmented">${sortButton('money', 'Bestes fürs Geld', !health)}${sortButton('health', 'Gesündestes', health)}</div>` : '';
  const part = (/** @type {string} */ title, /** @type {NewFeedRow[]} */ list) => (list.length ? `<h3>${title}</h3><div class="list">${list.map(row).join('')}</div>` : '');
  const missing = info.missing === 'milk' ? '<p class="message small">Es fehlt der Milchpreis (unter „Milch eintragen“), deshalb gibt es keinen Höchstpreis. Oben steht, was am meisten Milch bringt.</p>'
    : info.missing === 'price' ? `<p class="message small">Für ${esc(old.name)} fehlt der Preis. ${info.reference ? `Verglichen wird deshalb mit ${esc(info.reference)}, dem besten Ersatz mit bekanntem Preis.` : 'Ohne ihn und ohne Ersatz mit Preis gibt es keinen Höchstpreis. Tippe ein Futter an und trage einen Preis ein.'}</p>` : '';
  const c = info.combination;
  const combination = c ? `<h3>Beste Kombination</h3><div class="list"><button class="list-row" data-action="table-feed" data-id="@combination"><span>${c.components.map((x) => `${n(x.dmKg, 2)} kg TM ${esc(x.name)}`).join('<br>')}<br><span class="muted small">Milch ${signed(c.milkKg * info.milkFactor, 1, 'kg')}</span></span><span class="num">${c.moreEur === null ? '' : `<strong>${signed(c.moreEur, 2, '€')}</strong> `}›</span></button></div>
      <p class="muted small">${c.moreEur === null ? 'Allein passt keines der Futter mit Preis.' : 'Mehr als das beste einzelne Futter mit Preis, je Tier und Tag.'}</p>` : '';
  return page(`${head}${missing}
      <p class="muted small">${!own && dmKg < info.dmKg - 1e-6 ? `Mehr als ${n(dmKg, 1)} kg TM ${esc(old.name)} sind nicht in der Ration. ` : own ? `Das sind ${n(dmKg, 2)} kg TM je Tier. ` : ''}Rechts steht der Höchstpreis frei Hof${info.missing === 'price' && info.reference ? '' : `: Bis dahin ist der IOFC mindestens so gut wie ${intakeMoved(info.intake) ? 'mit der jetzigen Mischung bei dieser Futteraufnahme' : 'heute'}`}. Darunter steht bei Futter mit Preis der Vorteil je Tier und Tag${info.missing === 'price' && info.reference ? ` gegenüber ${esc(info.reference)}` : ''}. Gesundheit ist die Änderung des Gesundheitsindex der Ration. ${(info.maxLoss ?? 3) >= 100 ? '' : `Futter, das ihn um mehr als ${n(info.maxLoss ?? 3, 0)} Punkte senkt, passt nicht; liegt er schon unter 70, darf er gar nicht sinken.`}</p>
      ${sorting}
      ${combination}
      ${good.length ? `${part('Deine Futtermittel', ordered(good.filter((f) => f.own), true))}${part('Kraft- und Saftfutter zum Zukaufen', ordered(good.filter((f) => !f.own && !f.rough)))}${part('Grobfutter zum Zukaufen', ordered(good.filter((f) => !f.own && f.rough)))}` : '<p class="message small">Kein Futtermittel hält alle Richtwerte und die Grenze beim Gesundheitsindex ein. Versuche eine kleinere Menge oder ein anderes Futter, das weicht.</p>'}
      ${rest.length ? moreFields(`<div class="list">${rest.map(row).join('')}</div>`, { title: `Passt nicht (${rest.length})`, key: 'new-feeds-rest' }) : ''}${help}
      <p class="muted small help-text">Verschoben wird nur zwischen dem Futter, das weicht, und dem Ersatz, alles andere bleibt gleich. Futter zum Zukaufen ist mit mittleren Tabellenwerten gerechnet. Die beste Kombination nutzt nur Futter mit Preis. „Ungenauer gerechnet“ heißt: Es fehlen Angaben, um die Höhe der Futteraufnahme einzurechnen. Tippe das Futter an, dann siehst du, welche.</p>
      <button class="link" data-action="food-limits-open">Höchstmengen je Futter ansehen oder ändern</button>`);
}

/** Auswahl beim Prüfen @param {{own:FeedLabel[], table:FeedLabel[]}} o */
export function renderCheckList({ own, table }) {
  const list = (/** @type {string} */ title, /** @type {FeedLabel[]} */ rows) => (rows.length ? `<h3>${title}</h3><div class="list">${rows.map((f) => `<button class="list-row" data-action="feed-check" data-id="${esc(f.id)}"><span>${esc(f.title)}</span><span class="num">${f.priceDt === undefined ? '' : `${n(f.priceDt, 1)} €/dt `}›</span></button>`).join('')}</div>` : '');
  return list('Deine Futtermittel', own) + list('Aus der DLG-Tabelle', table) || '<p class="muted">Nichts gefunden. Versuche ein kürzeres Wort.</p>';
}

const compareHtml = (/** @type {any} */ view) => intakeBasis(view.intake) + renderCompareBody(view.compare, { lactating: true, milkCt: view.milkCt, provisional: view.provisional, milkFactor: view.milkFactor, ranges: view.ranges, words: [intakeMoved(view.intake) ? 'bisher' : 'jetzt', 'neu'] });

/** Preis und bei neuem Futter der Name @param {any} v @param {boolean} [name] */
const newFeedFields = ({ view, draft }, name = true) => `<div class="form">${name ? `<label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(draft.name)}" autocomplete="off"></label>` : ''}
        <label class="input"><span class="label">Preis frei Hof${view.priceDate ? ` (vom ${formatDate(view.priceDate)})` : ''}</span><span class="with-unit"><input data-bind="priceDt" data-type="number" data-rerender type="text" inputmode="decimal" value="${amountText(draft.priceDt)}" placeholder="–"><span class="unit">€/dt</span></span></label></div>`;
const problemsHtml = (/** @type {string[]} */ problems) => (problems.length ? `<div class="message">${problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : '');

/** Tausch ansehen und einsetzen @param {any} v */
export function renderNewFeed(v) {
  const { view, problems } = v;
  const fresh = view.items.filter((/** @type {any} */ i) => i.id.startsWith('@new:'));
  return `<section class="card"><h2>${esc(view.title)}</h2>
      ${view.single ? `<p>${amount(view.items[0].dmKg, view.items[0].fmKg)} statt ${esc(view.replacedName)}, je Tier und Tag.</p>` : `<p>Statt ${n(view.dmKg, 2)} kg TM ${esc(view.replacedName)}, je Tier und Tag:</p><ul>${view.items.map((/** @type {any} */ i) => `<li>${amount(i.dmKg, i.fmKg)} ${esc(i.name)}</li>`).join('')}</ul>`}
      ${view.maxEurPerKg === null ? '' : view.maxEurPerKg <= 0 ? '<p class="message small">Lohnt sich auch geschenkt nicht.</p>' : `<p>Höchstens <strong>${n(view.maxEurPerKg * 100, 2)} €/dt</strong> frei Hof${view.reference && view.reference !== view.items[0].name ? `, verglichen mit ${esc(view.reference)}` : ''}.</p>`}
      ${view.over ? `<p class="message small">Damit wäre die ${view.overMaker ? 'Grenze laut Hersteller' : 'Tagesmenge'} überschritten: ${esc(view.over)}.</p>` : ''}
      ${view.unhealthy ? '<p class="message small">Damit sinkt der Gesundheitsindex der Ration weiter als erlaubt. Den Grund siehst du unter „Veränderung“.</p>' : ''}
      ${view.single ? `<button class="secondary" data-action="feed-check" data-id="${esc(v.id)}">Passende Menge suchen</button>` : ''}
      <h3>Veränderung</h3>${compareHtml(view)}
      <h3>In die Ration übernehmen</h3>
      ${problemsHtml(problems)}${view.single && !view.own ? newFeedFields(v) : ''}
      <p class="muted small">${fresh.length ? 'Legt neue Futtermittel mit den Tabellenwerten an und setzt sie in den Entwurf.' : 'Trägt die Mengen in den Entwurf ein.'} Die Ration speicherst du danach selbst.</p>
      ${renderDisclaimer()}
      ${actionBar({ ok: fresh.length ? 'Anlegen und einsetzen' : 'Mengen eintragen', okAction: 'new-feed-apply', cancel: 'Zurück' })}</section>`;
}

/** Warum mehr nicht geht @param {any} stop @param {number} step */
const stopText = (stop, step) => (stop.type === 'step' ? `weil das übrige Futter sonst um mehr als ${Math.round(step * 100)} % sinkt` : stop.type === 'health' ? 'weil der Gesundheitsindex sonst zu stark sinkt' : stop.type === 'amount' ? `wegen der ${stop.maker ? 'Grenze laut Hersteller' : 'Tagesmenge'} für ${esc(stop.name)}` : `wegen der Richtwerte${stop.hints.length ? ` (${stop.hints.map((/** @type {any} */ h) => hintText(`${h.key}:${h.kind}`)).join(', ')})` : ''}`);

/** Passende Menge und Höchstpreis eines Futters @param {any} v */
export function renderFeedCheck(v) {
  const { view, step, problems } = v;
  const { result: r } = view;
  const steps = `<h3>Übriges Futter am Trog ändert sich höchstens um</h3><div class="segmented">${CHECK_STEPS.map((s) => `<button class="secondary${s === step ? ' on' : ''}" data-action="feed-check-step" data-value="${s}" aria-pressed="${s === step}">${Math.round(s * 100)} %</button>`).join('')}</div>`;
  const card = (/** @type {string} */ body) => `<section class="card feed-check"><h2>${esc(view.title)}</h2>${body}</section>`;
  if (r.status === 'nutrients') return card(nutrientsMissing(r.names));
  if (r.status === 'none') return card(`${steps}<p class="message small">Damit lässt sich nichts rechnen.</p>`);
  if (r.status === 'unfit') return card(`${steps}<p class="message small">Passt so nicht in die Ration. Schon eine kleine Menge geht nicht, ${stopText(r.stop, step)}.</p>`);
  const fields = view.own ? (view.priceDt === undefined ? '' : `<p class="small">Dein Preis: ${n(view.priceDt, 1)} €/dt</p>`) : newFeedFields(v, false);
  const row = r.rows[view.selected];
  const fm = row ? row.dmKg / view.dmFraction : 0;
  const priced = r.rows[0].maxEurPerKg !== null, gain = r.rows[0].gainEur !== null;
  const never = priced && r.rows.every((/** @type {any} */ x) => x.maxEurPerKg <= 0);
  const head = !row ? '<p class="message small">Zu diesem Preis lohnt sich keine Menge.</p>' : never ? '<p class="message small">Lohnt sich auch geschenkt nicht.</p>' : `<p>${view.selected === r.best ? 'Passende Menge' : 'Gewählte Menge'}: <strong>${amount(row.dmKg, fm)}</strong> je Tier und Tag.</p>
      ${priced ? `<p>Höchstens <strong>${n(row.maxEurPerKg * 100, 1)} €/dt</strong> frei Hof.${gain ? ` Zu deinem Preis ${signed(row.gainEur, 2, '€')} IOFC je Tier und Tag.` : ''}</p>` : ''}
      <p class="muted small">Für ${view.animals} Tiere ${n(fm * view.animals, 0)} kg FM am Tag, ${n((fm * view.animals * 30) / 1000, 1)} t in 30 Tagen. Achte bei feuchtem Futter auf Liefermenge und Haltbarkeit.</p>`;
  const rows = r.rows.map((/** @type {any} */ x, /** @type {number} */ i) => `<button class="list-row${i === view.selected ? ' on' : ''}" data-action="feed-check-row" data-value="${i}" aria-pressed="${i === view.selected}"><span>${i === view.selected ? '<strong>' : ''}${n(x.dmKg, 2)} kg TM${i === view.selected ? '</strong>' : ''}${i === r.best ? ' ✓' : ''}<br><span class="muted small">${n(x.dmKg / view.dmFraction, 1)} kg FM · Milch ${signed(x.milkKg * view.milkFactor, 1, 'kg')}${x.health === undefined ? '' : ` · Gesundheit ${signed(x.health, 0, 'Punkte')}`}</span></span>
        <span class="num">${priced ? maxPrice(x.maxEurPerKg) : ''}${gain ? `<br><span class="muted small">${signed(x.gainEur, 2, '€')}</span>` : ''}</span></button>`).join('');
  return card(`${head}${fields}
      <h3>Mengen im Vergleich</h3><div class="list">${rows}</div>
      <p class="muted small">Mehr geht nicht, ${stopText(r.stop, step)}.${priced ? '' : ` ${view.milkCt === null ? 'Es fehlt der Milchpreis' : 'Am Trog hat kein Futter einen Preis'}, deshalb gibt es keinen Höchstpreis, und die Menge mit der meisten Milch gilt als passend.`}${r.fixed.length ? ` Ohne Preis und deshalb unverändert: ${r.fixed.map(esc).join(', ')}.` : ''}</p>
      ${steps}
      ${view.shown ? `<h3>Veränderung</h3>${compareHtml(view.shown)}
      ${r.baseGainEur > 0.01 ? `<p class="muted small">Davon gehen ${n(r.baseGainEur, 2)} € IOFC auch ohne dieses Futter, nur durch Verschieben (siehe „Vorschlag für die Mengen“). Im Höchstpreis steckt das nicht.</p>` : ''}
      <h3>In die Ration übernehmen</h3>${problemsHtml(problems)}
      ${view.own ? '' : `<div class="form"><label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(v.draft.name)}" autocomplete="off"></label></div>`}
      <p class="muted small">${view.own ? 'Trägt die Mengen in den Entwurf ein.' : 'Legt das Futtermittel mit den Tabellenwerten an und setzt alle Mengen in den Entwurf.'} Die Ration speicherst du danach selbst.</p>
      ${renderDisclaimer()}
      ${actionBar({ ok: view.own ? 'Mengen eintragen' : 'Anlegen und einsetzen', okAction: 'new-feed-apply', cancel: 'Zurück' })}` : ''}
      <p class="muted small help-text">Die App erhöht die Menge schrittweise und verteilt das übrige Futter am Trog jedes Mal neu, ohne einen Richtwert zu verschlechtern. Der Höchstpreis vergleicht mit der besten Ration ohne dieses Futter.${gain ? '' : ' Ohne Preis gilt die größte Menge als passend, deren Höchstpreis noch fast der beste ist.'}</p>`);
}
