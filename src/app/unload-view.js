// Entladen und Mitfüttern: Gruppen statt Futtermittel, sonst wie beim Laden. Nur Darstellung; gerechnet wird im Kern.

import { esc } from './home.js';
import { formatKg, formatTarget, formatReading, formatPercent, devBadge } from './format.js';
import { perAnimalDay } from '../core/index.js';
import { tr } from './i18n.js';

const SCALE_STEP = 5;


/** Große Zahl; lange Werte werden kleiner gesetzt (CSS über --chars), damit sie in die Karte passen @param {string} text */
const goalValue = (text) => `<span class="goal-value" style="--chars:${text.length}">${text}</span>`;
/** Weicht das angepasste Soll in der Anzeige vom Plan ab? @param {{targetFmKg:number, plannedFmKg:number}} g @param {number} scaleStep */
const changed = (g, scaleStep) => formatTarget(g.targetFmKg, scaleStep) !== formatTarget(g.plannedFmKg, scaleStep);

/**
 * Entladeschritt, aufgebaut wie ein Ladeschritt: Kopf mit Nummer und „Danach“, Gruppe, Ziel, Zeitstrahl,
 * letzte Eingabe groß, ältere klein; im Dock Anzeige, Aktionen und Ziffernblock, Vorschlag als Überlagerung.
 * @param {ReturnType<typeof import('../core/unloading.js').evaluateUnloading>} ev
 * @param {{names: Record<string, string>, shownId: string, input: string, editingId?: string, dismissedId?: string,
 *   scaleMode: 'cumulative'|'perStep', readings: {id:string, groupId:string, value:number}[], amounts: Map<string, number>,
 *   bar: (v: any) => string, scaleStep:number, lastOpen?: boolean, simple?: boolean, wrongWay?: number, reserves?: {name:string, fmKg:number}[]}} info
 */
