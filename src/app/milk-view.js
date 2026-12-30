// Milch: Eintrag für einen Zeitraum und die letzten Einträge. Nur Darstellung; Verteilung und Prüfung im Kern.

import { actionBar, moreFields, pageActions } from './form.js';
import { esc } from './home.js';
import { dateLocale, tr, trMessage } from './i18n.js';
import { formatKg, formatDate } from './format.js';
import { FEED_SUM_COLUMN, MILK_SOURCES } from '../core/index.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Quelle einer Milchmenge in Worten @param {string} key */
export const milkSourceName = (key) => (key === 'tanker' ? tr('Milchwagen') : key === 'robot' ? tr('Roboter, geschätzt') : tr('andere Quelle'));
/** @param {string} month YYYY-MM */
export const monthLabel = (month) => new Intl.DateTimeFormat(dateLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
/** @param {number} ct */
export const formatCt = (ct) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(ct)} ct/kg`;

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
/** @param {{fatPercent:number, proteinPercent:number}} c */
export const formatContents = (c) => { const f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return tr('{fat} Fett, {protein} Eiweiß', { fat: `${f.format(c.fatPercent)}\u00a0%`, protein: `${f.format(c.proteinPercent)}\u00a0%` }); };
const problemList = (/** @type {string[]} */ problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : '');

/** @param {number} x Anteil */
const signedPercent = (x) => new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(x);

/** Hinweis auf der Startseite: Kuhzahl laut Roboter geändert @param {ReturnType<typeof import('../core/index.js').robotCowChange>} c */
export function renderCowHint(c) {
  if (!c) return '';
  return `<section class="message cow-hint">
    <strong>${tr('Laut Roboter {count} statt {before} melkende Kühe', { count: c.cows, before: c.before })}</strong> (${tr('seit {date}', { date: formatDate(c.since) })}).
    ${tr('In der App: {list}. Stimmt das noch?', { list: c.groups.map((g) => `${esc(g.name)} ${g.animalCount}`).join(', ') })}
    <div class="row">
      ${c.groups.map((g) => `<button class="secondary" data-action="edit-group" data-id="${esc(g.id)}">${c.groups.length > 1 ? tr('{name} ändern', { name: esc(g.name) }) : tr('Tierzahl ändern')}</button>`).join('')}
      <button class="secondary" data-action="confirm-cows">${tr('Passt so')}</button>
    </div></section>`;
}

const percent2 = (/** @type {number} */ x) => `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x)}\u00a0%`;
/** „A, B und C“ @param {string[]} list */
const listText = (list) => (list.length > 1 ? tr('{list} und {last}', { list: list.slice(0, -1).join(', '), last: list[list.length - 1] }) : list[0] ?? '');
/** @param {string[]} dates sortiert; „04.12.26–17.12.26“ */
const dateSpan = (dates) => (dates.length > 1 ? `${formatDate(dates[0])}–${formatDate(dates[dates.length - 1])}` : formatDate(dates[0]));

/**
 * Vorschau vor dem Einlesen der Roboter-Tabelle: Milch, Fett und Eiweiß, Kraftfutter.
 * @param {{fileName:string, table: ReturnType<typeof import('../core/index.js').parseRobotTable>, contents: ReturnType<typeof import('../core/index.js').parseMilkContents>, feedOfColumn: Record<string, string>, replaceManual?: boolean}} v
 * @param {ReturnType<typeof import('../core/index.js').planRobotImport>} plan
 * @param {ReturnType<typeof import('../core/index.js').planRobotFeed>} feedPlan
 * @param {ReturnType<typeof import('../core/index.js').planMilkContents>} contentPlan
 * @param {{id:string, name:string}[]} feeds Auswahl, Futtermittel an Stationen zuerst
 */
export function renderRobotImport(v, plan, feedPlan, contentPlan, feeds) {
  const sorted = (/** @type {{create:any[], replace:any[]}} */ p) => [...p.create.map((x) => ({ ...x, mark: '' })), ...p.replace.map((x) => ({ ...x, mark: ` (${tr('geändert')})` }))].sort((a, b) => (a.date < b.date ? 1 : -1));
  const rows = sorted(plan), feedRows = sorted(feedPlan), contentRows = sorted(contentPlan);
  const days = (/** @type {number} */ n) => (n === 1 ? tr('1 Tag') : tr('{count} Tage', { count: n }));
  const headline = (/** @type {any[]} */ list) => `<p><strong>${list.length ? tr('{days} zum Einlesen', { days: days(new Set(list.map((x) => x.date)).size) }) : tr('Nichts Neues in der Datei.')}</strong></p>`;
  const hints = (/** @type {string[]} */ list) => (list.some(Boolean) ? `<p class="muted small">${list.filter(Boolean).map(esc).join('<br>')}</p>` : '');
  const same = (/** @type {number} */ n) => (n ? tr('{days} schon eingelesen, unverändert.', { days: days(n) }) : '');
  const name = (/** @type {string} */ id) => feeds.find((f) => f.id === id)?.name ?? '';
  const several = new Set(feedRows.map((x) => x.payload.feedId)).size > 1;
  const ok = v.table.problems.length === 0;
  const m = feedPlan.manual;
  const kept = feedPlan.covered.filter((d) => !m.dates.includes(d));
  const manualHtml = () => (!m.dates.length ? (kept.length ? `<p class="muted small">${tr('Ersetzen lassen sich Handeinträge nur, wenn die Datei alle ihre Tage enthält.')}</p>` : '')
    : `<p class="small">${v.replaceManual ? tr('Diese Handeinträge werden beim Einlesen storniert und durch Roboterwerte ersetzt:') : tr('Du kannst Handeinträge durch die Roboterwerte ersetzen:')} ${tr('{days} ({span}), von Hand {hand}, laut Roboter {robot}. Der Bestand im Lager ändert sich um den Unterschied.', { days: days(m.dates.length), span: dateSpan(m.dates), hand: esc(formatKg(m.handKg)), robot: esc(formatKg(m.robotKg)) })}</p>
      <button class="secondary" data-action="robot-replace-manual">${v.replaceManual ? tr('Doch Handeinträge behalten') : tr('Durch Roboterwerte ersetzen')}</button>`);
  const kinds = [
    { name: tr('Milchmenge'), found: ok && v.table.days.length > 0, todo: rows },
    { name: tr('Inhaltsstoffe'), found: v.contents.days.length > 0, todo: contentRows },
    { name: tr('Kraftfutter'), found: ok && v.table.feedColumns.length > 0, todo: feedRows },
  ];
  const found = kinds.filter((k) => k.found), missing = kinds.filter((k) => !k.found);
  const news = found.filter((k) => k.todo.length).map((k) => `${k.name} ${days(new Set(k.todo.map((/** @type {any} */ x) => x.date)).size)}`);
  const summary = found.length ? `<p><strong>${tr('Einträge für {list} gefunden.', { list: listText(found.map((k) => k.name)) })}</strong></p>
      <p class="small">${news.length ? tr('Zum Einlesen: {list}.', { list: news.join(', ') }) : tr('Alles schon eingelesen, nichts Neues.')}</p>
      ${missing.length ? `<p class="message small">${tr('Nicht in der Datei gefunden: {list}.', { list: listText(missing.map((k) => k.name)) })}</p>` : ''}
      ${ok && v.table.feedColumns.length && !Object.values(v.feedOfColumn).some(Boolean) ? `<p class="message small">${tr('Kraftfutter wird erst übernommen, wenn du unten das Futtermittel wählst.')}</p>` : ''}` : '';
  return `
    <section class="card">
      <h2>${tr('Roboter-Tabelle einlesen')}</h2>
      ${summary}
      <p class="muted small">${esc(v.fileName)}</p>
      ${problemList(v.table.problems)}
      ${hints([
        plan.beforeFeeding || contentPlan.beforeFeeding ? tr('{days} vor der ersten Fütterung in der App ausgelassen.', { days: days(Math.max(plan.beforeFeeding, contentPlan.beforeFeeding)) }) : '',
        plan.incomplete || contentPlan.incomplete ? tr('Der heutige Tag ist noch unvollständig und wird ausgelassen.') : '',
        ...v.table.notes,
      ])}
    </section>
    ${ok && v.table.feedColumns.length ? `<section class="card">
      <h2>${tr('Kraftfutter')}</h2>
      <div class="form">${v.table.feedColumns.map((c) => `<label class="input"><span class="label">${tr('Spalte „{name}“ ist', { name: esc(c) })}</span>
        <select data-robot-feed="${esc(c)}"><option value="">${tr('nicht übernehmen')}</option>${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === v.feedOfColumn[c] ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>`).join('')}</div>
      ${v.table.feedColumns.some((c) => c.toLowerCase() === FEED_SUM_COLUMN) ? `<p class="muted small">${tr('Diese Spalte ist die Summe aller Futter am Roboter. Nur zuordnen, wenn dort ein einziges Futter läuft.')}</p>` : ''}
      ${Object.values(v.feedOfColumn).some(Boolean) ? headline(feedRows) : ''}
      ${hints([same(feedPlan.same), feedPlan.covered.length ? tr('{days} ({span}) schon von Hand eingetragen und ausgelassen.', { days: days(feedPlan.covered.length), span: dateSpan(feedPlan.covered) }) : ''])}
      ${manualHtml()}
      ${feedRows.length ? `<table class="summary compact"><thead><tr><th>${tr('Tag')}</th>${several ? `<th>${tr('Futter')}</th>` : ''}<th class="num">${tr('Verbrauch')}</th></tr></thead><tbody>
        ${feedRows.map((x) => `<tr><td>${esc(formatDate(x.date))}${x.mark}</td>${several ? `<td>${esc(name(x.payload.feedId))}</td>` : ''}<td class="num">${esc(formatKg(x.payload.fmKg))}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>` : ''}
    ${v.contents.days.length ? `<section class="card">
      <h2>${tr('Fett und Eiweiß')}</h2>
      ${headline(contentRows)}
      ${hints([same(contentPlan.same), v.contents.perCow ? tr('Diese Datei enthält für frühere Tage nur Kühe, die heute noch da sind. Genauer ist „Melken – Herde gesamt“.') : ''])}
      ${contentRows.length ? `<table class="summary compact"><thead><tr><th>${tr('Tag')}</th><th class="num">${tr('Fett')}</th><th class="num">${tr('Eiweiß')}</th></tr></thead><tbody>
        ${contentRows.map((x) => `<tr><td>${esc(formatDate(x.date))}${x.mark}</td><td class="num">${percent2(x.payload.fatPercent)}</td><td class="num">${percent2(x.payload.proteinPercent)}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>` : ''}
    ${ok && v.table.days.length ? `<section class="card">
      <h2>${tr('Milch')}</h2>
      ${headline(rows)}
      ${hints([same(plan.same)])}
      ${rows.length ? `<table class="summary compact"><thead><tr><th>${tr('Tag')}</th><th class="num">${tr('gesamt')}</th><th class="num">${tr('separiert')}</th><th class="num">${tr('Ablieferung')}</th></tr></thead><tbody>
        ${rows.map((x) => `<tr><td>${esc(formatDate(x.date))}${x.mark}</td><td class="num">${esc(formatKg(x.payload.robot.totalKg))}</td><td class="num">${esc(formatKg(x.payload.robot.separatedKg))}</td><td class="num">${esc(formatKg(x.payload.totalKg))}</td></tr>`).join('')}</tbody></table>` : ''}
    </section>` : ''}
    ${rows.length || feedRows.length || contentRows.length ? actionBar({ ok: tr('Einlesen'), okAction: 'save-robot-import', cancel: tr('Abbrechen') }) : actionBar({ ok: tr('Zurück'), okAction: 'back' })}`;
}

/**
 * @param {any} draft {from, to, groupId, mode: 'total'|'perCow', amount, fatPercent, proteinPercent, source}
 * @param {{groups: {id:string, name:string}[], entries: any[], robotEntries: any[], deviation: ReturnType<typeof import('../core/index.js').robotTankerDeviation>, prices: {month:string, ctPerKg:number, eventId:string}[], master: MasterData, problems: string[]}} info lactating groups, recent entries, Milchpreise
 */
export function renderMilk(draft, info) {
  const priceCard = `
    <section class="card">
      <h2>${tr('Milchpreis')}</h2>
      <div class="form">
        <div class="two">
          <label class="input"><span class="label">${tr('Monat')}</span><input data-bind="priceMonth" type="month" value="${esc(draft.priceMonth ?? '')}"></label>
          <label class="input"><span class="label">${tr('Preis')}</span><span class="with-unit"><input data-bind="priceCt" data-type="number" type="text" inputmode="decimal" value="${num(draft.priceCt)}"> ct/kg</span></label>
        </div>
      </div>
      <p class="muted small help-text">${tr('Gesamtpreis mit allen Zuschlägen, kommt etwa 14 Tage nach Monatsende und lässt sich rückwirkend eintragen. Ein neuer Eintrag für denselben Monat ersetzt den alten. Fehlt ein Monat, rechnet die App vorläufig mit dem letzten bekannten Preis.')}</p>
      ${actionBar({ ok: tr('Preis eintragen'), okAction: 'save-milk-price' })}
      ${info.prices.length ? `<div class="list">${info.prices.map((p) => `<div class="list-row"><span>${esc(monthLabel(p.month))}<br><span class="muted small">${esc(formatCt(p.ctPerKg))}</span></span>
        <button class="secondary danger" data-action="void-milk" data-id="${esc(p.eventId)}">${tr('Stornieren')}</button></div>`).join('')}</div>` : ''}
    </section>`;
  if (!info.groups.length) {
    return `<section class="card"><h2>${tr('Milch')}</h2>
      <p class="muted">${tr('Noch keine laktierende Gruppe. Bitte unter Stammdaten → Gruppen bei den Milchkühen „Laktierend (Milch, IOFC)“ ankreuzen.')}</p></section>${priceCard}`;
  }
  const mode = draft.mode ?? 'total';
  const entry = (/** @type {any} */ e) => {
    const p = e.payload;
    const days = p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`;
    const amount = e.type === 'milk.analysed' ? formatContents(p) : p.totalKg !== undefined ? formatKg(p.totalKg) : tr('{kg} je Kuh und Tag', { kg: formatKg(p.perCowKg) });
    const who = p.groupId ? info.master.feedGroup[p.groupId]?.name ?? '' : tr('alle laktierenden');
    const source = e.type === 'milk.analysed' && p.source !== 'other' ? (p.source === 'tanker' ? tr('Molkerei') : tr('Roboter')) : milkSourceName(p.source);
    return `<div class="list-row"><span>${esc(amount)}<br><span class="muted small">${esc(days)} · ${esc(who)} · ${esc(source)}</span></span>
      <button class="secondary danger" data-action="void-milk" data-id="${esc(e.id)}">${tr('Stornieren')}</button></div>`;
  };
  return `
    <section class="card">
      <h2>${tr('Milch eintragen')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <div class="two">
          <label class="input"><span class="label">${tr('von')}</span><input data-bind="from" type="date" value="${esc(draft.from ?? '')}"></label>
          <label class="input"><span class="label">${tr('bis')}</span><input data-bind="to" type="date" value="${esc(draft.to ?? '')}"></label>
        </div>
        <label class="input"><span class="label">${tr('Gruppe')}</span>
          <select data-bind="groupId"><option value="">${tr('alle laktierenden')}</option>${info.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        <div class="segmented">
          <button data-action="milk-mode" data-value="total" class="${mode === 'total' ? 'on' : ''}">${tr('Menge gesamt')}</button>
          <button data-action="milk-mode" data-value="perCow" class="${mode === 'perCow' ? 'on' : ''}">${tr('je Kuh und Tag')}</button></div>
        <label class="input"><span class="label">${mode === 'total' ? tr('Milchmenge gesamt') : tr('Milchmenge je Kuh und Tag')}</span>
          <span class="with-unit"><input data-bind="amount" data-type="number" type="text" inputmode="decimal" value="${num(draft.amount)}"> kg</span></label>
        <div class="two">
          <label class="input"><span class="label">${tr('Fett (optional)')}</span><span class="with-unit"><input data-bind="fatPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.fatPercent)}"> %</span></label>
          <label class="input"><span class="label">${tr('Eiweiß (optional)')}</span><span class="with-unit"><input data-bind="proteinPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.proteinPercent)}"> %</span></label>
        </div>
        <div class="segmented">${MILK_SOURCES.filter((s) => s.key !== 'robot').map((s) => `<button data-action="milk-source" data-value="${s.key}" class="${(draft.source ?? 'tanker') === s.key ? 'on' : ''}">${milkSourceName(s.key)}</button>`).join('')}</div>
      </div>
      <p class="muted small help-text">${tr('Milchwagen (bezahlte Milch) ist die bevorzugte Quelle. Mehrtägige Mengen werden gleichmäßig auf die Tage verteilt, „alle laktierenden“ nach Tierzahl auf die Gruppen. Trägt man zusätzlich eine einzelne Gruppe ein, ist ihre Menge in „alle laktierenden“ enthalten: sie wird abgezogen, der Rest verteilt sich auf die übrigen Gruppen. Ohne neuen Eintrag rechnet die App mit der letzten Menge je Tag weiter, markiert als vorläufig. Fett und Eiweiß lassen sich auch ohne Menge eintragen, z. B. wenn die Molkereiwerte später kommen. Damit schätzt die App genauer, für wie viel Milch das Futter reicht.')}</p>
      ${actionBar({ ok: tr('Eintragen'), okAction: 'save-milk', cancel: tr('Abbrechen') })}
    </section>
    <section class="card">
      <h2>${tr('Aus Roboter-Tabelle')}</h2>
      <p class="muted small help-text">${tr('Tabelle mit einer Zeile je Tag als CSV. Am besten aus Lely Horizon ein Bericht für die ganze Herde mit „Datum“, „Anzahl Kühe“, „Milchproduktion“, „Milchmenge separiert“, „Aufnahme gesamt“, „Fett“ und „Eiweiß“, dann reicht eine Datei. „Roboter täglich“ geht auch, hat aber kein Fett und Eiweiß. Andere Hersteller: die Vorlage ausfüllen. Die Ablieferung wird geschätzt als Gesamtmenge minus separierte Milch. Mengen vom Milchwagen gehen immer vor. Kraftfutter kommt aus „Aufnahme gesamt“ oder „Futteraufnahme 1“ bis „5“ (Betriebssumme je Tag) und gilt als Ist-Verbrauch der Zufütterung. Von Hand eingetragenes Fett und Eiweiß geht vor. Am besten immer denselben Bericht nehmen: Die Berichte weichen je Tag etwas voneinander ab, dann ersetzt der neue die alten Werte.')}</p>
      ${info.deviation ? `<p class="muted small">${info.deviation.count === 1 ? tr('Schätzung gegen Milchwagen: {percent} (1 Abholung)', { percent: esc(signedPercent(info.deviation.deviation)) }) : tr('Schätzung gegen Milchwagen: {percent} ({count} Abholungen)', { percent: esc(signedPercent(info.deviation.deviation)), count: info.deviation.count })}</p>` : ''}
      ${pageActions({ main: [{ label: tr('Vorlage'), action: 'robot-template' }, { label: tr('Datei einlesen'), action: 'robot-load' }] })}
      ${moreFields(info.robotEntries.length ? `<div class="list">${info.robotEntries.map(entry).join('')}</div>` : '', { title: tr('Eingelesene Werte (letzte {count})', { count: info.robotEntries.length }), key: 'robot-days' })}
    </section>
    ${info.entries.length ? `<section class="card"><h2>${tr('Letzte Einträge')}</h2><div class="list">${info.entries.map(entry).join('')}</div></section>` : ''}
    ${priceCard}`;
}
