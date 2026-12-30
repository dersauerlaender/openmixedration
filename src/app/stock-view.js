// Lager: Übersicht je Lagerort, Charge einlagern, Chargen-Details, Verwurf, Lagerorte. Nur Darstellung;
// Bestände rechnet der Kern (computeStock).

import { arrangeButton, hiddenTiles, renderTiles, stockTiles } from './tiles.js';
import { activeEntities, withdrawalMode, isSiloKind, batchPrices } from '../core/index.js';
import { renderSiloProfile, renderSiloLine, renderSiloRanges } from './silo-view.js';
import { esc } from './home.js';
import { tr, trMessage } from './i18n.js';
import { appointmentText } from './calendar-view.js';
import { goalText } from './stock-goals-view.js';
import { actionBar, moreFields, pageActions, isMoreOpen } from './form.js';
import { archiveButton } from './masterdata-view.js';
import { formatStock, formatDate, formatEuroPerT, formatPercent } from './format.js';

/** TM klein hinter einer FM-Menge (Bestand wird in TM geführt, FM-Zeilen addieren sich nur bei gleichem TS) @param {number|undefined} dmKg */
const tmOf = (dmKg) => (Number.isFinite(dmKg) && Math.abs(/** @type {number} */ (dmKg)) > 0.5 ? ` <span class="muted small">${tr('({amount} TM)', { amount: formatStock(/** @type {number} */ (dmKg)) })}</span>` : '');

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */
/** @typedef {ReturnType<typeof import('../core/stock.js').computeStock>} Stock */

/** Arten von Lagerorten */
export const storageKinds = () => ([
  { key: 'bunker', label: tr('Fahrsilo') },
  { key: 'heap', label: tr('Freier Haufen') },
  { key: 'bag', label: tr('Siloschlauch') },
  { key: 'bales', label: tr('Ballenlager') },
  { key: 'tower', label: tr('Hochsilo') },
  { key: 'hall', label: tr('Halle / Flachlager') },
  { key: 'tank', label: tr('Tank / Behälter') },
  { key: 'temporary', label: tr('Zwischenlager (Reste aus dem Wagen)') },
  { key: 'other', label: tr('Sonstiges') },
]);
/** Preis der Charge für Listen: wie eingegeben, mit Bezug @param {any} b @param {MasterData} master */
const priceText = (b, master) => {
  const p = batchPrices(b, master.feed[b.feedId]);
  return p.basis ? ` · ${formatEuroPerT(p.basis === 'dm' ? /** @type {number} */ (p.dm) : /** @type {number} */ (p.fm))} ${p.basis === 'dm' ? tr('TM') : tr('FM')}` : '';
};
const kindLabel = (k) => storageKinds().find((x) => x.key === k)?.label ?? '';

/** Entnahme je Lager, mit Erklärung */
export const withdrawalModes = () => ([
  { key: 'together', label: tr('Zusammen'), sub: tr('Mischlager'),
    text: tr('Die Futtermittel liegen übereinander und werden gemeinsam angeschnitten, z. B. Mais auf Gras siliert oder 1. und 3. Schnitt in Schichten. Das Lager kann in der Ration als eigene Position stehen; abgebucht wird im Verhältnis der eingelagerten Mengen. Einzeln füttern geht weiterhin.') },
  { key: 'sequential', label: tr('Nacheinander'), sub: tr('eine Charge nach der anderen'),
    text: tr('Erst wird eine Charge aufgebraucht, dann die nächste – in der Reihenfolge des Lagers (älteste oder neueste zuerst), z. B. vorn 1. Schnitt, dahinter 3. Schnitt. Solange die erste Charge Bestand hat, wird von den anderen nichts abgebucht.') },
  { key: 'separate', label: tr('Einzeln'), sub: tr('unabhängig'),
    text: tr('Die Futtermittel werden unabhängig voneinander entnommen, z. B. Halle mit Säcken oder ein Ballenlager. Jedes nach seiner eigenen Reihenfolge (älteste Charge zuerst).') },
]);

/** Entnahme mitten im Satz @param {string} mode */
const withdrawalWord = (mode) => (mode === 'together' ? tr('zusammen') : mode === 'sequential' ? tr('nacheinander') : tr('einzeln'));

/** Auswahl der Entnahme als Karten zum Antippen @param {string} current @param {string} [bind] */
export function withdrawalChoice(current, bind = 'withdrawal') {
  return `<div class="choice-list">${withdrawalModes().map((m) => `<label class="choice ${current === m.key ? 'on' : ''}">
      <input type="radio" name="withdrawal" value="${m.key}" data-bind="${bind}" data-rerender ${current === m.key ? 'checked' : ''}>
      <span><strong>${m.label}</strong> <span class="muted small">· ${m.sub}</span><br><span class="small">${esc(m.text)}</span></span>
    </label>`).join('')}</div>`;
}

/**
 * Nachfrage beim Einlagern eines weiteren Futtermittels in ein Lager mit Bestand.
 * @param {{storageName:string, newFeed:string, existing:string[], current:string}} info
 */
export function renderWithdrawalQuestion(info) {
  return `
    <section class="card">
      <h2>${tr('Wie wird aus {name} entnommen?', { name: esc(info.storageName) })}</h2>
      <p>${tr('{name} kommt zu {list}.', { name: esc(info.newFeed), list: esc(info.existing.join(', ')) })}</p>
      ${withdrawalChoice(info.current, 'choice')}
      <button class="primary big" data-action="confirm-withdrawal">${tr('Übernehmen und einlagern')}</button>
      <p class="muted small">${tr('Lässt sich später unter Stammdaten › Lagerorte ändern.')}</p>
    </section>`;
}

export const DISCARD_REASONS = ['Schimmel', 'Nacherwärmung', 'Anschnitt / Abdeckung', 'Verschmutzt', 'Sonstiges'];
export const DISCARD_QUICK = [10, 25, 50, 100];