export function renderUnload(ev, info) {
  const i = Math.max(0, ev.groups.findIndex((x) => x.groupId === info.shownId));
  const g = ev.groups[i];
  const name = (/** @type {string} */ id) => info.names[id] ?? id;
  const next = ev.groups.slice(i + 1).find((x) => !x.done);
  const cumulative = info.scaleMode === 'cumulative';
  const simple = !!info.simple;
  const mine = info.readings.filter((r) => r.groupId === g.groupId);
  const line = (/** @type {{id:string, value:number}} */ r, /** @type {number} */ n) => {
    const editing = info.editingId === r.id;
    return `<button class="reading ${editing ? 'editing' : ''}" data-action="edit-unload" data-reading="${esc(r.id)}">
      <span class="r-main">${tr('{no}. Entladen {kg}', { no: n + 1, kg: formatKg(info.amounts.get(r.id) ?? 0) })}</span><span class="r-sub">${tr('Waage {kg}', { kg: formatKg(r.value) })}</span><span class="edit">${editing ? tr('wird korrigiert') : tr('ändern')}</span></button>`;
  };
  const lastHtml = mine.length ? `<div class="last">${line(mine[mine.length - 1], mine.length - 1)}</div>` : `<div class="last empty muted">${tr('Noch nichts entladen')}</div>`;
  const olderHtml = mine.length > 1 ? `<div class="older">${mine.slice(0, -1).map(line).reverse().join('')}</div>` : '';
  const goalLabel = cumulative ? tr('Entladen bis') : tr('Waage bis');
  const body = `
    <section class="step ${simple ? 'simple' : ''}">
      <div class="step-head">
        <span class="step-no">${simple ? `<span class="feed group-name">${esc(name(g.groupId))}</span>${g.done ? ` · ${tr('abgeschlossen')}` : ''}` : `${tr('Gruppe {no}/{count}', { no: i + 1, count: ev.groups.length })}${g.done ? ` · ${tr('abgeschlossen')}` : ''}`}</span>
        ${simple ? '' : `<span class="step-next">${next ? tr('Danach: {name}', { name: esc(name(next.groupId)) }) : tr('Danach: Übersicht')}</span>`}
        <button class="link view-toggle" data-action="toggle-simple-view">${simple ? tr('Details') : tr('Einfach')}</button>
      </div>
      ${simple ? '' : `<div class="feed-row"><h2 class="feed">${esc(name(g.groupId))}</h2><span class="ts-btn static">${tr('Im Wagen {kg}', { kg: formatReading(Math.max(0, ev.wagonFmKg), info.scaleStep) })}</span></div>`}
      ${simple ? (() => {
        const over = g.unloadedFmKg - g.targetFmKg;
        return over > info.scaleStep / 2 // darunter gilt das Soll als erreicht (classify im Kern)
          ? `<div class="goal shortfall warn" style="--label:${tr('Zu viel').length}"><span class="label">${tr('Zu viel')}</span>${goalValue(`+${formatReading(over, info.scaleStep)}`)}</div>`
          : `<div class="goal shortfall" style="--label:${tr('Fehlt:').length}"><span class="label">${tr('Fehlt:')}</span>${goalValue(formatReading(g.remainingTargetFmKg, info.scaleStep))}</div>`;
      })() : ''}
      <div class="goal" style="--label:${goalLabel.length}"><span class="label">${goalLabel}</span>${goalValue(formatReading(Math.max(0, g.unloadUntil), info.scaleStep))}</div>
      ${simple ? '' : info.bar({ ist: g.unloadedFmKg, soll: g.targetFmKg, rest: g.remainingTargetFmKg, unit: 'FM' })}
      ${!simple && !g.done && changed(g, info.scaleStep) ? `<p class="muted small">${tr('Soll angepasst (Plan {kg}):', { kg: formatTarget(g.plannedFmKg, info.scaleStep) })} ${g.targetFmKg < g.plannedFmKg ? tr('Vorige Gruppen haben mehr bekommen, das Soll sinkt anteilig.') : tr('Vorige Gruppen haben weniger bekommen, das Soll steigt anteilig.')}</p>` : ''}
      ${(() => {
        const reserve = (info.reserves ?? []).reduce((x, r) => x + r.fmKg, 0);
        const rest = ev.wagonFmKg - reserve;
        const note = !simple && reserve > 0 ? `<p class="muted small">${tr('Im Wagen bleiben {kg} für {name}.', { kg: formatTarget(reserve, info.scaleStep), name: esc((info.reserves ?? []).map((r) => r.name).join(', ')) })}</p>` : '';
        return note + (info.lastOpen && !g.done && rest > 0.05 ? `<button class="primary big empty-wagon" data-action="empty-wagon">${reserve > 0 ? tr('Bis auf die Reserve leer') : tr('Komplett leer')} · ${formatTarget(rest, info.scaleStep)}</button>` : '');
      })()}
      ${lastHtml}
      ${simple ? '' : olderHtml}
    </section>`;
  const lastId = mine.at(-1)?.id;
  const overlayOpen = !g.done && lastId && lastId !== info.dismissedId && !info.editingId && ['completeOrTopUp', 'nextOrCorrect', 'overload'].includes(g.suggestion ?? '');
  const display = info.input
    ? `<span class="display-value">${esc(info.input)}</span>`
    : `<span class="display-value placeholder">${cumulative ? esc(formatKg(ev.currentScale).replace(' kg', '')) : '0'}</span>`;
  const dock = g.done
    ? `<div class="dock"><div class="dock-actions"><button class="primary big" data-action="reopen-unload-group">${tr('Gruppe wieder öffnen')}</button>
        <button class="secondary big" data-action="view-unload" data-group="__current">${tr('Zur aktuellen Gruppe')}</button></div></div>`
    : `<div class="dock">
      <div class="display"><span class="label">${info.editingId ? tr('Korrektur') : tr('Waage')}</span>${display}<span class="unit">kg</span></div>
      <div class="dock-body">
        <div class="dockrow">
          <button class="secondary" data-action="undo-unload" ${mine.length ? '' : 'disabled'}>${tr('↶ Letzte löschen')}</button>
          <button class="secondary" data-action="complete-unload-group">${tr('Gruppe abschließen')}</button>
        </div>
        <div class="keypad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((k) => `<button data-action="key" data-key="${k}">${k}</button>`).join('')}
          <button data-action="key" data-key="⌫" aria-label="${tr('Zeichen löschen')}">⌫</button>
          <button class="ok" data-action="ok" ${info.input ? '' : 'disabled'}>OK</button>
        </div>
        ${info.wrongWay !== undefined ? wrongWayOverlay(cumulative ? 'mehr' : 'weniger', info.input, info.wrongWay) : overlayOpen ? unloadOverlay(g) : ''}
      </div>
    </div>`;
  return { body, dock };
}

