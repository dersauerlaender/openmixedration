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
const tmOf = (dmKg) => (Number.isFinite(dmKg) && Math.abs(/** @type {number} */ (dmKg)) > 0.5 ? ` <span class="muted small">(${formatStock(/** @type {number} */ (dmKg))} TM)</span>` : '');

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */
/** @typedef {ReturnType<typeof import('../core/stock.js').computeStock>} Stock */

export const STORAGE_KINDS = /** @type {const} */ ([
  { key: 'bunker', label: 'Fahrsilo' },
  { key: 'heap', label: 'Freier Haufen' },
  { key: 'bag', label: 'Siloschlauch' },
  { key: 'bales', label: 'Ballenlager' },
  { key: 'tower', label: 'Hochsilo' },
  { key: 'hall', label: 'Halle / Flachlager' },
  { key: 'tank', label: 'Tank / Behälter' },
  { key: 'temporary', label: 'Zwischenlager (Reste aus dem Wagen)' },
  { key: 'other', label: 'Sonstiges' },
]);
/** Preis der Charge für Listen: wie eingegeben, mit Bezug @param {any} b @param {MasterData} master */
const priceText = (b, master) => {
  const p = batchPrices(b, master.feed[b.feedId]);
  return p.basis ? ` · ${formatEuroPerT(p.basis === 'dm' ? /** @type {number} */ (p.dm) : /** @type {number} */ (p.fm))} ${p.basis === 'dm' ? 'TM' : 'FM'}` : '';
};
const kindLabel = (k) => STORAGE_KINDS.find((x) => x.key === k)?.label ?? '';

/** Entnahme je Lager, mit Erklärung */
export const WITHDRAWAL_MODES = /** @type {const} */ ([
  { key: 'together', label: 'Zusammen', sub: 'Mischlager',
    text: 'Die Futtermittel liegen übereinander und werden gemeinsam angeschnitten, z. B. Mais auf Gras siliert oder 1. und 3. Schnitt in Schichten. Das Lager kann in der Ration als eigene Position stehen; abgebucht wird im Verhältnis der eingelagerten Mengen. Einzeln füttern geht weiterhin.' },
  { key: 'sequential', label: 'Nacheinander', sub: 'eine Charge nach der anderen',
    text: 'Erst wird eine Charge aufgebraucht, dann die nächste – in der Reihenfolge des Lagers (älteste oder neueste zuerst), z. B. vorn 1. Schnitt, dahinter 3. Schnitt. Solange die erste Charge Bestand hat, wird von den anderen nichts abgebucht.' },
  { key: 'separate', label: 'Einzeln', sub: 'unabhängig',
    text: 'Die Futtermittel werden unabhängig voneinander entnommen, z. B. Halle mit Säcken oder ein Ballenlager. Jedes nach seiner eigenen Reihenfolge (älteste Charge zuerst).' },
]);

/** Auswahl der Entnahme als Karten zum Antippen @param {string} current @param {string} [bind] */
export function withdrawalChoice(current, bind = 'withdrawal') {
  return `<div class="choice-list">${WITHDRAWAL_MODES.map((m) => `<label class="choice ${current === m.key ? 'on' : ''}">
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
      <h2>Wie wird aus ${esc(info.storageName)} entnommen?</h2>
      <p>${esc(info.newFeed)} kommt zu ${esc(info.existing.join(', '))}.</p>
      ${withdrawalChoice(info.current, 'choice')}
      <button class="primary big" data-action="confirm-withdrawal">Übernehmen und einlagern</button>
      <p class="muted small">Lässt sich später unter Stammdaten › Lagerorte ändern.</p>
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

/** Anteil des offenen Ballens als Text @param {number} f */
export const fractionText = (f) => (f >= 0.999 ? 'voll' : Math.abs(f - 0.75) < 0.01 ? '¾' : Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 0.25) < 0.01 ? '¼' : f <= 0.001 ? 'leer' : `${Math.round(f * 100)} %`);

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
      ? `${num(x.closedBales)} Ballen${x.open && x.open.fraction > 0 ? ` + offener ${fractionText(x.open.fraction)}` : ''}`
      : formatStock(x.remainingFmKg);
    const perDay = x.use?.basis === 'levels' ? `${formatStock(x.perDayTotalFmKg)}/Tag`
      : x.use?.basis === 'estimate' ? `${formatStock(x.perDayTotalFmKg)}/Tag geschätzt`
        : x.perDayTotalFmKg > 0 ? `${formatStock(x.perDayTotalFmKg)}/Tag ${x.basis === 'plan' ? 'laut Ration' : 'gefüttert'}` : 'Verbrauch noch unbekannt';
    const days = x.daysLeft === null ? '–' : x.daysLeft < 1 ? 'unter 1 Tag' : `${Math.floor(x.daysLeft)} ${Math.floor(x.daysLeft) === 1 ? 'Tag' : 'Tage'}`;
    const actual = x.input === 'amount' && x.lastActual
      ? `<p class="muted small">Zuletzt tatsächlich ${esc(formatStock(x.lastActual.restPerDayFmKg))}/Tag (ohne Fütterungen).
          ${Math.abs((x.perDayFmKg ?? 0) - x.lastActual.restPerDayFmKg) > 0.5 ? `<button class="link small" data-action="level-adopt" data-feed="${esc(x.feedId)}">Als Startschätzung übernehmen</button>` : ''}</p>` : '';
    // Feste Zeilenform wie die Reichweite; die Zeile öffnet „Stand eintragen“ (dort Neu geöffnet / Stand / Leer)
    return `<button class="range-row mini-row${x.daysLeft !== null && x.daysLeft < 7 ? ' short' : ''}" data-action="new-level" data-feed="${esc(x.feedId)}">
      <span class="row-main"><span class="row-name">${esc(x.name)}</span><span class="row-sub">${esc(perDay)} · ${esc(stockText)}</span></span>
      <span class="num">${esc(days)} ›${x.emptyOn ? `<small>leer ${esc(formatDate(x.emptyOn))}</small>` : ''}</span></button>${actual}`;
  };
  return `<section class="card"><h2>Ohne Futteraufnahme</h2>${items.map(row).join('')}
    <p class="muted small help-text">Heu, Einstreu und Lockfutter: Gewogenes zählt zur Futteraufnahme. Den übrigen Verbrauch rechnet die App aus den Ständen, die du einträgst. Zeile antippen, um einen neu geöffneten Ballen oder einen Stand einzutragen. Der Verbrauch ist bekannt, sobald ein zweiter Ballen geöffnet oder ein zweiter Stand eingetragen ist.</p></section>`;
}

