// Auswertung: Zeitraum, Mengen in FM und TM, vorgelegte TM je Tier, Mischgenauigkeit, Verluste.
// Nur Darstellung; gerechnet wird im Kern (feedingReport).

import { tr } from './i18n.js';
import { esc } from './home.js';
import { resultRow } from './form.js';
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

const SEVERITY_TEXT = { excellent: 'unter 1 %', good: '1–3 %', fair: '3–5 %', poor: '5–7 %', bad: 'über 7 %', none: 'ohne Soll' };
const MAX_BAR_DAYS = 62;

const kgPerAnimal = (x) => (x === null ? '–' : `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(x)} kg`);
const weekday = (iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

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
 * @param {{preset?:string, groups:{id:string, name:string}[], selectedDay?:string, feedNames?:Record<string,string>, iofc?: ReturnType<typeof import('../core/milk.js').iofc>, iofcGroup?:string, iofcFeeds?:boolean, iofcEcm?:boolean, wide?:boolean, weatherHtml?:string, intakeMilkHtml?:string}} ui wide: Anordnung für den PC; weatherHtml, intakeMilkHtml: fertige Karten „Wetter“ und „Milch aus dem Futter“
 */
export function renderReport(r, ui) {
  const controls = `
    <section class="card filters report-filters">
      <div class="chip-row">${presets().map((p) => `<button data-action="report-preset" data-value="${p.key}" class="${ui.preset === p.key ? 'on' : ''}">${p.label}</button>`).join('')}</div>
      <div class="two">
        <label class="input"><span class="label">von</span><input type="date" data-report="from" value="${esc(r.from)}"></label>
        <label class="input"><span class="label">bis</span><input type="date" data-report="to" value="${esc(r.to)}"></label>
      </div>
      ${ui.groups.length > 1 ? `<label class="input"><span class="label">Gruppe</span><select data-report="groupId">
        <option value="">alle Gruppen</option>${ui.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === r.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : ''}
      <button class="secondary" data-action="open-milk">Milch eintragen</button>
    </section>`;

  const weather = ui.weatherHtml ?? '';
  const intakeMilk = ui.intakeMilkHtml ?? '';
  if (!r.feedingCount && !r.losses.discardFmKg && !r.losses.inventoryDiffFmKg) {
    return `${controls}<section class="card"><p class="muted">Im Zeitraum ${formatDate(r.from)} bis ${formatDate(r.to)} gibt es keine Fütterungen.</p></section>${weather}`;
  }

  // Überblick
  const groups = Object.values(r.byGroup).sort((a, b) => b.dmKg - a.dmKg);
  // Hauptwert: TM je Tier und Tag, je Gruppe
  const overview = `
    <section class="card report-overview">
      ${!ui.wide && groups.length > 1 ? `<h2>TM je Tier und Tag</h2>${groups.map((g) => `<div class="mini-row"><span class="row-main"><span class="row-name">${esc(g.name)}</span>
          <span class="row-sub">${/** @type {any} */ (g).intakeDmPerAnimalDay != null ? `gefressen ${kgPerAnimal(/** @type {any} */ (g).intakeDmPerAnimalDay)} · ` : ''}${kgPerAnimal(g.fmPerAnimalDay)} FM</span></span>
          <span class="num">${kgPerAnimal(g.dmPerAnimalDay)}</span></div>`).join('')}` : groups.map((g) => `<div class="hero">
          <span class="label">${esc(g.name)} · TM je Tier und Tag</span>
          <strong>${kgPerAnimal(g.dmPerAnimalDay)}</strong>
          ${/** @type {any} */ (g).intakeDmPerAnimalDay != null ? `<span>gefressen <strong>${kgPerAnimal(/** @type {any} */ (g).intakeDmPerAnimalDay)}</strong> TM, nach Futterresten</span>` : ''}
          <span class="muted small">${kgPerAnimal(g.fmPerAnimalDay)} FM je Tier und Tag · ${g.feedingCount} Fütterungen</span>
        </div>`).join('')}
      <div class="tiles">
        <div class="tile"><span class="label">Fütterungen</span><strong>${r.feedingCount}</strong></div>
        <div class="tile"><span class="label">verfüttert FM</span><strong>${formatStock(r.totals.fmKg)}</strong></div>
        <div class="tile"><span class="label">verfüttert TM</span><strong>${formatStock(r.totals.dmKg)}</strong></div>
      </div>
      <p class="muted small help-text">Vorgelegt heißt: inklusive Restfutter-Zuschlag. „Gefressen“ zieht erfasste Futterreste ab (im Trog gelassene zählen zur nächsten Fütterung). Tiertage = Tierzahl × Stunden ÷ 24.</p>
      ${r.dmAdjusted ? '<p class="message small">TM teils mit rückwirkend gültigen TS-Messungen gerechnet. Die gespeicherten Fütterungen und ihre Abweichungen bleiben unverändert.</p>' : ''}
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
    chartResult = `Ø ${fmt(avg)} an Tagen mit Fütterung`;
    const caption = sel
      ? `<strong>${esc(weekday(sel.date))}</strong>: ${perAnimal ? `${kgPerAnimal(sel.dmPerAnimalDay)} TM je Tier · ` : ''}${formatStock(sel.fmKg)} FM · ${formatStock(sel.dmKg)} TM`
      : `Ø ${fmt(avg)} an Tagen mit Fütterung · Balken antippen für den Tag`;
    chart = `
      <section class="card">
        <h2>${perAnimal ? 'TM je Tier und Tag' : 'Verfüttert je Tag (FM)'}</h2>
        <p class="chart-caption small">${caption}</p>
        <div class="bars" role="img" aria-label="Verfütterte Frischmasse je Tag">
          ${r.days.map((d) => `<button class="day-bar ${d.date === ui.selectedDay ? 'on' : ''}" data-action="report-day" data-value="${d.date}" title="${esc(weekday(d.date))}: ${esc(fmt(val(d)))}" aria-label="${esc(weekday(d.date))}: ${esc(fmt(val(d)))}"><span style="height:${((val(d) / max) * 100).toFixed(1)}%"></span></button>`).join('')}
        </div>
        <div class="bar-axis small muted"><span>${formatDate(r.from)}</span><span>max. ${fmt(max)}</span><span>${formatDate(r.to)}</span></div>
        <details class="small"><summary>Als Tabelle</summary>
          <table class="summary"><thead><tr><th>Tag</th><th class="num">TM je Tier</th><th class="num">FM</th><th class="num">TM</th></tr></thead>
          <tbody>${r.days.map((d) => `<tr><td>${esc(weekday(d.date))}</td><td class="num">${kgPerAnimal(d.dmPerAnimalDay)}</td><td class="num">${formatStock(d.fmKg)}</td><td class="num">${formatStock(d.dmKg)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>`;
  }

  // Je Futtermittel
  const feeds = Object.entries(r.byFeed).sort(([, a], [, b]) => b.dmKg - a.dmKg);
  // Über alle Gruppen gemittelt ist TM je Tier nicht aussagekräftig (Kälber und Kühe zusammen): dann TM gesamt
  const mixedGroups = !r.groupId && ui.groups.length > 1;
  const firstCol = mixedGroups ? 'TM gesamt' : 'TM je Tier';
  const first = (/** @type {any} */ f) => (mixedGroups ? formatStock(f.dmKg) : kgPerAnimal(f.dmPerAnimalDay));
  const feedTable = `
    <section class="card">
      <h2>Je Futtermittel</h2>
      <table class="summary compact">
        <thead><tr><th>Futtermittel</th><th class="num">${firstCol}</th><th class="num">FM gesamt</th><th class="num">Anteil TM</th></tr></thead>
        <tbody>${feeds.map(([, f]) => `<tr><td>${esc(f.name)}</td><td class="num">${first(f)}</td><td class="num">${formatStock(f.fmKg)}</td><td class="num">${formatPercent(f.dmShare)}</td></tr>`).join('')}
          <tr class="total"><td>Gesamt</td><td class="num">${mixedGroups ? formatStock(r.totals.dmKg) : kgPerAnimal(r.animalDays > 0 ? r.totals.dmKg / r.animalDays : null)}</td><td class="num">${formatStock(r.totals.fmKg)}</td><td></td></tr>
        </tbody>
      </table>
      ${mixedGroups ? '<p class="muted small">TM je Tier und Tag je Futtermittel: oben eine Gruppe wählen.</p>' : ''}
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
    const missing = g.unpricedFmKg > 0.5 ? `<br><span class="muted small">${none ? 'ohne Preis' : `${formatStock(g.unpricedFmKg)} ohne Preis`}</span>` : '';
    const from = !none && g.unpricedFmKg > 0.5 ? 'ab ' : '';
    return `<tr><td>${esc(name)}${missing}</td><td class="num">${none ? '–' : from + formatEuro(g.eur)}</td><td class="num">${none ? '–' : (g.perAnimalDayEur === null ? '' : from) + eurPerAnimal(g.perAnimalDayEur)}</td></tr>`;
  };
  const eurPerAnimal = (/** @type {number|null} */ x) => (x === null ? '–' : formatEuro(x));
  const noPrices = costGroups.every(([, g]) => !(/** @type {any} */ (g).pricedFmKg > 0));
  // Fehlt ein Preis, ist jede Summe nur eine Untergrenze
  const costFrom = c && Object.values(c.unpriced).some((kg) => /** @type {number} */ (kg) > 0.5) ? 'ab ' : '';
  const costCard = c && (c.totalEur > 0 || c.consumptionEur > 0 || Object.keys(c.unpriced).length) ? `
    <section class="card">
      <h2>Futterkosten</h2>
      <div class="tiles">
        <div class="tile"><span class="label">Gesamt</span><strong>${noPrices ? '–' : costFrom + formatEuro(c.totalEur)}</strong></div>
        <div class="tile"><span class="label">je Tier und Tag</span><strong>${noPrices ? '–' : (c.perAnimalDayEur === null ? '' : costFrom) + eurPerAnimal(c.perAnimalDayEur)}</strong></div>
        ${c.supplementEur > 0 ? `<div class="tile"><span class="label">davon Zufütterung</span><strong>${formatEuro(c.supplementEur)}</strong></div>` : ''}
        ${c.consumptionEur > 0 && !r.groupId ? `<div class="tile"><span class="label">Ohne Futteraufnahme</span><strong>${formatEuro(c.consumptionEur)}</strong></div>` : ''}
      </div>
      ${c.consumptionEur > 0 && !r.groupId ? '<p class="muted small">Ohne Futteraufnahme: keiner Gruppe zugeordnet (Heu, Einstreu, Lockfutter), nicht in Gesamt und je Tier und Tag.</p>' : ''}
      ${costGroups.length > 1 || r.groupId ? `<table class="summary compact">
        <thead><tr><th>Gruppe</th><th class="num">Kosten</th><th class="num">je Tier und Tag</th></tr></thead>
        <tbody>${costGroups.map(([gid, g]) => groupRow(gid === '?' ? 'ohne Gruppe' : /** @type {any} */ (g).name !== gid ? /** @type {any} */ (g).name : ui.groups?.find((x) => x.id === gid)?.name ?? gid, g)).join('')}</tbody>
      </table>` : ''}
      <table class="summary compact">
        <thead><tr><th>Futtermittel</th><th class="num">Kosten</th><th class="num">Anteil</th><th class="num">Ø Preis</th></tr></thead>
        <tbody>${costFeeds.map(([feedId, f]) => { const x = /** @type {any} */ (f); return `<tr><td>${esc(nameOf(feedId))}</td><td class="num">${x.eur > 0 ? formatEuro(x.eur) : '–'}</td><td class="num">${c.totalEur > 0 ? formatPercent(x.eur / c.totalEur) : '–'}</td><td class="num">${x.eur > 0 ? formatEuroPerT((x.eur / x.fmKg) * 1000) : '–'}</td></tr>`; }).join('')}</tbody>
      </table>
      ${c.provisional ? '<p class="message small">Enthält vorläufige Preise.</p>' : ''}
      ${Object.keys(c.estimated).length ? `<p class="muted small">Geschätzter Preis (letzte Charge mit Preis) für: ${kgList(c.estimated)}.</p>` : ''}
      ${Object.keys(c.unpriced).length ? `<p class="message small">Ohne Preis: ${kgList(c.unpriced)}. Die Kosten sind deshalb zu niedrig.</p>` : ''}
      <p class="muted small help-text">Vorgelegte Menge × aktueller Preis der Charge (€/t FM). Ändert man einen Preis in der Charge, rechnen sich die Kosten neu. Weide ohne Kosten.</p>
    </section>` : '';

  // IOFC im Stil „Marge pro Kuh“: Tabelle je Kuh und Tag, je Tag, je 100 kg Milch für alle laktierenden oder eine Gruppe
  const io = ui.iofc;
  const ioGroups = io ? Object.entries(io.groups).filter(([gid]) => !r.groupId || gid === r.groupId) : [];
  const gName = (/** @type {string} */ gid) => ui.groups.find((x) => x.id === gid)?.name ?? gid;
  // Auswahl: mit Gruppenfilter diese Gruppe, sonst „alle“ (Standard) oder eine gewählte laktierende Gruppe
  const ioSel = r.groupId ? r.groupId : ui.iofcGroup && io?.groups[ui.iofcGroup] ? ui.iofcGroup : '';
  const ioG = io ? (ioSel ? io.groups[ioSel] : io.lactating) : null;
  const ioNotes = io && ioG ? [
    ioG.milkEstimated ? 'Milchmenge zum Teil geschätzt (Roboter: gesamt minus separiert).' : '',
    ioG.carried ? 'Vorläufig: Milchmenge fortgeschrieben (letzte eingetragene Menge je Tag).' : '',
    ioG.priceProvisional ? 'Vorläufig: Milchpreis eines früheren Monats.' : '',
    io.provisionalFeed ? 'Vorläufig: Futterpreise.' : '',
    io.estimated ? 'Enthält geschätzte Futterpreise.' : '',
    io.homeGrownMarked ? '' : 'IOFC Zukauf: Noch kein Futtermittel ist als „Selbst erzeugt“ markiert (Stammdaten → Futtermittel), deshalb zählt alles als Zukauf.',
    io.unpriced ? 'Futter ohne Preis fehlt in den Kosten, der IOFC ist deshalb zu hoch.' : '',
    ioG.noPrice ? ioG.revenueEur > 0 ? 'Für einen Teil der Milch fehlt der Milchpreis, diese Tage zählen nicht mit.' : 'Der Milchpreis fehlt.' : '',
    ...ioGroups.filter(([gid, g]) => (!ioSel || gid === ioSel) && g.days > 0 && g.days < g.periodDays).map(([gid, g]) => `${gName(gid)}: Gerechnet mit ${g.days} von ${g.periodDays} Tagen. An den übrigen fehlt Milch oder Milchpreis, oder die Gruppe war nicht den ganzen Tag gefüttert.`),
  ].filter(Boolean) : [];
  const nf = (/** @type {number} */ d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const N0 = nf(0), N1 = nf(1), N2 = nf(2);
  const cell = (/** @type {number|null} */ x, /** @type {Intl.NumberFormat} */ f) => `<td class="num">${x === null ? '–' : f.format(x)}</td>`;
  const feedsOpen = !!ui.iofcFeeds;
  /** Bezeichnung, Einheit, Zahlenformat je Spalte (je Kuh, je Tag, je 100 kg) */
  const ROWS = /** @type {Record<string, {label:string, unit:string, f:Intl.NumberFormat[], cls?:string}>} */ ({
    cows: { label: 'Kühe', unit: '', f: [N0, N1, N1] },
    milk: { label: '', unit: 'kg', f: [N1, N0, N1] },
    mixDm: { label: `<button class="link iofc-toggle" data-action="report-iofc-feeds">${feedsOpen ? '▾' : '▸'} TM Mischration</button>`, unit: 'kg', f: [N1, N0, N1] },
    mixDmFeed: { label: '', unit: '', f: [N2, N0, N1], cls: 'sub' },
    supplementDm: { label: 'TM Zufütterung', unit: 'kg', f: [N1, N0, N1] },
    revenue: { label: 'Milcherlös', unit: '€', f: [N2, N2, N2], cls: 'gap' },
    mixCost: { label: 'Mischration', unit: '€', f: [N2, N2, N2] },
    supplementCost: { label: 'Zufütterung', unit: '€', f: [N2, N2, N2] },
    iofc: { label: 'IOFC', unit: '€', f: [N2, N2, N2], cls: 'gap total' },
    iofcPurchased: { label: 'IOFC Zukauf', unit: '€', f: [N2, N2, N2], cls: 'total' },
    herdIofc: { label: 'IOFC Herde', unit: '€', f: [N2, N2, N2], cls: 'gap' },
  });
  const ioLabel = (/** @type {import('../core/milk.js').IofcRow} */ x) => {
    const d = ROWS[x.key];
    const name = x.key === 'mixDmFeed' ? esc(ui.feedNames?.[/** @type {string} */ (x.feedId)] ?? x.feedId ?? '') : x.key === 'milk' ? milkUnit : d.label;
    return `${name}${d.unit ? `&nbsp;<span class="muted small">${d.unit}</span>` : ''}`;
  };
  // Umschaltbar: Milch wie abgeliefert oder als ECM. Ohne Fett und Eiweiß gibt es keine ECM
  const ecm = !!ui.iofcEcm && !!ioG && ioG.ecmKg !== null;
  const milkUnit = ecm ? 'ECM' : 'Milch';
  const ioRows = ioG ? iofcTable(ioG, !ioSel && io ? io.herd : undefined, { ecm }) : [];
  const ecmToggle = `<div class="segmented">${[['', 'Milch'], ['1', 'ECM']].map(([v, text]) => `<button data-action="report-iofc-ecm" data-value="${v}" class="${!!ui.iofcEcm === !!v ? 'on' : ''}">${text}</button>`).join('')}</div>
      ${ui.iofcEcm && !ecm ? '<p class="message small">Für ECM fehlen Fett und Eiweiß an einem Teil der Tage. Gezeigt wird die Milch ohne Umrechnung. <button class="link" data-action="open-milk">Eintragen</button></p>' : ''}`;
  const ioLact = io ? Object.keys(io.groups) : [];
  const ioChips = !r.groupId && ioLact.length > 1 ? `<div class="chip-row">
      <button data-action="report-iofc-group" data-value="" class="${ioSel ? '' : 'on'}">Alle laktierenden</button>
      ${ioLact.map((gid) => `<button data-action="report-iofc-group" data-value="${esc(gid)}" class="${ioSel === gid ? 'on' : ''}">${esc(gName(gid))}</button>`).join('')}</div>` : '';
  const ioHasMilk = !!ioG && ioG.milkKg > 0;
  const ioMilkDays = !!io && io.days.some((d) => ioGroups.some(([gid]) => d.groups[gid]?.hasMilk));
  const ioChart = io && ioG && ioG.iofcEur !== null ? iofcChart(iofcSeries(io.days, ioSel || undefined), ui.wide) : '';
  const iofcCard = io && ioG && ioGroups.length ? `
    <section class="card">
      <h2>IOFC (Marge je Kuh)</h2>
      ${ioChips}
      ${!ioHasMilk && ioMilkDays ? '<p class="muted">Noch kein vollständiger Tag im Zeitraum: Es zählen nur vergangene Tage mit Milch, an denen durchgehend gefüttert war.</p>'
        : !ioHasMilk ? '<p class="muted">Für den Zeitraum ist keine Milch eingetragen.</p><button class="secondary" data-action="open-milk">Milch eintragen</button>'
        : ioG.iofcEur === null ? '<p class="muted">Für die Milch fehlt der Milchpreis.</p><button class="secondary" data-action="open-milk">Milchpreis eintragen</button>' : `
      ${ioChart}
      ${ecmToggle}
      <div class="iofc-wrap"><table class="summary compact iofc">
        <thead><tr><th></th><th class="num">je Kuh und Tag</th><th class="num">${ioSel ? 'Gruppe' : 'Betrieb'} je Tag</th><th class="num">je 100&nbsp;kg ${milkUnit}</th></tr></thead>
        <tbody>${ioRows.filter((x) => x.key !== 'mixDmFeed' || feedsOpen).map((x) => {
          const d = ROWS[x.key];
          return `<tr class="${d.cls ?? ''}"><td>${ioLabel(x)}</td>${cell(x.perCow, d.f[0])}${cell(x.perDay, d.f[1])}${cell(x.per100, d.f[2])}</tr>`;
        }).join('')}</tbody>
      </table></div>
      ${ioNotes.map((t) => `<p class="muted small">${esc(t)}</p>`).join('')}
      <p class="muted small help-text">Mischration: Fütterungen aus dem Mischwagen; Zufütterung: Station, Roboter, von Hand. Weide ohne Preis, nicht in der TM. Es zählen nur vollständige Tage mit Milch (${ioG.days}), nicht der heutige; eine Fütterung für mehr als einen Tag wird auf die Zeit verteilt, für die sie reicht. IOFC Zukauf: ohne die Kosten selbst erzeugter Futtermittel. ECM: Milch umgerechnet auf 4 % Fett und 3,4 % Eiweiß, damit sich Zeiträume und Betriebe vergleichen lassen. Erlös, Kosten und IOFC je Kuh ändern sich dadurch nicht.${ioSel ? '' : ' IOFC Herde: inkl. Jungvieh, Trockensteher, Verbrauch ohne Futteraufnahme und Verwurf.'}</p>`}
    </section>` : '';

  // Außerhalb des Mischwagens: Zufütterung und Weide
  const x = r.extras;
  const SOURCE = { estimate: 'geschätzt', actual: 'gemessen', mixed: 'teils gemessen' };
  const extrasCard = x && (x.feeds.length || x.pastureDmKg > 0) ? `
    <section class="card">
      <h2>Außerhalb des Mischwagens</h2>
      <table class="summary compact">
        <thead><tr><th>Futter</th><th class="num">TM je Tier</th><th class="num">FM gesamt</th></tr></thead>
        <tbody>
          <tr><td>Mischration</td><td class="num">${kgPerAnimal(x.troughDmPerAnimalDay)}</td><td class="num">${formatStock(r.totals.fmKg)}</td></tr>
          ${x.feeds.map((f) => `<tr><td>${esc(f.name)}<br><span class="muted small">${esc([f.stations.join(', ') || (f.modes.includes('manual') ? 'von Hand' : 'Station'), SOURCE[/** @type {keyof typeof SOURCE} */ (f.source)]].join(' · '))}</span></td><td class="num">${kgPerAnimal(f.dmPerAnimalDay)}</td><td class="num">${formatStock(f.fmKg)}</td></tr>`).join('')}
          ${x.pastureDmKg > 0 ? `<tr><td>Weide<br><span class="muted small">geschätzt, je Weidetier</span></td><td class="num">${kgPerAnimal(x.pastureDmPerAnimalDay)}</td><td class="num">–</td></tr>` : ''}
          <tr class="total"><td>Gesamt TM je Tier</td><td class="num">${kgPerAnimal(x.totalDmPerAnimalDay)}</td><td></td></tr>
        </tbody>
      </table>
      <p class="muted small">Je Tier und Tag über die Tiertage der Fütterungen${r.groupId ? ' dieser Gruppe' : ' aller Gruppen'}. Zufütterung ohne eingetragenen Verbrauch ist aus der Ration geschätzt.</p>
    </section>` : '';

  // Mischgenauigkeit
  const a = r.accuracy;
  const counts = /** @type {Record<string, number>} */ (a.severityCounts);
  const accuracy = r.feedingCount ? `
    <section class="card">
      <h2>Mischgenauigkeit</h2>
      <div class="tiles">
        <div class="tile"><span class="label">Ø Abweichung FM</span><strong>${devBadge(a.meanAbsDeviationFm, false)}</strong></div>
        <div class="tile"><span class="label">Ø Abweichung TM</span><strong>${devBadge(a.meanAbsDeviationDm, false)}</strong></div>
        <div class="tile"><span class="label">größte FM</span><strong>${devBadge(a.maxAbsDeviationFm, false)}</strong></div>
      </div>
      <p class="label">Fütterungen nach Abweichung gesamt FM (mit freier Kategorie: TM)</p>
      <div class="sev-dist">${['excellent', 'good', 'fair', 'poor', 'bad'].map((k) => `<span class="sev sev-${k}">${SEVERITY_TEXT[/** @type {keyof typeof SEVERITY_TEXT} */ (k)]}: ${counts[k] ?? 0}</span>`).join('')}</div>
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ø Abweichung</th></tr></thead>
        <tbody>${Object.entries(a.byFeed).sort(([, x], [, y]) => y.meanAbsDeviation - x.meanAbsDeviation)
          .map(([feedId, d]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? feedId)}</td><td class="num">${devBadge(d.meanAbsDeviation, false)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="muted small help-text">Mittel der Beträge: +2 % und −2 % ergeben 2 %, nicht 0 %. Fütterungen mit freier Kategorie (z. B. Grassilage) werden in TM bewertet und zählen nicht bei der Abweichung FM.</p>
    </section>` : '';

  // Verluste
  const l = r.losses;
  const lossFeeds = Object.entries(l.byFeed);
  const losses = l.discardFmKg || l.inventoryDiffFmKg ? `
    <section class="card">
      <h2>Verluste und Differenzen</h2>
      <div class="tiles">
        <div class="tile"><span class="label">Verwurf</span><strong>${formatStock(l.discardFmKg)}</strong></div>
        ${/** @type {any} */ (r).costs?.lossEur > 0 ? `<div class="tile"><span class="label">Verwurf ≈</span><strong>${formatEuro(/** @type {any} */ (r).costs.lossEur)}</strong></div>` : ''}
        <div class="tile"><span class="label">Inventurdifferenz</span><strong>${l.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(l.inventoryDiffFmKg)}</strong></div>
      </div>
      ${Object.keys(l.byReason).length ? `<p class="small">${Object.entries(l.byReason).map(([reason, kg]) => `${esc(reason)}: ${formatStock(kg)}`).join(' · ')}</p>` : ''}
      <table class="summary"><thead><tr><th>Futtermittel</th><th class="num">Verwurf</th><th class="num">Inventur</th></tr></thead>
        <tbody>${lossFeeds.map(([feedId, x]) => `<tr><td>${esc(r.byFeed[feedId]?.name ?? ui.feedNames?.[feedId] ?? feedId)}</td><td class="num">${formatStock(x.discardFmKg)}</td><td class="num">${x.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(x.inventoryDiffFmKg)}</td></tr>`).join('')}</tbody></table>
      <p class="muted small help-text">Inventurdifferenz: gezählt minus berechnet. Negativ heißt, es war weniger da als gerechnet.</p>
    </section>` : '';

  // PC: links der Verlauf und der IOFC, rechts die Aufstellungen je Futtermittel
  if (ui.wide) return `${controls}${overview}<div class="cols report-cols"><div>${chart}${intakeMilk}${iofcCard}${accuracy}</div><div>${feedTable}${costCard}${extrasCard}${weather}${losses}</div></div>`;
  const ioPerCow = ioRows.find((x) => x.key === 'iofc')?.perCow ?? null;
  const ioResult = !ioHasMilk ? 'Milch fehlt' : ioG?.iofcEur === null ? 'Milchpreis fehlt' : `${ioPerCow === null ? '–' : formatEuro(ioPerCow)} je Kuh und Tag${ioG?.carried || ioG?.priceProvisional ? ', vorläufig' : ''}`;
  const costResult = !c || noPrices ? 'Preise fehlen' : `${costFrom}${formatEuro(c.totalEur)}${c.perAnimalDayEur === null ? '' : ` · ${costFrom}${formatEuro(c.perAnimalDayEur)} je Tier und Tag`}`;
  const rows = [
    folded(costCard, 'costs', costResult, !!costFrom || noPrices),
    folded(iofcCard, 'iofc', ioResult, !!io?.unpriced),
    folded(intakeMilk, 'intakeMilk'),
    folded(chart, 'days', chartResult),
    folded(feedTable, 'feeds', `${feeds.length} Futtermittel, ${formatStock(r.totals.fmKg)}`),
    folded(extrasCard, 'extras', x ? `mit Mischration ${kgPerAnimal(x.totalDmPerAnimalDay)} TM je Tier` : ''),
    folded(accuracy, 'accuracy', a.meanAbsDeviationDm === null || a.meanAbsDeviationDm === undefined ? '' : `Ø Abweichung TM ${formatPercent(a.meanAbsDeviationDm)}`),
    folded(weather, 'weather'),
    folded(losses, 'losses', `Verwurf ${formatStock(l.discardFmKg)}, Inventur ${l.inventoryDiffFmKg > 0 ? '+' : ''}${formatStock(l.inventoryDiffFmKg)}`),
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
  const fmtDay = (/** @type {string} */ d) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const lastPt = pts[pts.length - 1];
  const ticks = [max, (min + max) / 2, min];
  return `<p class="row-sub">€ je Kuh und Tag im Zeitraum</p>
    <svg class="spark iofc-chart" viewBox="-36 -8 ${W + 42} ${H + 16}" role="img" aria-label="Verlauf IOFC je Kuh und Tag">
      ${ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="spark-grid"/><text x="-5" y="${y(t)}" class="spark-tick">${euro.format(t)}</text>`).join('')}
      ${lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="spark-avg"/>` : ''}
      ${segs.map((sg) => `<polyline points="${sg.pts.join(' ')}" class="spark-line${sg.prov ? ' spark-prov' : ''}"/>`).join('')}
      <circle cx="${x(lastPt.i)}" cy="${y(/** @type {number} */ (lastPt.y))}" r="3.5" class="spark-dot"/>
    </svg>
    <div class="spark-legend small"><span class="muted">${fmtDay(series[0].date)}</span><span>${segs.some((sg) => sg.prov) ? 'gestrichelt: vorläufig' : ''}</span><span class="muted">${fmtDay(series[series.length - 1].date)}</span></div>`;
}
