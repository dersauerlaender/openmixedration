// Rechnung zur Reichweite eines Futtermittels: Entnahmen der letzten Tage, Zeitraum, Verbrauch je Tag, Reichweite

import { dateLocale, tr } from './i18n.js';
import { esc } from './home.js';
import { formatStock, formatDate } from './format.js';
import { renderCalendarCard } from './calendar-view.js';

const when = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const n = (/** @type {number} */ x, d = 1) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d }).format(x);
/** @param {string} kind */
const kindName = (kind) => (kind === 'bales' ? tr('Ballen vorgelegt') : kind === 'feeding' ? tr('Fütterung') : '');

const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const clock = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Zufütterung: eine Zeile je Tag; Uhrzeiten nur, wenn es kein ganzer Tag ist (z. B. heute) @param {any} w */
function supplementRow(w) {
  const time = [clock(w.at) === '00:00' ? '' : tr('ab {time}', { time: clock(w.at) }), clock(w.until) === '00:00' ? '' : tr('bis {time}', { time: clock(w.until) })].filter(Boolean).join(' ');
  const sub = [w.label, time].filter(Boolean).join(' · ');
  return `<div class="mini-row usage-row">
      <span class="row-main"><span class="row-name">${esc(day(w.at))} · ${tr('Zufütterung')}</span>
        <span class="row-sub">${esc([w.source === 'actual' ? tr('Ist') : tr('geschätzt'), sub].filter(Boolean).join(' · '))}</span></span>
      <span class="num">${esc(formatStock(w.fmKg))}</span></div>`;
}

/** Letzte Füllungen, neueste zuerst; ein Tipp öffnet die Charge @param {{batchId:string, at:string, fmKg:number, count?:number, storage:string}[]} refills */
function refillList(refills) {
  if (!refills.length) return '';
  return `<h3>${tr('Letzte Füllungen')}</h3><div class="usage-list">${refills.map((x) => `<button class="mini-row usage-row" data-action="open-batch" data-id="${esc(x.batchId)}">
      <span class="row-main"><span class="row-name">${esc(formatDate(x.at))}${x.count ? ` · ${tr('{count} Ballen', { count: x.count })}` : ''}</span>
        ${x.storage ? `<span class="row-sub">${esc(x.storage)}</span>` : ''}</span>
      <span class="num">${esc(formatStock(x.fmKg))} ›</span></button>`).join('')}</div>`;
}