/**
 * Formular „Stand eintragen“.
 * @param {{feedId:string, mode:'open'|'fraction'|'amount', date:string, time:string, batchId?:string, kgPerBale?:number, fraction?:number, fmKg?:number}} draft
 * @param {{master: MasterData, problems: string[], batches: {batchId:string, name:string, remainingCount:number, kgPerBale:number}[], last?: any, hasRange?: boolean}} info
 */
export function renderLevelForm(draft, info) {
  const feed = info.master.feed[draft.feedId];
  const when = `<div class="form">
      <label class="input"><span class="label">Datum</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
      <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label></div>`;
  const body = draft.mode === 'open'
    ? `<div class="form">
        <label class="input"><span class="label">Charge des Ballens</span>
          <select data-bind="batchId" data-rerender><option value="">wählen …</option>${info.batches.map((b) => `<option value="${esc(b.batchId)}" ${b.batchId === draft.batchId ? 'selected' : ''}>${esc(b.name)} · ${b.remainingCount} geschlossen</option>`).join('')}</select></label>
        <label class="input"><span class="label">Gewicht des Ballens</span>
          <span class="with-unit"><input data-bind="kgPerBale" data-type="number" type="text" inputmode="decimal" value="${num(draft.kgPerBale)}"> kg FM</span></label></div>
       <p class="muted small help-text">Der bisher offene Ballen gilt als leer, der neue als voll.</p>`
    : draft.mode === 'fraction'
      ? `<div class="input"><span class="label">Wie viel ist vom offenen Ballen noch da?</span>
          <div class="segmented big">${[[0.75, '¾'], [0.5, '½'], [0.25, '¼'], [0, 'leer']].map(([f, t]) => `<button data-action="level-fraction" data-value="${f}" class="${draft.fraction === f ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
      : `<div class="form"><label class="input"><span class="label">Bestand jetzt</span>
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}" placeholder="0 = leer"> kg FM</span></label></div>
         <button class="secondary" data-action="level-fraction" data-value="empty">Leer (0 kg)</button>`;
  // Ballen: oben umschalten zwischen „Neu geöffnet“ und „Stand“ (Anteil des offenen Ballens)
  const modes = /** @type {any} */ (feed)?.consumption?.input === 'bales'
    ? `<div class="segmented">${[['open', 'Neu geöffnet'], ['fraction', 'Stand']].map(([m, t]) => `<button data-action="level-mode" data-value="${m}" class="${draft.mode === m ? 'on' : ''}">${t}</button>`).join('')}</div>`
    : '';
  return `<section class="card">
      <h2>${draft.mode === 'open' ? 'Neu geöffnet' : 'Stand'}: ${esc(feed?.name ?? '')}</h2>
      ${modes}
      ${problemList(info.problems)}
      ${body}${when}
      ${actionBar({ ok: 'Speichern', okAction: 'save-level', cancel: 'Abbrechen' })}
      ${pageActions({ main: [{ label: 'Lieferung einlagern', action: 'new-batch', data: { feed: draft.feedId } },
        ...(info.hasRange ? [{ label: 'Reichweite berechnen', action: 'range-detail', data: { feed: draft.feedId } }] : [])] })}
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
    const days = r.daysLeft === null ? '–' : r.daysLeft < 1 ? 'unter 1 Tag' : `${Math.floor(r.daysLeft)} ${Math.floor(r.daysLeft) === 1 ? 'Tag' : 'Tage'}`;
    const baleText = r.bales ? `${num(r.bales.remainingCount)} Ballen` : '';
    const perDayText = r.alone ? 'allein für alle' : r.basis === 'actual' ? `${formatStock(r.perDayFmKg)}/Tag` : r.transition ? `${formatStock(r.perDayFmKg)}/Tag im Übergang` : r.basis === 'plan' ? `${formatStock(r.perDayFmKg)}/Tag laut Ration${r.startsOn ? ` ab ${formatDate(r.startsOn)}` : ''}` : 'Verbrauch unbekannt';
    // Feste Zeilenform (Muster 8): Name | Tage, darunter eine Zeile; Rechnung und Simulation hinter der Zeile
    // Der gesuchte Wert, der Verbrauch je Tag, steht vorn; Zeitraum und Ballen je Tag stehen in der Rechnung
    const sub = [perDayText, r.noStock ? 'kein Bestand eingetragen' : baleText || formatStock(r.remainingFmKg)].filter(Boolean).join(' · ');
    const combined = r.members?.length > 1;
    const target = combined ? `data-group="${esc(r.name)}"` : `data-feed="${esc(r.feedId)}"`;
    return `<button class="range-row mini-row${member ? ' member' : ''}${r.daysLeft !== null && r.daysLeft < 7 ? ' short' : ''}" data-action="range-detail" ${target}>
      <span class="row-main"><span class="row-name">${combined ? `${esc(r.name)} <span class="muted">zusammen</span>` : esc(master.feed[r.feedId]?.name ?? r.feedId)}</span><span class="row-sub">${esc(sub)}</span>${r.goal ? `<span class="row-sub${r.goal.ok ? '' : ' nutrition-warn'}">${esc(goalText(r.goal.until, r.goal.ok ? 0 : -r.goal.restFmKg))}</span>` : ''}${r.appointment?.moved ? `<span class="row-sub nutrition-warn">${esc(appointmentText(r.appointment))}</span>` : ''}</span>
      <span class="num">${esc(days)} ›${r.emptyOn ? `<small>leer ${esc(formatDate(r.emptyOn))}</small>` : ''}</span></button>${supplementFeeds.has(r.feedId) ? `<button class="secondary range-extra" data-action="new-supplement-reading" data-feed="${esc(r.feedId)}">Verbrauch eintragen</button>` : ''}${combined ? `<details class="range-members"><summary class="small">${r.members.map((/** @type {any} */ m) => esc(master.feed[m.feedId]?.name ?? m.feedId)).join(' + ')}</summary>${r.members.map((/** @type {any} */ m) => row(m, true)).join('')}</details>` : ''}`;
  };
  const rows = ranges.map((r) => row(r)).join('');
  return `<section class="card"><h2>Reichweite je Futtermittel</h2>${rows}
    <button class="secondary" data-action="stock-goals">Vorratsziele festlegen</button>
    <p class="muted small help-text">Für alle Futtermittel aus aktiven und künftigen Rationen und alles, was in den letzten 7 Tagen verfüttert wurde (z. B. Ballen nach Bedarf), über alle Lagerorte. Grundlage ist der Verbrauch der letzten 7 Tage, ohne Verbrauch die Ration. Zufütterung (Station, von Hand) zählt geschätzt aus der Ration mit, bis du den echten Verbrauch einträgst.${elsewhere ? ' Heu, Einstreu und Lockfutter stehen mit ihrer Reichweite in der Karte „Ohne Futteraufnahme“.' : ''}</p></section>`;
}

/** @param {Stock} stock @param {MasterData} master @param {boolean} showEmpty @param {ReturnType<typeof import('../core/ranges.js').feedRanges>} [ranges] */
export function renderStockTab(stock, master, showEmpty, ranges = [], bales = {}, supplementFeeds = new Set(), dmInfo = {}, silos = /** @type {Record<string, any>} */ ({}), consumption = /** @type {any[]} */ ([]), layout = /** @type {import('./tiles.js').TileLayout} */ ({}), wide = false) {
  const storages = activeEntities(master.storage);
  if (!storages.length) {
    return `<section class="card"><h2>Noch keine Lagerorte</h2>
      <p>Lege zuerst Silos und Lagerorte an, z. B. „Fahrsilo 1“ oder „Ballenlager“. Danach lassen sich Chargen einlagern, und jede Fütterung bucht automatisch nach FIFO ab.</p>
      <button class="primary big" data-action="new-storage">Lagerort anlegen</button></section>`;
  }
  const warnings = Object.entries(stock.feeds)
    .filter(([, f]) => f.recentUnbookedFmKg > 0.5)
    .map(([feedId, f]) => `<div class="message reminder"><span>${esc(master.feed[feedId]?.name ?? feedId)}: ${formatStock(f.recentUnbookedFmKg)} in den letzten 7 Tagen gefüttert, ohne Charge im Lager.</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(feedId)}">Einlagern</button></div>`)
    .join('') + Object.entries(stock.feeds)
    .filter(([, f]) => f.recentPreStockFmKg > 0.5 && f.recentUnbookedFmKg <= 0.5)
    .map(([feedId, f]) => `<div class="message reminder"><span>${esc(master.feed[feedId]?.name ?? feedId)}: ${formatStock(f.recentPreStockFmKg)} vor der ersten Charge verbraucht (Altbestand). Zählt für den Verbrauch je Tag, wird aber von keiner Charge abgezogen. Kennst du die Menge, trag den Altbestand als Charge mit früherem Datum ein.</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(feedId)}">Altbestand eintragen</button></div>`)
    .join('');

  // Leere Lagerorte ohne Chargen kompakt am Ende, außer „Leere Chargen anzeigen“ ist an
  const stockOf = (/** @type {any} */ st) => stock.storages[st.id] ?? { remainingFmKg: 0, remainingDmKg: 0, batchIds: [], daysLeft: null, emptyOn: null };
  const isEmpty = (/** @type {any} */ st) => !showEmpty && !stockOf(st).batchIds.some((id) => !stock.batches[id]?.empty);
  const tiles = stockTiles(storages);
  const hidden = hiddenTiles(tiles, layout);
  const emptyStorages = storages.filter((st) => isEmpty(st) && !hidden.has(`storage:${st.id}`));
  const emptyCard = emptyStorages.length ? `<section class="card storage empty-storages"><h2>Leere Lagerorte</h2><div class="list">${emptyStorages.map((st) => `<div class="list-row static">
      <span>${esc(st.name)}<br><span class="muted small">${esc(kindLabel(st.kind))}${st.capacityFmKg ? ` · ${formatStock(st.capacityFmKg)}` : ''}</span></span><span class="num muted">0 kg</span></div>`).join('')}</div></section>` : '';
  const card = (/** @type {any} */ st) => {
    if (isEmpty(st)) return '';
    const s = stockOf(st);
    const batches = s.batchIds.map((id) => stock.batches[id]).filter((b) => showEmpty || !b.empty);
    const fill = st.capacityFmKg ? Math.max(0, Math.min(1, s.remainingFmKg / st.capacityFmKg)) : null;
    const rows = batches.map((b) => `<button class="list-row batch ${b.empty ? 'faded' : ''}" data-action="open-batch" data-id="${esc(b.id)}">
        <span>${esc(batchName(b, master))}${b.empty ? ' · leer' : ''}<br><span class="muted small">eingelagert ${formatStock(b.storedFmKg)}${b.count ? ` · ${bales[b.id] ? `${num(bales[b.id].remainingCount)} von ${num(b.count)} Ballen übrig` : `${b.count} Stück`}` : ''}${priceText(b, master)}${b.priceProvisional && (b.pricePerT !== undefined || b.pricePerTDm !== undefined) ? ' (vorläufig)' : ''}</span></span>
        <span class="num">${formatStock(b.remainingFmKg)}</span></button>`).join('');
    // Aufklappbar: zugeklappt Name, Art, Menge und Füllbalken; aufgeklappt Chargen, TS, Silo
    const key = `storage:${st.id}`;
    return `<section class="card storage">
      <details class="storage-fold" data-more="${esc(key)}"${isMoreOpen(key) ? ' open' : ''}>
      <summary>
        <div class="storage-head">
        <div><h2>${esc(st.name)}</h2><span class="muted small">${esc(kindLabel(st.kind))}${st.weatherExposed ? ' · wetteroffen' : ''}${new Set(batches.filter((b) => !b.empty).map((b) => b.feedId)).size > 1 ? ` · Entnahme ${WITHDRAWAL_MODES.find((m) => m.key === withdrawalMode(st))?.label.toLowerCase()}` : ''}</span></div>
        <div class="storage-total"><strong>${formatStock(s.remainingFmKg)}</strong><span class="muted small">${formatStock(s.remainingDmKg)} TM</span></div>
      </div>
      ${fill !== null ? `<div class="fill"><div style="width:${(fill * 100).toFixed(1)}%"></div></div>` : ''}
      </summary>
      ${fill !== null ? `<p class="muted small">${formatPercent(fill)} von ${formatStock(st.capacityFmKg ?? 0)}</p>` : ''}
      <div class="list">${rows || '<p class="muted">Keine Charge mit Bestand.</p>'}</div>
      ${dmLines(batches, st, master, dmInfo)}
      ${silos[st.id] ? `<button class="silo-profile" data-action="silo-check" data-id="${esc(st.id)}" aria-label="Restlänge messen">${renderSiloProfile(silos[st.id], { id: `p-${st.id}` })}<span>${renderSiloLine(silos[st.id])}<br><span class="link small">Restlänge messen ›</span></span></button>` : ''}
      ${isSiloKind(st.kind) ? `<button class="link" data-action="silo-dims" data-id="${esc(st.id)}">${silos[st.id] ? 'Silomaße ändern' : 'Silomaße eintragen'}</button>` : ''}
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
    ${anyEmpty ? `<button class="link" data-action="toggle-empty">${showEmpty ? 'Leere Chargen ausblenden' : 'Leere Chargen anzeigen'}</button>` : ''}${arrangeButton('stock', tiles, layout)}`;
}

