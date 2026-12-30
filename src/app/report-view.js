// Auswertung: Zeitraum, Mengen in FM und TM, vorgelegte TM je Tier, Mischgenauigkeit, Verluste.
// Nur Darstellung; gerechnet wird im Kern (feedingReport).

import { formatIndex } from './mix-index-view.js';
import { dateLocale, tr, trMessage } from './i18n.js';
import { esc } from './home.js';
import { resultRow } from './form.js';
import { renderLoadingStats, renderScoopStats } from './loading-stats-view.js';
import { iofcTable, iofcSeries } from '../core/index.js';
import { formatStock, formatPercent, formatDate, devBadge, formatEuro, formatEuroPerT, formatKg } from './format.js';

/** @typedef {ReturnType<typeof import('../core/reports.js').feedingReport>} Report */

/** Zeiträume zur Auswahl */
export const presets = () => ([
  { key: '7d', label: tr('7 Tage') },
  { key: '30d', label: tr('30 Tage') },
  { key: 'month', label: tr('Monat') },
  { key: 'lastMonth', label: tr('Vormonat') },
  { key: 'year', label: tr('Jahr') },
]);

/** @returns {Record<string, string>} */
const severityText = () => ({ excellent: tr('unter 1 %'), good: '1–3 %', fair: '3–5 %', poor: '5–7 %', bad: tr('über 7 %'), none: tr('ohne Soll') });
const MAX_BAR_DAYS = 62;