/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((p) => esc(trMessage(p))).join('<br>')}</div>` : '');
/** @param {number|undefined} x */
export const inputNum = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');

/** Name einer Charge @param {any} b @param {MasterData} master */
export const batchName = (b, master) => `${master.feed[b.feedId]?.name ?? '?'} · ${formatDate(b.storedAt)}`;

// ---------- Übersicht ----------

/** „1 Tag“, „12 Tage“ @param {number} n */
const daysText = (n) => (n === 1 ? tr('1 Tag') : tr('{count} Tage', { count: n }));

/** Anteil des offenen Ballens als Text @param {number} f */
export const fractionText = (f) => (f >= 0.999 ? tr('voll') : Math.abs(f - 0.75) < 0.01 ? '¾' : Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 0.25) < 0.01 ? '¼' : f <= 0.001 ? tr('leer') : `${Math.round(f * 100)} %`);

/**
 * Karte „Ohne Futteraufnahme“ (Heu, Einstreu, Lockfutter): Bestand, Verbrauch je Tag, Reichweite, Stände eintragen.
 * Bestand und Verbrauch rechnet der Kern; hier nur Darstellung.
 * @param {{feedId:string, name:string, input:string, perDayFmKg?:number, remainingFmKg:number, closedBales:number, open:any, hasLevel:boolean,
 *   use:any, perDayTotalFmKg:number, daysLeft:number|null, emptyOn:string|null, lastActual:any}[]} items
 */
export function renderConsumptionCard(items) {
  if (!items.length) return '';
  const row = (/** @type {any} */ x) => {
    const stockText = x.input === 'bales'
      ? x.open && x.open.fraction > 0 ? tr('{count} Ballen + offener {part}', { count: num(x.closedBales), part: fractionText(x.open.fraction) }) : tr('{count} Ballen', { count: num(x.closedBales) })
      : formatStock(x.remainingFmKg);
    const perDay = x.use?.basis === 'levels' ? tr('{amount}/Tag', { amount: formatStock(x.perDayTotalFmKg) })
      : x.use?.basis === 'estimate' ? tr('{amount}/Tag geschätzt', { amount: formatStock(x.perDayTotalFmKg) })
        : x.perDayTotalFmKg > 0 ? (x.basis === 'plan' ? tr('{amount}/Tag laut Ration', { amount: formatStock(x.perDayTotalFmKg) }) : tr('{amount}/Tag gefüttert', { amount: formatStock(x.perDayTotalFmKg) })) : tr('Verbrauch noch unbekannt');
    const days = x.daysLeft === null ? '–' : x.daysLeft < 1 ? tr('unter 1 Tag') : daysText(Math.floor(x.daysLeft));
    const actual = x.input === 'amount' && x.lastActual
      ? `<p class="muted small">${tr('Zuletzt tatsächlich {amount}/Tag (ohne Fütterungen).', { amount: esc(formatStock(x.lastActual.restPerDayFmKg)) })}
          ${Math.abs((x.perDayFmKg ?? 0) - x.lastActual.restPerDayFmKg) > 0.5 ? `<button class="link small" data-action="level-adopt" data-feed="${esc(x.feedId)}">${tr('Als Startschätzung übernehmen')}</button>` : ''}</p>` : '';
    // Feste Zeilenform wie die Reichweite; die Zeile öffnet „Stand eintragen“ (dort Neu geöffnet / Stand / Leer)
    return `<button class="range-row mini-row${x.daysLeft !== null && x.daysLeft < 7 ? ' short' : ''}" data-action="new-level" data-feed="${esc(x.feedId)}">
      <span class="row-main"><span class="row-name">${esc(x.name)}</span><span class="row-sub">${esc(perDay)} · ${esc(stockText)}</span></span>
      <span class="num">${esc(days)} ›${x.emptyOn ? `<small>${tr('leer {date}', { date: esc(formatDate(x.emptyOn)) })}</small>` : ''}</span></button>${actual}`;
  };
  return `<section class="card"><h2>${tr('Ohne Futteraufnahme')}</h2>${items.map(row).join('')}
    <p class="muted small help-text">${tr('Heu, Einstreu und Lockfutter: Gewogenes zählt zur Futteraufnahme. Den übrigen Verbrauch rechnet die App aus den Ständen, die du einträgst. Zeile antippen, um einen neu geöffneten Ballen oder einen Stand einzutragen. Der Verbrauch ist bekannt, sobald ein zweiter Ballen geöffnet oder ein zweiter Stand eingetragen ist.')}</p></section>`;
}

/**
 * Formular „Stand eintragen“.
 * @param {{feedId:string, mode:'open'|'fraction'|'amount', date:string, time:string, batchId?:string, kgPerBale?:number, fraction?:number, fmKg?:number}} draft
 * @param {{master: MasterData, problems: string[], batches: {batchId:string, name:string, remainingCount:number, kgPerBale:number}[], last?: any, hasRange?: boolean}} info
 */
export function renderLevelForm(draft, info) {
  const feed = info.master.feed[draft.feedId];
  const when = `<div class="form">
      <label class="input"><span class="label">${tr('Datum')}</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
      <label class="input"><span class="label">${tr('Uhrzeit')}</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label></div>`;
  const body = draft.mode === 'open'
    ? `<div class="form">
        <label class="input"><span class="label">${tr('Charge des Ballens')}</span>
          <select data-bind="batchId" data-rerender><option value="">${tr('wählen …')}</option>${info.batches.map((b) => `<option value="${esc(b.batchId)}" ${b.batchId === draft.batchId ? 'selected' : ''}>${esc(b.name)} · ${tr('{count} geschlossen', { count: b.remainingCount })}</option>`).join('')}</select></label>
        <label class="input"><span class="label">${tr('Gewicht des Ballens')}</span>
          <span class="with-unit"><input data-bind="kgPerBale" data-type="number" type="text" inputmode="decimal" value="${num(draft.kgPerBale)}"> ${tr('kg FM')}</span></label></div>
       <p class="muted small help-text">${tr('Der bisher offene Ballen gilt als leer, der neue als voll.')}</p>`
    : draft.mode === 'fraction'
      ? `<div class="input"><span class="label">${tr('Wie viel ist vom offenen Ballen noch da?')}</span>
          <div class="segmented big">${[[0.75, '¾'], [0.5, '½'], [0.25, '¼'], [0, tr('leer')]].map(([f, t]) => `<button data-action="level-fraction" data-value="${f}" class="${draft.fraction === f ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
      : `<div class="form"><label class="input"><span class="label">${tr('Bestand jetzt')}</span>
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}" placeholder="${tr('0 = leer')}"> ${tr('kg FM')}</span></label></div>
         <button class="secondary" data-action="level-fraction" data-value="empty">${tr('Leer (0 kg)')}</button>`;
  // Ballen: oben umschalten zwischen „Neu geöffnet“ und „Stand“ (Anteil des offenen Ballens)
  const modes = /** @type {any} */ (feed)?.consumption?.input === 'bales'
    ? `<div class="segmented">${[['open', tr('Neu geöffnet')], ['fraction', tr('Stand')]].map(([m, t]) => `<button data-action="level-mode" data-value="${m}" class="${draft.mode === m ? 'on' : ''}">${t}</button>`).join('')}</div>`
    : '';
  return `<section class="card">
      <h2>${draft.mode === 'open' ? tr('Neu geöffnet') : tr('Stand')}: ${esc(feed?.name ?? '')}</h2>
      ${modes}
      ${problemList(info.problems)}
      ${body}${when}
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-level', cancel: tr('Abbrechen') })}
      ${pageActions({ main: [{ label: tr('Lieferung einlagern'), action: 'new-batch', data: { feed: draft.feedId } },
        ...(info.hasRange ? [{ label: tr('Reichweite berechnen'), action: 'range-detail', data: { feed: draft.feedId } }] : [])] })}
    </section>`;
}

/**
 * Reichweite je Futtermittel aus aktiven und künftigen Rationen.
 * @param {ReturnType<typeof import('../core/ranges.js').feedRanges>} ranges @param {MasterData} master
 * @param {Set<string>} [supplementFeeds] @param {boolean} [elsewhere] weitere Futtermittel stehen in „Ohne Futteraufnahme“
 */
function renderRanges(ranges, master, supplementFeeds = new Set(), elsewhere = false) {
  if (!ranges.length) return '';
  /** @param {any} r @param {boolean} [member] */
  const row = (r, member = false) => {
    const days = r.daysLeft === null ? '–' : r.daysLeft < 1 ? tr('unter 1 Tag') : daysText(Math.floor(r.daysLeft));
    const baleText = r.bales ? tr('{count} Ballen', { count: num(r.bales.remainingCount) }) : '';
    const perDayText = r.alone ? tr('allein für alle') : r.basis === 'actual' ? tr('{amount}/Tag', { amount: formatStock(r.perDayFmKg) }) : r.transition ? tr('{amount}/Tag im Übergang', { amount: formatStock(r.perDayFmKg) }) : r.basis === 'plan' ? (r.startsOn ? tr('{amount}/Tag laut Ration ab {date}', { amount: formatStock(r.perDayFmKg), date: formatDate(r.startsOn) }) : tr('{amount}/Tag laut Ration', { amount: formatStock(r.perDayFmKg) })) : tr('Verbrauch unbekannt');
    // Feste Zeilenform (Muster 8): Name | Tage, darunter eine Zeile; Rechnung und Simulation hinter der Zeile
    // Der gesuchte Wert, der Verbrauch je Tag, steht vorn; Zeitraum und Ballen je Tag stehen in der Rechnung
    const sub = [perDayText, r.noStock ? tr('kein Bestand eingetragen') : baleText || formatStock(r.remainingFmKg)].filter(Boolean).join(' · ');
    const combined = r.members?.length > 1;
    const target = combined ? `data-group="${esc(r.name)}"` : `data-feed="${esc(r.feedId)}"`;
    return `<button class="range-row mini-row${member ? ' member' : ''}${r.daysLeft !== null && r.daysLeft < 7 ? ' short' : ''}" data-action="range-detail" ${target}>
      <span class="row-main"><span class="row-name">${combined ? `${esc(r.name)} <span class="muted">${tr('zusammen')}</span>` : esc(master.feed[r.feedId]?.name ?? r.feedId)}</span><span class="row-sub">${esc(sub)}</span>${r.goal ? `<span class="row-sub${r.goal.ok ? '' : ' nutrition-warn'}">${esc(goalText(r.goal.until, r.goal.ok ? 0 : -r.goal.restFmKg))}</span>` : ''}${r.appointment?.moved ? `<span class="row-sub nutrition-warn">${esc(appointmentText(r.appointment))}</span>` : ''}</span>
      <span class="num">${esc(days)} ›${r.emptyOn ? `<small>${tr('leer {date}', { date: esc(formatDate(r.emptyOn)) })}</small>` : ''}</span></button>${supplementFeeds.has(r.feedId) ? `<button class="secondary range-extra" data-action="new-supplement-reading" data-feed="${esc(r.feedId)}">${tr('Verbrauch eintragen')}</button>` : ''}${combined ? `<details class="range-members"><summary class="small">${r.members.map((/** @type {any} */ m) => esc(master.feed[m.feedId]?.name ?? m.feedId)).join(' + ')}</summary>${r.members.map((/** @type {any} */ m) => row(m, true)).join('')}</details>` : ''}`;
  };
  const rows = ranges.map((r) => row(r)).join('');
  return `<section class="card"><h2>${tr('Reichweite je Futtermittel')}</h2>${rows}
    <button class="secondary" data-action="stock-goals">${tr('Vorratsziele festlegen')}</button>
    <p class="muted small help-text">${tr('Für alle Futtermittel aus aktiven und künftigen Rationen und alles, was in den letzten 7 Tagen verfüttert wurde (z. B. Ballen nach Bedarf), über alle Lagerorte. Grundlage ist der Verbrauch der letzten 7 Tage, ohne Verbrauch die Ration. Zufütterung (Station, von Hand) zählt geschätzt aus der Ration mit, bis du den echten Verbrauch einträgst.')}${elsewhere ? ` ${tr('Heu, Einstreu und Lockfutter stehen mit ihrer Reichweite in der Karte „Ohne Futteraufnahme“.')}` : ''}</p></section>`;
}

/** @param {Stock} stock @param {MasterData} master @param {boolean} showEmpty @param {ReturnType<typeof import('../core/ranges.js').feedRanges>} [ranges] */
export function renderStockTab(stock, master, showEmpty, ranges = [], bales = {}, supplementFeeds = new Set(), dmInfo = {}, silos = /** @type {Record<string, any>} */ ({}), consumption = /** @type {any[]} */ ([]), layout = /** @type {import('./tiles.js').TileLayout} */ ({}), wide = false) {
  const storages = activeEntities(master.storage);
  if (!storages.length) {
    return `<section class="card"><h2>${tr('Noch keine Lagerorte')}</h2>
      <p>${tr('Lege zuerst Silos und Lagerorte an, z. B. „Fahrsilo 1“ oder „Ballenlager“. Danach lassen sich Chargen einlagern, und jede Fütterung bucht automatisch nach FIFO ab.')}</p>
      <button class="primary big" data-action="new-storage">${tr('Lagerort anlegen')}</button></section>`;
  }
  const warnings = Object.entries(stock.feeds)
    .filter(([, f]) => f.recentUnbookedFmKg > 0.5)
    .map(([feedId, f]) => `<div class="message reminder"><span>${tr('{name}: {amount} in den letzten 7 Tagen gefüttert, ohne Charge im Lager.', { name: esc(master.feed[feedId]?.name ?? feedId), amount: formatStock(f.recentUnbookedFmKg) })}</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(feedId)}">${tr('Einlagern')}</button></div>`)
    .join('') + Object.entries(stock.feeds)
    .filter(([, f]) => f.recentPreStockFmKg > 0.5 && f.recentUnbookedFmKg <= 0.5)
    .map(([feedId, f]) => `<div class="message reminder"><span>${tr('{name}: {amount} vor der ersten Charge verbraucht (Altbestand). Zählt für den Verbrauch je Tag, wird aber von keiner Charge abgezogen. Kennst du die Menge, trag den Altbestand als Charge mit früherem Datum ein.', { name: esc(master.feed[feedId]?.name ?? feedId), amount: formatStock(f.recentPreStockFmKg) })}</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(feedId)}">${tr('Altbestand eintragen')}</button></div>`)
    .join('');

  // Leere Lagerorte ohne Chargen kompakt am Ende, außer „Leere Chargen anzeigen“ ist an
  const stockOf = (/** @type {any} */ st) => stock.storages[st.id] ?? { remainingFmKg: 0, remainingDmKg: 0, batchIds: [], daysLeft: null, emptyOn: null };
  const isEmpty = (/** @type {any} */ st) => !showEmpty && !stockOf(st).batchIds.some((id) => !stock.batches[id]?.empty);
  const tiles = stockTiles(storages);
  const hidden = hiddenTiles(tiles, layout);
  const emptyStorages = storages.filter((st) => isEmpty(st) && !hidden.has(`storage:${st.id}`));
  const emptyCard = emptyStorages.length ? `<section class="card storage empty-storages"><h2>${tr('Leere Lagerorte')}</h2><div class="list">${emptyStorages.map((st) => `<div class="list-row static">
      <span>${esc(st.name)}<br><span class="muted small">${esc(kindLabel(st.kind))}${st.capacityFmKg ? ` · ${formatStock(st.capacityFmKg)}` : ''}</span></span><span class="num muted">0 kg</span></div>`).join('')}</div></section>` : '';
  const card = (/** @type {any} */ st) => {
    if (isEmpty(st)) return '';
    const s = stockOf(st);
    const batches = s.batchIds.map((id) => stock.batches[id]).filter((b) => showEmpty || !b.empty);
    const fill = st.capacityFmKg ? Math.max(0, Math.min(1, s.remainingFmKg / st.capacityFmKg)) : null;
    const rows = batches.map((b) => `<button class="list-row batch ${b.empty ? 'faded' : ''}" data-action="open-batch" data-id="${esc(b.id)}">
        <span>${esc(batchName(b, master))}${b.empty ? ` · ${tr('leer')}` : ''}<br><span class="muted small">${tr('eingelagert {amount}', { amount: formatStock(b.storedFmKg) })}${b.count ? ` · ${bales[b.id] ? tr('{count} von {total} Ballen übrig', { count: num(bales[b.id].remainingCount), total: num(b.count) }) : tr('{count} Stück', { count: b.count })}` : ''}${priceText(b, master)}${b.priceProvisional && (b.pricePerT !== undefined || b.pricePerTDm !== undefined) ? ` (${tr('vorläufig')})` : ''}</span></span>
        <span class="num">${formatStock(b.remainingFmKg)}</span></button>`).join('');
    // Aufklappbar: zugeklappt Name, Art, Menge und Füllbalken; aufgeklappt Chargen, TS, Silo
    const key = `storage:${st.id}`;
    return `<section class="card storage">
      <details class="storage-fold" data-more="${esc(key)}"${isMoreOpen(key) ? ' open' : ''}>
      <summary>
        <div class="storage-head">
        <div><h2>${esc(st.name)}</h2><span class="muted small">${esc(kindLabel(st.kind))}${st.weatherExposed ? ` · ${tr('wetteroffen')}` : ''}${new Set(batches.filter((b) => !b.empty).map((b) => b.feedId)).size > 1 ? ` · ${tr('Entnahme {how}', { how: withdrawalWord(withdrawalMode(st)) })}` : ''}</span></div>
        <div class="storage-total"><strong>${formatStock(s.remainingFmKg)}</strong><span class="muted small">${tr('{amount} TM', { amount: formatStock(s.remainingDmKg) })}</span></div>
      </div>
      ${fill !== null ? `<div class="fill"><div style="width:${(fill * 100).toFixed(1)}%"></div></div>` : ''}
      </summary>
      ${fill !== null ? `<p class="muted small">${tr('{percent} von {amount}', { percent: formatPercent(fill), amount: formatStock(st.capacityFmKg ?? 0) })}</p>` : ''}
      <div class="list">${rows || `<p class="muted">${tr('Keine Charge mit Bestand.')}</p>`}</div>
      ${dmLines(batches, st, master, dmInfo)}
      ${silos[st.id] ? `<button class="silo-profile" data-action="silo-check" data-id="${esc(st.id)}" aria-label="${tr('Restlänge messen')}">${renderSiloProfile(silos[st.id], { id: `p-${st.id}` })}<span>${renderSiloLine(silos[st.id])}<br><span class="link small">${tr('Restlänge messen ›')}</span></span></button>` : ''}
      ${isSiloKind(st.kind) ? `<button class="link" data-action="silo-dims" data-id="${esc(st.id)}">${silos[st.id] ? tr('Silomaße ändern') : tr('Silomaße eintragen')}</button>` : ''}
      </details>
    </section>`;
  };
  const anyEmpty = Object.values(stock.batches).some((b) => b.empty);
  // Jedes Futtermittel nur an einer Stelle: Was in „Ohne Futteraufnahme“ steht, entfällt hier. Ist die Kachel ausgeblendet,
  // bleibt es hier; ebenso gemeinsame Reichweiten und Zufütterung (hat hier ihren eigenen Knopf).
  const inCard = new Set(hidden.has('consumption') ? [] : consumption.map((c) => c.feedId));
  const ownRanges = ranges.filter((/** @type {any} */ r) => r.members?.length > 1 || supplementFeeds.has(r.feedId) || !inCard.has(r.feedId));
  const body = renderTiles(tiles, layout, {
    ranges: () => renderRanges(ownRanges, master, supplementFeeds, ownRanges.length < ranges.length),
    consumption: () => renderConsumptionCard(consumption),
    silos: () => renderSiloRanges(storages.filter((st) => silos[st.id]).map((st) => ({ id: st.id, name: st.name, status: silos[st.id] }))),
    ...Object.fromEntries(storages.map((st) => [`storage:${st.id}`, () => card(st)])),
    empty: () => emptyCard,
    // Breit: Reichweiten links, Lagerorte rechts
  }, wide ? (key) => key === 'empty' || key.startsWith('storage:') : undefined);
  return `${warnings}${body}
    ${anyEmpty ? `<button class="link" data-action="toggle-empty">${showEmpty ? tr('Leere Chargen ausblenden') : tr('Leere Chargen anzeigen')}</button>` : ''}${arrangeButton('stock', tiles, layout)}`;
}

