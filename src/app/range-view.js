// Rechnung zur Reichweite eines Futtermittels: Entnahmen der letzten Tage, Zeitraum, Verbrauch je Tag, Reichweite

import { esc } from './home.js';
import { formatStock, formatDate } from './format.js';
import { renderCalendarCard } from './calendar-view.js';

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const n = (/** @type {number} */ x, d = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }).format(x);
const KIND = { feeding: 'Fütterung', bales: 'Ballen vorgelegt' };

const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const clock = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Zufütterung: eine Zeile je Tag; Uhrzeiten nur, wenn es kein ganzer Tag ist (z. B. heute) @param {any} w */
function supplementRow(w) {
  const time = [clock(w.at) === '00:00' ? '' : `ab ${clock(w.at)}`, clock(w.until) === '00:00' ? '' : `bis ${clock(w.until)}`].filter(Boolean).join(' ');
  const sub = [w.label, time].filter(Boolean).join(' · ');
  return `<div class="mini-row usage-row">
      <span class="row-main"><span class="row-name">${esc(day(w.at))} · Zufütterung</span>
        <span class="row-sub">${esc([w.source === 'actual' ? 'Ist' : 'geschätzt', sub].filter(Boolean).join(' · '))}</span></span>
      <span class="num">${esc(formatStock(w.fmKg))}</span></div>`;
}

/** Letzte Füllungen, neueste zuerst; ein Tipp öffnet die Charge @param {{batchId:string, at:string, fmKg:number, count?:number, storage:string}[]} refills */
function refillList(refills) {
  if (!refills.length) return '';
  return `<h3>Letzte Füllungen</h3><div class="usage-list">${refills.map((x) => `<button class="mini-row usage-row" data-action="open-batch" data-id="${esc(x.batchId)}">
      <span class="row-main"><span class="row-name">${esc(formatDate(x.at))}${x.count ? ` · ${x.count} Ballen` : ''}</span>
        ${x.storage ? `<span class="row-sub">${esc(x.storage)}</span>` : ''}</span>
      <span class="num">${esc(formatStock(x.fmKg))} ›</span></button>`).join('')}</div>`;
}

/** Ergebnis zuerst: Tage, Leer-Datum, darunter Verbrauch und Bestand. Die Rechnung dazu steht weiter unten @param {any} r */
function rangeResult(r) {
  if (r.noStock || (r.daysLeft === null && r.transition)) return '';
  const days = r.daysLeft === null ? 'Kein Verbrauch' : r.daysLeft < 1 ? 'unter 1 Tag' : `${Math.floor(r.daysLeft)} ${Math.floor(r.daysLeft) === 1 ? 'Tag' : 'Tage'}`;
  const bales = r.bales?.remainingCount > 0 ? ` · ${n(r.bales.remainingCount)} Ballen` : '';
  return `<div class="hero range-result"><strong>${days}</strong>${r.emptyOn ? `<span>leer am ${esc(formatDate(r.emptyOn))}</span>` : ''}
    <span class="muted small">${r.perDayFmKg > 0 ? `${esc(formatStock(r.perDayFmKg))} je Tag${r.basis === 'plan' ? ' laut Ration' : ''} · ` : ''}Bestand ${esc(formatStock(r.remainingFmKg))}${bales}</span></div>`;
}

/**
 * @param {ReturnType<typeof import('../core/ranges.js').feedRanges>[number]} r
 * @param {{name:string, usage:any, refills?:Parameters<typeof refillList>[0], plannedText?:string, members?:{name:string, r:any}[], sim?:any, simResult?:string, calendar?:Parameters<typeof renderCalendarCard>[0]}} info
 */