/**
 * TS-Gehalt je Futtermittel im Lager, antippbar zum Messen oder Schätzen. Ohne Lagerführung des TS nichts.
 * @param {any[]} batches @param {any} st @param {MasterData} master @param {Record<string, any>} dmInfo dmStatus je Futtermittel
 */
function dmLines(batches, st, master, dmInfo) {
  const feedIds = [...new Set(batches.filter((b) => !b.empty).map((b) => b.feedId))].filter((id) => dmInfo[id]?.dmFraction != null);
  if (!feedIds.length) return '';
  const age = (/** @type {number|null} */ d) => (d === null ? '' : d === 0 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`);
  return `<div class="list dm-lines">${feedIds.map((id) => {
    const s = dmInfo[id];
    const how = s.kind === 'masterdata' ? 'noch nicht gemessen' : s.kind === 'changed' ? `geändert · gemessen ${formatPercent(s.lastMeasured)} ${age(s.ageDays)}` : `${s.kind === 'estimated' ? `geschätzt${s.reason === 'other' ? '' : ` (${s.reason === 'rain' ? 'Regen' : 'Sonne'})`}` : 'gemessen'} ${age(s.ageDays)}`;
    return `<button class="list-row" data-action="new-dm" data-feed="${esc(id)}" data-storage="${esc(st.id)}">
      <span>TS ${feedIds.length > 1 ? `${esc(master.feed[id]?.name ?? '')} ` : ''}<strong>${formatPercent(s.dmFraction)}</strong><br><span class="muted small">${how}</span></span>
      <span class="num muted">ändern ›</span></button>`;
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
  return `        <label class="input"><span class="label">Futtermittel</span>
          <select data-bind="feedId" data-rerender data-new="feed"><option value="">wählen …</option>${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">＋ Neues Futtermittel …</option></select></label>
        <label class="input"><span class="label">Lagerort</span>
          <select data-bind="storageId" data-rerender data-new="storage"><option value="">wählen …</option>${storages.map((s) => `<option value="${esc(s.id)}" ${s.id === draft.storageId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="__new">＋ Neuer Lagerort …</option></select></label>
        <label class="input"><span class="label">Datum</span><input data-bind="date" type="date" value="${esc(draft.date ?? '')}"></label>`;
}

/** Stückzahl und Gewicht je Stück @param {any} draft */
export function batchBaleFields(draft) {
  return `        <div class="two">
          <label class="input"><span class="label">Stückzahl (optional)</span><input data-bind="count" data-type="number" type="text" inputmode="numeric" value="${num(draft.count)}" placeholder="z. B. Ballen"></label>
          <label class="input"><span class="label">Gewicht je Stück (optional)</span>
            <span class="with-unit"><input data-bind="kgPerBale" data-type="number" type="text" inputmode="decimal" value="${num(draft.kgPerBale)}"> kg FM</span></label>
        </div>
        <div class="segmented">
          <button data-action="batch-weighed" data-value="0" class="${draft.balesWeighed ? '' : 'on'}">Gewicht geschätzt</button>
          <button data-action="batch-weighed" data-value="1" class="${draft.balesWeighed ? 'on' : ''}">gewogen</button></div>`;
}

/** Menge und TS-Gehalt, bei Ballen mit Stückzahl @param {any} draft @param {MasterData} master */
export function batchAmountFields(draft, master) {
  const feed = master.feed[draft.feedId];
  const bales = isBaleBatch(draft, master);
  return `${bales ? batchBaleFields(draft) : ''}
        <label class="input"><span class="label">Menge gesamt</span>
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}" placeholder="z. B. 450.000"> kg FM</span></label>
        <label class="input"><span class="label">TS-Gehalt (optional)</span>
          <span class="with-unit"><input data-bind="dmPercent" data-type="number" data-rerender type="text" inputmode="decimal" value="${num(draft.dmPercent)}" placeholder="${feed ? num(feed.dmFraction * 100) : ''}"> %</span>
          <span class="muted small help-text">Ohne Angabe rechnet die Charge mit dem TS-Gehalt des Futtermittels.</span></label>
        ${bales ? '<p class="muted small help-text">Bei Ballen reichen zwei von Stückzahl, Gewicht je Stück und Menge; der dritte Wert rechnet sich selbst.</p>' : ''}`;
}

/** Preis und Notiz @param {any} draft @param {BatchFormInfo} info */
export function batchPriceFields(draft, info) {
  const prices = batchPrices({ pricePerT: draft.pricePerT, pricePerTDm: draft.pricePerTDm, dmFraction: Number.isFinite(draft.dmPercent) ? draft.dmPercent / 100 : undefined }, info.master.feed[draft.feedId]);
  // Preis je t FM / je t TM: das eingegebene Feld zeigt den Entwurf, das andere den berechneten Wert (grau)
  const priceValue = (/** @type {any} */ entered, /** @type {any} */ calc) => (Number.isFinite(entered) ? inputNum(entered) : inputNum(calc));
  const priceClass = (/** @type {any} */ entered, /** @type {any} */ calc) => (!Number.isFinite(entered) && Number.isFinite(calc) ? 'computed' : '');
  return `        <div class="two">
          <label class="input"><span class="label">Preis je t FM (optional)</span>
            <span class="with-unit"><input data-bind="pricePerT" data-type="number" data-rerender type="text" inputmode="decimal" value="${priceValue(draft.pricePerT, prices.fm)}" class="${priceClass(draft.pricePerT, prices.fm)}"> €/t</span></label>
          <label class="input"><span class="label">Preis je t TM (optional)</span>
            <span class="with-unit"><input data-bind="pricePerTDm" data-type="number" data-rerender type="text" inputmode="decimal" value="${priceValue(draft.pricePerTDm, prices.dm)}" class="${priceClass(draft.pricePerTDm, prices.dm)}"> €/t</span></label>
        </div>
        <p class="muted small help-text">Eines der beiden Felder ausfüllen, das andere (grau) rechnet sich mit dem TS-Gehalt. Eigene Futtermittel: Vollkosten, Zukauf: Kaufpreis.</p>
        <label class="check"><input data-bind="priceProvisional" data-type="check" type="checkbox" ${draft.priceProvisional ? 'checked' : ''}> Preis vorläufig</label>
        ${info.suggestedPrice !== undefined ? `<p class="muted small">Vorschlag aus der letzten Charge: ${formatEuroPerT(info.suggestedPrice.value)} ${info.suggestedPrice.basis === 'dm' ? 'TM' : 'FM'}</p>` : ''}
        <label class="input"><span class="label">Notiz (optional)</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="z. B. Fläche, Lieferant"></label>`;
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
      <h2>Charge einlagern</h2>
      ${problemList(info.problems)}
      <button class="link" data-action="form-as-wizard">Schritt für Schritt einlagern</button>
      <div class="form">
${batchBaseFields(draft, info.master)}
        ${batchAmountFields(draft, info.master)}
        ${moreFields(extras, { key: 'batch', open: hasExtra })}
      </div>
      <p class="muted small help-text">Fütterungen buchen automatisch von der ältesten Charge ab.</p>
      ${actionBar({ ok: 'Einlagern', okAction: 'save-batch', cancel: 'Abbrechen' })}
    </section>`;
}

// ---------- Charge ----------

/** Aktionen der Charge-Seite: die häufigsten sichtbar, der Rest unter „Weitere Aktionen“, zerstörende mit Warnfarbe @param {any} b */
function batchActions(b) {
  const mode = (/** @type {string} */ label, /** @type {string} */ m) => ({ label, action: 'batch-mode', data: { mode: m } });
  const feedAct = { label: 'Verfüttern', action: 'batch-feed', data: { batch: b.id } };
  const discard = { label: 'Verwurf', action: 'new-discard', data: { batch: b.id } };
  const inStock = b.remainingFmKg > 0.5;
  return {
    main: inStock ? [feedAct, mode('Umlagern', 'move'), discard] : [discard, mode('Inventur', 'inventory')],
    more: [
      ...(inStock ? [mode('Inventur', 'inventory')] : []), mode('Preis ändern', 'price'), mode('Datum ändern', 'date'),
      ...(b.empty ? [] : [{ label: 'Als leer melden', action: 'batch-empty', danger: true }]),
      { label: 'Einlagerung stornieren', action: 'void-batch', danger: true },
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
    ? `<div class="form inline-form"><label class="input"><span class="label">Gezählte Ballen</span>
        <span class="with-unit"><input id="inv-count" type="text" inputmode="numeric" placeholder="${ui.bales.remainingCount}"> Stück</span></label>
        <p class="muted small">Bestand in kg = Anzahl × Ballengewicht (≈ ${formatStock(ui.bales.kgPerBale)}). Spätere Fütterungen zählen ab dieser Anzahl weiter.</p>
        ${actionBar({ ok: 'Übernehmen', okAction: 'save-inventory', cancel: 'Abbrechen', cancelAction: 'batch-mode' })}</div>`
    : ui.mode === 'inventory'
    ? `<div class="form inline-form"><label class="input"><span class="label">Gezählter Bestand</span>
        <span class="with-unit"><input id="inv-kg" type="text" inputmode="decimal" placeholder="${num(Math.round(b.remainingFmKg))}"> kg FM</span></label>
        ${actionBar({ ok: 'Übernehmen', okAction: 'save-inventory', cancel: 'Abbrechen', cancelAction: 'batch-mode' })}</div>`
    : '';
  const price = ui.mode === 'price'
    ? `<div class="form inline-form"><label class="input"><span class="label">Neuer Preis je t ${pb === 'dm' ? 'TM' : 'FM'}</span>
        <span class="with-unit"><input id="price-eur" type="text" inputmode="decimal" value="${num(pb === 'dm' ? bp.dm : bp.fm)}"> €/t</span></label>
        <div class="segmented"><button data-action="price-basis" data-value="fm" class="${pb === 'dm' ? '' : 'on'}">je t FM</button><button data-action="price-basis" data-value="dm" class="${pb === 'dm' ? 'on' : ''}">je t TM</button></div>
        <label class="check"><input id="price-prov" type="checkbox" ${b.priceProvisional ? 'checked' : ''}> vorläufig</label>
        ${actionBar({ ok: 'Speichern', okAction: 'save-price', cancel: 'Abbrechen', cancelAction: 'batch-mode' })}</div>`
    : '';
  const chips = (/** @type {{id:string, name:string}[]} */ list, action, on) => `<div class="segmented groups">${list.map((x) => `<button data-action="${action}" data-id="${esc(x.id)}" class="${x.id === on ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>`;
  const dateForm = ui.mode === 'date'
    ? `<div class="form inline-form"><label class="input"><span class="label">Eingelagert am</span>
        <input id="stored-date" type="datetime-local" value="${esc(new Date(b.storedAt).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 16).replace(' ', 'T'))}"></label>
        ${actionBar({ ok: 'Speichern', okAction: 'save-stored-date', cancel: 'Abbrechen', cancelAction: 'batch-mode' })}
        <p class="muted small help-text">Fütterungen und Verbräuche ab diesem Zeitpunkt buchen von dieser Charge ab, auch nachgetragene. Was davor verbraucht wurde, zählt als Altbestand, solange es noch keine frühere Charge gibt.</p></div>`
    : '';
  const move = ui.mode === 'move'
    ? `<div class="form inline-form">
        <div class="field"><span class="label">Umlagern nach</span>${chips((ui.storages ?? []).filter((x) => x.id !== b.storageId), 'move-to', ui.moveTo)}</div>
        <label class="input"><span class="label">Menge</span><span class="with-unit"><input id="move-kg" type="text" inputmode="decimal" value="${num(Math.round(b.remainingFmKg))}"> kg FM</span></label>
        ${actionBar({ ok: 'Umlagern', okAction: 'save-move', cancel: 'Abbrechen', cancelAction: 'batch-mode' })}
        <p class="muted small help-text">Die Menge wird im anderen Lager eine eigene Charge mit gleichem Alter, Preis und TS-Gehalt.</p></div>`
    : '';
  return `
    <section class="card">
      <h2>${esc(batchName(b, master))}</h2>
      <p class="muted">${esc(st?.name ?? '')}${b.note ? ` · ${esc(b.note)}` : ''}</p>
      ${problemList(ui.problems ?? [])}
      <table class="summary detail">
        <tbody>
          ${row('Eingelagert', formatStock(b.storedFmKg) + (b.count ? ` · ${b.count} Stück` : '') + tmOf(b.storedDmKg))}
          ${ui.bales ? row('Ballen übrig', `${ui.bales.remainingCount} von ${ui.bales.storedCount} ${(() => { const t = [[ui.bales.fedCount, 'verfüttert'], [ui.bales.openedCount, 'geöffnet'], [ui.bales.discardedCount, 'verworfen']].filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`); if (ui.bales.inventoryCountDiff) t.push(`Inventur ${ui.bales.inventoryCountDiff > 0 ? '+' : ''}${ui.bales.inventoryCountDiff}`); return t.length ? `(${t.join(', ')})` : ''; })()}`) : ''}
          ${ui.bales && ui.bales.kgPerBale > 0 && Math.abs(b.remainingFmKg / ui.bales.kgPerBale - ui.bales.remainingCount) >= 1 ? row('nach Bestand', `≈ ${Math.round(b.remainingFmKg / ui.bales.kgPerBale)} Ballen (nicht gezählte Beladungen)`) : ''}
          ${ui.bales ? row('Ballengewicht', `≈ ${formatStock(ui.bales.kgPerBale)} ${ui.bales.basis === 'weighed' ? `(gewogen, ${ui.bales.weighedBales} Ballen)` : '(aus der Einlagerung)'}`) : ''}
          ${row('Gefüttert', formatStock(b.fedFmKg) + tmOf(b.fedDmKg))}
          ${b.usedFmKg > 0.5 ? row('Ohne Futteraufnahme', formatStock(b.usedFmKg) + tmOf(b.usedDmKg)) : ''}
          ${row('Verwurf', formatStock(b.discardedFmKg) + tmOf(b.discardedDmKg))}
          ${b.movedFmKg > 0.5 ? row('Umgelagert', formatStock(b.movedFmKg)) : ''}${b.movedFrom ? row('Herkunft', 'umgelagert') : ''}
          ${b.inventoryDiffFmKg ? row('Inventurdifferenz', `${b.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(b.inventoryDiffFmKg)}${tmOf(b.inventoryDiffDmKg)}`) : ''}
          <tr class="total"><td>Bestand</td><td class="num">${formatStock(b.remainingFmKg)}</td></tr>
          ${row('Bestand TM', b.dmUnknown ? 'unbekannt' : formatStock(b.remainingDmKg))}
          ${row('TS-Gehalt', b.dmUnknown ? 'unbekannt' : b.dmFraction !== undefined ? formatPercent(b.dmFraction) : `${formatPercent(master.feed[b.feedId]?.dmFraction ?? 0)} (Futtermittel)${b.refDmFraction && Math.abs(b.refDmFraction - (master.feed[b.feedId]?.dmFraction ?? 0)) > 0.0005 ? ` · bei Einlagerung ${formatPercent(b.refDmFraction)}` : ''}`)}
          ${row('Preis', bp.basis ? `${formatEuroPerT(bp.basis === 'dm' ? bp.dm : bp.fm)} ${bp.basis === 'dm' ? 'TM' : 'FM'}${bp.basis === 'dm' ? (bp.fm !== undefined ? ` (${formatEuroPerT(bp.fm)} FM)` : '') : (bp.dm !== undefined ? ` (${formatEuroPerT(bp.dm)} TM)` : '')}${b.priceProvisional ? ' · vorläufig' : ''}` : '–')}
        </tbody>
      </table>
      ${inventory}${price}${dateForm}${move}
      ${ui.problems?.length ? `<div class="message">${ui.problems.map(esc).join('<br>')}</div>` : ''}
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
          <span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${DISCARD_QUICK.includes(draft.fmKg) ? '' : num(draft.fmKg)}" placeholder="${tr('andere Menge')}"> kg FM</span></div>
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
      <span>${esc(s.name)}<br><span class="muted small">${esc(kindLabel(s.kind))}${s.capacityFmKg ? ` · ${formatStock(s.capacityFmKg)}` : ''}${withdrawalMode(s) !== 'separate' ? ` · Entnahme ${WITHDRAWAL_MODES.find((m) => m.key === withdrawalMode(s))?.label.toLowerCase()}` : ''}</span></span>
      <span class="num">${formatStock(stock.storages[s.id]?.remainingFmKg ?? 0)}</span></button>`;
  return `<section class="card">
      <h2>Lagerorte</h2>
      <button class="secondary big" data-action="new-storage">＋ Neuer Lagerort</button>
      <div class="list">${list.length ? list.map(row).join('') : '<p class="muted">Noch keine Lagerorte.</p>'}</div>
    </section>`;
}

/** @param {any} draft @param {{isNew:boolean, problems:string[], hasStock:boolean}} info */
export function renderStorageForm(draft, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? 'Neuer Lagerort' : esc(draft.name ?? '')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(draft.name ?? '')}" placeholder="z. B. Fahrsilo 1"></label>
        <label class="input"><span class="label">Art</span>
          <select data-bind="kind">${STORAGE_KINDS.map((k) => `<option value="${k.key}" ${k.key === (draft.kind ?? 'bunker') ? 'selected' : ''}>${k.label}</option>`).join('')}</select></label>
        ${moreFields(`
        <div class="input"><span class="label">Reihenfolge der Chargen</span>
          <div class="choice-list">
            <label class="choice ${draft.order !== 'lifo' ? 'on' : ''}"><input type="radio" name="order" value="fifo" data-bind="order" data-rerender ${draft.order !== 'lifo' ? 'checked' : ''}>
              <span><strong>Älteste zuerst</strong> <span class="muted small">· FIFO, Standard</span><br><span class="small">Was zuerst eingelagert wurde, wird zuerst verfüttert.</span></span></label>
            <label class="choice ${draft.order === 'lifo' ? 'on' : ''}"><input type="radio" name="order" value="lifo" data-bind="order" data-rerender ${draft.order === 'lifo' ? 'checked' : ''}>
              <span><strong>Neueste zuerst</strong> <span class="muted small">· LIFO</span><br><span class="small">Was zuletzt eingelagert wurde, wird zuerst verfüttert, z. B. wenn frisch auf einen Rest vom Vorjahr siliert wurde. Der alte Rest bleibt dann liegen, bis er gezielt gewählt oder das Neue aufgebraucht ist.</span></span></label>
          </div></div>
        <div class="input"><span class="label">Entnahme, wenn mehrere Futtermittel im Lager sind</span>
          ${withdrawalChoice(draft.withdrawal ?? (draft.mixed ? 'together' : 'separate'))}</div>
        <label class="input"><span class="label">Kapazität</span>
          <span class="with-unit"><input data-bind="capacityFmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.capacityFmKg)}"> kg FM</span></label>
        <label class="check"><input data-bind="weatherExposed" data-type="check" type="checkbox" ${draft.weatherExposed ? 'checked' : ''}> wetteroffen (z. B. Fahrsilo ohne Dach)</label>
        ${(draft.kind ?? 'bunker') === 'bunker' ? `<label class="input"><span class="label">Kammerbreite</span>
          <span class="with-unit"><input data-bind="chamberWidthM" data-type="number" type="text" inputmode="decimal" value="${num(draft.chamberWidthM)}"> m</span></label>
        <label class="input"><span class="label">Wandhöhe</span>
          <span class="with-unit"><input data-bind="wallHeightM" data-type="number" type="text" inputmode="decimal" value="${num(draft.wallHeightM)}"> m</span></label>
        <p class="muted small help-text">Beides sind Vorschläge für die Silomaße. Länge, Höhen und Querschnitt gehören zum jeweiligen Silostock und werden unter Lager beim Silo eingetragen.</p>` : ''}
        `, { key: 'storage', open: !!(draft.capacityFmKg || draft.weatherExposed || draft.chamberWidthM || draft.wallHeightM || draft.order === 'lifo' || (draft.withdrawal ?? (draft.mixed ? 'together' : 'separate')) !== 'separate') })}
      </div>
      ${actionBar({ ok: 'Speichern', okAction: 'save-storage', cancel: 'Abbrechen' })}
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
  return `<div class="message"><strong>${esc(what)} hat noch Bestand und kann erst archiviert werden, wenn er weg ist.</strong>
    <div class="list">${batches.map((b) => `<button class="list-row" data-action="open-batch" data-id="${esc(b.id)}">
      <span>${esc(batchName(b, master))}<br><span class="muted small">${esc(master.storage[b.storageId]?.name ?? '')}</span></span>
      <span class="num">${formatStock(b.remainingFmKg)} ›</span></button>`).join('')}</div>
    <span class="muted small">In der Charge: verfüttern, umlagern, verwerfen oder per Inventur auf den echten Bestand setzen.</span></div>`;
}
