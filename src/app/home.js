// Startseite: Historie der Fütterungen, Detailansicht und Datensicherung. Nur Darstellung.

import { pageActions } from './form.js';
import { renderPastureNote } from './pasture-view.js';
import { renderTransition } from './transition-view.js';
import { formatKg, formatPercent, devBadge, fmDevBadge, formatEuro, formatStock } from './format.js';
import { holdSentence, holdBasisText, holdGroupsText } from './hold-text.js';
import { dateLocale, tr } from './i18n.js';
import { renderMixIndex } from './mix-index-view.js';
import { feedingMixIndex, loadedFeeds, perAnimalDay, feedingGroupShares, mainGroupDmPerAnimalDay, mixDmFraction } from '../core/index.js';

/** Dauer einer Fütterung; bei Ballen nach Bedarf erst mit der nächsten Vorlage bekannt @param {any} p */
const hoursText = (p) => (p.hours === null ? tr('Dauer offen')
  // Trog früher leer: Fressstunden statt der geplanten Dauer
  : typeof p.plannedHours === 'number' && p.plannedHours - p.hours > 0.5 ? tr('{hours} h gefressen (von {planned} h)', { hours: Math.round(p.hours), planned: Math.round(p.plannedHours) }) : `${Math.round(p.hours)} h`);

/** Tierzahl der Hauptgruppe, auf die sich die TM je Tier bezieht; mitgefütterte Tiere extra @param {any} p */
const animalsText = (p) => {
  const co = (p.groups ?? []).filter((g) => g.groupId !== p.groupId && !g.reserve).reduce((s, g) => s + (g.animalCount ?? 0), 0);
  return `${tr('{count} Tiere', { count: p.animalCount })}${co > 0 ? ` + ${tr('{count} mitgefüttert', { count: co })}` : ''}`;
};

/** TM je Tier und Tag der Hauptgruppe; `unit` hängt die Einheit an @param {any} p @param {boolean} [unit] */
const dmPerAnimal = (p, unit = true) => {
  if (p.openEnded && p.hours === null) return tr('läuft noch');
  const x = mainGroupDmPerAnimalDay(p);
  return x === null ? '' : `${formatKg(x)}${unit ? ` ${tr('TM/Tier')}` : ''}`;
};

/** @param {unknown} text */
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const dateTime = (iso) =>
  new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const shortTime = (iso) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
const pct = (x) => (x === null || x === undefined ? '–' : formatPercent(x, true));
const signedKg = (kg) => `${kg > 0.005 ? '+' : ''}${formatKg(kg)}`;

/**
 * @param {ReturnType<typeof import('../core/events.js').feedingHistory>} history
 */