export function renderRangeDetail(r, info) {
  if (info.members) return renderGroupDetail(r, info);
  const alone = !!(/** @type {any} */ (r).alone);
  const u = info.usage;
  // Eine ältere Vorlage nach Bedarf, die in den Zeitraum gereicht hat, zählt mit, solange danach nur eine läuft
  const entries = [...(u?.earlier ?? []).filter((/** @type {any} */ w) => w.at >= u.from), ...(u?.entries ?? [])];
  // Laufende Vorlage nach Bedarf zählt nicht, solange es fertige gibt
  const skipsRunning = !alone && entries.some((/** @type {any} */ w) => !w.running) && entries.some((/** @type {any} */ w) => w.running);
  // Feste Zeilenform: Zeitpunkt und Art | Menge, darunter Gruppen und „bis …“ (je eine Zeile, zu lang → „…“)
  const rows = entries.map((/** @type {any} */ w) => (w.kind === 'supplement' ? supplementRow(w) : `<div class="mini-row usage-row${w.running && skipsRunning ? ' faded' : ''}">
      <span class="row-main"><span class="row-name">${esc(when(w.at))} · ${esc(KIND[/** @type {keyof typeof KIND} */ (w.kind)] ?? '')}</span>
        ${w.label ? `<span class="row-sub">${esc(w.label)}</span>` : ''}
        <span class="row-sub">${w.until ? `bis ${esc(when(w.until))}` : skipsRunning ? 'läuft noch, zählt erst ab der nächsten Vorlage' : 'läuft noch'}</span></span>
      <span class="num">${esc(formatStock(w.fmKg))}</span></div>`)).join('');
  const calc = alone && r.noStock ? '' : alone ? `
    <h3>Rechnung</h3>
    <table class="summary"><tbody>
      <tr><td>Verbrauch aller Gruppen je Tag</td><td class="num">${esc(formatStock(r.perDayFmKg))}<br><span class="muted small">${esc(formatStock(r.perDayDmKg))} TM</span></td></tr>
      <tr><td>Bestand jetzt</td><td class="num">${esc(formatStock(r.remainingFmKg))}<br><span class="muted small">${esc(formatStock(r.remainingDmKg))} TM</span></td></tr>
      <tr class="total"><td>Reicht allein</td><td class="num">${n(r.daysLeft ?? 0)} Tage</td></tr>
      ${r.emptyOn ? `<tr><td>Leer am</td><td class="num">${esc(formatDate(r.emptyOn))}</td></tr>` : ''}
    </tbody></table>
    <p class="muted small">So lange reicht dieses Futtermittel, wenn ab jetzt alle Gruppen nur davon bekommen. Der Verbrauch kommt aus der gemeinsamen Rechnung der austauschbaren Futtermittel, umgerechnet über die TM.</p>` : r.basis === 'actual' && u ? `
    <h3>Rechnung</h3>
    <table class="summary"><tbody>
      ${u.groups?.length > 1 ? groupUseRows(u.groups) : `<tr><td>Verbraucht im Zeitraum</td><td class="num">${esc(formatStock(u.totalFmKg))}${u.totalDmKg ? `<br><span class="muted small">${esc(formatStock(u.totalDmKg))} TM</span>` : ''}</td></tr>
      <tr><td>Zeitraum<br><span class="muted small">${esc(when(u.from))} bis ${esc(when(u.to))}</span></td><td class="num">${n(u.days, 2)} ${n(u.days, 2) === '1' ? 'Tag' : 'Tage'}</td></tr>`}
      <tr class="total"><td>Verbrauch je Tag</td><td class="num">${esc(formatStock(r.perDayFmKg))}${r.perDayDmKg ? `<br><span class="muted small">${esc(formatStock(r.perDayDmKg))} TM</span>` : ''}</td></tr>
      <tr><td>Bestand jetzt</td><td class="num">${esc(formatStock(r.remainingFmKg))}${r.remainingDmKg ? `<br><span class="muted small">${esc(formatStock(r.remainingDmKg))} TM</span>` : ''}</td></tr>
      <tr class="total"><td>Reichweite</td><td class="num">${r.daysLeft === null ? '–' : `${n(r.daysLeft)} Tage`}</td></tr>
      ${r.emptyOn ? `<tr><td>Leer am</td><td class="num">${esc(formatDate(r.emptyOn))}</td></tr>` : ''}
    </tbody></table>
    <p class="muted small">${u.groups?.length > 1 ? 'Jede Gruppe hat ihren eigenen Zeitraum, zusammen ergeben sie den Verbrauch je Tag. ' : ''}Der Zeitraum beginnt mit der ersten Entnahme der letzten ${u.rangeDays} Tage und endet, wenn die letzte aufgebraucht ist: Eine Fütterung reicht für ihre Stunden, Zufütterung bis zum Ende ihres Tagesabschnitts, Ballen nach Bedarf bis zur nächsten Vorlage derselben Gruppen. Eine gerade laufende Vorlage nach Bedarf zählt noch nicht; der Zeitraum endet dann an ihrem Beginn. Sonst mindestens bis jetzt. Verwurf und Inventurdifferenzen zählen nicht als Verbrauch, ändern aber den Bestand. Gerechnet wird in TM; FM je Tag und Bestand stehen mit dem aktuellen TS-Gehalt.</p>` : `
    <h3>Rechnung</h3>
    ${r.consumption ? `<p>${r.consumption.basis === 'levels' ? `Aus den Ständen von ${esc(when(r.consumption.from ?? ''))} bis ${esc(when(r.consumption.to ?? ''))}` : 'Aus der Startschätzung'}: ${esc(formatStock(r.consumption.restPerDayFmKg))} je Tag ohne Futteraufnahme, dazu ${esc(formatStock(r.consumption.fedPerDayFmKg))} je Tag gefüttert (Mischwagen, Futter vorlegen, Zufütterung).</p>` : ''}
    <p>${r.consumption ? '' : r.transition ? `Rationsübergang: heute ${esc(formatStock(r.perDayFmKg))} je Tag, ab ${esc(formatDate(r.transition.fullFrom))} ${esc(formatStock(r.transition.afterPerDayFmKg))} je Tag. Tag für Tag mit der geplanten Mischung gerechnet, nicht mit dem Verbrauch der letzten Tage.` : r.rationChange ? `Die Ration hat sich in den letzten Tagen geändert. Bis dahin steckt im Verbrauch noch die alte Menge, deshalb rechnet die App mit der neuen Ration: ${esc(formatStock(r.perDayFmKg))} je Tag${info.plannedText ? ` (${esc(info.plannedText)})` : ''}. Ab ${esc(formatDate(r.rationChange.until))} zählt wieder der tatsächliche Verbrauch.` : r.basis === 'plan' ? `In den letzten Tagen nichts verbraucht. Gerechnet mit der Ration: ${esc(formatStock(r.perDayFmKg))} je Tag${info.plannedText ? ` (${esc(info.plannedText)})` : ''}.` : 'Kein Verbrauch und keine Menge aus einer Ration bekannt.'}</p>
    ${r.transition && !r.noStock ? `<p>${r.daysLeft === null ? `Bestand ${esc(formatStock(r.remainingFmKg))}. Reicht über den Übergang, danach wird es nicht mehr gefüttert.` : `Bestand ${esc(formatStock(r.remainingFmKg))} reicht <strong>${n(r.daysLeft)} Tage</strong>, leer am ${esc(formatDate(r.emptyOn ?? ''))}.`}</p>` : r.daysLeft !== null ? `<p>${esc(formatStock(r.remainingFmKg))} ÷ ${esc(formatStock(r.perDayFmKg))} je Tag = <strong>${n(r.daysLeft)} Tage</strong>${r.emptyOn ? `, leer am ${esc(formatDate(r.emptyOn))}` : ''}.</p>` : ''}`;
  return `<section class="card">
    <h2>${esc(info.name)}</h2>
    ${rangeResult(r)}
    ${rows ? `<h3>Entnahmen der letzten Tage</h3><div class="usage-list">${rows}</div>` : ''}
    ${refillList(info.refills ?? [])}
    ${r.noStock ? `<div class="message reminder"><span>Kein Bestand eingetragen. Mit einer Charge im Lager rechnet die App die Reichweite.</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(r.feedId)}">Einlagern</button></div>` : ''}
    ${calc}
  </section>${info.calendar ? renderCalendarCard(info.calendar) : ''}${r.noStock ? '' : renderSimulation(r, info.sim, info.simResult ?? '')}`;
}

/** Verbrauch je Gruppe: Menge und Tage, daraus je Tag @param {{name:string, totalFmKg:number, days:number}[]} groups */
const groupUseRows = (groups) => groups.map((g) => `<tr><td>${esc(g.name || 'Übrige')}<br><span class="muted small">${esc(formatStock(g.totalFmKg))} in ${n(g.days)} ${n(g.days) === '1' ? 'Tag' : 'Tagen'}</span></td><td class="num">${esc(formatStock(g.totalFmKg / g.days))}/Tag</td></tr>`).join('');

/** Zusammengefasste Reichweite (austauschbare Futtermittel) @param {any} r @param {any} info */
function renderGroupDetail(r, info) {
  const rows = info.members.map((/** @type {{name:string, r:any}} */ m) => `<tr><td>${esc(m.name)}<br><span class="muted small">${m.r.noStock ? 'kein Bestand eingetragen' : m.r.alone ? `reicht allein ${n(m.r.daysLeft)} Tage` : `${esc(formatStock(m.r.perDayFmKg))}/Tag`}</span></td>
    <td class="num">${esc(formatStock(m.r.remainingFmKg))}<br><button class="link small" data-action="range-detail" data-feed="${esc(m.r.feedId)}">Rechnung ›</button></td></tr>`).join('');
  const use = r.groupUse?.length ? `<h3>Verbrauch je Gruppe</h3>
    <table class="summary compact"><tbody>${groupUseRows(r.groupUse)}</tbody></table>
    <p class="muted small">Aus den Vorlagen der letzten 7 Tage, je Gruppe über alle diese Futtermittel. Ein Ballen, der noch liegt, zählt erst mit der nächsten Vorlage der Gruppe.</p>
    <h3>Bestand</h3>` : '';
  return `<section class="card">
    <h2>${esc(info.name)}</h2>
    <p class="muted small">Austauschbare Futtermittel: Bestand und Verbrauch zusammen.</p>
    ${rangeResult(r)}
    ${use}
    <table class="summary compact"><tbody>${rows}
      <tr class="total"><td>Zusammen<br><span class="muted small">${esc(formatStock(r.perDayFmKg))}/Tag</span></td><td class="num">${esc(formatStock(r.remainingFmKg))}</td></tr>
      <tr><td>Reichweite</td><td class="num">${r.daysLeft === null ? '–' : `${n(r.daysLeft)} Tage`}${r.emptyOn ? `<br><span class="muted small">leer am ${esc(formatDate(r.emptyOn))}</span>` : ''}</td></tr>
    </tbody></table>
  </section>${info.calendar ? renderCalendarCard(info.calendar) : ''}${r.noStock ? '' : renderSimulation(r, info.sim, info.simResult ?? '')}`;
}

/** Ballengewicht für die Anzeige in Ballen @param {any} r */
export const kgPerBaleOf = (r) => (r.bales?.perDay > 0 ? r.perDayFmKg / r.bales.perDay : r.bales?.remainingCount > 0 ? r.remainingFmKg / r.bales.remainingCount : null);

/** kg je Tag, bei Ballen zusätzlich in Ballen @param {number} kg @param {number|null} perBale */
const perDayText = (kg, perBale) => {
  const base = `${formatStock(kg)}/Tag`;
  if (!perBale || !(kg > 0)) return base;
  const b = kg / perBale;
  return `${base} (${b >= 1 ? `≈ ${n(b)} Ballen/Tag` : `≈ 1 Ballen alle ${n(1 / b)} Tage`})`;
};
const signed = (/** @type {number} */ x, /** @type {string} */ text) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${text}`;