/**
 * TS-Gehalt je Futtermittel im Lager, antippbar zum Messen oder Schätzen. Ohne Lagerführung des TS nichts.
 * @param {any[]} batches @param {any} st @param {MasterData} master @param {Record<string, any>} dmInfo dmStatus je Futtermittel
 */
function dmLines(batches, st, master, dmInfo) {
  const feedIds = [...new Set(batches.filter((b) => !b.empty).map((b) => b.feedId))].filter((id) => dmInfo[id]?.dmFraction != null);
  if (!feedIds.length) return '';
  const age = (/** @type {number|null} */ d) => (d === null ? '' : d === 0 ? tr('heute') : d === 1 ? tr('gestern') : tr('vor {count} Tagen', { count: d }));
  return `<div class="list dm-lines">${feedIds.map((id) => {
    const s = dmInfo[id];
    const how = s.kind === 'masterdata' ? tr('noch nicht gemessen') : s.kind === 'changed' ? `${tr('geändert')} · ${tr('gemessen {percent} {when}', { percent: formatPercent(s.lastMeasured), when: age(s.ageDays) })}` : `${s.kind === 'estimated' ? `${tr('geschätzt')}${s.reason === 'other' ? '' : ` (${s.reason === 'rain' ? tr('Regen') : tr('Sonne')})`}` : tr('gemessen')} ${age(s.ageDays)}`;
    return `<button class="list-row" data-action="new-dm" data-feed="${esc(id)}" data-storage="${esc(st.id)}">
      <span>${tr('TS')} ${feedIds.length > 1 ? `${esc(master.feed[id]?.name ?? '')} ` : ''}<strong>${formatPercent(s.dmFraction)}</strong><br><span class="muted small">${how}</span></span>
      <span class="num muted">${tr('ändern ›')}</span></button>`;
  }).join('')}</div>`;
}