export function renderHistory(history, { limit = 500, title = tr('Letzte Fütterungen'), compact = false, link = false } = {}) {
  if (!history.length) {
    return `<section class="card"><h2>${title}</h2><p class="muted">${tr('Noch keine Fütterung gespeichert.')}</p></section>`;
  }
  const rows = history.slice(0, limit).map(({ event, voided, payload: p, occurredAt, corrections }) => {
    // Ballen: Angaben je Gruppe (troughs); sonst die der Hauptgruppe
    const rests = (p.troughs ?? (p.trough ? [p.trough] : [])).filter((/** @type {any} */ t) => t.fmKg > 0);
    const restText = (/** @type {string} */ kg, /** @type {string|undefined} */ action) => (action === undefined ? tr('Reste {kg}', { kg }) : action === 'leave' ? tr('Reste {kg} im Trog', { kg })
      : action === 'store' ? tr('Reste {kg} entnommen', { kg }) : action === 'transfer' ? tr('Reste {kg} weitergegeben', { kg }) : tr('Reste {kg} verworfen', { kg }));
    const trough = rests.length ? restText(formatKg(rests.reduce((/** @type {number} */ s, /** @type {any} */ t) => s + t.fmKg, 0)), rests.length === 1 ? rests[0].action ?? '' : undefined) : '';
    const empty = (p.troughs ?? (p.trough ? [p.trough] : [])).some((/** @type {any} */ t) => t.emptyAt) ? tr('Trog war leer') : '';
    // Startseite: nur die Marken, die den Eintrag selbst betreffen; Reste und Trog stehen im Detail
    const compactMarks = [event.payload.manual ? tr('nachgetragen') : '', corrections.length ? tr('korrigiert') : '', voided ? tr('storniert') : ''].filter(Boolean);
    const marks = [trough, empty, ...compactMarks].filter(Boolean);
    if (compact) {
      return `<button class="history-row ${voided ? 'voided' : ''}" data-action="open-feeding" data-id="${esc(event.id)}">
      <span class="h-main">${esc(p.rationName)}</span>
      <span class="h-num">${formatStock(p.totals.actualFmKg)}</span>
      <span class="h-sub">${esc(shortTime(occurredAt))} · ${tr('TM')} ${devBadge(p.totals.deviationDm)} · ${animalsText(p)} · ${hoursText(p)}${compactMarks.length ? ` · ${compactMarks.join(' · ')}` : ''}</span>
    </button>`;
    }
    // Feste Zeilenform: Ration | Menge, darunter Zeitpunkt und Tiere, dann Kennzahlen und Abweichung
    return `<button class="history-row ${voided ? 'voided' : ''}" data-action="open-feeding" data-id="${esc(event.id)}">
      <span class="h-main">${esc(p.rationName)}</span>
      <span class="h-num">${formatStock(p.totals.actualFmKg)}</span>
      <span class="h-sub">${esc(dateTime(occurredAt))} · ${animalsText(p)} · ${hoursText(p)}${marks.length ? ` · ${marks.join(' · ')}` : ''}</span>
      <span class="h-dev">${dmPerAnimal(p)}${p.totals.deviationFm === null && p.totals.deviationDm === null ? '' : ` · ${tr('FM')} ${fmDevBadge(p.totals.deviationFm, p.items)} · ${tr('TM')} ${devBadge(p.totals.deviationDm)}`}</span>
    </button>`;
  });
  const more = history.length > limit ? `<button class="link" data-action="tab" data-tab="history">${tr('Alle {count} Fütterungen anzeigen', { count: history.length })}</button>` : '';
  const head = link ? `<div class="mini-head"><h2>${title}</h2><button class="link small" data-action="open-history" data-mode="list">${tr('Verlauf ›')}</button></div>` : `<h2>${title}</h2>`;
  return `<section class="card">${head}<div class="history${compact ? ' compact' : ''}">${rows.join('')}</div>${link ? '' : more}</section>`;
}

/**
 * TS der Mischung: berechnet und gemessen
 * @param {{computed:number|null, measurements:{at:string, measured:number, diff:number|null, exceeds:boolean, method:string}[], limitPp:number}} m @param {string} feedingId @param {boolean} voided
 */
function renderMixDm(m, feedingId, voided) {
  const num = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(x * 100);
  const pp = (/** @type {number} */ d) => tr('{value} Prozentpunkte', { value: `${d > 0 ? '+' : d < 0 ? '−' : '±'}${num(Math.abs(d))}` });
  const rows = m.measurements.map((x) => `<div class="totals-row"><span class="label">${tr('gemessen')}</span><span class="num">${formatPercent(x.measured)}</span><strong>${x.exceeds ? '<span class="sev sev-poor">⚠</span>' : ''}</strong>
      <span class="sub">${esc(dateTime(x.at))}${x.diff === null ? '' : ` · ${pp(x.diff)}${x.exceeds ? ` · ${tr('mehr als {value} Prozentpunkte daneben: Futtermittel messen', { value: num(m.limitPp) })}` : ''}`}</span></div>`).join('');
  return `<h3>${tr('TS der Mischung')}</h3>
    <div class="totals">
      <div class="totals-row"><span class="label">${tr('berechnet')}</span><span class="num">${m.computed === null ? '–' : formatPercent(m.computed)}</span><strong></strong><span class="sub">${tr('aus den TS-Gehalten der geladenen Futtermittel')}</span></div>
      ${rows}
    </div>
    ${voided ? '' : `<button class="secondary" data-action="new-dm" data-feeding="${esc(feedingId)}">${tr('TS der Mischung messen')}</button>`}`;
}