/**
 * Ergebnis der Simulation (wird beim Schieben ohne Neuzeichnen ersetzt)
 * @param {{mode:'change'|'date'}} sim @param {any} res simulateRange oder requiredUse @param {any} r @param {string} [date]
 */
export function renderSimResult(sim, res, r, date) {
  const perBale = kgPerBaleOf(r);
  if (sim.mode === 'change') {
    return `<table class="summary"><tbody>
      <tr><td>Verbrauch</td><td class="num">${esc(perDayText(res.perDayFmKg, perBale))}<br><span class="muted small">${esc(signed(res.changeKg, formatStock(Math.abs(res.changeKg))))}/Tag${res.changePercent === null ? '' : ` · ${esc(signed(res.changePercent, `${n(Math.abs(res.changePercent))} %`))}`}</span></td></tr>
      <tr class="total"><td>Reichweite</td><td class="num">${res.daysLeft === null ? 'unbegrenzt' : `${n(res.daysLeft)} Tage`}${res.emptyOn ? `<br><span class="muted small">leer am ${esc(formatDate(res.emptyOn))}</span>` : ''}</td></tr>
      ${res.daysLeft !== null && r.daysLeft !== null ? `<tr><td>gegenüber jetzt</td><td class="num">${esc(signed(res.daysLeft - r.daysLeft, `${n(Math.abs(res.daysLeft - r.daysLeft))} Tage`))}</td></tr>` : ''}
    </tbody></table>`;
  }
  if (!date) return '<p class="muted small">Datum wählen.</p>';
  if (!res) return '<p class="message error">Das Datum muss nach heute liegen (bei einer künftigen Ration nach ihrem Start).</p>';
  // Rundungsrauschen nicht als Fehlmenge zeigen
  const missing = res.restAtCurrentFmKg < -1e-6;
  const rest = Math.abs(res.restAtCurrentFmKg);
  const restBales = perBale && rest > 1e-6 ? `<br><span class="muted small">≈ ${n(rest / perBale)} Ballen</span>` : '';
  return `<table class="summary"><tbody>
    <tr><td>Zeitraum</td><td class="num">${n(res.days)} Tage</td></tr>
    <tr class="total"><td>Verbrauch höchstens</td><td class="num">${esc(perDayText(res.perDayFmKg, perBale))}</td></tr>
    <tr><td>Anpassung</td><td class="num">${esc(signed(res.changeKg, formatStock(Math.abs(res.changeKg))))}/Tag${res.changePercent === null ? '' : `<br><span class="muted small">${esc(signed(res.changePercent, `${n(Math.abs(res.changePercent))} %`))}</span>`}</td></tr>
    <tr><td>${missing ? 'Fehlt bei jetzigem Verbrauch' : `Übrig am ${esc(formatDate(date))} bei jetzigem Verbrauch`}</td><td class="num">${esc(formatStock(rest))}${restBales}</td></tr>
  </tbody></table>
  <p class="muted small">${res.changeKg < 0 ? 'So viel weniger muss je Tag verbraucht werden, damit es reicht.' : 'So viel mehr darf je Tag verbraucht werden, damit es bis dahin aufgebraucht ist.'}</p>`;
}