// ---------- Charge einlagern ----------

/** @typedef {{master: MasterData, problems: string[], suggestedPrice?: {value:number, basis:'fm'|'dm'}}} BatchFormInfo */

/** Geht es um Ballen? Dann gehören Stückzahl und Gewicht je Stück in den Hauptteil @param {any} draft @param {MasterData} master */
export const isBaleBatch = (draft, master) => /** @type {any} */ (master.storage[draft.storageId])?.kind === 'bales' || /** @type {any} */ (master.feed[draft.feedId])?.consumption?.input === 'bales';

/** Futtermittel, Lagerort und Datum @param {any} draft @param {MasterData} master */
export function batchBaseFields(draft, master) {
  const feeds = activeEntities(master.feed).filter((f) => f.stockTracked !== false);
  const storages = activeEntities(master.storage);
  return `        <label class="input"><span class="label">${tr('Futtermittel')}</span>
          <select data-bind="feedId" data-rerender data-new="feed"><option value="">${tr('wählen …')}</option>${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">${tr('＋ Neues Futtermittel …')}</option></select></label>
        <label class="input"><span class="label">${tr('Lagerort')}</span>
          <select data-bind="storageId" data-rerender data-new="storage"><option value="">${tr('wählen …')}</option>${storages.map((s) => `<option value="${esc(s.id)}" ${s.id === draft.storageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="__new">${tr('＋ Neuer Lagerort …')}</option></select></label>
        <label class="input"><span class="label">${tr('Datum')}</span><input data-bind="date" type="date" value="${esc(draft.date ?? '')}"></label>`;
}

/** Stückzahl und Gewicht je Stück @param {any} draft */
export function batchBaleFields(draft) {
  return `        <div class="two">
          <label class="input"><span class="label">${tr('Stückzahl (optional)')}</span><input data-bind="count" data-type="number" type="text" inputmode="numeric" value="${num(draft.count)}" placeholder="${tr('z. B. Ballen')}"></label>
          <label class="input"><span class="label">${tr('Gewicht je Stück (optional)')}</span>
            <span class="with-unit"><input data-bind="kgPerBale" data-type="number" type="text" inputmode="decimal" value="${num(draft.kgPerBale)}"> ${tr('kg FM')}</span></label>
        </div>
        <div class="segmented">
          <button data-action="batch-weighed" data-value="0" class="${draft.balesWeighed ? '' : 'on'}">${tr('Gewicht geschätzt')}</button>
          <button data-action="batch-weighed" data-value="1" class="${draft.balesWeighed ? 'on' : ''}">${tr('gewogen')}</button></div>`;
}

/** Menge und TS-Gehalt, bei Ballen mit Stückzahl @param {any} draft @param {MasterData} master */
export function batchAmountFields(draft, master) {
  const feed = master.feed[draft.feedId];
  const bales = isBaleBatch(draft, master);
  return `${bales ? batchBaleFields(draft) : ''}
        <label class="input"><span class="label">${tr('Menge gesamt')}</span>
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}" placeholder="${tr('z. B. {value}', { value: '450.000' })}"> ${tr('kg FM')}</span></label>
        <label class="input"><span class="label">${tr('TS-Gehalt (optional)')}</span>
          <span class="with-unit"><input data-bind="dmPercent" data-type="number" data-rerender type="text" inputmode="decimal" value="${num(draft.dmPercent)}" placeholder="${feed ? num(feed.dmFraction * 100) : ''}"> %</span>
          <span class="muted small help-text">${tr('Ohne Angabe rechnet die Charge mit dem TS-Gehalt des Futtermittels.')}</span></label>
        ${bales ? `<p class="muted small help-text">${tr('Bei Ballen reichen zwei von Stückzahl, Gewicht je Stück und Menge; der dritte Wert rechnet sich selbst.')}</p>` : ''}`;
}

/** Preis und Notiz @param {any} draft @param {BatchFormInfo} info */
export function batchPriceFields(draft, info) {
  const prices = batchPrices({ pricePerT: draft.pricePerT, pricePerTDm: draft.pricePerTDm, dmFraction: Number.isFinite(draft.dmPercent) ? draft.dmPercent / 100 : undefined }, info.master.feed[draft.feedId]);
  // Preis je t FM / je t TM: das eingegebene Feld zeigt den Entwurf, das andere den berechneten Wert (grau)
  const priceValue = (/** @type {any} */ entered, /** @type {any} */ calc) => (Number.isFinite(entered) ? inputNum(entered) : inputNum(calc));
  const priceClass = (/** @type {any} */ entered, /** @type {any} */ calc) => (!Number.isFinite(entered) && Number.isFinite(calc) ? 'computed' : '');
  return `        <div class="two">
          <label class="input"><span class="label">${tr('Preis je t FM (optional)')}</span>
            <span class="with-unit"><input data-bind="pricePerT" data-type="number" data-rerender type="text" inputmode="decimal" value="${priceValue(draft.pricePerT, prices.fm)}" class="${priceClass(draft.pricePerT, prices.fm)}"> €/t</span></label>
          <label class="input"><span class="label">${tr('Preis je t TM (optional)')}</span>
            <span class="with-unit"><input data-bind="pricePerTDm" data-type="number" data-rerender type="text" inputmode="decimal" value="${priceValue(draft.pricePerTDm, prices.dm)}" class="${priceClass(draft.pricePerTDm, prices.dm)}"> €/t</span></label>
        </div>
        <p class="muted small help-text">${tr('Eines der beiden Felder ausfüllen, das andere (grau) rechnet sich mit dem TS-Gehalt. Eigene Futtermittel: Vollkosten, Zukauf: Kaufpreis.')}</p>
        <label class="check"><input data-bind="priceProvisional" data-type="check" type="checkbox" ${draft.priceProvisional ? 'checked' : ''}> ${tr('Preis vorläufig')}</label>
        ${info.suggestedPrice !== undefined ? `<p class="muted small">${tr('Vorschlag aus der letzten Charge: {price}', { price: `${formatEuroPerT(info.suggestedPrice.value)} ${info.suggestedPrice.basis === 'dm' ? tr('TM') : tr('FM')}` })}</p>` : ''}
        <label class="input"><span class="label">${tr('Notiz (optional)')}</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="${tr('z. B. Fläche, Lieferant')}"></label>`;
}

/**
 * @param {any} draft {feedId, storageId, date, fmKg, count, dmPercent, pricePerT, priceProvisional, note}
 * @param {BatchFormInfo} info
 */
export function renderBatchForm(draft, info) {
  const extras = `${isBaleBatch(draft, info.master) ? '' : batchBaleFields(draft)}
${batchPriceFields(draft, info)}`;
  const hasExtra = [draft.pricePerT, draft.pricePerTDm, draft.count, draft.kgPerBale].some((x) => Number.isFinite(x)) || !!draft.note || !!draft.priceProvisional || info.suggestedPrice !== undefined;
  return `
    <section class="card">
      <h2>${tr('Charge einlagern')}</h2>
      ${problemList(info.problems)}
      <button class="link" data-action="form-as-wizard">${tr('Schritt für Schritt einlagern')}</button>
      <div class="form">
${batchBaseFields(draft, info.master)}
        ${batchAmountFields(draft, info.master)}
        ${moreFields(extras, { key: 'batch', open: hasExtra })}
      </div>
      <p class="muted small help-text">${tr('Fütterungen buchen automatisch von der ältesten Charge ab.')}</p>
      ${actionBar({ ok: tr('Einlagern'), okAction: 'save-batch', cancel: tr('Abbrechen') })}
    </section>`;
}

// ---------- Charge ----------

/** Aktionen der Charge-Seite: die häufigsten sichtbar, der Rest unter „Weitere Aktionen“, zerstörende mit Warnfarbe @param {any} b */
function batchActions(b) {
  const mode = (/** @type {string} */ label, /** @type {string} */ m) => ({ label, action: 'batch-mode', data: { mode: m } });
  const feedAct = { label: tr('Verfüttern'), action: 'batch-feed', data: { batch: b.id } };
  const discard = { label: tr('Verwurf'), action: 'new-discard', data: { batch: b.id } };
  const inStock = b.remainingFmKg > 0.5;
  return {
    main: inStock ? [feedAct, mode(tr('Umlagern'), 'move'), discard] : [discard, mode(tr('Inventur'), 'inventory')],
    more: [
      ...(inStock ? [mode(tr('Inventur'), 'inventory')] : []), mode(tr('Preis ändern'), 'price'), mode(tr('Datum ändern'), 'date'),
      ...(b.empty ? [] : [{ label: tr('Als leer melden'), action: 'batch-empty', danger: true }]),
      { label: tr('Einlagerung stornieren'), action: 'void-batch', danger: true },
    ],
  };
}

/** @param {any} b BatchStock @param {MasterData} master @param {{mode?: 'inventory'|'price'|'move'|'date', priceBasis?: 'fm'|'dm', problems?: string[], bales?: any, moveTo?: string, storages?: {id:string, name:string}[], nutrientRow?: string}} ui */
export function renderBatchDetail(b, master, ui) {
  const st = master.storage[b.storageId];
  const bp = batchPrices(b, master.feed[b.feedId]);
  const pb = ui.priceBasis ?? bp.basis ?? 'fm';
  const row = (label, value) => `<tr><td>${label}</td><td class="num">${value}</td></tr>`;
  const inventory = ui.mode === 'inventory' && ui.bales
    ? `<div class="form inline-form"><label class="input"><span class="label">${tr('Gezählte Ballen')}</span>
        <span class="with-unit"><input id="inv-count" type="text" inputmode="numeric" placeholder="${ui.bales.remainingCount}"> ${tr('Stück')}</span></label>
        <p class="muted small">${tr('Bestand in kg = Anzahl × Ballengewicht (≈ {amount}). Spätere Fütterungen zählen ab dieser Anzahl weiter.', { amount: formatStock(ui.bales.kgPerBale) })}</p>
        ${actionBar({ ok: tr('Übernehmen'), okAction: 'save-inventory', cancel: tr('Abbrechen'), cancelAction: 'batch-mode' })}</div>`
    : ui.mode === 'inventory'
    ? `<div class="form inline-form"><label class="input"><span class="label">${tr('Gezählter Bestand')}</span>
        <span class="with-unit"><input id="inv-kg" type="text" inputmode="decimal" placeholder="${num(Math.round(b.remainingFmKg))}"> ${tr('kg FM')}</span></label>
        ${actionBar({ ok: tr('Übernehmen'), okAction: 'save-inventory', cancel: tr('Abbrechen'), cancelAction: 'batch-mode' })}</div>`
    : '';
  const price = ui.mode === 'price'
    ? `<div class="form inline-form"><label class="input"><span class="label">${pb === 'dm' ? tr('Neuer Preis je t TM') : tr('Neuer Preis je t FM')}</span>
        <span class="with-unit"><input id="price-eur" type="text" inputmode="decimal" value="${num(pb === 'dm' ? bp.dm : bp.fm)}"> €/t</span></label>
        <div class="segmented"><button data-action="price-basis" data-value="fm" class="${pb === 'dm' ? '' : 'on'}">${tr('je t FM')}</button><button data-action="price-basis" data-value="dm" class="${pb === 'dm' ? 'on' : ''}">${tr('je t TM')}</button></div>
        <label class="check"><input id="price-prov" type="checkbox" ${b.priceProvisional ? 'checked' : ''}> ${tr('vorläufig')}</label>
        ${actionBar({ ok: tr('Speichern'), okAction: 'save-price', cancel: tr('Abbrechen'), cancelAction: 'batch-mode' })}</div>`
    : '';
  const chips = (/** @type {{id:string, name:string}[]} */ list, action, on) => `<div class="segmented groups">${list.map((x) => `<button data-action="${action}" data-id="${esc(x.id)}" class="${x.id === on ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>`;
  const dateForm = ui.mode === 'date'
    ? `<div class="form inline-form"><label class="input"><span class="label">${tr('Eingelagert am')}</span>
        <input id="stored-date" type="datetime-local" value="${esc(new Date(b.storedAt).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 16).replace(' ', 'T'))}"></label>
        ${actionBar({ ok: tr('Speichern'), okAction: 'save-stored-date', cancel: tr('Abbrechen'), cancelAction: 'batch-mode' })}
        <p class="muted small help-text">${tr('Fütterungen und Verbräuche ab diesem Zeitpunkt buchen von dieser Charge ab, auch nachgetragene. Was davor verbraucht wurde, zählt als Altbestand, solange es noch keine frühere Charge gibt.')}</p></div>`
    : '';
  const move = ui.mode === 'move'
    ? `<div class="form inline-form">
        <div class="field"><span class="label">${tr('Umlagern nach')}</span>${chips((ui.storages ?? []).filter((x) => x.id !== b.storageId), 'move-to', ui.moveTo)}</div>
        <label class="input"><span class="label">${tr('Menge')}</span><span class="with-unit"><input id="move-kg" type="text" inputmode="decimal" value="${num(Math.round(b.remainingFmKg))}"> ${tr('kg FM')}</span></label>
        ${actionBar({ ok: tr('Umlagern'), okAction: 'save-move', cancel: tr('Abbrechen'), cancelAction: 'batch-mode' })}
        <p class="muted small help-text">${tr('Die Menge wird im anderen Lager eine eigene Charge mit gleichem Alter, Preis und TS-Gehalt.')}</p></div>`
    : '';
  return `
    <section class="card">
      <h2>${esc(batchName(b, master))}</h2>
      <p class="muted">${esc(st?.name ?? '')}${b.note ? ` · ${esc(b.note)}` : ''}</p>
      ${problemList(ui.problems ?? [])}
      <table class="summary detail">
        <tbody>
          ${row(tr('Eingelagert'), formatStock(b.storedFmKg) + (b.count ? ` · ${tr('{count} Stück', { count: b.count })}` : '') + tmOf(b.storedDmKg))}
          ${ui.bales ? row(tr('Ballen übrig'), `${tr('{count} von {total}', { count: ui.bales.remainingCount, total: ui.bales.storedCount })} ${(() => { const t = [[ui.bales.fedCount, tr('verfüttert')], [ui.bales.openedCount, tr('geöffnet')], [ui.bales.discardedCount, tr('verworfen')]].filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`); if (ui.bales.inventoryCountDiff) t.push(tr('Inventur {count}', { count: `${ui.bales.inventoryCountDiff > 0 ? '+' : ''}${ui.bales.inventoryCountDiff}` })); return t.length ? `(${t.join(', ')})` : ''; })()}`) : ''}
          ${ui.bales && ui.bales.kgPerBale > 0 && Math.abs(b.remainingFmKg / ui.bales.kgPerBale - ui.bales.remainingCount) >= 1 ? row(tr('nach Bestand'), tr('≈ {count} Ballen (kg ÷ Ballengewicht)', { count: Math.round(b.remainingFmKg / ui.bales.kgPerBale) })) : ''}
          ${ui.bales ? row(tr('Ballengewicht'), `≈ ${formatStock(ui.bales.kgPerBale)} ${ui.bales.basis === 'weighed' ? tr('(gewogen, {count} Ballen)', { count: ui.bales.weighedBales }) : `(${ui.bales.basis === 'set' ? tr('von Hand gesetzt') : tr('aus der Einlagerung')})`}`) : ''}
          ${row(tr('Gefüttert'), formatStock(b.fedFmKg) + tmOf(b.fedDmKg))}
          ${b.usedFmKg > 0.5 ? row(tr('Ohne Futteraufnahme'), formatStock(b.usedFmKg) + tmOf(b.usedDmKg)) : ''}
          ${row(tr('Verwurf'), formatStock(b.discardedFmKg) + tmOf(b.discardedDmKg))}
          ${b.movedFmKg > 0.5 ? row(tr('Umgelagert'), formatStock(b.movedFmKg)) : ''}${b.movedFrom ? row(tr('Herkunft'), tr('umgelagert')) : ''}
          ${b.inventoryDiffFmKg ? row(tr('Inventurdifferenz'), `${b.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(b.inventoryDiffFmKg)}${tmOf(b.inventoryDiffDmKg)}`) : ''}
          <tr class="total"><td>${tr('Bestand')}</td><td class="num">${formatStock(b.remainingFmKg)}</td></tr>
          ${row(tr('Bestand TM'), b.dmUnknown ? tr('unbekannt') : formatStock(b.remainingDmKg))}
          ${row(tr('TS-Gehalt'), b.dmUnknown ? tr('unbekannt') : b.dmFraction !== undefined ? formatPercent(b.dmFraction) : `${tr('{percent} (Futtermittel)', { percent: formatPercent(master.feed[b.feedId]?.dmFraction ?? 0) })}${b.refDmFraction && Math.abs(b.refDmFraction - (master.feed[b.feedId]?.dmFraction ?? 0)) > 0.0005 ? ` · ${tr('bei Einlagerung {percent}', { percent: formatPercent(b.refDmFraction) })}` : ''}`)}
          ${row(tr('Preis'), bp.basis ? `${formatEuroPerT(bp.basis === 'dm' ? bp.dm : bp.fm)} ${bp.basis === 'dm' ? tr('TM') : tr('FM')}${bp.basis === 'dm' ? (bp.fm !== undefined ? ` ${tr('({amount} FM)', { amount: formatEuroPerT(bp.fm) })}` : '') : (bp.dm !== undefined ? ` ${tr('({amount} TM)', { amount: formatEuroPerT(bp.dm) })}` : '')}${b.priceProvisional ? ` · ${tr('vorläufig')}` : ''}` : '–')}
        </tbody>
      </table>
      ${inventory}${price}${dateForm}${move}
      ${ui.problems?.length ? `<div class="message">${ui.problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      ${ui.mode ? '' : ui.nutrientRow ?? ''}
      ${ui.mode ? '' : pageActions(batchActions(b))}
    </section>`;
}

// ---------- Verwurf ----------

/** @param {any} draft {batchId, fmKg, reason, note} @param {{stock: Stock, master: MasterData, problems: string[]}} info */
export function renderDiscardForm(draft, info) {
  const open = Object.values(info.stock.batches).filter((b) => !b.empty || b.id === draft.batchId)
    .sort((a, b) => (info.master.storage[a.storageId]?.name ?? '').localeCompare(info.master.storage[b.storageId]?.name ?? '', 'de') || (a.storedAt < b.storedAt ? -1 : 1));
  // Gespeichert wird immer der deutsche Grund, damit Auswertungen auf allen Geräten gleich zählen
  const label = /** @type {Record<string, string>} */ ({ Schimmel: tr('Schimmel'), 'Nacherwärmung': tr('Nacherwärmung'), 'Anschnitt / Abdeckung': tr('Anschnitt / Abdeckung'), Verschmutzt: tr('Verschmutzt'), Sonstiges: tr('Sonstiges') });
  return `
    <section class="card">
      <h2>${tr('Verwurf erfassen')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">${tr('Charge')}</span>
          <select data-bind="batchId"><option value="">${tr('wählen …')}</option>${open.map((b) => `<option value="${esc(b.id)}" ${b.id === draft.batchId ? 'selected' : ''}>${esc(info.master.storage[b.storageId]?.name ?? '')}: ${esc(batchName(b, info.master))} (${formatStock(b.remainingFmKg)})</option>`).join('')}</select></label>
        <div class="input"><span class="label">${tr('Geschätzte Menge')}</span>
          <div class="segmented">${DISCARD_QUICK.map((kg) => `<button data-action="discard-kg" data-value="${kg}" class="${draft.fmKg === kg ? 'on' : ''}">${kg} kg</button>`).join('')}</div>
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${DISCARD_QUICK.includes(draft.fmKg) ? '' : num(draft.fmKg)}" placeholder="${tr('andere Menge')}"> ${tr('kg FM')}</span></div>
        <div class="input"><span class="label">${tr('Grund')}</span>
          <div class="segmented wrap">${DISCARD_REASONS.map((r) => `<button data-action="discard-reason" data-value="${esc(r)}" class="${draft.reason === r ? 'on' : ''}">${esc(label[r] ?? r)}</button>`).join('')}</div></div>
        <label class="input"><span class="label">${tr('Notiz (optional)')}</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}"></label>
      </div>
      <p class="muted small help-text">${tr('Verwurf mindert den Bestand der Charge, zählt aber nicht als gefüttert.')}</p>
      ${actionBar({ ok: tr('Verwurf buchen'), okAction: 'save-discard', cancel: tr('Abbrechen') })}
    </section>`;
}

// ---------- Lagerorte ----------

/** @param {MasterData} master @param {Stock} stock */
export function renderStorageList(master, stock) {
  const list = activeEntities(master.storage);
  const row = (s) => `<button class="list-row" data-action="edit-storage" data-id="${esc(s.id)}">
      <span>${esc(s.name)}<br><span class="muted small">${esc(kindLabel(s.kind))}${s.capacityFmKg ? ` · ${formatStock(s.capacityFmKg)}` : ''}${withdrawalMode(s) !== 'separate' ? ` · ${tr('Entnahme {how}', { how: withdrawalWord(withdrawalMode(s)) })}` : ''}</span></span>
      <span class="num">${formatStock(stock.storages[s.id]?.remainingFmKg ?? 0)}</span></button>`;
  return `<section class="card">
      <h2>${tr('Lagerorte')}</h2>
      <button class="secondary big" data-action="new-storage">${tr('＋ Neuer Lagerort')}</button>
      <div class="list">${list.length ? list.map(row).join('') : `<p class="muted">${tr('Noch keine Lagerorte.')}</p>`}</div>
    </section>`;
}

/** @param {any} draft @param {{isNew:boolean, problems:string[], hasStock:boolean}} info */
export function renderStorageForm(draft, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? tr('Neuer Lagerort') : esc(draft.name ?? '')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">${tr('Name')}</span><input data-bind="name" type="text" value="${esc(draft.name ?? '')}" placeholder="${tr('z. B. Fahrsilo 1')}"></label>
        <label class="input"><span class="label">${tr('Art')}</span>
          <select data-bind="kind">${storageKinds().map((k) => `<option value="${k.key}" ${k.key === (draft.kind ?? 'bunker') ? 'selected' : ''}>${k.label}</option>`).join('')}</select></label>
        ${moreFields(`
        <div class="input"><span class="label">${tr('Reihenfolge der Chargen')}</span>
          <div class="choice-list">
            <label class="choice ${draft.order !== 'lifo' ? 'on' : ''}"><input type="radio" name="order" value="fifo" data-bind="order" data-rerender ${draft.order !== 'lifo' ? 'checked' : ''}>
              <span><strong>${tr('Älteste zuerst')}</strong> <span class="muted small">· ${tr('FIFO, Standard')}</span><br><span class="small">${tr('Was zuerst eingelagert wurde, wird zuerst verfüttert.')}</span></span></label>
            <label class="choice ${draft.order === 'lifo' ? 'on' : ''}"><input type="radio" name="order" value="lifo" data-bind="order" data-rerender ${draft.order === 'lifo' ? 'checked' : ''}>
              <span><strong>${tr('Neueste zuerst')}</strong> <span class="muted small">· LIFO</span><br><span class="small">${tr('Was zuletzt eingelagert wurde, wird zuerst verfüttert, z. B. wenn frisch auf einen Rest vom Vorjahr siliert wurde. Der alte Rest bleibt dann liegen, bis er gezielt gewählt oder das Neue aufgebraucht ist.')}</span></span></label>
          </div></div>
        <div class="input"><span class="label">${tr('Entnahme, wenn mehrere Futtermittel im Lager sind')}</span>
          ${withdrawalChoice(draft.withdrawal ?? (draft.mixed ? 'together' : 'separate'))}</div>
        <label class="input"><span class="label">${tr('Kapazität')}</span>
          <span class="with-unit"><input data-bind="capacityFmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.capacityFmKg)}"> ${tr('kg FM')}</span></label>
        <label class="check"><input data-bind="weatherExposed" data-type="check" type="checkbox" ${draft.weatherExposed ? 'checked' : ''}> ${tr('wetteroffen (z. B. Fahrsilo ohne Dach)')}</label>
        ${(draft.kind ?? 'bunker') === 'bunker' ? `<label class="input"><span class="label">${tr('Kammerbreite')}</span>
          <span class="with-unit"><input data-bind="chamberWidthM" data-type="number" type="text" inputmode="decimal" value="${num(draft.chamberWidthM)}"> m</span></label>
        <label class="input"><span class="label">${tr('Wandhöhe')}</span>
          <span class="with-unit"><input data-bind="wallHeightM" data-type="number" type="text" inputmode="decimal" value="${num(draft.wallHeightM)}"> m</span></label>
        <p class="muted small help-text">${tr('Beides sind Vorschläge für die Silomaße. Länge, Höhen und Querschnitt gehören zum jeweiligen Silostock und werden unter Lager beim Silo eingetragen.')}</p>` : ''}
        `, { key: 'storage', open: !!(draft.capacityFmKg || draft.weatherExposed || draft.chamberWidthM || draft.wallHeightM || draft.order === 'lifo' || (draft.withdrawal ?? (draft.mixed ? 'together' : 'separate')) !== 'separate') })}
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-storage', cancel: tr('Abbrechen') })}
      ${info.isNew ? '' : info.hasStock ? (info.stockBlock ?? '') : archiveButton('archive-storage', draft.archived)}
    </section>`;
}

/**
 * Bestand, der vor dem Archivieren weg muss: Chargen mit Menge, je mit Link zur Charge (Verfüttern, Umlagern,
 * Verwurf, Inventur).
 * @param {any[]} batches BatchStock mit Bestand @param {MasterData} master @param {string} what „Futtermittel“ oder „Lagerort“
 */
export function renderStockBlock(batches, master, what) {
  if (!batches.length) return '';
  return `<div class="message"><strong>${what === 'Das Futtermittel' ? tr('Das Futtermittel hat noch Bestand und kann erst archiviert werden, wenn er weg ist.') : tr('Der Lagerort hat noch Bestand und kann erst archiviert werden, wenn er weg ist.')}</strong>
    <div class="list">${batches.map((b) => `<button class="list-row" data-action="open-batch" data-id="${esc(b.id)}">
      <span>${esc(batchName(b, master))}<br><span class="muted small">${esc(master.storage[b.storageId]?.name ?? '')}</span></span>
      <span class="num">${formatStock(b.remainingFmKg)} ›</span></button>`).join('')}</div>
    <span class="muted small">${tr('In der Charge: verfüttern, umlagern, verwerfen oder per Inventur auf den echten Bestand setzen.')}</span></div>`;
}