/** Ergebnis zuerst: Tage, Leer-Datum, darunter Verbrauch und Bestand. Die Rechnung dazu steht weiter unten @param {any} r */
function rangeResult(r) {
  if (r.noStock || (r.daysLeft === null && r.transition)) return '';
  const days = r.daysLeft === null ? tr('Kein Verbrauch') : r.daysLeft < 1 ? tr('unter 1 Tag') : (Math.floor(r.daysLeft) === 1 ? tr('1 Tag') : tr('{count} Tage', { count: Math.floor(r.daysLeft) }));
  const bales = r.bales?.remainingCount > 0 ? ` · ${tr('{count} Ballen', { count: n(r.bales.remainingCount) })}` : '';
  return `<div class="hero range-result"><strong>${days}</strong>${r.emptyOn ? `<span>${tr('leer am {date}', { date: esc(formatDate(r.emptyOn)) })}</span>` : ''}
    <span class="muted small">${r.perDayFmKg > 0 ? `${r.basis === 'plan' ? tr('{amount} je Tag laut Ration', { amount: esc(formatStock(r.perDayFmKg)) }) : tr('{amount} je Tag', { amount: esc(formatStock(r.perDayFmKg)) })} · ` : ''}${tr('Bestand {amount}', { amount: esc(formatStock(r.remainingFmKg)) })}${bales}</span></div>`;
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
      <span class="row-main"><span class="row-name">${esc(when(w.at))} · ${esc(kindName(w.kind))}</span>
        ${w.label ? `<span class="row-sub">${esc(w.label)}</span>` : ''}
        <span class="row-sub">${w.until ? tr('bis {value}', { value: esc(when(w.until)) }) : skipsRunning ? tr('läuft noch, zählt erst ab der nächsten Vorlage') : tr('läuft noch')}</span></span>
      <span class="num">${esc(formatStock(w.fmKg))}</span></div>`)).join('');
  const calc = alone && r.noStock ? '' : alone ? `
    <h3>${tr('Rechnung')}</h3>
    <table class="summary"><tbody>
      <tr><td>${tr('Verbrauch aller Gruppen je Tag')}</td><td class="num">${esc(formatStock(r.perDayFmKg))}<br><span class="muted small">${tr('{amount} TM', { amount: esc(formatStock(r.perDayDmKg)) })}</span></td></tr>
      <tr><td>${tr('Bestand jetzt')}</td><td class="num">${esc(formatStock(r.remainingFmKg))}<br><span class="muted small">${tr('{amount} TM', { amount: esc(formatStock(r.remainingDmKg)) })}</span></td></tr>
      <tr class="total"><td>${tr('Reicht allein')}</td><td class="num">${tr('{count} Tage', { count: n(r.daysLeft ?? 0) })}</td></tr>
      ${r.emptyOn ? `<tr><td>${tr('Leer am')}</td><td class="num">${esc(formatDate(r.emptyOn))}</td></tr>` : ''}
    </tbody></table>
    <p class="muted small">${tr('So lange reicht dieses Futtermittel, wenn ab jetzt alle Gruppen nur davon bekommen. Der Verbrauch kommt aus der gemeinsamen Rechnung der austauschbaren Futtermittel, umgerechnet über die TM.')}</p>` : r.basis === 'actual' && u ? `
    <h3>${tr('Rechnung')}</h3>
    <table class="summary"><tbody>
      ${u.groups?.length > 1 ? groupUseRows(u.groups) : `<tr><td>${tr('Verbraucht im Zeitraum')}</td><td class="num">${esc(formatStock(u.totalFmKg))}${u.totalDmKg ? `<br><span class="muted small">${tr('{amount} TM', { amount: esc(formatStock(u.totalDmKg)) })}</span>` : ''}</td></tr>
      <tr><td>${tr('Zeitraum')}<br><span class="muted small">${tr('{from} bis {to}', { from: esc(when(u.from)), to: esc(when(u.to)) })}</span></td><td class="num">${n(u.days, 2) === '1' ? tr('1 Tag') : tr('{count} Tage', { count: n(u.days, 2) })}</td></tr>`}
      <tr class="total"><td>${tr('Verbrauch je Tag')}</td><td class="num">${esc(formatStock(r.perDayFmKg))}${r.perDayDmKg ? `<br><span class="muted small">${tr('{amount} TM', { amount: esc(formatStock(r.perDayDmKg)) })}</span>` : ''}</td></tr>
      <tr><td>${tr('Bestand jetzt')}</td><td class="num">${esc(formatStock(r.remainingFmKg))}${r.remainingDmKg ? `<br><span class="muted small">${tr('{amount} TM', { amount: esc(formatStock(r.remainingDmKg)) })}</span>` : ''}</td></tr>
      <tr class="total"><td>${tr('Reichweite')}</td><td class="num">${r.daysLeft === null ? '–' : tr('{count} Tage', { count: n(r.daysLeft) })}</td></tr>
      ${r.emptyOn ? `<tr><td>${tr('Leer am')}</td><td class="num">${esc(formatDate(r.emptyOn))}</td></tr>` : ''}
    </tbody></table>
    <p class="muted small">${u.groups?.length > 1 ? `${tr('Jede Gruppe hat ihren eigenen Zeitraum, zusammen ergeben sie den Verbrauch je Tag.')} ` : ''}${tr('Der Zeitraum beginnt mit der ersten Entnahme der letzten {count} Tage und endet, wenn die letzte aufgebraucht ist: Eine Fütterung reicht für ihre Stunden, Zufütterung bis zum Ende ihres Tagesabschnitts, Ballen nach Bedarf bis zur nächsten Vorlage derselben Gruppen. Eine gerade laufende Vorlage nach Bedarf zählt noch nicht; der Zeitraum endet dann an ihrem Beginn. Sonst mindestens bis jetzt. Verwurf und Inventurdifferenzen zählen nicht als Verbrauch, ändern aber den Bestand. Gerechnet wird in TM; FM je Tag und Bestand stehen mit dem aktuellen TS-Gehalt.', { count: u.rangeDays })}</p>` : `
    <h3>${tr('Rechnung')}</h3>
    ${r.consumption ? `<p>${r.consumption.basis === 'levels' ? tr('Aus den Ständen von {from} bis {to}', { from: esc(when(r.consumption.from ?? '')), to: esc(when(r.consumption.to ?? '')) }) : tr('Aus der Startschätzung')}: ${tr('{amount} je Tag ohne Futteraufnahme, dazu {fed} je Tag gefüttert (Mischwagen, Futter vorlegen, Zufütterung).', { amount: esc(formatStock(r.consumption.restPerDayFmKg)), fed: esc(formatStock(r.consumption.fedPerDayFmKg)) })}</p>` : ''}
    <p>${r.consumption ? '' : r.transition ? tr('Rationsübergang: heute {amount} je Tag, ab {date} {amount2} je Tag. Tag für Tag mit der geplanten Mischung gerechnet, nicht mit dem Verbrauch der letzten Tage.', { amount: esc(formatStock(r.perDayFmKg)), date: esc(formatDate(r.transition.fullFrom)), amount2: esc(formatStock(r.transition.afterPerDayFmKg)) }) : r.rationChange ? `${tr('Die Ration hat sich in den letzten Tagen geändert. Bis dahin steckt im Verbrauch noch die alte Menge, deshalb rechnet die App mit der neuen Ration: {amount} je Tag{value}. Ab {date} zählt wieder der tatsächliche Verbrauch.', { amount: esc(formatStock(r.perDayFmKg)), value: info.plannedText ? ` (${esc(info.plannedText)})` : '', date: esc(formatDate(r.rationChange.until)) })}` : r.basis === 'plan' ? `${tr('In den letzten Tagen nichts verbraucht. Gerechnet mit der Ration: {amount} je Tag{value}.', { amount: esc(formatStock(r.perDayFmKg)), value: info.plannedText ? ` (${esc(info.plannedText)})` : '' })}` : tr('Kein Verbrauch und keine Menge aus einer Ration bekannt.')}</p>
    ${r.transition && !r.noStock ? `<p>${r.daysLeft === null ? tr('Bestand {amount}. Reicht über den Übergang, danach wird es nicht mehr gefüttert.', { amount: esc(formatStock(r.remainingFmKg)) }) : `${tr('Bestand {amount} reicht', { amount: esc(formatStock(r.remainingFmKg)) })} <strong>${tr('{count} Tage', { count: n(r.daysLeft) })}</strong>, ${tr('leer am {date}', { date: esc(formatDate(r.emptyOn ?? '')) })}.`}</p>` : r.daysLeft !== null ? `<p>${tr('{amount} ÷ {amount2} je Tag =', { amount: esc(formatStock(r.remainingFmKg)), amount2: esc(formatStock(r.perDayFmKg)) })} <strong>${tr('{count} Tage', { count: n(r.daysLeft) })}</strong>${r.emptyOn ? `, ${tr('leer am {date}', { date: esc(formatDate(r.emptyOn)) })}` : ''}.</p>` : ''}`;
  return `<section class="card">
    <h2>${esc(info.name)}</h2>
    ${rangeResult(r)}
    ${rows ? `<h3>${tr('Entnahmen der letzten Tage')}</h3><div class="usage-list">${rows}</div>` : ''}
    ${refillList(info.refills ?? [])}
    ${r.noStock ? `<div class="message reminder"><span>${tr('Kein Bestand eingetragen. Mit einer Charge im Lager rechnet die App die Reichweite.')}</span>
      <button class="secondary" data-action="new-batch" data-feed="${esc(r.feedId)}">${tr('Einlagern')}</button></div>` : ''}
    ${calc}
  </section>${info.calendar ? renderCalendarCard(info.calendar) : ''}${r.noStock ? '' : renderSimulation(r, info.sim, info.simResult ?? '')}`;
}

/** Verbrauch je Gruppe: Menge und Tage, daraus je Tag @param {{name:string, totalFmKg:number, days:number}[]} groups */
const groupUseRows = (groups) => groups.map((g) => `<tr><td>${esc(g.name || tr('Übrige'))}<br><span class="muted small">${n(g.days) === '1' ? tr('{amount} in 1 Tag', { amount: esc(formatStock(g.totalFmKg)) }) : tr('{amount} in {count} Tagen', { amount: esc(formatStock(g.totalFmKg)), count: n(g.days) })}</span></td><td class="num">${tr('{amount}/Tag', { amount: esc(formatStock(g.totalFmKg / g.days)) })}</td></tr>`).join('');

/** Zusammengefasste Reichweite (austauschbare Futtermittel) @param {any} r @param {any} info */
function renderGroupDetail(r, info) {
  const rows = info.members.map((/** @type {{name:string, r:any}} */ m) => `<tr><td>${esc(m.name)}<br><span class="muted small">${m.r.noStock ? tr('kein Bestand eingetragen') : m.r.alone ? tr('reicht allein {count} Tage', { count: n(m.r.daysLeft) }) : tr('{amount}/Tag', { amount: esc(formatStock(m.r.perDayFmKg)) })}</span></td>
    <td class="num">${esc(formatStock(m.r.remainingFmKg))}<br><button class="link small" data-action="range-detail" data-feed="${esc(m.r.feedId)}">${tr('Rechnung ›')}</button></td></tr>`).join('');
  const use = r.groupUse?.length ? `<h3>${tr('Verbrauch je Gruppe')}</h3>
    <table class="summary compact"><tbody>${groupUseRows(r.groupUse)}</tbody></table>
    <p class="muted small">${tr('Aus den Vorlagen der letzten 7 Tage, je Gruppe über alle diese Futtermittel. Ein Ballen, der noch liegt, zählt erst mit der nächsten Vorlage der Gruppe.')}</p>
    <h3>${tr('Bestand')}</h3>` : '';
  return `<section class="card">
    <h2>${esc(info.name)}</h2>
    <p class="muted small">${tr('Austauschbare Futtermittel: Bestand und Verbrauch zusammen.')}</p>
    ${rangeResult(r)}
    ${use}
    <table class="summary compact"><tbody>${rows}
      <tr class="total"><td>${tr('Zusammen')}<br><span class="muted small">${tr('{amount}/Tag', { amount: esc(formatStock(r.perDayFmKg)) })}</span></td><td class="num">${esc(formatStock(r.remainingFmKg))}</td></tr>
      <tr><td>${tr('Reichweite')}</td><td class="num">${r.daysLeft === null ? '–' : tr('{count} Tage', { count: n(r.daysLeft) })}${r.emptyOn ? `<br><span class="muted small">${tr('leer am {date}', { date: esc(formatDate(r.emptyOn)) })}</span>` : ''}</td></tr>
    </tbody></table>
  </section>${info.calendar ? renderCalendarCard(info.calendar) : ''}${r.noStock ? '' : renderSimulation(r, info.sim, info.simResult ?? '')}`;
}

/** Ballengewicht für die Anzeige in Ballen @param {any} r */
export const kgPerBaleOf = (r) => (r.bales?.perDay > 0 ? r.perDayFmKg / r.bales.perDay : r.bales?.remainingCount > 0 ? r.remainingFmKg / r.bales.remainingCount : null);

/** kg je Tag, bei Ballen zusätzlich in Ballen @param {number} kg @param {number|null} perBale */
const perDayText = (kg, perBale) => {
  const base = tr('{amount}/Tag', { amount: formatStock(kg) });
  if (!perBale || !(kg > 0)) return base;
  const b = kg / perBale;
  return `${base} (${b >= 1 ? tr('≈ {count} Ballen/Tag', { count: n(b) }) : tr('≈ 1 Ballen alle {count} Tage', { count: n(1 / b) })})`;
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
      <tr><td>${tr('Verbrauch')}</td><td class="num">${esc(perDayText(res.perDayFmKg, perBale))}<br><span class="muted small">${tr('{amount}/Tag', { amount: esc(signed(res.changeKg, formatStock(Math.abs(res.changeKg)))) })}${res.changePercent === null ? '' : ` · ${esc(signed(res.changePercent, `${n(Math.abs(res.changePercent))} %`))}`}</span></td></tr>
      <tr class="total"><td>${tr('Reichweite')}</td><td class="num">${res.daysLeft === null ? tr('unbegrenzt') : tr('{count} Tage', { count: n(res.daysLeft) })}${res.emptyOn ? `<br><span class="muted small">${tr('leer am {date}', { date: esc(formatDate(res.emptyOn)) })}</span>` : ''}</td></tr>
      ${res.daysLeft !== null && r.daysLeft !== null ? `<tr><td>${tr('gegenüber jetzt')}</td><td class="num">${esc(signed(res.daysLeft - r.daysLeft, tr('{count} Tage', { count: n(Math.abs(res.daysLeft - r.daysLeft)) })))}</td></tr>` : ''}
    </tbody></table>`;
  }
  if (!date) return `<p class="muted small">${tr('Datum wählen.')}</p>`;
  if (!res) return `<p class="message error">${tr('Das Datum muss nach heute liegen (bei einer künftigen Ration nach ihrem Start).')}</p>`;
  // Rundungsrauschen nicht als Fehlmenge zeigen
  const missing = res.restAtCurrentFmKg < -1e-6;
  const rest = Math.abs(res.restAtCurrentFmKg);
  const restBales = perBale && rest > 1e-6 ? `<br><span class="muted small">${tr('≈ {count} Ballen', { count: n(rest / perBale) })}</span>` : '';
  return `<table class="summary"><tbody>
    <tr><td>${tr('Zeitraum')}</td><td class="num">${tr('{count} Tage', { count: n(res.days) })}</td></tr>
    <tr class="total"><td>${tr('Verbrauch höchstens')}</td><td class="num">${esc(perDayText(res.perDayFmKg, perBale))}</td></tr>
    <tr><td>${tr('Anpassung')}</td><td class="num">${tr('{amount}/Tag', { amount: esc(signed(res.changeKg, formatStock(Math.abs(res.changeKg)))) })}${res.changePercent === null ? '' : `<br><span class="muted small">${esc(signed(res.changePercent, `${n(Math.abs(res.changePercent))} %`))}</span>`}</td></tr>
    <tr><td>${missing ? tr('Fehlt bei jetzigem Verbrauch') : tr('Übrig am {date} bei jetzigem Verbrauch', { date: esc(formatDate(date)) })}</td><td class="num">${esc(formatStock(rest))}${restBales}</td></tr>
  </tbody></table>
  <p class="muted small">${res.changeKg < 0 ? tr('So viel weniger muss je Tag verbraucht werden, damit es reicht.') : tr('So viel mehr darf je Tag verbraucht werden, damit es bis dahin aufgebraucht ist.')}</p>`;
}