/**
 * Rückfrage vor dem Eintragen, wenn die Waage in die falsche Richtung zeigt (meist vertippt).
 * @param {'weniger'|'mehr'} dir @param {string} input @param {number} previous
 */
export function wrongWayOverlay(dir, input, previous) {
  return `<div class="overlay overload wrong-way"><p>${dir === 'mehr' ? tr('Waage zeigt mehr als vorher') : tr('Waage zeigt weniger als vorher')}</p>
    <p class="next-preview">${tr('Eingabe {kg}, vorher {before}', { kg: `<strong>${esc(input)} kg</strong>`, before: esc(formatKg(previous)) })}</p>
    <button class="primary" data-action="fix-input">${tr('Eingabe korrigieren')}</button>
    <button class="secondary" data-action="ok-anyway">${tr('Trotzdem eintragen')}</button></div>`;
}

/** Vorschlag nach einer Eingabe, wie beim Laden @param {any} g */
function unloadOverlay(g) {
  const dev = g.deviation !== null ? ` (${formatPercent(g.deviation, true)})` : '';
  if (g.suggestion === 'completeOrTopUp') {
    return `<div class="overlay completeOrTopUp"><p>${tr('Fast am Ziel')}${dev}</p>
      <button class="primary" data-action="complete-unload-group">${tr('Gruppe abschließen')}</button><button class="secondary" data-action="dismiss-unload">${tr('Nachgeben')}</button></div>`;
  }
  if (g.suggestion === 'nextOrCorrect') {
    return `<div class="overlay nextOrCorrect"><p>${tr('Ziel erreicht')}${dev}</p>
      <button class="primary" data-action="complete-unload-group">${tr('Weiter')}</button><button class="secondary" data-action="edit-last-unload">${tr('Eingabe korrigieren')}</button></div>`;
  }
  return `<div class="overlay overload"><p>${tr('Mehr als {percent} über Soll', { percent: formatPercent(0.05) })}${dev}</p>
    <button class="secondary" data-action="edit-last-unload">${tr('Eingabe korrigieren')}</button><button class="secondary" data-action="complete-unload-group">${tr('Übernehmen und weiter')}</button></div>`;
}

/**
 * Abschluss nach dem Entladen: je Gruppe Soll, Ist, TM je Tier; Rest im Wagen.
 * @param {ReturnType<typeof import('../core/unloading.js').evaluateUnloading>} ev
 * @param {{groups: Record<string, {groupName:string, animalCount:number}>, dmFraction:number, hours:number, scaleStep:number, open?:boolean, reserves?: {name:string, fmKg:number}[]}} info dmFraction = TM-Anteil der Mischung
 */
export function renderUnloadSummary(ev, info) {
  const rows = ev.groups.map((g) => {
    const gi = info.groups[g.groupId];
    const dm = perAnimalDay(g.unloadedFmKg * info.dmFraction, { animalCount: gi?.animalCount ?? 0, hours: info.hours });
    return `<tr><td>${esc(gi?.groupName ?? g.groupId)}<br><span class="muted small">${tr('Soll {kg}', { kg: formatTarget(g.targetFmKg, info.scaleStep) })}${changed(g, info.scaleStep) ? ` (${tr('Plan {kg}', { kg: formatTarget(g.plannedFmKg, info.scaleStep) })})` : ''}</span></td>
      <td class="num">${formatKg(g.unloadedFmKg)}<br>${devBadge(g.deviation)}</td><td class="num">${dm === null ? '–' : formatKg(dm)}</td></tr>`;
  }).join('');
  return `
    <section class="card">
      <h2>${tr('Entladen')}</h2>
      <table class="summary"><thead><tr><th>${tr('Gruppe')}</th><th class="num">${tr('Ist FM')}</th><th class="num">${tr('TM/Tier')}</th></tr></thead><tbody>${rows}</tbody></table>
      ${(info.reserves ?? []).map((r) => `<p class="muted">${tr('Reserve für {name}: {kg} (bleibt im Wagen)', { name: esc(r.name), kg: formatTarget(r.fmKg, info.scaleStep) })}</p>`).join('')}
      ${ev.wagonFmKg > 0.5 ? `<p class="message">${tr('Im Wagen bleiben {kg} als Restbeladung.', { kg: `<strong>${formatKg(ev.wagonFmKg)}</strong>` })}</p>` : `<p class="muted">${tr('Der Wagen ist leer.')}</p>`}
    </section>
    <div class="action-bar"><button class="primary big" data-action="finish">${tr('Fütterung speichern')}</button>
      ${info.open ? `<button class="secondary big" data-action="resume-unload">${tr('Weiter entladen')}</button>` : ''}</div>`;
}