/**
 * Wie lange hält die laufende Ballen-Vorlage (Schätzung aus dem Verbrauch der letzten abgeschlossenen)
 * @param {NonNullable<ReturnType<typeof import('../core/bales.js').baleHoldEstimate>>} e @param {any} p payload der Vorlage
 */
function renderHoldEstimate(e, p) {
  const byGroup = holdGroupsText(e, (id) => (p.groups ?? []).find((/** @type {any} */ g) => g.groupId === id)?.groupName ?? id);
  return `<h3>${tr('Wie lange hält die Vorlage?')}</h3>
    <p><strong>${esc(holdSentence(e))}</strong>${byGroup ? `<br>${esc(byGroup)}` : ''}<br><span class="muted small">${tr('Geschätzt aus {basis}; hier {kg} TM für {count} Tiere.', { basis: esc(holdBasisText(e, formatKg)), kg: esc(formatKg(e.availableDmKg)), count: e.animals })}</span></p>`;
}

/**
 * Futterkosten einer Fütterung: gesamt und je Tier (und Tag, wenn die Dauer bekannt ist) der Hauptgruppe.
 * @param {import('../core/costs.js').FeedingCost} cost @param {any} p @param {ReturnType<typeof feedingGroupShares>} shares
 */
function renderFeedingCost(cost, p, shares) {
  const main = shares.find((g) => g.groupId === p.groupId) ?? shares[0];
  const mainEur = main ? cost.byGroup[main.groupId] ?? 0 : 0;
  const perDay = main ? perAnimalDay(mainEur, { animalCount: main.animalCount, hours: main.hours }) : null;
  const perAnimal = main?.animalCount ? mainEur / main.animalCount : null;
  // Futter ganz ohne Preis: kein Betrag statt 0,00 €
  const none = !(cost.eur > 0) && cost.unpricedFmKg > 0.5;
  const notes = [
    cost.provisional ? tr('vorläufiger Preis') : '',
    cost.estimatedFmKg > 0.5 ? tr('{kg} mit geschätztem Preis', { kg: formatKg(cost.estimatedFmKg) }) : '',
    cost.unpricedFmKg > 0.5 ? tr('{kg} ohne Preis', { kg: formatKg(cost.unpricedFmKg) }) : '',
  ].filter(Boolean);
  const amount = (/** @type {number} */ eur) => (!none && cost.unpricedFmKg > 0.5 ? tr('ab {amount}', { amount: formatEuro(eur) }) : formatEuro(eur));
  const who = shares.length > 1 && main ? `${main.groupName}: ` : '';
  const each = none ? '' : perDay !== null ? who + tr('{amount} je Tier und Tag', { amount: amount(perDay) }) : perAnimal !== null ? who + tr('{amount} je Tier', { amount: amount(perAnimal) }) : '';
  return `<div class="totals"><div class="totals-row"><span class="label">${tr('Futterkosten')}</span><span class="num">${none ? '–' : amount(cost.eur)}</span><strong></strong>
    <span class="sub">${[each, ...notes].filter(Boolean).map(esc).join(' · ')}</span></div></div>`;
}

/**
 * @param {ReturnType<typeof import('../core/events.js').feedingHistory>[number]} entry
 * @param {{categoryNames?: Record<string, string>, showOriginal?: boolean, canCorrect?: boolean, device?: string, mixDm?: any, holdEstimate?: any, cost?: import('../core/costs.js').FeedingCost|null}} [ui]
 */