/** @param {any} r @param {{mode:'change'|'date', percent:number, kg:string, date:string}} sim @param {string} result */
function renderSimulation(r, sim, result) {
  if (!sim) return '';
  // Verbrauch ändert sich gerade jeden Tag: Ein fester Wert je Tag würde in die Irre führen
  if (r.transition) return `<section class="card"><h2>${tr('Simulation')}</h2><p class="muted small">${tr('Geht wieder nach dem Rationsübergang, ab {date}.', { date: esc(formatDate(r.transition.fullFrom)) })}</p></section>`;
  const tabs = `<div class="segmented"><button data-action="sim-mode" data-value="change" class="${sim.mode === 'change' ? 'on' : ''}">${tr('Verbrauch ±')}</button><button data-action="sim-mode" data-value="date" class="${sim.mode === 'date' ? 'on' : ''}">${tr('Reichen bis')}</button></div>`;
  const inputs = sim.mode === 'change'
    ? `<label class="slider"><span class="slider-head"><span>${tr('Verbrauch ändern um')}</span><output id="sim-percent-out">${esc(signed(sim.percent, `${n(Math.abs(sim.percent))} %`))}</output></span>
        <input type="range" data-sim="percent" min="-50" max="50" step="1" value="${sim.percent}"></label>
      <label class="input"><span class="label">${tr('und/oder je Tag (kg, minus = weniger)')}</span>
        <span class="with-unit"><input data-sim="kg" type="text" inputmode="decimal" value="${esc(sim.kg)}" placeholder="0"> ${tr('kg/Tag')}</span></label>`
    : `<label class="input"><span class="label">${tr('Soll reichen bis (leer am)')}</span><input data-sim="date" type="date" value="${esc(sim.date)}"></label>`;
  return `<section class="card form">
    <h2>${tr('Simulation')}</h2>
    ${r.perDayFmKg > 0 ? '' : `<p class="muted small">${tr('Ohne bisherigen Verbrauch rechnet „Verbrauch ±“ nur mit kg je Tag.')}</p>`}
    ${tabs}${inputs}
    <div id="sim-result">${result}</div>
    <p class="muted small">${tr('Nur zur Planung, ändert nichts an Rationen oder Lager.')} ${r.basis === 'actual' ? tr('Grundlage: tatsächlicher Verbrauch der letzten Tage.') : tr('Grundlage: Plan aus der Ration.')}</p>
  </section>`;
}