/**
 * Mitgefütterte Gruppen auf dem Startbildschirm: Gruppen mit derselben Ration, je mit Tierzahl und Restfutter.
 * @param {{id:string, name:string}[]} candidates
 * @param {string[]} enabled
 * @param {Record<string, {animalCount:number, refusalAllowance:number}>} values
 * @param {Record<string, number>} targetFm Soll FM je Gruppe
 */
export function renderCoGroups(candidates, enabled, values, targetFm) {
  if (!candidates.length) return '';
  return `<div class="field cogroups"><span class="label">${tr('Mitfüttern (gleiche Ration)')}</span>
    ${candidates.map((g) => {
      const on = enabled.includes(g.id);
      const v = values[g.id];
      return `<div class="cogroup ${on ? 'on' : ''}">
        <label class="check"><input type="checkbox" data-cogroup="${esc(g.id)}" ${on ? 'checked' : ''}> ${esc(g.name)}${on && targetFm[g.id] !== undefined ? ` <span class="hint">· ${formatTarget(targetFm[g.id], SCALE_STEP)}</span>` : ''}</label>
        ${on ? `<div class="co-steppers">
            <span class="co-step"><button data-action="co-animals-dec" data-group="${esc(g.id)}" aria-label="${tr('Tierzahl {name} verringern', { name: esc(g.name) })}">−</button><output>${v.animalCount}</output><button data-action="co-animals-inc" data-group="${esc(g.id)}" aria-label="${tr('Tierzahl {name} erhöhen', { name: esc(g.name) })}">+</button><span class="hint">${tr('Tiere')}</span></span>
            <span class="co-step"><button data-action="co-refusal-dec" data-group="${esc(g.id)}" aria-label="${tr('Restfutter {name} verringern', { name: esc(g.name) })}">−</button><output>${formatPercent(v.refusalAllowance)}</output><button data-action="co-refusal-inc" data-group="${esc(g.id)}" aria-label="${tr('Restfutter {name} erhöhen', { name: esc(g.name) })}">+</button><span class="hint">${tr('Rest')}</span></span>
          </div>` : ''}
      </div>`;
    }).join('')}</div>`;
}

/**
 * Rest für andere Gruppen gleich mitladen (deren Ration enthält eine Restbeladung aus dieser Mischung).
 * @param {{groupId:string, groupName:string, fmKg:number}[]} candidates @param {string[]} enabled
 */
export function renderReserves(candidates, enabled) {
  if (!candidates.length) return '';
  return `<div class="field cogroups"><span class="label">${tr('Rest mitladen für')}</span>
    ${candidates.map((r) => `<div class="cogroup ${enabled.includes(r.groupId) ? 'on' : ''}">
      <label class="check"><input type="checkbox" data-reserve="${esc(r.groupId)}" ${enabled.includes(r.groupId) ? 'checked' : ''}> ${esc(r.groupName)} <span class="hint">· ${tr('{kg} Restbeladung', { kg: formatTarget(r.fmKg, SCALE_STEP) })}</span></label>
    </div>`).join('')}
    <p class="muted small help-text">${tr('Wird mitgeladen und bleibt beim Entladen im Wagen, für die nächste Beladung dieser Gruppe.')}</p></div>`;
}