const kgPerAnimal = (x) => (x === null ? '–' : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(x)} kg`);
const weekday = (iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/**
 * Karte als aufklappbare Zeile mit ihrem Ergebnis (Handy): Die Auswertung wäre sonst 7 bis 9 Bildschirme lang
 * @param {string} html fertige Karte @param {string} key @param {string} [result] @param {boolean} [warn]
 */
function folded(html, key, result = '', warn = false) {
  const m = /^\s*<section class="card([^"]*)">\s*<h2>(.*?)<\/h2>([\s\S]*)<\/section>\s*$/.exec(html);
  return m ? resultRow(m[2], result, `<div class="folded${m[1]}">${m[3]}</div>`, `report:${key}`, warn) : html;
}

/**
 * @param {Report} r
 * @param {{preset?:string, groups:{id:string, name:string}[], selectedDay?:string, feedNames?:Record<string,string>, iofc?: ReturnType<typeof import('../core/milk.js').iofc>, iofcGroup?:string, iofcFeeds?:boolean, iofcEcm?:boolean, wide?:boolean, weatherHtml?:string, intakeMilkHtml?:string, loading?: ReturnType<typeof import('../core/analysis.js').loadingStats>, scoops?: ReturnType<typeof import('../core/analysis.js').scoopStats>}} ui wide: Anordnung für den PC; weatherHtml, intakeMilkHtml: fertige Karten „Wetter“ und „Milch aus dem Futter“
 */
export function renderReport(r, ui) {
  const controls = `
    <section class="card filters report-filters">
      <div class="chip-row">${presets().map((p) => `<button data-action="report-preset" data-value="${p.key}" class="${ui.preset === p.key ? 'on' : ''}">${p.label}</button>`).join('')}</div>
      <div class="two">
        <label class="input"><span class="label">${tr('von')}</span><input type="date" data-report="from" value="${esc(r.from)}"></label>
        <label class="input"><span class="label">${tr('bis')}</span><input type="date" data-report="to" value="${esc(r.to)}"></label>
      </div>
      ${ui.groups.length > 1 ? `<label class="input"><span class="label">${tr('Gruppe')}</span><select data-report="groupId">
        <option value="">${tr('alle Gruppen')}</option>${ui.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === r.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}
      <button class="secondary" data-action="open-milk">${tr('Milch eintragen')}</button>
    </section>`;

  const weather = ui.weatherHtml ?? '';
  const intakeMilk = ui.intakeMilkHtml ?? '';
  if (!r.feedingCount && !r.losses.discardFmKg && !r.losses.inventoryDiffFmKg) {
    return `${controls}<section class="card"><p class="muted">${tr('Im Zeitraum {from} bis {to} gibt es keine Fütterungen.', { from: formatDate(r.from), to: formatDate(r.to) })}</p></section>${weather}`;
  }

  // Überblick
  const groups = Object.values(r.byGroup).sort((a, b) => b.dmKg - a.dmKg);
  // Hauptwert: TM je Tier und Tag, je Gruppe
  const overview = `
    <section class="card report-overview">
      ${!ui.wide && groups.length > 1 ? `<h2>${tr('TM je Tier und Tag')}</h2>${groups.map((g) => `<div class="mini-row"><span class="row-main"><span class="row-name">${esc(g.name)}</span>
          <span class="row-sub">${(g).intakeDmPerAnimalDay != null ? `${tr('gefressen {kg}', { kg: kgPerAnimal(/** @type {any} */ (g).intakeDmPerAnimalDay) })} · ` : ''}${tr('{kg} FM', { kg: kgPerAnimal(g.fmPerAnimalDay) })}</span></span>
          <span class="num">${kgPerAnimal(g.dmPerAnimalDay)}</span></div>`).join('')}` : groups.map((g) => `<div class="hero">
          <span class="label">${esc(g.name)} · ${tr('TM je Tier und Tag')}</span>
          <strong>${kgPerAnimal(g.dmPerAnimalDay)}</strong>
          ${(g).intakeDmPerAnimalDay != null ? `<span>${tr('gefressen')} <strong>${kgPerAnimal(/** @type {any} */ (g).intakeDmPerAnimalDay)}</strong> ${tr('TM, nach Futterresten')}</span>` : ''}
          <span class="muted small">${tr('{kg} FM je Tier und Tag', { kg: kgPerAnimal(g.fmPerAnimalDay) })} · ${tr('Fütterungen: {count}', { count: g.feedingCount })}</span>
        </div>`).join('')}
      <div class="tiles">
        <div class="tile"><span class="label">${tr('Fütterungen')}</span><strong>${r.feedingCount}</strong></div>
        <div class="tile"><span class="label">${tr('verfüttert FM')}</span><strong>${formatStock(r.totals.fmKg)}</strong></div>
        <div class="tile"><span class="label">${tr('verfüttert TM')}</span><strong>${formatStock(r.totals.dmKg)}</strong></div>
      </div>
      <p class="muted small help-text">${tr('Vorgelegt heißt: inklusive Restfutter-Zuschlag. „Gefressen“ zieht erfasste Futterreste ab (im Trog gelassene zählen zur nächsten Fütterung). Tiertage = Tierzahl × Stunden ÷ 24.')}</p>
      ${r.dmAdjusted ? `<p class="message small">${tr('TM teils mit rückwirkend gültigen TS-Messungen gerechnet. Die gespeicherten Fütterungen und ihre Abweichungen bleiben unverändert.')}</p>` : ''}
    </section>`;

  // Tagesdiagramm (eine Reihe, daher ohne Legende; der Titel benennt sie)
  let chart = '', chartResult = '';
  if (r.days.length <= MAX_BAR_DAYS) {
    // Eine Gruppe: TM je Tier und Tag (der wichtigste Wert); mehrere Gruppen: FM je Tag
    const perAnimal = groups.length === 1;
    const val = (d) => (perAnimal ? d.dmPerAnimalDay ?? 0 : d.fmKg);
    const fmt = (x) => (perAnimal ? kgPerAnimal(x) : formatStock(x));
    const max = Math.max(...r.days.map(val), perAnimal ? 0.1 : 1);
    const sel = r.days.find((d) => d.date === ui.selectedDay);
    const fed = r.days.filter((d) => d.fmKg > 0);
    const avg = fed.length ? fed.reduce((s, d) => s + val(d), 0) / fed.length : 0;
    chartResult = tr('Ø {value} an Tagen mit Fütterung', { value: fmt(avg) });
    const caption = sel
      ? `<strong>${esc(weekday(sel.date))}</strong>: ${perAnimal ? `${tr('{value} TM je Tier', { value: kgPerAnimal(sel.dmPerAnimalDay) })} · ` : ''}${tr('{amount} FM', { amount: formatStock(sel.fmKg) })} · ${tr('{amount} TM', { amount: formatStock(sel.dmKg) })}`
      : `${tr('Ø {value} an Tagen mit Fütterung', { value: fmt(avg) })} · ${tr('Balken antippen für den Tag')}`;
    chart = `
      <section class="card">
        <h2>${perAnimal ? tr('TM je Tier und Tag') : tr('Verfüttert je Tag (FM)')}</h2>
        <p class="chart-caption small">${caption}</p>
        <div class="bars" role="img" aria-label="${tr('Verfütterte Frischmasse je Tag')}">
          ${r.days.map((d) => `<button class="day-bar ${d.date === ui.selectedDay ? 'on' : ''}" data-action="report-day" data-value="${d.date}" title="${esc(weekday(d.date))}: ${esc(fmt(val(d)))}" aria-label="${esc(weekday(d.date))}: ${esc(fmt(val(d)))}"><span style="height:${((val(d) / max) * 100).toFixed(1)}%"></span></button>`).join('')}
        </div>
        <div class="bar-axis small muted"><span>${formatDate(r.from)}</span><span>${tr('max. {value}', { value: fmt(max) })}</span><span>${formatDate(r.to)}</span></div>
        <details class="small"><summary>${tr('Als Tabelle')}</summary>
          <table class="summary"><thead><tr><th>${tr('Tag')}</th><th class="num">${tr('TM je Tier')}</th><th class="num">${tr('FM')}</th><th class="num">${tr('TM')}</th></tr></thead>
          <tbody>${r.days.map((d) => `<tr><td>${esc(weekday(d.date))}</td><td class="num">${kgPerAnimal(d.dmPerAnimalDay)}</td><td class="num">${formatStock(d.fmKg)}</td><td class="num">${formatStock(d.dmKg)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>`;
  }

  // Je Futtermittel
  const feeds = Object.entries(r.byFeed).sort(([, a], [, b]) => b.dmKg - a.dmKg);
  // Über alle Gruppen gemittelt ist TM je Tier nicht aussagekräftig (Kälber und Kühe zusammen): dann TM gesamt
  const mixedGroups = !r.groupId && ui.groups.length > 1;
  const firstCol = mixedGroups ? 'TM gesamt' : tr('TM je Tier');
  const first = (/** @type {any} */ f) => (mixedGroups ? formatStock(f.dmKg) : kgPerAnimal(f.dmPerAnimalDay));
  const feedTable = `
    <section class="card">
      <h2>${tr('Je Futtermittel')}</h2>
      <table class="summary compact">
        <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${firstCol}</th><th class="num">${tr('FM gesamt')}</th><th class="num">${tr('Anteil TM')}</th></tr></thead>
        <tbody>${feeds.map(([, f]) => `<tr><td>${esc(f.name)}</td><td class="num">${first(f)}</td><td class="num">${formatStock(f.fmKg)}</td><td class="num">${formatPercent(f.dmShare)}</td></tr>`).join('')}
          <tr class="total"><td>${tr('Gesamt')}</td><td class="num">${mixedGroups ? formatStock(r.totals.dmKg) : kgPerAnimal(r.animalDays > 0 ? r.totals.dmKg / r.animalDays : null)}</td><td class="num">${formatStock(r.totals.fmKg)}</td><td></td></tr>
        </tbody>
      </table>
      ${mixedGroups ? `<p class="muted small">${tr('TM je Tier und Tag je Futtermittel: oben eine Gruppe wählen.')}</p>` : ''}
    </section>`;

  // Futterkosten aus den Chargenpreisen
  const c = /** @type {any} */ (r).costs;
  const nameOf = (/** @type {string} */ feedId) => r.byFeed[feedId]?.name ?? ui.feedNames?.[feedId] ?? feedId;
  const kgList = (/** @type {Record<string, number>} */ m) => Object.entries(m).map(([feedId, kg]) => `${esc(nameOf(feedId))} ${formatStock(kg)}`).join(', ');
  const costGroups = c ? Object.entries(c.byGroup).sort(([, x], [, y]) => /** @type {any} */ (y).eur - /** @type {any} */ (x).eur) : [];
  const costFeeds = c ? Object.entries(c.byFeed).filter(([, f]) => /** @type {any} */ (f).fmKg > 0).sort(([, x], [, y]) => /** @type {any} */ (y).eur - /** @type {any} */ (x).eur) : [];
  // Ohne jeden Preis kein Betrag (0,00 € wäre falsch); teilweise ohne Preis steht die Menge dabei
  const groupRow = (/** @type {string} */ name, /** @type {any} */ g) => {
    const none = !(g.pricedFmKg > 0) && g.unpricedFmKg > 0;
    const missing = g.unpricedFmKg > 0.5 ? `<br><span class="muted small">${none ? tr('ohne Preis') : tr('{amount} ohne Preis', { amount: formatStock(g.unpricedFmKg) })}</span>` : '';
    const from = (/** @type {string} */ amount) => (!none && g.unpricedFmKg > 0.5 ? tr('ab {amount}', { amount }) : amount);
    return `<tr><td>${esc(name)}${missing}</td><td class="num">${none ? '–' : from(formatEuro(g.eur))}</td><td class="num">${none ? '–' : (g.perAnimalDayEur === null ? eurPerAnimal(null) : from(eurPerAnimal(g.perAnimalDayEur)))}</td></tr>`;
  };
  const eurPerAnimal = (/** @type {number|null} */ x) => (x === null ? '–' : formatEuro(x));
  const noPrices = costGroups.every(([, g]) => !(/** @type {any} */ (g).pricedFmKg > 0));
  // Fehlt ein Preis, ist jede Summe nur eine Untergrenze
  const costIncomplete = !!c && Object.values(c.unpriced).some((kg) => /** @type {number} */ (kg) > 0.5);
  const costFrom = (/** @type {string} */ amount) => (costIncomplete ? tr('ab {amount}', { amount }) : amount);
  const costCard = c && (c.totalEur > 0 || c.consumptionEur > 0 || Object.keys(c.unpriced).length) ? `
    <section class="card">
      <h2>${tr('Futterkosten')}</h2>
      <div class="tiles">
        <div class="tile"><span class="label">${tr('Gesamt')}</span><strong>${noPrices ? '–' : costFrom(formatEuro(c.totalEur))}</strong></div>
        <div class="tile"><span class="label">${tr('je Tier und Tag')}</span><strong>${noPrices ? '–' : (c.perAnimalDayEur === null ? eurPerAnimal(null) : costFrom(eurPerAnimal(c.perAnimalDayEur)))}</strong></div>
        ${c.supplementEur > 0 ? `<div class="tile"><span class="label">${tr('davon Zufütterung')}</span><strong>${formatEuro(c.supplementEur)}</strong></div>` : ''}
        ${c.consumptionEur > 0 && !r.groupId ? `<div class="tile"><span class="label">${tr('Ohne Futteraufnahme')}</span><strong>${formatEuro(c.consumptionEur)}</strong></div>` : ''}
      </div>
      ${c.consumptionEur > 0 && !r.groupId ? `<p class="muted small">${tr('Ohne Futteraufnahme: keiner Gruppe zugeordnet (Heu, Einstreu, Lockfutter), nicht in Gesamt und je Tier und Tag.')}</p>` : ''}
      ${costGroups.length > 1 || r.groupId ? `<table class="summary compact">
        <thead><tr><th>${tr('Gruppe')}</th><th class="num">${tr('Kosten')}</th><th class="num">${tr('je Tier und Tag')}</th></tr></thead>
        <tbody>${costGroups.map(([gid, g]) => groupRow(gid === '?' ? tr('ohne Gruppe') : /** @type {any} */ (g).name !== gid ? /** @type {any} */ (g).name : ui.groups?.find((x) => x.id === gid)?.name ?? gid, g)).join('')}</tbody>
      </table>` : ''}
      <table class="summary compact">
        <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Kosten')}</th><th class="num">${tr('Anteil')}</th><th class="num">${tr('Ø Preis')}</th></tr></thead>
        <tbody>${costFeeds.map(([feedId, f]) => { const x = /** @type {any} */ (f); return `<tr><td>${esc(nameOf(feedId))}</td><td class="num">${x.eur > 0 ? formatEuro(x.eur) : '–'}</td><td class="num">${c.totalEur > 0 ? formatPercent(x.eur / c.totalEur) : '–'}</td><td class="num">${x.eur > 0 ? formatEuroPerT((x.eur / x.fmKg) * 1000) : '–'}</td></tr>`; }).join('')}</tbody>
      </table>
      ${c.provisional ? `<p class="message small">${tr('Enthält vorläufige Preise.')}</p>` : ''}
      ${Object.keys(c.estimated).length ? `<p class="muted small">${tr('Geschätzter Preis (letzte Charge mit Preis) für: {value}.', { value: kgList(c.estimated) })}</p>` : ''}
      ${Object.keys(c.unpriced).length ? `<p class="message small">${tr('Ohne Preis: {value}. Die Kosten sind deshalb zu niedrig.', { value: kgList(c.unpriced) })}</p>` : ''}
      <p class="muted small help-text">${tr('Vorgelegte Menge × aktueller Preis der Charge (€/t FM). Ändert man einen Preis in der Charge, rechnen sich die Kosten neu. Weide ohne Kosten.')}</p>
    </section>` : '';

  // IOFC im Stil „Marge pro Kuh“: Tabelle je Kuh und Tag, je Tag, je 100 kg Milch für alle laktierenden oder eine Gruppe
  const io = ui.iofc;
  const ioGroups = io ? Object.entries(io.groups).filter(([gid]) => !r.groupId || gid === r.groupId) : [];
  const gName = (/** @type {string} */ gid) => ui.groups.find((x) => x.id === gid)?.name ?? gid;
  // Auswahl: mit Gruppenfilter diese Gruppe, sonst „alle“ (Standard) oder eine gewählte laktierende Gruppe
  const ioSel = r.groupId ? r.groupId : ui.iofcGroup && io?.groups[ui.iofcGroup] ? ui.iofcGroup : '';
  const ioG = io ? (ioSel ? io.groups[ioSel] : io.lactating) : null;
  const ioNotes = io && ioG ? [
    ioG.milkEstimated ? tr('Milchmenge zum Teil geschätzt (Roboter: gesamt minus separiert).') : '',
    ioG.carried ? tr('Vorläufig: Milchmenge fortgeschrieben (letzte eingetragene Menge je Tag).') : '',
    ioG.priceProvisional ? tr('Vorläufig: Milchpreis eines früheren Monats.') : '',
    io.provisionalFeed ? tr('Vorläufig: Futterpreise.') : '',
    io.estimated ? tr('Enthält geschätzte Futterpreise.') : '',
    io.homeGrownMarked ? '' : tr('IOFC Zukauf: Noch kein Futtermittel ist als „Selbst erzeugt“ markiert (Stammdaten → Futtermittel), deshalb zählt alles als Zukauf.'),
    io.unpriced ? tr('Futter ohne Preis fehlt in den Kosten, der IOFC ist deshalb zu hoch.') : '',
    ioG.noPrice ? ioG.revenueEur > 0 ? tr('Für einen Teil der Milch fehlt der Milchpreis, diese Tage zählen nicht mit.') : tr('Der Milchpreis fehlt.') : '',
    ...ioGroups.filter(([gid, g]) => (!ioSel || gid === ioSel) && g.days > 0 && g.days < g.periodDays).map(([gid, g]) => tr('{name}: Gerechnet mit {count} von {total} Tagen. An den übrigen fehlt Milch oder Milchpreis, oder die Gruppe war nicht den ganzen Tag gefüttert.', { name: gName(gid), count: g.days, total: g.periodDays })),
  ].filter(Boolean) : [];
  const nf = (/** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const N0 = nf(0), N1 = nf(1), N2 = nf(2);
  const cell = (/** @type {number|null} */ x, /** @type {Intl.NumberFormat} */ f) => `<td class="num">${x === null ? '–' : f.format(x)}</td>`;
  const feedsOpen = !!ui.iofcFeeds;
  /** Bezeichnung, Einheit, Zahlenformat je Spalte (je Kuh, je Tag, je 100 kg) */
  const ROWS = /** @type {Record<string, {label:string, unit:string, f:Intl.NumberFormat[], cls?:string}>} */ ({
    cows: { label: tr('Kühe'), unit: '', f: [N0, N1, N1] },
    milk: { label: '', unit: 'kg', f: [N1, N0, N1] },
    mixDm: { label: `<button class="link iofc-toggle" data-action="report-iofc-feeds">${feedsOpen ? '▾' : '▸'} ${tr('TM Mischration')}</button>`, unit: 'kg', f: [N1, N0, N1] },
    mixDmFeed: { label: '', unit: '', f: [N2, N0, N1], cls: 'sub' },
    supplementDm: { label: tr('TM Zufütterung'), unit: 'kg', f: [N1, N0, N1] },
    revenue: { label: tr('Milcherlös'), unit: '€', f: [N2, N2, N2], cls: 'gap' },
    mixCost: { label: tr('Mischration'), unit: '€', f: [N2, N2, N2] },
    supplementCost: { label: tr('Zufütterung'), unit: '€', f: [N2, N2, N2] },
    iofc: { label: tr('IOFC'), unit: '€', f: [N2, N2, N2], cls: 'gap total' },
    iofcPurchased: { label: tr('IOFC Zukauf'), unit: '€', f: [N2, N2, N2], cls: 'total' },
    herdIofc: { label: tr('IOFC Herde'), unit: '€', f: [N2, N2, N2], cls: 'gap' },
  });
  const ioLabel = (/** @type {import('../core/milk.js').IofcRow} */ x) => {
    const d = ROWS[x.key];
    const name = x.key === 'mixDmFeed' ? esc(ui.feedNames?.[/** @type {string} */ (x.feedId)] ?? x.feedId ?? '') : x.key === 'milk' ? milkUnit : d.label;
    return `${name}${d.unit ? `&nbsp;<span class="muted small">${d.unit}</span>` : ''}`;
  };
  // Umschaltbar: Milch wie abgeliefert oder als ECM. Ohne Fett und Eiweiß gibt es keine ECM
  const ecm = !!ui.iofcEcm && !!ioG && ioG.ecmKg !== null;
  const milkUnit = ecm ? 'ECM' : tr('Milch');
  const ioRows = ioG ? iofcTable(ioG, !ioSel && io ? io.herd : undefined, { ecm }) : [];
  const ecmToggle = `<div class="segmented">${[['', tr('Milch')], ['1', 'ECM']].map(([v, text]) => `<button data-action="report-iofc-ecm" data-value="${v}" class="${!!ui.iofcEcm === !!v ? 'on' : ''}">${text}</button>`).join('')}</div>
      ${ui.iofcEcm && !ecm ? `<p class="message small">${tr('Für ECM fehlen Fett und Eiweiß an einem Teil der Tage. Gezeigt wird die Milch ohne Umrechnung.')} <button class="link" data-action="open-milk">${tr('Eintragen')}</button></p>` : ''}`;
  const ioLact = io ? Object.keys(io.groups) : [];
  const ioChips = !r.groupId && ioLact.length > 1 ? `<div class="chip-row">
      <button data-action="report-iofc-group" data-value="" class="${ioSel ? '' : 'on'}">${tr('Alle laktierenden')}</button>
      ${ioLact.map((gid) => `<button data-action="report-iofc-group" data-value="${esc(gid)}" class="${ioSel === gid ? 'on' : ''}">${esc(gName(gid))}</button>`).join('')}</div>` : '';
  const ioHasMilk = !!ioG && ioG.milkKg > 0;
  const ioMilkDays = !!io && io.days.some((d) => ioGroups.some(([gid]) => d.groups[gid]?.hasMilk));
  const ioChart = io && ioG && ioG.iofcEur !== null ? iofcChart(iofcSeries(io.days, ioSel || undefined), ui.wide) : '';
  const iofcCard = io && ioG && ioGroups.length ? `
    <section class="card">
      <h2>${tr('IOFC (Marge je Kuh)')}</h2>
      ${ioChips}
      ${!ioHasMilk && ioMilkDays ? `<p class="muted">${tr('Noch kein vollständiger Tag im Zeitraum: Es zählen nur vergangene Tage mit Milch, an denen durchgehend gefüttert war.')}</p>`
        : !ioHasMilk ? `<p class="muted">${tr('Für den Zeitraum ist keine Milch eingetragen.')}</p><button class="secondary" data-action="open-milk">${tr('Milch eintragen')}</button>`
        : ioG.iofcEur === null ? `<p class="muted">${tr('Für die Milch fehlt der Milchpreis.')}</p><button class="secondary" data-action="open-milk">${tr('Milchpreis eintragen')}</button>` : `
      ${ioChart}
      ${ecmToggle}
      <div class="iofc-wrap"><table class="summary compact iofc">
        <thead><tr><th></th><th class="num">${tr('je Kuh und Tag')}</th><th class="num">${ioSel ? tr('Gruppe je Tag') : tr('Betrieb je Tag')}</th><th class="num">${tr('je 100\u00a0kg {value}', { value: milkUnit })}</th></tr></thead>
        <tbody>${ioRows.filter((x) => x.key !== 'mixDmFeed' || feedsOpen).map((x) => {
          const d = ROWS[x.key];
          return `<tr class="${d.cls ?? ''}"><td>${ioLabel(x)}</td>${cell(x.perCow, d.f[0])}${cell(x.perDay, d.f[1])}${cell(x.per100, d.f[2])}</tr>`;
        }).join('')}</tbody>
      </table></div>
      ${ioNotes.map((t) => `<p class="muted small">${esc(t)}</p>`).join('')}
      <p class="muted small help-text">${tr('Mischration: Fütterungen aus dem Mischwagen; Zufütterung: Station, Roboter, von Hand. Weide ohne Preis, nicht in der TM. Es zählen nur vollständige Tage mit Milch ({count}), nicht der heutige; eine Fütterung für mehr als einen Tag wird auf die Zeit verteilt, für die sie reicht. IOFC Zukauf: ohne die Kosten selbst erzeugter Futtermittel. ECM: Milch umgerechnet auf 4 % Fett und 3,4 % Eiweiß, damit sich Zeiträume und Betriebe vergleichen lassen. Erlös, Kosten und IOFC je Kuh ändern sich dadurch nicht.', { count: ioG.days })}${ioSel ? '' : ` ${tr('IOFC Herde: inkl. Jungvieh, Trockensteher, Verbrauch ohne Futteraufnahme und Verwurf.')}`}</p>`}
    </section>` : '';

  // Außerhalb des Mischwagens: Zufütterung und Weide
  const x = r.extras;
  const SOURCE = { estimate: tr('geschätzt'), actual: tr('gemessen'), mixed: tr('teils gemessen') };
  const extrasCard = x && (x.feeds.length || x.pastureDmKg > 0) ? `
    <section class="card">
      <h2>${tr('Außerhalb des Mischwagens')}</h2>
      <table class="summary compact">
        <thead><tr><th>${tr('Futter')}</th><th class="num">${tr('TM je Tier')}</th><th class="num">${tr('FM gesamt')}</th></tr></thead>
        <tbody>
          <tr><td>${tr('Mischration')}</td><td class="num">${kgPerAnimal(x.troughDmPerAnimalDay)}</td><td class="num">${formatStock(r.totals.fmKg)}</td></tr>
          ${x.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${esc([f.stations.join(', ') || (f.modes.includes('manual') ? tr('von Hand') : tr('Station')), SOURCE[/** @type {keyof typeof SOURCE} */ (f.source)]].join(' · '))}</span></td><td class="num">${kgPerAnimal(f.dmPerAnimalDay)}</td><td class="num">${formatStock(f.fmKg)}</td></tr>`).join('')}
          ${x.pastureDmKg > 0 ? `<tr><td>${tr('Weide')}<br><span class="muted small">${tr('geschätzt, je Weidetier')}</span></td><td class="num">${kgPerAnimal(x.pastureDmPerAnimalDay)}</td><td class="num">–</td></tr>` : ''}
          <tr class="total"><td>${tr('Gesamt TM je Tier')}</td><td class="num">${kgPerAnimal(x.totalDmPerAnimalDay)}</td><td></td></tr>
        </tbody>
      </table>
      <p class="muted small">${r.groupId ? tr('Je Tier und Tag über die Tiertage der Fütterungen dieser Gruppe.') : tr('Je Tier und Tag über die Tiertage der Fütterungen aller Gruppen.')} ${tr('Zufütterung ohne eingetragenen Verbrauch ist aus der Ration geschätzt.')}</p>
    </section>` : '';

  // Mischgenauigkeit
  const a = r.accuracy;
  const counts = /** @type {Record<string, number>} */ (a.severityCounts);
  const accuracy = r.feedingCount ? `
    <section class="card">
      <h2>${tr('Mischgenauigkeit')}</h2>
      <div class="tiles">
        ${a.meanMixIndex === null ? '' : `<div class="tile"><span class="label">${tr('Ø Mischindex')}</span><strong>${formatIndex(a.meanMixIndex)}</strong></div>`}
        <div class="tile"><span class="label">${tr('Ø Abweichung FM')}</span><strong>${devBadge(a.meanAbsDeviationFm, false)}</strong></div>
        <div class="tile"><span class="label">${tr('Ø Abweichung TM')}</span><strong>${devBadge(a.meanAbsDeviationDm, false)}</strong></div>
        <div class="tile"><span class="label">${tr('größte FM')}</span><strong>${devBadge(a.maxAbsDeviationFm, false)}</strong></div>
      </div>
      <p class="label">${tr('Fütterungen nach Abweichung gesamt FM (mit freier Kategorie: TM)')}</p>
      <div class="sev-dist">${['excellent', 'good', 'fair', 'poor', 'bad'].map((k) => `<span class="sev sev-${k}">${severityText()[k]}: ${counts[k] ?? 0}</span>`).join('')}</div>
      <table class="summary">
        <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Ø Abweichung')}</th></tr></thead>
        <tbody>${Object.entries(a.byFeed).sort(([, x], [, y]) => y.meanAbsDeviation - x.meanAbsDeviation)
          .map(([feedId, d]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? feedId)}</td><td class="num">${devBadge(d.meanAbsDeviation, false)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="muted small help-text">${tr('Mittel der Beträge: +2 % und −2 % ergeben 2 %, nicht 0 %. Fütterungen mit freier Kategorie (z. B. Grassilage) werden in TM bewertet und zählen nicht bei der Abweichung FM.')} ${tr('Mischindex: das am knappsten geladene Futtermittel im Verhältnis zum reichlichsten. 100 heißt genau wie geplant gemischt, auch wenn insgesamt mehr oder weniger geladen wurde. Fehlt ein Futtermittel, ist er 0.')}</p>
    </section>` : '';

  // Beladung: Genauigkeit und Schaufeln je Futtermittel
  const loading = ui.loading ? renderLoadingStats(ui.loading) : '';
  const loadMinutes = ui.loading?.meanLoadMinutes ?? null;
  const scoops = ui.scoops ? renderScoopStats(ui.scoops) : '';

  // Verluste
  const l = r.losses;
  const lossFeeds = Object.entries(l.byFeed);
  const losses = l.discardFmKg || l.inventoryDiffFmKg ? `
    <section class="card">
      <h2>${tr('Verluste und Differenzen')}</h2>
      <div class="tiles">
        <div class="tile"><span class="label">${tr('Verwurf')}</span><strong>${formatStock(l.discardFmKg)}</strong></div>
        ${(r).costs?.lossEur > 0 ? `<div class="tile"><span class="label">${tr('Verwurf ≈')}</span><strong>${formatEuro(/** @type {any} */ (r).costs.lossEur)}</strong></div>` : ''}
        <div class="tile"><span class="label">${tr('Inventurdifferenz')}</span><strong>${l.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(l.inventoryDiffFmKg)}</strong></div>
      </div>
      ${Object.keys(l.byReason).length ? `<p class="small">${Object.entries(l.byReason).map(([reason, kg]) => `${esc(trMessage(reason))}: ${formatStock(kg)}`).join(' · ')}</p>` : ''}
      <table class="summary"><thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Verwurf')}</th><th class="num">${tr('Inventur')}</th></tr></thead>
        <tbody>${lossFeeds.map(([feedId, x]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? ui.feedNames?.[feedId] ?? feedId)}</td><td class="num">${formatStock(x.discardFmKg)}</td><td class="num">${x.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(x.inventoryDiffFmKg)}</td></tr>`).join('')}</tbody></table>
      <p class="muted small help-text">${tr('Inventurdifferenz: gezählt minus berechnet. Negativ heißt, es war weniger da als gerechnet.')}</p>
    </section>` : '';

  // PC: links der Verlauf und der IOFC, rechts die Aufstellungen je Futtermittel
  if (ui.wide) return `${controls}${overview}<div class="cols report-cols"><div>${chart}${intakeMilk}${iofcCard}${accuracy}</div><div>${feedTable}${costCard}${extrasCard}${loading}${scoops}${weather}${losses}</div></div>`;
  const ioPerCow = ioRows.find((x) => x.key === 'iofc')?.perCow ?? null;
  const ioResult = !ioHasMilk ? tr('Milch fehlt') : ioG?.iofcEur === null ? tr('Milchpreis fehlt') : `${tr('{amount} je Kuh und Tag', { amount: ioPerCow === null ? '–' : formatEuro(ioPerCow) })}${ioG?.carried || ioG?.priceProvisional ? `, ${tr('vorläufig')}` : ''}`;
  const costResult = !c || noPrices ? tr('Preise fehlen') : `${costFrom(formatEuro(c.totalEur))}${c.perAnimalDayEur === null ? '' : ` · ${tr('{amount} je Tier und Tag', { amount: costFrom(formatEuro(c.perAnimalDayEur)) })}`}`;
  const rows = [
    folded(costCard, 'costs', costResult, costIncomplete || noPrices),
    folded(iofcCard, 'iofc', ioResult, !!io?.unpriced),
    folded(intakeMilk, 'intakeMilk'),
    folded(chart, 'days', chartResult),
    folded(feedTable, 'feeds', tr('{count} Futtermittel, {amount}', { count: feeds.length, amount: formatStock(r.totals.fmKg) })),
    folded(extrasCard, 'extras', x ? tr('mit Mischration {value} TM je Tier', { value: kgPerAnimal(x.totalDmPerAnimalDay) }) : ''),
    folded(accuracy, 'accuracy', a.meanAbsDeviationDm === null || a.meanAbsDeviationDm === undefined ? '' : tr('Ø Abweichung TM {percent}', { percent: formatPercent(a.meanAbsDeviationDm) })),
    folded(loading, 'loading', loadMinutes === null ? '' : tr('Beladedauer im Mittel {value} min', { value: N0.format(loadMinutes) })),
    folded(scoops, 'scoops', tr('{count} Schaufeln', { count: ui.scoops?.scoops ?? 0 })),
    folded(weather, 'weather'),
    folded(losses, 'losses', tr('Verwurf {amount}, Inventur {diff}', { amount: formatStock(l.discardFmKg), diff: `${l.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(l.inventoryDiffFmKg)}` })),
  ].join('');
  return `${controls}${overview}<section class="card report-rows">${rows}</section>`;
}

/**
 * Linie IOFC je Kuh und Tag im Zeitraum: Lücken ohne Wert, vorläufige Abschnitte gestrichelt, Nulllinie wenn im Bereich.
 * @param {{date:string, perCowDayEur:number|null, provisional:boolean}[]} series @param {boolean} [wide] größer gezeichnet, damit die Schrift nicht mitwächst
 */
function iofcChart(series, wide = false) {
  const pts = series.map((p, i) => ({ i, y: p.perCowDayEur, prov: p.provisional })).filter((p) => p.y !== null);
  if (pts.length < 2) return '';
  const ys = pts.map((p) => /** @type {number} */ (p.y));
  // y-Achse auf den Wertebereich, mit etwas Rand
  const min = Math.min(...ys), max = Math.max(...ys);
  const pad = Math.max((max - min) * 0.15, 0.25);
  const lo = min - pad, hi = max + pad;
  const W = wide ? 560 : 300, H = wide ? 170 : 90, n = Math.max(1, series.length - 1);
  const x = (/** @type {number} */ i) => ((i / n) * W).toFixed(1);
  const y = (/** @type {number} */ v) => (H - ((v - lo) / (hi - lo)) * H).toFixed(1);
  // Abschnitte zwischen benachbarten Tagen mit Wert; vorläufig, wenn einer der beiden Tage vorläufig ist
  /** @type {{prov:boolean, pts:string[]}[]} */
  const segs = [];
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    if (b.i !== a.i + 1) continue;
    const prov = a.prov || b.prov;
    const last = segs.at(-1);
    const pa = `${x(a.i)},${y(/** @type {number} */ (a.y))}`, pb = `${x(b.i)},${y(/** @type {number} */ (b.y))}`;
    if (last && last.prov === prov && last.pts.at(-1) === pa) last.pts.push(pb);
    else segs.push({ prov, pts: [pa, pb] });
  }
  const euro = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDay = (/** @type {string} */ d) => new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const lastPt = pts[pts.length - 1];
  const ticks = [max, (min + max) / 2, min];
  return `<p class="row-sub">${tr('€ je Kuh und Tag im Zeitraum')}</p>
    <svg class="spark iofc-chart" viewBox="-36 -8 ${W + 42} ${H + 16}" role="img" aria-label="${tr('Verlauf IOFC je Kuh und Tag')}">
      ${ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="spark-grid"/><text x="-5" y="${y(t)}" class="spark-tick">${euro.format(t)}</text>`).join('')}
      ${lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="spark-avg"/>` : ''}
      ${segs.map((sg) => `<polyline points="${sg.pts.join(' ')}" class="spark-line${sg.prov ? ' spark-prov' : ''}"/>`).join('')}
      <circle cx="${x(lastPt.i)}" cy="${y(/** @type {number} */ (lastPt.y))}" r="3.5" class="spark-dot"/>
    </svg>
    <div class="spark-legend small"><span class="muted">${fmtDay(series[0].date)}</span><span>${segs.some((sg) => sg.prov) ? tr('gestrichelt: vorläufig') : ''}</span><span class="muted">${fmtDay(series[series.length - 1].date)}</span></div>`;
}
