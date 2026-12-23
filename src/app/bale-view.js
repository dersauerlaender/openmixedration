// Ballen direkt bei einer Gruppe verbuchen und Ballen nach einer Beladung zählen. Nur Darstellung.

import { actionBar } from './form.js';
import { esc } from './home.js';
import { formatKg, formatDate, formatStock } from './format.js';
import { holdPlanSentence, holdBasisText, holdGroupsText } from './hold-text.js';

const num = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');
const problemList = (/** @type {string[]} */ p) => (p.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${p.map(esc).join('<br>')}</div>` : '');

/**
 * @typedef {{batchId:string, name:string, storageName:string, remainingCount:number, kgPerBale:number, basis:'weighed'|'stored'}} BaleBatchInfo
 */

/** Zähler mit − und + @param {string} kind @param {string} batchId @param {number} value @param {string} label */
const counter = (kind, batchId, value, label, fmt = (/** @type {number} */ x) => String(x)) => `<span class="co-step"><button data-action="bale-dec" data-kind="${kind}" data-batch="${esc(batchId)}" aria-label="${esc(label)} weniger">−</button><output>${fmt(value)}</output><button data-action="bale-inc" data-kind="${kind}" data-batch="${esc(batchId)}" aria-label="${esc(label)} mehr">+</button><span class="hint">${esc(label)}</span></span>`;

/** Vorbelegte Angabe als eine Zeile mit „Ändern“ @param {string} key @param {string} label @param {string} html bereits escapt */
const compactRow = (key, label, html) => `<div class="compact-row"><span class="row-main">${label ? `<span class="label">${esc(label)}</span>` : ''}<span class="compact-value">${html}</span></span>
      <button class="secondary" data-action="bale-open" data-value="${esc(key)}" aria-label="${esc(label || 'Gewicht und Verwurf')} ändern">Ändern</button></div>`;

const whenText = (/** @type {string} */ date, /** @type {string} */ time) => `${new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}, ${time}`;

const weightText = (/** @type {BaleBatchInfo} */ b) => `≈ ${formatKg(b.kgPerBale)} je Ballen ${b.basis === 'weighed' ? '(gewogen)' : '(aus der Einlagerung)'}`;

/**
 * Futter vorlegen (nach Bedarf): Gruppen, je Charge Ballen in halben Schritten, Ballengewicht und Verwurf, dazu
 * anderes Futter in geschätzten kg FM.
 * Keine Stunden: wie lange es reicht, ergibt sich aus der nächsten Vorlage.
 * @param {{groupIds:string[], animals:Record<string, number>, date:string, time:string, counts:Record<string, number>, weights:Record<string, number|undefined>, discards:Record<string, number|undefined>, amounts:Record<string, number|undefined>, focusKey?:string, open?:Record<string, boolean>}} draft `open`: mit „Ändern“ aufgeklappte Angaben (groups, time, weight:<Charge>)
 * @param {{groups:{id:string, name:string, animalCount:number, onDemand:boolean}[], batches:BaleBatchInfo[], hiddenCount?:number, free?:any[], problems:string[], restHtml?:string, hold?:{estimate?:any, hint?:string}}} info
 */
export function renderBaleFeedingForm(draft, info) {
  const free = info.free ?? [];
  if (!info.batches.length && !info.hiddenCount && !free.length) {
    return `<section class="card"><h2>Futter vorlegen</h2><p class="muted">Es gibt keine Ballencharge mit Stückzahl und kein anderes Futter im Lager. Lagere eine Charge ein, dann kannst du sie hier vorlegen.</p>
      <button class="primary big" data-action="new-batch">Charge einlagern</button></section>`;
  }
  const kgOf = (/** @type {BaleBatchInfo} */ b) => draft.weights[b.batchId] ?? b.kgPerBale;
  const amountOf = (/** @type {any} */ o) => Math.max(0, draft.amounts?.[o.key] ?? 0);
  const gross = info.batches.reduce((s, b) => s + (draft.counts[b.batchId] ?? 0) * kgOf(b), 0) + free.reduce((s, o) => s + amountOf(o), 0);
  const disc = info.batches.reduce((s, b) => s + ((draft.counts[b.batchId] ?? 0) > 0 ? draft.discards[b.batchId] ?? 0 : 0), 0);
  const chosen = info.groups.filter((g) => draft.groupIds.includes(g.id));
  const animals = chosen.reduce((s, g) => s + (draft.animals[g.id] ?? g.animalCount), 0);
  const groupRow = (/** @type {any} */ g) => {
    const on = draft.groupIds.includes(g.id);
    const n = draft.animals[g.id] ?? g.animalCount;
    return `<div class="cogroup ${on ? 'on' : ''}">
      <label class="check"><input type="checkbox" data-bale-group="${esc(g.id)}" ${on ? 'checked' : ''}> ${esc(g.name)}${on && animals > 0 ? ` <span class="hint">· ${Math.round((n / animals) * 100)} %</span>` : ''}</label>
      ${on ? `<div class="co-steppers"><span class="co-step"><button data-action="bale-animals-dec" data-group="${esc(g.id)}" aria-label="Tierzahl ${esc(g.name)} verringern">−</button><output>${n}</output><button data-action="bale-animals-inc" data-group="${esc(g.id)}" aria-label="Tierzahl ${esc(g.name)} erhöhen">+</button><span class="hint">Tiere</span></span></div>` : ''}
      ${!g.onDemand && on ? `<button class="secondary" data-action="new-ration" data-group="${esc(g.id)}" data-mode="bales">＋ Ballen-Ration für ${esc(g.name)}</button>` : ''}
    </div>`;
  };
  // Gruppen mit gültiger Ballen-Ration; die übrigen eingeklappt (offen, wenn eine davon gewählt ist)
  const baleGroups = info.groups.filter((g) => g.onDemand);
  const others = info.groups.filter((g) => !g.onDemand);
  const groupRows = (baleGroups.map(groupRow).join('') || '<p class="muted small">Noch keine Gruppe hat eine Ballen-Ration. Lege unten eine an oder wähle eine Gruppe ohne.</p>')
    + (others.length ? `<details class="more-groups" ${others.some((g) => draft.groupIds.includes(g.id)) || !baleGroups.length ? 'open' : ''}><summary>Weitere Gruppen (ohne Ballen-Ration)</summary>${others.map(groupRow).join('')}</details>` : '');
  // Vorbelegt und selten geändert: Gruppen und Zeitpunkt stehen als eine Zeile, bis man „Ändern“ antippt
  const groupsField = chosen.length && !draft.open?.groups
    ? compactRow('groups', 'Gruppen', `<strong>${esc(chosen.map((g) => g.name).join(', '))}</strong> · ${animals} Tiere`)
    : `<div class="field cogroups"><span class="label">Gruppen (verteilt nach Tierzahl)</span>${groupRows}</div>`;
  const timeField = draft.date && draft.time && !draft.open?.time
    ? compactRow('time', 'Zeitpunkt', `<strong>${esc(whenText(draft.date, draft.time))}</strong>`)
    : `<div class="two">
        <label class="input"><span class="label">Datum</span><input data-bind="date" data-rerender type="date" value="${esc(draft.date)}"></label>
        <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" data-rerender type="time" value="${esc(draft.time)}"></label>
      </div>`;
  const rows = info.batches.map((b) => {
    const n = draft.counts[b.batchId] ?? 0;
    return `<div class="cogroup ${n ? 'on' : ''}">
      <strong>${esc(b.name)}</strong><span class="row-sub wrap">${esc(b.storageName)} · ${num(b.remainingCount)} Ballen übrig</span>
      ${/** @type {any} */ (b).notFor?.length ? `<span class="warn-text small">Nicht in der Ration von: ${esc(/** @type {any} */ (b).notFor.join(', '))}</span>` : ''}
      <div class="co-steppers">${counter('fed', b.batchId, n, 'Ballen', num)}</div>
      ${n && !draft.open?.[`weight:${b.batchId}`] ? compactRow(`weight:${b.batchId}`, '', `${esc(formatKg(kgOf(b)))} je Ballen · ${(draft.discards[b.batchId] ?? 0) > 0 ? `${esc(formatKg(draft.discards[b.batchId] ?? 0))} Verwurf` : 'kein Verwurf'}`) : n ? `<div class="two">
        <label class="input"><span class="label">kg je Ballen ca.</span><input data-bale-weight="${esc(b.batchId)}" type="text" inputmode="decimal" value="${num(kgOf(b))}"></label>
        <label class="input"><span class="label">Verwurf kg</span><input data-bale-discard="${esc(b.batchId)}" type="text" inputmode="decimal" value="${num(draft.discards[b.batchId])}" placeholder="0"></label>
      </div><p class="muted small">${b.basis === 'weighed' ? 'Gewicht aus gewogenen Ballen dieser Charge.' : b.basis === 'set' ? 'Gewicht von dir für diese Charge eingetragen.' : 'Gewicht aus Einlagerung ÷ Stückzahl.'} Eine Änderung gilt für die ganze Charge.</p>` : ''}
    </div>`;
  }).join('');
  const freeRows = free.map((o) => `<div class="cogroup ${amountOf(o) > 0 || draft.focusKey === o.key ? 'on' : ''}">
      <strong>${esc(o.name)}</strong><span class="row-sub wrap">${o.kind === 'batch' ? `${esc(o.storageName)} · eingelagert ${esc(formatDate(o.storedAt))} · ` : ''}${esc(formatStock(o.remainingFmKg))} Bestand</span>
      ${o.notFor?.length ? `<span class="warn-text small">Nicht in der Ration von: ${esc(o.notFor.join(', '))}</span>` : ''}
      <label class="input"><span class="label">Menge kg FM</span><input data-free-amount="${esc(o.key)}" type="text" inputmode="decimal" value="${num(draft.amounts?.[o.key])}" placeholder="0"></label>
    </div>`).join('');
  const freeOpen = free.some((o) => amountOf(o) > 0 || draft.focusKey === o.key);
  const noBales = info.batches.length || info.hiddenCount ? 'Die Rationen der gewählten Gruppen erlauben keine der vorhandenen Ballen.' : 'Keine Ballen mit Stückzahl im Lager.';
  return `<section class="card">
    <h2>Futter vorlegen</h2>
    ${problemList(info.problems)}
    <div class="form">
      ${groupsField}
      ${info.restHtml ?? ''}
      <div class="field cogroups"><span class="label">Ballen</span>${rows || `<p class="muted small">${noBales}</p>`}
        ${info.hiddenCount ? `<button class="link small" data-action="bale-show-all">${info.hiddenCount} weitere Ballen zeigen (nicht in der Ration)</button>` : ''}</div>
      ${free.length ? `<details class="more-groups" ${freeOpen ? 'open' : ''}><summary>Weiteres Futter (kg FM, geschätzt)</summary>${freeRows}</details>` : ''}
      ${timeField}
      <p class="muted">Vorgelegt ≈ <strong>${formatKg(gross)}</strong> FM${disc > 0 ? `, davon ${formatKg(disc)} Verwurf` : ''}${animals > 0 && gross > 0 ? ` · ≈ ${formatKg((gross - disc) / animals)} FM je Tier` : ''}.</p>
      ${info.hold?.estimate ? `<div class="message ok"><strong>${esc(holdPlanSentence(info.hold.estimate))}</strong><br>${(() => { const t = holdGroupsText(info.hold.estimate, (id) => info.groups.find((g) => g.id === id)?.name ?? id); return t ? `${esc(t)}<br>` : ''; })()}<span class="small">Geschätzt aus ${esc(holdBasisText(info.hold.estimate, formatKg))}; ${esc(formatKg(info.hold.estimate.availableDmKg))} TM für ${info.hold.estimate.animals} Tiere. Dann wieder füttern.</span></div>` : info.hold?.hint ? `<p class="muted small">${esc(info.hold.hint)}</p>` : ''}
      ${actionBar({ ok: 'Vorlage speichern', okAction: 'bale-save', cancel: 'Abbrechen' })}
    </div>
    <p class="muted small help-text">Du gibst keine Stunden ein: Mit der nächsten Vorlage für diese Gruppen steht fest, wie viel TM je Tier und Tag es waren. Bis dahin ist die Vorlage offen.</p>
  </section>`;
}

/**
 * Nach einer Beladung: wie viele ganze Ballen je Charge verfüttert und verworfen?
 * @param {{lines: {batchId:string, fmKg:number, fed:number, disc:number, discardedKg:number}[]}} draft
 * @param {{batches: Record<string, BaleBatchInfo>, problems:string[]}} info
 */
export function renderBaleCountForm(draft, info) {
  const rows = draft.lines.map((l) => {
    const b = info.batches[l.batchId];
    return `<div class="cogroup on">
      <strong>${esc(b?.name ?? '')}</strong><span class="row-sub wrap">${formatKg(l.fmKg)} gewogen · ${b ? `${b.remainingCount} Ballen übrig` : ''}</span>
      ${l.discardedKg > 0 ? `<p class="message small">In dieser Fütterung als Verwurf eingetragen: ${formatKg(l.discardedKg)}. Ganze verworfene Ballen hier mitzählen.</p>` : ''}
      <div class="co-steppers">${counter('fed', l.batchId, l.fed, 'ganze Ballen verfüttert')}${counter('disc', l.batchId, l.disc, 'verworfen')}</div>
      ${l.fed > 0 ? `<p class="muted small">≈ ${formatKg(l.fmKg / l.fed)} je Ballen</p>` : ''}
    </div>`;
  }).join('');
  return `<section class="card">
    <h2>Ballen gezählt?</h2>
    <p class="muted">Diese Beladung hatte Ballen. Wie viele ganze Ballen sind es gewesen? Daraus rechnet die App das Ballengewicht und die übrigen Ballen je Charge.</p>
    ${problemList(info.problems)}
    <div class="form">${rows}
      ${actionBar({ ok: 'Speichern', okAction: 'bale-count-save', cancel: 'Überspringen' })}
    </div>
  </section>`;
}