/** @param {any} r @param {{mode:'change'|'date', percent:number, kg:string, date:string}} sim @param {string} result */
function renderSimulation(r, sim, result) {
  if (!sim) return '';
  // Verbrauch ändert sich gerade jeden Tag: Ein fester Wert je Tag würde in die Irre führen
  if (r.transition) return `<section class="card"><h2>Simulation</h2><p class="muted small">Geht wieder nach dem Rationsübergang, ab ${esc(formatDate(r.transition.fullFrom))}.</p></section>`;
  const tabs = `<div class="segmented"><button data-action="sim-mode" data-value="change" class="${sim.mode === 'change' ? 'on' : ''}">Verbrauch ±</button><button data-action="sim-mode" data-value="date" class="${sim.mode === 'date' ? 'on' : ''}">Reichen bis</button></div>`;
  const inputs = sim.mode === 'change'
    ? `<label class="slider"><span class="slider-head"><span>Verbrauch ändern um</span><output id="sim-percent-out">${esc(signed(sim.percent, `${n(Math.abs(sim.percent))} %`))}</output></span>
        <input type="range" data-sim="percent" min="-50" max="50" step="1" value="${sim.percent}"></label>
      <label class="input"><span class="label">und/oder je Tag (kg, minus = weniger)</span>
        <span class="with-unit"><input data-sim="kg" type="text" inputmode="decimal" value="${esc(sim.kg)}" placeholder="0"> kg/Tag</span></label>`
    : `<label class="input"><span class="label">Soll reichen bis (leer am)</span><input data-sim="date" type="date" value="${esc(sim.date)}"></label>`;
  return `<section class="card form">
    <h2>Simulation</h2>
    ${r.perDayFmKg > 0 ? '' : '<p class="muted small">Ohne bisherigen Verbrauch rechnet „Verbrauch ±“ nur mit kg je Tag.</p>'}
    ${tabs}${inputs}
    <div id="sim-result">${result}</div>
    <p class="muted small">Nur zur Planung, ändert nichts an Rationen oder Lager. Grundlage: ${r.basis === 'actual' ? 'tatsächlicher Verbrauch der letzten Tage' : 'Plan aus der Ration'}.</p>
  </section>`;
}