export function renderFeedingDetail(entry, ui = {}) {
  const { event, voided, corrections } = entry;
  const showOriginal = !!ui.showOriginal && corrections.length > 0;
  const p = showOriginal ? event.payload : entry.payload;
  const occurredAt = showOriginal ? event.occurredAt : entry.occurredAt;
  const last = corrections.at(-1);
  // Freie Kategorie: ihr Name und was tatsächlich geladen wurde
  const free = (i) => i.basis === 'dm' && !p.feeds[i.feedId];
  const name = (i) => p.feeds[i.feedId]?.name ?? (free(i) ? (ui.categoryNames?.[i.itemId] ? tr('{name} (frei)', { name: ui.categoryNames[i.itemId] }) : tr('Freie Kategorie')) : i.itemId);
  const loaded = (i) => (free(i) ? loadedFeeds(p, i.itemId).map((x) => `${p.feeds[x.feedId]?.name ?? '?'} ${formatKg(x.fmKg)}`).join(', ') : '');
  const rows = p.items
    .map((i) => `<tr><td>${esc(name(i))}${loaded(i) ? `<br><span class="small">${esc(loaded(i))}</span>` : ''}<br><span class="muted small">${tr('Soll {kg}', { kg: i.basis === 'dm' ? tr('{kg} TM', { kg: formatKg(i.targetDmKg) }) : formatKg(i.targetFmKg) })}</span></td>
      <td class="num">${formatKg(i.actualFmKg)}</td>
      <td class="num">${i.basis === 'dm' ? tr('{kg} TM', { kg: signedKg(i.deviationDmKg) }) : signedKg(i.deviationFmKg)}<br>${devBadge(i.deviation)}</td></tr>`)
    .join('');
  const t = p.totals;
  // Art der Erfassung richtet sich nach dem Original (eine Korrektur ist immer Ist je Schritt)
  const shovels = event.payload.steps.reduce((n, s) => n + (s.readings?.length ?? 0), 0);
  const shares = feedingGroupShares(p);
  const dmFraction = t.actualFmKg > 0 ? t.actualDmKg / t.actualFmKg : 0;
  // Futterkosten nur in der gültigen Fassung (Preise der Chargen, aktueller Stand)
  const cost = !showOriginal && !voided && ui.cost && (ui.cost.eur > 0 || ui.cost.unpricedFmKg > 0) ? ui.cost : null;
  const groupRows = shares.length > 1 || p.unloads?.length ? shares.map((g) => {
    const plan = (p.groups ?? []).find((x) => x.groupId === g.groupId);
    const dm = perAnimalDay(g.fmKg * dmFraction, { animalCount: g.animalCount, hours: g.hours });
    return `<tr><td>${esc(g.groupName)}<br><span class="muted small">${tr('{count} Tiere', { count: g.animalCount })}${plan?.targetFmKg ? ` · ${tr('Soll {kg}', { kg: formatKg(plan.targetFmKg) })}` : ''}</span></td><td class="num">${formatKg(g.fmKg)}</td><td class="num">${dm === null ? '–' : formatKg(dm)}</td>${cost ? `<td class="num">${formatEuro(cost.byGroup[g.groupId] ?? 0)}</td>` : ''}</tr>`;
  }).join('') : '';
  const groupsHtml = groupRows ? `<h3>${tr('Gruppen')}</h3><table class="summary"><thead><tr><th>${tr('Gruppe')}</th><th class="num">${tr('FM')}</th><th class="num">${tr('TM/Tier')}</th>${cost ? `<th class="num">${tr('Kosten')}</th>` : ''}</tr></thead><tbody>${groupRows}</tbody></table>
    ${p.unloads?.length ? `<p class="muted small">${tr('{count} Entlade-Eingaben', { count: p.unloads.length })}${p.wagonRemainderFmKg > 0.5 ? ` · ${tr('{kg} blieben im Wagen', { kg: formatKg(p.wagonRemainderFmKg) })}` : ''}</p>` : `<p class="muted small">${tr('Ohne erfasstes Entladen nach dem Soll der Gruppen verteilt.')}</p>`}` : '';
  return `
    <section class="card">
      <h2>${esc(p.rationName)}</h2>
      <p class="muted">${esc(dateTime(occurredAt))} · ${tr('{count} Tiere', { count: p.animalCount })} · ${hoursText(p)} · ${tr('{percent} Restfutter', { percent: formatPercent(p.refusalAllowance) })} · ${event.payload.manual ? tr('nachgetragen') : tr('{count} Eingaben', { count: shovels })}${ui.device ? ` · ${tr('erfasst auf {device}', { device: esc(ui.device) })}` : ''}</p>
      ${renderTransition(p.transition)}
      ${renderPastureNote(p.pasture)}
      ${voided ? `<p class="message">${tr('Storniert am {date}', { date: esc(dateTime(voided.occurredAt)) })}${voided.payload.reason ? `: ${esc(voided.payload.reason)}` : ''}</p>` : ''}
      ${last ? `<div class="message ${showOriginal ? '' : 'ok'}">${showOriginal ? `<strong>${tr('Original')}</strong>, ${tr('so wie es ursprünglich gespeichert wurde.')}` : `${tr('Korrigiert am {date}', { date: esc(dateTime(last.recordedAt)) })}${last.payload.reason ? `: ${esc(last.payload.reason)}` : ''}${corrections.length > 1 ? ` (${tr('{count} Korrekturen', { count: corrections.length })})` : ''}`}
        <button class="link" data-action="toggle-original">${showOriginal ? tr('Gültige Fassung zeigen') : tr('Original anzeigen')}</button></div>` : ''}
      <table class="summary">
        <thead><tr><th>${tr('Futtermittel')}</th><th class="num">${tr('Ist FM')}</th><th class="num">${tr('Abweichung')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${!event.payload.manual && p.items.some((i) => i.basis !== 'dm' && Math.abs(i.deviation ?? 0) >= 0.0005) ? `<p class="muted small">${tr('Prozent genau gerechnet, ohne Waagenrundung.')}</p>` : ''}
      <div class="hero"><span class="label">${tr('TM je Tier und Tag')}</span><strong>${esc(dmPerAnimal(p, false) || '–')}</strong>
        <span class="muted small">${shares.length > 1 ? `${esc(shares.find((g) => g.groupId === p.groupId)?.groupName ?? '')} · ` : ''}${tr('Soll {kg}', { kg: esc(formatKg(perAnimalDay(t.targetDmKg * ((p.groups?.[0]?.targetFmKg ?? t.targetFmKg) / (t.targetFmKg || 1)), p) ?? 0)) })} · ${tr('vorgelegt, mit Restfutter-Zuschlag')}</span></div>
      <div class="totals">
        <div class="totals-row"><span class="label">${tr('Gesamt FM')}</span><span class="num">${formatKg(t.actualFmKg)}</span><strong>${fmDevBadge(t.deviationFm, p.items)}</strong>
          <span class="sub">${tr('Soll {kg}', { kg: formatKg(t.targetFmKg) })} · ${signedKg(t.deviationFmKg)}</span></div>
        <div class="totals-row"><span class="label">${tr('Gesamt TM')}</span><span class="num">${formatKg(t.actualDmKg)}</span><strong>${devBadge(t.deviationDm)}</strong>
          <span class="sub">${tr('Soll {kg}', { kg: formatKg(t.targetDmKg) })} · ${signedKg(t.deviationDmKg)}</span></div>
      </div>
      ${renderMixIndex(feedingMixIndex(p), (id) => { const i = p.items.find((/** @type {any} */ x) => x.itemId === id); return i ? name(i) : id; })}
      ${cost ? renderFeedingCost(cost, p, shares) : ''}
      ${ui.holdEstimate && !voided ? renderHoldEstimate(ui.holdEstimate, p) : ''}
      ${ui.mixDm ? renderMixDm(ui.mixDm, event.id, !!voided) : ''}
      ${p.carriedOver?.length ? `<p class="muted small">${tr('Dazu {list}.', { list: p.carriedOver.map((/** @type {any} */ c) => tr('{kg} Rest aus dem Wagen ({name})', { kg: formatKg(c.fmKg), name: esc(c.rationName ?? tr('Mischung')) })).join(', ') })}</p>` : ''}
      ${groupsHtml}
      ${voided ? '' : pageActions({ main: ui.canCorrect ? [{ label: tr('Korrigieren'), action: 'correct-feeding', data: { id: event.id } }] : [],
        more: [{ label: tr('Fütterung stornieren'), action: 'void-feeding', data: { id: event.id }, danger: true }] })}
    </section>`;
}
